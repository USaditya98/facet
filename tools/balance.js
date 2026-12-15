// Evens out difficulty wave by wave: node tools/balance.js [rounds] [players]
// Simulated players play the campaign. Waves where too many of them lose get slightly weaker enemies, and waves nobody loses get stronger ones.
// The corrections are written into core.js as TUNE.
const fs = require('fs'), path = require('path'), file = path.join(__dirname, '../core.js'), GOAL = 80;
const target = w => { const boss = w % 8 === 7; return w < 4 ? 1 : Math.max(0.55, 0.95 - w * 0.0036 - (boss ? 0.08 : 0)); };
const load = () => { for (const f of ['../core.js', './simulate.js']) delete require.cache[require.resolve(f)]; return [require('../core.js'), require('./simulate.js')]; };
function measure(players, seed0) {
  const [C, S] = load(), tries = Array(GOAL).fill(0), wins = Array(GOAL).fill(0);
  for (let k = 0; k < players; k++) {
    const rand = C.mulberry(seed0 + k), s = C.newGame(); s.seed = seed0 + k; let n = 0;
    while (s.top < GOAL && n++ < 500) {
      for (const m of C.readyMedals(s)) while (C.claimMedal(s, m));
      /* buy perks when affordable */ while (C.perkReady(s) || C.perksOwed(s)) { const q = C.roadChoices(s).filter(o => C.canBuy(s, o)); if (!q.length || !C.takePerk(s, q[Math.floor(rand() * q.length)].k)) break; }
      for (const u of ['rows', 'cards', 'power', 'bounty', 'crit', 'core']) while (C.buyUpgrade(s, u, rand));
      S.shop(s, rand, true); s.board.forEach((p, i) => { while (C.canEvolve(p)) C.evolve(s, i, 'abc'[Math.floor(rand() * 3)]); }); S.fuseSome(s, rand); if (rand() < 0.5) S.arrange(s); // an ordinary player plans about half the time
      const w = s.w, first = w === s.top, b = C.startBattle(s, rand); while (!b.over) { C.step(s, b, 1 / 30); b.ev.length = 0; if (b.t > 300) throw Error('endless at ' + w); }
      if (first) { tries[w]++; if (b.over.win) wins[w]++; }
    }
  }
  return wins.map((v, w) => tries[w] ? v / tries[w] : 1);
}
module.exports = { measure, target, GOAL };
if (require.main === module) {
  const rounds = +process.argv[2] || 4, players = +process.argv[3] || 16;
  for (let r = 0; r < rounds; r++) {
    const rate = measure(players, 1000 * (r + 1)); let text = fs.readFileSync(file, 'utf8');
    const now = JSON.parse(text.match(/const TUNE = (\[[^\]]*\]);/)[1]), was = w => now[w] || 1;
    const next = Array.from({ length: GOAL }, (_, w) => Math.round(100 * Math.max(0.55, Math.min(w < 8 ? 1 : w < 32 ? 1.3 : 2.2, was(w) * (1 + (rate[w] - target(w)) * 0.9 / Math.sqrt(1 + r))))) / 100);
    fs.writeFileSync(file, text.replace(/const TUNE = \[[^\]]*\];/, 'const TUNE = [' + next.join(', ') + '];'));
    console.log('round', r + 1, 'average miss from target', (100 * rate.reduce((a, v, w) => a + Math.abs(v - target(w)), 0) / GOAL).toFixed(1) + '%, worst waves', rate.map((v, w) => [w + 1, v, target(w)]).sort((a, b) => (a[1] - a[2]) - (b[1] - b[2])).slice(0, 4).map(q => q[0] + ': ' + Math.round(q[1] * 100) + '%').join(', '));
  }
}
