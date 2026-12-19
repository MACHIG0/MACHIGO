-- MachiGo · Avisos diarios para que la gente vuelva:
--   12:00 (Venezuela) avance del Reto MachiGo · 18:00 recordatorio de la ruleta y la racha.
-- Máximo un aviso de cada tipo por persona al día (tabla nudges_sent).

create table if not exists public.nudges_sent (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null,
  primary key (user_id, day, kind)
);
alter table public.nudges_sent enable row level security;
revoke all on public.nudges_sent from anon, authenticated;

create or replace function private.nudge_reto()
returns int language plpgsql security definer set search_path = '' as $$
declare s public.app_settings; v_today date := private.vz_today(); v_d int; v_n int := 0; u record;
  v_kind text; v_goal int; v_end timestamptz; v_days int; v_prize text; v_title text; v_body text; v_unit text;
begin
  select * into s from public.app_settings where id = 1;
  if not private.reto_live() then return 0; end if;
  v_d := v_today - (s.reto_start at time zone 'America/Caracas')::date;
  for u in
    with c as (select * from private.reto_rank('conductor')), p as (select * from private.reto_rank('pasajero'))
    select ps.user_id uid, exists (select 1 from public.drivers d where d.id = ps.user_id and d.status = 'aprobado') drv,
           c.n cn, c.pos cpos, p.n pn, p.pos ppos
    from (select distinct user_id from public.push_subscriptions) ps
    left join c on c.uid = ps.user_id left join p on p.uid = ps.user_id
    where ps.user_id not in (select user_id from public.reto_dq)
      and not exists (select 1 from public.nudges_sent x where x.user_id = ps.user_id and x.day = v_today and x.kind = 'reto')
  loop
    v_kind := case when u.drv then 'conductor' else 'pasajero' end;
    v_end := s.reto_start + make_interval(days => case when u.drv then s.reto_driver_days else s.reto_pass_days end);
    if now() >= v_end then continue; end if;
    v_goal := case when u.drv then s.reto_driver_goal else s.reto_pass_goal end;
    v_prize := case when u.drv then s.reto_driver_prize else s.reto_pass_prize end;
    v_unit := case when u.drv then 'viajes' else 'viajes o envíos' end;
    v_days := greatest(1, ceil(extract(epoch from v_end - now()) / 86400)::int);
    if coalesce(case when u.drv then u.cn else u.pn end, 0) = 0 then
      if v_d % 3 <> 0 then continue; end if;   -- a quien no ha empezado, solo cada 3 días
      v_title := case when v_d = 0 then '🏆 ¡Hoy arrancó el Reto MachiGo!' else '🏆 Aún estás a tiempo en el Reto MachiGo' end;
      v_body := 'El ' || case when u.drv then 'conductor' else 'pasajero' end || ' con más ' || v_unit || ' se lleva: ' || v_prize
        || '. Quedan ' || v_days || ' días. Haz tu primer ' || case when u.drv then 'viaje' else 'viaje o envío' end || ' y entra al ranking.';
    else
      v_title := '🏆 Vas ' || case when u.drv then u.cpos else u.ppos end || '.º en el Reto MachiGo';
      v_body := 'Llevas ' || case when u.drv then u.cn else u.pn end || ' de ' || v_goal || ' ' || v_unit || '. '
        || case when v_days = 1 then '¡Hoy es el último día!' else 'Quedan ' || v_days || ' días' end || ' · Premio: ' || v_prize || '.';
    end if;
    insert into public.nudges_sent values (u.uid, v_today, 'reto') on conflict do nothing;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', u.uid, 'tag', 'reto-diario',
      'url', case when u.drv then './?v=d' else './?v=p' end, 'title', v_title, 'body', v_body));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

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
                                 'body', 'Abre MachiGo antes de la medianoche para mantenerla, y de paso gira tu ruleta gratis.')
         else jsonb_build_object('title', '🎡 Tu giro gratis de hoy te espera',
                                 'body', 'Gira la ruleta de MachiGo y gana cupones de descuento o MachiPuntos.') end);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create or replace function private.daily_nudges()
returns void language plpgsql security definer set search_path = '' as $$
declare v_h int := extract(hour from now() at time zone 'America/Caracas');
begin
  if v_h = 12 then perform private.nudge_reto(); end if;
  if v_h = 18 then perform private.nudge_ruleta(); end if;
  delete from public.nudges_sent where day < private.vz_today() - 7;
end $$;

revoke all on function private.nudge_reto(), private.nudge_ruleta(), private.daily_nudges() from public, anon, authenticated;

select cron.schedule('avisos-diarios', '23 * * * *', 'select private.daily_nudges()');
