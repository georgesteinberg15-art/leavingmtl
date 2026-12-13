// Makes the nightly Instagram video: draws the 3–8pm (15 h – 20 h) replay frame by frame in a headless
// browser, in the outdoor-rink look (patinoire.js), or the plain map card (app.js) if that can't be made
// (live recording drops frames on machines without a graphics card), gets the
// voiceover from ElevenLabs, and encodes both with ffmpeg.
//
//   node scripts/nightly.mjs --date 2026-10-20 --out _site/tonight
//
// Env: ELEVENLABS_API_KEY (optional — without it the video is made silent).
// Expects the data branch checked out at ./data (the page is opened with ?data=local).
// Writes into --out: <name>.mp4, caption.txt, script.txt, meta.json.

import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync, spawn } from 'node:child_process';
import { extname, join, resolve } from 'node:path';
import { eventsFor } from './events.mjs';
import { speak, VOICE_LEAD } from './voice.mjs';

const VOICE_TAIL = 0.8; // seconds of quiet after the voice (old look)
const FPS = 30, BATCH = 15;

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const mtlToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());
const date = arg('date', mtlToday);
const outDir = resolve(arg('out', 'tonight'));
const siteDir = resolve(new URL('..', import.meta.url).pathname);
const log = (...a) => console.log(`[nightly ${date}]`, ...a);
const duration = (f) => parseFloat(execFileSync('ffprobe',
  ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());

// --- serve the site locally so the page runs this checkout's code ---
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = join(siteDir, p);
    if (!file.startsWith(siteDir)) throw new Error('bad path');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

// --- open the page ---
log('opening site');
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const name = `leavingmtl-${date}.mp4`;
let info, voicePath = null, words = [], look = 'card';
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('console', (m) => m.type() === 'error' && log('page error:', m.text()));
  // The map library comes from a CDN that occasionally drops a request: reload if it's missing.
  for (let i = 1; ; i++) {
    await page.goto(`http://127.0.0.1:${port}/?date=${date}&data=local`);
    if (await page.evaluate(() => !!window.maplibregl)) break;
    if (i === 4) throw new Error('the map library would not load');
    console.log('map library missing, reloading');
    await page.waitForTimeout(5000 * i);
  }
  await page.waitForFunction(() => window.leavingReady === true, null, { timeout: 120_000 });
  const city = await eventsFor(date);
  log('events:', city.events.map((e) => e.caption).join('; ') || 'none', '· weather:', city.weather || 'dry');
  await page.evaluate((c) => { window.CITY_EVENTS = c; }, city);
  info = await page.evaluate(() => {
    const b = buildBulletin();
    return { script: spokenScript(), caption: b.caption, dayName: b.dayName, ways: (b.rows || []).length, coverage: eveningCoverage() };
  });
  // Safety check: a night with no traffic readings (feed outage) gets no video.
  if (info.ways < 3) throw new Error(`only ${info.ways} ways out had traffic data for ${date}; not making a video`);
  // ...and one where the readings stopped partway through the evening gets none either.
  if (info.coverage < 0.8) throw new Error(`traffic data covers only ${Math.round(info.coverage * 100)}% of 3–8pm for ${date}; not making a video`);
  await writeFile(join(outDir, 'script.txt'), info.script + '\n');
  await writeFile(join(outDir, 'caption.txt'), info.caption + '\n');
  log('script:', info.script);

  // --- voiceover ---
  if (process.env.ELEVENLABS_API_KEY) {
    try {
      const v = await speak(info.script, process.env.ELEVENLABS_API_KEY);
      words = v.words;
      await writeFile(join(outDir, 'voice.mp3'), v.mp3);
      voicePath = join(outDir, 'voice.mp3');
      log(`voice ok, ${words.length} words timed`);
    } catch (e) {
      log('voice failed, making a silent video:', e.message);
    }
  } else {
    log('no ELEVENLABS_API_KEY, making a silent video');
  }

  // --- draw every frame and encode ---
  log('drawing maps');
  let total, speed = 1; // seconds of video; replay seconds per video second
  if (voicePath && words.length) {
    try {
      await page.addScriptTag({ path: join(siteDir, 'patinoire.js') });
      total = await page.evaluate(async (a) => {
        const v = await prepareRinkVideo(a);
        v.drawAt(0); v.drawAt(v.total / 2); v.drawAt(v.total); // any drawing error shows up here
        window.__vid = { canvas: v.canvas, drawAt: (ms) => v.drawAt(ms / 1000) };
        return v.total;
      }, { words, voiceEnd: words.at(-1).end });
      look = 'patinoire';
    } catch (e) {
      log('::warning::rink look failed, using the plain map card:', e.message);
    }
  }
  if (look === 'card') {
    const animMs = await page.evaluate(async () => { window.__vid = await prepareVideo(); return window.__vid.totalMs; });
    total = Math.max(animMs / 1000, voicePath ? VOICE_LEAD + duration(voicePath) + VOICE_TAIL : 0);
    speed = animMs / (total * 1000); // < 1 slows the replay to the narrator's pace
  }
  const nFrames = Math.round(total * FPS);

  const args = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-'];
  if (voicePath) args.push('-i', voicePath, '-filter_complex', `[1:a]adelay=${VOICE_LEAD * 1000}:all=1,apad[a]`, '-map', '0:v', '-map', '[a]', '-c:a', 'aac', '-b:a', '160k');
  args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    '-t', total.toFixed(2), '-movflags', '+faststart', join(outDir, name));
  const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] });
  const ffDone = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exit ${c}`)))));

  log(`look: ${look}; encoding ${nFrames} frames (${total.toFixed(1)}s)`);
  for (let start = 0; start < nFrames; start += BATCH) {
    const jpgs = await page.evaluate(({ start, n, speed, fps }) => {
      const out = [];
      for (let i = start; i < start + n; i++) {
        window.__vid.drawAt((i / fps) * 1000 * speed);
        out.push(window.__vid.canvas.toDataURL('image/jpeg', 0.92).split(',')[1]);
      }
      return out;
    }, { start, n: Math.min(BATCH, nFrames - start), speed, fps: FPS });
    for (const j of jpgs) {
      if (!ff.stdin.write(Buffer.from(j, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
    }
  }
  ff.stdin.end();
  await ffDone;
  log(`video ${name}: ${duration(join(outDir, name)).toFixed(1)}s`);
} finally {
  await browser.close();
  server.close();
}

await writeFile(join(outDir, 'meta.json'), JSON.stringify({
  date, dayName: info.dayName, video: name, look, voiced: !!voicePath, made: new Date().toISOString(),
}, null, 2));
log('done');
