-- PC-14: minimização e retenção de dados pessoais, conforme a Política de Privacidade.

-- 1. Produtor só lê a remessa (destinatário, telefone e endereço) de pedido pago.
-- A RLS de orders não deixa o produtor ver o pedido; por isso a checagem roda como definer.
create or replace function public.order_is_paid(target_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.orders where id = target_order_id and status = 'paid');
$$;

revoke all on function public.order_is_paid(uuid) from public, anon;
grant execute on function public.order_is_paid(uuid) to authenticated, service_role;

drop policy if exists "Producers and admins can read shipments" on public.shipments;
create policy "Producers and admins can read shipments"
  on public.shipments for select
  to authenticated
  using (
    public.has_role('super_admin'::public.app_role)
    or (public.can_manage_producer(producer_id) and public.order_is_paid(order_id))
  );

-- 2. Endereço e telefone da entrega: 90 dias; depois fica só cidade/UF.
alter table public.orders
  add column if not exists address_anonymized_at timestamptz;

create index if not exists orders_address_retention_idx
  on public.orders (status, updated_at)
  where address_anonymized_at is null;

-- Início dos 90 dias:
-- * pedido pago: a última entrega (shipments.delivered_at, gravado pelo rastreio do fulfillment-worker)
--   quando todas as remessas têm entrega; senão paid_at + 30 dias, prazo máximo de entrega assumido;
-- * expired, cancelled, payment_failed e refunded: updated_at, que é a última mudança de status.
-- draft e awaiting_payment ainda estão em andamento e não entram.
-- as_of existe para o teste simular a passagem do tempo (o trigger de updated_at impede retroagir a data).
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
            coalesce(o.paid_at, o.created_at) + interval '30 days'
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

-- 3. Notificações de pagamento: 90 dias.
create or replace function public.delete_old_webhook_events()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'service role required';
  end if;

  delete from public.webhook_events
  where received_at < now() - interval '90 days';
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.anonymize_expired_delivery_data(timestamptz) from public, anon, authenticated;
revoke all on function public.delete_old_webhook_events() from public, anon, authenticated;
grant execute on function public.anonymize_expired_delivery_data(timestamptz) to service_role;
grant execute on function public.delete_old_webhook_events() to service_role;

-- 4. Agendamento diário. Cotações de frete usam delete_expired_shipping_quotes() (fase 4),
-- que apaga 1 dia após a validade: dentro dos 90 dias prometidos.
create extension if not exists pg_cron with schema pg_catalog;

do $$
declare
  job record;
begin
  for job in
    select * from (values
      ('anonymize-delivery-data', '17 3 * * *', 'select public.anonymize_expired_delivery_data();'),
      ('delete-expired-shipping-quotes', '27 3 * * *', 'select public.delete_expired_shipping_quotes();'),
      ('delete-old-webhook-events', '37 3 * * *', 'select public.delete_old_webhook_events();')
    ) as jobs(name, schedule, command)
  loop
    perform cron.unschedule(jobid) from cron.job where jobname = job.name;
    perform cron.schedule(
      job.name,
      job.schedule,
      $job$select set_config('request.jwt.claim.role', 'service_role', true); $job$ || job.command
    );
  end loop;
exception
  when undefined_table or insufficient_privilege then
    raise notice 'pg_cron unavailable; data retention must be scheduled externally';
end
$$;
