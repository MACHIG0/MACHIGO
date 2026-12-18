-- Gift cards automáticas: precio en $ = costo + comisión; precio en Bs = tasa Binance P2P + un extra (nunca pierdes);
-- horario de la tienda; inventario de códigos precargados que se entregan solos al marcar "pago verificado".

alter table public.app_settings
  add column if not exists gc_margin_pct numeric not null default 10 check (gc_margin_pct between 0 and 200),
  add column if not exists gc_rate_pct numeric not null default 3 check (gc_rate_pct between 0 and 50),
  add column if not exists gc_binance_rate numeric check (gc_binance_rate > 0),
  add column if not exists gc_rate_at timestamptz,
  add column if not exists gc_open time not null default '08:00',
  add column if not exists gc_close time not null default '20:00',
  add column if not exists gc_eta text not null default '15 a 20 minutos' check (length(gc_eta) <= 40);

alter table public.gc_products
  alter column price drop not null,
  add column if not exists image_url text check (image_url ~ '^https://' and length(image_url) <= 400);
alter table public.gc_products drop constraint if exists gc_products_price_check;
alter table public.gc_products add constraint gc_products_price_check check (price is null or price > 0);
alter table public.gc_products add constraint gc_products_price_or_cost check (price is not null or cost is not null);
grant select (image_url) on public.gc_products to authenticated;
grant insert (image_url), update (image_url) on public.gc_products to authenticated;

alter table public.gc_orders add column if not exists amount_bs numeric(14,2);
grant select (amount_bs) on public.gc_orders to authenticated;

