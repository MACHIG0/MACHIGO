-- Repartidor de la tienda: conductor MachiGo aprobado, enlazado con un negocio. Los pedidos de esa tienda le llegan primero a él.
-- Mismo 15% de comisión del delivery. Contratar conductores (personas y negocios) queda para otra etapa.
create table public.business_drivers (
  id bigint generated always as identity primary key,
  business_id bigint not null references public.businesses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  removed_at timestamptz,   -- al quitarlo se conserva la fila: sus entregas de esa tienda siguen con las reglas del Reto
  unique (business_id, user_id)
);
create index business_drivers_user on public.business_drivers (user_id);
create table public.business_driver_codes (
  code text primary key,
  business_id bigint not null references public.businesses(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);
create index business_driver_codes_biz on public.business_driver_codes (business_id);
alter table public.business_drivers enable row level security;
alter table public.business_driver_codes enable row level security;
revoke all on public.business_drivers, public.business_driver_codes from anon, authenticated;
alter table public.trips add column store_driver boolean not null default false;

create function public.biz_driver_invite(p_business bigint) returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if not (private.owns_business(p_business) or private.is_admin()) then raise exception 'Este negocio no es tuyo.'; end if;
  if not exists (select 1 from public.businesses where id = p_business and status = 'activo') then raise exception 'Podrás agregar repartidores cuando MachiGo apruebe tu negocio.'; end if;
  if (select count(*) from public.business_drivers where business_id = p_business and removed_at is null) >= 3 then raise exception 'Puedes tener hasta 3 repartidores. Quita uno para agregar otro.'; end if;
  delete from public.business_driver_codes where business_id = p_business or expires_at < now();
  v := upper(left(replace(gen_random_uuid()::text, '-', ''), 8));
  insert into public.business_driver_codes (code, business_id) values (v, p_business);
  return v;
end $$;
create function public.biz_driver_invite_info(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', b.name, 'logo', b.logo_url) from public.business_driver_codes c join public.businesses b on b.id = c.business_id
  where c.code = upper(trim(p_code)) and c.expires_at > now() and b.status = 'activo' and (select auth.uid()) is not null;
$$;
create function public.biz_driver_join(p_code text) returns text language plpgsql security definer set search_path = '' as $$
declare v uuid := (select auth.uid()); c public.business_driver_codes; b public.businesses;
begin
  if v is null then raise exception 'Entra en tu cuenta primero.'; end if;
  select * into c from public.business_driver_codes where code = upper(trim(p_code)) and expires_at > now() for update;
  if c.code is null then raise exception 'Ese código no existe o ya venció. Pídele uno nuevo a la tienda.'; end if;
  select * into b from public.businesses where id = c.business_id;
  if (select count(*) from public.business_drivers where business_id = b.id and removed_at is null and user_id <> v) >= 3 then raise exception 'Esa tienda ya tiene 3 repartidores.'; end if;
  if (select count(*) from public.business_drivers where user_id = v and removed_at is null and business_id <> b.id) >= 3 then raise exception 'Puedes ser repartidor de hasta 3 tiendas.'; end if;
  insert into public.business_drivers (business_id, user_id) values (b.id, v)
  on conflict (business_id, user_id) do update set removed_at = null, created_at = now();
  delete from public.business_driver_codes where code = c.code;
  if b.owner_id is not null and b.owner_id <> v then
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', b.owner_id, 'url', './?v=biz', 'tag', 'repartidor' || b.id,
      'title', '🏍️ Ya tienes repartidor en ' || left(b.name, 40), 'body', coalesce((select private.short_name(v)), 'Tu repartidor') || ' aceptó tu invitación.'));
  end if;
  return b.name;
