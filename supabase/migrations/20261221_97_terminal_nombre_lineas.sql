-- Aplicada como "terminal_nombre_lineas": el Terminal pasa a llamarse "Líneas de transporte" en los avisos.
do $$ declare r record; f text; begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public','private') and p.prokind = 'f' and p.proname like 'term%' and pg_get_functiondef(p.oid) ~ 'Terminal' loop
    f := pg_get_functiondef(r.oid);
    f := replace(f, 'Admin → Terminal', 'Admin → Líneas');
    f := replace(f, 'en el Terminal', 'en Líneas de transporte');
    f := replace(f, 'del Terminal', 'de Líneas de transporte');
    execute f;
  end loop;
end $$;
