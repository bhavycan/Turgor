import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { asUser, freshDb, USER_A, USER_B } from './helpers/db';
import { buildDoctorContext, inventedNumbers, istIso, sentenceCount, systemPrompt } from '@/lib/doctor';
import { plantStatus } from '@/lib/plant-status';

const now = Date.parse('2026-11-28T03:00:00Z'); // 08:30 IST
const tulsi = { min_soil_moist: 30, max_soil_moist: 55, min_light_lux: 2500, max_light_lux: 9000, min_temp: 18, max_temp: 35, min_env_humid: 40, max_env_humid: 80 };
const recent = Array.from({ length: 12 }, (_, i) => ({ t: now - i * 5 * 60_000, moisture: 31, airTemp: 27.1, rh: 58, lux: 3200, soilTemp: 23.9 }));
const moisture = Array.from({ length: 40 }, (_, i) => ({ t: now - (40 - i) * 15 * 60_000, m: 38 - i * 0.18 }));

function context() {
  return buildDoctorContext({
    plant: { name: 'Tulsi', species: 'Ocimum tenuiflorum', location: 'Balcony, east window' },
    status: plantStatus({ dryLine: null, wetLine: null, species: tulsi, recent, moisture, now }),
    last7: { moistureMin: 29.2, moistureMax: 64.4, waterings: [Date.parse('2026-11-23T12:40:00Z')] },
    latestScan: { created_at: '2026-11-24T05:00:00Z', disease_label: 'healthy', confidence: 0.91 },
    openAlerts: ['water_soon'],
    now,
  });
}

describe('doctor context (6.7)', () => {
  it('has the shape from the plan, built from the plant\'s own data, rounded', () => {
    const c = context();
    expect(c.plant).toEqual({ name: 'Tulsi', species: 'Ocimum tenuiflorum', location: 'Balcony, east window' });
    expect(c.species_range).toEqual({ soil_moist: [30, 55], light_lux: [2500, 9000], temp: [18, 35], humidity: [40, 80] });
    expect(c.now).toMatchObject({ moisture: 31, air_temp: 27.1, rh: 58, lux: 3200, soil_temp: 23.9, time: '2026-11-28T08:30+05:30' });
    expect(c.last_7_days).toMatchObject({ moisture_min: 29, moisture_max: 64, waterings: ['2026-11-23T18:10+05:30'] });
    expect(c.latest_leaf_scan).toEqual({ date: '2026-11-24T10:30+05:30', result: 'healthy', confidence: 0.91 });
    expect(c.open_alerts).toEqual(['water_soon']);
    expect(c.forecast).toHaveProperty('dry_line_at');
    expect(c.health.score).toBeLessThanOrEqual(100);
  });

  it('puts every rule from the plan in the system prompt, with the data', () => {
    const p = systemPrompt(context());
    expect(p).toMatch(/2 to 4 short sentences/);
    expect(p).toMatch(/Use only the numbers in the data/);
    expect(p).toMatch(/one clear action first, then the reason/);
    expect(p).toMatch(/Never diagnose a disease[\s\S]*suggest a leaf scan/);
    expect(p).toMatch(/same language as the user's latest message/);
    expect(p).toContain('"name":"Tulsi"');
  });

  it('spots invented numbers and counts sentences (used by the 20-question eval)', () => {
    const c = context();
    expect(inventedNumbers('Water Tulsi this evening. Soil is at 31% and the dry line is 30%.', c)).toEqual([]);
    expect(inventedNumbers('Soil is at 27%, so water 250 ml.', c)).toEqual([27, 250]);
    expect(inventedNumbers('Light should be between 2,500 and 9000 lux; humidity 40 to 80%.', c)).toEqual([]);
    expect(inventedNumbers('You last watered it at 6:10 pm (18:10).', c)).toEqual([]);
    expect(inventedNumbers('Water it at 7:45.', c)).toEqual([7.45]);
    expect(sentenceCount('Water it today. The soil is at 31%. It dries fast here.')).toBe(3);
    expect(sentenceCount('आज पानी दें। मिट्टी 31% पर है।')).toBe(2);
    expect(istIso(Date.parse('2026-11-28T13:30:00Z'))).toBe('2026-11-28T19:00+05:30');
  });
});

describe('doctor_messages policy', () => {
  let db: PGlite;
  let plantA = '';
  beforeAll(async () => {
    db = await freshDb();
    await db.query('insert into auth.users (id) values ($1), ($2)', [USER_A, USER_B]);
    plantA = (await db.query<{ id: string }>(`insert into plants (owner_id, name) values ($1, 'Tulsi') returning id`, [USER_A])).rows[0].id;
  });
  it('lets a user ask about their own plant', async () => {
    await asUser(db, USER_A, (tx) => tx.query(`insert into doctor_messages (plant_id, role, content) values ($1, 'user', 'When should I water?')`, [plantA]));
  });
  it('never lets a user write the doctor\'s answer, or ask about someone else\'s plant', async () => {
    await expect(asUser(db, USER_A, (tx) => tx.query(`insert into doctor_messages (plant_id, role, content) values ($1, 'assistant', 'fake')`, [plantA]))).rejects.toThrow(/row-level security/);
    await expect(asUser(db, USER_B, (tx) => tx.query(`insert into doctor_messages (plant_id, role, content) values ($1, 'user', 'hi')`, [plantA]))).rejects.toThrow(/row-level security/);
  });
});
