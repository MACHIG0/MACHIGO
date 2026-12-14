-- Los conductores nuevos (pendientes) solo se aprueban con el número verificado.
-- Foto y número son opcionales para los ya aprobados (completan el perfil al 100 %).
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
  if p_status = 'aprobado' and d.status = 'pendiente' and d.verified_phone is null then
    raise exception 'Para aprobarlo, primero verifica su número: envíale el código por WhatsApp.';
  end if;
  update public.drivers
     set status = p_status, online = (online and p_status = 'aprobado')
   where id = p_driver;
  update public.profiles
     set role = case when p_status = 'aprobado' then 'conductor' else 'pasajero' end
   where id = p_driver and role <> 'admin';
end;
$$;
