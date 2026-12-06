// Which sound goes with which game event, and how often a sound may play. No Web Audio in here,
// so the tests can check that every event in the spec has a sound, or a reason to be quiet.

export const EVENT_TYPES = [
  'spawn', 'attack', 'hit', 'dodge', 'death', 'build', 'built', 'razed', 'bounty', 'captured',
  'recruit', 'march', 'order', 'action', 'boom', 'zap', 'heal', 'alert', 'round_end', 'round_start',
  'pick', 'exiled', 'eliminated', 'over', 'denied',
];

export const PROJECTILES = ['arrow', 'bolt', 'rock', 'cannonball', 'note', 'acorn', 'log', 'stink', 'fire', 'ice', 'spark', 'pod', 'goblin'];
export const BOOM_KINDS = ['keg', 'meteor', 'quake', 'burst', 'cannon', 'rock'];
export const ACTION_IDS = ['storm', 'quake', 'call', 'frenzy', 'tangle', 'meteor'];
export const FACTION_IDS = ['elves', 'dwarves', 'men', 'orcs', 'woodland', 'elementals'];
export const BUILDING_KINDS = ['keep', 'barracks', 'tower', 'mine', 'special'];

// The sound of letting go of each kind of projectile.
export const LAUNCH_SOUND = {
  arrow: 'twang', bolt: 'crossbow', rock: 'toss', cannonball: 'cannon', note: 'bardnote', acorn: 'toss',
  log: 'launch', stink: 'stink', fire: 'fwoosh', ice: 'ice', spark: 'zap', pod: 'launch', goblin: 'wheee',
};

// The sound of each kind landing. null means it lands quietly, and why.
export const LANDING_SOUND = {
  melee: 'thwack', arrow: 'thunk', bolt: 'thunk', rock: 'clonk', log: 'clonk', acorn: 'bonk', pod: 'pop',
  fire: 'sizzle', ice: 'tink', goblin: 'boing',
  cannonball: null,   // the boom event covers it
  spark: null,        // the zap events cover it
  stink: null,        // the cloud is the point, not the landing
  note: null,         // the note was the attack. Bards are mostly harmless
  // Not projectiles, but they land as hits all the same: every half second, once for each foe.
  tangle: 'creak',    // Tangle's roots, squeezing. A small creak, like a gate that wants oil
  bees: 'bees',       // a Beehive's bees. A buzz, now and then, not all the time
};

// Hits that come round and round on a timer, once for every foe in reach. They are kept soft,
// and their sounds have long gaps (SFX_RULES), so a crowd in the roots is not a crowd of creaks.
const GENTLE_HITS = new Set(['tangle', 'bees']);

// The sound of each kind hitting a building: wood and stone answer back differently.
export const BUILDING_HIT = {
  melee: 'thud', arrow: 'thunk', bolt: 'thunk', acorn: 'thunk', note: 'thunk', rock: 'clonk', log: 'clonk',
  pod: 'clonk', goblin: 'boing', cannonball: null, fire: 'sizzle', ice: 'tink', spark: null, stink: null,
  tangle: 'creak', bees: 'bees',   // they only grab and sting units today, but just in case
};

export const BOOM_SOUND = { keg: 'keg', meteor: 'boom_big', quake: 'rumble', burst: 'burst', cannon: 'boom', rock: 'clonk' };
export const ACTION_SOUND = { storm: 'act_storm', quake: 'act_quake', call: 'act_call', frenzy: 'act_frenzy', tangle: 'act_tangle', meteor: 'act_meteor' };

// Big folk go home with a bigger poof.
const BIG_UNITS = new Set(['ogre', 'ent', 'clanker', 'bear', 'magmabrute', 'goblinstack', 'ram', 'catapult', 'knight', 'cavalry', 'shieldbeard']);

