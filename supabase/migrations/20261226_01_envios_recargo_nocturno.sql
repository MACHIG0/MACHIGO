-- Los envíos en moto también llevan el recargo nocturno (antes estaban excluidos).
-- Las tarifas (base, km y mínimo) se cambian en Admin → Tarifas; aquí solo cambia la regla.
do $$
declare v_def text := pg_get_functiondef('private.calc_trip(text,double precision,double precision,double precision,double precision,text,uuid,text,bigint)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, 'private.is_night(s) and not v_flat', 'private.is_night(s)');
  if v_new = v_def then raise exception 'calc_trip no tiene la regla esperada'; end if;
  execute v_new;
end $$;
