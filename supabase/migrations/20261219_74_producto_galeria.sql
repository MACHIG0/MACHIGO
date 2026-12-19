-- Ficha de producto: hasta 5 fotos extra y 2 videos cortos (máx. 7 s, se controla en la app).
create or replace function private.media_ok(m jsonb)
returns boolean language sql immutable set search_path = ''
as $$
  select jsonb_typeof(m) = 'array'
     and (select count(*) from jsonb_array_elements(m) e where e->>'t' = 'img') <= 5
     and (select count(*) from jsonb_array_elements(m) e where e->>'t' = 'vid') <= 2
     and not exists (select 1 from jsonb_array_elements(m) e
                     where coalesce(e->>'t', '') not in ('img', 'vid') or coalesce(e->>'u', '') !~ '^https://')
$$;
alter table public.products add column if not exists media jsonb not null default '[]'::jsonb;
alter table public.products drop constraint if exists products_media_ok;
alter table public.products add constraint products_media_ok check (private.media_ok(media));

update storage.buckets set file_size_limit = 20971520,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']
 where id = 'business-media';
