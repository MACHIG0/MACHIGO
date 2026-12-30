-- VillaGo · Guardia nocturna, viajes programados y prueba de notificaciones.
-- Liviano: sin nada en vivo nuevo; un repaso por minuto sobre un índice parcial casi vacío.

create or replace function private.mask_name(p text) returns text language sql immutable set search_path to '' as $$
  select case when p is null or btrim(p) = '' then 'Conductor' else split_part(btrim(p), ' ', 1) || case when position(' ' in btrim(p)) > 0
    then ' ' || upper(left(btrim(split_part(btrim(p), ' ', 2)), 1)) || '***' else '' end end $$;
create table private.guard_nights (
  driver_id uuid not null references public.drivers(id) on delete cascade, day date not null,
  created_at timestamptz not null default now(), reminded boolean not null default false, primary key (day, driver_id));
create table private.sched_trips (
  id bigint generated always as identity primary key, passenger_id uuid not null references public.profiles(id) on delete cascade,
  vehicle_type text not null check (vehicle_type in ('moto', 'carro')), at timestamptz not null,
  origin_lat double precision not null, origin_lng double precision not null, origin_label text, origin_note text,
  dest_lat double precision not null, dest_lng double precision not null, dest_label text, dest_note text,
  payment text not null, adults int not null default 1, kids int not null default 0, notes text,
  km numeric not null, price numeric not null, commission numeric not null, pax_fee numeric not null default 0,
  status text not null default 'pendiente' check (status in ('pendiente', 'tomado', 'lanzado', 'cancelado', 'vencido')),
  driver_id uuid references public.drivers(id) on delete set null, trip_id bigint references public.trips(id) on delete set null,
  reminded boolean not null default false, created_at timestamptz not null default now());
create index sched_trips_wait on private.sched_trips (at) where status in ('pendiente', 'tomado');
create index sched_trips_live on private.sched_trips (at) where status = 'lanzado';
create index sched_trips_pax on private.sched_trips (passenger_id, created_at);
create index sched_trips_drv on private.sched_trips (driver_id) where driver_id is not null;
create index sched_trips_trip on private.sched_trips (trip_id) where trip_id is not null;
create index guard_nights_drv on private.guard_nights (driver_id);
create table private.push_tests (user_id uuid primary key references public.profiles(id) on delete cascade, at timestamptz not null);
alter table private.guard_nights enable row level security;
alter table private.sched_trips enable row level security;
alter table private.push_tests enable row level security;
revoke all on private.guard_nights, private.sched_trips, private.push_tests from public, anon, authenticated;

-- La noche del 31 va del 31 en la tarde hasta las 6 am del 1
create function private.night_day(p timestamptz) returns date language sql stable set search_path to '' as $$
  select ((p at time zone 'America/Caracas') - interval '6 hours')::date $$;
create function private.is_late(p timestamptz) returns boolean language sql stable set search_path to '' as $$
  select extract(hour from p at time zone 'America/Caracas') >= 22 or extract(hour from p at time zone 'America/Caracas') < 6 $$;
create function private.at_txt(p timestamptz) returns text language sql stable set search_path to '' as $$
  select case (p at time zone 'America/Caracas')::date - (now() at time zone 'America/Caracas')::date when 0 then 'hoy' when 1 then 'mañana'
    else 'el ' || to_char(p at time zone 'America/Caracas', 'DD/MM') end || ' a las ' || ltrim(to_char(p at time zone 'America/Caracas', 'HH12:MI am'), '0') $$;
create function private.tell(p_user uuid, p_title text, p_body text, p_url text, p_tag text) returns void language sql security definer set search_path to '' as $$
  select private.call_push(jsonb_build_object('event', 'drv_activity', 'user', p_user, 'title', p_title, 'body', p_body, 'url', p_url, 'tag', p_tag)) $$;

