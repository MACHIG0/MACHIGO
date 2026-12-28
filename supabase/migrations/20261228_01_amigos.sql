-- Amigos: pasajeros y conductores se agregan (con permiso del otro), chatean y se piden viajes directo.
create table if not exists public.friends (
  id bigint generated always as identity primary key,
  a uuid not null references public.profiles(id) on delete cascade,
  b uuid not null references public.profiles(id) on delete cascade,
  asked_by uuid not null,
  status text not null default 'pendiente' check (status in ('pendiente', 'amigos', 'rechazado', 'bloqueado')),
  blocked_by uuid,
  a_read timestamptz not null default now(), b_read timestamptz not null default now(),
  last_at timestamptz not null default now(), created_at timestamptz not null default now(),
  check (a < b), unique (a, b));
create index if not exists friends_b_idx on public.friends (b);
create table if not exists public.friend_messages (
  id bigint generated always as identity primary key,
  friend_id bigint not null references public.friends(id) on delete cascade,
  sender uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now());
create index if not exists friend_messages_idx on public.friend_messages (friend_id, id desc);
create index if not exists friend_messages_sender_idx on public.friend_messages (sender);
create table if not exists public.friend_codes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
create table if not exists public.friend_reports (
  id bigint generated always as identity primary key,
  by_user uuid references public.profiles(id) on delete set null, against uuid references public.profiles(id) on delete set null,
  messages jsonb not null default '[]', created_at timestamptz not null default now());
create index if not exists friend_reports_by_idx on public.friend_reports (by_user);
create index if not exists friend_reports_against_idx on public.friend_reports (against);

alter table public.friends enable row level security;
alter table public.friend_messages enable row level security;
alter table public.friend_codes enable row level security;
alter table public.friend_reports enable row level security;
revoke all on public.friends, public.friend_messages, public.friend_codes, public.friend_reports from anon, authenticated;
grant select on public.friend_messages, public.friend_reports to authenticated;

create or replace function private.in_friend_chat(p_id bigint) returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (select 1 from public.friends f where f.id = p_id and f.status = 'amigos' and (select auth.uid()) in (f.a, f.b)) $function$;
revoke all on function private.in_friend_chat(bigint) from public, anon;
grant execute on function private.in_friend_chat(bigint) to authenticated;
drop policy if exists friend_messages_select on public.friend_messages;
create policy friend_messages_select on public.friend_messages for select to authenticated using (private.in_friend_chat(friend_id));
drop policy if exists friend_reports_admin on public.friend_reports;
create policy friend_reports_admin on public.friend_reports for select to authenticated using ((select private.is_admin()));
do $do$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'friend_messages') then
    alter publication supabase_realtime add table public.friend_messages; end if;
end $do$;

-- Todo lo de la pantalla de amigos en una sola consulta
create or replace function public.friends_home() returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_code text; v_list jsonb; v_sug jsonb;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  insert into public.friend_codes (user_id) values (v_uid) on conflict do nothing;
  select code into v_code from public.friend_codes where user_id = v_uid;
  select coalesce(jsonb_agg(x.j order by x.last_at desc), '[]') into v_list from (
    select f.last_at, jsonb_build_object('id', f.id, 'uid', p.id, 'name', coalesce(nullif(trim(p.full_name), ''), 'Usuario'), 'avatar_url', p.avatar_url,
      'st', case f.status when 'amigos' then 'amigos' when 'bloqueado' then 'bloqueado' else case when f.asked_by = v_uid then 'out' else 'in' end end,
      'last', case when f.status = 'amigos' then (select jsonb_build_object('body', m.body, 'at', m.created_at, 'mine', m.sender = v_uid) from public.friend_messages m where m.friend_id = f.id order by m.id desc limit 1) end,
      'unread', case when f.status = 'amigos' then (select count(*) from public.friend_messages m where m.friend_id = f.id and m.sender <> v_uid and m.created_at > case when f.a = v_uid then f.a_read else f.b_read end) else 0 end,
      'driver', case when d.id is not null then jsonb_build_object('vehicle_type', d.vehicle_type, 'vehicle_desc', d.vehicle_desc, 'plate', case when f.status = 'amigos' then d.plate end,
        'rating', d.rating, 'trips', d.trips_done, 'online', d.online and f.status = 'amigos',
        'busy', f.status = 'amigos' and exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('aceptado', 'llego', 'en_viaje'))) end) j
    from public.friends f join public.profiles p on p.id = case when f.a = v_uid then f.b else f.a end
    left join public.drivers d on d.id = p.id and d.status = 'aprobado'
    where v_uid in (f.a, f.b) and (f.status in ('pendiente', 'amigos') or (f.status = 'bloqueado' and f.blocked_by = v_uid))
    order by f.last_at desc limit 200) x;
  -- Personas con las que ya viajó y todavía no agrega
  select coalesce(jsonb_agg(jsonb_build_object('uid', p.id, 'name', coalesce(nullif(trim(p.full_name), ''), 'Usuario'), 'avatar_url', p.avatar_url, 'trips', s.n, 'at', s.at, 'drove', s.drove) order by s.at desc), '[]') into v_sug
  from (select u.o, count(*) n, max(u.at) at, bool_or(u.drove) drove from (
      select driver_id o, completed_at at, true drove from public.trips where passenger_id = v_uid and status = 'completado' and driver_id is not null
      union all select passenger_id, completed_at, false from public.trips where driver_id = v_uid and status = 'completado') u
    where u.o is not null and u.o <> v_uid and u.at > now() - interval '90 days'
      and not exists (select 1 from public.friends f where f.a = least(v_uid, u.o) and f.b = greatest(v_uid, u.o))
    group by u.o order by 3 desc limit 10) s join public.profiles p on p.id = s.o;
  return jsonb_build_object('code', v_code, 'list', v_list, 'sug', v_sug);
