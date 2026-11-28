// Email links land here: /auth/confirm?token_hash=…&type=email&next=/app
// Unlike the code exchange in /auth/callback, this works in any browser or device, because the
// link itself carries everything needed (no code verifier stored in the original browser).
import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/app');
const TYPES = new Set(['email', 'magiclink', 'signup', 'invite', 'recovery', 'email_change']);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') ?? 'email';
  const next = safeNext(url.searchParams.get('next'));
  if (tokenHash && TYPES.has(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
    console.error('auth confirm failed', error.code, error.message);
    const to = new URL('/login', url.origin);
    to.searchParams.set('error', error.code === 'otp_expired' ? 'expired' : 'link');
    return NextResponse.redirect(to);
  }
  return NextResponse.redirect(new URL('/login?error=link', url.origin));
}