// How often each sound may play. gap: seconds before the same sound can start again. max: how
// many of it at once. level 0 is battle chatter, the first to go when the mix is full. Level 1
// is news. Level 2 is the interface and the alarms, which always get through.
export const SFX_RULES = {
  default: { gap: 0.03, max: 3, level: 1 },
  swing: { gap: 0.06, max: 3, level: 0 },
  thwack: { gap: 0.05, max: 3, level: 0 },
  bonk: { gap: 0.07, max: 2, level: 0 },
  thud: { gap: 0.08, max: 2, level: 0 },
  thunk: { gap: 0.05, max: 3, level: 0 },
  clonk: { gap: 0.09, max: 2, level: 0 },
  twang: { gap: 0.05, max: 3, level: 0 },
  crossbow: { gap: 0.07, max: 2, level: 0 },
  toss: { gap: 0.07, max: 2, level: 0 },
  bardnote: { gap: 0.12, max: 2, level: 0 },
  pop: { gap: 0.08, max: 2, level: 0 },
  fwoosh: { gap: 0.1, max: 2, level: 0 },
  ice: { gap: 0.1, max: 2, level: 0 },
  tink: { gap: 0.08, max: 2, level: 0 },
  zap: { gap: 0.06, max: 3, level: 0 },
  sizzle: { gap: 0.12, max: 2, level: 0 },
  stink: { gap: 0.25, max: 1, level: 0 },
  wheee: { gap: 0.25, max: 2, level: 0 },
  boing: { gap: 0.15, max: 2, level: 0 },
  launch: { gap: 0.15, max: 2, level: 0 },
  dodge: { gap: 0.12, max: 1, level: 0 },
  creak: { gap: 0.9, max: 1, level: 0 },     // roots squeeze every 0.5 s: creak on every other one, at most
  bees: { gap: 1.1, max: 1, level: 0 },      // bees sting every 0.5 s: one buzz every second or so, however many bees
  heal: { gap: 0.35, max: 1, level: 0 },
  poof: { gap: 0.07, max: 3, level: 0 },
  poof_big: { gap: 0.12, max: 2, level: 1 },
  poof_home: { gap: 0.1, max: 2, level: 0 },   // a whole army retiring at once is a few puffs, not fifty
  hammer: { gap: 0.3, max: 2, level: 1 },
  coin: { gap: 0.08, max: 2, level: 1 },
  cannon: { gap: 0.15, max: 2, level: 1 },
  burst: { gap: 0.08, max: 2, level: 1 },
  boom: { gap: 0.12, max: 2, level: 1 },
  keg: { gap: 0.12, max: 2, level: 1 },
  boom_big: { gap: 0.2, max: 2, level: 2 },
  rumble: { gap: 0.3, max: 1, level: 2 },
  crumble: { gap: 0.2, max: 2, level: 1 },
  keep_fall: { gap: 0.5, max: 1, level: 2 },
  ui_move: { gap: 0.03, max: 2, level: 2 },
  ui_pick: { gap: 0.03, max: 2, level: 2 },
  ui_back: { gap: 0.03, max: 2, level: 2 },
  denied: { gap: 0.15, max: 1, level: 2 },
  // Alarms nag if they ring every second. One every few seconds is plenty to say "look".
  alert: { gap: 4, max: 1, level: 2 },
  alert_keep: { gap: 4, max: 1, level: 2 },
  recruit: { gap: 0.05, max: 2, level: 2 },
  order: { gap: 0.1, max: 1, level: 2 },
  ready: { gap: 1, max: 1, level: 2 },
  count: { gap: 0.5, max: 1, level: 2 },
  upgrade: { gap: 0.2, max: 2, level: 2 },
  round_end: { gap: 1, max: 1, level: 2 },
  round_start: { gap: 1, max: 1, level: 2 },
  capture: { gap: 0.3, max: 2, level: 2 },
  exiled: { gap: 0.5, max: 1, level: 2 },
  eliminated: { gap: 0.5, max: 1, level: 2 },
  win: { gap: 1, max: 1, level: 2 },
  lose: { gap: 1, max: 1, level: 2 },
};
for (const id of Object.values(ACTION_SOUND)) SFX_RULES[id] = { gap: 0.2, max: 2, level: 2 };
for (const f of [...FACTION_IDS, null]) SFX_RULES[f ? `horn_${f}` : 'horn'] = { gap: 0.25, max: 2, level: 2 };

export const ruleFor = (name) => SFX_RULES[name] || SFX_RULES.default;

// What a game knows that an event does not say: a player's faction, whether a human plays them,
// and a unit's type. Built from a game when there is one, and from nothing when there is not.
export function lookups(game) {
  const players = (game && game.players) || [];
  const unitById = game && typeof game.unitById === 'function' ? (id) => game.unitById(id) : () => null;
  return {
    faction: (id) => (players[id] ? players[id].faction : null),
    // With no game to ask, assume a person is playing, so nothing they do goes unheard.
    human: (id) => (players[id] ? players[id].kind === 'human' : !game),
    unitType: (id) => { const u = id == null ? null : unitById(id); return u ? u.type : null; },
  };
}

// Why some events make no sound.
export const SILENT = {
  spawn: 'A march of twelve is twelve spawns. The horn speaks for all of them.',
  over: 'The win and lose songs take it from here.',
};

