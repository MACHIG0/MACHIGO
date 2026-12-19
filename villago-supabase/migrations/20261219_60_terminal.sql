-- VillaGo · Terminal: busetas y carros por puesto.
-- El pasajero aparta su puesto (15 min), le paga a VillaGo por Pago Móvil con captura y el admin confirma.
-- VillaGo le paga al chofer el pasaje menos la comisión (lo mayor entre term_com_min y term_com_pct %).
-- Los puestos vendidos en el terminal se marcan y no pagan comisión.
alter table public.app_settings add column if not exists term_com_min numeric not null default 1 check (term_com_min >= 0);
alter table public.app_settings add column if not exists term_com_pct numeric not null default 10 check (term_com_pct between 0 and 100);

create table if not exists public.term_ops (
  id bigint generated always as identity primary key,
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  kind text not null check (kind in ('buseta', 'carro')),
  line_name text not null check (length(line_name) between 2 and 80),
  plate text not null check (length(plate) between 4 and 12),
  vehicle_desc text not null check (length(vehicle_desc) between 3 and 80),
  seats smallint not null check (seats between 2 and 60),
  permit text check (length(permit) <= 200),
  pm_bank text, pm_phone text, pm_id text,
  status text not null default 'pendiente' check (status in ('pendiente', 'aprobado', 'rechazado', 'suspendido')),
  admin_note text,
  created_at timestamptz not null default now()
);
create table if not exists public.term_deps (
  id bigint generated always as identity primary key,
  op_id bigint not null references public.term_ops(id) on delete cascade,
  origin text not null check (length(origin) between 2 and 60),
  dest text not null check (length(dest) between 2 and 60),
  depart_at timestamptz,
  fill boolean not null default false,
  price numeric not null check (price > 0 and price <= 500),
  meet text check (length(meet) <= 120),
  status text not null default 'abierta' check (status in ('abierta', 'salio', 'cancelada')),
  cancel_reason text,
  created_at timestamptz not null default now(),
  check (fill or depart_at is not null)
);
create index if not exists term_deps_open on public.term_deps (status, depart_at);
create table if not exists public.term_bookings (
  id bigint generated always as identity primary key,
  dep_id bigint not null references public.term_deps(id) on delete cascade,
  seat smallint not null check (seat between 1 and 60),
  passenger_id uuid references auth.users(id) on delete set null,
  name text, phone text,
  code text unique,
  status text not null check (status in ('apartado', 'reportado', 'pagado', 'abordo', 'terminal', 'cancelado', 'expirado', 'reembolso', 'reembolsado')),
  price numeric not null default 0, commission numeric not null default 0, refund numeric,
  pay_ref text, proof_path text,
  hold_until timestamptz,
  remind_day boolean not null default false, remind_hour boolean not null default false,
  created_at timestamptz not null default now(), paid_at timestamptz, boarded_at timestamptz
);
create unique index if not exists term_seat_taken on public.term_bookings (dep_id, seat) where status in ('apartado', 'reportado', 'pagado', 'abordo', 'terminal');
create index if not exists term_bookings_pass on public.term_bookings (passenger_id);
create table if not exists public.term_payouts (
  id bigint generated always as identity primary key,
  op_id bigint not null references public.term_ops(id) on delete cascade,
  amount numeric not null check (amount > 0),
  ref text,
  created_at timestamptz not null default now()
);
alter table public.term_ops enable row level security;
alter table public.term_deps enable row level security;
alter table public.term_bookings enable row level security;
alter table public.term_payouts enable row level security;
revoke all on public.term_ops, public.term_deps, public.term_bookings, public.term_payouts from anon, authenticated;

-- Capturas de pago (privadas: solo el que paga y el admin)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('term-proofs', 'term-proofs', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists term_proofs_up on storage.objects;
create policy term_proofs_up on storage.objects for insert to authenticated
  with check (bucket_id = 'term-proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists term_proofs_read on storage.objects;
create policy term_proofs_read on storage.objects for select to authenticated
  using (bucket_id = 'term-proofs' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin())));

/* ---------- Ayudantes ---------- */
create or replace function private.term_push(p_user uuid, p_title text, p_body text, p_tag text, p_url text default './?v=t')
returns void language sql security definer set search_path = '' as $$
  select private.call_push(jsonb_build_object('event', 'drv_activity', 'user', p_user, 'title', p_title, 'body', p_body, 'tag', p_tag, 'url', p_url));
