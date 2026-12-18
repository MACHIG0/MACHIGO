-- Avisos push de gift cards: al admin cuando entra un pedido, al cliente cuando se entrega o rechaza.
create or replace function private.gc_push()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.call_push(jsonb_build_object('event', 'gc_new', 'gc', new.id));
  elsif new.status is distinct from old.status and new.status in ('entregado', 'rechazado') then
    perform private.call_push(jsonb_build_object('event', 'gc_status', 'gc', new.id));
  end if;
  return null;
end;
$$;
revoke execute on function private.gc_push() from public, anon, authenticated;
drop trigger if exists gc_orders_push on public.gc_orders;
create trigger gc_orders_push after insert or update of status on public.gc_orders
  for each row execute function private.gc_push();
grant select (id, ref, user_id, brand, label, amount_bs, method, status) on public.gc_orders to service_role;
