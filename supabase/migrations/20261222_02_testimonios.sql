-- Testimonios reales (prueba social): solo de gente que de verdad usó MachiGo, con su permiso,
-- y el administrador los aprueba antes de mostrarse. Nunca se muestran inventados.
create table if not exists public.testimonials (
  id bigint generated always as identity primary key,
  author_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('cliente','negocio','conductor')),
  order_id bigint references public.orders(id) on delete set null,
  business_id bigint references public.businesses(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 8 and 240),
  show_name boolean not null default true,
  status text not null default 'pendiente' check (status in ('pendiente','aprobado','rechazado')),
  created_at timestamptz not null default now()
);
create unique index if not exists testimonials_one_per_order on public.testimonials (author_id, order_id) where order_id is not null;
create unique index if not exists testimonials_one_per_role on public.testimonials (author_id, kind) where order_id is null;
create index if not exists testimonials_public_idx on public.testimonials (status, created_at desc);
alter table public.testimonials enable row level security;
-- cada quien ve los suyos; todo lo demás pasa por las funciones de abajo
drop policy if exists testimonials_own on public.testimonials;
create policy testimonials_own on public.testimonials for select to authenticated using (author_id = (select auth.uid()));
revoke insert, update, delete on public.testimonials from anon, authenticated;

create or replace function public.testimonial_submit(p_kind text, p_body text, p_show_name boolean, p_order bigint default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_biz bigint; v_id bigint; v_body text := btrim(coalesce(p_body, ''));
begin
  if v_uid is null then raise exception 'Inicia sesión.'; end if;
  if char_length(v_body) < 8 then raise exception 'Escribe al menos una frase corta.'; end if;
  if char_length(v_body) > 240 then raise exception 'Máximo 240 letras.'; end if;
  if p_kind = 'cliente' then
    select business_id into v_biz from orders where id = p_order and customer_id = v_uid and status = 'entregado';
    if v_biz is null then raise exception 'Solo puedes opinar de un pedido que ya recibiste.'; end if;
  elsif p_kind = 'negocio' then
    select b.id into v_biz from businesses b where b.owner_id = v_uid and exists (select 1 from orders o where o.business_id = b.id and o.status = 'entregado') order by b.id limit 1;
    if v_biz is null then raise exception 'Podrás opinar cuando entregues tu primer pedido.'; end if;
    p_order := null;
  elsif p_kind = 'conductor' then
    if (select count(*) from trips where driver_id = v_uid and status = 'completado') < 3 then raise exception 'Podrás opinar después de 3 viajes completados.'; end if;
    p_order := null; v_biz := null;
  else raise exception 'Tipo no válido.'; end if;
  insert into testimonials (author_id, kind, order_id, business_id, body, show_name)
  values (v_uid, p_kind, p_order, v_biz, v_body, coalesce(p_show_name, true))
  returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'Ya nos dejaste tu opinión. ¡Gracias!';
end $$;

-- públicos: solo aprobados; el nombre sale como "María G." o solo iniciales si así lo pidió
create or replace function public.testimonials_public(p_business bigint default null, p_limit int default 12)
returns table (id bigint, kind text, who text, body text, business_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.kind,
    case when coalesce(btrim(p.full_name), '') = '' then 'Usuario de MachiGo'
         when t.show_name then split_part(btrim(p.full_name), ' ', 1) || coalesce(' ' || nullif(left(split_part(btrim(p.full_name), ' ', 2), 1), '') || '.', '')
         else upper(left(split_part(btrim(p.full_name), ' ', 1), 1)) || '.' || coalesce(upper(nullif(left(split_part(btrim(p.full_name), ' ', 2), 1), '')) || '.', '') end,
    t.body, b.name, t.created_at
  from testimonials t join profiles p on p.id = t.author_id left join businesses b on b.id = t.business_id
  where t.status = 'aprobado' and (p_business is null or t.business_id = p_business)
  order by t.created_at desc limit least(greatest(coalesce(p_limit, 12), 1), 40)
$$;

create or replace function public.admin_testimonials()
returns table (id bigint, kind text, author text, body text, show_name boolean, business_name text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'admin') then raise exception 'Solo el administrador.'; end if;
  return query select t.id, t.kind, p.full_name, t.body, t.show_name, b.name, t.status, t.created_at
    from testimonials t join profiles p on p.id = t.author_id left join businesses b on b.id = t.business_id
    order by (t.status = 'pendiente') desc, t.created_at desc limit 100;
end $$;

create or replace function public.admin_testimonial_set(p_id bigint, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'admin') then raise exception 'Solo el administrador.'; end if;
  if p_status not in ('aprobado','rechazado','pendiente') then raise exception 'Estado no válido.'; end if;
  update testimonials set status = p_status where id = p_id;
end $$;

-- contador real de pedidos entregados en la semana (la app solo lo muestra si es un número que da confianza)
create or replace function public.vitrina_week_stats()
returns table (delivered_7d int, trips_7d int)
language sql stable security definer set search_path = public as $$
  select (select count(*)::int from orders where status = 'entregado' and created_at > now() - interval '7 days'),
         (select count(*)::int from trips where status = 'completado' and created_at > now() - interval '7 days')
$$;

revoke all on function public.testimonial_submit(text, text, boolean, bigint), public.admin_testimonials(), public.admin_testimonial_set(bigint, text) from public, anon;
grant execute on function public.testimonial_submit(text, text, boolean, bigint), public.admin_testimonials(), public.admin_testimonial_set(bigint, text) to authenticated;
grant execute on function public.testimonials_public(bigint, int), public.vitrina_week_stats() to anon, authenticated;
