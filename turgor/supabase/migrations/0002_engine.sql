-- Rules engine support (PLAN.md Phase 5).

-- At most one open alert of each kind per plant, even if two ingests race.
create unique index alerts_one_open_per_kind on public.alerts (plant_id, kind) where cleared_at is null;

-- Fast "what's open" and "last seen" lookups.
create index readings_moisture_30d on public.readings (device_id, moisture_pct) where moisture_pct is not null;
create index devices_last_seen on public.devices (last_seen_at);
