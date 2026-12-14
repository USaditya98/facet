'use strict';
const $ = id => document.getElementById(id);
const cv = $('game'), cx = cv.getContext('2d');
const TAU = Math.PI * 2, W = 400, INK = '#1B2236', BG = '#DCE4EF', SOFT = '#56607A';
const FILL = { tri: '#F0503C', circ: '#FFB31A', sq: '#14A06F', dia: '#2F7BEF', hex: '#8B4BE0' };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const COLS = Core.COLS;

/* ---------- save ---------- */
const KEY = 'facet-save';
let s;
function load() {
  const fresh = Core.newGame();
  try {
    const old = JSON.parse(localStorage.getItem(KEY));
    if (old && old.v === 1 && Array.isArray(old.board)) { s = { ...fresh, ...old, up: { ...fresh.up, ...old.up } }; return; }
  } catch { /* unreadable save: start fresh */ }
  s = fresh;
}
// Battles are never saved half-way; reopening mid-battle returns you to the planning step.
function store() {
  if (battle) return;
  s.seen = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked */ }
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
let battle = null, speed = 1, time = 0, shake = 0;
let drag = null;      // { src, piece, x, y, moved }
let picked = null;    // tapped source, waiting for a second tap
let parts = [], beams = [], rings = [], labels = [];
const pop = Array(COLS * Core.MAX_ROWS).fill(0), kick = Array(COLS * Core.MAX_ROWS).fill(0);

/* ---------- layout ---------- */
const L = {};
let scale = 1, H = 800;
function layout() {
  const box = $('stage').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2.5);
  const w = Math.round(box.width * d), h = Math.round(box.height * d);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const css = box.width / W;
  scale = w / W; H = box.height / css;
  const rows = Core.rowsOf(s), gap = 6;
  L.top = $('top').offsetHeight / css + 4;
  const bottom = H - $('bottom').offsetHeight / css - 4;
  L.shopH = 88; L.shopY = bottom - L.shopH;
  const room = L.shopY - L.top - 26;
  L.s = clamp(Math.min(66, (room - Math.max(130, room * 0.36)) / rows - gap), 30, 66);
  L.p = L.s + gap;
  L.bx = (W - COLS * L.p + gap) / 2;
  L.by = L.shopY - 12 - rows * L.p + gap;
  L.wall = L.by - 15;
  L.fh = L.wall - L.top;
  L.css = css;
  $('info').style.top = (L.wall - 10) * css + 'px';
}
const cellAt = i => ({ x: L.bx + (i % COLS) * L.p + L.s / 2, y: L.by + Math.floor(i / COLS) * L.p + L.s / 2 });
const laneX = c => L.bx + c * L.p + L.s / 2;
const foeY = p => L.top + 6 + p * (L.fh - 10);
function cellFrom(x, y) {
  const c = Math.floor((x - L.bx + 3) / L.p), r = Math.floor((y - L.by + 3) / L.p);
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
  path(c, p.t, x, y, r);
  c.fillStyle = c.strokeStyle = FILL[p.t]; c.lineJoin = 'round'; c.lineWidth = r * 0.28; c.stroke(); c.fill();
  // inner outlines appear from levels 5 and 9, so strong pieces read at a glance
  const marks = Math.min(p.t === 'tri' ? 1 : 2, Math.floor((p.l - 1) / 4));
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = Math.max(1, r * 0.06);
  for (let i = 0; i < marks; i++) { path(c, p.t, x, y, r * (1.02 - i * 0.14)); c.stroke(); }
  if (!number) return;
  c.fillStyle = p.t === 'circ' ? INK : '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `800 ${r * (p.l > 9 ? (p.t === 'tri' ? 0.64 : 0.72) : 0.86)}px ${font()}`;
  c.fillText(p.l, x, y + (p.t === 'tri' ? r * 0.24 : r * 0.05));
}
function enemy(c, k, x, y, r, flash) {
  c.fillStyle = flash ? '#6B7794' : INK; c.strokeStyle = INK; c.lineJoin = 'round'; c.lineWidth = r * 0.2;
  const draw = () => { c.fill(); c.stroke(); };
  if (k === 'basic') { c.beginPath(); c.arc(x, y, r * 0.78, 0, TAU); draw(); }
  else if (k === 'swarm') { poly(c, x, y, r * 0.62, 3, Math.PI / 2); draw(); }
  else if (k === 'tank') { poly(c, x, y, r * 1.25, 4, Math.PI / 4); draw(); }
  else if (k === 'armor') { poly(c, x, y, r * 0.72, 6, 0); draw(); c.lineWidth = r * 0.16; poly(c, x, y, r * 1.12, 6, 0); c.stroke(); }
  else if (k === 'split') { for (const q of [-1, 1]) { poly(c, x + q * r * 0.42, y, r * 0.62, 3, q < 0 ? Math.PI : 0); draw(); } }
  else { poly(c, x, y, r * 1.5, 8, Math.PI / 8); draw(); c.fillStyle = '#F0503C'; c.beginPath(); c.arc(x, y, r * 0.5, 0, TAU); c.fill(); }
}
let fontName;
const font = () => fontName || (fontName = getComputedStyle(document.body).fontFamily);
function box(x, y, w, h, r, fill) { cx.beginPath(); cx.roundRect(x, y, w, h, r); cx.fillStyle = fill; cx.fill(); }
function words(t, x, y, size, color = INK, align = 'center', weight = 800) { cx.fillStyle = color; cx.textAlign = align; cx.textBaseline = 'middle'; cx.font = `${weight} ${size}px ${font()}`; cx.fillText(t, x, y); }

