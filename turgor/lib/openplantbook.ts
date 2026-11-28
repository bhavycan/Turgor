import 'server-only';
// Open Plantbook (PLAN.md 6.2): per-species ideal ranges. OAuth2 client credentials.
// Docs: https://open.plantbook.io/docs.html  Fields match species_profiles.
import { createAdminClient } from '@/lib/supabase/admin';
import defaults from '@/lib/species-defaults.json';

const API = 'https://open.plantbook.io/api/v1';
const WEEK = 7 * 86_400_000;
export type SpeciesHit = { pid: string; display_name: string; source: 'openplantbook' | 'cache' | 'category' };
export type SpeciesProfile = {
  pid: string; display_name: string | null;
  min_soil_moist: number | null; max_soil_moist: number | null; min_light_lux: number | null; max_light_lux: number | null;
  min_temp: number | null; max_temp: number | null; min_env_humid: number | null; max_env_humid: number | null;
  min_soil_ec: number | null; max_soil_ec: number | null; image_url: string | null;
};

const CATEGORY = Object.entries(defaults).filter(([k]) => !k.startsWith('_')) as unknown as [string, Record<string, number | string>][];
export const categoryPid = (k: string) => `category:${k}`;

let token: { value: string; until: number } | null = null;
export const isOpenPlantbookConfigured = () => !!(process.env.OPENPLANTBOOK_CLIENT_ID && process.env.OPENPLANTBOOK_CLIENT_SECRET);

async function accessToken() {
  if (token && token.until > Date.now() + 60_000) return token.value;
  const res = await fetch(`${API}/token/`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: process.env.OPENPLANTBOOK_CLIENT_ID!, client_secret: process.env.OPENPLANTBOOK_CLIENT_SECRET! }),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Open Plantbook token: ${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in?: number };
  token = { value: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return token.value;
}

async function opb<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${await accessToken()}` }, cache: 'no-store' });
  if (!res.ok) throw new Error(`Open Plantbook ${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

const n = (v: unknown) => (v == null || v === '' ? null : Number(v));

/** Species matching `q`: Open Plantbook when configured, cached rows, and the category defaults. */
export async function searchSpecies(q: string): Promise<SpeciesHit[]> {
  const query = q.trim().toLowerCase();
  const hits: SpeciesHit[] = [];
  if (query.length >= 2 && isOpenPlantbookConfigured()) {
    try {
      const r = await opb<{ results: { pid: string; display_pid?: string; alias?: string }[] }>(`/plant/search?alias=${encodeURIComponent(query)}&limit=12`);
      for (const x of r.results ?? []) hits.push({ pid: x.pid, display_name: x.display_pid || x.alias || x.pid, source: 'openplantbook' });
    } catch (e) {
      console.error(e);
    }
  }
  const db = createAdminClient();
  if (db && query.length >= 2) {
    const { data } = await db.from('species_profiles').select('pid, display_name').or(`pid.ilike.%${query.replace(/[%,()]/g, '')}%,display_name.ilike.%${query.replace(/[%,()]/g, '')}%`).limit(12);
    for (const x of data ?? []) if (!hits.some((h) => h.pid === x.pid) && !x.pid.startsWith('category:')) hits.push({ pid: x.pid, display_name: x.display_name ?? x.pid, source: 'cache' });
  }
  for (const [k, v] of CATEGORY) {
    const name = String(v.display_name);
    if (!query || name.toLowerCase().includes(query) || k.includes(query) || hits.length < 3) hits.push({ pid: categoryPid(k), display_name: `${name} (general ranges)`, source: 'category' });
  }
  return hits;
}

/** Makes sure `pid` exists in species_profiles (fetching from Open Plantbook weekly), and returns it. */
export async function ensureSpecies(pid: string): Promise<SpeciesProfile | null> {
  const db = createAdminClient();
  if (!db) return null;
  const { data: cached } = await db.from('species_profiles').select('*').eq('pid', pid).maybeSingle();
  if (cached && (pid.startsWith('category:') || Date.now() - Date.parse(cached.fetched_at) < WEEK)) return cached as SpeciesProfile;

  let row: Omit<SpeciesProfile, 'pid'> | null = null;
  if (pid.startsWith('category:')) {
    const v = (defaults as unknown as Record<string, Record<string, number | string>>)[pid.slice('category:'.length)];
    if (!v) return null;
    row = { display_name: String(v.display_name), min_soil_moist: n(v.min_soil_moist), max_soil_moist: n(v.max_soil_moist), min_light_lux: n(v.min_light_lux), max_light_lux: n(v.max_light_lux), min_temp: n(v.min_temp), max_temp: n(v.max_temp), min_env_humid: n(v.min_env_humid), max_env_humid: n(v.max_env_humid), min_soil_ec: null, max_soil_ec: null, image_url: null };
  } else if (isOpenPlantbookConfigured()) {
    try {
      const d = await opb<Record<string, unknown>>(`/plant/detail/${encodeURIComponent(pid)}/`);
      row = {
        display_name: String(d.display_pid ?? d.alias ?? pid),
        min_soil_moist: n(d.min_soil_moist), max_soil_moist: n(d.max_soil_moist),
        min_light_lux: n(d.min_light_lux), max_light_lux: n(d.max_light_lux),
        min_temp: n(d.min_temp), max_temp: n(d.max_temp),
        min_env_humid: n(d.min_env_humid), max_env_humid: n(d.max_env_humid),
        min_soil_ec: n(d.min_soil_ec), max_soil_ec: n(d.max_soil_ec),
        image_url: d.image_url ? String(d.image_url) : null,
      };
    } catch (e) {
      console.error(e);
      return (cached as SpeciesProfile) ?? null; // stale beats nothing
    }
  }
  if (!row) return (cached as SpeciesProfile) ?? null;
  const { data } = await db.from('species_profiles').upsert({ pid, ...row, fetched_at: new Date().toISOString() }).select('*').single();
  return data as SpeciesProfile;
}
