import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, freshDb, USER_A, USER_B } from './helpers/db';

// web-push and the Supabase admin client are mocked; the logic around them is what's under test.
const sent: { endpoint: string; payload: unknown }[] = [];
const gone = new Set<string>();
vi.mock('web-push', () => ({
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(async (sub: { endpoint: string }, payload: string) => {
    if (gone.has(sub.endpoint)) throw Object.assign(new Error('gone'), { statusCode: 410 });
    sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
  }),
}));
const deleted: number[] = [];
const fake = {
  plants: [{ id: 'p1', name: 'Tulsi', owner_id: 'u1' }, { id: 'p2', name: 'Aloe', owner_id: 'u2' }],
  subs: [
    { id: 1, owner_id: 'u1', endpoint: 'https://push.example/a', p256dh: 'k', auth: 'a' },
    { id: 2, owner_id: 'u1', endpoint: 'https://push.example/old', p256dh: 'k', auth: 'a' },
    { id: 3, owner_id: 'u2', endpoint: 'https://push.example/b', p256dh: 'k', auth: 'a' },
  ],
};
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({ in: async (_c: string, ids: string[]) => ({ data: table === 'plants' ? fake.plants.filter((p) => ids.includes(p.id)) : fake.subs.filter((s) => ids.includes(s.owner_id)) }) }),
      delete: () => ({ eq: async (_c: string, id: number) => { deleted.push(id); return {}; } }),
    }),
  }),
}));
process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public';
process.env.VAPID_PRIVATE_KEY = 'test-private';
const { pushAlerts, toPushMessage } = await import('@/lib/push');

beforeEach(() => { sent.length = 0; deleted.length = 0; gone.clear(); });

describe('alert notifications', () => {
  it('only urgent and warning alerts notify; info stays in the app', () => {
    expect(toPushMessage({ plantId: 'p1', kind: 'low_light', severity: 'info', message: 'x' }, 'Tulsi')).toBeNull();
    expect(toPushMessage({ plantId: 'p1', kind: 'water_now', severity: 'urgent', message: 'Water Tulsi now. Soil is at 29%.' }, 'Tulsi')).toEqual({
      title: 'Tulsi', body: 'Water Tulsi now. Soil is at 29%.', url: '/app/plants/p1', tag: 'p1:water_now', urgent: true,
    });
  });

  it('sends to every phone of the plant owner, and only theirs', async () => {
    const r = await pushAlerts([{ plantId: 'p1', kind: 'water_now', severity: 'urgent', message: 'Water Tulsi now. Soil is at 29%.' }]);
    expect(r.sent).toBe(2);
    expect(sent.map((s) => s.endpoint).sort()).toEqual(['https://push.example/a', 'https://push.example/old']);
    expect(sent[0].payload).toMatchObject({ title: 'Tulsi', url: '/app/plants/p1', urgent: true });
  });

  it('forgets phones that unsubscribed (410 Gone)', async () => {
    gone.add('https://push.example/old');
    const r = await pushAlerts([{ plantId: 'p1', kind: 'sensor_offline', severity: 'warn', message: 'Your kit stopped sending readings at 7:50 pm. Check power and Wi-Fi.' }]);
    expect(r).toEqual({ sent: 1, removed: 1 });
    expect(deleted).toEqual([2]);
  });

  it('does nothing for no alerts or info-only alerts', async () => {
    expect(await pushAlerts([])).toEqual({ sent: 0, removed: 0 });
    expect((await pushAlerts([{ plantId: 'p2', kind: 'low_light', severity: 'info', message: 'x' }])).sent).toBe(0);
  });
});

describe('push_subscriptions policy', () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await freshDb();
    await db.query('insert into auth.users (id) values ($1), ($2)', [USER_A, USER_B]);
  });
  it('each user saves and sees only their own phones', async () => {
    await asUser(db, USER_A, (tx) => tx.query(`insert into push_subscriptions (endpoint, p256dh, auth) values ('https://p/a', 'k', 'a')`));
    await asUser(db, USER_B, (tx) => tx.query(`insert into push_subscriptions (endpoint, p256dh, auth) values ('https://p/b', 'k', 'a')`));
    const a = await asUser(db, USER_A, (tx) => tx.query<{ endpoint: string }>('select endpoint from push_subscriptions'));
    expect(a.rows.map((r) => r.endpoint)).toEqual(['https://p/a']);
    await expect(asUser(db, USER_A, (tx) => tx.query(`insert into push_subscriptions (owner_id, endpoint, p256dh, auth) values ($1, 'https://p/x', 'k', 'a')`, [USER_B]))).rejects.toThrow(/row-level security/);
  });
});
