// Tests for the special rules: every special unit's trait, the Veteran and the Mage, every special
// building (both of each faction's), the nine static abilities, the nine actions, and their
// "stronger" cards, the nine supers, and how they all meet a wall, a dungeon, and the land. Then long
// soaks of random play on the real maps with everything unlocked, terrain effects and all, and a look
// at how fast a big crowd of specials runs.
// Run with: node --test test/content.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, spawnUnit, damage, kill, raze, addStatus, splash, refreshMods, refreshUnit, holdAt, speedOf } from '../src/sim/game.js';
import { RULES, FACTIONS, FACTION_ORDER, BUILD_KINDS, DIFFICULTY, UPGRADES } from '../src/sim/config.js';
import { makeRng } from '../src/sim/rng.js';
import { TINY, TINY_DEN, LONG } from './helpers/tinymap.mjs';
import { dungeonsHold, insidePop } from './helpers/dungeons.mjs';
import { effectsHold, intoHomes, HAZARD_HITS } from './helpers/effects.mjs';
import { placesFor } from '../src/sim/effects.js';

// ------------------------------------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------------------------------------

const near = (a, b, slack = 1e-6) => Math.abs(a - b) <= slack;
const ofType = (events, type) => events.filter((e) => e.type === type);
const hitsOn = (events, thing) => events.filter((e) => e.type === 'hit' && e.target === thing.id);

function make({ factions = ['men', 'men'], kinds = ['human', 'bot'], map = TINY, seed = 7, options = {} } = {}) {
  const g = createGame({
    map, seed, options,
    players: map.slots.map((s, i) => ({ faction: factions[i % factions.length], kind: kinds[i % kinds.length] })),
  });
  for (const p of g.players) g.unlock(p.id, 'all');
  return g;
}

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

// A unit that stands still at (x, y), never fights, and does not fall over.
// refreshMods() works `fights` out afresh (from def.dmg) for every unit of a player whose numbers
// change, so a dummy gets a harmless copy of its def rather than a flag that would not stick.
function dummy(g, owner, key, x, y) {
  const u = spawnUnit(g, owner, key, x, y, { post: { x, y } });
  u.def = { ...u.def, dmg: 0 };
  u.fights = false;
  u.maxHp = u.hp = 1e7;
  return u;
}

// A unit that stands at (x, y) and fights what comes near.
const guard = (g, owner, key, x, y) => spawnUnit(g, owner, key, x, y, { post: { x, y } });

const blast = (owner, team) => ({ from: null, owner, team, kind: 'blast', via: 'blast', x: 0, y: 0 });

// Builds a finished building of a kind on a spot. Waits out the build time.
function buildNow(g, owner, kind, spot) {
  g.grant(owner, 1000);
  const res = g.command(owner, { type: 'build', kind, spot });
  assert.ok(res.ok, `build ${kind}: ${res.reason}`);
  const b = g.buildings.find((x) => x.spot === spot && !x.dead);
  run(g, RULES.buildTime + 0.05);
  assert.equal(b.built, 1);
  g.takeEvents();
  return b;
}

// Lets the action go off now, rather than after the first wait.
const ready = (g, id) => { g.players[id].action.cooldown = 0; };
const act = (g, id, x, y) => { ready(g, id); return g.command(id, { type: 'action', x, y }); };
// The super, likewise (make() has unlocked it).
const zap = (g, id, x, y) => { g.players[id].super.cooldown = 0; return g.command(id, { type: 'super', x, y }); };

// Counts the game's draws from its rng from now on (count()), and gives out numbers loaded into it
// (load(...)) before its own.
function drawsOf(g) {
  const real = g.rng, queue = [];
  let n = 0;
  const rng = () => { n++; return queue.length ? queue.shift() : real(); };
  g.rng = Object.assign(rng, { range: real.range, int: real.int, pick: real.pick, chance: real.chance, shuffle: real.shuffle });
  return { count: () => n, load: (...values) => queue.push(...values) };
}

// A 2 against 2 field, to check that actions never hurt an ally.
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

// TINY's spots: 0 and 1 are in player 0's yard at (500, 1560) and (900, 1560). 4 is in player 1's
// yard at (500, 240). Player 0's keep is at (700, 1640) and shoots 250 out; player 1's is at (700, 160).

// ------------------------------------------------------------------------------------------------
// Static abilities
// ------------------------------------------------------------------------------------------------

test('Keen Eyes: elf archers, Longshots, and towers shoot farther, but not the keep', () => {
  const g = make({ factions: ['elves', 'men'] });
  const archer = guard(g, 0, 'archer', 300, 1000);
  const longshot = guard(g, 0, 'longshot', 340, 1000);
  const human = guard(g, 1, 'archer', 300, 600);
  assert.ok(near(archer.range, 180 * 1.2));
  assert.ok(near(archer.notice, 180 * 1.2 + RULES.noticeRanged));
  assert.ok(near(longshot.range, 320 * 1.2));
  assert.equal(human.range, 180, 'other factions are not keen');
  assert.equal(guard(g, 0, 'bladedancer', 380, 1000).range, 0);
  // A tower reaches 230 x 1.2 = 276. The keep still reaches 250. Both from their middles.
  const tower = buildNow(g, 0, 'tower', 1);
  const far = dummy(g, 1, 'conscript', 900, 1560 - 260 - 12);
  const byKeep = dummy(g, 1, 'conscript', 700 - 260 - 12, 1640);
  const events = run(g, 3);
  assert.ok(hitsOn(events, far).some((e) => near(e.dmg, 18)), 'the tower reaches 260');
  assert.equal(hitsOn(events, byKeep).length, 0, 'the keep does not');
  assert.equal(tower.target, far.id);
  // Keener Eyes: 35%.
  g.applyUpgrade(0, 's_static');
  assert.ok(near(archer.range, 180 * 1.35));
  assert.ok(near(longshot.range, 320 * 1.35));
  assert.ok(near(guard(g, 0, 'archer', 420, 1000).range, 180 * 1.35), 'new ones too');
});

test('fog: Keen Eyes and Taller Towers still carry an elf\'s shots farther, and the fog cuts them all alike', () => {
  const F = RULES.effects.fog;
  const g = make({ map: { ...LONG, effect: 'fog' }, factions: ['elves', 'men'], kinds: ['human', 'human'] });
  g.applyUpgrade(0, 'b_towers');
  const archer = guard(g, 0, 'archer', 700, 2000);
  const longshot = guard(g, 0, 'longshot', 740, 2000);
  const man = guard(g, 1, 'archer', 700, 1200);
  // An elf tower in the middle reaches 230 x 1.2 (Keen Eyes) x 1.2 (Taller Towers) from its middle,
  // and a foe stands a little past where it will reach in the fog.
  g.zones[2].owner = 0;
  const tower = buildNow(g, 0, 'tower', g.spotNear(860, 1600, 5));
  const fogged = 230 * 1.2 * 1.2 * F.range;
  const at = (k, a) => [tower.x + Math.sin(a) * (12 + fogged * k), tower.y - Math.cos(a) * (12 + fogged * k)];
  const far = dummy(g, 1, 'conscript', ...at(1.03, 0.5));
  const shot = (u, seconds) => hitsOn(run(g, seconds), u).length > 0;
  assert.ok(shot(far, 2), 'in reach before the fog');
  // The fog comes: everything shoots 0.6 as far, on top of the rest.
  run(g, g.effect.next - g.time + 0.05);
  assert.ok(g.fog > 0);
  assert.ok(near(archer.range, 180 * 1.2 * F.range) && near(longshot.range, 320 * 1.2 * F.range) && near(man.range, 180 * F.range));
  assert.ok(near(archer.notice, archer.range + RULES.noticeRanged));
  run(g, 1);   // the arrows already on their way land
  assert.ok(!shot(far, 3), 'just out of reach in the fog');
  const foe = dummy(g, 1, 'conscript', ...at(0.97, -0.5));
  assert.ok(shot(foe, 2), 'and one just in reach is shot');
  // Keener Eyes, taken in the fog: farther, and still foggy.
  g.applyUpgrade(0, 's_static');
  assert.ok(near(archer.range, 180 * 1.35 * F.range));
  run(g, g.fog + 0.1);
  assert.equal(g.fog, 0);
  assert.ok(near(archer.range, 180 * 1.35) && near(man.range, 180));
  kill(g, foe);
  run(g, 0.5);
  assert.ok(shot(far, 2), 'in reach once it lifts');
  invariants(g);
});

test('Deep Veins: dwarf mines dig more, and stack with Shinier Mines', () => {
  const g = make({ factions: ['dwarves', 'elves'] });
  const st = FACTIONS.dwarves.static;
  buildNow(g, 0, 'mine', 0);
  run(g, 0.1);
  assert.ok(near(g.players[0].income, 4 + 2 * (1 + st.mine)));
  g.applyUpgrade(0, 's_static');
  run(g, 0.1);
  assert.ok(near(g.players[0].income, 4 + 2 * (1 + st.strongMine)));
  g.applyUpgrade(0, 'b_mines');
  run(g, 0.1);
  assert.ok(near(g.players[0].income, 4 + 2 * (1 + st.strongMine + 0.3)));
  // Only the dwarves have veins.
  assert.equal(g.players[1].mods.mine, 1, 'elves have no veins');
  // The elves are a normal bot, facing a person who digs a lot: it still earns just its share.
  assert.ok(near(g.players[1].income, 4 * DIFFICULTY.normal.income), 'a normal bot earns no more against a richer person');
});

test('Drill Sergeant: Militia cost less, and barracks train faster', () => {
  const g = make({ factions: ['men', 'elves'] });
  assert.equal(g.costOf(0, 'conscript'), 20);
  assert.equal(g.costOf(0, 'archer'), 30, 'only the Militia');
  assert.equal(g.costOf(1, 'conscript'), 25);
  g.grant(0, 500);
  g.command(0, { type: 'build', kind: 'barracks', spot: 1 });
  const b = g.buildings.find((x) => x.kind === 'barracks');
  const times = [], seen = new Set();
  run(g, 4 + 9 / 1.25 * 2 + 0.5, 1 / 60, () => {
    for (const u of g.units) if (u.source === b.id && !seen.has(u.id)) { seen.add(u.id); times.push(g.time); }
  });
  assert.equal(times.length, 2);
  assert.ok(near(times[0], 4 + 9 / 1.25, 0.1), `first at ${times[0]}`);
  assert.ok(near(times[1] - times[0], 9 / 1.25, 0.1));
  g.applyUpgrade(0, 's_static');
  assert.equal(g.costOf(0, 'conscript'), Math.round(25 * 0.65));
  assert.ok(near(g.players[0].mods.trainSpeed, 1.4));
});

test('Horde: orc units cost less, and there is room for more', () => {
  const g = make({ factions: ['orcs', 'elves'] });
  const p = g.players[0];
  assert.equal(g.costOf(0, 'conscript'), Math.round(25 * 0.95));
  assert.equal(g.costOf(0, 'ogre'), Math.round(160 * 0.95));
  assert.equal(g.costOf(0, 'tower'), 150, 'buildings cost the same');
  assert.equal(p.popCap, 54);
  assert.equal(g.players[1].popCap, 50);
  // Hog Riders are pop 2, so three reserves of them hold more than the cap.
  g.grant(0, 5000);
  g.unlock(0, 'cavalry');
  for (let i = 0; i < 12; i++) g.command(0, { type: 'recruit', unit: 'cavalry', party: 0 });
  for (let i = 0; i < 12; i++) g.command(0, { type: 'recruit', unit: 'cavalry', party: 1 });
  assert.equal(p.pop, 48);
  for (let i = 0; i < 3; i++) assert.ok(g.command(0, { type: 'recruit', unit: 'cavalry', party: 2 }).ok, `recruit up to pop ${50 + 2 * i}`);
  assert.equal(p.pop, 54);
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'conscript', party: 2 }), { ok: false, reason: 'pop' });
  g.applyUpgrade(0, 's_static');
  assert.equal(p.popCap, 58);
  assert.equal(g.costOf(0, 'conscript'), Math.round(25 * 0.85));
  g.applyUpgrade(0, 'b_bulk');
  assert.equal(g.costOf(0, 'archer'), Math.round(30 * 0.85 * 0.9));
});

test('Regrowth: woodland units that have not fought for 4 seconds mend', () => {
  const g = make({ factions: ['woodland', 'elves'] });
  const u = guard(g, 0, 'conscript', 700, 1000);
  const other = guard(g, 1, 'conscript', 300, 700);
  const max = u.maxHp;
  damage(g, u, 50, blast(1, 1));
  damage(g, other, 50, blast(0, 0));
  run(g, 3.9);
  assert.ok(near(u.hp, max - 50), 'not yet');
  run(g, 2.1);
  assert.ok(near(u.hp, max - 50 + max * 0.04 * 2, 0.6), `mended to ${u.hp}`);
  assert.ok(near(other.hp, other.maxHp - 50), 'elves do not regrow');
  // Hurt again: the clock starts over. Stronger: 8% a second.
  g.applyUpgrade(0, 's_static');
  damage(g, u, 30, blast(1, 1));
  const before = u.hp;
  run(g, 3.9);
  assert.ok(near(u.hp, before));
  run(g, 1.1);
  assert.ok(near(u.hp, Math.min(max, before + max * 0.08 * 1), 0.6), `mended to ${u.hp}`);
  run(g, 30);
  assert.ok(near(u.hp, max), 'never past full');
});

test('Unstable: a fallen elemental bursts, hurting enemies near it and nobody else', () => {
  const g = make({ factions: ['elementals', 'men'] });
  const e = dummy(g, 0, 'conscript', 700, 1000);
  const close = dummy(g, 1, 'conscript', 740, 1000);    // edge 28 away
  const edge = dummy(g, 1, 'conscript', 700, 1000 + 75); // edge 63 away
  const friend = dummy(g, 0, 'conscript', 660, 1000);
  e.hp = e.maxHp = 50;
  damage(g, e, 100, blast(1, 1));
  let events = g.takeEvents();
  assert.deepEqual(ofType(events, 'boom'), [{ type: 'boom', x: 700, y: 1000, r: 50, kind: 'burst' }]);
  const st = FACTIONS.elementals.static;
  assert.deepEqual(hitsOn(events, close).map((h) => [h.dmg, h.kind]), [[st.dmg, 'burst']]);
  assert.equal(hitsOn(events, edge).length, 0);
  assert.equal(hitsOn(events, friend).length, 0);
  // Going home is not falling: no burst.
  const quiet = dummy(g, 0, 'conscript', 700, 1200);
  kill(g, quiet, null, true);
  assert.equal(ofType(g.takeEvents(), 'boom').length, 0);
  // Very Unstable: harder, and within 65.
  g.applyUpgrade(0, 's_static');
  const e2 = dummy(g, 0, 'conscript', 700, 1000);
  kill(g, e2, 1);
  events = g.takeEvents();
  assert.equal(ofType(events, 'boom')[0].r, st.strongRadius);
  assert.deepEqual(hitsOn(events, edge).map((h) => h.dmg), [st.strongDmg]);
  assert.ok(st.strongDmg > st.dmg && st.strongRadius > st.radius);
});

test('Unstable bursts set each other off, one after another, without a pile-up', () => {
  const g = make({ factions: ['elementals', 'elementals'] });
  const line = [];
  for (let i = 0; i < 40; i++) {
    const u = dummy(g, i % 2, 'conscript', 200 + i * 25, 1000);
    u.maxHp = u.hp = 1;
    line.push(u);
  }
  assert.doesNotThrow(() => kill(g, line[0], 1));
  const events = g.takeEvents();
  assert.ok(line.every((u) => u.dead), 'the whole line went off');
  assert.equal(ofType(events, 'boom').length, 40);
  assert.equal(g.bursting, false);
});

test('Orange Teeth: nutria units do 25% more harm to buildings, and no more to units', () => {
  const g = make({ factions: ['nutria', 'men'] });
  const st = FACTIONS.nutria.static;
  const tower = buildNow(g, 1, 'tower', 4);
  tower.hp = tower.maxHp = 1e6;
  const hand = guard(g, 0, 'conscript', 300, 1000);
  const militia = guard(g, 1, 'conscript', 1100, 1000);
  const foe = dummy(g, 1, 'conscript', 300, 700);
  const blow = (from) => ({ from, owner: from.owner, team: from.team, kind: 'melee', via: 'melee', x: 0, y: 0 });
  assert.ok(near(damage(g, tower, 10, blow(hand)), 10 * 0.5 * (1 + st.buildings)));
  assert.ok(near(damage(g, foe, 10, blow(hand)), 10), 'units take the usual');
  assert.ok(near(damage(g, tower, 10, { ...blast(0, 0) }), 10), 'an action or an area is not a unit');
  assert.equal(g.players[1].mods.buildingDmg, 1, 'only the nutria have teeth');
  const mine = buildNow(g, 0, 'mine', 0);
  assert.ok(near(damage(g, mine, 10, blow(militia)), 10 * 0.5));
  // Oranger Teeth: 45%.
  g.applyUpgrade(0, 's_static');
  assert.ok(near(damage(g, tower, 10, blow(hand)), 10 * 0.5 * (1 + st.strongBuildings)));
  assert.equal(st.strongBuildings, 0.45);
});

test('Midnight Snack: werewolves get back 25% of the harm their blows do, never from shots, and never past full health', () => {
  const g = make({ factions: ['werewolves', 'men'] });
  const st = FACTIONS.werewolves.static;
  const wolf = guard(g, 0, 'conscript', 300, 1000);
  const militia = guard(g, 1, 'conscript', 1100, 1000);
  const foe = dummy(g, 1, 'conscript', 300, 700);
  const blow = (from, via = 'melee') => ({ from, owner: from.owner, team: from.team, kind: via, via, x: 0, y: 0 });
  wolf.hp = wolf.maxHp - 50;
  damage(g, foe, 20, blow(wolf));
  assert.ok(near(wolf.hp, wolf.maxHp - 50 + 20 * st.share), `got back ${wolf.hp - (wolf.maxHp - 50)}`);
  // A shot, a blast, or a burn gives nothing back.
  for (const via of ['shot', 'siege', 'magic']) damage(g, foe, 20, blow(wolf, via));
  assert.ok(near(wolf.hp, wolf.maxHp - 50 + 20 * st.share));
  // Only the harm the target had left counts.
  const small = dummy(g, 1, 'conscript', 500, 700);
  small.hp = 4;
  damage(g, small, 20, blow(wolf));
  assert.ok(small.dead);
  assert.ok(near(wolf.hp, wolf.maxHp - 50 + 24 * st.share));
  // A blow on a building is a snack too.
  const tower = buildNow(g, 1, 'tower', 4);
  const before = wolf.hp;
  damage(g, tower, 20, blow(wolf));
  assert.ok(near(wolf.hp, before + 20 * 0.5 * st.share));
  // Never past full.
  wolf.hp = wolf.maxHp - 1;
  damage(g, foe, 20, blow(wolf));
  assert.equal(wolf.hp, wolf.maxHp);
  // Men get nothing back.
  militia.hp = militia.maxHp - 50;
  damage(g, dummy(g, 0, 'conscript', 1100, 700), 20, blow(militia));
  assert.equal(militia.hp, militia.maxHp - 50);
  // Second Helpings: 25%.
  g.applyUpgrade(0, 's_static');
  wolf.hp = wolf.maxHp - 50;
  damage(g, foe, 20, blow(wolf));
  assert.ok(near(wolf.hp, wolf.maxHp - 50 + 20 * st.strongShare));
  // In a real fight, a Scruff that is hurt mends as it bites.
  const h = make({ factions: ['werewolves', 'men'] });
  const scruff = guard(h, 0, 'conscript', 700, 1000);
  scruff.hp = scruff.maxHp / 2;
  dummy(h, 1, 'conscript', 700, 975);
  const events = run(h, 3);
  assert.ok(scruff.hp > scruff.maxHp / 2 && ofType(events, 'heal').some((e) => e.target === scruff.id));
});

test('Hard to Believe: about 12% of blows and shots go right through mythical units, one draw a blow, never blasts, and nobody else draws', () => {
  const g = make({ factions: ['mythical', 'men'] });
  const st = FACTIONS.mythical.static;
  const gnome = dummy(g, 0, 'conscript', 700, 1000);
  const draws = drawsOf(g);
  let through = 0;
  for (let i = 0; i < 2000; i++) {
    const via = ['melee', 'shot', 'siege', 'magic'][i % 4];
    if (damage(g, gnome, 10, { from: null, owner: 1, team: 1, kind: 'x', via }) === 0) through++;
  }
  assert.ok(near(through / 2000, st.chance, 0.025), `through ${through} of 2000`);
  assert.equal(draws.count(), 2000, 'one draw a blow');
  const events = g.takeEvents();
  assert.equal(ofType(events, 'dodge').length, through, 'each one a dodge, for the pictures');
  assert.deepEqual(Object.keys(ofType(events, 'dodge')[0]).sort(), ['type', 'unit', 'x', 'y']);
  // Blasts, burns, bees, and roots are too big or too small: no draw, no dodge.
  for (const via of ['blast', 'burn', 'sting', 'root']) assert.equal(damage(g, gnome, 10, { from: null, owner: 1, team: 1, kind: via, via }), 10);
  assert.equal(draws.count(), 2000);
  // It holds while stunned, too: there is nothing there to stun.
  gnome.status.stun = 5;
  draws.load(st.chance / 2);
  assert.equal(damage(g, gnome, 10, { from: null, owner: 1, team: 1, kind: 'melee', via: 'melee' }), 0);
  // Nobody else draws for it.
  const militia = dummy(g, 1, 'conscript', 300, 700);
  const before = draws.count();
  for (let i = 0; i < 100; i++) damage(g, militia, 1, { from: null, owner: 0, team: 0, kind: 'melee', via: 'melee' });
  assert.equal(draws.count(), before);
  // Even Harder to Believe: 20%.
  draws.load((st.chance + st.strongChance) / 2);
  assert.equal(damage(g, gnome, 10, { from: null, owner: 1, team: 1, kind: 'shot', via: 'shot' }), 10);
  g.applyUpgrade(0, 's_static');
  draws.load((st.chance + st.strongChance) / 2);
  assert.equal(damage(g, gnome, 10, { from: null, owner: 1, team: 1, kind: 'shot', via: 'shot' }), 0);
});

// ------------------------------------------------------------------------------------------------
// Actions
// ------------------------------------------------------------------------------------------------

test('Arrow Storm: arrows on a circle, every half second, for 4 seconds', () => {
  const g = make({ factions: ['elves', 'men'] });
  const foe = dummy(g, 1, 'conscript', 700, 900);
  const outside = dummy(g, 1, 'conscript', 700, 900 + 130 + 12 + 6);
  const friend = dummy(g, 0, 'conscript', 730, 900);
  assert.deepEqual(act(g, 0, 700, 900), { ok: true });
  assert.equal(g.areas.length, 1);
  assert.deepEqual([g.areas[0].kind, g.areas[0].r, g.areas[0].duration, g.areas[0].owner, g.areas[0].team], ['storm', 130, 4, 0, 0]);
  const events = run(g, 4.3);
  const hits = hitsOn(events, foe);
  assert.equal(hits.length, 8);
  assert.ok(hits.every((h) => near(h.dmg, 9) && h.kind === 'arrow'));
  assert.equal(hitsOn(events, outside).length, 0);
  assert.equal(hitsOn(events, friend).length, 0);
  assert.equal(g.areas.length, 0);
  // Buildings take a quarter. Longer Storm: 6 seconds.
  const h = make({ factions: ['elves', 'men'] });
  const tower = buildNow(h, 1, 'tower', 4);
  h.applyUpgrade(0, 's_action');
  act(h, 0, 500, 240);
  assert.equal(h.areas[0].duration, 6);
  const later = hitsOn(run(h, 6.3), tower);
  assert.equal(later.length, 12);
  assert.ok(later.every((e) => near(e.dmg, 9 / 4)));
});

test('Earthshaker: harm and a stun for enemies in the circle, and more for buildings', () => {
  const g = make({ factions: ['dwarves', 'men'] });
  const foe = dummy(g, 1, 'conscript', 500, 400);
  const outside = dummy(g, 1, 'conscript', 500, 400 + 140 + 12 + 6);
  const friend = dummy(g, 0, 'conscript', 530, 400);
  const tower = buildNow(g, 1, 'tower', 4); // at 500, 240: its edge is 120 away
  g.takeEvents();
  assert.ok(act(g, 0, 500, 400).ok);
  const events = g.takeEvents();
  assert.deepEqual(ofType(events, 'boom'), [{ type: 'boom', x: 500, y: 400, r: 140, kind: 'quake' }]);
  assert.deepEqual(hitsOn(events, foe).map((e) => [e.dmg, e.kind]), [[30, 'quake']]);
  assert.deepEqual(hitsOn(events, tower).map((e) => e.dmg), [120]);
  assert.equal(foe.status.stun, 3);
  assert.equal(outside.status.stun, 0);
  assert.equal(friend.status.stun, 0);
  assert.equal(friend.hp, friend.maxHp);
  assert.equal(g.areas[0].kind, 'quake');
  // Bigger Stamp: 4.5 seconds, and 200 to buildings.
  g.applyUpgrade(0, 's_action');
  assert.ok(act(g, 0, 500, 400).ok);
  const again = g.takeEvents();
  assert.equal(foe.status.stun, 4.5);
  assert.deepEqual(hitsOn(again, tower).map((e) => e.dmg), [200]);
});

test('Call to Arms: Militia turn up at the cursor, near something you own, and go home after 30 seconds', () => {
  const g = make({ factions: ['men', 'dwarves'] });
  const p = g.players[0];
  // The keep is at (700, 1640), radius 80. 350 from its edge is y = 1210.
  assert.deepEqual(act(g, 0, 700, 600), { ok: false, reason: 'range' });
  assert.deepEqual(act(g, 0, 700, 1200), { ok: false, reason: 'range' });
  assert.equal(p.action.cooldown, 0, 'a refusal does not start the cooldown');
  assert.equal(p.action.reach, 350);
  g.takeEvents();
  assert.deepEqual(act(g, 0, 700, 1220), { ok: true });
  const events = [...g.takeEvents(), ...run(g, 3)];
  const call = FACTIONS.men.action;
  const spawns = ofType(events, 'spawn');
  assert.equal(spawns.length, call.count);
  const militia = spawns.map((e) => g.unitById(e.unit));
  for (const u of militia) {
    assert.equal(u.type, 'conscript');
    assert.equal(u.party, null);
    assert.equal(u.source, null);
    assert.ok(u.life > 26 && u.life <= 30);
    assert.ok(Math.hypot(u.x - 700, u.y - 1220) < 70, `at the spot: ${u.x.toFixed(0)},${u.y.toFixed(0)}`);
  }
  assert.equal(p.pop, 0, 'they take no room');
  const area = g.areas.find((a) => a.kind === 'call');
  assert.ok(area && area.owner === 0);
  // Near one of your units counts too.
  const scout = guard(g, 0, 'conscript', 300, 500);
  assert.deepEqual(act(g, 0, 300, 160), { ok: true });
  // Time is up: they go home, not beaten.
  const later = run(g, 28);
  const gone = ofType(later, 'death').filter((e) => militia.some((u) => u.id === e.unit));
  assert.equal(gone.length, call.count);
  assert.ok(gone.every((e) => e.retired && e.by === null));
  assert.ok(!g.areas.includes(area), 'the flag comes down');
  assert.equal(p.stats.lost, 0);
  assert.ok(scout);
  // Louder Call: three more.
  g.applyUpgrade(0, 's_action');
  g.takeEvents();
  act(g, 0, 700, 1250);
  assert.equal(ofType(g.takeEvents(), 'spawn').length, call.strongCount);
  assert.equal(call.strongCount, call.count + 3);
});

test('Frenzy: every one of your units goes fast, wherever it is', () => {
  const g = make({ factions: ['orcs', 'men'] });
  const mine = [guard(g, 0, 'conscript', 300, 300), guard(g, 0, 'ogre', 1000, 1500), dummy(g, 0, 'archer', 700, 900)];
  const theirs = guard(g, 1, 'conscript', 200, 1000);
  assert.ok(act(g, 0, 10, 10).ok, 'the cursor does not matter');
  for (const u of mine) assert.equal(u.status.haste, 7);
  assert.equal(theirs.status.haste, 0);
  g.applyUpgrade(0, 's_action');
  act(g, 0, 10, 10);
  assert.equal(mine[0].status.haste, 10);
  assert.equal(g.players[0].action.radius, 0);
});

