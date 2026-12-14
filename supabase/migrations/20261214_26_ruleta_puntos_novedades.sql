-- MachiGo · Ruleta diaria, MachiPuntos (rachas y canje), cupones propios y flyer de Novedades.
-- Toda la lógica (24 h, día de Venezuela, sorteo, puntos, canje, validez de cupones) vive aquí.

----------------------------------------------------------------------
-- 0. Cupones con dueño (los de la ruleta y los canjeados con puntos)
----------------------------------------------------------------------
alter table public.coupons
  add column owner_id uuid references auth.users(id) on delete cascade,
  add column expires_at timestamptz,
  add column service text not null default 'all' check (service in ('all', 'viaje', 'envio')),
  add column source text not null default 'admin' check (source in ('admin', 'ruleta', 'puntos')),
  add column title text check (length(title) <= 60);
create index coupons_owner_idx on public.coupons (owner_id) where owner_id is not null;
create policy coupons_owner_select on public.coupons for select to authenticated using (owner_id = (select auth.uid()));

-- Código único del sistema: prefijo + 6 caracteres sin letras confusas
create or replace function private.new_coupon_code(p_prefix text)
returns text language plpgsql volatile set search_path = ''
as $$
declare v text;
begin
  loop
    v := p_prefix || (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '') from generate_series(1, 6));
    exit when not exists (select 1 from public.coupons where code = v);
  end loop;
  return v;
end;
$$;

-- Cupón personal de un solo uso
create or replace function private.grant_coupon(p_user uuid, p_prefix text, p_source text, p_title text,
  p_type text, p_value numeric, p_vehicle text, p_service text, p_days int)
returns public.coupons language plpgsql security definer set search_path = ''
as $$
declare c public.coupons;
begin
  insert into public.coupons (code, discount_type, value, vehicle, max_uses, per_user_limit, first_trip_only, active,
                              owner_id, expires_at, service, source, title)
  values (private.new_coupon_code(p_prefix), p_type, p_value, coalesce(p_vehicle, 'all'), 1, 1, false, true,
          p_user, now() + make_interval(days => greatest(1, p_days)), coalesce(p_service, 'all'), p_source, left(p_title, 60))
  returning * into c;
  return c;
end;
$$;

-- Validación de cupones: ahora también dueño, fecha y hora de vencimiento y servicio
drop function private.check_coupon(text, text, uuid);
create or replace function private.check_coupon(p_code text, p_vehicle text, p_user uuid, p_service text default 'viaje')
returns public.coupons language plpgsql stable security definer set search_path = ''
as $$
declare c public.coupons;
begin
  select * into c from public.coupons where code = upper(trim(p_code));
  if not found or not c.active or (c.owner_id is not null and c.owner_id <> p_user) then
    raise exception 'Ese cupón no existe o está pausado.';
  end if;
  if (c.expires_on is not null and c.expires_on < (now() at time zone 'America/Caracas')::date)
     or (c.expires_at is not null and c.expires_at < now()) then
    raise exception 'Ese cupón ya venció.';
  end if;
  if c.max_uses is not null and c.used_count >= c.max_uses then
    raise exception 'Ese cupón ya se agotó.';
  end if;
  if c.vehicle <> 'all' and c.vehicle <> p_vehicle then
    raise exception 'Ese cupón es solo para %.', c.vehicle;
  end if;
  if c.service <> 'all' and c.service <> coalesce(p_service, 'viaje') then
    raise exception '%', case when c.service = 'envio' then 'Ese cupón es solo para envíos y delivery.' else 'Ese cupón es solo para viajes.' end;
  end if;
  if c.first_trip_only and exists (
       select 1 from public.trips where passenger_id = p_user and status = 'completado') then
    raise exception 'Ese cupón es solo para el primer viaje.';
  end if;
  if (select count(*) from public.coupon_redemptions
      where coupon_id = c.id and passenger_id = p_user) >= c.per_user_limit then
    raise exception 'Ya usaste este cupón.';
  end if;
  -- Un cupón personal no puede estar puesto en dos servicios a la vez
  if c.owner_id is not null and (
       exists (select 1 from public.trips where coupon_id = c.id and status in ('buscando', 'aceptado', 'llego', 'en_viaje'))
       or exists (select 1 from public.orders where coupon_code = c.code and status in ('nuevo', 'aceptado', 'listo'))) then
    raise exception 'Ese cupón ya está puesto en otro pedido en curso.';
  end if;
  return c;
