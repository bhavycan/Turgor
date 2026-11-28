// Phase 5 "Done when": a replayed day produces the right alerts.
// Two and a quarter days of a tulsi pot, a reading every 5 minutes, posted through the real
// /api/ingest route into Postgres, with the rules engine running on every post.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDb, pgStore, USER_A } from './helpers/db';
import { hashToken } from '@/lib/ingest';
import type { Store } from '@/lib/ingest-store';
import { HOUR, MIN, rng, sunLux } from './helpers/series';

const state: { store: Store | null } = { store: null };
vi.mock('@/lib/ingest-store', () => ({ getIngestStore: () => state.store }));
const { POST } = await import('@/app/api/ingest/route');

const TOKEN = 'tg_replay_token_0123456789';
const RAW_DRY = 3000, RAW_WET = 1200;
const t0 = Date.parse('2026-11-25T12:00:00Z'); // 17:30 IST
let db: PGlite;
let plantId = '';
type Alert = { kind: string; message: string; opened_at: Date; cleared_at: Date | null };
let alerts: Alert[] = [];
let waterings: { at: Date; source: string; moisture_before: string; moisture_after: string }[] = [];
let firstWaterNow = 0, finalPour = 0;

beforeAll(async () => {
  db = await freshDb();
  state.store = pgStore(db);
  await db.query('insert into auth.users (id) values ($1)', [USER_A]);
  await db.exec(`insert into species_profiles (pid, display_name, min_soil_moist, max_soil_moist, min_light_lux, max_light_lux, min_temp, max_temp, min_env_humid, max_env_humid)
                 values ('ocimum tenuiflorum', 'Tulsi', 30, 55, 2500, 9000, 18, 35, 40, 80)`);
  const d = await db.query<{ id: string }>(`insert into devices (owner_id, name, token_hash, moisture_raw_dry, moisture_raw_wet) values ($1, 'kit', $2, $3, $4) returning id`, [USER_A, hashToken(TOKEN), RAW_DRY, RAW_WET]);
  const p = await db.query<{ id: string }>(`insert into plants (owner_id, device_id, name, species_pid) values ($1, $2, 'Tulsi', 'ocimum tenuiflorum') returning id`, [USER_A, d.rows[0].id]);
  plantId = p.rows[0].id;

  vi.useFakeTimers({ toFake: ['Date'] });
  const r = rng(9);
  let m = 33;                   // a little dry when the replay starts
  let pouring = 0;
  for (let i = 0; i <= 54 * 12; i++) {
    const t = t0 + i * 5 * MIN;
    const localH = ((t + 5.5 * HOUR) / HOUR) % 24;
    if (i >= 6 && i < 9) m += 7.4;                     // 18:00 IST: watered up to ~55%
    if (firstWaterNow && !finalPour && t >= firstWaterNow + 3 * HOUR) { finalPour = t; pouring = 3; }
    if (pouring > 0) { m += 8; pouring--; }             // the owner waters it 3 hours after the alert
    const k = localH > 7 && localH < 18 ? 0.021 : 0.011; // dries faster by day
    m = 8 + (m - 8) * Math.exp(-k * (5 / 60));
    const shown = m + (r() * 1.4 - 0.7);
    const raw = Math.round(RAW_DRY - (shown / 100) * (RAW_DRY - RAW_WET));

    vi.setSystemTime(t + 2000);
    const res = await POST(new Request('http://x/api/ingest', {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ taken_at: new Date(t).toISOString(), moisture_raw: raw, air_temp_c: 27 + Math.sin(localH / 24 * 2 * Math.PI) * 2, air_rh: 58, lux: sunLux(t, 9000), soil_temp_c: 24 }),
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    if (body.engine?.[0]?.opened?.includes('water_now') && !firstWaterNow) firstWaterNow = t;
    if (finalPour && t > finalPour + 2 * HOUR) break;
  }
  vi.useRealTimers();

  alerts = (await db.query<Alert>('select kind, message, opened_at, cleared_at from alerts where plant_id = $1 order by opened_at', [plantId])).rows;
  waterings = (await db.query<typeof waterings[number]>('select at, source, moisture_before, moisture_after from waterings where plant_id = $1 order by at', [plantId])).rows;
  console.log('alerts:', alerts.map((a) => `${a.kind} ${a.opened_at.toISOString()} → ${a.cleared_at?.toISOString() ?? 'open'} | ${a.message}`));
  console.log('waterings:', waterings.map((w) => `${w.at.toISOString()} ${w.moisture_before}→${w.moisture_after}`));
}, 300_000);

afterAll(() => vi.useRealTimers());

describe('replayed days through ingest + rules', () => {
  it('detects both waterings and nothing else', () => {
    expect(waterings).toHaveLength(2);
    expect(waterings.every((w) => w.source === 'detected')).toBe(true);
    expect(Math.abs(waterings[0].at.getTime() - (t0 + 30 * MIN))).toBeLessThan(20 * MIN);
    expect(Math.abs(waterings[1].at.getTime() - finalPour)).toBeLessThan(20 * MIN);
  });

  it('warns "water soon" first, then "water now", each exactly once (no flicker)', () => {
    const soon = alerts.filter((a) => a.kind === 'water_soon');
    const nowA = alerts.filter((a) => a.kind === 'water_now');
    expect(soon).toHaveLength(1);
    expect(nowA).toHaveLength(1);
    expect(soon[0].opened_at.getTime()).toBeLessThan(nowA[0].opened_at.getTime());
    const lead = (nowA[0].opened_at.getTime() - soon[0].opened_at.getTime()) / HOUR;
    expect(lead).toBeGreaterThan(3);
    expect(lead).toBeLessThan(16);
    expect(soon[0].message).toMatch(/^Water Tulsi this evening\. Soil is at \d+% and falling about \d+% a day\.$/);
    expect(nowA[0].message).toMatch(/^Water Tulsi now\. Soil is at (29|30)%\.$/);
  });

  it('clears "water soon" when "water now" opens, and "water now" after the watering', () => {
    const soon = alerts.find((a) => a.kind === 'water_soon')!;
    const nowA = alerts.find((a) => a.kind === 'water_now')!;
    expect(soon.cleared_at?.getTime()).toBe(nowA.opened_at.getTime());
    expect(nowA.cleared_at).not.toBeNull();
    const clearLag = (nowA.cleared_at!.getTime() - finalPour) / MIN;
    expect(clearLag).toBeGreaterThanOrEqual(0);
    expect(clearLag).toBeLessThan(75); // within the 1-hour median window
  });

  it('raises nothing else on a healthy, well-lit, mild pot', () => {
    expect(new Set(alerts.map((a) => a.kind))).toEqual(new Set(['water_soon', 'water_now']));
    expect(alerts.filter((a) => !a.cleared_at)).toHaveLength(0);
  });
});
