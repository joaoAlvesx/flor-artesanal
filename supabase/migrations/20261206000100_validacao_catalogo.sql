create function public.is_valid_tax_id(value text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  digits text := translate(value, ' ./-', '');
  n integer := length(digits);
  total integer;
  weight integer;
  remainder integer;
begin
  if value is null or n not in (11,14) or digits !~ '^[0-9]+$' or digits ~ '^([0-9])\1+$' then return false; end if;
  for pos in n-2..n-1 loop
    total := 0;
    for i in 0..pos-1 loop
      weight := case when n = 11 then pos+1-i else (pos-1-i)%8+2 end;
      total := total + substr(digits,i+1,1)::integer * weight;
    end loop;
    remainder := total % 11;
    if substr(digits,pos+1,1)::integer <> (case when remainder < 2 then 0 else 11-remainder end) then return false; end if;
  end loop;
  return true;
end;
$$;

alter table public.customer_profiles add constraint customer_profiles_valid_tax_id
  check (tax_id is null or public.is_valid_tax_id(tax_id)) not valid;

create function public.validate_catalog_images() returns trigger
language plpgsql set search_path = '' as $$
declare
  images text[];
  item text;
begin
  if tg_table_name = 'products' then
    new.image := array_remove(new.image, '');
    images := new.image;
  else
    new.image := nullif(new.image, '');
    if new.image is null then return new; end if;
    images := array[new.image];
  end if;
  foreach item in array coalesce(images, array[]::text[]) loop
    if item is null or item ~ '[[:cntrl:]]' or strpos(item, chr(92)) > 0
       or not ((left(item,1) = '/' and strpos(item,'//') = 0)
               or item ~ '^(https://[a-z]{20}\.supabase\.co|http://127\.0\.0\.1:54321)/storage/v1/object/public/catalog-images/.+') then
      raise exception 'EXTERNAL_IMAGE_NOT_ALLOWED';
    end if;
  end loop;
  return new;
end;
$$;

create trigger validate_product_images before insert or update of image on public.products
for each row execute function public.validate_catalog_images();
create trigger validate_producer_image before insert or update of image on public.producers
for each row execute function public.validate_catalog_images();

create view public.catalog_products with (security_invoker = false, security_barrier = true) as
  select id, name, description, price, original_price, image, category, producer_id,
         checkout_status, is_new, stock_quantity > 0 as in_stock
  from public.products where checkout_status <> 'draft'
  order by created_at desc, id;
create view public.catalog_producers with (security_invoker = false) as
  select id, name, slug, bio, image, location from public.producers;

revoke all on public.catalog_products, public.catalog_producers from public, anon, authenticated;
grant select on public.catalog_products, public.catalog_producers to anon, authenticated;
revoke select on public.products, public.producers from anon;
drop policy "Public can read products" on public.products;
drop policy "Public can read producers" on public.producers;
create policy "Managers read their products" on public.products for select to authenticated
  using (public.can_manage_producer(producer_id));
create policy "Managers read their producers" on public.producers for select to authenticated
  using (public.can_manage_producer(id));
