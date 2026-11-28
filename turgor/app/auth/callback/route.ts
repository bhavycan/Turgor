// Older-style email links land here with a one-time code; swap it for a session cookie.
// This only works in the same browser that asked for the link (it holds the code verifier),
// so failures explain that and point to the 6-digit code instead.
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/app');

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const next = safeNext(url.searchParams.get('next'));
  const to = new URL('/login', url.origin);

  // Supabase sends errors back as query parameters (for example an expired link)
  const errCode = url.searchParams.get('error_code');
  if (errCode) {
    console.error('auth callback error', errCode, url.searchParams.get('error_description'));
    to.searchParams.set('error', errCode === 'otp_expired' ? 'expired' : 'link');
    return NextResponse.redirect(to);
  }
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
    console.error('auth code exchange failed', error.code, error.message);
    to.searchParams.set('error', 'other-browser');
    return NextResponse.redirect(to);
  }
  // Link-style emails (sent by the server, implicit flow) put the session in the URL fragment, which
  // never reaches the server. Browsers keep the fragment across a redirect, so the finish page reads it.
  const finish = new URL('/auth/finish', url.origin);
  finish.searchParams.set('next', next);
  return NextResponse.redirect(finish);
}
