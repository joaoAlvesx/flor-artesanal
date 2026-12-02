-- A identidade pode ser desvinculada sem trocar a chave histórica dos pedidos.
alter table public.customer_profiles
  add column auth_user_id uuid unique references auth.users(id) on delete cascade,
  add column anonymized_at timestamptz;
update public.customer_profiles set auth_user_id = id;
alter table public.customer_profiles
  drop constraint customer_profiles_id_fkey,
  add constraint customer_identity_state check (
    (anonymized_at is null and auth_user_id is not null and auth_user_id = id)
    or (anonymized_at is not null and auth_user_id is null and full_name is not distinct from 'Cliente removido'
        and email is null and phone is null and tax_id is null)
  );

create or replace function public.handle_new_customer_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  accepted_version text := new.raw_user_meta_data ->> 'terms_version';
begin
  insert into public.customer_profiles (id, auth_user_id, full_name, email)
  values (new.id, new.id, coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name'), new.email)
  on conflict (id) do update set email = excluded.email
    where customer_profiles.anonymized_at is null;
  if tg_op = 'INSERT' and accepted_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    insert into public.consent_records (user_id, document, version, source)
    select new.id, document, accepted_version, 'signup' from unnest(array['terms', 'privacy']) as document
    on conflict (user_id, document, version) do nothing;
  end if;
  return new;
end;
$$;

alter table public.consent_records drop constraint consent_records_user_id_fkey,
  alter column user_id drop not null,
  add foreign key (user_id) references auth.users(id) on delete set null;

-- Compartilha o bloqueio do perfil com a exclusão para impedir gravações tardias.
create function public.check_active_customer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.customer_profiles
    where id = new.customer_id and anonymized_at is null for share;
  if not found then raise exception 'CUSTOMER_INACTIVE'; end if;
  return new;
end;
$$;
revoke all on function public.check_active_customer() from public, anon, authenticated;
create trigger require_active_customer before insert or update of customer_id on public.customer_addresses
  for each row execute function public.check_active_customer();
create trigger require_active_customer before insert or update of customer_id on public.shipping_quote_sessions
  for each row execute function public.check_active_customer();
create trigger require_active_customer before insert or update of customer_id on public.orders
  for each row execute function public.check_active_customer();

create table public.customer_export_requests (
  customer_id uuid not null references public.customer_profiles(id) on delete cascade,
  requested_at timestamptz not null default clock_timestamp()
);
create index on public.customer_export_requests(customer_id, requested_at);
alter table public.customer_export_requests enable row level security;
revoke all on public.customer_export_requests from public, anon, authenticated;

create function public.export_customer_data(target_customer_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  profile public.customer_profiles;
  cutoff timestamptz;
begin
  select * into strict profile from public.customer_profiles
    where id = target_customer_id and anonymized_at is null for update;
  cutoff := clock_timestamp() - interval '1 hour';
  delete from public.customer_export_requests where customer_id = profile.id and requested_at <= cutoff;
  if (select count(*) from public.customer_export_requests where customer_id = profile.id) >= 3 then
    raise exception 'EXPORT_LIMIT';
  end if;
  insert into public.customer_export_requests(customer_id) values (profile.id);
  return jsonb_build_object(
    'profile', jsonb_build_object('id', profile.id, 'full_name', profile.full_name, 'email', profile.email,
      'phone', profile.phone, 'tax_id', profile.tax_id, 'created_at', profile.created_at, 'updated_at', profile.updated_at),
    'addresses', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at, a.id)
      from public.customer_addresses a where a.customer_id = profile.id), '[]'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
      'id', o.id, 'order_number', o.order_number, 'status', o.status, 'currency', o.currency,
      'created_at', o.created_at, 'paid_at', o.paid_at,
      'subtotal_amount_cents', o.subtotal_amount_cents, 'shipping_amount_cents', o.shipping_amount_cents,
      'discount_amount_cents', o.discount_amount_cents, 'total_amount_cents', o.total_amount_cents,
      'customer_snapshot', o.customer_snapshot, 'shipping_address_snapshot', o.shipping_address_snapshot,
      'items', coalesce((select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'product_name', i.product_name,
        'quantity', i.quantity, 'unit_price_cents', i.unit_price_cents, 'line_total_cents', i.line_total_cents)
        order by i.created_at, i.id) from public.order_items i where i.order_id = o.id), '[]')
    ) order by o.created_at, o.id) from public.orders o where o.customer_id = profile.id), '[]'),
    'consent_records', coalesce((select jsonb_agg(jsonb_build_object('document', c.document, 'version', c.version,
      'accepted_at', c.accepted_at, 'source', c.source) order by c.accepted_at, c.id)
      from public.consent_records c where c.user_id = profile.id), '[]')
  );
end;
$$;

create function public.anonymize_customer(target_customer_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  already_removed timestamptz;
  removed_at timestamptz := now();
begin
  select anonymized_at into strict already_removed from public.customer_profiles where id = target_customer_id for update;
  if already_removed is not null then return; end if;
  perform 1 from public.orders where customer_id = target_customer_id order by id for update;
  if exists (select 1 from public.orders where customer_id = target_customer_id and status = 'awaiting_payment') then
    raise exception 'CHECKOUT_IN_PROGRESS';
  end if;
  update public.shipments s set
    destination_address_snapshot = jsonb_build_object('city', s.destination_address_snapshot->'city', 'state', s.destination_address_snapshot->'state'),
    label_url = null, label_error = null, provider_metadata = '{}'::jsonb
  from public.orders o where o.id = s.order_id and o.customer_id = target_customer_id;
  update public.orders set
    customer_snapshot = jsonb_build_object('name', customer_snapshot->'name', 'tax_id', customer_snapshot->'tax_id', 'anonymized_at', removed_at),
    shipping_address_snapshot = jsonb_build_object('city', shipping_address_snapshot->'city', 'state', shipping_address_snapshot->'state'),
    address_anonymized_at = coalesce(address_anonymized_at, removed_at)
  where customer_id = target_customer_id;
  insert into public.order_events(order_id, event_type)
    select id, 'customer_anonymized' from public.orders where customer_id = target_customer_id;
  delete from public.customer_addresses where customer_id = target_customer_id;
  delete from public.shipping_quote_sessions where customer_id = target_customer_id;
  delete from public.customer_export_requests where customer_id = target_customer_id;
  update public.customer_profiles set auth_user_id = null, full_name = 'Cliente removido',
    email = null, phone = null, tax_id = null, anonymized_at = removed_at where id = target_customer_id;
end;
$$;

revoke all on function public.anonymize_customer(uuid), public.export_customer_data(uuid) from public, anon, authenticated;
grant execute on function public.anonymize_customer(uuid), public.export_customer_data(uuid) to service_role;
