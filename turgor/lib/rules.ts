// Stress and risk rules (PLAN.md 6.5): explainable, no black box.
// Each rule looks at 1-hour medians, uses hysteresis so alerts don't flicker, and speaks in the
// copy from the plan, verbatim.
import { bandOf, hysteresis, median } from './health';
import { dailyLight } from './light';
import type { Forecast } from './forecast';

export type RuleSample = {
  t: number;
  moisture: number | null;
  airTemp: number | null;
  rh: number | null;
  lux: number | null;
  soilTemp: number | null;
};

export type RulePlant = {
  name: string;
  dryLine: number;
  wetLine: number;
  /** species max air temperature, °C */
  maxTemp: number | null;
  /** species min light, lux: the "good light" threshold */
  minLightLux: number | null;
};

export type AlertKind = 'water_now' | 'water_soon' | 'overwatered' | 'fungal_risk' | 'heat' | 'root_cold' | 'low_light' | 'sensor_offline';
export type Severity = 'info' | 'warn' | 'urgent';
export type DesiredAlert = { kind: AlertKind; severity: Severity; message: string };

export const HOUR = 3_600_000;
export const OFFLINE_AFTER_MS = 15 * 60_000;
/** Good-light hours a day below which low light is flagged (no per-species value in Open Plantbook). */
export const DEFAULT_LIGHT_TARGET_HOURS = 4;

type Key = Exclude<keyof RuleSample, 't'>;

const inWindow = (s: RuleSample[], from: number, to: number) => s.filter((x) => x.t > from && x.t <= to);
const medianOf = (s: RuleSample[], key: Key, from: number, to: number) => median(inWindow(s, from, to).map((x) => x[key]));

/** Medians per bucket, newest first, from `now` back `count` buckets. Empty bucket = null. */
function bucketsBack(s: RuleSample[], key: Key, now: number, size: number, count: number) {
  return Array.from({ length: count }, (_, i) => medianOf(s, key, now - (i + 1) * size, now - i * size));
}

/** How many whole buckets, counting back from now, satisfy `ok` (stops at the first miss or gap). */
function runBack(s: RuleSample[], now: number, size: number, max: number, ok: (b: (k: Key) => number | null) => boolean) {
  const cols: Partial<Record<Key, (number | null)[]>> = {};
  const col = (k: Key) => (cols[k] ??= bucketsBack(s, k, now, size, max));
  let n = 0;
  for (; n < max; n++) {
    const i = n;
    if (!ok((k) => col(k)[i])) break;
  }
  return n;
}

const pct = (v: number) => `${Math.round(v)}`;

export function istClock(t: number) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(t).replace(/\s?(am|pm)$/i, (m) => ` ${m.trim().toLowerCase()}`);
}

export type RuleInput = {
  plant: RulePlant;
  /** the last 4 days of readings, any order */
  samples: RuleSample[];
  now: number;
  forecast: Forecast | null;
  /** kinds currently open, for hysteresis */
  open: ReadonlySet<AlertKind>;
  lastReadingAt: number | null;
  lightTargetHours?: number;
};

