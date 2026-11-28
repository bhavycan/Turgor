import 'server-only';
// Sends alert notifications to the plant owner's phones (web push, VAPID).
import { sendNotification, setVapidDetails } from 'web-push';
import { createAdminClient } from '@/lib/supabase/admin';
import type { DesiredAlert } from '@/lib/rules';

export type OpenedAlert = DesiredAlert & { plantId: string };
export type PushMessage = { title: string; body: string; url: string; tag: string; urgent: boolean };

let configured: boolean | null = null;
function configure() {
  if (configured !== null) return configured;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  configured = !!(pub && priv);
  if (configured) setVapidDetails(process.env.VAPID_SUBJECT || 'https://turgor-theta.vercel.app', pub!, priv!);
  return configured;
}

/** Only alerts worth interrupting someone for become notifications; "info" (low light) stays in the app. */
export function toPushMessage(a: OpenedAlert, plantName: string): PushMessage | null {
  if (a.severity === 'info') return null;
  return { title: plantName, body: a.message, url: `/app/plants/${a.plantId}`, tag: `${a.plantId}:${a.kind}`, urgent: a.severity === 'urgent' };
}

/** Notifies each plant's owner about newly opened alerts. Never throws: alerts are already saved. */
export async function pushAlerts(alerts: OpenedAlert[]) {
  if (!alerts.length || !configure()) return { sent: 0, removed: 0 };
  const db = createAdminClient();
  if (!db) return { sent: 0, removed: 0 };
  let sent = 0, removed = 0;
  try {
    const plantIds = [...new Set(alerts.map((a) => a.plantId))];
    const { data: plants } = await db.from('plants').select('id, name, owner_id').in('id', plantIds);
    const owners = [...new Set((plants ?? []).map((p) => p.owner_id))];
    if (!owners.length) return { sent, removed };
    const { data: subs } = await db.from('push_subscriptions').select('id, owner_id, endpoint, p256dh, auth').in('owner_id', owners);
    for (const a of alerts) {
      const plant = plants?.find((p) => p.id === a.plantId);
      const msg = plant && toPushMessage(a, plant.name);
      if (!msg) continue;
      for (const s of (subs ?? []).filter((x) => x.owner_id === plant.owner_id)) {
        try {
          await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 6 * 3600, urgency: msg.urgent ? 'high' : 'normal' });
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) { await db.from('push_subscriptions').delete().eq('id', s.id); removed++; } // phone unsubscribed
          else console.error('push failed', code, (e as Error).message);
        }
      }
    }
  } catch (e) {
    console.error('pushAlerts failed', e);
  }
  return { sent, removed };
}
