import { describe, expect, it } from 'vitest';
import { bearerToken, buildRows, hashToken, median5, moisturePct, parseIngestBody } from '@/lib/ingest';

const IngestBody = { safeParse: parseIngestBody };

const device = { id: 'dev-1', moisture_raw_dry: 3000, moisture_raw_wet: 1200 };
const now = new Date('2026-11-28T08:30:00Z');
const at = (sec: number) => new Date(now.getTime() + sec * 1000).toISOString();

describe('calibration (6.1)', () => {
  it('maps raw ADC to % (lower raw = wetter) and clamps', () => {
    expect(moisturePct(3000, 3000, 1200)).toBe(0);
    expect(moisturePct(1200, 3000, 1200)).toBe(100);
    expect(moisturePct(2100, 3000, 1200)).toBe(50);
    expect(moisturePct(1840, 3000, 1200)).toBe(64.4);
    expect(moisturePct(3300, 3000, 1200)).toBe(0);
    expect(moisturePct(900, 3000, 1200)).toBe(100);
  });
  it('is null until the probe is calibrated', () => {
    expect(moisturePct(1840, null, 1200)).toBeNull();
    expect(moisturePct(1840, 1200, 1200)).toBeNull();
  });
  it('smooths with a 5-reading median', () => {
    expect(median5([10, 50, 31, 30, 29, 33])).toBe(31);
    expect(median5([30, null, 32])).toBe(31);
    expect(median5([])).toBeNull();
  });
});

describe('payload', () => {
  const one = { taken_at: '2026-11-28T08:30:00Z', moisture_raw: 1840, soil_temp_c: 23.9, air_temp_c: 27.1, air_rh: 58.2, lux: 3204, rssi: -61, fw: '0.3.0' };
  it('accepts the firmware example and batches of up to 60', () => {
    expect(IngestBody.safeParse(one).success).toBe(true);
    expect(IngestBody.safeParse({ batch: Array(60).fill(one) }).success).toBe(true);
  });
  it('rejects oversized or empty batches and wrong types', () => {
    expect(IngestBody.safeParse({ batch: Array(61).fill(one) }).success).toBe(false);
    expect(IngestBody.safeParse({ batch: [] }).success).toBe(false);
    expect(IngestBody.safeParse({ moisture_raw: 'wet' }).success).toBe(false);
    expect(IngestBody.safeParse({ taken_at: 'yesterday' }).success).toBe(false);
    expect(IngestBody.safeParse({ taken_at: '2026-11-28T08:30:00Z' }).success).toBe(false); // no sensor values
    expect(IngestBody.safeParse({ batch: [one], extra: 1 }).success).toBe(false);
  });
  it('reads bearer tokens and hashes them', () => {
    expect(bearerToken('Bearer abcdefghijklmnop1234')).toBe('abcdefghijklmnop1234');
    expect(bearerToken('bearer   abcdefghijklmnop1234 ')).toBe('abcdefghijklmnop1234');
    expect(bearerToken('Bearer short')).toBeNull();
    expect(bearerToken('Basic abcdefghijklmnop1234')).toBeNull();
    expect(bearerToken(null)).toBeNull();
    expect(hashToken('x')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('cleaning (6.1)', () => {
  it('drops impossible values but keeps the rest of the reading', () => {
    const { rows, dropped } = buildRows(device, [{ taken_at: at(0), moisture_raw: 2100, lux: -3, air_rh: 104, air_temp_c: 27, soil_temp_c: -127 }], null, now);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ moisture_pct: 50, lux: null, air_rh: null, air_temp_c: 27, soil_temp_c: null });
    expect(dropped.map((d) => d.field).sort()).toEqual(['air_rh', 'lux', 'soil_temp_c']);
  });
  it('treats the DS18B20 power-on value 85.0 as an error', () => {
    expect(buildRows(device, [{ taken_at: at(0), soil_temp_c: 85 }], null, now).rows[0].soil_temp_c).toBeNull();
    expect(buildRows(device, [{ taken_at: at(0), soil_temp_c: 24.5 }], null, now).rows[0].soil_temp_c).toBe(24.5);
  });
  it('drops a moisture fall of more than 40 points within a minute, keeps a big rise (a watering)', () => {
    const prev = { taken_at: at(-30), moisture_pct: 60 };
    expect(buildRows(device, [{ taken_at: at(0), moisture_raw: 2820 }], prev, now).rows[0].moisture_pct).toBeNull();
    expect(buildRows(device, [{ taken_at: at(0), moisture_raw: 1300 }], { ...prev, moisture_pct: 12 }, now).rows[0].moisture_pct).toBe(94.4);
    // the same fall spread over 10 minutes is kept
    expect(buildRows(device, [{ taken_at: at(600), moisture_raw: 2820 }], prev, new Date(now.getTime() + 600_000)).rows[0].moisture_pct).toBe(10);
  });
  it('applies the fall rule inside a batch, in time order', () => {
    const { rows } = buildRows(device, [
      { taken_at: at(20), moisture_raw: 2820 }, // 10%, 20 s after 60%: dropped
      { taken_at: at(0), moisture_raw: 1920 },  // 60%
    ], null, now);
    expect(rows.map((r) => r.moisture_pct)).toEqual([60, null]);
  });
  it('drops readings timed far in the future or over two days old; a missing time means now', () => {
    const { rows, dropped } = buildRows(device, [{ taken_at: at(3600), lux: 1 }, { taken_at: at(-3 * 86400), lux: 1 }, { moisture_raw: 2100 }], null, now);
    expect(rows).toHaveLength(1);
    expect(rows[0].taken_at).toBe(now.toISOString());
    expect(dropped.filter((d) => d.field === 'taken_at')).toHaveLength(2);
  });
});
