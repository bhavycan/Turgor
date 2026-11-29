'use server';
// Server actions for the app. They run as the signed-in user; Row Level Security checks ownership.
import { randomBytes, createHash } from 'node:crypto';
import { redirect } from 'next/navigation';
import { refresh } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getUser } from '@/lib/data';

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** "Log a watering" for when the sensor misses one (PLAN.md 6.3). */
export async function logWatering(plantId: string): Promise<Result> {
  const db = await createClient();
  const { error } = await db.from('waterings').insert({ plant_id: plantId, at: new Date().toISOString(), source: 'manual' });
  if (error) return { ok: false, error: 'Could not log the watering.' };
  refresh();
  return { ok: true };
}

export async function createPlant(_: unknown, form: FormData): Promise<Result<{ id: string }> | undefined> {
  const user = await getUser();
  if (!user) redirect('/login');
  const name = String(form.get('name') ?? '').trim();
  const species = String(form.get('species_pid') ?? '').trim() || null;
  const device = String(form.get('device_id') ?? '').trim() || null;
  const location = String(form.get('location') ?? '').trim() || null;
  if (!name) return { ok: false, error: 'Give the plant a name.' };
  const db = await createClient();
  const { data, error } = await db.from('plants').insert({ owner_id: user.id, name, species_pid: species, device_id: device, location }).select('id').single();
  if (error) return { ok: false, error: 'Could not add the plant.' };
  redirect(`/app/plants/${data.id}`);
}

const newToken = () => `tg_${randomBytes(24).toString('base64url')}`;
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

/** Creates a kit and returns its token. Only the hash is stored, so the token is shown once. */
export async function createDevice(name: string): Promise<Result<{ id: string; token: string }>> {
  const user = await getUser();
  if (!user) return { ok: false, error: 'Sign in first.' };
  const token = newToken();
  const db = await createClient();
  const { data, error } = await db.from('devices').insert({
    owner_id: user.id,
    name: name.trim() || 'My kit',
    token_hash: tokenHash(token),
  }).select('id').single();
  if (error) return { ok: false, error: 'Could not create the kit.' };
  refresh();
  return { ok: true, id: data.id, token };
}

/** Replaces a kit's token (lost or mistyped). The old token stops working at once. */
export async function replaceDeviceToken(deviceId: string): Promise<Result<{ token: string }>> {
  const user = await getUser();
  if (!user) return { ok: false, error: 'Sign in first.' };
  const token = newToken();
  const db = await createClient();
  // Row Level Security limits this to the user's own kits; no row back means it isn't theirs.
  const { data, error } = await db.from('devices').update({ token_hash: tokenHash(token) }).eq('id', deviceId).select('id').maybeSingle();
  if (error || !data) return { ok: false, error: 'Could not make a new token for this kit.' };
  return { ok: true, token };
}

export async function saveCalibration(deviceId: string, dry: number, wet: number): Promise<Result> {
  if (!Number.isFinite(dry) || !Number.isFinite(wet) || dry <= wet) {
    return { ok: false, error: 'The dry value must be higher than the wet value. Try the steps again.' };
  }
  const db = await createClient();
  const { error } = await db.from('devices').update({ moisture_raw_dry: Math.round(dry), moisture_raw_wet: Math.round(wet) }).eq('id', deviceId);
  if (error) return { ok: false, error: 'Could not save the calibration.' };
  refresh();
  return { ok: true };
}
