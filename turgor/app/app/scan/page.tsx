import { Suspense } from 'react';
import { createClient } from '@/lib/supabase/server';
import { requireUser } from '@/lib/data';
import { LeafScanner } from '@/components/app/LeafScanner';
import { isGeminiConfigured } from '@/lib/gemini';

export default function ScanPage() {
  return (
    <>
      <header className="app-head">
        <div>
          <h1 className="app-h1">Leaf scan</h1>
          <p className="app-muted">Gemini looks at a photo of one leaf for spots, blight, mildew and pests, and says when it isn&apos;t sure.</p>
        </div>
      </header>
      <Suspense fallback={<p className="app-small">Loading your plants</p>}>
        <Scanner />
      </Suspense>
    </>
  );
}

async function Scanner() {
  await requireUser();
  const db = await createClient();
  const { data } = await db.from('plants').select('id, name, species:species_profiles(pid, display_name)').order('created_at');
  return <LeafScanner enabled={isGeminiConfigured()} plants={(data ?? []) as unknown as Parameters<typeof LeafScanner>[0]['plants']} />;
}