-- Precio para la hora elegida, con la misma tarifa de siempre
create function private.sched_price(p_vehicle text, o_lat double precision, o_lng double precision, d_lat double precision, d_lng double precision, p_at timestamptz, p_adults int)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.app_settings; q jsonb; f numeric; p numeric; tm time := (p_at at time zone 'America/Caracas')::time; n boolean;
begin
  select * into s from public.app_settings where id = 1;
  q := private.calc_trip(p_vehicle, o_lat, o_lng, d_lat, d_lng, null, (select auth.uid()), 'viaje');
  n := coalesce(s.night_pct, 0) > 0 and case when s.night_from <= s.night_to then tm >= s.night_from and tm < s.night_to else tm >= s.night_from or tm < s.night_to end;
  p := (q ->> 'price')::numeric;
  if (q ->> 'night')::boolean is distinct from n then
    p := round(case when n then p * (1 + s.night_pct / 100) else p / (1 + s.night_pct / 100) end, 2);
  end if;
  f := case when p_vehicle = 'carro' then (least(greatest(coalesce(p_adults, 1), 1), 4) - 1) * coalesce(s.extra_pax_fee, 0) else 0 end;
  return jsonb_build_object('km', (q ->> 'distance_km')::numeric, 'price', p + f, 'pax_fee', f, 'night', n, 'night_pct', case when n then s.night_pct else 0 end,
    'commission', round(p * s.commission_pct / 100, 2), 'bs_rate', s.bs_rate);
end $$;

create function private.sched_check(p_vehicle text, o_lat double precision, o_lng double precision, d_lat double precision, d_lng double precision, p_at timestamptz)
returns void language plpgsql stable security definer set search_path to '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Debes iniciar sesión.'; end if;
  if p_at is null or p_at < now() + interval '29 minutes' then raise exception 'Prográmalo con al menos 30 minutos de anticipación. Si es para ya, pídelo normal.'; end if;
  if p_at > now() + interval '3 days' then raise exception 'Puedes programar hasta 3 días antes.'; end if;
  if p_vehicle = 'moto' and not (private.in_moto_zone(o_lat, o_lng) and private.in_moto_zone(d_lat, d_lng)) then
    raise exception 'Fuera de Villa del Rosario y La Pastora solo hay servicio en carro. Elige Carro.'; end if;
end $$;

create function public.sched_quote(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_dest_lat double precision, p_dest_lng double precision, p_at timestamptz, p_adults int default 1)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.sched_check(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng, p_at);
  return private.sched_price(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng, p_at, p_adults) - 'commission'
    || jsonb_build_object('guard', case when private.is_late(p_at) then (select count(*) from private.guard_nights g join public.drivers d on d.id = g.driver_id
      where g.day = private.night_day(p_at) and d.status = 'aprobado' and d.vehicle_type = p_vehicle) end);
end $$;

-- Avisa a pocos: primero los de guardia esa noche, luego los conectados. Máximo 12.
create function private.sched_offer(p_id bigint, p_not uuid default null) returns void language plpgsql security definer set search_path to '' as $$
declare s private.sched_trips; r record;
begin
  select * into s from private.sched_trips where id = p_id;
  for r in select d.id from public.drivers d left join private.guard_nights g on g.driver_id = d.id and g.day = private.night_day(s.at)
           where d.status = 'aprobado' and d.vehicle_type = s.vehicle_type and d.id <> s.passenger_id and d.id is distinct from p_not
             and (d.online or (g.driver_id is not null and private.is_late(s.at)))
             and exists (select 1 from public.push_subscriptions p where p.user_id = d.id)
           order by (g.driver_id is not null) desc, d.location_at desc nulls last limit 12 loop
    perform private.tell(r.id, '🕐 Viaje programado para ' || private.at_txt(s.at), coalesce(s.origin_label, 'La Villa') || ' → ' || coalesce(s.dest_label, 'destino')
      || ' · Ganas $' || to_char(s.price - s.commission, 'FM999990.00') || '. Toca para tomarlo.', './?v=d', 'prog-' || s.id);
  end loop;