test('Tangle: roots hold and squeeze enemies in the circle, and anyone who walks in, and they hit softer', () => {
  const g = make({ factions: ['woodland', 'men'] });
  const t = FACTIONS.woodland.action;
  const foe = dummy(g, 1, 'conscript', 700, 900);
  const friend = dummy(g, 0, 'conscript', 740, 900);
  assert.ok(act(g, 0, 700, 900).ok);
  assert.equal(foe.status.root, 4);
  assert.equal(foe.status.weak, 4);
  assert.equal(friend.status.root, 0);
  const area = g.areas[0];
  assert.deepEqual([area.kind, area.r, area.duration], ['tangle', 140, 4]);
  const squeezed = run(g, 2);
  const pinches = hitsOn(squeezed, foe);
  assert.ok(pinches.length >= 3 && pinches.every((e) => e.kind === 'tangle' && near(e.dmg, t.squeeze * t.tick)), 'the roots squeeze');
  assert.equal(hitsOn(squeezed, friend).length, 0);
  const late = spawnUnit(g, 1, 'conscript', 700, 1100, { post: { x: 700, y: 900 } });
  late.fights = false;
  run(g, 1);
  assert.ok(late.status.root > 0.5 && late.status.root <= 1.05, `walked in and stuck: ${late.status.root}`);
  assert.ok(Math.hypot(late.x - 700, late.y - 900) > 100, 'it stopped at the edge');
  run(g, 1.2);
  assert.equal(g.areas.length, 0);
  assert.equal(late.status.root, 0);
  // Longer Tangle: 6 seconds.
  g.applyUpgrade(0, 's_action');
  act(g, 0, 700, 900);
  assert.equal(foe.status.root, 6);
});

test('Meteor: a moment later, a big hit, hardest in the middle and harder on buildings', () => {
  const g = make({ factions: ['elementals', 'men'] });
  const middle = dummy(g, 1, 'conscript', 500, 400);
  const rim = dummy(g, 1, 'conscript', 500, 400 + 100);    // edge 88 out of 110
  const friend = dummy(g, 0, 'conscript', 540, 400);
  const tower = buildNow(g, 1, 'tower', 4);                // edge 120 out: out of reach
  assert.ok(act(g, 0, 500, 400).ok);
  const area = g.areas[0];
  assert.deepEqual([area.kind, area.r, area.timeLeft], ['meteor', 110, 1.5]);
  const early = run(g, 1.4);
  assert.equal(ofType(early, 'hit').filter((e) => e.target === middle.id).length, 0, 'not yet');
  const events = run(g, 0.2);
  assert.deepEqual(ofType(events, 'boom'), [{ type: 'boom', x: 500, y: 400, r: 110, kind: 'meteor' }]);
  const m = FACTIONS.elementals.action;
  assert.ok(near(hitsOn(events, middle)[0].dmg, m.dmg));
  assert.ok(near(hitsOn(events, rim)[0].dmg, m.dmg - (m.dmg - m.edgeDmg) * (88 / 110), 0.01));
  assert.equal(hitsOn(events, friend).length, 0);
  assert.equal(hitsOn(events, tower).length, 0);
  assert.equal(g.areas.length, 0);
  // Bigger Meteor: radius 150, so the tower is in it, and takes half again.
  g.applyUpgrade(0, 's_action');
  assert.equal(g.players[0].action.radius, 150);
  act(g, 0, 500, 400);
  const big = run(g, 1.6);
  const onTower = hitsOn(big, tower)[0];
  assert.ok(near(onTower.dmg, (m.dmg - (m.dmg - m.edgeDmg) * (120 / 150)) * 1.5, 0.01));
});

test('Nutria Swarm: wild nutria pop up at the cursor, anywhere at all, bite what is near, take no room, and wander off after 10 seconds', () => {
  const g = make({ factions: ['nutria', 'men'] });
  const p = g.players[0];
  const a = FACTIONS.nutria.action;
  // Far from anything of theirs: a swarm needs nobody to shout to.
  const foe = dummy(g, 1, 'conscript', 700, 780);
  g.takeEvents();
  assert.deepEqual(act(g, 0, 700, 800), { ok: true });
  const events = [...g.takeEvents(), ...run(g, 3)];
  const spawns = ofType(events, 'spawn');
  assert.equal(spawns.length, a.count);
  const swarm = spawns.map((e) => g.unitById(e.unit));
  for (const u of swarm) {
    assert.equal(u.type, 'nutria');
    assert.equal(u.party, null);
    assert.equal(u.source, null);
    assert.ok(u.life > 6 && u.life <= a.life);
    assert.ok(Math.hypot(u.x - 700, u.y - 800) < 90, `at the spot: ${u.x.toFixed(0)},${u.y.toFixed(0)}`);
  }
  assert.ok(hitsOn(events, foe).length > 0, 'they bite');
  assert.equal(p.pop, 0, 'they take no room');
  const area = g.areas.find((x) => x.kind === 'swarm');
  assert.ok(area && area.owner === 0 && area.x === 700 && area.y === 800);
  // Time is up: they wander off, not beaten, and the spot is gone.
  const later = run(g, a.life - 3 + 0.1);
  const gone = ofType(later, 'death').filter((e) => swarm.some((u) => u.id === e.unit));
  assert.equal(gone.length, a.count);
  assert.ok(gone.every((e) => e.retired && e.by === null));
  assert.ok(!g.areas.includes(area));
  assert.equal(p.stats.lost, 0);
  // Bigger Swarm: twelve.
  g.applyUpgrade(0, 's_action');
  act(g, 0, 300, 300);
  assert.equal(ofType(g.takeEvents(), 'spawn').length, a.strongCount);
  assert.equal(a.strongCount, 12);
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'nutria', party: 0 }), { ok: false, reason: 'bad' }, 'nobody can buy one');
});

test('Nutria Swarm: its wild nutria work for nobody, so they take no zone, hold none, and stand in nobody\'s way', () => {
  // Anywhere at all, every 45 seconds: if they took zones, a swarm could take any empty zone from
  // across the map.
  const g = make({ factions: ['nutria', 'men'], kinds: ['human', 'human'] });
  const z = g.zones.find((x) => x.home === null);
  z.owner = 1;
  assert.ok(act(g, 0, z.x, z.y).ok);
  const swarmed = run(g, FACTIONS.nutria.action.life + 0.2);
  assert.equal(ofType(swarmed, 'captured').length, 0, 'not taken');
  assert.equal(z.owner, 1);
  // A Swamp Hand standing there alone does take it: it was there for the taking.
  const hand = dummy(g, 0, 'conscript', z.x, z.y);
  const held = run(g, RULES.captureTime + 0.5);
  assert.deepEqual(ofType(held, 'captured').map((e) => [e.player, e.from]), [[0, 1]]);
  // Wild nutria in a zone of theirs do not stand in the way of the Men taking it back.
  kill(g, hand, 1);
  const militia = dummy(g, 1, 'conscript', z.x, z.y);
  assert.ok(act(g, 0, z.x + 40, z.y).ok);
  const back = run(g, RULES.captureTime + 0.5);
  assert.ok(g.units.some((u) => u.type === 'nutria' && u.wild && !u.dead), 'the swarm is still about');
  assert.deepEqual(ofType(back, 'captured').map((e) => [e.player, e.from]), [[1, 0]]);
  assert.ok(militia.hp < militia.maxHp, 'bitten all the while');
});

test('Howl: enemies in the circle run straight away for 3 seconds, swing at nothing, and then carry on', () => {
  const g = make({ factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  const a = FACTIONS.werewolves.action;
  // A Militia holding a post, fighting a dummy of ours.
  const holder = spawnUnit(g, 1, 'conscript', 700, 900, { post: { x: 700, y: 900 } });
  holder.maxHp = holder.hp = 1e7;
  const target = dummy(g, 0, 'conscript', 700, 930);
  const outside = dummy(g, 1, 'conscript', 700 + a.radius + 12 + 6, 1000);
  run(g, 2);
  assert.equal(holder.tgt, target, 'it is fighting');
  assert.ok(act(g, 0, 700, 1000).ok);
  assert.equal(holder.status.fear, a.duration);
  assert.deepEqual([holder.fearX, holder.fearY], [700, 1000]);
  assert.equal(outside.status.fear, 0);
  assert.equal(target.status.fear, 0, 'nobody of ours');
  g.takeEvents();
  let swung = 0, held = 0;
  const scared = run(g, a.duration - 0.05, 1 / 60, () => { if (holder.tgt || holder.windup >= 0) held++; });
  for (const e of ofType(scared, 'attack')) if (e.unit === holder.id) swung++;
  assert.equal(swung, 0, 'no swings');
  assert.equal(held, 0, 'and it let go of its fight');
  assert.equal(hitsOn(scared, target).length, 0);
  const off = Math.hypot(holder.x - 700, holder.y - 1000);
  assert.ok(off > 100 + speedOf(g, holder) * (a.duration - 0.5), `it ran ${off.toFixed(0)} away`);
  assert.ok(holder.y < 900 - 100, 'straight away from the howl');
  // It wears off: back to its post, and to its fight.
  const after = run(g, 8);
  assert.equal(holder.status.fear, 0);
  assert.ok(ofType(after, 'attack').some((e) => e.unit === holder.id), 'it swings again');
  assert.ok(Math.hypot(holder.x - 700, holder.y - 900) < 40, 'back at its post');
  // A marcher picks up its march.
  const h = make({ factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  h.grant(1, 1000);
  h.command(1, { type: 'recruit', unit: 'conscript', party: 0 });
  h.command(1, { type: 'march', party: 0, route: h.routesFor(1)[0].id });
  run(h, 4);
  const walker = h.units.find((u) => u.owner === 1);
  const goal = walker.goal;
  ready(h, 0);
  assert.ok(h.command(0, { type: 'action', x: walker.x, y: walker.y + 40 }).ok);
  const y0 = walker.y;
  run(h, a.duration);
  assert.ok(walker.y < y0 - 60, 'it ran back up the road, away from the howl');
  const y1 = walker.y;
  run(h, 4);
  assert.equal(walker.job, 'march');
  assert.equal(walker.goal, goal);
  assert.ok(walker.y > y1 + 150, 'and marches on');
  // Louder Howl: 4.5 seconds.
  h.applyUpgrade(0, 's_action');
  ready(h, 0);
  h.command(0, { type: 'action', x: walker.x, y: walker.y });
  assert.equal(walker.status.fear, a.strongDuration);
});

test('a frightened unit is still stopped by walls, buildings, and the map\'s edge, and held by a root or a stun', () => {
  const g = make({ factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  const w = walledMiddle(g);
  const scare = (u, x, y, t = 4) => { addStatus(u, 'fear', t); u.fearX = x; u.fearY = y; };
  // Outside the wall, frightened from the far side: it runs at the ring, and round it, not in.
  const atRing = spawnUnit(g, 0, 'conscript', w.x + w.r + 20, 900, { post: { x: w.x + w.r + 20, y: 900 } });
  scare(atRing, w.x + w.r + 200, 900);
  // Beside a building, frightened from the far side: round it, not through it.
  const tower = buildNow(g, 1, 'tower', 4);   // at (500, 240)
  tower.def = { ...tower.def, shoots: null };
  const byTower = spawnUnit(g, 0, 'conscript', 500, 330, { post: { x: 500, y: 330 } });
  byTower.maxHp = byTower.hp = 1e7;   // the keep shoots at it
  scare(byTower, 500, 420);
  // At the edge of the map.
  const byEdge = spawnUnit(g, 0, 'conscript', 1380, 1200, { post: { x: 1380, y: 1200 } });
  scare(byEdge, 1300, 1200);
  // Rooted, and stunned.
  const rooted = spawnUnit(g, 0, 'conscript', 300, 1200, { post: { x: 300, y: 1200 } });
  const stunned = spawnUnit(g, 0, 'conscript', 300, 1300, { post: { x: 300, y: 1300 } });
  scare(rooted, 300, 1100);
  scare(stunned, 300, 1400);
  addStatus(rooted, 'root', 2);
  addStatus(stunned, 'stun', 2);
  run(g, 1.9, 1 / 60, () => {
    noneStepIn(g, 'fear');
    assert.ok(Math.hypot(byTower.x - tower.x, byTower.y - tower.y) >= tower.radius + byTower.radius - 0.01, 'not into the tower');
    assert.ok(byEdge.x <= g.map.width - byEdge.radius && byEdge.x >= 0);
  });
  assert.deepEqual([rooted.x, rooted.y, stunned.x, stunned.y], [300, 1200, 300, 1300], 'held where they stood');
  run(g, 0.5);
  assert.ok(rooted.y > 1210 && stunned.y < 1290, 'and off they go once let go');
  assert.ok(byTower.y > 330 || Math.abs(byTower.x - 500) > 30, 'round the tower');
});

test('the frightened cope: a Treesinger, a Keg Runner, and Gerald run, then go back to what they were doing', () => {
  const g = make({ map: FOUR, factions: ['werewolves', 'elves', 'werewolves', 'dwarves'], kinds: ALL_HUMAN });
  const singer = spawnUnit(g, 1, 'treesinger', 700, 700, { post: { x: 700, y: 700 } });
  const hurt = dummy(g, 1, 'conscript', 700, 600);
  hurt.hp = hurt.maxHp / 2;
  g.zones[4].owner = 0;
  const tower = buildNow(g, 0, 'tower', 8);   // at (540, 900)
  tower.hp = tower.maxHp = 1e6;
  tower.def = { ...tower.def, shoots: null };
  const keg = spawnUnit(g, 3, 'kegrunner', 540, 1150, { post: { x: 540, y: 1150 } });
  assert.ok(zap(g, 3, 540, 1060).ok, 'Gerald comes up');
  const gerald = g.units.find((u) => u.type === 'gerald');
  run(g, 0.5);
  const mended = hurt.hp;
  assert.ok(mended > hurt.maxHp / 2, 'she hums');
  // A howl behind each of them, so each runs off the way it was going.
  for (const [u, dy] of [[singer, 130], [keg, 40], [gerald, 40]]) assert.ok(act(g, 0, u.x, u.y + dy).ok);
  for (const u of [singer, keg, gerald]) assert.ok(u.status.fear > 0, `${u.type} is frightened`);
  assert.equal(hurt.status.fear, 0);
  const scared = run(g, 2.9);
  assert.equal(ofType(scared, 'boom').length, 0, 'no boom while frightened');
  assert.equal(hitsOn(scared, tower).length, 0, 'nobody knocks');
  assert.ok(Math.abs(hurt.hp - mended) < 1, 'no humming while frightened');
  const after = run(g, 8);
  assert.ok(ofType(after, 'boom').some((e) => e.kind === 'keg'), 'the keg goes boom after all');
  assert.ok(hitsOn(after, tower).some((e) => e.kind === 'melee'), 'Gerald knocks again');
  assert.ok(hurt.hp > mended + 20, 'the Treesinger hums again');
  invariants(g);
  // Gerald has no path and no post. Howled from his knocking side, he runs out of sight of the
  // tower, and comes back to where he stood to knock again, not to stand about till he goes home.
  const h = make({ factions: ['werewolves', 'dwarves'], kinds: ['human', 'human'] });
  const post = buildNow(h, 0, 'tower', 0);   // at (500, 1560)
  post.hp = post.maxHp = 1e7;
  post.def = { ...post.def, shoots: null };
  h.buildingById(h.players[0].keep).def = { ...h.buildingById(h.players[0].keep).def, shoots: null };
  assert.ok(zap(h, 1, 500, 1450).ok);
  const digger = h.units.find((u) => u.type === 'gerald');
  assert.ok(hitsOn(run(h, 4), post).length > 0, 'he knocks');
  const stood = { x: digger.x, y: digger.y };
  assert.ok(act(h, 0, digger.x, digger.y + 20).ok);
  run(h, FACTIONS.werewolves.action.duration + 0.05);
  const gap = Math.hypot(digger.x - post.x, digger.y - post.y) - post.radius - digger.radius;
  assert.ok(gap > digger.notice, `the fright took him out of sight of the tower: ${gap.toFixed(0)} off`);
  assert.equal(digger.job, 'free');
  const back = run(h, digger.life - 0.1);
  assert.ok(hitsOn(back, post).length > 3, `he came back and knocked: ${hitsOn(back, post).length}`);
  assert.ok(Math.hypot(digger.x - stood.x, digger.y - stood.y) < 40, 'where he stood');
});

test('Rainbow: friends under it mend 14 a second for 5 seconds, enemies under it are dazzled, and nobody else', () => {
  const g = make({ factions: ['mythical', 'men'] });
  const a = FACTIONS.mythical.action;
  const friend = dummy(g, 0, 'conscript', 700, 900);
  const out = dummy(g, 0, 'conscript', 700, 900 + a.radius + 12 + 6);
  const foe = dummy(g, 1, 'conscript', 740, 900);
  for (const u of [friend, out, foe]) u.hp = u.maxHp - 1000;
  assert.ok(act(g, 0, 700, 900).ok);
  const area = g.areas[0];
  assert.deepEqual([area.kind, area.r, area.duration, area.owner], ['rainbow', a.radius, a.duration, 0]);
  run(g, 0.1);
  assert.ok(foe.status.weak > 0, 'dazzled');
  assert.equal(friend.status.weak, 0);
  const events = run(g, a.duration);
  assert.ok(near(friend.hp, friend.maxHp - 1000 + a.mend * a.duration, a.mend * RULES.auraTick + 0.01), `mended ${friend.hp - (friend.maxHp - 1000)}`);
  assert.equal(out.hp, out.maxHp - 1000);
  assert.equal(foe.hp, foe.maxHp - 1000);
  assert.ok(!ofType(events, 'heal').some((e) => e.target === foe.id));
  assert.equal(g.areas.length, 0);
  run(g, a.dazzle + 0.1);
  assert.equal(foe.status.weak, 0, 'it wears off once the rainbow is gone');
  // A dazzled enemy hits softer.
  const h = make({ factions: ['mythical', 'men'] });
  const target = dummy(h, 0, 'conscript', 700, 1000);
  guard(h, 1, 'conscript', 700, 973);
  act(h, 0, 700, 990);
  assert.ok(hitsOn(run(h, 3), target).every((e) => near(e.dmg, 10 * RULES.status.weak)));
  // Double Rainbow: 8 seconds.
  g.applyUpgrade(0, 's_action');
  act(g, 0, 700, 900);
  assert.equal(g.areas[0].duration, a.strongDuration);
});

test('actions never hurt, stun, root, frighten, or dazzle your own side, allies included', () => {
  for (const faction of ['elves', 'dwarves', 'woodland', 'elementals', 'nutria', 'werewolves', 'mythical']) {
    const g = make({ map: FOUR, factions: [faction, 'men', 'men', 'men'], kinds: ['human', 'bot', 'human', 'bot'] });
    const ally = dummy(g, 2, 'conscript', 700, 900);
    const own = dummy(g, 0, 'conscript', 720, 900);
    const foe = dummy(g, 1, 'conscript', 680, 900);
    act(g, 0, 700, 900);
    const touched = foe.status.root > 0 || foe.status.fear > 0;
    const events = [...g.takeEvents(), ...run(g, 0.5)];
    if (faction === 'mythical') assert.ok(foe.status.weak > 0, 'dazzled');
    for (const k of ['stun', 'root', 'weak', 'fear']) assert.equal(ally.status[k] + own.status[k], 0, `${faction} ${k}`);
    events.push(...run(g, 6));
    assert.equal(hitsOn(events, ally).length + hitsOn(events, own).length, 0, faction);
    assert.ok(hitsOn(events, foe).length > 0 || touched || faction === 'woodland' || faction === 'mythical', faction);
    for (const k of ['stun', 'root', 'weak', 'fear']) assert.equal(ally.status[k] + own.status[k], 0, `${faction} ${k}`);
  }
});

test('supers never hurt, stun, wrap, or lunch the wrong side, allies included', () => {
  for (const faction of FACTION_ORDER) {
    const g = make({ map: FOUR, factions: [faction, 'men', 'men', 'men'], kinds: ['human', 'human', 'human', 'human'] });
    const ally = dummy(g, 2, 'conscript', 700, 900);
    const own = dummy(g, 0, 'conscript', 720, 900);
    const foe = dummy(g, 1, 'conscript', 680, 900);
    for (const u of [ally, own, foe]) u.hp = u.maxHp / 2;
    // Buildings on every side, in the circle.
    g.zones[4].owner = 2;
    const allyB = buildNow(g, 2, 'tower', 8);
    g.zones[4].owner = 1;
    const foeB = buildNow(g, 1, 'tower', 9);
    foeB.def = { ...foeB.def, shoots: null };   // it would shoot our two
    g.projectiles.length = 0;
    assert.ok(zap(g, 0, 700, 900).ok, faction);
    const events = [...g.takeEvents(), ...run(g, 3)];
    assert.equal(hitsOn(events, ally).length + hitsOn(events, own).length + hitsOn(events, allyB).length, 0, faction);
    for (const k of ['stun', 'root', 'weak', 'frog', 'fear']) assert.equal(ally.status[k] + own.status[k], 0, `${faction} ${k}`);
    assert.equal(allyB.wrapT, 0, `${faction}: a friend's building is never wrapped`);
    if (faction === 'mythical') assert.ok(hitsOn(events, foe).length > 0, 'Mom scorched the foe');
    if (faction === 'woodland') assert.ok(foeB.wrapT > 0);
    if (faction === 'elves') assert.ok(foe.hp <= foe.maxHp / 2 && own.hp === own.maxHp && ally.hp === ally.maxHp, 'a foe is not mended');
    if (faction === 'men') {
      // The lunch is the caster's alone: a friend's unit can still be sent home.
      damage(g, ally, 1e9, blast(1, 1));
      assert.ok(ally.dead);
    }
    if (faction === 'orcs') assert.ok(g.units.filter((u) => u.owner === 0).every((u) => u.team === 0));
    run(g, 0.05);
    invariants(g);
  }
});

test('a building an action knocks down is off the list by the next step', () => {
  const g = make({ factions: ['dwarves', 'men'] });
  const tower = buildNow(g, 1, 'tower', 4);
  tower.hp = 10;
  assert.ok(act(g, 0, 500, 300).ok);
  assert.ok(tower.dead);
  run(g, 1 / 60);
  assert.ok(!g.buildings.includes(tower));
  assert.equal(g.buildingById(tower.id), null);
  assert.equal(g.spots[4].building, null);
  run(g, 1);
  assert.ok(g.buildings.every((b) => !b.dead));
});

test('a player who is out takes their meteor, their clouds, and their shots home with them', () => {
  const g = make({ factions: ['men', 'elementals'] });
  const target = dummy(g, 0, 'conscript', 700, 900);
  const archer = guard(g, 1, 'archer', 700, 760);
  run(g, 2);
  assert.ok(act(g, 1, 700, 900).ok);
  run(g, 0.5);
  assert.ok(g.areas.some((a) => a.kind === 'meteor'));
  damage(g, g.buildingById(g.players[1].keep), 1e6, blast(0, 0));
  assert.equal(g.players[1].alive, false);
  const after = run(g, 2);
  assert.equal(ofType(after, 'boom').length, 0, 'no meteor');
  assert.equal(hitsOn(after, target).length, 0, 'no arrows');
  assert.equal(g.areas.length, 0);
  assert.equal(g.projectiles.length, 0);
  assert.ok(archer.dead);
});

// ------------------------------------------------------------------------------------------------
// Special units
// ------------------------------------------------------------------------------------------------

test('Blade Dancer: dodges about a third of blows and shots, but not blasts, and not while stunned', () => {
  const g = make({ factions: ['elves', 'men'] });
  const bd = dummy(g, 0, 'bladedancer', 700, 1000);
  let dodged = 0;
  for (let i = 0; i < 600; i++) {
    const via = ['melee', 'shot', 'siege', 'magic'][i % 4];
    if (damage(g, bd, 10, { from: null, owner: 1, team: 1, kind: 'x', via }) === 0) dodged++;
  }
  assert.ok(near(dodged / 600, 0.35, 0.06), `dodged ${dodged} of 600`);
  const events = g.takeEvents();
  assert.equal(ofType(events, 'dodge').length, dodged);
  assert.deepEqual(Object.keys(ofType(events, 'dodge')[0]).sort(), ['type', 'unit', 'x', 'y']);
  for (let i = 0; i < 50; i++) assert.equal(damage(g, bd, 10, blast(1, 1)), 10);
  bd.status.stun = 5;
  for (let i = 0; i < 50; i++) assert.equal(damage(g, bd, 10, { from: null, owner: 1, team: 1, kind: 'melee', via: 'melee' }), 10);
  // Nobody else dodges.
  const plain = dummy(g, 0, 'conscript', 600, 1000);
  for (let i = 0; i < 50; i++) assert.equal(damage(g, plain, 10, { from: null, owner: 1, team: 1, kind: 'melee', via: 'melee' }), 10);
});

test('Treesinger: mends the most hurt friend near her, and never an enemy', () => {
  const g = make({ factions: ['elves', 'men'] });
  const ts = guard(g, 0, 'treesinger', 700, 1000);
  const a = dummy(g, 0, 'conscript', 760, 1000);
  const b = dummy(g, 0, 'conscript', 640, 1000);
  const far = dummy(g, 0, 'conscript', 700, 1000 + 200);
  const foe = dummy(g, 1, 'conscript', 700, 920);
  for (const [u, hp] of [[a, 500], [b, 800], [far, 100], [foe, 100]]) u.maxHp = 1000, u.hp = hp;
  ts.maxHp = 1000; ts.hp = 100; // she does not mend herself
  const events = run(g, 2);
  assert.ok(near(a.hp, 500 + 30 * 2, 0.5), `the most hurt one: ${a.hp}`);
  assert.equal(b.hp, 800);
  assert.equal(far.hp, 100, 'out of reach');
  assert.equal(foe.hp, 100);
  assert.equal(ts.hp, 100);
  assert.ok(ofType(events, 'heal').some((e) => e.target === a.id));
  assert.equal(ts.anim, 'attack', 'she sings');
  assert.equal(ofType(events, 'attack').filter((e) => e.unit === ts.id).length, 0, 'singing is not attacking');
});

test('Treesinger: keeps with her party in a fight instead of walking on alone', () => {
  const g = make({ factions: ['elves', 'men'] });
  g.grant(0, 1000);
  for (let i = 0; i < 4; i++) g.command(0, { type: 'recruit', unit: 'conscript', party: 0 });
  g.command(0, { type: 'recruit', unit: 'treesinger', party: 0 });
  // A wall of very sturdy enemies across the middle road.
  for (let i = 0; i < 4; i++) dummy(g, 1, 'conscript', 640 + i * 40, 900);
  g.command(0, { type: 'march', party: 0, route: 'r0_0' });
  run(g, 30);
  const ts = g.units.find((u) => u.type === 'treesinger');
  assert.ok(ts, 'she is still out');
  assert.ok(ts.y > 900, `she did not walk through to the enemy (${ts.y.toFixed(0)})`);
  const friends = g.units.filter((u) => u.owner === 0 && u !== ts);
  assert.ok(friends.some((u) => Math.hypot(u.x - ts.x, u.y - ts.y) < 160), 'she is near her friends');
});

test('Shieldbeard: half harm from anything shot or thrown, full from blows', () => {
  const g = make({ factions: ['dwarves', 'men'] });
  const sb = dummy(g, 0, 'shieldbeard', 700, 1000);
  const by = (via) => damage(g, sb, 20, { from: null, owner: 1, team: 1, kind: 'x', via });
  assert.deepEqual(['shot', 'siege', 'magic', 'melee', 'blast'].map(by), [10, 10, 10, 20, 20]);
});

test('Keg Runner: runs at an enemy building, goes boom, and retires', () => {
  const g = make({ factions: ['dwarves', 'men'] });
  const tower = buildNow(g, 1, 'tower', 4); // at 500, 240
  const keg = spawnUnit(g, 0, 'kegrunner', 500, 470, { post: { x: 500, y: 470 } });
  keg.maxHp = keg.hp = 1e6;
  const pest = dummy(g, 1, 'conscript', 540, 300);
  const far = dummy(g, 1, 'conscript', 300, 300);
  const events = run(g, 4);
  assert.ok(keg.dead, 'he went boom');
  const boom = ofType(events, 'boom').find((e) => e.kind === 'keg');
  assert.ok(boom && boom.r === 70);
  assert.deepEqual(hitsOn(events, tower).filter((e) => e.kind === 'keg').map((e) => e.dmg), [260]);
  assert.deepEqual(hitsOn(events, pest).map((e) => e.dmg), [60]);
  assert.equal(hitsOn(events, far).length, 0);
  const death = ofType(events, 'death').find((e) => e.unit === keg.id);
  assert.equal(death.retired, true);
  assert.equal(death.by, null);
  assert.equal(g.players[0].stats.lost, 0, 'retiring is not losing');
  // With no building in reach, the nearest enemy unit will do.
  const h = make({ factions: ['dwarves', 'men'] });
  const k2 = spawnUnit(h, 0, 'kegrunner', 700, 1000, { post: { x: 700, y: 1000 } });
  const mark = dummy(h, 1, 'conscript', 700, 820);
  const ev2 = run(h, 3);
  assert.ok(k2.dead);
  assert.deepEqual(hitsOn(ev2, mark).map((e) => [e.dmg, e.kind]), [[60, 'keg']]);
  // With nothing in sight, he marches like anyone else.
  const k3 = spawnUnit(h, 0, 'kegrunner', 300, 1300, { post: { x: 300, y: 1200 } });
  run(h, 3);
  assert.ok(!k3.dead && Math.hypot(k3.x - 300, k3.y - 1200) < 5);
});

test('Clanker, Ogre, and Bear hit everything near what they hit', () => {
  for (const [faction, key, r] of [['dwarves', 'clanker', 45], ['orcs', 'ogre', 50], ['woodland', 'bear', 35]]) {
    const g = make({ factions: [faction, 'men'] });
    const big = guard(g, 0, key, 700, 1000);
    const a = dummy(g, 1, 'conscript', 700, 960);
    const b = dummy(g, 1, 'conscript', 700 + 24, 950);
    const out = dummy(g, 1, 'conscript', 700, 960 - r - 30);
    const events = run(g, 5);
    assert.ok(hitsOn(events, a).length > 0 && hitsOn(events, b).length > 0, `${key} hits both`);
    assert.equal(hitsOn(events, out).length, 0, `${key} does not reach past its splash`);
    assert.ok(big.tgt === a || big.tgt === b);
  }
});

test('Pikeman: a long reach, and very bad news for riders', () => {
  const g = make({ factions: ['men', 'men'] });
  const pike = spawnUnit(g, 0, 'pikeman', 700, 1100);
  const rider = dummy(g, 1, 'cavalry', 700, 950);
  const foot = dummy(g, 1, 'conscript', 300, 950);
  assert.equal(pike.reach, RULES.meleeReach + 12);
  let gapAtHit = null;
  const events = run(g, 6, 1 / 60, () => {
    if (gapAtHit === null && pike.anim === 'attack') gapAtHit = Math.hypot(pike.x - rider.x, pike.y - rider.y) - pike.radius - rider.radius;
  });
  assert.ok(hitsOn(events, rider).every((e) => near(e.dmg, 15 * 2.2)));
  assert.ok(hitsOn(events, rider).length >= 2);
  assert.ok(gapAtHit > RULES.meleeReach + 2, `it hits from ${gapAtHit} away`);
  // Plain harm to someone on foot.
  const h = make({ factions: ['men', 'men'] });
  spawnUnit(h, 0, 'pikeman', 700, 1100);
  const walker = dummy(h, 1, 'conscript', 700, 950);
  assert.ok(hitsOn(run(h, 6), walker).every((e) => near(e.dmg, 15)));
  assert.ok(foot);
});

test('Knight: the first blow after a long run hurts a lot, and arrows bounce off', () => {
  const g = make({ factions: ['men', 'men'] });
  const knight = spawnUnit(g, 0, 'knight', 700, 1260, { post: { x: 700, y: 1000 } });
  const target = dummy(g, 1, 'conscript', 700, 960);
  const hits = hitsOn(run(g, 6), target).map((e) => e.dmg);
  assert.ok(hits.length >= 3);
  assert.ok(near(hits[0], 24 * 2.5), `the charge: ${hits[0]}`);
  assert.ok(hits.slice(1).every((d) => near(d, 24)), 'then plain blows');
  // A short run is no charge.
  const h = make({ factions: ['men', 'men'] });
  spawnUnit(h, 0, 'knight', 700, 1040, { post: { x: 700, y: 1040 } });
  const t2 = dummy(h, 1, 'conscript', 700, 960);
  assert.ok(hitsOn(run(h, 4), t2).every((e) => near(e.dmg, 24)));
  // 85% from arrows.
  assert.ok(near(damage(g, knight, 10, { from: null, owner: 1, team: 1, kind: 'arrow', via: 'shot' }), 8.5));
});

test('Bard: throws notes, and friends near him swing faster', () => {
  const g = make({ factions: ['men', 'men'] });
  const bard = guard(g, 0, 'bard', 700, 1000);
  const friend = dummy(g, 0, 'conscript', 760, 1000);
  const far = dummy(g, 0, 'conscript', 700 + 200, 1000);
  const foe = dummy(g, 1, 'conscript', 700, 900);
  const events = run(g, 3);
  assert.ok(friend.status.cheer > 0);
  assert.ok(bard.status.cheer > 0);
  assert.equal(far.status.cheer, 0);
  assert.equal(foe.status.cheer, 0);
  assert.ok(ofType(events, 'attack').some((e) => e.unit === bard.id && e.kind === 'note'));
  assert.ok(hitsOn(events, foe).some((e) => e.kind === 'note' && near(e.dmg, 5)));
  // Cheer means faster swings.
  const swings = (withBard) => {
    const h = make({ factions: ['men', 'men'] });
    const a = guard(h, 0, 'conscript', 700, 1000);
    dummy(h, 1, 'conscript', 700, 973);
    if (withBard) dummy(h, 0, 'bard', 700, 1100);
    return ofType(run(h, 12), 'attack').filter((e) => e.unit === a.id).length;
  };
  assert.ok(near(swings(true) / swings(false), 1.5, 0.12));
});

test('Berserker: swings faster as he gets hurt, up to twice as fast', () => {
  const swings = (share) => {
    const g = make({ factions: ['orcs', 'men'] });
    const b = guard(g, 0, 'berserker', 700, 1000);
    dummy(g, 1, 'conscript', 700, 973);
    return ofType(run(g, 12, 1 / 60, () => { b.hp = b.maxHp * share; }), 'attack').filter((e) => e.unit === b.id).length;
  };
  const full = swings(1);
  assert.ok(near(swings(0.5) / full, 1.5, 0.15));
  assert.ok(near(swings(0.001) / full, 2, 0.2));
});

test('Three Goblins in a Coat: when the coat falls, three goblins hop out and carry on', () => {
  const g = make({ factions: ['orcs', 'men'] });
  g.grant(0, 1000);
  g.command(0, { type: 'recruit', unit: 'goblinstack', party: 1 });
  g.command(0, { type: 'march', party: 1, route: 'r0_0' });
  run(g, 3);
  const coat = g.units.find((u) => u.type === 'goblinstack');
  const y = coat.y;
  damage(g, coat, 1e6, blast(1, 1));
  const events = g.takeEvents();
  assert.ok(coat.dead);
  assert.equal(ofType(events, 'death').length, 1);
  const goblins = ofType(events, 'spawn').map((e) => g.unitById(e.unit));
  assert.equal(goblins.length, 3);
  const p = g.players[0];
  for (const u of goblins) {
    assert.equal(u.type, 'goblin');
    assert.equal(u.party, 1);
    assert.equal(u.job, 'march');
    assert.equal(u.goal, g.buildingById(g.players[1].keep));
    assert.ok(Math.hypot(u.x - coat.x, u.y - coat.y) < 20);
  }
  run(g, 3);
  assert.equal(p.parties[1].count, 3);
  assert.equal(p.pop, 0, 'goblins take no room');
  assert.ok(goblins.every((u) => u.y < y - 100), 'and they carry on up the road');
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'goblin', party: 0 }), { ok: false, reason: 'bad' });
  // A coat that goes home (its player is out) takes its goblins with it.
  const c2 = guard(g, 0, 'goblinstack', 700, 1200);
  g.takeEvents();
  kill(g, c2, null, true);
  assert.equal(ofType(g.takeEvents(), 'spawn').length, 0);
  // A coat holding a post: the goblins hold it too.
  const c3 = guard(g, 0, 'goblinstack', 300, 1200);
  g.takeEvents();
  kill(g, c3, 1);
  const held = ofType(g.takeEvents(), 'spawn').map((e) => g.unitById(e.unit));
  assert.ok(held.every((u) => u.job === 'post' && Math.hypot(u.post.x - 300, u.post.y - 1200) < 20));
});

test('Skunk: lobs a stink cloud, and enemies in it hit softer', () => {
  const g = make({ factions: ['woodland', 'men'] });
  const skunk = guard(g, 0, 'skunk', 700, 1000);
  const foe = dummy(g, 1, 'conscript', 700, 860);
  const beside = dummy(g, 1, 'conscript', 760, 860);
  const away = dummy(g, 1, 'conscript', 700 + 150, 860);
  const friend = dummy(g, 0, 'conscript', 680, 870);
  const events = run(g, 2.5);
  assert.ok(ofType(events, 'attack').some((e) => e.unit === skunk.id && e.kind === 'stink'));
  const cloud = g.areas.find((a) => a.kind === 'stink');
  assert.ok(cloud, 'a cloud');
  assert.equal(cloud.r, 70);
  assert.equal(cloud.duration, 5);
  assert.equal(cloud.owner, 0);
  assert.ok(Math.hypot(cloud.x - foe.x, cloud.y - foe.y) < 5, 'where the shot landed');
  assert.ok(foe.status.weak > 0 && beside.status.weak > 0);
  assert.equal(away.status.weak, 0);
  assert.equal(friend.status.weak, 0);
  // A weak enemy hits for 35% less.
  const h = make({ factions: ['woodland', 'men'] });
  const target = dummy(h, 0, 'conscript', 700, 1000);
  const hitter = guard(h, 1, 'conscript', 700, 973);
  addStatus(hitter, 'weak', 99);
  assert.ok(hitsOn(run(h, 3), target).every((e) => near(e.dmg, 10 * 0.65)));
});

test('Old Mossy: very hard on buildings', () => {
  const g = make({ factions: ['woodland', 'men'] });
  const tower = buildNow(g, 1, 'tower', 4);
  const ent = spawnUnit(g, 0, 'ent', 500, 330);
  const hits = hitsOn(run(g, 6), tower);
  assert.ok(hits.length >= 2);
  assert.ok(hits.every((e) => near(e.dmg, 40 * 1.4)));
  assert.ok(ent.hp > 0);
});

test('Frostling: what it hits slows down for 2 seconds', () => {
  const g = make({ factions: ['elementals', 'men'] });
  guard(g, 0, 'frostling', 700, 1000);
  const foe = dummy(g, 1, 'conscript', 700, 860);
  let slowAtHit = null;
  run(g, 4, 1 / 60, () => {
    if (slowAtHit === null && foe.hp < foe.maxHp) slowAtHit = foe.status.slow;
  });
  assert.ok(slowAtHit !== null && slowAtHit > 1.95, `slow ${slowAtHit}`);
  assert.ok(hitsOn(g.takeEvents(), foe).length === 0);
});

test('Magma Brute: enemies near it burn, and its owner gets the credit', () => {
  const g = make({ factions: ['elementals', 'men'] });
  dummy(g, 0, 'magmabrute', 700, 1000);
  const close = dummy(g, 1, 'conscript', 750, 1000);   // 38 from its middle to their edge
  const far = dummy(g, 1, 'conscript', 800, 1000);
  const friend = dummy(g, 0, 'conscript', 650, 1000);
  const events = run(g, 2);
  assert.ok(close.status.burn > 0);
  assert.equal(close.burnBy, 0);
  assert.ok(hitsOn(events, close).some((e) => e.kind === 'burn' && near(e.dmg, 3)));
  assert.equal(far.status.burn, 0);
  assert.equal(friend.status.burn, 0);
});

test('Stormcaller: its spark jumps to two more enemies, weaker each time, and never to a friend', () => {
  const g = make({ factions: ['elementals', 'men'] });
  guard(g, 0, 'stormcaller', 700, 1100);
  const e1 = dummy(g, 1, 'conscript', 700, 950);
  const friend = dummy(g, 0, 'conscript', 700, 900);
  const e2 = dummy(g, 1, 'conscript', 760, 950);
  const e3 = dummy(g, 1, 'conscript', 820, 950);
  const e4 = dummy(g, 1, 'conscript', 880, 950);
  const all = run(g, 3);
  const hits = ofType(all, 'hit');
  const firstHit = hits.findIndex((e) => e.target === e1.id);
  assert.ok(firstHit >= 0);
  const first = hits.slice(firstHit, firstHit + 3).map((e) => [e.target, +e.dmg.toFixed(3)]);
  assert.deepEqual(first, [[e1.id, 16], [e2.id, 11.2], [e3.id, 7.84]]);
  assert.equal(hitsOn(all, friend).length, 0);
  assert.ok(hitsOn(all, e4).length === 0, 'two jumps, not three');
  const zaps = ofType(all, 'zap');
  assert.ok(zaps.length >= 3, 'one zap for the shot, one for each jump');
  assert.deepEqual(Object.keys(zaps[0]).sort(), ['fromX', 'fromY', 'toX', 'toY', 'type']);
});

test('Wrangler: its net holds what it hits for 1.5 seconds, and never a building', () => {
  const g = make({ factions: ['nutria', 'men'] });
  const wrangler = guard(g, 0, 'wrangler', 700, 1000);
  const foe = dummy(g, 1, 'conscript', 700, 860);
  let rootAtHit = null;
  const events = run(g, 4, 1 / 60, () => {
    if (rootAtHit === null && foe.hp < foe.maxHp) rootAtHit = foe.status.root;
  });
  assert.ok(rootAtHit !== null && rootAtHit > 1.45, `root ${rootAtHit}`);
  assert.ok(ofType(events, 'attack').some((e) => e.unit === wrangler.id && e.kind === 'net'));
  const tower = buildNow(g, 1, 'tower', 4);
  assert.ok(damage(g, tower, 8, { from: wrangler, owner: 0, team: 0, kind: 'net', via: 'shot', x: 0, y: 0 }) > 0);
  assert.equal(tower.status, undefined, 'a building has no statuses to hold it');
});

test('Mama Nutria: a Pup hops out every 6 seconds, three at most, in her party and on her errand, and they carry on without her', () => {
  const g = make({ factions: ['nutria', 'men'] });
  const p = g.players[0];
  const l = FACTIONS.nutria.units.mama.traits.litter;
  g.grant(0, 1000);
  assert.ok(g.command(0, { type: 'recruit', unit: 'mama', party: 1 }).ok);
  assert.ok(g.command(0, { type: 'order', party: 1, x: 700, y: 1250 }).ok);
  const born = [];
  let out = null;
  run(g, 40, 1 / 60, () => {
    if (!out) out = g.units.find((u) => u.type === 'mama') ? g.time : null;
    for (const u of g.units) if (u.type === 'pup' && !born.some((b) => b.u === u)) born.push({ u, t: g.time });
  });
  const mama = g.units.find((u) => u.type === 'mama');
  assert.equal(born.length, l.max, 'three, and no more');
  born.forEach((b, i) => assert.ok(near(b.t - out, (i + 1) * l.every, 0.05), `pup ${i} at ${(b.t - out).toFixed(2)}`));
  const pups = born.map((b) => b.u);
  for (const u of pups) {
    assert.equal(u.party, 1);
    assert.equal(u.job, 'post');
    assert.ok(Math.hypot(u.post.x - mama.post.x, u.post.y - mama.post.y) < 30, 'beside her post');
    assert.ok(Math.hypot(u.x - mama.x, u.y - mama.y) < 60, 'beside her');
  }
  assert.equal(p.parties[1].count, 4);
  assert.equal(p.pop, mama.def.pop, 'pups take no room');
  // One goes home: another hops out 6 seconds later.
  kill(g, pups[0], 1);
  run(g, l.every - 0.1);
  assert.equal(g.units.filter((u) => u.type === 'pup').length, 2);
  run(g, 0.2);
  assert.equal(g.units.filter((u) => u.type === 'pup').length, 3);
  // Her party goes somewhere else: so do her pups.
  assert.ok(g.command(0, { type: 'order', party: 1, x: 520, y: 1250 }).ok);
  run(g, 8);
  for (const u of g.units.filter((x) => x.type === 'pup')) assert.ok(Math.hypot(u.x - 520, u.y - 1250) < 90, 'the pups went too');
  // She is beaten: her pups carry on, in her party, and no more come.
  kill(g, mama, 1);
  const left = g.units.filter((u) => u.type === 'pup');
  run(g, 20);
  assert.equal(g.units.filter((u) => u.type === 'pup').length, 3);
  assert.ok(left.every((u) => !u.dead && u.party === 1 && u.job === 'post'));
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'pup', party: 0 }), { ok: false, reason: 'bad' });
});

