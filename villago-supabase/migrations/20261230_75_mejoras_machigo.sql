-- VillaGo · Mejoras de MachiGo pasadas a la Villa: rescate del viaje, amigos y grupos, 3 ventas gratis, foto del vehículo, códigos de barras,
-- testimonios, avisos de pedidos sin aceptar. NO cambia las tarifas de la Villa (private.calc_trip y public.fares quedan igual).
set check_function_bodies = off;

-- La Villa es una sola zona
create or replace function public.zone_of(p_lat double precision, p_lng double precision) returns text language sql immutable parallel safe set search_path to '' as $$ select 'mq'::text $$;

CREATE OR REPLACE FUNCTION private.mix_num(v jsonb, lo numeric)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric between lo and 1000 else false end $function$
;

CREATE OR REPLACE FUNCTION private.mix_ok(o jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare x jsonb; k text; v jsonb;
begin
  if o is null then return true; end if;
  if jsonb_typeof(o) <> 'object' or length(o::text) > 12000 or o ->> 'k' is distinct from 'helado' then return false; end if;
  if jsonb_typeof(o -> 'b') is distinct from 'array' or jsonb_typeof(o -> 'p') is distinct from 'object'
    or jsonb_typeof(coalesce(o -> 'bn', '{}')) <> 'object' or jsonb_typeof(coalesce(o -> 'tn', '{}')) <> 'object'
    or jsonb_typeof(o -> 'f') is distinct from 'array' or jsonb_typeof(o -> 's') is distinct from 'object' or jsonb_typeof(o -> 't') is distinct from 'object' then return false; end if;
  if jsonb_array_length(o -> 'b') not between 1 and 3 or not o -> 'b' <@ '["cone","cup","tub"]'::jsonb then return false; end if;
  for k in select * from jsonb_array_elements_text(o -> 'b') loop
    v := o -> 'p' -> k;
    if jsonb_typeof(v) is distinct from 'array' then return false; end if;
    if jsonb_array_length(v) <> 3 or v = '[null,null,null]'::jsonb then return false; end if;
    for x in select * from jsonb_array_elements(v) loop
      if jsonb_typeof(x) <> 'null' and not private.mix_num(x, 0.01) then return false; end if;
    end loop;
  end loop;
  for k, v in select * from jsonb_each(coalesce(o -> 'bn', '{}')) loop
    if k not in ('cone', 'cup', 'tub') or jsonb_typeof(v) <> 'string' or length(trim(v #>> '{}')) not between 2 and 16 then return false; end if;
  end loop;
  for k, v in select * from jsonb_each(coalesce(o -> 'tn', '{}')) loop
    if k !~ '^x\d{1,2}$' or jsonb_typeof(v) <> 'string' or length(trim(v #>> '{}')) not between 2 and 24 then return false; end if;
  end loop;
  if jsonb_array_length(o -> 'f') not between 1 and 60 then return false; end if;
  for x in select * from jsonb_array_elements(o -> 'f') loop
    if jsonb_typeof(x) <> 'object' or coalesce(x ->> 'i', '') !~ '^\d{1,3}$' or jsonb_typeof(x -> 'i') <> 'number'
      or length(trim(coalesce(x ->> 'n', ''))) not between 2 and 24 or coalesce(x ->> 'h', '') !~ '^#[0-9A-Fa-f]{6}$'
      or coalesce(x ->> 'c', '#000000') !~ '^#[0-9A-Fa-f]{6}$' or coalesce(x ->> 'v', '#000000') !~ '^#[0-9A-Fa-f]{6}$'
      or coalesce(x ->> 'g', '') !~ '^[a-z]{3,10}$' or coalesce(x ->> 't', '') !~ '^[123]$' or jsonb_typeof(x -> 'on') is distinct from 'boolean' then return false; end if;
  end loop;
  if (select count(*) <> count(distinct e ->> 'i') from jsonb_array_elements(o -> 'f') e) then return false; end if;
  for k, v in select * from jsonb_each(o -> 's') loop
    if k not in ('choc', 'fres', 'areq', 'parc') or not private.mix_num(v, 0) then return false; end if;
  end loop;
  for k, v in select * from jsonb_each(o -> 't') loop
    if (k not in ('lluv', 'chis', 'mani', 'whip', 'cher', 'cook', 'waf', 'straw') and not coalesce(o -> 'tn', '{}') ? k) or not private.mix_num(v, 0) then return false; end if;
  end loop;
  return true;
end $function$
;

-- Tablas nuevas
create table if not exists public.barcodes (
  code text not null,
  name text not null,
  section text,
  description text,
  business_id bigint,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.business_drivers (
  id bigint generated always as identity not null,
  business_id bigint not null,
  user_id uuid not null,
  created_at timestamp with time zone default now() not null,
  removed_at timestamp with time zone
);
create table if not exists public.friend_group_members (
  group_id bigint not null,
  user_id uuid not null,
  joined_at timestamp with time zone default now() not null,
  read_at timestamp with time zone default now() not null,
  pinged_at timestamp with time zone,
  muted boolean default false not null,
  left_at timestamp with time zone
);
create table if not exists public.friend_group_messages (
  id bigint generated always as identity not null,
  group_id bigint not null,
  sender uuid not null,
  body text not null,
  kind text default 'texto'::text not null,
  media text,
  data jsonb,
  created_at timestamp with time zone default now() not null
);
create table if not exists public.friend_groups (
  id bigint generated always as identity not null,
  name text not null,
  owner uuid,
  created_at timestamp with time zone default now() not null,
  last_at timestamp with time zone default now() not null
);
create table if not exists public.testimonials (
  id bigint generated always as identity not null,
  author_id uuid not null,
  kind text not null,
  order_id bigint,
  business_id bigint,
  body text not null,
  show_name boolean default true not null,
  status text default 'pendiente'::text not null,
  created_at timestamp with time zone default now() not null
);
create table if not exists private.driver_avail (
  driver_id uuid not null,
  ok_at timestamp with time zone default now() not null,
  ask_at timestamp with time zone,
  last_ask_at timestamp with time zone,
  missed integer,
  off_at timestamp with time zone
);
create table if not exists private.friend_lookups (
  user_id uuid not null,
  at timestamp with time zone default now() not null
);
create table if not exists private.rescue_cfg (
  id integer default 1 not null,
  ask_on boolean default true not null,
  misses integer default 3 not null,
  answer_min integer default 20 not null,
  ask_every_h integer default 3 not null
);
create table if not exists private.trip_alerts (
  passenger_id uuid not null,
  vehicle_type text not null,
  zone text default 'mq'::text not null,
  created_at timestamp with time zone default now() not null,
  until timestamp with time zone not null,
  notified_at timestamp with time zone
);
alter table private.rescue_cfg add constraint rescue_cfg_pkey PRIMARY KEY (id);
alter table public.testimonials add constraint testimonials_pkey PRIMARY KEY (id);
alter table public.business_drivers add constraint business_drivers_pkey PRIMARY KEY (id);
alter table public.barcodes add constraint barcodes_pkey PRIMARY KEY (code);
alter table private.trip_alerts add constraint trip_alerts_pkey PRIMARY KEY (passenger_id);
alter table private.driver_avail add constraint driver_avail_pkey PRIMARY KEY (driver_id);
alter table public.friend_groups add constraint friend_groups_pkey PRIMARY KEY (id);
alter table public.friend_group_members add constraint friend_group_members_pkey PRIMARY KEY (group_id, user_id);
alter table public.friend_group_messages add constraint friend_group_messages_pkey PRIMARY KEY (id);
alter table public.business_drivers add constraint business_drivers_business_id_user_id_key UNIQUE (business_id, user_id);
alter table private.rescue_cfg add constraint rescue_cfg_id_check CHECK ((id = 1));
alter table public.testimonials add constraint testimonials_kind_check CHECK ((kind = ANY (ARRAY['cliente'::text, 'negocio'::text, 'conductor'::text])));
alter table public.testimonials add constraint testimonials_body_check CHECK (((char_length(btrim(body)) >= 8) AND (char_length(btrim(body)) <= 240)));
alter table public.testimonials add constraint testimonials_status_check CHECK ((status = ANY (ARRAY['pendiente'::text, 'aprobado'::text, 'rechazado'::text])));
alter table public.barcodes add constraint barcodes_code_check CHECK ((code ~ '^[0-9]{8,14}$'::text));
alter table public.barcodes add constraint barcodes_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 80)));
alter table public.barcodes add constraint barcodes_section_check CHECK ((length(section) <= 40));
alter table public.barcodes add constraint barcodes_description_check CHECK ((length(description) <= 300));
alter table private.trip_alerts add constraint trip_alerts_vehicle_type_check CHECK ((vehicle_type = ANY (ARRAY['moto'::text, 'carro'::text])));
alter table public.friend_groups add constraint friend_groups_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 30)));
alter table public.friend_group_messages add constraint friend_group_messages_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 300)));
alter table public.friend_group_messages add constraint friend_group_messages_kind_check CHECK ((kind = ANY (ARRAY['texto'::text, 'sticker'::text, 'producto'::text, 'tienda'::text, 'lugar'::text, 'viaje'::text, 'aviso'::text])));
alter table public.friend_group_messages add constraint friend_group_messages_media_check CHECK ((char_length(media) <= 120));
alter table public.friend_group_messages add constraint friend_group_messages_data_check CHECK (((data IS NULL) OR (length((data)::text) <= 900)));
alter table public.testimonials add constraint testimonials_author_id_fkey FOREIGN KEY (author_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.testimonials add constraint testimonials_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL;
alter table public.testimonials add constraint testimonials_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.business_drivers add constraint business_drivers_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public.business_drivers add constraint business_drivers_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.barcodes add constraint barcodes_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE SET NULL;
alter table private.trip_alerts add constraint trip_alerts_passenger_id_fkey FOREIGN KEY (passenger_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table private.driver_avail add constraint driver_avail_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
alter table private.friend_lookups add constraint friend_lookups_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.friend_groups add constraint friend_groups_owner_fkey FOREIGN KEY (owner) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.friend_group_members add constraint friend_group_members_group_id_fkey FOREIGN KEY (group_id) REFERENCES friend_groups(id) ON DELETE CASCADE;
alter table public.friend_group_members add constraint friend_group_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.friend_group_messages add constraint friend_group_messages_group_id_fkey FOREIGN KEY (group_id) REFERENCES friend_groups(id) ON DELETE CASCADE;
alter table public.friend_group_messages add constraint friend_group_messages_sender_fkey FOREIGN KEY (sender) REFERENCES profiles(id) ON DELETE CASCADE;
CREATE INDEX business_drivers_user ON public.business_drivers USING btree (user_id);
CREATE INDEX barcodes_business_id_idx ON public.barcodes USING btree (business_id);
CREATE INDEX trip_alerts_wait ON private.trip_alerts USING btree (vehicle_type, zone, created_at) WHERE (notified_at IS NULL);
CREATE UNIQUE INDEX testimonials_one_per_role ON public.testimonials USING btree (author_id, kind) WHERE (order_id IS NULL);
CREATE INDEX testimonials_public_idx ON public.testimonials USING btree (status, created_at DESC);
CREATE UNIQUE INDEX testimonials_one_per_order ON public.testimonials USING btree (author_id, order_id) WHERE (order_id IS NOT NULL);
CREATE INDEX friend_lookups_idx ON private.friend_lookups USING btree (user_id, at);
CREATE INDEX friend_groups_owner_idx ON public.friend_groups USING btree (owner);
CREATE INDEX friend_group_members_user_idx ON public.friend_group_members USING btree (user_id);
CREATE INDEX friend_group_messages_idx ON public.friend_group_messages USING btree (group_id, id DESC);
CREATE INDEX friend_group_messages_sender_idx ON public.friend_group_messages USING btree (sender);
alter table public.barcodes enable row level security;
revoke all on public.barcodes from public, anon, authenticated;
alter table public.business_drivers enable row level security;
revoke all on public.business_drivers from public, anon, authenticated;
alter table public.friend_group_members enable row level security;
revoke all on public.friend_group_members from public, anon, authenticated;
alter table public.friend_group_messages enable row level security;
revoke all on public.friend_group_messages from public, anon, authenticated;
alter table public.friend_groups enable row level security;
revoke all on public.friend_groups from public, anon, authenticated;
alter table public.testimonials enable row level security;
revoke all on public.testimonials from public, anon, authenticated;
alter table private.driver_avail enable row level security;
revoke all on private.driver_avail from public, anon, authenticated;
alter table private.friend_lookups enable row level security;
revoke all on private.friend_lookups from public, anon, authenticated;
alter table private.rescue_cfg enable row level security;
revoke all on private.rescue_cfg from public, anon, authenticated;
alter table private.trip_alerts enable row level security;
revoke all on private.trip_alerts from public, anon, authenticated;
insert into private.rescue_cfg (id) values (1) on conflict do nothing;

-- Columnas nuevas
alter table public.app_settings add column if not exists big_order_items integer default 10 not null;
alter table public.app_settings add column if not exists big_order_usd numeric(8,2) default 60 not null;
alter table public.app_settings add column if not exists biz_free_sales integer default 3 not null;
alter table public.app_settings add column if not exists biz_grace_days integer default 3 not null;
alter table public.businesses add column if not exists items_n integer default 0 not null;
alter table public.businesses add column if not exists level smallint default 0 not null;
alter table public.businesses add column if not exists free_left integer;
alter table public.commission_payments add column if not exists kind text default 'comision'::text not null;
alter table public.drivers add column if not exists vehicle_photo_url text;
alter table public.drivers add column if not exists vehicle_photo_ok boolean default false not null;
alter table public.drivers add column if not exists zone text generated always as (public.zone_of(lat, lng)) stored;
alter table public.drivers add column if not exists alt_vehicle_photo_url text;
alter table public.drivers add column if not exists alt_vehicle_photo_ok boolean default false not null;
alter table public.friend_codes add column if not exists by_phone boolean default true not null;
alter table public.friend_codes add column if not exists by_friends boolean default true not null;
alter table public.friend_messages add column if not exists kind text default 'texto'::text not null;
alter table public.friend_messages add column if not exists media text;
alter table public.friend_messages add column if not exists secs smallint;
alter table public.friend_messages add column if not exists data jsonb;
alter table public.order_items add column if not exists opts jsonb;
alter table public.orders add column if not exists late_n smallint default 0 not null;
alter table public.orders add column if not exists late_at timestamp with time zone;
alter table public.orders add column if not exists cancel_reason text;
alter table public.orders add column if not exists late_off boolean default false not null;
alter table public.products add column if not exists barcode text;
alter table public.products add column if not exists opts jsonb;
alter table public.profiles add column if not exists home_zone text;
alter table private.sched_trips add column if not exists zone text default 'mq'::text not null;
alter table public.trips add column if not exists requested_until timestamp with time zone;
alter table public.trips add column if not exists zone text generated always as (public.zone_of(origin_lat, origin_lng)) stored;
alter table public.trips add column if not exists big_load boolean default false not null;
alter table public.trips add column if not exists store_driver boolean default false not null;
alter table public.trips add column if not exists rescued text;
alter table public.orders add constraint orders_cancel_reason_check CHECK ((char_length(cancel_reason) <= 80));
alter table public.profiles add constraint profiles_home_zone_check CHECK ((home_zone = ANY (ARRAY['mq'::text, 'sj'::text])));
alter table public.app_settings add constraint app_settings_big_order_items_check CHECK (((big_order_items >= 2) AND (big_order_items <= 500)));
alter table public.app_settings add constraint app_settings_big_order_usd_check CHECK (((big_order_usd >= (1)::numeric) AND (big_order_usd <= (10000)::numeric)));
alter table public.businesses add constraint businesses_level_check CHECK (((level >= 0) AND (level <= 3)));
alter table public.commission_payments add constraint commission_payments_kind_check CHECK ((kind = ANY (ARRAY['comision'::text, 'intercom'::text])));
alter table public.app_settings add constraint app_settings_biz_free_sales_check CHECK (((biz_free_sales >= 1) AND (biz_free_sales <= 50)));
alter table public.app_settings add constraint app_settings_biz_grace_days_check CHECK (((biz_grace_days >= 1) AND (biz_grace_days <= 30)));
alter table public.businesses add constraint businesses_free_left_check CHECK (((free_left >= 0) AND (free_left <= 50)));
alter table public.products add constraint products_barcode_check CHECK ((barcode ~ '^[0-9]{8,14}$'::text));
alter table public.friend_messages add constraint friend_messages_media_check CHECK ((char_length(media) <= 120));
alter table public.friend_messages add constraint friend_messages_secs_check CHECK (((secs >= 1) AND (secs <= 60)));
alter table public.trips add constraint trips_rescued_check CHECK ((rescued = ANY (ARRAY['cambio'::text, 'aviso'::text])));
alter table public.products add constraint products_opts_ok CHECK (private.mix_ok(opts));
alter table public.friend_messages add constraint friend_messages_data_check CHECK (((data IS NULL) OR (length((data)::text) <= 900)));
alter table public.friend_messages add constraint friend_messages_kind_check CHECK ((kind = ANY (ARRAY['texto'::text, 'sticker'::text, 'voz'::text, 'producto'::text, 'tienda'::text, 'lugar'::text, 'viaje'::text])));
CREATE INDEX profiles_tel_idx ON public.profiles USING btree ("right"(regexp_replace(phone, '\D'::text, ''::text, 'g'::text), 10));
CREATE INDEX businesses_owner_idx ON public.businesses USING btree (owner_id) WHERE (owner_id IS NOT NULL);
CREATE INDEX orders_trip_id ON public.orders USING btree (trip_id);
drop index if exists public.businesses_one_per_owner; -- ahora hasta 3 negocios por cuenta (private.biz_owner_limit)

-- Funciones (las de un argumento más reemplazan a las viejas)
CREATE OR REPLACE FUNCTION private.acc_gone(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.profiles p where p.id = p_user and p.full_name = 'Cuenta eliminada' and p.phone is null)
      or exists (select 1 from auth.users u where u.id = p_user and u.deleted_at is not null);
$function$;
revoke all on function private.acc_gone(p_user uuid) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.alert_next(p_driver uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
revoke all on function private.alert_next(p_driver uuid) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.are_friends(x uuid, y uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.friends f where f.a = least(x, y) and f.b = greatest(x, y) and f.status = 'amigos') $function$;
revoke all on function private.are_friends(x uuid, y uuid) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.avail_check()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
revoke all on function private.avail_check() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.biz_expiry_nudges()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record; v_price numeric; v_today date := (now() at time zone 'America/Caracas')::date; v_n int := 0; v_list text := ''; v_title text; v_body text; v_stats text;
begin
  select biz_price into v_price from public.app_settings where id = 1;
  for r in
    select b.id, b.name, b.owner_id, b.paid_until, (b.paid_until - v_today) as left_days,
      (select count(distinct v.viewer) from public.business_views v where v.business_id = b.id and v.day > v_today - 30) as people,
      (select count(*) from public.orders o where o.business_id = b.id and o.status = 'entregado' and o.created_at > now() - interval '30 days') as sold_n,
      (select coalesce(sum(o.subtotal), 0) from public.orders o where o.business_id = b.id and o.status = 'entregado' and o.created_at > now() - interval '30 days') as sold
    from public.businesses b
    where b.status = 'activo' and b.plan = 'completo' and b.owner_id is not null and coalesce(b.free_left, 0) = 0
      and (b.paid_until - v_today) in (14, 7, 3, 1, 0)
      and not exists (select 1 from public.biz_expiry_notices n where n.business_id = b.id and n.paid_until = b.paid_until and n.stage = b.paid_until - v_today)
  loop
    insert into public.biz_expiry_notices (business_id, paid_until, stage) values (r.id, r.paid_until, r.left_days);
    v_stats := case when r.people > 0 then r.people || case when r.people = 1 then ' persona vio' else ' personas vieron' end || ' tu tienda en los últimos 30 días' else 'Tu tienda está en la Vitrina' end
      || case when r.sold_n > 0 then ' y vendiste $' || trim(to_char(r.sold, 'FM999990.00')) || ' por la app' else '' end || '.';
    v_title := case r.left_days when 14 then '📅 Tu plan de la Vitrina vence en 2 semanas'
      when 7 then '⏳ Faltan 7 días para que venza tu plan' when 3 then '⚠️ Quedan 3 días de tu plan en la Vitrina'
      when 1 then '⚠️ Mañana vence tu plan de la Vitrina' else '❗ Hoy vence tu plan de la Vitrina' end;
    v_body := v_stats || ' Renueva por $' || trim(to_char(v_price, 'FM999990.00')) || ' al mes para seguir recibiendo pedidos.';
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', r.owner_id, 'title', v_title, 'body', v_body, 'tag', 'biz-plan-' || r.id, 'url', './?v=biz'));
    v_n := v_n + 1;
    v_list := v_list || case when v_list = '' then '' else ' · ' end || r.name || ' (' || case when r.left_days = 0 then 'hoy' else r.left_days || 'd' end || ', ' || r.people || ' visitas' || case when r.sold_n > 0 then ', $' || trim(to_char(r.sold, 'FM999990.00')) else '' end || ')';
  end loop;
  if v_n > 0 then
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', p.id,
      'title', '📲 Escríbeles hoy: ' || v_n || case when v_n = 1 then ' plan por vencer' else ' planes por vencer' end,
      'body', left(v_list, 280), 'tag', 'adm-biz-plan', 'url', './?v=a'))
    from public.profiles p where p.role = 'admin';
  end if;
  return v_n;
end $function$;
revoke all on function private.biz_expiry_nudges() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.biz_full(b businesses)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select b.status = 'activo' and (coalesce(b.free_left, 0) > 0
    or (b.plan = 'completo' and coalesce(b.paid_until, '1900-01-01'::date) >= (now() at time zone 'America/Caracas')::date)) $function$;
revoke all on function private.biz_full(b businesses) from public, anon, authenticated;
grant execute on function private.biz_full(b businesses) to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.biz_items_count()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op <> 'INSERT' then
    update public.businesses b set items_n = (select count(*) from public.products p where p.business_id = b.id and p.available) where b.id = old.business_id;
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.business_id <> old.business_id) then
    update public.businesses b set items_n = (select count(*) from public.products p where p.business_id = b.id and p.available) where b.id = new.business_id;
  end if;
  return null;
