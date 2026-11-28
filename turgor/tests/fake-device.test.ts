// The fake kit, over real HTTP, into the real ingest route, into Postgres.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { PGlite } from '@electric-sql/pglite';
import { freshDb, pgStore, USER_A } from './helpers/db';
import { hashToken } from '@/lib/ingest';
import type { Store } from '@/lib/ingest-store';
import { createSimulator, post, RAW_DRY, RAW_WET } from '../scripts/fake-device';

const state: { store: Store | null } = { store: null };
vi.mock('@/lib/ingest-store', () => ({ getIngestStore: () => state.store }));
const { POST } = await import('@/app/api/ingest/route');

const TOKEN = 'tg_fake_device_test_token_123';
let db: PGlite;
let server: Server;
let base = '';

beforeAll(async () => {
  db = await freshDb();
  state.store = pgStore(db);
  await db.query('insert into auth.users (id) values ($1)', [USER_A]);
  await db.query(`insert into devices (owner_id, name, token_hash, moisture_raw_dry, moisture_raw_wet) values ($1, 'fake', $2, $3, $4)`,
    [USER_A, hashToken(TOKEN), RAW_DRY, RAW_WET]);
  // A minimal Node adapter around the Next route handler.
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const r = await POST(new Request(`http://x${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body: Buffer.concat(chunks) }));
    res.writeHead(r.status, { 'content-type': 'application/json' });
    res.end(await r.text());
  });
  await new Promise<void>((ok) => server.listen(0, ok));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

describe('scripts/fake-device.ts', () => {
  it('produces a drying curve with a watering every 10 minutes', () => {
    const sim = createSimulator();
    const t0 = Date.parse('2026-11-28T08:00:00Z');
    const ticks = Array.from({ length: 360 }, (_, i) => sim(new Date(t0 + i * 5000))); // 30 minutes at 5 s
    expect(ticks.filter((t) => t.watered)).toHaveLength(2); // at 10 and 20 minutes
    const beforeWater = ticks[119].moisture, afterWater = ticks[120].moisture;
    expect(ticks[0].moisture).toBeGreaterThan(48);
    expect(beforeWater).toBeLessThan(34);
    expect(afterWater - beforeWater).toBeGreaterThan(15);
    // raw ADC goes down as the soil gets wetter
    expect(ticks[120].reading.moisture_raw).toBeLessThan(ticks[119].reading.moisture_raw);
  });

  it('posts readings that land in the database, calibrated', async () => {
    const sim = createSimulator();
    const now = Date.now();
    for (let i = 0; i < 12; i++) {
      const r = await post(base, TOKEN, sim(new Date(now - (11 - i) * 5000)).reading);
      expect(r.status).toBe(200);
      expect(r.json?.inserted).toBe(1);
    }
    const rows = (await db.query<{ moisture_pct: string; lux: string; air_rh: string }>('select moisture_pct, lux, air_rh from readings order by taken_at')).rows;
    expect(rows).toHaveLength(12);
    for (const r of rows) {
      expect(Number(r.moisture_pct)).toBeGreaterThan(40);
      expect(Number(r.moisture_pct)).toBeLessThan(60);
      expect(Number(r.lux)).toBeGreaterThan(0);
    }
  });

  it('a batch after a Wi-Fi drop is stored once', async () => {
    const sim = createSimulator({ seed: 11 });
    const now = Date.now() - 3600_000;
    const batch = Array.from({ length: 20 }, (_, i) => sim(new Date(now + i * 60_000)).reading);
    expect((await post(base, TOKEN, { batch })).json).toMatchObject({ inserted: 20 });
    expect((await post(base, TOKEN, { batch })).json).toMatchObject({ inserted: 0, duplicates: 20 });
  });

  it('gets 401 with a wrong token', async () => {
    expect((await post(base, 'tg_not_a_real_token_000', createSimulator()(new Date()).reading)).status).toBe(401);
  });
});
