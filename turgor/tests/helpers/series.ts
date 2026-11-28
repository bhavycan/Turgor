// Deterministic sensor series for tests.
export function rng(seed = 1) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export const MIN = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

/** Sunlight-shaped lux for an IST clock time: 0 at night, peak `peak` at 12:30. */
export function sunLux(t: number, peak = 9000) {
  const h = (((t + 5.5 * HOUR) % DAY) + DAY) % DAY / HOUR; // local hour
  if (h < 6.5 || h > 18.5) return 0;
  return Math.round(peak * Math.sin(((h - 6.5) / 12) * Math.PI));
}
