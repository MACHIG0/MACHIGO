-- Ayudantes: pueden quitar conductores (suspender o eliminar la cuenta) y tiendas (suspender o borrar), como el admin.
-- Límites: no pueden tocar al admin, a otro ayudante ni a sí mismos; reactivar lo suspendido sigue siendo solo del admin.
-- Cada tienda borrada queda registrada (quién y cuándo).

create or replace function public.admin_set_driver_status(p_driver uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status text; v_miss text[];
begin
  if p_status not in ('pendiente', 'aprobado', 'suspendido') then raise exception 'Estado no válido.'; end if;
  if not private.is_admin() then
    if not private.is_staff() then raise exception 'Solo el administrador puede hacer esto.'; end if;
    if p_driver = (select auth.uid()) then raise exception 'No puedes cambiar tu propia cuenta. Pídeselo al administrador.'; end if;
    if exists (select 1 from public.profiles where id = p_driver and (role = 'admin' or staff)) then raise exception 'No puedes cambiar la cuenta del administrador ni de otro ayudante.'; end if;
    select status into v_status from public.drivers where id = p_driver;
    if v_status is null then raise exception 'Conductor no encontrado.'; end if;
    if p_status = 'aprobado' then
      if v_status <> 'pendiente' then raise exception 'Solo el administrador puede reactivar a un conductor suspendido.'; end if;
      v_miss := private.driver_missing(p_driver);
      if cardinality(v_miss) > 0 then raise exception 'Todavía no cumple los requisitos. Le falta: %.', array_to_string(v_miss, ', '); end if;
    elsif p_status = 'pendiente' then
      raise exception 'Los ayudantes pueden aprobar o suspender conductores.';
    end if;
  end if;
  update public.drivers set status = p_status, online = (online and p_status = 'aprobado') where id = p_driver;
  if not found then raise exception 'Conductor no encontrado.'; end if;
  update public.profiles set role = case when p_status = 'aprobado' then 'conductor' else 'pasajero' end where id = p_driver and role <> 'admin';
end;
$$;

create or replace function public.admin_delete_account(p_user uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.profiles; r jsonb;
begin
  if not private.is_staff() then raise exception 'Solo el administrador o un ayudante puede eliminar cuentas.'; end if;
  if p_user is null then raise exception 'Falta la cuenta.'; end if;
  if p_user = (select auth.uid()) then raise exception 'No puedes eliminar tu propia cuenta desde aquí.'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Escribe el motivo.'; end if;
  select * into p from public.profiles where id = p_user;
  if not private.is_admin() then
    if p.role = 'admin' or coalesce(p.staff, false) then raise exception 'No puedes eliminar la cuenta del administrador ni de otro ayudante.'; end if;
    if not exists (select 1 from public.drivers where id = p_user) then raise exception 'Los ayudantes solo pueden eliminar cuentas de conductores.'; end if;
  end if;
  insert into public.account_deletions (user_id, full_name, was_driver, reason, deleted_by)
  values (p_user, p.full_name, exists (select 1 from public.drivers where id = p_user), left(trim(p_reason), 300), (select auth.uid()));
  r := private.wipe_account(p_user, false);
  return r;
end;
$$;

-- Tiendas: el ayudante puede suspender (y aprobar las pendientes); reactivar una suspendida sigue siendo del admin.
create or replace function private.business_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and not private.is_admin() then
    if tg_op = 'INSERT' then
      new.owner_id := null; new.plan := 'gratis'; new.paid_until := null; new.trial_used := false; new.featured_until := null;
      new.rating := 0; new.rating_count := 0; new.pm_bank := null; new.pm_phone := null; new.pm_id := null; new.zelle_id := null; new.zelle_name := null;
    else
      new.owner_id := old.owner_id; new.plan := old.plan; new.paid_until := old.paid_until; new.trial_used := old.trial_used;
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
  if new.mall_id is not null and (tg_op = 'INSERT' or new.mall_id is distinct from old.mall_id)
     and not exists (select 1 from public.businesses where id = new.mall_id and is_mall) then
    raise exception 'Ese centro comercial no existe.';
  end if;
  return new;
end;
$$;

drop policy if exists businesses_delete_admin on public.businesses;
create policy businesses_delete_staff on public.businesses for delete to authenticated
  using ((select private.is_staff()) and (owner_id is distinct from (select auth.uid()) or (select private.is_admin())));

create table if not exists public.business_deletions (
  id bigint generated always as identity primary key,
  business_id bigint not null,
  name text,
  owner_id uuid,
  plan text,
  deleted_by uuid,
  at timestamptz not null default now()
);
alter table public.business_deletions enable row level security;
revoke all on public.business_deletions from anon, authenticated;
grant select on public.business_deletions to authenticated;
create policy business_deletions_admin on public.business_deletions for select to authenticated using ((select private.is_admin()));

create or replace function private.log_business_delete() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.business_deletions (business_id, name, owner_id, plan, deleted_by)
  values (old.id, old.name, old.owner_id, old.plan, (select auth.uid()));
  return old;
end;
$$;
drop trigger if exists businesses_log_delete on public.businesses;
create trigger businesses_log_delete after delete on public.businesses for each row execute function private.log_business_delete();
