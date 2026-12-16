-- Activos = conductores aprobados con "en línea" prendido (igual que el panel y que las alertas de viaje).
-- Se excluyen solo los que lo dejaron prendido y no mandan ubicación hace más de 24 horas.
create or replace function public.active_drivers() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('moto', count(*) filter (where d.vehicle_type = 'moto'), 'carro', count(*) filter (where d.vehicle_type = 'carro'))
  from public.drivers d where d.status = 'aprobado' and d.online and d.location_at > now() - interval '24 hours';
$$;
revoke all on function public.active_drivers() from public;
grant execute on function public.active_drivers() to anon, authenticated;
