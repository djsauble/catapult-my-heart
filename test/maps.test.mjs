// Tests for the four maps. Run with: node --test test/maps.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, MAP_ORDER } from '../src/sim/maps.js';
import { prepareMap, validateMap, dist, ROAD_HALF_WIDTH } from '../src/sim/nav.js';
import { createGame } from '../src/sim/game.js';
import { RULES } from '../src/sim/config.js';

const navs = Object.fromEntries(MAP_ORDER.map((id) => [id, prepareMap(MAPS[id])]));
const within = (a, b, part) => Math.abs(a - b) <= part * Math.max(a, b);
const enemies = (map, i) => map.slots.map((s, j) => j).filter((j) => map.slots[j].team !== map.slots[i].team);

// Seats that face the same problem from opposite sides. Each group must be treated alike.
const MATCHED = {
  meadow: [[0, 1, 2, 3]],
  desert: [[0, 1]],
  snow: [[0, 1, 2]],
  volcano: [[0, 2, 3, 5], [1, 4]],
};

// What the sketch says each map holds.
const SEATS = {
  meadow: { mode: '2v2', teams: [0, 0, 1, 1], kinds: ['human', 'human', 'bot', 'bot'] },
  desert: { mode: '1v1', teams: [0, 1], kinds: ['human', 'bot'] },
  snow: { mode: '1v1v1', teams: [0, 1, 2], kinds: ['human', 'human', 'human'] },
  volcano: { mode: '3v3', teams: [0, 0, 0, 1, 1, 1], kinds: ['human', 'human', 'human', 'bot', 'bot', 'bot'] },
};

test('MAP_ORDER lists all four maps, and nothing else', () => {
  assert.deepEqual(MAP_ORDER, ['meadow', 'desert', 'snow', 'volcano']);
  assert.deepEqual(Object.keys(MAPS).sort(), [...MAP_ORDER].sort());
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    assert.equal(map.id, id);
    assert.equal(map.theme, id);
    assert.ok(map.name && typeof map.name === 'string');
  }
});

test('every map is a good map', () => {
  for (const id of MAP_ORDER) assert.deepEqual(validateMap(MAPS[id]), [], id);
});

test('each map has a one-line blurb in the house style', () => {
  for (const id of MAP_ORDER) {
    const { blurb } = MAPS[id];
    assert.ok(typeof blurb === 'string' && blurb.length > 10 && blurb.length < 90, `${id}: ${blurb}`);
    assert.ok(!blurb.includes('\n') && !blurb.includes('!') && blurb.endsWith('.'), `${id}: ${blurb}`);
  }
});

test('seats, teams, and default kinds match the sketch', () => {
  for (const id of MAP_ORDER) {
    const map = MAPS[id], want = SEATS[id];
    assert.equal(map.mode, want.mode, id);
    assert.deepEqual(map.slots.map((s) => s.team), want.teams, id);
    assert.deepEqual(map.slots.map((s) => s.kind), want.kinds, id);
    // The mode says how many seats each team has.
    const sizes = map.mode.split('v').map(Number);
    sizes.forEach((n, team) => assert.equal(map.slots.filter((s) => s.team === team).length, n, `${id} team ${team}`));
  }
});

test('every seat has exactly one home zone, and starts with the same spots as its opposite numbers', () => {
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    const counts = map.slots.map((s, i) => {
      const homes = map.zones.filter((z) => z.home === i);
      assert.equal(homes.length, 1, `${id} seat ${i}`);
      const n = homes[0].spots.length;
      assert.ok(n >= 6 && n <= 8, `${id} seat ${i} has ${n} home spots`);
      return n;
    });
    assert.ok(counts.every((n) => n === counts[0]), `${id}: home spots ${counts}`);
    for (const group of MATCHED[id]) {
      const owned = group.map((i) => map.zones.filter((z) => z.home === i || z.owner === i).reduce((n, z) => n + z.spots.length, 0));
      assert.ok(owned.every((n) => n === owned[0]), `${id}: seats ${group} start with ${owned} spots`);
    }
    for (const z of map.zones) {
      if (z.home !== undefined && z.home !== null) continue;
      assert.ok(z.spots.length >= 3 && z.spots.length <= 5, `${id} zone ${z.id} has ${z.spots.length} spots`);
    }
  }
});

