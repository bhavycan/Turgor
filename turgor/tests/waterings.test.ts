// 6.8: "Replay a recorded day with 2 waterings. Both found, no false ones."
import { describe, expect, it } from 'vitest';
import { detectWaterings } from '@/lib/waterings';
import { HOUR, MIN, rng } from './helpers/series';

const t0 = Date.parse('2026-11-28T00:30:00Z');

/** One day at 1-minute resolution: slow drying, ±1 point noise, a quick pour and a slow pour. */
function recordedDay() {
  const r = rng(42);
  const out: { t: number; m: number }[] = [];
  let m = 41;
  for (let i = 0; i < 24 * 60; i++) {
    const t = t0 + i * MIN;
    m -= 0.012;                                         // ~17 points a day
    if (i >= 7 * 60 && i < 7 * 60 + 3) m += 9;          // 07:00, a quick pour: +27 in 3 minutes
    if (i >= 18 * 60 && i < 18 * 60 + 12) m += 1.1;     // 18:00, a slow pour: +13 over 12 minutes
    out.push({ t, m: +(m + (r() * 2 - 1)).toFixed(1) });
  }
  return out;
}

describe('watering detection (6.3)', () => {
  it('finds both waterings in a recorded day and nothing else', () => {
    const ev = detectWaterings(recordedDay());
    expect(ev).toHaveLength(2);
    expect(Math.abs(ev[0].at - (t0 + 7 * 60 * MIN))).toBeLessThan(5 * MIN);
    expect(Math.abs(ev[1].at - (t0 + 18 * 60 * MIN))).toBeLessThan(15 * MIN);
    expect(ev[0].after - ev[0].before).toBeGreaterThan(24);
    expect(ev[1].after - ev[1].before).toBeGreaterThan(11);
  });

  it('ignores sensor noise and small top-ups under 8 points', () => {
    const r = rng(3);
    const s = Array.from({ length: 6 * 60 }, (_, i) => ({ t: t0 + i * MIN, m: 35 + (r() * 3 - 1.5) + (i > 120 && i < 130 ? (i - 120) * 0.5 : 0) }));
    expect(detectWaterings(s)).toEqual([]);
  });

  it('does not count a rise spread over more than 15 minutes', () => {
    const s = Array.from({ length: 60 }, (_, i) => ({ t: t0 + i * MIN, m: 30 + i * 0.3 })); // +18 over an hour
    expect(detectWaterings(s)).toEqual([]);
  });

  it('works with gaps and readings out of order', () => {
    const s = [
      { t: t0 + 2 * HOUR, m: 52 }, { t: t0, m: 30 }, { t: t0 + 1 * HOUR, m: 29 },
      { t: t0 + 1 * HOUR + 5 * MIN, m: null }, { t: t0 + 1 * HOUR + 6 * MIN, m: 48 },
    ];
    const ev = detectWaterings(s);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ before: 29, after: 48 });
  });
});
