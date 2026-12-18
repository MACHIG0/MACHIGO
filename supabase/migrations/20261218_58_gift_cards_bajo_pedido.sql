-- Venta bajo pedido: no hace falta tener códigos cargados; el administrador compra en Binance y pega el código al verificar.
create or replace function private.gc_left(p public.gc_products) returns int language sql stable set search_path = ''
as $$ select greatest(0, p.week_limit - (select count(*) from public.gc_orders o where o.product_id = p.id and o.week = private.gc_week() and o.status <> 'rechazado'))::int $$;
revoke execute on function private.gc_left(public.gc_products) from public, anon, authenticated;
