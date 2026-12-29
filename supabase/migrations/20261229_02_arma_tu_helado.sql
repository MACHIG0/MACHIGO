-- «Arma tu helado»: un producto con opciones (envase, sabores, siropes y extras).
-- El menú vive en products.opts; el servidor valida lo escogido y calcula el precio.

-- ¿Precio válido? (número entre 0 y 1000)
create or replace function private.mix_num(v jsonb, lo numeric) returns boolean
language sql immutable set search_path to '' as $$
  select case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric between lo and 1000 else false end $$;

create or replace function private.mix_ok(o jsonb) returns boolean
language plpgsql immutable set search_path to '' as $$
declare x jsonb; k text; v jsonb;
begin
  if o is null then return true; end if;
  if jsonb_typeof(o) <> 'object' or length(o::text) > 12000 or o ->> 'k' is distinct from 'helado' then return false; end if;
  if jsonb_typeof(o -> 'b') is distinct from 'array' or jsonb_typeof(o -> 'p') is distinct from 'array' or jsonb_array_length(o -> 'p') <> 3
    or jsonb_typeof(o -> 'f') is distinct from 'array' or jsonb_typeof(o -> 's') is distinct from 'object' or jsonb_typeof(o -> 't') is distinct from 'object' then return false; end if;
  if jsonb_array_length(o -> 'b') not between 1 and 3 or not o -> 'b' <@ '["cone","cup","tub"]'::jsonb then return false; end if;
  for x in select * from jsonb_array_elements(o -> 'p') loop
    if jsonb_typeof(x) <> 'null' and not private.mix_num(x, 0.01) then return false; end if;
  end loop;
  if o -> 'b' ? 'tub' then
    if not coalesce(private.mix_num(o -> 'tub', 0.01), false) then return false; end if;
  end if;
  if o -> 'b' ?| array['cone', 'cup'] and o -> 'p' = '[null,null,null]'::jsonb then return false; end if;
  if jsonb_array_length(o -> 'f') not between 1 and 60 then return false; end if;
  for x in select * from jsonb_array_elements(o -> 'f') loop
    if jsonb_typeof(x) <> 'object' or coalesce(x ->> 'i', '') !~ '^\d{1,3}$' or jsonb_typeof(x -> 'i') <> 'number'
      or length(trim(coalesce(x ->> 'n', ''))) not between 2 and 24 or coalesce(x ->> 'h', '') !~ '^#[0-9A-Fa-f]{6}$'
      or coalesce(x ->> 'c', '#000000') !~ '^#[0-9A-Fa-f]{6}$' or coalesce(x ->> 'v', '#000000') !~ '^#[0-9A-Fa-f]{6}$'
      or coalesce(x ->> 'g', '') !~ '^[a-z]{3,10}$' or coalesce(x ->> 't', '') !~ '^[123]$' or jsonb_typeof(x -> 'on') is distinct from 'boolean' then return false; end if;
  end loop;
  if (select count(*) <> count(distinct e ->> 'i') from jsonb_array_elements(o -> 'f') e) then return false; end if;
  for k, v in select * from jsonb_each(o -> 's') loop
    if k not in ('choc', 'fres', 'areq', 'parc') or not private.mix_num(v, 0) then return false; end if;
  end loop;
  for k, v in select * from jsonb_each(o -> 't') loop
    if k not in ('lluv', 'chis', 'mani', 'whip', 'cher', 'cook', 'waf', 'straw') or not private.mix_num(v, 0) then return false; end if;
  end loop;
  return true;
end $$;

alter table public.products add column if not exists opts jsonb;
alter table public.products drop constraint if exists products_opts_ok;
alter table public.products add constraint products_opts_ok check (private.mix_ok(opts));
alter table public.order_items add column if not exists opts jsonb;
grant insert (opts), update (opts) on public.products to authenticated;

