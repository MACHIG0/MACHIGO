-- Editar y eliminar influencers (mismo SQL en MachiGo y VillaGo)
alter table public.influencers add column if not exists instagram text, add column if not exists tiktok text, add column if not exists note text;

create or replace function private.influencer_stats(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id', i.user_id, 'name', p.full_name, 'email', u.email, 'phone', p.phone, 'active', i.active,
    'instagram', i.instagram, 'tiktok', i.tiktok, 'note', i.note,
    'code', c.code, 'discount', c.value, 'coupon_active', c.active,
    'referred', (select count(distinct r.passenger_id) from public.coupon_redemptions r
                  where r.coupon_id = i.coupon_id and r.passenger_id <> i.user_id),
    'qualified', (select count(*) from public.influencer_earnings e where e.influencer_id = i.user_id),
    'earned', (select coalesce(sum(amount), 0) from public.influencer_earnings e where e.influencer_id = i.user_id),
    'paid', (select coalesce(sum(amount), 0) from public.influencer_payouts x where x.influencer_id = i.user_id),
    'last_paid', (select max(created_at) from public.influencer_payouts x where x.influencer_id = i.user_id),
    'reward', s.ref_reward, 'trips', s.ref_trips)
  from public.influencers i join public.coupons c on c.id = i.coupon_id
  join public.profiles p on p.id = i.user_id left join auth.users u on u.id = i.user_id
  cross join public.app_settings s
  where i.user_id = p_user and s.id = 1;
$$;

create or replace function public.my_influencer() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.influencer_stats((select auth.uid())) - 'email' - 'phone' - 'note';
$$;

create or replace function public.admin_influencer_update(p_user uuid, p_code text, p_instagram text, p_tiktok text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); v_cid bigint;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  select coupon_id into v_cid from public.influencers where user_id = p_user;
  if v_cid is null then raise exception 'Esa cuenta no es influencer.'; end if;
  if length(v_code) < 3 or length(v_code) > 20 then raise exception 'El código debe tener de 3 a 20 letras o números.'; end if;
  if exists (select 1 from public.coupons where code = v_code and id <> v_cid) then raise exception 'Ese código ya está en uso. Elige otro.'; end if;
  update public.coupons set code = v_code where id = v_cid;
  update public.influencers set
    instagram = nullif(left(regexp_replace(trim(coalesce(p_instagram, '')), '^@*', '@'), 40), '@'),
    tiktok = nullif(left(regexp_replace(trim(coalesce(p_tiktok, '')), '^@*', '@'), 40), '@'),
    note = nullif(left(trim(coalesce(p_note, '')), 300), '')
  where user_id = p_user;
end $$;

-- Quita a la persona como influencer: su código se pausa (no se borra, porque ya hay viajes que lo usaron)
-- y se borra su historial de ganancias y pagos.
create or replace function public.admin_influencer_delete(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cid bigint;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  delete from public.influencers where user_id = p_user returning coupon_id into v_cid;
  if v_cid is null then raise exception 'Esa cuenta no es influencer.'; end if;
  update public.coupons set active = false where id = v_cid;
end $$;

-- Al aprobar una solicitud se copian sus redes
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
    update public.influencers set instagram = a.instagram, tiktok = a.tiktok where user_id = a.user_id;
  end if;
  update public.influencer_applications set status = case when p_ok then 'aprobada' else 'rechazada' end,
    note = left(p_note, 200), reviewed_at = now(), reviewed_by = (select auth.uid()) where id = p_id;
end $$;

revoke all on function public.admin_influencer_update(uuid, text, text, text, text) from public, anon;
revoke all on function public.admin_influencer_delete(uuid) from public, anon;
grant execute on function public.admin_influencer_update(uuid, text, text, text, text), public.admin_influencer_delete(uuid) to authenticated;
