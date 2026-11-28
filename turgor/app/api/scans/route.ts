// POST /api/scans: a leaf photo for one plant → Gemini vision → the app's decision → saved.
// Runs as the signed-in user: RLS checks the plant is theirs, Storage keeps photos in their folder.
import { createClient } from '@/lib/supabase/server';
import { GEMINI_MODEL, getGemini } from '@/lib/gemini';
import { decide, LEAF_SCHEMA, leafPrompt, SCANS_PER_DAY } from '@/lib/leaf';

const MAX_BYTES = 4_000_000;

export async function POST(req: Request) {
  const db = await createClient();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return Response.json({ error: 'Sign in first.' }, { status: 401 });

  const gemini = getGemini();
  if (!gemini) return Response.json({ error: 'Leaf scans need GEMINI_API_KEY on the server.' }, { status: 503 });

  const form = await req.formData();
  const plantId = String(form.get('plant_id') ?? '');
  const image = form.get('image');
  if (!/^[0-9a-f-]{36}$/i.test(plantId) || !(image instanceof Blob) || !image.size) return Response.json({ error: 'Send a photo and a plant.' }, { status: 400 });
  if (image.size > MAX_BYTES || !/^image\/(jpeg|png|webp)$/.test(image.type)) return Response.json({ error: 'Use a JPEG, PNG or WebP photo under 4 MB.' }, { status: 400 });

  const { data: plant } = await db.from('plants').select('id, name, species:species_profiles(pid, display_name)').eq('id', plantId).maybeSingle();
  if (!plant) return Response.json({ error: 'Plant not found.' }, { status: 404 });

  // Keep within the free tier: 20 scans per user per day (all plants together).
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await db.from('leaf_scans').select('id', { count: 'exact', head: true }).gte('created_at', since);
  if ((count ?? 0) >= SCANS_PER_DAY) return Response.json({ error: `That's ${SCANS_PER_DAY} scans today. Try again tomorrow.` }, { status: 429 });

  const species = (plant.species as unknown as { pid: string; display_name: string | null } | null);
  const bytes = Buffer.from(await image.arrayBuffer());
  let raw: unknown = null;
  try {
    const res = await gemini.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: 'user', parts: [{ inlineData: { mimeType: image.type, data: bytes.toString('base64') } }, { text: leafPrompt({ name: plant.name, species: species?.display_name ?? species?.pid }) }] }],
      config: { responseMimeType: 'application/json', responseJsonSchema: LEAF_SCHEMA, temperature: 0.2 },
    });
    raw = JSON.parse(res.text ?? 'null');
  } catch (e) {
    console.error('gemini leaf scan failed', e);
    return Response.json({ error: 'The scan service is busy. Try again in a minute.' }, { status: 502 });
  }
  const diagnosis = decide(raw);

  let image_path: string | null = null;
  if (diagnosis.kind !== 'unusable') {
    const path = `${auth.user.id}/${plantId}/${Date.now()}.jpg`;
    const { error } = await db.storage.from('leaf-scans').upload(path, bytes, { contentType: image.type });
    if (!error) image_path = path;
    await db.from('leaf_scans').insert({
      plant_id: plantId, image_path,
      species_guess: diagnosis.looksLike,
      disease_label: diagnosis.kind === 'sure' ? (diagnosis.top.healthy ? 'healthy' : diagnosis.top.label) : null,
      confidence: diagnosis.kind === 'sure' ? diagnosis.top.p : diagnosis.top3[0]?.p ?? null,
      top3: diagnosis.top3,
    });
  }
  return Response.json({ diagnosis });
}
