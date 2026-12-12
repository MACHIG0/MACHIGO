-- MachiGo: seguridad (RLS), permisos y funciones del servidor

----------------------------------------------------------------------
-- Funciones auxiliares privadas (el esquema private no se expone en la API)
----------------------------------------------------------------------
create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'admin'
  );
$$;

-- Tipo de vehículo del conductor que llama, solo si está aprobado
create or replace function private.my_driver_vehicle()
returns text language sql stable security definer set search_path = ''
as $$
  select vehicle_type from public.drivers
  where id = (select auth.uid()) and status = 'aprobado';
$$;

-- ¿El usuario que llama comparte un viaje con este otro usuario?
create or replace function private.shares_trip(p_other uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.trips
    where (passenger_id = (select auth.uid()) and driver_id = p_other)
       or (driver_id = (select auth.uid()) and passenger_id = p_other)
  );
$$;

-- ¿Tiene el usuario que llama un viaje ACTIVO con este otro usuario?
create or replace function private.has_active_trip_with(p_other uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.trips
    where status in ('aceptado', 'llego', 'en_viaje')
      and ((passenger_id = (select auth.uid()) and driver_id = p_other)
        or (driver_id = (select auth.uid()) and passenger_id = p_other))
  );
$$;

-- Distancia aproximada por calle en km (línea recta × 1,25)
create or replace function private.distance_km(a_lat double precision, a_lng double precision,
                                               b_lat double precision, b_lng double precision)
returns numeric language sql immutable set search_path = ''
as $$
  select round((2 * 6371 * asin(sqrt(
           power(sin(radians(b_lat - a_lat) / 2), 2)
         + cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng - a_lng) / 2), 2)
         )) * 1.25)::numeric, 2);
$$;

-- Valida un cupón; lanza un error con mensaje en español si no sirve
create or replace function private.check_coupon(p_code text, p_vehicle text, p_user uuid)
returns public.coupons language plpgsql stable security definer set search_path = ''
as $$
declare
  c public.coupons;
begin
  select * into c from public.coupons where code = upper(trim(p_code));
  if not found or not c.active then
    raise exception 'Ese cupón no existe o está pausado.';
  end if;
  if c.expires_on is not null and c.expires_on < (now() at time zone 'America/Caracas')::date then
    raise exception 'Ese cupón ya venció.';
  end if;
  if c.max_uses is not null and c.used_count >= c.max_uses then
    raise exception 'Ese cupón ya se agotó.';
  end if;
  if c.vehicle <> 'all' and c.vehicle <> p_vehicle then
    raise exception 'Ese cupón es solo para %.', c.vehicle;
  end if;
  if c.first_trip_only and exists (
       select 1 from public.trips where passenger_id = p_user and status = 'completado') then
    raise exception 'Ese cupón es solo para el primer viaje.';
  end if;
  if (select count(*) from public.coupon_redemptions
      where coupon_id = c.id and passenger_id = p_user) >= c.per_user_limit then
    raise exception 'Ya usaste este cupón.';
  end if;
  return c;
end;
$$;

