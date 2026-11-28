// GET /api/species?q=tulsi   search (Open Plantbook proxy + cache + category defaults)
// GET /api/species?pid=...   fetch and cache one species' ranges
import { createClient } from '@/lib/supabase/server';
import { ensureSpecies, searchSpecies } from '@/lib/openplantbook';

export async function GET(req: Request) {
  const db = await createClient();
  const { data } = await db.auth.getUser();
  if (!data.user) return Response.json({ error: 'Sign in first.' }, { status: 401 });

  const url = new URL(req.url);
  const pid = url.searchParams.get('pid');
  if (pid) {
    const species = await ensureSpecies(pid);
    return species ? Response.json({ species }) : Response.json({ error: 'Species not found.' }, { status: 404 });
  }
  const q = (url.searchParams.get('q') ?? '').slice(0, 60);
  return Response.json({ results: await searchSpecies(q) });
}
