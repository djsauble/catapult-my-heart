// The computer players. Each bot seat gets a brain. A brain looks at the game every so often and
// plays through game.command, the same way a person does. It builds, puts up walls, recruits,
// marches, gives orders, points its barracks, uses its action, sets off its super, and picks upgrade
// cards. It reads the state freely and changes nothing by hand.
//
//   import { createBots } from './sim/bots.js';
//   const bots = createBots(game, { difficulty, tune });  // a brain for every player with kind 'bot'
//   bots.step(dt);                                        // once after each game.step(dt)
//   bots.adopt(playerId, { difficulty, style, tune });    // drive any player, a person's seat too. Gives the brain.
//   bots.release(playerId);                               // stop driving it
//   bots.brains                                           // Map of playerId -> brain
//
// A brain: { id, difficulty, style, plan, notes, k, tasks, ... }. plan is a short line of what it is
// up to ("saving for a mine", "party Y marching on Cowpat Lane"). notes is its diary of big
// decisions, [{ t, round, text }], for logs. k is how its level plays (see behaviour() below). tasks
// says what each party is doing: 'guard', 'fill', 'march', 'defend', 'help', 'zone', or 'delve' (off
// into a dungeon: see delves).
//
// A brain's level is, first to last: what adopt() was told, what createBots() was told, then the
// seat's own player.difficulty (which falls back to the game's). The rules pay a bot its income
// bonus from player.difficulty, so set levels per seat in createGame to keep the two in step.
// `tune` is optional: numbers laid over k, flat ({ waveGap: 40 }) or per level
// ({ normal: { waveGap: 40 } }), for balance tools. Nothing in the game needs it.
//
// Levels use DIFFICULTY's knobs. `think` is how often a brain looks. `partySize` is how big a
// wave it waits for. `buildRate` is how keen it is to build. `actionUse` is how keen it is to use
// its action. `defend` is how quickly it notices trouble at home. A level's `plays` says the rest
// in behaviour()'s own numbers, its `couch.plays` lies over that on the couch (a team map with two
// people on a side; game.onCouch), and its `bots.plays` in a game of bots alone (game.withPeople).
// Easy is slow, forgetful, and leaves its door open: it is made for a small child to beat. Normal
// is a fair fight for a parent. Hard is quick and picks its fights. Normal and hard put up towers
// where the roads come in, visit an enemy digging mines with nobody to guard them before their
// usual time (an army waiting off the map counts: a brain reads the state freely), and come to a
// friend's keep with a crowd at it. While it defends, a full wave waiting at home comes out to help
// if the keep needs it, or marches on if it does not. A shooter that reaches farther than an archer
// is trouble from where it stands, and is met there.
//
// Walls: normal and hard wall their home zone once trouble has come calling there and their towers
// are up, or late in the game anyway (DIFFICULTY's plays say when). Hard does it sooner, and walls a
// zone it holds and has built in, too. Easy never does. Never with enemies at the ring: a gate starts
// weak, and one that falls takes the whole wall with it. A road through an enemy wall counts against
// that road, and a wave sent at a walled keep brings more siege. A party held at a gate knocks on it
// (the rules see to that) while the rest of the brain gets on with things.
//
// Dungeons: a full wave the march has left at home (too early for one yet, the last wave went
// lately, or it waits for the other party for a big push) goes into a dungeon for its loot rather
// than stand about, when the door is open, the way there and the door are quiet, home is not in
// trouble and no enemy wave is on its way, and by the rules' own sums it beats the monster with units
// to spare and loses less than the treasure is worth. A careful brain gathers its party a little
// short of the door, so they all go in together, and waits there till nobody is about to jump them.
// Out again, the party marches on if it is still a wave and the time for one has come, or goes home
// to fill up again. Easy seldom thinks of it, does rough sums, may go with too few, and walks
// straight in. Normal goes when it is plainly worth it. Hard sets off for a door about to open, so
// as to get there as it does, and waits at a door an enemy is busy in, for whoever comes out.
//
// The land (each map's terrain effect) it does not dodge, but it is not fooled by it either: it
// reckons with what its towers and shooters reach on a clear day, never with how far they see in
// the fog, and a party the fireballs or the pigs send home for snacks on its way somewhere goes back
// to filling up.
//
// The castle and the piggy: a home that started walled (the castle) is walled again when it falls,
// and a gate of it knocked well down is trouble at the keep, so the waves on the road come home
// (normal and hard). Party B goes to keep a zone of its own that enemies come to take (the camp's
// flank fields), if it is a match for them. And hard, with enemies on both sides of home (the piggy's
// middle seat), keeps its next wave home while the one it is not after has a wave on the way.
//
// Cheap tricks (normal and hard, DIFFICULTY's plays): an enemy digging mine after mine with nobody
// to guard them gets an early visit, bought for before anything else and sent at the mines farthest
// from its keep, not down the road into the keep's arrows (punishBuy, raids()). A target with a
// barracks on every spot meets more towers at home (floodTowers). And while a crowd much bigger
// than its whole army waits at the target's home, or comes this way, it keeps its waves home to
// fight beside the keep and the towers (holdHome; holdBuy also buys units before buildings then,
// though no level does: it left normal a poor second to a deathball), and sends nobody into a
// dungeon. A crowd at home too big for all it could bring is met beside the keep, not out by a mine
// (fallBack). None of this costs a thing a person would not pay: it is play, with the same money.
// Barracks come sooner for a brain paid a share, since their troops are free (barracksFirst).
//
// The action goes where it does the most good (ACTION_SPOTS below, and actionSpot for the rest):
// most on the crowd its own units are fighting, Call to Arms beside them, Frenzy anywhere once
// enough are fighting, the Nutria Swarm on shooters and siege (theirs cannot hit back much) or on a
// mine with few to guard it, but never inside an enemy wall, the Howl on a crowd about to hit its
// own (from their side, so they run away from them) or on the defenders of a gate it is knocking on,
// and the Rainbow on its own crowd in a fight, where the most of them are hurt.
//
// Supers: a brain takes the super's card nearly every time, and sets it off when that super's own
// moment comes (SUPER_RULES below): Moonrise when many on its side are hurt, Gerald on the enemy
// buildings worth most to knock about, Packed Lunch when a big fight goes badly or a push is at a
// keep, The Whole Family when a wave has just set off or the keep is in trouble, Overgrowth on the
// shooters a push is about to meet, Static Shock when many enemies are fighting, The Big Chew when
// its units are knocking on buildings (a gate or a keep most of all), Full Moon when a big fight
// starts or a push reaches a keep, and Call Mom along the line from home that passes over the most
// enemies and their buildings. Like the action, it gets less fussy the longer the super waits. Easy
// seldom thinks of it, and then sets it off at the first thing that looks a bit like the moment,
// wherever its eye falls.
//
// Styles (adopt's `style`): 'balanced' (the default), 'rush' (early, small, and often), and
// 'turtle' (towers, mines, and one big wave late).
//
// What a brain does each time it thinks, in order:
//   1. looks round: its parties, its buildings, the enemy's army, and trouble near its stuff
//   2. defends: sends the nearest parties home, and buys defenders, when something is attacked;
//      then helps a friend whose keep has a crowd at it
//   3. picks a target: the weakest enemy keep, the one its friends are already hitting (easy would
//      rather visit someone else)
//   4. zones: sends party B to take a zone when that looks safe (never one walled against it), or to
//      keep one of its own that enemies have come to take
//   5. spends: the special buildings, mines, barracks, towers, a wall, then units for its parties.
//      Each special building goes where it works (SPECIAL_AT and SPECIAL2_AT below)
//   6. marches: a party off to a greedy target's mines goes from one to the next (raids); a full
//      party goes down a route, in waves you can see coming
//   7. dungeons: a full wave the march left at home goes into a dungeon, and on its way when it is out
//   8. points its barracks: feeding a party while money is short, down a road when it is not
//   9. uses its action, where it does the most good (see above)
//  10. sets off its super, when that super's moment has come
// In the intermission it picks a card at once.
//
// No DOM, no clock, no Math.random. Each brain has its own rng, made from the game's seed and its
// player id, so the same seed gives the same game.
import { RULES, FACTIONS, UPGRADES, DIFFICULTY, PARTIES } from './config.js';
import { makeRng } from './rng.js';
import { forUnitsNear } from './grid.js';
import { wallAt } from './units.js';

export const STYLES = {
  balanced: { wave: 1, first: 1, mines: 1, towers: 0, zones: 1, hold: 1 },
  rush: { wave: 0.75, first: 0.45, mines: 0.5, towers: 0, zones: 0.6, hold: 0.6 },
  turtle: { wave: 1.25, first: 1.7, mines: 1.2, towers: 2, zones: 0.8, hold: 1.5 },
};
export const STYLE_ORDER = Object.keys(STYLES);

const B = 0, Y = 1, X = 2;          // party indexes
const HOME_NEAR = 700;              // a party unit this close to home counts as at home
const NOTES_MAX = 400;

// Things a brain says to itself when it forgets to do anything. For brain.plan.
const DAYDREAMS = [
  'staring at a butterfly', 'counting its money twice', 'looking for its other boot',
  'wondering what the band is like', 'humming the song', 'having a little sit down',
];

// ------------------------------------------------------------------------------------------------
// How a level plays, made from DIFFICULTY's knobs and a style.
// ------------------------------------------------------------------------------------------------

function behaviour(level, style, couch = false, people = true) {
  const s = STYLES[style] || STYLES.balanced;
  const skill = (level.buildRate + level.actionUse + level.defend) / 3;   // easy 0.3, normal 0.7, hard 0.9
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const k = {
    skill,
    think: level.think,
    defend: level.defend,                                 // the chance a think notices trouble at home
    noticeDelay: 15 * (1 - level.defend),                 // seconds before it even looks: normal 4.5, hard 1.5
    actionUse: level.actionUse,                           // the chance a think remembers the action
    buildRate: level.buildRate,
    wave: clamp(Math.round(level.partySize * s.wave), 2, RULES.reserveMax),
    waveGrow: 0.05 + 0.5 * skill,                         // more units in a wave, round by round
    firstWave: (70 + 200 * Math.pow(1 - skill, 1.6)) * s.first,   // no march before this: hard 75 s
    forget: clamp(0.4 * (1 - skill) - 0.02, 0, 0.5),      // the chance a think does nothing at all
    maxMines: clamp(Math.round((1 + 4 * level.buildRate) * s.mines), 1, 8),
    mineEvery: 30 / Math.max(0.2, level.buildRate),       // seconds between the mines it wants
    waveGap: 20 + 60 * Math.pow(1 - skill, 1.3),          // seconds at least between waves: normal 33, hard 23
    maxBarracks: clamp(Math.round(0.5 + 2.5 * level.buildRate), 1, 4),
    barracksAt: 35 / Math.max(0.2, level.buildRate),
    barracksEvery: null,                                  // seconds between the barracks it wants after the first
                                                          // (null: 260 / buildRate)
    barracksFirst: Infinity,                              // with this many mines up, a barracks it wants comes before
                                                          // more mines: its troops are free, whatever it earns
    towers: s.towers,
    zoneFrom: (210 - 160 * skill) / s.zones,              // seconds before it goes after a zone
    hold: clamp(Math.round(level.partySize * 0.5 * s.hold), 2, 6),   // party B's size at home
    maxBuys: Math.round(2 + 8 * skill),
    counters: skill,                                      // how well it answers the enemy's army
    recall: skill > 0.75,                                 // calls a marching party home when the keep is hurt (hard)
    reinforce: skill > 0.6,
    push: s.wave >= 1,                                    // gathers both attack parties for one big wave
    pushRound: Math.round(10.5 - 7.5 * skill),            // from this round on: normal 5, hard 4 (both levels' plays say 2)
    allIn: skill > 0.9,                                   // party B joins a big push when money is no object. Hard's
                                                          // skill is 0.9 exactly, so its plays say allIn: false, as measured
    lateRound: Math.round(9.5 - 2.5 * skill),             // and from this round on, it always does: normal 8, hard 7 (plays: 4)
    actionMin: 40 + 140 * skill,                          // how big a crowd it waits for, in money: normal 138, hard 166
    pickSense: 0.35 + 0.65 * skill,                       // the chance it picks a card on purpose
    margin: 0.9 + 0.5 * skill,                            // how much stronger it wants its defense than the threat
    towerCap: Math.round(4 * level.buildRate),            // towers it will put up when it has money to spare
    feed: skill >= 0.5,                                   // lets a barracks fill the next wave
    siege: 0.22,                                          // the share of an attack wave that is siege, once it has some
    helper: 0.6,                                          // how much a party of 3 or more wants its one helper (was 0.25:
                                                          // Treesingers and Bards were 1 to 2% of what bots spent)
    variety: 0.05,                                        // a unit is worth this much less for each of its kind already in
                                                          // the party, so a party mixes (Ogres and riders went unbought)
    taste: null,                                          // for tools: card tastes laid over FACTION_TASTE, { key: n }
    punish: 0,                                            // marches before firstWave on a target with this many mines and no army; 0 never
    rich: 260, richStep: 30,                              // money above rich + richStep x round goes on more buildings
    defendBuy: 1,                                         // the share of a shortfall at home it buys defenders for
    defendFull: 1,                                        // a full wave waiting off the map comes out to defend when needed
    busyMarch: 1,                                         // a full wave not needed at home marches even while it defends
    punishArmy: 100,                                      // greedy means an army worth no more than this (0: 2 units seen)
    punishBuy: 0,                                         // with a greedy target early on, buys this many for the next
                                                          // wave before more mines and towers, and goes with them; 0 never
    punishMines: 3,                                       // greedy enough to buy for: this many mines (and punish's army)
    floodTowers: 0,                                       // one more tower at home for every this many barracks its target
                                                          // has, past the first two; 0 never
    holdHome: 0,                                          // keeps its waves home while a crowd at its target's home, or on
                                                          // its way here, is worth this many times its whole army; 0 never
    holdMin: 400,                                         // and worth at least this much
    holdBuy: false,                                       // and meanwhile buys units before buildings (with two mines up)
    fallBack: 0,                                          // meets a crowd worth more than this many times all it could
                                                          // bring beside the keep, not out by a mine; 0 never
    gang: 1,                                              // how keen it is to go after the keep its friends are hitting;
                                                          // below 0 it picks another, so a side's people are visited alike
    help: 1, helpMin: 200, helpReach: 1600,               // goes to a friend's keep with a crowd at it worth helpMin or
                                                          // more, more than the friend has there; a wave within helpReach turns
    superUse: Math.pow(level.actionUse, 3),               // the chance a think remembers the super: easy 0.03, normal 0.34, hard 0.73
    superMin: 160 + 240 * skill,                          // how much the super's moment must be worth, in money: normal 328, hard 376
    superWait: 90,                                        // seconds ready by which it is as unfussy as it gets (four tenths of superMin)
    // Walls, all off unless the level's plays say otherwise (see DIFFICULTY in config.js).
    wallAfter: 0,                                         // walls its home zone once trouble has come there this many times; 0 never
    wallRound: Infinity,                                  // or from this round on, trouble or not
    wallTowers: true,                                     // but only once the home towers it wants are up
    wallZones: false,                                     // walls a zone it holds and has built in too, with money to spare
    wallTries: 2,                                         // puts a wall back up this many times after it is knocked down
    wallStart: false,                                     // a home that started walled (the castle) is walled again when it falls
    gateHome: 0,                                          // a gate of its home's wall knocked down to this share of its
                                                          // health is trouble at the keep; 0 never
    holdZones: 0,                                         // party B goes to keep a zone of its own from enemies worth up
                                                          // to 1 / this of it; 0 never
    wary: 0,                                              // keeps its next wave home while an enemy on the far side of
                                                          // home from its target has one on the way worth this share of it; 0 never
    // Dungeons (RULES.dungeon), all off unless the level's plays say otherwise.
    delve: 0,                                             // the chance a think looks at the dungeons at all; 0 never
    delveFull: 1,                                         // how full a wave must be to go in, as a share of the wave it waits for
    delveSpare: 0.5,                                      // the share of its party's health it wants left once the monster is beaten
    delveGuess: 0,                                        // how far off its sums are: the monster looks 1 - this to 1 + this as tough
    delveGather: true,                                    // gathers its party short of the door, to go in all together
    delveTime: false,                                     // sets off for a shut door so as to get there as it opens
    pounce: false,                                        // waits at a door an enemy is busy in, for whoever comes out
    delveWait: 25,                                        // seconds a party at a door waits for it to open before it goes on
  };
  // What the level itself says it does (DIFFICULTY[level].plays) comes before the style's say;
  // in a game of bots alone, what it says for that (bots.plays) before that; and on the couch
  // (couch.plays: a team map with two people on a side, and a friend at its side) before that.
  const plays = {
    ...(level.plays || {}),
    ...(!people && level.bots && level.bots.plays ? level.bots.plays : {}),
    ...(couch && level.couch && level.couch.plays ? level.couch.plays : {}),
  };
  Object.assign(k, plays);
  if (plays.firstWave !== undefined) k.firstWave = plays.firstWave * s.first;
  if (plays.hold !== undefined) k.hold = Math.round(plays.hold * s.hold);
  if (plays.push !== undefined) k.push = plays.push && s.wave >= 1;
  return k;
}

function tuning(t, difficulty) {
  if (!t || typeof t !== 'object') return {};
  const byLevel = Object.keys(t).some((key) => Object.hasOwn(DIFFICULTY, key));
  return byLevel ? t[difficulty] || {} : t;
}

// ------------------------------------------------------------------------------------------------
// What a unit is for, and how good it is.
// ------------------------------------------------------------------------------------------------

// A Skunk's cloud is help, not harm, and it does not add up when there are many: a party wants one,
// like a healer or a Bard. Counted as a shooter, it was bought only as one of a party's first two.
// A Wrangler's net is the same: help, and many of them all net the same foe, the nearest. Counted
// as a shooter, its little harm made it worth under half a Mud Slinger, and it was never bought.
function roleOf(def) {
  if (def.traits.keg) return 'keg';
  if (def.tags.includes('support') || def.traits.cheerAura || def.traits.healer || def.traits.stink || def.traits.net) return 'support';
  if (def.tags.includes('siege')) return 'siege';
  if (def.range > 0) return 'ranged';
  return 'front';
}

