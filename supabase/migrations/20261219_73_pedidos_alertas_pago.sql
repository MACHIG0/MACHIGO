-- Pedidos: aviso al admin, recordatorio a los 15 min y pago al negocio con captura en la app.
create extension if not exists pg_cron;

alter table public.orders
  add column if not exists pay_status text check (pay_status in ('reportado', 'confirmado', 'rechazado')),
  add column if not exists pay_ref text,
  add column if not exists pay_holder text,
  add column if not exists pay_proof text,
  add column if not exists pay_note text,
  add column if not exists pay_at timestamptz,
  add column if not exists late_for text;

-- Capturas de pago (privadas: solo el cliente, el negocio y el admin)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('order-proofs', 'order-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function private.order_proof_access(p_name text, p_write boolean)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.orders o
    where (storage.foldername(p_name))[1] ~ '^[0-9]+$'
      and o.id = ((storage.foldername(p_name))[1])::bigint
      and (o.customer_id = (select auth.uid())
           or (not p_write and (private.owns_business(o.business_id) or private.is_admin()))))
$$;

drop policy if exists order_proofs_insert on storage.objects;
create policy order_proofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'order-proofs' and (select private.order_proof_access(name, true)));
drop policy if exists order_proofs_select on storage.objects;
create policy order_proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'order-proofs' and (select private.order_proof_access(name, false)));

-- El cliente avisa que ya pagó (con la captura)
create or replace function public.order_report_payment(p_order bigint, p_proof text, p_ref text default null, p_holder text default null)
returns public.orders language plpgsql security definer set search_path = ''
as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.customer_id is distinct from (select auth.uid()) then raise exception 'Este pedido no es tuyo.'; end if;
  if o.pay_method not in ('pago_movil', 'zelle') then raise exception 'Este pedido se paga en efectivo.'; end if;
  if o.status not in ('nuevo', 'aceptado', 'listo', 'en_camino') then raise exception 'Este pedido ya no está activo.'; end if;
  if o.pay_status in ('reportado', 'confirmado') then raise exception 'Ya avisaste que pagaste. El negocio lo está revisando.'; end if;
  if coalesce(p_proof, '') !~ ('^' || o.id || '/[^/]+$')
     or not exists (select 1 from storage.objects where bucket_id = 'order-proofs' and name = p_proof) then
    raise exception 'Sube la captura del pago.';
  end if;
  if o.pay_method = 'zelle' and length(trim(coalesce(p_holder, ''))) < 3 then
    raise exception 'Escribe el nombre de la persona que pagó por Zelle.';
  end if;
  update public.orders set pay_status = 'reportado', pay_proof = p_proof, pay_at = now(), pay_note = null,
    pay_ref = left(nullif(trim(p_ref), ''), 40), pay_holder = left(nullif(trim(p_holder), ''), 80)
   where id = o.id returning * into o;
  perform private.call_push(jsonb_build_object('event', 'order_paid', 'order', o.id));
  return o;
end;
$$;

-- El negocio confirma si le llegó el pago
create or replace function public.biz_payment_review(p_order bigint, p_ok boolean, p_note text default null)
returns public.orders language plpgsql security definer set search_path = ''
as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or not (private.owns_business(o.business_id) or private.is_admin()) then raise exception 'Este pedido no es de tu negocio.'; end if;
  if o.pay_status is distinct from 'reportado' then raise exception 'No hay un pago por revisar en este pedido.'; end if;
  update public.orders set pay_status = case when p_ok then 'confirmado' else 'rechazado' end,
    pay_note = case when p_ok then null else coalesce(left(nullif(trim(p_note), ''), 120), 'No encontramos el pago. Revisa la captura y la referencia.') end
   where id = o.id returning * into o;
  perform private.call_push(jsonb_build_object('event', 'order_pay', 'order', o.id));
  return o;
end;
$$;

revoke execute on function public.order_report_payment(bigint, text, text, text), public.biz_payment_review(bigint, boolean, text) from public, anon;
grant execute on function public.order_report_payment(bigint, text, text, text), public.biz_payment_review(bigint, boolean, text) to authenticated;

-- Pedidos que llevan 15 min sin aceptar o sin estar listos: aviso al negocio y al admin (una vez por estado)
create or replace function private.order_late_check()
returns void language plpgsql security definer set search_path = ''
as $$
declare r record;
begin
  for r in
    update public.orders set late_for = status
     where status in ('nuevo', 'aceptado') and late_for is distinct from status
       and items_count > 0 and updated_at < now() - interval '15 minutes' and created_at > now() - interval '1 day'
    returning id
  loop
    perform private.call_push(jsonb_build_object('event', 'order_late', 'order', r.id));
  end loop;
end;
$$;

select cron.unschedule(jobid) from cron.job where jobname = 'pedidos-atrasados';
select cron.schedule('pedidos-atrasados', '* * * * *', 'select private.order_late_check()');
