-- Influencers: el admin registra a una persona por su correo, se le crea su cupón
-- (15 % en el primer viaje) y gana un bono fijo cuando cada referido completa N viajes.
alter table public.app_settings
  add column if not exists ref_reward numeric(8,2) not null default 0.30,
  add column if not exists ref_trips int not null default 3,
  add column if not exists ref_discount numeric(5,2) not null default 15;

create table if not exists public.influencers (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  coupon_id bigint not null unique references public.coupons(id) on delete restrict,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create table if not exists public.influencer_earnings (
  passenger_id uuid primary key references public.profiles(id) on delete cascade,
  influencer_id uuid not null references public.influencers(user_id) on delete cascade,
  trip_id bigint,
  amount numeric(8,2) not null,
  created_at timestamptz not null default now()
);
create index if not exists influencer_earnings_inf on public.influencer_earnings(influencer_id);
create table if not exists public.influencer_payouts (
  id bigserial primary key,
  influencer_id uuid not null references public.influencers(user_id) on delete cascade,
  amount numeric(8,2) not null check (amount > 0),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index if not exists influencer_payouts_inf on public.influencer_payouts(influencer_id);
alter table public.influencers enable row level security;
alter table public.influencer_earnings enable row level security;
alter table public.influencer_payouts enable row level security;
-- Sin políticas: solo se accede por las funciones de abajo.

-- Gana el bono cuando el referido completa su viaje N (anti-trampa: no él mismo,
-- no conductores, un bono por teléfono, una vez por pasajero).
create or replace function private.influencer_on_trip() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_inf uuid; s public.app_settings; v_n int; v_phone text; v_role text;
begin
  if new.status <> 'completado' or old.status = 'completado' then return new; end if;
  if exists (select 1 from public.influencer_earnings where passenger_id = new.passenger_id) then return new; end if;
  select i.user_id into v_inf from public.coupon_redemptions r
    join public.influencers i on i.coupon_id = r.coupon_id and i.active
   where r.passenger_id = new.passenger_id order by r.created_at limit 1;
  if v_inf is null or v_inf = new.passenger_id or v_inf = new.driver_id then return new; end if;
  select * into s from public.app_settings where id = 1;
  select count(*) into v_n from public.trips where passenger_id = new.passenger_id and status = 'completado';
  if v_n < greatest(s.ref_trips, 1) then return new; end if;
  select role, nullif(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), '') into v_role, v_phone
    from public.profiles where id = new.passenger_id;
  if v_role in ('conductor', 'admin') then return new; end if;
  if v_phone is not null and exists (
      select 1 from public.influencer_earnings e join public.profiles p on p.id = e.passenger_id
       where right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 10) = right(v_phone, 10)) then return new; end if;
  if v_phone is not null and right(v_phone, 10) = (select right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) from public.profiles where id = v_inf) then return new; end if;
  insert into public.influencer_earnings(passenger_id, influencer_id, trip_id, amount)
  values (new.passenger_id, v_inf, new.id, s.ref_reward) on conflict do nothing;
  return new;
end $$;
drop trigger if exists trips_influencer on public.trips;
create trigger trips_influencer after update of status on public.trips
  for each row execute function private.influencer_on_trip();

create or replace function private.influencer_stats(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id', i.user_id, 'name', p.full_name, 'email', u.email, 'active', i.active,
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
  select private.influencer_stats((select auth.uid())) - 'email';
$$;

create or replace function public.admin_influencers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede ver esto.'; end if;
  return jsonb_build_object(
    'settings', (select jsonb_build_object('reward', ref_reward, 'trips', ref_trips, 'discount', ref_discount) from public.app_settings where id = 1),
    'list', coalesce((select jsonb_agg(private.influencer_stats(user_id) order by created_at desc) from public.influencers), '[]'::jsonb));
end $$;

create or replace function public.admin_influencer_add(p_email text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v uuid; v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  c public.coupons; s public.app_settings;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  if length(v_code) < 3 or length(v_code) > 20 then raise exception 'El código debe tener de 3 a 20 letras o números.'; end if;
  select u.id into v from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = lower(trim(p_email));
  if v is null then raise exception 'No hay ninguna cuenta con ese correo. La persona primero debe crear su cuenta en la app.'; end if;
  if exists (select 1 from public.influencers where user_id = v) then raise exception 'Esa cuenta ya es influencer.'; end if;
  select * into s from public.app_settings where id = 1;
  select * into c from public.coupons where code = v_code;
  if found then
    if c.owner_id is not null or exists (select 1 from public.influencers where coupon_id = c.id) then
      raise exception 'Ese código ya está en uso. Elige otro.'; end if;
    update public.coupons set active = true, discount_type = 'pct', value = s.ref_discount, first_trip_only = true,
      per_user_limit = 1, max_uses = null, expires_on = null, expires_at = null where id = c.id returning * into c;
  else
    insert into public.coupons(code, discount_type, value, vehicle, max_uses, per_user_limit, first_trip_only, active, service, source, title)
    values (v_code, 'pct', s.ref_discount, 'all', null, 1, true, true, 'viaje', 'admin',
            s.ref_discount || '% en tu primer viaje · ' || coalesce((select full_name from public.profiles where id = v), v_code))
    returning * into c;
  end if;
  insert into public.influencers(user_id, coupon_id) values (v, c.id);
  return private.influencer_stats(v);
end $$;

create or replace function public.admin_influencer_toggle(p_user uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  update public.influencers set active = p_active where user_id = p_user;
  update public.coupons set active = p_active where id = (select coupon_id from public.influencers where user_id = p_user);
end $$;

create or replace function public.admin_influencer_pay(p_user uuid, p_amount numeric, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_owed numeric;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  select (st->>'earned')::numeric - (st->>'paid')::numeric into v_owed from (select private.influencer_stats(p_user) st) x;
  if v_owed is null then raise exception 'Esa cuenta no es influencer.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > v_owed + 0.001 then
    raise exception 'El monto debe ser mayor que 0 y no pasar de lo que se le debe (%).', v_owed; end if;
  insert into public.influencer_payouts(influencer_id, amount, note) values (p_user, round(p_amount, 2), left(p_note, 200));
end $$;

create or replace function public.admin_influencer_settings(p_reward numeric, p_trips int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  if p_reward < 0 or p_reward > 20 or p_trips < 1 or p_trips > 50 then raise exception 'Valores fuera de rango.'; end if;
  update public.app_settings set ref_reward = round(p_reward, 2), ref_trips = p_trips where id = 1;
end $$;

revoke all on function public.my_influencer() from public, anon;
revoke all on function public.admin_influencers() from public, anon;
revoke all on function public.admin_influencer_add(text, text) from public, anon;
revoke all on function public.admin_influencer_toggle(uuid, boolean) from public, anon;
revoke all on function public.admin_influencer_pay(uuid, numeric, text) from public, anon;
revoke all on function public.admin_influencer_settings(numeric, int) from public, anon;
grant execute on function public.my_influencer(), public.admin_influencers(), public.admin_influencer_add(text, text),
  public.admin_influencer_toggle(uuid, boolean), public.admin_influencer_pay(uuid, numeric, text),
  public.admin_influencer_settings(numeric, int) to authenticated;

-- Los 4 cupones de referidos bajan a 15 %
update public.coupons set value = 15, title = replace(title, '30%', '15%')
 where code in ('RICHARD', 'JACKMARY', 'PAULA', 'ANGELA');
