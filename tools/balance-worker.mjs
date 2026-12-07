// One worker in the balance tool's pool (tools/balance.mjs). It is handed a job, plays it with no
// screen, and sends back a small account of how it went. It can also be imported and run in-line:
// the same job gives the same account either way.
//
//   import { runJob } from './balance-worker.mjs';
//   runJob({ type: 'match', map: 'desert', factions: ['men', 'orcs'], levels: ['normal'], drivers: ['kid', null], seed: 3 });
//   runJob({ type: 'duel', a: { faction: 'men', key: 'knight' }, b: { faction: 'orcs', key: 'ogre' }, seed: 1, side: 0 });
//   runJob({ type: 'siege', unit: { faction: 'dwarves', key: 'ram' }, target: 'tower', seed: 1 });
//
// Jobs:
//   match   One whole game. It plays exactly as tools/match.mjs's playMatch does (a test holds it to
//           that), and also watches a few things playMatch does not report: when a keep is first
//           hit, when the first building falls, the money spent on each unit and building (a wall
//           too), the cards offered and picked, how long each player sat at the pop cap, how much
//           gold it sat on, when an enemy first walked into its home zone, when its keep fell, the
//           walls it put up, finished, lost, and broke, which supers it set off, and the world:
//           its trips into dungeons, won and lost, the loot by kind, and what the land (the map's
//           terrain effect) sent home and knocked down (match.mjs's worldWatch counts it, the same
//           way for both). A wall counts once in `built`, when its last gate is up. drivers holds
//           strategy names from tools/strategies.mjs, or null for a bot.
//           seatTunes (optional) lays numbers over one bot seat's behaviour, as createBots' tune.
//   duel    A staged fight on the practice field: about `budget` money's worth of unit a against
//           the same of unit b, set down on a flat road facing each other, strung out the way a
//           party leaves its gate. No bots, no buildings in reach, no actions. side 0 puts a in
//           the west. screen and part put a front line of conscripts in front (see runDuel).
//   siege   How much of one unit it takes to knock down a Watch Tower or a keep (both the Men's),
//           trying bigger and bigger groups until one does it.
//   raid    A mixed group (say 4 siege units and an escort of 8) set down together and sent at an
//           undefended Watch Tower or keep. How long it takes, and who is left.
//
// Any job may carry `patch`: the file URL of a module that changes the rules' numbers in memory
// before the job is played (see loadPatch below). It is how experiments try a number without
// touching src/sim/config.js. A thread can only take one patch: numbers cannot be put back.
//
// No Math.random and no clock in here, so the same job always comes back the same.
import { parentPort, isMainThread } from 'node:worker_threads';
import { createGame, spawnUnit } from '../src/sim/game.js';
import { createBots } from '../src/sim/bots.js';
import { MAPS } from '../src/sim/maps.js';
import * as config from '../src/sim/config.js';
import { strategy } from './strategies.mjs';
import { wallDone, worldWatch } from './match.mjs';

const { FACTIONS, RULES } = config;

// A patch is a module that changes numbers in src/sim/config.js's objects when it is imported, or
// whose default export is a function that does, given the config module ({ RULES, FACTIONS,
// UPGRADES, DIFFICULTY, LEANINGS, ... }). FACTIONS holds final numbers, so a patch to RULES.keep or
// to a common unit must change each faction's copy too.
// A patch that fails to load fails every job on its thread, not only the first: the others would
// play unpatched numbers under a report that says they were patched.
let patched = null, loading = null;
export async function loadPatch(url) {
  if (!url) return;
  if (patched && patched !== url) throw new Error(`This thread already has the patch ${patched}, and numbers cannot be put back.`);
  if (!loading) {
    patched = url;
    loading = (async () => {
      const mod = await import(url);
      if (typeof mod.default === 'function') await mod.default(config);
    })();
  }
  return loading;
}

const list = (v, n, fallback) => {
  const a = Array.isArray(v) ? v : v === undefined || v === null ? [] : [v];
  if (!a.length) return Array.from({ length: n }, () => fallback);
  return Array.from({ length: n }, (_, i) => a[i % a.length]);
};
const bump = (bag, key, n = 1) => { bag[key] = (bag[key] || 0) + n; };
const cents = (bag) => Object.fromEntries(Object.entries(bag).map(([k, v]) => [k, Math.round(v * 100) / 100]));

