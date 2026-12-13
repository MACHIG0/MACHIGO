-- Visitas a la app: cuántas personas abren el enlace (con o sin cuenta).
-- Cada navegador guarda un identificador al azar (no se guarda IP ni datos personales).
-- Una fila por visitante y día; "hits" cuenta las sesiones de ese día.

create table if not exists public.app_visits (
  day date not null,
  visitor uuid not null,
  hits integer not null default 1,
  source text,
  standalone boolean not null default false,
  logged boolean not null default false,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (day, visitor)
);
create index if not exists app_visits_visitor_idx on public.app_visits (visitor, day);
alter table public.app_visits enable row level security;
revoke all on public.app_visits from anon, authenticated;

create or replace function public.log_visit(p_visitor uuid, p_source text default null, p_standalone boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_visitor is null then return; end if;
  insert into public.app_visits (day, visitor, source, standalone, logged)
  values ((now() at time zone 'America/Caracas')::date, p_visitor,
          left(nullif(btrim(p_source), ''), 40), coalesce(p_standalone, false), auth.uid() is not null)
  on conflict (day, visitor) do update set
    hits = least(public.app_visits.hits + 1, 1000),
    last_at = now(),
    standalone = public.app_visits.standalone or excluded.standalone,
    logged = public.app_visits.logged or excluded.logged,
    source = coalesce(public.app_visits.source, excluded.source);
end;
$$;
revoke all on function public.log_visit(uuid, text, boolean) from public;
grant execute on function public.log_visit(uuid, text, boolean) to anon, authenticated;

-- Resumen para el admin
create or replace function public.visit_stats(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
    select dd.day,
           count(v.visitor) as visitors,
           coalesce(sum(v.hits), 0) as hits,
           count(f.visitor) as nuevos
    from days dd
    left join public.app_visits v on v.day = dd.day
    left join firsts f on f.visitor = v.visitor and f.first_day = dd.day
    group by dd.day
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
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'visitors', visitors, 'hits', hits, 'nuevos', nuevos) order by day), '[]') from per_day),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('source', s, 'visitors', c) order by c desc), '[]')
                from (select coalesce(source, 'Directo') as s, count(distinct visitor) as c
                      from public.app_visits where day > today - 30 group by 1 order by 2 desc limit 8) x)
  ) into r;
  return r;
end;
$$;
revoke all on function public.visit_stats(integer) from public;
grant execute on function public.visit_stats(integer) to authenticated;
