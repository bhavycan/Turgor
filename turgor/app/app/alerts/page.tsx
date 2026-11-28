import { Suspense } from 'react';
import { getAlerts } from '@/lib/data';
import { AlertCard } from '@/components/app/AlertCard';
import { PushToggle } from '@/components/pwa/PushToggle';

export default function AlertsPage() {
  return (
    <>
      <header className="app-head">
        <div>
          <h1 className="app-h1">Alerts</h1>
          <p className="app-muted">What Turgor told you in the last 30 days.</p>
        </div>
      </header>
      <PushToggle />
      <Suspense fallback={<p className="app-small">Loading alerts</p>}>
        <Alerts />
      </Suspense>
    </>
  );
}

async function Alerts() {
  const { alerts, plants } = await getAlerts();
  const name = (id: string) => plants.find((p) => p.id === id)?.name;
  const open = alerts.filter((a) => !a.cleared_at), cleared = alerts.filter((a) => a.cleared_at);
  return (
    <>
      <section className="app-section" style={{ marginTop: 0 }}>
        <h2 className="app-h2">Open</h2>
        {open.length ? <ul className="alert-list">{open.map((a) => <AlertCard key={a.id} alert={{ ...a, plantName: name(a.plant_id) }} />)}</ul>
          : <p className="app-muted">Nothing needs doing right now.</p>}
      </section>
      <section className="app-section">
        <h2 className="app-h2">Resolved</h2>
        {cleared.length ? <ul className="alert-list">{cleared.map((a) => <AlertCard key={a.id} alert={{ ...a, plantName: name(a.plant_id) }} />)}</ul>
          : <p className="app-muted">No resolved alerts yet.</p>}
      </section>
    </>
  );
}
