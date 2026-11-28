import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AppSidebar, SidebarShell } from '@/components/app/AppSidebar';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { PwaRegister } from '@/components/pwa/PwaRegister';
import './app.css';

export const metadata: Metadata = { title: 'Turgor' };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <PwaRegister />
      <Suspense fallback={<SidebarShell path={null} />}><AppSidebar /></Suspense>
      <main className="app-main" id="main">
        {isSupabaseConfigured() ? children : (
          <div className="app-panel">
            <h1 className="app-h1">Connect Supabase</h1>
            <p className="app-muted">The app needs a Supabase project for sign-in and readings. Copy <code>.env.example</code> to <code>.env.local</code>, fill in the project URL and keys, then run <code>node scripts/migrate.ts --seed</code>.</p>
          </div>
        )}
      </main>
    </div>
  );
}