test('Capybara: friends near it mend 6 a second, but not the Capybara, and never an enemy', () => {
  const g = make({ factions: ['nutria', 'men'] });
  const m = FACTIONS.nutria.units.capybara.traits.mendAura;
  const capy = dummy(g, 0, 'capybara', 700, 1000);
  const friend = dummy(g, 0, 'conscript', 700, 1100);              // its edge 88 away
  const far = dummy(g, 0, 'conscript', 700, 1000 + m.range + 30);   // its edge 138 away
  const foe = dummy(g, 1, 'conscript', 600, 1000);
  for (const u of [capy, friend, far, foe]) u.hp = u.maxHp - 1000;
  const events = run(g, 2);
  assert.ok(near(friend.hp, friend.maxHp - 1000 + m.rate * 2, m.rate * RULES.auraTick + 0.01), `mended ${friend.hp - (friend.maxHp - 1000)}`);
  assert.equal(capy.hp, capy.maxHp - 1000, 'not itself');
  assert.equal(far.hp, far.maxHp - 1000);
  assert.ok(foe.hp <= foe.maxHp - 1000);
  assert.ok(!ofType(events, 'heal').some((e) => e.target === foe.id || e.target === capy.id));
});

test('Alpha: your other units near it hit 20% harder, not itself, not your foes, and it does not stack with another', () => {
  const g = make({ factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  const pa = FACTIONS.werewolves.units.alpha.traits.packAura;
  const alpha = guard(g, 0, 'alpha', 700, 1000);
  const alphaTarget = dummy(g, 1, 'conscript', 700, 960);
  const pal = guard(g, 0, 'conscript', 760, 1050);
  const palTarget = dummy(g, 1, 'conscript', 760, 1077);
  const far = guard(g, 0, 'conscript', 300, 1050);
  const farTarget = dummy(g, 1, 'conscript', 300, 1077);
  const militia = guard(g, 1, 'conscript', 640, 1050);
  const militiaTarget = dummy(g, 0, 'conscript', 640, 1077);
  const events = run(g, 3);
  assert.ok(hitsOn(events, palTarget).length > 0 && hitsOn(events, palTarget).every((e) => near(e.dmg, pal.def.dmg * (1 + pa.dmg))), 'the pack hits harder');
  assert.ok(hitsOn(events, alphaTarget).every((e) => near(e.dmg, alpha.def.dmg)), 'the Alpha does not lead itself');
  assert.ok(hitsOn(events, farTarget).every((e) => near(e.dmg, far.def.dmg)), 'too far to hear it');
  assert.ok(hitsOn(events, militiaTarget).every((e) => near(e.dmg, 10)), 'an enemy is not in its pack');
  // A second Alpha by the same pal: still 20%.
  dummy(g, 0, 'alpha', 800, 1000);
  assert.ok(hitsOn(run(g, 3), palTarget).every((e) => near(e.dmg, pal.def.dmg * (1 + pa.dmg))), 'no stacking');
});

test('Wolf in Sheep\'s Clothing: no unit, tower, or keep goes for it till it bites or is hurt, and then all do, for good', () => {
  const g = make({ factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  // In among the enemy's tower and keep, and a Militia on guard.
  const tower = buildNow(g, 1, 'tower', 4);   // at (500, 240)
  const sheep = dummy(g, 0, 'sheep', 560, 330);
  assert.equal(sheep.hidden, true);
  const militia = guard(g, 1, 'conscript', 620, 330);
  militia.maxHp = militia.hp = 1e7;
  const quiet = run(g, 3);
  assert.equal(hitsOn(quiet, sheep).length, 0, 'nobody sees it');
  assert.equal(militia.tgt, null);
  assert.ok(tower.tgt !== sheep && g.buildingById(g.players[1].keep).tgt !== sheep);
  // It is hurt: everyone sees it, for good.
  damage(g, sheep, 1, blast(1, 1));
  assert.equal(sheep.hidden, false);
  const seen = run(g, 3);
  assert.ok(hitsOn(seen, sheep).some((e) => e.kind === 'melee'), 'the Militia goes for it');
  assert.ok(hitsOn(seen, sheep).some((e) => e.kind === 'arrow'), 'so do the tower and the keep');
  // A sheep that bites shows itself with its first blow.
  const h = make({ factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  const wolf = guard(h, 0, 'sheep', 700, 1000);
  const mark = guard(h, 1, 'conscript', 700, 900);
  mark.maxHp = mark.hp = 1e7;
  wolf.maxHp = wolf.hp = 1e7;
  let firstBite = null, firstBack = null;
  run(h, 6, 1 / 60, () => {
    if (firstBite === null && mark.hp < mark.maxHp) firstBite = h.time;
    if (firstBack === null && wolf.hp < wolf.maxHp) firstBack = h.time;
  });
  assert.ok(firstBite !== null && firstBack !== null && firstBack > firstBite, 'it bit first, and then it was bitten');
  assert.equal(wolf.hidden, false);
  // A Scarecrow still fools it.
  const s = make({ factions: ['werewolves', 'woodland'], kinds: ['human', 'human'] });
  const crow = buildNow(s, 1, 'special2', 4);
  const sneak = spawnUnit(s, 0, 'sheep', 500, 520, { post: { x: 500, y: 520 } });
  run(s, 1);
  assert.equal(sneak.tgt, crow);
  // A spark does not jump to it: a jump picks a target, from a Stormcaller or a Storm Spire.
  const zz = make({ factions: ['werewolves', 'elementals'], kinds: ['human', 'human'] });
  const spire = buildNow(zz, 1, 'special', 4);   // at (500, 240)
  zz.buildingById(zz.players[1].keep).def = { ...zz.buildingById(zz.players[1].keep).def, shoots: null };
  const bait = dummy(zz, 0, 'conscript', 520, 380);
  const quietOne = dummy(zz, 0, 'sheep', 560, 400);
  const caller = guard(zz, 1, 'stormcaller', 700, 400);
  const bait2 = dummy(zz, 0, 'conscript', 700, 560);
  const quietTwo = dummy(zz, 0, 'sheep', 740, 580);
  const zapped = run(zz, 4);
  assert.ok(spire.built === 1 && hitsOn(zapped, bait).some((e) => e.kind === 'spark'), 'the Storm Spire zaps its bait');
  assert.ok(ofType(zapped, 'attack').some((e) => e.unit === caller.id) && hitsOn(zapped, bait2).some((e) => e.kind === 'spark'), 'and the Stormcaller its own');
  for (const q of [quietOne, quietTwo]) {
    assert.equal(hitsOn(zapped, q).length, 0, 'no spark jumps to it');
    assert.equal(q.hidden, true);
  }
  // Splash and blasts find it all the same.
  const knot = make({ factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  const hid = dummy(knot, 0, 'sheep', 700, 900);
  splash(knot, 700, 900, 40, 10, { from: null, owner: 1, team: 1, kind: 'rock', via: 'siege', x: 700, y: 900 });
  assert.ok(hid.hp < hid.maxHp && !hid.hidden);
});

test('Big Bad: huffs a puff that hits everything near where it lands, and is hard on buildings', () => {
  const g = make({ factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  const bb = guard(g, 0, 'bigbad', 700, 1100);
  const knot = [0, 1, 2].map((i) => dummy(g, 1, 'conscript', 680 + i * 20, 990));
  const events = [];
  while (!g.projectiles.some((p) => p.from === bb) && g.time < 4) events.push(...run(g, 1 / 60));
  const shot = g.projectiles.find((p) => p.from === bb);
  assert.ok(shot, 'a puff is on its way');
  assert.deepEqual([shot.kind, shot.homing, shot.splash, shot.boom], ['puff', false, 55, 'puff']);
  const later = run(g, 1);
  assert.ok(ofType(later, 'boom').some((e) => e.kind === 'puff' && e.r === 55));
  for (const u of knot) assert.ok(hitsOn(later, u).length > 0, 'everyone in the knot took the puff');
  const tower = buildNow(g, 1, 'tower', 4);
  assert.ok(near(damage(g, tower, 22, { from: bb, owner: 0, team: 0, kind: 'puff', via: 'shot', x: 0, y: 0 }), 22 * 1.5));
  // The Howlitzer's puff lands as a puff too, not a rock. Every other catapult's lands as a rock.
  for (const id of FACTION_ORDER) assert.equal(FACTIONS[id].units.catapult.traits.boom || 'rock', id === 'werewolves' ? 'puff' : 'rock', id);
});

test('Phoenix: beaten, it comes straight back where it fell, with 60% of its health, in its party and on its errand, once', () => {
  const g = make({ factions: ['mythical', 'men'] });
  const share = FACTIONS.mythical.units.phoenix.traits.reborn;
  g.grant(0, 1000);
  g.command(0, { type: 'recruit', unit: 'phoenix', party: 1 });
  g.command(0, { type: 'march', party: 1, route: 'r0_0' });
  run(g, 3);
  const first = g.units.find((u) => u.type === 'phoenix');
  const { x, y } = first;
  damage(g, first, 1e6, blast(1, 1));
  let events = g.takeEvents();
  assert.ok(first.dead);
  const died = ofType(events, 'death');
  assert.equal(died.length, 1);
  assert.equal(died[0].retired, false);
  const spawned = ofType(events, 'spawn');
  assert.equal(spawned.length, 1);
  const again = g.unitById(spawned[0].unit);
  assert.deepEqual([again.type, again.party, again.job, again.goal, again.reborn], ['phoenix', 1, 'march', g.buildingById(g.players[1].keep), true]);
  assert.deepEqual([again.x, again.y], [x, y], 'right where it fell');
  assert.ok(near(again.hp, again.maxHp * share));
  assert.equal(g.players[0].stats.lost, 1, 'it was beaten, all the same');
  run(g, 3);
  assert.ok(again.y < y - 100, 'and it carries on up the road');
  // Only once.
  damage(g, again, 1e6, blast(1, 1));
  events = g.takeEvents();
  assert.equal(ofType(events, 'spawn').length, 0);
  // Not when it goes home.
  const quiet = guard(g, 0, 'phoenix', 300, 1200);
  g.takeEvents();
  kill(g, quiet, null, true);
  assert.equal(ofType(g.takeEvents(), 'spawn').length, 0);
  // One holding a post comes back to hold it.
  const holder = guard(g, 0, 'phoenix', 900, 1200);
  g.takeEvents();
  kill(g, holder, 1);
  const back = g.unitById(ofType(g.takeEvents(), 'spawn')[0].unit);
  assert.deepEqual([back.job, back.post.x, back.post.y], ['post', 900, 1200]);
});

test('Griffin: flies over a standing wall, and over buildings, and is never pushed round them', () => {
  const g = make({ factions: ['mythical', 'men'], kinds: ['human', 'human'] });
  const w = walledMiddle(g);
  const tower = buildNow(g, 1, 'tower', 9);   // at (860, 900), inside the wall
  tower.def = { ...tower.def, shoots: null };
  const griffin = dummy(g, 0, 'griffin', 1100, 900);
  assert.equal(griffin.flies, true);
  holdAt(g, griffin, 700, 900);
  let overTower = false;
  run(g, 8, 1 / 60, () => { if (Math.hypot(griffin.x - tower.x, griffin.y - tower.y) < tower.radius) overTower = true; });
  assert.ok(overTower, 'it flew right over the tower');
  assert.ok(Math.hypot(griffin.x - 700, griffin.y - 900) < 20, 'and over the wall, to its post inside');
  assert.ok(inside(w, griffin));
  // And it fights what is inside, as any unit fights what is in reach.
  const crow = make({ factions: ['mythical', 'men'], kinds: ['human', 'human'] });
  const ring = walledMiddle(crow);
  const inner = dummy(crow, 1, 'conscript', 900, 900);
  const flier = spawnUnit(crow, 0, 'griffin', ring.x + ring.r + 40, 900, { post: { x: ring.x + ring.r + 40, y: 900 } });
  const events = run(crow, 6);
  assert.ok(hitsOn(events, inner).some((e) => e.kind === 'melee'), 'over the wall to bite');
  assert.ok(flier.hp > 0);
});

test('Baby Dragon: its fire hits everything near where it lands, and what it hits burns for 2 seconds', () => {
  const g = make({ factions: ['mythical', 'men'], kinds: ['human', 'human'] });
  const dragon = guard(g, 0, 'dragon', 700, 1100);
  const knot = [0, 1, 2].map((i) => dummy(g, 1, 'conscript', 680 + i * 20, 1000));
  const friend = dummy(g, 0, 'conscript', 760, 1000);
  const events = run(g, 4);
  assert.ok(ofType(events, 'attack').some((e) => e.unit === dragon.id && e.kind === 'fire'));
  for (const u of knot) {
    assert.ok(hitsOn(events, u).some((e) => e.kind === 'fire'), 'everyone in the knot took the fire');
    assert.ok(hitsOn(events, u).some((e) => e.kind === 'burn'), 'and burned');
    assert.equal(u.burnBy, 0, 'its owner lit it');
  }
  assert.equal(friend.status.burn, 0);
  assert.equal(FACTIONS.mythical.units.dragon.traits.ignite, 2);
  // How long: the burn from one hit.
  const h = make({ factions: ['mythical', 'men'], kinds: ['human', 'human'] });
  const d = guard(h, 0, 'dragon', 700, 1100);
  const target = dummy(h, 1, 'conscript', 700, 1000);
  damage(h, target, 16, { from: d, owner: 0, team: 0, kind: 'fire', via: 'shot', x: 0, y: 0 });
  assert.equal(target.status.burn, 2);
});

// ------------------------------------------------------------------------------------------------
// The Veteran and the Mage, which every faction has
// ------------------------------------------------------------------------------------------------

test('Veteran: behind its card, and a match for two of the first unit', () => {
  const g = createGame({ map: TINY, seed: 7, players: [{ faction: 'men', kind: 'human' }, { faction: 'men', kind: 'human' }] });
  g.grant(0, 1000);
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'veteran', party: 0 }), { ok: false, reason: 'locked' });
  assert.deepEqual(g.command(0, { type: 'recruit', unit: 'mage', party: 0 }), { ok: false, reason: 'locked' });
  assert.ok(g.applyUpgrade(0, 'u_veteran') && g.applyUpgrade(0, 'u_mage'));
  assert.ok(g.command(0, { type: 'recruit', unit: 'veteran', party: 0 }).ok);
  assert.ok(g.command(0, { type: 'recruit', unit: 'mage', party: 0 }).ok);
  assert.equal(g.players[0].gold, 1200 - 70 - 80);
  for (const faction of FACTION_ORDER) {
    const h = make({ factions: [faction, faction], kinds: ['human', 'human'] });
    const vet = guard(h, 0, 'veteran', 700, 1000);
    const a = guard(h, 1, 'conscript', 690, 960), b = guard(h, 1, 'conscript', 710, 960);
    run(h, 25);
    assert.ok(!vet.dead && a.dead && b.dead, `${faction}: the ${vet.def.name} beat two of the first unit`);
  }
});

test('Mage: its hex splashes, and is magic, and leads a walker rather than homing', () => {
  const g = make({ factions: ['men', 'dwarves'], kinds: ['human', 'human'] });
  const mage = guard(g, 0, 'mage', 700, 1100);
  const knot = [0, 1, 2].map((i) => dummy(g, 1, 'conscript', 688 + i * 12, 940));
  const events = [];
  while (!g.projectiles.some((p) => p.from === mage) && g.time < 3) events.push(...run(g, 1 / 60));
  const shot = g.projectiles.find((p) => p.from === mage);
  assert.ok(shot, 'a hex is on its way');
  assert.deepEqual([shot.kind, shot.homing, shot.splash, shot.via, shot.boom], ['hex', false, 25, 'magic', 'hex']);
  assert.ok(ofType(events, 'attack').some((e) => e.unit === mage.id && e.kind === 'hex'));
  const later = run(g, 0.6);
  assert.ok(ofType(later, 'boom').some((e) => e.kind === 'hex' && e.r === 25));
  for (const u of knot) {
    assert.ok(hitsOn(later, u).length > 0, 'everyone in the knot took the splash');
    const s = u.status;
    assert.ok(s.burn > 0 || s.slow > 0 || s.weak > 0 || s.frog > 0, 'and a spell');
  }
  // A Shieldbeard takes half: it is magic.
  const shield = dummy(g, 1, 'shieldbeard', 400, 940);
  assert.ok(near(damage(g, shield, 14, { from: mage, owner: 0, team: 0, kind: 'hex', via: shot.via, x: 0, y: 0 }), 14 * 0.5));
  // It leads a walker.
  const h = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  const m = guard(h, 0, 'mage', 700, 1100);
  const walker = spawnUnit(h, 1, 'conscript', 600, 950, { post: { x: 840, y: 950 } });
  walker.fights = false;
  walker.maxHp = walker.hp = 1e7;
  while (!h.projectiles.some((p) => p.from === m) && h.time < 5) run(h, 1 / 60);
  const lead = h.projectiles.find((p) => p.from === m);
  assert.ok(lead && lead.toX > walker.x + 5, 'aimed ahead of the walker');
});

test('Mage: one spell for each enemy unit its hex harms, one draw each, and none for buildings', () => {
  const g = make({ factions: ['men', 'orcs'], kinds: ['human', 'human'] });
  const h = FACTIONS.men.units.mage.traits.hex;
  const mage = guard(g, 0, 'mage', 300, 1400);
  mage.fights = false;
  const fc = h.frogChance, pick = (k) => fc + (1 - fc) * (k + 0.5) / 3;
  const draws = drawsOf(g);
  const hex = (u) => {
    const before = draws.count();
    damage(g, u, 14, { from: mage, owner: 0, team: 0, kind: 'hex', via: 'magic', x: u.x, y: u.y });
    return draws.count() - before;
  };
  const names = ['frog', 'burn', 'slow', 'weak'];
  names.forEach((name, i) => {
    const u = dummy(g, 1, 'conscript', 300 + i * 200, 700);
    draws.load(i === 0 ? fc / 2 : pick(i - 1));
    assert.equal(hex(u), 1, 'one draw');
    assert.equal(u.status[name], h[name], name);
    for (const other of names) if (other !== name) assert.equal(u.status[other], 0, `${name}, and not ${other}`);
    if (name === 'burn') assert.equal(u.burnBy, 0, 'the Mage\'s owner lit it');
  });
  // A building gets no hex, and costs no draw. Nor does a unit the hex sends home.
  g.grant(1, 1000);
  assert.ok(g.command(1, { type: 'build', kind: 'tower', spot: 4 }).ok);
  assert.equal(hex(g.buildings.find((b) => b.kind === 'tower')), 0);
  const goner = spawnUnit(g, 1, 'conscript', 900, 700);
  goner.hp = 5;
  assert.equal(hex(goner), 0);
  assert.ok(goner.dead);
  // A splash: one draw for each unit in it, all of them spelled.
  const knot = [0, 1, 2].map((i) => dummy(g, 1, 'conscript', 1000 + i * 12, 300));
  const before = draws.count();
  splash(g, 1012, 300, 30, 14, { from: mage, owner: 0, team: 0, kind: 'hex', via: 'magic', x: 1012, y: 300 });
  assert.equal(draws.count() - before, 3);
  for (const u of knot) assert.ok(names.some((n) => u.status[n] > 0));
  // Friends are never hexed: the harm never lands.
  const friend = dummy(g, 0, 'conscript', 1200, 1200);
  assert.equal(hex(friend), 0);
  assert.ok(names.every((n) => friend.status[n] === 0));
});

test('a frog does nothing for a while, just as if stunned: no walking, no swinging, and no dodging', () => {
  const g = make({ factions: ['elves', 'men'], kinds: ['human', 'human'] });
  const u = guard(g, 0, 'conscript', 700, 1000);
  dummy(g, 1, 'conscript', 700, 975);
  const walker = spawnUnit(g, 0, 'conscript', 300, 1000, { post: { x: 300, y: 800 } });
  addStatus(u, 'frog', 2);
  addStatus(walker, 'frog', 2);
  const frogged = run(g, 1.9);
  assert.equal(ofType(frogged, 'attack').filter((e) => e.unit === u.id).length, 0, 'no swings');
  assert.equal(walker.y, 1000, 'no steps');
  assert.equal(u.anim, 'idle');
  const after = run(g, 1.5);
  assert.equal(u.status.frog, 0, 'it wears off');
  assert.ok(ofType(after, 'attack').some((e) => e.unit === u.id), 'and it swings again');
  assert.ok(walker.y < 1000, 'and walks again');
  // A Blade Dancer who is a frog cannot dodge.
  const dancer = dummy(g, 0, 'bladedancer', 1100, 1000);
  addStatus(dancer, 'frog', 100);
  const swing = { from: null, owner: 1, team: 1, kind: 'melee', via: 'melee', x: 0, y: 0 };
  for (let i = 0; i < 200; i++) damage(g, dancer, 1, swing);
  assert.equal(ofType(g.takeEvents(), 'dodge').length, 0);
});

// ------------------------------------------------------------------------------------------------
// Special buildings
// ------------------------------------------------------------------------------------------------

test('Moonwell: friends near it mend, 12 a second', () => {
  const g = make({ factions: ['elves', 'men'] });
  buildNow(g, 0, 'special', 1); // at 900, 1560
  const friend = dummy(g, 0, 'conscript', 900, 1380);
  const far = dummy(g, 0, 'conscript', 900, 1300);
  const foe = dummy(g, 1, 'conscript', 1100, 1560);
  for (const u of [friend, far, foe]) u.hp = u.maxHp - 1000;
  const events = run(g, 2);
  assert.ok(near(friend.hp, friend.maxHp - 1000 + 24, 3.1), `mended ${friend.hp - (friend.maxHp - 1000)}`);
  assert.equal(far.hp, far.maxHp - 1000);
  assert.ok(foe.hp <= foe.maxHp - 1000);
  assert.ok(!ofType(events, 'heal').some((e) => e.target === foe.id));
});

test('Bombard: a cannon with a wide hit, which cannot hit what is close', () => {
  const g = make({ factions: ['dwarves', 'men'] });
  const bombard = buildNow(g, 0, 'special', 1); // at 900, 1560
  const a = dummy(g, 1, 'conscript', 900, 1260);
  const b = dummy(g, 1, 'conscript', 930, 1260);
  const events = run(g, 5);
  assert.ok(ofType(events, 'attack').some((e) => e.building === bombard.id && e.kind === 'cannonball'));
  assert.ok(ofType(events, 'boom').some((e) => e.kind === 'cannon' && e.r === 60));
  assert.ok(hitsOn(events, a).length > 0 && hitsOn(events, b).length > 0, 'both took the blast');
  assert.ok(hitsOn(events, a).some((e) => e.dmg > 53 && e.dmg <= 60));
  // Too close.
  const h = make({ factions: ['dwarves', 'men'] });
  const bb = buildNow(h, 0, 'special', 1);
  dummy(h, 1, 'conscript', 985, 1560);    // 73 from its middle to their edge
  const close = run(h, 5);
  assert.equal(ofType(close, 'attack').filter((e) => e.building === bb.id).length, 0);
});

test('Market: earns money and gives a discount, and a second one earns but does not discount twice', () => {
  const g = make({ factions: ['men', 'elves'] });
  const p = g.players[0];
  assert.equal(g.costOf(0, 'archer'), 30);
  const m1 = buildNow(g, 0, 'special', 1);
  run(g, 0.1);
  const pays = FACTIONS.men.buildings.special.traits.income;
  assert.ok(near(p.income, 4 + pays));
  assert.equal(g.costOf(0, 'archer'), Math.round(30 * 0.9));
  assert.equal(g.costOf(0, 'conscript'), Math.round(25 * 0.8 * 0.9));
  assert.equal(g.costOf(0, 'tower'), Math.round(150 * 0.9));
  assert.equal(g.costOf(0, 'special'), Math.round((170 + 50) * 0.9));
  const m2 = buildNow(g, 0, 'special', 0);
  run(g, 0.1);
  assert.ok(near(p.income, 4 + 2 * pays));
  assert.equal(g.costOf(0, 'archer'), Math.round(30 * 0.9), 'one discount');
  raze(g, m1, 1);
  run(g, 0.1);
  assert.ok(near(p.income, 4 + pays));
  assert.equal(g.costOf(0, 'archer'), Math.round(30 * 0.9));
  raze(g, m2, 1);
  run(g, 0.1);
  assert.ok(near(p.income, 4));
  assert.equal(g.costOf(0, 'archer'), 30);
  assert.equal(g.costOf(1, 'archer'), 30, 'only for its owner');
});

test('War Drums: your units near it walk and swing 30% faster', () => {
  const walk = (drums, owner = 0) => {
    const g = make({ factions: ['orcs', 'orcs'] });
    if (drums) buildNow(g, 0, 'special', 1); // at 900, 1560
    const u = spawnUnit(g, owner, 'conscript', 760, 1400, { post: { x: 1000, y: 1400 } });
    if (owner !== 0) { u.fights = false; u.maxHp = u.hp = 1e7; }
    run(g, 0.3); // the drums look round every quarter second
    const x = u.x;
    run(g, 1);
    return u.x - x;
  };
  const plain = walk(false);
  assert.ok(near(walk(true) / plain, 1.3, 0.03), `${walk(true)} against ${plain}`);
  assert.ok(near(walk(true, 1) / walk(false, 1), 1, 0.01), 'not the enemy');
  const swings = (drums) => {
    const g = make({ factions: ['orcs', 'orcs'] });
    if (drums) buildNow(g, 0, 'special', 1);
    const a = guard(g, 0, 'conscript', 900, 1380);
    dummy(g, 1, 'conscript', 900, 1353);
    return ofType(run(g, 12), 'attack').filter((e) => e.unit === a.id).length;
  };
  assert.ok(near(swings(true) / swings(false), 1.3, 0.12));
  // Far away: no drums.
  const g = make({ factions: ['orcs', 'orcs'] });
  buildNow(g, 0, 'special', 1);
  const u = spawnUnit(g, 0, 'conscript', 300, 900, { post: { x: 300, y: 700 } });
  run(g, 0.3);
  const y = u.y;
  run(g, 1);
  assert.ok(near(y - u.y, plain, 1));
});

test('Beehive: bees sting and slow every enemy near it', () => {
  const g = make({ factions: ['woodland', 'men'] });
  buildNow(g, 0, 'special', 1); // at 900, 1560
  const foe = dummy(g, 1, 'conscript', 900, 1400);
  const far = dummy(g, 1, 'conscript', 900, 1340);
  const friend = dummy(g, 0, 'conscript', 960, 1400);
  const events = run(g, 2.05);
  const stings = hitsOn(events, foe);
  assert.equal(stings.length, 4);
  assert.ok(stings.every((e) => e.kind === 'bees' && near(e.dmg, 5)));
  assert.ok(foe.status.slow > 0);
  assert.equal(hitsOn(events, far).length, 0);
  assert.equal(far.status.slow, 0);
  assert.equal(hitsOn(events, friend).length, 0);
});

test('Storm Spire: zaps, and the spark jumps to three more', () => {
  const g = make({ factions: ['elementals', 'men'] });
  const spire = buildNow(g, 0, 'special', 1); // at 900, 1560
  const line = [0, 1, 2, 3, 4].map((i) => dummy(g, 1, 'conscript', 900 + i * 60, 1300));
  const events = run(g, 1);
  assert.ok(ofType(events, 'attack').some((e) => e.building === spire.id && e.kind === 'spark'));
  const chain = ofType(events, 'hit').slice(0, 4).map((e) => [e.target, +e.dmg.toFixed(3)]);
  assert.deepEqual(chain, [[line[0].id, 26], [line[1].id, 18.2], [line[2].id, 12.74], [line[3].id, 8.918]]);
  assert.equal(hitsOn(events, line[4]).length, 0);
});

// ------------------------------------------------------------------------------------------------
// Second special buildings
// ------------------------------------------------------------------------------------------------

test('Fletchery: your shooters, towers, and keep do 15% more harm, and one is enough', () => {
  const g = make({ factions: ['elves', 'men'], kinds: ['human', 'human'] });
  const v = FACTIONS.elves.buildings.special2.traits.volley;
  const archer = guard(g, 0, 'archer', 300, 1000);
  const blade = guard(g, 0, 'bladedancer', 340, 1000);
  const tower = buildNow(g, 0, 'tower', 0);
  const keep = g.buildingById(g.players[0].keep);
  const target = dummy(g, 1, 'conscript', 1100, 700);
  const from = (b) => damage(g, target, 10, { from: b, owner: 0, team: 0, kind: 'arrow', via: 'shot', x: 0, y: 0 });
  const all = () => [archer, blade, tower, keep].map(from);
  assert.deepEqual(all(), [10, 10, 10, 10]);
  const f1 = buildNow(g, 0, 'special2', 1);
  assert.deepEqual(all().map((n) => +n.toFixed(6)), [10 * (1 + v), 10, 10 * (1 + v), 10 * (1 + v)], 'shooters, towers, and the keep; not blades');
  const f2 = buildNow(g, 0, 'special2', 3);
  assert.deepEqual(all().map((n) => +n.toFixed(6)), [10 * (1 + v), 10, 10 * (1 + v), 10 * (1 + v)], 'two do no more than one');
  // Only its owner's.
  const foeArcher = guard(g, 1, 'archer', 1100, 400);
  const mine = dummy(g, 0, 'conscript', 300, 1300);
  assert.equal(damage(g, mine, 10, { from: foeArcher, owner: 1, team: 1, kind: 'arrow', via: 'shot', x: 0, y: 0 }), 10);
  raze(g, f1, 1);
  run(g, 0.05);
  assert.ok(near(from(archer), 10 * (1 + v)), 'one left');
  raze(g, f2, 1);
  run(g, 0.05);
  assert.deepEqual(all(), [10, 10, 10, 10]);
});

test('Fletchery: a real arrow from an elf in reach lands 15% harder', () => {
  const plain = make({ factions: ['elves', 'men'], kinds: ['human', 'human'] });
  const sharp = make({ factions: ['elves', 'men'], kinds: ['human', 'human'] });
  buildNow(sharp, 0, 'special2', 1);
  const arrows = (g) => {
    guard(g, 0, 'archer', 300, 1000);
    const t = dummy(g, 1, 'conscript', 300, 860);
    return hitsOn(run(g, 4), t).map((e) => e.dmg);
  };
  const a = arrows(plain), b = arrows(sharp);
  assert.ok(a.length > 0 && b.length > 0);
  assert.ok(a.every((d) => near(d, FACTIONS.elves.units.archer.dmg)));
  assert.ok(b.every((d) => near(d, FACTIONS.elves.units.archer.dmg * (1 + FACTIONS.elves.buildings.special2.traits.volley))));
});

test('Mason\'s Hut: mends your other buildings near it, 8 a second, but never a keep, itself, or a stranger\'s', () => {
  // On the four-corner field, a friend's tower stands in its reach. It is not the hut's to mend.
  const g = make({ map: FOUR, factions: ['dwarves', 'men', 'dwarves', 'men'], kinds: ['human', 'human', 'human', 'human'] });
  const rate = FACTIONS.dwarves.buildings.special2.traits.repairAura.rate;
  const hut = buildNow(g, 0, 'special2', 1);       // at (560, 1600)
  const friends = buildNow(g, 2, 'tower', 5);      // at (840, 1600): 240 from the hut's edge
  friends.hp = friends.maxHp - 500;
  run(g, 2);
  assert.equal(friends.hp, friends.maxHp - 500, 'not a friend\'s');
  // In TINY, a tower of its own right by the hut.
  const h = make({ factions: ['dwarves', 'men'], kinds: ['human', 'human'] });
  const hut2 = buildNow(h, 0, 'special2', 1);      // at (900, 1560)
  const tower = buildNow(h, 0, 'tower', 3);        // at (880, 1690)
  const far = buildNow(h, 0, 'mine', 0);           // at (500, 1560): 400 off
  const k2 = h.buildingById(h.players[0].keep);    // at (700, 1640): in reach, but a keep
  const going = (h.grant(0, 1000), h.command(0, { type: 'build', kind: 'barracks', spot: 2 }), h.buildings.find((b) => b.kind === 'barracks'));
  for (const b of [hut2, tower, far, k2]) b.hp = b.maxHp - 500;
  const startGoing = going.hp;
  const events = run(h, 2);
  assert.ok(near(tower.hp, tower.maxHp - 500 + 2 * rate, 1.1), `mended ${tower.hp - (tower.maxHp - 500)}`);
  assert.equal(far.hp, far.maxHp - 500);
  assert.equal(k2.hp, k2.maxHp - 500);
  assert.equal(hut2.hp, hut2.maxHp - 500);
  assert.ok(ofType(events, 'heal').some((e) => e.target === tower.id));
  // One going up is left to the builders.
  assert.ok(near(going.hp - startGoing, going.maxHp * (1 - RULES.buildStartHp) * 2 / RULES.buildTime, 0.5));
  // Never past full.
  run(h, 120);
  assert.ok(tower.hp <= tower.maxHp);
  assert.equal(tower.hp, tower.maxHp);
});

test('Snack Bar: one time in four, a beaten war party unit goes back to its reserve, free, if there is room', () => {
  const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  const p = g.players[0];
  const odds = FACTIONS.men.buildings.special2.traits.snack;
  // With no Snack Bar, nothing.
  const lone = spawnUnit(g, 0, 'knight', 300, 1000, { party: 1 });
  damage(g, lone, 1e6, blast(1, 1));
  assert.equal(ofType(g.takeEvents(), 'recruit').length, 0);
  const bar = buildNow(g, 0, 'special2', 1);
  const draws = drawsOf(g);
  // Many beaten, one at a time, the reserve emptied each time.
  let back = 0;
  const n = 400;
  for (let i = 0; i < n; i++) {
    const u = spawnUnit(g, 0, i % 2 ? 'knight' : 'conscript', 300, 1000, { party: 1 });
    const before = draws.count();
    damage(g, u, 1e6, blast(1, 1));
    assert.equal(draws.count() - before, 1, 'one draw for each');
    const got = ofType(g.takeEvents(), 'recruit');
    if (got.length) {
      back++;
      assert.deepEqual(got, [{ type: 'recruit', player: 0, party: 1, unit: u.type, building: bar.id }]);
      assert.deepEqual(p.parties[1].reserve, [u.type]);
      p.parties[1].reserve.length = 0;
    }
  }
  assert.ok(Math.abs(back / n - odds) < 0.06, `${back} of ${n} came back`);
  const quiet = (u, how, why) => {
    const before = draws.count();
    how(u);
    assert.equal(ofType(g.takeEvents(), 'recruit').length, 0, why);
    assert.equal(draws.count() - before, 0, `${why}: and no draw`);
  };
  // Not a unit that retires, nor one of no party (barracks troops, Call to Arms), nor a summoned one.
  quiet(spawnUnit(g, 0, 'conscript', 300, 1000, { party: 1 }), (u) => kill(g, u, null, true), 'retired');
  quiet(spawnUnit(g, 0, 'conscript', 300, 1000, { source: bar.id }), (u) => damage(g, u, 1e6, blast(1, 1)), 'no party');
  const called = spawnUnit(g, 0, 'conscript', 300, 1000, { life: 30 });
  quiet(called, (u) => damage(g, u, 1e6, blast(1, 1)), 'called to arms');
  const summoned = spawnUnit(g, 0, 'conscript', 300, 1000, { party: 1 });
  summoned.def = { ...summoned.def, tags: [...summoned.def.tags, 'summon'], buyable: false };
  quiet(summoned, (u) => damage(g, u, 1e6, blast(1, 1)), 'summoned');
  // Not with the reserve full.
  for (let i = 0; i < RULES.reserveMax; i++) p.parties[1].reserve.push('conscript');
  quiet(spawnUnit(g, 0, 'conscript', 300, 1000, { party: 1 }), (u) => damage(g, u, 1e6, blast(1, 1)), 'a full reserve');
  p.parties[1].reserve.length = 0;
  // Not while wrapped in vines, nor once it falls.
  bar.wrapT = 5;
  quiet(spawnUnit(g, 0, 'conscript', 300, 1000, { party: 1 }), (u) => damage(g, u, 1e6, blast(1, 1)), 'wrapped');
  bar.wrapT = 0;
  raze(g, bar, 1);
  quiet(spawnUnit(g, 0, 'conscript', 300, 1000, { party: 1 }), (u) => damage(g, u, 1e6, blast(1, 1)), 'gone');
  run(g, 0.1);
  invariants(g);
});

test('Snack Bar: a party at the cap that comes back for a snack is still at the cap, not over it', () => {
  const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  const p = g.players[0];
  buildNow(g, 0, 'special2', 1);
  g.grant(0, 5000);
  // A full house: a full reserve, and the rest on the map.
  while (g.command(0, { type: 'recruit', unit: 'conscript', party: 2 }).ok);
  const crowd = [];
  for (let i = p.pop; i < p.popCap; i++) crowd.push(spawnUnit(g, 0, 'conscript', 200 + (i % 10) * 30, 900 + Math.floor(i / 10) * 30, { party: 0, post: { x: 200 + (i % 10) * 30, y: 900 + Math.floor(i / 10) * 30 } }));
  run(g, 0.05);
  assert.equal(p.pop, p.popCap);
  let back = 0;
  for (const u of crowd) {
    damage(g, u, 1e6, blast(1, 1));
    back += ofType(g.takeEvents(), 'recruit').length;
    run(g, 0.02);
    invariants(g);
  }
  assert.ok(back > 0, 'some came back');
  assert.equal(p.parties[0].reserve.length, back);
  assert.ok(p.pop <= p.popCap);
  // And cannot be bought over the cap.
  assert.equal(g.canBuy(0, 'conscript').ok, p.pop + 1 <= p.popCap);
});

test('Rude Totem: enemies near it hit softer', () => {
  const g = make({ factions: ['orcs', 'men'], kinds: ['human', 'human'] });
  buildNow(g, 0, 'special2', 1); // at 900, 1560
  const foe = dummy(g, 1, 'conscript', 900, 1400);
  const far = dummy(g, 1, 'conscript', 900, 1300);
  const friend = dummy(g, 0, 'conscript', 960, 1400);
  run(g, 0.5);
  assert.ok(foe.status.weak > 0, 'near: weak');
  assert.equal(far.status.weak, 0, 'far: not');
  assert.equal(friend.status.weak, 0, 'a friend: not');
  // It really hits softer.
  const swing = (u) => damage(g, friend, 10, { from: u, owner: 1, team: 1, kind: 'melee', via: 'melee', x: 0, y: 0 });
  foe.def = { ...foe.def, dmg: 10 };
  far.def = { ...far.def, dmg: 10 };
  assert.ok(near(swing(foe), 10 * RULES.status.weak));
  assert.ok(near(swing(far), 10));
  // It wears off a little after leaving.
  foe.x = 300; foe.px = 300;
  run(g, FACTIONS.orcs.buildings.special2.traits.scare.seconds + 0.3);
  assert.equal(foe.status.weak, 0);
});

test('Scarecrow: enemies near it go for it first, rams and all, but not over a wall, not while wrapped, and not off a fight', () => {
  const g = make({ factions: ['woodland', 'men'], kinds: ['human', 'human'] });
  const crow = buildNow(g, 0, 'special2', 1); // at 900, 1560
  crow.hp = crow.maxHp = 1e9;
  assert.deepEqual(g.decoys, [crow]);
  // A tempting target of ours a few steps in front of each of them, not yet in reach.
  const bait = dummy(g, 0, 'conscript', 900, 1300);
  const foe = guard(g, 1, 'conscript', 900, 1345);
  const farFoe = guard(g, 1, 'conscript', 900, 1230);
  const ram = guard(g, 1, 'ram', 700, 1380);
  for (const u of [foe, farFoe, ram]) u.maxHp = u.hp = 1e7;
  run(g, 0.4);
  assert.equal(foe.tgt, crow, 'near it: the Scarecrow, not the unit beside it');
  assert.equal(farFoe.tgt, bait, 'farther off: the unit');
  assert.equal(ram.tgt, crow, 'a ram goes for it rather than the keep');
  // Wrapped in vines, it is nothing special.
  crow.wrapT = 30;
  run(g, 1);
  assert.equal(foe.tgt, bait);
  // Toe to toe with the bait now, it fights on when the vines let go...
  crow.wrapT = 0;
  run(g, 0.4);
  assert.equal(foe.tgt, bait, 'a unit in a fight stays in it');
  // ...and goes back to the Scarecrow once it has nobody in reach.
  bait.x = bait.px = 300;
  run(g, 0.4);
  assert.equal(foe.tgt, crow);
  // It falls, and is off the list.
  raze(g, crow, 1);
  run(g, 0.1);
  assert.deepEqual(g.decoys, []);
  assert.equal(g.buildingById(crow.id), null);
});

test('Scarecrow: one put up beside a fight leaves the foes busy in it, and pulls in the rest', () => {
  // It once pulled everyone off the fight, so an army fighting beside it took no harm at all.
  const g = make({ factions: ['woodland', 'men'], kinds: ['human', 'human'] });
  // Two of ours that stand and take it, by spot 1 (900, 1560), and foes already hitting them.
  const bait = [dummy(g, 0, 'conscript', 900, 1420), dummy(g, 0, 'conscript', 960, 1420)];
  const foes = [guard(g, 1, 'conscript', 900, 1395), guard(g, 1, 'archer', 930, 1280)];
  for (const u of foes) u.maxHp = u.hp = 1e7;
  const before = run(g, 1);
  assert.ok(foes.every((u) => bait.includes(u.tgt)), 'busy with the bait');
  assert.ok(bait.some((b) => hitsOn(before, b).length > 0), 'and in reach of it');
  // Up goes the Scarecrow, near enough to all of them. Then one more foe comes along, with the
  // bait in sight but not in reach.
  const crow = buildNow(g, 0, 'special2', 1);
  crow.hp = crow.maxHp = 1e9;
  const late = guard(g, 1, 'conscript', 1080, 1400);
  late.maxHp = late.hp = 1e7;
  for (const u of [...foes, late]) assert.ok(Math.hypot(u.x - crow.x, u.y - crow.y) - crow.radius < crow.def.traits.decoy);
  const after = run(g, 5);
  assert.ok(foes.every((u) => bait.includes(u.tgt)), 'the busy ones fight on');
  assert.ok(bait.some((b) => hitsOn(after, b).length > 0));
  assert.equal(late.tgt, crow, 'the late one goes for the Scarecrow');
  assert.ok(hitsOn(after, crow).length > 0);
});

test('Scarecrow: a wall keeps it from a melee unit outside, but not from a shooter in range or a flier, and a catapult will not go for it too close', () => {
  const g = make({ factions: ['woodland', 'men'], kinds: ['human', 'human'] });
  const crow = buildNow(g, 0, 'special2', 1); // at 900, 1560, in the South Yard
  crow.hp = crow.maxHp = 1e9;
  g.grant(0, 1000);
  assert.ok(g.command(0, { type: 'wall', zone: 0 }).ok);
  run(g, RULES.buildTime + 0.1);
  const w = g.walls[0];
  assert.equal(w.built, 1);
  for (const id of w.gates) { const b = g.buildingById(id); b.hp = b.maxHp = 1e9; }
  // Outside the ring, but near enough to the Scarecrow.
  const out = { x: 1150, y: 1600 };
  assert.ok(Math.hypot(out.x - w.x, out.y - w.y) > w.r);
  const melee = guard(g, 1, 'conscript', out.x, out.y);
  const shooter = guard(g, 1, 'archer', 1100, 1600);
  // One that flies takes no notice of the wall.
  const flier = guard(g, 1, 'conscript', out.x, out.y - 60);
  flier.def = { ...flier.def, traits: { ...flier.def.traits, flies: true } };
  refreshUnit(g, flier);
  for (const u of [melee, shooter, flier]) u.maxHp = u.hp = 1e7;
  const events = run(g, 2, 1 / 60, () => noneStepIn(g));
  assert.notEqual(melee.tgt, crow, 'not over the wall');
  assert.equal(shooter.tgt, crow, 'a shooter in reach shoots over');
  assert.equal(flier.tgt, crow, 'a flier goes over');
  assert.ok(Math.hypot(flier.x - w.x, flier.y - w.y) < w.r && hitsOn(events, crow).length > 0);
  // A catapult right by it cannot hit it, so it is no lure.
  const h = make({ factions: ['woodland', 'men'], kinds: ['human', 'human'] });
  const c2 = buildNow(h, 0, 'special2', 1);
  c2.hp = c2.maxHp = 1e9;
  const cat = guard(h, 1, 'catapult', 900, 1440);
  cat.maxHp = cat.hp = 1e7;
  run(h, 0.4);
  assert.notEqual(cat.tgt, c2);
});

test('Humming Crystal: your action and your super come back 25% sooner, and one is enough', () => {
  const g = make({ factions: ['elementals', 'men'], kinds: ['human', 'human'], options: { roundTime: 600 } });
  const p = g.players[0];
  const q = FACTIONS.elementals.buildings.special2.traits.quicken;
  const fa = FACTIONS.elementals.action.cooldown, fs = FACTIONS.elementals.super.cooldown;
  assert.deepEqual([p.action.max, p.super.max], [fa, fs]);
  const c1 = buildNow(g, 0, 'special2', 1);
  assert.ok(near(p.action.max, fa * (1 - q)) && near(p.super.max, fs * (1 - q)));
  const c2 = buildNow(g, 0, 'special2', 0);
  assert.ok(near(p.action.max, fa * (1 - q)) && near(p.super.max, fs * (1 - q)), 'two do no more than one');
  g.applyUpgrade(0, 'b_quick');
  assert.ok(near(p.action.max, fa * (1 - q) * (1 - UPGRADES.b_quick.amount)), 'Quick Thinking on top, for the action');
  assert.ok(near(p.super.max, fs * (1 - q)), 'but not the super');
  // It really comes back sooner.
  assert.ok(zap(g, 0, 700, 900).ok);
  run(g, fs * (1 - q) + 0.1);
  assert.equal(p.super.cooldown, 0);
  raze(g, c1, 1);
  raze(g, c2, 1);
  run(g, 0.05);
  assert.ok(near(p.super.max, fs));
  assert.ok(near(p.action.max, fa * (1 - UPGRADES.b_quick.amount)));
});

// ------------------------------------------------------------------------------------------------
// Supers
// ------------------------------------------------------------------------------------------------

test('Nutria Hutch: four guard nutria on posts round it, who chase only so far, are each replaced 6 seconds after going home, and go home with it', () => {
  const g = make({ factions: ['nutria', 'men'], kinds: ['human', 'human'] });
  const h = FACTIONS.nutria.buildings.special.traits.guards;
  const hutch = buildNow(g, 0, 'special', 1);   // at (900, 1560)
  run(g, 0.1);
  const guards = hutch.guards.map((x) => x.unit);
  assert.equal(guards.length, h.count);
  for (const [i, u] of guards.entries()) {
    assert.deepEqual([u.type, u.party, u.source, u.life, u.job, u.leash], ['nutria', null, null, 0, 'post', h.range]);
    const post = hutch.guards[i];
    assert.deepEqual([u.post.x, u.post.y], [post.x, post.y]);
    assert.ok(Math.hypot(post.x - hutch.x, post.y - hutch.y) < hutch.radius + 30, 'round the hutch');
  }
  assert.equal(g.players[0].pop, 0, 'they take no room');
  run(g, 20);
  assert.equal(g.units.filter((u) => u.type === 'nutria').length, h.count, 'four, and no more');
  // One is beaten: its post is filled again 6 seconds later.
  kill(g, guards[0], 1);
  run(g, h.every - 0.1);
  assert.equal(g.units.filter((u) => u.type === 'nutria').length, h.count - 1);
  run(g, 0.2);
  assert.equal(g.units.filter((u) => u.type === 'nutria').length, h.count);
  const fresh = hutch.guards[0].unit;
  assert.ok(fresh !== guards[0] && !fresh.dead);
  assert.deepEqual([fresh.post.x, fresh.post.y], [hutch.guards[0].x, hutch.guards[0].y]);
  // All four beaten at once: each post keeps its own time, so all four are back 6 seconds later,
  // not one every 6 seconds. Two a second apart come back a second apart.
  for (const post of hutch.guards) kill(g, post.unit, 1);
  run(g, h.every - 0.1);
  assert.equal(g.units.filter((u) => u.type === 'nutria').length, 0);
  run(g, 0.2);
  assert.equal(g.units.filter((u) => u.type === 'nutria').length, h.count, 'all back at once');
  kill(g, hutch.guards[1].unit, 1);
  run(g, 1);
  kill(g, hutch.guards[2].unit, 1);
  run(g, h.every - 1 - 0.1);
  assert.equal(g.units.filter((u) => u.type === 'nutria').length, h.count - 2);
  run(g, 0.2);
  assert.equal(g.units.filter((u) => u.type === 'nutria').length, h.count - 1, 'the first one back');
  run(g, 1);
  assert.equal(g.units.filter((u) => u.type === 'nutria').length, h.count, 'and the second, a second later');
  // A runner comes by: they bite it, chase it no farther than their leash, and go back to their posts.
  const runner = spawnUnit(g, 1, 'conscript', 900, 1400, { post: { x: 200, y: 1000 } });
  runner.maxHp = runner.hp = 1e7;
  runner.fights = false;
  let farthest = 0;
  const events = run(g, 12, 1 / 60, () => {
    for (const p of hutch.guards) if (p.unit) farthest = Math.max(farthest, Math.hypot(p.unit.x - p.x, p.unit.y - p.y));
  });
  assert.ok(hitsOn(events, runner).some((e) => e.kind === 'melee'), 'they bite');
  assert.ok(farthest <= h.range + 30, `they chase no farther than their leash: ${farthest.toFixed(0)}`);
  for (const p of hutch.guards) assert.ok(Math.hypot(p.unit.x - p.x, p.unit.y - p.y) < 16, 'back on their posts');
  // The hutch falls: its guards go home, not beaten.
  const lost = g.players[0].stats.lost;
  const now = hutch.guards.map((x) => x.unit);
  raze(g, hutch, 1);
  const gone = ofType(g.takeEvents(), 'death');
  assert.equal(gone.length, h.count);
  assert.ok(gone.every((e) => e.retired) && now.every((u) => u.dead));
  assert.equal(g.players[0].stats.lost, lost);
  run(g, 10);
  assert.equal(g.units.filter((u) => u.type === 'nutria').length, 0);
});

test('Mud Wallow: enemies near it walk slower', () => {
  const g = make({ factions: ['nutria', 'men'] });
  const m = FACTIONS.nutria.buildings.special2.traits.mire;
  buildNow(g, 0, 'special2', 1);   // at (900, 1560)
  const foe = dummy(g, 1, 'conscript', 900, 1300);    // edge 248 out
  const far = dummy(g, 1, 'conscript', 900, 1250);    // edge 298 out
  const friend = dummy(g, 0, 'conscript', 1000, 1500);
  run(g, 0.5);
  assert.ok(foe.status.slow > 0 && foe.status.slow <= m.seconds);
  assert.equal(far.status.slow, 0);
  assert.equal(friend.status.slow, 0);
  assert.ok(near(speedOf(g, foe), foe.def.speed * RULES.status.slow));
});

test('Moon Dial: your units near it hit 20% harder, never your foes, and it does not stack with an Alpha or another dial', () => {
  const g = make({ factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  const m = FACTIONS.werewolves.buildings.special.traits.moonlight;
  buildNow(g, 0, 'special', 1);   // at (900, 1560)
  const pal = guard(g, 0, 'conscript', 900, 1380);
  const palTarget = dummy(g, 1, 'conscript', 900, 1353);
  const far = guard(g, 0, 'conscript', 300, 1000);
  const farTarget = dummy(g, 1, 'conscript', 300, 973);
  const militia = guard(g, 1, 'conscript', 1100, 1450);
  militia.maxHp = militia.hp = 1e7;
  const militiaTarget = dummy(g, 0, 'conscript', 1100, 1423);
  let events = run(g, 3);
  assert.ok(hitsOn(events, palTarget).length > 0 && hitsOn(events, palTarget).every((e) => near(e.dmg, pal.def.dmg * (1 + m.dmg))));
  assert.ok(hitsOn(events, farTarget).every((e) => near(e.dmg, far.def.dmg)));
  assert.ok(hitsOn(events, militiaTarget).length > 0 && hitsOn(events, militiaTarget).every((e) => near(e.dmg, 10)), 'not for foes');
  // An Alpha beside it, and a second dial: still 20%.
  dummy(g, 0, 'alpha', 950, 1380);
  buildNow(g, 0, 'special', 3);   // at (880, 1690)
  events = run(g, 3);
  assert.ok(hitsOn(events, palTarget).length > 0 && hitsOn(events, palTarget).every((e) => near(e.dmg, pal.def.dmg * (1 + m.dmg))), 'no stacking');
});

test('Dog Groomer: your units walk 12% faster, and one is enough', () => {
  const g = make({ factions: ['werewolves', 'men'] });
  const groom = FACTIONS.werewolves.buildings.special2.traits.groom;
  const scruff = guard(g, 0, 'conscript', 300, 1000);
  const militia = guard(g, 1, 'conscript', 300, 600);
  assert.ok(near(speedOf(g, scruff), scruff.def.speed));
  buildNow(g, 0, 'special2', 1);
  assert.ok(near(speedOf(g, scruff), scruff.def.speed * (1 + groom)));
  assert.ok(near(speedOf(g, guard(g, 0, 'archer', 300, 1100)), FACTIONS.werewolves.units.archer.speed * (1 + groom)), 'new ones too');
  buildNow(g, 0, 'special2', 3);
  assert.ok(near(speedOf(g, scruff), scruff.def.speed * (1 + groom)), 'one is enough');
  assert.ok(near(speedOf(g, militia), militia.def.speed), 'not for foes');
  // Knocked down, both: back to the usual.
  for (const b of g.buildings.filter((x) => x.kind === 'special2')) raze(g, b, 1);
  assert.ok(near(speedOf(g, scruff), scruff.def.speed));
});

test('Wishing Well: earns 2 Wishes a second, and friends near it mend 6 a second', () => {
  const g = make({ factions: ['mythical', 'men'] });
  const sb = FACTIONS.mythical.buildings.special.traits;
  buildNow(g, 0, 'special', 1);   // at (900, 1560)
  run(g, 0.1);
  assert.ok(near(g.players[0].income, RULES.idleIncome + sb.income));
  assert.equal(g.players[0].mods.discount, 1, 'it gives no discount');
  const friend = dummy(g, 0, 'conscript', 900, 1400);
  const foe = dummy(g, 1, 'conscript', 1050, 1560);
  for (const u of [friend, foe]) u.hp = u.maxHp - 1000;
  run(g, 2);
  assert.ok(near(friend.hp, friend.maxHp - 1000 + sb.healAura.rate * 2, sb.healAura.rate * RULES.auraTick + 0.01), `mended ${friend.hp - (friend.maxHp - 1000)}`);
  assert.ok(foe.hp <= foe.maxHp - 1000);
});

test('Sphinx: every 8 seconds a riddle, and the enemies near it stop to think for 1.5 seconds', () => {
  const g = make({ factions: ['mythical', 'men'] });
  const r = FACTIONS.mythical.buildings.special2.traits.riddle;
  const sphinx = buildNow(g, 0, 'special2', 1);   // at (900, 1560)
  const foe = dummy(g, 1, 'conscript', 900, 1400);   // edge 148 out
  const far = dummy(g, 1, 'conscript', 900, 1300);   // edge 248 out
  const friend = dummy(g, 0, 'conscript', 1000, 1560);
  const riddles = [], stuns = [];
  let last = foe.status.stun;
  run(g, 2 * r.every + 1, 1 / 60, () => {
    if (foe.status.stun > last + 0.5) { riddles.push(g.time); stuns.push(foe.status.stun); }
    last = foe.status.stun;
    assert.equal(far.status.stun + friend.status.stun, 0);
  });
  assert.equal(riddles.length, 2, `riddles at ${riddles.map((t) => t.toFixed(2))}`);
  assert.ok(near(riddles[1] - riddles[0], r.every, 0.02));
  assert.ok(near(sphinx.auraT, r.every - (g.time - riddles[1]), 0.02), 'auraT says when the next one comes');
  assert.ok(near(stuns[0], r.stun, 0.02) && near(stuns[1], r.stun, 0.02), `stunned for ${stuns}`);
});

const ALL_HUMAN = ['human', 'human', 'human', 'human'];

test('Moonrise: every unit on your side, yours and your friends\', wherever it is, is mended all the way', () => {
  const g = make({ map: FOUR, factions: ['elves', 'men', 'orcs', 'dwarves'], kinds: ALL_HUMAN });
  const mine = dummy(g, 0, 'conscript', 300, 1200), far = dummy(g, 0, 'archer', 1300, 100);
  const friend = dummy(g, 2, 'conscript', 1100, 1200), foe = dummy(g, 1, 'conscript', 700, 400);
  for (const u of [mine, far, friend, foe]) u.hp = u.maxHp * 0.2;
  const events = [];
  assert.ok(zap(g, 0, 700, 900).ok);
  events.push(...g.takeEvents());
  for (const u of [mine, far, friend]) assert.equal(u.hp, u.maxHp);
  assert.equal(foe.hp, foe.maxHp * 0.2, 'not a foe');
  assert.ok(ofType(events, 'heal').some((e) => e.target === far.id));
  assert.deepEqual(ofType(events, 'super'), [{ type: 'super', player: 0, id: 'moonrise', x: 700, y: 900 }]);
  assert.equal(g.players[0].super.active, 0, 'it is over at once');
});

test('Gerald pops up anywhere, walls or no walls, knocks on the buildings near him one by one, and goes home on time', () => {
  const g = make({ factions: ['dwarves', 'men'], kinds: ['human', 'human'] });
  const s = FACTIONS.dwarves.super;
  // The North Yard, walled, with a tower in it.
  g.grant(1, 3000);
  assert.ok(g.command(1, { type: 'wall', zone: 1 }).ok);
  const tower = buildNow(g, 1, 'tower', 4);   // at (500, 240)
  const w = g.walls[0];
  assert.equal(w.built, 1);
  tower.hp = 100;
  const keep = g.buildingById(g.players[1].keep);
  // Right inside the wall.
  g.takeEvents();
  assert.ok(zap(g, 0, 500, 330).ok);
  const spawned = ofType(g.takeEvents(), 'spawn');
  assert.equal(spawned.length, 1);
  const gerald = g.unitById(spawned[0].unit);
  assert.deepEqual([gerald.type, gerald.party, gerald.source, gerald.life, gerald.def.pop], ['gerald', null, null, s.life, 0]);
  assert.ok(Math.hypot(gerald.x - w.x, gerald.y - w.y) < w.r, 'inside the wall');
  assert.equal(g.players[0].super.active, s.life);
  gerald.maxHp = gerald.hp = 1e7;   // the keep and the tower shoot back; he has a job to do
  const events = [];
  const at = (t) => run(g, t, 1 / 60, () => noneStepIn(g));
  events.push(...at(5));
  assert.ok(tower.dead, 'the tower first');
  assert.ok(ofType(events, 'razed').some((e) => e.building === tower.id && e.by === 0));
  events.push(...at(3));
  const next = gerald.tgt;
  assert.ok(next && next !== tower && next.owner === 1 && next.kind !== undefined, 'then the next one');
  assert.ok(hitsOn(events, next).length > 0);
  assert.ok(keep && !keep.dead);
  // Home on time, not beaten.
  events.push(...at(s.life - 8 - 0.2));
  assert.ok(!gerald.dead);
  events.push(...at(0.4));
  assert.ok(gerald.dead);
  assert.deepEqual(ofType(events, 'death').find((e) => e.unit === gerald.id).retired, true);
  assert.equal(g.players[0].stats.lost, 0);
  assert.equal(g.players[0].super.active, 0);
  // Anywhere means anywhere: off the edge of the map, he comes up at it.
  const h = make({ factions: ['dwarves', 'men'], kinds: ['human', 'human'] });
  assert.ok(zap(h, 0, -500, 99999).ok);
  const g2 = h.units.find((u) => u.type === 'gerald');
  assert.ok(g2 && g2.x >= 0 && g2.y <= h.map.height);
  // Sent home early, his super is over early too.
  damage(h, g2, 1e7, blast(1, 1));
  assert.equal(h.players[0].super.active, 0);
  assert.equal(h.players[0].stats.lost, 1);
});

test('Packed Lunch: for 8 seconds no unit of yours goes home, whatever hits it, and then it ends', () => {
  const g = make({ map: FOUR, factions: ['men', 'elementals', 'men', 'dwarves'], kinds: ALL_HUMAN });
  const s = FACTIONS.men.super;
  const at = (x, y, key = 'conscript', owner = 0) => { const u = spawnUnit(g, owner, key, x, y, { post: { x, y } }); u.fights = false; return u; };
  const blown = at(300, 1200), burnt = at(600, 1200), splashed = [at(900, 1200), at(925, 1200)], cut = at(300, 1000);
  const meteored = [at(700, 700), at(720, 700, 'archer')];
  const friend = at(1100, 1200, 'conscript', 2);
  assert.ok(zap(g, 0, 700, 900).ok);
  assert.equal(g.players[0].super.active, s.duration);
  damage(g, blown, 1e6, blast(1, 1));
  assert.deepEqual([blown.dead, blown.hp], [false, 1], 'a blast leaves it at 1');
  burnt.hp = 5;
  addStatus(burnt, 'burn', 20, 1);
  splash(g, 912, 1200, 60, 1e6, { from: null, owner: 3, team: 1, kind: 'rock', via: 'siege', x: 912, y: 1200 });
  const ogre = { from: { owner: 1, type: 'x', def: { traits: {}, tags: ['melee'], vsBuildings: 1 }, boost: { dmg: 1 }, status: { weak: 0 }, ranged: false }, owner: 1, team: 1, kind: 'melee', via: 'melee', x: 0, y: 0 };
  for (let i = 0; i < 20; i++) damage(g, cut, 77, ogre);
  act(g, 1, 710, 700);   // a meteor
  run(g, 3);
  for (const u of [blown, burnt, ...splashed, cut, ...meteored]) assert.ok(!u.dead && u.hp >= 1 - 1e-9, `${u.type} ${u.id} is still out, at ${u.hp}`);
  assert.ok(burnt.hp < 2 && meteored.every((u) => u.hp < u.maxHp), 'they were hurt all the same');
  // Only theirs: a friend's unit is not in the lunch.
  damage(g, friend, 1e6, blast(1, 1));
  assert.ok(friend.dead);
  // Then it ends, and a burn finishes the job.
  run(g, s.duration - 3 + 0.1);
  assert.equal(g.players[0].super.active, 0);
  addStatus(blown, 'burn', 5, 1);
  run(g, 1);
  assert.ok(blown.dead && burnt.dead, 'once lunch is over, home they go');
  damage(g, cut, 1e6, blast(1, 1));
  assert.ok(cut.dead);
});

test('The Whole Family: four Grunts pour out of your gate and march on the nearest enemy keep, free', () => {
  const g = make({ factions: ['orcs', 'men'], kinds: ['human', 'human'] });
  const s = FACTIONS.orcs.super;
  const p = g.players[0];
  const gate = g.nav.nodes.get(TINY.slots[0].node);
  const foeKeep = g.buildingById(g.players[1].keep);
  g.takeEvents();
  assert.ok(zap(g, 0, 0, 0).ok);
  const fam = g.units.filter((u) => u.owner === 0 && u.type === s.unit);
  assert.equal(fam.length, s.count);
  for (const u of fam) {
    assert.deepEqual([u.party, u.source, u.life, u.job, u.goal], [null, null, 0, 'march', foeKeep]);
    assert.ok(Math.hypot(u.x - gate.x, u.y - gate.y) < 120, 'out of the gate');
  }
  run(g, 0.1);
  assert.equal(p.pop, 0, 'they take no room');
  const y0 = fam.reduce((a, u) => a + u.y, 0);
  run(g, 5);
  assert.ok(fam.reduce((a, u) => a + u.y, 0) < y0 - s.count * 200, 'off up the road');
  assert.equal(g.players[0].stats.trained, 0);
  // With an enemy ring over the road just out of the gate (no real map has one), they step out
  // on the near side of it.
  const h = make({ factions: ['orcs', 'men'], kinds: ['human', 'human'] });
  const ring = { id: 9999, zone: 2, owner: 1, team: 1, x: gate.x, y: gate.y - 60, r: 45, gates: [], built: 1, dead: false };
  h.walls.push(ring);
  h.takeEvents();
  assert.ok(zap(h, 0, 0, 0).ok);
  const out = ofType(h.takeEvents(), 'spawn');
  assert.equal(out.length, s.count);
  for (const e of out) assert.ok(Math.hypot(e.x - ring.x, e.y - ring.y) >= ring.r, 'outside the ring');
  h.walls.length = 0;
});

test('The Whole Family: an orc on a friend\'s couch sends them out of the friend\'s gate, and they go on when their keep falls', () => {
  const g = make({ map: FOUR, factions: ['orcs', 'men', 'elves', 'men'], kinds: ALL_HUMAN });
  // Player 0's keep falls: they sleep at player 2's.
  damage(g, g.buildingById(g.players[0].keep), 1e7, blast(1, 1));
  assert.ok(g.players[0].exiled);
  const host = g.nav.nodes.get(FOUR.slots[2].node);
  assert.ok(zap(g, 0, 0, 0).ok);
  const fam = g.units.filter((u) => u.owner === 0);
  assert.equal(fam.length, FACTIONS.orcs.super.count);
  for (const u of fam) assert.ok(Math.hypot(u.x - host.x, u.y - host.y) < 120, 'out of the host\'s gate');
  const goal = fam[0].goal;
  assert.equal(goal, g.buildingById(g.players[3].keep), 'the nearest enemy keep to the host');
  // Their keep falls: on to the next.
  damage(g, goal, 1e7, blast(0, 0));
  run(g, 1);
  for (const u of fam) assert.equal(u.goal, g.buildingById(g.players[1].keep));
});

test('Overgrowth: vines stop enemy buildings in the circle (towers, barracks, auras, shooters, and Markets), then let go', () => {
  const g = make({ factions: ['woodland', 'dwarves'], kinds: ['human', 'human'] });
  const s = FACTIONS.woodland.super;
  // The dwarves' yard: a tower, a barracks, a Bombard, and a Mason's Hut, all by their keep.
  const tower = buildNow(g, 1, 'tower', 4);      // at (500, 240)
  const barracks = buildNow(g, 1, 'barracks', 5); // at (900, 240)
  const bombard = buildNow(g, 1, 'special', 6);  // at (520, 110)
  const hut = buildNow(g, 1, 'special2', 7);     // at (880, 110)
  const keep = g.buildingById(g.players[1].keep);
  // Something for the keep, the tower, and the Bombard to shoot at.
  dummy(g, 0, 'conscript', 700, 420);
  dummy(g, 0, 'conscript', 500, 420);
  g.takeEvents();
  const before = run(g, 4);
  const shots = (b, ev) => ofType(ev, 'attack').filter((e) => e.building === b.id).length;
  for (const b of [tower, bombard, keep]) assert.ok(shots(b, before) > 0, `${b.kind} shoots`);
  barracks.hp -= 300;
  assert.ok(zap(g, 0, 700, 200).ok);
  for (const b of [tower, barracks, bombard, hut]) assert.equal(b.wrapT, s.duration, b.kind);
  assert.equal(keep.wrapT, s.keepDuration);
  assert.deepEqual(g.areas.filter((a) => a.kind === 'overgrowth').map((a) => [a.r, a.duration, a.owner]), [[s.radius, s.duration, 0]]);
  assert.equal(g.players[0].super.active, s.duration);
  const trainAt = barracks.train, barracksHp = barracks.hp;
  const quiet = run(g, s.keepDuration - 0.2);
  for (const b of [tower, bombard, keep]) assert.equal(shots(b, quiet), 0, `${b.kind} wrapped`);
  assert.equal(barracks.train, trainAt, 'no training');
  assert.equal(ofType(quiet, 'spawn').length, 0);
  assert.equal(barracks.hp, barracksHp, 'no mending');
  // The keep shakes free first.
  const keepFree = run(g, 1);
  assert.equal(keep.wrapT, 0);
  assert.ok(shots(keep, keepFree) > 0, 'the keep shoots again');
  assert.equal(shots(tower, keepFree), 0, 'the tower is still wrapped');
  // Then everything else.
  run(g, s.duration - s.keepDuration - 1.3);
  assert.ok(tower.wrapT > 0);
  const free = run(g, 3);
  for (const b of [tower, barracks, bombard, hut]) assert.equal(b.wrapT, 0);
  assert.ok(shots(tower, free) > 0 && shots(bombard, free) > 0, 'shooting again');
  assert.ok(barracks.hp > barracksHp, 'mended again');
  assert.ok(barracks.train > trainAt || ofType(free, 'spawn').length > 0, 'training again');
  assert.equal(g.players[0].super.active, 0);
  assert.equal(g.areas.filter((a) => a.kind === 'overgrowth').length, 0);
});

test('Overgrowth: a wrapped Market earns nothing and gives no discount, and a wrapped mine still digs', () => {
  const g = make({ factions: ['woodland', 'men'], kinds: ['human', 'human'] });
  const p = g.players[1];
  const market = buildNow(g, 1, 'special', 4);
  buildNow(g, 1, 'mine', 5);
  run(g, 0.1);
  const pays = FACTIONS.men.buildings.special.traits.income;
  const full = p.income;
  const price = g.costOf(1, 'archer');
  assert.ok(zap(g, 0, 700, 200).ok);
  run(g, 0.1);
  assert.ok(near(p.income, full - pays), 'the Market stops; the mine digs on');
  assert.equal(g.costOf(1, 'archer'), 30, 'no discount');
  run(g, FACTIONS.woodland.super.duration);
  assert.equal(market.wrapT, 0);
  assert.ok(near(p.income, full));
  assert.equal(g.costOf(1, 'archer'), price);
  // The vines never wrap their own side's buildings.
  const own = buildNow(g, 0, 'tower', 0);
  assert.ok(zap(g, 0, own.x, own.y).ok);
  assert.equal(own.wrapT, 0);
  assert.equal(g.buildingById(g.players[0].keep).wrapT, 0);
});

test('Static Shock: every enemy unit on the map gets a jolt and a stun, and nobody else', () => {
  const g = make({ map: FOUR, factions: ['elementals', 'men', 'orcs', 'dwarves'], kinds: ALL_HUMAN });
  const s = FACTIONS.elementals.super;
  const foes = [dummy(g, 1, 'conscript', 200, 200), dummy(g, 3, 'conscript', 1300, 300), dummy(g, 1, 'archer', 700, 1700)];
  const shield = dummy(g, 3, 'shieldbeard', 1000, 1000);
  const friends = [dummy(g, 0, 'conscript', 300, 1500), dummy(g, 2, 'conscript', 1000, 1500)];
  g.takeEvents();
  assert.ok(zap(g, 0, 700, 900).ok);
  const events = g.takeEvents();
  for (const u of foes) {
    assert.deepEqual(hitsOn(events, u).map((e) => [e.kind, e.dmg]), [['spark', s.dmg]]);
    assert.equal(u.status.stun, s.stun);
  }
  assert.deepEqual(hitsOn(events, shield).map((e) => e.dmg), [s.dmg * 0.5], 'it is magic: a Shieldbeard takes half');
  for (const u of friends) {
    assert.equal(hitsOn(events, u).length, 0);
    assert.equal(u.status.stun, 0);
  }
  assert.equal(ofType(events, 'hit').length, foes.length + 1, 'no buildings');
});

test('The Big Chew: for 15 seconds nutria units do four times the harm to buildings, on top of Orange Teeth, and no more to units', () => {
  const g = make({ factions: ['nutria', 'men'] });
  const s = FACTIONS.nutria.super, st = FACTIONS.nutria.static;
  const tower = buildNow(g, 1, 'tower', 4);
  tower.hp = tower.maxHp = 1e6;
  const hand = guard(g, 0, 'conscript', 300, 1000);
  const foe = dummy(g, 1, 'conscript', 1000, 1000);
  const blow = { from: hand, owner: 0, team: 0, kind: 'melee', via: 'melee', x: 0, y: 0 };
  const usual = 10 * 0.5 * (1 + st.buildings);
  assert.ok(near(damage(g, tower, 10, blow), usual));
  assert.ok(zap(g, 0, 0, 0).ok, 'the cursor does not matter');
  assert.equal(g.players[0].super.active, s.duration);
  assert.ok(near(damage(g, tower, 10, blow), usual * s.mult));
  assert.ok(near(damage(g, tower, 10, { ...blow, via: 'shot' }), usual * s.mult), 'shots too');
  assert.ok(near(damage(g, foe, 10, blow), 10), 'units take the usual');
  assert.ok(near(damage(g, tower, 10, blast(0, 0)), 10), 'an action is not a unit');
  run(g, s.duration - 0.1);
  assert.ok(near(damage(g, tower, 10, blow), usual * s.mult));
  run(g, 0.2);
  assert.equal(g.players[0].super.active, 0);
  assert.ok(near(damage(g, tower, 10, blow), usual), 'and it ends');
});

test('Full Moon: for 15 seconds every werewolf unit, wherever it is, hits 50% harder, walks 30% faster, and gets twice the snack', () => {
  const g = make({ factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  const s = FACTIONS.werewolves.super, st = FACTIONS.werewolves.static;
  const wolf = guard(g, 0, 'conscript', 300, 300);   // nowhere near the cursor
  const militia = guard(g, 1, 'conscript', 1100, 200);
  const foe = dummy(g, 1, 'conscript', 1000, 1000);
  const mine = dummy(g, 0, 'conscript', 1000, 1200);
  const blow = (from, via = 'melee') => ({ from, owner: from.owner, team: from.team, kind: via, via, x: 0, y: 0 });
  // How far a Scruff walks in a second, out east where nothing is.
  const pace = () => {
    const w = spawnUnit(g, 0, 'conscript', 1250, 1500, { post: { x: 1250, y: 1260 } });
    w.fights = false;
    run(g, 0.25);
    const y0 = w.y;
    run(g, 1);
    kill(g, w, null, true);
    return y0 - w.y;
  };
  const speed = FACTIONS.werewolves.units.conscript.speed;
  assert.ok(near(pace(), speed, 0.5));
  assert.ok(zap(g, 0, 700, 900).ok);
  assert.equal(g.players[0].super.active, s.duration);
  assert.ok(near(damage(g, foe, 10, blow(wolf, 'shot')), 10 * (1 + s.dmg)));
  wolf.hp = wolf.maxHp - 100;
  damage(g, foe, 10, blow(wolf));
  assert.ok(near(wolf.hp, wolf.maxHp - 100 + 10 * (1 + s.dmg) * st.share * s.snack), `got back ${wolf.hp - (wolf.maxHp - 100)}`);
  assert.ok(near(damage(g, mine, 10, blow(militia)), 10), 'not for foes');
  assert.ok(near(pace(), speed * (1 + s.speed), 0.5), 'they walk faster');
  run(g, s.duration - 1.25 + 0.1);
  assert.equal(g.players[0].super.active, 0);
  assert.ok(near(damage(g, foe, 10, blow(wolf, 'shot')), 10), 'and it ends');
  assert.ok(near(pace(), speed, 0.5));
});

test('Call Mom: a dragon flies from home over the cursor and on, scorching each enemy near her once, buildings harder, a keep half, and friends never', () => {
  const g = make({ factions: ['mythical', 'men'], kinds: ['human', 'human'] });
  const s = FACTIONS.mythical.super;
  g.zones[2].owner = 1;
  const tower = buildNow(g, 1, 'tower', 8);   // at (540, 900)
  tower.def = { ...tower.def, shoots: null };
  const home = g.buildingById(g.players[0].keep);
  const aim = { x: 540, y: 900 };
  const d = Math.hypot(aim.x - home.x, aim.y - home.y);
  const ux = (aim.x - home.x) / d, uy = (aim.y - home.y) / d;
  const at = (along, side) => [home.x + ux * along - uy * side, home.y + uy * along + ux * side];
  const close = dummy(g, 1, 'conscript', ...at(300, 60));
  const edge = dummy(g, 1, 'conscript', ...at(500, s.reach + 10));      // its edge 88 off her way
  const wide = dummy(g, 1, 'conscript', ...at(500, s.reach + 20));      // its edge 98 off
  const beyond = dummy(g, 1, 'conscript', ...at(d + s.beyond + 120, 0));
  const friend = dummy(g, 0, 'conscript', ...at(400, 0));
  g.takeEvents();
  assert.ok(zap(g, 0, aim.x, aim.y).ok);
  const area = g.areas.find((a) => a.kind === 'dragon');
  const length = d + s.beyond;
  assert.ok(area && area.owner === 0 && area.r === s.reach && area.d === 0);
  assert.deepEqual([area.fromX, area.fromY], [home.x, home.y]);
  assert.ok(near(area.toX, home.x + ux * length) && near(area.toY, home.y + uy * length));
  assert.ok(near(area.heading, Math.atan2(uy, ux)));
  assert.ok(near(g.players[0].super.active, length / s.speed));
  let events = run(g, 1);
  assert.ok(near(area.d, s.speed, 8), `she got ${area.d}`);
  assert.ok(near(area.x, home.x + ux * area.d) && near(area.y, home.y + uy * area.d), 'she is where she has got to');
  assert.deepEqual(hitsOn(events, close).filter((e) => e.kind === 'dragon').map((e) => e.dmg), [s.dmg]);
  assert.ok(close.status.burn > 0 && close.burnBy === 0);
  assert.equal(hitsOn(events, edge).length, 0, 'not there yet');
  events = [...events, ...run(g, length / s.speed)];
  assert.ok(!g.areas.includes(area), 'she is gone');
  assert.equal(g.players[0].super.active, 0);
  const scorched = (u) => hitsOn(events, u).filter((e) => e.kind === 'dragon').map((e) => e.dmg);
  assert.deepEqual(scorched(close), [s.dmg], 'once each');
  assert.deepEqual(scorched(edge), [s.dmg]);
  assert.deepEqual(scorched(wide), []);
  assert.deepEqual(scorched(beyond), []);
  assert.deepEqual(scorched(tower), [s.buildingDmg]);
  assert.equal(hitsOn(events, friend).length + hitsOn(events, home).length, 0);
  // A keep takes half. She flies over the enemy keep from home.
  const k = g.buildingById(g.players[1].keep);
  assert.ok(zap(g, 0, k.x, k.y).ok);
  events = run(g, 4);
  assert.deepEqual(scorched(k), [s.buildingDmg * s.keepShare]);
  // She stays over the map, and a cursor right on the keep still sends her somewhere.
  assert.ok(zap(g, 0, home.x, g.map.height).ok);
  const low = g.areas.find((a) => a.kind === 'dragon');
  assert.ok(near(low.toY, g.map.height) && low.length <= g.map.height - home.y + 1e-9);
  run(g, 1);
  assert.ok(zap(g, 0, home.x, home.y).ok);
  assert.ok(g.areas.some((a) => a.kind === 'dragon' && a.length > 0 && Number.isFinite(a.heading)));
  run(g, 5);
  invariants(g);
});

// TINY's middle zone, walled: a ring of 300 round (700, 900), with gates on the road at (700, 600)
// and (700, 1200). Nothing stands in it. Player 1 gets it, and the wall, and the gates are made
// too strong to fall unless a test wants them to.
function walledMiddle(g, { strong = true } = {}) {
  g.zones[2].owner = 1;
  g.grant(1, 1000);
  assert.ok(g.command(1, { type: 'wall', zone: 2 }).ok);
  const w = g.walls.find((x) => x.zone === 2);
  run(g, RULES.buildTime + 0.05);
  assert.equal(w.built, 1);
  if (strong) for (const id of w.gates) { const b = g.buildingById(id); b.hp = b.maxHp = 1e9; }
  g.takeEvents();
  return w;
}
const inside = (w, u) => Math.hypot(u.x - w.x, u.y - w.y) < w.r;
// Fails if any unit stepped into an enemy wall this step from outside it.
function noneStepIn(g, where = '') {
  for (const w of g.walls) {
    if (w.built < 1) continue;
    for (const u of g.units) {
      if (u.team === w.team || u.flies) continue;
      assert.ok(!inside(w, u) || Math.hypot(u.px - w.x, u.py - w.y) < w.r, `${where} ${u.faction} ${u.type} ${u.id} stepped into the wall at t=${g.time.toFixed(2)}`);
    }
  }
}

test('Mama Nutria at an enemy wall: her pups take posts beside hers, outside it, and stay by her', () => {
  // Her post 10 outside the ring, on a side with no gate. A pup's post a little way off hers, but
  // inside the ring, would leave her and walk round to a gate.
  const g = make({ factions: ['nutria', 'men'], kinds: ['human', 'human'] });
  const w = walledMiddle(g);
  const l = FACTIONS.nutria.units.mama.traits.litter;
  const mom = guard(g, 0, 'mama', w.x + w.r + 10, w.y);
  mom.def = { ...mom.def, dmg: 0 };
  mom.fights = false;
  mom.maxHp = mom.hp = 1e7;
  run(g, l.every * l.max + 4, 1 / 60, () => noneStepIn(g, 'pups'));
  const pups = g.units.filter((u) => u.type === 'pup');
  assert.equal(pups.length, l.max);
  for (const u of pups) {
    assert.ok(!inside(w, u.post), `pup ${u.id}: its post is outside the wall`);
    assert.ok(Math.hypot(u.x - mom.x, u.y - mom.y) < 60, `pup ${u.id}: beside her, ${Math.hypot(u.x - mom.x, u.y - mom.y).toFixed(0)} off`);
    assert.ok(!u.sieging && !u.tgt, `pup ${u.id}: not off to a gate`);
  }
});

test('Griffin: flies over buildings, but does not stop on one, so a crowd at a keep can be bitten back', () => {
  // A Griffin standing still on an enemy keep (pushed there by a crowd, say) is pushed off it, as
  // anyone is. One flying over it is not.
  const g = make({ factions: ['mythical', 'men'], kinds: ['human', 'human'] });
  const keep = g.buildingById(g.players[1].keep);
  keep.def = { ...keep.def, shoots: null };
  keep.maxHp = keep.hp = 1e7;
  const griffins = [-20, 20].map((dx) => {
    const u = spawnUnit(g, 0, 'griffin', keep.x + dx, keep.y + 30);
    u.maxHp = u.hp = 1e7;
    return u;
  });
  const militia = [0, 1, 2].map((i) => guard(g, 1, 'conscript', keep.x - 40 + i * 40, keep.y + 160));
  for (const u of militia) u.maxHp = u.hp = 1e7;
  let deepest = Infinity;
  const events = run(g, 6, 1 / 60, () => {
    for (const u of griffins) deepest = Math.min(deepest, Math.hypot(u.x - keep.x, u.y - keep.y));
  });
  for (const u of griffins) assert.ok(Math.hypot(u.x - keep.x, u.y - keep.y) >= keep.radius + u.radius - 0.5, 'off the keep');
  assert.ok(deepest >= keep.radius, `pushed off at once: ${deepest.toFixed(0)} from its middle`);
  assert.ok(griffins.every((u) => hitsOn(events, u).some((e) => e.kind === 'melee')), 'and the Militia bite back');
});

test('nothing gets into a wall: not crowds, chases, pushes, posts, actions, Coats, Keg Runners, swarms, pups, or the frightened', () => {
  for (const faction of FACTION_ORDER) {
    const g = make({ factions: [faction, 'men'], kinds: ['human', 'human'] });
    const w = walledMiddle(g);
    // Defenders inside, to chase and to be chased.
    for (let i = 0; i < 10; i++) {
      const x = 640 + (i % 5) * 30, y = 860 + Math.floor(i / 5) * 60;
      const u = guard(g, 1, i % 2 ? 'archer' : 'conscript', x, y);
      u.maxHp = u.hp = 1e7;
    }
    // A crowd of every kind all round, every one of them wanting the middle.
    const r = makeRng(1);
    const keys = FACTIONS[faction].unitOrder;
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2, d = w.r + 20 + r() * 150;
      const u = spawnUnit(g, 0, keys[i % keys.length], w.x + Math.cos(a) * d, w.y + Math.sin(a) * d, { post: { x: w.x + (r() - 0.5) * 100, y: w.y + (r() - 0.5) * 100 } });
      u.maxHp = u.hp = i % 7 ? 1e5 : 20;   // a few go home soon, and a Coat lets its goblins out
    }
    let acted = 0;
    run(g, 40, 1 / 60, (i) => {
      if (i % 120 === 0) {
        // The action, just outside the ring, and everyone told to the middle again now and then.
        const a = r() * Math.PI * 2, d = w.r + 5 + r() * 40;
        if (act(g, 0, w.x + Math.cos(a) * d, w.y + Math.sin(a) * d).ok) acted++;
        if (i % 600 === 0) g.command(0, { type: 'order', party: null, x: w.x, y: w.y });
      }
      noneStepIn(g, faction);
    });
    invariants(g);
    assert.ok(acted > 0);
    assert.ok(g.walls.includes(w));
    // A Griffin flies over walls: that is what it is for.
    assert.equal(g.units.filter((u) => u.owner === 0 && !u.flies && inside(w, u)).length, 0, `${faction}: nobody of theirs is in`);
  }
});

test('Call to Arms cannot be called inside an enemy wall, and its Militia turn up outside one', () => {
  const g = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  const w = walledMiddle(g);
  dummy(g, 0, 'conscript', 1120, 900);   // someone near, to shout to
  ready(g, 0);
  assert.deepEqual(g.command(0, { type: 'action', x: 900, y: 900 }), { ok: false, reason: 'wall' });
  assert.equal(g.players[0].action.cooldown, 0, 'and the cooldown does not start');
  g.takeEvents();
  // Just outside is fine. Some of the posts round that spot are inside: they stand on the ring instead.
  assert.ok(g.command(0, { type: 'action', x: w.x + w.r + 10, y: 900 }).ok);
  const spawned = ofType(g.takeEvents(), 'spawn');
  assert.equal(spawned.length, FACTIONS.men.action.count);
  for (const e of spawned) assert.ok(Math.hypot(e.x - w.x, e.y - w.y) >= w.r, 'outside the ring');
  run(g, 10, 1 / 60, () => noneStepIn(g));
  assert.ok(g.units.every((u) => u.owner !== 0 || !inside(w, u)));
  // A wall going up is not a wall yet.
  const h = make({ factions: ['men', 'men'], kinds: ['human', 'human'] });
  h.zones[2].owner = 1;
  h.grant(1, 1000);
  h.command(1, { type: 'wall', zone: 2 });
  dummy(h, 0, 'conscript', 1120, 900);
  assert.ok(act(h, 0, 900, 900).ok);
});

test('a Keg Runner runs round a wall to a gate, and goes boom there', () => {
  const g = make({ factions: ['dwarves', 'men'], kinds: ['human', 'human'] });
  const w = walledMiddle(g, { strong: false });
  // A tower behind the wall, right in front of him: he cannot get at it, so he goes for a gate.
  const tower = buildNow(g, 1, 'tower', 9);   // at (860, 900)
  tower.hp = tower.maxHp = 1e9;
  const keg = spawnUnit(g, 0, 'kegrunner', 1150, 900, { post: { x: 700, y: 900 } });
  keg.maxHp = keg.hp = 1e7;
  const events = run(g, 30, 1 / 60, () => noneStepIn(g));
  const boom = events.find((e) => e.type === 'boom' && e.kind === 'keg');
  assert.ok(boom, 'he went boom');
  const gates = w.gates.map((id) => g.byId.get(id));
  assert.ok(gates.some((b) => Math.hypot(boom.x - b.x, boom.y - b.y) < b.radius + keg.radius + 20), 'at a gate');
  assert.ok(hitsOn(events, gates.find((b) => Math.hypot(boom.x - b.x, boom.y - b.y) < 80)).length > 0);
  assert.equal(hitsOn(events, tower).length, 0, 'not the tower over the wall');
});

test('goblins hop out of a Coat on its own side of a wall', () => {
  const g = make({ factions: ['orcs', 'men'], kinds: ['human', 'human'] });
  const w = walledMiddle(g);
  // A Coat pushing at the ring, east of the middle, as close as it can get.
  const coat = spawnUnit(g, 0, 'goblinstack', w.x + w.r + 30, w.y + 4, { post: { x: w.x, y: w.y } });
  run(g, 3, 1 / 60, () => noneStepIn(g));
  assert.ok(Math.hypot(coat.x - w.x, coat.y - w.y) < w.r + 2, 'it is right at the ring');
  g.takeEvents();
  damage(g, coat, 1e6, blast(1, 1));
  const hopped = ofType(g.takeEvents(), 'spawn');
  assert.equal(hopped.length, 3);
  for (const e of hopped) assert.ok(Math.hypot(e.x - w.x, e.y - w.y) >= w.r, 'outside the wall');
  run(g, 3, 1 / 60, () => noneStepIn(g));
});

test('a Nutria Swarm cannot be called inside an enemy wall, and its nutria pop up outside one', () => {
  const g = make({ factions: ['nutria', 'men'], kinds: ['human', 'human'] });
  const w = walledMiddle(g);
  ready(g, 0);
  assert.deepEqual(g.command(0, { type: 'action', x: 900, y: 900 }), { ok: false, reason: 'wall' });
  assert.equal(g.players[0].action.cooldown, 0, 'and the cooldown does not start');
  g.takeEvents();
  // Just outside is fine. The posts round that spot that are inside go on the ring instead.
  assert.ok(g.command(0, { type: 'action', x: w.x + w.r + 10, y: 900 }).ok);
  const spawned = ofType(g.takeEvents(), 'spawn');
  assert.equal(spawned.length, FACTIONS.nutria.action.count);
  for (const e of spawned) assert.ok(Math.hypot(e.x - w.x, e.y - w.y) >= w.r, 'outside the ring');
  run(g, 10, 1 / 60, () => noneStepIn(g));
  assert.ok(g.units.every((u) => u.owner !== 0 || !inside(w, u)));
});

// ------------------------------------------------------------------------------------------------
// Dungeons and the special rules
// ------------------------------------------------------------------------------------------------

// Units of a party made round a dungeon's door and sent in. They go in at the next zone tick.
function delve(g, owner, keys, d = g.dungeons[0]) {
  const us = keys.map((k, i) => {
    const x = d.x + ((i % 4) - 1.5) * 26, y = d.y + 40 + Math.floor(i / 4) * 26;
    return spawnUnit(g, owner, k, x, y, { party: 0, post: { x, y } });
  });
  assert.ok(g.command(owner, { type: 'order', party: 0, x: d.x, y: d.y }).ok);
  return us;
}

test('going into a dungeon sets nothing off, and nor does going home from one but the Snack Bar: no burst, no goblins, no draws', () => {
  for (const faction of ['elementals', 'orcs', 'men']) {
    const g = make({ map: TINY_DEN, factions: [faction, 'men'], kinds: ['human', 'human'] });
    const d = g.dungeons[0];
    // Unstable is the elementals' own; orcs bring a Coat; men put up a Snack Bar.
    const bar = faction === 'men' ? buildNow(g, 0, 'special2', 1) : null;
    delve(g, 0, [faction === 'orcs' ? 'goblinstack' : 'conscript', 'conscript']);
    g.takeEvents();
    const draws = drawsOf(g);
    const events = run(g, 0.3);
    assert.equal(d.inside.length, 2, faction);
    for (const t of ['boom', 'death', 'spawn', 'recruit', 'hit']) assert.equal(ofType(events, t).length, 0, `${faction}: no ${t} going in`);
    assert.equal(draws.count(), 0, `${faction}: not one draw going in`);
    // Home for a snack, the two of them, one blow after another. A Snack Bar has a go at each (one
    // draw apiece): the first grabs a snack and pops back into the reserve, the second does not.
    const odds = FACTIONS.men.buildings.special2.traits.snack;
    if (bar) draws.load(odds / 2, (1 + odds) / 2);
    for (const r of d.inside) r.hp = 1;
    const home = run(g, 1.5);
    const said = ofType(home, 'dungeon').map((e) => e.phase);
    assert.deepEqual(said, ['snack', 'snack', 'fail'], faction);
    for (const t of ['boom', 'death', 'spawn', 'hit']) assert.equal(ofType(home, t).length, 0, `${faction}: no ${t} coming home`);
    assert.equal(draws.count(), bar ? 2 : 0, `${faction}: draws`);
    const back = ofType(home, 'recruit');
    if (bar) {
      assert.deepEqual(back.map((e) => [e.player, e.party, e.unit, e.building]), [[0, 0, 'conscript', bar.id]]);
      assert.deepEqual(g.players[0].parties[0].reserve, ['conscript'], 'back in the reserve');
    } else {
      assert.equal(back.length, 0, `${faction}: no recruit coming home`);
      assert.deepEqual(g.players[0].parties[0].reserve, [], `${faction}: nobody back in the reserve`);
    }
    assert.equal(g.players[0].stats.lost, 2);
    invariants(g);
  }
});

test('Packed Lunch keeps the units in a dungeon from going home while it lasts, and only while it lasts', () => {
  const D = RULES.dungeon;
  const g = make({ map: TINY_DEN, factions: ['men', 'orcs'], kinds: ['human', 'human'] });
  const d = g.dungeons[0];
  d.hp = d.maxHp = 1e9;
  delve(g, 0, ['conscript', 'conscript']);
  run(g, 0.3);
  assert.equal(d.inside.length, 2);
  d.inside[0].hp = 5;   // one blow from home
  zap(g, 0, 700, 900);
  const lunch = FACTIONS.men.super.duration;
  assert.equal(g.players[0].super.active, lunch);
  let events = run(g, lunch - 0.5);
  assert.equal(ofType(events, 'dungeon').length, 0, 'nobody goes home');
  assert.ok(d.inside.length === 2 && near(d.inside[0].hp, 1, 1e-9), `the front holds on at ${d.inside[0].hp}`);
  invariants(g);
  // Lunch is over: the next blow sends it home.
  events = run(g, 0.5 + D.tick + 0.05);
  assert.deepEqual(ofType(events, 'dungeon').map((e) => [e.phase, e.unit]), [['snack', 'conscript']]);
  assert.equal(d.inside.length, 1);
  invariants(g);
});

test('statuses stay outside a dungeon: a unit comes out with none, and its burn hurts nobody in there', () => {
  const g = make({ map: TINY_DEN, factions: ['men', 'elementals'], kinds: ['human', 'human'] });
  const d = g.dungeons[0];
  const [u] = delve(g, 0, ['veteran']);
  addStatus(u, 'burn', 8, 1);
  addStatus(u, 'slow', 8);
  addStatus(u, 'weak', 8);
  run(g, 0.3);
  assert.equal(d.inside.length, 1);
  const hp = d.inside[0].hp;
  d.hp = 1;
  drawsOf(g).load(0);   // money, not armor
  const events = run(g, 0.5);
  assert.ok(ofType(events, 'dungeon').some((e) => e.phase === 'loot'));
  assert.equal(d.inside.length, 0);
  const [out] = g.units.filter((x) => x.owner === 0);
  assert.ok(out && out !== u);
  assert.equal(out.hp, hp, 'no burn while in there, and no blow from the monster before it was beaten');
  assert.ok(Object.values(out.status).every((v) => v === 0), JSON.stringify(out.status));
  assert.equal(out.burnBy, null);
  invariants(g);
});

test('in a dungeon a Treesinger mends the unit at the front by her rate, and does no harm herself', () => {
  const D = RULES.dungeon, f = FACTIONS.elves.units;
  const g = make({ map: TINY_DEN, factions: ['elves', 'men'], kinds: ['human', 'human'] });
  const d = g.dungeons[0];
  d.hp = d.maxHp = 1e9;
  delve(g, 0, ['treesinger', 'conscript']);
  run(g, 0.3);
  assert.deepEqual(d.inside.map((r) => r.key), ['conscript', 'treesinger'], 'she stands behind');
  const front = d.inside[0], singer = d.inside[1];
  front.hp = 50;
  run(g, 2);
  // Four blows: each time she mends, and then the monster hits.
  const rate = f.treesinger.traits.healer.rate;
  assert.ok(near(front.hp, 50 + 4 * (rate - D.dmg) * D.tick, 1e-6), `${front.hp}`);
  assert.equal(singer.hp, f.treesinger.hp);
  assert.ok(near(1e9 - d.hp, 4 * (f.conscript.dmg / f.conscript.cd) * D.tick, 1e-6), 'only the Glade Guard hits');
  // She mends the front up to its health, and no further.
  run(g, 10);
  assert.ok(front.hp <= front.maxHp && front.hp > front.maxHp - D.dmg * D.tick - 1e-6);
});

test('Static Shock and Frenzy reach units on the map, not units in a dungeon', () => {
  for (const [faction, what] of [['elementals', 'super'], ['orcs', 'action']]) {
    const g = make({ map: TINY_DEN, factions: ['men', faction], kinds: ['human', 'human'] });
    const d = g.dungeons[0];
    d.hp = d.maxHp = 1e9;
    // Blue's in for a Shock ("every enemy unit on the map"); Red's are in for its own Frenzy.
    const who = faction === 'elementals' ? 0 : 1;
    delve(g, who, ['conscript']);
    run(g, 0.3);
    assert.equal(d.inside.length, 1);
    d.inside[0].hp = 40;
    const before = JSON.stringify(d.inside);
    if (what === 'super') zap(g, 1, 700, 900); else act(g, 1, 700, 900);
    assert.equal(JSON.stringify(d.inside), before, `${faction}'s ${what}`);
  }
});

test('Moonrise mends every unit on its side wherever it is, in a dungeon too, and nobody else\'s', () => {
  for (const [who, mended] of [[1, true], [0, false]]) {
    const g = make({ map: TINY_DEN, factions: ['men', 'elves'], kinds: ['human', 'human'] });
    const d = g.dungeons[0];
    d.hp = d.maxHp = 1e9;
    delve(g, who, ['conscript', 'archer']);
    run(g, 0.3);
    assert.equal(d.inside.length, 2);
    for (const r of d.inside) r.hp = 20;
    g.takeEvents();
    zap(g, 1, 700, 900);
    if (mended) assert.ok(d.inside.every((r) => r.hp === r.maxHp), JSON.stringify(d.inside));
    else assert.ok(d.inside.every((r) => r.hp === 20), 'not the other side\'s');
    assert.equal(ofType(g.takeEvents(), 'heal').length, 0, 'quietly: nothing in there to see');
    invariants(g);
  }
});

// ------------------------------------------------------------------------------------------------
// The newest factions in a dungeon
// ------------------------------------------------------------------------------------------------

// Keeps the fight in a dungeon from going on, for a look at what else reaches in there.
const still = (d) => () => { d.fightT = 0; };

test('wild nutria, Hutch guards, and pups never go into a dungeon: pups wait at the door, none hop out while Mama is in there, and hers are still hers when she comes out', () => {
  const L = FACTIONS.nutria.units.mama.traits.litter;
  const g = make({ map: TINY_DEN, factions: ['nutria', 'men'], kinds: ['human', 'human'] });
  const p = g.players[0], d = g.dungeons[0];
  d.hp = d.maxHp = 1e9;
  // Mama a little way off the door, in party 0, with her three pups about.
  const mama = spawnUnit(g, 0, 'mama', d.x - 120, d.y + 60, { party: 0, post: { x: d.x - 120, y: d.y + 60 } });
  run(g, L.max * L.every + 0.1);
  const pups = g.units.filter((u) => u.type === 'pup');
  assert.equal(pups.length, L.max);
  // A Hutch in the middle, one of its guards sent to stand on the door, and a swarm round it.
  g.zones[2].owner = 0;
  const hutch = buildNow(g, 0, 'special', 9);
  run(g, 0.1);
  const guards = hutch.guards.map((post) => post.unit);
  assert.equal(guards.length, 4);
  holdAt(g, guards[0], d.x, d.y + 30);
  assert.ok(act(g, 0, d.x, d.y).ok);
  const wild = g.units.filter((u) => u.wild);
  assert.equal(wild.length, FACTIONS.nutria.action.count);
  // One pup goes home, so her clock is running. The party goes in, and only Mama of it.
  kill(g, pups[0], null);
  assert.ok(g.command(0, { type: 'order', party: 0, x: d.x, y: d.y }).ok);
  let events = run(g, 6);
  assert.ok(mama.dead && d.state === 'busy');
  assert.deepEqual(d.inside.map((r) => r.key), ['mama']);
  assert.deepEqual(ofType(events, 'dungeon').map((e) => [e.phase, e.unit]), [['enter', 'mama']]);
  const left = pups.slice(1);
  for (const u of [...left, ...guards, ...wild]) assert.ok(!u.dead, `${u.type} ${u.id} is still out`);
  for (const u of left) assert.ok(Math.hypot(u.x - d.x, u.y - d.y) < 120, `pup ${u.id} waits at the door`);
  assert.ok(Math.hypot(guards[0].x - d.x, guards[0].y - d.y) < 40, 'the guard stands on the door, and stays out');
  assert.deepEqual([p.parties[0].count, p.parties[0].inside, p.parties[0].state], [1 + left.length, 1, 'delving'], 'the pups are in her party');
  const rec = d.inside[0];
  assert.deepEqual(rec.pups, left.map((u) => u.id), 'her record knows her pups');
  assert.ok(rec.litterT > 0 && rec.litterT < L.every, `and her clock: ${rec.litterT}`);
  invariants(g);
  // In there, no pup hops out, however long she stays.
  events = run(g, 3 * L.every, 1 / 60, still(d));
  assert.equal(ofType(events, 'spawn').filter((e) => g.unitById(e.unit)?.type === 'pup').length, 0, 'no pups from in there');
  // She wins, and comes out with the two pups still about, and her clock where it stopped.
  d.hp = 1;
  drawsOf(g).load(0);   // money
  events = run(g, 0.6);
  const out = g.units.find((u) => u.type === 'mama');
  assert.ok(out && out !== mama);
  assert.deepEqual(out.pups.map((u) => u.id), left.map((u) => u.id), 'her pups');
  // So the next pup comes when her clock says, and only one, for three about.
  const outAt = g.time, born = [];
  run(g, 2 * L.every, 1 / 60, () => { for (const u of g.units) if (u.type === 'pup' && !pups.includes(u) && !born.some((b) => b.u === u)) born.push({ u, t: g.time }); });
  assert.equal(born.length, 1, 'three about, and no more');
  assert.ok(near(born[0].t - outAt, L.every - rec.litterT, 0.6), `the next one ${(born[0].t - outAt).toFixed(2)} s after she came out`);
  invariants(g);
});

test('a Phoenix beaten in a dungeon comes straight back in there, at the front, once; out again, it keeps its one comeback, and any armor it won', () => {
  const share = FACTIONS.mythical.units.phoenix.traits.reborn;
  const g = make({ map: TINY_DEN, factions: ['mythical', 'men'], kinds: ['human', 'human'] });
  const p = g.players[0], d = g.dungeons[0];
  d.hp = d.maxHp = 1e9;
  const [used, fresh] = delve(g, 0, ['phoenix', 'phoenix']);
  used.reborn = true;   // this one has come back once already, on the map
  run(g, 0.3);
  assert.equal(d.inside.length, 2);
  assert.deepEqual(d.inside.map((r) => r.reborn), [false, true], 'the fresh one is nearer the door, so in front');
  const front = d.inside[0];
  // The monster's next blow sends the fresh one home. (No blow goes right through: Hard to Believe draws high.)
  const draws = drawsOf(g);
  let loaded = 0;
  const blowUntil = (phase) => {
    const out = [];
    for (let i = 0; i < 120 && !out.some((e) => e.type === 'dungeon' && e.phase === phase); i++) {
      if (draws.count() >= loaded) { draws.load(0.99); loaded++; }   // one at a time, so none is left over
      out.push(...run(g, 1 / 60));
    }
    return ofType(out, 'dungeon');
  };
  front.hp = 1;
  assert.deepEqual(blowUntil('snack').map((e) => [e.phase, e.unit]), [['snack', 'phoenix'], ['rise', 'phoenix']]);
  assert.equal(d.inside.length, 2);
  assert.ok(d.inside[0] === front && front.reborn && near(front.hp, front.maxHp * share), 'back at the front, with its share of its health');
  assert.equal(p.stats.lost, 1, 'it was beaten, all the same');
  // Again: home for good this time, and the one behind is at the front. It came back once already.
  front.hp = 1;
  assert.deepEqual(blowUntil('snack').map((e) => e.phase), ['snack']);
  assert.equal(d.inside.length, 1);
  assert.ok(d.inside[0].reborn);
  invariants(g);
  // It wins armor, and comes out wearing it, its comeback used.
  d.hp = 1;
  draws.load((RULES.dungeon.loot.gold + RULES.dungeon.loot.armor / 2));   // armor
  const events = run(g, 0.6);
  assert.ok(ofType(events, 'dungeon').some((e) => e.phase === 'loot' && e.loot === 'armor'));
  const [bird] = g.units.filter((u) => u.owner === 0 && u.type === 'phoenix');
  assert.ok(bird && bird.reborn && bird.armored);
  g.takeEvents();
  kill(g, bird, 1);
  assert.equal(ofType(g.takeEvents(), 'spawn').length, 0, 'no second comeback');
  // One with armor and its comeback still to come, beaten on the map, comes back in its armor.
  const armored = guard(g, 0, 'phoenix', 300, 1200);
  armored.armored = true;
  armored.maxHp *= 1 + RULES.dungeon.armor;
  armored.hp = armored.maxHp;
  g.takeEvents();
  kill(g, armored, 1);
  const back = g.unitById(ofType(g.takeEvents(), 'spawn')[0].unit);
  assert.ok(back.reborn && back.armored && near(back.maxHp, armored.maxHp) && near(back.hp, armored.maxHp * share));
  run(g, 0.1);
  invariants(g);
});

test('in a dungeon Hard to Believe lets 12% of the monster\'s blows go right through, one draw a blow, and only for the Mythical Creatures', () => {
  const D = RULES.dungeon, st = FACTIONS.mythical.static;
  for (const faction of ['mythical', 'men']) {
    const g = make({ map: TINY_DEN, factions: [faction, 'orcs'], kinds: ['human', 'human'] });
    const d = g.dungeons[0];
    d.hp = d.maxHp = 1e9;
    delve(g, 0, ['veteran']);
    run(g, 0.3);
    assert.equal(d.inside.length, 1);
    const r = d.inside[0], hp = r.hp;
    const draws = drawsOf(g);
    // Four blows: the first and third go right through (for the Mythical Creatures).
    draws.load(st.chance / 2, 0.99, st.chance / 2, 0.99);
    const events = run(g, 2);
    const landed = faction === 'mythical' ? 2 : 4;
    assert.ok(near(hp - r.hp, landed * D.dmg * D.tick, 1e-9), `${faction}: ${hp - r.hp}`);
    assert.equal(draws.count(), faction === 'mythical' ? 4 : 0, `${faction}: draws`);
    assert.equal(ofType(events, 'dodge').length, 0, 'quietly: nothing in there to see');
  }
});

test('Midnight Snack and a Full Moon reach werewolves in a dungeon: biters get their share back, shooters do not, and in a Full Moon they hit half again as hard and snack twice as much', () => {
  const D = RULES.dungeon, f = FACTIONS.werewolves, U = f.units;
  const g = make({ map: TINY_DEN, factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  const d = g.dungeons[0];
  d.hp = d.maxHp = 1e9;
  delve(g, 0, ['archer', 'conscript']);
  run(g, 0.3);
  assert.deepEqual(d.inside.map((r) => r.key), ['conscript', 'archer'], 'the Scruff in front, the Stick Flinger behind');
  const [scruff, flinger] = d.inside;
  const bite = U.conscript.dmg / U.conscript.cd, shot = U.archer.dmg / U.archer.cd;
  const heals = [];
  const four = (moon) => {
    scruff.hp = flinger.hp = 50;
    const was = d.hp;
    heals.push(...ofType(run(g, 2), 'heal'));
    const hit = (1 + (moon ? f.super.dmg : 0)) * D.tick;
    assert.ok(near(was - d.hp, 4 * (bite + shot) * hit, 1e-6), `the monster took ${was - d.hp}`);
    const snack = bite * hit * f.static.share * (moon ? f.super.snack : 1);
    assert.ok(near(scruff.hp, 50 + 4 * (snack - D.dmg * D.tick), 1e-6), `the Scruff is at ${scruff.hp}`);
    assert.equal(flinger.hp, 50, 'a shot is no snack');
  };
  four(false);
  zap(g, 0, 700, 900);
  assert.equal(g.players[0].super.active, f.super.duration);
  four(true);
  // Never past full health, and none for what the monster did not have left.
  scruff.hp = scruff.maxHp;
  heals.push(...ofType(run(g, 0.5), 'heal'));
  assert.ok(scruff.hp < scruff.maxHp);
  const before = scruff.hp;
  d.hp = 0.001;
  drawsOf(g).load(0);
  heals.push(...ofType(run(g, 0.5), 'heal'));
  assert.equal(d.inside.length, 0);
  const out = g.units.find((u) => u.owner === 0 && u.type === 'conscript');
  assert.ok(near(out.hp, before + 0.001 * (bite / (bite + shot)) * f.static.share * f.super.snack, 1e-9), `${out.hp - before}`);
  assert.equal(heals.length, 0, 'quietly: nothing in there to see');
});

test('Howl, Rainbow, Call Mom, and the Sphinx reach units at a dungeon\'s door, never the units in it', () => {
  // Blue's in, and Red's things go off right on the door.
  for (const red of ['werewolves', 'mythical']) {
    const g = make({ map: TINY_DEN, factions: ['men', red], kinds: ['human', 'human'] });
    const d = g.dungeons[0];
    d.hp = d.maxHp = 1e9;
    let sphinx = null;
    if (red === 'mythical') {
      g.zones[2].owner = 1;
      sphinx = buildNow(g, 1, 'special2', 8);
    }
    delve(g, 0, ['conscript', 'archer']);
    run(g, 0.3);
    assert.equal(d.inside.length, 2, red);
    // Moved up by the door once they are in, or they would stop to knock it down first.
    if (sphinx) { sphinx.x = d.x - 120; sphinx.y = d.y; }
    for (const r of d.inside) r.hp = 40;
    const outside = dummy(g, 0, 'veteran', d.x - 30, d.y + 30);
    const before = JSON.stringify(d.inside);
    let events;
    if (red === 'werewolves') {
      assert.ok(act(g, 1, d.x, d.y).ok);
      assert.ok(outside.status.fear > 0, 'the one outside runs');
      events = run(g, 3, 1 / 60, still(d));
    } else {
      assert.ok(act(g, 1, d.x, d.y).ok);
      assert.ok(zap(g, 1, d.x, d.y).ok);
      let riddled = false, dazzled = false;
      events = run(g, 9, 1 / 60, () => { still(d)(); if (outside.status.stun > 0) riddled = true; if (outside.status.weak > 0) dazzled = true; });
      assert.ok(dazzled, 'the Rainbow dazzles the one outside');
      assert.ok(hitsOn(events, outside).some((e) => e.kind === 'dragon'), 'Mom scorches the one outside');
      assert.ok(riddled && sphinx.def.traits.riddle, 'the Sphinx riddles the one outside');
    }
    assert.equal(JSON.stringify(d.inside), before, `${red}: nobody in there felt a thing`);
    assert.ok(events.length > 0);
  }
  // A Rainbow mends friends under it, but not friends in there.
  const g = make({ map: TINY_DEN, factions: ['mythical', 'men'], kinds: ['human', 'human'] });
  const d = g.dungeons[0];
  d.hp = d.maxHp = 1e9;
  delve(g, 0, ['conscript', 'archer']);
  run(g, 0.3);
  for (const r of d.inside) r.hp = 20;
  const friend = dummy(g, 0, 'conscript', d.x - 30, d.y + 30);
  friend.hp = 100;
  assert.ok(act(g, 0, d.x, d.y).ok);
  run(g, 5, 1 / 60, still(d));
  assert.ok(friend.hp > 100, 'the one outside mends');
  assert.ok(d.inside.every((r) => r.hp === 20), 'the ones in there do not');
});

test('through a dungeon and out again: a Griffin still flies, a Wolf in Sheep\'s Clothing has been seen, and nobody comes out wild or on a short leash', () => {
  for (const [faction, keys] of [['mythical', ['griffin', 'conscript']], ['werewolves', ['sheep', 'conscript']]]) {
    const g = make({ map: TINY_DEN, factions: [faction, 'men'], kinds: ['human', 'human'] });
    const d = g.dungeons[0];
    const went = delve(g, 0, keys);
    if (faction === 'werewolves') assert.ok(went[0].hidden, 'a sheep, as far as anyone knows');
    run(g, 0.3);
    assert.equal(d.inside.length, 2);
    run(g, 0.5);   // a blow each way
    d.hp = 1;
    drawsOf(g).load(0);
    run(g, 0.6);
    assert.equal(d.inside.length, 0);
    const out = g.units.filter((u) => u.owner === 0);
    assert.equal(out.length, 2);
    for (const u of out) {
      assert.deepEqual([u.hidden, u.wild, u.leash, u.flies], [false, false, RULES.leash, !!u.def.traits.flies], `${faction} ${u.type}`);
    }
    assert.ok(out.some((u) => u.flies) === (faction === 'mythical'));
    invariants(g);
  }
});

// ------------------------------------------------------------------------------------------------
// The newest factions and the land
// ------------------------------------------------------------------------------------------------

// The harm of a fireball at a distance from its middle (to the edge of what it hits).
const fireHarm = (d) => {
  const E = RULES.effects.fireballs;
  return E.dmg - (E.dmg - E.edgeDmg) * Math.min(1, Math.max(0, d / E.radius));
};

// Steps to just before the map's effect comes round, in its own time.
const toLand = (g) => run(g, Math.max(0, g.effect.next - g.time - 2 / 60));

// Steps until the map's effect has come round once more, a step or two from now (see toLand).
// Gives back the events of those steps.
function landNow(g) {
  const times = g.effect.times;
  const out = [];
  for (let i = 0; i < 4 && g.effect.times === times; i++) out.push(...run(g, 1 / 60));
  assert.equal(g.effect.times, times + 1, 'the effect came');
  return out;
}

// Fireballs, all of them, when they come next (after toLand): n of them at (x, y), and the rest well
// up the road from there.
function fireballsAt(g, x, y, n = RULES.effects.fireballs.count) {
  landNow(g);
  const balls = g.areas.filter((a) => a.kind === 'fireball');
  assert.equal(balls.length, RULES.effects.fireballs.count);
  balls.forEach((a, i) => { a.x = x; a.y = i < n ? y : y - 600; });
  return run(g, RULES.effects.fireballs.warn + 0.1);
}

test('the land harms the newest factions like anyone, with credit to nobody: no Snack, no Full Moon, no dodge, a sheep shown, a Phoenix back', () => {
  const E = RULES.effects.fireballs;
  const g = make({ map: { ...LONG, effect: 'fireballs' }, factions: ['werewolves', 'mythical'], kinds: ['human', 'human'] });
  // Round where the fireballs come down: a Scruff in a Full Moon, a Gnome (Hard to Believe), a sheep,
  // a Phoenix, and a Scruff that is frightened but rooted to the spot. All the same way from the middle.
  const X = 700, Y = 1600, R = 40;
  const at = (k) => [X + Math.cos(k) * R, Y + Math.sin(k) * R];
  const scruff = dummy(g, 0, 'conscript', ...at(0));
  const gnome = dummy(g, 1, 'conscript', ...at(1.2));
  const sheep = dummy(g, 0, 'sheep', ...at(2.4));
  const bird = dummy(g, 1, 'phoenix', ...at(3.6));
  const scared = dummy(g, 0, 'conscript', ...at(4.8));
  addStatus(scared, 'fear', 99);
  addStatus(scared, 'root', 99);
  scared.fearX = X; scared.fearY = Y;
  assert.ok(sheep.hidden);
  for (const u of [scruff, gnome, sheep, bird, scared]) u.hp = u.maxHp = 1e4;
  toLand(g);
  addStatus(scared, 'root', 30);
  zap(g, 0, X, Y);
  assert.equal(g.players[0].super.active, FACTIONS.werewolves.super.duration);
  const draws = drawsOf(g);
  const events = fireballsAt(g, X, Y);
  assert.equal(draws.count(), E.count, 'one draw a fireball for its place, and no more: nothing dodges the land');
  for (const u of [scruff, gnome, sheep, bird, scared]) {
    const harm = E.count * fireHarm(R - u.radius);
    assert.ok(near(hitsOn(events, u).reduce((s, e) => s + e.dmg, 0), harm, 1e-6), `${u.type} took ${hitsOn(events, u).map((e) => e.dmg)}`);
  }
  assert.equal(ofType(events, 'heal').length + ofType(events, 'dodge').length, 0, 'no snack, and no dodge');
  assert.equal(sheep.hidden, false, 'a sheep that is hit is a sheep no more');
  assert.ok(scared.status.fear > 0, 'still frightened');
  // The Phoenix is beaten by the next lot, and comes back. Nobody gets the credit.
  bird.hp = 1;
  toLand(g);
  const next = fireballsAt(g, X, Y, 1);
  const died = ofType(next, 'death').filter((e) => e.unit === bird.id);
  assert.deepEqual(died.map((e) => [e.by, e.retired]), [[null, false]]);
  const back = ofType(next, 'spawn').map((e) => g.unitById(e.unit)).find((u) => u && u.type === 'phoenix');
  assert.ok(back && back.reborn);
  assert.deepEqual(g.players.map((p) => p.stats.kills), [0, 0]);
  assert.equal(g.players[1].stats.lost, 1);
  invariants(g);
});

test('the land and the nutria: Orange Teeth and The Big Chew add nothing to it, and Hutch guards and pups it sends home come back as usual', () => {
  const E = RULES.effects.fireballs, H = FACTIONS.nutria.buildings.special.traits.guards, L = FACTIONS.nutria.units.mama.traits.litter;
  const g = make({ map: { ...LONG, effect: 'fireballs' }, factions: ['nutria', 'men'], kinds: ['human', 'human'] });
  g.zones[2].owner = 0;
  const hutch = buildNow(g, 0, 'special', g.spotNear(860, 1600, 5));
  run(g, 0.1);
  const guards = hutch.guards.map((post) => post.unit);
  const mama = spawnUnit(g, 0, 'mama', hutch.x - 40, hutch.y + 70, { post: { x: hutch.x - 40, y: hutch.y + 70 } });
  mama.maxHp = mama.hp = 1e4;
  toLand(g);
  const pups = g.units.filter((u) => u.type === 'pup');
  assert.equal(pups.length, L.max);
  zap(g, 0, hutch.x, hutch.y);   // The Big Chew
  const hp = hutch.hp, hurt = g.buildings.filter((b) => b.kind !== 'keep').map((b) => [b, b.hp]);
  const events = fireballsAt(g, hutch.x, hutch.y);
  assert.ok(near(hp - hutch.hp, E.count * E.dmg * E.buildingShare, 1e-6), `the hutch took ${hp - hutch.hp}`);
  for (const [b, was] of hurt) assert.ok(b.hp >= was - E.count * E.dmg * E.buildingShare - 1e-6, `${b.kind}`);
  const gone = [...guards, ...pups].filter((u) => u.dead);
  assert.ok(guards.every((u) => u.dead) && pups.some((u) => u.dead), 'guards and pups home for a snack');
  for (const u of gone) assert.deepEqual(ofType(events, 'death').filter((e) => e.unit === u.id).map((e) => [e.by, e.retired]), [[null, false]]);
  assert.deepEqual(g.players.map((p) => p.stats.kills), [0, 0]);
  assert.equal(g.players[0].stats.lost, gone.length);
  // New guards in their time, and new pups in hers.
  run(g, Math.max(H.every, L.every * L.max) + 0.2);
  assert.ok(hutch.guards.every((post) => post.unit && !post.unit.dead), 'the hutch has its guards back');
  assert.equal(g.units.filter((u) => u.type === 'pup').length, L.max, 'and Mama her pups');
  invariants(g);
});

test('the pigs run under a Griffin, and trample a frightened unit beside it, which stands stunned, then runs on', () => {
  const E = RULES.effects.stampede;
  const g = make({ map: { ...LONG, effect: 'stampede' }, factions: ['mythical', 'men'], kinds: ['human', 'human'] });
  const { runs } = placesFor(g);
  const k = runs.findIndex((r) => r.points[0].x === 700 && r.points[0].y > 1600);
  assert.ok(k >= 0);
  const griffin = dummy(g, 0, 'griffin', 700, 1700);
  const gnome = dummy(g, 0, 'conscript', 700, 2300);
  const scared = dummy(g, 1, 'conscript', 700, 1900);
  toLand(g);
  // Frightened by something up the road, it runs down the road, toward the pigs.
  addStatus(scared, 'fear', 30);
  scared.fearX = 700; scared.fearY = 1500;
  drawsOf(g).load((2 * k + 0.5) / (2 * runs.length));
  const events = [];
  let stunnedAt = null, stunnedX = 0, stunnedY = 0;
  for (let i = 0; i < 60 * 12 && (g.effect.times === 0 || g.areas.some((a) => a.kind === 'stampede')); i++) {
    const ev = run(g, 1 / 60);
    events.push(...ev, { type: 'tick' });
    if (stunnedAt === null && hitsOn(ev, scared).length) { stunnedAt = g.time; stunnedX = scared.x; stunnedY = scared.y; }
    if (stunnedAt !== null && g.time < stunnedAt + E.stun - 0.05) assert.deepEqual([scared.x, scared.y], [stunnedX, stunnedY], 'the stun holds it');
  }
  assert.equal(g.effect.times, 1);
  assert.equal(hitsOn(events, griffin).length, 0, 'not the Griffin');
  assert.deepEqual(hitsOn(events, gnome).map((e) => e.kind), ['trample'], 'the Gnome, once');
  assert.deepEqual(hitsOn(events, scared).map((e) => e.kind), ['trample'], 'the frightened one, once');
  assert.ok(scared.status.fear > 0 && scared.status.stun === 0);
  const [x, y] = [scared.x, scared.y];
  run(g, 1);
  assert.ok(Math.hypot(scared.x - x, scared.y - y) > 20, 'and off it runs again');
  invariants(g);
});

test('a Wolf in Sheep\'s Clothing is no secret from the geese: they land on it like anyone, and their first peck shows it', () => {
  const g = make({ map: { ...LONG, effect: 'geese' }, factions: ['werewolves', 'men'], kinds: ['human', 'human'] });
  const sheep = dummy(g, 0, 'sheep', 700, 2000);
  assert.ok(sheep.hidden);
  toLand(g);
  const draws = drawsOf(g);
  const came = landNow(g);
  assert.equal(draws.count(), 1, 'one draw, for who');
  assert.deepEqual(ofType(came, 'hazard').map((e) => [e.kind, e.phase, e.x, e.y]), [['geese', 'start', sheep.x, sheep.y]], 'the only one out');
  const events = run(g, 1);
  assert.ok(hitsOn(events, sheep).every((e) => e.kind === 'peck') && hitsOn(events, sheep).length > 0);
  assert.equal(sheep.hidden, false);
});

test('fog: every shooter of all nine factions, unit or tower, sees only so far in it, frightened or not, and all the way again once it lifts', () => {
  const F = RULES.effects.fog;
  for (const faction of FACTION_ORDER) {
    const g = make({ map: { ...LONG, effect: 'fog' }, factions: [faction, faction === 'men' ? 'orcs' : 'men'], kinds: ['human', 'human'] });
    const keys = FACTIONS[faction].unitOrder.filter((key) => FACTIONS[faction].units[key].range > 0);
    assert.ok(keys.length >= 2, faction);
    const shooters = keys.map((key, i) => dummy(g, 0, key, 300 + (i % 6) * 40, 2300 + Math.floor(i / 6) * 40));
    const clear = shooters.map((u) => u.range);
    assert.ok(clear.every((r) => r > 0));
    // The tower, with a foe four fifths of the way to the edge of its reach.
    g.zones[2].owner = 0;
    const tower = buildNow(g, 0, 'tower', g.spotNear(860, 1600, 5));
    const reach = tower.def.shoots.range * (g.players[0].mods.rangeBy.tower ?? 1);
    const foe = dummy(g, 1, 'conscript', tower.x, tower.y - 12 - reach * 0.8);
    const shot = (s) => hitsOn(run(g, s), foe).length > 0;
    assert.ok(shot(2), `${faction}: the tower shoots before the fog`);
    toLand(g);
    // One runs from a Howl all through the fog.
    addStatus(shooters[0], 'fear', F.duration + 10);
    landNow(g);
    assert.ok(g.fog > 0);
    shooters.forEach((u, i) => {
      assert.ok(near(u.range, clear[i] * F.range, 1e-9) && near(u.notice, u.range + RULES.noticeRanged, 1e-9), `${faction} ${u.type} in the fog: ${u.range}`);
    });
    run(g, 1);   // what was on its way lands
    assert.ok(!shot(3), `${faction}: the tower cannot see that far in the fog`);
    run(g, g.fog + 0.1);
    assert.equal(g.fog, 0);
    assert.deepEqual(shooters.map((u) => u.range), clear, `${faction}: all as it was`);
    assert.ok(shooters[0].status.fear > 0, 'still running');
    assert.ok(shot(2), `${faction}: the tower shoots again`);
    invariants(g);
  }
});

// ------------------------------------------------------------------------------------------------
// Soaks: random play on the real maps, every faction, everything unlocked
// ------------------------------------------------------------------------------------------------

// One random command a player could legally try, aimed where things are happening.
function randomCommand(g, p, r) {
  const f = FACTIONS[p.faction];
  if (g.phase === 'intermission') return p.picked || !p.offers ? null : { type: 'pick', index: r.int(p.offers.length) };
  const roll = r();
  if (roll < 0.4) return { type: 'recruit', unit: r.pick(f.unitOrder), party: r.int(3) };
  if (roll < 0.52) {
    const spots = g.spots.filter((s) => g.canBuild(p.id, s.index));
    if (!spots.length) return null;
    return { type: 'build', kind: r.chance(0.4) ? r.pick(['special', 'special2']) : r.pick(BUILD_KINDS), spot: r.pick(spots).index };
  }
  if (roll < 0.72) {
    const routes = g.routesFor(p.id);
    return routes.length ? { type: 'march', party: r.int(3), route: r.pick(routes).id } : null;
  }
  if (roll < 0.8) {
    // On a map with dungeons, often an order into one, somewhere within reach of its door.
    if (g.dungeons.length && r.chance(0.5)) {
      const d = r.pick(g.dungeons), a = r() * Math.PI * 2, far = r() * RULES.dungeon.radius;
      return { type: 'order', party: r.chance(0.2) ? null : r.int(3), x: d.x + Math.cos(a) * far, y: d.y + Math.sin(a) * far };
    }
    return { type: 'order', party: r.chance(0.3) ? null : r.int(3), x: r() * g.map.width, y: r() * g.map.height };
  }
  if (roll < 0.86) {
    const mine = g.buildings.filter((b) => b.owner === p.id && b.kind === 'barracks');
    if (!mine.length) return null;
    const targets = g.targetsFor(p.id);
    if (targets.length && r.chance(0.5)) return { type: 'assign', building: r.pick(mine).id, mode: 'route', target: r.pick(targets) };
    return { type: 'assign', building: r.pick(mine).id, mode: 'party', party: r.int(3) };
  }
  // A wall, round a zone of its own mostly, or round any zone at all.
  if (roll < 0.9) {
    const own = g.zones.filter((z) => z.owner === p.id);
    return { type: 'wall', zone: own.length && r.chance(0.7) ? r.pick(own).index : r.int(g.zones.length) };
  }
  // The action or the super, at a unit somewhere (often in a fight), or anywhere at all.
  const type = r.chance(0.25) ? 'super' : 'action';
  if (g.units.length && r.chance(0.8)) {
    const u = r.pick(g.units);
    return { type, x: u.x + (r() - 0.5) * 100, y: u.y + (r() - 0.5) * 100 };
  }
  return { type, x: r() * g.map.width, y: r() * g.map.height };
}

// Everything that must always be true.
function invariants(g) {
  const at = `at t=${g.time.toFixed(2)} on ${g.map.id}`;
  const num = (v, what) => assert.ok(Number.isFinite(v), `${what} is ${v} ${at}`);
  for (const u of g.units) {
    for (const k of ['x', 'y', 'hp', 'maxHp', 'vx', 'vy', 'animT', 'facing', 'radius', 'attackDur', 'life', 'run']) num(u[k], `unit ${u.id} ${u.type} ${k}`);
    for (const [k, v] of Object.entries(u.status)) { num(v, `unit ${u.id} ${k}`); assert.ok(v >= 0, `status ${k} ${v}`); }
    for (const k of ['speed', 'rate', 'dmg']) assert.equal(u.boost[k], 1, `boosts are reset between steps ${at}`);
    assert.ok(!u.dead, `a fallen unit is still listed ${at}`);
    assert.ok(u.hp > 0 && u.hp <= u.maxHp + 1e-6, `unit ${u.id} ${u.type} hp ${u.hp}/${u.maxHp} ${at}`);
    assert.ok(u.x >= 0 && u.y >= 0 && u.x <= g.map.width && u.y <= g.map.height, `unit ${u.id} off the map ${at}`);
    assert.ok(['idle', 'walk', 'attack'].includes(u.anim));
    assert.ok(g.players[u.owner].alive, `a unit of a player who is out ${at}`);
  }
  for (const b of g.buildings) {
    num(b.hp, `building ${b.id} hp`);
    assert.ok(b.hp > 0 && b.hp <= b.maxHp + 1e-6, `building ${b.id} ${b.kind} hp ${b.hp}/${b.maxHp} ${at}`);
    assert.ok(b.built >= 0 && b.built <= 1);
    assert.ok(b.wrapT >= 0 && Number.isFinite(b.wrapT), `building ${b.id} wrapT ${b.wrapT}`);
  }
  for (const d of g.decoys) assert.ok(d.def.traits.decoy && (!d.dead || g.buildingsDirty), `decoy ${d.id} ${at}`);
  for (const p of g.projectiles) for (const k of ['x', 'y', 'z', 't', 'angle']) num(p[k], `projectile ${k}`);
  for (const a of g.areas) {
    for (const k of ['x', 'y', 'r', 'timeLeft', 'duration']) num(a[k], `area ${a.kind} ${k}`);
    assert.ok(a.timeLeft > 0 && a.timeLeft <= a.duration + 1e-9, `area ${a.kind} time ${a.timeLeft}`);
  }
  for (const p of g.players) {
    num(p.gold, 'gold');
    num(p.income, 'income');
    num(p.action.cooldown, 'cooldown');
    num(p.super.cooldown, 'super cooldown');
    assert.ok(p.super.cooldown >= 0 && p.super.cooldown <= p.super.max + 1e-9 && p.super.active >= 0, `player ${p.id} super ${JSON.stringify(p.super)} ${at}`);
    assert.ok(p.gold >= 0, `player ${p.id} gold ${p.gold} ${at}`);
    const units = FACTIONS[p.faction].units;
    let pop = 0;
    for (const party of p.parties) {
      assert.ok(party.reserve.length <= RULES.reserveMax);
      for (const key of party.reserve) pop += units[key].pop;
    }
    for (const u of g.units) if (u.owner === p.id && u.party !== null) pop += u.def.pop;
    pop += insidePop(g, p); // units in a dungeon take room too
    assert.equal(p.pop, pop, `player ${p.id} pop ${p.pop}, but it counts ${pop} ${at}`);
    assert.ok(p.pop <= p.popCap, `player ${p.id} pop ${p.pop} over ${p.popCap} ${at}`);
  }
  for (const z of g.zones) assert.ok(z.capture.progress >= 0 && z.capture.progress <= 1);
  assert.equal(g.lastError, null, `a command threw: ${g.lastError && g.lastError.stack}`);
  dungeonsHold(g, at);
  effectsHold(g, at);
  // The walls are in order, and nobody stepped into an enemy one from outside.
  for (const w of g.walls) {
    assert.ok(!w.dead && g.zones[w.zone].wall === w.id && g.zones[w.zone].owner === w.owner, `wall ${w.id} ${at}`);
    for (const id of w.gates) assert.ok(g.buildingById(id) && g.buildingById(id).wall === w.id, `wall ${w.id} gate ${id} ${at}`);
    if (w.built < 1) continue;
    for (const u of g.units) {
      if (u.team === w.team || u.flies) continue;
      const inside = Math.hypot(u.x - w.x, u.y - w.y) < w.r, was = Math.hypot(u.px - w.x, u.py - w.y) < w.r;
      assert.ok(!inside || was, `unit ${u.id} ${u.faction} ${u.type} stepped into wall ${w.id} ${at}`);
    }
  }
  for (const z of g.zones) if (z.wall !== null) assert.ok(g.walls.some((w) => w.id === z.wall), `zone ${z.index} has a wall that is gone ${at}`);
  for (const b of g.buildings) if (b.kind === 'wall') assert.ok(g.walls.some((w) => w.gates.includes(b.id)), `gate ${b.id} has no wall ${at}`);
}

// Plays random commands for every player until the game ends or the time runs out. A legal
// command that comes back 'bad' fails the test.
// Everyone gets a top-up now and then, so the dear things get bought too and the map gets crowded.
function soak(g, r, seconds, dt, { rate = 1.5, topUp = 600, every = 30 } = {}) {
  const seen = {
    actions: new Set(), supers: new Set(), units: new Set(), kinds: new Set(), booms: new Set(), areas: new Set(), reborn: new Set(),
    most: 0, breaches: 0, scared: 0, guards: 0,
    dungeons: { enter: 0, snack: 0, rise: 0, loot: 0, fail: 0, open: 0 }, loot: new Set(), hazards: new Set(), hurt: 0,
  };
  const keeps = new Set(g.slotKeeps.map((k) => k.id));
  let steps = 0, paid = 0;
  while (g.time < seconds && g.phase !== 'over' && steps < seconds / dt * 3) {
    if (g.time - paid >= every) {
      paid = g.time;
      for (const p of g.players) if (p.alive) g.grant(p.id, topUp);
    }
    for (const p of g.players) {
      if (!p.alive || !r.chance(dt * rate)) continue;
      const cmd = randomCommand(g, p, r);
      if (!cmd) continue;
      const res = g.command(p.id, cmd);
      assert.notEqual(res.reason, 'bad', `a legal ${cmd.type} came back bad: ${JSON.stringify(cmd)} ${g.lastError || ''}`);
    }
    g.step(dt);
    for (const e of g.takeEvents()) {
      if (e.type === 'action') seen.actions.add(e.id);
      if (e.type === 'super') seen.supers.add(e.id);
      if (e.type === 'boom') seen.booms.add(e.kind);
      if (e.type === 'built') seen.kinds.add(`${g.players[e.owner].faction}:${e.kind}`);
      if (e.type === 'breach') seen.breaches++;
      if (e.type === 'dungeon') seen.dungeons[e.phase]++;
      if (e.type === 'dungeon' && e.phase === 'loot') seen.loot.add(e.loot);
      if (e.type === 'hazard') seen.hazards.add(`${e.kind}:${e.phase}`);
      // The land never harms a keep, or anything inside a home's wall ring.
      if (e.type === 'hit' && HAZARD_HITS.includes(e.kind)) {
        seen.hurt++;
        assert.ok(!keeps.has(e.target), `a ${e.kind} hit a keep on ${g.map.id}`);
        assert.ok(intoHomes(g.map, e.x, e.y, -RULES.wall.gateRadius) <= 0, `a ${e.kind} hit something in a home on ${g.map.id}`);
      }
    }
    for (const u of g.units) {
      seen.units.add(`${u.faction}:${u.type}`);
      if (u.status.fear > 0) seen.scared++;
      if (u.reborn) seen.reborn.add(u.id);
      if (u.type === 'nutria' && u.life === 0) seen.guards++;
    }
    for (const a of g.areas) seen.areas.add(a.kind);
    if (g.units.length > seen.most) seen.most = g.units.length;
    if (steps % 30 === 0) invariants(g);
    steps++;
  }
  invariants(g);
  return seen;
}

test('soak: twelve minutes of random play on every real map, with every faction, keeps every promise', async (t) => {
  let maps;
  try { maps = await import('../src/sim/maps.js'); } catch { t.skip('src/sim/maps.js is not there yet'); return; }
  const dt = 1 / 30;
  const covered = new Map(); // map id -> factions seen there
  const actions = new Set(), supers = new Set(), units = new Set(), booms = new Set(), built = new Set(), areas = new Set(), loot = new Set();
  const delves = { enter: 0, snack: 0, loot: 0, fail: 0, open: 0 }, delvedOn = new Set(), hazards = new Set();
  let hurt = 0;
  let game = 0, most = 0, breaches = 0, reborn = 0, scared = 0, hutchGuards = 0;
  for (const id of maps.MAP_ORDER) {
    const map = maps.MAPS[id];
    const seats = map.slots.length;
    covered.set(id, new Set());
    // Enough games that every faction plays on every map.
    const games = Math.ceil(FACTION_ORDER.length / seats);
    for (let k = 0; k < games; k++, game++) {
      const factions = map.slots.map((s, i) => FACTION_ORDER[(k * seats + i) % FACTION_ORDER.length]);
      const g = createGame({
        map, seed: 100 + game, difficulty: ['easy', 'normal', 'hard'][game % 3],
        players: map.slots.map((s, i) => ({ faction: factions[i], kind: i % 2 ? 'bot' : 'human' })),
        // Six rounds of two minutes is twelve minutes of fighting, and then the game must end.
        options: { rounds: 6, roundTime: 120, pickTime: 5 },
      });
      for (const p of g.players) { g.unlock(p.id, 'all'); covered.get(id).add(p.faction); }
      const seen = soak(g, makeRng(game + 1), 12 * 60 + 1, dt);
      assert.equal(g.phase, 'over', `${id} game ${k} came to an end`);
      assert.ok(g.outcome && ['conquest', 'time', 'draw'].includes(g.outcome.kind));
      for (const a of seen.actions) actions.add(a);
      for (const a of seen.supers) supers.add(a);
      for (const u of seen.units) units.add(u);
      for (const b of seen.booms) booms.add(b);
      for (const b of seen.kinds) built.add(b);
      for (const a of seen.areas) areas.add(a);
      most = Math.max(most, seen.most);
      breaches += seen.breaches;
      reborn += seen.reborn.size;
      scared += seen.scared;
      hutchGuards += seen.guards;
      for (const k of Object.keys(delves)) delves[k] += seen.dungeons[k];
      for (const k of seen.loot) loot.add(k);
      if (seen.dungeons.enter) delvedOn.add(id);
      for (const k of seen.hazards) hazards.add(`${id} ${k}`);
      hurt += seen.hurt;
    }
    assert.equal(covered.get(id).size, FACTION_ORDER.length, `every faction played on ${id}`);
  }
  // The soak really did use the special stuff.
  assert.deepEqual([...actions].sort(), FACTION_ORDER.map((f) => FACTIONS[f].action.id).sort(), 'every action went off');
  assert.deepEqual([...supers].sort(), FACTION_ORDER.map((f) => FACTIONS[f].super.id).sort(), 'every super went off');
  for (const kind of ['keg', 'meteor', 'quake', 'burst', 'cannon', 'rock', 'hex', 'puff', 'fireball', 'snowball']) assert.ok(booms.has(kind), `a ${kind} went off`);
  for (const kind of ['swarm', 'rainbow', 'dragon']) assert.ok(areas.has(kind), `a ${kind} was on the map`);
  for (const f of FACTION_ORDER) {
    for (const key of FACTIONS[f].unitOrder) assert.ok(units.has(`${f}:${key}`), `${f} ${key} took the field`);
    for (const kind of BUILD_KINDS) assert.ok(built.has(`${f}:${kind}`), `${f} built its ${kind}`);
    assert.ok(built.has(`${f}:special`), `${f} built its special building`);
    assert.ok(built.has(`${f}:special2`), `${f} built its second special building`);
    assert.ok(built.has(`${f}:wall`), `${f} built a wall`);
  }
  // The Nutria Hutch's guards: wild nutria with no time on them.
  assert.ok(hutchGuards > 0, 'a Nutria Hutch put out its guards');
  assert.ok(units.has('orcs:goblin'), 'goblins came out of a coat');
  assert.ok(units.has('dwarves:gerald'), 'Gerald came up');
  assert.ok(units.has('nutria:nutria'), 'wild nutria came');
  assert.ok(units.has('nutria:pup'), 'pups hopped out');
  assert.ok(reborn > 0, 'a Phoenix came back');
  assert.ok(scared > 0, 'someone ran from a Howl');
  assert.ok(breaches > 0, 'a wall came down');
  // Parties went into dungeons on every map, won some, and came home from some for snacks.
  assert.deepEqual([...delvedOn].sort(), [...maps.MAP_ORDER].sort(), 'someone went into a dungeon on every map');
  assert.ok(delves.loot > 0 && delves.snack > 0 && delves.fail > 0 && delves.open > 0, JSON.stringify(delves));
  // Every map's terrain effect came and went, and did some harm.
  const OPENS = { fireballs: ['warn', 'strike'], geese: ['start', 'end'], sandstorm: ['start', 'end'], snowballs: ['warn', 'strike'], fog: ['start', 'end'], stampede: ['warn', 'start', 'end'] };
  for (const id of maps.MAP_ORDER) {
    const kind = maps.MAPS[id].effect;
    for (const phase of OPENS[kind]) assert.ok(hazards.has(`${id} ${kind}:${phase}`), `${id}: ${kind} ${phase}`);
  }
  assert.ok(hurt > 0, 'the land did some harm');
  console.log(`# soaked ${game} games of 12 minutes; at most ${most} units on one map; ${breaches} walls came down; ` +
    `dungeons: ${JSON.stringify(delves)}, loot ${[...loot].join(', ')}; ${hurt} hits from the land`);
});

test('soak: the effects on maps not made for them, fog on the desert and pigs on the meadow, keep every promise too', async (t) => {
  let maps;
  try { maps = await import('../src/sim/maps.js'); } catch { t.skip('src/sim/maps.js is not there yet'); return; }
  const want = { fog: ['fog:start', 'fog:end'], stampede: ['stampede:warn', 'stampede:start', 'stampede:end'] };
  for (const [id, kind, seed] of [['desert', 'fog', 7], ['meadow', 'stampede', 8]]) {
    const map = { ...maps.MAPS[id], effect: kind };
    const g = createGame({
      map, seed, players: map.slots.map((s, i) => ({ faction: FACTION_ORDER[(seed + i) % FACTION_ORDER.length], kind: i % 2 ? 'bot' : 'human' })),
      options: { rounds: 3, roundTime: 120, pickTime: 5 },
    });
    for (const p of g.players) g.unlock(p.id, 'all');
    const seen = soak(g, makeRng(seed), 6 * 60 + 1, 1 / 30);
    assert.equal(g.phase, 'over', `${id} with ${kind} came to an end`);
    for (const k of want[kind]) assert.ok(seen.hazards.has(k), `${id}: ${k}`);
    if (kind === 'stampede') assert.ok(seen.hurt > 0, 'the pigs trampled somebody');
  }
});

test('with every special in play, the same seed and the same commands give the same game', async (t) => {
  let maps;
  try { maps = await import('../src/sim/maps.js'); } catch { t.skip('src/sim/maps.js is not there yet'); return; }
  const map = maps.MAPS.volcano;
  // Six seats, nine factions: the first six, and then the last six, so every faction plays.
  for (const lineup of [FACTION_ORDER.slice(0, 6), FACTION_ORDER.slice(-6)]) {
    const play = (seed) => {
      const g = createGame({ map, seed, players: map.slots.map((s, i) => ({ faction: lineup[i], kind: s.kind })), options: { roundTime: 40, pickTime: 3 } });
      for (const p of g.players) g.unlock(p.id, 'all');
      soak(g, makeRng(5), 90, 1 / 30, { rate: 3 });
      return JSON.stringify({
        units: g.units.map((u) => [u.id, u.type, u.x, u.y, u.hp, u.status, u.hidden, u.reborn]),
        buildings: g.buildings.map((b) => [b.id, b.kind, b.hp]),
        areas: g.areas.map((a) => [a.kind, a.x, a.timeLeft]),
        gold: g.players.map((p) => p.gold),
      });
    };
    const a = play(3), b = play(3), c = play(4);
    assert.equal(a, b, lineup.join(' '));
    assert.notEqual(a, c);
  }
});

test('the special rules come out the same at 1/30 as at 1/60', () => {
  const scene = (dt) => {
    const g = make({ factions: ['woodland', 'elves'] });
    const bees = buildNow(g, 0, 'special', 1);
    const stung = dummy(g, 1, 'conscript', 900, 1400);
    const healer = dummy(g, 0, 'conscript', 300, 1000);
    damage(g, healer, 50, blast(1, 1));
    const storm = make({ factions: ['elves', 'woodland'] });
    const rained = dummy(storm, 1, 'conscript', 700, 900);
    act(storm, 0, 700, 900);
    const knight = make({ factions: ['men', 'men'] });
    spawnUnit(knight, 0, 'knight', 700, 1260, { post: { x: 700, y: 1000 } });
    const lance = dummy(knight, 1, 'conscript', 700, 960);
    const out = {
      stings: hitsOn(run(g, 6, dt), stung).length,
      mended: healer.hp,
      volleys: hitsOn(run(storm, 5, dt), rained).length,
      charge: hitsOn(run(knight, 4, dt), lance)[0].dmg,
    };
    assert.ok(bees);
    return out;
  };
  const fine = scene(1 / 60), coarse = scene(1 / 30);
  assert.equal(fine.stings, coarse.stings);
  assert.equal(fine.volleys, 8);
  assert.equal(coarse.volleys, 8);
  assert.ok(near(fine.mended, coarse.mended, 1), `${fine.mended} and ${coarse.mended}`);
  assert.equal(fine.charge, 24 * 2.5);
  assert.equal(coarse.charge, 24 * 2.5);
});

// ------------------------------------------------------------------------------------------------
// Speed
// ------------------------------------------------------------------------------------------------

test('400 units of every faction, specials and all, fighting on a real map, with walls up and a Scarecrow luring, cost well under 1.5 ms a step', async (t) => {
  let maps;
  try { maps = await import('../src/sim/maps.js'); } catch { t.skip('src/sim/maps.js is not there yet'); return; }
  const map = maps.MAPS.volcano;
  // Six seats, nine factions: the first six, and then the three newest with three of the others
  // (woodland among them, for the Scarecrow). The second time, Howls, rainbows, swarms, and the
  // newest supers go off now and then, outside the timing, so the frightened run, Wolves in Sheep's
  // Clothing hide, Alphas and Moon Dials lead, and Mom flies, inside it.
  for (const lineup of [FACTION_ORDER.slice(0, 6), ['nutria', 'woodland', 'werewolves', 'mythical', 'orcs', 'elves']]) {
    const g = createGame({ map, seed: 5, players: map.slots.map((s, i) => ({ faction: lineup[i], kind: 'human' })) });
    for (const p of g.players) g.unlock(p.id, 'all');
    // Each side's special buildings, both of them, built at once, and a wall round every home, so
    // every unit that looks for a fight has enemy walls to look past.
    for (const p of g.players) {
      for (const kind of ['special', 'special2']) {
        const spot = g.spots.find((s) => g.canBuild(p.id, s.index));
        if (!spot) continue;
        g.grant(p.id, 1000);
        g.command(p.id, { type: 'build', kind, spot: spot.index });
      }
      g.grant(p.id, 1000);
      assert.ok(g.command(p.id, { type: 'wall', zone: g.zones.findIndex((z) => z.home === p.id) }).ok);
    }
    // And a Scarecrow by the fight in the middle, on its northwest spot (woodland's side), so it
    // lures some, and the rest fight on.
    const wood = g.players.find((p) => p.faction === 'woodland');
    const middle = g.zones.findIndex((z) => z.home === null);
    const nw = g.spots.filter((s) => s.zone === middle).sort((a, b) => a.x + a.y - b.x - b.y)[0];
    g.zones[middle].owner = wood.id;
    g.grant(wood.id, 1000);
    assert.ok(g.command(wood.id, { type: 'build', kind: 'special2', spot: nw.index }).ok);
    run(g, RULES.buildTime + 0.1);
    assert.equal(g.walls.filter((w) => w.built >= 1).length, g.players.length);
    for (const b of g.buildings) if (b.kind === 'wall' || b.def.traits.decoy) b.hp = b.maxHp = 1e9;
    const r = makeRng(9);
    const cx = map.width / 2, cy = map.height / 2;
    for (let i = 0; i < 400; i++) {
      const p = g.players[i % g.players.length];
      const f = FACTIONS[p.faction];
      const key = f.unitOrder[i % f.unitOrder.length];
      const side = p.team === 0 ? 1 : -1;
      const x = cx + (r() - 0.5) * 700, y = cy + side * (60 + r() * 200);
      const u = spawnUnit(g, p.id, key, x, y, { post: { x: cx + (r() - 0.5) * 300, y: cy } });
      u.maxHp = u.hp = 1e7;
    }
    run(g, 3, 1 / 60);
    const newest = g.players.filter((p) => ['nutria', 'werewolves', 'mythical'].includes(p.faction));
    // How many are on a Scarecrow, counted after each timed step, outside the timing.
    let lured = 0, fewest = Infinity, steps = 0, scared = 0;
    const timeAt = (dt, n) => {
      const times = [];
      for (let i = 0; i < n; i++) {
        if (i % Math.round(2 / dt) === 0) {
          for (const p of newest) {
            act(g, p.id, cx + (r() - 0.5) * 300, cy + (r() - 0.5) * 200);
            if (i % Math.round(6 / dt) === 0) zap(g, p.id, cx, cy);
          }
        }
        const t0 = process.hrtime.bigint();
        g.step(dt);
        times.push(Number(process.hrtime.bigint() - t0) / 1e6);
        g.takeEvents();
        const k = g.units.filter((u) => u.tgt && u.tgt.def && u.tgt.def.traits.decoy).length;
        lured += k;
        fewest = Math.min(fewest, k);
        for (const u of g.units) if (u.status.fear > 0) scared++;
        steps++;
      }
      times.sort((a, b) => a - b);
      return { mean: times.reduce((s, x) => s + x, 0) / n, p95: times[Math.floor(n * 0.95)] };
    };
    const fine = timeAt(1 / 60, 600);
    const coarse = timeAt(1 / 30, 300);
    const fighting = g.units.filter((u) => u.tgt).length;
    const onCrow = Math.round(lured / steps);
    assert.ok(g.units.length >= 400, `${g.units.length} units`);
    assert.ok(fighting > 200, `${fighting} fighting`);
    assert.ok(fewest > 0 && onCrow < fighting / 2, `a Scarecrow lures some all the while (at least ${fewest}), and most fight on (${onCrow} of ${fighting} lured)`);
    assert.equal(g.walls.filter((w) => !w.dead && w.built >= 1).length, g.players.length, 'the walls stand all the while');
    if (newest.length) assert.ok(scared > 0, 'the Howls frightened some');
    assert.ok(fine.mean < 1.5 && coarse.mean < 1.5, `${fine.mean.toFixed(3)} and ${coarse.mean.toFixed(3)} ms`);
    console.log(`# 400 units of ${lineup.join(', ')}; ${fighting} fighting (${onCrow} on a Scarecrow, on average), ` +
      `${g.walls.length} walls, ${g.areas.length} areas: ` +
      `${fine.mean.toFixed(3)} ms a step at 1/60 (p95 ${fine.p95.toFixed(3)}), ${coarse.mean.toFixed(3)} ms at 1/30 (p95 ${coarse.p95.toFixed(3)})`);
  }
});
