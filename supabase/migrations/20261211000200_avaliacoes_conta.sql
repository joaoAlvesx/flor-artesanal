-- O cliente envia só os campos editáveis. O trigger calcula os demais na mesma transação.
create function public.create_product_review(target_item uuid, stars smallint, body text, images text[])
returns public.product_reviews language sql security invoker set search_path = '' as $$
  insert into public.product_reviews(item_id,rating,comment,photos)
  values(target_item,stars,body,images) returning *
$$;
revoke all on function public.create_product_review(uuid,smallint,text,text[]) from public, anon;
grant execute on function public.create_product_review(uuid,smallint,text,text[]) to authenticated;

-- A vitrine já perde os dados pessoais se a exclusão no Auth precisar ser repetida.
create function public.remove_anonymized_reviews() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.product_reviews where customer_id = new.id;
  return new;
end;
$$;
create trigger remove_anonymized_reviews after update of anonymized_at on public.customer_profiles
  for each row when (old.anonymized_at is null and new.anonymized_at is not null)
  execute function public.remove_anonymized_reviews();
