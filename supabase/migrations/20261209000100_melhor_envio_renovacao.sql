-- Renovação diária do token do Melhor Envio, antes de vencer, mesmo sem nenhuma venda.
-- Sem isto o refresh token (45 dias) vence quando ninguém cota frete entre o dia 30 e o 45
-- e o checkout para com MELHOR_ENVIO_REAUTH_REQUIRED.
--
-- Configuração manual (uma vez por projeto; os valores nunca vão para o Git):
--   1. Edge Functions: secret MELHOR_ENVIO_CRON_SECRET com 32+ caracteres aleatórios.
--   2. Vault (SQL editor):
--      select vault.create_secret('https://<ref>.supabase.co/functions/v1/melhor-envio-oauth', 'melhor_envio_cron_url');
--      select vault.create_secret('<mesmo valor de MELHOR_ENVIO_CRON_SECRET>', 'melhor_envio_cron_secret');
-- Sem os dois segredos a tarefa não faz nada (só registra um aviso).

create extension if not exists pg_net with schema extensions;
create extension if not exists pgcrypto with schema extensions;

create or replace function public.request_melhor_envio_token_renewal()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_url text;
  cron_secret text;
  request_timestamp text := floor(extract(epoch from now()))::bigint::text;
begin
  select decrypted_secret into target_url from vault.decrypted_secrets where name = 'melhor_envio_cron_url';
  select decrypted_secret into cron_secret from vault.decrypted_secrets where name = 'melhor_envio_cron_secret';
  if target_url is null or cron_secret is null then
    raise notice 'melhor_envio_cron_url/melhor_envio_cron_secret ausentes no Vault; renovação agendada desativada';
    return null;
  end if;

  -- A fila do pg_net é legível por outros papéis: vai só uma assinatura de 5 minutos, nunca o segredo.
  -- A função só renova quando faltam 7 dias ou menos para algum token vencer.
  return net.http_post(
    url := target_url,
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-cron-timestamp', request_timestamp,
      'x-cron-signature', encode(extensions.hmac(request_timestamp || ':scheduled-refresh', cron_secret, 'sha256'), 'hex')
    ),
    body := jsonb_build_object('action', 'scheduled-refresh'),
    timeout_milliseconds := 30000
  );
end;
$$;

revoke all on function public.request_melhor_envio_token_renewal() from public, anon, authenticated;
grant execute on function public.request_melhor_envio_token_renewal() to service_role;

do $$
begin
  if to_regclass('cron.job') is null then
    raise notice 'pg_cron unavailable; schedule Melhor Envio token renewal externally';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'renew-melhor-envio-token';
  perform cron.schedule('renew-melhor-envio-token', '17 9 * * *',
    $job$select public.request_melhor_envio_token_renewal();$job$);
exception when insufficient_privilege then
  raise notice 'pg_cron unavailable; schedule Melhor Envio token renewal externally';
end;
$$;
