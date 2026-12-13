-- MachiGo · Vitrina: negocios de Machiques con catálogo, pedidos y delivery MachiGo.
-- Plan "gratis": aparece en la vitrina (nombre, horario, contacto, ubicación).
-- Plan "completo" ($15/mes, primer mes gratis): catálogo, pedidos en la app, delivery, ofertas y estadísticas.

alter table public.app_settings
  add column biz_price numeric(10, 2) not null default 15 check (biz_price between 0 and 1000),
  add column biz_featured_price numeric(10, 2) not null default 5 check (biz_featured_price between 0 and 1000),
  add column biz_trial_days int not null default 30 check (biz_trial_days between 0 and 120),
  add column mg_whatsapp text check (mg_whatsapp is null or mg_whatsapp ~ '^04[0-9]{9}$');
grant update (biz_price, biz_featured_price, biz_trial_days, mg_whatsapp) on public.app_settings to authenticated;

-- ---------- Negocios ----------
create table public.businesses (
  id bigint generated always as identity primary key,
  owner_id uuid references public.profiles (id) on delete set null,
  name text not null check (length(trim(name)) between 2 and 80),
  category text not null check (category in ('comida', 'ropa', 'calzado', 'farmacia', 'supermercado', 'tecnologia',
    'belleza', 'hogar', 'motos', 'servicios', 'otros', 'centro_comercial')),
  is_mall boolean not null default false,
  mall_id bigint references public.businesses (id) on delete set null,
  description text check (length(description) <= 400),
  address text check (length(address) <= 160),
  lat double precision check (lat between 9.5 and 10.6),
  lng double precision check (lng between -73.2 and -72.0),
  phone text check (phone is null or phone ~ '^04[0-9]{9}$'),
  instagram text check (instagram is null or instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  catalog_url text check (catalog_url is null or (catalog_url ~ '^https://' and length(catalog_url) < 300)),
  logo_url text check (logo_url is null or (length(logo_url) < 300 and logo_url like 'https://aqgoeqenrujpwfbmycex.supabase.co/storage/v1/object/public/business-media/%')),
  cover_url text check (cover_url is null or (length(cover_url) < 300 and cover_url like 'https://aqgoeqenrujpwfbmycex.supabase.co/storage/v1/object/public/business-media/%')),
  hours jsonb not null default '{}'::jsonb check (jsonb_typeof(hours) = 'object' and length(hours::text) < 600),
  closed_now boolean not null default false,
  delivery boolean not null default true,
  pickup boolean not null default true,
  pm_bank text check (pm_bank is null or length(pm_bank) <= 60),
  pm_phone text check (pm_phone is null or pm_phone ~ '^04[0-9]{9}$'),
  pm_id text check (pm_id is null or pm_id ~ '^[VEJGP]-[0-9]{5,10}$'),
  status text not null default 'pendiente' check (status in ('pendiente', 'activo', 'suspendido')),
  plan text not null default 'gratis' check (plan in ('gratis', 'completo')),
  paid_until date,
  trial_used boolean not null default false,
  featured_until date,
  source_note text check (length(source_note) <= 200),
  rating numeric(3, 2) not null default 0,
  rating_count int not null default 0,
  created_at timestamptz not null default now()
);
create unique index businesses_one_per_owner on public.businesses (owner_id) where owner_id is not null;
create index businesses_mall_idx on public.businesses (mall_id);
create index businesses_list_idx on public.businesses (status, category);

create or replace function private.owns_business(p_business bigint)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.businesses where id = p_business and owner_id = (select auth.uid())) $$;
revoke execute on function private.owns_business(bigint) from public, anon;
grant execute on function private.owns_business(bigint) to authenticated;

create or replace function private.biz_full(b public.businesses)
returns boolean language sql stable set search_path = ''
as $$ select b.status = 'activo' and b.plan = 'completo' and coalesce(b.paid_until, '1900-01-01'::date) >= current_date $$;

