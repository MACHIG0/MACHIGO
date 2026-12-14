-- Ayudantes: administradores con permisos limitados.
-- Pueden: cancelar viajes, aprobar conductores que cumplen todos los requisitos,
-- agregar y editar tiendas de la Vitrina, y crear cupones.
-- No pueden: ver ni tocar cobros, tarifas, ajustes, planes pagados, dueños, borrar cosas
-- ni suspender conductores. Solo el administrador nombra o quita ayudantes.

alter table public.profiles add column if not exists staff boolean not null default false;
alter table public.trips add column if not exists cancelled_by_uid uuid references auth.users(id) on delete set null;
alter table public.coupons add column if not exists created_by uuid references auth.users(id) on delete set null default auth.uid();
-- (profiles solo deja editar full_name, phone y avatar_url: nadie puede ponerse "staff" a sí mismo)

create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and (role = 'admin' or staff));
$$;

-- Lo que le falta a un conductor para poder trabajar (vacío = cumple todo)
create or replace function private.driver_missing(p_driver uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    case when d.license_path is null then 'licencia' end,
    case when d.vehicle_doc_path is null then 'papeles del vehículo' end,
    case when coalesce(trim(d.plate), '') = '' then 'placa' end,
    case when coalesce(trim(d.vehicle_desc), '') = '' then 'descripción del vehículo' end,
    case when p.avatar_url is null then 'foto de perfil' end,
    case when coalesce(trim(p.phone), '') = '' then 'teléfono' end,
    case when d.vehicle_type = 'moto' and d.helmet_path is null then 'foto del casco' end,
    case when d.vehicle_type = 'moto' and not coalesce(d.helmet_ok, false) then 'confirmar el casco' end
  ], null)
  from public.drivers d join public.profiles p on p.id = d.id where d.id = p_driver;
$$;

create or replace function public.admin_set_driver_status(p_driver uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status text; v_miss text[];
begin
  if p_status not in ('pendiente', 'aprobado', 'suspendido') then
    raise exception 'Estado no válido.';
  end if;
  if not private.is_admin() then
    if not private.is_staff() then raise exception 'Solo el administrador puede hacer esto.'; end if;
    if p_status <> 'aprobado' then raise exception 'Los ayudantes solo pueden aprobar conductores.'; end if;
    if p_driver = (select auth.uid()) then raise exception 'No puedes aprobarte a ti mismo. Pídeselo al administrador.'; end if;
    select status into v_status from public.drivers where id = p_driver;
    if v_status is null then raise exception 'Conductor no encontrado.'; end if;
    if v_status <> 'pendiente' then raise exception 'Solo el administrador puede reactivar a un conductor suspendido.'; end if;
    v_miss := private.driver_missing(p_driver);
    if cardinality(v_miss) > 0 then
      raise exception 'Todavía no cumple los requisitos. Le falta: %.', array_to_string(v_miss, ', ');
    end if;
  end if;
  update public.drivers
     set status = p_status, online = (online and p_status = 'aprobado')
   where id = p_driver;
  if not found then
    raise exception 'Conductor no encontrado.';
  end if;
  update public.profiles
     set role = case when p_status = 'aprobado' then 'conductor' else 'pasajero' end
   where id = p_driver and role <> 'admin';
end;
$$;

-- cancel_trip: los ayudantes también pueden cancelar, y queda guardado quién canceló
do $$
declare d text;
begin
  d := pg_get_functiondef('public.cancel_trip(bigint,text)'::regprocedure);
  if position('elsif private.is_admin() and' in d) = 0
     or position('cancelled_by = ''admin'', cancelled_at = now()' in d) = 0 then
    raise exception 'cancel_trip no tiene la forma esperada';
  end if;
  d := replace(d, 'elsif private.is_admin() and', 'elsif private.is_staff() and');
  d := replace(d, 'cancelled_by = ''admin'', cancelled_at = now()', 'cancelled_by = ''admin'', cancelled_by_uid = v_uid, cancelled_at = now()');
  execute d;
end $$;

-- Negocios: el ayudante agrega y edita tiendas, pero no toca planes, pagos, dueños ni destacados
create or replace function private.business_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and not private.is_admin() then
    if tg_op = 'INSERT' then
      new.owner_id := null; new.plan := 'gratis'; new.paid_until := null; new.trial_used := false;
      new.featured_until := null; new.rating := 0; new.rating_count := 0;
      new.pm_bank := null; new.pm_phone := null; new.pm_id := null;
    else
      new.owner_id := old.owner_id; new.plan := old.plan;
      new.paid_until := old.paid_until; new.trial_used := old.trial_used; new.featured_until := old.featured_until;
      new.rating := old.rating; new.rating_count := old.rating_count;
      if private.is_staff() and old.owner_id is distinct from (select auth.uid()) then
        -- ayudante: puede aprobar (pendiente → activo), pero no suspender ni cambiar datos de cobro
        if new.status is distinct from old.status and not (old.status = 'pendiente' and new.status = 'activo') then
          new.status := old.status;
        end if;
        new.pm_bank := old.pm_bank; new.pm_phone := old.pm_phone; new.pm_id := old.pm_id;
      else
        new.status := old.status; new.is_mall := old.is_mall; new.source_note := old.source_note;
      end if;
    end if;
  end if;
  if new.mall_id is not null and (tg_op = 'INSERT' or new.mall_id is distinct from old.mall_id)
     and not exists (select 1 from public.businesses where id = new.mall_id and is_mall) then
    raise exception 'Ese centro comercial no existe.';
  end if;
  return new;
end;
$$;
drop trigger if exists businesses_guard on public.businesses;
create trigger businesses_guard before insert or update on public.businesses
  for each row execute function private.business_guard();

create or replace function private.can_edit_business_folder(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_staff() or (
    (storage.foldername(p_name))[1] ~ '^[0-9]{1,12}$'
    and private.owns_business(((storage.foldername(p_name))[1])::bigint))
$$;

-- Lo que el ayudante puede ver y hacer
alter policy trips_select on public.trips using (
  passenger_id = (select auth.uid()) or driver_id = (select auth.uid())
  or (status = 'buscando' and vehicle_type = (select private.my_driver_vehicle()))
  or (select private.is_staff()));
alter policy profiles_select on public.profiles using (
  id = (select auth.uid()) or (select private.is_staff()) or private.shares_trip(id));
alter policy drivers_select on public.drivers using (
  id = (select auth.uid()) or (select private.is_staff()) or private.has_active_trip_with(id));
alter policy driver_docs_select on storage.objects using (
  bucket_id = 'driver-docs' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select private.is_staff())));

