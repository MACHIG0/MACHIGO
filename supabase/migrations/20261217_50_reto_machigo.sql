-- Reto MachiGo (solo MachiGo, no VillaGo).
-- Conductor: más viajes válidos en N días (meta mínima). Pasajero: más viajes/envíos válidos en N días.
-- Viaje válido: completado, >= 1 km, sin cupón, sin ser la misma persona (teléfono/cédula/Pago Móvil),
-- y el GPS del conductor pasó por el origen y luego por el destino (>= 90 s entre ambos).
-- Si el GPS no lo confirma queda "en revisión" hasta que el admin decida.
-- Límites: 2 viajes al día con la misma persona; conductor máx. 8 con el mismo pasajero; pasajero máx. 3 al día.
-- Mientras el reto está en curso, solo funcionan los cupones de la ruleta y se pausan los canjes de MachiPuntos.

alter table public.app_settings
  add column reto_on boolean not null default false,
  add column reto_start timestamptz,
  add column reto_driver_days int not null default 45 check (reto_driver_days between 1 and 120),
  add column reto_pass_days int not null default 30 check (reto_pass_days between 1 and 120),
  add column reto_driver_goal int not null default 100 check (reto_driver_goal between 1 and 1000),
  add column reto_pass_goal int not null default 60 check (reto_pass_goal between 1 and 1000),
  add column reto_driver_prize text not null default 'TV de 32"' check (length(reto_driver_prize) between 1 and 60),
  add column reto_pass_prize text not null default 'Teléfono Android de gama media' check (length(reto_pass_prize) between 1 and 60);

grant select (reto_on, reto_start, reto_driver_days, reto_pass_days, reto_driver_goal, reto_pass_goal, reto_driver_prize, reto_pass_prize),
      update (reto_on, reto_start, reto_driver_days, reto_pass_days, reto_driver_goal, reto_pass_goal, reto_driver_prize, reto_pass_prize)
  on public.app_settings to authenticated;

create table public.reto_reviews (
  trip_id bigint primary key references public.trips(id) on delete cascade,
  decision text not null check (decision in ('ok', 'no')),
  note text check (length(note) <= 200),
  by_uid uuid references auth.users(id) on delete set null,
  at timestamptz not null default now()
);
create table public.reto_dq (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text check (length(reason) <= 200),
  by_uid uuid references auth.users(id) on delete set null,
  at timestamptz not null default now()
);
alter table public.reto_reviews enable row level security;
alter table public.reto_dq enable row level security;
revoke all on public.reto_reviews, public.reto_dq from anon, authenticated;

-- ¿El reto está corriendo ahora?
create or replace function private.reto_live() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.reto_on and s.reto_start is not null and now() >= s.reto_start
      and now() < s.reto_start + make_interval(days => greatest(s.reto_driver_days, s.reto_pass_days))
    from public.app_settings s where s.id = 1), false);
$$;

create or replace function private.phone10(p text) returns text language sql immutable set search_path = '' as $$
  select nullif(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10), '');
$$;