end $$;

create function public.sched_create(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text,
  p_payment text, p_at timestamptz, p_price numeric, p_adults int default 1, p_kids int default 0, p_notes text default null, p_origin_note text default null, p_dest_note text default null)
returns bigint language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); q jsonb; v_id bigint; v_until timestamptz;
begin
  perform private.sched_check(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng, p_at);
  perform pg_advisory_xact_lock(hashtextextended('sched' || u::text, 0));
  v_until := (private.cancel_status(u) ->> 'blocked_until')::timestamptz;
  if v_until > now() then raise exception 'Tu cuenta está en pausa por cancelar varios pedidos seguidos. Intenta más tarde.'; end if;
  if p_payment not in ('efectivo_usd', 'efectivo_bs', 'pago_movil') then raise exception 'Elige cómo pagas.'; end if;
  if p_vehicle = 'carro' and (coalesce(p_adults, 1) not between 1 and 4 or coalesce(p_kids, 0) not between 0 and 3) then
    raise exception 'En el carro van máximo 4 personas de 5 años o más y 3 niños menores de 5.'; end if;
  if (select count(*) from private.sched_trips where passenger_id = u and status in ('pendiente', 'tomado')) >= 2 then raise exception 'Ya tienes 2 viajes programados.'; end if;
  if exists (select 1 from private.sched_trips where passenger_id = u and status in ('pendiente', 'tomado') and abs(extract(epoch from at - p_at)) < 1800) then
    raise exception 'Ya tienes un viaje programado a esa hora.'; end if;
  if (select count(*) from private.sched_trips where passenger_id = u and created_at > now() - interval '24 hours') >= 5 then raise exception 'Programaste muchos viajes hoy. Intenta mañana.'; end if;
  q := private.sched_price(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng, p_at, p_adults);
  if (q ->> 'km')::numeric < 0.1 then raise exception 'El destino está demasiado cerca.'; end if;
  if (q ->> 'km')::numeric > 80 then raise exception 'El destino está demasiado lejos.'; end if;
  if abs((q ->> 'price')::numeric - p_price) > 0.01 then raise exception 'El precio acaba de cambiar. Míralo otra vez antes de confirmar.'; end if;
  insert into private.sched_trips (passenger_id, vehicle_type, at, origin_lat, origin_lng, origin_label, origin_note, dest_lat, dest_lng, dest_label, dest_note, payment, adults, kids, notes, km, price, commission, pax_fee)
  values (u, p_vehicle, p_at, p_origin_lat, p_origin_lng, left(p_origin_label, 120), nullif(left(trim(p_origin_note), 150), ''),
    p_dest_lat, p_dest_lng, left(p_dest_label, 120), nullif(left(trim(p_dest_note), 150), ''), p_payment,
    case when p_vehicle = 'carro' then coalesce(p_adults, 1) else 1 end, case when p_vehicle = 'carro' then coalesce(p_kids, 0) else 0 end, nullif(left(trim(p_notes), 200), ''),
    (q ->> 'km')::numeric, (q ->> 'price')::numeric, (q ->> 'commission')::numeric, (q ->> 'pax_fee')::numeric) returning id into v_id;
  perform private.sched_offer(v_id);
  return v_id;
end $$;

create function public.sched_me() returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'at', s.at, 'vehicle', s.vehicle_type, 'from', s.origin_label, 'to', s.dest_label, 'price', s.price, 'status', s.status,
    'driver', case when s.status = 'tomado' then jsonb_build_object('name', private.mask_name(p.full_name), 'desc', d.vehicle_desc, 'rating', d.rating) end) order by s.at), '[]'::jsonb)
  from private.sched_trips s left join public.drivers d on d.id = s.driver_id left join public.profiles p on p.id = s.driver_id
  where s.passenger_id = (select auth.uid()) and s.status in ('pendiente', 'tomado') $$;

