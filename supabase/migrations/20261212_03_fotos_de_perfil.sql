-- MachiGo: fotos de perfil

-- Dirección de la foto en el perfil. Solo se aceptan fotos guardadas en el
-- almacenamiento de este proyecto (evita enlaces a imágenes de otros sitios).
alter table public.profiles
  add column avatar_url text
  check (avatar_url is null or (
    length(avatar_url) < 300
    and avatar_url like 'https://aqgoeqenrujpwfbmycex.supabase.co/storage/v1/object/public/avatars/%'));

grant update (avatar_url) on public.profiles to authenticated;

-- Carpeta "avatars": fotos públicas (se ven con su enlace), máximo 1 MB, solo imágenes
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp']);

-- Cada usuario solo maneja los archivos de su propia carpeta: avatars/<su id>/...
create policy avatars_select_own on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_update_own on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
