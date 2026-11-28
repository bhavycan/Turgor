// 6.8: "Replay 5 past drying cycles. Median error under 12 hours."
// These cycles are simulated (exponential drying, faster by day, sensor noise) until real kit
// data exists; rerun this test on recorded cycles once the hardware has logged a few.
import { describe, expect, it } from 'vitest';
import { aboutDays, forecastDryLine, friendlyTime, LEARNING_COPY } from '@/lib/forecast';
import { HOUR, MIN, rng } from './helpers/series';

type Cycle = { m0: number; floor: number; k: number; seed: number };
const CYCLES: Cycle[] = [
  { m0: 55, floor: 8, k: 0.018, seed: 1 },
  { m0: 50, floor: 6, k: 0.012, seed: 2 },
  { m0: 60, floor: 12, k: 0.025, seed: 3 },
  { m0: 48, floor: 5, k: 0.009, seed: 4 },
  { m0: 58, floor: 10, k: 0.015, seed: 5 },
];
const DRY = 30;
const t0 = Date.parse('2026-11-20T12:30:00Z'); // 18:00 IST, just watered

/** Simulates a drying cycle at 5-minute resolution until well past the dry line. */
function simulate({ m0, floor, k, seed }: Cycle) {
  const r = rng(seed);
  const out: { t: number; m: number }[] = [];
  let m = m0;
  for (let i = 0; i < 12 * 24 * 10; i++) {
    const t = t0 + i * 5 * MIN;
    const localH = ((t + 5.5 * HOUR) / HOUR) % 24;
    const day = localH > 7 && localH < 18 ? 1.35 : 0.75; // dries faster in daylight
    m = floor + (m - floor) * Math.exp(-k * day * (5 / 60));
    out.push({ t, m: m + (r() * 1.4 - 0.7) });
  }
  return out;
}
const trueCrossing = (s: { t: number; m: number }[]) => {
  // first time the 1-hour running mean drops to the dry line (noise-free enough for a reference)
  for (let i = 12; i < s.length; i++) {
    const mean = s.slice(i - 12, i).reduce((a, x) => a + x.m, 0) / 12;
    if (mean <= DRY) return s[i - 6].t;
  }
  return Infinity;
};

describe('forecast v1 (6.4)', () => {
  it('says it is still learning with under 6 hours of data', () => {
    const s = simulate(CYCLES[0]).slice(0, 60); // 5 hours
    expect(forecastDryLine(s, DRY, 5, s[s.length - 1].t)).toMatchObject({ status: 'learning', message: LEARNING_COPY });
  });

  it('predicts 5 drying cycles with a median error under 12 hours', () => {
    // Replays what the app shows during each cycle: a forecast every 6 h from the first one
    // (6 h after watering) until 6 h before the soil actually reaches the dry line.
    const perCycle: number[] = [];
    for (const c of CYCLES) {
      const s = simulate(c);
      const actual = trueCrossing(s);
      const errs: number[] = [];
      for (let at = t0 + 6 * HOUR; at <= actual - 6 * HOUR; at += 6 * HOUR) {
        const f = forecastDryLine(s.filter((x) => x.t <= at), DRY, 5, at);
        expect(f.status).toBe('ok');
        if (f.status !== 'ok') continue;
        expect(f.earliest).toBeLessThanOrEqual(f.dryLineAt);
        expect(f.latest).toBeGreaterThanOrEqual(f.dryLineAt);
        errs.push(Math.abs(f.dryLineAt - actual) / HOUR);
      }
      errs.sort((a, b) => a - b);
      perCycle.push(errs[errs.length >> 1]);
      console.log(`cycle k=${c.k}: ${errs.length} forecasts, errors (h) ${errs.map((e) => e.toFixed(1)).join(' ')}`);
    }
    perCycle.sort((a, b) => a - b);
    console.log('median error per cycle (h):', perCycle.map((e) => e.toFixed(1)).join(' '));
    expect(perCycle[2]).toBeLessThan(12);
  });

  it('reports the drying rate in % a day', () => {
    const s = simulate(CYCLES[0]).filter((x) => x.t <= t0 + 12 * HOUR);
    const f = forecastDryLine(s, DRY, 5, t0 + 12 * HOUR);
    if (f.status !== 'ok') throw new Error(f.status);
    expect(f.ratePerDay).toBeGreaterThan(5);
    expect(f.ratePerDay).toBeLessThan(40);
  });

  it('recognises soil that is not drying', () => {
    const s = Array.from({ length: 100 }, (_, i) => ({ t: t0 + i * 5 * MIN, m: 45 + (i % 3) * 0.1 }));
    expect(forecastDryLine(s, DRY, 5, s[99].t).status).toBe('no-drying');
  });
});

describe('friendly time', () => {
  const now = Date.parse('2026-11-28T03:30:00Z'); // Saturday 09:00 IST
  const ist = (d: string) => Date.parse(`${d}+05:30`);
  it('speaks like a person, in Indian time', () => {
    expect(friendlyTime(ist('2026-11-28T09:10'), now)).toBe('Now');
    expect(friendlyTime(ist('2026-11-28T14:00'), now)).toBe('This afternoon');
    expect(friendlyTime(ist('2026-11-28T19:00'), now)).toBe('This evening');
    expect(friendlyTime(ist('2026-11-28T22:30'), now)).toBe('Tonight');
    expect(friendlyTime(ist('2026-11-29T08:00'), now)).toBe('Tomorrow morning');
    expect(friendlyTime(ist('2026-12-03T19:00'), now)).toBe('Thursday evening');
    expect(friendlyTime(ist('2026-12-08T19:00'), now)).toBe('In about 10 days');
  });
  it('rounds to days for headlines', () => {
    expect(aboutDays(now + 50 * HOUR, now)).toBe('In about 2 days');
    expect(aboutDays(now + 6 * HOUR, now)).toBe('In about 6 hours');
  });
});
