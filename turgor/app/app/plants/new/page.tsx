import { Suspense } from 'react';
import { getNewPlantOptions } from '@/lib/data';
import { AddPlantForm } from '@/components/app/AddPlantForm';

export default function NewPlantPage() {
  return (
    <>
      <header className="app-head">
        <div>
          <h1 className="app-h1">Add a plant</h1>
          <p className="app-muted">Pick its species so Turgor knows where it likes to live.</p>
        </div>
      </header>
      <Suspense fallback={<p className="app-small">Loading</p>}>
        <Form />
      </Suspense>
    </>
  );
}

async function Form() {
  const { devices } = await getNewPlantOptions();
  return <AddPlantForm devices={devices} />;
}