create function public.sched_cancel(p_id bigint) returns void language plpgsql security definer set search_path to '' as $$
declare s private.sched_trips;
begin
  select * into s from private.sched_trips where id = p_id and passenger_id = (select auth.uid()) for update;
  if s.id is null then raise exception 'No encontramos ese viaje.'; end if;
  if s.status not in ('pendiente', 'tomado') then raise exception 'Ese viaje ya empezó a buscar conductor. Cancélalo desde la pantalla del viaje.'; end if;
  update private.sched_trips set status = 'cancelado' where id = s.id;
  if s.driver_id is not null then perform private.tell(s.driver_id, '❌ Cancelaron un viaje programado', 'El de ' || private.at_txt(s.at) || ' ya no va. No tienes que hacer nada.', './?v=d', 'prog-' || s.id); end if;
end $$;

-- Conductor
create function public.guard_me() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); d public.drivers; n date := private.night_day(now());
begin
  select * into d from public.drivers where id = u and status = 'aprobado';
  if d.id is null then return null; end if;
  return jsonb_build_object(
    'nights', (select jsonb_agg(jsonb_build_object('d', n + i, 'on', exists (select 1 from private.guard_nights g where g.driver_id = u and g.day = n + i),
        'n', (select count(*) from private.guard_nights g where g.day = n + i)) order by i) from generate_series(0, 2) i),
    'trips', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'at', s.at, 'from', s.origin_label, 'to', s.dest_label, 'km', s.km, 'total', s.price, 'gain', s.price - s.commission,
        'pay', s.payment, 'adults', s.adults, 'kids', s.kids, 'notes', s.notes, 'mine', s.driver_id is not null, 'name', split_part(private.mask_name(p.full_name), ' ', 1)) order by s.at)
      from private.sched_trips s join public.profiles p on p.id = s.passenger_id
      where s.status in ('pendiente', 'tomado') and s.passenger_id <> u and (s.driver_id = u or (s.driver_id is null and s.vehicle_type = d.vehicle_type))), '[]'::jsonb));
end $$;

create function public.guard_set(p_day date, p_on boolean) returns void language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); n date := private.night_day(now());
begin
  if not exists (select 1 from public.drivers where id = u and status = 'aprobado') then raise exception 'Solo los conductores aprobados pueden anotarse.'; end if;
  if p_day < n or p_day > n + 2 then raise exception 'Esa noche no está disponible para anotarse.'; end if;
  if p_on then insert into private.guard_nights (driver_id, day) values (u, p_day) on conflict do nothing;
  else delete from private.guard_nights where driver_id = u and day = p_day; end if;
end $$;

create function public.sched_take(p_id bigint) returns void language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); d public.drivers; s private.sched_trips;
begin
  select * into d from public.drivers where id = u and status = 'aprobado';
  if d.id is null then raise exception 'Solo los conductores aprobados pueden tomar viajes.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('take' || u::text, 0));
  select * into s from private.sched_trips where id = p_id for update;
  if s.id is null or s.status <> 'pendiente' or s.vehicle_type <> d.vehicle_type or s.passenger_id = u then raise exception 'Este viaje ya no está disponible.'; end if;
  if exists (select 1 from private.sched_trips where driver_id = u and status = 'tomado' and abs(extract(epoch from at - s.at)) < 2700) then
    raise exception 'Ya tomaste otro viaje cerca de esa hora.'; end if;
  update private.sched_trips set status = 'tomado', driver_id = u where id = s.id;
  perform private.tell(s.passenger_id, '✅ Ya tienes conductor para ' || private.at_txt(s.at), (select private.mask_name(full_name) from public.profiles where id = u) || ' tomó tu viaje' || coalesce(' a ' || s.dest_label, '') || '.', './?v=p', 'prog-' || s.id);
end $$;

