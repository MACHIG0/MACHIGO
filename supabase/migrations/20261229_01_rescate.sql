-- Rescate del viaje: opciones cuando nadie acepta, «Avísame cuando haya uno» y «¿Sigues disponible?» para conductores.
-- Todo es liviano: consultas de una sola vez, sin nada en vivo nuevo.

alter table public.trips add column if not exists rescued text check (rescued in ('cambio', 'aviso'));

create table if not exists private.rescue_cfg (
  id int primary key default 1 check (id = 1), ask_on boolean not null default true,
  misses int not null default 3, answer_min int not null default 20, ask_every_h int not null default 3);
insert into private.rescue_cfg (id) values (1) on conflict do nothing;

create table if not exists private.trip_alerts (
  passenger_id uuid primary key references public.profiles(id) on delete cascade,
  vehicle_type text not null check (vehicle_type in ('moto', 'carro')), zone text not null default 'mq',
  created_at timestamptz not null default now(), until timestamptz not null, notified_at timestamptz);
create index if not exists trip_alerts_wait on private.trip_alerts (vehicle_type, zone, created_at) where notified_at is null;

create table if not exists private.driver_avail (
  driver_id uuid primary key references public.drivers(id) on delete cascade,
  ok_at timestamptz not null default now(), ask_at timestamptz, last_ask_at timestamptz, missed int, off_at timestamptz);
insert into private.driver_avail (driver_id) select id from public.drivers where status = 'aprobado' and online on conflict do nothing;
alter table private.rescue_cfg enable row level security;
alter table private.trip_alerts enable row level security;
alter table private.driver_avail enable row level security;
revoke all on private.rescue_cfg, private.trip_alerts, private.driver_avail from public, anon, authenticated;

-- Las búsquedas rescatadas no cuentan como cancelación del pasajero
create or replace function private.cancel_status(p_uid uuid) returns jsonb language sql stable security definer set search_path to '' as $function$
  with c as (
    select t.cancelled_at,
           case when t.cancelled_at <= t.created_at + interval '35 seconds' then 0
                when t.accepted_at is null and t.cancelled_at >= t.created_at + interval '10 minutes' then 0
                when t.accepted_at is not null then 2 else 1 end as w
      from public.trips t
     where t.passenger_id = p_uid and t.cancelled_by = 'pasajero' and t.rescued is null
       and t.cancelled_at > now() - interval '24 hours'
       and t.cancelled_at > coalesce((select p.cancel_reset_at from public.profiles p where p.id = p_uid), '-infinity')
  ), r as (
    select cancelled_at, sum(w) over (order by cancelled_at desc) as acc from c where w > 0
  )
  select jsonb_build_object(
    'points', coalesce((select sum(w) from c), 0),
    'limit', 3,
    'blocked_until', (select max(cancelled_at) + interval '24 hours' from r where acc >= 3)
  );
$function$;

-- Conductores libres y con señal reciente
create or replace function private.free_drivers(p_vehicle text, p_zone text, p_not uuid) returns int language sql stable security definer set search_path to '' as $function$
  select count(*)::int from public.drivers d
  where d.status = 'aprobado' and d.online and d.vehicle_type = p_vehicle and coalesce(d.zone, 'mq') = p_zone and d.id <> p_not
    and d.location_at > now() - interval '3 hours'
    and not exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('aceptado', 'llego', 'en_viaje')) $function$;

-- El otro vehículo, con su precio exacto (el cupón no pasa al cambiar; la app lo avisa antes)
create or replace function private.rescue_alt(t public.trips) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v text := case t.vehicle_type when 'carro' then 'moto' else 'carro' end; z text := coalesce(t.zone, 'mq'); n int; q jsonb;
begin
  if t.service <> 'viaje' then return null; end if;
  if v = 'moto' and (t.pax_adults > 1 or t.pax_kids > 0 or not (private.in_moto_zone(t.origin_lat, t.origin_lng) and private.in_moto_zone(t.dest_lat, t.dest_lng))) then return null; end if;
  n := private.free_drivers(v, z, t.passenger_id);
  if n = 0 then return null; end if;
  q := private.with_pax(private.calc_trip(v, t.origin_lat, t.origin_lng, t.dest_lat, t.dest_lng, null, t.passenger_id, 'viaje'), v, 'viaje', 1);
  return jsonb_build_object('vehicle', v, 'n', n, 'total', (q ->> 'total')::numeric, 'bs_rate', (q ->> 'bs_rate')::numeric, 'now', t.total, 'coupon', t.coupon_id is not null);
