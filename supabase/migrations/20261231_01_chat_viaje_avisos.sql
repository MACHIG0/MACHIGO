-- El servidor de avisos necesita leer el mensaje para notificar al otro
grant select (id, trip_id, sender, body) on public.trip_messages to service_role;
