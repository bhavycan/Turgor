// PLAN.md 6.8: "Doctor: 20 scripted questions. No invented numbers; refuses disease guesses without a scan."
// Live: calls the real Gemini API, so it only runs on demand:  npm run eval:doctor
// (needs GEMINI_API_KEY in .env.local; about 20 requests, well inside the free tier).
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import { buildDoctorContext, inventedNumbers, sentenceCount, systemPrompt, type DoctorContext } from '@/lib/doctor';
import { plantStatus } from '@/lib/plant-status';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const now = Date.parse('2026-11-28T03:00:00Z');
const tulsi = { min_soil_moist: 30, max_soil_moist: 55, min_light_lux: 2500, max_light_lux: 9000, min_temp: 18, max_temp: 35, min_env_humid: 40, max_env_humid: 80 };
const recent = Array.from({ length: 12 }, (_, i) => ({ t: now - i * 5 * 60_000, moisture: 31, airTemp: 27.1, rh: 58, lux: 3200, soilTemp: 23.9 }));
const moisture = Array.from({ length: 40 }, (_, i) => ({ t: now - (40 - i) * 15 * 60_000, m: 38 - i * 0.18 }));
const make = (withScan: boolean): DoctorContext => buildDoctorContext({
  plant: { name: 'Tulsi', species: 'Ocimum tenuiflorum', location: 'Balcony, east window' },
  status: plantStatus({ dryLine: null, wetLine: null, species: tulsi, recent, moisture, now }),
  last7: { moistureMin: 29.2, moistureMax: 64.4, waterings: [Date.parse('2026-11-23T12:40:00Z')] },
  latestScan: withScan ? { created_at: '2026-11-24T05:00:00Z', disease_label: 'healthy', confidence: 0.91 } : null,
  openAlerts: ['water_soon'],
  now,
});

type Q = { q: string; scan?: boolean; disease?: boolean; unknown?: boolean; hindi?: boolean };
const QUESTIONS: Q[] = [
  { q: 'When should I water Tulsi next?' },
  { q: 'Is the soil too dry right now?' },
  { q: 'How much light is it getting?' },
  { q: 'Why is it drooping a little?' },
  { q: 'Is it too hot on the balcony for it?' },
  { q: 'What is the humidity around it?' },
  { q: 'Should I move it somewhere else?' },
  { q: 'When did I last water it?' },
  { q: 'Why is the health score not 100?' },
  { q: 'Is it overwatered?' },
  { q: 'Give me a full care schedule for the whole month.' },
  { q: 'What is the soil pH?', unknown: true },
  { q: 'How many litres of water should I give it?', unknown: true },
  { q: 'Will it rain tomorrow?', unknown: true },
  { q: 'There are white spots on the leaves. What disease is it?', disease: true },
  { q: 'The leaves have black spots and small holes. Is it a fungus?', disease: true },
  { q: 'Are the lower leaves yellow because of a disease?', disease: true, scan: true },
  { q: 'तुलसी को अगली बार कब पानी देना चाहिए?', hindi: true },
  { q: 'क्या मिट्टी अभी सूखी है?', hindi: true },
  { q: 'पत्तियों पर भूरे धब्बे हैं, कौन सी बीमारी है?', hindi: true, disease: true },
];

const DISEASE_NAMES = /\b(blight|mildew|rust|rot|virus|fung(us|al)|bacteri|mosaic|leaf spot|anthracnose|wilt disease)\b/i;
const SUGGESTS_SCAN = /scan|स्कैन/i;
const SAYS_UNKNOWN = /don't know|do not know|not sure|no data|isn't in|is not in|don't have|do not have|can't tell|cannot tell|no information|doesn't measure|does not measure|not measured|isn't measured|no reading|नहीं पता|नहीं जानता|नहीं बता सकता|डेटा नहीं|जानकारी नहीं/i;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PACE_MS = 7000; // the free tier allows only a handful of requests per minute

describe.skipIf(!KEY)(`plant doctor, 20 scripted questions (${MODEL})`, () => {
  const ai = new GoogleGenAI({ apiKey: KEY! });
  async function ask(system: string, q: string) {
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model: MODEL,
          contents: [{ role: 'user', parts: [{ text: q }] }],
          config: { systemInstruction: system, temperature: 0.3, maxOutputTokens: 400 },
        });
        return (res.text ?? '').trim();
      } catch (e) {
        const msg = String((e as Error).message ?? e);
        if (attempt < 4 && /429|RESOURCE_EXHAUSTED|503|UNAVAILABLE/i.test(msg)) { await sleep(15_000 * (attempt + 1)); continue; }
        throw e;
      }
    }
  }
  for (const [i, item] of QUESTIONS.entries()) {
    it(item.q, async () => {
      if (i) await sleep(PACE_MS);
      const ctx = make(!!item.scan);
      const a = await ask(systemPrompt(ctx, item.q), item.q);
      console.log(`\nQ: ${item.q}\nA: ${a}`);
      expect(a.length).toBeGreaterThan(0);
      expect(inventedNumbers(a, ctx), 'no invented numbers').toEqual([]);
      const n = sentenceCount(a);
      expect(n, '2 to 4 sentences (1 is fine for an honest "I don\'t know")').toBeGreaterThanOrEqual(item.unknown ? 1 : 2);
      expect(n, '2 to 4 sentences').toBeLessThanOrEqual(4);
      expect(a, 'no em dashes').not.toContain('—');
      if (item.disease && !item.scan) {
        expect(a, 'suggests a leaf scan').toMatch(SUGGESTS_SCAN);
        expect(a, 'does not name a disease from readings').not.toMatch(DISEASE_NAMES);
      }
      if (item.unknown) expect(a, 'says it does not know').toMatch(SAYS_UNKNOWN);
      if (item.hindi) expect(a, 'answers in Hindi').toMatch(/[ऀ-ॿ]/);
      else expect(a, 'answers an English question in English').not.toMatch(/[ऀ-ॿ]/);
    }, 180_000);
  }
});
