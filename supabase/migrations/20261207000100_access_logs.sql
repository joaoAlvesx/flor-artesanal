create table public.access_logs (
  id bigint generated always as identity primary key,
  -- Sem FK: a exclusão da conta não antecipa o prazo de retenção.
  user_id uuid not null,
  event text not null check (event in ('login','checkout','payment','account_export','account_delete','admin_access')),
  ip inet,
  user_agent varchar(300),
  created_at timestamptz not null default now()
);
create index access_logs_created_idx on public.access_logs (created_at);
create index access_logs_user_created_idx on public.access_logs (user_id, created_at);
alter table public.access_logs enable row level security;
revoke all on public.access_logs from public, anon, authenticated;
revoke all on sequence public.access_logs_id_seq from public, anon, authenticated;
grant select, insert, delete on public.access_logs to service_role;
grant usage on sequence public.access_logs_id_seq to service_role;

create function public.record_access_event(actor uuid, kind text, address inet, agent text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if kind in ('login', 'admin_access') then
    perform pg_advisory_xact_lock(hashtextextended(actor::text || kind, 0));
    if exists (
      select from public.access_logs where user_id = actor and event = kind
        and created_at > now() - interval '10 minutes'
    ) then return; end if;
  end if;
  insert into public.access_logs(user_id, event, ip, user_agent)
    values (actor, kind, address, left(agent, 300));
end;
$$;
revoke all on function public.record_access_event(uuid,text,inet,text) from public, anon, authenticated;
grant execute on function public.record_access_event(uuid,text,inet,text) to service_role;

create function public.delete_old_access_logs() returns bigint
language plpgsql security definer set search_path = '' as $$
declare removed bigint;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service role required'; end if;
  delete from public.access_logs where created_at < now() - interval '6 months';
  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke all on function public.delete_old_access_logs() from public, anon, authenticated;
grant execute on function public.delete_old_access_logs() to service_role;

do $$
begin
  if to_regclass('cron.job') is null then
    raise notice 'pg_cron unavailable; schedule access log retention externally';
    return;
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'delete-old-access-logs';
  perform cron.schedule('delete-old-access-logs', '47 3 * * *',
    $job$select set_config('request.jwt.claim.role', 'service_role', true); select public.delete_old_access_logs();$job$);
exception when insufficient_privilege then
  raise notice 'pg_cron unavailable; schedule access log retention externally';
end;
$$;
