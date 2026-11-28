// POST /api/ingest end to end against real Postgres: token check, validation, calibration, storage.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDb, pgStore, USER_A } from './helpers/db';
import { hashToken } from '@/lib/ingest';
import type { Store } from '@/lib/ingest-store';

const state: { store: Store | null } = { store: null };
vi.mock('@/lib/ingest-store', () => ({ getIngestStore: () => state.store }));
const { POST } = await import('@/app/api/ingest/route');

const TOKEN = 'tg_dev_7f3c2a9e41b84d0c';
let db: PGlite;
let deviceId = '';

const post = (body: unknown, token: string | null = TOKEN) =>
  POST(new Request('http://localhost/api/ingest', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }));

beforeAll(async () => {
  db = await freshDb();
  await db.query('insert into auth.users (id) values ($1)', [USER_A]);
  const r = await db.query<{ id: string }>(
    `insert into devices (owner_id, name, token_hash, moisture_raw_dry, moisture_raw_wet) values ($1, 'Balcony kit', $2, 3000, 1200) returning id`,
    [USER_A, hashToken(TOKEN)]);
  deviceId = r.rows[0].id;
});
beforeEach(() => { state.store = pgStore(db); });

describe('POST /api/ingest', () => {
  it('rejects a missing token with 401', async () => {
    expect((await post({ moisture_raw: 1840 }, null)).status).toBe(401);
  });
  it('rejects an unknown token with 401 and stores nothing', async () => {
    const res = await post({ moisture_raw: 1840 }, 'tg_dev_wrongwrongwrong');
    expect(res.status).toBe(401);
    expect((await db.query('select 1 from readings')).rows).toHaveLength(0);
  });
  it('stores a valid reading with calibrated moisture and updates the device', async () => {
    const taken = new Date(Date.now() - 1000).toISOString();
    const res = await post({ taken_at: taken, moisture_raw: 1840, soil_temp_c: 23.9, air_temp_c: 27.1, air_rh: 58.2, lux: 3204, rssi: -61, fw: '0.3.0' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, received: 1, inserted: 1, duplicates: 0, dropped: [] });
    const row = (await db.query<{ moisture_pct: string; lux: string }>('select moisture_pct, lux from readings where device_id = $1', [deviceId])).rows[0];
    expect(Number(row.moisture_pct)).toBe(64.4);
    expect(Number(row.lux)).toBe(3204);
    const dev = (await db.query<{ last_seen_at: Date | null; fw_version: string }>('select last_seen_at, fw_version from devices where id = $1', [deviceId])).rows[0];
    expect(dev.fw_version).toBe('0.3.0');
    expect(Date.now() - dev.last_seen_at!.getTime()).toBeLessThan(10_000);
  });
  it('accepts a batch and ignores readings it already has (re-sent after a Wi-Fi drop)', async () => {
    const t = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    const batch = [{ taken_at: t(30), moisture_raw: 1900 }, { taken_at: t(25), moisture_raw: 1910 }, { taken_at: t(20), moisture_raw: 1925 }];
    expect(await (await post({ batch })).json()).toMatchObject({ received: 3, inserted: 3, duplicates: 0 });
    expect(await (await post({ batch })).json()).toMatchObject({ received: 3, inserted: 0, duplicates: 3 });
  });
  it('reports dropped values instead of storing them', async () => {
    const res = await (await post({ taken_at: new Date().toISOString(), moisture_raw: 1840, lux: -5, soil_temp_c: -127 })).json();
    expect(res.inserted).toBe(1);
    expect(res.dropped.map((d: { field: string }) => d.field).sort()).toEqual(['lux', 'soil_temp_c']);
  });
  it('rejects invalid JSON and invalid readings with 400', async () => {
    expect((await post('{not json')).status).toBe(400);
    const bad = await post({ moisture_raw: 'very wet' });
    expect(bad.status).toBe(400);
    expect((await bad.json()).issues.join(' ')).toMatch(/moisture_raw/);
    expect((await post({ batch: [] })).status).toBe(400);
    const big = await post({ batch: Array(61).fill({ moisture_raw: 1840 }) });
    expect(big.status).toBe(400);
    expect((await big.json()).issues.join(' ')).toMatch(/batch/);
  });
  it('answers 503 when Supabase is not configured', async () => {
    state.store = null;
    expect((await post({ moisture_raw: 1840 })).status).toBe(503);
  });
});
