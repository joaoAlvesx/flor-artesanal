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

create function public.validate_legal_version(target_version text)
returns void language plpgsql stable set search_path = '' as $$
declare
  version_date date;
begin
  if target_version is null or target_version !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'INVALID_LEGAL_VERSION: use AAAA-MM-DD';
  end if;
  begin
    version_date := target_version::date;
  exception when datetime_field_overflow or invalid_datetime_format then
    raise exception 'INVALID_LEGAL_VERSION: data inválida';
  end;
  if version_date > current_date then
    raise exception 'FUTURE_LEGAL_VERSION: data posterior à atual';
  end if;
end;
$$;
revoke all on function public.validate_legal_version(text) from public, anon, authenticated;

create or replace function public.accept_legal_documents(target_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  perform public.validate_legal_version(target_version);
  insert into public.consent_records (user_id, document, version, source)
  select auth.uid(), document, target_version, 'post_login'
  from unnest(array['terms', 'privacy']) as document
  on conflict (user_id, document, version) do nothing;
end;
$$;

create or replace function public.handle_new_customer_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  accepted_version text := new.raw_user_meta_data ->> 'terms_version';
begin
  insert into public.customer_profiles (id, auth_user_id, full_name, email)
  values (new.id, new.id, coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name'), new.email)
  on conflict (id) do update set email = excluded.email
    where customer_profiles.anonymized_at is null;
  if tg_op = 'INSERT' and accepted_version is not null then
    perform public.validate_legal_version(accepted_version);
    insert into public.consent_records (user_id, document, version, source)
    select new.id, document, accepted_version, 'signup' from unnest(array['terms', 'privacy']) as document
    on conflict (user_id, document, version) do nothing;
  end if;
  return new;
end;
$$;

create or replace function public.anonymize_expired_delivery_data(as_of timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service role required';
  end if;

  with due as (
    select o.id
    from public.orders as o
    left join lateral (
      select
        count(*) as shipment_count,
        count(s.delivered_at) as delivered_count,
        max(s.delivered_at) as last_delivered_at
      from public.shipments as s
      where s.order_id = o.id
    ) as delivery on true
    where o.address_anonymized_at is null
      and (
        (
          o.status in ('expired', 'cancelled', 'payment_failed', 'refunded')
          and o.updated_at < as_of - interval '90 days'
        )
        or (
          o.status = 'paid'
          and coalesce(
            case when delivery.shipment_count > 0 and delivery.delivered_count = delivery.shipment_count
              then delivery.last_delivered_at end,
            coalesce(o.paid_at, o.created_at) + interval '45 days'
          ) < as_of - interval '90 days'
        )
      )
    for update of o skip locked
  ),
  anonymized_shipments as (
    update public.shipments as s
    set
      destination_address_snapshot = jsonb_build_object(
        'city', s.destination_address_snapshot -> 'city',
        'state', s.destination_address_snapshot -> 'state'
      ),
      -- Remessas antigas guardavam a resposta inteira do Melhor Envio; ficam só as chaves que o worker relê.
      provider_metadata = jsonb_strip_nulls(jsonb_build_object(
        'purchase', case when s.provider_metadata ? 'purchase' then '{}'::jsonb end,
        'generated_at', s.provider_metadata -> 'generated_at'
      )),
      -- O link público da etiqueta mostra o endereço completo.
      label_url = null
    from due
    where s.order_id = due.id
    returning s.id
  )
  update public.orders as o
  set
    shipping_address_snapshot = jsonb_build_object(
      'city', o.shipping_address_snapshot -> 'city',
      'state', o.shipping_address_snapshot -> 'state'
    ),
    customer_snapshot = o.customer_snapshot - 'phone',
    address_anonymized_at = now()
  from due
  where o.id = due.id;
  get diagnostics affected = row_count;
  return affected;
end;
$$;
