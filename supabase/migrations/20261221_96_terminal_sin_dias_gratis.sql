-- Aplicada como "terminal_sin_dias_gratis": se quitan los 15 días gratis de las líneas.
do $$ declare f text; begin
  f := pg_get_functiondef('public.term_admin_op(bigint,text,text)'::regprocedure);
  f := replace(f, $r$update public.term_lines set trial_until = now() + interval '15 days', paid_until = now() + interval '15 days' where id = o.line_id and paid_until is null;$r$,
                  $r$update public.term_lines set paid_until = now() where id = o.line_id and paid_until is null;$r$);
  if f !~ 'set paid_until = now\(\) where' then raise exception 'patch term_admin_op falló'; end if;
  execute f;
end $$;
update public.term_lines set trial_until = null, trial_warned = true where trial_until is not null;
