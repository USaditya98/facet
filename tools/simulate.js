// Balance check: node tools/simulate.js
// "planner" rearranges the board for each wave; "careless" buys and merges but never plans.
const C = require('../core.js');

const ATT = new Set(['tri', 'circ', 'dia', 'pent', 'rocket', 'blizzard', 'laser', 'launcher']);
function mergeAll(s, n) {
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < n && !again; i++) for (let j = i + 1; j < n; j++) if (C.same(s.board[i], s.board[j])) { C.drop(s, { cell: j }, i); again = true; break; }
  }
}
function shop(s, rand, planner) {
  for (let guard = 0; guard < 400; guard++) {
    const n = C.rowsOf(s) * C.COLS;
    mergeAll(s, n);
    const count = t => s.board.filter(p => p && p.t === t).length;
    let best = null;
    s.offers.forEach((o, i) => {
      if (C.cost(o.l) > s.energy) return;
      const twin = s.board.findIndex(p => C.same(p, o)), free = s.board.findIndex((p, k) => !p && k < n);
      let v = o.t === 'tri' ? 5 : o.t === 'circ' ? 5 : 4;
      if (planner && !ATT.has(o.t) && count(o.t) >= (o.t === 'sq' ? Math.ceil(n / 12) : Math.ceil(n / 6))) v = 0.5;
      if (twin >= 0) v += 5;
      const cell = twin >= 0 ? twin : free;
      if (cell >= 0 && (!best || v > best.v)) best = { v, i, cell };
    });
    if (best && best.v > 1) { C.drop(s, { offer: best.i }, best.cell, rand); continue; }
    if (s.energy < C.cost(C.offerLevel(s)) + C.rerollCost(s)) return;
    const full = !s.board.slice(0, n).includes(null);
    if (full) {
      let low = -1;
      s.board.forEach((p, i) => { if (p && (low < 0 || p.l < s.board[low].l)) low = i; });
      if (s.board[low].l <= C.offerLevel(s)) { C.sell(s, low); continue; }
    }
    if (!C.reroll(s, rand)) return;
  }
}
function arrange(s) {
  const n = C.rowsOf(s) * C.COLS, N = C.COLS, load = Array(N).fill(1);
  for (const e of C.wave(s.w)) { const h = e.hp || C.ENEMIES[e.k].hp; load[e.col] += h; if (e.k === 'boss') { load[e.col - 1] += h * .6; load[e.col + 1] += h * .6; } }
  const ps = s.board.filter(Boolean).sort((a, b) => b.l - a.l), got = Array(N).fill(0), room = Array(N).fill(C.rowsOf(s));
  s.board.fill(null);
  const put = (p, c) => { for (let r = 0; r < C.rowsOf(s); r++) if (!s.board[r * N + c]) { s.board[r * N + c] = p; room[c]--; return; } };
  for (const p of ps.filter(p => ATT.has(p.t))) {
    let b = -1, bv = -1;
    for (let c = 0; c < N; c++) if (room[c]) { const v = p.t === 'circ' ? (load[c] + .7 * ((load[c - 1] || 0) + (load[c + 1] || 0))) / (1 + got[c]) : load[c] / (1 + got[c]) * 1.5; if (v > bv) { bv = v; b = c; } }
    put(p, b); got[b] += 2 ** (p.l - ps[0].l) * 3;
  }
  for (const p of ps.filter(p => !ATT.has(p.t))) {
    let b = -1, bv = -1;
    for (let i = 0; i < n; i++) if (!s.board[i]) { const v = p.t === 'hex' ? C.neighbours(i).reduce((a, j) => a + (s.board[j] && ATT.has(s.board[j].t) ? 2 ** s.board[j].l : 0), 0) : 0; if (v > bv) { bv = v; b = i; } }
    s.board[b] = p;
  }
}
// Fuse some of the pairs that can be fused. chance: 0 = never, 1 = always
function fuseSome(s, rand, chance = 0.4) {
  const n = C.rowsOf(s) * C.COLS;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (C.fusionOf(s.board[i], s.board[j]) && rand() < chance) C.fuse(s, i, j);
}
// forms: undefined = random, 'a' or 'b' = always that one, '' = never evolve
const grow = (s, rand, forms) => s.board.forEach((p, i) => { while (forms !== '' && C.canEvolve(p)) C.evolve(s, i, forms || 'abc'[Math.floor(rand() * 3)]); });
// only: undefined = random perks, [] = none, ['twin'] = just that one
function play(planner, seed, limit, only, goal = 80, forms, mode = 'normal') {
  const rand = C.mulberry(seed), s = C.newGame(), fights = [], losses = [];
  let secs = 0, n = 0;
  s.mode = mode; if (only) s.perks = [...only];
  while (s.top < goal && n < limit) {
    if (!only) for (const k of C.readyMedals(s)) while (C.claimMedal(s, k)) ;
    if (!only) /* buy perks when affordable */ while (C.perkReady(s) || C.perksOwed(s)) { const q = C.roadChoices(s).filter(o => C.canBuy(s, o)); if (!q.length || !C.takePerk(s, q[Math.floor(rand() * q.length)].k)) break; }
    for (const k of ['rows', 'cards', 'power', 'bounty', 'crit', 'core']) while (C.buyUpgrade(s, k, rand)) ;
    shop(s, rand, planner);
    grow(s, rand, forms); fuseSome(s, rand, play.fuse);
    if (planner) arrange(s);
    const sec = C.sectorOf(s.top) - 1, b = C.startBattle(s, rand);
    while (!b.over) { C.step(s, b, 1 / 30); b.ev.length = 0; if (b.t > 300) throw Error('battle never ends at wave ' + s.w); }
    if (!Number.isFinite(s.energy) || s.energy < 0) throw Error('bad energy');
    secs += b.t; n++;
    fights[sec] = (fights[sec] || 0) + 1; if (!b.over.win) losses[sec] = (losses[sec] || 0) + 1;
  }
  return { top: s.top, n, secs, fights, losses, board: s.board.map(p => p ? p.t + p.l : '-').join(' ') };
}
if (require.main !== module) { module.exports = { play, shop, arrange, fuseSome }; return; }
for (const planner of [true, false]) {
  const runs = Array.from({ length: 12 }, (_, i) => play(planner, i + 1, 600)), avg = f => (runs.reduce((a, r) => a + f(r), 0) / runs.length).toFixed(1);
  console.log(planner ? '\nPLANNER' : '\nCARELESS', 'waves cleared', avg(r => r.top), '| fights', avg(r => r.n), '| battle minutes', avg(r => r.secs / 60));
  console.log(' fights per sector (8 = no losses):', Array.from({ length: 10 }, (_, i) => avg(r => r.fights[i] || 0)).join('  '));
}
