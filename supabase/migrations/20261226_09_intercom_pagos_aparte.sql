-- La deuda de comisiones y el abono del intercomunicador van totalmente aparte: cada pago dice de qué es y nunca se reparte.
alter table public.commission_payments add column kind text not null default 'comision' check (kind in ('comision', 'intercom'));

create or replace function private.payment_split() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_owed numeric;
begin
  new.abono := 0;
  if new.kind <> 'intercom' or new.status <> 'confirmado' then return new; end if;
  perform 1 from public.intercom_funds where driver_id = new.driver_id for update;
  v_owed := private.intercom_saved(new.driver_id)
    - greatest(0, coalesce((select sum(abono) from public.commission_payments where driver_id = new.driver_id and status = 'confirmado' and id is distinct from new.id), 0)
      - coalesce((select sum(refunded) from public.intercom_refunds where driver_id = new.driver_id), 0));
  if tg_op = 'UPDATE' and old.status = 'confirmado' and new.amount <= old.amount then new.abono := new.amount; return new; end if;
  if new.amount > v_owed then raise exception 'Ese conductor solo tiene $% por entregar de su intercomunicador.', to_char(greatest(v_owed, 0), 'FM990.00'); end if;
  new.abono := new.amount;
  return new;
end $$;

drop function public.report_payment(numeric, text);
create function public.report_payment(p_amount numeric, p_reference text, p_kind text default 'comision') returns public.commission_payments
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); r public.commission_payments; v_owed numeric;
begin
  if not exists (select 1 from public.drivers where id = v_uid) then raise exception 'Solo los conductores pueden reportar pagos.'; end if;
  if p_kind not in ('comision', 'intercom') then raise exception 'Tipo de pago no válido.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000 then raise exception 'Monto no válido.'; end if;
  if length(trim(coalesce(p_reference, ''))) < 4 then raise exception 'Escribe la referencia del Pago Móvil (al menos 4 dígitos).'; end if;
  if (select count(*) from public.commission_payments where driver_id = v_uid and status = 'reportado') >= 5 then
    raise exception 'Ya tienes 5 pagos esperando revisión. Espera que MachiGo los confirme.';
  end if;
  if p_kind = 'intercom' then
    v_owed := private.intercom_saved(v_uid) - private.intercom_paid(v_uid)
      - coalesce((select sum(amount) from public.commission_payments where driver_id = v_uid and status = 'reportado' and kind = 'intercom'), 0);
    if round(p_amount, 2) > v_owed then raise exception 'De tu intercomunicador solo te faltan $% por reportar.', to_char(greatest(v_owed, 0), 'FM990.00'); end if;
  end if;
  insert into public.commission_payments (driver_id, amount, reference, kind) values (v_uid, round(p_amount, 2), left(trim(p_reference), 40), p_kind) returning * into r;
  return r;
end $$;
revoke all on function public.report_payment(numeric, text, text) from public, anon;
grant execute on function public.report_payment(numeric, text, text) to authenticated;

drop function public.admin_add_payment(uuid, numeric, text);
create function public.admin_add_payment(p_driver uuid, p_amount numeric, p_note text default null, p_kind text default 'comision') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000 then raise exception 'Monto no válido.'; end if;
  insert into public.commission_payments (driver_id, amount, reference, status, note, reviewed_at, kind)
  values (p_driver, round(p_amount, 2), 'registrado por admin', 'confirmado', left(p_note, 120), now(), p_kind);
end $$;
revoke all on function public.admin_add_payment(uuid, numeric, text, text) from public, anon;
grant execute on function public.admin_add_payment(uuid, numeric, text, text) to authenticated;

create or replace function private.driver_debt(p_driver uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select greatest(0,
    coalesce((select sum(commission) from public.trips where driver_id = p_driver and status = 'completado'), 0)
    - coalesce((select sum(amount) from public.commission_payments where driver_id = p_driver and status = 'confirmado' and kind = 'comision'), 0));
$$;
create or replace function public.driver_balances()
 returns table(driver_id uuid, earned numeric, paid numeric, pending numeric, debt numeric, credit numeric)
 language sql stable security definer set search_path = '' as $$
  select d.id, x.earned, x.paid,
    coalesce((select sum(amount) from public.commission_payments p where p.driver_id = d.id and p.status = 'reportado' and p.kind = 'comision'), 0),
    greatest(0, x.earned - x.paid),
    greatest(0, x.paid - x.earned)
  from public.drivers d
  cross join lateral (select
    coalesce((select sum(commission) from public.trips t where t.driver_id = d.id and t.status = 'completado'), 0) as earned,
    coalesce((select sum(amount) from public.commission_payments p where p.driver_id = d.id and p.status = 'confirmado' and p.kind = 'comision'), 0) as paid) x
  where d.id = (select auth.uid()) or private.is_admin();
$$;

-- El abono solo sale de carreras pedidas después de activarlo (nunca de viajes anteriores ni del que esté en curso)
do $$ declare d text := pg_get_functiondef('private.intercom_on_trip()'::regprocedure); a text := 'if not found then return null; end if;
    select intercom_pct'; begin
  if position(a in d) = 0 then raise exception 'no encontrado'; end if;
  execute replace(d, a, 'if not found or new.created_at < f.mode_at then return null; end if;
    select intercom_pct');
end $$;
