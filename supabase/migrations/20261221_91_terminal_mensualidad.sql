-- Terminal con mensualidad por línea (sin comisión por pasaje).
-- El pasajero aparta su puesto y le paga DIRECTO al chofer (Pago Móvil o en el terminal).
-- El chofer confirma el pago en la app. MachiGo no toca el dinero del pasaje.
-- Cada línea paga una mensualidad; 15 días gratis desde que se aprueba su primera unidad.

create table if not exists public.term_lines (
  id bigint generated always as identity primary key,
  name text not null check (length(name) between 2 and 80),
  name_key text not null unique,
  status text not null default 'activa' check (status in ('activa', 'suspendida')),
  trial_until timestamptz,
  paid_until timestamptz,
  warn3_for timestamptz, warn0_for timestamptz,
  created_at timestamptz not null default now()
);
alter table public.term_lines enable row level security;
revoke all on public.term_lines from anon, authenticated;
alter table public.term_ops add column if not exists line_id bigint references public.term_lines(id);

alter table public.app_settings add column if not exists term_line_fee numeric;
grant update (term_line_fee) on public.app_settings to authenticated;

create or replace function private.term_key(p text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(lower(trim(coalesce(p, ''))), '\s+', ' ', 'g');
$$;
-- Líneas que ya existían
insert into public.term_lines (name, name_key)
select distinct on (private.term_key(line_name)) trim(line_name), private.term_key(line_name) from public.term_ops
on conflict (name_key) do nothing;
update public.term_ops o set line_id = l.id from public.term_lines l where l.name_key = private.term_key(o.line_name) and o.line_id is null;
update public.term_lines l set trial_until = now() + interval '15 days', paid_until = now() + interval '15 days'
 where paid_until is null and exists (select 1 from public.term_ops o where o.line_id = l.id and o.status = 'aprobado');

-- ¿La línea de este vehículo está al día?
create or replace function private.term_line_ok(p_line bigint) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select status = 'activa' and paid_until >= now() from public.term_lines where id = p_line), false);
$$;
create or replace function private.term_wa(p_user uuid) returns text language sql stable security definer set search_path = '' as $$
  select phone from public.profiles where id = p_user;
$$;

/* ---------- Pasajero ---------- */
create or replace function public.term_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); s public.app_settings;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into s from public.app_settings where id = 1;
  return jsonb_build_object(
    'rate', s.bs_rate,
    'lines', coalesce((select jsonb_agg(name order by name) from public.term_lines where status = 'activa'), '[]'::jsonb),
    'deps', coalesce((select jsonb_agg(jsonb_build_object(
        'id', d.id, 'origin', d.origin, 'dest', d.dest, 'depart_at', d.depart_at, 'fill', d.fill, 'price', d.price, 'meet', d.meet,
        'kind', o.kind, 'line', o.line_name, 'vehicle', o.vehicle_desc, 'seats', o.seats,
        'taken', coalesce((select jsonb_agg(b.seat order by b.seat) from public.term_bookings b where b.dep_id = d.id and b.status in ('pagado', 'abordo', 'terminal')), '[]'::jsonb),
        'hold', coalesce((select jsonb_agg(b.seat order by b.seat) from public.term_bookings b where b.dep_id = d.id and b.status in ('apartado', 'reportado')), '[]'::jsonb))
        order by d.fill, d.depart_at)
      from public.term_deps d join public.term_ops o on o.id = d.op_id
      where d.status = 'abierta' and o.status = 'aprobado' and private.term_line_ok(o.line_id)
        and (d.fill or d.depart_at > now() - interval '15 minutes')), '[]'::jsonb),
    'mine', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'seat', b.seat, 'code', b.code, 'status', b.status, 'price', b.price, 'hold_until', b.hold_until, 'name', b.name,
        'pm', case when b.status in ('apartado', 'reportado') then jsonb_build_object('bank', o.pm_bank, 'phone', o.pm_phone, 'id', o.pm_id) end,
        'wa', case when b.status in ('apartado', 'reportado', 'pagado') and d.status = 'abierta' then private.term_wa(o.owner_id) end,
        'dep', jsonb_build_object('id', d.id, 'origin', d.origin, 'dest', d.dest, 'depart_at', d.depart_at, 'fill', d.fill, 'meet', d.meet, 'status', d.status,
                                  'kind', o.kind, 'line', o.line_name, 'vehicle', o.vehicle_desc, 'plate', o.plate))
        order by b.created_at desc)
      from public.term_bookings b join public.term_deps d on d.id = b.dep_id join public.term_ops o on o.id = d.op_id
      where b.passenger_id = v_uid and b.status not in ('expirado') and b.created_at > now() - interval '45 days'), '[]'::jsonb),
    'op', (select to_jsonb(o) - 'owner_id' from public.term_ops o where o.owner_id = v_uid));
