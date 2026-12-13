-- Cancelación con ventana de 30 segundos.
-- El cliente puede cancelar libremente (sin puntos) durante los primeros 30 s
-- después de pedir. Luego ya no puede echarse para atrás.
-- Única excepción: si nadie aceptó en 10 minutos, puede retirar la búsqueda (sin puntos).
-- (Se dan 5 s de gracia en el servidor por la demora de la conexión.)

create or replace function private.cancel_status(p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with c as (
    select t.cancelled_at,
           case when t.cancelled_at <= t.created_at + interval '35 seconds' then 0   -- dentro de los 30 s: libre
                when t.accepted_at is null and t.cancelled_at >= t.created_at + interval '10 minutes' then 0  -- nadie aceptó
                when t.accepted_at is not null then 2 else 1 end as w
      from public.trips t
     where t.passenger_id = p_uid and t.cancelled_by = 'pasajero'
       and t.cancelled_at > now() - interval '24 hours'
       and t.cancelled_at > coalesce((select p.cancel_reset_at from public.profiles p where p.id = p_uid), '-infinity')
  ), r as (
    select cancelled_at, sum(w) over (order by cancelled_at desc) as acc from c where w > 0
  )
  select jsonb_build_object(
    'points', coalesce((select sum(w) from c), 0),
    'limit', 3,
    'blocked_until', (select max(cancelled_at) + interval '24 hours' from r where acc >= 3)
  );
$$;

create or replace function public.cancel_trip(p_trip bigint, p_reason text default null)
returns public.trips language plpgsql security definer set search_path = '' as $function$
declare
  v_uid uuid := (select auth.uid());
  t public.trips;
begin
  select * into t from public.trips where id = p_trip for update;
  if not found then
    raise exception 'Viaje no encontrado.';
  end if;
  if t.passenger_id = v_uid and t.status in ('buscando', 'aceptado', 'llego') then
    if now() <= t.created_at + interval '35 seconds' then
      null; -- dentro de la ventana: cancela libre
    elsif t.status = 'buscando' and now() >= t.created_at + interval '10 minutes' then
      null; -- nadie aceptó en 10 minutos
    else
      raise exception 'Ya pasaron los 30 segundos para cancelar. Tu pedido sigue en marcha; si hay un problema, llama a tu conductor o escríbele a MachiGo.';
    end if;
    update public.trips set status = 'cancelado', cancelled_by = 'pasajero', cancelled_at = now(),
      cancel_reason = nullif(left(trim(p_reason), 80), '')
    where id = p_trip returning * into t;
  elsif t.driver_id = v_uid and t.status in ('aceptado', 'llego') then
    update public.trips set status = 'buscando', driver_id = null, accepted_at = null, arrived_at = null
    where id = p_trip returning * into t;
  elsif private.is_admin() and t.status not in ('completado', 'cancelado') then
    update public.trips set status = 'cancelado', cancelled_by = 'admin', cancelled_at = now()
    where id = p_trip returning * into t;
  else
    raise exception 'Este viaje ya no se puede cancelar.';
  end if;
  return t;
end;
$function$;
revoke all on function public.cancel_trip(bigint, text) from public, anon;
grant execute on function public.cancel_trip(bigint, text) to authenticated;
