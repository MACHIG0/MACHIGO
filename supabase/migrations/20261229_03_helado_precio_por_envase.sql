-- «Arma tu helado»: cada envase con sus propios precios y nombre, y extras propios de la tienda.
do $$ begin if exists (select 1 from public.products where opts is not null and jsonb_typeof(opts -> 'p') = 'array') then raise exception 'Hay menús con el formato anterior: convertirlos antes'; end if; end $$;

create or replace function private.mix_ok(o jsonb) returns boolean
language plpgsql immutable set search_path to '' as $$
declare x jsonb; k text; v jsonb;
begin
  if o is null then return true; end if;
  if jsonb_typeof(o) <> 'object' or length(o::text) > 12000 or o ->> 'k' is distinct from 'helado' then return false; end if;
  if jsonb_typeof(o -> 'b') is distinct from 'array' or jsonb_typeof(o -> 'p') is distinct from 'object'
    or jsonb_typeof(coalesce(o -> 'bn', '{}')) <> 'object' or jsonb_typeof(coalesce(o -> 'tn', '{}')) <> 'object'
    or jsonb_typeof(o -> 'f') is distinct from 'array' or jsonb_typeof(o -> 's') is distinct from 'object' or jsonb_typeof(o -> 't') is distinct from 'object' then return false; end if;
  if jsonb_array_length(o -> 'b') not between 1 and 3 or not o -> 'b' <@ '["cone","cup","tub"]'::jsonb then return false; end if;
  -- Cada envase tiene sus tres precios (1, 2 y 3); null = ese tamaño no se vende
  for k in select * from jsonb_array_elements_text(o -> 'b') loop
    v := o -> 'p' -> k;
    if jsonb_typeof(v) is distinct from 'array' then return false; end if;
    if jsonb_array_length(v) <> 3 or v = '[null,null,null]'::jsonb then return false; end if;
    for x in select * from jsonb_array_elements(v) loop
      if jsonb_typeof(x) <> 'null' and not private.mix_num(x, 0.01) then return false; end if;
    end loop;
  end loop;
  for k, v in select * from jsonb_each(coalesce(o -> 'bn', '{}')) loop
    if k not in ('cone', 'cup', 'tub') or jsonb_typeof(v) <> 'string' or length(trim(v #>> '{}')) not between 2 and 16 then return false; end if;
  end loop;
  -- Extras propios de la tienda: x1, x2… con su nombre en tn
  for k, v in select * from jsonb_each(coalesce(o -> 'tn', '{}')) loop
    if k !~ '^x\d{1,2}$' or jsonb_typeof(v) <> 'string' or length(trim(v #>> '{}')) not between 2 and 24 then return false; end if;
  end loop;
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
    if (k not in ('lluv', 'chis', 'mani', 'whip', 'cher', 'cook', 'waf', 'straw') and not coalesce(o -> 'tn', '{}') ? k) or not private.mix_num(v, 0) then return false; end if;
  end loop;
  return true;
end $$;

create or replace function private.product_mix() returns trigger
language plpgsql set search_path to '' as $$
begin
  if new.opts is not null and private.mix_ok(new.opts) then
    new.price := round((select min((e #>> '{}')::numeric) from jsonb_array_elements_text(new.opts -> 'b') k, jsonb_array_elements(new.opts -> 'p' -> k) e where jsonb_typeof(e) = 'number'), 2);
    new.old_price := null;
  end if;
  return new;
end $$;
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
  pr := (o -> 'p' -> b ->> (n - 1))::numeric;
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
    seen := seen || k; pr := pr + (o -> 't' ->> k)::numeric; v_t := v_t || jsonb_build_array(coalesce(tl ->> k, o -> 'tn' ->> k));
  end loop;
  who := left(trim(regexp_replace(coalesce(s ->> 'who', ''), '[[:cntrl:]]', '', 'g')), 24);
  base := coalesce(trim(o -> 'bn' ->> b), case b when 'cone' then 'Barquilla' when 'cup' then 'Vaso' else 'Tina' end) || ' de ' || n || case when b = 'tub' then ' sabor' || case when n > 1 then 'es' else '' end else ' bola' || case when n > 1 then 's' else '' end end;
  nm := base || ': ' || (select string_agg(e ->> 0, ', ') from jsonb_array_elements(v_f) e)
    || coalesce(' · Sirope de ' || (v_s ->> 0), '') || coalesce(' · ' || (select string_agg(e, ', ') from jsonb_array_elements_text(v_t) e), '')
    || case when who <> '' then ' · Para ' || who else '' end;
  return jsonb_build_object('name', nm, 'price', round(pr, 2), 'opts', jsonb_strip_nulls(jsonb_build_object('t', base, 'f', v_f, 's', v_s, 'x', v_t, 'who', nullif(who, ''),
    'sel', jsonb_build_object('b', b, 'n', n, 'f', s -> 'f', 's', coalesce(s ->> 's', ''), 't', coalesce(s -> 't', '[]'), 'who', who))));
end $$;
