'use client';
// Supabase Realtime only delivers rows the user may see (RLS), so a channel must join with the
// user's access token. The browser client loads the session from cookies asynchronously; subscribing
// before that joins anonymously and receives nothing. This waits for the session first.
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';

type Opts = { table: string; filter: string; event: 'INSERT' | 'UPDATE' | '*' };

export function subscribeAsUser<T extends Record<string, unknown>>(name: string, opts: Opts, onChange: (p: RealtimePostgresChangesPayload<T>) => void) {
  const db = createClient();
  let channel: RealtimeChannel | null = null;
  let closed = false;
  (async () => {
    const { data } = await db.auth.getSession();
    if (closed) return;
    if (data.session) await db.realtime.setAuth(data.session.access_token);
    if (closed) return;
    channel = db.channel(name)
      .on('postgres_changes' as never, { event: opts.event, schema: 'public', table: opts.table, filter: opts.filter }, onChange as never)
      .subscribe();
  })();
  return () => {
    closed = true;
    if (channel) db.removeChannel(channel);
  };
}
