// GET /api/cron/check: runs the rules for kits that have gone quiet, so "sensor offline" can open
// (an offline kit never calls /api/ingest). Schedule it every 5–15 minutes: Supabase pg_cron
// (pg_net) or any scheduler that can send `Authorization: Bearer <CRON_SECRET>`.
// Vercel Cron sends that header automatically, but Hobby plans only run crons daily.
import { getIngestStore } from '@/lib/ingest-store';
import { runEngine } from '@/lib/engine';
import { pushAlerts, type OpenedAlert } from '@/lib/push';
import { OFFLINE_AFTER_MS } from '@/lib/rules';

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const store = getIngestStore();
  if (!store) return Response.json({ error: 'Supabase is not configured on the server.' }, { status: 503 });

  const now = new Date();
  const quiet = await store.quietDevices(new Date(now.getTime() - OFFLINE_AFTER_MS).toISOString());
  const opened: string[] = [];
  const toPush: OpenedAlert[] = [];
  for (const id of quiet) {
    for (const r of await runEngine(store, id, now)) {
      opened.push(...r.opened.map((k) => `${r.plantId}:${k}`));
      toPush.push(...r.openedAlerts.map((a) => ({ ...a, plantId: r.plantId })));
    }
  }
  await pushAlerts(toPush); // "Your kit stopped sending readings…" reaches the phone
  return Response.json({ checked: quiet.length, opened }, { headers: { 'cache-control': 'no-store' } });
}