$$;
create or replace function private.term_push_admins(p_title text, p_body text, p_tag text)
returns void language sql security definer set search_path = '' as $$
  select private.term_push(id, p_title, p_body, p_tag, './?v=a') from public.profiles where role = 'admin';
$$;
create or replace function private.term_when(d public.term_deps)
returns text language sql stable set search_path = '' as $$
  select case when d.fill then 'sale cuando se llene' else to_char(d.depart_at at time zone 'America/Caracas', 'DD/MM HH12:MI am') end;
$$;
create or replace function private.term_my_op()
returns public.term_ops language sql stable security definer set search_path = '' as $$
  select * from public.term_ops where owner_id = (select auth.uid());
$$;

/* ---------- Lista para pasajeros (y lo mío) ---------- */
create or replace function public.term_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); s public.app_settings;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into s from public.app_settings where id = 1;
  return jsonb_build_object(
    'com_min', s.term_com_min, 'com_pct', s.term_com_pct, 'rate', s.bs_rate,
    'pm', case when s.mg_pm_phone is not null then jsonb_build_object('bank', s.mg_pm_bank, 'phone', s.mg_pm_phone, 'id', s.mg_pm_id, 'name', s.mg_pm_name) end,
    'deps', coalesce((select jsonb_agg(jsonb_build_object(
        'id', d.id, 'origin', d.origin, 'dest', d.dest, 'depart_at', d.depart_at, 'fill', d.fill, 'price', d.price, 'meet', d.meet,
        'kind', o.kind, 'line', o.line_name, 'vehicle', o.vehicle_desc, 'seats', o.seats,
        'taken', coalesce((select jsonb_agg(b.seat order by b.seat) from public.term_bookings b where b.dep_id = d.id and b.status in ('apartado', 'reportado', 'pagado', 'abordo', 'terminal')), '[]'::jsonb))
        order by d.fill, d.depart_at)
      from public.term_deps d join public.term_ops o on o.id = d.op_id
      where d.status = 'abierta' and o.status = 'aprobado' and (d.fill or d.depart_at > now() - interval '15 minutes')), '[]'::jsonb),
    'mine', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'seat', b.seat, 'code', b.code, 'status', b.status, 'price', b.price, 'refund', b.refund, 'hold_until', b.hold_until, 'name', b.name,
        'dep', jsonb_build_object('id', d.id, 'origin', d.origin, 'dest', d.dest, 'depart_at', d.depart_at, 'fill', d.fill, 'meet', d.meet, 'status', d.status,
                                  'kind', o.kind, 'line', o.line_name, 'vehicle', o.vehicle_desc, 'plate', o.plate))
        order by b.created_at desc)
      from public.term_bookings b join public.term_deps d on d.id = b.dep_id join public.term_ops o on o.id = d.op_id
      where b.passenger_id = v_uid and b.status not in ('expirado') and b.created_at > now() - interval '45 days'), '[]'::jsonb),
    'op', (select to_jsonb(o) - 'owner_id' from public.term_ops o where o.owner_id = v_uid));
end $$;

/* ---------- Pasajero ---------- */
create or replace function public.term_reserve(p_dep bigint, p_seat int, p_name text, p_phone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); d public.term_deps; o public.term_ops; s public.app_settings; b public.term_bookings; v_code text; v_com numeric;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into d from public.term_deps where id = p_dep for update;
  if not found or d.status <> 'abierta' or (not d.fill and d.depart_at < now()) then raise exception 'Esa salida ya no está disponible.'; end if;
  select * into o from public.term_ops where id = d.op_id;
  if o.status <> 'aprobado' then raise exception 'Esa salida ya no está disponible.'; end if;
  if o.owner_id = v_uid then raise exception 'No puedes comprarte un puesto en tu propio vehículo.'; end if;
  if p_seat < 1 or p_seat > o.seats then raise exception 'Ese puesto no existe.'; end if;
  if length(trim(coalesce(p_name, ''))) < 3 then raise exception 'Escribe el nombre de quien viaja.'; end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 10 then raise exception 'Escribe un teléfono válido.'; end if;
  if (select count(*) from public.term_bookings where dep_id = p_dep and passenger_id = v_uid and status in ('apartado', 'reportado', 'pagado', 'abordo')) >= 6 then
    raise exception 'Puedes apartar hasta 6 puestos por salida.'; end if;
  select * into s from public.app_settings where id = 1;
  v_com := least(d.price, round(greatest(s.term_com_min, d.price * s.term_com_pct / 100), 2));
  loop
    v_code := 'VG-' || (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '') from generate_series(1, 4));
    exit when not exists (select 1 from public.term_bookings where code = v_code);
  end loop;
  begin
    insert into public.term_bookings (dep_id, seat, passenger_id, name, phone, code, status, price, commission, hold_until)
    values (p_dep, p_seat, v_uid, left(trim(p_name), 80), left(trim(p_phone), 20), v_code, 'apartado', d.price, v_com, now() + interval '15 minutes')
    returning * into b;
  exception when unique_violation then
    raise exception 'Alguien acaba de apartar ese puesto. Elige otro.';
  end;
  return to_jsonb(b);