end $$;

create or replace function public.term_reserve(p_dep bigint, p_seat int, p_name text, p_phone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); d public.term_deps; o public.term_ops; b public.term_bookings; v_code text;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  select * into d from public.term_deps where id = p_dep for update;
  if not found or d.status <> 'abierta' or (not d.fill and d.depart_at < now()) then raise exception 'Esa salida ya no está disponible.'; end if;
  select * into o from public.term_ops where id = d.op_id;
  if o.status <> 'aprobado' or not private.term_line_ok(o.line_id) then raise exception 'Esa salida ya no está disponible.'; end if;
  if o.owner_id = v_uid then raise exception 'No puedes apartar un puesto en tu propio vehículo.'; end if;
  if p_seat < 1 or p_seat > o.seats then raise exception 'Ese puesto no existe.'; end if;
  if length(trim(coalesce(p_name, ''))) < 3 then raise exception 'Escribe el nombre de quien viaja.'; end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 10 then raise exception 'Escribe un teléfono válido.'; end if;
  if (select count(*) from public.term_bookings where dep_id = p_dep and passenger_id = v_uid and status in ('apartado', 'reportado', 'pagado', 'abordo')) >= 6 then
    raise exception 'Puedes apartar hasta 6 puestos por salida.'; end if;
  loop
    v_code := 'MG-' || (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '') from generate_series(1, 4));
    exit when not exists (select 1 from public.term_bookings where code = v_code);
  end loop;
  begin
    insert into public.term_bookings (dep_id, seat, passenger_id, name, phone, code, status, price, commission, hold_until)
    values (p_dep, p_seat, v_uid, left(trim(p_name), 80), left(trim(p_phone), 20), v_code, 'apartado', d.price, 0, now() + interval '15 minutes')
    returning * into b;
  exception when unique_violation then
    raise exception 'Alguien acaba de apartar ese puesto. Elige otro.';
  end;
  perform private.term_push(o.owner_id, '🟡 Te apartaron el puesto ' || b.seat, b.name || ' · ' || d.origin || ' → ' || d.dest || ' · ' || private.term_when(d) || '. Cuando te llegue el pago, confírmalo en el Terminal.', 'term-op-' || d.id);
  return to_jsonb(b) || jsonb_build_object('pm', jsonb_build_object('bank', o.pm_bank, 'phone', o.pm_phone, 'id', o.pm_id), 'wa', private.term_wa(o.owner_id));
end $$;

