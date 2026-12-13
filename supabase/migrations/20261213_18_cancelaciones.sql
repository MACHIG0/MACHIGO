-- Frenar a quien pide y cancela.
-- Cada cancelación del cliente suma puntos durante 24 horas:
--   1 punto si nadie había aceptado, 2 puntos si un conductor ya iba en camino.
-- Con 3 puntos no puede pedir hasta que la cancelación con la que llegó a 3 cumpla 24 horas.
-- No se puede cancelar desde la app cuando el conductor ya llegó,
-- ni un envío en el que el repartidor ya está comprando.

alter table public.profiles add column if not exists cancel_reset_at timestamptz;
alter table public.trips add column if not exists cancel_reason text;

create or replace function private.cancel_status(p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with c as (
    select t.cancelled_at, case when t.accepted_at is not null then 2 else 1 end as w
      from public.trips t
     where t.passenger_id = p_uid and t.cancelled_by = 'pasajero'
       and t.cancelled_at > now() - interval '24 hours'
       and t.cancelled_at > coalesce((select p.cancel_reset_at from public.profiles p where p.id = p_uid), '-infinity')
  ), r as (
    select cancelled_at, sum(w) over (order by cancelled_at desc) as acc from c
  )
  select jsonb_build_object(
    'points', coalesce((select sum(w) from c), 0),
    'limit', 3,
    -- la cancelación más reciente con la que se llegó a 3 puntos: cuando cumpla 24 h, se libera
    'blocked_until', (select max(cancelled_at) + interval '24 hours' from r where acc >= 3)
  );
$$;

create or replace function public.my_cancel_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.cancel_status((select auth.uid()));
$$;
revoke all on function public.my_cancel_status() from public, anon;
grant execute on function public.my_cancel_status() to authenticated;

-- request_trip: igual que antes, más el freno por cancelaciones.
create or replace function public.request_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision,
  p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text,
  p_code text default null, p_service text default 'viaje', p_pkg_kind text default null, p_pkg_desc text default null,
  p_recipient_name text default null, p_recipient_phone text default null, p_purchase numeric default null, p_notes text default null)
returns public.trips language plpgsql security definer set search_path = '' as $function$
declare
  v_uid uuid := (select auth.uid());
  v_envio boolean := p_service = 'envio';
  v_until timestamptz;
  q jsonb;
  t public.trips;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.';
  end if;
  v_until := (private.cancel_status(v_uid) ->> 'blocked_until')::timestamptz;
  if v_until is not null and v_until > now() then
    raise exception 'Cancelaste varios pedidos seguidos y tu cuenta quedó en pausa. Podrás pedir de nuevo el % a las %. Si fue un error, escríbele a MachiGo.',
      to_char(v_until at time zone 'America/Caracas', 'DD/MM'), to_char(v_until at time zone 'America/Caracas', 'HH12:MI am');
  end if;
  if p_service not in ('viaje', 'envio') then
    raise exception 'Tipo de servicio no válido.';
  end if;
  if v_envio and (p_pkg_kind is null or length(trim(coalesce(p_pkg_desc, ''))) < 2) then
    raise exception 'Describe qué vamos a llevar.';
  end if;
  q := private.calc_trip(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng, p_code, v_uid);
  if q ->> 'coupon_error' is not null then
    raise exception '%', q ->> 'coupon_error';
  end if;
  if (q ->> 'distance_km')::numeric < 0.1 then
    raise exception 'El destino está demasiado cerca.';
  end if;
  if (q ->> 'distance_km')::numeric > 80 then
    raise exception 'El destino está demasiado lejos.';
  end if;
  begin
    insert into public.trips (passenger_id, vehicle_type, origin_lat, origin_lng, origin_label,
      dest_lat, dest_lng, dest_label, distance_km, price, discount, total, commission, bs_rate,
      coupon_id, payment_method, service, pkg_kind, pkg_desc, recipient_name, recipient_phone,
      purchase_amount, notes)
    values (v_uid, p_vehicle, p_origin_lat, p_origin_lng, left(p_origin_label, 120),
      p_dest_lat, p_dest_lng, left(p_dest_label, 120), (q ->> 'distance_km')::numeric,
      (q ->> 'price')::numeric, (q ->> 'discount')::numeric, (q ->> 'total')::numeric,
      (q ->> 'commission')::numeric, (q ->> 'bs_rate')::numeric,
      (q ->> 'coupon_id')::bigint, p_payment, p_service,
      case when v_envio then p_pkg_kind end,
      case when v_envio then left(trim(p_pkg_desc), 200) end,
      case when v_envio then nullif(left(trim(p_recipient_name), 80), '') end,
      case when v_envio then nullif(left(trim(p_recipient_phone), 20), '') end,
      case when v_envio and p_purchase > 0 then round(p_purchase, 2) end,
      nullif(left(trim(p_notes), 200), ''))
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes un servicio activo.';
  end;
  return t;