end $$;

create or replace function public.term_pay(p_booking bigint, p_ref text, p_proof text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); b public.term_bookings; d public.term_deps;
begin
  select * into b from public.term_bookings where id = p_booking and passenger_id = v_uid for update;
  if not found then raise exception 'No encontramos ese puesto.'; end if;
  if b.status <> 'apartado' then raise exception 'Ese puesto ya no está apartado. Apártalo de nuevo.'; end if;
  if b.hold_until < now() then raise exception 'Se venció el tiempo para pagar. Aparta el puesto de nuevo.'; end if;
  if length(regexp_replace(coalesce(p_ref, ''), '\D', '', 'g')) < 4 then raise exception 'Escribe los últimos dígitos de la referencia.'; end if;
  if coalesce(p_proof, '') not like v_uid::text || '/%' then raise exception 'Sube la captura del pago.'; end if;
  update public.term_bookings set status = 'reportado', pay_ref = left(trim(p_ref), 30), proof_path = p_proof where id = b.id;
  select * into d from public.term_deps where id = b.dep_id;
  perform private.term_push_admins('🚌 Pago de pasaje por confirmar', b.name || ' · ' || d.origin || ' → ' || d.dest || ' · puesto ' || b.seat || ' · $' || b.price, 'term-pay-' || b.id);
end $$;

create or replace function public.term_cancel(p_booking bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); b public.term_bookings; d public.term_deps;
begin
  select * into b from public.term_bookings where id = p_booking and passenger_id = v_uid for update;
  if not found then raise exception 'No encontramos ese puesto.'; end if;
  select * into d from public.term_deps where id = b.dep_id;
  if b.status = 'apartado' then
    update public.term_bookings set status = 'cancelado' where id = b.id; return 'cancelado';
  elsif b.status in ('reportado', 'pagado') then
    if not d.fill and d.depart_at - now() < interval '6 hours' then
      raise exception 'Faltan menos de 6 horas para la salida: ya no se puede cancelar con devolución.'; end if;
    update public.term_bookings set status = 'reembolso', refund = price - commission where id = b.id;
    perform private.term_push_admins('↩️ Devolución de pasaje', b.name || ' canceló su puesto ' || b.seat || ' (' || d.origin || ' → ' || d.dest || '). Devuélvele $' || (b.price - b.commission) || '.', 'term-ref-' || b.id);
    return 'reembolso';
  end if;
  raise exception 'Ese puesto ya no se puede cancelar.';
end $$;