create or replace function private.biz_full_id(p_business bigint)
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select private.biz_full(b) from public.businesses b where b.id = p_business), false) $$;
revoke execute on function private.biz_full_id(bigint) from public, anon;
grant execute on function private.biz_full_id(bigint) to authenticated;

-- El dueño no puede tocar plan, pago, estado ni calificación (solo el admin)
create or replace function private.business_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    new.owner_id := old.owner_id; new.status := old.status; new.plan := old.plan;
    new.paid_until := old.paid_until; new.trial_used := old.trial_used; new.featured_until := old.featured_until;
    new.is_mall := old.is_mall; new.rating := old.rating; new.rating_count := old.rating_count;
    new.source_note := old.source_note;
  end if;
  if new.mall_id is not null and not exists (select 1 from public.businesses where id = new.mall_id and is_mall) then
    raise exception 'Ese centro comercial no existe.';
  end if;
  return new;
end;
$$;
revoke execute on function private.business_guard() from public, anon, authenticated;
create trigger businesses_guard before update on public.businesses for each row execute function private.business_guard();

alter table public.businesses enable row level security;
revoke all on public.businesses from anon, authenticated;
grant select on public.businesses to authenticated;
grant insert (name, category, is_mall, mall_id, description, address, lat, lng, phone, instagram, catalog_url,
  status, plan, paid_until, source_note, owner_id) on public.businesses to authenticated;
grant update (name, category, mall_id, description, address, lat, lng, phone, instagram, catalog_url, logo_url, cover_url,
  hours, closed_now, delivery, pickup, pm_bank, pm_phone, pm_id,
  status, plan, paid_until, featured_until, is_mall, source_note) on public.businesses to authenticated;
grant delete on public.businesses to authenticated;
create policy businesses_select on public.businesses for select to authenticated
  using (status = 'activo' or owner_id = (select auth.uid()) or (select private.is_admin()));
create policy businesses_insert_admin on public.businesses for insert to authenticated with check ((select private.is_admin()));
create policy businesses_update on public.businesses for update to authenticated
  using (owner_id = (select auth.uid()) or (select private.is_admin()))
  with check (owner_id = (select auth.uid()) or (select private.is_admin()));
create policy businesses_delete_admin on public.businesses for delete to authenticated using ((select private.is_admin()));

-- Registro de un negocio por su dueño (queda pendiente hasta que el admin lo apruebe)
create or replace function public.register_business(p_name text, p_category text, p_mall bigint, p_description text,
  p_address text, p_lat double precision, p_lng double precision, p_phone text)
returns public.businesses language plpgsql security definer set search_path = ''
as $$
declare b public.businesses;
begin
  if (select auth.uid()) is null then raise exception 'Debes iniciar sesión.'; end if;
  if exists (select 1 from public.businesses where owner_id = (select auth.uid())) then
    raise exception 'Ya registraste un negocio con esta cuenta.';
  end if;
  if p_category = 'centro_comercial' then raise exception 'Los centros comerciales los agrega MachiGo.'; end if;
  if p_mall is not null and not exists (select 1 from public.businesses where id = p_mall and is_mall) then
    raise exception 'Ese centro comercial no existe.';
  end if;
  insert into public.businesses (owner_id, name, category, mall_id, description, address, lat, lng, phone)
  values ((select auth.uid()), trim(p_name), p_category, p_mall, nullif(trim(p_description), ''), nullif(trim(p_address), ''),
          p_lat, p_lng, nullif(p_phone, ''))
  returning * into b;
  return b;
end;
$$;
revoke execute on function public.register_business(text, text, bigint, text, text, double precision, double precision, text) from public, anon;
grant execute on function public.register_business(text, text, bigint, text, text, double precision, double precision, text) to authenticated;

-- Primer mes gratis del plan completo (una sola vez)
create or replace function public.biz_start_trial()
returns public.businesses language plpgsql security definer set search_path = ''
as $$
declare b public.businesses; d int;
begin
  select * into b from public.businesses where owner_id = (select auth.uid()) for update;
  if b.id is null then raise exception 'No tienes un negocio registrado.'; end if;
  if b.status <> 'activo' then raise exception 'Tu negocio todavía no está aprobado.'; end if;
  if b.trial_used then raise exception 'Ya usaste tu mes gratis.'; end if;
  select biz_trial_days into d from public.app_settings where id = 1;
  update public.businesses set plan = 'completo', trial_used = true,
    paid_until = greatest(coalesce(paid_until, current_date), current_date) + d
  where id = b.id returning * into b;
  return b;
