// "Is it healthy?" engine (PLAN.md 6.2): compare readings with the species' ideal ranges.

export type Range = [min: number, max: number];

/** Per-metric score: 0 inside the range, rising to 1 at half a range-width outside it. */
export function deviation(v: number, min: number, max: number) {
  const span = max - min;
  if (span <= 0) return 0;
  if (v < min) return Math.min(1, (min - v) / (span * 0.5));
  if (v > max) return Math.min(1, (v - max) / (span * 0.5));
  return 0;
}

export function median(values: (number | null | undefined)[]) {
  const v = values.filter((x): x is number => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

export const WEIGHTS = { moisture: 40, light: 20, airTemp: 15, humidity: 10, soilTemp: 10, leaf: 5 } as const;
export type Metric = keyof typeof WEIGHTS;

export type HealthInputs = {
  /** 1-hour median soil moisture, % */
  moisture?: number | null;
  /** today's Daily Light Integral so far or yesterday's, mol/m²/day */
  dli?: number | null;
  /** 1-hour median air temperature, °C */
  airTemp?: number | null;
  /** 1-hour median relative humidity, % */
  humidity?: number | null;
  /** 1-hour median soil (root) temperature, °C */
  soilTemp?: number | null;
  /** 0 = latest leaf scan healthy (or none), 1 = disease found with confidence */
  leafPenalty?: number | null;
};

export type HealthRanges = {
  moisture: Range;
  dli: Range;
  airTemp: Range;
  humidity: Range;
  /** Open Plantbook has no root-temperature range; callers usually pass the air temperature range. */
  soilTemp: Range;
};

export type Penalty = { metric: Metric; points: number; label: string; value: number | null };

const LABELS: Record<Exclude<Metric, 'leaf'>, [low: string, high: string]> = {
  moisture: ['Soil is drier than its range', 'Soil is wetter than its range'],
  light: ['Less light than it needs', 'More light than it likes'],
  airTemp: ['Air is too cold', 'Air is too hot'],
  humidity: ['Air is too dry', 'Air is too humid'],
  soilTemp: ['Roots are too cold', 'Roots are too warm'],
};

/**
 * score = 100 − 40·dev(moisture) − 20·dev(light DLI) − 15·dev(air temp) − 10·dev(humidity) − 10·dev(soil temp) − 5·leaf.
 * Missing readings cost nothing (the sensor is offline, not the plant). Every point taken off is named,
 * which is the "Why 74" breakdown. Deterministic: the same input always gives the same score.
 */
export function healthScore(inputs: HealthInputs, ranges: HealthRanges) {
  const penalties: Penalty[] = [];
  const add = (metric: Exclude<Metric, 'leaf'>, v: number | null | undefined, [min, max]: Range) => {
    if (v == null || !Number.isFinite(v)) return;
    const d = deviation(v, min, max);
    const points = Math.round(WEIGHTS[metric] * d * 10) / 10;
    if (points > 0) penalties.push({ metric, points, label: LABELS[metric][v < min ? 0 : 1], value: v });
  };
  add('moisture', inputs.moisture, ranges.moisture);
  add('light', inputs.dli, ranges.dli);
  add('airTemp', inputs.airTemp, ranges.airTemp);
  add('humidity', inputs.humidity, ranges.humidity);
  add('soilTemp', inputs.soilTemp, ranges.soilTemp);
  const leaf = Math.min(1, Math.max(0, inputs.leafPenalty ?? 0));
  if (leaf > 0) penalties.push({ metric: 'leaf', points: Math.round(WEIGHTS.leaf * leaf * 10) / 10, label: 'Leaf scan found a problem', value: leaf });

  penalties.sort((a, b) => b.points - a.points);
  const lost = penalties.reduce((s, p) => s + p.points, 0);
  return { score: Math.max(0, Math.round(100 - lost)), penalties };
}

/**
 * Hysteresis so alerts don't flicker: a metric enters "problem" when it crosses its threshold
 * and clears only when it's back inside by `band` (5% of the range by default).
 *
 *   direction 'below': problem while value ≤ threshold; clears at value > threshold + band
 *   direction 'above': problem while value > threshold; clears at value ≤ threshold − band
 */
export function hysteresis(wasProblem: boolean, value: number | null, threshold: number, direction: 'below' | 'above', band: number) {
  if (value == null) return wasProblem; // no data: keep the current state
  if (direction === 'below') return wasProblem ? value <= threshold + band : value <= threshold;
  return wasProblem ? value > threshold - band : value > threshold;
}

export const bandOf = ([min, max]: Range, fraction = 0.05) => Math.abs(max - min) * fraction;
