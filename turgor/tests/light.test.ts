import { describe, expect, it } from 'vitest';
import { dailyLight, dli, dliRangeFromLux, goodLightHours, luxToPpfd } from '@/lib/light';
import { HOUR, MIN, sunLux } from './helpers/series';

const day0 = Date.parse('2026-11-27T18:30:00Z'); // 00:00 IST on 28 Nov

describe('light (6.2)', () => {
  it('converts lux to PPFD with the sunlight factor', () => {
    expect(luxToPpfd(5400)).toBe(100);
    expect(luxToPpfd(-10)).toBe(0);
  });

  it('integrates a constant 1 h of 100 µmol/m²/s to 0.36 mol/m²', () => {
    const s = Array.from({ length: 61 }, (_, i) => ({ t: day0 + i * MIN, lux: 5400 }));
    expect(dli(s)).toBeCloseTo(0.36, 6);
  });

  it('does not integrate across gaps (sensor offline)', () => {
    const s = [{ t: day0, lux: 5400 }, { t: day0 + 3 * HOUR, lux: 5400 }];
    expect(dli(s)).toBe(0);
  });

  it('a sunny day peaking at 9,000 lux gives a DLI near the analytic value', () => {
    const s = Array.from({ length: 24 * 60 + 1 }, (_, i) => ({ t: day0 + i * MIN, lux: sunLux(day0 + i * MIN) }));
    // ∫ sin over 12 h = 12 h · 2/π; PPFD peak 9000/54
    const expected = ((9000 / 54) * 12 * 3600 * (2 / Math.PI)) / 1e6;
    expect(dli(s)).toBeCloseTo(expected, 2);
  });

  it('counts good-light hours above the species minimum', () => {
    const s = Array.from({ length: 24 * 60 + 1 }, (_, i) => ({ t: day0 + i * MIN, lux: sunLux(day0 + i * MIN) }));
    // sin(x) ≥ 2500/9000 for x in [asin(.278), π − asin(.278)] of the 12 h arc
    const frac = 1 - (2 * Math.asin(2500 / 9000)) / Math.PI;
    expect(goodLightHours(s, 2500)).toBeCloseTo(12 * frac, 1);
  });

  it('splits by Indian calendar day', () => {
    const s = Array.from({ length: 3 * 24 * 6 }, (_, i) => ({ t: day0 + i * 10 * MIN, lux: sunLux(day0 + i * 10 * MIN) }));
    const days = dailyLight(s, 2500);
    expect(days).toHaveLength(3);
    expect(days[0].day).toBe(day0);
    for (const d of days) expect(d.goodHours).toBeGreaterThan(8);
  });

  it('turns a species lux range into a DLI range the same way', () => {
    const [lo, hi] = dliRangeFromLux(2500, 9000);
    expect(lo).toBeCloseTo((2500 / 54) * 12 * 3600 / 1e6, 6);
    expect(hi).toBeGreaterThan(lo);
  });
});
