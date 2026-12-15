'use strict';
/* Facet Tactics: the board screen. Uses Facet's shapes, colours, sounds and dialogs from ui.js. Rules live in tactics.js. */
const TX = (() => {
  const T = Tactics, N = T.N, el = id => document.getElementById(id);
  const PAY = { easy: 1, medium: 2, hard: 3 }, LEVEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  const RED = '#F0503C', BLUE = '#2F7BEF';
  // game: { mode: 'ai' | 'local' | 'link', level, id, me (the side at the bottom, for 'ai' and 'link') }
  let steps = null, k = 0, seat = 0, g = null, game = null, sel = -1, mineMode = false, busy = false, cover = false, anim = null, parts = [], flashes = [], last = 0, raf = 0, sent = false;
  const cv = el('txBoard'), c = cv.getContext('2d');
  const box = { x: 0, y: 0, size: 0 };
  const acct = () => base || s; // your own game, even during a daily or friend challenge
  const own = () => acct().tx || (acct().tx = { wins: 0, games: 0, paidDay: 0, paid: 0, cur: null, links: {} });

  /* ---------- whose view ---------- */
  const viewer = () => game.mode === 'local' ? seat : game.me; // the side shown at the bottom; on one phone it turns once the next player taps in
  const step = () => steps && steps[k] || {};
  const human = () => game.mode === 'tutor' ? !g.over && g.turn === 0 && !!step().need : !g.over && (game.mode === 'local' ? !cover && seat === g.turn : g.turn === game.me);
  const flip = () => viewer() === 1;
  const sqXY = i => { let r = Math.floor(i / N), q = i % N; if (flip()) { r = N - 1 - r; q = N - 1 - q; } const z = box.size / N; return { x: box.x + q * z + z / 2, y: box.y + r * z + z / 2, z }; };
  const sqAt = (x, y) => { const z = box.size / N; let q = Math.floor((x - box.x) / z), r = Math.floor((y - box.y) / z); if (q < 0 || r < 0 || q >= N || r >= N) return -1; if (flip()) { r = N - 1 - r; q = N - 1 - q; } return r * N + q; };
  const who = side => game.mode === 'ai' ? (side === game.me ? 'You' : 'Computer') : game.mode === 'link' ? (side === game.me ? 'You' : 'Your friend') : `Player ${side + 1}`;

  /* ---------- screen ---------- */
  function open(next, gameIn) {
    g = next; game = gameIn; sel = -1; mineMode = false; busy = false; anim = null; parts = []; flashes = []; sent = false;
    cover = game.mode === 'local' && g.ply > 0; seat = g.turn;
    el('tx').hidden = false; document.body.classList.add('tx-on'); close(); Snd.mode('tactics');
    steps = game.mode === 'tutor' ? game.steps : null; k = 0;
    el('txTitle').textContent = game.mode === 'tutor' ? 'Learn to play' : game.mode === 'ai' ? `Tactics · ${LEVEL[game.level]}` : game.mode === 'local' ? 'Tactics · Two players' : 'Tactics · Friend';
    resize(); save(); status(); if (!raf) raf = requestAnimationFrame(frame);
    if (!g.over && !human() && game.mode === 'ai') later(0.5);
    if (g.over) setTimeout(over, 300);
  }
  function leave() { Snd.mode('calm'); el('tx').hidden = true; document.body.classList.remove('tx-on'); g = null; cancelAnimationFrame(raf); raf = 0; close(); refresh(); }
  function resize() {
    const r = el('tx').getBoundingClientRect(), wide = r.width / r.height > 1.1, k = wide ? Math.max(1, r.height / 520) : 1;
    el('tx').classList.toggle('txwide', wide); el('tx').style.setProperty('--k', k);
    const top = el('txTop').getBoundingClientRect().bottom - r.top, dpr = Math.min(3, devicePixelRatio || 1);
    cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px'; cv.width = r.width * dpr; cv.height = r.height * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (wide) { // board on the left, words and buttons beside it
      const size = Math.max(160, Math.min(r.height - top - 14, r.width - 300 * k)); box.size = size; box.x = Math.max(14, (r.width - size - 330 * k) / 2); box.y = top + 4;
      const low = el('txLow'); low.style.top = box.y / k + 'px'; low.style.left = (box.x + size + 16) / k + 'px'; low.style.width = Math.min(360 * k, r.width - box.x - size - 30) / k + 'px';
    } else { // leave room under the board for the words and buttons
      const size = Math.max(160, Math.min(r.width - 20, r.height - top - 230)); box.size = size; box.x = (r.width - size) / 2; box.y = top + 10;
      const low = el('txLow'); low.style.top = box.y + size + 14 + 'px'; low.style.left = '0px'; low.style.width = '100%';
    }
  }
  function status() {
    if (!g) return;
    let t;
    if (g.over) t = g.over.winner < 0 ? 'Draw' : `${who(g.over.winner)} won`;
    else if (game.mode === 'link' && g.turn !== game.me) t = sent ? 'Waiting for your friend' : 'Send your move';
    else if (game.mode === 'tutor') t = `Step ${k + 1} of ${steps.length}`;
    else if (!human()) t = 'Computer is thinking…';
    else t = game.mode === 'local' ? `${who(g.turn)}'s turn` : 'Your turn';
    el('txStatus').textContent = t;
    const p = sel >= 0 && g.board[sel], S = p && T.SHAPES[p.t];
    el('txInfo').innerHTML = Myth.tactics(game.mode === 'tutor' ? (g.over ? '' : step().say || '') : cover ? '' : p ? `<b class="t">${S.name}${p.frozen ? ' (frozen)' : ''}</b> ${S.moves} ${S.attack}${T.linked(g, sel) ? ' <em>Next to a hexagon: +1 reach, can’t be frozen.</em>' : ''}`
      : g.over ? '' : human() ? 'Tap one of your shapes to see where it can move and attack.' : '');
    const pent = p && p.t === 'pent' && p.side === g.turn && human() && T.actionsOf(g, sel).some(a => a.kind === 'mine');
    el('txMine').hidden = !pent; el('txMine').classList.toggle('on', mineMode);
    el('txMine').textContent = mineMode ? 'Laying a mine' : 'Lay a mine';
    el('txMine').classList.toggle('pulse', !!(pent && game.mode === 'tutor' && step().need && step().need.kind === 'mine' && !mineMode));
    el('txNext').hidden = !(game.mode === 'tutor' && !g.over && !step().need && !anim);
    el('txSend').hidden = !(game.mode === 'link' && g.turn !== game.me && !g.over);
    el('txCover').hidden = !cover;
    if (cover) el('txCover').innerHTML = `<b>${who(g.turn)}</b><span>Pass the phone, then tap to start your turn.</span>`;
  }

  /* ---------- playing ---------- */
  const choices = () => { if (sel < 0) return []; const all = T.actionsOf(g, sel).filter(a => mineMode ? a.kind === 'mine' : a.kind !== 'mine'); if (game.mode !== 'tutor') return all; const n = step().need; return n && !anim ? all.filter(a => a.from === n.from && a.to === n.to && a.kind === n.kind) : []; };
  function tap(e) {
    if (!g || busy || anim) return;
    if (cover) { cover = false; seat = g.turn; status(); return; }
    if (!human()) return;
    const r = cv.getBoundingClientRect(), i = sqAt(e.clientX - r.left, e.clientY - r.top); if (i < 0) return;
    const a = choices().find(q => q.to === i);
    if (a) return play(a);
    const p = g.board[i];
    if (game.mode === 'tutor' && i !== (step().need || {}).from) { if (p && p.side === 0) toast('Follow the glowing square'); return; }
    if (p && p.side === g.turn && i !== sel) { sel = i; mineMode = false; tone(660, 0.06, 'triangle', 0.06); }
    else sel = -1;
    status();
  }
  function play(a) {
    const from = { ...g.board[a.from] }, side = g.turn, r = T.act(g, a);
    sel = -1; mineMode = false;
    anim = { a, piece: from, side, r, t: 0, life: a.kind === 'move' ? 0.24 : 0.32 };
    if (a.kind === 'move') tone(440, 0.08, 'triangle', 0.06, 520);
    else if (a.kind === 'hit') tone(300, 0.14, 'sawtooth', 0.06, 120);
    else if (a.kind === 'freeze') tone(1200, 0.2, 'sine', 0.06, 1800);
    else tone(220, 0.1, 'square', 0.04);
    buzz(a.kind === 'hit' ? 20 : 8);
    save(); status();
  }
  function settle() {
    const { a, r, side } = anim; anim = null;
    const p = sqXY(a.to);
    if (r.killed) { burst(p.x, p.y, FILL[r.killed.t], r.boom ? 26 : 16); if (r.boom) { flashes.push({ x: p.x, y: p.y, t: 0, c: FILL.pent }); tone(140, 0.3, 'sawtooth', 0.08, 60); } }
    if (game.mode === 'tutor') { if (side === 0 && step().reply && !g.over) { const q = step().reply; setTimeout(() => { if (g && game.mode === 'tutor') play(q); }, 700); } else if (side === 1) k++; }
    if (game.mode === 'local' && !g.over && g.turn !== side) cover = true;
    if (game.mode === 'link' && !g.over && g.turn !== game.me) { save(); setTimeout(send, 450); }
    status();
    if (g.over) return setTimeout(over, 650);
    if (game.mode === 'ai' && g.turn !== game.me) later(0.35);
  }
  function later(sec) {
    busy = true; status();
    setTimeout(() => {
      if (!g || g.over) return; const a = T.think(g, game.level, Math.random, game.level === 'hard' ? 1500 : 600);
      busy = false; if (a) play(a); else status();
    }, sec * 1000);
  }

  /* ---------- the end ---------- */
  function over() {
    if (!g || !g.over || !el('modal').hidden) return;
    if (game.mode === 'tutor') { own().learned = true; store(); for (let i = 0; i < 4; i++) setTimeout(() => confetti(), i * 150); return show(`<h2>You know the basics!</h2><p>Move or attack, one shape a turn, and protect your core. Try a real game against the computer. Easy is a good start.</p><div class="stack"><button class="primary" data-do="txEasy">Play the computer: Easy</button><button data-do="txRules">See every shape</button><button data-do="txLeave">Back to Facet</button></div>`); }
    const o = own(), w = g.over.winner, why = g.over.why === 'core' ? 'The core was destroyed.' : g.over.why === 'alone' ? 'Only the core was left.' : g.over.why === 'quiet' ? `No shape was hit for ${T.DRAW / 2} turns each.` : 'Nobody could act.';
    let title = w < 0 ? 'A draw' : game.mode === 'local' ? `${who(w)} wins` : w === game.me ? 'You win!' : game.mode === 'ai' ? 'The computer wins' : 'Your friend wins', pay = 0;
    if (!game.done) {
      game.done = true; o.games++;
      if (game.mode === 'ai' && w === game.me) {
        o.wins++; acct().stats.tx = (acct().stats.tx || 0) + 1;
        const day = Core.dayNumber(); if (o.paidDay !== day) { o.paidDay = day; o.paid = 0; }
        if (o.paid < 3) { o.paid++; pay = PAY[game.level]; acct().shards += pay; }
      }
      if (game.mode === 'ai' || game.mode === 'local') o.cur = null;
      store(); refresh();
      if (w === game.me || game.mode === 'local' && w >= 0) for (let i = 0; i < 4; i++) setTimeout(() => confetti(), i * 150);
    }
    const again = game.mode === 'ai' ? `<button class="primary" data-do="txAgain">Play again</button><button data-do="tactics">Change level</button>` : game.mode === 'local' ? '<button class="primary" data-do="txAgain">Play again</button>' : '';
    show(`<h2>${title}</h2><p>${why}${pay ? ` +${pay} shard${pay > 1 ? 's' : ''}.` : game.mode === 'ai' && w === game.me ? ' You have had today’s 3 paid wins.' : ''}</p>
      <div class="stack">${again}<button data-do="txLeave">Back to Facet</button></div>`);
  }

  /* ---------- saving: a game is its list of actions ---------- */
  function save() {
    if (!g || game.mode === 'tutor') return; const o = own();
    if (game.mode === 'link') { o.links[game.id] = { moves: T.pack(g), me: game.me, at: Date.now() }; const ids = Object.keys(o.links).sort((a, b) => o.links[b].at - o.links[a].at); for (const k of ids.slice(5)) delete o.links[k]; }
    else if (!g.over) o.cur = { mode: game.mode, level: game.level, moves: T.pack(g) };
    store();
  }

  /* ---------- friends by link ---------- */
  const url = () => location.origin + location.pathname + `#t=${game.id}~${T.pack(g)}`;
  async function send() {
    if (!g || game.mode !== 'link') return;
    const text = g.ply <= 1 ? 'I made the first move in Facet Tactics. Your turn!' : 'Your move in Facet Tactics.', link = url();
    try {
      if (navigator.share) await navigator.share({ title: 'Facet Tactics', text, url: link });
      else { await navigator.clipboard.writeText(`${text} ${link}`); toast('Link copied. Send it to your friend.'); }
      sent = true; status();
    } catch (e) { if (e.name !== 'AbortError') show(`<h2>Send this link</h2><p class="link">${link}</p><div class="stack"><button class="primary" data-do="close">Done</button></div>`); }
  }
  // Opens a #t= link. Returns true if there was one.
  function link() {
    const m = /^#t=([a-z0-9]{4,8})~([A-Za-z0-9_.-]{0,1200})$/.exec(location.hash);
    if (!location.hash.startsWith('#t=')) return false;
    history.replaceState(null, '', location.pathname + location.search);
    const next = m && T.unpack(m[2]);
    if (!next) { toast('That Tactics link is broken or from another version'); return true; }
    const id = m[1], o = own(), known = o.links[id];
    // You always open a friend's link on your own turn. If you've already played past it, keep your copy.
    if (known && T.unpack(known.moves) && T.unpack(known.moves).ply > next.ply) { open(T.unpack(known.moves), { mode: 'link', id, me: known.me }); return true; }
    open(next, { mode: 'link', id, me: next.over ? (known ? known.me : 1 - next.turn) : next.turn });
    if (!next.over) toast(next.ply ? 'Your friend moved. Your turn.' : 'Your turn.');
    return true;
  }

  /* ---------- menus ---------- */
  function home() {
    const o = own(), row = (icon, label, act, note = '') => `<button class="item" ${act}>${glyph(icon)}<b>${label}</b><span>${note}</span></button>`;
    const cur = o.cur && T.unpack(o.cur.moves), links = Object.entries(o.links).sort((a, b) => b[1].at - a[1].at);
    show(`${bar('Tactics', `Shapes on a chessboard. Wins against the computer: ${o.wins}`)}
      <div class="ups">${o.learned ? '' : row('help', 'Learn to play', 'data-do="txLearn"', '<mark>Start here</mark>')}${cur ? row('update', 'Continue', 'data-do="txResume"', o.cur.mode === 'ai' ? `Against ${LEVEL[o.cur.level]}` : 'Two players') : ''}
      ${row('tactics', 'Play the computer: Easy', 'data-do="txEasy"', '1 shard a win')}${row('tactics', 'Play the computer: Medium', 'data-do="txMedium"', '2 shards a win')}${row('tactics', 'Play the computer: Hard', 'data-do="txHard"', '3 shards a win')}
      ${row('duels', 'Two players on this phone', 'data-do="txLocal"')}${Portal.cg ? '' : row('send', 'Play a friend by link', 'data-do="txLink"', 'You move first')}
      ${Portal.cg ? '' : links.map(([id, q]) => { const h = T.unpack(q.moves); return h ? row('send', 'Friend game', `data-txlink="${id}"`, h.over ? 'Finished' : h.turn === q.me ? 'Your turn' : 'Their turn') : ''; }).join('')}
      ${o.learned ? row('help', 'Learn to play again', 'data-do="txLearn"', '2 minutes') : ''}${row('help', 'All the rules', 'data-do="txRules"')}</div>
      <p class="hint">Paid wins: up to 3 a day.</p>`, 'sheet');
  }
  function rules() {
    show(Myth.tactics(`${bar('How to play', 'Destroy the enemy square to win')}
      <p class="hint">Each turn, do one thing with one shape: move it, or use its attack. Moving never takes a shape. One hit destroys a shape. Lose your square, or every other shape, and you lose. ${T.DRAW / 2} turns each with no hit is a draw.</p>
      <div class="ups">${Object.entries(T.SHAPES).map(([k, S]) => `<div class="perk"><canvas data-shape="${k}"></canvas><span><b>${S.name}</b>Moves: ${S.moves.toLowerCase()} ${S.attack}</span></div>`).join('')}</div>
      <p class="hint">Mines are hidden from the other side. A frozen shape can't act on its next turn.</p>`), 'sheet');
  }
  const start = (mode, level) => { const o = own(); if (mode !== 'link') o.cur = null; open(T.newGame(), { mode, level, me: 0, id: mode === 'link' ? Math.random().toString(36).slice(2, 8) : '' }); };

  /* ---------- drawing ---------- */
  function burst(x, y, col, n) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = 60 + Math.random() * 160; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.5 + Math.random() * 0.4, c: i % 3 ? col : INK, r: 2 + Math.random() * 3 }); } }
  function confetti() { const r = el('tx').getBoundingClientRect(); for (let i = 0; i < 18; i++) { const k = KINDS[i % KINDS.length]; parts.push({ x: r.width / 2, y: box.y + box.size / 2, vx: (Math.random() - 0.5) * 420, vy: -120 - Math.random() * 300, t: 0, life: 1.2, c: FILL[k], r: 3 + Math.random() * 3, fall: 1 }); } }
  function shape(p, x, y, r, mine) {
    if (mine) piece(c, { t: p.t, l: 1 }, x, y, r, false);
    else { path(c, p.t, x, y, r); c.lineJoin = 'round'; c.fillStyle = FOE; c.strokeStyle = FOE; c.lineWidth = r * 0.3; c.stroke(); c.fill(); path(c, p.t, x, y, r * 0.86); c.strokeStyle = FILL[p.t]; c.lineWidth = r * 0.16; c.stroke(); }
    if (p.t === 'sq') { c.beginPath(); c.arc(x, y, r * 0.22, 0, TAU); c.fillStyle = mine ? '#fff' : FILL.sq; c.fill(); } // the core
    if (p.frozen) { c.save(); c.translate(x, y); c.strokeStyle = BLUE; c.lineWidth = r * 0.12; c.lineCap = 'round'; c.beginPath(); for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; c.moveTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9); c.lineTo(-Math.cos(a) * r * 0.9, -Math.sin(a) * r * 0.9); } c.globalAlpha = 0.8; c.stroke(); c.restore(); }
  }
  function draw(dt) {
    const r = el('tx').getBoundingClientRect(); c.clearRect(0, 0, r.width, r.height);
    const z = box.size / N, me = viewer(), hidden = cover;
    // squares
    c.fillStyle = INK; c.globalAlpha = 0.08; c.beginPath(); c.roundRect(box.x - 6, box.y - 6, box.size + 12, box.size + 12, 16); c.fill(); c.globalAlpha = 1;
    for (let i = 0; i < N * N; i++) { const p = sqXY(i), dark = (Math.floor(i / N) + i % N) % 2; c.fillStyle = CELL; c.fillRect(p.x - z / 2, p.y - z / 2, z, z); if (dark) { c.fillStyle = INK; c.globalAlpha = 0.07; c.fillRect(p.x - z / 2, p.y - z / 2, z, z); c.globalAlpha = 1; } }
    // the last action
    const lastA = g.log.filter(Boolean).at(-1);
    if (lastA && !anim) for (const i of [lastA.from, lastA.to]) { const p = sqXY(i); c.fillStyle = FILL.circ; c.globalAlpha = 0.22; c.fillRect(p.x - z / 2, p.y - z / 2, z, z); c.globalAlpha = 1; }
    if (hidden) return;
    if (game.mode === 'tutor' && step().need && g.turn === 0 && !anim) { const n = step().need, q = sqXY(sel === n.from && (n.kind !== 'mine' || mineMode) ? n.to : n.from), w = 0.5 + 0.5 * Math.sin(performance.now() / 180); c.strokeStyle = FILL.circ; c.lineWidth = 3 + w * 3; c.strokeRect(q.x - z / 2 + 3, q.y - z / 2 + 3, z - 6, z - 6); }
    // selection and choices
    if (sel >= 0) { const p = sqXY(sel); c.strokeStyle = INK; c.lineWidth = 3; c.strokeRect(p.x - z / 2 + 2, p.y - z / 2 + 2, z - 4, z - 4); }
    for (const a of choices()) {
      const p = sqXY(a.to);
      if (a.kind === 'move') { c.fillStyle = INK; c.globalAlpha = 0.3; c.beginPath(); c.arc(p.x, p.y, z * 0.14, 0, TAU); c.fill(); c.globalAlpha = 1; }
      else { c.strokeStyle = a.kind === 'hit' ? RED : a.kind === 'freeze' ? BLUE : FILL.pent; c.lineWidth = 3.5; c.setLineDash(a.kind === 'mine' ? [5, 4] : []); c.beginPath(); c.arc(p.x, p.y, z * 0.44, 0, TAU); c.stroke(); c.setLineDash([]); }
    }
    // your own mines
    for (const m of g.mines) if (m.side === me) { const p = sqXY(m.sq); c.save(); c.translate(p.x, p.y); c.strokeStyle = INK; c.lineWidth = 2.5; c.beginPath(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; c.moveTo(Math.cos(a) * z * 0.24, Math.sin(a) * z * 0.24); c.lineTo(-Math.cos(a) * z * 0.24, -Math.sin(a) * z * 0.24); } c.stroke(); c.fillStyle = FILL.pent; c.beginPath(); c.arc(0, 0, z * 0.12, 0, TAU); c.fill(); c.stroke(); c.restore(); }
    // shapes
    const moving = anim && anim.a.kind === 'move' ? anim.a.to : -1;
    g.board.forEach((p, i) => { if (!p || i === moving) return; const q = sqXY(i); shape(p, q.x, q.y + 1, z * 0.32, p.side === me); });
    if (anim) {
      anim.t += dt; const k = Math.min(1, anim.t / anim.life), e = 1 - (1 - k) ** 3, A = sqXY(anim.a.from), B = sqXY(anim.a.to);
      if (anim.a.kind === 'move') { if (!(anim.r.boom && k >= 1)) shape(anim.piece, A.x + (B.x - A.x) * e, A.y + (B.y - A.y) * e - Math.sin(k * Math.PI) * z * 0.15 + 1, z * 0.32, anim.side === me); }
      else { const col = anim.a.kind === 'freeze' ? BLUE : anim.a.kind === 'mine' ? FILL.pent : FILL[anim.piece.t]; c.strokeStyle = col; c.lineWidth = 5 * (1 - k) + 1; c.lineCap = 'round'; c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(A.x + (B.x - A.x) * Math.min(1, k * 2), A.y + (B.y - A.y) * Math.min(1, k * 2)); c.stroke(); c.lineCap = 'butt'; if (anim.a.kind !== 'mine' || anim.side === me) { c.globalAlpha = 1 - k; c.beginPath(); c.arc(B.x, B.y, z * (0.2 + 0.4 * k), 0, TAU); c.stroke(); c.globalAlpha = 1; } }
      if (k >= 1) settle();
    }
    for (const f of flashes) { f.t += dt; c.globalAlpha = Math.max(0, 1 - f.t * 2.5); c.fillStyle = f.c; c.beginPath(); c.arc(f.x, f.y, z * (0.3 + f.t * 2), 0, TAU); c.fill(); c.globalAlpha = 1; }
    flashes = flashes.filter(f => f.t < 0.4);
    for (const p of parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.fall ? 600 : 220) * dt; p.vx *= 0.97; c.globalAlpha = Math.max(0, 1 - p.t / p.life); c.fillStyle = p.c; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill(); }
    c.globalAlpha = 1; parts = parts.filter(p => p.t < p.life);
  }
  function frame(t) { const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; if (g) draw(dt); raf = g ? requestAnimationFrame(frame) : 0; }

  /* ---------- wiring ---------- */
  cv.addEventListener('pointerdown', tap);
  el('txCover').addEventListener('pointerdown', () => { cover = false; seat = g.turn; status(); });
  el('txBack').addEventListener('click', () => { if (g && !g.over) save(); leave(); });
  el('txHelp').addEventListener('click', rules);
  el('txMine').addEventListener('click', () => { mineMode = !mineMode; status(); });
  el('txSend').addEventListener('click', send);
  el('txNext').addEventListener('click', () => { if (game && game.mode === 'tutor') { k++; tone(660, 0.08, 'triangle', 0.06, 880); status(); } });
  new ResizeObserver(() => { if (g) resize(); }).observe(el('tx'));
  el('modal').addEventListener('click', e => { const b = e.target.closest('button[data-txlink]'); if (!b) return; const q = own().links[b.dataset.txlink], h = q && T.unpack(q.moves); if (h) open(h, { mode: 'link', id: b.dataset.txlink, me: q.me }); });
  Object.assign(DO, {
    tactics: home, txRules: rules,
    txEasy: () => start('ai', 'easy'), txMedium: () => start('ai', 'medium'), txHard: () => start('ai', 'hard'),
    txLocal: () => start('local'), txLink: () => { start('link'); toast('Make your first move, then send the link.'); },
    txResume: () => { const o = own(), h = o.cur && T.unpack(o.cur.moves); if (h) open(h, { mode: o.cur.mode, level: o.cur.level, me: 0 }); },
    txAgain: () => start(game.mode, game.level), txLeave: leave,
    txLearn: () => { const q = T.lesson(); open(q.g, { mode: 'tutor', me: 0, steps: q.steps }); },
  });
  return { link, open: home, active: () => !!g, peek: i => ({ g, sel, k, at: i === undefined ? null : sqXY(i), game, need: steps && steps[k] && steps[k].need }) }; // peek: for tests
})();
