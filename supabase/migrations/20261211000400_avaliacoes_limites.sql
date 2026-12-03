-- Revisão das avaliações: cota de fotos por item e moderação que sobrevive à exclusão.

-- Fotos de avaliação são WebP de no máximo 1800 px gerados no navegador; 3 MB sobra.
update storage.buckets set file_size_limit = 3145728 where id = 'review-images';

-- Quantos arquivos já existem na pasta do item (inclui envios que não chegaram a ser publicados).
-- security definer: a política de insert não pode consultar storage.objects sob RLS do próprio usuário.
create function public.review_folder_file_count(folder text) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from storage.objects
  where bucket_id = 'review-images' and split_part(name, '/', 1) = folder
$$;
revoke all on function public.review_folder_file_count(text) from public, anon;
grant execute on function public.review_folder_file_count(text) to authenticated;

-- Até 6 arquivos por item: 3 publicados + 3 em troca. Sobras são apagadas pelo editor no salvamento seguinte.
drop policy review_photo_insert on storage.objects;
create policy review_photo_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'review-images' and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.webp$'
  and exists (select 1 from public.reviewable_items(null, split_part(name, '/', 1)))
  and public.review_folder_file_count(split_part(name, '/', 1)) < 6
);

-- A decisão de ocultar vale para o item: apagar e publicar de novo não reexibe.
alter table public.order_items add column review_hidden boolean not null default false;

create or replace function public.set_review_hidden(review_id uuid, hide boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target_item uuid;
begin
  if not public.has_role('super_admin') then raise insufficient_privilege; end if;
  update public.product_reviews set hidden = hide where id = review_id returning item_id into target_item;
  if not found then raise no_data_found; end if;
  update public.order_items set review_hidden = hide where id = target_item;
end;
$$;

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
    if photo is null or photo !~ ('^' || folder::text || '/[a-f0-9-]{36}\.webp$')
      or not exists (select 1 from storage.objects where bucket_id = 'review-images' and name = photo and owner_id = new.customer_id::text) then
      raise exception 'INVALID_REVIEW_PHOTO';
    end if;
  end loop;
  return new;
end;
$$;

-- Avaliações já ocultadas antes desta migration
update public.order_items i set review_hidden = true
  from public.product_reviews r where r.item_id = i.id and r.hidden;
