-- Reglas de actividad para conductores
-- 1. Mínimo de viajes completados al mes (3). El 1.º mes que no cumple: aviso. Si el mes siguiente tampoco: baja.
-- 2. Sin conectarse 7 días: aviso. 14 días (y al menos 7 desde el aviso): baja.
-- 3. Ninguna baja sin aviso previo («Estás en riesgo de perder tu cuenta»).
-- 4. Recordatorio push a las ~5 h sin conectarse («¡Conéctate hoy!»), luego como mucho 1 por día.
-- Los avisos y bajas solo se mandan de 7:00 am a 9:00 pm (hora de Venezuela).
-- «Baja» = status 'suspendido' con act_baja_reason; el admin la reactiva (se reinicia el conteo).

alter table public.drivers
  add column if not exists last_online_at timestamptz,
  add column if not exists act_since timestamptz,
  add column if not exists act_off_warned_at timestamptz,
  add column if not exists act_fail_month date,
  add column if not exists act_mid_month date,
  add column if not exists act_remind_at timestamptz,
  add column if not exists act_baja_reason text check (act_baja_reason is null or act_baja_reason in ('viajes', 'inactivo')),
  add column if not exists act_baja_at timestamptz;

update public.drivers set last_online_at = coalesce(location_at, created_at) where last_online_at is null;
update public.drivers set act_since = created_at where act_since is null;

alter table public.app_settings
  add column if not exists act_on boolean not null default true,
  add column if not exists act_min_trips int not null default 3 check (act_min_trips between 0 and 100),
  add column if not exists act_warn_days int not null default 7 check (act_warn_days between 1 and 60),
  add column if not exists act_baja_days int not null default 14 check (act_baja_days between 2 and 120),
  add column if not exists act_remind_hours numeric not null default 4.75 check (act_remind_hours between 1 and 48),
  add column if not exists act_month_done date;

-- Historial (solo el admin lo ve)
create table if not exists public.driver_activity_log (
  id bigint generated always as identity primary key,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  kind text not null check (kind in ('aviso_viajes', 'aviso_inactivo', 'aviso_mitad', 'baja_viajes', 'baja_inactivo', 'reactivado')),
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists driver_activity_log_driver on public.driver_activity_log (driver_id, created_at desc);
alter table public.driver_activity_log enable row level security;
drop policy if exists dal_admin on public.driver_activity_log;
create policy dal_admin on public.driver_activity_log for select to authenticated using (private.is_admin());
revoke insert, update, delete on public.driver_activity_log from anon, authenticated;

-- Marca cuándo estuvo conectado por última vez y reinicia todo al aprobar/reactivar
create or replace function private.driver_activity_touch()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'INSERT' then
    new.last_online_at := coalesce(new.last_online_at, now());
    new.act_since := coalesce(new.act_since, now());
    return new;
  end if;
  -- Solo cuenta como actividad: conectarse, desconectarse o mandar ubicación estando conectado
  if (new.online and not old.online) or (new.online and new.location_at is distinct from old.location_at) then
    new.last_online_at := now(); new.act_off_warned_at := null;
  elsif old.online and not new.online then
    new.last_online_at := greatest(coalesce(old.location_at, old.last_online_at), old.last_online_at);
  end if;
  if new.status = 'aprobado' and old.status is distinct from 'aprobado' then
    if old.act_baja_reason is not null then
      insert into public.driver_activity_log (driver_id, kind, detail) values (new.id, 'reactivado', 'Antes: ' || old.act_baja_reason);
    end if;
    new.act_since := now(); new.last_online_at := now();
    new.act_off_warned_at := null; new.act_fail_month := null; new.act_mid_month := null;
    new.act_remind_at := null; new.act_baja_reason := null; new.act_baja_at := null;
  end if;
  return new;
end; $$;
drop trigger if exists drivers_activity on public.drivers;
create trigger drivers_activity before insert or update on public.drivers
  for each row execute function private.driver_activity_touch();

create or replace function private.drv_push(p_driver uuid, p_title text, p_body text, p_tag text)
returns void language sql security definer set search_path to '' as $$
  select private.call_push(jsonb_build_object('event', 'drv_activity', 'user', p_driver, 'title', p_title, 'body', p_body, 'tag', p_tag));
$$;

create or replace function private.month_es(p date) returns text language sql immutable as $$
  select (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from p)::int];
$$;

create or replace function private.drv_month_trips(p_driver uuid, p_month date) returns int
language sql stable security definer set search_path to '' as $$
  select count(*)::int from public.trips
  where driver_id = p_driver and status = 'completado'
    and (completed_at at time zone 'America/Caracas') >= p_month
    and (completed_at at time zone 'America/Caracas') < p_month + interval '1 month';
$$;

create or replace function private.driver_activity_check()
returns void language plpgsql security definer set search_path to '' as $$
declare
  s public.app_settings; d record;
  v_now timestamp := now() at time zone 'America/Caracas';
  v_cur date := date_trunc('month', now() at time zone 'America/Caracas')::date;
  v_prev date := (date_trunc('month', now() at time zone 'America/Caracas') - interval '1 month')::date;
  v_n int; v_until timestamptz; v_falt int;
