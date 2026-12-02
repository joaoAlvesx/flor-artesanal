-- Correções de acesso da auditoria (PC-08, PC-27, PC-25, PC-36).

-- PC-08: o cliente só edita o que a tela Minha conta edita (src/lib/customer.ts updateCustomerProfile).
-- email e created_at ficam fora: o e-mail do pedido vem do Auth no checkout-session.
revoke update on public.customer_profiles from authenticated;
grant update (full_name, phone, tax_id) on public.customer_profiles to authenticated;

-- PC-27: o vínculo producers.user_id só vale enquanto a conta tiver o papel producer;
-- tirar o papel corta o acesso ao catálogo, às imagens e aos dados de expedição.
create or replace function public.can_manage_producer(target_producer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.has_role('super_admin'::public.app_role)
    or (
      public.has_role('producer'::public.app_role)
      and exists (
        select 1
        from public.producers
        where id = target_producer_id
          and user_id = auth.uid()
      )
    );
$$;

-- PC-25: privilégios que o PostgREST não usa e que a RLS não cobre.
revoke truncate, trigger, references
  on public.producers, public.products, public.profiles, public.user_roles
  from anon, authenticated;

-- PC-36: o bucket é público, então as URLs de imagem não dependem desta policy.
-- A listagem fica só para quem gerencia o objeto (remove() e upsert do Storage exigem SELECT).
drop policy if exists "Public can read catalog images" on storage.objects;
drop policy if exists "Catalog managers can read images" on storage.objects;

create policy "Catalog managers can read images"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'catalog-images'
    and public.can_manage_catalog_object(name)
  );
