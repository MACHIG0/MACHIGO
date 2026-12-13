-- MachiGo · Cobro de comisiones a conductores y datos de Pago Móvil
-- El pasajero le paga al conductor; el conductor le debe a MachiGo la comisión.
-- Deuda = comisiones de servicios completados − pagos confirmados por el admin.

----------------------------------------------------------------------
-- 1. Datos de Pago Móvil
----------------------------------------------------------------------
alter table public.drivers
  add column pm_bank text check (pm_bank ~ '^[0-9]{4} [^<>]{2,40}$'),
  add column pm_phone text check (pm_phone ~ '^04[0-9]{9}$'),
  add column pm_id text check (pm_id ~ '^[VEJPG]-[0-9]{5,10}$');
grant insert (pm_bank, pm_phone, pm_id) on public.drivers to authenticated;
grant update (pm_bank, pm_phone, pm_id) on public.drivers to authenticated;

alter table public.app_settings
  add column mg_pm_bank text check (mg_pm_bank ~ '^[0-9]{4} [^<>]{2,40}$'),
  add column mg_pm_phone text check (mg_pm_phone ~ '^04[0-9]{9}$'),
  add column mg_pm_id text check (mg_pm_id ~ '^[VEJPG]-[0-9]{5,10}$'),
  add column mg_pm_name text check (length(mg_pm_name) <= 80),
  add column debt_limit numeric(10, 2) not null default 10 check (debt_limit between 0 and 10000);

----------------------------------------------------------------------
-- 2. Pagos de comisión (el conductor reporta, el admin confirma)
----------------------------------------------------------------------
create table public.commission_payments (
  id bigint generated always as identity primary key,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  amount numeric(10, 2) not null check (amount > 0 and amount <= 10000),
  reference text check (length(reference) <= 40),
  status text not null default 'reportado' check (status in ('reportado', 'confirmado', 'rechazado')),
  note text check (length(note) <= 120),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index commission_payments_driver_idx on public.commission_payments (driver_id, created_at desc);
alter table public.commission_payments enable row level security;
revoke all on public.commission_payments from anon, authenticated;
grant select on public.commission_payments to authenticated;
create policy commission_payments_select on public.commission_payments for select to authenticated
  using (driver_id = (select auth.uid()) or (select private.is_admin()));

-- Deuda actual de un conductor
create or replace function private.driver_debt(p_driver uuid)
returns numeric language sql stable security definer set search_path = ''
as $$
  select greatest(0,
    coalesce((select sum(commission) from public.trips where driver_id = p_driver and status = 'completado'), 0)
    - coalesce((select sum(amount) from public.commission_payments where driver_id = p_driver and status = 'confirmado'), 0));
$$;
revoke execute on function private.driver_debt(uuid) from public, anon;
grant execute on function private.driver_debt(uuid) to authenticated;

create index trips_driver_done_idx on public.trips (driver_id) where status = 'completado';

-- Con deuda por encima del límite no se puede conectar
drop policy drivers_update on public.drivers;
create policy drivers_update on public.drivers for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and (not online or (status = 'aprobado'
    and private.driver_debt(id) <= (select debt_limit from public.app_settings where id = 1))));

-- Al completar un servicio: cuenta el viaje y, si la deuda pasó el límite, lo desconecta
create or replace function private.count_completed_trip()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'completado' and old.status is distinct from 'completado' and new.driver_id is not null then
    update public.drivers
       set trips_done = trips_done + 1,
           online = online and private.driver_debt(new.driver_id) <= (select debt_limit from public.app_settings where id = 1)
     where id = new.driver_id;
  end if;
  return new;
end;
$$;

-- Saldos: el admin ve todos; el conductor, el suyo
create or replace function public.driver_balances()
returns table (driver_id uuid, earned numeric, paid numeric, pending numeric, debt numeric)
language sql stable security definer set search_path = ''
as $$
  select d.id,
    coalesce((select sum(commission) from public.trips t where t.driver_id = d.id and t.status = 'completado'), 0),
    coalesce((select sum(amount) from public.commission_payments p where p.driver_id = d.id and p.status = 'confirmado'), 0),
    coalesce((select sum(amount) from public.commission_payments p where p.driver_id = d.id and p.status = 'reportado'), 0),
    private.driver_debt(d.id)
  from public.drivers d
  where d.id = (select auth.uid()) or private.is_admin();
$$;

-- El conductor reporta un pago que hizo por Pago Móvil
create or replace function public.report_payment(p_amount numeric, p_reference text)
returns public.commission_payments language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  r public.commission_payments;
begin
  if not exists (select 1 from public.drivers where id = v_uid) then
    raise exception 'Solo los conductores pueden reportar pagos.';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000 then
    raise exception 'Monto no válido.';
  end if;
  if length(trim(coalesce(p_reference, ''))) < 4 then
    raise exception 'Escribe la referencia del Pago Móvil (al menos 4 dígitos).';
  end if;
  if (select count(*) from public.commission_payments where driver_id = v_uid and status = 'reportado') >= 5 then
    raise exception 'Ya tienes 5 pagos esperando revisión. Espera que MachiGo los confirme.';
  end if;
  insert into public.commission_payments (driver_id, amount, reference)
  values (v_uid, round(p_amount, 2), left(trim(p_reference), 40))
  returning * into r;
  return r;
end;
$$;

-- El admin confirma o rechaza un pago reportado
create or replace function public.admin_review_payment(p_payment bigint, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo el administrador puede hacer esto.';
  end if;
  if p_status not in ('confirmado', 'rechazado') then
    raise exception 'Estado no válido.';
  end if;
  update public.commission_payments
     set status = p_status, note = left(p_note, 120), reviewed_at = now()
   where id = p_payment and status = 'reportado';
  if not found then
    raise exception 'Ese pago ya fue revisado.';
  end if;
end;
$$;

-- El admin registra un pago recibido directamente (efectivo, transferencia)
create or replace function public.admin_add_payment(p_driver uuid, p_amount numeric, p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo el administrador puede hacer esto.';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000 then
    raise exception 'Monto no válido.';
  end if;
  insert into public.commission_payments (driver_id, amount, reference, status, note, reviewed_at)
  values (p_driver, round(p_amount, 2), 'registrado por admin', 'confirmado', left(p_note, 120), now());
end;
$$;

revoke execute on function public.driver_balances(), public.report_payment(numeric, text),
  public.admin_review_payment(bigint, text, text), public.admin_add_payment(uuid, numeric, text) from public, anon;
grant execute on function public.driver_balances(), public.report_payment(numeric, text),
  public.admin_review_payment(bigint, text, text), public.admin_add_payment(uuid, numeric, text) to authenticated;
