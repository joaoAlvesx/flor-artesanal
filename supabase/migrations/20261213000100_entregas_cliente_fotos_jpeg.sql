create function public.customer_shipments(target_order uuid default null)
returns table(order_id uuid, producer_name text, status public.shipment_status,
  shipped_at timestamptz, delivered_at timestamptz, tracking_code text, carrier text, service_name text)
language sql stable security definer set search_path = '' as $$
  select o.id, p.name, s.status, s.shipped_at, s.delivered_at, s.tracking_code, s.carrier, s.service_name
  from public.orders o
  join public.shipments s on s.order_id = o.id
  join public.producers p on p.id = s.producer_id
  where o.customer_id = (select auth.uid()) and o.status = 'paid'
    and (target_order is null or o.id = target_order)
  order by o.id, p.name, s.id
$$;
revoke all on function public.customer_shipments(uuid) from public, anon;
grant execute on function public.customer_shipments(uuid) to authenticated;

update storage.buckets set allowed_mime_types = array['image/webp', 'image/jpeg']
where id = 'review-images';

alter policy review_photo_insert on storage.objects with check (
  bucket_id = 'review-images' and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(webp|jpe?g)$'
  and exists (select 1 from public.reviewable_items(null,split_part(name,'/',1)))
);

create or replace function public.prepare_product_review() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  folder uuid;
  item_hidden boolean;
  names text[];
  photo text;
begin
  select i.review_folder, i.review_hidden into strict folder, item_hidden from public.order_items i where i.id = new.item_id;
  if tg_op = 'INSERT' then
    select r.product_id into strict new.product_id from public.reviewable_items(null, folder::text) r;
    new.hidden := item_hidden;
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
    if photo is null or photo !~ ('^' || folder::text || '/[a-f0-9-]{36}\.(webp|jpe?g)$')
      or not exists (select 1 from storage.objects where bucket_id = 'review-images' and name = photo and owner_id = new.customer_id::text) then
      raise exception 'INVALID_REVIEW_PHOTO';
    end if;
  end loop;
  return new;
end;
$$;