end;
$$;

-- Cálculo del precio con el servicio (viaje o envío) para validar el cupón
alter table public.orders add column coupon_code text;
drop function public.quote_trip(text, double precision, double precision, double precision, double precision, text);
drop function private.calc_trip(text, double precision, double precision, double precision, double precision, text, uuid);
create or replace function private.calc_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision, p_code text, p_user uuid, p_service text default 'viaje')
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  f public.fares; s public.app_settings; c public.coupons;
  v_km numeric; v_price numeric; v_night boolean; v_disc numeric := 0; v_err text;
begin
  select * into f from public.fares where vehicle_type = p_vehicle;
  if not found then raise exception 'Tipo de vehículo no válido.'; end if;
  select * into s from public.app_settings where id = 1;
  v_km := private.distance_km(p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng);
  v_price := greatest(f.minimum, f.base + f.per_km * v_km);
  v_night := private.is_night(s);
  if v_night then v_price := v_price * (1 + s.night_pct / 100); end if;
  v_price := round(v_price, 2);
  if coalesce(trim(p_code), '') <> '' then
    begin
      c := private.check_coupon(p_code, p_vehicle, p_user, p_service);
      v_disc := round(least(v_price, case when c.discount_type = 'pct' then v_price * c.value / 100 else c.value end), 2);
    exception when others then
      v_err := sqlerrm; c := null;
    end;
  end if;
  return jsonb_build_object(
    'distance_km', v_km, 'price', v_price, 'night', v_night,
    'night_pct', case when v_night then s.night_pct else 0 end,
    'discount', v_disc, 'total', v_price - v_disc,
    'commission', round(v_price * s.commission_pct / 100, 2) - v_disc,
    'bs_rate', s.bs_rate, 'total_bs', round((v_price - v_disc) * s.bs_rate, 2),
    'coupon_id', c.id, 'coupon_code', c.code, 'coupon_error', v_err);
end;
$$;

create or replace function public.quote_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision, p_code text default null, p_service text default 'viaje')
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'Debes iniciar sesión.'; end if;
  return private.calc_trip(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng, p_code, (select auth.uid()),
                           case when p_service = 'envio' then 'envio' else 'viaje' end);
end;
$$;

create or replace function public.request_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text, p_code text DEFAULT NULL::text, p_service text DEFAULT 'viaje'::text, p_pkg_kind text DEFAULT NULL::text, p_pkg_desc text DEFAULT NULL::text, p_recipient_name text DEFAULT NULL::text, p_recipient_phone text DEFAULT NULL::text, p_purchase numeric DEFAULT NULL::numeric, p_notes text DEFAULT NULL::text)
returns public.trips language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_envio boolean := p_service = 'envio';
  v_until timestamptz;
  q jsonb;
  t public.trips;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.';
  end if;
  v_until := (private.cancel_status(v_uid) ->> 'blocked_until')::timestamptz;
  if v_until is not null and v_until > now() then
    raise exception 'Cancelaste varios pedidos seguidos y tu cuenta quedó en pausa. Podrás pedir de nuevo el % a las %. Si fue un error, escríbele a MachiGo.',
      to_char(v_until at time zone 'America/Caracas', 'DD/MM'), to_char(v_until at time zone 'America/Caracas', 'HH12:MI am');
  end if;
  if p_service not in ('viaje', 'envio') then
    raise exception 'Tipo de servicio no válido.';
  end if;
  if v_envio and (p_pkg_kind is null or length(trim(coalesce(p_pkg_desc, ''))) < 2) then
    raise exception 'Describe qué vamos a llevar.';
  end if;
  q := private.calc_trip(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng, p_code, v_uid, p_service);
  if q ->> 'coupon_error' is not null then
    raise exception '%', q ->> 'coupon_error';
  end if;
  if (q ->> 'distance_km')::numeric < 0.1 then
    raise exception 'El destino está demasiado cerca.';
  end if;
  if (q ->> 'distance_km')::numeric > 80 then
    raise exception 'El destino está demasiado lejos.';
  end if;
  begin
    insert into public.trips (passenger_id, vehicle_type, origin_lat, origin_lng, origin_label,
      dest_lat, dest_lng, dest_label, distance_km, price, discount, total, commission, bs_rate,
      coupon_id, payment_method, service, pkg_kind, pkg_desc, recipient_name, recipient_phone,
      purchase_amount, notes)
    values (v_uid, p_vehicle, p_origin_lat, p_origin_lng, left(p_origin_label, 120),
      p_dest_lat, p_dest_lng, left(p_dest_label, 120), (q ->> 'distance_km')::numeric,
      (q ->> 'price')::numeric, (q ->> 'discount')::numeric, (q ->> 'total')::numeric,
      (q ->> 'commission')::numeric, (q ->> 'bs_rate')::numeric,
      (q ->> 'coupon_id')::bigint, p_payment, p_service,
      case when v_envio then p_pkg_kind end,
      case when v_envio then left(trim(p_pkg_desc), 200) end,
      case when v_envio then nullif(left(trim(p_recipient_name), 80), '') end,
      case when v_envio then nullif(left(trim(p_recipient_phone), 20), '') end,
      case when v_envio and p_purchase > 0 then round(p_purchase, 2) end,
      nullif(left(trim(p_notes), 200), ''))
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes un servicio activo.';
  end;
  return t;
