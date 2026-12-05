// Every number and name in the rules. If a player can tune it or read it, it lives here.
// The rules (game.js and friends) read this file and never keep numbers of their own.
//
// What is in here:
//   RULES           the tunable numbers of section 3: money, rounds, units, buildings, zones
//   PLAYER_COLORS   the six player colors
//   PARTIES         the three war parties, B, Y, and X
//   PROJECTILES     how fast each kind of shot flies, and how high it arcs
//   FACTIONS        the six factions, with every unit and building, final numbers included
//   FACTION_ORDER   the six faction ids, in menu order
//   UNIT_KEYS       the five common unit keys
//   UPGRADES        the upgrade cards, and UPGRADE_ORDER, the order to list them in
//   DIFFICULTY      the three bot levels

export const RULES = {
  // Rounds
  rounds: 10,              // rounds in a game
  roundTime: 120,          // seconds of fighting in a round
  pickTime: 30,            // seconds a human has to pick an upgrade
  botPickWait: 0.5,        // a bot that has not picked by itself after this long gets its first card
  offerCount: 3,           // cards on offer after each round
  secondUnlockChance: 0.5, // the odds that card 2 is an unlock, when one is left

  // Money
  startGold: 200,
  idleIncome: 4,           // a second, for everyone
  mineIncome: 2,           // a second, for each finished mine
  exileIncome: 0.6,        // idle income while sleeping on a friend's couch
  bountyShare: 0.5,        // of a building's base cost, to whoever knocks it down
  keepBounty: 300,         // for knocking down a keep

  // War parties
  popCap: 30,              // units in all reserves and all parties on the map
  reserveMax: 12,          // units waiting in one party's reserve
  musterGap: 0.35,         // seconds between units stepping out of the gate

  // Keeps
  keep: { hp: 2600, radius: 80, dmg: 16, cd: 1.0, range: 250 },

  // Building
  buildTime: 4,            // seconds from first brick to done
  buildStartHp: 0.3,       // a new building starts at this much of its health
  buildingRadius: 40,
  costStep: { barracks: 30, tower: 20, mine: 40, special: 50 },   // added to the cost for each one you already have
  barracks: { unit: 'conscript', every: 9, maxAlive: 6 },        // one free troop every 9 s, at most 6 alive

  // Zones
  captureTime: 5,          // seconds of standing in a zone to take it
  captureDrain: 1,         // how fast progress drains with nobody there, as a share of the capture rate
  zoneTick: 0.2,           // seconds between zone checks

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
  status: { slow: 0.6, hasteMove: 1.3, hasteAttack: 1.4, cheerAttack: 1.25, weak: 0.65, burn: 6, burnTick: 0.5 },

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
// of the distance. Sparks do not arc: lightning is in a hurry.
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
};

export const FACTION_ORDER = ['elves', 'dwarves', 'men', 'orcs', 'woodland', 'elementals'];
export const UNIT_KEYS = ['conscript', 'archer', 'cavalry', 'ram', 'catapult'];
export const BUILDING_KINDS = ['keep', 'barracks', 'tower', 'mine', 'special'];
export const BUILD_KINDS = ['barracks', 'tower', 'mine', 'special'];   // the ones a player can put on a spot

// ------------------------------------------------------------------------------------------------
// The five common units, before any faction leanings. Each faction gives them a name and a look.
//
// Unit fields, for every unit in every faction:
//   key, base (the common key it skins, or null for a special), name, desc (one short HUD line),
//   flavor (a silly line for its unlock card), cost, hp, dmg, cd (seconds between attacks),
//   range (0 is melee), speed, radius, pop, tags, projectile (a PROJECTILES kind, or null),
//   unlock (the upgrade id that unlocks it, or null if it starts unlocked), buyable,
//   vsBuildings (harm done to buildings, as a share), traits (what makes it special).
//
// Tags: 'melee' or 'ranged'; 'archer' (a bow, or near enough); 'mounted'; 'siege';
// 'support' (does not fight); 'summon' (cannot be bought).
//
// Traits the core rules already understand:
//   splash: 60              harm everything within 60 of where the blow or shot lands
//   minRange: 90            cannot hit anything closer than this
//   prefersBuildings: true  picks a building over a unit whenever it can see one
//   buildingsOnly: true     ignores units altogether
//   resist: { shot: 0.4 }   takes this share of harm of a kind: 'melee', 'shot', 'siege', 'magic', 'blast', 'burn',
//                           'sting' (bees), or 'root' (Tangle's squeeze)
//   bonus: { mounted: 2.2 } does this many times the harm to units with that tag
//   reach: 12               melee reach, on top of the usual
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
// Special buildings: healAura { range, rate }, income, discount, drums { range, speed, rate },
// bees { range, dps, slow, tick }, and chain (as above, for the Storm Spire's spark).
// ------------------------------------------------------------------------------------------------

