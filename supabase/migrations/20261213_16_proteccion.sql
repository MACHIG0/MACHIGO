-- Protección contra caídas e interferencias
-- 1) health(): chequeo público y liviano que usa la vigilancia automática (GitHub Actions).
--    Esa vigilancia también mantiene el proyecto activo para que Supabase no lo pause.
-- 2) log_visit: tope diario para que nadie llene la tabla de visitas con datos falsos.
-- 3) admin_backup(): copia de seguridad descargable, solo para el admin.

create or replace function public.health()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select jsonb_build_object('ok', true, 'at', now()) $$;
revoke all on function public.health() from public;
grant execute on function public.health() to anon, authenticated;

create or replace function public.log_visit(p_visitor uuid, p_source text default null, p_standalone boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare d date := (now() at time zone 'America/Caracas')::date;
begin
  if p_visitor is null then return; end if;
  -- Tope: 20.000 visitantes distintos por día (Machiques no llega a tanto; frena el abuso)
  if not exists (select 1 from public.app_visits where day = d and visitor = p_visitor)
     and (select count(*) from public.app_visits where day = d) >= 20000 then
    return;
  end if;
  insert into public.app_visits (day, visitor, source, standalone, logged)
  values (d, p_visitor, left(nullif(btrim(p_source), ''), 40), coalesce(p_standalone, false), auth.uid() is not null)
  on conflict (day, visitor) do update set
    hits = least(public.app_visits.hits + 1, 1000),
    last_at = now(),
    standalone = public.app_visits.standalone or excluded.standalone,
    logged = public.app_visits.logged or excluded.logged,
    source = coalesce(public.app_visits.source, excluded.source);
end;
$$;
revoke all on function public.log_visit(uuid, text, boolean) from public;
grant execute on function public.log_visit(uuid, text, boolean) to anon, authenticated;

-- Copia de seguridad: todas las tablas de la app en un solo archivo.
-- No incluye claves de notificaciones (push_config, push_subscriptions) ni contraseñas.
create or replace function public.admin_backup()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t text;
  v jsonb;
  r jsonb := jsonb_build_object('app', 'MachiGo', 'version', 1, 'created_at', now());
begin
  if not private.is_admin() then raise exception 'Solo el admin puede descargar la copia de seguridad'; end if;
  foreach t in array array['app_settings','fares','places','honk_sounds','coupons','coupon_redemptions','profiles','drivers',
    'commission_payments','trips','trip_honks','businesses','products','orders','order_items','business_payments','business_views','app_visits'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into v;
    r := r || jsonb_build_object(t, v);
  end loop;
  -- Cuentas (solo correo y fechas, nunca contraseñas) y lista de archivos guardados
  r := r || jsonb_build_object('auth_users', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email,
      'phone', u.phone, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at)), '[]'::jsonb) from auth.users u));
  r := r || jsonb_build_object('storage_files', (select coalesce(jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'name', o.name,
      'size', o.metadata->>'size', 'created_at', o.created_at)), '[]'::jsonb) from storage.objects o));
  return r;
end;
$$;
revoke all on function public.admin_backup() from public, anon;
grant execute on function public.admin_backup() to authenticated;
