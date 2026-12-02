alter table public.webhook_events add column claimed_at timestamptz;
update public.webhook_events set claimed_at = received_at;
alter table public.webhook_events
  alter column claimed_at set default now(),
  alter column claimed_at set not null;
