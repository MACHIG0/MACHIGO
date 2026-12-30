-- Amigos 2: encontrar por teléfono y por amigos en común, mandar productos, sitios y el viaje, y grupos de hasta 20.
alter table public.friend_codes add column by_phone boolean not null default true, add column by_friends boolean not null default true;
alter table public.friend_messages add column data jsonb check (data is null or length(data::text) <= 900);
alter table public.friend_messages drop constraint friend_messages_kind_check, add constraint friend_messages_kind_check check (kind in ('texto', 'sticker', 'voz', 'producto', 'tienda', 'lugar', 'viaje'));
create index profiles_tel_idx on public.profiles ((right(regexp_replace(phone, '\D', '', 'g'), 10)));
create table private.friend_lookups (user_id uuid not null references public.profiles(id) on delete cascade, at timestamptz not null default now());
create index friend_lookups_idx on private.friend_lookups (user_id, at);

create table public.friend_groups (id bigint generated always as identity primary key, name text not null check (char_length(name) between 1 and 30),
  owner uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now(), last_at timestamptz not null default now());
create index friend_groups_owner_idx on public.friend_groups (owner);
create table public.friend_group_members (group_id bigint not null references public.friend_groups(id) on delete cascade, user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(), read_at timestamptz not null default now(), pinged_at timestamptz, muted boolean not null default false, left_at timestamptz, primary key (group_id, user_id));
create index friend_group_members_user_idx on public.friend_group_members (user_id);
create table public.friend_group_messages (id bigint generated always as identity primary key, group_id bigint not null references public.friend_groups(id) on delete cascade,
  sender uuid not null references public.profiles(id) on delete cascade, body text not null check (char_length(body) between 1 and 300), kind text not null default 'texto' check (kind in ('texto', 'sticker', 'producto', 'tienda', 'lugar', 'viaje', 'aviso')),
  media text check (char_length(media) <= 120), data jsonb check (data is null or length(data::text) <= 900), created_at timestamptz not null default now());
create index friend_group_messages_idx on public.friend_group_messages (group_id, id desc);
create index friend_group_messages_sender_idx on public.friend_group_messages (sender);
alter table public.friend_groups enable row level security; alter table public.friend_group_members enable row level security; alter table public.friend_group_messages enable row level security;
revoke all on public.friend_groups, public.friend_group_members, public.friend_group_messages from anon, authenticated;
grant select on public.friend_group_messages to authenticated;

create function private.in_group(p_id bigint, p_at timestamptz) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.friend_group_members m where m.group_id = p_id and m.user_id = (select auth.uid()) and m.left_at is null and p_at >= m.joined_at) $$;
create policy friend_group_messages_select on public.friend_group_messages for select to authenticated using (private.in_group(group_id, created_at));
alter publication supabase_realtime add table public.friend_group_messages;

create function private.friend_name(p text) returns text language sql immutable set search_path to '' as $$
  select coalesce(nullif(split_part(btrim(coalesce(p, '')), ' ', 1) || coalesce(' ' || nullif(upper(left(split_part(btrim(coalesce(p, '')), ' ', 2), 1)), '') || '.', ''), ''), 'Usuario') $$;
create function private.are_friends(x uuid, y uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.friends f where f.a = least(x, y) and f.b = greatest(x, y) and f.status = 'amigos') $$;
create function private.friends_of(x uuid) returns setof uuid language sql stable security definer set search_path to '' as $$
  select f.b from public.friends f where f.a = x and f.status = 'amigos' union all select f.a from public.friends f where f.b = x and f.status = 'amigos' $$;

-- ---------- Encontrar gente ----------
create function private.find_phone(p_phone text) returns uuid language sql stable security definer set search_path to '' as $$
  select p.id from public.profiles p left join public.friend_codes c on c.user_id = p.id left join auth.users u on u.id = p.id
  where right(regexp_replace(p.phone, '\D', '', 'g'), 10) = right(regexp_replace(p_phone, '\D', '', 'g'), 10)
    and length(regexp_replace(p_phone, '\D', '', 'g')) between 10 and 13 and coalesce(c.by_phone, true)
  order by u.last_sign_in_at desc nulls last limit 1 $$;
