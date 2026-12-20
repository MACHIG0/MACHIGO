-- Si nadie toma un viaje/envío en 3 minutos: aviso push al equipo (admin y ayudantes) y al pasajero. Una sola vez por viaje.
alter table public.trips add column if not exists stuck_at timestamptz;
update public.trips set stuck_at = now() where status = 'buscando' and created_at <= now() - interval '3 minutes';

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
  for t in select id from public.trips
           where status = 'buscando' and requested_driver is null and stuck_at is null
             and created_at <= now() - interval '3 minutes'
             and created_at > now() - interval '30 minutes' loop
    update public.trips set stuck_at = now() where id = t.id;
    perform private.call_push(jsonb_build_object('event', 'stuck', 'trip', t.id));
  end loop;
end; $$;
revoke all on function private.trip_horn_check() from public, anon, authenticated;
