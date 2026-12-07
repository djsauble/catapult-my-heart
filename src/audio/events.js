// Which sound goes with which game event, and how often a sound may play. No Web Audio in here,
// so the tests can check that every event in the spec has a sound, or a reason to be quiet.

export const EVENT_TYPES = [
  'spawn', 'attack', 'hit', 'dodge', 'death', 'build', 'built', 'razed', 'bounty', 'captured',
  'recruit', 'march', 'order', 'action', 'boom', 'zap', 'heal', 'alert', 'round_end', 'round_start',
  'pick', 'exiled', 'eliminated', 'over', 'denied', 'breach', 'super', 'dungeon', 'hazard',
];

export const PROJECTILES = ['arrow', 'bolt', 'rock', 'cannonball', 'note', 'acorn', 'log', 'stink', 'fire', 'ice', 'spark', 'pod', 'goblin', 'hex',
  'mud', 'turnip', 'net', 'stick', 'puff', 'glitter'];
export const BOOM_KINDS = ['keg', 'meteor', 'quake', 'burst', 'cannon', 'rock', 'hex', 'puff', 'fireball', 'snowball'];
export const ACTION_IDS = ['storm', 'quake', 'call', 'frenzy', 'tangle', 'meteor', 'swarm', 'howl', 'rainbow'];
export const SUPER_IDS = ['moonrise', 'gerald', 'lunch', 'family', 'overgrowth', 'shock', 'chew', 'moon', 'mom'];
export const FACTION_IDS = ['elves', 'dwarves', 'men', 'orcs', 'woodland', 'elementals', 'nutria', 'werewolves', 'mythical'];
export const BUILDING_KINDS = ['keep', 'barracks', 'tower', 'mine', 'wall', 'special', 'special2'];

// The sound of letting go of each kind of projectile.
export const LAUNCH_SOUND = {
  arrow: 'twang', bolt: 'crossbow', rock: 'toss', cannonball: 'cannon', note: 'bardnote', acorn: 'toss',
  log: 'launch', stink: 'stink', fire: 'fwoosh', ice: 'ice', spark: 'zap', pod: 'launch', goblin: 'wheee',
  hex: 'fwip',
  mud: 'sling', turnip: 'launch', net: 'swish', stick: 'whirl', glitter: 'flick',
  puff: 'huff',   // the Big Bad's. A Howlitzer is a catapult, so it launches like one
};

// The sound of each kind landing. null means it lands quietly, and why.
export const LANDING_SOUND = {
  melee: 'thwack', arrow: 'thunk', bolt: 'thunk', rock: 'clonk', log: 'clonk', acorn: 'bonk', pod: 'pop',
  fire: 'sizzle', ice: 'tink', goblin: 'boing',
  hex: 'sparkle',     // its little boom sparkles too, at the same moment, so it is one sparkle (SFX_RULES)
  cannonball: null,   // the boom event covers it
  spark: null,        // the zap events cover it
  stink: null,        // the cloud is the point, not the landing
  note: null,         // the note was the attack. Bards are mostly harmless
  mud: 'splat', turnip: 'thock', net: 'netted', stick: 'clack', glitter: 'glint',
  puff: null,         // every puff splashes, and its boom covers the landing
  // Not projectiles, but they land as hits all the same: every half second, once for each foe.
  tangle: 'creak',    // Tangle's roots, squeezing. A small creak, like a gate that wants oil
  bees: 'bees',       // a Beehive's bees. A buzz, now and then, not all the time
  // Call Mom: every enemy she flies over is scorched, once. A soft whoosh of flame, and its long
  // gap (SFX_RULES) makes a crowd she goes over one whoosh, so the whooshes follow her across.
  dragon: 'scorch',
  // A blast's hits land with their boom, which says it all: a stamp, a meteor, a keg, a burst.
  // A burn ticks every half second, and the fire that lit it already said so.
  quake: null, meteor: null, keg: null, burst: null, burn: null,
  // The land's own hits (src/sim/effects.js). A goose's peck honks now and then, and a pig that
  // runs somebody over oinks. A fireball or a snowball lands with a boom, and the boom covers it.
  peck: 'honk', trample: 'oink', fireball: null, snowball: null,
};

