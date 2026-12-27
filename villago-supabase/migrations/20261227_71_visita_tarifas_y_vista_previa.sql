-- Visita sin cuenta: tarifas públicas para el cotizador (mismas reglas que private.calc_trip)
do $$
declare d text := pg_get_functiondef('public.guest_vitrina'::regproc); a text := '''rate'', (select bs_rate from public.app_settings where id = 1),';
begin
  if position('''tar''' in d) = 0 then
    if position(a in d) = 0 then raise exception 'guest_vitrina cambió: revisar'; end if;
    execute replace(d, a, a || '
    ''tar'', jsonb_build_object(
      ''fares'', (select jsonb_agg(to_jsonb(f) - ''updated_at'') from public.fares f),
      ''set'', (select jsonb_build_object(''night_pct'', night_pct, ''night_from'', night_from, ''night_to'', night_to, ''moto_zones'', moto_zones) from public.app_settings where id = 1)),');
  end if;
end $$;
-- Tres fotos por tienda en una sola respuesta pequeña (solo personas con sesión)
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
