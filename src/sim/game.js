// The rules of Catapult My Heart. No DOM, no clock, no Math.random: same seed plus same commands
// gives the same game.
//
// A MAP OF THE RULES, for whoever comes next:
//
//   config.js     every number and name. RULES, FACTIONS (final stats), UPGRADES, DIFFICULTY.
//   game.js       this file. createGame(), the step, the commands, rounds and picks, money,
//                 war parties and their muster, barracks, building, zones, keeps falling (exile,
//                 elimination, the win), the helper methods, and a few cheats for tests.
//   units.js      units: spawnUnit, paths and posts, picking a fight, the leash, swinging and
//                 shooting, walking round buildings, and the crowd pushing apart.
//   combat.js     damage() (ONE function, with the outgoing and incoming places marked), heal(),
//                 kill() and raze() (the only ways anything falls), projectiles, splash, areas,
//                 status effects, alerts, events, and the "who is near" helpers.
//   mods.js       a player's numbers (player.mods), made from upgrades and the special rules.
//   grid.js       the spatial grids that keep "who is near" quick.
//   specials.js   everything that makes the nine factions different: special unit traits, special
//                 buildings, static abilities, actions, and supers. ACTIONS[id].check/run,
//                 SUPERS[id].check/run, AREAS[kind].tick/end, and hooks.mods / building / unit /
//                 act / outgoing / incoming / hit / land / death / razed, and for units in a
//                 dungeon (dungeons.js) delveDmg / delveBite / delveBlow / delveHome. Each one says
//                 when it runs. Its header says where each faction's things live.
//   dungeons.js   doors on the map that war parties go into, off the map, for loot (see DUNGEONS).
//   effects.js    the land joining in: each real map's terrain effect (see TERRAIN EFFECTS).
//
// One step (tick) does, in order: money, cooldowns, and the muster out of the gates; buildings
// (going up, auras, barracks, shooting); units (status, thinking, moving, swinging); the crowd;
// projectiles; the terrain effect; areas; zones, and who goes in at the dungeon doors; the fights
// in the dungeons; then sweeps up the fallen and counts heads. In the intermission and once the
// game is over, the world stands still, dungeons, fog, and fireballs too.
//
// Every unit is on a path or holding a post (see units.js). Party units have `party` 0, 1, or 2.
// Barracks troops have `source` (the barracks id). Summoned units have `life` > 0. A zone is taken
// by the team that stands in it alone for RULES.captureTime, but wild units (u.wild, the Nutria
// Swarm's) count for nothing there: they do not take it, hold it, or stand in anyone's way.
//
// A war party: p.parties[i] = { reserve (unit keys waiting at home), count (its units out, on the
// map or in a dungeon), inside (how many of those are in a dungeon), route, order ({ x, y }, or
// { x, y, dungeon } for an order into a dungeon), state ('home', 'marching', 'holding', or 'delving'
// while any of its units are in a dungeon), lastRoute, muster, musterT, plan }.
//
// DUNGEONS (dungeons.js has the whole of it). A map may have doors: game.dungeons lists them. An
// order within RULES.dungeon.radius of a door is an order into that dungeon, and the party's units
// go in when they get to it. Units inside are records, not units: they are off the map, but count
// for their player's room and their party (census), and the party is 'delving' while any are in.
// They come out with loot, go home for a snack, or, if none left in there can harm the monster, give
// up and walk out empty-handed. p.stats.dungeons counts the dungeons won, and
// game.dungeonNear(x, y, max) finds a door.
//
// WALLS. A player may wall a zone they own ({ type: 'wall', zone }). The wall is a ring round the
// zone, RULES.wall.pad past its edge, with a gate where each road crosses the ring (nav.js,
// ringCrossings). game.walls lists the walls standing or going up:
//   { id, zone (index), owner, team, x, y, r (the ring), gates (building ids), built (0..1, the
//     least-built gate), dead }
// and zone.wall is its id, or null. Each gate is an ordinary building of kind 'wall' (spot null,
// zone the zone's index), with b.wall (the wall's id) and b.dir (the way the road runs there, out of
// the ring, for the picture). Units walk through gates. Once every gate is up, nobody of another
// team gets in from outside (units.js says how). Knock any gate down and the whole wall comes down:
// the others fall with it (one bounty, for the first), and the rules emit 'breach'.
//   A zone in the map data may have startWall: { hp }. Its owner's wall is up as the game is made,
// finished and free, with its gates hp times as tough. Then it is a wall like any other.
//
// TERRAIN EFFECTS (effects.js has the whole of it). A map may have one: map.effect, a kind in
// RULES.effects (fireballs, geese, sandstorm, snowballs, fog, or stampede). game.effect is
// { kind, next (the game.time it comes next), times }, or null. It harms every team alike, with
// credit to nobody, never in a home zone, and never a keep. game.fog is the seconds of fog left:
// while it lasts every shooter sees and shoots only RULES.effects.fog.range as far (units keep
// theirs, see refreshUnit in mods.js; buildings work theirs out for each shot, see stepShooter).
//
// SUPERS. Each faction has one (FACTIONS[id].super), unlocked by the card u_super, which is card 1
// for everyone without it in every intermission from the one after round RULES.superRound on, till
// it is taken, and never before. Then
// { type: 'super', x, y } sets it off, and its cooldown starts. Each player has
//   p.super = { id, unlocked, cooldown, max, radius (its circle, 0 for none), active (seconds left of
//     one that goes on a while, for the pictures and the rules) }
// and p.stats.supers counts them. What each one does is in specials.js (SUPERS).
//
// VINES. Overgrowth wraps enemy buildings: b.wrapT is the seconds left. A wrapped building does
// nothing at all till it is free: it does not go up, shoot, train, or run its aura or its trait (a
// Market, say, earns nothing, see specials.js). Mines still dig.

import { RULES, FACTIONS, UPGRADES, UPGRADE_ORDER, DIFFICULTY, BUILD_KINDS } from './config.js';
import { prepareMap, ringCrossings } from './nav.js';
import { makeRng } from './rng.js';
import { createUnitGrid, rebuildUnitGrid, createBuildingGrid, rebuildBuildingGrid, forUnitsNear } from './grid.js';
import {
  emit, alert, damage, heal, kill, raze, splash, launch, addArea, addStatus, shotVia,
  stepProjectiles, stepAreas, unitsNear, enemiesNear, friendsNear, buildingsNear,
} from './combat.js';
import {
  spawnUnit, stepUnits, separate, sendAlong, holdAt, postAt, clearTarget, setTarget, dropTarget, walkToward, speedOf,
  wallAt, wallInWay, nearestGate, placeOutside,
} from './units.js';
import { makeMods, refreshMods, refreshUnit } from './mods.js';
import { ACTIONS, SUPERS, AREAS, hooks } from './specials.js';
import { makeDungeons, dungeonNear, lookAtDoors, stepDungeons, leaveDungeons } from './dungeons.js';
import { makeEffect, stepEffects } from './effects.js';

// The helpers the special rules (and tools) need, all from one place.
export {
  emit, alert, damage, heal, kill, raze, splash, launch, addArea, addStatus,
  unitsNear, enemiesNear, friendsNear, buildingsNear,
  spawnUnit, sendAlong, holdAt, postAt, clearTarget, setTarget, dropTarget, walkToward, speedOf, makeMods, refreshMods, refreshUnit,
  wallAt, wallInWay, nearestGate, placeOutside,
  ACTIONS, SUPERS, AREAS, hooks,
};

const OK = Object.freeze({ ok: true });
const no = (reason) => ({ ok: false, reason });
const COMMANDS = new Set(['build', 'wall', 'recruit', 'march', 'order', 'assign', 'action', 'super', 'pick']);
const isParty = (n) => n === 0 || n === 1 || n === 2;
// How high a building's shots start, in world units over its foot: where its lookout is in the
// pictures (src/gfx/art). For the pictures only; a shot's flight and hit take no notice.
const SHOT_FROM = { keep: 160, tower: 115 };
const finite = (n) => typeof n === 'number' && Number.isFinite(n);