alter policy coupons_admin_select on public.coupons using ((select private.is_staff()));
alter policy coupons_admin_insert on public.coupons with check (
  (select private.is_admin()) or ((select private.is_staff()) and owner_id is null and source = 'admin' and created_by = (select auth.uid())));

alter policy businesses_select on public.businesses using (
  status = 'activo' or owner_id = (select auth.uid()) or (select private.is_staff()));
alter policy businesses_insert_admin on public.businesses with check ((select private.is_staff()));
alter policy businesses_update on public.businesses
  using (owner_id = (select auth.uid()) or (select private.is_staff()))
  with check (owner_id = (select auth.uid()) or (select private.is_staff()));

alter policy products_select on public.products using (
  (select private.biz_full_id(business_id)) or (select private.owns_business(business_id)) or (select private.is_staff()));
alter policy products_insert on public.products with check (
  (select private.owns_business(business_id)) or (select private.is_staff()));
alter policy products_update on public.products
  using ((select private.owns_business(business_id)) or (select private.is_staff()))
  with check ((select private.owns_business(business_id)) or (select private.is_staff()));
alter policy products_delete on public.products using (
  (select private.owns_business(business_id)) or (select private.is_staff()));

-- El administrador nombra y quita ayudantes
create or replace function public.admin_set_staff(p_email text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid; v_role text;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  select u.id, p.role into v, v_role from auth.users u join public.profiles p on p.id = u.id
   where lower(u.email) = lower(trim(p_email));
  if v is null then raise exception 'No hay ninguna cuenta con ese correo. La persona primero debe crear su cuenta en la app.'; end if;
  if v_role = 'admin' then raise exception 'Esa cuenta ya es administrador.'; end if;
  update public.profiles set staff = p_on where id = v;
end;
$$;

create or replace function public.admin_list_staff()
returns table (id uuid, full_name text, email text, phone text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  return query select p.id, p.full_name, u.email::text, p.phone
    from public.profiles p join auth.users u on u.id = p.id where p.staff order by p.full_name;
end;
$$;

-- Para que el ayudante vea qué le falta a cada conductor
create or replace function public.driver_requirements()
returns table (driver_id uuid, missing text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  return query select d.id, private.driver_missing(d.id) from public.drivers d;
end;
$$;

revoke all on function public.admin_set_staff(text, boolean) from public, anon;
revoke all on function public.admin_list_staff() from public, anon;
revoke all on function public.driver_requirements() from public, anon;
grant execute on function public.admin_set_staff(text, boolean) to authenticated;
grant execute on function public.admin_list_staff() to authenticated;
grant execute on function public.driver_requirements() to authenticated;
revoke all on function private.is_staff() from public, anon;
revoke all on function private.driver_missing(uuid) from public, anon;
grant execute on function private.is_staff() to authenticated;
revoke all on function private.driver_missing(uuid) from authenticated;
