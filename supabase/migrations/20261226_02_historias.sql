-- Historias de los negocios: "Hoy en la Vitrina". Duran 24 h, máximo 3 al día por negocio.
create table public.business_stories (
  id bigint generated always as identity primary key,
  business_id bigint not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('img', 'vid')),
  path text not null unique,
  caption text check (char_length(caption) <= 120),
  product_id bigint references public.products (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  deleted_at timestamptz,                  -- borrada: no se ve, pero sigue contando para el máximo del día
  checked boolean not null default false,  -- el admin la revisó: los reportes ya no la ocultan
  views int not null default 0,
  file_gone boolean not null default false
);
create index business_stories_biz_idx on public.business_stories (business_id, created_at desc);
create index business_stories_exp_idx on public.business_stories (expires_at) where deleted_at is null;
create index business_stories_clean_idx on public.business_stories (id) where not file_gone;
create index business_stories_product_idx on public.business_stories (product_id) where product_id is not null;

create table public.story_views (
  story_id bigint not null references public.business_stories (id) on delete cascade,
  viewer uuid not null references auth.users (id) on delete cascade,
  primary key (story_id, viewer)
);
create index story_views_viewer_idx on public.story_views (viewer);
create table public.story_reports (
  story_id bigint not null references public.business_stories (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);
create index story_reports_user_idx on public.story_reports (user_id);

-- Todo pasa por las funciones de abajo: nadie lee ni escribe las tablas directamente.
alter table public.business_stories enable row level security;
alter table public.story_views enable row level security;
alter table public.story_reports enable row level security;
revoke all on public.business_stories, public.story_views, public.story_reports from anon, authenticated;
grant select, update on public.business_stories to service_role;

create function private.story_live(s public.business_stories) returns boolean
language sql stable security definer set search_path = '' as $$
  select s.deleted_at is null and s.expires_at > now()
    and (s.checked or (select count(*) from public.story_reports r where r.story_id = s.id) < 3)
    and exists (select 1 from public.businesses b where b.id = s.business_id and b.status = 'activo');
$$;

-- Lo que ve el cliente
create function public.stories_feed() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'biz', s.business_id, 'kind', s.kind, 'path', s.path, 'caption', s.caption,
      'at', s.created_at, 'seen', v.viewer is not null,
      'product', case when p.id is not null then jsonb_build_object('id', p.id, 'name', p.name, 'price', p.price) end) order by s.created_at), '[]'::jsonb)
  from public.business_stories s
  left join public.story_views v on v.story_id = s.id and v.viewer = (select auth.uid())
  left join public.products p on p.id = s.product_id and p.available and private.biz_full_id(s.business_id)
  where s.deleted_at is null and s.expires_at > now() and private.story_live(s);
$$;

