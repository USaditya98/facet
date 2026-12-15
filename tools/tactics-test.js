// Checks Facet Tactics: node tools/tactics-test.js [games]
const T = require('../tactics.js'), C = require('../core.js');
const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) process.exitCode = 1; };
const play = (a, b, seed, cap = 3000) => { const g = T.newGame(), r = C.mulberry(seed), times = [0, 0]; while (!g.over && g.ply < cap) { const t0 = Date.now(), lv = g.turn ? b : a; const x = lv === 'random' ? (q => q[Math.floor(r() * q.length)])(T.actions(g)) : T.think(g, lv, r); times[g.turn] = Math.max(times[g.turn], Date.now() - t0); T.act(g, x); } return { g, times }; };
// random games always end and replay from links
let ends = 0, same = 0, n = +process.argv[2] || 200;
for (let k = 0; k < n; k++) { const { g } = play('random', 'random', k); if (g.over) ends++; const h = T.unpack(T.pack(g)); if (h && JSON.stringify(h.board) === JSON.stringify(g.board) && JSON.stringify(h.over) === JSON.stringify(g.over)) same++; }
ok(`${n} random games all end (${ends})`, ends === n);
ok(`links replay every game exactly (${same})`, same === n);
ok('tampered link refused', T.unpack('AAAA') === null && T.unpack('zz') === null);
const lv = (a, b, games) => { let w = 0, d = 0, slow = 0; for (let k = 0; k < games; k++) { const flip = k % 2, { g, times } = play(flip ? b : a, flip ? a : b, 100 + k); const win = g.over && g.over.winner === (flip ? 1 : 0); if (win) w++; else if (!g.over || g.over.winner < 0) d++; slow = Math.max(slow, ...times); } return { w, d, games, slow }; };
for (const [a, b, g] of (process.argv[3] ? JSON.parse(process.argv[3]) : [['easy', 'random', 10], ['medium', 'easy', 10], ['hard', 'medium', 6]])) { const r = lv(a, b, g); console.log(`${a} vs ${b}: ${r.w} wins, ${r.d} draws of ${r.games}, slowest move ${r.slow} ms`); }