create function public.sched_drop(p_id bigint) returns void language plpgsql security definer set search_path to '' as $$
declare s private.sched_trips;
begin
  update private.sched_trips set status = 'pendiente', driver_id = null where id = p_id and driver_id = (select auth.uid()) and status = 'tomado' returning * into s;
  if s.id is null then raise exception 'Ese viaje ya no está a tu nombre.'; end if;
  perform private.tell(s.passenger_id, '🔎 Buscamos otro conductor para tu viaje', 'El conductor no podrá hacer el de ' || private.at_txt(s.at) || '. Ya les avisamos a otros.', './?v=p', 'prog-' || s.id);
  perform private.sched_offer(s.id, (select auth.uid()));
end $$;

-- Cada minuto: recordar 1 hora antes, y 20 minutos antes convertirlo en un viaje de verdad
create function private.sched_tick() returns void language plpgsql security definer set search_path to '' as $$
declare s private.sched_trips; t public.trips; a record; ok boolean; v_err text; h int := extract(hour from now() at time zone 'America/Caracas');
begin
  for s in select * from private.sched_trips where status in ('pendiente', 'tomado') and not reminded and at <= now() + interval '60 minutes' and at > now() + interval '22 minutes' for update skip locked loop
    update private.sched_trips set reminded = true where id = s.id;
    if s.created_at > now() - interval '30 minutes' then continue; end if; -- lo acaba de programar
    perform private.tell(s.passenger_id, '⏰ Tu viaje es ' || private.at_txt(s.at), case when s.status = 'tomado' then 'Tu conductor ya está anotado. ' else 'Seguimos buscando conductor. ' end || 'Si ya no vas, cancélalo gratis en la app.', './?v=p', 'prog-' || s.id);
    if s.status = 'tomado' then
      perform private.tell(s.driver_id, '⏰ Tienes un viaje ' || private.at_txt(s.at), 'Conéctate antes de esa hora. Si no puedes, libéralo en la app para que lo tome otro.', './?v=d', 'prog-' || s.id);
    else
      for a in select id from public.profiles where role = 'admin' loop
        perform private.tell(a.id, '⚠️ Nadie ha tomado un viaje programado', 'Es ' || private.at_txt(s.at) || ' en ' || s.vehicle_type || '. Busca un conductor en Guardias.', './?v=a', 'prog-adm-' || s.id);
      end loop;
    end if;
  end loop;
  for s in select * from private.sched_trips where status in ('pendiente', 'tomado') and at <= now() + interval '20 minutes' order by at for update skip locked loop
    v_err := null; ok := false;
    begin
      perform set_config('request.jwt.claims', jsonb_build_object('sub', s.passenger_id, 'role', 'authenticated')::text, true);
      ok := s.driver_id is not null and exists (select 1 from public.drivers where id = s.driver_id and status = 'aprobado' and vehicle_type = s.vehicle_type);
      t := public.request_trip(s.vehicle_type, s.origin_lat, s.origin_lng, s.origin_label, s.dest_lat, s.dest_lng, s.dest_label, s.payment,
        p_notes => left('🕐 Programado ' || private.at_txt(s.at) || coalesce('. ' || s.notes, ''), 200), p_origin_note => s.origin_note, p_dest_note => s.dest_note,
        p_driver => case when ok then s.driver_id end, p_adults => s.adults, p_kids => s.kids);
      -- El precio prometido se respeta
      update public.trips set price = s.price, discount = 0, total = s.price, commission = s.commission, pax_fee = s.pax_fee where id = t.id;
      update private.sched_trips set status = 'lanzado', trip_id = t.id where id = s.id;
    exception when others then v_err := sqlerrm; end;
    perform set_config('request.jwt.claims', '', true);
    if v_err is null then
      perform private.tell(s.passenger_id, case when ok then '🛵 Le avisamos a tu conductor' else '🔎 Ya estamos buscando tu ' || s.vehicle_type end,
        'Tu viaje' || coalesce(' a ' || s.dest_label, '') || ' es ' || private.at_txt(s.at) || '. Toca para verlo.', './?v=p', 'prog-' || s.id);
    elsif s.at < now() - interval '10 minutes' then
      update private.sched_trips set status = 'vencido' where id = s.id;
      perform private.tell(s.passenger_id, 'No pudimos pedir tu viaje programado', left(v_err, 180), './?v=p', 'prog-' || s.id);
    end if;
  end loop;
  -- El conductor anotado no aceptó en 5 minutos: se abre a todos
  for a in select x.id from private.sched_trips s2 join public.trips x on x.id = s2.trip_id
           where s2.status = 'lanzado' and s2.at > now() - interval '1 hour' and x.status = 'buscando' and x.requested_driver is not null and x.created_at < now() - interval '5 minutes' loop
    update public.trips set requested_driver = null where id = a.id and status = 'buscando';
    perform private.call_push(jsonb_build_object('event', 'new_trip', 'trip', a.id));
  end loop;
  if h in (21, 22) then
    for a in select g.driver_id, g.day, d.online from private.guard_nights g join public.drivers d on d.id = g.driver_id
             where g.day = private.night_day(now()) and not g.reminded and d.status = 'aprobado' and g.created_at < now() - interval '1 hour' limit 15 loop
      update private.guard_nights set reminded = true where driver_id = a.driver_id and day = a.day;
      if not a.online then perform private.tell(a.driver_id, '🌙 Esta noche estás de guardia', 'Conéctate para que te lleguen los viajes. Si no puedes, quítate de la guardia en la app.', './?v=d', 'guardia'); end if;
    end loop;
  end if;
