-- Tope de MachiPuntos: que los premios no se salgan de control.
-- 1) Inglés da pocos puntos (2 por lección + 3 en el cofre cada 5 lecciones): en un mes máx. ~78 puntos.
-- 2) Canjes con tope GLOBAL por mes (por defecto 10 en todo MachiGo) y 1 por persona al mes.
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
  if private.reto_live() then raise exception 'Los canjes de MachiPuntos vuelven cuando termine el Reto MachiGo. Tus puntos se siguen sumando.'; end if;
  select * into r from public.point_rewards where id = p_reward and active;
  if not found then raise exception 'Esa recompensa ya no está disponible.'; end if;
  perform pg_advisory_xact_lock(hashtext('machigo_redeem'));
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