-- Calcula precio, descuento y comisión de un viaje
create or replace function private.calc_trip(p_vehicle text,
  p_origin_lat double precision, p_origin_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision,
  p_code text, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  f public.fares;
  s public.app_settings;
  c public.coupons;
  v_km numeric;
  v_price numeric;
  v_disc numeric := 0;
  v_err text;
begin
  select * into f from public.fares where vehicle_type = p_vehicle;
  if not found then
    raise exception 'Tipo de vehículo no válido.';
  end if;
  select * into s from public.app_settings where id = 1;
  v_km := private.distance_km(p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng);
  v_price := round(greatest(f.minimum, f.base + f.per_km * v_km), 2);
  if coalesce(trim(p_code), '') <> '' then
    begin
      c := private.check_coupon(p_code, p_vehicle, p_user);
      v_disc := round(least(v_price,
                  case when c.discount_type = 'pct' then v_price * c.value / 100 else c.value end), 2);
    exception when others then
      v_err := sqlerrm;
      c := null;
    end;
  end if;
  return jsonb_build_object(
    'distance_km', v_km,
    'price', v_price,
    'discount', v_disc,
    'total', v_price - v_disc,
    'commission', round((v_price - v_disc) * s.commission_pct / 100, 2),
    'bs_rate', s.bs_rate,
    'total_bs', round((v_price - v_disc) * s.bs_rate, 2),
    'coupon_id', c.id,
    'coupon_code', c.code,
    'coupon_error', v_err
  );
end;
$$;

----------------------------------------------------------------------
-- Crear el perfil automáticamente al registrarse
----------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (new.id,
          coalesce(left(new.raw_user_meta_data ->> 'full_name', 80), ''),
          left(new.raw_user_meta_data ->> 'phone', 20));
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

----------------------------------------------------------------------
-- Permisos: nada por defecto, solo lo necesario
----------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;

grant select on public.profiles, public.drivers, public.fares, public.app_settings,
                public.coupons, public.trips, public.coupon_redemptions to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
grant insert (id, vehicle_type, vehicle_desc, plate) on public.drivers to authenticated;
grant update (online, lat, lng, location_at) on public.drivers to authenticated;
grant update on public.fares, public.app_settings to authenticated;
grant insert, update, delete on public.coupons to authenticated;

grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.my_driver_vehicle(),
                          private.shares_trip(uuid), private.has_active_trip_with(uuid) to authenticated;

----------------------------------------------------------------------
-- Reglas de acceso por fila (RLS)
----------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.drivers enable row level security;
alter table public.fares enable row level security;
alter table public.app_settings enable row level security;
alter table public.coupons enable row level security;
alter table public.trips enable row level security;
alter table public.coupon_redemptions enable row level security;

-- Perfiles: el tuyo, los de quien comparte viaje contigo, o todos si eres admin
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()) or private.shares_trip(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Conductores: tu ficha, la de tu conductor mientras el viaje está activo, o todas si eres admin
create policy drivers_select on public.drivers for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()) or private.has_active_trip_with(id));
create policy drivers_insert on public.drivers for insert to authenticated
  with check (id = (select auth.uid()));
-- Solo un conductor aprobado puede conectarse
create policy drivers_update on public.drivers for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and (status = 'aprobado' or not online));

-- Tarifas y ajustes: todos leen, solo el admin cambia
create policy fares_select on public.fares for select to authenticated using (true);
create policy fares_update on public.fares for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy settings_select on public.app_settings for select to authenticated using (true);
create policy settings_update on public.app_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Cupones: solo el admin los ve y los maneja (los pasajeros los validan con quote_trip)
create policy coupons_admin_select on public.coupons for select to authenticated
  using ((select private.is_admin()));
create policy coupons_admin_insert on public.coupons for insert to authenticated
  with check ((select private.is_admin()));
create policy coupons_admin_update on public.coupons for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy coupons_admin_delete on public.coupons for delete to authenticated
  using ((select private.is_admin()));

-- Viajes: los tuyos (como pasajero o conductor), los que buscan conductor
-- de tu tipo de vehículo si eres conductor aprobado, o todos si eres admin.
-- Nadie escribe directo: todo pasa por las funciones de abajo.
create policy trips_select on public.trips for select to authenticated
  using (
    passenger_id = (select auth.uid())
    or driver_id = (select auth.uid())
    or (status = 'buscando' and vehicle_type = (select private.my_driver_vehicle()))
    or (select private.is_admin())
  );

create policy redemptions_select on public.coupon_redemptions for select to authenticated
  using (passenger_id = (select auth.uid()) or (select private.is_admin()));

----------------------------------------------------------------------
-- Funciones públicas que usa la app
----------------------------------------------------------------------

-- Cotizar un viaje (precio, cupón, total en $ y Bs)
create or replace function public.quote_trip(p_vehicle text,
  p_origin_lat double precision, p_origin_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision,
  p_code text default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Debes iniciar sesión.';
  end if;
  return private.calc_trip(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng,
                           p_code, (select auth.uid()));
end;
$$;

-- Pedir un viaje
create or replace function public.request_trip(p_vehicle text,
  p_origin_lat double precision, p_origin_lng double precision, p_origin_label text,
  p_dest_lat double precision, p_dest_lng double precision, p_dest_label text,
  p_payment text, p_code text default null)
returns public.trips language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  q jsonb;
  t public.trips;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.';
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
      coupon_id, payment_method)
    values (v_uid, p_vehicle, p_origin_lat, p_origin_lng, left(p_origin_label, 120),
      p_dest_lat, p_dest_lng, left(p_dest_label, 120), (q ->> 'distance_km')::numeric,
      (q ->> 'price')::numeric, (q ->> 'discount')::numeric, (q ->> 'total')::numeric,
      (q ->> 'commission')::numeric, (q ->> 'bs_rate')::numeric,
      (q ->> 'coupon_id')::bigint, p_payment)
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes un viaje activo.';
  end;
  return t;
