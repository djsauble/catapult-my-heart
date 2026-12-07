// Tests for the rules: money, building, war parties, fighting, zones, walls, rounds, keeps, the end,
// and a long soak of random play. Run with: node --test test/sim.test.mjs
//
// The special rules (static abilities, actions, special traits) are tested elsewhere. These tests
// pick factions whose statics do not touch what is being measured, so they keep passing once the
// special rules are filled in: elves and woodland for money, elves for costs and barracks, and men
// against men for fights.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, spawnUnit, damage, raze, kill, heal, holdAt, addArea, unitsNear, enemiesNear, buildingsNear, addStatus, refreshUnit,
  wallInWay,
} from '../src/sim/game.js';
import {
  RULES, FACTIONS, FACTION_ORDER, UNIT_KEYS, UPGRADES, UPGRADE_ORDER, DIFFICULTY, PLAYER_COLORS, PARTIES, PROJECTILES, BUILD_KINDS,
  BUILDING_KINDS, WALL_MATERIALS,
} from '../src/sim/config.js';
import { validateMap } from '../src/sim/nav.js';
import { createBots } from '../src/sim/bots.js';
import { makeRng } from '../src/sim/rng.js';
import { TINY } from './helpers/tinymap.mjs';

// ------------------------------------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------------------------------------

const near = (a, b, slack = 1e-6) => Math.abs(a - b) <= slack;

function make({ factions = ['men', 'men'], kinds = ['human', 'bot'], map = TINY, seed = 7, difficulty = 'normal', options = {} } = {}) {
  return createGame({
    map, seed, difficulty, options,
    players: map.slots.map((s, i) => ({ faction: factions[i % factions.length], kind: kinds[i % kinds.length] })),
  });
}

// Steps the game for some seconds. Gives back every event on the way.
function run(g, seconds, dt = 1 / 60, each = null) {
  const out = [];
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    g.step(dt);
    for (const e of g.takeEvents()) out.push(e);
    if (each) each(i);
  }
  return out;
}

// Steps until a test is true, or the time runs out. Gives back the seconds it took, or Infinity.
// Events go into `sink`, if there is one.
function until(g, cond, max = 60, dt = 1 / 60, sink = null) {
  for (let i = 0, n = Math.round(max / dt); i < n; i++) {
    if (cond()) return i * dt;
    g.step(dt);
    const events = g.takeEvents();
    if (sink) for (const e of events) sink.push(e);
  }
  return cond() ? max : Infinity;
}

const ofType = (events, type) => events.filter((e) => e.type === type);
const unitsOf = (g, owner) => g.units.filter((u) => u.owner === owner);
const keepOf = (g, id) => g.buildingById(g.players[id].keep);
const spotAt = (g, x, y) => g.spotNear(x, y, 5);
const tanky = (u) => { u.maxHp = u.hp = 1e7; return u; };

// A 2 against 2 variant of TINY: four corners, a cross of roads, and a zone in the middle.
// Team 0 (slots 0 and 2) is at the bottom, and team 1 (slots 1 and 3) is at the top.
const FOUR = {
  id: 'four', name: 'Four Corners', mode: '2v2', theme: 'meadow', blurb: 'For tests.',
  width: 1400, height: 1800,
  slots: [
    { team: 0, kind: 'human', node: 'a0', keep: { x: 350, y: 1650 } },
    { team: 1, kind: 'bot', node: 'b1', keep: { x: 350, y: 150 } },
    { team: 0, kind: 'human', node: 'a2', keep: { x: 1050, y: 1650 } },
    { team: 1, kind: 'bot', node: 'b3', keep: { x: 1050, y: 150 } },
  ],
  nodes: {
    a0: { x: 350, y: 1500 }, b1: { x: 350, y: 300 }, a2: { x: 1050, y: 1500 }, b3: { x: 1050, y: 300 },
    mid: { x: 700, y: 900, name: 'the Crossing' },
  },
  edges: [{ a: 'a0', b: 'mid' }, { a: 'a2', b: 'mid' }, { a: 'mid', b: 'b1' }, { a: 'mid', b: 'b3' }],
  zones: [
    { id: 'h0', name: 'Southwest', x: 350, y: 1550, r: 260, home: 0, spots: [{ x: 150, y: 1560 }, { x: 560, y: 1600 }] },
    { id: 'h1', name: 'Northwest', x: 350, y: 250, r: 260, home: 1, spots: [{ x: 150, y: 240 }, { x: 560, y: 200 }] },
    { id: 'h2', name: 'Southeast', x: 1050, y: 1550, r: 260, home: 2, spots: [{ x: 1250, y: 1560 }, { x: 840, y: 1600 }] },
    { id: 'h3', name: 'Northeast', x: 1050, y: 250, r: 260, home: 3, spots: [{ x: 1250, y: 240 }, { x: 840, y: 200 }] },
    { id: 'mid', name: 'The Crossing', x: 700, y: 900, r: 220, spots: [{ x: 540, y: 900 }, { x: 860, y: 900 }] },
  ],
  features: [],
};

// A plain record of the state, for comparing two games.
function snapshot(g) {
  return JSON.stringify({
    t: g.time, phase: g.phase, round: g.round, winner: g.winner,
    players: g.players.map((p) => [p.gold, p.pop, p.alive, p.exiled, p.upgrades, p.parties.map((q) => [q.reserve, q.count, q.state])]),
    units: g.units.map((u) => [u.id, u.type, u.owner, u.x, u.y, u.hp, u.target, u.anim]),
    buildings: g.buildings.map((b) => [b.id, b.kind, b.owner, b.hp, b.built]),
    zones: g.zones.map((z) => [z.owner, z.capture.by, z.capture.progress]),
    projectiles: g.projectiles.map((p) => [p.x, p.y, p.z]),
  });
}

// One random command a player could legally try. Some will be refused (no money, no room), but
// none should be nonsense.
function randomCommand(g, p, r) {
  const f = FACTIONS[p.faction];
  if (g.phase === 'intermission') return p.picked || !p.offers ? null : { type: 'pick', index: r.int(p.offers.length) };
  const roll = r();
  if (roll < 0.35) return { type: 'recruit', unit: r.pick(f.unitOrder.filter((k) => p.unlocked[k])), party: r.int(3) };
  if (roll < 0.5) {
    const spots = g.spots.filter((s) => g.canBuild(p.id, s.index));
    if (!spots.length) return null;
    return { type: 'build', kind: r.pick(BUILD_KINDS.filter((k) => p.unlocked[k])), spot: r.pick(spots).index };
  }
  if (roll < 0.7) {
    const routes = g.routesFor(p.id);
    return routes.length ? { type: 'march', party: r.int(3), route: r.pick(routes).id } : null;
  }
  if (roll < 0.82) return { type: 'order', party: r.chance(0.3) ? null : r.int(3), x: r() * g.map.width, y: r() * g.map.height };
  if (roll < 0.9) {
    const mine = g.buildings.filter((b) => b.owner === p.id && b.kind === 'barracks');
    if (!mine.length) return null;
    const targets = g.targetsFor(p.id);
    if (targets.length && r.chance(0.5)) return { type: 'assign', building: r.pick(mine).id, mode: 'route', target: r.pick(targets) };
    return { type: 'assign', building: r.pick(mine).id, mode: 'party', party: r.int(3) };
  }
  if (roll < 0.93) return { type: 'action', x: r() * g.map.width, y: r() * g.map.height };
  if (roll < 0.95) return p.super.unlocked ? { type: 'super', x: r() * g.map.width, y: r() * g.map.height } : null;
  // A wall, round a zone of its own mostly, or round any zone at all.
  const own = g.zones.filter((z) => z.owner === p.id);
  return { type: 'wall', zone: own.length && r.chance(0.7) ? r.pick(own).index : r.int(g.zones.length) };
}

// Plays random legal commands for every player. Gives back how many came back 'bad'.
function playRandomly(g, r, seconds, dt, check, { rate = 1.2 } = {}) {
  let bad = 0;
  let aiming = new Set();
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n && g.phase !== 'over'; i++) {
    for (const p of g.players) {
      if (!p.alive || !r.chance(dt * rate)) continue;
      const cmd = randomCommand(g, p, r);
      if (!cmd) continue;
      const res = g.command(p.id, cmd);
      if (!res.ok && res.reason === 'bad') { bad++; assert.fail(`a legal ${cmd.type} came back bad: ${JSON.stringify(cmd)} ${g.lastError || ''}`); }
    }
    g.step(dt);
    g.takeEvents();
    // Nobody aims at a fallen thing for more than a step.
    const now = new Set();
    for (const u of g.units) {
      if (!u.tgt || !u.tgt.dead) continue;
      assert.ok(!aiming.has(u.id), `unit ${u.id} still aims at a fallen thing`);
      now.add(u.id);
    }
    aiming = now;
    if (check && i % 30 === 0) check(g);
  }
  return { bad, steps: n };
}

// Everything that must always be true.
function invariants(g) {
  const at = `at t=${g.time.toFixed(2)}`;
  const num = (v, what) => assert.ok(Number.isFinite(v), `${what} is ${v} ${at}`);
  for (const u of g.units) {
    for (const k of ['x', 'y', 'hp', 'maxHp', 'vx', 'vy', 'animT', 'facing', 'radius', 'attackDur']) num(u[k], `unit ${u.id} ${k}`);
    for (const [k, v] of Object.entries(u.status)) { num(v, `unit ${u.id} ${k}`); assert.ok(v >= 0, `status ${k} ${v}`); }
    assert.ok(!u.dead, `a fallen unit is still listed ${at}`);
    assert.ok(u.hp > 0 && u.hp <= u.maxHp + 1e-6, `unit ${u.id} hp ${u.hp}/${u.maxHp} ${at}`);
    assert.ok(u.x >= 0 && u.y >= 0 && u.x <= g.map.width && u.y <= g.map.height, `unit ${u.id} off the map ${at}`);
    assert.ok(['idle', 'walk', 'attack'].includes(u.anim));
  }
  for (const b of g.buildings) {
    num(b.hp, `building ${b.id} hp`);
    assert.ok(b.hp > 0 && b.hp <= b.maxHp + 1e-6, `building ${b.id} hp ${b.hp}/${b.maxHp} ${at}`);
    assert.ok(b.built >= 0 && b.built <= 1);
  }
  for (const p of g.projectiles) for (const k of ['x', 'y', 'z', 't', 'angle']) num(p[k], `projectile ${k}`);
  for (const p of g.players) {
    num(p.gold, 'gold');
    num(p.income, 'income');
    assert.ok(p.gold >= 0, `player ${p.id} gold ${p.gold} ${at}`);
    const units = FACTIONS[p.faction].units;
    let pop = 0;
    for (const party of p.parties) {
      assert.ok(party.reserve.length <= RULES.reserveMax);
      for (const key of party.reserve) pop += units[key].pop;
    }
    for (const u of g.units) if (u.owner === p.id && u.party !== null) pop += u.def.pop;
    assert.equal(p.pop, pop, `player ${p.id} pop ${p.pop}, but it counts ${pop} ${at}`);
    assert.ok(p.pop <= p.popCap, `player ${p.id} pop ${p.pop} over ${p.popCap} ${at}`);
  }
  for (const z of g.zones) assert.ok(z.capture.progress >= 0 && z.capture.progress <= 1);
  wallsHold(g, at);
}

// The walls are all in order, and nobody stepped into an enemy wall this step from outside.
function wallsHold(g, at = '') {
  const listed = new Set();
  for (const w of g.walls) {
    assert.ok(!w.dead, `a fallen wall is still listed ${at}`);
    const z = g.zones[w.zone];
    assert.equal(z.wall, w.id, `zone ${w.zone} knows its wall ${at}`);
    assert.equal(z.owner, w.owner, `a wall stands round a zone of its owner's ${at}`);
    assert.ok(w.gates.length > 0);
    let least = 1;
    for (const id of w.gates) {
      const b = g.buildingById(id);
      assert.ok(b && b.kind === 'wall' && b.wall === w.id && b.zone === w.zone && b.owner === w.owner && b.spot === null, `wall ${w.id} gate ${id} ${at}`);
      least = Math.min(least, b.built);
      listed.add(id);
    }
    assert.equal(w.built, least, `a wall is as built as its least-built gate ${at}`);
    if (w.built < 1) continue;
    for (const u of g.units) {
      if (u.team === w.team || u.flies) continue;
      const inside = Math.hypot(u.x - w.x, u.y - w.y) < w.r, was = Math.hypot(u.px - w.x, u.py - w.y) < w.r;
      assert.ok(!inside || was, `unit ${u.id} ${u.type} stepped into wall ${w.id} ${at}`);
    }
  }
  for (const z of g.zones) if (z.wall !== null) assert.ok(g.walls.some((w) => w.id === z.wall), `zone ${z.index} has a wall that is gone ${at}`);
  for (const b of g.buildings) if (b.kind === 'wall' && !b.dead) assert.ok(listed.has(b.id), `gate ${b.id} has no wall ${at}`);
}

// ------------------------------------------------------------------------------------------------
// The data
// ------------------------------------------------------------------------------------------------

test('config has nine complete factions', () => {
  assert.deepEqual(FACTION_ORDER, ['elves', 'dwarves', 'men', 'orcs', 'woodland', 'elementals', 'nutria', 'werewolves', 'mythical']);
  assert.deepEqual(UNIT_KEYS, ['conscript', 'archer', 'veteran', 'mage', 'cavalry', 'ram', 'catapult']);
  assert.deepEqual(BUILDING_KINDS, ['keep', 'barracks', 'tower', 'mine', 'wall', 'special', 'special2']);
  assert.deepEqual(BUILD_KINDS, ['barracks', 'tower', 'mine', 'special', 'special2']);
  assert.equal(PLAYER_COLORS.length, 6);
  assert.deepEqual(PARTIES.map((p) => p.id), ['B', 'Y', 'X']);
  const hex = /^#[0-9a-f]{6}$/i;
  for (const id of FACTION_ORDER) {
    const f = FACTIONS[id];
    assert.equal(f.id, id);
    for (const k of ['name', 'blurb']) assert.ok(f[k], `${id} ${k}`);
    assert.ok(f.currency.name && f.currency.one);
    for (const k of ['primary', 'secondary', 'accent']) assert.match(f.palette[k], hex, `${id} palette ${k}`);
    assert.ok(f.static.id && f.static.name && f.static.desc && f.static.upgrade.name);
    assert.ok(f.action.id && f.action.name && f.action.desc && f.action.cooldown > 0 && f.action.radius >= 0 && f.action.upgrade.name);
    // A super: words, a cooldown, and a circle (0 for none).
    assert.ok(f.super.id && f.super.name && f.super.desc && f.super.flavor, `${id} super has words`);
    assert.ok(f.super.cooldown > 0 && f.super.radius >= 0, `${id} super has numbers`);
    assert.equal(f.unitOrder.length, 10);
    assert.deepEqual(f.unitOrder.slice(0, 7), UNIT_KEYS);
    assert.deepEqual(f.buildingOrder, ['barracks', 'tower', 'mine', 'wall', 'special', 'special2']);
    const unlocks = f.unitOrder.map((k) => f.units[k].unlock);
    assert.deepEqual(unlocks, [null, null, 'u_veteran', 'u_mage', 'u_cavalry', 'u_ram', 'u_catapult', 'u_special1', 'u_special2', 'u_special3']);
    for (const key of UNIT_KEYS) assert.equal(f.units[key].base, key, `${id} ${key} skins the common one`);
    // The Mage throws hexes for everyone, and they are magic.
    assert.equal(f.units.mage.projectile, 'hex');
    assert.ok(f.units.mage.tags.includes('magic') && f.units.mage.tags.includes('ranged'));
    assert.deepEqual(f.units.mage.traits, { splash: 30, boom: 'hex', hex: { burn: 3, slow: 3, weak: 3, frogChance: 0.1, frog: 2 } });
    assert.deepEqual([f.units.veteran.cost, f.units.veteran.cd, f.units.veteran.range, f.units.veteran.radius, f.units.veteran.pop, f.units.veteran.tags], [70, 1, 0, 14, 1, ['melee']]);
    assert.deepEqual([f.units.mage.cost, f.units.mage.cd, f.units.mage.range, f.units.mage.radius, f.units.mage.pop, f.units.mage.vsBuildings], [75, 1.8, 190, 12, 1, 0.3]);
    for (const [key, u] of Object.entries(f.units)) {
      assert.equal(u.key, key);
      for (const k of ['cost', 'hp', 'dmg', 'cd', 'range', 'speed', 'radius', 'pop', 'vsBuildings']) assert.ok(Number.isFinite(u[k]), `${id} ${key} ${k}`);
      assert.ok(u.name && u.desc, `${id} ${key} has words`);
      assert.ok(!/!/.test(u.desc), `${id} ${key} does not shout`);
      assert.ok(Array.isArray(u.tags) && typeof u.traits === 'object');
      assert.ok(u.tags.includes('melee') || u.tags.includes('ranged') || u.tags.includes('support'));
      if (u.range > 0) assert.ok(PROJECTILES[u.projectile], `${id} ${key} throws a known thing`);
      if (u.unlock && u.unlock !== null) assert.ok(u.flavor, `${id} ${key} has flavor for its card`);
    }
    for (const kind of ['keep', 'barracks', 'tower', 'mine', 'wall', 'special', 'special2']) {
      const b = f.buildings[kind];
      assert.equal(b.kind, kind);
      assert.ok(b.name && b.desc && b.hp > 0 && b.radius > 0);
      assert.ok(BUILDING_KINDS.includes(kind));
    }
    assert.equal(f.buildings.keep.hp, 2600);
    assert.equal(f.buildings.keep.radius, 80);
    assert.equal(f.buildings.special.unlock, 'u_building');
    assert.equal(f.buildings.special2.unlock, 'u_building2');
    assert.ok(f.buildings.special2.flavor && f.buildings.special2.cost > 0, `${id} second special building`);
    // A wall is there from the first second. Its cost is for the ring, its health for each gate.
    const wall = f.buildings.wall;
    assert.deepEqual([wall.cost, wall.hp, wall.radius, wall.unlock, wall.shoots, wall.income, wall.train], [140, 1100, RULES.wall.gateRadius, null, null, 0, null]);
    assert.deepEqual(wall.traits, {});
    assert.ok(wall.flavor && WALL_MATERIALS.includes(wall.material), `${id} wall is made of something`);
  }
  // Leanings are applied to the common units, and only to them.
  assert.equal(FACTIONS.elves.units.conscript.hp, 95);
  assert.equal(FACTIONS.elves.units.conscript.speed, 67);
  assert.equal(FACTIONS.dwarves.units.ram.hp, 475);
  assert.equal(FACTIONS.orcs.units.conscript.dmg, 10.5);
  assert.equal(FACTIONS.orcs.units.archer.dmg, 12);
  assert.equal(FACTIONS.orcs.units.catapult.dmg, 17.8);
  assert.equal(FACTIONS.elves.units.conscript.dmg, 10.5);
  assert.equal(FACTIONS.woodland.units.conscript.dmg, 10.5);
  assert.equal(FACTIONS.men.units.catapult.dmg, 20);
  assert.equal(FACTIONS.elves.units.bladedancer.hp, 120);
  assert.equal(FACTIONS.orcs.units.goblin.buyable, false);
  assert.deepEqual(FACTION_ORDER.map((id) => FACTIONS[id].buildings.wall.name), [
    'Thorn Hedge', 'Stone Wall', 'Castle Wall', 'Spiky Fence', 'Bramble Ring', 'Ring of Rocks', 'Reed Fence', 'Picket Fence', 'Storybook Wall',
  ]);
  assert.deepEqual(FACTION_ORDER.map((id) => FACTIONS[id].buildings.wall.material), ['hedge', 'stone', 'stone', 'wood', 'hedge', 'rock', 'reed', 'picket', 'storybook']);
  assert.ok(!BUILD_KINDS.includes('wall'), 'a wall goes round a zone, not on a spot');
  assert.deepEqual(RULES.wall, { pad: 40, gateRadius: 34, mergeGap: 110 });
  assert.equal(RULES.costStep.wall, 80);
  assert.equal(RULES.costStep.special2, 50);
  assert.deepEqual(PROJECTILES.hex, { speed: 500, arc: 0.1 });
  // The second special buildings, and the supers, as the design has them.
  assert.deepEqual(FACTION_ORDER.map((id) => [FACTIONS[id].buildings.special2.name, FACTIONS[id].buildings.special2.cost, FACTIONS[id].buildings.special2.hp]), [
    ['Fletchery', 170, 850], ['Mason\'s Hut', 150, 900], ['Snack Bar', 160, 800], ['Rude Totem', 150, 850], ['Scarecrow', 130, 1500], ['Humming Crystal', 160, 800],
    ['Mud Wallow', 140, 800], ['Dog Groomer', 150, 800], ['Sphinx', 160, 900],
  ]);
  assert.deepEqual(FACTION_ORDER.map((id) => [FACTIONS[id].super.id, FACTIONS[id].super.name, FACTIONS[id].super.cooldown, FACTIONS[id].super.radius]), [
    ['moonrise', 'Moonrise', 150, 0], ['gerald', 'Gerald', 160, 0], ['lunch', 'Packed Lunch', 150, 0],
    ['family', 'The Whole Family', 160, 0], ['overgrowth', 'Overgrowth', 150, 240], ['shock', 'Static Shock', 170, 0],
    ['chew', 'The Big Chew', 150, 0], ['moon', 'Full Moon', 160, 0], ['mom', 'Call Mom', 170, 0],
  ]);
  assert.deepEqual(FACTION_ORDER.map((id) => [FACTIONS[id].units.veteran.name, FACTIONS[id].units.mage.name]), [
    ['Oakshield', 'Moonweaver'], ['Graybeard', 'Runebeard'], ['Veteran', 'Wizard'], ['Bruiser', 'Shaman'], ['Badger', 'Wise Toad'], ['Crag', 'Wisp'],
    ['Head Tamer', 'Bog Witch'], ['Graymuzzle', 'Moon Gazer'], ['Bigfoot', 'Fairy Godmother'],
  ]);
  // The three newest factions, with the names the art and the menus use.
  const names = (id) => FACTIONS[id].unitOrder.map((k) => FACTIONS[id].units[k].name);
  assert.deepEqual(names('nutria'), ['Swamp Hand', 'Mud Slinger', 'Head Tamer', 'Bog Witch', 'Nutria Rider', 'Gnaw Gang', 'Turnip Tosser', 'Wrangler', 'Mama Nutria', 'Capybara']);
  assert.deepEqual(names('werewolves'), ['Scruff', 'Stick Flinger', 'Graymuzzle', 'Moon Gazer', 'Night Runner', 'Door Knocker', 'Howlitzer', 'Alpha', 'Wolf in Sheep\'s Clothing', 'Big Bad']);
  assert.deepEqual(names('mythical'), ['Gnome', 'Pixie', 'Bigfoot', 'Fairy Godmother', 'Unicorn', 'Minotaur', 'Cyclops', 'Phoenix', 'Griffin', 'Baby Dragon']);
  assert.deepEqual(['nutria', 'werewolves', 'mythical'].map((id) => BUILDING_KINDS.map((k) => FACTIONS[id].buildings[k].name)), [
    ['the Big Lodge', 'Bait Shack', 'Mud Tower', 'Carrot Patch', 'Reed Fence', 'Nutria Hutch', 'Mud Wallow'],
    ['the Creaky Manor', 'Kennel Club', 'Howling Post', 'Biscuit Bakery', 'Picket Fence', 'Moon Dial', 'Dog Groomer'],
    ['the Storybook Castle', 'Fairy Ring', 'Cloud Perch', 'Rainbow\'s End', 'Storybook Wall', 'Wishing Well', 'Sphinx'],
  ]);
  assert.deepEqual(['nutria', 'werewolves', 'mythical'].map((id) => [FACTIONS[id].static.id, FACTIONS[id].action.id, FACTIONS[id].currency.name]), [
    ['gnaw', 'swarm', 'Carrots'], ['snack', 'howl', 'Biscuits'], ['believe', 'rainbow', 'Wishes'],
  ]);
  for (const key of ['nutria', 'pup']) {
    const u = FACTIONS.nutria.units[key];
    assert.deepEqual([u.buyable, u.pop, u.tags, u.cost], [false, 0, ['melee', 'summon'], 0], key);
  }
  assert.ok(FACTIONS.mythical.units.griffin.traits.flies);
  for (const kind of ['mud', 'turnip', 'net', 'stick', 'puff', 'glitter']) assert.ok(PROJECTILES[kind].speed > 0, kind);
  const gerald = FACTIONS.dwarves.units.gerald;
  assert.deepEqual([gerald.hp, gerald.dmg, gerald.cd, gerald.speed, gerald.radius, gerald.pop, gerald.tags, gerald.vsBuildings, gerald.buyable, gerald.traits],
    [900, 60, 1.5, 70, 22, 0, ['melee', 'siege', 'summon'], 1, false, { buildingsOnly: true }]);
  assert.ok(gerald.radius <= RULES.maxUnitRadius);
  assert.deepEqual([RULES.superRound, RULES.superFirstWait], [3, 20]);
  assert.deepEqual(UPGRADES.u_super, { id: 'u_super', kind: 'super', max: 1 });
  assert.deepEqual(UPGRADE_ORDER.slice(0, 3), ['u_veteran', 'u_mage', 'u_cavalry']);
  assert.equal(UPGRADE_ORDER[UPGRADE_ORDER.length - 1], 'u_super');
  for (const id of UPGRADE_ORDER) assert.ok(UPGRADES[id], id);
  for (const d of ['easy', 'normal', 'hard']) assert.ok(DIFFICULTY[d].income > 0);
});

