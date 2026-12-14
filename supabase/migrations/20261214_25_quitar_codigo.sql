-- MachiGo · Se quita la verificación del número por código (decisión del dueño).
drop trigger if exists profiles_phone_changed on public.profiles;
drop function if exists private.phone_changed();
drop function if exists public.admin_phone_code(uuid);
drop function if exists public.verify_phone_code(text);
drop table if exists public.phone_codes;
drop function if exists private.phone_digits(text);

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
