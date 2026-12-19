-- Las motos ya pueden salir de la Villa (viajes y delivery). Fuera de las zonas se sigue cobrando por km.
drop trigger if exists trips_moto_zone on public.trips;
drop trigger if exists orders_moto_zone on public.orders;