begin
  select * into s from public.app_settings where id = 1;
  if not coalesce(s.act_on, false) then return; end if;
  if extract(hour from v_now) < 7 or extract(hour from v_now) >= 21 then return; end if;

  -- A) Sin conectarse: aviso
  for d in select id, last_online_at from public.drivers
           where status = 'aprobado' and act_off_warned_at is null
             and last_online_at < now() - make_interval(days => s.act_warn_days) loop
    update public.drivers set act_off_warned_at = now() where id = d.id;
    v_until := greatest(d.last_online_at + make_interval(days => s.act_baja_days), now() + make_interval(days => s.act_baja_days - s.act_warn_days));
    insert into public.driver_activity_log (driver_id, kind, detail)
      values (d.id, 'aviso_inactivo', (extract(day from now() - d.last_online_at))::int || ' días sin conectarse');
    perform private.drv_push(d.id, '⚠️ Estás en riesgo de perder tu cuenta',
      'Llevas ' || (extract(day from now() - d.last_online_at))::int || ' días sin conectarte en MachiGo. Si no te conectas antes del '
      || to_char(v_until at time zone 'America/Caracas', 'DD/MM') || ', tu cuenta de conductor será dada de baja.', 'act-off');
  end loop;

  -- B) Sin conectarse: baja (solo si ya fue avisado)
  for d in select id from public.drivers dr
           where status = 'aprobado' and act_off_warned_at is not null
             and act_off_warned_at <= now() - make_interval(days => s.act_baja_days - s.act_warn_days)
             and last_online_at < now() - make_interval(days => s.act_baja_days)
             and not exists (select 1 from public.trips t where t.driver_id = dr.id and t.status in ('aceptado', 'llego', 'en_viaje')) loop
    update public.drivers set status = 'suspendido', online = false, act_baja_reason = 'inactivo', act_baja_at = now() where id = d.id;
    update public.profiles set role = 'pasajero' where id = d.id and role = 'conductor';
    insert into public.driver_activity_log (driver_id, kind, detail) values (d.id, 'baja_inactivo', s.act_baja_days || ' días sin conectarse');
    perform private.drv_push(d.id, 'Tu cuenta de conductor fue dada de baja',
      'Pasaron ' || s.act_baja_days || ' días sin conectarte. Si quieres volver a manejar con MachiGo, escríbenos para reactivarla.', 'act-baja');
  end loop;

  -- C) Cierre del mes anterior (una sola vez por mes)
  if s.act_month_done is distinct from v_prev and v_prev >= date '2026-12-01' then
    for d in select id, act_fail_month from public.drivers
             where status = 'aprobado' and act_since < v_prev loop
      v_n := private.drv_month_trips(d.id, v_prev);
      if v_n >= s.act_min_trips then continue; end if;
      if d.act_fail_month = (v_prev - interval '1 month')::date
         and not exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('aceptado', 'llego', 'en_viaje')) then
        update public.drivers set status = 'suspendido', online = false, act_baja_reason = 'viajes', act_baja_at = now() where id = d.id;
        update public.profiles set role = 'pasajero' where id = d.id and role = 'conductor';
        insert into public.driver_activity_log (driver_id, kind, detail)
          values (d.id, 'baja_viajes', 'Dos meses seguidos con menos de ' || s.act_min_trips || ' viajes (' || private.month_es(v_prev) || ': ' || v_n || ')');
        perform private.drv_push(d.id, 'Tu cuenta de conductor fue dada de baja',
          'Dos meses seguidos con menos de ' || s.act_min_trips || ' viajes completados. Si quieres volver a manejar con MachiGo, escríbenos para reactivarla.', 'act-baja');
      else
        update public.drivers set act_fail_month = v_prev where id = d.id;
        insert into public.driver_activity_log (driver_id, kind, detail)
          values (d.id, 'aviso_viajes', private.month_es(v_prev) || ': ' || v_n || ' de ' || s.act_min_trips || ' viajes');
        perform private.drv_push(d.id, '⚠️ Estás en riesgo de perder tu cuenta',
          'En ' || private.month_es(v_prev) || ' completaste ' || v_n || ' de ' || s.act_min_trips || ' viajes. Si en '
          || private.month_es(v_cur) || ' vuelves a hacer menos de ' || s.act_min_trips || ', tu cuenta de conductor será dada de baja.', 'act-trips');
      end if;
    end loop;
    update public.app_settings set act_month_done = v_prev where id = 1;
  end if;

  -- D) Recordatorio a mitad de mes para los ya avisados (desde el día 20)
  if extract(day from v_now) >= 20 then
    for d in select id from public.drivers
             where status = 'aprobado' and act_fail_month = v_prev and act_mid_month is distinct from v_cur loop
      v_n := private.drv_month_trips(d.id, v_cur);
      update public.drivers set act_mid_month = v_cur where id = d.id;
      if v_n >= s.act_min_trips then continue; end if;
      v_falt := s.act_min_trips - v_n;
      insert into public.driver_activity_log (driver_id, kind, detail) values (d.id, 'aviso_mitad', v_n || ' de ' || s.act_min_trips || ' viajes este mes');
      perform private.drv_push(d.id, '⚠️ Estás en riesgo de perder tu cuenta',
        'Te ' || case when v_falt = 1 then 'falta 1 viaje' else 'faltan ' || v_falt || ' viajes' end
        || ' este mes. Si terminas ' || private.month_es(v_cur) || ' con menos de ' || s.act_min_trips || ', tu cuenta de conductor será dada de baja.', 'act-trips');
    end loop;
  end if;

  -- E) Recordatorio «¡Conéctate hoy!» a las ~5 h desconectado; después, como mucho uno al día
  for d in select id from public.drivers
           where status = 'aprobado'
             and last_online_at <= now() - make_interval(secs => (s.act_remind_hours * 3600)::int)
             and (act_remind_at is null or act_remind_at < last_online_at or act_remind_at < now() - interval '24 hours')
             and exists (select 1 from public.push_subscriptions p where p.user_id = drivers.id) loop
    update public.drivers set act_remind_at = now() where id = d.id;
    perform private.drv_push(d.id, '¡Conéctate hoy!', 'Hay viajes esperándote en MachiGo 🛵', 'act-remind');
  end loop;
