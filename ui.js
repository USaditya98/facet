'use strict';
const VERSION = '1.6'; // set by tools/release.js, together with version.json
// A slow connection can mix files from two versions. Restart rather than risk the save.
if (Core.VERSION !== VERSION) {
  if (!sessionStorage.getItem('mixed')) { sessionStorage.setItem('mixed', '1'); setTimeout(() => location.reload(), 400); }
  throw Error('Files from two versions');
}
sessionStorage.removeItem('mixed');
const $ = id => document.getElementById(id);
const cv = $('game'), cx = cv.getContext('2d');
const TAU = Math.PI * 2, W = 400, INK = '#1B2236', BG = '#DCE4EF', SOFT = '#56607A';
const FILL = { tri: '#F0503C', circ: '#FFB31A', sq: '#14A06F', dia: '#2F7BEF', hex: '#8B4BE0' };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const COLS = Core.COLS;

/* ---------- save ---------- */
// Boards from before the sixth column live under OLD. They are copied across once and left there as a backup.
const KEY = 'facet-save-2', OLD = 'facet-save';
let s, ready = false;
let base = null; // your own game, set aside while you play a friend's challenge
const newest = (a, b) => !a || b && (b.rev || 0) > (a.rev || 0) ? b : a;
function quickLoad(key) { try { return Core.upgradeSave(JSON.parse(localStorage.getItem(key))); } catch { return null; } }
function load() { s = quickLoad(KEY) || quickLoad(OLD) || Core.newGame(); }
// Browsers can hold localStorage in memory for a while, and lose it if the app is killed.
// IndexedDB with strict durability reaches the disk before it reports success, so every save goes to both.
const disk = new Promise(done => {
  try {
    const q = indexedDB.open('facet', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('save');
    q.onsuccess = () => done(q.result); q.onerror = () => done(null);
  } catch { done(null); }
});
async function diskSave(data) {
  const db = await disk; if (!db) return false;
  return new Promise(done => {
    try {
      const t = db.transaction('save', 'readwrite', { durability: 'strict' });
      t.objectStore('save').put(data, KEY);
      t.oncomplete = () => done(true); t.onerror = t.onabort = () => done(false);
    } catch { done(false); }
  });
}
async function diskLoad(key) {
  const db = await disk; if (!db) return null;
  return new Promise(done => {
    try { const q = db.transaction('save').objectStore('save').get(key); q.onsuccess = () => done(q.result || null); q.onerror = () => done(null); } catch { done(null); }
  });
}
// Battles are never saved half-way; reopening mid-battle returns you to the planning step.
// Resolves to true once the save is safely stored.
async function store() {
  if (!ready || s.ch || battle && !battle.over) return false; // a challenge never touches your save
  s.seen = Date.now(); s.rev = (s.rev || 0) + 1; // the higher rev is the newer copy
  const text = JSON.stringify(s); let quick = false;
  try { localStorage.setItem(KEY, text); quick = true; } catch { /* storage blocked */ }
  return await diskSave(JSON.parse(text)) || quick;
}
function fmt(n) {
  n = Math.floor(n);
  if (n < 1000) return String(n);
  const u = ['K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp'], e = Math.min(u.length, Math.floor(Math.log10(n) / 3)), v = n / 1000 ** e;
  return v >= 1e4 ? n.toExponential(1).replace('+', '') : (v < 10 ? (Math.floor(v * 100) / 100).toFixed(2) : v < 100 ? (Math.floor(v * 10) / 10).toFixed(1) : Math.floor(v)) + u[e - 1];
}

/* ---------- sound ---------- */
let ac, lastShot = 0;
function wake() {
  if (!s.sound) return;
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { /* no audio */ }
}
function tone(f, dur, type = 'sine', vol = 0.12, to = f, delay = 0) {
  if (!s.sound || !ac || ac.state !== 'running') return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
}
const buzz = p => { if (s.sound && navigator.vibrate) navigator.vibrate(p); };

/* ---------- state ---------- */
const CELLS = COLS * Core.MAX_ROWS, CHIME = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
let battle = null, speed = 1;
let drag = null;      // { src, piece, x, y, moved }
let picked = null;    // tapped source, waiting for a second tap
// Everything below only affects how things look.
let real = 0, shake = 0, slow = 0, shopOut = 0, sellT = 0, banner = null, money = 0, moneyText = '';
let streak = 0, lastKill = -9, chain = 0, lastMerge = -9;
let parts = [], beams = [], rings = [], labels = [], corpses = [], coins = [], ghosts = [], timers = [];
const streakPop = { n: 0, t: 0, b: 0 }, wall = { now: 1, lag: 1, hit: 0 }, cards = [], cellGlow = Array(CELLS).fill(0);
const glow = Array.from({ length: COLS }, () => ({ a: 0, c: INK }));
const rest = () => ({ x: 0, y: 0, vx: 0, vy: 0, s: -1, vs: 0, q: 0, vq: 0, f: 0, old: null }); // s < 0: snap to the cell first
const vis = Array.from({ length: CELLS }, rest);

/* ---------- layout ---------- */
const L = {};
let scale = 1, H = 800;
function layout() {
  const box = $('stage').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2.5);
  const w = Math.round(box.width * d), h = Math.round(box.height * d);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const css = box.width / W;
  scale = w / W; H = box.height / css;
  const rows = Core.rowsOf(s), gap = 5;
  L.top = $('top').offsetHeight / css + 4;
  const bottom = H - $('bottom').offsetHeight / css - 4;
  L.shopH = 56; L.shopY = bottom - L.shopH;
  const room = L.shopY - L.top - 26;
  L.bx = 10; L.w = (W - 20 - (COLS - 1) * gap) / COLS; L.pw = L.w + gap;
  L.s = clamp((room - Math.max(125, room * 0.34)) / rows - gap, 26, L.w * 0.94);
  L.p = L.s + gap; L.z = Math.min(L.s, L.w); L.full = W - 20;
  L.by = L.shopY - 12 - rows * L.p + gap;
  L.wall = L.by - 15;
  L.fh = L.wall - L.top;
  L.css = css;
  $('info').style.top = (L.wall - 10) * css + 'px';
}
const cellAt = i => ({ x: laneX(i % COLS), y: L.by + Math.floor(i / COLS) * L.p + L.s / 2 });
const laneX = c => L.bx + c * L.pw + L.w / 2;
const foeY = p => L.top + 6 + p * (L.fh - 10);
function cellFrom(x, y) {
  const c = Math.floor((x - L.bx + 2.5) / L.pw), r = Math.floor((y - L.by + 3) / L.p);
  return c >= 0 && c < COLS && r >= 0 && r < Core.rowsOf(s) ? r * COLS + c : -1;
}
const cardW = () => (W - 24 - (s.offers.length - 1) * 8) / s.offers.length;
const cardX = i => 12 + i * (cardW() + 8);
const offerFrom = (x, y) => y < L.shopY || y > L.shopY + L.shopH ? -1 : s.offers.findIndex((_, i) => x >= cardX(i) && x <= cardX(i) + cardW());

