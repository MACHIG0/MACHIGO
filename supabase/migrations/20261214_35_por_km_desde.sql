-- VillaGo: desde km_from en adelante se cobra por km (per_km × km), nunca menos que el tramo anterior.
-- Si km_from es null no aplica.

alter table public.fares add column if not exists km_from numeric;
alter table public.fares drop constraint if exists fares_kmfrom_ok;
alter table public.fares add constraint fares_kmfrom_ok check (km_from is null or (short_km is not null and km_from > short_km));

create or replace function private.calc_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision, p_dest_lat double precision, p_dest_lng double precision, p_code text, p_user uuid, p_service text default 'viaje'::text, p_skip_order bigint default null::bigint)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $function$
declare
  f public.fares; s public.app_settings; c public.coupons;
  v_km numeric; v_price numeric; v_night boolean; v_disc numeric := 0; v_err text;
begin
  select * into f from public.fares where vehicle_type = p_vehicle;
  if not found then raise exception 'Tipo de vehículo no válido.'; end if;
  select * into s from public.app_settings where id = 1;
  v_km := private.distance_km(p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng);
  if f.short_km is not null then
    v_price := case when v_km <= f.short_km then f.short_price
                    when f.long_km is null or v_km <= f.long_km then f.long_price
                    else f.xlong_price end;
    if f.km_from is not null and v_km > f.km_from then
      v_price := greatest(coalesce(v_price, 0), f.per_km * v_km);
    end if;
  else
    v_price := greatest(f.minimum, f.base + f.per_km * v_km);
  end if;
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
$function$;
