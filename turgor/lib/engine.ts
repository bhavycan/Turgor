// Runs on every ingest (PLAN.md Phase 5): detect waterings, forecast, evaluate the rules, and open
// or clear alerts with hysteresis. Pure orchestration over an EngineStore, so tests can use Postgres.
import { detectWaterings } from './waterings';
import { forecastDryLine } from './forecast';
import { evaluateRules, reconcile, type AlertKind, type DesiredAlert, type RuleSample } from './rules';

export type EnginePlant = {
  id: string;
  name: string;
  dry_line: number | null;
  wet_line: number | null;
  min_soil_moist: number | null;
  max_soil_moist: number | null;
  max_temp: number | null;
  min_light_lux: number | null;
};

export interface EngineStore {
  plantsForDevice(deviceId: string): Promise<EnginePlant[]>;
  /** readings since `sinceIso`, oldest first */
  recentReadings(deviceId: string, sinceIso: string): Promise<RuleSample[]>;
  /** lowest moisture in the last 30 days, or null */
  minMoisture30d(deviceId: string, nowIso: string): Promise<number | null>;
  wateringTimes(plantId: string, sinceIso: string): Promise<number[]>;
  insertWaterings(plantId: string, rows: { at: string; before: number; after: number }[]): Promise<void>;
  openAlertKinds(plantId: string): Promise<AlertKind[]>;
  openAlerts(plantId: string, alerts: DesiredAlert[], atIso: string): Promise<void>;
  clearAlerts(plantId: string, kinds: AlertKind[], atIso: string): Promise<void>;
}

// Fallbacks when neither the plant nor its species has lines (PLAN.md 6.2 category defaults come later).
const DEFAULT_DRY = 30;
const DEFAULT_WET = 55;
const LOOKBACK_MS = 4 * 24 * 3600 * 1000;
const SAME_WATERING_MS = 30 * 60 * 1000;

export type EngineResult = { plantId: string; opened: AlertKind[]; cleared: AlertKind[]; waterings: number; openedAlerts: DesiredAlert[] };

export async function runEngine(store: EngineStore, deviceId: string, now: Date): Promise<EngineResult[]> {
  const plants = await store.plantsForDevice(deviceId);
  if (!plants.length) return [];
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const since = new Date(nowMs - LOOKBACK_MS).toISOString();
  const samples = await store.recentReadings(deviceId, since);
  const floor = Math.min(5, (await store.minMoisture30d(deviceId, nowIso)) ?? 5);
  const lastReadingAt = samples.length ? samples[samples.length - 1].t : null;

  const results: EngineResult[] = [];
  for (const p of plants) {
    const dryLine = p.dry_line ?? p.min_soil_moist ?? DEFAULT_DRY;
    const wetLine = p.wet_line ?? p.max_soil_moist ?? DEFAULT_WET;

    // 6.3: waterings found in the readings and not already stored (by time, ±30 min)
    const known = await store.wateringTimes(p.id, since);
    const detected = detectWaterings(samples.map((x) => ({ t: x.t, m: x.moisture })))
      .filter((w) => !known.some((k) => Math.abs(k - w.at) < SAME_WATERING_MS));
    if (detected.length) {
      await store.insertWaterings(p.id, detected.map((w) => ({ at: new Date(w.at).toISOString(), before: w.before, after: w.after })));
    }

    // 6.4: forecast from the readings since the last watering (or since the wettest point we have)
    const lastWater = Math.max(-Infinity, ...known, ...detected.map((w) => w.at));
    let from = lastWater;
    if (!Number.isFinite(from)) {
      let peak = samples[0];
      for (const x of samples) if (x.moisture != null && (peak?.moisture == null || x.moisture >= peak.moisture)) peak = x;
      from = peak?.t ?? nowMs;
    }
    const since6 = samples.filter((x) => x.t >= from).map((x) => ({ t: x.t, m: x.moisture }));
    const forecast = forecastDryLine(since6, dryLine, floor, nowMs);

    // 6.5: rules with hysteresis, then open/clear
    const openKinds = await store.openAlertKinds(p.id);
    const desired = evaluateRules({
      plant: { name: p.name, dryLine, wetLine, maxTemp: p.max_temp, minLightLux: p.min_light_lux },
      samples, now: nowMs, forecast, open: new Set(openKinds), lastReadingAt,
    });
    const { toOpen, toClear } = reconcile(openKinds, desired);
    if (toClear.length) await store.clearAlerts(p.id, toClear, nowIso);
    if (toOpen.length) await store.openAlerts(p.id, toOpen, nowIso);
    results.push({ plantId: p.id, opened: toOpen.map((a) => a.kind), cleared: toClear, waterings: detected.length, openedAlerts: toOpen });
  }
  return results;
}
