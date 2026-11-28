import 'server-only';
// Data access layer for the app pages. Every query runs as the signed-in user, so Row Level
// Security decides what comes back. Call these from inside a <Suspense> boundary (they read cookies).
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { fillSeries, plantStatus, RANGES, type RangeId, type SpeciesRanges } from '@/lib/plant-status';

export type Species = SpeciesRanges & { pid: string; display_name: string | null };
export type PlantRow = {
  id: string; name: string; location: string | null; device_id: string | null;
  dry_line: number | null; wet_line: number | null; species: Species | null;
};
export type DeviceRow = { id: string; name: string; last_seen_at: string | null; moisture_raw_dry: number | null; moisture_raw_wet: number | null; fw_version: string | null; created_at: string };
export type LatestReading = { device_id: string; taken_at: string; moisture_pct: number | null; moisture_raw: number | null; air_temp_c: number | null; air_rh: number | null; lux: number | null; soil_temp_c: number | null };
export type AlertRow = { id: number; plant_id: string; kind: string; severity: 'info' | 'warn' | 'urgent'; message: string; opened_at: string; cleared_at: string | null };
export type Series = { range: RangeId; since: number; until: number; byDevice: Record<string, (number | null)[]> };

const SPECIES = 'species:species_profiles(pid, display_name, min_soil_moist, max_soil_moist, min_light_lux, max_light_lux, min_temp, max_temp, min_env_humid, max_env_humid)';
const PLANT_COLS = `id, name, location, device_id, dry_line, wet_line, ${SPECIES}`;

