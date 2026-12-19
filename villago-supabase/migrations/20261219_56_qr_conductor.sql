-- VillaGo: copia del QR del conductor de MachiGo (20261216_47_qr_conductor.sql).
-- QR del conductor: el pasajero escanea el QR pegado en el carro y pide el viaje a ESE conductor.
-- El viaje solo lo ve y lo puede aceptar ese conductor; el pasajero (o el conductor) puede soltarlo para que lo vean todos.
alter table public.trips add column if not exists requested_driver uuid references public.drivers(id) on delete set null;

-- Tarjeta pública del conductor (lo mismo que se ve en el QR): solo conductores aprobados
create or replace function public.driver_card(p_driver uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', d.id, 'full_name', p.full_name, 'avatar_url', p.avatar_url, 'plate', d.plate,
    'vehicle_type', d.vehicle_type, 'vehicle_desc', d.vehicle_desc, 'rating', d.rating, 'rating_count', d.rating_count, 'online', d.online)
  from public.drivers d join public.profiles p on p.id = d.id
  where d.id = p_driver and d.status = 'aprobado';
$$;
revoke execute on function public.driver_card(uuid) from public;
grant execute on function public.driver_card(uuid) to anon, authenticated;

drop function if exists public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text, text, text, text, text, text, numeric, text, text, text);
CREATE OR REPLACE FUNCTION public.request_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text, p_code text DEFAULT NULL::text, p_service text DEFAULT 'viaje'::text, p_pkg_kind text DEFAULT NULL::text, p_pkg_desc text DEFAULT NULL::text, p_recipient_name text DEFAULT NULL::text, p_recipient_phone text DEFAULT NULL::text, p_purchase numeric DEFAULT NULL::numeric, p_notes text DEFAULT NULL::text, p_origin_note text DEFAULT NULL::text, p_dest_note text DEFAULT NULL::text, p_driver uuid DEFAULT NULL::uuid)
 RETURNS trips
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    raise exception 'Cancelaste varios pedidos seguidos y tu cuenta quedó en pausa. Podrás pedir de nuevo el % a las %. Si fue un error, escríbele a VillaGo.',
      to_char(v_until at time zone 'America/Caracas', 'DD/MM'), to_char(v_until at time zone 'America/Caracas', 'HH12:MI am');
  end if;
  if p_service not in ('viaje', 'envio') then
    raise exception 'Tipo de servicio no válido.';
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
  q := private.calc_trip(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng, p_code, v_uid, p_service);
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
      purchase_amount, notes, origin_note, dest_note, requested_driver)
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
      p_driver)
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes un servicio activo.';
  end;
  return t;
end;
$function$;
revoke execute on function public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text, text, text, text, text, text, numeric, text, text, text, uuid) from public, anon;
grant execute on function public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text, text, text, text, text, text, numeric, text, text, text, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.accept_trip(p_trip bigint)
 RETURNS trips
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_vehicle text;
  t public.trips;
begin
  select vehicle_type into v_vehicle from public.drivers
  where id = v_uid and status = 'aprobado' and online;
  if v_vehicle is null then
    raise exception 'Debes estar aprobado y conectado para aceptar viajes.';
  end if;
  begin
    update public.trips
       set driver_id = v_uid, status = 'aceptado', accepted_at = now()
     where id = p_trip and status = 'buscando' and vehicle_type = v_vehicle
       and (requested_driver is null or requested_driver = v_uid)
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes un viaje activo.';
  end;
  if t.id is null then
    raise exception 'Este viaje ya no está disponible.';
  end if;
  return t;
end;
$function$;

-- Soltar el viaje para que lo vean todos los conductores (lo hace el pasajero o el conductor elegido)
create or replace function public.release_trip(p_trip bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); t public.trips;
begin
  update public.trips set requested_driver = null
   where id = p_trip and status = 'buscando' and requested_driver is not null
     and (passenger_id = v_uid or requested_driver = v_uid)
  returning * into t;
  if t.id is null then raise exception 'Este viaje ya no está esperando a ese conductor.'; end if;
  perform private.call_push(jsonb_build_object('event', 'new_trip', 'trip', t.id));
end;
$$;
revoke execute on function public.release_trip(bigint) from public, anon;
grant execute on function public.release_trip(bigint) to authenticated;

drop policy if exists trips_select on public.trips;
create policy trips_select on public.trips for select to authenticated using (
  passenger_id = (select auth.uid()) or driver_id = (select auth.uid())
  or (status = 'buscando' and vehicle_type = (select private.my_driver_vehicle())
      and (requested_driver is null or requested_driver = (select auth.uid())))
  or (select private.is_staff())
);