export function runJob(job) {
  if (!job || typeof job !== 'object') throw new Error('A job needs to be an object.');
  if (job.type === 'match') return runMatch(job);
  if (job.type === 'duel') return runDuel(job);
  if (job.type === 'siege') return runSiege(job);
  if (job.type === 'raid') return runRaid(job);
  throw new Error(`There is no job called ${job.type}.`);
}

// ------------------------------------------------------------------------------------------------
// A whole game
// ------------------------------------------------------------------------------------------------

export function runMatch({
  map = 'desert', factions = ['men'], levels = 'normal', drivers = null, seed = 1, dt = 1 / 30,
  maxMinutes = 40, options = {}, tune = null, seatTunes = null,
} = {}) {
  const m = typeof map === 'string' ? MAPS[map] : map;
  if (!m) throw new Error(`There is no map called ${map}.`);
  const n = m.slots.length;
  const seatFactions = list(factions, n, 'men');
  const seatLevels = list(levels, n, 'normal');
  const seatNames = list(drivers, n, null);
  const seatDrivers = seatNames.map((name) => (name ? strategy(name) : null));
  const errors = [];

  const game = createGame({
    map: m, seed, difficulty: seatLevels[0], options,
    players: m.slots.map((slot, i) => ({
      slot: i, faction: seatFactions[i], kind: seatDrivers[i] ? 'human' : 'bot', difficulty: seatLevels[i],
    })),
  });

  // Count every command and refusal, as playMatch does, and the money each purchase took.
  const per = game.players.map(() => ({
    refused: {}, commands: {}, trained: {}, built: {},
    bought: {}, free: {}, spentUnits: {}, spentBuildings: {}, offers: [], picks: [], actionIds: {}, superIds: {},
    walls: { up: 0, lost: 0, broke: 0 },   // put up, knocked down (theirs), knocked down (others')
    capT: 0, goldT: 0, fightT: 0, popMax: 0, unitsMax: 0, troopsMax: 0,
  }));
  const wallsDone = new Set();   // walls counted in `built` once their last gate was up
  const onMap = game.players.map(() => 0), troops = game.players.map(() => 0);
  const command = game.command;
  game.command = (id, cmd) => {
    const pl = game.players[id];
    const before = pl ? pl.gold : 0;
    const res = command(id, cmd);
    const rec = per[id];
    if (rec && cmd && typeof cmd.type === 'string') {
      rec.commands[cmd.type] = (rec.commands[cmd.type] || 0) + 1;
      if (!res.ok) rec.refused[res.reason] = (rec.refused[res.reason] || 0) + 1;
      else if (cmd.type === 'recruit') { bump(rec.spentUnits, cmd.unit, before - pl.gold); bump(rec.bought, cmd.unit); }
      else if (cmd.type === 'build') bump(rec.spentBuildings, cmd.kind, before - pl.gold);
      else if (cmd.type === 'wall') { bump(rec.spentBuildings, 'wall', before - pl.gold); rec.walls.up++; }
    }
    return res;
  };

  const bots = createBots(game, tune ? { tune } : {});
  game.players.forEach((p, i) => { if (seatDrivers[i]) bots.release(i); });
  // seatTunes: numbers laid over one seat's bot only, for experiments such as the cards probe.
  if (Array.isArray(seatTunes)) seatTunes.forEach((t, i) => { if (t && !seatDrivers[i] && bots.brains.has(i)) bots.adopt(i, { tune: t }); });
  const driven = seatDrivers.map((make, i) => {
    if (!make) return null;
    try { return make(game, i); } catch (err) { errors.push(`driver ${i}: ${err && err.stack ? err.stack : err}`); return null; }
  });

  const world = worldWatch(game);
  const keeps = new Set(game.slotKeeps.map((k) => k.id));
  let firstKeepHit = null, firstRazed = null, firstKeepFell = null, offersRound = -1;
  // When an enemy unit first stood in each player's home zone, and when each player's keep fell.
  // Looked at four times a second, until every player has had a visitor.
  const homeZone = game.players.map((p) => game.zones.find((z) => z.home === p.id) || null);
  const intrudedAt = game.players.map(() => null), keepFellAt = game.players.map(() => null);
  let lookAt = 0, looking = true;
  const limit = maxMinutes * 60;
  let elapsed = 0, steps = 0, lastError = null;
  while (game.phase !== 'over' && elapsed < limit && errors.length < 20) {
    try { game.step(dt); } catch (err) { errors.push(`step: ${err && err.stack ? err.stack : err}`); }
    try { bots.step(dt); } catch (err) { errors.push(`bots: ${err && err.stack ? err.stack : err}`); }
    driven.forEach((d, i) => {
      if (!d || typeof d.step !== 'function') return;
      try { d.step(dt); } catch (err) { errors.push(`driver ${i}: ${err && err.stack ? err.stack : err}`); }
    });
    // A driven seat that has not picked a card a second in gets the first one, as in playMatch.
    if (game.phase === 'intermission' && game.pickAge >= 1) {
      game.players.forEach((p, i) => {
        if (seatDrivers[i] && p.alive && !p.picked && p.offers && p.offers.length) game.command(i, { type: 'pick', index: 0 });
      });
    }
    if (game.lastError && game.lastError !== lastError) {
      lastError = game.lastError;
      errors.push(`command: ${lastError && lastError.stack ? lastError.stack : lastError}`);
    }
    world.batch();
    for (const e of game.takeEvents()) {
      world.see(e);
      switch (e.type) {
        case 'recruit': {
          const r = per[e.player];
          if (r) { bump(r.trained, e.unit); if (e.building !== undefined) bump(r.free, e.unit); }
          break;
        }
        case 'spawn': {
          const u = game.unitById(e.unit);
          if (u && u.source !== null && u.party === null) { bump(per[u.owner].trained, u.type); bump(per[u.owner].free, u.type); }
          break;
        }
        case 'built': {
          const r = per[e.owner];
          if (r && (e.kind !== 'wall' || wallDone(game, e, wallsDone))) bump(r.built, e.kind);
          break;
        }
        case 'breach':
          if (per[e.owner]) per[e.owner].walls.lost++;
          if (e.by !== null && per[e.by]) per[e.by].walls.broke++;
          break;
        case 'super': { const r = per[e.player]; if (r) bump(r.superIds, e.id); break; }
        case 'hit': if (firstKeepHit === null && e.building && keeps.has(e.target)) firstKeepHit = game.time; break;
        case 'razed':
          if (e.kind === 'keep') {
            if (firstKeepFell === null) firstKeepFell = game.time;
            if (per[e.owner] && keepFellAt[e.owner] === null) keepFellAt[e.owner] = game.time;
          }
          else if (firstRazed === null && e.by !== null) firstRazed = game.time;
          break;
        case 'action': { const r = per[e.player]; if (r) bump(r.actionIds, e.id); break; }
        case 'pick': { const r = per[e.player]; if (r) r.picks.push(e.upgrade); break; }
        default: break;
      }
    }
    // The cards on offer, once per intermission. They stay on show until the next round starts.
    if (game.phase === 'intermission' && offersRound !== game.round) {
      offersRound = game.round;
      game.players.forEach((p, i) => { if (p.offers && p.offers.length) per[i].offers.push([...p.offers]); });
    }
    if (looking && game.phase === 'fight' && game.time >= lookAt) {
      lookAt = game.time + 0.25;
      looking = false;
      game.players.forEach((p, i) => {
        const z = homeZone[i];
        if (!z || intrudedAt[i] !== null) return;
        for (const u of game.units) {
          if (u.dead || u.team === p.team) continue;
          if (Math.hypot(u.x - z.x, u.y - z.y) < z.r) { intrudedAt[i] = game.time; return; }
        }
        looking = true;
      });
    }
    if (game.phase === 'fight') {
      onMap.fill(0); troops.fill(0);
      for (const u of game.units) {
        if (u.dead) continue;
        onMap[u.owner]++;
        if (u.source !== null && u.party === null) troops[u.owner]++;
      }
      for (const p of game.players) {
        if (!p.alive) continue;
        const r = per[p.id];
        r.fightT += dt;
        r.goldT += p.gold * dt;
        if (p.popCap - p.pop < 1) r.capT += dt;
        if (p.pop > r.popMax) r.popMax = p.pop;
        if (onMap[p.id] > r.unitsMax) r.unitsMax = onMap[p.id];
        if (troops[p.id] > r.troopsMax) r.troopsMax = troops[p.id];
      }
    }
    elapsed += dt;
    steps++;
  }

  const kind = game.outcome ? game.outcome.kind : 'unfinished';
  const winner = game.outcome ? game.outcome.team : null;
  return {
    type: 'match', map: m.id, seed, factions: seatFactions, levels: seatLevels, drivers: seatNames,
    winner, kind, seconds: game.time, round: game.round, steps,
    errors: errors.length, error: errors.length ? String(errors[0]).slice(0, 600) : null,
    firstKeepHit, firstRazed, firstKeepFell,
    players: game.players.map((p, i) => {
      const keep = game.slotKeeps[p.slot];
      const r = per[i];
      return {
        id: p.id, team: p.team, faction: p.faction, kind: p.kind, level: p.difficulty, driver: seatNames[i],
        alive: p.alive, exiled: p.exiled, keepHp: keep && !keep.dead ? keep.hp / keep.maxHp : 0,
        won: winner === null ? null : p.team === winner,
        stats: { ...p.stats }, upgrades: { ...p.upgrades },
        trained: r.trained, bought: r.bought, free: r.free, built: r.built,
        spentUnits: cents(r.spentUnits), spentBuildings: cents(r.spentBuildings),
        offers: r.offers, picks: r.picks, actionIds: r.actionIds, superIds: r.superIds, walls: { ...r.walls },
        refused: r.refused, commands: r.commands, goldAtEnd: p.gold,
        goldMean: r.fightT > 0 ? r.goldT / r.fightT : 0,
        capShare: r.fightT > 0 ? r.capT / r.fightT : 0,
        fightT: r.fightT,
        popMax: r.popMax, unitsMax: r.unitsMax, troopsMax: r.troopsMax,
        intrudedAt: intrudedAt[i], keepFellAt: keepFellAt[i],
        world: world.per[i],
      };
    }),
  };
}

