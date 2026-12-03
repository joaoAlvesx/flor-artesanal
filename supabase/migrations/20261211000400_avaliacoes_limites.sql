-- Revisão das avaliações: cota de fotos por item e moderação que sobrevive à exclusão.

-- Fotos de avaliação são WebP de no máximo 1800 px gerados no navegador; 3 MB sobra.
update storage.buckets set file_size_limit = 3145728 where id = 'review-images';

-- Até 6 arquivos por item (3 publicados + 3 em troca), contando envios não publicados.
-- Gatilho, e não política: o Storage confere a política numa transação de teste que é desfeita, então
-- uma contagem ali não enxerga envios simultâneos. O gatilho roda na gravação real; a trava por pasta
-- põe os envios em fila e cada contagem (snapshot novo após a trava) vê o arquivo do envio anterior.
-- Conta só arquivos de quem envia: numa pasta alheia a contagem é zero e a política recusa, sem revelar se ela está cheia.
create function public.limit_review_photos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  folder text := split_part(new.name, '/', 1);
begin
  perform pg_advisory_xact_lock(hashtext('review-images:' || folder));
  if (select count(*) from storage.objects
      where bucket_id = 'review-images' and split_part(name, '/', 1) = folder
        and owner_id is not distinct from new.owner_id) >= 6 then
    raise exception 'REVIEW_PHOTO_LIMIT';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_review_photos() from public, anon, authenticated;
create trigger limit_review_photos before insert on storage.objects
  for each row when (new.bucket_id = 'review-images') execute function public.limit_review_photos();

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
