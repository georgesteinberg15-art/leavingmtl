// The outdoor-rink look for the nightly video (1080 x 1920). It opens on the night's worst road at
// its worst moment, with the delay in big type, then an ice resurfacer wipes to the 15 h–20 h replay. Loaded after app.js by
// scripts/nightly.mjs; uses its data (state, CROSSINGS, crossingAt, buildBulletin…).
//
//   const vid = await prepareRinkVideo({ words, voiceEnd });  vid.drawAt(seconds)
//
// words = [{ text, start, end }] in seconds, from ElevenLabs' character timings: the scoreboard
// lights up each word as it's read, and the map moves to each road as it's named.

const SW = 1080, SH = 1920;
const RINK = { x: 64, y: 506, w: 952, h: 872, r: 120 };
const RINK_BOUNDS = [[-74.055, 45.362], [-73.375, 45.742]];
const LIT = '#fff6df', UNLIT = '#665f55', AMBER = '#ffb52e', SEG = '#ff4b34', NAVY = '#12294f', MUTED = '#a9b4c4';
const TRAFFIC = { g: '#1f9d63', y: '#f2a51e', r: '#e0402c', rr: '#86101f', na: '#9aa7b5' };
// Real road numbers, painted on the pucks.
const PUCK = { champlain: '10', 'jacques-cartier': '134', victoria: '112', lafontaine: '25', mercier: '138', a13: '13', a15: '15', a19: '19', 'pie-ix': '125', a25: '25', a40e: '40', a40o: '40', a20o: '20' };

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
const font = (size, weight = 700) => `${weight} ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
const newCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function mixHex(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i], t))).join(',')})`;
}
const trafficHex = (ratio) => (ratio == null ? TRAFFIC.na : ratio >= 0.75 ? TRAFFIC.g : ratio >= 0.5 ? TRAFFIC.y : ratio >= 0.25 ? TRAFFIC.r : TRAFFIC.rr);
function shadowed(g, blur, dy, alpha, fn) {
  g.save(); g.shadowColor = `rgba(8,18,44,${alpha})`; g.shadowBlur = blur; g.shadowOffsetY = dy; fn(); g.restore();
}