end;
$$;

----------------------------------------------------------------------
-- 1. Ruleta diaria
----------------------------------------------------------------------
create table public.wheel_prizes (
  id bigint generated always as identity primary key,
  label text not null check (length(label) between 2 and 40),
  kind text not null check (kind in ('coupon', 'points', 'nada')),
  weight int not null default 10 check (weight between 0 and 1000),
  discount_type text check (discount_type in ('pct', 'fix')),
  value numeric(8, 2) check (value > 0),
  vehicle text not null default 'all' check (vehicle in ('all', 'moto', 'carro')),
  service text not null default 'all' check (service in ('all', 'viaje', 'envio')),
  coupon_days int not null default 7 check (coupon_days between 1 and 90),
  points int check (points between 1 and 10000),
  available_until timestamptz,
  max_wins int check (max_wins is null or max_wins > 0),
  wins_count int not null default 0,
  color text not null default '#065F46' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  check (kind <> 'coupon' or (discount_type is not null and value is not null and (discount_type <> 'pct' or value <= 100))),
  check (kind <> 'points' or points is not null)
);
alter table public.wheel_prizes enable row level security;
create policy wheel_prizes_admin on public.wheel_prizes for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
grant select, insert, update, delete on public.wheel_prizes to authenticated;

create table public.wheel_spins (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('diario', 'extra')),
  prize_id bigint references public.wheel_prizes(id) on delete set null,
  label text not null,
  coupon_id bigint references public.coupons(id) on delete set null,
  points int,
  created_at timestamptz not null default now()
);
create index wheel_spins_user_idx on public.wheel_spins (user_id, created_at desc);
alter table public.wheel_spins enable row level security;
create policy wheel_spins_select on public.wheel_spins for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
grant select on public.wheel_spins to authenticated;

insert into public.wheel_prizes (label, kind, weight, discount_type, value, vehicle, service, coupon_days, points, color, sort) values
  ('10% en delivery', 'coupon', 15, 'pct', 10, 'all', 'envio', 7, null, '#065F46', 1),
  ('Sigue intentando', 'nada', 30, null, null, 'all', 'all', 7, null, '#94A3B8', 2),
  ('+20 MachiPuntos', 'points', 20, null, null, 'all', 'all', 7, 20, '#F59E0B', 3),
  ('5% viaje en carro', 'coupon', 15, 'pct', 5, 'carro', 'viaje', 7, null, '#0E7490', 4),
  ('Sigue intentando', 'nada', 30, null, null, 'all', 'all', 7, null, '#CBD5E1', 5),
  ('Envío gratis', 'coupon', 2, 'pct', 100, 'all', 'envio', 5, null, '#DC2626', 6),
  ('+5 MachiPuntos', 'points', 25, null, null, 'all', 'all', 7, 5, '#FBBF24', 7),
  ('15% en tu viaje', 'coupon', 8, 'pct', 15, 'all', 'viaje', 7, null, '#047857', 8);

-- ¿Completó hoy (hora de Venezuela) algún viaje, envío o delivery?
create or replace function private.served_today(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.trips where passenger_id = p_user and status = 'completado'
    and (completed_at at time zone 'America/Caracas')::date = (now() at time zone 'America/Caracas')::date);