end $$;
create function public.biz_driver_remove(p_business bigint, p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (p_user = (select auth.uid()) or private.owns_business(p_business) or private.is_admin()) then raise exception 'Este negocio no es tuyo.'; end if;
  update public.business_drivers set removed_at = now() where business_id = p_business and user_id = p_user and removed_at is null;
end $$;
create function public.biz_drivers(p_business bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.owns_business(p_business) or private.is_admin()) then raise exception 'Este negocio no es tuyo.'; end if;
  return jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('id', x.user_id, 'name', p.full_name, 'avatar_url', p.avatar_url, 'vehicle', d.vehicle_type,
      'status', coalesce(d.status, 'falta'), 'online', coalesce(d.online, false),
      'busy', exists (select 1 from public.trips t where t.driver_id = x.user_id and t.status in ('aceptado', 'llego', 'en_viaje')),
      'done', (select count(*) from public.orders o join public.trips t on t.id = o.trip_id where o.business_id = p_business and t.driver_id = x.user_id and t.status = 'completado')) order by x.created_at)
    from public.business_drivers x join public.profiles p on p.id = x.user_id left join public.drivers d on d.id = x.user_id
    where x.business_id = p_business and x.removed_at is null), '[]'::jsonb),
    'code', (select code from public.business_driver_codes where business_id = p_business and expires_at > now() limit 1));
end $$;
create function public.my_store_jobs() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'logo', b.logo_url,
    'done', (select count(*) from public.orders o join public.trips t on t.id = o.trip_id where o.business_id = b.id and t.driver_id = x.user_id and t.status = 'completado')) order by x.created_at), '[]'::jsonb)
  from public.business_drivers x join public.businesses b on b.id = x.business_id where x.user_id = (select auth.uid()) and x.removed_at is null;
$$;

-- Repartidor de la tienda que está libre ahora mismo
create function private.store_driver_free(p_business bigint, p_vehicle text, p_customer uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select d.id from public.business_drivers x join public.drivers d on d.id = x.user_id
  where x.business_id = p_business and x.removed_at is null and d.status = 'aprobado' and d.online and d.vehicle_type = p_vehicle and d.id is distinct from p_customer
    and not exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('aceptado', 'llego', 'en_viaje'))
    and not exists (select 1 from public.trips t where t.requested_driver = d.id and t.status = 'buscando' and t.requested_until > now())
  order by d.location_at desc nulls last limit 1;
$$;
create function public.store_driver_card(p_business bigint, p_vehicle text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'name', private.mask_name(p.full_name), 'vehicle_desc', d.vehicle_desc, 'plate', private.mask_plate(d.plate), 'rating', d.rating,
    'photo', case when d.vehicle_photo_ok then d.vehicle_photo_url end)
  from public.drivers d join public.profiles p on p.id = d.id
  where (select auth.uid()) is not null and d.id = private.store_driver_free(p_business, p_vehicle, (select auth.uid()));
$$;

