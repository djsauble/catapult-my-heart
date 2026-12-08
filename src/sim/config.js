// Every number and name in the rules. If a player can tune it or read it, it lives here.
// The rules (game.js and friends) read this file and never keep numbers of their own.
//
// What is in here:
//   RULES           the tunable numbers of section 3: money, rounds, units, buildings, walls, zones,
//                   dungeons, and the terrain effects
//   PLAYER_COLORS   the six player colors
//   PARTIES         the three war parties, B, Y, and X
//   PROJECTILES     how fast each kind of shot flies, and how high it arcs
//   FACTIONS        the nine factions, with every unit and building, final numbers included, and each
//                   one's static (always on), action (a button), and super (a bigger button, unlocked
//                   by a card)
//   FACTION_ORDER   the nine faction ids, in menu order
//   UNIT_KEYS       the seven common unit keys
//   BUILDING_KINDS  every kind of building; BUILD_KINDS, the ones that go on a spot; WALL_MATERIALS
//   UPGRADES        the upgrade cards, and UPGRADE_ORDER, the order to list them in
//   DIFFICULTY      the three bot levels

export const RULES = {
  // Rounds
  rounds: 12,              // rounds in a game. Was 10: one 2v2 game in six ran out of time with a keep a side
                           // still standing. Twelve gives those time to settle, and games that end anyway end the same.
  roundTime: 120,          // seconds of fighting in a round
  pickTime: 30,            // seconds a human has to pick an upgrade
  botPickWait: 0.5,        // a bot that has not picked by itself after this long gets its first card
  offerCount: 3,           // cards on offer after each round
  secondUnlockChance: 0.5, // the odds that card 2 is an unlock, when one is left
  superRound: 3,           // after this round, and every round after till it is taken, everyone without their super is offered it as card 1. Never before.
  superFirstWait: 20,      // seconds before a super is ready, once its card is taken

  // Money
  startGold: 200,
  idleIncome: 4,           // a second, for everyone
  mineIncome: 2,           // a second, for each finished mine
  exileIncome: 0.6,        // idle income while sleeping on a friend's couch
  bountyShare: 0.5,        // of a building's base cost, to whoever knocks it down
  keepBounty: 1500,        // for knocking down a keep. Was 300, then 1000: on the team maps and the three-way map,
                           // taking a keep should help finish the job, not leave two even sides to stare at each other.

  // War parties
  popCap: 50,              // units in all reserves and all parties on the map. Was 30: bots sat at the cap 40% of
                           // the time, so money went on towers and rebuilds, and armies traded evenly for 15 minutes.
  reserveMax: 12,          // units waiting in one party's reserve
  musterGap: 0.35,         // seconds between units stepping out of the gate

  // Keeps
  // dmg was 16, then 24 so a keep left alone held out against easy's first parties. Easy now waits and
  // sends fewer, and at 24 a child's small parties could not scratch a keep: 20 does both.
  // vsSiege: a keep's walls are thick, and siege does it only this share of its harm. Four rams and a
  // party knocked down a keep with nobody to help it in under 30 seconds; now it takes about a minute.
  keep: { hp: 2600, radius: 80, dmg: 20, cd: 1.0, range: 250, vsSiege: 0.5 },
  keepShootsBack: 5,       // for this many seconds after a unit hurts a keep, the keep may shoot it wherever it stands,
                           // so one catapult cannot knock a keep down from beyond its reach. A tower does the same
                           // to anything but siege: a Longshot could knock one down from afar, untouched.

  // Building
  buildTime: 4,            // seconds from first brick to done
  buildStartHp: 0.3,       // a new building starts at this much of its health
  buildingRadius: 40,
  // Added to the cost for each one you already have. Barracks was 30, then 60: a barracks on every spot,
  // all pointed at one keep, beat hard bots nine games in ten with troops that need no room in a party.
  // A wall's step counts the zones you have walled, not its gates.
  costStep: { barracks: 100, tower: 20, mine: 40, wall: 80, special: 50, special2: 50 },
  barracks: { unit: 'conscript', every: 9, maxAlive: 6 },        // one free troop every 9 s, at most 6 alive
  // Walls. A wall rings a zone you own, this far past the zone's edge, with a gate where each road
  // crosses the ring. Crossings closer than mergeGap along the ring share one gate.
  wall: { pad: 40, gateRadius: 34, mergeGap: 110 },

  // Zones
  captureTime: 5,          // seconds of standing in a zone to take it
  captureDrain: 1,         // how fast progress drains with nobody there, as a share of the capture rate
  zoneTick: 0.2,           // seconds between zone checks

  // Dungeons: doors on some maps (map.dungeons). A war party sent to one goes in, off the map, fights
  // a monster nobody ever sees (it is very shy), and comes out with loot. See src/sim/dungeons.js.
  dungeon: {
    radius: 70,            // an order within this of a door is an order into the dungeon
    enter: 90,             // a unit of such a party, this near the door with nothing to fight, goes in
    tick: 0.5,             // seconds between blows in there
    hp: 700, hpStep: 350,  // the monster's health at level 1, and how much more at each level after
    dmg: 22, dmgStep: 8,   // the harm it does a second to the unit at the front, and how much more at each level
    heal: 0.02,            // the share of its health it mends a second while nobody is inside
    restock: 90,           // seconds a dungeon stays shut once won, before it opens one level tougher
    maxLevel: 5,
    gold: 220, goldStep: 60,   // treasure: this much money at level 1, and this much more at each level after
    armor: 0.25,           // armor: this much more health, for good, for each unit inside that has none yet
    loot: { gold: 0.45, armor: 0.3, upgrade: 0.25 },   // the odds of each kind of loot (upgrade: a free boost card)
  },

  // Terrain effects: each real map has one (map.effect), and it treats every team alike. See
  // src/sim/effects.js. Nothing happens before `first` seconds of fighting, then once every `every`.
  // Nothing ever lands in a home zone or on a keep.
  effects: {
    // Mount Kaboom's volcano (the landmark) throws fireballs at roads and zones. It is not aiming at
    // anyone in particular, and it is not sorry. warn: seconds of warning before each lands. Harm falls
    // from dmg in the middle to edgeDmg at the rim, and buildings take buildingShare of that.
    fireballs: { every: 30, first: 45, count: 3, warn: 2.5, radius: 100, dmg: 70, edgeDmg: 35, buildingShare: 0.6, landmark: 'volcano' },
    // Buttercup Crossing's geese land on somebody for `duration` seconds and peck everyone near, dps a
    // second, slowing them for `slow` seconds. The geese were here first.
    geese: { every: 40, first: 50, radius: 110, duration: 6, dps: 5, slow: 1 },
    // A sandstorm sits on a road. Units in it are slow and weak (sand in their armor), and for `linger`
    // seconds after they leave it, while they shake out their boots.
    sandstorm: { every: 45, first: 50, radius: 260, duration: 10, linger: 0.5 },
    // The giant snowman (the landmark) throws giant snowballs. Each flies for `flight` seconds, then a
    // little harm, and everyone it lands on is frozen stiff (stunned) for `stun` seconds.
    snowballs: { every: 30, first: 45, count: 2, flight: 2, radius: 110, dmg: 15, stun: 2, landmark: 'giant snowman' },
    // Fog over the whole map: every shooter sees and shoots only `range` as far. Even the keep squints.
    fog: { every: 75, first: 60, duration: 15, range: 0.6 },
    // Pigs run the length of a road (a stretch at least `shortest` long, clear of the homes), after
    // `warn` seconds of snorting at one end. Everyone they pass within `width` is trampled once: dmg,
    // and a stun. They do not stop to say sorry either.
    stampede: { every: 50, first: 55, warn: 2, speed: 260, width: 55, dmg: 20, stun: 1.2, shortest: 400 },
  },

  // Units
  meleeReach: 6,           // melee reach is the two radii plus this
  noticeMelee: 190,        // how far a melee unit looks for a fight
  noticeRanged: 40,        // a shooter looks this much past its range
  leash: 260,              // how far a unit will chase from where it left its path or post
  laneWidth: 35,           // how far either side of the road a unit may walk
  postSpacing: 20,         // how loose the ring of posts is when a party holds a spot
  think: 0.25,             // seconds between looks around for a better target
  arrivedNear: 250,        // an order closer than this skips the road and walks straight there

  // Status effects
  // hasteAttack was 1.4: Frenzy was worth half what Arrow Storm was, and orcs won 42% of their games.
  // Then 2, when bots earned as much as people; at a bot's usual share it won orcs two games in three.
  // cheerAttack was 1.25: a Bard's song was not worth the Bard.
  status: { slow: 0.6, hasteMove: 1.3, hasteAttack: 1.75, cheerAttack: 1.5, weak: 0.65, burn: 6, burnTick: 0.5 },

  // The special rules
  auraTick: 0.25,          // seconds between looks around, for auras, songs, clouds, and bees
  dodgeable: ['melee', 'shot', 'siege', 'magic'],   // harm a dodger can dodge. Blasts, burns, and bees are too big or too small.

  // Everything else
  alertGap: 6,             // seconds between alerts of one kind, for one player
  actionFirstWait: 15,     // the action is not ready for the first few seconds of a game
  maxStep: 1 / 30,         // a long step is cut into pieces no longer than this
  maxUnitRadius: 22,       // the biggest unit, for neighbor searches
};

export const PLAYER_COLORS = [
  { id: 'blue', name: 'Blue', main: '#2f7fe0', dark: '#1a4f99', light: '#9cc9ff' },
  { id: 'red', name: 'Red', main: '#e0453a', dark: '#96261f', light: '#ffa69e' },
  { id: 'gold', name: 'Gold', main: '#f2b632', dark: '#a87510', light: '#ffe08a' },
  { id: 'purple', name: 'Purple', main: '#9b5de5', dark: '#5f2fa3', light: '#d2b3ff' },
  { id: 'teal', name: 'Teal', main: '#1fb5a8', dark: '#0e756c', light: '#8eeae1' },
  { id: 'pink', name: 'Pink', main: '#ff7ab8', dark: '#b8437a', light: '#ffc2de' },
];

// The three war parties, in button order. Party index 0 is B, 1 is Y, and 2 is X, everywhere.
export const PARTIES = [
  { id: 'B', name: 'B', color: '#e0453a', shape: 'pennant' },
  { id: 'Y', name: 'Y', color: '#f2c230', shape: 'square' },
  { id: 'X', name: 'X', color: '#2f7fe0', shape: 'swallowtail' },
];

// How each kind of shot flies. speed is world units a second. arc is how high it goes, as a share
// of the distance. Sparks do not arc: lightning is in a hurry. A puff is air, howled or huffed: it
// is slow, and it floats.
export const PROJECTILES = {
  arrow: { speed: 640, arc: 0.12 },
  bolt: { speed: 720, arc: 0.06 },
  rock: { speed: 430, arc: 0.28 },
  cannonball: { speed: 470, arc: 0.3 },
  note: { speed: 320, arc: 0.18 },
  acorn: { speed: 480, arc: 0.22 },
  log: { speed: 360, arc: 0.4 },
  stink: { speed: 300, arc: 0.35 },
  fire: { speed: 520, arc: 0.15 },
  ice: { speed: 560, arc: 0.1 },
  spark: { speed: 1400, arc: 0 },
  pod: { speed: 380, arc: 0.4 },
  goblin: { speed: 340, arc: 0.45 },
  hex: { speed: 500, arc: 0.1 },
  mud: { speed: 440, arc: 0.25 },
  turnip: { speed: 400, arc: 0.4 },
  net: { speed: 460, arc: 0.2 },
  stick: { speed: 560, arc: 0.18 },
  puff: { speed: 340, arc: 0.3 },
  glitter: { speed: 600, arc: 0.12 },
};

export const FACTION_ORDER = ['elves', 'dwarves', 'men', 'orcs', 'woodland', 'elementals', 'nutria', 'werewolves', 'mythical'];
export const UNIT_KEYS = ['conscript', 'archer', 'veteran', 'mage', 'cavalry', 'ram', 'catapult'];
export const BUILDING_KINDS = ['keep', 'barracks', 'tower', 'mine', 'wall', 'special', 'special2'];
export const BUILD_KINDS = ['barracks', 'tower', 'mine', 'special', 'special2'];   // the ones a player can put on a spot
// A wall goes round a zone, not on a spot: { type: 'wall', zone }. Its gates are buildings of kind 'wall'.

