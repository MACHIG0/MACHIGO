-- MachiGo · Vitrina: el guardián solo frena ediciones directas desde la app (rol authenticated).
-- Las funciones de confianza (mes gratis, calificación) corren como su dueño y sí pueden cambiar plan y rating.
create or replace function private.business_guard()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not private.is_admin() then
    new.owner_id := old.owner_id; new.status := old.status; new.plan := old.plan;
    new.paid_until := old.paid_until; new.trial_used := old.trial_used; new.featured_until := old.featured_until;
    new.is_mall := old.is_mall; new.rating := old.rating; new.rating_count := old.rating_count;
    new.source_note := old.source_note;
  end if;
  if new.mall_id is not null and new.mall_id is distinct from old.mall_id
     and not exists (select 1 from public.businesses where id = new.mall_id and is_mall) then
    raise exception 'Ese centro comercial no existe.';
  end if;
  return new;
end;
$$;
revoke execute on function private.business_guard() from public, anon, authenticated;
