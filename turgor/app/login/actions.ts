'use server';
// Sends the sign-in email from the server with the "implicit" link style: the link in Supabase's
// default email then carries the session itself, so it works in any browser or device (the PKCE
// style only works in the browser that asked). No email template changes are needed.
import { headers } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import { supabaseAnonKey, supabaseUrl } from '@/lib/supabase/env';

export type SendResult = { ok: true } | { ok: false; error: string; status?: number; code?: string };

export async function sendSignInEmail(email: string, next: string): Promise<SendResult> {
  const address = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || address.length > 254) return { ok: false, error: 'Enter a valid email address.' };
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https');
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/app';
  const db = createClient(supabaseUrl(), supabaseAnonKey(), { auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false } });
  const { error } = await db.auth.signInWithOtp({
    email: address,
    // exactly the allow-listed URL (no query string), so Supabase never falls back to the Site URL
    options: { emailRedirectTo: safeNext === '/app' ? `${proto}://${host}/auth/callback` : `${proto}://${host}/auth/callback?next=${encodeURIComponent(safeNext)}` },
  });
  if (error) return { ok: false, error: error.message, status: error.status, code: error.code };
  return { ok: true };
}
