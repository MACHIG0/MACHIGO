-- Zelle como método de pago (viajes, envíos y pedidos de la Vitrina). Aplica a MachiGo y VillaGo.
-- Conductores y negocios guardan su Zelle (correo o teléfono + titular) para que el cliente les pague.
alter table public.drivers
  add column if not exists zelle_id text check (zelle_id ~ '^([^@[:space:]<>]{1,64}@[^@[:space:]<>]+\.[^@[:space:]<>]{2,}|\+?[0-9]{10,13})$' and length(zelle_id) <= 80),
  add column if not exists zelle_name text check (length(zelle_name) between 2 and 80 and zelle_name !~ '[<>]');
grant insert (zelle_id, zelle_name) on public.drivers to authenticated;
grant update (zelle_id, zelle_name) on public.drivers to authenticated;

alter table public.businesses
  add column if not exists zelle_id text check (zelle_id ~ '^([^@[:space:]<>]{1,64}@[^@[:space:]<>]+\.[^@[:space:]<>]{2,}|\+?[0-9]{10,13})$' and length(zelle_id) <= 80),
  add column if not exists zelle_name text check (length(zelle_name) between 2 and 80 and zelle_name !~ '[<>]');
grant update (zelle_id, zelle_name) on public.businesses to authenticated;

alter table public.trips drop constraint trips_payment_method_check,
  add constraint trips_payment_method_check check (payment_method in ('efectivo_usd', 'efectivo_bs', 'pago_movil', 'zelle'));
alter table public.orders drop constraint orders_pay_method_check,
  add constraint orders_pay_method_check check (pay_method in ('efectivo_usd', 'efectivo_bs', 'pago_movil', 'zelle'));
alter table public.orders drop constraint orders_delivery_pay_check,
  add constraint orders_delivery_pay_check check (delivery_pay in ('efectivo_usd', 'efectivo_bs', 'pago_movil', 'zelle'));

-- Ayudantes no tocan el Zelle de un negocio (igual que el Pago Móvil); pedido pagado por Zelle = ya pagado al negocio
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('private.business_guard'::regproc);
  n := replace(d, 'new.pm_bank := null; new.pm_phone := null; new.pm_id := null;',
                  'new.pm_bank := null; new.pm_phone := null; new.pm_id := null; new.zelle_id := null; new.zelle_name := null;');
  n := replace(n, 'new.pm_bank := old.pm_bank; new.pm_phone := old.pm_phone; new.pm_id := old.pm_id;',
                  'new.pm_bank := old.pm_bank; new.pm_phone := old.pm_phone; new.pm_id := old.pm_id; new.zelle_id := old.zelle_id; new.zelle_name := old.zelle_name;');
  if n = d or position('old.zelle_id' in n) = 0 then raise exception 'business_guard no se pudo actualizar'; end if;
  execute n;
  d := pg_get_functiondef('private.dispatch_order'::regproc);
  n := replace(replace(d, 'o.pay_method = ''pago_movil''', 'o.pay_method in (''pago_movil'', ''zelle'')'),
               'o.pay_method <> ''pago_movil''', 'o.pay_method not in (''pago_movil'', ''zelle'')');
  if position('''zelle''' in n) = 0 then raise exception 'dispatch_order no se pudo actualizar'; end if;
  execute n;
end $$;