export function createGame({ map, seed = 1, difficulty = 'normal', players: seats, options = {} } = {}) {
  if (!map || !Array.isArray(map.slots)) throw new Error('createGame needs a map.');
  if (!Array.isArray(seats) || seats.length !== map.slots.length) {
    throw new Error(`This map has ${map.slots.length} seats, and every one must be filled.`);
  }
  const nav = prepareMap(map);
  const rng = makeRng(seed);
  const opts = {
    rounds: options.rounds ?? RULES.rounds,
    roundTime: options.roundTime ?? RULES.roundTime,
    pickTime: options.pickTime ?? RULES.pickTime,
  };

  const game = {
    // difficulty is checked with Object.hasOwn, so 'constructor' and the like do not count as a level.
    map, nav, rng, seed, options: opts, difficulty: Object.hasOwn(DIFFICULTY, difficulty) ? difficulty : 'normal',
    time: 0,
    phase: 'fight',
    round: 1,
    rounds: opts.rounds,
    roundTimeLeft: opts.roundTime,
    pickTimeLeft: 0,
    winner: null,
    outcome: null,
    players: [], units: [], buildings: [], projectiles: [], zones: [], spots: [], areas: [], walls: [],
    dungeons: makeDungeons(map),
    effect: null,             // the map's terrain effect: { kind, next, times }, or null (effects.js)
    fog: 0,                   // seconds of fog left (the fog effect): shooters see a share as far
    events: [],
    // For the rules. Read if you like, but do not lean on these.
    nextId: 1,
    byId: new Map(),          // id -> unit or building
    slotKeeps: [],            // the keep built at each slot, standing or not
    grid: createUnitGrid(map.width, map.height, 64),
    bgrid: createBuildingGrid(map.width, map.height, 200),
    buildingsDirty: true,
    zoneT: 0,
    pickAge: 0,
    frame: 0,
    lastError: null,          // the last exception a command swallowed, for debugging
    bursts: [], bursting: false, // Unstable bursts waiting to go off (specials.js)
    decoys: [],               // standing buildings with the decoy trait, built or not (units.js, lureFor)
  };

  // Zones and their build spots.
  map.zones.forEach((z, index) => {
    const home = z.home ?? null;
    const zone = {
      id: z.id, index, name: z.name || z.id, x: z.x, y: z.y, r: z.r,
      home, owner: home ?? z.owner ?? null,
      capture: { by: null, progress: 0 }, contested: false, spots: [],
      lastTeam: -1,   // the team that stood in it alone at the last look, or -1
      wall: null,     // the id of the wall round it, standing or going up, or null
    };
    for (const s of z.spots || []) {
      const spot = { index: game.spots.length, zone: index, x: s.x, y: s.y, building: null };
      game.spots.push(spot);
      zone.spots.push(spot.index);
    }
    game.zones.push(zone);
  });
  // Where each zone's wall would put its gates. A zone no road crosses into cannot be walled.
  const wallPlans = game.zones.map((z) => {
    const r = z.r + RULES.wall.pad;
    return { x: z.x, y: z.y, r, gates: ringCrossings(nav, z.x, z.y, r, RULES.wall.mergeGap) };
  });

  // Players, each with a keep at its slot.
  seats.forEach((seat, i) => {
    const f = Object.hasOwn(FACTIONS, seat.faction ?? '') ? FACTIONS[seat.faction] : null;
    if (!f) throw new Error(`There is no faction called ${seat.faction}.`);
    const slot = map.slots[i];
    const kind = (seat.kind ?? slot.kind) === 'bot' ? 'bot' : 'human';
    const p = {
      id: i, slot: i, team: slot.team, faction: f.id, kind,
      difficulty: Object.hasOwn(DIFFICULTY, seat.difficulty ?? '') ? seat.difficulty : game.difficulty,   // each seat may have its own bot level
      name: seat.name || (kind === 'bot' ? `Bot ${i + 1}` : `Player ${i + 1}`),
      color: i,
      alive: true, exiled: false, keep: null, home: null,
      gold: RULES.startGold, income: 0,
      pop: 0, popCap: RULES.popCap,
      unlocked: { conscript: true, archer: true, barracks: true, tower: true, mine: true, wall: true },
      upgrades: {},
      parties: [0, 1, 2].map(() => ({
        reserve: [], count: 0, inside: 0, route: null, order: null, state: 'home',
        lastRoute: null,  // the last route it marched, kept after an order (for the route picker)
        muster: 0,        // how many of the reserve are still due out of the gate for the current plan
        musterT: 0, plan: null,
      })),
      action: { id: f.action.id, cooldown: RULES.actionFirstWait, max: f.action.cooldown, strong: false, radius: f.action.radius, reach: f.action.reach || 0 },
      // The super is locked till its card is taken.
      super: { id: f.super.id, unlocked: false, cooldown: 0, max: f.super.cooldown, radius: f.super.radius, active: 0 },
      offers: null, picked: false,
      stats: { trained: 0, lost: 0, kills: 0, built: 0, razed: 0, zones: 0, earned: 0, spent: 0, actions: 0, supers: 0, dungeons: 0 },
      // For the rules.
      mods: null,
      // A wall counts its gates here. Its cost step counts the zones walled (see costOf).
      owned: { keep: 0, barracks: 0, tower: 0, mine: 0, wall: 0, special: 0, special2: 0 }, // standing, built or not
      done: { keep: 0, barracks: 0, tower: 0, mine: 0, wall: 0, special: 0, special2: 0 },  // standing and finished
      alertAt: { keep: -99, building: -99, zone: -99 },
    };
    p.mods = makeMods(game, p);
    game.players.push(p);
  });
  for (const p of game.players) {
    const slot = map.slots[p.slot];
    const zoneIndex = game.zones.findIndex((z) => z.home === p.slot);
    const keep = makeBuilding(p, 'keep', slot.keep.x, slot.keep.y, { spot: null, zone: zoneIndex >= 0 ? zoneIndex : null, built: 1 });
    // A bot's level may give it a smaller keep (keepHp, a share of the usual).
    const lv = p.kind === 'bot' ? DIFFICULTY[p.difficulty] : null;
    if (lv && lv.keepHp > 0 && lv.keepHp !== 1) { keep.maxHp *= lv.keepHp; keep.hp = keep.maxHp; }
    keep.slot = p.slot;
    p.keep = keep.id;
    p.home = keep.id;
    game.slotKeeps[p.slot] = keep;
  }
  for (const p of game.players) refreshMods(game, p);
  game.effect = makeEffect(game);

  // A zone may start walled (map data: startWall { hp }, the castle's): its owner's wall is up as
  // the game is made, finished and free, its gates hp times as tough. A zone no road crosses gets
  // none. From then on it is a wall like any other: it can fall, and be put up again at the price.
  map.zones.forEach((z, zi) => {
    const owner = game.zones[zi].owner;
    if (!z.startWall || owner === null || !wallPlans[zi].gates.length) return;
    const hp = finite(z.startWall.hp) && z.startWall.hp > 0 ? z.startWall.hp : 1;
    raiseWall(game.players[owner], zi, { built: 1, hp });
  });

  // --------------------------------------------------------------------------------------------
  // Buildings
  // --------------------------------------------------------------------------------------------

  function makeBuilding(p, kind, x, y, { spot = null, zone = null, built = 0 } = {}) {
    const def = FACTIONS[p.faction].buildings[kind];
    const maxHp = def.hp * (p.mods ? p.mods.buildingHp : 1);
    const b = {
      id: game.nextId++, owner: p.id, team: p.team, faction: p.faction, kind,
      spot, zone, x, y, radius: def.radius,
      hp: built >= 1 ? maxHp : maxHp * RULES.buildStartHp, maxHp,
      built,
      target: null, aim: -Math.PI / 2, cooldown: 0,
      assign: null, path: null,
      hurtT: 99,
      train: 0,      // barracks: seconds into the next troop
      troops: 0,     // barracks: its troops alive on the map
      // For the rules.
      def, dead: false, tgt: null, think: 0, slot: null, door: null,
      auraT: 0, aura: null,   // for special buildings with an aura (specials.js)
      guards: null,           // a Nutria Hutch: its posts, who stands on each, and seconds till a new one ([{ x, y, unit, wait }]), once it is up
      wall: null, dir: null,  // a gate: its wall's id, and which way its road runs ({ x, y })
      wrapT: 0,               // seconds left wrapped in vines (Overgrowth), doing nothing
    };
    p.owned[kind] = (p.owned[kind] || 0) + 1;
    if (built >= 1) p.done[kind] = (p.done[kind] || 0) + 1;
    if (def.traits.decoy) game.decoys.push(b);
    game.buildings.push(b);
    game.byId.set(b.id, b);
    game.buildingsDirty = true;
    return b;
  }

  // The road junction at a keep's gate.
  const gateOf = (keep) => game.nav.nodes.get(map.slots[keep.slot].node);
  const standing = (id) => {
    const b = id === null ? null : game.byId.get(id);
    return b && !b.dead && b.kind !== undefined ? b : null;
  };
  const homeKeep = (p) => standing(p.home);

  // The enemy player whose standing keep is nearest to (x, y), or null.
  function nearestEnemy(p, x, y) {
    let best = null, bestD = Infinity;
    for (const q of game.players) {
      if (!q.alive || q.team === p.team || q.keep === null) continue;
      const k = standing(q.keep);
      if (!k) continue;
      const d = Math.hypot(k.x - x, k.y - y);
      if (d < bestD) { bestD = d; best = q; }
    }
    return best;
  }

  // Where a building's troops step out: its edge, on the side nearest the road.
  function doorOf(b) {
    const road = game.nav.nearest(b.x, b.y);
    const dx = road.x - b.x, dy = road.y - b.y, d = Math.hypot(dx, dy) || 1;
    return { x: b.x + (dx / d) * (b.radius + 14), y: b.y + (dy / d) * (b.radius + 14) };
  }

  // Points a barracks' troops at an enemy keep, and turns any troops already out that way too.
  // Without a route they take the shortest way to that keep's gate. With one (from routesFor, so
  // its target is the keep's owner) they go by road to the nearest bit of it and then along it,
  // the way a party out on the map joins the road it is sent down.
  function routeBarracks(b, targetId, route = null) {
    const tp = game.players[targetId];
    const keep = standing(tp.keep);
    if (!keep) return false;
    const gate = gateOf(keep);
    const way = (from) => (route ? game.nav.joinRoute(route, from) : game.nav.path(from, gate)).points;
    b.assign = route ? { mode: 'route', target: targetId, route: route.id } : { mode: 'route', target: targetId };
    b.path = way(b);
    for (const u of game.units) {
      if (u.dead || u.source !== b.id || u.party !== null) continue;
      clearTarget(u);
      sendAlong(game, u, way(u), { goal: keep, job: 'march' });
    }
    return true;
  }

  function stepBuildings(dt) {
    const list = game.buildings;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.dead) continue;
      b.hurtT += dt;
      // Wrapped in vines: nothing at all till it is free, and then its owner's numbers are made
      // fresh, for a Market or the like that stopped working while it was wrapped.
      if (b.wrapT > 0) {
        b.wrapT -= dt;
        if (b.wrapT > 0) continue;
        b.wrapT = 0;
        refreshMods(game, game.players[b.owner]);
      }
      if (b.built < 1) { construct(b, dt); continue; }
      hooks.building(game, b, dt);
      if (b.dead) continue;
      if (b.kind === 'barracks') stepBarracks(b, dt);
      if (b.def.shoots) stepShooter(b, dt);
    }
  }

  function construct(b, dt) {
    const p = game.players[b.owner];
    const step = dt / RULES.buildTime;
    b.built = Math.min(1, b.built + step);
    b.hp = Math.min(b.maxHp, b.hp + b.maxHp * (1 - RULES.buildStartHp) * step);
    // A wall is as built as its least-built gate, and counts as one thing built.
    const w = b.wall !== null ? wallById(b.wall) : null;
    if (w) w.built = leastBuilt(w);
    if (b.built >= 1) {
      p.done[b.kind] = (p.done[b.kind] || 0) + 1;
      if (!w || w.built >= 1) p.stats.built++;
      emit(game, 'built', { building: b.id, owner: b.owner, kind: b.kind, x: b.x, y: b.y });
      refreshMods(game, p);
    }
  }

  function wallById(id) {
    for (const w of game.walls) if (w.id === id) return w;
    return null;
  }

  function leastBuilt(w) {
    let least = 1;
    for (const id of w.gates) {
      const g = game.byId.get(id);
      if (g && !g.dead && g.built < least) least = g.built;
    }
    return least;
  }

  function stepBarracks(b, dt) {
    const p = game.players[b.owner];
    const train = b.def.train || RULES.barracks;
    const every = train.every / p.mods.trainSpeed;
    if (b.train < every) b.train += dt;
    if (b.train < every) return;
    const key = train.unit;
    const def = FACTIONS[p.faction].units[key];
    if (!b.assign) {
      const foe = nearestEnemy(p, b.x, b.y);
      if (!foe || !routeBarracks(b, foe.id)) return;
    }
    if (b.assign.mode === 'route') {
      if (b.troops >= train.maxAlive + p.mods.troopRoom) return;
      const tp = game.players[b.assign.target];
      if (!tp || !tp.alive || tp.keep === null) {
        const next = nearestEnemy(p, b.x, b.y);
        if (!next || !routeBarracks(b, next.id)) return;
      }
      const keep = standing(game.players[b.assign.target].keep);
      if (!keep) return;
      if (!b.door) b.door = doorOf(b);
      const u = spawnUnit(game, p.id, key, b.door.x, b.door.y, { source: b.id });
      sendAlong(game, u, b.path, { goal: keep, job: 'march', from: b.radius + 10 });
      b.troops++;
    } else {
      const party = p.parties[b.assign.party];
      if (party.reserve.length >= RULES.reserveMax || p.pop + def.pop > p.popCap) return;
      party.reserve.push(key);
      p.pop += def.pop;
      emit(game, 'recruit', { player: p.id, party: b.assign.party, unit: key, building: b.id });
    }
    b.train = 0;
    p.stats.trained++;
  }

  function stepShooter(b, dt) {
    const s = b.def.shoots;
    const p = game.players[b.owner];
    if (b.cooldown > 0) b.cooldown -= dt;
    const towerish = b.kind === 'tower' || b.kind === 'keep';
    // In fog (effects.js) it sees only a share as far. Its minimum range stays as it is.
    const fog = game.fog > 0 ? RULES.effects.fog.range : 1;
    const range = s.range * (towerish ? p.mods.towerRange : 1) * (p.mods.rangeBy[b.kind] ?? 1) * fog;
    const minRange = s.minRange || 0;
    // A keep shoots back at whoever is hurting it from beyond its reach (a catapult, say), when
    // nothing nearer is in reach. So one catapult cannot knock a keep down from afar; one behind a
    // party that holds the keep's eye still can. A tower does the same to anything but siege, so a
    // far-sighted archer cannot pick it apart for free; outranging towers is the catapult's job.
    if (b.hitBy && b.hitBy.dead) b.hitBy = null;
    const backs = b.kind === 'keep' || (b.kind === 'tower' && b.hitBy && !b.hitBy.def.tags.includes('siege'));
    const back = backs && RULES.keepShootsBack && b.hitBy
      && game.time - b.hitAt < RULES.keepShootsBack ? b.hitBy : null;
    let t = b.tgt;
    if (t) {
      const gap = Math.hypot(t.x - b.x, t.y - b.y) - t.radius;
      if (t.dead || (gap > range && t !== back) || (minRange && gap < minRange)) { t = null; b.tgt = null; b.target = null; }
    }
    b.think -= dt;
    if (!t && b.think <= 0) {
      b.think = 0.2;
      t = nearestFoe(b, range, minRange) || back;
      if (t) { b.tgt = t; b.target = t.id; }
    }
    if (!t) return;
    b.aim = Math.atan2(t.y - b.y, t.x - b.x);
    if (b.cooldown > 0) return;
    b.cooldown += s.cd; // keep the part of a step it went past, or every shot waits a little extra
    const sp = s.splash || 0;
    launch(game, {
      kind: s.projectile, from: b, owner: b.owner, team: b.team, x: b.x, y: b.y,
      z0: SHOT_FROM[b.kind] ?? 60, target: t, dmg: s.dmg * (b.kind === 'keep' ? keepDmgOf(p) : 1), splash: sp, homing: !sp,
      via: shotVia(b.def, s.projectile, sp > 0), boom: sp ? 'cannon' : null,
    });
    emit(game, 'attack', { building: b.id, owner: b.owner, kind: s.projectile, x: b.x, y: b.y });
  }

  // A bot's level may give its keep a softer shot (keepDmg, a share of the usual).
  function keepDmgOf(p) {
    const lv = p.kind === 'bot' ? DIFFICULTY[p.difficulty] : null;
    return lv && lv.keepDmg > 0 ? lv.keepDmg : 1;
  }

  // The nearest enemy unit a building can shoot. Not one that is hidden (see units.js).
  function nearestFoe(b, range, minRange) {
    let best = null, bestD = Infinity;
    const reach = range + RULES.maxUnitRadius;
    forUnitsNear(game, b.x, b.y, reach, (u) => {
      if (u.team === b.team || u.hidden) return;
      const gap = Math.hypot(u.x - b.x, u.y - b.y) - u.radius;
      if (gap > range || (minRange && gap < minRange)) return;
      if (gap < bestD) { bestD = gap; best = u; }
    });
    return best;
  }

  // --------------------------------------------------------------------------------------------
  // Players: money, cooldowns, and the muster
  // --------------------------------------------------------------------------------------------

  // What a player earns a second, before any bot's share.
  function rawIncome(p) {
    const m = p.mods;
    return RULES.idleIncome * m.idle * (p.exiled ? RULES.exileIncome : 1)
      + p.done.mine * RULES.mineIncome * m.mine
      + m.income;
  }

  // The couch: a team game with two or more people on one side, for a seat with a friend on its
  // side. A bot level may earn and play differently there (DIFFICULTY[level].couch), friend or foe
  // alike. One person with bot friends is not the couch: a child alone met the couch's sharper easy
  // and won a game in five.
  game.onCouch = (id) => {
    const p = game.players[id];
    if (!p || !game.players.some((q) => q.id !== id && q.team === p.team)) return false;
    return game.players.some((q) => q.kind === 'human'
      && game.players.some((r) => r.id !== q.id && r.kind === 'human' && r.team === q.team));
  };

  // A game with people in it, friend or foe. A bot level may play differently in a game of bots
  // alone (DIFFICULTY[level].bots.plays): a Watch game, and the balance tool's bot-against-bot probes.
  game.withPeople = () => game.players.some((q) => q.kind === 'human');
  // A seat with people against it who are still in the game. A bot level earns its own share only
  // then; with nobody but bots against it (a Watch game, a person's bot friend, or once the people
  // against it are out) it earns what it earns against bots (DIFFICULTY[level].bots.income).
  game.facesPeople = (id) => {
    const p = game.players[id];
    return !!p && game.players.some((q) => q.alive && q.kind === 'human' && q.team !== p.team);
  };

  function stepPlayers(dt) {
    for (const p of game.players) {
      if (!p.alive) { p.income = 0; continue; }
      let rate = rawIncome(p);
      if (p.kind === 'bot') {
        // A bot earns a set share of what it digs, however rich anyone else gets.
        const level = DIFFICULTY[p.difficulty];
        let share = level.income;
        if (level.bots && level.bots.income !== undefined && !game.facesPeople(p.id)) share = level.bots.income;
        if (level.couch && level.couch.income !== undefined && game.onCouch(p.id)) share = level.couch.income;
        rate *= share;
      }
      p.income = rate;
      p.gold += rate * dt;
      p.stats.earned += rate * dt;
      if (p.action.cooldown > 0) p.action.cooldown = Math.max(0, p.action.cooldown - dt);
      const sp = p.super;
      if (sp.cooldown > 0) sp.cooldown = Math.max(0, sp.cooldown - dt);
      if (sp.active > 0) sp.active = Math.max(0, sp.active - dt);
      for (let i = 0; i < 3; i++) {
        const party = p.parties[i];
        if (party.muster <= 0) continue;
        party.musterT -= dt;
        while (party.musterT <= 0 && party.muster > 0) {
          party.musterT += RULES.musterGap;
          if (!musterOne(p, i)) { party.muster = 0; break; }
        }
      }
    }
  }

  // Melee first, shooters next, siege last.
  function musterRank(p, key) {
    const def = FACTIONS[p.faction].units[key];
    if (def.tags.includes('siege')) return 2;
    if (def.range > 0 || def.tags.includes('support')) return 1;
    return 0;
  }

  function sortReserve(p, party) {
    const ranked = party.reserve.map((key, i) => ({ key, i, rank: musterRank(p, key) }));
    ranked.sort((a, b) => a.rank - b.rank || a.i - b.i);
    party.reserve = ranked.map((r) => r.key);
  }

  // One unit steps out of the gate and follows its party's plan.
  function musterOne(p, i) {
    const party = p.parties[i];
    const plan = party.plan;
    if (!party.reserve.length || !plan) return false;
    const home = homeKeep(p);
    if (!home) return false;
    const gate = gateOf(home);
    const key = party.reserve.shift();
    party.muster--;
    const lane = (game.rng() * 2 - 1) * RULES.laneWidth;
    if (plan.kind === 'route') {
      const route = plan.route;
      let points = route.points, cum = route.cum;
      if (route.slot !== home.slot) { points = game.nav.joinRoute(route, gate).points; cum = null; }
      const a = points[0], b = points[Math.min(1, points.length - 1)];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
      const u = spawnUnit(game, p.id, key, a.x - dy * lane, a.y + dx * lane, { party: i, lane });
      sendAlong(game, u, points, { cum, goal: game.slotKeeps[route.target] || null, job: 'march' });
    } else {
      const post = postAt(game, plan, plan.next++, FACTIONS[p.faction].units[key].radius);
      const u = spawnUnit(game, p.id, key, gate.x + lane * 0.5, gate.y + (game.rng() * 2 - 1) * 12, { party: i, lane });
      holdAt(game, u, post.x, post.y);
    }
    return true;
  }

  // --------------------------------------------------------------------------------------------
  // Zones
  // --------------------------------------------------------------------------------------------

  const zoneCount = [];
  function stepZones() {
    const tick = RULES.zoneTick;
    const gain = tick / RULES.captureTime;
    const drain = gain * RULES.captureDrain;
    for (const z of game.zones) {
      for (let i = 0; i < game.players.length; i++) zoneCount[i] = 0;
      let mask = 0;
      forUnitsNear(game, z.x, z.y, z.r, (u) => {
        if (u.wild) return;
        zoneCount[u.owner]++;
        mask |= 1 << u.team;
      });
      let teams = 0, team = -1;
      for (let t = 0; t < 31; t++) if (mask & (1 << t)) { teams++; team = t; }
      // A team that was not here alone at the last look has stood here for less than a look, so
      // this look counts for nothing. Else a capture would take 4.8 to 5 seconds, not 5.
      const was = z.lastTeam;
      z.lastTeam = teams === 1 ? team : -1;
      const ownerTeam = z.owner !== null ? game.players[z.owner].team : -1;
      z.contested = teams > 1;
      if (z.owner !== null && (mask & ~(1 << ownerTeam))) alert(game, z.owner, 'zone', z.x, z.y);

      const cap = z.capture;
      if (z.home !== null) { cap.by = null; cap.progress = 0; continue; } // a home zone cannot be taken
      if (teams > 1) continue; // a standoff: progress holds
      if (teams === 0 || team === ownerTeam) {
        cap.progress = Math.max(0, cap.progress - drain);
        if (cap.progress === 0) cap.by = null;
        continue;
      }
      // A building of another team still standing in the zone blocks it.
      let blocked = false;
      for (const b of game.buildings) if (!b.dead && b.zone === z.index && b.team !== team) { blocked = true; break; }
      if (blocked) continue;
      let leader = -1;
      for (let i = 0; i < game.players.length; i++) {
        if (game.players[i].team !== team || zoneCount[i] === 0) continue;
        if (leader < 0 || zoneCount[i] > zoneCount[leader] || (zoneCount[i] === zoneCount[leader] && i === cap.by)) leader = i;
      }
      if (cap.by !== null && game.players[cap.by].team !== team) {
        if (was === team) cap.progress -= gain; // someone else's progress drains first
        if (cap.progress <= 0) { cap.progress = 0; cap.by = leader; }
        continue;
      }
      cap.by = leader;
      if (was === team) cap.progress += gain;
      if (cap.progress >= 1 - 1e-9) {
        const from = z.owner;
        z.owner = leader;
        cap.progress = 0;
        cap.by = null;
        game.players[leader].stats.zones++;
        emit(game, 'captured', { zone: z.index, player: leader, from, x: z.x, y: z.y });
      }
    }
  }

  // --------------------------------------------------------------------------------------------
  // Keeps falling, exile, elimination, and the end
  // --------------------------------------------------------------------------------------------

  game._keepFell = function keepFell(keep, by) {
    const owner = game.players[keep.owner];
    if (owner.keep === keep.id) owner.keep = null;
    const zone = keep.zone !== null ? game.zones[keep.zone] : null;
    if (zone) {
      zone.home = null;
      zone.owner = null;
      zone.capture.by = null;
      zone.capture.progress = 0;
    }
    // Everything in the home zone falls with it.
    for (const b of game.buildings) {
      if (!b.dead && b.owner === owner.id && b.zone === keep.zone && b.kind !== 'keep') raze(game, b, null, { bounty: false });
    }
    // Who sleeps where now. A team with no keep at all is out.
    for (const p of game.players) {
      if (!p.alive || p.team !== owner.team || p.keep !== null) continue;
      if (p.home !== keep.id && homeKeep(p)) continue; // its couch is fine
      let host = null, bestD = Infinity;
      for (const q of game.players) {
        if (!q.alive || q.team !== p.team || q.keep === null) continue;
        const k = standing(q.keep);
        if (!k) continue;
        const d = Math.hypot(k.x - keep.x, k.y - keep.y);
        if (d < bestD) { bestD = d; host = k; }
      }
      if (host) {
        p.exiled = true;
        p.home = host.id;
        emit(game, 'exiled', { player: p.id, host: host.owner });
      } else eliminate(p);
    }
    // Barracks that sent their troops at this keep pick the next one now. Waiting for the next
    // troop would leave their route pointing at rubble, and a barracks with a full house never
    // trains one. One sent down a road to this keep takes the shortest way to the next one.
    for (const b of game.buildings) {
      if (b.dead || b.kind !== 'barracks' || !b.assign || b.assign.mode !== 'route' || b.assign.target !== owner.id) continue;
      const next = nearestEnemy(game.players[b.owner], b.x, b.y);
      if (next) routeBarracks(b, next.id);
    }
    checkConquest();
  };

  // A gate fell (raze calls this): the whole wall comes down. The others fall with no bounty of
  // their own, and the wall is gone from the list. Each gate's raze comes back here, and finds the
  // wall already down.
  game._wallFell = function wallFell(gate, by) {
    const w = wallById(gate.wall);
    if (!w || w.dead) return;
    w.dead = true;
    game.walls = game.walls.filter((x) => x !== w);
    const zone = game.zones[w.zone];
    if (zone.wall === w.id) zone.wall = null;
    for (const id of w.gates) {
      const b = game.byId.get(id);
      if (b && !b.dead) raze(game, b, by, { bounty: false });
    }
    const who = by !== null && by !== undefined && game.players[by] ? by : null;
    emit(game, 'breach', { zone: w.zone, owner: w.owner, by: who, x: w.x, y: w.y, r: w.r });
  };

  function eliminate(p) {
    if (!p.alive) return;
    p.alive = false;
    p.exiled = false;
    p.keep = null;
    p.home = null;
    p.offers = null;
    p.picked = true;
    p.income = 0;
    p.super.active = 0;
    for (const u of game.units) if (!u.dead && u.owner === p.id) kill(game, u, null, true);
    for (const b of game.buildings) if (!b.dead && b.owner === p.id && b.kind !== 'keep') raze(game, b, null, { bounty: false });
    // Their shots in the air and their storms and clouds go home with them. They are marked, not
    // removed, because this can happen while those lists are being stepped through.
    for (const s of game.projectiles) if (s.owner === p.id) s.done = true;
    for (const a of game.areas) if (a.owner === p.id) a.cancelled = true;
    // And whoever was in a dungeon.
    leaveDungeons(game, p.id);
    for (const party of p.parties) {
      party.reserve = [];
      party.muster = 0;
      party.count = 0;
      party.inside = 0;
      party.state = 'home';
      party.plan = null;
    }
    p.pop = 0;
    for (const z of game.zones) {
      if (z.owner === p.id) z.owner = null;
      if (z.capture.by === p.id) { z.capture.by = null; z.capture.progress = 0; }
    }
    emit(game, 'eliminated', { player: p.id });
  }

  function checkConquest() {
    if (game.phase === 'over') return;
    const teams = new Set();
    for (const p of game.players) if (p.alive && p.keep !== null && standing(p.keep)) teams.add(p.team);
    if (teams.size > 1) return;
    if (teams.size === 1) finish({ kind: 'conquest', team: [...teams][0] });
    else finish({ kind: 'draw', team: null });
  }

  // The last round is over: the team whose keeps have the most health left wins.
  function timeOut() {
    const score = new Map();
    for (const p of game.players) {
      const k = p.alive ? standing(p.keep) : null;
      if (!k) continue;
      score.set(p.team, (score.get(p.team) || 0) + k.hp / k.maxHp);
    }
    const ranked = [...score.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    if (!ranked.length || (ranked.length > 1 && Math.abs(ranked[0][1] - ranked[1][1]) < 1e-9)) finish({ kind: 'draw', team: null });
    else finish({ kind: 'time', team: ranked[0][0] });
  }

  function finish(outcome) {
    game.outcome = outcome;
    game.winner = outcome.team;
    game.phase = 'over';
    for (const p of game.players) { p.offers = null; p.picked = false; }
    if (outcome.team !== null) for (const u of game.units) if (!u.dead && u.team === outcome.team) u.cheering = true;
    emit(game, 'over', { winner: outcome.team, kind: outcome.kind });
  }

  // --------------------------------------------------------------------------------------------
  // Rounds and upgrades
  // --------------------------------------------------------------------------------------------

  // The unit key or building kind an unlock card opens up for a faction, or null.
  function unlockKey(factionId, upgradeId) {
    const f = FACTIONS[factionId];
    for (const key of f.unitOrder) if (f.units[key].unlock === upgradeId) return key;
    for (const kind of f.buildingOrder) if (f.buildings[kind].unlock === upgradeId) return kind;
    return null;
  }

  function makeOffers(p) {
    // The super: card 1 for everyone without it, from the cards after round superRound on, till it
    // is taken, and never before. A child who passed it over for a shiny unit gets it back next time.
    const wantsSuper = !p.super.unlocked && (p.upgrades.u_super || 0) < 1 && game.round >= RULES.superRound;
    const unlocks = UPGRADE_ORDER.filter((id) => {
      if (UPGRADES[id].kind !== 'unlock' || (p.upgrades[id] || 0) >= 1) return false;
      const key = unlockKey(p.faction, id);
      return key !== null && !p.unlocked[key];
    });
    const boosts = UPGRADE_ORDER.filter((id) => UPGRADES[id].kind === 'boost' && (p.upgrades[id] || 0) < UPGRADES[id].max);
    game.rng.shuffle(unlocks);
    game.rng.shuffle(boosts);
    const offers = [];
    // Card 1: the super, till it is taken; else an unlock, if any are left.
    if (wantsSuper) offers.push('u_super');
    else if (unlocks.length) offers.push(unlocks.pop()); else if (boosts.length) offers.push(boosts.pop());
    // Card 2: an unlock half the time, else a boost.
    if (unlocks.length && game.rng() < RULES.secondUnlockChance) offers.push(unlocks.pop());
    else if (boosts.length) offers.push(boosts.pop());
    else if (unlocks.length) offers.push(unlocks.pop());
    // Card 3: a boost.
    if (boosts.length) offers.push(boosts.pop()); else if (unlocks.length) offers.push(unlocks.pop());
    return offers.slice(0, RULES.offerCount);
  }

  function applyUpgrade(p, id) {
    const up = UPGRADES[id];
    if (!up) return false;
    const level = p.upgrades[id] || 0;
    if (level >= up.max) return false;
    p.upgrades[id] = level + 1;
    if (up.kind === 'unlock') {
      const key = unlockKey(p.faction, id);
      if (key) p.unlocked[key] = true;
    }
    // The super is ready a little while after its card is taken.
    if (up.kind === 'super' && !p.super.unlocked) {
      p.super.unlocked = true;
      p.super.cooldown = RULES.superFirstWait;
    }
    refreshMods(game, p);
    if (id === 'b_bricks') for (const b of game.buildings) if (!b.dead && b.owner === p.id) b.hp = b.maxHp;
    return true;
  }
  // A card for free: a dungeon's loot (dungeons.js).
  game._upgrade = (p, id) => applyUpgrade(p, id);

  function pickFor(p, index) {
    const id = p.offers[index];
    p.picked = true;
    if (id) {
      applyUpgrade(p, id);
      emit(game, 'pick', { player: p.id, upgrade: id });
    }
  }

  function endRound() {
    game.roundTimeLeft = 0;
    emit(game, 'round_end', { round: game.round });
    if (game.round >= game.rounds) { timeOut(); return; }
    game.phase = 'intermission';
    game.pickTimeLeft = game.options.pickTime;
    game.pickAge = 0;
    for (const p of game.players) {
      if (!p.alive) { p.offers = null; p.picked = true; continue; }
      p.offers = makeOffers(p);
      p.picked = p.offers.length === 0;
    }
  }

  function startRound() {
    game.round++;
    game.phase = 'fight';
    game.roundTimeLeft = game.options.roundTime;
    game.pickTimeLeft = 0;
    for (const p of game.players) { p.offers = null; p.picked = false; }
    emit(game, 'round_start', { round: game.round });
  }

  function stepIntermission(dt) {
    game.pickTimeLeft = Math.max(0, game.pickTimeLeft - dt);
    game.pickAge += dt;
    let waiting = false;
    for (const p of game.players) {
      if (!p.alive || p.picked) continue;
      if (p.kind === 'bot' && game.pickAge >= RULES.botPickWait) pickFor(p, 0);
      else waiting = true;
    }
    if (waiting && game.pickTimeLeft > 0) return;
    for (const p of game.players) if (p.alive && !p.picked) pickFor(p, 0); // time is up: the first card
    startRound();
  }

  // --------------------------------------------------------------------------------------------
  // The step
  // --------------------------------------------------------------------------------------------

  function tick(dt) {
    game.frame++;
    if (game.phase === 'over') {
      for (const u of game.units) u.animT += dt; // the winners cheer
      tidy();
      return;
    }
    if (game.phase === 'intermission') { stepIntermission(dt); return; }

    game.time += dt;
    game.roundTimeLeft -= dt;
    // A command may have put a building up or knocked one down (an action can) since the last step.
    if (game.buildingsDirty) sweepBuildings();

    stepPlayers(dt);
    stepBuildings(dt);
    stepUnits(game, dt);
    separate(game, dt);
    stepProjectiles(game, dt);
    if (game.effect) stepEffects(game, dt);
    stepAreas(game, dt);
    game.zoneT -= dt;
    if (game.zoneT <= 0) {
      game.zoneT += RULES.zoneTick;
      stepZones();
      if (game.dungeons.length) lookAtDoors(game);
    }
    if (game.dungeons.length) stepDungeons(game, dt);
    sweep();

    if (game.phase === 'fight' && game.roundTimeLeft <= 0) endRound();
  }

  // Sweeps up the fallen, rebuilds the grids, and counts heads.
  function sweep() {
    const units = game.units;
    let w = 0;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.dead) { game.byId.delete(u.id); continue; }
      units[w++] = u;
    }
    units.length = w;
    if (game.buildingsDirty) sweepBuildings();
    tidy();
    rebuildUnitGrid(game.grid, units);
    census();
  }

  // Drops shots and areas that were called off (their player is out) in the middle of a step.
  function tidy() {
    const ps = game.projectiles;
    let k = 0;
    for (let i = 0; i < ps.length; i++) if (!ps[i].done) ps[k++] = ps[i];
    ps.length = k;
    const as = game.areas;
    k = 0;
    for (let i = 0; i < as.length; i++) if (!as[i].cancelled) as[k++] = as[i];
    as.length = k;
  }

  // Takes fallen buildings off the list, and makes the building grid fresh.
  function sweepBuildings() {
    const bs = game.buildings;
    let k = 0;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i];
      if (b.dead) { game.byId.delete(b.id); continue; }
      bs[k++] = b;
    }
    bs.length = k;
    if (game.decoys.length) game.decoys = game.decoys.filter((b) => !b.dead);
    rebuildBuildingGrid(game.bgrid, game.buildings, 60);
    game.buildingsDirty = false;
  }

  function census() {
    const players = game.players;
    for (const p of players) {
      const units = FACTIONS[p.faction].units;
      let pop = 0;
      for (const party of p.parties) {
        party.count = 0;
        party.inside = 0;
        for (const key of party.reserve) pop += units[key].pop;
      }
      p.pop = pop;
    }
    // Units off in a dungeon still take room, and still belong to their party.
    for (const d of game.dungeons) {
      if (!d.inside.length) continue;
      const p = players[d.owner];
      const units = FACTIONS[p.faction].units;
      for (const r of d.inside) {
        const party = p.parties[r.party];
        party.count++;
        party.inside++;
        p.pop += units[r.key].pop;
      }
    }
    for (const b of game.buildings) {
      if (b.kind === 'barracks') b.troops = 0;
      if (b.tgt && b.tgt.dead) { b.tgt = null; b.target = null; }
    }
    for (const u of game.units) {
      const boost = u.boost;
      boost.speed = 1; boost.rate = 1; boost.dmg = 1;
      // Nobody aims at a fallen thing, not even through the intermission.
      if (u.tgt && u.tgt.dead) { u.tgt = null; u.target = null; u.sieging = false; u.resume = true; }
      if (u.party !== null) {
        const p = players[u.owner];
        const party = p.parties[u.party];
        party.count++;
        p.pop += u.def.pop;
      }
      if (u.source !== null) {
        const b = game.byId.get(u.source);
        if (b && b.kind === 'barracks') b.troops++;
      }
    }
    for (const p of players) {
      for (const party of p.parties) {
        // Delving while any are in a dungeon; once they are all out, back to what its plan says.
        if (party.inside > 0) party.state = 'delving';
        else if (party.state === 'delving') party.state = planState(party);
        if (party.count === 0 && party.muster <= 0) party.state = 'home';
      }
    }
  }

  // What a party with nobody in a dungeon is doing, by its plan.
  function planState(party) {
    if (party.inside > 0) return 'delving';
    if (!party.plan) return 'home';
    return party.plan.kind === 'route' ? 'marching' : 'holding';
  }

  game.step = function step(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 1);
    const n = Math.max(1, Math.ceil(dt / RULES.maxStep - 1e-9));
    const h = dt / n;
    for (let i = 0; i < n; i++) tick(h);
  };

  game.takeEvents = function takeEvents() {
    const out = game.events;
    game.events = [];
    return out;
  };

  // --------------------------------------------------------------------------------------------
  // Commands
  // --------------------------------------------------------------------------------------------

  game.command = function command(playerId, cmd) {
    let res;
    try {
      res = runCommand(playerId, cmd);
    } catch (err) {
      game.lastError = err;
      res = no('bad');
    }
    if (!res.ok) {
      const p = Number.isInteger(playerId) ? game.players[playerId] : null;
      if (p && p.kind === 'human') emit(game, 'denied', { player: p.id, reason: res.reason });
    }
    return res;
  };

  function runCommand(playerId, cmd) {
    const p = Number.isInteger(playerId) ? game.players[playerId] : undefined;
    if (!p || !cmd || typeof cmd !== 'object' || !COMMANDS.has(cmd.type)) return no('bad');
    if (cmd.type === 'pick') {
      if (game.phase !== 'intermission') return no('phase');
      if (!p.alive) return no('dead');
      if (p.picked || !p.offers || !Number.isInteger(cmd.index) || cmd.index < 0 || cmd.index >= p.offers.length) return no('bad');
      pickFor(p, cmd.index);
      return OK;
    }
    if (game.phase !== 'fight') return no('phase');
    if (!p.alive) return no('dead');
    switch (cmd.type) {
      case 'build': return build(p, cmd);
      case 'wall': return wall(p, cmd);
      case 'recruit': return recruit(p, cmd);
      case 'march': return march(p, cmd);
      case 'order': return order(p, cmd);
      case 'assign': return assign(p, cmd);
      case 'action': return action(p, cmd);
      case 'super': return superCmd(p, cmd);
    }
    return no('bad');
  }

  function build(p, cmd) {
    const kind = cmd.kind;
    if (!BUILD_KINDS.includes(kind)) return no('bad');
    const si = cmd.spot;
    if (!Number.isInteger(si) || si < 0 || si >= game.spots.length) return no('bad');
    if (!p.unlocked[kind]) return no('locked');
    if (!game.canBuild(p.id, si)) return no('spot');
    const cost = game.costOf(p.id, kind);
    if (p.gold + 1e-9 < cost) return no('gold');
    p.gold = Math.max(0, p.gold - cost);
    p.stats.spent += cost;
    const spot = game.spots[si];
    const b = makeBuilding(p, kind, spot.x, spot.y, { spot: si, zone: spot.zone, built: 0 });
    spot.building = b.id;
    // Anyone holding a post where it went up takes a new one round it, clear of everyone else's.
    const holding = (u) => !u.dead && u.job === 'post' && u.post;
    const moved = game.units.filter((u) => holding(u) && Math.hypot(u.post.x - b.x, u.post.y - b.y) < b.radius + u.radius);
    if (moved.length) {
      const taken = game.units.filter((u) => holding(u) && !moved.includes(u)).map((u) => ({ x: u.post.x, y: u.post.y, r: u.radius }));
      const plan = { x: b.x, y: b.y, next: 0, taken };
      for (const u of moved) {
        const post = postAt(game, plan, plan.next++, u.radius);
        holdAt(game, u, post.x, post.y);
      }
    }
    if (kind === 'barracks') {
      b.door = doorOf(b);
      const foe = nearestEnemy(p, b.x, b.y);
      if (foe) routeBarracks(b, foe.id);
      else b.assign = { mode: 'party', party: 0 };
    }
    emit(game, 'build', { building: b.id, owner: p.id, kind, x: b.x, y: b.y });
    return OK;
  }

  // A wall round a zone: one gate goes up where each road crosses the ring, all at once.
  function wall(p, cmd) {
    const zi = cmd.zone;
    if (!Number.isInteger(zi) || zi < 0 || zi >= game.zones.length) return no('bad');
    const can = game.canWall(p.id, zi);
    if (!can.ok) return can;
    const cost = game.costOf(p.id, 'wall');
    p.gold = Math.max(0, p.gold - cost);
    p.stats.spent += cost;
    for (const b of raiseWall(p, zi)) emit(game, 'build', { building: b.id, owner: p.id, kind: 'wall', x: b.x, y: b.y });
    return OK;
  }

  // Puts a wall round a zone for a player: its gates, `built` that far (0 for just started), and hp
  // times as tough as usual. Gives back the gates.
  function raiseWall(p, zi, { built = 0, hp = 1 } = {}) {
    const plan = wallPlans[zi];
    const w = { id: game.nextId++, zone: zi, owner: p.id, team: p.team, x: plan.x, y: plan.y, r: plan.r, gates: [], built, dead: false };
    game.walls.push(w);
    game.zones[zi].wall = w.id;
    const gates = [];
    for (const c of plan.gates) {
      const b = makeBuilding(p, 'wall', c.x, c.y, { spot: null, zone: zi, built });
      if (hp !== 1) { b.maxHp *= hp; b.hp *= hp; }
      b.wall = w.id;
      b.dir = { x: c.dx, y: c.dy };
      w.gates.push(b.id);
      gates.push(b);
    }
    return gates;
  }

  function recruit(p, cmd) {
    const f = FACTIONS[p.faction];
    const key = cmd.unit;
    if (!isParty(cmd.party) || typeof key !== 'string' || !Object.hasOwn(f.units, key)) return no('bad');
    const def = f.units[key];
    if (!def.buyable) return no('bad');
    if (!p.unlocked[key]) return no('locked');
    const party = p.parties[cmd.party];
    if (party.reserve.length >= RULES.reserveMax) return no('full');
    if (p.pop + def.pop > p.popCap) return no('pop');
    const cost = game.costOf(p.id, key);
    if (p.gold + 1e-9 < cost) return no('gold');
    p.gold = Math.max(0, p.gold - cost);
    p.stats.spent += cost;
    p.stats.trained++;
    party.reserve.push(key);
    p.pop += def.pop;
    emit(game, 'recruit', { player: p.id, party: cmd.party, unit: key });
    return OK;
  }

  // The members of a party out on the map.
  function partyUnits(p, i) {
    const out = [];
    for (const u of game.units) if (!u.dead && u.owner === p.id && u.party === i) out.push(u);
    return out;
  }

  function march(p, cmd) {
    if (!isParty(cmd.party)) return no('bad');
    const route = game.routesFor(p.id).find((r) => r.id === cmd.route);
    if (!route) return no('bad');
    const party = p.parties[cmd.party];
    const members = partyUnits(p, cmd.party);
    // Units in a dungeon cannot be called out, but they take the new plan when they come out.
    if (!party.reserve.length && !members.length && !party.inside) return no('empty');
    party.route = route.id;
    party.lastRoute = route.id;
    party.order = null;
    party.plan = { kind: 'route', route };
    party.state = planState(party);
    sortReserve(p, party);
    // A muster already under way keeps its clock, so pressing again cannot hurry the gate.
    if (party.muster <= 0) party.musterT = 0;
    party.muster = party.reserve.length;
    const goal = game.slotKeeps[route.target] || null;
    for (const u of members) {
      clearTarget(u);
      sendAlong(game, u, game.nav.joinRoute(route, u).points, { goal, job: 'march' });
    }
    const gate = gateOf(homeKeep(p));
    emit(game, 'march', { player: p.id, party: cmd.party, route: route.id, x: gate.x, y: gate.y });
    return OK;
  }

  function order(p, cmd) {
    if (!finite(cmd.x) || !finite(cmd.y)) return no('bad');
    const all = cmd.party === null || cmd.party === undefined;
    if (!all && !isParty(cmd.party)) return no('bad');
    const list = all ? [0, 1, 2] : [cmd.party];
    let x = Math.min(map.width - 30, Math.max(30, cmd.x));
    let y = Math.min(map.height - 30, Math.max(30, cmd.y));
    // Near a dungeon's door, it is an order into the dungeon: to the door itself.
    const den = game.dungeons.length ? dungeonNear(game, x, y, RULES.dungeon.radius) : null;
    if (den) { x = den.x; y = den.y; }
    // The ring of posts faces the way the party comes in from its gate, so mirrored seats get
    // mirrored rings and neither side's posts lean nearer the enemy.
    const home = homeKeep(p);
    const from = home ? gateOf(home) : null;
    const face = from && Math.hypot(x - from.x, y - from.y) > 1 ? Math.atan2(y - from.y, x - from.x) : 0;
    const plan = { kind: 'order', x, y, next: 0, face };
    const members = [];
    let any = false;
    for (const i of list) {
      const party = p.parties[i];
      const here = partyUnits(p, i);
      if (!party.reserve.length && !here.length && !party.inside) continue;
      any = true;
      party.order = den ? { x, y, dungeon: den.index } : { x, y };
      party.route = null;
      party.plan = plan;
      party.state = planState(party);
      sortReserve(p, party);
      if (party.muster <= 0) party.musterT = 0; // as in march: no hurrying the gate
      party.muster = party.reserve.length;
      members.push(...here);
    }
    if (!any) return no('empty');
    // The nearest take the middle posts, so nobody has to climb over anybody.
    members.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y) || a.id - b.id);
    for (const u of members) {
      clearTarget(u);
      const post = postAt(game, plan, plan.next++, u.radius);
      holdAt(game, u, post.x, post.y);
    }
    emit(game, 'order', { player: p.id, party: all ? null : cmd.party, x, y, dungeon: den ? den.index : null });
    return OK;
  }

  function assign(p, cmd) {
    const b = game.byId.get(cmd.building);
    if (!b || b.dead || b.kind !== 'barracks' || b.owner !== p.id) return no('bad');
    if (cmd.mode === 'route') {
      // A road, by its id in routesFor: its troops go down that road to the keep at its end.
      if (cmd.route !== undefined && cmd.route !== null) {
        const route = typeof cmd.route === 'string' ? game.routesFor(p.id).find((r) => r.id === cmd.route) : null;
        if (!route) return no('bad');
        if (cmd.target !== undefined && cmd.target !== null && cmd.target !== route.target) return no('bad');
        if (!routeBarracks(b, route.target, route)) return no('bad');
        return OK;
      }
      // A keep: its troops take the shortest way there.
      const tp = Number.isInteger(cmd.target) ? game.players[cmd.target] : null;
      if (!tp || tp.team === p.team || !tp.alive || tp.keep === null) return no('bad');
      if (!routeBarracks(b, tp.id)) return no('bad');
      return OK;
    }
    if (cmd.mode === 'party') {
      if (!isParty(cmd.party)) return no('bad');
      b.assign = { mode: 'party', party: cmd.party };
      b.path = null;
      return OK;
    }
    return no('bad');
  }

  function action(p, cmd) {
    if (!finite(cmd.x) || !finite(cmd.y)) return no('bad');
    if (p.action.cooldown > 0) return no('cooldown');
    const h = ACTIONS[p.action.id] || {};
    const strong = (p.upgrades.s_action || 0) > 0;
    if (h.check) {
      const reason = h.check(game, p, cmd.x, cmd.y, strong);
      if (reason) return no(reason);
    }
    p.action.cooldown = p.action.max;
    p.stats.actions++;
    emit(game, 'action', { player: p.id, id: p.action.id, x: cmd.x, y: cmd.y });
    if (h.run) h.run(game, p, cmd.x, cmd.y, strong);
    return OK;
  }

  // The super: like the action, once its card is taken.
  function superCmd(p, cmd) {
    if (!finite(cmd.x) || !finite(cmd.y)) return no('bad');
    const sp = p.super;
    if (!sp.unlocked) return no('locked');
    if (sp.cooldown > 0) return no('cooldown');
    const h = SUPERS[sp.id] || {};
    if (h.check) {
      const reason = h.check(game, p, cmd.x, cmd.y);
      if (reason) return no(reason);
    }
    sp.cooldown = sp.max;
    p.stats.supers++;
    emit(game, 'super', { player: p.id, id: sp.id, x: cmd.x, y: cmd.y });
    if (h.run) h.run(game, p, cmd.x, cmd.y);
    return OK;
  }

  // --------------------------------------------------------------------------------------------
  // Helpers
  // --------------------------------------------------------------------------------------------

  // The routes a player's parties can march from its home keep, to enemies still standing.
  game.routesFor = function routesFor(playerId) {
    const p = game.players[playerId];
    if (!p || !p.alive) return [];
    const home = homeKeep(p);
    if (!home) return [];
    return (game.nav.routes[home.slot] || []).filter((r) => {
      const q = game.players[r.target];
      return q && q.alive && q.team !== p.team && standing(q.keep);
    });
  };

  // Enemy player ids with a keep still standing.
  game.targetsFor = function targetsFor(playerId) {
    const p = game.players[playerId];
    if (!p) return [];
    return game.players.filter((q) => q.alive && q.team !== p.team && standing(q.keep)).map((q) => q.id);
  };

  // What a unit key or building kind costs this player right now. NaN if it is not theirs to buy.
  game.costOf = function costOf(playerId, key) {
    const p = game.players[playerId];
    if (!p) return NaN;
    const f = FACTIONS[p.faction];
    const m = p.mods;
    if (Object.hasOwn(f.units, key)) {
      return Math.round(f.units[key].cost * m.unitCost * (m.costBy[key] ?? 1) * m.discount);
    }
    if (BUILD_KINDS.includes(key) || key === 'wall') {
      // A wall's step counts the zones walled; everything else counts what is standing.
      const have = key === 'wall' ? game.walls.filter((w) => w.owner === p.id).length : (p.owned[key] || 0);
      const base = f.buildings[key].cost + RULES.costStep[key] * have;
      return Math.round(base * m.buildCost * (m.costBy[key] ?? 1) * m.discount);
    }
    return NaN;
  };

  // Whether a player could buy a unit or building now (not counting the phase, or the room in a
  // party's reserve, or a free spot). { ok, reason }.
  game.canBuy = function canBuy(playerId, key) {
    const p = game.players[playerId];
    if (!p) return no('bad');
    const f = FACTIONS[p.faction];
    const isUnit = Object.hasOwn(f.units, key);
    if (!isUnit && !BUILD_KINDS.includes(key) && key !== 'wall') return no('bad');
    if (isUnit && !f.units[key].buyable) return no('bad');
    if (!p.alive) return no('dead');
    if (!p.unlocked[key]) return no('locked');
    if (isUnit && p.pop + f.units[key].pop > p.popCap) return no('pop');
    if (p.gold + 1e-9 < game.costOf(playerId, key)) return no('gold');
    return OK;
  };

  // True if the spot is empty and in a zone this player controls.
  game.canBuild = function canBuild(playerId, spotIndex) {
    const p = game.players[playerId];
    const spot = game.spots[spotIndex];
    if (!p || !p.alive || !spot || spot.building !== null) return false;
    return game.zones[spot.zone].owner === p.id;
  };

  // Whether a player could wall a zone now (not counting the phase): { ok, reason }. 'zone' if
  // it is not theirs, or no road crosses its ring; 'walled' if it has a wall, up or going up.
  game.canWall = function canWall(playerId, zoneIndex) {
    const p = game.players[playerId];
    if (!p || !Number.isInteger(zoneIndex) || zoneIndex < 0 || zoneIndex >= game.zones.length) return no('bad');
    if (!p.alive) return no('dead');
    if (!p.unlocked.wall) return no('locked');
    const z = game.zones[zoneIndex];
    if (z.owner !== p.id || !wallPlans[zoneIndex].gates.length) return no('zone');
    if (z.wall !== null) return no('walled');
    if (p.gold + 1e-9 < game.costOf(playerId, 'wall')) return no('gold');
    return OK;
  };

  // Where a zone's wall goes, walled or not: { x, y, r (the ring), gates: [{ x, y, dx, dy, edge }] }.
  // A fresh copy, for the pictures and the bots.
  game.wallPlan = function wallPlan(zoneIndex) {
    const plan = wallPlans[zoneIndex];
    return plan ? { x: plan.x, y: plan.y, r: plan.r, gates: plan.gates.map((c) => ({ ...c })) } : null;
  };

  // A wall standing or going up, by its id (a gate's b.wall, or a zone's z.wall), or null.
  game.wallById = (id) => wallById(id);

  // The dungeon (in game.dungeons) whose door is nearest (x, y), within max, or null. For the
  // controls and the bots: an order within RULES.dungeon.radius of a door goes in.
  game.dungeonNear = (x, y, max = Infinity) => dungeonNear(game, x, y, max);

  game.spotNear = function spotNear(x, y, max = Infinity) {
    let best = -1, bestD = max;
    for (const s of game.spots) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d <= bestD) { bestD = d; best = s.index; }
    }
    return best;
  };

  game.buildingNear = function buildingNear(x, y, max = Infinity) {
    let best = null, bestD = max;
    for (const b of game.buildings) {
      if (b.dead) continue;
      const d = Math.max(0, Math.hypot(b.x - x, b.y - y) - b.radius);
      if (d <= bestD) { bestD = d; best = b; }
    }
    return best;
  };

  game.unitById = function unitById(id) {
    const u = game.byId.get(id);
    return u && u.type !== undefined && !u.dead ? u : null;
  };

  game.buildingById = function buildingById(id) {
    const b = game.byId.get(id);
    return b && b.kind !== undefined && !b.dead ? b : null;
  };

  // An upgrade card, worded for this player's faction.
  game.upgradeInfo = function upgradeInfo(playerId, upgradeId) {
    const p = game.players[playerId];
    const up = UPGRADES[upgradeId];
    if (!p || !up) return null;
    const f = FACTIONS[p.faction];
    const level = p.upgrades[upgradeId] || 0;
    const info = { id: upgradeId, name: '', desc: '', flavor: '', kind: up.kind, level, max: up.max, key: null, label: 'Boost' };
    if (up.kind === 'unlock') {
      const key = unlockKey(p.faction, upgradeId);
      const thing = key ? f.units[key] || f.buildings[key] : null;
      if (!thing) return info;
      const building = !f.units[key];
      info.key = key;
      info.label = building ? 'New building' : 'New unit';
      info.name = thing.name;
      info.desc = thing.desc;
      info.flavor = thing.flavor || '';
    } else if (up.kind === 'super') {
      info.label = 'Super';
      info.name = f.super.name;
      info.desc = f.super.desc;
      info.flavor = f.super.flavor;
    } else if (up.from) {
      const src = f[up.from];
      info.label = src.name;
      info.name = src.upgrade.name;
      info.desc = src.upgrade.desc;
      info.flavor = src.upgrade.flavor;
    } else {
      info.name = up.name;
      info.desc = up.desc;
      info.flavor = up.flavor;
    }
    return info;
  };

  // --------------------------------------------------------------------------------------------
  // Cheats, for tests and tools. Never used by the game itself.
  // --------------------------------------------------------------------------------------------

  game.grant = function grant(playerId, gold) {
    const p = game.players[playerId];
    if (p && finite(gold)) p.gold = Math.max(0, p.gold + gold);
  };

  // Unlocks a unit key, a building kind, or 'super' (ready at once). 'all' is everything.
  game.unlock = function unlock(playerId, key) {
    const p = game.players[playerId];
    if (!p) return;
    const f = FACTIONS[p.faction];
    const keys = key === 'all' ? [...f.unitOrder, ...f.buildingOrder] : [key];
    for (const k of keys) if (Object.hasOwn(f.units, k) || BUILD_KINDS.includes(k) || k === 'wall') p.unlocked[k] = true;
    if (key === 'all' || key === 'super') { p.super.unlocked = true; p.super.cooldown = 0; }
  };

  game.applyUpgrade = function applyUpgradeCheat(playerId, upgradeId) {
    const p = game.players[playerId];
    return p ? applyUpgrade(p, upgradeId) : false;
  };

  // skipTo('intermission') ends the round now. skipTo('fight') ends the intermission (first cards
  // for anyone who has not picked). skipTo(n) puts the game in the intermission before round n.
  game.skipTo = function skipTo(what) {
    if (game.phase === 'over') return;
    if (what === 'intermission') { if (game.phase === 'fight') endRound(); return; }
    if (what === 'fight') {
      if (game.phase !== 'intermission') return;
      for (const p of game.players) if (p.alive && !p.picked) pickFor(p, 0);
      startRound();
      return;
    }
    if (Number.isInteger(what) && what >= 2 && what <= game.rounds) {
      if (game.phase === 'intermission') { for (const p of game.players) if (p.alive && !p.picked) pickFor(p, 0); startRound(); }
      game.round = what - 1;
      endRound();
    }
  };

  rebuildBuildingGrid(game.bgrid, game.buildings, 60);
  game.buildingsDirty = false;
  rebuildUnitGrid(game.grid, game.units);
  emit(game, 'round_start', { round: 1 });
  return game;
}
