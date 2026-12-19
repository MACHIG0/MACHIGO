-- VillaGo · Avisos diarios (ruleta/racha a las 6 pm), 20 VillaPuntos por activar avisos y contador en Estadísticas.
-- Copiado de MachiGo (81 y 82) sin el Reto. Las motos ya pueden salir de la Villa: ver 20261219_58.
create table if not exists public.nudges_sent (user_id uuid not null references auth.users(id) on delete cascade, day date not null, kind text not null, primary key (user_id, day, kind));
alter table public.nudges_sent enable row level security;
revoke all on public.nudges_sent from anon, authenticated;

create or replace function private.nudge_ruleta()
returns int language plpgsql security definer set search_path = '' as $$
declare v_today date := private.vz_today(); v_n int := 0; u record;
begin
  if not exists (select 1 from public.wheel_prizes where active and weight > 0) then return 0; end if;
  for u in
    select ps.user_id uid, l.streak, l.last_day
    from (select distinct user_id from public.push_subscriptions) ps
    left join public.loyalty l on l.user_id = ps.user_id
    where not exists (select 1 from public.wheel_spins w where w.user_id = ps.user_id and w.kind = 'diario' and w.created_at > now() - interval '24 hours')
      and not exists (select 1 from public.nudges_sent x where x.user_id = ps.user_id and x.day = v_today and x.kind = 'ruleta')
  loop
    insert into public.nudges_sent values (u.uid, v_today, 'ruleta') on conflict do nothing;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', u.uid, 'tag', 'ruleta-diaria', 'url', './?v=g')
      || case when u.last_day = v_today - 1 and u.streak >= 2
         then jsonb_build_object('title', '🔥 Tu racha de ' || u.streak || ' días se pierde hoy',
                                 'body', 'Abre VillaGo antes de la medianoche para mantenerla, y de paso gira tu ruleta gratis.')
         else jsonb_build_object('title', '🎡 Tu giro gratis de hoy te espera',
                                 'body', 'Gira la ruleta de VillaGo y gana cupones de descuento o VillaPuntos.') end);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function private.daily_nudges()
returns void language plpgsql security definer set search_path = '' as $$
declare v_h int := extract(hour from now() at time zone 'America/Caracas');
begin
  if v_h = 18 then perform private.nudge_ruleta(); end if;
  delete from public.nudges_sent where day < private.vz_today() - 7;
end $$;

revoke all on function private.nudge_ruleta(), private.daily_nudges() from public, anon, authenticated;
select cron.schedule('avisos-diarios', '23 * * * *', 'select private.daily_nudges()');

create table if not exists public.push_bonus (
  user_id uuid primary key references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
alter table public.push_bonus enable row level security;
revoke all on public.push_bonus from anon, authenticated;

create or replace function public.push_bonus()
returns int language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_pts int := 20;
begin
  if v_uid is null then return 0; end if;
  if not exists (select 1 from public.push_subscriptions where user_id = v_uid) then return 0; end if;
  insert into public.push_bonus (user_id) values (v_uid) on conflict do nothing;
  if not found then return 0; end if;
  perform private.add_points(v_uid, v_pts, 'avisos', null, '🔔 Por activar los avisos');
  return v_pts;
end $$;
revoke all on function public.push_bonus() from public, anon;
grant execute on function public.push_bonus() to authenticated;

create or replace function public.visit_stats(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare
  today date := (now() at time zone 'America/Caracas')::date;
  n integer := greatest(1, least(coalesce(p_days, 30), 120));
  r jsonb;
begin
  if not private.is_admin() then raise exception 'Solo el admin puede ver las visitas'; end if;
  with firsts as (
    select visitor, min(day) as first_day from public.app_visits group by visitor
  ), days as (
    select d::date as day from generate_series(today - (n - 1), today, interval '1 day') d
  ), per_day as (
    select dd.day, count(v.visitor) as visitors, coalesce(sum(v.hits), 0) as hits, count(f.visitor) as nuevos
    from days dd
    left join public.app_visits v on v.day = dd.day
    left join firsts f on f.visitor = v.visitor and f.first_day = dd.day
    group by dd.day
  ), pf as (
    select user_id, min(created_at) first_at from public.push_subscriptions group by user_id
  )
  select jsonb_build_object(
    'today', (select jsonb_build_object('visitors', visitors, 'hits', hits, 'nuevos', nuevos) from per_day where day = today),
    'yesterday', (select visitors from per_day where day = today - 1),
    'd7', (select count(distinct visitor) from public.app_visits where day > today - 7),
    'd30', (select count(distinct visitor) from public.app_visits where day > today - 30),
    'total', (select count(distinct visitor) from public.app_visits),
    'installed', (select count(distinct visitor) from public.app_visits where day > today - 30 and standalone),
    'logged', (select count(distinct visitor) from public.app_visits where day > today - 30 and logged),
    'since', (select min(day) from public.app_visits),
    'push', jsonb_build_object(
      'users', (select count(*) from pf),
      'today', (select count(*) from pf where (first_at at time zone 'America/Caracas')::date = today),
      'accounts', (select count(*) from public.profiles)),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'visitors', visitors, 'hits', hits, 'nuevos', nuevos) order by day), '[]') from per_day),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('source', s, 'visitors', c) order by c desc), '[]')
                from (select coalesce(source, 'Directo') as s, count(distinct visitor) as c
                      from public.app_visits where day > today - 30 group by 1 order by 2 desc limit 8) x)
  ) into r;
  return r;
end;
$function$;

alter table public.points_ledger drop constraint points_ledger_reason_check;
alter table public.points_ledger add constraint points_ledger_reason_check
  check (reason = any (array['servicio', 'racha', 'ruleta', 'canje', 'admin', 'avisos']));