do $$ declare d text; a text; n text; begin
  -- Despacho: si el cliente no eligió conductor, el pedido va primero al repartidor de la tienda
  d := pg_get_functiondef('private.dispatch_order(bigint, uuid)'::regprocedure);
  a := '  if p_driver is not null and not exists (';
  if position(a in d) = 0 then raise exception 'dispatch 1'; end if;
  d := replace(d, a, '  if p_driver is null then
    p_driver := private.store_driver_free(b.id, o.vehicle, o.customer_id);
    if p_driver is null then  -- tiene repartidor pero está desconectado: se le avisa y el pedido sale a todos
      perform private.call_push(jsonb_build_object(''event'', ''drv_activity'', ''user'', x.user_id, ''url'', ''./?v=d'', ''tag'', ''tienda'' || b.id,
        ''title'', ''🏪 '' || left(b.name, 40) || '' tiene un pedido'', ''body'', ''Conéctate si quieres llevarlo. Ya le avisamos también a los demás conductores.''))
      from public.business_drivers x join public.drivers e on e.id = x.user_id
      where x.business_id = b.id and x.removed_at is null and e.status = ''aprobado'' and not e.online and e.vehicle_type = o.vehicle and e.id <> o.customer_id;
    end if;
  end if;
' || a);
  a := 'requested_driver, requested_until, biz_pays)'; n := 'now() + interval ''90 seconds'' end, o.delivery_prepaid)';
  if position(a in d) = 0 or position(n in d) = 0 then raise exception 'dispatch 2'; end if;
  d := replace(replace(d, a, 'requested_driver, requested_until, biz_pays, store_driver)'), n, 'now() + interval ''90 seconds'' end, o.delivery_prepaid,
      exists (select 1 from public.business_drivers x where x.business_id = b.id and x.user_id = p_driver and x.removed_at is null))');
  execute d;

  -- Si el conductor elegido no respondió en 90 s, el servidor lo pasa a todos (antes dependía del teléfono del cliente o de la tienda)
  d := pg_get_functiondef('private.trip_horn_check()'::regprocedure); a := 'declare t record;
begin
';
  if position(a in d) = 0 then raise exception 'horn'; end if;
  execute replace(d, a, a || '  update public.trips set requested_driver = null, requested_until = null, horn_at = null
   where status = ''buscando'' and requested_driver is not null and requested_until < now() - interval ''5 seconds'';
');

  -- Reto: las entregas de la propia tienda cuentan, con reglas contra pedidos inventados
  d := pg_get_functiondef('private.reto_trips(timestamptz, timestamptz)'::regprocedure);
  a := '         when g.t_o is not null and g.t_d is not null and g.t_d - g.t_o >= interval ''90 seconds'' then ''valido''';
  if position(a in d) = 0 then raise exception 'reto 1'; end if;
  d := replace(d, a, '         when w.owner_in then ''no''
         when w.own and row_number() over (partition by w.own, t.driver_id, t.passenger_id order by t.completed_at, t.id) > 3 then ''no''
' || a);
  a := '         when g.t_o is not null and g.t_d is not null and g.t_d - g.t_o >= interval ''90 seconds'' then ''Confirmado por GPS''';
  if position(a in d) = 0 then raise exception 'reto 2'; end if;
  d := replace(d, a, '         when w.owner_in then ''Pedido del dueño de la tienda''
         when w.own and row_number() over (partition by w.own, t.driver_id, t.passenger_id order by t.completed_at, t.id) > 3 then ''Ya contaron 3 pedidos de ese cliente con tu tienda''
' || a);
  a := '  where t.status = ''completado'' and t.driver_id is not null';
  if position(a in d) = 0 then raise exception 'reto 3'; end if;
  d := replace(d, a, '  cross join lateral (
    select coalesce(bool_or(true), false) own, coalesce(bool_or(b.owner_id in (t.driver_id, t.passenger_id)), false) owner_in
    from public.orders o join public.businesses b on b.id = o.business_id join public.business_drivers bd on bd.business_id = b.id and bd.user_id = t.driver_id
    where o.trip_id = t.id) w
' || a);
  execute d;

  d := pg_get_functiondef('public.admin_backup()'::regprocedure); a := '''intercom_refunds'',';
  if position(a in d) = 0 then raise exception 'backup'; end if;
  execute replace(d, a, a || '''business_drivers'',');
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname = 'wipe_account'; a := '  delete from public.push_subscriptions where user_id = v;';
  if position(a in d) = 0 then raise exception 'wipe'; end if;
  execute replace(d, a, a || '
  update public.business_drivers set removed_at = now() where user_id = v and removed_at is null;');
end $$;
create index if not exists orders_trip_id on public.orders (trip_id);
revoke all on function private.store_driver_free(bigint, text, uuid) from public, anon, authenticated;
revoke all on function public.biz_driver_invite(bigint), public.biz_driver_invite_info(text), public.biz_driver_join(text), public.biz_driver_remove(bigint, uuid), public.biz_drivers(bigint), public.my_store_jobs(), public.store_driver_card(bigint, text) from public, anon;
grant execute on function public.biz_driver_invite(bigint), public.biz_driver_invite_info(text), public.biz_driver_join(text), public.biz_driver_remove(bigint, uuid), public.biz_drivers(bigint), public.my_store_jobs(), public.store_driver_card(bigint, text) to authenticated;
