-- El cliente le pagó también el delivery al negocio (Pago Móvil/Zelle): el negocio lo marca
-- y el conductor ve "No le cobres al cliente: el negocio te paga el delivery al recoger".
alter table public.orders add column if not exists delivery_prepaid boolean not null default false;
alter table public.trips add column if not exists biz_pays boolean not null default false;

create or replace function public.biz_delivery_prepaid(p_order bigint, p_on boolean)
returns public.orders language plpgsql security definer set search_path = ''
as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or not (private.owns_business(o.business_id) or private.is_admin()) then raise exception 'Este pedido no es de tu negocio.'; end if;
  if o.fulfillment <> 'delivery' or o.pay_method not in ('pago_movil', 'zelle') then raise exception 'Esto es solo para pedidos con delivery pagados por Pago Móvil o Zelle.'; end if;
  if o.status in ('entregado', 'cancelado', 'rechazado') then raise exception 'Este pedido ya terminó.'; end if;
  if o.trip_id is not null and exists (select 1 from public.trips t where t.id = o.trip_id and t.status = 'en_viaje') then
    raise exception 'El conductor ya salió con el pedido. Llámalo y díselo.';
  end if;
  update public.orders set delivery_prepaid = coalesce(p_on, false), updated_at = now() where id = o.id returning * into o;
  if o.trip_id is not null then
    update public.trips set biz_pays = o.delivery_prepaid where id = o.trip_id and status not in ('completado', 'cancelado');
  end if;
  return o;
end;
$$;
revoke execute on function public.biz_delivery_prepaid(bigint, boolean) from public, anon;
grant execute on function public.biz_delivery_prepaid(bigint, boolean) to authenticated;

-- Cuando el pedido recibe su viaje, el viaje hereda la marca
create or replace function private.order_trip_prepaid()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.trip_id is not null and new.trip_id is distinct from old.trip_id then
    update public.trips set biz_pays = new.delivery_prepaid where id = new.trip_id;
  end if;
  return new;
end;
$$;
revoke execute on function private.order_trip_prepaid() from public, anon, authenticated;
drop trigger if exists order_trip_prepaid on public.orders;
create trigger order_trip_prepaid after update of trip_id on public.orders
  for each row execute function private.order_trip_prepaid();
