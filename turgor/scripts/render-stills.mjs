// Renders public/plant-stills/droop-000.webp … droop-100.webp from the live 3D plant.
// Usage: npm run dev, then: node scripts/render-stills.mjs [http://localhost:3000] [path-to-chrome]
// Needs puppeteer-core (not a project dependency): npx -p puppeteer-core node scripts/render-stills.mjs
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(process.env.PUPPETEER_FROM || import.meta.url);
const puppeteer = require('puppeteer-core');
const base = process.argv[2] || 'http://localhost:3000';
const chrome = process.argv[3] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'plant-stills');
mkdirSync(out, { recursive: true });

const browser = await puppeteer.launch({ executablePath: chrome, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 800, height: 800, deviceScaleFactor: 1 });
await page.goto(`${base}/dev/stills`, { waitUntil: 'networkidle0' });
await page.waitForFunction(() => window.__still && document.querySelector('canvas[data-plant="webgl"][data-ready]'), { timeout: 60000 });
for (let step = 0; step <= 100; step += 5) {
  const url = await page.evaluate((d) => window.__still(d), step / 100);
  const file = join(out, `droop-${String(step).padStart(3, '0')}.webp`);
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  console.log(file);
}
await browser.close();
