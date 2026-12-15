-- Registro sin verificación por correo.
-- 1) Contador para el freno anti-abuso de la función "registro" (solo la clave de servicio lo usa).
create or replace function public.signup_recent_count()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::int from auth.users where created_at > now() - interval '1 minute';
$$;
revoke all on function public.signup_recent_count() from public, anon, authenticated;
grant execute on function public.signup_recent_count() to service_role;

-- 2) Confirmar a quienes se registraron y nunca pudieron confirmar el correo.
update auth.users set email_confirmed_at = now()
where email_confirmed_at is null and email is not null and deleted_at is null;
