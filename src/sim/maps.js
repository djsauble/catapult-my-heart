// The six maps. The first four each come from a quarter of a child's pencil sketch: boxes for
// keeps, hat brims for home zones, blobs for build zones, and wobbly lines for roads. The castle
// and the piggy come from a second sheet of the same.
//
// The shape of a map is documented at the top of nav.js. A few things it does not say:
//
//   slot.kind     the seat's DEFAULT: 'human' or 'bot'. The lobby may change it.
//   zone.owner    who starts with an outside zone. Home zones belong to their keep.
//   slots         in seat order. Seat 0 is always a human at the bottom of the map, and
//                 humans come before bots. No two zones overlap.
//   waysEach      how many ways to each enemy keep the routes finder looks for (nav.js), if not
//                 three. Optional: the castle asks for four, one down each road into it.
//   features      scenery hints for the terrain painter: [{ type, x, y, rx, ry, name? }], an
//                 ellipse-ish blob. type is 'water', 'trees', 'rocks', or 'landmark'. Water is a
//                 pond, an oasis, a frozen pond, or lava, as the theme says. A landmark is one
//                 funny thing, and its name says what. The rules ignore features.
//   dungeons      doors a war party can go into for loot (src/sim/dungeons.js): [{ id, name, x, y }].
//                 Each map has one to three. Optional: a map with none plays as it did.
//   effect        the map's terrain effect (src/sim/effects.js), a kind in RULES.effects: the
//                 meadow's geese, the desert's sandstorm, the snowman's snowballs, the volcano's
//                 fireballs, the castle's fog, and the piggy's pigs. Each map has its own.
//                 Optional: a map with none plays as it did.
//   zone.startWall  { hp }: the zone starts walled for its owner, finished, its gates hp times as
//                 tough as usual (src/sim/game.js). Optional: only the castle has one.
//
// Every map is laid out once and copied into its mirror images, so no seat is better off
// than the one across from it. Meadow and volcano are mirrored top to bottom and left to
// right. Desert is turned half way round, so its winding road makes an S. Snow is turned
// a third of the way round, twice, for three corners that are all alike. The castle is
// lopsided on purpose, and mirrored left to right. The piggy is mirrored left to right, and
// top to bottom for its top and bottom keeps; the middle keep has nobody across from it. The
// dungeons are copied the same way, so every seat walks as far to them as its opposite numbers do.
//
// A feature's edge stays at least 150 from the edge of every road, from every build spot,
// and from the edge of every keep, and it stays out of every zone. A dungeon's door stands 100
// to 280 from a road, at least 150 from the edge of every keep, outside every zone's wall with
// room to spare, and with every feature 150 clear of it. test/maps.test.mjs checks.

const round = (p) => ({ x: Math.round(p.x), y: Math.round(p.y) });

// Mirror images. Each takes x, y and gives back where that point lands.
const mirror = (W, H, flipX, flipY) => (x, y) => ({ x: flipX ? W - x : x, y: flipY ? H - y : y });
const turn = (cx, cy, degrees) => {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return (x, y) => ({ x: cx + (x - cx) * c - (y - cy) * s, y: cy + (x - cx) * s + (y - cy) * c });
};

// Points round a center at the given angles, in degrees. 0 is to the right, and 90 is down
// (y goes down), so 270 is straight up. An angle may come with its own distance: [angle, r].
const around = (cx, cy, r, angles) => angles.map((a) => {
  const [d, far] = Array.isArray(a) ? a : [a, r];
  return { x: cx + far * Math.cos((d * Math.PI) / 180), y: cy + far * Math.sin((d * Math.PI) / 180) };
});

// Points along an arc of a circle, from one angle to another, not counting the ends. Roads
// bent through these come out round. A point close to each end keeps the bend smooth there.
function arcVia(cx, cy, r, from, to, step = 12) {
  const span = to - from, n = Math.max(1, Math.round(Math.abs(span) / step));
  const angles = [from + Math.sign(span) * 3];
  for (let i = 1; i < n; i++) angles.push(from + (span * i) / n);
  angles.push(to - Math.sign(span) * 3);
  return around(cx, cy, r, angles);
}

// A small kit for laying a map out. Every point goes through a mirror (t) on its way in.
function kit(meta) {
  const map = { ...meta, slots: [], nodes: {}, edges: [], zones: [], features: [], dungeons: [] };
  const pt = (t, p) => round(t(p.x, p.y));
  return {
    map,
    slot(t, team, kind, node, keep) {
      map.slots.push({ team, kind, node, keep: pt(t, keep) });
    },
    node(t, id, p, name) {
      const q = pt(t, p), old = map.nodes[id];
      if (old) {
        // A node on a mirror line comes round more than once. It must land in the same place.
        if (Math.hypot(old.x - q.x, old.y - q.y) > 1.5) throw new Error(`${meta.id}: node ${id} is placed twice`);
        return;
      }
      map.nodes[id] = name ? { ...q, name } : q;
    },
    road(t, a, b, via = [], name) {
      const edge = { a, b };
      if (via.length) edge.via = via.map((p) => pt(t, p));
      if (name) edge.name = name;
      map.edges.push(edge);
    },
    zone(t, z) {
      const c = pt(t, z);
      map.zones.push({ ...z, x: c.x, y: c.y, spots: z.spots.map((p) => pt(t, p)) });
    },
    dungeon(t, d) {
      map.dungeons.push({ ...d, ...pt(t, d) });
    },
  };
}