-- El pasajero avisa que ya le pagó al chofer (la captura se la manda por WhatsApp)
create or replace function public.term_pay(p_booking bigint, p_ref text, p_proof text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); b public.term_bookings; d public.term_deps; o public.term_ops;
begin
  select * into b from public.term_bookings where id = p_booking and passenger_id = v_uid for update;
  if not found then raise exception 'No encontramos ese puesto.'; end if;
  if b.status <> 'apartado' then raise exception 'Ese puesto ya no está apartado. Apártalo de nuevo.'; end if;
  if b.hold_until < now() then raise exception 'Se venció el tiempo para pagar. Aparta el puesto de nuevo.'; end if;
  update public.term_bookings set status = 'reportado', pay_ref = nullif(left(trim(coalesce(p_ref, '')), 30), '') where id = b.id;
  select * into d from public.term_deps where id = b.dep_id; select * into o from public.term_ops where id = d.op_id;
  perform private.term_push(o.owner_id, '💸 ' || b.name || ' dice que te pagó el puesto ' || b.seat,
    d.origin || ' → ' || d.dest || coalesce(' · Ref ' || nullif(trim(coalesce(p_ref, '')), ''), '') || '. Revisa tu banco y confírmalo en el Terminal.', 'term-op-' || d.id);
end $$;

