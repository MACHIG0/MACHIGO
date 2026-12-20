-- 1) Motos también en Calle Larga (4,5 km: se toca con el círculo de San José).
update public.app_settings set moto_zones = moto_zones || '[{"name":"Calle Larga","lat":9.9412,"lng":-72.4212,"km":4.5}]'::jsonb
where id = 1 and not moto_zones @> '[{"name":"Calle Larga"}]'::jsonb;

-- 2) Pedido grande de la Vitrina: si el delivery va en moto, se le avisa al conductor que lleve a alguien que lo ayude.
--    Grande = desde N productos o desde $X (ajustable en Admin → Tarifas).
alter table public.app_settings
  add column big_order_items int not null default 10 check (big_order_items between 2 and 500),
  add column big_order_usd numeric(8,2) not null default 60 check (big_order_usd between 1 and 10000);
grant select (big_order_items, big_order_usd), update (big_order_items, big_order_usd) on public.app_settings to authenticated;

alter table public.trips add column big_load boolean not null default false;

create or replace function private.trip_big_load()
returns trigger language plpgsql security definer set search_path = '' as $$
declare o public.orders; s public.app_settings; oid bigint;
begin
  oid := nullif(substring(coalesce(new.pkg_desc, '') from '^Pedido #(\d+)'), '')::bigint;
  if new.service = 'envio' and new.vehicle_type = 'moto' and oid is not null then
    select * into o from public.orders where id = oid;
    select * into s from public.app_settings where id = 1;
    if o.id is not null then
      new.big_load := o.items_count >= s.big_order_items or o.subtotal >= s.big_order_usd;
    end if;
  end if;
  return new;
end $$;
create trigger trips_big_load before insert or update of pkg_desc, vehicle_type on public.trips
  for each row execute function private.trip_big_load();
