-- Vitrina: el negocio escanea el QR del conductor que está en el local y el pedido le llega a él primero.
-- El delivery lo sigue pagando el cliente (el viaje queda a su nombre, igual que antes).

drop function if exists private.dispatch_order(bigint);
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
      biz_pays, requested_driver)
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
      o.delivery_prepaid, p_driver)
    returning * into t;
  exception when unique_violation then
    raise exception 'Ya tienes otro servicio VillaGo activo. Termínalo o cancélalo antes de pedir con delivery.';
  end;
  update public.orders set trip_id = t.id, updated_at = now(),
    status = case when status = 'listo' then 'en_camino' else status end where id = o.id;
  return t.id;
end;
$$;
revoke execute on function private.dispatch_order(bigint, uuid) from public, anon, authenticated;

drop function if exists public.biz_order_update(bigint, text, text);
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
    raise exception 'El conductor de VillaGo marcará la entrega.';
  else
    update public.orders set status = p_status, updated_at = now() where id = o.id;
  end if;
  select * into o from public.orders where id = p_order;
  return o;
end;
$$;
revoke execute on function public.biz_order_update(bigint, text, text, uuid) from public, anon;
grant execute on function public.biz_order_update(bigint, text, text, uuid) to authenticated;

-- Pasar el pedido a todos los conductores (negocio, admin o el cliente)
create or replace function public.release_order_driver(p_order bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare o public.orders; t public.trips;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or not (private.owns_business(o.business_id) or private.is_admin() or o.customer_id = (select auth.uid())) then
    raise exception 'Este pedido no es de tu negocio.';
  end if;
  update public.trips set requested_driver = null
   where id = o.trip_id and status = 'buscando' and requested_driver is not null
  returning * into t;
  if t.id is not null then perform private.call_push(jsonb_build_object('event', 'new_trip', 'trip', t.id)); end if;
end;
$$;
revoke execute on function public.release_order_driver(bigint) from public, anon;
grant execute on function public.release_order_driver(bigint) to authenticated;
