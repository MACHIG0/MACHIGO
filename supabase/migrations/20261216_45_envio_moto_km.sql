-- Envíos en moto por kilómetro: $0.80 + $0.30/km, mínimo $1.20, sin recargo nocturno.
-- Aplica a envíos normales y al delivery de la Vitrina. Los cupones siguen aplicando.
-- Reemplaza el precio fijo de la migración 44. Si envio_moto_per_km es NULL, se cobra como un viaje.
alter table public.app_settings add column if not exists envio_moto_base numeric(6,2) default 0.80;
alter table public.app_settings add column if not exists envio_moto_per_km numeric(6,2) default 0.30;
alter table public.app_settings add column if not exists envio_moto_min numeric(6,2) default 1.20;
update public.app_settings set envio_moto_base = 0.80, envio_moto_per_km = 0.30, envio_moto_min = 1.20 where id = 1;
update public.app_settings set envio_moto_price = null where id = 1; -- ya no se usa

CREATE OR REPLACE FUNCTION private.calc_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_dest_lat double precision, p_dest_lng double precision, p_code text, p_user uuid, p_service text DEFAULT 'viaje'::text, p_skip_order bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  f public.fares; s public.app_settings; c public.coupons;
  v_km numeric; v_price numeric; v_night boolean; v_disc numeric := 0; v_err text; v_flat boolean := false;
begin
  select * into f from public.fares where vehicle_type = p_vehicle;
  if not found then raise exception 'Tipo de vehículo no válido.'; end if;
  select * into s from public.app_settings where id = 1;
  v_km := private.distance_km(p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng);
  if p_service = 'envio' and p_vehicle = 'moto' and s.envio_moto_per_km is not null then
    v_flat := true; v_price := greatest(s.envio_moto_min, s.envio_moto_base + s.envio_moto_per_km * v_km);
  elsif f.short_km is not null then
    v_price := case when v_km <= f.short_km then f.short_price
                    when f.long_km is null or v_km <= f.long_km then f.long_price
                    else f.xlong_price end;
    if f.km_from is not null and v_km > f.km_from then
      v_price := greatest(coalesce(v_price, 0), f.per_km * v_km);
    end if;
  else
    v_price := greatest(f.minimum, f.base + f.per_km * v_km);
  end if;
  v_night := private.is_night(s) and not v_flat;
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
$function$;
