'use strict';
const VERSION = '3.8'; // set by tools/release.js, together with version.json
// A slow connection can mix files from two versions. Restart rather than risk the save.
if (Core.VERSION !== VERSION) {
  if (!sessionStorage.getItem('mixed')) { sessionStorage.setItem('mixed', '1'); setTimeout(() => location.reload(), 400); }
  throw Error('Files from two versions');
}
sessionStorage.removeItem('mixed');
const $ = id => document.getElementById(id);
const cv = $('game'), cx = cv.getContext('2d');
const TAU = Math.PI * 2, W = 400, DARK = '#1B2236';
// Every colour that belongs to the board and the popups comes from a theme. Shapes keep their own colours,
// except in Ink, which paints your shapes black and the enemies red (shapes: one colour for every shape, foe: enemy colour, mark: boss mark).
const THEMES = {
  day: { name: 'Day', need: 0, bg: '#DCE4EF', ink: '#1B2236', soft: '#56607A', on: '#FFFFFF', card: '#FFFFFF', cell: '#F4F7FB', lane: '#E9EEF6', line: '#B9C5D6', mute: '#C9D3E1', edge: '#CBD5E3' },
  ink: { name: 'Ink', need: 0, bg: '#FFFFFF', ink: '#000000', soft: '#555555', on: '#FFFFFF', card: '#F2F2F2', cell: '#F1F1F1', lane: '#FAFAFA', line: '#BDBDBD', mute: '#DCDCDC', edge: '#E2E2E2', shapes: '#000000', foe: '#E10600', mark: '#000000', good: '#000000' },
  night: { name: 'Night', need: 3, bg: '#161B29', ink: '#E8ECF6', soft: '#A0ABC4', on: '#161B29', card: '#283047', cell: '#232A3E', lane: '#1C2234', line: '#48526E', mute: '#353E58', edge: '#0E121C' },
  paper: { name: 'Paper', need: 8, bg: '#ECE7DD', ink: '#2B2620', soft: '#6B6355', on: '#FFFFFF', card: '#FFFEFB', cell: '#F8F5EE', lane: '#F2EEE5', line: '#CCC3B2', mute: '#DAD3C5', edge: '#DFD8CA' },
  moss: { name: 'Moss', need: 14, bg: '#D5DED3', ink: '#1C2A20', soft: '#4C5D51', on: '#FFFFFF', card: '#FBFDFA', cell: '#EFF4ED', lane: '#E2E9E0', line: '#AFBFAE', mute: '#C3CFC1', edge: '#C6D1C4' },
  carbon: { name: 'Carbon', need: 21, bg: '#000000', ink: '#F2F2F2', soft: '#A6A6A6', on: '#000000', card: '#212121', cell: '#191919', lane: '#101010', line: '#4A4A4A', mute: '#303030', edge: '#000000' },
  // Mythic also renames everything (myth.js) and adds patterns: a rangoli on the title screen, mandalas behind bosses, a border on dialogs.
  myth: { name: 'Mythic', need: 11, bg: '#F3E2C0', ink: '#3E1010', soft: '#7A4A36', on: '#FFF8EC', card: '#FFF7E8', cell: '#FBEACB', lane: '#F6E4C2', line: '#D8B47E', mute: '#E7CB9C', edge: '#E2C391',
    colours: { tri: '#E8741C', circ: '#D9A10B', sq: '#2E7D4F', dia: '#1C64A8', hex: '#7E2F8E', pent: '#B8282E' }, foe: '#2A1638', mark: '#D4A017', good: '#2E7D4F' },
  print: { name: 'Blueprint', need: 30, bg: '#1D3557', ink: '#EDF3FB', soft: '#A9BFDB', on: '#1D3557', card: '#2E4C76', cell: '#28436A', lane: '#233C60', line: '#5577A3', mute: '#3A5B88', edge: '#162A46' },
};
let INK, BG, SOFT, ON, CARD, CELL, LANE, LINE, MUTE, FOE, MARK, GOOD, MONO;
function paint(k) {
  const t = THEMES[k] || THEMES.day, css = document.documentElement.style;
  [INK, BG, SOFT, ON, CARD, CELL, LANE, LINE, MUTE] = [t.ink, t.bg, t.soft, t.on, t.card, t.cell, t.lane, t.line, t.mute];
  [FOE, MARK, GOOD] = [t.foe || t.ink, t.mark || '#F0503C', t.good || '#0E7E57'];
  if (typeof FILL !== 'undefined') shade(t);
  for (const v of ['bg', 'ink', 'soft', 'on', 'card', 'line', 'mute', 'edge']) css.setProperty('--' + v, t[v]);
  const lum = parseInt(t.bg.slice(1, 3), 16) * 0.3 + parseInt(t.bg.slice(3, 5), 16) * 0.59 + parseInt(t.bg.slice(5, 7), 16) * 0.11;
  css.colorScheme = lum > 128 ? 'light' : 'dark';
  Myth.apply(k === 'myth'); document.body.classList.toggle('myth', k === 'myth');
  document.querySelector('meta[name=theme-color]').content = t.bg;
}
const COLOURS = { tri: '#F0503C', circ: '#FFB31A', sq: '#14A06F', dia: '#2F7BEF', hex: '#8B4BE0', pent: '#D6488C' };
const FILL = {}, KINDS = Object.keys(COLOURS); // confetti uses the six basic colours
function shade(t) {
  MONO = !!t.shapes;
  for (const k of KINDS) FILL[k] = t.shapes || (t.colours && t.colours[k]) || COLOURS[k];
  for (const k in Core.TYPES) if (Core.TYPES[k].from) FILL[k] = FILL[Core.TYPES[k].from[0]];
}
paint('day'); shade(THEMES.day);
const pair = t => (Core.TYPES[t].from || [t, t]).map(k => FILL[k]);
const sysCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let calm = sysCalm;
function prefs() { calm = sysCalm || !!s.still; document.body.classList.toggle('still', calm); }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const COLS = Core.COLS;

/* ---------- save ---------- */
// Boards from before the sixth column live under OLD. They are copied across once and left there as a backup.
const KEY = 'facet-save-2', OLD = 'facet-save';
let s, ready = false;
let base = null; // your own game, set aside while you play a friend's challenge
const newest = (a, b) => !a || b && (b.rev || 0) > (a.rev || 0) ? b : a;
function quickLoad(key) { try { const p = Portal.load(key); return Core.upgradeSave(JSON.parse(p !== undefined ? p : localStorage.getItem(key))); } catch { return null; } }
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
  const own = s.ch ? base : s; // a challenge never touches your save, but your own game can still be saved during one
  if (!ready || !own || !s.ch && battle && !battle.over) return false;
  own.seen = Date.now(); own.rev = (own.rev || 0) + 1; // the higher rev is the newer copy
  const text = JSON.stringify(own); let quick = false;
  if (Portal.cg && Portal.save(KEY, text)) return true; // on CrazyGames, saves go through their Data module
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
// The sounds and music themselves are in audio.js. Browsers only allow sound after a tap, so every tap calls wake().
let lastShot = 0;
const musicOn = () => s.music ?? !!s.sound; // players who had turned sound off before music existed get no music either
// Volumes run 0 to 1. Saves from before the sliders start at 80% effects and 70% music, or silent if sound was off.
const vol = k => s.vol && s.vol[k] != null ? s.vol[k] : k === 'fx' ? (s.sound ? 0.8 : 0) : (musicOn() ? 0.7 : 0);
function wake() { Snd.volume(vol('fx'), vol('music')); Snd.set(!!s.sound, musicOn()); if (s.sound || musicOn()) Snd.init(); }
const tone = (...a) => { if (s.sound) Snd.tone(...a); };
const sfx = (k, ...a) => { if (s.sound) Snd.FX[k](...a); };
const buzz = p => { if ((s.buzz ?? !!s.sound) && navigator.vibrate) navigator.vibrate(p); };

/* ---------- state ---------- */
const CELLS = COLS * Core.MAX_ROWS, CHIME = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
let battle = null, speed = 1;
let drag = null;      // { src, piece, x, y, moved }
let picked = null;    // tapped source, waiting for a second tap
// Everything below only affects how things look.
let real = 0, shake = 0, slow = 0, shopOut = 0, sellT = 0, banner = null, money = 0, moneyText = '';
let streak = 0, chain = 0, lastMerge = -9;
let parts = [], beams = [], rings = [], labels = [], corpses = [], coins = [], ghosts = [], timers = [];
const streakPop = { n: 0, t: 0, b: 0 }, wall = { now: 1, lag: 1, hit: 0 }, cards = [], cellGlow = Array(CELLS).fill(0);
const glow = Array.from({ length: COLS }, () => ({ a: 0, c: INK }));
const rest = () => ({ x: 0, y: 0, vx: 0, vy: 0, s: -1, vs: 0, q: 0, vq: 0, f: 0, old: null }); // s < 0: snap to the cell first
const vis = Array.from({ length: CELLS }, rest);

/* ---------- layout ---------- */
const L = {};
let scale = 1, H = 800, VW = W;
// Phones and tall windows: one column, 400 units wide. Wide windows (desktop, game portals): the board column on the left
// gets the full height, and a side panel on the right holds the header, shop and buttons.
const WIDE_H = 520;
function layout() {
  const box = $('stage').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2.5);
  const w = Math.round(box.width * d), h = Math.round(box.height * d);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  L.wide = box.width / box.height > 1.1;
  const css = L.wide ? box.height / WIDE_H : box.width / W;
  scale = css * d; H = box.height / css; VW = box.width / css;
  $('stage').classList.toggle('wide', L.wide); $('stage').style.setProperty('--col', W * css + 'px'); $('stage').style.setProperty('--k', L.wide ? Math.max(1, css) : 1); // buttons and words grow with big windows
  const rows = Core.rowsOf(s), gap = 5;
  L.top = L.wide ? 8 : $('top').offsetHeight / css + 4;
  const bottom = H - $('bottom').getBoundingClientRect().height / css - 4, slots = Math.max(3, s.offers.length || 3 + s.up.cards);
  L.panel = VW - W; L.sc = L.wide ? W + L.panel / 2 : W / 2; // the shop's centre line
  L.shopH = L.wide ? 50 : 56; L.shopY = L.wide ? bottom - slots * (L.shopH + 8) + 8 : bottom - L.shopH;
  L.stackH = L.wide ? slots * (L.shopH + 8) - 8 : L.shopH;
  const floor = L.wide ? H - 14 : L.shopY, room = floor - L.top - 26;
  L.bx = 10; L.w = (W - 20 - (COLS - 1) * gap) / COLS; L.pw = L.w + gap;
  L.s = clamp((room - Math.max(125, room * 0.34)) / rows - gap, 26, L.w * 0.94);
  L.p = L.s + gap; L.z = Math.min(L.s, L.w); L.full = W - 20;
  L.by = floor - 12 - rows * L.p + gap;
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
// In a wide window the offers stack down the side panel; otherwise they sit in a row under the board.
const cardW = () => L.wide ? L.panel - 24 : (W - 24 - (s.offers.length - 1) * 8) / s.offers.length;
const cardX = i => L.wide ? W + 12 : 12 + i * (cardW() + 8);
const cardY = i => L.wide ? L.shopY + i * (L.shopH + 8) + L.shopH / 2 : L.shopY + L.shopH / 2;
const offerFrom = (x, y) => s.offers.findIndex((_, i) => x >= cardX(i) && x <= cardX(i) + cardW() && Math.abs(y - cardY(i)) <= L.shopH / 2);
const sellOver = p => L.wide ? p.x > W + 4 : p.y > L.shopY;