$$;

----------------------------------------------------------------------
-- 2. MachiPuntos y rachas
----------------------------------------------------------------------
alter table public.app_settings
  add column points_per_service int not null default 10 check (points_per_service between 0 and 1000),
  add column streak_days int not null default 3 check (streak_days between 2 and 30),
  add column streak_week_services int not null default 3 check (streak_week_services between 1 and 30),
  add column streak_bonus_pct int not null default 50 check (streak_bonus_pct between 0 and 500);

create table public.loyalty (
  user_id uuid primary key references auth.users(id) on delete cascade,
  points int not null default 0 check (points >= 0),
  lifetime int not null default 0,
  streak int not null default 0,
  best_streak int not null default 0,
  last_day date,
  week_start date,
  week_services int not null default 0
);
alter table public.loyalty enable row level security;
create policy loyalty_select on public.loyalty for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
grant select on public.loyalty to authenticated;

create table public.points_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  delta int not null,
  reason text not null check (reason in ('servicio', 'racha', 'ruleta', 'canje', 'admin')),
  trip_id bigint references public.trips(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  unique (trip_id, reason)
);
create index points_ledger_user_idx on public.points_ledger (user_id, created_at desc);
alter table public.points_ledger enable row level security;
create policy points_ledger_select on public.points_ledger for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
grant select on public.points_ledger to authenticated;

create table public.point_rewards (
  id bigint generated always as identity primary key,
  title text not null check (length(title) between 2 and 60),
  cost int not null check (cost between 1 and 100000),
  discount_type text not null check (discount_type in ('pct', 'fix')),
  value numeric(8, 2) not null check (value > 0),
  vehicle text not null default 'all' check (vehicle in ('all', 'moto', 'carro')),
  service text not null default 'all' check (service in ('all', 'viaje', 'envio')),
  coupon_days int not null default 15 check (coupon_days between 1 and 180),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  check (discount_type <> 'pct' or value <= 100)
);
alter table public.point_rewards enable row level security;
create policy point_rewards_admin on public.point_rewards for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
grant select, insert, update, delete on public.point_rewards to authenticated;
insert into public.point_rewards (title, cost, discount_type, value, vehicle, service, coupon_days, sort) values
  ('10% en tu próximo viaje', 50, 'pct', 10, 'all', 'viaje', 15, 1),
  ('Delivery a mitad de precio', 80, 'pct', 50, 'all', 'envio', 15, 2),
  ('Delivery gratis', 150, 'pct', 100, 'all', 'envio', 15, 3),
  ('Viaje en moto gratis', 200, 'pct', 100, 'moto', 'viaje', 15, 4);

