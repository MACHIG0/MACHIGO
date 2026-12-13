-- Los cupones los paga MachiGo, no el conductor.
-- Antes: comisión = 15% del precio YA rebajado, y el conductor perdía casi todo el descuento.
-- Ahora: comisión = 15% del precio normal − descuento. El conductor gana lo mismo de siempre;
-- si el descuento es mayor que la comisión, la comisión queda negativa: MachiGo le queda
-- debiendo esa diferencia y se le descuenta de sus próximas comisiones (saldo a favor).

create or replace function private.calc_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision, p_code text, p_user uuid)
returns jsonb
language plpgsql
stable security definer
set search_path to ''
as $function$
declare
  f public.fares;
  s public.app_settings;
  c public.coupons;
  v_km numeric;
  v_price numeric;
  v_disc numeric := 0;
  v_err text;
begin
  select * into f from public.fares where vehicle_type = p_vehicle;
  if not found then
    raise exception 'Tipo de vehículo no válido.';
  end if;
  select * into s from public.app_settings where id = 1;
  v_km := private.distance_km(p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng);
  v_price := round(greatest(f.minimum, f.base + f.per_km * v_km), 2);
  if coalesce(trim(p_code), '') <> '' then
    begin
      c := private.check_coupon(p_code, p_vehicle, p_user);
      v_disc := round(least(v_price,
                  case when c.discount_type = 'pct' then v_price * c.value / 100 else c.value end), 2);
    exception when others then
      v_err := sqlerrm;
      c := null;
    end;
  end if;
  return jsonb_build_object(
    'distance_km', v_km,
    'price', v_price,
    'discount', v_disc,
    'total', v_price - v_disc,
    'commission', round(v_price * s.commission_pct / 100, 2) - v_disc,
    'bs_rate', s.bs_rate,
    'total_bs', round((v_price - v_disc) * s.bs_rate, 2),
    'coupon_id', c.id,
    'coupon_code', c.code,
    'coupon_error', v_err
  );
end;
$function$;

-- Saldo de cada conductor: ahora también dice cuánto le debe MachiGo (credit)
drop function if exists public.driver_balances();
create function public.driver_balances()
returns table(driver_id uuid, earned numeric, paid numeric, pending numeric, debt numeric, credit numeric)
language sql
stable security definer
set search_path to ''
as $function$
  select d.id, x.earned, x.paid,
    coalesce((select sum(amount) from public.commission_payments p where p.driver_id = d.id and p.status = 'reportado'), 0),
    greatest(0, x.earned - x.paid),
    greatest(0, x.paid - x.earned)
  from public.drivers d
  cross join lateral (select
    coalesce((select sum(commission) from public.trips t where t.driver_id = d.id and t.status = 'completado'), 0) as earned,
    coalesce((select sum(amount) from public.commission_payments p where p.driver_id = d.id and p.status = 'confirmado'), 0) as paid) x
  where d.id = (select auth.uid()) or private.is_admin();
$function$;
revoke all on function public.driver_balances() from public, anon;
grant execute on function public.driver_balances() to authenticated;

-- Cupón de bienvenida: 50% en el primer viaje (antes MACHIQUES10 con 15%; nadie lo había usado)
update public.coupons set code = 'MACHIQUES50', value = 50, discount_type = 'pct', first_trip_only = true,
  per_user_limit = 1, vehicle = 'all', active = true
where code = 'MACHIQUES10';
