// Leaf photo check (PLAN.md 6.6, now using Gemini vision instead of a trained model).
// Gemini returns a fixed JSON shape; the app, not the model, decides what to show:
// a result only at confidence ≥ 0.6, otherwise "Not sure" with the 3 closest matches.
import { z } from 'zod';

export const THRESHOLD = 0.6;
export const NOT_SURE_COPY = 'Not sure. Here are the 3 closest matches. Try a sharper photo in daylight.';
export const UNUSABLE_COPY = "That doesn't look like a clear photo of a leaf. Try one leaf, close up, in daylight.";
export const SCANS_PER_DAY = 20;

/** JSON schema Gemini must answer in (responseJsonSchema). */
export const LEAF_SCHEMA = {
  type: 'object',
  properties: {
    photo_ok: { type: 'boolean', description: 'true only if the photo clearly shows at least one plant leaf in focus' },
    looks_like: { type: 'string', description: 'common name of the plant the leaf seems to belong to, or "unknown"' },
    matches: {
      type: 'array',
      description: 'the 3 most likely findings, most likely first. Use "Healthy" when nothing is wrong.',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'short plain name, e.g. "Early blight", "Powdery mildew", "Spider mites", "Sunscorch", "Healthy"' },
          confidence: { type: 'number', description: '0 to 1' },
        },
        required: ['label', 'confidence'],
      },
    },
    steps: {
      type: 'array',
      description: '2 or 3 short, plain care steps for the most likely finding. Home-garden advice only.',
      items: { type: 'string' },
    },
  },
  required: ['photo_ok', 'looks_like', 'matches', 'steps'],
} as const;

const Answer = z.object({
  photo_ok: z.boolean(),
  looks_like: z.string().max(80).catch('unknown'),
  matches: z.array(z.object({ label: z.string().min(1).max(60), confidence: z.number() })).max(6),
  steps: z.array(z.string().max(240)).max(5),
});
export type LeafAnswer = z.infer<typeof Answer>;

export type Match = { label: string; p: number; healthy: boolean };
export type Diagnosis =
  | { kind: 'sure'; top: Match; top3: Match[]; title: string; steps: string[]; looksLike: string | null }
  | { kind: 'not-sure'; top3: Match[]; message: string; looksLike: string | null }
  | { kind: 'unusable'; message: string };

export function leafPrompt(plant: { name: string; species?: string | null }) {
  return [
    `This is a photo of one leaf from a home plant called "${plant.name}"${plant.species ? `, species ${plant.species}` : ''}.`,
    'Look only at what is visible. Check for fungal spots, blight, mildew, rust, bacterial spots, pests (mites, aphids, whitefly, scale), viral mottling, nutrient yellowing, sunscorch and overwatering damage.',
    'Give the 3 most likely findings with honest confidences between 0 and 1 that add up to about 1. If the leaf looks fine, the top finding is "Healthy".',
    'If you cannot tell, keep every confidence low rather than guessing. If the photo is blurry, too dark, or not a leaf, set photo_ok to false.',
    'Write care steps in plain words a beginner can follow, no brand names, no chemicals stronger than a general garden fungicide.',
  ].join('\n');
}

/** Validates Gemini's JSON and turns it into what the user sees. Never trusts the model blindly. */
export function decide(raw: unknown, threshold = THRESHOLD): Diagnosis {
  const parsed = Answer.safeParse(raw);
  if (!parsed.success || !parsed.data.photo_ok || !parsed.data.matches.length) return { kind: 'unusable', message: UNUSABLE_COPY };
  const a = parsed.data;
  const total = a.matches.reduce((s, m) => s + Math.max(0, m.confidence), 0);
  const scale = total > 1 ? 1 / total : 1; // models sometimes overshoot; never inflate
  const top3 = a.matches
    .map((m) => ({ label: m.label.trim(), p: Math.max(0, Math.min(1, m.confidence * scale)), healthy: /^healthy$/i.test(m.label.trim()) }))
    .sort((x, y) => y.p - x.p)
    .slice(0, 3);
  const looksLike = a.looks_like && !/^unknown$/i.test(a.looks_like) ? a.looks_like : null;
  const top = top3[0];
  if (top.p < threshold) return { kind: 'not-sure', top3, message: NOT_SURE_COPY, looksLike };
  const steps = a.steps.map((s) => s.trim()).filter(Boolean).slice(0, 3);
  return {
    kind: 'sure', top, top3, looksLike,
    title: top.healthy ? 'Looks healthy' : `${top.label}, likely`,
    steps: top.healthy && steps.length < 2 ? ['No spots, pests or mould found on this leaf.', 'Keep watering by the soil reading, not by the calendar.'] : steps,
  };
}

/** Centre square crop of a w×h source: [sx, sy, side]. */
export function centerSquare(w: number, h: number): [number, number, number] {
  const side = Math.min(w, h);
  return [Math.floor((w - side) / 2), Math.floor((h - side) / 2), side];
}
