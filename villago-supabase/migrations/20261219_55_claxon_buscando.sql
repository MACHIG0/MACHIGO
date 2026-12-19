-- Claxon: mientras un viaje/envío siga «buscando», cada minuto se vuelve a avisar a los conductores
-- (push con «📯 ...sigue esperando»). Para cuando alguien acepta, el pasajero cancela o pasan 30 min.
alter table public.trips add column if not exists horn_at timestamptz;

create or replace function private.trip_horn_check()
returns void language plpgsql security definer set search_path to '' as $$
declare t record;
begin
  for t in select id from public.trips
           where status = 'buscando'
             and created_at <= now() - interval '50 seconds'
             and created_at > now() - interval '30 minutes'
             and (horn_at is null or horn_at <= now() - interval '50 seconds') loop
    update public.trips set horn_at = now() where id = t.id;
    perform private.call_push(jsonb_build_object('event', 'new_trip', 'trip', t.id, 'again', true));
  end loop;
end; $$;
revoke all on function private.trip_horn_check() from public, anon, authenticated;

select cron.unschedule('claxon-viajes') where exists (select 1 from cron.job where jobname = 'claxon-viajes');
select cron.schedule('claxon-viajes', '* * * * *', 'select private.trip_horn_check()');