test('no two zones overlap, so a unit is never in two at once', () => {
  for (const id of MAP_ORDER) {
    const { zones } = MAPS[id];
    for (let i = 0; i < zones.length; i++) for (let j = i + 1; j < zones.length; j++) {
      const a = zones[i], b = zones[j];
      assert.ok(dist(a.x, a.y, b.x, b.y) >= a.r + b.r, `${id}: ${a.id} and ${b.id} overlap`);
    }
  }
});

test('outside zones start with someone on their own side, or with nobody', () => {
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    for (const z of map.zones) {
      if (z.owner === undefined || z.owner === null) continue;
      const keep = map.slots[z.owner].keep;
      const nearest = map.slots.reduce((best, s) => (dist(z.x, z.y, s.keep.x, s.keep.y) < dist(z.x, z.y, best.keep.x, best.keep.y) ? s : best));
      assert.equal(nearest.team, map.slots[z.owner].team, `${id} zone ${z.id} is nearer an enemy than its owner at ${keep.x},${keep.y}`);
    }
    // And the middle is up for grabs.
    assert.ok(map.zones.some((z) => (z.home === undefined || z.home === null) && (z.owner === undefined || z.owner === null)), `${id} has no neutral zone`);
  }
});

test('each gate is on the side of its keep that faces the enemy', () => {
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    map.slots.forEach((s, i) => {
      const gate = map.nodes[s.node];
      const foes = enemies(map, i).map((j) => map.slots[j].keep);
      const fx = foes.reduce((a, k) => a + k.x, 0) / foes.length, fy = foes.reduce((a, k) => a + k.y, 0) / foes.length;
      const toward = ((gate.x - s.keep.x) * (fx - s.keep.x) + (gate.y - s.keep.y) * (fy - s.keep.y)) / (dist(gate.x, gate.y, s.keep.x, s.keep.y) * dist(fx, fy, s.keep.x, s.keep.y));
      assert.ok(toward > 0.7, `${id} seat ${i}'s gate faces away from its enemies (${toward.toFixed(2)})`);
    });
  }
});

test('every seat has at least two routes, and one to every enemy', () => {
  for (const id of MAP_ORDER) {
    const map = MAPS[id], nav = navs[id];
    map.slots.forEach((s, i) => {
      const routes = nav.routes[i];
      assert.ok(routes.length >= 2, `${id} seat ${i} has ${routes.length} routes`);
      for (const j of enemies(map, i)) assert.ok(routes.some((r) => r.target === j), `${id} seat ${i} has no route to seat ${j}`);
    });
  }
  // The desert has a flank on each side and the long road in the middle.
  for (const routes of navs.desert.routes) {
    assert.equal(routes.length, 3);
    assert.equal(routes.filter((r) => r.nodes.includes('c')).length, 1, 'one route by the middle');
  }
});

test('every route has a real name of its own', () => {
  for (const id of MAP_ORDER) {
    navs[id].routes.forEach((routes, i) => {
      const names = routes.map((r) => r.name);
      for (const name of names) assert.ok(name && name !== 'the short way' && !/^the other way/.test(name), `${id} seat ${i}: "${name}"`);
      assert.equal(new Set(names).size, names.length, `${id} seat ${i} has two routes called the same thing: ${names.join(', ')}`);
    });
  }
});

test('the pace is right: a conscript gets there in under a round, but not too fast', () => {
  for (const id of ['meadow', 'snow', 'volcano']) {
    navs[id].routes.forEach((routes, i) => {
      const shortest = Math.min(...routes.map((r) => r.length));
      assert.ok(shortest >= 2600 && shortest <= 3400, `${id} seat ${i}'s shortest route is ${shortest.toFixed(0)}`);
      for (const r of routes) assert.ok(r.length <= 4400, `${id} ${r.id} "${r.name}" is ${r.length.toFixed(0)} long`);
    });
  }
  for (const routes of navs.desert.routes) {
    for (const r of routes) {
      const [lo, hi] = r.nodes.includes('c') ? [4600, 5400] : [3000, 3400];
      assert.ok(r.length >= lo && r.length <= hi, `desert ${r.id} "${r.name}" is ${r.length.toFixed(0)} long`);
    }
  }
});