// Hits that come round and round on a timer, once for every foe in reach. They are kept soft,
// and their sounds have long gaps (SFX_RULES), so a crowd in the roots is not a crowd of creaks.
const GENTLE_HITS = new Set(['tangle', 'bees', 'peck']);

// The sound of each kind hitting a building: wood and stone answer back differently.
export const BUILDING_HIT = {
  melee: 'thud', arrow: 'thunk', bolt: 'thunk', acorn: 'thunk', note: 'thunk', rock: 'clonk', log: 'clonk',
  pod: 'clonk', goblin: 'boing', cannonball: null, fire: 'sizzle', ice: 'tink', spark: null, stink: null,
  hex: 'sparkle',
  mud: 'splat', turnip: 'thock', net: 'netted', stick: 'clack', glitter: 'glint', puff: null,
  tangle: 'creak', bees: 'bees',   // they only grab and sting units today, but just in case
  dragon: 'scorch', quake: null, meteor: null, keg: null, burst: null, burn: null,
  // Geese peck only units, and pigs leave buildings alone, but just in case. A fireball's boom says
  // it all, and a snowball only dusts a roof.
  peck: 'honk', trample: null, fireball: null, snowball: null,
};

export const BOOM_SOUND = {
  keg: 'keg', meteor: 'boom_big', quake: 'rumble', burst: 'burst', cannon: 'boom', rock: 'clonk', hex: 'sparkle',
  puff: 'puff', fireball: 'fireball', snowball: 'whoomp',
};
// Small blasts are played softer than the big ones. The rest are played at full.
const BOOM_VOLUME = { rock: 0.7, hex: 0.6, puff: 0.75, snowball: 0.8 };
export const ACTION_SOUND = Object.fromEntries(ACTION_IDS.map((id) => [id, `act_${id}`]));
export const SUPER_SOUND = Object.fromEntries(SUPER_IDS.map((id) => [id, `super_${id}`]));

// Supers that reach every unit on the map, wherever they are. Where the cursor was does not
// matter, so everyone hears them in full. The others happen at a place, or at a keep, and are
// hushed when nobody can see it, like an action. Mom reaches no unit she does not fly over, but
// she flies most of the way across the map, and a dragon that size is heard in every corner of it.
const SUPER_EVERYWHERE = new Set(['moonrise', 'lunch', 'shock', 'chew', 'moon', 'mom']);

// Big folk go home with a bigger poof: everyone who takes two places in a party or more, and a few
// who are big all the same. The Minotaur and the Cyclops are a ram and a catapult, so they are in
// already.
export const BIG_UNITS = new Set(['ogre', 'ent', 'clanker', 'bear', 'magmabrute', 'goblinstack', 'ram', 'catapult', 'knight', 'cavalry', 'shieldbeard', 'gerald',
  'capybara', 'mama', 'bigbad', 'alpha', 'dragon', 'griffin']);
// And a common unit that is big in one faction only, as faction/unit. Bigfoot is a Veteran, but
// the name says it.
export const BIG_SKINS = new Set(['mythical/veteran']);
const isBig = (ev) => BIG_UNITS.has(ev.unitType) || BIG_SKINS.has(`${ev.faction}/${ev.unitType}`);

// ---- The world: dungeons and terrain effects

// A trip into a dungeon (src/sim/dungeons.js) is one creak of the door, and then, a moment later,
// a scuffle behind it. Every unit that goes in says 'enter', so both have long gaps (SFX_RULES):
// one of each a trip. Every phase the rules send has a sound (soundsFor).
export const DUNGEON_PHASES = ['enter', 'snack', 'rise', 'loot', 'fail', 'open'];
export const SCUFFLE_DELAY = 0.8;   // seconds after the door, so the scuffle starts as it shuts
// The loot, by the kinds in RULES.dungeon.loot.
export const LOOT_SOUND = { gold: 'loot_gold', armor: 'loot_armor', upgrade: 'loot_upgrade' };

