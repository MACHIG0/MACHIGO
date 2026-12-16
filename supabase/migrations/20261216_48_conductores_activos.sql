-- Cuántas motos y carros están activos ahora (para la pantalla de pedir viaje).
-- Solo devuelve dos números: nunca nombres, ubicaciones ni ids de conductores.
-- "Activo" = aprobado, conectado y que mandó su ubicación en los últimos 15 minutos
-- (el indicador online solo puede quedar pegado si el teléfono se apagó).
create or replace function public.active_drivers()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'moto', count(*) filter (where d.vehicle_type = 'moto'),
    'carro', count(*) filter (where d.vehicle_type = 'carro'))
  from public.drivers d
  where d.status = 'aprobado' and d.online and d.location_at > now() - interval '15 minutes';
$$;
revoke all on function public.active_drivers() from public;
grant execute on function public.active_drivers() to anon, authenticated;
