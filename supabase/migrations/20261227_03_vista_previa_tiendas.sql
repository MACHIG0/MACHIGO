-- Tres fotos por tienda para las tarjetas de la Vitrina, en una sola respuesta pequeña
-- (antes la app habría pedido hasta 1000 productos, y RLS se revisa fila por fila).
create or replace function public.shop_previews() returns jsonb
language sql stable security definer set search_path to '' as $$
  with b as materialized (
    select id from public.businesses x where x.status = 'activo' and private.biz_full(x)
  ), p as (
    select p.business_id, p.photo_url, p.price,
      row_number() over (partition by p.business_id order by p.sort, p.created_at desc) n,
      count(*) over (partition by p.business_id) c
    from public.products p join b on b.id = p.business_id
    where p.available and p.photo_url is not null
  )
  select coalesce(jsonb_object_agg(business_id, j), '{}'::jsonb) from (
    select business_id, jsonb_build_object('n', max(c), 'L', jsonb_agg(jsonb_build_object('photo_url', photo_url, 'price', price) order by n)) j
    from p where n <= 3 group by business_id) q
$$;
revoke all on function public.shop_previews() from public, anon;
grant execute on function public.shop_previews() to authenticated;