end;
$$;
revoke execute on function public.biz_start_trial() from public, anon;
grant execute on function public.biz_start_trial() to authenticated;

-- Admin: asignar dueño (por correo) a un negocio, p. ej. cuando lo reclaman
create or replace function public.admin_set_business_owner(p_business bigint, p_email text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v uuid;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  if coalesce(trim(p_email), '') = '' then
    update public.businesses set owner_id = null where id = p_business; return;
  end if;
  select id into v from auth.users where lower(email) = lower(trim(p_email));
  if v is null then raise exception 'No hay ninguna cuenta con ese correo.'; end if;
  if exists (select 1 from public.businesses where owner_id = v and id <> p_business) then
    raise exception 'Esa cuenta ya tiene otro negocio.';
  end if;
  update public.businesses set owner_id = v where id = p_business;
end;
$$;
revoke execute on function public.admin_set_business_owner(bigint, text) from public, anon;
grant execute on function public.admin_set_business_owner(bigint, text) to authenticated;

-- ---------- Fotos (logo, portada, productos): business-media/<id del negocio>/... ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-media', 'business-media', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']);
create or replace function private.can_edit_business_folder(p_name text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.is_admin() or (
    (storage.foldername(p_name))[1] ~ '^[0-9]{1,12}$'
    and private.owns_business(((storage.foldername(p_name))[1])::bigint))
$$;
revoke execute on function private.can_edit_business_folder(text) from public, anon;
grant execute on function private.can_edit_business_folder(text) to authenticated;
create policy biz_media_select on storage.objects for select to authenticated
  using (bucket_id = 'business-media' and (select private.can_edit_business_folder(name)));
create policy biz_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'business-media' and (select private.can_edit_business_folder(name)));
create policy biz_media_update on storage.objects for update to authenticated
  using (bucket_id = 'business-media' and (select private.can_edit_business_folder(name)))
  with check (bucket_id = 'business-media' and (select private.can_edit_business_folder(name)));
create policy biz_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'business-media' and (select private.can_edit_business_folder(name)));

-- ---------- Productos ----------
create table public.products (
  id bigint generated always as identity primary key,
  business_id bigint not null references public.businesses (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 80),
  description text check (length(description) <= 300),
  section text check (length(section) <= 40),
  price numeric(10, 2) not null check (price > 0 and price <= 100000),
  old_price numeric(10, 2) check (old_price is null or (old_price > 0 and old_price <= 100000)),
  photo_url text check (photo_url is null or (length(photo_url) < 300 and photo_url like 'https://aqgoeqenrujpwfbmycex.supabase.co/storage/v1/object/public/business-media/%')),
  available boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index products_business_idx on public.products (business_id, sort);
create or replace function private.products_limit()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.products where business_id = new.business_id) >= 300 then
    raise exception 'Llegaste al máximo de 300 productos.';
  end if;
  return new;
end;
$$;
revoke execute on function private.products_limit() from public, anon, authenticated;
create trigger products_limit before insert on public.products for each row execute function private.products_limit();
alter table public.products enable row level security;
revoke all on public.products from anon, authenticated;
grant select, delete on public.products to authenticated;
grant insert (business_id, name, description, section, price, old_price, photo_url, available, sort),
  update (name, description, section, price, old_price, photo_url, available, sort) on public.products to authenticated;
create policy products_select on public.products for select to authenticated
  using ((select private.biz_full_id(business_id)) or (select private.owns_business(business_id)) or (select private.is_admin()));
create policy products_insert on public.products for insert to authenticated
  with check ((select private.owns_business(business_id)) or (select private.is_admin()));