end $function$;

-- Numerito del perfil: mensajes sin leer y solicitudes
create or replace function public.friends_badge() returns int language sql stable security definer set search_path to '' as $function$
  select coalesce(sum(case when f.status = 'pendiente' then (f.asked_by <> (select auth.uid()))::int
    else (exists (select 1 from public.friend_messages m where m.friend_id = f.id and m.sender <> (select auth.uid()) and m.created_at > case when f.a = (select auth.uid()) then f.a_read else f.b_read end))::int end), 0)::int
  from public.friends f where (select auth.uid()) in (f.a, f.b) and f.status in ('pendiente', 'amigos') $function$;

create or replace function public.friend_card(p_code text) returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('uid', p.id, 'name', coalesce(split_part(nullif(trim(p.full_name), ''), ' ', 1), 'Usuario'), 'avatar_url', p.avatar_url, 'driver', exists (select 1 from public.drivers d where d.id = p.id and d.status = 'aprobado'))
  from public.friend_codes c join public.profiles p on p.id = c.user_id where c.code = lower(p_code) and (select auth.uid()) is not null $function$;

-- Agregar: solo a alguien con quien ya viajaste, o con el enlace que esa persona te mandó. Siempre tiene que aceptar.
create or replace function public.friend_add(p_user uuid default null, p_code text default null) returns text language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); v_to uuid; f public.friends; v_me text;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if p_code is not null then select user_id into v_to from public.friend_codes where code = lower(p_code);
  elsif exists (select 1 from public.trips t where t.status in ('aceptado', 'llego', 'en_viaje', 'completado') and ((t.passenger_id = v_uid and t.driver_id = p_user) or (t.driver_id = v_uid and t.passenger_id = p_user))) then v_to := p_user; end if;
  if v_to is null then raise exception 'No encontramos a esa persona. Pídele su enlace de amigo.'; end if;
  if v_to = v_uid then raise exception 'Ese es tu propio enlace. Mándaselo a tus amigos.'; end if;
  select coalesce(split_part(nullif(trim(full_name), ''), ' ', 1), 'Alguien') into v_me from public.profiles where id = v_uid;
  select * into f from public.friends where a = least(v_uid, v_to) and b = greatest(v_uid, v_to) for update;
  if f.id is not null then
    if f.status = 'amigos' then return 'amigos'; end if;
    if f.status = 'bloqueado' then
      if f.blocked_by = v_uid then raise exception 'Tienes a esta persona bloqueada. Desbloquéala primero.'; end if;
      return 'enviada';
    end if;
    if f.asked_by = v_uid then return 'enviada'; end if;
    update public.friends set status = 'amigos', last_at = now(), a_read = now(), b_read = now() where id = f.id;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', v_to, 'title', '🤝 ' || v_me || ' ya es tu amigo en MachiGo', 'body', 'Ahora pueden escribirse y pedirse viajes directo.', 'tag', 'amigo-' || f.id, 'url', './?v=am'));
    return 'amigos';
  end if;
  if (select count(*) from public.friends where asked_by = v_uid and created_at > now() - interval '1 day') >= 20 then raise exception 'Ya enviaste muchas solicitudes hoy. Sigue mañana.'; end if;
  insert into public.friends (a, b, asked_by) values (least(v_uid, v_to), greatest(v_uid, v_to), v_uid) on conflict (a, b) do nothing returning * into f;
  if f.id is not null then
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', v_to, 'title', '👋 ' || v_me || ' te quiere agregar', 'body', 'Acepta para escribirse y pedirse viajes directo por MachiGo.', 'tag', 'amigo-' || f.id, 'url', './?v=am'));
  end if;
  return 'enviada';
end $function$;

