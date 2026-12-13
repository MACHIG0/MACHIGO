-- Tarifa nocturna: +20 % desde las 11:30 pm hasta las 5:00 am (hora de Venezuela).
-- Se configura en Admin → Tarifas.
alter table public.app_settings
  add column if not exists night_pct numeric not null default 20 check (night_pct between 0 and 200),
  add column if not exists night_from time not null default '23:30',
  add column if not exists night_to time not null default '05:00';

create or replace function private.is_night(s public.app_settings)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(s.night_pct, 0) > 0 and (
    case when s.night_from <= s.night_to
         then (now() at time zone 'America/Caracas')::time >= s.night_from and (now() at time zone 'America/Caracas')::time < s.night_to
         else (now() at time zone 'America/Caracas')::time >= s.night_from or (now() at time zone 'America/Caracas')::time < s.night_to end);
$$;

create or replace function private.calc_trip(p_vehicle text, p_origin_lat double precision, p_origin_lng double precision,
  p_dest_lat double precision, p_dest_lng double precision, p_code text, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare
  f public.fares;
  s public.app_settings;
  c public.coupons;
  v_km numeric;
  v_price numeric;
  v_night boolean;
  v_disc numeric := 0;
  v_err text;
begin
  select * into f from public.fares where vehicle_type = p_vehicle;
  if not found then
    raise exception 'Tipo de vehículo no válido.';
  end if;
  select * into s from public.app_settings where id = 1;
  v_km := private.distance_km(p_origin_lat, p_origin_lng, p_dest_lat, p_dest_lng);
  v_price := greatest(f.minimum, f.base + f.per_km * v_km);
  v_night := private.is_night(s);
  if v_night then
    v_price := v_price * (1 + s.night_pct / 100);
  end if;
  v_price := round(v_price, 2);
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
    'night', v_night,
    'night_pct', case when v_night then s.night_pct else 0 end,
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
