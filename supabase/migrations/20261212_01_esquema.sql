-- MachiGo: tablas base
create schema if not exists private;

-- Perfil de cada usuario (pasajero, conductor o admin)
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text,
  role text not null default 'pasajero' check (role in ('pasajero', 'conductor', 'admin')),
  created_at timestamptz not null default now()
);

-- Datos del conductor y su vehículo
create table public.drivers (
  id uuid primary key references public.profiles (id) on delete cascade,
  vehicle_type text not null check (vehicle_type in ('moto', 'carro')),
  vehicle_desc text not null check (length(vehicle_desc) between 2 and 80),
  plate text not null check (length(plate) between 4 and 12),
  status text not null default 'pendiente' check (status in ('pendiente', 'aprobado', 'suspendido')),
  online boolean not null default false,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  location_at timestamptz,
  rating numeric(3, 2) not null default 5,
  rating_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index drivers_available_idx on public.drivers (vehicle_type) where online and status = 'aprobado';

-- Tarifas por tipo de vehículo (en USD)
create table public.fares (
  vehicle_type text primary key check (vehicle_type in ('moto', 'carro')),
  base numeric(10, 2) not null check (base >= 0),
  per_km numeric(10, 2) not null check (per_km >= 0),
  minimum numeric(10, 2) not null check (minimum >= 0),
  updated_at timestamptz not null default now()
);
insert into public.fares (vehicle_type, base, per_km, minimum) values
  ('moto', 1.00, 0.40, 1.50),
  ('carro', 2.00, 0.70, 3.00);

-- Ajustes generales (una sola fila)
create table public.app_settings (
  id integer primary key default 1 check (id = 1),
  bs_rate numeric(14, 4) not null default 0 check (bs_rate >= 0),
  commission_pct numeric(5, 2) not null default 15 check (commission_pct between 0 and 100),
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (1);

-- Cupones
create table public.coupons (
  id bigint generated always as identity primary key,
  code text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),
  discount_type text not null check (discount_type in ('pct', 'fix')),
  value numeric(10, 2) not null check (value > 0),
  vehicle text not null default 'all' check (vehicle in ('all', 'moto', 'carro')),
  max_uses integer check (max_uses is null or max_uses > 0),
  used_count integer not null default 0,
  per_user_limit integer not null default 1 check (per_user_limit > 0),
  expires_on date,
  first_trip_only boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (discount_type <> 'pct' or value <= 100)
);

-- Viajes
create table public.trips (
  id bigint generated always as identity primary key,
  passenger_id uuid not null references public.profiles (id),
  driver_id uuid references public.drivers (id),
  vehicle_type text not null check (vehicle_type in ('moto', 'carro')),
  status text not null default 'buscando'
    check (status in ('buscando', 'aceptado', 'llego', 'en_viaje', 'completado', 'cancelado')),
  origin_lat double precision not null check (origin_lat between -90 and 90),
  origin_lng double precision not null check (origin_lng between -180 and 180),
  origin_label text,
  dest_lat double precision not null check (dest_lat between -90 and 90),
  dest_lng double precision not null check (dest_lng between -180 and 180),
  dest_label text,
  distance_km numeric(8, 2) not null,
  price numeric(10, 2) not null,
  discount numeric(10, 2) not null default 0,
  total numeric(10, 2) not null,
  commission numeric(10, 2) not null,
  bs_rate numeric(14, 4) not null,
  coupon_id bigint references public.coupons (id),
  payment_method text not null check (payment_method in ('efectivo_usd', 'efectivo_bs', 'pago_movil')),
  passenger_rating smallint check (passenger_rating between 1 and 5),
  cancelled_by text check (cancelled_by in ('pasajero', 'conductor', 'admin')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  arrived_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz
);
create index trips_passenger_idx on public.trips (passenger_id, created_at desc);
create index trips_driver_idx on public.trips (driver_id, created_at desc);
create index trips_open_idx on public.trips (vehicle_type, created_at) where status = 'buscando';
create index trips_coupon_idx on public.trips (coupon_id);
-- Un pasajero solo puede tener un viaje activo a la vez
create unique index trips_one_active_passenger on public.trips (passenger_id)
  where status in ('buscando', 'aceptado', 'llego', 'en_viaje');
-- Un conductor solo puede tener un viaje activo a la vez
create unique index trips_one_active_driver on public.trips (driver_id)
  where status in ('aceptado', 'llego', 'en_viaje');

-- Registro de cupones usados
create table public.coupon_redemptions (
  coupon_id bigint not null references public.coupons (id) on delete cascade,
  trip_id bigint not null unique references public.trips (id) on delete cascade,
  passenger_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (coupon_id, trip_id)
);
create index coupon_redemptions_user_idx on public.coupon_redemptions (coupon_id, passenger_id);
create index coupon_redemptions_passenger_idx on public.coupon_redemptions (passenger_id);
