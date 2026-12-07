// Tests for the road graph. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareMap, validateMap, polylineLength, pointAlong, nearestOnPolyline, dist, ringCrossings } from '../src/sim/nav.js';
import { TINY, LONG } from './helpers/tinymap.mjs';

const near = (a, b, slack = 1) => Math.abs(a - b) <= slack;

test('the tiny map is a good map', () => {
  assert.deepEqual(validateMap(TINY), []);
});

test('the long test map is a good map: one straight road through the middle, and one round the side', () => {
  assert.deepEqual(validateMap(LONG), []);
  const nav = prepareMap(LONG);
  assert.deepEqual(nav.routes[0].map((r) => r.name), ['the Middle', 'the Long Way']);
  assert.ok(near(nav.routes[0][0].length, 2600), `${nav.routes[0][0].length}`);
  // The middle road is straight up the middle, x = 700, for the terrain effects' tests.
  assert.ok(nav.routes[0][0].points.every((p) => near(p.x, 700, 1e-6)));
});

test('a bad map is told what is wrong with it', () => {
  const broken = structuredClone(TINY);
  broken.zones[2].spots[0] = { x: 700, y: 900 }; // on the road
  broken.slots[1].keep = { x: 700, y: 20 };
  const bad = validateMap(broken);
  assert.ok(bad.some((line) => line.includes('on a road')), bad.join('\n'));
  assert.ok(bad.some((line) => line.includes('keep')), bad.join('\n'));
});

test('roads are smooth lines of close points', () => {
  const nav = prepareMap(TINY);
  for (const edge of nav.edges) {
    for (let i = 1; i < edge.points.length; i++) {
      const gap = dist(edge.points[i - 1].x, edge.points[i - 1].y, edge.points[i].x, edge.points[i].y);
      assert.ok(gap > 0 && gap < 40, `gap of ${gap}`);
    }
    assert.ok(near(edge.length, polylineLength(edge.points)));
  }
  const straight = nav.edges[0];
  assert.ok(near(straight.length, 600));
});

test('the nearest road point is on the road', () => {
  const nav = prepareMap(TINY);
  const hit = nav.nearest(760, 1200);
  assert.ok(near(hit.x, 700) && near(hit.y, 1200));
  assert.ok(near(hit.dist, 60));
});

test('a path follows the road from end to end', () => {
  const nav = prepareMap(TINY);
  const way = nav.path({ x: 700, y: 1500 }, { x: 700, y: 300 });
  assert.ok(near(way.length, 1200, 2));
  assert.ok(way.points.every((p) => near(p.x, 700)));
  assert.ok(near(way.points[0].y, 1500) && near(way.points.at(-1).y, 300));
});

test('a path may start and end off the road, or stop at the road', () => {
  const nav = prepareMap(TINY);
  const way = nav.path({ x: 500, y: 1560 }, { x: 860, y: 900 });
  assert.deepEqual(way.points[0], { x: 500, y: 1560 });
  assert.deepEqual(way.points.at(-1), { x: 860, y: 900 });
  const stop = nav.path({ x: 500, y: 1560 }, { x: 860, y: 900 }, { endOnRoad: true });
  assert.ok(near(stop.points.at(-1).x, 700) && near(stop.points.at(-1).y, 900));
  assert.ok(stop.length < way.length);
});

test('a path on one road goes straight there, either way', () => {
  const nav = prepareMap(TINY);
  const up = nav.path({ x: 700, y: 1400 }, { x: 700, y: 1000 });
  const down = nav.path({ x: 700, y: 1000 }, { x: 700, y: 1400 });
  assert.ok(near(up.length, 400) && near(down.length, 400));
  assert.ok(up.points[0].y > up.points.at(-1).y && down.points[0].y < down.points.at(-1).y);
});

test('a path takes the shorter of two ways round', () => {
  const nav = prepareMap(TINY);
  const way = nav.path({ x: 220, y: 900 }, { x: 700, y: 900 }); // from the side road to the middle
  const viaSouth = nav.edges[2].length + 600, viaNorth = nav.edges[3].length + 600;
  assert.ok(near(way.length, Math.min(viaSouth, viaNorth), 3));
});

test('every slot gets routes to its enemy, the short way first', () => {
  const nav = prepareMap(TINY);
  for (const [slot, target] of [[0, 1], [1, 0]]) {
    const routes = nav.routes[slot];
    assert.equal(routes.length, 2);
    assert.ok(routes.every((r) => r.target === target && r.slot === slot));
    assert.ok(routes[0].length < routes[1].length);
    assert.equal(routes[0].name, 'the Middle');
    assert.equal(routes[1].name, 'the Long Way');
    assert.notEqual(routes[0].id, routes[1].id);
    const start = TINY.nodes[TINY.slots[slot].node], end = TINY.nodes[TINY.slots[target].node];
    for (const r of routes) {
      assert.ok(near(r.points[0].x, start.x) && near(r.points[0].y, start.y));
      assert.ok(near(r.points.at(-1).x, end.x) && near(r.points.at(-1).y, end.y));
      assert.ok(near(r.length, polylineLength(r.points), 2));
    }
  }
});