// The weather and the wildlife (src/sim/effects.js), by kind and phase: [name, volume, where].
// Every phase the rules send is here, and an empty list is quiet on purpose. A hazard comes round
// every half minute or so and is news when it does, so its sounds are heard over a fight but have
// long gaps (SFX_RULES).
export const HAZARD_SOUND = {
  // Mount Kaboom grumbles for everyone, and each fireball whistles down where it will land. It
  // lands as a boom of kind 'fireball', so the strike itself says nothing more.
  fireballs: { warn: [['grumble', 0.8, 'ui'], ['whistle', 0.7, 'near']], strike: [] },
  // A gaggle lands, honking. While they stay, their pecks are hits of kind 'peck', and those honk
  // now and then. One last honk as they go, to have the last word.
  geese: { start: [['honks', 0.85, 'near']], end: [['honk', 0.5, 'world']] },
  // There is no sound that loops, and no sound longer than three seconds, so a storm is a gust
  // rising as it starts and a gust falling as it ends.
  sandstorm: { start: [['gust_up', 0.8, 'near']], end: [['gust_down', 0.7, 'near']] },
  // The snowman throws, for everyone to hear. The snowball lands as a boom of kind 'snowball'.
  snowballs: { warn: [['snowman', 0.8, 'ui']], strike: [] },
  // The fog has no place: it is everywhere at once.
  fog: { start: [['foghorn', 0.8, 'ui']], end: [['foghorn_lift', 0.6, 'ui']] },
  // Pigs at one end of a road, squealing, then off they go. They oink as they run people over
  // (hits of kind 'trample'), and the one at the back oinks once more as they run off the end.
  stampede: { warn: [['stampede', 0.9, 'near']], start: [['trotters', 0.75, 'near']], end: [['oink', 0.6, 'world']] },
};
export const HAZARD_KINDS = Object.keys(HAZARD_SOUND);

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
  fwip: { gap: 0.1, max: 2, level: 0 },
  sparkle: { gap: 0.12, max: 2, level: 0 },   // a hex's boom and its hits land together: one sparkle
  ribbit: { gap: 0.6, max: 1, level: 1 },     // the joke of the Mage, so it is not the first to go
  dodge: { gap: 0.12, max: 1, level: 0 },
  creak: { gap: 0.9, max: 1, level: 0 },     // roots squeeze every 0.5 s: creak on every other one, at most
  bees: { gap: 1.1, max: 1, level: 0 },      // bees sting every 0.5 s: one buzz every second or so, however many bees
  // The three new factions' shots, as chatter, like the others'.
  sling: { gap: 0.06, max: 3, level: 0 },
  splat: { gap: 0.07, max: 2, level: 0 },
  thock: { gap: 0.09, max: 2, level: 0 },
  swish: { gap: 0.1, max: 2, level: 0 },
  netted: { gap: 0.12, max: 2, level: 0 },
  whirl: { gap: 0.06, max: 3, level: 0 },
  clack: { gap: 0.06, max: 3, level: 0 },
  huff: { gap: 0.2, max: 2, level: 0 },
  flick: { gap: 0.05, max: 3, level: 0 },
  glint: { gap: 0.08, max: 2, level: 0 },
  // Mom scorches a whole crowd in one step, and the next crowd a moment later: one soft whoosh for
  // each, never two at once. It is a super's, so it gets through a busy fight, but it is not loud.
  scorch: { gap: 0.25, max: 1, level: 1 },
  // A Phoenix comes back. Rare, and the point of the bird. In a dungeon too, behind the door.
  reborn: { gap: 0.4, max: 2, level: 1 },
  reborn_inside: { gap: 0.4, max: 1, level: 1 },
  // Geese peck every tick, and pigs run over a crowd in a second: the odd honk, and an oink or two.
  honk: { gap: 1.4, max: 1, level: 0 },
  oink: { gap: 0.8, max: 1, level: 0 },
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
  puff: { gap: 0.12, max: 2, level: 1 },
  // ---- The world. A trip into a dungeon is a unit at a time, so its door and its scuffle wait a
  // long while before they go again: one of each a trip. Its news always gets through.
  door_in: { gap: 5, max: 1, level: 1 },
  scuffle: { gap: 8, max: 1, level: 1 },
  loot_gold: { gap: 0.5, max: 1, level: 2 },
  loot_armor: { gap: 0.5, max: 1, level: 2 },
  loot_upgrade: { gap: 0.5, max: 1, level: 2 },
  dungeon_fail: { gap: 1, max: 1, level: 2 },
  door_open: { gap: 1, max: 1, level: 1 },
  // Hazards are news, a few times a minute at most. The fireballs and the snowballs are thrown
  // together and land together, each at its own place, so their whistles and booms may overlap:
  // no gap, and a cap. Everything else is once, however many events say it.
  grumble: { gap: 5, max: 1, level: 2 },
  whistle: { gap: 0, max: 3, level: 1 },
  fireball: { gap: 0, max: 2, level: 1 },
  honks: { gap: 3, max: 1, level: 1 },
  gust_up: { gap: 2, max: 1, level: 1 },
  gust_down: { gap: 2, max: 1, level: 1 },
  snowman: { gap: 3, max: 1, level: 1 },
  whoomp: { gap: 0, max: 2, level: 1 },
  foghorn: { gap: 3, max: 1, level: 2 },
  foghorn_lift: { gap: 3, max: 1, level: 2 },
  stampede: { gap: 3, max: 1, level: 2 },
  trotters: { gap: 3, max: 1, level: 1 },
  crumble: { gap: 0.2, max: 2, level: 1 },
  keep_fall: { gap: 0.5, max: 1, level: 2 },
  wall_fall: { gap: 1, max: 1, level: 2 },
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
  super_ready: { gap: 1, max: 1, level: 2 },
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
// A super is rare and big. Two of the same at once would only be louder, not clearer.
for (const id of Object.values(SUPER_SOUND)) SFX_RULES[id] = { gap: 1, max: 1, level: 2 };
for (const f of [...FACTION_IDS, null]) SFX_RULES[f ? `horn_${f}` : 'horn'] = { gap: 0.25, max: 2, level: 2 };