// ---------- scenery ----------
// Trodden snow around the rink, in evening blue.
function snowGround() {
  const c = newCanvas(SW, SH), g = c.getContext('2d'), rand = rng(11);
  const base = g.createLinearGradient(0, 0, 0, SH);
  base.addColorStop(0, '#5f7fae'); base.addColorStop(0.3, '#a9c0de'); base.addColorStop(0.75, '#b4c9e3'); base.addColorStop(1, '#6f8db8');
  g.fillStyle = base; g.fillRect(0, 0, SW, SH);
  for (let i = 0; i < 900; i++) {
    const x = rand() * SW, y = rand() * SH, r = 14 + rand() * 60, up = rand() > 0.5;
    const b = g.createRadialGradient(x, y, 0, x, y, r);
    b.addColorStop(0, up ? 'rgba(255,255,255,.17)' : 'rgba(52,82,130,.13)'); b.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = b; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // boot prints along the bottom path
  for (let i = 0; i < 15; i++) {
    const x = 30 + i * 74, y = 1806 + Math.sin(i * 0.7) * 22 + (i % 2 ? 26 : 0);
    g.save(); g.translate(x, y); g.rotate(1.45 + Math.sin(i) * 0.12);
    g.fillStyle = 'rgba(50,78,124,.36)'; g.beginPath(); g.ellipse(0, -9, 10, 16, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(0, 17, 8, 9, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.ellipse(9, -9, 3, 14, 0, 0, 7); g.fill(); g.restore();
  }
  const v = g.createRadialGradient(SW / 2, 900, 520, SW / 2, 900, 1240);
  v.addColorStop(0, 'rgba(10,24,58,0)'); v.addColorStop(1, 'rgba(10,24,58,.55)');
  g.fillStyle = v; g.fillRect(0, 0, SW, SH);
  // snow shovelled up against the boards
  const { x, y, w, h, r } = RINK;
  for (let i = 0; i < 420; i++) {
    const u = rand() * 4, e = u % 1, side = Math.floor(u), o = 34 + rand() * 26;
    const [px, py] = [[x + e * w, y - o], [x + w + o, y + e * h], [x + e * w, y + h + o], [x - o, y + e * h]][side];
    const rr = 10 + rand() * 24, b = g.createRadialGradient(px - rr * 0.3, py - rr * 0.4, 0, px, py, rr);
    b.addColorStop(0, 'rgba(255,255,255,.95)'); b.addColorStop(0.7, 'rgba(222,234,248,.8)'); b.addColorStop(1, 'rgba(160,186,220,0)');
    g.fillStyle = b; g.beginPath(); g.arc(px, py, rr, 0, 7); g.fill();
  }
  return c;
}
function skateMarks(g, w, h, n, seed, alpha = 1) {
  const rand = rng(seed); g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = rand() * w, y = rand() * h, r = 60 + rand() * 420, a = rand() * 7, l = 0.15 + rand() * 0.7;
    g.strokeStyle = rand() > 0.45 ? `rgba(255,255,255,${0.55 * alpha})` : `rgba(96,136,182,${0.2 * alpha})`;
    g.lineWidth = 1 + rand() * 1.8; g.beginPath(); g.arc(x, y, r, a, a + l); g.stroke();
  }
}
// The opening: centre ice from above, with the day painted in the circle.
function centreIce(weekday, dateText) {
  const c = newCanvas(SW, SH), g = c.getContext('2d'), cx = SW / 2, cy = 900;
  const ice = g.createLinearGradient(0, 0, SW, SH);
  ice.addColorStop(0, '#e3eefa'); ice.addColorStop(0.45, '#f8fcff'); ice.addColorStop(1, '#cfe0f2');
  g.fillStyle = ice; g.fillRect(0, 0, SW, SH);
  g.globalAlpha = 0.82;
  g.fillStyle = '#c9283a'; g.fillRect(0, cy - 17, SW, 34);
  g.fillStyle = '#f2f8fe'; for (let x = 24; x < SW; x += 62) g.fillRect(x, cy - 6, 30, 12);
  g.fillStyle = '#2357a8'; g.fillRect(0, 96, SW, 64); g.fillRect(0, 1680, SW, 64);
  g.fillStyle = '#f4f9ff'; g.beginPath(); g.arc(cx, cy, 478, 0, 7); g.fill();
  g.strokeStyle = '#2357a8'; g.lineWidth = 20; g.beginPath(); g.arc(cx, cy, 468, 0, 7); g.stroke();
  g.globalAlpha = 1; g.textAlign = 'center';
  g.font = font(104, 800); const a = g.measureText('Leaving ').width, b = g.measureText('MTL').width, x0 = cx - (a + b) / 2;
  g.textAlign = 'left'; g.fillStyle = NAVY; g.fillText('Leaving ', x0, cy - 190); g.fillStyle = '#c9283a'; g.fillText('MTL', x0 + a, cy - 190);
  g.textAlign = 'center';
  let size = 330; do g.font = font(--size, 800); while (g.measureText(weekday).width > 850);
  const m = g.measureText(weekday), base = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  g.lineJoin = 'round'; g.strokeStyle = '#fff'; g.lineWidth = 26; g.strokeText(weekday, cx, base); g.fillStyle = NAVY; g.fillText(weekday, cx, base);
  g.font = font(78, 700); g.fillText(dateText, cx, cy + 238);
  g.font = font(48, 600); g.fillStyle = '#3d5d8d'; g.fillText('15 h à 20 h, toutes les sorties', cx, cy + 310);
  skateMarks(g, SW, SH, 230, 5);
  // evening light pooling on the ice
  const v = g.createRadialGradient(cx, 820, 380, cx, 900, 1180); v.addColorStop(0, 'rgba(18,44,96,0)'); v.addColorStop(1, 'rgba(18,44,96,.5)');
  g.fillStyle = v; g.fillRect(0, 0, SW, SH);
  return c;
}
// Ice resurfacer seen from above, driving up the frame; its squeegee is the bottom edge.
const RESURF_H = 1010;
function resurfacer() {
  const c = newCanvas(SW, RESURF_H + 40), g = c.getContext('2d');
  const box = (x, y, w, h, r, a, b) => { const f = g.createLinearGradient(x, 0, x + w, 0); f.addColorStop(0, b); f.addColorStop(0.25, a); f.addColorStop(0.75, a); f.addColorStop(1, b); g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  for (const [x, y] of [[150, 190], [840, 190], [150, 640], [840, 640]]) { g.fillStyle = '#16191f'; g.beginPath(); g.roundRect(x, y, 90, 190, 20); g.fill(); for (let k = 0; k < 8; k++) { g.fillStyle = '#343a44'; g.fillRect(x + 4, y + 12 + k * 22, 82, 6); } }
  shadowed(g, 50, 24, 0.5, () => box(205, 30, 670, 860, 70, '#2f6fc4', '#1a4685'));
  box(250, 70, 580, 400, 40, '#f3f6fa', '#c5d0de');       // snow tank
  g.fillStyle = '#dfe9f4'; g.beginPath(); g.roundRect(285, 105, 510, 330, 24); g.fill();
  const rand = rng(3); for (let i = 0; i < 150; i++) { g.fillStyle = rand() > 0.5 ? '#fff' : '#c8d8ea'; g.beginPath(); g.arc(305 + rand() * 470, 125 + rand() * 290, 12 + rand() * 24, 0, 7); g.fill(); }
  g.fillStyle = '#fff'; g.font = font(92, 800); g.textAlign = 'center'; g.fillText('MTL', SW / 2, 850); g.textAlign = 'left';
  g.fillStyle = '#14233d'; g.beginPath(); g.roundRect(400, 510, 280, 250, 34); g.fill(); // cab
  g.strokeStyle = '#0a1120'; g.lineWidth = 16; g.beginPath(); g.arc(540, 565, 46, 0, 7); g.stroke();
  g.fillStyle = '#3b4658'; g.beginPath(); g.ellipse(540, 678, 96, 52, 0, 0, 7); g.fill();
  g.fillStyle = '#c9283a'; g.beginPath(); g.arc(540, 664, 50, 0, 7); g.fill();          // driver's tuque
  g.strokeStyle = '#a81e2f'; g.lineWidth = 5; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(540, 664); g.lineTo(540 + 48 * Math.cos(k * 1.05), 664 + 48 * Math.sin(k * 1.05)); g.stroke(); }
  g.fillStyle = '#fff'; g.beginPath(); g.arc(540, 664, 18, 0, 7); g.fill();
  shadowed(g, 30, 12, 0.5, () => box(-20, 905, SW + 40, 84, 14, '#8d99a8', '#59636f')); // conditioner
  g.fillStyle = '#ffcf3d'; g.fillRect(0, 905, SW, 12); g.fillStyle = '#1a1e25'; g.fillRect(0, RESURF_H - 22, SW, 22);
  return c;
}

function makeSnow(heavy) {
  const rand = rng(99), flakes = Array.from({ length: heavy ? 190 : 70 }, () => ({ x: rand() * SW, y: rand() * SH, s: 2 + rand() * (heavy ? 5.5 : 4), v: 70 + rand() * 120, w: rand() * 7, a: 0.45 + rand() * 0.5 }));
  return (g, t) => { for (const f of flakes) {
    const y = (f.y + t * f.v * (heavy ? 1.6 : 1)) % (SH + 20) - 10, x = f.x + Math.sin(t * 0.9 + f.w) * 26;
    g.fillStyle = `rgba(255,255,255,${f.a})`; g.beginPath(); g.arc(x, y, f.s, 0, 7); g.fill();
  } };
}
// December only: coloured bulbs strung over the rink.
function stringLights(g, t) {
  const sag = (u) => 58 + Math.sin(u * Math.PI * 2) ** 2 * 84, tones = ['#ffd56b', '#ff5a47', '#6fb4ff', '#54c98a'];
  g.strokeStyle = '#14233d'; g.lineWidth = 5; g.beginPath(); for (let i = 0; i <= 120; i++) g.lineTo((i / 120) * SW, sag(i / 120)); g.stroke();
  for (let i = 0; i < 17; i++) {
    const u = (i + 0.5) / 17, x = u * SW, y = sag(u), k = 0.6 + 0.4 * Math.sin(t * 2 + i * 2.3), col = tones[i % 4];
    g.fillStyle = '#14233d'; g.fillRect(x - 6, y - 2, 12, 14);
    g.save(); g.shadowColor = col; g.shadowBlur = 26 + 26 * k; g.globalAlpha = 0.8 + 0.2 * k; g.fillStyle = col; g.beginPath(); g.arc(x, y + 24, 14, 0, 7); g.fill(); g.restore();
    g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(x - 4, y + 19, 4, 0, 7); g.fill();
  }
}

// ---------- scoreboard ----------
let ledMask = null;
function board(g, x, y, w, h) {
  shadowed(g, 40, 20, 0.55, () => { g.fillStyle = '#0f2348'; g.beginPath(); g.roundRect(x, y, w, h, 22); g.fill(); });
  const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, '#24488a'); f.addColorStop(0.5, '#17336a'); f.addColorStop(1, '#0f2348');
  g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, 22); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.beginPath(); g.roundRect(x + 2, y + 2, w - 4, h - 4, 20); g.stroke();
  g.fillStyle = '#0c0d11'; g.beginPath(); g.roundRect(x + 14, y + 14, w - 28, h - 28, 12); g.fill();
}
// fine dark grid that turns plain text into lamps
function lamps(g, x, y, w, h) {
  if (!ledMask) { ledMask = newCanvas(6, 6); const m = ledMask.getContext('2d'); m.fillStyle = 'rgba(12,13,17,.36)'; m.fillRect(0, 0, 6, 1.6); m.fillRect(0, 0, 1.6, 6); }
  g.fillStyle = g.createPattern(ledMask, 'repeat'); g.fillRect(x + 14, y + 14, w - 28, h - 28);
}
const SEGS = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
function digit(g, d, x, y, w, h, color = SEG) {
  const t = w * 0.19, hh = h / 2, on = SEGS[d] || '';
  const bar = (k, x0, y0, x1, y1) => {
    const lit = on.includes(k), v = x0 === x1, p = t / 2;
    g.fillStyle = lit ? color : 'rgba(255,255,255,.055)'; g.shadowColor = color; g.shadowBlur = lit ? 16 : 0; g.beginPath();
    (v ? [[x0, y0], [x0 + p, y0 + p], [x0 + p, y1 - p], [x0, y1], [x0 - p, y1 - p], [x0 - p, y0 + p]] : [[x0, y0], [x0 + p, y0 - p], [x1 - p, y0 - p], [x1, y0], [x1 - p, y0 + p], [x0 + p, y0 + p]]).forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.closePath(); g.fill(); g.shadowBlur = 0;
  };
  const a = 2, l = x + t / 2, r = x + w - t / 2, T = y + t / 2, M = y + hh, B = y + h - t / 2;
  bar('a', l + a, T, r - a, T); bar('g', l + a, M, r - a, M); bar('d', l + a, B, r - a, B);
  bar('f', l, T + a, l, M - a); bar('b', r, T + a, r, M - a); bar('e', l, M + a, l, B - a); bar('c', r, M + a, r, B - a);
}
function digits(g, text, x, y, w, h, color) {
  for (const ch of text) {
    if (ch === ':') { g.fillStyle = color || SEG; g.shadowColor = g.fillStyle; g.shadowBlur = 14; for (const k of [0.32, 0.68]) { g.beginPath(); g.arc(x + w * 0.16, y + h * k, w * 0.11, 0, 7); g.fill(); } g.shadowBlur = 0; x += w * 0.48; continue; }
    if (ch !== ' ') digit(g, ch, x, y, w, h, color);
    x += w * 1.24;
  }
  return x;
}
function puck(g, id, x, y, r) {
  shadowed(g, r * 0.5, r * 0.22, 0.55, () => { g.fillStyle = '#0d0f13'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
  const f = g.createRadialGradient(x - r * 0.4, y - r * 0.5, r * 0.1, x, y, r); f.addColorStop(0, '#4a4f59'); f.addColorStop(0.6, '#1c1f26'); f.addColorStop(1, '#0d0f13');
  g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = Math.max(2, r * 0.1); g.beginPath(); g.arc(x, y, r * 0.86, 0, 7); g.stroke();
  const n = PUCK[id] || '?'; g.fillStyle = '#fff'; g.font = font(r * (n.length > 2 ? 0.92 : 1.16), 800); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, x, y + r * 0.07); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}
function star(g, x, y, r, n) {
  g.save(); g.shadowColor = 'rgba(255,75,52,.6)'; g.shadowBlur = 24; g.fillStyle = SEG; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.46 : r; g.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); }
  g.closePath(); g.fill(); g.restore();
  g.fillStyle = '#fff'; g.font = font(r * 0.86, 800); g.textAlign = 'center'; g.fillText(n, x, y + r * 0.32); g.textAlign = 'left';
}

