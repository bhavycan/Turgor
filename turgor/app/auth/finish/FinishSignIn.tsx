'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export function FinishSignIn() {
  const params = useSearchParams();
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    const next = params.get('next');
    const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/app';
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const access_token = hash.get('access_token'), refresh_token = hash.get('refresh_token');
    const hashError = hash.get('error_code') ?? hash.get('error');
    history.replaceState(null, '', window.location.pathname + window.location.search); // never leave tokens in the address bar
    if (!access_token || !refresh_token) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off result of reading the URL on arrival
      setFailed(hashError === 'otp_expired' ? 'That sign-in link has expired or was already used.' : "That sign-in link didn't work.");
      return;
    }
    createClient().auth.setSession({ access_token, refresh_token }).then(({ error }) => {
      if (error) setFailed("That sign-in link didn't work.");
      else window.location.replace(target); // full load so the server sees the new session cookie
    });
  }, [params]);

  if (!failed) return <p className="app-muted" role="status">Signing you in…</p>;
  return (
    <>
      <h1 className="app-h1">Sign in again</h1>
      <p className="app-muted">{failed} Ask for a new link and use the newest email.</p>
      <p style={{ marginTop: 20 }}><Link href="/login" className="app-btn app-btn-accent">Back to sign in</Link></p>
    </>
  );
}
