-- El conductor ve la foto, el primer nombre y los viajes hechos de quien pide, solo en los pedidos que ya le llegan a él
create function public.open_pax() returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_object_agg(x.id, jsonb_build_object('n', x.n, 'a', x.avatar_url, 't', x.t)), '{}'::jsonb) from (
    select t.id, split_part(btrim(coalesce(p.full_name, '')), ' ', 1) || coalesce(' ' || nullif(upper(left(split_part(btrim(coalesce(p.full_name, '')), ' ', 2), 1)), '') || '.', '') n, p.avatar_url,
      (select count(*) from public.trips h where h.passenger_id = t.passenger_id and h.status = 'completado') t
    from public.trips t join public.drivers d on d.id = (select auth.uid()) and d.status = 'aprobado' and d.vehicle_type = t.vehicle_type
      join public.profiles p on p.id = t.passenger_id
    where t.status = 'buscando' and t.passenger_id <> d.id and (t.requested_driver is null or t.requested_driver = d.id or t.requested_until < now())
    order by t.created_at limit 20) x $$;
revoke all on function public.open_pax() from public, anon;
grant execute on function public.open_pax() to authenticated;
