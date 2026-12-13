-- MachiGo · Notificaciones push (llegan aunque la app esté cerrada o el teléfono bloqueado)
-- Pedido nuevo -> avisa a los conductores conectados. Cambio de estado -> avisa al pasajero.
create extension if not exists pg_net with schema extensions;

-- Configuración privada: solo la lee la función del servidor (service role). Nadie más tiene permiso.
create table public.push_config (
  id integer primary key default 1 check (id = 1),
  hook_secret text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  vapid_public text,
  vapid_private text
);
insert into public.push_config (id) values (1);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

-- La clave pública sí la necesita la app
alter table public.app_settings add column vapid_public text;

-- Suscripciones de cada teléfono
create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) < 1000),
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

-- Guardar / quitar la suscripción de este teléfono (si otra cuenta usó el teléfono antes, pasa a la actual)
create or replace function public.save_push(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Debes iniciar sesión.'; end if;
  if (select count(*) from public.push_subscriptions where user_id = v_uid) >= 10 then
    delete from public.push_subscriptions where id = (select min(id) from public.push_subscriptions where user_id = v_uid);
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (v_uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = v_uid, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end;
$$;
create or replace function public.remove_push(p_endpoint text)
returns void language sql security definer set search_path = ''
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = (select auth.uid());
$$;
revoke execute on function public.save_push(text, text, text), public.remove_push(text) from public, anon;
grant execute on function public.save_push(text, text, text), public.remove_push(text) to authenticated;

-- Llama a la función "push" del servidor sin hacer esperar al pedido
create or replace function private.call_push(p_body jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://aqgoeqenrujpwfbmycex.supabase.co/functions/v1/push',
    body := p_body,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-hook-secret', (select hook_secret from public.push_config where id = 1)),
    timeout_milliseconds := 8000);
exception when others then
  -- Una notificación fallida nunca debe impedir un viaje
  raise warning 'push: %', sqlerrm;
end;
$$;
revoke execute on function private.call_push(jsonb) from public, anon, authenticated;

create or replace function private.trip_push()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or (new.status = 'buscando' and old.status is distinct from 'buscando') then
    perform private.call_push(jsonb_build_object('event', 'new_trip', 'trip', new.id));
  elsif new.status is distinct from old.status and new.status in ('aceptado', 'llego', 'en_viaje', 'cancelado') then
    perform private.call_push(jsonb_build_object('event', 'status', 'trip', new.id));
  end if;
  return null;
end;
$$;
revoke execute on function private.trip_push() from public, anon, authenticated;
create trigger trips_push
  after insert or update of status on public.trips
  for each row execute function private.trip_push();

-- Pide a la función que cree sus claves (se guardan solo dentro de Supabase)
create or replace function private.push_init()
returns void language sql security definer set search_path = ''
as $$ select private.call_push('{"action":"init"}'::jsonb); $$;
revoke execute on function private.push_init() from public, anon, authenticated;

-- Permisos mínimos para la función del servidor (service role)
grant select, update (vapid_public, vapid_private) on public.push_config to service_role;
grant select, delete on public.push_subscriptions to service_role;
grant select on public.trips, public.drivers to service_role;
grant update (vapid_public) on public.app_settings to service_role;

-- Después de desplegar la función "push": crear las claves y publicar la clave pública para la app
-- select private.push_init();
-- update public.app_settings set vapid_public = (select vapid_public from public.push_config where id = 1) where id = 1;
