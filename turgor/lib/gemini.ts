import 'server-only';
// Google Gemini (free tier) for the leaf scan and the plant doctor. Server only: the key never
// reaches the browser. On the free tier Google may use requests to improve its products; the app
// says so where photos and questions are sent.
import { GoogleGenAI } from '@google/genai';

/** Free-tier model with image input. Override with GEMINI_MODEL. */
export const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

let client: GoogleGenAI | null = null;
export function getGemini() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  client ??= new GoogleGenAI({ apiKey: key });
  return client;
}

export const isGeminiConfigured = () => !!process.env.GEMINI_API_KEY;