test('it is fair: opposite numbers have routes of the same length', () => {
  for (const id of MAP_ORDER) {
    const map = MAPS[id], nav = navs[id];
    for (const group of MATCHED[id]) {
      // The shortest way to each enemy, nearest first, for each seat in the group.
      const ways = group.map((i) => enemies(map, i).map((j) => nav.nodePath(map.slots[i].node, map.slots[j].node).length).sort((a, b) => a - b));
      const routes = group.map((i) => nav.routes[i].map((r) => r.length).sort((a, b) => a - b));
      for (let g = 1; g < group.length; g++) {
        assert.equal(ways[g].length, ways[0].length);
        ways[g].forEach((len, k) => assert.ok(within(len, ways[0][k], 0.03), `${id}: seat ${group[g]} has ${len.toFixed(0)} where seat ${group[0]} has ${ways[0][k].toFixed(0)}`));
        assert.equal(routes[g].length, routes[0].length, `${id}: seats ${group[0]} and ${group[g]} have different numbers of routes`);
        routes[g].forEach((len, k) => assert.ok(within(len, routes[0][k], 0.03), `${id}: seat ${group[g]}'s routes ${routes[g].map(Math.round)} against ${routes[0].map(Math.round)}`));
      }
    }
  }
});

// How far a seat walks by road from its gate to the first bit of road inside a zone.
function walkToZone(nav, from, zone) {
  const far = new Map([...nav.nodes.keys()].map((id) => [id, nav.nodePath(from, id)?.length ?? Infinity]));
  let best = Infinity;
  for (const e of nav.edges) {
    e.points.forEach((p, k) => {
      if (dist(p.x, p.y, zone.x, zone.y) > zone.r) return;
      best = Math.min(best, far.get(e.a) + e.cum[k], far.get(e.b) + e.length - e.cum[k]);
    });
  }
  return best;
}

test('it is fair: no seat is closer to an outside zone than its opposite numbers', () => {
  for (const id of MAP_ORDER) {
    const map = MAPS[id], nav = navs[id];
    const outside = map.zones.filter((z) => z.home === undefined || z.home === null);
    for (const group of MATCHED[id]) {
      const near = group.map((i) => outside.map((z) => walkToZone(nav, map.slots[i].node, z)).sort((a, b) => a - b));
      for (let g = 1; g < group.length; g++) {
        near[g].forEach((len, k) => assert.ok(within(len, near[0][k], 0.03) || Math.abs(len - near[0][k]) < 30, `${id}: seat ${group[g]} is ${len.toFixed(0)} from a zone where seat ${group[0]} is ${near[0][k].toFixed(0)}`));
      }
    }
  }
});

test('it is fair: opposite numbers walk as far by road to the middle of every outside zone', () => {
  // This is the way an order to a zone, or a bot sizing one up, goes: by road, then off it to the
  // middle. The volcano's middle is the middle of a roundabout, about as near to all of the ring.
  for (const id of MAP_ORDER) {
    const map = MAPS[id], nav = navs[id];
    const outside = map.zones.filter((z) => z.home === undefined || z.home === null);
    for (const group of MATCHED[id]) {
      const ways = group.map((i) => outside.map((z) => nav.path(nav.nodes.get(map.slots[i].node), z).length).sort((a, b) => a - b));
      for (let g = 1; g < group.length; g++) {
        ways[g].forEach((len, k) => assert.ok(within(len, ways[0][k], 0.03), `${id}: seat ${group[g]} walks ${len.toFixed(0)} to a zone where seat ${group[0]} walks ${ways[0][k].toFixed(0)}`));
      }
    }
  }
});

// The edge of a feature, as points, and whether a point is inside it.
const ellipse = (f, n = 96) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2;
  return { x: f.x + f.rx * Math.cos(a), y: f.y + (f.ry ?? f.rx) * Math.sin(a) };
});
const inside = (f, p) => ((p.x - f.x) / f.rx) ** 2 + ((p.y - f.y) / (f.ry ?? f.rx)) ** 2 <= 1;
const gap = (f, p) => (inside(f, p) ? 0 : Math.min(...ellipse(f).map((q) => dist(q.x, q.y, p.x, p.y))));

test('scenery: enough of it, the right kinds, and a couple of landmarks on every map', () => {
  for (const id of MAP_ORDER) {
    const { features } = MAPS[id];
    assert.ok(features.length >= 8 && features.length <= 16, `${id} has ${features.length} features`);
    for (const f of features) {
      assert.ok(['water', 'trees', 'rocks', 'landmark'].includes(f.type), `${id}: ${f.type}`);
      assert.ok(f.rx > 0 && (f.ry === undefined || f.ry > 0), `${id}: a feature with no size`);
      if (f.type === 'landmark') assert.ok(typeof f.name === 'string' && f.name.length > 2, `${id}: a landmark with no name`);
    }
    assert.ok(features.filter((f) => f.type === 'landmark').length >= 2, `${id} needs a couple of landmarks`);
    assert.ok(features.some((f) => f.type === 'water'), `${id} has no water`);
  }
});

