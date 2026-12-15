-- Cédula de identidad y "Personas" (base de datos de usuarios) para el administrador.
-- La cédula solo la ven el administrador y la propia persona. Nadie más (ni ayudantes, ni conductores, ni pasajeros).

create table if not exists public.identity_docs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  cedula text not null unique check (cedula ~ '^[VE]-[0-9]{6,9}$'),
  created_at timestamptz not null default now()
);
alter table public.identity_docs enable row level security;
drop policy if exists identity_select on public.identity_docs;
create policy identity_select on public.identity_docs for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
revoke all on public.identity_docs from anon, authenticated;
grant select on public.identity_docs to authenticated;
grant all on public.identity_docs to service_role;

-- "v 12.345.678" / "12345678" / "E-1234567" -> "V-12345678"
create or replace function private.norm_cedula(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare s text := upper(regexp_replace(coalesce(p, ''), '[\s\.\-]', '', 'g')); l text := 'V';
begin
  if s ~ '^[VE]' then l := left(s, 1); s := substr(s, 2); end if;
  s := regexp_replace(s, '^0+', '');
  if s !~ '^[0-9]{6,9}$' then return null; end if;
  return l || '-' || s;
end $$;

-- La persona registra su cédula una sola vez (si se equivoca, la corrige el administrador).
create or replace function public.set_my_cedula(p_cedula text)
returns text language plpgsql security definer set search_path = '' as $$
declare v text := private.norm_cedula(p_cedula); me uuid := auth.uid();
begin
  if me is null then raise exception 'Inicia sesión.'; end if;
  if v is null then raise exception 'Escribe tu cédula, por ejemplo V-12345678.'; end if;
  if exists (select 1 from public.identity_docs where user_id = me) then
    raise exception 'Tu cédula ya está registrada. Si hay un error, escríbele al administrador.';
  end if;
  if exists (select 1 from public.identity_docs where cedula = v) then
    raise exception 'Esa cédula ya está registrada en otra cuenta.';
  end if;
  insert into public.identity_docs (user_id, cedula) values (me, v);
  return v;
end $$;
revoke all on function public.set_my_cedula(text) from public, anon;
grant execute on function public.set_my_cedula(text) to authenticated;

-- El administrador corrige o borra la cédula de alguien (p_cedula vacío = borrar).
create or replace function public.admin_set_cedula(p_user uuid, p_cedula text)
returns text language plpgsql security definer set search_path = '' as $$
declare v text := private.norm_cedula(p_cedula);
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  if coalesce(trim(p_cedula), '') = '' then delete from public.identity_docs where user_id = p_user; return null; end if;
  if v is null then raise exception 'Cédula inválida. Ejemplo: V-12345678.'; end if;
  if exists (select 1 from public.identity_docs where cedula = v and user_id <> p_user) then
    raise exception 'Esa cédula ya está registrada en otra cuenta.';
  end if;
  insert into public.identity_docs (user_id, cedula) values (p_user, v)
    on conflict (user_id) do update set cedula = excluded.cedula;
  return v;
end $$;
revoke all on function public.admin_set_cedula(uuid, text) from public, anon;
grant execute on function public.admin_set_cedula(uuid, text) to authenticated;

-- Base de datos de personas: pasajeros, conductores y emprendedores. Solo el administrador.
create or replace function public.admin_people()
returns table (id uuid, full_name text, phone text, email text, cedula text, created_at timestamptz,
               last_sign_in_at timestamptz, role text, staff boolean, driver_status text, vehicle text,
               plate text, business text, viajes integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  return query
  select u.id, p.full_name, p.phone, u.email::text, i.cedula, u.created_at, u.last_sign_in_at,
         p.role, coalesce(p.staff, false), d.status, d.vehicle_type, d.plate,
         (select string_agg(b.name, ', ') from public.businesses b where b.owner_id = u.id),
         (select count(*)::int from public.trips t where t.passenger_id = u.id and t.status = 'completado')
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.identity_docs i on i.user_id = u.id
  left join public.drivers d on d.id = u.id
  where u.deleted_at is null
  order by u.created_at desc;
end $$;
revoke all on function public.admin_people() from public, anon;
grant execute on function public.admin_people() to authenticated;
