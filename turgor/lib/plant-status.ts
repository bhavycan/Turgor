// What the dashboard and plant page show for one plant, from its recent readings.
// Pure: the same engine pieces as the rules (health, light, forecast), shaped for the UI.
import { healthScore, median, type HealthRanges } from './health';
import { dli, dliRangeFromLux, goodLightHours } from './light';
import { forecastDryLine, type Forecast } from './forecast';
import { droopFrom } from './turgor';

export type SpeciesRanges = {
  min_soil_moist: number | null; max_soil_moist: number | null;
  min_light_lux: number | null; max_light_lux: number | null;
  min_temp: number | null; max_temp: number | null;
  min_env_humid: number | null; max_env_humid: number | null;
};

export type RawReading = {
  t: number;
  moisture: number | null;
  airTemp: number | null;
  rh: number | null;
  lux: number | null;
  soilTemp: number | null;
};

export type PlantStatus = {
  lines: { dry: number; wet: number };
  now: { moisture: number | null; airTemp: number | null; rh: number | null; lux: number | null; soilTemp: number | null };
  dli24h: number | null;
  goodLightHours24h: number | null;
  health: ReturnType<typeof healthScore>;
  forecast: Forecast;
  droop: number;
  ranges: HealthRanges & { lux: [number, number] };
  lastReadingAt: number | null;
};

const HOUR = 3_600_000;
const pair = (a: number | null, b: number | null, fa: number, fb: number): [number, number] => [a ?? fa, b ?? fb];

/**
 * @param recent   raw readings from the last ~26 hours (any order)
 * @param moisture moisture points since the last watering (bucketed is fine), for the forecast
 */
export function plantStatus(opts: {
  dryLine: number | null; wetLine: number | null; species: SpeciesRanges | null;
  recent: RawReading[]; moisture: { t: number; m: number | null }[];
  leafPenalty?: number; floor?: number; now: number;
}): PlantStatus {
  const sp = opts.species;
  const dry = opts.dryLine ?? sp?.min_soil_moist ?? 30;
  const wet = opts.wetLine ?? sp?.max_soil_moist ?? 55;
  const lux = pair(sp?.min_light_lux ?? null, sp?.max_light_lux ?? null, 2000, 20000);
  const ranges = {
    moisture: [dry, wet] as [number, number],
    dli: dliRangeFromLux(lux[0], lux[1]),
    airTemp: pair(sp?.min_temp ?? null, sp?.max_temp ?? null, 15, 32),
    humidity: pair(sp?.min_env_humid ?? null, sp?.max_env_humid ?? null, 35, 80),
    soilTemp: pair(sp?.min_temp ?? null, sp?.max_temp ?? null, 15, 32),
    lux,
  };

  const recent = [...opts.recent].sort((a, b) => a.t - b.t);
  const lastReadingAt = recent.length ? recent[recent.length - 1].t : null;
  const lastHour = recent.filter((r) => r.t > opts.now - HOUR);
  const med = (k: keyof Omit<RawReading, 't'>) => median(lastHour.map((r) => r[k]));
  const nowVals = { moisture: med('moisture'), airTemp: med('airTemp'), rh: med('rh'), lux: med('lux'), soilTemp: med('soilTemp') };

  const day = recent.filter((r) => r.t > opts.now - 24 * HOUR).map((r) => ({ t: r.t, lux: r.lux }));
  const hasDay = day.length > 1 && day[day.length - 1].t - day[0].t > 20 * HOUR;
  const dli24h = hasDay ? dli(day) : null;
  const good = hasDay ? goodLightHours(day, lux[0]) : null;

  const health = healthScore({
    moisture: nowVals.moisture, dli: dli24h, airTemp: nowVals.airTemp, humidity: nowVals.rh, soilTemp: nowVals.soilTemp, leafPenalty: opts.leafPenalty ?? 0,
  }, ranges);
  const forecast = forecastDryLine(opts.moisture, dry, opts.floor ?? 5, opts.now);
  const droop = nowVals.moisture == null ? 0.5 : droopFrom(nowVals.moisture, wet, dry);

  return { lines: { dry, wet }, now: nowVals, dli24h, goodLightHours24h: good, health, forecast, droop, ranges, lastReadingAt };
}

/**
 * Every series has exactly `n` points so charts can morph. Gaps after the first reading carry the last
 * value; buckets before the first reading stay null (the chart starts the line where data starts).
 */
export function fillSeries(points: { bucket: number; moisture: number | null }[], n: number): (number | null)[] {
  const out: (number | null)[] = Array(n).fill(null);
  for (const p of points) if (p.bucket >= 0 && p.bucket < n) out[p.bucket] = p.moisture == null ? null : Number(p.moisture);
  const first = out.findIndex((v) => v != null);
  if (first < 0) return out;
  for (let i = first + 1; i < n; i++) if (out[i] == null) out[i] = out[i - 1];
  return out;
}

export const RANGES = {
  '24h': { label: '24 hours', ms: 24 * HOUR, buckets: 48 },
  '7d': { label: '7 days', ms: 7 * 24 * HOUR, buckets: 48 },
  '30d': { label: '30 days', ms: 30 * 24 * HOUR, buckets: 48 },
} as const;
export type RangeId = keyof typeof RANGES;
