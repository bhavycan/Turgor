import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Logo } from '@/components/landing/Nav';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { LoginForm } from './LoginForm';
import '../app/app.css';

export const metadata: Metadata = { title: 'Sign in · Turgor' };

export default function LoginPage() {
  return (
    <main className="app-auth">
      <Link href="/" prefetch={false} className="app-brand"><Logo />turgor</Link>
      <div className="app-card auth-card">
        <h1 className="app-h1">Sign in</h1>
        <p className="app-muted">We email you a sign-in link. No password to remember.</p>
        {isSupabaseConfigured() ? (
          <Suspense fallback={null}><LoginForm /></Suspense>
        ) : (
          <p className="app-note">Sign-in needs Supabase. Add your project keys to <code>.env.local</code> (see <code>.env.example</code>).</p>
        )}
      </div>
    </main>
  );
}
