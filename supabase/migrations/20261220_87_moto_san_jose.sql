-- Motos también en San José de Perijá, Las Piedras y Los Chichíes (círculos que se tocan y cubren la carretera entre ellos).
update public.app_settings set moto_zones = moto_zones || '[
  {"name":"San José","lat":10.0137,"lng":-72.3950,"km":4},
  {"name":"Las Piedras","lat":10.0493,"lng":-72.4226,"km":4},
  {"name":"Los Chichíes","lat":10.0404,"lng":-72.4481,"km":3}]'::jsonb
where id = 1 and not moto_zones @> '[{"name":"San José"}]'::jsonb;

-- Mensaje de error sin nombrar solo Machiques y La Pastora
do $$ declare f text; begin
  foreach f in array array['private.trip_moto_zone()', 'private.order_moto_zone()'] loop
    execute replace(pg_get_functiondef(f::regprocedure), 'Fuera de Machiques y La Pastora', 'Fuera de las zonas de moto');
  end loop;
end $$;