end;
$function$;

-- cancel_trip: ahora con motivo y con límites para el cliente.
drop function if exists public.cancel_trip(bigint);
create function public.cancel_trip(p_trip bigint, p_reason text default null)
returns public.trips language plpgsql security definer set search_path = '' as $function$
declare
  v_uid uuid := (select auth.uid());
  t public.trips;
begin
  select * into t from public.trips where id = p_trip for update;
  if not found then
    raise exception 'Viaje no encontrado.';
  end if;
  if t.passenger_id = v_uid and t.status in ('buscando', 'aceptado', 'llego') then
    if t.status = 'llego' then
      raise exception 'Tu conductor ya llegó y te está esperando. Llámalo o escríbele; si hay un problema, contacta a MachiGo.';
    end if;
    if t.status = 'aceptado' and t.service = 'envio' and coalesce(t.purchase_amount, 0) > 0 then
      raise exception 'El repartidor ya va a comprar tu pedido. Llámalo para acordar; si hay un problema, contacta a MachiGo.';
    end if;
    update public.trips set status = 'cancelado', cancelled_by = 'pasajero', cancelled_at = now(),
      cancel_reason = nullif(left(trim(p_reason), 80), '')
    where id = p_trip returning * into t;
  elsif t.driver_id = v_uid and t.status in ('aceptado', 'llego') then
    update public.trips set status = 'buscando', driver_id = null, accepted_at = null, arrived_at = null
    where id = p_trip returning * into t;
  elsif private.is_admin() and t.status not in ('completado', 'cancelado') then
    update public.trips set status = 'cancelado', cancelled_by = 'admin', cancelled_at = now()
    where id = p_trip returning * into t;
  else
    raise exception 'Este viaje ya no se puede cancelar.';
  end if;
  return t;
end;
$function$;
revoke all on function public.cancel_trip(bigint, text) from public, anon;
grant execute on function public.cancel_trip(bigint, text) to authenticated;

-- Admin: quién cancela y perdonar.
create or replace function public.admin_cancel_report()
returns table (id uuid, full_name text, phone text, cancels_7d bigint, done_7d bigint, points int, blocked_until timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.' using errcode = '42501'; end if;
  return query
  select p.id, p.full_name, p.phone,
         count(*) filter (where t.status = 'cancelado' and t.cancelled_by = 'pasajero'),
         count(*) filter (where t.status = 'completado'),
         (private.cancel_status(p.id) ->> 'points')::int,
         (private.cancel_status(p.id) ->> 'blocked_until')::timestamptz
    from public.trips t join public.profiles p on p.id = t.passenger_id
   where t.created_at > now() - interval '7 days'
   group by p.id
  having count(*) filter (where t.status = 'cancelado' and t.cancelled_by = 'pasajero') > 0
   order by 4 desc
   limit 30;
end;
$$;
revoke all on function public.admin_cancel_report() from public, anon;
grant execute on function public.admin_cancel_report() to authenticated;

create or replace function public.admin_forgive_cancels(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.' using errcode = '42501'; end if;
  update public.profiles set cancel_reset_at = now() where id = p_user;
end;
$$;
revoke all on function public.admin_forgive_cancels(uuid) from public, anon;
grant execute on function public.admin_forgive_cancels(uuid) to authenticated;

-- Arranque limpio: las cancelaciones de antes de esta regla no cuentan.
update public.profiles set cancel_reset_at = now() where cancel_reset_at is null;
