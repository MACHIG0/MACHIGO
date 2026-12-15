-- El pasajero puede cancelar después de los 30 segundos, pero tiene que explicar por qué.
--   * Primeros 30 s: libre, motivo opcional, sin puntos.
--   * Nadie aceptó en 10 min: retirar la búsqueda es libre.
--   * Cualquier otro momento antes de empezar el viaje (buscando, aceptado, llegó):
--     se permite con motivo obligatorio y suma puntos de cancelación como siempre
--     (private.cancel_status: 1 punto sin conductor, 2 con conductor; 3 puntos = pausa 24 h).
--   * Ya en viaje: no se cancela desde la app.
create or replace function public.cancel_trip(p_trip bigint, p_reason text default null)
returns public.trips language plpgsql security definer set search_path = '' as $function$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := nullif(left(regexp_replace(trim(coalesce(p_reason, '')), '\s+', ' ', 'g'), 200), '');
  t public.trips;
begin
  select * into t from public.trips where id = p_trip for update;
  if not found then
    raise exception 'Viaje no encontrado.';
  end if;
  if t.passenger_id = v_uid and t.status in ('buscando', 'aceptado', 'llego') then
    if now() <= t.created_at + interval '35 seconds' then
      null;
    elsif t.status = 'buscando' and now() >= t.created_at + interval '10 minutes' then
      null;
    elsif v_reason is null or length(v_reason) < 5 then
      raise exception 'Para cancelar después de los 30 segundos, cuéntanos por qué.';
    end if;
    update public.trips set status = 'cancelado', cancelled_by = 'pasajero', cancelled_at = now(),
      cancel_reason = v_reason
    where id = p_trip returning * into t;
  elsif t.driver_id = v_uid and t.status in ('aceptado', 'llego') then
    update public.trips set status = 'buscando', driver_id = null, accepted_at = null, arrived_at = null
    where id = p_trip returning * into t;
  elsif private.is_staff() and t.status not in ('completado', 'cancelado') then
    update public.trips set status = 'cancelado', cancelled_by = 'admin', cancelled_by_uid = v_uid, cancelled_at = now()
    where id = p_trip returning * into t;
  else
    raise exception 'Este viaje ya no se puede cancelar.';
  end if;
  return t;
end;
$function$;