test('a map may ask for more or fewer ways to each enemy than three (waysEach)', () => {
  // A third road round the far side of TINY: three ways in all.
  const three = structuredClone(TINY);
  three.nodes.e = { x: 1260, y: 900 };
  three.edges.push({ a: 'k0', b: 'e', via: [{ x: 1180, y: 1500 }], name: 'the Far Side' }, { a: 'e', b: 'k1', via: [{ x: 1180, y: 300 }] });
  const ways = (map) => prepareMap(map).routes[0].map((r) => r.name);
  assert.deepEqual(ways(three), ['the Middle', 'the Long Way', 'the Far Side']);
  assert.deepEqual(ways({ ...three, waysEach: 2 }), ['the Middle', 'the Long Way']);
  assert.deepEqual(ways({ ...three, waysEach: 1 }), ['the Middle']);
  // More than there are is all there are; and an option given to prepareMap wins over the map's own.
  assert.deepEqual(ways({ ...three, waysEach: 4 }), ways(three));
  assert.deepEqual(prepareMap({ ...three, waysEach: 1 }, { perTarget: 3 }).routes[0].length, 3);
});

test('a unit can join a route from where it stands', () => {
  const nav = prepareMap(TINY);
  const route = nav.routes[0][0];
  const way = nav.joinRoute(route, { x: 730, y: 1000 });
  assert.deepEqual(way.points[0], { x: 730, y: 1000 });
  assert.ok(near(way.points.at(-1).y, 300));
  assert.ok(way.length < 760);
  // From far off the route, it comes by road.
  const far = nav.joinRoute(route, { x: 220, y: 900 });
  assert.ok(near(far.points.at(-1).y, 300));
  assert.ok(far.points.length > 10);
});

test('a unit joins a route where it is nearest by road, never past the route\'s end and back', () => {
  const nav = prepareMap(TINY);
  const route = nav.routes[0][0]; // the Middle, up to k1
  const side = nav.edges[3];      // the top half of the long way, from the side road to k1
  assert.deepEqual([side.a, side.b], ['side', 'k1']);
  const p = pointAlong(side.points, side.length * 0.6, side.cum);
  const way = nav.joinRoute(route, { x: p.x, y: p.y });
  const k1 = TINY.nodes.k1;
  assert.ok(near(way.points.at(-1).x, k1.x) && near(way.points.at(-1).y, k1.y));
  // The Middle is nearest as the crow flies part way down it, but by road it is nearest at k1.
  assert.ok(way.length <= side.length * 0.4 + 2, `a way of ${way.length.toFixed(0)}, where k1 is ${(side.length * 0.4).toFixed(0)} up the road`);
});

test('points along a line, and the nearest point on it', () => {
  const line = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
  const p = pointAlong(line, 150);
  assert.ok(near(p.x, 100) && near(p.y, 50) && near(p.dy, 1, 0.01));
  const hit = nearestOnPolyline(line, 120, 40);
  assert.ok(near(hit.x, 100) && near(hit.y, 40) && near(hit.d, 140) && near(hit.dist, 20));
});

test('where roads cross a circle: once for a road that ends inside it, twice for one that passes through', () => {
  const nav = prepareMap(TINY);
  const show = (list) => list.map((c) => [Math.round(c.x), Math.round(c.y), c.edge, Math.round(c.dx), Math.round(c.dy)]);
  // Round the middle junction, the road up from k0 and the road on to k1 each end inside: one crossing each.
  // They come in order round the circle, and each faces out along its road.
  const mid = ringCrossings(nav, 700, 900, 50);
  assert.deepEqual(show(mid), [[700, 850, 1, 0, -1], [700, 950, 0, 0, 1]]);
  // Part way up the Middle, the road passes through: in, and out.
  const through = ringCrossings(nav, 700, 1200, 100);
  assert.deepEqual(show(through), [[700, 1100, 0, 0, -1], [700, 1300, 0, 0, 1]]);
  for (const c of [...mid, ...through]) {
    assert.ok(near(dist(c.x, c.y, 700, c.y > 1000 ? 1200 : 900), c.y > 1000 ? 100 : 50, 1e-6), 'on the circle');
    assert.ok(nearestOnPolyline(nav.edges[c.edge].points, c.x, c.y).dist < 1e-6, 'on its road');
  }
  // A circle no road comes near.
  assert.deepEqual(ringCrossings(nav, 1200, 1500, 100), []);
});

test('road crossings close together round a circle share one', () => {
  const nav = prepareMap(TINY);
  // Round k0, the Middle and the Long Way leave about 73 apart round a circle of 60.
  const two = ringCrossings(nav, 700, 1500, 60, 50);
  assert.deepEqual(two.map((c) => c.edge).sort(), [0, 2]);
  const one = ringCrossings(nav, 700, 1500, 60, 110);
  assert.equal(one.length, 1);
  const [c] = one;
  // On the circle, half way round between the two, facing the way they face on average.
  assert.ok(near(dist(c.x, c.y, 700, 1500), 60, 1e-6));
  const angle = (p) => Math.atan2(p.y - 1500, p.x - 700);
  assert.ok(near(angle(c), (angle(two[0]) + angle(two[1])) / 2, 1e-9));
  const sx = two[0].dx + two[1].dx, sy = two[0].dy + two[1].dy, len = Math.hypot(sx, sy);
  assert.ok(near(c.dx, sx / len, 1e-9) && near(c.dy, sy / len, 1e-9));
  assert.ok([0, 2].includes(c.edge));
  // A circle that only just takes in a bit of road, where the angle wraps round: one, in the middle,
  // facing straight out, as the road runs both ways.
  const graze = ringCrossings(nav, 760, 1200, 61, 0);
  assert.equal(graze.length, 2);
  const [g] = ringCrossings(nav, 760, 1200, 61, 30);
  assert.ok(near(g.x, 699, 1e-6) && near(g.y, 1200, 1e-6) && near(g.dx, -1, 1e-9) && near(g.dy, 0, 1e-9), JSON.stringify(g));
});
