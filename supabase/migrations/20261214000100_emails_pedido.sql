-- E-mails de pedido (Resend): pagamento confirmado, remessa enviada, remessa entregue.
-- Gatilhos enfileiram em order_emails; a Edge Function order-emails envia, chamada a cada minuto
-- pelo pg_cron só quando há fila. Vale tanto para a marcação manual quanto para as datas do rastreio.
--
-- Configuração (usa o mesmo segredo da renovação do Melhor Envio, com outra finalidade na assinatura):
--   Edge Functions: RESEND_API_KEY e MELHOR_ENVIO_CRON_SECRET (já existentes).
--   Vault: melhor_envio_cron_secret (já existente) e a URL:
--     select vault.create_secret('https://<ref>.supabase.co/functions/v1/order-emails', 'order_emails_url');
-- Sem a URL a fila só acumula; ao configurá-la, os pendentes saem (até 5 tentativas cada).

create type public.order_email_kind as enum ('order_paid', 'shipment_shipped', 'shipment_delivered');

create table public.order_emails (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  shipment_id uuid references public.shipments(id) on delete cascade,
  kind public.order_email_kind not null,
  -- skipped: "enviado" que chegou depois da entrega já registrada
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts int not null default 0,
  last_error text,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique nulls not distinct (order_id, shipment_id, kind)
);
create index order_emails_queue on public.order_emails (created_at) where status in ('pending', 'sending');
-- Só a service role (Edge Function) lê e escreve; sem políticas para usuários.
alter table public.order_emails enable row level security;
revoke all on public.order_emails from anon, authenticated;

create function public.enqueue_order_paid_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    insert into public.order_emails(order_id, kind) values (new.id, 'order_paid') on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger enqueue_order_paid_email after update of status on public.orders
  for each row execute function public.enqueue_order_paid_email();

-- O rastreio do Melhor Envio grava só as datas; elas passam a avançar o status (que libera a avaliação
-- e o alerta de devolução no estorno). keep_shipment_progress continua impedindo o retrocesso.
create function public.sync_shipment_status_from_dates() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status not in ('cancelled', 'delivered') and new.delivered_at is not null then
    new.status := 'delivered';
  elsif new.status not in ('cancelled', 'delivered', 'shipped') and new.shipped_at is not null then
    new.status := 'shipped';
  end if;
  return new;
end;
$$;
create trigger sync_shipment_status_from_dates before update of shipped_at, delivered_at on public.shipments
  for each row execute function public.sync_shipment_status_from_dates();

-- Remessas que o rastreio já deu como enviadas/entregues. Só o status muda: não dispara e-mail antigo.
update public.shipments
set status = case when delivered_at is not null then 'delivered'::public.shipment_status else 'shipped'::public.shipment_status end
where status not in ('cancelled', 'delivered')
  and (delivered_at is not null or (shipped_at is not null and status <> 'shipped'));

-- Pelas datas, que valem para a marcação manual e para o rastreio. Enviado e entregue juntos (ou enviado
-- depois da entrega): só o de entregue.
create function public.enqueue_shipment_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  next_kind public.order_email_kind;
begin
  if new.status = 'cancelled' then return new; end if;
  if new.delivered_at is not null and old.delivered_at is null then
    next_kind := 'shipment_delivered';
  elsif new.shipped_at is not null and old.shipped_at is null and new.delivered_at is null then
    next_kind := 'shipment_shipped';
  else
    return new;
  end if;
  if exists (select 1 from public.orders where id = new.order_id and status = 'paid') then
    insert into public.order_emails(order_id, shipment_id, kind) values (new.order_id, new.id, next_kind)
    on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger enqueue_shipment_email after update of shipped_at, delivered_at on public.shipments
  for each row execute function public.enqueue_shipment_email();

-- Pronto para envio: pendente fora da espera (15 min × falhas), ou reserva que travou há 10 min
-- (o worker caiu no meio; a Idempotency-Key no Resend impede o e-mail duplicado).
create function public.order_email_ready(e public.order_emails) returns boolean
language sql stable set search_path = '' as $$
  select (e.status = 'pending' and e.attempts < 5
      and (e.claimed_at is null or e.claimed_at < now() - interval '15 minutes' * e.attempts))
    or (e.status = 'sending' and e.claimed_at < now() - interval '10 minutes')
$$;

-- attempts conta falhas de envio; a reserva só conta quando travou (resultado desconhecido).
create function public.claim_order_emails(batch_size int default 20)
returns setof public.order_emails
language plpgsql security definer set search_path = '' as $$
begin
  update public.order_emails set status = 'failed', last_error = 'STUCK_SENDING'
  where status = 'sending' and claimed_at < now() - interval '10 minutes' and attempts >= 4;
  return query
  update public.order_emails e set status = 'sending', claimed_at = now(),
    attempts = e.attempts + case when e.status = 'sending' then 1 else 0 end
  where e.id in (
    select q.id from public.order_emails q
    where public.order_email_ready(q)
    order by q.created_at
    limit batch_size
    for update skip locked
  )
  returning e.*;
end;
$$;
revoke all on function public.order_email_ready(public.order_emails) from public, anon, authenticated;
revoke all on function public.claim_order_emails(int) from public, anon, authenticated;
grant execute on function public.claim_order_emails(int) to service_role;

create function public.request_order_emails()
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  target_url text;
  cron_secret text;
  request_timestamp text := floor(extract(epoch from now()))::bigint::text;
begin
  if not exists (select 1 from public.order_emails q where q.status in ('pending', 'sending') and public.order_email_ready(q)) then
    return null;
  end if;
  select decrypted_secret into target_url from vault.decrypted_secrets where name = 'order_emails_url';
  select decrypted_secret into cron_secret from vault.decrypted_secrets where name = 'melhor_envio_cron_secret';
  if target_url is null or cron_secret is null then
    raise notice 'order_emails_url/melhor_envio_cron_secret ausentes no Vault; e-mails de pedido parados na fila';
    return null;
  end if;
  return net.http_post(
    url := target_url,
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-timestamp', request_timestamp,
      'x-cron-signature', encode(extensions.hmac(request_timestamp || ':order-emails', cron_secret, 'sha256'), 'hex')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;
revoke all on function public.request_order_emails() from public, anon, authenticated;
grant execute on function public.request_order_emails() to service_role;

do $$
begin
  if to_regclass('cron.job') is null then
    raise notice 'pg_cron unavailable; schedule order emails externally';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'send-order-emails';
  perform cron.schedule('send-order-emails', '* * * * *', $job$select public.request_order_emails();$job$);
exception when insufficient_privilege then
  raise notice 'pg_cron unavailable; schedule order emails externally';
end;
$$;
