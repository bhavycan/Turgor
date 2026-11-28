import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getDoctorHistory, getPlantDetail } from '@/lib/data';
import { isGeminiConfigured } from '@/lib/gemini';
import { DoctorChat } from '@/components/app/DoctorChat';
import { PlantDetail } from '@/components/app/PlantDetail';

export default function PlantPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="app-small">Loading readings</p>}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await getPlantDetail(id);
  if (!d) notFound();
  const history = await getDoctorHistory(id);
  return (
    <PlantDetail {...d}>
      <DoctorChat plantId={id} plantName={d.plant.name} initial={history} enabled={isGeminiConfigured()} />
    </PlantDetail>
  );
}
