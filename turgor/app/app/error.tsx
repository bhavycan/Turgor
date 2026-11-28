'use client';
// Error state for the app pages: plain words, a retry, and no stack traces on screen.
import { useEffect } from 'react';
import Link from 'next/link';

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="app-panel" role="alert">
      <h1 className="app-h1">Something went wrong.</h1>
      <p className="app-muted">Your readings are safe. This page couldn&apos;t load, usually because the connection dropped. Try again in a moment.</p>
      <p style={{ marginTop: 20, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="app-btn app-btn-accent" onClick={reset}>Try again</button>
        <Link href="/app" className="app-btn app-btn-ghost">Back to the dashboard</Link>
      </p>
      {error.digest && <p className="app-small" style={{ marginTop: 16 }}>Reference: {error.digest}</p>}
    </div>
  );
}