/* ---------- shapes ---------- */
function poly(c, x, y, r, n, rot) { c.beginPath(); for (let i = 0; i < n; i++) c.lineTo(x + Math.cos(rot + i * TAU / n) * r, y + Math.sin(rot + i * TAU / n) * r); c.closePath(); }
function path(c, t, x, y, r) {
  if (t === 'tri') poly(c, x, y + r * 0.14, r, 3, -Math.PI / 2);
  else if (t === 'circ') { c.beginPath(); c.arc(x, y, r * 0.9, 0, TAU); }
  else if (t === 'sq') poly(c, x, y, r * 1.02, 4, Math.PI / 4);
  else if (t === 'dia') poly(c, x, y, r * 0.98, 4, 0);
  else poly(c, x, y, r * 0.92, 6, 0);
}
function piece(c, p, x, y, r, number = true) {
  if (r <= 0) return;
  if (p.f) { path(c, p.t, x, y, r); c.strokeStyle = INK; c.lineJoin = 'round'; c.lineWidth = r * 0.56; c.stroke(); } // evolved shapes have a dark rim
  path(c, p.t, x, y, r);
  c.fillStyle = c.strokeStyle = FILL[p.t]; c.lineJoin = 'round'; c.lineWidth = r * 0.28; c.stroke(); c.fill();
  // inner outlines appear from levels 5 and 9, so strong pieces read at a glance
  const marks = Math.min(p.t === 'tri' ? 1 : 2, Math.floor((p.l - 1) / 4));
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = Math.max(1, r * 0.06);
  for (let i = 0; i < marks; i++) { path(c, p.t, x, y, r * (1.02 - i * 0.14)); c.stroke(); }
  if (!number) return;
  c.fillStyle = p.t === 'circ' ? INK : '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `800 ${r * (p.l > 9 ? (p.t === 'tri' ? 0.74 : 0.86) : 0.98)}px ${font()}`;
  c.fillText(p.l, x, y + (p.t === 'tri' ? r * 0.24 : r * 0.05));
  if (p.f) badge(c, p.t + p.f, x + r * 0.86, y - r * 0.8, r * 0.46);
}
// Small signs that show which form a shape took.
const SIGNS = {
  tria(c) { c.arc(0, 0, 0.5, 0, TAU); for (const [x, y] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { c.moveTo(x * 0.3, y * 0.3); c.lineTo(x * 0.8, y * 0.8); } },
  trib(c) { for (const y of [-0.45, 0, 0.45]) { c.moveTo(-0.45, y + 0.2); c.lineTo(0, y - 0.2); c.lineTo(0.45, y + 0.2); } },
  circa(c) { c.moveTo(-0.7, 0); c.lineTo(0.7, 0); c.moveTo(-0.4, -0.3); c.lineTo(-0.7, 0); c.lineTo(-0.4, 0.3); c.moveTo(0.4, -0.3); c.lineTo(0.7, 0); c.lineTo(0.4, 0.3); },
  circb(c) { c.moveTo(0, -0.7); c.quadraticCurveTo(0.75, 0.1, 0.35, 0.5); c.quadraticCurveTo(0, 0.8, -0.35, 0.5); c.quadraticCurveTo(-0.6, 0.1, 0, -0.7); },
  sqa(c) { c.rect(-0.5, -0.4, 1, 0.85); c.moveTo(0, -0.1); c.lineTo(0, 0.2); },
  sqb(c) { c.moveTo(0, -0.6); c.lineTo(0, 0.6); c.moveTo(-0.6, 0); c.lineTo(0.6, 0); },
  diaa(c) { for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + Math.PI / 2; c.moveTo(-Math.cos(a) * 0.7, -Math.sin(a) * 0.7); c.lineTo(Math.cos(a) * 0.7, Math.sin(a) * 0.7); } },
  diab(c) { for (const x of [-0.45, 0, 0.45]) { c.moveTo(x, x ? -0.3 : -0.65); c.lineTo(x, x ? 0.3 : 0.65); } },
  hexa(c) { c.moveTo(0, 0.6); c.lineTo(0, -0.6); c.moveTo(-0.45, -0.15); c.lineTo(0, -0.6); c.lineTo(0.45, -0.15); },
  hexb(c) { c.moveTo(-0.5, -0.5); c.lineTo(0.5, 0.5); c.moveTo(0.5, -0.5); c.lineTo(-0.5, 0.5); },
  ready(c) { c.moveTo(-0.45, 0.35); c.lineTo(0, -0.1); c.lineTo(0.45, 0.35); c.moveTo(-0.45, -0.1); c.lineTo(0, -0.55); c.lineTo(0.45, -0.1); },
};
function badge(c, k, x, y, r, fill = INK) {
  c.save(); c.translate(x, y); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fillStyle = fill; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = r * 0.18; c.stroke();
  c.scale(r * 0.82, r * 0.82); c.beginPath(); SIGNS[k](c); c.lineWidth = 0.24; c.lineCap = c.lineJoin = 'round'; c.stroke(); c.restore();
}
function enemy(c, k, x, y, r, flash) {
  c.fillStyle = flash ? '#6B7794' : INK; c.strokeStyle = INK; c.lineJoin = 'round'; c.lineWidth = r * 0.2;
  const draw = () => { c.fill(); c.stroke(); };
  if (k === 'basic') { c.beginPath(); c.arc(x, y, r * 0.78, 0, TAU); draw(); }
  else if (k === 'swarm') { poly(c, x, y, r * 0.62, 3, Math.PI / 2); draw(); }
  else if (k === 'tank') { poly(c, x, y, r * 1.25, 4, Math.PI / 4); draw(); }
  else if (k === 'armor') { poly(c, x, y, r * 0.72, 6, 0); draw(); c.lineWidth = r * 0.16; poly(c, x, y, r * 1.12, 6, 0); c.stroke(); }
  else if (k === 'split') { for (const q of [-1, 1]) { poly(c, x + q * r * 0.42, y, r * 0.62, 3, q < 0 ? Math.PI : 0); draw(); } }
  else if (k === 'medic') { c.beginPath(); c.arc(x, y, r * 0.88, 0, TAU); draw(); c.fillStyle = '#fff'; c.fillRect(x - r * 0.55, y - r * 0.17, r * 1.1, r * 0.34); c.fillRect(x - r * 0.17, y - r * 0.55, r * 0.34, r * 1.1); }
  else if (k === 'jammer') { poly(c, x, y, r * 0.95, 5, -Math.PI / 2); draw(); c.fillStyle = '#fff'; c.fillRect(x - r * 0.55, y - r * 0.14, r * 1.1, r * 0.34); }
  else {
    // bosses share a body; the red mark shows which one it is
    poly(c, x, y, r * 1.5, 8, Math.PI / 8); draw(); c.fillStyle = '#F0503C';
    if (k === 'cleave') { for (const q of [-1, 1]) { c.beginPath(); c.arc(x + q * r * 0.16, y, r * 0.72, q < 0 ? Math.PI / 2 : -Math.PI / 2, q < 0 ? Math.PI * 1.5 : Math.PI / 2); c.fill(); } }
    else if (k === 'bulwark') { poly(c, x, y, r * 0.78, 6, 0); c.fill(); c.fillStyle = INK; poly(c, x, y, r * 0.4, 6, 0); c.fill(); }
    else if (k === 'brood') { for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + i * TAU / 3; poly(c, x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.4, 3, Math.PI / 2); c.fill(); } }
    else if (k === 'hush') { c.fillRect(x - r * 0.8, y - r * 0.22, r * 1.6, r * 0.44); }
    else { c.beginPath(); c.arc(x, y, r * 0.5, 0, TAU); c.fill(); }
  }
}
let fontName;
const font = () => fontName || (fontName = getComputedStyle(document.body).fontFamily);
function box(x, y, w, h, r, fill) { cx.beginPath(); cx.roundRect(x, y, w, h, r); cx.fillStyle = fill; cx.fill(); }
function words(t, x, y, size, color = INK, align = 'center', weight = 800) { cx.fillStyle = color; cx.textAlign = align; cx.textBaseline = 'middle'; cx.font = `${weight} ${size}px ${font()}`; cx.fillText(t, x, y); }

/* ---------- drawing ---------- */
const outBack = t => { t = clamp(t, 0, 1) - 1; return 1 + 2.4 * t * t * t + 1.4 * t * t; };
const ease = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const lookOf = e => e.boss || e.k;
const foeX = e => laneX(e.x);

// Draw a piece with rotation, stretch and a white flash.
function pose(p, x, y, r, o = {}) {
  const sx = o.sx === undefined ? 1 : o.sx, sy = o.sy === undefined ? sx : o.sy;
  if (sx <= 0.01 || sy <= 0.01) return;
  cx.save(); cx.translate(x, y); if (o.rot) cx.rotate(o.rot); cx.scale(sx, sy);
  if (o.lift) { cx.save(); cx.translate(0, o.lift); cx.globalAlpha *= 0.16; path(cx, p.t, 0, 0, r * 1.08); cx.fillStyle = INK; cx.fill(); cx.restore(); }
  piece(cx, p, 0, 0, r);
  if (o.flash > 0.01) { cx.globalAlpha *= Math.min(1, o.flash); path(cx, p.t, 0, 0, r); cx.fillStyle = cx.strokeStyle = '#fff'; cx.lineWidth = r * 0.28; cx.stroke(); cx.fill(); }
  cx.restore();
}

function draw() {
  cx.setTransform(scale, 0, 0, scale, 0, 0);
  cx.fillStyle = BG; cx.fillRect(0, 0, W, H + 1);
  cx.save();
  if (shake > 0.2 && !calm) cx.translate(Math.sin(real * 71) * shake * 0.5, Math.cos(real * 57) * shake * 0.5);
  const held = drag && drag.moved ? drag : null, hover = held ? cellFrom(held.x, held.y) : -1;
  const activeSrc = held ? held.src : picked, active = activeSrc && pieceOf(activeSrc);
  const n = Core.rowsOf(s) * COLS;

  // lanes
  for (let c = 0; c < COLS; c++) {
    box(laneX(c) - L.w / 2, L.top, L.w, L.fh - 4, 10, '#E9EEF6');
    if (glow[c].a > 0.01) { cx.globalAlpha = glow[c].a; box(laneX(c) - L.w / 2, L.top, L.w, L.fh - 4, 10, glow[c].c); cx.globalAlpha = 1; }
  }
  if (streakPop.n > 2 && streakPop.t > 0) {
    cx.globalAlpha = Math.min(1, streakPop.t) * 0.13;
    words(`x${streakPop.n}`, W / 2, L.top + L.fh * 0.52, 120 * (1 + streakPop.b * 0.25));
    cx.globalAlpha = 1;
  }
  if (!battle || battle.t < 0.3) preview(battle ? battle.t / 0.3 : 0);

  // wall
  const full = L.full, jolt = wall.hit * 4;
  box(L.bx, L.wall - 2 + jolt, full, 9, 4.5, '#B9C5D6');
  if (wall.lag > 0.005) box(L.bx, L.wall - 2 + jolt, Math.max(9, full * wall.lag), 9, 4.5, '#F9A99D');
  if (wall.now > 0.005) box(L.bx, L.wall - 2 + jolt, Math.max(9, full * wall.now), 9, 4.5, wall.now < 0.35 || wall.hit > 0.4 ? '#F0503C' : INK);

  // board
  for (let i = 0; i < n; i++) {
    const { x, y } = cellAt(i), p = s.board[i], up = 1 + cellGlow[i] * 0.06, kw = L.w * up, kh = L.s * up;
    box(x - kw / 2, y - kh / 2, kw, kh, 12, cellGlow[i] > 0.5 ? '#fff' : '#F4F7FB');
    const mine = activeSrc && activeSrc.cell === i;
    if (active && !mine && Core.same(active, p) && !battle) {
      const q = L.w - 4 + Math.sin(real * 7) * 3, qh = q - L.w + L.s;
      cx.lineWidth = 4; cx.strokeStyle = FILL[p.t]; cx.beginPath(); cx.roundRect(x - q / 2, y - qh / 2, q, qh, 11); cx.stroke();
    }
    if (picked && picked.cell === i) { cx.lineWidth = 3; cx.strokeStyle = INK; cx.beginPath(); cx.roundRect(x - L.w / 2 + 1.5, y - L.s / 2 + 1.5, L.w - 3, L.s - 3, 11); cx.stroke(); }
  }
  // hexagon links, with power flowing outwards
  for (let i = 0; i < n; i++) for (const j of Core.supports(s, i)) if (s.board[j] && Core.TYPES[s.board[j].t].dmg && !(held && (held.src.cell === i || held.src.cell === j))) {
    const a = vis[i], b = vis[j];
    cx.strokeStyle = FILL[s.board[i].t]; cx.lineWidth = 6; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke();
    if (!calm) { cx.strokeStyle = s.board[i].t === 'sq' ? '#B9F2DC' : '#D9C2FF'; cx.lineWidth = 2.5; cx.setLineDash([5, 13]); cx.lineDashOffset = -real * (battle ? 46 : 18); cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke(); cx.setLineDash([]); }
  }
  for (let i = 0; i < n; i++) {
    const p = s.board[i]; if (!p || held && held.src.cell === i) continue;
    const v = vis[i], idle = calm || battle ? 0 : Math.sin(real * 2.1 + i * 0.9) * 0.014, sq = clamp(v.q, -0.35, 0.35);
    const off = battle && !battle.over && battle.jam[i] > 0;
    if (off) cx.globalAlpha = 0.3;
    pose(v.old || p, v.x + (off && !calm ? Math.sin(real * 46 + i) * 0.8 : 0), v.y, L.z * 0.28, { sx: v.s * (1 + sq + idle), sy: v.s * (1 - sq + idle), flash: v.f });
    if (!battle && Core.canEvolve(p) && !v.old) badge(cx, 'ready', v.x + L.z * 0.28, v.y - L.z * 0.26 + (calm ? 0 : Math.sin(real * 5) * 2), L.z * 0.17, FILL.hex);
    if (off) { cx.globalAlpha = 1; const q = L.z * 0.25; cx.strokeStyle = INK; cx.lineWidth = 5; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(v.x - q, v.y + q); cx.lineTo(v.x + q, v.y - q); cx.stroke(); cx.lineCap = 'butt'; }
  }

  if (battle) drawBattle();

  for (const r of rings) { cx.globalAlpha = r.t; cx.lineWidth = (r.w || 5) * r.t; cx.strokeStyle = r.c; cx.beginPath(); cx.arc(r.x, r.y, r.r * (1 - r.t * r.t * 0.75), 0, TAU); cx.stroke(); }
  for (const p of parts) {
    cx.globalAlpha = Math.min(1, p.t * 2.5); cx.fillStyle = p.c;
    if (p.n) poly(cx, p.x, p.y, p.r, p.n, p.a); else { cx.beginPath(); cx.arc(p.x, p.y, p.r * p.t, 0, TAU); }
    cx.fill();
  }
  for (const t of labels) { const k = outBack((1 - t.t) * 5); cx.globalAlpha = Math.min(1, t.t * 2); words(t.s, t.x, t.y, (t.z || 17) * k, t.c); }
  cx.globalAlpha = 1;
  cx.restore();

  for (const g of ghosts) { const q = g.age / g.life, k = q * q; pose(g.p, g.x + (g.tx - g.x) * k, g.y + (g.ty - g.y) * k, L.z * 0.3, { sx: 1 - k * 0.15 }); }
  shop(held);
  for (const c of coins) {
    if (c.age < 0) continue;
    const q = c.age / c.life, k = q * q * (3 - 2 * q), u = 1 - k;
    const x = u * u * c.x + 2 * u * k * c.mx + k * k * c.tx, y = u * u * c.y + 2 * u * k * c.my + k * k * c.ty;
    if (c.shard) { cx.save(); cx.translate(x, y); cx.rotate(q * 6); cx.scale(0.72, 1); poly(cx, 0, 0, 10, 4, 0); cx.restore(); cx.fillStyle = FILL.hex; cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; cx.stroke(); } else { cx.fillStyle = FILL.circ; cx.beginPath(); cx.arc(x, y, 4.6 - q * 1.2, 0, TAU); cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; cx.stroke(); }
  }
  if (held) pose(held.piece, held.rx, held.ry, L.z * 0.3, { rot: held.tilt, sx: held.z, lift: 9 });
  if (banner) {
    const q = banner.age / banner.life, inn = outBack(banner.age * 4.2), out = clamp((q - 0.78) / 0.22, 0, 1), y = L.top + L.fh * 0.42;
    cx.globalAlpha = 1 - out;
    const h = (banner.sub ? 84 : 62) * Math.max(0, inn);
    cx.fillStyle = banner.c; cx.fillRect(0, y - h / 2, W, h);
    const slide = (1 - Math.min(1, inn)) * -120 + out * 90;
    words(banner.text, W / 2 + slide, y - (banner.sub ? 13 : 0), 32, '#fff');
    if (banner.sub) words(banner.sub, W / 2 - slide, y + 20, 16, '#fff', 'center', 600);
    cx.globalAlpha = 1;
  }
}