end $function$;

create or replace function public.rescue_options(p_trip bigint) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare t public.trips;
begin
  select * into t from public.trips where id = p_trip and passenger_id = (select auth.uid()) and status = 'buscando';
  if t.id is null then return null; end if;
  return jsonb_build_object('alt', private.rescue_alt(t), 'free', private.free_drivers(t.vehicle_type, coalesce(t.zone, 'mq'), t.passenger_id),
    'notify', t.service = 'viaje', 'push', exists (select 1 from public.push_subscriptions p where p.user_id = t.passenger_id));
end $function$;

-- Retira la búsqueda sin castigo: solo si de verdad se esperó y nadie aceptó
create or replace function private.rescue_take(p_trip bigint, p_kind text) returns public.trips language plpgsql security definer set search_path to '' as $function$
declare t public.trips;
begin
  select * into t from public.trips where id = p_trip and passenger_id = (select auth.uid()) for update;
  if t.id is null or t.status = 'cancelado' then raise exception 'Este viaje ya no está buscando conductor.'; end if;
  if t.status <> 'buscando' then raise exception '¡Un conductor ya aceptó tu viaje!'; end if;
  if t.service <> 'viaje' then raise exception 'Esta opción es solo para viajes.'; end if;
  if t.created_at > now() - interval '80 seconds' then raise exception 'Espera un momento más: seguimos buscando.'; end if;
  update public.trips set status = 'cancelado', cancelled_by = 'pasajero', cancelled_at = now(), rescued = p_kind,
    cancel_reason = case p_kind when 'cambio' then 'Cambió de vehículo' else 'Pidió que le avisemos' end
  where id = t.id returning * into t;
  return t;
end $function$;

-- Cambiar de vehículo: todo o nada. Si algo falla, la búsqueda original sigue viva.
create or replace function public.rescue_switch(p_trip bigint, p_max numeric) returns public.trips language plpgsql security definer set search_path to '' as $function$
declare t public.trips; a jsonb; n public.trips;
begin
  select * into t from public.trips where id = p_trip and passenger_id = (select auth.uid());
  a := private.rescue_alt(t);
  if a is null then raise exception 'Ahora no hay otro vehículo libre. Seguimos buscando.'; end if;
  t := private.rescue_take(p_trip, 'cambio');
  n := public.request_trip(a ->> 'vehicle', t.origin_lat, t.origin_lng, t.origin_label, t.dest_lat, t.dest_lng, t.dest_label, t.payment_method,
    p_notes => t.notes, p_origin_note => t.origin_note, p_dest_note => t.dest_note);
  if n.total > p_max + 0.01 then raise exception 'El precio acaba de cambiar. Míralo otra vez antes de confirmar.'; end if;
  return n;
end $function$;

-- «Avísame cuando haya uno»: dura 2 horas y avisa una sola vez
create or replace function public.rescue_notify(p_trip bigint) returns timestamptz language plpgsql security definer set search_path to '' as $function$
declare t public.trips; u timestamptz := now() + interval '2 hours';
begin
  if not exists (select 1 from public.push_subscriptions where user_id = (select auth.uid())) then raise exception 'Primero activa las notificaciones para poder avisarte.'; end if;
  t := private.rescue_take(p_trip, 'aviso');
  insert into private.trip_alerts (passenger_id, vehicle_type, zone, until) values (t.passenger_id, t.vehicle_type, coalesce(t.zone, 'mq'), u)
  on conflict (passenger_id) do update set vehicle_type = excluded.vehicle_type, zone = excluded.zone, created_at = now(), until = excluded.until, notified_at = null;
  return u;
end $function$;

create or replace function public.rescue_forget() returns void language sql security definer set search_path to '' as $function$
  delete from private.trip_alerts where passenger_id = (select auth.uid()) $function$;

