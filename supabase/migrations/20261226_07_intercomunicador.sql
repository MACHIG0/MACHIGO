-- Abono voluntario para el intercomunicador ($30: el conductor pone $18 y MachiGo $12).
-- trips NO se toca: comisión, Reto y ganancias siguen iguales. El 35% extra vive en su propio libro (intercom_ledger).
-- El conductor cobra en efectivo, por eso hay tres números: abonado (en sus carreras), pagado (ya lo entregó a MachiGo) y pendiente.
alter table public.app_settings
  add column intercom_on boolean not null default true,
  add column intercom_price numeric not null default 30,
  add column intercom_driver numeric not null default 18 check (intercom_driver > 0),
  add column intercom_pct numeric not null default 35 check (intercom_pct > 0 and intercom_pct <= 60);

create table public.intercom_funds (
  driver_id uuid primary key references public.drivers(id) on delete cascade,
  mode text not null default 'normal' check (mode in ('normal', 'abono')),
  goal numeric not null check (goal > 0),
  helmets_ok boolean not null default false,
  created_at timestamptz not null default now(),
  mode_at timestamptz not null default now(),
  completed_at timestamptz,
  installed_at timestamptz
);
create table public.intercom_ledger (
  id bigint generated always as identity primary key,
  driver_id uuid not null references public.intercom_funds(driver_id) on delete cascade,
  trip_id bigint unique references public.trips(id) on delete set null,
  price numeric not null,
  commission numeric not null,           -- el 15% de siempre (antes de descontar cupones, que paga MachiGo)
  abono numeric not null check (abono > 0),
  created_at timestamptz not null default now()
);
create index intercom_ledger_driver on public.intercom_ledger (driver_id, created_at desc);
alter table public.intercom_funds enable row level security;
alter table public.intercom_ledger enable row level security;
create policy intercom_funds_select on public.intercom_funds for select to authenticated using (driver_id = (select auth.uid()) or (select private.is_admin()));
create policy intercom_ledger_select on public.intercom_ledger for select to authenticated using (driver_id = (select auth.uid()) or (select private.is_admin()));
revoke all on public.intercom_funds, public.intercom_ledger from anon, authenticated;
grant select on public.intercom_funds, public.intercom_ledger to authenticated;

-- Cada pago confirmado se reparte: primero la comisión pendiente, lo que sobra va al intercomunicador. Queda fijo en el pago.
alter table public.commission_payments add column abono numeric not null default 0 check (abono >= 0);

create function private.intercom_paid(p_driver uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(abono), 0) from public.commission_payments where driver_id = p_driver and status = 'confirmado';
$$;
create function private.intercom_saved(p_driver uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(abono), 0) from public.intercom_ledger where driver_id = p_driver;
$$;

create function private.payment_split() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_debt numeric; v_owed numeric;
begin
  if new.status <> 'confirmado' then new.abono := 0; return new; end if;
  if tg_op = 'UPDATE' and old.status = 'confirmado' and new.amount = old.amount then new.abono := old.abono; return new; end if;
  perform 1 from public.intercom_funds where driver_id = new.driver_id for update;
  if not found then new.abono := 0; return new; end if;
  select coalesce((select sum(commission) from public.trips where driver_id = new.driver_id and status = 'completado'), 0)
       - coalesce((select sum(amount - abono) from public.commission_payments where driver_id = new.driver_id and status = 'confirmado' and id is distinct from new.id), 0) into v_debt;
  select private.intercom_saved(new.driver_id)
       - coalesce((select sum(abono) from public.commission_payments where driver_id = new.driver_id and status = 'confirmado' and id is distinct from new.id), 0) into v_owed;
  new.abono := least(greatest(new.amount - greatest(v_debt, 0), 0), greatest(v_owed, 0));
  return new;
end $$;
create trigger commission_payments_split before insert or update on public.commission_payments for each row execute function private.payment_split();

create or replace function private.driver_debt(p_driver uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select greatest(0,
    coalesce((select sum(commission) from public.trips where driver_id = p_driver and status = 'completado'), 0)
    - coalesce((select sum(amount - abono) from public.commission_payments where driver_id = p_driver and status = 'confirmado'), 0));
$$;
create or replace function public.driver_balances()
 returns table(driver_id uuid, earned numeric, paid numeric, pending numeric, debt numeric, credit numeric)
 language sql stable security definer set search_path = '' as $$
  select d.id, x.earned, x.paid,
    coalesce((select sum(amount) from public.commission_payments p where p.driver_id = d.id and p.status = 'reportado'), 0),
    greatest(0, x.earned - x.paid),
    greatest(0, x.paid - x.earned)
  from public.drivers d
  cross join lateral (select
    coalesce((select sum(commission) from public.trips t where t.driver_id = d.id and t.status = 'completado'), 0) as earned,
    coalesce((select sum(amount - abono) from public.commission_payments p where p.driver_id = d.id and p.status = 'confirmado'), 0) as paid) x
  where d.id = (select auth.uid()) or private.is_admin();
$$;

-- Al completar una carrera en modo abono
create function private.intercom_on_trip() returns trigger language plpgsql security definer set search_path = '' as $$
declare f public.intercom_funds; v_left numeric; v_ab numeric; v_pct numeric;
begin
  if new.status <> 'completado' or old.status = 'completado' or new.driver_id is null then return null; end if;
  begin
    select * into f from public.intercom_funds where driver_id = new.driver_id and mode = 'abono' for update;
    if not found then return null; end if;
    select intercom_pct into v_pct from public.app_settings where id = 1;
    v_left := f.goal - private.intercom_saved(new.driver_id);
    v_ab := least(round(new.price * v_pct / 100, 2), v_left);
    if v_ab > 0 then
      insert into public.intercom_ledger (driver_id, trip_id, price, commission, abono)
      values (new.driver_id, new.id, new.price, new.commission + coalesce(new.discount, 0), v_ab) on conflict (trip_id) do nothing;
      if not found then return null; end if;
    end if;
    if v_left - greatest(v_ab, 0) <= 0 then
      update public.intercom_funds set mode = 'normal', mode_at = now(), completed_at = coalesce(completed_at, now()) where driver_id = new.driver_id;
      perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', new.driver_id, 'url', './?v=d', 'tag', 'intercom',
        'title', '🎧 ¡Completaste tu abono del intercomunicador!', 'body', 'Ya volviste a tu comisión normal. Entra para ver el siguiente paso.'));
    end if;
  exception when others then
    raise warning 'intercom_on_trip viaje %: %', new.id, sqlerrm;  -- nunca debe impedir terminar una carrera
  end;
  return null;