create function public.friend_find(p_phone text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := (select auth.uid()); v_to uuid; f public.friends;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) not between 10 and 13 then raise exception 'Escribe el número completo. Ejemplo: 0412 123 4567.'; end if;
  if (select count(*) from private.friend_lookups where user_id = v_uid and at > now() - interval '1 day') >= 10 then raise exception 'Ya buscaste 10 números hoy. Sigue mañana o usa tu código.'; end if;
  insert into private.friend_lookups (user_id) values (v_uid);
  v_to := private.find_phone(p_phone);
  if v_to is null then return null; end if;
  if v_to = v_uid then return jsonb_build_object('me', true); end if;
  select * into f from public.friends where a = least(v_uid, v_to) and b = greatest(v_uid, v_to);
  if f.status = 'bloqueado' then return null; end if;
  return (select jsonb_build_object('name', private.friend_name(p.full_name), 'avatar_url', p.avatar_url, 'driver', exists (select 1 from public.drivers d where d.id = p.id and d.status = 'aprobado'),
    'st', case when f.status = 'amigos' then 'amigos' when f.status = 'pendiente' and f.asked_by <> v_uid then 'in' when f.id is not null then 'out' end) from public.profiles p where p.id = v_to);
end $$;
create function public.friend_prefs(p_phone boolean, p_friends boolean) returns void language sql security definer set search_path to '' as $$
  insert into public.friend_codes (user_id, by_phone, by_friends) select (select auth.uid()), p_phone, p_friends where (select auth.uid()) is not null
  on conflict (user_id) do update set by_phone = excluded.by_phone, by_friends = excluded.by_friends $$;

drop function public.friend_add(uuid, text);
create function public.friend_add(p_user uuid default null, p_code text default null, p_phone text default null) returns text language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := (select auth.uid()); v_to uuid; f public.friends; v_me text;
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if p_phone is not null then
    if not exists (select 1 from private.friend_lookups where user_id = v_uid and at > now() - interval '1 day') then raise exception 'Busca el número otra vez.'; end if;
    v_to := private.find_phone(p_phone);
  elsif p_code is not null then select user_id into v_to from public.friend_codes where code = lower(p_code);
  elsif exists (select 1 from public.trips t where t.status in ('aceptado', 'llego', 'en_viaje', 'completado') and ((t.passenger_id = v_uid and t.driver_id = p_user) or (t.driver_id = v_uid and t.passenger_id = p_user)))
    or exists (select 1 from public.friends x where x.a = least(v_uid, p_user) and x.b = greatest(v_uid, p_user) and x.status = 'pendiente' and x.asked_by = p_user)
    or (coalesce((select by_friends from public.friend_codes where user_id = p_user), true) and exists (select 1 from private.friends_of(v_uid) m where private.are_friends(m, p_user)))
    or exists (select 1 from public.friend_group_members g join public.friend_group_members h on h.group_id = g.group_id where g.user_id = v_uid and h.user_id = p_user and g.left_at is null and h.left_at is null) then v_to := p_user; end if;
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
end $$;

-- ---------- Lo que se puede mandar (amigos y grupos) ----------
create function private.friend_attach(p_uid uuid, p_kind text, p_data jsonb, out body text, out data jsonb) language plpgsql stable security definer set search_path to '' as $$
declare v_id bigint := case when p_data ->> 'id' ~ '^\d{1,15}$' then (p_data ->> 'id')::bigint end; v_la double precision; v_ln double precision;
begin
  if p_kind = 'producto' then
    select '🛍️ ' || left(p.name, 100), jsonb_build_object('id', p.id, 'biz', b.id, 'n', left(p.name, 100), 'p', p.price, 'b', left(b.name, 80), 'img', left(p.photo_url, 400)) into body, data
      from public.products p join public.businesses b on b.id = p.business_id where p.id = v_id and p.available and b.status = 'activo' and private.biz_full(b);
  elsif p_kind = 'tienda' then
    select '🏪 ' || left(b.name, 100), jsonb_build_object('id', b.id, 'n', left(b.name, 80), 'c', b.category, 'img', left(b.logo_url, 400)) into body, data from public.businesses b where b.id = v_id and b.status = 'activo';
  elsif p_kind = 'lugar' then
    v_la := case when jsonb_typeof(p_data -> 'lat') = 'number' then (p_data ->> 'lat')::float8 end; v_ln := case when jsonb_typeof(p_data -> 'lng') = 'number' then (p_data ->> 'lng')::float8 end;
    if v_la between 0 and 13 and v_ln between -74 and -59 and trim(coalesce(p_data ->> 'n', '')) <> '' then
      data := jsonb_build_object('n', left(trim(p_data ->> 'n'), 80), 'lat', v_la, 'lng', v_ln); body := '📍 ' || (data ->> 'n'); end if;
  elsif p_kind = 'viaje' then
    select '🛵 Voy en camino', jsonb_build_object('trip', t.id, 'v', t.vehicle_type, 'd', left(coalesce(t.dest_label, 'Punto en el mapa'), 80)) into body, data
      from public.trips t where t.passenger_id = p_uid and t.service = 'viaje' and t.status in ('aceptado', 'llego', 'en_viaje') order by t.id desc limit 1;
    if data is null then raise exception 'Primero pide tu viaje. Cuando un conductor lo acepte, lo puedes mandar por aquí.'; end if;
  end if;
  if data is null then raise exception 'Eso ya no está disponible.'; end if;