let seen = { w: -1 };
function preview(leave) {
  if (seen.w !== s.w) {
    const by = {};
    for (const e of Core.wave(s.w)) (by[e.col] = by[e.col] || {})[lookOf(e)] = (by[e.col][lookOf(e)] || 0) + 1;
    seen = { w: s.w, at: real, cols: Object.entries(by).map(([c, ks]) => [+c, Object.keys(ks).sort((a, b) => (b in Core.BOSSES) - (a in Core.BOSSES)).map(k => [k, ks[k]])]) };
  }
  for (const [c, list] of seen.cols) list.forEach(([k, count], i) => {
    const q = calm ? 1 : outBack((real - seen.at - c * 0.05 - i * 0.07) * 3.6);
    if (q <= 0) return;
    const y = L.top + 22 + i * 32 - (1 - q) * 18 - leave * 20 + (calm ? 0 : Math.sin(real * 2.4 + c + i) * 1.2), x = laneX(c);
    cx.globalAlpha = 1 - leave;
    const big = k in Core.BOSSES;
    enemy(cx, k, x - (big ? 0 : 10), y, (big ? 13 : 10) * q);
    if (!big) words(count, x + 14, y, 15 * q);
    cx.globalAlpha = 1;
  });
}

function drawBattle() {
  for (const b of beams) {
    cx.globalAlpha = b.t * 0.3; cx.fillStyle = b.c || FILL.dia; const bt = b.top || L.top, w = b.w || 1; cx.fillRect(b.x - 11 * b.t * w, bt, 22 * b.t * w, b.y - bt);
    cx.globalAlpha = b.t; cx.fillRect(b.x - 4 * b.t * w, bt, 8 * b.t * w, b.y - bt);
    cx.fillStyle = '#fff'; cx.fillRect(b.x - 1.5 * b.t, bt, 3 * b.t, b.y - bt);
  }
  cx.globalAlpha = 1;
  for (const c of corpses) {
    const q = 1 - c.t; cx.globalAlpha = c.t;
    cx.save(); cx.translate(c.x, c.y); cx.scale(1 + q * 0.7, Math.max(0.05, 1 - q * 0.8)); enemy(cx, c.k, 0, 0, c.r, true); cx.restore();
  }
  cx.globalAlpha = 1;
  for (const e of battle.en) {
    if (e.p <= 0) continue;
    const boss = e.k === 'boss', x = foeX(e), y = foeY(e.p), r = boss ? (e.half ? 13 : 17) : 12, h = e.sq || 0;
    const born = calm ? 1 : Math.max(0.05, outBack((e.age || 0) * 4)), walk = calm ? 0 : Math.sin(real * (boss ? 5 : 9) * e.spd * 9 + e.col) * 0.05;
    if (e.burnT > 0) { for (let q = 0; q < 3; q++) { const a = real * 9 + q * 2.1 + e.col; cx.fillStyle = q % 2 ? FILL.tri : FILL.circ; cx.beginPath(); cx.arc(x + Math.sin(a) * r * 0.9, y - r * 0.9 - (a % 1) * 9, 4.5 - (a % 1) * 3, 0, TAU); cx.fill(); } }
    if (e.ice > 0.01) { cx.fillStyle = `rgba(47,123,239,${0.28 * e.ice})`; cx.beginPath(); cx.arc(x, y, r * (1.3 + e.ice * 0.45), 0, TAU); cx.fill(); }
    cx.save(); cx.translate(x, y - h * 4); cx.rotate(clamp((e.col - e.x) * 0.35, -0.35, 0.35)); cx.scale(born * (1 + h * 0.28 - walk), born * (1 - h * 0.22 + walk));
    enemy(cx, lookOf(e), 0, 0, r, h > 0.45); cx.restore();
    if (e.shield > 0) {
      // one segment for each hit the shield can still take
      const gap = TAU / Core.SHIELD, R = r * 2 + (e.guard || 0) * 5;
      cx.strokeStyle = e.guard > 0.4 ? '#fff' : '#56607A'; cx.lineWidth = 5;
      for (let i = 0; i < e.shield; i++) { const a = real * 0.8 + i * gap; cx.beginPath(); cx.arc(x, y, R, a, a + gap * 0.68); cx.stroke(); }
    }
    if (e.hp < e.max && e.k !== 'swarm') {
      const w = boss ? (e.half ? 34 : 50) : 26, by = y - r * (e.shield > 0 ? 2.4 : 1.75) - 4;
      box(x - w / 2, by, w, 4, 2, '#B9C5D6'); box(x - w / 2, by, w * clamp(e.lag, 0, 1), 4, 2, '#F9A99D'); box(x - w / 2, by, w * clamp(e.hp / e.max, 0, 1), 4, 2, '#F0503C');
    }
  }
  for (const h of battle.shots) {
    const a = cellAt(h.i), tx = foeX(h.e), ty = foeY(h.e.p), big = h.t === 'circ';
    const spot = q => [a.x + (tx - a.x) * q, a.y - L.s * 0.25 + (ty - a.y + L.s * 0.25) * q - (big ? Math.sin(q * Math.PI) * 34 : 0)];
    const q = clamp(h.age / h.life, 0, 1), [x, y] = spot(q);
    cx.strokeStyle = cx.fillStyle = FILL[h.t]; cx.lineCap = 'round';
    for (let i = 3; i > 0; i--) { const [u, v] = spot(Math.max(0, q - i * 0.07)), [u2, v2] = spot(Math.max(0, q - (i - 1) * 0.07)); cx.globalAlpha = 0.5 - i * 0.12; cx.lineWidth = (big ? 12 : 8) - i * 2; cx.beginPath(); cx.moveTo(u, v); cx.lineTo(u2, v2); cx.stroke(); }
    cx.globalAlpha = 1; cx.lineCap = 'butt';
    cx.beginPath(); cx.arc(x, y, big ? 8 : 5, 0, TAU); cx.fill();
  }
}

function shop(held) {
  const mid = L.shopY + L.shopH / 2, sell = held && held.src.cell !== undefined;
  if (s.ch) {
    const t = s.ch.target;
    words(`You: ${tally(s.ch.waves * 100)}`, W / 2, mid - (t ? 11 : 0), 18);
    if (t) words(`Friend: ${tally(t)}`, W / 2, mid + 13, 14, SOFT, 'center', 600);
    return;
  }
  if (shopOut > 0.01) {
    cx.globalAlpha = shopOut;
    words(`Wave earnings ${fmt(battle ? battle.earned : 0)}`, W / 2, mid + (1 - shopOut) * 20, 18, SOFT);
    cx.globalAlpha = 1;
  }
  const w = cardW();
  s.offers.forEach((o, i) => {
    let c = cards[i];
    if (!c || c.o !== o) c = cards[i] = { o, at: real + (cards.fresh ? i * 0.07 : 0.05), up: 0 };
    const q = calm ? 1 : (real - c.at) * 3.4, k = outBack(q); if (q <= 0) return;
    const can = s.energy >= Core.cost(o.l), sel = picked && picked.offer === i, gone = held && held.src.offer === i;
    c.up += ((sel ? 1 : 0) - c.up) * 0.25;
    const x = cardX(i) + w / 2, y = mid + (1 - k) * 70 + shopOut * (L.shopH + 40 + i * 14) - c.up * 8;
    cx.save(); cx.globalAlpha = clamp(q * 2, 0, 1) * (1 - Math.max(shopOut, sellT) ); cx.translate(x, y); cx.rotate((1 - k) * 0.12 * (i % 2 ? 1 : -1)); cx.scale(0.9 + k * 0.1, 0.9 + k * 0.1);
    box(-w / 2, -L.shopH / 2, w, L.shopH, 16, '#fff');
    if (sel) { cx.lineWidth = 3; cx.strokeStyle = INK; cx.beginPath(); cx.roundRect(-w / 2 + 1.5, -L.shopH / 2 + 1.5, w - 3, L.shopH - 3, 15); cx.stroke(); }
    const base = cx.globalAlpha;
    if (!gone) { cx.globalAlpha = base * (can ? 1 : 0.35); pose(o, -w * (w < 100 ? 0.27 : 0.2), 0, w < 100 ? 13 : 14, { sx: 1 + c.up * 0.12, rot: calm ? 0 : Math.sin(real * 8) * 0.06 * c.up }); }
    cx.globalAlpha = base; words(fmt(Core.cost(o.l)), w * 0.19, 1, w < 100 ? 13.5 : 17, can ? INK : SOFT);
    cx.restore();
  });
  cards.length = s.offers.length; cards.fresh = false;
  if (sellT > 0.01) {
    const over = sell && held.y > L.shopY, g = over ? 4 : 0;
    cx.globalAlpha = sellT; box(12 - g, L.shopY - g, W - 24 + g * 2, L.shopH + g * 2, 16, over ? INK : '#C9D3E1');
    if (sell) words(`Drop here to sell for ${fmt(Core.sellValue(held.piece))}`, W / 2, mid, 17, over ? '#fff' : INK);
    cx.globalAlpha = 1;
  }
}

