-- PC-21: aceite dos Termos de Uso e da Política de Privacidade, com versão registrada.

create table if not exists public.consent_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  document text not null check (document in ('terms', 'privacy')),
  version text not null check (version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  accepted_at timestamptz not null default now(),
  source text not null check (source in ('signup', 'post_login')),
  unique (user_id, document, version)
);

alter table public.consent_records enable row level security;

drop policy if exists "Users can read their consent records" on public.consent_records;
create policy "Users can read their consent records"
  on public.consent_records for select
  to authenticated
  using (user_id = auth.uid());

-- Escrita só pela RPC e pelo trigger de cadastro.
revoke all on public.consent_records from anon, authenticated;
grant select on public.consent_records to authenticated;
grant all on public.consent_records to service_role;

create or replace function public.accept_legal_documents(target_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  insert into public.consent_records (user_id, document, version, source)
  select auth.uid(), document, target_version, 'post_login'
  from unnest(array['terms', 'privacy']) as document
  on conflict (user_id, document, version) do nothing;
end;
$$;

revoke all on function public.accept_legal_documents(text) from public, anon;
grant execute on function public.accept_legal_documents(text) to authenticated;

-- Cadastro por e-mail envia terms_version nos metadados; Google não envia e aceita depois do login.
create or replace function public.handle_new_customer_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  accepted_version text := new.raw_user_meta_data ->> 'terms_version';
begin
  insert into public.customer_profiles (id, full_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name'),
    new.email
  )
  on conflict (id) do update set email = excluded.email;

  if tg_op = 'INSERT' and accepted_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    insert into public.consent_records (user_id, document, version, source)
    select new.id, document, accepted_version, 'signup'
    from unnest(array['terms', 'privacy']) as document
    on conflict (user_id, document, version) do nothing;
  end if;

  return new;
end;
$$;
