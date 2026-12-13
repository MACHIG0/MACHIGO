-- MachiGo · Vitrina: pedidos con delivery pagados en efectivo.
-- El repartidor paga los productos en el negocio y se los cobra al cliente al entregar (como un envío con compra).
create or replace function private.dispatch_order(p_order bigint)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  o public.orders; b public.businesses; p public.profiles; q jsonb; t public.trips;
begin
  select * into o from public.orders where id = p_order;
  select * into b from public.businesses where id = o.business_id;
  select * into p from public.profiles where id = o.customer_id;
  q := private.calc_trip(o.vehicle, b.lat, b.lng, o.dest_lat, o.dest_lng, null, o.customer_id);
  begin
    insert into public.trips (passenger_id, vehicle_type, origin_lat, origin_lng, origin_label,
      dest_lat, dest_lng, dest_label, distance_km, price, discount, total, commission, bs_rate,
      payment_method, service, pkg_kind, pkg_desc, recipient_name, recipient_phone, notes, purchase_amount)
    values (o.customer_id, o.vehicle, b.lat, b.lng, left(b.name || coalesce(' · ' || b.address, ''), 120),
      o.dest_lat, o.dest_lng, o.dest_label, greatest((q ->> 'distance_km')::numeric, 0.1),
      (q ->> 'price')::numeric, 0, (q ->> 'price')::numeric, (q ->> 'commission')::numeric, (q ->> 'bs_rate')::numeric,
      o.delivery_pay, 'envio',
      case b.category when 'comida' then 'comida' when 'ropa' then 'ropa' when 'calzado' then 'ropa' else 'paquete' end,
      left('Pedido #' || o.id || ' de ' || b.name || ' (' || o.items_count || ' producto' || case when o.items_count = 1 then '' else 's' end || case when o.pay_method = 'pago_movil' then ', ya pagado al negocio)' else '). Paga ' || to_char(o.subtotal, 'FM999990.00') || ' $ en el negocio y cóbraselo al cliente' end, 200),
      left(p.full_name, 80), coalesce(o.customer_phone, regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g')),
      o.notes, case when o.pay_method <> 'pago_movil' then o.subtotal end)
    returning * into t;
  exception when unique_violation then
    raise exception 'El cliente tiene otro servicio MachiGo activo. Intenta de nuevo en unos minutos.';
  end;
  update public.orders set trip_id = t.id, status = 'en_camino', updated_at = now() where id = o.id;
  return t.id;
end;
$$;
revoke execute on function private.dispatch_order(bigint) from public, anon, authenticated;