// The sound (or sounds) for one event. Each is { name, volume, where } where `where` is
// 'world' (heard only near a human's window), 'near' (hushed, not skipped, when nobody can see
// it), or 'ui' (always heard). An empty list means silence, on purpose.
// A person's own news also says `who`: the player it is for, so it can come from their side of
// the room (audio.onEvents' panFor).
export function soundsFor(ev, look = lookups(null)) {
  const one = (name, volume = 1, where = 'world') => [{ name, volume, where }];
  const mine = (name, volume, who) => [{ name, volume, where: 'ui', who }];
  switch (ev.type) {
    case 'spawn': return [];
    case 'attack': {
      const kind = ev.kind || 'melee';
      if (kind === 'melee') return one('swing', 0.6);
      const type = ev.unit != null ? look.unitType(ev.unit) : null;
      if (type === 'catapult' && kind !== 'goblin') return one('launch', 0.9);
      return one(LAUNCH_SOUND[kind] || 'toss', ev.building != null ? 0.8 : 0.7);
    }
    case 'hit': {
      if (ev.building) {
        const name = BUILDING_HIT[ev.kind || 'melee'];
        return name === undefined ? one('thud', 0.7) : name ? one(name, GENTLE_HITS.has(ev.kind) ? 0.55 : 0.7) : [];
      }
      const kind = ev.kind || 'melee';
      if (kind === 'melee') return one((ev.target || 0) % 3 === 0 ? 'bonk' : 'thwack', 0.65);
      const name = LANDING_SOUND[kind];
      return name ? one(name, GENTLE_HITS.has(kind) ? 0.55 : 0.6) : [];
    }
    case 'dodge': return one('dodge', 0.5);
    case 'death': {
      // Going home unbeaten (a summons whose time is up, a Keg Runner after his boom, the troops of
      // a player who is out) is a smaller, happier puff. He was not beaten. He is just off.
      if (ev.retired) return one('poof_home', 0.55);
      return one(BIG_UNITS.has(ev.unitType) ? 'poof_big' : 'poof', 0.8);
    }
    case 'build': return look.human(ev.owner) ? mine('hammer', 0.8, ev.owner) : one('hammer', 0.8);
    case 'built': return look.human(ev.owner) ? mine('built', 0.8, ev.owner) : one('built', 0.8);
    case 'razed': {
      const mine = look.human(ev.owner) || look.human(ev.by);
      return one(ev.kind === 'keep' ? 'keep_fall' : 'crumble', 1, ev.kind === 'keep' || mine ? 'ui' : 'near');
    }
    case 'bounty': return look.human(ev.player) ? mine('coin', 0.8, ev.player) : [];
    case 'captured': return one('capture', 0.9, look.human(ev.player) || look.human(ev.from) ? 'ui' : 'near');
    case 'recruit': {
      if (!look.human(ev.player)) return [];
      // A barracks feeding a party says hup every few seconds. Keep that one soft, and local.
      // Your own recruit is the only sound a new unit makes, so it speaks up.
      return ev.building != null ? one('recruit', 0.35, 'world') : mine('recruit', 1, ev.player);
    }
    case 'march': {
      const faction = ev.faction || look.faction(ev.player);
      const name = FACTION_IDS.includes(faction) ? `horn_${faction}` : 'horn';
      return one(name, 0.85, look.human(ev.player) ? 'ui' : 'near');
    }
    case 'order': return look.human(ev.player) ? mine('order', 0.6, ev.player) : [];
    case 'action': return one(ACTION_SOUND[ev.id] || 'act_storm', 1, look.human(ev.player) ? 'ui' : 'near');
    case 'boom': {
      const name = BOOM_SOUND[ev.kind] || 'boom';
      return one(name, ev.kind === 'rock' ? 0.7 : 1, (ev.r || 0) >= 100 ? 'near' : 'world');
    }
    case 'zap': return one('zap', 0.6);
    case 'heal': return one('heal', 0.45);
    case 'alert': {
      // A keep in trouble is an emergency, and sounds like one. A building gets one soft ding.
      // A zone is quiet: the little map and the marker in the window already say it, and zones
      // are fought over all game long.
      if (!look.human(ev.player)) return [];
      if (ev.kind === 'keep') return mine('alert_keep', 1, ev.player);
      if (ev.kind === 'zone') return [];
      return mine('alert', 0.8, ev.player);
    }
    case 'round_end': return one('round_end', 1, 'ui');
    case 'round_start': return one('round_start', 1, 'ui');
    case 'pick': return look.human(ev.player) ? mine('upgrade', 0.9, ev.player) : [];
    case 'exiled': return one('exiled', 0.9, 'ui');
    case 'eliminated': return one('eliminated', 0.9, 'ui');
    case 'over': return [];
    case 'denied': return mine('denied', 0.8, ev.player);
    default: return [];
  }
}

// Decides whether a sound may start now. It keeps a list of what is playing and when each one
// stops. Time is passed in, so it is the same in a test as in a browser.
export class Throttle {
  constructor({ voices = 18, rules = SFX_RULES } = {}) {
    this.voices = voices;
    this.rules = rules;
    this.playing = [];          // [{ name, end }]
    this.last = new Map();      // name -> when it last started
    this.played = 0;
    this.skipped = 0;
  }

  allow(name, now) {
    this.playing = this.playing.filter((p) => p.end > now);
    const rule = this.rules[name] || this.rules.default;
    const last = this.last.get(name);
    let ok = true;
    if (last !== undefined && now - last < rule.gap) ok = false;
    else if (this.playing.filter((p) => p.name === name).length >= rule.max) ok = false;
    else if (rule.level === 0 && this.playing.length >= this.voices) ok = false;
    else if (rule.level === 1 && this.playing.length >= this.voices + 4) ok = false;
    else if (this.playing.length >= this.voices + 10) ok = false;
    if (ok) this.played++; else this.skipped++;
    return ok;
  }

  started(name, now, seconds) {
    this.last.set(name, now);
    this.playing.push({ name, end: now + Math.max(0.02, seconds) });
  }

  get count() { return this.playing.length; }
}
