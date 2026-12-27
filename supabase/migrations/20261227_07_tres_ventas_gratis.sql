-- Las primeras N ventas ENTREGADAS por la app son gratis (sin fecha de vencimiento).
-- Al completar la última, la tienda tiene biz_grace_days días para activar su mensualidad.
alter table public.app_settings add column if not exists biz_free_sales int not null default 3 check (biz_free_sales between 1 and 50);
alter table public.app_settings add column if not exists biz_grace_days int not null default 3 check (biz_grace_days between 1 and 30);
alter table public.businesses add column if not exists free_left int check (free_left between 0 and 50);

-- El dueño no puede cambiar sus ventas gratis; toda tienda nueva empieza con las del ajuste
create or replace function private.business_guard() returns trigger language plpgsql set search_path to '' as $function$
begin
  if current_user = 'authenticated' and not private.is_admin() then
    if tg_op = 'INSERT' then
      new.owner_id := null; new.plan := 'gratis'; new.paid_until := null; new.trial_used := false; new.featured_until := null; new.free_left := null;
      new.rating := 0; new.rating_count := 0; new.pm_bank := null; new.pm_phone := null; new.pm_id := null; new.zelle_id := null; new.zelle_name := null;
    else
      new.owner_id := old.owner_id; new.plan := old.plan; new.paid_until := old.paid_until; new.trial_used := old.trial_used; new.free_left := old.free_left;
      new.featured_until := old.featured_until; new.rating := old.rating; new.rating_count := old.rating_count;
      if private.is_staff() and old.owner_id is distinct from (select auth.uid()) then
        if new.status is distinct from old.status and not ((old.status = 'pendiente' and new.status = 'activo') or new.status = 'suspendido') then
          new.status := old.status;
        end if;
        new.pm_bank := old.pm_bank; new.pm_phone := old.pm_phone; new.pm_id := old.pm_id; new.zelle_id := old.zelle_id; new.zelle_name := old.zelle_name;
      else
        new.status := old.status; new.is_mall := old.is_mall; new.source_note := old.source_note;
      end if;
    end if;
  end if;
  if tg_op = 'INSERT' and new.free_left is null and not coalesce(new.is_mall, false) then
    new.free_left := coalesce((select s.biz_free_sales from public.app_settings s where s.id = 1), 3);
  end if;
  if new.mall_id is not null and (tg_op = 'INSERT' or new.mall_id is distinct from old.mall_id)
     and not exists (select 1 from public.businesses where id = new.mall_id and is_mall) then
    raise exception 'Ese centro comercial no existe.';
  end if;
  return new;
end;
$function$;

create or replace function private.biz_full(b public.businesses) returns boolean language sql stable set search_path to '' as $function$
  select b.status = 'activo' and (coalesce(b.free_left, 0) > 0
    or (b.plan = 'completo' and coalesce(b.paid_until, '1900-01-01'::date) >= (now() at time zone 'America/Caracas')::date)) $function$;