// ------------------------------------------------------------------------------------------------
// The seven common units, before any faction leanings. Each faction gives them a name and a look.
//
// Unit fields, for every unit in every faction:
//   key, base (the common key it skins, or null for a special), name, desc (one short HUD line),
//   flavor (a silly line for its unlock card), cost, hp, dmg, cd (seconds between attacks),
//   range (0 is melee), speed, radius, pop, tags, projectile (a PROJECTILES kind, or null),
//   unlock (the upgrade id that unlocks it, or null if it starts unlocked), buyable,
//   vsBuildings (harm done to buildings, as a share), traits (what makes it special).
//
// Tags: 'melee' or 'ranged'; 'archer' (a bow, or near enough); 'mounted'; 'siege';
// 'support' (does not fight); 'summon' (cannot be bought); 'magic' (its shots are magic, for resist).
//
// Traits the core rules already understand:
//   splash: 60              harm everything within 60 of where the blow or shot lands
//   boom: 'hex'             the blast a splash shot makes, for the pictures (else 'rock'). A common
//                           unit's skin may name one too, beside its projectile (the Howlitzer's puff)
//   minRange: 90            cannot hit anything closer than this
//   prefersBuildings: true  picks a building over a unit whenever it can see one
//   buildingsOnly: true     ignores units altogether
//   resist: { shot: 0.4 }   takes this share of harm of a kind: 'melee', 'shot', 'siege', 'magic', 'blast', 'burn',
//                           'sting' (bees), or 'root' (Tangle's squeeze)
//   bonus: { mounted: 2.2 } does this many times the harm to units with that tag
//   reach: 12               melee reach, on top of the usual
//   flies: true             goes over walls, and over buildings, as if they were not there, but does
//                           not stop on a building: one standing still is pushed off it (the Griffin)
// Traits the special rules (src/sim/specials.js) understand:
//   dodge: 0.35             dodges this share of blows and shots (RULES.dodgeable)
//   healer: { range, rate, stay }      mends the most hurt friend in range, rate a second, and
//                                      stays within `stay` of them
//   keg: { building, unit, radius, notice, fuse }   runs at a building (or a unit) within notice,
//                                      and goes boom within fuse of it. Then he retires.
//   charge: { run, mult, rest }        the first blow after walking `run` does mult times the harm.
//                                      Standing still for `rest` seconds ends the run.
//   cheerAura: { range, seconds }      friends near it get `cheer`
//   berserk: { maxRate }               swings faster as it gets hurt, up to maxRate times
//   coat: { unit, count }              when it falls, `count` of `unit` hop out
//   stink: { radius, duration, weak }  its shots leave a cloud. Enemies in it are `weak`.
//   chill: 2                           what it hits is `slow` for this long
//   burnAura: { range, seconds }       enemies near it `burn`
//   chain: { jumps, range, falloff }   its spark jumps on to more enemies, weaker each time
//   hex: { burn, slow, weak, frogChance, frog }   every enemy unit its shot harms gets one of these:
//                                      a frog (frogChance of the time) for `frog` seconds, or else
//                                      burn, slow, or weak, even odds, for the seconds given
//   net: 1.5                           what its shot hits is `root` for this long (never a building)
//   litter: { unit, every, max }       one `unit` hops out every `every` seconds while fewer than
//                                      `max` of hers are about. They are in her party, take no room,
//                                      and carry on when she goes home, like a Coat's goblins
//   mendAura: { range, rate }          friends near it, but not itself, mend `rate` a second
//   packAura: { range, dmg }           its owner's other units near it hit `dmg` harder. Auras that
//                                      make units hit harder (this, and the Moon Dial) do not stack
//   sneaky: true                       nobody picks it as a target till it lands a blow or is hurt
//   reborn: 0.6                        the first time it is beaten it comes straight back, with this
//                                      share of its health, on the same errand. Once only
//   ignite: 2                          what its shot harms `burn`s for this long
// Special buildings: healAura { range, rate }, income, discount, drums { range, speed, rate },
// bees { range, dps, slow, tick }, chain (as above, for the Storm Spire's spark), guards { unit,
// count, every, range } (keeps `count` of `unit` on posts round it, who chase no farther than
// `range`; `every` seconds after one goes home, a new one hops out onto its post; they go home
// when it falls), and moonlight { range, dmg } (its owner's units near it hit `dmg` harder; see packAura).
// Second special buildings (kind 'special2'): volley (shooters, towers, and the keep do this share
// more harm), repairAura { range, rate } (mends its owner's other buildings, but never a keep),
// snack (the odds a beaten party unit goes straight back to its reserve), scare { range, seconds }
// (enemies near it are weak), decoy (enemies that fight, this near it, go for it first, unless an
// enemy unit is in reach already: see units.js), quicken (the action and the super come back this
// share sooner), mire { range, seconds } (enemies near it are slow), groom (its owner's units walk
// this share faster), and riddle { range, every, stun } (every `every` seconds, enemy units near it
// are stunned). Of volley, snack, quicken, and groom, one is enough.
// Special buildings stand about as long as a tower now (they had 380 to 500 health, and a tower 1000),
// and each does a little more: a bot that took the card did worse than one that passed it over.
//
// A super: { id, name, desc, flavor, cooldown, radius (0 if it has no circle), ...its own numbers }.
// Its card is u_super. What each one does is in src/sim/specials.js (SUPERS).
// ------------------------------------------------------------------------------------------------

// The balance pass changed: archer cost 35 and harm 9 (they lost four matchups in five for their
// money, even behind a front line); cavalry health 150; catapult health 120, harm 40, splash 60, and
// twice harm on buildings (it beat 90% of everything for its money). A catapult still does 80 to a
// building, as before.
// A Veteran is a strong fighter for the front, and a Mage throws hexes that splash and do odd things.
// The Mage was 75, with 14 harm and a splash of 30: every faction's won four staged fights in five for
// its money, and the dwarves' nine in ten. Now they win two in three to four in five.
// Cavalry health was 180: the Horseman, with no lean, won a sixth of its staged fights, and the elves'
// Stag Rider a fifth.
const COMMON = {
  conscript: { cost: 25, hp: 100, dmg: 10, cd: 1.0, range: 0, speed: 62, radius: 12, pop: 1, tags: ['melee'], vsBuildings: 0.5, traits: {} },
  archer: { cost: 30, hp: 60, dmg: 12, cd: 1.3, range: 180, speed: 60, radius: 12, pop: 1, tags: ['ranged', 'archer'], vsBuildings: 0.3, traits: {} },
  veteran: { cost: 70, hp: 230, dmg: 20, cd: 1.0, range: 0, speed: 58, radius: 14, pop: 1, tags: ['melee'], vsBuildings: 0.5, unlock: 'u_veteran', traits: {} },
  mage: { cost: 80, hp: 65, dmg: 12, cd: 1.8, range: 190, speed: 56, radius: 12, pop: 1, tags: ['ranged', 'magic'], vsBuildings: 0.3, unlock: 'u_mage',
    projectile: 'hex', traits: { splash: 25, boom: 'hex', hex: { burn: 3, slow: 3, weak: 3, frogChance: 0.1, frog: 2 } } },
  cavalry: { cost: 60, hp: 195, dmg: 15, cd: 1.0, range: 0, speed: 112, radius: 15, pop: 2, tags: ['melee', 'mounted'], vsBuildings: 0.5, unlock: 'u_cavalry',
    traits: { bonus: { archer: 1.5, siege: 1.5 } } },
  ram: { cost: 80, hp: 380, dmg: 55, cd: 2.4, range: 0, speed: 40, radius: 18, pop: 2, tags: ['melee', 'siege'], vsBuildings: 1, unlock: 'u_ram',
    traits: { buildingsOnly: true, resist: { shot: 0.4 } } },
  catapult: { cost: 110, hp: 150, dmg: 20, cd: 4.0, range: 340, speed: 36, radius: 18, pop: 3, tags: ['ranged', 'siege'], vsBuildings: 4, unlock: 'u_catapult',
    traits: { splash: 50, minRange: 90, prefersBuildings: true } },
};

// Small faction leanings on the common units. `by` leans one unit further.
export const LEANINGS = {
  // hp was 0.9: their every common unit lost two matchups in three. dmg was 1. The Oakshield leaned on
  // nothing, and won under a fifth of its staged fights.
  elves: { hp: 0.95, speed: 1.08, dmg: 1.05, by: { veteran: { hp: 1.1 } } },
  // dwarves hp was 1.15, then 1.2: dwarves won a third of their games. Their catapult and Crossbeard,
  // behind sturdier Axebeards, then beat nearly everything for their money, so they lean back a little.
  // Then 1.25, and with Deep Veins richer still once walls and supers came, dwarves won three games in
  // five (and three in four against hard bots): 1.2 again. Deep Veins at 20% or 25% sank them to 45%.
  // Then 1.1, and the Crossbeard's harm was 0.9: hard dwarf bots, rich and at the cap, still won two
  // games in three, and seven in eight against orcs. Deep Veins at 25% only sank them against normal.
  // Lower than 1.1, the Axebeard and the Crossbeard lose more than four staged fights in five. With nine
  // factions, Deep Veins at 25% sank normal dwarf bots to 40%, and hard ones hardly moved. The
  // Crossbeard's health was 0.9, from when it beat nearly everything: it won a fifth of its staged fights.
  dwarves: { hp: 1.1, speed: 0.9, by: { catapult: { hp: 0.85 }, archer: { hp: 0.95 } } },
  // The Bowman leaned on nothing, and lost four matchups in five. The Horseman leaned on nothing, and
  // won a sixth of its staged fights. So did the Veteran, behind Militia that cost less than anyone's.
  // hp was 1: with nine factions, men won 42% to 45% of their games against normal bots, and three in
  // ten against orcs.
  men: { hp: 1.04, by: { archer: { dmg: 1.1 }, cavalry: { hp: 1.1 }, veteran: { hp: 1.1 } } },
  // dmg was 1.1, archer 0.85, catapult 1. Then 1.05: with The Whole Family, orcs won seven games in ten.
  // Then hp 1, and the Rock Lobber's harm 0.95: orcs won two games in three against normal bots, with
  // cheap crowds, and one in three against hard ones, whose bigger armies the Rock Lobber (a fifth of
  // its staged fights) could not scratch. Now Horde's discount is smaller, and the units sturdier.
  orcs: { hp: 1.05, by: { archer: { dmg: 1.05 }, catapult: { dmg: 0.85 } } },
  // hp was 0.95: they lost nearly every scripted game. dmg was 1. Then hp 1: with nine factions, woodland
  // won 41% to 45% against normal bots, and its common units a third of their staged fights. At 1.05, 43%.
  woodland: { speed: 1.05, dmg: 1.05, hp: 1.08 },
  elementals: { dmg: 1.05, hp: 0.95 },
  // nutria hp was 0.95, and the Mud Slinger leaned on nothing: their common units were the weakest of
  // all nine, the Mud Slinger lost seven matchups in eight (its mud flies slower than a stick), and
  // nutria won a quarter of their games.
  // dmg was 1: with every other faction tuned, nutria still won 43% of their games.
  nutria: { hp: 1.05, speed: 1.05, dmg: 1.05, by: { archer: { dmg: 1.1 } } },
  // werewolves hp was 0.95, and dmg 1: they won a third of their games. The Moon Gazer's hexes were
  // already among the best buys there are, so it keeps its plain harm.
  werewolves: { speed: 1.08, hp: 1.05, dmg: 1.05, by: { mage: { dmg: 0.95 } } },
  mythical: { hp: 1.05 },
};

// What a special unit has when its own entry does not say.
const SPECIAL_DEFAULTS = { cd: 1.0, range: 0, speed: 58, radius: 12, pop: 1, dmg: 0, vsBuildings: 0.5, projectile: null, traits: {} };

const COMMON_BUILDINGS = {
  barracks: { cost: 100, hp: 550, unlock: null, train: RULES.barracks },
  // A tower was 120, 450 health, and 14 harm: one ram or one Ogre knocked it down in under 30 seconds.
  tower: { cost: 150, hp: 1000, unlock: null, shoots: { dmg: 18, cd: 0.9, range: 230 } },
  mine: { cost: 120, hp: 350, unlock: null, income: RULES.mineIncome },
  // A wall: cost is for the whole ring, hp for each of its gates.
  wall: { cost: 140, hp: 1100, unlock: null },
};
// What each faction's wall is made of, for the pictures: 'hedge', 'stone', 'wood', 'rock', 'reed',
// 'picket', or 'storybook'.
export const WALL_MATERIALS = ['hedge', 'stone', 'wood', 'rock', 'reed', 'picket', 'storybook'];

// ------------------------------------------------------------------------------------------------
// The factions, as written. makeFaction below fills in the numbers.
// ------------------------------------------------------------------------------------------------