/* ---------- Chofer o dueño ---------- */
create or replace function public.term_apply(p_kind text, p_line text, p_plate text, p_desc text, p_seats int, p_permit text, p_pm_bank text, p_pm_phone text, p_pm_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); o public.term_ops; v_re boolean;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if p_kind not in ('buseta', 'carro') then raise exception 'Elige buseta o carro por puesto.'; end if;
  if p_seats is null or p_seats < 2 or p_seats > 60 or (p_kind = 'carro' and p_seats > 6) then raise exception 'Revisa cuántos puestos tiene.'; end if;
  if length(regexp_replace(coalesce(p_pm_phone, ''), '\D', '', 'g')) < 10 or length(coalesce(trim(p_pm_bank), '')) < 4 or length(coalesce(trim(p_pm_id), '')) < 5 then
    raise exception 'Completa tu Pago Móvil para poder pagarte.'; end if;
  select * into o from public.term_ops where owner_id = v_uid for update;
  if found and o.status = 'suspendido' then raise exception 'Tu registro está suspendido. Escríbele a VillaGo.'; end if;
  v_re := not found or o.status <> 'aprobado' or o.kind <> p_kind or upper(o.plate) <> upper(trim(p_plate)) or o.seats <> p_seats or o.line_name <> trim(p_line);
  insert into public.term_ops (owner_id, kind, line_name, plate, vehicle_desc, seats, permit, pm_bank, pm_phone, pm_id, status)
  values (v_uid, p_kind, trim(p_line), upper(trim(p_plate)), trim(p_desc), p_seats, nullif(trim(p_permit), ''), trim(p_pm_bank), trim(p_pm_phone), trim(p_pm_id), 'pendiente')
  on conflict (owner_id) do update set kind = excluded.kind, line_name = excluded.line_name, plate = excluded.plate, vehicle_desc = excluded.vehicle_desc,
    seats = excluded.seats, permit = excluded.permit, pm_bank = excluded.pm_bank, pm_phone = excluded.pm_phone, pm_id = excluded.pm_id,
    status = case when v_re then 'pendiente' else public.term_ops.status end
  returning * into o;
  if v_re then perform private.term_push_admins('🚌 Registro en el Terminal', o.line_name || ' · ' || o.kind || ' · placa ' || o.plate || ' espera tu aprobación.', 'term-op-' || o.id); end if;
  return to_jsonb(o) - 'owner_id';
end $$;

create or replace function public.term_publish(p_origin text, p_dest text, p_depart timestamptz, p_fill boolean, p_price numeric, p_meet text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare o public.term_ops := private.term_my_op(); v_id bigint;
begin
  if o.id is null or o.status <> 'aprobado' then raise exception 'Tu vehículo todavía no está aprobado.'; end if;
  if length(trim(coalesce(p_origin, ''))) < 2 or length(trim(coalesce(p_dest, ''))) < 2 then raise exception 'Escribe de dónde sale y a dónde va.'; end if;
  if not coalesce(p_fill, false) and (p_depart is null or p_depart < now() + interval '10 minutes' or p_depart > now() + interval '30 days') then
    raise exception 'Elige una hora de salida (desde dentro de 10 minutos hasta 30 días).'; end if;
  if p_price is null or p_price <= 0 or p_price > 500 then raise exception 'Revisa el precio del puesto.'; end if;
  if (select count(*) from public.term_deps where op_id = o.id and status = 'abierta') >= 15 then raise exception 'Tienes muchas salidas abiertas. Cierra alguna primero.'; end if;
  insert into public.term_deps (op_id, origin, dest, depart_at, fill, price, meet)
  values (o.id, trim(p_origin), trim(p_dest), case when coalesce(p_fill, false) then null else p_depart end, coalesce(p_fill, false), round(p_price, 2), nullif(left(trim(p_meet), 120), ''))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.term_op_view()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.term_ops := private.term_my_op();
begin
  if o.id is null then return null; end if;
  return jsonb_build_object('op', to_jsonb(o) - 'owner_id',
    'owed', coalesce((select sum(b.price - b.commission) from public.term_bookings b join public.term_deps d on d.id = b.dep_id
                      where d.op_id = o.id and b.status in ('pagado', 'abordo')), 0)
          - coalesce((select sum(amount) from public.term_payouts where op_id = o.id), 0),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('amount', amount, 'ref', ref, 'at', created_at) order by created_at desc) from (select * from public.term_payouts where op_id = o.id order by created_at desc limit 10) p), '[]'::jsonb),
    'deps', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'origin', d.origin, 'dest', d.dest, 'depart_at', d.depart_at, 'fill', d.fill, 'price', d.price, 'meet', d.meet, 'status', d.status,
        'bookings', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'seat', b.seat, 'name', b.name, 'phone', case when b.status in ('pagado', 'abordo') then b.phone end, 'code', case when b.status in ('pagado', 'abordo') then b.code end, 'status', b.status) order by b.seat)
          from public.term_bookings b where b.dep_id = d.id and b.status in ('apartado', 'reportado', 'pagado', 'abordo', 'terminal')), '[]'::jsonb))
        order by d.status <> 'abierta', d.depart_at nulls first)
      from public.term_deps d where d.op_id = o.id and (d.status = 'abierta' or d.created_at > now() - interval '3 days')), '[]'::jsonb));
end $$;

