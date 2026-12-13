-- MachiGo · Requisitos del conductor (licencia, papeles del vehículo, casco)
-- y beneficio del Uniforme oficial MachiGo.

----------------------------------------------------------------------
-- 1. Documentos del conductor (bucket privado)
----------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-docs', 'driver-docs', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

-- Cada conductor sube solo a su carpeta ({su id}/...); el admin puede verlos todos.
create policy driver_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'driver-docs'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())));
create policy driver_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'driver-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy driver_docs_update on storage.objects for update to authenticated
  using (bucket_id = 'driver-docs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'driver-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ¿Existe de verdad el archivo subido? (para no aceptar rutas inventadas)
create or replace function private.doc_exists(p_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from storage.objects where bucket_id = 'driver-docs' and name = p_path);
$$;
revoke execute on function private.doc_exists(text) from public, anon;
grant execute on function private.doc_exists(text) to authenticated;

alter table public.drivers
  add column license_path text,
  add column vehicle_doc_path text,
  add column helmet_path text,
  add column helmet_ok boolean not null default false,
  add column uniform_delivered boolean not null default false,
  add column uniform_delivered_at timestamptz;

-- Los archivos deben estar dentro de la carpeta del propio conductor
alter table public.drivers add constraint drivers_docs_own_folder check (
  (license_path is null or license_path like id::text || '/%')
  and (vehicle_doc_path is null or vehicle_doc_path like id::text || '/%')
  and (helmet_path is null or helmet_path like id::text || '/%'));

grant insert (license_path, vehicle_doc_path, helmet_path, helmet_ok) on public.drivers to authenticated;

-- El registro solo se acepta con todos los requisitos completos
-- (para motos: foto del casco y confirmación obligatorias)
drop policy drivers_insert on public.drivers;
create policy drivers_insert on public.drivers for insert to authenticated
  with check (
    id = (select auth.uid())
    and license_path is not null and private.doc_exists(license_path)
    and vehicle_doc_path is not null and private.doc_exists(vehicle_doc_path)
    and (vehicle_type <> 'moto'
         or (helmet_ok and helmet_path is not null and private.doc_exists(helmet_path))));

----------------------------------------------------------------------
-- 2. Uniforme oficial MachiGo
----------------------------------------------------------------------
alter table public.app_settings
  add column uniform_min_rating numeric(3, 2) not null default 4.5 check (uniform_min_rating between 1 and 5),
  add column uniform_min_trips integer not null default 20 check (uniform_min_trips between 1 and 10000);

-- Viajes completados por cada conductor (lo lleva el servidor)
alter table public.drivers add column trips_done integer not null default 0;
update public.drivers d
   set trips_done = (select count(*) from public.trips t where t.driver_id = d.id and t.status = 'completado');

create or replace function private.count_completed_trip()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'completado' and old.status is distinct from 'completado' and new.driver_id is not null then
    update public.drivers set trips_done = trips_done + 1 where id = new.driver_id;
  end if;
  return new;
end;
$$;
revoke execute on function private.count_completed_trip() from public, anon, authenticated;
create trigger trips_count_completed
  after update of status on public.trips
  for each row execute function private.count_completed_trip();

-- El admin marca el uniforme como entregado (solo si el conductor ya lo ganó)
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
  if p_delivered and (d.rating < s.uniform_min_rating or d.trips_done < s.uniform_min_trips) then
    raise exception 'Este conductor todavía no ha ganado el uniforme.';
  end if;
  update public.drivers
     set uniform_delivered = p_delivered,
         uniform_delivered_at = case when p_delivered then now() end
   where id = p_driver;
end;
$$;
revoke execute on function public.admin_set_uniform(uuid, boolean) from public, anon;
grant execute on function public.admin_set_uniform(uuid, boolean) to authenticated;