/* ---------- shapes ---------- */
function poly(c, x, y, r, n, rot, fresh = true) { if (fresh) c.beginPath(); for (let i = 0; i < n; i++) c[i ? 'lineTo' : 'moveTo'](x + Math.cos(rot + i * TAU / n) * r, y + Math.sin(rot + i * TAU / n) * r); c.closePath(); }
// A fusion is drawn as the two shapes it was made from: the broader one outside, the other inside it.
const BACK = { rocket: 'circ', blizzard: 'circ', laser: 'dia', launcher: 'pent', bank: 'hex' };
const INNER = { circ: 0.66, dia: 0.56, pent: 0.6, hex: 0.62 };
const twin = (t, x, y, r) => { const b = BACK[t], f = Core.TYPES[t].from.find(k => k !== b); return [[b, x, y, r * 1.06], [f, x, y - (f === 'tri' ? r * 0.04 : 0), r * INNER[b]]]; };
function path(c, t, x, y, r, fresh = true) {
  if (fresh) c.beginPath();
  if (BACK[t]) { const [[k, u, v, s]] = twin(t, x, y, r); path(c, k, u, v, s, false); } // its outline is the outer shape
  else if (t === 'tri') poly(c, x, y + r * 0.14, r, 3, -Math.PI / 2, false);
  else if (t === 'circ') { c.moveTo(x + r * 0.9, y); c.arc(x, y, r * 0.9, 0, TAU); c.closePath(); }
  else if (t === 'sq') poly(c, x, y, r * 1.02, 4, Math.PI / 4, false);
  else if (t === 'dia') poly(c, x, y, r * 0.98, 4, 0, false);
  else if (t === 'pent') poly(c, x, y + r * 0.05, r * 0.98, 5, -Math.PI / 2, false);
  else poly(c, x, y, r * 0.92, 6, 0, false);
}
function piece(c, p, x, y, r, number = true) {
  if (r <= 0) return;
  if (Core.fused(p)) {
    c.lineJoin = 'round';
    for (const [n, [k, u, v, s]] of twin(p.t, x, y, r).entries()) {
      path(c, k, u, v, s); c.strokeStyle = INK; c.lineWidth = s * (n ? 0.5 : 0.36); c.stroke();
      path(c, k, u, v, s); c.fillStyle = c.strokeStyle = FILL[k]; c.lineWidth = s * 0.2; c.stroke(); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = Math.max(1, s * 0.07); path(c, k, u, v, s * 0.86); c.stroke();
    }
    if (!number) return;
    const [, [k, u, v, s]] = twin(p.t, x, y, r);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 ${r * (p.l > 9 ? 0.62 : 0.72)}px ${font()}`; c.lineWidth = r * 0.2; c.strokeStyle = DARK;
    const low = y + r * (k === 'tri' ? 0.1 : 0.04); c.strokeText(p.l, u, low); c.fillStyle = '#fff'; c.fillText(p.l, u, low);
    return;
  }
  if (p.f) { path(c, p.t, x, y, r); c.strokeStyle = INK; c.lineJoin = 'round'; c.lineWidth = r * 0.56; c.stroke(); } // evolved shapes have a dark rim
  path(c, p.t, x, y, r);
  c.fillStyle = c.strokeStyle = FILL[p.t]; c.lineJoin = 'round'; c.lineWidth = r * 0.28; c.stroke(); c.fill();
  // inner outlines appear from levels 5 and 9, so strong pieces read at a glance
  const marks = Math.min(p.t === 'tri' ? 1 : 2, Math.floor((p.l - 1) / 4));
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = Math.max(1, r * 0.06);
  for (let i = 0; i < marks; i++) { path(c, p.t, x, y, r * (1.02 - i * 0.14)); c.stroke(); }
  if (!number) return;
  c.fillStyle = p.t === 'circ' && !MONO ? DARK : '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `800 ${r * (p.l > 9 ? (p.t === 'tri' ? 0.74 : 0.86) : 0.98)}px ${font()}`;
  c.fillText(p.l, x, y + (p.t === 'tri' ? r * 0.24 : r * 0.05));
  if (!p.f) return;
  badge(c, p.t + p.f[0], x + r * 0.86, y - r * 0.8, r * 0.46);
  // one dot under the shape for each evolution
  const low = y + r * (p.t === 'tri' ? 1.02 : p.t === 'dia' ? 1.3 : 1.2);
  for (let i = 0; i < p.f.length; i++) { c.beginPath(); c.arc(x + (i - (p.f.length - 1) / 2) * r * 0.46, low, r * 0.19, 0, TAU); c.fillStyle = INK; c.fill(); c.strokeStyle = CELL; c.lineWidth = r * 0.1; c.stroke(); }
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
  tric(c) { for (const x of [-0.6, 0, 0.6]) { c.moveTo(0, 0.6); c.lineTo(x, -0.5); } },
  circc(c) { c.arc(0, 0, 0.6, 0.4, 5); c.moveTo(0.5, -0.65); c.lineTo(0.2, -0.57); c.lineTo(0.35, -0.2); },
  sqc(c) { c.moveTo(-0.7, 0); c.lineTo(0.7, 0); for (const q of [-1, 1]) { c.moveTo(q * 0.4, -0.3); c.lineTo(q * 0.7, 0); c.lineTo(q * 0.4, 0.3); } },
  diac(c) { c.moveTo(0.2, -0.7); c.lineTo(-0.35, 0.1); c.lineTo(0.3, 0); c.lineTo(-0.2, 0.7); },
  hexc(c) { c.moveTo(0, -0.7); c.lineTo(0, 0.7); for (const q of [-1, 1]) { c.moveTo(-0.3, q * 0.4); c.lineTo(0, q * 0.7); c.lineTo(0.3, q * 0.4); } },
  penta(c) { c.arc(0, 0.05, 0.5, 0, TAU); c.moveTo(0.35, -0.35); c.lineTo(0.65, -0.65); },
  pentb(c) { for (const [x, y] of [[-0.45, 0.35], [0.45, 0.35], [0, -0.4]]) { c.moveTo(x + 0.2, y); c.arc(x, y, 0.2, 0, TAU); } },
  pentc(c) { c.arc(0, 0.3, 0.32, 0, TAU); c.moveTo(0, -0.15); c.lineTo(0, -0.7); c.moveTo(-0.3, -0.42); c.lineTo(0, -0.7); c.lineTo(0.3, -0.42); },
  ready(c) { c.moveTo(-0.45, 0.35); c.lineTo(0, -0.1); c.lineTo(0.45, 0.35); c.moveTo(-0.45, -0.1); c.lineTo(0, -0.55); c.lineTo(0.45, -0.1); },
};
function badge(c, k, x, y, r, fill = INK) {
  c.save(); c.translate(x, y); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fillStyle = fill; c.fill(); c.strokeStyle = fill === INK ? ON : '#fff'; c.lineWidth = r * 0.18; c.stroke();
  c.scale(r * 0.82, r * 0.82); c.beginPath(); SIGNS[k](c); c.lineWidth = 0.24; c.lineCap = c.lineJoin = 'round'; c.stroke(); c.restore();
}
function enemy(c, k, x, y, r, flash) {
  c.fillStyle = flash ? (FOE === INK ? '#6B7794' : INK) : FOE; c.strokeStyle = FOE; c.lineJoin = 'round'; c.lineWidth = r * 0.2;
  const draw = () => { c.fill(); c.stroke(); };
  if (k === 'basic') { c.beginPath(); c.arc(x, y, r * 0.78, 0, TAU); draw(); }
  else if (k === 'swarm') { poly(c, x, y, r * 0.62, 3, Math.PI / 2); draw(); }
  else if (k === 'tank') { poly(c, x, y, r * 1.25, 4, Math.PI / 4); draw(); }
  else if (k === 'armor') { poly(c, x, y, r * 0.72, 6, 0); draw(); c.lineWidth = r * 0.16; poly(c, x, y, r * 1.12, 6, 0); c.stroke(); }
  else if (k === 'split') { for (const q of [-1, 1]) { poly(c, x + q * r * 0.42, y, r * 0.62, 3, q < 0 ? Math.PI : 0); draw(); } }
  else if (k === 'medic') { c.beginPath(); c.arc(x, y, r * 0.88, 0, TAU); draw(); c.fillStyle = ON; c.fillRect(x - r * 0.55, y - r * 0.17, r * 1.1, r * 0.34); c.fillRect(x - r * 0.17, y - r * 0.55, r * 0.34, r * 1.1); }
  else if (k === 'gold') { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.58 : r * 1.2; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); c.lineWidth = r * 0.34; c.strokeStyle = DARK; c.stroke(); c.fillStyle = c.strokeStyle = flash ? '#FFF1C9' : FILL.circ; c.lineWidth = r * 0.12; c.stroke(); c.fill(); }
  else if (k === 'hopper') { poly(c, x, y - r * 0.28, r * 0.72, 3, -Math.PI / 2); draw(); c.lineWidth = r * 0.22; c.lineCap = 'round'; c.beginPath(); for (const q of [0.42, 0.78]) { c.moveTo(x - r * 0.6, y + r * (q + 0.22)); c.lineTo(x, y + r * q); c.lineTo(x + r * 0.6, y + r * (q + 0.22)); } c.stroke(); c.lineCap = 'butt'; }
  else if (k === 'siege') { c.beginPath(); c.roundRect(x - r * 0.95, y - r * 0.8, r * 1.9, r * 1.2, r * 0.3); draw(); c.beginPath(); c.roundRect(x - r * 0.26, y + r * 0.1, r * 0.52, r * 1.05, r * 0.14); draw(); c.fillStyle = ON; c.beginPath(); c.arc(x, y - r * 0.2, r * 0.26, 0, TAU); c.fill(); }
  else if (k === 'phantom') { c.beginPath(); c.arc(x, y - r * 0.12, r * 0.82, Math.PI, TAU); c.lineTo(x + r * 0.82, y + r * 0.85); c.lineTo(x + r * 0.4, y + r * 0.5); c.lineTo(x, y + r * 0.85); c.lineTo(x - r * 0.4, y + r * 0.5); c.lineTo(x - r * 0.82, y + r * 0.85); c.closePath(); draw(); c.fillStyle = ON; for (const q of [-0.3, 0.3]) { c.beginPath(); c.arc(x + r * q, y - r * 0.1, r * 0.17, 0, TAU); c.fill(); } }
  else if (k === 'warden') { c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r * 0.85, y - r * 0.6); c.lineTo(x + r * 0.75, y + r * 0.3); c.lineTo(x, y + r); c.lineTo(x - r * 0.75, y + r * 0.3); c.lineTo(x - r * 0.85, y - r * 0.6); c.closePath(); draw(); c.strokeStyle = ON; c.lineWidth = r * 0.2; c.beginPath(); c.arc(x, y - r * 0.08, r * 0.34, 0, TAU); c.stroke(); }
  else if (k === 'sprout') { c.beginPath(); c.arc(x, y + r * 0.22, r * 0.68, 0, TAU); draw(); for (const q of [-1, 1]) { c.beginPath(); c.ellipse(x + q * r * 0.42, y - r * 0.72, r * 0.46, r * 0.24, q * -0.6, 0, TAU); draw(); } }
  else if (k === 'jammer') { poly(c, x, y, r * 0.95, 5, -Math.PI / 2); draw(); c.fillStyle = ON; c.fillRect(x - r * 0.55, y - r * 0.14, r * 1.1, r * 0.34); }
  else {
    // bosses share a body; the red mark shows which one it is. Giants are bigger and wear a ring of spikes.
    const giant = Core.BOSSES[k] && Core.BOSSES[k].giant;
    if (giant) {
      r *= 1.18; c.beginPath();
      for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, q = i % 2 ? r * 1.5 : r * 1.86; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
      c.closePath(); draw();
      c.fillStyle = MARK; c.beginPath(); c.arc(x, y, r * 1.36, 0, TAU); c.fill(); c.fillStyle = FOE;
    }
    poly(c, x, y, r * (giant ? 1.25 : 1.5), 8, Math.PI / 8); draw(); c.fillStyle = MARK;
    if (giant) r *= 0.86;
    if (k === 'cleave') { for (const q of [-1, 1]) { c.beginPath(); c.arc(x + q * r * 0.16, y, r * 0.72, q < 0 ? Math.PI / 2 : -Math.PI / 2, q < 0 ? Math.PI * 1.5 : Math.PI / 2); c.fill(); } }
    else if (k === 'bulwark') { poly(c, x, y, r * 0.78, 6, 0); c.fill(); c.fillStyle = FOE; poly(c, x, y, r * 0.4, 6, 0); c.fill(); }
    else if (k === 'brood') { for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + i * TAU / 3; poly(c, x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.4, 3, Math.PI / 2); c.fill(); } }
    else if (k === 'furnace') { for (const q of [0.45, -0.05, -0.55]) { poly(c, x, y + r * q, r * 0.5, 3, Math.PI / 2); c.fill(); } }
    else if (k === 'mirror') { for (const q of [-1, 1]) { poly(c, x + q * r * 0.45, y, r * 0.52, 3, q > 0 ? 0 : Math.PI); c.fill(); } }
    else if (k === 'hush') { c.fillRect(x - r * 0.8, y - r * 0.22, r * 1.6, r * 0.44); }
    else if (k === 'colossus') { for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.fillRect(x + u * r * 0.42 - r * 0.32, y + v * r * 0.42 - r * 0.32, r * 0.64, r * 0.64); }
    else if (k === 'hydra') { for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * TAU / 3; c.beginPath(); c.arc(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.3, 0, TAU); c.fill(); } }
    else if (k === 'tide') { c.strokeStyle = MARK; c.lineWidth = r * 0.2; c.lineCap = 'round'; for (const v of [-0.4, 0, 0.4]) { c.beginPath(); c.moveTo(x - r * 0.7, y + v * r); c.quadraticCurveTo(x - r * 0.35, y + (v - 0.25) * r, x, y + v * r); c.quadraticCurveTo(x + r * 0.35, y + (v + 0.25) * r, x + r * 0.7, y + v * r); c.stroke(); } c.lineCap = 'butt'; }
    else if (k === 'eclipse') { c.beginPath(); c.arc(x, y, r * 0.78, 0, TAU); c.fill(); c.fillStyle = FOE; c.beginPath(); c.arc(x + r * 0.34, y - r * 0.12, r * 0.64, 0, TAU); c.fill(); }
    else if (k === 'wraith') { for (const u of [-1, 1]) { c.beginPath(); c.ellipse(x + u * r * 0.34, y - r * 0.05, r * 0.2, r * 0.36, 0, 0, TAU); c.fill(); } }
    else if (k === 'juggernaut') { c.strokeStyle = MARK; c.lineWidth = r * 0.24; c.lineJoin = 'round'; for (const v of [-0.38, 0.18]) { c.beginPath(); c.moveTo(x - r * 0.6, y + v * r); c.lineTo(x, y + (v + 0.4) * r); c.lineTo(x + r * 0.6, y + v * r); c.stroke(); } }
    else if (k === 'legion') { for (const u of [-1, 0, 1]) c.fillRect(x + u * r * 0.46 - r * 0.15, y - r * 0.62, r * 0.3, r * 1.24); }
    else if (k === 'shifter') { c.beginPath(); c.arc(x, y, r * 0.75, Math.PI / 2, Math.PI * 1.5); c.arc(x, y - r * 0.375, r * 0.375, Math.PI * 1.5, Math.PI / 2); c.arc(x, y + r * 0.375, r * 0.375, Math.PI * 1.5, Math.PI / 2, true); c.fill(); }
    else if (k === 'aegis') { c.beginPath(); c.moveTo(x, y - r * 0.75); c.lineTo(x + r * 0.65, y - r * 0.45); c.lineTo(x + r * 0.55, y + r * 0.3); c.lineTo(x, y + r * 0.8); c.lineTo(x - r * 0.55, y + r * 0.3); c.lineTo(x - r * 0.65, y - r * 0.45); c.closePath(); c.fill(); }
    else if (k === 'siegebreaker') { c.strokeStyle = MARK; c.lineWidth = r * 0.18; c.beginPath(); c.arc(x, y, r * 0.55, 0, TAU); c.moveTo(x - r * 0.85, y); c.lineTo(x + r * 0.85, y); c.moveTo(x, y - r * 0.85); c.lineTo(x, y + r * 0.85); c.stroke(); }
    else { c.beginPath(); c.arc(x, y, r * 0.5, 0, TAU); c.fill(); }
  }
}
// Mythic theme: a slowly turning ring of petals behind each boss.
function mandala(c, r) {
  c.save(); c.rotate(calm ? 0 : real * 0.5); c.fillStyle = MARK;
  for (let i = 0; i < 12; i++) { const a = i * TAU / 12; c.globalAlpha = 0.32; c.beginPath(); c.ellipse(Math.cos(a) * r * 2.15, Math.sin(a) * r * 2.15, r * 0.52, r * 0.2, a, 0, TAU); c.fill(); }
  c.globalAlpha = 0.3; c.strokeStyle = MARK; c.lineWidth = 2; c.setLineDash([2, 6]); c.beginPath(); c.arc(0, 0, r * 2.75, 0, TAU); c.stroke(); c.setLineDash([]);
  c.restore();
}
let fontName;
const font = () => fontName || (fontName = getComputedStyle(document.body).fontFamily);
// Canvas text waits for the built-in font; until it arrives the board uses the device's own.
if (document.fonts) document.fonts.load('800 20px "Facet Sans"').catch(() => {});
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

// Power tier, 0 to 4: one step per ten levels, and fusions at the top. Everything that shows power reads this.
const tierOf = p => !p ? 0 : Core.fused(p) ? 4 : Math.min(4, Math.max(Core.stage(p), Math.floor(p.l / 10)));
function aura(p, x, y, r, i) {
  if (Core.fused(p)) {
    const [left, right] = pair(p.t), a = calm ? 0 : real * 1.3 + i; cx.lineWidth = r * 0.16; cx.lineCap = 'round';
    for (const [col, q] of [[left, 0], [right, Math.PI]]) { cx.globalAlpha = 0.75; cx.strokeStyle = col; cx.beginPath(); cx.arc(x, y, r * 1.62, a + q, a + q + 1.9); cx.stroke(); }
    cx.globalAlpha = 1; cx.lineCap = 'butt'; return;
  }
  const n = tierOf(p); if (n < 1) return;
  const a = calm ? 0 : real * 0.9 + i, c = FILL[p.t];
  // 1: a soft glow that pulses. Stronger shapes glow wider and brighter.
  cx.globalAlpha = 0.1 + n * 0.045 + (calm ? 0 : Math.sin(real * 3 + i) * 0.05); cx.fillStyle = c; cx.beginPath(); cx.arc(x, y, r * (1.3 + n * 0.07), 0, TAU); cx.fill(); cx.globalAlpha = 1;
  // 3: spikes turning slowly around it
  if (n >= 3) { cx.globalAlpha = 0.28; cx.fillStyle = c; for (let q = 0; q < 8; q++) { cx.save(); cx.translate(x, y); cx.rotate(a * 0.6 + q * TAU / 8); cx.beginPath(); cx.moveTo(-r * 0.16, -r * 1.12); cx.lineTo(r * 0.16, -r * 1.12); cx.lineTo(0, -r * (1.5 + (n - 3) * 0.12)); cx.fill(); cx.restore(); } cx.globalAlpha = 1; }
  // 4: an outer halo turning the other way (petals in Mythic)
  if (n >= 4) {
    cx.save(); cx.translate(x, y); cx.rotate(-a * 0.5); cx.strokeStyle = c; cx.fillStyle = c; cx.globalAlpha = 0.45;
    if (Myth.on) for (let q = 0; q < 12; q++) { const b = q * TAU / 12; cx.beginPath(); cx.ellipse(Math.cos(b) * r * 1.9, Math.sin(b) * r * 1.9, r * 0.2, r * 0.08, b, 0, TAU); cx.fill(); }
    else { cx.lineWidth = r * 0.09; cx.setLineDash([r * 0.25, r * 0.22]); cx.beginPath(); cx.arc(0, 0, r * 1.9, 0, TAU); cx.stroke(); cx.setLineDash([]); }
    cx.restore(); cx.globalAlpha = 1;
  }
  // 2: sparks circling it, one more for each step after
  if (n >= 2) for (let q = 0; q < n; q++) { cx.fillStyle = q % 2 && Myth.on ? '#FFD166' : c; cx.beginPath(); cx.arc(x + Math.cos(a * 2 + q * TAU / n) * r * 1.55, y + Math.sin(a * 2 + q * TAU / n) * r * 1.55, r * (0.12 + n * 0.012), 0, TAU); cx.fill(); }
}

/* ---------- effects that belong to powers and perks ---------- */
let fx = [], glare = 0;
const flashAt = []; // when each cell last flashed, so fast shooters don't flicker
const spawnFx = (k, life, o) => { if (fx.length < 60) fx.push({ k, age: 0, life, ...o }); };
const crooked = (x, y, u, v, wild = 13) => { const n = 7, pts = [[x, y]]; for (let i = 1; i < n; i++) pts.push([x + (u - x) * i / n + (Math.random() - 0.5) * wild * 2, y + (v - y) * i / n + (Math.random() - 0.5) * wild]); pts.push([u, v]); return pts; };
function trace(pts, col, w) { cx.strokeStyle = col; cx.lineWidth = w; cx.lineJoin = cx.lineCap = 'round'; cx.beginPath(); pts.forEach(([x, y], i) => i ? cx.lineTo(x, y) : cx.moveTo(x, y)); cx.stroke(); cx.lineCap = 'butt'; }
const u2 = q => (1 - q) * 2.2;
function drawFx() {
  for (const f of fx) {
    const q = clamp(f.age / f.life, 0, 1), u = 1 - q; if (f.age < 0) continue;
    if (f.k === 'bolt') { cx.globalAlpha = u; trace(f.pts, f.c, f.w * 2.4 * u + 1); trace(f.pts, '#fff', f.w * u + 0.5); }
    else if (f.k === 'streak') { const h = clamp(q * 1.6, 0, 1), t = clamp(q * 1.6 - 0.6, 0, 1), P = k => [f.x + (f.u - f.x) * k, f.y + (f.v - f.y) * k]; cx.globalAlpha = u; trace([P(t), P(h)], f.c, 5); }
    else if (f.k === 'bomb') { const x = f.x + (f.u - f.x) * q, y = f.y + (f.v - f.y) * q - Math.sin(q * Math.PI) * 30; cx.globalAlpha = 1; cx.fillStyle = f.c; cx.beginPath(); cx.arc(x, y, 4.5, 0, TAU); cx.fill(); if (q > 0.85 && !f.hit) { f.hit = true; rings.push({ x: f.u, y: f.v, r: 24, t: 1, c: f.c, w: 5 }); } }
    else if (f.k === 'laser') {
      const u = foeX(f.e), w = foeY(f.e.p), j = calm ? 0 : Math.sin(real * 60) * 0.8; cx.globalAlpha = Math.min(1, u2(q));
      trace([[f.x, f.y], [u + j, w]], FILL.dia, 3 + f.hot * 3.4); trace([[f.x, f.y], [u + j, w]], FILL.tri, 1.6 + f.hot * 1.9); trace([[f.x, f.y], [u + j, w]], '#fff', 0.8 + f.hot * 0.9);
      cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(u, w, 3 + f.hot * 2.6, 0, TAU); cx.fill();
    }
    else if (f.k === 'swirl') { cx.globalAlpha = u * 0.8; cx.strokeStyle = f.c; cx.lineWidth = 4 * u + 1; for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + q * 7; cx.beginPath(); cx.arc(f.x, f.y, f.r * (0.35 + u * 0.75) * (1 - i * 0.16), a, a + 1.5); cx.stroke(); } }
    else if (f.k === 'ice') { cx.globalAlpha = u * 0.5; box(f.x - L.w / 2, L.top, L.w, L.fh - 4, 10, '#A9CDFF'); cx.globalAlpha = u; for (let i = 0; i < 7; i++) { const y = L.top + 20 + i * (L.fh - 30) / 7, x = f.x + Math.sin(i * 2.7) * L.w * 0.3; cx.save(); cx.translate(x, y); cx.rotate(q + i); for (let k = 0; k < 3; k++) { cx.rotate(Math.PI / 3); trace([[-7, 0], [7, 0]], '#fff', 2); } cx.restore(); } }
    else if (f.k === 'meteor') {
      const h = clamp(q / 0.42, 0, 1), x = f.x + (1 - h) * 130, y = f.y - (1 - h) * (f.y - L.top + 90);
      if (h < 1) { for (let i = 0; i < 9; i++) { cx.globalAlpha = 0.5 - i * 0.05; cx.fillStyle = i % 2 ? FILL.circ : FILL.tri; cx.beginPath(); cx.arc(x + i * 9, y - i * 15, 17 - i * 1.6, 0, TAU); cx.fill(); } cx.globalAlpha = 1; cx.fillStyle = INK; poly(cx, x, y, 17, 7, q * 9); cx.fill(); }
      else { if (!f.hit) { f.hit = true; shake = 13; buzz(40); tone(90, 0.5, 'sawtooth', 0.12, 35); shards(f.x, f.y, 34, 1.7, [FILL.tri, FILL.circ, INK]); rings.push({ x: f.x, y: f.y, r: 120, t: 1, c: FILL.tri, w: 13 }, { x: f.x, y: f.y, r: 75, t: 1, c: FILL.circ, w: 9 }); } cx.globalAlpha = u * 0.4; box(f.x - L.w / 2, L.top, L.w, L.fh - 4, 10, FILL.tri); }
    }
    else if (f.k === 'dome') { const s = outBack(q * 3); cx.globalAlpha = u * 0.5; cx.fillStyle = FILL.dia; cx.beginPath(); cx.ellipse(W / 2, L.wall, L.full * 0.53 * s, 120 * s, 0, Math.PI, TAU); cx.fill(); cx.globalAlpha = u; cx.strokeStyle = '#fff'; cx.lineWidth = 6 * u + 1; cx.stroke(); }
    cx.globalAlpha = 1;
  }
  if (glare > 0.01) { cx.globalAlpha = Math.min(0.6, glare); cx.fillStyle = '#fff'; cx.fillRect(0, L.top, W, L.fh); cx.globalAlpha = 1; }
}
// Perks that work quietly during a fight get a small sign too.
function drawMood() {
  if (Core.has(s, 'stand') && s.hp < Core.maxHp(s) / 3 && s.hp > 0) { cx.globalAlpha = calm ? 0.2 : 0.16 + Math.sin(real * 8) * 0.1; box(L.bx - 5, L.by - 5, L.full + 10, Core.rowsOf(s) * L.p + 5, 16, FILL.tri); cx.globalAlpha = 1; }
  if (Core.has(s, 'rush') && battle.t < 6 && !calm) { cx.globalAlpha = 0.5 * clamp(6 - battle.t, 0, 1); for (let i = 0; i < Core.rowsOf(s) * COLS; i++) if (s.board[i] && Core.TYPES[s.board[i].t].rate) { const { x, y } = cellAt(i), q = (real * 2.4 + i * 0.37) % 1; for (const d of [-0.36, 0.36]) trace([[x + d * L.w, y + L.s * (0.42 - q * 0.6)], [x + d * L.w, y + L.s * (0.2 - q * 0.6)]], FILL.circ, 3); } cx.globalAlpha = 1; }
}

function draw() {
  cx.setTransform(scale, 0, 0, scale, 0, 0);
  cx.fillStyle = BG; cx.fillRect(0, 0, VW, H + 1);
  cx.save();
  if (shake > 0.2 && !calm) cx.translate(Math.sin(real * 71) * shake * 0.5, Math.cos(real * 57) * shake * 0.5);
  const held = drag && drag.moved ? drag : null, hover = held ? cellFrom(held.x, held.y) : -1;
  const activeSrc = held ? held.src : picked, active = activeSrc && pieceOf(activeSrc);
  const n = Core.rowsOf(s) * COLS;

  // lanes
  for (let c = 0; c < COLS; c++) {
    box(laneX(c) - L.w / 2, L.top, L.w, L.fh - 4, 10, LANE);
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
  box(L.bx, L.wall - 2 + jolt, full, 9, 4.5, LINE);
  if (wall.lag > 0.005) box(L.bx, L.wall - 2 + jolt, Math.max(9, full * wall.lag), 9, 4.5, '#F9A99D');
  if (wall.now > 0.005) box(L.bx, L.wall - 2 + jolt, Math.max(9, full * wall.now), 9, 4.5, wall.now < 0.35 || wall.hit > 0.4 ? '#F0503C' : INK);

  // board
  for (let i = 0; i < n; i++) {
    const { x, y } = cellAt(i), p = s.board[i], up = 1 + cellGlow[i] * 0.06, kw = L.w * up, kh = L.s * up;
    box(x - kw / 2, y - kh / 2, kw, kh, 12, cellGlow[i] > 0.5 ? CARD : CELL);
    const mine = activeSrc && activeSrc.cell === i;
    if (active && !mine && Core.same(active, p) && !battle) {
      const q = L.w - 4 + Math.sin(real * 7) * 3, qh = q - L.w + L.s;
      cx.lineWidth = 4; cx.strokeStyle = FILL[p.t]; cx.beginPath(); cx.roundRect(x - q / 2, y - qh / 2, q, qh, 11); cx.stroke();
    }
    if (active && !mine && !battle && activeSrc.cell !== undefined && Core.fusionOf(active, p)) {
      cx.lineWidth = 4; cx.setLineDash([11, 7]); cx.lineDashOffset = calm ? 0 : -real * 34; cx.strokeStyle = INK; cx.beginPath(); cx.roundRect(x - L.w / 2 + 3, y - L.s / 2 + 3, L.w - 6, L.s - 6, 11); cx.stroke(); cx.setLineDash([]);
    }
    if (picked && picked.cell === i) { cx.lineWidth = 3; cx.strokeStyle = INK; cx.beginPath(); cx.roundRect(x - L.w / 2 + 1.5, y - L.s / 2 + 1.5, L.w - 3, L.s - 3, 11); cx.stroke(); }
  }
  // hexagon links, with power flowing outwards
  for (let i = 0; i < n; i++) for (const j of Core.supports(s, i)) if (s.board[j] && j < Core.rowsOf(s) * COLS && Core.TYPES[s.board[j].t].dmg && !(held && (held.src.cell === i || held.src.cell === j))) {
    const a = vis[i], b = vis[j];
    cx.strokeStyle = FILL[s.board[i].t]; cx.lineWidth = 6; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke();
    if (!calm) { cx.strokeStyle = s.board[i].t === 'sq' ? '#B9F2DC' : '#D9C2FF'; cx.lineWidth = 2.5; cx.setLineDash([5, 13]); cx.lineDashOffset = -real * (battle ? 46 : 18); cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke(); cx.setLineDash([]); }
  }
  for (let i = 0; i < n; i++) {
    const p = s.board[i]; if (!p || held && held.src.cell === i || evo && evo.cell === i) continue;
    const v = vis[i], idle = calm || battle ? 0 : Math.sin(real * 2.1 + i * 0.9) * 0.014, sq = clamp(v.q, -0.35, 0.35);
    const off = battle && !battle.over && battle.jam[i] > 0;
    if (off) cx.globalAlpha = 0.3;
    if (!off) aura(v.old || p, v.x, v.y, L.z * 0.28 * v.s, i);
    pose(v.old || p, v.x + (off && !calm ? Math.sin(real * 46 + i) * 0.8 : 0), v.y, L.z * 0.28, { sx: v.s * (1 + sq + idle), sy: v.s * (1 - sq + idle), flash: v.f });
    if (!battle && Core.canEvolve(p) && !v.old) badge(cx, 'ready', v.x + L.z * 0.28, v.y - L.z * 0.26 + (calm ? 0 : Math.sin(real * 5) * 2), L.z * 0.17, FILL.hex);
    if (off) { cx.globalAlpha = 1; const q = L.z * 0.25; cx.strokeStyle = INK; cx.lineWidth = 5; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(v.x - q, v.y + q); cx.lineTo(v.x + q, v.y - q); cx.stroke(); cx.lineCap = 'butt'; }
  }

  if (battle) { drawMood(); drawBattle(); drawFx(); }

  for (const r of rings) {
    cx.globalAlpha = r.t; cx.lineWidth = (r.w || 5) * r.t; cx.strokeStyle = r.c; cx.beginPath();
    const rr = r.r * (1 - r.t * r.t * 0.75);
    if (Myth.on) { const turn = (r.x + r.y) * 0.01; for (let i = 0; i <= 64; i++) { const a = i * TAU / 64, q = rr * (0.86 + 0.14 * Math.abs(Math.cos(4 * (a + turn)))); cx[i ? 'lineTo' : 'moveTo'](r.x + Math.cos(a) * q, r.y + Math.sin(a) * q); } } // a lotus, eight petals
    else cx.arc(r.x, r.y, rr, 0, TAU);
    cx.stroke();
  }
  for (const p of parts) {
    cx.globalAlpha = Math.min(1, p.t * 2.5); cx.fillStyle = p.c;
    if (p.kind === 'petal') { cx.beginPath(); cx.ellipse(p.x, p.y, p.r * 1.25, p.r * 0.55 * (0.55 + 0.45 * Math.abs(Math.sin(p.a * 1.7))), p.a, 0, TAU); }
    else if (p.kind === 'smoke') { cx.globalAlpha = Math.max(0, p.t) * 0.32; cx.beginPath(); cx.arc(p.x, p.y, p.r * (2.4 - p.t * 1.4), 0, TAU); }
    else if (p.n) poly(cx, p.x, p.y, p.r, p.n, p.a); else { cx.beginPath(); cx.arc(p.x, p.y, p.r * p.t, 0, TAU); }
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
    if (c.shard) { cx.save(); cx.translate(x, y); cx.rotate(q * 6); cx.scale(0.72, 1); poly(cx, 0, 0, 10, 4, 0); cx.restore(); cx.fillStyle = INK; cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; cx.stroke(); } else { cx.fillStyle = FILL.circ; cx.beginPath(); cx.arc(x, y, 4.6 - q * 1.2, 0, TAU); cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; cx.stroke(); }
  }
  if (step && step.ghost && s.offers[step.from]) { cx.globalAlpha = step.ghost.a; pose(s.offers[step.from], step.ghost.x, step.ghost.y, L.z * 0.3, { sx: 1.1 }); cx.globalAlpha = 1; }
  if (held) pose(held.piece, held.rx, held.ry, L.z * 0.3, { rot: held.tilt, sx: held.z, lift: 9 });
  if (evo) drawEvolve();
  if (banner) {
    const q = banner.age / banner.life, inn = outBack(banner.age * 4.2), out = clamp((q - 0.78) / 0.22, 0, 1), y = L.top + L.fh * (banner.at || 0.42);
    cx.globalAlpha = 1 - out;
    const h = (banner.sub ? 84 : 62) * Math.max(0, inn);
    cx.fillStyle = banner.c; cx.fillRect(0, y - h / 2, W, h);
    const slide = (1 - Math.min(1, inn)) * -120 + out * 90;
    words(banner.text, W / 2 + slide, y - (banner.sub ? 13 : 0), 32, banner.c === INK ? ON : '#fff');
    if (banner.sub) words(banner.sub, W / 2 - slide, y + 20, 16, banner.c === INK ? ON : '#fff', 'center', 600);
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
    if (Myth.on) {
      const bt = b.top || L.top, w = b.w || 1, n = Math.max(4, Math.round((b.y - bt) / 26)), pts = [];
      for (let i = 0; i <= n; i++) pts.push([b.x + (i && i < n ? Math.sin(i * 12.9898 + b.x + Math.floor(real * 18)) * 7 * w : 0), b.y - (b.y - bt) * i / n]);
      const line = () => { cx.beginPath(); pts.forEach(([px, py], i) => cx[i ? 'lineTo' : 'moveTo'](px, py)); cx.stroke(); };
      cx.lineJoin = 'round'; cx.strokeStyle = b.c || FILL.dia; cx.globalAlpha = b.t * 0.35; cx.lineWidth = 14 * b.t * w; line();
      cx.globalAlpha = b.t; cx.lineWidth = 5 * b.t * w; line(); cx.strokeStyle = '#FFE9A8'; cx.lineWidth = 2 * b.t; line();
      continue;
    }
    cx.globalAlpha = b.t * 0.3; cx.fillStyle = b.c || FILL.dia; const bt = b.top || L.top, w = b.w || 1; cx.fillRect(b.x - 11 * b.t * w, bt, 22 * b.t * w, b.y - bt);
    cx.globalAlpha = b.t; cx.fillRect(b.x - 4 * b.t * w, bt, 8 * b.t * w, b.y - bt);
    cx.fillStyle = '#fff'; cx.fillRect(b.x - 1.5 * b.t, bt, 3 * b.t, b.y - bt);
  }
  cx.globalAlpha = 1;
  for (const q of battle.mines) {
    const from = cellAt(q.i), k = clamp(q.age / 0.35, 0, 1), x = from.x + (laneX(q.col) - from.x) * k, y = from.y + (foeY(q.p) - from.y) * k - Math.sin(k * Math.PI) * 34, r = (q.f === 'a' ? 9 : q.f === 'b' ? 5 : 7) * (1 + tierOf(s.board[q.i]) * 0.12);
    const blink = k === 1 && Math.sin(real * 6 + q.p * 40) > 0.4;
    cx.save(); cx.translate(x, y); cx.rotate(q.f === 'c' && !calm ? -real * 5 : (1 - k) * 6);
    if (Myth.on) {
      cx.strokeStyle = FILL.pent; cx.lineWidth = r * 0.42; cx.lineCap = 'round'; cx.beginPath();
      for (let i = 0; i <= 28; i++) { const a = i * 0.42, q = r * (0.25 + i * 0.03); cx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } cx.stroke(); cx.lineCap = 'butt';
      const ha = 28 * 0.42, hq = r * 1.1; cx.fillStyle = FILL.pent; cx.beginPath(); cx.arc(Math.cos(ha) * hq, Math.sin(ha) * hq, r * 0.38, 0, TAU); cx.fill();
      cx.fillStyle = blink ? '#FFD166' : DARK; cx.beginPath(); cx.arc(Math.cos(ha) * hq, Math.sin(ha) * hq, r * 0.14, 0, TAU); cx.fill(); cx.restore();
      continue;
    }
    cx.fillStyle = cx.strokeStyle = FILL.pent; cx.lineJoin = 'round'; cx.lineWidth = 2.5; poly(cx, 0, 0, r, 5, -Math.PI / 2); cx.stroke(); cx.fill();
    cx.fillStyle = blink ? '#fff' : DARK; cx.beginPath(); cx.arc(0, 0, r * 0.36, 0, TAU); cx.fill(); cx.restore();
  }
  for (const c of corpses) {
    const q = 1 - c.t; cx.globalAlpha = c.t;
    cx.save(); cx.translate(c.x, c.y); cx.scale(1 + q * 0.7, Math.max(0.05, 1 - q * 0.8)); enemy(cx, c.k, 0, 0, c.r, true); cx.restore();
  }
  cx.globalAlpha = 1;
  for (const e of battle.en) {
    if (e.p <= 0) continue;
    const boss = e.k === 'boss', x = foeX(e), y = foeY(e.p), r = boss ? (e.half ? 13 : Core.BOSSES[e.boss].giant ? 18 : 17) : 12, h = e.sq || 0;
    const born = calm ? 1 : Math.max(0.05, outBack((e.age || 0) * 4)), walk = calm ? 0 : Math.sin(real * (boss ? 5 : 9) * e.spd * 9 + e.col) * 0.05;
    if (e.burnT > 0) { for (let q = 0; q < 3; q++) { const a = real * 9 + q * 2.1 + e.col; cx.fillStyle = q % 2 ? FILL.tri : FILL.circ; cx.beginPath(); cx.arc(x + Math.sin(a) * r * 0.9, y - r * 0.9 - (a % 1) * 9, 4.5 - (a % 1) * 3, 0, TAU); cx.fill(); } }
    if (e.stop > 0) { cx.fillStyle = 'rgba(150,195,255,.75)'; cx.beginPath(); cx.roundRect(x - r * 1.35, y - r * 1.35, r * 2.7, r * 2.7, 7); cx.fill(); }
    if (e.ice > 0.01) { cx.fillStyle = `rgba(47,123,239,${0.28 * e.ice})`; cx.beginPath(); cx.arc(x, y, r * (1.3 + e.ice * 0.45), 0, TAU); cx.fill(); }
    const star = e.k === 'gold';
    if (star && !calm) for (let q = 1; q < 6; q++) { cx.globalAlpha = 0.34 - q * 0.055; cx.fillStyle = FILL.circ; cx.beginPath(); cx.arc(x - e.dir * q * 13, y + Math.sin(real * 11 - q) * 5, 7 - q, 0, TAU); cx.fill(); } cx.globalAlpha = 1;
    e.fade = ease(e.fade || 0, e.faded ? 1 : 0, 9, 0.016); if (e.fade > 0.02) cx.globalAlpha = 1 - e.fade * 0.75;
    const jump = calm ? 0 : Math.max(0, (e.leapT || 0)) * 20;
    if (e.boss === 'furnace' && !calm) { const heat = 1 - e.hp / e.max; for (let q = 0; q < 2 + heat * 6; q++) { const a = (real * (1.4 + heat * 2) + q * 0.31) % 1; cx.globalAlpha = (1 - a) * 0.7; cx.fillStyle = q % 2 ? FILL.tri : FILL.circ; cx.beginPath(); cx.arc(x + Math.sin(q * 5 + real * 4) * r * 1.1, y - r * 0.6 - a * (22 + heat * 26), (1 - a) * (5 + heat * 4), 0, TAU); cx.fill(); } cx.globalAlpha = 1; }
    cx.save(); cx.translate(x, y - h * 4 - jump); cx.rotate(star ? (calm ? 0 : real * 4 * e.dir) : clamp((e.col - e.x) * 0.35, -0.35, 0.35)); cx.scale(born * (1 + h * 0.28 - walk), born * (1 - h * 0.22 + walk));
    if (boss && Myth.on) mandala(cx, r);
    enemy(cx, lookOf(e), 0, 0, r, h > 0.45); cx.restore(); cx.globalAlpha = 1;
    if (e.boss === 'mirror' && battle.mirror) piece(cx, { t: battle.mirror, l: 1 }, x + r * 1.55, y - r * 1.3, 8, false); // shows which kind it resists
    if (e.shield > 0) {
      // one segment for each hit the shield can still take
      const gap = TAU / (e.boss ? Core.SHIELD : 2), R = r * 2 + (e.guard || 0) * 5;
      cx.strokeStyle = e.guard > 0.4 ? INK : SOFT; cx.lineWidth = e.boss ? 5 : 3.5;
      for (let i = 0; i < e.shield; i++) { const a = real * 0.8 + i * gap; cx.beginPath(); cx.arc(x, y, R, a, a + gap * 0.68); cx.stroke(); }
    }
    if (e.hp < e.max && e.k !== 'swarm') {
      const w = boss ? (e.half ? 34 : 50) : 26, by = y - r * (e.shield > 0 ? 2.4 : 1.75) - 4;
      box(x - w / 2, by, w, 4, 2, LINE); box(x - w / 2, by, w * clamp(e.lag, 0, 1), 4, 2, '#F9A99D'); box(x - w / 2, by, w * clamp(e.hp / e.max, 0, 1), 4, 2, '#F0503C');
    }
  }
  for (const h of battle.shots) {
    if (h.echo) continue; // an aftershock goes off where the first blast landed
    const a = cellAt(h.i), tx = foeX(h.e), ty = foeY(h.e.p), big = h.t === 'circ' || h.t === 'blizzard';
    const spot = q => [a.x + (tx - a.x) * q, a.y - L.s * 0.25 + (ty - a.y + L.s * 0.25) * q - (big ? Math.sin(q * Math.PI) * 34 : 0)];
    const q = clamp(h.age / h.life, 0, 1), [x, y] = spot(q), tier = tierOf(s.board[h.i]), k = 1 + tier * 0.2, tail = 3 + Math.floor(tier / 2);
    cx.strokeStyle = cx.fillStyle = FILL[h.t]; cx.lineCap = 'round';
    for (let i = tail; i > 0; i--) { const [u, v] = spot(Math.max(0, q - i * 0.07)), [u2, v2] = spot(Math.max(0, q - (i - 1) * 0.07)); cx.globalAlpha = Math.max(0.05, 0.5 - i * 0.1); cx.lineWidth = Math.max(1.5, ((big ? 12 : 8) - i * 1.6) * k); cx.beginPath(); cx.moveTo(u, v); cx.lineTo(u2, v2); cx.stroke(); }
    if (tier >= 4) { cx.globalAlpha = 0.25 + (calm ? 0 : Math.sin(real * 20) * 0.08); cx.beginPath(); cx.arc(x, y, (big ? 15 : 10) * k, 0, TAU); cx.fill(); } // a glowing halo
    if (tier >= 3 && !calm && Math.random() < 0.35 && parts.length < 240) parts.push({ x, y, vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 50, r: 2 + Math.random() * 2, t: 0.6, c: Myth.on ? '#FFD166' : '#fff', g: 0 }); // sparkles left behind
    cx.globalAlpha = 1; cx.lineCap = 'butt';
    cx.save(); cx.translate(x, y); cx.scale(k, k); cx.translate(-x, -y);
    if (h.t === 'rocket') { cx.save(); cx.translate(x, y); cx.rotate(Math.atan2(ty - a.y, tx - a.x) + Math.PI / 2); cx.fillStyle = FILL.circ; cx.beginPath(); cx.moveTo(-3.5, 5); cx.lineTo(3.5, 5); cx.lineTo(0, 15 + Math.sin(real * 40) * 3); cx.fill(); cx.fillStyle = FILL.tri; path(cx, 'tri', 0, 0, 7.5); cx.fill(); cx.restore(); }
    else if (h.t === 'blizzard') { cx.fillStyle = FILL.dia; path(cx, 'blizzard', x, y, 9); cx.fill(); cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(x, y, 3.5, 0, TAU); cx.fill(); }
    else if (Myth.on && h.t === 'tri') { // a small flying trident
      cx.save(); cx.translate(x, y); cx.rotate(Math.atan2(ty - a.y, tx - a.x) + Math.PI / 2); cx.strokeStyle = FILL.tri; cx.lineWidth = 2.4; cx.lineCap = 'round';
      cx.beginPath(); cx.moveTo(0, 9); cx.lineTo(0, -7); cx.moveTo(-5, -6); cx.quadraticCurveTo(-5, 0, 0, 0); cx.quadraticCurveTo(5, 0, 5, -6); cx.stroke();
      cx.fillStyle = FILL.tri; for (const px of [-5, 0, 5]) { cx.beginPath(); cx.moveTo(px - 2, px ? -5 : -6); cx.lineTo(px, px ? -10 : -12); cx.lineTo(px + 2, px ? -5 : -6); cx.fill(); }
      cx.restore(); cx.lineCap = 'butt';
    }
    else if (Myth.on && h.t === 'circ') { // a spinning chakra
      cx.save(); cx.translate(x, y); cx.rotate(calm ? 0 : real * 14); cx.fillStyle = FILL.circ;
      cx.beginPath(); for (let i = 0; i < 24; i++) { const q = i % 2 ? 6.5 : 9.5, ang = i * TAU / 24; cx.lineTo(Math.cos(ang) * q, Math.sin(ang) * q); } cx.closePath(); cx.fill();
      cx.fillStyle = '#FFF3D0'; cx.beginPath(); cx.arc(0, 0, 3, 0, TAU); cx.fill(); cx.restore();
    }
    else { cx.beginPath(); cx.arc(x, y, big ? 8 : 5, 0, TAU); cx.fill(); }
    cx.restore();
  }
}

function shop(held) {
  const mid = L.shopY + L.stackH / 2, sell = held && held.src.cell !== undefined;
  if (s.ch) {
    const t = s.ch.target;
    words(`You: ${tally(s.ch.waves * 100)}`, L.sc, mid - (t ? 11 : 0), 18);
    if (t) words(`Friend: ${tally(t)}`, L.sc, mid + 13, 14, SOFT, 'center', 600);
    return;
  }
  if (shopOut > 0.01) {
    cx.globalAlpha = shopOut;
    words(`Wave earnings ${fmt(battle ? battle.earned : 0)}`, L.sc, mid + (1 - shopOut) * 20, 18, SOFT);
    cx.globalAlpha = 1;
  }
  const w = cardW();
  s.offers.forEach((o, i) => {
    let c = cards[i];
    if (!c || c.o !== o) c = cards[i] = { o, at: real + (cards.fresh ? i * 0.07 : 0.05), up: 0 };
    const q = calm ? 1 : (real - c.at) * 3.4, k = outBack(q); if (q <= 0) return;
    const can = s.energy >= Core.priceOf(s, o.l), sel = picked && picked.offer === i, gone = held && held.src.offer === i;
    c.up += ((sel ? 1 : 0) - c.up) * 0.25;
    const x = cardX(i) + w / 2, y = cardY(i) + (1 - k) * 70 + shopOut * (L.shopH + 40 + i * 14) - c.up * 8;
    cx.save(); cx.globalAlpha = clamp(q * 2, 0, 1) * (1 - Math.max(shopOut, sellT) ); cx.translate(x, y); cx.rotate((1 - k) * 0.12 * (i % 2 ? 1 : -1)); cx.scale(0.9 + k * 0.1, 0.9 + k * 0.1);
    box(-w / 2, -L.shopH / 2, w, L.shopH, 16, CARD);
    if (sel) { cx.lineWidth = 3; cx.strokeStyle = INK; cx.beginPath(); cx.roundRect(-w / 2 + 1.5, -L.shopH / 2 + 1.5, w - 3, L.shopH - 3, 15); cx.stroke(); }
    const base = cx.globalAlpha;
    if (!gone) { cx.globalAlpha = base * (can ? 1 : 0.35); pose(o, -w * (w < 100 ? 0.27 : 0.2), 0, w < 100 ? 13 : 14, { sx: 1 + c.up * 0.12, rot: calm ? 0 : Math.sin(real * 8) * 0.06 * c.up }); }
    cx.globalAlpha = base; words(fmt(Core.priceOf(s, o.l)), w * 0.19, 1, w < 100 ? 13.5 : 17, can ? INK : SOFT);
    cx.restore();
  });
  cards.length = s.offers.length; cards.fresh = false;
  if (sellT > 0.01) {
    const over = sell && sellOver(held), g = over ? 4 : 0, sx = L.wide ? W + 12 : 12, sw = L.wide ? L.panel - 24 : W - 24;
    cx.globalAlpha = sellT; box(sx - g, L.shopY - g, sw + g * 2, L.stackH + g * 2, 16, over ? INK : MUTE);
    if (sell) words(L.wide ? `Sell for ${fmt(Core.sellValue(held.piece, s))}` : `Drop here to sell for ${fmt(Core.sellValue(held.piece, s))}`, L.sc, mid, 17, over ? ON : INK);
    cx.globalAlpha = 1;
  }
}

/* ---------- effects ---------- */
const later = (t, f) => timers.push({ t, f });
function burst(x, y, c, n, force = 1) {
  if (calm) n = Math.ceil(n / 3);
  for (let i = 0; i < n && parts.length < 240; i++) { const a = Math.random() * TAU, v = (40 + Math.random() * 170) * force; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2 + Math.random() * 4, t: 1, c, g: 0 }); }
}
// Mythic: celebrations throw marigold petals, and destroyed enemies leave a puff of smoke.
const MARIGOLD = ['#F28C1C', '#FFB627', '#E8541C', '#FFD166', '#C2185B'];
function petalRain(n) {
  if (calm) n = Math.ceil(n / 4);
  for (let i = 0; i < n && parts.length < 300; i++) parts.push({ x: Math.random() * W, y: L.top - 30 + Math.random() * L.fh * 0.6, vx: (Math.random() - 0.5) * 40, vy: 70 + Math.random() * 50, r: 4 + Math.random() * 3, t: 1.6 + Math.random() * 0.8, c: MARIGOLD[i % MARIGOLD.length], n: 2, a: Math.random() * TAU, va: (Math.random() - 0.5) * 5, g: 60, kind: 'petal' });
}
function shards(x, y, n, force, colours) {
  if (Myth.on) {
    if (colours.length === 1 && colours[0] === INK) { // a destroyed enemy
      for (let i = 0; i < Math.min(n, 3) && parts.length < 300; i++) parts.push({ x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 10, vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 30, r: 5 + Math.random() * 4, t: 1, c: '#4A3A55', g: 0, kind: 'smoke' });
      return;
    }
    if (calm) n = Math.ceil(n / 4);
    const pal = colours.length >= 4 ? MARIGOLD : colours;
    for (let i = 0; i < n && parts.length < 300; i++) { const a = Math.random() * TAU, v = (50 + Math.random() * 160) * force; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90 * force, r: 3.5 + Math.random() * 3.5, t: 1.1 + Math.random() * 0.5, c: pal[i % pal.length], n: 2, a, va: (Math.random() - 0.5) * 9, g: 240, kind: 'petal' }); }
    return;
  }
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
      if (v.triple) { const a = cellAt(v.i); rings.push({ x: a.x, y: a.y, r: 40, t: 1, c: FILL[v.t], w: 8 }); kicked(v.i, 6); }
      const tier = tierOf(s.board[v.i]), pw = 1 + tier * 0.22;
      if (tier >= 2 && !calm && real - (flashAt[v.i] || 0) > 0.3) { flashAt[v.i] = real; const a = cellAt(v.i); rings.push({ x: a.x, y: a.y - L.s * 0.3, r: 12 + tier * 6, t: 0.55, c: FILL[v.t], w: 1.5 + tier }); }
      if (v.t === 'dia' && v.f !== 'c') {
        const a = cellAt(v.i), col = v.i % COLS; beams.push({ x: a.x, y: a.y - L.s * 0.3, t: 1, w: (v.f === 'a' ? 1.5 : 1) * (v.triple ? 2.2 : 1) * pw });
        if (v.f === 'b') for (const q of [col - 1, col + 1]) if (q >= 0 && q < COLS) beams.push({ x: laneX(q), y: L.wall, t: 0.8, w: 0.5 });
      }
      if (v.t === 'tri' && v.f === 'a') { const a = cellAt(v.i); beams.push({ x: a.x, y: a.y - L.s * 0.3, top: y, t: 0.9, w: 0.5, c: FILL.tri }); kicked(v.i, 5); }
      if (real - lastShot > 0.07) { lastShot = real; sfx('shot', v.t); }
    } else if (v.k === 'blast') { const bx = laneX(v.x); rings.push({ x: bx, y: foeY(v.p), r: L.pw * (v.f === 'a' ? 2.2 : v.f === 'blizzard' ? 1.5 : 1.1), t: 1, c: v.f === 'blizzard' ? FILL.dia : v.f === 'rocket' ? FILL.tri : FILL.circ, w: v.f === 'rocket' ? 11 : 8 }); burst(bx, foeY(v.p), FILL.circ, 5);
      if (v.f === 'blizzard') shards(bx, foeY(v.p), 7, 1, ['#BFD8FF', '#fff', FILL.dia]); if (v.f === 'rocket') shards(bx, foeY(v.p), 6, 1, [FILL.tri, FILL.circ]); }
    else if (v.k === 'hit') { if (!v.burn) v.e.sq = 1; if (v.crit) labels.push({ x, y: y - 14, s: 'x3', t: 0.8, c: FILL.tri, z: 20 }); }
    else if (v.k === 'block') { v.e.guard = 1; burst(x, y - 20, SOFT, 2); if (real - lastShot > 0.05) { lastShot = real; tone(1300, 0.05, 'square', 0.02, 900); } }
    else if (v.k === 'unshield') { shards(x, y, 26, 1.3, [SOFT, INK]); rings.push({ x, y, r: 70, t: 1, c: SOFT, w: 8 }); labels.push({ x: clamp(x, 80, W - 80), y: y < L.top + 80 ? y + 56 : y - 44, s: 'Shield broken', t: 1.2, c: INK, z: 19 }); tone(900, 0.3, 'triangle', 0.12, 200); buzz(25); }
    else if (v.k === 'shield') { v.e.guard = 1; rings.push({ x, y, r: 60, t: 1, c: SOFT, w: 8 }); labels.push({ x: clamp(x, 70, W - 70), y: y < L.top + 80 ? y + 56 : y - 44, s: 'Shield up', t: 1.2, c: INK, z: 19 }); tone(300, 0.3, 'triangle', 0.1, 700); }
    else if (v.k === 'cleave') { shake = 8; shards(x, y, 26, 1.4, [INK, FILL.tri]); beams.push({ x, y: y + 40, top: y - 40, t: 1, c: FILL.tri }); labels.push({ x: clamp(x, 60, W - 60), y: y < L.top + 80 ? y + 56 : y - 44, s: 'Split!', t: 1.2, c: INK, z: 22 }); tone(500, 0.25, 'sawtooth', 0.08, 120); buzz(30); }
    else if (v.k === 'surge') { shake = Math.max(shake, 6); for (let c = 0; c < COLS; c++) spawnFx('bolt', 0.3, { pts: crooked(laneX(c), L.top, laneX(c), L.wall - 30, 12), c: SOFT, w: 2.5 }); labels.push({ x: clamp(x, 80, W - 80), y: y < L.top + 80 ? y + 60 : y - 48, s: 'Surge!', t: 1.2, c: INK, z: 22 }); tone(110, 0.5, 'sawtooth', 0.1, 260); }
    else if (v.k === 'shift') { rings.push({ x, y, r: 70, t: 1, c: FILL[v.t], w: 9 }); labels.push({ x: clamp(x, 90, W - 90), y: y < L.top + 80 ? y + 60 : y - 48, s: `Resists ${Core.TYPES[v.t].name.toLowerCase()}s`, t: 1.6, c: INK, z: 19 }); tone(700, 0.25, 'triangle', 0.08, 350); }
    else if (v.k === 'call') { v.e.sq = 1; rings.push({ x, y, r: L.pw * 1.3, t: 1, c: INK, w: 7 }); tone(200, 0.25, 'triangle', 0.1, 420); }
    else if (v.k === 'freeze') { rings.push({ x, y, r: 26, t: 1, c: FILL.dia, w: 6 }); burst(x, y, '#BFD8FF', 5); }
    else if (v.k === 'heal') { rings.push({ x, y, r: 46, t: 1, c: FILL.sq, w: 6 }); for (const q of v.who) labels.push({ x: foeX(q) + 14, y: foeY(q.p) - 12, s: '+', t: 0.9, c: FILL.sq, z: 24 }); tone(620, 0.12, 'sine', 0.04, 830); }
    else if (v.k === 'jam') {
      v.e.sq = 1;
      for (const i of v.cells) { const a = cellAt(i); kicked(i, 4); beams.push({ x: a.x, y: v.all ? L.by + Core.rowsOf(s) * L.p : a.y, top: y, t: 1, c: INK, w: v.all ? 2.2 : 0.8 }); if (v.all) break; }
      if (v.all) for (const i of v.cells) kicked(i, 4);
      if (v.cells.length) { tone(v.all ? 160 : 260, 0.28, 'square', 0.04, 70); if (v.all) buzz(20); }
    }
    else if (v.k === 'zap') { const a = cellAt(v.i); for (const q of v.who) { const u = foeX(q), w = foeY(q.p); spawnFx('bolt', 0.26, { pts: crooked(a.x, a.y - L.s * 0.3, u, w), c: FILL.dia, w: (v.triple ? 5 : 2.6) * (1 + tierOf(s.board[v.i]) * 0.22) }); burst(u, w, FILL.dia, 3); } }
    else if (v.k === 'bounce') spawnFx('streak', 0.22, { x: foeX(v.from), y: foeY(v.from.p), u: x, v: y, c: FILL.tri });
    else if (v.k === 'cluster') for (const q of v.who) spawnFx('bomb', 0.28, { x: foeX(v.from), y: foeY(v.from.p), u: foeX(q), v: foeY(q.p), c: FILL.circ });
    else if (v.k === 'pull') spawnFx('swirl', 0.5, { x: laneX(v.x), y: foeY(v.p), r: L.pw * 1.2, c: FILL.circ });
    else if (v.k === 'nova') { const u = laneX(v.x), w = foeY(v.p); shake = Math.max(shake, 7); glare = Math.max(glare, 0.28); for (let i = 0; i < 3; i++) rings.push({ x: u, y: w, r: 330 - i * 90, t: 1, c: i % 2 ? FILL.tri : FILL.circ, w: 15 - i * 3 }); shards(u, w, 20, 1.6, [FILL.circ, FILL.tri]); tone(130, 0.4, 'sine', 0.14, 45); }
    else if (v.k === 'leap') { v.e.leapT = 1; v.e.sq = 0.7; rings.push({ x, y: y + 8, r: 20, t: 0.8, c: INK, w: 4 }); }
    else if (v.k === 'fade') { if (v.e.faded) rings.push({ x, y, r: 26, t: 0.8, c: SOFT, w: 4 }); }
    else if (v.k === 'bless') { rings.push({ x, y, r: L.pw * 1.1, t: 1, c: SOFT, w: 6 }); for (const q of v.who) q.guard = 1; tone(560, 0.14, 'sine', 0.04, 760); }
    else if (v.k === 'pop') { v.e.guard = 1; shards(x, y, 5, 0.7, [SOFT, INK]); tone(980, 0.07, 'triangle', 0.04, 500); }
    else if (v.k === 'shell') { v.e.sq = 1; wall.hit = 1; shake = Math.max(shake, 5); spawnFx('bomb', 0.24, { x, y: y + 12, u: x, v: L.wall, c: FILL.tri }); labels.push({ x, y: L.wall - 18, s: `-${v.n || v.e.leak}`, t: 1, c: '#E0482F', z: 20 }); tone(150, 0.2, 'square', 0.06, 70); }
    else if (v.k === 'lay') { vis[v.i].vy += 70; kicked(v.i, 3); }
    else if (v.k === 'boom') {
      const u = laneX(v.col), w = foeY(v.p), big = v.f === 'a';
      const bang = n => { rings.push({ x: u, y: w, r: big ? L.pw * 1.7 : L.pw * 0.85, t: 1, c: FILL.pent, w: big ? 12 : 8 }); shards(u, w, (big ? 14 : 7) / n, big ? 1.4 : 1, [FILL.pent, INK]); burst(u, w, FILL.circ, 5); if (real - lastShot > 0.05) { lastShot = real; tone(big ? 95 : 140, big ? 0.3 : 0.18, 'sine', 0.1, 45); } };
      bang(1); if (v.twice) later(0.14, () => bang(2)); if (big) shake = Math.max(shake, 4);
    }
    else if (v.k === 'laser') {
      const a = cellAt(v.i); let f = fx.find(q => q.k === 'laser' && q.i === v.i); if (!f) { f = { k: 'laser', i: v.i, life: 0.34 }; fx.push(f); }
      Object.assign(f, { age: 0, e: v.e, hot: v.hot, x: a.x, y: a.y - L.s * 0.3 }); kicked(v.i, 0.6); if (real - lastShot > 0.09) { lastShot = real; tone(260 + v.hot * 130, 0.1, 'sawtooth', 0.018, 240 + v.hot * 130); }
    }
    else if (v.k === 'shatter') { shards(x, y, 12, 1.2, [FILL.dia, '#BFD8FF', '#fff']); rings.push({ x, y, r: 48, t: 1, c: FILL.dia, w: 7 }); }
    else if (v.k === 'zero') { const cols = new Set(v.who.map(q => q.col)); for (const q of cols) spawnFx('ice', 1, { x: laneX(q) }); tone(1500, 0.4, 'sine', 0.05, 500); }
    else if (v.k === 'thunder') { glare = calm ? 0 : 0.5; shake = Math.max(shake, 8); for (const q of v.who) spawnFx('bolt', 0.42, { pts: crooked(foeX(q) + 30, L.top, foeX(q), foeY(q.p), 20), c: FILL.hex, w: 4.5 }); tone(95, 0.6, 'sawtooth', 0.12, 40); buzz(30); }
    else if (v.k === 'meteor') spawnFx('meteor', 0.95, { x: laneX(v.col), y: foeY(v.p) });
    else if (v.k === 'ward') { spawnFx('dome', 0.8, {}); shake = Math.max(shake, 6); labels.push({ x: clamp(x, 80, W - 80), y: L.wall - 70, s: 'Thrown back!', t: 1.3, c: INK, z: 21 }); tone(330, 0.4, 'triangle', 0.13, 880); buzz(30); }
    else if (v.k === 'patch') { wall.hit = 0; labels.push({ x: W / 2, y: L.wall - 14, s: '+1 wall', t: 1, c: FILL.sq, z: 17 }); tone(660, 0.14, 'triangle', 0.05, 880); }
    else if (v.k === 'star') { say(Myth.words('Golden star!'), 'Catch it', INK, 1.1); banner.at = 0.76; [784, 988, 1319].forEach((f, i) => tone(f, 0.16, 'triangle', 0.1, f, i * 0.07)); buzz(20); }
    else if (v.k === 'escape') { labels.push({ x: clamp(x, 60, W - 60), y, s: 'Got away', t: 1.2, c: SOFT, z: 19 }); tone(400, 0.3, 'triangle', 0.07, 220); }
    else if (v.k === 'kill') {
      if (v.e.k === 'gold') {
        say('Star caught!', `+${fmt(v.gain)} energy  +2 shards`, INK, 1.5); shards(x, y, 46, 1.7, [FILL.circ, '#FFE3A0', INK]); rings.push({ x, y, r: 120, t: 1, c: FILL.circ, w: 11 });
        fly(x, y, 14); later(0.2, () => fly(x, y, 2, true)); $('shards').textContent = fmt(s.shards); [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.3, 'triangle', 0.12, f, i * 0.08)); buzz([20, 30, 50]);
      }
      const boss = v.e.k === 'boss';
      streak = v.run; // the rules count it, so the number on screen matches the achievement
      streakPop.n = streak; streakPop.t = 1.4; streakPop.b = 1;
      if (v.lucky) { labels.push({ x, y: y - 16, s: 'Jackpot x3', t: 1.1, c: INK, z: 17 }); fly(x, y, 5); }
      corpses.push({ k: lookOf(v.e), x, y, r: boss ? 17 : 12, t: 1 });
      shards(x, y, boss ? 60 : 5, boss ? 2 : 0.8, boss ? [INK, ...KINDS.map(k => FILL[k])] : [INK]);
      rings.push({ x, y, r: boss ? 170 : 24, t: 1, c: INK, w: boss ? 12 : 4 });
      if (v.gain) fly(x, y, boss ? 14 : v.e.k === 'tank' ? 3 : 1);
      for (let i = 0; i < Core.rowsOf(s) * COLS; i++) if (s.board[i] && s.board[i].t === 'sq') kicked(i, 2.5);
      if (boss) { shake = 13; slow = 1; sfx('bossDown'); buzz([30, 40, 60]); }
      else { const f = 262 * 2 ** (CHIME[Math.min(streak - 1, CHIME.length - 1)] / 12); sfx('pop', f); }
    } else if (v.k === 'spike') {
      const sx = laneX(v.col); for (let i = 0; i < 5; i++) shards(sx, L.wall - i * L.fh / 6, 3, 0.9, [FILL.tri]); tone(700, 0.12, 'sawtooth', 0.05, 250);
    } else if (v.k === 'leak') {
      shake = Math.max(shake, 9); wall.hit = 1; burst(x, L.wall, FILL.tri, 16, 1.2); rings.push({ x, y: L.wall, r: 60, t: 1, c: FILL.tri, w: 7 });
      labels.push({ x, y: L.wall - 20, s: v.e.k === 'boss' ? 'Breach!' : `-${v.e.leak}`, t: 1, c: '#E0482F', z: 22 }); sfx('leak'); buzz(40);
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
  const reach = !p ? -1 : p.t === 'circ' ? (Core.form(p) === 'a' ? 2 : 1) : p.t === 'dia' ? ({ b: 1, c: COLS }[Core.form(p)] || 0) : p.t === 'tri' ? (Core.form(p) === 'c' ? 1 : 0) : p.t === 'pent' ? (Core.form(p) === 'a' ? 1 : 0) : p.t === 'rocket' || p.t === 'blizzard' ? 1 : p.t === 'laser' || p.t === 'launcher' ? 0 : -1;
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
  for (const p of parts) {
    p.t -= dt * (p.kind === 'petal' ? 0.9 : 1.9); p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'petal') { p.a += p.va * dt; const d = Math.exp(-2.4 * dt); p.vx = p.vx * d + Math.sin(real * 3 + p.r * 7) * 22 * dt; p.vy = Math.min(p.vy * d + 90 * dt, 150); } // petals drift down and sway
    else if (p.n) p.a += p.va * dt; else { const d = Math.exp(-3.2 * dt); p.vx *= d; p.vy *= d; }
  }
  for (const b of beams) b.t -= dt * 5;
  for (const r of rings) r.t -= dt * 2.8;
  for (const c of corpses) c.t -= dt * 5.5;
  for (const l of labels) { l.t -= dt * 1.1; l.y -= dt * 34 * l.t; }
  for (const f of fx) f.age += dt; fx = fx.filter(f => f.age < f.life); glare = Math.max(0, glare - dt * 2.6);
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
      e.age = (e.age || 0) + go; e.sq = ease(e.sq || 0, 0, 13, dt); e.guard = ease(e.guard || 0, 0, 12, dt); e.leapT = Math.max(0, (e.leapT || 0) - dt * 3.2); e.ice = ease(e.ice || 0, e.slowT > 0 ? 1 : 0, 10, dt);
      e.lag = Math.max(e.hp / e.max, ease(e.lag === undefined ? 1 : e.lag, e.hp / e.max, 5, dt));
    }
    events();
    if (battle.over) finale();
  }
  document.body.classList.toggle('scene', !!evo); // clears the tips and buttons away while a shape evolves
  if (evo) evolveScene(dt);
  moveHand(dt);
  motion(dt);
}

// The result is saved at once; the celebration plays before the next screen appears.
function finale() {
  const o = battle.over, mine = battle, saved = store();
  if (o.win) {
    const ahead = s.ch && s.ch.target && s.ch.waves * 100 > s.ch.target;
    for (let i = 0; i < Core.rowsOf(s) * COLS; i++) if (s.board[i]) later((i % COLS) * 0.06 + Math.floor(i / COLS) * 0.04 + 0.1, () => { vis[i].vy -= calm ? 0 : 330; kicked(i, -3); });
    say(o.boss ? 'Boss down' : 'Wave cleared', s.ch ? `${tally(s.ch.waves * 100)} held${ahead ? ". You're ahead!" : ''}` : `+${fmt(o.earned)} energy${o.shards ? `  +${o.shards} shard${o.shards > 1 ? 's' : ''}` : ''}`, o.boss ? FILL.hex : GOOD, o.boss ? 1.7 : 1.25);
    const shown = banner;
    if (!s.ch) saved.then(ok => { if (ok) shown.sub += '  ·  Saved'; else toast("Couldn't save. This browser is blocking storage."); });
    Snd.mode('off'); sfx('clear', o.boss);
    if (o.shards) later(0.35, () => fly(W / 2, L.top + L.fh * 0.42, Math.min(o.shards, 12), true));
    if (Myth.on) { petalRain(o.boss ? 90 : 40); if (o.boss) later(0.5, () => petalRain(50)); }
    if (o.boss) for (let i = 0; i < 4; i++) later(0.15 + i * 0.2, () => shards(60 + i * 93, L.top + 80 + (i % 2) * 60, 22, 1.4, KINDS.map(k => FILL[k])));
  } else {
    shake = 16; say('The wall fell', '', '#B3261E', 1.1); Snd.mode('off'); sfx('lose'); buzz([50, 50, 90]);
    for (let c = 0; c < COLS; c++) shards(laneX(c), L.wall, 8, 1, [INK, LINE]);
    for (let i = 0; i < Core.rowsOf(s) * COLS; i++) { vis[i].vy += 160 + Math.random() * 160; vis[i].vx += (Math.random() - 0.5) * 260; }
  }
  later(o.win ? (o.boss ? 1.6 : 0.75) : 1.1, () => { if (battle === mine) endBattle(); });
}

/* ---------- actions ---------- */
const pieceOf = src => src.offer !== undefined ? s.offers[src.offer] : s.board[src.cell];
function tryDrop(src, cell, from, plain) {
  if (!plain && src.cell !== undefined && src.cell !== cell && Core.fusionOf(s.board[src.cell], s.board[cell])) { if (from) Object.assign(vis[src.cell], from); picked = null; refresh(); return askFuse(src.cell, cell); }
  const was = { ...pieceOf(src) }, there = s.board[cell] && { ...s.board[cell] }, best = Math.max(0, ...s.board.map(p => p ? p.l : 0));
  if (!from) from = src.cell !== undefined ? { x: vis[src.cell].x, y: vis[src.cell].y } : { x: cardX(src.offer) + cardW() / 2, y: cardY(src.offer) };
  const r = Core.drop(s, src, cell), v = vis[cell];
  picked = null;
  if (r === 'poor') { toast('Not enough energy yet'); sfx('deny'); }
  else if (r === 'full') { toast('That spot is taken. Only a matching shape and level can merge there.'); kicked(cell, 5); sfx('deny'); }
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
        shards(x, y, 24, 1.3, KINDS.map(k => FILL[k])); shake = 4;
      } else if (chain > 1) labels.push({ x, y: y - L.s * 0.7, s: `Chain x${chain}`, t: 1.1, c: FILL[was.t], z: 19 });
      if (Core.refundOf(s, cell, was.l)) fly(x, y, 4);
      if (l % Core.EVOLVE === 0) later(0.6, () => { if (!battle && !drag && $('modal').hidden && Core.canEvolve(s.board[cell])) askForm(cell); });
      sfx('merge', f, l > best && l > 2); buzz([10, 20, 14]);
    });
    store();
  } else if (r) {
    if (r === 'place' || r === 'swap') {
      const old = { x: v.x, y: v.y };
      vis[cell] = { ...rest(), ...from, s: 1.15 };
      if (src.cell !== undefined) vis[src.cell] = r === 'swap' ? { ...rest(), ...old, s: 1 } : rest();
      later(0.09, () => { vis[cell].vq += calm ? 0 : 5; }); sfx('place'); buzz(8); store();
    }
  }
  refresh();
}
function describe(p, cell) {
  const T = Core.TYPES[p.t], F = p.f && Core.powersOf(p)[0], more = Core.powersOf(p).slice(1).map(q => q.name).join(', ');
  let n = '';
  if (T.dmg) n = cell !== undefined ? `${fmt(Core.damage(s, cell))} damage, ${+Core.rateOf(s, p, cell).toFixed(1)} ${p.t === 'pent' || p.t === 'launcher' ? 'mines' : 'hits'} a second.` : '';
  if (p.t === 'dia') n += ` Slows by ${Math.round(Core.slowOf(p) * 100)}%.`;
  if (p.t === 'bank') n = `Energy earned +${Math.round(Core.earnOf(p) * 100)}%. Shapes beside it deal +${Math.round(Core.ampOf(p) * 100)}% damage.`;
  if (p.t === 'sq') n = `Energy earned +${Math.round(Core.earnOf(p) * 100)}%.`;
  if (p.t === 'hex') n = `Shapes beside it deal +${Math.round(Core.ampOf(p) * 100)}% damage.`;
  if (Core.fused(p)) return `<b>${T.name}, level ${p.l}.</b> ${T.text} ${n} <b>Merge it with another ${T.name.toLowerCase()}, or a ${T.from.map(k => Core.TYPES[k].name.toLowerCase()).join(' or ')}, of the same level.</b>`;
  const mates = p.l >= 30 && Object.values(Core.TYPES).filter(q => q.from && q.from.includes(p.t)).map(q => `${Core.TYPES[q.from.find(k => k !== p.t)].name.toLowerCase()} (${q.name})`);
  if (mates && mates.length) n += Core.stage(p) >= Core.STAGES && p.l < 50 ? ` <b>Fully evolved: can fuse with a level ${p.l} fully evolved ${mates.join(', ')}.</b>` : ` <b>After its last evolution at level 40, it can fuse with a ${mates.join(', ')}.</b>`;
  if (more) n += ` <b>Plus: ${more}.</b>`;
  if (Core.canEvolve(p)) n += ' <b>Ready to evolve.</b>';
  else if (Core.stage(p) < Core.STAGES) n += ` <b>Evolves at level ${(Core.stage(p) + 1) * Core.EVOLVE}.</b>`;
  return `<b>${(F || T).name}, level ${p.l}.</b> ${(F || T).text} ${n}`;
}
/* ---------- first steps: a moving hand shows what to do until the first wave is won ---------- */
function nextStep() {
  if (!ready || s.top || s.ch || battle || evo || !$('modal').hidden) return null;
  const on = s.board.map((p, i) => p && i).filter(i => i !== null && i !== false && s.board[i]), load = Array(COLS).fill(0);
  for (const e of Core.wave(s.w)) load[e.col]++;
  const free = () => load.map((n, c) => [n, c]).filter(([n, c]) => n && !on.some(i => i % COLS === c)).sort((a, b) => b[0] - a[0]).map(q => q[1])[0];
  const buy = f => s.offers.findIndex(o => o && s.energy >= Core.priceOf(s, o.l) && f(o));
  if (!on.length) { const i = buy(o => o.t === 'tri'); if (i >= 0) return { from: i, to: free(), say: 'Drag a shape onto the board.' }; }
  if (on.length && !s.merges) for (const cell of on) { const i = buy(o => Core.same(o, s.board[cell])); if (i >= 0) return { from: i, to: cell, say: 'Now drop its twin on top to make it stronger.' }; }
  if (on.length === 1 && free() !== undefined) { const i = buy(() => true); if (i >= 0) return { from: i, to: free(), say: 'Enemies come down these columns. Guard another one.' }; }
  return on.length ? { tap: 'fightBtn', say: 'Ready. Press Fight.' } : null;
}
let handT = 0, handKey = '', step = null;
function moveHand(dt) {
  step = nextStep(); const hand = $('hand'), key = step ? `${step.tap || step.from}-${step.to}-${step.say}` : '';
  if (key !== handKey) { handKey = key; handT = 0; refresh(); }
  if (!step || drag && drag.moved || picked) { hand.style.opacity = 0; handT = 0; return; }
  handT += dt; const q = handT % 2.1 / 2.1; let x, y, show = 1, press = 0;
  if (step.tap) {
    const b = $(step.tap).getBoundingClientRect(), o = cv.getBoundingClientRect();
    x = (b.left + b.width / 2 - o.left) / L.css; y = (b.top + b.height / 2 - o.top) / L.css; press = Math.max(0, Math.sin(handT * 5)); show = clamp(handT * 4, 0, 1);
  } else {
    const a = { x: cardX(step.from) + cardW() * 0.3, y: cardY(step.from) }, b = cellAt(step.to), k = clamp((q - 0.2) / 0.45, 0, 1), m = k * k * (3 - 2 * k);
    x = a.x + (b.x - a.x) * m; y = a.y + (b.y - a.y) * m - Math.sin(m * Math.PI) * 14;
    show = clamp(q / 0.1, 0, 1) * clamp((0.95 - q) / 0.12, 0, 1); press = q > 0.12 && q < 0.72 ? 1 : 0;
    step.ghost = press && q > 0.18 ? { x, y: y - 4, a: show * 0.6 } : null;
  }
  hand.style.opacity = show; hand.style.transform = `translate(${x * L.css - 12}px, ${y * L.css - 4}px) scale(${1 - press * 0.14})`;
}
// Buttons stay away until they are useful, then introduce themselves once.
const LESSONS = [
  { id: 'reroll', btn: 'rerollBtn', when: () => s.top >= 2, say: 'New: swap the shapes on offer.' },
  { id: 'up', btn: 'upBtn', when: () => s.top >= 3 || s.up.core + s.up.power > 0, say: 'New: spend shards on lasting upgrades.' },
];
function reveal() {
  let talk = null;
  for (const q of LESSONS) { const open = s.ch || q.when(); $(q.btn).hidden = !open; if (open && !s.ch && !battle && !talk && s.top < 8 && !(s.taught || []).includes(q.id)) talk = q; }
  const box = $('coach'); box.hidden = !talk || !$('modal').hidden; if (!talk) return;
  if (box.dataset.id !== talk.id) later(5, () => { if (box.dataset.id === talk.id) { learnt(talk.id); refresh(); } }); // steps aside by itself
  box.textContent = talk.say; box.className = talk.btn === 'upBtn' ? 'left' : 'right'; box.dataset.id = talk.id;
}
function learnt(id) { if (!(s.taught || []).includes(id)) { s.taught = [...(s.taught || []), id]; store(); } }

function tip() {
  if (step) return step.say;
  if (battle) return '';
  if (s.ch && !s.ch.waves) return 'Move the shapes however you like, then press Fight. The wall is not repaired between waves.';
  if (!s.stats.fused && !s.ch) {
    const on = s.board.filter(Boolean); let k = null, with_ = null; for (const a of on) for (const b of on) if (!k && (k = Core.fusionOf(a, b))) with_ = [a, b];
    if (k) return `Your level ${with_[0].l} ${with_.map(q => Core.TYPES[q.t].name.toLowerCase()).join(' and ')} can fuse. <b>Drop one on the other to make a ${Core.TYPES[k].name}.</b>`;
  }
  if (s.w % Core.WAVES === Core.WAVES - 1) { const B = Core.BOSSES[Core.bossOf(s.w)]; return `<b>${B.name}.</b> ${B.text}`; }
  if (s.ch) return '';
  if (s.w > 2) {
    const near = !s.stats.evolved && s.board.filter(Boolean).sort((a, b) => b.l - a.l)[0], k = Core.introduces(s.w)[0];
    if (near && near.l === Core.EVOLVE - 1) return `Your ${Core.TYPES[near.t].name.toLowerCase()} is level ${near.l}. <b>One more merge and it evolves.</b>`;
    return k ? `<b>New enemy: ${Core.ENEMIES[k].name}.</b> ${Core.ENEMIES[k].text}` : '';
  }
  if (!s.top) return '';
  if (s.top === 1) return 'Nice. Keep merging to build stronger shapes. At level 10, a shape evolves.';
  return '';
}
function refresh() {
  if (!battle && !s.offers.length) Core.fillOffers(s);
  $('shards').textContent = fmt(s.shards);
  $('sector').textContent = Core.sectorOf(s.w);
  const at = s.w % Core.WAVES;
  $('pips').innerHTML = Array.from({ length: Core.WAVES }, (_, i) => `<i class="${i < at ? 'done' : i === at ? 'now' : ''}"></i>`).join('');
  $('pips').setAttribute('aria-label', `Wave ${at + 1} of ${Core.WAVES}`);
  $('fightBtn').textContent = battle ? (speed === 1 ? 'Speed up' : 'Normal speed') : Core.perksOwed(s) ? 'Choose free perk' : at === Core.WAVES - 1 ? 'Fight boss' : 'Fight';
  $('rerollBtn').disabled = !!battle || s.energy < Core.rerollCost(s);
  const price = Core.rerollCost(s);
  $('rerollCost').textContent = price ? fmt(price) : 'Free';
  $('rerollBtn').setAttribute('aria-label', `Reroll shapes, ${price ? `${fmt(price)} energy` : 'free'}`);
  if (!battle) $('updateBtn').hidden = !newer; // never appears in the middle of a fight
  if (!battle) noticeMedals();
  reveal();
  $('upBtn').disabled = $('leaveBtn').disabled = !!battle;
  $('upDot').hidden = !!battle || !Object.entries(Core.UPGRADES).some(([k, u]) => s.up[k] < u.max && s.shards >= u.cost(s.up[k]));
  const p = picked && pieceOf(picked), t = p ? describe(p, picked.cell) : tip();
  if (t) $('info').innerHTML = t;
  $('info').classList.toggle('on', !!t);
}
function fight() {
  if (!ready || evo) return;
  wake();
  if (battle) { speed = speed === 1 ? 2.5 : 1; return refresh(); }
  if (Core.perksOwed(s)) return choosePerk();
  if (!s.board.some(p => p && Core.TYPES[p.t].dmg)) return toast('Put at least one attacking shape on the board first');
  if (!$('coach').hidden) learnt($('coach').dataset.id);
  store(); picked = drag = null; battle = Core.startBattle(s, s.ch ? Core.mulberry(s.w * 31 + 7) : Math.random); streak = 0;
  say(s.w % Core.WAVES === Core.WAVES - 1 ? Core.BOSSES[Core.bossOf(s.w)].name : `Wave ${s.w % Core.WAVES + 1}`, '', INK, 0.85);
  if (battle.warm > 1) later(0.5, () => labels.push({ x: W / 2, y: L.by - 34, s: `Warm-up +${Math.round((battle ? battle.warm - 1 : 0) * 100)}%`, t: 1.4, c: INK, z: 18 }));
  const big = s.w % Core.WAVES === Core.WAVES - 1; sfx('start', big); Snd.mode(big ? 'boss' : 'battle'); refresh();
}
function endBattle() {
  const o = battle.over; battle = null; Snd.mode('calm');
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
      <div class="stack"><button class="primary" data-do="close">Back to the board</button>${s.lost >= 3 && s.mode !== 'relaxed' ? '<button data-do="relax">Switch to Relaxed</button>' : ''}</div>`);
  }
}
function bossDown(o) {
  const T = o.unlock && Core.TYPES[o.unlock];
  show(`<h2>Sector ${Core.sectorOf(o.from)} cleared</h2><p>+${fmt(o.earned)} energy${o.shards ? ` and +${o.shards} shards` : ''}. Your wall is fully repaired.</p>
    ${T ? `<div class="guide"><canvas data-shape="${o.unlock}"></canvas><div><b>New shape: ${T.name}.</b> ${T.text}</div></div>` : ''}
    <div class="stack">${Core.perksOwed(s) ? '<button class="primary" data-do="choosePerk">Choose a free perk</button>' : `<button class="primary" data-do="close">Continue</button><button data-do="${Core.perkReady(s) ? 'choosePerk' : 'upgrades'}">${Core.perkReady(s) ? 'Buy a perk' : 'Spend shards'}</button>`}</div>`);
}

