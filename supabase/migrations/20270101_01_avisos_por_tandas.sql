-- Los avisos diarios salían a todos en el mismo segundo y ponían lenta la app: ahora 20 personas cada 2 minutos.
-- Y admin_testimonials fallaba: "id" era ambiguo.
do $d$
declare d text; n text;
begin
  foreach n in array array['private.nudge_reto()', 'private.nudge_ruleta()'] loop
    d := pg_get_functiondef(n::regprocedure);
    if d not like '%v_n >= 20%' then
      d := replace(d, '    v_n := v_n + 1;', '    v_n := v_n + 1;' || chr(10) || '    exit when v_n >= 20; -- por tandas: a todos a la vez ponía lenta la app');
      execute d;
    end if;
  end loop;
  d := pg_get_functiondef('public.admin_testimonials()'::regprocedure);
  execute replace(d, 'from profiles where id = auth.uid() and role', 'from profiles pr where pr.id = auth.uid() and pr.role');
end $d$;
select cron.schedule('avisos-diarios', '*/2 16,22 * * *', 'select private.daily_nudges()');