end $function$;
revoke all on function private.biz_items_count() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.biz_level_calc(p_business bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with o as (select * from public.orders where business_id = p_business and items_count > 0 and created_at > now() - interval '90 days'),
  sale as (select coalesce(sum(least(c, 3)), 0)::int n, coalesce(sum(c), 0)::int tot from (select count(*) c from o where status = 'entregado' group by customer_id) x),
  bad as (select count(*)::int n from o where status = 'rechazado' or (status = 'cancelado' and (cancel_reason = 'La tienda no responde' or late_n >= 2))),
  r as (select count(rating)::int n, round(avg(rating), 2) a from o where rating is not null),
  v as (select sale.n sales, case when sale.tot + bad.n = 0 then 100 else round(100.0 * sale.tot / (sale.tot + bad.n))::int end att, r.n rn, r.a ra from sale, bad, r)
  select jsonb_build_object('sales', sales, 'att', att, 'ratings', rn, 'rating', ra, 'level',
    case when sales >= 50 and att >= 90 and (rn < 3 or ra >= 4.5) then 3
         when sales >= 20 and att >= 80 and (rn < 3 or ra >= 4.2) then 2
         when sales >= 5 and att >= 70 and (rn < 3 or ra >= 4.0) then 1 else 0 end) from v;
$function$;
revoke all on function private.biz_level_calc(p_business bigint) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.biz_level_set(p_business bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v int := (private.biz_level_calc(p_business) ->> 'level')::int; b public.businesses;
begin
  select * into b from public.businesses where id = p_business for update;
  if b.id is null or b.level = v then return; end if;
  update public.businesses set level = v where id = b.id;
  if v > b.level and b.owner_id is not null then
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', b.owner_id, 'url', './?v=biz', 'tag', 'level-' || b.id,
      'title', (array['🥉', '🥈', '🥇'])[v] || ' ¡' || b.name || ' ahora es nivel ' || (array['Bronce', 'Plata', 'Oro'])[v] || '!',
      'body', 'Lo ganaste vendiendo y atendiendo bien. Tu insignia ya se ve en la Vitrina.'));
  end if;
end $function$;
revoke all on function private.biz_level_set(p_business bigint) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.biz_levels_refresh()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record;
begin
  for r in select b.id from public.businesses b where b.level > 0 or exists (select 1 from public.orders o where o.business_id = b.id and o.created_at > now() - interval '90 days') loop
    perform private.biz_level_set(r.id);
  end loop;
end $function$;
revoke all on function private.biz_levels_refresh() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.biz_open(b businesses)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare h jsonb := b.hours; n timestamp := now() at time zone 'America/Caracas'; t text := to_char(now() at time zone 'America/Caracas', 'HH24:MI');
  d int := extract(dow from now() at time zone 'America/Caracas'); o text; c text;
begin
  if b.closed_now then return false; end if;
  if jsonb_typeof(h -> 'd') is distinct from 'array' or h ->> 'o' is null or h ->> 'c' is null then return null; end if;
  o := h ->> 'o'; c := h ->> 'c';
  if c > o then return h -> 'd' @> to_jsonb(d) and t >= o and t < c; end if;
  return (h -> 'd' @> to_jsonb(d) and t >= o) or (h -> 'd' @> to_jsonb((d + 6) % 7) and t < c);
end $function$;
revoke all on function private.biz_open(b businesses) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.biz_owner_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and (select count(*) from public.businesses where owner_id = new.owner_id and id <> new.id) >= 3 then
    raise exception 'Una cuenta puede tener máximo 3 negocios.';
  end if;
  return new;
end $function$;
revoke all on function private.biz_owner_limit() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.business_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user = 'authenticated' and not private.is_admin() then
    if tg_op = 'INSERT' then
      new.owner_id := null; new.plan := 'gratis'; new.paid_until := null; new.trial_used := false; new.featured_until := null; new.free_left := null;
      new.rating := 0; new.rating_count := 0; new.pm_bank := null; new.pm_phone := null; new.pm_id := null; new.zelle_id := null; new.zelle_name := null;
    else
      new.owner_id := old.owner_id; new.plan := old.plan; new.paid_until := old.paid_until; new.trial_used := old.trial_used; new.free_left := old.free_left;
      new.featured_until := old.featured_until; new.rating := old.rating; new.rating_count := old.rating_count;
      if private.is_staff() and old.owner_id is distinct from (select auth.uid()) then
        if new.status is distinct from old.status and not ((old.status = 'pendiente' and new.status = 'activo') or new.status = 'suspendido') then
          new.status := old.status;
        end if;
        new.pm_bank := old.pm_bank; new.pm_phone := old.pm_phone; new.pm_id := old.pm_id; new.zelle_id := old.zelle_id; new.zelle_name := old.zelle_name;
      else
        new.status := old.status; new.is_mall := old.is_mall; new.source_note := old.source_note;
      end if;
    end if;
  end if;
  if tg_op = 'INSERT' and new.free_left is null and not coalesce(new.is_mall, false) then
    new.free_left := coalesce((select s.biz_free_sales from public.app_settings s where s.id = 1), 3);
  end if;
  if new.mall_id is not null and (tg_op = 'INSERT' or new.mall_id is distinct from old.mall_id)
     and not exists (select 1 from public.businesses where id = new.mall_id and is_mall) then
    raise exception 'Ese centro comercial no existe.';
  end if;
  return new;
end;
$function$;
revoke all on function private.business_guard() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.cancel_status(p_uid uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
revoke all on function private.cancel_status(p_uid uuid) from public, anon, authenticated;
grant execute on function private.cancel_status(p_uid uuid) to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.dispatch_order(p_order bigint, p_driver uuid DEFAULT NULL::uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o public.orders; b public.businesses; p public.profiles; q jsonb; t public.trips;
begin
  select * into o from public.orders where id = p_order;
  select * into b from public.businesses where id = o.business_id;
  select * into p from public.profiles where id = o.customer_id;
  if p_driver is null then
    p_driver := private.store_driver_free(b.id, o.vehicle, o.customer_id);
    if p_driver is null then  -- tiene repartidor pero está desconectado: se le avisa y el pedido sale a todos
      perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', x.user_id, 'url', './?v=d', 'tag', 'tienda' || b.id,
        'title', '🏪 ' || left(b.name, 40) || ' tiene un pedido', 'body', 'Conéctate si quieres llevarlo. Ya le avisamos también a los demás conductores.'))
      from public.business_drivers x join public.drivers e on e.id = x.user_id
      where x.business_id = b.id and x.removed_at is null and e.status = 'aprobado' and not e.online and e.vehicle_type = o.vehicle and e.id <> o.customer_id;
    end if;
  end if;
  if p_driver is not null and not exists (
    select 1 from public.drivers d where d.id = p_driver and d.status = 'aprobado' and d.online
      and d.vehicle_type = o.vehicle and d.id <> o.customer_id
      and not exists (select 1 from public.trips x where x.driver_id = d.id and x.status in ('aceptado', 'llego', 'en_viaje'))) then
    raise exception 'Ese conductor ya no está disponible. Elige otro o avisa a todos.';
  end if;
  q := private.calc_trip(o.vehicle, b.lat, b.lng, o.dest_lat, o.dest_lng, o.coupon_code, o.customer_id, 'envio', o.id);
  begin
    insert into public.trips (passenger_id, vehicle_type, origin_lat, origin_lng, origin_label,
      dest_lat, dest_lng, dest_label, distance_km, price, discount, total, commission, bs_rate, coupon_id,
      payment_method, service, pkg_kind, pkg_desc, recipient_name, recipient_phone, notes, purchase_amount,
      requested_driver, requested_until, biz_pays, store_driver)
    values (o.customer_id, o.vehicle, b.lat, b.lng, left(b.name || coalesce(' · ' || b.address, ''), 120),
      o.dest_lat, o.dest_lng, o.dest_label, greatest((q ->> 'distance_km')::numeric, 0.1),
      (q ->> 'price')::numeric, (q ->> 'discount')::numeric, (q ->> 'total')::numeric, (q ->> 'commission')::numeric,
      (q ->> 'bs_rate')::numeric, (q ->> 'coupon_id')::bigint,
      o.delivery_pay, 'envio',
      case b.category when 'comida' then 'comida' when 'ropa' then 'ropa' when 'calzado' then 'ropa' else 'paquete' end,
      left('Pedido #' || o.id || ' de ' || b.name || ' (' || o.items_count || ' producto' || case when o.items_count = 1 then '' else 's' end || case when o.pay_method in ('pago_movil', 'zelle') then ', lo paga el cliente a la tienda)' else '). Paga ' || to_char(o.subtotal, 'FM999990.00') || ' $ en el negocio y cóbraselo al cliente' end
        || case when o.status <> 'listo' then '. Espera el aviso de que está listo para ir a buscarlo.' else '' end, 200),
      left(p.full_name, 80), coalesce(o.customer_phone, regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g')),
      o.notes, case when o.pay_method not in ('pago_movil', 'zelle') then o.subtotal end,
      p_driver, case when p_driver is not null then now() + interval '90 seconds' end, o.delivery_prepaid,
      exists (select 1 from public.business_drivers x where x.business_id = b.id and x.user_id = p_driver and x.removed_at is null))
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes otro servicio VillaGo activo. Termínalo o cancélalo antes de pedir con delivery.';
  end;
  update public.orders set trip_id = t.id, updated_at = now(),
    status = case when status = 'listo' then 'en_camino' else status end where id = o.id;
  return t.id;
end;
$function$;
revoke all on function private.dispatch_order(p_order bigint, p_driver uuid) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.driver_free()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_table_name = 'drivers' then
    insert into private.driver_avail (driver_id) values (new.id)
    on conflict (driver_id) do update set ok_at = now(), ask_at = null, off_at = null;
    perform private.alert_next(new.id);
  else perform private.alert_next(new.driver_id); end if;
  return null;
exception when others then raise warning 'driver_free: %', sqlerrm; return null;
end $function$;
revoke all on function private.driver_free() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.find_phone(p_phone text)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id from public.profiles p left join public.friend_codes c on c.user_id = p.id left join auth.users u on u.id = p.id
  where right(regexp_replace(p.phone, '\D', '', 'g'), 10) = right(regexp_replace(p_phone, '\D', '', 'g'), 10)
    and length(regexp_replace(p_phone, '\D', '', 'g')) between 10 and 13 and coalesce(c.by_phone, true)
  order by u.last_sign_in_at desc nulls last limit 1 $function$;
revoke all on function private.find_phone(p_phone text) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.free_drivers(p_vehicle text, p_zone text, p_not uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select count(*)::int from public.drivers d
  where d.status = 'aprobado' and d.online and d.vehicle_type = p_vehicle and coalesce(d.zone, 'mq') = p_zone and d.id <> p_not
    and d.location_at > now() - interval '3 hours'
    and not exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('aceptado', 'llego', 'en_viaje')) $function$;
revoke all on function private.free_drivers(p_vehicle text, p_zone text, p_not uuid) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.friend_attach(p_uid uuid, p_kind text, p_data jsonb, OUT body text, OUT data jsonb)
 RETURNS record
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id bigint := case when p_data ->> 'id' ~ '^\d{1,15}$' then (p_data ->> 'id')::bigint end; v_la double precision; v_ln double precision;
begin
  if p_kind = 'producto' then
    select '🛍️ ' || left(p.name, 100), jsonb_build_object('id', p.id, 'biz', b.id, 'n', left(p.name, 100), 'p', p.price, 'b', left(b.name, 80), 'img', left(p.photo_url, 400)) into body, data
      from public.products p join public.businesses b on b.id = p.business_id where p.id = v_id and p.available and b.status = 'activo' and private.biz_full(b);
  elsif p_kind = 'tienda' then
    select '🏪 ' || left(b.name, 100), jsonb_build_object('id', b.id, 'n', left(b.name, 80), 'c', b.category, 'img', left(b.logo_url, 400)) into body, data from public.businesses b where b.id = v_id and b.status = 'activo';
  elsif p_kind = 'lugar' then
    v_la := case when jsonb_typeof(p_data -> 'lat') = 'number' then (p_data ->> 'lat')::float8 end; v_ln := case when jsonb_typeof(p_data -> 'lng') = 'number' then (p_data ->> 'lng')::float8 end;
    if v_la between 0 and 13 and v_ln between -74 and -59 and trim(coalesce(p_data ->> 'n', '')) <> '' then
      data := jsonb_build_object('n', left(trim(p_data ->> 'n'), 80), 'lat', v_la, 'lng', v_ln); body := '📍 ' || (data ->> 'n'); end if;
  elsif p_kind = 'viaje' then
    select '🛵 Voy en camino', jsonb_build_object('trip', t.id, 'v', t.vehicle_type, 'd', left(coalesce(t.dest_label, 'Punto en el mapa'), 80)) into body, data
      from public.trips t where t.passenger_id = p_uid and t.service = 'viaje' and t.status in ('aceptado', 'llego', 'en_viaje') order by t.id desc limit 1;
    if data is null then raise exception 'Primero pide tu viaje. Cuando un conductor lo acepte, lo puedes mandar por aquí.'; end if;
  end if;
  if data is null then raise exception 'Eso ya no está disponible.'; end if;
end $function$;
revoke all on function private.friend_attach(p_uid uuid, p_kind text, p_data jsonb, OUT body text, OUT data jsonb) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.friend_name(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select coalesce(nullif(split_part(btrim(coalesce(p, '')), ' ', 1) || coalesce(' ' || nullif(upper(left(split_part(btrim(coalesce(p, '')), ' ', 2), 1)), '') || '.', ''), ''), 'Usuario') $function$;
revoke all on function private.friend_name(p text) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.friends_clean()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  delete from public.friend_messages where created_at < now() - interval '60 days';
  delete from public.friend_group_messages where created_at < now() - interval '60 days';
  delete from public.friend_groups where last_at < now() - interval '90 days';
  delete from private.friend_lookups where at < now() - interval '2 days';
  delete from public.friends where status = 'pendiente' and created_at < now() - interval '60 days';
  delete from public.friend_reports where created_at < now() - interval '180 days' $function$;
revoke all on function private.friends_clean() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.friends_home_v1()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid()); v_code text; v_list jsonb; v_sug jsonb;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  insert into public.friend_codes (user_id) values (v_uid) on conflict do nothing;
  select code into v_code from public.friend_codes where user_id = v_uid;
  select coalesce(jsonb_agg(x.j order by x.last_at desc), '[]') into v_list from (
    select f.last_at, jsonb_build_object('id', f.id, 'uid', p.id, 'name', coalesce(nullif(trim(p.full_name), ''), 'Usuario'), 'avatar_url', p.avatar_url,
      'st', case f.status when 'amigos' then 'amigos' when 'bloqueado' then 'bloqueado' else case when f.asked_by = v_uid then 'out' else 'in' end end,
      'last', case when f.status = 'amigos' then (select jsonb_build_object('body', m.body, 'at', m.created_at, 'mine', m.sender = v_uid) from public.friend_messages m where m.friend_id = f.id order by m.id desc limit 1) end,
      'unread', case when f.status = 'amigos' then (select count(*) from public.friend_messages m where m.friend_id = f.id and m.sender <> v_uid and m.created_at > case when f.a = v_uid then f.a_read else f.b_read end) else 0 end,
      'driver', case when d.id is not null then jsonb_build_object('vehicle_type', d.vehicle_type, 'vehicle_desc', d.vehicle_desc, 'plate', case when f.status = 'amigos' then d.plate end,
        'rating', d.rating, 'trips', d.trips_done, 'online', d.online and f.status = 'amigos',
        'busy', f.status = 'amigos' and exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('aceptado', 'llego', 'en_viaje'))) end) j
    from public.friends f join public.profiles p on p.id = case when f.a = v_uid then f.b else f.a end
    left join public.drivers d on d.id = p.id and d.status = 'aprobado'
    where v_uid in (f.a, f.b) and (f.status in ('pendiente', 'amigos') or (f.status = 'bloqueado' and f.blocked_by = v_uid))
    order by f.last_at desc limit 200) x;
  select coalesce(jsonb_agg(jsonb_build_object('uid', p.id, 'name', coalesce(nullif(trim(p.full_name), ''), 'Usuario'), 'avatar_url', p.avatar_url, 'trips', s.n, 'at', s.at, 'drove', s.drove) order by s.at desc), '[]') into v_sug
  from (select u.o, count(*) n, max(u.at) at, bool_or(u.drove) drove from (
      select driver_id o, completed_at at, true drove from public.trips where passenger_id = v_uid and status = 'completado' and driver_id is not null
      union all select passenger_id, completed_at, false from public.trips where driver_id = v_uid and status = 'completado') u
    where u.o is not null and u.o <> v_uid and u.at > now() - interval '90 days'
      and not exists (select 1 from public.friends f where f.a = least(v_uid, u.o) and f.b = greatest(v_uid, u.o))
    group by u.o order by 3 desc limit 10) s join public.profiles p on p.id = s.o;
  return jsonb_build_object('code', v_code, 'list', v_list, 'sug', v_sug);