export const ruleFor = (name) => SFX_RULES[name] || SFX_RULES.default;

// What a game knows that an event does not say: a player's faction, whether a human plays them,
// a unit's type, whether a unit is a frog just now, and whether it is a Phoenix that came back.
// Built from a game when there is one, and from nothing when there is not.
export function lookups(game) {
  const players = (game && game.players) || [];
  const unitById = game && typeof game.unitById === 'function' ? (id) => game.unitById(id) : () => null;
  const unit = (id) => (id == null ? null : unitById(id));
  return {
    faction: (id) => (players[id] ? players[id].faction : null),
    // With no game to ask, assume a person is playing, so nothing they do goes unheard.
    human: (id) => (players[id] ? players[id].kind === 'human' : !game),
    unitType: (id) => { const u = unit(id); return u ? u.type : null; },
    // The rules turn a unit into a frog straight after the hit that did it, and say nothing. By the
    // time the frame's events are heard, the frog is there to ask about.
    frog: (id) => { const u = unit(id); return !!(u && u.status && u.status.frog > 0); },
    // A beaten Phoenix goes home ('death') and comes straight back ('spawn') in the same step, as a
    // new unit with u.reborn. Its spawn is the only one with a sound.
    reborn: (id) => { const u = unit(id); return !!(u && u.reborn); },
  };
}

// Why some events make no sound.
export const SILENT = {
  spawn: 'A march of twelve is twelve spawns. The horn speaks for all of them. Only a Phoenix coming back says so.',
  over: 'The win and lose songs take it from here.',
};