const same = (x, y) => ({ x, y });

// ------------------------------------------------------------------------------------------
// 1. Buttercup Crossing. Two bots along the top, two humans along the bottom. Each keep has a
// lane straight up to the keep across from it, two roads cross in the middle (the X in the
// sketch), and a long loop runs round each side. Laid out for the bottom-left corner, then
// mirrored into the other three.
function meadow() {
  const W = 3400, H = 3400;
  const k = kit({
    id: 'meadow', name: 'Buttercup Crossing', mode: '2v2', theme: 'meadow', effect: 'geese',
    blurb: 'Two roads cross in the middle. The geese were here first.',
    width: W, height: H,
  });
  // Seats 0 and 1 are the humans at the bottom. Seat 2 faces seat 0, and seat 3 faces seat 1.
  const corners = [mirror(W, H, false, false), mirror(W, H, true, false), mirror(W, H, false, true), mirror(W, H, true, true)];
  const home = ['Clover Yard', 'Thistle Yard', 'Bramble Yard', 'Nettle Yard'];
  const forward = ['the Turnip Patch', 'the Pumpkin Patch', 'the Hay Bales', 'the Molehills'];
  const forks = ['Muddy Fork', 'Puddle Fork', 'Wobbly Fork', 'Soggy Fork'];
  const arms = ['Pigsty Path', 'Hedgehog Hill', 'Windmill Way', 'Beehive Bend'];
  const lanes = { L: 'Cowpat Lane', R: 'Daisy Lane' };
  const loops = { L: 'the Scenic Route', R: 'the Even More Scenic Route' };
  const c = same(1700, 1700);
  k.node(same, 'c', c, 'Goose Corner');
  corners.forEach((t, q) => {
    const side = q & 1 ? 'R' : 'L';
    k.slot(t, q < 2 ? 0 : 1, q < 2 ? 'human' : 'bot', `g${q}`, { x: 800, y: 3100 });
    // Out of the gate, the road splits: the loop goes off to the side, and the trunk goes on
    // to the fork in the forward zone, where the lane goes straight on and the arm cuts across.
    k.node(t, `g${q}`, { x: 820, y: 2930 });
    k.node(t, `j${q}`, { x: 860, y: 2620 });
    k.node(t, `f${q}`, { x: 1100, y: 2250 }, forks[q]);
    k.node(t, `m${side}`, { x: 1250, y: 1700 });
    k.node(t, `o${side}`, { x: 240, y: 1700 });
    k.road(t, `g${q}`, `j${q}`);
    k.road(t, `j${q}`, `f${q}`, [{ x: 975, y: 2440 }]);
    k.road(t, `f${q}`, `m${side}`, [{ x: 1180, y: 1990 }, { x: 1250, y: 1840 }], lanes[side]);
    k.road(t, `f${q}`, 'c', [{ x: 1400, y: 1975 }], arms[q]);
    k.road(t, `j${q}`, `o${side}`, [{ x: 640, y: 2610 }, { x: 400, y: 2460 }, { x: 260, y: 2150 }, { x: 240, y: 1900 }], loops[side]);
    k.zone(t, {
      id: `home${q}`, name: home[q], x: 820, y: 2960, r: 320, home: q,
      spots: around(820, 2930, 220, [150, 195, 235, 320, 5, 45]),
    });
    k.zone(t, {
      id: `fore${q}`, name: forward[q], x: 1100, y: 2250, r: 250, owner: q,
      spots: around(1100, 2250, 180, [165, 225, 10, 65]),
    });
  });
  k.zone(same, { id: 'middle', name: 'Goose Corner', x: 1700, y: 1700, r: 260, spots: around(1700, 1700, 180, [0, 90, 180, 270]) });
  // A dungeon off each lane, half way between a human and the bot across from them.
  k.dungeon(same, { id: 'den0', name: 'the Rabbit Hole', x: 1100, y: 1700 });
  k.dungeon(mirror(W, H, true, false), { id: 'den1', name: 'the Cheese Cellar', x: 1100, y: 1700 });
  k.map.features.push(
    { type: 'landmark', name: 'duck pond', x: 1700, y: 2870, rx: 280, ry: 190 },
    { type: 'landmark', name: 'windmill', x: 1700, y: 560, rx: 190, ry: 190 },
    { type: 'water', x: 720, y: 1690, rx: 210, ry: 280 },
    { type: 'trees', x: 2700, y: 1680, rx: 210, ry: 290 },
    { type: 'trees', x: 250, y: 250, rx: 200, ry: 190 },
    { type: 'trees', x: 240, y: 3090, rx: 190, ry: 190 },
    { type: 'rocks', x: 3150, y: 250, rx: 190, ry: 160 },
    { type: 'trees', x: 3160, y: 3090, rx: 200, ry: 190 },
    { type: 'rocks', x: 1700, y: 1140, rx: 170, ry: 140 },
    { type: 'trees', x: 1700, y: 2250, rx: 180, ry: 150 },
    { type: 'rocks', x: 1270, y: 200, rx: 130, ry: 110 },
    { type: 'trees', x: 2130, y: 3200, rx: 130, ry: 110 },
    { type: 'trees', x: 650, y: 2180, rx: 130, ry: 130 },
    { type: 'water', x: 2750, y: 2180, rx: 130, ry: 110 },
  );
  return k.map;
}

