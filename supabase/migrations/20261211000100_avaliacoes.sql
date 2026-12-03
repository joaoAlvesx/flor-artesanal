-- Identificador público opaco das fotos, independente dos identificadores do comprador e do pedido.
alter table public.order_items add column review_folder uuid not null unique default gen_random_uuid();

create function public.reviewable_items(target_order uuid default null, target_folder text default null)
returns table(item_id uuid, folder uuid, product_id uuid)
language sql stable security definer set search_path = '' as $$
  select i.id, i.review_folder, i.product_id from public.order_items i
  join public.orders o on o.id = i.order_id
  join public.customer_profiles c on c.id = o.customer_id
  join public.shipments s on s.order_id = i.order_id and s.producer_id = i.producer_id
  where c.auth_user_id = auth.uid() and s.status = 'delivered'
    and (target_order is null or o.id = target_order)
    and (target_folder is null or i.review_folder::text = target_folder)
$$;
revoke all on function public.reviewable_items(uuid,text) from public, anon;
grant execute on function public.reviewable_items(uuid,text) to authenticated;

create table public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null unique references public.order_items on delete cascade,
  customer_id uuid not null default auth.uid() references auth.users on delete cascade,
  product_id uuid not null references public.products on delete cascade,
  display_name text not null,
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 1000),
  photos text[] not null default '{}' check (cardinality(photos) <= 3),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  revision integer not null default 1
);
create index visible_reviews_by_product on public.product_reviews(product_id, created_at desc) where not hidden;
create index reviews_by_customer on public.product_reviews(customer_id);
alter table public.product_reviews enable row level security;
revoke all on public.product_reviews from public, anon, authenticated;
grant select, delete, insert(item_id,rating,comment,photos), update(rating,comment,photos)
  on public.product_reviews to authenticated;
create policy review_select on public.product_reviews for select to authenticated
  using (customer_id = auth.uid() or public.has_role('super_admin'));
create policy review_insert on public.product_reviews for insert to authenticated with check (customer_id = auth.uid());
create policy review_edit on public.product_reviews for update to authenticated using (customer_id = auth.uid());
create policy review_delete on public.product_reviews for delete to authenticated using (customer_id = auth.uid());

create function public.prepare_product_review() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  folder uuid;
  names text[];
  photo text;
begin
  select i.review_folder into strict folder from public.order_items i where i.id = new.item_id;
  if tg_op = 'INSERT' then
    select r.product_id into strict new.product_id from public.reviewable_items(null, folder::text) r;
    select regexp_split_to_array(trim(c.full_name), '\s+') into names from public.customer_profiles c
      where c.auth_user_id = auth.uid();
    new.display_name := case when names[1] ~ '^[[:alpha:]][[:alpha:]''’-]*$' then
      names[1] || case when cardinality(names) > 1 and names[cardinality(names)] ~ '^[[:alpha:]]'
        then ' ' || upper(left(names[cardinality(names)],1)) || '.' else '' end
      else 'Cliente' end;
  else
    new.revision := old.revision + 1;
  end if;
  foreach photo in array new.photos loop
    if photo is null or photo !~ ('^' || folder::text || '/[a-f0-9-]{36}\.webp$')
      or not exists (select 1 from storage.objects where bucket_id = 'review-images' and name = photo and owner_id = new.customer_id::text) then
      raise exception 'INVALID_REVIEW_PHOTO';
    end if;
  end loop;
  return new;
end;
$$;
create trigger prepare_review before insert or update of rating,comment,photos on public.product_reviews
  for each row execute function public.prepare_product_review();

create function public.set_review_hidden(review_id uuid, hide boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('super_admin') then raise insufficient_privilege; end if;
  update public.product_reviews set hidden = hide where id = review_id;
  if not found then raise no_data_found; end if;
end;
$$;
revoke all on function public.set_review_hidden(uuid,boolean) from public, anon;
grant execute on function public.set_review_hidden(uuid,boolean) to authenticated;

create view public.catalog_reviews with (security_barrier = true) as
  select r.id, r.product_id, r.display_name, r.rating, r.comment, r.photos, r.created_at
  from public.product_reviews r join public.products p on p.id = r.product_id
  where not r.hidden and p.checkout_status <> 'draft';
revoke all on public.catalog_reviews from public, anon, authenticated;
grant select on public.catalog_reviews to anon, authenticated;
create or replace view public.catalog_products with (security_invoker = false, security_barrier = true) as
  select p.id, p.name, p.description, p.price, p.original_price, p.image, p.category, p.producer_id,
    p.checkout_status, p.is_new, p.stock_quantity > 0 as in_stock, stats.average_rating, stats.review_count
  from public.products p
  cross join lateral (select round(avg(r.rating),1) as average_rating, count(*) as review_count
    from public.product_reviews r where r.product_id = p.id and not r.hidden) stats
  where p.checkout_status <> 'draft' order by p.created_at desc, p.id;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('review-images','review-images',true,10485760,array['image/webp']);
create policy review_photo_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'review-images' and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.webp$'
  and exists (select 1 from public.reviewable_items(null,split_part(name,'/',1)))
);
create policy review_photo_read on storage.objects for select to authenticated
  using (bucket_id = 'review-images' and owner_id = auth.uid()::text);
create policy review_photo_remove on storage.objects for delete to authenticated
  using (bucket_id = 'review-images' and owner_id = auth.uid()::text
    and not exists (select 1 from public.product_reviews r where storage.objects.name = any(r.photos)));

-- Inclui uploads interrompidos na limpeza, inclusive se já não houver avaliação.
create function public.customer_review_files(target_customer_id uuid) returns table(path text)
language sql stable security definer set search_path = '' as $$
  select name from storage.objects where bucket_id = 'review-images' and owner_id = target_customer_id::text
  order by name limit 100
$$;
revoke all on function public.customer_review_files(uuid) from public, anon, authenticated;
grant execute on function public.customer_review_files(uuid) to service_role;

create or replace function public.export_customer_data(target_customer_id uuid) returns jsonb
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
    'reviews', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at, r.id)
      from public.product_reviews r where r.customer_id = profile.id), '[]'),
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

