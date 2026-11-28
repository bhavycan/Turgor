// Light is judged per day, not per reading (PLAN.md 6.2).
// lux → approximate PPFD (sunlight: PPFD ≈ lux ÷ 54 µmol/m²/s) → Daily Light Integral (mol/m²/day).
// This assumes sunlight; under LED grow lights the factor is different (PLAN.md section 14).

export const LUX_PER_PPFD = 54;
/** Readings further apart than this are treated as a gap, not integrated across. */
export const MAX_GAP_MS = 20 * 60 * 1000;
/** Photoperiod used to turn a species' lux range into a DLI range. */
export const DEFAULT_PHOTOPERIOD_H = 12;

export type LuxSample = { t: number; lux: number | null };

export const luxToPpfd = (lux: number) => Math.max(0, lux) / LUX_PER_PPFD;

/** Time-weighted trapezoid integration of PPFD over the samples, in mol/m². */
export function dli(samples: LuxSample[]) {
  const s = samples.filter((x): x is { t: number; lux: number } => x.lux != null && Number.isFinite(x.lux)).sort((a, b) => a.t - b.t);
  let umol = 0;
  for (let i = 1; i < s.length; i++) {
    const dt = s[i].t - s[i - 1].t;
    if (dt <= 0 || dt > MAX_GAP_MS) continue;
    umol += ((luxToPpfd(s[i - 1].lux) + luxToPpfd(s[i].lux)) / 2) * (dt / 1000);
  }
  return umol / 1e6;
}

/** Hours during which light was at or above `minLux` (time-weighted, gaps skipped). */
export function goodLightHours(samples: LuxSample[], minLux: number) {
  const s = samples.filter((x): x is { t: number; lux: number } => x.lux != null).sort((a, b) => a.t - b.t);
  let ms = 0;
  for (let i = 1; i < s.length; i++) {
    const dt = s[i].t - s[i - 1].t;
    if (dt <= 0 || dt > MAX_GAP_MS) continue;
    const a = s[i - 1].lux >= minLux, b = s[i].lux >= minLux;
    if (a && b) ms += dt;
    else if (a !== b) ms += dt / 2; // crossed the threshold somewhere in between
  }
  return ms / 3_600_000;
}

/** A species' lux range expressed as a DLI range, converted the same way as readings. */
export function dliRangeFromLux(minLux: number, maxLux: number, photoperiodH = DEFAULT_PHOTOPERIOD_H): [number, number] {
  const f = (lux: number) => (luxToPpfd(lux) * photoperiodH * 3600) / 1e6;
  return [f(minLux), f(maxLux)];
}

/** Start of the local day (IST by default) that contains `t`, as a UTC timestamp in ms. */
export function localDayStart(t: number, utcOffsetMin = 330) {
  const off = utcOffsetMin * 60_000;
  return Math.floor((t + off) / 86_400_000) * 86_400_000 - off;
}

/** Splits samples into local days and returns DLI and good-light hours for each. */
export function dailyLight(samples: LuxSample[], minLux: number, utcOffsetMin = 330) {
  const days = new Map<number, LuxSample[]>();
  for (const s of samples) {
    const d = localDayStart(s.t, utcOffsetMin);
    if (!days.has(d)) days.set(d, []);
    days.get(d)!.push(s);
  }
  return [...days.entries()].sort((a, b) => a[0] - b[0]).map(([day, list]) => ({
    day,
    dli: dli(list),
    goodHours: goodLightHours(list, minLux),
  }));
}
