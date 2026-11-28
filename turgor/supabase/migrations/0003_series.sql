-- Read helpers for the dashboard and plant pages (PLAN.md Phase 4).
-- security invoker: they run with the caller's rights, so Row Level Security still applies.

-- Moisture averaged into a fixed number of time buckets per device. Charts need the same number
-- of points for every range so the lines can morph (ANIMATION_STYLE.md 5.6 and 6.2).
create or replace function public.moisture_series(p_devices uuid[], p_since timestamptz, p_until timestamptz, p_buckets int)
returns table (device_id uuid, bucket int, moisture numeric)
language sql stable security invoker set search_path = public as $$
  select r.device_id,
         least(p_buckets - 1, floor(extract(epoch from (r.taken_at - p_since)) * p_buckets / extract(epoch from (p_until - p_since))))::int as bucket,
         round(avg(r.moisture_pct), 1) as moisture
  from public.readings r
  where r.device_id = any (p_devices)
    and r.taken_at >= p_since and r.taken_at < p_until
    and r.moisture_pct is not null
  group by 1, 2
  order by 1, 2
$$;

-- The newest reading of each device.
create or replace function public.latest_readings(p_devices uuid[])
returns setof public.readings
language sql stable security invoker set search_path = public as $$
  select distinct on (r.device_id) r.*
  from public.readings r
  where r.device_id = any (p_devices)
  order by r.device_id, r.taken_at desc
$$;

grant execute on function public.moisture_series(uuid[], timestamptz, timestamptz, int) to authenticated;
grant execute on function public.latest_readings(uuid[]) to authenticated;
revoke execute on function public.moisture_series(uuid[], timestamptz, timestamptz, int) from anon, public;
revoke execute on function public.latest_readings(uuid[]) from anon, public;