-- El chofer confirma (o rechaza) el pago de un puesto
create or replace function public.term_op_confirm(p_booking bigint, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.term_ops := private.term_my_op(); b public.term_bookings; d public.term_deps;
begin
  select b2.* into b from public.term_bookings b2 join public.term_deps d2 on d2.id = b2.dep_id where b2.id = p_booking and d2.op_id = o.id for update of b2;
  if not found then raise exception 'No encontramos ese puesto.'; end if;
  if b.status not in ('apartado', 'reportado') then raise exception 'Ese puesto ya fue revisado.'; end if;
  select * into d from public.term_deps where id = b.dep_id;
  if p_ok then
    update public.term_bookings set status = 'pagado', paid_at = now() where id = b.id;
    if b.passenger_id is not null then perform private.term_push(b.passenger_id, '🎫 ¡Tu puesto ' || b.seat || ' está confirmado!',
      d.origin || ' → ' || d.dest || ' · ' || private.term_when(d) || coalesce(' · 📍 ' || d.meet, '') || '. Muéstrale el código ' || b.code || ' al chofer.', 'term-' || b.id); end if;
  else
    update public.term_bookings set status = 'cancelado' where id = b.id;
    if b.passenger_id is not null then perform private.term_push(b.passenger_id, '❌ El chofer no confirmó tu puesto ' || b.seat,
      'No le llegó el pago. Escríbele por WhatsApp o aparta otro puesto.', 'term-' || b.id); end if;
  end if;
end $$;

create or replace function public.term_cancel(p_booking bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); b public.term_bookings; d public.term_deps; o public.term_ops;
begin
  select * into b from public.term_bookings where id = p_booking and passenger_id = v_uid for update;
  if not found then raise exception 'No encontramos ese puesto.'; end if;
  if b.status not in ('apartado', 'reportado', 'pagado') then raise exception 'Ese puesto ya no se puede cancelar.'; end if;
  select * into d from public.term_deps where id = b.dep_id; select * into o from public.term_ops where id = d.op_id;
  update public.term_bookings set status = 'cancelado' where id = b.id;
  perform private.term_push(o.owner_id, '↩️ ' || b.name || ' soltó el puesto ' || b.seat, d.origin || ' → ' || d.dest || ' · ' || private.term_when(d)
    || case when b.status = 'apartado' then '. El puesto quedó libre.' else '. Ya te había pagado: arreglen la devolución por WhatsApp.' end, 'term-op-' || d.id);
  return case when b.status = 'apartado' then 'cancelado' else 'pagado' end;
end $$;

/* ---------- Chofer ---------- */
create or replace function public.term_apply(p_kind text, p_line text, p_plate text, p_desc text, p_seats int, p_permit text, p_pm_bank text, p_pm_phone text, p_pm_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); o public.term_ops; v_re boolean; v_line bigint;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if p_kind not in ('buseta', 'carro') then raise exception 'Elige buseta o carro por puesto.'; end if;
  if p_seats is null or p_seats < 2 or p_seats > 60 or (p_kind = 'carro' and p_seats > 6) then raise exception 'Revisa cuántos puestos tiene.'; end if;
  if length(trim(coalesce(p_line, ''))) < 2 then raise exception 'Escribe el nombre de tu línea.'; end if;
  if length(regexp_replace(coalesce(p_pm_phone, ''), '\D', '', 'g')) < 10 or length(coalesce(trim(p_pm_bank), '')) < 4 or length(coalesce(trim(p_pm_id), '')) < 5 then
    raise exception 'Completa tu Pago Móvil: ahí te pagan los pasajeros.'; end if;
  insert into public.term_lines (name, name_key) values (trim(p_line), private.term_key(p_line)) on conflict (name_key) do nothing;
  select id into v_line from public.term_lines where name_key = private.term_key(p_line);
  select * into o from public.term_ops where owner_id = v_uid for update;
  if found and o.status = 'suspendido' then raise exception 'Tu registro está suspendido. Escríbele a MachiGo.'; end if;
  v_re := not found or o.status <> 'aprobado' or o.kind <> p_kind or upper(o.plate) <> upper(trim(p_plate)) or o.seats <> p_seats or o.line_id is distinct from v_line;
  insert into public.term_ops (owner_id, kind, line_name, line_id, plate, vehicle_desc, seats, permit, pm_bank, pm_phone, pm_id, status)
  values (v_uid, p_kind, (select name from public.term_lines where id = v_line), v_line, upper(trim(p_plate)), trim(p_desc), p_seats, nullif(trim(p_permit), ''), trim(p_pm_bank), trim(p_pm_phone), trim(p_pm_id), 'pendiente')
  on conflict (owner_id) do update set kind = excluded.kind, line_name = excluded.line_name, line_id = excluded.line_id, plate = excluded.plate, vehicle_desc = excluded.vehicle_desc,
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
  if not private.term_line_ok(o.line_id) then raise exception 'La mensualidad de tu línea está vencida. Pídele a tu línea que la renueve con MachiGo.'; end if;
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
declare o public.term_ops := private.term_my_op(); l public.term_lines;
begin
  if o.id is null then return null; end if;
  select * into l from public.term_lines where id = o.line_id;
  return jsonb_build_object('op', to_jsonb(o) - 'owner_id',
    'line', jsonb_build_object('name', l.name, 'status', l.status, 'paid_until', l.paid_until, 'trial', l.trial_until is not null and l.paid_until <= l.trial_until, 'ok', private.term_line_ok(o.line_id)),
    'deps', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'origin', d.origin, 'dest', d.dest, 'depart_at', d.depart_at, 'fill', d.fill, 'price', d.price, 'meet', d.meet, 'status', d.status,
        'bookings', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'seat', b.seat, 'name', b.name, 'phone', b.phone, 'code', b.code, 'ref', b.pay_ref, 'status', b.status) order by b.seat)
          from public.term_bookings b where b.dep_id = d.id and b.status in ('apartado', 'reportado', 'pagado', 'abordo', 'terminal')), '[]'::jsonb))
        order by d.status <> 'abierta', d.depart_at nulls first)
      from public.term_deps d where d.op_id = o.id and (d.status = 'abierta' or d.created_at > now() - interval '3 days')), '[]'::jsonb));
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
    update public.term_bookings set status = 'cancelado' where dep_id = d.id and status in ('apartado', 'reportado');
  elsif p_status = 'cancelada' then
    update public.term_deps set status = 'cancelada', cancel_reason = nullif(left(trim(p_reason), 150), '') where id = d.id;
    for b in select * from public.term_bookings where dep_id = d.id and status in ('apartado', 'reportado', 'pagado') loop
      update public.term_bookings set status = 'cancelado' where id = b.id;
      if b.passenger_id is not null then
        perform private.term_push(b.passenger_id, '❌ Se canceló tu salida ' || d.origin || ' → ' || d.dest,
          coalesce(nullif(trim(p_reason), '') || '. ', '') || case when b.status = 'apartado' then 'Busca otra salida en el Terminal.' else 'Si ya le pagaste, escríbele al chofer por WhatsApp para la devolución.' end, 'term-' || b.id);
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
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'status', l.status, 'paid_until', l.paid_until,
        'trial', l.trial_until is not null and l.paid_until <= l.trial_until, 'ok', private.term_line_ok(l.id),
        'units', (select count(*) from public.term_ops o where o.line_id = l.id and o.status = 'aprobado'),
        'pending', (select count(*) from public.term_ops o where o.line_id = l.id and o.status = 'pendiente'))
        order by l.paid_until nulls first)
      from public.term_lines l where exists (select 1 from public.term_ops o where o.line_id = l.id)), '[]'::jsonb),
    'ops', coalesce((select jsonb_agg(to_jsonb(o) - 'owner_id' || jsonb_build_object('owner', p.full_name, 'owner_phone', p.phone)
        order by o.status <> 'pendiente', o.line_name, o.created_at desc)
      from public.term_ops o left join public.profiles p on p.id = o.owner_id), '[]'::jsonb),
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
  -- La primera unidad aprobada arranca los 15 días gratis de la línea
  if p_status = 'aprobado' then
    update public.term_lines set trial_until = now() + interval '15 days', paid_until = now() + interval '15 days' where id = o.line_id and paid_until is null;
  end if;
  perform private.term_push(o.owner_id,
    case p_status when 'aprobado' then '✅ Tu vehículo fue aprobado en el Terminal' when 'rechazado' then '❌ Tu registro en el Terminal no fue aprobado' else '⛔ Tu registro en el Terminal fue suspendido' end,
    case p_status when 'aprobado' then 'Ya puedes publicar tus salidas. Los pasajeros te pagan directo a ti.' else coalesce(nullif(trim(p_note), ''), 'Escríbele a MachiGo para saber más.') end, 'term-op');
