-- Elegir conductor cercano: el pasajero ve los 5 conductores libres más cercanos (sin su ubicación exacta),
-- con el nombre a medias, la placa tapada y la foto del vehículo (opcional, revisada por MachiGo).
-- Si el elegido no acepta en 60 s, el viaje se suelta para todos.

alter table public.drivers add column if not exists vehicle_photo_url text;
alter table public.drivers add column if not exists vehicle_photo_ok boolean not null default false;
alter table public.trips add column if not exists requested_until timestamptz;

create or replace function private.mask_name(p text) returns text language sql immutable set search_path = '' as $$
  select case when p is null or btrim(p) = '' then 'Conductor'
    else split_part(btrim(p), ' ', 1) || case when position(' ' in btrim(p)) > 0
      then ' ' || upper(left(btrim(split_part(btrim(p), ' ', 2)), 1)) || '***' else '' end end;
$$;
create or replace function private.mask_plate(p text) returns text language sql immutable set search_path = '' as $$
  select case when length(coalesce(p, '')) < 5 then '***' else upper(left(p, 2)) || '***' || upper(right(p, 2)) end;
$$;

-- Los 5 conductores libres más cercanos. No devuelve coordenadas ni distancia exacta: solo minutos aproximados.
create or replace function public.nearby_drivers(p_vehicle text, p_lat double precision, p_lng double precision)
returns jsonb language sql stable security definer set search_path = '' as $$
  with c as (
    select d.id, p.full_name, p.avatar_url, d.vehicle_desc, d.plate, d.rating, d.rating_count, d.trips_done,
      case when d.vehicle_photo_ok then d.vehicle_photo_url end as photo,
      6371 * 2 * asin(sqrt(power(sin(radians(d.lat - p_lat) / 2), 2)
        + cos(radians(p_lat)) * cos(radians(d.lat)) * power(sin(radians(d.lng - p_lng) / 2), 2))) as km
    from public.drivers d join public.profiles p on p.id = d.id
    where (select auth.uid()) is not null and p_vehicle in ('moto', 'carro')
      and p_lat between -90 and 90 and p_lng between -180 and 180
      and d.status = 'aprobado' and d.online and d.vehicle_type = p_vehicle
      and d.lat is not null and d.location_at > now() - interval '10 minutes'
      and d.id <> (select auth.uid())
      and not exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('aceptado', 'llego', 'en_viaje'))
  ), top as (select * from c where km <= 6 order by km limit 5)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', private.mask_name(full_name), 'avatar_url', avatar_url,
      'vehicle_desc', vehicle_desc, 'plate', private.mask_plate(plate), 'rating', rating, 'rating_count', rating_count,
      'trips', trips_done, 'photo', photo,
      'min', greatest(1, ceil(km / case when p_vehicle = 'moto' then 25 else 22 end * 60 + 1))::int) order by km), '[]'::jsonb)
  from top;
$$;
revoke execute on function public.nearby_drivers(text, double precision, double precision) from public, anon;
grant execute on function public.nearby_drivers(text, double precision, double precision) to authenticated;

-- Foto del vehículo: la sube el conductor (bucket avatars, su carpeta) y queda en revisión
create or replace function public.set_vehicle_photo(p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if not exists (select 1 from public.drivers where id = v_uid) then raise exception 'Solo los conductores pueden subir la foto del vehículo.'; end if;
  if p_url is not null and p_url not like '%/storage/v1/object/public/avatars/' || v_uid::text || '/vehiculo%' then
    raise exception 'Foto no válida.';
  end if;
  update public.drivers set vehicle_photo_url = p_url, vehicle_photo_ok = false where id = v_uid;
end;
$$;
revoke execute on function public.set_vehicle_photo(text) from public, anon;
grant execute on function public.set_vehicle_photo(text) to authenticated;

-- MachiGo (admin o ayudante) aprueba o rechaza la foto
create or replace function public.admin_vehicle_photo(p_driver uuid, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'Solo MachiGo puede revisar fotos.'; end if;
  if p_ok then update public.drivers set vehicle_photo_ok = true where id = p_driver and vehicle_photo_url is not null;
  else update public.drivers set vehicle_photo_ok = false, vehicle_photo_url = null where id = p_driver; end if;
end;
$$;
revoke execute on function public.admin_vehicle_photo(uuid, boolean) from public, anon;
grant execute on function public.admin_vehicle_photo(uuid, boolean) to authenticated;

-- request_trip: p_pick_secs = segundos que se espera al conductor elegido (null = sin límite, como el QR)
drop function if exists public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text, text, text, text, text, text, numeric, text, text, text, uuid);
CREATE OR REPLACE FUNCTION public.request_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text, p_code text DEFAULT NULL::text, p_service text DEFAULT 'viaje'::text, p_pkg_kind text DEFAULT NULL::text, p_pkg_desc text DEFAULT NULL::text, p_recipient_name text DEFAULT NULL::text, p_recipient_phone text DEFAULT NULL::text, p_purchase numeric DEFAULT NULL::numeric, p_notes text DEFAULT NULL::text, p_origin_note text DEFAULT NULL::text, p_dest_note text DEFAULT NULL::text, p_driver uuid DEFAULT NULL::uuid, p_pick_secs integer DEFAULT NULL::integer)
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
    raise exception 'Cancelaste varios pedidos seguidos y tu cuenta quedó en pausa. Podrás pedir de nuevo el % a las %. Si fue un error, escríbele a MachiGo.',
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
      purchase_amount, notes, origin_note, dest_note, requested_driver, requested_until)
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
      case when p_driver is not null and p_pick_secs is not null then now() + make_interval(secs => least(greatest(p_pick_secs, 30), 300)) end)
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes un servicio activo.';
  end;
  return t;
end;
$function$;
revoke execute on function public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text, text, text, text, text, text, numeric, text, text, text, uuid, integer) from public, anon;
grant execute on function public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text, text, text, text, text, text, numeric, text, text, text, uuid, integer) to authenticated;

-- Pasado el tiempo de espera, cualquier conductor puede verlo y aceptarlo (aunque el pasajero haya cerrado la app)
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
       and (requested_driver is null or requested_driver = v_uid or requested_until < now())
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

create or replace function public.release_trip(p_trip bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); t public.trips;
begin
  update public.trips set requested_driver = null, requested_until = null
   where id = p_trip and status = 'buscando' and requested_driver is not null
     and (passenger_id = v_uid or requested_driver = v_uid)
  returning * into t;
  if t.id is null then raise exception 'Este viaje ya no está esperando a ese conductor.'; end if;
  perform private.call_push(jsonb_build_object('event', 'new_trip', 'trip', t.id));
end;
$$;

drop policy if exists trips_select on public.trips;
create policy trips_select on public.trips for select to authenticated using (
  passenger_id = (select auth.uid()) or driver_id = (select auth.uid())
  or (status = 'buscando' and vehicle_type = (select private.my_driver_vehicle())
      and (requested_driver is null or requested_driver = (select auth.uid()) or requested_until < now()))
  or (select private.is_staff())
);
