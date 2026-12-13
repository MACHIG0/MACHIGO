-- MachiGo · Lugares populares que agrega el admin (aparecen en el buscador de direcciones)
create table public.places (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) between 2 and 80),
  kind text not null default 'Lugar' check (length(kind) between 2 and 30),
  lat double precision not null check (lat between 9.5 and 10.6),
  lng double precision not null check (lng between -73.2 and -72.0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.places enable row level security;
revoke all on public.places from anon, authenticated;
grant select on public.places to authenticated;
grant insert (name, kind, lat, lng), update (name, kind, lat, lng, active), delete on public.places to authenticated;
create policy places_select on public.places for select to authenticated using (active or (select private.is_admin()));
create policy places_insert on public.places for insert to authenticated with check ((select private.is_admin()));
create policy places_update on public.places for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy places_delete on public.places for delete to authenticated using ((select private.is_admin()));