end; $$;

-- Lo que ve el conductor en su pantalla
create or replace function public.driver_activity_me()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.app_settings; d public.drivers; v_cur date := date_trunc('month', now() at time zone 'America/Caracas')::date;
begin
  select * into d from public.drivers where id = (select auth.uid());
  if not found then return null; end if;
  select * into s from public.app_settings where id = 1;
  return jsonb_build_object(
    'on', s.act_on, 'min', s.act_min_trips, 'warn_days', s.act_warn_days, 'baja_days', s.act_baja_days,
    'trips_month', private.drv_month_trips(d.id, v_cur),
    'month', private.month_es(v_cur),
    'fail_prev', d.act_fail_month = (v_cur - interval '1 month')::date,
    'last_online_at', d.last_online_at,
    'off_warned_at', d.act_off_warned_at,
    'off_until', case when d.act_off_warned_at is not null then greatest(d.last_online_at + make_interval(days => s.act_baja_days), d.act_off_warned_at + make_interval(days => s.act_baja_days - s.act_warn_days)) end,
    'baja_reason', d.act_baja_reason, 'baja_at', d.act_baja_at);
end; $$;
revoke all on function public.driver_activity_me() from public, anon;
grant execute on function public.driver_activity_me() to authenticated;

-- Panel del admin
create or replace function public.admin_driver_activity()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.app_settings; v_cur date := date_trunc('month', now() at time zone 'America/Caracas')::date;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  select * into s from public.app_settings where id = 1;
  return jsonb_build_object(
    'settings', jsonb_build_object('on', s.act_on, 'min', s.act_min_trips, 'warn_days', s.act_warn_days, 'baja_days', s.act_baja_days, 'remind_hours', s.act_remind_hours),
    'day', extract(day from now() at time zone 'America/Caracas'),
    'drivers', coalesce((select jsonb_agg(jsonb_build_object(
      'id', d.id, 'name', p.full_name, 'phone', p.phone, 'vehicle', d.vehicle_type, 'plate', d.plate, 'status', d.status,
      'online', d.online and d.location_at > now() - interval '10 minutes',
      'last_online_at', d.last_online_at,
      'trips_month', private.drv_month_trips(d.id, v_cur),
      'trips_prev', private.drv_month_trips(d.id, (v_cur - interval '1 month')::date),
      'off_warned_at', d.act_off_warned_at,
      'fail_prev', d.act_fail_month = (v_cur - interval '1 month')::date,
      'baja_reason', d.act_baja_reason, 'baja_at', d.act_baja_at,
      'log', (select jsonb_agg(jsonb_build_object('kind', l.kind, 'detail', l.detail, 'at', l.created_at) order by l.created_at desc)
              from (select * from public.driver_activity_log l where l.driver_id = d.id order by created_at desc limit 5) l)
    ) order by d.last_online_at)
    from public.drivers d join public.profiles p on p.id = d.id
    where d.status = 'aprobado' or d.act_baja_reason is not null), '[]'::jsonb));
end; $$;
revoke all on function public.admin_driver_activity() from public, anon;
grant execute on function public.admin_driver_activity() to authenticated;

create or replace function public.admin_set_activity(p_on boolean, p_min int, p_warn int, p_baja int)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  if p_baja <= p_warn then raise exception 'Los días para la baja deben ser más que los del aviso.'; end if;
  update public.app_settings set act_on = p_on, act_min_trips = p_min, act_warn_days = p_warn, act_baja_days = p_baja where id = 1;
end; $$;
revoke all on function public.admin_set_activity(boolean, int, int, int) from public, anon;
grant execute on function public.admin_set_activity(boolean, int, int, int) to authenticated;

revoke all on function private.driver_activity_check() from public, anon, authenticated;
select cron.unschedule('actividad-conductores') where exists (select 1 from cron.job where jobname = 'actividad-conductores');
select cron.schedule('actividad-conductores', '*/15 * * * *', 'select private.driver_activity_check()');
