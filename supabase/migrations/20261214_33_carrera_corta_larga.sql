-- Tarifa por carrera corta / carrera larga (la usa VillaGo).
-- Si short_km tiene valor: hasta short_km se cobra short_price, más lejos long_price.
-- Si short_km es null se sigue cobrando base + por km (MachiGo).
-- El recargo nocturno, los cupones y la comisión se aplican igual que antes.

alter table public.fares add column if not exists short_km numeric;
alter table public.fares add column if not exists short_price numeric;
alter table public.fares add column if not exists long_price numeric;
alter table public.fares drop constraint if exists fares_tramos_ok;
alter table public.fares add constraint fares_tramos_ok check (
  short_km is null or (short_km > 0 and short_price >= 0 and long_price >= 0));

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
    v_price := case when v_km <= f.short_km then f.short_price else f.long_price end;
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
