-- Solicitudes para ser influencer (mismo SQL en MachiGo y VillaGo).
-- Requisitos: mínimo de seguidores, mayor de 18, vivir en la zona y publicar cada mes.
alter table public.app_settings add column if not exists ref_min_followers int not null default 1000;

create table if not exists public.influencer_applications (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  instagram text, tiktok text,
  followers int not null,
  zone text not null,
  is_adult boolean not null,
  will_post boolean not null,
  status text not null default 'pendiente' check (status in ('pendiente', 'aprobada', 'rechazada')),
  note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz, reviewed_by uuid
);
create unique index if not exists influencer_app_one_pending on public.influencer_applications(user_id) where status = 'pendiente';
alter table public.influencer_applications enable row level security;

create or replace function public.apply_influencer(p_instagram text, p_tiktok text, p_followers int, p_zone text, p_adult boolean, p_will_post boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid := (select auth.uid()); v_min int; ig text; tt text;
begin
  if v is null then raise exception 'Debes iniciar sesión.'; end if;
  if exists (select 1 from public.influencers where user_id = v) then raise exception 'Ya eres influencer.'; end if;
  if exists (select 1 from public.influencer_applications where user_id = v and status = 'pendiente') then raise exception 'Ya enviaste tu solicitud. Te avisamos cuando la revisemos.'; end if;
  ig := nullif(left(regexp_replace(trim(coalesce(p_instagram, '')), '^@*', '@'), 40), '@');
  tt := nullif(left(regexp_replace(trim(coalesce(p_tiktok, '')), '^@*', '@'), 40), '@');
  if ig is null and tt is null then raise exception 'Pon tu usuario de Instagram o TikTok.'; end if;
  select ref_min_followers into v_min from public.app_settings where id = 1;
  if coalesce(p_followers, 0) < v_min then raise exception 'Por ahora pedimos al menos % seguidores.', v_min; end if;
  if not coalesce(p_adult, false) then raise exception 'Debes ser mayor de 18 años.'; end if;
  if not coalesce(p_will_post, false) then raise exception 'Debes aceptar publicar al menos 2 veces al mes.'; end if;
  if coalesce(trim(p_zone), '') = '' then raise exception 'Elige dónde vives.'; end if;
  insert into public.influencer_applications(user_id, instagram, tiktok, followers, zone, is_adult, will_post)
  values (v, ig, tt, p_followers, left(trim(p_zone), 60), true, true);
end $$;

create or replace function public.my_influencer_app() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', a.status, 'note', a.note, 'created_at', a.created_at,
    'min', (select ref_min_followers from public.app_settings where id = 1))
  from public.influencer_applications a where a.user_id = (select auth.uid())
  order by a.created_at desc limit 1;
$$;

create or replace function public.admin_influencer_apps() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede ver esto.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'name', p.full_name, 'email', u.email,
      'phone', p.phone, 'instagram', a.instagram, 'tiktok', a.tiktok, 'followers', a.followers, 'zone', a.zone,
      'cedula', exists (select 1 from public.identity_docs d where d.user_id = a.user_id),
      'status', a.status, 'note', a.note, 'created_at', a.created_at) order by (a.status = 'pendiente') desc, a.created_at desc)
    from public.influencer_applications a join public.profiles p on p.id = a.user_id left join auth.users u on u.id = a.user_id
    where a.status = 'pendiente' or a.created_at > now() - interval '30 days'), '[]'::jsonb);
end $$;

create or replace function public.admin_influencer_review(p_id bigint, p_ok boolean, p_code text default null, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.influencer_applications; v_email text;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  select * into a from public.influencer_applications where id = p_id and status = 'pendiente' for update;
  if not found then raise exception 'Esa solicitud ya fue revisada.'; end if;
  if p_ok then
    select email into v_email from auth.users where id = a.user_id;
    perform public.admin_influencer_add(v_email, p_code);
  end if;
  update public.influencer_applications set status = case when p_ok then 'aprobada' else 'rechazada' end,
    note = left(p_note, 200), reviewed_at = now(), reviewed_by = (select auth.uid()) where id = p_id;
end $$;

create or replace function public.admin_influencer_min(p_min int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  if p_min < 0 or p_min > 1000000 then raise exception 'Valor fuera de rango.'; end if;
  update public.app_settings set ref_min_followers = p_min where id = 1;
end $$;

revoke all on function public.apply_influencer(text, text, int, text, boolean, boolean) from public, anon;
revoke all on function public.my_influencer_app() from public, anon;
revoke all on function public.admin_influencer_apps() from public, anon;
revoke all on function public.admin_influencer_review(bigint, boolean, text, text) from public, anon;
revoke all on function public.admin_influencer_min(int) from public, anon;
grant execute on function public.apply_influencer(text, text, int, text, boolean, boolean), public.my_influencer_app(),
  public.admin_influencer_apps(), public.admin_influencer_review(bigint, boolean, text, text), public.admin_influencer_min(int) to authenticated;

-- Solo MachiGo: durante el Reto los cupones de influencers sí funcionan (el Reto ya no cuenta viajes con cupón).
-- private.check_coupon: se añadió "and not exists (select 1 from public.influencers i where i.coupon_id = c.id and i.active)"
-- a la condición de pausa del Reto (aplicado junto con esta migración).