test('every upgrade card has words, worded for each faction', () => {
  for (const faction of FACTION_ORDER) {
    const g = make({ factions: [faction, 'men'] });
    for (const id of UPGRADE_ORDER) {
      const info = g.upgradeInfo(0, id);
      assert.ok(info.name && info.desc && info.flavor, `${faction} ${id}`);
      assert.equal(info.kind, UPGRADES[id].kind);
      assert.equal(info.level, 0);
      assert.equal(info.max, UPGRADES[id].max);
    }
  }
  const elves = make({ factions: ['elves', 'men'] });
  assert.equal(elves.upgradeInfo(0, 's_static').name, 'Keener Eyes');
  assert.equal(elves.upgradeInfo(0, 'u_special1').name, 'Blade Dancer');
  assert.equal(elves.upgradeInfo(0, 'u_special1').key, 'bladedancer');
  assert.equal(elves.upgradeInfo(0, 'u_building').name, 'Moonwell');
  assert.equal(elves.upgradeInfo(1, 'u_special1').name, 'Pikeman');
  assert.equal(elves.upgradeInfo(1, 's_action').name, 'Louder Call');
  assert.equal(elves.upgradeInfo(0, 'b_blades').name, 'Sharper Stuff');
  assert.equal(elves.upgradeInfo(0, 'nope'), null);
  // The new cards: two common units, a second building, and the super.
  assert.deepEqual([elves.upgradeInfo(0, 'u_veteran').name, elves.upgradeInfo(0, 'u_veteran').key, elves.upgradeInfo(0, 'u_veteran').label], ['Oakshield', 'veteran', 'New unit']);
  assert.deepEqual([elves.upgradeInfo(1, 'u_mage').name, elves.upgradeInfo(1, 'u_mage').key], ['Wizard', 'mage']);
  assert.deepEqual([elves.upgradeInfo(0, 'u_building2').name, elves.upgradeInfo(0, 'u_building2').key, elves.upgradeInfo(0, 'u_building2').label], ['Fletchery', 'special2', 'New building']);
  const sup = elves.upgradeInfo(0, 'u_super');
  assert.deepEqual([sup.label, sup.name, sup.desc, sup.flavor, sup.kind, sup.key], ['Super', 'Moonrise', FACTIONS.elves.super.desc, FACTIONS.elves.super.flavor, 'super', null]);
  assert.equal(elves.upgradeInfo(1, 'u_super').name, 'Packed Lunch');
});

// ------------------------------------------------------------------------------------------------
// A new game
// ------------------------------------------------------------------------------------------------

test('a new game is laid out from the map', () => {
  const g = make({ factions: ['elves', 'woodland'] });
  assert.equal(g.phase, 'fight');
  assert.equal(g.round, 1);
  assert.equal(g.rounds, 12);
  assert.equal(g.roundTimeLeft, 120);
  assert.equal(g.time, 0);
  assert.equal(g.winner, null);
  assert.equal(g.outcome, null);
  assert.equal(g.players.length, 2);
  for (const p of g.players) {
    assert.equal(p.color, p.id);
    assert.equal(p.gold, 200);
    assert.equal(p.popCap, 50);
    assert.equal(p.pop, 0);
    assert.ok(p.alive && !p.exiled);
    assert.equal(p.home, p.keep);
    assert.deepEqual(Object.keys(p.unlocked).sort(), ['archer', 'barracks', 'conscript', 'mine', 'tower', 'wall']);
    assert.equal(p.parties.length, 3);
    for (const party of p.parties) assert.deepEqual([party.reserve, party.count, party.route, party.order, party.state], [[], 0, null, null, 'home']);
    assert.equal(p.offers, null);
    assert.deepEqual(Object.values(p.stats), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.equal(p.stats.supers, 0);
    const fs = FACTIONS[p.faction].super;
    assert.deepEqual(p.super, { id: fs.id, unlocked: false, cooldown: 0, max: fs.cooldown, radius: fs.radius, active: 0 });
    assert.deepEqual([p.owned.special2, p.done.special2], [0, 0]);
    const keep = keepOf(g, p.id);
    assert.equal(keep.kind, 'keep');
    assert.equal(keep.hp, 2600);
    assert.equal(keep.radius, 80);
    assert.equal(keep.built, 1);
    assert.deepEqual([keep.x, keep.y], [TINY.slots[p.id].keep.x, TINY.slots[p.id].keep.y]);
    assert.equal(g.zones[keep.zone].home, p.id);
  }
  assert.equal(g.players[0].kind, 'human');
  assert.equal(g.players[1].kind, 'bot');
  assert.deepEqual(g.zones.map((z) => z.owner), [0, 1, null]);
  assert.equal(g.spots.length, 11);
  assert.deepEqual(g.zones[2].spots, [8, 9, 10]);
  assert.deepEqual(g.walls, []);
  assert.ok(g.zones.every((z) => z.wall === null));
  assert.deepEqual(ofType(g.takeEvents(), 'round_start'), [{ type: 'round_start', round: 1 }]);
  assert.throws(() => createGame({ map: TINY, players: [{ faction: 'men' }] }));
  assert.throws(() => createGame({ map: TINY, players: [{ faction: 'men' }, { faction: 'pirates' }] }));
});

// ------------------------------------------------------------------------------------------------
// Money
// ------------------------------------------------------------------------------------------------

test('money comes in over time, and faster with mines', () => {
  const g = make({ factions: ['elves', 'woodland'] });
  run(g, 10);
  assert.ok(near(g.players[0].gold, 240, 1e-6), String(g.players[0].gold));
  assert.ok(near(g.players[1].gold, 200 + 40 * DIFFICULTY.normal.income, 1e-6), 'a normal bot earns its share');
  assert.equal(g.players[0].income, 4);
  assert.ok(g.command(0, { type: 'build', kind: 'mine', spot: 0 }).ok);
  assert.ok(near(g.players[0].gold, 120, 1e-6));
  assert.equal(g.costOf(0, 'mine'), 160);
  run(g, 4.05);
  assert.equal(g.buildings.find((b) => b.kind === 'mine').built, 1);
  assert.equal(g.players[0].income, 6);
  const before = g.players[0].gold;
  run(g, 10);
  assert.ok(near(g.players[0].gold - before, 60, 1e-6));
  assert.ok(near(g.players[0].stats.earned, g.players[0].gold - 200 + 120, 1e-6));
  assert.equal(g.players[0].stats.spent, 120);
  // Bots earn by their level: a share of the 4 a person earns.
  for (const [level, rate] of [['easy', 2.6], ['normal', 2.2], ['hard', 3.2]]) {
    const b = make({ factions: ['elves', 'woodland'], difficulty: level });
    run(b, 1);
    assert.ok(near(b.players[1].income, rate, 1e-9), level);
    assert.equal(b.players[0].income, 4);
  }
});

test('knocking a building down pays a bounty', () => {
  const g = make({ factions: ['elves', 'elves'] });
  g.grant(1, 500);
  assert.ok(g.command(1, { type: 'build', kind: 'tower', spot: 4 }).ok);
  run(g, 5);
  const tower = g.buildings.find((b) => b.kind === 'tower');
  const gold = g.players[0].gold;
  damage(g, tower, 1e6, { from: null, owner: 0, team: 0, kind: 'blast', via: 'blast', x: 0, y: 0 });
  const events = g.takeEvents();
  assert.ok(tower.dead);
  assert.ok(near(g.players[0].gold - gold, 75));
  assert.deepEqual(ofType(events, 'bounty')[0], { type: 'bounty', player: 0, amount: 75, x: tower.x, y: tower.y });
  assert.deepEqual(ofType(events, 'razed')[0], { type: 'razed', building: tower.id, owner: 1, kind: 'tower', x: tower.x, y: tower.y, by: 0 });
  assert.equal(g.players[0].stats.razed, 1);
  assert.equal(g.spots[4].building, null);
  run(g, 0.1);
  assert.equal(g.buildingById(tower.id), null);
  // Sticky Fingers pays half again as much. A keep pays 1500.
  g.applyUpgrade(0, 'b_loot');
  const k = keepOf(g, 1);
  const before = g.players[0].gold;
  damage(g, k, 1e6, { from: null, owner: 0, team: 0, kind: 'blast', via: 'blast', x: 0, y: 0 });
  assert.ok(near(g.players[0].gold - before, 2250));
});

// ------------------------------------------------------------------------------------------------
// Building
// ------------------------------------------------------------------------------------------------

test('you build on empty spots in zones you own, and each one costs more', () => {
  const g = make({ factions: ['elves', 'elves'], kinds: ['human', 'human'] });
  g.grant(0, 2000);
  assert.ok(g.canBuild(0, 0));
  assert.ok(!g.canBuild(0, 4), 'not on the enemy home');
  assert.ok(!g.canBuild(0, 8), 'not in a zone nobody owns');
  assert.deepEqual(g.command(0, { type: 'build', kind: 'tower', spot: 4 }), { ok: false, reason: 'spot' });
  assert.deepEqual(g.command(0, { type: 'build', kind: 'tower', spot: 8 }), { ok: false, reason: 'spot' });
  assert.deepEqual(g.command(0, { type: 'build', kind: 'special', spot: 0 }), { ok: false, reason: 'locked' });
  assert.deepEqual(g.command(0, { type: 'build', kind: 'keep', spot: 0 }), { ok: false, reason: 'bad' });
  assert.deepEqual(g.command(0, { type: 'build', kind: 'tower', spot: 99 }), { ok: false, reason: 'bad' });
  const costs = [];
  for (const spot of [0, 1, 2]) {
    costs.push(g.costOf(0, 'tower'));
    assert.ok(g.command(0, { type: 'build', kind: 'tower', spot }).ok);
  }
  assert.deepEqual(costs, [150, 170, 190]);
  assert.equal(g.costOf(0, 'barracks'), 100);
  assert.equal(g.costOf(0, 'mine'), 120);
  assert.equal(g.costOf(1, 'tower'), 150, 'each player counts their own');
  assert.deepEqual(g.command(0, { type: 'build', kind: 'tower', spot: 0 }), { ok: false, reason: 'spot' }, 'taken');
  assert.ok(!g.canBuild(0, 0));
  g.unlock(0, 'special');
  assert.equal(g.costOf(0, 'special'), FACTIONS.elves.buildings.special.cost);
  g.players[0].gold = 10;
  assert.deepEqual(g.command(0, { type: 'build', kind: 'mine', spot: 3 }), { ok: false, reason: 'gold' });
  assert.deepEqual(g.canBuy(0, 'mine'), { ok: false, reason: 'gold' });
  const events = g.takeEvents();
  assert.equal(ofType(events, 'build').length, 3);
  assert.equal(ofType(events, 'denied').length, 7);
});

test('a building takes 4 seconds to go up, from 30% health, and works only when done', () => {
  const g = make({ factions: ['elves', 'elves'] });
  g.grant(0, 500);
  g.command(0, { type: 'build', kind: 'tower', spot: 0 });
  const tower = g.buildings.find((b) => b.kind === 'tower');
  assert.equal(tower.built, 0);
  assert.equal(tower.hp, 1000 * 0.3);
  assert.equal(tower.spot, 0);
  assert.equal(tower.zone, 0);
  assert.equal(g.spots[0].building, tower.id);
  // An enemy walks up while it is going up: it does not shoot.
  const foe = tanky(spawnUnit(g, 1, 'conscript', 500, 1400));
  foe.fights = false;
  const early = run(g, 2);
  assert.ok(near(tower.built, 0.5, 0.01));
  assert.ok(near(tower.hp, 1000 * 0.65, 7));
  assert.equal(ofType(early, 'attack').filter((e) => e.building === tower.id).length, 0);
  const later = run(g, 2.1);
  assert.equal(tower.built, 1);
  assert.ok(near(tower.hp, 1000, 1e-6));
  assert.deepEqual(ofType(later, 'built').map((e) => [e.building, e.owner, e.kind]), [[tower.id, 0, 'tower']]);
  assert.equal(g.players[0].stats.built, 1);
  const shots = run(g, 3);
  assert.ok(ofType(shots, 'attack').some((e) => e.building === tower.id && e.kind === 'arrow'));
  assert.ok(ofType(shots, 'hit').some((e) => e.target === foe.id && near(e.dmg, 18)));
  // Building stands still in the intermission.
  g.command(0, { type: 'build', kind: 'mine', spot: 1 });
  const mine = g.buildings.find((b) => b.kind === 'mine');
  g.skipTo('intermission');
  const built = mine.built;
  run(g, 0.4);
  assert.equal(mine.built, built);
});

// ------------------------------------------------------------------------------------------------
// War parties
// ------------------------------------------------------------------------------------------------

test('recruiting has limits: unlocks, money, room in the reserve, and the pop cap', () => {
  const g = make({ factions: ['elves', 'elves'] });
  g.grant(0, 5000);
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'cavalry', party: 0 }), { ok: false, reason: 'locked' });
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'dragon', party: 0 }), { ok: false, reason: 'bad' });
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'conscript', party: 3 }), { ok: false, reason: 'bad' });
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'constructor', party: 0 }), { ok: false, reason: 'bad' });
  for (let i = 0; i < 12; i++) assert.ok(g.command(0, { type: 'recruit', unit: 'conscript', party: 0 }).ok);
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'conscript', party: 0 }), { ok: false, reason: 'full' });
  assert.equal(g.players[0].pop, 12);
  // Riders are pop 2, so two more reserves of them fill the cap of 50.
  g.unlock(0, 'cavalry');
  for (let i = 0; i < 12; i++) assert.ok(g.command(0, { type: 'recruit', unit: 'cavalry', party: 1 }).ok);
  for (let i = 0; i < 7; i++) assert.ok(g.command(0, { type: 'recruit', unit: 'cavalry', party: 2 }).ok);
  assert.equal(g.players[0].pop, 50);
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'archer', party: 2 }), { ok: false, reason: 'pop' });
  assert.deepEqual(g.canBuy(0, 'archer'), { ok: false, reason: 'pop' });
  assert.deepEqual(g.players[0].parties.map((p) => p.reserve.length), [12, 12, 7]);
  assert.equal(g.players[0].stats.trained, 31);
  assert.equal(g.players[0].stats.spent, 12 * 25 + 19 * 60);
  // Big units take more room: with 48 of 50 taken, a catapult (3) does not fit, and a conscript does.
  const h = make({ factions: ['elves', 'elves'] });
  h.grant(0, 5000);
  h.unlock(0, 'catapult');
  for (let i = 0; i < 16; i++) assert.ok(h.command(0, { type: 'recruit', unit: 'catapult', party: i % 3 }).ok);
  assert.equal(h.players[0].pop, 48);
  assert.deepEqual(h.command(0, { type: 'recruit', unit: 'catapult', party: 0 }), { ok: false, reason: 'pop' });
  assert.ok(h.command(0, { type: 'recruit', unit: 'conscript', party: 0 }).ok);
  assert.ok(h.command(0, { type: 'recruit', unit: 'conscript', party: 1 }).ok);
  assert.equal(h.players[0].pop, 50);
  assert.deepEqual(h.command(0, { type: 'recruit', unit: 'conscript', party: 2 }), { ok: false, reason: 'pop' });
  const poor = make({ factions: ['elves', 'elves'] });
  poor.players[0].gold = 20;
  assert.deepEqual(poor.command(0, { type: 'recruit', unit: 'conscript', party: 0 }), { ok: false, reason: 'gold' });
  assert.deepEqual(poor.canBuy(0, 'conscript'), { ok: false, reason: 'gold' });
  assert.deepEqual(poor.canBuy(0, 'archer'), { ok: false, reason: 'gold' });
  assert.deepEqual(poor.canBuy(0, 'cavalry'), { ok: false, reason: 'locked' });
  assert.deepEqual(poor.canBuy(0, 'goblin'), { ok: false, reason: 'bad' });
  const events = poor.takeEvents();
  assert.equal(ofType(events, 'denied').length, 1);
});

