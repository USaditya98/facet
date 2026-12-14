'use strict';
/* Game rules only: no drawing, no DOM. Shared by the app and tools/simulate.js. */
const Core = (() => {
  const COLS = 5, MAX_ROWS = 4, WAVES = 8, MAX_LEVEL = 40;

  const TYPES = {
    tri: { name: 'Triangle', sector: 1, dmg: 10, rate: 1.6, text: 'Fast shots at the nearest enemy in its column.' },
    circ: { name: 'Circle', sector: 1, dmg: 11, rate: 0.75, text: 'Slow blasts that also hit the columns on each side.' },
    sq: { name: 'Square', sector: 2, text: 'Does not fight. Raises the energy you earn from enemies.' },
    dia: { name: 'Diamond', sector: 3, dmg: 6, rate: 1, text: 'A beam that hits and slows everything in its column.' },
    hex: { name: 'Hexagon', sector: 4, text: 'Does not fight. Strengthens the shapes directly beside it.' },
  };
  const ENEMIES = {
    basic: { name: 'Drone', hp: 1, spd: 1, cost: 1, leak: 1, from: 0, text: 'No tricks.' },
    swarm: { name: 'Dart', hp: 0.35, spd: 1.6, cost: 0.45, leak: 1, from: 2, text: 'Small and fast, in threes. Circles and diamonds clear them.' },
    tank: { name: 'Slab', hp: 3.4, spd: 0.55, cost: 3, leak: 3, from: 5, text: 'Slow, with lots of health.' },
    armor: { name: 'Plated', hp: 1.3, spd: 0.8, cost: 1.8, leak: 2, from: 10, armor: true, text: 'Plating blocks part of every hit. Use a few high-level shapes.' },
    medic: { name: 'Medic', hp: 1.2, spd: 0.75, cost: 2, leak: 1, from: 13, text: 'Heals other enemies near it. Circles and diamonds can reach it behind the front line.' },
    split: { name: 'Splitter', hp: 1.4, spd: 0.8, cost: 2, leak: 2, from: 17, text: 'Breaks into two darts, one column to each side.' },
    jammer: { name: 'Jammer', hp: 1.3, spd: 0.8, cost: 2, leak: 1, from: 21, text: 'Keeps switching off the front attacker in its column. Put a second one behind it.' },
    boss: { name: 'Boss', hp: 1, spd: 0.42, cost: 0, leak: 99, from: 999 },
  };
  // Bosses take turns, one per sector. All of them switch columns, and one breach ends the wave.
  const BOSSES = {
    cleave: { name: 'The Cleaver', hp: 1, text: 'Splits in two at half health. Defend more than one column.' },
    bulwark: { name: 'The Bulwark', hp: 0.8, text: 'Its shield blocks whole hits, big or small, and returns once at half health. Fast triangles break it soonest.' },
    brood: { name: 'The Brood', hp: 0.85, text: 'Keeps calling darts into the columns around it. Bring circles or diamonds.' },
    hush: { name: 'The Hush', hp: 0.85, text: 'Switches off every shape in its column for a moment. Spread your damage out.' },
  };
  const SHIELD = 14;
  const UPGRADES = {
    power: { name: 'Sharper edges', max: 60, cost: l => Math.ceil(3 * 1.35 ** l), text: l => `All damage +${l * 12}%` },
    bounty: { name: 'Salvage', max: 60, cost: l => Math.ceil(3 * 1.4 ** l), text: l => `Energy earned +${l * 10}%` },
    core: { name: 'Thicker wall', max: 10, cost: l => Math.ceil(2 * 1.5 ** l), text: l => `Wall strength ${10 + l * 3}` },
    rows: { name: 'More ground', max: 2, cost: l => [8, 45][l], text: l => `Board has ${2 + l} rows` },
    cards: { name: 'Wider choice', max: 1, cost: () => 15, text: l => `${3 + l} shapes on offer` },
    crit: { name: 'Lucky strike', max: 10, cost: l => Math.ceil(4 * 1.5 ** l), text: l => `${l * 3}% chance of triple damage` },
    night: { name: 'Night shift', max: 5, cost: l => Math.ceil(3 * 1.6 ** l), text: l => `Energy builds up for ${4 + l * 2} hours while away` },
  };

  // One is chosen after each boss. "sector" is the earliest sector it can be offered in.
  const PERKS = {
    twin: { name: 'Twin points', text: 'Triangles shoot two enemies at once, but fire 10% slower.' },
    wide: { name: 'Shockwave', text: 'Circle blasts reach further and hit the side columns at full strength.' },
    golden: { name: 'Golden corners', sector: 2, text: 'Squares also strengthen the shapes beside them by 35%.' },
    refund: { name: 'Front-line forge', text: 'Merging in the front row pays back a quarter of the shape\'s cost.' },
    finisher: { name: 'Finisher', text: 'Enemies below 20% health are destroyed at once. Bosses are immune.' },
    lone: { name: 'Lone wolf', text: 'A shape with nothing beside it, above it or below it deals 60% more damage.' },
    flanks: { name: 'Strong flanks', text: 'Shapes in the two outer columns deal 40% more damage.' },
    spikes: { name: 'Spiked wall', text: 'When an enemy hits the wall, everything else in that column is badly hurt.' },
    mender: { name: 'Night masons', text: 'Clearing a wave repairs the wall by 3.' },
    hunter: { name: 'Boss hunter', text: 'Bosses take 75% more damage.' },
    freeroll: { name: 'Fresh stock', text: 'Your first reroll before each wave is free.' },
    chill: { name: 'Deep chill', sector: 3, text: 'Slowed enemies take 25% more damage from everything.' },
    spectrum: { name: 'Full spectrum', sector: 4, text: 'With all five kinds of shape on your board, all damage is up 25%.' },
  };

  const mulberry = s => () => {
    s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };

  /* ---------- numbers ---------- */
  const sectorOf = w => Math.floor(w / WAVES) + 1;
  const hpBase = w => 30 * 1.23 ** w;
  const waveReward = w => 24 * 1.13 ** w;
  const power = l => 2.15 ** (l - 1);
  const cost = l => 10 * 2 ** (l - 1);
  const rowsOf = s => 2 + s.up.rows;
  const maxHp = s => 10 + s.up.core * 3;
  const ampOf = l => 0.2 + 0.06 * l;
  const earnOf = l => 0.08 * l;

  function newGame() {
    const s = {
      v: 1, w: 0, top: 0, hp: 10, energy: 45, shards: 0, board: Array(COLS * MAX_ROWS).fill(null),
      up: Object.fromEntries(Object.keys(UPGRADES).map(k => [k, 0])), offers: [], perks: [], seed: Math.floor(Math.random() * 2 ** 31), rolled: false, merges: 0, sound: true, seen: Date.now(),
    };
    s.offers = [{ t: 'tri', l: 1 }, { t: 'tri', l: 1 }, { t: 'circ', l: 1 }];
    return s;
  }

  /* ---------- perks ---------- */
  const has = (s, k) => s.perks.includes(k);
  const perkPool = s => Object.keys(PERKS).filter(k => !has(s, k) && (PERKS[k].sector || 1) <= sectorOf(s.top));
  // Worked out from progress, so bases that beat bosses before perks existed get their picks too.
  const perksOwed = s => Math.min(perkPool(s).length, Math.max(0, Math.floor(s.top / WAVES) - s.perks.length));
  // The same three stay on offer until one is taken, even after reopening the app.
  function perkChoices(s) {
    const r = mulberry(s.seed + s.perks.length * 101), pool = perkPool(s);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool.slice(0, 3);
  }
  function takePerk(s, k) {
    if (!perksOwed(s) || !perkChoices(s).includes(k)) return false;
    s.perks.push(k); return true;
  }

  const unlocked = s => Object.keys(TYPES).filter(t => TYPES[t].sector <= sectorOf(s.top));
  const topLevel = s => Math.max(1, ...s.board.map(p => p ? p.l : 0));
  // Offers keep pace with the base, so late play never needs hundreds of tiny buys.
  const offerLevel = s => Math.max(1, topLevel(s) - 3);
  const rerollCost = s => has(s, 'freeroll') && !s.rolled ? 0 : Math.ceil(cost(offerLevel(s)) * 0.3);
  function offer(s, rand = Math.random) {
    const bag = [];
    for (const t of unlocked(s)) for (let i = 0; i < ({ tri: 4, circ: 3, dia: 3, sq: 2, hex: 2 })[t]; i++) bag.push(t);
    return { t: bag[Math.floor(rand() * bag.length)], l: offerLevel(s) };
  }
  function fillOffers(s, rand) { while (s.offers.length < 3 + s.up.cards) s.offers.push(offer(s, rand)); }
  function reroll(s, rand, free) {
    if (!free) { if (s.energy < rerollCost(s)) return false; s.energy -= rerollCost(s); s.rolled = true; }
    s.offers = []; fillOffers(s, rand); return true;
  }

  /* ---------- board ---------- */
  const same = (a, b) => a && b && a.t === b.t && a.l === b.l && a.l < MAX_LEVEL;
  const refundOf = (s, cell, l) => has(s, 'refund') && cell < COLS ? cost(l) * 0.25 : 0;
  // src is {offer:i} or {cell:i}. Returns 'place' | 'merge' | 'swap' | 'poor' | 'full' | null
  function drop(s, src, cell, rand) {
    if (cell < 0 || cell >= rowsOf(s) * COLS) return null;
    const there = s.board[cell];
    if (src.offer !== undefined) {
      const o = s.offers[src.offer];
      if (!o) return null;
      if (s.energy < cost(o.l)) return 'poor';
      if (there && !same(there, o)) return 'full';
      s.energy -= cost(o.l);
      s.board[cell] = { t: o.t, l: there ? o.l + 1 : o.l };
      if (there) { s.merges++; s.energy += refundOf(s, cell, o.l); }
      s.offers[src.offer] = offer(s, rand);
      return there ? 'merge' : 'place';
    }
    if (src.cell === cell) return null;
    const p = s.board[src.cell];
    if (!p) return null;
    if (same(p, there)) { s.board[cell] = { t: p.t, l: p.l + 1 }; s.board[src.cell] = null; s.merges++; s.energy += refundOf(s, cell, p.l); return 'merge'; }
    s.board[cell] = p; s.board[src.cell] = there;
    return there ? 'swap' : 'place';
  }
  const sellValue = p => Math.floor(cost(p.l) * 0.6);
  function sell(s, cell) { const p = s.board[cell]; if (!p) return 0; s.board[cell] = null; const v = sellValue(p); s.energy += v; return v; }

  function neighbours(i) {
    const c = i % COLS, out = [];
    if (c > 0) out.push(i - 1);
    if (c < COLS - 1) out.push(i + 1);
    if (i >= COLS) out.push(i - COLS);
    if (i < COLS * (MAX_ROWS - 1)) out.push(i + COLS);
    return out;
  }
  function boost(s, i) {
    let b = 1, alone = true;
    for (const j of neighbours(i)) {
      const p = s.board[j]; if (!p) continue;
      alone = false;
      if (p.t === 'hex') b += ampOf(p.l);
      else if (p.t === 'sq' && has(s, 'golden')) b += 0.35;
    }
    if (alone && has(s, 'lone')) b += 0.6;
    if (has(s, 'flanks') && (i % COLS === 0 || i % COLS === COLS - 1)) b += 0.4;
    if (has(s, 'spectrum') && Object.keys(TYPES).every(t => s.board.some(p => p && p.t === t))) b *= 1.25;
    return b;
  }
  const damage = (s, i) => { const p = s.board[i]; return TYPES[p.t].dmg ? TYPES[p.t].dmg * power(p.l) * boost(s, i) * (1 + s.up.power * 0.12) : 0; };
  const rateOf = (s, t) => TYPES[t].rate * (t === 'tri' && has(s, 'twin') ? 0.9 : 1);
  const slowOf = l => Math.min(0.7, 0.32 + 0.03 * l);
  const earnMult = s => (1 + s.up.bounty * 0.1) * (1 + s.board.reduce((a, p) => a + (p && p.t === 'sq' ? earnOf(p.l) : 0), 0));

  function buyUpgrade(s, k, rand) {
    const u = UPGRADES[k], l = s.up[k];
    if (l >= u.max || s.shards < u.cost(l)) return false;
    s.shards -= u.cost(l); s.up[k]++;
    if (k === 'core') s.hp += 3;
    if (k === 'cards') fillOffers(s, rand);
    return true;
  }

  /* ---------- waves: the same number always gives the same wave, so a lost wave can be studied ---------- */
  function wave(w) {
    const r = mulberry(w * 7919 + 17), boss = w % WAVES === WAVES - 1;
    const list = [];
    let budget = (6 + Math.min(14, w * 0.4)) * (boss ? 0.5 : 1);
    const total = budget * (boss ? 2 : 1);
    const pool = Object.keys(ENEMIES).filter(k => ENEMIES[k].from <= w);
    // A wave favours one or two enemy kinds and, often, only some columns.
    const kinds = [pool[Math.floor(r() * pool.length)], pool[Math.floor(r() * pool.length)]];
    // Medics only make sense with someone to heal.
    if (kinds[0] === 'medic') kinds.reverse();
    if (kinds[0] === 'medic') kinds[0] = 'tank';
    let cols = [0, 1, 2, 3, 4];
    const shape = r();
    if (w > 1 && shape < 0.65) { cols.sort(() => r() - 0.5); cols = cols.slice(0, shape < 0.3 ? 2 : 3); }
    const span = 9 + Math.min(5, w * 0.1);
    while (budget > 0.2) {
      const k = kinds[r() < 0.6 ? 0 : 1], col = cols[Math.floor(r() * cols.length)];
      const at = r() * span, n = k === 'swarm' ? 3 : 1;
      for (let i = 0; i < n; i++) list.push({ k, col, at: at + i * 0.35 });
      budget -= ENEMIES[k].cost * n;
    }
    if (boss) list.push({ k: 'boss', boss: bossOf(w), col: 2, at: 2, hp: total * 0.55 * BOSSES[bossOf(w)].hp });
    list.sort((a, b) => a.at - b.at);
    return list;
  }

  const bossOf = w => Object.keys(BOSSES)[(sectorOf(w) - 1) % 4];
  // Enemy kinds that appear for the first time in wave w.
  const firsts = [];
  function introduces(w) {
    while (firsts.length <= w) {
      const known = new Set(firsts.flat());
      firsts.push([...new Set(wave(firsts.length).map(e => e.k))].filter(k => k !== 'boss' && !known.has(k)));
    }
    return firsts[w];
  }

  function startBattle(s, rand = Math.random) {
    const spawn = wave(s.w), base = hpBase(s.w);
    const sum = spawn.reduce((a, e) => a + (e.hp || ENEMIES[e.k].hp), 0);
    return { w: s.w, t: 0, spawn, next: 0, en: [], shots: [], cool: s.board.map(() => rand() * 0.4), jam: s.board.map(() => 0), base, per: waveReward(s.w) * earnMult(s) / sum, earned: 0, killed: 0, ev: [], over: null, rand };
  }

  function hurt(s, b, e, d, quiet) {
    if (e.dead) return;
    if (e.shield > 0) { e.shield--; b.ev.push({ k: e.shield ? 'block' : 'unshield', e }); return; }
    const crit = b.rand() < s.up.crit * 0.03;
    if (crit) d *= 3;
    if (e.slowT > 0 && has(s, 'chill')) d *= 1.25;
    if (e.k === 'boss' && has(s, 'hunter')) d *= 1.75;
    if (e.armor) d = Math.max(d * 0.2, d - e.armor);
    e.hp -= d; e.flash = 0.1;
    if (e.k !== 'boss' && e.hp < e.max * 0.2 && has(s, 'finisher')) e.hp = 0;
    b.ev.push({ k: 'hit', e, crit, quiet });
    if (e.hp > 0) {
      if (e.boss && !e.turned && e.hp <= e.max / 2) {
        e.turned = true;
        if (e.boss === 'bulwark') { e.shield = SHIELD; e.slowT = 0; b.ev.push({ k: 'shield', e }); }
        if (e.boss === 'cleave') {
          const at = e.col, twin = foe(b, { k: 'boss', boss: 'cleave', col: Math.min(COLS - 1, at + 1) }, e.p, e.worth / 2, e.x);
          e.col = Math.max(0, at - 1); e.worth /= 2; e.hp /= 2; e.max = e.hp; e.half = true;
          Object.assign(twin, { hp: e.hp, max: e.hp, turned: true, half: true }); b.en.push(twin);
          b.ev.push({ k: 'cleave', e });
        }
      }
      return;
    }
    e.dead = true; b.killed++;
    const gain = e.worth * b.per;
    s.energy += gain; b.earned += gain;
    b.ev.push({ k: 'kill', e, gain });
    if (e.k === 'split') for (const side of [-1, 1]) {
      const col = Math.max(0, Math.min(COLS - 1, e.col + side));
      b.en.push(foe(b, { k: 'swarm', col }, e.p, 0, e.x));
    }
  }
  function foe(b, q, p = 0, worth, x) {
    const E = ENEMIES[q.k], hp = (q.hp || E.hp) * b.base;
    return { k: q.k, col: q.col, x: x === undefined ? q.col : x, p, hp, max: hp, spd: E.spd / 9, leak: Math.round(E.leak * (1 + (sectorOf(b.w) - 1) * 0.3)), armor: E.armor ? b.base * 0.14 : 0,
      worth: worth === undefined ? (q.hp || E.hp) : worth, slow: 0, slowT: 0, flash: 0, dead: false, hop: 3.5,
      boss: q.boss, act: q.k === 'medic' ? 0.8 : 2.5, shield: q.boss === 'bulwark' ? SHIELD : 0, turned: false };
  }
  // Special moves. "act" counts down to the next one.
  function act(s, b, e) {
    const column = () => { const o = []; for (let r = 0; r < rowsOf(s); r++) { const i = r * COLS + e.col; if (s.board[i] && TYPES[s.board[i].t].rate) o.push(i); } return o; };
    e.act = 1.6;
    if (e.k === 'medic') {
      const who = b.en.filter(q => q !== e && !q.dead && !q.boss && q.k !== 'medic' && q.hp < q.max && Math.abs(q.col - e.col) <= 1 && Math.abs(q.p - e.p) < 0.4);
      for (const q of who) q.hp = Math.min(q.max, q.hp + q.max * 0.12);
      if (who.length) b.ev.push({ k: 'heal', e, who });
    } else if (e.k === 'jammer') {
      e.act = 3;
      const i = column().find(q => b.jam[q] <= 0);
      if (i !== undefined) { b.jam[i] = 1.8; b.ev.push({ k: 'jam', e, cells: [i] }); }
    } else if (e.boss === 'brood') {
      e.act = 4.2;
      for (const d of [-1, 0, 1]) if (e.col + d >= 0 && e.col + d < COLS) b.en.push(foe(b, { k: 'swarm', col: e.col + d }, e.p, 0, e.x));
      b.ev.push({ k: 'call', e });
    } else if (e.boss === 'hush') {
      e.act = 4.5;
      const cells = column(); for (const i of cells) b.jam[i] = 2.4;
      b.ev.push({ k: 'jam', e, cells, all: true });
    } else e.act = 1e9;
  }
  const front = (b, ok) => b.en.reduce((m, e) => !e.dead && e.p > 0.02 && ok(e) && (!m || e.p > m.p) ? e : m, null);

  function step(s, b, dt) {
    if (b.over) return;
    b.t += dt;
    while (b.next < b.spawn.length && b.spawn[b.next].at <= b.t) b.en.push(foe(b, b.spawn[b.next++]));
    for (let i = 0; i < rowsOf(s) * COLS; i++) {
      const p = s.board[i];
      if (b.jam[i] > 0) { b.jam[i] -= dt; continue; }
      if (!p || !TYPES[p.t].rate) continue;
      b.cool[i] -= dt;
      if (b.cool[i] > 0) continue;
      const c = i % COLS, e = front(b, p.t === 'circ' ? q => Math.abs(q.col - c) <= 1 : q => q.col === c);
      if (!e) { b.cool[i] = 0; continue; }
      b.cool[i] += 1 / rateOf(s, p.t);
      const d = damage(s, i);
      b.ev.push({ k: 'fire', i, t: p.t, e });
      if (p.t === 'dia') for (const q of b.en.slice()) { if (q.col === c && !q.dead && q.p > 0.02) { if (!q.shield) q.slow = Math.max(q.slowT > 0 ? q.slow : 0, slowOf(p.l) * (q.k === 'boss' ? 0.5 : 1)); if (!q.shield) q.slowT = 1.3; hurt(s, b, q, d, true); } }
      else {
        b.shots.push({ t: p.t, i, e, d, age: 0, life: p.t === 'tri' ? 0.16 : 0.38 });
        const also = p.t === 'tri' && has(s, 'twin') && front(b, q => q.col === c && q !== e);
        if (also) b.shots.push({ t: 'tri', i, e: also, d, age: 0, life: 0.2 });
      }
    }
    for (const h of b.shots) {
      h.age += dt;
      if (h.age < h.life) continue;
      h.done = true;
      if (h.t === 'tri') hurt(s, b, h.e, h.d);
      else {
        const at = h.e;
        b.ev.push({ k: 'blast', x: at.x, p: at.p });
        const big = has(s, 'wide');
        for (const q of b.en.slice()) if (!q.dead && Math.abs(q.col - at.col) <= 1 && Math.abs(q.p - at.p) < (big ? 0.24 : 0.17)) hurt(s, b, q, q === at || big ? h.d : h.d * 0.65, q !== at);
      }
    }
    b.shots = b.shots.filter(h => !h.done);
    for (const e of b.en) {
      if (e.dead) continue;
      e.flash = Math.max(0, e.flash - dt); e.slowT -= dt;
      e.p += e.spd * dt * (e.slowT > 0 ? 1 - e.slow : 1);
      if (e.p > 0.06 && (e.act -= dt) <= 0) act(s, b, e);
      if (e.k === 'boss' && (e.hop -= dt) <= 0) { e.hop = 3.5; e.col = e.col === 0 ? 1 : e.col === COLS - 1 ? COLS - 2 : e.col + (b.rand() < 0.5 ? -1 : 1); }
      e.x += (e.col - e.x) * Math.min(1, dt * 5);
      if (e.p >= 1) { e.dead = true; s.hp -= e.leak; b.ev.push({ k: 'leak', e });
        if (has(s, 'spikes')) { b.ev.push({ k: 'spike', col: e.col }); for (const q of b.en.slice()) if (!q.dead && q.col === e.col) hurt(s, b, q, b.base * 3, true); } }
    }
    b.en = b.en.filter(e => !e.dead);
    if (s.hp <= 0) finish(s, b, false);
    else if (b.next >= b.spawn.length && !b.en.length) finish(s, b, true);
  }

  function finish(s, b, win) {
    const was = sectorOf(s.w);
    s.rolled = false;
    b.over = { win, shards: 0, earned: b.earned, unlock: null, boss: s.w % WAVES === WAVES - 1, from: s.w };
    if (win) {
      if (s.w >= s.top) {
        b.over.shards = b.over.boss ? 5 + was : 1;
        s.shards += b.over.shards;
        s.top = s.w + 1;
        if (sectorOf(s.top) > was) b.over.unlock = Object.keys(TYPES).find(t => TYPES[t].sector === was + 1) || null;
      }
      s.w++;
      if (sectorOf(s.w) !== was) s.hp = maxHp(s);
      else if (has(s, 'mender')) s.hp = Math.min(maxHp(s), s.hp + 3);
    } else {
      // A loss costs ground, never pieces.
      // It always pays something, so nobody can get permanently stuck.
      const least = waveReward(s.w) * earnMult(s) * 0.3;
      if (b.earned < least) { s.energy += least - b.earned; b.over.earned = least; }
      s.w = Math.max((was - 1) * WAVES, s.w - 2);
      s.hp = maxHp(s);
    }
    if (b.over.unlock) { s.offers = s.offers.map((o, i) => i ? o : { t: b.over.unlock, l: o.l }); }
  }

  const awayHours = s => 4 + s.up.night * 2;
  function collectAway(s, now = Date.now()) {
    const min = Math.min(awayHours(s) * 60, (now - s.seen) / 60000);
    s.seen = now;
    if (!(min >= 5) || !s.top) return null;
    const energy = Math.floor(waveReward(s.w) * earnMult(s) * 0.02 * min);
    s.energy += energy;
    return { energy, min: Math.floor(min) };
  }

  return { COLS, MAX_ROWS, WAVES, TYPES, ENEMIES, BOSSES, SHIELD, bossOf, introduces, UPGRADES, PERKS, has, perksOwed, perkChoices, takePerk, refundOf, rateOf, mulberry, sectorOf, cost, rowsOf, maxHp, ampOf, earnOf, slowOf, newGame, unlocked, offerLevel, rerollCost,
    fillOffers, reroll, same, drop, sell, sellValue, neighbours, boost, damage, earnMult, buyUpgrade, wave, startBattle, step, collectAway, awayHours };
})();
if (typeof module !== 'undefined') module.exports = Core;