// ------------------------------------------------------------------------------------------------
// The practice field, for staged fights. A long flat road between two keeps that are far away
// from everything, and a yard in the middle with two spots, held by the east.
// ------------------------------------------------------------------------------------------------

export const ARENA = {
  id: 'arena', name: 'The Practice Field', mode: '1v1', theme: 'meadow',
  blurb: 'A long flat road, for settling arguments.',
  width: 6400, height: 1200,
  slots: [
    { team: 0, kind: 'human', node: 'k0', keep: { x: 200, y: 600 } },
    { team: 1, kind: 'human', node: 'k1', keep: { x: 6200, y: 600 } },
  ],
  nodes: { k0: { x: 360, y: 600 }, mid: { x: 3200, y: 600, name: 'the Practice Yard' }, k1: { x: 6040, y: 600 } },
  edges: [{ a: 'k0', b: 'mid', name: 'the Long Flat Road' }, { a: 'mid', b: 'k1', name: 'the Other Half' }],
  zones: [
    { id: 'west', name: 'West Yard', x: 300, y: 600, r: 320, home: 0, spots: [{ x: 440, y: 420 }, { x: 440, y: 780 }] },
    { id: 'east', name: 'East Yard', x: 6100, y: 600, r: 320, home: 1, spots: [{ x: 5960, y: 420 }, { x: 5960, y: 780 }] },
    { id: 'yard', name: 'the Practice Yard', x: 3200, y: 600, r: 260, owner: 1, spots: [{ x: 3200, y: 470 }, { x: 3200, y: 730 }] },
  ],
  features: [],
};
const MID_X = 3200, ROAD_Y = 600;
const LANES = [-27, -9, 9, 27];

