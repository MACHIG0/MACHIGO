-- El admin puede quitar de su pantalla un pedido atrasado sin cancelarlo ni avisar a nadie
alter table public.orders add column late_off boolean not null default false;
create function public.order_late_hide(p_order bigint) returns void language plpgsql security definer set search_path to '' as $$
begin
  if not private.is_staff() then raise exception 'Solo el administrador puede hacer esto.'; end if;
  update public.orders set late_off = true where id = p_order;
end $$;
revoke all on function public.order_late_hide(bigint) from public, anon;
grant execute on function public.order_late_hide(bigint) to authenticated;
do $$
declare d text := pg_get_functiondef('public.admin_panel()'::regprocedure); a text := 'where status in (''nuevo'', ''aceptado'') and items_count > 0';
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'ancla'; end if;
  execute replace(d, a, a || ' and not late_off');
end $$;
