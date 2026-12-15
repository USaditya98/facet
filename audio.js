'use strict';
/* Facet sound: effects and background music, all made with Web Audio while the game runs.
   No sound files, so it adds nothing to download and works offline.
   Snd.mode('calm' | 'battle' | 'boss' | 'tactics' | 'off') picks the music; Snd.set(fx, music) are the two switches. */
const Snd = (() => {
  let ac = null, fxBus, musBus, noiseBuf, fxOn = true, musOn = true, want = 'calm', cur = null, musNow = -1, fxVol = 1, musVol = 1;
  let next = 0, step = 0, bar = 0, motif = [], timer = 0, shift = 0;
  const MUSIC_VOL = 0.32; // music sits under the effects
  const live = () => ac && ac.state === 'running';
  const muted = () => typeof Portal !== 'undefined' && Portal.muted;

  /* ---------- the mixer ---------- */
  function graph(ctx) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
    comp.connect(ctx.destination);
    // A short made-up room, so notes ring a little instead of stopping dead.
    const len = Math.floor(ctx.sampleRate * 2), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
    const verb = ctx.createConvolver(); verb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.55; verb.connect(wet).connect(comp);
    const bus = (vol, send) => { const g = ctx.createGain(); g.gain.value = vol; g.connect(comp); const s = ctx.createGain(); s.gain.value = send; g.connect(s).connect(verb); return g; };
    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    return { fx: bus(1, 0.14), mus: bus(0, 0.32), noise: nb };
  }
  function init() {
    if (ac) { if (ac.state === 'suspended' && !document.hidden) ac.resume().catch(() => {}); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac = null; return; }
    ({ fx: fxBus, mus: musBus, noise: noiseBuf } = graph(ac)); fxBus.gain.value = fxVol;
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    timer = setInterval(tick, 80);
  }

  /* ---------- building blocks ---------- */
  function env(g, t, vol, a, len) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  }
  function osc(type, f, t) { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); return o; }
  // One note: a wave with a quick fade-in and a fall-off, optionally sliding in pitch and softened by a filter.
  function voice(bus, f, t, len, { type = 'triangle', vol = 0.1, to = f, a = 0.005, cut = 0, det = 0 } = {}) {
    const o = osc(type, f, t), g = ac.createGain();
    if (to !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
    if (det) o.detune.value = det;
    env(g, t, vol, Math.min(a, len / 2), len);
    let n = o;
    if (cut) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut; fl.Q.value = 0.6; o.connect(fl); n = fl; }
    n.connect(g).connect(bus); o.start(t); o.stop(t + len + 0.03);
  }
  function noise(bus, t, len, { vol = 0.1, type = 'bandpass', f = 1000, to = f, q = 1 } = {}) {
    const n = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    n.buffer = noiseBuf; n.loop = true;
    fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t); if (to !== f) fl.frequency.exponentialRampToValueAtTime(to, t + len);
    env(g, t, vol, Math.min(0.004, len / 3), len);
    n.connect(fl).connect(g).connect(bus); n.start(t, Math.random() * 0.5); n.stop(t + len + 0.03);
  }
  // A plucked string: bright at first, then mellow.
  function pluck(bus, f, t, vol, len = 0.45, bright = 3500) {
    const o = osc('triangle', f, t), o2 = osc('sine', f * 2, t), fl = ac.createBiquadFilter(), g = ac.createGain(), g2 = ac.createGain();
    g2.gain.value = 0.35; o.connect(fl); o2.connect(g2).connect(fl);
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(bright, t); fl.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.3), t + len);
    env(g, t, vol, 0.004, len); fl.connect(g).connect(bus);
    o.start(t); o2.start(t); o.stop(t + len + 0.03); o2.stop(t + len + 0.03);
  }
  // A small bell: a pure tone plus a quieter, slightly out-of-tune overtone that dies first.
  function bell(bus, f, t, vol, len = 1.2) {
    voice(bus, f, t, len, { type: 'sine', vol, a: 0.003 });
    voice(bus, f * 2.76, t, len * 0.35, { type: 'sine', vol: vol * 0.3, a: 0.002 });
  }
  function boom(bus, t, vol = 0.3, len = 0.8) {
    voice(bus, 120, t, len, { type: 'sine', vol, to: 32, a: 0.003 });
    noise(bus, t, len * 1.1, { vol: vol * 0.55, type: 'lowpass', f: 2400, to: 120, q: 0.5 });
  }
  const now = () => ac.currentTime + 0.005 + shift;
  const fxReady = () => fxOn && fxVol > 0 && !muted() && live();

  /* ---------- effects ---------- */
  // The old one-line beeps from ui.js, made softer and fuller: a quick fade-in, a twin a hair out of tune, harsh waves filtered.
  function tone(f, len, type = 'sine', vol = 0.12, to = f, delay = 0) {
    if (!fxReady()) return;
    const t = now() + delay, harsh = type === 'sawtooth' || type === 'square';
    const o = { type, vol: vol * (harsh ? 0.8 : 0.7), to, a: 0.006, cut: harsh ? Math.min(4200, Math.max(f, to) * 5) : 0 };
    voice(fxBus, f, t, len, o);
    voice(fxBus, f, t, len, { ...o, vol: o.vol * 0.45, det: 9 });
    if (f < 200 && harsh) voice(fxBus, f / 2, t, len, { type: 'sine', vol: vol * 0.6, to: to / 2 });
  }
  const FX = {
    merge(f, big) {
      const t = now();
      noise(fxBus, t, 0.09, { vol: 0.05, f: 600, to: 3200, q: 1.3 });
      voice(fxBus, f / 2, t, 0.2, { type: 'sine', vol: 0.15, to: f / 4 });
      pluck(fxBus, f, t, 0.13, 0.5); pluck(fxBus, f * 1.5, t + 0.055, 0.09, 0.45);
      bell(fxBus, f * 2, t + 0.1, 0.04, 0.6);
      if (big) [1, 1.26, 1.5, 2].forEach((m, i) => bell(fxBus, f * 2 * m, t + 0.2 + i * 0.075, 0.06, 1));
    },
    place() {
      const t = now();
      voice(fxBus, 330, t, 0.09, { type: 'sine', vol: 0.17, to: 190 });
      noise(fxBus, t, 0.03, { vol: 0.05, f: 2200, q: 2 });
    },
    deny() {
      const t = now();
      voice(fxBus, 210, t, 0.09, { type: 'triangle', vol: 0.08, to: 160, cut: 900 });
      voice(fxBus, 180, t + 0.1, 0.11, { type: 'triangle', vol: 0.08, to: 130, cut: 900 });
    },
    shot(kind) {
      const t = now();
      if (kind === 'tri') voice(fxBus, 1000, t, 0.06, { type: 'square', vol: 0.022, to: 430, cut: 2600 });
      else if (kind === 'circ') { voice(fxBus, 190, t, 0.13, { type: 'sine', vol: 0.08, to: 70 }); noise(fxBus, t, 0.05, { vol: 0.03, type: 'lowpass', f: 900 }); }
      else { voice(fxBus, 1300, t, 0.1, { type: 'sine', vol: 0.02, to: 2000 }); voice(fxBus, 2600, t, 0.06, { type: 'sine', vol: 0.008, to: 4000 }); }
    },
    pop(f) {
      const t = now();
      noise(fxBus, t, 0.035, { vol: 0.08, type: 'highpass', f: 3000 });
      voice(fxBus, f, t, 0.13, { type: 'triangle', vol: 0.1, to: f * 1.05 });
      voice(fxBus, f * 2, t, 0.2, { type: 'sine', vol: 0.025 });
    },
    bossDown() {
      const t = now(); boom(fxBus, t, 0.32, 0.9);
      [523, 659, 784, 1046].forEach((f, i) => bell(fxBus, f, t + 0.25 + i * 0.09, 0.06, 1.4));
    },
    leak() {
      const t = now();
      voice(fxBus, 110, t, 0.3, { type: 'sine', vol: 0.2, to: 45 });
      noise(fxBus, t, 0.25, { vol: 0.1, type: 'lowpass', f: 1400, to: 200 });
    },
    start(boss) {
      const t = now();
      noise(fxBus, t, 0.4, { vol: 0.045, f: 400, to: 2600, q: 1.5 });
      if (boss) { boom(fxBus, t + 0.32, 0.22, 0.7); [262, 311, 392].forEach((f, i) => pluck(fxBus, f, t + 0.32 + i * 0.05, 0.08, 0.8, 1800)); }
      else { pluck(fxBus, 392, t + 0.3, 0.09); pluck(fxBus, 523, t + 0.37, 0.09); }
    },
    clear(boss) {
      const t = now(), notes = boss ? [262, 330, 392, 494, 523, 659, 784] : [262, 330, 392, 523, 659];
      notes.forEach((f, i) => pluck(fxBus, f * 2, t + i * 0.065, 0.085, 0.7));
      for (const f of boss ? [131, 262, 330, 392, 494] : [262, 330, 392]) chordSwell(fxBus, f, t + 0.08, boss ? 2 : 1.3, 0.03);
      noise(fxBus, t, boss ? 1.8 : 1.2, { vol: 0.045, type: 'highpass', f: 6000 });
      bell(fxBus, notes[notes.length - 1] * 2, t + notes.length * 0.065, 0.05, 1.6);
      if (boss) boom(fxBus, t, 0.25, 1);
    },
    lose() {
      const t = now();
      boom(fxBus, t, 0.22, 0.9);
      [392, 349, 311, 262].forEach((f, i) => voice(fxBus, f, t + 0.15 + i * 0.17, 0.6, { type: 'triangle', vol: 0.09, cut: 1400 - i * 250 }));
      chordSwell(fxBus, 131, t + 0.7, 1.4, 0.04); chordSwell(fxBus, 156, t + 0.7, 1.4, 0.03);
    },
  };
  function chordSwell(bus, f, t, len, vol) {
    for (const d of [-8, 8]) {
      const o = osc('sawtooth', f, t), fl = ac.createBiquadFilter(), g = ac.createGain();
      o.detune.value = d; fl.type = 'lowpass'; fl.Q.value = 0.5;
      fl.frequency.setValueAtTime(500, t); fl.frequency.linearRampToValueAtTime(2400, t + len * 0.35); fl.frequency.linearRampToValueAtTime(700, t + len);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.25, len * 0.2)); g.gain.linearRampToValueAtTime(0, t + len);
      o.connect(fl).connect(g).connect(bus); o.start(t); o.stop(t + len + 0.05);
    }
  }

  /* ---------- music ---------- */
  // Chords are semitones above the base note. Each song loops its four chords; a fresh little tune is made up every 8 bars.
  const SONGS = {
    calm: { bpm: 84, base: 130.81, bars: 2, chords: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 16]], pad: 1, cut: 950, bass: 'slow', arp: 0.5 },
    battle: { bpm: 112, base: 130.81, bars: 1, chords: [[9, 12, 16, 19], [5, 9, 12, 16], [0, 4, 7, 11], [7, 11, 14, 17]], pad: 0.6, cut: 1300, bass: 'drive', arp: 0.85, kick: [1, 0, 0, 0, 1, 0, 0, 1] },
    boss: { bpm: 122, base: 110, bars: 1, chords: [[0, 3, 7, 10], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 9]], pad: 0.65, cut: 1100, bass: 'pump', arp: 0.95, kick: [1, 0, 0, 1, 1, 0, 1, 0] },
    tactics: { bpm: 68, base: 130.81, bars: 2, chords: [[2, 5, 9, 12], [7, 11, 14, 17], [4, 7, 11, 14], [9, 12, 16, 19]], pad: 0.9, cut: 750, bass: 'slow', arp: 0.32 },
  };
  const makeMotif = (density, rnd = Math.random) => Array.from({ length: 8 }, (_, i) => rnd() < (i % 2 ? density * 0.6 : density) ? Math.floor(rnd() * 5) : -1);
  function padNote(bus, f, t, len, S) {
    for (const d of [-7, 7]) {
      const o = osc('sawtooth', f, t), fl = ac.createBiquadFilter(), g = ac.createGain();
      o.detune.value = d; fl.type = 'lowpass'; fl.Q.value = 0.4;
      fl.frequency.setValueAtTime(S.cut * 0.45, t); fl.frequency.linearRampToValueAtTime(S.cut, t + len * 0.45); fl.frequency.linearRampToValueAtTime(S.cut * 0.55, t + len);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.017 * S.pad, t + Math.min(0.9, len * 0.3)); g.gain.setValueAtTime(0.017 * S.pad, t + len * 0.7); g.gain.linearRampToValueAtTime(0, t + len);
      o.connect(fl).connect(g).connect(bus); o.start(t); o.stop(t + len + 0.05);
    }
  }
  function bassNote(bus, f, t, len, vol) {
    voice(bus, f, t, len, { type: 'triangle', vol, a: 0.01, cut: 500 });
    voice(bus, f, t, len, { type: 'sine', vol: vol * 0.8, a: 0.01 });
  }
  function kick(bus, t) { voice(bus, 150, t, 0.28, { type: 'sine', vol: 0.22, to: 42, a: 0.002 }); }
  function clap(bus, t) { noise(bus, t, 0.13, { vol: 0.09, f: 1600, q: 0.8 }); voice(bus, 200, t, 0.06, { type: 'triangle', vol: 0.04, to: 160 }); }
  function hat(bus, t, vol) { noise(bus, t, 0.045, { vol, type: 'highpass', f: 7000 }); }

  function playStep(bus, S, t, dt, rnd = Math.random) {
    const at = Math.floor(bar / S.bars) % S.chords.length, ch = S.chords[at];
    const hz = (semi, oct = 0) => S.base * 2 ** (semi / 12 + oct), root = ((ch[0] % 12) + 12) % 12;
    if (step === 0 && bar % 8 === 0) motif = makeMotif(S.arp, rnd);
    if (step === 0 && bar % S.bars === 0) for (const n of ch) padNote(bus, hz(n), t, dt * 8 * S.bars + 0.4, S);
    // bass
    if (S.bass === 'slow') { if (step === 0 || (step === 4 && bar % 2)) bassNote(bus, hz(root, -1), t, dt * 3.6, 0.09); }
    else if (S.bass === 'drive') { if ([1, 0, 1, 1, 0, 1, 1, 0][step]) bassNote(bus, hz(root, step === 6 ? 0 : -1), t, dt * 0.9, 0.08); }
    else bassNote(bus, hz(root, -1), t, dt * 0.8, step % 4 === 0 ? 0.09 : 0.06);
    // the tune
    if (S.kick) { const n = ch[[0, 1, 2, 3, 2, 1, 2, 3][step]]; pluck(bus, hz(n, step === 3 && bar % 2 ? 2 : 1), t, 0.032 * S.arp, dt * 1.7, 2600); }
    else { const m = motif[step]; if (m >= 0) pluck(bus, hz([...ch, ch[0] + 12][m], 1), t, 0.045, dt * 3.2, 2200); }
    if (!S.kick && step === 0 && bar % 2 === 1) bell(bus, hz(ch[(bar >> 1) % ch.length], 2), t, 0.022, 2.4);
    // drums
    if (S.kick) {
      if (S.kick[step]) kick(bus, t);
      if (step === 2 || step === 6) clap(bus, t);
      hat(bus, t, step % 2 ? 0.035 : 0.016);
    }
  }
  function tick() {
    if (!live()) return;
    const on = musOn && musVol > 0 && !muted() && want !== 'off', aim = on ? MUSIC_VOL * musVol : 0;
    if (aim !== musNow) { musBus.gain.setTargetAtTime(aim, ac.currentTime, aim > musNow ? 0.3 : 0.12); musNow = aim; }
    if (!on) { if (musBus.gain.value < 0.01) cur = null; return; }
    if (cur !== want) { cur = want; step = 0; bar = 0; next = ac.currentTime + 0.06; }
    if (next < ac.currentTime - 0.1) next = ac.currentTime + 0.05; // the tab slept: skip ahead instead of piling notes up
    const S = SONGS[cur], dt = 60 / S.bpm / 2;
    while (next < ac.currentTime + 0.3) { playStep(musBus, S, next, dt); next += dt; if (++step === 8) { step = 0; bar++; } }
  }

  /* ---------- for tests: render a stretch of sound without speakers ---------- */
  async function render(sec, what) {
    const keep = { ac, fxBus, musBus, noiseBuf, fxOn, step, bar, motif };
    const ctx = new OfflineAudioContext(2, Math.ceil(sec * 44100), 44100);
    ac = ctx; const g = graph(ctx); fxBus = g.fx; musBus = g.mus; noiseBuf = g.noise; musBus.gain.value = MUSIC_VOL;
    try {
      if (SONGS[what]) { const S = SONGS[what], dt = 60 / S.bpm / 2; step = 0; bar = 0; for (let t = 0.05; t < sec - 0.5; t += dt) { playStep(musBus, S, t, dt); if (++step === 8) { step = 0; bar++; } } }
      else { fxOn = true; Object.defineProperty(ctx, 'state', { value: 'running' }); what((t, f) => { shift = t; try { f(); } finally { shift = 0; } }); }
      return await ctx.startRendering();
    } finally { ({ ac, fxBus, musBus, noiseBuf, fxOn, step, bar, motif } = keep); }
  }

  return {
    init, tone, FX: new Proxy(FX, { get: (o, k) => (...a) => { if (fxReady()) o[k](...a); } }), render, SONGS,
    set(fx, music) { fxOn = fx; musOn = music; if (ac) tick(); },
    // 0 to 1 each, from the sliders in Settings
    volume(fx, music) { fxVol = fx; musVol = music; if (ac) { fxBus.gain.setTargetAtTime(fx, ac.currentTime, 0.04); tick(); } },
    mode(m) { want = m; if (ac) tick(); },
    get playing() { return cur; },
    pause(hidden) { if (!ac) return; if (hidden) ac.suspend().catch(() => {}); else ac.resume().catch(() => {}); },
  };
})();
