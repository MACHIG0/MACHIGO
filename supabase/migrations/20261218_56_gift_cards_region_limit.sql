-- Gift cards: solo región USA (o Venezuela) y máximo 50 tarjetas visibles en el catálogo.
alter table public.gc_products alter column region set default 'USA';
update public.gc_products set region = 'USA' where region not in ('USA', 'Venezuela');
alter table public.gc_products add constraint gc_products_region_ok check (region in ('USA', 'Venezuela'));
create or replace function private.gc_max50() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.gc_products where active) > 50 then
    raise exception 'El catálogo admite máximo 50 tarjetas visibles. Oculta o borra alguna primero.';
  end if;
  return null;
end;
$$;
revoke execute on function private.gc_max50() from public, anon, authenticated;
create constraint trigger gc_products_max50 after insert or update of active on public.gc_products
  for each row execute function private.gc_max50();