const QUALITY = new Map();
// How much a trick adds to a unit's worth, for shopping. Splash and a big body were worth too little:
// Ogres, Clankers, Bears, and Old Mossy were under 2% of what bots spent, yet they win most of their
// staged fights for the money. A chain counts each jump, at its falloff. A hex (the Mage's) puts a
// burn, a slow, a weak, or now and then a frog on everyone its shot hurts, on top of its splash.
// HEX_WORTH was 1.3. When the Mage came down to 12 harm at 80, it still won two staged fights in three
// for its money, but bots rated it so low that it fell under 2% of what some of them spent. At 1.5,
// mythical bots with every card stopped buying the Phoenix.
const SPLASH_WORTH = 1.6, BIG_WORTH = 0.25, COAT_WORTH = 1.5, CHAIN_WORTH = 0.7, BURN_WORTH = 1.4, HEX_WORTH = 1.4;
// Mama Nutria's pups are more bodies, on and on, like a Coat's goblins: three at a time, free, and
// taking no room, which makes her about twice what she is alone once her litter is out (a staged
// fight starts her with none), less a little, since pups are small. At 1.5, nutria bots with every
// card bought her in none of six whole games, behind their Capybaras. A Capybara's mending is an
// aura, like a Magma Brute's burn, but on friends. A Phoenix's second go is more health (which counts
// square-rooted, like all health). A Griffin goes over walls, and over the buildings in its way.
// Unrated, they were bought by hardly any bot that took their cards, and the Phoenix by none. A Wolf
// in Sheep's Clothing walks up to the front line unseen, towers and all, and gets its first bite in.
// (Staged fights rated Mama Nutria, the Capybara, and the Griffin poorly for their money, before the
// balance pass. These say what their tricks are worth, not that the bots should buy more of them than
// that.) SNEAKY_WORTH was 1.15: once the werewolves' common units leaned sturdier, their bots spent
// under 2% of their money on Sheep.
const LITTER_WORTH = 1.8, MEND_WORTH = 1.4, FLY_WORTH = 1.3, SNEAKY_WORTH = 1.3;
// An aura that works on a whole party is worth most to the first in it (chooseUnit): an Alpha's
// pack aura does not stack at all, and a second Capybara mends the same friends as the first.
// Staged fights of one kind alone have few friends to help, and rated them poorly. Rated on their
// plain numbers, Alphas were under 2% of what werewolf bots spent, and nutria bots that had every
// card went whole games without a Capybara.
const AURA_FIRST = 1.35;
// A Griffin flies over a wall that holds the rest of its party at a gate, on to the keep: in a wave
// sent at a walled keep, it is worth this much more (chooseUnit).
const FLY_WALL = 1.2;
// Every trait a unit someone can buy may have, weighed in quality(), roleOf(), chooseUnit(), or
// counter(), or on purpose nowhere: boom and ignite only say how a splash looks and stings, the
// Pikeman's reach is a little more arm, and the siege traits go with the siege share. A unit with a
// trait not here is shopped for as if it had none, so test/bots.test.mjs checks that there is none.
export const SHOPPER_TRAITS = new Set([
  'splash', 'dodge', 'charge', 'berserk', 'coat', 'chain', 'chill', 'burnAura', 'hex', 'litter', 'mendAura',
  'reborn', 'flies', 'keg', 'healer', 'cheerAura', 'stink', 'net', 'bonus', 'resist',
  'boom', 'ignite', 'reach', 'buildingsOnly', 'prefersBuildings', 'minRange', 'packAura', 'sneaky',
]);
// How much more a rider is worth against shooters and siege, times their share of the enemy army.
// Was 1.4: riders were bought in droves, ran ahead of their parties, and the cavalry card lost games.
const RIDER_WORTH = 0.7;
// Walls in the way: the extra share of siege in a wave sent at a walled keep, and what an enemy wall
// on a road counts against it, next to a tower's 0.6.
const WALL_SIEGE = 0.1, WALL_ROAD = 0.8;
// The new actions (ACTION_SPOTS). How far round a crowd a Nutria Swarm counts it, as the other
// actions with a circle do (its nutria notice a fight from farther, 190, but counted from 180 its
// middle fell between crowds, and nutria bots won 18% of their games against the six, not 38%); the
// most a mine's guards may be worth for the swarm to call on it; and how much more a shooter or
// helper is worth to it than a front line (siege a quarter more again). How much farther than the
// Howl's circle a brain looks for its own units, to howl from their side; and how much more the Howl
// is worth on the defenders of a gate or keep its units are knocking on. And what dazzling an enemy
// is worth, as a share of it.
const SWARM_REACH = 108, SWARM_GUARDS = 120, SWARM_SOFT = 1.3, HOWL_SIDE = 150, HOWL_GATE = 1.3, RAINBOW_DAZZLE = 0.25;
// The share of The Big Chew's time its units knocking on a building now are expected to keep at it.
const CHEW_AT = 0.6;
// A Frenzy waits for a big fight (2 + 7 x skill of its units in it). A sharp brain (skill over 0.75)
// also goes into one for a smaller fight that is most of what it has out (this share of its units on
// the map, and at least FRENZY_FEW): the first fights are party B against party B for the middle,
// and hard orc bots, waiting for eight, never went into a Frenzy for one. They lost the middle, built
// a third of the towers anyone else did, and won a third of their games.
const FRENZY_SHARE = 0.6, FRENZY_FEW = 4;
// Dungeons. How far apart the points along the road to a door are, where a brain looks for trouble
// on the way; how near one of them (or the door) enemies count as on the way; and the most of the
// party's worth they may be. How near a door enemy towers must reach to make it no place to wait. How
// much more a party waiting to pounce must be worth than those inside. And how long a party may be
// about it, all told (in seconds), before it gives up and goes on.
const DOOR_LOOK = 450, DOOR_NEAR = 420, DOOR_DANGER = 0.4, DOOR_TOWER = 60, POUNCE_MORE = 1.3, DELVE_MOST = 150;
// The most enemies marching on its keep may be worth, as money, for a wave to set off for a dungeon.
const COMING_MOST = 100;
// Where a party gathers before it goes in, back along the road from the door; how near that its
// units must stand to count as there; how long it waits there for its slowest before it goes in
// without them; and how near the door enemies must be (as for any part of the party's worth) for it
// to wait till they are dealt with (a quarter), and how long it waits for that before it gives up.
const DOOR_GATHER = 240, GATHER_NEAR = 150, GATHER_WAIT = 20, DOOR_WARY = 560, WARY_SHARE = 0.25, WARY_WAIT = 40;

// How a party would fare against a dungeon's monster, by the rules' own sums (dungeons.js): every
// second the party takes its harm off the monster (units that do not fight add nothing, and a healer
// mends the front instead), and the monster takes its blows off the front unit, melee before shooters
// before siege, as they muster. list: [{ def, hp }], front first. mods: its player's. Gives the share
// of the party's health left when the monster is beaten, or -1 if it would not be, and in `out.lost`
// the money's worth of those that would go home for a snack.
const delveRank = (def) => (def.tags.includes('siege') ? 2 : def.range > 0 || def.tags.includes('support') ? 1 : 0);
const delveHarm = (def) => (def.traits.healer || def.tags.includes('support') || !(def.dmg > 0) ? 0 : def.dmg / def.cd);
const SUMS = { lost: 0 };   // delveSums' out, for the brains
function delveSums(list, mods, monsterHp, monsterDmg, out) {
  let harm = 0, mend = 0, total = 0;
  for (const r of list) {
    harm += delveHarm(r.def) * mods.unitDmg;
    if (r.def.traits.healer) mend += r.def.traits.healer.rate;
    total += r.hp;
  }
  out.lost = 0;
  // A blow that goes right through (Hard to Believe) is a blow not taken.
  const blow = monsterDmg * (1 - (mods.believe || 0));
  let hp = monsterHp;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (!(harm > 0) || !(total > 0)) return -1;
    const net = blow - mend;
    const t = net > 0 ? r.hp / net : Infinity;
    if (harm * t >= hp) {
      // Beaten while this one is at the front.
      let left = Math.max(0, r.hp - (net > 0 ? net * (hp / harm) : 0));
      for (let j = i + 1; j < list.length; j++) left += list[j].hp;
      return left / total;
    }
    hp -= harm * t;
    harm -= delveHarm(r.def) * mods.unitDmg;
    if (r.def.traits.healer) mend -= r.def.traits.healer.rate;
    out.lost += r.def.cost || 0;
  }
  return -1;
}

// How far from (x, y) the way (ux, uy) runs before it leaves a W by H map (Call Mom's flight is cut
// short there: see specials.js).
function toEdge(x, y, ux, uy, W, H) {
  let t = Infinity;
  if (ux > 1e-9) t = Math.min(t, (W - x) / ux); else if (ux < -1e-9) t = Math.min(t, -x / ux);
  if (uy > 1e-9) t = Math.min(t, (H - y) / uy); else if (uy < -1e-9) t = Math.min(t, -y / uy);
  return Math.max(0, t);
}
// Fighting worth, before cost: health times harm, square-rooted, with a nod to its tricks.
function quality(def) {
  let q = QUALITY.get(def);
  if (q !== undefined) return q;
  const tr = def.traits;
  const role = roleOf(def);
  if (role === 'support' || role === 'keg') q = 40;
  // A ram only knocks on buildings. A catapult fights units too, so it is rated like any fighter.
  else if (role === 'siege' && tr.buildingsOnly) q = 60;
  else {
    q = Math.sqrt(def.hp * Math.max(2, def.dmg / def.cd));
    if (def.range > 0) q *= 1.3;        // it shoots from behind the line
    if (tr.splash) q *= SPLASH_WORTH;
    if ((def.pop || 1) > 1) q *= 1 + BIG_WORTH * ((def.pop || 1) - 1);
    if (tr.dodge) q *= 1 + tr.dodge * 0.6;
    if (tr.charge) q *= 1.15;
    if (tr.berserk) q *= 1.1;
    if (tr.coat) q *= COAT_WORTH;
    if (tr.chain) { let j = 0, f = 1; for (let i = 0; i < tr.chain.jumps; i++) { f *= tr.chain.falloff; j += f; } q *= 1 + CHAIN_WORTH * j; }
    if (tr.chill) q *= 1.1;
    if (tr.burnAura) q *= BURN_WORTH;
    if (tr.hex) q *= HEX_WORTH;
    if (tr.litter) q *= LITTER_WORTH;
    if (tr.mendAura) q *= MEND_WORTH;
    if (tr.reborn) q *= Math.sqrt(1 + tr.reborn);
    if (tr.flies) q *= FLY_WORTH;
    if (tr.sneaky) q *= SNEAKY_WORTH;
    if (def.vsBuildings > 1) q *= 1.1;
  }
  QUALITY.set(def, q);
  return q;
}

// What a unit costs, for the worth it brings: money, or pop once the cap is close.
function priceOf(def, cost, tight) {
  return tight ? Math.pow(def.pop || 1, 0.8) * Math.pow(cost, 0.2) : Math.pow(cost, 0.85) * Math.pow(def.pop || 1, 0.15);
}

// How much a unit on the map is worth, as money.
function worth(u) {
  const cost = u.def.cost || 20;
  const share = u.maxHp > 0 ? u.hp / u.maxHp : 1;
  return cost * share * (u.def.tags.includes('support') ? 0.5 : 1);
}

// How keen a brain is on each upgrade card, before the situation is counted.
// The Veteran and the Mage are new: a middling taste till the balance pass has a look. The second
// building is worth what the first one is to most factions. The super is worth more than any other
// card (with the dice, a little over the best of the rest), so a bot that picks on purpose takes it
// nearly every time it is offered.
const CARD_TASTE = {
  u_veteran: 5, u_mage: 5, u_building2: 4, u_super: 9,
  u_cavalry: 5, u_ram: 6.5, u_catapult: 5.5,
  b_blades: 4.5, b_armor: 4.5, b_boots: 2.5, b_income: 5, b_mines: 1, b_towers: 1.5, b_bricks: 1.5,
  b_bunks: 0.5, b_muster: 3, b_quick: 3, b_loot: 1.5, b_bulk: 4, s_static: 3.5, s_action: 4,
};
// Each faction's taste for its own unlocks, statics, and actions, by unit key or building kind.
// The helpers' and the Pikeman's and Frostling's cards were 4 to 5: they were weak once, and their
// cards were taken by a third of the players who saw them.
const FACTION_TASTE = {
  elves: { bladedancer: 6.5, longshot: 5, treesinger: 5.5, special: 4, s_static: 3.5, s_action: 4.5 },
  dwarves: { shieldbeard: 6, kegrunner: 5.5, clanker: 6.5, special: 4, s_static: 4, s_action: 4 },
  men: { pikeman: 5.5, knight: 7, bard: 5.5, special: 6, s_static: 4, s_action: 4.5 },
  orcs: { berserker: 6, goblinstack: 6, ogre: 6.5, special: 4, s_static: 5, s_action: 3.5 },
  woodland: { bear: 7, skunk: 5.5, ent: 6, special: 4, s_static: 4, s_action: 4 },
  elementals: { frostling: 5.5, magmabrute: 6.5, stormcaller: 6, special: 4.5, s_static: 3, s_action: 5 },
  // The three newest, till a balance pass has a look. A second building with no taste of its own is
  // worth u_building2's 4. The Hutch's guards and the Wishing Well's mending are worth about what
  // the other first buildings are; the Moon Dial only works where parties stand about. Hard to
  // Believe made stronger turns a fifth of everything aside, a lot of health for one card; a Bigger
  // Swarm is half as many nutria again; a Louder Howl is only a moment longer.
  // The Wrangler was 5.5: one to a party, and cheap, it was under 2% of what hard nutria bots spent.
  nutria: { wrangler: 6.5, mama: 6, capybara: 6, special: 4.5, special2: 3.5, s_static: 4, s_action: 4.5 },
  werewolves: { alpha: 6.5, sheep: 5.5, bigbad: 6, special: 4, special2: 3.5, s_static: 4, s_action: 3.5 },
  mythical: { phoenix: 5.5, griffin: 6, dragon: 6.5, special: 5, special2: 4, s_static: 5, s_action: 4 },
};
// Where each first special building goes. 'front': where the roads come in, like a tower (most of
// them fight, or help fighters, like the Nutria Hutch's guards). 'safe': at the back, out of the way
// (the Market, and the Wishing Well, whose money and mending work anywhere). 'gather': as near as can
// be to where its parties stand about, just outside the gate (the Moon Dial, which helps only those
// near it: the guard, waves coming out, and defenders).
const SPECIAL_AT = {
  elves: 'front', dwarves: 'front', men: 'safe', orcs: 'front', woodland: 'front', elementals: 'front',
  nutria: 'front', werewolves: 'gather', mythical: 'safe',
};
// Where each second special building goes. 'front': where the roads come in, like a tower (the
// Fletchery, the Rude Totem, which needs enemies near it, and the Scarecrow, which wants to be seen).
// 'crowd': among the most of its own buildings it can reach (the Mason's Hut, which mends them).
// 'safe': at the back, out of the way (the Snack Bar, the Humming Crystal, and the Dog Groomer work
// from anywhere). The Mud Wallow and the Sphinx need enemies near them, so they go to the front.
const SPECIAL2_AT = {
  elves: 'front', dwarves: 'crowd', men: 'safe', orcs: 'front', woodland: 'front', elementals: 'safe',
  nutria: 'front', werewolves: 'safe', mythical: 'front',
};

// ------------------------------------------------------------------------------------------------
// The bots
// ------------------------------------------------------------------------------------------------

