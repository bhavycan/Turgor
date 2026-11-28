import { Suspense } from 'react';
import { getKit } from '@/lib/data';
import { KitManager } from '@/components/app/KitManager';

export default function KitPage() {
  return (
    <>
      <header className="app-head">
        <div>
          <h1 className="app-h1">Sensor kit</h1>
          <p className="app-muted">Four sensors. One ESP32. Each kit gets its own token and its own calibration.</p>
        </div>
      </header>
      <Suspense fallback={<p className="app-small">Loading your kits</p>}>
        <Kits />
      </Suspense>
    </>
  );
}

async function Kits() {
  const { devices } = await getKit();
  return <KitManager devices={devices} />;
}
