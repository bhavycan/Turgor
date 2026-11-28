// The app decides what to show from Gemini's answer; these pin that logic down.
import { describe, expect, it } from 'vitest';
import { centerSquare, decide, leafPrompt, NOT_SURE_COPY, UNUSABLE_COPY } from '@/lib/leaf';

const answer = (matches: [string, number][], extra: Partial<{ photo_ok: boolean; steps: string[]; looks_like: string }> = {}) => ({
  photo_ok: true, looks_like: 'Tomato', steps: ['Remove lower leaves with brown rings.', 'Water the soil, not the leaves.'],
  matches: matches.map(([label, confidence]) => ({ label, confidence })), ...extra,
});

describe('leaf scan decision (6.6)', () => {
  it('shows the top finding at 0.6 or more, with 2–3 care steps', () => {
    const d = decide(answer([['Early blight', 0.78], ['Septoria leaf spot', 0.14], ['Healthy', 0.08]]));
    expect(d).toMatchObject({ kind: 'sure', title: 'Early blight, likely', looksLike: 'Tomato' });
    if (d.kind === 'sure') expect(d.steps).toHaveLength(2);
  });

  it('says "Not sure" below 0.6, with the 3 closest matches', () => {
    const d = decide(answer([['Early blight', 0.4], ['Target spot', 0.35], ['Septoria leaf spot', 0.2], ['Healthy', 0.05]]));
    expect(d.kind).toBe('not-sure');
    if (d.kind !== 'not-sure') return;
    expect(d.message).toBe(NOT_SURE_COPY);
    expect(d.top3.map((m) => m.label)).toEqual(['Early blight', 'Target spot', 'Septoria leaf spot']);
  });

  it('never inflates confidence: overshooting numbers are scaled down to sum to 1', () => {
    const d = decide(answer([['Powdery mildew', 0.9], ['Healthy', 0.9]]));
    expect(d.kind).toBe('not-sure'); // 0.9 / 1.8 = 0.5
  });

  it('healthy leaves get the healthy note', () => {
    const d = decide(answer([['Healthy', 0.92], ['Early blight', 0.05]], { steps: [] }));
    expect(d).toMatchObject({ kind: 'sure', title: 'Looks healthy' });
    if (d.kind === 'sure') expect(d.steps.length).toBeGreaterThanOrEqual(2);
  });

  it('asks for a better photo when it is blurry, dark, not a leaf, or the answer is malformed', () => {
    expect(decide(answer([['Healthy', 0.9]], { photo_ok: false }))).toEqual({ kind: 'unusable', message: UNUSABLE_COPY });
    expect(decide({ nonsense: true }).kind).toBe('unusable');
    expect(decide(null).kind).toBe('unusable');
    expect(decide(answer([])).kind).toBe('unusable');
  });

  it('caps care steps at 3 and treats "unknown" plants as unknown', () => {
    const d = decide(answer([['Spider mites', 0.8]], { steps: ['a', 'b', 'c', 'd'], looks_like: 'unknown' }));
    expect(d.kind === 'sure' && d.steps).toEqual(['a', 'b', 'c']);
    expect(d.kind === 'sure' && d.looksLike).toBeNull();
  });

  it('builds a prompt that names the plant and asks for low confidence instead of guesses', () => {
    const p = leafPrompt({ name: 'Tulsi', species: 'ocimum tenuiflorum' });
    expect(p).toContain('"Tulsi", species ocimum tenuiflorum');
    expect(p).toMatch(/keep every confidence low rather than guessing/);
    expect(centerSquare(1280, 720)).toEqual([280, 0, 720]);
  });
});