end $$;
create trigger trips_intercom after update of status on public.trips for each row execute function private.intercom_on_trip();

create function private.intercom_info(p_driver uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', s.intercom_on, 'price', s.intercom_price, 'goal', coalesce(f.goal, s.intercom_driver),
    'mg', s.intercom_price - coalesce(f.goal, s.intercom_driver), 'pct', s.intercom_pct, 'com', s.commission_pct,
    'moto', d.status = 'aprobado' and coalesce(d.vehicle_type = 'moto' or (d.alt_vehicle_type = 'moto' and d.alt_status = 'aprobado'), false),
    'mode', coalesce(f.mode, 'normal'), 'helmets', coalesce(f.helmets_ok, false), 'joined', f.driver_id is not null,
    'saved', x.saved, 'paid', x.paid, 'owed', greatest(0, x.saved - x.paid), 'trips', x.n, 'commission', x.com,
    'completed_at', f.completed_at, 'installed_at', f.installed_at)
  from public.drivers d cross join public.app_settings s left join public.intercom_funds f on f.driver_id = d.id
  cross join lateral (select coalesce(sum(l.abono), 0) saved, count(*) n, coalesce(sum(l.commission), 0) com, private.intercom_paid(d.id) paid
    from public.intercom_ledger l where l.driver_id = d.id) x
  where d.id = p_driver and s.id = 1;
$$;
create function public.intercom_me() returns jsonb language sql stable security definer set search_path = '' as $$
  select private.intercom_info((select auth.uid()));
$$;
create function public.intercom_mode(p_abono boolean, p_helmets boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v uuid := (select auth.uid()); i jsonb := private.intercom_info(v);
begin
  if i is null then raise exception 'Solo para conductores de MachiGo.'; end if;
  if p_abono then
    if not (i ->> 'on')::boolean then raise exception 'El beneficio del intercomunicador no está disponible ahora.'; end if;
    if not (i ->> 'moto')::boolean then raise exception 'Este beneficio es para conductores de moto aprobados.'; end if;
    if not (coalesce(p_helmets, false) or (i ->> 'helmets')::boolean) then raise exception 'Confirma que tienes dos cascos cerrados: el tuyo y el del pasajero.'; end if;
    if i ->> 'completed_at' is not null then raise exception 'Ya completaste tu abono. ¡No tienes que abonar más!'; end if;
    insert into public.intercom_funds (driver_id, mode, goal, helmets_ok) values (v, 'abono', (i ->> 'goal')::numeric, true)
    on conflict (driver_id) do update set mode = 'abono', mode_at = now(), helmets_ok = true;
  else
    update public.intercom_funds set mode = 'normal', mode_at = now() where driver_id = v and mode <> 'normal';
  end if;
  return private.intercom_info(v);
end $$;
create function public.admin_intercom() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  return coalesce((select jsonb_agg(private.intercom_info(f.driver_id) || jsonb_build_object('id', f.driver_id, 'name', p.full_name, 'phone', p.phone, 'plate', d.plate) order by f.installed_at nulls first, f.completed_at nulls last, f.created_at)
    from public.intercom_funds f join public.drivers d on d.id = f.driver_id join public.profiles p on p.id = f.driver_id), '[]'::jsonb);
end $$;
create function public.admin_intercom_installed(p_driver uuid, p_done boolean) returns void language plpgsql security definer set search_path = '' as $$
declare f public.intercom_funds;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  select * into f from public.intercom_funds where driver_id = p_driver for update;
  if not found then raise exception 'Ese conductor no está en el beneficio.'; end if;
  if p_done and private.intercom_paid(p_driver) < f.goal then raise exception 'Todavía no ha entregado los $% completos.', to_char(f.goal, 'FM990.##'); end if;
  update public.intercom_funds set installed_at = case when p_done then now() end where driver_id = p_driver;
end $$;
revoke all on function private.intercom_paid(uuid), private.intercom_saved(uuid), private.payment_split(), private.intercom_on_trip(), private.intercom_info(uuid) from public, anon, authenticated;
revoke all on function public.intercom_me(), public.intercom_mode(boolean, boolean), public.admin_intercom(), public.admin_intercom_installed(uuid, boolean) from public, anon;
grant execute on function public.intercom_me(), public.intercom_mode(boolean, boolean), public.admin_intercom(), public.admin_intercom_installed(uuid, boolean) to authenticated;

-- La copia de seguridad incluye el fondo y su libro
do $$ declare d text := pg_get_functiondef('public.admin_backup()'::regprocedure); begin
  if position('''commission_payments'',' in d) = 0 then raise exception 'admin_backup cambió'; end if;
  execute replace(d, '''commission_payments'',', '''commission_payments'',''intercom_funds'',''intercom_ledger'',');
end $$;
