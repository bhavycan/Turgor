// Applies supabase/migrations/*.sql in order to the database in SUPABASE_DB_URL, once each.
// Applied files are recorded in turgor_meta.migrations (a schema the Supabase API doesn't expose).
//
//   node scripts/migrate.ts            apply pending migrations
//   node scripts/migrate.ts --seed     also run supabase/seed.sql
//
// SUPABASE_DB_URL: Supabase dashboard → Connect → "Session pooler" connection string (with your DB password).
import postgres from 'postgres';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error('Set SUPABASE_DB_URL in .env.local (Supabase dashboard → Connect → Session pooler).');
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {} });

try {
  await sql`create schema if not exists turgor_meta`;
  await sql`create table if not exists turgor_meta.migrations (name text primary key, applied_at timestamptz default now())`;
  const done = new Set((await sql<{ name: string }[]>`select name from turgor_meta.migrations`).map((r) => r.name));
  const files = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (done.has(f)) { console.log(`  skip   ${f}`); continue; }
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(`supabase/migrations/${f}`, 'utf8'));
      await tx`insert into turgor_meta.migrations (name) values (${f})`;
    });
    console.log(`  apply  ${f}`);
  }
  if (process.argv.includes('--seed')) {
    await sql.unsafe(readFileSync('supabase/seed.sql', 'utf8'));
    console.log('  seed   supabase/seed.sql');
  }
  console.log('Database is up to date.');
} finally {
  await sql.end();
}