test('a march brings the reserve out of the gate, melee first, and down the route', () => {
  const g = make({ factions: ['men', 'men'] });
  g.grant(0, 2000);
  g.unlock(0, 'all');
  for (const k of ['catapult', 'archer', 'conscript', 'ram', 'archer', 'cavalry']) assert.ok(g.command(0, { type: 'recruit', unit: k, party: 2 }).ok);
  assert.deepEqual(g.command(0, { type: 'march', party: 0, route: 'r0_0' }), { ok: false, reason: 'empty' });
  assert.deepEqual(g.command(0, { type: 'march', party: 2, route: 'r1_0' }), { ok: false, reason: 'bad' }, 'not its route');
  assert.deepEqual(g.command(0, { type: 'march', party: 2, route: 'nope' }), { ok: false, reason: 'bad' });
  assert.ok(g.command(0, { type: 'march', party: 2, route: 'r0_0' }).ok);
  assert.equal(ofType(g.takeEvents(), 'march').length, 1);
  const party = g.players[0].parties[2];
  assert.equal(party.state, 'marching');
  assert.equal(party.route, 'r0_0');
  const spawns = [];
  const events = run(g, 2.2, 1 / 60, () => {});
  for (const e of ofType(events, 'spawn')) spawns.push(e);
  assert.equal(ofType(events, 'march').length, 0, 'the march event came with the command');
  assert.equal(spawns.length, 6);
  const types = spawns.map((e) => g.unitById(e.unit).type);
  assert.deepEqual(types, ['conscript', 'cavalry', 'archer', 'archer', 'catapult', 'ram']);
  const gate = TINY.nodes.k0;
  for (const e of spawns) assert.ok(Math.hypot(e.x - gate.x, e.y - gate.y) <= RULES.laneWidth + 1, 'out of the gate');
  assert.equal(party.reserve.length, 0);
  assert.equal(party.count, 6);
  assert.equal(g.players[0].pop, 1 + 1 + 1 + 2 + 2 + 3);
  // They head up the middle road toward the enemy, spread across it.
  run(g, 6);
  const out = unitsOf(g, 0);
  assert.ok(out.every((u) => u.y < gate.y - 50 && Math.abs(u.x - 700) <= RULES.laneWidth + 15), out.map((u) => `${u.x.toFixed(0)},${u.y.toFixed(0)}`).join(' '));
  assert.ok(new Set(out.map((u) => Math.round(u.x))).size > 3, 'not in single file');
  // A recruit while the party is out waits at home.
  assert.ok(g.command(0, { type: 'recruit', unit: 'conscript', party: 2 }).ok);
  run(g, 2);
  assert.equal(party.reserve.length, 1);
  assert.equal(party.count, 6);
  // March again, the long way: the ones out join the new route, and the new one comes out too.
  assert.ok(g.command(0, { type: 'march', party: 2, route: 'r0_1' }).ok);
  const march = ofType(g.takeEvents(), 'march')[0];
  assert.deepEqual([march.player, march.party, march.route, march.x, march.y], [0, 2, 'r0_1', gate.x, gate.y]);
  const longWay = g.routesFor(0).find((r) => r.id === 'r0_1');
  for (const u of unitsOf(g, 0)) {
    assert.notEqual(u.path, g.routesFor(0)[0].points, 'off the old route');
    assert.ok(Math.hypot(u.path.at(-1).x - 700, u.path.at(-1).y - 300) < 2, 'still bound for the enemy gate');
  }
  const back = ofType(run(g, 1), 'spawn');
  assert.equal(back.length, 1);
  assert.equal(party.reserve.length, 0);
  const late = g.unitById(back[0].unit);
  assert.equal(late.path, longWay.points, 'the new one walks the whole long way');
  run(g, 8);
  assert.ok(late.x < 450, 'off round the side');
});

test('pressing march or order again does not hurry the reserve out of the gate', () => {
  for (const again of [{ type: 'march', party: 0, route: 'r0_0' }, { type: 'order', party: 0, x: 700, y: 1100 }]) {
    const g = make();
    g.grant(0, 1000);
    for (let i = 0; i < 12; i++) g.command(0, { type: 'recruit', unit: 'conscript', party: 0 });
    let out = 0;
    for (let i = 0; i < 30; i++) {
      assert.ok(g.command(0, again).ok);
      g.step(1 / 60);
      out += ofType(g.takeEvents(), 'spawn').length;
    }
    assert.ok(out <= Math.floor(0.5 / RULES.musterGap) + 1, `${again.type} every frame let ${out} out in half a second`);
  }
});

test('units behind their own keep can still set out on a march', () => {
  const g = make();
  // The gate is in front of the keep. These stand behind it, so the straight way to the road runs through it.
  const us = [-20, 0, 20].map((dx) => spawnUnit(g, 0, 'conscript', 700 + dx, 1745, { party: 0, post: { x: 700 + dx, y: 1745 } }));
  assert.ok(g.command(0, { type: 'march', party: 0, route: 'r0_0' }).ok);
  run(g, 20);
  for (const u of us) assert.ok(u.y < 1200, `still near the keep at ${u.x.toFixed(0)},${u.y.toFixed(0)}`);
});

test('a party ordered to a spot walks there by road and holds it in a loose ring', () => {
  const g = make({ factions: ['men', 'men'] });
  g.grant(0, 1000);
  for (let i = 0; i < 10; i++) g.command(0, { type: 'recruit', unit: i % 3 ? 'conscript' : 'archer', party: i % 2 });
  assert.deepEqual(g.command(0, { type: 'order', party: 2, x: 700, y: 1150 }), { ok: false, reason: 'empty' });
  assert.deepEqual(g.command(0, { type: 'order', party: 0, x: NaN, y: 1150 }), { ok: false, reason: 'bad' });
  assert.ok(g.command(0, { type: 'order', party: null, x: 700, y: 1150 }).ok);
  const ev = ofType(g.takeEvents(), 'order')[0];
  assert.deepEqual([ev.player, ev.party, ev.x, ev.y], [0, null, 700, 1150]);
  const parties = g.players[0].parties;
  assert.deepEqual(parties.map((p) => p.state), ['holding', 'holding', 'home']);
  assert.deepEqual(parties[0].order, { x: 700, y: 1150 });
  run(g, 15);
  const us = unitsOf(g, 0);
  assert.equal(us.length, 10);
  let gap = Infinity;
  for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) gap = Math.min(gap, Math.hypot(us[i].x - us[j].x, us[i].y - us[j].y));
  assert.ok(gap >= 20, `not stacked (closest ${gap})`);
  for (const u of us) {
    assert.ok(Math.hypot(u.x - 700, u.y - 1150) < 80, 'near the spot');
    assert.equal(u.anim, 'idle');
  }
  // Order one party somewhere else: only it goes.
  assert.ok(g.command(0, { type: 'order', party: 1, x: 300, y: 1300 }).ok);
  run(g, 25);
  for (const u of unitsOf(g, 0)) {
    const to = u.party === 1 ? [300, 1300] : [700, 1150];
    assert.ok(Math.hypot(u.x - to[0], u.y - to[1]) < 80, `party ${u.party} at ${u.x.toFixed(0)},${u.y.toFixed(0)}`);
  }
  // An order far away goes by road, not through the fields.
  const far = make({ factions: ['men', 'men'] });
  far.grant(0, 100);
  far.command(0, { type: 'recruit', unit: 'conscript', party: 0 });
  far.command(0, { type: 'order', party: 0, x: 260, y: 900 });
  run(far, 1);
  const walker = unitsOf(far, 0)[0];
  assert.ok(walker.path && walker.path.length > 10, 'a road path');
  let offRoad = 0;
  run(far, 20, 1 / 60, () => {
    const road = far.nav.nearest(walker.x, walker.y);
    if (road.dist > 90 && Math.hypot(walker.x - 260, walker.y - 900) > 120) offRoad++;
  });
  assert.equal(offRoad, 0);
  assert.ok(Math.hypot(walker.x - 260, walker.y - 900) < 10);
});

// Every post a party holds, and whether everyone is settled on theirs.
function settled(g, owner) {
  const us = unitsOf(g, owner);
  let close = Infinity;
  for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) close = Math.min(close, Math.hypot(us[i].post.x - us[j].post.x, us[i].post.y - us[j].post.y));
  return { us, close, still: us.filter((u) => u.atPost && u.anim !== 'walk').length };
}

test('a party sent into a corner gets a post each, and settles', () => {
  const g = make();
  g.grant(0, 2000);
  for (let i = 0; i < 10; i++) g.command(0, { type: 'recruit', unit: 'conscript', party: 0 });
  assert.ok(g.command(0, { type: 'order', party: 0, x: 1380, y: 1790 }).ok);
  run(g, 50);
  const { us, close, still } = settled(g, 0);
  assert.equal(us.length, 10);
  assert.ok(close >= RULES.postSpacing * 0.9, `two posts only ${close.toFixed(1)} apart`);
  assert.equal(still, 10, 'everyone stands still on a post');
});

test('units holding a spot where a building goes up take new posts round it, and settle', () => {
  const g = make();
  g.grant(0, 3000);
  for (let i = 0; i < 6; i++) g.command(0, { type: 'recruit', unit: 'conscript', party: 0 });
  const spot = g.spots[0];
  g.command(0, { type: 'order', party: 0, x: spot.x, y: spot.y });
  run(g, 20);
  assert.ok(g.command(0, { type: 'build', kind: 'tower', spot: 0 }).ok);
  run(g, 15);
  const tower = g.buildingById(spot.building);
  const { us, close, still } = settled(g, 0);
  for (const u of us) assert.ok(Math.hypot(u.post.x - tower.x, u.post.y - tower.y) >= tower.radius + u.radius, 'no post under the tower');
  assert.ok(close >= RULES.postSpacing * 0.9, `two posts only ${close.toFixed(1)} apart`);
  assert.equal(still, 6, 'everyone stands still on a post');
});

test('big units sent to hold a spot settle too, in the open and next to a building', () => {
  for (const [faction, key, byTower] of [['orcs', 'ogre', false], ['woodland', 'ent', false], ['men', 'ram', true], ['woodland', 'ent', true]]) {
    const g = make({ factions: [faction, 'men'] });
    g.grant(0, 5000);
    g.unlock(0, 'all');
    if (byTower) { g.command(0, { type: 'build', kind: 'tower', spot: 0 }); run(g, 4.1, 1 / 30); }
    for (let i = 0; i < 5; i++) g.command(0, { type: 'recruit', unit: key, party: 0 });
    const at = byTower ? { x: g.spots[0].x + 30, y: g.spots[0].y } : { x: 700, y: 1150 };
    g.command(0, { type: 'order', party: 0, ...at });
    run(g, 40, 1 / 30);
    let walked = 0;
    run(g, 3, 1 / 30, () => { for (const u of unitsOf(g, 0)) if (u.anim === 'walk') walked++; });
    const { still } = settled(g, 0);
    assert.equal(still, 5, `${key}${byTower ? ' by a tower' : ''}: ${still} of 5 settled`);
    assert.equal(walked, 0, `${key}${byTower ? ' by a tower' : ''}: walking on the spot`);
  }
});

test('seats that face each other get rings of posts that face each other', async (t) => {
  let maps;
  try { maps = await import('../src/sim/maps.js'); } catch { t.skip('src/sim/maps.js is not there yet'); return; }
  const map = maps.MAPS.meadow, c = map.nodes.c;
  const ring = (seat) => {
    const g = createGame({ map, seed: 1, players: map.slots.map(() => ({ faction: 'men', kind: 'human' })) });
    g.grant(seat, 1000);
    for (let i = 0; i < 6; i++) g.command(seat, { type: 'recruit', unit: 'conscript', party: 0 });
    g.command(seat, { type: 'order', party: 0, x: c.x, y: c.y });
    run(g, 3, 1 / 30);
    return unitsOf(g, seat).sort((a, b) => a.id - b.id).map((u) => u.post);
  };
  // Seat 3 is seat 0 turned half way round the middle, so its posts should be too.
  const a = ring(0), b = ring(3);
  assert.equal(a.length, 6);
  for (let k = 0; k < 6; k++) {
    const off = Math.hypot(a[k].x - c.x + (b[k].x - c.x), a[k].y - c.y + (b[k].y - c.y));
    assert.ok(off < 2, `post ${k} is ${off.toFixed(1)} off: ${a[k].x.toFixed(0)},${a[k].y.toFixed(0)} and ${b[k].x.toFixed(0)},${b[k].y.toFixed(0)}`);
  }
});

test('a holding unit fights what comes near, then goes back to its post, and will not chase far', () => {
  const g = make({ factions: ['men', 'men'] });
  const guard = spawnUnit(g, 0, 'conscript', 700, 1200, { post: { x: 700, y: 1200 } });
  const runner = tanky(spawnUnit(g, 1, 'conscript', 700, 1060));
  runner.fights = false;
  let farthest = 0;
  run(g, 12, 1 / 60, () => {
    runner.x = 700;
    runner.y -= 80 / 60;
    farthest = Math.max(farthest, Math.hypot(guard.x - 700, guard.y - 1200));
  });
  assert.ok(farthest > 150, 'it gave chase');
  assert.ok(farthest <= RULES.leash + 3, `but no farther than the leash (${farthest})`);
  assert.equal(guard.tgt, null);
  assert.ok(Math.hypot(guard.x - 700, guard.y - 1200) < 15, 'and it went home');
});

test('a unit walks round a building in its way', () => {
  const g = make({ factions: ['men', 'men'] });
  g.grant(0, 500);
  g.command(0, { type: 'build', kind: 'tower', spot: 0 });
  run(g, 4.1);
  const tower = g.buildings.find((b) => b.kind === 'tower');
  const u = spawnUnit(g, 0, 'conscript', 400, 1560, { post: { x: 600, y: 1560 } });
  let closest = Infinity;
  const took = until(g, () => {
    closest = Math.min(closest, Math.hypot(u.x - tower.x, u.y - tower.y));
    return u.atPost;
  }, 10);
  assert.ok(closest >= tower.radius + u.radius - 0.5, `it never walked into the tower (${closest})`);
  assert.ok(took < 6, `it got there (${took})`);
});

// ------------------------------------------------------------------------------------------------
// Barracks
// ------------------------------------------------------------------------------------------------

test('a barracks sends out a free troop every 9 seconds, at most 6 alive, down the road to the nearest enemy', () => {
  const g = make({ factions: ['elves', 'elves'] });
  g.grant(0, 500);
  assert.ok(g.command(0, { type: 'build', kind: 'barracks', spot: 1 }).ok);
  const b = g.buildings.find((x) => x.kind === 'barracks');
  assert.deepEqual(b.assign, { mode: 'route', target: 1 });
  assert.ok(b.path.length > 10 && Math.hypot(b.path.at(-1).x - 700, b.path.at(-1).y - 300) < 2, 'its path ends at the enemy gate');
  const spawned = [];
  run(g, 4 + 9 * 8 + 1, 1 / 60, () => {
    for (const u of g.units) if (u.source === b.id && u.maxHp < 1e6) { tanky(u); spawned.push([g.time, u]); }
  });
  assert.equal(spawned.length, 6);
  const times = spawned.map(([t]) => t);
  assert.ok(near(times[0], 13, 0.1), `first at ${times[0]}`);
  for (let i = 1; i < times.length; i++) assert.ok(near(times[i] - times[i - 1], 9, 0.1));
  for (const [, u] of spawned) {
    assert.equal(u.type, 'conscript');
    assert.equal(u.party, null);
    assert.equal(u.job, 'march');
    assert.equal(u.goal, keepOf(g, 1));
  }
  assert.equal(b.troops, 6);
  assert.equal(g.players[0].pop, 0, 'barracks troops on a route take no room');
  assert.ok(spawned[0][1].y < 1000, 'the first is well up the road');
  assert.equal(g.players[0].stats.trained, 6);
});

test('a barracks can feed a war party instead', () => {
  const g = make({ factions: ['elves', 'elves'] });
  g.grant(0, 500);
  g.command(0, { type: 'build', kind: 'barracks', spot: 1 });
  const b = g.buildings.find((x) => x.kind === 'barracks');
  assert.deepEqual(g.command(0, { type: 'assign', building: b.id, mode: 'party', party: 1 }), { ok: true });
  assert.deepEqual(b.assign, { mode: 'party', party: 1 });
  assert.equal(b.path, null);
  assert.deepEqual(g.command(1, { type: 'assign', building: b.id, mode: 'party', party: 1 }), { ok: false, reason: 'bad' }, 'not yours');
  assert.deepEqual(g.command(0, { type: 'assign', building: b.id, mode: 'route', target: 0 }), { ok: false, reason: 'bad' }, 'not an enemy');
  assert.deepEqual(g.command(0, { type: 'assign', building: keepOf(g, 0).id, mode: 'party', party: 1 }), { ok: false, reason: 'bad' });
  const events = run(g, 4 + 9 * 3 + 0.5);
  const recruits = ofType(events, 'recruit');
  assert.equal(recruits.length, 3);
  assert.deepEqual(recruits[0], { type: 'recruit', player: 0, party: 1, unit: 'conscript', building: b.id });
  assert.deepEqual(g.players[0].parties[1].reserve, ['conscript', 'conscript', 'conscript']);
  assert.equal(g.players[0].pop, 3, 'fed troops take room');
  assert.equal(g.units.length, 0);
  // With no room, it waits.
  g.grant(0, 2000);
  while (g.players[0].parties[1].reserve.length < 12) g.command(0, { type: 'recruit', unit: 'conscript', party: 1 });
  run(g, 20);
  assert.equal(g.players[0].parties[1].reserve.length, 12);
  // Back on a route.
  assert.ok(g.command(0, { type: 'assign', building: b.id, mode: 'route', target: 1 }).ok);
  assert.ok(b.path.length > 10);
});

test('a barracks can be given a road, by its id in routesFor, and its troops go down that road', () => {
  const g = make({ factions: ['elves', 'elves'] });
  g.grant(0, 500);
  assert.ok(g.command(0, { type: 'build', kind: 'barracks', spot: 1 }).ok);
  const b = g.buildings.find((x) => x.kind === 'barracks');
  const roads = g.routesFor(0);
  assert.deepEqual(roads.map((r) => r.name), ['the Middle', 'the Long Way']);
  const side = TINY.nodes.side;
  const passes = (pts) => pts.some((q) => Math.hypot(q.x - side.x, q.y - side.y) < 40);
  // A new barracks takes the shortest way, as before.
  assert.ok(!passes(b.path), 'the short way goes by the middle');
  // Out they come, down the short way.
  run(g, 4 + 9 + 1);
  const first = g.units.find((u) => u.source === b.id);
  assert.ok(first && !passes(first.path));
  // Now the long way round: the barracks, and the troop already out, both take it.
  assert.deepEqual(g.command(0, { type: 'assign', building: b.id, mode: 'route', route: 'r0_1' }), { ok: true });
  assert.deepEqual(b.assign, { mode: 'route', target: 1, route: 'r0_1' });
  assert.ok(passes(b.path), 'its line goes by the side');
  assert.ok(Math.hypot(b.path.at(-1).x - 700, b.path.at(-1).y - 300) < 2, 'and ends at the enemy gate');
  assert.ok(passes(first.path), 'the troop already out turns onto it');
  assert.equal(first.goal, keepOf(g, 1));
  let west = Infinity;
  run(g, 30, 1 / 60, () => {
    for (const u of g.units) if (u.source === b.id && u !== first) west = Math.min(west, u.x);
  });
  assert.ok(west < 320, `the next troop walks the long way (got as far west as ${west.toFixed(0)})`);
  // A target alongside must agree with the road. Roads that are not this player's are refused.
  assert.deepEqual(g.command(0, { type: 'assign', building: b.id, mode: 'route', route: 'r0_0', target: 1 }), { ok: true });
  assert.deepEqual(b.assign, { mode: 'route', target: 1, route: 'r0_0' });
  for (const route of ['r1_0', 'nope', 7, '']) {
    assert.deepEqual(g.command(0, { type: 'assign', building: b.id, mode: 'route', route }), { ok: false, reason: 'bad' }, String(route));
  }
  assert.deepEqual(g.command(0, { type: 'assign', building: b.id, mode: 'route', route: 'r0_1', target: 0 }), { ok: false, reason: 'bad' });
  assert.deepEqual(b.assign, { mode: 'route', target: 1, route: 'r0_0' }, 'a refusal changes nothing');
  // Told a keep again, it is just a keep: no road.
  assert.ok(g.command(0, { type: 'assign', building: b.id, mode: 'route', target: 1 }).ok);
  assert.deepEqual(b.assign, { mode: 'route', target: 1 });
});

test('a barracks on a road whose keep falls takes the shortest way to the next keep, as one told a keep does', () => {
  const g = make({ map: FOUR, factions: ['men'], kinds: ['human', 'bot', 'human', 'bot'] });
  g.grant(0, 500);
  assert.ok(g.command(0, { type: 'build', kind: 'barracks', spot: 1 }).ok);
  const b = g.buildings.find((x) => x.kind === 'barracks');
  const road = g.routesFor(0).find((r) => r.target === 1);
  assert.ok(g.command(0, { type: 'assign', building: b.id, mode: 'route', route: road.id }).ok);
  assert.deepEqual(b.assign, { mode: 'route', target: 1, route: road.id });
  run(g, 5);
  damage(g, keepOf(g, 1), 1e6, blast(2, 0));
  assert.deepEqual(b.assign, { mode: 'route', target: 3 });
  const gate = FOUR.nodes.b3;
  assert.ok(Math.hypot(b.path.at(-1).x - gate.x, b.path.at(-1).y - gate.y) < 2, 'its line ends at the new gate');
  assert.ok(!g.routesFor(0).some((r) => r.id === road.id), 'the old road is gone from the list');
  assert.deepEqual(g.command(0, { type: 'assign', building: b.id, mode: 'route', route: road.id }), { ok: false, reason: 'bad' });
});

// ------------------------------------------------------------------------------------------------
// Fighting
// ------------------------------------------------------------------------------------------------

function brawl(g, side0, side1, seconds = 40) {
  side0.forEach((key, i) => spawnUnit(g, 0, key, 620 + i * 30, 1000));
  side1.forEach((key, i) => spawnUnit(g, 1, key, 620 + i * 30, 850));
  const events = run(g, seconds);
  return { events, left: [unitsOf(g, 0), unitsOf(g, 1)] };
}

