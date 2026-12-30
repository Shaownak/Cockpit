// Opens the built single file with the network blocked, captures key moments at 1920x1080,
// fails on any console error or network request, and logs the frame rate.
//   node tools/shots.mjs            -> shots/*.png
//   SHOTS_4K=1 node tools/shots.mjs -> also 3840x2160
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const file = pathToFileURL(fileURLToPath(new URL('../dist/TradeCorpOS_FlightDeck.html', import.meta.url))).href;
const outDir = fileURLToPath(new URL('../shots/', import.meta.url));
mkdirSync(outDir, { recursive: true });

const all = [
  { name: '01-flight-plan', q: '', wait: 2500 },
  { name: '02-takeoff', q: 'autostart=1&plan=clean', wait: 3500 },
  { name: '03-style-exchange', q: 'autostart=1&plan=clean&ff=8500', wait: 1800 },
  { name: '04-price-caution', q: 'autostart=1&plan=price&ff=9000', wait: 4000 },
  { name: '05-gate1-warning', q: 'autostart=1&plan=audit&ff=30000', wait: 4200 },
  { name: '06-production-max', q: 'autostart=1&plan=clean&ff=50000', wait: 2500, keys: ['ArrowUp'] },
  { name: '07-docs-warning', q: 'autostart=1&plan=docs&ff=80000', wait: 4000 },
  { name: '07b-dollar-notice', q: 'autostart=1&plan=fx&ff=77500', wait: 2500 },
  { name: '08-approach', q: 'autostart=1&plan=clean&ff=86000', wait: 3500 },
  { name: '09-debrief', q: 'autostart=1&plan=random&ap=1&seed=4&ff=400000', wait: 2500 },
  { name: '10-attract', q: 'attract=1', wait: 6000 },
  { name: '05b-mill-caution', q: 'autostart=1&plan=mill&ff=43000', wait: 4000 },
  { name: '06b-defects-caution', q: 'autostart=1&plan=qc&ff=52000', wait: 4000 },
  { name: '06c-vessel-advisory', q: 'autostart=1&plan=port&ff=64000', wait: 4000 },
];
// SHOTS_PART=1/3 runs every third moment, so the set can run as parallel processes
const [part, parts] = (process.env.SHOTS_PART ?? '1/1').split('/').map(Number);
const moments = all.filter((_, i) => i % parts === part - 1);

const sizes = [{ w: 1920, h: 1080, tag: '1080p' }];
if (process.env.SHOTS_4K) sizes.push({ w: 3840, h: 2160, tag: '4k' });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--autoplay-policy=no-user-gesture-required'],
});
let failures = 0;
for (const size of sizes) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
  await ctx.route(/^https?:/, (r) => { console.error('NETWORK REQUEST BLOCKED:', r.request().url()); failures++; return r.abort(); });
  for (const m of moments) {
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${file}?sound=0&seed=7&${m.q}`);
    await page.waitForTimeout(m.wait);
    for (const k of m.keys ?? []) { await page.keyboard.press(k); await page.waitForTimeout(1200); }
    await page.screenshot({ path: `${outDir}${m.name}-${size.tag}.png` });
    const fps = await page.evaluate(() => window.FD_FPS);
    console.log(`${m.name} ${size.tag}: ${Math.round(fps)} fps${errors.length ? ' · ERRORS: ' + errors.join(' | ') : ''}`);
    if (errors.length) failures++;
    await page.close();
  }
  await ctx.close();
}
await browser.close();
if (failures) { console.error(`${failures} problem(s)`); process.exit(1); }
console.log('All moments captured, no console errors, no network requests.');
