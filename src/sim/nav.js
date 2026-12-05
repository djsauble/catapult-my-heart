// Roads as a graph. Pure geometry, with no rules in it. The rules, the bots, and the pictures
// all use this file, so a unit walks exactly where the road is drawn.
//
// A map looks like this (see src/sim/maps.js for the real ones):
//
//   {
//     id: 'meadow', name: 'Buttercup Crossing', mode: '2v2', theme: 'meadow', blurb: '...',
//     width: 3600, height: 3200,                      // world units. x goes right, y goes down.
//     slots: [                                        // one for each keep, in seat order
//       { team: 0, kind: 'human', node: 'k0', keep: { x: 900, y: 2950 } },
//     ],
//     nodes: { k0: { x: 900, y: 2800, name: 'South Gate' } },   // road junctions. A name is optional.
//     edges: [ { a: 'k0', b: 'm', via: [{ x, y }], name: 'the Old Bridge' } ],  // roads. via bends them.
//     zones: [                                        // build zones
//       { id: 'z0', name: 'Home Field', x, y, r: 260, home: 0, spots: [{ x, y }] },   // home: a slot's own zone
//       { id: 'z5', name: 'The Middle', x, y, r: 220, owner: 1, spots: [...] },       // owner: who starts with it
//     ],
//     features: [ ... ],                              // scenery hints for the terrain painter. The rules ignore them.
//   }
//
// A slot's node is the road junction at its keep's gate. War parties step out there, and
// enemies who reach it are at the keep.

const STEP = 24; // world units between the points of a road's line, more or less
export const ROAD_HALF_WIDTH = 55;

export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

// A smooth line through the control points (a Catmull-Rom spline), as a list of close points.
function smooth(ctrl) {
  if (ctrl.length === 2) {
    const [p, q] = ctrl;
    const n = Math.max(1, Math.ceil(dist(p.x, p.y, q.x, q.y) / STEP));
    const out = [];
    for (let i = 0; i <= n; i++) out.push({ x: p.x + ((q.x - p.x) * i) / n, y: p.y + ((q.y - p.y) * i) / n });
    return out;
  }
  const out = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(dist(p1.x, p1.y, p2.x, p2.y) / STEP));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  const last = ctrl[ctrl.length - 1];
  out.push({ x: last.x, y: last.y });
  return out;
}

function lengths(points) {
  const cum = new Float64Array(points.length);
  for (let i = 1; i < points.length; i++) cum[i] = cum[i - 1] + dist(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
  return cum;
}

// How long a line of points is.
export function polylineLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
  return total;
}

// The point a given distance along a line of points, and which way the line heads there.
// Give cum (from a route or an edge) to skip measuring the line again.
export function pointAlong(points, d, cum = lengths(points)) {
  const total = cum[cum.length - 1];
  if (points.length === 1 || d <= 0) {
    const a = points[0], b = points[Math.min(1, points.length - 1)];
    const len = dist(a.x, a.y, b.x, b.y) || 1;
    return { x: a.x, y: a.y, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len, i: 0 };
  }
  if (d >= total) {
    const a = points[points.length - 2], b = points[points.length - 1];
    const len = dist(a.x, a.y, b.x, b.y) || 1;
    return { x: b.x, y: b.y, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len, i: points.length - 2 };
  }
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid; else hi = mid;
  }
  const a = points[lo], b = points[hi];
  const len = cum[hi] - cum[lo] || 1;
  const t = (d - cum[lo]) / len;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len, i: lo };
}

// The closest point on a line of points to (x, y): { x, y, d (how far along the line), dist, i }.
export function nearestOnPolyline(points, x, y, cum = lengths(points)) {
  let best = { x: points[0].x, y: points[0].y, d: 0, dist: dist(points[0].x, points[0].y, x, y), i: 0 };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const vx = b.x - a.x, vy = b.y - a.y;
    const len2 = vx * vx + vy * vy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / len2));
    const px = a.x + vx * t, py = a.y + vy * t;
    const dd = dist(px, py, x, y);
    if (dd < best.dist) best = { x: px, y: py, d: cum[i - 1] + Math.sqrt(len2) * t, dist: dd, i: i - 1 };
  }
  return best;
}

