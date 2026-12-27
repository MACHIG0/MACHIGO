-- Pedidos en los que el repartidor compra con su dinero: puede escribirle por WhatsApp al cliente desde que acepta.
-- En los demás servicios el teléfono sigue privado hasta que el conductor marca que llegó.
create or replace function public.phones_of(p_ids uuid[])
returns table(id uuid, phone text)
language sql stable security definer set search_path to ''
as $function$
  select p.id, p.phone from public.profiles p
  where p.id = any(p_ids) and p.phone is not null and (
    p.id = (select auth.uid())
    or (select private.is_staff())
    or exists (select 1 from public.trips t where t.passenger_id = (select auth.uid()) and t.driver_id = p.id
               and t.status in ('aceptado', 'llego', 'en_viaje'))
    or exists (select 1 from public.trips t where t.driver_id = (select auth.uid()) and t.passenger_id = p.id
               and (t.status = 'llego' or (t.status in ('aceptado', 'en_viaje') and t.service = 'envio' and t.purchase_amount > 0)))
  );
$function$;