-- Un conductor quedó libre: avisa a la persona que más tiempo lleva esperando en su zona. Nunca frena al conductor si algo falla.
create or replace function private.alert_next(p_driver uuid) returns void language plpgsql security definer set search_path to '' as $function$
declare d record; a record;
begin
  select id, vehicle_type, coalesce(zone, 'mq') z into d from public.drivers where id = p_driver and status = 'aprobado' and online;
  if d.id is null then return; end if;
  select x.passenger_id into a from private.trip_alerts x
   where x.notified_at is null and x.until > now() and x.vehicle_type = d.vehicle_type and x.zone = d.z and x.passenger_id <> d.id
     and not exists (select 1 from public.trips t where t.passenger_id = x.passenger_id and t.status in ('buscando', 'aceptado', 'llego', 'en_viaje'))
   order by x.created_at limit 1 for update skip locked;
  if a.passenger_id is null then return; end if;
  update private.trip_alerts set notified_at = now() where passenger_id = a.passenger_id;
  perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', a.passenger_id, 'ttl', 900,
    'title', case d.vehicle_type when 'moto' then '🏍️ ¡Ya hay una moto libre!' else '🚗 ¡Ya hay un carro libre!' end,
    'body', 'Toca para pedir tu viaje antes de que lo tome otra persona.', 'tag', 'aviso-libre', 'url', './?v=p'));
exception when others then raise warning 'alert_next: %', sqlerrm;
end $function$;

create or replace function private.driver_free() returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if tg_table_name = 'drivers' then
    insert into private.driver_avail (driver_id) values (new.id)
    on conflict (driver_id) do update set ok_at = now(), ask_at = null, off_at = null;
    perform private.alert_next(new.id);
  else perform private.alert_next(new.driver_id); end if;
  return null;
exception when others then raise warning 'driver_free: %', sqlerrm; return null;
end $function$;
drop trigger if exists drivers_free on public.drivers;
create trigger drivers_free after update of online on public.drivers for each row when (new.online and not old.online) execute function private.driver_free();
drop trigger if exists trips_zfree on public.trips;
create trigger trips_zfree after update of status on public.trips for each row when (new.status = 'completado' and old.status is distinct from 'completado' and new.driver_id is not null) execute function private.driver_free();

-- ¿Sigues disponible? Se le pregunta a quien está conectado y dejó pasar varios viajes. Sin respuesta, se desconecta.
create or replace function private.avail_check() returns void language plpgsql security definer set search_path to '' as $function$
declare c private.rescue_cfg; r record;
begin
  select * into c from private.rescue_cfg where id = 1;
  if not coalesce(c.ask_on, false) then return; end if;
  -- 1) No contestó
  for r in select a.driver_id from private.driver_avail a join public.drivers d on d.id = a.driver_id
           where a.ask_at < now() - make_interval(mins => c.answer_min) and d.online
             and not exists (select 1 from public.trips t where t.driver_id = d.id and (t.status in ('aceptado', 'llego', 'en_viaje') or t.accepted_at > a.ask_at)) loop
    update public.drivers set online = false where id = r.driver_id;
    update private.driver_avail set ask_at = null, off_at = now() where driver_id = r.driver_id;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', r.driver_id, 'title', '😴 Te desconectamos por ahora',
      'body', 'No respondiste si seguías disponible. Cuando quieras trabajar, toca y vuelve a conectarte.', 'tag', 'disponible', 'url', './?v=d'));
  end loop;
  update private.driver_avail a set ask_at = null, ok_at = now() where a.ask_at < now() - make_interval(mins => c.answer_min);
  -- 2) A quién preguntarle (máximo 8 por vuelta)
  for r in select d.id, m.n from private.driver_avail a join public.drivers d on d.id = a.driver_id
           cross join lateral (select greatest(a.ok_at, (select max(x.accepted_at) from public.trips x where x.driver_id = d.id), now() - interval '24 hours') since) s
           cross join lateral (select count(*)::int n from public.trips t
             where t.created_at > s.since and t.created_at < now() - interval '2 minutes' and t.vehicle_type = d.vehicle_type
               and coalesce(t.zone, 'mq') = coalesce(d.zone, 'mq') and t.requested_driver is null and t.passenger_id <> d.id
               and coalesce(t.accepted_at, t.cancelled_at, now()) > t.created_at + interval '2 minutes') m
           where d.status = 'aprobado' and d.online and a.ask_at is null
             and (a.last_ask_at is null or a.last_ask_at < now() - make_interval(hours => c.ask_every_h))
             and (m.n >= c.misses or (m.n >= 1 and (d.location_at is null or d.location_at < now() - interval '6 hours'))) -- o su app lleva horas sin dar señal
             and exists (select 1 from public.push_subscriptions p where p.user_id = d.id)
             and not exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('aceptado', 'llego', 'en_viaje'))
           order by m.n desc limit 8 loop
    update private.driver_avail set ask_at = now(), last_ask_at = now(), missed = r.n where driver_id = r.id;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', r.id, 'ttl', 1200, 'title', '🙋 ¿Sigues disponible?',
      'body', case r.n when 1 then 'Pasó 1 viaje' else 'Pasaron ' || r.n || ' viajes' end || ' sin respuesta. Toca para confirmar; si no, te desconectamos en ' || c.answer_min || ' minutos.', 'tag', 'disponible', 'url', './?v=d'));
  end loop;
  delete from private.trip_alerts where until < now() - interval '30 days';