// The sound (or sounds) for one event. Each is { name, volume, where } where `where` is
// 'world' (heard only near a human's window), 'near' (hushed, not skipped, when nobody can see
// it), or 'ui' (always heard). An empty list means silence, on purpose.
// A person's own news also says `who`: the player it is for, so it can come from their side of
// the room (audio.onEvents' panFor). A sound that comes a moment after its event says `delay`,
// in seconds (the scuffle behind a dungeon's door).
export function soundsFor(ev, look = lookups(null)) {
  const one = (name, volume = 1, where = 'world') => [{ name, volume, where }];
  const mine = (name, volume, who) => [{ name, volume, where: 'ui', who }];
  switch (ev.type) {
    case 'spawn': return look.reborn(ev.unit) ? one('reborn', 0.8) : [];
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
      const sounds = name ? one(name, GENTLE_HITS.has(kind) ? 0.55 : 0.6) : [];
      // A hex that turned somebody into a frog: ribbit.
      if (kind === 'hex' && look.frog(ev.target)) sounds.push(...one('ribbit', 0.7));
      return sounds;
    }
    case 'dodge': return one('dodge', 0.5);
    case 'death': {
      // Going home unbeaten (a summons whose time is up, a Keg Runner after his boom, the troops of
      // a player who is out) is a smaller, happier puff. He was not beaten. He is just off.
      if (ev.retired) return one('poof_home', 0.55);
      return one(isBig(ev) ? 'poof_big' : 'poof', 0.8);
    }
    case 'build': return look.human(ev.owner) ? mine('hammer', 0.8, ev.owner) : one('hammer', 0.8);
    case 'built': return look.human(ev.owner) ? mine('built', 0.8, ev.owner) : one('built', 0.8);
    case 'razed': {
      // A gate never falls alone: the whole wall comes down with it, and the breach says so.
      if (ev.kind === 'wall') return [];
      const mine = look.human(ev.owner) || look.human(ev.by);
      return one(ev.kind === 'keep' ? 'keep_fall' : 'crumble', 1, ev.kind === 'keep' || mine ? 'ui' : 'near');
    }
    case 'breach': {
      // A whole wall, stone after stone. Smaller than a keep, but big news for both sides of it.
      const mine = look.human(ev.owner) || look.human(ev.by);
      return one('wall_fall', 0.9, mine ? 'ui' : 'near');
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
    case 'super': {
      const name = SUPER_SOUND[ev.id] || SUPER_SOUND[SUPER_IDS[0]];
      return one(name, 1, look.human(ev.player) || SUPER_EVERYWHERE.has(ev.id) ? 'ui' : 'near');
    }
    case 'boom': {
      const name = BOOM_SOUND[ev.kind] || 'boom';
      return one(name, BOOM_VOLUME[ev.kind] ?? 1, (ev.r || 0) >= 100 ? 'near' : 'world');
    }
    case 'dungeon': {
      // The owner hears their own trip wherever they are looking, from their side of the room. A
      // bot's is heard where somebody can see the door, and its loot is hushed news.
      const yours = look.human(ev.player);
      const say = (name, volume, where = 'world') => (yours ? mine(name, volume, ev.player) : one(name, volume, where));
      switch (ev.phase) {
        // The door, and, as it shuts, the scuffle behind it. Nobody sees the fight, so this is it.
        case 'enter': return [...say('door_in', 0.8), { ...say('scuffle', 0.7)[0], delay: SCUFFLE_DELAY }];
        case 'snack': return say('poof', 0.45);   // from inside, through the door: the usual poof, quieter
        // A Phoenix sent home in there is straight back in there, and the monster is not pleased.
        case 'rise': return say('reborn_inside', 0.8);
        case 'loot': return say(LOOT_SOUND[ev.loot] || LOOT_SOUND.gold, 1, 'near');
        // Everybody home early, or (out > 0) the healers left in there gave up and walked out. Either
        // way they came out with nothing, and the trombone is sorry about it.
        case 'fail': return say('dungeon_fail', 0.9);
        case 'open': return one('door_open', 0.6, 'near');
        default: return [];
      }
    }
    case 'hazard': {
      const list = (HAZARD_SOUND[ev.kind] || {})[ev.phase] || [];
      return list.map(([name, volume, where]) => ({ name, volume, where }));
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
