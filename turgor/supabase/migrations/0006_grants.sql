-- Newer Supabase projects don't expose new tables to the API roles automatically, so grant exactly
-- what the app uses. Row Level Security (0001) still decides which rows each signed-in user sees.
-- `anon` (signed-out visitors) gets nothing: the app never reads data without a session.
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

grant execute on function public.owns_plant(uuid), public.owns_device(uuid) to authenticated, service_role;
grant execute on function public.moisture_series(uuid[], timestamptz, timestamptz, int), public.latest_readings(uuid[]) to authenticated, service_role;

-- Tables added by later migrations get the same grants.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