// ------------------------------------------------------------------------------------------
// 2. The Long Way Round. A bot on top and a human below. One long road noodles through the
// middle, past the only build zone out there. Two flank roads are quicker, and have nothing
// on them but sand. Laid out for the human's half, then turned half way round for the bot's.
function desert() {
  const W = 2800, H = 3600;
  const k = kit({
    id: 'desert', name: 'The Long Way Round', mode: '1v1', theme: 'desert', effect: 'sandstorm',
    blurb: 'One road that wiggles, two that do not, and a great deal of sand.',
    width: W, height: H,
  });
  const halves = [same, turn(W / 2, H / 2, 180)];
  const c = same(1400, 1800);
  k.node(same, 'c', c, 'Halfway Rock');
  halves.forEach((t, q) => {
    k.slot(t, q, q === 0 ? 'human' : 'bot', `g${q}`, { x: 1400, y: 3250 });
    k.node(t, `g${q}`, { x: 1400, y: 3080 });
    // The noodle: up, right, round a bend, all the way left, round another, and on through
    // the middle. The bot's half is the same, turned round, so the whole thing makes an S.
    k.road(t, `g${q}`, 'c', [
      { x: 1410, y: 2880 }, { x: 1490, y: 2710 }, { x: 1660, y: 2640 }, { x: 1830, y: 2590 },
      { x: 1890, y: 2500 }, { x: 1810, y: 2400 }, { x: 1550, y: 2360 }, { x: 1200, y: 2310 },
      { x: 1000, y: 2240 }, { x: 930, y: 2110 }, { x: 1010, y: 1960 }, { x: 1200, y: 1850 },
    ], 'the Noodle');
    // A flank: out to the side, up, and in at the other gate. It is the same shape at both
    // ends, so each gate sees its two flanks leave at the same angle. Turned round, it is
    // the other flank.
    k.road(t, `g${q}`, `g${1 - q}`, [
      { x: 1150, y: 2950 }, { x: 790, y: 2680 }, { x: 650, y: 2200 }, { x: 650, y: 1400 }, { x: 790, y: 920 },
      { x: 1150, y: 650 },
    ], q === 0 ? 'Tumbleweed Trail' : 'Rattlesnake Ridge');
    k.zone(t, {
      id: `home${q}`, name: q === 0 ? 'Sunny Side' : 'Shady Side', x: 1400, y: 3100, r: 340, home: q,
      spots: around(1400, 3080, 250, [[150, 230], 180, [236, 300], [304, 300], 0, [30, 230]]),
    });
  });
  k.zone(same, { id: 'middle', name: 'the Middle of the Noodle', x: 1400, y: 1800, r: 260, spots: [same(1250, 1650), same(1550, 1650), same(1250, 1950), same(1550, 1950)] });
  // A dungeon half way up each flank, as far from one gate as from the other.
  halves.forEach((t, q) => k.dungeon(t, { id: `den${q}`, name: q === 0 ? 'the Echo Echo Cave' : 'the Lizard Burrow', x: 800, y: 1800 }));
  k.map.features.push(
    { type: 'landmark', name: 'very large skeleton of a fish', x: 430, y: 3170, rx: 290, ry: 190 },
    { type: 'landmark', name: 'sunken ship', x: 2370, y: 430, rx: 290, ry: 190 },
    { type: 'water', x: 2380, y: 3170, rx: 250, ry: 190 },
    { type: 'rocks', x: 420, y: 430, rx: 280, ry: 240 },
    { type: 'rocks', x: 2520, y: 1030, rx: 190, ry: 210 },
    { type: 'trees', x: 280, y: 2570, rx: 180, ry: 210 },
    { type: 'trees', x: 2520, y: 2570, rx: 170, ry: 190 },
    { type: 'rocks', x: 280, y: 1030, rx: 180, ry: 200 },
    { type: 'water', x: 230, y: 1760, rx: 160, ry: 300 },
    { type: 'trees', x: 2570, y: 1760, rx: 160, ry: 300 },
    { type: 'rocks', x: 930, y: 200, rx: 140, ry: 110 },
    { type: 'trees', x: 1870, y: 3400, rx: 140, ry: 110 },
    { type: 'rocks', x: 975, y: 1575, rx: 110, ry: 100 },
    { type: 'rocks', x: 1825, y: 2025, rx: 110, ry: 100 },
  );
  return k.map;
}