create table public.gc_codes (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.gc_products (id) on delete cascade,
  code text not null check (length(code) between 4 and 300),
  order_id bigint references public.gc_orders (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (product_id, code)
);
create index gc_codes_free on public.gc_codes (product_id, id) where order_id is null;
alter table public.gc_codes enable row level security;
revoke all on public.gc_codes from anon, authenticated;

-- Precio en $ de una tarjeta: el fijo si lo pusiste, si no costo + comisión
create or replace function private.gc_price(p public.gc_products) returns numeric language sql stable set search_path = ''
as $$ select coalesce(p.price, round(p.cost * (1 + (select gc_margin_pct from public.app_settings where id = 1) / 100), 2)) $$;
-- Tasa de las gift cards: Binance P2P + el extra; nunca por debajo de la tasa de la app
create or replace function private.gc_rate() returns numeric language sql stable set search_path = ''
as $$ select round(greatest(coalesce(s.gc_binance_rate * (1 + s.gc_rate_pct / 100), 0), coalesce(s.bs_rate, 0)), 2) from public.app_settings s where s.id = 1 $$;
create or replace function private.gc_is_open() returns boolean language sql stable set search_path = ''
as $$ select (now() at time zone 'America/Caracas')::time between s.gc_open and s.gc_close from public.app_settings s where s.id = 1 $$;
-- Cuántas se pueden vender ya: lo que queda del cupo semanal y de los códigos cargados (menos los pedidos en verificación)
create or replace function private.gc_left(p public.gc_products) returns int language sql stable set search_path = ''
as $$ select greatest(0, least(
    p.week_limit - (select count(*) from public.gc_orders o where o.product_id = p.id and o.week = private.gc_week() and o.status <> 'rechazado'),
    (select count(*) from public.gc_codes c where c.product_id = p.id and c.order_id is null)
      - (select count(*) from public.gc_orders o where o.product_id = p.id and o.status = 'pendiente')))::int $$;

create or replace function public.gc_catalog()
returns json language sql stable security definer set search_path = ''
as $$
  select json_build_object(
    'open', private.gc_is_open(), 'opens', to_char(s.gc_open, 'HH24:MI'), 'closes', to_char(s.gc_close, 'HH24:MI'), 'eta', s.gc_eta,
    'rate', private.gc_rate(), 'rate_at', s.gc_rate_at,
    'products', coalesce((select json_agg(json_build_object('id', p.id, 'brand', p.brand, 'label', p.label, 'region', p.region, 'emoji', p.emoji,
        'color', p.color, 'note', p.note, 'image_url', p.image_url, 'price', private.gc_price(p),
        'price_bs', round(private.gc_price(p) * private.gc_rate(), 2), 'left', private.gc_left(p)) order by p.sort, p.id)
      from public.gc_products p where p.active and private.gc_price(p) is not null), '[]'))
  from public.app_settings s where s.id = 1;
$$;

create or replace function public.gc_buy(p_product bigint, p_method text, p_last4 text, p_holder text, p_proof text)
returns json language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); s public.app_settings; p public.gc_products; v_id bigint; v_ref text; v_price numeric; v_rate numeric;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into s from public.app_settings where id = 1;
  if not coalesce(s.gc_on, false) and not private.is_admin() then raise exception 'Las gift cards todavía no están disponibles.'; end if;
  if not private.gc_is_open() then raise exception 'La tienda de gift cards abre de % a %.', to_char(s.gc_open, 'HH12:MI am'), to_char(s.gc_close, 'HH12:MI am'); end if;
  if s.gc_rate_at is null or s.gc_rate_at < now() - interval '3 hours' then raise exception 'Estamos actualizando los precios. Vuelve a abrir la sección e intenta de nuevo.'; end if;
  select * into p from public.gc_products where id = p_product and active for update;
  if not found then raise exception 'Esa tarjeta ya no está disponible.'; end if;
  if private.gc_left(p) <= 0 then raise exception 'Esta tarjeta se agotó por ahora.'; end if;
  if (select count(*) from public.gc_orders where user_id = v_uid and week = private.gc_week() and status <> 'rechazado') >= s.gc_user_week then
    raise exception 'Llegaste al límite de % gift cards por semana.', s.gc_user_week; end if;
  if (select count(*) from public.gc_orders where user_id = v_uid and status = 'pendiente') >= 2 then
    raise exception 'Tienes pedidos esperando verificación. Espera a que los revisemos.'; end if;
  if p_method not in ('pago_movil', 'zelle') then raise exception 'Elige cómo pagaste.'; end if;
  if p_method = 'pago_movil' and coalesce(p_last4, '') !~ '^[0-9]{4}$' then raise exception 'Escribe los últimos 4 números de la referencia.'; end if;
  if p_method = 'zelle' and length(trim(coalesce(p_holder, ''))) < 3 then raise exception 'Escribe el nombre del titular del Zelle.'; end if;
  if p_method = 'zelle' and s.gc_zelle_id is null then raise exception 'Zelle no está disponible por ahora.'; end if;
  if coalesce(p_proof, '') = '' or split_part(p_proof, '/', 1) <> v_uid::text then raise exception 'Sube la captura del pago.'; end if;
  v_price := private.gc_price(p); v_rate := private.gc_rate();
  insert into public.gc_orders (user_id, product_id, brand, label, region, price, cost, bs_rate, amount_bs, method, pay_last4, pay_holder, proof_path, week)
  values (v_uid, p.id, p.brand, p.label, p.region, v_price, p.cost, v_rate, round(v_price * v_rate, 2), p_method,
          case when p_method = 'pago_movil' then p_last4 end, case when p_method = 'zelle' then left(trim(p_holder), 80) end, p_proof, private.gc_week())
  returning id into v_id;
  v_ref := 'MG-' || lpad(v_id::text, 4, '0');
  update public.gc_orders set ref = v_ref where id = v_id;
  return json_build_object('id', v_id, 'ref', v_ref);
end;
$$;

-- Pago verificado: entrega solo el siguiente código cargado (o el que pegues a mano)
drop function if exists public.admin_gc_deliver(bigint, text);
create or replace function public.admin_gc_deliver(p_order bigint, p_code text default null)
returns json language plpgsql security definer set search_path = ''
as $$
declare o public.gc_orders; c public.gc_codes; v_code text := nullif(trim(coalesce(p_code, '')), '');
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  select * into o from public.gc_orders where id = p_order for update;
  if not found or o.status <> 'pendiente' then raise exception 'Ese pedido ya fue revisado.'; end if;
  if v_code is null then
    select * into c from public.gc_codes where product_id = o.product_id and order_id is null order by id limit 1 for update skip locked;
    if not found then raise exception 'No quedan códigos de % %. Cárgalos en el catálogo.', o.brand, o.label; end if;
    update public.gc_codes set order_id = o.id where id = c.id;
    v_code := c.code;
  elsif length(v_code) < 4 then raise exception 'Ese código es muy corto.';
  end if;
  update public.gc_orders set status = 'entregado', code = left(v_code, 300), note = null, reviewed_at = now() where id = o.id;
  return json_build_object('ref', o.ref);
