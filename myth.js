'use strict';
/* The Mythic theme: every name in the game retold from Indian mythology.
   Your shapes are divine astras, enemies are rakshasas and the bosses are famous asuras. Gods are never the enemy.
   Myth.apply(true) swaps the names in the game's own data; Myth.apply(false) puts the originals back.
   Descriptions keep their meaning: only the words for shapes and a few enemies are swapped inside them. */
const Myth = (() => {
  const TYPES = {
    tri: 'Trishul', circ: 'Chakra', sq: 'Kalasha', dia: 'Vajra', hex: 'Shankha', pent: 'Nagastra',
    rocket: 'Brahmastra', blizzard: 'Varunastra', laser: 'Suryastra', launcher: 'Agneyastra', bank: 'Akshaya Patra',
  };
  // Evolution names, matched by their English name (some powers are shared between shapes).
  const FORMS = {
    Sniper: 'Lakshya', Repeater: 'Shara Varsha', Volley: 'Trishakha', Power: 'Bala', Haste: 'Tvara', Ricochet: 'Pratighat',
    Pierce: 'Bhedi', 'Keen eye': 'Drishti', 'Long shot': 'Dura Lakshya', 'Boss breaker': 'Asura Nashak', Executioner: 'Antaka', 'Bullet storm': 'Bana Jhadi',
    Mortar: 'Dura Chakra', Ember: 'Agni', Vortex: 'Bhanvar', Cluster: 'Bindu', 'Big blast': 'Vistar', Aftershock: 'Pratidhvani', Gravity: 'Akarshan', Supernova: 'Mahasphot',
    Glacier: 'Himnad', Prism: 'Indradhanush', Storm: 'Jhanjha', Overcharge: 'Atibal', Brittle: 'Bhangur', 'Deep freeze': 'Hima Bandh', Shatter: 'Khanda', 'Absolute zero': 'Mahashishir',
    Vault: 'Kosha', Mason: 'Shilpi', Beacon: 'Deepa', Rich: 'Dhani', Guardian: 'Rakshak', Dividend: 'Labha', 'Star bait': 'Mriga Jaal', Rally: 'Utsaha', Jackpot: 'Khazana',
    Treasury: "Kubera's Vault", Fortress: 'Durg', Monument: 'Stambha',
    Booster: 'Shankhanaad', Relay: 'Sanchar', Conductor: 'Dhara', 'Strong link': 'Sutra', Quicken: 'Tvarit', Kinship: 'Kutumb', 'Stronger link': 'Dridh Sutra', Spark: 'Sphulinga',
    'Perfect link': 'Purna Sutra', Overdrive: 'Ativega', 'Grand link': 'Maha Sutra',
    'Big Bertha': 'Maha Naga', Minefield: 'Naga Loka', Roller: 'Sarpa Gati', 'Frost mine': 'Hima Naga', Shrapnel: 'Vishakana', 'Double charge': 'Dvi Damsh',
  };
  const ENEMIES = {
    basic: 'Rakshasa', swarm: 'Pishacha', tank: 'Daitya', armor: 'Danava', medic: 'Asura Vaidya', split: 'Dvidha', jammer: 'Mayavi',
    hopper: 'Vetala', siege: 'Vimana', phantom: 'Bhoota', warden: 'Kavachi', sprout: 'Raktabija', gold: 'Swarna Mriga', boss: 'Asura king',
  };
  const BOSSES = {
    cleave: 'Shumbha & Nishumbha', bulwark: 'Hiranyakashipu', brood: 'Mahishasura', hush: 'Andhaka', furnace: 'Bhasmasura', mirror: 'Mayasura',
    colossus: 'Kumbhakarna', hydra: 'Ravana', tide: 'Vritra', eclipse: 'Rahu', wraith: 'Kalanemi', juggernaut: 'Narakasura',
    legion: 'Tarakasura', shifter: 'Jalandhara', aegis: 'Tripurasura', siegebreaker: 'Shalva',
  };
  const PERKS = {
    twin: "Gandiva's Twin", sharp: 'Tikshna', flanks: 'Garuda Vyuha', heavy: 'Mahachakra', focus: 'Vajra Tej', lone: 'Ekalavya', charge: 'Naga Visha',
    finisher: 'Antim Prahar', bleed: 'Rakta Dhara', wide: 'Kampan', giant: "Bhima's Might", hunter: 'Asura Vadha', lucky: 'Bhagya', rush: 'Pratham Prahar',
    overkill: 'Ati Shakti', meteor: 'Ulka', thunder: 'Megh Garjana',
    refund: "Vishwakarma's Forge", freeroll: "Kamadhenu's Gift", bounty: 'Dakshina', stock: 'Haat Bazaar', warm: 'Abhyasa', partners: 'Sakha', bargain: 'Mol Bhav',
    golden: 'Swarna Kona', fluke: 'Varadan', squad: 'Sena', recycle: 'Punarjanma', interest: 'Vriddhi', starlight: 'Nakshatra', grit: 'Dhairya', momentum: 'Vega',
    loot: "Lanka's Gold", spectrum: 'Panchatattva',
    mender: "Nala's Masons", patch: 'Punarnirman', thorns: 'Kantaka', cold: 'Hima Vayu', ward: 'Lakshman Rekha', stall: 'Stambhan', spikes: 'Shool Prakar',
    thick: 'Vajra Prakar', tar: 'Panka', chill: 'Shishir', breaker: 'Kavacha Bhedan', silence: 'Mauna', regen: 'Amrit', shock: 'Bhukamp', chains: 'Naga Pasha',
    stand: "Abhimanyu's Stand", chain: 'Vidyut',
  };
  const UPGRADES = { power: 'Tejas', bounty: 'Prana', core: 'Prakara', rows: 'Vyuha', cards: 'Ayudha', crit: 'Trishakti', night: 'Dhyana' };
  const MEDALS = {
    waves: 'Dwarpal', bosses: 'Asura Hanta', merges: 'Sangam', level: 'Shikhar', evolved: 'Avatar', kills: 'Vijaya', clean: 'Akshat', streak: 'Agni',
    perks: 'Ratnakar', pure: 'Ekagra', few: 'Alpa Sena', golds: 'Swarna Shikari', fused: 'Rasayana', duels: 'Pratidwandi', tactics: 'Chanakya', daily: 'Nitya',
  };
  const MODES = { relaxed: 'Sahaj', normal: 'Madhyam', hard: 'Kathin' };
  const LANES = ['Shakti', 'Artha', 'Raksha'];
  // Words swapped inside descriptions. Longest first, so "golden stars" wins over "stars".
  const WORDS = [
    ['golden stars', 'golden deer'], ['golden star', 'golden deer'],
    ['triangles', 'trishuls'], ['triangle', 'trishul'], ['circles', 'chakras'], ['circle', 'chakra'], ['squares', 'kalashas'], ['square', 'kalasha'],
    ['diamonds', 'vajras'], ['diamond', 'vajra'], ['hexagons', 'shankhas'], ['hexagon', 'shankha'], ['pentagons', 'nagastras'], ['pentagon', 'nagastra'],
    ['darts', 'pishachas'], ['dart', 'pishacha'],
  ];
  const swapWords = t => typeof t !== 'string' ? t : WORDS.reduce((out, [a, b]) => out.replace(new RegExp(`\\b${a}\\b`, 'gi'), m => m[0] === m[0].toUpperCase() ? b[0].toUpperCase() + b.slice(1) : b), t);

  let orig = null, on = false;
  // Every object whose name or text changes, as [object, new name or null].
  function targets() {
    const out = [];
    for (const [k, T] of Object.entries(Core.TYPES)) out.push([T, TYPES[k]]);
    for (const rows of Object.values(Core.FORMS)) for (const row of rows) for (const f of row) out.push([f, f]);
    for (const [k, E] of Object.entries(Core.ENEMIES)) out.push([E, ENEMIES[k]]);
    for (const [k, B] of Object.entries(Core.BOSSES)) out.push([B, BOSSES[k]]);
    for (const [k, P] of Object.entries(Core.PERKS)) out.push([P, PERKS[k]]);
    for (const [k, U] of Object.entries(Core.UPGRADES)) out.push([U, UPGRADES[k]]);
    for (const [k, M] of Object.entries(Core.MEDALS)) out.push([M, MEDALS[k]]);
    for (const [k, M] of Object.entries(Core.MODES)) out.push([M, MODES[k]]);
    Core.LANES.forEach((L, i) => out.push([L, LANES[i]]));
    return out;
  }
  function apply(want) {
    if (want === on) return;
    const list = targets();
    // Shared powers (Power, Haste...) appear several times; each object is saved and changed once.
    if (!orig) { orig = new Map(); for (const [o] of list) if (!orig.has(o)) orig.set(o, { name: o.name, text: o.text }); }
    const done = new Set();
    for (const [o, name] of list) {
      if (done.has(o)) continue; done.add(o);
      const was = orig.get(o);
      if (want) {
        o.name = name === o ? (FORMS[was.name] || was.name) : (name || was.name);
        if (typeof was.text === 'string') o.text = swapWords(was.text);
      } else { o.name = was.name; if (typeof was.text === 'string') o.text = was.text; }
    }
    on = want;
  }
  // Tactics also uses "square" for a square of the board, so there only the core piece is renamed.
  const tactics = t => {
    if (!on || typeof t !== 'string') return t;
    t = t.replace(/\b(your|enemy|green) square(s?)\b/gi, (m, a, p) => a + ' kalasha' + p).replace(/\bSquare\b(?=\s*<)/g, 'Kalasha');
    return swapWords(t.replace(/(s)(quares?)\b/gi, '$1\u0001$2')).replace(/\u0001/g, ''); // board squares stay squares
  };
  return { apply, words: t => on ? swapWords(t) : t, tactics, get on() { return on; } };
})();
