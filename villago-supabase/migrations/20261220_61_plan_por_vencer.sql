-- VillaGo · Aviso antes de que venza el plan de la Vitrina.
-- Al dueño: 14, 7, 3 y 1 día antes, y el día que vence, con sus números reales (visitas y ventas de 30 días).
-- Al admin: el mismo día, la lista de a quién escribirle por WhatsApp.
create table if not exists public.biz_expiry_notices (
  business_id bigint not null references public.businesses(id) on delete cascade,
  paid_until date not null,
  stage smallint not null,
  sent_at timestamptz not null default now(),
  primary key (business_id, paid_until, stage)
);
alter table public.biz_expiry_notices enable row level security;
revoke all on public.biz_expiry_notices from anon, authenticated;

create or replace function private.biz_expiry_nudges()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; v_price numeric; v_today date := (now() at time zone 'America/Caracas')::date; v_n int := 0; v_list text := ''; v_title text; v_body text; v_stats text;
begin
  select biz_price into v_price from public.app_settings where id = 1;
  for r in
    select b.id, b.name, b.owner_id, b.paid_until, (b.paid_until - v_today) as left_days,
      (select count(distinct v.viewer) from public.business_views v where v.business_id = b.id and v.day > v_today - 30) as people,
      (select count(*) from public.orders o where o.business_id = b.id and o.status = 'entregado' and o.created_at > now() - interval '30 days') as sold_n,
      (select coalesce(sum(o.subtotal), 0) from public.orders o where o.business_id = b.id and o.status = 'entregado' and o.created_at > now() - interval '30 days') as sold
    from public.businesses b
    where b.status = 'activo' and b.plan = 'completo' and b.owner_id is not null
      and (b.paid_until - v_today) in (14, 7, 3, 1, 0)
      and not exists (select 1 from public.biz_expiry_notices n where n.business_id = b.id and n.paid_until = b.paid_until and n.stage = b.paid_until - v_today)
  loop
    insert into public.biz_expiry_notices (business_id, paid_until, stage) values (r.id, r.paid_until, r.left_days);
    v_stats := case when r.people > 0 then r.people || case when r.people = 1 then ' persona vio' else ' personas vieron' end || ' tu tienda en los últimos 30 días' else 'Tu tienda está en la Vitrina' end
      || case when r.sold_n > 0 then ' y vendiste $' || trim(to_char(r.sold, 'FM999990.00')) || ' por la app' else '' end || '.';
    v_title := case r.left_days when 14 then '📅 Tu plan de la Vitrina vence en 2 semanas'
      when 7 then '⏳ Faltan 7 días para que venza tu plan' when 3 then '⚠️ Quedan 3 días de tu plan en la Vitrina'
      when 1 then '⚠️ Mañana vence tu plan de la Vitrina' else '❗ Hoy vence tu plan de la Vitrina' end;
    v_body := v_stats || ' Renueva por $' || trim(to_char(v_price, 'FM999990.00')) || ' al mes para seguir recibiendo pedidos.';
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', r.owner_id, 'title', v_title, 'body', v_body, 'tag', 'biz-plan-' || r.id, 'url', './?v=biz'));
    v_n := v_n + 1;
    v_list := v_list || case when v_list = '' then '' else ' · ' end || r.name || ' (' || case when r.left_days = 0 then 'hoy' else r.left_days || 'd' end || ', ' || r.people || ' visitas' || case when r.sold_n > 0 then ', $' || trim(to_char(r.sold, 'FM999990.00')) else '' end || ')';
  end loop;
  if v_n > 0 then
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', p.id,
      'title', '📲 Escríbeles hoy: ' || v_n || case when v_n = 1 then ' plan por vencer' else ' planes por vencer' end,
      'body', left(v_list, 280), 'tag', 'adm-biz-plan', 'url', './?v=a'))
    from public.profiles p where p.role = 'admin';
  end if;
  return v_n;
end $$;
revoke all on function private.biz_expiry_nudges() from public, anon, authenticated;
select cron.schedule('plan-por-vencer', '7 14 * * *', 'select private.biz_expiry_nudges()');
