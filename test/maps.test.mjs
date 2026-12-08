// Tests for the six maps, their dungeons, their terrain effects, and the castle's walls. Run with:
//   node --test test/maps.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, MAP_ORDER } from '../src/sim/maps.js';
import { prepareMap, validateMap, dist, ROAD_HALF_WIDTH } from '../src/sim/nav.js';
import { createGame } from '../src/sim/game.js';
import { placesFor } from '../src/sim/effects.js';
import { RULES, FACTIONS, FACTION_ORDER, WALL_MATERIALS } from '../src/sim/config.js';
import { intoHomes } from './helpers/effects.mjs';
import { AWARDS } from '../src/words.js';

const navs = Object.fromEntries(MAP_ORDER.map((id) => [id, prepareMap(MAPS[id])]));
const within = (a, b, part) => Math.abs(a - b) <= part * Math.max(a, b);
const enemies = (map, i) => map.slots.map((s, j) => j).filter((j) => map.slots[j].team !== map.slots[i].team);

// Seats that face the same problem from opposite sides. Each group must be treated alike.
const MATCHED = {
  meadow: [[0, 1, 2, 3]],
  desert: [[0, 1]],
  snow: [[0, 1, 2]],
  volcano: [[0, 2, 3, 5], [1, 4]],
  // Lopsided on purpose: the castle and the camp outside it face different problems.
  castle: [[0], [1]],
  // The top and the bottom face the same problem. The middle has one all its own.
  piggy: [[0, 2], [1]],
};

// What the sketch says each map holds.
const SEATS = {
  meadow: { mode: '2v2', teams: [0, 0, 1, 1], kinds: ['human', 'human', 'bot', 'bot'] },
  desert: { mode: '1v1', teams: [0, 1], kinds: ['human', 'bot'] },
  snow: { mode: '1v1v1', teams: [0, 1, 2], kinds: ['human', 'human', 'human'] },
  volcano: { mode: '3v3', teams: [0, 0, 0, 1, 1, 1], kinds: ['human', 'human', 'human', 'bot', 'bot', 'bot'] },
  castle: { mode: '1v1', teams: [0, 1], kinds: ['human', 'bot'] },
  piggy: { mode: '1v1v1', teams: [0, 1, 2], kinds: ['human', 'human', 'human'] },
};

test('MAP_ORDER lists all six maps, and nothing else', () => {
  assert.deepEqual(MAP_ORDER, ['meadow', 'desert', 'snow', 'volcano', 'castle', 'piggy']);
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
    // And the middle is up for grabs. But not round the castle: a zone in the middle there was the
    // castle's to take and hold, and with hard bots on both sides the castle won four games in five.
    if (id === 'castle') continue;
    assert.ok(map.zones.some((z) => (z.home === undefined || z.home === null) && (z.owner === undefined || z.owner === null)), `${id} has no neutral zone`);
  }
});