test('fights: more beats fewer, and melee closes in while shooters stop at range', () => {
  const g = make();
  const { left } = brawl(g, ['conscript', 'conscript', 'conscript', 'conscript'], ['conscript', 'conscript']);
  assert.equal(left[1].length, 0);
  assert.ok(left[0].length >= 2);
  // An archer shoots from range and does not walk up.
  const h = make();
  const archer = spawnUnit(h, 0, 'archer', 700, 1000, { post: { x: 700, y: 1000 } });
  const dummy = tanky(spawnUnit(h, 1, 'conscript', 700, 840, { post: { x: 700, y: 840 } }));
  dummy.fights = false;
  const events = run(h, 6);
  assert.ok(Math.hypot(archer.x - 700, archer.y - 1000) < 2, 'it stayed at range');
  const shots = ofType(events, 'attack').filter((e) => e.unit === archer.id);
  assert.equal(shots[0].kind, 'arrow');
  assert.ok(shots.length >= 4);
  assert.ok(ofType(events, 'hit').some((e) => e.target === dummy.id && near(e.dmg, FACTIONS.men.units.archer.dmg) && e.kind === 'arrow' && !e.building));
  // A conscript walks up to hit.
  const m = make();
  const grunt = spawnUnit(m, 0, 'conscript', 700, 1000);
  const dummy2 = tanky(spawnUnit(m, 1, 'conscript', 700, 840, { post: { x: 700, y: 840 } }));
  dummy2.fights = false;
  const swings = run(m, 6);
  assert.ok(Math.hypot(grunt.x - dummy2.x, grunt.y - dummy2.y) <= grunt.radius + dummy2.radius + RULES.meleeReach + 1);
  assert.ok(ofType(swings, 'hit').some((e) => e.target === dummy2.id && e.kind === 'melee' && near(e.dmg, 10)));
});

test('fights: cavalry rides down archers, and the dead are counted', () => {
  const g = make();
  g.unlock(0, 'cavalry');
  const { events, left } = brawl(g, ['cavalry'], ['archer', 'archer']);
  assert.equal(left[1].length, 0);
  assert.equal(left[0].length, 1);
  const rider = left[0][0];
  assert.ok(ofType(events, 'hit').some((e) => e.kind === 'melee' && near(e.dmg, 15 * 1.5)), 'cavalry does half again to archers');
  const deaths = ofType(events, 'death');
  assert.equal(deaths.length, 2);
  assert.deepEqual(Object.keys(deaths[0]).sort(), ['by', 'faction', 'owner', 'retired', 'type', 'unit', 'unitType', 'x', 'y']);
  assert.equal(deaths[0].by, 0);
  assert.equal(deaths[0].unitType, 'archer');
  assert.equal(g.players[0].stats.kills, 2);
  assert.equal(g.players[1].stats.lost, 2);
  assert.ok(rider.hp < rider.maxHp);
});

test('a melee unit chasing a walker lands its blows, whoever is stepped first, at 1/60 and 1/30', () => {
  for (const dt of [1 / 60, 1 / 30]) {
    for (const chaserFirst of [true, false]) {
      const g = make();
      const route = g.nav.routes[1][0]; // down the middle road
      const ram = () => spawnUnit(g, 1, 'ram', 700, 500, { points: route.points, cum: route.cum, from: 200, goal: g.slotKeeps[0], lane: 0 });
      const guard = () => spawnUnit(g, 0, 'conscript', 700, 470, { post: { x: 700, y: 470 } });
      let walker, chaser;
      if (chaserFirst) { chaser = guard(); walker = ram(); } else { walker = ram(); chaser = guard(); }
      const events = run(g, 6, dt);
      const swings = ofType(events, 'attack').filter((e) => e.unit === chaser.id).length;
      const blows = ofType(events, 'hit').filter((e) => e.target === walker.id).length;
      assert.ok(blows >= 4 && blows === swings, `dt 1/${Math.round(1 / dt)}, chaser ${chaserFirst ? 'first' : 'second'}: ${swings} swings, ${blows} blows`);
    }
  }
});

test('the picture: a unit swings while its blow is coming, and walks on after it rather than sliding in its swing', () => {
  for (const dt of [1 / 60, 1 / 30]) {
    const g = make();
    const route = g.nav.routes[1][0];
    const walker = spawnUnit(g, 1, 'ram', 700, 500, { points: route.points, cum: route.cum, from: 200, goal: g.slotKeeps[0], lane: 0 });
    const chaser = spawnUnit(g, 0, 'conscript', 700, 470, { post: { x: 700, y: 470 } });
    let swingFrames = 0, walkedOn = 0;
    run(g, 6, dt, () => {
      for (const u of [walker, chaser]) {
        if (u.windup >= 0) assert.equal(u.anim, 'attack', 'the blow is coming');
        if (u.moved && u.windup < 0) assert.notEqual(u.anim, 'attack', 'no sliding in the swing pose');
      }
      if (chaser.anim === 'attack') swingFrames++;
      if (chaser.swing && chaser.windup < 0 && chaser.anim === 'walk') walkedOn++;
    });
    assert.ok(swingFrames > 0 && walkedOn > 0, `1/${Math.round(1 / dt)}: ${swingFrames} swing frames, ${walkedOn} walked on after a blow`);
  }
});

test('the picture: a unit that stops for a moment keeps walking, and stands once it has stood still a while', () => {
  const g = make();
  const u = spawnUnit(g, 0, 'conscript', 700, 1400, {});
  holdAt(g, u, 700, 950);
  run(g, 0.5);
  assert.equal(u.anim, 'walk');
  const t0 = u.animT;
  // A short stop (rooted for a tenth of a second): still walking, and the walk carries on.
  u.status.root = 0.1;
  run(g, 0.1);
  assert.equal(u.anim, 'walk');
  run(g, 0.2);
  assert.equal(u.anim, 'walk');
  assert.ok(u.animT > t0 + 0.25, 'the walk was not started again');
  // A longer one: it stands.
  u.status.root = 0.5;
  run(g, 0.1);
  assert.equal(u.anim, 'walk', 'not yet');
  run(g, 0.1);
  assert.equal(u.anim, 'idle', 'stood still for over 0.15 s');
});

test('a swing that turns on someone new mid-swing needs them close, with no room for their walk', () => {
  // The room a blow gets for its target walking off is for the target the swing began on. A rider
  // 28 or so off is out of reach (+10), though a rider could walk that far in a windup.
  for (const dt of [1 / 60, 1 / 30]) {
    const g = make();
    const still = (u) => { tanky(u); u.fights = false; return u; };
    const a = spawnUnit(g, 0, 'conscript', 700, 1000, { post: { x: 700, y: 1000 } });
    a.cool = 0;
    const first = still(spawnUnit(g, 1, 'conscript', 700, 1025, { post: { x: 700, y: 1025 } }));
    const rx = 700 - a.radius - FACTIONS.men.units.cavalry.radius - 30;
    const rider = still(spawnUnit(g, 1, 'cavalry', rx, 1000, { post: { x: rx, y: 1000 } }));
    assert.ok(until(g, () => a.windup >= 0, 5, dt) < 5 && a.tgt === first, 'the swing began on the first target');
    // The first target is whisked far off mid-swing, so the swing turns on the rider.
    first.x = first.px = 1300; first.y = first.py = 400; first.post = { x: 1300, y: 400 };
    a.think = 0;
    const events = [];
    until(g, () => events.some((e) => e.type === 'attack' && e.unit === a.id), 2, dt, events);
    assert.equal(a.tgt, rider, 'it turned on the rider');
    const hits = ofType(events, 'hit').filter((e) => e.target === rider.id).length;
    assert.equal(hits, 0, `dt 1/${Math.round(1 / dt)}: a blow begun on someone else landed on a rider ${(Math.hypot(rider.x - a.x, rider.y - a.y) - rider.radius - a.radius).toFixed(0)} off`);
  }
});

test('mirror twins swing on the same step and fall together, whichever was made first', () => {
  for (const dt of [1 / 60, 1 / 30]) {
    for (const key of ['conscript', 'archer']) {
      for (const southFirst of [true, false]) {
        const g = make();
        const twin = (owner) => {
          const route = g.nav.routes[owner][0];
          const u = spawnUnit(g, owner, key, 700, owner === 0 ? 1150 : 650, { points: route.points, cum: route.cum, from: 350, goal: g.slotKeeps[1 - owner], lane: 0 });
          u.cool = 0;
          u.think = 0.1;
          return u;
        };
        const pair = southFirst ? [twin(0), twin(1)] : [twin(1), twin(0)];
        const swing = new Map(), fell = new Map();
        until(g, () => fell.size === 2, 60, dt, {
          push(e) {
            if (e.type === 'attack' && e.unit !== undefined && !swing.has(e.unit)) swing.set(e.unit, g.frame);
            if (e.type === 'death') fell.set(e.unit, g.frame);
          },
        });
        const [a, b] = pair.map((u) => u.id);
        const what = `${key} at 1/${Math.round(1 / dt)}, ${southFirst ? 'south' : 'north'} made first`;
        assert.equal(swing.get(a), swing.get(b), `${what}: first swings on steps ${swing.get(a)} and ${swing.get(b)}`);
        assert.equal(fell.get(a), fell.get(b), `${what}: fell on steps ${fell.get(a)} and ${fell.get(b)}`);
      }
    }
  }
});

test('swings and shots keep their pace at 1/30 as well as 1/60', () => {
  for (const dt of [1 / 60, 1 / 30]) {
    const g = make();
    const militia = spawnUnit(g, 0, 'conscript', 700, 1000, { post: { x: 700, y: 1000 } });
    const dummy = tanky(spawnUnit(g, 1, 'conscript', 700, 970, { post: { x: 700, y: 970 } }));
    dummy.fights = false;
    const swings = ofType(run(g, 60, dt), 'attack').filter((e) => e.unit === militia.id).length;
    assert.ok(Math.abs(swings - 60 / militia.def.cd) <= 1, `${swings} swings in 60 s at 1/${Math.round(1 / dt)}`);
    const h = make();
    h.grant(0, 500);
    h.command(0, { type: 'build', kind: 'tower', spot: 0 });
    run(h, 4.1, dt);
    const tower = h.buildings.find((x) => x.kind === 'tower');
    const target = tanky(spawnUnit(h, 1, 'conscript', tower.x, tower.y - tower.radius - 100, { post: { x: tower.x, y: tower.y - tower.radius - 100 } }));
    target.fights = false;
    const shots = ofType(run(h, 60, dt), 'attack').filter((e) => e.building === tower.id).length;
    assert.ok(Math.abs(shots - 60 / tower.def.shoots.cd) <= 1, `${shots} tower shots in 60 s at 1/${Math.round(1 / dt)}`);
  }
});

test('keeps and towers shoot at enemies who come near', () => {
  const g = make();
  const u = spawnUnit(g, 1, 'conscript', 700, 1400, { post: { x: 700, y: 1400 } });
  u.fights = false;
  const events = run(g, 3);
  const keep = keepOf(g, 0);
  assert.ok(ofType(events, 'attack').some((e) => e.building === keep.id));
  assert.ok(ofType(events, 'hit').some((e) => e.target === u.id && near(e.dmg, 20)));
  assert.equal(keep.target, u.id);
  assert.ok(keep.aim < 0 && keep.aim > -Math.PI, 'it aims up at the unit');
});

test('tower and keep shots leave from up at the lookout and meet a unit about chest high', () => {
  const g = make();
  g.grant(0, 500);
  g.command(0, { type: 'build', kind: 'tower', spot: 0 });
  run(g, 4.1);
  const tower = g.buildings.find((x) => x.kind === 'tower');
  const keep = keepOf(g, 0);
  const u = tanky(spawnUnit(g, 1, 'conscript', 600, 1450, { post: { x: 600, y: 1450 } }));
  u.fights = false;
  const seen = new Map();
  run(g, 3, 1 / 60, () => { for (const p of g.projectiles) if (!seen.has(p)) seen.set(p, [p.z]); else seen.get(p).push(p.z); });
  const shots = [...seen].filter(([p]) => p.aimed === u && p.done);
  for (const from of [tower, keep]) {
    const mine = shots.filter(([p]) => p.from === from);
    assert.ok(mine.length > 1, `the ${from.kind} shot`);
    for (const [p, zs] of mine) {
      assert.equal(p.z0, from.kind === 'keep' ? 160 : 115);
      assert.ok(p.z1 >= 18 && p.z1 <= 24, `ends at ${p.z1}`);
      assert.ok(zs[0] > p.z0 - 30, 'it starts high');
      assert.ok(zs.at(-1) < p.z1 + 25 && zs.at(-1) > p.z1 - 1, `and comes down to the chest (last seen at ${zs.at(-1).toFixed(1)})`);
      // How long it flies is the same as ever: its length over its speed.
      assert.ok(near(p.dur, Math.max(0.12, Math.hypot(p.fromX - p.toX, p.fromY - p.toY) / PROJECTILES[p.kind].speed), 1));
    }
  }
  // A shot that splashes lands on the ground.
  assert.ok(g.projectiles.every((p) => p.splash > 0 ? p.z1 === 0 : true));
});

test('a ram hits only buildings, and shrugs off arrows', () => {
  const g = make();
  g.grant(1, 500);
  g.command(1, { type: 'build', kind: 'tower', spot: 4 }); // at 500, 240
  run(g, 4.1);
  const tower = g.buildings.find((b) => b.kind === 'tower');
  g.unlock(0, 'ram');
  const ram = spawnUnit(g, 0, 'ram', 500, 420);
  const pest = tanky(spawnUnit(g, 1, 'conscript', 525, 445));
  pest.fights = false;
  let aimedAtUnit = false;
  const events = run(g, 10, 1 / 60, () => { if (ram.tgt && ram.tgt.type !== undefined) aimedAtUnit = true; });
  assert.ok(!aimedAtUnit, 'it never went for a unit');
  assert.equal(ram.tgt, tower);
  const onTower = ofType(events, 'hit').filter((e) => e.target === tower.id);
  assert.ok(onTower.length >= 3 && onTower.every((e) => near(e.dmg, 55)), 'full harm to buildings');
  const onRam = ofType(events, 'hit').filter((e) => e.target === ram.id);
  assert.ok(onRam.length >= 5 && onRam.every((e) => near(e.dmg, 18 * 0.4) || near(e.dmg, 20 * 0.4)), 'arrows (from the tower and the keep) do 40%');
});

test('a keep shoots back at a catapult that hurts it from beyond its reach, and only at that one', () => {
  const g = make();
  g.unlock(0, 'catapult');
  const keep = keepOf(g, 1);
  const at = { x: keep.x, y: keep.y + keep.radius + 330 };   // in the catapult's reach, far out of the keep's
  const cat = spawnUnit(g, 0, 'catapult', at.x, at.y, { post: at });
  const idle = tanky(spawnUnit(g, 0, 'conscript', at.x + 60, at.y, { post: { x: at.x + 60, y: at.y } }));
  idle.fights = false;
  assert.ok(Math.hypot(cat.x - keep.x, cat.y - keep.y) - cat.radius > RULES.keep.range, 'out of the keep\'s reach');
  const events = run(g, 20);
  const onKeep = ofType(events, 'hit').filter((e) => e.target === keep.id);
  const onCat = ofType(events, 'hit').filter((e) => e.target === cat.id);
  assert.ok(onKeep.length >= 1, 'the catapult hit the keep');
  assert.ok(onCat.length >= 1 && onCat.every((e) => near(e.dmg, 20)), 'the keep shot back');
  assert.ok(cat.dead, 'and the catapult went home for a snack');
  assert.ok(keep.hp > keep.maxHp * 0.9, 'long before the keep was in trouble');
  assert.equal(ofType(events, 'hit').filter((e) => e.target === idle.id).length, 0, 'a unit that never hurt it is left alone');
});

test('a catapult goes for buildings, cannot hit what is close, and splashes', () => {
  const g = make();
  g.grant(1, 500);
  g.command(1, { type: 'build', kind: 'tower', spot: 4 }); // at 500, 240
  run(g, 4.1);
  const tower = g.buildings.find((b) => b.kind === 'tower');
  g.unlock(0, 'catapult');
  const cat = spawnUnit(g, 0, 'catapult', 500, 580, { post: { x: 500, y: 580 } });
  const nearer = tanky(spawnUnit(g, 1, 'conscript', 500, 440, { post: { x: 500, y: 440 } }));
  nearer.fights = false;
  const events = run(g, 9);
  assert.equal(cat.tgt, tower, 'a building first, though a unit is nearer');
  const onTower = ofType(events, 'hit').filter((e) => e.target === tower.id);
  assert.ok(onTower.length >= 2);
  assert.ok(onTower.some((e) => near(e.dmg, 80, 0.5)), 'double harm to buildings, full in the middle');
  assert.ok(ofType(events, 'boom').some((e) => e.kind === 'rock' && e.r === 50));
  // Splash: one shot hurts two units standing together.
  const h = make();
  h.unlock(0, 'catapult');
  const c2 = spawnUnit(h, 0, 'catapult', 700, 1000, { post: { x: 700, y: 1000 } });
  const a = tanky(spawnUnit(h, 1, 'conscript', 700, 700, { post: { x: 700, y: 700 } }));
  const b = tanky(spawnUnit(h, 1, 'conscript', 726, 700, { post: { x: 726, y: 700 } }));
  a.fights = b.fights = false;
  const shot = run(h, 6);
  assert.ok(c2.tgt === a || c2.tgt === b);
  const hits = ofType(shot, 'hit');
  assert.ok(hits.some((e) => e.target === a.id) && hits.some((e) => e.target === b.id), 'both took the blast');
  // Too close: it will not shoot.
  const k = make();
  k.unlock(0, 'catapult');
  const c3 = spawnUnit(k, 0, 'catapult', 700, 1000, { post: { x: 700, y: 1000 } });
  const pest = tanky(spawnUnit(k, 1, 'conscript', 700, 950, { post: { x: 700, y: 950 } }));
  pest.fights = false;
  c3.status.root = 99; // and it cannot back off
  const close = run(k, 6);
  assert.equal(ofType(close, 'attack').filter((e) => e.unit === c3.id).length, 0);
});

test('status effects do what they say', () => {
  // stun: no moving, no swinging
  const g = make();
  const u = spawnUnit(g, 0, 'conscript', 700, 1400, { post: { x: 700, y: 1100 } });
  u.status.stun = 1;
  run(g, 0.9);
  assert.ok(near(u.x, 700, 0.5) && near(u.y, 1400, 0.5));
  run(g, 1);
  assert.ok(u.y < 1390);
  // slow and haste change speed
  const speed = (status) => {
    const h = make();
    const w = spawnUnit(h, 0, 'conscript', 700, 1400, { post: { x: 700, y: 1170 } });
    Object.assign(w.status, status);
    run(h, 1);
    return 1400 - w.y;
  };
  const plain = speed({});
  assert.ok(near(plain, 62, 2), `plain ${plain}`);
  assert.ok(near(speed({ slow: 5 }) / plain, 0.6, 0.03));
  assert.ok(near(speed({ haste: 5 }) / plain, 1.3, 0.03));
  assert.ok(near(speed({ root: 5 }), 0, 0.01));
  // haste and cheer swing faster; weak hits softer
  const swings = (status) => {
    const h = make();
    const a = spawnUnit(h, 0, 'archer', 700, 1000, { post: { x: 700, y: 1000 } });
    const d = tanky(spawnUnit(h, 1, 'conscript', 700, 860, { post: { x: 700, y: 860 } }));
    d.fights = false;
    a.cool = 0;
    const ev = run(h, 13, 1 / 60, () => Object.assign(a.status, status));
    return ofType(ev, 'hit').filter((e) => e.target === d.id);
  };
  const base = swings({}).length;
  assert.ok(near(base, 10, 1), `plain ${base}`);
  assert.ok(near(swings({ haste: 1 }).length / base, RULES.status.hasteAttack, 0.15));
  assert.ok(near(swings({ cheer: 1 }).length / base, RULES.status.cheerAttack, 0.15));
  assert.ok(swings({ weak: 1 }).every((e) => near(e.dmg, FACTIONS.men.units.archer.dmg * RULES.status.weak)));
  // rooted shooters still shoot
  assert.ok(near(swings({ root: 1 }).length, base, 1));
  // burn: 6 a second, credited to whoever lit it
  const b = make();
  const v = spawnUnit(b, 0, 'conscript', 700, 1200, { post: { x: 700, y: 1200 } });
  addStatus(v, 'burn', 2, 1);
  const burnt = run(b, 2.05);
  assert.ok(near(v.hp, 100 - 12, 1e-6), `burnt to ${v.hp}`);
  assert.ok(ofType(burnt, 'hit').every((e) => e.kind === 'burn'));
  assert.equal(v.status.burn, 0);
  // heal mends and marks it
  damage(b, v, 30, { from: null, owner: 1, team: 1, kind: 'blast', via: 'blast' });
  assert.equal(heal(b, v, 500), 42);
  assert.equal(v.hp, 100);
  assert.ok(v.status.mend > 0);
  assert.ok(ofType(b.takeEvents(), 'heal').length === 1);
});

