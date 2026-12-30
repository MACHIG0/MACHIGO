-- Las cuentas eliminadas ya no salen ni suman en Cobros, en el total de personas ni en la lista de personas.
-- No se borra nada: sus viajes y pagos siguen en el historial.
create or replace function private.acc_gone(p_user uuid) returns boolean
language sql stable security definer set search_path to '' as $f$
  select exists (select 1 from public.profiles p where p.id = p_user and p.full_name = 'Cuenta eliminada' and p.phone is null)
      or exists (select 1 from auth.users u where u.id = p_user and u.deleted_at is not null);
$f$;
revoke all on function private.acc_gone(uuid) from public, anon, authenticated;

create or replace function public.driver_balances()
 returns table(driver_id uuid, earned numeric, paid numeric, pending numeric, debt numeric, credit numeric)
 language sql stable security definer set search_path to '' as $function$
  select d.id, x.earned, x.paid,
    coalesce((select sum(amount) from public.commission_payments p where p.driver_id = d.id and p.status = 'reportado' and p.kind = 'comision'), 0),
    greatest(0, x.earned - x.paid),
    greatest(0, x.paid - x.earned)
  from public.drivers d
  cross join lateral (select
    coalesce((select sum(commission) from public.trips t where t.driver_id = d.id and t.status = 'completado'), 0) as earned,
    coalesce((select sum(amount) from public.commission_payments p where p.driver_id = d.id and p.status = 'confirmado' and p.kind = 'comision'), 0) as paid) x
  where d.id = (select auth.uid()) or (private.is_admin() and not private.acc_gone(d.id));
$function$;

do $do$
declare f text; g text;
begin
  f := pg_get_functiondef('public.admin_panel()'::regprocedure);
  g := replace(f, '(select count(*) from public.profiles)', '(select count(*) from public.profiles q where not private.acc_gone(q.id))');
  if g = f then raise exception 'admin_panel no cambió'; end if; execute g;
  f := pg_get_functiondef('public.admin_people()'::regprocedure);
  g := replace(f, 'where u.deleted_at is null', 'where not private.acc_gone(u.id)');
  if g = f then raise exception 'admin_people no cambió'; end if; execute g;
end $do$;
