// A real Postgres (PGlite, in-process WASM) with the small slice of Supabase the migration expects:
// the auth schema, auth.uid(), the anon/authenticated roles and the realtime publication.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Store } from '@/lib/ingest-store';
import type { ReadingRow } from '@/lib/ingest';
import type { AlertKind } from '@/lib/rules';

const migration = (f: string) => readFileSync(fileURLToPath(new URL(`../../supabase/migrations/${f}`, import.meta.url)), 'utf8');
const MIGRATIONS = ['0001_init.sql', '0002_engine.sql', '0003_series.sql', '0004_storage.sql', '0005_doctor.sql', '0006_grants.sql', '0007_push.sql'].map(migration);

type Q = Pick<PGlite, 'query' | 'exec'>;

export async function freshDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    create publication supabase_realtime;
  `);
  for (const m of MIGRATIONS) await db.exec(m);
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on all tables in schema public to authenticated;
    grant usage, select on all sequences in schema public to authenticated;
  `);
  return db;
}

/** Runs fn as a signed-in Supabase user (role authenticated, auth.uid() = userId), RLS enforced. */
export async function asUser<T>(db: PGlite, userId: string, fn: (tx: Q) => Promise<T>) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
    await tx.exec('set local role authenticated');
    return fn(tx as unknown as Q);
  });
}

/** Runs fn as an anonymous visitor (role anon). */
export async function asAnon<T>(db: PGlite, fn: (tx: Q) => Promise<T>) {
  return db.transaction(async (tx) => {
    await tx.exec('set local role anon');
    return fn(tx as unknown as Q);
  });
}

const n = (v: unknown) => (v == null ? null : Number(v));

/** The app's store backed by PGlite as the owner role (bypasses RLS, like the service role key). */
export function pgStore(db: PGlite): Store {
  return {
    async deviceByTokenHash(hash) {
      const r = await db.query<{ id: string; moisture_raw_dry: number | null; moisture_raw_wet: number | null }>(
        'select id, moisture_raw_dry, moisture_raw_wet from devices where token_hash = $1', [hash]);
      return r.rows[0] ?? null;
    },
    async lastReading(deviceId) {
      const r = await db.query<{ taken_at: Date; moisture_pct: string | null }>(
        'select taken_at, moisture_pct from readings where device_id = $1 order by taken_at desc limit 1', [deviceId]);
      const row = r.rows[0];
      return row ? { taken_at: row.taken_at.toISOString(), moisture_pct: row.moisture_pct == null ? null : Number(row.moisture_pct) } : null;
    },
    async insertReadings(rows: ReadingRow[]) {
      let n = 0;
      for (const x of rows) {
        const r = await db.query(
          `insert into readings (device_id, taken_at, moisture_raw, moisture_pct, soil_temp_c, air_temp_c, air_rh, lux, rssi, battery_v)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (device_id, taken_at) do nothing returning id`,
          [x.device_id, x.taken_at, x.moisture_raw, x.moisture_pct, x.soil_temp_c, x.air_temp_c, x.air_rh, x.lux, x.rssi, x.battery_v]);
        n += r.rows.length;
      }
      return n;
    },
    async touchDevice(deviceId, seenAt, fw) {
      await db.query('update devices set last_seen_at = $2, fw_version = coalesce($3, fw_version) where id = $1', [deviceId, seenAt, fw ?? null]);
    },
    async plantsForDevice(deviceId) {
      const r = await db.query<Record<string, unknown>>(
        `select p.id, p.name, p.dry_line, p.wet_line, s.min_soil_moist, s.max_soil_moist, s.max_temp, s.min_light_lux
           from plants p left join species_profiles s on s.pid = p.species_pid where p.device_id = $1`, [deviceId]);
      return r.rows.map((x) => ({ id: String(x.id), name: String(x.name), dry_line: n(x.dry_line), wet_line: n(x.wet_line), min_soil_moist: n(x.min_soil_moist), max_soil_moist: n(x.max_soil_moist), max_temp: n(x.max_temp), min_light_lux: n(x.min_light_lux) }));
    },
    async recentReadings(deviceId, sinceIso) {
      const r = await db.query<Record<string, unknown>>(
        'select taken_at, moisture_pct, air_temp_c, air_rh, lux, soil_temp_c from readings where device_id = $1 and taken_at >= $2 order by taken_at', [deviceId, sinceIso]);
      return r.rows.map((x) => ({ t: (x.taken_at as Date).getTime(), moisture: n(x.moisture_pct), airTemp: n(x.air_temp_c), rh: n(x.air_rh), lux: n(x.lux), soilTemp: n(x.soil_temp_c) }));
    },
    async minMoisture30d(deviceId, nowIso) {
      const r = await db.query<{ m: string | null }>(`select min(moisture_pct) m from readings where device_id = $1 and taken_at >= $2::timestamptz - interval '30 days'`, [deviceId, nowIso]);
      return n(r.rows[0]?.m);
    },
    async wateringTimes(plantId, sinceIso) {
      const r = await db.query<{ at: Date }>('select at from waterings where plant_id = $1 and at >= $2', [plantId, sinceIso]);
      return r.rows.map((x) => x.at.getTime());
    },
    async insertWaterings(plantId, rows) {
      for (const w of rows) await db.query(`insert into waterings (plant_id, at, source, moisture_before, moisture_after) values ($1, $2, 'detected', $3, $4)`, [plantId, w.at, w.before, w.after]);
    },
    async openAlertKinds(plantId) {
      const r = await db.query<{ kind: AlertKind }>('select kind from alerts where plant_id = $1 and cleared_at is null', [plantId]);
      return r.rows.map((x) => x.kind);
    },
    async openAlerts(plantId, alerts, atIso) {
      for (const a of alerts) await db.query('insert into alerts (plant_id, kind, severity, message, opened_at) values ($1, $2, $3, $4, $5)', [plantId, a.kind, a.severity, a.message, atIso]);
    },
    async clearAlerts(plantId, kinds, atIso) {
      await db.query('update alerts set cleared_at = $3 where plant_id = $1 and kind = any($2) and cleared_at is null', [plantId, kinds, atIso]);
    },
    async quietDevices(beforeIso) {
      const r = await db.query<{ id: string }>('select id from devices where last_seen_at < $1', [beforeIso]);
      return r.rows.map((x) => x.id);
    },
  };
}

export const USER_A = '00000000-0000-4000-8000-00000000000a';
export const USER_B = '00000000-0000-4000-8000-00000000000b';