-- El precio que se ve en la Vitrina es siempre el más barato del menú («Desde…»)
create or replace function private.product_mix() returns trigger
language plpgsql set search_path to '' as $$
begin
  if new.opts is not null and private.mix_ok(new.opts) then
    new.price := round((select min(x) from (
      select (e #>> '{}')::numeric x from jsonb_array_elements(new.opts -> 'p') e where jsonb_typeof(e) = 'number' and new.opts -> 'b' ?| array['cone', 'cup']
      union all select (new.opts ->> 'tub')::numeric where new.opts -> 'b' ? 'tub') q), 2);
    new.old_price := null;
  end if;
  return new;
end $$;
drop trigger if exists products_mix on public.products;
create trigger products_mix before insert or update of opts, price, old_price on public.products for each row execute function private.product_mix();

-- Valida lo que escogió el cliente y devuelve nombre, precio y detalle
create or replace function private.mix_item(o jsonb, s jsonb) returns jsonb
language plpgsql stable set search_path to '' as $$
declare
  sl jsonb := '{"choc":["chocolate","#4B2412"],"fres":["fresa","#D3183C"],"areq":["arequipe","#C47A26"],"parc":["parchita","#F5A800"]}';
  tl jsonb := '{"lluv":"Lluvia de colores","chis":"Chispas de chocolate","mani":"Maní","whip":"Crema batida","cher":"Cereza","cook":"Galleta","waf":"Barquillita","straw":"Fresa entera"}';
  b text := s ->> 'b'; n int; x jsonb; f jsonb; k text; pr numeric; v_f jsonb := '[]'; v_t jsonb := '[]'; v_s jsonb; base text; nm text; who text; seen text[] := '{}';
begin
  if jsonb_typeof(s) is distinct from 'object' then raise exception 'Actualiza la app para armar tu helado.'; end if;
  if b is null or not o -> 'b' ? b or coalesce(s ->> 'n', '') !~ '^[123]$' then raise exception 'Ese envase ya no está disponible. Arma tu helado otra vez.'; end if;
  n := (s ->> 'n')::int;
  pr := case when b = 'tub' then (o ->> 'tub')::numeric else (o -> 'p' ->> (n - 1))::numeric end;
  if pr is null then raise exception 'Ese tamaño ya no está disponible. Arma tu helado otra vez.'; end if;
  if jsonb_typeof(s -> 'f') is distinct from 'array' or jsonb_array_length(s -> 'f') <> n then raise exception 'Escoge todos los sabores de tu helado.'; end if;
  for x in select * from jsonb_array_elements(s -> 'f') loop
    select e into f from jsonb_array_elements(o -> 'f') e where e -> 'i' = x;
    if f is null then raise exception 'Un sabor ya no está disponible. Arma tu helado otra vez.'; end if;
    if not (f ->> 'on')::boolean then raise exception 'Se acabó el sabor «%». Escoge otro.', f ->> 'n'; end if;
    v_f := v_f || jsonb_build_array(jsonb_build_array(f ->> 'n', f ->> 'h'));
  end loop;
  k := coalesce(s ->> 's', '');
  if k <> '' then
    if not o -> 's' ? k then raise exception 'Ese sirope ya no está disponible.'; end if;
    pr := pr + (o -> 's' ->> k)::numeric; v_s := sl -> k;
  end if;
  if jsonb_typeof(coalesce(s -> 't', '[]')) <> 'array' or jsonb_array_length(coalesce(s -> 't', '[]')) > 8 then raise exception 'Los extras no son válidos.'; end if;
  for k in select * from jsonb_array_elements_text(coalesce(s -> 't', '[]')) loop
    if k is null or k = any(seen) or not o -> 't' ? k then raise exception 'Un extra ya no está disponible. Arma tu helado otra vez.'; end if;
    seen := seen || k; pr := pr + (o -> 't' ->> k)::numeric; v_t := v_t || jsonb_build_array(tl ->> k);
  end loop;
  who := left(trim(regexp_replace(coalesce(s ->> 'who', ''), '[[:cntrl:]]', '', 'g')), 24);
  base := case b when 'cone' then 'Barquilla de ' when 'cup' then 'Vaso de ' else 'Tina de ' end || n || case when b = 'tub' then ' sabor' || case when n > 1 then 'es' else '' end else ' bola' || case when n > 1 then 's' else '' end end;
  nm := base || ': ' || (select string_agg(e ->> 0, ', ') from jsonb_array_elements(v_f) e)
    || coalesce(' · Sirope de ' || (v_s ->> 0), '') || coalesce(' · ' || (select string_agg(e, ', ') from jsonb_array_elements_text(v_t) e), '')
    || case when who <> '' then ' · Para ' || who else '' end;
  return jsonb_build_object('name', nm, 'price', round(pr, 2), 'opts', jsonb_strip_nulls(jsonb_build_object('t', base, 'f', v_f, 's', v_s, 'x', v_t, 'who', nullif(who, ''),
    'sel', jsonb_build_object('b', b, 'n', n, 'f', s -> 'f', 's', coalesce(s ->> 's', ''), 't', coalesce(s -> 't', '[]'), 'who', who))));
end $$;
revoke all on function private.mix_item(jsonb, jsonb), private.product_mix() from public;

grant execute on function private.mix_ok(jsonb), private.mix_num(jsonb, numeric) to authenticated;

-- place_order: igual que antes; solo cambia cómo se agrega un producto con opciones
do $do$
declare
  d text := pg_get_functiondef('public.place_order(bigint, jsonb, text, text, double precision, double precision, text, text, text, text, text, text)'::regprocedure);
  a text := $a$    insert into public.order_items (order_id, product_id, name, price, qty) values (v_order, pr.id, pr.name, pr.price, v_qty);
$a$;
  n text := $n$    v_mix := null;
    if pr.opts is not null then
      v_mix := private.mix_item(pr.opts, it -> 'sel'); pr.name := v_mix ->> 'name'; pr.price := (v_mix ->> 'price')::numeric;
    end if;
    insert into public.order_items (order_id, product_id, name, price, qty, opts) values (v_order, pr.id, pr.name, pr.price, v_qty, v_mix -> 'opts');
$n$;
begin
  if position('mix_item' in d) > 0 then return; end if;
  if position(a in d) = 0 or position(E'  v_qty int;\n' in d) = 0 then raise exception 'place_order cambió: revisar la migración'; end if;
  execute replace(replace(d, a, n), E'  v_qty int;\n', E'  v_qty int;\n  v_mix jsonb;\n');
end $do$;
