-- Inglés diario v2: XP, liga semanal, cofre al terminar cada unidad (cada 5 lecciones) y práctica limitada.
alter table public.english_progress
  add column xp int not null default 0,
  add column week_start date,
  add column week_xp int not null default 0,
  add column practice_day date,
  add column practice_n int not null default 0,
  add column perfect int not null default 0;
create index english_progress_week_idx on public.english_progress (week_start, week_xp desc);

create or replace function private.vz_monday() returns date language sql stable set search_path = ''
as $$ select date_trunc('week', (now() at time zone 'America/Caracas'))::date; $$;

create or replace function public.english_me()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'lesson', coalesce(e.lesson, 0),
    'done_today', coalesce(e.last_day = private.vz_today(), false),
    'days', coalesce(e.days, 0),
    'correct', coalesce(e.correct, 0),
    'xp', coalesce(e.xp, 0),
    'week_xp', case when e.week_start = private.vz_monday() then e.week_xp else 0 end,
    'practice_left', 2 - case when e.practice_day = private.vz_today() then e.practice_n else 0 end,
    'perfect', coalesce(e.perfect, 0),
    'points', (select english_points from public.app_settings limit 1))
  from (select 1) x
  left join public.english_progress e on e.user_id = (select auth.uid());
$$;

drop function if exists public.english_done(int, int);
create or replace function public.english_done(p_lesson int, p_correct int, p_total int default 0, p_practice boolean default false)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_today date := private.vz_today(); v_mon date := private.vz_monday();
  v_row public.english_progress; v_pts int; v_given int := 0; v_xp int; v_perfect boolean; v_chest int := 0;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if p_correct is null or p_correct < 0 or p_correct > 20 or p_total < 0 or p_total > 20 then raise exception 'Resultado no válido.'; end if;
  insert into public.english_progress (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_row from public.english_progress where user_id = v_uid for update;
  v_perfect := p_total > 0 and p_correct >= p_total;
  if v_row.week_start is distinct from v_mon then
    update public.english_progress set week_start = v_mon, week_xp = 0 where user_id = v_uid;
  end if;
  if p_practice then
    -- Práctica: solo XP, máximo 2 veces al día
    if v_row.practice_day = v_today and v_row.practice_n >= 2 then
      return public.english_me() || jsonb_build_object('given', 0, 'xp_given', 0);
    end if;
    v_xp := least(p_correct, 15);
    update public.english_progress set xp = xp + v_xp, week_xp = week_xp + v_xp,
      practice_n = case when practice_day = v_today then practice_n + 1 else 1 end, practice_day = v_today, updated_at = now()
    where user_id = v_uid;
    return public.english_me() || jsonb_build_object('given', 0, 'xp_given', v_xp);
  end if;
  if v_row.last_day = v_today then
    return public.english_me() || jsonb_build_object('given', 0, 'xp_given', 0);
  end if;
  if p_lesson <> v_row.lesson + 1 then raise exception 'Esa lección no te toca todavía.'; end if;
  v_xp := 10 + least(p_correct, 15) * 2 + case when v_perfect then 10 else 0 end;
  update public.english_progress set lesson = p_lesson, last_day = v_today, days = days + 1,
    correct = correct + p_correct, xp = xp + v_xp, week_xp = week_xp + v_xp,
    perfect = perfect + case when v_perfect then 1 else 0 end, updated_at = now() where user_id = v_uid;
  select english_points into v_pts from public.app_settings limit 1;
  v_pts := coalesce(v_pts, 0);
  if p_lesson % 5 = 0 then v_chest := v_pts; end if;   -- cofre de fin de unidad: puntos dobles
  if v_pts + v_chest > 0 and private.add_points(v_uid, v_pts + v_chest, 'ingles', null, 'Inglés · lección ' || p_lesson) then
    v_given := v_pts + v_chest;
  end if;
  return public.english_me() || jsonb_build_object('given', v_given, 'xp_given', v_xp, 'chest', v_chest);
end;
$$;

-- Liga de la semana: top 10 por XP (solo nombre y la inicial del apellido) y tu puesto
create or replace function public.english_league()
returns jsonb language sql stable security definer set search_path = ''
as $$
  with w as (
    select e.user_id, e.week_xp, rank() over (order by e.week_xp desc) r
    from public.english_progress e where e.week_start = private.vz_monday() and e.week_xp > 0)
  select jsonb_build_object(
    'top', coalesce((select jsonb_agg(jsonb_build_object('r', t.r, 'xp', t.week_xp, 'me', t.user_id = (select auth.uid()),
        'n', coalesce(nullif(split_part(trim(p.full_name), ' ', 1), ''), 'Usuario')
             || coalesce(' ' || nullif(left(split_part(trim(p.full_name), ' ', 2), 1), '') || '.', '')) order by t.r, t.week_xp desc)
      from (select * from w order by r limit 10) t left join public.profiles p on p.id = t.user_id), '[]'::jsonb),
    'me', (select r from w where user_id = (select auth.uid())),
    'n', (select count(*) from w),
    'ends', (private.vz_monday() + 7));
$$;

revoke all on function public.english_me(), public.english_done(int, int, int, boolean), public.english_league() from public, anon;
grant execute on function public.english_me(), public.english_done(int, int, int, boolean), public.english_league() to authenticated;
