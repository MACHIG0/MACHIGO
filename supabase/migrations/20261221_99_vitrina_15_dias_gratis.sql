-- Aplicada como "vitrina_15_dias_gratis": negocios nuevos con 15 días gratis del plan completo.
update public.app_settings set biz_trial_days = 15 where id = 1;
do $$ declare f text; begin
  f := pg_get_functiondef('public.biz_start_trial()'::regprocedure);
  f := replace(f, 'Ya usaste tu mes gratis.', 'Ya usaste tus días gratis.');
  execute f;
end $$;
