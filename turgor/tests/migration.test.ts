// The migration runs on real Postgres, and Row Level Security keeps every user to their own rows.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asAnon, asUser, freshDb, USER_A, USER_B } from './helpers/db';

let db: PGlite;
const ids: Record<string, string> = {};
const RLS = /row-level security/;

beforeAll(async () => {
  db = await freshDb();
  await db.query('insert into auth.users (id) values ($1), ($2)', [USER_A, USER_B]);
  await db.exec(`insert into species_profiles (pid, display_name, min_soil_moist, max_soil_moist) values ('ocimum tenuiflorum', 'Tulsi', 30, 55)`);
  for (const [who, uid] of [['a', USER_A], ['b', USER_B]] as const) {
    const d = await db.query<{ id: string }>(`insert into devices (owner_id, name, token_hash) values ($1, 'kit', $2) returning id`, [uid, `hash-${who}`]);
    ids[`dev_${who}`] = d.rows[0].id;
    const p = await db.query<{ id: string }>(`insert into plants (owner_id, device_id, name, species_pid) values ($1, $2, 'Tulsi', 'ocimum tenuiflorum') returning id`, [uid, d.rows[0].id]);
    ids[`plant_${who}`] = p.rows[0].id;
    await db.query(`insert into readings (device_id, taken_at, moisture_pct) values ($1, now(), 40)`, [d.rows[0].id]);
    await db.query(`insert into alerts (plant_id, kind, severity, message) values ($1, 'water_soon', 'warn', 'Water Tulsi this evening.')`, [p.rows[0].id]);
  }
});

describe('schema', () => {
  it('creates every table (PLAN.md section 4, plus push subscriptions), all with RLS on', async () => {
    const r = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname`);
    expect(r.rows.map((x) => x.relname)).toEqual(['alerts', 'devices', 'doctor_messages', 'leaf_scans', 'plants', 'push_subscriptions', 'readings', 'species_profiles', 'waterings']);
    expect(r.rows.every((x) => x.relrowsecurity)).toBe(true);
  });
  it('publishes readings and alerts for realtime', async () => {
    const r = await db.query<{ tablename: string }>(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`);
    expect(r.rows.map((x) => x.tablename)).toEqual(['alerts', 'readings']);
  });
  it('rejects a duplicate reading for the same device and time', async () => {
    await expect(db.query(`insert into readings (device_id, taken_at) values ($1, '2026-01-01T00:00:00Z'), ($1, '2026-01-01T00:00:00Z')`, [ids.dev_a])).rejects.toThrow(/duplicate/);
  });
});

describe('row level security', () => {
  it('each user sees only their own devices, plants, readings and alerts', async () => {
    for (const [uid, me] of [[USER_A, 'a'], [USER_B, 'b']] as const) {
      await asUser(db, uid, async (tx) => {
        const devs = await tx.query<{ id: string }>('select id from devices');
        const plants = await tx.query<{ id: string }>('select id from plants');
        const reads = await tx.query<{ device_id: string }>('select device_id from readings');
        const alerts = await tx.query<{ plant_id: string }>('select plant_id from alerts');
        expect(devs.rows.map((r) => r.id)).toEqual([ids[`dev_${me}`]]);
        expect(plants.rows.map((r) => r.id)).toEqual([ids[`plant_${me}`]]);
        expect(new Set(reads.rows.map((r) => r.device_id))).toEqual(new Set([ids[`dev_${me}`]]));
        expect(alerts.rows.map((r) => r.plant_id)).toEqual([ids[`plant_${me}`]]);
      });
    }
  });
  it('signed-in users cannot write readings or alerts (only the server can)', async () => {
    await expect(asUser(db, USER_A, (tx) => tx.query(`insert into readings (device_id, taken_at) values ($1, now())`, [ids.dev_a]))).rejects.toThrow(RLS);
    await expect(asUser(db, USER_A, (tx) => tx.query(`insert into alerts (plant_id, message) values ($1, 'x')`, [ids.plant_a]))).rejects.toThrow(RLS);
  });
  it('a user can log a manual watering on their own plant only', async () => {
    await asUser(db, USER_A, (tx) => tx.query(`insert into waterings (plant_id, at, source) values ($1, now(), 'manual')`, [ids.plant_a]));
    await expect(asUser(db, USER_A, (tx) => tx.query(`insert into waterings (plant_id, at, source) values ($1, now(), 'manual')`, [ids.plant_b]))).rejects.toThrow(RLS);
    await expect(asUser(db, USER_A, (tx) => tx.query(`insert into waterings (plant_id, at, source) values ($1, now(), 'detected')`, [ids.plant_a]))).rejects.toThrow(RLS);
  });
  it("a user cannot attach someone else's device to their plant, or hand a plant to another owner", async () => {
    await expect(asUser(db, USER_A, (tx) => tx.query(`update plants set device_id = $1 where id = $2`, [ids.dev_b, ids.plant_a]))).rejects.toThrow(RLS);
    await expect(asUser(db, USER_A, (tx) => tx.query(`update plants set owner_id = $1 where id = $2`, [USER_B, ids.plant_a]))).rejects.toThrow(RLS);
  });
  it("a user cannot change another user's device", async () => {
    const r = await asUser(db, USER_A, (tx) => tx.query(`update devices set name = 'mine now' where id = $1 returning id`, [ids.dev_b]));
    expect(r.rows).toHaveLength(0);
  });
  it('species ranges are readable but not writable by users', async () => {
    const r = await asUser(db, USER_A, (tx) => tx.query<{ pid: string }>('select pid from species_profiles'));
    expect(r.rows).toHaveLength(1);
    await expect(asUser(db, USER_A, (tx) => tx.query(`insert into species_profiles (pid) values ('x')`))).rejects.toThrow(RLS);
  });
  it('anonymous visitors cannot read any table', async () => {
    await expect(asAnon(db, (tx) => tx.query('select * from readings'))).rejects.toThrow(/permission denied/);
    await expect(asAnon(db, (tx) => tx.query('select * from devices'))).rejects.toThrow(/permission denied/);
  });
});