-- Mueve puntos dejando constancia; un mismo viaje no suma dos veces por el mismo motivo
create or replace function private.add_points(p_user uuid, p_delta int, p_reason text, p_trip bigint, p_note text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_id bigint;
begin
  if p_delta = 0 then return false; end if;
  insert into public.points_ledger (user_id, delta, reason, trip_id, note)
  values (p_user, p_delta, p_reason, p_trip, left(p_note, 80))
  on conflict (trip_id, reason) do nothing
  returning id into v_id;
  if v_id is null then return false; end if;
  insert into public.loyalty (user_id, points, lifetime) values (p_user, greatest(p_delta, 0), greatest(p_delta, 0))
  on conflict (user_id) do update set points = public.loyalty.points + p_delta,
    lifetime = public.loyalty.lifetime + greatest(p_delta, 0);
  return true;
end;
$$;

-- Lunes de la semana (Venezuela) y día de hoy
create or replace function private.vz_today() returns date language sql stable set search_path = ''
as $$ select (now() at time zone 'America/Caracas')::date; $$;

-- Al completar un servicio: puntos + bono si la racha está activa
create or replace function private.trip_points()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare s public.app_settings; l public.loyalty; v_week date := date_trunc('week', private.vz_today())::date; v_on boolean; v_base int; v_bonus int;
begin
  if new.status <> 'completado' or old.status = 'completado' then return null; end if;
  select * into s from public.app_settings where id = 1;
  insert into public.loyalty (user_id) values (new.passenger_id) on conflict (user_id) do nothing;
  update public.loyalty set
    week_services = case when week_start = v_week then week_services + 1 else 1 end,
    week_start = v_week
  where user_id = new.passenger_id returning * into l;
  v_on := (l.streak >= s.streak_days and l.last_day >= private.vz_today() - 1) or l.week_services >= s.streak_week_services;
  v_base := s.points_per_service;
  v_bonus := case when v_on then round(v_base * s.streak_bonus_pct / 100.0)::int else 0 end;
  perform private.add_points(new.passenger_id, v_base, 'servicio', new.id, case when new.service = 'envio' then 'Envío completado' else 'Viaje completado' end);
  if v_bonus > 0 then perform private.add_points(new.passenger_id, v_bonus, 'racha', new.id, '🔥 Bono de racha'); end if;
  return null;
end;
$$;
create trigger trips_points after update of status on public.trips
  for each row execute function private.trip_points();

-- Entrar a la app cuenta para la racha (una vez por día de Venezuela)
create or replace function public.checkin()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_today date := private.vz_today();
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  insert into public.loyalty (user_id, streak, best_streak, last_day) values (v_uid, 1, 1, v_today)
  on conflict (user_id) do update set
    streak = case when public.loyalty.last_day = v_today then public.loyalty.streak
                  when public.loyalty.last_day = v_today - 1 then public.loyalty.streak + 1 else 1 end,
    best_streak = greatest(public.loyalty.best_streak,
                  case when public.loyalty.last_day = v_today then public.loyalty.streak
                       when public.loyalty.last_day = v_today - 1 then public.loyalty.streak + 1 else 1 end),
    last_day = v_today;
  return public.my_rewards();
end;
$$;

-- Todo lo que muestra la pantalla de Premios
create or replace function public.my_rewards()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid()); s public.app_settings; l public.loyalty;
  v_today date := private.vz_today(); v_week date := date_trunc('week', private.vz_today())::date;
  v_last timestamptz; v_extra_used boolean; v_served boolean; v_streak int; v_week_n int;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into s from public.app_settings where id = 1;
  select * into l from public.loyalty where user_id = v_uid;
  v_streak := case when l.last_day >= v_today - 1 then coalesce(l.streak, 0) else 0 end;
  v_week_n := case when l.week_start = v_week then coalesce(l.week_services, 0) else 0 end;
  select max(created_at) into v_last from public.wheel_spins where user_id = v_uid and kind = 'diario';
  v_extra_used := exists (select 1 from public.wheel_spins where user_id = v_uid and kind = 'extra'
                          and (created_at at time zone 'America/Caracas')::date = v_today);
  v_served := private.served_today(v_uid);
  return jsonb_build_object(
    'points', coalesce(l.points, 0), 'lifetime', coalesce(l.lifetime, 0),
    'streak', v_streak, 'best_streak', coalesce(l.best_streak, 0), 'week_services', v_week_n,
    'streak_active', v_streak >= s.streak_days or v_week_n >= s.streak_week_services,
    'rules', jsonb_build_object('per_service', s.points_per_service, 'streak_days', s.streak_days,
             'week_services', s.streak_week_services, 'bonus_pct', s.streak_bonus_pct),
    'spin_daily', v_last is null or v_last <= now() - interval '24 hours',
    'next_spin_at', case when v_last is not null and v_last > now() - interval '24 hours' then v_last + interval '24 hours' end,
    'spin_extra', v_served and not v_extra_used,
    'extra_used', v_extra_used,
    'prizes', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label, 'color', color, 'kind', kind) order by sort, id), '[]'::jsonb)
               from public.wheel_prizes where active and weight > 0 and (available_until is null or available_until > now())
                 and (max_wins is null or wins_count < max_wins)),
    'rewards', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'cost', cost, 'service', service, 'vehicle', vehicle) order by cost, sort), '[]'::jsonb)
                from public.point_rewards where active),
    'coupons', (select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'title', coalesce(c.title, c.code), 'type', c.discount_type,
                  'value', c.value, 'vehicle', c.vehicle, 'service', c.service, 'expires_at', c.expires_at, 'source', c.source) order by c.expires_at), '[]'::jsonb)
                from public.coupons c where c.owner_id = v_uid and c.active and c.used_count < coalesce(c.max_uses, 1)
                  and (c.expires_at is null or c.expires_at > now())));