const COMMON = {
  conscript: { cost: 25, hp: 100, dmg: 10, cd: 1.0, range: 0, speed: 62, radius: 12, pop: 1, tags: ['melee'], vsBuildings: 0.5, traits: {} },
  archer: { cost: 35, hp: 60, dmg: 9, cd: 1.3, range: 180, speed: 60, radius: 12, pop: 1, tags: ['ranged', 'archer'], vsBuildings: 0.3, traits: {} },
  cavalry: { cost: 60, hp: 150, dmg: 15, cd: 1.0, range: 0, speed: 112, radius: 15, pop: 2, tags: ['melee', 'mounted'], vsBuildings: 0.5, unlock: 'u_cavalry',
    traits: { bonus: { archer: 1.5, siege: 1.5 } } },
  ram: { cost: 80, hp: 380, dmg: 55, cd: 2.4, range: 0, speed: 40, radius: 18, pop: 2, tags: ['melee', 'siege'], vsBuildings: 1, unlock: 'u_ram',
    traits: { buildingsOnly: true, resist: { shot: 0.4 } } },
  catapult: { cost: 110, hp: 120, dmg: 40, cd: 4.0, range: 340, speed: 36, radius: 18, pop: 3, tags: ['ranged', 'siege'], vsBuildings: 2, unlock: 'u_catapult',
    traits: { splash: 60, minRange: 90, prefersBuildings: true } },
};

// Small faction leanings on the common units. `by` leans one unit further.
export const LEANINGS = {
  elves: { hp: 0.9, speed: 1.08 },
  dwarves: { hp: 1.15, speed: 0.9 },
  men: {},
  orcs: { dmg: 1.1, by: { archer: { dmg: 0.85 } } },
  woodland: { speed: 1.05 },   // was hp 0.95 too: they lost nearly every scripted game
  elementals: { dmg: 1.05, hp: 0.95 },
};

// What a special unit has when its own entry does not say.
const SPECIAL_DEFAULTS = { cd: 1.0, range: 0, speed: 58, radius: 12, pop: 1, dmg: 0, vsBuildings: 0.5, projectile: null, traits: {} };

const COMMON_BUILDINGS = {
  barracks: { cost: 100, hp: 550, unlock: null, train: RULES.barracks },
  tower: { cost: 120, hp: 450, unlock: null, shoots: { dmg: 14, cd: 0.9, range: 230 } },
  mine: { cost: 120, hp: 350, unlock: null, income: RULES.mineIncome },
};

// ------------------------------------------------------------------------------------------------
// The factions, as written. makeFaction below fills in the numbers.
// ------------------------------------------------------------------------------------------------

