'use strict';
/* Facet Tactics: rules and the computer player. No drawing, no DOM. Shared by the app and tools/tactics-test.js.
   An 8x8 board. Each turn a side either moves one shape or uses its attack. One hit destroys a shape.
   Destroy the enemy square (the core) to win. */
const Tactics = (() => {
  const N = 8, DRAW = 80; // 80 turns in a row with no hit (40 each) is a draw
  const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]], ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]], DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const SHAPES = {
    tri: { name: 'Triangle', moves: 'One square forward or sideways.', attack: 'Shoots straight ahead, hitting the first enemy within 3 squares.', worth: 2 },
    circ: { name: 'Circle', moves: 'One square, not diagonally.', attack: 'Lobs a blast at an enemy exactly 2 squares away in a straight or diagonal line, over anything in between.', worth: 4 },
    dia: { name: 'Diamond', moves: 'Any distance diagonally.', attack: 'Freezes the first diagonal enemy within 3 squares. It cannot act on its next turn.', worth: 4 },
    pent: { name: 'Pentagon', moves: 'One square in any direction.', attack: 'Lays a hidden mine next to itself, up to 2 at a time. An enemy that steps on one is destroyed.', worth: 3 },
    hex: { name: 'Hexagon', moves: 'One square in any direction.', attack: 'No attack. Shapes next to it cannot be frozen, and reach 1 square further.', worth: 3 },
    sq: { name: 'Square', moves: 'One square in any direction.', attack: 'Hits an enemy right next to it. Lose it, or every other shape, and you lose the game.', worth: 0 },
  };
  const BACK = ['circ', 'dia', 'pent', 'sq', 'hex', 'pent', 'dia', 'circ'];
  const on = (r, c) => r >= 0 && r < N && c >= 0 && c < N;
  const at = (r, c) => r * N + c;

  // Side 0 starts at the bottom (rows 6 and 7) and moves first.
  function newGame() {
    const board = Array(N * N).fill(null);
    BACK.forEach((t, c) => { board[at(7, c)] = { t, side: 0, frozen: 0 }; board[at(0, c)] = { t, side: 1, frozen: 0 }; });
    for (let c = 2; c < 6; c++) { board[at(6, c)] = { t: 'tri', side: 0, frozen: 0 }; board[at(1, c)] = { t: 'tri', side: 1, frozen: 0 }; }
    return { board, mines: [], turn: 0, quiet: 0, ply: 0, over: null, log: [] };
  }
  const clone = g => ({ board: g.board.map(p => p && { ...p }), mines: g.mines.map(m => ({ ...m })), turn: g.turn, quiet: g.quiet, ply: g.ply, over: g.over, log: g.log.slice() });
  const ahead = side => side === 0 ? -1 : 1;
  // Next to a friendly hexagon: one more square of reach, and can't be frozen.
  const linked = (g, i) => { const p = g.board[i], r = Math.floor(i / N), c = i % N; return KING.some(([dr, dc]) => { const q = on(r + dr, c + dc) && g.board[at(r + dr, c + dc)]; return q && q.side === p.side && q.t === 'hex'; }); };
  const mineAt = (g, i) => g.mines.find(m => m.sq === i);

  // Every action the shape on square i can take: { from, to, kind } where kind is 'move', 'hit', 'freeze' or 'mine'.
  function actionsOf(g, i) {
    const p = g.board[i], out = []; if (!p || p.frozen) return out;
    const r = Math.floor(i / N), c = i % N, reach = linked(g, i) ? 1 : 0, f = ahead(p.side);
    const free = j => !g.board[j] && !(mineAt(g, j) && mineAt(g, j).side === p.side); // can't step on your own mine
    const step = dirs => { for (const [dr, dc] of dirs) if (on(r + dr, c + dc) && free(at(r + dr, c + dc))) out.push({ from: i, to: at(r + dr, c + dc), kind: 'move' }); };
    if (p.t === 'tri') step([[f, 0], [0, -1], [0, 1]]);
    else if (p.t === 'circ') step(ORTHO);
    else if (p.t === 'dia') for (const [dr, dc] of DIAG) for (let k = 1; on(r + dr * k, c + dc * k); k++) { const j = at(r + dr * k, c + dc * k); if (g.board[j]) break; if (free(j)) out.push({ from: i, to: j, kind: 'move' }); else break; }
    else step(KING);
    // attacks
    const enemy = j => g.board[j] && g.board[j].side !== p.side;
    if (p.t === 'tri') { for (let k = 1; k <= 3 + reach && on(r + f * k, c); k++) { const j = at(r + f * k, c); if (g.board[j]) { if (enemy(j)) out.push({ from: i, to: j, kind: 'hit' }); break; } } }
    else if (p.t === 'circ') { for (const [dr, dc] of KING) for (let k = 2; k <= 2 + reach; k++) if (on(r + dr * k, c + dc * k) && enemy(at(r + dr * k, c + dc * k))) out.push({ from: i, to: at(r + dr * k, c + dc * k), kind: 'hit' }); }
    else if (p.t === 'dia') { for (const [dr, dc] of DIAG) for (let k = 1; k <= 3 + reach && on(r + dr * k, c + dc * k); k++) { const j = at(r + dr * k, c + dc * k); if (g.board[j]) { if (enemy(j) && !g.board[j].frozen && !linked(g, j)) out.push({ from: i, to: j, kind: 'freeze' }); break; } } }
    else if (p.t === 'pent') { if (g.mines.filter(m => m.side === p.side).length < 2) for (const [dr, dc] of KING) { const j = on(r + dr, c + dc) && at(r + dr, c + dc); if (j !== false && !g.board[j] && !mineAt(g, j)) out.push({ from: i, to: j, kind: 'mine' }); } }
    else if (p.t === 'sq') { for (const [dr, dc] of KING) if (on(r + dr, c + dc) && enemy(at(r + dr, c + dc))) out.push({ from: i, to: at(r + dr, c + dc), kind: 'hit' }); }
    return out;
  }
  const actions = g => g.over ? [] : g.board.flatMap((p, i) => p && p.side === g.turn ? actionsOf(g, i) : []);

  // Applies an action and returns what happened: { kind, killed, boom } for the drawing.
  function act(g, a) {
    const p = g.board[a.from], side = g.turn, other = 1 - side; let killed = null, boom = false;
    if (a.kind === 'move') {
      g.board[a.to] = p; g.board[a.from] = null;
      const m = mineAt(g, a.to);
      if (m && m.side !== side) { g.mines = g.mines.filter(q => q !== m); killed = p; g.board[a.to] = null; boom = true; }
    } else if (a.kind === 'hit') { killed = g.board[a.to]; g.board[a.to] = null; }
    else if (a.kind === 'freeze') g.board[a.to].frozen = 2; // counts down at the end of each turn: still frozen through its own next turn
    else if (a.kind === 'mine') g.mines.push({ sq: a.to, side });
    g.log.push(a); g.ply++;
    g.quiet = killed ? 0 : g.quiet + 1;
    for (const q of g.board) if (q && q.frozen) q.frozen--;
    const alone = s => !g.board.some(q => q && q.side === s && q.t !== 'sq'); // a core with nothing left to defend it has lost
    if (killed && killed.t === 'sq') g.over = { winner: killed.side === side ? other : side, why: 'core' };
    else if (killed && alone(killed.side)) g.over = { winner: 1 - killed.side, why: 'alone' };
    else if (g.quiet >= DRAW) g.over = { winner: -1, why: 'quiet' };
    g.turn = other;
    if (!g.over && !actions(g).length) { // nothing can act: the turn passes
      g.log.push(null); g.ply++; for (const q of g.board) if (q && q.frozen) q.frozen--; g.turn = side;
      if (!actions(g).length) g.over = { winner: -1, why: 'stuck' };
    }
    return { kind: a.kind, killed, boom };
  }
  const pass = g => g.log.at(-1) === null;

  /* ---------- the computer player ---------- */
  // Scores the board for one side: shapes, safety of the core, and how far forward the shapes stand.
  function score(g, side) {
    if (g.over) return g.over.winner === side ? 1e6 - g.ply : g.over.winner < 0 ? 0 : -1e6 + g.ply;
    const core = [0, 1].map(s => g.board.findIndex(p => p && p.t === 'sq' && p.side === s)), hits = [new Set(), new Set()];
    let v = 0;
    g.board.forEach((p, i) => {
      if (!p) return; const r = Math.floor(i / N), c = i % N, mine = p.side === side ? 1 : -1, e = core[1 - p.side];
      v += mine * (SHAPES[p.t].worth * 100 - (p.frozen ? 30 : 0));
      if (p.t !== 'sq' && e >= 0) v += mine * (14 - Math.abs(r - Math.floor(e / N)) - Math.abs(c - e % N)) * 3; // press toward the enemy core
      for (const q of actionsOf(g, i)) if (q.kind === 'hit') hits[p.side].add(q.to);
    });
    for (const s of [0, 1]) {
      const me = s === side ? 1 : -1, toMove = g.turn === s;
      for (const j of hits[s]) { const q = g.board[j]; if (!q) continue; v += me * (q.t === 'sq' ? (toMove ? 5000 : 400) : SHAPES[q.t].worth * (toMove ? 60 : 15)); }
    }
    for (const s of [0, 1]) if (core[s] >= 0) { const r = Math.floor(core[s] / N), c = core[s] % N; let room = 0; for (const [dr, dc] of KING) if (on(r + dr, c + dc) && !g.board[at(r + dr, c + dc)] && !hits[1 - s].has(at(r + dr, c + dc))) room++; v += (s === side ? 1 : -1) * room * 8; } // a boxed-in core is in trouble
    v += (g.mines.filter(m => m.side === side).length - g.mines.filter(m => m.side !== side).length) * 25;
    return v;
  }
  const order = (g, list) => list.map(a => ({ a, k: a.kind === 'hit' ? (g.board[a.to].t === 'sq' ? 1e4 : SHAPES[g.board[a.to].t].worth * 10) : a.kind === 'freeze' ? 5 : 0 })).sort((x, y) => y.k - x.k).map(q => q.a);
  function search(g, depth, alpha, beta, side, clock) {
    if (depth === 0 || g.over || Date.now() > clock) return score(g, side);
    const list = order(g, actions(g)), max = g.turn === side;
    let best = max ? -Infinity : Infinity;
    for (const a of list) {
      const h = clone(g); act(h, a); const v = search(h, depth - 1, alpha, beta, side, clock);
      if (max) { best = Math.max(best, v); alpha = Math.max(alpha, v); } else { best = Math.min(best, v); beta = Math.min(beta, v); }
      if (beta <= alpha) break;
    }
    return best;
  }
  const LEVELS = { easy: { depth: 1, noise: 260 }, medium: { depth: 2, noise: 30 }, hard: { depth: 3, noise: 0 } };
  // The computer's choice. It knows its own mines but not yours, so it plans on a board without them.
  function think(g, level = 'medium', rand = Math.random, ms = 1500) {
    const L = LEVELS[level], side = g.turn, view = clone(g); view.mines = view.mines.filter(m => m.side === side);
    const list = order(view, actions(view)); if (!list.length) return null;
    const clock = Date.now() + ms; let best = null, top = -Infinity;
    for (const a of list) {
      const h = clone(view); act(h, a);
      const v = search(h, L.depth - 1, -Infinity, Infinity, side, clock) + (rand() - 0.5) * L.noise;
      if (v > top) { top = v; best = a; }
    }
    return best;
  }

  /* ---------- the guided first game ---------- */
  // A small scripted board. Each step says what to do; need is the one action allowed, reply is what the other side does next.
  function lesson() {
    const g = newGame(); g.board.fill(null);
    const put = (r, c, t, side) => { g.board[at(r, c)] = { t, side, frozen: 0 }; };
    put(7, 3, 'sq', 0); put(7, 4, 'hex', 0); put(6, 2, 'tri', 0); put(6, 4, 'circ', 0); put(6, 5, 'pent', 0); put(7, 7, 'dia', 0);
    put(1, 2, 'sq', 1); put(2, 1, 'tri', 1); put(4, 4, 'circ', 1); put(3, 4, 'dia', 1); put(0, 7, 'pent', 1);
    const A = (r, c, r2, c2, kind) => ({ from: at(r, c), to: at(r2, c2), kind }), wait1 = A(0, 7, 0, 6, 'move'), wait2 = A(0, 6, 0, 7, 'move');
    const steps = [
      { say: 'This green square with a dot is <b>your core</b>. The dark one at the top is the enemy core. <b>Destroy the enemy core to win.</b>' },
      { say: 'Each turn you do one thing with one shape: <b>move it</b> or <b>attack</b>. Tap your <b>triangle</b>, then tap the grey dot to move it forward.', need: A(6, 2, 5, 2, 'move'), reply: A(2, 1, 2, 2, 'move') },
      { say: 'An enemy triangle stepped in front of you. Triangles shoot straight ahead, up to 3 squares. Tap your triangle, then tap the <b>red ring</b> to shoot.', need: A(5, 2, 2, 2, 'hit'), reply: wait1 },
      { say: 'The enemy circle is aiming at your circle. Tap your <b>diamond</b>, then the <b>blue ring</b>. A frozen shape skips its next turn.', need: A(7, 7, 4, 4, 'freeze'), reply: wait2 },
      { say: 'It is frozen. Circles are cannons: they hit exactly 2 squares away, even over other shapes. Tap your <b>circle</b>, then the red ring.', need: A(6, 4, 4, 4, 'hit'), reply: wait1 },
      { say: 'Pentagons hide mines that only you can see. Tap your <b>pentagon</b>, tap <b>Lay a mine</b> below the board, then tap the pink ring.', need: A(6, 5, 5, 6, 'mine'), reply: A(3, 4, 5, 6, 'move') },
      { say: 'Boom! The enemy diamond walked onto your mine. One more thing: shapes next to your <b>hexagon</b> reach 1 square further.' },
      { say: 'Now go for the core. Move your triangle forward once more.', need: A(5, 2, 4, 2, 'move'), reply: wait2 },
      { say: 'The enemy core is 3 squares ahead. <b>Shoot it to win!</b>', need: A(4, 2, 1, 2, 'hit') },
    ];
    return { g, steps };
  }

  /* ---------- links: a game is its list of actions ---------- */
  const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  // Each action is two letters, the squares it goes from and to. A mine is marked with a leading '.'.
  const pack = g => g.log.filter(Boolean).map(a => (a.kind === 'mine' ? '.' : '') + ABC[a.from] + ABC[a.to]).join('');
  // Replays a list of actions from the start. Returns null if any of them is not allowed.
  function unpack(text) {
    if (typeof text !== 'string' || text.length > 1200 || !/^[A-Za-z0-9_.-]*$/.test(text)) return null;
    const g = newGame(); let i = 0;
    while (i < text.length) {
      if (g.over) return null;
      const mine = text[i] === '.'; if (mine) i++;
      const from = ABC.indexOf(text[i]), to = ABC.indexOf(text[i + 1]); i += 2;
      const a = actions(g).find(q => q.from === from && q.to === to && (mine ? q.kind === 'mine' : q.kind !== 'mine'));
      if (!a) return null; act(g, a);
    }
    return g;
  }

  return { N, DRAW, SHAPES, LEVELS, newGame, clone, actions, actionsOf, act, pass, linked, think, score, pack, unpack, lesson };
})();
if (typeof module !== 'undefined') module.exports = Tactics;
