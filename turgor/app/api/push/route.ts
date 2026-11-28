// POST /api/push   { endpoint, keys: { p256dh, auth } }  → saves this phone for alert notifications
// DELETE /api/push { endpoint }                          → stops them
// Runs as the signed-in user; RLS keeps subscriptions owner-only.
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

const Sub = z.object({ endpoint: z.url().max(1000), keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }) });
const Endpoint = z.object({ endpoint: z.url().max(1000) });

async function user() {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  return { db, user: data.user };
}

export async function POST(req: Request) {
  const { db, user: u } = await user();
  if (!u) return Response.json({ error: 'Sign in first.' }, { status: 401 });
  const parsed = Sub.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid subscription.' }, { status: 400 });
  const { endpoint, keys } = parsed.data;
  await db.from('push_subscriptions').delete().eq('endpoint', endpoint); // re-subscribing replaces the old keys
  const { error } = await db.from('push_subscriptions').insert({ owner_id: u.id, endpoint, p256dh: keys.p256dh, auth: keys.auth, user_agent: req.headers.get('user-agent')?.slice(0, 200) ?? null });
  if (error) return Response.json({ error: 'Could not save.' }, { status: 400 });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const { db, user: u } = await user();
  if (!u) return Response.json({ error: 'Sign in first.' }, { status: 401 });
  const parsed = Endpoint.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid request.' }, { status: 400 });
  await db.from('push_subscriptions').delete().eq('endpoint', parsed.data.endpoint);
  return Response.json({ ok: true });
}