function arenaGame(west, east, seed) {
  return createGame({
    map: ARENA, seed,
    players: [{ faction: west, kind: 'human', name: 'West' }, { faction: east, kind: 'human', name: 'East' }],
    options: { rounds: 1, roundTime: 1e6 },
  });
}

// Sets n units down on the road, front at frontX, marching on. 'march' strings them out the way
// a party leaves its gate: one every RULES.musterGap seconds, each in its own lane. 'block' packs
// them four abreast, as a group that arrives all together. Gives back the x just behind the last
// of them, where a column that follows on would start.
function column(game, owner, key, n, frontX, formation = 'march') {
  const route = game.nav.routes[owner][0];
  const start = owner === 0 ? ARENA.nodes.k0.x : ARENA.nodes.k1.x;
  const sign = owner === 0 ? 1 : -1;
  const def = FACTIONS[game.players[owner].faction].units[key];
  const goal = game.slotKeeps[1 - owner];
  const front = Math.abs(frontX - start);
  const step = formation === 'block' ? def.radius * 2 + 6 : Math.max(def.radius * 2 + 4, def.speed * RULES.musterGap);
  const block = formation === 'block';
  for (let i = 0; i < n; i++) {
    const lane = block ? LANES[i % LANES.length] : (game.rng() * 2 - 1) * RULES.laneWidth;
    const d = front - (block ? Math.floor(i / LANES.length) : i) * step;
    spawnUnit(game, owner, key, start + sign * d, ROAD_Y + lane, { points: route.points, cum: route.cum, goal, job: 'march', from: Math.max(0, d), lane });
  }
  const rows = block ? Math.ceil(n / LANES.length) : n;
  return start + sign * (front - rows * step);
}

