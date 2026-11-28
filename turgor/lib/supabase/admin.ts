import 'server-only';
// Service-role client: bypasses RLS. Server only (device ingest, rules engine). Never import from client code.
import { createClient } from '@supabase/supabase-js';
import { supabaseUrl } from './env';

export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY; // "service_role" (older) or "secret" (newer)
  const url = supabaseUrl();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