create policy products_update on public.products for update to authenticated
  using ((select private.owns_business(business_id)) or (select private.is_admin()))
  with check ((select private.owns_business(business_id)) or (select private.is_admin()));
create policy products_delete on public.products for delete to authenticated
  using ((select private.owns_business(business_id)) or (select private.is_admin()));

-- ---------- Pedidos ----------
create table public.orders (
  id bigint generated always as identity primary key,
  business_id bigint not null references public.businesses (id) on delete cascade,
  customer_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'nuevo' check (status in ('nuevo', 'aceptado', 'listo', 'en_camino', 'entregado', 'cancelado', 'rechazado')),
  fulfillment text not null check (fulfillment in ('delivery', 'retiro')),
  vehicle text not null default 'moto' check (vehicle in ('moto', 'carro')),
  dest_lat double precision check (dest_lat between 9.5 and 10.6),
  dest_lng double precision check (dest_lng between -73.2 and -72.0),
  dest_label text check (length(dest_label) <= 120),
  customer_name text check (length(customer_name) <= 80),
  customer_phone text check (customer_phone is null or customer_phone ~ '^04[0-9]{9}$'),
  pay_method text not null check (pay_method in ('efectivo_usd', 'efectivo_bs', 'pago_movil')),
  delivery_pay text check (delivery_pay in ('efectivo_usd', 'efectivo_bs', 'pago_movil')),
  notes text check (length(notes) <= 200),
  subtotal numeric(10, 2) not null,
  items_count int not null,
  bs_rate numeric(14, 4) not null,
  trip_id bigint references public.trips (id) on delete set null,
  reject_reason text check (length(reject_reason) <= 120),
  rating smallint check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_business_idx on public.orders (business_id, created_at desc);
create index orders_customer_idx on public.orders (customer_id, created_at desc);
create index orders_trip_idx on public.orders (trip_id);
create table public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders (id) on delete cascade,
  product_id bigint references public.products (id) on delete set null,
  name text not null,
  price numeric(10, 2) not null,
  qty int not null check (qty between 1 and 50)
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
revoke all on public.orders, public.order_items from anon, authenticated;
grant select on public.orders, public.order_items to authenticated;
create policy orders_select on public.orders for select to authenticated
  using (customer_id = (select auth.uid()) or (select private.owns_business(business_id)) or (select private.is_admin()));
create policy order_items_select on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));
alter publication supabase_realtime add table public.orders;

