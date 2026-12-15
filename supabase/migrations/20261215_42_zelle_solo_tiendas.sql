-- Zelle solo para pagarle a las tiendas de la Vitrina (no a conductores, ni viajes, ni delivery).
alter table public.trips drop constraint trips_payment_method_check,
  add constraint trips_payment_method_check check (payment_method in ('efectivo_usd', 'efectivo_bs', 'pago_movil'));
alter table public.orders drop constraint orders_delivery_pay_check,
  add constraint orders_delivery_pay_check check (delivery_pay in ('efectivo_usd', 'efectivo_bs', 'pago_movil'));
alter table public.drivers drop column if exists zelle_id, drop column if exists zelle_name;
