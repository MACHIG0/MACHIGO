-- MachiGo · Inglés diario: una lección corta al día (reemplaza a la ruleta en la pantalla de Premios).
-- Las lecciones viven en la app (ingles-data.js); aquí solo se guarda el avance y se dan los puntos,
-- una vez por día y por lección, para no cargar el servidor.

alter table public.points_ledger drop constraint points_ledger_reason_check;
alter table public.points_ledger add constraint points_ledger_reason_check
  check (reason in ('servicio', 'racha', 'ruleta', 'canje', 'admin', 'avisos', 'ingles'));

alter table public.app_settings
  add column english_points int not null default 10 check (english_points between 0 and 1000);

create table public.english_progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  lesson int not null default 0 check (lesson >= 0),      -- última lección terminada
  last_day date,                                          -- día (Venezuela) de la última lección
  days int not null default 0,                            -- días que ha estudiado
  correct int not null default 0,                         -- respuestas correctas en total
  updated_at timestamptz not null default now()
);
alter table public.english_progress enable row level security;
create policy english_progress_select on public.english_progress for select to authenticated
  using (user_id = (select auth.uid()));

-- Estado para la app
create or replace function public.english_me()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'lesson', coalesce(e.lesson, 0),
    'done_today', coalesce(e.last_day = private.vz_today(), false),
    'days', coalesce(e.days, 0),
    'correct', coalesce(e.correct, 0),
    'points', (select english_points from public.app_settings limit 1))
  from (select 1) x
  left join public.english_progress e on e.user_id = (select auth.uid());
$$;

-- Terminar la lección del día: avanza 1 lección y da los puntos (una sola vez por día)
create or replace function public.english_done(p_lesson int, p_correct int)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_today date := private.vz_today();
  v_row public.english_progress; v_pts int; v_given int := 0;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if p_correct is null or p_correct < 0 or p_correct > 20 then raise exception 'Resultado no válido.'; end if;
  insert into public.english_progress (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_row from public.english_progress where user_id = v_uid for update;
  if v_row.last_day = v_today then
    return public.english_me() || jsonb_build_object('given', 0);
  end if;
  if p_lesson <> v_row.lesson + 1 then raise exception 'Esa lección no te toca todavía.'; end if;
  update public.english_progress set lesson = p_lesson, last_day = v_today, days = days + 1,
    correct = correct + p_correct, updated_at = now() where user_id = v_uid;
  select english_points into v_pts from public.app_settings limit 1;
  if coalesce(v_pts, 0) > 0 and private.add_points(v_uid, v_pts, 'ingles', null, 'Inglés · lección ' || p_lesson) then
    v_given := v_pts;
  end if;
  return public.english_me() || jsonb_build_object('given', v_given);
end;
$$;

revoke all on function public.english_me(), public.english_done(int, int) from public, anon;
grant execute on function public.english_me(), public.english_done(int, int) to authenticated;

-- El aviso de las 6 p. m. ahora recuerda la lección de inglés (solo a quien tiene avisos y no la ha hecho hoy)
create or replace function private.nudge_ruleta()
returns int language plpgsql security definer set search_path = '' as $$
declare v_today date := private.vz_today(); v_n int := 0; u record;
begin
  for u in
    select ps.user_id uid, l.streak, l.last_day
    from (select distinct user_id from public.push_subscriptions) ps
    left join public.loyalty l on l.user_id = ps.user_id
    where not exists (select 1 from public.english_progress e where e.user_id = ps.user_id and e.last_day = v_today)
      and not exists (select 1 from public.nudges_sent x where x.user_id = ps.user_id and x.day = v_today and x.kind = 'ruleta')
  loop
    insert into public.nudges_sent values (u.uid, v_today, 'ruleta') on conflict do nothing;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', u.uid, 'tag', 'ingles-diario', 'url', './?v=g')
      || case when u.last_day = v_today - 1 and u.streak >= 2
         then jsonb_build_object('title', '🔥 Tu racha de ' || u.streak || ' días se pierde hoy',
                                 'body', 'Abre MachiGo antes de la medianoche y haz tu lección de inglés de 2 minutos.')
         else jsonb_build_object('title', '🇺🇸 Tu lección de inglés de hoy',
                                 'body', '2 minutos, gratis, y ganas MachiPuntos. ¡Let''s go!') end);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function private.nudge_ruleta() from public, anon, authenticated;