/* ---------- perks ---------- */
// Interface icons: one family, drawn on a 24 x 24 grid with the same line weight.
const GLYPH = {
  power: 'M20 4v4.2L9.6 18.6l-4.2-4.2L15.8 4zM4 13l7 7M6.6 17.4 3.5 20.5',
  bounty: 'M13 3 5 13.5h6L10.5 21 19 10.5h-6z',
  core: 'M4 5h16v14H4zM4 9.7h16M4 14.3h16M12 5v4.7M8.5 9.7v4.6M15.5 9.7v4.6M12 14.3V19',
  rows: 'M4 3.5h16v9H4zM4 8h16M9.3 3.5v9M14.7 3.5v9M12 15.5v6M9 18.5h6',
  cards: 'M8.5 7.5H20v13H8.5zM4.5 16.5v-13h11M14.2 11v6M11.2 14h6',
  crit: 'M3.5 9.5l6 6M9.5 9.5l-6 6M13.5 6.5h6.3l-3.7 4.4c2.5 0 4.2 1.4 4.2 3.4 0 2.1-1.7 3.4-3.9 3.4-1.6 0-2.8-.6-3.5-1.7',
  night: 'M20.5 14.3A8.6 8.6 0 1 1 9.7 3.5a6.9 6.9 0 0 0 10.8 10.8z',
  gem: 'M6.5 4h11L21.5 9.5 12 20.5 2.5 9.5zM2.5 9.5h19M9 9.5l3 11 3-11',
  close: 'M6 6l12 12M18 6 6 18',
  // achievements
  music: 'M9 17.500V6l10-2v11.500M9 17.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 15.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z',
  musicOff: 'M9 17.500V6l10-2v11.500M9 17.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 15.500a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM3.500 3.500l17 17',
  settings: 'M4 6.500h9M17 6.500h3M4 12h3M11 12h9M4 17.500h11M19 17.500h1M15 4.500v4M9 10v4M17 15.500v4',
  vibrate: 'M8.500 4h7v16h-7zM5 8.500v7M19 8.500v7M2.500 10.500v3M21.500 10.500v3',
  still: 'M3 12c2.200-4 3.800-4 6 0s3.800 4 6 0 3.800-4 6 0',
  palette: 'M12 20.500a8.500 8.500 0 1 1 8.500-8.500c0 2.500-1.800 3.300-3.600 3.300h-1.700a1.700 1.700 0 0 0-1.200 2.900c.7.800.3 2.300-2 2.300zM8 12.500v.01M9.800 8.500v.01M14.200 8.200v.01M17 11.500v.01',
  chart: 'M4 20h16M6.500 20v-6M12 20V5M17.500 20v-9.500',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  golds: 'M12 3.200l2.700 5.600 6.100.8-4.500 4.200 1.100 6.100L12 16.900l-5.400 3 1.100-6.100L3.200 9.600l6.100-.8zM12 9.500v3',
  trophy: 'M7.5 4h9v6.5a4.5 4.500 0 0 1-9 0zM7.500 5.500H4v1.700a3.500 3.500 0 0 0 3.600 3.500M16.500 5.500H20v1.700a3.500 3.500 0 0 1-3.600 3.500M12 15v5M8.500 20h7',
  waves: 'M6 21V4h12.5l-3.200 4.600 3.200 4.600H6',
  bosses: 'M4.800 19.500h14.400M4.800 16 3.500 7.500l5 4L12 5l3.500 6.500 5-4L19.200 16z',
  merges: 'M3 12h6.500M6.500 8.500 10 12l-3.500 3.500M21 12h-6.500M17.500 8.500 14 12l3.500 3.500',
  level: 'M5 12.500 12 6l7 6.500M5 19l7-6.500 7 6.500',
  evolved: 'M12 3l2 6.500 6.500 2-6.500 2-2 6.500-2-6.500-6.500-2 6.500-2z',
  kills: 'M20 4v4.200L9.600 18.600l-4.200-4.200L15.800 4zM4 13l7 7M6.600 17.400 3.500 20.500',
  clean: 'M12 3l7.500 2.800v5.700c0 4.600-3.200 7.900-7.500 9.500-4.300-1.600-7.500-4.900-7.500-9.500V5.800zM8.700 12l2.300 2.300 4.300-4.500',
  streak: 'M12.500 3c0 3.800 5 5.600 5 10.800a5.500 5.500 0 0 1-11 0c0-2 .9-3.400 2-4.600.2 1.500.9 2.400 2 2.700-.5-3.200.3-6.400 2-8.900z',
  perks: 'M12 3l8.500 5v8L12 21l-8.500-5V8zM12 8.500v7M8.500 12h7',
  pure: 'M12 4.500 20.500 19h-17z',
  few: 'M4 4h16v16H4zM8.500 8.500v.01M15.500 8.500v.01M12 12v.01M8.500 15.500v.01M15.500 15.500v.01',
  daily: 'M4 6.500h16V20H4zM4 10.500h16M8 3.500v5M16 3.500v5M8.500 15l2 2 4-4',
  duels: 'M21 3 10.500 13.500M21 3l-6.600 18-3.900-7.500L3 9.600z',
  fused: 'M8 15.500a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11zM16 19.500a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11z',
  // perks
  twin: 'M12 21v-7M12 14 5.5 4.5M12 14l6.5-9.5M5 9V4h4.6M19 9V4h-4.6',
  wide: 'M12 14.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM8 7.6a6.2 6.2 0 0 0 0 8.8M16 7.6a6.2 6.2 0 0 1 0 8.8M5 4.6a10.5 10.5 0 0 0 0 14.8M19 4.6a10.5 10.5 0 0 1 0 14.8',
  golden: 'M8.2 8.2h7.6v7.6H8.2zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3',
  refund: 'M9 5 4.5 9.5 9 14M4.5 9.5H15a4.7 4.7 0 0 1 0 9.4h-4.5',
  finisher: 'M12 3.5a7.6 7.6 0 0 0-4.6 13.6v3.4h9.2v-3.4A7.6 7.6 0 0 0 12 3.5zM9.2 11.6v.6M14.8 11.6v.6M10.6 20.5v-2.2M13.4 20.5v-2.2',
  lone: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z',
  flanks: 'M5 20V4.5M2.4 7.2 5 4.5l2.6 2.7M19 20V4.5M16.4 7.2 19 4.5l2.6 2.7M10 20v-5.5M14 20v-5.5',
  spikes: 'M3 20h18M4 20 6.7 9l2.6 11M9.3 20 12 9l2.7 11M14.7 20l2.6-11L20 20',
  mender: 'M13.6 4.2l6.2 6.2-2.8 2.8L10.8 7zM12.6 8.8 4 17.4 6.6 20l8.6-8.6',
  hunter: 'M12 18.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM12 2.5v5.5M12 16v5.5M2.5 12H8M16 12h5.5',
  freeroll: 'M20 11a8 8 0 0 0-14.3-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.3 4L20 15M20 20v-5h-5',
  chill: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.4 4.4 12 7l2.6-2.6M9.4 19.6 12 17l2.6 2.6',
  spectrum: 'M7.5 3.5 11 9.7H4zM17 9.7a3.1 3.1 0 1 0 0-6.2 3.1 3.1 0 0 0 0 6.2zM4.5 14.5h6v6h-6zM17 13.2l3.7 4.2-3.7 4.2-3.7-4.2z',
  bounce: 'M3 6l7 12 4.500-8L21 18M21 13v5h-5',
  far: 'M3 12h13M12 7.500 16.500 12 12 16.500M20.500 5v14',
  storm: 'M5 20V9M12 20V5M19 20V9M2.800 11.200 5 9l2.200 2.200M9.800 7.200 12 5l2.200 2.200M16.800 11.200 19 9l2.200 2.200',
  cluster: 'M12 9.500a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM5.500 20a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM18.500 20a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM10.300 9.400l-3.100 5.500M13.700 9.400l3.100 5.500',
  swirl: 'M12 12a1.800 1.800 0 0 1 3.500.5c0 2.200-2 3.700-4.200 3.500-3-.2-5-2.600-4.700-5.500C7 7.200 9.800 5 13 5.400c4 .4 6.800 3.600 6.600 7.600',
  nova: 'M12 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300 7 7M17 17l1.700 1.700M18.700 5.300 17 7M7 17l-1.700 1.700',
  zap: 'M4 4l6 5-3 2 7 5-3 1.500 9 4.500M14 3l-2 4M20 8l-4 1',
  burst: 'M12 3v5M12 16v5M3 12h5M16 12h5M5.500 5.500 9 9M15 15l3.500 3.500M18.500 5.500 15 9M9 15l-3.500 3.500',
  kin: 'M7.500 4l3.500 2v4l-3.500 2L4 10V6zM16.500 12l3.500 2v4l-3.500 2-3.500-2v-4zM10.500 10.500l3 3',
  thunder: 'M7 14.500a4 4 0 0 1 .3-8 5.500 5.500 0 0 1 10.400 1.300A3.500 3.500 0 0 1 17 14.500M12.800 11 9.500 16h4l-2.500 5',
  ward: 'M3.500 18a8.500 8.500 0 0 1 17 0M3 21h18M12 14.500V8M9.500 10.500 12 8l2.500 2.500',
  meteor: 'M9 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM13.500 10.500 20.500 3.500M10.500 7.500 14 4M16.500 13.500 20 10',
  rush: 'M13 5l7 7-7 7M6 5l7 7-7 7M2 9h3M2 15h3',
  stand: 'M12 20.500S4 15.500 4 9.700A4.200 4.200 0 0 1 12 8a4.200 4.200 0 0 1 8 1.700c0 5.800-8 10.800-8 10.800zM12.500 8.500l-2 3.500h3.500l-2 3.500',
  warm: 'M7 20h10M9 16.500c-2-3 1-4 0-7M13 16.500c-2-3 1-4 0-7M17 16.500c-2-3 1-4 0-7',
  patch: 'M9.500 4.500h5v5h5v5h-5v5h-5v-5h-5v-5h5z',
  squad: 'M12 4l3 5H9zM6 13l3 5H3zM18 13l3 5h-6z',
  // menu
  gauge: 'M4.500 17.500a8.500 8.500 0 1 1 15 0M12 14l4-5M12 14.500v.01',
  relaxed: 'M5 20v-5M12 20v-5M19 20v-5',
  normal: 'M5 20v-5M12 20V9.500M19 20v-5',
  hard: 'M5 20v-5M12 20V9.500M19 20V4',
  send: 'M21 3 10.5 13.5M21 3l-6.6 18-3.9-7.5L3 9.6z',
  star: 'M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.9l-5.4 3 1.1-6.1L3.2 9.6l6.1-.8z',
  book: 'M12 6.5C10 5 7 4.5 3.5 4.7v13.6c3.5-.2 6.500.3 8.500 1.800 2-1.500 5-2 8.500-1.800V4.700C17 4.500 14 5 12 6.500zM12 6.500v13.600',
  sound: 'M4 9.500h3.500L12 5.500v13l-4.500-4H4zM15.500 9.200a4 4 0 0 1 0 5.600M18 6.600a7.600 7.600 0 0 1 0 10.800',
  mute: 'M4 9.500h3.500L12 5.500v13l-4.500-4H4zM16 9.500l5 5M21 9.500l-5 5',
  install: 'M12 3.500v11.500M7.500 10.800 12 15.300l4.500-4.500M4.500 19.500h15',
  update: 'M20 11a8 8 0 0 0-14.3-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.3 4L20 15M20 20v-5h-5',
  trash: 'M4.500 6.500h15M9.500 6.500V4h5v2.500M6.500 6.500l1 14h9l1-14M10.300 10.500v6M13.700 10.500v6',
  home: 'M4 11l8-7 8 7v9.500h-5.500V14h-5v6.500H4z',
  legal: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5',
  tactics: 'M4 4h16v16H4zM4 12h16M12 4v16M4 4h8v8H4zM12 12h8v8h-8z',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.3-1 .9-1 1.700M12 17h.01',
  go: 'M9.500 5.500l6.500 6.500-6.500 6.500',
};
const glyph = k => `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPH[k]}"/></svg>`;
// The same header for every sheet: title, a short line, an optional extra, and a close button.
const bar = (title, line, extra = '') => `<div class="bar"><div><h2>${title}</h2>${line ? `<p>${line}</p>` : ''}</div>${extra || '<i></i>'}<button class="x" data-do="close" aria-label="Close">${glyph('close')}</button></div>`;
/* ---------- the perk road ---------- */
// A map you climb: three winding lanes, one stop per boss. Your token sits where you are, stops in reach pulse,
// and taking one sends the token along the road to it. Drawn as one SVG; numbers below are in its own units.
const perkIcon = k => glyph(Core.PERKS[k].icon || k);
const RW = 360, ROWH = 122, RTOP = 96, RFOOT = 120, LANE_X = [72, 180, 288];
const laneColour = l => MONO ? INK : ['#F0503C', '#E29400', '#14A06F'][l];
let roadSel = null, roadBusy = false;
const roadH = () => RTOP + (Core.ROAD_LEN - 1) * ROWH + RFOOT;
const stopXY = (row, lane) => row < 0 ? { x: 180, y: roadH() - 34 } : { x: LANE_X[lane] + Math.sin(row * 0.85 + lane * 1.7) * 13, y: roadH() - RFOOT - row * ROWH };
// a gentle S-bend between two points, leaving and arriving vertically
const bend = (a, b) => `M${a.x.toFixed(1)} ${a.y.toFixed(1)}C${a.x.toFixed(1)} ${((a.y + b.y) / 2).toFixed(1)} ${b.x.toFixed(1)} ${((a.y + b.y) / 2).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
const stopOf = k => { for (let l = 0; l < 3; l++) { const r = Core.LANES[l].perks.indexOf(k); if (r >= 0) return { row: r, lane: l }; } return null; };
function roadState() {
  const N = Core.ROAD_LEN, at = s.road || { row: 0, lane: 1, lap: 0 }, owed = Core.perksOwed(s), open = s.ch ? [] : Core.roadChoices(s);
  const trail = (at.trail || []).filter(([r, l]) => Core.has(s, Core.LANES[l].perks[r]));
  const last = trail[trail.length - 1], here = last ? { row: last[0], lane: last[1] } : { row: -1, lane: at.lane };
  return { N, at, owed, open, trail, here };
}
const wrapName = t => { const w = t.split(' '), out = ['']; for (const x of w) { const cur = out[out.length - 1]; if (cur && (cur + ' ' + x).length > 13) out.push(x); else out[out.length - 1] = cur ? cur + ' ' + x : x; } return out.slice(0, 2); };
// "◆ 12  ⚡ 1.4K" drawn in SVG with the game's own gem and bolt pictures. Widths are estimated from the digits.
function priceTag(p, x, y, short) {
  if (p.free) return `<text class="price free" x="${x.toFixed(1)}" y="${y.toFixed(1)}">Free</text>`;
  const a = String(p.shards), b = fmt(p.energy), wd = t => t.length * 6.3, total = 11 + 2 + wd(a) + 9 + 11 + 2 + wd(b);
  let at = x - total / 2;
  const pic = (k, px) => `<g class="pic" transform="translate(${px.toFixed(1)} ${(y - 9).toFixed(1)}) scale(.46)"><path d="${GLYPH[k]}"/></g>`;
  const gem = pic('gem', at); at += 13; const t1 = `<text class="num" x="${at.toFixed(1)}" y="${y.toFixed(1)}">${a}</text>`; at += wd(a) + 9;
  const bolt = pic('bounty', at); at += 13; const t2 = `<text class="num" x="${at.toFixed(1)}" y="${y.toFixed(1)}">${b}</text>`;
  return `<g class="price${short ? ' short' : ''}">${gem}${t1}${bolt}${t2}</g>`;
}
function roadSvg(st, intro) {
  const { N, open, trail, here } = st, H = roadH(), isOpen = k => open.some(q => q.k === k);
  let roads = '', links = '', path = '', go = '', stops = '';
  for (let l = 0; l < 3; l++) {
    roads += `<path class="lane" style="--c:${laneColour(l)}" d="${bend(stopXY(-1, 1), stopXY(0, l))}"/>`;
    for (let r = 0; r < N - 1; r++) roads += `<path class="lane" style="--c:${laneColour(l)}" d="${bend(stopXY(r, l), stopXY(r + 1, l))}"/>`;
    for (let r = 0; r < N - 1; r++) for (const m of [l - 1, l + 1]) if (m >= 0 && m < 3) links += `<path class="link" d="${bend(stopXY(r, l), stopXY(r + 1, m))}"/>`;
  }
  // your route this lap
  let prev = stopXY(-1, trail.length ? 1 : here.lane);
  for (const [r, l] of trail) { const p = stopXY(r, l); path += `<path class="trail" d="${bend(prev, p)}"/>`; prev = p; }
  // where you can go next
  const from = stopXY(here.row, here.lane);
  for (const q of open) go += `<path class="go" id="go-${q.k}" style="--c:${laneColour(q.lane)}" d="${bend(from, stopXY(q.row, q.lane))}"/>`;
  for (let r = 0; r < N; r++) for (let l = 0; l < 3; l++) {
    const k = Core.LANES[l].perks[r], p = stopXY(r, l), own = Core.has(s, k), can = isOpen(k), me = here.row === r && here.lane === l;
    const far = Math.abs(r - Math.max(0, here.row)), delay = intro && !calm && far < 7 ? 0.25 + far * 0.07 + l * 0.03 : 0;
    const lines = wrapName(Core.PERKS[k].name), ty = p.y + 44, buy = can && Core.canBuy(s, open.find(q => q.k === k));
    stops += `<g class="stop${own ? ' own' : ''}${can ? ' open' : ''}${buy ? ' buy' : ''}${me ? ' me' : ''}${k === roadSel ? ' sel' : ''}${delay ? ' intro' : ''}" data-stop="${k}" role="button" tabindex="0" aria-label="${Core.PERKS[k].name}${own ? ', yours' : can ? ', in reach' : ''}" style="--c:${laneColour(l)};animation-delay:${delay}s">
      ${can ? `<circle class="halo" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="26"/>` : ''}
      <circle class="ring" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="31"/>
      <circle class="disc" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="25"/>
      <g class="ic" transform="translate(${(p.x - 11).toFixed(1)} ${(p.y - 11).toFixed(1)}) scale(.92)">${perkIcon(k).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>
      ${own ? `<circle class="tick" cx="${(p.x + 18).toFixed(1)}" cy="${(p.y - 18).toFixed(1)}" r="8"/><path class="tickmark" d="M${(p.x + 14.5).toFixed(1)} ${(p.y - 18).toFixed(1)}l2.4 2.4 4.4-4.6"/>` : ''}
      <text x="${p.x.toFixed(1)}" y="${ty.toFixed(1)}">${lines.map((t, i) => `<tspan x="${p.x.toFixed(1)}" dy="${i ? 13.5 : 0}">${t}</tspan>`).join('')}</text>
      ${own ? '' : priceTag(Core.perkPrice(s, { row: r }), p.x, ty + lines.length * 13.5 + 3, can && !buy)}
    </g>`;
  }
  const start = stopXY(-1, 1), top = stopXY(N - 1, 1);
  const token = `<g class="token" id="token" transform="translate(${from.x.toFixed(1)} ${from.y.toFixed(1)})"><circle r="34" class="tokring"/><g class="tokpill" transform="translate(0 -44)"><rect x="-19" y="-11" width="38" height="20" rx="10"/><text y="3.5">You</text></g></g>`;
  return `<svg class="map" viewBox="0 0 ${RW} ${H}" style="aspect-ratio:${RW}/${H}">
    <g class="roads${intro && !calm ? ' draw' : ''}">${roads}${links}</g>
    <g class="flag" transform="translate(180 ${(top.y - 70).toFixed(1)})"><text y="0">${st.at.lap ? `Lap ${st.at.lap + 1}` : 'Lap 1'} ends here</text><text class="sub" y="16">then the road begins again</text></g>
    <g class="start" transform="translate(${start.x} ${start.y})"><circle r="16"/><path d="M-5 7V-8h10l-3 4 3 4H-5"/><text y="34">Start</text></g>
    ${path}${go}${stops}${token}
  </svg>`;
}
function road(intro = true) {
  const st = roadState();
  if (!roadSel || !Core.PERKS[roadSel]) roadSel = st.open.length ? st.open[0].k : (Core.LANES[st.at.lane].perks[st.at.row]);
  const lap = st.at.lap ? ` · lap ${st.at.lap + 1}` : '';
  show(`${bar('Perk road', `${s.perks.length} of ${Object.keys(Core.PERKS).length} perks${lap}`)}
    <div class="legend">${Core.LANES.map((L, l) => `<span style="--c:${laneColour(l)}"><i></i>${L.name}</span>`).join('')}</div>
    <div class="mapwrap">${roadSvg(st, intro)}</div>
    <div class="roadinfo" id="roadInfo"></div>`, 'sheet road-sheet');
  roadInfo(false);
  const map = $('card').querySelector('.map');
  if (intro && !calm) for (const p of map.querySelectorAll('.roads path')) { const n = p.getTotalLength(); p.style.strokeDasharray = n; p.style.strokeDashoffset = n; }
  // glide to where you stand
  const card = $('card'), me = map.querySelector('.stop.open') || map.querySelector('.stop.me') || map.querySelector('.start');
  const aim = () => { const r = me.getBoundingClientRect(), c = card.getBoundingClientRect(); return card.scrollTop + r.top - c.top - c.height * 0.42; };
  if (intro) {
    card.scrollTop = Math.max(0, aim() + (calm ? 0 : 160));
    requestAnimationFrame(() => {
      if (!calm) for (const p of map.querySelectorAll('.roads path')) p.style.strokeDashoffset = 0;
      card.scrollTo({ top: Math.max(0, aim()), behavior: calm ? 'auto' : 'smooth' });
    });
  }
}
function roadInfo(swap = true) {
  const k = roadSel, P = Core.PERKS[k], st = roadState(), open = st.open.some(q => q.k === k), at = stopOf(k), L = Core.LANES[at.lane];
  const q = open && st.open.find(o => o.k === k), price = Core.perkPrice(s, { row: at.row }), afford = q && Core.canBuy(s, q);
  const tag = Core.has(s, k) ? ['own', 'Yours'] : open ? ['open', 'In reach'] : ['far', at.row < st.at.row ? 'Next lap' : 'Ahead'];
  const lack = !open || afford ? '' : [price.shards > s.shards ? `${fmt(price.shards - s.shards)} more shards` : '', price.energy > s.energy ? `${fmt(price.energy - s.energy)} more energy` : ''].filter(Boolean).join(' and ');
  const note = Core.has(s, k) ? '' : open ? (lack ? `You need ${lack}.` : '') : 'Out of reach for now. You can buy only the next stop on your lane or the lanes beside it.';
  const cost = price.free ? 'Free' : `${glyph('gem')}${fmt(price.shards)} ${glyph('bounty')}${fmt(price.energy)}`;
  const box = $('roadInfo'); if (!box) return;
  box.innerHTML = `<div class="pick${swap && !calm ? ' swap' : ''}" style="--c:${laneColour(at.lane)}"><span class="badge">${perkIcon(k)}</span><div><b>${P.name}</b><small>${L.name} lane · stop ${at.row + 1}<em class="${tag[0]}">${tag[1]}</em></small></div></div>
    <p class="${swap && !calm ? 'swap' : ''}">${P.text}${note ? ` <span>${note}</span>` : ''}</p>
    ${open ? `<button class="primary buyp" data-take="${k}" ${afford ? '' : 'disabled'}>${price.free ? `Take ${P.name} free` : `Buy <span>${cost}</span>`}</button>` : '<button data-do="close">Back to the game</button>'}`;
  for (const n of $('card').querySelectorAll('.stop')) n.classList.toggle('sel', n.dataset.stop === k);
}
const choosePerk = () => { roadSel = null; road(true); };
const perkList = choosePerk;
// Taking a stop: the token rides the dotted line to it, the stop bursts into its lane colour, then the map moves on.
function takeRoad(k) {
  if (roadBusy) return;
  const line = document.getElementById('go-' + k), token = document.getElementById('token');
  const finish = () => {
    if (!Core.takePerk(s, k)) { roadBusy = false; return road(false); }
    store(); refresh(); roadSel = null;
    [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.26, 'triangle', 0.12, f, i * 0.07)); buzz([15, 30, 25]);
    const node = $('card').querySelector(`.stop[data-stop="${k}"]`); if (node) node.classList.add('claim');
    setTimeout(() => { // plain timers: the map runs on its own clock, not the game's
      roadBusy = false;
      if (!$('card').querySelector('.map')) return;
      road(false); toast(`${Core.PERKS[k].name} is now active`);
      if (!calm) for (let i = 0; i < Core.rowsOf(s) * COLS; i++) if (s.board[i]) later((i % COLS) * 0.05, () => { vis[i].vy -= 260; vis[i].f = 0.6; });
    }, calm ? 0 : 450);
  };
  roadBusy = true;
  for (const b of $('card').querySelectorAll('[data-take]')) b.disabled = true;
  if (calm || !line || !token) return finish();
  tone(392, 0.12, 'triangle', 0.06, 523);
  let done = false;
  const n = line.getTotalLength(), t0 = performance.now(), dur = 520 + Math.min(500, n * 1.4);
  const ride = now => {
    const u = clamp((now - t0) / dur, 0, 1), e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2, p = line.getPointAtLength(n * e);
    token.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
    if (done) return;
    if (u < 1) requestAnimationFrame(ride); else { done = true; finish(); }
  };
  requestAnimationFrame(ride);
  setTimeout(() => { if (roadBusy && !done) { done = true; finish(); } }, dur + 400); // frames can pause in a hidden tab
}
// stops are SVG groups, so they get their own click and keyboard handling
$('card').addEventListener('click', e => { const g = e.target.closest && e.target.closest('[data-stop]'); if (!g || roadBusy) return; roadSel = g.dataset.stop; roadInfo(); tone(660, 0.05, 'triangle', 0.05); });
$('card').addEventListener('keydown', e => { const g = e.target.closest && e.target.closest('[data-stop]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); roadSel = g.dataset.stop; roadInfo(); } });

/* ---------- achievements ---------- */
let medalOrder = [], told = null;
const medalTotal = () => Object.values(s.medals).reduce((a, n) => a + n, 0);
function achievements(fresh = true, claimed) {
  const all = Object.keys(Core.MEDALS), m = Object.fromEntries(all.map(k => [k, Core.medal(s, k)]));
  // Ready to claim first, then the closest to finishing. The order holds while the sheet is open, so rows never jump.
  if (fresh) medalOrder = all.sort((a, b) => m[b].ready - m[a].ready || m[a].done - m[b].done || m[b].at / m[b].goal - m[a].at / m[a].goal);
  show(`${bar('Achievements', `${medalTotal()} of ${all.length * 3}`, `<div class="purse" aria-label="${fmt(s.shards)} shards">${glyph('gem')}<b>${fmt(s.shards)}</b></div>`)}
    <div class="ups">${medalOrder.map(k => {
    const q = m[k], M = Core.MEDALS[k];
    return `<div class="medal${q.ready ? ' ready' : ''}${q.done ? ' done' : ''}${k === claimed ? ' bought' : ''}">${glyph(k)}<div><b>${M.name}<i aria-label="${q.tier} of 3 tiers">${[0, 1, 2].map(i => `<u class="${i < q.tier ? 'on' : ''}"></u>`).join('')}</i></b><span>${q.text}</span>${q.done ? '' : `<s><em style="width:${100 * q.at / q.goal}%"></em></s>`}</div>${q.ready ? `<button data-medal="${k}" aria-label="Claim ${q.pay} shards for ${M.name}">${glyph('gem')}${q.pay}</button>` : `<small>${q.done ? 'Done' : `${fmt(q.at)}/${fmt(q.goal)}`}</small>`}</div>`;
  }).join('')}</div>`, 'sheet');
}
function claim(k) {
  const had = medalTotal(), pay = Core.claimMedal(s, k); if (!pay) return;
  const won = Object.values(THEMES).find(t => t.need > had && t.need <= medalTotal());
  if (won) toast(`New theme unlocked: ${won.name}. Find it in the menu.`);
  [659, 880, 1175].forEach((f, i) => tone(f, 0.24, 'triangle', 0.12, f, i * 0.07)); buzz([12, 25, 18]);
  store(); refresh(); achievements(false, k);
}
// Say so once when something new can be claimed. Whatever was already waiting at start-up only shows the dot.
function noticeMedals() {
  const now = s.top < 3 ? [] : Core.readyMedals(s);
  $('menuDot').hidden = !now.length && !(ready && !s.ch && dailyOpen());
  if (s.ch || !ready) return;
  const fresh = told && now.filter(k => !told.has(k + Core.medal(s, k).tier));
  if (fresh && fresh.length && $('modal').hidden) { toast(`Achievement: ${Core.MEDALS[fresh[0]].name}. Claim it in the menu.`); tone(784, 0.2, 'triangle', 0.08, 1175, 0.25); }
  told = new Set(now.map(k => k + Core.medal(s, k).tier));
}

/* ---------- themes ---------- */
function themes() {
  const n = medalTotal(), now = THEMES[s.theme] ? s.theme : 'day';
  show(`${bar('Themes', `Unlocked by achievements. You have ${n}.`)}<div class="looks">${Object.entries(THEMES).map(([k, t]) => {
    const open = n >= t.need, on = k === now;
    return `<button class="look${on ? ' on' : ''}" data-theme="${k}" aria-pressed="${on}" ${open ? '' : 'disabled'} aria-label="${t.name}${open ? '' : `, unlocks at ${t.need} achievements`}"><canvas data-look="${k}"></canvas><b>${t.name}</b><span>${on ? glyph('check') : open ? '' : `${glyph('lock')}${t.need}`}</span></button>`;
  }).join('')}</div>`, 'sheet');
}
function pickTheme(k) {
  if (!THEMES[k] || medalTotal() < THEMES[k].need) return;
  s.theme = k; paint(k); store(); refresh(); themes(); tone(523, 0.16, 'triangle', 0.1, 784); buzz(10);
}
// A tiny board in that theme's own colours.
function drawLook(c, t) {
  c.width = 300; c.height = 190; const g = c.getContext('2d'), tile = (x, y, w, h, r, col) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  g.fillStyle = t.bg; g.fillRect(0, 0, 300, 190);
  for (let i = 0; i < 4; i++) { tile(14 + i * 69, 14, 64, 66, 10, t.lane); tile(14 + i * 69, 104, 64, 66, 12, t.cell); }
  g.fillStyle = t.foe || t.ink; for (const [x, y] of [[46, 44], [253, 56]]) { g.beginPath(); g.arc(x, y, 12, 0, TAU); g.fill(); }
  tile(14, 88, 272, 8, 4, t.ink);
  shade(t); [['tri', 3], ['circ', 5], ['dia', 2], ['sq', 4]].forEach(([k, l], i) => piece(g, { t: k, l }, 46 + i * 69, 138, 18)); shade(THEMES[s.theme] || THEMES.day);
}

/* ---------- difficulty ---------- */
function difficulty() {
  const now = Core.MODES[s.mode] ? s.mode : 'normal';
  show(`${bar('Difficulty', 'Change it whenever you like. Your progress stays.')}<div class="ups">${Object.entries(Core.MODES).map(([k, m]) => `<button class="perk mode${k === now ? ' on' : ''}" data-mode="${k}" aria-pressed="${k === now}">${glyph(k)}<span><b>${m.name}</b>${m.text}</span></button>`).join('')}</div>`, 'sheet');
}
function pickMode(k) {
  if (!Core.MODES[k] || battle) return;
  s.mode = k; s.lost = 0; store(); tone({ relaxed: 392, normal: 523, hard: 698 }[k], 0.18, 'triangle', 0.1); buzz(10);
  close(); toast(`Difficulty: ${Core.MODES[k].name}`);
}

/* ---------- stats ---------- */
function statsPage() {
  const q = s.stats, total = q.wins + q.losses, tile = (icon, n, label) => `<div class="fact">${glyph(icon)}<b>${n}</b><span>${label}</span></div>`;
  show(`${bar('Your stats', `Furthest: ${place(s.top)}`)}<div class="facts">
    ${tile('waves', fmt(s.top), 'Waves cleared')}${tile('bosses', fmt(Math.floor(s.top / Core.WAVES)), 'Bosses beaten')}${tile('level', q.best, 'Highest level')}
    ${tile('streak', q.streak, 'Best streak')}${tile('kills', fmt(q.kills), 'Enemies')}${tile('clean', fmt(q.clean), 'Perfect waves')}
    ${tile('merges', fmt(s.merges), 'Merges')}${tile('evolved', fmt(q.evolved), 'Shapes evolved')}${tile('golds', fmt(q.golds), 'Stars caught')}${tile('fused', fmt(q.fused), 'Fusions made')}
    ${tile('duels', q.duels.length, 'Challenges won')}${tile('trophy', medalTotal(), 'Achievements')}${tile('perks', s.perks.length, 'Perks')}${tile('gem', fmt(s.shards), 'Shards')}${tile('chart', total ? `${Math.round(100 * q.wins / total)}%` : '–', 'Fights won')}</div>
    <p class="hint">Enemies, streaks, perfect waves, stars and fights are counted from version 1.8 on.</p>
    <div class="ups last">${'<button class="item" data-do="wipe">' + glyph('trash') + '<b>Start over</b><span></span></button>'}</div>`, 'sheet');
}

/* ---------- evolution ---------- */
let growing = -1;
// The evolution scene: lift, charge, burst, show the new form, drop back. Times are in seconds.
let evo = null; // { cell, before, after, t, burst }
const EVO = { lift: 0.45, burst: 1.3, back: 2.25, end: 2.65 };
function evolveScene(dt) {
  const was = evo.t; evo.t += dt;
  const cross = at => was < at && evo.t >= at, hue = FILL[evo.after.t];
  for (let i = 0; i < 6; i++) if (cross(EVO.lift + i * 0.135)) tone(220 * 2 ** (i / 4), 0.16, 'triangle', 0.05 + i * 0.012);
  if (cross(EVO.burst)) { shake = 12; [523, 784, 1046, 1568].forEach((f, i) => tone(f, 0.5, 'triangle', 0.13, f, i * 0.06)); buzz([20, 30, 70]); }
  if (evo.t < EVO.end) return;
  const v = vis[evo.cell], { x, y } = cellAt(evo.cell), cell = evo.cell; evo = null; again(cell);
  Object.assign(v, rest(), { x, y, s: 1.25, vq: 6 });
  rings.push({ x, y, r: 70, t: 1, c: hue, w: 8 }); burst(x, y, hue, 12); tone(180, 0.16, 'triangle', 0.14, 90); buzz(15);
  for (const j of Core.neighbours(cell)) { const a = cellAt(j); vis[j].vx += Math.sign(a.x - x) * 170; vis[j].vy += Math.sign(a.y - y) * 170; }
}
function drawEvolve() {
  const t = evo.t, from = cellAt(evo.cell), cx0 = W / 2, cy0 = H * 0.43, smooth = q => { q = clamp(q, 0, 1); return q * q * (3 - 2 * q); };
  const up = smooth(t / EVO.lift) * (1 - smooth((t - EVO.back) / (EVO.end - EVO.back))), x = from.x + (cx0 - from.x) * up, y = from.y + (cy0 - from.y) * up;
  const charge = clamp((t - EVO.lift) / (EVO.burst - EVO.lift), 0, 1), after = t - EVO.burst, hue = FILL[evo.after.t], r = L.z * 0.28;
  cx.globalAlpha = 0.86 * up; cx.fillStyle = BG; cx.fillRect(0, 0, VW, H + 1); cx.globalAlpha = 1;
  const rank = Core.fused(evo.after) ? 4 : Core.stage(evo.after);
  if (after >= 0) { // rays of light turn behind the new form, more of them each time
    const n = 6 + rank * 4; cx.save(); cx.translate(x, y); cx.rotate(after * 0.9); cx.fillStyle = hue;
    for (let i = 0; i < n; i++) { cx.globalAlpha = (i % 2 ? 0.12 : 0.22) * up; cx.rotate(TAU / n); cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(-TAU / n * 90, -300); cx.lineTo(TAU / n * 90, -300); cx.closePath(); cx.fill(); }
    cx.restore(); cx.globalAlpha = 1;
  }
  if (after < 0 && charge > 0 && rank > 1) for (let i = 0; i < rank; i++) { // later evolutions crackle with lightning
    if (Math.sin(real * 23 + i * 2) < 0.2) continue; const a = real * 3 + i * TAU / rank; cx.globalAlpha = charge; const pts = crooked(x + Math.cos(a) * 165, y + Math.sin(a) * 165, x, y, 15); trace(pts, hue, 6); trace(pts, '#fff', 2.4); cx.globalAlpha = 1;
  }
  if (after < 0 && charge > 0) {
    // energy streams in, faster and faster
    for (let i = 0; i < 26; i++) {
      const q = (i * 0.137 + charge * charge * 3.2) % 1, a = i * 2.4 + q * 1.3, d = 175 * (1 - q) + 34;
      cx.globalAlpha = Math.min(1, q * 2) * charge; cx.fillStyle = i % 3 ? hue : INK; cx.beginPath(); cx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 2 + q * 3.5, 0, TAU); cx.fill();
    }
    cx.globalAlpha = 0.16 + charge * 0.2; cx.fillStyle = hue; cx.beginPath(); cx.arc(x, y, 60 + charge * 26 + Math.sin(real * 30) * 3 * charge, 0, TAU); cx.fill(); cx.globalAlpha = 1;
  }
  if (after >= 0) {
    for (let i = 0; i < 3; i++) { const q = clamp(after * 1.5 - i * 0.16, 0, 1); if (q > 0 && q < 1) { cx.globalAlpha = 1 - q; cx.strokeStyle = i % 2 ? INK : hue; cx.lineWidth = 12 * (1 - q) + 1; cx.beginPath(); cx.arc(x, y, 40 + (1 - (1 - q) ** 3) * 210, 0, TAU); cx.stroke(); } }
    const fade = clamp(1 - after / 0.95, 0, 1), far = 1 - (1 - clamp(after / 0.95, 0, 1)) ** 3;
    for (let i = 0; i < 34 && fade > 0; i++) { const a = i * 2.4, d = 40 + far * (90 + (i * 53) % 120); cx.globalAlpha = fade; cx.fillStyle = [hue, INK, hue, LINE][i % 4]; poly(cx, x + Math.cos(a) * d, y + Math.sin(a) * d + far * far * 46, 4 + i % 4 * 2, 3 + i % 2, a + after * 7); cx.fill(); }
    cx.globalAlpha = 1;
  }
  const jit = after < 0 ? charge * charge * 5 : 0, pop = after >= 0 ? 1 + Math.exp(-after * 7) * Math.cos(after * 22) * 0.55 : 1 - charge * 0.14;
  if (evo.partner && after < 0) {
    const gap = (1 - charge ** 2.2) * 74 + 4, a = t * (3 + charge * 13);
    for (const [p, q] of [[evo.before, 0], [evo.partner, Math.PI]]) { const u = x + Math.cos(a + q) * gap * up, w = y + Math.sin(a + q) * gap * 0.8 * up; for (let k = 1; k < 5; k++) { cx.globalAlpha = 0.16 * charge; cx.fillStyle = FILL[p.t]; cx.beginPath(); cx.arc(x + Math.cos(a + q - k * 0.22) * gap * up, y + Math.sin(a + q - k * 0.22) * gap * 0.8 * up, r * (1.5 - k * 0.2), 0, TAU); cx.fill(); } cx.globalAlpha = 1; pose(p, u, w, r, { sx: 1 + up * 1.1, flash: charge ** 5 }); }
  } else pose(after < 0 ? evo.before : evo.after, x + Math.sin(real * 83) * jit, y + Math.cos(real * 71) * jit, r, { sx: (1 + up * 2.3) * pop, rot: after < 0 ? Math.sin(t * 16) * 0.16 * charge : 0, flash: after < 0 ? charge ** 4 : clamp(1 - after * 3.2, 0, 1) });
  if (after > 0.15) {
    const mixed = Core.fused(evo.after), F = mixed ? Core.TYPES[evo.after.t] : Core.powersOf(evo.after).pop(), show = smooth((after - 0.15) * 4) * clamp(1 - (t - EVO.back) * 7, 0, 1); // gone before the shape drops past it
    cx.globalAlpha = show; words(F.name, cx0, cy0 + 96 + (1 - show) * 16, 34); words(mixed ? F.from.map(k => Core.TYPES[k].name).join(' + ') : `${Core.TYPES[evo.after.t].name}, evolution ${evo.after.f.length} of ${Core.STAGES}`, cx0, cy0 + 126 + (1 - show) * 16, 16, SOFT, 'center', 600); cx.globalAlpha = 1;
  }
}
function askForm(cell) {
  const p = s.board[cell], n = Core.stage(p), name = Core.TYPES[p.t].name; growing = cell;
  show(`${bar(`Evolve your ${name.toLowerCase()}`, `Level ${(n + 1) * Core.EVOLVE} choice. It lasts forever.`, `<div class="steps" aria-label="Evolution ${n + 1} of ${Core.STAGES}">${Array.from({ length: Core.STAGES }, (_, i) => `<u class="${i < n ? 'on' : i === n ? 'now' : ''}"></u>`).join('')}</div>`)}
    <div class="ups">${['a', 'b', 'c'].map((f, i) => { const q = Core.FORMS[p.t][n][i]; return `<button class="perk" data-form="${f}" style="animation-delay:${0.1 + i * 0.07}s">${q.icon ? glyph(q.icon) : `<canvas data-evo="${p.t}${f}"></canvas>`}<span><b>${q.name}</b>${q.text}</span></button>`; }).join('')}</div>`, 'sheet');
}
// A shape that is several evolutions behind asks for the next one straight away.
const again = cell => { if (Core.canEvolve(s.board[cell])) later(0.35, () => { if (!battle && !drag && !evo && $('modal').hidden && Core.canEvolve(s.board[cell])) askForm(cell); }); };
function takeForm(btn) {
  const cell = growing, p = s.board[cell], before = { ...p };
  if (!Core.evolve(s, cell, btn.dataset.form)) return;
  // The full scene plays the first time each power is chosen; after that a quick burst keeps things moving.
  const key = p.t + p.f.length + p.f.slice(-1), first = !(s.seenPowers || []).includes(key);
  if (first) s.seenPowers = [...(s.seenPowers || []), key];
  store(); for (const b of $('card').querySelectorAll('button')) { b.disabled = true; if (b.dataset.form) b.classList.add(b === btn ? 'chosen' : 'passed'); }
  [392, 587, 784, 1175].forEach((f, i) => tone(f, 0.24, 'triangle', 0.12, f, i * 0.06)); buzz([15, 30, 25]);
  later(first && !calm ? 0.5 : 0.28, () => {
    if (!$('modal').hidden && btn.isConnected) close();
    if (first && !calm) { evo = { cell, before, after: { ...p }, t: 0 }; return; }
    const { x, y } = cellAt(cell), v = vis[cell];
    v.f = 1; v.s = calm ? 1 : 0.6; v.vs = calm ? 0 : 14; shards(x, y, 18, 1.2, [FILL[p.t], INK]); rings.push({ x, y, r: 80, t: 1, c: FILL[p.t], w: 9 });
    labels.push({ x: clamp(x, 80, W - 80), y: y - L.s * 0.7, s: Core.powersOf(p).pop().name, t: 1.3, c: INK, z: 19 }); again(cell);
  });
}

/* ---------- fusion ---------- */
let fusing = null;
function askFuse(from, to) {
  const a = s.board[from], b = s.board[to], k = Core.fusionOf(a, b), T = Core.TYPES[k], lost = [a, b].flatMap(p => Core.powersOf(p).map(q => q.name)); fusing = { from, to };
  show(`${bar(`Fuse into a ${T.name}?`, `Level ${b.l}. This can't be undone.`)}
    <div class="recipe"><canvas data-piece="${a.t},${a.l},${a.f || ''}"></canvas><i>+</i><canvas data-piece="${b.t},${b.l},${b.f || ''}"></canvas><i>=</i><canvas class="big" data-piece="${k},${b.l},"></canvas></div>
    <p class="say">${T.text}</p><p class="hint">It takes one space instead of two and gets stronger by itself every 10 levels.${lost.length ? ` You give up ${lost.join(', ')}.` : ''}</p>
    <div class="stack"><button class="primary" data-do="fuseYes">Fuse</button><button data-do="fuseSwap">Swap places instead</button></div>`, 'sheet');
}
function fuseYes() {
  const { from, to } = fusing, a = { ...s.board[from] }, b = { ...s.board[to] }, k = Core.fuse(s, from, to); if (!k) return close();
  store(); close(); vis[from] = rest(); const key = 'fuse-' + k, first = !(s.seenPowers || []).includes(key); if (first) { s.seenPowers = [...(s.seenPowers || []), key]; store(); }
  buzz([20, 30, 40]);
  if (first && !calm) { evo = { cell: to, before: b, partner: a, after: { ...s.board[to] }, t: 0 }; return; }
  const { x, y } = cellAt(to), v = vis[to]; v.f = 1; v.s = calm ? 1 : 0.5; v.vs = calm ? 0 : 16; shards(x, y, 26, 1.4, [...pair(k), INK]); for (const [i, col] of pair(k).entries()) rings.push({ x, y, r: 110 - i * 35, t: 1, c: col, w: 11 });
  say(Core.TYPES[k].name, 'Fused', INK, 1.3); [392, 587, 784, 1175].forEach((f, i) => tone(f, 0.26, 'triangle', 0.12, f, i * 0.06));
}

/* ---------- friend challenges ---------- */
let duel = null, waiting = null; // duel: { code, target, best }; waiting: a link that arrived mid-fight
const tally = n => { const w = Math.floor(n / 100), q = n % 100; return `${w} wave${w === 1 ? '' : 's'}${q ? ` and ${q}% of the next` : ''}`; };
const place = w => `sector ${Core.sectorOf(w)}, wave ${w % Core.WAVES + 1}`;
const miniBoard = code => `<canvas class="mini" data-board="${code}"></canvas>`; // codes contain only a-z, 0-9 and dashes
function newScene() {
  Snd.mode('calm');
  battle = picked = drag = banner = evo = null; fx = []; timers = []; ghosts = []; coins = []; cards.length = 0; speed = 1; streak = 0;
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
function enterDuel(code, day = 0) {
  const st = Core.readChallenge(code); if (!st) return toast('That challenge link is broken or from another version');
  if (!duel || duel.code !== code) duel = { code, target: st.ch.target, best: -1, day };
  if (!base) { store(); base = s; }
  st.sound = base.sound; st.music = base.music; s = st; newScene(); close();
}
function leaveDuel() {
  if (!base) return close();
  base.sound = s.sound; base.music = s.music; s = base; base = duel = null; newScene(); close(); store(); welcome();
}
function duelOver() {
  if (duel.day) return dailyOver();
  const got = Core.score(s.ch), t = duel.target, first = duel.best < 0;
  duel.best = Math.max(duel.best, got);
  if (t && got > t && !base.stats.duels.includes(duel.code.slice(-40))) base.stats.duels = [...base.stats.duels, duel.code.slice(-40)].slice(-10); // each challenge counts once
  const title = !t ? `You held ${tally(got)}` : got > t ? 'You beat your friend!' : got === t ? 'A perfect tie' : 'Your friend is still ahead';
  if (t && got > t) for (let i = 0; i < 4; i++) later(i * 0.15, () => shards(60 + i * 93, L.top + 90, 20, 1.4, KINDS.map(k => FILL[k])));
  show(`<h2>${title}</h2>${t ? `<p>You held <b>${tally(got)}</b>. Your friend held <b>${tally(t)}</b>.</p>` : '<p>Send the link and see if a friend can do better with the same board.</p>'}
    ${!first && duel.best > got ? `<p>Your best is ${tally(duel.best)}.</p>` : ''}
    <div class="stack"><button class="primary" data-do="sendDuel">${t ? 'Send my score' : 'Send challenge'}</button><button data-duel="${duel.code}">Try again</button><button data-do="leaveDuel">Back to my game</button></div>`);
}
/* ---------- privacy and terms ---------- */
function legal() {
  const where = Portal.cg ? 'through CrazyGames\u2019 save system, which keeps it with your CrazyGames account if you are signed in, or in this browser if you are not' : 'in this browser, on this device only';
  show(`${bar('Privacy and terms', 'Updated December 2026')}
    <h3>Privacy</h3>
    <p class="hint">Facet does not ask for your name, email or any other personal details, and it has no accounts of its own.</p>
    <p class="hint">Your progress (board, shards, upgrades, achievements and settings) is saved ${where}. Clearing your browser data, or <b>Start over</b> in Your stats, deletes it.</p>
    <p class="hint">The game itself has no ads, no analytics and no tracking.${Portal.cg ? ' CrazyGames runs the site you are playing on, and its own privacy policy covers what the site collects.' : ''}</p>
    ${Portal.cg ? '' : '<p class="hint">Challenge, daily puzzle and Tactics links hold only game data (a board, moves or a score). They are sent only when you choose to share them, and only to the people you send them to.</p>'}
    <h3>Terms</h3>
    <p class="hint">Facet is free to play and is provided as it is, without any guarantee. Your progress could be lost, for example if your browser clears its storage.</p>
    <p class="hint">Shards, upgrades and everything else in the game have no money value and cannot be bought, sold or exchanged.</p>
    <p class="hint">The game, its code and its artwork belong to its creator. Please don\u2019t copy, re-host or sell it.</p>`, 'sheet');
}

/* ---------- daily puzzle ---------- */
const today = () => Core.dayNumber();
const dailyOpen = () => !!base || s.top >= 8 ? !Core.dailyDone(base || s, today()) : false;
function dailyIntro() {
  const day = today(), own = base || s, d = Core.dailyDone(own, day) ? own.daily : null, st = Core.readChallenge(Core.dailyOf(day)), streak = own.daily && own.daily.day >= day - 1 ? own.daily.streak : 0;
  show(`${bar(`Daily puzzle #${day}`, `Starts at ${place(st.w)}`)}<p>Everyone gets this board today. Move and merge the shapes, then hold as many waves as you can. The wall isn't repaired and you can't buy shapes.</p>${miniBoard(Core.dailyOf(day))}
    <p>${d ? `Your best today: <b>${tally(Math.max(0, d.best))}</b>. ` : ''}${streak ? `Streak: <b>${streak} day${streak > 1 ? 's' : ''}</b>.` : 'Play every day to build a streak. Each day pays shards, more the longer the streak.'}</p>
    <div class="stack"><button class="primary" data-daily="${day}">${d ? 'Try again' : 'Start'}</button><button data-do="close">Not now</button></div>`, 'sheet');
}
function dailyOver() {
  const got = Core.score(s.ch), day = duel.day, r = Core.recordDaily(base, day, got); duel.best = Math.max(duel.best, got); store();
  if (r && r.first) for (let i = 0; i < 4; i++) later(i * 0.15, () => shards(60 + i * 93, L.top + 90, 20, 1.4, KINDS.map(k => FILL[k])));
  show(`<h2>You held ${tally(got)}</h2>${r ? `<p>${r.first ? `Daily puzzle #${day} done. Streak: <b>${r.streak} day${r.streak > 1 ? 's' : ''}</b>, +${r.pay} shards.` : r.better ? 'A new best for today!' : `Your best today is ${tally(r.best)}.`}</p>` : ''}
    <p class="hint">A new puzzle comes at midnight.</p>
    <div class="stack">${Portal.cg ? '' : '<button class="primary" data-do="shareDaily">Share my score</button>'}<button data-daily="${day}">Try again</button><button data-do="leaveDuel">Back to my game</button></div>`);
}
async function shareDaily() {
  const day = duel.day, best = Math.max(0, duel.best), w = Math.floor(best / 100), own = base || s, streak = own.daily && own.daily.day === day ? own.daily.streak : 1;
  const bar_ = '🟩'.repeat(Math.min(w, 12)) + (w > 12 ? `+${w - 12}` : '') + (best % 100 ? '🟨' : '🟥');
  const text = `Facet daily #${day}: I held ${tally(best)}\n${bar_}${streak > 1 ? `\n🔥 ${streak}-day streak` : ''}`, url = location.origin + location.pathname + '#daily';
  try {
    if (navigator.share) await navigator.share({ title: 'Facet daily puzzle', text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Score copied'); }
  } catch (e) { if (e.name !== 'AbortError') show(`<h2>Copy this</h2><p class="link">${text.replace(/\n/g, '<br>')}<br>${url}</p><div class="stack"><button class="primary" data-do="duelBack">Done</button></div>`); }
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
  if (location.hash.startsWith('#t=') && typeof TX !== 'undefined') { if (battle) { toast('Tactics move received. Finish this wave to see it.'); return true; } return TX.link(); }
  const m = /^#c=([0-9a-z-]{1,400})$/.exec(location.hash) || (location.hash.startsWith('#c=') ? [0, ''] : null);
  if (m) { waiting = m[1]; history.replaceState(null, '', location.pathname + location.search); }
  if (location.hash === '#daily') { waiting = 'daily'; history.replaceState(null, '', location.pathname + location.search); }
  if (waiting === null) return false;
  if (battle) { toast('Challenge received. Finish this wave to see it.'); return true; }
  if (waiting === 'daily') { waiting = null; dailyIntro(); return true; }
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
function show(html, kind = '') {
  Portal.pause(); // a dialog or menu is a break in play
  $('modal').className = kind;
  const y = $('modal').hidden ? 0 : $('card').scrollTop;
  $('card').innerHTML = html; $('modal').hidden = false; $('card').scrollTop = y;
  for (const c of $('card').querySelectorAll('canvas[data-shape]')) { c.width = c.height = 144; piece(c.getContext('2d'), { t: c.dataset.shape, l: 1 }, 72, 72, 46, false); }
  for (const c of $('card').querySelectorAll('canvas[data-foe]')) { const B = Core.BOSSES[c.dataset.foe]; c.width = c.height = 144; enemy(c.getContext('2d'), c.dataset.foe, 72, 72, B ? (B.giant ? 33 : 42) : 38); }
  for (const c of $('card').querySelectorAll('canvas[data-look]')) drawLook(c, THEMES[c.dataset.look]);
  for (const c of $('card').querySelectorAll('canvas[data-piece]')) { const [t, l, f] = c.dataset.piece.split(','); c.width = c.height = 200; piece(c.getContext('2d'), { t, l: +l, ...(f ? { f } : {}) }, 98, 104, c.className ? 66 : 58); }
  for (const c of $('card').querySelectorAll('canvas[data-evo]')) { c.width = c.height = 200; piece(c.getContext('2d'), { t: c.dataset.evo.slice(0, -1), f: c.dataset.evo.slice(-1), l: Core.EVOLVE }, 92, 112, 58); }
  for (const c of $('card').querySelectorAll('canvas[data-board]')) {
    const st = Core.readChallenge(c.dataset.board), rows = Core.rowsOf(st), g = c.getContext('2d'); c.width = COLS * 96; c.height = rows * 96;
    for (let i = 0; i < rows * COLS; i++) { const x = (i % COLS) * 96 + 48, y = Math.floor(i / COLS) * 96 + 48; g.fillStyle = CELL; g.beginPath(); g.roundRect(x - 44, y - 44, 88, 88, 16); g.fill(); if (st.board[i]) piece(g, st.board[i], x, y + 2, 27); }
  }
  $('card').focus({ preventScroll: true });
}
function ghostOut() {
  const m = $('modal'), g = m.cloneNode(true), from = m.querySelectorAll('canvas'), to = g.querySelectorAll('canvas');
  g.querySelectorAll('[id]').forEach(e => e.removeAttribute('id')); g.classList.add('ghost'); g.setAttribute('aria-hidden', 'true'); g.inert = true;
  to.forEach((c, i) => { try { c.getContext('2d').drawImage(from[i], 0, 0); } catch { /* nothing to copy */ } });
  m.after(g); g.querySelector('.card').scrollTop = $('card').scrollTop;
  setTimeout(() => g.remove(), 260);
}
function close() { if (!$('modal').hidden && !calm) ghostOut(); $('modal').hidden = true; Portal.play(); refresh(); if (waiting !== null && !battle) openLink(); }
function upgrades(bought) {
  show(`${bar('Upgrades', 'Yours forever', `<div class="purse" aria-label="${fmt(s.shards)} shards">${glyph('gem')}<b>${fmt(s.shards)}</b></div>`)}
    <div class="ups">${Object.entries(Core.UPGRADES).map(([k, u]) => {
    const l = s.up[k], max = l >= u.max, c = max ? 0 : u.cost(l), can = !max && s.shards >= c;
    return `<div class="up${can ? ' can' : ''}${k === bought ? ' bought' : ''}">${glyph(k)}<div><b>${u.name}</b><span>${u.value(l)}${max ? '' : ` → <em>${u.value(l + 1)}</em>`}</span></div>${max ? '<span class="full">Full</span>' : `<button data-up="${k}" aria-label="${u.text(l + 1)}. Costs ${fmt(c)} shards" ${can ? '' : 'disabled'}>${glyph('gem')}${fmt(c)}</button>`}</div>`;
  }).join('')}</div>`, 'sheet');
}
function menu() {
  const row = (icon, label, act, note = '') => `<button class="item" ${act}>${glyph(icon)}<b>${label}</b><span>${note}</span></button>`;
  const sound = row('settings', 'Settings', 'data-do="settings"');
  if (s.ch && duel && duel.day) return show(`${bar(`Daily puzzle #${duel.day}`, `You: ${tally(s.ch.waves * 100)}`)}
    <div class="ups">${row('update', 'Start again', `data-daily="${duel.day}"`)}${sound}${row('home', 'Back to my game', 'data-do="leaveDuel"')}</div>`, 'sheet');
  if (s.ch) return show(`${bar('Challenge', `You: ${tally(s.ch.waves * 100)}${s.ch.target ? `. Friend: ${tally(s.ch.target)}` : ''}`)}
    <div class="ups">${row('update', 'Start again', `data-duel="${duel.code}"`)}${sound}${row('home', 'Back to my game', 'data-do="leaveDuel"')}</div>`, 'sheet');
  show(`${bar('Facet', `Furthest: ${place(s.top)}`)}<div class="ups">
    ${s.top < 3 ? '' : row('tactics', 'Tactics', 'data-do="tactics"', 'Shapes on a chessboard')}${s.top < 8 ? '' : row('daily', 'Daily puzzle', 'data-do="dailyIntro"', dailyOpen() ? '<mark>New</mark>' : s.daily && s.daily.day >= today() - 1 && s.daily.streak > 1 ? `${s.daily.streak}-day streak` : 'Done today')}${s.top < 8 || Portal.cg ? '' : row('send', 'Challenge a friend', 'data-do="challengeIntro"')}${s.top < 3 ? '' : row('trophy', 'Achievements', 'data-do="achievements"', Core.readyMedals(s).length ? `<mark>${Core.readyMedals(s).length} to claim</mark>` : `${medalTotal()} of ${Object.keys(Core.MEDALS).length * 3}`)}${s.top < 3 ? '' : row('chart', 'Your stats', 'data-do="statsPage"')}${s.top < 8 ? '' : row('perks', 'Perk road', 'data-do="perkList"', Core.perksOwed(s) ? '<mark>Free pick</mark>' : Core.perkReady(s) ? '<mark>Ready</mark>' : `${s.perks.length} of ${Object.keys(Core.PERKS).length}`)}${medalTotal() < 1 ? '' : row('palette', 'Themes', 'data-do="themes"', (THEMES[s.theme] || THEMES.day).name)}${row('book', 'Shapes and enemies', 'data-do="guide"')}${row('help', 'How to play', 'data-do="howTo"')}${sound}
    ${canInstall() ? row('install', 'Install app', 'data-do="install"') : ''}${!Portal.cg && newer ? row('update', 'Update now', 'data-do="update"', 'New version') : ''}</div>
    <p class="hint">${Portal.cg ? "Saved after every wave." : "Saved on this device after every wave."}</p>`, 'sheet');
}
/* ---------- settings ---------- */
const item = (icon, label, act, note = '') => `<button class="item" ${act}>${glyph(icon)}<b>${label}</b><span>${note}</span></button>`;
const pct = v => v ? `${Math.round(v * 100)}%` : 'Off';
function settings() {
  const slide = (k, label, icon) => `<label class="set">${glyph(icon)}<b>${label}</b><input type="range" min="0" max="10" step="1" value="${Math.round(vol(k) * 10)}" data-vol="${k}"><output>${pct(vol(k))}</output></label>`;
  const flip = (k, label, icon, on, note = '') => `<button class="item" data-flip="${k}" role="switch" aria-checked="${on}">${glyph(icon)}<b>${label}${note ? `<small>${note}</small>` : ''}</b><i class="sw${on ? ' on' : ''}"></i></button>`;
  show(`${bar('Settings', '')}
    <h3>Sound</h3><div class="ups">${slide('music', 'Music', 'music')}${slide('fx', 'Effects', 'sound')}</div>
    <h3>Play</h3><div class="ups">${'vibrate' in navigator ? flip('buzz', 'Vibration', 'vibrate', s.buzz ?? !!s.sound) : ''}${flip('still', 'Reduce motion', 'still', calm, sysCalm ? 'Your device asks for less motion' : '')}${s.top < 1 ? '' : item('gauge', 'Difficulty', battle ? 'disabled' : 'data-do="difficulty"', (Core.MODES[s.mode] || Core.MODES.normal).name)}${medalTotal() < 1 ? '' : item('palette', 'Themes', 'data-do="themes"', (THEMES[s.theme] || THEMES.day).name)}</div>
    <h3>About</h3><div class="ups">${item('help', 'How to play', 'data-do="howTo"')}${item('legal', 'Privacy and terms', 'data-do="legal"')}${Portal.cg ? '' : newer ? item('update', 'Update now', 'data-do="update"', 'New version') : item('update', 'Check for updates', 'data-do="check"', VERSION)}${canInstall() ? item('install', 'Install app', 'data-do="install"') : ''}</div>
    <p class="hint">Facet ${VERSION}. ${Portal.cg ? 'Your progress is saved after every wave.' : 'Your progress is saved on this device after every wave. Nothing is sent anywhere.'} Font: Manrope, under the SIL Open Font License.</p>`, 'sheet');
}
function flip(k) {
  if (k === 'buzz') { s.buzz = !(s.buzz ?? !!s.sound); if (s.buzz) buzz(30); }
  else if (!sysCalm) { s.still = !s.still; prefs(); }
  else toast('Your device is set to reduce motion');
  store(); settings();
}
function howTo() {
  const step = (art, title, text) => `<div class="perk">${art}<span><b>${title}</b>${text}</span></div>`;
  show(`${bar('How to play', 'Five things to know')}<div class="ups">
    ${step('<canvas data-shape="tri"></canvas>', 'Place shapes', 'Drag a shape from the bottom onto the board. It attacks enemies coming down its column.')}
    ${step('<canvas data-piece="circ,2"></canvas>', 'Merge twins', 'Drop a shape on its twin, the same shape at the same level, to make one stronger shape.')}
    ${step('<canvas data-foe="basic"></canvas>', 'Hold the wall', 'Press Fight. Enemies walk down the columns, and each one that reaches your wall damages it. Stop them all to clear the wave.')}
    ${step('<canvas data-evo="tria"></canvas>', 'Evolve', `Every ${Core.EVOLVE} levels a shape evolves and you choose its new power.`)}
    ${step(`<canvas data-foe="${Object.keys(Core.BOSSES)[0]}"></canvas>`, 'Beat the boss', `Clear ${Core.WAVES} waves to finish a sector. A boss guards the last one. Energy buys shapes. Shards buy upgrades, and together with energy they buy perks on the perk road.`)}
  </div><div class="stack"><button class="primary" data-do="close">Got it</button></div>`, 'sheet');
}
function guide() {
  const open = Core.unlocked(s), entry = ([k, E]) => `<div class="perk"><canvas data-foe="${k}"></canvas><span><b>${E.name}</b>${E.text}</span></div>`;
  show(`${bar('Shapes and enemies', `Shapes evolve every ${Core.EVOLVE} levels`)}<div class="ups">${Object.entries(Core.TYPES).filter(([, T]) => !T.from).map(([k, T]) => `<div class="perk"><canvas data-shape="${k}"></canvas><span><b>${T.name}</b>${open.includes(k) ? T.text : `Unlocks in sector ${T.sector}.`}</span></div>`).join('')}</div>
    <h3>Fusions</h3><p class="hint">Two different shapes can fuse once both have finished evolving: level 40, all four choices made, and the same level. Drop one on the other.</p><div class="ups">${Object.entries(Core.TYPES).filter(([, T]) => T.from).map(([k, T]) => `<div class="perk"><canvas data-shape="${k}"></canvas><span><b>${T.name}</b>${T.from.map(q => Core.TYPES[q].name).join(' + ')}. ${T.text}</span></div>`).join('')}</div>
    <h3>Enemies</h3><div class="ups">${Object.entries(Core.ENEMIES).filter(([k]) => k !== 'boss').map(entry).join('')}</div>
    <h3>Bosses</h3><p class="hint">One ends each sector. They switch columns, and one breach ends the wave. Giants take over from sector 7.</p><div class="ups">${Object.entries(Core.BOSSES).map(entry).join('')}</div>`, 'sheet');
}
const DO = {
  close, legal, dailyIntro, shareDaily, upgrades: () => upgrades(), achievements: () => achievements(), themes, statsPage, difficulty, fuseYes, fuseSwap: () => { const q = fusing; close(); tryDrop({ cell: q.from }, q.to, null, true); }, relax: () => pickMode('relaxed'), guide, choosePerk, perkList, update, challengeIntro, leaveDuel, sendDuel, duelBack: () => duelOver(),
  async check() { const r = await checkUpdate(); if (r === null) toast("Couldn't check. Are you online?"); else if (r) menu(); else toast('You have the latest version'); },
  settings, howTo,
  wipe() { show('<h2>Start over?</h2><p>This erases your board, shards, upgrades, perks and achievements for good.</p><div class="stack"><button class="primary" data-do="close">Keep my progress</button><button data-do="wipeYes">Erase everything</button></div>'); },
  wipeYes() { const on = s.sound, tune = s.music; battle = picked = drag = banner = evo = null; fx = []; timers = []; ghosts = []; vis.forEach((_, i) => { vis[i] = rest(); }); cards.length = 0; const rev = s.rev; told = null; s = Core.newGame(); s.sound = on; s.music = tune; s.rev = rev; paint(s.theme); store(); layout(); close(); },
  async install() {
    if (!installEvt) return toast('Tap Share, then Add to Home Screen');
    installEvt.prompt(); await installEvt.userChoice; installEvt = null; menu();
  },
};
$('modal').addEventListener('click', e => {
  if (e.target === $('modal')) return s.ch && !battle && s.hp <= 0 ? undefined : close(); // a finished challenge needs a choice
  const b = e.target.closest('button'); if (!b) return;
  wake();
  if (b.dataset.take) takeRoad(b.dataset.take);
  else if (b.dataset.form) takeForm(b);
  else if (b.dataset.medal) claim(b.dataset.medal);
  else if (b.dataset.theme) pickTheme(b.dataset.theme);
  else if (b.dataset.mode) pickMode(b.dataset.mode);
  else if (b.dataset.flip) flip(b.dataset.flip);
  else if (b.dataset.duel) enterDuel(b.dataset.duel);
  else if (b.dataset.daily) enterDuel(Core.dailyOf(+b.dataset.daily), +b.dataset.daily);
  else if (b.dataset.up && Core.buyUpgrade(s, b.dataset.up)) { tone(523, 0.3, 'triangle', 0.14, 1046); buzz(15); store(); layout(); refresh(); upgrades(b.dataset.up); }
  else if (b.dataset.do) DO[b.dataset.do]();
});
// The volume sliders: sound follows the slider while it moves; the save waits until it is let go.
$('modal').addEventListener('input', e => {
  const k = e.target.dataset.vol; if (!k) return;
  const v = e.target.value / 10; s.vol = { fx: vol('fx'), music: vol('music'), [k]: v };
  if (k === 'fx') s.sound = v > 0; else s.music = v > 0;
  e.target.nextElementSibling.textContent = pct(v); wake();
});
$('modal').addEventListener('change', e => { if (!e.target.dataset.vol) return; store(); if (e.target.dataset.vol === 'fx') sfx('place'); });
addEventListener('keydown', e => { if (e.key === 'Escape' && titleOn()) return; if (e.key === 'Escape' && !Portal.cg) { /* portals keep Escape for themselves */ if ($('modal').hidden) menu(); else if (!(s.ch && !battle && s.hp <= 0)) close(); } });

/* ---------- pointer: drag, or tap a shape and then tap where it goes ---------- */
const at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / L.css, y: (e.clientY - r.top) / L.css }; };
cv.addEventListener('pointerdown', e => {
  if (drag || !ready) return;
  if (evo) { if (evo.t < EVO.back) evo.t = Math.max(evo.t, EVO.burst + 0.5) > EVO.burst + 0.5 ? EVO.back : EVO.burst - 0.001; return; }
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
  else if (!s.ch && d.src.cell !== undefined && sellOver(d)) { const v = Core.sell(s, d.src.cell); vis[d.src.cell] = rest(); burst(d.rx, d.ry, FILL[d.piece.t], 14); fly(d.rx, d.ry, 6); toast(`Sold for ${fmt(v)} energy`); tone(400, 0.12, 'triangle', 0.1, 250); store(); refresh(); }
  else { if (d.src.cell !== undefined) Object.assign(vis[d.src.cell], from); refresh(); }
});
cv.addEventListener('pointercancel', () => { if (drag && drag.src.cell !== undefined && drag.moved) Object.assign(vis[drag.src.cell], { x: drag.rx, y: drag.ry }); drag = null; refresh(); });

$('fightBtn').onclick = fight;
$('coach').onclick = () => { learnt($('coach').dataset.id); refresh(); };
$('upBtn').onclick = () => { picked = null; learnt('up'); refresh(); upgrades(); };
$('menuBtn').onclick = menu;
$('leaveBtn').onclick = leaveDuel;
$('rerollBtn').onclick = () => { wake(); picked = null; learnt('reroll'); if (Core.reroll(s)) { cards.fresh = true; tone(300, 0.1, 'triangle', 0.1, 450); store(); refresh(); } };

/* ---------- updates ---------- */
let newer = false, checked = 0;
// true: a newer version is out, false: up to date, null: could not check
async function checkUpdate() {
  checked = Date.now(); if (Portal.cg) return false; // the portal hosts and updates the files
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
  if (battle || !ready || s.ch || titleOn()) return;
  const got = Core.collectAway(s); store(); refresh();
  if (got && $('modal').hidden) show(`<h2>Welcome back</h2><p>Your base gathered ${fmt(got.energy)} energy while you were away. It stores up to ${Core.awayHours(s)} hours' worth.</p><div class="stack"><button class="primary" data-do="close">Continue</button></div>`);
}
document.addEventListener('visibilitychange', () => { Snd.pause(document.hidden); if (document.hidden) { store(); if (battle && $('modal').hidden) menu(); } else { welcome(); if (Date.now() - checked > 60000) checkUpdate(); } });
let installEvt;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const canInstall = () => !Portal.cg && !installed() && (installEvt || isIOS);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
addEventListener('appinstalled', () => { installEvt = null; toast('Installed'); });
if ('serviceWorker' in navigator && !Portal.cg) navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline mode unavailable', e));
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- title screen ---------- */
// The six shapes swing in around a fused one, then the name and buttons rise. Shown at start-up only.
const titleOn = () => !$('title').hidden && !$('title').classList.contains('out');
let logoT = 0, logoRaf = 0;
function title() {
  const fresh = !s.top && !s.merges && !s.w;
  $('playBtn').firstChild.textContent = fresh ? 'Play' : 'Continue';
  $('playWhere').textContent = fresh ? 'New game' : `Sector ${Core.sectorOf(s.w)} · wave ${s.w % Core.WAVES + 1}`;
  $('tTactics').hidden = s.top < 3; $('tDaily').hidden = s.top < 8 || Portal.cg;
  $('tDaily').innerHTML = `Daily puzzle${dailyOpen() ? '<i></i>' : ''}`;
  $('titleMore').hidden = $('tTactics').hidden && $('tDaily').hidden;
  $('title').hidden = false; $('title').classList.remove('out'); document.body.classList.add('titled');
  logoT = calm ? 9 : 0; let at = performance.now();
  const spin = now => { logoT += Math.min(0.05, (now - at) / 1000); at = now; drawLogo(); if (!$('title').hidden) logoRaf = requestAnimationFrame(spin); };
  cancelAnimationFrame(logoRaf); logoRaf = requestAnimationFrame(spin);
}
function drawLogo() {
  const c = $('logo'), d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
  if (c.width !== Math.round(w * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
  const g = c.getContext('2d'), t = logoT, mx = w / 2, R = Math.min(w * 0.3, h * 0.34), my = Math.max(h * 0.5, h - R * 1.5); // sits just above the name
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  const spin = calm ? 0 : t * 0.18;
  if (Myth.on) { // a rangoli drawn around the shapes
    const k = clamp((t - 0.2) / 1.2, 0, 1), turn = calm ? 0 : -t * 0.07;
    g.save(); g.translate(mx, my); g.globalAlpha = k;
    g.rotate(turn); for (let i = 0; i < 24; i++) { const a = i * TAU / 24; g.fillStyle = i % 2 ? FILL.tri : FILL.circ; g.globalAlpha = k * 0.28; g.beginPath(); g.ellipse(Math.cos(a) * R * 1.42, Math.sin(a) * R * 1.42, R * 0.13, R * 0.055, a, 0, TAU); g.fill(); }
    g.rotate(-turn * 2); g.fillStyle = INK; for (let i = 0; i < 36; i++) { const a = i * TAU / 36; g.globalAlpha = k * 0.22; g.beginPath(); g.arc(Math.cos(a) * R * 1.62, Math.sin(a) * R * 1.62, 2.2, 0, TAU); g.fill(); }
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + Math.PI / 8; g.fillStyle = FILL.hex; g.globalAlpha = k * 0.16; g.beginPath(); g.ellipse(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62, R * 0.34, R * 0.13, a, 0, TAU); g.fill(); }
    g.restore(); g.globalAlpha = 1;
  }
  g.strokeStyle = LINE; g.globalAlpha = clamp((t - 0.4) * 2, 0, 1) * 0.6; g.lineWidth = 2; g.setLineDash([3, 9]);
  g.beginPath(); g.arc(mx, my, R, 0, TAU); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
  KINDS.forEach((k, i) => {
    const e = outBack(clamp((t - i * 0.11) / 0.65, 0, 1)), a = -Math.PI / 2 + i * TAU / 6 + spin;
    if (e <= 0) return;
    const bob = calm ? 0 : Math.sin(t * 1.7 + i * 1.1) * R * 0.035;
    piece(g, { t: k, l: 1 }, mx + Math.cos(a) * R * e, my + Math.sin(a) * R * e + bob, R * 0.25 * Math.min(1, e), false);
  });
  const k = outBack(clamp((t - 0.8) / 0.7, 0, 1));
  if (k > 0) { g.save(); g.translate(mx, my); g.rotate(calm ? 0 : Math.sin(t * 0.6) * 0.08); piece(g, { t: 'laser', l: 40 }, 0, 0, R * 0.42 * k, false); g.restore(); }
}
function leaveTitle(then) {
  wake(); Snd.mode('calm');
  $('title').classList.add('out'); document.body.classList.remove('titled');
  setTimeout(() => { $('title').hidden = true; cancelAnimationFrame(logoRaf); }, calm ? 0 : 340);
  then();
}
$('playBtn').onclick = () => leaveTitle(() => { welcome(); if (Core.perksOwed(s) && $('modal').hidden) choosePerk(); });
$('tTactics').onclick = () => leaveTitle(() => DO.tactics());
$('tDaily').onclick = () => leaveTitle(() => dailyIntro());
$('tHow').onclick = () => { wake(); howTo(); };
$('tSettings').onclick = () => { wake(); settings(); };

/* ---------- go ---------- */
load(); paint(s.theme); prefs(); layout();
async function begin() {
  await Portal.ready;
  if (Portal.locked()) { document.body.innerHTML = '<p style="font:600 20px system-ui;text-align:center;padding:40px">Facet is available only on CrazyGames.</p>'; return; }
  if (Portal.cg) { s = quickLoad(KEY) || s; paint(s.theme); ready = true; layout(); money = s.energy; cards.fresh = true; if (!openLink() && Core.perksOwed(s) && $('modal').hidden) choosePerk(); if ($('modal').hidden) Portal.play(); requestAnimationFrame(frame); return; }
  const [now, before] = (await Promise.race([Promise.all([diskLoad(KEY), diskLoad(OLD)]), new Promise(r => setTimeout(r, 3000, [null, null]))])).map(Core.upgradeSave);
  s = newest(quickLoad(KEY), now) || newest(quickLoad(OLD), before) || s;
  paint(s.theme); prefs(); ready = true;
  layout(); money = s.energy; cards.fresh = true;
  if (location.hash.length > 1) { welcome(); if (!openLink() && Core.perksOwed(s) && $('modal').hidden) choosePerk(); }
  else title();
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
