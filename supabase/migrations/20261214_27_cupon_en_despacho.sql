-- MachiGo 27: al despachar un pedido con cupón, no contar ese mismo pedido como "cupón en uso".
drop function private.check_coupon(text, text, uuid, text);
drop function private.calc_trip(text, double precision, double precision, double precision, double precision, text, uuid, text);
create or replace function private.check_coupon(p_code text, p_vehicle text, p_user uuid, p_service text default 'viaje', p_skip_order bigint default null)
returns public.coupons language plpgsql stable security definer set search_path = ''
as $$
declare c public.coupons;
begin
  select * into c from public.coupons where code = upper(trim(p_code));
  if not found or not c.active or (c.owner_id is not null and c.owner_id <> p_user) then
    raise exception 'Ese cupón no existe o está pausado.';
  end if;
  if (c.expires_on is not null and c.expires_on < (now() at time zone 'America/Caracas')::date)
     or (c.expires_at is not null and c.expires_at < now()) then
    raise exception 'Ese cupón ya venció.';
  end if;
  if c.max_uses is not null and c.used_count >= c.max_uses then
    raise exception 'Ese cupón ya se agotó.';
  end if;
  if c.vehicle <> 'all' and c.vehicle <> p_vehicle then
    raise exception 'Ese cupón es solo para %.', c.vehicle;
  end if;
  if c.service <> 'all' and c.service <> coalesce(p_service, 'viaje') then
    raise exception '%', case when c.service = 'envio' then 'Ese cupón es solo para envíos y delivery.' else 'Ese cupón es solo para viajes.' end;
  end if;
  if c.first_trip_only and exists (
       select 1 from public.trips where passenger_id = p_user and status = 'completado') then
    raise exception 'Ese cupón es solo para el primer viaje.';
  end if;
  if (select count(*) from public.coupon_redemptions
      where coupon_id = c.id and passenger_id = p_user) >= c.per_user_limit then
    raise exception 'Ya usaste este cupón.';
  end if;
  -- Un cupón personal no puede estar puesto en dos servicios a la vez
  if c.owner_id is not null and (
       exists (select 1 from public.trips where coupon_id = c.id and status in ('buscando', 'aceptado', 'llego', 'en_viaje'))
       or exists (select 1 from public.orders where coupon_code = c.code and id is distinct from p_skip_order and status in ('nuevo', 'aceptado', 'listo'))) then
    raise exception 'Ese cupón ya está puesto en otro pedido en curso.';
  end if;
  return c;
end;
$$;

create or replace function private.calc_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision, p_code text, p_user uuid, p_service text default 'viaje', p_skip_order bigint default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  f public.fares; s public.app_settings; c public.coupons;
  v_km numeric; v_price numeric; v_night boolean; v_disc numeric := 0; v_err text;
begin
  select * into f from public.fares where vehicle_type = p_vehicle;
  if not found then raise exception 'Tipo de vehículo no válido.'; end if;
  select * into s from public.app_settings where id = 1;
  v_km := private.distance_km(p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng);
  v_price := greatest(f.minimum, f.base + f.per_km * v_km);
  v_night := private.is_night(s);
  if v_night then v_price := v_price * (1 + s.night_pct / 100); end if;
  v_price := round(v_price, 2);
  if coalesce(trim(p_code), '') <> '' then
    begin
      c := private.check_coupon(p_code, p_vehicle, p_user, p_service, p_skip_order);
      v_disc := round(least(v_price, case when c.discount_type = 'pct' then v_price * c.value / 100 else c.value end), 2);
    exception when others then
      v_err := sqlerrm; c := null;
    end;
  end if;
  return jsonb_build_object(
    'distance_km', v_km, 'price', v_price, 'night', v_night,
    'night_pct', case when v_night then s.night_pct else 0 end,
    'discount', v_disc, 'total', v_price - v_disc,
    'commission', round(v_price * s.commission_pct / 100, 2) - v_disc,
    'bs_rate', s.bs_rate, 'total_bs', round((v_price - v_disc) * s.bs_rate, 2),
    'coupon_id', c.id, 'coupon_code', c.code, 'coupon_error', v_err);
end;
$$;

create or replace function private.dispatch_order(p_order bigint)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  o public.orders; b public.businesses; p public.profiles; q jsonb; t public.trips;
begin
  select * into o from public.orders where id = p_order;
  select * into b from public.businesses where id = o.business_id;
  select * into p from public.profiles where id = o.customer_id;
  q := private.calc_trip(o.vehicle, b.lat, b.lng, o.dest_lat, o.dest_lng, o.coupon_code, o.customer_id, 'envio', o.id);
  begin
    insert into public.trips (passenger_id, vehicle_type, origin_lat, origin_lng, origin_label,
      dest_lat, dest_lng, dest_label, distance_km, price, discount, total, commission, bs_rate, coupon_id,
      payment_method, service, pkg_kind, pkg_desc, recipient_name, recipient_phone, notes, purchase_amount)
    values (o.customer_id, o.vehicle, b.lat, b.lng, left(b.name || coalesce(' · ' || b.address, ''), 120),
      o.dest_lat, o.dest_lng, o.dest_label, greatest((q ->> 'distance_km')::numeric, 0.1),
      (q ->> 'price')::numeric, (q ->> 'discount')::numeric, (q ->> 'total')::numeric, (q ->> 'commission')::numeric,
      (q ->> 'bs_rate')::numeric, (q ->> 'coupon_id')::bigint,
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

revoke execute on function private.check_coupon(text, text, uuid, text, bigint),
  private.calc_trip(text, double precision, double precision, double precision, double precision, text, uuid, text, bigint)
  from public, anon, authenticated;
