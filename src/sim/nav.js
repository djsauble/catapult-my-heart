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
//     waysEach: 4,                                    // optional: ways to each enemy the routes finder looks for (3)
//   }
//
// A slot's node is the road junction at its keep's gate. War parties step out there, and
// enemies who reach it are at the keep.
//
// ringCrossings() finds where the roads cross a circle: the gates of a wall round a zone.

const STEP = 24; // world units between the points of a road's line, more or less
export const ROAD_HALF_WIDTH = 55;
// A road point no more than this farther off than the nearest one is about as near. The middle
// of a roundabout is about as near to all of its ring.
const NEAR_TIE = 24;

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
// perTarget is how many ways to each enemy keep it looks for: the map's waysEach, or 3.
export function prepareMap(map, { maxRoutes = 4, perTarget = map.waysEach ?? 3 } = {}) {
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

  // The closest point on each road that is about as near as the nearest (see NEAR_TIE). Most
  // places get one. A way to or from such a place picks among them by road.
  function nearestFew(x, y) {
    const hits = [];
    let min = Infinity;
    for (const edge of edges) {
      const hit = nearestOnPolyline(edge.points, x, y, edge.cum);
      hits.push({ edge: edge.index, d: hit.d, x: hit.x, y: hit.y, dist: hit.dist });
      if (hit.dist < min) min = hit.dist;
    }
    return hits.filter((h) => h.dist <= min + NEAR_TIE);
  }

  // How far it is by road from (x, y) to every junction, counting the step onto the road.
  // starts are the road points it may step onto; `from` says how each junction was reached.
  function costsFrom(x, y) {
    const starts = nearestFew(x, y);
    const seeds = [];
    for (const s of starts) {
      const se = edges[s.edge];
      seeds.push({ node: se.a, cost: s.dist + s.d, edge: s.edge }, { node: se.b, cost: s.dist + se.length - s.d, edge: s.edge });
    }
    return { starts, ...dijkstra(seeds) };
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
  // Where a place is about as near to several roads, it takes whichever makes the whole way
  // shortest, steps on and off the road included.
  function path(from, to, { endOnRoad = false } = {}) {
    const { starts, cost, from: back } = costsFrom(from.x, from.y);
    const targets = nearestFew(to.x, to.y);
    let best = Infinity, s = starts[0], t = targets[0], end = null;
    for (const a of starts) for (const b of targets) {
      if (a.edge !== b.edge) continue;
      const c = a.dist + Math.abs(a.d - b.d) + b.dist;
      if (c < best) { best = c; s = a; t = b; end = null; }
    }
    for (const b of targets) {
      const te = edges[b.edge];
      for (const [node, tail] of [[te.a, b.d], [te.b, te.length - b.d]]) {
        if (!cost.has(node) || cost.get(node) + tail + b.dist >= best) continue;
        best = cost.get(node) + tail + b.dist;
        t = b;
        end = node;
      }
    }
    let road;
    if (end === null) road = slice(edges[s.edge], s.d, t.d);
    else {
      const steps = unwind(back, end);
      s = starts.find((a) => a.edge === steps[0].edge);
      const se = edges[s.edge], te = edges[t.edge];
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
  // Closest BY ROAD. The closest point as the crow flies can be a long walk by road, and the way
  // there can even run through the route's own end and back out.
  function joinRoute(route, from) {
    let at = nearestOnPolyline(route.points, from.x, from.y, route.cum);
    const near = at.dist <= ROAD_HALF_WIDTH * 2;
    if (!near) {
      const { starts, cost } = costsFrom(from.x, from.y);
      let best = Infinity, along = 0, d = 0;
      route.edges.forEach((ei, k) => {
        const node = route.nodes[k], edge = edges[ei];
        // Its junctions, reached by road...
        if (cost.has(node) && cost.get(node) < best) { best = cost.get(node); along = d; }
        // ...or the very road it stands by, if that is one of the route's.
        for (const s of starts) {
          if (s.edge === ei && s.dist < best) { best = s.dist; along = d + (edge.a === node ? s.d : edge.length - s.d); }
        }
        d += edge.length;
      });
      const last = route.nodes[route.nodes.length - 1];
      if (cost.has(last) && cost.get(last) < best) along = d;
      at = pointAlong(route.points, along, route.cum);
    }
    const rest = [{ x: at.x, y: at.y }];
    for (let i = at.i + 1; i < route.points.length; i++) rest.push(route.points[i]);
    const lead = near ? [{ x: from.x, y: from.y }] : path(from, at, { endOnRoad: true }).points;
    const points = join([lead, rest]);
    return { points, length: polylineLength(points) };
  }

  return { map, nodes, edges, routes, nearest, path, nodePath, joinRoute };
}

// Where the roads cross a circle round (cx, cy) of radius r: where a wall round a zone puts its
// gates. Gives [{ x, y, dx, dy, edge }], in order round the circle: the point on the circle, the way
// the road runs there (a unit vector pointing out of the circle), and the road's edge index.
// A road that passes through crosses twice, and one that ends inside crosses once. Crossings closer
// than mergeGap to each other, measured round the circle, share one: it sits half way between them
// on the circle, facing the way their roads face on average, with the edge of the one nearest it.
export function ringCrossings(nav, cx, cy, r, mergeGap = 0) {
  const raw = [];
  for (const edge of nav.edges) {
    const pts = edge.points, last = pts.length - 2;
    for (let i = 0; i <= last; i++) {
      const a = pts[i], b = pts[i + 1];
      const vx = b.x - a.x, vy = b.y - a.y, fx = a.x - cx, fy = a.y - cy;
      const A = vx * vx + vy * vy, B = 2 * (fx * vx + fy * vy), C = fx * fx + fy * fy - r * r;
      const disc = B * B - 4 * A * C;
      if (A === 0 || disc <= 0) continue; // a road that only touches the circle does not cross it
      const sq = Math.sqrt(disc);
      for (const t of [(-B - sq) / (2 * A), (-B + sq) / (2 * A)]) {
        // Each point between two pieces of road belongs to the piece after it, but the last.
        if (t < 0 || t > 1 || (t === 1 && i < last)) continue;
        const x = a.x + vx * t, y = a.y + vy * t, len = Math.sqrt(A);
        let dx = vx / len, dy = vy / len;
        if (dx * (x - cx) + dy * (y - cy) < 0) { dx = -dx; dy = -dy; }
        raw.push({ x, y, dx: dx || 0, dy: dy || 0, edge: edge.index, angle: Math.atan2(y - cy, x - cx) }); // || 0: no -0
      }
    }
  }
  if (!raw.length) return [];
  raw.sort((p, q) => p.angle - q.angle || p.edge - q.edge);
  // Start just after the widest gap round the circle, so no group is split where the angle wraps.
  const n = raw.length, TAU = Math.PI * 2;
  const gapAfter = (i) => (i === n - 1 ? raw[0].angle + TAU - raw[i].angle : raw[i + 1].angle - raw[i].angle);
  let start = 0, widest = -1;
  for (let i = 0; i < n; i++) if (gapAfter(i) > widest) { widest = gapAfter(i); start = (i + 1) % n; }
  const groups = [];
  let group = null;
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    const c = raw[i];
    // Angles keep climbing round the circle from the start, past the wrap.
    const angle = c.angle + (i < start ? TAU : 0);
    if (group && (angle - group.last) * r < mergeGap) { group.list.push(c); group.angles.push(angle); group.last = angle; }
    else { group = { list: [c], angles: [angle], last: angle }; groups.push(group); }
  }
  const out = groups.map(({ list, angles }) => {
    const mid = (angles[0] + angles[angles.length - 1]) / 2;
    let sx = 0, sy = 0, near = list[0], nearD = Infinity;
    list.forEach((c, k) => {
      sx += c.dx; sy += c.dy;
      const d = Math.abs(angles[k] - mid);
      if (d < nearD) { nearD = d; near = c; }
    });
    if (list.length === 1) return { x: list[0].x, y: list[0].y, dx: list[0].dx, dy: list[0].dy, edge: list[0].edge };
    const ox = Math.cos(mid), oy = Math.sin(mid);
    const len = Math.hypot(sx, sy);
    const [dx, dy] = len > 1e-6 ? [sx / len, sy / len] : [ox, oy];
    return { x: cx + ox * r, y: cy + oy * r, dx, dy, edge: near.edge };
  });
  // In order round the circle, from the angle -180 degrees.
  const at = (p) => Math.atan2(p.y - cy, p.x - cx);
  return out.sort((p, q) => at(p) - at(q));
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
