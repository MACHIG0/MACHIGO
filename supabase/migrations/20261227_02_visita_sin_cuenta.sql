-- Vitrina para visitantes sin cuenta: una sola lectura con campos contados.
-- No incluye teléfonos, dirección, coordenadas, datos de pago, dueño ni nada de clientes. Las tablas siguen cerradas para anon.
create or replace function public.guest_vitrina()
returns jsonb language sql stable security definer set search_path to '' as $$
  with b as (
    select b.*, private.biz_full(b) as fullb from public.businesses b
    where b.status = 'activo' and not coalesce(b.is_mall, false) and coalesce(b.items_n, 1) <> 0
  ), p as (
    select p.*, row_number() over (partition by p.business_id order by p.sort, p.created_at desc) as n
    from public.products p join b on b.id = p.business_id
    where p.available and b.fullb
      -- licores y cigarrillos: solo con cuenta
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
    'fares', (select jsonb_object_agg(vehicle_type, minimum) from public.fares))
$$;
revoke all on function public.guest_vitrina() from public;
grant execute on function public.guest_vitrina() to anon, authenticated;