end $function$;
revoke all on function private.friends_home_v1() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.friends_of(x uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select f.b from public.friends f where f.a = x and f.status = 'amigos' union all select f.a from public.friends f where f.b = x and f.status = 'amigos' $function$;
revoke all on function private.friends_of(x uuid) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.group_put(p_uid uuid, p_group bigint, p_users uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid; v_n text; g text;
begin
  select name into g from public.friend_groups where id = p_group;
  foreach u in array (select array(select distinct x from unnest(p_users) x)) loop
    if u is null or not private.are_friends(p_uid, u) then raise exception 'Solo puedes agregar a tus amigos.'; end if;
    select private.friend_name(full_name) into v_n from public.profiles where id = u;
    if exists (select 1 from public.friend_group_members where group_id = p_group and user_id = u and left_at is not null) then raise exception '% salió de este grupo.', v_n; end if;
    if exists (select 1 from public.friend_group_members m join public.friends f on f.a = least(m.user_id, u) and f.b = greatest(m.user_id, u) where m.group_id = p_group and m.left_at is null and f.status = 'bloqueado') then
      raise exception 'No se puede agregar a % a este grupo.', v_n; end if;
    insert into public.friend_group_members (group_id, user_id, read_at) values (p_group, u, now() - interval '1 second') on conflict do nothing;
    if found then perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', u, 'title', '👥 Te agregaron a ' || g, 'body', coalesce((select split_part(nullif(trim(full_name), ''), ' ', 1) from public.profiles where id = p_uid), 'Un amigo') || ' te metió en el grupo. Entra a saludar.', 'tag', 'amigo-0' || p_group, 'url', './?v=am')); end if;
  end loop;
  if (select count(*) from public.friend_group_members where group_id = p_group and left_at is null) > 20 then raise exception 'El grupo es de máximo 20 personas.'; end if;
end $function$;
revoke all on function private.group_put(p_uid uuid, p_group bigint, p_users uuid[]) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.in_group(p_id bigint, p_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.friend_group_members m where m.group_id = p_id and m.user_id = (select auth.uid()) and m.left_at is null and p_at >= m.joined_at) $function$;
revoke all on function private.in_group(p_id bigint, p_at timestamp with time zone) from public, anon, authenticated;
grant execute on function private.in_group(p_id bigint, p_at timestamp with time zone) to authenticated;

CREATE OR REPLACE FUNCTION private.mask_plate(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when length(coalesce(p, '')) < 5 then '***' else upper(left(p, 2)) || '***' || upper(right(p, 2)) end;
$function$;
revoke all on function private.mask_plate(p text) from public, anon, authenticated;
grant execute on function private.mask_plate(p text) to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.mix_item(o jsonb, s jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  sl jsonb := '{"choc":["chocolate","#4B2412"],"fres":["fresa","#D3183C"],"areq":["arequipe","#C47A26"],"parc":["parchita","#F56E00"]}';
  tl jsonb := '{"lluv":"Lluvia de colores","chis":"Chispas de chocolate","mani":"Maní","whip":"Crema batida","cher":"Cereza","cook":"Galleta","waf":"Barquillita","straw":"Fresa entera"}';
  b text := s ->> 'b'; n int; x jsonb; f jsonb; k text; pr numeric; v_f jsonb := '[]'; v_t jsonb := '[]'; v_s jsonb; base text; nm text; who text; seen text[] := '{}';
begin
  if jsonb_typeof(s) is distinct from 'object' then raise exception 'Actualiza la app para armar tu helado.'; end if;
  if b is null or not o -> 'b' ? b or coalesce(s ->> 'n', '') !~ '^[123]$' then raise exception 'Ese envase ya no está disponible. Arma tu helado otra vez.'; end if;
  n := (s ->> 'n')::int;
  pr := (o -> 'p' -> b ->> (n - 1))::numeric;
  if pr is null then raise exception 'Ese tamaño ya no está disponible. Arma tu helado otra vez.'; end if;
  if jsonb_typeof(s -> 'f') is distinct from 'array' or jsonb_array_length(s -> 'f') <> n then raise exception 'Escoge todos los sabores de tu helado.'; end if;
  for x in select * from jsonb_array_elements(s -> 'f') loop
    select e into f from jsonb_array_elements(o -> 'f') e where e -> 'i' = x;
    if f is null then raise exception 'Un sabor ya no está disponible. Arma tu helado otra vez.'; end if;
    if not (f ->> 'on')::boolean then raise exception 'Se acabó el sabor «%». Escoge otro.', f ->> 'n'; end if;
    v_f := v_f || jsonb_build_array(jsonb_build_array(f ->> 'n', f ->> 'h'));
  end loop;
  k := coalesce(s ->> 's', '');
  if k <> '' then
    if not o -> 's' ? k then raise exception 'Ese sirope ya no está disponible.'; end if;
    pr := pr + (o -> 's' ->> k)::numeric; v_s := sl -> k;
  end if;
  if jsonb_typeof(coalesce(s -> 't', '[]')) <> 'array' or jsonb_array_length(coalesce(s -> 't', '[]')) > 8 then raise exception 'Los extras no son válidos.'; end if;
  for k in select * from jsonb_array_elements_text(coalesce(s -> 't', '[]')) loop
    if k is null or k = any(seen) or not o -> 't' ? k then raise exception 'Un extra ya no está disponible. Arma tu helado otra vez.'; end if;
    seen := seen || k; pr := pr + (o -> 't' ->> k)::numeric; v_t := v_t || jsonb_build_array(coalesce(tl ->> k, o -> 'tn' ->> k));
  end loop;
  who := left(trim(regexp_replace(coalesce(s ->> 'who', ''), '[[:cntrl:]]', '', 'g')), 24);
  base := coalesce(trim(o -> 'bn' ->> b), case b when 'cone' then 'Barquilla' when 'cup' then 'Vaso' else 'Tina' end) || ' de ' || n || case when b = 'tub' then ' sabor' || case when n > 1 then 'es' else '' end else ' bola' || case when n > 1 then 's' else '' end end;
  nm := base || ': ' || (select string_agg(e ->> 0, ', ') from jsonb_array_elements(v_f) e)
    || coalesce(' · Sirope de ' || (v_s ->> 0), '') || coalesce(' · ' || (select string_agg(e, ', ') from jsonb_array_elements_text(v_t) e), '')
    || case when who <> '' then ' · Para ' || who else '' end;
  return jsonb_build_object('name', nm, 'price', round(pr, 2), 'opts', jsonb_strip_nulls(jsonb_build_object('t', base, 'f', v_f, 's', v_s, 'x', v_t, 'who', nullif(who, ''),
    'sel', jsonb_build_object('b', b, 'n', n, 'f', s -> 'f', 's', coalesce(s ->> 's', ''), 't', coalesce(s -> 't', '[]'), 'who', who))));
end $function$;
revoke all on function private.mix_item(o jsonb, s jsonb) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.order_free_sale()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.businesses; s record; v_today date := (now() at time zone 'America/Caracas')::date; v_n int; v_end date;
begin
  update public.businesses set free_left = free_left - 1
   where id = new.business_id and free_left > 0 and owner_id is distinct from new.customer_id returning * into b;
  if b.id is null then return null; end if;
  select biz_price, biz_grace_days, biz_free_sales into s from public.app_settings where id = 1;
  if b.free_left > 0 then
    v_n := greatest(s.biz_free_sales - b.free_left, 1);
    if b.owner_id is not null then
      perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', b.owner_id, 'title', '🎉 ¡Venta entregada por VillaGo!',
        'body', 'Llevas ' || v_n || ' de ' || s.biz_free_sales || ' ventas gratis. ' || case when b.free_left = 1 then 'Te queda 1.' else 'Te quedan ' || b.free_left || '.' end, 'tag', 'biz-plan-' || b.id, 'url', './?v=biz'));
    end if;
    return null;
  end if;
  v_end := greatest(coalesce(b.paid_until, v_today), v_today + s.biz_grace_days);
  update public.businesses set plan = 'completo', trial_used = true, paid_until = v_end where id = b.id;
  -- El aviso de hoy ya lo damos aquí: que la tarea diaria no lo repita
  insert into public.biz_expiry_notices (business_id, paid_until, stage) values (b.id, v_end, v_end - v_today) on conflict do nothing;
  if b.owner_id is not null then
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', b.owner_id, 'title', '🏆 ¡Completaste tus ' || s.biz_free_sales || ' ventas gratis!',
      'body', 'VillaGo ya te trae clientes. Activa tu plan por $' || trim(to_char(s.biz_price, 'FM999990.00')) || ' al mes. Tienes hasta el ' || to_char(v_end, 'DD/MM') || ' para seguir recibiendo pedidos.', 'tag', 'biz-plan-' || b.id, 'url', './?v=biz'));
  end if;
  perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', p.id, 'title', '💰 ' || b.name || ' completó sus ventas gratis',
    'body', 'Escríbele para que active su plan. Tiene hasta el ' || to_char(v_end, 'DD/MM') || '.', 'tag', 'adm-biz-plan', 'url', './?v=a')) from public.profiles p where p.role = 'admin';
  return null;
end $function$;
revoke all on function private.order_free_sale() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.order_late_check()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record; v_push boolean; a record; v_min int;
begin
  for r in
    select o.id, o.late_n, o.customer_name, o.items_count, o.subtotal, o.updated_at, b.name, b.phone, b.owner_id
      from public.orders o join public.businesses b on b.id = o.business_id
     where o.status = 'nuevo' and o.items_count > 0 and o.late_n < 4 and o.created_at > now() - interval '3 days'
       and coalesce(o.late_at, o.updated_at) < now() - (array[2, 2, 3, 5])[o.late_n + 1] * interval '1 minute'
       and private.biz_open(b) is not false
       and (o.fulfillment <> 'delivery' or exists (select 1 from public.trips t where t.id = o.trip_id and t.driver_id is not null))
     for update of o skip locked
  loop
    update public.orders set late_n = r.late_n + 1, late_at = now() where id = r.id;
    v_push := exists (select 1 from public.push_subscriptions s where s.user_id = r.owner_id);
    v_min := greatest(2, (extract(epoch from now() - r.updated_at) / 60)::int);
    if v_push then
      perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', r.owner_id, 'url', './?v=biz', 'tag', 'order-' || r.id || '-' || r.late_n,
        'title', '⏰ ' || coalesce(split_part(r.customer_name, ' ', 1), 'Un cliente') || ' espera que aceptes su pedido',
        'body', 'Pedido #' || r.id || ' · ' || r.items_count || case when r.items_count = 1 then ' producto' else ' productos' end || ' · $' || to_char(r.subtotal, 'FM999990.00') || '. Toca para aceptarlo antes de que cancele.'));
    end if;
    if r.late_n = 1 or (r.late_n = 0 and not v_push) then
      for a in select id from public.profiles where role = 'admin' and id is distinct from r.owner_id loop
        perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', a.id, 'url', './?v=a', 'tag', 'adm-late-' || r.id,
          'title', '📞 Llama a ' || r.name || ': pedido #' || r.id || ' sin aceptar',
          'body', 'Lleva ' || v_min || ' min esperando.' || case when v_push then '' else ' Esta tienda NO tiene las notificaciones activadas.' end || coalesce(' Tel. ' || r.phone, '')));
      end loop;
    end if;
  end loop;
  for r in
    update public.orders o set late_for = o.status
     where o.status = 'aceptado' and o.late_for is distinct from o.status
       and o.items_count > 0 and o.updated_at < now() - interval '15 minutes' and o.created_at > now() - interval '1 day'
    returning o.id
  loop
    perform private.call_push(jsonb_build_object('event', 'order_late', 'order', r.id));
  end loop;
end $function$;
revoke all on function private.order_late_check() from public, anon, authenticated;
grant execute on function private.order_late_check() to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.order_level()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status in ('entregado', 'rechazado', 'cancelado') and (new.status is distinct from old.status or new.rating is distinct from old.rating) then
    perform private.biz_level_set(new.business_id);
  end if;
  return null;
