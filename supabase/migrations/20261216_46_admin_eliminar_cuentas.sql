-- El administrador puede eliminar cuentas (conductores, cuentas falsas o que cometieron una falta).
-- Misma limpieza que "Eliminar mi cuenta": borra datos personales, deja viajes y pedidos como registro anónimo.
-- Solo el admin (no los ayudantes). No puede eliminar su propia cuenta ni la de otro admin. Queda registro con el motivo.
create table if not exists public.account_deletions (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  full_name text,
  was_driver boolean not null default false,
  reason text not null,
  deleted_by uuid not null,
  created_at timestamptz not null default now()
);
alter table public.account_deletions enable row level security;
drop policy if exists account_deletions_admin on public.account_deletions;
create policy account_deletions_admin on public.account_deletions for select to authenticated using ((select private.is_admin()));
revoke insert, update, delete on public.account_deletions from anon, authenticated;

create or replace function private.wipe_account(v uuid, p_check_debt boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  d public.drivers; p public.profiles; files text[] := '{}'; debt numeric;
begin
  if v is null then raise exception 'Falta la cuenta.'; end if;
  select * into p from public.profiles where id = v;
  if p.role = 'admin' then raise exception 'La cuenta de administrador no se puede eliminar.'; end if;
  if exists (select 1 from public.trips where (passenger_id = v or driver_id = v) and status in ('buscando', 'aceptado', 'llego', 'en_viaje')) then
    raise exception 'Hay un viaje en curso con esta cuenta. Termínalo o cancélalo antes de eliminarla.'; end if;
  if exists (select 1 from public.orders where customer_id = v and status in ('nuevo', 'aceptado', 'listo', 'en_camino')) then
    raise exception 'Esta cuenta tiene un pedido en curso. Espera a que termine antes de eliminarla.'; end if;
  if exists (select 1 from public.orders o join public.businesses b on b.id = o.business_id
             where b.owner_id = v and o.status in ('nuevo', 'aceptado', 'listo', 'en_camino')) then
    raise exception 'El negocio de esta cuenta tiene pedidos en curso. Atiéndelos antes de eliminarla.'; end if;
  select * into d from public.drivers where id = v;
  if found then
    debt := private.driver_debt(v);
    if p_check_debt and debt > 0 then raise exception 'Tienes $% de comisiones pendientes. Págalas antes de eliminar tu cuenta.', to_char(debt, 'FM999990.00'); end if;
    files := array_remove(array[d.license_path, d.vehicle_doc_path, d.helmet_path], null);
    update public.drivers set online = false, status = 'suspendido', lat = null, lng = null, location_at = null, heading = null, speed = null,
      pm_bank = null, pm_phone = null, pm_id = null, verified_phone = null, license_path = null, vehicle_doc_path = null, helmet_path = null,
      vehicle_desc = 'Eliminado', plate = 'DEL' || left(replace(v::text, '-', ''), 8)
    where id = v;
  end if;

  delete from public.identity_docs where user_id = v;
  delete from public.push_subscriptions where user_id = v;
  delete from public.business_views where viewer = v;
  delete from public.wheel_spins where user_id = v;
  delete from public.points_ledger where user_id = v;
  delete from public.loyalty where user_id = v;
  delete from public.trip_messages where sender = v;
  delete from public.trip_track where trip_id in (select id from public.trips where passenger_id = v or driver_id = v);

  -- Viajes y pedidos: se quedan como registro anónimo (sin nombres, teléfonos, notas ni dirección exacta)
  update public.trips set origin_label = null, dest_label = null, origin_note = null, dest_note = null, notes = null,
    pkg_desc = null, recipient_name = null, recipient_phone = null, cancel_reason = null,
    origin_lat = round(origin_lat::numeric, 2), origin_lng = round(origin_lng::numeric, 2),
    dest_lat = round(dest_lat::numeric, 2), dest_lng = round(dest_lng::numeric, 2)
  where passenger_id = v;
  update public.orders set customer_name = null, customer_phone = null, dest_label = null, notes = null,
    dest_lat = round(dest_lat::numeric, 2), dest_lng = round(dest_lng::numeric, 2)
  where customer_id = v;

  -- Negocio: queda sin dueño, oculto y sin datos de cobro
  update public.businesses set owner_id = null, status = 'suspendido', phone = null,
    pm_bank = null, pm_phone = null, pm_id = null, zelle_id = null, zelle_name = null
  where owner_id = v;

  if p.avatar_url is not null then files := files || ('avatars:' || split_part(p.avatar_url, '/object/public/avatars/', 2)); end if;
  update public.profiles set full_name = 'Cuenta eliminada', phone = null, avatar_url = null, role = 'pasajero', staff = false where id = v;
  return jsonb_build_object('ok', true, 'files', to_jsonb(files));
end;
$$;
revoke execute on function private.wipe_account(uuid, boolean) from public, anon, authenticated;

create or replace function public.delete_my_account()
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'Debes iniciar sesión.'; end if;
  return private.wipe_account((select auth.uid()), true);
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

create or replace function public.admin_delete_account(p_user uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare p public.profiles; r jsonb;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede eliminar cuentas.'; end if;
  if p_user is null then raise exception 'Falta la cuenta.'; end if;
  if p_user = (select auth.uid()) then raise exception 'No puedes eliminar tu propia cuenta desde aquí.'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Escribe el motivo.'; end if;
  select * into p from public.profiles where id = p_user;
  insert into public.account_deletions (user_id, full_name, was_driver, reason, deleted_by)
  values (p_user, p.full_name, exists (select 1 from public.drivers where id = p_user), left(trim(p_reason), 300), (select auth.uid()));
  r := private.wipe_account(p_user, false);
  return r;
end;
$$;
revoke execute on function public.admin_delete_account(uuid, text) from public, anon;
grant execute on function public.admin_delete_account(uuid, text) to authenticated;
