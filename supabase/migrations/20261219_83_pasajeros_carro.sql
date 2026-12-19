-- Viajes en carro: cuántas personas van. La tarifa incluye 1 persona; cada persona adicional
-- de 5 años o más paga app_settings.extra_pax_fee ($1,50). Los niños menores de 5 años no pagan.
-- El recargo va completo al conductor (la comisión no cambia).
alter table public.app_settings add column if not exists extra_pax_fee numeric not null default 1.5 check (extra_pax_fee >= 0);
alter table public.trips add column if not exists pax_adults smallint not null default 1 check (pax_adults between 1 and 4);
alter table public.trips add column if not exists pax_kids smallint not null default 0 check (pax_kids between 0 and 3);
alter table public.trips add column if not exists pax_fee numeric not null default 0;

create or replace function private.with_pax(q jsonb, p_vehicle text, p_service text, p_adults int)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when p_vehicle = 'carro' and coalesce(p_service, 'viaje') = 'viaje' and least(greatest(coalesce(p_adults, 1), 1), 4) > 1 then
    q || (select jsonb_build_object(
      'pax_fee', f, 'price', (q->>'price')::numeric + f, 'total', (q->>'total')::numeric + f,
      'total_bs', round(((q->>'total')::numeric + f) * (q->>'bs_rate')::numeric, 2))
      from (select (least(greatest(coalesce(p_adults, 1), 1), 4) - 1) * s.extra_pax_fee f from public.app_settings s where s.id = 1) x)
  else q || jsonb_build_object('pax_fee', 0) end;
$$;
revoke all on function private.with_pax(jsonb, text, text, int) from public, anon, authenticated;

drop function public.quote_trip(text, double precision, double precision, double precision, double precision, text, text);
create function public.quote_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_dest_lat double precision, p_dest_lng double precision, p_code text default null, p_service text default 'viaje', p_adults integer default 1)
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
begin
  if (select auth.uid()) is null then raise exception 'Debes iniciar sesión.'; end if;
  return private.with_pax(private.calc_trip(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng, p_code, (select auth.uid()),
                           case when p_service = 'envio' then 'envio' else 'viaje' end), p_vehicle, p_service, p_adults);
end;
$function$;
revoke all on function public.quote_trip(text, double precision, double precision, double precision, double precision, text, text, integer) from public, anon;
grant execute on function public.quote_trip(text, double precision, double precision, double precision, double precision, text, text, integer) to authenticated;

drop function public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text, text, text, text, text, text, numeric, text, text, text, uuid, integer);
create function public.request_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text, p_code text default null, p_service text default 'viaje', p_pkg_kind text default null, p_pkg_desc text default null, p_recipient_name text default null, p_recipient_phone text default null, p_purchase numeric default null, p_notes text default null, p_origin_note text default null, p_dest_note text default null, p_driver uuid default null, p_pick_secs integer default null, p_adults integer default 1, p_kids integer default 0)
returns public.trips language plpgsql security definer set search_path = '' as $function$
declare
  v_uid uuid := (select auth.uid());
  v_envio boolean := p_service = 'envio';
  v_car boolean := p_vehicle = 'carro' and p_service = 'viaje';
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
  if v_car and (coalesce(p_adults, 1) not between 1 and 4 or coalesce(p_kids, 0) not between 0 and 3) then
    raise exception 'En el carro van máximo 4 personas de 5 años o más y 3 niños menores de 5.';
  end if;
  if p_driver is not null then
    if p_driver = v_uid then raise exception 'No puedes pedirte un viaje a ti mismo.'; end if;
    if not exists (select 1 from public.drivers where id = p_driver and status = 'aprobado' and vehicle_type = p_vehicle) then
      raise exception 'Ese conductor no está disponible. Pide el viaje a cualquier conductor.';
    end if;
  end if;
  if v_envio and (p_pkg_kind is null or length(trim(coalesce(p_pkg_desc, ''))) < 2) then
    raise exception 'Describe qué vamos a llevar.';
  end if;
  q := private.with_pax(private.calc_trip(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng, p_code, v_uid, p_service), p_vehicle, p_service, p_adults);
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
      purchase_amount, notes, origin_note, dest_note, requested_driver, requested_until,
      pax_adults, pax_kids, pax_fee)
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
      nullif(left(trim(p_notes), 200), ''), nullif(left(trim(p_origin_note), 150), ''), nullif(left(trim(p_dest_note), 150), ''),
      p_driver,
      case when p_driver is not null and p_pick_secs is not null then now() + make_interval(secs => least(greatest(p_pick_secs, 30), 300)) end,
      case when v_car then coalesce(p_adults, 1) else 1 end, case when v_car then coalesce(p_kids, 0) else 0 end, coalesce((q ->> 'pax_fee')::numeric, 0))
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes un servicio activo.';
  end;
  return t;
end;
$function$;
revoke all on function public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text, text, text, text, text, text, numeric, text, text, text, uuid, integer, integer, integer) from public, anon;
grant execute on function public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text, text, text, text, text, text, numeric, text, text, text, uuid, integer, integer, integer) to authenticated;