-- Cada viaje completado en un rango, con su estado para el reto (antes de los límites).
create or replace function private.reto_trips(p_from timestamptz, p_to timestamptz)
returns table (trip_id bigint, driver_id uuid, passenger_id uuid, completed_at timestamptz, day date, dest_label text, km numeric, estado text, motivo text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.driver_id, t.passenger_id, t.completed_at, (t.completed_at at time zone 'America/Caracas')::date, t.dest_label, round(t.distance_km::numeric, 2),
    case when r.decision = 'ok' then 'valido' when r.decision = 'no' then 'no'
         when dq.hit then 'no'
         when t.coupon_id is not null then 'no'
         when coalesce(t.distance_km, 0) < 1 then 'no'
         when x.self then 'no'
         when g.t_o is not null and g.t_d is not null and g.t_d - g.t_o >= interval '90 seconds' then 'valido'
         else 'revision' end,
    case when r.decision = 'ok' then 'Aprobado por MachiGo' when r.decision = 'no' then coalesce('Rechazado: ' || nullif(r.note, ''), 'Rechazado por MachiGo')
         when dq.hit then 'Viaje con una cuenta descalificada'
         when t.coupon_id is not null then 'Usó cupón'
         when coalesce(t.distance_km, 0) < 1 then 'Menos de 1 km'
         when x.self then 'Pasajero y conductor son la misma persona'
         when g.t_o is not null and g.t_d is not null and g.t_d - g.t_o >= interval '90 seconds' then 'Confirmado por GPS'
         when g.n = 0 then 'En revisión: no hay GPS del viaje'
         when g.t_o is null then 'En revisión: el GPS no pasó por donde recogió'
         when g.t_d is null then 'En revisión: el GPS no llegó al destino'
         else 'En revisión: viaje demasiado rápido' end
  from public.trips t
  left join public.reto_reviews r on r.trip_id = t.id
  cross join lateral (select exists (select 1 from public.reto_dq q where q.user_id in (t.driver_id, t.passenger_id)) hit) dq
  cross join lateral (
    select count(*) n,
      min(k.at) filter (where 111320 * sqrt(power(k.lat - t.origin_lat, 2) + power((k.lng - t.origin_lng) * cos(radians(t.origin_lat)), 2)) < 400) t_o,
      max(k.at) filter (where 111320 * sqrt(power(k.lat - t.dest_lat, 2) + power((k.lng - t.dest_lng) * cos(radians(t.dest_lat)), 2)) < 400) t_d
    from public.trip_track k where k.trip_id = t.id) g
  cross join lateral (
    select t.passenger_id = t.driver_id
      or exists (select 1 from public.profiles a, public.profiles b, public.drivers d
                 where a.id = t.passenger_id and b.id = t.driver_id and d.id = t.driver_id
                   and private.phone10(a.phone) is not null
                   and private.phone10(a.phone) in (private.phone10(b.phone), private.phone10(d.pm_phone), private.phone10(d.verified_phone)))
      or exists (select 1 from public.identity_docs a, public.identity_docs b
                 where a.user_id = t.passenger_id and b.user_id = t.driver_id
                   and nullif(regexp_replace(a.cedula, '\D', '', 'g'), '') = regexp_replace(b.cedula, '\D', '', 'g')) self) x
  where t.status = 'completado' and t.driver_id is not null and t.completed_at >= p_from and t.completed_at < p_to;
$$;

-- Viajes de un tipo de reto ya con los límites aplicados. p_kind: 'conductor' | 'pasajero'.
create or replace function private.reto_scored(p_kind text)
returns table (uid uuid, other uuid, trip_id bigint, completed_at timestamptz, dest_label text, km numeric, estado text, motivo text)
language sql stable security definer set search_path = '' as $$
  with s as (select * from public.app_settings where id = 1),
  b as (select case when p_kind = 'conductor' then r.driver_id else r.passenger_id end uid,
               case when p_kind = 'conductor' then r.passenger_id else r.driver_id end other, r.*
        from s, private.reto_trips(s.reto_start, s.reto_start + make_interval(days => case when p_kind = 'conductor' then s.reto_driver_days else s.reto_pass_days end)) r
        where s.reto_start is not null),
  c1 as (select b.*, (b.estado = 'valido' and row_number() over (partition by b.uid, b.other, b.day, b.estado = 'valido' order by b.completed_at, b.trip_id) <= 2) ok1 from b),
  c2 as (select c1.*, (c1.ok1 and row_number() over (partition by c1.uid, case when p_kind = 'conductor' then c1.other::text else c1.day::text end, c1.ok1 order by c1.completed_at, c1.trip_id)
                         <= case when p_kind = 'conductor' then 8 else 3 end) ok2 from c1)
  select uid, other, trip_id, completed_at, dest_label, km,
    case when estado <> 'valido' then estado when ok2 then 'valido' else 'no' end,
    case when estado <> 'valido' or ok2 then motivo
         when not ok1 then 'Ya contaron 2 viajes ese día con la misma persona'
         when p_kind = 'conductor' then 'Ya contaron 8 viajes con este pasajero'
         else 'Ya contaron 3 viajes ese día' end
  from c2;
$$;

-- Ranking: más viajes válidos; empate: quien llegó primero a ese número.
create or replace function private.reto_rank(p_kind text)
returns table (uid uuid, n bigint, rev bigint, pos bigint, last_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with a as (select s.uid, count(*) filter (where s.estado = 'valido') n, count(*) filter (where s.estado = 'revision') rev,
                    max(s.completed_at) filter (where s.estado = 'valido') last_at
             from private.reto_scored(p_kind) s
             where s.uid not in (select user_id from public.reto_dq)
               and (p_kind <> 'conductor' or exists (select 1 from public.drivers d where d.id = s.uid and d.status = 'aprobado'))
             group by s.uid)
  select uid, n, rev, row_number() over (order by n desc, last_at asc nulls last, uid), last_at from a where n > 0 or rev > 0;
$$;

create or replace function private.short_name(p_uid uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(trim(split_part(trim(p.full_name), ' ', 1) || ' ' || coalesce(nullif(left(split_part(trim(p.full_name), ' ', 2), 1), '') || '.', '')), ''), 'Usuario')
  from public.profiles p where p.id = p_uid;
$$;

-- Lo que ve cada usuario en su tarjeta del reto.
create or replace function public.reto_me() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); s public.app_settings; v_out jsonb; v_kind text; v_part jsonb; v_goal int; v_end timestamptz;
begin
  select * into s from public.app_settings where id = 1;
  if v_uid is null or not s.reto_on or s.reto_start is null then return jsonb_build_object('on', false); end if;
  v_out := jsonb_build_object('on', true, 'start', s.reto_start,
    'driver_end', s.reto_start + make_interval(days => s.reto_driver_days), 'pass_end', s.reto_start + make_interval(days => s.reto_pass_days),
    'driver_goal', s.reto_driver_goal, 'pass_goal', s.reto_pass_goal, 'driver_prize', s.reto_driver_prize, 'pass_prize', s.reto_pass_prize,
    'dq', exists (select 1 from public.reto_dq where user_id = v_uid));
  foreach v_kind in array array['pasajero', 'conductor'] loop
    if v_kind = 'conductor' and not exists (select 1 from public.drivers where id = v_uid and status = 'aprobado') then continue; end if;
    v_goal := case when v_kind = 'conductor' then s.reto_driver_goal else s.reto_pass_goal end;
    with r as (select * from private.reto_rank(v_kind))
    select jsonb_build_object(
      'n', coalesce((select n from r where uid = v_uid), 0),
      'rev', coalesce((select rev from r where uid = v_uid), 0),
      'pos', (select pos from r where uid = v_uid and n > 0),
      'players', (select count(*) from r where n > 0),
      'top', coalesce((select jsonb_agg(jsonb_build_object('name', private.short_name(uid), 'n', n, 'me', uid = v_uid, 'goal', n >= v_goal) order by pos)
                       from r where n > 0 and pos <= 10), '[]'::jsonb),
      'trips', coalesce((select jsonb_agg(jsonb_build_object('id', q.trip_id, 'at', q.completed_at, 'dest', q.dest_label, 'estado', q.estado, 'motivo', q.motivo) order by q.completed_at desc)
                         from (select * from private.reto_scored(v_kind) x where x.uid = v_uid order by x.completed_at desc limit 20) q), '[]'::jsonb))
    into v_part;
    v_out := v_out || jsonb_build_object(v_kind, v_part);
  end loop;
  return v_out;
end;
$$;

-- Admin: candidatos con alertas.
create or replace function public.admin_reto(p_kind text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.app_settings;
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  if p_kind not in ('conductor', 'pasajero') then raise exception 'Tipo no válido.'; end if;
  select * into s from public.app_settings where id = 1;
  if s.reto_start is null then return '[]'::jsonb; end if;
  return coalesce((
    with sc as (select * from private.reto_scored(p_kind)),
    agg as (select uid, count(*) filter (where estado = 'valido') n, count(*) filter (where estado = 'revision') rev, count(*) filter (where estado = 'no') no_,
                   count(distinct other) filter (where estado = 'valido') others,
                   max(completed_at) filter (where estado = 'valido') last_at
            from sc group by uid),
    part as (select uid, max(c) top_other from (select uid, other, count(*) c from sc where estado = 'valido' group by 1, 2) z group by uid),
    newacc as (select sc.uid, count(distinct sc.other) filter (where p.created_at >= s.reto_start) nuevos
               from sc join public.profiles p on p.id = sc.other where sc.estado = 'valido' group by sc.uid)
    select jsonb_agg(jsonb_build_object('uid', a.uid, 'name', p.full_name, 'phone', p.phone, 'created_at', p.created_at,
             'n', a.n, 'rev', a.rev, 'no', a.no_, 'others', a.others, 'top_other', coalesce(pt.top_other, 0), 'nuevos', coalesce(na.nuevos, 0),
             'dq', dq.reason is not null or dq.at is not null, 'dq_reason', dq.reason)
           order by (dq.at is not null), a.n desc, a.last_at asc nulls last)
    from agg a join public.profiles p on p.id = a.uid
    left join part pt on pt.uid = a.uid left join newacc na on na.uid = a.uid left join public.reto_dq dq on dq.user_id = a.uid
    where a.n > 0 or a.rev > 0
    limit 40), '[]'::jsonb);
end;
$$;

create or replace function public.admin_reto_trips(p_kind text, p_uid uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.trip_id, 'at', s.completed_at, 'dest', s.dest_label, 'km', s.km, 'estado', s.estado, 'motivo', s.motivo,
           'other', p.full_name, 'other_phone', p.phone, 'other_new', p.created_at, 'review', r.decision) order by s.completed_at desc)
    from private.reto_scored(p_kind) s left join public.profiles p on p.id = s.other left join public.reto_reviews r on r.trip_id = s.trip_id
    where s.uid = p_uid), '[]'::jsonb);