test('a burn does 6 a second, down to its last tick, at 1/60 and 1/30', () => {
  for (const dt of [1 / 60, 1 / 30]) {
    for (const seconds of [1, 2, 3]) {
      const g = make();
      const u = tanky(spawnUnit(g, 1, 'conscript', 700, 900, { post: { x: 700, y: 900 } }));
      u.fights = false;
      addStatus(u, 'burn', seconds, 0);
      const before = u.hp;
      run(g, seconds + 1, dt);
      assert.ok(near(before - u.hp, RULES.status.burn * seconds, 1e-6), `a ${seconds} s burn at 1/${Math.round(1 / dt)} did ${before - u.hp}`);
    }
  }
});

test('areas tick and go away', () => {
  const g = make();
  const a = addArea(g, { kind: 'storm', owner: 0, x: 700, y: 900, r: 130, duration: 2 });
  assert.equal(a.team, 0);
  assert.equal(a.timeLeft, 2);
  assert.equal(g.areas.length, 1);
  run(g, 1);
  assert.ok(near(g.areas[0].timeLeft, 1, 0.02));
  run(g, 1.1);
  assert.equal(g.areas.length, 0);
});

test('the helpers find what is near', () => {
  const g = make();
  const a = spawnUnit(g, 0, 'conscript', 700, 1000);
  const b = spawnUnit(g, 1, 'conscript', 760, 1000);
  spawnUnit(g, 1, 'conscript', 1000, 1000);
  assert.deepEqual(unitsNear(g, 700, 1000, 100).map((u) => u.id).sort(), [a.id, b.id].sort());
  assert.deepEqual(enemiesNear(g, 0, 700, 1000, 100).map((u) => u.id), [b.id]);
  run(g, 0.05);
  assert.equal(unitsNear(g, 700, 1000, 400).length, 3);
  assert.deepEqual(buildingsNear(g, 700, 1640, 10).map((x) => x.kind), ['keep']);
  assert.equal(g.buildingNear(700, 1500, 100), keepOf(g, 0));
  assert.equal(g.buildingNear(700, 900, 100), null);
  assert.equal(g.spotNear(505, 1555, 20), 0);
  assert.equal(g.spotNear(700, 1000, 20), -1);
  assert.equal(g.unitById(a.id), a);
  assert.equal(g.unitById(keepOf(g, 0).id), null);
  assert.equal(g.buildingById(a.id), null);
  assert.deepEqual(g.targetsFor(0), [1]);
  assert.deepEqual(g.routesFor(0).map((r) => r.id), ['r0_0', 'r0_1']);
  assert.ok(g.routesFor(0).every((r) => r.points && r.cum && r.length > 0 && r.target === 1));
  kill(g, a, 1);
  assert.equal(g.unitById(a.id), null);
});

// ------------------------------------------------------------------------------------------------
// Zones
// ------------------------------------------------------------------------------------------------

test('a zone is taken by standing in it for 5 seconds, with nobody else there', () => {
  const g = make();
  const mid = g.zones[2];
  spawnUnit(g, 0, 'conscript', 650, 900, { post: { x: 650, y: 900 } });
  run(g, 2);
  assert.equal(mid.capture.by, 0);
  assert.ok(near(mid.capture.progress, 0.4, 0.05));
  const events = run(g, 3.3);
  assert.equal(mid.owner, 0);
  assert.equal(mid.capture.progress, 0);
  const got = ofType(events, 'captured');
  assert.deepEqual(got, [{ type: 'captured', zone: 2, player: 0, from: null, x: 700, y: 900 }]);
  assert.equal(g.players[0].stats.zones, 1);
  assert.ok(g.canBuild(0, 8));
  // A home zone cannot be taken.
  spawnUnit(g, 1, 'conscript', 520, 1700, { post: { x: 520, y: 1700 } }).fights = false;
  run(g, 1);
  assert.equal(g.zones[0].capture.progress, 0);
});

test('taking a zone takes 5 seconds, not a look less, however the zone clock falls', () => {
  for (const dt of [1 / 60, 1 / 30]) {
    for (const offset of [0, 0.05, 0.1, 0.15]) {
      const g = make();
      run(g, 1 + offset, dt);
      spawnUnit(g, 0, 'conscript', 700, 900, { post: { x: 700, y: 900 } });
      const took = until(g, () => g.zones[2].owner === 0, 10, dt);
      assert.ok(took >= RULES.captureTime - 1e-6 && took <= RULES.captureTime + RULES.zoneTick + dt, `took ${took.toFixed(3)} s at 1/${Math.round(1 / dt)}`);
    }
  }
});

test('a zone does not change hands while it is contested or blocked, and progress drains', () => {
  const g = make();
  const mid = g.zones[2];
  const a = spawnUnit(g, 0, 'conscript', 520, 900, { post: { x: 520, y: 900 } });
  run(g, 2);
  assert.ok(mid.capture.progress > 0.3);
  // Someone else turns up (out of reach of a fight): it holds.
  const b = spawnUnit(g, 1, 'conscript', 880, 900, { post: { x: 880, y: 900 } });
  a.fights = b.fights = false;
  run(g, 0.5);
  const held = mid.capture.progress;
  run(g, 3);
  assert.ok(mid.contested);
  assert.equal(mid.capture.progress, held);
  assert.equal(mid.owner, null);
  // Everyone leaves: it drains away.
  kill(g, a);
  kill(g, b);
  run(g, 1);
  assert.ok(mid.capture.progress < held - 0.1 && !mid.contested);
  run(g, 3);
  assert.equal(mid.capture.progress, 0);
  assert.equal(mid.capture.by, null);
  // The enemy takes it and builds there. Nobody can take it back while that stands.
  const c = spawnUnit(g, 1, 'conscript', 700, 900, { post: { x: 700, y: 900 } });
  run(g, 5.3);
  assert.equal(mid.owner, 1);
  g.grant(1, 500);
  assert.ok(g.command(1, { type: 'build', kind: 'mine', spot: 8 }).ok);
  kill(g, c);
  const mine = g.buildings.find((x) => x.kind === 'mine');
  const d = spawnUnit(g, 0, 'conscript', 860, 1000, { post: { x: 860, y: 1000 } });
  d.fights = false;
  run(g, 6);
  assert.equal(mid.owner, 1);
  assert.equal(mid.capture.progress, 0);
  raze(g, mine, 0);
  const events = run(g, 5.3);
  assert.equal(mid.owner, 0);
  assert.deepEqual(ofType(events, 'captured').map((e) => [e.player, e.from]), [[0, 1]]);
});

test('the player with the most units in a zone takes it', () => {
  const g = make({ map: FOUR, factions: ['men'], kinds: ['human', 'bot', 'human', 'bot'] });
  spawnUnit(g, 0, 'conscript', 650, 900, { post: { x: 650, y: 900 } });
  spawnUnit(g, 2, 'conscript', 750, 900, { post: { x: 750, y: 900 } });
  spawnUnit(g, 2, 'conscript', 700, 950, { post: { x: 700, y: 950 } });
  run(g, 5.5);
  assert.equal(g.zones[4].owner, 2);
});

// ------------------------------------------------------------------------------------------------
// Walls
// ------------------------------------------------------------------------------------------------

// TINY's walls: the yards' rings are 370 round (700, 1500) and (700, 300), each with a gate on the
// Middle and one on the Long Way. The middle zone's ring is 300 round (700, 900), with a gate on
// the road at (700, 600) and (700, 1200). Nothing stands in the middle zone, so the tests that
// need a wall with nothing behind it give the middle to player 1.

// Puts up a wall round a zone and waits for its gates.
function wallUp(g, id, zone) {
  g.grant(id, 1000);
  const res = g.command(id, { type: 'wall', zone });
  assert.ok(res.ok, `wall: ${res.reason}`);
  const w = g.walls.find((x) => x.zone === zone);
  run(g, RULES.buildTime + 0.05);
  assert.equal(w.built, 1);
  return w;
}
const inside = (w, u) => Math.hypot(u.x - w.x, u.y - w.y) < w.r;
const gatesOf = (g, w) => w.gates.map((id) => g.buildingById(id));
const smash = (owner, team) => ({ from: null, owner, team, kind: 'blast', via: 'blast', x: 0, y: 0 });
// A unit that stands where it is put, never fights, and does not fall over.
function statue(g, owner, key, x, y) {
  const u = spawnUnit(g, owner, key, x, y, { post: { x, y } });
  u.def = { ...u.def, dmg: 0 };
  u.fights = false;
  return tanky(u);
}

test('a wall goes round a zone you own, with a gate where each road crosses it, and the next costs more', () => {
  const g = make({ factions: ['elves', 'elves'], kinds: ['human', 'human'] });
  const p = g.players[0];
  assert.deepEqual(g.canWall(0, 0), { ok: true });
  assert.deepEqual(g.canBuy(0, 'wall'), { ok: true });
  assert.equal(g.costOf(0, 'wall'), 140);
  assert.ok(g.command(0, { type: 'wall', zone: 0 }).ok);
  const events = g.takeEvents();
  assert.equal(p.gold, 60);
  assert.equal(p.stats.spent, 140);
  assert.equal(g.walls.length, 1);
  const w = g.walls[0];
  assert.deepEqual([w.zone, w.owner, w.team, w.x, w.y, w.r, w.built, w.dead], [0, 0, 0, 700, 1500, 330 + RULES.wall.pad, 0, false]);
  assert.equal(g.zones[0].wall, w.id);
  // The yard has two roads out: the Middle, straight up, and the Long Way, off to the side.
  const gates = gatesOf(g, w);
  assert.equal(gates.length, 2);
  for (const b of gates) {
    assert.deepEqual([b.kind, b.owner, b.spot, b.zone, b.wall, b.radius, b.built], ['wall', 0, null, 0, w.id, RULES.wall.gateRadius, 0]);
    assert.ok(near(Math.hypot(b.x - w.x, b.y - w.y), w.r, 1e-6), 'on the ring');
    assert.ok(g.nav.nearest(b.x, b.y).dist < 1e-6, 'on a road');
    assert.ok(near(Math.hypot(b.dir.x, b.dir.y), 1, 1e-9) && b.dir.x * (b.x - w.x) + b.dir.y * (b.y - w.y) > 0, 'facing out along its road');
    assert.ok(near(b.hp, 1100 * RULES.buildStartHp));
  }
  assert.ok(gates.some((b) => near(b.x, 700) && near(b.y, 1130)), 'one where the Middle leaves the yard');
  assert.deepEqual(g.wallPlan(0).gates.map((c) => [c.x, c.y]), gates.map((b) => [b.x, b.y]));
  assert.deepEqual(ofType(events, 'build').map((e) => [e.building, e.owner, e.kind, e.x, e.y]), gates.map((b) => [b.id, 0, 'wall', b.x, b.y]));
  assert.deepEqual([p.owned.wall, p.done.wall], [2, 0], 'owned and done count gates');
  // The next wall costs more: the step counts zones walled, not gates.
  assert.equal(g.costOf(0, 'wall'), 140 + RULES.costStep.wall);
  // It goes up in 4 seconds, like any building, and is one thing built.
  const up = run(g, RULES.buildTime + 0.05);
  assert.deepEqual(ofType(up, 'built').map((e) => [e.building, e.kind]), gates.map((b) => [b.id, 'wall']));
  assert.equal(w.built, 1);
  assert.deepEqual([p.owned.wall, p.done.wall, p.stats.built], [2, 2, 1]);
  for (const b of gates) assert.ok(near(b.hp, 1100));
  assert.equal(g.wallById(w.id), w);
  wallsHold(g);
});

test('a wall is refused round a zone not yours, or no road comes into, or walled, and without money, time, or sense', async (t) => {
  // A nook off to the side of TINY that no road comes near.
  const map = structuredClone(TINY);
  map.zones.push({ id: 'nook', name: 'The Nook', x: 1180, y: 1250, r: 110, owner: 0, spots: [{ x: 1180, y: 1200 }, { x: 1180, y: 1300 }] });
  const g = make({ map, factions: ['men', 'men'], kinds: ['human', 'human'] });
  g.grant(0, 1000);
  const wall = (zone) => g.command(0, { type: 'wall', zone });
  assert.deepEqual(wall(1), { ok: false, reason: 'zone' }, 'not round the enemy yard');
  assert.deepEqual(wall(2), { ok: false, reason: 'zone' }, 'not round a zone nobody owns');
  assert.equal(g.zones[3].owner, 0);
  assert.deepEqual(wall(3), { ok: false, reason: 'zone' }, 'not where no road comes in');
  assert.deepEqual(g.wallPlan(3).gates, []);
  for (const junk of [-1, 4, 1.5, '0', null, undefined, {}]) assert.deepEqual(wall(junk), { ok: false, reason: 'bad' }, String(junk));
  assert.deepEqual(g.canWall(0, 'x'), { ok: false, reason: 'bad' });
  assert.ok(wall(0).ok);
  assert.deepEqual(wall(0), { ok: false, reason: 'walled' }, 'going up');
  run(g, 5);
  assert.deepEqual(wall(0), { ok: false, reason: 'walled' }, 'up');
  g.zones[2].owner = 0;
  g.players[0].gold = 100;
  assert.deepEqual(wall(2), { ok: false, reason: 'gold' });
  assert.deepEqual(g.canBuy(0, 'wall'), { ok: false, reason: 'gold' });
  g.grant(0, 1000);
  g.skipTo('intermission');
  assert.deepEqual(wall(2), { ok: false, reason: 'phase' });
  g.skipTo('fight');
  assert.ok(wall(2).ok);
  assert.equal(g.walls.length, 2);
  // A player who is out walls nothing. On the snow, three play, so one can be out while the game goes on.
  let maps;
  try { maps = await import('../src/sim/maps.js'); } catch { t.skip('src/sim/maps.js is not there yet'); return; }
  const snow = createGame({ map: maps.MAPS.snow, seed: 1, players: maps.MAPS.snow.slots.map(() => ({ faction: 'men', kind: 'human' })) });
  const home = snow.zones.findIndex((z) => z.home === 2);
  damage(snow, keepOf(snow, 2), 1e6, smash(0, snow.players[0].team));
  assert.equal(snow.players[2].alive, false);
  assert.equal(snow.phase, 'fight');
  snow.zones[home].owner = 2;
  assert.deepEqual(snow.command(2, { type: 'wall', zone: home }), { ok: false, reason: 'dead' });
  assert.deepEqual(snow.canWall(2, home), { ok: false, reason: 'dead' });
});

test('enemies cannot get into a walled zone till they knock down a gate, and then the whole wall comes down', () => {
  const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  const w = wallUp(g, 1, 1);
  const [onMiddle, onLongWay] = [...gatesOf(g, w)].sort((a, b) => b.y - a.y);
  assert.ok(near(onMiddle.x, 700) && near(onMiddle.y, 670));
  g.grant(0, 1000);
  for (let i = 0; i < 6; i++) g.command(0, { type: 'recruit', unit: 'conscript', party: 0 });
  g.command(0, { type: 'march', party: 0, route: 'r0_0' });
  const events = [];
  let held = 0;
  const fell = until(g, () => {
    if (g.walls.length) {
      wallsHold(g);
      for (const u of unitsOf(g, 0)) {
        assert.ok(!inside(w, u), 'nobody gets in');
        assert.equal(u.arrived, false, 'held at a wall is not the end of the road');
        if (u.tgt === onMiddle) held++;
      }
    }
    return g.zones[1].wall === null;
  }, 150, 1 / 60, events);
  assert.ok(fell < 150, 'a gate fell');
  assert.ok(held > 0, 'they went for the gate on their road');
  assert.ok(ofType(events, 'hit').some((e) => e.target === onMiddle.id && e.building));
  // The gate on the Middle took the blows. The other fell with it, for no bounty of its own.
  assert.deepEqual(ofType(events, 'razed').map((e) => [e.building, e.kind, e.by]), [[onMiddle.id, 'wall', 0], [onLongWay.id, 'wall', 0]]);
  assert.deepEqual(ofType(events, 'bounty'), [{ type: 'bounty', player: 0, amount: 140 * RULES.bountyShare, x: onMiddle.x, y: onMiddle.y }]);
  assert.deepEqual(ofType(events, 'breach'), [{ type: 'breach', zone: 1, owner: 1, by: 0, x: 700, y: 300, r: 370 }]);
  assert.ok(w.dead && onMiddle.dead && onLongWay.dead);
  assert.deepEqual(g.walls, []);
  assert.equal(g.zones[1].wall, null);
  assert.deepEqual([g.players[1].owned.wall, g.players[1].done.wall], [0, 0]);
  assert.equal(g.players[0].stats.razed, 1);
  assert.equal(g.costOf(1, 'wall'), 140);
  // On they go, to the keep.
  const later = run(g, 20);
  assert.ok(ofType(later, 'hit').some((e) => e.target === keepOf(g, 1).id), 'the keep is next');
  assert.ok(unitsOf(g, 0).some((u) => inside(w, u)));
});

test('sent anywhere inside an enemy wall, every common unit ends up at a gate (Keg Runners: see content.test.mjs)', () => {
  // From the east of the middle zone, the far side of the ring from both gates, to its middle.
  // Every one of them: the Veteran and the Mage too, and any common unit added later.
  assert.ok(['veteran', 'mage'].every((key) => UNIT_KEYS.includes(key)));
  for (const key of UNIT_KEYS) {
    const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
    g.zones[2].owner = 1;
    const w = wallUp(g, 1, 2);
    const gates = new Set(w.gates);
    const units = [0, 1].map((i) => spawnUnit(g, 0, key, 1150, 870 + i * 60, { post: { x: 700, y: 900 } }));
    const events = [];
    const took = until(g, () => { wallsHold(g); return events.some((e) => e.type === 'hit' && gates.has(e.target)); }, 60, 1 / 60, events);
    assert.ok(took < 60, `${key}s got to a gate`);
    assert.ok(units.every((u) => u.dead || !inside(w, u)), `${key}s stayed out`);
  }
});

test('the order to hold a spot inside an enemy wall ends at a gate too, and so does a march past the end of its road', () => {
  const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  g.zones[2].owner = 1;
  const w = wallUp(g, 1, 2);
  g.grant(0, 1000);
  for (let i = 0; i < 4; i++) g.command(0, { type: 'recruit', unit: 'conscript', party: 1 });
  assert.ok(g.command(0, { type: 'order', party: 1, x: 760, y: 900 }).ok);
  const events = [];
  const took = until(g, () => { wallsHold(g); return events.some((e) => e.type === 'hit' && w.gates.includes(e.target)); }, 60, 1 / 60, events);
  assert.ok(took < 60);
  assert.ok(unitsOf(g, 0).every((u) => !inside(w, u)));
  // A march whose road ends inside the wall: the end of the road is behind it, so they go for a gate.
  const m = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  m.zones[2].owner = 1;
  const mw = wallUp(m, 1, 2);
  const goal = keepOf(m, 1);
  const ends = [0, 1, 2].map((i) => spawnUnit(m, 0, 'conscript', 1060 + i * 30, 900, { points: [{ x: 1060 + i * 30, y: 900 }, { x: 760, y: 900 }], goal }));
  const out = [];
  until(m, () => { wallsHold(m); return out.some((e) => e.type === 'hit' && mw.gates.includes(e.target)); }, 60, 1 / 60, out);
  assert.ok(ends.every((u) => !inside(mw, u) && (u.tgt === null || u.tgt.kind === 'wall')), 'not the keep, over the wall');
  assert.ok(out.some((e) => e.type === 'hit' && mw.gates.includes(e.target)));
});

test('units inside when a wall goes up may walk about, and out, but not back in, and the zone is not theirs to take', () => {
  const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  g.zones[2].owner = 1;
  const u = statue(g, 0, 'conscript', 650, 900);
  const w = wallUp(g, 1, 2);
  assert.ok(inside(w, u));
  // It stands in the zone, alone, and the gates stand in it too: the zone stays where it is.
  run(g, RULES.captureTime + 1);
  assert.equal(g.zones[2].owner, 1);
  assert.equal(g.zones[2].capture.progress, 0);
  holdAt(g, u, 780, 960);
  run(g, 5, 1 / 60, () => wallsHold(g));
  assert.ok(Math.hypot(u.x - 780, u.y - 960) < 5, 'it walks about inside');
  holdAt(g, u, 1150, 900);
  run(g, 12, 1 / 60, () => wallsHold(g));
  assert.ok(!inside(w, u) && Math.hypot(u.x - 1150, u.y - 900) < 5, 'and out');
  holdAt(g, u, 700, 900);
  run(g, 15, 1 / 60, () => wallsHold(g));
  assert.ok(!inside(w, u), 'but not back in');
  assert.ok(Math.hypot(u.x - w.x, u.y - w.y) < w.r + 5, 'it waits at the ring');
});