const sideOf = (game, owner) => game.units.filter((u) => !u.dead && u.owner === owner);
const worthOf = (game, owner) => sideOf(game, owner).reduce((s, u) => s + game.costOf(owner, u.type) * (u.hp / u.maxHp), 0);

// How many of each, so the two sides bring as near the same money as can be, within about 15%
// of the budget. A gap under 2% of the budget counts as even, and then nearer the budget wins.
export function evenCounts(ca, cb, budget) {
  const range = (c) => {
    const lo = Math.max(1, Math.floor((budget * 0.85) / c)), hi = Math.max(lo, Math.ceil((budget * 1.15) / c));
    return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  };
  const slack = budget * 0.02;
  let best = null;
  for (const na of range(ca)) {
    for (const nb of range(cb)) {
      const gap = Math.abs(na * ca - nb * cb), off = Math.abs(na * ca + nb * cb - 2 * budget);
      const tier = Math.ceil(gap / slack);
      if (!best || tier < best.tier || (tier === best.tier && off < best.off - 1e-9)) best = { na, nb, gap, off, tier };
    }
  }
  return best;
}

export const DUEL_BUDGET = 800;   // about one bot wave's worth

// screen: a front line for each side, as a share of the budget. With screen 0.5 and a budget of
// 800, each side brings 16 of its own conscripts (the same number on both sides, at the common
// price of 25) in front of its 800 of the unit being tried, the way a party leaves its gate:
// melee first, then the rest. Shooters are judged this way, since nobody sends archers alone.
// part: the share of the budget spent on the units being tried. Helpers are judged with screen 1
// and part 0.25: a few of them in a big party, the way they are used. The worth kept counts the
// whole side, front line too.
export function runDuel({ a, b, budget = DUEL_BUDGET, seed = 1, dt = 1 / 30, side = 0, limit = 90, quiet = 10, formation = 'march', screen = 0, part = 1 } = {}) {
  const west = side === 0 ? a : b, east = side === 0 ? b : a;
  const game = arenaGame(west.faction, east.faction, seed);
  const cw = game.costOf(0, west.key), ce = game.costOf(1, east.key);
  if (!(cw > 0) || !(ce > 0)) throw new Error(`Cannot stage ${west.faction} ${west.key} against ${east.faction} ${east.key}.`);
  const { na: nw, nb: ne } = evenCounts(cw, ce, budget * part);
  const ns = screen > 0 ? Math.max(1, Math.round((budget * screen) / FACTIONS.men.units.conscript.cost)) : 0;
  let fw = MID_X - 160, fe = MID_X + 160;
  if (ns) { fw = column(game, 0, 'conscript', ns, fw, formation); fe = column(game, 1, 'conscript', ns, fe, formation); }
  column(game, 0, west.key, nw, fw, formation);
  column(game, 1, east.key, ne, fe, formation);
  const start = [nw * cw + ns * game.costOf(0, 'conscript'), ne * ce + ns * game.costOf(1, 'conscript')];
  game.takeEvents();
  // Until one side is gone, or nobody has hurt anybody for a while (two sides that will not
  // fight each other, like rams, walk past and that is that), or time is up.
  // Anyone who gets this near the far end has walked off the practice field: the keeps would
  // start shooting, and that is not what is being measured.
  const edgeW = ARENA.slots[0].keep.x + 1000, edgeE = ARENA.slots[1].keep.x - 1000;
  let t = 0, lastHit = 0, contact = false, walkedOff = false;
  while (t < limit) {
    game.step(dt);
    t += dt;
    for (const e of game.takeEvents()) if (e.type === 'hit' && !e.building) { lastHit = t; contact = true; }
    const w = sideOf(game, 0), e = sideOf(game, 1);
    if (!w.length || !e.length) break;
    if (t - lastHit > quiet && (contact || t > 2 * quiet)) break;
    if (w.some((u) => u.x > edgeE) || e.some((u) => u.x < edgeW)) { walkedOff = true; break; }
  }
  const left = [worthOf(game, 0), worthOf(game, 1)];
  const res = {
    type: 'duel', seed, side, budget, screen: ns, part, seconds: t, timedOut: t >= limit, walkedOff,
    west: { ...west, n: nw, cost: cw, worth: start[0], left: left[0], alive: sideOf(game, 0).length },
    east: { ...east, n: ne, cost: ce, worth: start[1], left: left[1], alive: sideOf(game, 1).length },
  };
  // From a's point of view, for the tables.
  res.a = side === 0 ? res.west : res.east;
  res.b = side === 0 ? res.east : res.west;
  return res;
}

