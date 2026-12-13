-- MachiGo · Envíos y deliveries (comida, ropa, paquetes, documentos)
-- Un servicio puede ser un viaje de pasajero o un envío. Usa las mismas tarifas.

alter table public.trips
  add column service text not null default 'viaje' check (service in ('viaje', 'envio')),
  add column pkg_kind text check (pkg_kind in ('comida', 'ropa', 'paquete', 'documentos', 'otro')),
  add column pkg_desc text check (length(pkg_desc) <= 200),
  add column recipient_name text check (length(recipient_name) <= 80),
  add column recipient_phone text check (length(recipient_phone) <= 20),
  add column purchase_amount numeric(10, 2) check (purchase_amount between 0 and 10000),
  add column notes text check (length(notes) <= 200),
  add constraint trips_envio_datos check (service = 'viaje' or (pkg_kind is not null and length(trim(pkg_desc)) >= 2));

drop function public.request_trip(text, double precision, double precision, text,
  double precision, double precision, text, text, text);

create function public.request_trip(p_vehicle text,
  p_origin_lat double precision, p_origin_lng double precision, p_origin_label text,
  p_dest_lat double precision, p_dest_lng double precision, p_dest_label text,
  p_payment text, p_code text default null,
  p_service text default 'viaje', p_pkg_kind text default null, p_pkg_desc text default null,
  p_recipient_name text default null, p_recipient_phone text default null,
  p_purchase numeric default null, p_notes text default null)
returns public.trips language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_envio boolean := p_service = 'envio';
  q jsonb;
  t public.trips;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.';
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
$$;
revoke execute on function public.request_trip(text, double precision, double precision, text,
  double precision, double precision, text, text, text, text, text, text, text, text, numeric, text) from public, anon;
grant execute on function public.request_trip(text, double precision, double precision, text,
  double precision, double precision, text, text, text, text, text, text, text, text, numeric, text) to authenticated;

-- El uniforme exige al menos una calificación real (no solo el 5,0 inicial)
create or replace function public.admin_set_uniform(p_driver uuid, p_delivered boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  s public.app_settings;
  d public.drivers;
begin
  if not private.is_admin() then
    raise exception 'Solo el administrador puede hacer esto.';
  end if;
  select * into s from public.app_settings where id = 1;
  select * into d from public.drivers where id = p_driver;
  if d.id is null then
    raise exception 'Conductor no encontrado.';
  end if;
  if p_delivered and (d.rating_count = 0 or d.rating < s.uniform_min_rating or d.trips_done < s.uniform_min_trips) then
    raise exception 'Este conductor todavía no ha ganado el uniforme.';
  end if;
  update public.drivers
     set uniform_delivered = p_delivered,
         uniform_delivered_at = case when p_delivered then now() end
   where id = p_driver;
end;
$$;
