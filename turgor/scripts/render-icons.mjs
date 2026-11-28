// Renders the PWA icons in public/icons from the Turgor leaf mark (same paths as app/icon.svg).
// Usage: npx -p puppeteer-core node scripts/render-icons.mjs [path-to-chrome]
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const require = createRequire(process.env.PUPPETEER_FROM || import.meta.url);
const puppeteer = require('puppeteer-core');
const chrome = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const mark = (fillA, fillB, stroke) => `
  <path d="M13 24V11" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M13 13C13 6 18 2 24 2c0 7-5 11-11 11z" fill="${fillA}"/>
  <path d="M13 16c0-6-5-9-11-9 0 6 5 9 11 9z" fill="${fillB}"/>`;
// scale = how much of the canvas the 26-unit mark fills; bg = background colour or none
const svg = (size, scale, bg, colours = ['#A8DB8F', '#6FD3E0', '#A8DB8F'], radius = 0) => {
  const s = (size * scale) / 26, off = (size - 26 * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    ${bg ? `<rect width="${size}" height="${size}" rx="${radius}" fill="${bg}"/>` : ''}
    <g transform="translate(${off} ${off}) scale(${s})">${mark(...colours)}</g></svg>`;
};

const ICONS = [
  ['icon-192.png', svg(192, 0.62, '#0F2620', undefined, 40)],
  ['icon-512.png', svg(512, 0.62, '#0F2620', undefined, 108)],
  ['maskable-512.png', svg(512, 0.46, '#0F2620')],            // full-bleed, mark inside the 80% safe zone
  ['apple-touch-icon.png', svg(180, 0.6, '#0F2620')],         // iOS rounds the corners itself
  ['badge-96.png', svg(96, 0.8, null, ['#FFFFFF', '#FFFFFF', '#FFFFFF'])], // Android status bar: white on transparent
  ['favicon-48.png', svg(48, 0.7, '#0F2620', undefined, 10)],
];

mkdirSync('public/icons', { recursive: true });
const browser = await puppeteer.launch({ executablePath: chrome });
const page = await browser.newPage();
for (const [file, markup] of ICONS) {
  const size = Number(markup.match(/width="(\d+)"/)[1]);
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${markup}</body></html>`);
  const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  writeFileSync(`public/icons/${file}`, png);
  console.log(`public/icons/${file}`);
}
await browser.close();

// app/favicon.ico: an ICO container holding the 48 px PNG (browsers ask for /favicon.ico by default)
const png = readFileSync('public/icons/favicon-48.png');
const head = Buffer.alloc(22);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);        // ICONDIR: type icon, 1 image
head.writeUInt8(48, 6); head.writeUInt8(48, 7); head.writeUInt8(0, 8); head.writeUInt8(0, 9);
head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);                                // planes, bits per pixel
head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);                        // size, offset
writeFileSync('app/favicon.ico', Buffer.concat([head, png]));
console.log('app/favicon.ico');