/** Returns the alerts that should be open right now. */
export function evaluateRules({ plant, samples, now, forecast, open, lastReadingAt, lightTargetHours = DEFAULT_LIGHT_TARGET_HOURS }: RuleInput): DesiredAlert[] {
  const out: DesiredAlert[] = [];
  const name = plant.name;
  const moistBand = bandOf([plant.dryLine, plant.wetLine]);
  const was = (k: AlertKind) => open.has(k);

  // Sensor offline: no reading for 15 min. Nothing else can be judged without fresh data.
  if (lastReadingAt == null || now - lastReadingAt > OFFLINE_AFTER_MS) {
    if (lastReadingAt != null) out.push({ kind: 'sensor_offline', severity: 'warn', message: `Your kit stopped sending readings at ${istClock(lastReadingAt)}. Check power and Wi-Fi.` });
    return out;
  }

  const m = medianOf(samples, 'moisture', now - HOUR, now);
  const soil = medianOf(samples, 'soilTemp', now - HOUR, now);

  // Water now: moisture ≤ dry line. Clears once back above it by 5% of the dry–wet range.
  const waterNow = hysteresis(was('water_now'), m, plant.dryLine, 'below', moistBand);
  if (waterNow && m != null) out.push({ kind: 'water_now', severity: 'urgent', message: `Water ${name} now. Soil is at ${pct(m)}%.` });

  // Water soon: the forecast crosses the dry line within 12 h (12.6 h to clear).
  if (!waterNow && m != null && forecast?.status === 'ok') {
    const within = forecast.dryLineAt - now <= (was('water_soon') ? 12.6 : 12) * HOUR;
    if (within) out.push({ kind: 'water_soon', severity: 'warn', message: `Water ${name} this evening. Soil is at ${pct(m)}% and falling about ${Math.max(1, forecast.ratePerDay)}% a day.` });
  }

  // Overwatered: moisture above the wet line for 72 h (every hourly median).
  const wetHours = runBack(samples, now, HOUR, 96, (b) => {
    const v = b('moisture');
    return v != null && v > plant.wetLine - (was('overwatered') ? moistBand : 0);
  });
  if (wetHours >= 72) out.push({ kind: 'overwatered', severity: 'warn', message: `Skip watering ${name}. The soil has stayed wet for ${Math.floor(wetHours / 24)} days.` });

  // Fungal risk: RH > 85% and 20–30 °C and moisture above the wet line, for 48 h.
  const relax = was('fungal_risk');
  const dampHours = runBack(samples, now, HOUR, 48, (b) => {
    const rh = b('rh'), t = b('airTemp'), mm = b('moisture');
    return rh != null && t != null && mm != null
      && rh > (relax ? 80 : 85) && t >= (relax ? 19.5 : 20) && t <= (relax ? 30.5 : 30) && mm > plant.wetLine - (relax ? moistBand : 0);
  });
  if (dampHours >= 48) out.push({ kind: 'fungal_risk', severity: 'warn', message: `Damp and warm around ${name}. Give it more air and let the soil dry.` });

  // Heat stress: air > species max + 3 °C for 2 h while lux > 20,000 (15-minute medians).
  if (plant.maxTemp != null) {
    const limit = plant.maxTemp + 3 - (was('heat') ? 1 : 0);
    const hot = runBack(samples, now, 15 * 60_000, 8, (b) => {
      const t = b('airTemp'), lx = b('lux');
      return t != null && lx != null && t > limit && lx > (was('heat') ? 15_000 : 20_000);
    });
    if (hot >= 8) out.push({ kind: 'heat', severity: 'urgent', message: `${name} is too hot. Move it out of direct afternoon sun.` });
  }

  // Cold roots: soil temp < 15 °C and moisture above the wet line.
  if (soil != null && m != null) {
    const cold = hysteresis(was('root_cold'), soil, 15, 'below', 0.5) && hysteresis(was('root_cold'), m, plant.wetLine, 'above', moistBand);
    if (cold) out.push({ kind: 'root_cold', severity: 'warn', message: 'Roots are cold and wet. Water less until it warms up.' });
  }

  // Low light: good-light hours below target for 3 days in a row (complete local days only).
  if (plant.minLightLux != null) {
    const days = dailyLight(samples.map((x) => ({ t: x.t, lux: x.lux })), plant.minLightLux).filter((d) => d.day + 86_400_000 <= now);
    const last3 = days.slice(-3);
    const target = lightTargetHours * (was('low_light') ? 1.05 : 1);
    if (last3.length === 3 && last3.every((d) => d.goodHours < target)) {
      const h = last3[2].goodHours;
      out.push({ kind: 'low_light', severity: 'info', message: `${name} got ${h < 1 ? h.toFixed(1) : Math.round(h)} hours of good light today. Move it closer to the window.` });
    }
  }

  return out;
}

/** Which alerts to open and which to clear, given what is open now and what should be. */
export function reconcile(openKinds: Iterable<AlertKind>, desired: DesiredAlert[]) {
  const openSet = new Set(openKinds);
  const want = new Map(desired.map((d) => [d.kind, d]));
  return {
    toOpen: desired.filter((d) => !openSet.has(d.kind)),
    toClear: [...openSet].filter((k) => !want.has(k)),
  };
}