test('scenery stays clear of roads, spots, keeps, and zones, and on the map', () => {
  for (const id of MAP_ORDER) {
    const map = MAPS[id], nav = navs[id];
    const spots = map.zones.flatMap((z) => z.spots);
    for (const f of map.features) {
      const tag = `${id} ${f.type}${f.name ? ` (${f.name})` : ''} at ${f.x},${f.y}`;
      const edge = ellipse(f);
      assert.ok(edge.every((p) => p.x >= 0 && p.y >= 0 && p.x <= map.width && p.y <= map.height), `${tag} hangs off the map`);
      const road = Math.min(...edge.map((p) => nav.nearest(p.x, p.y).dist)) - ROAD_HALF_WIDTH;
      assert.ok(road >= 150, `${tag} is ${road.toFixed(0)} from a road`);
      assert.ok(!nav.edges.some((e) => e.points.some((p) => inside(f, p))), `${tag} has a road through it`);
      for (const s of spots) assert.ok(gap(f, s) >= 150, `${tag} is ${gap(f, s).toFixed(0)} from a build spot`);
      for (const s of map.slots) assert.ok(gap(f, s.keep) - 80 >= 150, `${tag} is ${(gap(f, s.keep) - 80).toFixed(0)} from a keep`);
      for (const z of map.zones) assert.ok(gap(f, z) >= z.r, `${tag} is in zone ${z.id}`);
    }
  }
});

test('every zone can be walled, its wall holds its spots and keep, and no wall gets in another seat\'s way', () => {
  const G = RULES.wall.gateRadius, B = RULES.buildingRadius, K = RULES.keep.radius;
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    const g = createGame({ map, seed: 1, players: map.slots.map(() => ({ faction: 'men', kind: 'human' })) });
    const plans = g.zones.map((z) => g.wallPlan(z.index));
    const spots = map.zones.flatMap((z) => z.spots);
    g.zones.forEach((z, zi) => {
      const plan = plans[zi], where = `${id} ${z.id}`;
      assert.ok(plan.gates.length >= 1, `${where} has a gate`);
      // Whoever holds it can wall it.
      if (z.owner === null) z.owner = 0;
      g.grant(z.owner, 1e4);
      assert.deepEqual(g.canWall(z.owner, zi), { ok: true }, where);
      // The ring takes in its own spots' buildings and its keep, whole, and no other keep or seat's gate.
      for (const s of map.zones[zi].spots) assert.ok(dist(s.x, s.y, plan.x, plan.y) + B <= plan.r, `${where}: a building on a spot sticks out of its wall`);
      map.slots.forEach((slot, i) => {
        const d = dist(slot.keep.x, slot.keep.y, plan.x, plan.y), n = map.nodes[slot.node];
        if (z.home === i) {
          assert.ok(d + K <= plan.r, `${where}: its keep sticks out of its wall`);
          assert.ok(dist(n.x, n.y, plan.x, plan.y) < plan.r, `${where}: its parties step out inside its wall`);
        } else {
          assert.ok(d - K >= plan.r, `${where}: seat ${i}'s keep is in its wall`);
          assert.ok(dist(n.x, n.y, plan.x, plan.y) >= plan.r, `${where}: seat ${i} would step out inside it`);
        }
      });
      // No gate stands on a building, and no two walls meet.
      for (const c of plan.gates) {
        for (const s of spots) assert.ok(dist(c.x, c.y, s.x, s.y) >= G + B, `${where}: a gate on a build spot`);
        for (const slot of map.slots) assert.ok(dist(c.x, c.y, slot.keep.x, slot.keep.y) >= G + K, `${where}: a gate on a keep`);
      }
      plans.forEach((other, oi) => {
        if (oi !== zi) assert.ok(dist(other.x, other.y, plan.x, plan.y) >= other.r + plan.r + 2 * G, `${where}'s wall meets ${g.zones[oi].id}'s`);
      });
    });
  }
});

test('maps are plain data: they survive a trip through JSON', () => {
  for (const id of MAP_ORDER) assert.deepEqual(JSON.parse(JSON.stringify(MAPS[id])), MAPS[id]);
});
