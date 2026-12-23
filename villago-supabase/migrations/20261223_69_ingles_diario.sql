-- VillaGo · Inglés diario (juego), liga semanal y tope de VillaPuntos (lo mismo que MachiGo, sin el Reto).
-- VillaGo · Inglés diario: una lección corta al día (reemplaza a la ruleta en la pantalla de Premios).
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
                                 'body', 'Abre VillaGo antes de la medianoche y haz tu lección de inglés de 2 minutos.')
         else jsonb_build_object('title', '🇺🇸 Tu lección de inglés de hoy',
                                 'body', '2 minutos, gratis, y ganas VillaPuntos. ¡Let''s go!') end);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function private.nudge_ruleta() from public, anon, authenticated;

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

-- Tope de VillaPuntos: que los premios no se salgan de control.
-- 1) Inglés da pocos puntos (2 por lección + 3 en el cofre cada 5 lecciones): en un mes máx. ~78 puntos.
-- 2) Canjes con tope GLOBAL por mes (por defecto 10 en todo VillaGo) y 1 por persona al mes.
-- 3) La ruleta queda apagada (sus premios desactivados) para que una app vieja no siga dando cupones.

alter table public.app_settings
  add column english_chest int not null default 3 check (english_chest between 0 and 1000),
  add column redeem_month_cap int not null default 10 check (redeem_month_cap between 0 and 10000),
  add column redeem_user_month int not null default 1 check (redeem_user_month between 0 and 100);
update public.app_settings set english_points = 2;

update public.wheel_prizes set active = false where active;

create or replace function private.vz_month() returns date language sql stable set search_path = ''
as $$ select date_trunc('month', (now() at time zone 'America/Caracas'))::date; $$;

create or replace function public.redeem_reward(p_reward bigint)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); r public.point_rewards; l public.loyalty; c public.coupons;
  v_m timestamptz := (private.vz_month()::timestamp at time zone 'America/Caracas'); v_cap int; v_ucap int; v_all int; v_mine int;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into r from public.point_rewards where id = p_reward and active;
  if not found then raise exception 'Esa recompensa ya no está disponible.'; end if;
  perform pg_advisory_xact_lock(hashtext('villago_redeem'));
  select redeem_month_cap, redeem_user_month into v_cap, v_ucap from public.app_settings limit 1;
  select count(*), count(*) filter (where user_id = v_uid) into v_all, v_mine
    from public.points_ledger where reason = 'canje' and created_at >= v_m;
  if v_mine >= coalesce(v_ucap, 1) then raise exception 'Ya hiciste tu canje de este mes. El próximo mes puedes canjear otra vez; tus puntos se guardan.'; end if;
  if v_all >= coalesce(v_cap, 10) then raise exception 'Los premios de este mes ya se agotaron. Vuelven el 1 del próximo mes; tus puntos se guardan.'; end if;
  select * into l from public.loyalty where user_id = v_uid for update;
  if coalesce(l.points, 0) < r.cost then raise exception 'Te faltan % puntos para esta recompensa.', r.cost - coalesce(l.points, 0); end if;
  perform private.add_points(v_uid, -r.cost, 'canje', null, r.title);
  c := private.grant_coupon(v_uid, 'MP', 'puntos', r.title, r.discount_type, r.value, r.vehicle, r.service, r.coupon_days);
  return jsonb_build_object('code', c.code, 'title', c.title, 'expires_at', c.expires_at, 'service', c.service);
end;
$$;

-- Cuántos premios quedan este mes (para mostrarlo en la app)
create or replace function public.redeem_left()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'left', greatest(0, s.redeem_month_cap - (select count(*) from public.points_ledger where reason = 'canje'
              and created_at >= (private.vz_month()::timestamp at time zone 'America/Caracas'))),
    'cap', s.redeem_month_cap,
    'mine', (select count(*) from public.points_ledger where reason = 'canje' and user_id = (select auth.uid())
              and created_at >= (private.vz_month()::timestamp at time zone 'America/Caracas')),
    'user_cap', s.redeem_user_month)
  from public.app_settings s limit 1;
$$;
revoke all on function public.redeem_left() from public, anon;
grant execute on function public.redeem_left() to authenticated;

-- Cofre con su propio monto (pequeño)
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
  select english_points, case when p_lesson % 5 = 0 then english_chest else 0 end into v_pts, v_chest from public.app_settings limit 1;
  v_pts := coalesce(v_pts, 0); v_chest := coalesce(v_chest, 0);   -- cofre de fin de unidad
  if v_pts + v_chest > 0 and private.add_points(v_uid, v_pts + v_chest, 'ingles', null, 'Inglés · lección ' || p_lesson) then
    v_given := v_pts + v_chest;
  end if;
  return public.english_me() || jsonb_build_object('given', v_given, 'xp_given', v_xp, 'chest', v_chest);
end;
$$;

