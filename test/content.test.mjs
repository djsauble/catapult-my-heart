// Tests for the special rules: every special unit's trait, the Veteran and the Mage, every special
// building (both of each faction's), the six static abilities, the six actions, and their
// "stronger" cards, the six supers, and how they all meet a wall. Then long soaks of random play on
// the real maps with everything unlocked, and a look at how fast a big crowd of specials runs.
// Run with: node --test test/content.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, spawnUnit, damage, kill, raze, addStatus, splash, refreshMods, refreshUnit } from '../src/sim/game.js';
import { RULES, FACTIONS, FACTION_ORDER, BUILD_KINDS, DIFFICULTY, UPGRADES } from '../src/sim/config.js';
import { makeRng } from '../src/sim/rng.js';
import { TINY } from './helpers/tinymap.mjs';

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
  assert.equal(g.costOf(0, 'conscript'), Math.round(25 * 0.9));
  assert.equal(g.costOf(0, 'ogre'), Math.round(160 * 0.9));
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
  assert.equal(g.costOf(0, 'conscript'), Math.round(25 * 0.8));
  g.applyUpgrade(0, 'b_bulk');
  assert.equal(g.costOf(0, 'archer'), Math.round(30 * 0.8 * 0.9));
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
  assert.deepEqual(hitsOn(events, foe).map((e) => [e.dmg, e.kind]), [[35, 'quake']]);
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
  for (const u of mine) assert.equal(u.status.haste, 8);
  assert.equal(theirs.status.haste, 0);
  g.applyUpgrade(0, 's_action');
  act(g, 0, 10, 10);
  assert.equal(mine[0].status.haste, 12);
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

