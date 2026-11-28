// 6.8: "Unit tests with fixed readings for 4 species. Same input, same score; each penalty explained."
import { describe, expect, it } from 'vitest';
import { bandOf, deviation, healthScore, hysteresis, median, type HealthRanges } from '@/lib/health';
import { dliRangeFromLux } from '@/lib/light';

// Test fixtures only; real ranges come from Open Plantbook.
const species: Record<string, HealthRanges> = {
  tulsi: { moisture: [30, 55], dli: dliRangeFromLux(2500, 9000), airTemp: [18, 35], humidity: [40, 80], soilTemp: [18, 35] },
  moneyPlant: { moisture: [25, 50], dli: dliRangeFromLux(800, 4000), airTemp: [15, 32], humidity: [40, 85], soilTemp: [15, 32] },
  aloe: { moisture: [10, 30], dli: dliRangeFromLux(3000, 30000), airTemp: [13, 32], humidity: [20, 60], soilTemp: [13, 32] },
  snakePlant: { moisture: [10, 35], dli: dliRangeFromLux(500, 20000), airTemp: [15, 32], humidity: [30, 70], soilTemp: [15, 32] },
};

describe('deviation', () => {
  it('is 0 inside the range and reaches 1 half a range outside', () => {
    expect(deviation(40, 30, 50)).toBe(0);
    expect(deviation(25, 30, 50)).toBe(0.5);
    expect(deviation(20, 30, 50)).toBe(1);
    expect(deviation(0, 30, 50)).toBe(1);
    expect(deviation(55, 30, 50)).toBe(0.5);
  });
});

describe('health score (6.2)', () => {
  it('is 100 when every reading is inside its range', () => {
    for (const r of Object.values(species)) {
      const mid = (x: [number, number]) => (x[0] + x[1]) / 2;
      const res = healthScore({ moisture: mid(r.moisture), dli: mid(r.dli), airTemp: mid(r.airTemp), humidity: mid(r.humidity), soilTemp: mid(r.soilTemp) }, r);
      expect(res).toEqual({ score: 100, penalties: [] });
    }
  });

  it('matches hand-computed scores for fixed readings on 4 species', () => {
    // Tulsi: soil 26.5% (dev 0.28 → −11.2), light 1.2 mol/day (its range starts at 2.0), rest fine
    const tulsi = healthScore({ moisture: 26.5, dli: 1.2, airTemp: 27.1, humidity: 58, soilTemp: 23.9 }, species.tulsi);
    const [dl] = species.tulsi.dli;
    const span = species.tulsi.dli[1] - dl;
    const lightPts = Math.round(20 * Math.min(1, (dl - 1.2) / (span * 0.5)) * 10) / 10;
    expect(tulsi.penalties).toEqual([
      { metric: 'light', points: lightPts, label: 'Less light than it needs', value: 1.2 },
      { metric: 'moisture', points: 11.2, label: 'Soil is drier than its range', value: 26.5 },
    ].sort((a, b) => b.points - a.points));
    expect(tulsi.score).toBe(Math.round(100 - lightPts - 11.2));

    // Money plant: too hot and too dry air
    const money = healthScore({ moisture: 40, dli: 2, airTemp: 36.5, humidity: 31, soilTemp: 24 }, species.moneyPlant);
    expect(money.penalties.map((p) => [p.metric, p.points, p.label])).toEqual([
      ['airTemp', 7.9, 'Air is too hot'],   // (36.5 − 32) / (17 × 0.5) × 15
      ['humidity', 4, 'Air is too dry'],    // (40 − 31) / (45 × 0.5) × 10
    ]);
    expect(money.score).toBe(88);

    // Aloe: soggy soil is the big one, plus a leaf scan problem
    const aloe = healthScore({ moisture: 45, dli: 10, airTemp: 25, humidity: 50, soilTemp: 22, leafPenalty: 0.8 }, species.aloe);
    expect(aloe.penalties.map((p) => [p.metric, p.points, p.label])).toEqual([
      ['moisture', 40, 'Soil is wetter than its range'],
      ['leaf', 4, 'Leaf scan found a problem'],
    ]);
    expect(aloe.score).toBe(56);

    // Snake plant: cold roots and cold air
    const snake = healthScore({ moisture: 20, dli: 5, airTemp: 12, humidity: 50, soilTemp: 10 }, species.snakePlant);
    expect(snake.penalties.map((p) => [p.metric, p.points])).toEqual([['soilTemp', 5.9], ['airTemp', 5.3]]);
    expect(snake.score).toBe(89);
  });

  it('gives the same score for the same input, every time', () => {
    const input = { moisture: 22, dli: 4, airTemp: 33, humidity: 88, soilTemp: 16 };
    const a = healthScore(input, species.tulsi), b = healthScore({ ...input }, species.tulsi);
    expect(a).toEqual(b);
  });

  it('explains every point taken off', () => {
    for (const r of Object.values(species)) {
      const res = healthScore({ moisture: 5, dli: 0.5, airTemp: 40, humidity: 95, soilTemp: 8, leafPenalty: 1 }, r);
      const lost = res.penalties.reduce((s, p) => s + p.points, 0);
      expect(Math.abs(100 - lost - res.score)).toBeLessThanOrEqual(0.5);
      for (const p of res.penalties) expect(p.label.length).toBeGreaterThan(5);
    }
  });

  it('missing readings cost nothing', () => {
    expect(healthScore({ moisture: null, dli: undefined }, species.tulsi).score).toBe(100);
  });

  it('takes 1-hour medians, ignoring gaps', () => {
    expect(median([31, 30, null, 90, 29])).toBe(30.5);
  });
});

describe('hysteresis', () => {
  it('enters at the threshold and clears only 5% of the range back inside', () => {
    const band = bandOf([30, 55]); // 1.25
    let state = false;
    const seen: boolean[] = [];
    for (const v of [31, 30.2, 29.9, 30.4, 30.9, 31.1, 31.3, 29.8, 31.5]) seen.push((state = hysteresis(state, v, 30, 'below', band)));
    expect(seen).toEqual([false, false, true, true, true, true, false, true, false]);
  });
  it('keeps its state when there is no reading', () => {
    expect(hysteresis(true, null, 30, 'below', 1)).toBe(true);
    expect(hysteresis(false, null, 30, 'below', 1)).toBe(false);
  });
});
