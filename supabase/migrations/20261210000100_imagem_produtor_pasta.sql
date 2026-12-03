-- A foto de um produtor só pode ser um arquivo da pasta dele no bucket (producers/<id>/<arquivo>).
-- Sem isto, um produtor poderia gravar o endereço da imagem de outro cadastro; quando o super admin
-- trocasse a foto desse produtor, a limpeza da "foto antiga" apagaria a imagem alheia.
-- validate_catalog_images (migration validacao_catalogo) continua barrando links externos; esta checagem
-- só restringe as imagens do bucket. Caminhos relativos ("/...") de imagens estáticas antigas seguem aceitos.
-- Vale para novas gravações; linhas existentes só são checadas quando a foto delas mudar.

create or replace function public.validate_producer_image_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  marker constant text := '/storage/v1/object/public/catalog-images/';
  object_path text;
begin
  if new.image is null or new.image = '' or strpos(new.image, marker) = 0 then
    return new;
  end if;
  object_path := split_part(substr(new.image, strpos(new.image, marker) + length(marker)), '?', 1);
  if object_path !~ ('^producers/' || new.id::text || '/[A-Za-z0-9_-]+\.[a-z]+$') then
    raise exception 'EXTERNAL_IMAGE_NOT_ALLOWED';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_producer_image_owner on public.producers;
create trigger validate_producer_image_owner before insert or update of image on public.producers
for each row execute function public.validate_producer_image_owner();

-- Fotos vazias antigas viram NULL: a troca de foto no painel compara com NULL ("sem foto") para detectar conflito
update public.producers set image = null where image = '';
