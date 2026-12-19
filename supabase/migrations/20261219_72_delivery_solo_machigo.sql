-- El delivery de la Vitrina siempre lo hace MachiGo: los negocios no pueden ofrecer delivery propio.
create or replace function private.own_delivery_text(p text)
returns boolean language sql immutable set search_path = ''
as $$ select regexp_replace(coalesce(p, ''), '(delivery|env[ií]o)s?\s+(con\s+|de\s+|por\s+)?(la\s+app\s+)?(machigo|villago)', '', 'gi')
  ~* '(deliver|delibery|domicilio|env[ií]os?\s+(gratis|incluido|sin\s+costo)|te\s+lo\s+llev(o|amos)|lo\s+llevamos)' $$;

create or replace function private.guard_own_delivery()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_table_name = 'businesses' then
    new.delivery := true;
  end if;
  if (tg_op = 'INSERT' or new.name is distinct from old.name or new.description is distinct from old.description)
     and (private.own_delivery_text(new.name) or private.own_delivery_text(new.description)) then
    raise exception 'El delivery de la Vitrina siempre lo hacen los conductores de la app. Quita del texto lo de delivery o domicilio propio.';
  end if;
  return new;
end;
$$;

drop trigger if exists businesses_own_delivery on public.businesses;
create trigger businesses_own_delivery before insert or update on public.businesses
  for each row execute function private.guard_own_delivery();
drop trigger if exists products_own_delivery on public.products;
create trigger products_own_delivery before insert or update on public.products
  for each row execute function private.guard_own_delivery();

update public.businesses set delivery = true where delivery = false;
