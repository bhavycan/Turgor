// Device ingest: validate, calibrate and clean readings (PLAN.md sections 5 and 6.1).
// Pure functions only; storage lives in lib/ingest-store.ts.
import { createHash } from 'node:crypto';
import { z } from 'zod';

// ---------------------------------------------------------------- payload

const num = z.number().nullable().optional();

const SENSORS = ['moisture_raw', 'soil_temp_c', 'air_temp_c', 'air_rh', 'lux'] as const;

export const ReadingIn = z.object({
  /** UTC timestamp from the ESP32's NTP-synced clock. Missing = server time (clock not synced yet). */
  taken_at: z.iso.datetime({ offset: true }).optional(),
  moisture_raw: z.number().int().nullable().optional(),
  soil_temp_c: num,
  air_temp_c: num,
  air_rh: num,
  lux: num,
  rssi: z.number().int().nullable().optional(),
  battery_v: num,
  fw: z.string().max(32).optional(),
}).refine((r) => SENSORS.some((k) => r[k] != null), { message: 'A reading needs at least one sensor value.' });
export type ReadingIn = z.infer<typeof ReadingIn>;

const Batch = z.object({ batch: z.array(ReadingIn).min(1).max(60) }).strict();
export type IngestBody = ReadingIn | z.infer<typeof Batch>;

/**
 * One reading, or `{ "batch": [...] }` with up to 60 readings sent after a Wi-Fi drop.
 * Chosen by shape, so a bad batch is reported as a bad batch (not as a strange single reading).
 */
export function parseIngestBody(raw: unknown) {
  const isBatch = !!raw && typeof raw === 'object' && 'batch' in raw;
  return isBatch ? Batch.safeParse(raw) : ReadingIn.safeParse(raw);
}

export const asReadings = (body: IngestBody): ReadingIn[] => ('batch' in body ? body.batch : [body]);

// ---------------------------------------------------------------- tokens

export const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');

export function bearerToken(header: string | null) {
  const m = header?.match(/^Bearer\s+(\S{16,256})\s*$/i);
  return m ? m[1] : null;
}

// ---------------------------------------------------------------- calibration (6.1)

const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * moisture_pct = clamp((raw_dry − raw) / (raw_dry − raw_wet) × 100, 0, 100).
 * The capacitive probe reads lower when wetter. Null until the device is calibrated.
 */
export function moisturePct(raw: number | null | undefined, rawDry: number | null, rawWet: number | null) {
  if (raw == null || rawDry == null || rawWet == null || rawDry === rawWet) return null;
  const pct = ((rawDry - raw) / (rawDry - rawWet)) * 100;
  return round1(Math.min(100, Math.max(0, pct)));
}

/** Median of the last five values, for smoothing what the UI shows (6.1). */
export function median5(values: (number | null | undefined)[]) {
  const v = values.slice(-5).filter((x): x is number => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

// ---------------------------------------------------------------- cleaning (6.1)

export type Device = { id: string; moisture_raw_dry: number | null; moisture_raw_wet: number | null };
export type PrevReading = { taken_at: string; moisture_pct: number | null } | null;
export type ReadingRow = {
  device_id: string;
  taken_at: string;
  moisture_raw: number | null;
  moisture_pct: number | null;
  soil_temp_c: number | null;
  air_temp_c: number | null;
  air_rh: number | null;
  lux: number | null;
  rssi: number | null;
  battery_v: number | null;
};
export type Dropped = { taken_at: string; field: string; reason: string };

const MAX_AGE_MS = 2 * 24 * 3600 * 1000;   // a buffered batch can be hours old, not days
const MAX_AHEAD_MS = 5 * 60 * 1000;        // small clock skew is fine
const MAX_DRY_STEP = 40;                    // % points
const DRY_STEP_WINDOW_MS = 60 * 1000;

/** Keeps a value only if it is a finite number inside [min, max]. */
function inRange(v: number | null | undefined, min: number, max: number) {
  return v != null && Number.isFinite(v) && v >= min && v <= max ? v : null;
}

/**
 * Turns validated payload readings into rows: calibrates moisture and drops impossible values.
 * Values that fail a check become null (the other sensors in that reading are kept); a reading
 * with an impossible timestamp is dropped entirely.
 *
 * Rules: lux < 0, RH outside 0–100, air temperature outside the AHT10's −40…85 °C, the DS18B20's
 * error codes (−127 = disconnected, 85.0 = power-on reset), raw ADC outside 0–4095, and a
 * moisture fall of more than 40 points within a minute (soil can't dry that fast; the probe was
 * pulled out or touched). A big *rise* is kept: that is what a watering looks like, and
 * watering detection (6.3) needs it.
 */
export function buildRows(device: Device, readings: ReadingIn[], prev: PrevReading, now = new Date()) {
  const rows: ReadingRow[] = [];
  const dropped: Dropped[] = [];
  const nowMs = now.getTime();
  const sorted = readings
    .map((r) => ({ r, t: r.taken_at ? new Date(r.taken_at) : now }))
    .sort((a, b) => a.t.getTime() - b.t.getTime());

  let last = prev ? { t: new Date(prev.taken_at).getTime(), m: prev.moisture_pct } : null;

  for (const { r, t } of sorted) {
    const iso = t.toISOString();
    const ms = t.getTime();
    if (ms > nowMs + MAX_AHEAD_MS || ms < nowMs - MAX_AGE_MS) {
      dropped.push({ taken_at: iso, field: 'taken_at', reason: 'timestamp out of range' });
      continue;
    }
    const drop = (field: string, reason: string) => { dropped.push({ taken_at: iso, field, reason }); return null; };

    const raw = r.moisture_raw == null ? null : inRange(r.moisture_raw, 0, 4095) ?? drop('moisture_raw', 'outside 0–4095');
    let pct = moisturePct(raw, device.moisture_raw_dry, device.moisture_raw_wet);
    if (pct != null && last?.m != null && ms - last.t <= DRY_STEP_WINDOW_MS && last.m - pct > MAX_DRY_STEP) {
      pct = drop('moisture_pct', `fell ${round1(last.m - pct)} points in under a minute`);
    }

    let soil = r.soil_temp_c ?? null;
    if (soil != null && (soil === -127 || soil === 85 || inRange(soil, -55, 125) == null)) soil = drop('soil_temp_c', 'DS18B20 error value');

    const row: ReadingRow = {
      device_id: device.id,
      taken_at: iso,
      moisture_raw: raw,
      moisture_pct: pct,
      soil_temp_c: soil,
      air_temp_c: r.air_temp_c == null ? null : inRange(r.air_temp_c, -40, 85) ?? drop('air_temp_c', 'outside −40…85 °C'),
      air_rh: r.air_rh == null ? null : inRange(r.air_rh, 0, 100) ?? drop('air_rh', 'outside 0–100%'),
      lux: r.lux == null ? null : inRange(r.lux, 0, 200_000) ?? drop('lux', 'negative or impossible'),
      rssi: r.rssi == null ? null : inRange(r.rssi, -127, 0) ?? drop('rssi', 'outside −127…0 dBm'),
      battery_v: r.battery_v == null ? null : inRange(r.battery_v, 0, 6) ?? drop('battery_v', 'outside 0–6 V'),
    };
    rows.push(row);
    if (pct != null) last = { t: ms, m: pct };
  }
  return { rows, dropped };
}

/** The newest firmware version mentioned in a payload, if any. */
export const firmwareOf = (readings: ReadingIn[]) => [...readings].reverse().find((r) => r.fw)?.fw;