end;
$$;

-- Girar la ruleta (todo se decide aquí: si puede girar, qué premio sale y el cupón)
create or replace function public.spin_wheel()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid()); v_kind text; p public.wheel_prizes; c public.coupons;
  v_total int; v_r int; v_last timestamptz;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('spin:' || v_uid::text, 0));
  select max(created_at) into v_last from public.wheel_spins where user_id = v_uid and kind = 'diario';
  if v_last is null or v_last <= now() - interval '24 hours' then
    v_kind := 'diario';
  elsif private.served_today(v_uid) and not exists (select 1 from public.wheel_spins where user_id = v_uid and kind = 'extra'
          and (created_at at time zone 'America/Caracas')::date = private.vz_today()) then
    v_kind := 'extra';
  else
    raise exception 'Ya usaste tu giro. El próximo es a las % (o completa un viaje o pedido hoy para ganar uno extra).',
      to_char((v_last + interval '24 hours') at time zone 'America/Caracas', 'HH12:MI am');
  end if;
  select coalesce(sum(weight), 0) into v_total from public.wheel_prizes
   where active and weight > 0 and (available_until is null or available_until > now()) and (max_wins is null or wins_count < max_wins);
  if v_total = 0 then raise exception 'La ruleta no está disponible en este momento.'; end if;
  v_r := floor(random() * v_total)::int;
  for p in select * from public.wheel_prizes
            where active and weight > 0 and (available_until is null or available_until > now()) and (max_wins is null or wins_count < max_wins)
            order by sort, id for update loop
    v_r := v_r - p.weight;
    exit when v_r < 0;
  end loop;
  update public.wheel_prizes set wins_count = wins_count + 1 where id = p.id;
  if p.kind = 'coupon' then
    c := private.grant_coupon(v_uid, 'RU', 'ruleta', p.label, p.discount_type, p.value, p.vehicle, p.service, p.coupon_days);
  end if;
  insert into public.wheel_spins (user_id, kind, prize_id, label, coupon_id, points)
  values (v_uid, v_kind, p.id, p.label, c.id, case when p.kind = 'points' then p.points end);
  if p.kind = 'points' then
    perform private.add_points(v_uid, p.points, 'ruleta', null, '🎡 Premio de la ruleta');
  end if;
  return jsonb_build_object('prize_id', p.id, 'label', p.label, 'kind', p.kind, 'points', p.points, 'spin', v_kind,
    'coupon', case when c.id is not null then jsonb_build_object('code', c.code, 'title', c.title, 'expires_at', c.expires_at, 'service', c.service) end);
end;
$$;

-- Canjear puntos por un cupón
create or replace function public.redeem_reward(p_reward bigint)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); r public.point_rewards; l public.loyalty; c public.coupons;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into r from public.point_rewards where id = p_reward and active;
  if not found then raise exception 'Esa recompensa ya no está disponible.'; end if;
  select * into l from public.loyalty where user_id = v_uid for update;
  if coalesce(l.points, 0) < r.cost then
    raise exception 'Te faltan % puntos para esta recompensa.', r.cost - coalesce(l.points, 0);
  end if;
  perform private.add_points(v_uid, -r.cost, 'canje', null, r.title);
  c := private.grant_coupon(v_uid, 'MP', 'puntos', r.title, r.discount_type, r.value, r.vehicle, r.service, r.coupon_days);
  return jsonb_build_object('code', c.code, 'title', c.title, 'expires_at', c.expires_at, 'service', c.service);
end;
$$;