end $$;

-- Registrar el pago de la mensualidad (meses) o suspender/activar una línea
create or replace function public.term_admin_line(p_line bigint, p_months int, p_status text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.term_lines; r record;
begin
  if not private.is_admin() then raise exception 'Solo el administrador.'; end if;
  select * into l from public.term_lines where id = p_line for update;
  if not found then raise exception 'No encontramos esa línea.'; end if;
  if coalesce(p_months, 0) > 0 then
    if p_months > 12 then raise exception 'Máximo 12 meses de una vez.'; end if;
    update public.term_lines set paid_until = greatest(coalesce(paid_until, now()), now()) + make_interval(months => p_months), status = 'activa' where id = l.id returning * into l;
    for r in select owner_id from public.term_ops where line_id = l.id and status = 'aprobado' loop
      perform private.term_push(r.owner_id, '✅ Mensualidad de ' || l.name || ' registrada',
        'La línea está activa hasta el ' || to_char(l.paid_until at time zone 'America/Caracas', 'DD/MM/YYYY') || '. ¡Gracias!', 'term-line');
    end loop;
  end if;
  if p_status in ('activa', 'suspendida') then update public.term_lines set status = p_status where id = l.id; end if;
end $$;

/* ---------- Cada minuto: vencer apartados, avisos de mensualidad y cerrar salidas viejas ---------- */
create or replace function private.term_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare r record; o record;
begin
  -- Apartado sin avisar que pagó: se libera a los 15 min
  for r in update public.term_bookings b set status = 'expirado' from public.term_deps d, public.term_ops op
           where b.status = 'apartado' and b.hold_until < now() and d.id = b.dep_id and op.id = d.op_id
           returning b.passenger_id, b.seat, op.owner_id, d.id as dep loop
    if r.passenger_id is not null then perform private.term_push(r.passenger_id, '⌛ Se liberó el puesto ' || r.seat, 'Pasaron 15 minutos sin pagar. Si todavía quieres viajar, apártalo de nuevo.', 'term-x-' || r.dep); end if;
  end loop;
  for r in select b.id, b.passenger_id, b.seat, b.code, d.origin, d.dest, d.depart_at, d.meet from public.term_bookings b join public.term_deps d on d.id = b.dep_id
           where b.status = 'pagado' and not b.remind_day and not d.fill and d.status = 'abierta' and d.depart_at between now() + interval '2 hours' and now() + interval '24 hours'
             and b.paid_at < d.depart_at - interval '24 hours' loop
    update public.term_bookings set remind_day = true where id = r.id;
    perform private.term_push(r.passenger_id, '🚌 Mañana viajas a ' || r.dest, 'Sale ' || to_char(r.depart_at at time zone 'America/Caracas', 'DD/MM HH12:MI am') || coalesce(' desde ' || r.meet, '') || ' · puesto ' || r.seat || ' · código ' || r.code || '.', 'term-' || r.id);
  end loop;
  for r in select b.id, b.passenger_id, b.seat, b.code, d.dest, d.depart_at, d.meet from public.term_bookings b join public.term_deps d on d.id = b.dep_id
           where b.status = 'pagado' and not b.remind_hour and not d.fill and d.status = 'abierta' and d.depart_at between now() and now() + interval '1 hour' loop
    update public.term_bookings set remind_hour = true, remind_day = true where id = r.id;
    perform private.term_push(r.passenger_id, '⏰ Tu salida a ' || r.dest || ' es en menos de 1 hora', coalesce('Llega a ' || r.meet || '. ', '') || 'Puesto ' || r.seat || ' · código ' || r.code || '. ¿Te llevamos? Pide tu moto o carro.', 'term-' || r.id);
  end loop;
  update public.term_deps set status = 'salio' where status = 'abierta' and ((not fill and depart_at < now() - interval '3 hours') or (fill and created_at < now() - interval '2 days'));
  -- Mensualidad: aviso 3 días antes y el día que vence (a los choferes de la línea y al admin)
  for r in select * from public.term_lines where status = 'activa' and paid_until is not null
           and ((paid_until between now() and now() + interval '3 days' and warn3_for is distinct from paid_until)
             or (paid_until < now() and warn0_for is distinct from paid_until)) loop
    if r.paid_until < now() then update public.term_lines set warn0_for = r.paid_until, warn3_for = r.paid_until where id = r.id;
    else update public.term_lines set warn3_for = r.paid_until where id = r.id; end if;
    for o in select owner_id from public.term_ops where line_id = r.id and status = 'aprobado' loop
      perform private.term_push(o.owner_id,
        case when r.paid_until < now() then '⛔ Venció la mensualidad de ' || r.name else '⏰ La mensualidad de ' || r.name || ' vence pronto' end,
        case when r.paid_until < now() then 'Sus salidas ya no se ven en el Terminal. Pídele a tu línea que la renueve con MachiGo.'
             else 'Vence el ' || to_char(r.paid_until at time zone 'America/Caracas', 'DD/MM') || '. Pídele a tu línea que la renueve para seguir vendiendo puestos.' end, 'term-line');
    end loop;
    perform private.term_push_admins(case when r.paid_until < now() then '⛔ Venció la mensualidad: ' || r.name else '⏰ Mensualidad por vencer: ' || r.name end,
      'Vence el ' || to_char(r.paid_until at time zone 'America/Caracas', 'DD/MM') || '. Regístrala en Admin → Terminal cuando paguen.', 'term-line-' || r.id);
  end loop;
end $$;

revoke all on function private.term_key(text), private.term_line_ok(bigint), private.term_wa(uuid), private.term_tick() from public, anon, authenticated;
revoke all on function public.term_op_confirm(bigint, boolean), public.term_admin_line(bigint, int, text) from public, anon;
grant execute on function public.term_op_confirm(bigint, boolean), public.term_admin_line(bigint, int, text) to authenticated;
