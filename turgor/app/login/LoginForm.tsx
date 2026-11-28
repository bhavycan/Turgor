'use client';
// Sign in by email. The server sends Supabase's standard sign-in email; its link works on any device.
// If the email template is later changed to include a code ({{ .Token }}), the code works here too.
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'motion/react';
import { createClient } from '@/lib/supabase/client';
import { sendSignInEmail } from './actions';

const LINK_ERRORS: Record<string, string> = {
  expired: 'That sign-in link has expired or was already used. Ask for a new one below.',
  'other-browser': "That link was opened in a different browser than the one you asked from. Ask for a new link below; new links work anywhere.",
  link: "That sign-in link didn't work. Ask for a new one below.",
};

function explain(e: { message?: string; status?: number; code?: string } | null) {
  if (!e) return null;
  const m = (e.message ?? '').toLowerCase();
  if (e.status === 429 || m.includes('rate limit') || e.code === 'over_email_send_rate_limit') {
    return 'Too many sign-in emails for now. The free email service sends only a few per hour. Use the newest email you already have, or try again later.';
  }
  if (m.includes('expired') || m.includes('invalid') || e.code === 'otp_expired') return 'That code is wrong or has expired. Check the newest email.';
  if (m.includes('signup') && m.includes('disabled')) return 'New sign-ups are turned off for this app.';
  return e.message ? `Sign-in failed: ${e.message}` : 'Sign-in failed. Try again.';
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next') || '/app';
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'sent' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(LINK_ERRORS[params.get('error') ?? ''] ?? null);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true); setError(null);
    const r = await sendSignInEmail(email, next);
    setBusy(false);
    if (!r.ok) { setError(explain(r)); return; }
    setStep('sent');
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { error: err } = await createClient().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (err) { setError(explain(err)); return; }
    router.replace(next);
    router.refresh();
  }

  if (step === 'sent') {
    return (
      <div className="auth-form">
        <p className="app-ok" role="status">Check your email ({email.trim()}) and tap the sign-in link. It works on any device.</p>
        <p className="app-small">No email after a minute? Check spam, or ask again.</p>
        <motion.button whileTap={{ scale: 0.97 }} type="button" className="app-btn app-btn-ghost" disabled={busy} onClick={() => send()}>
          {busy ? 'Sending…' : 'Send it again'}
        </motion.button>
        <button type="button" className="app-btn app-btn-plain" onClick={() => setStep('code')}>The email has a code instead</button>
        <button type="button" className="app-btn app-btn-plain" onClick={() => { setStep('email'); setError(null); }}>Use a different email</button>
        {error && <p className="app-error" role="alert">{error}</p>}
      </div>
    );
  }

  if (step === 'code') {
    return (
      <form onSubmit={verify} className="auth-form">
        <label className="app-label" htmlFor="code">Code from the email</label>
        <input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" maxLength={10} required className="app-input"
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" autoFocus />
        <motion.button whileTap={{ scale: 0.97 }} type="submit" className="app-btn app-btn-accent" disabled={busy || code.length < 6}>
          {busy ? 'Checking…' : 'Sign in'}
        </motion.button>
        <button type="button" className="app-btn app-btn-plain" onClick={() => { setStep('email'); setCode(''); setError(null); }}>Back</button>
        {error && <p className="app-error" role="alert">{error}</p>}
      </form>
    );
  }

  return (
    <form onSubmit={send} className="auth-form">
      <label className="app-label" htmlFor="email">Email</label>
      <input id="email" type="email" required autoComplete="email" className="app-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
      <motion.button whileTap={{ scale: 0.97 }} type="submit" className="app-btn app-btn-accent" disabled={busy}>
        {busy ? 'Sending…' : 'Email me a sign-in link'}
      </motion.button>
      <button type="button" className="app-btn app-btn-plain" disabled={!email.trim()} onClick={() => { setError(null); setStep('code'); }}>I have a code</button>
      {error && <p className="app-error" role="alert">{error}</p>}
    </form>
  );
}