test('a melee unit cannot fight over an enemy wall, but a shooter shoots over it', () => {
  for (const [key, over] of [['conscript', false], ['archer', true]]) {
    const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
    g.zones[2].owner = 1;
    const w = wallUp(g, 1, 2);
    // A foe just inside the ring, and ours just outside it, east of the middle, far from either gate.
    const foe = statue(g, 1, 'conscript', w.x + w.r - 20, w.y);
    const ours = tanky(spawnUnit(g, 0, key, w.x + w.r + 20, w.y, { post: { x: w.x + w.r + 20, y: w.y } }));
    const events = run(g, 5);
    assert.equal(ofType(events, 'hit').some((e) => e.target === foe.id), over, key);
    if (over) continue;
    assert.equal(ours.tgt, null, 'it does not pick a fight it cannot reach');
    // One it is fighting outside goes back in: it lets go.
    const runner = statue(g, 1, 'conscript', w.x + w.r + 50, w.y + 20);
    const before = run(g, 2);
    assert.ok(ofType(before, 'hit').some((e) => e.target === runner.id), 'it fights it out here');
    holdAt(g, runner, w.x + w.r - 60, w.y + 20);
    run(g, 2);
    assert.ok(inside(w, runner));
    const after = run(g, 2);
    assert.notEqual(ours.tgt, runner);
    assert.equal(ofType(after, 'hit').filter((e) => e.target === runner.id).length, 0, 'not over the wall');
  }
});

test('a gate that falls takes its wall with it, as does a keep that falls, or a player who is out', () => {
  const g = make({ factions: ['elves', 'elves'], kinds: ['human', 'human'] });
  const w = wallUp(g, 1, 1);
  const [a, b] = gatesOf(g, w);
  const gold = g.players[0].gold;
  damage(g, a, 1e6, smash(0, 0));
  const events = g.takeEvents();
  assert.ok(a.dead && b.dead && w.dead);
  assert.deepEqual(events.filter((e) => e.type === 'razed' || e.type === 'breach' || e.type === 'bounty').map((e) => [e.type, e.building ?? e.zone]),
    [['bounty', undefined], ['razed', a.id], ['razed', b.id], ['breach', 1]]);
  assert.ok(near(g.players[0].gold - gold, 70), 'one bounty, for the first gate');
  run(g, 0.1);
  assert.equal(g.buildingById(a.id), null);
  assert.equal(g.buildingById(b.id), null);
  wallsHold(g);
  assert.equal(g.costOf(1, 'wall'), 140);
  assert.ok(g.command(1, { type: 'wall', zone: 1 }).ok, 'it can go up again');
  // A keep that falls takes its yard's wall with it. A wall elsewhere stands, while its owner is in the game.
  const k = make({ map: FOUR, factions: ['men'], kinds: ['human', 'bot', 'human', 'bot'] });
  const yard = wallUp(k, 0, 0);
  k.zones[4].owner = 0;
  const middle = wallUp(k, 0, 4);
  assert.equal(middle.gates.length, 4, 'four roads into the Crossing');
  damage(k, keepOf(k, 0), 1e6, smash(1, 1));
  const fell = k.takeEvents();
  assert.ok(k.players[0].exiled);
  assert.ok(yard.dead && !middle.dead);
  assert.deepEqual(ofType(fell, 'breach').map((e) => [e.zone, e.owner, e.by]), [[0, 0, null]]);
  assert.deepEqual(ofType(fell, 'bounty').map((e) => e.amount), [RULES.keepBounty], 'no bounty for the gates');
  wallsHold(k);
  // A player who is out loses every wall.
  damage(k, keepOf(k, 2), 1e6, smash(1, 1));
  assert.ok(!k.players[0].alive && middle.dead);
  assert.deepEqual(ofType(k.takeEvents(), 'breach').map((e) => [e.zone, e.owner]), [[4, 0]]);
  assert.deepEqual(k.walls, []);
  assert.ok(k.zones.every((z) => z.wall === null));
  wallsHold(k);
  // With its wall down, a zone can be taken.
  const c = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  c.zones[2].owner = 1;
  const cw = wallUp(c, 1, 2);
  statue(c, 0, 'conscript', 700, 900);
  run(c, RULES.captureTime + 1);
  assert.equal(c.zones[2].owner, 1, 'the gates stand in the zone');
  damage(c, c.buildingById(cw.gates[0]), 1e6, smash(0, 0));
  const took = ofType(run(c, RULES.captureTime + 0.5), 'captured');
  assert.deepEqual(took.map((e) => [e.zone, e.player, e.from]), [[2, 0, 1]]);
  c.grant(0, 1000);
  assert.ok(c.command(0, { type: 'wall', zone: 2 }).ok, 'and walled by its new owner');
});

test('gates are no bar to their own side: friends walk through them, in and out', () => {
  const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  const w = wallUp(g, 1, 1);
  const gate = gatesOf(g, w).find((b) => near(b.x, 700));
  g.grant(1, 1000);
  for (let i = 0; i < 6; i++) g.command(1, { type: 'recruit', unit: 'conscript', party: 0 });
  g.command(1, { type: 'march', party: 0, route: 'r1_0' });
  let through = 0;
  run(g, 15, 1 / 60, () => { for (const u of unitsOf(g, 1)) if (Math.hypot(u.x - gate.x, u.y - gate.y) < gate.radius) through++; });
  assert.ok(through > 0, 'they walk right through the gate');
  assert.equal(unitsOf(g, 1).length, 6);
  assert.ok(unitsOf(g, 1).every((u) => !inside(w, u)), 'and out of the wall');
  assert.equal(gate.hp, gate.maxHp);
  // A post right on a gate is a fine place to stand: told to hold the gate, the first stands in it.
  assert.ok(g.command(1, { type: 'order', party: 0, x: gate.x, y: gate.y }).ok);
  const first = unitsOf(g, 1).find((u) => u.post && Math.hypot(u.post.x - gate.x, u.post.y - gate.y) < 1);
  assert.ok(first, 'a post on the gate itself');
  run(g, 15);
  assert.ok(Math.hypot(first.x - gate.x, first.y - gate.y) < 15, 'and it stands there');
});

test('held on the far side of a wall with one gate, a unit walks all the way round to it', () => {
  // TINY with a dead-end road east from the middle, to a small zone at its end: its wall has one gate.
  const map = structuredClone(TINY);
  map.nodes.east = { x: 1150, y: 900 };
  map.edges.push({ a: 'mid', b: 'east' });
  map.zones.push({ id: 'east', name: 'The Dead End', x: 1150, y: 900, r: 120, owner: 1, spots: [{ x: 1150, y: 800 }, { x: 1150, y: 1000 }] });
  const g = make({ map, factions: ['men', 'men'], kinds: ['human', 'human'] });
  const w = wallUp(g, 1, 3);
  assert.equal(w.gates.length, 1);
  const gate = g.buildingById(w.gates[0]);
  assert.ok(near(gate.x, 1150 - w.r) && near(gate.y, 900), 'where the road comes in from the west');
  // An enemy right across the ring from the gate, told to stand in the middle: the gate is
  // straight through the zone from it, and the only way there is round.
  const foe = tanky(spawnUnit(g, 0, 'conscript', 1150 + w.r + 15, 900, { post: { x: 1150, y: 900 } }));
  const events = [];
  const took = until(g, () => { wallsHold(g); return events.some((e) => e.type === 'hit' && e.target === gate.id); }, 60, 1 / 60, events);
  assert.ok(took < 60, 'it got round to the gate');
  assert.ok(!inside(w, foe));
});
test('a unit that flies goes over walls and buildings alike', () => {
  const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  g.zones[2].owner = 1;
  g.grant(1, 1000);
  assert.ok(g.command(1, { type: 'build', kind: 'mine', spot: 9 }).ok);   // at (860, 900), on the way in
  const w = wallUp(g, 1, 2);
  const mine = g.buildings.find((b) => b.kind === 'mine');
  const walk = (wings) => {
    const u = spawnUnit(g, 0, 'conscript', 1150, 905, { post: { x: 700, y: 905 } });
    u.def = { ...u.def, dmg: 0, traits: wings ? { ...u.def.traits, flies: true } : u.def.traits };
    refreshUnit(g, u);
    assert.equal(u.flies, wings);
    assert.equal(u.fights, false);
    return tanky(u);
  };
  const bird = walk(true), boot = walk(false);
  let overMine = false;
  run(g, 15, 1 / 60, () => {
    wallsHold(g);
    if (Math.hypot(bird.x - mine.x, bird.y - mine.y) < mine.radius) overMine = true;
  });
  assert.ok(overMine, 'it flew over the mine');
  assert.ok(inside(w, bird) && Math.hypot(bird.x - 700, bird.y - 905) < 5, 'and over the wall to its post');
  assert.ok(!inside(w, boot), 'one without wings waits outside');
});

test('a melee unit that flies fights over walls: it picks a foe inside, and follows one that goes in', () => {
  for (const wings of [true, false]) {
    const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
    g.zones[2].owner = 1;
    const w = wallUp(g, 1, 2);
    for (const b of gatesOf(g, w)) b.hp = b.maxHp = 1e9;
    // A foe just inside the ring, east of the middle, far from either gate, and ours outside.
    const foe = statue(g, 1, 'conscript', w.x + w.r - 60, w.y);
    const ours = tanky(spawnUnit(g, 0, 'conscript', w.x + w.r + 40, w.y, { post: { x: w.x + w.r + 40, y: w.y } }));
    ours.def = { ...ours.def, traits: { ...ours.def.traits, flies: wings } };
    refreshUnit(g, ours);
    assert.deepEqual([ours.flies, ours.fights], [wings, true]);
    assert.equal(wallInWay(g, ours, foe), wings ? null : w);
    let gate = false;
    const events = run(g, 5, 1 / 60, () => { if (ours.tgt && ours.tgt.kind === 'wall') gate = true; });
    const hits = ofType(events, 'hit').filter((e) => e.target === foe.id).length;
    assert.equal(hits > 0, wings, wings ? 'over the wall it goes' : 'without wings, not over the wall');
    if (!wings) continue;
    assert.equal(gate, false, 'it never needs a gate');
    // A foe it is fighting outside goes back in: it follows, over the wall.
    kill(g, foe, null, true);
    const runner = statue(g, 1, 'conscript', w.x + w.r + 50, w.y + 120);
    run(g, 3);
    assert.equal(ours.tgt, runner, 'it fights the one outside');
    holdAt(g, runner, w.x + w.r - 80, w.y + 120);
    const after = run(g, 4);
    assert.ok(inside(w, runner));
    assert.equal(ours.tgt, runner, 'it does not let go');
    assert.ok(ofType(after, 'hit').some((e) => e.target === runner.id), 'and hits it in there');
  }
});

test('bots march on a walled keep, knock down a gate, and carry on', async (t) => {
  let maps;
  try { maps = await import('../src/sim/maps.js'); } catch { t.skip('src/sim/maps.js is not there yet'); return; }
  const map = maps.MAPS.desert;
  const g = createGame({ map, seed: 4, difficulty: 'hard', players: [{ faction: 'men', kind: 'human' }, { faction: 'orcs', kind: 'bot' }] });
  const bots = createBots(g);
  const home = g.zones.findIndex((z) => z.home === 0);
  g.grant(0, 1000);
  assert.ok(g.command(0, { type: 'wall', zone: home }).ok);
  const seen = { breach: null, gateHits: 0 };
  const gates = new Set(g.walls[0].gates);
  for (let i = 0; i < 12 * 60 * 30 && g.phase !== 'over' && !seen.breach; i++) {
    g.step(1 / 30);
    bots.step(1 / 30);
    for (const e of g.takeEvents()) {
      if (e.type === 'breach') seen.breach = e;
      if (e.type === 'hit' && gates.has(e.target)) seen.gateHits++;
    }
    if (i % 30 === 0) invariants(g);
  }
  assert.ok(seen.gateHits > 0, 'the bot\'s waves went for a gate');
  assert.ok(seen.breach && seen.breach.by === 1, 'and knocked it down');
  assert.equal(g.lastError, null);
});

test('400 units fighting cost well under 1.5 ms a step with four walls standing', () => {
  const g = make({ map: FOUR, factions: ['men', 'orcs'], kinds: ['human', 'human', 'human', 'human'] });
  // Every yard walled, and the gates too strong to fall while we time it.
  for (const p of g.players) { g.grant(p.id, 1000); assert.ok(g.command(p.id, { type: 'wall', zone: p.id }).ok); }
  run(g, RULES.buildTime + 0.05);
  assert.equal(g.walls.filter((w) => w.built >= 1).length, 4);
  for (const b of g.buildings) if (b.kind === 'wall') b.hp = b.maxHp = 1e9;
  const kinds = ['conscript', 'conscript', 'archer', 'cavalry', 'conscript', 'archer', 'ram', 'catapult'];
  const r = makeRng(3);
  for (let i = 0; i < 100; i++) {
    for (const owner of [0, 1, 2, 3]) {
      const team = g.players[owner].team;
      const route = g.nav.routes[owner][i % g.nav.routes[owner].length];
      const x = 350 + r() * 700, y = team === 0 ? 950 + r() * 250 : 600 + r() * 250;
      tanky(spawnUnit(g, owner, kinds[i % kinds.length], x, y, { points: g.nav.joinRoute(route, { x, y }).points, goal: g.slotKeeps[route.target] }));
    }
  }
  run(g, 2);
  const times = [];
  for (let i = 0; i < 600; i++) {
    const t0 = process.hrtime.bigint();
    g.step(1 / 60);
    times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    g.takeEvents();
  }
  const mean = times.reduce((s, t) => s + t, 0) / times.length;
  const fighting = g.units.filter((u) => u.tgt).length;
  assert.equal(g.units.length, 400);
  assert.equal(g.walls.length, 4);
  assert.ok(fighting > 250, `${fighting} fighting`);
  assert.ok(mean < 1.5, `mean step ${mean.toFixed(3)} ms`);
  wallsHold(g);
  console.log(`# 400 units, ${fighting} fighting, four walls: ${mean.toFixed(3)} ms a step on average`);
});

// ------------------------------------------------------------------------------------------------
// Rounds, the intermission, and upgrades
// ------------------------------------------------------------------------------------------------

test('a round ends, everyone picks a card, and the next round starts', () => {
  const g = make({ factions: ['elves', 'woodland'], options: { roundTime: 10, pickTime: 5 } });
  g.grant(0, 300);
  g.command(0, { type: 'build', kind: 'mine', spot: 0 });
  run(g, 2);
  const mine = g.buildings.find((b) => b.kind === 'mine');
  const events = run(g, 8.02);
  assert.deepEqual(ofType(events, 'round_end'), [{ type: 'round_end', round: 1 }]);
  assert.equal(g.phase, 'intermission');
  assert.equal(g.pickTimeLeft <= 5 && g.pickTimeLeft > 4.9, true);
  const me = g.players[0];
  assert.equal(me.offers.length, 3);
  assert.equal(new Set(me.offers).size, 3, 'no card twice');
  assert.equal(UPGRADES[me.offers[0]].kind, 'unlock', 'card 1 is an unlock');
  assert.equal(UPGRADES[me.offers[2]].kind, 'boost', 'card 3 is a boost');
  assert.equal(me.picked, false);
  // The world stands still.
  const gold = me.gold, built = mine.built, cd = me.action.cooldown, t = g.time;
  const still = run(g, 0.6);
  assert.equal(me.gold, gold);
  assert.equal(mine.built, built);
  assert.equal(me.action.cooldown, cd);
  assert.equal(g.time, t);
  // The bot picked at once.
  assert.equal(g.players[1].picked, true);
  assert.equal(ofType(still, 'pick').length, 1);
  // Commands wait.
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'conscript', party: 0 }), { ok: false, reason: 'phase' });
  assert.deepEqual(g.command(0, { type: 'pick', index: 5 }), { ok: false, reason: 'bad' });
  const choice = me.offers[1];
  assert.deepEqual(g.command(0, { type: 'pick', index: 1 }), { ok: true });
  assert.deepEqual(g.command(0, { type: 'pick', index: 1 }), { ok: false, reason: 'bad' }, 'one pick a round');
  assert.equal(me.upgrades[choice], 1);
  const next = run(g, 0.1);
  assert.deepEqual(ofType(next, 'pick'), [{ type: 'pick', player: 0, upgrade: choice }]);
  assert.deepEqual(ofType(next, 'round_start'), [{ type: 'round_start', round: 2 }]);
  assert.equal(g.phase, 'fight');
  assert.equal(g.round, 2);
  assert.equal(g.roundTimeLeft > 9.8, true);
  assert.equal(me.offers, null);
  assert.deepEqual(g.command(0, { type: 'pick', index: 0 }), { ok: false, reason: 'phase' });
  // A human who does not pick gets the first card when time is up.
  run(g, 10);
  assert.equal(g.phase, 'intermission');
  const first = me.offers[0];
  run(g, 4.9);
  assert.equal(g.phase, 'intermission');
  run(g, 0.2);
  assert.equal(g.phase, 'fight');
  assert.equal(me.upgrades[first], 1);
});

test('the cards: an unlock first while any are left, never a maxed boost', () => {
  const g = make({ factions: ['elves', 'elves'], kinds: ['human', 'human'], options: { rounds: 30, roundTime: 1, pickTime: 1 } });
  for (let i = 0; i < 3; i++) g.applyUpgrade(0, 'b_blades');
  assert.equal(g.applyUpgrade(0, 'b_blades'), false, 'no fourth level');
  let unlocksSeen = 0;
  const opens = (id) => UPGRADES[id].kind === 'unlock' || UPGRADES[id].kind === 'super';
  for (let round = 0; round < 25; round++) {
    g.skipTo('intermission');
    const offers = g.players[0].offers;
    const left = UPGRADE_ORDER.filter((id) => opens(id) && !g.players[0].upgrades[id]);
    assert.ok(!offers.includes('b_blades'));
    assert.equal(new Set(offers).size, offers.length);
    // After round 3, the super is card 1. Before, it is never on offer.
    if (g.round === RULES.superRound) assert.equal(offers[0], 'u_super');
    if (g.round < RULES.superRound) assert.ok(!offers.includes('u_super'));
    if (left.length) assert.ok(opens(offers[0]), `round ${g.round}: ${offers}`);
    else assert.equal(UPGRADES[offers[0]].kind, 'boost');
    if (opens(offers[0])) unlocksSeen++;
    g.command(0, { type: 'pick', index: 0 });
    g.skipTo('fight');
  }
  assert.equal(unlocksSeen, 11, 'every unlock and the super came up, once each');
  for (const key of FACTIONS.elves.unitOrder) assert.ok(g.players[0].unlocked[key], key);
  assert.ok(g.players[0].unlocked.special && g.players[0].unlocked.special2);
  assert.ok(g.players[0].super.unlocked);
});

test('the super card: card 1 after round 3 for people and bots alike, never before, then card 1 every time till taken', () => {
  let again = 0, botsTook = 0, keenTook = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    // A bot that picks on purpose takes it, since bots set off supers. One told it likes the card
    // takes it too.
    const keen = seed % 2 === 0;
    const g = make({ factions: ['orcs', 'dwarves'], kinds: ['human', 'bot'], seed, options: { rounds: 12, roundTime: 1, pickTime: 30 } });
    const bots = createBots(g, { tune: { pickSense: 1, taste: keen ? { u_super: 50 } : null } });
    const both = () => { g.step(1 / 60); bots.step(1 / 60); g.takeEvents(); };
    for (let round = 1; round <= 10; round++) {
      const had = g.players.map((p) => p.super.unlocked);
      while (g.phase === 'fight') both();   // a bot may pick at once, in the step the round ends
      assert.equal(g.round, round);
      for (const p of g.players) {
        if (round < RULES.superRound) assert.ok(!p.offers.includes('u_super'), `seed ${seed}: offered before round ${RULES.superRound}`);
        // From round 3 on, card 1 for anyone without it: the README and the tips promise so.
        if (round >= RULES.superRound && !had[p.id]) assert.equal(p.offers[0], 'u_super', `seed ${seed}: card 1 after round ${round}`);
        if (had[p.id]) assert.ok(!p.offers.includes('u_super'), 'never again once taken');
      }
      // The person always passes it over, and it comes back, every time.
      const me = g.players[0];
      if (round > RULES.superRound && me.offers[0] === 'u_super') again++;
      assert.ok(g.command(0, { type: 'pick', index: me.offers.findIndex((id) => id !== 'u_super') }).ok);
      while (g.phase === 'intermission') both();
    }
    assert.equal(g.players[0].super.unlocked, false);
    if (g.players[1].super.unlocked) { if (keen) keenTook++; else botsTook++; }
    assert.equal(g.lastError, null);
  }
  assert.equal(again, 6 * (10 - RULES.superRound), 'passed over, it came up again after every round');
  assert.equal(botsTook, 3, 'a bot that picks on purpose takes it');
  assert.equal(keenTook, 3, 'a bot that likes it takes it');
  // After round 3 it is card 1, and only card 1: never twice in one hand.
  for (let seed = 1; seed <= 120; seed++) {
    const g = make({ factions: ['elves', 'orcs'], kinds: ['human', 'human'], seed });
    g.skipTo(RULES.superRound + 1);
    for (const p of g.players) assert.deepEqual(p.offers.filter((id) => id === 'u_super'), ['u_super'], `seed ${seed}: ${p.offers}`);
  }
  // A player who already has it (the cheat) is never offered it.
  const h = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  h.unlock(0, 'super');
  h.skipTo(RULES.superRound + 1);
  assert.ok(!h.players[0].offers.includes('u_super'));
  assert.equal(h.players[1].offers[0], 'u_super');
  // Taking it unlocks it, ready after a short wait.
  assert.ok(h.command(1, { type: 'pick', index: 0 }).ok);
  assert.deepEqual([h.players[1].super.unlocked, h.players[1].super.cooldown, h.players[1].upgrades.u_super], [true, RULES.superFirstWait, 1]);
  assert.equal(h.applyUpgrade(1, 'u_super'), false, 'one level');
});