create or replace function public.term_op_seat(p_dep bigint, p_seat int, p_sell boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.term_ops := private.term_my_op(); d public.term_deps;
begin
  select * into d from public.term_deps where id = p_dep and op_id = o.id;
  if not found or d.status <> 'abierta' then raise exception 'Esa salida no está abierta.'; end if;
  if p_seat < 1 or p_seat > o.seats then raise exception 'Ese puesto no existe.'; end if;
  if p_sell then
    begin
      insert into public.term_bookings (dep_id, seat, status, name) values (p_dep, p_seat, 'terminal', 'Vendido en el terminal');
    exception when unique_violation then raise exception 'Ese puesto ya está ocupado.'; end;
  else
    delete from public.term_bookings where dep_id = p_dep and seat = p_seat and status = 'terminal';
  end if;
end $$;

create or replace function public.term_board(p_dep bigint, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.term_ops := private.term_my_op(); b public.term_bookings;
begin
  select b2.* into b from public.term_bookings b2 join public.term_deps d on d.id = b2.dep_id
   where b2.dep_id = p_dep and d.op_id = o.id and upper(b2.code) = upper(trim(p_code)) for update of b2;
  if not found then raise exception 'Ese código no es de esta salida.'; end if;
  if b.status = 'abordo' then return jsonb_build_object('seat', b.seat, 'name', b.name, 'again', true); end if;
  if b.status <> 'pagado' then raise exception 'Ese boleto todavía no está pagado.'; end if;
  update public.term_bookings set status = 'abordo', boarded_at = now() where id = b.id;
  return jsonb_build_object('seat', b.seat, 'name', b.name, 'again', false);
end $$;

create or replace function public.term_dep_status(p_dep bigint, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.term_ops := private.term_my_op(); d public.term_deps; b record; v_admin boolean := private.is_admin();
begin
  select * into d from public.term_deps where id = p_dep and (op_id = o.id or v_admin) for update;
  if not found then raise exception 'No encontramos esa salida.'; end if;
  if d.status <> 'abierta' then raise exception 'Esa salida ya está cerrada.'; end if;
  if p_status = 'salio' then
    update public.term_deps set status = 'salio' where id = d.id;
    update public.term_bookings set status = 'cancelado' where dep_id = d.id and status = 'apartado';
    for b in select * from public.term_bookings where dep_id = d.id and status = 'reportado' loop
      perform private.term_push_admins('⚠️ Salió con un pago sin confirmar', b.name || ' · puesto ' || b.seat || ' · ' || d.origin || ' → ' || d.dest, 'term-pay-' || b.id);
    end loop;
  elsif p_status = 'cancelada' then
    update public.term_deps set status = 'cancelada', cancel_reason = nullif(left(trim(p_reason), 150), '') where id = d.id;
    for b in select * from public.term_bookings where dep_id = d.id and status in ('apartado', 'reportado', 'pagado') loop
      update public.term_bookings set status = case when b.status = 'apartado' then 'cancelado' else 'reembolso' end,
        refund = case when b.status = 'apartado' then null else b.price end where id = b.id;
      if b.passenger_id is not null then
        perform private.term_push(b.passenger_id, '❌ Se canceló tu salida ' || d.origin || ' → ' || d.dest,
          case when b.status = 'apartado' then 'El vehículo canceló la salida. Busca otra en el Terminal.' else 'Te devolvemos todo tu pasaje ($' || b.price || '). Te avisamos cuando lo enviemos.' end, 'term-' || b.id);
      end if;
      if b.status <> 'apartado' then
        perform private.term_push_admins('↩️ Salida cancelada: devolver pasaje', b.name || ' · $' || b.price || ' · ' || d.origin || ' → ' || d.dest, 'term-ref-' || b.id);
      end if;
    end loop;
  else raise exception 'Estado no válido.'; end if;
end $$;

/* ---------- Admin ---------- */
create or replace function public.term_admin()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  return jsonb_build_object(
    'ops', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object('owner', p.full_name, 'owner_phone', p.phone,
        'owed', coalesce((select sum(b.price - b.commission) from public.term_bookings b join public.term_deps d on d.id = b.dep_id where d.op_id = o.id and b.status in ('pagado', 'abordo') and d.status = 'salio'), 0)
              - coalesce((select sum(amount) from public.term_payouts where op_id = o.id), 0),
        'upcoming', coalesce((select sum(b.price - b.commission) from public.term_bookings b join public.term_deps d on d.id = b.dep_id where d.op_id = o.id and b.status in ('pagado', 'abordo') and d.status = 'abierta'), 0),
        'earned', coalesce((select sum(b.commission) from public.term_bookings b where b.dep_id in (select id from public.term_deps where op_id = o.id) and b.status in ('pagado', 'abordo')), 0))
        order by o.status <> 'pendiente', o.created_at desc)
      from public.term_ops o left join public.profiles p on p.id = o.owner_id), '[]'::jsonb),
    'pays', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'seat', b.seat, 'name', b.name, 'phone', b.phone, 'price', b.price, 'ref', b.pay_ref, 'proof', b.proof_path, 'status', b.status, 'refund', b.refund,
        'dep', d.origin || ' → ' || d.dest || ' · ' || private.term_when(d), 'line', o.line_name) order by b.created_at)
      from public.term_bookings b join public.term_deps d on d.id = b.dep_id join public.term_ops o on o.id = d.op_id
      where b.status in ('reportado', 'reembolso')), '[]'::jsonb),
    'deps', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'line', o.line_name, 'origin', d.origin, 'dest', d.dest, 'when', private.term_when(d), 'price', d.price,
        'sold', (select count(*) from public.term_bookings b where b.dep_id = d.id and b.status in ('pagado', 'abordo')), 'seats', o.seats) order by d.depart_at nulls first)
      from public.term_deps d join public.term_ops o on o.id = d.op_id where d.status = 'abierta'), '[]'::jsonb));
