-- El teléfono del cliente ya no se lee directo de profiles.
-- Solo se entrega con phones_of(): a uno mismo, al staff, al pasajero el de su conductor
-- durante el viaje, y al conductor el del pasajero solo cuando marcó "Ya llegué".

create or replace function public.phones_of(p_ids uuid[])
returns table (id uuid, phone text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.phone from public.profiles p
  where p.id = any(p_ids) and p.phone is not null and (
    p.id = (select auth.uid())
    or (select private.is_staff())
    or exists (select 1 from public.trips t where t.passenger_id = (select auth.uid()) and t.driver_id = p.id
               and t.status in ('aceptado', 'llego', 'en_viaje'))
    or exists (select 1 from public.trips t where t.driver_id = (select auth.uid()) and t.passenger_id = p.id
               and t.status = 'llego')
  );
$$;
revoke all on function public.phones_of(uuid[]) from public, anon;
grant execute on function public.phones_of(uuid[]) to authenticated;

-- El permiso directo se quita mañana (21-dic 10:00 UTC), cuando todas las apps ya
-- se actualizaron a la versión que usa phones_of(); así nadie queda con la app rota.
select cron.schedule('ocultar-telefono', '0 10 21 12 *',
  $c$revoke select (phone) on public.profiles from authenticated, anon; select cron.unschedule('ocultar-telefono');$c$);
