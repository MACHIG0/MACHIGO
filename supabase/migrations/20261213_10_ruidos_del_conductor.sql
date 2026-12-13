-- MachiGo · Ruidos del conductor: mientras espera afuera ("llegó"), el conductor
-- toca un botón y al pasajero le suena en su teléfono. El admin escoge los sonidos.

-- Carpeta pública para los sonidos que sube el admin (máx. 300 KB, solo audio)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('honk-sounds', 'honk-sounds', true, 307200,
  array['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/webm']);
create policy honk_sounds_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'honk-sounds' and (select private.is_admin()));
create policy honk_sounds_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'honk-sounds' and (select private.is_admin()));
create policy honk_sounds_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'honk-sounds' and (select private.is_admin()));

-- Catálogo de sonidos. "url" es un archivo de la app (sounds/…) o uno subido por el admin.
create table public.honk_sounds (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) between 2 and 30),
  emoji text not null default '🔔' check (length(emoji) between 1 and 8),
  url text not null check (
    url ~ '^sounds/[a-z0-9-]+\.mp3$'
    or (length(url) < 300 and url like 'https://aqgoeqenrujpwfbmycex.supabase.co/storage/v1/object/public/honk-sounds/%')),
  storage_path text,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.honk_sounds enable row level security;
revoke all on public.honk_sounds from anon, authenticated;
grant select on public.honk_sounds to authenticated;
grant insert (name, emoji, url, storage_path, sort), update (name, emoji, active, sort), delete on public.honk_sounds to authenticated;
create policy honk_sounds_select on public.honk_sounds for select to authenticated using (active or (select private.is_admin()));
create policy honk_sounds_insert on public.honk_sounds for insert to authenticated with check ((select private.is_admin()));
create policy honk_sounds_update on public.honk_sounds for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy honk_sounds_delete on public.honk_sounds for delete to authenticated using ((select private.is_admin()));

insert into public.honk_sounds (name, emoji, url, sort) values
  ('Corneta', '🏍️', 'sounds/corneta.mp3', 1),
  ('Claxon', '🚗', 'sounds/claxon.mp3', 2),
  ('Fiu fiu', '😗', 'sounds/silbido.mp3', 3),
  ('Timbre', '🔔', 'sounds/timbre.mp3', 4),
  ('Toc toc', '🚪', 'sounds/toc-toc.mp3', 5),
  ('Payaso', '🤡', 'sounds/payaso.mp3', 6),
  ('Ba dum tss', '🥁', 'sounds/ba-dum-tss.mp3', 7);

-- Cada ruido enviado (el pasajero lo recibe en tiempo real)
create table public.trip_honks (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  sound_id bigint not null references public.honk_sounds (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index trip_honks_trip_idx on public.trip_honks (trip_id, created_at desc);
create index trip_honks_sound_idx on public.trip_honks (sound_id);
alter table public.trip_honks enable row level security;
revoke all on public.trip_honks from anon, authenticated;
grant select on public.trip_honks to authenticated;
create policy trip_honks_select on public.trip_honks for select to authenticated using (
  exists (select 1 from public.trips t where t.id = trip_id
          and (t.passenger_id = (select auth.uid()) or t.driver_id = (select auth.uid()))));
alter publication supabase_realtime add table public.trip_honks;

-- Enviar un ruido: solo el conductor del viaje, solo cuando ya llegó,
-- uno cada 3 segundos y máximo 15 por viaje. Notificación push como mucho cada 30 s.
create or replace function public.send_honk(p_trip bigint, p_sound bigint)
returns int language plpgsql security definer set search_path = ''
as $$
declare
  v_trip public.trips;
  v_last timestamptz;
  v_n int;
  v_id bigint;
begin
  select * into v_trip from public.trips where id = p_trip for update;
  if v_trip.id is null or v_trip.driver_id is distinct from (select auth.uid()) then
    raise exception 'Este viaje no es tuyo.';
  end if;
  if v_trip.status <> 'llego' then
    raise exception 'Los sonidos solo se pueden enviar cuando ya llegaste.';
  end if;
  if not exists (select 1 from public.honk_sounds where id = p_sound and active) then
    raise exception 'Ese sonido no está disponible.';
  end if;
  select max(created_at), count(*) into v_last, v_n from public.trip_honks where trip_id = p_trip;
  if v_n >= 15 then raise exception 'Ya enviaste el máximo de sonidos para este viaje.'; end if;
  if v_last > now() - interval '3 seconds' then raise exception 'Espera un momento antes de enviar otro sonido.'; end if;
  insert into public.trip_honks (trip_id, sound_id) values (p_trip, p_sound) returning id into v_id;
  if v_last is null or v_last < now() - interval '30 seconds' then
    perform private.call_push(jsonb_build_object('event', 'honk', 'trip', p_trip, 'honk', v_id));
  end if;
  return 14 - v_n;
end;
$$;
revoke execute on function public.send_honk(bigint, bigint) from public, anon;
grant execute on function public.send_honk(bigint, bigint) to authenticated;

-- La función de notificaciones necesita leer el ruido y su nombre
grant select on public.trip_honks, public.honk_sounds, public.profiles to service_role;
