-- Niveles de los negocios (Bronce, Plata, Oro) por ventas entregadas y buena atención en los últimos 90 días.
-- Máximo 3 ventas por cliente, para que nadie suba con pedidos de un amigo. El premio es la insignia y salir más arriba: no cuesta dinero.
alter table public.businesses add column level smallint not null default 0 check (level between 0 and 3);

create function private.biz_level_calc(p_business bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  with o as (select * from public.orders where business_id = p_business and items_count > 0 and created_at > now() - interval '90 days'),
  sale as (select coalesce(sum(least(c, 3)), 0)::int n, coalesce(sum(c), 0)::int tot from (select count(*) c from o where status = 'entregado' group by customer_id) x),
  bad as (select count(*)::int n from o where status = 'rechazado' or (status = 'cancelado' and (cancel_reason = 'La tienda no responde' or late_n >= 2))),
  r as (select count(rating)::int n, round(avg(rating), 2) a from o where rating is not null),
  v as (select sale.n sales, case when sale.tot + bad.n = 0 then 100 else round(100.0 * sale.tot / (sale.tot + bad.n))::int end att, r.n rn, r.a ra from sale, bad, r)
  select jsonb_build_object('sales', sales, 'att', att, 'ratings', rn, 'rating', ra, 'level',
    case when sales >= 50 and att >= 90 and (rn < 3 or ra >= 4.5) then 3
         when sales >= 20 and att >= 80 and (rn < 3 or ra >= 4.2) then 2
         when sales >= 5 and att >= 70 and (rn < 3 or ra >= 4.0) then 1 else 0 end) from v;
$$;

create function private.biz_level_set(p_business bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v int := (private.biz_level_calc(p_business) ->> 'level')::int; b public.businesses;
begin
  select * into b from public.businesses where id = p_business for update;
  if b.id is null or b.level = v then return; end if;
  update public.businesses set level = v where id = b.id;
  if v > b.level and b.owner_id is not null then
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', b.owner_id, 'url', './?v=biz', 'tag', 'level-' || b.id,
      'title', (array['🥉', '🥈', '🥇'])[v] || ' ¡' || b.name || ' ahora es nivel ' || (array['Bronce', 'Plata', 'Oro'])[v] || '!',
      'body', 'Lo ganaste vendiendo y atendiendo bien. Tu insignia ya se ve en la Vitrina.'));
  end if;
end $$;

create function private.order_level() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('entregado', 'rechazado', 'cancelado') and (new.status is distinct from old.status or new.rating is distinct from old.rating) then
    perform private.biz_level_set(new.business_id);
  end if;
  return null;
end $$;
create trigger orders_level after update of status, rating on public.orders for each row execute function private.order_level();

create function private.biz_levels_refresh() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select b.id from public.businesses b where b.level > 0 or exists (select 1 from public.orders o where o.business_id = b.id and o.created_at > now() - interval '90 days') loop
    perform private.biz_level_set(r.id);
  end loop;
end $$;
select cron.schedule('niveles-negocios', '17 13 * * *', 'select private.biz_levels_refresh()');

create function public.biz_level(p_business bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.owns_business(p_business) or private.is_staff()) then raise exception 'Ese negocio no es tuyo.'; end if;
  return private.biz_level_calc(p_business);
end $$;
revoke all on function private.biz_level_calc(bigint), private.biz_level_set(bigint), private.order_level(), private.biz_levels_refresh() from public, anon, authenticated;
revoke all on function public.biz_level(bigint) from public, anon;
grant execute on function public.biz_level(bigint) to authenticated;
update public.businesses b set level = (private.biz_level_calc(b.id) ->> 'level')::int where exists (select 1 from public.orders o where o.business_id = b.id);