const SPECS = {
  elves: {
    name: 'Elves', blurb: 'Fast, far-sighted, and a bit fragile.',
    currency: { name: 'Moonpetals', one: 'Moonpetal' },
    palette: { primary: '#3f9b5a', secondary: '#d7dee3', accent: '#f0d77a', dark: '#1f5e36', light: '#b8e3a1' },
    static: {
      id: 'keen', name: 'Keen Eyes', desc: 'Archers, Longshots, and towers shoot 20% farther.',
      range: 0.2, strongRange: 0.35, affects: ['archer', 'longshot', 'tower'],
      upgrade: { name: 'Keener Eyes', desc: 'Archers, Longshots, and towers shoot 35% farther.', flavor: 'They can now read the enemy\'s shopping list.' },
    },
    action: {
      id: 'storm', name: 'Arrow Storm', desc: 'Arrows rain on a circle for 4 seconds.', cooldown: 45, radius: 130,
      duration: 4, strongDuration: 6, tick: 0.5, dmg: 12, buildingShare: 0.25,
      upgrade: { name: 'Longer Storm', desc: 'Arrow Storm lasts 6 seconds.', flavor: 'Bring an umbrella. Bring two.' },
    },
    skins: {
      conscript: { name: 'Glade Guard', desc: 'A spear, a leaf for a shield, and very good posture.' },
      archer: { name: 'Longbow', desc: 'Shoots far. Mentions it often.', projectile: 'arrow' },
      cavalry: { name: 'Stag Rider', desc: 'Fast, proud, and hard on archers and siege.', flavor: 'The stag does the steering. The rider does the waving.' },
      ram: { name: 'Root Ram', desc: 'A great log that walks on its own roots. Only hits buildings.', flavor: 'It used to be a tree. It still has feelings about doors.' },
      catapult: { name: 'Seed Slinger', desc: 'A bent sapling that flings seed pods, mostly at buildings.', projectile: 'pod', flavor: 'Each pod could grow a forest. It mostly grows bruises.' },
    },
    specials: [
      { key: 'bladedancer', name: 'Blade Dancer', desc: 'Quick blades. Dodges about a third of what comes at her.',
        flavor: 'She has never been hit. She has been mildly brushed.',
        cost: 70, hp: 120, dmg: 14, cd: 0.6, speed: 85, tags: ['melee'], traits: { dodge: 0.35 } },
      { key: 'longshot', name: 'Longshot', desc: 'Shoots very far, very hard, and not very often.',
        flavor: 'Can hit a gnat at a mile. Has never been asked to.',
        cost: 85, hp: 55, dmg: 34, cd: 2.6, range: 320, tags: ['ranged', 'archer'], projectile: 'arrow', vsBuildings: 0.3 },
      { key: 'treesinger', name: 'Treesinger', desc: 'Does not fight. Hums the most hurt friend near her back to health.',
        flavor: 'Knows every song a tree knows. There are four.',
        cost: 90, hp: 70, dmg: 0, speed: 58, tags: ['support'], vsBuildings: 0, traits: { healer: { range: 150, rate: 12, stay: 70 } } },
    ],
    buildings: {
      keep: { name: 'the Great Tree', desc: 'Your home. It is very old, and it shoots back.', projectile: 'arrow' },
      barracks: { name: 'Bower', desc: 'Sends out a Glade Guard every 9 seconds, free.' },
      tower: { name: 'Lookout Bough', desc: 'Elves in a tree, shooting anyone who comes near.', projectile: 'arrow' },
      mine: { name: 'Petal Garden', desc: 'Grows 2 more Moonpetals a second.' },
      special: { name: 'Moonwell', desc: 'Friends near it get back 8 health a second.',
        flavor: 'The water tastes of moonlight, and a little of pennies.',
        cost: 160, hp: 450, traits: { healAura: { range: 200, rate: 8 } } },
    },
  },

  dwarves: {
    name: 'Dwarves', blurb: 'Slow, sturdy, and rich.',
    currency: { name: 'Nuggets', one: 'Nugget' },
    palette: { primary: '#b5532d', secondary: '#8f9aa3', accent: '#e3b23c', dark: '#5b2a17', light: '#e9a07a' },
    static: {
      id: 'veins', name: 'Deep Veins', desc: 'Mines dig 20% more.',
      mine: 0.2, strongMine: 0.35,   // the spec's first pass was 30% and 50%: rich dwarves won too often
      upgrade: { name: 'Deeper Veins', desc: 'Mines dig 35% more.', flavor: 'There is more gold down there. Also a mole named Gerald.' },
    },
    action: {
      id: 'quake', name: 'Earthshaker', desc: 'A great stamp. Enemies in a circle are stunned for 3 seconds.', cooldown: 50, radius: 140,
      stun: 3, strongStun: 4.5, dmg: 30, buildingDmg: 120, strongBuildingDmg: 200, show: 1,
      upgrade: { name: 'Bigger Stamp', desc: 'Earthshaker stuns for 4.5 seconds, and buildings take 200.', flavor: 'Somewhere, a teacup rattles.' },
    },
    skins: {
      conscript: { name: 'Axebeard', desc: 'An axe, a beard, and no plans to move.' },
      archer: { name: 'Crossbeard', desc: 'A crossbow, and a beard to rest it on.', projectile: 'bolt' },
      cavalry: { name: 'Boar Rider', desc: 'A boar with opinions. Hard on archers and siege.', flavor: 'The boar knows the way. The boar does not care.' },
      ram: { name: 'Iron Goat', desc: 'A clanking mechanical goat. Only butts buildings.', flavor: 'Wind it up and point it at a wall. Never at you.' },
      catapult: { name: 'Boulder Chucker', desc: 'Throws boulders at buildings, and the odd unit.', projectile: 'rock', flavor: 'Rocks are free. Throwing them is the costly part.' },
    },
    specials: [
      { key: 'shieldbeard', name: 'Shieldbeard', desc: 'A huge shield. Takes half harm from anything shot or thrown.',
        flavor: 'The shield is the beard\'s second line of defense.',
        cost: 75, hp: 320, dmg: 9, cd: 1.1, speed: 50, tags: ['melee'], traits: { resist: { shot: 0.5, siege: 0.5, magic: 0.5 } } },
      { key: 'kegrunner', name: 'Keg Runner', desc: 'Runs at a building and goes boom. Then he retires.',
        flavor: 'He is fine. He has retired. He is very happy about it.',
        cost: 60, hp: 70, dmg: 0, speed: 95, tags: ['melee'], vsBuildings: 1,
        traits: { keg: { building: 260, unit: 60, radius: 70, notice: 240, fuse: 6 } } },
      { key: 'clanker', name: 'Clanker', desc: 'A steam-powered suit of armor. Hits everything near what it hits.',
        flavor: 'Clank. Clank. Clank. Thank you for your patience.',
        cost: 150, hp: 520, dmg: 30, cd: 1.6, speed: 42, radius: 20, pop: 3, tags: ['melee'], vsBuildings: 1, traits: { splash: 45 } },
    ],
    buildings: {
      keep: { name: 'the Hall Under the Hill', desc: 'Your home. It shoots back from under a hill.', projectile: 'bolt' },
      barracks: { name: 'Mead Hall', desc: 'Sends out an Axebeard every 9 seconds, free.' },
      tower: { name: 'Ballista Post', desc: 'A giant crossbow on a post. Shoots anyone who comes near.', projectile: 'bolt' },
      mine: { name: 'Deep Dig', desc: 'Digs 2 more Nuggets a second.' },
      special: { name: 'Bombard', desc: 'A cannon. Big, wide hits, but it cannot hit what is close.',
        flavor: 'Loud enough to wake the dead. The dead have complained.',
        cost: 190, hp: 500, shoots: { dmg: 45, cd: 3.2, range: 330, projectile: 'cannonball', splash: 60, minRange: 80 }, traits: {} },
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
      id: 'call', name: 'Call to Arms', desc: 'Five Militia rush in at the cursor and hold it for 30 seconds.', cooldown: 55, radius: 0,
      count: 5, strongCount: 8, life: 30, reach: 350, unit: 'conscript', rush: 70,   // the spec's first pass was 6 and 9
      upgrade: { name: 'Louder Call', desc: 'Call to Arms brings eight Militia, not five.', flavor: 'Three more turned up. They heard there was cake.' },
    },
    skins: {
      conscript: { name: 'Militia', desc: 'A pitchfork, and a pot for a helmet.' },
      archer: { name: 'Bowman', desc: 'Shoots arrows. Practiced on hay bales.', projectile: 'arrow' },
      cavalry: { name: 'Horseman', desc: 'A horse, a man, and a plan. Hard on archers and siege.', flavor: 'Brings his own horse. Leaves his own mess.' },
      ram: { name: 'Battering Ram', desc: 'A log on wheels under a little roof. Only hits buildings.', flavor: 'The little roof is for rain. The log is for doors.' },
      catapult: { name: 'Catapult', desc: 'The band is named after it. Flings rocks, mostly at buildings.', projectile: 'rock', flavor: 'The band asked us to stop using their name. We said no.' },
    },
    specials: [
      { key: 'pikeman', name: 'Pikeman', desc: 'A very long stick. Very bad news for riders.',
        flavor: 'Riders hate this one weird stick.',
        cost: 55, hp: 140, dmg: 13, cd: 1.1, speed: 58, tags: ['melee'], traits: { reach: 12, bonus: { mounted: 2.2 } } },
      { key: 'knight', name: 'Knight', desc: 'Charges in. The first blow after a long run hurts a lot.',
        flavor: 'Polishes his armor twice a day. Charges once.',
        cost: 120, hp: 340, dmg: 24, cd: 1.1, speed: 98, radius: 15, pop: 2, tags: ['melee', 'mounted'],
        traits: { charge: { run: 120, mult: 2.5, rest: 0.75 }, resist: { shot: 0.7 } } },
      { key: 'bard', name: 'Bard', desc: 'Throws notes. Friends near him attack faster. He knows one song.',
        flavor: 'He only knows one song. Soon, so will you.',
        cost: 80, hp: 80, dmg: 5, cd: 1.5, range: 120, speed: 60, tags: ['ranged'], projectile: 'note', vsBuildings: 0.3,
        traits: { cheerAura: { range: 150, seconds: 0.6 } } },
    ],
    buildings: {
      keep: { name: 'the Castle', desc: 'Your home. Stone walls, a flag, and a moat with one duck.', projectile: 'arrow' },
      barracks: { name: 'Barracks', desc: 'Sends out a Militia every 9 seconds, free.' },
      tower: { name: 'Watch Tower', desc: 'Watches. Also shoots anyone who comes near.', projectile: 'arrow' },
      mine: { name: 'Gold Mine', desc: 'Digs 2 more Crowns a second.' },
      special: { name: 'Market', desc: 'Earns 3 Crowns a second, and makes everything 10% cheaper.',
        flavor: 'Everything must go. Some things twice.',
        cost: 170, hp: 400, traits: { income: 3, discount: 0.1 } },
    },
  },

  orcs: {
    name: 'Orcs', blurb: 'Cheap, many, and loud.',
    currency: { name: 'Teeth', one: 'Tooth' },
    palette: { primary: '#6ea844', secondary: '#e6dcc0', accent: '#8a5a3b', dark: '#3d6122', light: '#bfe08f' },
    static: {
      id: 'horde', name: 'Horde', desc: 'Units cost 15% less, and there is room for 6 more.',
      discount: 0.15, strongDiscount: 0.25, room: 6, strongRoom: 12,
      upgrade: { name: 'Bigger Horde', desc: 'Units cost 25% less, and there is room for 12 more.', flavor: 'More of us. Louder, too.' },
    },
    action: {
      id: 'frenzy', name: 'Frenzy', desc: 'All your units, everywhere, go fast for 8 seconds.', cooldown: 50, radius: 0,
      duration: 8, strongDuration: 12,
      upgrade: { name: 'Longer Frenzy', desc: 'Frenzy lasts 12 seconds.', flavor: 'Someone found the big bag of sweets.' },
    },
    skins: {
      conscript: { name: 'Grunt', desc: 'A club, and a grunt. Mostly the grunt.' },
      archer: { name: 'Rock Lobber', desc: 'Throws rocks. Small ones.', projectile: 'rock' },
      cavalry: { name: 'Hog Rider', desc: 'Rides a hog. Hard on archers and siege.', flavor: 'The hog is the brains of the outfit.' },
      ram: { name: 'Big Log', desc: 'Four goblins and a log. Only hits buildings.', flavor: 'Four goblins, one log, no plan.' },
      catapult: { name: 'Flinger', desc: 'Flings a goblin in a helmet, mostly at buildings.', projectile: 'goblin', flavor: 'The goblin bought the helmet himself. He seems to enjoy this.' },
    },
    specials: [
      { key: 'berserker', name: 'Berserker', desc: 'Hits faster as he gets hurt, up to twice as fast.',
        flavor: 'Gets cross when hurt. Gets crosser when hurt more.',
        cost: 65, hp: 130, dmg: 14, cd: 0.9, speed: 68, tags: ['melee'], traits: { berserk: { maxRate: 2 } } },
      { key: 'goblinstack', name: 'Three Goblins in a Coat', desc: 'When the coat falls, three goblins hop out.',
        flavor: 'Please do not ask the coat for its papers.',
        cost: 90, hp: 240, dmg: 18, cd: 1.2, speed: 56, tags: ['melee'], traits: { coat: { unit: 'goblin', count: 3 } } },
      { key: 'ogre', name: 'Ogre', desc: 'Big. Hits everything near what he hits.',
        flavor: 'Big, kind to his mum, and very bad for your walls.',
        cost: 150, hp: 560, dmg: 34, cd: 1.8, speed: 46, radius: 20, pop: 3, tags: ['melee'], vsBuildings: 1, traits: { splash: 50 } },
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
      special: { name: 'War Drums', desc: 'Your units near it walk and attack 20% faster.',
        flavor: 'Boom. Boom. Boom-boom. Everyone walks in time.',
        cost: 160, hp: 420, traits: { drums: { range: 320, speed: 0.2, rate: 0.2 } } },
    },
  },

  woodland: {
    name: 'Woodland Creatures', blurb: 'Small, quick to heal, and backed by very large friends.',
    currency: { name: 'Acorns', one: 'Acorn' },
    palette: { primary: '#9b6b43', secondary: '#e07a2f', accent: '#7a9a3a', dark: '#4b3322', light: '#f2c48d' },
    static: {
      id: 'regrow', name: 'Regrowth', desc: 'Units that have not fought for 4 seconds heal 4% a second.',
      calm: 4, rate: 0.04, strongRate: 0.08,
      upgrade: { name: 'Faster Regrowth', desc: 'Units that have not fought for 4 seconds heal 8% a second.', flavor: 'A nap, a snack, and a plaster.' },
    },
    action: {
      id: 'tangle', name: 'Tangle', desc: 'Roots grab and squeeze enemies in a circle for 4 seconds. They hit softer, too.', cooldown: 40, radius: 140,
      duration: 4, strongDuration: 6,
      // The spec's Tangle did no harm, and lost nearly every scripted game to the actions that do.
      // So the roots squeeze a little (harm a second, `tick` apart), and it comes back sooner (was 45).
      squeeze: 12, tick: 0.5,
      upgrade: { name: 'Longer Tangle', desc: 'Tangle holds for 6 seconds.', flavor: 'The roots have been working out.' },
    },
    skins: {
      conscript: { name: 'Hedgehog', desc: 'A twig for a sword. Prickly about it.' },
      archer: { name: 'Squirrel', desc: 'Throws acorns. Keeps the good ones.', projectile: 'acorn' },
      cavalry: { name: 'Fox Rider', desc: 'A mouse in a tiny helmet, on a fox. Hard on archers and siege.', flavor: 'The mouse is in charge. The fox lets him think so.' },
      ram: { name: 'Ram', desc: 'An actual ram, and a cross one. Only butts buildings.', flavor: 'It has been asked politely to stop. It will not.' },
      catapult: { name: 'Beaver Flinger', desc: 'Two beavers and a springy branch. Flings logs, mostly at buildings.', projectile: 'log', flavor: 'They meant to build a dam. This was more fun.' },
    },
    specials: [
      { key: 'bear', name: 'Bear', desc: 'A bear. Swipes everything near what she swipes.',
        flavor: 'Woke up early from her nap. Everyone will hear about it.',
        cost: 120, hp: 420, dmg: 26, cd: 1.3, speed: 60, radius: 17, pop: 2, tags: ['melee'], vsBuildings: 1, traits: { splash: 35 } },
      { key: 'skunk', name: 'Skunk', desc: 'Lobs a stink cloud. Enemies in it hit softer.',
        flavor: 'Not a weapon. Just a skunk with a point to make.',
        cost: 70, hp: 80, dmg: 4, cd: 3.0, range: 170, speed: 60, tags: ['ranged'], projectile: 'stink', vsBuildings: 0.3,
        traits: { stink: { radius: 70, duration: 5, weak: 0.5 } } },
      { key: 'ent', name: 'Old Mossy', desc: 'A walking tree. Very slow, very strong, and hard on buildings.',
        flavor: 'Older than the hills. Slower than them, too.',
        cost: 170, hp: 700, dmg: 40, cd: 2.2, speed: 34, radius: 22, pop: 3, tags: ['melee'], vsBuildings: 1.6 },
    ],
    buildings: {
      keep: { name: 'the Great Oak', desc: 'Your home. Many doors, all of them small.', projectile: 'acorn' },
      barracks: { name: 'Burrow', desc: 'Sends out a Hedgehog every 9 seconds, free.' },
      tower: { name: 'Owl Roost', desc: 'Owls drop acorns on anyone who comes near.', projectile: 'acorn' },
      mine: { name: 'Acorn Hoard', desc: 'Gathers 2 more Acorns a second.' },
      special: { name: 'Beehive', desc: 'Bees sting and slow every enemy near it.',
        flavor: 'The bees are on your side. Mostly.',
        cost: 160, hp: 380, traits: { bees: { range: 190, dps: 7, slow: 1, tick: 0.5 } } },
    },
  },

  elementals: {
    name: 'Elementals', blurb: 'Odd, glowing, and apt to go off bang.',
    currency: { name: 'Sparks', one: 'Spark' },
    palette: { primary: '#8b8f99', secondary: '#ff8a2b', accent: '#7fd3ff', dark: '#4a4d55', light: '#c9ccd3', storm: '#9b6bff' },
    static: {
      id: 'unstable', name: 'Unstable', desc: 'When one of your units falls, it bursts and hurts enemies near it.',
      dmg: 12, radius: 50, strongDmg: 20, strongRadius: 65,   // the spec's first pass was 18 and 30
      upgrade: { name: 'Very Unstable', desc: 'Bursts hit harder and wider.', flavor: 'Handle with care. Handle with oven gloves.' },
    },
    action: {
      id: 'meteor', name: 'Meteor', desc: 'A moment later, a meteor lands at the cursor.', cooldown: 70, radius: 110,
      // The spec's first pass was 220 to 110 harm, every 55 seconds. It won most scripted games by itself.
      delay: 1.5, dmg: 150, edgeDmg: 75, buildingMult: 1.5, strongRadius: 150,
      upgrade: { name: 'Bigger Meteor', desc: 'The meteor\'s blast is a third wider.', flavor: 'We ordered the large one.' },
    },
    skins: {
      conscript: { name: 'Pebble', desc: 'A small stone golem. Solid, mostly.' },
      archer: { name: 'Ember', desc: 'A fire sprite that throws fire.', projectile: 'fire' },
      cavalry: { name: 'Gale', desc: 'A little whirlwind with eyes. Hard on archers and siege.', flavor: 'Nobody knows where it keeps its eyes.' },
      ram: { name: 'Boulder', desc: 'A round golem that rolls up and head-butts buildings.', flavor: 'It rolls. It butts. It rolls again. It is very happy.' },
      catapult: { name: 'Lava Lobber', desc: 'A small volcano on legs. Lobs fire, mostly at buildings.', projectile: 'fire', flavor: 'A volcano on legs. Hot takes only.' },
    },
    specials: [
      { key: 'frostling', name: 'Frostling', desc: 'Throws ice. What it hits slows down for 2 seconds.',
        flavor: 'Cool, calm, and throws ice at your face.',
        cost: 75, hp: 80, dmg: 8, cd: 1.2, range: 170, speed: 60, tags: ['ranged'], projectile: 'ice', vsBuildings: 0.3,
        traits: { chill: 2 } },
      { key: 'magmabrute', name: 'Magma Brute', desc: 'Very hot. Enemies near it burn.',
        flavor: 'Gives warm hugs. Please do not hug it.',
        cost: 130, hp: 420, dmg: 20, cd: 1.4, speed: 50, radius: 17, pop: 2, tags: ['melee'], vsBuildings: 1,
        traits: { burnAura: { range: 60, seconds: 1 } } },
      { key: 'stormcaller', name: 'Stormcaller', desc: 'Its spark jumps to two more enemies.',
        flavor: 'Calls the storm. The storm answers, rudely.',
        cost: 110, hp: 85, dmg: 16, cd: 1.8, range: 200, speed: 58, tags: ['ranged'], projectile: 'spark',
        traits: { chain: { jumps: 2, range: 90, falloff: 0.7 } } },
    ],
    buildings: {
      keep: { name: 'the Standing Stones', desc: 'Your home. They stand. They are stones. They throw fire.', projectile: 'fire' },
      barracks: { name: 'Summoning Ring', desc: 'Sends out a Pebble every 9 seconds, free.' },
      tower: { name: 'Flame Pillar', desc: 'A pillar of fire. Shoots fire. Consistent.', projectile: 'fire' },
      mine: { name: 'Spark Well', desc: 'Draws 2 more Sparks a second.' },
      special: { name: 'Storm Spire', desc: 'Zaps enemies. The spark jumps to three more.',
        flavor: 'A lightning rod that fights back.',
        cost: 190, hp: 420, shoots: { dmg: 20, cd: 1.6, range: 260, projectile: 'spark' },
        traits: { chain: { jumps: 3, range: 90, falloff: 0.7 } } },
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
      projectile: base.range > 0 ? (skin.projectile || 'arrow') : null,
      unlock: base.unlock || null, buyable: true,
      vsBuildings: base.vsBuildings, traits: structuredClone(base.traits),
    };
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
  const sb = spec.buildings.special;
  buildings.special = {
    kind: 'special', name: sb.name, desc: sb.desc, flavor: sb.flavor || '', cost: sb.cost, hp: sb.hp, radius: RULES.buildingRadius,
    unlock: 'u_building', shoots: sb.shoots ? { ...sb.shoots } : null, income: 0, train: null, traits: structuredClone(sb.traits || {}),
  };

  return {
    id, name: spec.name, blurb: spec.blurb,
    currency: { ...spec.currency },
    palette: { ...spec.palette },
    static: structuredClone(spec.static),
    action: structuredClone(spec.action),
    unitOrder: [...UNIT_KEYS.slice(0, 2), 'cavalry', 'ram', 'catapult', ...specialKeys],
    buildingOrder: ['barracks', 'tower', 'mine', 'special'],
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
// ------------------------------------------------------------------------------------------------

export const UPGRADES = {
  u_cavalry: { id: 'u_cavalry', kind: 'unlock', max: 1 },
  u_ram: { id: 'u_ram', kind: 'unlock', max: 1 },
  u_catapult: { id: 'u_catapult', kind: 'unlock', max: 1 },
  u_special1: { id: 'u_special1', kind: 'unlock', max: 1 },
  u_special2: { id: 'u_special2', kind: 'unlock', max: 1 },
  u_special3: { id: 'u_special3', kind: 'unlock', max: 1 },
  u_building: { id: 'u_building', kind: 'unlock', max: 1 },

  b_blades: { id: 'b_blades', kind: 'boost', max: 3, amount: 0.15, name: 'Sharper Stuff',
    desc: 'Your units do 15% more harm.', flavor: 'Someone finally found the whetstone.' },
  b_armor: { id: 'b_armor', kind: 'boost', max: 3, amount: 0.15, name: 'Thicker Stuff',
    desc: 'Your units have 15% more health.', flavor: 'Two jumpers under the armor. Mum insisted.' },
  b_boots: { id: 'b_boots', kind: 'boost', max: 2, amount: 0.1, name: 'Faster Boots',
    desc: 'Your units walk 10% faster.', flavor: 'Laces, at last.' },
  b_income: { id: 'b_income', kind: 'boost', max: 3, amount: 0.25, name: 'Deeper Pockets',
    desc: '25% more idle income.', flavor: 'The money was in the other trousers all along.' },
  b_mines: { id: 'b_mines', kind: 'boost', max: 2, amount: 0.3, name: 'Shinier Mines',
    desc: 'Mines dig 30% more.', flavor: 'Polished picks dig faster. That is science.' },
  b_towers: { id: 'b_towers', kind: 'boost', max: 2, amount: 0.2, name: 'Taller Towers',
    desc: 'Towers and the keep shoot 20% farther and harder.', flavor: 'The view is lovely. The arrows are less lovely.' },
  b_bricks: { id: 'b_bricks', kind: 'boost', max: 2, amount: 0.25, name: 'Better Bricks',
    desc: 'Buildings have 25% more health, and every building is mended now.', flavor: 'Now with a second coat of paint.' },
  b_bunks: { id: 'b_bunks', kind: 'boost', max: 2, amount: 0.3, room: 2, name: 'Double Bunks',
    desc: 'Barracks train 30% faster and house 2 more troops.', flavor: 'Top bunk is first come, first served.' },
  b_muster: { id: 'b_muster', kind: 'boost', max: 2, room: 10, name: 'Bigger Parties',
    desc: 'Room for 10 more units.', flavor: 'We bought a bigger tent.' },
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
  'u_cavalry', 'u_ram', 'u_catapult', 'u_special1', 'u_special2', 'u_special3', 'u_building',
  'b_blades', 'b_armor', 'b_boots', 'b_income', 'b_mines', 'b_towers', 'b_bricks', 'b_bunks',
  'b_muster', 'b_quick', 'b_loot', 'b_bulk', 's_static', 's_action',
];

// ------------------------------------------------------------------------------------------------
// Bot levels. income is applied by the rules. The rest is for the bots to read.
//   think       seconds between a bot's decisions
//   partySize   how many units a bot likes in a party before it marches
//   buildRate   how keen it is to build, 0 to 1
//   actionUse   how keen it is to use its action when it could, 0 to 1
//   defend      how quickly it runs home when its keep is in trouble, 0 to 1
// ------------------------------------------------------------------------------------------------

export const DIFFICULTY = {
  easy: { id: 'easy', name: 'Easy', desc: 'Thinks slowly, earns less, and sends small parties.',
    income: 0.75, think: 3, partySize: 4, buildRate: 0.35, actionUse: 0.3, defend: 0.3 },
  normal: { id: 'normal', name: 'Normal', desc: 'A fair fight, more or less.',
    income: 1, think: 1.5, partySize: 7, buildRate: 0.7, actionUse: 0.7, defend: 0.7 },
  hard: { id: 'hard', name: 'Hard', desc: 'Thinks fast, earns more, and plays well.',
    income: 1.2, think: 0.6, partySize: 10, buildRate: 1, actionUse: 1, defend: 1 },
};
export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard'];
