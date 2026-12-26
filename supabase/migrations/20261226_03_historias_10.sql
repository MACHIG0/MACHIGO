-- Historias: el máximo pasa de 3 a 10 al día por negocio. Para cambiarlo otra vez, basta con story_max().
create function private.story_max() returns int language sql immutable set search_path = '' as $$ select 10 $$;
revoke all on function private.story_max() from public, anon, authenticated;
do $do$
declare a text := pg_get_functiondef('public.story_add(bigint,text,text,text,bigint)'::regprocedure);
        m text := pg_get_functiondef('public.stories_mine(bigint)'::regprocedure);
        a2 text; m2 text;
begin
  a2 := replace(replace(a, 'created_at >= v_day) >= 3 then', 'created_at >= v_day) >= private.story_max() then'),
    '''Ya subiste 3 historias hoy. Mañana puedes subir más.''', '''Ya subiste % historias hoy. Mañana puedes subir más.'', private.story_max()');
  m2 := replace(m, 'greatest(0, 3 - (', 'greatest(0, private.story_max() - (');
  if a2 = a or position('>= 3' in a2) > 0 or position('subiste 3' in a2) > 0 or m2 = m then raise exception 'no se encontró el límite'; end if;
  execute a2; execute m2;
end $do$;