create function public.story_add(p_business bigint, p_kind text, p_path text, p_caption text default null, p_product bigint default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_day timestamptz := (private.vz_today()::timestamp at time zone 'America/Caracas');
begin
  if not (private.owns_business(p_business) or private.is_staff()) then raise exception 'Ese negocio no es tuyo.'; end if;
  if not exists (select 1 from public.businesses where id = p_business and status = 'activo') then raise exception 'Tu negocio todavía no está activo en la Vitrina.'; end if;
  if p_kind is null or p_kind not in ('img', 'vid') then raise exception 'Archivo no válido.'; end if;
  if p_path is null or p_path !~ ('^' || p_business || '/s-[0-9]+-[0-9]+\.(jpg|mp4|webm|mov)$')
     or not exists (select 1 from storage.objects where bucket_id = 'business-media' and name = p_path) then raise exception 'No encontramos el archivo. Intenta subirlo otra vez.'; end if;
  if char_length(coalesce(p_caption, '')) > 120 then raise exception 'El texto es muy largo (máximo 120 letras).'; end if;
  if p_product is not null and not exists (select 1 from public.products where id = p_product and business_id = p_business) then raise exception 'Ese producto no es de tu tienda.'; end if;
  perform pg_advisory_xact_lock(hashtext('story'), p_business::int);
  if (select count(*) from public.business_stories where business_id = p_business and created_at >= v_day) >= 3 then
    raise exception 'Ya subiste 3 historias hoy. Mañana puedes subir más.';
  end if;
  insert into public.business_stories (business_id, kind, path, caption, product_id)
  values (p_business, p_kind, p_path, nullif(trim(p_caption), ''), p_product) returning id into v_id;
  return v_id;
end $$;

create function public.story_delete(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.business_stories s set deleted_at = now()
  where s.id = p_id and s.deleted_at is null and (private.owns_business(s.business_id) or private.is_staff());
  if not found then raise exception 'No se pudo borrar esa historia.'; end if;
end $$;

-- Una vista por persona; las del dueño y las de MachiGo no cuentan
create function public.story_seen(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.business_stories;
begin
  if (select auth.uid()) is null then return; end if;
  select * into s from public.business_stories where id = p_id;
  if s.id is null or not private.story_live(s) then return; end if;
  insert into public.story_views values (p_id, (select auth.uid())) on conflict do nothing;
  if found and not private.owns_business(s.business_id) and not private.is_staff() then
    update public.business_stories set views = views + 1 where id = p_id;
  end if;
end $$;

create function public.story_report(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.business_stories;
begin
  if (select auth.uid()) is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into s from public.business_stories where id = p_id;
  if s.id is null or not private.story_live(s) then raise exception 'Esa historia ya no está disponible.'; end if;
  insert into public.story_reports (story_id, user_id) values (p_id, (select auth.uid())) on conflict do nothing;
end $$;

-- Las activas de un negocio (dueño o ayudante)
create function public.stories_mine(p_business bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_day timestamptz := (private.vz_today()::timestamp at time zone 'America/Caracas');
begin
  if not (private.owns_business(p_business) or private.is_staff()) then raise exception 'Ese negocio no es tuyo.'; end if;
  return jsonb_build_object(
    'left', greatest(0, 3 - (select count(*) from public.business_stories where business_id = p_business and created_at >= v_day)),
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'path', s.path, 'caption', s.caption, 'at', s.created_at,
        'until', s.expires_at, 'views', s.views, 'hidden', not private.story_live(s)) order by s.created_at desc)
      from public.business_stories s where s.business_id = p_business and s.deleted_at is null and s.expires_at > now()), '[]'::jsonb));
end $$;

-- Todas las activas con sus reportes (admin y ayudantes)
create function public.stories_admin() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'Solo el administrador puede ver esto.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.reports desc, x.at desc) from (
    select s.id, s.business_id biz, b.name, s.kind, s.path, s.caption, s.created_at at, s.views, s.checked, not private.story_live(s) hidden,
      (select count(*) from public.story_reports r where r.story_id = s.id) reports
    from public.business_stories s join public.businesses b on b.id = s.business_id
    where s.deleted_at is null and s.expires_at > now()) x), '[]'::jsonb);
end $$;
create function public.story_check(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  update public.business_stories set checked = true where id = p_id;
end $$;

revoke all on function private.story_live(public.business_stories) from public, anon, authenticated;
revoke all on function public.stories_feed(), public.story_add(bigint, text, text, text, bigint), public.story_delete(bigint), public.story_seen(bigint),
  public.story_report(bigint), public.stories_mine(bigint), public.stories_admin(), public.story_check(bigint) from public, anon;
grant execute on function public.stories_feed(), public.story_add(bigint, text, text, text, bigint), public.story_delete(bigint), public.story_seen(bigint),
  public.story_report(bigint), public.stories_mine(bigint), public.stories_admin(), public.story_check(bigint) to authenticated;

-- Limpieza: borra los archivos de historias vencidas (cada 6 horas). La función solo toca lo ya vencido.
create function private.stories_clean() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.story_views v using public.business_stories s where s.id = v.story_id and s.expires_at < now() - interval '2 days';
  if exists (select 1 from public.business_stories where not file_gone and (expires_at < now() - interval '1 hour' or deleted_at is not null)) then
    perform net.http_post(url := 'https://aqgoeqenrujpwfbmycex.supabase.co/functions/v1/historias-limpieza',
      body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 8000);
  end if;
end $$;
revoke all on function private.stories_clean() from public, anon, authenticated;
select cron.schedule('historias-limpieza', '41 */6 * * *', 'select private.stories_clean()');
