do $$ begin
  if exists (select 1 from gc_orders o join gc_products p on p.id = o.product_id where p.brand = 'App Store (Apple)') then
    raise exception 'Hay pedidos de App Store; no se borra.';
  end if;
end $$;
delete from gc_codes where product_id in (select id from gc_products where brand = 'App Store (Apple)');
delete from gc_products where brand = 'App Store (Apple)';