----------------------------------------------------------------------
-- 3. Cupones en el delivery de la Vitrina
----------------------------------------------------------------------
drop function public.place_order(bigint, jsonb, text, text, double precision, double precision, text, text, text, text, text);
create or replace function public.place_order(p_business bigint, p_items jsonb, p_fulfillment text, p_vehicle text,
  p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_phone text, p_pay text,
  p_delivery_pay text, p_notes text, p_code text default null)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  b public.businesses;
  v_order bigint;
  v_sub numeric := 0;
  v_n int := 0;
  it jsonb;
  pr public.products;
  v_qty int;
  v_code text := nullif(upper(trim(coalesce(p_code, ''))), '');
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into b from public.businesses where id = p_business;
  if b.id is null or not private.biz_full(b) then raise exception 'Este negocio no está recibiendo pedidos por la app.'; end if;
  if b.owner_id = v_uid then raise exception 'No puedes pedirle a tu propio negocio.'; end if;
  if b.closed_now then raise exception 'El negocio está cerrado en este momento.'; end if;
  if p_fulfillment = 'delivery' then
    if not b.delivery or b.lat is null then raise exception 'Este negocio no tiene delivery.'; end if;
    if p_dest_lat is null or p_dest_lng is null then raise exception 'Indica dónde te lo llevamos.'; end if;
    if p_delivery_pay is null then raise exception 'Escoge cómo le pagas el delivery al conductor.'; end if;
  elsif p_fulfillment = 'retiro' then
    if not b.pickup then raise exception 'Este negocio no tiene retiro en tienda.'; end if;
    if v_code is not null then raise exception 'Los cupones son para el delivery.'; end if;
  else raise exception 'Forma de entrega no válida.'; end if;
  if v_code is not null then
    perform private.check_coupon(v_code, coalesce(p_vehicle, 'moto'), v_uid, 'envio');
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'El pedido debe tener entre 1 y 30 productos.';
  end if;
  if (select count(*) from public.orders where customer_id = v_uid and status in ('nuevo', 'aceptado', 'listo')) >= 3 then
    raise exception 'Ya tienes 3 pedidos en curso. Espera a que avancen.';
  end if;
  insert into public.orders (business_id, customer_id, customer_name, fulfillment, vehicle, dest_lat, dest_lng, dest_label, customer_phone,
    pay_method, delivery_pay, notes, subtotal, items_count, bs_rate, coupon_code)
  values (b.id, v_uid, (select left(full_name, 80) from public.profiles where id = v_uid), p_fulfillment, coalesce(p_vehicle, 'moto'),
    case when p_fulfillment = 'delivery' then p_dest_lat end, case when p_fulfillment = 'delivery' then p_dest_lng end,
    left(nullif(trim(p_dest_label), ''), 120), nullif(p_phone, ''), p_pay,
    case when p_fulfillment = 'delivery' then p_delivery_pay end, left(nullif(trim(p_notes), ''), 200), 0, 0,
    (select bs_rate from public.app_settings where id = 1), v_code)
  returning id into v_order;
  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := (it ->> 'qty')::int;
    if v_qty is null or v_qty not between 1 and 50 then raise exception 'Cantidad no válida.'; end if;
    select * into pr from public.products where id = (it ->> 'id')::bigint and business_id = b.id;
    if pr.id is null then raise exception 'Un producto ya no existe. Actualiza la página.'; end if;
    if not pr.available then raise exception '"%" está agotado.', pr.name; end if;
    insert into public.order_items (order_id, product_id, name, price, qty) values (v_order, pr.id, pr.name, pr.price, v_qty);
    v_sub := v_sub + pr.price * v_qty; v_n := v_n + v_qty;
  end loop;
  update public.orders set subtotal = round(v_sub, 2), items_count = v_n where id = v_order;
  return v_order;
end;
$$;