test('actions never hurt, stun, or root your own side, allies included', () => {
  for (const faction of ['elves', 'dwarves', 'woodland', 'elementals']) {
    const g = make({ map: FOUR, factions: [faction, 'men', 'men', 'men'], kinds: ['human', 'bot', 'human', 'bot'] });
    const ally = dummy(g, 2, 'conscript', 700, 900);
    const own = dummy(g, 0, 'conscript', 720, 900);
    const foe = dummy(g, 1, 'conscript', 680, 900);
    act(g, 0, 700, 900);
    const events = [...g.takeEvents(), ...run(g, 6.5)];
    assert.equal(hitsOn(events, ally).length + hitsOn(events, own).length, 0, faction);
    assert.ok(hitsOn(events, foe).length > 0 || foe.status.root > 0 || faction === 'woodland', faction);
    for (const k of ['stun', 'root', 'weak']) assert.equal(ally.status[k] + own.status[k], 0, `${faction} ${k}`);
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
    for (const k of ['stun', 'root', 'weak', 'frog']) assert.equal(ally.status[k] + own.status[k], 0, `${faction} ${k}`);
    assert.equal(allyB.wrapT, 0, `${faction}: a friend's building is never wrapped`);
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
  // 70% from arrows.
  assert.equal(damage(g, knight, 10, { from: null, owner: 1, team: 1, kind: 'arrow', via: 'shot' }), 7);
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
  assert.equal(g.players[0].gold, 1200 - 70 - 75);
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
  assert.deepEqual([shot.kind, shot.homing, shot.splash, shot.via, shot.boom], ['hex', false, 30, 'magic', 'hex']);
  assert.ok(ofType(events, 'attack').some((e) => e.unit === mage.id && e.kind === 'hex'));
  const later = run(g, 0.6);
  assert.ok(ofType(later, 'boom').some((e) => e.kind === 'hex' && e.r === 30));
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

test('The Whole Family: twelve Grunts pour out of your gate and march on the nearest enemy keep, free', () => {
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

test('nothing gets into a wall: not crowds, chases, pushes, posts, actions, Coats, or Keg Runners', () => {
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
    assert.equal(g.units.filter((u) => u.owner === 0 && inside(w, u)).length, 0, `${faction}: nobody of theirs is in`);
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
  if (roll < 0.8) return { type: 'order', party: r.chance(0.3) ? null : r.int(3), x: r() * g.map.width, y: r() * g.map.height };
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
    assert.equal(p.pop, pop, `player ${p.id} pop ${p.pop}, but it counts ${pop} ${at}`);
    assert.ok(p.pop <= p.popCap, `player ${p.id} pop ${p.pop} over ${p.popCap} ${at}`);
  }
  for (const z of g.zones) assert.ok(z.capture.progress >= 0 && z.capture.progress <= 1);
  assert.equal(g.lastError, null, `a command threw: ${g.lastError && g.lastError.stack}`);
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
  const seen = { actions: new Set(), supers: new Set(), units: new Set(), kinds: new Set(), booms: new Set(), most: 0, breaches: 0 };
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
    }
    for (const u of g.units) seen.units.add(`${u.faction}:${u.type}`);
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
  const actions = new Set(), supers = new Set(), units = new Set(), booms = new Set(), built = new Set();
  let game = 0, most = 0, breaches = 0;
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
      most = Math.max(most, seen.most);
      breaches += seen.breaches;
    }
    assert.equal(covered.get(id).size, 6, `every faction played on ${id}`);
  }
  // The soak really did use the special stuff.
  assert.equal(actions.size, 6, `actions used: ${[...actions]}`);
  assert.deepEqual([...supers].sort(), FACTION_ORDER.map((f) => FACTIONS[f].super.id).sort(), 'every super went off');
  for (const kind of ['keg', 'meteor', 'quake', 'burst', 'cannon', 'rock', 'hex']) assert.ok(booms.has(kind), `a ${kind} went off`);
  for (const f of FACTION_ORDER) {
    for (const key of FACTIONS[f].unitOrder) assert.ok(units.has(`${f}:${key}`), `${f} ${key} took the field`);
    assert.ok(built.has(`${f}:special`), `${f} built its special building`);
    assert.ok(built.has(`${f}:special2`), `${f} built its second special building`);
    assert.ok(built.has(`${f}:wall`), `${f} built a wall`);
  }
  assert.ok(units.has('orcs:goblin'), 'goblins came out of a coat');
  assert.ok(units.has('dwarves:gerald'), 'Gerald came up');
  assert.ok(breaches > 0, 'a wall came down');
  console.log(`# soaked ${game} games of 12 minutes; at most ${most} units on one map; ${breaches} walls came down`);
});

test('with every special in play, the same seed and the same commands give the same game', async (t) => {
  let maps;
  try { maps = await import('../src/sim/maps.js'); } catch { t.skip('src/sim/maps.js is not there yet'); return; }
  const map = maps.MAPS.volcano;
  const play = (seed) => {
    const g = createGame({ map, seed, players: map.slots.map((s, i) => ({ faction: FACTION_ORDER[i], kind: s.kind })), options: { roundTime: 40, pickTime: 3 } });
    for (const p of g.players) g.unlock(p.id, 'all');
    soak(g, makeRng(5), 90, 1 / 30, { rate: 3 });
    return JSON.stringify({
      units: g.units.map((u) => [u.id, u.type, u.x, u.y, u.hp, u.status]),
      buildings: g.buildings.map((b) => [b.id, b.kind, b.hp]),
      areas: g.areas.map((a) => [a.kind, a.x, a.timeLeft]),
      gold: g.players.map((p) => p.gold),
    });
  };
  const a = play(3), b = play(3), c = play(4);
  assert.equal(a, b);
  assert.notEqual(a, c);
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
  const g = createGame({ map, seed: 5, players: map.slots.map((s, i) => ({ faction: FACTION_ORDER[i % 6], kind: 'human' })) });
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
  // How many are on a Scarecrow, counted after each timed step, outside the timing.
  let lured = 0, fewest = Infinity, steps = 0;
  const timeAt = (dt, n) => {
    const times = [];
    for (let i = 0; i < n; i++) {
      const t0 = process.hrtime.bigint();
      g.step(dt);
      times.push(Number(process.hrtime.bigint() - t0) / 1e6);
      g.takeEvents();
      const k = g.units.filter((u) => u.tgt && u.tgt.def && u.tgt.def.traits.decoy).length;
      lured += k;
      fewest = Math.min(fewest, k);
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
  assert.ok(fine.mean < 1.5 && coarse.mean < 1.5, `${fine.mean.toFixed(3)} and ${coarse.mean.toFixed(3)} ms`);
  console.log(`# ${g.units.length} units of all six factions, ${fighting} fighting (${onCrow} on a Scarecrow, on average), ` +
    `${g.walls.length} walls, ${g.areas.length} areas: ` +
    `${fine.mean.toFixed(3)} ms a step at 1/60 (p95 ${fine.p95.toFixed(3)}), ${coarse.mean.toFixed(3)} ms at 1/30 (p95 ${coarse.p95.toFixed(3)})`);
});
