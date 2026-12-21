-- Aplicada como "motos_sin_limite_zona": las motos ya no tienen límite de zona (viajes y delivery).
alter table public.trips disable trigger trips_moto_zone;
alter table public.orders disable trigger orders_moto_zone;
