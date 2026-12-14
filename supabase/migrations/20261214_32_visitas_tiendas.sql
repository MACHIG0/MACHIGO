-- Visitas a las tiendas de la Vitrina, vistas por el admin en el perfil de cada tienda.
-- Las visitas del admin y de los ayudantes (staff) NO se cuentan.
-- Cada fila de business_views = una persona que entró a esa tienda ese día (hora de Venezuela).

create or replace function public.biz_view(p_business bigint)
returns void language sql security definer set search_path = '' as $$
  insert into public.business_views (business_id, viewer, day)
  select b.id, (select auth.uid()), private.vz_today() from public.businesses b
   where b.id = p_business and b.status = 'activo' and b.owner_id is distinct from (select auth.uid())
     and (select auth.uid()) is not null and not private.is_staff()
  on conflict do nothing;
$$;

-- Se borran las visitas que ya habían hecho el admin y los ayudantes
delete from public.business_views v using public.profiles p
 where p.id = v.viewer and (p.role = 'admin' or p.staff);

create or replace function private.staff_viewer(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_id and (role = 'admin' or staff));
$$;
revoke all on function private.staff_viewer(uuid) from public, anon;

create or replace function public.biz_stats(p_business bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.owns_business(p_business) or private.is_admin()) then raise exception 'No autorizado.'; end if;
  return jsonb_build_object(
    'views', (select count(*) from public.business_views where business_id = p_business and day > private.vz_today() - 30
                and not private.staff_viewer(viewer)),
    'orders', (select count(*) from public.orders where business_id = p_business and created_at > now() - interval '30 days'
                and status not in ('cancelado', 'rechazado')),
    'sales', (select coalesce(sum(subtotal), 0) from public.orders where business_id = p_business
                and created_at > now() - interval '30 days' and status = 'entregado'));
end;
$$;

-- Resumen de visitas por tienda (solo admin). p_business null = todas.
create or replace function public.biz_views_admin(p_business bigint default null)
returns table (business_id bigint, hoy integer, d7 integer, d30 integer, total integer, personas integer)
language plpgsql stable security definer set search_path = '' as $$
declare v_today date := private.vz_today();
begin
  if not private.is_admin() then raise exception 'No autorizado.'; end if;
  return query
  select v.business_id,
         count(*) filter (where v.day = v_today)::int,
         count(*) filter (where v.day > v_today - 7)::int,
         count(*) filter (where v.day > v_today - 30)::int,
         count(*)::int,
         count(distinct v.viewer)::int
    from public.business_views v
   where (p_business is null or v.business_id = p_business)
     and not private.staff_viewer(v.viewer)
   group by v.business_id;
end;
$$;
revoke all on function public.biz_views_admin(bigint) from public, anon;
grant execute on function public.biz_views_admin(bigint) to authenticated;