// ------------------------------------------------------------------------------------------
// 3. Three Cold Corners. Three humans, each on their own. Roads run round the outside from
// keep to keep, and three inner roads swirl into a zone in the middle. Laid out for the
// bottom keep, then turned a third of the way round for each of the other two.
function snow() {
  const W = 3600, H = 3400;
  const k = kit({
    id: 'snow', name: 'Three Cold Corners', mode: '1v1v1', theme: 'snow', effect: 'snowballs',
    blurb: 'Three keeps, one snowman, and nobody brought mittens.',
    width: W, height: H,
  });
  const O = { x: 1800, y: 1500 };
  const R = 1500; // from the middle to each keep
  const turns = [0, 120, 240].map((d) => turn(O.x, O.y, d));
  const spokes = ['the Slippy Slope', 'Icicle Alley', 'Sledding Hill'];
  const outers = ['Penguin Parade', 'the Long Cold Way', 'Mitten Mile'];
  const homes = ['Snowdrift Yard', 'Icicle Yard', 'Mitten Yard'];
  const dens = ['the Penguin Burrow', 'the Yeti Cave', 'the Ice Cream Cellar'];
  k.node(same, 'c', O, 'Snowball Junction');
  turns.forEach((t, q) => {
    const keep = { x: O.x, y: O.y + R };
    const gate = { x: O.x, y: O.y + R - 170 };
    k.slot(t, q, 'human', `g${q}`, keep);
    k.node(t, `g${q}`, gate);
    // The inner road leaves the gate straight, then swirls into the middle. All three swirl
    // the same way, like a pinwheel.
    k.road(t, `g${q}`, 'c', [{ x: O.x, y: O.y + 1000 }, { x: O.x - 60, y: O.y + 650 }, { x: O.x - 150, y: O.y + 330 }], spokes[q]);
    // The outer road to the next keep round. The three of them make one big ring through the gates.
    k.road(t, `g${q}`, `g${(q + 1) % 3}`, arcVia(O.x, O.y, R - 170, 90, 210), outers[q]);
    k.zone(t, {
      id: `home${q}`, name: homes[q], x: gate.x, y: gate.y, r: 340, home: q,
      spots: around(gate.x, gate.y, 300, [[150, 230], 210, 245, 295, 330, [30, 230]]),
    });
    // A dungeon inside the outer road, half way to the next keep round.
    k.dungeon(t, { id: `den${q}`, name: dens[q], ...around(O.x, O.y, R - 350, [150])[0] });
  });
  k.zone(same, { id: 'middle', name: 'Snowball Junction', x: O.x, y: O.y, r: 260, spots: around(O.x, O.y, 170, [185, 305, 65]) });
  k.map.features.push(
    { type: 'landmark', name: 'giant snowman', x: 1075, y: 1675, rx: 180, ry: 200 },
    { type: 'landmark', name: 'igloo', x: 2000, y: 780, rx: 190, ry: 160 },
    { type: 'water', x: 3120, y: 2950, rx: 300, ry: 210 },
    { type: 'water', x: 2330, y: 2030, rx: 240, ry: 190 },
    { type: 'trees', x: 450, y: 2930, rx: 290, ry: 260 },
    { type: 'trees', x: 300, y: 300, rx: 240, ry: 230 },
    { type: 'trees', x: 3300, y: 300, rx: 240, ry: 230 },
    { type: 'rocks', x: 1050, y: 3130, rx: 220, ry: 170 },
    { type: 'trees', x: 2530, y: 3130, rx: 220, ry: 170 },
    { type: 'trees', x: 1400, y: 700, rx: 200, ry: 180 },
    { type: 'rocks', x: 2700, y: 1550, rx: 190, ry: 200 },
    { type: 'trees', x: 1300, y: 2250, rx: 200, ry: 190 },
    { type: 'trees', x: 3330, y: 2380, rx: 200, ry: 200 },
    { type: 'rocks', x: 250, y: 2330, rx: 200, ry: 190 },
  );
  return k.map;
}