/* ---------- effects ---------- */
const later = (t, f) => timers.push({ t, f });
function burst(x, y, c, n, force = 1) {
  if (calm) n = Math.ceil(n / 3);
  for (let i = 0; i < n && parts.length < 240; i++) { const a = Math.random() * TAU, v = (40 + Math.random() * 170) * force; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2 + Math.random() * 4, t: 1, c, g: 0 }); }
}
function shards(x, y, n, force, colours) {
  if (calm) n = Math.ceil(n / 4);
  for (let i = 0; i < n && parts.length < 300; i++) {
    const a = Math.random() * TAU, v = (60 + Math.random() * 190) * force;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 70 * force, r: 3 + Math.random() * 4, t: 1.1 + Math.random() * 0.4, c: colours[i % colours.length], n: 3 + i % 2, a, va: (Math.random() - 0.5) * 16, g: 520 });
  }
}
// Money travels to its counter, so you always see where a reward went.
function fly(x, y, n, shard) {
  if (calm) return;
  const b = cv.getBoundingClientRect(), r = $(shard ? 'shards' : 'energy').getBoundingClientRect();
  const tx = (r.left - b.left) / L.css + 12, ty = (r.top - b.top + r.height / 2) / L.css;
  for (let i = 0; i < n && coins.length < 50; i++) coins.push({ x, y, tx, ty, mx: x + (Math.random() - 0.5) * 150, my: y + 20 + Math.random() * 50, age: -i * 0.05, life: 0.5 + Math.random() * 0.15, shard });
}
let lastBump = 0;
function bump(id) {
  if (calm || real - lastBump < 0.09) return; lastBump = real;
  $(id).animate([{ transform: 'scale(1)' }, { transform: 'scale(1.2)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' });
}
const say = (text, sub, c, life = 1.15) => { banner = { text, sub, c, age: 0, life }; };
const kicked = (i, v) => { vis[i].vq += v; };

function events() {
  for (const v of battle.ev) {
    const x = v.e && foeX(v.e), y = v.e && foeY(v.e.p);
    if (v.k === 'fire') {
      vis[v.i].vy += v.t === 'circ' ? 110 : 55; kicked(v.i, v.t === 'circ' ? 4.5 : 2.2);
      if (v.t === 'dia') {
        const a = cellAt(v.i), col = v.i % COLS; beams.push({ x: a.x, y: a.y - L.s * 0.3, t: 1, w: v.f === 'a' ? 1.5 : 1 });
        if (v.f === 'b') for (const q of [col - 1, col + 1]) if (q >= 0 && q < COLS) beams.push({ x: laneX(q), y: L.wall, t: 0.8, w: 0.5 });
      }
      if (v.t === 'tri' && v.f === 'a') { const a = cellAt(v.i); beams.push({ x: a.x, y: a.y - L.s * 0.3, top: y, t: 0.9, w: 0.5, c: FILL.tri }); kicked(v.i, 5); }
      if (real - lastShot > 0.07) { lastShot = real; if (v.t === 'tri') tone(520, 0.05, 'triangle', 0.035, 380); else if (v.t === 'circ') tone(170, 0.12, 'sine', 0.07, 90); else tone(880, 0.09, 'sine', 0.025, 1200); }
    } else if (v.k === 'blast') { const bx = laneX(v.x); rings.push({ x: bx, y: foeY(v.p), r: L.pw * (v.f === 'a' ? 2.2 : 1.1), t: 1, c: FILL.circ, w: 8 }); burst(bx, foeY(v.p), FILL.circ, 5); }
    else if (v.k === 'hit') { if (!v.burn) v.e.sq = 1; if (v.crit) labels.push({ x, y: y - 14, s: 'x3', t: 0.8, c: FILL.tri, z: 20 }); }
    else if (v.k === 'block') { v.e.guard = 1; burst(x, y - 20, '#56607A', 2); if (real - lastShot > 0.05) { lastShot = real; tone(1300, 0.05, 'square', 0.02, 900); } }
    else if (v.k === 'unshield') { shards(x, y, 26, 1.3, ['#56607A', '#fff']); rings.push({ x, y, r: 70, t: 1, c: '#56607A', w: 8 }); labels.push({ x: clamp(x, 80, W - 80), y: y < L.top + 80 ? y + 56 : y - 44, s: 'Shield broken', t: 1.2, c: INK, z: 19 }); tone(900, 0.3, 'triangle', 0.12, 200); buzz(25); }
    else if (v.k === 'shield') { v.e.guard = 1; rings.push({ x, y, r: 60, t: 1, c: '#56607A', w: 8 }); labels.push({ x: clamp(x, 70, W - 70), y: y < L.top + 80 ? y + 56 : y - 44, s: 'Shield up', t: 1.2, c: INK, z: 19 }); tone(300, 0.3, 'triangle', 0.1, 700); }
    else if (v.k === 'cleave') { shake = 8; shards(x, y, 26, 1.4, [INK, FILL.tri]); beams.push({ x, y: y + 40, top: y - 40, t: 1, c: FILL.tri }); labels.push({ x: clamp(x, 60, W - 60), y: y < L.top + 80 ? y + 56 : y - 44, s: 'Split!', t: 1.2, c: INK, z: 22 }); tone(500, 0.25, 'sawtooth', 0.08, 120); buzz(30); }
    else if (v.k === 'call') { v.e.sq = 1; rings.push({ x, y, r: L.pw * 1.3, t: 1, c: INK, w: 7 }); tone(200, 0.25, 'triangle', 0.1, 420); }
    else if (v.k === 'heal') { rings.push({ x, y, r: 46, t: 1, c: FILL.sq, w: 6 }); for (const q of v.who) labels.push({ x: foeX(q) + 14, y: foeY(q.p) - 12, s: '+', t: 0.9, c: FILL.sq, z: 24 }); tone(620, 0.12, 'sine', 0.04, 830); }
    else if (v.k === 'jam') {
      v.e.sq = 1;
      for (const i of v.cells) { const a = cellAt(i); kicked(i, 4); beams.push({ x: a.x, y: v.all ? L.by + Core.rowsOf(s) * L.p : a.y, top: y, t: 1, c: INK, w: v.all ? 2.2 : 0.8 }); if (v.all) break; }
      if (v.all) for (const i of v.cells) kicked(i, 4);
      if (v.cells.length) { tone(v.all ? 160 : 260, 0.28, 'square', 0.04, 70); if (v.all) buzz(20); }
    }
    else if (v.k === 'kill') {
      const boss = v.e.k === 'boss';
      streak = real - lastKill < 1.3 ? streak + 1 : 1; lastKill = real;
      streakPop.n = streak; streakPop.t = 1.4; streakPop.b = 1;
      corpses.push({ k: lookOf(v.e), x, y, r: boss ? 17 : 12, t: 1 });
      shards(x, y, boss ? 60 : 5, boss ? 2 : 0.8, boss ? [INK, ...Object.values(FILL)] : [INK]);
      rings.push({ x, y, r: boss ? 170 : 24, t: 1, c: INK, w: boss ? 12 : 4 });
      if (v.gain) fly(x, y, boss ? 14 : v.e.k === 'tank' ? 3 : 1);
      for (let i = 0; i < Core.rowsOf(s) * COLS; i++) if (s.board[i] && s.board[i].t === 'sq') kicked(i, 2.5);
      if (boss) { shake = 13; slow = 1; tone(120, 0.6, 'sawtooth', 0.12, 45); buzz([30, 40, 60]); }
      else { const f = 262 * 2 ** (CHIME[Math.min(streak - 1, CHIME.length - 1)] / 12); tone(f, 0.1, 'triangle', 0.06, f * 1.02); }
    } else if (v.k === 'spike') {
      const sx = laneX(v.col); for (let i = 0; i < 5; i++) shards(sx, L.wall - i * L.fh / 6, 3, 0.9, [FILL.tri]); tone(700, 0.12, 'sawtooth', 0.05, 250);
    } else if (v.k === 'leak') {
      shake = Math.max(shake, 9); wall.hit = 1; burst(x, L.wall, FILL.tri, 16, 1.2); rings.push({ x, y: L.wall, r: 60, t: 1, c: FILL.tri, w: 7 });
      labels.push({ x, y: L.wall - 20, s: v.e.k === 'boss' ? 'Breach!' : `-${v.e.leak}`, t: 1, c: '#C7311F', z: 22 }); tone(140, 0.25, 'sawtooth', 0.1, 70); buzz(40);
      for (let c = 0; c < COLS; c++) vis[c].vy += 130 / (1 + Math.abs(c - v.e.x));
    }
  }
  battle.ev.length = 0;
}

function spring(v, a, b, to, k, d, dt) { v[b] += ((to - v[a]) * k - v[b] * d) * dt; v[a] += v[b] * dt; }
function motion(dt) {
  const held = drag && drag.moved ? drag : null, n = Core.rowsOf(s) * COLS, steps = Math.max(1, Math.ceil(dt / 0.009));
  for (let i = 0; i < n; i++) {
    const v = vis[i], at = cellAt(i);
    if (v.s < 0) { v.x = at.x; v.y = at.y; v.s = 1; }
    for (let j = 0; j < steps; j++) {
      const h = dt / steps;
      spring(v, 'x', 'vx', at.x, 430, 29, h); spring(v, 'y', 'vy', at.y, 430, 29, h);
      spring(v, 's', 'vs', 1, 380, 17, h); spring(v, 'q', 'vq', 0, 420, 15, h);
    }
    v.f = Math.max(0, v.f - dt * 5);
    cellGlow[i] = ease(cellGlow[i], held && cellFrom(held.x, held.y) === i ? 1 : 0, 22, dt);
  }
  if (held) {
    const px = held.rx; held.rx = ease(held.rx, held.x, 34, dt); held.ry = ease(held.ry, held.y - held.lift, 34, dt);
    held.tilt = ease(held.tilt, calm ? 0 : clamp((held.rx - px) / Math.max(dt, 0.004) * 0.0009, -0.38, 0.38), 14, dt);
    spring(held, 'z', 'vz', 1.22, 420, 22, Math.min(dt, 0.02));
  }
  const src = held ? held.src : picked, p = src && pieceOf(src), aim = held && cellFrom(held.x, held.y) >= 0 ? cellFrom(held.x, held.y) : src && src.cell !== undefined ? src.cell : -1;
  const reach = !p ? -1 : p.t === 'circ' ? (p.f === 'a' ? 2 : 1) : p.t === 'dia' ? (p.f === 'b' ? 1 : 0) : p.t === 'tri' ? 0 : -1;
  for (let c = 0; c < COLS; c++) {
    const on = !battle && aim >= 0 && Math.abs(c - aim % COLS) <= reach;
    if (on) glow[c].c = FILL[p.t]; glow[c].a = ease(glow[c].a, on ? 0.24 : 0, 14, dt);
  }
  shopOut = ease(shopOut, battle ? 1 : 0, 11, dt); sellT = ease(sellT, held && held.src.cell !== undefined && !s.ch ? 1 : 0, 18, dt);
  // A lost wave refills the wall in the rules at once; show it empty until the result appears.
  const hp = battle && battle.over && !battle.over.win ? 0 : clamp(s.hp / Core.maxHp(s), 0, 1);
  wall.now = ease(wall.now, hp, 16, dt); wall.lag = Math.max(wall.now, ease(wall.lag, hp, 3.5, dt)); wall.hit = Math.max(0, wall.hit - dt * 4);
  if (Math.abs(s.energy - money) < 1 || calm) money = s.energy; else money = ease(money, s.energy, 9, dt);
  const text = fmt(money + 0.001); if (text !== moneyText) $('energy').textContent = moneyText = text;
}

function tick(dt) {
  real += dt;
  shake *= Math.exp(-7 * dt); slow = Math.max(0, slow - dt * 1.1);
  streakPop.t -= dt * 1.3; streakPop.b = ease(streakPop.b, 0, 12, dt);
  const due = timers.filter(q => (q.t -= dt) <= 0); timers = timers.filter(q => q.t > 0); for (const q of due) q.f();
  for (const p of parts) { p.t -= dt * 1.9; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.n) p.a += p.va * dt; else { const d = Math.exp(-3.2 * dt); p.vx *= d; p.vy *= d; } }
  for (const b of beams) b.t -= dt * 5;
  for (const r of rings) r.t -= dt * 2.8;
  for (const c of corpses) c.t -= dt * 5.5;
  for (const l of labels) { l.t -= dt * 1.1; l.y -= dt * 34 * l.t; }
  for (const g of ghosts) g.age += dt;
  for (const c of coins) { c.age += dt; if (c.age >= c.life) bump(c.shard ? 'shards' : 'energy'); }
  if (banner && (banner.age += dt) > banner.life) banner = null;
  const alive = q => q.t > 0;
  parts = parts.filter(alive); beams = beams.filter(alive); rings = rings.filter(alive); labels = labels.filter(alive); corpses = corpses.filter(alive);
  ghosts = ghosts.filter(g => g.age < g.life); coins = coins.filter(c => c.age < c.life);
  if (battle && !battle.over && $('modal').hidden) {
    const go = dt * speed * (slow > 0 && !calm ? 0.25 + 0.75 * (1 - slow) : 1), n = Math.max(1, Math.ceil(go * 60));
    for (let i = 0; i < n && !battle.over; i++) Core.step(s, battle, go / n);
    for (const e of battle.en) {
      e.age = (e.age || 0) + go; e.sq = ease(e.sq || 0, 0, 13, dt); e.guard = ease(e.guard || 0, 0, 12, dt); e.ice = ease(e.ice || 0, e.slowT > 0 ? 1 : 0, 10, dt);
      e.lag = Math.max(e.hp / e.max, ease(e.lag === undefined ? 1 : e.lag, e.hp / e.max, 5, dt));
    }
    events();
    if (battle.over) finale();
  }
  motion(dt);
}

