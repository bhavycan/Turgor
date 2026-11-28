'use client';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { motion } from 'motion/react';
import { createClient } from '@/lib/supabase/client';

export function LoginForm() {
  const params = useSearchParams();
  const next = params.get('next') || '/app';
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>(params.get('error') ? 'error' : 'idle');
  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setState('sending');
    const { error } = await createClient().auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } });
    setState(error ? 'error' : 'sent');
  }

  if (state === 'sent') {
    return <p className="app-ok" role="status">Check your email. The link signs you in on this device.</p>;
  }
  return (
    <form onSubmit={sendLink} className="auth-form">
      <label className="app-label" htmlFor="email">Email</label>
      <input id="email" type="email" required autoComplete="email" className="app-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
      <motion.button whileTap={{ scale: 0.97 }} type="submit" className="app-btn app-btn-accent" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
      </motion.button>
      {state === 'error' && <p className="app-error" role="alert">That didn&apos;t work. Check the address and try again.</p>}
    </form>
  );
}