end $$;

drop function public.friend_send(bigint, text, text, text, integer);
create function public.friend_send(p_id bigint, p_body text default '', p_kind text default 'texto', p_media text default null, p_secs integer default null, p_data jsonb default null) returns public.friend_messages
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := (select auth.uid()); f public.friends; m public.friend_messages; v_body text := left(trim(coalesce(p_body, '')), 300); v_me text; v_seen timestamptz; v_data jsonb;
begin
  select * into f from public.friends where id = p_id and status = 'amigos' and v_uid in (a, b);
  if f.id is null then raise exception 'Ya no pueden escribirse por aquí.' using errcode = '42501'; end if;
  if p_kind = 'texto' then p_media := null; p_secs := null;
  elsif p_kind = 'sticker' then
    if coalesce(p_media, '') !~ '^[a-z]{2,16}$' then raise exception 'Ese sticker no existe.'; end if;
    v_body := 'Te mandó un sticker'; p_secs := null;
  elsif p_kind = 'voz' then
    if private.voice_chat(p_media) is distinct from f.id or split_part(p_media, '/', 2) <> v_uid::text or p_secs is null or p_secs not between 1 and 60
      or not exists (select 1 from storage.objects o where o.bucket_id = 'friend-voices' and o.name = p_media) then raise exception 'No se pudo enviar la nota de voz. Grábala otra vez.'; end if;
    if (select count(*) from public.friend_messages where sender = v_uid and kind = 'voz' and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'Mandaste muchas notas de voz seguidas. Espera un rato.'; end if;
    v_body := '🎤 Nota de voz (' || p_secs / 60 || ':' || lpad((p_secs % 60)::text, 2, '0') || ')';
  elsif p_kind in ('producto', 'tienda', 'lugar', 'viaje') then
    select x.body, x.data into v_body, v_data from private.friend_attach(v_uid, p_kind, p_data) x; p_media := null; p_secs := null;
  else raise exception 'Mensaje no válido.'; end if;
  if v_body = '' then raise exception 'Escribe un mensaje.'; end if;
  if (select count(*) from public.friend_messages where friend_id = f.id and sender = v_uid and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Escribiste muchos mensajes seguidos. Espera un rato o pide el viaje por la app.'; end if;
  insert into public.friend_messages (friend_id, sender, body, kind, media, secs, data) values (f.id, v_uid, v_body, p_kind, p_media, p_secs, v_data) returning * into m;
  update public.friends set last_at = now(), a_read = case when a = v_uid then now() else a_read end, b_read = case when b = v_uid then now() else b_read end where id = f.id;
  v_seen := case when f.a = v_uid then f.b_read else f.a_read end;
  if v_seen < now() - interval '20 seconds' then
    select coalesce(split_part(nullif(trim(full_name), ''), ' ', 1), 'Tu amigo') into v_me from public.profiles where id = v_uid;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', case when f.a = v_uid then f.b else f.a end, 'title', '💬 ' || v_me, 'body', left(v_body, 120), 'tag', 'amigo-' || f.id, 'url', './?v=am'));
  end if;
  return m;
end $$;

-- El viaje en vivo: solo cuánto falta. Nunca la ubicación exacta ni la casa de nadie
create function public.friend_trip(p_msg bigint, p_group boolean default false) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t bigint; v_by uuid; t public.trips; d public.drivers; v_left numeric;
begin
  if p_group then select (m.data ->> 'trip')::bigint, m.sender into v_t, v_by from public.friend_group_messages m where m.id = p_msg and m.kind = 'viaje' and private.in_group(m.group_id, m.created_at);
  else select (m.data ->> 'trip')::bigint, m.sender into v_t, v_by from public.friend_messages m where m.id = p_msg and m.kind = 'viaje' and private.in_friend_chat(m.friend_id); end if;
  select * into t from public.trips where id = v_t and passenger_id = v_by;
  if t.id is null then return null; end if;
  if t.status not in ('aceptado', 'llego', 'en_viaje') then return jsonb_build_object('st', case when t.status = 'completado' then 'fin' else 'no' end); end if;
  select * into d from public.drivers where id = t.driver_id;
  if t.status = 'en_viaje' and d.lat is not null and d.location_at > now() - interval '3 minutes' then v_left := private.distance_km(d.lat, d.lng, t.dest_lat, t.dest_lng); end if;
  return jsonb_build_object('st', t.status, 'left', v_left, 'km', t.distance_km);
end $$;

-- ---------- Grupos ----------
create function private.group_put(p_uid uuid, p_group bigint, p_users uuid[]) returns void language plpgsql security definer set search_path to '' as $$
declare u uuid; v_n text; g text;
begin
  select name into g from public.friend_groups where id = p_group;
  foreach u in array (select array(select distinct x from unnest(p_users) x)) loop
    if u is null or not private.are_friends(p_uid, u) then raise exception 'Solo puedes agregar a tus amigos.'; end if;
    select private.friend_name(full_name) into v_n from public.profiles where id = u;
    if exists (select 1 from public.friend_group_members where group_id = p_group and user_id = u and left_at is not null) then raise exception '% salió de este grupo.', v_n; end if;
    if exists (select 1 from public.friend_group_members m join public.friends f on f.a = least(m.user_id, u) and f.b = greatest(m.user_id, u) where m.group_id = p_group and m.left_at is null and f.status = 'bloqueado') then
      raise exception 'No se puede agregar a % a este grupo.', v_n; end if;
    insert into public.friend_group_members (group_id, user_id, read_at) values (p_group, u, now() - interval '1 second') on conflict do nothing;
    if found then perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', u, 'title', '👥 Te agregaron a ' || g, 'body', coalesce((select split_part(nullif(trim(full_name), ''), ' ', 1) from public.profiles where id = p_uid), 'Un amigo') || ' te metió en el grupo. Entra a saludar.', 'tag', 'amigo-0' || p_group, 'url', './?v=am')); end if;
  end loop;
  if (select count(*) from public.friend_group_members where group_id = p_group and left_at is null) > 20 then raise exception 'El grupo es de máximo 20 personas.'; end if;
end $$;
create function public.group_make(p_name text, p_users uuid[]) returns bigint language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := (select auth.uid()); v_id bigint; v_name text := left(trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 30);
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if v_name = '' then raise exception 'Ponle nombre al grupo.'; end if;
  if coalesce(array_length(p_users, 1), 0) not between 2 and 19 then raise exception 'Escoge entre 2 y 19 amigos.'; end if;
  if (select count(*) from public.friend_groups where owner = v_uid and created_at > now() - interval '1 day') >= 3 then raise exception 'Ya creaste 3 grupos hoy. Sigue mañana.'; end if;
  insert into public.friend_groups (name, owner) values (v_name, v_uid) returning id into v_id;
  insert into public.friend_group_members (group_id, user_id) values (v_id, v_uid);
  insert into public.friend_group_messages (group_id, sender, body, kind) values (v_id, v_uid, 'creó el grupo', 'aviso');
  perform private.group_put(v_uid, v_id, p_users);
  return v_id;
end $$;
create function public.group_act(p_id bigint, p_action text, p_users uuid[] default null) returns void language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := (select auth.uid()); g public.friend_groups;
begin
  select * into g from public.friend_groups where id = p_id and exists (select 1 from public.friend_group_members where group_id = p_id and user_id = v_uid and left_at is null) for update;
  if g.id is null then raise exception 'Ya no estás en ese grupo.'; end if;
  if p_action in ('silenciar', 'activar') then update public.friend_group_members set muted = p_action = 'silenciar' where group_id = p_id and user_id = v_uid;
  elsif p_action = 'agregar' then
    if g.owner is distinct from v_uid then raise exception 'Solo quien creó el grupo puede agregar gente.'; end if;
    perform private.group_put(v_uid, p_id, coalesce(p_users, '{}'));
  elsif p_action = 'sacar' then
    if g.owner is distinct from v_uid or v_uid = any(p_users) then raise exception 'Solo quien creó el grupo puede sacar gente.'; end if;
    update public.friend_group_members set left_at = now() where group_id = p_id and user_id = any(p_users) and left_at is null;
  elsif p_action in ('salir', 'reportar') then
    if p_action = 'reportar' then
      insert into public.friend_reports (by_user, against, messages) select v_uid, nullif(g.owner, v_uid), coalesce(jsonb_agg(jsonb_build_object('group', g.name, 'mine', x.sender = v_uid, 'from', x.sender, 'body', x.body, 'at', x.created_at) order by x.id), '[]')
        from (select * from public.friend_group_messages where group_id = p_id order by id desc limit 40) x;
      perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', p.id, 'title', '🚩 Reporte de un grupo', 'body', coalesce((select full_name from public.profiles where id = v_uid), 'Un usuario') || ' reportó el grupo ' || g.name || '.', 'tag', 'amigo-rep', 'url', './?v=a')) from public.profiles p where p.role = 'admin';
    end if;
    insert into public.friend_group_messages (group_id, sender, body, kind) values (p_id, v_uid, 'salió del grupo', 'aviso');
    update public.friend_group_members set left_at = now() where group_id = p_id and user_id = v_uid;
    if g.owner = v_uid then update public.friend_groups set owner = (select user_id from public.friend_group_members where group_id = p_id and left_at is null order by joined_at, user_id limit 1) where id = p_id; end if;
    if not exists (select 1 from public.friend_group_members where group_id = p_id and left_at is null) then delete from public.friend_groups where id = p_id; end if;
  else raise exception 'Acción no válida.'; end if;
end $$;
create function public.group_send(p_id bigint, p_body text default '', p_kind text default 'texto', p_media text default null, p_data jsonb default null) returns public.friend_group_messages
language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := (select auth.uid()); g public.friend_groups; m public.friend_group_messages; v_body text := left(trim(coalesce(p_body, '')), 300); v_data jsonb; v_me text; r record;
begin
  select * into g from public.friend_groups where id = p_id and exists (select 1 from public.friend_group_members where group_id = p_id and user_id = v_uid and left_at is null);
  if g.id is null then raise exception 'Ya no estás en ese grupo.' using errcode = '42501'; end if;
  if p_kind = 'texto' then p_media := null;
  elsif p_kind = 'sticker' then
    if coalesce(p_media, '') !~ '^[a-z]{2,16}$' then raise exception 'Ese sticker no existe.'; end if; v_body := 'Mandó un sticker';
  elsif p_kind in ('producto', 'tienda', 'lugar', 'viaje') then select x.body, x.data into v_body, v_data from private.friend_attach(v_uid, p_kind, p_data) x; p_media := null;
  else raise exception 'Mensaje no válido.'; end if;
  if v_body = '' then raise exception 'Escribe un mensaje.'; end if;
  if (select count(*) from public.friend_group_messages where group_id = p_id and sender = v_uid and created_at > now() - interval '1 hour') >= 60 then raise exception 'Escribiste muchos mensajes seguidos. Espera un rato.'; end if;
  insert into public.friend_group_messages (group_id, sender, body, kind, media, data) values (p_id, v_uid, v_body, p_kind, p_media, v_data) returning * into m;
  update public.friend_groups set last_at = now() where id = p_id;
  update public.friend_group_members set read_at = now() where group_id = p_id and user_id = v_uid;
  select coalesce(split_part(nullif(trim(full_name), ''), ' ', 1), 'Alguien') into v_me from public.profiles where id = v_uid;
  -- Un solo aviso por persona hasta que entre a leer (o cada 30 minutos)
  for r in update public.friend_group_members x set pinged_at = now() where x.group_id = p_id and x.user_id <> v_uid and x.left_at is null and not x.muted and x.read_at < now() - interval '20 seconds'
      and (x.pinged_at is null or x.pinged_at < x.read_at or x.pinged_at < now() - interval '30 minutes') returning x.user_id loop
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', r.user_id, 'title', '👥 ' || g.name, 'body', left(v_me || ': ' || v_body, 120), 'tag', 'amigo-0' || p_id, 'url', './?v=am'));
  end loop;
  return m;
end $$;
create function public.group_read(p_id bigint) returns void language sql security definer set search_path to '' as $$
  update public.friend_group_members set read_at = now() where group_id = p_id and user_id = (select auth.uid()) and left_at is null $$;

-- ---------- Pantalla de chats ----------
create or replace function public.friends_badge() returns integer language sql stable security definer set search_path to '' as $$
  select (select coalesce(sum(case when f.status = 'pendiente' then (f.asked_by <> (select auth.uid()))::int
    else (exists (select 1 from public.friend_messages m where m.friend_id = f.id and m.sender <> (select auth.uid()) and m.created_at > case when f.a = (select auth.uid()) then f.a_read else f.b_read end))::int end), 0)::int
  from public.friends f where (select auth.uid()) in (f.a, f.b) and f.status in ('pendiente', 'amigos'))
  + (select count(*)::int from public.friend_group_members x where x.user_id = (select auth.uid()) and x.left_at is null and not x.muted
      and exists (select 1 from public.friend_group_messages m where m.group_id = x.group_id and m.sender <> x.user_id and m.created_at > x.read_at)) $$;
alter function public.friends_home() rename to friends_home_v1;
alter function public.friends_home_v1() set schema private;
create function public.friends_home() returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := (select auth.uid()); j jsonb := private.friends_home_v1();
begin
  return j || jsonb_build_object(
    'prefs', (select jsonb_build_object('phone', by_phone, 'friends', by_friends) from public.friend_codes where user_id = v_uid),
    'mut', (select coalesce(jsonb_agg(jsonb_build_object('uid', p.id, 'name', private.friend_name(p.full_name), 'avatar_url', p.avatar_url, 'n', x.n) order by x.n desc), '[]') from (
        select o, count(*) n from private.friends_of(v_uid) m cross join lateral private.friends_of(m) o
        where o <> v_uid and not exists (select 1 from public.friends f where f.a = least(v_uid, o) and f.b = greatest(v_uid, o))
          and coalesce((select by_friends from public.friend_codes where user_id = o), true) group by o order by 2 desc, 1 limit 10) x join public.profiles p on p.id = x.o),
    'groups', (select coalesce(jsonb_agg(x.j order by x.last_at desc), '[]') from (
        select g.last_at, jsonb_build_object('id', g.id, 'name', g.name, 'mine', g.owner = v_uid, 'muted', me.muted,
          'members', (select jsonb_agg(jsonb_build_object('uid', p.id, 'name', private.friend_name(p.full_name), 'avatar_url', p.avatar_url) order by m.joined_at, p.id) from public.friend_group_members m join public.profiles p on p.id = m.user_id where m.group_id = g.id and m.left_at is null),
          'last', (select jsonb_build_object('body', m.body, 'at', m.created_at, 'mine', m.sender = v_uid, 'by', m.sender) from public.friend_group_messages m where m.group_id = g.id and m.created_at >= me.joined_at order by m.id desc limit 1),
          'unread', (select count(*) from (select 1 from public.friend_group_messages m where m.group_id = g.id and m.sender <> v_uid and m.created_at > me.read_at limit 99) z)) j
        from public.friend_group_members me join public.friend_groups g on g.id = me.group_id where me.user_id = v_uid and me.left_at is null order by g.last_at desc limit 50) x));
end $$;

create or replace function private.friends_clean() returns void language sql security definer set search_path to '' as $$
  delete from public.friend_messages where created_at < now() - interval '60 days';
  delete from public.friend_group_messages where created_at < now() - interval '60 days';
  delete from public.friend_groups where last_at < now() - interval '90 days';
  delete from private.friend_lookups where at < now() - interval '2 days';
  delete from public.friends where status = 'pendiente' and created_at < now() - interval '60 days';
  delete from public.friend_reports where created_at < now() - interval '180 days' $$;

revoke all on function private.in_group(bigint, timestamptz), private.friend_name(text), private.are_friends(uuid, uuid), private.friends_of(uuid), private.find_phone(text), private.friend_attach(uuid, text, jsonb), private.group_put(uuid, bigint, uuid[]), private.friends_home_v1() from public, anon, authenticated;
grant execute on function private.in_group(bigint, timestamptz) to authenticated;
revoke all on function public.friend_find(text), public.friend_prefs(boolean, boolean), public.friend_add(uuid, text, text), public.friend_send(bigint, text, text, text, integer, jsonb), public.friend_trip(bigint, boolean), public.group_make(text, uuid[]), public.group_act(bigint, text, uuid[]), public.group_send(bigint, text, text, text, jsonb), public.group_read(bigint), public.friends_home(), public.friends_badge() from public, anon;
grant execute on function public.friend_find(text), public.friend_prefs(boolean, boolean), public.friend_add(uuid, text, text), public.friend_send(bigint, text, text, text, integer, jsonb), public.friend_trip(bigint, boolean), public.group_make(text, uuid[]), public.group_act(bigint, text, uuid[]), public.group_send(bigint, text, text, text, jsonb), public.group_read(bigint), public.friends_home(), public.friends_badge() to authenticated;
