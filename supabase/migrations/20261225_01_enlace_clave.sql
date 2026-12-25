-- Enlace para cambiar la contraseña: búsqueda de cuentas (solo admin) y registro de enlaces generados.
create table public.password_links (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users (id) on delete set null,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index password_links_user_idx on public.password_links (user_id);
create index password_links_admin_idx on public.password_links (admin_id);
alter table public.password_links enable row level security;
revoke all on public.password_links from anon, authenticated;
grant select on public.password_links to authenticated;
grant select, insert on public.password_links to service_role;
create policy password_links_admin on public.password_links for select to authenticated using ((select private.is_admin()));

create function public.admin_find_accounts(p_q text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_q text := lower(trim(coalesce(p_q, ''))); v_t text; v_d text;
begin
  if not private.is_admin() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  v_t := split_part(v_q, '@', 1);   -- solo lo de antes de la @: encuentra correos parecidos
  v_d := case when v_q ~ '^[0-9 +().-]+$' then regexp_replace(regexp_replace(v_q, '\D', '', 'g'), '^(58|0)', '') else '' end;
  if length(v_t) < 3 then raise exception 'Escribe al menos 3 letras o números.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r)) from (
    select u.id, u.email, p.full_name, p.phone, p.role, u.created_at, d.status::text as driver
    from auth.users u join public.profiles p on p.id = u.id left join public.drivers d on d.id = u.id
    where u.deleted_at is null and u.email is not null and p.role <> 'admin'
      and (strpos(lower(u.email), v_t) > 0 or strpos(lower(coalesce(p.full_name, '')), v_q) > 0
        or (length(v_d) >= 4 and strpos(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), v_d) > 0))
    order by (lower(u.email) = v_q) desc, u.created_at desc limit 10) r), '[]'::jsonb);
end $$;
revoke all on function public.admin_find_accounts(text) from public, anon;
grant execute on function public.admin_find_accounts(text) to authenticated;
