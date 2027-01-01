-- El conductor solo podía pasar el viaje a otro. Si el pasajero ya no va (o no sale), ahora puede cerrarlo sin cobrar ni deber comisión.
create or replace function public.driver_cancel_trip(p_trip bigint, p_why text)
returns public.trips language plpgsql security definer set search_path to '' as $f$
declare v_uid uuid := (select auth.uid()); t public.trips;
begin
  select * into t from public.trips where id = p_trip and driver_id = v_uid for update;
  if not found then raise exception 'Viaje no encontrado.'; end if;
  if t.status not in ('aceptado', 'llego') then raise exception 'Este viaje ya no se puede cancelar.'; end if;
  if p_why not in ('no_va', 'no_sale') or p_why is null then raise exception 'Elige un motivo.'; end if;
  if exists (select 1 from public.orders o where o.trip_id = t.id) then
    raise exception 'Es el pedido de una tienda: pásalo a otro conductor.';
  end if;
  if p_why = 'no_sale' and (t.status <> 'llego' or t.arrived_at > now() - interval '5 minutes') then
    raise exception 'Espera 5 minutos desde que llegaste.';
  end if;
  if (select count(*) from public.trips x where x.driver_id = v_uid and x.cancelled_by = 'conductor' and x.cancelled_at > now() - interval '24 hours') >= 3 then
    raise exception 'Ya cancelaste 3 viajes hoy. Pásalo a otro conductor o escríbele a MachiGo.';
  end if;
  update public.trips set status = 'cancelado', cancelled_by = 'conductor', cancelled_by_uid = v_uid, cancelled_at = now(),
    cancel_reason = case p_why when 'no_va' then 'El pasajero dijo que ya no va' else 'El pasajero no salió' end
  where id = t.id returning * into t;
  return t;
end $f$;
revoke all on function public.driver_cancel_trip(bigint, text) from public, anon;
grant execute on function public.driver_cancel_trip(bigint, text) to authenticated;
