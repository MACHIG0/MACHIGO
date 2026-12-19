-- Nuevo flujo de delivery: el cliente asegura el conductor al pedir; luego paga; el negocio solo prepara y cobra sus productos.
alter table public.trips drop constraint if exists trips_cancelled_by_check;
alter table public.trips add constraint trips_cancelled_by_check check (cancelled_by = any (array['pasajero', 'conductor', 'admin', 'negocio']));

create or replace function private.dispatch_order(p_order bigint, p_driver uuid default null)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  o public.orders; b public.businesses; p public.profiles; q jsonb; t public.trips;
begin
  select * into o from public.orders where id = p_order;
  select * into b from public.businesses where id = o.business_id;
  select * into p from public.profiles where id = o.customer_id;
  if p_driver is not null and not exists (
    select 1 from public.drivers d where d.id = p_driver and d.status = 'aprobado' and d.online
      and d.vehicle_type = o.vehicle and d.id <> o.customer_id
      and not exists (select 1 from public.trips x where x.driver_id = d.id and x.status in ('aceptado', 'llego', 'en_viaje'))) then
    raise exception 'Ese conductor ya no está disponible. Elige otro o avisa a todos.';
  end if;
  q := private.calc_trip(o.vehicle, b.lat, b.lng, o.dest_lat, o.dest_lng, o.coupon_code, o.customer_id, 'envio', o.id);
  begin
    insert into public.trips (passenger_id, vehicle_type, origin_lat, origin_lng, origin_label,
      dest_lat, dest_lng, dest_label, distance_km, price, discount, total, commission, bs_rate, coupon_id,
      payment_method, service, pkg_kind, pkg_desc, recipient_name, recipient_phone, notes, purchase_amount,
      requested_driver, requested_until, biz_pays)
    values (o.customer_id, o.vehicle, b.lat, b.lng, left(b.name || coalesce(' · ' || b.address, ''), 120),
      o.dest_lat, o.dest_lng, o.dest_label, greatest((q ->> 'distance_km')::numeric, 0.1),
      (q ->> 'price')::numeric, (q ->> 'discount')::numeric, (q ->> 'total')::numeric, (q ->> 'commission')::numeric,
      (q ->> 'bs_rate')::numeric, (q ->> 'coupon_id')::bigint,
      o.delivery_pay, 'envio',
      case b.category when 'comida' then 'comida' when 'ropa' then 'ropa' when 'calzado' then 'ropa' else 'paquete' end,
      left('Pedido #' || o.id || ' de ' || b.name || ' (' || o.items_count || ' producto' || case when o.items_count = 1 then '' else 's' end || case when o.pay_method in ('pago_movil', 'zelle') then ', lo paga el cliente a la tienda)' else '). Paga ' || to_char(o.subtotal, 'FM999990.00') || ' $ en el negocio y cóbraselo al cliente' end
        || case when o.status <> 'listo' then '. Espera el aviso de que está listo para ir a buscarlo.' else '' end, 200),
      left(p.full_name, 80), coalesce(o.customer_phone, regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g')),
      o.notes, case when o.pay_method not in ('pago_movil', 'zelle') then o.subtotal end,
      p_driver, case when p_driver is not null then now() + interval '90 seconds' end, o.delivery_prepaid)
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes otro servicio MachiGo activo. Termínalo o cancélalo antes de pedir con delivery.';
  end;
  update public.orders set trip_id = t.id, updated_at = now(),
    status = case when status = 'listo' then 'en_camino' else status end where id = o.id;
  return t.id;
end;
$$;
revoke execute on function private.dispatch_order(bigint, uuid) from public, anon, authenticated;

drop trigger if exists orders_autodispatch on public.orders;
drop function if exists private.order_autodispatch();

-- Al negocio solo le llega el pedido con delivery cuando ya hay conductor
create or replace function private.order_new_push()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.items_count = 0 and new.items_count > 0 and new.fulfillment <> 'delivery' then
    perform private.call_push(jsonb_build_object('event', 'order_new', 'order', new.id));
  end if;
  return null;
end;
$$;

create or replace function private.order_from_trip()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare o public.orders;
begin
  select * into o from public.orders where trip_id = new.id;
  if o.id is null then return null; end if;
  if new.status = 'aceptado' and old.status = 'buscando' then
    update public.orders set updated_at = now() where id = o.id;
    if o.status = 'nuevo' then perform private.call_push(jsonb_build_object('event', 'order_new', 'order', o.id)); end if;
    if o.status = 'listo' then perform private.call_push(jsonb_build_object('event', 'order_ready', 'order', o.id)); end if;
  elsif new.status = 'en_viaje' then
    update public.orders set status = 'en_camino', updated_at = now() where id = o.id and status = 'listo';
  elsif new.status = 'completado' then
    update public.orders set status = 'entregado', updated_at = now() where id = o.id and status = 'en_camino';
  elsif new.status = 'cancelado' then
    if o.status = 'nuevo' then
      update public.orders set status = 'cancelado', trip_id = null, updated_at = now() where id = o.id;
    elsif o.status in ('aceptado', 'listo', 'en_camino') then
      update public.orders set status = case when o.status = 'en_camino' then 'listo' else o.status end, trip_id = null, updated_at = now() where id = o.id;
    end if;
  end if;
  return null;
end;
$$;
drop trigger if exists trips_orders on public.trips;
create trigger trips_orders after update of status on public.trips
  for each row when (new.status in ('aceptado', 'en_viaje', 'completado', 'cancelado')) execute function private.order_from_trip();

-- El conductor no sale con el pedido hasta que la tienda lo marque listo
create or replace function public.advance_trip(p_trip bigint, p_status text)
returns public.trips language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  t public.trips;
begin
  select * into t from public.trips where id = p_trip and driver_id = v_uid for update;
  if not found then
    raise exception 'Viaje no encontrado.';
  end if;
  if not ((t.status = 'aceptado' and p_status = 'llego')
       or (t.status = 'llego' and p_status = 'en_viaje')
       or (t.status = 'en_viaje' and p_status = 'completado')) then
    raise exception 'No se puede pasar de % a %.', t.status, p_status;
  end if;
  if p_status = 'en_viaje' and exists (select 1 from public.orders o where o.trip_id = t.id and o.status not in ('listo', 'en_camino')) then
    raise exception 'La tienda todavía no tiene listo el pedido. Te avisamos apenas lo marque.';
  end if;
  update public.trips set
    status = p_status,
    arrived_at   = case when p_status = 'llego' then now() else arrived_at end,
    started_at   = case when p_status = 'en_viaje' then now() else started_at end,
    completed_at = case when p_status = 'completado' then now() else completed_at end
  where id = p_trip
  returning * into t;
  if p_status = 'completado' and t.coupon_id is not null then
    insert into public.coupon_redemptions (coupon_id, trip_id, passenger_id)
    values (t.coupon_id, t.id, t.passenger_id) on conflict do nothing;
    update public.coupons set used_count = used_count + 1 where id = t.coupon_id;
  end if;
  return t;
end;
$$;

create or replace function public.biz_order_update(p_order bigint, p_status text, p_reason text default null, p_driver uuid default null)
returns public.orders language plpgsql security definer set search_path = ''
as $$
declare o public.orders; t public.trips;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or not (private.owns_business(o.business_id) or private.is_admin()) then raise exception 'Este pedido no es de tu negocio.'; end if;
  if not ((o.status = 'nuevo' and p_status in ('aceptado', 'rechazado'))
       or (o.status = 'aceptado' and p_status in ('listo', 'rechazado'))
       or (o.status = 'listo' and p_status in ('entregado', 'en_camino'))) then
    raise exception 'Ese cambio no es posible ahora.';
  end if;
  if o.trip_id is not null then select * into t from public.trips where id = o.trip_id; end if;
  if p_status = 'aceptado' and o.fulfillment = 'delivery' and (t.id is null or t.driver_id is null) then
    raise exception 'Espera: todavía ningún conductor aceptó el delivery de este pedido. Te avisamos.';
  end if;
  if p_status = 'rechazado' then
    update public.orders set status = 'rechazado', updated_at = now(), reject_reason = left(nullif(trim(p_reason), ''), 120) where id = o.id;
    if t.id is not null and t.status not in ('completado', 'cancelado', 'en_viaje') then
      update public.trips set status = 'cancelado', cancelled_by = 'negocio', cancelled_at = now(), cancel_reason = 'La tienda no pudo tomar el pedido'
       where id = t.id;
    end if;
  elsif o.fulfillment = 'delivery' and p_status in ('listo', 'en_camino') then
    if t.id is not null and t.status not in ('completado', 'cancelado') then
      update public.orders set status = 'listo', updated_at = now() where id = o.id;
      perform private.call_push(jsonb_build_object('event', 'order_ready', 'order', o.id));
    else
      update public.orders set status = 'listo', updated_at = now() where id = o.id;
      perform private.dispatch_order(o.id, p_driver);
    end if;
  elsif p_status = 'entregado' and o.fulfillment = 'delivery' then
    raise exception 'El conductor de MachiGo marcará la entrega.';
  else
    update public.orders set status = p_status, updated_at = now() where id = o.id;
  end if;
  select * into o from public.orders where id = p_order;
  return o;
end;
$$;

create or replace function public.cancel_order(p_order bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_trip bigint;
begin
  update public.orders set status = 'cancelado', updated_at = now()
   where id = p_order and customer_id = (select auth.uid()) and status = 'nuevo'
  returning trip_id into v_trip;
  if not found then raise exception 'Solo puedes cancelar mientras el negocio no lo haya aceptado.'; end if;
  if v_trip is not null then
    update public.trips set status = 'cancelado', cancelled_by = 'pasajero', cancelled_at = now(), cancel_reason = 'El cliente canceló el pedido'
     where id = v_trip and status in ('buscando', 'aceptado', 'llego');
  end if;
end;
$$;

-- Si el conductor se canceló, el cliente busca otro
create or replace function public.order_find_driver(p_order bigint, p_driver uuid default null)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.customer_id <> (select auth.uid()) then raise exception 'Pedido no encontrado.'; end if;
  if o.fulfillment <> 'delivery' or o.status not in ('nuevo', 'aceptado', 'listo') then raise exception 'Este pedido no necesita conductor.'; end if;
  if o.trip_id is not null and exists (select 1 from public.trips where id = o.trip_id and status not in ('completado', 'cancelado')) then
    raise exception 'Ya estamos buscando tu conductor.';
  end if;
  return private.dispatch_order(o.id, p_driver);
end;
$$;
revoke execute on function public.order_find_driver(bigint, uuid) from public, anon;
grant execute on function public.order_find_driver(bigint, uuid) to authenticated;

-- Quién lleva el pedido (para el cliente y la tienda)
create or replace function public.order_driver(p_order bigint)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('trip', t.id, 'status', t.status, 'total', t.total, 'name', pr.full_name, 'phone', pr.phone,
    'avatar', pr.avatar_url, 'plate', d.plate, 'vehicle', d.vehicle_type, 'desc', d.vehicle_desc,
    'photo', case when d.vehicle_photo_ok then d.vehicle_photo_url end, 'rating', d.rating, 'mins', extract(epoch from (now() - t.created_at))::int / 60)
  from public.orders o join public.trips t on t.id = o.trip_id
  left join public.drivers d on d.id = t.driver_id left join public.profiles pr on pr.id = t.driver_id
  where o.id = p_order and (o.customer_id = (select auth.uid()) or private.owns_business(o.business_id) or private.is_admin());
$$;
revoke execute on function public.order_driver(bigint) from public, anon;
grant execute on function public.order_driver(bigint) to authenticated;

-- Pedidos atrasados: no molestar a la tienda mientras se busca conductor
create or replace function private.order_late_check()
returns void language plpgsql security definer set search_path = ''
as $$
declare r record;
begin
  for r in
    update public.orders o set late_for = o.status
     where o.status in ('nuevo', 'aceptado') and o.late_for is distinct from o.status
       and o.items_count > 0 and o.updated_at < now() - interval '15 minutes' and o.created_at > now() - interval '1 day'
       and not (o.fulfillment = 'delivery' and o.status = 'nuevo'
                and not exists (select 1 from public.trips t where t.id = o.trip_id and t.driver_id is not null))
    returning o.id
  loop
    perform private.call_push(jsonb_build_object('event', 'order_late', 'order', r.id));
  end loop;
end;
$$;