create or replace function private.dispatch_order(p_order bigint)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  o public.orders; b public.businesses; p public.profiles; q jsonb; t public.trips;
begin
  select * into o from public.orders where id = p_order;
  select * into b from public.businesses where id = o.business_id;
  select * into p from public.profiles where id = o.customer_id;
  q := private.calc_trip(o.vehicle, b.lat, b.lng, o.dest_lat, o.dest_lng, o.coupon_code, o.customer_id, 'envio');
  begin
    insert into public.trips (passenger_id, vehicle_type, origin_lat, origin_lng, origin_label,
      dest_lat, dest_lng, dest_label, distance_km, price, discount, total, commission, bs_rate, coupon_id,
      payment_method, service, pkg_kind, pkg_desc, recipient_name, recipient_phone, notes, purchase_amount)
    values (o.customer_id, o.vehicle, b.lat, b.lng, left(b.name || coalesce(' · ' || b.address, ''), 120),
      o.dest_lat, o.dest_lng, o.dest_label, greatest((q ->> 'distance_km')::numeric, 0.1),
      (q ->> 'price')::numeric, (q ->> 'discount')::numeric, (q ->> 'total')::numeric, (q ->> 'commission')::numeric,
      (q ->> 'bs_rate')::numeric, (q ->> 'coupon_id')::bigint,
      o.delivery_pay, 'envio',
      case b.category when 'comida' then 'comida' when 'ropa' then 'ropa' when 'calzado' then 'ropa' else 'paquete' end,
      left('Pedido #' || o.id || ' de ' || b.name || ' (' || o.items_count || ' producto' || case when o.items_count = 1 then '' else 's' end || case when o.pay_method = 'pago_movil' then ', ya pagado al negocio)' else '). Paga ' || to_char(o.subtotal, 'FM999990.00') || ' $ en el negocio y cóbraselo al cliente' end, 200),
      left(p.full_name, 80), coalesce(o.customer_phone, regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g')),
      o.notes, case when o.pay_method <> 'pago_movil' then o.subtotal end)
    returning * into t;
  exception when unique_violation then
    raise exception 'El cliente tiene otro servicio MachiGo activo. Intenta de nuevo en unos minutos.';
  end;
  update public.orders set trip_id = t.id, status = 'en_camino', updated_at = now() where id = o.id;
  return t.id;
end;
$$;

----------------------------------------------------------------------
-- 4. Flyer de Novedades
----------------------------------------------------------------------
alter table public.app_settings
  add column promo_active boolean not null default false,
  add column promo_id int not null default 1,
  add column promo_title text not null default '¡Novedades en MachiGo!' check (length(promo_title) <= 60),
  add column promo_text text not null default '🎡 Gira la Ruleta Diaria y gana cupones · ⭐ Suma MachiPuntos en cada viaje y pedido · 🔥 Mantén tu racha y gana más' check (length(promo_text) <= 300),
  add column promo_image text check (promo_image is null or length(promo_image) < 400),
  add column promo_cta text not null default '¡Probar ahora!' check (length(promo_cta) <= 30),
  add column promo_action text not null default 'ruleta' check (promo_action in ('ruleta', 'puntos', 'vitrina', 'pasajero', 'url', 'cerrar')),
  add column promo_url text check (promo_url is null or promo_url ~ '^https://'),
  add column promo_freq text not null default 'daily' check (promo_freq in ('once', 'daily'));
grant select (points_per_service, streak_days, streak_week_services, streak_bonus_pct,
              promo_active, promo_id, promo_title, promo_text, promo_image, promo_cta, promo_action, promo_url, promo_freq),
      update (points_per_service, streak_days, streak_week_services, streak_bonus_pct,
              promo_active, promo_id, promo_title, promo_text, promo_image, promo_cta, promo_action, promo_url, promo_freq)
  on public.app_settings to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('promo', 'promo', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy promo_admin_select on storage.objects for select to authenticated using (bucket_id = 'promo' and (select private.is_admin()));
create policy promo_admin_insert on storage.objects for insert to authenticated with check (bucket_id = 'promo' and (select private.is_admin()));
create policy promo_admin_update on storage.objects for update to authenticated using (bucket_id = 'promo' and (select private.is_admin()));
create policy promo_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'promo' and (select private.is_admin()));

----------------------------------------------------------------------
-- Permisos
----------------------------------------------------------------------
revoke execute on function public.quote_trip(text, double precision, double precision, double precision, double precision, text, text),
  public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text, text, text, text, text, text, numeric, text),
  public.place_order(bigint, jsonb, text, text, double precision, double precision, text, text, text, text, text, text),
  public.checkin(), public.my_rewards(), public.spin_wheel(), public.redeem_reward(bigint) from public, anon;
grant execute on function public.quote_trip(text, double precision, double precision, double precision, double precision, text, text),
  public.request_trip(text, double precision, double precision, text, double precision, double precision, text, text, text, text, text, text, text, text, numeric, text),
  public.place_order(bigint, jsonb, text, text, double precision, double precision, text, text, text, text, text, text),
  public.checkin(), public.my_rewards(), public.spin_wheel(), public.redeem_reward(bigint) to authenticated;
revoke execute on function private.new_coupon_code(text), private.grant_coupon(uuid, text, text, text, text, numeric, text, text, int),
  private.check_coupon(text, text, uuid, text), private.calc_trip(text, double precision, double precision, double precision, double precision, text, uuid, text),
  private.served_today(uuid), private.add_points(uuid, int, text, bigint, text), private.vz_today(), private.trip_points()
  from public, anon, authenticated;