end $function$;
revoke all on function private.order_level() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.phone10(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select nullif(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10), '');
$function$;
revoke all on function private.phone10(p text) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.product_mix()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.opts is not null and private.mix_ok(new.opts) then
    new.price := round((select min((e #>> '{}')::numeric) from jsonb_array_elements_text(new.opts -> 'b') k, jsonb_array_elements(new.opts -> 'p' -> k) e where jsonb_typeof(e) = 'number'), 2);
    new.old_price := null;
  end if;
  return new;
end $function$;
revoke all on function private.product_mix() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.rescue_alt(t trips)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v text := case t.vehicle_type when 'carro' then 'moto' else 'carro' end; z text := coalesce(t.zone, 'mq'); n int; q jsonb;
begin
  if t.service <> 'viaje' then return null; end if;
  if v = 'moto' and (t.pax_adults > 1 or t.pax_kids > 0 or not (private.in_moto_zone(t.origin_lat, t.origin_lng) and private.in_moto_zone(t.dest_lat, t.dest_lng))) then return null; end if;
  n := private.free_drivers(v, z, t.passenger_id);
  if n = 0 then return null; end if;
  q := private.with_pax(private.calc_trip(v, t.origin_lat, t.origin_lng, t.dest_lat, t.dest_lng, null, t.passenger_id, 'viaje'), v, 'viaje', 1);
  return jsonb_build_object('vehicle', v, 'n', n, 'total', (q ->> 'total')::numeric, 'bs_rate', (q ->> 'bs_rate')::numeric, 'now', t.total, 'coupon', t.coupon_id is not null);
end $function$;
revoke all on function private.rescue_alt(t trips) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.rescue_take(p_trip bigint, p_kind text)
 RETURNS trips
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
revoke all on function private.rescue_take(p_trip bigint, p_kind text) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.sched_offer(p_id bigint, p_not uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s private.sched_trips; r record;
begin
  select * into s from private.sched_trips where id = p_id;
  for r in select d.id from public.drivers d left join private.guard_nights g on g.driver_id = d.id and g.day = private.night_day(s.at)
           where d.status = 'aprobado' and d.vehicle_type = s.vehicle_type and coalesce(d.zone, 'mq') = s.zone and d.id <> s.passenger_id and d.id is distinct from p_not
             and (d.online or (g.driver_id is not null and private.is_late(s.at)))
             and exists (select 1 from public.push_subscriptions p where p.user_id = d.id)
           order by (g.driver_id is not null) desc, d.location_at desc nulls last limit 12 loop
    perform private.tell(r.id, '🕐 Viaje programado para ' || private.at_txt(s.at), coalesce(s.origin_label, 'La Villa') || ' → ' || coalesce(s.dest_label, 'destino')
      || ' · Ganas $' || to_char(s.price - s.commission, 'FM999990.00') || '. Toca para tomarlo.', './?v=d', 'prog-' || s.id);
  end loop;
end $function$;
revoke all on function private.sched_offer(p_id bigint, p_not uuid) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.sched_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s private.sched_trips; t public.trips; a record; ok boolean; v_err text; h int := extract(hour from now() at time zone 'America/Caracas');
begin
  for s in select * from private.sched_trips where status in ('pendiente', 'tomado') and not reminded and at <= now() + interval '60 minutes' and at > now() + interval '22 minutes' for update skip locked loop
    update private.sched_trips set reminded = true where id = s.id;
    if s.created_at > now() - interval '30 minutes' then continue; end if;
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
        p_driver => case when ok then s.driver_id end, p_pick_secs => case when ok then 300 end, p_adults => s.adults, p_kids => s.kids);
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
  if h in (21, 22) then
    for a in select g.driver_id, g.day, d.online from private.guard_nights g join public.drivers d on d.id = g.driver_id
             where g.day = private.night_day(now()) and not g.reminded and d.status = 'aprobado' and g.created_at < now() - interval '1 hour' limit 15 loop
      update private.guard_nights set reminded = true where driver_id = a.driver_id and day = a.day;
      if not a.online then perform private.tell(a.driver_id, '🌙 Esta noche estás de guardia', 'Conéctate para que te lleguen los viajes. Si no puedes, quítate de la guardia en la app.', './?v=d', 'guardia'); end if;
    end loop;
  end if;
end $function$;
revoke all on function private.sched_tick() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.short_name(p_uid uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(nullif(trim(split_part(trim(p.full_name), ' ', 1) || ' ' || coalesce(nullif(left(split_part(trim(p.full_name), ' ', 2), 1), '') || '.', '')), ''), 'Usuario')
  from public.profiles p where p.id = p_uid;
$function$;
revoke all on function private.short_name(p_uid uuid) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.store_driver_free(p_business bigint, p_vehicle text, p_customer uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select d.id from public.business_drivers x join public.drivers d on d.id = x.user_id
  where x.business_id = p_business and x.removed_at is null and d.status = 'aprobado' and d.online and d.vehicle_type = p_vehicle and d.id is distinct from p_customer
    and not exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('aceptado', 'llego', 'en_viaje'))
    and not exists (select 1 from public.trips t where t.requested_driver = d.id and t.status = 'buscando' and t.requested_until > now())
  order by d.location_at desc nulls last limit 1;
$function$;
revoke all on function private.store_driver_free(p_business bigint, p_vehicle text, p_customer uuid) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.trip_big_load()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders; s public.app_settings; oid bigint;
begin
  oid := nullif(substring(coalesce(new.pkg_desc, '') from '^Pedido #(\d+)'), '')::bigint;
  if new.service = 'envio' and new.vehicle_type = 'moto' and oid is not null then
    select * into o from public.orders where id = oid;
    select * into s from public.app_settings where id = 1;
    if o.id is not null then
      new.big_load := o.items_count >= s.big_order_items or o.subtotal >= s.big_order_usd;
    end if;
  end if;
  return new;
end $function$;
revoke all on function private.trip_big_load() from public, anon, authenticated;
grant execute on function private.trip_big_load() to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.trip_horn_check()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t record;
begin
  update public.trips set requested_driver = null, requested_until = null, horn_at = null
   where status = 'buscando' and requested_driver is not null and requested_until < now() - interval '5 seconds';
  for t in select id from public.trips
           where status = 'buscando'
             and created_at <= now() - interval '50 seconds'
             and created_at > now() - interval '30 minutes'
             and (horn_at is null or horn_at <= now() - interval '50 seconds') loop
    update public.trips set horn_at = now() where id = t.id;
    perform private.call_push(jsonb_build_object('event', 'new_trip', 'trip', t.id, 'again', true));
  end loop;
  for t in select id from public.trips
           where status = 'buscando' and requested_driver is null and stuck_at is null
             and created_at <= now() - interval '3 minutes'
             and created_at > now() - interval '30 minutes' loop
    update public.trips set stuck_at = now() where id = t.id;
    perform private.call_push(jsonb_build_object('event', 'stuck', 'trip', t.id));
  end loop;
end; $function$;
revoke all on function private.trip_horn_check() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.voice_chat(p_name text)
 RETURNS bigint
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when p_name ~ '^\d{1,15}/[0-9a-f-]{36}/[0-9a-z]{6,24}\.(m4a|webm|ogg)$' then split_part(p_name, '/', 1)::bigint end $function$;
revoke all on function private.voice_chat(p_name text) from public, anon, authenticated;
grant execute on function private.voice_chat(p_name text) to authenticated;

CREATE OR REPLACE FUNCTION private.voice_room()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select count(*) < 300 and count(*) filter (where split_part(name, '/', 2) = (select auth.uid())::text) < 10 from storage.objects where bucket_id = 'friend-voices' $function$;
revoke all on function private.voice_room() from public, anon, authenticated;
grant execute on function private.voice_room() to authenticated;

CREATE OR REPLACE FUNCTION private.voices_clean()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (select 1 from public.voices_old()) then
    perform net.http_post(url := 'https://aqgoeqenrujpwfbmycex.supabase.co/functions/v1/historias-limpieza',
      body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 8000);
  end if;
end $function$;
revoke all on function private.voices_clean() from public, anon, authenticated;
CREATE OR REPLACE FUNCTION private.wipe_account(v uuid, p_check_debt boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.drivers; p public.profiles; files text[] := '{}'; debt numeric;
begin
  if v is null then raise exception 'Falta la cuenta.'; end if;
  select * into p from public.profiles where id = v;
  if p.role = 'admin' then raise exception 'La cuenta de administrador no se puede eliminar.'; end if;
  if exists (select 1 from public.trips where (passenger_id = v or driver_id = v) and status in ('buscando', 'aceptado', 'llego', 'en_viaje')) then
    raise exception 'Hay un viaje en curso con esta cuenta. Termínalo o cancélalo antes de eliminarla.'; end if;
  if exists (select 1 from public.orders where customer_id = v and status in ('nuevo', 'aceptado', 'listo', 'en_camino')) then
    raise exception 'Esta cuenta tiene un pedido en curso. Espera a que termine antes de eliminarla.'; end if;
  if exists (select 1 from public.orders o join public.businesses b on b.id = o.business_id
             where b.owner_id = v and o.status in ('nuevo', 'aceptado', 'listo', 'en_camino')) then
    raise exception 'El negocio de esta cuenta tiene pedidos en curso. Atiéndelos antes de eliminarla.'; end if;
  select * into d from public.drivers where id = v;
  if found then
    debt := private.driver_debt(v);
    if p_check_debt and debt > 0 then raise exception 'Tienes $% de comisiones pendientes. Págalas antes de eliminar tu cuenta.', to_char(debt, 'FM999990.00'); end if;
    
    files := array_remove(array[d.license_path, d.vehicle_doc_path, d.helmet_path], null);
    update public.drivers set online = false, status = 'suspendido', lat = null, lng = null, location_at = null, heading = null, speed = null,
      pm_bank = null, pm_phone = null, pm_id = null, verified_phone = null, license_path = null, vehicle_doc_path = null, helmet_path = null,
      vehicle_desc = 'Eliminado', plate = 'DEL' || left(replace(v::text, '-', ''), 8)
    where id = v;
  end if;

  delete from public.identity_docs where user_id = v;
  delete from public.push_subscriptions where user_id = v;
  update public.business_drivers set removed_at = now() where user_id = v and removed_at is null;
  delete from public.business_views where viewer = v;
  delete from public.wheel_spins where user_id = v;
  delete from public.points_ledger where user_id = v;
  delete from public.loyalty where user_id = v;
  delete from public.trip_messages where sender = v;
  delete from public.trip_track where trip_id in (select id from public.trips where passenger_id = v or driver_id = v);

  update public.trips set origin_label = null, dest_label = null, origin_note = null, dest_note = null, notes = null,
    pkg_desc = null, recipient_name = null, recipient_phone = null, cancel_reason = null,
    origin_lat = round(origin_lat::numeric, 2), origin_lng = round(origin_lng::numeric, 2),
    dest_lat = round(dest_lat::numeric, 2), dest_lng = round(dest_lng::numeric, 2)
  where passenger_id = v;
  update public.orders set customer_name = null, customer_phone = null, dest_label = null, notes = null,
    dest_lat = round(dest_lat::numeric, 2), dest_lng = round(dest_lng::numeric, 2)
  where customer_id = v;

  update public.businesses set owner_id = null, status = 'suspendido', phone = null,
    pm_bank = null, pm_phone = null, pm_id = null, zelle_id = null, zelle_name = null
  where owner_id = v;

  if p.avatar_url is not null then files := files || ('avatars:' || split_part(p.avatar_url, '/object/public/avatars/', 2)); end if;
  update public.profiles set full_name = 'Cuenta eliminada', phone = null, avatar_url = null, role = 'pasajero', staff = false where id = v;
  return jsonb_build_object('ok', true, 'files', to_jsonb(files));
end;
$function$;
revoke all on function private.wipe_account(v uuid, p_check_debt boolean) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.accept_trip(p_trip bigint)
 RETURNS trips
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_vehicle text;
  t public.trips;
begin
  select vehicle_type into v_vehicle from public.drivers
  where id = v_uid and status = 'aprobado' and online;
  if v_vehicle is null then
    raise exception 'Debes estar aprobado y conectado para aceptar viajes.';
  end if;
  begin
    update public.trips
       set driver_id = v_uid, status = 'aceptado', accepted_at = now()
     where id = p_trip and status = 'buscando' and vehicle_type = v_vehicle
       and (requested_driver is null or requested_driver = v_uid or requested_until < now())
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes un viaje activo.';
  end;
  if t.id is null then
    raise exception 'Este viaje ya no está disponible.';
  end if;
  return t;
end;
$function$;
revoke all on function public.accept_trip(p_trip bigint) from public, anon, authenticated;
grant execute on function public.accept_trip(p_trip bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.admin_find_accounts(p_q text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_q text := lower(trim(coalesce(p_q, ''))); v_t text; v_d text;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  v_t := split_part(v_q, '@', 1);   -- solo lo de antes de la @: encuentra correos parecidos
  v_d := case when v_q ~ '^[0-9 +().-]+$' then regexp_replace(regexp_replace(v_q, '\D', '', 'g'), '^(58|0)', '') else '' end;
  if length(v_t) < 3 then raise exception 'Escribe al menos 3 letras o números.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r)) from (
    select u.id, u.email, p.full_name, p.phone, p.role, u.created_at, d.status::text as driver
    from auth.users u join public.profiles p on p.id = u.id left join public.drivers d on d.id = u.id
    where u.deleted_at is null and u.email is not null and p.role <> 'admin'
      and (strpos(lower(u.email), v_t) > 0 or strpos(lower(coalesce(p.full_name, '')), v_q) > 0
        or (length(v_d) >= 4 and strpos(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), v_d) > 0))
    order by (lower(u.email) = v_q) desc, u.created_at desc limit 10) r), '[]'::jsonb);
end $function$;
revoke all on function public.admin_find_accounts(p_q text) from public, anon, authenticated;
grant execute on function public.admin_find_accounts(p_q text) to authenticated;

CREATE OR REPLACE FUNCTION public.admin_panel()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare adm boolean := private.is_admin(); hoy date := (now() at time zone 'America/Caracas')::date; r jsonb;
begin
  if not private.is_staff() then raise exception 'Solo el administrador puede ver esto.'; end if;
  select jsonb_build_object(
    'live', (select jsonb_build_object('on', count(*), 'moto', count(*) filter (where vehicle_type = 'moto'), 'carro', count(*) filter (where vehicle_type = 'carro'))
      from public.drivers where online and status = 'aprobado')
      || (select jsonb_build_object('wait', count(*) filter (where status = 'buscando'), 'busy', count(*) filter (where status <> 'buscando'))
      from public.trips where status in ('buscando', 'aceptado', 'llego', 'en_viaje')),
    'pend', jsonb_build_object(
      'drivers', (select count(*) from public.drivers where status = 'pendiente'),
      'alt', (select count(*) from public.drivers where alt_status = 'pendiente'),
      'photo', (select count(*) from public.drivers where status = 'aprobado' and vehicle_photo_url is not null and not coalesce(vehicle_photo_ok, false)),
      'biz', (select count(*) from public.businesses where status = 'pendiente'),
      'late', (select count(*) from public.orders where status in ('nuevo', 'aceptado') and items_count > 0 and not late_off
        and created_at > now() - interval '1 day' and updated_at < now() - interval '15 minutes')
    )) into r;
  if not adm then return r; end if;
  return r || jsonb_build_object(
    'pend', (r -> 'pend') || jsonb_build_object(
      'pays', (select count(*) from public.commission_payments where status = 'reportado' and kind = 'comision'),
      'bizpays', (select count(*) from public.business_payments where status = 'reportado'),
      'infl', (select count(*) from public.influencer_applications where status = 'pendiente'),
      'testi', (select count(*) from public.testimonials where status = 'pendiente')),
    -- ayer, solo hasta esta misma hora: así la comparación es justa
    'ayer', (select jsonb_build_object('n', count(*), 'total', coalesce(sum(total), 0), 'com', coalesce(sum(commission), 0)) from public.trips
      where status = 'completado' and completed_at >= (hoy - 1)::timestamp at time zone 'America/Caracas' and completed_at <= now() - interval '1 day'),
    'days', (select jsonb_agg(jsonb_build_object('d', g.d, 'n', coalesce(t.n, 0), 'total', coalesce(t.total, 0), 'com', coalesce(t.com, 0)) order by g.d)
      from (select (hoy - i)::date d from generate_series(0, 13) i) g
      left join (select (completed_at at time zone 'America/Caracas')::date d, count(*) n, sum(total) total, sum(commission) com from public.trips
        where status = 'completado' and completed_at >= (hoy - 13)::timestamp at time zone 'America/Caracas' group by 1) t on t.d = g.d),
    'debt', (select jsonb_build_object('total', coalesce(sum(b.debt), 0), 'n', count(*) filter (where b.debt > 0),
      'block', count(*) filter (where b.debt > s.debt_limit)) from public.driver_balances() b, (select debt_limit from public.app_settings where id = 1) s),
    'rate', (select bs_rate from public.app_settings where id = 1),
    'people', (select count(*) from public.profiles q where not private.acc_gone(q.id)),
    'shops', (select count(*) from public.businesses where status = 'activo' and not is_mall));
end $function$;
revoke all on function public.admin_panel() from public, anon, authenticated;
grant execute on function public.admin_panel() to authenticated;

drop function if exists public.admin_people();
CREATE OR REPLACE FUNCTION public.admin_people()
 RETURNS TABLE(id uuid, full_name text, phone text, email text, cedula text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, role text, staff boolean, driver_status text, vehicle text, plate text, business text, viajes integer, zone text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  return query
  select u.id, p.full_name, p.phone, u.email::text, i.cedula, u.created_at, u.last_sign_in_at,
         p.role, coalesce(p.staff, false), d.status, d.vehicle_type, d.plate,
         (select string_agg(b.name, ', ') from public.businesses b where b.owner_id = u.id),
         (select count(*)::int from public.trips t where t.passenger_id = u.id and t.status = 'completado'),
         p.home_zone
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.identity_docs i on i.user_id = u.id
  left join public.drivers d on d.id = u.id
  where not private.acc_gone(u.id)
  order by u.created_at desc;
end $function$;
revoke all on function public.admin_people() from public, anon, authenticated;
grant execute on function public.admin_people() to authenticated;

CREATE OR REPLACE FUNCTION public.admin_rescue()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
revoke all on function public.admin_rescue() from public, anon, authenticated;
grant execute on function public.admin_rescue() to authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_business_owner(p_business bigint, p_email text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v uuid;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  if coalesce(trim(p_email), '') = '' then
    update public.businesses set owner_id = null where id = p_business; return;
  end if;
  select id into v from auth.users where lower(email) = lower(trim(p_email));
  if v is null then raise exception 'No hay ninguna cuenta con ese correo.'; end if;
  if (select count(*) from public.businesses where owner_id = v and id <> p_business) >= 3 then
    raise exception 'Esa cuenta ya tiene 3 negocios (es el máximo).';
  end if;
  update public.businesses set owner_id = v where id = p_business;
end;
$function$;
revoke all on function public.admin_set_business_owner(p_business bigint, p_email text) from public, anon, authenticated;
grant execute on function public.admin_set_business_owner(p_business bigint, p_email text) to authenticated;

CREATE OR REPLACE FUNCTION public.admin_testimonial_set(p_id bigint, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from public.profiles q where q.id = auth.uid() and q.role = 'admin') then raise exception 'Solo el administrador.'; end if;
  if p_status not in ('aprobado','rechazado','pendiente') then raise exception 'Estado no válido.'; end if;
  update testimonials set status = p_status where id = p_id;
end $function$;
revoke all on function public.admin_testimonial_set(p_id bigint, p_status text) from public, anon, authenticated;
grant execute on function public.admin_testimonial_set(p_id bigint, p_status text) to authenticated;

CREATE OR REPLACE FUNCTION public.admin_testimonials()
 RETURNS TABLE(id bigint, kind text, author text, body text, show_name boolean, business_name text, status text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from public.profiles q where q.id = auth.uid() and q.role = 'admin') then raise exception 'Solo el administrador.'; end if;
  return query select t.id, t.kind, p.full_name, t.body, t.show_name, b.name, t.status, t.created_at
    from testimonials t join profiles p on p.id = t.author_id left join businesses b on b.id = t.business_id
    order by (t.status = 'pendiente') desc, t.created_at desc limit 100;
end $function$;
revoke all on function public.admin_testimonials() from public, anon, authenticated;
grant execute on function public.admin_testimonials() to authenticated;

CREATE OR REPLACE FUNCTION public.admin_vehicle_photo(p_driver uuid, p_ok boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_staff() then raise exception 'Solo VillaGo puede revisar fotos.'; end if;
  if p_ok then update public.drivers set vehicle_photo_ok = true where id = p_driver and vehicle_photo_url is not null;
  else update public.drivers set vehicle_photo_ok = false, vehicle_photo_url = null where id = p_driver; end if;
end;
$function$;
revoke all on function public.admin_vehicle_photo(p_driver uuid, p_ok boolean) from public, anon, authenticated;
grant execute on function public.admin_vehicle_photo(p_driver uuid, p_ok boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.avail_me()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('ask_until', case when d.online then a.ask_at + make_interval(mins => c.answer_min) end, 'missed', a.missed,
    'off', a.off_at is not null and not d.online and a.off_at > now() - interval '3 days')
  from private.driver_avail a join public.drivers d on d.id = a.driver_id cross join private.rescue_cfg c where a.driver_id = (select auth.uid()) $function$;
revoke all on function public.avail_me() from public, anon, authenticated;
grant execute on function public.avail_me() to authenticated;

CREATE OR REPLACE FUNCTION public.avail_ok()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update private.driver_avail set ok_at = now(), ask_at = null, off_at = null where driver_id = (select auth.uid()) $function$;
revoke all on function public.avail_ok() from public, anon, authenticated;
grant execute on function public.avail_ok() to authenticated;

CREATE OR REPLACE FUNCTION public.barcode_get(p_code text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('name', c.name, 'section', c.section, 'description', c.description) from public.barcodes c
  where c.code = p_code and (private.is_staff() or exists (select 1 from public.businesses b where b.owner_id = (select auth.uid()))) $function$;
revoke all on function public.barcode_get(p_code text) from public, anon, authenticated;
grant execute on function public.barcode_get(p_code text) to authenticated;

CREATE OR REPLACE FUNCTION public.barcode_learn(p_business bigint, p_items jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_n int;
begin
  if not (private.owns_business(p_business) or private.is_staff()) then raise exception 'Ese negocio no es tuyo.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 300 then raise exception 'Lista no válida.'; end if;
  insert into public.barcodes (code, name, section, description, business_id)
  select distinct on (x.code) x.code, trim(x.name), nullif(left(trim(x.section), 40), ''), nullif(left(trim(x.description), 300), ''), p_business
    from jsonb_to_recordset(p_items) as x(code text, name text, section text, description text)
   where x.code ~ '^[0-9]{8,14}$' and x.code !~ '^2[0-9]{12}$' and length(trim(x.name)) between 2 and 80
  on conflict (code) do nothing;
  get diagnostics v_n = row_count; return v_n;
end $function$;
revoke all on function public.barcode_learn(p_business bigint, p_items jsonb) from public, anon, authenticated;
grant execute on function public.barcode_learn(p_business bigint, p_items jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.biz_level(p_business bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not (private.owns_business(p_business) or private.is_staff()) then raise exception 'Ese negocio no es tuyo.'; end if;
  return private.biz_level_calc(p_business);
end $function$;
revoke all on function public.biz_level(p_business bigint) from public, anon, authenticated;
grant execute on function public.biz_level(p_business bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.biz_start_trial()
 RETURNS businesses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin raise exception 'Ya no hace falta activar nada: tus primeras ventas por la app son gratis. Cierra y abre la app para verlo.'; end $function$;
revoke all on function public.biz_start_trial() from public, anon, authenticated;
grant execute on function public.biz_start_trial() to authenticated;

CREATE OR REPLACE FUNCTION public.biz_start_trial(p_business bigint)
 RETURNS businesses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin raise exception 'Ya no hace falta activar nada: tus primeras ventas por la app son gratis. Cierra y abre la app para verlo.'; end $function$;
revoke all on function public.biz_start_trial(p_business bigint) from public, anon, authenticated;
grant execute on function public.biz_start_trial(p_business bigint) to authenticated;

drop function if exists public.cancel_order(p_order bigint);
CREATE OR REPLACE FUNCTION public.cancel_order(p_order bigint, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_trip bigint; v_why text := left(nullif(trim(p_reason), ''), 80);
begin
  update public.orders set status = 'cancelado', updated_at = now(), cancel_reason = v_why
   where id = p_order and customer_id = (select auth.uid()) and status = 'nuevo'
  returning trip_id into v_trip;
  if not found then raise exception 'Solo puedes cancelar mientras el negocio no lo haya aceptado.'; end if;
  if v_trip is not null then
    update public.trips set status = 'cancelado', cancelled_by = 'pasajero', cancelled_at = now(), cancel_reason = 'El cliente canceló el pedido'
     where id = v_trip and status in ('buscando', 'aceptado', 'llego');
  end if;
end $function$;
revoke all on function public.cancel_order(p_order bigint, p_reason text) from public, anon, authenticated;
grant execute on function public.cancel_order(p_order bigint, p_reason text) to authenticated;

CREATE OR REPLACE FUNCTION public.driver_alt_vehicle_remove()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update public.drivers set alt_vehicle_type = null, alt_vehicle_desc = null, alt_plate = null, alt_vehicle_doc_path = null, alt_helmet_path = null,
    alt_helmet_ok = false, alt_status = null, alt_at = null , alt_vehicle_photo_url = null, alt_vehicle_photo_ok = false where id = auth.uid();
end $function$;
revoke all on function public.driver_alt_vehicle_remove() from public, anon, authenticated;
grant execute on function public.driver_alt_vehicle_remove() to authenticated;

CREATE OR REPLACE FUNCTION public.driver_alt_vehicle_submit(p_type text, p_desc text, p_plate text, p_doc_path text, p_helmet_path text DEFAULT NULL::text, p_helmet_ok boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
declare d public.drivers; v_uid uuid := auth.uid();
begin
  select * into d from public.drivers where id = v_uid;
  if not found then raise exception 'Primero regístrate como conductor.'; end if;
  if d.status <> 'aprobado' then raise exception 'Tu registro principal todavía no está aprobado.'; end if;
  if p_type not in ('moto','carro') then raise exception 'Tipo de vehículo no válido.'; end if;
  if p_type = d.vehicle_type then raise exception 'Ya tienes registrado un vehículo de ese tipo.'; end if;
  if char_length(btrim(coalesce(p_desc,''))) < 3 then raise exception 'Escribe la marca, el modelo y el color.'; end if;
  if char_length(btrim(coalesce(p_plate,''))) < 4 then raise exception 'Escribe la placa.'; end if;
  if p_doc_path is null or split_part(p_doc_path, '/', 1) <> v_uid::text or not private.doc_exists(p_doc_path) then raise exception 'Sube los papeles del vehículo.'; end if;
  if p_type = 'moto' and (not coalesce(p_helmet_ok, false) or p_helmet_path is null or split_part(p_helmet_path, '/', 1) <> v_uid::text or not private.doc_exists(p_helmet_path)) then
    raise exception 'Para la moto sube la foto del casco y confirma que tienes casco para el pasajero.'; end if;
  update public.drivers set alt_vehicle_type = p_type, alt_vehicle_desc = btrim(p_desc), alt_plate = upper(btrim(p_plate)),
    alt_vehicle_doc_path = p_doc_path, alt_helmet_path = case when p_type = 'moto' then p_helmet_path end, alt_helmet_ok = p_type = 'moto' and coalesce(p_helmet_ok, false),
    alt_status = 'pendiente', alt_at = now() , alt_vehicle_photo_url = null, alt_vehicle_photo_ok = false
  where id = v_uid;
end $function$;
revoke all on function public.driver_alt_vehicle_submit(p_type text, p_desc text, p_plate text, p_doc_path text, p_helmet_path text, p_helmet_ok boolean) from public, anon, authenticated;
grant execute on function public.driver_alt_vehicle_submit(p_type text, p_desc text, p_plate text, p_doc_path text, p_helmet_path text, p_helmet_ok boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.driver_balances()
 RETURNS TABLE(driver_id uuid, earned numeric, paid numeric, pending numeric, debt numeric, credit numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select d.id, x.earned, x.paid,
    coalesce((select sum(amount) from public.commission_payments p where p.driver_id = d.id and p.status = 'reportado' and p.kind = 'comision'), 0),
    greatest(0, x.earned - x.paid),
    greatest(0, x.paid - x.earned)
  from public.drivers d
  cross join lateral (select
    coalesce((select sum(commission) from public.trips t where t.driver_id = d.id and t.status = 'completado'), 0) as earned,
    coalesce((select sum(amount) from public.commission_payments p where p.driver_id = d.id and p.status = 'confirmado' and p.kind = 'comision'), 0) as paid) x
  where d.id = (select auth.uid()) or (private.is_admin() and not private.acc_gone(d.id));
$function$;
revoke all on function public.driver_balances() from public, anon, authenticated;
grant execute on function public.driver_balances() to authenticated;

CREATE OR REPLACE FUNCTION public.driver_switch_vehicle()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d public.drivers;
begin
  select * into d from public.drivers where id = auth.uid() for update;
  if not found then raise exception 'No eres conductor.'; end if;
  if d.alt_status is distinct from 'aprobado' then raise exception 'Tu otro vehículo todavía no está aprobado.'; end if;
  if d.online then raise exception 'Desconéctate primero para cambiar de vehículo.'; end if;
  if exists (select 1 from public.trips where driver_id = d.id and status in ('aceptado','llego','en_viaje')) then raise exception 'Termina tu viaje antes de cambiar de vehículo.'; end if;
  update public.drivers set
    vehicle_type = d.alt_vehicle_type, vehicle_desc = d.alt_vehicle_desc, plate = d.alt_plate, vehicle_doc_path = d.alt_vehicle_doc_path,
    helmet_path = d.alt_helmet_path, helmet_ok = d.alt_helmet_ok,
    alt_vehicle_type = d.vehicle_type, alt_vehicle_desc = d.vehicle_desc, alt_plate = d.plate, alt_vehicle_doc_path = d.vehicle_doc_path,
    alt_helmet_path = d.helmet_path, alt_helmet_ok = d.helmet_ok ,
    vehicle_photo_url = d.alt_vehicle_photo_url, vehicle_photo_ok = d.alt_vehicle_photo_ok, alt_vehicle_photo_url = d.vehicle_photo_url, alt_vehicle_photo_ok = d.vehicle_photo_ok
  where id = d.id;
  return d.alt_vehicle_type;
end $function$;
revoke all on function public.driver_switch_vehicle() from public, anon, authenticated;
grant execute on function public.driver_switch_vehicle() to authenticated;

drop function if exists public.friend_add(p_user uuid, p_code text);
CREATE OR REPLACE FUNCTION public.friend_add(p_user uuid DEFAULT NULL::uuid, p_code text DEFAULT NULL::text, p_phone text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid()); v_to uuid; f public.friends; v_me text;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if p_phone is not null then
    if not exists (select 1 from private.friend_lookups where user_id = v_uid and at > now() - interval '1 day') then raise exception 'Busca el número otra vez.'; end if;
    v_to := private.find_phone(p_phone);
  elsif p_code is not null then select user_id into v_to from public.friend_codes where code = lower(p_code);
  elsif exists (select 1 from public.trips t where t.status in ('aceptado', 'llego', 'en_viaje', 'completado') and ((t.passenger_id = v_uid and t.driver_id = p_user) or (t.driver_id = v_uid and t.passenger_id = p_user)))
    or exists (select 1 from public.friends x where x.a = least(v_uid, p_user) and x.b = greatest(v_uid, p_user) and x.status = 'pendiente' and x.asked_by = p_user)
    or (coalesce((select by_friends from public.friend_codes where user_id = p_user), true) and exists (select 1 from private.friends_of(v_uid) m where private.are_friends(m, p_user)))
    or exists (select 1 from public.friend_group_members g join public.friend_group_members h on h.group_id = g.group_id where g.user_id = v_uid and h.user_id = p_user and g.left_at is null and h.left_at is null) then v_to := p_user; end if;
  if v_to is null then raise exception 'No encontramos a esa persona. Pídele su enlace de amigo.'; end if;
  if v_to = v_uid then raise exception 'Ese es tu propio enlace. Mándaselo a tus amigos.'; end if;
  select coalesce(split_part(nullif(trim(full_name), ''), ' ', 1), 'Alguien') into v_me from public.profiles where id = v_uid;
  select * into f from public.friends where a = least(v_uid, v_to) and b = greatest(v_uid, v_to) for update;
  if f.id is not null then
    if f.status = 'amigos' then return 'amigos'; end if;
    if f.status = 'bloqueado' then
      if f.blocked_by = v_uid then raise exception 'Tienes a esta persona bloqueada. Desbloquéala primero.'; end if;
      return 'enviada';
    end if;
    if f.asked_by = v_uid then return 'enviada'; end if;
    update public.friends set status = 'amigos', last_at = now(), a_read = now(), b_read = now() where id = f.id;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', v_to, 'title', '🤝 ' || v_me || ' ya es tu amigo en VillaGo', 'body', 'Ahora pueden escribirse y pedirse viajes directo.', 'tag', 'amigo-' || f.id, 'url', './?v=am'));
    return 'amigos';
  end if;
  if (select count(*) from public.friends where asked_by = v_uid and created_at > now() - interval '1 day') >= 20 then raise exception 'Ya enviaste muchas solicitudes hoy. Sigue mañana.'; end if;
  insert into public.friends (a, b, asked_by) values (least(v_uid, v_to), greatest(v_uid, v_to), v_uid) on conflict (a, b) do nothing returning * into f;
  if f.id is not null then
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', v_to, 'title', '👋 ' || v_me || ' te quiere agregar', 'body', 'Acepta para escribirse y pedirse viajes directo por VillaGo.', 'tag', 'amigo-' || f.id, 'url', './?v=am'));
  end if;
  return 'enviada';
end $function$;
revoke all on function public.friend_add(p_user uuid, p_code text, p_phone text) from public, anon, authenticated;
grant execute on function public.friend_add(p_user uuid, p_code text, p_phone text) to authenticated;

CREATE OR REPLACE FUNCTION public.friend_find(p_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid()); v_to uuid; f public.friends;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) not between 10 and 13 then raise exception 'Escribe el número completo. Ejemplo: 0412 123 4567.'; end if;
  if (select count(*) from private.friend_lookups where user_id = v_uid and at > now() - interval '1 day') >= 10 then raise exception 'Ya buscaste 10 números hoy. Sigue mañana o usa tu código.'; end if;
  insert into private.friend_lookups (user_id) values (v_uid);
  v_to := private.find_phone(p_phone);
  if v_to is null then return null; end if;
  if v_to = v_uid then return jsonb_build_object('me', true); end if;
  select * into f from public.friends where a = least(v_uid, v_to) and b = greatest(v_uid, v_to);
  if f.status = 'bloqueado' then return null; end if;
  return (select jsonb_build_object('name', private.friend_name(p.full_name), 'avatar_url', p.avatar_url, 'driver', exists (select 1 from public.drivers d where d.id = p.id and d.status = 'aprobado'),
    'st', case when f.status = 'amigos' then 'amigos' when f.status = 'pendiente' and f.asked_by <> v_uid then 'in' when f.id is not null then 'out' end) from public.profiles p where p.id = v_to);
end $function$;
revoke all on function public.friend_find(p_phone text) from public, anon, authenticated;
grant execute on function public.friend_find(p_phone text) to authenticated;

CREATE OR REPLACE FUNCTION public.friend_prefs(p_phone boolean, p_friends boolean)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.friend_codes (user_id, by_phone, by_friends) select (select auth.uid()), p_phone, p_friends where (select auth.uid()) is not null
  on conflict (user_id) do update set by_phone = excluded.by_phone, by_friends = excluded.by_friends $function$;
revoke all on function public.friend_prefs(p_phone boolean, p_friends boolean) from public, anon, authenticated;
grant execute on function public.friend_prefs(p_phone boolean, p_friends boolean) to authenticated;

drop function if exists public.friend_send(p_id bigint, p_body text);
CREATE OR REPLACE FUNCTION public.friend_send(p_id bigint, p_body text DEFAULT ''::text, p_kind text DEFAULT 'texto'::text, p_media text DEFAULT NULL::text, p_secs integer DEFAULT NULL::integer, p_data jsonb DEFAULT NULL::jsonb)
 RETURNS friend_messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid()); f public.friends; m public.friend_messages; v_body text := left(trim(coalesce(p_body, '')), 300); v_me text; v_seen timestamptz; v_data jsonb;
begin
  select * into f from public.friends where id = p_id and status = 'amigos' and v_uid in (a, b);
  if f.id is null then raise exception 'Ya no pueden escribirse por aquí.' using errcode = '42501'; end if;
  if p_kind = 'texto' then p_media := null; p_secs := null;
  elsif p_kind = 'sticker' then
    if coalesce(p_media, '') !~ '^[a-z]{2,16}$' then raise exception 'Ese sticker no existe.'; end if;
    v_body := 'Te mandó un sticker'; p_secs := null;
  elsif p_kind = 'voz' then
    if private.voice_chat(p_media) is distinct from f.id or split_part(p_media, '/', 2) <> v_uid::text or p_secs is null or p_secs not between 1 and 60
      or not exists (select 1 from storage.objects o where o.bucket_id = 'friend-voices' and o.name = p_media) then raise exception 'No se pudo enviar la nota de voz. Grábala otra vez.'; end if;
    if (select count(*) from public.friend_messages where sender = v_uid and kind = 'voz' and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'Mandaste muchas notas de voz seguidas. Espera un rato.'; end if;
    v_body := '🎤 Nota de voz (' || p_secs / 60 || ':' || lpad((p_secs % 60)::text, 2, '0') || ')';
  elsif p_kind in ('producto', 'tienda', 'lugar', 'viaje') then
    select x.body, x.data into v_body, v_data from private.friend_attach(v_uid, p_kind, p_data) x; p_media := null; p_secs := null;
  else raise exception 'Mensaje no válido.'; end if;
  if v_body = '' then raise exception 'Escribe un mensaje.'; end if;
  if (select count(*) from public.friend_messages where friend_id = f.id and sender = v_uid and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Escribiste muchos mensajes seguidos. Espera un rato o pide el viaje por la app.'; end if;
  insert into public.friend_messages (friend_id, sender, body, kind, media, secs, data) values (f.id, v_uid, v_body, p_kind, p_media, p_secs, v_data) returning * into m;
  update public.friends set last_at = now(), a_read = case when a = v_uid then now() else a_read end, b_read = case when b = v_uid then now() else b_read end where id = f.id;
  v_seen := case when f.a = v_uid then f.b_read else f.a_read end;
  if v_seen < now() - interval '20 seconds' then
    select coalesce(split_part(nullif(trim(full_name), ''), ' ', 1), 'Tu amigo') into v_me from public.profiles where id = v_uid;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', case when f.a = v_uid then f.b else f.a end, 'title', '💬 ' || v_me, 'body', left(v_body, 120), 'tag', 'amigo-' || f.id, 'url', './?v=am'));
  end if;
  return m;
end $function$;
revoke all on function public.friend_send(p_id bigint, p_body text, p_kind text, p_media text, p_secs integer, p_data jsonb) from public, anon, authenticated;
grant execute on function public.friend_send(p_id bigint, p_body text, p_kind text, p_media text, p_secs integer, p_data jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.friend_trip(p_msg bigint, p_group boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t bigint; v_by uuid; t public.trips; d public.drivers; v_left numeric;
begin
  if p_group then select (m.data ->> 'trip')::bigint, m.sender into v_t, v_by from public.friend_group_messages m where m.id = p_msg and m.kind = 'viaje' and private.in_group(m.group_id, m.created_at);
  else select (m.data ->> 'trip')::bigint, m.sender into v_t, v_by from public.friend_messages m where m.id = p_msg and m.kind = 'viaje' and private.in_friend_chat(m.friend_id); end if;
  select * into t from public.trips where id = v_t and passenger_id = v_by;
  if t.id is null then return null; end if;
  if t.status not in ('aceptado', 'llego', 'en_viaje') then return jsonb_build_object('st', case when t.status = 'completado' then 'fin' else 'no' end); end if;
  select * into d from public.drivers where id = t.driver_id;
  if t.status = 'en_viaje' and d.lat is not null and d.location_at > now() - interval '3 minutes' then v_left := private.distance_km(d.lat, d.lng, t.dest_lat, t.dest_lng); end if;
  return jsonb_build_object('st', t.status, 'left', v_left, 'km', t.distance_km);
end $function$;
revoke all on function public.friend_trip(p_msg bigint, p_group boolean) from public, anon, authenticated;
grant execute on function public.friend_trip(p_msg bigint, p_group boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.friends_badge()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (select coalesce(sum(case when f.status = 'pendiente' then (f.asked_by <> (select auth.uid()))::int
    else (exists (select 1 from public.friend_messages m where m.friend_id = f.id and m.sender <> (select auth.uid()) and m.created_at > case when f.a = (select auth.uid()) then f.a_read else f.b_read end))::int end), 0)::int
  from public.friends f where (select auth.uid()) in (f.a, f.b) and f.status in ('pendiente', 'amigos'))
  + (select count(*)::int from public.friend_group_members x where x.user_id = (select auth.uid()) and x.left_at is null and not x.muted
      and exists (select 1 from public.friend_group_messages m where m.group_id = x.group_id and m.sender <> x.user_id and m.created_at > x.read_at)) $function$;
revoke all on function public.friends_badge() from public, anon, authenticated;
grant execute on function public.friends_badge() to authenticated;

CREATE OR REPLACE FUNCTION public.friends_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid()); j jsonb := private.friends_home_v1();
begin
  return j || jsonb_build_object(
    'prefs', (select jsonb_build_object('phone', by_phone, 'friends', by_friends) from public.friend_codes where user_id = v_uid),
    'mut', (select coalesce(jsonb_agg(jsonb_build_object('uid', p.id, 'name', private.friend_name(p.full_name), 'avatar_url', p.avatar_url, 'n', x.n) order by x.n desc), '[]') from (
        select o, count(*) n from private.friends_of(v_uid) m cross join lateral private.friends_of(m) o
        where o <> v_uid and not exists (select 1 from public.friends f where f.a = least(v_uid, o) and f.b = greatest(v_uid, o))
          and coalesce((select by_friends from public.friend_codes where user_id = o), true) group by o order by 2 desc, 1 limit 10) x join public.profiles p on p.id = x.o),
    'groups', (select coalesce(jsonb_agg(x.j order by x.last_at desc), '[]') from (
        select g.last_at, jsonb_build_object('id', g.id, 'name', g.name, 'mine', g.owner = v_uid, 'muted', me.muted,
          'members', (select jsonb_agg(jsonb_build_object('uid', p.id, 'name', private.friend_name(p.full_name), 'avatar_url', p.avatar_url) order by m.joined_at, p.id) from public.friend_group_members m join public.profiles p on p.id = m.user_id where m.group_id = g.id and m.left_at is null),
          'last', (select jsonb_build_object('body', m.body, 'at', m.created_at, 'mine', m.sender = v_uid, 'by', m.sender) from public.friend_group_messages m where m.group_id = g.id and m.created_at >= me.joined_at order by m.id desc limit 1),
          'unread', (select count(*) from (select 1 from public.friend_group_messages m where m.group_id = g.id and m.sender <> v_uid and m.created_at > me.read_at limit 99) z)) j
        from public.friend_group_members me join public.friend_groups g on g.id = me.group_id where me.user_id = v_uid and me.left_at is null order by g.last_at desc limit 50) x));
end $function$;
revoke all on function public.friends_home() from public, anon, authenticated;
grant execute on function public.friends_home() to authenticated;

CREATE OR REPLACE FUNCTION public.group_act(p_id bigint, p_action text, p_users uuid[] DEFAULT NULL::uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid()); g public.friend_groups;
begin
  select * into g from public.friend_groups where id = p_id and exists (select 1 from public.friend_group_members where group_id = p_id and user_id = v_uid and left_at is null) for update;
  if g.id is null then raise exception 'Ya no estás en ese grupo.'; end if;
  if p_action in ('silenciar', 'activar') then update public.friend_group_members set muted = p_action = 'silenciar' where group_id = p_id and user_id = v_uid;
  elsif p_action = 'agregar' then
    if g.owner is distinct from v_uid then raise exception 'Solo quien creó el grupo puede agregar gente.'; end if;
    perform private.group_put(v_uid, p_id, coalesce(p_users, '{}'));
  elsif p_action = 'sacar' then
    if g.owner is distinct from v_uid or v_uid = any(p_users) then raise exception 'Solo quien creó el grupo puede sacar gente.'; end if;
    update public.friend_group_members set left_at = now() where group_id = p_id and user_id = any(p_users) and left_at is null;
  elsif p_action in ('salir', 'reportar') then
    if p_action = 'reportar' then
      insert into public.friend_reports (by_user, against, messages) select v_uid, nullif(g.owner, v_uid), coalesce(jsonb_agg(jsonb_build_object('group', g.name, 'mine', x.sender = v_uid, 'from', x.sender, 'body', x.body, 'at', x.created_at) order by x.id), '[]')
        from (select * from public.friend_group_messages where group_id = p_id order by id desc limit 40) x;
      perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', p.id, 'title', '🚩 Reporte de un grupo', 'body', coalesce((select full_name from public.profiles where id = v_uid), 'Un usuario') || ' reportó el grupo ' || g.name || '.', 'tag', 'amigo-rep', 'url', './?v=a')) from public.profiles p where p.role = 'admin';
    end if;
    insert into public.friend_group_messages (group_id, sender, body, kind) values (p_id, v_uid, 'salió del grupo', 'aviso');
    update public.friend_group_members set left_at = now() where group_id = p_id and user_id = v_uid;
    if g.owner = v_uid then update public.friend_groups set owner = (select user_id from public.friend_group_members where group_id = p_id and left_at is null order by joined_at, user_id limit 1) where id = p_id; end if;
    if not exists (select 1 from public.friend_group_members where group_id = p_id and left_at is null) then delete from public.friend_groups where id = p_id; end if;
  else raise exception 'Acción no válida.'; end if;
end $function$;
revoke all on function public.group_act(p_id bigint, p_action text, p_users uuid[]) from public, anon, authenticated;
grant execute on function public.group_act(p_id bigint, p_action text, p_users uuid[]) to authenticated;

CREATE OR REPLACE FUNCTION public.group_make(p_name text, p_users uuid[])
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid()); v_id bigint; v_name text := left(trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 30);
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if v_name = '' then raise exception 'Ponle nombre al grupo.'; end if;
  if coalesce(array_length(p_users, 1), 0) not between 2 and 19 then raise exception 'Escoge entre 2 y 19 amigos.'; end if;
  if (select count(*) from public.friend_groups where owner = v_uid and created_at > now() - interval '1 day') >= 3 then raise exception 'Ya creaste 3 grupos hoy. Sigue mañana.'; end if;
  insert into public.friend_groups (name, owner) values (v_name, v_uid) returning id into v_id;
  insert into public.friend_group_members (group_id, user_id) values (v_id, v_uid);
  insert into public.friend_group_messages (group_id, sender, body, kind) values (v_id, v_uid, 'creó el grupo', 'aviso');
  perform private.group_put(v_uid, v_id, p_users);
  return v_id;
end $function$;
revoke all on function public.group_make(p_name text, p_users uuid[]) from public, anon, authenticated;
grant execute on function public.group_make(p_name text, p_users uuid[]) to authenticated;

CREATE OR REPLACE FUNCTION public.group_read(p_id bigint)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.friend_group_members set read_at = now() where group_id = p_id and user_id = (select auth.uid()) and left_at is null $function$;
revoke all on function public.group_read(p_id bigint) from public, anon, authenticated;
grant execute on function public.group_read(p_id bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.group_send(p_id bigint, p_body text DEFAULT ''::text, p_kind text DEFAULT 'texto'::text, p_media text DEFAULT NULL::text, p_data jsonb DEFAULT NULL::jsonb)
 RETURNS friend_group_messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid()); g public.friend_groups; m public.friend_group_messages; v_body text := left(trim(coalesce(p_body, '')), 300); v_data jsonb; v_me text; r record;
begin
  select * into g from public.friend_groups where id = p_id and exists (select 1 from public.friend_group_members where group_id = p_id and user_id = v_uid and left_at is null);
  if g.id is null then raise exception 'Ya no estás en ese grupo.' using errcode = '42501'; end if;
  if p_kind = 'texto' then p_media := null;
  elsif p_kind = 'sticker' then
    if coalesce(p_media, '') !~ '^[a-z]{2,16}$' then raise exception 'Ese sticker no existe.'; end if; v_body := 'Mandó un sticker';
  elsif p_kind in ('producto', 'tienda', 'lugar', 'viaje') then select x.body, x.data into v_body, v_data from private.friend_attach(v_uid, p_kind, p_data) x; p_media := null;
  else raise exception 'Mensaje no válido.'; end if;
  if v_body = '' then raise exception 'Escribe un mensaje.'; end if;
  if (select count(*) from public.friend_group_messages where group_id = p_id and sender = v_uid and created_at > now() - interval '1 hour') >= 60 then raise exception 'Escribiste muchos mensajes seguidos. Espera un rato.'; end if;
  insert into public.friend_group_messages (group_id, sender, body, kind, media, data) values (p_id, v_uid, v_body, p_kind, p_media, v_data) returning * into m;
  update public.friend_groups set last_at = now() where id = p_id;
  update public.friend_group_members set read_at = now() where group_id = p_id and user_id = v_uid;
  select coalesce(split_part(nullif(trim(full_name), ''), ' ', 1), 'Alguien') into v_me from public.profiles where id = v_uid;
  -- Un solo aviso por persona hasta que entre a leer (o cada 30 minutos)
  for r in update public.friend_group_members x set pinged_at = now() where x.group_id = p_id and x.user_id <> v_uid and x.left_at is null and not x.muted and x.read_at < now() - interval '20 seconds'
      and (x.pinged_at is null or x.pinged_at < x.read_at or x.pinged_at < now() - interval '30 minutes') returning x.user_id loop
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', r.user_id, 'title', '👥 ' || g.name, 'body', left(v_me || ': ' || v_body, 120), 'tag', 'amigo-0' || p_id, 'url', './?v=am'));
  end loop;
  return m;
end $function$;
revoke all on function public.group_send(p_id bigint, p_body text, p_kind text, p_media text, p_data jsonb) from public, anon, authenticated;
grant execute on function public.group_send(p_id bigint, p_body text, p_kind text, p_media text, p_data jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.guard_me()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      where s.status in ('pendiente', 'tomado') and s.passenger_id <> u and (s.driver_id = u or (s.driver_id is null and s.vehicle_type = d.vehicle_type and s.zone = coalesce(d.zone, 'mq')))), '[]'::jsonb));
end $function$;
revoke all on function public.guard_me() from public, anon, authenticated;
grant execute on function public.guard_me() to authenticated;

CREATE OR REPLACE FUNCTION public.guest_vitrina()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with b as (
    select b.*, private.biz_full(b) as fullb from public.businesses b
    where b.status = 'activo' and not coalesce(b.is_mall, false) and coalesce(b.items_n, 1) <> 0
  ), p as (
    select p.*, row_number() over (partition by p.business_id order by p.sort, p.created_at desc) as n
    from public.products p join b on b.id = p.business_id
    where p.available and b.fullb
      and (p.name || ' ' || coalesce(p.section, '')) !~* '(cervez|licor|\mron\M|whisk|vodka|tequila|aguardiente|\mvinos?\M|cocuy|ginebra|cigarr|\mvape)'
  )
  select jsonb_build_object(
    'biz', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'category', category,
        'description', left(regexp_replace(coalesce(description, ''), '\+?\d[\d .-]{7,}\d', '', 'g'), 240),
        'logo_url', logo_url, 'cover_url', cover_url, 'hours', hours, 'closed_now', closed_now, 'delivery', delivery and lat is not null,
        'full', fullb, 'feat', coalesce(featured_until >= current_date, false), 'level', level) order by name) from b), '[]'::jsonb),
    'prod', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'b', business_id, 'name', name, 'section', section,
        'description', left(regexp_replace(coalesce(description, ''), '\+?\d[\d .-]{7,}\d', '', 'g'), 300),
        'price', price, 'old_price', old_price, 'photo_url', photo_url, 'at', created_at::date) order by business_id, sort, created_at desc) from p where n <= 60), '[]'::jsonb),
    'rate', (select bs_rate from public.app_settings where id = 1),
    'tar', jsonb_build_object(
      'fares', (select jsonb_agg(to_jsonb(f) - 'updated_at') from public.fares f),
      'set', (select jsonb_build_object('night_pct', night_pct, 'night_from', night_from, 'night_to', night_to, 'moto_zones', moto_zones) from public.app_settings where id = 1)),
    'fares', (select jsonb_object_agg(vehicle_type, coalesce(short_price, minimum)) from public.fares))
$function$;
revoke all on function public.guest_vitrina() from public, anon, authenticated;
grant execute on function public.guest_vitrina() to anon, authenticated;

CREATE OR REPLACE FUNCTION public.nearby_drivers(p_vehicle text, p_lat double precision, p_lng double precision)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with c as (
    select d.id, p.full_name, p.avatar_url, d.vehicle_desc, d.plate, d.rating, d.rating_count, d.trips_done,
      case when d.vehicle_photo_ok then d.vehicle_photo_url end as photo,
      6371 * 2 * asin(sqrt(power(sin(radians(d.lat - p_lat) / 2), 2)
        + cos(radians(p_lat)) * cos(radians(d.lat)) * power(sin(radians(d.lng - p_lng) / 2), 2))) as km
    from public.drivers d join public.profiles p on p.id = d.id
    where (select auth.uid()) is not null and p_vehicle in ('moto', 'carro')
      and p_lat between -90 and 90 and p_lng between -180 and 180
      and d.status = 'aprobado' and d.online and d.vehicle_type = p_vehicle
      and d.lat is not null and d.location_at > now() - interval '10 minutes'
      and d.id <> (select auth.uid())
      and not exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('aceptado', 'llego', 'en_viaje'))
  ), top as (select * from c where km <= 6 order by km limit 5)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', private.mask_name(full_name), 'avatar_url', avatar_url,
      'vehicle_desc', vehicle_desc, 'plate', private.mask_plate(plate), 'rating', rating, 'rating_count', rating_count,
      'trips', trips_done, 'photo', photo,
      'min', greatest(1, ceil(km / case when p_vehicle = 'moto' then 25 else 22 end * 60 + 1))::int) order by km), '[]'::jsonb)
  from top;
$function$;
revoke all on function public.nearby_drivers(p_vehicle text, p_lat double precision, p_lng double precision) from public, anon, authenticated;
grant execute on function public.nearby_drivers(p_vehicle text, p_lat double precision, p_lng double precision) to authenticated;

CREATE OR REPLACE FUNCTION public.open_pax()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_object_agg(x.id, jsonb_build_object('n', x.n, 'a', x.avatar_url, 't', x.t)), '{}'::jsonb) from (
    select t.id, split_part(btrim(coalesce(p.full_name, '')), ' ', 1) || coalesce(' ' || nullif(upper(left(split_part(btrim(coalesce(p.full_name, '')), ' ', 2), 1)), '') || '.', '') n, p.avatar_url,
      (select count(*) from public.trips h where h.passenger_id = t.passenger_id and h.status = 'completado') t
    from public.trips t join public.drivers d on d.id = (select auth.uid()) and d.status = 'aprobado' and d.vehicle_type = t.vehicle_type
      join public.profiles p on p.id = t.passenger_id
    where t.status = 'buscando' and t.passenger_id <> d.id and (t.requested_driver is null or t.requested_driver = d.id or t.requested_until < now())
    order by t.created_at limit 20) x $function$;
revoke all on function public.open_pax() from public, anon, authenticated;
grant execute on function public.open_pax() to authenticated;

CREATE OR REPLACE FUNCTION public.order_driver(p_order bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('trip', t.id, 'status', t.status, 'total', t.total, 'name', pr.full_name, 'phone', pr.phone,
    'avatar', pr.avatar_url, 'plate', d.plate, 'vehicle', d.vehicle_type, 'desc', d.vehicle_desc,
    'photo', case when d.vehicle_photo_ok then d.vehicle_photo_url end, 'rating', d.rating, 'mins', extract(epoch from (now() - t.created_at))::int / 60)
  from public.orders o join public.trips t on t.id = o.trip_id
  left join public.drivers d on d.id = t.driver_id left join public.profiles pr on pr.id = t.driver_id
  where o.id = p_order and (o.customer_id = (select auth.uid()) or private.owns_business(o.business_id) or private.is_admin());
$function$;
revoke all on function public.order_driver(p_order bigint) from public, anon, authenticated;
grant execute on function public.order_driver(p_order bigint) to authenticated;

drop function if exists public.order_find_driver(p_order bigint);
CREATE OR REPLACE FUNCTION public.order_find_driver(p_order bigint, p_driver uuid DEFAULT NULL::uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.customer_id <> (select auth.uid()) then raise exception 'Pedido no encontrado.'; end if;
  if o.fulfillment <> 'delivery' or o.status not in ('nuevo', 'aceptado', 'listo') then raise exception 'Este pedido no necesita conductor.'; end if;
  if o.trip_id is not null and exists (select 1 from public.trips where id = o.trip_id and status not in ('completado', 'cancelado')) then
    raise exception 'Ya estamos buscando tu conductor.';
  end if;
  return private.dispatch_order(o.id, p_driver);
end;
$function$;
revoke all on function public.order_find_driver(p_order bigint, p_driver uuid) from public, anon, authenticated;
grant execute on function public.order_find_driver(p_order bigint, p_driver uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.order_late_hide(p_order bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_staff() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  update public.orders set late_off = true where id = p_order;
end $function$;
revoke all on function public.order_late_hide(p_order bigint) from public, anon, authenticated;
grant execute on function public.order_late_hide(p_order bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.order_trip_state(p_order bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('status', t.status, 'requested', t.requested_driver is not null and t.requested_until > now(),
    'secs', greatest(0, extract(epoch from (t.requested_until - now()))::int))
  from public.orders o join public.trips t on t.id = o.trip_id
  where o.id = p_order and (private.owns_business(o.business_id) or private.is_admin());
$function$;
revoke all on function public.order_trip_state(p_order bigint) from public, anon, authenticated;
grant execute on function public.order_trip_state(p_order bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.orders_health()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_staff() then raise exception 'Solo el administrador puede ver esto.'; end if;
  return jsonb_build_object(
    'nopush', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'phone', b.phone) order by b.name) from public.businesses b
      where b.status = 'activo' and not b.is_mall and b.owner_id is not null and private.biz_full(b)
        and not exists (select 1 from public.push_subscriptions s where s.user_id = b.owner_id)), '[]'::jsonb),
    'full', (select count(*) from public.businesses b where b.status = 'activo' and not b.is_mall and b.owner_id is not null and private.biz_full(b)),
    'n', (select count(*) from public.orders where created_at > now() - interval '30 days' and items_count > 0),
    'ok', (select count(*) from public.orders where created_at > now() - interval '30 days' and status = 'entregado'),
    'dodge', coalesce((select jsonb_agg(x order by x.lost desc) from (
      select b.name, b.phone, count(*) filter (where o.status in ('cancelado', 'rechazado')) lost, count(*) filter (where o.status = 'entregado') ok
      from public.orders o join public.businesses b on b.id = o.business_id where o.created_at > now() - interval '30 days' and o.items_count > 0
      group by b.id having count(*) filter (where o.status in ('cancelado', 'rechazado')) >= 2) x), '[]'::jsonb),
    'lost', coalesce((select jsonb_agg(x order by x.at desc) from (
      select o.id, b.name, o.status, o.created_at at, round(extract(epoch from o.updated_at - o.created_at) / 60) mins,
        coalesce(o.cancel_reason, o.reject_reason) why, o.trip_id is not null and exists (select 1 from public.trips t where t.id = o.trip_id and t.driver_id is not null) drv
      from public.orders o join public.businesses b on b.id = o.business_id
      where o.created_at > now() - interval '30 days' and o.status in ('cancelado', 'rechazado') order by o.created_at desc limit 10) x), '[]'::jsonb));
end $function$;
revoke all on function public.orders_health() from public, anon, authenticated;
grant execute on function public.orders_health() to authenticated;

CREATE OR REPLACE FUNCTION public.place_order(p_business bigint, p_items jsonb, p_fulfillment text, p_vehicle text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_phone text, p_pay text, p_delivery_pay text, p_notes text, p_code text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  b public.businesses;
  v_order bigint;
  v_sub numeric := 0;
  v_n int := 0;
  it jsonb;
  pr public.products;
  v_qty int;
  v_mix jsonb;
  v_code text := nullif(upper(trim(coalesce(p_code, ''))), '');
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into b from public.businesses where id = p_business;
  if b.id is null or not private.biz_full(b) then raise exception 'Este negocio no está recibiendo pedidos por la app.'; end if;
  if b.owner_id = v_uid then raise exception 'No puedes pedirle a tu propio negocio.'; end if;
  if b.closed_now then raise exception 'El negocio está cerrado en este momento.'; end if;
  if p_fulfillment = 'delivery' then
    if not b.delivery or b.lat is null then raise exception 'Este negocio no tiene delivery.'; end if;
    if private.biz_open(b) is false then raise exception 'El negocio está cerrado a esta hora. Pide con delivery cuando abra.'; end if;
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
    v_mix := null;
    if pr.opts is not null then
      if p_fulfillment = 'delivery' and it -> 'sel' ->> 'b' = 'cone' then raise exception 'El helado en barquilla no se puede enviar por delivery. Cámbialo a vaso o retíralo en la tienda.'; end if;
      v_mix := private.mix_item(pr.opts, it -> 'sel'); pr.name := v_mix ->> 'name'; pr.price := (v_mix ->> 'price')::numeric;
    end if;
    insert into public.order_items (order_id, product_id, name, price, qty, opts) values (v_order, pr.id, pr.name, pr.price, v_qty, v_mix -> 'opts');
    v_sub := v_sub + pr.price * v_qty; v_n := v_n + v_qty;
  end loop;
  update public.orders set subtotal = round(v_sub, 2), items_count = v_n where id = v_order;
  return v_order;
end;
$function$;
revoke all on function public.place_order(p_business bigint, p_items jsonb, p_fulfillment text, p_vehicle text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_phone text, p_pay text, p_delivery_pay text, p_notes text, p_code text) from public, anon, authenticated;
grant execute on function public.place_order(p_business bigint, p_items jsonb, p_fulfillment text, p_vehicle text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_phone text, p_pay text, p_delivery_pay text, p_notes text, p_code text) to authenticated;

CREATE OR REPLACE FUNCTION public.register_business(p_name text, p_category text, p_mall bigint, p_description text, p_address text, p_lat double precision, p_lng double precision, p_phone text)
 RETURNS businesses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.businesses;
begin
  if (select auth.uid()) is null then raise exception 'Debes iniciar sesión.'; end if;
  if (select count(*) from public.businesses where owner_id = (select auth.uid())) >= 3 then
    raise exception 'Ya tienes 3 negocios con esta cuenta (es el máximo).';
  end if;
  if p_category = 'centro_comercial' then raise exception 'Los centros comerciales los agrega VillaGo.'; end if;
  if p_mall is not null and not exists (select 1 from public.businesses where id = p_mall and is_mall) then
    raise exception 'Ese centro comercial no existe.';
  end if;
  insert into public.businesses (owner_id, name, category, mall_id, description, address, lat, lng, phone)
  values ((select auth.uid()), trim(p_name), p_category, p_mall, nullif(trim(p_description), ''), nullif(trim(p_address), ''),
          p_lat, p_lng, nullif(p_phone, ''))
  returning * into b;
  return b;
end;
$function$;
revoke all on function public.register_business(p_name text, p_category text, p_mall bigint, p_description text, p_address text, p_lat double precision, p_lng double precision, p_phone text) from public, anon, authenticated;
grant execute on function public.register_business(p_name text, p_category text, p_mall bigint, p_description text, p_address text, p_lat double precision, p_lng double precision, p_phone text) to authenticated;

CREATE OR REPLACE FUNCTION public.release_order_driver(p_order bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders; t public.trips;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or not (private.owns_business(o.business_id) or private.is_admin() or o.customer_id = (select auth.uid())) then
    raise exception 'Este pedido no es de tu negocio.';
  end if;
  update public.trips set requested_driver = null, requested_until = null
   where id = o.trip_id and status = 'buscando' and requested_driver is not null
  returning * into t;
  if t.id is not null then perform private.call_push(jsonb_build_object('event', 'new_trip', 'trip', t.id)); end if;
end;
$function$;
revoke all on function public.release_order_driver(p_order bigint) from public, anon, authenticated;
grant execute on function public.release_order_driver(p_order bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.release_trip(p_trip bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid()); t public.trips;
begin
  update public.trips set requested_driver = null, requested_until = null
   where id = p_trip and status = 'buscando' and requested_driver is not null
     and (passenger_id = v_uid or requested_driver = v_uid)
  returning * into t;
  if t.id is null then raise exception 'Este viaje ya no está esperando a ese conductor.'; end if;
  perform private.call_push(jsonb_build_object('event', 'new_trip', 'trip', t.id));
end;
$function$;
revoke all on function public.release_trip(p_trip bigint) from public, anon, authenticated;
grant execute on function public.release_trip(p_trip bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.report_biz_payment(p_months integer, p_amount numeric, p_reference text, p_business bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.businesses;
begin
  select * into b from public.businesses where id = p_business and owner_id = (select auth.uid());
  if b.id is null then raise exception 'No tienes ese negocio registrado.'; end if;
  if (select count(*) from public.business_payments where business_id = b.id and status = 'reportado') >= 3 then
    raise exception 'Ya tienes pagos por revisar. Espera la confirmación.';
  end if;
  insert into public.business_payments (business_id, amount, months, reference)
  values (b.id, round(p_amount, 2), coalesce(p_months, 1), trim(p_reference));
end $function$;
revoke all on function public.report_biz_payment(p_months integer, p_amount numeric, p_reference text, p_business bigint) from public, anon, authenticated;
grant execute on function public.report_biz_payment(p_months integer, p_amount numeric, p_reference text, p_business bigint) to authenticated;

drop function if exists public.request_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text, p_code text, p_service text, p_pkg_kind text, p_pkg_desc text, p_recipient_name text, p_recipient_phone text, p_purchase numeric, p_notes text, p_origin_note text, p_dest_note text, p_driver uuid, p_adults integer, p_kids integer);
CREATE OR REPLACE FUNCTION public.request_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text, p_code text DEFAULT NULL::text, p_service text DEFAULT 'viaje'::text, p_pkg_kind text DEFAULT NULL::text, p_pkg_desc text DEFAULT NULL::text, p_recipient_name text DEFAULT NULL::text, p_recipient_phone text DEFAULT NULL::text, p_purchase numeric DEFAULT NULL::numeric, p_notes text DEFAULT NULL::text, p_origin_note text DEFAULT NULL::text, p_dest_note text DEFAULT NULL::text, p_driver uuid DEFAULT NULL::uuid, p_pick_secs integer DEFAULT NULL::integer, p_adults integer DEFAULT 1, p_kids integer DEFAULT 0)
 RETURNS trips
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_envio boolean := p_service = 'envio';
  v_car boolean := p_vehicle = 'carro' and p_service = 'viaje';
  v_until timestamptz;
  q jsonb;
  t public.trips;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.';
  end if;
  v_until := (private.cancel_status(v_uid) ->> 'blocked_until')::timestamptz;
  if v_until is not null and v_until > now() then
    raise exception 'Cancelaste varios pedidos seguidos y tu cuenta quedó en pausa. Podrás pedir de nuevo el % a las %. Si fue un error, escríbele a VillaGo.',
      to_char(v_until at time zone 'America/Caracas', 'DD/MM'), to_char(v_until at time zone 'America/Caracas', 'HH12:MI am');
  end if;
  if p_service not in ('viaje', 'envio') then
    raise exception 'Tipo de servicio no válido.';
  end if;
  if v_car and (coalesce(p_adults, 1) not between 1 and 4 or coalesce(p_kids, 0) not between 0 and 3) then
    raise exception 'En el carro van máximo 4 personas de 5 años o más y 3 niños menores de 5.';
  end if;
  if p_driver is not null then
    if p_driver = v_uid then raise exception 'No puedes pedirte un viaje a ti mismo.'; end if;
    if not exists (select 1 from public.drivers where id = p_driver and status = 'aprobado' and vehicle_type = p_vehicle) then
      raise exception 'Ese conductor no está disponible. Pide el viaje a cualquier conductor.';
    end if;
  end if;
  if v_envio and (p_pkg_kind is null or length(trim(coalesce(p_pkg_desc, ''))) < 2) then
    raise exception 'Describe qué vamos a llevar.';
  end if;
  q := private.with_pax(private.calc_trip(p_vehicle, p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng, p_code, v_uid, p_service), p_vehicle, p_service, p_adults);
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
      purchase_amount, notes, origin_note, dest_note, requested_driver, requested_until,
      pax_adults, pax_kids, pax_fee)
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
      nullif(left(trim(p_notes), 200), ''), nullif(left(trim(p_origin_note), 150), ''), nullif(left(trim(p_dest_note), 150), ''),
      p_driver,
      case when p_driver is not null and p_pick_secs is not null then now() + make_interval(secs => least(greatest(p_pick_secs, 30), 300)) end,
      case when v_car then coalesce(p_adults, 1) else 1 end, case when v_car then coalesce(p_kids, 0) else 0 end, coalesce((q ->> 'pax_fee')::numeric, 0))
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes un servicio activo.';
  end;
  return t;
end;
$function$;
revoke all on function public.request_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text, p_code text, p_service text, p_pkg_kind text, p_pkg_desc text, p_recipient_name text, p_recipient_phone text, p_purchase numeric, p_notes text, p_origin_note text, p_dest_note text, p_driver uuid, p_pick_secs integer, p_adults integer, p_kids integer) from public, anon, authenticated;
grant execute on function public.request_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text, p_code text, p_service text, p_pkg_kind text, p_pkg_desc text, p_recipient_name text, p_recipient_phone text, p_purchase numeric, p_notes text, p_origin_note text, p_dest_note text, p_driver uuid, p_pick_secs integer, p_adults integer, p_kids integer) to authenticated;

CREATE OR REPLACE FUNCTION public.rescue_forget()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  delete from private.trip_alerts where passenger_id = (select auth.uid()) $function$;
revoke all on function public.rescue_forget() from public, anon, authenticated;
grant execute on function public.rescue_forget() to authenticated;

CREATE OR REPLACE FUNCTION public.rescue_notify(p_trip bigint)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.trips; u timestamptz := now() + interval '2 hours';
begin
  if not exists (select 1 from public.push_subscriptions where user_id = (select auth.uid())) then raise exception 'Primero activa las notificaciones para poder avisarte.'; end if;
  t := private.rescue_take(p_trip, 'aviso');
  insert into private.trip_alerts (passenger_id, vehicle_type, zone, until) values (t.passenger_id, t.vehicle_type, coalesce(t.zone, 'mq'), u)
  on conflict (passenger_id) do update set vehicle_type = excluded.vehicle_type, zone = excluded.zone, created_at = now(), until = excluded.until, notified_at = null;
  return u;
end $function$;
revoke all on function public.rescue_notify(p_trip bigint) from public, anon, authenticated;
grant execute on function public.rescue_notify(p_trip bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.rescue_options(p_trip bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.trips;
begin
  select * into t from public.trips where id = p_trip and passenger_id = (select auth.uid()) and status = 'buscando';
  if t.id is null then return null; end if;
  return jsonb_build_object('alt', private.rescue_alt(t), 'free', private.free_drivers(t.vehicle_type, coalesce(t.zone, 'mq'), t.passenger_id),
    'notify', t.service = 'viaje', 'push', exists (select 1 from public.push_subscriptions p where p.user_id = t.passenger_id));
end $function$;
revoke all on function public.rescue_options(p_trip bigint) from public, anon, authenticated;
grant execute on function public.rescue_options(p_trip bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.rescue_switch(p_trip bigint, p_max numeric)
 RETURNS trips
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
revoke all on function public.rescue_switch(p_trip bigint, p_max numeric) from public, anon, authenticated;
grant execute on function public.rescue_switch(p_trip bigint, p_max numeric) to authenticated;

CREATE OR REPLACE FUNCTION public.sched_create(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text, p_at timestamp with time zone, p_price numeric, p_adults integer DEFAULT 1, p_kids integer DEFAULT 0, p_notes text DEFAULT NULL::text, p_origin_note text DEFAULT NULL::text, p_dest_note text DEFAULT NULL::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  insert into private.sched_trips (passenger_id, vehicle_type, zone, at, origin_lat, origin_lng, origin_label, origin_note, dest_lat, dest_lng, dest_label, dest_note, payment, adults, kids, notes, km, price, commission, pax_fee)
  values (u, p_vehicle, coalesce(public.zone_of(p_origin_lat, p_origin_lng), 'mq'), p_at, p_origin_lat, p_origin_lng, left(p_origin_label, 120), nullif(left(trim(p_origin_note), 150), ''),
    p_dest_lat, p_dest_lng, left(p_dest_label, 120), nullif(left(trim(p_dest_note), 150), ''), p_payment,
    case when p_vehicle = 'carro' then coalesce(p_adults, 1) else 1 end, case when p_vehicle = 'carro' then coalesce(p_kids, 0) else 0 end, nullif(left(trim(p_notes), 200), ''),
    (q ->> 'km')::numeric, (q ->> 'price')::numeric, (q ->> 'commission')::numeric, (q ->> 'pax_fee')::numeric) returning id into v_id;
  perform private.sched_offer(v_id);
  return v_id;
end $function$;
revoke all on function public.sched_create(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text, p_at timestamp with time zone, p_price numeric, p_adults integer, p_kids integer, p_notes text, p_origin_note text, p_dest_note text) from public, anon, authenticated;
grant execute on function public.sched_create(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_origin_label text, p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_payment text, p_at timestamp with time zone, p_price numeric, p_adults integer, p_kids integer, p_notes text, p_origin_note text, p_dest_note text) to authenticated;

CREATE OR REPLACE FUNCTION public.set_home_zone(p_lat double precision, p_lng double precision)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare z text := public.zone_of(p_lat, p_lng);
begin
  if auth.uid() is null or z is null then return null; end if;
  update public.profiles set home_zone = z where id = auth.uid() and home_zone is null;
  return (select home_zone from public.profiles where id = auth.uid());
end $function$;
revoke all on function public.set_home_zone(p_lat double precision, p_lng double precision) from public, anon, authenticated;
grant execute on function public.set_home_zone(p_lat double precision, p_lng double precision) to authenticated;

CREATE OR REPLACE FUNCTION public.set_vehicle_photo(p_url text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid());
begin
  if not exists (select 1 from public.drivers where id = v_uid) then raise exception 'Solo los conductores pueden subir la foto del vehículo.'; end if;
  if p_url is not null and p_url not like '%/storage/v1/object/public/avatars/' || v_uid::text || '/vehiculo%' then
    raise exception 'Foto no válida.';
  end if;
  update public.drivers set vehicle_photo_url = p_url, vehicle_photo_ok = false where id = v_uid;
end;
$function$;
revoke all on function public.set_vehicle_photo(p_url text) from public, anon, authenticated;
grant execute on function public.set_vehicle_photo(p_url text) to authenticated;

CREATE OR REPLACE FUNCTION public.store_driver_card(p_business bigint, p_vehicle text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id', d.id, 'name', private.mask_name(p.full_name), 'vehicle_desc', d.vehicle_desc, 'plate', private.mask_plate(d.plate), 'rating', d.rating,
    'photo', case when d.vehicle_photo_ok then d.vehicle_photo_url end)
  from public.drivers d join public.profiles p on p.id = d.id
  where (select auth.uid()) is not null and d.id = private.store_driver_free(p_business, p_vehicle, (select auth.uid()));
$function$;
revoke all on function public.store_driver_card(p_business bigint, p_vehicle text) from public, anon, authenticated;
grant execute on function public.store_driver_card(p_business bigint, p_vehicle text) to authenticated;

CREATE OR REPLACE FUNCTION public.testimonial_submit(p_kind text, p_body text, p_show_name boolean, p_order bigint DEFAULT NULL::bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid(); v_biz bigint; v_id bigint; v_body text := btrim(coalesce(p_body, ''));
begin
  if v_uid is null then raise exception 'Inicia sesión.'; end if;
  if char_length(v_body) < 8 then raise exception 'Escribe al menos una frase corta.'; end if;
  if char_length(v_body) > 240 then raise exception 'Máximo 240 letras.'; end if;
  if p_kind = 'cliente' then
    select business_id into v_biz from orders where id = p_order and customer_id = v_uid and status = 'entregado';
    if v_biz is null then raise exception 'Solo puedes opinar de un pedido que ya recibiste.'; end if;
  elsif p_kind = 'negocio' then
    select b.id into v_biz from businesses b where b.owner_id = v_uid and exists (select 1 from orders o where o.business_id = b.id and o.status = 'entregado') order by b.id limit 1;
    if v_biz is null then raise exception 'Podrás opinar cuando entregues tu primer pedido.'; end if;
    p_order := null;
  elsif p_kind = 'conductor' then
    if (select count(*) from trips where driver_id = v_uid and status = 'completado') < 3 then raise exception 'Podrás opinar después de 3 viajes completados.'; end if;
    p_order := null; v_biz := null;
  else raise exception 'Tipo no válido.'; end if;
  insert into testimonials (author_id, kind, order_id, business_id, body, show_name)
  values (v_uid, p_kind, p_order, v_biz, v_body, coalesce(p_show_name, true))
  returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'Ya nos dejaste tu opinión. ¡Gracias!';
end $function$;
revoke all on function public.testimonial_submit(p_kind text, p_body text, p_show_name boolean, p_order bigint) from public, anon, authenticated;
grant execute on function public.testimonial_submit(p_kind text, p_body text, p_show_name boolean, p_order bigint) to authenticated;

CREATE OR REPLACE FUNCTION public.testimonials_public(p_business bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 12)
 RETURNS TABLE(id bigint, kind text, who text, body text, business_name text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select t.id, t.kind,
    case when coalesce(btrim(p.full_name), '') = '' then 'Usuario de VillaGo'
         when t.show_name then split_part(btrim(p.full_name), ' ', 1) || coalesce(' ' || nullif(left(split_part(btrim(p.full_name), ' ', 2), 1), '') || '.', '')
         else upper(left(split_part(btrim(p.full_name), ' ', 1), 1)) || '.' || coalesce(upper(nullif(left(split_part(btrim(p.full_name), ' ', 2), 1), '')) || '.', '') end,
    t.body, b.name, t.created_at
  from testimonials t join profiles p on p.id = t.author_id left join businesses b on b.id = t.business_id
  where t.status = 'aprobado' and (p_business is null or t.business_id = p_business)
  order by t.created_at desc limit least(greatest(coalesce(p_limit, 12), 1), 40)
$function$;
revoke all on function public.testimonials_public(p_business bigint, p_limit integer) from public, anon, authenticated;
grant execute on function public.testimonials_public(p_business bigint, p_limit integer) to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.vitrina_week_stats()
 RETURNS TABLE(delivered_7d integer, trips_7d integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select (select count(*)::int from orders where status = 'entregado' and created_at > now() - interval '7 days'),
         (select count(*)::int from trips where status = 'completado' and created_at > now() - interval '7 days')
$function$;
revoke all on function public.vitrina_week_stats() from public, anon, authenticated;
grant execute on function public.vitrina_week_stats() to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.voices_old()
 RETURNS SETOF text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select o.name from storage.objects o where o.bucket_id = 'friend-voices' and o.created_at < now() - interval '48 hours'
  order by o.created_at limit 200 $function$;
revoke all on function public.voices_old() from public, anon, authenticated;
grant execute on function public.voices_old() to service_role;

CREATE OR REPLACE FUNCTION public.wait_hint()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_object_agg(v, n >= 5 and ok < n * 0.6), '{}'::jsonb) from (
    select vehicle_type v, count(*) n, count(*) filter (where accepted_at is not null) ok from public.trips
    where created_at > now() - interval '14 days' and created_at < now() - interval '10 minutes' and requested_driver is null and (select auth.uid()) is not null
      and not (status = 'cancelado' and accepted_at is null and cancelled_at < created_at + interval '35 seconds')
      and mod((extract(hour from created_at at time zone 'America/Caracas') - extract(hour from now() at time zone 'America/Caracas') + 25)::int, 24) <= 2
    group by 1) x $function$;
revoke all on function public.wait_hint() from public, anon, authenticated;
grant execute on function public.wait_hint() to authenticated;


-- Disparadores
CREATE TRIGGER trips_big_load BEFORE INSERT OR UPDATE OF pkg_desc, vehicle_type ON public.trips FOR EACH ROW EXECUTE FUNCTION private.trip_big_load();
CREATE TRIGGER businesses_owner_limit BEFORE INSERT OR UPDATE OF owner_id ON public.businesses FOR EACH ROW EXECUTE FUNCTION private.biz_owner_limit();
CREATE TRIGGER products_items_count AFTER INSERT OR DELETE OR UPDATE OF available, business_id ON public.products FOR EACH ROW EXECUTE FUNCTION private.biz_items_count();
CREATE TRIGGER orders_level AFTER UPDATE OF status, rating ON public.orders FOR EACH ROW EXECUTE FUNCTION private.order_level();
CREATE TRIGGER orders_free_sale AFTER UPDATE OF status ON public.orders FOR EACH ROW WHEN (((new.status = 'entregado'::text) AND (old.status IS DISTINCT FROM new.status))) EXECUTE FUNCTION private.order_free_sale();
CREATE TRIGGER drivers_free AFTER UPDATE OF online ON public.drivers FOR EACH ROW WHEN ((new.online AND (NOT old.online))) EXECUTE FUNCTION private.driver_free();
CREATE TRIGGER trips_zfree AFTER UPDATE OF status ON public.trips FOR EACH ROW WHEN (((new.status = 'completado'::text) AND (old.status IS DISTINCT FROM 'completado'::text) AND (new.driver_id IS NOT NULL))) EXECUTE FUNCTION private.driver_free();
CREATE TRIGGER products_mix BEFORE INSERT OR UPDATE OF opts, price, old_price ON public.products FOR EACH ROW EXECUTE FUNCTION private.product_mix();

-- Permisos y reglas
grant references on public.business_drivers to service_role;
grant references on public.barcodes to service_role;
grant references on public.testimonials to anon;
grant references on public.testimonials to authenticated;
grant references on public.testimonials to service_role;
grant references on public.friend_groups to service_role;
grant references on public.friend_group_members to service_role;
grant references on public.friend_group_messages to service_role;
grant select on public.friend_group_messages to authenticated;
grant select (big_order_items), update (big_order_items) on public.app_settings to authenticated;
grant select (big_order_usd), update (big_order_usd) on public.app_settings to authenticated;
grant select (author_id) on public.testimonials to authenticated;
grant select (kind) on public.testimonials to authenticated;
grant select (order_id) on public.testimonials to authenticated;
grant select (status) on public.testimonials to authenticated;
grant insert (barcode), update (barcode) on public.products to authenticated;
grant insert (opts), update (opts) on public.products to authenticated;
create policy testimonials_own on public.testimonials for select to authenticated using ((author_id = ( SELECT auth.uid() AS uid)));
create policy friend_voices_insert on storage.objects for insert to authenticated with check (((bucket_id = 'friend-voices'::text) AND (split_part(name, '/'::text, 2) = (( SELECT auth.uid() AS uid))::text) AND private.in_friend_chat(private.voice_chat(name)) AND ( SELECT private.voice_room() AS voice_room)));
create policy friend_voices_select on storage.objects for select to authenticated using (((bucket_id = 'friend-voices'::text) AND private.in_friend_chat(private.voice_chat(name))));
create policy friend_voices_delete on storage.objects for delete to authenticated using (((bucket_id = 'friend-voices'::text) AND private.in_friend_chat(private.voice_chat(name))));
create policy friend_group_messages_select on public.friend_group_messages for select to authenticated using (private.in_group(group_id, created_at));
drop policy if exists trips_select on public.trips;
create policy trips_select on public.trips for select to authenticated using (((passenger_id = ( SELECT auth.uid() AS uid)) OR (driver_id = ( SELECT auth.uid() AS uid)) OR ((status = 'buscando'::text) AND (vehicle_type = ( SELECT private.my_driver_vehicle() AS my_driver_vehicle)) AND ((requested_driver IS NULL) OR (requested_driver = ( SELECT auth.uid() AS uid)) OR (requested_until < now()))) OR ( SELECT private.is_staff() AS is_staff)));
alter publication supabase_realtime add table public.friend_group_messages;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('friend-voices', 'friend-voices', false, 716800, '{audio/mp4,audio/webm,audio/ogg,audio/aac,audio/x-m4a}') on conflict (id) do nothing;

-- Datos de arranque: cuántos productos tiene cada tienda y 3 ventas gratis para todas (las que ya tienen plan conservan su fecha)
update public.businesses b set items_n = (select count(*) from public.products p where p.business_id = b.id and p.available);
update public.businesses set free_left = (select biz_free_sales from public.app_settings where id = 1) where not coalesce(is_mall, false) and free_left is null;
select private.biz_levels_refresh();
insert into private.driver_avail (driver_id) select id from public.drivers where status = 'aprobado' and online on conflict do nothing;
select cron.schedule('niveles-negocios', '17 13 * * *', $c$select private.biz_levels_refresh()$c$);
select cron.schedule('voces-limpieza', '11 */6 * * *', $c$select private.voices_clean()$c$);
select cron.schedule('disponibles', '*/5 * * * *', $c$select private.avail_check()$c$);