end $$;

create or replace function public.term_admin_op(p_op bigint, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.term_ops;
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  if p_status not in ('aprobado', 'rechazado', 'suspendido') then raise exception 'Estado no válido.'; end if;
  update public.term_ops set status = p_status, admin_note = nullif(left(trim(p_note), 200), '') where id = p_op returning * into o;
  if not found then raise exception 'No encontramos ese registro.'; end if;
  perform private.term_push(o.owner_id,
    case p_status when 'aprobado' then '✅ Tu vehículo fue aprobado en el Terminal' when 'rechazado' then '❌ Tu registro en el Terminal no fue aprobado' else '⛔ Tu registro en el Terminal fue suspendido' end,
    case p_status when 'aprobado' then 'Ya puedes publicar tus salidas y vender puestos por VillaGo.' else coalesce(nullif(trim(p_note), ''), 'Escríbele a VillaGo para saber más.') end, 'term-op');
end $$;

create or replace function public.term_confirm(p_booking bigint, p_ok boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.term_bookings; d public.term_deps; o public.term_ops;
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  select * into b from public.term_bookings where id = p_booking for update;
  if not found or b.status <> 'reportado' then raise exception 'Ese pago ya fue revisado.'; end if;
  select * into d from public.term_deps where id = b.dep_id; select * into o from public.term_ops where id = d.op_id;
  if p_ok then
    update public.term_bookings set status = 'pagado', paid_at = now() where id = b.id;
    perform private.term_push(b.passenger_id, '🎫 ¡Tu boleto está listo! ' || b.code,
      d.origin || ' → ' || d.dest || ' · ' || private.term_when(d) || ' · puesto ' || b.seat || '. Muéstrale el código al chofer.', 'term-' || b.id);
    perform private.term_push(o.owner_id, '🎫 Vendiste el puesto ' || b.seat, b.name || ' · ' || d.origin || ' → ' || d.dest || ' · ' || private.term_when(d), 'term-op-' || d.id);
  else
    update public.term_bookings set status = 'apartado', hold_until = now() + interval '30 minutes', pay_ref = null, proof_path = null where id = b.id;
    perform private.term_push(b.passenger_id, '❌ No encontramos tu pago del pasaje', coalesce(nullif(trim(p_note), ''), 'Revisa la referencia y la captura.') || ' Tienes 30 minutos para enviarlo de nuevo.', 'term-' || b.id);
  end if;
end $$;

create or replace function public.term_refunded(p_booking bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.term_bookings;
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  update public.term_bookings set status = 'reembolsado' where id = p_booking and status = 'reembolso' returning * into b;
  if not found then raise exception 'Esa devolución ya fue marcada.'; end if;
  if b.passenger_id is not null then perform private.term_push(b.passenger_id, '↩️ Te devolvimos tu pasaje', 'Enviamos $' || b.refund || ' a tu Pago Móvil. Revisa tu banco.', 'term-' || b.id); end if;
end $$;

create or replace function public.term_payout(p_op bigint, p_amount numeric, p_ref text)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.term_ops;
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Escribe el monto.'; end if;
  select * into o from public.term_ops where id = p_op; if not found then raise exception 'No encontramos ese registro.'; end if;
  insert into public.term_payouts (op_id, amount, ref) values (p_op, round(p_amount, 2), nullif(left(trim(p_ref), 40), ''));
  perform private.term_push(o.owner_id, '💸 VillaGo te pagó $' || round(p_amount, 2), 'Por tus pasajes vendidos en el Terminal' || coalesce(' · Ref ' || nullif(trim(p_ref), ''), '') || '.', 'term-pay');
end $$;

/* ---------- Cada minuto: vencer apartados, recordatorios y cerrar salidas viejas ---------- */
create or replace function private.term_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  update public.term_bookings set status = 'expirado' where status = 'apartado' and hold_until < now();
  for r in select b.id, b.passenger_id, b.seat, b.code, d.origin, d.dest, d.depart_at, d.meet from public.term_bookings b join public.term_deps d on d.id = b.dep_id
           where b.status = 'pagado' and not b.remind_day and not d.fill and d.status = 'abierta' and d.depart_at between now() + interval '2 hours' and now() + interval '24 hours'
             and b.paid_at < d.depart_at - interval '24 hours' loop
    update public.term_bookings set remind_day = true where id = r.id;
    perform private.term_push(r.passenger_id, '🚌 Mañana viajas a ' || r.dest, 'Sale ' || to_char(r.depart_at at time zone 'America/Caracas', 'DD/MM HH12:MI am') || coalesce(' desde ' || r.meet, '') || ' · puesto ' || r.seat || ' · boleto ' || r.code || '.', 'term-' || r.id);
  end loop;
  for r in select b.id, b.passenger_id, b.seat, b.code, d.dest, d.depart_at, d.meet from public.term_bookings b join public.term_deps d on d.id = b.dep_id
           where b.status = 'pagado' and not b.remind_hour and not d.fill and d.status = 'abierta' and d.depart_at between now() and now() + interval '1 hour' loop
    update public.term_bookings set remind_hour = true, remind_day = true where id = r.id;
    perform private.term_push(r.passenger_id, '⏰ Tu salida a ' || r.dest || ' es en menos de 1 hora', coalesce('Llega a ' || r.meet || '. ', '') || 'Puesto ' || r.seat || ' · boleto ' || r.code || '. ¿Te llevamos? Pide tu moto o carro.', 'term-' || r.id);
  end loop;
  update public.term_deps set status = 'salio' where status = 'abierta' and ((not fill and depart_at < now() - interval '3 hours') or (fill and created_at < now() - interval '2 days'));
end $$;

revoke all on function private.term_push(uuid, text, text, text, text), private.term_push_admins(text, text, text), private.term_my_op(), private.term_tick() from public, anon, authenticated;
revoke all on function public.term_list(), public.term_reserve(bigint, int, text, text), public.term_pay(bigint, text, text), public.term_cancel(bigint),
  public.term_apply(text, text, text, text, int, text, text, text, text), public.term_publish(text, text, timestamptz, boolean, numeric, text), public.term_op_view(),
  public.term_op_seat(bigint, int, boolean), public.term_board(bigint, text), public.term_dep_status(bigint, text, text),
  public.term_admin(), public.term_admin_op(bigint, text, text), public.term_confirm(bigint, boolean, text), public.term_refunded(bigint), public.term_payout(bigint, numeric, text) from public, anon;
grant execute on function public.term_list(), public.term_reserve(bigint, int, text, text), public.term_pay(bigint, text, text), public.term_cancel(bigint),
  public.term_apply(text, text, text, text, int, text, text, text, text), public.term_publish(text, text, timestamptz, boolean, numeric, text), public.term_op_view(),
  public.term_op_seat(bigint, int, boolean), public.term_board(bigint, text), public.term_dep_status(bigint, text, text),
  public.term_admin(), public.term_admin_op(bigint, text, text), public.term_confirm(bigint, boolean, text), public.term_refunded(bigint), public.term_payout(bigint, numeric, text) to authenticated;

select cron.schedule('terminal', '* * * * *', 'select private.term_tick()');