end;
$$;

-- Cargar códigos: uno por línea; los repetidos se ignoran
create or replace function public.admin_gc_add_codes(p_product bigint, p_codes text)
returns int language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  if not exists (select 1 from public.gc_products where id = p_product) then raise exception 'Esa tarjeta no existe.'; end if;
  with x as (select distinct left(trim(l), 300) code from regexp_split_to_table(coalesce(p_codes, ''), E'[\\r\\n]+') l where length(trim(l)) >= 4),
  ins as (insert into public.gc_codes (product_id, code) select p_product, code from x on conflict (product_id, code) do nothing returning 1)
  select count(*) into n from ins;
  return n;
end;
$$;
-- Quitar los códigos sin usar de una tarjeta (por si cargaste mal)
create or replace function public.admin_gc_clear_codes(p_product bigint)
returns int language plpgsql security definer set search_path = ''
as $$
declare n int;
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  delete from public.gc_codes where product_id = p_product and order_id is null;
  get diagnostics n = row_count; return n;
end;
$$;

create or replace function public.admin_gc()
returns json language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  return json_build_object(
    'rate', private.gc_rate(), 'open', private.gc_is_open(),
    'products', coalesce((select json_agg(x order by x.sort, x.id) from (
      select p.*, private.gc_price(p) eff_price, private.gc_left(p) left_now,
        (select count(*) from public.gc_codes c where c.product_id = p.id and c.order_id is null) codes,
        (select count(*) from public.gc_orders o where o.product_id = p.id and o.week = private.gc_week() and o.status <> 'rechazado') sold
      from public.gc_products p) x), '[]'),
    'orders', coalesce((select json_agg(x order by x.st, x.created_at desc) from (
      select o.id, o.ref, o.product_id, o.brand, o.label, o.region, o.price, o.cost, o.bs_rate, o.amount_bs, o.method, o.pay_last4, o.pay_holder, o.proof_path,
             o.status, o.code, o.note, o.created_at, o.reviewed_at, (o.status <> 'pendiente')::int st,
             pr.full_name, pr.phone, u.email
      from public.gc_orders o left join public.profiles pr on pr.id = o.user_id left join auth.users u on u.id = o.user_id
      where o.status = 'pendiente' or o.created_at > now() - interval '14 days' limit 300) x), '[]'),
    'week', (select json_build_object('n', count(*), 'sales', coalesce(sum(price), 0), 'profit', coalesce(sum(price - coalesce(cost, price)), 0))
             from public.gc_orders where week = private.gc_week() and status = 'entregado'));
end;
$$;

drop function if exists public.gc_stock();
revoke execute on function private.gc_price(public.gc_products), private.gc_rate(), private.gc_is_open(), private.gc_left(public.gc_products) from public, anon, authenticated;
revoke execute on function public.gc_catalog(), public.gc_buy(bigint, text, text, text, text), public.admin_gc(), public.admin_gc_deliver(bigint, text),
  public.admin_gc_add_codes(bigint, text), public.admin_gc_clear_codes(bigint) from public, anon;
grant execute on function public.gc_catalog(), public.gc_buy(bigint, text, text, text, text), public.admin_gc(), public.admin_gc_deliver(bigint, text),
  public.admin_gc_add_codes(bigint, text), public.admin_gc_clear_codes(bigint) to authenticated;

-- Fotos de las tarjetas (públicas); solo el administrador sube
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gc-media', 'gc-media', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy gc_media_admin_insert on storage.objects for insert to authenticated with check (bucket_id = 'gc-media' and (select private.is_admin()));
create policy gc_media_admin_update on storage.objects for update to authenticated using (bucket_id = 'gc-media' and (select private.is_admin()));
create policy gc_media_admin_delete on storage.objects for delete to authenticated using (bucket_id = 'gc-media' and (select private.is_admin()));
