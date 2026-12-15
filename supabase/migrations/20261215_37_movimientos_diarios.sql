-- Movimientos (la comisión es neta: ya descuenta los cupones que paga la app al conductor):
-- Movimientos: lo que se hace cada día (solo servicios completados, sin cancelados). Solo admin.
drop function if exists public.admin_daily_moves(integer);
create or replace function public.admin_daily_moves(p_days integer default 30)
returns table (day date, servicios integer, viajes integer, envios integer, moto integer, carro integer,
               cobrado numeric, descuentos numeric, comision numeric, conductores integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  return query
  select (t.completed_at at time zone 'America/Caracas')::date as day,
         count(*)::int,
         count(*) filter (where t.service = 'viaje')::int,
         count(*) filter (where t.service = 'envio')::int,
         count(*) filter (where t.vehicle_type = 'moto')::int,
         count(*) filter (where t.vehicle_type = 'carro')::int,
         coalesce(sum(t.total), 0)::numeric,
         coalesce(sum(t.discount), 0)::numeric,
         coalesce(sum(t.commission), 0)::numeric,
         count(distinct t.driver_id)::int
  from public.trips t
  where t.status = 'completado' and t.completed_at is not null
    and t.completed_at >= ((now() at time zone 'America/Caracas')::date - greatest(1, least(coalesce(p_days, 30), 366)) + 1)::timestamp at time zone 'America/Caracas'
  group by 1 order by 1 desc;
end $$;
revoke all on function public.admin_daily_moves(integer) from public, anon;
grant execute on function public.admin_daily_moves(integer) to authenticated;