// ---------- map on the ice ----------
// Drawn once at 2x; the roads are painted on top every frame so colours can glide.
async function iceMap() {
  const K = 2, el = document.createElement('div');
  el.style.cssText = `position:fixed;left:0;top:0;width:${RINK.w * K}px;height:${RINK.h * K}px;z-index:-1`;
  document.body.appendChild(el);
  const line = (id, classes, color, width) => ({ id, type: 'line', source: 'c', 'source-layer': 'transportation',
    filter: ['in', 'class', ...classes], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width } });
  const m = new maplibregl.Map({
    container: el, interactive: false, attributionControl: false, preserveDrawingBuffer: true, fadeDuration: 0, pixelRatio: 1, bounds: RINK_BOUNDS,
    style: { version: 8, sources: { c: { type: 'vector', url: 'https://tiles.basemaps.cartocdn.com/vector/carto.streets/v1/tiles.json' } },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#f6faff' } },
        { id: 'park', type: 'fill', source: 'c', 'source-layer': 'park', paint: { 'fill-color': '#e2eeee' } },
        { id: 'water', type: 'fill', source: 'c', 'source-layer': 'water', paint: { 'fill-color': '#a6cbe9' } },
        line('minor', ['secondary', 'tertiary'], '#dbe5f0', 2), line('primary', ['primary'], '#cbd8e7', 3),
        line('hwy', ['motorway', 'trunk'], '#a9bbd1', 5),
      ] },
  });
  m.on('error', (e) => console.error('ice map: ' + e.error?.message));
  await new Promise((res, rej) => { m.once('idle', res); setTimeout(() => rej(new Error('ice map did not load')), 60_000); });
  const img = newCanvas(RINK.w * K, RINK.h * K), g = img.getContext('2d');
  g.drawImage(m.getCanvas(), 0, 0, img.width, img.height);
  // face-off circles under the ice, pale enough not to read as traffic
  g.globalCompositeOperation = 'multiply'; g.lineWidth = 8; g.strokeStyle = '#f1dbe1';
  for (const [u, v, r] of [[0.5, 0.5, 190], [0.15, 0.22, 150], [0.15, 0.78, 150], [0.85, 0.22, 150], [0.85, 0.78, 150]]) { g.beginPath(); g.arc(img.width * u, img.height * v, r, 0, 7); g.stroke(); }
  g.globalCompositeOperation = 'source-over'; skateMarks(g, img.width, img.height, 260, 17, 0.8);
  const project = ([lng, lat]) => { const p = m.project([lng, lat]); return [p.x / K, p.y / K]; };
  const roads = [...state.links].map(([id, l]) => ({ id, pts: l.coords.map(project) }));
  const places = [['MONTRÉAL', -73.665, 45.512, -38], ['LAVAL', -73.755, 45.585, -38], ['LONGUEUIL', -73.447, 45.532], ['BROSSARD', -73.447, 45.452], ['VAUDREUIL', -73.975, 45.368], ['REPENTIGNY', -73.45, 45.742], ['CHÂTEAUGUAY', -73.735, 45.377]]
    .map(([n, a, b, rot = 0]) => ({ n, p: project([a, b]), rot }));
  m.remove(); el.remove();
  return { img, roads, places };
}
function pathMid(pts) {
  let total = 0; const seg = [];
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); total += d; }
  let left = total / 2;
  for (let i = 0; i < seg.length; i++) { if (left <= seg[i]) return pts[i].map((v, k) => lerp(v, pts[i + 1][k], seg[i] ? left / seg[i] : 0)); left -= seg[i]; }
  return pts[pts.length - 1];
}