-- Cada venta entregada gasta una de las gratis (no cuenta si el dueño se compra a sí mismo)
create or replace function private.order_free_sale() returns trigger language plpgsql security definer set search_path to '' as $function$
declare b public.businesses; s record; v_today date := (now() at time zone 'America/Caracas')::date; v_n int; v_end date;
begin
  update public.businesses set free_left = free_left - 1
   where id = new.business_id and free_left > 0 and owner_id is distinct from new.customer_id returning * into b;
  if b.id is null then return null; end if;
  select biz_price, biz_grace_days, biz_free_sales into s from public.app_settings where id = 1;
  if b.free_left > 0 then
    v_n := greatest(s.biz_free_sales - b.free_left, 1);
    if b.owner_id is not null then
      perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', b.owner_id, 'title', '🎉 ¡Venta entregada por MachiGo!',
        'body', 'Llevas ' || v_n || ' de ' || s.biz_free_sales || ' ventas gratis. ' || case when b.free_left = 1 then 'Te queda 1.' else 'Te quedan ' || b.free_left || '.' end, 'tag', 'biz-plan-' || b.id, 'url', './?v=biz'));
    end if;
    return null;
  end if;
  v_end := greatest(coalesce(b.paid_until, v_today), v_today + s.biz_grace_days);
  update public.businesses set plan = 'completo', trial_used = true, paid_until = v_end where id = b.id;
  -- El aviso de hoy ya lo damos aquí: que la tarea diaria no lo repita
  insert into public.biz_expiry_notices (business_id, paid_until, stage) values (b.id, v_end, v_end - v_today) on conflict do nothing;
  if b.owner_id is not null then
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', b.owner_id, 'title', '🏆 ¡Completaste tus ' || s.biz_free_sales || ' ventas gratis!',
      'body', 'MachiGo ya te trae clientes. Activa tu plan por $' || trim(to_char(s.biz_price, 'FM999990.00')) || ' al mes. Tienes hasta el ' || to_char(v_end, 'DD/MM') || ' para seguir recibiendo pedidos.', 'tag', 'biz-plan-' || b.id, 'url', './?v=biz'));
  end if;
  perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', p.id, 'title', '💰 ' || b.name || ' completó sus ventas gratis',
    'body', 'Escríbele para que active su plan. Tiene hasta el ' || to_char(v_end, 'DD/MM') || '.', 'tag', 'adm-biz-plan', 'url', './?v=a')) from public.profiles p where p.role = 'admin';
  return null;
end $function$;
revoke all on function private.order_free_sale() from public, anon, authenticated;
drop trigger if exists orders_free_sale on public.orders;
create trigger orders_free_sale after update of status on public.orders for each row
  when (new.status = 'entregado' and old.status is distinct from new.status) execute function private.order_free_sale();

-- Los días gratis ya no existen
create or replace function public.biz_start_trial(p_business bigint) returns public.businesses language plpgsql security definer set search_path to '' as $function$
begin raise exception 'Ya no hace falta activar nada: tus primeras ventas por la app son gratis. Cierra y abre la app para verlo.'; end $function$;
create or replace function public.biz_start_trial() returns public.businesses language plpgsql security definer set search_path to '' as $function$
begin raise exception 'Ya no hace falta activar nada: tus primeras ventas por la app son gratis. Cierra y abre la app para verlo.'; end $function$;

-- Avisos de vencimiento: solo a tiendas que ya gastaron sus ventas gratis
do $do$ declare d text; begin
  d := pg_get_functiondef('private.biz_expiry_nudges()'::regprocedure);
  if d !~ 'free_left' then
    if position('and b.owner_id is not null' in d) = 0 then raise exception 'cambió biz_expiry_nudges'; end if;
    execute replace(d, 'and b.owner_id is not null', 'and b.owner_id is not null and coalesce(b.free_left, 0) = 0');
  end if;
  -- Salud de los pedidos: tiendas a las que se les pierden 2 o más pedidos en 30 días
  d := pg_get_functiondef('public.orders_health()'::regprocedure);
  if d !~ 'dodge' then
    if position('''lost'', coalesce' in d) = 0 then raise exception 'cambió orders_health'; end if;
    execute replace(d, '''lost'', coalesce', '''dodge'', coalesce((select jsonb_agg(x order by x.lost desc) from (
      select b.name, b.phone, count(*) filter (where o.status in (''cancelado'', ''rechazado'')) lost, count(*) filter (where o.status = ''entregado'') ok
      from public.orders o join public.businesses b on b.id = o.business_id where o.created_at > now() - interval ''30 days'' and o.items_count > 0
      group by b.id having count(*) filter (where o.status in (''cancelado'', ''rechazado'')) >= 2) x), ''[]''::jsonb),
    ''lost'', coalesce');
  end if;
end $do$;

-- Todas las tiendas actuales empiezan parejo, sin contar ventas anteriores
update public.businesses set free_left = (select biz_free_sales from public.app_settings where id = 1) where not is_mall and free_left is null;