// The part of an edge's line from distance d0 to distance d1. It runs backward if d0 > d1.
function slice(edge, d0, d1) {
  const lo = Math.min(d0, d1), hi = Math.max(d0, d1);
  const start = pointAlong(edge.points, lo, edge.cum), end = pointAlong(edge.points, hi, edge.cum);
  const out = [{ x: start.x, y: start.y }];
  for (let i = 0; i < edge.points.length; i++) if (edge.cum[i] > lo + 1e-6 && edge.cum[i] < hi - 1e-6) out.push({ x: edge.points[i].x, y: edge.points[i].y });
  out.push({ x: end.x, y: end.y });
  return d0 <= d1 ? out : out.reverse();
}

// Joins lines end to end, dropping a point that repeats the one before it.
function join(parts) {
  const out = [];
  for (const part of parts) for (const p of part) {
    const last = out[out.length - 1];
    if (!last || dist(last.x, last.y, p.x, p.y) > 0.5) out.push(p);
  }
  return out;
}

// Reads a map and gets it ready: smooth roads, the ways between places, and each slot's routes.
export function prepareMap(map, { maxRoutes = 4, perTarget = 3 } = {}) {
  const nodes = new Map();
  for (const [id, n] of Object.entries(map.nodes)) nodes.set(id, { id, x: n.x, y: n.y, name: n.name || null, edges: [] });
  const edges = map.edges.map((e, index) => {
    const a = nodes.get(e.a), b = nodes.get(e.b);
    if (!a || !b) throw new Error(`Map ${map.id}: edge ${index} joins a node that is not there (${e.a}, ${e.b})`);
    const points = smooth([{ x: a.x, y: a.y }, ...(e.via || []), { x: b.x, y: b.y }]);
    const cum = lengths(points);
    const edge = { index, a: e.a, b: e.b, name: e.name || null, points, cum, length: cum[cum.length - 1] };
    a.edges.push(index);
    b.edges.push(index);
    return edge;
  });

  // The closest point on any road: { edge (its index), d (how far along it), x, y, dist }.
  function nearest(x, y) {
    let best = null;
    for (const edge of edges) {
      const hit = nearestOnPolyline(edge.points, x, y, edge.cum);
      if (!best || hit.dist < best.dist) best = { edge: edge.index, d: hit.d, x: hit.x, y: hit.y, dist: hit.dist };
    }
    return best;
  }

  // Shortest ways over the junctions. seeds is a list of { node, cost, edge } to start from.
  // weight(edge) may make some roads count as longer. Gives back each junction's cost, and how it was reached.
  function dijkstra(seeds, weight) {
    const cost = new Map(), from = new Map(), done = new Set();
    for (const s of seeds) if (!cost.has(s.node) || s.cost < cost.get(s.node)) { cost.set(s.node, s.cost); from.set(s.node, { node: null, edge: s.edge }); }
    for (;;) {
      let at = null;
      for (const [id, c] of cost) if (!done.has(id) && (at === null || c < cost.get(at))) at = id;
      if (at === null) break;
      done.add(at);
      for (const ei of nodes.get(at).edges) {
        const edge = edges[ei];
        const other = edge.a === at ? edge.b : edge.a;
        if (done.has(other)) continue;
        const c = cost.get(at) + edge.length * (weight ? weight(edge) : 1);
        if (!cost.has(other) || c < cost.get(other)) { cost.set(other, c); from.set(other, { node: at, edge: ei }); }
      }
    }
    return { cost, from };
  }

  // The junctions and roads from a seed to `end`, in walking order.
  function unwind(from, end) {
    const steps = [];
    for (let at = end; at !== null && from.has(at); at = from.get(at).node) steps.push({ node: at, edge: from.get(at).edge });
    return steps.reverse();
  }

  // An edge's line, walked from junction `start` to its other end.
  const walked = (edge, start) => (edge.a === start ? edge.points : edge.points.slice().reverse());

  // The way by road from one place to another: { points, length }. The line starts at `from` and
  // ends at `to`. With endOnRoad it stops at the road and does not step off to reach `to`.
  function path(from, to, { endOnRoad = false } = {}) {
    const s = nearest(from.x, from.y), t = nearest(to.x, to.y);
    const se = edges[s.edge], te = edges[t.edge];
    let best = Infinity, road = null;
    if (s.edge === t.edge) { best = Math.abs(s.d - t.d); road = slice(se, s.d, t.d); }
    const { cost, from: back } = dijkstra([
      { node: se.a, cost: s.d, edge: null },
      { node: se.b, cost: se.length - s.d, edge: null },
    ]);
    for (const [end, tail] of [[te.a, t.d], [te.b, te.length - t.d]]) {
      if (!cost.has(end) || cost.get(end) + tail >= best) continue;
      best = cost.get(end) + tail;
      const steps = unwind(back, end);
      const first = steps[0].node;
      const parts = [slice(se, s.d, first === se.a ? 0 : se.length)];
      for (let i = 1; i < steps.length; i++) parts.push(walked(edges[steps[i].edge], steps[i - 1].node));
      parts.push(slice(te, end === te.a ? 0 : te.length, t.d));
      road = join(parts);
    }
    const parts = [];
    if (s.dist > 6) parts.push([{ x: from.x, y: from.y }]);
    parts.push(road);
    if (!endOnRoad && t.dist > 6) parts.push([{ x: to.x, y: to.y }]);
    const points = join(parts);
    return { points, length: polylineLength(points) };
  }

  // The shortest way from junction to junction: { nodes, edges, length }, or null if there is none.
  function nodePath(a, b, weight) {
    const { cost, from } = dijkstra([{ node: a, cost: 0, edge: null }], weight);
    if (!cost.has(b)) return null;
    const steps = unwind(from, b);
    const used = steps.slice(1).map((s) => s.edge);
    return { nodes: steps.map((s) => s.node), edges: used, length: used.reduce((sum, ei) => sum + edges[ei].length, 0) };
  }

  function routeFrom(found, slot, target) {
    const parts = found.edges.map((ei, i) => walked(edges[ei], found.nodes[i]));
    const points = join(parts);
    return { id: '', slot, target, name: '', nodes: found.nodes, edges: found.edges, points, cum: lengths(points), length: found.length };
  }

  // Each slot's ways to march on its enemies. A slot gets the shortest way to each enemy keep,
  // then other ways that share little road with the ones it has, up to maxRoutes in all.
  const routes = map.slots.map((slot, si) => {
    const firsts = [], others = [];
    map.slots.forEach((foe, fi) => {
      if (fi === si || foe.team === slot.team) return;
      const taken = new Map(); // edge index -> how many of this pair's routes use it
      const found = [];
      for (let k = 0; k < perTarget; k++) {
        const way = nodePath(slot.node, foe.node, (edge) => 1 + 2.5 * (taken.get(edge.index) || 0));
        if (!way) break;
        const shared = way.edges.reduce((sum, ei) => sum + (taken.has(ei) ? edges[ei].length : 0), 0);
        if (k > 0 && (shared / way.length > 0.6 || way.length > found[0].length * 2.4)) break;
        if (found.some((f) => f.edges.join() === way.edges.join())) break;
        for (const ei of way.edges) taken.set(ei, (taken.get(ei) || 0) + 1);
        found.push(routeFrom(way, si, fi));
      }
      if (found.length) firsts.push(found[0]);
      others.push(...found.slice(1));
    });
    others.sort((p, q) => p.length - q.length);
    const list = [...firsts, ...others].slice(0, maxRoutes);
    // Name each route after the first named road or junction that is its alone.
    const count = new Map();
    const marks = (r) => [...r.edges.map((ei) => edges[ei].name), ...r.nodes.slice(1, -1).map((id) => nodes.get(id).name)].filter(Boolean);
    for (const r of list) for (const name of new Set(marks(r))) count.set(name, (count.get(name) || 0) + 1);
    list.forEach((r, i) => {
      const names = marks(r);
      r.id = `r${si}_${i}`;
      r.name = names.find((n) => count.get(n) === 1) || names[0] || (i === 0 ? 'the short way' : `the other way ${i}`);
    });
    return list;
  });

  // A way onto a route from where a unit stands: by road to the closest point of the route,
  // then along the rest of it. Gives { points, length }.
  function joinRoute(route, from) {
    const hit = nearestOnPolyline(route.points, from.x, from.y, route.cum);
    const rest = [{ x: hit.x, y: hit.y }];
    for (let i = hit.i + 1; i < route.points.length; i++) rest.push(route.points[i]);
    const lead = hit.dist > ROAD_HALF_WIDTH * 2 ? path(from, hit, { endOnRoad: true }).points : [{ x: from.x, y: from.y }];
    const points = join([lead, rest]);
    return { points, length: polylineLength(points) };
  }

  return { map, nodes, edges, routes, nearest, path, nodePath, joinRoute };
}

