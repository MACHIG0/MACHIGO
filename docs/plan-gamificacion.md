# MachiGo · Plan: Ruleta, MachiPuntos y "Pide entre Panas"

Todo se valida en Supabase (funciones `security definer`): el navegador solo pide y muestra.
Las horas se calculan con la hora del servidor y el "día" con la hora de Venezuela (America/Caracas).

---

## 0. Base común: cupones con dueño

Hoy existe `coupons` (cupones del admin, como MACHIQUES50) y `coupon_redemptions`.
Se reutilizan para que los cupones de la ruleta y de los puntos funcionen igual que los actuales.

```sql
alter table public.coupons
  add column owner_id   uuid references auth.users(id) on delete cascade,   -- null = cupón público del admin
  add column expires_at timestamptz,                                        -- vencimiento exacto (fecha y hora)
  add column service    text not null default 'all' check (service in ('all','viaje','envio')),
  add column source     text not null default 'admin' check (source in ('admin','ruleta','puntos')),
  add column title      text;                                               -- "10% en tu próximo delivery"
create index coupons_owner_idx on public.coupons (owner_id) where owner_id is not null;
-- cada usuario ve SUS cupones ("Mis cupones")
create policy coupons_owner_select on public.coupons for select to authenticated using (owner_id = (select auth.uid()));
```

- Código único generado por el servidor: `RU-7KQ2M9` (ruleta) o `MP-…` (puntos), 1 uso, solo para su dueño.
- `check_coupon` se amplía: dueño correcto, `expires_at`, servicio (`viaje` / `envio`, el delivery cuenta como envío).
- `calc_trip` y `quote_trip` reciben el servicio; `place_order` recibe el cupón y `dispatch_order` lo aplica al delivery.
- Botón "Usar" en Mis cupones = un clic, y el cupón queda puesto en el pedido o viaje.

**Quién paga el descuento:** igual que hoy, el descuento sale de la comisión de MachiGo y el conductor cobra su parte completa.
Un "envío gratis" le cuesta a MachiGo el 100 % de esa carrera.

---

## 1. Ruleta diaria

```sql
create table public.wheel_prizes (
  id bigint generated always as identity primary key,
  label text not null check (length(label) between 2 and 40),   -- texto en la ruleta
  kind text not null check (kind in ('coupon','points','nada')),
  weight int not null default 10 check (weight between 0 and 1000), -- probabilidad relativa
  discount_type text check (discount_type in ('pct','fixed')),
  value numeric(8,2),                                             -- 10 = 10 % o $10
  vehicle text not null default 'all' check (vehicle in ('all','moto','carro')),
  service text not null default 'all' check (service in ('all','viaje','envio')),
  coupon_days int not null default 7 check (coupon_days between 1 and 90), -- días de validez del cupón ganado
  points int check (points between 1 and 10000),
  available_until timestamptz,                                    -- el premio deja de salir después de esta fecha
  max_wins int,                                                   -- límite de veces que puede salir (null = sin límite)
  wins_count int not null default 0,
  color text not null default '#065F46',
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create table public.wheel_spins (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('diario','extra')),
  prize_id bigint references public.wheel_prizes(id) on delete set null,
  label text not null,
  coupon_id bigint references public.coupons(id) on delete set null,
  points int,
  created_at timestamptz not null default now()
);
create index wheel_spins_user_idx on public.wheel_spins (user_id, created_at desc);
```

Funciones:

- `wheel_status()` devuelve:
  - los premios activos (sin datos internos);
  - si puede girar;
  - cuándo le toca el próximo giro;
  - si tiene el giro extra disponible.
- `spin_wheel()`:
  1. **Giro diario:** 1 si no giró "diario" en las últimas 24 horas exactas.
  2. **Giro extra:** 1 si hoy (hora de Venezuela) completó un viaje, envío o delivery y todavía no usó su extra de hoy.
  3. Escoge el premio con un sorteo ponderado por `weight`, solo entre los premios activos, no vencidos y con cupo.
  4. Si sale un cupón: crea un cupón propio con código único que vence en `coupon_days` días.
  5. Si salen puntos: los suma a MachiPuntos.
  6. Devuelve qué casilla salió, para que la animación caiga en ella.
  7. Usa un bloqueo por usuario, así que dos giros al mismo tiempo no pasan.

**Admin → 🎡 Ruleta:** crear, editar, activar o pausar premios, con peso (y el % calculado), descuento, vencimiento, límite y color.

---

## 2. MachiPuntos y rachas

