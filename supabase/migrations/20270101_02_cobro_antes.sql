-- Cobro antes de preparar (Zelle y Pago Móvil): la tienda confirma, el cliente paga en 15 minutos, la tienda ve el dinero y ahí sale el conductor.
-- Nace apagado: se enciende con app_settings.pay_first.
alter table public.app_settings add column if not exists pay_first boolean not null default false;
alter table public.orders add column if not exists pay_first boolean not null default false,
  add column if not exists pay_due timestamptz, add column if not exists pay_warn smallint not null default 0;
alter table public.trips add column if not exists hold text check (hold in ('tienda', 'pago', 'revisa', 'ok'));
create index if not exists orders_pay_wait on public.orders (pay_due) where pay_first and status = 'aceptado';

create or replace function private.order_pay_rules() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if tg_op = 'INSERT' then
    new.pay_first := new.pay_method in ('pago_movil', 'zelle') and coalesce((select s.pay_first from public.app_settings s where s.id = 1), false);
    return new;
  end if;
  if not new.pay_first then return new; end if;
  if new.pay_status is distinct from old.pay_status then
    if new.pay_status = 'reportado' and new.status = 'nuevo' then raise exception 'Espera que la tienda confirme que tiene tu pedido. Te avisamos para que pagues.'; end if;
    if new.pay_status = 'rechazado' then new.pay_due := now() + interval '15 minutes'; end if;
    new.pay_warn := 0; new.updated_at := now();
  end if;
  if new.status is distinct from old.status then
    if new.status = 'aceptado' and old.status = 'nuevo' then new.pay_due := now() + interval '15 minutes'; new.pay_warn := 0; end if;
    if new.status in ('listo', 'en_camino', 'entregado') and new.pay_status is distinct from 'confirmado' then
      raise exception 'Todavía no has confirmado el pago de este pedido. Revísalo antes de prepararlo.';
    end if;
  end if;
  return new;
end $f$;
drop trigger if exists orders_pay_rules on public.orders;
create trigger orders_pay_rules before insert or update of status, pay_status on public.orders for each row execute function private.order_pay_rules();

-- El conductor ve en qué va el pago y cuándo puede salir
create or replace function private.order_hold_sync() returns trigger language plpgsql security definer set search_path to '' as $f$
declare v_hold text; t public.trips;
begin
  if new.trip_id is null or new.status not in ('nuevo', 'aceptado') then return null; end if;
  v_hold := case when new.status = 'nuevo' then 'tienda' when new.pay_status = 'confirmado' then 'ok' when new.pay_status = 'reportado' then 'revisa' else 'pago' end;
  update public.trips set hold = v_hold where id = new.trip_id and hold is distinct from v_hold and status in ('buscando', 'aceptado', 'llego') returning * into t;
  if t.id is not null and v_hold = 'ok' and t.driver_id is not null and new.pay_status is distinct from old.pay_status then
    perform private.tell(t.driver_id, '🟢 ¡Ya puedes salir!', 'El pedido #' || new.id || ' ya está pagado y la tienda lo está preparando.', './?v=d', 'hold-' || new.id);
  end if;
  return null;
end $f$;
drop trigger if exists orders_hold on public.orders;
create trigger orders_hold after update of status, pay_status, trip_id on public.orders for each row when (new.pay_first) execute function private.order_hold_sync();

-- Si el conductor cambió mientras el cliente pagaba, el reloj empieza de nuevo
create or replace function private.trip_hold_clock() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  update public.orders set pay_due = now() + interval '15 minutes', pay_warn = 0 where trip_id = new.id and pay_first and status = 'aceptado' and coalesce(pay_status, 'rechazado') = 'rechazado';
  return null;
end $f$;
drop trigger if exists trips_hold_clock on public.trips;
create trigger trips_hold_clock after update of status on public.trips for each row
  when (new.status = 'aceptado' and old.status = 'buscando' and new.hold = 'pago') execute function private.trip_hold_clock();

create or replace function private.order_push() returns trigger language plpgsql security definer set search_path to '' as $f$
declare b public.businesses;
begin
  if tg_op = 'INSERT' then return null; end if;
  if new.status is distinct from old.status and new.status in ('aceptado', 'rechazado', 'listo', 'en_camino', 'entregado', 'cancelado') then
    if new.pay_first and new.status in ('aceptado', 'cancelado') then
      select * into b from public.businesses where id = new.business_id;
      if new.status = 'aceptado' then
        perform private.tell(new.customer_id, '🛍️ ¡' || left(b.name, 40) || ' sí lo tiene!', 'Paga $' || to_char(new.subtotal, 'FM999990.00') || ' en los próximos 15 minutos y lo preparan.', './?v=orders', 'order-' || new.id);
      elsif old.status = 'aceptado' and b.owner_id is not null then
        perform private.tell(b.owner_id, 'Pedido #' || new.id || ' cancelado', 'No lo prepares. ' || coalesce(new.cancel_reason, 'El cliente lo canceló.'), './?v=biz', 'order-' || new.id);
      end if;
    else
      perform private.call_push(jsonb_build_object('event', 'order_status', 'order', new.id));
    end if;
  end if;
  return null;
end $f$;

