import 'server-only';
// Storage for /api/ingest and the rules engine. Supabase (service role) in the app;
// tests swap in a Postgres-backed store with the same interface.
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Device, PrevReading, ReadingRow } from '@/lib/ingest';
import type { EnginePlant, EngineStore } from '@/lib/engine';
import type { RuleSample } from '@/lib/rules';

export interface IngestStore {
  deviceByTokenHash(hash: string): Promise<Device | null>;
  lastReading(deviceId: string): Promise<PrevReading>;
  /** Inserts rows, ignoring ones already stored (same device and timestamp). Returns how many were new. */
  insertReadings(rows: ReadingRow[]): Promise<number>;
  touchDevice(deviceId: string, seenAt: string, fw?: string): Promise<void>;
}

export interface CronStore {
  /** devices whose last reading is older than `beforeIso` (candidates for "sensor offline") */
  quietDevices(beforeIso: string): Promise<string[]>;
}

export type Store = IngestStore & EngineStore & CronStore;

const num = (v: unknown) => (v == null ? null : Number(v));
const PAGE = 1000; // PostgREST returns at most 1,000 rows per request

export function supabaseStore(db: SupabaseClient): Store {
  const check = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data; };
  const list = <T>(r: { data: T[] | null; error: unknown }) => { if (r.error) throw r.error; return r.data ?? []; };
  return {
    // ---- ingest
    async deviceByTokenHash(hash) {
      return check(await db.from('devices').select('id, moisture_raw_dry, moisture_raw_wet').eq('token_hash', hash).maybeSingle());
    },
    async lastReading(deviceId) {
      return check(await db.from('readings').select('taken_at, moisture_pct').eq('device_id', deviceId)
        .order('taken_at', { ascending: false }).limit(1).maybeSingle());
    },
    async insertReadings(rows) {
      if (!rows.length) return 0;
      const data = check(await db.from('readings').upsert(rows, { onConflict: 'device_id,taken_at', ignoreDuplicates: true }).select('id'));
      return data?.length ?? 0;
    },
    async touchDevice(deviceId, seenAt, fw) {
      check(await db.from('devices').update({ last_seen_at: seenAt, ...(fw ? { fw_version: fw } : {}) }).eq('id', deviceId));
    },

    // ---- engine
    async plantsForDevice(deviceId) {
      const rows = list(await db.from('plants')
        .select('id, name, dry_line, wet_line, species:species_profiles(min_soil_moist, max_soil_moist, max_temp, min_light_lux)')
        .eq('device_id', deviceId)) as unknown as (Omit<EnginePlant, 'min_soil_moist' | 'max_soil_moist' | 'max_temp' | 'min_light_lux'> & { species: Record<string, unknown> | null })[];
      return rows.map(({ species, ...p }) => ({
        ...p,
        min_soil_moist: num(species?.min_soil_moist), max_soil_moist: num(species?.max_soil_moist),
        max_temp: num(species?.max_temp), min_light_lux: num(species?.min_light_lux),
      }));
    },
    async recentReadings(deviceId, sinceIso) {
      const out: RuleSample[] = [];
      for (let from = 0; ; from += PAGE) {
        const rows = list(await db.from('readings').select('taken_at, moisture_pct, air_temp_c, air_rh, lux, soil_temp_c')
          .eq('device_id', deviceId).gte('taken_at', sinceIso).order('taken_at').range(from, from + PAGE - 1));
        for (const r of rows) out.push({ t: Date.parse(r.taken_at), moisture: num(r.moisture_pct), airTemp: num(r.air_temp_c), rh: num(r.air_rh), lux: num(r.lux), soilTemp: num(r.soil_temp_c) });
        if (rows.length < PAGE) return out;
      }
    },
    async minMoisture30d(deviceId, nowIso) {
      const since = new Date(Date.parse(nowIso) - 30 * 86_400_000).toISOString();
      const r = check(await db.from('readings').select('moisture_pct').eq('device_id', deviceId).gte('taken_at', since)
        .not('moisture_pct', 'is', null).order('moisture_pct').limit(1).maybeSingle());
      return num(r?.moisture_pct);
    },
    async wateringTimes(plantId, sinceIso) {
      const rows = list(await db.from('waterings').select('at').eq('plant_id', plantId).gte('at', sinceIso));
      return rows.map((r) => Date.parse(r.at));
    },
    async insertWaterings(plantId, rows) {
      check(await db.from('waterings').insert(rows.map((w) => ({ plant_id: plantId, at: w.at, source: 'detected', moisture_before: w.before, moisture_after: w.after }))));
    },
    async openAlertKinds(plantId) {
      const rows = list(await db.from('alerts').select('kind').eq('plant_id', plantId).is('cleared_at', null));
      return rows.map((r) => r.kind);
    },
    async openAlerts(plantId, alerts, atIso) {
      // the partial unique index from 0002_engine.sql guarantees one open alert per kind
      check(await db.from('alerts').insert(alerts.map((a) => ({ plant_id: plantId, kind: a.kind, severity: a.severity, message: a.message, opened_at: atIso }))));
    },
    async clearAlerts(plantId, kinds, atIso) {
      check(await db.from('alerts').update({ cleared_at: atIso }).eq('plant_id', plantId).in('kind', kinds).is('cleared_at', null));
    },

    // ---- cron
    async quietDevices(beforeIso) {
      const rows = list(await db.from('devices').select('id').lt('last_seen_at', beforeIso));
      return rows.map((r) => r.id);
    },
  };
}

/** The app's store (ingest, engine, cron), or null when Supabase isn't configured. */
export function getIngestStore(): Store | null {
  const db = createAdminClient();
  return db ? supabaseStore(db) : null;
}
