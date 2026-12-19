-- MachiGo · 20 MachiPuntos por activar los avisos (una sola vez por cuenta) y contador en Estadísticas.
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