create or replace function public.friend_answer(p_id bigint, p_action text) returns void language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); f public.friends; v_o uuid; v_me text;
begin
  select * into f from public.friends where id = p_id and v_uid in (a, b) for update;
  if f.id is null then raise exception 'Esa persona ya no está en tu lista.'; end if;
  v_o := case when f.a = v_uid then f.b else f.a end;
  if f.status = 'bloqueado' and (f.blocked_by <> v_uid or p_action <> 'desbloquear') then raise exception 'No puedes hacer eso.'; end if;
  if p_action = 'aceptar' then
    if f.status = 'amigos' then return; end if;
    if f.asked_by = v_uid then raise exception 'Todavía falta que la otra persona acepte.'; end if;
    update public.friends set status = 'amigos', last_at = now(), a_read = now(), b_read = now() where id = f.id;
    select coalesce(split_part(nullif(trim(full_name), ''), ' ', 1), 'Alguien') into v_me from public.profiles where id = v_uid;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', v_o, 'title', '🤝 ' || v_me || ' aceptó tu solicitud', 'body', 'Ahora pueden escribirse y pedirse viajes directo.', 'tag', 'amigo-' || f.id, 'url', './?v=am'));
  elsif p_action = 'rechazar' then
    if f.status = 'pendiente' and f.asked_by <> v_uid then update public.friends set status = 'rechazado' where id = f.id; end if;
  elsif p_action = 'quitar' then
    -- si la rechazaron, no la puede borrar para volver a insistir
    if f.status = 'amigos' or (f.status = 'pendiente' and f.asked_by = v_uid) then delete from public.friends where id = f.id; end if;
  elsif p_action in ('bloquear', 'reportar') then
    if p_action = 'reportar' then
      insert into public.friend_reports (by_user, against, messages) select v_uid, v_o, coalesce(jsonb_agg(jsonb_build_object('mine', m.sender = v_uid, 'body', m.body, 'at', m.created_at) order by m.id), '[]')
        from (select * from public.friend_messages where friend_id = f.id order by id desc limit 40) m;
      perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', p.id, 'title', '🚩 Reporte en el chat de amigos',
        'body', coalesce((select full_name from public.profiles where id = v_uid), 'Un usuario') || ' reportó a ' || coalesce((select full_name from public.profiles where id = v_o), 'otro usuario') || '.', 'tag', 'amigo-rep', 'url', './?v=a')) from public.profiles p where p.role = 'admin';
    end if;
    update public.friends set status = 'bloqueado', blocked_by = v_uid where id = f.id;
  elsif p_action = 'desbloquear' then delete from public.friends where id = f.id and status = 'bloqueado';
  else raise exception 'Acción no válida.'; end if;
end $function$;

create or replace function public.friend_send(p_id bigint, p_body text) returns public.friend_messages language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); f public.friends; m public.friend_messages; v_body text := left(trim(coalesce(p_body, '')), 300); v_me text; v_seen timestamptz;
begin
  select * into f from public.friends where id = p_id and status = 'amigos' and v_uid in (a, b);
  if f.id is null then raise exception 'Ya no pueden escribirse por aquí.' using errcode = '42501'; end if;
  if v_body = '' then raise exception 'Escribe un mensaje.'; end if;
  if (select count(*) from public.friend_messages where friend_id = f.id and sender = v_uid and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Escribiste muchos mensajes seguidos. Espera un rato o pide el viaje por la app.'; end if;
  insert into public.friend_messages (friend_id, sender, body) values (f.id, v_uid, v_body) returning * into m;
  update public.friends set last_at = now(), a_read = case when a = v_uid then now() else a_read end, b_read = case when b = v_uid then now() else b_read end where id = f.id;
  v_seen := case when f.a = v_uid then f.b_read else f.a_read end;
  if v_seen < now() - interval '20 seconds' then -- si lo está leyendo ahora mismo, no hace falta avisar
    select coalesce(split_part(nullif(trim(full_name), ''), ' ', 1), 'Tu amigo') into v_me from public.profiles where id = v_uid;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', case when f.a = v_uid then f.b else f.a end, 'title', '💬 ' || v_me, 'body', left(v_body, 120), 'tag', 'amigo-' || f.id, 'url', './?v=am'));
  end if;
  return m;
end $function$;

create or replace function public.friend_read(p_id bigint) returns void language sql security definer set search_path to '' as $function$
  update public.friends set a_read = case when a = (select auth.uid()) then now() else a_read end, b_read = case when b = (select auth.uid()) then now() else b_read end
  where id = p_id and (select auth.uid()) in (a, b) $function$;

create or replace function private.friends_clean() returns void language sql security definer set search_path to '' as $function$
  delete from public.friend_messages where created_at < now() - interval '60 days';
  delete from public.friends where status = 'pendiente' and created_at < now() - interval '60 days';
  delete from public.friend_reports where created_at < now() - interval '180 days' $function$;
revoke all on function private.friends_clean() from public, anon, authenticated;
select cron.schedule('amigos-limpieza', '26 7 * * *', 'select private.friends_clean()');

revoke all on function public.friends_home(), public.friends_badge(), public.friend_card(text), public.friend_add(uuid, text), public.friend_answer(bigint, text), public.friend_send(bigint, text), public.friend_read(bigint) from public, anon;
grant execute on function public.friends_home(), public.friends_badge(), public.friend_card(text), public.friend_add(uuid, text), public.friend_answer(bigint, text), public.friend_send(bigint, text), public.friend_read(bigint) to authenticated;