// ------------------------------------------------------------------------------------------------
// Knocking things down
// ------------------------------------------------------------------------------------------------

export const SIEGE_LADDER = [60, 120, 180, 240, 360, 480, 720, 960, 1440, 1920, 2880];
export const SIEGE_FIXED = 960;   // about one full war party's worth

function siegeOnce(unit, target, n, seed, dt, limit) {
  const game = arenaGame(unit.faction, 'men', seed);
  let goal;
  if (target === 'tower') {
    game.grant(1, 1000);
    const spot = game.spots.find((s) => game.zones[s.zone].id === 'yard');
    const res = game.command(1, { type: 'build', kind: 'tower', spot: spot.index });
    if (!res.ok) throw new Error(`The practice tower would not go up: ${res.reason}.`);
    for (let i = 0; i < 200 && game.buildings.some((b) => b.kind === 'tower' && b.built < 1); i++) game.step(dt);
    goal = game.buildings.find((b) => b.kind === 'tower' && !b.dead);
    column(game, 0, unit.key, n, MID_X - 340, 'block');
  } else {
    goal = game.slotKeeps[1];
    column(game, 0, unit.key, n, ARENA.slots[1].keep.x - 400, 'block');
  }
  game.takeEvents();
  let t = 0;
  while (t < limit && !goal.dead) {
    game.step(dt);
    t += dt;
    game.takeEvents();
    const mine = sideOf(game, 0);
    if (!mine.length) break;
    // Everyone has walked on past the tower without stopping: it is not coming down.
    if (target === 'tower' && mine.every((u) => u.x > goal.x + 600)) break;
  }
  return { n, worth: n * game.costOf(0, unit.key), fell: !!goal.dead, seconds: t, hpLeft: goal.dead ? 0 : goal.hp / goal.maxHp };
}

