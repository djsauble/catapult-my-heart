// Tests for the special rules: every special unit's trait, every special building, the six static
// abilities, the six actions, and their "stronger" cards. Then long soaks of random play on the
// real maps with everything unlocked, and a look at how fast a big crowd of specials runs.
// Run with: node --test test/content.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, spawnUnit, damage, kill, raze, addStatus } from '../src/sim/game.js';
import { RULES, FACTIONS, FACTION_ORDER, BUILD_KINDS, DIFFICULTY } from '../src/sim/config.js';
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
  // The elves are a normal bot, facing a person who digs a lot: it keeps up, as far as it can.
  const N = DIFFICULTY.normal;
  assert.ok(near(g.players[1].income, Math.max(4 * N.income, Math.min(4 * N.keepUpMax, g.players[0].income - N.keepUp))),
    'a normal bot keeps up with a richer person');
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
    return { type: 'build', kind: r.chance(0.35) ? 'special' : r.pick(BUILD_KINDS), spot: r.pick(spots).index };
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
  // The action, at a unit somewhere (often in a fight), or anywhere at all.
  if (g.units.length && r.chance(0.8)) {
    const u = r.pick(g.units);
    return { type: 'action', x: u.x + (r() - 0.5) * 100, y: u.y + (r() - 0.5) * 100 };
  }
  return { type: 'action', x: r() * g.map.width, y: r() * g.map.height };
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
  }
  for (const p of g.projectiles) for (const k of ['x', 'y', 'z', 't', 'angle']) num(p[k], `projectile ${k}`);
  for (const a of g.areas) {
    for (const k of ['x', 'y', 'r', 'timeLeft', 'duration']) num(a[k], `area ${a.kind} ${k}`);
    assert.ok(a.timeLeft > 0 && a.timeLeft <= a.duration + 1e-9, `area ${a.kind} time ${a.timeLeft}`);
  }
  for (const p of g.players) {
    num(p.gold, 'gold');
    num(p.income, 'income');
    num(p.action.cooldown, 'cooldown');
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
}

// Plays random commands for every player until the game ends or the time runs out. A legal
// command that comes back 'bad' fails the test.
// Everyone gets a top-up now and then, so the dear things get bought too and the map gets crowded.
function soak(g, r, seconds, dt, { rate = 1.5, topUp = 600, every = 30 } = {}) {
  const seen = { actions: new Set(), units: new Set(), kinds: new Set(), booms: new Set(), most: 0 };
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
      if (e.type === 'boom') seen.booms.add(e.kind);
      if (e.type === 'built') seen.kinds.add(`${g.players[e.owner].faction}:${e.kind}`);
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
  const actions = new Set(), units = new Set(), booms = new Set(), built = new Set();
  let game = 0, most = 0;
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
      for (const u of seen.units) units.add(u);
      for (const b of seen.booms) booms.add(b);
      for (const b of seen.kinds) built.add(b);
      most = Math.max(most, seen.most);
    }
    assert.equal(covered.get(id).size, 6, `every faction played on ${id}`);
  }
  // The soak really did use the special stuff.
  assert.equal(actions.size, 6, `actions used: ${[...actions]}`);
  for (const kind of ['keg', 'meteor', 'quake', 'burst', 'cannon', 'rock']) assert.ok(booms.has(kind), `a ${kind} went off`);
  for (const f of FACTION_ORDER) {
    for (const key of FACTIONS[f].unitOrder) assert.ok(units.has(`${f}:${key}`), `${f} ${key} took the field`);
    assert.ok(built.has(`${f}:special`), `${f} built its special building`);
  }
  assert.ok(units.has('orcs:goblin'), 'goblins came out of a coat');
  console.log(`# soaked ${game} games of 12 minutes; at most ${most} units on one map`);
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

test('400 units of every faction, specials and all, fighting on a real map, cost well under 1.5 ms a step', async (t) => {
  let maps;
  try { maps = await import('../src/sim/maps.js'); } catch { t.skip('src/sim/maps.js is not there yet'); return; }
  const map = maps.MAPS.volcano;
  const g = createGame({ map, seed: 5, players: map.slots.map((s, i) => ({ faction: FACTION_ORDER[i % 6], kind: 'human' })) });
  for (const p of g.players) g.unlock(p.id, 'all');
  // Each side's special buildings, built at once.
  for (const p of g.players) {
    const spot = g.spots.find((s) => g.canBuild(p.id, s.index));
    if (!spot) continue;
    g.grant(p.id, 1000);
    g.command(p.id, { type: 'build', kind: 'special', spot: spot.index });
  }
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
  const timeAt = (dt, n) => {
    const times = [];
    for (let i = 0; i < n; i++) {
      const t0 = process.hrtime.bigint();
      g.step(dt);
      times.push(Number(process.hrtime.bigint() - t0) / 1e6);
      g.takeEvents();
    }
    times.sort((a, b) => a - b);
    return { mean: times.reduce((s, x) => s + x, 0) / n, p95: times[Math.floor(n * 0.95)] };
  };
  const fine = timeAt(1 / 60, 600);
  const coarse = timeAt(1 / 30, 300);
  const fighting = g.units.filter((u) => u.tgt).length;
  assert.ok(g.units.length >= 400, `${g.units.length} units`);
  assert.ok(fighting > 200, `${fighting} fighting`);
  assert.ok(fine.mean < 1.5 && coarse.mean < 1.5, `${fine.mean.toFixed(3)} and ${coarse.mean.toFixed(3)} ms`);
  console.log(`# ${g.units.length} units of all six factions, ${fighting} fighting, ${g.areas.length} areas: ` +
    `${fine.mean.toFixed(3)} ms a step at 1/60 (p95 ${fine.p95.toFixed(3)}), ${coarse.mean.toFixed(3)} ms at 1/30 (p95 ${coarse.p95.toFixed(3)})`);
});
