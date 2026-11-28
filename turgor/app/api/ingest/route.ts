// POST /api/ingest: the ESP32 posts readings here (PLAN.md section 5).
// Auth: `Authorization: Bearer <DEVICE_TOKEN>`. Body: one reading or `{ "batch": [...] }`.
import { asReadings, bearerToken, buildRows, firmwareOf, hashToken, parseIngestBody } from '@/lib/ingest';
import { getIngestStore } from '@/lib/ingest-store';
import { runEngine } from '@/lib/engine';
import { pushAlerts } from '@/lib/push';

const MAX_BODY_BYTES = 64 * 1024;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export async function POST(req: Request) {
  const token = bearerToken(req.headers.get('authorization'));
  if (!token) return json({ error: 'Missing device token. Send "Authorization: Bearer <DEVICE_TOKEN>".' }, 401);

  const store = getIngestStore();
  if (!store) return json({ error: 'Supabase is not configured on the server.' }, 503);

  const device = await store.deviceByTokenHash(hashToken(token));
  if (!device) return json({ error: 'Unknown device token.' }, 401);

  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return json({ error: 'Body too large.' }, 413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ error: 'Body is not valid JSON.' }, 400);
  }
  const parsed = parseIngestBody(raw);
  if (!parsed.success) {
    return json({ error: 'Invalid reading.', issues: parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`) }, 400);
  }

  const readings = asReadings(parsed.data);
  const now = new Date();
  const { rows, dropped } = buildRows(device, readings, await store.lastReading(device.id), now);
  const inserted = await store.insertReadings(rows);
  await store.touchDevice(device.id, now.toISOString(), firmwareOf(readings));

  // Rules run on every ingest (Phase 5). A rules failure must never lose the reading itself.
  let engine: { plantId: string; opened: string[]; cleared: string[]; waterings: number }[] | { error: string } = [];
  try {
    const results = await runEngine(store, device.id, now);
    engine = results.map(({ plantId, opened, cleared, waterings }) => ({ plantId, opened, cleared, waterings }));
    // new urgent/warn alerts go to the owner's phones (PWA push)
    await pushAlerts(results.flatMap((r) => r.openedAlerts.map((a) => ({ ...a, plantId: r.plantId }))));
  } catch (e) {
    console.error('rules engine failed', e);
    engine = { error: 'rules engine failed' };
  }

  return json({ ok: true, received: readings.length, inserted, duplicates: rows.length - inserted, dropped, engine });
}