create or replace function public.place_order(p_business bigint, p_items jsonb, p_fulfillment text, p_vehicle text,
  p_dest_lat double precision, p_dest_lng double precision, p_dest_label text, p_phone text,
  p_pay text, p_delivery_pay text, p_notes text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  b public.businesses;
  v_order bigint;
  v_sub numeric := 0;
  v_n int := 0;
  it jsonb;
  pr public.products;
  v_qty int;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into b from public.businesses where id = p_business;
  if b.id is null or not private.biz_full(b) then raise exception 'Este negocio no está recibiendo pedidos por la app.'; end if;
  if b.owner_id = v_uid then raise exception 'No puedes pedirle a tu propio negocio.'; end if;
  if b.closed_now then raise exception 'El negocio está cerrado en este momento.'; end if;
  if p_fulfillment = 'delivery' then
    if not b.delivery or b.lat is null then raise exception 'Este negocio no tiene delivery.'; end if;
    if p_dest_lat is null or p_dest_lng is null then raise exception 'Indica dónde te lo llevamos.'; end if;
    if p_delivery_pay is null then raise exception 'Escoge cómo le pagas el delivery al conductor.'; end if;
  elsif p_fulfillment = 'retiro' then
    if not b.pickup then raise exception 'Este negocio no tiene retiro en tienda.'; end if;
  else raise exception 'Forma de entrega no válida.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'El pedido debe tener entre 1 y 30 productos.';
  end if;
  if (select count(*) from public.orders where customer_id = v_uid and status in ('nuevo', 'aceptado', 'listo')) >= 3 then
    raise exception 'Ya tienes 3 pedidos en curso. Espera a que avancen.';
  end if;
  insert into public.orders (business_id, customer_id, customer_name, fulfillment, vehicle, dest_lat, dest_lng, dest_label, customer_phone,
    pay_method, delivery_pay, notes, subtotal, items_count, bs_rate)
  values (b.id, v_uid, (select left(full_name, 80) from public.profiles where id = v_uid), p_fulfillment, coalesce(p_vehicle, 'moto'),
    case when p_fulfillment = 'delivery' then p_dest_lat end, case when p_fulfillment = 'delivery' then p_dest_lng end,
    left(nullif(trim(p_dest_label), ''), 120), nullif(p_phone, ''), p_pay,
    case when p_fulfillment = 'delivery' then p_delivery_pay end, left(nullif(trim(p_notes), ''), 200), 0, 0,
    (select bs_rate from public.app_settings where id = 1))
  returning id into v_order;
  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := (it ->> 'qty')::int;
    if v_qty is null or v_qty not between 1 and 50 then raise exception 'Cantidad no válida.'; end if;
    select * into pr from public.products where id = (it ->> 'id')::bigint and business_id = b.id;
    if pr.id is null then raise exception 'Un producto ya no existe. Actualiza la página.'; end if;
    if not pr.available then raise exception '"%" está agotado.', pr.name; end if;
    insert into public.order_items (order_id, product_id, name, price, qty) values (v_order, pr.id, pr.name, pr.price, v_qty);
    v_sub := v_sub + pr.price * v_qty; v_n := v_n + v_qty;
  end loop;
  update public.orders set subtotal = round(v_sub, 2), items_count = v_n where id = v_order;
  return v_order;
end;
$$;
revoke execute on function public.place_order(bigint, jsonb, text, text, double precision, double precision, text, text, text, text, text) from public, anon;
grant execute on function public.place_order(bigint, jsonb, text, text, double precision, double precision, text, text, text, text, text) to authenticated;

-- Crea el envío MachiGo del pedido (recoger en el negocio, entregar al cliente)
create or replace function private.dispatch_order(p_order bigint)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  o public.orders; b public.businesses; p public.profiles; q jsonb; t public.trips;
begin
  select * into o from public.orders where id = p_order;
  select * into b from public.businesses where id = o.business_id;
  select * into p from public.profiles where id = o.customer_id;
  q := private.calc_trip(o.vehicle, b.lat, b.lng, o.dest_lat, o.dest_lng, null, o.customer_id);
  begin
    insert into public.trips (passenger_id, vehicle_type, origin_lat, origin_lng, origin_label,
      dest_lat, dest_lng, dest_label, distance_km, price, discount, total, commission, bs_rate,
      payment_method, service, pkg_kind, pkg_desc, recipient_name, recipient_phone, notes)
    values (o.customer_id, o.vehicle, b.lat, b.lng, left(b.name || coalesce(' · ' || b.address, ''), 120),
      o.dest_lat, o.dest_lng, o.dest_label, greatest((q ->> 'distance_km')::numeric, 0.1),
      (q ->> 'price')::numeric, 0, (q ->> 'price')::numeric, (q ->> 'commission')::numeric, (q ->> 'bs_rate')::numeric,
      o.delivery_pay, 'envio',
      case b.category when 'comida' then 'comida' when 'ropa' then 'ropa' when 'calzado' then 'ropa' else 'paquete' end,
      left('Pedido #' || o.id || ' de ' || b.name || ' (' || o.items_count || ' producto' || case when o.items_count = 1 then '' else 's' end || ', ya pagado al negocio)', 200),
      left(p.full_name, 80), coalesce(o.customer_phone, regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g')),
      o.notes)
    returning * into t;
  exception when unique_violation then
    raise exception 'El cliente tiene otro servicio MachiGo activo. Intenta de nuevo en unos minutos.';
  end;
  update public.orders set trip_id = t.id, status = 'en_camino', updated_at = now() where id = o.id;
  return t.id;
end;
$$;
revoke execute on function private.dispatch_order(bigint) from public, anon, authenticated;

-- El negocio avanza el pedido: nuevo → aceptado/rechazado → listo (con delivery: sale el envío) → entregado
create or replace function public.biz_order_update(p_order bigint, p_status text, p_reason text default null)
returns public.orders language plpgsql security definer set search_path = ''
as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or not (private.owns_business(o.business_id) or private.is_admin()) then raise exception 'Este pedido no es de tu negocio.'; end if;
  if not ((o.status = 'nuevo' and p_status in ('aceptado', 'rechazado'))
       or (o.status = 'aceptado' and p_status in ('listo', 'rechazado'))
       or (o.status = 'listo' and p_status in ('entregado', 'en_camino'))) then
    raise exception 'Ese cambio no es posible ahora.';
  end if;
  if p_status = 'en_camino' or (p_status = 'listo' and o.fulfillment = 'delivery') then
    update public.orders set status = 'listo', updated_at = now() where id = o.id;
    perform private.dispatch_order(o.id);
  elsif p_status = 'entregado' and o.fulfillment = 'delivery' then
    raise exception 'El conductor de MachiGo marcará la entrega.';
  else
    update public.orders set status = p_status, updated_at = now(),
      reject_reason = case when p_status = 'rechazado' then left(nullif(trim(p_reason), ''), 120) end
    where id = o.id;
  end if;
  select * into o from public.orders where id = p_order;
  return o;
end;
$$;
revoke execute on function public.biz_order_update(bigint, text, text) from public, anon;
grant execute on function public.biz_order_update(bigint, text, text) to authenticated;

create or replace function public.cancel_order(p_order bigint)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.orders set status = 'cancelado', updated_at = now()
   where id = p_order and customer_id = (select auth.uid()) and status = 'nuevo';
  if not found then raise exception 'Solo puedes cancelar mientras el negocio no lo haya aceptado.'; end if;
end;
$$;
revoke execute on function public.cancel_order(bigint) from public, anon;
grant execute on function public.cancel_order(bigint) to authenticated;

create or replace function public.rate_order(p_order bigint, p_stars int)
returns void language plpgsql security definer set search_path = ''
as $$
declare o public.orders;
begin
  if p_stars not between 1 and 5 then raise exception 'Calificación no válida.'; end if;
  update public.orders set rating = p_stars
   where id = p_order and customer_id = (select auth.uid()) and status = 'entregado' and rating is null
  returning * into o;
  if o.id is null then raise exception 'Este pedido no se puede calificar.'; end if;
  update public.businesses b set rating_count = b.rating_count + 1,
    rating = round((b.rating * b.rating_count + p_stars)::numeric / (b.rating_count + 1), 2)
   where b.id = o.business_id;
end;
$$;
revoke execute on function public.rate_order(bigint, int) from public, anon;
grant execute on function public.rate_order(bigint, int) to authenticated;

-- El envío MachiGo actualiza el pedido
create or replace function private.order_from_trip()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'completado' then
    update public.orders set status = 'entregado', updated_at = now() where trip_id = new.id and status = 'en_camino';
  elsif new.status = 'cancelado' then
    update public.orders set status = 'listo', trip_id = null, updated_at = now() where trip_id = new.id and status = 'en_camino';
  end if;
  return null;
end;
$$;
revoke execute on function private.order_from_trip() from public, anon, authenticated;
create trigger trips_orders after update of status on public.trips
  for each row when (new.status in ('completado', 'cancelado')) execute function private.order_from_trip();

-- ---------- Mensualidad ----------
create table public.business_payments (
  id bigint generated always as identity primary key,
  business_id bigint not null references public.businesses (id) on delete cascade,
  amount numeric(10, 2) not null check (amount > 0 and amount <= 10000),
  months int not null default 1 check (months between 1 and 12),
  reference text not null check (length(trim(reference)) between 4 and 40),
  status text not null default 'reportado' check (status in ('reportado', 'confirmado', 'rechazado')),
  note text check (length(note) <= 200),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index business_payments_biz_idx on public.business_payments (business_id, created_at desc);
alter table public.business_payments enable row level security;
revoke all on public.business_payments from anon, authenticated;
grant select on public.business_payments to authenticated;
create policy business_payments_select on public.business_payments for select to authenticated
  using ((select private.owns_business(business_id)) or (select private.is_admin()));

create or replace function public.report_biz_payment(p_months int, p_amount numeric, p_reference text)
returns void language plpgsql security definer set search_path = ''
as $$
declare b public.businesses;
begin
  select * into b from public.businesses where owner_id = (select auth.uid());
  if b.id is null then raise exception 'No tienes un negocio registrado.'; end if;
  if (select count(*) from public.business_payments where business_id = b.id and status = 'reportado') >= 3 then
    raise exception 'Ya tienes pagos por revisar. Espera la confirmación.';
  end if;
  insert into public.business_payments (business_id, amount, months, reference)
  values (b.id, round(p_amount, 2), coalesce(p_months, 1), trim(p_reference));
end;
$$;
revoke execute on function public.report_biz_payment(int, numeric, text) from public, anon;
grant execute on function public.report_biz_payment(int, numeric, text) to authenticated;

create or replace function public.admin_review_biz_payment(p_payment bigint, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare p public.business_payments;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  if p_status not in ('confirmado', 'rechazado') then raise exception 'Estado no válido.'; end if;
  update public.business_payments set status = p_status, note = left(nullif(trim(p_note), ''), 200), reviewed_at = now()
   where id = p_payment and status = 'reportado' returning * into p;
  if p.id is null then raise exception 'Ese pago ya fue revisado.'; end if;
  if p_status = 'confirmado' then
    update public.businesses set plan = 'completo', trial_used = true,
      paid_until = greatest(coalesce(paid_until, current_date), current_date) + 30 * p.months
     where id = p.business_id;
  end if;
end;
$$;
revoke execute on function public.admin_review_biz_payment(bigint, text, text) from public, anon;
grant execute on function public.admin_review_biz_payment(bigint, text, text) to authenticated;

-- ---------- Visitas y estadísticas ----------
create table public.business_views (
  business_id bigint not null references public.businesses (id) on delete cascade,
  viewer uuid not null references public.profiles (id) on delete cascade,
  day date not null default current_date,
  primary key (business_id, viewer, day)
);
create index business_views_viewer_idx on public.business_views (viewer);
alter table public.business_views enable row level security;
revoke all on public.business_views from anon, authenticated;

create or replace function public.biz_view(p_business bigint)
returns void language sql security definer set search_path = ''
as $$
  insert into public.business_views (business_id, viewer)
  select b.id, (select auth.uid()) from public.businesses b
   where b.id = p_business and b.status = 'activo' and b.owner_id is distinct from (select auth.uid())
  on conflict do nothing;
$$;
revoke execute on function public.biz_view(bigint) from public, anon;
grant execute on function public.biz_view(bigint) to authenticated;

create or replace function public.biz_stats(p_business bigint)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.owns_business(p_business) or private.is_admin()) then raise exception 'No autorizado.'; end if;
  return jsonb_build_object(
    'views', (select count(*) from public.business_views where business_id = p_business and day > current_date - 30),
    'orders', (select count(*) from public.orders where business_id = p_business and created_at > now() - interval '30 days'
                and status not in ('cancelado', 'rechazado')),
    'sales', (select coalesce(sum(subtotal), 0) from public.orders where business_id = p_business
                and created_at > now() - interval '30 days' and status = 'entregado'));
end;
$$;
revoke execute on function public.biz_stats(bigint) from public, anon;
grant execute on function public.biz_stats(bigint) to authenticated;

-- ---------- Notificaciones de pedidos ----------
create or replace function private.order_push()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    return null; -- se avisa cuando ya tiene sus productos (ver order_items_push)
  elsif new.status is distinct from old.status and new.status in ('aceptado', 'rechazado', 'listo', 'en_camino', 'entregado', 'cancelado') then
    perform private.call_push(jsonb_build_object('event', 'order_status', 'order', new.id));
  end if;
  return null;
end;
$$;
revoke execute on function private.order_push() from public, anon, authenticated;
create trigger orders_push after update of status on public.orders for each row execute function private.order_push();

-- El pedido queda completo cuando se calcula el subtotal: ahí se avisa al negocio
create or replace function private.order_new_push()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.items_count = 0 and new.items_count > 0 then
    perform private.call_push(jsonb_build_object('event', 'order_new', 'order', new.id));
  end if;
  return null;
end;
$$;
revoke execute on function private.order_new_push() from public, anon, authenticated;
create trigger orders_new_push after update of items_count on public.orders for each row execute function private.order_new_push();

grant select on public.orders, public.businesses to service_role;

-- ---------- Negocios con información pública (sin reclamar) ----------
insert into public.businesses (name, category, is_mall, status, address, description, source_note) values
  ('C.C. Ciudad Victoria', 'centro_comercial', true, 'activo', 'Avenida Santa Teresa', 'Centro comercial en la Av. Santa Teresa.', 'Información pública en redes. ¿Es tuyo? Reclámalo.'),
  ('C.C. Teresa', 'centro_comercial', true, 'activo', 'Av. Santa Teresa, entre calle La Pastora y Pablo VI', 'Centro comercial en la Av. Santa Teresa.', 'Información pública en internet. ¿Es tuyo? Reclámalo.'),
  ('C.C. La Roca', 'centro_comercial', true, 'activo', 'Centro de Machiques', 'Centro comercial del centro con agentes autorizados de telefonía y supermercado.', 'Información pública en internet. ¿Es tuyo? Reclámalo.');

insert into public.businesses (name, category, status, mall_id, address, phone, instagram, description, lat, lng, source_note)
select v.name, v.category, 'activo', (select id from public.businesses where name = v.mall and is_mall),
       v.address, v.phone, v.ig, v.descr, v.lat, v.lng, 'Información pública en internet; puede estar desactualizada. ¿Es tu negocio? Reclámalo.'
from (values
  ('Punto Pizza Machiques', 'comida', 'C.C. Ciudad Victoria', 'C.C. Ciudad Victoria, al lado de Bola Burguer''s, Av. Santa Teresa', '04127926397', 'puntopizza26', 'Pizzería con delivery. Abre desde las 6:30 p. m.', null::double precision, null::double precision),
  ('Empire Keeway Machiques', 'motos', 'C.C. Teresa', 'C.C. Teresa, local PB-4, Av. Santa Teresa', null, null, 'Tienda de motos y accesorios.', null, null),
  ('Variedades La Chinita', 'ropa', null, 'Avenida Artes', null, null, 'Tienda de ropa.', null, null),
  ('Home Pizza', 'comida', null, 'Frente al hospital', null, null, 'Pizzería con delivery.', null, null),
  ('Crocantica''s', 'comida', null, null, null, null, 'Comida rápida con delivery.', null, null),
  ('Top Grill Burger', 'comida', null, null, null, null, 'Hamburguesas.', null, null),
  ('Antología', 'comida', null, null, null, null, 'Hamburguesas y comida rápida.', null, null),
  ('Dolcezza''s Machiques', 'comida', null, null, null, null, 'Postres.', null, null),
  ('Restaurante La Gran Asia', 'comida', null, null, null, null, 'Comida asiática con delivery.', null, null),
  ('Mi Rancho', 'comida', null, null, null, null, 'Restaurante con delivery.', null, null),
  ('Dog House', 'comida', null, null, null, null, 'Perros calientes.', null, null),
  ('Buffalos Restaurant', 'comida', null, null, null, null, 'Restaurante.', 10.062127, -72.534273),
  ('Bokaos', 'comida', null, null, null, null, 'Restaurante.', 10.059242, -72.548136),
  ('Garibaldis Café', 'comida', null, 'Cerca de la Plaza Bolívar', null, null, 'Café.', 10.057652, -72.553374),
  ('Delimarket Garibaldi', 'supermercado', null, 'Cerca de la Plaza Bolívar', null, null, 'Mercado y delicatessen.', 10.057588, -72.553359)
) as v(name, category, mall, address, phone, ig, descr, lat, lng);
