-- Catálogo simple: solo Free Fire, Netflix, Disney+ y App Store (Apple).
do $$ begin
  if exists (select 1 from gc_orders o join gc_products p on p.id = o.product_id
             where p.brand not in ('Free Fire','Netflix','Apple','Disney+')) then
    raise exception 'Hay pedidos de marcas que se quitarían; no se borra nada.';
  end if;
end $$;
delete from gc_codes where product_id in (select id from gc_products where brand not in ('Free Fire','Netflix','Apple','Disney+'));
delete from gc_products where brand not in ('Free Fire','Netflix','Apple','Disney+');
update gc_products set brand = 'App Store (Apple)', sort = 30 + sort - 100 where brand = 'Apple';
update gc_products set sort = sort - 48 where brand = 'Free Fire';           -- 0..3
update gc_products set sort = sort - 10 + 10 where brand = 'Netflix';        -- 10,11
insert into gc_products (brand, label, region, emoji, color, image_url, sort, active)
select 'Disney+', v.l, 'USA', '🏰', '#113ccf', 'https://machig0.github.io/MACHIGO/app/img/gc/disney.jpg', v.s, false
from (values ('$25', 20), ('$50', 21)) v(l, s)
where not exists (select 1 from gc_products where brand = 'Disney+');