// The result is saved at once; the celebration plays before the next screen appears.
function finale() {
  const o = battle.over, mine = battle, saved = store();
  if (o.win) {
    const ahead = s.ch && s.ch.target && s.ch.waves * 100 > s.ch.target;
    for (let i = 0; i < Core.rowsOf(s) * COLS; i++) if (s.board[i]) later((i % COLS) * 0.06 + Math.floor(i / COLS) * 0.04 + 0.1, () => { vis[i].vy -= calm ? 0 : 330; kicked(i, -3); });
    say(o.boss ? 'Boss down' : 'Wave cleared', s.ch ? `${tally(s.ch.waves * 100)} held${ahead ? ". You're ahead!" : ''}` : `+${fmt(o.earned)} energy${o.shards ? `  +${o.shards} shard${o.shards > 1 ? 's' : ''}` : ''}`, o.boss ? FILL.hex : '#0E7E57', o.boss ? 1.7 : 1.25);
    const shown = banner;
    if (!s.ch) saved.then(ok => { if (ok) shown.sub += '  ·  Saved'; else toast("Couldn't save. This browser is blocking storage."); });
    (o.boss ? [392, 494, 587, 784, 988] : [392, 494, 587]).forEach((f, i) => tone(f, 0.28, 'triangle', 0.12, f, i * 0.09));
    if (o.shards) later(0.35, () => fly(W / 2, L.top + L.fh * 0.42, Math.min(o.shards, 12), true));
    if (o.boss) for (let i = 0; i < 4; i++) later(0.15 + i * 0.2, () => shards(60 + i * 93, L.top + 80 + (i % 2) * 60, 22, 1.4, Object.values(FILL)));
  } else {
    shake = 16; say('The wall fell', '', '#B3261E', 1.1); tone(220, 0.6, 'sawtooth', 0.1, 60); buzz([50, 50, 90]);
    for (let c = 0; c < COLS; c++) shards(laneX(c), L.wall, 8, 1, [INK, '#B9C5D6']);
    for (let i = 0; i < Core.rowsOf(s) * COLS; i++) { vis[i].vy += 160 + Math.random() * 160; vis[i].vx += (Math.random() - 0.5) * 260; }
  }
  later(o.win ? (o.boss ? 1.6 : 0.75) : 1.1, () => { if (battle === mine) endBattle(); });
}

/* ---------- actions ---------- */
const pieceOf = src => src.offer !== undefined ? s.offers[src.offer] : s.board[src.cell];
function tryDrop(src, cell, from) {
  const was = { ...pieceOf(src) }, there = s.board[cell] && { ...s.board[cell] }, best = Math.max(0, ...s.board.map(p => p ? p.l : 0));
  if (!from) from = src.cell !== undefined ? { x: vis[src.cell].x, y: vis[src.cell].y } : { x: cardX(src.offer) + cardW() / 2, y: L.shopY + L.shopH / 2 };
  const r = Core.drop(s, src, cell), v = vis[cell];
  picked = null;
  if (r === 'poor') { toast('Not enough energy yet'); tone(180, 0.12, 'triangle', 0.08, 140); }
  else if (r === 'full') { toast('That spot is taken. Only a matching shape and level can merge there.'); kicked(cell, 5); tone(180, 0.12, 'triangle', 0.08, 140); }
  if (src.cell !== undefined && r !== 'merge' && r !== 'place' && r !== 'swap') Object.assign(vis[src.cell], from);
  if (r === 'merge') {
    const { x, y } = cellAt(cell), l = s.board[cell].l, far = Math.hypot(from.x - x, from.y - y);
    const life = calm ? 0 : Math.min(0.22, 0.07 + far / 1800);
    v.old = there; ghosts.push({ p: was, x: from.x, y: from.y, tx: x, ty: y, age: 0, life: life || 0.001 });
    if (src.cell !== undefined) vis[src.cell] = rest();
    later(life, () => {
      chain = real - lastMerge < 3 ? chain + 1 : 0; lastMerge = real;
      const up = Math.min(l + chain * 2, 20), f = 300 * 2 ** (up / 12);
      v.old = null; v.f = 1; v.s = 0.72; v.vs = calm ? 0 : 13; v.vq = 0;
      burst(x, y, FILL[was.t], 16, 1.3); shards(x, y, 6, 0.9, [FILL[was.t]]);
      rings.push({ x, y, r: L.s * 1.15, t: 1, c: FILL[was.t], w: 9 });
      for (const j of Core.neighbours(cell)) { const a = cellAt(j), d = calm ? 0 : 150; vis[j].vx += Math.sign(a.x - x) * d; vis[j].vy += Math.sign(a.y - y) * d; }
      if (l > best && l > 2) {
        labels.push({ x: clamp(x, 95, W - 95), y: y - L.s * 0.75, s: `New best: level ${l}`, t: 1.5, c: INK, z: 20 });
        shards(x, y, 24, 1.3, Object.values(FILL)); shake = 4; tone(f * 2, 0.4, 'triangle', 0.08, f * 2, 0.16);
      } else if (chain > 1) labels.push({ x, y: y - L.s * 0.7, s: `Chain x${chain}`, t: 1.1, c: FILL[was.t], z: 19 });
      if (Core.refundOf(s, cell, was.l)) fly(x, y, 4);
      if (l === Core.EVOLVE) later(0.6, () => { if (!battle && !drag && $('modal').hidden && Core.canEvolve(s.board[cell])) askForm(cell); });
      tone(f, 0.16, 'triangle', 0.14); tone(f * 1.5, 0.26, 'triangle', 0.1, undefined, 0.06); buzz([10, 20, 14]);
    });
    store();
  } else if (r) {
    if (r === 'place' || r === 'swap') {
      const old = { x: v.x, y: v.y };
      vis[cell] = { ...rest(), ...from, s: 1.15 };
      if (src.cell !== undefined) vis[src.cell] = r === 'swap' ? { ...rest(), ...old, s: 1 } : rest();
      later(0.09, () => { vis[cell].vq += calm ? 0 : 5; }); tone(240, 0.07, 'triangle', 0.1, 300); buzz(8); store();
    }
  }
  refresh();
}
function describe(p, cell) {
  const T = Core.TYPES[p.t], F = p.f && Core.FORMS[p.t][p.f];
  let n = '';
  if (T.dmg) n = cell !== undefined ? `${fmt(Core.damage(s, cell))} damage, ${+Core.rateOf(s, p).toFixed(1)} hits a second.` : '';
  if (p.t === 'dia') n += ` Slows by ${Math.round(Core.slowOf(p) * 100)}%.`;
  if (p.t === 'sq') n = `Energy earned +${Math.round(Core.earnOf(p) * 100)}%.`;
  if (p.t === 'hex') n = `Shapes beside it deal +${Math.round(Core.ampOf(p) * 100)}% damage.`;
  return `<b>${(F || T).name}, level ${p.l}.</b> ${(F || T).text} ${n}`;
}
function tip() {
  if (battle) return '';
  if (s.ch && !s.ch.waves) return 'Move the shapes however you like, then press Fight. The wall is not repaired between waves.';
  if (s.w % Core.WAVES === Core.WAVES - 1) { const B = Core.BOSSES[Core.bossOf(s.w)]; return `<b>${B.name}.</b> ${B.text}`; }
  if (s.ch) return '';
  if (s.w > 2) {
    const k = Core.introduces(s.w)[0];
    return k ? `<b>New enemy: ${Core.ENEMIES[k].name}.</b> ${Core.ENEMIES[k].text}` : '';
  }
  const on = s.board.filter(Boolean);
  if (!on.length) return 'Drag a shape from below onto the board. Shapes in a column defend that column.';
  if (!s.merges && s.energy >= 10) return 'Drop a shape onto a matching one to merge them into a stronger shape.';
  if (!s.top) return 'Enemies shown above will come down those columns. Line up your shapes, then press Fight.';
  if (s.top === 1 && s.shards) return 'You earned a shard. Tap the arrow button below to spend shards on boosts that last forever.';
  return '';
}
function refresh() {
  if (!battle && !s.offers.length) Core.fillOffers(s);
  $('shards').textContent = fmt(s.shards);
  $('sector').textContent = Core.sectorOf(s.w);
  const at = s.w % Core.WAVES;
  $('pips').innerHTML = Array.from({ length: Core.WAVES }, (_, i) => `<i class="${i < at ? 'done' : i === at ? 'now' : ''}"></i>`).join('');
  $('pips').setAttribute('aria-label', `Wave ${at + 1} of ${Core.WAVES}`);
  $('fightBtn').textContent = battle ? (speed === 1 ? 'Speed up' : 'Normal speed') : Core.perksOwed(s) ? 'Choose perk' : at === Core.WAVES - 1 ? 'Fight boss' : 'Fight';
  $('rerollBtn').disabled = !!battle || s.energy < Core.rerollCost(s);
  const price = Core.rerollCost(s);
  $('rerollCost').textContent = price ? fmt(price) : 'Free';
  $('rerollBtn').setAttribute('aria-label', `Reroll shapes, ${price ? `${fmt(price)} energy` : 'free'}`);
  if (!battle) $('updateBtn').hidden = !newer; // never appears in the middle of a fight
  $('upBtn').disabled = $('leaveBtn').disabled = !!battle;
  $('upDot').hidden = !!battle || !Object.entries(Core.UPGRADES).some(([k, u]) => s.up[k] < u.max && s.shards >= u.cost(s.up[k]));
  const p = picked && pieceOf(picked), t = p ? describe(p, picked.cell) : tip();
  if (t) $('info').innerHTML = t;
  $('info').classList.toggle('on', !!t);
}
function fight() {
  if (!ready) return;
  wake();
  if (battle) { speed = speed === 1 ? 2.5 : 1; return refresh(); }
  if (Core.perksOwed(s)) return choosePerk();
  if (!s.board.some(p => p && Core.TYPES[p.t].dmg)) return toast('Put at least one attacking shape on the board first');
  store(); picked = drag = null; battle = Core.startBattle(s, s.ch ? Core.mulberry(s.w * 31 + 7) : Math.random); streak = 0;
  say(s.w % Core.WAVES === Core.WAVES - 1 ? Core.BOSSES[Core.bossOf(s.w)].name : `Wave ${s.w % Core.WAVES + 1}`, '', INK, 0.85);
  tone(260, 0.15, 'triangle', 0.12, 390); refresh();
}
function endBattle() {
  const o = battle.over; battle = null;
  if (s.ch) { refresh(); if (!o.win) duelOver(); else if (waiting !== null) openLink(); return; }
  Core.reroll(s, Math.random, true); cards.fresh = true;
  if (o.unlock) s.offers[0].t = o.unlock;
  store(); refresh();
  if (o.win) {
    if (o.boss) bossDown(o); else if (waiting !== null) openLink();
  } else {
    const back = o.from - s.w;
    show(`<h2>The wall fell</h2><p>You kept every shape and earned ${fmt(o.earned)} energy. ${back ? `You fall back ${back} wave${back > 1 ? 's' : ''}.` : 'Try this wave again.'}</p>
      <p>Each wave always sends the same enemies down the same columns, so move your shapes to meet them.</p>
      <div class="stack"><button class="primary" data-do="close">Back to the board</button></div>`);
  }
}
function bossDown(o) {
  const T = o.unlock && Core.TYPES[o.unlock];
  show(`<h2>Sector ${Core.sectorOf(o.from)} cleared</h2><p>+${fmt(o.earned)} energy${o.shards ? ` and +${o.shards} shards` : ''}. Your wall is fully repaired.</p>
    ${T ? `<div class="guide"><canvas data-shape="${o.unlock}"></canvas><div><b>New shape: ${T.name}.</b> ${T.text}</div></div>` : ''}
    <div class="stack">${Core.perksOwed(s) ? '<button class="primary" data-do="choosePerk">Choose a perk</button>' : '<button class="primary" data-do="close">Continue</button><button data-do="upgrades">Spend shards</button>'}</div>`);
}

