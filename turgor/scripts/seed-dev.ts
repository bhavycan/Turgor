// Creates a dev user, a calibrated device with a fresh token, and a Tulsi plant in Supabase.
// Prints the device token for scripts/fake-device.ts. Safe to re-run: it reuses the user.
//
//   node scripts/seed-dev.ts                 (reads .env.local)
//   node scripts/seed-dev.ts dev@example.com
//
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Never run against production data.
import { createClient } from '@supabase/supabase-js';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.');
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const email = process.argv[2] || 'dev@turgor.local';

async function userId() {
  const { data: list, error } = await db.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  const found = list.users.find((u) => u.email === email);
  if (found) return found.id;
  const { data, error: e2 } = await db.auth.admin.createUser({ email, email_confirm: true, password: randomBytes(18).toString('base64url') });
  if (e2) throw e2;
  return data.user.id;
}

const owner = await userId();
const token = `tg_${randomBytes(24).toString('base64url')}`;
const { data: device, error: dErr } = await db.from('devices').insert({
  owner_id: owner,
  name: 'Balcony kit (fake)',
  token_hash: createHash('sha256').update(token).digest('hex'),
  moisture_raw_dry: 3000,
  moisture_raw_wet: 1200,
}).select('id').single();
if (dErr) throw dErr;

const { error: pErr } = await db.from('plants').insert({
  owner_id: owner, device_id: device.id, name: 'Tulsi', species_pid: 'ocimum tenuiflorum', location: 'Balcony, east window',
});
if (pErr) throw pErr;

console.log(`User:   ${email} (${owner})`);
console.log(`Device: ${device.id}`);
console.log(`Token:  ${token}   (shown once; only its hash is stored)`);
console.log(`\nRun the fake kit:\n  DEVICE_TOKEN=${token} node scripts/fake-device.ts`);