test('unlock cards really unlock', () => {
  const g = make({ factions: ['elves', 'elves'] });
  g.grant(0, 5000);
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'bladedancer', party: 0 }), { ok: false, reason: 'locked' });
  assert.ok(g.applyUpgrade(0, 'u_special1'));
  assert.ok(g.command(0, { type: 'recruit', unit: 'bladedancer', party: 0 }).ok);
  assert.ok(g.applyUpgrade(0, 'u_cavalry'));
  assert.ok(g.command(0, { type: 'recruit', unit: 'cavalry', party: 0 }).ok);
  assert.ok(g.applyUpgrade(0, 'u_building'));
  assert.ok(g.command(0, { type: 'build', kind: 'special', spot: 0 }).ok);
  run(g, 4.1);
  assert.equal(g.buildings.find((b) => b.kind === 'special').built, 1);
  // A special unit marches and fights with its plain stats.
  assert.ok(g.command(0, { type: 'march', party: 0, route: 'r0_0' }).ok);
  run(g, 2);
  assert.ok(g.units.some((u) => u.type === 'bladedancer' && u.job === 'march'));
});

test('boost cards really boost', () => {
  const g = make({ factions: ['elves', 'woodland'] });
  g.grant(0, 3000);
  // Sharper Stuff
  const a = spawnUnit(g, 0, 'archer', 700, 1000, { post: { x: 700, y: 1000 } });
  const d = tanky(spawnUnit(g, 1, 'conscript', 700, 860, { post: { x: 700, y: 860 } }));
  d.fights = false;
  g.applyUpgrade(0, 'b_blades');
  const hits = ofType(run(g, 3), 'hit').filter((e) => e.target === d.id);
  assert.ok(hits.length && hits.every((e) => near(e.dmg, FACTIONS.elves.units.archer.dmg * 1.15)));
  // Thicker Stuff: the ones out now, and the new ones
  const before = a.maxHp;
  g.applyUpgrade(0, 'b_armor');
  assert.ok(near(a.maxHp, before * 1.1));
  assert.ok(near(spawnUnit(g, 0, 'conscript', 300, 1500).maxHp, FACTIONS.elves.units.conscript.hp * 1.1));
  // Faster Boots
  g.applyUpgrade(0, 'b_boots');
  const w = spawnUnit(g, 0, 'conscript', 1100, 1400, { post: { x: 1100, y: 1170 } });
  run(g, 1);
  assert.ok(near(1400 - w.y, FACTIONS.elves.units.conscript.speed * 1.1, 2));
  // Deeper Pockets, Shinier Mines
  g.applyUpgrade(0, 'b_income');
  g.command(0, { type: 'build', kind: 'mine', spot: 0 });
  g.applyUpgrade(0, 'b_mines');
  run(g, 4.1);
  assert.ok(near(g.players[0].income, 4 * 1.25 + 2 * 1.3, 1e-9));
  // Bigger Parties, Quick Thinking, Bulk Discount
  g.applyUpgrade(0, 'b_muster');
  assert.equal(g.players[0].popCap, 55);
  g.applyUpgrade(0, 'b_quick');
  assert.ok(near(g.players[0].action.max, FACTIONS.elves.action.cooldown * 0.75));
  g.applyUpgrade(0, 'b_bulk');
  assert.equal(g.costOf(0, 'archer'), Math.round(30 * 0.9));
  // Better Bricks: more health, all mended
  const keep = keepOf(g, 0);
  damage(g, keep, 500, { from: null, owner: 1, team: 1, kind: 'blast', via: 'blast' });
  g.applyUpgrade(0, 'b_bricks');
  assert.equal(keep.maxHp, 2600 * 1.25);
  assert.equal(keep.hp, keep.maxHp);
  // Taller Towers: farther and harder
  g.applyUpgrade(0, 'b_towers');
  const far = spawnUnit(g, 1, 'conscript', 700, 1640 - 290, { post: { x: 700, y: 1640 - 290 } });
  far.fights = false;
  tanky(far);
  const shots = ofType(run(g, 3), 'hit').filter((e) => e.target === far.id);
  assert.ok(shots.length >= 2, 'reaches farther than 250');
  assert.ok(shots.every((e) => near(e.dmg, 20 * 1.2)));
  // Double Bunks
  const h = make({ factions: ['elves', 'elves'] });
  h.grant(0, 500);
  h.applyUpgrade(0, 'b_bunks');
  h.command(0, { type: 'build', kind: 'barracks', spot: 1 });
  const b = h.buildings.find((x) => x.kind === 'barracks');
  h.command(0, { type: 'assign', building: b.id, mode: 'party', party: 0 });
  const recruits = ofType(run(h, 4 + 9 / 1.3 * 2 + 0.3), 'recruit');
  assert.equal(recruits.length, 2);
  // Sticky Fingers is in the bounty test. The two faction cards only set their level here.
  assert.ok(g.applyUpgrade(0, 's_static'));
  assert.ok(g.applyUpgrade(0, 's_action'));
  assert.equal(g.players[0].upgrades.s_action, 1);
  assert.equal(g.applyUpgrade(0, 's_action'), false);
});

test('the action button checks its cooldown, then starts it', () => {
  const g = make({ factions: ['elves', 'men'] });
  const p = g.players[0];
  assert.ok(p.action.cooldown > 0);
  assert.deepEqual(g.command(0, { type: 'action', x: 700, y: 900 }), { ok: false, reason: 'cooldown' });
  run(g, RULES.actionFirstWait + 0.1);
  assert.equal(p.action.cooldown, 0);
  assert.deepEqual(g.command(0, { type: 'action', x: 700, y: 'x' }), { ok: false, reason: 'bad' });
  assert.deepEqual(g.command(0, { type: 'action', x: 700, y: 900 }), { ok: true });
  assert.equal(p.action.cooldown, p.action.max);
  assert.equal(p.action.max, FACTIONS.elves.action.cooldown);
  assert.equal(p.stats.actions, 1);
  assert.deepEqual(ofType(g.takeEvents(), 'action'), [{ type: 'action', player: 0, id: 'storm', x: 700, y: 900 }]);
  assert.deepEqual(g.command(0, { type: 'action', x: 700, y: 900 }), { ok: false, reason: 'cooldown' });
  run(g, 10);
  assert.ok(near(p.action.cooldown, p.action.max - 10, 0.02));
});

test('the super button needs its card, then checks its cooldown, then starts it', async () => {
  const g = make({ factions: ['elves', 'men'], kinds: ['human', 'human'] });
  const p = g.players[0];
  assert.deepEqual(g.command(0, { type: 'super', x: 700, y: 900 }), { ok: false, reason: 'locked' });
  assert.ok(g.applyUpgrade(0, 'u_super'));
  assert.deepEqual([p.super.unlocked, p.super.cooldown, p.super.max], [true, RULES.superFirstWait, FACTIONS.elves.super.cooldown]);
  assert.deepEqual(g.command(0, { type: 'super', x: 700, y: 900 }), { ok: false, reason: 'cooldown' });
  run(g, RULES.superFirstWait + 0.1);
  assert.equal(p.super.cooldown, 0);
  assert.deepEqual(g.command(0, { type: 'super', x: 700, y: 'x' }), { ok: false, reason: 'bad' });
  g.takeEvents();
  assert.deepEqual(g.command(0, { type: 'super', x: 700, y: 900 }), { ok: true });
  assert.equal(p.super.cooldown, p.super.max);
  assert.equal(p.stats.supers, 1);
  assert.equal(p.stats.actions, 0, 'a super is not the action');
  assert.deepEqual(ofType(g.takeEvents(), 'super'), [{ type: 'super', player: 0, id: 'moonrise', x: 700, y: 900 }]);
  assert.deepEqual(g.command(0, { type: 'super', x: 700, y: 900 }), { ok: false, reason: 'cooldown' });
  // Quick Thinking is for the action alone.
  g.applyUpgrade(0, 'b_quick');
  assert.equal(p.super.max, FACTIONS.elves.super.cooldown);
  run(g, 10);
  assert.ok(near(p.super.cooldown, p.super.max - 10, 0.02));
  // Not in the intermission, and not once out of the game.
  g.unlock(1, 'super');
  g.skipTo('intermission');
  assert.deepEqual(g.command(1, { type: 'super', x: 700, y: 900 }), { ok: false, reason: 'phase' });
  g.skipTo('fight');
  damage(g, keepOf(g, 1), 1e7, { from: null, owner: 0, team: 0, kind: 'blast', via: 'blast', x: 0, y: 0 });
  assert.deepEqual(g.command(1, { type: 'super', x: 700, y: 900 }), { ok: false, reason: 'phase' }, 'the game is over');
  const k = make({ map: FOUR, factions: ['men', 'men', 'men', 'men'], kinds: ['human', 'human', 'human', 'human'] });
  k.unlock(1, 'super');
  damage(k, keepOf(k, 1), 1e7, { from: null, owner: 0, team: 0, kind: 'blast', via: 'blast', x: 0, y: 0 });
  assert.ok(k.players[1].exiled, 'on a friend\'s couch');
  assert.ok(k.command(1, { type: 'super', x: 700, y: 900 }).ok, 'a super works from a friend\'s couch');
  // Out of a three-way game that goes on without them.
  const snow = (await import('../src/sim/maps.js')).MAPS.snow;
  const s = make({ map: snow, factions: ['men', 'orcs', 'elves'], kinds: ['human', 'human', 'human'] });
  s.unlock(1, 'super');
  damage(s, keepOf(s, 1), 1e7, { from: null, owner: 0, team: 0, kind: 'blast', via: 'blast', x: 0, y: 0 });
  assert.equal(s.phase, 'fight');
  assert.deepEqual(s.command(1, { type: 'super', x: 700, y: 900 }), { ok: false, reason: 'dead' });
  // The cheat for tests unlocks it ready to go, with everything else.
  const c = make({ factions: ['woodland', 'men'] });
  c.unlock(0, 'all');
  assert.deepEqual([c.players[0].super.unlocked, c.players[0].super.cooldown], [true, 0]);
  for (const key of ['veteran', 'mage', 'special', 'special2', 'wall']) assert.ok(c.players[0].unlocked[key], key);
});

// ------------------------------------------------------------------------------------------------
// Keeps, exile, elimination, and the end
// ------------------------------------------------------------------------------------------------

const blast = (owner, team) => ({ from: null, owner, team, kind: 'blast', via: 'blast', x: 0, y: 0 });

test('a party at the end of its route lays siege to the keep there, and the last keep standing wins', () => {
  const g = make({ factions: ['men', 'men'] });
  g.grant(0, 1000);
  g.unlock(0, 'ram');
  for (let i = 0; i < 4; i++) g.command(0, { type: 'recruit', unit: 'ram', party: 0 });
  g.command(0, { type: 'march', party: 0, route: 'r0_0' });
  const keep = keepOf(g, 1);
  const events = [];
  const took = until(g, () => g.phase === 'over', 150, 1 / 60, events);
  events.push(...g.takeEvents());
  assert.ok(took < 150, 'the keep fell');
  assert.ok(ofType(events, 'hit').some((e) => e.target === keep.id && near(e.dmg, 55 * RULES.keep.vsSiege)), 'a keep\'s thick walls take half a ram\'s blow');
  assert.deepEqual(ofType(events, 'razed').find((e) => e.kind === 'keep'), { type: 'razed', building: keep.id, owner: 1, kind: 'keep', x: 700, y: 160, by: 0 });
  assert.deepEqual(ofType(events, 'eliminated'), [{ type: 'eliminated', player: 1 }]);
  assert.deepEqual(ofType(events, 'over'), [{ type: 'over', winner: 0, kind: 'conquest' }]);
  assert.deepEqual(g.outcome, { kind: 'conquest', team: 0 });
  assert.equal(g.winner, 0);
  assert.equal(g.players[1].alive, false);
  assert.equal(g.players[1].keep, null);
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'conscript', party: 0 }), { ok: false, reason: 'phase' });
  assert.ok(g.units.every((u) => u.owner === 0 && u.cheering));
  const t = g.time;
  run(g, 1);
  assert.equal(g.time, t, 'the world stands still');
});

test('a keep falls with an ally standing: exile, a couch, and less money', () => {
  const g = make({ map: FOUR, factions: ['elves', 'men', 'woodland', 'men'], kinds: ['human', 'bot', 'human', 'bot'] });
  assert.deepEqual(validateMap(FOUR), []);
  g.grant(0, 2000);
  // Player 0 has a tower at home, a mine in the middle zone, and units out.
  g.command(0, { type: 'build', kind: 'tower', spot: 0 });
  spawnUnit(g, 0, 'conscript', 700, 900, { post: { x: 700, y: 900 } });
  run(g, 5.5);
  assert.equal(g.zones[4].owner, 0);
  g.command(0, { type: 'build', kind: 'mine', spot: 8 });
  run(g, 4.2);
  for (let i = 0; i < 3; i++) g.command(0, { type: 'recruit', unit: 'conscript', party: 1 });
  g.takeEvents();
  const keep0 = keepOf(g, 0);
  const tower = g.buildings.find((b) => b.kind === 'tower' && b.owner === 0);
  damage(g, keep0, 1e6, blast(1, 1));
  const events = g.takeEvents();
  const p = g.players[0];
  assert.ok(keep0.dead && tower.dead, 'the home zone fell with the keep');
  assert.ok(g.buildings.some((b) => b.kind === 'mine' && b.owner === 0 && !b.dead), 'the mine in the middle stands');
  assert.deepEqual(ofType(events, 'exiled'), [{ type: 'exiled', player: 0, host: 2 }]);
  assert.equal(ofType(events, 'eliminated').length, 0);
  assert.ok(p.alive && p.exiled);
  assert.equal(p.keep, null);
  assert.equal(p.home, keepOf(g, 2).id);
  assert.equal(g.zones[0].home, null);
  assert.equal(g.zones[0].owner, null);
  assert.equal(unitsOf(g, 0).length, 1, 'it keeps its units');
  assert.equal(g.phase, 'fight');
  assert.deepEqual(ofType(events, 'bounty'), [{ type: 'bounty', player: 1, amount: RULES.keepBounty, x: 350, y: 1650 }], 'one bounty, for the keep');
  run(g, 1);
  assert.ok(near(p.income, 4 * 0.6 + 2, 1e-9));
  // Its parties come out of the friend's gate.
  assert.deepEqual(g.routesFor(0).map((r) => r.slot), g.routesFor(2).map((r) => r.slot));
  assert.ok(g.command(0, { type: 'march', party: 1, route: g.routesFor(0)[0].id }).ok);
  const out = ofType(run(g, 1.5), 'spawn');
  assert.equal(out.length, 3);
  for (const e of out) assert.ok(Math.hypot(e.x - 1050, e.y - 1500) < 40);
  // It can still build, but only in zones it owns.
  assert.ok(g.canBuild(0, 9));
  assert.ok(!g.canBuild(0, 0));
  // The friend's keep falls too: the team is out.
  damage(g, keepOf(g, 2), 1e6, blast(3, 1));
  const end = g.takeEvents();
  assert.deepEqual(ofType(end, 'eliminated').map((e) => e.player).sort(), [0, 2]);
  assert.deepEqual(ofType(end, 'over'), [{ type: 'over', winner: 1, kind: 'conquest' }]);
  assert.ok(!g.players[0].alive && !g.players[2].alive);
  assert.equal(g.units.filter((u) => !u.dead && (u.owner === 0 || u.owner === 2)).length, 0);
  assert.equal(g.buildings.filter((b) => !b.dead && (b.owner === 0 || b.owner === 2)).length, 0);
  assert.equal(g.zones[4].owner, null, 'their zones go neutral');
  assert.deepEqual(g.outcome, { kind: 'conquest', team: 1 });
});

test('an exile whose host keep falls moves on to the next friend', async (t) => {
  let maps;
  try { maps = await import('../src/sim/maps.js'); } catch { t.skip('src/sim/maps.js is not there yet'); return; }
  const map = maps.MAPS.volcano;
  const team0 = map.slots.map((s, i) => (s.team === 0 ? i : -1)).filter((i) => i >= 0);
  const enemy = map.slots.findIndex((s) => s.team !== 0);
  assert.equal(team0.length, 3);
  const g = createGame({ map, seed: 1, players: map.slots.map((s) => ({ faction: 'men', kind: s.kind })) });
  const keepAt = (i) => keepOf(g, i);
  const byDistance = (from, list) => [...list].sort((a, b) => Math.hypot(keepAt(a).x - keepAt(from).x, keepAt(a).y - keepAt(from).y) - Math.hypot(keepAt(b).x - keepAt(from).x, keepAt(b).y - keepAt(from).y));
  const [first, ...rest] = team0;
  const host = byDistance(first, rest)[0];
  const last = rest.find((i) => i !== host);
  damage(g, keepAt(first), 1e6, blast(enemy, map.slots[enemy].team));
  assert.equal(g.players[first].home, keepAt(host).id);
  g.takeEvents();
  damage(g, keepAt(host), 1e6, blast(enemy, map.slots[enemy].team));
  const moved = ofType(g.takeEvents(), 'exiled');
  assert.deepEqual(moved.map((e) => [e.player, e.host]).sort(), [[first, last], [host, last]].sort());
  assert.equal(g.players[first].home, keepAt(last).id);
  assert.equal(g.players[host].home, keepAt(last).id);
  assert.ok(g.players.every((p) => p.alive));
  assert.equal(g.phase, 'fight');
  damage(g, keepAt(last), 1e6, blast(enemy, map.slots[enemy].team));
  assert.deepEqual(ofType(g.takeEvents(), 'eliminated').map((e) => e.player).sort(), [...team0].sort());
  assert.deepEqual(g.outcome, { kind: 'conquest', team: map.slots[enemy].team });
});

test('a march whose keep falls goes on to the nearest enemy keep still standing', () => {
  const g = make({ map: FOUR, factions: ['men'], kinds: ['human', 'bot', 'human', 'bot'] });
  g.grant(0, 500);
  for (let i = 0; i < 3; i++) g.command(0, { type: 'recruit', unit: 'conscript', party: 0 });
  const route = g.routesFor(0).find((r) => r.target === 1);
  g.command(0, { type: 'march', party: 0, route: route.id });
  run(g, 4);
  damage(g, keepOf(g, 1), 1e6, blast(2, 0));
  assert.ok(g.players[1].exiled);
  run(g, 1);
  const goal = keepOf(g, 3);
  for (const u of unitsOf(g, 0)) assert.equal(u.goal, goal);
  assert.ok(g.routesFor(0).every((r) => r.target === 3), 'no routes to a fallen keep');
  assert.deepEqual(g.targetsFor(0), [3]);
});

test('when the keep a party is at falls, the whole party goes on to the same keep', async (t) => {
  let maps;
  try { maps = await import('../src/sim/maps.js'); } catch { t.skip('src/sim/maps.js is not there yet'); return; }
  const map = maps.MAPS.volcano;
  const g = createGame({ map, seed: 3, players: map.slots.map(() => ({ faction: 'men', kind: 'human' })) });
  // The top middle keep stands between two others. A party is spread out in front of its gate.
  const keep = keepOf(g, 4), gate = g.nav.nodes.get(map.slots[4].node);
  const party = [];
  for (let i = 0; i < 12; i++) {
    const x = gate.x - 165 + i * 30, y = gate.y + 40;
    party.push(spawnUnit(g, 1, 'conscript', x, y, { party: 1, points: [{ x, y }, { x: gate.x, y: gate.y }], goal: keep }));
  }
  damage(g, keep, 1e6, blast(1, 0));
  run(g, 1, 1 / 30);
  const goals = new Set(party.map((u) => u.goal && u.goal.owner));
  assert.equal(goals.size, 1, `the party split up for keeps ${[...goals]}`);
  assert.ok(!party[0].goal.dead);
});

test('a barracks whose target keep falls points at the next one at once', () => {
  const g = make({ map: FOUR, factions: ['men'], kinds: ['human', 'bot', 'human', 'bot'] });
  g.grant(0, 500);
  assert.ok(g.command(0, { type: 'build', kind: 'barracks', spot: 1 }).ok);
  const b = g.buildings.find((x) => x.kind === 'barracks');
  assert.deepEqual(b.assign, { mode: 'route', target: 1 });
  run(g, 5);
  damage(g, keepOf(g, 1), 1e6, blast(2, 0));
  assert.deepEqual(b.assign, { mode: 'route', target: 3 });
  const gate = FOUR.nodes.b3;
  assert.ok(Math.hypot(b.path.at(-1).x - gate.x, b.path.at(-1).y - gate.y) < 2, 'its route line ends at the new gate');
});

test('a keep falls with no ally standing: out of the game', () => {
  const g = make();
  g.grant(1, 1000);
  g.command(1, { type: 'build', kind: 'tower', spot: 4 });
  for (let i = 0; i < 3; i++) g.command(1, { type: 'recruit', unit: 'conscript', party: 0 });
  g.command(1, { type: 'march', party: 0, route: 'r1_0' });
  run(g, 2);
  g.takeEvents();
  damage(g, keepOf(g, 1), 1e6, blast(0, 0));
  const events = g.takeEvents();
  assert.deepEqual(ofType(events, 'eliminated'), [{ type: 'eliminated', player: 1 }]);
  assert.ok(ofType(events, 'death').every((e) => e.retired && e.by === null), 'they all go home');
  assert.equal(unitsOf(g, 1).filter((u) => !u.dead).length, 0);
  assert.equal(g.players[1].parties.every((q) => q.reserve.length === 0), true);
  assert.deepEqual(g.outcome, { kind: 'conquest', team: 0 });
  assert.equal(g.players[1].stats.lost, 0, 'going home is not losing');
});

