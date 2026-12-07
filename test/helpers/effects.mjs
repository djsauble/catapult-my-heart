// What must always be true of the terrain effects (src/sim/effects.js), for the invariants of the
// rules' tests: test/sim.test.mjs and test/content.test.mjs both check it after every few steps.
import assert from 'node:assert/strict';
import { RULES } from '../../src/sim/config.js';
import { refreshUnit } from '../../src/sim/game.js';

// The area each effect puts down, if it puts one down.
export const HAZARD_AREAS = { fireballs: 'fireball', geese: 'geese', sandstorm: 'sandstorm', snowballs: 'snowball', fog: null, stampede: 'stampede' };
// The kinds of harm only the land does.
export const HAZARD_HITS = ['fireball', 'peck', 'snowball', 'trample'];

// How far inside a home zone's wall ring (with a gate's room) a circle of radius r round (x, y)
// reaches. 0 or less is clear.
export function intoHomes(map, x, y, r) {
  let most = -Infinity;
  for (const z of map.zones) {
    if (z.home === undefined || z.home === null) continue;
    const ring = z.r + RULES.wall.pad + RULES.wall.gateRadius;
    most = Math.max(most, ring + r - Math.hypot(x - z.x, y - z.y));
  }
  return most;
}

// The effect is in order, its areas belong to nobody and stay clear of the homes, and every unit's
// range is what refreshUnit makes of it now, fog or no fog.
export function effectsHold(g, at = '') {
  const kind = g.map.effect;
  const E = RULES.effects[kind];
  if (!E) {
    assert.equal(g.effect, null, `a map with no effect has none ${at}`);
  } else {
    assert.equal(g.effect.kind, kind, at);
    assert.ok(Number.isInteger(g.effect.times) && g.effect.times >= 0, `${kind} came ${g.effect.times} times ${at}`);
    assert.ok(Number.isFinite(g.effect.next) && g.effect.next >= E.first - 1e-9 && g.effect.next > g.time - 1e-6, `${kind} comes next at ${g.effect.next} ${at}`);
  }
  const fogMax = kind === 'fog' ? E.duration : 0;
  assert.ok(Number.isFinite(g.fog) && g.fog >= 0 && g.fog <= fogMax + 1e-9, `fog ${g.fog} ${at}`);
  const mine = kind ? HAZARD_AREAS[kind] : null;
  for (const a of g.areas) {
    if (!Object.values(HAZARD_AREAS).includes(a.kind)) continue;
    const where = `${a.kind} at ${a.x.toFixed(0)},${a.y.toFixed(0)} ${at}`;
    assert.equal(a.kind, mine, `a ${a.kind} on a map with ${kind}`);
    assert.deepEqual([a.owner, a.team, a.cancelled], [null, -1, false], `${where} belongs to nobody`);
    const reach = a.kind === 'stampede' ? RULES.effects.stampede.width + RULES.maxUnitRadius : a.r;
    // A pig's head runs between the points of its road, and may cut a corner by a hair.
    assert.ok(intoHomes(g.map, a.x, a.y, reach) <= (a.kind === 'stampede' ? 1 : 1e-6), `${where} reaches ${intoHomes(g.map, a.x, a.y, reach).toFixed(1)} into a home`);
    if (a.from) assert.ok(Number.isFinite(a.from.x) && Number.isFinite(a.from.y), where);
    if (a.kind === 'stampede') {
      assert.ok(a.points.length >= 2 && a.cum.length === a.points.length && Math.abs(a.cum.at(-1) - a.length) < 1e-6, where);
      assert.ok(a.d >= 0 && a.d <= a.length + 1e-6 && Number.isFinite(a.heading), `${where}: head at ${a.d} of ${a.length}`);
      assert.equal(new Set(a.trampled).size, a.trampled.length, `${where}: nobody is trampled twice`);
    }
  }
  for (const u of g.units) {
    const fresh = { ...u };
    refreshUnit(g, fresh);
    assert.deepEqual([u.range, u.notice, u.minRange], [fresh.range, fresh.notice, fresh.minRange], `unit ${u.id} ${u.type} has a stale range ${at}`);
  }
}