/* ---------- drawing ---------- */
function draw() {
  cx.setTransform(scale, 0, 0, scale, 0, 0);
  cx.fillStyle = BG; cx.fillRect(0, 0, W, H + 1);
  cx.save();
  if (shake && !calm) cx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  const held = drag && drag.moved ? drag : null, hover = held ? cellFrom(held.x, held.y) : -1;
  const activeSrc = held ? held.src : picked, active = activeSrc && pieceOf(activeSrc);

  // lanes
  for (let c = 0; c < COLS; c++) box(laneX(c) - L.s / 2, L.top, L.s, L.fh - 4, 10, '#E9EEF6');
  const aim = hover >= 0 ? hover : activeSrc && activeSrc.cell !== undefined ? activeSrc.cell : -1;
  if (active && aim >= 0 && !battle) {
    const c = aim % COLS, reach = active.t === 'circ' ? 1 : active.t === 'tri' || active.t === 'dia' ? 0 : -1;
    for (let q = c - reach; q <= c + reach; q++) if (q >= 0 && q < COLS) { cx.globalAlpha = 0.22; box(laneX(q) - L.s / 2, L.top, L.s, L.fh - 4, 10, FILL[active.t]); cx.globalAlpha = 1; }
  }
  if (!battle) preview();

  // wall
  const max = Core.maxHp(s), full = COLS * L.p - 6;
  box(L.bx, L.wall - 2, full, 9, 4.5, '#B9C5D6');
  const hp = clamp(s.hp / max, 0, 1);
  if (hp > 0) box(L.bx, L.wall - 2, Math.max(9, full * hp), 9, 4.5, hp < 0.35 ? '#F0503C' : INK);

  // board
  for (let i = 0; i < Core.rowsOf(s) * COLS; i++) {
    const { x, y } = cellAt(i), p = s.board[i];
    box(x - L.s / 2, y - L.s / 2, L.s, L.s, 12, i === hover ? '#fff' : '#F4F7FB');
    const mine = activeSrc && activeSrc.cell === i;
    if (active && !mine && Core.same(active, p) && !battle) { cx.lineWidth = 4; cx.strokeStyle = FILL[p.t]; cx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 7); cx.beginPath(); cx.roundRect(x - L.s / 2 + 2, y - L.s / 2 + 2, L.s - 4, L.s - 4, 10); cx.stroke(); cx.globalAlpha = 1; }
    if (picked && picked.cell === i) { cx.lineWidth = 3; cx.strokeStyle = INK; cx.beginPath(); cx.roundRect(x - L.s / 2 + 1.5, y - L.s / 2 + 1.5, L.s - 3, L.s - 3, 11); cx.stroke(); }
  }
  // hexagon links
  for (let i = 0; i < Core.rowsOf(s) * COLS; i++) if (s.board[i] && s.board[i].t === 'hex') for (const j of Core.neighbours(i)) if (s.board[j] && Core.TYPES[s.board[j].t].dmg) {
    const a = cellAt(i), b = cellAt(j); cx.strokeStyle = FILL.hex; cx.lineWidth = 6; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke();
  }
  for (let i = 0; i < Core.rowsOf(s) * COLS; i++) {
    const p = s.board[i]; if (!p || held && held.src.cell === i) continue;
    const { x, y } = cellAt(i), grow = calm ? 1 : 1 + Math.sin(pop[i] * Math.PI) * 0.3;
    piece(cx, p, x, y - kick[i] * 4, L.s * 0.31 * grow);
  }

  if (battle) drawBattle();

  for (const r of rings) { cx.globalAlpha = r.t; cx.lineWidth = 5 * r.t; cx.strokeStyle = r.c; cx.beginPath(); cx.arc(r.x, r.y, r.r * (1.15 - r.t * 0.7), 0, TAU); cx.stroke(); }
  for (const p of parts) { cx.globalAlpha = Math.min(1, p.t * 2); cx.fillStyle = p.c; cx.beginPath(); cx.arc(p.x, p.y, p.r * p.t, 0, TAU); cx.fill(); }
  for (const t of labels) { cx.globalAlpha = Math.min(1, t.t * 2); words(t.s, t.x, t.y, 17, t.c); }
  cx.globalAlpha = 1;
  cx.restore();

  shop(held);
  if (held) piece(cx, held.piece, held.x, held.y - held.lift, L.s * 0.38);
}

