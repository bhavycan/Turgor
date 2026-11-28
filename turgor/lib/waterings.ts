// Detect waterings (PLAN.md 6.3): a rise of 8% or more within 15 minutes.

export type MoistureSample = { t: number; m: number | null };
export type DetectedWatering = { at: number; before: number; after: number };

export const RISE_POINTS = 8;
export const WINDOW_MS = 15 * 60 * 1000;
/** Detection runs on a trailing median of up to 5 readings from the last 10 minutes (as in 6.1). */
const SMOOTH_N = 5;
const SMOOTH_MS = 10 * 60 * 1000;

function trailingMedian(s: { t: number; m: number }[]) {
  return s.map((p, i) => {
    const w: number[] = [];
    for (let j = i; j >= 0 && w.length < SMOOTH_N && p.t - s[j].t <= SMOOTH_MS; j--) w.push(s[j].m);
    w.sort((a, b) => a - b);
    const mid = w.length >> 1;
    return w.length % 2 ? w[mid] : (w[mid - 1] + w[mid]) / 2;
  });
}

/**
 * Scans moisture readings (any order) and returns one event per watering.
 * The 8-point rise is measured on smoothed values, so a noisy reading or two can't fake one;
 * `before` and `after` are the real readings: the lowest in the 15 minutes before the rise and
 * the peak the rise reached. One long pour counts once.
 */
export function detectWaterings(samples: MoistureSample[]): DetectedWatering[] {
  const s = samples.filter((x): x is { t: number; m: number } => x.m != null && Number.isFinite(x.m)).sort((a, b) => a.t - b.t);
  const sm = trailingMedian(s);
  const events: DetectedWatering[] = [];
  let lo = 0;
  let cooldownUntil = -Infinity;

  for (let i = 0; i < s.length; i++) {
    while (s[i].t - s[lo].t > WINDOW_MS) lo++;
    if (s[i].t < cooldownUntil) continue;
    let minIdx = lo;
    for (let j = lo; j < i; j++) if (sm[j] < sm[minIdx]) minIdx = j;
    if (sm[i] - sm[minIdx] >= RISE_POINTS) {
      let before = s[minIdx].m;
      for (let j = lo; j <= i; j++) if (s[j].t <= s[minIdx].t) before = Math.min(before, s[j].m);
      let peak = i;
      for (let j = i + 1; j < s.length && s[j].t - s[i].t <= WINDOW_MS; j++) if (sm[j] >= sm[peak]) peak = j;
      let after = s[i].m;
      for (let j = i; j <= peak; j++) after = Math.max(after, s[j].m);
      events.push({ at: s[i].t, before, after });
      cooldownUntil = s[peak].t + 1;
      lo = peak;
    }
  }
  return events;
}