/* ---------- perks ---------- */
// Small pictures of what each perk does, drawn on a 100 x 100 area.
const ICONS = {
  twin(c) { for (const [x, k] of [[26, 'basic'], [74, 'basic']]) { line(c, 50, 62, x, 26, FILL.tri, 5); enemy(c, k, x, 22, 13); } piece(c, { t: 'tri', l: 1 }, 50, 76, 17, false); },
  wide(c) { ring(c, 50, 50, 42, FILL.circ, 4); ring(c, 50, 50, 29, FILL.circ, 6); piece(c, { t: 'circ', l: 1 }, 50, 50, 15, false); },
  golden(c) { line(c, 30, 50, 72, 50, FILL.sq, 8); piece(c, { t: 'sq', l: 1 }, 28, 50, 18, false); piece(c, { t: 'tri', l: 1 }, 74, 50, 17, false); },
  refund(c) { piece(c, { t: 'tri', l: 1 }, 50, 68, 20, false); for (const [x, y] of [[24, 30], [50, 18], [76, 30]]) { dot(c, x, y, 9, FILL.circ); } },
  finisher(c) { enemy(c, 'basic', 50, 58, 28); bar(c, 18, 12, 64, '#B9C5D6'); bar(c, 18, 12, 13, FILL.tri); line(c, 24, 84, 76, 32, '#fff', 7); },
  lone(c) { c.setLineDash([7, 7]); ring(c, 50, 50, 42, SOFT, 4); c.setLineDash([]); piece(c, { t: 'dia', l: 1 }, 50, 50, 22, false); },
  flanks(c) { [14, 32, 50, 68, 86].forEach((x, i) => { c.fillStyle = i % 4 ? '#C9D3E1' : FILL.tri; c.beginPath(); c.roundRect(x - 7, i % 4 ? 34 : 14, 14, i % 4 ? 52 : 72, 5); c.fill(); }); },
  spikes(c) { for (const x of [18, 39, 61, 82]) { c.fillStyle = FILL.tri; poly(c, x, 52, 15, 3, -Math.PI / 2); c.fill(); } c.fillStyle = INK; c.beginPath(); c.roundRect(6, 62, 88, 16, 8); c.fill(); },
  mender(c) { c.fillStyle = INK; c.beginPath(); c.roundRect(6, 66, 88, 16, 8); c.fill(); line(c, 50, 14, 50, 50, FILL.sq, 12); line(c, 32, 32, 68, 32, FILL.sq, 12); },
  hunter(c) { enemy(c, 'boss', 50, 50, 17); ring(c, 50, 50, 37, FILL.tri, 5); for (const [a, b, d, e] of [[50, 4, 50, 22], [50, 78, 50, 96], [4, 50, 22, 50], [78, 50, 96, 50]]) line(c, a, b, d, e, FILL.tri, 5); },
  freeroll(c) { for (const [x, a, t] of [[30, -0.2, 'circ'], [70, 0.2, 'tri'], [50, 0, 'dia']]) { c.save(); c.translate(x, 52); c.rotate(a); c.fillStyle = '#fff'; c.strokeStyle = INK; c.lineWidth = 3.5; c.beginPath(); c.roundRect(-18, -27, 36, 54, 8); c.fill(); c.stroke(); piece(c, { t, l: 1 }, 0, 0, 10, false); c.restore(); } },
  chill(c) { dot(c, 50, 50, 42, 'rgba(47,123,239,.28)'); enemy(c, 'basic', 50, 50, 24); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; line(c, 50 - Math.cos(a) * 13, 50 - Math.sin(a) * 13, 50 + Math.cos(a) * 13, 50 + Math.sin(a) * 13, '#fff', 4); } },
  spectrum(c) { Object.keys(FILL).forEach((t, i) => { const a = -Math.PI / 2 + i * TAU / 5; piece(c, { t, l: 1 }, 50 + Math.cos(a) * 31, 52 + Math.sin(a) * 31, 13, false); }); },
};
const coin = (c, x, y, r) => { dot(c, x, y, r, FILL.circ); c.fillStyle = INK; c.beginPath(); [[0.12, -0.68], [-0.46, 0.11], [-0.08, 0.11], [-0.16, 0.68], [0.45, -0.14], [0.06, -0.14]].forEach(([a, b]) => c.lineTo(x + a * r, y + b * r)); c.closePath(); c.fill(); };
const arrowUp = (c, x, y, h, col) => { line(c, x, y + h, x, y, col, 9); line(c, x - 13, y + 13, x, y, col, 9); line(c, x + 13, y + 13, x, y, col, 9); };
const plate = (c, x, y, w, h, fill, r = 5) => { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
// One picture for each upgrade.
Object.assign(ICONS, {
  power(c) { piece(c, { t: 'tri', l: 1 }, 34, 54, 25, false); arrowUp(c, 78, 22, 56, FILL.tri); },
  bounty(c) { coin(c, 36, 52, 29); arrowUp(c, 82, 22, 56, FILL.sq); },
  core(c) { for (const [x, y, w] of [[8, 24, 38], [51, 24, 41], [8, 43, 20], [33, 43, 36], [74, 43, 18], [8, 62, 38], [51, 62, 41]]) plate(c, x, y, w, 15, INK, 3); },
  rows(c) { for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) plate(c, 14 + q * 25, 10 + r * 21 + (r === 2 ? 5 : 0), 21, 17, r === 2 ? FILL.sq : '#B4C0D2'); line(c, 50, 80, 50, 96, FILL.sq, 6); line(c, 42, 88, 58, 88, FILL.sq, 6); },
  cards(c) { [['tri', 6], ['circ', 36]].forEach(([t, x]) => { plate(c, x, 26, 27, 48, '#fff', 7); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); piece(c, { t, l: 1 }, x + 13.5, 50, 8, false); }); plate(c, 67, 26, 27, 48, FILL.sq, 7); line(c, 80.5, 41, 80.5, 59, '#fff', 5); line(c, 71.5, 50, 89.5, 50, '#fff', 5); },
  crit(c) { c.fillStyle = FILL.circ; c.beginPath(); for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10, r = i % 2 ? 33 : 47; c.lineTo(50 + Math.cos(a) * r, 50 + Math.sin(a) * r); } c.closePath(); c.fill(); c.fillStyle = INK; c.font = `800 34px ${font()}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('x3', 50, 52); },
  night(c) { c.fillStyle = FILL.hex; c.beginPath(); c.arc(42, 46, 34, 0.35, 4.6); c.arc(56, 34, 27, 4.1, 0.95, true); c.closePath(); c.fill(); coin(c, 70, 66, 22); },
});
const GEM = '<svg class="gem" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5 20 12l-8 10.5L4 12z"/><path d="M12 1.5 15 12l-3 10.5L9 12z"/></svg>';
function line(c, x, y, u, v, col, w) { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); c.lineCap = 'butt'; }
function ring(c, x, y, r, col, w) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); }
function dot(c, x, y, r, col) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
function bar(c, x, y, w, col) { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, 10, 5); c.fill(); }

function choosePerk() {
  const owed = Core.perksOwed(s);
  if (!owed) return close();
  show(`<h2>Choose a perk</h2><p>${owed > 1 ? `You have ${owed} to choose, one for each boss you beat. ` : ''}It lasts forever, and you can't swap it later.</p>
    <div class="perks">${Core.perkChoices(s).map((k, i) => `<button class="perk" data-perk="${k}" style="animation-delay:${0.12 + i * 0.09}s"><canvas data-icon="${k}"></canvas><span><b>${Core.PERKS[k].name}</b>${Core.PERKS[k].text}</span></button>`).join('')}</div>`);
}
function takePerk(btn) {
  const k = btn.dataset.perk;
  if (!Core.takePerk(s, k)) return;
  store(); refresh();
  for (const b of $('card').querySelectorAll('.perk')) { b.disabled = true; b.classList.add(b === btn ? 'chosen' : 'passed'); }
  [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.26, 'triangle', 0.12, f, i * 0.07)); buzz([15, 30, 25]);
  later(calm ? 0.3 : 0.75, () => {
    if ($('modal').hidden || !btn.isConnected) return;
    if (Core.perksOwed(s)) return choosePerk();
    close();
    say(Core.PERKS[k].name, 'Perk active', FILL.hex, 1.5);
    for (let i = 0; i < 3; i++) later(i * 0.12, () => shards(90 + i * 110, L.top + L.fh * 0.4, 18, 1.3, Object.values(FILL)));
    if (!calm) for (let i = 0; i < Core.rowsOf(s) * COLS; i++) if (s.board[i]) later((i % COLS) * 0.05, () => { vis[i].vy -= 260; vis[i].f = 0.6; });
  });
}
function perkList() {
  const all = Object.keys(Core.PERKS).length;
  show(`<h2>Your perks</h2><p>${s.perks.length ? s.perks.length === all ? `All ${all} collected.` : `${s.perks.length} of ${all}. Beat a new boss to choose another.` : 'None yet. Beat a boss to choose your first.'}</p>
    ${s.perks.map(k => `<div class="guide"><canvas data-icon="${k}"></canvas><div><b>${Core.PERKS[k].name}.</b> ${Core.PERKS[k].text}</div></div>`).join('')}
    <div class="stack"><button data-do="close">Done</button></div>`);
}

/* ---------- evolution ---------- */
let growing = -1;
function askForm(cell) {
  const p = s.board[cell]; growing = cell;
  show(`<h2>Evolve your ${Core.TYPES[p.t].name.toLowerCase()}</h2><p>It reached level ${p.l}. Choose its form. You can't change it later, and it keeps the form as it levels up.</p>
    <div class="perks">${['a', 'b'].map((f, i) => `<button class="perk" data-form="${f}" style="animation-delay:${0.12 + i * 0.09}s"><canvas data-evo="${p.t}${f}"></canvas><span><b>${Core.FORMS[p.t][f].name}</b>${Core.FORMS[p.t][f].text}</span></button>`).join('')}</div>
    <div class="stack"><button data-do="close">Decide later</button></div>`);
}
function takeForm(btn) {
  const cell = growing, p = s.board[cell];
  if (!Core.evolve(s, cell, btn.dataset.form)) return;
  store(); for (const b of $('card').querySelectorAll('button')) { b.disabled = true; if (b.dataset.form) b.classList.add(b === btn ? 'chosen' : 'passed'); }
  [392, 587, 784, 1175].forEach((f, i) => tone(f, 0.24, 'triangle', 0.12, f, i * 0.06)); buzz([15, 30, 25]);
  later(calm ? 0.3 : 0.6, () => {
    if (!$('modal').hidden && btn.isConnected) close();
    const { x, y } = cellAt(cell), v = vis[cell];
    v.f = 1; v.s = 0.5; v.vs = calm ? 0 : 16; shake = calm ? 0 : 6;
    shards(x, y, 34, 1.4, [FILL[p.t], INK, '#fff']); rings.push({ x, y, r: 110, t: 1, c: FILL[p.t], w: 11 }); say(Core.FORMS[p.t][p.f].name, `${Core.TYPES[p.t].name} evolved`, INK, 1.4);
  });
}

/* ---------- friend challenges ---------- */
let duel = null, waiting = null; // duel: { code, target, best }; waiting: a link that arrived mid-fight
const tally = n => { const w = Math.floor(n / 100), q = n % 100; return `${w} wave${w === 1 ? '' : 's'}${q ? ` and ${q}% of the next` : ''}`; };
const place = w => `sector ${Core.sectorOf(w)}, wave ${w % Core.WAVES + 1}`;
const miniBoard = code => `<canvas class="mini" data-board="${code}"></canvas>`; // codes contain only a-z, 0-9 and dashes
function newScene() {
  battle = picked = drag = banner = null; timers = []; ghosts = []; coins = []; cards.length = 0; speed = 1; streak = 0;
  vis.forEach((_, i) => { vis[i] = rest(); }); money = s.energy; seen = { w: -1 };
  document.body.classList.toggle('ch', !!s.ch); layout();
}
function challengeIntro() {
  if (!s.board.some(p => p && Core.TYPES[p.t].dmg)) return toast('Put at least one attacking shape on the board first');
  const code = Core.packChallenge(s, s.w, 0);
  show(`<h2>Challenge a friend</h2><p>Set a score first: hold as many waves as you can with this board, starting from ${place(s.w)}. The wall isn't repaired and you can't buy shapes.</p>${miniBoard(code)}
    <p>Then send the link. Your friend gets the same board and the same waves. Your own game isn't affected.</p>
    <div class="stack"><button class="primary" data-duel="${code}">Start</button><button data-do="close">Not now</button></div>`);
}
function enterDuel(code) {
  const st = Core.readChallenge(code); if (!st) return toast('That challenge link is broken or from another version');
  if (!duel || duel.code !== code) duel = { code, target: st.ch.target, best: -1 };
  if (!base) { store(); base = s; }
  st.sound = base.sound; s = st; newScene(); close();
}
function leaveDuel() {
  if (!base) return close();
  base.sound = s.sound; s = base; base = duel = null; newScene(); close(); store(); welcome();
}
function duelOver() {
  const got = Core.score(s.ch), t = duel.target, first = duel.best < 0;
  duel.best = Math.max(duel.best, got);
  const title = !t ? `You held ${tally(got)}` : got > t ? 'You beat your friend!' : got === t ? 'A perfect tie' : 'Your friend is still ahead';
  if (t && got > t) for (let i = 0; i < 4; i++) later(i * 0.15, () => shards(60 + i * 93, L.top + 90, 20, 1.4, Object.values(FILL)));
  show(`<h2>${title}</h2>${t ? `<p>You held <b>${tally(got)}</b>. Your friend held <b>${tally(t)}</b>.</p>` : '<p>Send the link and see if a friend can do better with the same board.</p>'}
    ${!first && duel.best > got ? `<p>Your best is ${tally(duel.best)}.</p>` : ''}
    <div class="stack"><button class="primary" data-do="sendDuel">${t ? 'Send my score' : 'Send challenge'}</button><button data-duel="${duel.code}">Try again</button><button data-do="leaveDuel">Back to my game</button></div>`);
}
async function sendDuel() {
  const st = Core.readChallenge(duel.code), url = location.origin + location.pathname + '#c=' + Core.packChallenge(st, st.w, Math.max(0, duel.best));
  const text = `I held ${tally(Math.max(0, duel.best))} with this board in Facet. Can you do better?`;
  try {
    if (navigator.share) await navigator.share({ title: 'Facet challenge', text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); toast('Challenge link copied'); }
  } catch (e) { if (e.name !== 'AbortError') show(`<h2>Copy this link</h2><p class="link">${url}</p><div class="stack"><button class="primary" data-do="duelBack">Done</button></div>`); }
}
// Returns true if a challenge link was opened.
function openLink() {
  const m = /^#c=([0-9a-z-]{1,400})$/.exec(location.hash) || (location.hash.startsWith('#c=') ? [0, ''] : null);
  if (m) { waiting = m[1]; history.replaceState(null, '', location.pathname + location.search); }
  if (waiting === null) return false;
  if (battle) { toast('Challenge received. Finish this wave to see it.'); return true; }
  const code = waiting, st = Core.readChallenge(code); waiting = null;
  if (!st) { toast('That challenge link is broken or from another version'); return false; }
  show(`<h2>A friend challenged you</h2><p>They held <b>${tally(st.ch.target)}</b> with this board, starting from ${place(st.w)}. Rearrange it and do better.</p>${miniBoard(code)}
    <p>The wall isn't repaired between waves. Your own game isn't affected.</p>
    <div class="stack"><button class="primary" data-duel="${code}">Accept</button><button data-do="close">Not now</button></div>`);
  return true;
}
addEventListener('hashchange', () => { if (ready) openLink(); });

/* ---------- dialogs ---------- */
let toastT;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2600); }
function show(html) {
  const y = $('modal').hidden ? 0 : $('card').scrollTop;
  $('card').innerHTML = html; $('modal').hidden = false; $('card').scrollTop = y;
  for (const c of $('card').querySelectorAll('canvas[data-shape]')) { c.width = c.height = 144; piece(c.getContext('2d'), { t: c.dataset.shape, l: 1 }, 72, 72, 46, false); }
  for (const c of $('card').querySelectorAll('canvas[data-foe]')) { c.width = c.height = 144; enemy(c.getContext('2d'), c.dataset.foe, 72, 72, c.dataset.foe in Core.BOSSES ? 42 : 38); }
  for (const c of $('card').querySelectorAll('canvas[data-icon]')) { c.width = c.height = 200; const g = c.getContext('2d'); g.scale(2, 2); ICONS[c.dataset.icon](g); }
  for (const c of $('card').querySelectorAll('canvas[data-evo]')) { c.width = c.height = 200; piece(c.getContext('2d'), { t: c.dataset.evo.slice(0, -1), f: c.dataset.evo.slice(-1), l: Core.EVOLVE }, 92, 112, 58); }
  for (const c of $('card').querySelectorAll('canvas[data-board]')) {
    const st = Core.readChallenge(c.dataset.board), rows = Core.rowsOf(st), g = c.getContext('2d'); c.width = COLS * 96; c.height = rows * 96;
    for (let i = 0; i < rows * COLS; i++) { const x = (i % COLS) * 96 + 48, y = Math.floor(i / COLS) * 96 + 48; g.fillStyle = '#F4F7FB'; g.beginPath(); g.roundRect(x - 44, y - 44, 88, 88, 16); g.fill(); if (st.board[i]) piece(g, st.board[i], x, y + 2, 27); }
  }
  $('card').focus({ preventScroll: true });
}
function close() { $('modal').hidden = true; refresh(); if (waiting !== null && !battle) openLink(); }
function upgrades() {
  show(`<h2>Upgrades</h2><p class="purse">${GEM}<b>${fmt(s.shards)}</b> shards to spend. These last forever.</p><div class="ups">${Object.entries(Core.UPGRADES).map(([k, u]) => {
    const l = s.up[k], max = l >= u.max, c = max ? 0 : u.cost(l);
    return `<div class="up"><canvas data-icon="${k}"></canvas><div><b>${u.name}</b><span>${u.value(l)}${max ? '' : ` <i>→</i> <em>${u.value(l + 1)}</em>`}</span></div><button data-up="${k}" aria-label="${max ? `${u.name}, fully upgraded` : `Buy ${u.name}: ${u.text(l + 1)}, for ${fmt(c)} shards`}" ${max || s.shards < c ? 'disabled' : ''}>${max ? 'Max' : `${GEM}${fmt(c)}`}</button></div>`;
  }).join('')}</div><div class="stack"><button data-do="close">Done</button></div>`);
}
function menu() {
  if (s.ch) return show(`<h2>Challenge</h2><p>${s.ch.target ? `Your friend held ${tally(s.ch.target)}. ` : ''}You have held ${tally(s.ch.waves * 100)} so far.</p>
    <div class="stack"><button class="primary" data-do="close">Resume</button><button data-duel="${duel.code}">Start again</button><button data-do="sound">Sound: ${s.sound ? 'on' : 'off'}</button><button data-do="leaveDuel">Back to my game</button></div>`);
  show(`<h2>Facet</h2><p>Furthest: sector ${Core.sectorOf(s.top)}, wave ${s.top % Core.WAVES + 1}. Progress saves by itself on this device. Version ${VERSION}.</p>
    <div class="stack"><button class="primary" data-do="close">${battle ? 'Resume' : 'Play'}</button><button data-do="challengeIntro">Challenge a friend</button><button data-do="perkList">Your perks</button><button data-do="guide">Shapes and enemies</button>
    <button data-do="sound">Sound: ${s.sound ? 'on' : 'off'}</button>${canInstall() ? '<button data-do="install">Install app</button>' : ''}
    ${newer ? '<button data-do="update">Update to the new version</button>' : '<button data-do="check">Check for updates</button>'}
    <button data-do="wipe">Start over</button></div>`);
}
function guide() {
  const open = Core.unlocked(s), entry = ([k, E]) => `<div class="guide"><canvas data-foe="${k}"></canvas><div><b>${E.name}.</b> ${E.text}</div></div>`;
  show(`<h2>Your shapes</h2>${Object.entries(Core.TYPES).map(([k, T]) => `<div class="guide"><canvas data-shape="${k}"></canvas><div><b>${T.name}.</b> ${open.includes(k) ? T.text : `Unlocks in sector ${T.sector}.`}</div></div>`).join('')}
    <h2 style="margin-top:24px">Enemies</h2>${Object.entries(Core.ENEMIES).filter(([k]) => k !== 'boss').map(entry).join('')}
    <h2 style="margin-top:24px">Bosses</h2><p>One at the end of each sector, taking turns. They switch columns as they come, and one breach ends the wave.</p>${Object.entries(Core.BOSSES).map(entry).join('')}
    <div class="stack"><button data-do="close">Done</button></div>`);
}
const DO = {
  close, upgrades, guide, choosePerk, perkList, update, challengeIntro, leaveDuel, sendDuel, duelBack: () => duelOver(),
  async check() { const r = await checkUpdate(); if (r === null) toast("Couldn't check. Are you online?"); else if (r) menu(); else toast('You have the latest version'); },
  sound() { s.sound = !s.sound; wake(); store(); menu(); },
  wipe() { show('<h2>Start over?</h2><p>This erases your board, shards, upgrades and perks for good.</p><div class="stack"><button class="primary" data-do="close">Keep my progress</button><button data-do="wipeYes">Erase everything</button></div>'); },
  wipeYes() { const on = s.sound; battle = picked = drag = banner = null; timers = []; ghosts = []; vis.forEach((_, i) => { vis[i] = rest(); }); cards.length = 0; const rev = s.rev; s = Core.newGame(); s.sound = on; s.rev = rev; store(); layout(); close(); },
  async install() {
    if (!installEvt) return toast('Tap Share, then Add to Home Screen');
    installEvt.prompt(); await installEvt.userChoice; installEvt = null; menu();
  },
};
$('modal').addEventListener('click', e => {
  if (e.target === $('modal')) return s.ch && !battle && s.hp <= 0 ? undefined : close(); // a finished challenge needs a choice
  const b = e.target.closest('button'); if (!b) return;
  wake();
  if (b.dataset.perk) takePerk(b);
  else if (b.dataset.form) takeForm(b);
  else if (b.dataset.duel) enterDuel(b.dataset.duel);
  else if (b.dataset.up && Core.buyUpgrade(s, b.dataset.up)) { tone(523, 0.3, 'triangle', 0.14, 1046); buzz(15); store(); layout(); refresh(); upgrades(); }
  else if (b.dataset.do) DO[b.dataset.do]();
});
addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('modal').hidden) menu(); else if (!(s.ch && !battle && s.hp <= 0)) close(); } });

/* ---------- pointer: drag, or tap a shape and then tap where it goes ---------- */
const at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / L.css, y: (e.clientY - r.top) / L.css }; };
cv.addEventListener('pointerdown', e => {
  if (drag || !ready) return;
  wake();
  const { x, y } = at(e), cell = cellFrom(x, y), off = offerFrom(x, y);
  if (battle) { if (cell >= 0) toast('You can rearrange between waves'); return; }
  const src = cell >= 0 && s.board[cell] ? { cell } : off >= 0 ? { offer: off } : null;
  if (picked && cell >= 0 && picked.cell !== cell) return tryDrop(picked, cell);
  if (!src) { picked = null; return refresh(); }
  drag = { id: e.pointerId, src, piece: pieceOf(src), x, y, x0: x, y0: y, rx: x, ry: y, tilt: 0, z: 1, vz: 0, moved: false, lift: e.pointerType === 'mouse' ? 0 : 26 };
  try { cv.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
});
cv.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  Object.assign(drag, at(e));
  if (!drag.moved && Math.hypot(drag.x - drag.x0, drag.y - drag.y0) > 7) { drag.moved = true; picked = null; refresh(); }
});
cv.addEventListener('pointerup', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if (!d.moved) {
    if (d.src.cell !== undefined && Core.canEvolve(s.board[d.src.cell])) { picked = null; refresh(); return askForm(d.src.cell); }
    const again = picked && picked.cell === d.src.cell && picked.offer === d.src.offer;
    picked = again ? null : d.src;
    return refresh();
  }
  const cell = cellFrom(d.x, d.y);
  const from = { x: d.rx, y: d.ry };
  if (cell >= 0 && cell !== d.src.cell) tryDrop(d.src, cell, from);
  else if (!s.ch && d.src.cell !== undefined && d.y > L.shopY) { const v = Core.sell(s, d.src.cell); vis[d.src.cell] = rest(); burst(d.rx, d.ry, FILL[d.piece.t], 14); fly(d.rx, d.ry, 6); toast(`Sold for ${fmt(v)} energy`); tone(400, 0.12, 'triangle', 0.1, 250); store(); refresh(); }
  else { if (d.src.cell !== undefined) Object.assign(vis[d.src.cell], from); refresh(); }
});
cv.addEventListener('pointercancel', () => { if (drag && drag.src.cell !== undefined && drag.moved) Object.assign(vis[drag.src.cell], { x: drag.rx, y: drag.ry }); drag = null; refresh(); });

$('fightBtn').onclick = fight;
$('upBtn').onclick = () => { picked = null; upgrades(); };
$('menuBtn').onclick = menu;
$('leaveBtn').onclick = leaveDuel;
$('rerollBtn').onclick = () => { wake(); picked = null; if (Core.reroll(s)) { cards.fresh = true; tone(300, 0.1, 'triangle', 0.1, 450); store(); refresh(); } };

/* ---------- updates ---------- */
let newer = false, checked = 0;
// true: a newer version is out, false: up to date, null: could not check
async function checkUpdate() {
  checked = Date.now();
  try {
    const r = await fetch('version.json', { cache: 'no-store' });
    if (!r.ok) return null;
    newer = (await r.json()).version !== VERSION;
  } catch { return null; }
  refresh();
  return newer;
}
async function update() {
  if (battle) return toast('Finish this wave first, then update');
  const b = $('updateBtn'), label = b.innerHTML;
  b.disabled = true; b.textContent = 'Updating…'; await store();
  try {
    // Fetch everything fresh before restarting, so a dropped connection can't leave half an update.
    const latest = (await (await fetch('version.json', { cache: 'no-store' })).json()).version;
    const all = await Promise.all(['./', 'style.css', 'core.js', 'ui.js', 'manifest.webmanifest'].map(f => fetch(f, { cache: 'reload', signal: AbortSignal.timeout(20000) })));
    // The offline copy can answer these too, so make sure this really is the new version.
    if (all.some(r => !r.ok) || !(await all[3].text()).includes(`VERSION = '${latest}'`)) throw Error('incomplete');
    location.reload();
  } catch { b.disabled = false; b.innerHTML = label; toast("Couldn't update. Check your connection and try again."); }
}
$('updateBtn').onclick = update;

/* ---------- away earnings, install, offline ---------- */
function welcome() {
  if (battle || !ready || s.ch) return;
  const got = Core.collectAway(s); store(); refresh();
  if (got && $('modal').hidden) show(`<h2>Welcome back</h2><p>Your base gathered ${fmt(got.energy)} energy while you were away. It stores up to ${Core.awayHours(s)} hours' worth.</p><div class="stack"><button class="primary" data-do="close">Continue</button></div>`);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { store(); if (battle && $('modal').hidden) menu(); } else { welcome(); if (Date.now() - checked > 60000) checkUpdate(); } });
let installEvt;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const canInstall = () => !installed() && (installEvt || isIOS);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
addEventListener('appinstalled', () => { installEvt = null; toast('Installed'); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline mode unavailable', e));
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- go ---------- */
load(); layout();
async function begin() {
  const [now, before] = (await Promise.race([Promise.all([diskLoad(KEY), diskLoad(OLD)]), new Promise(r => setTimeout(r, 3000, [null, null]))])).map(Core.upgradeSave);
  s = newest(quickLoad(KEY), now) || newest(quickLoad(OLD), before) || s;
  ready = true;
  layout(); money = s.energy; cards.fresh = true; welcome();
  if (!openLink() && Core.perksOwed(s) && $('modal').hidden) choosePerk();
  requestAnimationFrame(frame);
}
new ResizeObserver(layout).observe($('bottom'));
new ResizeObserver(layout).observe($('stage'));
new ResizeObserver(layout).observe($('top'));
checkUpdate();
addEventListener('online', () => checkUpdate());
setInterval(() => { if (!document.hidden) checkUpdate(); }, 30 * 60000);
let last = 0;
function frame(t) { const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; tick(dt); draw(); requestAnimationFrame(frame); }
begin();
