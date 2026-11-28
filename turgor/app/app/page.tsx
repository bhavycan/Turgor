import { Suspense } from 'react';
import Link from 'next/link';
import { getDashboard } from '@/lib/data';
import { LiveDashboard } from '@/components/app/LiveDashboard';
import { PushToggle } from '@/components/pwa/PushToggle';

export default function DashboardPage() {
  return (
    <>
      <header className="app-head">
        <div>
          <h1 className="app-h1">Your plants</h1>
          <p className="app-muted">Live from your kits. The posture is the health readout.</p>
        </div>
        <Link href="/app/plants/new" className="app-btn app-btn-accent">Add a plant</Link>
      </header>
      <PushToggle compact />
      <Suspense fallback={<p className="app-small">Loading readings</p>}>
        <Dashboard />
      </Suspense>
    </>
  );
}

async function Dashboard() {
  const d = await getDashboard();
  return <LiveDashboard {...d} />;
}