end $$;

create function public.admin_guard() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare n date := private.night_day(now());
begin
  if not private.is_staff() then raise exception 'Solo el administrador puede ver esto.'; end if;
  return jsonb_build_object(
    'nights', (select jsonb_agg(jsonb_build_object('d', n + i, 'L', coalesce((select jsonb_agg(jsonb_build_object('name', p.full_name, 'phone', p.phone, 'v', d.vehicle_type, 'on', d.online) order by d.vehicle_type desc, p.full_name)
        from private.guard_nights g join public.drivers d on d.id = g.driver_id join public.profiles p on p.id = d.id where g.day = n + i), '[]'::jsonb)) order by i) from generate_series(0, 2) i),
    'trips', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'at', s.at, 'v', s.vehicle_type, 'from', s.origin_label, 'to', s.dest_label, 'price', s.price, 'pax', p.full_name, 'phone', p.phone, 'drv', q.full_name, 'dphone', q.phone) order by s.at)
      from private.sched_trips s join public.profiles p on p.id = s.passenger_id left join public.profiles q on q.id = s.driver_id where s.status in ('pendiente', 'tomado')), '[]'::jsonb));
end $$;

-- «Probar que suena»: un aviso a uno mismo, máximo 1 cada 20 segundos
create function public.push_test() returns boolean language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); n int;
begin
  if not exists (select 1 from public.push_subscriptions where user_id = u) then return false; end if;
  insert into private.push_tests as x (user_id, at) values (u, now()) on conflict (user_id) do update set at = now() where x.at < now() - interval '20 seconds';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Espera unos segundos para probar otra vez.'; end if;
  perform private.tell(u, '🔔 ¡Funciona!', 'Así te avisamos cuando te hagan un pedido, aunque tengas la app cerrada.', './?v=biz', 'prueba');
  return true;
end $$;

do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('night_day', 'is_late', 'at_txt', 'tell', 'sched_price', 'sched_check', 'sched_offer', 'sched_tick') loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated'; end loop;
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('sched_quote', 'sched_create', 'sched_me', 'sched_cancel', 'guard_me', 'guard_set', 'sched_take', 'sched_drop', 'admin_guard', 'push_test') loop
    execute 'revoke all on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated'; end loop;
end $$;
select cron.schedule('programados', '* * * * *', 'select private.sched_tick()');
