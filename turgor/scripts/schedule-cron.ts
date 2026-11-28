// Schedules the "kit offline" check in Supabase (pg_cron + pg_net), every 10 minutes:
// it calls <app>/api/cron/check with CRON_SECRET, which Supabase keeps encrypted in Vault.
//
//   node scripts/schedule-cron.ts https://your-app.vercel.app
//   node scripts/schedule-cron.ts --remove
//
// Needs SUPABASE_DB_URL and CRON_SECRET in .env.local. Safe to re-run (it replaces the job).
import postgres from 'postgres';
import { existsSync } from 'node:fs';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const db = process.env.SUPABASE_DB_URL;
const secret = process.env.CRON_SECRET;
const arg = process.argv[2];
if (!db || !secret || !arg) {
  console.error('Usage: node scripts/schedule-cron.ts https://your-app.vercel.app   (needs SUPABASE_DB_URL and CRON_SECRET in .env.local)');
  process.exit(1);
}
const JOB = 'turgor-offline-check';
const SECRET_NAME = 'turgor_cron_secret';
const sql = postgres(db, { max: 1, onnotice: () => {} });

try {
  await sql`create extension if not exists pg_cron`;
  await sql`create extension if not exists pg_net with schema extensions`;
  await sql`select cron.unschedule(jobid) from cron.job where jobname = ${JOB}`;
  if (arg === '--remove') {
    console.log(`Removed ${JOB}.`);
  } else {
    const url = new URL('/api/cron/check', arg).toString();
    const [existing] = await sql`select id from vault.secrets where name = ${SECRET_NAME}`;
    if (existing) await sql`select vault.update_secret(${existing.id}::uuid, ${secret})`;
    else await sql`select vault.create_secret(${secret}, ${SECRET_NAME}, 'Bearer token for /api/cron/check')`;
    const command = `select net.http_get(
      url := '${url.replace(/'/g, "''")}',
      headers := jsonb_build_object('authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = '${SECRET_NAME}')),
      timeout_milliseconds := 20000)`;
    await sql`select cron.schedule(${JOB}, '*/10 * * * *', ${command})`;
    console.log(`Scheduled ${JOB}: every 10 minutes → ${url}`);
  }
} finally {
  await sql.end();
}
