// Draws stills of the rink look for a past day, to check it without making a video or using
// voice credits (word timings are guessed). Times are seconds, or 0-1 of the video with a %.
//   CHROME=1 node scripts/render-look.mjs --date 2026-12-12 --out dir --stills 0.5,50%,95%
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { eventsFor } from './events.mjs';
import { guessWords } from './voice.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const date = arg('date'), out = resolve(arg('out')), stills = arg('stills', '0,25%,50%,75%,95%');
const siteDir = resolve(new URL('..', import.meta.url).pathname);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const body = await readFile(join(siteDir, p));
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
await mkdir(out, { recursive: true });

const browser = await chromium.launch({ ...(process.env.CHROME ? { channel: 'chrome' } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('console', (m) => m.type() === 'error' && console.log('page error:', m.text()));
  page.on('pageerror', (e) => console.log('page exception:', e.message));
  // The map library comes from a CDN that occasionally drops a request: reload if it's missing.
  for (let i = 1; ; i++) {
    await page.goto(`http://127.0.0.1:${server.address().port}/?date=${date}&data=local`);
    if (await page.evaluate(() => !!window.maplibregl)) break;
    if (i === 4) throw new Error('the map library would not load');
    console.log('map library missing, reloading');
    await page.waitForTimeout(5000 * i);
  }
  await page.waitForFunction(() => window.leavingReady === true, null, { timeout: 480_000 });
  await page.evaluate((c) => { window.CITY_EVENTS = c; }, await eventsFor(date));
  const script = await page.evaluate(() => spokenScript());
  console.log('script:', script);
  const words = guessWords(script);
  await page.addScriptTag({ path: join(siteDir, 'patinoire.js') });
  const info = await page.evaluate(async (a) => { window.__vid = await prepareRinkVideo(a); return window.__vid.info; }, { words, voiceEnd: words.at(-1).end });
  console.log(JSON.stringify(info));
  const shot = (t, q) => page.evaluate(([t, q]) => { __vid.drawAt(t); return __vid.canvas.toDataURL('image/jpeg', q).split(',')[1]; }, [t, q]);
  for (const [i, at] of stills.split(',').entries()) {
    const t = at.endsWith('%') ? (parseFloat(at) / 100) * info.total : +at;
    await writeFile(join(out, `${date}-${i}.jpg`), Buffer.from(await shot(t, 0.9), 'base64'));
  }
} finally { await browser.close(); server.close(); }