function preview() {
  const by = {};
  for (const e of Core.wave(s.w)) (by[e.col] = by[e.col] || {})[e.k] = (by[e.col][e.k] || 0) + 1;
  for (const c in by) {
    Object.keys(by[c]).sort((a, b) => (b === 'boss') - (a === 'boss')).forEach((k, i) => {
      const y = L.top + 22 + i * 32, x = laneX(+c);
      enemy(cx, k, x - (k === 'boss' ? 0 : 10), y, k === 'boss' ? 11 : 10);
      if (k !== 'boss') words(by[c][k], x + 14, y, 15);
    });
  }
}

function drawBattle() {
  for (const b of beams) { cx.globalAlpha = b.t * 0.7; cx.fillStyle = FILL.dia; cx.fillRect(b.x - 5 * b.t - 1, L.top, 10 * b.t + 2, b.y - L.top); }
  cx.globalAlpha = 1;
  for (const e of battle.en) {
    if (e.p <= 0) continue;
    const x = L.bx + e.x * L.p + L.s / 2, y = foeY(e.p), r = e.k === 'boss' ? 17 : 12;
    if (e.slowT > 0) { cx.fillStyle = 'rgba(47,123,239,.28)'; cx.beginPath(); cx.arc(x, y, r * 1.75, 0, TAU); cx.fill(); }
    enemy(cx, e.k, x, y, r, e.flash > 0.05);
    if (e.hp < e.max && e.k !== 'swarm') { const w = e.k === 'boss' ? 50 : 26; box(x - w / 2, y - r * 1.75 - 4, w, 4, 2, '#B9C5D6'); box(x - w / 2, y - r * 1.75 - 4, w * clamp(e.hp / e.max, 0, 1), 4, 2, '#F0503C'); }
  }
  for (const h of battle.shots) {
    const a = cellAt(h.i), q = clamp(h.age / h.life, 0, 1), tx = L.bx + h.e.x * L.p + L.s / 2, ty = foeY(h.e.p);
    const x = a.x + (tx - a.x) * q, y = a.y + (ty - a.y) * q - (h.t === 'circ' ? Math.sin(q * Math.PI) * 24 : 0);
    cx.fillStyle = FILL[h.t]; cx.beginPath(); cx.arc(x, y, h.t === 'circ' ? 7 : 4.5, 0, TAU); cx.fill();
  }
}