end;
$$;

-- El conductor acepta un viaje (solo uno puede ganarlo)
create or replace function public.accept_trip(p_trip bigint)
returns public.trips language plpgsql security definer set search_path = ''
as $$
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
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes un viaje activo.';
  end;
  if t.id is null then
    raise exception 'Este viaje ya no está disponible.';
  end if;
  return t;
end;
$$;

-- El conductor avanza el viaje: llegó → en viaje → completado
create or replace function public.advance_trip(p_trip bigint, p_status text)
returns public.trips language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  t public.trips;
begin
  select * into t from public.trips where id = p_trip and driver_id = v_uid for update;
  if not found then
    raise exception 'Viaje no encontrado.';
  end if;
  if not ((t.status = 'aceptado' and p_status = 'llego')
       or (t.status = 'llego' and p_status = 'en_viaje')
       or (t.status = 'en_viaje' and p_status = 'completado')) then
    raise exception 'No se puede pasar de % a %.', t.status, p_status;
  end if;
  update public.trips set
    status = p_status,
    arrived_at   = case when p_status = 'llego' then now() else arrived_at end,
    started_at   = case when p_status = 'en_viaje' then now() else started_at end,
    completed_at = case when p_status = 'completado' then now() else completed_at end
  where id = p_trip
  returning * into t;
  if p_status = 'completado' and t.coupon_id is not null then
    insert into public.coupon_redemptions (coupon_id, trip_id, passenger_id)
    values (t.coupon_id, t.id, t.passenger_id) on conflict do nothing;
    update public.coupons set used_count = used_count + 1 where id = t.coupon_id;
  end if;
  return t;
end;
$$;

-- Cancelar: el pasajero lo cancela; si cancela el conductor, el viaje vuelve a buscar conductor
create or replace function public.cancel_trip(p_trip bigint)
returns public.trips language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  t public.trips;
begin
  select * into t from public.trips where id = p_trip for update;
  if not found then
    raise exception 'Viaje no encontrado.';
  end if;
  if t.passenger_id = v_uid and t.status in ('buscando', 'aceptado', 'llego') then
    update public.trips set status = 'cancelado', cancelled_by = 'pasajero', cancelled_at = now()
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
$$;

-- El pasajero califica al conductor
create or replace function public.rate_trip(p_trip bigint, p_stars integer)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  t public.trips;
begin
  if p_stars not between 1 and 5 then
    raise exception 'La calificación va de 1 a 5.';
  end if;
  update public.trips set passenger_rating = p_stars
   where id = p_trip and passenger_id = (select auth.uid())
     and status = 'completado' and passenger_rating is null
  returning * into t;
  if not found then
    raise exception 'No puedes calificar este viaje.';
  end if;
  update public.drivers
     set rating = round((rating * rating_count + p_stars) / (rating_count + 1), 2),
         rating_count = rating_count + 1
   where id = t.driver_id;
end;
$$;

-- El admin aprueba o suspende conductores
create or replace function public.admin_set_driver_status(p_driver uuid, p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo el administrador puede hacer esto.';
  end if;
  if p_status not in ('pendiente', 'aprobado', 'suspendido') then
    raise exception 'Estado no válido.';
  end if;
  update public.drivers
     set status = p_status, online = (online and p_status = 'aprobado')
   where id = p_driver;
  if not found then
    raise exception 'Conductor no encontrado.';
  end if;
  update public.profiles
     set role = case when p_status = 'aprobado' then 'conductor' else 'pasajero' end
   where id = p_driver and role <> 'admin';
end;
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.quote_trip(text, double precision, double precision, double precision, double precision, text),
  public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text),
  public.accept_trip(bigint),
  public.advance_trip(bigint, text),
  public.cancel_trip(bigint),
  public.rate_trip(bigint, integer),
  public.admin_set_driver_status(uuid, text)
to authenticated;

----------------------------------------------------------------------
-- Tiempo real: la app escucha cambios en viajes y conductores
----------------------------------------------------------------------
alter publication supabase_realtime add table public.trips, public.drivers;
