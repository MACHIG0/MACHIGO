-- Segundo vehículo por conductor (ej. tiene carro y moto). El extra se aprueba aparte; al cambiar,
-- los datos se intercambian con el principal, así viajes, precios y QR siguen igual.
alter table public.drivers
  add column if not exists alt_vehicle_type text check (alt_vehicle_type in ('moto','carro')),
  add column if not exists alt_vehicle_desc text,
  add column if not exists alt_plate text,
  add column if not exists alt_vehicle_doc_path text,
  add column if not exists alt_helmet_path text,
  add column if not exists alt_helmet_ok boolean not null default false,
  add column if not exists alt_status text check (alt_status in ('pendiente','aprobado','rechazado')),
  add column if not exists alt_at timestamptz;
alter table public.drivers add column if not exists alt_vehicle_photo_url text, add column if not exists alt_vehicle_photo_ok boolean not null default false;

create or replace function public.driver_alt_vehicle_submit(p_type text, p_desc text, p_plate text, p_doc_path text, p_helmet_path text default null, p_helmet_ok boolean default false)
returns void language plpgsql security definer set search_path = public, private as $$
declare d public.drivers; v_uid uuid := auth.uid();
begin
  select * into d from public.drivers where id = v_uid;
  if not found then raise exception 'Primero regístrate como conductor.'; end if;
  if d.status <> 'aprobado' then raise exception 'Tu registro principal todavía no está aprobado.'; end if;
  if p_type not in ('moto','carro') then raise exception 'Tipo de vehículo no válido.'; end if;
  if p_type = d.vehicle_type then raise exception 'Ya tienes registrado un vehículo de ese tipo.'; end if;
  if char_length(btrim(coalesce(p_desc,''))) < 3 then raise exception 'Escribe la marca, el modelo y el color.'; end if;
  if char_length(btrim(coalesce(p_plate,''))) < 4 then raise exception 'Escribe la placa.'; end if;
  if p_doc_path is null or split_part(p_doc_path, '/', 1) <> v_uid::text or not private.doc_exists(p_doc_path) then raise exception 'Sube los papeles del vehículo.'; end if;
  if p_type = 'moto' and (not coalesce(p_helmet_ok, false) or p_helmet_path is null or split_part(p_helmet_path, '/', 1) <> v_uid::text or not private.doc_exists(p_helmet_path)) then
    raise exception 'Para la moto sube la foto del casco y confirma que tienes casco para el pasajero.'; end if;
  update public.drivers set alt_vehicle_type = p_type, alt_vehicle_desc = btrim(p_desc), alt_plate = upper(btrim(p_plate)),
    alt_vehicle_doc_path = p_doc_path, alt_helmet_path = case when p_type = 'moto' then p_helmet_path end, alt_helmet_ok = p_type = 'moto' and coalesce(p_helmet_ok, false),
    alt_status = 'pendiente', alt_at = now() , alt_vehicle_photo_url = null, alt_vehicle_photo_ok = false
  where id = v_uid;
end $$;

create or replace function public.driver_alt_vehicle_remove()
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.drivers set alt_vehicle_type = null, alt_vehicle_desc = null, alt_plate = null, alt_vehicle_doc_path = null, alt_helmet_path = null,
    alt_helmet_ok = false, alt_status = null, alt_at = null , alt_vehicle_photo_url = null, alt_vehicle_photo_ok = false where id = auth.uid();
end $$;

-- Cambiar de vehículo: solo desconectado, sin viaje activo y con el extra aprobado
create or replace function public.driver_switch_vehicle()
returns text language plpgsql security definer set search_path = public as $$
declare d public.drivers;
begin
  select * into d from public.drivers where id = auth.uid() for update;
  if not found then raise exception 'No eres conductor.'; end if;
  if d.alt_status is distinct from 'aprobado' then raise exception 'Tu otro vehículo todavía no está aprobado.'; end if;
  if d.online then raise exception 'Desconéctate primero para cambiar de vehículo.'; end if;
  if exists (select 1 from public.trips where driver_id = d.id and status in ('aceptado','llego','en_viaje')) then raise exception 'Termina tu viaje antes de cambiar de vehículo.'; end if;
  update public.drivers set
    vehicle_type = d.alt_vehicle_type, vehicle_desc = d.alt_vehicle_desc, plate = d.alt_plate, vehicle_doc_path = d.alt_vehicle_doc_path,
    helmet_path = d.alt_helmet_path, helmet_ok = d.alt_helmet_ok,
    alt_vehicle_type = d.vehicle_type, alt_vehicle_desc = d.vehicle_desc, alt_plate = d.plate, alt_vehicle_doc_path = d.vehicle_doc_path,
    alt_helmet_path = d.helmet_path, alt_helmet_ok = d.helmet_ok ,
    vehicle_photo_url = d.alt_vehicle_photo_url, vehicle_photo_ok = d.alt_vehicle_photo_ok, alt_vehicle_photo_url = d.vehicle_photo_url, alt_vehicle_photo_ok = d.vehicle_photo_ok
  where id = d.id;
  return d.alt_vehicle_type;
end $$;

create or replace function public.admin_alt_vehicle_set(p_driver uuid, p_status text)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_staff() then raise exception 'Solo administración.'; end if;
  if p_status not in ('aprobado','rechazado') then raise exception 'Estado no válido.'; end if;
  update public.drivers set alt_status = p_status where id = p_driver and alt_vehicle_type is not null;
  if not found then raise exception 'Ese conductor no tiene otro vehículo registrado.'; end if;
end $$;

revoke all on function public.driver_alt_vehicle_submit(text, text, text, text, text, boolean), public.driver_alt_vehicle_remove(), public.driver_switch_vehicle(), public.admin_alt_vehicle_set(uuid, text) from public, anon;
grant execute on function public.driver_alt_vehicle_submit(text, text, text, text, text, boolean), public.driver_alt_vehicle_remove(), public.driver_switch_vehicle(), public.admin_alt_vehicle_set(uuid, text) to authenticated;
