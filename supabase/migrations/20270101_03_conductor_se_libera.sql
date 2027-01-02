-- El conductor se libera solo de un envío que no se puede completar: dice el motivo y se le avisa a la tienda, al cliente y a la administración
create or replace function public.driver_free_trip(p_trip bigint, p_reason text) returns public.trips language plpgsql security definer set search_path to '' as $f$
declare v_uid uuid := (select auth.uid()); t public.trips; o public.orders; b public.businesses; v_was text; v_why text := left(regexp_replace(trim(coalesce(p_reason, '')), '\s+', ' ', 'g'), 140); v_n text; v_far text := ''; d public.drivers; v_km numeric; a record;
begin
  select * into t from public.trips where id = p_trip and driver_id = v_uid for update;
  if not found then raise exception 'Viaje no encontrado.'; end if;
  if t.service <> 'envio' or t.status not in ('llego', 'en_viaje') then raise exception 'Este viaje no se puede liberar desde aquí.'; end if;
  if length(v_why) < 5 then raise exception 'Escribe qué pasó.'; end if;
  if coalesce(case when t.status = 'llego' then t.arrived_at else t.started_at end, now()) > now() - interval '5 minutes' then
    raise exception 'Espera 5 minutos antes de liberarte.';
  end if;
  if (select count(*) from public.trips x where x.driver_id = v_uid and x.cancelled_by = 'conductor' and x.cancelled_at > now() - interval '24 hours') >= 3 then
    raise exception 'Ya cancelaste 3 viajes hoy. Escríbele a MachiGo.';
  end if;
  v_was := t.status;
  -- Con el pedido encima solo una vez al día, y la administración ve a qué distancia del cliente estaba (para que nadie entregue y se libere)
  if v_was = 'en_viaje' then
    if exists (select 1 from public.trips x where x.driver_id = v_uid and x.cancelled_by = 'conductor' and x.started_at is not null and x.cancelled_at > now() - interval '24 hours') then
      raise exception 'Ya devolviste un envío hoy. Escríbele a MachiGo para resolver este.';
    end if;
    select * into d from public.drivers where id = v_uid;
    if d.lat is not null and t.dest_lat is not null then
      v_km := 111.2 * sqrt(power(d.lat - t.dest_lat, 2) + power((d.lng - t.dest_lng) * cos(radians(t.dest_lat)), 2));
      v_far := case when v_km < 0.15 then ' 🚩 Estaba en el punto de entrega: pregúntale al cliente si lo recibió.' else ' Estaba a ' || replace(to_char(v_km, 'FM990.0'), '.', ',') || ' km del cliente. Confirma con el cliente que no lo recibió.' end;
    end if;
  end if;
  select * into o from public.orders where trip_id = t.id;
  update public.trips set status = 'cancelado', cancelled_by = 'conductor', cancelled_by_uid = v_uid, cancelled_at = now(), cancel_reason = v_why where id = t.id returning * into t;
  v_n := coalesce((select split_part(full_name, ' ', 1) from public.profiles where id = v_uid), 'El conductor');
  if o.id is not null then
    select * into b from public.businesses where id = o.business_id;
    if b.owner_id is not null then
      perform private.tell(b.owner_id, case when v_was = 'en_viaje' then '↩️ ' || v_n || ' te devuelve el pedido #' || o.id else '⚠️ ' || v_n || ' no llevará el pedido #' || o.id end, 'Motivo: ' || v_why, './?v=biz', 'order-' || o.id);
    end if;
  end if;
  for a in select id from public.profiles where role = 'admin' and id <> v_uid and id is distinct from b.owner_id loop
    perform private.tell(a.id, '⚠️ ' || v_n || ' se liberó del ' || case when o.id is null then 'envío #' || t.id else 'pedido #' || o.id || ' de ' || left(b.name, 40) end, 'Motivo: ' || v_why || '.' || v_far, './?v=a', 'free-' || t.id);
  end loop;
  return t;
end $f$;
revoke all on function public.driver_free_trip(bigint, text) from public, anon;
grant execute on function public.driver_free_trip(bigint, text) to authenticated;
