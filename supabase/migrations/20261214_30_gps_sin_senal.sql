-- GPS resistente a cortes de señal: el teléfono del conductor guarda los puntos cuando no hay internet
-- y los manda todos juntos al volver la señal. Se guarda el recorrido del viaje activo y la última posición.
alter table public.drivers add column if not exists heading real;
alter table public.drivers add column if not exists speed real;
grant update (heading, speed) on public.drivers to authenticated;

create table if not exists public.trip_track (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.trips(id) on delete cascade,
  driver_id uuid not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  heading real,
  speed real,
  at timestamptz not null
);
create index if not exists trip_track_trip_at on public.trip_track (trip_id, at);
create index if not exists trip_track_driver on public.trip_track (driver_id);
alter table public.trip_track enable row level security;
revoke all on public.trip_track from anon, authenticated;
grant select on public.trip_track to authenticated;
-- Lo ven el pasajero del viaje, el conductor y el admin. Nadie escribe directo: solo push_track.
create policy trip_track_select on public.trip_track for select to authenticated using (
  driver_id = (select auth.uid())
  or (select private.is_admin())
  or exists (select 1 from public.trips t where t.id = trip_id and t.passenger_id = (select auth.uid()))
);

-- Convierte la lista [{lat,lng,heading,speed,ts}] (ts en milisegundos) en filas válidas
create or replace function private.track_points(p_points jsonb)
returns table (lat double precision, lng double precision, heading real, speed real, at timestamptz)
language sql immutable set search_path = ''
as $$
  select y.lat, y.lng,
         case when y.heading between 0 and 360 then y.heading end,
         case when y.speed between 0 and 100 then y.speed end,
         y.at
  from (
    select (e ->> 'lat')::double precision lat, (e ->> 'lng')::double precision lng,
           (e ->> 'heading')::real heading, (e ->> 'speed')::real speed,
           to_timestamp((e ->> 'ts')::double precision / 1000) at
    from (select e from jsonb_array_elements(case when jsonb_typeof(p_points) = 'array' then p_points else '[]'::jsonb end) e limit 300) x
    where (e ->> 'lat') ~ '^-?[0-9]+(\.[0-9]+)?$' and (e ->> 'lng') ~ '^-?[0-9]+(\.[0-9]+)?$' and (e ->> 'ts') ~ '^[0-9]+(\.[0-9]+)?$'
      and coalesce(e ->> 'heading', '0') ~ '^-?[0-9]+(\.[0-9]+)?$' and coalesce(e ->> 'speed', '0') ~ '^-?[0-9]+(\.[0-9]+)?$'
  ) y
  where y.lat between -90 and 90 and y.lng between -180 and 180
$$;

-- Recibe los puntos guardados en el teléfono: guarda el recorrido del viaje activo y la última posición
create or replace function public.push_track(p_points jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_trip bigint;
  v_n integer := 0;
  v_last record;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if not exists (select 1 from public.drivers where id = v_uid and status = 'aprobado') then
    raise exception 'Solo conductores aprobados.';
  end if;
  select id into v_trip from public.trips where driver_id = v_uid and status in ('aceptado', 'llego', 'en_viaje') limit 1;
  if v_trip is not null then
    insert into public.trip_track (trip_id, driver_id, lat, lng, heading, speed, at)
    select v_trip, v_uid, p.lat, p.lng, p.heading, p.speed, least(now(), p.at)
    from private.track_points(p_points) p where p.at > now() - interval '6 hours' order by p.at;
    get diagnostics v_n = row_count;
  end if;
  select p.lat, p.lng, p.heading, p.speed, least(now(), p.at) as at into v_last
  from private.track_points(p_points) p where p.at > now() - interval '6 hours' order by p.at desc limit 1;
  if found then
    update public.drivers set lat = v_last.lat, lng = v_last.lng, heading = v_last.heading, speed = v_last.speed, location_at = v_last.at
    where id = v_uid and (location_at is null or location_at < v_last.at);
  end if;
  if random() < 0.02 then
    delete from public.trip_track where at < now() - interval '30 days';
  end if;
  return v_n;
end;
$$;
revoke all on function private.track_points(jsonb) from public, anon, authenticated;
revoke all on function public.push_track(jsonb) from public, anon;
grant execute on function public.push_track(jsonb) to authenticated;
notify pgrst, 'reload schema';