export function createBots(game, opts = {}) {
  const brains = new Map();
  const isLevel = (d) => typeof d === 'string' && Object.hasOwn(DIFFICULTY, d);
  const override = isLevel(opts.difficulty) ? opts.difficulty : null;
  const zoneWay = new Map();   // `${slot}:${zone}` -> road distance from that gate to the zone
  const doorWay = new Map();   // `${slot}:${door}` -> { length, along, gather }: the road from that gate to a
                               // dungeon's door, points along it to look for trouble on, and where to gather

  function adopt(playerId, o = {}) {
    const p = game.players[playerId];
    if (!p) return null;
    const difficulty = isLevel(o.difficulty) ? o.difficulty
      : override || (isLevel(p.difficulty) ? p.difficulty : isLevel(game.difficulty) ? game.difficulty : 'normal');
    const style = typeof o.style === 'string' && Object.hasOwn(STYLES, o.style) ? o.style : 'balanced';
    const level = DIFFICULTY[difficulty];
    // tune: numbers to lay over the behaviour, for balance tools and experiments. Either flat, or
    // one set for each level: { normal: { waveGap: 40 } }.
    const k = Object.assign(behaviour(level, style, game.onCouch(playerId), game.withPeople()), tuning(opts.tune, difficulty), tuning(o.tune, difficulty));
    const rng = makeRng(((game.seed >>> 0) * 7919 + (playerId + 1) * 104729 + 17) >>> 0);
    const brain = {
      id: playerId, difficulty, style, level, k, rng,
      plan: 'getting its boots on',
      notes: [],                               // [{ t, round, text }]: what it decided, for logs
      t: 0.2 + rng() * k.think,                // seconds until it thinks again (staggered)
      tasks: ['guard', 'fill', 'fill'],        // what each party is doing (see the top of this file)
      orders: [null, null, null],              // the last order each party got: { x, y, t }
      dutyAt: [0, 0, 0],                       // when each party was last called home to defend
      fill: Y,                                 // the attack party being filled
      target: null, targetAt: -99,
      recent: [],                              // routes marched lately, newest last
      alarm: false, alarmAt: -99, calmAt: -99, lastThreat: -99, threats: 0, firstSeen: -1,
      homeThreats: 0,                          // the times real trouble came to its home zone (for walls)
      zone: -1, zoneRetry: 0, zoneSafe: null,
      walls: new Map(),                        // zone index -> { n: walls put up round it, down: when it saw the last gone }
      delves: [null, null, null],              // a party sent into a dungeon: { door (its index), at (when sent), eta
                                               // (when it should get there), stage ('gather', short of the door, or
                                               // 'door'), went (some went in), pounce (sent to wait for an enemy
                                               // inside), waited (when it got there, or -1) }, or null
      delveRetry: 0,                           // no new trip into a dungeon before this time
      raids: [null, null, null],               // a party sent to knock down a greedy target's mines (punishBuy):
                                               // the id of the mine it is after, or null
      seen: { total: 0, ranged: 0, mounted: 0, siege: 0, melee: 0, pikes: 0 },
      waves: 0, lastWave: -99, readySince: -1, superSince: -1,
      refused: {},
      saving: null,
      helpAt: 0,
    };
    brains.set(playerId, brain);
    return brain;
  }

  function release(playerId) {
    return brains.delete(playerId);
  }

  function step(dt) {
    if (!(dt > 0) || game.phase === 'over') return;
    for (const b of brains.values()) {
      const p = game.players[b.id];
      if (!p || !p.alive) { b.plan = 'gone home for a snack'; continue; }
      if (game.phase === 'intermission') {
        if (p.offers && p.offers.length && !p.picked) pickCard(b, p);
        continue;
      }
      if (game.phase !== 'fight') continue;
      b.t -= dt;
      if (b.t > 0) continue;
      b.t += b.k.think * (0.85 + 0.3 * b.rng());
      if (b.t < 0.05) b.t = 0.05;
      think(b, p);
    }
  }

  // ----------------------------------------------------------------------------------------------
  // Little helpers
  // ----------------------------------------------------------------------------------------------

  function note(b, text) {
    b.notes.push({ t: game.time, round: game.round, text });
    if (b.notes.length > NOTES_MAX) b.notes.splice(0, b.notes.length - NOTES_MAX / 2);
  }

  // Every command goes through here, so a brain can count what it was told no.
  function send(b, cmd) {
    const res = game.command(b.id, cmd);
    if (!res.ok) b.refused[res.reason] = (b.refused[res.reason] || 0) + 1;
    return res.ok;
  }

  const gateOf = (keep) => game.nav.nodes.get(game.map.slots[keep.slot].node);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function zoneDistance(slot, zi) {
    const key = `${slot}:${zi}`;
    let d = zoneWay.get(key);
    if (d === undefined) {
      const gate = game.nav.nodes.get(game.map.slots[slot].node);
      const z = game.zones[zi];
      d = game.nav.path(gate, z).length;
      zoneWay.set(key, d);
    }
    return d;
  }

  // The road from a seat's gate to a dungeon's door: its length, a point every DOOR_LOOK along it
  // (the door itself last), where trouble on the way would be, and the point DOOR_GATHER short of the
  // door where a party gathers.
  function doorRoad(slot, d) {
    const key = `${slot}:${d.index}`;
    let w = doorWay.get(key);
    if (w === undefined) {
      const gate = game.nav.nodes.get(game.map.slots[slot].node);
      const way = game.nav.path(gate, d);
      const along = [];
      let run = 0;
      for (let i = 1; i < way.points.length; i++) {
        const a = way.points[i - 1], c = way.points[i];
        run += Math.hypot(c.x - a.x, c.y - a.y);
        if (run >= DOOR_LOOK) { along.push({ x: c.x, y: c.y }); run = 0; }
      }
      along.push({ x: d.x, y: d.y });
      // DOOR_GATHER back along the road from the door, where a party gathers to go in together.
      let gather = way.points[0], back = 0;
      for (let i = way.points.length - 1; i > 0; i--) {
        const a = way.points[i], c = way.points[i - 1];
        const seg = Math.hypot(c.x - a.x, c.y - a.y);
        if (back + seg >= DOOR_GATHER) {
          const t = (DOOR_GATHER - back) / (seg || 1);
          gather = { x: a.x + (c.x - a.x) * t, y: a.y + (c.y - a.y) * t };
          break;
        }
        back += seg;
      }
      w = { length: way.length, along, gather: { x: gather.x, y: gather.y } };
      doorWay.set(key, w);
    }
    return w;
  }

  // ----------------------------------------------------------------------------------------------
  // 1. Looking round
  // ----------------------------------------------------------------------------------------------

  function see(b, p) {
    const team = p.team;
    const home = game.buildingById(p.home);
    const S = {
      p, team, home, time: game.time,
      keep: p.keep !== null ? game.buildingById(p.keep) : null,
      parties: [0, 1, 2].map(() => ({ units: [], value: 0, x: 0, y: 0, near: 0, nearValue: 0, engaged: 0, sieging: 0 })),
      buildings: [], foeBuildings: [], engaged: [], foes: [],
      threat: { value: 0, n: 0, x: 0, y: 0, siege: 0, asset: null, keep: false, far: false },
      gateKnocked: false,     // a gate of its home's wall knocked on (defend says, for a brain with gateHome)
      comp: { total: 0, ranged: 0, mounted: 0, siege: 0, melee: 0, pikes: 0 },
      front: { x: 0, y: -1 },
      spots: null,
      zoneSafe: new Map(),
      zoneQuiet: new Map(),   // zones of ours with no enemy near
      crowd: new Map(),       // spot index -> worth of the enemies near it
    };
    for (const bd of game.buildings) {
      if (bd.dead) continue;
      if (bd.owner === p.id) S.buildings.push(bd);
      else if (bd.team !== team) S.foeBuildings.push(bd);
    }
    // Trouble near home also counts at a host's keep while on the couch.
    const assets = S.buildings.slice();
    if (home && home.owner !== p.id) assets.push(home);

    // Which way the enemy is: toward the nearest enemy keep.
    if (home) {
      let best = null, bestD = Infinity;
      for (const q of game.players) {
        if (!q.alive || q.team === team || q.keep === null) continue;
        const k = game.buildingById(q.keep);
        if (!k) continue;
        const d = dist(k, home);
        if (d < bestD) { bestD = d; best = k; }
      }
      if (best) { const d = bestD || 1; S.front = { x: (best.x - home.x) / d, y: (best.y - home.y) / d }; }
    }

    const near = [];   // [unit, the asset it is nearest, its worth] for enemies near our stuff
    for (const u of game.units) {
      if (u.dead) continue;
      if (u.team === team) {
        if (u.owner !== p.id) continue;
        if (u.party !== null) {
          const sp = S.parties[u.party];
          const v = worth(u);
          sp.units.push(u);
          sp.value += v;
          sp.x += u.x; sp.y += u.y;
          if (u.tgt) sp.engaged++;
          if (u.sieging) sp.sieging++;
          // At home means holding near the keep, not just walking out of the gate on a march.
          if (home && u.job !== 'march' && dist(u, home) < HOME_NEAR) { sp.near++; sp.nearValue += v; }
        }
        if (u.tgt && u.tgt.team !== team) S.engaged.push(u);
        continue;
      }
      S.foes.push(u);
      const c = S.comp, def = u.def;
      c.total++;
      if (def.tags.includes('mounted')) c.mounted++;
      if (def.tags.includes('siege')) c.siege++;
      else if (def.range > 0) c.ranged++;
      else c.melee++;
      if (def.traits.bonus && def.traits.bonus.mounted) c.pikes++;
      // Is it near something of ours?
      // A shooter that reaches farther than an archer counts from farther out: Longshots picked
      // buildings apart from beyond where a brain looked for trouble, and nobody came.
      let at = null, nd = Infinity;
      const far = def.tags.includes('siege') ? 0 : Math.max(0, (def.range || 0) - 180);
      for (const a of assets) {
        const d = Math.hypot(u.x - a.x, u.y - a.y) - a.radius;
        const reach = (a.kind === 'keep' ? 330 : 250) + far;
        if (d < reach && d < nd) { nd = d; at = a; }
      }
      if (at) near.push([u, at, worth(u) * (def.tags.includes('siege') ? 1.5 : 1)]);
    }
    for (const sp of S.parties) if (sp.units.length) { sp.x /= sp.units.length; sp.y /= sp.units.length; }
    if (near.length) troubleAt(S, near);

    // Remember what the enemy fields, slowly, so one odd unit does not change everything.
    const c = S.comp, m = b.seen;
    if (c.total > 0) {
      const w = 0.35;
      for (const key of ['ranged', 'mounted', 'siege', 'melee', 'pikes']) m[key] = m[key] * (1 - w) + (c[key] / c.total) * w;
      m.total = m.total * (1 - w) + c.total * w;
    }

    // Zones of ours that are safe to build in.
    for (const z of game.zones) {
      if (z.owner !== p.id || z.home === p.id) continue;
      let danger = 0;
      for (const u of S.foes) if (Math.hypot(u.x - z.x, u.y - z.y) < z.r + 260) danger += worth(u);
      const guarded = b.zone === z.index && b.tasks[B] === 'zone' && S.parties[B].units.length >= 2;
      let tower = false;
      for (const bd of S.buildings) if (bd.zone === z.index && bd.kind === 'tower' && bd.built >= 1) tower = true;
      // A finished wall of its own keeps the zone as safe as a tower does.
      const w = z.wall !== null ? game.wallById(z.wall) : null;
      const walled = !!w && w.owner === p.id && w.built >= 1;
      let behind = false;
      if (home) {
        const mineD = dist(z, home);
        behind = true;
        for (const q of game.players) {
          if (!q.alive || q.team === team || q.keep === null) continue;
          const k = game.buildingById(q.keep);
          if (k && dist(z, k) < mineD * 1.4) behind = false;
        }
      }
      S.zoneSafe.set(z.index, danger < 50 && (guarded || tower || walled || behind));
      S.zoneQuiet.set(z.index, danger < 50);
    }
    return S;
  }

  // One spot of trouble at a time: the keep if it is under real attack, else wherever is busiest.
  // Fills S.threat with the worth, count, and middle of the enemies there, and what they are near.
  function troubleAt(S, near) {
    const by = new Map();
    for (const [, a, v] of near) by.set(a, (by.get(a) || 0) + v);
    let main = null, mainV = 0, total = 0;
    for (const [a, v] of by) {
      total += v;
      if (v > mainV) { mainV = v; main = a; }
    }
    for (const [a, v] of by) if (a.kind === 'keep' && v >= total * 0.3) main = a;
    const T = S.threat;
    let tx = 0, ty = 0;
    for (const [u, a, v] of near) {
      if (a !== main && Math.hypot(a.x - main.x, a.y - main.y) > 600) continue;
      T.value += v; T.n++;
      tx += u.x * v; ty += u.y * v;
      if (u.def.tags.includes('siege')) T.siege++;
      if (a.kind === 'keep') T.keep = true;
    }
    T.asset = main;
    T.x = tx / T.value; T.y = ty / T.value;
    T.far = S.home ? Math.hypot(main.x - S.home.x, main.y - S.home.y) > 1400 : false;
  }

  // ----------------------------------------------------------------------------------------------
  // The think
  // ----------------------------------------------------------------------------------------------

  function think(b, p) {
    const S = see(b, p);
    b.zoneSafe = S.zoneSafe;   // kept for picking cards, when it does not look round
    if (!S.home) { b.plan = 'looking for a couch'; return; }
    if (b.k.forget > 0 && b.rng() < b.k.forget) {
      b.plan = DAYDREAMS[b.rng.int(DAYDREAMS.length)];
      return;
    }
    b.saving = null;
    b.why = null;
    // A party that marched and has all gone home for snacks is back to filling up.
    for (let i = 0; i < 3; i++) {
      if (b.tasks[i] === 'march' && p.parties[i].state === 'home') b.tasks[i] = i === B ? 'guard' : 'fill';
    }
    defend(b, S);
    help(b, S);
    chooseTarget(b, S);
    zones(b, S);
    spend(b, S);
    raids(b, S);
    army(b, S);
    dungeons(b, S);
    barracks(b, S);
    action(b, S);
    superAbility(b, S);
    b.plan = planText(b, S);
  }

  function planText(b, S) {
    if (b.busy) return b.why || 'defending its keep';
    if (b.why) return b.why;
    if (b.saving) return `saving for ${b.saving}`;
    const party = S.p.parties[b.fill];
    const have = party.reserve.length + S.parties[b.fill].near;
    return `filling party ${PARTIES[b.fill].name} (${have} of ${waveSize(b)})`;
  }

  // ----------------------------------------------------------------------------------------------
  // 2. Defending
  // ----------------------------------------------------------------------------------------------

  function defend(b, S) {
    const T = S.threat;
    const now = S.time;
    b.busy = false;   // true when home needs more than the keep and towers can give
    if (T.value <= 0 || !T.asset) {
      b.firstSeen = -1;
      if (b.alarm && now - b.lastThreat > 7) {
        b.alarm = false;
        b.calmAt = now;
        for (let i = 0; i < 3; i++) if (b.tasks[i] === 'defend') b.tasks[i] = i === B ? 'guard' : 'fill';
        note(b, 'all quiet at home again');
      }
      return;
    }
    b.lastThreat = now;
    if (!b.alarm) {
      // A slow brain takes a moment to look round, the way a person busy elsewhere would.
      if (b.firstSeen < 0) b.firstSeen = now;
      if (now - b.firstSeen < b.k.noticeDelay) return;
      if (b.rng() > b.k.defend) return;
      b.alarm = true;
      b.alarmAt = now;
      b.threats++;
      // Real trouble at home (the keep, or a crowd at something in the home zone) is what makes a
      // brain think of a wall.
      const az = T.asset.zone !== null ? game.zones[T.asset.zone] : null;
      if (T.keep || (az && az.home === S.p.id && T.value >= 80)) b.homeThreats++;
      note(b, `trouble at its ${T.asset.kind === 'keep' ? 'keep' : T.asset.kind}: ${T.n} of them`);
    }

    // What already stands in the way: our units near the trouble, friends' too, and anything that shoots.
    let mine = 0, onDuty = 0;
    forUnitsNear(game, T.x, T.y, 420, (u) => {
      if (u.team !== S.team) return;
      const v = worth(u);
      mine += v;
      if (u.owner === S.p.id && u.party !== null && b.tasks[u.party] === 'defend') onDuty += v;
    });
    for (const bd of S.buildings) {
      if (bd.built < 1 || !bd.def.shoots) continue;
      if (Math.hypot(bd.x - T.x, bd.y - T.y) < (bd.kind === 'keep' ? 300 : 260)) mine += bd.kind === 'keep' ? 160 : 90;
    }
    const keepHurt = S.keep ? 1 - S.keep.hp / S.keep.maxHp : 0;
    // A gate of its home's wall knocked down to gateHome of its health is as bad as siege at the
    // keep, for a brain with gateHome: when a gate falls, the whole wall comes down with it.
    const gate = b.k.gateHome > 0 && T.asset.kind === 'wall' && T.asset.zone !== null && game.zones[T.asset.zone].home === S.p.id
      && T.asset.hp < T.asset.maxHp * b.k.gateHome;
    S.gateKnocked = gate;
    const sieged = (T.keep && T.siege > 0) || gate;
    const small = !T.keep && !gate && T.value < 45 && T.asset.hp > T.asset.maxHp * 0.6;
    // Parties on duty go back to their own work once the keep, the towers, and everyone else can
    // manage without them, even if a few visitors are still about.
    // Duty also runs out after a while, unless it is the keep itself (or its gate) that is in
    // trouble: a brain that only ever defends never wins, and the game never ends.
    const release = small || T.value * b.k.margin <= mine - onDuty;
    for (let i = 0; i < 3; i++) {
      if (b.tasks[i] !== 'defend') continue;
      if (release || (now - b.dutyAt[i] > 45 && !sieged)) b.tasks[i] = i === B ? 'guard' : 'fill';
    }
    let need = T.value * b.k.margin - mine;
    if (sieged) need = Math.max(need, T.value * 0.6);
    // One lost wanderer poking a mine is not worth calling anybody home for.
    if (small) need = 0;
    if (need <= 0) { b.why = 'watching the keep shoot at visitors'; return; }
    b.busy = true;

    let point = defensePoint(S, T);
    // Outnumbered: a crowd worth more than fallBack times all it could bring is met beside the keep,
    // where the keep and the towers fight too, not out by a mine it would only lose there anyway.
    if (b.k.fallBack > 0 && S.keep && !T.keep && !gate) {
      let could = mine;
      for (let j = 0; j < 3; j++) could += S.parties[j].nearValue + reserveValue(S.p, S.p.parties[j]);
      if (T.value > b.k.fallBack * could) point = keepGuard(S, T);
    }
    // Who can come: parties at home first, party B before the others.
    const order = [B, b.fill, b.fill === Y ? X : Y];
    const sendList = [];
    const skipped = [];   // full waves left on task
    for (const i of order) {
      if (need <= 0) break;
      const party = S.p.parties[i];
      const sp = S.parties[i];
      const reserve = reserveValue(S.p, party);
      let value;
      if (party.state === 'marching' || b.tasks[i] === 'delve') {
        // A party out on a march, or off to a dungeon, only turns back when the keep is in real
        // danger (or its gate is knocked on), and it is not far. Those in a dungeon cannot hear it.
        if (!(((b.k.recall && T.keep && keepHurt > 0.35) || gate) && sp.units.length && dist(sp, S.home) < 1800)) continue;
        value = sp.value + reserve;
      } else if (T.far && i !== B) {
        continue;   // the parties at home stay home for trouble far away; party B and new recruits go
      } else if (i !== B && b.tasks[i] !== 'defend' && party.reserve.length + sp.near >= waveSize(b) && !(T.keep && (T.siege > 0 || keepHurt > 0.15)) && !gate) {
        skipped.push(i);
        continue;   // a full wave is about to march; it stays on task unless the keep itself is hurting
      } else if (i === B && b.tasks[B] === 'zone') {
        // Party B leaves its zone for the keep, or for trouble close by.
        const z = game.zones[b.zone];
        if (!T.keep && !(z && Math.hypot(z.x - T.x, z.y - T.y) < 900)) continue;
        value = sp.value + reserve;
      } else {
        value = sp.nearValue + reserve + 0.5 * (sp.value - sp.nearValue);
        if (value <= 0) continue;
      }
      sendList.push(i);
      need -= value;
    }
    // Still short, and a full wave waits off the map: it comes out to help rather than wait.
    if (b.k.defendFull) {
      for (const i of skipped) {
        if (need <= 0) break;
        const sp = S.parties[i];
        sendList.push(i);
        need -= sp.nearValue + reserveValue(S.p, S.p.parties[i]) + 0.5 * (sp.value - sp.nearValue);
      }
    }
    // Still short: buy defenders, at the gate, right now.
    let primary = sendList.length ? sendList[0] : B;
    if (need > 0 && b.k.defendBuy > 0) {
      const bought = buyDefenders(b, S, primary, need * b.k.defendBuy);
      if (bought > 0 && !sendList.includes(primary)) sendList.push(primary);
    }
    for (const i of sendList) {
      if (b.tasks[i] !== 'defend') {
        note(b, `party ${PARTIES[i].name} comes home to defend`);
        b.dutyAt[i] = now;
      }
      b.tasks[i] = 'defend';
      giveOrder(b, S, i, point, 140);
    }
    b.why = sendList.length ? `defending with party ${sendList.map((i) => PARTIES[i].name).join(' and ')}` : 'defending its keep';
  }

  // ----------------------------------------------------------------------------------------------
  // 2b. Helping a friend
  // ----------------------------------------------------------------------------------------------

  // A crowd at a friend's keep, more than the friend has there: parties at home go to help, and a
  // wave on the road nearby turns to help, the way a friend on the couch would. Two people who
  // sent everything at one bot found its friend never came. Home comes first: not while busy there,
  // and never with a party on duty at home. It sends only as much as the crowd needs.
  function help(b, S) {
    const now = S.time;
    const F = b.k.help > 0 && !b.busy ? friendTrouble(b, S) : null;
    if (!F) {
      if (b.helpAt > 0 && now - b.helpAt > 8) {
        for (let i = 0; i < 3; i++) if (b.tasks[i] === 'help') b.tasks[i] = i === B ? 'guard' : 'fill';
        b.helpAt = 0;
        note(b, 'its friend is safe again');
      }
      return;
    }
    b.helpAt = now;
    const k = F.keep;
    const d = Math.hypot(F.x - k.x, F.y - k.y) || 1;
    const step = Math.min(d, 200);
    const point = { x: k.x + ((F.x - k.x) / d) * step, y: k.y + ((F.y - k.y) / d) * step };
    let need = F.value * b.k.margin - F.have;
    const sent = [];
    // Parties already helping count first, at their full worth wherever they are; parties on duty
    // at home or in a zone stay there.
    const order = [b.fill, b.fill === Y ? X : Y, B].sort((m, n) => (b.tasks[n] === 'help') - (b.tasks[m] === 'help'));
    for (const i of order) {
      if (need <= 0) break;
      const party = S.p.parties[i], sp = S.parties[i];
      let value;
      if (b.tasks[i] === 'zone' || b.tasks[i] === 'defend' || b.tasks[i] === 'delve') continue;
      if (party.state === 'marching') {
        // A wave on the road turns round only if it is near.
        if (!sp.units.length || dist(sp, k) > b.k.helpReach) continue;
        value = sp.value;
      } else {
        value = (b.tasks[i] === 'help' ? sp.value : sp.nearValue) + reserveValue(S.p, party);
        if (value < 60) continue;
      }
      if (b.tasks[i] !== 'help') note(b, `party ${PARTIES[i].name} goes to help ${game.players[k.owner].name}`);
      b.tasks[i] = 'help';
      giveOrder(b, S, i, point, 160);
      sent.push(i);
      need -= value;
    }
    if (sent.length) b.why = `helping ${game.players[k.owner].name} with party ${sent.map((i) => PARTIES[i].name).join(' and ')}`;
  }

  // The friend's keep in the most trouble: enemies near it worth more than what stands with it.
  function friendTrouble(b, S) {
    let best = null;
    for (const q of game.players) {
      if (q.id === S.p.id || !q.alive || q.team !== S.team || q.keep === null) continue;
      const k = game.buildingById(q.keep);
      if (!k) continue;
      let value = 0, have = 160, x = 0, y = 0;   // the keep itself shoots
      forUnitsNear(game, k.x, k.y, 520, (u) => {
        if (u.team === S.team) { if (u.owner !== S.p.id) have += worth(u); return; }
        const v = worth(u);
        value += v; x += u.x * v; y += u.y * v;
      });
      if (value < b.k.helpMin || value <= have) continue;
      if (!best || value - have > best.value - best.have) best = { keep: k, value, have, x: x / value, y: y / value };
    }
    return best;
  }

  function reserveValue(p, party) {
    const units = FACTIONS[p.faction].units;
    let v = 0;
    for (const key of party.reserve) v += units[key].cost;
    return v;
  }

  // Where to meet trouble: between the thing under attack and the attackers, nearer the attackers.
  // Attackers that shoot from far off are met where they stand, or the defenders would wait in
  // their sights.
  function defensePoint(S, T) {
    const a = T.asset;
    const dx = T.x - a.x, dy = T.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    const step = Math.max(Math.min(d, a.kind === 'keep' ? 200 : 120), d - 120 - a.radius);
    return { x: a.x + (dx / d) * step, y: a.y + (dy / d) * step };
  }

  // A spot just outside the keep, toward the trouble, well inside the keep's reach.
  function keepGuard(S, T) {
    const k = S.keep, dx = T.x - k.x, dy = T.y - k.y;
    const d = Math.hypot(dx, dy) || 1, step = Math.min(d, k.radius + 70);
    return { x: k.x + (dx / d) * step, y: k.y + (dy / d) * step };
  }

  function buyDefenders(b, S, i, need) {
    const p = S.p;
    let bought = 0, guard = 0;
    while (need > 0 && guard++ < 12) {
      const pick = chooseUnit(b, S, i, 'defend');
      if (!pick) break;
      if (p.gold + 1e-9 < pick.cost) break;
      if (!send(b, { type: 'recruit', unit: pick.key, party: i })) break;
      need -= pick.cost;
      bought++;
    }
    return bought;
  }

  // Sends party i to hold (x, y), unless it was just told the same thing and has nobody new to bring.
  function giveOrder(b, S, i, at, slack = 120) {
    const p = S.p;
    const party = p.parties[i];
    const sp = S.parties[i];
    if (!party.reserve.length && !sp.units.length) return false;
    const last = b.orders[i];
    const waiting = party.reserve.length - Math.max(0, party.muster);
    if (last && party.state === 'holding' && Math.hypot(last.x - at.x, last.y - at.y) < slack && waiting <= 0) return false;
    if (last && game.time - last.t < 4 && Math.hypot(last.x - at.x, last.y - at.y) < slack * 2 && waiting <= 1) return false;
    // An order takes everyone off what they are hitting. So while a party fights near the spot, new
    // recruits wait at the gate a few seconds and come out together.
    if (last && party.state === 'holding' && sp.engaged > 0 && Math.hypot(last.x - at.x, last.y - at.y) < slack
        && game.time - last.t < 6) return false;
    if (!send(b, { type: 'order', party: i, x: at.x, y: at.y })) return false;
    b.orders[i] = { x: at.x, y: at.y, t: game.time };
    return true;
  }

  // ----------------------------------------------------------------------------------------------
  // 3. Choosing whom to attack
  // ----------------------------------------------------------------------------------------------

  function chooseTarget(b, S) {
    const targets = game.targetsFor(b.id);
    if (!targets.length) { b.target = null; return; }
    const still = targets.includes(b.target);
    if (still && (targets.length === 1 || S.time - b.targetAt < 30)) return;
    // Ganging up: units of our side already marching on each keep.
    const pressure = new Map();
    for (const u of game.units) {
      if (u.dead || u.team !== S.team || !u.goal || u.job !== 'march') continue;
      pressure.set(u.goal.owner, (pressure.get(u.goal.owner) || 0) + 1);
    }
    // Friends who are bots say whom they are after, too.
    const friends = new Map();
    for (const o of brains.values()) {
      if (o === b || o.target === null || game.players[o.id].team !== S.team || !game.players[o.id].alive) continue;
      friends.set(o.target, (friends.get(o.target) || 0) + 1);
    }
    const routes = game.routesFor(b.id);
    let best = null, bestS = Infinity;
    for (const id of targets) {
      const q = game.players[id];
      const k = game.buildingById(q.keep);
      if (!k) continue;
      let len = Infinity;
      for (const r of routes) if (r.target === id && r.length < len) len = r.length;
      if (len === Infinity) len = dist(k, S.home) * 1.3;
      let score = (k.hp / k.maxHp) * 2 + len / 2500 + b.rng() * 0.3
        - b.k.gang * (Math.min(30, pressure.get(id) || 0) / 15 + 0.5 * (friends.get(id) || 0));
      if (id === b.target) score -= 0.4;
      if (q.exiled) score += 0.2;
      if (score < bestS) { bestS = score; best = id; }
    }
    if (best !== null && best !== b.target) note(b, `picks on ${game.players[best].name}`);
    b.target = best;
    b.targetAt = S.time;
  }

  // ----------------------------------------------------------------------------------------------
  // 4. Zones
  // ----------------------------------------------------------------------------------------------

  function zones(b, S) {
    const p = S.p;
    const sp = S.parties[B];
    const party = p.parties[B];
    if (b.tasks[B] === 'march') {
      // Off with a big push. Back to guard duty once they have all gone home for snacks.
      if (sp.units.length || party.reserve.length) return;
      b.tasks[B] = 'guard';
    }
    if (b.tasks[B] === 'zone') {
      const z = game.zones[b.zone];
      // Taken by a friend, or walled against us: a zone with a wall round it cannot be taken, and
      // party B is no siege force.
      const lost = !z || (z.owner !== null && z.owner !== p.id && game.players[z.owner].team === S.team) || walledAgainst(S, z);
      let danger = 0;
      if (z) for (const u of S.foes) if (Math.hypot(u.x - z.x, u.y - z.y) < z.r + 200) danger += worth(u);
      const wiped = !sp.units.length && !party.reserve.length;
      if (lost || wiped || danger > (sp.value + 1) * 1.6) {
        note(b, wiped ? `party B went home from ${z ? z.name : 'the zone'} for snacks` : `party B leaves ${z ? z.name : 'the zone'}`);
        b.tasks[B] = 'guard';
        b.zone = -1;
        b.zoneRetry = S.time + 45;
        return;
      }
      if (z.owner === p.id) b.why = `party B holding ${z.name}`;
      else b.why = `party B taking ${z.name}`;
      // Bring out anyone new.
      if (party.reserve.length >= 2) giveOrder(b, S, B, z, 200);
      return;
    }
    if (b.tasks[B] !== 'guard' || b.busy) return;
    const size = sp.units.length + party.reserve.length;
    const strength = sp.value + reserveValue(p, party);
    // A zone of its own with enemies come to take it: party B goes to keep it, if it is a match for
    // them (holdZones). The camp on the castle map lost a flank field to the castle's party B in
    // the first three minutes of every game watched, and never went to keep it. Not just after it
    // left a zone (zoneRetry), and not while home is in trouble: it flipped between going and
    // leaving, or going and coming home, every second or so, and each order took everyone off
    // their fight.
    if (b.k.holdZones && size >= 2 && S.time >= b.zoneRetry && !b.alarm) {
      let keep = null, keepD = 0;
      for (const z of game.zones) {
        if (z.owner !== p.id || z.home !== null || walledAgainst(S, z)) continue;
        let danger = 0;
        for (const u of S.foes) if (Math.hypot(u.x - z.x, u.y - z.y) < z.r + 60) danger += worth(u);
        if (danger > 0 && danger * b.k.holdZones <= strength && danger > keepD) { keepD = danger; keep = z; }
      }
      if (keep && giveOrder(b, S, B, keep, 100)) {
        b.tasks[B] = 'zone';
        b.zone = keep.index;
        note(b, `party B goes to keep ${keep.name}`);
        b.why = `party B keeping ${keep.name}`;
        return;
      }
    }
    if (S.time < b.k.zoneFrom || S.time < b.zoneRetry) return;
    if (size < Math.max(2, b.k.hold)) return;
    let best = null, bestS = Infinity;
    for (const z of game.zones) {
      if (z.home !== null) continue;
      if (z.owner !== null && game.players[z.owner].team === S.team) continue;
      if (walledAgainst(S, z)) continue;
      let danger = 0;
      for (const u of S.foes) if (Math.hypot(u.x - z.x, u.y - z.y) < z.r + 300) danger += worth(u);
      let towers = 0;
      for (const bd of S.foeBuildings) if (bd.zone === z.index) towers += bd.def.shoots ? 2 : 1;
      if (danger > strength * 0.6) continue;
      if (towers > 0 && (size < 5 || towers > 2)) continue;
      const score = zoneDistance(S.home.slot, z.index) + danger * 4 + towers * 400 + b.rng() * 200;
      if (score < bestS) { bestS = score; best = z; }
    }
    if (!best) return;
    if (giveOrder(b, S, B, best, 100)) {
      b.tasks[B] = 'zone';
      b.zone = best.index;
      note(b, `party B sets off to take ${best.name}`);
      b.why = `party B taking ${best.name}`;
    }
  }

  // True when another side has a wall round zone z, up or going up.
  function walledAgainst(S, z) {
    if (!z || z.wall === null) return false;
    const w = game.wallById(z.wall);
    return !!w && w.team !== S.team;
  }

  // ----------------------------------------------------------------------------------------------
  // 5. Spending
  // ----------------------------------------------------------------------------------------------

  function spend(b, S) {
    const p = S.p;
    let buys = 0;
    shopping: while (buys < b.k.maxBuys) {
      for (const want of wants(b, S)) {
        if (p.gold + 1e-9 < want.cost) {
          if (want.save) { b.saving = want.label; return; }
          continue;   // not worth the wait: see what else is on the list
        }
        let ok;
        if (want.kind === 'build') {
          ok = send(b, { type: 'build', kind: want.key, spot: want.spot });
          if (ok) { S.spots = null; note(b, `builds ${want.label}${want.zoneName ? ` in ${want.zoneName}` : ''}`); }
        } else if (want.kind === 'wall') {
          ok = send(b, { type: 'wall', zone: want.zone });
          if (ok) {
            const was = b.walls.get(want.zone);
            b.walls.set(want.zone, { n: (was ? was.n : 0) + 1, down: null });
            note(b, `puts up ${want.label} round ${want.zoneName}`);
          }
        } else ok = send(b, { type: 'recruit', unit: want.key, party: want.party });
        if (!ok) return;
        buys++;
        continue shopping;   // something changed: read the list again from the top
      }
      return;
    }
  }

  // What it wants, most wanted first: { kind, key, spot | party, cost, save, label }, or for a
  // wall { kind: 'wall', zone, cost, save, label, zoneName }.
  function* wants(b, S) {
    const p = S.p, k = b.k, t = S.time;
    const owned = p.owned;

    // The special buildings come first once they are unlocked: they are the faction's pride and joy,
    // and a spot that comes free should go to them before anything else.
    for (const kind of ['special', 'special2']) {
      if (p.unlocked[kind] && owned[kind] < 1 && owned.mine >= 1 && !b.busy) {
        const w = buildWant(b, S, kind, true);
        if (w) yield w;
      }
    }
    // An enemy digging mine after mine with nobody to guard them, early on: a sharp brain buys a
    // party to visit them with before it digs or builds any more itself (punishBuy).
    if (punishing(b, S)) {
      const w = unitWant(b, S, b.fill, 'attack');
      if (w) { yield { ...w, save: true }; return; }
    }
    // A big crowd waits at the target's home: an army to meet it comes before anything that digs or
    // builds, once there are two mines (holdBuy, with holdHome).
    if (k.holdBuy && owned.mine >= 2 && !p.exiled && massing(b, S)) {
      for (const i of [b.fill, b.fill === Y ? X : Y]) {
        if (b.tasks[i] === 'delve' || p.parties[i].reserve.length >= RULES.reserveMax) continue;
        const w = unitWant(b, S, i, 'attack');
        if (w) { yield { ...w, save: true }; return; }
      }
    }
    // Barracks, on a schedule. A barracks' troops are free, so for a brain that earns a share of
    // what a person earns they are worth more than a mine is: with barracksFirst mines up, the next
    // barracks comes before the next mine.
    const wantBarracks = t < k.barracksAt ? 0 : Math.min(k.maxBarracks, 1 + Math.floor((t - k.barracksAt) / (k.barracksEvery || 260 / Math.max(0.3, k.buildRate))));
    const barracksWanted = owned.barracks < wantBarracks && !b.busy;
    if (barracksWanted && owned.mine >= k.barracksFirst) {
      const w = buildWant(b, S, 'barracks', true);
      if (w) yield w;
    }
    // Mines, on a schedule. Early ones are worth saving for. A guest on a friend's couch has lost
    // its home spots, and fights on with what it earns rather than dig on the road.
    const zonesHeld = countSafeZones(S);
    const wantMines = Math.min(k.maxMines + zonesHeld, 1 + Math.floor(t / k.mineEvery));
    if (owned.mine < wantMines && !b.busy && !p.exiled) {
      const w = buildWant(b, S, 'mine', t < 400 || owned.mine < 2);
      if (w) yield w;
    }
    if (barracksWanted && owned.mine < k.barracksFirst) {
      const w = buildWant(b, S, 'barracks', true);
      if (w) yield w;
    }
    // A Market pays for a second one.
    if (p.unlocked.special) {
      const wantSpecial = p.faction === 'men' && t > 500 ? 2 : 1;
      if (owned.special < wantSpecial && !b.busy) {
        const w = buildWant(b, S, 'special', true);
        if (w) yield w;
      }
    }
    // A tower for a zone we hold, and towers at home when we keep being visited.
    const zoneTower = towerWantedInZone(b, S);
    if (zoneTower) yield zoneTower;
    // (Not for a guest on a friend's couch: it has no home spots left, and would save for ever.)
    // A target with a barracks on every spot sends free troops for ever: towers at home meet them
    // (floodTowers), more than the brain would want otherwise.
    const q = b.target === null ? null : game.players[b.target];
    const flood = k.floodTowers > 0 && q ? Math.floor(Math.max(0, q.owned.barracks - 2) / k.floodTowers) : 0;
    const homeTowers = Math.min(k.towerCap + flood, k.towers + flood + (t > 240 && b.k.buildRate >= 0.6 ? 1 : 0) + Math.min(2, Math.floor(b.threats / 3)));
    if (homeTowersOwned(S) < homeTowers && !p.exiled) {
      const w = buildWant(b, S, 'tower', !b.busy);
      if (w) yield w;
    }
    // A wall round home, and round a zone it holds.
    yield* wallWants(b, S, homeTowers);

    // Units: party B first, up to its size, while it guards or holds a zone.
    const party = p.parties[B];
    const sizeB = S.parties[B].units.length + party.reserve.length;
    if ((b.tasks[B] === 'guard' || b.tasks[B] === 'zone') && sizeB < b.k.hold) {
      const w = unitWant(b, S, B, 'hold');
      if (w) yield w;
    }
    // Then the party being filled for the next wave, then the one after it.
    const target = waveSize(b);
    // (Not one off to a dungeon: a recruit would only wait at home for it.)
    for (const i of [b.fill, b.fill === Y ? X : Y]) {
      if (b.tasks[i] === 'delve') continue;
      const fp = p.parties[i];
      const have = fp.reserve.length + S.parties[i].near;
      if (have < target && fp.reserve.length < RULES.reserveMax) {
        const w = unitWant(b, S, i, 'attack');
        if (w) yield w;
      }
    }
    // Rich, and nothing left to recruit: more buildings, wherever there is room. Barracks first
    // when the parties are full, since their troops need no room in them.
    const rich = b.k.rich + b.k.richStep * game.round;
    if (p.gold > rich) {
      const capped = p.pop >= p.popCap - 2;
      const kinds = capped ? ['barracks', 'tower', 'mine'] : ['tower', 'mine', 'barracks'];
      for (const kind of kinds) {
        if (kind === 'mine' && (owned.mine >= k.maxMines + zonesHeld + 2 || p.gold > 900)) continue;
        if (kind === 'barracks' && owned.barracks >= k.maxBarracks + (capped ? 3 : 1)) continue;
        if (kind === 'tower' && owned.tower >= k.towerCap + 2 * zonesHeld + k.towers) continue;
        const w = buildWant(b, S, kind, false, capped);
        if (w) yield w;
      }
      // Or a bigger next wave, for a brain that thinks that far ahead.
      if (b.k.skill < 0.5) return;
      for (const i of [b.fill, b.fill === Y ? X : Y, B]) {
        if (p.parties[i].reserve.length >= RULES.reserveMax || b.tasks[i] === 'delve') continue;
        const w = unitWant(b, S, i, i === B ? 'hold' : 'attack');
        if (w && w.cost <= p.gold) yield w;
      }
    }
  }

  function countSafeZones(S) {
    let n = 0;
    for (const safe of S.zoneSafe.values()) if (safe) n++;
    return n;
  }

  function homeTowersOwned(S) {
    let n = 0;
    for (const bd of S.buildings) if (bd.kind === 'tower' && game.zones[bd.zone] && game.zones[bd.zone].home === S.p.id) n++;
    return n;
  }

  function towerWantedInZone(b, S) {
    if (b.k.buildRate < 0.5) return null;
    // Safe zones first. Then a quiet zone with nobody guarding it may have its first tower too,
    // since the tower is what makes it safe. That one is bought only with money to spare.
    for (const pass of [true, false]) {
      for (const [zi, safe] of S.zoneSafe) {
        if (safe !== pass || !S.zoneQuiet.get(zi)) continue;
        let has = false;
        for (const bd of S.buildings) if (bd.zone === zi && bd.kind === 'tower') has = true;
        if (has) continue;
        const spot = bestSpot(b, S, 'tower', zi);
        if (spot < 0) continue;
        const cost = game.costOf(S.p.id, 'tower');
        if (!safe && S.p.gold + 1e-9 < cost) continue;
        return { kind: 'build', key: 'tower', spot, cost, save: safe, label: 'a tower', zoneName: game.zones[zi].name };
      }
    }
    return null;
  }

  // A wall round home once trouble has come there often enough (wallAfter) and the towers it wants
  // at home are up (or there is no spot left for them), or from wallRound on anyway. A home that
  // started walled (the castle's) is walled again as soon as it can be, for a brain with wallStart:
  // it was built to be. Then, for a brain with wallZones, a wall round a quiet zone it holds and has
  // built in, with money to spare.
  function* wallWants(b, S, homeTowers) {
    const p = S.p, k = b.k;
    if (b.busy || p.exiled) return;
    const home = game.zones.findIndex((z) => z.home === p.id);
    const castle = k.wallStart && home >= 0 && !!game.map.zones[home].startWall;   // (map data, zone for zone)
    const due = (k.wallAfter > 0 && b.homeThreats >= k.wallAfter) || game.round >= k.wallRound || castle;
    if (home >= 0 && due && (castle || !k.wallTowers || homeTowersOwned(S) >= homeTowers || bestSpot(b, S, 'tower', home) < 0)) {
      const w = wallWant(b, S, home, true);
      if (w) yield w;
    }
    if (!k.wallZones || (home >= 0 && game.zones[home].wall === null)) return;
    for (const z of game.zones) {
      if (z.home !== null || z.owner !== p.id || z.wall !== null || !S.zoneQuiet.get(z.index)) continue;
      if (!S.buildings.some((bd) => bd.zone === z.index && bd.built >= 1 && bd.kind !== 'wall')) continue;
      const w = wallWant(b, S, z.index, false);
      if (w && p.gold >= w.cost + 150) { yield w; return; }
    }
  }

  // A wall round zone zi, or null: not while it cannot be had (but for the money), while enemies
  // stand at the ring, or within a minute of seeing the last one round it gone, or once it has come
  // down too often.
  function wallWant(b, S, zi, save) {
    const can = game.canWall(S.p.id, zi);
    if (!can.ok && can.reason !== 'gold') return null;
    const was = b.walls.get(zi);
    if (was) {
      if (was.down === null) was.down = S.time;   // it may be had again, so the last one is gone
      if (was.n > b.k.wallTries || S.time - was.down < 60) return null;
    }
    const plan = game.wallPlan(zi);
    let danger = 0;
    for (const u of S.foes) if (Math.hypot(u.x - plan.x, u.y - plan.y) < plan.r + 150) danger += worth(u);
    if (danger > 60) return null;
    const cost = game.costOf(S.p.id, 'wall');
    if (!Number.isFinite(cost)) return null;
    return { kind: 'wall', zone: zi, cost, save, label: `a ${FACTIONS[S.p.faction].buildings.wall.name}`, zoneName: game.zones[zi].name };
  }

  function buildWant(b, S, kind, save, anywhere = false) {
    if (!S.p.unlocked[kind]) return null;
    const spot = bestSpot(b, S, kind, -1, anywhere);
    if (spot < 0) return null;
    const cost = game.costOf(S.p.id, kind);
    if (!Number.isFinite(cost)) return null;
    const zone = game.zones[game.spots[spot].zone];
    const label = kind === 'special' || kind === 'special2' ? FACTIONS[S.p.faction].buildings[kind].name : `a ${kind}`;
    return { kind: 'build', key: kind, spot, cost, save, label, zoneName: zone.home === S.p.id ? null : zone.name };
  }

  // The best free spot for a building, or -1. onlyZone limits it to one zone.
  function bestSpot(b, S, kind, onlyZone, anywhere = false) {
    if (!S.spots) {
      S.spots = [];
      for (const s of game.spots) if (game.canBuild(S.p.id, s.index)) S.spots.push(s);
    }
    const home = S.home;
    const front = S.front;
    const f = FACTIONS[S.p.faction];
    const at = kind === 'special2' ? SPECIAL2_AT[S.p.faction] || 'safe' : kind === 'special' ? SPECIAL_AT[S.p.faction] || 'front' : null;
    const toFront = kind === 'tower' || at === 'front';
    // 'crowd': as near as can be to as many of its own buildings as its aura reaches (not the keep).
    const reach = at === 'crowd' ? ((f.buildings.special2.traits.repairAura || {}).range || 300) : 0;
    // 'gather': as near as can be to where party B guards the gate (see army()).
    let gather = null;
    if (at === 'gather') {
      const gate = gateOf(home);
      gather = { x: gate.x + front.x * 60, y: gate.y + front.y * 60 };
    }
    // Mines may fill all but one spot at home, so a barracks, the special, or a tower can follow.
    let homeMinesFull = false;
    if (kind === 'mine') {
      let mines = 0, spots = 0;
      for (const z of game.zones) if (z.home === S.p.id) spots += z.spots.length;
      for (const bd of S.buildings) if (bd.kind === 'mine' && game.zones[bd.zone] && game.zones[bd.zone].home === S.p.id) mines++;
      homeMinesFull = mines >= spots - 1;
    }
    let best = -1, bestS = Infinity;
    for (const s of S.spots) {
      if (onlyZone >= 0 && s.zone !== onlyZone) continue;
      const z = game.zones[s.zone];
      const homeZone = z.home === S.p.id;
      if (homeZone && homeMinesFull) continue;
      if (!homeZone && onlyZone < 0) {
        if (!S.zoneSafe.get(s.zone)) continue;
        if (kind === 'barracks' && !anywhere) continue;
      }
      const proj = (s.x - home.x) * front.x + (s.y - home.y) * front.y;
      let score = toFront ? -proj : kind === 'barracks' ? -proj * 0.4 : proj;
      if (reach > 0) {
        // Counted afresh: what it bought earlier this think counts too.
        let near = 0;
        for (const bd of game.buildings) {
          if (!bd.dead && bd.owner === S.p.id && bd.kind !== 'keep' && Math.hypot(bd.x - s.x, bd.y - s.y) - bd.radius < reach) near++;
        }
        score = proj * 0.2 - 150 * near;
      }
      if (gather) score = Math.hypot(s.x - gather.x, s.y - gather.y);
      if (!homeZone) score += kind === 'mine' || kind === 'special' || kind === 'special2' ? 200 : 0;
      // Not where enemies stand. A new building starts weak, so it would only fall again and pay
      // them for it.
      if (score < bestS && !crowded(S, s)) { bestS = score; best = s.index; }
    }
    return best;
  }

  // True when more than a few enemies stand near a spot. Counted once a think.
  function crowded(S, s) {
    let v = S.crowd.get(s.index);
    if (v === undefined) {
      v = 0;
      for (const u of S.foes) {
        const dx = u.x - s.x, dy = u.y - s.y;
        if (dx * dx + dy * dy < 350 * 350) v += worth(u);
      }
      S.crowd.set(s.index, v);
    }
    return v > 75;
  }

  // How big a wave it waits for. It grows as the game goes on.
  function waveSize(b) {
    return Math.min(RULES.reserveMax, Math.round(b.k.wave + (game.round - 1) * b.k.waveGrow));
  }

  function unitWant(b, S, i, mix) {
    const pick = chooseUnit(b, S, i, mix);
    if (!pick) return null;
    const income = Math.max(1, S.p.income);
    // Worth a short wait, so it does not spend everything on the cheapest thing every time.
    const save = pick.cost - S.p.gold < income * 8;
    return { kind: 'unit', key: pick.key, party: i, cost: pick.cost, save, label: `a ${FACTIONS[S.p.faction].units[pick.key].name}` };
  }

  // Which unit to add to party i. mix: 'attack', 'hold', or 'defend'. Gives { key, cost } or null.
  function chooseUnit(b, S, i, mix) {
    const p = S.p;
    const f = FACTIONS[p.faction];
    const party = p.parties[i];
    if (party.reserve.length >= RULES.reserveMax) return null;
    const have = { front: 0, ranged: 0, siege: 0, support: 0, keg: 0, all: 0 };
    const kind = {};   // pop of each unit key
    const count = (key) => {
      const def = f.units[key];
      const role = roleOf(def);
      have[role] += def.pop || 1;
      have.all += def.pop || 1;
      kind[key] = (kind[key] || 0) + (def.pop || 1);
    };
    for (const key of party.reserve) count(key);
    for (const u of S.parties[i].units) if (u.def.buyable) count(u.type);

    const E = b.seen;
    const skill = b.k.counters;
    const siegeKinds = f.unitOrder.filter((key) => p.unlocked[key] && roleOf(f.units[key]) === 'siege').length;
    const siegeOpen = siegeKinds > 0;
    let share;
    if (mix === 'attack') {
      // The front line and the shooters share what siege leaves, in the same proportion as ever.
      const sg = b.k.siege, rest = (1 - sg) / (1 - 0.22);
      share = siegeOpen ? { front: 0.5 * rest, ranged: 0.28 * rest, siege: sg } : { front: 0.58, ranged: 0.42, siege: 0 };
    }
    else if (mix === 'hold') share = { front: 0.55, ranged: 0.45, siege: 0 };
    else share = { front: 0.65, ranged: 0.35, siege: 0 };
    // Answer what the enemy fields: riders want more stabbing and fewer bows; bows want more riders.
    share.front += skill * (0.15 * E.mounted + 0.1 * E.ranged);
    share.ranged -= skill * 0.15 * E.mounted;
    if (mix === 'attack' && siegeOpen) {
      let towers = 0;
      for (const bd of S.foeBuildings) if (bd.def.shoots && bd.kind !== 'keep') towers++;
      share.siege += Math.min(0.12, towers * 0.03) + Math.min(0.08, (game.round - 1) * 0.015);
      // A keep with a wall round it: its gate comes down first, and siege is what knocks.
      if (targetWalled(b, S)) share.siege += WALL_SIEGE;
    }

    const popRoom = p.popCap - p.pop;
    const tight = popRoom < 8 && p.gold > 150;
    const kegMax = mix === 'attack' ? (b.k.skill > 0.75 ? 3 : 2) : 0;
    let best = null, bestS = -Infinity;
    // Rams and catapults do different jobs, so they are rated alike (their mean worth for the
    // money) and each gets its own share. Rated apart, the ram won nearly every time.
    let siegeValue = 0, siegeN = 0;
    for (const key of f.unitOrder) {
      const def = f.units[key];
      if (!def.buyable || !p.unlocked[key] || roleOf(def) !== 'siege') continue;
      const cost = game.costOf(p.id, key);
      if (!(cost > 0)) continue;
      siegeValue += (quality(def) * counter(def, E, skill)) / priceOf(def, cost, tight);
      siegeN++;
    }
    if (siegeN) siegeValue /= siegeN;
    for (const key of f.unitOrder) {
      const def = f.units[key];
      if (!def.buyable || !p.unlocked[key]) continue;
      if (p.pop + def.pop > p.popCap) continue;
      const role = roleOf(def);
      let need;
      if (role === 'support') {
        if (have.support >= 1 || have.all < 3 || mix === 'defend') continue;
        need = b.k.helper;
      } else if (role === 'keg') {
        if (have.keg >= kegMax || have.all < 3) continue;
        need = 0.2;
      } else if (role === 'siege') {
        if (share.siege <= 0) continue;
        // A ram knocks on doors and a catapult lobs from afar. They do different jobs, so each
        // kind gets its own share, or the cheaper one would win every time.
        need = share.siege / siegeKinds - (have.all > 0 ? (kind[key] || 0) / have.all : 0);
      } else {
        if (share[role] <= 0) continue;
        need = share[role] - (have.all > 0 ? have[role] / have.all : 0);
      }
      const cost = game.costOf(p.id, key);
      if (!Number.isFinite(cost) || cost <= 0) continue;
      const q = quality(def) * counter(def, E, skill);
      let value = role === 'siege' ? siegeValue : q / priceOf(def, cost, tight);
      if (role === 'front' || role === 'ranged') value /= 1 + b.k.variety * (kind[key] || 0);
      if ((def.traits.packAura || def.traits.mendAura) && !kind[key]) value *= AURA_FIRST;
      if (def.traits.flies && mix === 'attack' && targetWalled(b, S)) value *= FLY_WALL;
      const score = (1 + 4 * need) * value * (0.85 + 0.3 * b.rng());
      if (score > bestS) { bestS = score; best = { key, cost }; }
    }
    return best;
  }

  // True when the keep it is after has an enemy wall round it, up or going up. Looked at once a think.
  function targetWalled(b, S) {
    if (S.walledTarget === undefined) {
      const q = b.target !== null ? game.players[b.target] : null;
      const k = q && q.keep !== null ? game.buildingById(q.keep) : null;
      S.walledTarget = false;
      if (k) for (const w of game.walls) if (w.team !== S.team && Math.hypot(k.x - w.x, k.y - w.y) < w.r) S.walledTarget = true;
    }
    return S.walledTarget;
  }

  // How much better a unit is against what the enemy fields.
  function counter(def, E, skill) {
    let m = 1;
    const tr = def.traits;
    if (def.tags.includes('mounted')) m *= 1 + RIDER_WORTH * (E.ranged + E.siege) - 1.2 * E.pikes;
    if (tr.bonus && tr.bonus.mounted) m *= 1 + 2.5 * E.mounted;
    if (tr.resist && tr.resist.shot) m *= 1 + (1 - tr.resist.shot) * 1.5 * E.ranged;
    if (tr.splash) m *= 1 + 0.4 * Math.min(1, E.total / 15);
    if (def.range > 0 && !def.tags.includes('siege')) m *= 1 - 0.6 * E.mounted;
    m = Math.max(0.3, m);
    return 1 + (m - 1) * skill;
  }

  // ----------------------------------------------------------------------------------------------
  // 6. Marching
  // ----------------------------------------------------------------------------------------------

  function army(b, S) {
    const p = S.p;
    // Party B guards the gate when it has nothing better to do.
    if (b.tasks[B] === 'guard' && !b.busy) {
      const sp = S.parties[B], party = p.parties[B];
      if (sp.units.length + party.reserve.length > 0) {
        const gate = gateOf(S.home);
        const at = { x: gate.x + S.front.x * 60, y: gate.y + S.front.y * 60 };
        const away = sp.units.length - sp.near;
        if (party.reserve.length >= 2 || (!sp.units.length && party.reserve.length) || away > 0 || !b.orders[B]
            || Math.hypot(b.orders[B].x - at.x, b.orders[B].y - at.y) > 150) giveOrder(b, S, B, at, 150);
      }
    }
    if (b.target === null) return;
    if (b.busy) {
      // A full wave that is not needed at home goes on its way, unless the keep itself is in danger.
      const T = S.threat;
      const keepHurt = S.keep ? 1 - S.keep.hp / S.keep.maxHp : 0;
      if (!b.k.busyMarch || (T.keep && (T.siege > 0 || keepHurt > 0.15)) || S.gateKnocked) return;
    }
    if (S.time < b.k.firstWave && !greedy(b, S)) { if (!b.why && !b.saving) b.why = 'getting ready'; return; }
    // A party that came home to defend stays until it is let go, and one off to a dungeon until it is
    // out again. The other one may fill and go instead.
    const onDuty = (j) => b.tasks[j] === 'defend' || b.tasks[j] === 'help' || b.tasks[j] === 'delve';
    if (onDuty(b.fill) && !onDuty(b.fill === Y ? X : Y)) b.fill = b.fill === Y ? X : Y;
    if (onDuty(b.fill)) return;
    const since = S.time - b.lastWave;
    if (since < b.k.waveGap) return;
    // An enemy on the far side of home from the one it is going after has a wave on its way here:
    // the wave stays home to meet it, rather than walk off to one neighbor while the other walks in
    // (the piggy's middle seat). An enemy on the same side as its target is met on the way.
    const coming = b.k.wary > 0 ? comingAt(S, b.target) : null;
    if (coming && coming.value >= b.k.wary * Math.max(60, S.parties[b.fill].value + reserveValue(p, p.parties[b.fill]))) {
      b.why = `keeping its wave home: ${game.players[coming.id].name} is on the way`;
      return;
    }

    // A crowd waiting at the target's home, or one on its way here, much bigger than its whole army:
    // its waves would only be eaten one by one on the road. It keeps them home, where the keep and
    // the towers fight beside them, and goes once the crowd has been beaten (holdHome).
    if (massing(b, S)) { b.why = 'keeping its army home: a big crowd is about'; return; }

    const target = waveSize(b);
    let i = b.fill, other = i === Y ? X : Y;
    const haveOf = (j) => (onDuty(j) ? 0 : p.parties[j].reserve.length + S.parties[j].near);
    let have = haveOf(i), haveOther = haveOf(other);
    const capped = p.pop >= p.popCap - 1;
    const full = (j, h) => h >= target || p.parties[j].reserve.length >= RULES.reserveMax
      || (capped && h >= Math.ceil(target * 0.75) && since > b.k.waveGap * 2);
    // The cap counts pop, not heads. At the cap the party being filled may never fill, because the
    // other one holds all the room. Then the one that is ready goes first.
    if (capped && !full(i, have) && !onDuty(other) && full(other, haveOther)) {
      [i, other, have, haveOther] = [other, i, haveOther, have];
    }

    // A big push: both attack parties together, and party B too for a sharp brain with money to
    // spare. One crowd at the gate is much harder to stop than two that come one after the other.
    const rich = p.gold > 500 && capped;
    // A greedy enemy with nobody about, early on: go now with what there is, not with a big wave.
    const early = have >= Math.max(4, b.k.punishBuy) && S.time < b.k.firstWave + 120 && greedy(b, S);
    if (b.k.push && (game.round >= b.k.pushRound || rich) && !early) {
      if (!full(i, have)) return;
      // At the cap the other party cannot grow, so waiting longer for it gains nothing.
      const ready = full(other, haveOther) || (since > b.k.waveGap * 3 && (capped || haveOther >= Math.ceil(target * 0.5)));
      // Help a wave already knocking on a keep, rather than wait.
      const helping = b.k.reinforce && S.parties[other].sieging >= 3;
      if (!ready && !helping) { b.why = `gathering a big wave (${have} and ${haveOther})`; return; }
      const route = chooseRoute(b, S);
      if (!route) return;
      const sent = [];
      if (marchParty(b, S, i, route)) sent.push(i);
      if (ready && haveOther > 0 && marchParty(b, S, other, route)) sent.push(other);
      const sb = S.parties[B], pb = p.parties[B];
      // Late in the game everybody goes, so the last rounds settle something.
      const allIn = (b.k.allIn && rich && game.round >= b.k.pushRound + 1) || game.round >= b.k.lateRound;
      if (allIn && !onDuty(B) && sb.units.length + pb.reserve.length >= 3
          && marchParty(b, S, B, route)) sent.push(B);
      if (!sent.length) return;
      // The wave is who leaves home together. Anyone already out on the road just changes course.
      const total = sent.reduce((n, j) => n + p.parties[j].reserve.length + S.parties[j].near, 0);
      waveSent(b, S, sent, route, total);
      return;
    }

    let go = full(i, have) || early;
    // Help a wave that is already knocking on a keep.
    if (!go && b.k.reinforce && S.parties[other].sieging >= 3 && have >= Math.ceil(target * 0.6)) go = true;
    if (!go) return;
    // A party bought to visit a greedy target goes for its mines, the farthest from its keep first,
    // not down the road into the keep's arrows (punishBuy).
    if (early && b.k.punishBuy) {
      const mine = raidMine(b, S);
      if (mine && giveOrder(b, S, i, mine, 60)) {
        b.tasks[i] = 'march';
        b.raids[i] = mine.id;
        waveSent(b, S, [i], { id: `raid:${mine.id}`, name: `${game.players[b.target].name}'s mines` }, have);
        return;
      }
    }
    const route = chooseRoute(b, S);
    if (!route) return;
    if (!marchParty(b, S, i, route)) return;
    waveSent(b, S, [i], route, have);
  }

  // The money's worth of enemy units marching on this brain's keep.
  function incoming(S) {
    if (!S.keep) return 0;
    let v = 0;
    for (const u of S.foes) if (u.goal === S.keep && u.job === 'march') v += worth(u);
    return v;
  }

  // The biggest wave on its way to this brain's keep from an enemy whose keep is on the far side of
  // home from the keep of `target` (more than a right angle round): { id, value (the money's worth
  // of it) }, or null.
  function comingAt(S, target) {
    if (!S.keep || target === null) return null;
    const tk = game.buildingById(game.players[target].keep);
    if (!tk) return null;
    let byId = null;
    for (const u of S.foes) {
      if (u.goal !== S.keep || u.job !== 'march' || u.owner === target) continue;
      if (!byId) byId = new Map();
      byId.set(u.owner, (byId.get(u.owner) || 0) + worth(u));
    }
    if (!byId) return null;
    let best = null;
    for (const [id, value] of byId) {
      const k = game.players[id].keep !== null ? game.buildingById(game.players[id].keep) : null;
      if (!k || (k.x - S.home.x) * (tk.x - S.home.x) + (k.y - S.home.y) * (tk.y - S.home.y) >= 0) continue;
      if (!best || value > best.value) best = { id, value };
    }
    return best;
  }

  // An enemy digging mines with nobody to guard them is worth a visit before the usual time: a
  // sharp brain marches early on a target with `punish` or more mines and next to nobody about.
  function greedy(b, S) {
    if (!b.k.punish || b.target === null) return false;
    const q = game.players[b.target];
    if (!q || q.done.mine < b.k.punish) return false;
    // punishArmy: the most the enemy's whole army (on the map and waiting at home) may be worth.
    if (b.k.punishArmy > 0) return armyOf(S, q.id).total <= b.k.punishArmy;
    let seen = 0;
    for (const u of S.foes) if (u.owner === q.id) seen++;
    return seen <= 2;
  }

  // True while a brain with punishBuy fills a party to visit a greedy target with: punishMines or
  // more mines and next to nobody about (greedy), early on, and fewer than punishBuy in the party.
  function punishing(b, S) {
    const k = b.k;
    if (!k.punishBuy || S.time >= k.firstWave + 120 || b.busy || S.p.exiled) return false;
    const i = b.fill;
    if (b.tasks[i] === 'delve' || b.tasks[i] === 'defend' || b.tasks[i] === 'help') return false;
    const q = b.target === null ? null : game.players[b.target];
    if (!q || q.done.mine < k.punishMines || !greedy(b, S)) return false;
    return S.p.parties[i].reserve.length + S.parties[i].near < k.punishBuy;
  }

  // True for a brain with holdHome while a crowd waits at its target's home, or comes this way,
  // worth holdHome times its own whole army (and holdMin at least). Counted once a think.
  function massing(b, S) {
    if (!b.k.holdHome || b.target === null) return false;
    if (S.massing !== undefined) return S.massing;
    const p = S.p;
    let ours = 0;
    for (let j = 0; j < 3; j++) ours += S.parties[j].value + reserveValue(p, p.parties[j]);
    const big = Math.max(b.k.holdMin, b.k.holdHome * ours);
    S.massing = armyOf(S, b.target).home >= big || incoming(S) >= big;
    return S.massing;
  }

  // The target's mine farthest from its keep (out of the keep's reach, at best), or null.
  function raidMine(b, S) {
    const q = b.target === null ? null : game.players[b.target];
    const kp = q && q.keep !== null ? game.buildingById(q.keep) : null;
    if (!kp) return null;
    let best = null, bestD = -1;
    for (const bd of S.foeBuildings) {
      if (bd.kind !== 'mine' || bd.owner !== q.id) continue;
      const d = dist(bd, kp);
      if (d > bestD) { bestD = d; best = bd; }
    }
    return best;
  }

  // A party sent to knock down a greedy target's mines goes from one to the next, farthest from the
  // keep first. With none left, or a crowd come out to meet it worth more than it is, it marches on
  // down the road if it is still a wave's worth, or comes home.
  function raids(b, S) {
    for (let i = 0; i < 3; i++) {
      if (b.raids[i] === null) continue;
      const sp = S.parties[i], party = S.p.parties[i];
      if (b.tasks[i] !== 'march' || (!sp.units.length && !party.reserve.length)) { b.raids[i] = null; continue; }
      const was = game.buildingById(b.raids[i]);
      let foes = 0;
      if (sp.units.length) for (const u of S.foes) if (Math.hypot(u.x - sp.x, u.y - sp.y) < 400) foes += worth(u);
      if (foes > sp.value * 1.2) {
        b.raids[i] = null;
        b.tasks[i] = i === B ? 'guard' : 'fill';
        const gate = gateOf(S.home);
        giveOrder(b, S, i, { x: gate.x + S.front.x * 60, y: gate.y + S.front.y * 60 }, 150);
        note(b, `party ${PARTIES[i].name} runs home from a crowd`);
        continue;
      }
      if (was && !was.dead) continue;
      const next = raidMine(b, S);
      if (next) {
        if (giveOrder(b, S, i, next, 60)) b.raids[i] = next.id;
        continue;
      }
      b.raids[i] = null;
      const route = chooseRoute(b, S);
      if (route && sp.units.length >= 4 && marchParty(b, S, i, route)) continue;
      b.tasks[i] = i === B ? 'guard' : 'fill';
      const gate = gateOf(S.home);
      giveOrder(b, S, i, { x: gate.x + S.front.x * 60, y: gate.y + S.front.y * 60 }, 150);
    }
  }

  // A player's army as money: on the map, waiting off it (a brain reads the state freely, and a
  // person's reserve is no secret to it), near its home, and all together. Counted once a think.
  function armyOf(S, id) {
    if (!S.armies) S.armies = new Map();
    let a = S.armies.get(id);
    if (a) return a;
    const q = game.players[id];
    const home = q.home !== null ? game.buildingById(q.home) : null;
    a = { map: 0, reserve: 0, home: 0, total: 0 };
    for (const u of game.units) {
      if (u.dead || u.owner !== id) continue;
      const v = worth(u);
      a.map += v;
      if (home && dist(u, home) < HOME_NEAR) a.home += v;
    }
    for (const party of q.parties) a.reserve += reserveValue(q, party);
    a.home += a.reserve;
    a.total = a.map + a.reserve;
    S.armies.set(id, a);
    return a;
  }

  function marchParty(b, S, i, route) {
    if (!S.p.parties[i].reserve.length && !S.parties[i].units.length) return false;
    if (!send(b, { type: 'march', party: i, route: route.id })) return false;
    b.tasks[i] = 'march';
    b.orders[i] = null;
    return true;
  }

  function waveSent(b, S, sent, route, total) {
    b.waves++;
    b.lastWave = S.time;
    b.recent.push(route.id);
    if (b.recent.length > 3) b.recent.shift();
    const names = sent.map((j) => PARTIES[j].name).join(' and ');
    note(b, `part${sent.length > 1 ? 'ies' : 'y'} ${names} march${sent.length > 1 ? '' : 'es'} on ${route.name} with ${total} (wave ${b.waves})`);
    b.why = `part${sent.length > 1 ? 'ies' : 'y'} ${names} marching on ${route.name}`;
    // The other attack party fills next.
    const last = sent.includes(Y) && sent.includes(X) ? b.fill : sent[0];
    b.fill = last === Y ? X : Y;
    for (const j of [Y, X]) if (!sent.includes(j) && b.tasks[j] !== 'defend' && b.tasks[j] !== 'help' && b.tasks[j] !== 'delve') b.tasks[j] = 'fill';
  }

  function chooseRoute(b, S) {
    const all = game.routesFor(b.id);
    if (!all.length) return null;
    let list = all.filter((r) => r.target === b.target);
    if (!list.length) list = all;
    let best = null, bestS = Infinity;
    for (const r of list) {
      let score = r.length / 1000 + b.rng() * 0.9;
      // Fresh roads, please: the same one three times running is dull for everyone.
      for (let k = 0; k < b.recent.length; k++) if (b.recent[k] === r.id) score += 0.5 + 0.4 * k;
      score += towersAlong(S, r) * 0.6 + wallsAlong(S, r) * WALL_ROAD;
      // A road past a zone we hold is a friendly road.
      for (const z of game.zones) {
        if (z.owner !== S.p.id || z.home !== null) continue;
        if (r.nodes && nearRoute(r, z, z.r + 80)) score -= 0.6;
      }
      if (score < bestS) { bestS = score; best = r; }
    }
    return best;
  }

  function nearRoute(r, at, within) {
    const pts = r.points;
    for (let i = 0; i < pts.length; i += 4) if (Math.hypot(pts[i].x - at.x, pts[i].y - at.y) < within) return true;
    return false;
  }

  function towersAlong(S, r) {
    let n = 0;
    for (const bd of S.foeBuildings) {
      if (!bd.def.shoots || bd.kind === 'keep') continue;
      if (nearRoute(r, bd, 300)) n++;
    }
    return n;
  }

  // Enemy walls a road goes through, up or going up: a gate must come down before anyone gets by.
  function wallsAlong(S, r) {
    let n = 0;
    for (const w of game.walls) if (w.team !== S.team && nearRoute(r, w, w.r)) n++;
    return n;
  }

  // ----------------------------------------------------------------------------------------------
  // 6b. Dungeons
  // ----------------------------------------------------------------------------------------------

  // A full wave the march has left at home (it is too early yet, the last wave went lately, or it
  // waits for the other party for a big push) goes into a dungeon for its loot rather than stand
  // about: when the door is open (or, for a brain that times it, about to open), the way there and
  // the door are quiet, home is not in trouble, and by the rules' own sums it beats the monster with
  // units to spare and loses less than the treasure is worth. A brain that pounces also sends one to
  // wait at a door an enemy is busy in, for whoever comes out. One party at a time. A careful brain
  // gathers its party a little short of the door first, so they all go in together: one by one, as
  // they got there, they were beaten one by one, and the slow siege went in last and alone. When it
  // comes out it goes on (sendOn).
  function dungeons(b, S) {
    if (!game.dungeons.length) return;
    for (const i of [Y, X]) {
      if (b.tasks[i] !== 'delve') b.delves[i] = null;
      else delving(b, S, i);
    }
    const k = b.k;
    if (!(k.delve > 0) || b.busy || S.threat.value > 0 || S.time < b.delveRetry || S.p.exiled) return;
    if (b.tasks[Y] === 'delve' || b.tasks[X] === 'delve') return;
    // Nor with an enemy wave on its way here: a wave down a dungeon cannot come home to meet it. (On
    // the castle map, hard castles that went in anyway won two games in five, not three in five.)
    if (incoming(S) > COMING_MOST) return;
    // Nor while a big crowd waits at its target's home (holdHome): it would come while they are in.
    if (massing(b, S)) return;
    // The party: an attack party all at home, with a full wave (or near enough, for a brain that
    // counts loosely).
    const target = waveSize(b);
    let i = -1;
    for (const j of [b.fill, b.fill === Y ? X : Y]) {
      if (b.tasks[j] !== 'fill') continue;
      const sp = S.parties[j], party = S.p.parties[j];
      if (sp.units.length > sp.near || party.muster > 0) continue;
      if (party.reserve.length + sp.near >= Math.max(3, Math.ceil(target * k.delveFull))) { i = j; break; }
    }
    if (i < 0) return;
    if (k.delve < 1 && b.rng() > k.delve) return;   // did not think of it this time
    const D = RULES.dungeon, p = S.p;
    const party = partyOf(S, i);
    if (!party.list.length) return;
    let best = null, bestS = Infinity;
    for (const d of game.dungeons) {
      const road = doorRoad(S.home.slot, d);
      const walk = road.length / party.speed;
      let level = d.level, hp, pounce = false;
      // Somebody else's party is on its way in already: it would only get there second.
      if (d.state !== 'busy' && sentBy(S, d)) continue;
      if (d.state === 'open') hp = Math.min(d.maxHp, d.hp + d.maxHp * D.heal * walk);
      else if (d.state === 'shut') {
        // Timed: it sets off so as to get there about as the door opens, one level tougher.
        if (!k.delveTime || d.shutLeft > walk + 5) continue;
        level = Math.min(D.maxLevel, d.level + 1);
        hp = D.hp + D.hpStep * (level - 1);
      } else {
        // Busy: never its own (one trip at a time), and somebody else's only to pounce, with more
        // than they took in. Whoever is in there may wear the monster down; it counts on nothing.
        if (!k.pounce || d.owner === null || game.players[d.owner].team === S.team) continue;
        if (insideWorth(d) * POUNCE_MORE > party.value) continue;
        pounce = true;
        hp = d.maxHp;
      }
      if (dangerOnWay(S, road) > party.value * DOOR_DANGER || towerAt(S, d)) continue;
      // An easy brain's sums are rough: the monster looks tougher or softer than it is.
      const guess = k.delveGuess > 0 ? 1 + k.delveGuess * (2 * b.rng() - 1) : 1;
      const left = delveSums(party.list, p.mods, hp * guess, D.dmg + D.dmgStep * (level - 1), SUMS);
      if (left < k.delveSpare || SUMS.lost > D.gold + D.goldStep * (level - 1)) continue;
      if (road.length < bestS) { bestS = road.length; best = { d, road, walk, level, pounce, left }; }
    }
    if (!best) return;
    const gather = k.delveGather ? best.road.gather : null;
    if (!giveOrder(b, S, i, gather || best.d, 60)) return;
    b.tasks[i] = 'delve';
    b.delves[i] = { door: best.d.index, at: S.time, eta: S.time + best.walk, stage: gather ? 'gather' : 'door', went: false, pounce: best.pounce, waited: -1 };
    if (b.fill === i) b.fill = i === Y ? X : Y;
    const name = PARTIES[i].name;
    note(b, best.pounce ? `party ${name} goes to wait at ${best.d.name} for whoever comes out`
      : `party ${name} goes into ${best.d.name} (level ${best.level}) with ${party.list.length}, to come out with ${Math.round(best.left * 100)}% of its health`);
    b.why = `party ${name} off to ${best.d.name}`;
  }

  // A party sent into a dungeon, each think: on the way, gathering by the door, at the door, in
  // there, or out again.
  function delving(b, S, i) {
    const v = b.delves[i];
    const d = v ? game.dungeons[v.door] : null;
    if (!d) { b.tasks[i] = 'fill'; b.delves[i] = null; return; }
    const p = S.p, party = p.parties[i], sp = S.parties[i], name = PARTIES[i].name;
    if (party.inside > 0) {
      v.went = true;
      if (!b.why) b.why = `party ${name} in ${d.name}`;
      return;
    }
    // Everyone has gone home for snacks, in there or on the way (the land can do that too).
    if (!sp.units.length && !party.reserve.length) {
      note(b, `party ${name} went home from ${d.name} for snacks`);
      b.tasks[i] = 'fill';
      b.delves[i] = null;
      b.delveRetry = S.time + 30;
      return;
    }
    // Out again with the loot: the rules took its order off the door.
    if (v.stage === 'door' && (!party.order || party.order.dungeon !== d.index)) {
      if (v.went) note(b, `party ${name} comes out of ${d.name} with ${sp.units.length}`);
      sendOn(b, S, i);
      return;
    }
    // Those in there went home, and the rest are still outside: they try again only if the sums
    // still say so (below).
    v.went = false;
    const gather = v.stage === 'gather' ? doorRoad(S.home.slot, d).gather : null;
    const at = gather || d;
    const there = sp.units.length > 0 && Math.hypot(sp.x - at.x, sp.y - at.y) < (gather ? GATHER_NEAR : DOOR_NEAR);
    if (there && v.waited < 0) v.waited = S.time;
    const waited = v.waited < 0 ? 0 : S.time - v.waited;
    let doorFoes = 0;
    for (const u of S.foes) if (Math.abs(u.x - d.x) < DOOR_NEAR && Math.abs(u.y - d.y) < DOOR_NEAR && Math.hypot(u.x - d.x, u.y - d.y) < DOOR_NEAR) doorFoes += worth(u);
    let why = null;
    if (doorFoes > (sp.value + reserveValue(p, party)) * 1.5) why = 'too many of them at the door';
    else if (doorFoes > 0 && sp.engaged > 0) { /* a fight at the door: it sees that through first */ }
    else if (S.time - v.at > DELVE_MOST) why = 'it took too long';
    else if (d.state === 'shut') { if (d.shutLeft > Math.max(0, v.eta - S.time) + b.k.delveWait) why = 'it is shut'; }
    else if (d.state === 'busy' && d.owner !== p.id) { if (!v.pounce && waited > b.k.delveWait) why = 'somebody else got in first'; }
    else if (d.state === 'open') {
      // Hurt on the way, or fewer now: the sums again, with what it has.
      const mine = partyOf(S, i);
      const D = RULES.dungeon;
      if (delveSums(mine.list, p.mods, d.hp, D.dmg + D.dmgStep * (d.level - 1), SUMS) < b.k.delveSpare * 0.5) why = 'too few left for it';
    }
    if (why) {
      note(b, `party ${name} gives up on ${d.name}: ${why}`);
      b.delveRetry = S.time + 30;
      sendOn(b, S, i);
      return;
    }
    if (gather) {
      // Everyone here (or the slowest has had long enough), and nobody about to jump them as they go
      // in (those still outside would be on their own): in they go.
      let here = 0, about = 0;
      for (const u of sp.units) if (Math.hypot(u.x - gather.x, u.y - gather.y) < GATHER_NEAR) here++;
      for (const u of S.foes) if (Math.abs(u.x - d.x) < DOOR_WARY && Math.abs(u.y - d.y) < DOOR_WARY && Math.hypot(u.x - d.x, u.y - d.y) < DOOR_WARY) about += worth(u);
      const all = here === sp.units.length && !party.reserve.length && party.muster <= 0;
      if ((all || waited > GATHER_WAIT) && !sp.engaged && about <= sp.value * WARY_SHARE && giveOrder(b, S, i, d, 60)) {
        v.stage = 'door';
        v.waited = -1;
      } else if (about > sp.value * WARY_SHARE && waited > WARY_WAIT) {
        note(b, `party ${name} gives up on ${d.name}: too many of them about`);
        b.delveRetry = S.time + 30;
        sendOn(b, S, i);
        return;
      }
    }
    if (!b.why) b.why = there ? `party ${name} at the door of ${d.name}` : `party ${name} off to ${d.name}`;
  }

  // A party back out of a dungeon, or giving up on one, goes on: down a road, if it is still a wave
  // worth sending and the time for one has come (not while it gathers a big wave: then it is wanted
  // at home with the rest), or home to fill up again.
  function sendOn(b, S, i) {
    const p = S.p, party = p.parties[i], sp = S.parties[i];
    b.delves[i] = null;
    b.tasks[i] = 'fill';
    const have = sp.units.length + party.reserve.length;
    if (!have) return;
    const pushing = b.k.push && game.round >= b.k.pushRound;
    if (!b.busy && b.target !== null && !pushing && have >= Math.ceil(waveSize(b) * 0.6)
        && (S.time >= b.k.firstWave || greedy(b, S))) {
      const route = chooseRoute(b, S);
      if (route && marchParty(b, S, i, route)) { waveSent(b, S, [i], route, have); return; }
    }
    const gate = gateOf(S.home);
    giveOrder(b, S, i, { x: gate.x + S.front.x * 60, y: gate.y + S.front.y * 60 }, 150);
  }

  // A party as the dungeon sums want it: { list (front first), value (money), speed (its slowest) }.
  function partyOf(S, i) {
    const p = S.p, f = FACTIONS[p.faction];
    const list = [];
    let value = 0, speed = Infinity;
    for (const u of S.parties[i].units) {
      list.push({ def: u.def, hp: u.hp });
      value += worth(u);
      speed = Math.min(speed, u.def.speed);
    }
    for (const key of p.parties[i].reserve) {
      const def = f.units[key];
      list.push({ def, hp: def.hp * p.mods.unitHp });
      value += def.cost;
      speed = Math.min(speed, def.speed);
    }
    list.sort((a, c) => delveRank(a.def) - delveRank(c.def));
    return { list, value, speed: Math.max(1, (speed === Infinity ? 60 : speed) * p.mods.unitSpeed) };
  }

  // True when somebody else's party, a friend's or an enemy's, is sent into dungeon d, or to gather by
  // its door, with anyone out on the map (a brain reads the state freely). Only one player can be in
  // there at a time: a friend's wave that gets there first leaves this one at the door. On the team
  // maps two or three of a side went for the same door, and most of them never got in.
  function sentBy(S, d) {
    for (const q of game.players) {
      if (!q.alive || q.id === S.p.id) continue;
      for (const party of q.parties) {
        const o = party.order;
        if (o && party.count > party.inside && (o.dungeon === d.index || Math.hypot(o.x - d.x, o.y - d.y) < DOOR_GATHER + 60)) return true;
      }
    }
    return false;
  }

  // What those inside a dungeon are worth, as money (a brain reads the state freely).
  function insideWorth(d) {
    const units = FACTIONS[game.players[d.owner].faction].units;
    let v = 0;
    for (const r of d.inside) v += (units[r.key].cost || 20) * (r.maxHp > 0 ? r.hp / r.maxHp : 1);
    return v;
  }

  // The worth of enemies on the road to a door, or at it.
  function dangerOnWay(S, road) {
    let v = 0;
    for (const u of S.foes) {
      for (const a of road.along) {
        const dx = u.x - a.x, dy = u.y - a.y;
        if (dx * dx + dy * dy < DOOR_NEAR * DOOR_NEAR) { v += worth(u); break; }
      }
    }
    return v;
  }

  // True when an enemy tower (or keep, or special that shoots) reaches a dungeon's door.
  function towerAt(S, d) {
    for (const bd of S.foeBuildings) {
      if (!bd.def.shoots || bd.built < 1) continue;
      const reach = (bd.kind === 'keep' ? RULES.keep.range : bd.def.shoots.range || 0) + DOOR_TOWER;
      if (Math.hypot(bd.x - d.x, bd.y - d.y) - bd.radius < reach) return true;
    }
    return false;
  }

  // ----------------------------------------------------------------------------------------------
  // 7. Barracks
  // ----------------------------------------------------------------------------------------------

  function barracks(b, S) {
    const p = S.p;
    let n = 0;
    for (const bd of S.buildings) {
      if (bd.kind !== 'barracks' || bd.built < 1) continue;
      n++;
      // While money is short and there is room, fill the next wave for free. Otherwise send them down a road.
      const feed = b.k.feed && p.gold < 160 && p.pop <= p.popCap - 4 && (n % 2 === 1 || b.k.skill < 0.75) && !b.busy;
      const a = bd.assign;
      if (feed) {
        if (a && a.mode === 'party' && a.party === b.fill) continue;
        if (a && a.mode === 'party' && p.pop > p.popCap - 7) continue;   // close enough, leave it be
        send(b, { type: 'assign', building: bd.id, mode: 'party', party: b.fill });
      } else {
        const to = b.target;
        if (to === null) continue;
        if (a && a.mode === 'route' && (a.target === to || game.targetsFor(b.id).includes(a.target))) {
          if (a.target === to || b.k.skill < 0.75) continue;
        }
        if (a && a.mode === 'party' && p.pop <= p.popCap - 4 && p.gold < 260) continue;
        send(b, { type: 'assign', building: bd.id, mode: 'route', target: to });
      }
    }
  }

  // ----------------------------------------------------------------------------------------------
  // 8. The action
  // ----------------------------------------------------------------------------------------------

  function action(b, S) {
    const p = S.p;
    const a = p.action;
    if (a.cooldown > 0) { b.readySince = -1; return; }
    if (b.readySince < 0) b.readySince = S.time;
    if (b.rng() > b.k.actionUse) return;   // did not think of it this time
    const id = a.id;
    if (id === 'frenzy') {
      let fighting = 0, out = 0;
      for (const u of S.engaged) if (u.tgt) fighting++;
      for (const sp of S.parties) out += sp.units.length - sp.near;
      let want = Math.round(2 + 7 * b.k.skill);
      if (b.k.skill > 0.75) want = Math.min(want, Math.max(FRENZY_FEW, Math.ceil(out * FRENZY_SHARE)));
      if (fighting < want) return;
      if (send(b, { type: 'action', x: S.home.x, y: S.home.y })) {
        note(b, `goes into a Frenzy with ${fighting} fighting`);
        b.why = 'in a Frenzy';
      }
      return;
    }
    const own = ACTION_SPOTS[id];
    const spot = own ? pickSpot(b, S, own(b, S)) : actionSpot(b, S, id);
    if (!spot) return;
    if (send(b, { type: 'action', x: spot.x, y: spot.y })) {
      note(b, `uses ${FACTIONS[p.faction].action.name} on ${spot.what}`);
      b.why = `used ${FACTIONS[p.faction].action.name}`;
    }
  }

  // The best of an action's spots, the way actionSpot picks: an easy brain takes any of them, and
  // the rest the best, if it is worth what the action is worth to them by now. Gives a spot or null.
  function pickSpot(b, S, spots) {
    if (!spots.length) return null;
    if (b.k.skill < 0.5) return spots[b.rng.int(spots.length)];
    let best = spots[0];
    for (const s of spots) if (s.score > best.score) best = s;
    const ready = S.time - (b.readySince >= 0 ? b.readySince : S.time);
    return best.score >= b.k.actionMin * Math.max(0.4, 1 - ready / 60) ? best : null;
  }

  // The actions that want more thought than actionSpot gives them. Each gives a list of spots,
  // { x, y, score, what }, scored in money: what the action would be worth there and then.
  const ACTION_SPOTS = {
    // Wild nutria bite whatever comes near them, so they go where its own units are fighting (the
    // enemies they hit, or those round a building they knock on), or where enemies are at its own
    // stuff, and tip the fight. Sent at any enemy who was fighting its units anywhere (party B in
    // a zone, a wave met at a keep), they went too soon and too far, and nutria bots won 9% of
    // their games, not 31%. In the fight, they are best on what cannot bite back much: siege most
    // of all (a ram cannot hit a unit at all, and a catapult cannot hit one up close), then
    // shooters and helpers. Or on a mine with a guard or two and nothing near to shoot them, for a
    // chew. Never inside an enemy wall: the game says no.
    swarm(b, S) {
      const p = S.p;
      const fa = FACTIONS[p.faction].action;
      const nutria = FACTIONS[p.faction].units[fa.unit];
      const count = p.action.strong ? fa.strongCount : fa.count;
      const r = SWARM_REACH;
      const soft = (u) => (u.def.tags.includes('siege') ? SWARM_SOFT * 1.25 : u.def.range > 0 || u.def.tags.includes('support') ? SWARM_SOFT : 1);
      const out = [];
      const seen = new Set();
      const middles = [];
      for (const u of S.engaged) {
        const t = u.tgt;
        if (middles.length >= 40) break;
        if (t && !t.dead && !t.hidden && !seen.has(t.id)) { seen.add(t.id); middles.push(t); }
      }
      if (S.threat.value > 0) for (const u of S.foes) {
        if (middles.length >= 60) break;
        if (!seen.has(u.id) && !u.hidden && u.tgt && u.tgt.team === S.team) { seen.add(u.id); middles.push(u); }
      }
      for (const m of middles) {
        let score = 0, sx = 0, sy = 0, n = 0;
        forUnitsNear(game, m.x, m.y, r, (u) => {
          if (u.team === S.team || u.hidden) return;
          const v = worth(u) * soft(u);
          score += v; sx += u.x * v; sy += u.y * v; n++;
        });
        if (score <= 0) continue;
        let x = sx / score, y = sy / score;
        if (wallAt(game, S.team, x, y)) {
          x = m.x; y = m.y;
          if (wallAt(game, S.team, x, y)) continue;
        }
        out.push({ x, y, score, what: `${n} of them` });
      }
      // A mine to chew on, with few to guard it: what they would knock off it, and the guards.
      const chew = count * (nutria.dmg / nutria.cd) * nutria.vsBuildings * p.mods.buildingDmg * fa.life * 0.5;
      for (const bd of S.foeBuildings) {
        if (bd.kind !== 'mine' || bd.built < 1 || wallAt(game, S.team, bd.x, bd.y)) continue;
        let shot = false;
        for (const o of S.foeBuildings) if (o.def.shoots && o.built >= 1 && Math.hypot(o.x - bd.x, o.y - bd.y) < (o.kind === 'keep' ? RULES.keep.range : o.def.shoots.range) + 60) shot = true;
        if (shot) continue;
        let guards = 0;
        forUnitsNear(game, bd.x, bd.y, r + bd.radius, (u) => { if (u.team !== S.team) guards += worth(u); });
        if (guards > SWARM_GUARDS) continue;
        const d = dist(bd, S.home) || 1, off = bd.radius + 30;
        out.push({ x: bd.x + ((S.home.x - bd.x) / d) * off, y: bd.y + ((S.home.y - bd.y) / d) * off, score: blastWorth(bd, chew) + guards, what: 'a mine' });
      }
      return out;
    },

    // Every enemy in the circle runs straight away from its middle for a while, and cannot fight.
    // Best on a crowd about to hit its own, or on the defenders of a gate or keep it is knocking
    // on. The middle goes a little toward its own units, so the crowd runs away from them, not
    // through them. Worth what it frightens, and less for those not fighting its side.
    howl(b, S) {
      const p = S.p;
      const r = (p.action.radius || FACTIONS[p.faction].action.radius) * 0.9;
      const seen = new Set();
      const middles = [];
      for (const u of S.foes) {
        if (middles.length >= 40) break;
        if (u.tgt && u.tgt.team === S.team) { seen.add(u.id); middles.push(u); }
      }
      for (const u of S.engaged) {
        const t = u.tgt;
        if (middles.length >= 60) break;
        if (t && !t.dead && t.type !== undefined && !seen.has(t.id)) { seen.add(t.id); middles.push(t); }
      }
      // Its units knocking on a gate or a keep: the defenders round it count for more.
      const knocking = [];
      for (const u of S.engaged) if (u.tgt && !u.tgt.dead && (u.tgt.kind === 'wall' || u.tgt.kind === 'keep') && !knocking.includes(u.tgt)) knocking.push(u.tgt);
      const value = (u) => worth(u) * (u.tgt && u.tgt.team === S.team ? 1 : 0.6);
      const out = [];
      for (const m of middles) {
        let score = 0, sx = 0, sy = 0, mine = 0, mx = 0, my = 0;
        forUnitsNear(game, m.x, m.y, r + HOWL_SIDE, (u) => {
          if (u.team === S.team) { mine++; mx += u.x; my += u.y; return; }
          if (Math.hypot(u.x - m.x, u.y - m.y) > r) return;
          const v = value(u);
          score += v; sx += u.x * v; sy += u.y * v;
        });
        if (score <= 0) continue;
        let x = sx / score, y = sy / score;
        if (mine) {
          const ox = mx / mine - x, oy = my / mine - y, d = Math.hypot(ox, oy);
          if (d > 1) { const step = Math.min(r * 0.4, d * 0.5); x += (ox / d) * step; y += (oy / d) * step; }
        }
        // What the circle holds from there.
        let n = 0;
        score = 0;
        forUnitsNear(game, x, y, r, (u) => { if (u.team !== S.team) { score += value(u); n++; } });
        if (score <= 0) continue;
        for (const k of knocking) if (Math.hypot(k.x - x, k.y - y) - k.radius < r + HOWL_SIDE) { score *= HOWL_GATE; break; }
        out.push({ x, y, score, what: `${n} of them` });
      }
      return out;
    },

    // Friends under the rainbow mend, and enemies under it are dazzled. Best on its own crowd in a
    // fight, where the most of them are hurt: worth the health it would give back (what they have
    // lost, and some of what they will lose meanwhile), in money, and a little for each enemy dazzled.
    rainbow(b, S) {
      const p = S.p;
      const fa = FACTIONS[p.faction].action;
      const r = (p.action.radius || fa.radius) * 0.9;
      const mend = fa.mend * (p.action.strong ? fa.strongDuration : fa.duration);
      const value = (u) => {
        if (u.team !== S.team) return worth(u) * (u.tgt ? RAINBOW_DAZZLE : RAINBOW_DAZZLE * 0.5);
        if (!(u.maxHp > 0)) return 0;
        const gap = u.maxHp - u.hp + (u.tgt ? mend * 0.5 : 0);
        return gap > 0 ? ((u.def.cost || 20) / u.maxHp) * Math.min(mend, gap) : 0;
      };
      const out = [];
      let k = 0;
      for (const m of S.engaged) {
        if (k++ >= 40) break;
        let score = 0, sx = 0, sy = 0;
        forUnitsNear(game, m.x, m.y, r, (u) => {
          const v = value(u);
          score += v; sx += u.x * v; sy += u.y * v;
        });
        if (score <= 0) continue;
        const x = sx / score, y = sy / score;
        let n = 0;
        score = 0;
        forUnitsNear(game, x, y, r, (u) => { const v = value(u); score += v; if (v > 0 && u.team === S.team) n++; });
        if (score > 0 && n > 0) out.push({ x, y, score, what: `${n} of its own` });
      }
      return out;
    },
  };

  // Where to aim an action: the crowd of enemies its own units are fighting, or a building it is
  // knocking on. Gives { x, y, what } or null.
  function actionSpot(b, S, id) {
    const p = S.p;
    const fa = FACTIONS[p.faction].action;
    const r = (p.action.radius || fa.radius || 120) * 0.9;
    const buildingHit = id === 'quake' ? (p.action.strong ? fa.strongBuildingDmg : fa.buildingDmg)
      : id === 'meteor' ? fa.dmg * fa.buildingMult : 0;
    // Candidate middles: enemies our units fight, and enemies fighting our units.
    const seen = new Set();
    const middles = [];
    for (const u of S.engaged) {
      const t = u.tgt;
      if (!t || t.dead || seen.has(t.id)) continue;
      seen.add(t.id);
      middles.push(t);
      if (middles.length > 40) break;
    }
    if (S.threat.value > 0) for (const u of S.foes) {
      if (middles.length > 60) break;
      if (!seen.has(u.id) && u.tgt && u.tgt.team === S.team) { seen.add(u.id); middles.push(u); }
    }
    if (!middles.length) return null;
    const easy = b.k.skill < 0.5;
    let best = null, bestS = 0;
    const scored = [];
    for (const m of middles) {
      let score = 0, sx = 0, sy = 0, n = 0;
      forUnitsNear(game, m.x, m.y, r, (u) => {
        if (u.team === S.team) return;
        const v = worth(u);
        score += v; sx += u.x * v; sy += u.y * v; n++;
      });
      if (score <= 0) continue;
      let x = sx / score, y = sy / score;
      // Buildings in the blast, when it hurts them.
      if (buildingHit > 0) {
        for (const bd of S.foeBuildings) {
          if (Math.hypot(bd.x - x, bd.y - y) - bd.radius > r) continue;
          score += blastWorth(bd, buildingHit);
        }
      }
      if (id === 'call') {
        // Call to Arms needs something of ours within its reach of the spot, and no enemy wall round it.
        if (!ownNear(S, x, y, (p.action.reach || 350) - 20) || wallAt(game, S.team, x, y)) {
          x = m.x; y = m.y;
          if (!ownNear(S, x, y, (p.action.reach || 350) - 20) || wallAt(game, S.team, x, y)) continue;
        }
        score = score * 0.6 + n * 25;
      }
      scored.push({ x, y, score, n });
      if (score > bestS) { bestS = score; best = { x, y, n }; }
    }
    // Sieging: a building with our units round it, for the actions that hurt buildings or bring help.
    if (buildingHit > 0 || id === 'call') {
      for (const bd of S.foeBuildings) {
        let ours = 0, cx = 0, cy = 0;
        for (const u of S.engaged) if (u.tgt === bd) { ours++; cx += u.x; cy += u.y; }
        if (ours < 3) continue;
        const score = id === 'call' ? 120 + ours * 10 : blastWorth(bd, buildingHit) * 1.2;
        let x = bd.x, y = bd.y;
        if (id === 'call') {
          // Halfway between the building and our crowd, so the Militia land on our side of it.
          x = (bd.x + cx / ours) / 2; y = (bd.y + cy / ours) / 2;
          if (!ownNear(S, x, y, (p.action.reach || 350) - 20) || wallAt(game, S.team, x, y)) continue;
        }
        scored.push({ x, y, score, n: 0 });
        if (score > bestS) { bestS = score; best = { x, y, n: 0 }; }
      }
    }
    if (!best) return null;
    if (easy && scored.length) {
      // An easy brain fires at the first thing it sees, which is often not much.
      const any = scored[b.rng.int(scored.length)];
      return { x: any.x, y: any.y, what: any.n ? `${any.n} of them` : 'a building' };
    }
    // The longer it has been ready, the less fussy it gets: a cooldown spent waiting is wasted.
    const ready = S.time - (b.readySince >= 0 ? b.readySince : S.time);
    const fussy = b.k.actionMin * Math.max(0.4, 1 - ready / 60);
    if (bestS < fussy) return null;
    return { x: best.x, y: best.y, what: best.n ? `${best.n} of them` : 'a building' };
  }

  // What a blast on a building is worth, in money: a share of what it cost, and all of it if the
  // blast knocks it down. A keep counts for little until it is low, and then for a great deal.
  function blastWorth(bd, hit) {
    if (bd.kind === 'keep') return bd.hp <= hit * 1.5 ? 600 : Math.min(bd.hp, hit) * (bd.hp < bd.maxHp * 0.3 ? 0.8 : 0.3);
    const cost = bd.def.cost || 100;
    return bd.hp <= hit ? cost * 1.5 : (hit / bd.maxHp) * cost;
  }

  function ownNear(S, x, y, reach) {
    for (const u of S.engaged) if (Math.hypot(u.x - x, u.y - y) <= reach) return true;
    for (const sp of S.parties) for (const u of sp.units) if (Math.hypot(u.x - x, u.y - y) <= reach) return true;
    for (const bd of S.buildings) if (Math.hypot(bd.x - x, bd.y - y) - bd.radius <= reach) return true;
    return false;
  }

  // ----------------------------------------------------------------------------------------------
  // 9. The super
  // ----------------------------------------------------------------------------------------------

  // Sets the super off when its moment comes. Its rule (SUPER_RULES) gives the moments it can see,
  // each { x, y, score, what }, scored in money: what the super would be worth there and then. A
  // brain waits for one worth superMin, and less the longer the super has been ready. Easy seldom
  // thinks of it (superUse), and when it does it takes any of the moments, at half the worth.
  function superAbility(b, S) {
    const sp = S.p.super;
    if (!sp.unlocked || sp.cooldown > 0) { b.superSince = -1; return; }
    if (b.superSince < 0) b.superSince = S.time;
    if (b.rng() > b.k.superUse) return;   // did not think of it this time
    const rule = SUPER_RULES[sp.id];
    const moments = rule ? rule(b, S) : [];
    if (!moments.length) return;
    const easy = b.k.skill < 0.5;
    let pick = moments[0];
    if (easy) pick = moments[b.rng.int(moments.length)];
    else for (const m of moments) if (m.score > pick.score) pick = m;
    const ready = S.time - b.superSince;
    const fussy = b.k.superMin * Math.max(0.4, 1 - ready / b.k.superWait) * (easy ? 0.5 : 1);
    if (!(pick.score >= fussy)) return;
    const name = FACTIONS[S.p.faction].super.name;
    if (send(b, { type: 'super', x: pick.x, y: pick.y })) {
      note(b, `sets off ${name} ${pick.what}`);
      b.why = `set off ${name}`;
    }
  }

  // When each super is worth setting off, and where. Each gives a list of moments (see superAbility),
  // empty when there is none. The ones with no circle aim at home: where does not matter to them.
  const SUPER_RULES = {
    // Every unit on the side, wherever it is, mended all the way: worth what they have lost, and
    // more for those fighting now. Not for a scratch or two.
    moonrise(b, S) {
      let lost = 0, hurt = 0;
      for (const u of game.units) {
        if (u.dead || u.team !== S.team || !(u.maxHp > 0)) continue;
        const gone = 1 - u.hp / u.maxHp;
        if (gone < 0.1) continue;
        hurt++;
        lost += (u.def.cost || 20) * gone * (u.tgt ? 1.5 : 1);
      }
      return hurt >= 4 ? [{ x: S.home.x, y: S.home.y, score: lost, what: `with ${hurt} hurt` }] : [];
    },

    // Gerald comes up anywhere, walls or no walls, and knocks on what is near him: aim him at the
    // most worth knocking about within his notice. A keep takes half from him, as from any siege, but
    // counts double, since it is what wins the game; and anything behind a wall counts for more, since
    // nobody else can get at it. He comes up beside the building, on the side nearest home.
    gerald(b, S) {
      const sup = FACTIONS[S.p.faction].super;
      const g = FACTIONS[S.p.faction].units[sup.unit];
      const hit = g ? ((g.dmg * sup.life) / g.cd) * 0.7 : 500;   // he walks about some of the time
      const out = [];
      for (const c of S.foeBuildings) {
        let score = 0, n = 0;
        for (const bd of S.foeBuildings) {
          if (Math.hypot(bd.x - c.x, bd.y - c.y) - bd.radius > RULES.noticeMelee) continue;
          let v = bd.kind === 'keep' ? 2 * blastWorth(bd, hit * RULES.keep.vsSiege) : blastWorth(bd, hit);
          if (wallAt(game, S.team, bd.x, bd.y)) v *= 1.3;
          score += v; n++;
        }
        const d = dist(c, S.home) || 1, off = c.radius + 30;
        out.push({ x: c.x + ((S.home.x - c.x) / d) * off, y: c.y + ((S.home.y - c.y) / d) * off, score, what: `at ${n} building${n === 1 ? '' : 's'}` });
      }
      return out;
    },

    // Nobody of its own goes home for a while: worth what is fighting, when a big fight goes badly
    // (they bring more, or ours are hurt), or when a push is knocking on a keep or its gate.
    lunch(b, S) {
      let ours = 0, n = 0, health = 0, atKeep = 0;
      for (const u of S.engaged) {
        const t = u.tgt;   // an order this think may have taken it off what it was hitting
        if (!t || t.dead) continue;
        const v = worth(u);
        ours += v; n++; health += u.maxHp > 0 ? u.hp / u.maxHp : 1;
        if (t.kind === 'keep' || t.kind === 'wall') atKeep += v;
      }
      if (n < 6) return [];
      let theirs = 0;
      for (const u of S.foes) if (u.tgt && u.tgt.team === S.team) theirs += worth(u);
      const badly = theirs > ours * 0.8 || health / n < 0.55;
      const score = Math.max(badly ? ours + theirs * 0.5 : 0, atKeep * 1.5);
      return score > 0 ? [{ x: S.home.x, y: S.home.y, score, what: badly && score > atKeep * 1.5 ? `with ${n} in a hard fight` : `with ${n} at a keep` }] : [];
    },

    // Four free Grunts step out of the gate and march on the nearest enemy keep: worth the most
    // with a wave just gone, or with the keep in trouble, since they come out right there.
    family(b, S) {
      let wave = 0;
      if (S.time - b.lastWave < 40) for (let i = 0; i < 3; i++) if (b.tasks[i] === 'march') wave += S.parties[i].value + reserveValue(S.p, S.p.parties[i]);
      const T = S.threat;
      const trouble = T.keep ? T.value * 1.5 : 0;
      const score = Math.max(wave, trouble);
      return score > 0 ? [{ x: S.home.x, y: S.home.y, score, what: trouble > wave ? 'with the keep in trouble' : 'behind a wave' }] : [];
    },

    // Vines on the shooters a push of its own is about to meet: everything of theirs in the circle
    // stops for a while. Worth what those shooters cost (a keep more, anything else a little), and
    // only with a push near them.
    overgrowth(b, S) {
      const r = (S.p.super.radius || 240) * 0.9;
      const push = [];
      for (let i = 0; i < 3; i++) if (b.tasks[i] === 'march') push.push(...S.parties[i].units);
      if (!push.length) return [];
      const out = [];
      for (const c of S.foeBuildings) {
        if (!c.def.shoots || c.wrapT > 0) continue;
        let ours = 0;
        for (const u of push) if (Math.hypot(u.x - c.x, u.y - c.y) < 520) ours += worth(u);
        if (ours < 150) continue;
        let score = 0, n = 0;
        for (const bd of S.foeBuildings) {
          if (Math.hypot(bd.x - c.x, bd.y - c.y) - bd.radius > r || bd.wrapT > 0) continue;
          score += bd.def.shoots ? (bd.kind === 'keep' ? 250 : bd.def.cost || 150) : (bd.def.cost || 100) * 0.25;
          n++;
        }
        out.push({ x: c.x, y: c.y, score: score + ours * 0.2, what: `on ${n} building${n === 1 ? '' : 's'}` });
      }
      return out;
    },

    // A jolt and a stun for every enemy unit on the map: worth what is fighting its side, and a
    // little of the rest.
    shock(b, S) {
      let fighting = 0, n = 0, rest = 0;
      for (const u of S.foes) {
        const v = worth(u);
        if (u.tgt && u.tgt.team === S.team) { fighting += v; n++; } else rest += v;
      }
      return n >= 6 ? [{ x: S.home.x, y: S.home.y, score: fighting + rest * 0.25, what: `on ${n} fighting` }] : [];
    },

    // Three times the harm to buildings for a while, on top of Orange Teeth: worth the extra harm
    // its units knocking on buildings would do, as a blast on each (a keep counts double, as for
    // Gerald, and a gate three times over, since the whole wall comes down with it and the push goes
    // on), when there are a few of them at it. Siege is the most of it.
    chew(b, S) {
      const sup = FACTIONS[S.p.faction].super;
      const extra = new Map();   // building -> the extra harm it would take
      let n = 0;
      for (const u of S.engaged) {
        const t = u.tgt;
        if (!t || t.dead || t.type !== undefined) continue;
        const d = u.def;
        let hit = (d.dmg / d.cd) * d.vsBuildings * S.p.mods.buildingDmg * (sup.mult - 1) * sup.duration * CHEW_AT;
        if (t.kind === 'keep' && d.tags.includes('siege')) hit *= RULES.keep.vsSiege;
        extra.set(t, (extra.get(t) || 0) + hit);
        n++;
      }
      if (n < 4) return [];
      let score = 0;
      for (const [bd, hit] of extra) score += blastWorth(bd, hit) * (bd.kind === 'keep' ? 2 : bd.kind === 'wall' ? 3 : 1);
      return [{ x: S.home.x, y: S.home.y, score, what: `with ${n} at buildings` }];
    },

    // Everyone hits harder, walks faster, and snacks more for a while: worth what is fighting on
    // both sides as a big fight starts (its own count for most while they are fresh), or what a
    // push has at a keep or its gate.
    moon(b, S) {
      let ours = 0, n = 0, atKeep = 0;
      for (const u of S.engaged) {
        const t = u.tgt;
        if (!t || t.dead) continue;
        const v = worth(u);
        ours += v; n++;
        if (t.kind === 'keep' || t.kind === 'wall') atKeep += v;
      }
      if (n < 6) return [];
      let theirs = 0;
      for (const u of S.foes) if (u.tgt && u.tgt.team === S.team) theirs += worth(u);
      const fight = ours + theirs * 0.5;
      const score = Math.max(fight, atKeep * 1.5);
      return [{ x: S.home.x, y: S.home.y, score, what: fight >= atKeep * 1.5 ? `with ${n} in a big fight` : `with ${n} at a keep` }];
    },

    // Mom flies from home over the cursor and on, till the map's edge: aim her along the line that
    // passes over the most enemies and their buildings. The aims tried are the enemies its own units
    // are fighting, those fighting its own, and every enemy building, the keep too. Worth what she
    // would scorch on the way: a unit as much of it as her fire and its burn would take off it.
    mom(b, S) {
      const sup = FACTIONS[S.p.faction].super;
      const W = game.map.width, H = game.map.height;
      const fire = sup.dmg + sup.burn * RULES.status.burn;
      const aims = [];
      for (const u of S.engaged) if (u.tgt && !u.tgt.dead && aims.length < 20) aims.push(u.tgt);
      for (const u of S.foes) if (u.tgt && u.tgt.team === S.team && aims.length < 30) aims.push(u);
      for (const bd of S.foeBuildings) if (aims.length < 50) aims.push(bd);
      const out = [];
      const hx = S.home.x, hy = S.home.y;
      for (const c of aims) {
        const dx = c.x - hx, dy = c.y - hy, d = Math.hypot(dx, dy);
        if (d < 1) continue;
        const ux = dx / d, uy = dy / d;
        const len = Math.min(sup.length, d + sup.beyond, toEdge(hx, hy, ux, uy, W, H));
        const along = (x, y, r) => {
          const t = Math.max(0, Math.min(len, (x - hx) * ux + (y - hy) * uy));
          return Math.hypot(hx + ux * t - x, hy + uy * t - y) - r <= sup.reach;
        };
        let score = 0, n = 0, nb = 0;
        for (const u of S.foes) if (along(u.x, u.y, u.radius)) { score += worth(u) * Math.min(1, fire / Math.max(1, u.hp)); n++; }
        for (const bd of S.foeBuildings) {
          if (!along(bd.x, bd.y, bd.radius)) continue;
          score += blastWorth(bd, bd.kind === 'keep' ? sup.buildingDmg * sup.keepShare : sup.buildingDmg);
          nb++;
        }
        if (score > 0) out.push({ x: c.x, y: c.y, score, what: `over ${n} of them${nb ? ` and ${nb} building${nb === 1 ? '' : 's'}` : ''}` });
      }
      return out;
    },
  };

  // ----------------------------------------------------------------------------------------------
  // Upgrade cards
  // ----------------------------------------------------------------------------------------------

  function pickCard(b, p) {
    const offers = p.offers;
    let index = 0;
    if (b.rng() > b.k.pickSense) index = b.rng.int(offers.length);
    else {
      let bestS = -Infinity;
      offers.forEach((id, i) => {
        const s = cardScore(b, p, id) + b.rng() * 1.6;
        if (s > bestS) { bestS = s; index = i; }
      });
    }
    if (send(b, { type: 'pick', index })) {
      const info = game.upgradeInfo(p.id, offers[index]);
      note(b, `picks ${info && info.name ? info.name : offers[index]}`);
    }
  }

  function cardScore(b, p, id) {
    const up = UPGRADES[id];
    if (!up) return 0;
    const taste = b.k.taste ? { ...FACTION_TASTE[p.faction], ...b.k.taste } : FACTION_TASTE[p.faction] || {};
    const round = game.round;
    if (up.kind === 'unlock') {
      const info = game.upgradeInfo(p.id, id);
      const key = info && info.key;
      const building = key === 'special' || key === 'special2';
      let s = key && taste[key] !== undefined ? taste[key] : CARD_TASTE[id] ?? 4;
      // No siege yet: knocking down keeps needs some. More so with an enemy wall up.
      if ((id === 'u_ram' || id === 'u_catapult') && !p.unlocked.ram && !p.unlocked.catapult) {
        s += 1.5;
        if (game.walls.some((w) => w.team !== p.team)) s += 1;
      }
      if (building && round > 6) s -= 1;
      // A building with nowhere to stand is no use at all. Like bestSpot, count only a free spot at
      // home or in a zone it last thought safe.
      if (building && !game.spots.some((sp) => game.canBuild(p.id, sp.index)
        && (game.zones[sp.zone].home === p.id || (b.zoneSafe && b.zoneSafe.get(sp.zone))))) s -= 4;
      // Nor is a unit it would never buy.
      if (key && !building && outclassed(b, p, key)) s -= 4;
      return s;
    }
    let s = taste[id] ?? CARD_TASTE[id] ?? 2;
    switch (id) {
      case 'b_income': s += 1.5 - 0.4 * round - Math.min(4, p.gold / 300); break;
      case 'b_mines': s += 1.2 * p.done.mine - Math.min(4, p.gold / 300); break;
      case 'b_muster': s += p.pop >= p.popCap - 4 ? 3.5 + Math.min(4, p.gold / 250) : 0; break;
      case 'b_towers': s += 0.7 * p.done.tower; break;
      case 'b_bricks': s += 0.2 * (p.done.tower + p.done.mine + p.done.barracks + p.done.special + p.done.special2 + p.done.wall); break;
      case 'b_bunks': s += 1.5 * p.done.barracks; break;
      case 'b_blades': case 'b_armor': s += 0.2 * round; break;
      default: break;
    }
    return s;
  }

  // True when chooseUnit would never buy this unit: for the same job, a unit already unlocked beats
  // it by more than chooseUnit's dice (0.85 to 1.15) and its taste for a mixed party can make up,
  // with money to spare and with the cap close. Siege, support, and kegs are bought by their own
  // shares, so they never lose this way.
  function outclassed(b, p, key) {
    const f = FACTIONS[p.faction];
    const def = f.units[key];
    if (!def || !def.buyable) return false;
    const role = roleOf(def);
    if (role !== 'front' && role !== 'ranged') return false;
    const value = (k, tight) => {
      const d = f.units[k];
      return (quality(d) * counter(d, b.seen, b.k.counters)) / priceOf(d, game.costOf(p.id, k), tight);
    };
    return [false, true].every((tight) => f.unitOrder.some((k) => k !== key && p.unlocked[k] && f.units[k].buyable
      && roleOf(f.units[k]) === role && value(k, tight) > value(key, tight) * (1.15 / 0.85) * (1 + 6 * b.k.variety)));
  }

  // Every bot seat gets a brain.
  for (const p of game.players) if (p.kind === 'bot') adopt(p.id);
  return { step, adopt, release, brains };
}
