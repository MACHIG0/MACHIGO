-- Ruidos del pasajero: mientras espera su moto (conductor en camino o ya llegó) el pasajero
-- toca un sonido chistoso y le suena a él y al conductor. Los del conductor siguen igual.
alter table public.honk_sounds add column if not exists for_pax boolean not null default false;
alter table public.trip_honks add column if not exists by_pax boolean not null default false;

-- El límite del conductor (15 por viaje, 1 cada 3 s) cuenta solo sus propios sonidos
do $$
declare d text := pg_get_functiondef('public.send_honk(bigint,bigint)'::regprocedure);
begin
  d := replace(d, 'from public.trip_honks where trip_id = p_trip;', 'from public.trip_honks where trip_id = p_trip and not by_pax;');
  d := replace(d, 'where id = p_sound and active)', 'where id = p_sound and active and not for_pax)');
  if position('and not by_pax' in d) = 0 or position('and not for_pax' in d) = 0 then raise exception 'send_honk no se pudo ajustar'; end if;
  execute d;
end $$;

create or replace function public.send_honk_pax(p_trip bigint, p_sound bigint)
returns integer language plpgsql security definer set search_path to '' as $$
declare
  v_trip public.trips;
  v_last timestamptz;
  v_n int;
begin
  select * into v_trip from public.trips where id = p_trip for update;
  if v_trip.id is null or v_trip.passenger_id is distinct from (select auth.uid()) then
    raise exception 'Este viaje no es tuyo.';
  end if;
  if v_trip.driver_id is null or v_trip.status not in ('aceptado', 'llego') then
    raise exception 'Los ruidos se pueden enviar mientras tu conductor viene en camino.';
  end if;
  if not exists (select 1 from public.honk_sounds where id = p_sound and active and for_pax) then
    raise exception 'Ese sonido no está disponible.';
  end if;
  select max(created_at), count(*) into v_last, v_n from public.trip_honks where trip_id = p_trip and by_pax;
  if v_n >= 10 then raise exception 'Ya enviaste el máximo de ruidos para este viaje.'; end if;
  if v_last > now() - interval '30 seconds' then raise exception 'Espera un poquito: puedes enviar un ruido cada 30 segundos.'; end if;
  insert into public.trip_honks (trip_id, sound_id, by_pax) values (p_trip, p_sound, true);
  return 9 - v_n;
end;
$$;
revoke all on function public.send_honk_pax(bigint, bigint) from public, anon;
grant execute on function public.send_honk_pax(bigint, bigint) to authenticated;

-- El admin elige en Admin → Sonidos si el sonido es del conductor o del pasajero
grant insert (for_pax), update (for_pax) on public.honk_sounds to authenticated;