```sql
create table public.loyalty (
  user_id uuid primary key references auth.users(id) on delete cascade,
  points int not null default 0 check (points >= 0),
  lifetime int not null default 0,          -- puntos ganados en total
  streak int not null default 0,            -- días seguidos entrando a la app
  best_streak int not null default 0,
  last_day date,                            -- último día (Venezuela) que entró
  week_start date,                          -- lunes de la semana actual
  week_services int not null default 0      -- servicios completados esta semana
);
create table public.points_ledger (           -- historial (para que nada se pierda ni se duplique)
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  delta int not null,
  reason text not null check (reason in ('servicio','racha','ruleta','canje','admin')),
  trip_id bigint references public.trips(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  unique (trip_id, reason)                   -- un viaje no puede dar puntos dos veces
);
create table public.point_rewards (
  id bigint generated always as identity primary key,
  title text not null,                       -- "Delivery gratis"
  cost int not null check (cost > 0),
  discount_type text not null check (discount_type in ('pct','fixed')),
  value numeric(8,2) not null,
  vehicle text not null default 'all', service text not null default 'all',
  coupon_days int not null default 15,
  active boolean not null default true, sort int not null default 0
);
alter table public.app_settings
  add column points_per_service int not null default 10,
  add column streak_days int not null default 3,          -- días seguidos para activar la racha
  add column streak_week_services int not null default 3, -- o servicios en la semana
  add column streak_bonus_pct int not null default 50;    -- +50 % de puntos con racha activa
```

- **Entrar a la app:** `checkin()`, una vez al día.
  - Si entró ayer: la racha sube +1.
  - Si es hoy: no cambia nada.
  - Si pasó más de un día: la racha vuelve a 1.
  - Una racha vencida se muestra en 0.
- **Servicio completado:** lo hace un disparador en `trips` (viaje, envío o delivery), así no se puede inventar desde el teléfono.
  - Da `points_per_service`.
  - Con racha activa (`streak >= streak_days` o `week_services >= streak_week_services`) da un `streak_bonus_pct` % más.
- **Canjear:** `redeem_reward(id)` revisa el saldo, descuenta los puntos y crea un cupón propio de un solo uso.
- **En la app:**
  - 🔥 contador de racha;
  - barra "Te faltan 20 puntos para Delivery gratis";
  - lista de premios canjeables con su botón "Canjear".
- **Admin → ⭐ Puntos:**
  - puntos por servicio;
  - reglas de la racha;
  - crear, editar y pausar las recompensas con su costo.

---

## 3. "Pide entre Panas"

```sql
create table public.order_groups (
  id bigint generated always as identity primary key,    -- = group_order_id
  token text not null unique,                             -- enlace: ?v=n{negocio}&pana={token}
  business_id bigint not null references public.businesses(id) on delete cascade,
  host_order_id bigint not null references public.orders(id) on delete cascade,
  host_user uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,                        -- creado + 15 min (hora del servidor)
  discount_pct int not null,                              -- copia del % del admin al crearlo
  created_at timestamptz not null default now()
);
alter table public.orders add column group_order_id bigint references public.order_groups(id) on delete set null,
                          add column coupon_code text;
alter table public.app_settings add column group_discount_pct int not null default 30,
                                add column group_minutes int not null default 15;
```

**Flujo:**
1. Después de un pedido con delivery aparece el botón **"👥 Invita a un pana y ahorren en el envío"**.
   - `create_group_invite(pedido)` crea el enlace, válido 15 minutos.
   - El botón abre WhatsApp con el mensaje listo y muestra la cuenta regresiva.
2. El pana abre el enlace y llega directo al mismo negocio, con el aviso "Tu pana te invitó: −30 % en el envío · quedan 12:40".
3. `place_order(..., p_group_token)` valida en el servidor:
   - que el enlace no haya vencido;
   - que sea el mismo negocio y con delivery;
   - que no sea la misma persona;
   - que el grupo no esté lleno (máximo 2 pedidos).

   Si todo está bien, une los dos pedidos con el mismo `group_order_id`.
4. **Negocio y Admin:** los dos pedidos salen marcados "👥 Ruta compartida #G" con los dos destinos.
5. **Despacho a un mismo repartidor** (ver la decisión de abajo).
6. Se aplica el descuento del envío a los dos pedidos.

### Decisión: cómo lo ve el repartidor

- **Opción A (recomendada): un solo servicio con 2 entregas.**
  - Cuando el negocio marca listos los dos pedidos, sale UNA solicitud: "👥 Ruta compartida · 2 entregas".
  - El repartidor que la acepta ve las dos paradas, cada una con su nombre, teléfono, dirección y cuánto cobrar, y marca "Entregado" en cada una.
  - Cada cliente ve su pedido "en camino" y recibe sus avisos.
  - Es lo más claro para el repartidor e imposible que se separen.
- **Opción B: dos servicios enlazados.**
  - Cada cliente conserva su viaje propio (mapa en vivo y chat).
  - Al aceptar uno, el otro se le asigna solo al mismo repartidor.
  - Requiere permitir 2 servicios activos a la vez por repartidor, y es más fácil que algo se descuadre.

**El descuento de panas:** se propone aplicarlo a la tarifa (lo comparten repartidor y MachiGo), porque el repartidor hace las dos entregas en un solo viaje desde el mismo local.

---

## Orden de implementación
1. Migración 0 y 1: cupones con dueño, ruleta y Admin → Ruleta. Se prueba y se publica.
2. Migración 2: MachiPuntos, racha, canje y Admin → Puntos. Se prueba y se publica.
3. Migración 3: Pide entre Panas (enlace, unión de pedidos, despacho, vista del repartidor y del negocio). Se prueba y se publica.

Cada paso:
- se prueba con transacciones que se deshacen (sin tocar datos reales) y con la app simulada en el navegador;
- luego se publica (una versión nueva de la app por paso).
