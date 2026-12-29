-- La barquilla no se puede enviar por delivery: solo para retirar o comer en el local.
do $do$
declare
  d text := pg_get_functiondef('public.place_order(bigint, jsonb, text, text, double precision, double precision, text, text, text, text, text, text)'::regprocedure);
  a text := E'    if pr.opts is not null then\n';
begin
  if position('en barquilla' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'place_order cambió: revisar la migración'; end if;
  execute replace(d, a, a || E'      if p_fulfillment = ''delivery'' and it -> ''sel'' ->> ''b'' = ''cone'' then raise exception ''El helado en barquilla no se puede enviar por delivery. Cámbialo a vaso o retíralo en la tienda.''; end if;\n');
end $do$;
