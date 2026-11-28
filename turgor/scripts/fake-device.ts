// A pretend ESP32 kit, so the app can be built before the hardware is ready (PLAN.md Phase 2).
// Posts a realistic reading every 5 s: soil drying on an exponential curve with sensor noise,
// a watering every 10 minutes, slow day-like swings in air temperature, humidity and light.
//
//   DEVICE_TOKEN=tg_... node scripts/fake-device.ts                  (posts to http://localhost:3000)
//   DEVICE_TOKEN=tg_... node scripts/fake-device.ts --url https://your-app.vercel.app --every 5
//   DEVICE_TOKEN=tg_... node scripts/fake-device.ts --batch 12       (one catch-up batch, like after a Wi-Fi drop)
//   DEVICE_TOKEN=tg_... node scripts/fake-device.ts --once
//   DEVICE_TOKEN=tg_... node scripts/fake-device.ts --water-every 120 --speed 5   (a whole dry-then-pour cycle in 2 minutes)
//
// Calibration matches scripts/seed-dev.ts: raw 3000 in dry air, 1200 in water.

export const RAW_DRY = 3000;
export const RAW_WET = 1200;

export type FakeReading = {
  taken_at: string;
  moisture_raw: number;
  soil_temp_c: number;
  air_temp_c: number;
  air_rh: number;
  lux: number;
  rssi: number;
  fw: string;
};

type SimOptions = { waterEverySec?: number; seed?: number; speed?: number };

/** Deterministic simulator: call next(t) with increasing times. */
export function createSimulator({ waterEverySec = 600, seed = 7, speed = 1 }: SimOptions = {}) {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const noise = (amp: number) => (rnd() * 2 - 1) * amp;

  const FLOOR = 8;      // % the pot dries toward
  const K = 0.00127 * speed; // per second: 55% → ~30% in 10 minutes at speed 1
  let t0: number | null = null;
  let lastWater = -Infinity;
  let m0 = 55;

  return function next(at: Date): { reading: FakeReading; moisture: number; watered: boolean } {
    const t = at.getTime() / 1000;
    if (t0 === null) t0 = t;
    let watered = false;
    if (t - lastWater >= waterEverySec) {
      lastWater = t;
      m0 = 52 + noise(4);
      watered = t > t0; // the first tick is the starting state, not a watering
    }
    const since = t - lastWater;
    const moisture = FLOOR + (m0 - FLOOR) * Math.exp(-K * since);
    const phase = ((t - t0) / 1200) * Math.PI * 2; // a 20-minute "day"
    const raw = Math.round(RAW_DRY - (moisture / 100) * (RAW_DRY - RAW_WET) + noise(12));
    return {
      moisture,
      watered,
      reading: {
        taken_at: at.toISOString(),
        moisture_raw: raw,
        soil_temp_c: +(23.9 + Math.sin(phase - 0.6) * 0.8 + noise(0.1)).toFixed(2),
        air_temp_c: +(27.1 + Math.sin(phase) * 2.2 + noise(0.15)).toFixed(2),
        air_rh: +(58 - Math.sin(phase) * 6 + noise(0.8)).toFixed(1),
        lux: Math.max(0, Math.round(3200 + Math.sin(phase) * 2600 + noise(120))),
        rssi: Math.round(-61 + noise(4)),
        fw: '0.3.0-fake',
      },
    };
  };
}

export async function post(url: string, token: string, body: unknown) {
  const res = await fetch(new URL('/api/ingest', url), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  let json: unknown = null;
  try { json = await res.json(); } catch { /* not json */ }
  return { status: res.status, json: json as Record<string, unknown> | null };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name: string, def: string) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
  const url = opt('url', process.env.TURGOR_URL || 'http://localhost:3000');
  const every = Number(opt('every', '5'));
  const batch = Number(opt('batch', '0'));
  const token = process.env.DEVICE_TOKEN || opt('token', '');
  if (!token) {
    console.error('Set DEVICE_TOKEN (scripts/seed-dev.ts prints one), or pass --token.');
    process.exit(1);
  }
  const sim = createSimulator({ waterEverySec: Number(opt('water-every', '600')), speed: Number(opt('speed', '1')) });
  const stamp = () => new Date().toLocaleTimeString('en-IN', { hour12: false });

  if (batch > 0) {
    const now = Date.now();
    const readings = Array.from({ length: batch }, (_, i) => sim(new Date(now - (batch - 1 - i) * every * 1000)).reading);
    const r = await post(url, token, { batch: readings });
    console.log(`${stamp()}  ${r.status}  batch of ${batch}`, r.json);
    process.exit(r.status === 200 ? 0 : 1);
  }

  console.log(`Fake kit posting to ${url}/api/ingest every ${every} s. Ctrl+C to stop.`);
  for (;;) {
    const { reading, moisture, watered } = sim(new Date());
    try {
      const r = await post(url, token, reading);
      const note = r.status === 200 ? `inserted ${r.json?.inserted}` : String(r.json?.error ?? '');
      console.log(`${stamp()}  ${r.status}  moisture ${moisture.toFixed(1)}% (raw ${reading.moisture_raw})${watered ? '  watered' : ''}  ${note}`);
      if (r.status === 401) process.exit(1);
    } catch (e) {
      console.log(`${stamp()}  offline  ${(e as Error).message}`);
    }
    if (args.includes('--once')) break;
    await new Promise((res) => setTimeout(res, every * 1000));
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop()!)) main();