const SPECS = {
  elves: {
    name: 'Elves', blurb: 'Fast, far-sighted, and a bit fragile.',
    currency: { name: 'Moonpetals', one: 'Moonpetal' },
    palette: { primary: '#3f9b5a', secondary: '#d7dee3', accent: '#f0d77a', dark: '#1f5e36', light: '#b8e3a1' },
    static: {
      id: 'keen', name: 'Keen Eyes', desc: 'Longbows, Longshots, and towers shoot 20% farther.',
      range: 0.2, strongRange: 0.35, affects: ['archer', 'longshot', 'tower'],
      upgrade: { name: 'Keener Eyes', desc: 'Longbows, Longshots, and towers shoot 35% farther.', flavor: 'They can now read the enemy\'s shopping list.' },
    },
    action: {
      id: 'storm', name: 'Arrow Storm', desc: 'Arrows rain on a circle for 4 seconds.', cooldown: 45, radius: 130,
      duration: 4, strongDuration: 6, tick: 0.5, dmg: 9, buildingShare: 0.25,   // dmg was 12: worth half again any other action
      upgrade: { name: 'Longer Storm', desc: 'Arrow Storm lasts 6 seconds.', flavor: 'Bring an umbrella. Bring two.' },
    },
    skins: {
      conscript: { name: 'Glade Guard', desc: 'A spear, a leaf for a shield, and very good posture.' },
      archer: { name: 'Longbow', desc: 'Shoots far. Mentions it often.', projectile: 'arrow' },
      veteran: { name: 'Oakshield', desc: 'An old guard with an oak shield. Hits hard, and takes a lot of hitting.',
        flavor: 'Has guarded the same tree for a very long time. The tree is grateful.' },
      mage: { name: 'Moonweaver', desc: 'Throws hexes. Anyone hit may burn, slow down, hit softer, or turn into a frog.',
        flavor: 'Weaves moonlight into little hats. The hats are mostly for frogs.' },
      cavalry: { name: 'Stag Rider', desc: 'Fast, proud, and hard on archers and siege.', flavor: 'The stag does the steering. The rider does the waving.' },
      ram: { name: 'Root Ram', desc: 'A great log that walks on its own roots. Only hits buildings.', flavor: 'It used to be a tree. It still has feelings about doors.' },
      catapult: { name: 'Seed Slinger', desc: 'A bent sapling that flings seed pods, mostly at buildings.', projectile: 'pod', flavor: 'Each pod could grow a forest. It mostly grows bruises.' },
    },
    specials: [
      { key: 'bladedancer', name: 'Blade Dancer', desc: 'Quick blades. Dodges about a third of what comes at her.',
        flavor: 'She has never been hit. She has been mildly brushed.',
        cost: 65, hp: 120, dmg: 14, cd: 0.6, speed: 85, tags: ['melee'], traits: { dodge: 0.35 } },   // cost was 70
      { key: 'longshot', name: 'Longshot', desc: 'Shoots very far, very hard, and not very often.',
        flavor: 'Can hit a gnat at a mile. Has never been asked to.',
        // Was 85, 55 health, and 34 harm: it lost 19 matchups in 20 for its money.
        cost: 55, hp: 80, dmg: 50, cd: 2.6, range: 320, tags: ['ranged', 'archer'], projectile: 'arrow', vsBuildings: 0.3 },
      { key: 'treesinger', name: 'Treesinger', desc: 'Does not fight. Hums the most hurt friend near her back to health.',
        flavor: 'Knows every song a tree knows. There are four.',
        // Was 90, mending 12 a second: two of her were worth less than four more Glade Guard. Then 60, and 65.
        cost: 70, hp: 70, dmg: 0, speed: 58, tags: ['support'], vsBuildings: 0, traits: { healer: { range: 150, rate: 30, stay: 70 } } },
    ],
    buildings: {
      keep: { name: 'the Great Tree', desc: 'Your home. It is very old, and it shoots back.', projectile: 'arrow' },
      barracks: { name: 'Bower', desc: 'Sends out a Glade Guard every 9 seconds, free.' },
      tower: { name: 'Lookout Bough', desc: 'Elves in a tree, shooting anyone who comes near.', projectile: 'arrow' },
      mine: { name: 'Petal Garden', desc: 'Grows 2 more Moonpetals a second. Water it with compliments.' },
      wall: { name: 'Thorn Hedge', material: 'hedge', desc: 'A ring of thorns around a zone you own. Enemies must break a gate to get in, and then the whole wall falls.',
        flavor: 'Break one gate and the whole hedge sulks and lies down.' },
      special: { name: 'Moonwell', desc: 'Friends near it get back 12 health a second.',
        flavor: 'The water tastes like moonlight, and a little like pennies.',
        cost: 160, hp: 900, traits: { healAura: { range: 200, rate: 12 } } },
      special2: { name: 'Fletchery', desc: 'Your shooters, towers, and keep do 15% more harm. One is plenty.',
        flavor: 'Fresh arrows, still warm. Please do not sniff them.',
        cost: 170, hp: 850, traits: { volley: 0.15 } },
    },
    super: {
      id: 'moonrise', name: 'Moonrise', desc: 'Every unit on your side, wherever it is, is mended all the way.',
      flavor: 'The moon came out early to say well done.', cooldown: 150, radius: 0,
    },
  },

  dwarves: {
    name: 'Dwarves', blurb: 'Slow, sturdy, and rich.',
    currency: { name: 'Nuggets', one: 'Nugget' },
    palette: { primary: '#b5532d', secondary: '#8f9aa3', accent: '#e3b23c', dark: '#5b2a17', light: '#e9a07a' },
    static: {
      id: 'veins', name: 'Deep Veins', desc: 'Mines dig 30% more.',
      mine: 0.3, strongMine: 0.5,   // the spec's first pass, then 20% and 35%, then back: at a bot's usual share dwarves were poor
      upgrade: { name: 'Deeper Veins', desc: 'Mines dig 50% more.', flavor: 'There is more gold down there. Also a mole named Gerald.' },
    },
    action: {
      id: 'quake', name: 'Earthshaker', desc: 'A great stamp. Enemies in a circle are stunned for 3 seconds, and buildings crack.', cooldown: 55, radius: 140,
      // dmg was 30, then 35: hard dwarf bots stamp eleven times a game, and won two games in three.
      // cooldown was 50: with nine factions, normal dwarf bots won 52% to 55% of their games.
      stun: 3, strongStun: 4.5, dmg: 30, buildingDmg: 120, strongBuildingDmg: 200, show: 1,
      upgrade: { name: 'Bigger Stamp', desc: 'Earthshaker stuns for 4.5 seconds, and cracks buildings much harder.', flavor: 'Somewhere, a teacup rattles.' },
    },
    skins: {
      conscript: { name: 'Axebeard', desc: 'An axe, a beard, and no plans to move.' },
      archer: { name: 'Crossbeard', desc: 'A crossbow, and a beard to rest it on.', projectile: 'bolt' },
      veteran: { name: 'Graybeard', desc: 'An old dwarf with a big hammer. Hits hard, and takes a lot of hitting.',
        flavor: 'His beard has its own beard.' },
      mage: { name: 'Runebeard', desc: 'Throws glowing runes. Anyone hit may burn, slow down, hit softer, or turn into a frog.',
        flavor: 'Writes his spells in his beard, so he never forgets them.' },
      cavalry: { name: 'Boar Rider', desc: 'A boar with opinions. Hard on archers and siege.', flavor: 'The boar knows the way. The boar does not care.' },
      ram: { name: 'Iron Goat', desc: 'A clanking mechanical goat. Only butts buildings.', flavor: 'Wind it up and point it at a wall. Never at you.' },
      catapult: { name: 'Boulder Chucker', desc: 'Throws boulders, mostly at buildings.', projectile: 'rock', flavor: 'Rocks are free. Throwing them is the costly part.' },
    },
    specials: [
      { key: 'shieldbeard', name: 'Shieldbeard', desc: 'A huge shield. Takes half the harm from anything shot or thrown.',
        flavor: 'The shield is the beard\'s second line of defense.',
        // dmg was 9, then 12, and cost 75: once the dwarves leaned less sturdy, it won under a fifth of
        // its staged fights.
        cost: 70, hp: 320, dmg: 13, cd: 1.1, speed: 50, tags: ['melee'], traits: { resist: { shot: 0.5, siege: 0.5, magic: 0.5 } } },
      { key: 'kegrunner', name: 'Keg Runner', desc: 'Runs at a building and goes boom. Then he retires.',
        flavor: 'He is fine. He has a little cottage by the sea now.',
        cost: 60, hp: 70, dmg: 0, speed: 95, tags: ['melee'], vsBuildings: 1,
        traits: { keg: { building: 260, unit: 60, radius: 70, notice: 240, fuse: 6 } } },
      { key: 'clanker', name: 'Clanker', desc: 'A steam-powered suit of armor. Hits everything near what it hits.',
        flavor: 'Clank. Clank. Clank. Thank you for your patience.',
        // Was 150, 520 health, and 30 harm: it beat four matchups in five for its money.
        cost: 160, hp: 460, dmg: 26, cd: 1.6, speed: 42, radius: 20, pop: 3, tags: ['melee'], vsBuildings: 1, traits: { splash: 45 } },
    ],
    extras: [
      // The super's mole. He comes when called, and tunnels home when his time is up.
      { key: 'gerald', name: 'Gerald', desc: 'A very large mole. Only hits buildings, and only for a while.',
        flavor: 'He does not like buildings. He does not like much.', cost: 0, hp: 900, dmg: 60, cd: 1.5, speed: 70, radius: 22, pop: 0, tags: ['melee', 'siege', 'summon'], vsBuildings: 1,
        traits: { buildingsOnly: true }, buyable: false },
    ],
    buildings: {
      keep: { name: 'the Hall Under the Hill', desc: 'Your home. It shoots back from under a hill.', projectile: 'bolt' },
      barracks: { name: 'Mead Hall', desc: 'Sends out an Axebeard every 9 seconds, free.' },
      tower: { name: 'Ballista Post', desc: 'A giant crossbow on a post. Shoots anyone who comes near.', projectile: 'bolt' },
      // With Deep Veins, from the first second: 2, and 30% more.
      mine: { name: 'Deep Dig', desc: 'Digs 2.6 more Nuggets a second. Hard hats, please.' },
      wall: { name: 'Stone Wall', material: 'stone', desc: 'A stone wall around a zone you own. Enemies must break a gate to get in, and then the whole wall falls.',
        flavor: 'Every stone has a name. Knock out one gate and they all go home in a huff.' },
      special: { name: 'Bombard', desc: 'A cannon. Big, wide hits, but it cannot hit what is close.',
        flavor: 'Loud enough to wake the neighbors. The neighbors have complained.',
        cost: 190, hp: 1000, shoots: { dmg: 60, cd: 3.2, range: 330, projectile: 'cannonball', splash: 60, minRange: 80 }, traits: {} },
      special2: { name: 'Mason\'s Hut', desc: 'Mends your other buildings near it, 8 health a second, all but the keep.',
        flavor: 'The masons will fix anything but the keep. The keep is too proud to ask.',
        cost: 150, hp: 900, traits: { repairAura: { range: 320, rate: 8 } } },
    },
    super: {
      id: 'gerald', name: 'Gerald', desc: 'Gerald the mole pops up at the cursor and knocks buildings about for 20 seconds.',
      flavor: 'He was down there all along, waiting for his moment.', cooldown: 160, radius: 0,
      unit: 'gerald', life: 20,
    },
  },

  men: {
    name: 'Men', blurb: 'Steady, and good at everything a little.',
    currency: { name: 'Crowns', one: 'Crown' },
    palette: { primary: '#5b7fa6', secondary: '#a0703f', accent: '#e8e1cf', dark: '#2f4562', light: '#b9cde3' },
    static: {
      id: 'drill', name: 'Drill Sergeant', desc: 'Barracks train 25% faster, and Militia cost 20% less.',
      train: 0.25, strongTrain: 0.4, discount: 0.2, strongDiscount: 0.35, unit: 'conscript',
      upgrade: { name: 'Louder Sergeant', desc: 'Barracks train 40% faster, and Militia cost 35% less.', flavor: 'He has a whistle now. Everyone hates it.' },
    },
    action: {
      id: 'call', name: 'Call to Arms', desc: 'Six Militia rush in at the cursor and hold it for 30 seconds.', cooldown: 55, radius: 0,
      // The spec's first pass was 6 and 9, then 5 and 8: men won 43% of their games against normal bots.
      // So 6 and 9 again: the card still brings three more.
      count: 6, strongCount: 9, life: 30, reach: 350, unit: 'conscript', rush: 70,
      upgrade: { name: 'Louder Call', desc: 'Call to Arms brings nine Militia, not six.', flavor: 'Three more turned up. They heard there was cake.' },
    },
    skins: {
      conscript: { name: 'Militia', desc: 'A pitchfork, and a pot for a helmet.' },
      archer: { name: 'Bowman', desc: 'Shoots arrows. Practiced on hay bales.', projectile: 'arrow' },
      veteran: { name: 'Veteran', desc: 'Has seen a few fights. Hits hard, and takes a lot of hitting.',
        flavor: 'Tells everyone about the old days. Twice.' },
      mage: { name: 'Wizard', desc: 'Throws hexes. Anyone hit may burn, slow down, hit softer, or turn into a frog.',
        flavor: 'The hat is pointy for reasons he will not explain.' },
      cavalry: { name: 'Horseman', desc: 'A horse, a man, and a plan. Hard on archers and siege.', flavor: 'Brings his own horse. Leaves his own mess.' },
      ram: { name: 'Battering Ram', desc: 'A log on wheels under a little roof. Only hits buildings.', flavor: 'The little roof is for rain. The log is for doors.' },
      catapult: { name: 'Catapult', desc: 'The band is named after it. Flings rocks, mostly at buildings.', projectile: 'rock', flavor: 'The band asked us to stop using their name. We said no.' },
    },
    specials: [
      { key: 'pikeman', name: 'Pikeman', desc: 'A very long stick. Very bad news for riders.',
        flavor: 'Riders hate this one weird stick.',
        cost: 40, hp: 140, dmg: 15, cd: 1.1, speed: 58, tags: ['melee'], traits: { reach: 12, bonus: { mounted: 2.2 } } },   // was 55 and 13, then 50 and 45
      { key: 'knight', name: 'Knight', desc: 'Charges in. The first blow after a long run hurts a lot.',
        flavor: 'Polishes his armor twice a day. Charges once.',
        // Was 340 health, and took 70% from shots: arrows bounced off, and the Elves, who shoot nearly
        // everything, won a fifth of their games against Men. Sturdier, and less of a pincushion.
        cost: 120, hp: 370, dmg: 24, cd: 1.1, speed: 98, radius: 15, pop: 2, tags: ['melee', 'mounted'],
        traits: { charge: { run: 120, mult: 2.5, rest: 0.75 }, resist: { shot: 0.85 } } },
      { key: 'bard', name: 'Bard', desc: 'Throws notes. Friends near him attack faster.',
        flavor: 'He only knows one song. Soon, so will you.',
        // Was 80, and sang to friends within 150: in a big party his song reached too few of them.
        cost: 55, hp: 80, dmg: 5, cd: 1.5, range: 120, speed: 60, tags: ['ranged'], projectile: 'note', vsBuildings: 0.3,
        traits: { cheerAura: { range: 180, seconds: 0.6 } } },
    ],
    buildings: {
      keep: { name: 'the Castle', desc: 'Your home. Stone walls, a flag, and a moat with one duck.', projectile: 'arrow' },
      // With Drill Sergeant, from the first second: 9 seconds, 25% faster, is 7.2.
      barracks: { name: 'Barracks', desc: 'Sends out a free Militia every 7 seconds. The Sergeant sees to it.' },
      tower: { name: 'Watch Tower', desc: 'Watches. Also shoots anyone who comes near.', projectile: 'arrow' },
      mine: { name: 'Gold Mine', desc: 'Digs 2 more Crowns a second. They come out a little bent.' },
      wall: { name: 'Castle Wall', material: 'stone', desc: 'A wall around a zone you own, with a gate on every road. Enemies must break one to get in, and then the whole wall falls.',
        flavor: 'Knock down one gate and the rest give up. They were only being polite.' },
      special: { name: 'Market', desc: 'Earns 3 Crowns a second, and makes everything 10% cheaper.',
        flavor: 'Everything must go. Some things twice.',
        cost: 170, hp: 800, traits: { income: 3, discount: 0.1 } },   // income was 4: Men out-earned everyone
      special2: { name: 'Snack Bar', desc: 'One time in four, a war party unit sent home grabs a snack here and pops back into its reserve. One is plenty.',
        flavor: 'Soup, pie, and a nice sit-down. Then back to work.',
        cost: 160, hp: 800, traits: { snack: 0.25 } },
    },
    super: {
      id: 'lunch', name: 'Packed Lunch', desc: 'For 8 seconds, none of your units can be sent home. The snack came to them.',
      flavor: 'Sandwiches, an apple, and a note from home.', cooldown: 150, radius: 0,
      duration: 8,
    },
  },

  orcs: {
    name: 'Orcs', blurb: 'Cheap, many, and loud.',
    currency: { name: 'Teeth', one: 'Tooth' },
    palette: { primary: '#6ea844', secondary: '#e6dcc0', accent: '#8a5a3b', dark: '#3d6122', light: '#bfe08f' },
    static: {
      id: 'horde', name: 'Horde', desc: 'Units cost 5% less, with room for 4 more.',
      // Discounts were 15% and 25%, and room 6 and 12: with two Bigger Parties, an orc army grew to 72.
      // Then 10% and 20%: cheap crowds won orcs two games in three against normal bots, who were short
      // of money, and nothing against hard ones, who were not. The units lean sturdier instead.
      discount: 0.05, strongDiscount: 0.15, room: 4, strongRoom: 8,
      upgrade: { name: 'Bigger Horde', desc: 'Units cost 15% less, with room for 8 more.', flavor: 'More of us. Louder, too.' },
    },
    action: {
      id: 'frenzy', name: 'Frenzy', desc: 'All your units, and your friends\' units, walk and attack faster for 7 seconds.', cooldown: 40, radius: 0,
      // friends: on the team maps the war cry carries to friends' units too. Orcs, whose Frenzy helped
      // only their own, won a third of the team games they played.
      // duration was 8, and 12 made stronger: orcs won seven games in ten. A second less is a lot.
      // cooldown was 50: hard orc bots, who go into a Frenzy whenever it is ready, won a third of their
      // games, and normal ones, who wait for a big fight, nearly three in five. Sooner helps the first more.
      duration: 7, strongDuration: 10, friends: true,
      upgrade: { name: 'Longer Frenzy', desc: 'Frenzy lasts 10 seconds.', flavor: 'Someone found the big bag of candy.' },
    },
    skins: {
      conscript: { name: 'Grunt', desc: 'A club, and a grunt. Mostly the grunt.' },
      archer: { name: 'Rock Lobber', desc: 'Throws rocks. Small ones.', projectile: 'rock' },
      veteran: { name: 'Bruiser', desc: 'A big orc who has done this before. Hits hard, and takes a lot of hitting.',
        flavor: 'Cracks his knuckles before every fight. It takes a while.' },
      mage: { name: 'Shaman', desc: 'Shakes a rattle and throws hexes. Anyone hit may burn, slow down, hit softer, or turn into a frog.',
        flavor: 'The rattle is full of teeth. Nobody asks whose.' },
      cavalry: { name: 'Hog Rider', desc: 'Rides a hog. Hard on archers and siege.', flavor: 'The hog is the brains of the outfit.' },
      ram: { name: 'Big Log', desc: 'Four goblins and a log. Only hits buildings.', flavor: 'The goblin at the back cannot see a thing.' },
      catapult: { name: 'Flinger', desc: 'Flings a goblin in a helmet, mostly at buildings.', projectile: 'goblin', flavor: 'The goblin bought the helmet himself. He seems to enjoy this.' },
    },
    specials: [
      { key: 'berserker', name: 'Berserker', desc: 'Hits faster as he gets hurt, up to twice as fast.',
        flavor: 'He says sorry afterward, and brings cookies.',
        cost: 50, hp: 130, dmg: 14, cd: 0.9, speed: 68, tags: ['melee'], traits: { berserk: { maxRate: 2 } } },   // cost was 65, then 55
      { key: 'goblinstack', name: 'Three Goblins in a Coat', desc: 'When the coat falls, three goblins hop out.',
        flavor: 'Please do not ask the coat for its papers.',
        cost: 90, hp: 240, dmg: 18, cd: 1.2, speed: 56, tags: ['melee'], traits: { coat: { unit: 'goblin', count: 3 } } },
      { key: 'ogre', name: 'Ogre', desc: 'Big. Hits everything near what he hits.',
        flavor: 'Big, kind to his mom, and very bad for your walls.',
        // Was 150, 560 health, and 34 harm: it beat everything for its money but catapults.
        cost: 160, hp: 440, dmg: 24, cd: 1.8, speed: 46, radius: 20, pop: 3, tags: ['melee'], vsBuildings: 1, traits: { splash: 50 } },
    ],
    extras: [
      { key: 'goblin', name: 'Goblin', desc: 'Small, quick, and fresh out of a coat.',
        cost: 0, hp: 45, dmg: 7, cd: 0.7, speed: 80, radius: 9, pop: 0, tags: ['melee', 'summon'], buyable: false },
    ],
    buildings: {
      keep: { name: 'the Big Hut', desc: 'Your home. It is big. It is a hut. It throws rocks.', projectile: 'rock' },
      barracks: { name: 'Mud Pit', desc: 'Sends out a Grunt every 9 seconds, free.' },
      tower: { name: 'Lobber Perch', desc: 'Orcs on a perch, throwing rocks at passers-by.', projectile: 'rock' },
      mine: { name: 'Tooth Quarry', desc: 'Pulls 2 more Teeth a second. Do not ask from where.' },
      wall: { name: 'Spiky Fence', material: 'wood', desc: 'Sharp sticks around a zone you own. Enemies must break a gate to get in, and then the whole wall falls.',
        flavor: 'The spikes point out. We checked. Break one gate and the lot falls over.' },
      special: { name: 'War Drums', desc: 'Your units near it walk and attack 30% faster.',
        flavor: 'Boom. Boom. Boom-boom. Everyone walks in time.',
        cost: 160, hp: 850, traits: { drums: { range: 320, speed: 0.3, rate: 0.3 } } },
      special2: { name: 'Rude Totem', desc: 'Enemies near it hit softer. It makes faces at them.',
        flavor: 'It sticks its tongue out at everyone. Even the wind.',
        cost: 150, hp: 850, traits: { scare: { range: 220, seconds: 0.6 } } },
    },
    super: {
      id: 'family', name: 'The Whole Family', desc: 'Four Grunts pour out of your gate and march on the nearest enemy keep. They are free.',
      flavor: 'Uncles, cousins, and Grandma. Mostly Grandma.', cooldown: 160, radius: 0,
      // count was 12: a free wave worth 300 every few minutes, and orcs won seven games in ten. Then 8,
      // and orcs still won two games in three against normal bots.
      // Then 6: orcs won three games in five against normal bots, whose keeps stand unwalled longer.
      count: 4, unit: 'conscript', abreast: 3, gap: 26,   // they come out in rows of 3, 26 apart
    },
  },

  woodland: {
    name: 'Woodland Creatures', blurb: 'Small, quick to heal, and backed by very large friends.',
    currency: { name: 'Acorns', one: 'Acorn' },
    palette: { primary: '#9b6b43', secondary: '#e07a2f', accent: '#7a9a3a', dark: '#4b3322', light: '#f2c48d' },
    static: {
      id: 'regrow', name: 'Regrowth', desc: 'Units that have not fought for 4 seconds heal 4% a second.',
      calm: 4, rate: 0.04, strongRate: 0.08,
      upgrade: { name: 'Faster Regrowth', desc: 'Units that have not fought for 4 seconds heal 8% a second.', flavor: 'A nap, a snack, and a bandage.' },
    },
    action: {
      id: 'tangle', name: 'Tangle', desc: 'Roots grab and squeeze enemies in a circle for 4 seconds. They hit softer, too.', cooldown: 37, radius: 140,
      duration: 4, strongDuration: 6,
      // The spec's Tangle did no harm, and lost nearly every scripted game to the actions that do.
      // So the roots squeeze a little (harm a second, `tick` apart), and it comes back sooner (was 45, then 40).
      // squeeze was 12: 48 in all, just short of an archer's 57 to 60 health, and woodland won 43%.
      // cooldown was 35, the shortest of any action: woodland bots used it eleven times a game, and won 58%
      // once the dwarves and orcs came down. At 40, with nine factions, woodland won 45%: now 37.
      squeeze: 15, tick: 0.5,
      upgrade: { name: 'Longer Tangle', desc: 'Tangle holds for 6 seconds.', flavor: 'The roots have been working out.' },
    },
    skins: {
      conscript: { name: 'Hedgehog', desc: 'A twig for a sword. Prickly about it.' },
      archer: { name: 'Squirrel', desc: 'Throws acorns. Keeps the good ones.', projectile: 'acorn' },
      veteran: { name: 'Badger', desc: 'A grumpy old badger. Hits hard, and takes a lot of hitting.',
        flavor: 'Does not care. Has never cared. Will not start now.' },
      mage: { name: 'Wise Toad', desc: 'Croaks hexes. Anyone hit may burn, slow down, hit softer, or turn into a frog.',
        flavor: 'Turns enemies into frogs. Says it is an improvement.' },
      cavalry: { name: 'Fox Rider', desc: 'A mouse in a tiny helmet, on a fox. Hard on archers and siege.', flavor: 'The mouse is in charge. The fox lets him think so.' },
      ram: { name: 'Ram', desc: 'An actual ram, and a grumpy one. Only butts buildings.', flavor: 'It has been asked politely to stop. It will not.' },
      catapult: { name: 'Beaver Flinger', desc: 'Two beavers and a springy branch. Flings logs, mostly at buildings.', projectile: 'log', flavor: 'They meant to build a dam. This was more fun.' },
    },
    specials: [
      { key: 'bear', name: 'Bear', desc: 'A bear. Swipes everything near what she swipes.',
        flavor: 'Woke up early from her nap. Everyone will hear about it.',
        // Was 120, 420 health, and 26 harm: she beat nine matchups in ten for her money. Then 140 and
        // 380: a crowd of nothing but Bears, sent all at once, beat normal four games in five.
        cost: 150, hp: 350, dmg: 20, cd: 1.3, speed: 60, radius: 17, pop: 2, tags: ['melee'], vsBuildings: 1, traits: { splash: 35 } },
      { key: 'skunk', name: 'Skunk', desc: 'Lobs a stink cloud. Enemies in it hit softer. Best with friends.',
        flavor: 'Not a weapon. Just a skunk with a point to make.',
        cost: 40, hp: 80, dmg: 10, cd: 3.0, range: 170, speed: 60, tags: ['ranged'], projectile: 'stink', vsBuildings: 0.3,   // was 70 and 4, then 50
        traits: { stink: { radius: 70, duration: 5, weak: 0.5 } } },
      { key: 'ent', name: 'Old Mossy', desc: 'A walking tree. Very slow, very strong, and hard on buildings.',
        flavor: 'Older than the hills. Slower than them, too.',
        // Was 170, 700 health, and 1.6 times harm to buildings: lost nine matchups in ten for its money.
        // Sturdier now, so it hits buildings a little softer, or one alone would knock a tower down.
        cost: 140, hp: 800, dmg: 40, cd: 2.2, speed: 34, radius: 22, pop: 3, tags: ['melee'], vsBuildings: 1.4 },
    ],
    buildings: {
      keep: { name: 'the Great Oak', desc: 'Your home. Many doors, all of them small.', projectile: 'acorn' },
      barracks: { name: 'Burrow', desc: 'Sends out a Hedgehog every 9 seconds, free.' },
      tower: { name: 'Owl Roost', desc: 'Owls drop acorns on anyone who comes near.', projectile: 'acorn' },
      mine: { name: 'Acorn Hoard', desc: 'Gathers 2 more Acorns a second. Forgets where it put the rest.' },
      wall: { name: 'Bramble Ring', material: 'hedge', desc: 'Brambles around a zone you own. Enemies must break a gate to get in, and then the whole wall falls.',
        flavor: 'Free blackberries for friends. Break one gate and the brambles wander off.' },
      special: { name: 'Beehive', desc: 'Bees sting and slow every enemy near it.',
        flavor: 'The bees are on your side. Mostly.',
        cost: 160, hp: 750, traits: { bees: { range: 190, dps: 10, slow: 1, tick: 0.5 } } },
      special2: { name: 'Scarecrow', desc: 'Very sturdy. Enemies near it go for it first, unless they are busy fighting.',
        flavor: 'Stuffed with straw and very strong opinions.',
        cost: 130, hp: 1500, traits: { decoy: 250 } },
    },
    super: {
      id: 'overgrowth', name: 'Overgrowth', desc: 'Vines wrap enemy buildings in a circle. They do nothing for 12 seconds, and a keep for 6. Mines dig on.',
      flavor: 'The weeds won. They usually do.', cooldown: 150, radius: 240,
      duration: 12, keepDuration: 6,
    },
  },

  elementals: {
    name: 'Elementals', blurb: 'Odd, glowing, and apt to go boom.',
    currency: { name: 'Sparks', one: 'Spark' },
    palette: { primary: '#8b8f99', secondary: '#ff8a2b', accent: '#7fd3ff', dark: '#4a4d55', light: '#c9ccd3', storm: '#9b6bff' },
    static: {
      id: 'unstable', name: 'Unstable', desc: 'When one of your units falls, it bursts and hurts enemies near it.',
      // The spec's first pass was 18 and 30, then 12 and 20, then 5 and 8: the bursts won elementals 83% of their games.
      dmg: 3, radius: 50, strongDmg: 5, strongRadius: 65,
      upgrade: { name: 'Very Unstable', desc: 'Bursts hit harder and wider.', flavor: 'Handle with care. Handle with oven mitts.' },
    },
    action: {
      id: 'meteor', name: 'Meteor', desc: 'A moment later, a meteor lands at the cursor.', cooldown: 70, radius: 110,
      // The spec's first pass was 220 to 110 harm, every 55 seconds. It won most scripted games by itself.
      delay: 1.5, dmg: 100, edgeDmg: 50, buildingMult: 1.5, strongRadius: 150,   // then 150 to 75, then 120 to 60
      upgrade: { name: 'Bigger Meteor', desc: 'The meteor\'s blast is a third wider.', flavor: 'We ordered the large one.' },
    },
    skins: {
      conscript: { name: 'Pebble', desc: 'A small stone golem. Solid, mostly.' },
      archer: { name: 'Ember', desc: 'A fire sprite that throws fire.', projectile: 'fire' },
      veteran: { name: 'Crag', desc: 'A big old rock that has seen it all. Hits hard, and takes a lot of hitting.',
        flavor: 'Older than the mountains, with the dents to prove it.' },
      mage: { name: 'Wisp', desc: 'A floating light that throws hexes. Anyone hit may burn, slow down, hit softer, or turn into a frog.',
        flavor: 'It bobs. It glows. It hexes. Mostly it bobs.' },
      cavalry: { name: 'Gale', desc: 'A little whirlwind with eyes. Hard on archers and siege.', flavor: 'Nobody knows where it keeps its eyes.' },
      ram: { name: 'Boulder', desc: 'A round golem that rolls. Only head-butts buildings.', flavor: 'It rolls. It butts. It rolls again. It is very happy.' },
      catapult: { name: 'Lava Lobber', desc: 'A small volcano on legs. Lobs fire, mostly at buildings.', projectile: 'fire', flavor: 'Hot takes only. Leaves warm footprints.' },
    },
    specials: [
      { key: 'frostling', name: 'Frostling', desc: 'Throws ice. What it hits slows down for 2 seconds.',
        flavor: 'Cool, calm, and always has cold hands.',
        cost: 40, hp: 80, dmg: 13, cd: 1.2, range: 170, speed: 60, tags: ['ranged'], projectile: 'ice', vsBuildings: 0.3,   // was 75 and 8, then 45
        traits: { chill: 2 } },
      { key: 'magmabrute', name: 'Magma Brute', desc: 'Very hot. Enemies near it burn.',
        flavor: 'Gives warm hugs. Please do not hug it.',
        // Was 420 health: it won three staged fights in ten for its money, yet bots spent 5% on it.
        cost: 130, hp: 480, dmg: 20, cd: 1.4, speed: 50, radius: 17, pop: 2, tags: ['melee'], vsBuildings: 1,
        traits: { burnAura: { range: 60, seconds: 1 } } },
      { key: 'stormcaller', name: 'Stormcaller', desc: 'Its spark jumps to two more enemies.',
        flavor: 'Calls the storm. The storm answers, rudely.',
        cost: 75, hp: 85, dmg: 16, cd: 1.8, range: 200, speed: 58, tags: ['ranged'], projectile: 'spark',   // cost was 110, then 80
        traits: { chain: { jumps: 2, range: 90, falloff: 0.7 } } },
    ],
    buildings: {
      keep: { name: 'the Standing Stones', desc: 'Your home. They stand. They are stones. They throw fire.', projectile: 'fire' },
      barracks: { name: 'Summoning Ring', desc: 'Sends out a Pebble every 9 seconds, free.' },
      tower: { name: 'Flame Pillar', desc: 'A pillar of fire. Shoots fire. Consistent.', projectile: 'fire' },
      mine: { name: 'Spark Well', desc: 'Draws 2 more Sparks a second. Do not lick it.' },
      wall: { name: 'Ring of Rocks', material: 'rock', desc: 'Floating rocks around a zone you own. Enemies must break a gate to get in, and then the whole wall falls.',
        flavor: 'The rocks hum. Break one gate and they all forget the tune and drop.' },
      special: { name: 'Storm Spire', desc: 'Zaps enemies. The spark jumps to three more.',
        flavor: 'A lightning rod that fights back.',
        cost: 190, hp: 850, shoots: { dmg: 26, cd: 1.6, range: 260, projectile: 'spark' },
        traits: { chain: { jumps: 3, range: 90, falloff: 0.7 } } },
      special2: { name: 'Humming Crystal', desc: 'Your action and your super come back 25% sooner. One is plenty.',
        flavor: 'It hums one note. It is a very good note.',
        cost: 160, hp: 800, traits: { quicken: 0.25 } },
    },
    super: {
      id: 'shock', name: 'Static Shock', desc: 'Every enemy unit on the map gets a jolt and is stunned for 2 seconds.',
      flavor: 'Somebody shuffled across the carpet in socks.', cooldown: 170, radius: 0,
      // dmg was 30: half an archer's health, on every enemy on the map. The stun is the point. Then 20, and
      // elementals won 46% of their games: 25.
      dmg: 25, stun: 2,
    },
  },

  // The three newest factions. Their numbers have had one balance pass, with bots in both seats.
  nutria: {
    name: 'Nutria Tamers', blurb: 'Swampy, toothy, and there are always more of them.',
    currency: { name: 'Carrots', one: 'Carrot' },
    palette: { primary: '#8a5b3b', secondary: '#5b9ca3', accent: '#ff8b1f', dark: '#5e4129', light: '#c09a72' },
    static: {
      id: 'gnaw', name: 'Orange Teeth', desc: 'Your units do 25% more harm to buildings.',
      buildings: 0.25, strongBuildings: 0.45,
      upgrade: { name: 'Oranger Teeth', desc: 'Your units do 45% more harm to buildings.', flavor: 'Nobody brushes them. Nobody dares.' },
    },
    action: {
      id: 'swarm', name: 'Nutria Swarm', desc: 'Nine wild nutria pop up at the cursor, bite for 10 seconds, and wander off.',
      cooldown: 45, radius: 0,
      count: 9, strongCount: 12, life: 10, unit: 'nutria',   // count was 8: nutria won a quarter of their games
      upgrade: { name: 'Bigger Swarm', desc: 'Nutria Swarm brings twelve wild nutria, not nine.', flavor: 'Somebody left the pond gate open again.' },
    },
    skins: {
      conscript: { name: 'Swamp Hand', desc: 'A pole, a pair of waders, and a nutria that follows him home.' },
      archer: { name: 'Mud Slinger', desc: 'Flings mud. Never runs out.', projectile: 'mud' },
      veteran: { name: 'Head Tamer', desc: 'Tames the biggest nutria in the pond. Hits hard, and takes a lot of hitting.',
        flavor: 'Has a whistle for every nutria. They ignore all of them.' },
      mage: { name: 'Bog Witch', desc: 'Throws hexes from the bog. Anyone hit may burn, slow down, hit softer, or turn into a frog.',
        flavor: 'She says the frogs were always frogs. The frogs say otherwise.' },
      cavalry: { name: 'Nutria Rider', desc: 'Rides a very large nutria. Hard on archers and siege.', flavor: 'The saddle has teeth marks. So does the rider.' },
      ram: { name: 'Gnaw Gang', desc: 'A gang of nutria who chew through doors. Only hits buildings.', flavor: 'They are not in it for the door. They are in it for the chewing.' },
      catapult: { name: 'Turnip Tosser', desc: 'A big spoon on a stump. Tosses turnips, mostly at buildings.', projectile: 'turnip', flavor: 'Nobody wanted the turnips anyway.' },
    },
    specials: [
      // Was 60, 90 health, and 8 harm every 2.4 seconds: a few in a big party lost every matchup
      // (balance.mjs units). A net holds a unit still, but not its arms.
      { key: 'wrangler', name: 'Wrangler', desc: 'Throws a net. What it hits is stuck for 1.5 seconds.',
        flavor: 'Can rope a nutria in the dark. Has done it twice by mistake.',
        cost: 40, hp: 100, dmg: 15, cd: 1.5, range: 160, speed: 58, tags: ['ranged'], projectile: 'net', vsBuildings: 0.3, traits: { net: 1.5 } },
      // Was 110, 300 health, and 14 harm, with a Pup every 8 seconds: she won one matchup in twenty.
      { key: 'mama', name: 'Mama Nutria', desc: 'A big mother nutria. A Pup hops out every 6 seconds, up to three at a time.',
        flavor: 'She has told them to stay close. They have not listened once.',
        cost: 100, hp: 340, dmg: 16, cd: 1.2, speed: 50, radius: 17, pop: 2, tags: ['melee'],
        traits: { litter: { unit: 'pup', every: 6, max: 3 } } },
      // Was 140, and 16 harm: a fifth of its matchups. Its mending helps others, not its own fight.
      { key: 'capybara', name: 'Capybara', desc: 'Very calm. Friends near it mend 6 health a second.',
        flavor: 'Everyone likes the capybara. The capybara likes everyone.',
        cost: 125, hp: 520, dmg: 22, cd: 1.6, speed: 44, radius: 20, pop: 3, tags: ['melee'], traits: { mendAura: { range: 120, rate: 6 } } },
    ],
    extras: [
      // The swarm's nutria, and the Nutria Hutch's guards.
      { key: 'nutria', name: 'Wild Nutria', desc: 'Bites whatever comes near. Wanders off when it gets bored.',
        cost: 0, hp: 40, dmg: 7, cd: 0.6, speed: 90, radius: 9, pop: 0, tags: ['melee', 'summon'], vsBuildings: 0.2, buyable: false },
      // Mama's.
      { key: 'pup', name: 'Pup', desc: 'Small, quick, and fresh out of the pond.',
        cost: 0, hp: 30, dmg: 5, cd: 0.6, speed: 85, radius: 8, pop: 0, tags: ['melee', 'summon'], buyable: false },
    ],
    buildings: {
      keep: { name: 'the Big Lodge', desc: 'Your home. Sticks, mud, and a back door to the pond. It throws mud.', projectile: 'mud' },
      barracks: { name: 'Bait Shack', desc: 'Sends out a Swamp Hand every 9 seconds, free.' },
      tower: { name: 'Mud Tower', desc: 'A tall heap of mud. Flings mud at anyone who comes near.', projectile: 'mud' },
      mine: { name: 'Carrot Patch', desc: 'Grows 2 more Carrots a second. Some get eaten on the way.' },
      wall: { name: 'Reed Fence', material: 'reed', desc: 'Bundled reeds around a zone you own. Enemies must break a gate to get in, and then the whole wall falls.',
        flavor: 'The nutria have been asked not to eat it. Break one gate and the rest flop over.' },
      special: { name: 'Nutria Hutch', desc: 'Keeps four nutria on guard round it. A new one hops out 6 seconds after one goes home.',
        flavor: 'Room and board for nutria. Mostly board.',
        cost: 160, hp: 850, traits: { guards: { unit: 'nutria', count: 4, every: 6, range: 200 } } },
      special2: { name: 'Mud Wallow', desc: 'Enemies near it slog through the mud and walk slower.',
        flavor: 'The finest mud in the swamp. Please wipe your feet.',
        cost: 140, hp: 800, traits: { mire: { range: 280, seconds: 0.6 } } },
    },
    super: {
      id: 'chew', name: 'The Big Chew', desc: 'For 15 seconds, your units do four times the harm to buildings.',
      flavor: 'Every tooth in the swamp, all at once.', cooldown: 150, radius: 0,
      duration: 15, mult: 4,   // were 12 and 3: a bot that always took its card won two games in five
    },
  },

  werewolves: {
    name: 'Werewolves', blurb: 'Polite by day. Hungry by night. Good dogs, mostly.',
    currency: { name: 'Biscuits', one: 'Biscuit' },
    palette: { primary: '#6b7a8f', secondary: '#efe6d2', accent: '#f2d15c', dark: '#3e4756', light: '#b4bfcd' },
    static: {
      id: 'snack', name: 'Midnight Snack', desc: 'Your units heal by 20% of the harm their blows do.',
      // were 0.15 and 0.25: only blows count, and a Scruff got back 1.5 a second. Then 0.25 and 0.4, and
      // with the leans that came with them, werewolves won 56% of their games against normal bots.
      share: 0.2, strongShare: 0.35,
      upgrade: { name: 'Second Helpings', desc: 'Your units heal by 35% of the harm their blows do.', flavor: 'There is always room for more. That is the rule.' },
    },
    action: {
      id: 'howl', name: 'Howl', desc: 'A great howl. Enemies in a circle run away from it for 3 seconds.', cooldown: 45, radius: 150,
      duration: 3, strongDuration: 4.5,
      upgrade: { name: 'Louder Howl', desc: 'Howl sends enemies running for 4.5 seconds.', flavor: 'The neighbors wrote a letter. It was very polite.' },
    },
    skins: {
      conscript: { name: 'Scruff', desc: 'Scruffy, eager, and very good at fetching.' },
      archer: { name: 'Stick Flinger', desc: 'Throws sticks. Hopes you throw them back.', projectile: 'stick' },
      veteran: { name: 'Graymuzzle', desc: 'An old wolf with a gray muzzle. Hits hard, and takes a lot of hitting.',
        flavor: 'Has chased every cart in the county. Caught one, once.' },
      mage: { name: 'Moon Gazer', desc: 'Howls hexes at the moon. Anyone hit may burn, slow down, hit softer, or turn into a frog.',
        flavor: 'Stares at the moon all night. Says it stares back.' },
      cavalry: { name: 'Night Runner', desc: 'Runs on all fours, very fast. Hard on archers and siege.', flavor: 'Chases anything with wheels. Brings back the wheels.' },
      ram: { name: 'Door Knocker', desc: 'Knocks very politely, with its whole head. Only hits buildings.', flavor: 'It knocks, it waits a moment, and then it lets itself in.' },
      catapult: { name: 'Howlitzer', desc: 'A howl in a barrel. Blows great puffs of air, mostly at buildings.', projectile: 'puff', boom: 'puff', flavor: 'Do not stand in front of it. Do not stand behind it either.' },
    },
    specials: [
      { key: 'alpha', name: 'Alpha', desc: 'Leads the pack. Your other units near it hit 20% harder.',
        flavor: 'Gets the best spot on the couch. Nobody argues.',
        cost: 120, hp: 360, dmg: 22, cd: 1.1, speed: 62, radius: 16, pop: 2, tags: ['melee'], traits: { packAura: { range: 150, dmg: 0.2 } } },
      { key: 'sheep', name: 'Wolf in Sheep\'s Clothing', desc: 'Nobody notices it till its first bite, or till it gets hurt.',
        flavor: 'Says baa. Says it a little too loud.',
        cost: 70, hp: 150, dmg: 26, cd: 1.0, speed: 70, tags: ['melee'], traits: { sneaky: true } },
      { key: 'bigbad', name: 'Big Bad', desc: 'Huffs, puffs, and blows over everything near what it hits. Hard on buildings.',
        flavor: 'Has never met a house it liked. Straw, sticks, or bricks.',
        // dmg was 22: once Midnight Snack fed more, it beat nearly everything for its money. Then 20, and
        // it still won nine staged fights in ten.
        cost: 150, hp: 420, dmg: 17, cd: 2.2, range: 120, speed: 46, radius: 20, pop: 3, tags: ['ranged'], projectile: 'puff', vsBuildings: 1.5,
        traits: { splash: 55, boom: 'puff' } },
    ],
    buildings: {
      keep: { name: 'the Creaky Manor', desc: 'Your home. It creaks, it howls, and it throws sticks.', projectile: 'stick' },
      barracks: { name: 'Kennel Club', desc: 'Sends out a Scruff every 9 seconds, free.' },
      tower: { name: 'Howling Post', desc: 'A wolf on a post, throwing sticks at anyone who comes near.', projectile: 'stick' },
      mine: { name: 'Biscuit Bakery', desc: 'Bakes 2 more Biscuits a second. It smells wonderful.' },
      wall: { name: 'Picket Fence', material: 'picket', desc: 'A white picket fence around a zone you own. Enemies must break a gate to get in, and then the whole wall falls.',
        flavor: 'Very neat, and only a little chewed. Break one gate and the rest lie down for a nap.' },
      special: { name: 'Moon Dial', desc: 'Your units near it hit 20% harder. It does not add to an Alpha, or to another dial.',
        flavor: 'It tells the time by the moon. It is always night o\'clock.',
        cost: 170, hp: 850, traits: { moonlight: { range: 300, dmg: 0.2 } } },
      special2: { name: 'Dog Groomer', desc: 'Your units walk 12% faster, fresh from a bath. One is plenty.',
        flavor: 'A shampoo, a blow-dry, and a little bow. Nobody mentions the bow.',
        cost: 150, hp: 800, traits: { groom: 0.12 } },
    },
    super: {
      id: 'moon', name: 'Full Moon', desc: 'For 15 seconds, all your units hit 50% harder, walk 30% faster, and heal twice as much from bites.',
      flavor: 'Everybody out. Nobody is sleeping tonight.', cooldown: 160, radius: 0,
      duration: 15, dmg: 0.5, speed: 0.3, snack: 2,
    },
  },

  mythical: {
    name: 'Mythical Creatures', blurb: 'Rare, shiny, and not supposed to exist.',
    currency: { name: 'Wishes', one: 'Wish' },
    palette: { primary: '#bea9e3', secondary: '#fdfbff', accent: '#f2c94c', dark: '#5f4f8c', light: '#ddd0f2' },
    static: {
      id: 'believe', name: 'Hard to Believe', desc: '12% of blows and shots go right through your units.',
      chance: 0.12, strongChance: 0.2,
      upgrade: { name: 'Even Harder to Believe', desc: '20% of blows and shots go right through your units.', flavor: 'Some people say they saw nothing at all.' },
    },
    action: {
      id: 'rainbow', name: 'Rainbow', desc: 'For 5 seconds, friends under it mend 14 health a second, and enemies under it hit softer.',
      cooldown: 50, radius: 140,
      duration: 5, strongDuration: 8, mend: 14, dazzle: 0.6,   // dazzle: how long enemies stay dazzled (weak) once out from under it
      upgrade: { name: 'Double Rainbow', desc: 'Rainbow lasts 8 seconds.', flavor: 'All the way across the sky. Nobody knows what it means.' },
    },
    skins: {
      conscript: { name: 'Gnome', desc: 'A tall hat, a short temper, and a little spade.' },
      archer: { name: 'Pixie', desc: 'Throws glitter. It gets everywhere.', projectile: 'glitter' },
      veteran: { name: 'Bigfoot', desc: 'Very big feet, and nobody has a clear picture of him. Hits hard, and takes a lot of hitting.',
        flavor: 'Every photo of him is blurry. He is a little hurt by it.' },
      mage: { name: 'Fairy Godmother', desc: 'Waves a wand. Anyone hit may burn, slow down, hit softer, or turn into a frog.',
        flavor: 'She meant to make a coach. It is a frog again.' },
      cavalry: { name: 'Unicorn', desc: 'Sparkly, proud, and pointy. Hard on archers and siege.', flavor: 'The horn is for show. The kicking is not.' },
      ram: { name: 'Minotaur', desc: 'Half bull, and all headache. Only hits buildings.', flavor: 'Got lost in a maze once. Now he goes through the walls.' },
      catapult: { name: 'Cyclops', desc: 'One eye, and big rocks. Throws them mostly at buildings.', projectile: 'rock', flavor: 'His aim is fine. His depth perception is not.' },
    },
    specials: [
      // At 110 health and 13 harm it won 4% of its staged fights (balance.mjs units), and bots never
      // bought it, second go and all. Now it wins about half, and the bots rate it as a Pixie.
      { key: 'phoenix', name: 'Phoenix', desc: 'Throws fire. The first time it is beaten, it comes straight back with 60% of its health.',
        flavor: 'It finds the whole thing very dramatic. So does everyone else.',
        cost: 90, hp: 150, dmg: 20, cd: 1.3, range: 170, speed: 58, tags: ['ranged'], projectile: 'fire', vsBuildings: 0.3, traits: { reborn: 0.6 } },
      { key: 'griffin', name: 'Griffin', desc: 'Half eagle, half lion. Flies over walls and buildings.',
        flavor: 'Will not say which half is in charge.',
        // Was 110, and 240 health: it lost nine matchups in ten for its money, wings and all.
        cost: 90, hp: 300, dmg: 20, cd: 1.0, speed: 95, radius: 15, pop: 2, tags: ['melee'], traits: { flies: true } },
      { key: 'dragon', name: 'Baby Dragon', desc: 'Breathes fire on everything near what it hits. What it hits burns for 2 seconds.',
        flavor: 'Still learning. Mostly it sneezes.',
        // Was 130, and 16 harm: with its fire on all near, it beat nearly everything for its money. Then
        // 145 and 12, and it still won nine staged fights in ten, and mythical three hard games in five.
        cost: 150, hp: 300, dmg: 11, cd: 1.6, range: 110, speed: 54, radius: 16, pop: 2, tags: ['ranged'], projectile: 'fire', vsBuildings: 0.8,
        traits: { splash: 40, ignite: 2 } },
    ],
    buildings: {
      keep: { name: 'the Storybook Castle', desc: 'Your home. Turrets, a moat full of swans, and it throws glitter.', projectile: 'glitter' },
      barracks: { name: 'Fairy Ring', desc: 'Sends out a Gnome every 9 seconds, free.' },
      tower: { name: 'Cloud Perch', desc: 'A pixie on a cloud, throwing glitter at anyone who comes near.', projectile: 'glitter' },
      mine: { name: 'Rainbow\'s End', desc: 'Finds 2 more Wishes a second, in a pot.' },
      wall: { name: 'Storybook Wall', material: 'storybook', desc: 'A wall out of a storybook, around a zone you own. Enemies must break a gate to get in, and then the whole wall falls.',
        flavor: 'Break one gate and the whole wall closes like a book.' },
      special: { name: 'Wishing Well', desc: 'Friends near it mend 6 health a second. It also earns 2 Wishes a second.',
        flavor: 'Toss in a coin. It keeps the coin.',
        cost: 180, hp: 800, traits: { income: 2, healAura: { range: 180, rate: 6 } } },
      special2: { name: 'Sphinx', desc: 'Every 8 seconds it asks a riddle, and enemies near it stop to think for 1.5 seconds.',
        flavor: 'Nobody has ever got one right. It does not mind.',
        cost: 160, hp: 900, traits: { riddle: { range: 200, every: 8, stun: 1.5 } } },
    },
    super: {
      id: 'mom', name: 'Call Mom', desc: 'A very large dragon flies from your keep over the cursor, scorching every enemy below.',
      flavor: 'She was only passing by. She brought snacks.', cooldown: 170, radius: 0,
      // She flies `beyond` past the cursor, but no farther than `length` in all, at `speed` a second.
      // Every enemy unit within `reach` of her is scorched once (dmg, as a blast, and it burns for
      // `burn` seconds), and every enemy building takes buildingDmg (a keep, keepShare of it).
      // length was 1800: she could reach no enemy keep from home, on any map (they are 2600 to 3060
      // off). Now she gets two thirds of the way across the widest map. Her harm is as it was: a bot
      // that always took her card won a little over half its games, and a keep takes 70 a flight.
      speed: 450, beyond: 500, length: 3000, reach: 90, dmg: 80, burn: 3, buildingDmg: 140, keepShare: 0.5,
    },
  },
};