create or replace function public.biz_paid_outside(p_order bigint) returns public.orders language plpgsql security definer set search_path to '' as $f$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or not (private.owns_business(o.business_id) or private.is_admin()) then raise exception 'Este pedido no es de tu negocio.'; end if;
  if not o.pay_first or o.status <> 'aceptado' or o.pay_status = 'confirmado' then raise exception 'Ese cambio no es posible ahora.'; end if;
  update public.orders set pay_status = 'confirmado', pay_note = 'Pagó por fuera de la app', pay_at = coalesce(pay_at, now()) where id = o.id returning * into o;
  perform private.call_push(jsonb_build_object('event', 'order_pay', 'order', o.id));
  return o;
end $f$;
revoke all on function public.biz_paid_outside(bigint) from public, anon;
grant execute on function public.biz_paid_outside(bigint) to authenticated;
revoke all on function private.order_pay_rules(), private.order_hold_sync(), private.trip_hold_clock() from public, anon, authenticated;

create or replace function public.cancel_order(p_order bigint, p_reason text default null::text) returns void language plpgsql security definer set search_path to '' as $f$
declare v_trip bigint; v_why text := left(nullif(trim(p_reason), ''), 80);
begin
  update public.orders set status = 'cancelado', updated_at = now(), cancel_reason = v_why
   where id = p_order and customer_id = (select auth.uid())
     and (status = 'nuevo' or (pay_first and status = 'aceptado' and coalesce(pay_status, 'rechazado') = 'rechazado'))
  returning trip_id into v_trip;
  if not found then raise exception 'Este pedido ya no se puede cancelar desde aquí. Escríbele a la tienda.'; end if;
  if v_trip is not null then
    update public.trips set status = 'cancelado', cancelled_by = 'pasajero', cancelled_at = now(), cancel_reason = 'El cliente canceló el pedido'
     where id = v_trip and status in ('buscando', 'aceptado', 'llego');
  end if;
end $f$;

-- Cada minuto: recordar el pago, recordar a la tienda que confirme y cancelar lo que no se pagó (con 2 minutos de gracia por si la captura está subiendo)
create or replace function private.order_pay_tick() returns void language plpgsql security definer set search_path to '' as $f$
declare r record; a record;
begin
  for r in select o.*, b.name bn, b.owner_id, b.phone bp from public.orders o join public.businesses b on b.id = o.business_id
            where o.pay_first and o.status = 'aceptado' and o.pay_status is distinct from 'confirmado'
              and (o.pay_due < now() + interval '5 minutes' or o.pay_status = 'reportado') for update of o skip locked loop
    if r.pay_status = 'reportado' then
      if r.pay_warn < 2 and r.pay_at < now() - (case when r.pay_warn = 0 then interval '4 minutes' else interval '10 minutes' end) then
        update public.orders set pay_warn = r.pay_warn + 1 where id = r.id;
        if r.owner_id is not null then
          perform private.tell(r.owner_id, '💸 ¿Te llegó el pago del pedido #' || r.id || '?', 'El cliente' || case when r.fulfillment = 'delivery' then ' y el conductor esperan' else ' espera' end || ' que lo confirmes. Mira tu cuenta y toca aquí.', './?v=biz', 'pay-' || r.id || '-' || r.pay_warn);
        end if;
        if r.pay_warn = 1 then
          for a in select id from public.profiles where role = 'admin' and id is distinct from r.owner_id loop
            perform private.tell(a.id, '📞 Llama a ' || left(r.bn, 40) || ': pago del pedido #' || r.id || ' sin confirmar', 'El cliente mandó la captura hace 10 minutos.' || coalesce(' Tel. ' || r.bp, ''), './?v=a', 'adm-pay-' || r.id);
          end loop;
        end if;
      end if;
    elsif r.pay_due < now() - interval '2 minutes' and (r.fulfillment <> 'delivery' or r.pay_due < now() - interval '45 minutes'
          or exists (select 1 from public.trips t where t.id = r.trip_id and t.driver_id is not null)) then
      update public.orders set status = 'cancelado', updated_at = now(), cancel_reason = 'Se acabó el tiempo para pagar' where id = r.id;
      update public.trips set status = 'cancelado', cancelled_by = 'negocio', cancelled_at = now(), cancel_reason = 'El cliente no pagó a tiempo'
       where id = r.trip_id and status in ('buscando', 'aceptado', 'llego');
      perform private.tell(r.customer_id, 'Se acabó el tiempo para pagar', 'Cancelamos tu pedido #' || r.id || '. Si ya pagaste, escríbele a la tienda desde Mis pedidos.', './?v=orders', 'order-' || r.id);
    elsif r.pay_warn = 0 and r.pay_due > now() then
      update public.orders set pay_warn = 1 where id = r.id;
      perform private.tell(r.customer_id, '⏰ Te quedan pocos minutos para pagar', 'Paga tu pedido de ' || left(r.bn, 40) || ' y manda la captura antes de que se cancele.', './?v=orders', 'order-' || r.id);
    end if;
  end loop;
end $f$;
revoke all on function private.order_pay_tick() from public, anon, authenticated;

-- El aviso de "¿ya está listo?" no aplica mientras se paga; y el conductor ve otra instrucción en el pedido
do $d$
declare d text;
begin
  d := pg_get_functiondef('private.order_late_check()'::regprocedure);
  if d not like '%pay_first%' then
    if position('where o.status = ''aceptado'' and o.late_for' in d) = 0 then raise exception 'order_late_check cambió'; end if;
    d := replace(d, 'where o.status = ''aceptado'' and o.late_for', 'where o.status = ''aceptado'' and not (o.pay_first and o.pay_status is distinct from ''confirmado'') and o.late_for');
    execute d;
  end if;
end $d$;
select cron.schedule('cobro-pedidos', '* * * * *', 'select private.order_pay_tick()');
