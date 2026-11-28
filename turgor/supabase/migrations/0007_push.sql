-- Web push subscriptions (PWA alerts). One row per browser/phone that turned alerts on.
create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  owner_id uuid references auth.users on delete cascade not null default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz default now()
);
create index push_subscriptions_owner on public.push_subscriptions (owner_id);

alter table public.push_subscriptions enable row level security;
create policy push_own on public.push_subscriptions for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

grant select, insert, update, delete on public.push_subscriptions to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
