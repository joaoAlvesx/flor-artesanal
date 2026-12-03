-- O Postgres aceita matrizes multidimensionais em text[]. A vitrine espera uma lista de caminhos.
alter table public.product_reviews add constraint review_photos_flat
  check (coalesce(array_ndims(photos), 1) = 1);