// ------------------------------------------------------------------------------------------
// 4. Mount Kaboom. Three bots along the top, three humans along the bottom. Every road runs
// into a roundabout in a big zone in the middle, and out again to the keeps across. Laid
// out for the left and middle keeps of the bottom row, then mirrored.
//
// The roundabout is small on purpose. Going round the far side of it shares so much road
// with the near side that the routes finder does not offer it, so each seat gets one route
// to each enemy, named for the road into that enemy's keep. A bigger ring would offer
// look-alike routes with no name of their own.
function volcano() {
  const W = 4400, H = 3400;
  const k = kit({
    id: 'volcano', name: 'Mount Kaboom', mode: '3v3', theme: 'volcano', effect: 'fireballs',
    blurb: 'Six keeps, one roundabout, and a mountain that will not stop grumbling.',
    width: W, height: H,
  });
  const C = { x: 2200, y: 1700 }, RING = 300;
  // Seats: 0, 1, and 2 along the bottom from the left; 3, 4, and 5 along the top. 3 faces 0.
  const sides = [[mirror(W, H, false, false), 0], [mirror(W, H, true, false), 2], [mirror(W, H, false, true), 3], [mirror(W, H, true, true), 5]];
  const middles = [[mirror(W, H, false, false), 1], [mirror(W, H, false, true), 4]];
  const homes = ['Toasty Yard', 'Smoky Yard', 'Crispy Yard', 'Sizzle Yard', 'Sooty Yard', 'Ember Yard'];
  const spokes = ['Cinder Lane', 'the Hot Foot', 'Soot Street', 'Pumice Path', 'the Warm Way', 'Ember Alley'];
  // Keeps go into the list in seat order.
  const seats = [];
  for (const [t, s] of sides) seats[s] = { t, x: 800 };
  for (const [t, s] of middles) seats[s] = { t, x: 2200 };
  seats.forEach(({ t, x }, s) => k.slot(t, s < 3 ? 0 : 1, s < 3 ? 'human' : 'bot', `g${s}`, { x, y: 3080 }));
  // The ring, in eight bits. Its nodes sit where roads join it, and at its far left and right.
  for (const [t, s] of sides) {
    const side = s === 0 || s === 3 ? 'L' : 'R';
    const end = s < 3 ? 'b' : 't';
    k.node(t, `r${s}`, around(C.x, C.y, RING, [150])[0]);
    k.node(t, `r${side}`, around(C.x, C.y, RING, [180])[0]);
    k.node(t, `r${end}`, around(C.x, C.y, RING, [90])[0]);
    k.road(t, `r${s}`, `r${end}`, arcVia(C.x, C.y, RING, 150, 90));
    k.road(t, `r${s}`, `r${side}`, arcVia(C.x, C.y, RING, 150, 180, 10));
    k.node(t, `g${s}`, { x: 880, y: 2920 });
    k.road(t, `g${s}`, `r${s}`, [{ x: 1150, y: 2560 }, { x: 1550, y: 2150 }], spokes[s]);
    k.zone(t, {
      id: `home${s}`, name: homes[s], x: 860, y: 2940, r: 330, home: s,
      spots: around(880, 2920, 250, [160, [195, 260], [235, 290], [270, 290], 350, [25, 230]]),
    });
  }
  for (const [t, s] of middles) {
    const end = s < 3 ? 'b' : 't';
    k.node(t, `g${s}`, { x: 2200, y: 2910 });
    k.road(t, `g${s}`, `r${end}`, [{ x: 2180, y: 2500 }], spokes[s]);
    k.zone(t, {
      id: `home${s}`, name: homes[s], x: 2200, y: 2930, r: 330, home: s,
      spots: around(2200, 2910, 260, [[150, 230], 195, [235, 290], [305, 290], 345, [30, 230]]),
    });
  }
  k.zone(same, { id: 'middle', name: 'the Hot Spot', x: C.x, y: C.y, r: RING + 160, spots: around(C.x, C.y, 175, [45, 135, 225, 315]) });
  // A dungeon off each side of the roundabout, just outside the Hot Spot's wall: the only roads out
  // here are the spokes and the ring, and a door must be near one.
  k.dungeon(same, { id: 'den0', name: 'the Toasty Cave', ...around(C.x, C.y, RING + 275, [180])[0] });
  k.dungeon(mirror(W, H, true, false), { id: 'den1', name: 'the Marshmallow Cellar', ...around(C.x, C.y, RING + 275, [180])[0] });
  k.map.features.push(
    { type: 'landmark', name: 'volcano', x: 725, y: 1700, rx: 300, ry: 280 },
    { type: 'landmark', name: 'giant toasted marshmallow', x: 2850, y: 3075, rx: 180, ry: 160 },
    { type: 'water', x: 3675, y: 1700, rx: 280, ry: 220 },
    { type: 'water', x: 1550, y: 330, rx: 260, ry: 180 },
    { type: 'water', x: 1300, y: 1700, rx: 150, ry: 220 },
    { type: 'rocks', x: 375, y: 1075, rx: 280, ry: 240 },
    { type: 'trees', x: 375, y: 2325, rx: 270, ry: 240 },
    { type: 'trees', x: 4025, y: 1075, rx: 270, ry: 240 },
    { type: 'rocks', x: 4025, y: 2325, rx: 280, ry: 240 },
    { type: 'rocks', x: 1550, y: 3075, rx: 250, ry: 200 },
    { type: 'trees', x: 2850, y: 330, rx: 250, ry: 190 },
    { type: 'rocks', x: 3150, y: 1700, rx: 170, ry: 200 },
    { type: 'rocks', x: 275, y: 275, rx: 200, ry: 190 },
    { type: 'trees', x: 4125, y: 3125, rx: 200, ry: 190 },
    { type: 'trees', x: 1700, y: 2580, rx: 180, ry: 160 },
    { type: 'rocks', x: 2700, y: 840, rx: 170, ry: 150 },
  );
  return k.map;
}

