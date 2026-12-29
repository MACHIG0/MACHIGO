-- Chat de amigos: stickers de MachiGo y notas de voz de hasta 1 minuto. Los audios NO se guardan aquí:
-- solo pasan. Apenas llegan al otro teléfono se borran, y lo que nadie recibió se borra a las 48 horas.
alter table public.friend_messages add column if not exists kind text not null default 'texto' check (kind in ('texto', 'sticker', 'voz'));
alter table public.friend_messages add column if not exists media text check (char_length(media) <= 120);
alter table public.friend_messages add column if not exists secs smallint check (secs between 1 and 60);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('friend-voices', 'friend-voices', false, 716800, array['audio/mp4', 'audio/webm', 'audio/ogg', 'audio/aac', 'audio/x-m4a'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Carpeta: <id de la amistad>/<quien envía>/<archivo>. Solo los dos del chat pueden bajarlo o borrarlo.
create or replace function private.voice_chat(p_name text) returns bigint language sql immutable set search_path to '' as $function$
  select case when p_name ~ '^\d{1,15}/[0-9a-f-]{36}/[0-9a-z]{6,24}\.(m4a|webm|ogg)$' then split_part(p_name, '/', 1)::bigint end $function$;
revoke all on function private.voice_chat(text) from public, anon;
grant execute on function private.voice_chat(text) to authenticated;
-- Tope de seguridad: 10 en camino por persona y 300 en total (unos 60 MB en el peor caso)
create or replace function private.voice_room() returns boolean language sql stable security definer set search_path to '' as $function$
  select count(*) < 300 and count(*) filter (where split_part(name, '/', 2) = (select auth.uid())::text) < 10 from storage.objects where bucket_id = 'friend-voices' $function$;
revoke all on function private.voice_room() from public, anon;
grant execute on function private.voice_room() to authenticated;
drop policy if exists friend_voices_insert on storage.objects;
create policy friend_voices_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'friend-voices' and split_part(name, '/', 2) = (select auth.uid())::text and private.in_friend_chat(private.voice_chat(name)) and (select private.voice_room()));
drop policy if exists friend_voices_select on storage.objects;
create policy friend_voices_select on storage.objects for select to authenticated
  using (bucket_id = 'friend-voices' and private.in_friend_chat(private.voice_chat(name)));
drop policy if exists friend_voices_delete on storage.objects;
create policy friend_voices_delete on storage.objects for delete to authenticated
  using (bucket_id = 'friend-voices' and private.in_friend_chat(private.voice_chat(name)));

drop function if exists public.friend_send(bigint, text);
create or replace function public.friend_send(p_id bigint, p_body text, p_kind text default 'texto', p_media text default null, p_secs int default null) returns public.friend_messages language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := (select auth.uid()); f public.friends; m public.friend_messages; v_body text := left(trim(coalesce(p_body, '')), 300); v_me text; v_seen timestamptz;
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
  else raise exception 'Mensaje no válido.'; end if;
  if v_body = '' then raise exception 'Escribe un mensaje.'; end if;
  if (select count(*) from public.friend_messages where friend_id = f.id and sender = v_uid and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Escribiste muchos mensajes seguidos. Espera un rato o pide el viaje por la app.'; end if;
  insert into public.friend_messages (friend_id, sender, body, kind, media, secs) values (f.id, v_uid, v_body, p_kind, p_media, p_secs) returning * into m;
  update public.friends set last_at = now(), a_read = case when a = v_uid then now() else a_read end, b_read = case when b = v_uid then now() else b_read end where id = f.id;
  v_seen := case when f.a = v_uid then f.b_read else f.a_read end;
  if v_seen < now() - interval '20 seconds' then -- si lo está leyendo ahora mismo, no hace falta avisar
    select coalesce(split_part(nullif(trim(full_name), ''), ' ', 1), 'Tu amigo') into v_me from public.profiles where id = v_uid;
    perform private.call_push(jsonb_build_object('event', 'drv_activity', 'user', case when f.a = v_uid then f.b else f.a end, 'title', '💬 ' || v_me, 'body', left(v_body, 120), 'tag', 'amigo-' || f.id, 'url', './?v=am'));
  end if;
  return m;
end $function$;
revoke all on function public.friend_send(bigint, text, text, text, int) from public, anon;
grant execute on function public.friend_send(bigint, text, text, text, int) to authenticated;

-- El borrado de archivos lo hace la función historias-limpieza; esto solo le dice cuáles vencieron
create or replace function public.voices_old() returns setof text language sql stable security definer set search_path to '' as $function$
  select o.name from storage.objects o where o.bucket_id = 'friend-voices' and o.created_at < now() - interval '48 hours'
  order by o.created_at limit 200 $function$;
revoke all on function public.voices_old() from public, anon, authenticated;
grant execute on function public.voices_old() to service_role;
create or replace function private.voices_clean() returns void language plpgsql security definer set search_path to '' as $function$
begin
  if exists (select 1 from public.voices_old()) then
    perform net.http_post(url := 'https://aqgoeqenrujpwfbmycex.supabase.co/functions/v1/historias-limpieza',
      body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 8000);
  end if;
end $function$;
revoke all on function private.voices_clean() from public, anon, authenticated;
select cron.schedule('voces-limpieza', '11 */6 * * *', 'select private.voices_clean()');