// ------------------------------------------------------------------------------------------------
// Building the factions from the specs above.
// ------------------------------------------------------------------------------------------------

const round1 = (n) => Math.round(n * 10) / 10;
const SPECIAL_UNLOCKS = ['u_special1', 'u_special2', 'u_special3'];

function makeFaction(id, spec) {
  const lean = LEANINGS[id] || {};
  const units = {};
  for (const key of UNIT_KEYS) {
    const base = COMMON[key];
    const skin = spec.skins[key];
    const by = (lean.by && lean.by[key]) || {};
    units[key] = {
      key, base: key, name: skin.name, desc: skin.desc, flavor: skin.flavor || '',
      cost: base.cost,
      hp: Math.round(base.hp * (lean.hp || 1) * (by.hp || 1)),
      dmg: round1(base.dmg * (lean.dmg || 1) * (by.dmg || 1)),
      cd: base.cd, range: base.range,
      speed: round1(base.speed * (lean.speed || 1) * (by.speed || 1)),
      radius: base.radius, pop: base.pop, tags: [...base.tags],
      projectile: base.range > 0 ? (skin.projectile || base.projectile || 'arrow') : null,
      unlock: base.unlock || null, buyable: true,
      vsBuildings: base.vsBuildings, traits: structuredClone(base.traits),
    };
    if (skin.boom) units[key].traits.boom = skin.boom;
  }
  const specialKeys = [];
  spec.specials.forEach((s, i) => {
    units[s.key] = makeSpecial(s, SPECIAL_UNLOCKS[i]);
    specialKeys.push(s.key);
  });
  for (const s of spec.extras || []) units[s.key] = makeSpecial(s, null);

  const buildings = {};
  const k = RULES.keep;
  const kb = spec.buildings.keep;
  buildings.keep = {
    kind: 'keep', name: kb.name, desc: kb.desc, cost: 0, hp: k.hp, radius: k.radius, unlock: null,
    shoots: { dmg: k.dmg, cd: k.cd, range: k.range, projectile: kb.projectile || 'arrow' }, traits: {},
  };
  for (const kind of ['barracks', 'tower', 'mine']) {
    const base = COMMON_BUILDINGS[kind];
    const skin = spec.buildings[kind];
    buildings[kind] = {
      kind, name: skin.name, desc: skin.desc, cost: base.cost, hp: base.hp, radius: RULES.buildingRadius, unlock: null,
      shoots: base.shoots ? { ...base.shoots, projectile: skin.projectile || 'arrow' } : null,
      income: base.income || 0,
      train: base.train ? { ...base.train } : null,
      traits: {},
    };
  }
  // The wall: its gates are buildings of this kind, one where each road crosses the ring.
  const wb = spec.buildings.wall, wc = COMMON_BUILDINGS.wall;
  buildings.wall = {
    kind: 'wall', name: wb.name, desc: wb.desc, flavor: wb.flavor || '', material: wb.material,
    cost: wc.cost, hp: wc.hp, radius: RULES.wall.gateRadius, unlock: wc.unlock,
    shoots: null, income: 0, train: null, traits: {},
  };
  // The two special buildings, each with its own card.
  for (const [kind, unlock] of [['special', 'u_building'], ['special2', 'u_building2']]) {
    const sb = spec.buildings[kind];
    buildings[kind] = {
      kind, name: sb.name, desc: sb.desc, flavor: sb.flavor || '', cost: sb.cost, hp: sb.hp, radius: RULES.buildingRadius,
      unlock, shoots: sb.shoots ? { ...sb.shoots } : null, income: 0, train: null, traits: structuredClone(sb.traits || {}),
    };
  }

  return {
    id, name: spec.name, blurb: spec.blurb,
    currency: { ...spec.currency },
    palette: { ...spec.palette },
    static: structuredClone(spec.static),
    action: structuredClone(spec.action),
    super: structuredClone(spec.super),
    unitOrder: [...UNIT_KEYS, ...specialKeys],
    buildingOrder: ['barracks', 'tower', 'mine', 'wall', 'special', 'special2'],
    units, buildings,
  };
}

