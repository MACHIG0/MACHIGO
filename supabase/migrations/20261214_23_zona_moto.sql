-- MachiGo · Fuera de Machiques y La Pastora solo hay servicio en carro.
-- Las zonas de moto son círculos (centro y radio en km) que el admin ajusta en Tarifas.
alter table public.app_settings add column moto_zones jsonb not null default
  '[{"name":"Machiques","lat":10.0632,"lng":-72.5512,"km":4},{"name":"La Pastora","lat":10.0537,"lng":-72.5069,"km":2}]'::jsonb
  check (jsonb_typeof(moto_zones) = 'array');

create or replace function private.in_moto_zone(p_lat double precision, p_lng double precision)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select bool_or(2 * 6371 * asin(sqrt(
             power(sin(radians(p_lat - (z ->> 'lat')::float8) / 2), 2)
           + cos(radians(p_lat)) * cos(radians((z ->> 'lat')::float8)) * power(sin(radians(p_lng - (z ->> 'lng')::float8) / 2), 2)))
           <= (z ->> 'km')::float8)
      from public.app_settings s, jsonb_array_elements(s.moto_zones) z where s.id = 1), true);
$$;

create or replace function private.trip_moto_zone()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.vehicle_type = 'moto' and not (private.in_moto_zone(new.origin_lat, new.origin_lng) and private.in_moto_zone(new.dest_lat, new.dest_lng)) then
    raise exception 'Fuera de Machiques y La Pastora solo hay servicio en carro. Elige Carro.';
  end if;
  return new;
end;
$$;
create trigger trips_moto_zone before insert on public.trips for each row execute function private.trip_moto_zone();

create or replace function private.order_moto_zone()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare b public.businesses;
begin
  if new.fulfillment = 'delivery' and new.vehicle = 'moto' then
    select * into b from public.businesses where id = new.business_id;
    if not (private.in_moto_zone(new.dest_lat, new.dest_lng) and (b.lat is null or private.in_moto_zone(b.lat, b.lng))) then
      raise exception 'Fuera de Machiques y La Pastora el delivery solo es en carro. Elige Carro.';
    end if;
  end if;
  return new;
end;
$$;
create trigger orders_moto_zone before insert on public.orders for each row execute function private.order_moto_zone();

revoke execute on function private.in_moto_zone(double precision, double precision), private.trip_moto_zone(), private.order_moto_zone() from public, anon, authenticated;

grant select (moto_zones), update (moto_zones) on public.app_settings to authenticated;

----------------------------------------------------------------------
-- Foto y número verificado: ya NO son obligatorios (solo completan el perfil al 100 %)
----------------------------------------------------------------------
drop trigger drivers_online_photo on public.drivers;
drop function private.driver_online_photo();

drop policy drivers_insert on public.drivers;
create policy drivers_insert on public.drivers for insert to authenticated
  with check (
    id = (select auth.uid())
    and license_path is not null and private.doc_exists(license_path)
    and vehicle_doc_path is not null and private.doc_exists(vehicle_doc_path)
    and (vehicle_type <> 'moto'
         or (helmet_ok and helmet_path is not null and private.doc_exists(helmet_path))));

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
