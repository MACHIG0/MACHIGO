-- Precio fijo en bolívares (opcional) por tarjeta. Si la tasa sube tanto que ese precio
-- queda por debajo de tu costo en Binance, se usa el precio normal para que nunca pierdas.
alter table public.gc_products add column if not exists fixed_bs numeric(12,2) check (fixed_bs is null or fixed_bs > 0);
grant select (fixed_bs), insert (fixed_bs), update (fixed_bs) on public.gc_products to authenticated;

create or replace function private.gc_bs(p public.gc_products)
returns numeric language sql stable security definer set search_path = ''
as $$
  select case
    when p.fixed_bs is not null and (p.cost is null or p.fixed_bs >= round(p.cost * coalesce(s.gc_binance_rate, s.bs_rate) * 1.02, 2)) then p.fixed_bs
    else round(private.gc_price(p) * private.gc_rate(), 2) end
  from public.app_settings s where s.id = 1;
$$;
revoke execute on function private.gc_bs(public.gc_products) from public, anon, authenticated;

create or replace function public.gc_catalog()
returns json language sql stable security definer set search_path = ''
as $$
  select json_build_object(
    'open', private.gc_is_open(), 'opens', to_char(s.gc_open, 'HH24:MI'), 'closes', to_char(s.gc_close, 'HH24:MI'), 'eta', s.gc_eta,
    'rate', private.gc_rate(), 'rate_at', s.gc_rate_at,
    'products', coalesce((select json_agg(json_build_object('id', p.id, 'brand', p.brand, 'label', p.label, 'region', p.region, 'emoji', p.emoji,
        'color', p.color, 'note', p.note, 'image_url', p.image_url, 'price', round(private.gc_bs(p) / private.gc_rate(), 2),
        'price_bs', private.gc_bs(p), 'left', private.gc_left(p)) order by p.sort, p.id)
      from public.gc_products p where p.active and private.gc_price(p) is not null), '[]'))
  from public.app_settings s where s.id = 1;
$$;

create or replace function public.gc_buy(p_product bigint, p_method text, p_last4 text, p_holder text, p_proof text)
returns json language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); s public.app_settings; p public.gc_products; v_id bigint; v_ref text; v_bs numeric; v_rate numeric;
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
  v_bs := private.gc_bs(p); v_rate := private.gc_rate();
  insert into public.gc_orders (user_id, product_id, brand, label, region, price, cost, bs_rate, amount_bs, method, pay_last4, pay_holder, proof_path, week)
  values (v_uid, p.id, p.brand, p.label, p.region, round(v_bs / v_rate, 2), p.cost, v_rate, v_bs, p_method,
          case when p_method = 'pago_movil' then p_last4 end, case when p_method = 'zelle' then left(trim(p_holder), 80) end, p_proof, private.gc_week())
  returning id into v_id;
  v_ref := 'MG-' || lpad(v_id::text, 4, '0');
  update public.gc_orders set ref = v_ref where id = v_id;
  return json_build_object('id', v_id, 'ref', v_ref);
end;
$$;

update public.gc_products set fixed_bs = 17000 where brand = 'Netflix' and label = '15$';
update public.gc_products set fixed_bs = 23000 where brand = 'Netflix' and label = '20$';
