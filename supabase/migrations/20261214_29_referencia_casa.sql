-- Referencia de la casa / fachada para la recogida y la entrega (la ve el conductor o repartidor)
alter table public.trips add column if not exists origin_note text check (origin_note is null or length(origin_note) <= 150);
alter table public.trips add column if not exists dest_note text check (dest_note is null or length(dest_note) <= 150);

-- request_trip recibe dos parámetros nuevos (opcionales, así las versiones viejas de la app siguen funcionando)
do $mig$
declare
  v_old regprocedure := 'public.request_trip(text,double precision,double precision,text,double precision,double precision,text,text,text,text,text,text,text,text,numeric,text)'::regprocedure;
  v_def text := pg_get_functiondef(v_old);
  v_new text;
begin
  v_new := replace(v_def, 'p_notes text DEFAULT NULL::text)', 'p_notes text DEFAULT NULL::text, p_origin_note text DEFAULT NULL::text, p_dest_note text DEFAULT NULL::text)');
  v_new := replace(v_new, 'purchase_amount, notes)', 'purchase_amount, notes, origin_note, dest_note)');
  v_new := replace(v_new, 'nullif(left(trim(p_notes), 200), ''''))', 'nullif(left(trim(p_notes), 200), ''''), nullif(left(trim(p_origin_note), 150), ''''), nullif(left(trim(p_dest_note), 150), ''''))');
  if v_new = v_def or position('p_origin_note), 150)' in v_new) = 0 or position('origin_note, dest_note)' in v_new) = 0 then
    raise exception 'request_trip no tiene la forma esperada';
  end if;
  execute 'drop function ' || v_old::text;
  execute v_new;
end $mig$;
revoke all on function public.request_trip(text,double precision,double precision,text,double precision,double precision,text,text,text,text,text,text,text,text,numeric,text,text,text) from public, anon;
grant execute on function public.request_trip(text,double precision,double precision,text,double precision,double precision,text,text,text,text,text,text,text,text,numeric,text,text,text) to authenticated;
notify pgrst, 'reload schema';
