-- Resumen del panel: una sola consulta de lectura con lo de hoy y lo pendiente.
-- El ayudante recibe solo lo que puede atender (sin dinero).
create or replace function public.admin_panel() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare adm boolean := private.is_admin(); hoy date := (now() at time zone 'America/Caracas')::date; r jsonb;
begin
  if not private.is_staff() then raise exception 'Solo el administrador puede ver esto.'; end if;
  select jsonb_build_object(
    'live', (select jsonb_build_object('on', count(*), 'moto', count(*) filter (where vehicle_type = 'moto'), 'carro', count(*) filter (where vehicle_type = 'carro'))
      from public.drivers where online and status = 'aprobado')
      || (select jsonb_build_object('wait', count(*) filter (where status = 'buscando'), 'busy', count(*) filter (where status <> 'buscando'))
      from public.trips where status in ('buscando', 'aceptado', 'llego', 'en_viaje')),
    'pend', jsonb_build_object(
      'drivers', (select count(*) from public.drivers where status = 'pendiente'),
      'alt', (select count(*) from public.drivers where alt_status = 'pendiente'),
      'photo', (select count(*) from public.drivers where status = 'aprobado' and vehicle_photo_url is not null and not coalesce(vehicle_photo_ok, false)),
      'biz', (select count(*) from public.businesses where status = 'pendiente'),
      'late', (select count(*) from public.orders where status in ('nuevo', 'aceptado') and items_count > 0
        and created_at > now() - interval '1 day' and updated_at < now() - interval '15 minutes'),
      'story', (select count(distinct s.id) from public.business_stories s join public.story_reports x on x.story_id = s.id where s.deleted_at is null and s.expires_at > now() and not coalesce(s.checked, false))
    )) into r;
  if not adm then return r; end if;
  return r || jsonb_build_object(
    'pend', (r -> 'pend') || jsonb_build_object(
      'pays', (select count(*) from public.commission_payments where status = 'reportado' and kind = 'comision'),
      'bizpays', (select count(*) from public.business_payments where status = 'reportado'),
      'infl', (select count(*) from public.influencer_applications where status = 'pendiente'),
      'testi', (select count(*) from public.testimonials where status = 'pendiente'),
      'gc', (select count(*) from public.gc_orders where status = 'pendiente')),
    -- ayer, solo hasta esta misma hora: así la comparación es justa
    'ayer', (select jsonb_build_object('n', count(*), 'total', coalesce(sum(total), 0), 'com', coalesce(sum(commission), 0)) from public.trips
      where status = 'completado' and completed_at >= (hoy - 1)::timestamp at time zone 'America/Caracas' and completed_at <= now() - interval '1 day'),
    'days', (select jsonb_agg(jsonb_build_object('d', g.d, 'n', coalesce(t.n, 0), 'total', coalesce(t.total, 0), 'com', coalesce(t.com, 0)) order by g.d)
      from (select (hoy - i)::date d from generate_series(0, 13) i) g
      left join (select (completed_at at time zone 'America/Caracas')::date d, count(*) n, sum(total) total, sum(commission) com from public.trips
        where status = 'completado' and completed_at >= (hoy - 13)::timestamp at time zone 'America/Caracas' group by 1) t on t.d = g.d),
    'debt', (select jsonb_build_object('total', coalesce(sum(b.debt), 0), 'n', count(*) filter (where b.debt > 0),
      'block', count(*) filter (where b.debt > s.debt_limit)) from public.driver_balances() b, (select debt_limit from public.app_settings where id = 1) s),
    'rate', (select bs_rate from public.app_settings where id = 1),
    'people', (select count(*) from public.profiles),
    'shops', (select count(*) from public.businesses where status = 'activo' and not is_mall));
end $$;
revoke all on function public.admin_panel() from public, anon;
grant execute on function public.admin_panel() to authenticated;