function makeSpecial(s, unlock) {
  const d = SPECIAL_DEFAULTS;
  const range = s.range ?? d.range;
  return {
    key: s.key, base: null, name: s.name, desc: s.desc, flavor: s.flavor || '',
    cost: s.cost, hp: s.hp, dmg: s.dmg ?? d.dmg, cd: s.cd ?? d.cd, range,
    speed: s.speed ?? d.speed, radius: s.radius ?? d.radius, pop: s.pop ?? d.pop,
    tags: [...(s.tags || [range > 0 ? 'ranged' : 'melee'])],
    projectile: range > 0 ? (s.projectile || 'arrow') : null,
    unlock, buyable: s.buyable ?? true,
    vsBuildings: s.vsBuildings ?? d.vsBuildings,
    traits: structuredClone(s.traits || d.traits),
  };
}

export const FACTIONS = Object.fromEntries(FACTION_ORDER.map((id) => [id, makeFaction(id, SPECS[id])]));

// ------------------------------------------------------------------------------------------------
// Upgrade cards. After each round every player is offered three and takes one.
//
// An unlock card opens up the unit or building in the player's faction whose `unlock` names it,
// so its words come from that unit or building. s_static and s_action take their words from the
// faction's static and action. Boosts carry their own words, and the numbers they change.
// The super card (kind 'super') unlocks the faction's super, and takes its words from it. It is
// card 1 for everyone without it after round RULES.superRound, and after every round from then
// till it is taken. It is never offered before.
// ------------------------------------------------------------------------------------------------

