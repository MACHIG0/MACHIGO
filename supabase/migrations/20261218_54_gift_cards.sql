-- Gift cards: catálogo, pedidos con captura del pago, verificación y entrega del código por el administrador.
-- Queda APAGADO (gc_on = false): solo el administrador lo ve hasta que lo prenda.

alter table public.app_settings
  add column if not exists gc_on boolean not null default false,
  add column if not exists gc_user_week int not null default 3 check (gc_user_week between 1 and 100),
  add column if not exists gc_zelle_id text check (length(gc_zelle_id) <= 80),
  add column if not exists gc_zelle_name text check (length(gc_zelle_name) <= 80);

create table public.gc_products (
  id bigint generated always as identity primary key,
  brand text not null check (length(brand) between 1 and 40),
  label text not null check (length(label) between 1 and 40),
  region text not null default 'USA' check (length(region) between 1 and 30),
  price numeric(10,2) not null check (price > 0),
  cost numeric(10,2) check (cost >= 0),
  week_limit int not null default 50 check (week_limit between 0 and 10000),
  emoji text check (length(emoji) <= 8),
  color text not null default '#111827' check (color ~ '^#[0-9a-fA-F]{6}$'),
  note text check (length(note) <= 200),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.gc_products enable row level security;
create policy gc_products_read on public.gc_products for select to authenticated using (active or (select private.is_admin()));
create policy gc_products_admin_ins on public.gc_products for insert to authenticated with check ((select private.is_admin()));
create policy gc_products_admin_upd on public.gc_products for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy gc_products_admin_del on public.gc_products for delete to authenticated using ((select private.is_admin()));
revoke all on public.gc_products from anon, authenticated;
-- El costo no se le muestra a nadie más que al administrador (lo lee por admin_gc)
grant select (id, brand, label, region, price, week_limit, emoji, color, note, active, sort) on public.gc_products to authenticated;
grant insert (brand, label, region, price, cost, week_limit, emoji, color, note, active, sort),
      update (brand, label, region, price, cost, week_limit, emoji, color, note, active, sort), delete on public.gc_products to authenticated;

create table public.gc_orders (
  id bigint generated always as identity primary key,
  ref text unique,
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id bigint references public.gc_products (id) on delete set null,
  brand text not null, label text not null, region text not null,
  price numeric(10,2) not null, cost numeric(10,2), bs_rate numeric,
  method text not null check (method in ('pago_movil', 'zelle')),
  pay_last4 text check (pay_last4 ~ '^[0-9]{4}$'),
  pay_holder text check (length(pay_holder) <= 80),
  proof_path text not null check (length(proof_path) <= 200),
  status text not null default 'pendiente' check (status in ('pendiente', 'entregado', 'rechazado')),
  code text check (length(code) <= 300),
  note text check (length(note) <= 200),
  week date not null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index gc_orders_user on public.gc_orders (user_id, created_at desc);
create index gc_orders_week on public.gc_orders (product_id, week) where status <> 'rechazado';
create index gc_orders_pend on public.gc_orders (created_at) where status = 'pendiente';
alter table public.gc_orders enable row level security;
create policy gc_orders_own on public.gc_orders for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.gc_orders from anon, authenticated;
grant select (id, ref, product_id, brand, label, region, price, bs_rate, method, status, code, note, created_at, reviewed_at) on public.gc_orders to authenticated;

create or replace function private.gc_week() returns date language sql stable set search_path = ''
as $$ select date_trunc('week', now() at time zone 'America/Caracas')::date $$;

-- Cuántas quedan esta semana de cada tarjeta
create or replace function public.gc_stock()
returns table (product_id bigint, left_week int) language sql stable security definer set search_path = ''
as $$
  select p.id, greatest(0, p.week_limit - (select count(*) from public.gc_orders o
    where o.product_id = p.id and o.week = private.gc_week() and o.status <> 'rechazado'))::int
  from public.gc_products p where p.active;
$$;

-- Comprar: guarda el pedido con la captura; el administrador lo verifica y entrega el código
create or replace function public.gc_buy(p_product bigint, p_method text, p_last4 text, p_holder text, p_proof text)
returns json language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); s public.app_settings; p public.gc_products; v_id bigint; v_ref text;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into s from public.app_settings where id = 1;
  if not coalesce(s.gc_on, false) and not private.is_admin() then raise exception 'Las gift cards todavía no están disponibles.'; end if;
  select * into p from public.gc_products where id = p_product and active for update;
  if not found then raise exception 'Esa tarjeta ya no está disponible.'; end if;
  if (select count(*) from public.gc_orders where product_id = p.id and week = private.gc_week() and status <> 'rechazado') >= p.week_limit then
    raise exception 'Esta tarjeta se agotó esta semana. Vuelve el lunes.'; end if;
  if (select count(*) from public.gc_orders where user_id = v_uid and week = private.gc_week() and status <> 'rechazado') >= s.gc_user_week then
    raise exception 'Llegaste al límite de % gift cards por semana.', s.gc_user_week; end if;
  if (select count(*) from public.gc_orders where user_id = v_uid and status = 'pendiente') >= 2 then
    raise exception 'Tienes pedidos esperando verificación. Espera a que los revisemos.'; end if;
  if p_method not in ('pago_movil', 'zelle') then raise exception 'Elige cómo pagaste.'; end if;
  if p_method = 'pago_movil' and coalesce(p_last4, '') !~ '^[0-9]{4}$' then raise exception 'Escribe los últimos 4 números de la referencia.'; end if;
  if p_method = 'zelle' and length(trim(coalesce(p_holder, ''))) < 3 then raise exception 'Escribe el nombre del titular del Zelle.'; end if;
  if p_method = 'zelle' and s.gc_zelle_id is null then raise exception 'Zelle no está disponible por ahora.'; end if;
  if coalesce(p_proof, '') = '' or split_part(p_proof, '/', 1) <> v_uid::text then raise exception 'Sube la captura del pago.'; end if;
  insert into public.gc_orders (user_id, product_id, brand, label, region, price, cost, bs_rate, method, pay_last4, pay_holder, proof_path, week)
  values (v_uid, p.id, p.brand, p.label, p.region, p.price, p.cost, s.bs_rate, p_method,
          case when p_method = 'pago_movil' then p_last4 end, case when p_method = 'zelle' then left(trim(p_holder), 80) end, p_proof, private.gc_week())
  returning id into v_id;
  v_ref := 'MG-' || lpad(v_id::text, 4, '0');
  update public.gc_orders set ref = v_ref where id = v_id;
  return json_build_object('id', v_id, 'ref', v_ref);
end;
$$;

-- Administrador: catálogo con costo y vendidas esta semana
create or replace function public.admin_gc()
returns json language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  return json_build_object(
    'products', coalesce((select json_agg(x order by x.sort, x.id) from (
      select p.*, (select count(*) from public.gc_orders o where o.product_id = p.id and o.week = private.gc_week() and o.status <> 'rechazado') sold
      from public.gc_products p) x), '[]'),
    'orders', coalesce((select json_agg(x order by x.st, x.created_at desc) from (
      select o.id, o.ref, o.brand, o.label, o.region, o.price, o.cost, o.bs_rate, o.method, o.pay_last4, o.pay_holder, o.proof_path,
             o.status, o.code, o.note, o.created_at, o.reviewed_at, (o.status <> 'pendiente')::int st,
             pr.full_name, pr.phone, u.email
      from public.gc_orders o left join public.profiles pr on pr.id = o.user_id left join auth.users u on u.id = o.user_id
      where o.status = 'pendiente' or o.created_at > now() - interval '14 days' limit 300) x), '[]'),
    'week', (select json_build_object('n', count(*), 'sales', coalesce(sum(price), 0), 'profit', coalesce(sum(price - coalesce(cost, price)), 0))
             from public.gc_orders where week = private.gc_week() and status = 'entregado'));
end;
$$;

create or replace function public.admin_gc_deliver(p_order bigint, p_code text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  if length(trim(coalesce(p_code, ''))) < 4 then raise exception 'Pega el código de la tarjeta.'; end if;
  update public.gc_orders set status = 'entregado', code = left(trim(p_code), 300), note = null, reviewed_at = now()
  where id = p_order and status = 'pendiente';
  if not found then raise exception 'Ese pedido ya fue revisado.'; end if;
end;
$$;

create or replace function public.admin_gc_reject(p_order bigint, p_note text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  update public.gc_orders set status = 'rechazado', note = left(coalesce(nullif(trim(p_note), ''), 'No encontramos el pago.'), 200), reviewed_at = now()
  where id = p_order and status = 'pendiente';
  if not found then raise exception 'Ese pedido ya fue revisado.'; end if;
end;
$$;

revoke execute on function private.gc_week() from public, anon, authenticated;
revoke execute on function public.gc_stock(), public.gc_buy(bigint, text, text, text, text), public.admin_gc(),
  public.admin_gc_deliver(bigint, text), public.admin_gc_reject(bigint, text) from public, anon;
grant execute on function public.gc_stock(), public.gc_buy(bigint, text, text, text, text), public.admin_gc(),
  public.admin_gc_deliver(bigint, text), public.admin_gc_reject(bigint, text) to authenticated;

-- Capturas de pago: privadas (solo quien la sube y el administrador)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gc-proofs', 'gc-proofs', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy gc_proofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'gc-proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy gc_proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'gc-proofs' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())));