// Worst delay on another evening (for "vendredi dernier : +9 min"), or null if that day isn't saved.
async function worstOn(date) {
  const day = await fetchDay(date).catch(() => null);
  if (!day) return null;
  const keep = { links: state.links, baseline: state.baseline, history: state.history, firstSlot: state.firstSlot, nowSlot: state.nowSlot, lastReading: state.lastReading };
  try { useDay(day); return Math.max(0, ...CROSSINGS.map((c) => peakOf(c, EVENING[0], EVENING[1])?.delay || 0)); }
  finally { Object.assign(state, keep); }
}

// ---------- the video ----------
async function prepareRinkVideo({ words, voiceEnd }) {
  if (!document.getElementById('rinkFont')) {
    const l = Object.assign(document.createElement('link'), { id: 'rinkFont', rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&display=swap' });
    const ok = new Promise((res) => { l.onload = res; l.onerror = res; setTimeout(res, 15_000); });
    document.head.appendChild(l); await ok;
  }
  await Promise.all([600, 700, 800].map((w) => document.fonts.load(font(40, w), 'Éàç0')));
  const b = buildBulletin(), rows = b.rows, worst = rows[0], best = rows[rows.length - 1];
  const day = new Date(state.today + 'T12:00:00Z');
  const weekday = day.toLocaleDateString('fr-CA', { weekday: 'long', timeZone: 'UTC' }), dateText = day.toLocaleDateString('fr-CA', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  const [from, to] = EVENING.map((m) => m / SLOT_MIN), last = Math.min(to, state.nowSlot);
  const month = +state.today.slice(5, 7), snow = [12, 1, 2, 3].includes(month) || window.CITY_EVENTS?.weather === 'neige' ? makeSnow(window.CITY_EVENTS?.weather === 'neige') : () => {};
  const festive = month === 12;

  const ground = snowGround(), machine = resurfacer(), ice = await iceMap(), lastWeek = await worstOn(shiftDate(state.today, -7));
  const quiet = !worst || worst.peak.delay < 180;
  const roadById = new Map(ice.roads.map((r) => [r.id, r]));
  const spot = new Map(CROSSINGS.map((c) => [c.id, pathMid(roadById.get(c.links[c.links.length - 1])?.pts || [[RINK.w / 2, RINK.h / 2]])]));
  const ratioAt = (id, s) => { const v = linkAt(id, s); return v ? v.ratio : null; };
  const slowCount = (s) => CROSSINGS.filter((c) => { const v = crossingAt(c, s); return v && (v.closed || v.delay >= 120); }).length;

  // --- timeline from the voice ---
  // French puts a space before ? and : so glue those back on; show "16 h 45" and "Pie-IX"
  const shown = [];
  for (const w of words) {
    if (/^[?!:;»]+$/.test(w.text) && shown.length) { shown.at(-1).text += ' ' + w.text; shown.at(-1).end = w.end; continue; }
    shown.push({ ...w, text: w.text.replace(/^heures\b/, 'h').replace('Pie-Neuf', 'Pie-IX') });
  }
  const sentences = [];
  for (const w of shown) {
    if (!sentences.length || sentences.at(-1).done) sentences.push({ words: [], done: false });
    const s = sentences.at(-1); s.words.push(w); if (/[.?!]$/.test(w.text)) s.done = true;
  }
  const CAP = 74, measure = newCanvas(8, 8).getContext('2d'); measure.font = font(CAP, 700);
  const wrap = (ws) => {
    const lines = [[]]; let x = 0;
    ws.forEach((w, i) => {
      const wd = measure.measureText(w.text + ' ').width;
      // keep "vers 16 h 45" and "12 minutes" in one piece
      let j = i; // last word that has to stay on this word's line
      while (ws[j + 1] && ((/^(vers|à|de|le|la)$/.test(ws[j].text)) || (/^\d+$/.test(ws[j].text) && /^(h|minutes)\b/.test(ws[j + 1].text)) || (ws[j].text === 'h' && /^\d/.test(ws[j + 1].text)))) j++;
      const glued = measure.measureText(ws.slice(i + 1, j + 1).map((q) => q.text).join(' ')).width;
      if (x + wd + glued > 890 && lines.at(-1).length) { lines.push([]); x = 0; }
      lines.at(-1).push({ ...w, x }); x += wd;
    });
    return lines;
  };
  const captions = [];
  for (const s of sentences) {
    let rest = s.words;
    while (rest.length) {
      const l = wrap(rest); let n = l.slice(0, 2).flat().length;
      if (n < rest.length) {
        const full = n;
        for (let i = full - 1; i > 2 && n === full; i--) if (/[,:;]$/.test(rest[i].text)) n = i + 1;
        for (let i = full - 1; i > full / 2 && n === full; i--) if (/^(vers|à|au|et|avec|contre|a|reçoit|reçoivent|qui)$/.test(rest[i].text)) n = i;
      }
      captions.push({ lines: wrap(rest.slice(0, n)), start: rest[0].start });
      rest = rest.slice(n);
    }
  }
  const openEnd = (sentences[1]?.words[0].start ?? 2.4) - 0.1;
  const endStart = (sentences.find((x) => x.words.slice(0, 3).map((w) => w.text).join(' ').startsWith('Le plus fluide')) || sentences.at(-1)).words[0].start - 0.15;
  const total = Math.max(voiceEnd + 1.8, endStart + 5.5);

  // when is each road named?
  const norm = (t) => t.toLowerCase().replace(/[^\p{L}\d]/gu, ''), skip = new Set(['le', 'la', '']);
  const said = words.map((w) => ({ n: norm(w.text), t: w.start })).filter((w) => !skip.has(w.n));
  const mentions = [];
  for (const r of rows.slice(0, 6)) {
    const want = r.c.say.split(/\s+/).map(norm).filter((w) => !skip.has(w));
    for (let i = 0; i + want.length <= said.length; i++) if (want.every((w, k) => said[i + k].n === w) && said[i].t > openEnd - 0.2 && said[i].t < endStart) { mentions.push({ r, t: said[i].t }); break; }
  }
  mentions.sort((a, z) => a.t - z.t);
  mentions.forEach((m, i) => { m.end = Math.min(mentions[i + 1]?.t - 0.12 || endStart, m.t + 6.5); });

  // clock: 15 h as the ice is cleaned, 20 h by the end card; if the worst moment came early
  // enough, it slows down there while that road is described
  const keys = [[openEnd - 0.1, from], [endStart, last]];
  const slotAt = (t) => { for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], clamp01((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]))); return last; };

  // the replay stays close enough that the roads fill the rink: centred on the bridges around the
  // island's east half, where most of the ways off are; the far-west ones come in when named
  const middle = ['champlain', 'jacques-cartier', 'victoria', 'lafontaine', 'pie-ix', 'a25', 'a15', 'a19'].map((id) => spot.get(id)).filter(Boolean);
  const home = { x: middle.reduce((a, p) => a + p[0], 0) / middle.length, y: middle.reduce((a, p) => a + p[1], 0) / middle.length, z: 1.4 }, cams = [{ t: 0, ...home }];
  const hookCam = { ...spot.get(worst.c.id), z: 2.6 };
  [hookCam.x, hookCam.y] = spot.get(worst.c.id);
  for (const m of mentions) { const [x, y] = spot.get(m.r.c.id); cams.push({ t: m.t - 0.25, x, y, z: 2.1 }); }
  if (mentions.length) cams.push({ t: mentions.at(-1).end - 0.1, ...home });
  const camAt = (t, hook) => {
    let c = hook ? { ...hookCam, z: lerp(2.3, 2.9, ease(t / Math.max(1, openEnd))) } : cams[0]; // slow push-in on the worst road
    for (let i = 1; !hook && i < cams.length; i++) { const k = ease((t - cams[i].t) / 1.05); if (k <= 0) break; c = { x: lerp(c.x, cams[i].x, k), y: lerp(c.y, cams[i].y, k), z: lerp(c.z, cams[i].z, k) }; }
    const hw = RINK.w / 2 / c.z, hh = RINK.h / 2 / c.z;
    return { z: c.z, x: Math.max(hw, Math.min(RINK.w - hw, c.x)), y: Math.max(hh, Math.min(RINK.h - hh, c.y)) };
  };
  for (const m of mentions) { const c = camAt(m.t + 1.1); m.above = (spot.get(m.r.c.id)[1] - c.y) * c.z > 60; }

  const cv = newCanvas(SW, SH), g = cv.getContext('2d');

  function drawRink(t, slot, hook) {
    const { x, y, w, h, r } = RINK, i = Math.floor(slot), f = slot - i, cam = camAt(t, hook);
    // boards: white dasher, blue cap rail, yellow kick plate
    const ring = (o, col) => { g.fillStyle = col; g.beginPath(); g.roundRect(x - o, y - o, w + o * 2, h + o * 2, r + o); g.fill(); };
    shadowed(g, 46, 20, 0.6, () => ring(34, '#1d4f9c')); ring(26, '#f7fafd'); ring(8, '#f5c433');
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip();
    const at = ([px, py]) => [x + w / 2 + (px - cam.x) * cam.z, y + h / 2 + (py - cam.y) * cam.z], [ox, oy] = at([0, 0]);
    g.drawImage(ice.img, ox, oy, w * cam.z, h * cam.z);
    const named = hook ? { r: worst, t: -1, end: 1e9, hook } : mentions.filter((m) => t >= m.t - 0.1 && t < m.end).at(-1);
    const focus = named ? ease((t - named.t + 0.1) / 0.5) * ease((named.end - t) / 0.3) : 0, focusLinks = new Set(named?.r.c.links);
    for (const p of ice.places) { const [px, py] = at(p.p); g.save(); g.translate(px, py); g.rotate((p.rot * Math.PI) / 180); g.font = font(27, 700); g.letterSpacing = '4px'; g.textAlign = 'center'; g.fillStyle = 'rgba(42,74,122,.62)'; g.fillText(p.n, 0, 0); g.restore(); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    const stroke = (rd, width, color) => { g.lineWidth = width; g.strokeStyle = color; g.beginPath(); rd.pts.forEach((p, k) => { const q = at(p); k ? g.lineTo(...q) : g.moveTo(...q); }); g.stroke(); };
    const grow = lerp(1, 1.5, (cam.z - 1) / 1.6);
    // a named road shows the colour it had at the peak its sign describes
    const colorNow = (id) => {
      const s0 = focusLinks.has(id) ? named.r.peak.slot : i, s1 = focusLinks.has(id) ? s0 : Math.min(last, i + 1), a = trafficHex(ratioAt(id, s0)), z = trafficHex(ratioAt(id, s1));
      return a === z ? a : mixHex(a, z, ease((f - 0.65) / 0.35));
    };
    for (const rd of [...ice.roads].sort((a, z) => focusLinks.has(a.id) - focusLinks.has(z.id))) {
      if (ratioAt(rd.id, i) == null) continue;
      if (focusLinks.has(rd.id)) { g.globalAlpha = 0.6 * focus * (0.75 + 0.25 * Math.sin(t * 6)); stroke(rd, 15 * grow + 30, '#ffd95e'); g.globalAlpha = 1; }
      // raised like a ribbon on the ice: a soft shadow under it, a white rim, the colour on top
      g.save(); g.translate(0, 7 * grow); stroke(rd, 15 * grow + 10, 'rgba(18,41,79,.3)'); g.restore();
      stroke(rd, 15 * grow + 7, '#fff'); stroke(rd, 15 * grow, colorNow(rd.id));
    }
    for (const c of CROSSINGS) if (named?.r.c !== c) puck(g, c.id, ...at(spot.get(c.id)), 21 * lerp(1, 1.12, cam.z - 1));
    if (named?.hook) puck(g, named.r.c.id, ...at(spot.get(named.r.c.id)), 34);
    else if (named) {
      const c = named.r.c, [px, py] = at(spot.get(c.id)); puck(g, c.id, px, py, 29);
      g.font = font(46, 700); const tw = Math.max(g.measureText(c.name).width, 250) + 138, th = 130;
      const left = Math.max(x + 26, Math.min(x + w - tw - 26, px - tw / 2)), top = named.above ? py - th - 58 : py + 58;
      g.globalAlpha = focus; g.translate(0, (1 - focus) * 16);
      g.strokeStyle = NAVY; g.lineWidth = 6; g.beginPath(); g.moveTo(px, py + (named.above ? -32 : 32)); g.lineTo(px, named.above ? top + th - 4 : top + 4); g.stroke();
      shadowed(g, 28, 12, 0.5, () => { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(left, top, tw, th, 14); g.fill(); });
      g.save(); g.beginPath(); g.roundRect(left, top, tw, th, 14); g.clip(); g.fillStyle = NAVY; g.fillRect(left, top, 96, th); g.fillStyle = '#c9283a'; g.fillRect(left + 96, top, 7, th); g.restore();
      puck(g, c.id, left + 48, top + th / 2, 33);
      g.fillStyle = NAVY; g.font = font(46, 700); g.fillText(c.name, left + 122, top + 56);
      g.fillStyle = '#c9283a'; g.font = font(42, 700); g.fillText(`${fmtDelay(named.r.peak.delay)} à ${fmtTime(named.r.peak.slot * SLOT_MIN)}`, left + 122, top + 106);
    }
    g.restore();
    // gloss, shadow of the boards, credit
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip();
    const gl = g.createLinearGradient(x, y, x + w, y + h); gl.addColorStop(0, 'rgba(255,255,255,.35)'); gl.addColorStop(0.28, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(40,80,140,.12)');
    g.fillStyle = gl; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(20,45,90,.22)'; g.lineWidth = 14; g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke(); g.restore();
    g.font = font(21, 600); g.textAlign = 'center'; g.fillStyle = 'rgba(18,41,79,.8)'; g.fillText('© OpenStreetMap contributors, © CARTO', SW / 2, y + h - 16); g.textAlign = 'left';
  }
  const CAPB = { x: 40, y: 196, w: 1000, h: 250 };
  function drawCaption(t) {
    const { x, y, w, h } = CAPB;
    for (const px of [170, SW - 170]) { g.strokeStyle = '#1b2b49'; g.lineWidth = 12; g.beginPath(); g.moveTo(px, -10); g.lineTo(px, y + 10); g.stroke(); }
    board(g, x, y, w, h);
    const c = captions.filter((c) => t >= c.start - 0.12).at(-1);
    if (c) c.lines.forEach((line, i) => { for (const wd of line) {
      const k = ease((t - wd.start + 0.08) / 0.14); g.font = font(CAP, 700); g.fillStyle = mixHex(UNLIT, LIT, k); g.shadowColor = AMBER; g.shadowBlur = 12 * k;
      g.fillText(wd.text, x + 48 + wd.x, c.lines.length === 1 ? y + 150 : y + 106 + i * 86); g.shadowBlur = 0;
    } });
    lamps(g, x, y, w, h);
  }
  function drawClock(slot) {
    const x = 40, y = 1440, w = 1000, h = 226, min = Math.floor((slot * SLOT_MIN) / 5) * 5;
    board(g, x, y, w, h);
    digits(g, `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`, x + 50, y + 42, 78, 116);
    const n = String(slowCount(Math.round(slot))).padStart(2, ' ');
    g.fillStyle = MUTED; g.font = font(36, 700); g.fillText('SORTIES', x + 520, y + 92); g.fillText('LENTES', x + 520, y + 132);
    digits(g, n, x + 660, y + 50, 62, 96, AMBER);
    g.fillStyle = LIT; g.font = font(50, 700); g.fillText(`sur ${CROSSINGS.length}`, x + 834, y + 130);
    // the evening as a strip, 15 h to 20 h, coloured by how many ways off were slow
    const n0 = to - from, sw = (w - 108) / n0;
    for (let s = from; s < to; s++) {
      const k = slowCount(s), on = s <= slot;
      g.fillStyle = !on ? '#2a2d35' : k === 0 ? TRAFFIC.g : k <= 2 ? TRAFFIC.y : k <= 4 ? TRAFFIC.r : '#c01a35';
      g.fillRect(x + 54 + (s - from) * sw, y + 178, sw - 2, 26);
    }
    g.fillStyle = LIT; g.fillRect(x + 54 + clamp01((slot - from) / n0) * (w - 108) - 2, y + 170, 4, 42);
  }
  function drawEndCard(t) {
    const k = (t - endStart) / 0.75; if (k <= 0) return;
    const drop = 1 - (1 - clamp01(k)) ** 3, bounce = k < 1 ? 0 : Math.sin((k - 1) * 9) * 9 * Math.exp(-(k - 1) * 3.2);
    g.fillStyle = `rgba(8,18,44,${0.45 * clamp01(k)})`; g.fillRect(0, 0, SW, SH);
    const x = 40, w = 1000, h = 1190, y = lerp(SH + 60, 478, drop) - bounce;
    board(g, x, y, w, h);
    g.textAlign = 'center'; g.fillStyle = LIT; g.font = font(92, 800); g.fillText('LES TROIS ÉTOILES', SW / 2, y + 124);
    g.fillStyle = MUTED; g.font = font(42, 600); g.fillText(`Pires sorties du ${weekday} ${dateText}`, SW / 2, y + 180); g.textAlign = 'left';
    rows.slice(0, 3).forEach((r, i) => {
      const yy = y + 222 + i * 206, pop = ease((t - endStart - 0.5 - i * 0.22) / 0.35); g.globalAlpha = pop;
      g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.roundRect(x + 40, yy, w - 80, 188, 14); g.fill();
      star(g, x + 128, yy + 98, 70 * lerp(0.6, 1, pop), String(i + 1));
      let s = 66; do g.font = font(s--, 700); while (g.measureText(r.c.name).width > 480);
      g.fillStyle = LIT; g.fillText(r.c.name, x + 226, yy + 88);
      g.fillStyle = MUTED; g.font = font(44, 600); g.fillText(`à ${fmtTime(r.peak.slot * SLOT_MIN)}`, x + 226, yy + 146);
      g.textAlign = 'right'; g.fillStyle = AMBER; g.font = font(88, 800); g.fillText(fmtDelay(r.peak.delay), x + w - 70, yy + 124); g.textAlign = 'left'; g.globalAlpha = 1;
    });
    const yy = y + 900; g.fillStyle = MUTED; g.font = font(42, 600); g.fillText('Le plus fluide', x + 60, yy);
    puck(g, best.c.id, x + 96, yy + 62, 36); g.fillStyle = LIT; g.font = font(62, 700); g.fillText(best.c.name, x + 152, yy + 84);
    g.fillStyle = AMBER; g.font = font(58, 800); g.fillText(HANDLE, x + 60, yy + 182);
    g.fillStyle = MUTED; g.font = font(40, 600); g.fillText('Carte en direct : lien dans la bio', x + 60, yy + 230);
    g.textAlign = 'right'; g.font = font(28, 600); g.fillText('Données : TomTom', x + w - 60, yy + 230); g.textAlign = 'left';
    lamps(g, x, y, w, h);
  }

  // the first thing anyone sees: the night's worst delay, big
  function drawHook(t) {
    const x = 40, y = 158, w = 1000, h = 326;
    board(g, x, y, w, h);
    g.fillStyle = AMBER; g.font = font(44, 700); g.letterSpacing = '3px';
    g.fillText(quiet ? `${weekday.toUpperCase()} SOIR` : `PIRE SORTIE · ${weekday.toUpperCase()} SOIR`, x + 50, y + 74); g.textAlign = 'right'; g.fillText(HANDLE, x + w - 50, y + 74); g.textAlign = 'left'; g.letterSpacing = '0px';
    const big = quiet ? 'FLUIDE' : fmtDelay(worst.peak.delay).replace(' min', '');
    g.font = font(236, 800); g.fillStyle = SEG; g.shadowColor = SEG; g.shadowBlur = 26 + 8 * Math.sin(t * 5);
    g.fillText(big, x + 40, y + 280); g.shadowBlur = 0;
    const bx = x + 70 + g.measureText(big).width;
    if (!quiet) { g.font = font(64, 800); g.fillText('MIN', bx - 14, y + 280); }
    const tx = quiet ? bx : bx + 120;
    let s = 60; do g.font = font(s--, 700); while (g.measureText(worst.c.name).width > x + w - 50 - tx && s > 34);
    g.fillStyle = LIT; g.fillText(quiet ? `max ${fmtDelay(worst.peak.delay)}` : worst.c.name, tx, y + 170);
    g.fillStyle = MUTED; g.font = font(46, 600); g.fillText(quiet ? 'pour quitter l’île' : `à ${fmtTime(worst.peak.slot * SLOT_MIN)}`, tx, y + 228);
    if (lastWeek != null) { g.fillStyle = MUTED; g.font = font(36, 600); g.fillText(`${weekday[0].toUpperCase() + weekday.slice(1)} dernier : ${fmtDelay(lastWeek)}`, tx, y + 282); }
    lamps(g, x, y, w, h);
  }
  function scene(t, hook) {
    const slot = hook ? worst.peak.slot : slotAt(t);
    g.drawImage(ground, 0, 0); drawRink(t, slot, hook); snow(g, t); drawClock(slot);
    if (hook) drawHook(t); else { drawEndCard(t); drawCaption(t); }
    if (festive) stringLights(g, t);
  }

  function drawAt(t) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.letterSpacing = '0px'; g.shadowBlur = 0;
    const p = (t - (openEnd - 0.55)) / 1.0, rear = lerp(SH + RESURF_H, -40, clamp01(p)); // everything below the squeegee is the replay
    if (rear > 0) scene(t, true);
    if (rear < SH) {
      g.save(); g.beginPath(); g.rect(0, Math.max(0, rear), SW, SH); g.clip();
      scene(t, false);
      if (p < 1) { const s = g.createLinearGradient(0, rear, 0, rear + 420); s.addColorStop(0, 'rgba(255,255,255,.85)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(0, rear, SW, 420); }
      g.restore();
    }
    if (p > 0 && p < 1) g.drawImage(machine, Math.sin(t * 40) * 1.5, rear - RESURF_H);
  }
  return { canvas: cv, total, drawAt, info: { openEnd, endStart, total, mentions: mentions.map((m) => [m.r.c.name, m.t]), keys } };
}