export const UPGRADES = {
  u_veteran: { id: 'u_veteran', kind: 'unlock', max: 1 },
  u_mage: { id: 'u_mage', kind: 'unlock', max: 1 },
  u_cavalry: { id: 'u_cavalry', kind: 'unlock', max: 1 },
  u_ram: { id: 'u_ram', kind: 'unlock', max: 1 },
  u_catapult: { id: 'u_catapult', kind: 'unlock', max: 1 },
  u_special1: { id: 'u_special1', kind: 'unlock', max: 1 },
  u_special2: { id: 'u_special2', kind: 'unlock', max: 1 },
  u_special3: { id: 'u_special3', kind: 'unlock', max: 1 },
  u_building: { id: 'u_building', kind: 'unlock', max: 1 },
  u_building2: { id: 'u_building2', kind: 'unlock', max: 1 },
  u_super: { id: 'u_super', kind: 'super', max: 1 },

  b_blades: { id: 'b_blades', kind: 'boost', max: 3, amount: 0.15, name: 'Sharper Stuff',
    desc: 'Your units do 15% more harm.', flavor: 'Someone finally found the whetstone.' },
  b_armor: { id: 'b_armor', kind: 'boost', max: 3, amount: 0.1, name: 'Thicker Stuff',   // amount was 0.15: the one card a bot did best to take
    desc: 'Your units have 10% more health.', flavor: 'Two sweaters under the armor. Mom insisted.' },
  b_boots: { id: 'b_boots', kind: 'boost', max: 2, amount: 0.1, name: 'Faster Boots',
    desc: 'Your units walk 10% faster.', flavor: 'Laces, at last.' },
  b_income: { id: 'b_income', kind: 'boost', max: 3, amount: 0.25, name: 'Deeper Pockets',
    desc: 'Everyone gets a little money every second. You get 25% more of it.', flavor: 'The money was in your other pants all along.' },
  b_mines: { id: 'b_mines', kind: 'boost', max: 2, amount: 0.3, name: 'Shinier Mines',
    desc: 'Mines dig 30% more.', flavor: 'Polished picks dig faster. That is science.' },
  b_towers: { id: 'b_towers', kind: 'boost', max: 2, amount: 0.2, name: 'Taller Towers',
    desc: 'Towers and the keep shoot 20% farther and harder.', flavor: 'The view is lovely. The arrows are less lovely.' },
  b_bricks: { id: 'b_bricks', kind: 'boost', max: 2, amount: 0.25, name: 'Better Bricks',
    desc: 'Buildings have 25% more health. All of yours are fixed up, too.', flavor: 'Now with a second coat of paint.' },
  b_bunks: { id: 'b_bunks', kind: 'boost', max: 2, amount: 0.3, room: 2, name: 'Double Bunks',
    desc: 'Barracks train 30% faster, and can have 2 more troops out at once.', flavor: 'Top bunk is first come, first served.' },
  b_muster: { id: 'b_muster', kind: 'boost', max: 2, room: 5, name: 'Bigger Parties',   // room was 10, on a cap of 30
    desc: 'Room for 5 more units.', flavor: 'We bought a bigger tent.' },
  b_quick: { id: 'b_quick', kind: 'boost', max: 2, amount: 0.25, name: 'Quick Thinking',
    desc: 'Your action comes back 25% sooner.', flavor: 'Had a coffee. Had two.' },
  b_loot: { id: 'b_loot', kind: 'boost', max: 1, amount: 0.5, name: 'Sticky Fingers',
    desc: '50% more money for knocking a building down.', flavor: 'Finders keepers.' },
  b_bulk: { id: 'b_bulk', kind: 'boost', max: 2, amount: 0.1, name: 'Bulk Discount',
    desc: 'Units cost 10% less.', flavor: 'Buy nine, get one at a slightly lower price.' },
  s_static: { id: 's_static', kind: 'boost', max: 1, from: 'static' },
  s_action: { id: 's_action', kind: 'boost', max: 1, from: 'action' },
};

