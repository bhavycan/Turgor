// 6.5: each rule's condition, its verbatim copy, and hysteresis.
import { describe, expect, it } from 'vitest';
import { evaluateRules, reconcile, type AlertKind, type RuleSample } from '@/lib/rules';
import type { Forecast } from '@/lib/forecast';
import { HOUR, MIN, sunLux } from './helpers/series';

const plant = { name: 'Tulsi', dryLine: 30, wetLine: 55, maxTemp: 35, minLightLux: 2500 };
const now = Date.parse('2026-11-28T14:40:00Z'); // 20:10 IST
const base: Omit<RuleSample, 't'> = { moisture: 40, airTemp: 27, rh: 58, lux: 3000, soilTemp: 24 };

/** Readings every 5 minutes for `hours` up to now, with overrides per sample. */
function series(hours: number, f: (t: number, i: number) => Partial<RuleSample> = () => ({})) {
  const n = hours * 12;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = now - (n - i) * 5 * MIN;
    return { t, ...base, ...f(t, i) };
  });
}
const run = (samples: RuleSample[], opts: { open?: AlertKind[]; forecast?: Forecast | null; lastReadingAt?: number | null } = {}) =>
  evaluateRules({ plant, samples, now, forecast: opts.forecast ?? null, open: new Set(opts.open ?? []), lastReadingAt: opts.lastReadingAt === undefined ? samples[samples.length - 1]?.t ?? null : opts.lastReadingAt });
const kinds = (a: { kind: AlertKind }[]) => a.map((x) => x.kind);

describe('rules (6.5)', () => {
  it('healthy readings raise nothing', () => {
    expect(run(series(4))).toEqual([]);
  });

  it('water now: moisture at or below the dry line', () => {
    expect(run(series(2, () => ({ moisture: 29.4 })))).toEqual([{ kind: 'water_now', severity: 'urgent', message: 'Water Tulsi now. Soil is at 29%.' }]);
  });

  it('water now uses hysteresis: stays open just above the line, clears 5% of the range above it', () => {
    expect(kinds(run(series(2, () => ({ moisture: 30.6 })), { open: ['water_now'] }))).toEqual(['water_now']);
    expect(kinds(run(series(2, () => ({ moisture: 30.6 }))))).toEqual([]);
    expect(kinds(run(series(2, () => ({ moisture: 31.4 })), { open: ['water_now'] }))).toEqual([]);
  });

  it('water soon: the forecast crosses the dry line within 12 h', () => {
    const forecast: Forecast = { status: 'ok', dryLineAt: now + 9 * HOUR, earliest: now + 7 * HOUR, latest: now + 12 * HOUR, k: 0.02, floor: 5, confidence: 'medium', ratePerDay: 6 };
    expect(run(series(2, () => ({ moisture: 33.6 })), { forecast })).toEqual([
      { kind: 'water_soon', severity: 'warn', message: 'Water Tulsi this evening. Soil is at 34% and falling about 6% a day.' },
    ]);
    expect(run(series(2, () => ({ moisture: 33.6 })), { forecast: { ...forecast, dryLineAt: now + 20 * HOUR } })).toEqual([]);
  });

  it('overwatered: above the wet line for 72 hours', () => {
    expect(run(series(74, () => ({ moisture: 62 })))).toEqual([{ kind: 'overwatered', severity: 'warn', message: 'Skip watering Tulsi. The soil has stayed wet for 3 days.' }]);
    expect(run(series(74, (t) => ({ moisture: t < now - 60 * HOUR ? 40 : 62 })))).toEqual([]);
  });

  it('fungal risk: damp and warm for 48 hours', () => {
    const damp = series(50, () => ({ moisture: 60, rh: 90, airTemp: 25 }));
    expect(kinds(run(damp))).toEqual(['fungal_risk']);
    expect(run(damp).find((a) => a.kind === 'fungal_risk')!.message).toBe('Damp and warm around Tulsi. Give it more air and let the soil dry.');
    expect(kinds(run(series(50, () => ({ moisture: 60, rh: 80, airTemp: 25 }))))).toEqual([]);
  });

  it('heat stress: 3 °C over the species max for 2 hours in strong light', () => {
    expect(run(series(3, () => ({ airTemp: 39, lux: 32000 })))).toEqual([{ kind: 'heat', severity: 'urgent', message: 'Tulsi is too hot. Move it out of direct afternoon sun.' }]);
    expect(run(series(3, (t) => ({ airTemp: t > now - HOUR ? 39 : 33, lux: 32000 })))).toEqual([]);
    expect(run(series(3, () => ({ airTemp: 39, lux: 8000 })))).toEqual([]); // hot but shaded
  });

  it('cold roots: soil under 15 °C and wet', () => {
    expect(run(series(2, () => ({ soilTemp: 13, moisture: 60 })))).toEqual([{ kind: 'root_cold', severity: 'warn', message: 'Roots are cold and wet. Water less until it warms up.' }]);
    expect(run(series(2, () => ({ soilTemp: 13, moisture: 45 })))).toEqual([]);
  });

  it('low light: under the good-light target for 3 days in a row', () => {
    const dim = series(4 * 24, (t) => ({ lux: sunLux(t, 2700) })); // ~3 good-light hours a day
    const a = run(dim);
    expect(kinds(a)).toEqual(['low_light']);
    expect(a[0].message).toMatch(/^Tulsi got \d(\.\d)? hours of good light today\. Move it closer to the window\.$/);
    expect(run(series(4 * 24, (t) => ({ lux: sunLux(t, 9000) })))).toEqual([]);
  });

  it('sensor offline: no reading for 15 minutes, in Indian time, and nothing else is judged', () => {
    const s = series(2, () => ({ moisture: 20 }));
    const last = now - 20 * MIN; // 19:50 IST
    expect(run(s, { lastReadingAt: last })).toEqual([{ kind: 'sensor_offline', severity: 'warn', message: 'Your kit stopped sending readings at 7:50 pm. Check power and Wi-Fi.' }]);
  });

  it('reconcile opens what is new and clears what is gone', () => {
    const r = reconcile(['water_soon', 'sensor_offline'], [{ kind: 'water_now', severity: 'urgent', message: 'x' }, { kind: 'water_soon', severity: 'warn', message: 'y' }]);
    expect(kinds(r.toOpen)).toEqual(['water_now']);
    expect(r.toClear).toEqual(['sensor_offline']);
  });
});
