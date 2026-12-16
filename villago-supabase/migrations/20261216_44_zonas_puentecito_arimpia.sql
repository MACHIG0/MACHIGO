-- Motos también en Puentecito y Arimpia (al oeste de la Villa).
-- Esas zonas llevan "fuera": true: las motos pueden ir, pero el viaje
-- se sigue cobrando por kilómetro como "fuera de la Villa".

create or replace function private.in_villa(p_lat double precision, p_lng double precision)
returns boolean language sql stable security definer set search_path to ''
as $$
  select coalesce((
    select bool_or(2 * 6371 * asin(sqrt(
             power(sin(radians(p_lat - (z ->> 'lat')::float8) / 2), 2)
           + cos(radians(p_lat)) * cos(radians((z ->> 'lat')::float8)) * power(sin(radians(p_lng - (z ->> 'lng')::float8) / 2), 2)))
           <= (z ->> 'km')::float8)
      from public.app_settings s, jsonb_array_elements(s.moto_zones) z
     where s.id = 1 and not coalesce((z ->> 'fuera')::boolean, false)), true);
$$;
revoke all on function private.in_villa(double precision, double precision) from public, anon, authenticated;

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('private.calc_trip(text,double precision,double precision,double precision,double precision,text,uuid,text,bigint)'::regprocedure);
  n := replace(d, 'v_out := not (private.in_moto_zone(p_origin_lat, p_origin_lng) and private.in_moto_zone(p_dest_lat, p_dest_lng))',
                  'v_out := not (private.in_villa(p_origin_lat, p_origin_lng) and private.in_villa(p_dest_lat, p_dest_lng))');
  if n = d then raise exception 'calc_trip: no se encontró la línea de v_out'; end if;
  execute n;
end $$;

update public.app_settings
   set moto_zones = (select coalesce(jsonb_agg(z), '[]'::jsonb) from jsonb_array_elements(moto_zones) z
                      where z ->> 'name' not in ('Puentecito', 'Arimpia'))
                 || '[{"name":"Puentecito","lat":10.316,"lng":-72.368,"km":2,"fuera":true},
                      {"name":"Arimpia","lat":10.315,"lng":-72.392,"km":2,"fuera":true}]'::jsonb
 where id = 1;