test('after the last round the team with the healthiest keeps wins, or it is a draw', () => {
  const g = make({ options: { rounds: 1, roundTime: 5 } });
  damage(g, keepOf(g, 0), 100, blast(1, 1));
  const events = run(g, 5.1);
  assert.deepEqual(ofType(events, 'round_end'), [{ type: 'round_end', round: 1 }]);
  assert.deepEqual(ofType(events, 'over'), [{ type: 'over', winner: 1, kind: 'time' }]);
  assert.deepEqual(g.outcome, { kind: 'time', team: 1 });
  assert.equal(g.phase, 'over');
  assert.equal(g.players[0].offers, null);
  const tie = make({ options: { rounds: 1, roundTime: 5 } });
  run(tie, 5.1);
  assert.deepEqual(tie.outcome, { kind: 'draw', team: null });
  assert.equal(tie.winner, null);
  // Sums count: two keeps at 60% beat one at full.
  const four = make({ map: FOUR, factions: ['men'], kinds: ['human', 'bot', 'human', 'bot'], options: { rounds: 1, roundTime: 2 } });
  damage(four, keepOf(four, 0), 2600 * 0.4, blast(1, 1));
  damage(four, keepOf(four, 2), 2600 * 0.4, blast(1, 1));
  damage(four, keepOf(four, 3), 1e6, blast(0, 0));
  run(four, 2.1);
  assert.deepEqual(four.outcome, { kind: 'time', team: 0 });
});

test('alerts tell a player something of theirs is in trouble, but not too often', () => {
  const g = make();
  const foe = spawnUnit(g, 1, 'conscript', 700, 1480);
  const events = run(g, 8);
  const alerts = ofType(events, 'alert').filter((e) => e.player === 0);
  assert.ok(alerts.some((e) => e.kind === 'keep'));
  const keepAlerts = alerts.filter((e) => e.kind === 'keep');
  assert.ok(keepAlerts.length <= 2, `${keepAlerts.length} keep alerts in 8 seconds`);
  assert.ok(foe);
});

// ------------------------------------------------------------------------------------------------
// Events, commands, determinism, and stability
// ------------------------------------------------------------------------------------------------

test('events carry what the spec says', () => {
  const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  g.grant(0, 2000);
  g.unlock(0, 'all');
  g.command(0, { type: 'build', kind: 'barracks', spot: 1 });
  g.command(0, { type: 'recruit', unit: 'archer', party: 0 });
  g.command(0, { type: 'recruit', unit: 'conscript', party: 0 });
  g.command(0, { type: 'march', party: 0, route: 'r0_0' });
  g.command(0, { type: 'recruit', unit: 'conscript', party: 1 });
  g.command(0, { type: 'order', party: 1, x: 700, y: 1200 });
  g.command(0, { type: 'build', kind: 'tower', spot: 4 });
  const events = [...g.takeEvents(), ...run(g, 30)];
  const shape = {
    spawn: ['unit', 'owner', 'x', 'y'],
    attack: ['owner', 'kind', 'x', 'y'],
    hit: ['x', 'y', 'kind', 'target', 'building', 'dmg'],
    death: ['unit', 'owner', 'faction', 'unitType', 'x', 'y', 'by'],
    build: ['building', 'owner', 'kind', 'x', 'y'],
    built: ['building', 'owner', 'kind', 'x', 'y'],
    recruit: ['player', 'party', 'unit'],
    march: ['player', 'party', 'route', 'x', 'y'],
    order: ['player', 'party', 'x', 'y'],
    denied: ['player', 'reason'],
    alert: ['player', 'kind', 'x', 'y'],
  };
  for (const [type, keys] of Object.entries(shape)) {
    const list = ofType(events, type);
    assert.ok(list.length > 0, `some ${type} events`);
    for (const e of list) for (const k of keys) assert.ok(k in e, `${type} has ${k}`);
  }
  assert.ok(ofType(events, 'attack').every((e) => 'unit' in e || 'building' in e));
  assert.deepEqual(ofType(events, 'denied')[0], { type: 'denied', player: 0, reason: 'spot' });
  // A super: who, which, and where.
  assert.ok(g.command(0, { type: 'super', x: 700, y: 1200 }).ok);
  assert.deepEqual(ofType(g.takeEvents(), 'super'), [{ type: 'super', player: 0, id: 'lunch', x: 700, y: 1200 }]);
  // Bots are not told off.
  const b = make();
  b.command(1, { type: 'recruit', unit: 'dragon', party: 0 });
  assert.equal(ofType(b.takeEvents(), 'denied').length, 0);
});

test('a level or faction called "constructor" or "toString" is not a real one', () => {
  for (const name of ['constructor', 'toString', 'hasOwnProperty']) {
    const g = createGame({ map: TINY, seed: 1, difficulty: name, players: [{ faction: 'men', kind: 'human' }, { faction: 'orcs', kind: 'bot' }] });
    assert.equal(g.difficulty, 'normal');
    assert.equal(g.players[1].difficulty, 'normal');
    run(g, 1);
    assert.ok(Number.isFinite(g.players[1].gold), `the bot has ${g.players[1].gold} gold`);
    assert.throws(() => createGame({ map: TINY, players: [{ faction: name }, { faction: 'men' }] }), /There is no faction called/);
  }
});

test('a bad command is refused, never thrown', () => {
  const g = make();
  const junk = [
    null, undefined, 7, 'march', {}, { type: 'fly' }, { type: '__proto__' }, { type: 'constructor' },
    { type: 'build' }, { type: 'build', kind: 'castle', spot: 0 }, { type: 'build', kind: 'tower', spot: -1 }, { type: 'build', kind: 'tower', spot: 1.5 },
    { type: 'build', kind: '__proto__', spot: 0 }, { type: 'recruit' }, { type: 'recruit', unit: 'conscript' }, { type: 'recruit', unit: 'toString', party: 0 },
    { type: 'recruit', unit: {}, party: 0 }, { type: 'march', party: 0 }, { type: 'march', party: 'B', route: 'r0_0' },
    { type: 'order', party: 0 }, { type: 'order', party: 0, x: Infinity, y: 0 }, { type: 'order', party: 9, x: 1, y: 1 },
    { type: 'assign' }, { type: 'assign', building: 99999, mode: 'route', target: 1 }, { type: 'assign', building: null, mode: 'party', party: 0 },
    { type: 'action' }, { type: 'action', x: null, y: 2 }, { type: 'pick' },
    { type: 'wall' }, { type: 'wall', zone: -1 }, { type: 'wall', zone: '__proto__' }, { type: 'wall', zone: 0.5 },
    { type: 'super' }, { type: 'super', x: 1 }, { type: 'super', x: NaN, y: 1 }, { type: 'super', x: '1', y: 1 },
    { type: 'build', kind: 'special3', spot: 0 },
  ];
  for (const cmd of junk) {
    const res = g.command(0, cmd);
    assert.equal(res.ok, false, JSON.stringify(cmd));
    assert.ok(['bad', 'phase', 'cooldown'].includes(res.reason), `${JSON.stringify(cmd)} gave ${res.reason}`);
  }
  for (const who of [-1, 2, 99, 'x', null, 1.5]) assert.deepEqual(g.command(who, { type: 'recruit', unit: 'conscript', party: 0 }), { ok: false, reason: 'bad' });
  assert.equal(g.lastError, null, 'nothing was thrown inside');
  assert.doesNotThrow(() => { g.step(NaN); g.step(-1); g.step(0); g.step(Infinity); });
  invariants(g);
});

test('same seed and same commands give the same game', () => {
  const play = (seed) => {
    const g = make({ map: FOUR, factions: ['elves', 'orcs', 'men', 'dwarves'], seed, kinds: ['human', 'bot', 'human', 'bot'], options: { roundTime: 20, pickTime: 3 } });
    playRandomly(g, makeRng(99), 60, 1 / 60, null, { rate: 3 });
    return snapshot(g);
  };
  const a = play(5), b = play(5), c = play(6);
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('the same scene plays out alike at 1/60 and at 1/30', () => {
  const scene = (dt) => {
    const g = make({ factions: ['men', 'men'] });
    g.grant(0, 1000);
    g.grant(1, 1000);
    for (let i = 0; i < 8; i++) {
      g.command(0, { type: 'recruit', unit: i % 3 ? 'conscript' : 'archer', party: 0 });
      g.command(1, { type: 'recruit', unit: 'conscript', party: 0 });
    }
    // One more Militia on one side, so the fight has a clear winner to compare. Eight against eight
    // became a coin toss when archers got better (harm 9 to 12, cost 35 to 30).
    g.command(1, { type: 'recruit', unit: 'conscript', party: 0 });
    g.command(0, { type: 'march', party: 0, route: 'r0_0' });
    g.command(1, { type: 'march', party: 0, route: 'r1_0' });
    let met = null;
    run(g, 40, dt, () => { if (met === null && g.units.some((u) => u.tgt && u.tgt.type !== undefined)) met = g.time; });
    invariants(g);
    return { met, left: [unitsOf(g, 0).length, unitsOf(g, 1).length], y: unitsOf(g, 0).map((u) => u.y) };
  };
  const fine = scene(1 / 60), coarse = scene(1 / 30);
  assert.ok(near(fine.met, coarse.met, 0.5), `they meet at ${fine.met} and ${coarse.met}`);
  assert.equal(fine.left[0] > fine.left[1], coarse.left[0] > coarse.left[1], 'the same side wins');
  // Walking to a post lands in the same place either way.
  const walk = (dt) => {
    const g = make();
    const u = spawnUnit(g, 0, 'conscript', 700, 1450, { post: { x: 300, y: 900 } });
    run(g, 20, dt);
    return [u.x, u.y];
  };
  const [x1, y1] = walk(1 / 60), [x2, y2] = walk(1 / 30);
  assert.ok(Math.hypot(x1 - x2, y1 - y2) < 4);
});

test('400 units fighting cost well under 1.5 ms a step', () => {
  const g = make({ factions: ['men', 'orcs'] });
  const kinds = ['conscript', 'conscript', 'archer', 'cavalry', 'conscript', 'archer', 'ram', 'catapult'];
  const routes = [g.nav.routes[0][0], g.nav.routes[1][0]];
  const r = makeRng(3);
  for (let i = 0; i < 200; i++) {
    for (const owner of [0, 1]) {
      const x = 450 + r() * 500, y = owner === 0 ? 1000 + r() * 200 : 600 + r() * 200;
      tanky(spawnUnit(g, owner, kinds[i % kinds.length], x, y, { points: g.nav.joinRoute(routes[owner], { x, y }).points, goal: g.slotKeeps[1 - owner] }));
    }
  }
  run(g, 2);
  const times = [];
  for (let i = 0; i < 600; i++) {
    const t0 = process.hrtime.bigint();
    g.step(1 / 60);
    times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    g.takeEvents();
  }
  const mean = times.reduce((s, t) => s + t, 0) / times.length;
  const fighting = g.units.filter((u) => u.tgt).length;
  assert.equal(g.units.length, 400);
  assert.ok(fighting > 250, `${fighting} fighting`);
  assert.ok(mean < 1.5, `mean step ${mean.toFixed(3)} ms`);
  console.log(`# 400 units, ${fighting} fighting: ${mean.toFixed(3)} ms a step on average`);
});

test('ten minutes of random play at 1/30 keeps every promise', () => {
  const dt = 1 / 30;
  let left = 600, seed = 1, games = 0;
  const r = makeRng(2024);
  while (left > 0) {
    const n = FACTION_ORDER.length;
    const g = make({ factions: [FACTION_ORDER[seed % n], FACTION_ORDER[(seed * 5 + 1) % n]], seed, kinds: ['human', 'bot'] });
    const before = g.time;
    playRandomly(g, r, left, dt, invariants);
    invariants(g);
    left -= Math.max(30, g.time - before);
    seed++;
    games++;
  }
  assert.ok(games >= 1);
});

test('every real map starts, and plays a while without trouble', async (t) => {
  let maps;
  try {
    maps = await import('../src/sim/maps.js');
  } catch {
    t.skip('src/sim/maps.js is not there yet');
    return;
  }
  let seat = 0;   // the factions go round, map after map, so all of them play
  for (const id of maps.MAP_ORDER) {
    const map = maps.MAPS[id];
    const g = createGame({
      map, seed: 3,
      players: map.slots.map((s) => ({ faction: FACTION_ORDER[seat++ % FACTION_ORDER.length], kind: s.kind })),
    });
    assert.equal(g.players.length, map.slots.length, id);
    for (const p of g.players) assert.ok(g.routesFor(p.id).length > 0, `${id}: player ${p.id} has a route`);
    playRandomly(g, makeRng(id.length), 90, 1 / 30, invariants, { rate: 2 });
    invariants(g);
  }
});

// ------------------------------------------------------------------------------------------------
// Bot levels: pay, keeps, and the couch
// ------------------------------------------------------------------------------------------------

test('a bot earns a set share of what it digs, however rich the person against it gets', () => {
  // Normal and hard used to earn more against a person who got rich. Players did not like it.
  for (const level of ['normal', 'hard']) {
    const L = DIFFICULTY[level];
    const g = make({ factions: ['men', 'men'], difficulty: level });   // seat 0 a person, seat 1 the bot
    run(g, 0.1);
    assert.ok(near(g.players[1].income, 4 * L.income), `${level}: against a person earning 4, its share`);
    // The person digs three mines and puts up a barracks: the bot earns no more for it.
    g.grant(0, 5000);
    for (const s of [0, 1, 2]) assert.ok(g.command(0, { type: 'build', kind: 'mine', spot: s }).ok);
    assert.ok(g.command(0, { type: 'build', kind: 'barracks', spot: 3 }).ok);
    run(g, 6);
    assert.equal(g.players[0].done.mine, 3);
    assert.equal(g.players[0].done.barracks, 1);
    assert.ok(near(g.players[0].income, 10));
    assert.ok(near(g.players[1].income, 4 * L.income), `${level}: ${g.players[1].income}`);
    // Its own mine pays it the same share.
    g.grant(1, 500);
    assert.ok(g.command(1, { type: 'build', kind: 'mine', spot: g.zones[1].spots[0] }).ok);
    run(g, 6);
    assert.equal(g.players[1].done.mine, 1);
    assert.ok(near(g.players[1].income, 6 * L.income), `${level}: its own mine`);
  }
  // Bots against bots: what the level earns against bots, however rich the other bot is.
  const N = DIFFICULTY.normal;
  const bb = make({ factions: ['men', 'men'], kinds: ['bot', 'bot'] });
  bb.grant(0, 5000);
  for (const s of [0, 1, 2, 3]) bb.command(0, { type: 'build', kind: 'mine', spot: s });
  run(bb, 6);
  assert.equal(bb.players[0].done.mine, 4);
  assert.ok(near(bb.players[1].income, 4 * N.bots.income), 'a rich bot does not make another bot richer');
});

test('a big crowd waiting at home, or parked by the gate, does not change what a bot earns', () => {
  for (const level of ['normal', 'hard']) {
    const L = DIFFICULTY[level];
    const g = make({ factions: ['men', 'men'], difficulty: level });
    g.grant(0, 2000);
    for (let i = 0; i < 24; i++) assert.ok(g.command(0, { type: 'recruit', unit: 'conscript', party: i < 12 ? 1 : 2 }).ok);
    run(g, 0.1);
    assert.equal(g.players[0].pop, 24, `${level}: 24 waiting off the map`);
    assert.ok(near(g.players[1].income, 4 * L.income), `${level}: a crowd at home`);
    const home = keepOf(g, 0);
    for (const party of [1, 2]) assert.ok(g.command(0, { type: 'order', party, x: home.x, y: home.y - 300 }).ok);
    run(g, 12);
    assert.equal(g.players[0].parties[1].reserve.length, 0, 'they are all out of the gate');
    assert.ok(near(g.players[1].income, 4 * L.income), `${level}: a crowd parked by the gate`);
  }
});

test('an easy bot has a smaller keep that shoots softer, and a keep takes half from siege', () => {
  const E = DIFFICULTY.easy;
  const g = make({ factions: ['men', 'men'], difficulty: 'easy' });
  const person = keepOf(g, 0), bot = keepOf(g, 1);
  assert.equal(person.maxHp, RULES.keep.hp);
  assert.ok(near(bot.maxHp, RULES.keep.hp * E.keepHp) && near(bot.hp, bot.maxHp));
  const u = tanky(spawnUnit(g, 0, 'conscript', 700, 330, { post: { x: 700, y: 330 } }));
  const hits = ofType(run(g, 3), 'hit').filter((e) => e.target === u.id);
  assert.ok(hits.length > 0 && hits.every((e) => near(e.dmg, RULES.keep.dmg * E.keepDmg)), 'the easy keep shoots softer');
  // Thick walls: a ram does half its harm to a keep, and all of it to anything else.
  const h = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  h.unlock(0, 'ram');
  const ram = tanky(spawnUnit(h, 0, 'ram', 700, 330, { post: { x: 700, y: 330 } }));
  const ev = ofType(run(h, 6), 'hit').filter((e) => e.target === keepOf(h, 1).id);
  assert.ok(ram && ev.length > 0 && ev.every((e) => near(e.dmg, FACTIONS.men.units.ram.dmg * RULES.keep.vsSiege)));
});

test('a tower shoots back at a far shooter hurting it, but not at a catapult doing its job', () => {
  const g = make({ factions: ['elves', 'men'], kinds: ['human', 'human'] });
  g.grant(1, 1000);
  assert.ok(g.command(1, { type: 'build', kind: 'tower', spot: g.zones[1].spots[0] }).ok);
  run(g, 4.5);
  const tower = g.buildings.find((b) => b.kind === 'tower');
  g.unlock(0, 'all');
  // A Longshot with Keen Eyes outranges the tower: it stands 300 from the tower's edge.
  const far = { x: tower.x, y: tower.y + tower.radius + 300 };
  const ls = tanky(spawnUnit(g, 0, 'longshot', far.x, far.y, { post: far }));
  const ev = run(g, 8);
  assert.ok(ofType(ev, 'hit').some((e) => e.target === tower.id), 'the Longshot hurts the tower');
  assert.ok(ofType(ev, 'hit').some((e) => e.target === ls.id), 'and the tower shoots back');
  // A catapult just as far is left alone.
  ls.dead = true; ls.hp = 0;
  const cat = tanky(spawnUnit(g, 0, 'catapult', far.x + 20, far.y, { post: { x: far.x + 20, y: far.y } }));
  run(g, 1);
  const ev2 = run(g, 10);
  assert.ok(ofType(ev2, 'hit').some((e) => e.target === tower.id), 'the catapult hurts the tower');
  assert.ok(!ofType(ev2, 'hit').some((e) => e.target === cat.id), 'and is not shot');
});

test('the couch: on a team map with two people on a side, levels earn and play their couch way', () => {
  const g = make({ map: FOUR, factions: ['men'], kinds: ['human', 'bot', 'human', 'bot'] });
  assert.ok([0, 1, 2, 3].every((id) => g.onCouch(id)));
  // A level that earns differently on the couch (none does now, but the rules allow it).
  const level = DIFFICULTY.normal;
  const had = level.couch;
  level.couch = { income: 0.45 };   // below its usual share, so the test can tell
  try {
    run(g, 0.1);
    assert.ok(near(g.players[1].income, 4 * 0.45));
  } finally {
    if (had === undefined) delete level.couch; else level.couch = had;
  }
  const solo = make({ factions: ['men', 'men'] });
  assert.ok(!solo.onCouch(1), 'one against one is not the couch');
  const bots = make({ map: FOUR, factions: ['men'], kinds: ['bot'] });
  assert.ok(!bots.onCouch(1), 'nor is a game of bots');
  // One person with a bot friend is not the couch either: a child alone meets the usual easy.
  const lone = make({ map: FOUR, factions: ['men'], kinds: ['human', 'bot', 'bot', 'bot'] });
  assert.ok([0, 1, 2, 3].every((id) => !lone.onCouch(id)), 'one person with bot friends is not the couch');
  run(lone, 0.1);
  assert.ok(near(lone.players[1].income, 4 * DIFFICULTY.normal.income));
});

test('Frenzy hastes friends\' units too', () => {
  const g = make({ map: FOUR, factions: ['orcs', 'men', 'men', 'men'], kinds: ['human', 'bot', 'human', 'bot'] });
  const mine = spawnUnit(g, 0, 'conscript', 350, 1400, { post: { x: 350, y: 1400 } });
  const friend = spawnUnit(g, 2, 'conscript', 1050, 1400, { post: { x: 1050, y: 1400 } });
  const foe = spawnUnit(g, 1, 'conscript', 350, 400, { post: { x: 350, y: 400 } });
  g.players[0].action.cooldown = 0;
  assert.ok(g.command(0, { type: 'action', x: 350, y: 1400 }).ok);
  assert.ok(mine.status.haste > 0 && friend.status.haste > 0);
  assert.equal(foe.status.haste, 0);
});
