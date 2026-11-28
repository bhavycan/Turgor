// Predict the next watering, v1 (PLAN.md 6.4).
// After a watering the soil dries roughly exponentially: m(t) = m_floor + (m0 − m_floor)·e^(−k·t).
// Fit k by least squares on ln(m − m_floor), then solve m(t) = dryLine.

export type Sample = { t: number; m: number | null };

export const MIN_LEARNING_MS = 6 * 3600 * 1000;
export const LEARNING_COPY = "Learning this pot's drying speed. Check back after the next watering.";

export type Forecast =
  | { status: 'learning'; message: string; hoursOfData: number }
  | { status: 'no-drying'; message: string }
  | { status: 'ok'; dryLineAt: number; earliest: number; latest: number; k: number; floor: number; confidence: 'high' | 'medium' | 'low'; ratePerDay: number };

/**
 * @param since   readings since the last watering (any order)
 * @param dryLine the plant's dry line, %
 * @param floor   lowest reading in the last 30 days, or 5% (PLAN.md 6.4)
 */
export function forecastDryLine(since: Sample[], dryLine: number, floor = 5, now = Date.now()): Forecast {
  const s = since.filter((x): x is { t: number; m: number } => x.m != null && Number.isFinite(x.m)).sort((a, b) => a.t - b.t);
  const hours = s.length ? (s[s.length - 1].t - s[0].t) / 3_600_000 : 0;
  if (s.length < 3 || hours * 3_600_000 < MIN_LEARNING_MS) return { status: 'learning', message: LEARNING_COPY, hoursOfData: hours };

  // the floor must sit below every point we fit, or the log is undefined
  const f = Math.min(floor, s.reduce((a, x) => Math.min(a, x.m), Infinity) - 0.5);
  const t0 = s[0].t;
  const xs: number[] = [], ys: number[] = [];
  for (const p of s) { xs.push((p.t - t0) / 3_600_000); ys.push(Math.log(p.m - f)); }

  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
  const slope = sxy / sxx;           // = −k (per hour)
  const intercept = my - slope * mx; // = ln(m0 − floor)
  const k = -slope;
  if (!(k > 1e-4)) return { status: 'no-drying', message: 'The soil is not drying right now.' };

  // residual standard error → standard error of k → a time window
  let sse = 0;
  for (let i = 0; i < n; i++) sse += (ys[i] - (intercept + slope * xs[i])) ** 2;
  const seK = n > 2 ? Math.sqrt(sse / (n - 2) / sxx) : k;

  const hoursTo = (kk: number) => (dryLine <= f ? Infinity : (intercept - Math.log(dryLine - f)) / kk);
  const at = (h: number) => t0 + h * 3_600_000;
  const center = hoursTo(k);
  if (!Number.isFinite(center)) return { status: 'no-drying', message: 'The soil is not drying toward the dry line.' };
  const kLo = Math.max(k - 1.96 * seK, k * 0.25), kHi = k + 1.96 * seK;
  const rel = seK / k;
  const confidence = rel < 0.05 ? 'high' : rel < 0.15 ? 'medium' : 'low';

  // current drying rate from the curve, in % per day (for "falling about {rate}% a day")
  const hNow = Math.max(0, (now - t0) / 3_600_000);
  const ratePerDay = k * Math.exp(intercept - k * hNow) * 24;

  return {
    status: 'ok',
    dryLineAt: Math.max(now, at(center)),
    earliest: Math.max(now, at(hoursTo(kHi))),
    latest: at(hoursTo(kLo)),
    k, floor: f, confidence,
    ratePerDay: Math.round(ratePerDay),
  };
}

// ---------------------------------------------------------------- friendly time

const IST_MIN = 330;
const local = (t: number, off: number) => new Date(t + off * 60_000); // read with getUTC*
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function partOfDay(hour: number) {
  if (hour < 5) return 'night';
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  if (hour < 21) return 'evening';
  return 'night';
}

/** "This evening", "Tomorrow morning", "Thursday evening", "In about 9 days" (Indian time by default). */
export function friendlyTime(target: number, now: number, utcOffsetMin = IST_MIN) {
  if (target <= now + 30 * 60_000) return 'Now';
  const a = local(now, utcOffsetMin), b = local(target, utcOffsetMin);
  const dayA = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  const dayB = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  const days = Math.round((dayB - dayA) / 86_400_000);
  const part = partOfDay(b.getUTCHours());
  if (days === 0) return part === 'night' ? 'Tonight' : `This ${part}`;
  if (days === 1) return part === 'night' && b.getUTCHours() < 5 ? 'Tonight' : `Tomorrow ${part}`;
  if (days < 7) return `${WEEKDAYS[b.getUTCDay()]} ${part}`;
  return `In about ${days} days`;
}

/** "In about 2 days" style, for headlines. */
export function aboutDays(target: number, now: number) {
  const h = (target - now) / 3_600_000;
  if (h < 20) return `In about ${Math.max(1, Math.round(h))} hours`;
  const d = Math.round(h / 24);
  return d <= 1 ? 'In about a day' : `In about ${d} days`;
}