export const UPGRADE_ORDER = [
  'u_veteran', 'u_mage', 'u_cavalry', 'u_ram', 'u_catapult', 'u_special1', 'u_special2', 'u_special3', 'u_building', 'u_building2',
  'b_blades', 'b_armor', 'b_boots', 'b_income', 'b_mines', 'b_towers', 'b_bricks', 'b_bunks',
  'b_muster', 'b_quick', 'b_loot', 'b_bulk', 's_static', 's_action', 'u_super',
];

// ------------------------------------------------------------------------------------------------
// Bot levels. The rules read income, keepHp, keepDmg, couch.income, and bots.income; the bots read
// the rest.
//   income      the share of what a person would earn that a bot earns, with the same mines. It stays
//               the same however rich the people against it get.
//   keepHp, keepDmg  its keep's health and harm, as a share of the usual (left out: all of it)
//   couch       how it earns (income) and plays (plays) on the couch: a team map with two or more
//               people on one side, friend or foe, and a friend at its side (game.onCouch)
//   bots        how it plays (plays) in a game of bots alone (game.withPeople), and what it earns
//               (income) with no people against it (game.facesPeople): a Watch game, and a person's bot
//               friend. Bots playing bots are what the faction, team, and pacing probes measure, and the
//               factions were fair as they were: towers at home made orcs win one game in five.
//   think       seconds between a bot's decisions
//   partySize   how many units a bot likes in a party before it marches
//   buildRate   how keen it is to build, 0 to 1
//   actionUse   how keen it is to use its action when it could, 0 to 1
//   defend      how quickly it runs home when its keep is in trouble, 0 to 1
//   plays       what a level does that those five do not say: numbers laid over the behavior they
//               make (src/sim/bots.js, behaviour()). firstWave and waveGap are seconds. Walls are
//               off unless a level's plays turn them on:
//                 wallAfter   it walls its home zone once real trouble has come there this many times
//                             (0, the usual, never)
//                 wallRound   or from this round on, trouble or not (the usual: never)
//                 wallTowers  but only once the towers it wants at home are up (the usual: true)
//                 wallZones   it walls a zone it holds and has built in, too, with money to spare
//                             (the usual: false)
//                 wallStart   a home that started walled (the castle's) is walled again when it falls,
//                             trouble or not (the usual: false)
//                 gateHome    a gate of its home's wall knocked down to this share of its health is as
//                             bad as siege at the keep: waves on the road come home (the usual: 0, never)
//                 holdZones   party B goes to keep a zone of its own from enemies worth up to 1 / this
//                             of it (the usual: 0, never)
//                 wary        keeps its next wave home while an enemy on the far side of home from the
//                             one it is after has a wave on the way worth this share of it (the usual:
//                             0, never). Only the piggy's middle seat has enemies on both sides.
//               Cheap tricks have answers, off unless a level's plays turn them on:
//                 punishBuy   with a target digging mine after mine (punishMines, 3) and next to nobody
//                             to guard them (punish's sums), early on, it buys this many for its next
//                             wave before it digs or builds more itself, and sends them at the mines,
//                             the farthest from the keep first (the usual: 0, never)
//                 floodTowers one more tower at home for every this many barracks its target has past
//                             the first two (the usual: 0, never)
//                 holdHome    keeps its waves home while a crowd at its target's home, or on its way
//                             here, is worth this many times its own whole army, and holdMin (400) at
//                             least: they would only be eaten one by one on the road (the usual: 0)
//                 holdBuy     and meanwhile buys units before anything that digs or builds, once two
//                             mines are up (the usual: false)
//                 fallBack    meets a crowd worth more than this many times all it could bring beside
//                             the keep, where the keep and the towers fight too, not out by a mine
//                             (the usual: 0, never)
//               Barracks: barracksAt (seconds before the first), barracksEvery (seconds between the
//               next ones; the usual: 260 / buildRate), maxBarracks, and barracksFirst: with this many
//               mines up, a barracks it wants comes before the next mine (the usual: never). A
//               barracks' troops are free, so for a bot paid a share they are worth more than a mine.
//               Dungeons are off unless a level's plays turn them on (src/sim/bots.js, 6b):
//                 delve       the chance a think looks at the dungeons at all (the usual: 0, never)
//                 delveFull   how full a wave must be to go in, as a share of the wave it waits for (1)
//                 delveSpare  the share of its party's health its sums want left once the monster is
//                             beaten (0.5)
//                 delveGuess  how far off its sums are: the monster looks 1 - this to 1 + this as
//                             tough as it is (0)
//                 delveGather gathers its party short of the door, to go in all together (true)
//                 delveTime   sets off for a shut door so as to get there as it opens (false)
//                 pounce      waits at a door an enemy is busy in, for whoever comes out (false)
//                 delveWait   seconds a party at a door waits for it to open before it goes on (25)
//
// Measured against scripted people (tools/strategies.mjs, the styles and couch probes): a small
// child should usually beat easy, a first-time parent should win about half the time against
// normal, and hard should take a good player. Bots that earned as much as people beat them all:
// a bot never forgets, so every level is paid less. Normal and hard used to keep up with a player
// who got rich, with more mines, more barracks, or a big crowd at home, but players did not like
// it, so it was taken out: now every bot earns a set share, whatever the people against it do.
// Nothing was paid more to make up for it (asked, the family said they would rather normal and
// hard were easier than paid more). So what makes up for it is how they play, with the same money:
// barracks sooner, a crowd met beside the keep, and the answers to cheap tricks above. Normal and
// hard are easier than they were. And a bot that only digs at first has nothing at home when a
// crowd comes early: so normal and hard put up towers where the roads come in, and come to a
// friend's keep with a crowd at it. Later the family found even hard no great challenge, and asked
// for hard's share to go up a little: 0.85, from 0.8. No level earns more than a person does, and
// none ever should.
// ------------------------------------------------------------------------------------------------

