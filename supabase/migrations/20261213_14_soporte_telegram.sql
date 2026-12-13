-- MachiGo · Atención al cliente por Telegram y negocios que faltaban en el mapa.
alter table public.app_settings
  add column mg_telegram text check (mg_telegram is null or mg_telegram ~ '^[A-Za-z][A-Za-z0-9_]{4,31}$');
grant update (mg_telegram) on public.app_settings to authenticated;

-- Brivarca: dirección pública (brivarca.com, preguntas frecuentes): Av. Artes con Calle Lara, Casco Central.
-- Horario publicado: todos los días de 8:00 a. m. a 9:30 p. m. Coordenada de la esquina según OpenStreetMap.
insert into public.businesses (name, category, status, address, description, lat, lng, hours, source_note)
values ('Supermercado Brivarca', 'supermercado', 'activo', 'Av. Artes con Calle Lara, Casco Central',
  'Supermercado y víveres.', 10.0587, -72.5501, '{"d":[0,1,2,3,4,5,6],"o":"08:00","c":"21:30"}',
  'Información pública en su página web; puede estar desactualizada. ¿Es tu negocio? Reclámalo.');
insert into public.places (name, kind, lat, lng) values ('Supermercado Brivarca', 'Supermercado', 10.0587, -72.5501);
