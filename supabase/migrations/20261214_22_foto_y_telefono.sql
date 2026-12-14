-- MachiGo · Foto de perfil obligatoria para conductores y verificación del celular por código.
-- El admin genera un código de 6 dígitos y se lo envía por WhatsApp al número del conductor;
-- el conductor lo escribe en la app y su número queda verificado.

alter table public.drivers
  add column verified_phone text,
  add column phone_verified_at timestamptz;
grant select (verified_phone, phone_verified_at) on public.drivers to authenticated;

create table public.phone_codes (
  driver_id uuid primary key references public.drivers(id) on delete cascade,
  phone text not null,
  code text not null check (code ~ '^\d{6}$'),
  tries integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.phone_codes enable row level security;
-- Solo el admin puede ver los códigos (para enviarlos); el conductor nunca los lee.
create policy phone_codes_admin on public.phone_codes for select to authenticated using ((select private.is_admin()));
grant select on public.phone_codes to authenticated;

create or replace function private.phone_digits(p text)
returns text language sql immutable set search_path = ''
as $$
  select case when d like '0%' then '58' || substr(d, 2) else d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x;
$$;

create or replace function private.has_avatar(p_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = p_id and avatar_url is not null and avatar_url <> ''); $$;

-- El admin pide un código nuevo para un conductor (vale 24 horas)
create or replace function public.admin_phone_code(p_driver uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_phone text; v_name text; v_code text;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  select p.phone, p.full_name into v_phone, v_name
    from public.drivers d join public.profiles p on p.id = d.id where d.id = p_driver;
  if not found then raise exception 'Conductor no encontrado.'; end if;
  if length(private.phone_digits(v_phone)) < 10 then raise exception 'Este conductor no tiene un número de teléfono válido.'; end if;
  v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
  insert into public.phone_codes (driver_id, phone, code)
  values (p_driver, private.phone_digits(v_phone), v_code)
  on conflict (driver_id) do update set phone = excluded.phone, code = excluded.code, tries = 0, created_at = now();
  return jsonb_build_object('code', v_code, 'phone', private.phone_digits(v_phone), 'name', v_name);
end;
$$;

-- El conductor escribe el código que le llegó por WhatsApp
-- Devuelve {ok, msg}: un código equivocado no lanza error para que el intento quede contado.
create or replace function public.verify_phone_code(p_code text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare c public.phone_codes; v_phone text;
begin
  select * into c from public.phone_codes where driver_id = (select auth.uid()) for update;
  if not found then raise exception 'Todavía no tienes un código. Pídele a MachiGo que te lo envíe por WhatsApp.'; end if;
  if c.created_at < now() - interval '24 hours' then raise exception 'El código venció. Pide uno nuevo a MachiGo.'; end if;
  if c.tries >= 5 then raise exception 'Demasiados intentos. Pide un código nuevo a MachiGo.'; end if;
  select private.phone_digits(phone) into v_phone from public.profiles where id = c.driver_id;
  if v_phone is distinct from c.phone then raise exception 'Cambiaste tu número. Pide un código nuevo a MachiGo.'; end if;
  if regexp_replace(coalesce(p_code, ''), '\D', '', 'g') <> c.code then
    update public.phone_codes set tries = tries + 1 where driver_id = c.driver_id;
    return jsonb_build_object('ok', false, 'msg', case when c.tries >= 4 then 'Código incorrecto. Ya no te quedan intentos: pide un código nuevo a MachiGo.'
      else format('Código incorrecto. Te quedan %s intentos.', 4 - c.tries) end);
  end if;
  update public.drivers set verified_phone = c.phone, phone_verified_at = now() where id = c.driver_id;
  delete from public.phone_codes where driver_id = c.driver_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Si el conductor cambia su número, deja de estar verificado
create or replace function private.phone_changed()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if private.phone_digits(new.phone) is distinct from private.phone_digits(old.phone) then
    update public.drivers set verified_phone = null, phone_verified_at = null where id = new.id and verified_phone is not null;
  end if;
  return new;
end;
$$;
create trigger profiles_phone_changed after update of phone on public.profiles
  for each row execute function private.phone_changed();

-- Sin foto de perfil no se puede conectar (solo al pasar de desconectado a conectado)
create or replace function private.driver_online_photo()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.online and not coalesce(old.online, false) and not private.has_avatar(new.id) then
    raise exception 'Sube tu foto de perfil para poder conectarte.';
  end if;
  return new;
end;
$$;
create trigger drivers_online_photo before update of online on public.drivers
  for each row execute function private.driver_online_photo();

-- Registro nuevo: además de los documentos, foto de perfil obligatoria
drop policy drivers_insert on public.drivers;
create policy drivers_insert on public.drivers for insert to authenticated
  with check (
    id = (select auth.uid())
    and private.has_avatar(id)
    and license_path is not null and private.doc_exists(license_path)
    and vehicle_doc_path is not null and private.doc_exists(vehicle_doc_path)
    and (vehicle_type <> 'moto'
         or (helmet_ok and helmet_path is not null and private.doc_exists(helmet_path))));

-- Para aprobar a un conductor: foto de perfil y número verificado
create or replace function public.admin_set_driver_status(p_driver uuid, p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
declare d public.drivers;
begin
  if not private.is_admin() then
    raise exception 'Solo el administrador puede hacer esto.';
  end if;
  if p_status not in ('pendiente', 'aprobado', 'suspendido') then
    raise exception 'Estado no válido.';
  end if;
  select * into d from public.drivers where id = p_driver;
  if not found then
    raise exception 'Conductor no encontrado.';
  end if;
  if p_status = 'aprobado' and d.status <> 'aprobado' then
    if not private.has_avatar(p_driver) then raise exception 'Para aprobarlo, primero debe subir su foto de perfil.'; end if;
    if d.verified_phone is null then raise exception 'Para aprobarlo, primero verifica su número: envíale el código por WhatsApp.'; end if;
  end if;
  update public.drivers
     set status = p_status, online = (online and p_status = 'aprobado')
   where id = p_driver;
  update public.profiles
     set role = case when p_status = 'aprobado' then 'conductor' else 'pasajero' end
   where id = p_driver and role <> 'admin';
end;
$$;

revoke execute on function public.admin_phone_code(uuid), public.verify_phone_code(text) from public, anon;
grant execute on function public.admin_phone_code(uuid), public.verify_phone_code(text) to authenticated;
revoke execute on function private.has_avatar(uuid) from public, anon;
grant execute on function private.has_avatar(uuid) to authenticated;
revoke execute on function private.phone_digits(text), private.phone_changed(), private.driver_online_photo() from public, anon, authenticated;