export function runSiege({ unit, target = 'tower', seed = 1, dt = 1 / 30, limit = 150, ladder = SIEGE_LADDER, fixed = SIEGE_FIXED } = {}) {
  const probe = arenaGame(unit.faction, 'men', seed);
  const cost = probe.costOf(0, unit.key);
  if (!(cost > 0)) throw new Error(`Cannot stage a siege with ${unit.faction} ${unit.key}.`);
  const tries = [];
  let least = null, lastN = 0;
  for (const budget of ladder) {
    const n = Math.max(1, Math.round(budget / cost));
    if (n === lastN) continue;
    lastN = n;
    const r = siegeOnce(unit, target, n, seed, dt, limit);
    tries.push(r);
    if (r.fell) { least = r; break; }
  }
  const nFixed = Math.max(1, Math.round(fixed / cost));
  const atFixed = tries.find((r) => r.n === nFixed) || siegeOnce(unit, target, nFixed, seed, dt, limit);
  return { type: 'siege', unit, target, cost, seed, least, atFixed, tries };
}

// A raid: a mixed group of one faction, set down together and walking at the Men's Watch Tower or
// keep, with nobody to stop it but the building's own shooting. group is { unitKey: count }, set
// down front line first, shooters behind, siege last. upgrades are upgrade ids the raiders have
// (say the Sharper and Thicker Stuff of round 4 or so); everything is unlocked. Gives the seconds
// from the start until it fell (null if it stood), and who was left.
export function runRaid({ faction = 'men', group = { ram: 1 }, target = 'keep', upgrades = [], seed = 1, dt = 1 / 30, limit = 600 } = {}) {
  const game = arenaGame(faction, 'men', seed);
  game.unlock(0, 'all');
  for (const id of upgrades) game.applyUpgrade(0, id);
  let goal, front;
  if (target === 'tower') {
    game.grant(1, 1000);
    const spot = game.spots.find((s) => game.zones[s.zone].id === 'yard');
    const res = game.command(1, { type: 'build', kind: 'tower', spot: spot.index });
    if (!res.ok) throw new Error(`The practice tower would not go up: ${res.reason}.`);
    for (let i = 0; i < 200 && game.buildings.some((b) => b.kind === 'tower' && b.built < 1); i++) game.step(dt);
    goal = game.buildings.find((b) => b.kind === 'tower' && !b.dead);
    front = MID_X - 340;
  } else {
    goal = game.slotKeeps[1];
    front = ARENA.slots[1].keep.x - 400;
  }
  const units = FACTIONS[faction].units;
  const rank = (key) => (units[key].tags.includes('siege') ? 2 : units[key].range > 0 || units[key].tags.includes('support') ? 1 : 0);
  const keys = Object.keys(group).filter((key) => group[key] > 0).sort((a, b) => rank(a) - rank(b));
  let at = front, worth = 0, count = 0;
  for (const key of keys) {
    if (!units[key]) throw new Error(`${faction} have no unit called ${key}.`);
    const n = group[key];
    column(game, 0, key, n, at, 'block');
    at -= Math.ceil(n / LANES.length) * (units[key].radius * 2 + 6) + 10;
    worth += n * game.costOf(0, key);
    count += n;
  }
  game.takeEvents();
  let t = 0;
  while (t < limit && !goal.dead) {
    game.step(dt);
    t += dt;
    game.takeEvents();
    if (!sideOf(game, 0).length) break;
  }
  const left = sideOf(game, 0);
  return {
    type: 'raid', faction, group, target, upgrades, seed, worth, count,
    fell: !!goal.dead, seconds: goal.dead ? t : null, hpLeft: goal.dead ? 0 : goal.hp / goal.maxHp,
    left: left.length, leftWorth: worthOf(game, 0),
  };
}

// ------------------------------------------------------------------------------------------------
// As a worker: take jobs, send back accounts.
// ------------------------------------------------------------------------------------------------

if (!isMainThread && parentPort) {
  parentPort.on('message', async (msg) => {
    if (!msg || msg.type !== 'job') return;
    let out;
    try {
      if (msg.job && msg.job.patch) await loadPatch(msg.job.patch);
      out = { i: msg.i, result: runJob(msg.job) };
    } catch (err) { out = { i: msg.i, error: String(err && err.stack ? err.stack : err) }; }
    parentPort.postMessage(out);
  });
}
