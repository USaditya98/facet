'use strict';
/* Game rules only: no drawing, no DOM. Shared by the app and tools/simulate.js. */
const Core = (() => {
  const VERSION = '3.6'; // set by tools/release.js; must match ui.js
  const COLS = 6, MAX_ROWS = 5, WAVES = 8, MAX_LEVEL = 50, EVOLVE = 10, STAGES = 4;

  const TYPES = {
    tri: { name: 'Triangle', sector: 1, dmg: 10, rate: 1.6, text: 'Fast shots at the nearest enemy in its column.' },
    circ: { name: 'Circle', sector: 1, dmg: 11, rate: 0.75, text: 'Slow blasts that also hit the columns on each side.' },
    sq: { name: 'Square', sector: 2, text: 'Does not fight. Raises the energy you earn from enemies.' },
    dia: { name: 'Diamond', sector: 3, dmg: 6, rate: 1, text: 'A beam that hits and slows everything in its column.' },
    hex: { name: 'Hexagon', sector: 4, text: 'Does not fight. Strengthens the shapes directly beside it.' },
    pent: { name: 'Pentagon', sector: 5, dmg: 40, rate: 0.5, text: 'Lays mines near the wall in its column. They go off when an enemy steps on them.' },
    // Fusions are never for sale. Each is made from two different shapes that have both finished evolving (level 40 or more).
    rocket: { name: 'Rocket', from: ['tri', 'circ'], sector: 1e9, dmg: 30, rate: 1.3, text: 'Fast rockets that explode, hitting everything near the target and the columns beside it.' },
    blizzard: { name: 'Blizzard', from: ['circ', 'dia'], sector: 1e9, dmg: 20, rate: 0.75, text: 'Freezing blasts that slow a whole area, and sometimes stop enemies in place.' },
    laser: { name: 'Laser', from: ['tri', 'dia'], sector: 1e9, dmg: 19, rate: 4, text: 'A beam that ignores plating and grows up to three times stronger the longer it stays on one target.' },
    launcher: { name: 'Minelayer', from: ['tri', 'pent'], sector: 1e9, dmg: 160, rate: 0.9, text: 'Fires mines up the column, right in front of the nearest enemy.' },
    bank: { name: 'Bank', from: ['sq', 'hex'], sector: 1e9, text: 'Does not fight. Earns extra energy and strengthens the shapes beside it.' },
  };
  // Shapes evolve at levels 10, 20, 30 and 40, choosing one of two powers each time.
  // A shape remembers its choices as a string: 'ab' means the first power at 10, the second at 20.
  const POWER = { icon: 'power', name: 'Power', text: 'Deals 35% more damage.', mod: { dmg: 1.35 } };
  const HASTE = { icon: 'bounty', name: 'Haste', text: 'Attacks 35% faster.', mod: { rate: 1.35 } };
  const BOSS = { icon: 'bosses', name: 'Boss breaker', text: 'Deals 75% more damage to bosses.', mod: { boss: 1.75 } };
  const END = { icon: 'finisher', name: 'Executioner', text: 'Deals 60% more damage to enemies below half health.', mod: { weak: 1.6 } };
  const FORMS = {
    tri: [
      [{ name: 'Sniper', text: 'Shots hit three times as hard and ignore plating, but it fires less often.' }, { name: 'Repeater', text: 'Fires twice as fast with lighter shots. Great against shields and darts.' }, { name: 'Volley', text: 'Also shoots into the columns on each side, at 60% strength.' }],
      [POWER, HASTE, { icon: 'bounce', name: 'Ricochet', text: '30% of shots bounce to another enemy anywhere, at 60% strength.', mod: { bounce: 0.3 } }],
      [{ icon: 'twin', name: 'Pierce', text: 'Each shot also hits the next enemy behind, at half strength.', mod: { through: 0.5 } }, { icon: 'crit', name: 'Keen eye', text: '15% of shots deal triple damage.', mod: { crit: 0.15 } }, { icon: 'far', name: 'Long shot', text: 'Up to 60% more damage to enemies that are still far from your wall.', mod: { far: 0.6 } }],
      [BOSS, END, { icon: 'storm', name: 'Bullet storm', text: 'Every eighth shot sets off a burst of four quick ones.', mod: { rapid: 8 } }],
    ],
    circ: [
      [{ name: 'Mortar', text: 'Reaches two columns to each side, with a bigger blast.' }, { name: 'Ember', text: 'Blasts set enemies on fire, so they keep burning for two seconds.' }, { name: 'Vortex', text: 'Blasts drag enemies back up the column.' }],
      [POWER, HASTE, { icon: 'cluster', name: 'Cluster', text: 'Each blast throws two small bombs at other enemies, at 35% strength.', mod: { cluster: 0.35 } }],
      [{ icon: 'wide', name: 'Big blast', text: 'Blasts reach much further up and down the columns.', mod: { wide: 0.1 } }, { icon: 'merges', name: 'Aftershock', text: 'Every blast is followed by a second one at 35% strength.', mod: { after: 0.35 } }, { icon: 'swirl', name: 'Gravity', text: 'Blasts also slow enemies by 35% for a second.', mod: { drag: 0.35 } }],
      [BOSS, END, { icon: 'nova', name: 'Supernova', text: 'Every sixth blast spreads across all columns and hits 50% harder.', mod: { nova: 6 } }],
    ],
    dia: [
      [{ name: 'Glacier', text: 'Hits 40% harder and slows enemies far more.' }, { name: 'Prism', text: 'The beam also hits the columns on each side at half strength.' }, { name: 'Storm', text: 'Instead of a beam, lightning strikes three enemies anywhere.' }],
      [POWER, HASTE, { icon: 'zap', name: 'Overcharge', text: 'Every fourth attack deals triple damage.', mod: { triple: 4 } }],
      [{ icon: 'chill', name: 'Brittle', text: 'Enemies it hits take 15% more damage from everything for a moment.', mod: { brittle: 1.15 } }, { icon: 'lock', name: 'Deep freeze', text: 'Each hit has a 12% chance to stop an enemy in place. Bosses are immune.', mod: { freeze: 0.12 } }, { icon: 'burst', name: 'Shatter', text: 'Enemies it destroys burst and hurt the ones around them.', mod: { shatter: 0.3 } }],
      [BOSS, END, { icon: 'chill', name: 'Absolute zero', text: 'Every eighth attack freezes everything it hits for a moment. Bosses are immune.', mod: { zero: 8 } }],
    ],
    sq: [
      [{ name: 'Vault', text: 'Earns 75% more extra energy.' }, { name: 'Mason', text: 'Also repairs the wall by 4 each time you clear a wave.' }, { name: 'Beacon', text: 'Its whole row deals 15% more damage, and its later powers reach the whole row.', mod: { rally: 0.15 } }],
      [{ icon: 'bounty', name: 'Rich', text: 'Earns 40% more extra energy.', mod: { earn: 1.4 } }, { icon: 'clean', name: 'Guardian', text: 'Shapes beside it can never be switched off.', mod: { guard: 1 } }, { icon: 'gem', name: 'Dividend', text: 'Gives 2 extra shards each time you beat a new boss.', mod: { dividend: 2 } }],
      [{ icon: 'golds', name: 'Star bait', text: 'Golden stars appear more often.', mod: { bait: 0.02 } }, { icon: 'perks', name: 'Rally', text: 'Shapes beside it deal 25% more damage.', mod: { rally: 0.25 } }, { icon: 'crit', name: 'Jackpot', text: '6% of enemies drop triple energy.', mod: { lucky: 0.06 } }],
      [{ icon: 'bounty', name: 'Treasury', text: 'Earns 50% more extra energy.', mod: { earn: 1.5 } }, { icon: 'mender', name: 'Fortress', text: 'Repairs the wall by 6 more each time you clear a wave.', mod: { mend: 6 } }, { icon: 'core', name: 'Monument', text: 'Every shape on the board deals 10% more damage.', mod: { monument: 0.1 } }],
    ],
    hex: [
      [{ name: 'Booster', text: 'Strengthens the shapes beside it 80% more.' }, { name: 'Relay', text: 'Also strengthens the shapes diagonal to it.' }, { name: 'Conductor', text: 'Strengthens its whole column instead of the shapes around it.' }],
      [{ icon: 'level', name: 'Strong link', text: 'Its boost is 30% stronger.', mod: { amp: 1.3 } }, { icon: 'bounty', name: 'Quicken', text: 'Shapes it strengthens also attack 12% faster.', mod: { quick: 0.12 } }, { icon: 'kin', name: 'Kinship', text: 'Its boost grows 12% for each other hexagon on the board.', mod: { kin: 0.12 } }],
      [{ icon: 'level', name: 'Stronger link', text: 'Its boost is 30% stronger.', mod: { amp: 1.3 } }, { icon: 'clean', name: 'Guardian', text: 'Shapes it strengthens can never be switched off.', mod: { guard: 1 } }, { icon: 'crit', name: 'Spark', text: 'Shapes it strengthens have a 10% chance of triple damage.', mod: { spark: 0.1 } }],
      [{ icon: 'level', name: 'Perfect link', text: 'Its boost is 40% stronger.', mod: { amp: 1.4 } }, { icon: 'bounty', name: 'Overdrive', text: 'Shapes it strengthens also attack 20% faster.', mod: { quick: 0.2 } }, { icon: 'wide', name: 'Grand link', text: 'Every other shape on the board gets a third of its boost.', mod: { grand: 0.33 } }],
    ],    pent: [
      [{ name: 'Big Bertha', text: 'Mines hit two and a half times as hard and reach the next columns, but it lays them half as fast.' }, { name: 'Minefield', text: 'Lays lighter mines twice as fast, and keeps six ready instead of three.' }, { name: 'Roller', text: 'Its mines roll up the column towards the enemy.' }],
      [POWER, HASTE, { icon: 'chill', name: 'Frost mine', text: 'Mines also slow enemies by half for a second.', mod: { drag: 0.5 } }],
      [{ icon: 'wide', name: 'Big blast', text: 'Mines reach much further up and down the column.', mod: { wide: 0.1 } }, { icon: 'crit', name: 'Keen eye', text: '15% of mines deal triple damage.', mod: { crit: 0.15 } }, { icon: 'cluster', name: 'Shrapnel', text: 'Each mine throws two small bombs at other enemies, at 35% strength.', mod: { cluster: 0.35 } }],
      [BOSS, END, { icon: 'merges', name: 'Double charge', text: 'Every mine goes off a second time at half strength.', mod: { after: 0.5 } }],
    ],

  };
  const FUSE = 40, fused = p => !!p && !!TYPES[p.t].from;
  const growth = p => !fused(p) ? 1 : p.l < 40 ? 1.35 ** (Math.floor(p.l / 10) - 1) : 1.3 * 1.35 ** (Math.floor(p.l / 10) - 4); // fusions get stronger by themselves every 10 levels; below 40 only fusions made before 2.6
  const form = p => p.f ? p.f[0] : ''; // the first choice decides what kind of shape it became
  const stage = p => p.f ? p.f.length : 0;
  const powersOf = p => [...(p.f || '')].map((q, n) => FORMS[p.t][n]['abc'.indexOf(q)]);
  const mix = {};
  // All of a shape's chosen powers rolled into one set of numbers.
  function mods(p) {
    const key = p.t + (p.f || ''); if (mix[key]) return mix[key];
    const m = { dmg: 1, rate: 1, boss: 1, weak: 1, earn: 1, amp: 1 }; // these multiply; the rest add up
    for (const k of ['crit', 'through', 'wide', 'after', 'brittle', 'freeze', 'guard', 'bait', 'rally', 'mend', 'quick', 'bounce', 'far', 'rapid', 'cluster', 'drag', 'nova', 'triple', 'shatter', 'zero', 'dividend', 'lucky', 'monument', 'kin', 'spark', 'grand']) m[k] = 0;
    for (const q of powersOf(p)) for (const k in q.mod || {}) m[k] = ['dmg', 'rate', 'boss', 'weak', 'earn', 'amp'].includes(k) ? m[k] * q.mod[k] : m[k] + q.mod[k];
    return mix[key] = m;
  }
  const ENEMIES = {
    basic: { name: 'Drone', hp: 1, spd: 1, cost: 1, leak: 1, from: 0, text: 'No tricks.' },
    swarm: { name: 'Dart', hp: 0.35, spd: 1.6, cost: 0.45, leak: 1, from: 2, text: 'Small and fast, in threes. Circles and diamonds clear them.' },
    tank: { name: 'Slab', hp: 3.4, spd: 0.55, cost: 3, leak: 3, from: 5, text: 'Slow, with lots of health.' },
    armor: { name: 'Plated', hp: 1.3, spd: 0.8, cost: 1.8, leak: 2, from: 10, armor: true, text: 'Plating blocks part of every hit. Use a few high-level shapes.' },
    medic: { name: 'Medic', hp: 1.2, spd: 0.75, cost: 2, leak: 1, from: 13, text: 'Heals other enemies near it. Circles and diamonds can reach it behind the front line.' },
    split: { name: 'Splitter', hp: 1.4, spd: 0.8, cost: 2, leak: 2, from: 17, text: 'Breaks into two darts, one column to each side.' },
    jammer: { name: 'Jammer', hp: 1.3, spd: 0.8, cost: 2, leak: 1, from: 21, text: 'Keeps switching off the front attacker in its column. Put a second one behind it.' },
    hopper: { name: 'Hopper', hp: 1, spd: 0.85, cost: 1.5, leak: 1, from: 8, text: 'Jumps to the next column every two seconds. Cover columns side by side.' },
    siege: { name: 'Siege', hp: 2.4, spd: 0.8, cost: 3, leak: 1, from: 24, text: 'Stops halfway and shells your wall until you destroy it. Focus your damage on its column.' },
    phantom: { name: 'Phantom', hp: 1.1, spd: 0.85, cost: 1.9, leak: 2, from: 29, text: "Fades out, and can't be aimed at while faded. Blasts and beams still hit it." },
    warden: { name: 'Warden', hp: 1.6, spd: 0.7, cost: 2.4, leak: 2, from: 37, text: 'Gives enemies near it a shield that blocks two hits. Fast, light attacks strip them.' },
    sprout: { name: 'Sprout', hp: 1.7, spd: 0.75, cost: 2.3, leak: 2, from: 45, text: 'Regrows quickly whenever you stop hitting it. Finish it in one go.' },
    gold: { name: 'Golden star', hp: 2.2, spd: 0, cost: 0, leak: 0, from: 1e9, text: 'Rare. Dashes across the columns and never hits your wall. Catch it for a big reward.' },
    boss: { name: 'Boss', hp: 1, spd: 0.42, cost: 0, leak: 99, from: 999 },
  };
  // Bosses take turns, one per sector. All of them switch columns, and one breach ends the wave.
  const BOSSES = {
    cleave: { name: 'The Cleaver', hp: 1, text: 'Splits in two at half health. Defend more than one column.' },
    bulwark: { name: 'The Bulwark', hp: 0.8, text: 'Its shield blocks whole hits, big or small, and returns once at half health. Fast triangles break it soonest.' },
    brood: { name: 'The Brood', hp: 0.85, text: 'Keeps calling darts into the columns around it. Bring circles or diamonds.' },
    hush: { name: 'The Hush', hp: 0.85, text: 'Switches off every shape in its column for a moment. Spread your damage out.' },
    furnace: { name: 'The Furnace', hp: 0.9, text: 'The more you hurt it, the faster it runs. Slow it with diamonds and guard every column.' },
    mirror: { name: 'The Mirror', hp: 0.85, text: 'Takes half damage from the kind of attacker you have most of. Mix your shapes.' },
    // Giants: bigger and tougher, from sector 7. Their tricks live in hurt(), act() and step().
    colossus: { name: 'The Colossus', giant: true, hp: 1.1, text: 'Stone plates cut all damage by 30% until it falls below half health.' },
    hydra: { name: 'The Hydra', giant: true, hp: 1.35, text: 'Grows a new head at two thirds and at one third of its health. Each head walks down a column of its own.' },
    tide: { name: 'The Tide', giant: true, hp: 1.1, text: 'Every five seconds it surges every enemy forward. Kill fast, or slow them all.' },
    eclipse: { name: 'The Eclipse', giant: true, hp: 1.1, text: 'Every six seconds it switches off your two strongest shapes. Spread your strength.' },
    wraith: { name: 'The Wraith', giant: true, hp: 0.95, text: 'Fades out for a moment every few seconds, and nothing can hit it then.' },
    juggernaut: { name: 'The Juggernaut', giant: true, hp: 1.1, text: 'Gets faster every time it changes column, and cannot be pulled back.' },
    legion: { name: 'The Legion', giant: true, hp: 1.3, text: 'Calls a tank into a column beside it every six seconds.' },
    shifter: { name: 'The Shifter', giant: true, hp: 1.2, text: 'Every five seconds it shrugs off 70% of the damage from one kind of shape. Mix your attackers.' },
    aegis: { name: 'The Aegis', giant: true, hp: 1.1, text: 'Every five seconds it shields itself and every enemy near it.' },
    siegebreaker: { name: 'The Siegebreaker', giant: true, hp: 1.25, text: 'Stops halfway down and shells your wall every four seconds until it falls.' },
  };
  // Sectors 1 to 6 meet the first six bosses; sectors 7 to 16 meet the giants; after that all sixteen take turns.
  const FIRST_BOSSES = Object.keys(BOSSES).filter(k => !BOSSES[k].giant), GIANTS = Object.keys(BOSSES).filter(k => BOSSES[k].giant);
  const SHIELD = 14;
  const UPGRADES = {
    power: { name: 'Damage', value: l => `+${l * 12}%`, max: 60, cost: l => Math.ceil(3 * 1.35 ** l), text: l => `All damage +${l * 12}%` },
    bounty: { name: 'Energy', value: l => `+${l * 10}%`, max: 60, cost: l => Math.ceil(3 * 1.4 ** l), text: l => `Energy earned +${l * 10}%` },
    core: { name: 'Wall', value: l => `${10 + l * 3}`, max: 10, cost: l => Math.ceil(2 * 1.5 ** l), text: l => `Wall strength ${10 + l * 3}` },
    rows: { name: 'Rows', value: l => `${2 + l}`, max: 3, cost: l => [4, 12, 45][l], text: l => `Board has ${2 + l} rows` },
    cards: { name: 'Choices', value: l => `${3 + l}`, max: 1, cost: () => 15, text: l => `${3 + l} shapes on offer` },
    crit: { name: 'Triple hits', value: l => `${l * 3}%`, max: 10, cost: l => Math.ceil(4 * 1.5 ** l), text: l => `${l * 3}% chance of triple damage` },
    night: { name: 'Away time', value: l => `${4 + l * 2}h`, max: 5, cost: l => Math.ceil(3 * 1.6 ** l), text: l => `Energy builds up for ${4 + l * 2} hours while away` },
  };

  // One is chosen after each boss. "sector" is the earliest sector it can be offered in.
  const PERKS = {
    twin: { name: 'Twin points', text: 'Triangles shoot two enemies at once, but fire 10% slower.' },
    wide: { name: 'Shockwave', text: 'Circle blasts reach further and hit the side columns at full strength.' },
    golden: { name: 'Golden corners', sector: 2, text: 'Squares also strengthen the shapes beside them by 35%.' },
    refund: { name: 'Front-line forge', text: 'Merging in the front row pays back a quarter of the shape\'s cost.' },
    finisher: { name: 'Finisher', text: 'Enemies below 20% health are destroyed at once. Bosses are immune.' },
    lone: { name: 'Lone wolf', text: 'A shape with nothing beside it, above it or below it deals 60% more damage.' },
    flanks: { name: 'Strong flanks', text: 'Shapes in the two outer columns deal 50% more damage.' },
    spikes: { name: 'Spiked wall', text: 'When an enemy hits the wall, everything else in that column is badly hurt.' },
    mender: { name: 'Night masons', text: 'Clearing a wave repairs the wall by 3.' },
    hunter: { name: 'Boss hunter', text: 'Bosses take 75% more damage.' },
    freeroll: { name: 'Fresh stock', text: 'Your first reroll before each wave is free.' },
    chill: { name: 'Deep chill', sector: 3, text: 'Slowed enemies take 25% more damage from everything.' },
    spectrum: { name: 'Full spectrum', sector: 4, text: 'With five different kinds of shape on your board, all damage is up 25%.' },
    thunder: { name: 'Thunderclap', text: 'Every twelfth enemy you destroy calls lightning down on all the others.' },
    ward: { name: 'Second wind', text: 'The first enemy to reach your wall in each fight is thrown back, even a boss.' },
    meteor: { name: 'Meteor', text: 'Six seconds into each fight, a meteor hits the busiest column.' },
    rush: { name: 'First strike', text: 'Everything attacks 50% faster for the first six seconds of a fight.' },
    stand: { name: 'Last stand', text: 'All damage is up 50% while your wall is below a third.' },
    warm: { name: 'Warm-up', text: 'Each merge before a fight adds 3% damage in that fight, up to 30%.' },
    patch: { name: 'Patchwork', text: 'Every fifteenth enemy you destroy repairs the wall by 1.' },
    squad: { name: 'Squad goals', text: 'Any kind of shape you have four or more of deals 20% more damage.' },
    // Added in 3.5. "icon" borrows a picture from elsewhere in the game.
    sharp: { name: 'Sharpened points', icon: 'crit', text: 'Triangles, and fusions made with them, deal 30% more damage.' },
    heavy: { name: 'Heavy shells', icon: 'nova', text: 'Circles, and fusions made with them, deal 30% more damage.' },
    focus: { name: 'Focused light', icon: 'zap', text: 'Diamonds, and fusions made with them, deal 30% more damage.' },
    charge: { name: 'Bigger charges', icon: 'merges', text: 'Pentagons, and fusions made with them, deal 30% more damage.' },
    lucky: { name: 'Lucky strikes', icon: 'golds', text: 'Every attack has an extra 5% chance to deal triple damage.' },
    overkill: { name: 'Overkill', icon: 'twin', text: 'Damage left over after a kill carries on to the next enemy in that column.' },
    bleed: { name: 'Bleeding edge', icon: 'finisher', text: 'Triangle hits make enemies bleed for another quarter of the hit over two seconds.' },
    giant: { name: 'Giant killer', icon: 'level', text: 'Tanks, armoured, siege and warden enemies take 40% more damage.' },
    chain: { name: 'Chain lightning', icon: 'thunder', text: 'Every tenth enemy you destroy sends lightning into three others.' },
    momentum: { name: 'Momentum', icon: 'streak', text: 'Each kill in a streak adds 3% damage, up to 30%.' },
    interest: { name: 'Interest', icon: 'bounty', text: "Clearing a wave adds 5% of your unspent energy, up to the wave's own reward." },
    bargain: { name: 'Bargain', icon: 'gem', text: 'Shapes cost 10% less.' },
    recycle: { name: 'Recycling', icon: 'refund', text: 'Selling a shape pays 90% of its cost instead of 60%.' },
    fluke: { name: 'Lucky merge', icon: 'merges', text: '8% of merges jump an extra level.' },
    bounty: { name: 'Bounty', icon: 'bounty', text: 'Enemies give 25% more energy.' },
    loot: { name: 'Boss loot', icon: 'bosses', text: 'Beating a boss gives 3 more shards.' },
    starlight: { name: 'Starlight', icon: 'star', text: 'Golden stars appear twice as often.' },
    grit: { name: 'Grit', icon: 'stand', text: 'After a lost wave, all damage is up 30% until you win again.' },
    stock: { name: 'Good stock', icon: 'freeroll', text: 'Rerolls cost half as much.' },
    partners: { name: 'Partners', icon: 'kin', text: 'A shape with the same kind of shape beside it deals 15% more damage.' },
    thick: { name: 'Thick walls', icon: 'core', text: 'Your wall is 6 stronger.' },
    regen: { name: 'Mortar', icon: 'mender', text: 'During a fight the wall repairs by 1 every eight seconds.' },
    cold: { name: 'Cold front', icon: 'chill', text: 'All enemies move 10% slower.' },
    tar: { name: 'Tar pits', icon: 'lock', text: 'Enemies in the last third of a column move 30% slower.' },
    thorns: { name: 'Thorns', icon: 'spikes', text: 'Enemies that reach the wall do 1 less damage.' },
    shock: { name: 'Shock wall', icon: 'zap', text: 'When the wall is hit, every enemy is slowed by half for two seconds.' },
    breaker: { name: 'Shieldbreaker', icon: 'clean', text: 'Every shield blocks half as many hits.' },
    silence: { name: 'Silence', icon: 'ward', text: 'Shapes that get switched off come back twice as fast.' },
    stall: { name: 'Stall', icon: 'lock', text: 'Enemies wait three seconds before they start walking.' },
    chains: { name: 'Heavy chains', icon: 'bosses', text: 'Bosses move 25% slower.' },
  };
  // The perk road: three lanes, one stop per boss. From your lane you can step to the same lane or one next to it.
  // When a lap ends the road starts again, and only perks you do not have yet are offered.
  const LANES = [
    { name: 'Attack', perks: ['twin', 'sharp', 'flanks', 'heavy', 'focus', 'lone', 'charge', 'finisher', 'bleed', 'wide', 'giant', 'hunter', 'lucky', 'rush', 'overkill', 'meteor', 'thunder'] },
    { name: 'Craft', perks: ['refund', 'freeroll', 'bounty', 'stock', 'warm', 'partners', 'bargain', 'golden', 'fluke', 'squad', 'recycle', 'interest', 'starlight', 'grit', 'momentum', 'loot', 'spectrum'] },
    { name: 'Guard', perks: ['mender', 'patch', 'thorns', 'cold', 'ward', 'stall', 'spikes', 'thick', 'tar', 'chill', 'breaker', 'silence', 'regen', 'shock', 'chains', 'stand', 'chain'] },
  ];
  const ROAD_LEN = LANES[0].perks.length;
  // Daily puzzles keep drawing from the perks that existed when they began, so every day's puzzle stays the same.
  const DAILY_PERKS = Object.keys(PERKS).slice(0, Object.keys(PERKS).indexOf('sharp'));

  // Achievements: three tiers each. "at" reads progress straight from the save wherever it can,
  // so things done before achievements existed still count.
  const PAY = [1, 2, 4];
  const MEDALS = {
    waves: { name: 'Front line', tiers: [10, 40, 100], text: n => `Clear ${n} waves`, at: s => s.top },
    bosses: { name: 'Giant slayer', tiers: [1, 5, 12], text: n => n === 1 ? 'Beat a boss' : `Beat ${n} bosses`, at: s => Math.floor(s.top / WAVES) },
    merges: { name: 'Fusion', tiers: [25, 250, 1500], text: n => `Merge ${n} times`, at: s => s.merges },
    level: { name: 'High rise', tiers: [10, 25, 40], text: n => `Build a level ${n} shape`, at: s => s.stats.best },
    evolved: { name: 'New form', tiers: [1, 10, 40], text: n => n === 1 ? 'Evolve a shape' : `Evolve ${n} shapes`, at: s => s.stats.evolved },
    kills: { name: 'Clean sweep', tiers: [100, 1500, 8000], text: n => `Destroy ${n} enemies`, at: s => s.stats.kills },
    clean: { name: 'Untouched', tiers: [5, 30, 100], text: n => `Clear ${n} waves with no wall damage`, at: s => s.stats.clean },
    streak: { name: 'On fire', tiers: [10, 25, 45], text: n => `Get a streak of ${n}`, at: s => s.stats.streak },
    perks: { name: 'Collector', tiers: [1, 5, 13], text: n => n === 1 ? 'Choose a perk' : `Own ${n} perks`, at: s => s.perks.length },
    pure: { name: 'Purist', tiers: [1, 10, 30], text: n => `Clear ${n === 1 ? 'a wave' : `${n} waves`} with one kind of attacker`, at: s => s.stats.pure },
    few: { name: 'Small army', tiers: [1, 5, 20], text: n => `From sector 2, clear ${n === 1 ? 'a wave' : `${n} waves`} with 5 shapes or fewer`, at: s => s.stats.few },
    golds: { name: 'Star catcher', tiers: [1, 8, 25], text: n => n === 1 ? 'Catch a golden star' : `Catch ${n} golden stars`, at: s => s.stats.golds },
    fused: { name: 'Alchemist', tiers: [1, 3, 8], text: n => n === 1 ? 'Fuse two different shapes' : `Make ${n} fusions`, at: s => s.stats.fused },
    duels: { name: 'Rival', tiers: [1, 3, 10], text: n => n === 1 ? "Beat a friend's challenge" : `Beat ${n} different challenges`, at: s => s.stats.duels.length },
    tactics: { name: 'Tactician', tiers: [1, 10, 40], text: n => n === 1 ? 'Beat the computer at Tactics' : `Beat the computer at Tactics ${n} times`, at: s => s.stats.tx || 0 },
    daily: { name: 'Regular', tiers: [3, 7, 30], text: n => `Play the daily puzzle ${n} days in a row`, at: s => (s.daily || {}).most || 0 },
  };
  // Where one achievement stands: the tier being worked on, how far along it is, and whether it can be claimed.
  function medal(s, k) {
    const M = MEDALS[k], tier = s.medals[k] || 0, done = tier >= M.tiers.length, goal = M.tiers[Math.min(tier, M.tiers.length - 1)], at = M.at(s);
    return { tier, done, goal, at: Math.min(at, goal), ready: !done && at >= goal, pay: PAY[tier] || 0, text: M.text(goal) };
  }
  const readyMedals = s => s.ch ? [] : Object.keys(MEDALS).filter(k => medal(s, k).ready);
  function claimMedal(s, k) {
    const m = medal(s, k); if (s.ch || !m.ready) return 0;
    s.medals[k] = m.tier + 1; s.shards += m.pay; return m.pay;
  }

  // hp scales enemy health, pay scales the energy they drop. Friend challenges always use normal.
  const MODES = {
    relaxed: { name: 'Relaxed', hp: 0.5, pay: 1, text: 'Enemies have half the health. Same rewards.' },
    normal: { name: 'Normal', hp: 1, pay: 1, text: 'The way Facet is meant to be played.' },
    hard: { name: 'Hard', hp: 3, pay: 1.2, text: 'Enemies have three times the health and drop 20% more energy. Plan every wave.' },
  };
  const modeOf = s => MODES[!s.ch && s.mode] || MODES.normal;

  const mulberry = s => () => {
    s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };

  /* ---------- numbers ---------- */
  const sectorOf = w => Math.floor(w / WAVES) + 1;
  const TUNE = [1, 1, 1, 1, 1, 0.74, 0.73, 0.68, 1.29, 0.65, 0.98, 0.65, 0.55, 0.78, 0.96, 0.55, 1.02, 0.65, 0.55, 1.09, 0.86, 1.07, 1.22, 0.78, 1.21, 1.26, 1.3, 1.19, 1.28, 0.62, 0.75, 0.91, 1.68, 0.78, 1.73, 1.38, 1.31, 1.58, 1.12, 0.68, 1, 1.64, 1.21, 1.3, 1.56, 1.92, 1.18, 1.23, 1.93, 1.83, 1.74, 1.76, 1.22, 1.95, 1.92, 1.32, 1.49, 2.09, 2.14, 2.17, 1.7, 2.08, 1.45, 1.35, 1.62, 1.37, 1.5, 1.74, 1.38, 2.2, 2.2, 1.83, 2.2, 1.9, 2.2, 2.2, 2.2, 2.09, 2.2, 1.92];
  const TAIL = TUNE.slice(-16).reduce((a, b) => a + b, 0) / 16 || 1;
  const HP_GROW = 1.5, COST_GROW = 1.33;
  const tune = w => TUNE[w] || TAIL; // past the measured waves, carry on at the average of the last two sectors
  const hpBase = w => tune(w) * 30 * HP_GROW ** w;
  const waveReward = w => 24 * 1.13 ** w * (w < 6 ? 1.5 : 1);
  const power = l => 2.15 ** (l - 1);
  const cost = l => 10 * COST_GROW ** (l - 1); // since 2.6 levels cost less each, so shapes can finish evolving (level 40) during the campaign
  const rowsOf = s => { if (s.v !== 2) throw Error('This save needs upgradeSave first'); return 2 + s.up.rows; };
  const maxHp = s => 10 + s.up.core * 3 + (s.perks && s.perks.includes('thick') ? 6 : 0);
  const ampOf = p => (0.2 + 0.03 * p.l) * growth(p) * (form(p) === 'a' ? 1.8 : 1) * mods(p).amp;
  const earnOf = p => 0.04 * p.l * growth(p) * (form(p) === 'a' ? 1.75 : 1) * mods(p).earn;

  function newGame() {
    const s = {
      v: 2, grid: 2, w: 0, top: 0, hp: 10, energy: 45, shards: 0, board: Array(COLS * MAX_ROWS).fill(null),
      up: Object.fromEntries(Object.keys(UPGRADES).map(k => [k, 0])), offers: [], perks: [], seed: Math.floor(Math.random() * 2 ** 31), rolled: false, warm: 0, mode: 'normal', lost: 0, taught: [], merges: 0, medals: {}, stats: { best: 1, evolved: 0, kills: 0, clean: 0, streak: 0, pure: 0, few: 0, golds: 0, fused: 0, dry: 0, wins: 0, losses: 0, duels: [] }, sound: true, seen: Date.now(), climb: 1, road: { row: 0, lane: 1, lap: 0, shop: 1, free: 0 },
    };
    s.offers = [{ t: 'tri', l: 1 }, { t: 'tri', l: 1 }, { t: 'circ', l: 1 }];
    return s;
  }

  // Version 1 had five columns. Shapes keep their row and column; the new column starts empty on the right.
  function upgradeSave(old) {
    if (!old || !Array.isArray(old.board) || (old.v !== 1 && old.v !== 2)) return null;
    const fresh = newGame(), s = { ...fresh, ...old, v: 2, up: { ...fresh.up, ...old.up }, board: fresh.board };
    // Saves from before the perk road start it as far along as the perks they already have, in the middle lane.
    if (!old.road) s.road = { row: Math.min((old.perks || []).length, ROAD_LEN - 1), lane: 1, lap: 0 };
    // Before perks had prices, each new boss beaten earned one. Picks earned but not yet taken stay free.
    if (!s.road.shop) s.road = { ...s.road, shop: 1, free: Math.max(0, Math.floor((old.top || 0) / WAVES) - (old.perks || []).length) };
    // Boards used to start with three rows. Anyone from then keeps every row they had.
    s.grid = 2; if (!old.grid) s.up.rows = Math.min(UPGRADES.rows.max, s.up.rows + 1);
    const wide = old.v === 1 ? 5 : COLS;
    old.board.forEach((p, i) => { if (p) s.board[Math.floor(i / wide) * COLS + i % wide] = p; });
    // 2.6 made levels cheaper and enemies tougher. Boards from before are raised to about where a new player would be by then, keeping their choices.
    if (!old.climb) { s.climb = 1; s.board = s.board.map(p => p ? { ...p, l: Math.min(MAX_LEVEL - 1, Math.round(p.l * 1.8)) } : p); s.offers = []; }
    s.medals = { ...old.medals }; s.stats = { ...fresh.stats, ...old.stats };
    const on = s.board.filter(Boolean);
    s.stats.best = Math.max(s.stats.best, ...on.map(p => p.l)); s.stats.evolved = Math.max(s.stats.evolved, on.filter(p => p.f).length);
    return s;
  }

  /* ---------- perks ---------- */
  const has = (s, k) => s.perks.includes(k);
  const perkPool = s => Object.keys(PERKS).filter(k => !has(s, k));
  // Perks are bought with shards and energy. The shard price climbs along the road and again each lap;
  // the energy price follows the level of shapes on offer, so it stays fair at any stage.
  // perksOwed counts free picks: ones a save had earned from bosses before perks had prices.
  const perksOwed = s => s.ch ? 0 : Math.min(perkPool(s).length, (s.road && s.road.free) || 0);
  const perkPrice = (s, q) => perksOwed(s) ? { shards: 0, energy: 0, free: true } : { shards: 3 + Math.round(1.6 * q.row) + 12 * ((s.road && s.road.lap) || 0), energy: Math.round(cost(offerLevel(s)) * (1 + q.row * 0.1)) };
  const canBuy = (s, q) => { const p = perkPrice(s, q); return s.shards >= p.shards && s.energy >= p.energy; };
  const perkReady = s => !s.ch && roadChoices(s).some(q => canBuy(s, q));
  // The stops you can choose next: {k, row, lane}. Rows you already own completely are skipped;
  // if every perk in reach is owned, anything left in that row is offered instead.
  function roadChoices(s) {
    const at = s.road || { row: 0, lane: 1 };
    for (let n = 0; n < ROAD_LEN; n++) {
      const row = (at.row + n) % ROAD_LEN, stop = lane => ({ k: LANES[lane].perks[row], row, lane });
      let o = [at.lane - 1, at.lane, at.lane + 1].filter(l => l >= 0 && l < 3).map(stop).filter(q => !has(s, q.k));
      if (!o.length) o = [0, 1, 2].map(stop).filter(q => !has(s, q.k));
      if (o.length) return o;
    }
    return [];
  }
  const perkChoices = s => roadChoices(s).map(q => q.k);
  function takePerk(s, k) {
    const q = !s.ch && roadChoices(s).find(o => o.k === k); if (!q || !canBuy(s, q)) return false;
    const price = perkPrice(s, q); s.shards -= price.shards; s.energy -= price.energy;
    // trail: the stops taken on this lap, so the map can draw your route
    const old = s.road || {}, done = q.row + 1 === ROAD_LEN;
    s.perks.push(k); s.road = { row: (q.row + 1) % ROAD_LEN, lane: q.lane, lap: (old.lap || 0) + (done ? 1 : 0), trail: done ? [] : [...(old.trail || []), [q.row, q.lane]], shop: 1, free: Math.max(0, (old.free || 0) - (price.free ? 1 : 0)) };
    if (k === 'thick') s.hp += 6;
    return true;
  }

  const unlocked = s => Object.keys(TYPES).filter(t => TYPES[t].sector <= sectorOf(s.top));
  const topLevel = s => Math.max(1, ...s.board.map(p => p ? p.l : 0));
  // Offers keep pace with the base, so late play never needs hundreds of tiny buys.
  const offerLevel = s => Math.max(1, topLevel(s) - 3);
  const rerollCost = s => has(s, 'freeroll') && !s.rolled ? 0 : Math.ceil(cost(offerLevel(s)) * 0.3 * (has(s, 'stock') ? 0.5 : 1));
  const priceOf = (s, l) => cost(l) * (has(s, 'bargain') ? 0.9 : 1);
  function offer(s, rand = Math.random) {
    const bag = [];
    for (const t of unlocked(s)) for (let i = 0; i < ({ tri: 4, circ: 3, dia: 3, sq: 2, hex: 2, pent: 3 })[t]; i++) bag.push(t);
    return { t: bag[Math.floor(rand() * bag.length)], l: offerLevel(s) };
  }
  function fillOffers(s, rand) { while (!s.ch && s.offers.length < 3 + s.up.cards) s.offers.push(offer(s, rand)); }
  function reroll(s, rand, free) {
    if (s.ch) return false;
    if (!free) { if (s.energy < rerollCost(s)) return false; s.energy -= rerollCost(s); s.rolled = true; }
    s.offers = []; fillOffers(s, rand); return true;
  }

  /* ---------- board ---------- */
  // A fusion also grows by taking in either shape it was made from.
  const kin = (a, b) => a.t === b.t || (TYPES[a.t].from || []).includes(b.t) || (TYPES[b.t].from || []).includes(a.t);
  const same = (a, b) => a && b && a.l === b.l && a.l < MAX_LEVEL && kin(a, b);
  // The fusion two shapes would make, or null. Both must have made all their evolution choices, and be the same level.
  const fusionOf = (a, b) => !a || !b || a.t === b.t || a.l !== b.l || a.l >= MAX_LEVEL || fused(a) || fused(b) || stage(a) < STAGES || stage(b) < STAGES ? null : Object.keys(TYPES).find(k => TYPES[k].from && TYPES[k].from.includes(a.t) && TYPES[k].from.includes(b.t)) || null;
  function fuse(s, from, to) {
    const t = from !== to && fusionOf(s.board[from], s.board[to]); if (!t) return null;
    s.board[to] = { t, l: s.board[to].l }; s.board[from] = null; s.stats.fused++; return t;
  }
  // Merging keeps the powers of whichever shape has evolved further; if they are level, the one you drop onto.
  const merged = (there, p) => { const f = stage(p) > stage(there) ? p.f : there.f; const t = fused(p) ? p.t : there.t; return f && !fused(p) && !fused(there) ? { t, l: p.l + 1, f } : { t, l: p.l + 1 }; };
  const stagesAt = l => Math.min(STAGES, Math.floor(l / EVOLVE));
  const canEvolve = p => !!p && !fused(p) && stage(p) < stagesAt(p.l);
  function evolve(s, cell, f) {
    const p = s.board[cell]; if (!canEvolve(p) || !FORMS[p.t][stage(p)]['abc'.indexOf(f)]) return false;
    p.f = (p.f || '') + f; s.stats.evolved++; return true;
  }
  // Lucky merge: now and then a merge skips a level.
  const fluke = (s, p, rand = Math.random) => { if (has(s, 'fluke') && p.l < MAX_LEVEL - 1 && rand() < 0.08) { p.l++; s.flukes = (s.flukes || 0) + 1; } return p; };
  const refundOf = (s, cell, l) => has(s, 'refund') && cell < COLS ? cost(l) * 0.25 : 0;
  // src is {offer:i} or {cell:i}. Returns 'place' | 'merge' | 'swap' | 'poor' | 'full' | null
  function drop(s, src, cell, rand) {
    if (cell < 0 || cell >= rowsOf(s) * COLS) return null;
    const there = s.board[cell];
    if (src.offer !== undefined) {
      const o = s.offers[src.offer];
      if (!o) return null;
      if (s.energy < priceOf(s, o.l)) return 'poor';
      if (there && !same(there, o)) return 'full';
      s.energy -= priceOf(s, o.l);
      s.board[cell] = there ? fluke(s, merged(there, o), rand) : { t: o.t, l: o.l };
      s.stats.best = Math.max(s.stats.best, s.board[cell].l);
      if (there) { s.merges++; s.warm++; s.energy += refundOf(s, cell, o.l); }
      s.offers[src.offer] = offer(s, rand);
      return there ? 'merge' : 'place';
    }
    if (src.cell === cell) return null;
    const p = s.board[src.cell];
    if (!p) return null;
    if (same(p, there)) { s.board[cell] = fluke(s, merged(there, p), rand); s.board[src.cell] = null; s.stats.best = Math.max(s.stats.best, p.l + 1); s.merges++; s.warm++; s.energy += refundOf(s, cell, p.l); return 'merge'; }
    s.board[cell] = p; s.board[src.cell] = there;
    return there ? 'swap' : 'place';
  }
  const sellValue = (p, s) => Math.floor(cost(p.l) * (s && has(s, 'recycle') ? 0.9 : 0.6) * (fused(p) ? 2 : 1));
  function sell(s, cell) { const p = s.board[cell]; if (!p) return 0; s.board[cell] = null; const v = sellValue(p, s); s.energy += v; return v; }

  function neighbours(i) {
    const c = i % COLS, out = [];
    if (c > 0) out.push(i - 1);
    if (c < COLS - 1) out.push(i + 1);
    if (i >= COLS) out.push(i - COLS);
    if (i < COLS * (MAX_ROWS - 1)) out.push(i + COLS);
    return out;
  }
  function diagonals(i) {
    const c = i % COLS, r = Math.floor(i / COLS), out = [];
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (c + x >= 0 && c + x < COLS && r + y >= 0 && r + y < MAX_ROWS) out.push((r + y) * COLS + c + x);
    return out;
  }
  // Every cell that the support shape in cell i strengthens.
  function supports(s, i) {
    const p = s.board[i], f = p && form(p); if (!p) return [];
    const line = ok => Array.from({ length: rowsOf(s) * COLS }, (_, j) => j).filter(j => j !== i && ok(j));
    if (p.t === 'bank') return neighbours(i);
    if (p.t === 'hex') return f === 'c' ? line(j => j % COLS === i % COLS) : f === 'b' ? [...neighbours(i), ...diagonals(i)] : neighbours(i);
    if (p.t !== 'sq') return [];
    return f === 'c' ? line(j => Math.floor(j / COLS) === Math.floor(i / COLS)) : has(s, 'golden') || mods(p).rally || mods(p).guard ? neighbours(i) : [];
  }
  // What the support shapes add to the one in cell i.
  const around = (s, i, k) => s.board.reduce((sum, p, j) => p && (p.t === 'sq' || p.t === 'hex') && mods(p)[k] && supports(s, j).includes(i) ? sum + mods(p)[k] : sum, 0);
  function boost(s, i) {
    const me = s.board[i], near = neighbours(i), hexes = s.board.filter(p => p && p.t === 'hex').length;
    let b = 1 + around(s, i, 'rally');
    s.board.forEach((p, j) => {
      if (!p || j === i) return;
      if (p.t === 'hex' || p.t === 'bank') { const a = ampOf(p) * (1 + mods(p).kin * (hexes - 1)); b += supports(s, j).includes(i) ? a : a * mods(p).grand; }
      if (p.t === 'sq') b += mods(p).monument + (has(s, 'golden') && near.includes(j) ? 0.35 : 0);
    });
    if (has(s, 'lone') && !near.some(j => s.board[j])) b += 0.6;
    if (has(s, 'flanks') && (i % COLS === 0 || i % COLS === COLS - 1)) b += 0.5;
    if (has(s, 'squad') && s.board.filter(p => p && p.t === me.t).length >= 4) b += 0.2;
    if (has(s, 'spectrum') && new Set(s.board.filter(Boolean).map(p => p.t)).size >= 5) b *= 1.25;
    if (has(s, 'partners') && near.some(j => s.board[j] && s.board[j].t === me.t)) b += 0.15;
    const kind = TYPES[me.t].from || [me.t];
    for (const [perk, t] of [['sharp', 'tri'], ['heavy', 'circ'], ['focus', 'dia'], ['charge', 'pent']]) if (has(s, perk) && kind.includes(t)) b *= 1.3;
    if (has(s, 'grit') && s.lost > 0) b *= 1.3;
    return b;
  }
  const HIT = { tria: 3, trib: 0.62, tric: 0.85, circc: 0.9, diaa: 1.4, diac: 1.1, penta: 2.5, pentb: 0.6 }, RATE = { tria: 0.42, trib: 2, penta: 0.5, pentb: 2 };
  const damage = (s, i) => { const p = s.board[i]; return TYPES[p.t].dmg ? TYPES[p.t].dmg * power(p.l) * growth(p) * (HIT[p.t + form(p)] || 1) * mods(p).dmg * boost(s, i) * (1 + s.up.power * 0.12) : 0; };
  const rateOf = (s, p, i = -1) => TYPES[p.t].rate * (RATE[p.t + form(p)] || 1) * mods(p).rate * (i < 0 ? 1 : 1 + around(s, i, 'quick')) * (p.t === 'tri' && has(s, 'twin') ? 0.9 : 1);
  const slowOf = p => form(p) === 'a' ? Math.min(0.82, 0.5 + 0.015 * p.l) : Math.min(0.7, 0.32 + 0.015 * p.l);
  const earnMult = s => (1 + s.up.bounty * 0.1) * (1 + s.board.reduce((a, p) => a + (p && (p.t === 'sq' || p.t === 'bank') ? earnOf(p) : 0), 0));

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
    let budget = (6.5 + Math.min(16, w * 0.45)) * ([0.6, 0.75, 0.9][w] || 1) * (boss ? 0.5 : 1);
    const total = budget * (boss ? 2 : 1);
    const pool = Object.keys(ENEMIES).filter(k => ENEMIES[k].from <= w);
    // A wave favours one or two enemy kinds and, often, only some columns.
    const kinds = [pool[Math.floor(r() * pool.length)], pool[Math.floor(r() * pool.length)]];
    // Medics and wardens only make sense with someone to help.
    const helper = k => k === 'medic' || k === 'warden';
    if (helper(kinds[0])) kinds.reverse();
    if (helper(kinds[0])) kinds[0] = 'tank';
    let cols = Array.from({ length: COLS }, (_, i) => i);
    const shape = r();
    if (w > 1 && shape < 0.65) { cols.sort(() => r() - 0.5); cols = cols.slice(0, shape < 0.25 ? 2 : shape < 0.48 ? 3 : 4); }
    const span = 9 + Math.min(5, w * 0.1);
    while (budget > 0.2) {
      const k = kinds[r() < 0.6 ? 0 : 1], col = cols[Math.floor(r() * cols.length)];
      const at = r() * span, n = k === 'swarm' ? 3 : 1;
      for (let i = 0; i < n; i++) list.push({ k, col, at: at + i * 0.35 });
      budget -= ENEMIES[k].cost * n;
    }
    if (boss) list.push({ k: 'boss', boss: bossOf(w), col: 2 + sectorOf(w) % 2, at: 2, hp: total * 0.55 * BOSSES[bossOf(w)].hp });
    list.sort((a, b) => a.at - b.at);
    return list;
  }

  const bossOf = w => { const n = sectorOf(w) - 1; return n < 6 ? FIRST_BOSSES[n] : n < 16 ? GIANTS[n - 6] : Object.keys(BOSSES)[n % 16]; };
  // Enemy kinds that appear for the first time in wave w.
  const firsts = [];
  function introduces(w) {
    while (firsts.length <= w) {
      const known = new Set(firsts.flat());
      firsts.push([...new Set(wave(firsts.length).map(e => e.k))].filter(k => k !== 'boss' && !known.has(k)));
    }
    return firsts[w];
  }

  // The longer it is since the last golden star, the likelier the next one, so nobody waits for ever.
  const goldChance = s => s.ch || s.w < 3 || s.w % WAVES === WAVES - 1 ? 0 : (0.04 + 0.012 * s.stats.dry + s.board.reduce((a, p) => a + (p && p.t === 'sq' ? mods(p).bait : 0), 0)) * (has(s, 'starlight') ? 2 : 1);
  function startBattle(s, rand = Math.random) {
    const star = rand() < goldChance(s) ? { at: 2 + rand() * 5, dir: rand() < 0.5 ? 1 : -1, p: 0.2 + rand() * 0.25 } : null;
    if (!s.ch) s.stats.dry = star ? 0 : s.stats.dry + 1;
    const spawn = wave(s.w), base = hpBase(s.w) * modeOf(s).hp, pay = waveReward(s.w) * earnMult(s) * modeOf(s).pay;
    const sum = spawn.reduce((a, e) => a + (e.hp || ENEMIES[e.k].hp), 0);
    const warm = has(s, 'warm') ? 1 + Math.min(0.3, 0.03 * s.warm) : 1; s.warm = 0;
    const lucky = s.board.reduce((a, p) => a + (p ? mods(p).lucky : 0), 0);
    const army = {}; for (const p of s.board) if (p && TYPES[p.t].dmg) army[p.t] = (army[p.t] || 0) + 1 + p.l / 100;
    const perks = new Set(s.perks), bonus = perks.has('bounty') ? 1.25 : 1;
    return { perks, kinds: [...new Set(s.board.filter(p => p && TYPES[p.t].dmg).flatMap(p => TYPES[p.t].from || [p.t]))], mend: 0, heat: [], mines: [], mirror: Object.keys(army).sort((x, y) => army[y] - army[x])[0], count: s.board.map(() => 0), rapid: s.board.map(() => 0), sums: [], warm, lucky, warded: false, meteor: has(s, 'meteor'), w: s.w, t: 0, spawn, next: 0, en: [], shots: [], cool: s.board.map(() => rand() * 0.4), jam: s.board.map(() => 0), base, per: pay * bonus / sum, total: pay * bonus, earned: 0, killed: 0, run: 0, last: -9, leaked: false, star, ev: [], over: null, rand };
  }

  function hurt(s, b, e, d, quiet, o = {}) {
    if (e.dead || (e.faded && e.boss)) return; // a faded boss cannot be touched at all
    e.hitAt = b.t;
    if (e.shield > 0) { e.shield--; b.ev.push({ k: e.shield ? 'block' : e.boss ? 'unshield' : 'pop', e }); return; }
    const m = o.m || {}, crit = b.rand() < s.up.crit * 0.03 + (m.crit || 0) + (o.spark || 0) + (b.perks.has('lucky') ? 0.05 : 0);
    if (e.boss === 'colossus' && e.hp > e.max / 2) d *= 0.7;
    if (e.boss === 'shifter' && o.t && (TYPES[o.t].from || [o.t]).includes(e.resist)) d *= 0.3;
    if (b.perks.has('giant') && (e.k === 'tank' || e.k === 'armor' || e.k === 'siege' || e.k === 'warden')) d *= 1.4;
    if (b.perks.has('momentum')) d *= 1 + Math.min(0.3, 0.03 * (b.t - b.last < 1.3 ? b.run : 0));
    if (m.boss && e.k === 'boss') d *= m.boss;
    if (m.weak && e.hp < e.max / 2) d *= m.weak;
    if (e.brittle > 0) d *= 1.15;
    if (e.boss === 'mirror' && o.t && o.t === b.mirror) d *= 0.5;
    if (crit) d *= 3;
    if (e.slowT > 0 && has(s, 'chill')) d *= 1.25;
    if (e.k === 'boss' && has(s, 'hunter')) d *= 1.75;
    if (e.armor && !o.pierce) d = Math.max(d * 0.2, d - e.armor);
    e.hp -= d; e.flash = 0.1;
    const spare = -e.hp;
    if (e.k !== 'boss' && e.hp < e.max * 0.2 && has(s, 'finisher')) e.hp = 0;
    if (b.perks.has('bleed') && !o.burn && o.t && (TYPES[o.t].from || [o.t]).includes('tri') && !e.shield) { e.burn = Math.max(e.burnT > 0 ? e.burn : 0, d * 0.125); e.burnT = 2; }
    b.ev.push({ k: 'hit', e, crit, quiet, burn: o.burn });
    if (e.hp > 0) {
      if (e.boss === 'hydra') for (const [cut, n] of [[2 / 3, 1], [1 / 3, 2]]) if (e.hp <= e.max * cut && (e.heads || 0) < n) {
        e.heads = n; const col = e.col === 0 ? 1 : e.col === COLS - 1 ? COLS - 2 : e.col + (n === 1 ? -1 : 1);
        const head = foe(b, { k: 'tank', col }, e.p, 0, e.x); head.hp = head.max = e.max * 0.12; b.en.push(head); b.ev.push({ k: 'call', e });
      }
      if (e.boss && !e.turned && e.hp <= e.max / 2) {
        e.turned = true;
        if (e.boss === 'bulwark') { e.shield = b.perks.has('breaker') ? SHIELD / 2 : SHIELD; e.slowT = 0; b.ev.push({ k: 'shield', e }); }
        if (e.boss === 'cleave') {
          const at = e.col, twin = foe(b, { k: 'boss', boss: 'cleave', col: Math.min(COLS - 1, at + 1) }, e.p, e.worth / 2, e.x);
          e.col = Math.max(0, at - 1); e.worth /= 2; e.hp /= 2; e.max = e.hp; e.half = true;
          Object.assign(twin, { hp: e.hp, max: e.hp, turned: true, half: true }); b.en.push(twin);
          b.ev.push({ k: 'cleave', e });
        }
      }
      return;
    }
    e.dead = true; b.killed++; s.stats.kills++;
    b.run = b.t - b.last < 1.3 ? b.run + 1 : 1; b.last = b.t; s.stats.streak = Math.max(s.stats.streak, b.run);
    const star = e.k === 'gold';
    if (star) { s.stats.golds++; s.shards += 2; }
    const lucky = !star && b.lucky && e.worth && b.rand() < b.lucky, gain = star ? b.total : e.worth * b.per * (lucky ? 3 : 1);
    s.energy += gain; b.earned += gain;
    b.ev.push({ k: 'kill', e, gain, run: b.run, lucky });
    if (m.shatter) { b.ev.push({ k: 'shatter', e }); for (const q of b.en.slice()) if (!q.dead && Math.abs(q.col - e.col) <= 1 && Math.abs(q.p - e.p) < 0.16) hurt(s, b, q, e.max * m.shatter, true); }
    if (has(s, 'patch') && b.killed % 15 === 0 && s.hp < maxHp(s)) { s.hp++; b.ev.push({ k: 'patch' }); }
    if (b.perks.has('overkill') && spare > 0 && e.k !== 'gold') { const q = front(b, q => q !== e && !q.dead && q.col === e.col); if (q) hurt(s, b, q, spare, true); }
    if (b.perks.has('chain') && b.killed % 10 === 0) {
      const rest = b.en.filter(q => !q.dead && q !== e && q.p > 0.02 && q.col >= 0), who = [];
      while (who.length < 3 && rest.length) who.push(rest.splice(Math.floor(b.rand() * rest.length), 1)[0]);
      if (who.length) { b.ev.push({ k: 'thunder', who }); for (const q of who) hurt(s, b, q, b.base * 1.5, true); }
    }
    if (has(s, 'thunder') && b.killed % 12 === 0) {
      const who = b.en.filter(q => !q.dead && q.p > 0.02); b.ev.push({ k: 'thunder', who });
      for (const q of who) hurt(s, b, q, b.base * 0.9, true);
    }
    if (e.k === 'split') for (const side of [-1, 1]) {
      const col = Math.max(0, Math.min(COLS - 1, e.col + side));
      b.en.push(foe(b, { k: 'swarm', col }, e.p, 0, e.x));
    }
  }
  function foe(b, q, p = 0, worth, x) {
    const E = ENEMIES[q.k], hp = (q.hp || E.hp) * b.base;
    const spd = E.spd / 9 * (b.perks.has('cold') && q.k !== 'gold' ? 0.9 : 1) * (q.boss && b.perks.has('chains') ? 0.75 : 1);
    return { k: q.k, col: q.col, x: x === undefined ? q.col : x, p, hp, max: hp, spd, leak: Math.round(E.leak * (1 + (sectorOf(b.w) - 1) * 0.3)), armor: E.armor ? b.base * 0.14 : 0,
      worth: worth === undefined ? (q.hp || E.hp) : worth, slow: 0, slowT: 0, flash: 0, dead: false, hop: 3.5,
      boss: q.boss, act: q.k === 'medic' ? 0.8 : 2.5, shield: q.boss === 'bulwark' ? (b.perks.has('breaker') ? SHIELD / 2 : SHIELD) : 0, turned: false, burn: 0, burnT: 0, tick: 0, brittle: 0, stop: 0, grip: 1, hitAt: 0, faded: false };
  }
  // Special moves. "act" counts down to the next one.
  function act(s, b, e) {
    const column = () => { const o = []; for (let r = 0; r < rowsOf(s); r++) { const i = r * COLS + e.col; if (s.board[i] && TYPES[s.board[i].t].rate && !around(s, i, 'guard')) o.push(i); } return o; };
    e.act = 1.6;
    const quiet = b.perks.has('silence') ? 0.5 : 1, guard = n => b.perks.has('breaker') ? Math.ceil(n / 2) : n;
    if (e.k === 'medic') {
      const who = b.en.filter(q => q !== e && !q.dead && !q.boss && q.k !== 'medic' && q.k !== 'gold' && q.hp < q.max && Math.abs(q.col - e.col) <= 1 && Math.abs(q.p - e.p) < 0.4);
      for (const q of who) q.hp = Math.min(q.max, q.hp + q.max * 0.12);
      if (who.length) b.ev.push({ k: 'heal', e, who });
    } else if (e.k === 'jammer') {
      e.act = 3;
      const i = column().find(q => b.jam[q] <= 0);
      if (i !== undefined) { b.jam[i] = 1.8 * quiet; b.ev.push({ k: 'jam', e, cells: [i] }); }
    } else if (e.k === 'hopper') {
      e.act = 2; e.col = e.col === 0 ? 1 : e.col === COLS - 1 ? COLS - 2 : e.col + (b.rand() < 0.5 ? -1 : 1); b.ev.push({ k: 'leap', e });
    } else if (e.k === 'siege') {
      e.act = 0.2; if (e.p < 0.45) return;
      e.act = 3; s.hp -= e.leak; b.leaked = true; b.ev.push({ k: 'shell', e });
    } else if (e.k === 'phantom') {
      e.faded = !e.faded; e.act = e.faded ? 1.2 : 2.2; b.ev.push({ k: 'fade', e });
    } else if (e.k === 'warden') {
      e.act = 2.8; const who = b.en.filter(q => q !== e && !q.dead && !q.boss && q.k !== 'gold' && q.k !== 'warden' && !q.shield && Math.abs(q.col - e.col) <= 1 && Math.abs(q.p - e.p) < 0.4);
      for (const q of who) q.shield = guard(2); if (who.length) b.ev.push({ k: 'bless', e, who });
    } else if (e.boss === 'brood') {
      e.act = 4.2;
      for (const d of [-1, 0, 1]) if (e.col + d >= 0 && e.col + d < COLS) b.en.push(foe(b, { k: 'swarm', col: e.col + d }, e.p, 0, e.x));
      b.ev.push({ k: 'call', e });
    } else if (e.boss === 'hush') {
      e.act = 4.5;
      const cells = column(); for (const i of cells) b.jam[i] = 2.4 * quiet;
      b.ev.push({ k: 'jam', e, cells, all: true });
    } else if (e.boss === 'tide') {
      e.act = 5; for (const q of b.en) if (!q.dead && q !== e && q.k !== 'gold' && q.p > 0.02) q.p = Math.min(0.95, q.p + 0.06);
      b.ev.push({ k: 'surge', e });
    } else if (e.boss === 'eclipse') {
      e.act = 6; const live = []; for (let i = 0; i < rowsOf(s) * COLS; i++) if (s.board[i] && TYPES[s.board[i].t].rate && !around(s, i, 'guard')) live.push(i);
      const cells = live.sort((x, y) => damage(s, y) * rateOf(s, s.board[y], y) - damage(s, x) * rateOf(s, s.board[x], x)).slice(0, 2);
      for (const i of cells) b.jam[i] = 3 * quiet; if (cells.length) b.ev.push({ k: 'jam', e, cells, all: true });
    } else if (e.boss === 'wraith') {
      e.faded = !e.faded; e.act = e.faded ? 1.4 : 3; b.ev.push({ k: 'fade', e });
    } else if (e.boss === 'legion') {
      e.act = 6; const col = e.col === 0 ? 1 : e.col === COLS - 1 ? COLS - 2 : e.col + (b.rand() < 0.5 ? -1 : 1);
      const t = foe(b, { k: 'tank', col }, e.p, 0, e.x); t.hp = t.max = e.max * 0.06; b.en.push(t); b.ev.push({ k: 'call', e });
    } else if (e.boss === 'shifter') {
      e.act = 5; const k = b.kinds.length ? b.kinds[(b.kinds.indexOf(e.resist) + 1) % b.kinds.length] : null; e.resist = k; if (k) b.ev.push({ k: 'shift', e, t: k });
    } else if (e.boss === 'aegis') {
      e.act = 5; const who = b.en.filter(q => !q.dead && q !== e && q.k !== 'gold' && !q.boss && Math.abs(q.col - e.col) <= 2 && Math.abs(q.p - e.p) < 0.5);
      for (const q of who) q.shield = Math.max(q.shield, guard(2)); e.shield = Math.max(e.shield, guard(3)); b.ev.push({ k: 'bless', e, who: [...who, e] });
    } else if (e.boss === 'siegebreaker') {
      e.act = 0.2; if (e.p < 0.5) return;
      e.act = 4; e.shell = Math.max(2, Math.round(maxHp(s) * 0.12)); s.hp -= e.shell; b.leaked = true; b.ev.push({ k: 'shell', e, n: e.shell });
    } else e.act = 1e9;
  }
  const front = (b, ok) => b.en.reduce((m, e) => !e.dead && !e.faded && e.p > 0.02 && ok(e) && (!m || e.p + (e.k === 'gold') > m.p + (m.k === 'gold')) ? e : m, null);

  function step(s, b, dt) {
    if (b.over) return;
    b.t += dt;
    if (b.star && b.t >= b.star.at) {
      const g = foe(b, { k: 'gold', col: -9 }, b.star.p, 0, b.star.dir > 0 ? -0.7 : COLS - 0.3);
      g.dir = b.star.dir; b.en.push(g); b.star = null; b.ev.push({ k: 'star', e: g });
    }
    while (b.next < b.spawn.length && b.spawn[b.next].at <= b.t) b.en.push(foe(b, b.spawn[b.next++]));
    for (let i = 0; i < rowsOf(s) * COLS; i++) {
      const p = s.board[i];
      if (b.jam[i] > 0) { b.jam[i] -= dt; continue; }
      if (!p || !TYPES[p.t].rate) continue;
      b.cool[i] -= dt;
      if (b.cool[i] > 0) continue;
      if (p.t === 'pent' || p.t === 'launcher') {
        const shot = p.t === 'launcher', aim = shot && front(b, q => q.col === i % COLS); if (shot && !aim) { b.cool[i] = 0; continue; }
        const room = shot || form(p) !== 'b' ? (shot ? 5 : 3) : 6, own = b.mines.filter(q => q.i === i).length; if (own >= room) { b.cool[i] = 0; continue; }
        const sum = b.sums[i] || (b.sums[i] = { d: damage(s, i) * b.warm, r: rateOf(s, p, i), spark: around(s, i, 'spark') });
        // two are ready as the fight begins
        if (b.count[i]++ > 1 || shot) b.cool[i] += 1 / (sum.r * (has(s, 'rush') && b.t < 6 ? 1.5 : 1)); else b.cool[i] = 0;
        b.mines.push({ i, col: i % COLS, p: shot ? Math.min(0.92, aim.p + 0.05) : 0.46 + b.rand() * 0.42, d: sum.d, f: form(p), m: mods(p), o: { m: mods(p), spark: sum.spark, t: p.t }, age: 0 });
        b.ev.push({ k: 'lay', i });
        continue;
      }
      const f1 = form(p), m = mods(p), c = i % COLS, reach = n => q => Math.abs(q.col - c) <= n;
      const e = p.t === 'circ' ? front(b, reach(f1 === 'a' ? 2 : 1)) : p.t === 'dia' ? front(b, f1 === 'c' ? q => q.col >= 0 : reach(f1 === 'b' ? 1 : 0)) : front(b, reach(0)) || (f1 === 'c' || p.t === 'rocket' || p.t === 'blizzard' ? front(b, reach(1)) : null);
      if (!e) { b.cool[i] = 0; continue; }
      // the board cannot change during a fight, so each shape's numbers are worked out once
      const sum = b.sums[i] || (b.sums[i] = { d: damage(s, i) * b.warm, r: rateOf(s, p, i), spark: around(s, i, 'spark') });
      const n = ++b.count[i];
      if (m.rapid && n % m.rapid === 0) b.rapid[i] = 4;
      b.cool[i] += b.rapid[i] > 0 ? (b.rapid[i]--, 0.07) : 1 / (sum.r * (has(s, 'rush') && b.t < 6 ? 1.5 : 1));
      const triple = !!m.triple && n % m.triple === 0, d = sum.d * (triple ? 3 : 1) * (has(s, 'stand') && s.hp < maxHp(s) / 3 ? 1.5 : 1), o = { m, spark: sum.spark, t: p.t };
      if (p.t !== 'laser') b.ev.push({ k: 'fire', i, t: p.t, f: f1, e, triple });
      if (p.t === 'laser') {
        const h = b.heat[i]; b.heat[i] = h && h.e === e ? { e, n: h.n + 1 } : { e, n: 0 };
        const hot = Math.min(3, 1 + b.heat[i].n * 0.1); b.ev.push({ k: 'laser', i, e, hot }); hurt(s, b, e, d * hot, true, { ...o, pierce: true });
      } else if (p.t === 'dia') {
        const alive = b.en.filter(q => !q.dead && q.p > 0.02 && q.col >= 0 && (f1 !== 'c' || !q.faded)), zero = m.zero && n % m.zero === 0;
        let who = alive.filter(reach(f1 === 'b' ? 1 : 0));
        if (f1 === 'c') { who = [e]; const rest = alive.filter(q => q !== e); while (who.length < 3 && rest.length) who.push(rest.splice(Math.floor(b.rand() * rest.length), 1)[0]); b.ev.push({ k: 'zap', i, who: who.slice(), triple }); }
        if (zero) b.ev.push({ k: 'zero', col: c, who: who.slice() });
        for (const q of who) {
          if (!q.shield) { q.slow = Math.max(q.slowT > 0 ? q.slow : 0, slowOf(p) * (q.k === 'boss' ? 0.5 : 1)); q.slowT = 1.3; }
          if (m.brittle) q.brittle = 1.2;
          if (!q.shield && q.k !== 'boss') { if (zero) q.stop = 1.3; else if (m.freeze && b.rand() < m.freeze) { q.stop = 0.9; b.ev.push({ k: 'freeze', e: q }); } }
          hurt(s, b, q, f1 === 'b' && q.col !== c ? d * 0.5 : d, true, o);
        }
      } else {
        const shoot = (e, d, life) => b.shots.push({ t: p.t, f: f1, m, o, i, e, d, age: 0, life, nova: !!m.nova && n % m.nova === 0 });
        shoot(e, d, p.t === 'tri' ? 0.16 : p.t === 'rocket' ? 0.24 : 0.38);
        if (p.t !== 'tri') continue;
        const also = has(s, 'twin') && front(b, q => q.col === c && q !== e); if (also) shoot(also, d, 0.2);
        const behind = m.through && front(b, q => q.col === c && q !== e && q !== also); if (behind) shoot(behind, d * m.through, 0.22);
        if (f1 === 'c') for (const side of [c - 1, c + 1]) { const q = front(b, q => q.col === side && q !== e); if (q) shoot(q, d * 0.6, 0.2); }
      }
    }
    if (b.meteor && b.t > 6) {
      const load = Array(COLS).fill(0); for (const e of b.en) if (!e.dead && e.p > 0.05 && e.col >= 0) load[e.col] += e.hp;
      const col = load.indexOf(Math.max(...load));
      if (load[col] > 0) {
        b.meteor = false; const who = b.en.filter(q => !q.dead && q.col === col);
        b.ev.push({ k: 'meteor', col, p: who.reduce((a, q) => a + q.p, 0) / who.length }); for (const q of who) hurt(s, b, q, b.base * 2.5, true);
      }
    }
    for (const h of b.shots) {
      h.age += dt;
      if (h.age < h.life) continue;
      h.done = true;
      const others = k => { const rest = b.en.filter(q => !q.dead && q !== h.e && q.p > 0.02 && q.col >= 0), out = []; while (out.length < k && rest.length) out.push(rest.splice(Math.floor(b.rand() * rest.length), 1)[0]); return out; };
      if (h.t === 'rocket' || h.t === 'blizzard') {
        const at = h.e, ice = h.t === 'blizzard', deep = ice ? 0.2 : 0.13; b.ev.push({ k: 'blast', x: at.x, p: at.p, f: h.t });
        for (const q of b.en.slice()) if (!q.dead && Math.abs(q.col - at.col) <= 1 && Math.abs(q.p - at.p) < deep) {
          if (ice && !q.shield) { q.slow = Math.max(q.slowT > 0 ? q.slow : 0, q.k === 'boss' ? 0.35 : 0.7); q.slowT = 1.6; if (q.k !== 'boss' && b.rand() < 0.2) { q.stop = 0.9; b.ev.push({ k: 'freeze', e: q }); } }
          hurt(s, b, q, q === at ? h.d : h.d * 0.65, q !== at, h.o);
        }
        continue;
      }
      if (h.t === 'tri') {
        hurt(s, b, h.e, h.d * (1 + h.m.far * (1 - h.e.p)), false, { ...h.o, pierce: h.f === 'a' });
        if (h.m.bounce && b.rand() < h.m.bounce) for (const q of others(1)) { b.ev.push({ k: 'bounce', from: h.e, e: q }); hurt(s, b, q, h.d * 0.6, false, h.o); }
      }
      else {
        const at = h.e;
        b.ev.push({ k: h.nova && !h.echo ? 'nova' : 'blast', x: at.x, p: at.p, f: h.f });
        const big = has(s, 'wide'), nova = h.nova && !h.echo, span = nova ? COLS : h.f === 'a' ? 2 : 1, deep = nova ? 0.4 : (big ? 0.24 : 0.17) + (h.f === 'a' ? 0.05 : 0) + h.m.wide;
        if (h.m.cluster && !h.echo) { const who = others(2); if (who.length) b.ev.push({ k: 'cluster', from: at, who }); for (const q of who) hurt(s, b, q, h.d * h.m.cluster, true, h.o); }
        if (h.f === 'c') b.ev.push({ k: 'pull', x: at.x, p: at.p });
        if (h.m.after && !h.echo) b.shots.push({ ...h, echo: true, done: false, d: h.d * h.m.after, age: 0, life: 0.3 });
        for (const q of b.en.slice()) if (!q.dead && Math.abs(q.col - at.col) <= span && Math.abs(q.p - at.p) < deep) {
          const d = (q === at || big ? h.d : h.d * 0.65) * (nova ? 1.5 : 1);
          if (!q.shield && q.k !== 'gold') {
            if (h.f === 'c' && q.boss !== 'juggernaut') { q.p = Math.max(0.03, q.p - (q.k === 'boss' ? 0.012 : 0.055) * q.grip); q.grip *= 0.82; } // each pull is weaker, so nothing is held for ever
            if (h.m.drag) { q.slow = Math.max(q.slowT > 0 ? q.slow : 0, h.m.drag * (q.k === 'boss' ? 0.5 : 1)); q.slowT = Math.max(q.slowT, 1); }
          }
          if (h.f === 'b' && !q.shield) { q.burn = Math.max(q.burnT > 0 ? q.burn : 0, d * 0.35); q.burnT = 2; }
          hurt(s, b, q, d, q !== at, h.o);
        }
      }
    }
    b.shots = b.shots.filter(h => !h.done);
    for (const e of b.en) {
      if (e.dead) continue;
      e.flash = Math.max(0, e.flash - dt); e.slowT -= dt; e.brittle -= dt; e.stop -= dt;
      if (e.burnT > 0) { e.burnT -= dt; e.tick += dt; if (e.tick >= 0.25) { e.tick -= 0.25; if (!e.shield) hurt(s, b, e, e.burn * 0.25, true, { burn: true }); if (e.dead) continue; } }
      if (e.k === 'gold') {
        e.x += e.dir * dt * 1.4 * (e.slowT > 0 ? 1 - e.slow * 0.5 : 1);
        e.col = e.x > -0.4 && e.x < COLS - 0.6 ? Math.round(e.x) : -9;
        if (e.x < -0.8 || e.x > COLS - 0.2) { e.dead = true; b.ev.push({ k: 'escape', e }); }
        continue;
      }
      if (e.k === 'sprout' && b.t - e.hitAt > 0.9) e.hp = Math.min(e.max, e.hp + e.max * 0.12 * dt);
      if (e.stop <= 0 && !(e.k === 'siege' && e.p >= 0.45) && !(e.boss === 'siegebreaker' && e.p >= 0.5) && !(b.perks.has('stall') && b.t < 3))
        e.p += e.spd * dt * (e.slowT > 0 ? 1 - e.slow : 1) * (e.boss === 'furnace' ? 1 + 1.2 * (1 - e.hp / e.max) : 1) * (b.perks.has('tar') && e.p > 0.67 ? 0.7 : 1);
      if (e.p > 0.06 && (e.act -= dt) <= 0) act(s, b, e);
      if (e.k === 'boss' && (e.hop -= dt) <= 0) { e.hop = 3.5; e.col = e.col === 0 ? 1 : e.col === COLS - 1 ? COLS - 2 : e.col + (b.rand() < 0.5 ? -1 : 1); if (e.boss === 'juggernaut') e.spd *= 1.05; }
      e.x += (e.col - e.x) * Math.min(1, dt * 5);
      if (e.p >= 1 && has(s, 'ward') && !b.warded) { b.warded = true; e.p = 0.4; b.ev.push({ k: 'ward', e }); }
      if (e.p >= 1) { e.dead = true; b.leaked = true; s.hp -= e.k === 'boss' ? e.leak : Math.max(1, e.leak - (b.perks.has('thorns') ? 1 : 0)); b.ev.push({ k: 'leak', e });
        if (b.perks.has('shock')) { const who = b.en.filter(q => !q.dead && q !== e && !q.shield && q.k !== 'gold'); for (const q of who) { q.slow = Math.max(q.slowT > 0 ? q.slow : 0, 0.5); q.slowT = 2; } b.ev.push({ k: 'zero', who }); }
        if (has(s, 'spikes')) { b.ev.push({ k: 'spike', col: e.col }); for (const q of b.en.slice()) if (!q.dead && q.col === e.col) hurt(s, b, q, b.base * 3, true); } }
    }
    for (const q of b.mines) {
      q.age += dt; if (q.age < 0.35) continue;
      if (q.f === 'c') q.p = Math.max(0.08, q.p - 0.2 * dt);
      const step = b.en.find(e => !e.dead && e.col === q.col && e.p > q.p - 0.02 && e.p < q.p + 0.1); if (!step) continue;
      q.gone = true; b.ev.push({ k: 'boom', col: q.col, p: q.p, f: q.f, twice: !!q.m.after });
      const d = q.d * (1 + q.m.after) * (has(s, 'stand') && s.hp < maxHp(s) / 3 ? 1.5 : 1);
      for (const e of b.en.slice()) if (!e.dead && Math.abs(e.col - q.col) <= (q.f === 'a' ? 1 : 0) && Math.abs(e.p - q.p) < 0.13 + q.m.wide) {
        if (q.m.drag && !e.shield) { e.slow = Math.max(e.slowT > 0 ? e.slow : 0, q.m.drag * (e.k === 'boss' ? 0.5 : 1)); e.slowT = Math.max(e.slowT, 1); }
        hurt(s, b, e, e === step ? d : d * 0.7, true, q.o);
      }
      if (q.m.cluster) { const rest = b.en.filter(e => !e.dead && e !== step && e.p > 0.02 && e.col >= 0), who = []; while (who.length < 2 && rest.length) who.push(rest.splice(Math.floor(b.rand() * rest.length), 1)[0]); if (who.length) b.ev.push({ k: 'cluster', from: { x: q.col, p: q.p }, who }); for (const e of who) hurt(s, b, e, q.d * q.m.cluster, true, q.o); }
    }
    b.mines = b.mines.filter(q => !q.gone);
    if (b.perks.has('regen') && (b.mend += dt) >= 8) { b.mend -= 8; if (s.hp > 0 && s.hp < maxHp(s)) { s.hp++; b.ev.push({ k: 'patch' }); } }
    b.en = b.en.filter(e => !e.dead);
    if (s.hp <= 0) finish(s, b, false);
    else if (b.next >= b.spawn.length && !b.en.length) finish(s, b, true);
  }

  function finish(s, b, win) {
    const was = sectorOf(s.w), repair = s.board.reduce((a, p) => a + (p && p.t === 'sq' ? (form(p) === 'b' ? 4 : 0) + mods(p).mend : 0), 0);
    const mend = () => { s.hp = Math.min(maxHp(s), s.hp + (has(s, 'mender') ? 3 : 0) + repair); };
    if (s.ch) {
      b.over = { win, shards: 0, earned: 0, unlock: null, boss: s.w % WAVES === WAVES - 1, from: s.w };
      if (win) { s.ch.waves++; s.w++; mend(); } else s.ch.part = Math.min(99, Math.floor(100 * b.earned / b.total));
      return;
    }
    s.rolled = false; s.stats[win ? 'wins' : 'losses']++; s.lost = win ? 0 : (s.lost || 0) + 1;
    b.over = { win, shards: 0, earned: b.earned, unlock: null, boss: s.w % WAVES === WAVES - 1, from: s.w };
    if (win) {
      const on = s.board.filter(Boolean);
      if (has(s, 'interest')) { const add = Math.min(b.total, s.energy * 0.05); s.energy += add; b.over.earned += add; b.over.interest = add; }
      if (!b.leaked) s.stats.clean++;
      if (new Set(on.filter(p => TYPES[p.t].dmg).map(p => p.t)).size === 1) s.stats.pure++;
      if (s.w >= WAVES && on.length <= 5) s.stats.few++;
      if (s.w >= s.top) {
        b.over.shards = b.over.boss ? 5 + was + on.reduce((a, p) => a + mods(p).dividend, 0) + (has(s, 'loot') ? 3 : 0) : 1;
        s.shards += b.over.shards;
        s.top = s.w + 1;
        if (sectorOf(s.top) > was) b.over.unlock = Object.keys(TYPES).find(t => TYPES[t].sector === was + 1) || null;
      }
      s.w++;
      if (sectorOf(s.w) !== was || s.w <= 4) s.hp = maxHp(s);
      else mend();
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

  /* ---------- friend challenges: a board and wave packed into a short code ---------- */
  const score = ch => ch.waves * 100 + (ch.part || 0);
  const b36 = (n, w = 1) => n.toString(36).padStart(w, '0');
  const check = t => { let h = 7; for (const q of t) h = (h * 31 + q.charCodeAt(0)) % 46656; return b36(h, 3); };
  const T = Object.keys(TYPES), P = Object.keys(PERKS);
  // Every string of up to four choices gets a number: '' is 0, then 'a', 'b', 'c', 'aa' and so on. Older links had two choices.
  const packForm = (f, base = 3) => (base ** f.length - 1) / (base - 1) + [...f].reduce((n, q) => n * base + 'abc'.indexOf(q), 0);
  const readForm = (n, base) => { let len = 0; while ((base ** (len + 1) - 1) / (base - 1) <= n) len++; let v = n - (base ** len - 1) / (base - 1), f = ''; for (let i = 0; i < len; i++) { f = 'abc'[v % base] + f; v = Math.floor(v / base); } return f; };
  // points: the score to beat, as waves * 100 + percent of the wave that broke through
  function packChallenge(s, w, points) {
    const body = ['6', b36(w), b36(s.up.power), b36(s.up.crit), b36(s.up.core), b36(s.up.rows), b36(points), b36(s.perks.reduce((a, k) => a + (P.includes(k) ? 2 ** P.indexOf(k) : 0), 0)),
      s.board.map((p, i) => p ? b36(i) + b36(T.indexOf(p.t) * 121 + packForm(p.f || ''), 2) + b36(p.l, 2) : '').join('')].join('-');
    return body + '-' + check(body);
  }
  // Codes come from links, so nothing in them is trusted: anything odd gives null.
  function readChallenge(code) {
    if (typeof code !== 'string' || !/^[3456](-[0-9a-z]{1,6}){7}-([0-9a-z]{5}){1,30}-[0-9a-z]{3}$/.test(code)) return null;
    const cut = code.lastIndexOf('-'); if (check(code.slice(0, cut)) !== code.slice(cut + 1)) return null;
    const f = code.split('-'), n = f.slice(1, 8).map(q => parseInt(q, 36)); if (code[0] === '3') n[4]++; // links from before boards started with two rows
    const [w, power, crit, core, rows, points, bits] = n;
    if (w > 400 || power > UPGRADES.power.max || crit > UPGRADES.crit.max || core > UPGRADES.core.max || rows > UPGRADES.rows.max || points > 40000 || bits >= 2 ** P.length) return null;
    const s = newGame(), base = code[0] >= '5' ? 3 : 2, kinds = base === 3 ? 121 : 31; Object.assign(s.up, { power, crit, core, rows });
    for (const q of f[8].match(/.{5}/g)) {
      const i = parseInt(q[0], 36), k = parseInt(q.slice(1, 3), 36), l = parseInt(q.slice(3), 36), t = T[Math.floor(k / kinds)], picks = readForm(k % kinds, base);
      if (!t || i >= rowsOf(s) * COLS || s.board[i] || l < 1 || l > MAX_LEVEL || picks.length > Math.min(STAGES, Math.floor(l / 5))) return null; // shapes evolved every 5 levels in version 1.9 and 2.0, and keep what they chose
      const at = code[0] < '6' ? Math.min(MAX_LEVEL - 1, Math.round(l * 1.8)) : l; // links from before 2.6 get the same catch-up as saves
      s.board[i] = picks ? { t, l: at, f: picks } : { t, l: at };
    }
    if (s.board.some(p => fused(p) && p.f) || !s.board.some(p => p && TYPES[p.t].dmg)) return null;
    return Object.assign(s, { w, top: w, hp: maxHp(s), energy: 0, offers: [], perks: P.filter((_, i) => Math.floor(bits / 2 ** i) % 2), ch: { from: w, target: points, waves: 0, part: 0 } });
  }

  // The daily puzzle: the same board for everyone on a given day, built from the day's number. Played like a friend challenge.
  const DAY0 = Date.UTC(2026, 11, 15), DAILY_LV = 4;
  const dayNumber = (now = new Date()) => Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - DAY0) / 864e5) + 1;
  function dailyOf(day) {
    const rand = mulberry(day * 7919 + 13), pick = a => a[Math.floor(rand() * a.length)], s = newGame();
    const w = 8 * (1 + Math.floor(rand() * 7)) + Math.floor(rand() * 7); // sectors 2 to 8, never a boss wave first
    s.w = s.top = w; Object.assign(s.up, { power: Math.floor(w / 6), crit: Math.min(UPGRADES.crit.max, Math.floor(w / 16)), core: Math.min(UPGRADES.core.max, Math.floor(w / 12)), rows: 1 });
    for (let i = Math.min(4, Math.floor(w / 8)); i > 0; i--) { const q = DAILY_PERKS.filter(k => !has(s, k) && (PERKS[k].sector || 1) <= sectorOf(s.top)); if (q.length) s.perks.push(pick(q)); }
    const kinds = unlocked(s), fighters = kinds.filter(k => TYPES[k].dmg), top = Math.round(0.47 * w) + 1 + DAILY_LV, cells = [...Array(rowsOf(s) * COLS).keys()];
    for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    const n = 7 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) {
      const t = i < 3 ? pick(fighters) : pick(kinds), l = Math.max(1, top - Math.floor(rand() * 5)), f = Array.from({ length: stagesAt(l) }, () => pick(['a', 'b', 'c'])).join('');
      s.board[cells[i]] = f ? { t, l, f } : { t, l };
    }
    return packChallenge(s, w, 0);
  }
  // Records a finished daily run in your own save. The first run each day keeps the streak going and pays shards.
  function recordDaily(s, day, got) {
    if (s.daily && s.daily.day > day) return null; // a run started before midnight, finished after a newer day was played
    const d = s.daily = { day: 0, best: -1, streak: 0, most: 0, played: 0, ...s.daily }, first = d.day !== day;
    if (first) { d.streak = d.day === day - 1 ? d.streak + 1 : 1; d.day = day; d.best = -1; d.played++; d.most = Math.max(d.most, d.streak); }
    const better = got > d.best; d.best = Math.max(d.best, got);
    const pay = first ? 2 + Math.min(3, d.streak - 1) : 0; s.shards += pay;
    return { first, better, pay, streak: d.streak, best: d.best };
  }
  const dailyDone = (s, day) => !!s.daily && s.daily.day === day;

  const awayHours = s => 4 + s.up.night * 2;
  function collectAway(s, now = Date.now()) {
    const min = Math.min(awayHours(s) * 60, (now - s.seen) / 60000);
    s.seen = now;
    if (!(min >= 5) || !s.top) return null;
    const energy = Math.floor(waveReward(s.w) * earnMult(s) * 0.02 * min);
    s.energy += energy;
    return { energy, min: Math.floor(min) };
  }

  return { VERSION, dayNumber, dailyOf, recordDaily, dailyDone, MODES, modeOf, MEDALS, medal, readyMedals, claimMedal, EVOLVE, STAGES, FORMS, form, stage, stagesAt, powersOf, mods, upgradeSave, canEvolve, evolve, FUSE, fused, fusionOf, fuse, growth, supports, score, packChallenge, readChallenge, COLS, MAX_ROWS, WAVES, TYPES, ENEMIES, BOSSES, SHIELD, bossOf, introduces, UPGRADES, PERKS, LANES, ROAD_LEN, roadChoices, perkPrice, canBuy, perkReady, priceOf, has, perksOwed, perkChoices, takePerk, refundOf, rateOf, mulberry, sectorOf, cost, rowsOf, maxHp, ampOf, earnOf, slowOf, newGame, unlocked, offerLevel, rerollCost,
    fillOffers, reroll, same, drop, sell, sellValue, neighbours, boost, damage, earnMult, buyUpgrade, wave, startBattle, step, collectAway, awayHours };
})();
if (typeof module !== 'undefined') module.exports = Core;