export const DIFFICULTY = {
  // Easy's mistakes are the kind a child can punish: its first wave waits three and a half minutes
  // and the next ones come slowly, it keeps nobody at the gate, never gathers a big wave, builds no
  // barracks, never buys defenders in a hurry, sits on spare money instead of building with it,
  // and is slow to notice trouble at home. Its keep is a little smaller and shoots a little softer,
  // so a child's small parties get somewhere. It seldom thinks of a dungeon, and when it does its
  // sums are rough: it may go with too few, and it walks straight in. It does not come to a friend's
  // keep, and it would rather visit a person its friends are not visiting: easy bots that all went
  // for the same person made the volcano's middle seat a child's worst place to sit. On the couch
  // (two people on a side)
  // it plays a little sharper: a parent and a child together are more than one easy bot can stand,
  // so there it guards its gate, puts a tower where the road comes in, buys defenders, spends what
  // it saves, and comes sooner.
  // The lobby shows a level's desc beside its button, so it says who the level is for first. It
  // says only what is true on the couch too: there easy guards its gate and comes sooner than
  // normal, so it no longer says it leaves the door open, or that it is slow to attack.
  // income was 0.65: once the dungeons came, the scripted child beat easy about half the time, and a
  // parent and a child together beat two easy bots on the couch about half the time, not four in five.
  easy: { id: 'easy', name: 'Easy', desc: 'For small children. It thinks slowly, earns less, and sends small parties.',
    income: 0.6, keepHp: 0.8, keepDmg: 0.75, think: 3, partySize: 6, buildRate: 0.3, actionUse: 0.3, defend: 0.3,
    plays: { firstWave: 210, waveGap: 75, hold: 0, push: false, maxBarracks: 0, defendBuy: 0, defendFull: 0, busyMarch: 0, rich: Infinity, noticeDelay: 15, help: 0, gang: -0.5,
      delve: 0.01, delveFull: 0.5, delveGuess: 0.6, delveGather: false },
    // couch.income was 0.6 (easy's own): a parent and a child together beat two easy bots only about
    // half the time.
    couch: { income: 0.55, plays: { firstWave: 150, waveGap: 50, hold: 2, maxBarracks: 1, defendBuy: 1, defendFull: 1, rich: 260, noticeDelay: 5, towers: 1 } } },
  // Normal gives a new player three minutes before its first wave, and two before its barracks. It
  // puts two towers where the roads come in, comes to a friend's keep with a crowd at it, visits
  // anyone digging a second mine with nobody to guard it, gathers big waves from round 2, and from
  // round 4 it sends everyone. Once its towers are up and real trouble has come home twice, or from
  // round 6 anyway, it walls its home zone. (Easy never walls: its door stays open for a child.) On
  // the castle it puts its wall back up when it falls, and calls its waves home once a gate is half
  // knocked down. Its party B keeps the zones it holds. A full wave waiting at home goes into a
  // dungeon when that is plainly worth it. (Keeping its waves home on the piggy's middle seat while
  // the other side came made that seat win 43% to 47% of its games: not normal's.)
  // Against people it earns a little over half of what a person earns (it was two thirds, before the
  // towers). Without its towers, a crowd sent to stand at its door in round 2 won nineteen games in
  // twenty: it had spent its money on mines, and had nothing at home. With nobody but bots against it
  // (a person's bot friend, say) it earns two thirds; in a game of bots alone it also plays as it did
  // before: no towers to start with, no running to a friend's keep, and none of the answers to cheap
  // tricks below.
  // Once it stopped keeping up with a rich person, the scripted parent beat it about two games in
  // three. Against people it now plays sharper, with the same money: it visits a greedy digger's
  // mines early (punishBuy), meets a barracks flood with towers (floodTowers), keeps its waves home
  // while a much bigger crowd waits at the target's home or comes this way (holdHome), meets a crowd
  // too big for it beside the keep (fallBack), and puts up barracks sooner, before a third mine
  // (barracksAt was 120, and one every 371 seconds, two at most). Buying units first while it kept
  // home (holdBuy) left it a poor second to a deathball, so it does not. Most cheap tricks still beat
  // it: they out-earn it two to one.
  normal: { id: 'normal', name: 'Normal', desc: 'For a grown-up\'s first game. It builds towers at home and helps its friends.',
    income: 0.55, think: 1.5, partySize: 7, buildRate: 0.7, actionUse: 0.7, defend: 0.7,
    plays: { firstWave: 180, barracksAt: 90, barracksEvery: 75, maxBarracks: 3, barracksFirst: 2, punish: 2, pushRound: 2, lateRound: 4,
      towers: 2, wallAfter: 2, wallRound: 6, wallStart: true, gateHome: 0.5, holdZones: 1.2, delve: 1,
      punishBuy: 6, floodTowers: 2, holdHome: 1.2, fallBack: 1 },
    bots: { income: 0.65, plays: { towers: 0, help: 0, barracksAt: 120, barracksEvery: null, maxBarracks: 2, barracksFirst: Infinity,
      punishBuy: 0, floodTowers: 0, holdHome: 0, fallBack: 0 } } },
  // Hard thinks fast, puts a tower where the road comes in, and gathers big waves from round 2. It
  // earns 0.85 of what a person earns. It was 0.8: the family played all three levels as a team,
  // and even hard was no great challenge, so they asked for a little more. A little is a lot here.
  // Scripted people against hard, 24 games each: the greedy digger won 17 at 0.8, 13 at 0.85 and
  // at 0.9, and 6 at 0.95. A normal bot's brain with a person's money won 15 at 0.8 and at 0.85,
  // 2 at 0.9, and 6 at 0.95. On a second seed, played at 0.8 and at 0.85 only, the greedy digger
  // won 18 and then 11, and that brain 19 and then 8: over both seeds, each won about three games
  // in four at 0.8, and about half at 0.85. At all of a person's money the greedy digger won 5 to
  // 7, that brain 3 or 4, and nobody else more than 3. A scripted parent and child together won 2
  // games of 48 against two hard bots at 0.8, and 1 of 48 at 0.85: the family is far better than
  // the scripts.
  // (What follows was measured at 0.8, but for the last word on the greedy digger and the flood.)
  // Once the bots stopped keeping up, a player who put a
  // mine on every spot first and then sent one huge army beat it every time, and a barracks flood,
  // a crowd kept home till it was 34, and a crowd at its door most of the time. Against people it
  // now answers cheap tricks as normal does, with the same money (punishBuy, floodTowers, holdHome,
  // fallBack), and puts up more barracks, before a fourth mine (barracksAt was 39, and one every 289
  // seconds, three at most; before a third mine, it sat at the cap with its wave held at a gate, and
  // the greedy digger beat it two games in five, the flood three in four). The greedy digger still
  // beat it about three games in four at 0.8, and beats it about half the time at 0.85; the flood
  // beats it one game in three. In a
  // game of bots alone it puts up no tower to start with, does not run to a friend's keep, and does
  // none of those; the rest of its plays still hold there. Its knobs make
  // a skill of 0.9 exactly, where all-in (party B joining a big push when money is no object) would
  // only just switch on: it was measured without it, so its plays say so (turning it on needs the
  // people probes run again). It walls its home zone the first time trouble comes, towers or not,
  // or from round 4 anyway, and then a zone it holds and has built in. It plays the castle and the
  // dungeons as normal does, and more: a gate a fifth knocked down calls its waves home, it times its
  // trips to a door about to open, waits at a door an enemy is busy in for whoever comes out, and on
  // the piggy's middle seat keeps its next wave home while the side it is not after comes calling.
  hard: { id: 'hard', name: 'Hard', desc: 'For someone who has played before. It thinks fast and misses very little.',
    income: 0.85, think: 0.6, partySize: 9, buildRate: 0.9, actionUse: 0.9, defend: 0.9,
    plays: { punish: 2, pushRound: 2, lateRound: 4, towers: 1, allIn: false, wallAfter: 1, wallRound: 4, wallTowers: false, wallZones: true,
      wallStart: true, gateHome: 0.8, wary: 0.5, holdZones: 1.2, delve: 1, delveSpare: 0.35, delveTime: true, pounce: true,
      barracksAt: 60, barracksEvery: 60, maxBarracks: 4, barracksFirst: 3, punishBuy: 6, floodTowers: 2, holdHome: 1.2, fallBack: 1 },
    bots: { plays: { towers: 0, help: 0, barracksAt: 35 / 0.9, barracksEvery: null, maxBarracks: 3, barracksFirst: Infinity,
      punishBuy: 0, floodTowers: 0, holdHome: 0, fallBack: 0 } } },
};
export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard'];
