-- Turgor: initial schema (PLAN.md section 4) with Row Level Security.
-- Every table is owner-only, directly (owner_id) or through plants/devices.
-- /api/ingest writes with the service role key, which bypasses RLS, after checking the device token.

-- gen_random_uuid() is built into Postgres 13+; no extension needed.

-- ---------------------------------------------------------------- tables

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users on delete cascade not null,
  name text not null,
  token_hash text not null unique,        -- sha256 hex of the device's bearer token; the token itself is never stored
  moisture_raw_dry int,                   -- calibration: raw in dry air (0%)
  moisture_raw_wet int,                   -- calibration: raw in water (100%)
  fw_version text,                        -- last firmware version the device reported
  last_seen_at timestamptz,
  created_at timestamptz default now()
);

create table public.species_profiles (     -- cached from Open Plantbook
  pid text primary key,                   -- e.g. 'ocimum tenuiflorum'
  display_name text,
  min_soil_moist int, max_soil_moist int,
  min_light_lux int,  max_light_lux int,
  min_temp numeric,   max_temp numeric,
  min_env_humid int,  max_env_humid int,
  min_soil_ec int,    max_soil_ec int,
  image_url text,
  fetched_at timestamptz default now()
);

create table public.plants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users on delete cascade not null,
  device_id uuid references public.devices on delete set null,
  name text not null,                     -- 'Tulsi'
  species_pid text references public.species_profiles,
  location text,                          -- 'Balcony, east window'
  dry_line int check (dry_line between 0 and 100),  -- % override, default = species min_soil_moist
  wet_line int check (wet_line between 0 and 100),  -- % override, default = species max_soil_moist
  created_at timestamptz default now()
);
create index plants_owner on public.plants (owner_id);
create index plants_device on public.plants (device_id);

create table public.readings (            -- one row per device post
  id bigint generated always as identity primary key,
  device_id uuid references public.devices on delete cascade not null,
  taken_at timestamptz not null,
  moisture_raw int, moisture_pct numeric,
  soil_temp_c numeric, air_temp_c numeric, air_rh numeric, lux numeric,
  rssi int, battery_v numeric
);
-- Unique so a batch re-sent after a Wi-Fi drop is ignored instead of duplicated.
create unique index readings_device_taken on public.readings (device_id, taken_at desc);

create table public.waterings (           -- detected from a moisture jump, or logged by hand
  id bigint generated always as identity primary key,
  plant_id uuid references public.plants on delete cascade not null,
  at timestamptz not null,
  source text check (source in ('detected', 'manual', 'pump')),
  moisture_before numeric, moisture_after numeric
);
create index waterings_plant_at on public.waterings (plant_id, at desc);

create table public.alerts (
  id bigint generated always as identity primary key,
  plant_id uuid references public.plants on delete cascade not null,
  kind text,                              -- 'water_now','water_soon','overwatered','low_light','heat','fungal_risk','root_cold','sensor_offline'
  severity text check (severity in ('info', 'warn', 'urgent')),
  message text not null,                  -- plain words, PLAN.md section 9
  opened_at timestamptz default now(),
  cleared_at timestamptz
);
create index alerts_plant_open on public.alerts (plant_id) where cleared_at is null;

create table public.leaf_scans (
  id bigint generated always as identity primary key,
  plant_id uuid references public.plants on delete cascade,
  image_path text,                        -- Supabase Storage
  species_guess text, disease_label text, confidence numeric,
  top3 jsonb, created_at timestamptz default now()
);

create table public.doctor_messages (
  id bigint generated always as identity primary key,
  plant_id uuid references public.plants on delete cascade not null,
  role text check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz default now()
);
create index doctor_messages_plant on public.doctor_messages (plant_id, created_at);

-- ---------------------------------------------------------------- ownership helpers
-- security definer so policies can check ownership without recursive RLS on the joined table.

create or replace function public.owns_plant(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.plants where id = p and owner_id = auth.uid());
$$;

create or replace function public.owns_device(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.devices where id = d and owner_id = auth.uid());
$$;

-- ---------------------------------------------------------------- row level security

alter table public.devices          enable row level security;
alter table public.species_profiles enable row level security;
alter table public.plants           enable row level security;
alter table public.readings         enable row level security;
alter table public.waterings        enable row level security;
alter table public.alerts           enable row level security;
alter table public.leaf_scans       enable row level security;
alter table public.doctor_messages  enable row level security;

-- devices: the owner manages their own kits.
create policy devices_owner on public.devices for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- species ranges are shared reference data: readable by signed-in users, written by the server only.
create policy species_read on public.species_profiles for select to authenticated using (true);

create policy plants_owner on public.plants for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and (device_id is null or public.owns_device(device_id)));

-- readings: read-only for the owner of the device; only /api/ingest (service role) inserts.
create policy readings_owner_read on public.readings for select to authenticated
  using (public.owns_device(device_id));

-- waterings: owners read them and can log one by hand.
create policy waterings_owner_read on public.waterings for select to authenticated
  using (public.owns_plant(plant_id));
create policy waterings_owner_log on public.waterings for insert to authenticated
  with check (public.owns_plant(plant_id) and source = 'manual');

-- alerts: written by the rules engine (service role); owners read them.
create policy alerts_owner_read on public.alerts for select to authenticated
  using (public.owns_plant(plant_id));

create policy leaf_scans_owner on public.leaf_scans for all to authenticated
  using (public.owns_plant(plant_id)) with check (public.owns_plant(plant_id));

create policy doctor_owner_read on public.doctor_messages for select to authenticated
  using (public.owns_plant(plant_id));

-- ---------------------------------------------------------------- realtime
-- The dashboard subscribes to new readings and alerts (PLAN.md Phase 4).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.readings, public.alerts;
  end if;
end $$;
