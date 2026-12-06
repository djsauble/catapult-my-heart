// Tests for the road graph. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareMap, validateMap, polylineLength, pointAlong, nearestOnPolyline, dist } from '../src/sim/nav.js';
import { TINY } from './helpers/tinymap.mjs';

const near = (a, b, slack = 1) => Math.abs(a - b) <= slack;

test('the tiny map is a good map', () => {
  assert.deepEqual(validateMap(TINY), []);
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