export const getUser = cache(async () => {
  await connection(); // per-user and time-dependent: never part of a prerender
  const db = await createClient();
  const { data } = await db.auth.getUser();
  return data.user;
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect('/login');
  return user;
}

function must<T>(r: { data: T | null; error: unknown }): T {
  if (r.error) throw r.error;
  return r.data as T;
}

/** Moisture series for the given devices, `buckets` points each, ending now. */
export async function getSeries(deviceIds: string[], range: RangeId, now = Date.now()): Promise<Series> {
  const { ms, buckets } = RANGES[range];
  const since = now - ms;
  const byDevice: Record<string, (number | null)[]> = {};
  if (deviceIds.length) {
    const db = await createClient();
    const rows = must(await db.rpc('moisture_series', {
      p_devices: deviceIds, p_since: new Date(since).toISOString(), p_until: new Date(now + 1000).toISOString(), p_buckets: buckets,
    })) as { device_id: string; bucket: number; moisture: number | null }[];
    for (const id of deviceIds) byDevice[id] = fillSeries(rows.filter((r) => r.device_id === id), buckets);
  }
  return { range, since, until: now, byDevice };
}

export async function getDashboard() {
  await requireUser();
  const db = await createClient();
  const [plants, devices, alerts] = await Promise.all([
    db.from('plants').select(PLANT_COLS).order('created_at'),
    db.from('devices').select('id, name, last_seen_at, moisture_raw_dry, moisture_raw_wet, fw_version, created_at').order('created_at'),
    db.from('alerts').select('id, plant_id, kind, severity, message, opened_at, cleared_at').is('cleared_at', null).order('opened_at', { ascending: false }),
  ]);
  const plantRows = must(plants) as unknown as PlantRow[];
  const deviceIds = [...new Set(plantRows.map((p) => p.device_id).filter((x): x is string => !!x))];
  const latest = deviceIds.length ? (must(await db.rpc('latest_readings', { p_devices: deviceIds })) as LatestReading[]) : [];
  return {
    plants: plantRows,
    devices: must(devices) as DeviceRow[],
    alerts: must(alerts) as AlertRow[],
    latest,
    series: await getSeries(deviceIds, '24h'),
  };
}

export async function getPlantDetail(id: string) {
  await requireUser();
  const db = await createClient();
  const plant = must(await db.from('plants').select(PLANT_COLS).eq('id', id).maybeSingle()) as unknown as PlantRow | null;
  if (!plant) return null;
  const now = Date.now();
  const HOUR = 3_600_000;

  const [device, lastWater, alerts, scan] = await Promise.all([
    plant.device_id ? db.from('devices').select('id, name, last_seen_at, moisture_raw_dry, moisture_raw_wet, fw_version, created_at').eq('id', plant.device_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    db.from('waterings').select('at').eq('plant_id', id).order('at', { ascending: false }).limit(1).maybeSingle(),
    db.from('alerts').select('id, plant_id, kind, severity, message, opened_at, cleared_at').eq('plant_id', id).is('cleared_at', null).order('opened_at', { ascending: false }),
    db.from('leaf_scans').select('disease_label, confidence, created_at').eq('plant_id', id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);

  // the last 26 hours of raw readings (paged: the API returns at most 1,000 rows per call)
  const recent: { t: number; moisture: number | null; airTemp: number | null; rh: number | null; lux: number | null; soilTemp: number | null }[] = [];
  if (plant.device_id) {
    const since = new Date(now - 26 * HOUR).toISOString();
    for (let from = 0; from < 5000; from += 1000) {
      const rows = must(await db.from('readings').select('taken_at, moisture_pct, air_temp_c, air_rh, lux, soil_temp_c')
        .eq('device_id', plant.device_id).gte('taken_at', since).order('taken_at').range(from, from + 999)) as LatestReading[];
      for (const r of rows) recent.push({ t: Date.parse(r.taken_at), moisture: num(r.moisture_pct), airTemp: num(r.air_temp_c), rh: num(r.air_rh), lux: num(r.lux), soilTemp: num(r.soil_temp_c) });
      if (rows.length < 1000) break;
    }
  }

  // moisture since the last watering (at most 4 days), in 15-minute buckets, for the forecast
  const lastAt = must(lastWater) ? Date.parse((lastWater.data as { at: string }).at) : null;
  const fcSince = Math.max(lastAt ?? 0, now - 4 * 24 * HOUR);
  const fcBuckets = Math.max(1, Math.ceil((now - fcSince) / (15 * 60_000)));
  let fcPoints: { t: number; m: number | null }[] = [];
  if (plant.device_id) {
    const rows = must(await db.rpc('moisture_series', {
      p_devices: [plant.device_id], p_since: new Date(fcSince).toISOString(), p_until: new Date(now + 1000).toISOString(), p_buckets: fcBuckets,
    })) as { bucket: number; moisture: number | null }[];
    fcPoints = rows.map((r) => ({ t: fcSince + (r.bucket + 0.5) * 15 * 60_000, m: num(r.moisture) }));
  }

  const latestScan = must(scan) as { disease_label: string | null; confidence: number | null; created_at: string } | null;
  const leafPenalty = latestScan && latestScan.disease_label && !/healthy/i.test(latestScan.disease_label) ? Math.min(1, Number(latestScan.confidence ?? 0)) : 0;
  const status = plantStatus({ dryLine: plant.dry_line, wetLine: plant.wet_line, species: plant.species, recent, moisture: fcPoints, leafPenalty, now });

  return {
    plant,
    device: must(device) as DeviceRow | null,
    alerts: must(alerts) as AlertRow[],
    status,
    latestScan,
    lastWateringAt: lastAt,
    series: await getSeries(plant.device_id ? [plant.device_id] : [], '7d', now),
    now,
  };
}

export async function getKit() {
  const user = await requireUser();
  const db = await createClient();
  const devices = must(await db.from('devices').select('id, name, last_seen_at, moisture_raw_dry, moisture_raw_wet, fw_version, created_at').order('created_at')) as DeviceRow[];
  return { user, devices };
}

export async function getAlerts() {
  await requireUser();
  const db = await createClient();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [alerts, plants] = await Promise.all([
    db.from('alerts').select('id, plant_id, kind, severity, message, opened_at, cleared_at').gte('opened_at', since).order('opened_at', { ascending: false }).limit(200),
    db.from('plants').select('id, name'),
  ]);
  return { alerts: must(alerts) as AlertRow[], plants: must(plants) as { id: string; name: string }[] };
}

export async function getNewPlantOptions() {
  await requireUser();
  const db = await createClient();
  return { devices: must(await db.from('devices').select('id, name').order('created_at')) as { id: string; name: string }[] };
}

function num(v: unknown) { return v == null ? null : Number(v); }

export type DoctorMessage = { id: number; role: 'user' | 'assistant'; content: string; created_at: string };

/** Last messages with the plant doctor, oldest first. */
export async function getDoctorHistory(plantId: string, limit = 20): Promise<DoctorMessage[]> {
  const db = await createClient();
  const rows = must(await db.from('doctor_messages').select('id, role, content, created_at').eq('plant_id', plantId)
    .order('created_at', { ascending: false }).limit(limit)) as DoctorMessage[];
  return rows.reverse();
}

/** Everything the doctor's context is built from (PLAN.md 6.7), read as the signed-in user. */
export async function getDoctorInput(plantId: string) {
  const d = await getPlantDetail(plantId);
  if (!d) return null;
  const db = await createClient();
  const since = new Date(d.now - 7 * 86_400_000).toISOString();
  const waterings = must(await db.from('waterings').select('at').eq('plant_id', plantId).gte('at', since).order('at')) as { at: string }[];
  const week = d.plant.device_id ? (d.series.byDevice[d.plant.device_id] ?? []).filter((v): v is number => v != null) : [];
  return {
    plant: { name: d.plant.name, species: d.plant.species?.display_name ?? d.plant.species?.pid ?? null, location: d.plant.location },
    status: d.status,
    last7: { moistureMin: week.length ? Math.min(...week) : null, moistureMax: week.length ? Math.max(...week) : null, waterings: waterings.map((w) => Date.parse(w.at)) },
    latestScan: d.latestScan,
    openAlerts: d.alerts.map((a) => a.kind),
    now: d.now,
  };
}
