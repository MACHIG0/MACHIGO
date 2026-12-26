-- Retiro del beneficio antes de instalar: se devuelve lo ya entregado y se anula lo pendiente. El libro y los pagos no se borran.
create table public.intercom_refunds (
  id bigint generated always as identity primary key,
  driver_id uuid not null references public.intercom_funds(driver_id) on delete cascade,
  saved numeric not null,     -- abonado que se cierra
  refunded numeric not null check (refunded >= 0),  -- lo que ya había entregado y se le devolvió
  by_admin uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index intercom_refunds_driver on public.intercom_refunds (driver_id, created_at desc);
alter table public.intercom_refunds enable row level security;
create policy intercom_refunds_select on public.intercom_refunds for select to authenticated using (driver_id = (select auth.uid()) or (select private.is_admin()));
revoke all on public.intercom_refunds from anon, authenticated;
grant select on public.intercom_refunds to authenticated;
alter table public.intercom_funds add column left_at timestamptz;

create or replace function private.intercom_paid(p_driver uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select greatest(0, coalesce((select sum(abono) from public.commission_payments where driver_id = p_driver and status = 'confirmado'), 0)
    - coalesce((select sum(refunded) from public.intercom_refunds where driver_id = p_driver), 0));
$$;
create or replace function private.intercom_saved(p_driver uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(abono) from public.intercom_ledger where driver_id = p_driver), 0)
    - coalesce((select sum(saved) from public.intercom_refunds where driver_id = p_driver), 0);
$$;
create or replace function private.payment_split() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_debt numeric; v_owed numeric;
begin
  if new.status <> 'confirmado' then new.abono := 0; return new; end if;
  if tg_op = 'UPDATE' and old.status = 'confirmado' and new.amount = old.amount then new.abono := old.abono; return new; end if;
  perform 1 from public.intercom_funds where driver_id = new.driver_id for update;
  if not found then new.abono := 0; return new; end if;
  select coalesce((select sum(commission) from public.trips where driver_id = new.driver_id and status = 'completado'), 0)
       - coalesce((select sum(amount - abono) from public.commission_payments where driver_id = new.driver_id and status = 'confirmado' and id is distinct from new.id), 0) into v_debt;
  select private.intercom_saved(new.driver_id)
       - greatest(0, coalesce((select sum(abono) from public.commission_payments where driver_id = new.driver_id and status = 'confirmado' and id is distinct from new.id), 0)
         - coalesce((select sum(refunded) from public.intercom_refunds where driver_id = new.driver_id), 0)) into v_owed;
  new.abono := least(greatest(new.amount - greatest(v_debt, 0), 0), greatest(v_owed, 0));
  return new;
end $$;
create or replace function private.intercom_info(p_driver uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', s.intercom_on, 'price', s.intercom_price, 'goal', coalesce(f.goal, s.intercom_driver),
    'mg', s.intercom_price - coalesce(f.goal, s.intercom_driver), 'pct', s.intercom_pct, 'com', s.commission_pct,
    'moto', d.status = 'aprobado' and coalesce(d.vehicle_type = 'moto' or (d.alt_vehicle_type = 'moto' and d.alt_status = 'aprobado'), false),
    'mode', coalesce(f.mode, 'normal'), 'helmets', coalesce(f.helmets_ok, false), 'joined', f.driver_id is not null and f.left_at is null,
    'saved', x.saved, 'paid', x.paid, 'owed', greatest(0, x.saved - x.paid), 'trips', l.n, 'commission', l.com,
    'completed_at', f.completed_at, 'installed_at', f.installed_at, 'left_at', f.left_at, 'refunded', r.refunded)
  from public.drivers d cross join public.app_settings s left join public.intercom_funds f on f.driver_id = d.id
  cross join lateral (select private.intercom_saved(d.id) saved, private.intercom_paid(d.id) paid) x
  cross join lateral (select coalesce(sum(refunded), 0) refunded, max(created_at) last from public.intercom_refunds where driver_id = d.id) r
  cross join lateral (select count(*) n, coalesce(sum(commission), 0) com from public.intercom_ledger where driver_id = d.id and (r.last is null or created_at > r.last)) l
  where d.id = p_driver and s.id = 1;
$$;
create or replace function public.intercom_mode(p_abono boolean, p_helmets boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := (select auth.uid()); i jsonb := private.intercom_info(v);
begin
  if i is null then raise exception 'Solo para conductores de MachiGo.'; end if;
  if p_abono then
    if not (i ->> 'on')::boolean then raise exception 'El beneficio del intercomunicador no está disponible ahora.'; end if;
    if not (i ->> 'moto')::boolean then raise exception 'Este beneficio es para conductores de moto aprobados.'; end if;
    if not (coalesce(p_helmets, false) or (i ->> 'helmets')::boolean) then raise exception 'Confirma que tienes dos cascos cerrados: el tuyo y el del pasajero.'; end if;
    if i ->> 'completed_at' is not null then raise exception 'Ya completaste tu abono. ¡No tienes que abonar más!'; end if;
    insert into public.intercom_funds (driver_id, mode, goal, helmets_ok) values (v, 'abono', (i ->> 'goal')::numeric, true)
    on conflict (driver_id) do update set mode = 'abono', mode_at = now(), helmets_ok = true, left_at = null;
  else
    update public.intercom_funds set mode = 'normal', mode_at = now() where driver_id = v and mode <> 'normal';
  end if;
  return private.intercom_info(v);
end $$;
create function public.admin_intercom_refund(p_driver uuid, p_amount numeric) returns numeric language plpgsql security definer set search_path = '' as $$
declare f public.intercom_funds; v_saved numeric; v_paid numeric;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  select * into f from public.intercom_funds where driver_id = p_driver for update;
  if not found or f.left_at is not null then raise exception 'Ese conductor no está en el beneficio.'; end if;
  if f.installed_at is not null then raise exception 'Ya tiene el intercomunicador instalado: no hay nada que devolver.'; end if;
  v_saved := private.intercom_saved(p_driver); v_paid := private.intercom_paid(p_driver);
  if p_amount is distinct from v_paid then raise exception 'El monto cambió: ahora son $%. Actualiza y revisa.', to_char(v_paid, 'FM990.00'); end if;
  insert into public.intercom_refunds (driver_id, saved, refunded) values (p_driver, v_saved, v_paid);
  update public.intercom_funds set mode = 'normal', mode_at = now(), completed_at = null, left_at = now() where driver_id = p_driver;
  perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', p_driver, 'url', './?v=d', 'tag', 'intercom', 'title', '🎧 Saliste del plan del intercomunicador',
    'body', case when v_paid > 0 then 'MachiGo registró la devolución de los $' || to_char(v_paid, 'FM990.00') || ' que entregaste. ' else '' end || 'Sigues con tu comisión normal.'));
  return v_paid;
end $$;
revoke all on function public.admin_intercom_refund(uuid, numeric) from public, anon;
grant execute on function public.admin_intercom_refund(uuid, numeric) to authenticated;

do $$ declare d text; a text; begin
  d := pg_get_functiondef('public.admin_backup()'::regprocedure); a := '''intercom_ledger'',';
  if position(a in d) = 0 then raise exception 'admin_backup cambió'; end if;
  execute replace(d, a, a || '''intercom_refunds'',');
  -- Quien elimina su propia cuenta no debe perder lo que entregó
  select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname = 'wipe_account'; a := 'files := array_remove(array[d.license_path';
  if position(a in d) = 0 then raise exception 'wipe_account cambió'; end if;
  execute replace(d, a, 'if p_check_debt and private.intercom_paid(v) > 0 and exists (select 1 from public.intercom_funds where driver_id = v and installed_at is null) then
      raise exception ''MachiGo tiene $% tuyos del intercomunicador. Pide tu devolución antes de eliminar tu cuenta.'', to_char(private.intercom_paid(v), ''FM990.00''); end if;
    ' || a);
end $$;