// Checks a map for mistakes. Gives back a list of what is wrong, in plain words. An empty list is a good map.
export function validateMap(map) {
  const bad = [];
  const say = (text) => bad.push(`${map.id || '(no id)'}: ${text}`);
  for (const key of ['id', 'name', 'mode', 'theme', 'width', 'height', 'slots', 'nodes', 'edges', 'zones']) if (map[key] === undefined) say(`has no ${key}`);
  if (bad.length) return bad;
  const inside = (p, margin = 0) => p.x >= margin && p.y >= margin && p.x <= map.width - margin && p.y <= map.height - margin;
  for (const [id, n] of Object.entries(map.nodes)) if (!inside(n, 60)) say(`node ${id} is off the map or too close to its edge`);
  let nav;
  try { nav = prepareMap(map); } catch (err) { say(err.message); return bad; }
  for (const edge of nav.edges) {
    if (edge.points.some((p) => !inside(p, ROAD_HALF_WIDTH))) say(`the road from ${edge.a} to ${edge.b} leaves the map`);
    if (edge.length < 120) say(`the road from ${edge.a} to ${edge.b} is too short (${edge.length.toFixed(0)})`);
  }
  map.slots.forEach((slot, i) => {
    if (!map.nodes[slot.node]) return say(`slot ${i} has no node ${slot.node}`);
    if (!inside(slot.keep, 110)) say(`slot ${i}'s keep is off the map or too close to its edge`);
    const n = map.nodes[slot.node];
    const d = dist(n.x, n.y, slot.keep.x, slot.keep.y);
    if (d < 100 || d > 220) say(`slot ${i}'s keep should be 100 to 220 from its gate node, and is ${d.toFixed(0)}`);
    if (!map.zones.some((z) => z.home === i)) say(`slot ${i} has no home zone`);
    if (!nav.routes[i].length) say(`slot ${i} has no route to an enemy`);
    map.slots.forEach((foe, j) => {
      if (foe.team !== slot.team && !nav.routes[i].some((r) => r.target === j)) say(`slot ${i} has no route to slot ${j}`);
    });
  });
  const spots = [];
  for (const zone of map.zones) {
    if (!inside(zone, 80)) say(`zone ${zone.id} is off the map`);
    if (zone.home !== undefined && zone.home !== null && !map.slots[zone.home]) say(`zone ${zone.id} is home to a slot that is not there`);
    if (zone.owner !== undefined && zone.owner !== null && !map.slots[zone.owner]) say(`zone ${zone.id} is owned by a slot that is not there`);
    if (!zone.spots || zone.spots.length < 2) say(`zone ${zone.id} needs at least two build spots`);
    for (const [k, s] of (zone.spots || []).entries()) {
      const tag = `zone ${zone.id} spot ${k}`;
      if (!inside(s, 70)) say(`${tag} is off the map`);
      if (dist(s.x, s.y, zone.x, zone.y) > zone.r) say(`${tag} is outside its zone`);
      const road = nav.nearest(s.x, s.y);
      if (road.dist < ROAD_HALF_WIDTH + 45) say(`${tag} is on a road (${road.dist.toFixed(0)} from its middle)`);
      if (road.dist > 280) say(`${tag} is too far from any road (${road.dist.toFixed(0)})`);
      for (const slot of map.slots) if (dist(s.x, s.y, slot.keep.x, slot.keep.y) < 150) say(`${tag} is under a keep`);
      for (const o of spots) if (dist(s.x, s.y, o.x, o.y) < 96) say(`${tag} is too close to ${o.tag}`);
      spots.push({ x: s.x, y: s.y, tag });
    }
  }
  for (const slot of map.slots) {
    const road = nav.nearest(slot.keep.x, slot.keep.y);
    if (road.dist < ROAD_HALF_WIDTH + 70) say(`a keep stands on a road (${road.dist.toFixed(0)} from its middle)`);
  }
  return bad;
}
