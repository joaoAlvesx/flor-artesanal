alter table public.webhook_events add column claimed_at timestamptz;
update public.webhook_events set claimed_at = received_at;
alter table public.webhook_events
  alter column claimed_at set default now(),
  alter column claimed_at set not null;

create or replace function public.reverse_paid_order_fulfillment(target_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_reservation record;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service role required';
  end if;

  update public.fulfillment_jobs
  set status = 'cancelled'
  where order_id = target_order_id
    and status in ('pending', 'failed');

  -- Com etiqueta comprada (ou sendo comprada agora) ou produto enviado, o estoque depende de devolução física: só o admin decide.
  if exists (
    select 1 from public.shipments
    where order_id = target_order_id
      and status in ('label_created', 'shipped', 'delivered')
  ) or exists (
    select 1 from public.fulfillment_jobs
    where order_id = target_order_id
      and status = 'processing'
  ) then
    insert into public.order_events (order_id, event_type, payload)
    values (target_order_id, 'refund_after_label', jsonb_build_object('requires_admin_attention', true));
    return;
  end if;

  update public.shipments
  set status = 'cancelled'
  where order_id = target_order_id and status in ('pending', 'quoted', 'label_pending');

  for current_reservation in
    select reservation.id, reservation.product_id, reservation.quantity
    from public.inventory_reservations as reservation
    where reservation.order_id = target_order_id
      and reservation.status = 'converted'
    order by reservation.product_id
    for update
  loop
    update public.products
    set stock_quantity = stock_quantity + current_reservation.quantity
    where id = current_reservation.product_id;

    update public.inventory_reservations
    set status = 'released', released_at = now(), release_reason = 'order_refunded'
    where id = current_reservation.id;
  end loop;
end;
$$;
