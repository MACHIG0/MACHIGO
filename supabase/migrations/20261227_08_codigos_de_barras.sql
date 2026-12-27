-- Código de barras de los productos y catálogo compartido entre tiendas:
-- el producto que una tienda escribe una vez, las demás lo encuentran al escanearlo.
alter table public.products add column if not exists barcode text check (barcode ~ '^[0-9]{8,14}$');
grant insert (barcode), update (barcode) on public.products to authenticated;

create table if not exists public.barcodes (
  code text primary key check (code ~ '^[0-9]{8,14}$'),
  name text not null check (length(trim(name)) between 2 and 80),
  section text check (length(section) <= 40),
  description text check (length(description) <= 300),
  business_id bigint references public.businesses(id) on delete set null,
  created_at timestamptz not null default now());
create index if not exists barcodes_business_id_idx on public.barcodes (business_id);
alter table public.barcodes enable row level security;
revoke all on public.barcodes from anon, authenticated;

create or replace function public.barcode_get(p_code text) returns jsonb language sql stable security definer set search_path to '' as $function$
  select jsonb_build_object('name', c.name, 'section', c.section, 'description', c.description) from public.barcodes c
  where c.code = p_code and (private.is_staff() or exists (select 1 from public.businesses b where b.owner_id = (select auth.uid()))) $function$;

-- Guarda los que no estaban en ningún lado. El primero que lo escribe queda; no se puede pisar el de otra tienda.
create or replace function public.barcode_learn(p_business bigint, p_items jsonb) returns int language plpgsql security definer set search_path to '' as $function$
declare v_n int;
begin
  if not (private.owns_business(p_business) or private.is_staff()) then raise exception 'Ese negocio no es tuyo.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 300 then raise exception 'Lista no válida.'; end if;
  insert into public.barcodes (code, name, section, description, business_id)
  select distinct on (x.code) x.code, trim(x.name), nullif(left(trim(x.section), 40), ''), nullif(left(trim(x.description), 300), ''), p_business
    from jsonb_to_recordset(p_items) as x(code text, name text, section text, description text)
   where x.code ~ '^[0-9]{8,14}$' and x.code !~ '^2[0-9]{12}$' and length(trim(x.name)) between 2 and 80
  on conflict (code) do nothing;
  get diagnostics v_n = row_count; return v_n;
end $function$;
revoke all on function public.barcode_get(text), public.barcode_learn(bigint, jsonb) from public, anon;
grant execute on function public.barcode_get(text), public.barcode_learn(bigint, jsonb) to authenticated;