end;
$$;

-- p_decision: 'ok' (cuenta), 'no' (no cuenta) o null (volver a lo automático).
create or replace function public.admin_reto_review(p_trip bigint, p_decision text, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  if p_decision is null then delete from public.reto_reviews where trip_id = p_trip; return; end if;
  if p_decision not in ('ok', 'no') then raise exception 'Decisión no válida.'; end if;
  insert into public.reto_reviews (trip_id, decision, note, by_uid) values (p_trip, p_decision, left(nullif(trim(p_note), ''), 200), (select auth.uid()))
  on conflict (trip_id) do update set decision = excluded.decision, note = excluded.note, by_uid = excluded.by_uid, at = now();
end;
$$;

create or replace function public.admin_reto_dq(p_uid uuid, p_on boolean, p_reason text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  if p_on then
    insert into public.reto_dq (user_id, reason, by_uid) values (p_uid, left(nullif(trim(p_reason), ''), 200), (select auth.uid()))
    on conflict (user_id) do update set reason = excluded.reason, by_uid = excluded.by_uid, at = now();
  else
    delete from public.reto_dq where user_id = p_uid;
  end if;
end;
$$;

revoke all on function private.reto_live(), private.phone10(text), private.reto_trips(timestamptz, timestamptz), private.reto_scored(text),
  private.reto_rank(text), private.short_name(uuid) from public;
revoke all on function public.reto_me(), public.admin_reto(text), public.admin_reto_trips(text, uuid), public.admin_reto_review(bigint, text, text),
  public.admin_reto_dq(uuid, boolean, text) from public, anon;
grant execute on function public.reto_me(), public.admin_reto(text), public.admin_reto_trips(text, uuid), public.admin_reto_review(bigint, text, text),
  public.admin_reto_dq(uuid, boolean, text) to authenticated;

-- Cupones: durante el reto solo valen los de la ruleta.
create or replace function private.check_coupon(p_code text, p_vehicle text, p_user uuid, p_service text DEFAULT 'viaje'::text, p_skip_order bigint DEFAULT NULL::bigint)
 RETURNS public.coupons LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
declare c public.coupons;
begin
  select * into c from public.coupons where code = upper(trim(p_code));
  if not found or not c.active or (c.owner_id is not null and c.owner_id <> p_user) then raise exception 'Ese cupón no existe o está pausado.'; end if;
  if c.source <> 'ruleta' and private.reto_live() then raise exception 'Los cupones están en pausa mientras dura el Reto MachiGo. Los de la ruleta sí funcionan.'; end if;
  if (c.expires_on is not null and c.expires_on < (now() at time zone 'America/Caracas')::date) or (c.expires_at is not null and c.expires_at < now()) then raise exception 'Ese cupón ya venció.'; end if;
  if c.max_uses is not null and c.used_count >= c.max_uses then raise exception 'Ese cupón ya se agotó.'; end if;
  if c.vehicle <> 'all' and c.vehicle <> p_vehicle then raise exception 'Ese cupón es solo para %.', c.vehicle; end if;
  if c.service <> 'all' and c.service <> coalesce(p_service, 'viaje') then raise exception '%', case when c.service = 'envio' then 'Ese cupón es solo para envíos y delivery.' else 'Ese cupón es solo para viajes.' end; end if;
  if c.first_trip_only and exists (select 1 from public.trips where passenger_id = p_user and status = 'completado') then raise exception 'Ese cupón es solo para el primer viaje.'; end if;
  if (select count(*) from public.coupon_redemptions where coupon_id = c.id and passenger_id = p_user) >= c.per_user_limit then raise exception 'Ya usaste este cupón.'; end if;
  if c.owner_id is not null and (
       exists (select 1 from public.trips where coupon_id = c.id and status in ('buscando', 'aceptado', 'llego', 'en_viaje'))
       or exists (select 1 from public.orders where coupon_code = c.code and id is distinct from p_skip_order and status in ('nuevo', 'aceptado', 'listo'))) then
    raise exception 'Ese cupón ya está puesto en otro pedido en curso.';
  end if;
  return c;
end;
$function$;

-- Canjes de MachiPuntos en pausa durante el reto (los puntos se siguen sumando).
create or replace function public.redeem_reward(p_reward bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare v_uid uuid := (select auth.uid()); r public.point_rewards; l public.loyalty; c public.coupons;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if private.reto_live() then raise exception 'Los canjes de MachiPuntos vuelven cuando termine el Reto MachiGo. Tus puntos se siguen sumando.'; end if;
  select * into r from public.point_rewards where id = p_reward and active;
  if not found then raise exception 'Esa recompensa ya no está disponible.'; end if;
  select * into l from public.loyalty where user_id = v_uid for update;
  if coalesce(l.points, 0) < r.cost then raise exception 'Te faltan % puntos para esta recompensa.', r.cost - coalesce(l.points, 0); end if;
  perform private.add_points(v_uid, -r.cost, 'canje', null, r.title);
  c := private.grant_coupon(v_uid, 'MP', 'puntos', r.title, r.discount_type, r.value, r.vehicle, r.service, r.coupon_days);
  return jsonb_build_object('code', c.code, 'title', c.title, 'expires_at', c.expires_at, 'service', c.service);
end;
$function$;

-- El cupón de bienvenida queda apagado (ya había vencido).
update public.coupons set active = false where code = 'MACHIQUES50';
