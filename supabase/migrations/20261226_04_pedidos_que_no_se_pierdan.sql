-- Pedidos que no se pierdan: recordatorios rápidos a la tienda, motivo al cancelar y horario respetado
alter table public.orders add column late_n smallint not null default 0, add column late_at timestamptz,
  add column cancel_reason text check (char_length(cancel_reason) <= 80);

-- ¿Abierto ahora? según el horario de la tienda (null = no puso horario)
create function private.biz_open(b public.businesses) returns boolean
language plpgsql stable set search_path = '' as $$
declare h jsonb := b.hours; n timestamp := now() at time zone 'America/Caracas'; t text := to_char(now() at time zone 'America/Caracas', 'HH24:MI');
  d int := extract(dow from now() at time zone 'America/Caracas'); o text; c text;
begin
  if b.closed_now then return false; end if;
  if jsonb_typeof(h -> 'd') is distinct from 'array' or h ->> 'o' is null or h ->> 'c' is null then return null; end if;
  o := h ->> 'o'; c := h ->> 'c';
  if c > o then return h -> 'd' @> to_jsonb(d) and t >= o and t < c; end if;
  return (h -> 'd' @> to_jsonb(d) and t >= o) or (h -> 'd' @> to_jsonb((d + 6) % 7) and t < c);
end $$;

-- Sin confirmar: avisa a la tienda a los 2, 4, 7 y 12 minutos (solo si está abierta).
-- Al admin: a los 4 minutos, o a los 2 si la tienda no tiene notificaciones, para que la llame.
create or replace function private.order_late_check()
returns void language plpgsql security definer set search_path = '' as $$
declare r record; v_push boolean; a record; v_min int;
begin
  for r in
    select o.id, o.late_n, o.customer_name, o.items_count, o.subtotal, o.updated_at, b.name, b.phone, b.owner_id
      from public.orders o join public.businesses b on b.id = o.business_id
     where o.status = 'nuevo' and o.items_count > 0 and o.late_n < 4 and o.created_at > now() - interval '3 days'
       and coalesce(o.late_at, o.updated_at) < now() - (array[2, 2, 3, 5])[o.late_n + 1] * interval '1 minute'
       and private.biz_open(b) is not false
       and (o.fulfillment <> 'delivery' or exists (select 1 from public.trips t where t.id = o.trip_id and t.driver_id is not null))
     for update of o skip locked
  loop
    update public.orders set late_n = r.late_n + 1, late_at = now() where id = r.id;
    v_push := exists (select 1 from public.push_subscriptions s where s.user_id = r.owner_id);
    v_min := greatest(2, (extract(epoch from now() - r.updated_at) / 60)::int);
    if v_push then
      perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', r.owner_id, 'url', './?v=biz', 'tag', 'order-' || r.id || '-' || r.late_n,
        'title', '⏰ ' || coalesce(split_part(r.customer_name, ' ', 1), 'Un cliente') || ' espera que aceptes su pedido',
        'body', 'Pedido #' || r.id || ' · ' || r.items_count || case when r.items_count = 1 then ' producto' else ' productos' end || ' · $' || to_char(r.subtotal, 'FM999990.00') || '. Toca para aceptarlo antes de que cancele.'));
    end if;
    if r.late_n = 1 or (r.late_n = 0 and not v_push) then
      for a in select id from public.profiles where role = 'admin' and id is distinct from r.owner_id loop
        perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', a.id, 'url', './?v=a', 'tag', 'adm-late-' || r.id,
          'title', '📞 Llama a ' || r.name || ': pedido #' || r.id || ' sin aceptar',
          'body', 'Lleva ' || v_min || ' min esperando.' || case when v_push then '' else ' Esta tienda NO tiene las notificaciones activadas.' end || coalesce(' Tel. ' || r.phone, '')));
      end loop;
    end if;
  end loop;
  -- Aceptado hace 15 min y todavía sin estar listo (como antes)
  for r in
    update public.orders o set late_for = o.status
     where o.status = 'aceptado' and o.late_for is distinct from o.status
       and o.items_count > 0 and o.updated_at < now() - interval '15 minutes' and o.created_at > now() - interval '1 day'
    returning o.id
  loop
    perform private.call_push(jsonb_build_object('event', 'order_late', 'order', r.id));
  end loop;
end $$;

-- Cancelar diciendo por qué
drop function public.cancel_order(bigint);
create function public.cancel_order(p_order bigint, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_trip bigint; v_why text := left(nullif(trim(p_reason), ''), 80);
begin
  update public.orders set status = 'cancelado', updated_at = now(), cancel_reason = v_why
   where id = p_order and customer_id = (select auth.uid()) and status = 'nuevo'
  returning trip_id into v_trip;
  if not found then raise exception 'Solo puedes cancelar mientras el negocio no lo haya aceptado.'; end if;
  if v_trip is not null then
    update public.trips set status = 'cancelado', cancelled_by = 'pasajero', cancelled_at = now(), cancel_reason = 'El cliente canceló el pedido'
     where id = v_trip and status in ('buscando', 'aceptado', 'llego');
  end if;
end $$;
revoke all on function public.cancel_order(bigint, text) from public, anon;
grant execute on function public.cancel_order(bigint, text) to authenticated;

-- Con la tienda cerrada por horario no se manda un conductor en vano; para retirar sí se puede dejar el pedido
do $do$
declare f text := pg_get_functiondef('public.place_order(bigint,jsonb,text,text,double precision,double precision,text,text,text,text,text,text)'::regprocedure); g text;
begin
  g := replace(f, 'if p_dest_lat is null or p_dest_lng is null then raise',
    'if private.biz_open(b) is false then raise exception ''El negocio está cerrado a esta hora. Pide con delivery cuando abra.''; end if;' || chr(10) || '    if p_dest_lat is null or p_dest_lng is null then raise');
  if g = f then raise exception 'place_order cambió'; end if;
  execute g;
end $do$;

-- Para el admin: tiendas que reciben pedidos pero no tienen avisos, y qué pasó con los pedidos perdidos
create function public.orders_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'Solo el administrador puede ver esto.'; end if;
  return jsonb_build_object(
    'nopush', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'phone', b.phone) order by b.name) from public.businesses b
      where b.status = 'activo' and not b.is_mall and b.owner_id is not null and private.biz_full(b)
        and not exists (select 1 from public.push_subscriptions s where s.user_id = b.owner_id)), '[]'::jsonb),
    'full', (select count(*) from public.businesses b where b.status = 'activo' and not b.is_mall and b.owner_id is not null and private.biz_full(b)),
    'n', (select count(*) from public.orders where created_at > now() - interval '30 days' and items_count > 0),
    'ok', (select count(*) from public.orders where created_at > now() - interval '30 days' and status = 'entregado'),
    'lost', coalesce((select jsonb_agg(x order by x.at desc) from (
      select o.id, b.name, o.status, o.created_at at, round(extract(epoch from o.updated_at - o.created_at) / 60) mins,
        coalesce(o.cancel_reason, o.reject_reason) why, o.trip_id is not null and exists (select 1 from public.trips t where t.id = o.trip_id and t.driver_id is not null) drv
      from public.orders o join public.businesses b on b.id = o.business_id
      where o.created_at > now() - interval '30 days' and o.status in ('cancelado', 'rechazado') order by o.created_at desc limit 10) x), '[]'::jsonb));
end $$;
revoke all on function public.orders_health() from public, anon;
grant execute on function public.orders_health() to authenticated;
revoke all on function private.biz_open(public.businesses) from public, anon, authenticated;
