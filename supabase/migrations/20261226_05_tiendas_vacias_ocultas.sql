-- Cuántos productos disponibles tiene cada tienda. La app oculta de la Vitrina las que tienen 0;
-- vuelven a salir solas al cargar el primer producto.
alter table public.businesses add column items_n int not null default 0;
create function private.biz_items_count() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then
    update public.businesses b set items_n = (select count(*) from public.products p where p.business_id = b.id and p.available) where b.id = old.business_id;
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.business_id <> old.business_id) then
    update public.businesses b set items_n = (select count(*) from public.products p where p.business_id = b.id and p.available) where b.id = new.business_id;
  end if;
  return null;
end $$;
revoke all on function private.biz_items_count() from public, anon, authenticated;
create trigger products_items_count after insert or delete or update of available, business_id on public.products for each row execute function private.biz_items_count();
update public.businesses b set items_n = (select count(*) from public.products p where p.business_id = b.id and p.available);