function shop(held) {
  if (held && held.src.cell !== undefined) {
    const over = held.y > L.shopY;
    box(12, L.shopY, W - 24, L.shopH, 16, over ? INK : '#C9D3E1');
    return words(`Drop here to sell for ${fmt(Core.sellValue(held.piece))}`, W / 2, L.shopY + L.shopH / 2, 17, over ? '#fff' : INK);
  }
  if (battle) return words(`Wave earnings ${fmt(battle.earned)}`, W / 2, L.shopY + L.shopH / 2, 18, SOFT);
  const w = cardW();
  s.offers.forEach((o, i) => {
    const x = cardX(i), can = s.energy >= Core.cost(o.l), sel = picked && picked.offer === i;
    box(x, L.shopY, w, L.shopH, 16, '#fff');
    if (sel) { cx.lineWidth = 3; cx.strokeStyle = INK; cx.beginPath(); cx.roundRect(x + 1.5, L.shopY + 1.5, w - 3, L.shopH - 3, 15); cx.stroke(); }
    if (held && held.src.offer === i) return;
    cx.globalAlpha = can ? 1 : 0.35;
    piece(cx, o, x + w / 2, L.shopY + 34, 19);
    cx.globalAlpha = 1;
    words(fmt(Core.cost(o.l)), x + w / 2, L.shopY + 72, 16, can ? INK : SOFT);
  });
}

/* ---------- effects ---------- */
function burst(x, y, c, n) {
  if (calm) n = Math.ceil(n / 3);
  for (let i = 0; i < n && parts.length < 260; i++) { const a = Math.random() * TAU, v = 40 + Math.random() * 150; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2 + Math.random() * 4, t: 1, c }); }
}
function events() {
  for (const v of battle.ev) {
    const x = v.e && L.bx + v.e.x * L.p + L.s / 2, y = v.e && foeY(v.e.p);
    if (v.k === 'fire') {
      kick[v.i] = 1;
      if (v.t === 'dia') { const a = cellAt(v.i); beams.push({ x: a.x, y: a.y - L.s * 0.3, t: 1 }); }
      if (time - lastShot > 0.07) { lastShot = time; if (v.t === 'tri') tone(520, 0.05, 'triangle', 0.035, 380); else if (v.t === 'circ') tone(170, 0.12, 'sine', 0.07, 90); else tone(880, 0.09, 'sine', 0.025, 1200); }
    } else if (v.k === 'blast') rings.push({ x: L.bx + v.x * L.p + L.s / 2, y: foeY(v.p), r: L.p, t: 1, c: FILL.circ });
    else if (v.k === 'hit' && v.crit) labels.push({ x, y: y - 14, s: 'x3', t: 0.8, c: FILL.tri });
    else if (v.k === 'kill') { burst(x, y, INK, v.e.k === 'boss' ? 50 : 7); if (v.e.k === 'boss') { shake = 12; tone(120, 0.5, 'sawtooth', 0.12, 45); } else tone(300, 0.07, 'triangle', 0.05, 520); }
    else if (v.k === 'leak') { shake = 9; burst(x, L.wall, FILL.tri, 14); labels.push({ x, y: L.wall - 20, s: v.e.k === 'boss' ? 'Breach!' : `-${v.e.leak}`, t: 1, c: '#C7311F' }); tone(140, 0.25, 'sawtooth', 0.1, 70); buzz(40); }
  }
  battle.ev.length = 0;
}
function tick(dt) {
  time += dt; shake = Math.max(0, shake - dt * 35);
  for (let i = 0; i < pop.length; i++) { pop[i] = Math.max(0, pop[i] - dt * 4); kick[i] = Math.max(0, kick[i] - dt * 9); }
  for (const p of parts) { p.t -= dt * 2; p.x += p.vx * dt; p.y += p.vy * dt; }
  for (const b of beams) b.t -= dt * 5;
  for (const r of rings) r.t -= dt * 3.5;
  for (const l of labels) { l.t -= dt * 1.2; l.y -= dt * 28; }
  const alive = q => q.t > 0;
  parts = parts.filter(alive); beams = beams.filter(alive); rings = rings.filter(alive); labels = labels.filter(alive);
  if (battle && $('modal').hidden) {
    const n = Math.max(1, Math.ceil(dt * speed * 60));
    for (let i = 0; i < n && !battle.over; i++) Core.step(s, battle, dt * speed / n);
    events();
    $('energy').textContent = fmt(s.energy);
    if (battle.over) endBattle();
  }
}

