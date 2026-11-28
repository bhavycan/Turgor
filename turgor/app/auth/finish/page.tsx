import { Suspense } from 'react';
import { Logo } from '@/components/landing/Nav';
import { FinishSignIn } from './FinishSignIn';
import '../../app/app.css';

// The email link ends here with the session in the URL fragment (#access_token=…), which only the
// browser can read. It stores the session and continues to the app.
export default function FinishPage() {
  return (
    <main className="app-auth">
      <span className="app-brand"><Logo />turgor</span>
      <div className="app-card auth-card">
        <Suspense fallback={<p className="app-muted">Signing you in…</p>}>
          <FinishSignIn />
        </Suspense>
      </div>
    </main>
  );
}