// ------------------------------------------------------------------------------------------
// 5. Siege the Castle. From a child's sketch: a castle at the bottom, ringed by walls, and a camp
// at the top that wants in. The castle (seat 0) starts walled, with a gate on every road in. The
// camp (seat 1) has a big yard under its keep, and starts with the two fields out on its flanks.
// A road runs down the middle to Pennant Corner and splits there into the two roads out of the
// castle's front, each past a dungeon. A long road loops round each side, from the camp through
// its field and round to the castle's side. Lopsided on purpose: walls for one, more ground for
// the other. Laid out for the left half, then mirrored left to right.
//
// Four roads into the castle, and four ways for each side to march (waysEach): both fronts and
// both loops. The routes finder looks for three ways to each enemy unless told otherwise.
//
// It plays fair (tools/balance.mjs, mirror): each seat wins 42% to 58% with the same faction in
// both. The castle's gates are nearly as tough as any wall's, and there is no zone in the middle:
// with one there, the castle took it early and held it, and with hard bots on both sides it won four
// games in five, walls or no walls.
function castle() {
  const W = 3200, H = 3800, cx = W / 2;
  const k = kit({
    id: 'castle', name: 'Siege the Castle', mode: '1v1', theme: 'castle', effect: 'fog',
    blurb: 'A castle with walls, a camp with ladders, and fog that gets in everywhere.',
    width: W, height: H, waysEach: 4,
  });
  const halves = [same, mirror(W, H, true, false)];
  k.slot(same, 0, 'human', 'g0', { x: cx, y: 3430 });
  k.slot(same, 1, 'bot', 'g1', { x: cx, y: 370 });
  k.node(same, 'g0', { x: cx, y: 3260 });
  k.node(same, 'g1', { x: cx, y: 540 });
  k.node(same, 'm', { x: cx, y: 1950 }, 'Pennant Corner');
  k.road(same, 'g1', 'm', [], 'Ladder Lane');
  const fronts = ['the Drawbridge Dash', 'the Turret Trot'];
  const loops = ['the Sneaky Path', 'the Sneakier Path'];
  const fields = ['the Ladder Shed', 'the Battering Barn'];
  const dens = ['the Royal Jam Cellar', 'the Dragon\'s Spare Room'];
  halves.forEach((t, q) => {
    // Out of the castle's front, up past a dungeon, to Pennant Corner.
    k.road(t, 'm', 'g0', [{ x: cx - 300, y: 2250 }, { x: cx - 440, y: 2620 }, { x: cx - 220, y: 2990 }], fronts[q]);
    // The long way: out of the camp, through its field, down the side, and in at the castle's side.
    k.road(t, 'g1', 'g0', [
      { x: cx - 320, y: 680 }, { x: cx - 820, y: 990 }, { x: cx - 1130, y: 1550 }, { x: cx - 1170, y: 2350 },
      { x: cx - 980, y: 3000 }, { x: cx - 560, y: 3350 },
    ], loops[q]);
    k.zone(t, { id: `field${q}`, name: fields[q], x: cx - 820, y: 990, r: 240, owner: 1, spots: around(cx - 820, 990, 165, [13, 73, 193, 253]) });
    // In the middle, by the top of each road out of the castle's front, just past Pennant Corner:
    // as far a walk from the camp's gate as from the castle's, so the loot is nobody's for nothing.
    k.dungeon(t, { id: `den${q}`, name: dens[q], x: cx - 200, y: 1900 });
  });
  k.zone(same, {
    // startWall hp was 0.6 (gates of 660), from before bots went into dungeons. Once they did, the
    // camp's waves went in past Pennant Corner while the castle's stayed home to mind its weak gates,
    // and with hard bots on both sides the castle won 41% to 48%. At 1, a wall like anybody's, hard
    // came out even, but normal bots in the castle, safe behind it, raided the camp's fields and won
    // 54% to 61%. At 0.9 (gates of 990) the castle wins 52% to 54% at normal and 46% at hard. The
    // two levels always sit about eight points apart, so this is about the middle of what fits.
    // (Hard then earned 0.8 of what a person earns. At 0.85 the castle wins about half at hard.)
    id: 'home0', name: 'the Courtyard', x: cx, y: 3290, r: 360, home: 0, startWall: { hp: 0.9 },
    spots: around(cx, 3260, 255, [50, 130, 202, [255, 300], [285, 300], 338]),
  });
  k.zone(same, {
    id: 'home1', name: 'Camp Knock-Knock', x: cx, y: 650, r: 360, home: 1,
    spots: around(cx, 540, 250, [213, 327, 57, 123, [57, 390], [123, 390]]),
  });
  k.map.features.push(
    { type: 'landmark', name: 'very old well', x: 1050, y: 1500, rx: 170, ry: 150 },
    { type: 'landmark', name: 'royal picnic', x: 2150, y: 1500, rx: 190, ry: 150 },
    { type: 'water', x: 800, y: 2450, rx: 130, ry: 220 },
    { type: 'trees', x: 2400, y: 2450, rx: 130, ry: 220 },
    { type: 'water', x: 1600, y: 2700, rx: 100, ry: 80 },
    { type: 'rocks', x: 300, y: 300, rx: 200, ry: 180 },
    { type: 'trees', x: 2900, y: 300, rx: 200, ry: 180 },
    { type: 'trees', x: 300, y: 3500, rx: 180, ry: 160 },
    { type: 'rocks', x: 2900, y: 3500, rx: 180, ry: 160 },
    { type: 'trees', x: 950, y: 250, rx: 160, ry: 110 },
    { type: 'rocks', x: 2250, y: 250, rx: 160, ry: 110 },
  );
  return k.map;
}

