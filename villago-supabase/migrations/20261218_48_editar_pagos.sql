-- El admin puede corregir o borrar un pago de comisión registrado por error
create or replace function public.admin_edit_payment(p_payment bigint, p_amount numeric, p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo el administrador puede hacer esto.';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000 then
    raise exception 'Monto no válido.';
  end if;
  if p_status not in ('reportado', 'confirmado', 'rechazado') then
    raise exception 'Estado no válido.';
  end if;
  update public.commission_payments
     set amount = round(p_amount, 2), status = p_status,
         reviewed_at = case when p_status = 'reportado' then null else coalesce(reviewed_at, now()) end
   where id = p_payment;
  if not found then
    raise exception 'Ese pago no existe.';
  end if;
end;
$$;

create or replace function public.admin_delete_payment(p_payment bigint)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo el administrador puede hacer esto.';
  end if;
  delete from public.commission_payments where id = p_payment;
  if not found then
    raise exception 'Ese pago no existe.';
  end if;
end;
$$;

revoke execute on function public.admin_edit_payment(bigint, numeric, text), public.admin_delete_payment(bigint) from public, anon;
grant execute on function public.admin_edit_payment(bigint, numeric, text), public.admin_delete_payment(bigint) to authenticated;