/* ---------- actions ---------- */
const pieceOf = src => src.offer !== undefined ? s.offers[src.offer] : s.board[src.cell];
function tryDrop(src, cell) {
  const was = pieceOf(src), r = Core.drop(s, src, cell);
  picked = null;
  if (r === 'poor') toast('Not enough energy yet');
  else if (r === 'full') toast('That spot is taken. Only a matching shape and level can merge there.');
  else if (r) {
    const { x, y } = cellAt(cell);
    if (r === 'merge') {
      const l = s.board[cell].l;
      pop[cell] = 1; burst(x, y, FILL[was.t], 18); rings.push({ x, y, r: L.s, t: 1, c: FILL[was.t] });
      tone(330 * 2 ** (Math.min(l, 14) / 12), 0.16, 'triangle', 0.14); tone(495 * 2 ** (Math.min(l, 14) / 12), 0.24, 'triangle', 0.1, undefined, 0.07); buzz([10, 20, 14]);
    } else { pop[cell] = 0.5; tone(240, 0.07, 'triangle', 0.1); buzz(8); }
    store();
  }
  refresh();
}
function describe(p, cell) {
  const T = Core.TYPES[p.t];
  let n = '';
  if (T.dmg) n = cell !== undefined ? `${fmt(Core.damage(s, cell))} damage, ${T.rate} hits a second.` : '';
  if (p.t === 'dia') n += ` Slows by ${Math.round(Core.slowOf(p.l) * 100)}%.`;
  if (p.t === 'sq') n = `Energy earned +${Math.round(Core.earnOf(p.l) * 100)}%.`;
  if (p.t === 'hex') n = `Shapes beside it deal +${Math.round(Core.ampOf(p.l) * 100)}% damage.`;
  return `<b>${T.name}, level ${p.l}.</b> ${T.text} ${n}`;
}
function tip() {
  if (battle || s.w > 2) return '';
  const on = s.board.filter(Boolean);
  if (!on.length) return 'Drag a shape from below onto the board. Shapes in a column defend that column.';
  if (!s.merges && s.energy >= 10) return 'Drop a shape onto a matching one to merge them into a stronger shape.';
  if (!s.top) return 'Enemies shown above will come down those columns. Line up your shapes, then press Fight.';
  if (s.top === 1 && s.shards) return 'You earned a shard. Spend shards in Upgrades on boosts that last forever.';
  return '';
}
function refresh() {
  if (!battle && !s.offers.length) Core.fillOffers(s);
  $('energy').textContent = fmt(s.energy); $('shards').textContent = fmt(s.shards);
  $('sector').textContent = `Sector ${Core.sectorOf(s.w)}`;
  const at = s.w % Core.WAVES;
  $('pips').innerHTML = Array.from({ length: Core.WAVES }, (_, i) => `<i class="${i < at ? 'done' : i === at ? 'now' : ''}"></i>`).join('');
  $('pips').setAttribute('aria-label', `Wave ${at + 1} of ${Core.WAVES}`);
  $('fightBtn').textContent = battle ? (speed === 1 ? 'Speed up' : 'Normal speed') : at === Core.WAVES - 1 ? 'Fight boss' : 'Fight';
  $('rerollBtn').disabled = !!battle || s.energy < Core.rerollCost(s);
  $('rerollCost').textContent = `${fmt(Core.rerollCost(s))} energy`;
  $('upBtn').disabled = !!battle;
  $('upDot').hidden = !!battle || !Object.entries(Core.UPGRADES).some(([k, u]) => s.up[k] < u.max && s.shards >= u.cost(s.up[k]));
  const p = picked && pieceOf(picked), t = p ? describe(p, picked.cell) : tip();
  if (t) $('info').innerHTML = t;
  $('info').classList.toggle('on', !!t);
}
function fight() {
  wake();
  if (battle) { speed = speed === 1 ? 2.5 : 1; return refresh(); }
  if (!s.board.some(p => p && Core.TYPES[p.t].dmg)) return toast('Put at least one attacking shape on the board first');
  store(); picked = drag = null; battle = Core.startBattle(s);
  tone(260, 0.15, 'triangle', 0.12, 390); refresh();
}
function endBattle() {
  const o = battle.over; battle = null;
  Core.reroll(s, Math.random, true);
  if (o.unlock) s.offers[0].t = o.unlock;
  store(); refresh();
  if (o.win) {
    [392, 494, 587].forEach((f, i) => tone(f, 0.25, 'triangle', 0.12, f, i * 0.09));
    if (o.boss) return bossDown(o);
    toast(`Wave cleared. +${fmt(o.earned)} energy${o.shards ? `, +${o.shards} shard` : ''}`);
  } else {
    tone(220, 0.5, 'triangle', 0.12, 110);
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
    <div class="stack"><button class="primary" data-do="close">Continue</button><button data-do="upgrades">Spend shards</button></div>`);
}

/* ---------- dialogs ---------- */
let toastT;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2600); }
function show(html) {
  const y = $('modal').hidden ? 0 : $('card').scrollTop;
  $('card').innerHTML = html; $('modal').hidden = false; $('card').scrollTop = y;
  for (const c of $('card').querySelectorAll('canvas[data-shape]')) { c.width = c.height = 144; piece(c.getContext('2d'), { t: c.dataset.shape, l: 1 }, 72, 72, 46, false); }
  for (const c of $('card').querySelectorAll('canvas[data-foe]')) { c.width = c.height = 144; enemy(c.getContext('2d'), c.dataset.foe, 72, 72, 38); }
  $('card').focus({ preventScroll: true });
}
function close() { $('modal').hidden = true; refresh(); }
function upgrades() {
  show(`<h2>Upgrades</h2><p>Permanent. You have ${fmt(s.shards)} shards. Earn more by clearing new waves.</p><div style="margin-top:14px">${Object.entries(Core.UPGRADES).map(([k, u]) => {
    const l = s.up[k], max = l >= u.max, c = max ? 0 : u.cost(l);
    return `<div class="up"><div><b>${u.name}</b><span>Now: ${u.text(l)}</span>${max ? '' : `<span>Next: ${u.text(l + 1)}</span>`}</div><button data-up="${k}" aria-label="Buy ${u.name}" ${max || s.shards < c ? 'disabled' : ''}>${max ? 'Max' : `${fmt(c)}<small>shards</small>`}</button></div>`;
  }).join('')}</div><div class="stack"><button data-do="close">Done</button></div>`);
}
function menu() {
  show(`<h2>Facet</h2><p>Furthest: sector ${Core.sectorOf(s.top)}, wave ${s.top % Core.WAVES + 1}. Progress saves by itself on this device.</p>
    <div class="stack"><button class="primary" data-do="close">${battle ? 'Resume' : 'Play'}</button><button data-do="guide">Shapes and enemies</button>
    <button data-do="sound">Sound: ${s.sound ? 'on' : 'off'}</button>${canInstall() ? '<button data-do="install">Install app</button>' : ''}
    <button data-do="wipe">Start over</button></div>`);
}
function guide() {
  const open = Core.unlocked(s), foes = { basic: 'No tricks.', swarm: 'Small and fast, in threes. Circles and diamonds clear them.', tank: 'Slow with lots of health.', armor: 'Plating blocks part of every hit. Use a few high-level shapes.', split: 'Breaks into two darts, one column to each side.', boss: 'Switches columns as it comes. One breach ends the wave.' };
  show(`<h2>Your shapes</h2>${Object.entries(Core.TYPES).map(([k, T]) => `<div class="guide"><canvas data-shape="${k}"></canvas><div><b>${T.name}.</b> ${open.includes(k) ? T.text : `Unlocks in sector ${T.sector}.`}</div></div>`).join('')}
    <h2 style="margin-top:24px">Enemies</h2>${Object.entries(foes).map(([k, t]) => `<div class="guide"><canvas data-foe="${k}"></canvas><div><b>${Core.ENEMIES[k].name}.</b> ${t}</div></div>`).join('')}
    <div class="stack"><button data-do="close">Done</button></div>`);
}
const DO = {
  close, upgrades, guide,
  sound() { s.sound = !s.sound; wake(); store(); menu(); },
  wipe() { show('<h2>Start over?</h2><p>This erases your board, shards and upgrades for good.</p><div class="stack"><button class="primary" data-do="close">Keep my progress</button><button data-do="wipeYes">Erase everything</button></div>'); },
  wipeYes() { const on = s.sound; battle = picked = drag = null; s = Core.newGame(); s.sound = on; store(); layout(); close(); },
  async install() {
    if (!installEvt) return toast('Tap Share, then Add to Home Screen');
    installEvt.prompt(); await installEvt.userChoice; installEvt = null; menu();
  },
};
$('modal').addEventListener('click', e => {
  if (e.target === $('modal')) return close();
  const b = e.target.closest('button'); if (!b) return;
  wake();
  if (b.dataset.up && Core.buyUpgrade(s, b.dataset.up)) { tone(523, 0.3, 'triangle', 0.14, 1046); buzz(15); store(); layout(); refresh(); upgrades(); }
  else if (b.dataset.do) DO[b.dataset.do]();
});
addEventListener('keydown', e => { if (e.key === 'Escape') $('modal').hidden ? menu() : close(); });

/* ---------- pointer: drag, or tap a shape and then tap where it goes ---------- */
const at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / L.css, y: (e.clientY - r.top) / L.css }; };
cv.addEventListener('pointerdown', e => {
  wake();
  if (drag) return;
  const { x, y } = at(e), cell = cellFrom(x, y), off = offerFrom(x, y);
  if (battle) { if (cell >= 0) toast('You can rearrange between waves'); return; }
  const src = cell >= 0 && s.board[cell] ? { cell } : off >= 0 ? { offer: off } : null;
  if (picked && cell >= 0 && picked.cell !== cell) return tryDrop(picked, cell);
  if (!src) { picked = null; return refresh(); }
  drag = { id: e.pointerId, src, piece: pieceOf(src), x, y, x0: x, y0: y, moved: false, lift: e.pointerType === 'mouse' ? 0 : 26 };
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
    const again = picked && picked.cell === d.src.cell && picked.offer === d.src.offer;
    picked = again ? null : d.src;
    return refresh();
  }
  const cell = cellFrom(d.x, d.y);
  if (cell >= 0) tryDrop(d.src, cell);
  else if (d.src.cell !== undefined && d.y > L.shopY) { const v = Core.sell(s, d.src.cell); toast(`Sold for ${fmt(v)} energy`); tone(400, 0.12, 'triangle', 0.1, 250); store(); refresh(); }
  else refresh();
});
cv.addEventListener('pointercancel', () => { drag = null; refresh(); });

$('fightBtn').onclick = fight;
$('upBtn').onclick = () => { picked = null; upgrades(); };
$('menuBtn').onclick = menu;
$('rerollBtn').onclick = () => { wake(); picked = null; if (Core.reroll(s)) { tone(300, 0.1, 'triangle', 0.1, 450); store(); refresh(); } };

/* ---------- away earnings, install, offline ---------- */
function welcome() {
  if (battle) return;
  const got = Core.collectAway(s); store(); refresh();
  if (got && $('modal').hidden) show(`<h2>Welcome back</h2><p>Your base gathered ${fmt(got.energy)} energy while you were away. It stores up to ${Core.awayHours(s)} hours' worth.</p><div class="stack"><button class="primary" data-do="close">Continue</button></div>`);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { store(); if (battle && $('modal').hidden) menu(); } else welcome(); });
let installEvt;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const canInstall = () => !installed() && (installEvt || isIOS);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
addEventListener('appinstalled', () => { installEvt = null; toast('Installed'); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline mode unavailable', e));
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- go ---------- */
load(); layout(); welcome();
new ResizeObserver(layout).observe($('bottom'));
new ResizeObserver(layout).observe($('stage'));
let last = 0;
function frame(t) { const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; tick(dt); draw(); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
