-- Zonas de MachiGo (solo MachiGo).
-- 'mq' = Machiques · 'sj' = San José de Perijá, Las Piedras, Calle Larga y Los Chichíes.
-- La zona sale sola del GPS (nadie la asigna): gana el pueblo más cercano al punto.
--  · Viaje: zona del punto donde recogen al pasajero.
--  · Conductor: zona de su última ubicación. Solo le llegan (y ve) los viajes de su zona.
--  · Persona: zona donde se registró (home_zone), para que el admin vea de dónde es.

-- Zona San José: más cerca de esos pueblos que de Machiques y a menos de ~10 km de alguno. Todo lo demás, Machiques.
create or replace function public.zone_of(p_lat double precision, p_lng double precision)
returns text language sql immutable parallel safe set search_path = '' as $$
  with d as (select (p_lat - 10.0596) ^ 2 + ((p_lng + 72.5463) * 0.985) ^ 2 as mq,
    least((p_lat - 10.0137) ^ 2 + ((p_lng + 72.3950) * 0.985) ^ 2,   -- San José de Perijá
          (p_lat - 10.0493) ^ 2 + ((p_lng + 72.4226) * 0.985) ^ 2,   -- Las Piedras
          (p_lat - 9.9412) ^ 2 + ((p_lng + 72.4212) * 0.985) ^ 2,    -- Calle Larga
          (p_lat - 10.0404) ^ 2 + ((p_lng + 72.4481) * 0.985) ^ 2) as sj)  -- Los Chichíes
  select case when p_lat is null or p_lng is null then null
    when d.sj < d.mq and d.sj <= 0.0081 then 'sj' else 'mq' end from d;
$$;
grant execute on function public.zone_of(double precision, double precision) to anon, authenticated;

alter table public.trips add column zone text generated always as (public.zone_of(origin_lat, origin_lng)) stored;
alter table public.drivers add column zone text generated always as (public.zone_of(lat, lng)) stored;

alter table public.profiles add column home_zone text check (home_zone in ('mq', 'sj'));

-- La app la llama al tener el GPS de la persona; solo se guarda la primera vez.
create or replace function public.set_home_zone(p_lat double precision, p_lng double precision)
returns text language plpgsql security definer set search_path = '' as $$
declare z text := public.zone_of(p_lat, p_lng);
begin
  if auth.uid() is null or z is null then return null; end if;
  update public.profiles set home_zone = z where id = auth.uid() and home_zone is null;
  return (select home_zone from public.profiles where id = auth.uid());
end $$;
revoke all on function public.set_home_zone(double precision, double precision) from public, anon;
grant execute on function public.set_home_zone(double precision, double precision) to authenticated;

-- Los que ya existen: por la ubicación del conductor o el primer viaje; si no hay dato, Machiques.
update public.profiles p set home_zone = coalesce(
  (select d.zone from public.drivers d where d.id = p.id),
  (select t.zone from public.trips t where t.passenger_id = p.id and t.zone is not null order by t.created_at limit 1),
  'mq');

-- Admin: personas con su zona.
drop function public.admin_people();
create function public.admin_people()
 returns table(id uuid, full_name text, phone text, email text, cedula text, created_at timestamptz, last_sign_in_at timestamptz, role text, staff boolean, driver_status text, vehicle text, plate text, business text, viajes integer, zone text)
 language plpgsql stable security definer set search_path to ''
as $function$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  return query
  select u.id, p.full_name, p.phone, u.email::text, i.cedula, u.created_at, u.last_sign_in_at,
         p.role, coalesce(p.staff, false), d.status, d.vehicle_type, d.plate,
         (select string_agg(b.name, ', ') from public.businesses b where b.owner_id = u.id),
         (select count(*)::int from public.trips t where t.passenger_id = u.id and t.status = 'completado'),
         p.home_zone
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.identity_docs i on i.user_id = u.id
  left join public.drivers d on d.id = u.id
  where u.deleted_at is null
  order by u.created_at desc;
end $function$;
revoke all on function public.admin_people() from public, anon;
grant execute on function public.admin_people() to authenticated;