test('each gate is on the side of its keep that faces the enemy', () => {
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    map.slots.forEach((s, i) => {
      // The piggy in the middle has an enemy on each side, so the middle of its enemies is its own
      // keep, and no way it could face is toward them.
      if (id === 'piggy' && i === 1) return;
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
  for (const id of ['meadow', 'snow', 'volcano', 'castle']) {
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
  // Piggy in the Middle is slower, and the sketch is why (see the top of piggy() in maps.js): its
  // loops cannot be much shorter round the middle and its fields, and its lanes wind nearly as far
  // (see the next test), so the nearest enemy is one road of 4200 to 4500 away. A route of two roads
  // (through the middle's yard, or round a loop and down a lane) is twice that, and offered only for
  // a third or a fourth.
  navs.piggy.routes.forEach((routes, i) => {
    for (const r of routes) {
      const [lo, hi] = r.edges.length === 1 ? [4200, 4500] : [8400, 9000];
      assert.ok(r.length >= lo && r.length <= hi, `piggy ${r.id} "${r.name}" is ${r.length.toFixed(0)} long`);
    }
    // A lane and both loops for the top and the bottom, both lanes for the middle.
    assert.equal(routes.filter((r) => r.edges.length === 1).length, i === 1 ? 2 : 3, `piggy seat ${i}`);
  });
  // A lane is a little shorter than a loop, never longer: as long or longer, and the top and the
  // bottom went for each other and left easy bots in the middle to win on time half the time; 3%
  // shorter, and they both went for the middle, and it won one game in five.
  const edge = (a, b) => navs.piggy.edges.find((e) => [e.a, e.b].sort().join() === [a, b].sort().join());
  const [bottom, middle, top] = MAPS.piggy.slots.map((s) => s.node);
  const lane = edge(bottom, middle).length, loop = edge(bottom, top).length;
  assert.ok(lane < loop && lane >= loop * 0.99, `the lane is ${lane.toFixed(0)} and the loop ${loop.toFixed(0)}`);
});

test('it is fair: on a map where it is everyone for themselves, every enemy is about as far by road', () => {
  // Bots go for the nearest keep. So a seat nearer both its enemies than they are to each other, as
  // the piggy in the middle would be on straight lanes, has both of them on it at once, and loses.
  for (const id of MAP_ORDER) {
    const map = MAPS[id], nav = navs[id];
    if (new Set(map.slots.map((s) => s.team)).size !== map.slots.length || map.slots.length < 3) continue;
    map.slots.forEach((s, i) => {
      const near = enemies(map, i).map((j) => Math.min(...nav.routes[i].filter((r) => r.target === j).map((r) => r.length)));
      assert.ok(within(Math.min(...near), Math.max(...near), 0.02), `${id} seat ${i}: its enemies are ${near.map(Math.round)} away`);
    });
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
  const G = RULES.wall.gateRadius, B = RULES.buildingRadius, K = RULES.keep.radius, DRAWN = 55;
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    const g = createGame({ map, seed: 1, players: map.slots.map(() => ({ faction: 'men', kind: 'human' })) });
    const plans = g.zones.map((z) => g.wallPlan(z.index));
    const spots = map.zones.flatMap((z) => z.spots);
    g.zones.forEach((z, zi) => {
      const plan = plans[zi], where = `${id} ${z.id}`;
      assert.ok(plan.gates.length >= 1, `${where} has a gate`);
      // Whoever holds it can wall it, unless it starts walled: then its wall is up, finished.
      if (map.zones[zi].startWall) {
        const w = g.walls.find((x) => x.zone === zi);
        assert.ok(w && w.built === 1 && w.owner === z.owner && z.wall === w.id, `${where} starts walled`);
      } else {
        if (z.owner === null) z.owner = 0;
        g.grant(z.owner, 1e4);
        assert.deepEqual(g.canWall(z.owner, zi), { ok: true }, where);
      }
      // The ring takes in its own spots' buildings and its keep, whole, and no other keep or seat's gate.
      // A building is drawn wider than its radius, about DRAWN out from its spot: on the Pigpen, the
      // wall ran through the four outer buildings.
      for (const s of map.zones[zi].spots) assert.ok(dist(s.x, s.y, plan.x, plan.y) + Math.max(B, DRAWN) <= plan.r, `${where}: a building on a spot sticks out of its wall`);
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

test('the castle starts walled, with a gate on every road in, and nothing else does', () => {
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    const walled = map.zones.filter((z) => z.startWall);
    assert.deepEqual(walled.map((z) => z.id), id === 'castle' ? ['home0'] : [], `${id} starts walled where the sketch says`);
  }
  const map = MAPS.castle, nav = navs.castle;
  const zi = map.zones.findIndex((z) => z.startWall);
  const { hp } = map.zones[zi].startWall;
  assert.ok(hp > 0 && hp <= 3, `its gates are ${hp} times as tough as a wall's`);
  // Whoever holds the castle, of all nine, it is their own wall, of their own stuff.
  for (const faction of FACTION_ORDER) {
    const g = createGame({ map, seed: 1, players: map.slots.map(() => ({ faction, kind: 'human' })) });
    assert.equal(g.walls.length, 1);
    const w = g.walls[0];
    assert.deepEqual([w.zone, w.owner, w.built, g.zones[zi].wall], [zi, 0, 1, w.id], 'the castle\'s own wall, up and finished');
    // Every road that comes in to the castle's gate crosses the wall at a gate of its own.
    const into = nav.edges.filter((e) => e.a === map.slots[0].node || e.b === map.slots[0].node).map((e) => e.index);
    const gates = w.gates.map((gid) => g.buildingById(gid));
    assert.equal(into.length, 4, 'four roads in');
    assert.deepEqual(gates.map((b) => g.wallPlan(zi).gates.find((c) => Math.hypot(c.x - b.x, c.y - b.y) < 1).edge).sort(), into.sort());
    for (const b of gates) {
      assert.deepEqual([b.kind, b.owner, b.built, b.faction], ['wall', 0, 1, faction]);
      assert.ok(Math.abs(b.maxHp - FACTIONS[faction].buildings.wall.hp * hp) < 1e-6 && b.hp === b.maxHp, `${faction}: ${b.hp} of ${b.maxHp}`);
      assert.ok(b.def === FACTIONS[faction].buildings.wall && WALL_MATERIALS.includes(b.def.material), `${faction}: a ${b.def.material} wall`);
    }
  }
});

test('the castle and the camp each have four ways to march, one down every road into the castle', () => {
  const map = MAPS.castle, nav = navs.castle;
  const into = nav.edges.filter((e) => e.a === map.slots[0].node || e.b === map.slots[0].node).map((e) => e.index);
  for (const i of [0, 1]) {
    const routes = nav.routes[i];
    assert.equal(routes.length, 4, `seat ${i}`);
    assert.deepEqual(into.filter((ei) => !routes.some((r) => r.edges.includes(ei))), [], `seat ${i} marches down every road`);
  }
  // A map that does not ask for more ways gets three to each enemy, as before.
  assert.ok(MAP_ORDER.filter((id) => id !== 'castle').every((id) => MAPS[id].waysEach === undefined));
  assert.equal(navs.desert.routes[0].length, 3);
});

test('the camp starts with a field out on each flank, on the long roads round to the castle', () => {
  const map = MAPS.castle, nav = navs.castle;
  const fields = map.zones.filter((z) => z.owner === 1);
  assert.equal(fields.length, 2);
  assert.ok(fields.some((z) => z.x < map.width / 2) && fields.some((z) => z.x > map.width / 2), 'one each side');
  for (const z of fields) {
    const e = nav.edges[nav.nearest(z.x, z.y).edge];
    assert.deepEqual([e.a, e.b].sort(), [map.slots[0].node, map.slots[1].node].sort(), `${z.id} is on a road from the camp to the castle`);
  }
});

test('the new maps\' dungeons are where the sketches put them', () => {
  // The castle's: in the middle, each by one of the roads out of the castle's front.
  const castle = MAPS.castle, cnav = navs.castle;
  const fronts = cnav.edges.filter((e) => e.b === castle.slots[0].node && e.a === 'm').map((e) => e.index);
  assert.equal(fronts.length, 2);
  assert.deepEqual(castle.dungeons.map((d) => cnav.nearest(d.x, d.y).edge).sort(), fronts.sort());
  for (const d of castle.dungeons) assert.ok(Math.abs(d.y - castle.height / 2) < castle.height / 4, `${d.id} is in the middle`);
  // The piggy's: one by each lane, between the middle and an end.
  const piggy = MAPS.piggy, pnav = navs.piggy;
  const lanes = pnav.edges.filter((e) => e.b === piggy.slots[1].node && (e.a === piggy.slots[0].node || e.a === piggy.slots[2].node)).map((e) => e.index);
  assert.equal(lanes.length, 2);
  assert.deepEqual(piggy.dungeons.map((d) => pnav.nearest(d.x, d.y).edge).sort(), lanes.sort());
});

// The shortest walk from a junction to a point: by road as far as is best, then straight across the
// grass. A person can send a party anywhere, so this is the walk that counts, not the road alone.
function walkTo(nav, from, to) {
  const far = new Map([...nav.nodes.keys()].map((id) => [id, nav.nodePath(from, id)?.length ?? Infinity]));
  let best = Infinity;
  for (const e of nav.edges) {
    for (let k = 1; k < e.points.length; k++) {
      const p = e.points[k - 1], q = e.points[k], len = e.cum[k] - e.cum[k - 1];
      for (let s = 0, n = Math.max(1, Math.ceil(len / 20)); s <= n; s++) {
        const t = s / n, x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t, at = e.cum[k - 1] + len * t;
        best = Math.min(best, Math.min(far.get(e.a) + at, far.get(e.b) + e.length - at) + dist(x, y, to.x, to.y));
      }
    }
  }
  return best;
}

// How near a road comes to a point.
function roadGap(e, at) {
  let best = Infinity;
  for (let k = 1; k < e.points.length; k++) {
    const p = e.points[k - 1], q = e.points[k], dx = q.x - p.x, dy = q.y - p.y;
    const t = Math.max(0, Math.min(1, ((at.x - p.x) * dx + (at.y - p.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, dist(at.x, at.y, p.x + dx * t, p.y + dy * t));
  }
  return best;
}

test('the piggy in the middle starts with a field on each side, far nearer it than anyone else, and clear of the others\' roads', () => {
  const map = MAPS.piggy, nav = navs.piggy;
  const middle = map.slots[1];
  const fields = map.zones.filter((z) => z.owner === 1);
  assert.equal(fields.length, 2);
  assert.ok(fields.some((z) => z.x < middle.keep.x) && fields.some((z) => z.x > middle.keep.x), 'one each side');
  // The middle's own roads: every road that does not touch the top's or the bottom's gate.
  const ends = [map.slots[0].node, map.slots[2].node];
  const own = (e) => !ends.includes(e.a) && !ends.includes(e.b);
  for (const z of fields) {
    // Nobody is kept out: a party can cut across from a loop. But the middle walks there in well
    // under half the time anyone else does, by road and across the grass alike.
    const mine = walkTo(nav, middle.node, z);
    for (const i of [0, 2]) {
      const theirs = walkTo(nav, map.slots[i].node, z);
      assert.ok(mine * 2 < theirs, `seat ${i} walks ${theirs.toFixed(0)} to ${z.id}, and the middle ${mine.toFixed(0)}`);
    }
    // The others' roads keep well clear of it, so a march round a loop does not brush past it.
    for (const e of nav.edges) {
      if (own(e)) continue;
      const gap = roadGap(e, z) - z.r;
      assert.ok(gap >= 230, `${e.name} passes ${gap.toFixed(0)} from ${z.id}`);
    }
    // And no march goes down its road.
    const at = nav.nearest(z.x, z.y);
    assert.ok(own(nav.edges[at.edge]));
    for (const routes of nav.routes) for (const r of routes) assert.ok(!r.edges.includes(at.edge), `${r.id} goes by ${z.id}`);
  }
});

// ------------------------------------------------------------------------------------------------
// Dungeons
// ------------------------------------------------------------------------------------------------

test('every map has one to three dungeons, each with its own id and name, far enough apart', () => {
  const D = RULES.dungeon;
  for (const id of MAP_ORDER) {
    const { dungeons } = MAPS[id];
    assert.ok(Array.isArray(dungeons) && dungeons.length >= 1 && dungeons.length <= 3, `${id} has ${dungeons && dungeons.length} dungeons`);
    assert.equal(new Set(dungeons.map((d) => d.id)).size, dungeons.length, `${id}: two dungeons with one id`);
    assert.equal(new Set(dungeons.map((d) => d.name)).size, dungeons.length, `${id}: two dungeons with one name`);
    // Nor one called what a prize at the end is called: a dungeon was the Piggy Bank, and so is the
    // prize for the most money never spent.
    const prizes = new Set(AWARDS.map((a) => a.name.replace(/^the /i, '').toLowerCase()));
    for (const d of dungeons) assert.ok(!prizes.has(d.name.replace(/^the /i, '').toLowerCase()), `${id}: "${d.name}" is a prize's name too`);
    for (const d of dungeons) {
      assert.deepEqual(Object.keys(d).sort(), ['id', 'name', 'x', 'y'], `${id} ${d.id}`);
      assert.ok(typeof d.id === 'string' && d.id.length > 0);
      // A name to read on a small screen, in the house style: no shouting.
      assert.ok(typeof d.name === 'string' && d.name.length > 3 && d.name.length <= 28 && !/[!.]/.test(d.name), `${id}: "${d.name}"`);
      assert.ok(Number.isInteger(d.x) && Number.isInteger(d.y), `${id} ${d.id} is on whole numbers`);
    }
    // No order is near two doors, and the crowds at two doors do not mix.
    for (let i = 0; i < dungeons.length; i++) for (let j = i + 1; j < dungeons.length; j++) {
      const a = dungeons[i], b = dungeons[j];
      assert.ok(dist(a.x, a.y, b.x, b.y) >= 4 * D.enter, `${id}: ${a.id} and ${b.id} are ${dist(a.x, a.y, b.x, b.y).toFixed(0)} apart`);
    }
    // The game keeps them as the map says, open at level 1.
    const g = createGame({ map: MAPS[id], seed: 1, players: MAPS[id].slots.map(() => ({ faction: 'men', kind: 'human' })) });
    assert.deepEqual(g.dungeons.map((d) => [d.index, d.id, d.name, d.x, d.y, d.state, d.level]), dungeons.map((d, i) => [i, d.id, d.name, d.x, d.y, 'open', 1]));
  }
});

test('a dungeon door stands near a road, clear of keeps, zones and their walls, scenery, and the edge', () => {
  const D = RULES.dungeon, K = RULES.keep.radius;
  for (const id of MAP_ORDER) {
    const map = MAPS[id], nav = navs[id];
    for (const d of map.dungeons) {
      const tag = `${id} ${d.id} (${d.name}) at ${d.x},${d.y}`;
      // On the map, with room round it for a party's posts.
      assert.ok(d.x >= 200 && d.y >= 200 && d.x <= map.width - 200 && d.y <= map.height - 200, `${tag} is too near the edge`);
      // 100 to 280 from the middle of a road, as a build spot is.
      const road = nav.nearest(d.x, d.y).dist;
      assert.ok(road >= 100 && road <= 280, `${tag} is ${road.toFixed(0)} from a road`);
      // At least 150 from the edge of every keep.
      for (const s of map.slots) assert.ok(dist(d.x, d.y, s.keep.x, s.keep.y) - K >= 150, `${tag} is under a keep`);
      // Outside every zone's wall, with room to spare: an order into it is never inside a wall.
      for (const z of map.zones) {
        const spare = dist(d.x, d.y, z.x, z.y) - (z.r + RULES.wall.pad);
        assert.ok(spare >= D.radius, `${tag} is ${spare.toFixed(0)} outside ${z.id}'s wall`);
      }
      // Scenery keeps 150 clear of it.
      for (const f of map.features) assert.ok(gap(f, d) >= 150, `${tag} is ${gap(f, d).toFixed(0)} from ${f.name || f.type} at ${f.x},${f.y}`);
    }
  }
});

test('it is fair: opposite numbers walk as far by road to the dungeons', () => {
  // A party ordered into a dungeon goes by road, then off it to the door, as to any spot.
  for (const id of MAP_ORDER) {
    const map = MAPS[id], nav = navs[id];
    for (const group of MATCHED[id]) {
      const ways = group.map((i) => map.dungeons.map((d) => nav.path(nav.nodes.get(map.slots[i].node), d).length).sort((a, b) => a - b));
      for (let g = 1; g < group.length; g++) {
        ways[g].forEach((len, k) => assert.ok(within(len, ways[0][k], 0.03), `${id}: seat ${group[g]} walks ${len.toFixed(0)} to a dungeon where seat ${group[0]} walks ${ways[0][k].toFixed(0)}`));
      }
    }
  }
});

test('it is fair on the lopsided maps too: every side\'s nearest dungeon is about as far a walk', () => {
  // The castle and the camp, and the piggy in the middle and its neighbors, face different problems,
  // but no side gets to the loot first for nothing. The middle has a door down each lane, and the
  // top and the bottom one each, down their own. On a map of teams it is the team's nearest seat
  // that counts (the volcano's middle seats are nearer than their friends, on both sides alike).
  for (const id of MAP_ORDER) {
    const map = MAPS[id], nav = navs[id];
    const teams = [...new Set(map.slots.map((s) => s.team))];
    const nearest = teams.map((t) => Math.min(...map.slots.filter((s) => s.team === t)
      .flatMap((s) => map.dungeons.map((d) => nav.path(nav.nodes.get(s.node), d).length))));
    assert.ok(within(Math.min(...nearest), Math.max(...nearest), 0.05), `${id}: each side's nearest door is ${nearest.map(Math.round)} away`);
  }
});

test('maps are plain data: they survive a trip through JSON', () => {
  for (const id of MAP_ORDER) assert.deepEqual(JSON.parse(JSON.stringify(MAPS[id])), MAPS[id]);
});

// ------------------------------------------------------------------------------------------------
// Terrain effects
// ------------------------------------------------------------------------------------------------

test('every map has a terrain effect of its own, one the rules know, with somewhere for it to happen clear of the homes', () => {
  const kinds = MAP_ORDER.map((id) => MAPS[id].effect);
  assert.deepEqual(Object.fromEntries(MAP_ORDER.map((id, i) => [id, kinds[i]])),
    { meadow: 'geese', desert: 'sandstorm', snow: 'snowballs', volcano: 'fireballs', castle: 'fog', piggy: 'stampede' });
  for (const [i, kind] of kinds.entries()) assert.ok(Object.hasOwn(RULES.effects, kind), `${MAP_ORDER[i]}: ${kind}`);
  assert.equal(new Set(kinds).size, kinds.length, `each its own: ${kinds}`);
  for (const id of MAP_ORDER) {
    const map = MAPS[id], kind = map.effect, E = RULES.effects[kind];
    const g = createGame({ map, seed: 1, players: map.slots.map(() => ({ faction: 'men', kind: 'human' })) });
    assert.deepEqual(g.effect, { kind, next: E.first, times: 0 });
    const land = placesFor(g);
    // Whoever throws things is on the map, by name.
    if (E.landmark) assert.ok(map.features.some((f) => f.type === 'landmark' && f.name === E.landmark), `${id} has its ${E.landmark}`);
    if (kind === 'stampede') {
      assert.ok(land.runs.length >= 2, `${id}: roads for the pigs`);
      for (const r of land.runs) for (const p of r.points) assert.ok(intoHomes(map, p.x, p.y, E.width + RULES.maxUnitRadius) <= 0, `${id}: pigs at ${p.x},${p.y}`);
    } else if (kind !== 'fog') {
      assert.ok(land.places.length >= 50, `${id}: ${land.places.length} places for ${kind}`);
      for (const p of land.places) assert.ok(intoHomes(map, p.x, p.y, E.radius) <= 0, `${id}: ${kind} at ${p.x},${p.y}`);
    }
  }
});
