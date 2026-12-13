-- Chat entre pasajero y conductor, desde que el conductor acepta hasta que termina el viaje.
create table public.trip_messages (
  id bigint generated always as identity primary key,
  trip_id bigint not null references public.trips (id) on delete cascade,
  sender uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index trip_messages_trip_idx on public.trip_messages (trip_id, id);
create index trip_messages_sender_idx on public.trip_messages (sender);
alter table public.trip_messages enable row level security;
revoke all on public.trip_messages from anon, authenticated;
grant select on public.trip_messages to authenticated;
create policy trip_messages_select on public.trip_messages for select to authenticated using (
  exists (select 1 from public.trips t where t.id = trip_id
          and (select auth.uid()) in (t.passenger_id, t.driver_id)));
alter publication supabase_realtime add table public.trip_messages;

create or replace function public.send_trip_message(p_trip bigint, p_body text)
returns public.trip_messages language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  t public.trips;
  m public.trip_messages;
  v_body text := left(trim(coalesce(p_body, '')), 300);
begin
  select * into t from public.trips where id = p_trip;
  if not found or v_uid is null or v_uid not in (t.passenger_id, coalesce(t.driver_id, '00000000-0000-0000-0000-000000000000'::uuid)) then
    raise exception 'No puedes escribir en este viaje.' using errcode = '42501';
  end if;
  if t.status not in ('aceptado', 'llego', 'en_viaje') then
    raise exception 'El chat se abre cuando un conductor acepta y se cierra al terminar el viaje.';
  end if;
  if v_body = '' then
    raise exception 'Escribe un mensaje.';
  end if;
  if (select count(*) from public.trip_messages where trip_id = p_trip and sender = v_uid) >= 60 then
    raise exception 'Llegaste al límite de mensajes de este viaje. Llama a la otra persona.';
  end if;
  insert into public.trip_messages (trip_id, sender, body) values (p_trip, v_uid, v_body) returning * into m;
  perform private.call_push(jsonb_build_object('event', 'msg', 'trip', p_trip, 'msg', m.id));
  return m;
end;
$$;
revoke all on function public.send_trip_message(bigint, text) from public, anon;
grant execute on function public.send_trip_message(bigint, text) to authenticated;

-- Avisar al conductor cuando el pasajero cancela (el push 'status' se encarga).
-- Si un conductor libera el viaje, el siguiente no ve la conversación anterior.
drop policy trip_messages_select on public.trip_messages;
create policy trip_messages_select on public.trip_messages for select to authenticated using (
  exists (select 1 from public.trips t where t.id = trip_id
          and ((select auth.uid()) = t.passenger_id
               or ((select auth.uid()) = t.driver_id and trip_messages.created_at >= coalesce(t.accepted_at, 'infinity')))));
