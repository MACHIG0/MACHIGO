-- La limpieza de notas de voz llama a la función de VillaGo, no a la de MachiGo
create or replace function private.voices_clean() returns void language plpgsql security definer set search_path to '' as $function$
begin
  if exists (select 1 from public.voices_old()) then
    perform net.http_post(url := 'https://kposovkcvszltfhnwkrh.supabase.co/functions/v1/voces-limpieza',
      body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 8000);
  end if;
end $function$;
revoke all on function private.voices_clean() from public, anon, authenticated;
