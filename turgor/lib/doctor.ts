// The plant doctor (PLAN.md 6.7). Pure parts: the context sent with every question (built on the
// server from the plant's own data, never raw rows) and the system prompt with the rules.
import type { PlantStatus } from './plant-status';

export const QUESTIONS_PER_DAY = 20;
export const MAX_QUESTION_CHARS = 500;
export const HISTORY_TURNS = 8;

const r1 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const r0 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? null : Math.round(v));

/** ISO time in Indian Standard Time, e.g. 2026-11-28T19:00+05:30 */
export function istIso(t: number) {
  const d = new Date(t + 330 * 60_000);
  return `${d.toISOString().slice(0, 16)}+05:30`;
}

export type DoctorInput = {
  plant: { name: string; species: string | null; location: string | null };
  status: PlantStatus;
  last7: { moistureMin: number | null; moistureMax: number | null; waterings: number[] };
  latestScan: { created_at: string; disease_label: string | null; confidence: number | null } | null;
  openAlerts: string[];
  now: number;
};

/** The JSON context from PLAN.md 6.7. Numbers are rounded so the model has nothing finer to "invent" from. */
export function buildDoctorContext({ plant, status, last7, latestScan, openAlerts, now }: DoctorInput) {
  const fc = status.forecast;
  return {
    plant: { name: plant.name, species: plant.species, location: plant.location },
    species_range: {
      soil_moist: status.ranges.moisture,
      light_lux: status.ranges.lux,
      temp: status.ranges.airTemp,
      humidity: status.ranges.humidity,
    },
    lines: { dry_line: status.lines.dry, wet_line: status.lines.wet },
    now: {
      time: istIso(now),
      moisture: r0(status.now.moisture), air_temp: r1(status.now.airTemp), rh: r0(status.now.rh),
      lux: r0(status.now.lux), soil_temp: r1(status.now.soilTemp),
      last_reading: status.lastReadingAt ? istIso(status.lastReadingAt) : null,
    },
    last_7_days: {
      moisture_min: r0(last7.moistureMin), moisture_max: r0(last7.moistureMax),
      good_light_hours_last_24h: r1(status.goodLightHours24h),
      waterings: last7.waterings.map(istIso),
    },
    forecast: fc.status === 'ok'
      ? { dry_line_at: istIso(fc.dryLineAt), confidence: fc.confidence, drying_per_day_pct: fc.ratePerDay }
      : { status: fc.status === 'learning' ? 'still learning how fast this pot dries' : 'soil is not drying right now' },
    health: { score: status.health.score, penalties: status.health.penalties.map((p) => [p.label, -Math.round(p.points)] as [string, number]) },
    latest_leaf_scan: latestScan
      ? { date: istIso(Date.parse(latestScan.created_at)), result: latestScan.disease_label ?? 'not sure', confidence: latestScan.confidence == null ? null : Math.round(Number(latestScan.confidence) * 100) / 100 }
      : null,
    open_alerts: openAlerts,
  };
}
export type DoctorContext = ReturnType<typeof buildDoctorContext>;

/** Decided by the server, not guessed by the model: Devanagari in the question means answer in Hindi. */
export function languageOf(message: string): 'hindi' | 'english' {
  return /[ऀ-ॿ]/.test(message) ? 'hindi' : 'english';
}

export function systemPrompt(context: DoctorContext, message?: string) {
  const lang = message == null ? null : languageOf(message);
  return [
    'You are the Turgor plant doctor. You help a home grower in India look after one plant, using only the data below.',
    'Rules:',
    '1. Answer in 2 to 4 short sentences, in plain words. No jargon unless the user asks for it.',
    '2. Use only the numbers in the data. Never estimate or invent a number (writing a time like 18:10 as 6:10 pm is fine). If something is not in the data, say you don\'t know.',
    '3. Give one clear action first, then the reason.',
    '4. Never diagnose a disease, pest or deficiency from sensor readings alone. If the user asks about spots, yellowing, insects or disease and there is no recent leaf scan, suggest a leaf scan. If there is a leaf scan, you may mention its result and its date.',
    '5. Reply in the same language as the user\'s latest message: English for English, Hindi in Devanagari for Hindi.',
    '6. You give advice, not a botanist\'s diagnosis. Times are Indian Standard Time. Do not use em dashes.',
    '',
    'Data (JSON):',
    JSON.stringify(context),
    ...(lang === 'hindi' ? ['', 'The user wrote in Hindi. Answer in Hindi, in Devanagari script.']
      : lang === 'english' ? ['', 'The user wrote in English (or Hindi in Latin letters). Answer in the same words and script they used, never in Devanagari.'] : []),
  ].join('\n');
}

// ---------------------------------------------------------------- answer checks (used by the eval)

const NUM = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g; // "1,200" is one number; "[2500,9000]" is two
const TIME = /(?<!\d)(\d{1,2}):(\d{2})(?!\d)/g; // also inside ISO stamps like T18:10+05:30

/** Every number written in `text`, as digits (e.g. "31%", "2.5", "1,200" → 31, 2.5, 1200). */
export function numbersIn(text: string) {
  return [...text.matchAll(NUM)].map((m) => Number(m[0].replace(/,/g, ''))).filter(Number.isFinite);
}

/**
 * Numbers in the answer that are not in the context. Small counts (0–4) are allowed, and clock times
 * count as known when they match a time in the data in 24- or 12-hour form (18:10 = 6:10).
 */
export function inventedNumbers(answer: string, context: DoctorContext) {
  const json = JSON.stringify(context);
  const known = new Set(numbersIn(json));
  const times = new Set<string>();
  for (const [, h, m] of json.matchAll(TIME)) { times.add(`${+h}:${m}`); times.add(`${+h % 12 || 12}:${m}`); }
  const invented: number[] = [];
  const rest = answer.replace(TIME, (_t, h: string, m: string) => {
    if (!times.has(`${+h}:${m}`)) invented.push(Number(`${h}.${m}`));
    return ' ';
  });
  return [...invented, ...numbersIn(rest).filter((n) => !known.has(n) && !(Number.isInteger(n) && n >= 0 && n <= 4))];
}

export function sentenceCount(answer: string) {
  return answer.split(/(?<=[.!?।])\s+/).map((s) => s.trim()).filter((s) => s.length > 1).length;
}