end $function$;

create or replace function public.avail_me() returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('ask_until', case when d.online then a.ask_at + make_interval(mins => c.answer_min) end, 'missed', a.missed,
    'off', a.off_at is not null and not d.online and a.off_at > now() - interval '3 days')
  from private.driver_avail a join public.drivers d on d.id = a.driver_id cross join private.rescue_cfg c where a.driver_id = (select auth.uid()) $function$;

create or replace function public.avail_ok() returns void language sql security definer set search_path to '' as $function$
  update private.driver_avail set ok_at = now(), ask_at = null, off_at = null where driver_id = (select auth.uid()) $function$;

-- ¿Cuesta conseguir conductor a esta hora? Sale de los viajes reales de los últimos 14 días (esta hora, la anterior y la siguiente)
create or replace function public.wait_hint() returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_object_agg(v, n >= 5 and ok < n * 0.6), '{}'::jsonb) from (
    select vehicle_type v, count(*) n, count(*) filter (where accepted_at is not null) ok from public.trips
    where created_at > now() - interval '14 days' and created_at < now() - interval '10 minutes' and requested_driver is null and (select auth.uid()) is not null
      and not (status = 'cancelado' and accepted_at is null and cancelled_at < created_at + interval '35 seconds')
      and mod((extract(hour from created_at at time zone 'America/Caracas') - extract(hour from now() at time zone 'America/Caracas') + 25)::int, 24) <= 2
    group by 1) x $function$;

-- Panel: viajes sin conductor por hora
create or replace function public.admin_rescue() returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare r jsonb; v_from timestamptz := ((now() at time zone 'America/Caracas')::date - 13)::timestamp at time zone 'America/Caracas';
begin
  if not private.is_staff() then raise exception 'Solo el administrador puede ver esto.'; end if;
  with b as (select vehicle_type v, extract(hour from created_at at time zone 'America/Caracas')::int h, accepted_at is null miss, rescued, passenger_id, cancelled_at
    from public.trips where created_at >= v_from and status <> 'buscando'
      and not (status = 'cancelado' and accepted_at is null and cancelled_at < created_at + interval '35 seconds')),
  g as (select h, v, count(*) n, count(*) filter (where miss) m from b group by 1, 2)
  select jsonb_build_object(
    'hours', coalesce((select jsonb_agg(jsonb_build_object('h', h, 'v', v, 'n', n, 'm', m) order by h) from g), '[]'::jsonb),
    'switched', (select count(*) from b where rescued = 'cambio'), 'waiting', (select count(*) from b where rescued = 'aviso'),
    'saved', (select count(*) from b where rescued is not null and exists (select 1 from public.trips t
      where t.passenger_id = b.passenger_id and t.status = 'completado' and t.created_at >= b.cancelled_at and t.created_at < b.cancelled_at + interval '2 hours 30 minutes'))) into r;
  return r;
end $function$;

revoke all on function private.free_drivers(text, text, uuid), private.rescue_alt(public.trips), private.rescue_take(bigint, text), private.alert_next(uuid), private.driver_free(), private.avail_check() from public, anon, authenticated;
revoke all on function public.rescue_options(bigint), public.rescue_switch(bigint, numeric), public.rescue_notify(bigint), public.rescue_forget(), public.avail_me(), public.avail_ok(), public.wait_hint(), public.admin_rescue() from public, anon;
grant execute on function public.rescue_options(bigint), public.rescue_switch(bigint, numeric), public.rescue_notify(bigint), public.rescue_forget(), public.avail_me(), public.avail_ok(), public.wait_hint(), public.admin_rescue() to authenticated;
select cron.schedule('disponibles', '*/5 * * * *', 'select private.avail_check()');
