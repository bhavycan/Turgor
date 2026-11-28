import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, freshDb, USER_A, USER_B } from './helpers/db';
import { fillSeries, plantStatus } from '@/lib/plant-status';
import { HOUR, MIN, sunLux } from './helpers/series';

const tulsi = { min_soil_moist: 30, max_soil_moist: 55, min_light_lux: 2500, max_light_lux: 9000, min_temp: 18, max_temp: 35, min_env_humid: 40, max_env_humid: 80 };
const now = Date.parse('2026-11-28T12:00:00Z');

describe('plant status', () => {
  const recent = Array.from({ length: 26 * 12 }, (_, i) => {
    const t = now - i * 5 * MIN;
    return { t, moisture: 34 + i * 0.01, airTemp: 27, rh: 58, lux: sunLux(t, 9000), soilTemp: 24 };
  });
  const moisture = Array.from({ length: 20 * 4 }, (_, i) => ({ t: now - (80 - i) * 15 * MIN, m: 48 - i * 0.18 }));

  it('uses species lines, 1-hour medians, a 24-hour DLI and the forecast', () => {
    const s = plantStatus({ dryLine: null, wetLine: null, species: tulsi, recent, moisture, now });
    expect(s.lines).toEqual({ dry: 30, wet: 55 });
    expect(s.now.moisture).toBeCloseTo(34.06, 1);
    expect(s.dli24h).toBeGreaterThan(3);
    expect(s.health.score).toBe(100);
    expect(s.forecast.status).toBe('ok');
    // droop = (wet − m) / (wet − wilt line), wilt line = 0.4 × dry line = 12
    expect(s.droop).toBeCloseTo((55 - s.now.moisture!) / (55 - 12), 6);
  });

  it('plant overrides win over species lines; no data means no penalties', () => {
    const s = plantStatus({ dryLine: 25, wetLine: 50, species: tulsi, recent: [], moisture: [], now });
    expect(s.lines).toEqual({ dry: 25, wet: 50 });
    expect(s.health.score).toBe(100);
    expect(s.forecast.status).toBe('learning');
    expect(s.lastReadingAt).toBeNull();
  });

  it('fills chart series to a fixed length so lines can morph', () => {
    expect(fillSeries([{ bucket: 2, moisture: 40 }, { bucket: 5, moisture: 38 }], 7)).toEqual([null, null, 40, 40, 40, 38, 38]);
    expect(fillSeries([], 3)).toEqual([null, null, null]);
  });
});

describe('series SQL helpers respect RLS', () => {
  let db: PGlite;
  const dev: Record<string, string> = {};
  beforeAll(async () => {
    db = await freshDb();
    await db.query('insert into auth.users (id) values ($1), ($2)', [USER_A, USER_B]);
    for (const [k, u] of [['a', USER_A], ['b', USER_B]] as const) {
      dev[k] = (await db.query<{ id: string }>(`insert into devices (owner_id, name, token_hash) values ($1, 'kit', $2) returning id`, [u, `h-${k}`])).rows[0].id;
      for (let i = 0; i < 24; i++) await db.query('insert into readings (device_id, taken_at, moisture_pct) values ($1, $2, $3)', [dev[k], new Date(now - i * HOUR).toISOString(), 40 - i * 0.5]);
    }
  });

  it('moisture_series buckets readings and only returns your own devices', async () => {
    const since = new Date(now - 24 * HOUR).toISOString(), until = new Date(now + 1).toISOString();
    const r = await asUser(db, USER_A, (tx) => tx.query<{ device_id: string; bucket: number; moisture: string }>(
      'select * from moisture_series($1::uuid[], $2, $3, 6)', [[dev.a, dev.b], since, until]));
    expect(new Set(r.rows.map((x) => x.device_id))).toEqual(new Set([dev.a]));
    expect(r.rows.map((x) => x.bucket)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(Number(r.rows[5].moisture)).toBeGreaterThan(Number(r.rows[0].moisture));
  });

  it('latest_readings returns the newest row per device, yours only', async () => {
    const r = await asUser(db, USER_B, (tx) => tx.query<{ device_id: string; moisture_pct: string }>('select * from latest_readings($1::uuid[])', [[dev.a, dev.b]]));
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].device_id).toBe(dev.b);
    expect(Number(r.rows[0].moisture_pct)).toBe(40);
  });
});