// ------------------------------------------------------------------------------------------
// 6. Piggy in the Middle. From a child's sketch: three keeps in a row, everyone for themselves.
// A lane runs from the middle keep up to the top keep and down to the bottom one, past a dungeon
// each way, half way along. The middle keep starts with a field on each side, down roads that go
// nowhere else, tucked in close to its yard: the loops pass them a good way off, and the middle
// walks to them in well under half the time anyone else does (a party can still cut across the
// grass from a loop). Two long roads loop round the outside from the top keep to the bottom
// one, past a mud bath each, and never go near the middle. Laid out for the bottom and the left,
// then mirrored top to bottom and left to right. The middle keep cannot be mirrored either way: it
// stands to the right of its gate, with one road out of its yard to the left field, and two round
// the keep, like a fence, to the right one.
//
// The lanes switch back and forth like a pig that has forgotten where it was going, so that they
// are as long as the loops, less a few steps. That is what makes it fair, and the sketch is what
// makes it slow: loops round the middle, its fields, and the lanes cannot be much shorter than 4200
// on a map this size, and a lane much shorter than a loop makes the middle the nearest keep for
// both the others. With lanes of 3000 to 3250 (in the pace of the other maps) the top and the
// bottom both went for the middle, and it won 0% to 1% at every level, even with gates three times
// as tough. A little shorter than the loops is right: as long, and the top and the bottom go for
// each other and leave the middle to win on time when easy bots play; 3% shorter, and the middle
// wins one game in five. The fields matter too: 100 nearer the loops, and hard bots passing by took
// them, and the middle won one game in seven. As it is, with nine factions, each seat wins 25% to
// 39% at normal and hard (tools/balance.mjs, mirror, two seeds), and the middle 32% on the whole.
// The nearest enemy is about 4330 away by road, where on the others it is 2600 to 3400, so its
// games run long: hard bots end only about half by conquest.
function piggy() {
  const W = 3600, H = 3600, cx = W / 2, cy = H / 2;
  const k = kit({
    id: 'piggy', name: 'Piggy in the Middle', mode: '1v1v1', theme: 'piggy', effect: 'stampede',
    blurb: 'Three keeps in a row. Somebody has to be in the middle. Mind the pigs.',
    width: W, height: H,
  });
  const ends = [same, mirror(W, H, false, true)];   // seat 0 at the bottom, seat 2 at the top
  const sides = [same, mirror(W, H, true, false)];
  const keepAt = { x: cx, y: H - 280 }, gate = { x: cx, y: H - 450 };
  // Seats in order: the bottom, the middle, and the top.
  k.slot(ends[0], 0, 'human', 'g0', keepAt);
  k.slot(same, 1, 'human', 'g1', { x: cx + 180, y: cy });
  k.slot(ends[1], 2, 'human', 'g2', keepAt);
  k.node(same, 'g1', { x: cx, y: cy });
  const lanes = ['Muddy Lane', 'Mucky Lane'];
  const yards = ['Oink Yard', 'Snort Yard'];
  const dens = ['the Truffle Cellar', 'the Big Mud Cave'];
  // Up out of the bottom yard, then three runs across, a hairpin at each turn, then up into the
  // middle's yard. S is how far out the hairpins swing, and R how far apart the runs are.
  // S was 795, and R 280 (lanes of 4346). With nine factions, and bots that go into dungeons and keep
  // a zone, the middle won 41% to 44% and the bottom 25% to 30%. Now the lanes are 4324, about as short
  // as the test lets them be (99% of a loop), so the top and the bottom look at the middle a little
  // more. R is 278 and not 280 for the names: at 280 the middle's two long ways round both went by
  // the same loop, so two of its routes had the same name.
  const S = 790, R = 278;
  const y1 = H - 760, y2 = y1 - R, y3 = y2 - R;
  const lane = [
    { x: cx, y: H - 640 },
    { x: cx - 100, y: y1 }, { x: cx - S + 120, y: y1 }, { x: cx - S, y: (y1 + y2) / 2 }, { x: cx - S + 120, y: y2 },
    { x: cx + S - 120, y: y2 }, { x: cx + S, y: (y2 + y3) / 2 }, { x: cx + S - 120, y: y3 }, { x: cx + 100, y: y3 },
    { x: cx, y: y3 - 100 },
  ];
  ends.forEach((t, q) => {
    const s = q === 0 ? 0 : 2;
    k.node(t, `g${s}`, gate);
    k.road(t, `g${s}`, 'g1', lane, lanes[q]);
    k.zone(t, {
      id: `home${s}`, name: yards[q], x: cx, y: gate.y + 60, r: 340, home: s,
      spots: [-1, 1].flatMap((sx) => [{ x: cx + sx * 200, y: H - 620 }, { x: cx + sx * 216, y: H - 325 }, { x: cx + sx * 150, y: H - 190 }]),
    });
    // Beside the lane's second run, half way along it by road: the end and the middle walk alike.
    k.dungeon(t, { id: `den${q}`, name: dens[q], x: cx + 90, y: H - 900 });
  });
  const loops = ['the Long Wallow', 'the Hog Highway'];
  const baths = ['the Mud Bath', 'the Hog Spa'];
  const B = 1050;
  sides.forEach((t, q) => {
    // The long way round, from the top keep to the bottom one: out of the yard sideways, and
    // round, past a mud bath on the outside.
    const down = [{ x: cx - 700, y: 480 }, { x: cx - B, y: 850 }, { x: cx - B, y: cy - 400 }, { x: cx - B, y: cy }];
    const up = down.slice(0, 3).reverse().map((p) => ({ x: p.x, y: H - p.y }));
    k.road(t, 'g2', 'g0', [...down, ...up], loops[q]);
    k.zone(t, { id: `bath${q}`, name: baths[q], x: cx - B - 150, y: cy, r: 160, spots: around(cx - B - 150, cy, 110, [100, 180, 260]) });
  });
  // The middle's fields: one down a road straight out of its gate, and one round the far side of its
  // keep, by either of two roads that meet past it.
  k.node(same, 'fL', { x: cx - 650, y: cy }, 'Acorn Corner');
  k.node(same, 'r', { x: cx + 480, y: cy });
  k.node(same, 'fR', { x: cx + 670, y: cy }, 'Truffle Corner');
  k.road(same, 'g1', 'fL', [], 'Acorn Alley');
  for (const t of ends) k.road(t, 'g1', 'r', [{ x: cx + 60, y: cy + 200 }, { x: cx + 240, y: cy + 280 }, { x: cx + 430, y: cy + 200 }], 'the Fence');
  k.road(same, 'r', 'fR', [], 'Truffle Trail');
  // Three spots a field. Was four: with eight spots out there as well as its yard's six, the middle
  // out-earned the others by a sixth, filled its fields with towers, and won 41% to 44%. With three,
  // and the shorter lanes above, it wins 25% to 38%.
  k.zone(same, { id: 'field0', name: 'the Acorn Patch', x: cx - 650, y: cy, r: 140, owner: 1, spots: around(cx - 650, cy, 110, [70, 180, 290]) });
  k.zone(same, { id: 'field1', name: 'the Truffle Patch', x: cx + 670, y: cy, r: 140, owner: 1, spots: around(cx + 670, cy, 110, [0, 110, 250]) });
  // The four outer spots were 325 out, at the sides, where the wall's ring (370) runs up and down:
  // it went straight through the buildings on them. About 290 out, they stand clear of it.
  k.zone(same, {
    id: 'home1', name: 'the Pigpen', x: cx, y: cy, r: 330, home: 1,
    spots: [...around(cx, cy, 230, [135, 225]), ...around(cx, cy, 290, [158, 202]), { x: cx + 265, y: cy - 125 }, { x: cx + 265, y: cy + 125 }],
  });
  k.map.features.push(
    { type: 'landmark', name: 'pigsty', x: 380, y: 420, rx: 210, ry: 170 },
    { type: 'landmark', name: 'the biggest puddle in the land', x: 3200, y: 3180, rx: 250, ry: 180 },
    { type: 'water', x: 3220, y: 420, rx: 200, ry: 150 },
    { type: 'trees', x: 380, y: 3180, rx: 200, ry: 170 },
    { type: 'rocks', x: 330, y: 1250, rx: 150, ry: 200 },
    { type: 'trees', x: 3270, y: 1250, rx: 150, ry: 200 },
    { type: 'trees', x: 330, y: 2350, rx: 150, ry: 200 },
    { type: 'rocks', x: 3270, y: 2350, rx: 150, ry: 200 },
    { type: 'rocks', x: 1000, y: 150, rx: 160, ry: 90 },
    { type: 'trees', x: 2600, y: 3450, rx: 160, ry: 90 },
  );
  return k.map;
}

export const MAPS = { meadow: meadow(), desert: desert(), snow: snow(), volcano: volcano(), castle: castle(), piggy: piggy() };
export const MAP_ORDER = ['meadow', 'desert', 'snow', 'volcano', 'castle', 'piggy'];
