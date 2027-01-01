-- El reto se recalculaba completo (GPS de todos los viajes) en cada apertura de la app.
-- Ahora reto_me lee una copia que se renueva, como mucho, cada 2 minutos y por una sola persona a la vez.
create table if not exists private.reto_cache (kind text not null, uid uuid, other uuid, trip_id bigint, completed_at timestamptz, dest_label text, km numeric, estado text, motivo text);
create index if not exists reto_cache_kind_uid on private.reto_cache (kind, uid);
create table if not exists private.reto_cache_at (id int primary key default 1 check (id = 1), at timestamptz not null);
alter table private.reto_cache enable row level security;
alter table private.reto_cache_at enable row level security;
insert into private.reto_cache_at values (1, '-infinity') on conflict do nothing;

create or replace function private.reto_refresh() returns void language plpgsql security definer set search_path to '' as $f$
begin
  if (select at from private.reto_cache_at where id = 1) > now() - interval '2 minutes' then return; end if;
  if not pg_try_advisory_xact_lock(725001) then return; end if; -- otro ya lo está renovando: se usa la copia anterior
  delete from private.reto_cache where kind is not null; -- el where es obligatorio desde la API (safeupdate)
  insert into private.reto_cache select k, s.* from unnest(array['conductor', 'pasajero']) k, lateral private.reto_scored(k) s;
  update private.reto_cache_at set at = now() where id = 1;
end $f$;

create or replace function private.reto_scored_c(p_kind text)
returns table(uid uuid, other uuid, trip_id bigint, completed_at timestamptz, dest_label text, km numeric, estado text, motivo text)
language sql stable security definer set search_path to '' as $f$
  select c.uid, c.other, c.trip_id, c.completed_at, c.dest_label, c.km, c.estado, c.motivo from private.reto_cache c where c.kind = p_kind;
$f$;
revoke all on function private.reto_refresh(), private.reto_scored_c(text) from public, anon, authenticated;

do $d$
declare d text;
begin
  d := pg_get_functiondef('private.reto_rank(text)'::regprocedure);
  d := replace(replace(d, 'private.reto_rank(', 'private.reto_rank_c('), 'private.reto_scored(', 'private.reto_scored_c(');
  execute d;
  revoke all on function private.reto_rank_c(text) from public, anon, authenticated;
  d := pg_get_functiondef('public.reto_me()'::regprocedure);
  if d not like '%reto_rank_c(%' then
    d := replace(replace(d, 'private.reto_rank(', 'private.reto_rank_c('), 'private.reto_scored(', 'private.reto_scored_c(');
    d := replace(d, ' STABLE SECURITY DEFINER', ' VOLATILE SECURITY DEFINER');
    d := replace(d, '  v_out := jsonb_build_object(''on'', true,', '  perform private.reto_refresh();' || chr(10) || '  v_out := jsonb_build_object(''on'', true,');
    execute d;
  end if;
end $d$;
