// Elementals: stone, fire, wind, ice, and storm, all with something glowing inside. Odd, glowing,
// and apt to go off bang. Someone in the faction knits. Nobody knows who.
//
// The player color goes on something each one wears or carries: a bobble hat and scarf (Pebble),
// an apron and oven mitt (Ember), a scarf (Gale, Lava Lobber), a crash helmet (Boulder), a jumper
// (Frostling), boxing gloves and shorts (Magma Brute), and an umbrella (Stormcaller).
// Glows are flat, solid, lighter shapes, never gradients: a warm ring, a bright ball, a hot middle.
// A see-through glow looks fine on stone and olive on grass, so there are none.

import {
  OUTLINE, TAU, clamp, lerp, ease, easeIn, wave, strike, loop, hash, shade, mix, alpha, at, clipped,
  paint, rrect, ellipse, circle, poly, rpoly, soft, blob, limb, line, dot, eyes, mouth, star, sparkle,
  roundPath, ellipsePath, smoothPath, blobPath, rrectPath,
} from '../draw.js';
import { folk, idlePose, walkPose, throwPose, rising, cracks, smoke, flagpole, gable, wallGate } from './shared.js';

// The Elementals palette.
const E = {
  stone: '#9a9ea7', stoneDark: '#7c808a', stoneLight: '#c9ccd3', pebble: '#b0b4bc',
  slate: '#6d7184', slateDark: '#565a6b',
  basalt: '#4f4a54', basaltArm: '#5f5a66',
  coal: '#4b4649',
  lava: '#8c7f7c',            // the Lava Lobber's warm rock
  crag: '#a19a8c', cragDark: '#837c6f',   // the Crag's old, weathered granite
  moss: '#7aa84e', lichen: '#d6d98f',
  twig: '#9a6b3c', robin: '#a8703d', robinBreast: '#f08a4b',
  wind: '#e7eff7', windShade: '#b5c6d8', windLine: '#93a9c0',
  cloud: '#7c8096', cloudLight: '#aeb2c4', beard: '#eceef5',
  iron: '#6f7782', wood: '#8a5a34', copper: '#d0874a', paper: '#fffdf5', dust: '#e6dcc6',
};

// The three glowing cores.
const HOT = {
  ember: { main: '#ff8a2b', deep: '#e0561f', light: '#ffd166', pale: '#fff3c4' },
  ice: { main: '#7fd3ff', deep: '#3d9fd6', light: '#d4f2ff', pale: '#f4fcff' },
  storm: { main: '#9b6bff', deep: '#6a3fd1', light: '#d6c4ff', pale: '#f3edff' },
  wisp: { main: '#fff1b8', deep: '#eccb6e', light: '#fffbe8', pale: '#ffffff' },
};

// ---------------------------------------------------------------------------------------------------
// Small parts: glows, veins, speckles, ribbons
// ---------------------------------------------------------------------------------------------------

// A glow, the flat way: a solid disc, a little lighter than what it sits on. Not see-through:
// a see-through yellow over grass comes out olive, and nobody wants an olive glow.
function halo(ctx, x, y, r, color) {
  ctx.beginPath();
  ellipsePath(ctx, x, y, r, r);
  ctx.fillStyle = color;
  ctx.fill();
}

// A glow in the open air: a pale starburst with no outline. Cores, crystals, and sparks.
function burst(ctx, x, y, r, fill, o = {}) {
  star(ctx, x, y, r, fill, { points: o.points ?? 10, inner: o.inner ?? 0.72, outline: false, shade: false, light: false, rot: o.rot ?? 0 });
}

// A glowing core: a warm ring on whatever it sits in (o.bg), a bright ball, and a hot middle.
function core(ctx, x, y, r, hot, o = {}) {
  if (o.bg) halo(ctx, x, y, r * (o.spread ?? 1.75), mix(o.bg, hot.main, o.k ?? 0.4));
  circle(ctx, x, y, r, hot.main, { shade: hot.deep, light: hot.light, lw: o.lw ?? 2, sd: r * 0.35, ld: r * 0.3 });
  circle(ctx, x - r * 0.15, y - r * 0.15, r * 0.42, hot.pale, { outline: false, shade: false, light: false });
}

// A crack with fire (or ice, or storm) in it.
function vein(ctx, pts, hot, w = 1.4) {
  line(ctx, pts, OUTLINE, w + 1.7);
  line(ctx, pts, hot.main, w);
}

// A few darker flecks, so stone looks like stone. Clipped to the shape.
function speckle(ctx, build, x, y, w, h, seed, color, n = 6) {
  clipped(ctx, build, (c) => {
    for (let i = 0; i < n; i++) dot(c, x + hash(seed + i * 1.7) * w, y + hash(seed * 3 + i * 2.3) * h, 0.7 + hash(seed + i * 5.1) * 0.8, color);
  });
}

// A strip along a line of points, w0 wide at the start and w1 at the end. Scarves and tails.
function ribbonPath(c, pts, w0, w1 = w0) {
  const n = pts.length, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const hw = lerp(w0, w1, i / (n - 1)) / 2;
    L.push([pts[i][0] + dy * hw, pts[i][1] - dx * hw]);
    R.push([pts[i][0] - dy * hw, pts[i][1] + dx * hw]);
  }
  roundPath(c, [...L, ...R.reverse()], 1.2);
}

// A knitted scarf end: the strip, a stripe, and a fringe.
function scarfEnd(ctx, pts, w0, w1, col) {
  const n = pts.length, end = pts[n - 1], prev = pts[n - 2];
  const dx = end[0] - prev[0], dy = end[1] - prev[1], l = Math.hypot(dx, dy) || 1;
  for (let i = -1; i <= 1; i++) {
    const ox = (-dy / l) * i * w1 * 0.32, oy = (dx / l) * i * w1 * 0.32;
    line(ctx, [[end[0] + ox, end[1] + oy], [end[0] + ox + (dx / l) * 3.4, end[1] + oy + (dy / l) * 3.4]], col.dark, 1.3);
  }
  const build = (c) => ribbonPath(c, pts, w0, w1);
  paint(ctx, build, col.main, { shade: col.dark, light: col.light, sd: 1.4, ld: 0.9, lw: 2.2 });
  const m = pts[Math.max(1, n - 2)];
  clipped(ctx, build, (c) => { c.beginPath(); ellipsePath(c, m[0], m[1], 2.2, 6, Math.atan2(dy, dx)); c.fillStyle = col.light; c.fill(); });
  paint(ctx, build, null, { lw: 2.2 });
}

// A lumpy cloud: bumps on top, flatter underneath.
function cloudPath(c, x, y, w, h) {
  const pts = [[-0.5, 0.42], [-0.62, -0.05], [-0.42, -0.5], [-0.2, -0.36], [0.0, -0.98], [0.22, -0.5], [0.42, -0.62], [0.62, -0.02], [0.46, 0.46], [0, 0.56]];
  smoothPath(c, pts.map(([u, v]) => [x + u * w, y + v * h]));
}

// A zigzag bolt from a to b, fat enough to read at 1x.
function bolt(ctx, a, b, seed = 1, o = {}) {
  const n = o.n ?? 5, pts = [a];
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < n; i++) {
    const u = i / n, j = (hash(seed + i * 3.3) - 0.5) * (o.jag ?? 9) + (i % 2 ? 2 : -2);
    pts.push([a[0] + dx * u + (-dy / l) * j, a[1] + dy * u + (dx / l) * j]);
  }
  pts.push(b);
  const hot = o.hot || HOT.storm;
  line(ctx, pts, OUTLINE, (o.w ?? 2.6) + 2);
  line(ctx, pts, hot.main, o.w ?? 2.6);
  line(ctx, pts, hot.pale, (o.w ?? 2.6) * 0.4);
}

// A little flame: a teardrop with a hot middle. x, y is its foot. For fireballs and braziers.
function flame(ctx, x, y, w, h, s = 0, o = {}) {
  const f = (a, k = 1) => Math.sin(TAU * (s + a)) * w * 0.12 * k;
  const outer = (c) => roundPath(c, [
    [x + w * 0.5, y - h * 0.18, w * 0.4], [x + w * 0.25, y, w * 0.3], [x - w * 0.25, y, w * 0.3], [x - w * 0.5, y - h * 0.2, w * 0.4],
    [x - w * 0.34 + f(0), y - h * 0.62, w * 0.12], [x - w * 0.12 + f(0.3, 1.5), y - h + f(0.5, 0.5), 1],
    [x + w * 0.08, y - h * 0.58, w * 0.1], [x + w * 0.3 + f(0.6), y - h * 0.8, 1],
  ]);
  if (o.glow) burst(ctx, x, y - h * 0.4, w * 0.95, o.glow, { points: 9, inner: 0.7 });
  paint(ctx, outer, o.fill || HOT.ember.main, { shade: HOT.ember.deep, light: HOT.ember.light, sd: w * 0.12, lw: o.lw ?? 2.2 });
  soft(ctx, [[x - w * 0.26, y - h * 0.14], [x - w * 0.18, y - h * 0.5], [x + f(0.4) * 0.6, y - h * 0.68], [x + w * 0.2, y - h * 0.4], [x + w * 0.2, y - h * 0.1]], HOT.ember.light, { outline: false, shade: false, light: false });
  ellipse(ctx, x, y - h * 0.2, w * 0.14, h * 0.12, HOT.ember.pale, { outline: false, shade: false, light: false });
}

// ---------------------------------------------------------------------------------------------------
// Heads, hats, and knitwear
// ---------------------------------------------------------------------------------------------------

// The outline of a rock head, in head radii. The Crag's is craggier.
const ROCK_HEAD = [[-1.02, -0.3], [-0.74, -0.94], [0.08, -1.08], [0.84, -0.84], [1.1, -0.18], [1.12, 0.5], [0.78, 0.98], [0.02, 1.04], [-0.74, 0.86], [-1.1, 0.34]];

// A rock for a head: lumpy, with a brow, dot eyes, and no nose to speak of.
// o.eyeColor makes the eyes glow. o.glowMouth gives a mouth full of fire.
// o.outline and o.round change the shape: points in head radii, and how round the corners are.
function rockHead(fill, o = {}) {
  return (c, H) => {
    const r = H.r, P = H.P || {};
    const pts = (o.outline || ROCK_HEAD).map(([u, v]) => [r * u, r * v]);
    const build = (cc) => roundPath(cc, pts, r * (o.round ?? 0.34));
    paint(c, build, fill, { sd: r * 0.3, ld: 1.6 });
    speckle(c, build, -r, -r, r * 1.6, r * 2, o.seed ?? 3, shade(fill, -0.28), 5);
    // A crack down one cheek, and a chip off the jaw.
    line(c, [[-r * 0.62, -r * 0.05], [-r * 0.4, r * 0.22], [-r * 0.5, r * 0.5]], shade(fill, -0.4), 1.1);
    line(c, [[r * 0.3, r * 0.98], [r * 0.42, r * 0.84], [r * 0.6, r * 0.92]], shade(fill, -0.4), 1);
    if (o.veins) vein(c, [[-r * 0.7, -r * 0.55], [-r * 0.35, -r * 0.3], [-r * 0.4, r * 0.05]], o.veins, 1.1);
    // A brow ledge: a darker lip of rock over the eyes.
    if (o.ledge !== false) limb(c, [[r * 0.0, -r * 0.3 - (P.brow || 0) * 0.6], [r * 0.95, -r * 0.24 + (P.brow || 0) * 0.9]], 2.2, shade(fill, -0.2), { lw: 1.6 });
    const ex = r * 0.42, ey = r * 0.06, er = Math.max(1.4, r * 0.16);
    eyes(c, ex, ey, {
      gap: r * 0.52, r: er, shut: P.eyes === 'shut', happy: P.eyes === 'happy', look: P.look || 0,
      ...(o.eyeColor ? { color: o.eyeColor, glint: false } : {}),
    });
    const m = P.mouth || 'smile';
    if (m === 'none') return;
    if (o.glowMouth) {
      const open = m === 'open' || m === 'o';
      const mb = (cc) => roundPath(cc, [[r * 0.15, r * 0.48], [r * 0.85, r * 0.42], [r * 0.78, r * (open ? 0.86 : 0.62)], [r * 0.22, r * (open ? 0.86 : 0.64)]], r * 0.12);
      paint(c, mb, HOT.ember.main, { shade: HOT.ember.deep, light: false, lw: 1.6 });
      clipped(c, mb, (cc) => { cc.fillStyle = HOT.ember.light; cc.fillRect(r * 0.3, r * 0.5, r * 0.4, r * 0.1); });
      return;
    }
    mouth(c, r * 0.5, r * 0.55, m, r * 0.2);
  };
}

// A knitted bobble hat. Pebbles will not be seen without one.
function bobbleHat(col) {
  return (c, H) => {
    const r = H.r;
    const dome = (cc) => { cc.moveTo(-r * 1.02, -r * 0.5); cc.bezierCurveTo(-r * 1.0, -r * 1.75, r * 0.96, -r * 1.78, r * 1.02, -r * 0.52); cc.closePath(); };
    paint(c, dome, col.main, { shade: col.dark, light: col.light, sd: r * 0.3, ld: 1.6 });
    clipped(c, dome, (cc) => { for (const x of [-0.5, 0.05, 0.6]) line(cc, [[x * r, -r * 0.6], [x * r * 0.7, -r * 1.7]], col.dark, 1); });
    paint(c, dome, null);
    // The turned-up cuff, ribbed.
    const cuff = (cc) => roundPath(cc, [[-r * 1.14, -r * 0.8], [r * 1.12, -r * 0.82], [r * 1.08, -r * 0.4], [-r * 1.1, -r * 0.36]], r * 0.16);
    paint(c, cuff, shade(col.main, -0.1), { shade: col.dark, light: col.light, sd: 1.2, ld: 1 });
    clipped(c, cuff, (cc) => { for (let i = -3; i <= 3; i++) line(cc, [[i * r * 0.32, -r * 0.82], [i * r * 0.32, -r * 0.36]], col.dark, 0.9); });
    paint(c, cuff, null);
    // The bobble.
    blob(c, -r * 0.1, -r * 1.66, r * 0.46, r * 0.42, col.light, { lumps: 8, wobble: 0.14, seed: 4, shade: shade(col.light, -0.22), sd: 1.6 });
  };
}

// The scarf wrapped round the neck: drawn after the head so it sits in front of the chin.
function scarfWrap(col) {
  return (c, J) => {
    const h = J.L.bodyH, w = J.L.bodyW, y = -h + 1.5;
    const band = (cc) => roundPath(cc, [[-w * 0.44, y - 3.2], [w * 0.48, y - 3.6], [w * 0.52, y + 2.6], [-w * 0.46, y + 3]], 2.6);
    paint(c, band, col.main, { shade: col.dark, light: col.light, sd: 1.8, ld: 1 });
    clipped(c, band, (cc) => { for (let i = -3; i <= 3; i++) line(cc, [[i * 3.2, y - 4], [i * 3.2 + 1, y + 4]], col.dark, 0.8); });
    paint(c, band, null);
    // The front end hangs down the chest, clear of the arm.
    scarfEnd(c, [[-w * 0.08, y + 1], [-w * 0.16, y + 5], [-w * 0.12, y + 9]], 5, 4.4, col);
  };
}

// The other end of the scarf, hanging down the back and swinging. flap is -1..1.
function scarfTail(col, flap) {
  return (c, J) => {
    const h = J.L.bodyH, w = J.L.bodyW, y = -h + 1.5;
    scarfEnd(c, [[-w * 0.22, y], [-w * 0.55 - 1 - flap, y + 1.5 + flap * 0.8], [-w * 0.8 - 2 - flap * 1.6, y + 4.5 - flap * 1.4]], 5.2, 4.4, col);
  };
}

// A torso of stone, with a core showing through a crack. o.shape: 'belly' for a round one.
function stoneTorso(fill, hot, o = {}) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    const build = o.shape === 'belly'
      ? (cc) => roundPath(cc, [[-w * 0.44, -h, 6], [w * 0.4, -h, 6], [w * 0.64, -3, 7], [w * 0.46, 2.5, 3], [-w * 0.5, 2.5, 3], [-w * 0.62, -4, 7]])
      : (cc) => roundPath(cc, [[-w * 0.52, -h, 5], [w * 0.46, -h - 0.5, 5], [w * 0.6, 2.5, 4], [-w * 0.58, 2.5, 4]]);
    paint(c, build, fill, { sd: 3 });
    speckle(c, build, -w * 0.5, -h, w, h, o.seed ?? 7, shade(fill, -0.28), 4);
    if (hot) {
      const cx = w * (o.coreX ?? 0.14), cy = -h * (o.coreY ?? 0.42), cr = o.coreR ?? 3;
      clipped(c, build, (cc) => halo(cc, cx, cy, cr * 2, mix(fill, hot.main, 0.35)));
      vein(c, [[cx, cy], [cx - w * 0.22, cy + h * 0.24], [cx - w * 0.16, cy + h * 0.44]], hot, 1.2);
      vein(c, [[cx, cy], [cx + w * 0.26, cy - h * 0.18]], hot, 1.2);
      core(c, cx, cy, cr, hot, { lw: 1.8 });
    }
  };
}

// A knitted jumper with a snowflake on it. The Frostling is not cold. It just likes the jumper.
function jumper(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    const build = (cc) => roundPath(cc, [[-w * 0.46, -h, 5], [w * 0.46, -h, 5], [w * 0.6, 2.5, 4], [-w * 0.58, 2.5, 4]]);
    paint(c, build, col.main, { shade: col.dark, light: col.light, outline: false, sd: 2.6 });
    clipped(c, build, (cc) => {
      cc.fillStyle = col.dark;
      cc.fillRect(-w, -1.2, w * 2, 3.8);
      cc.fillStyle = col.light;
      for (let x = -w; x < w; x += 2.4) cc.fillRect(x, -1.2, 0.8, 3.8);
    });
    snowflake(c, w * 0.12, -h * 0.5, 3.6, '#ffffff');
    paint(c, build, null);
  };
}

function snowflake(ctx, x, y, r, color) {
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI + Math.PI / 2;
    line(ctx, [[x - Math.cos(a) * r, y - Math.sin(a) * r], [x + Math.cos(a) * r, y + Math.sin(a) * r]], color, 1.2);
  }
  dot(ctx, x, y, 0.9, color);
}

// A head made of ice: a faceted gem, blue cheeks, and an icicle on the nose.
function iceHead(c, H) {
  const r = H.r, P = H.P || {};
  const build = (cc) => roundPath(cc, [
    [-r * 0.98, -r * 0.3], [-r * 0.45, -r * 1.0], [r * 0.55, -r * 0.96], [r * 1.06, -r * 0.2],
    [r * 0.88, r * 0.74], [-r * 0.08, r * 1.02], [-r * 0.86, r * 0.62],
  ], r * 0.28);
  paint(c, build, HOT.ice.light, { shade: HOT.ice.main, light: '#ffffff', sd: r * 0.32, ld: 1.6 });
  clipped(c, build, (cc) => {
    line(cc, [[-r * 0.45, -r * 1.0], [-r * 0.15, -r * 0.35], [r * 0.55, -r * 0.96]], '#ffffff', 1.2);
    line(cc, [[-r * 0.15, -r * 0.35], [-r * 0.86, r * 0.62]], alpha(HOT.ice.deep, 0.35), 1);
  });
  // Cold cheeks are blue, not pink.
  ellipse(c, r * 0.1, r * 0.42, r * 0.22, r * 0.13, alpha(HOT.ice.deep, 0.45), { outline: false, shade: false, light: false });
  eyes(c, r * 0.42, r * 0.04, { gap: r * 0.52, r: Math.max(1.4, r * 0.16), shut: P.eyes === 'shut', happy: P.eyes === 'happy', brow: P.brow, look: P.look || 0, color: '#1f3a5c' });
  poly(c, [[r * 0.98, r * 0.18], [r * 1.12, r * 0.2], [r * 1.04, r * 0.62]], HOT.ice.pale, { lw: 1.4, light: false, shade: false });
  if ((P.mouth || 'smile') !== 'none') mouth(c, r * 0.5, r * 0.56, P.mouth || 'smile', r * 0.2);
}

// Icicles sticking up out of the Frostling's head, swept back.
function icicles(c, H) {
  const r = H.r;
  for (const [bx, by, tx, ty] of [[-0.74, -0.5, -1.7, -1.5], [-0.36, -0.82, -0.85, -2.0], [0.08, -0.9, 0.1, -2.1], [0.5, -0.78, 0.86, -1.6]]) {
    rpoly(c, [[(bx - 0.34) * r, (by + 0.2) * r], [tx * r, ty * r, 0.8], [(bx + 0.34) * r, by * r]], 1.4, HOT.ice.light, { shade: HOT.ice.main, light: '#ffffff', sd: 2 });
  }
}

// A flame for a head: a round bottom and three tongues that lean back. s is the flicker, tall
// stretches the tongues.
function flamePath(c, r, s = 0, tall = 1) {
  const f = (a) => Math.sin(TAU * (s + a)) * r * 0.14;
  roundPath(c, [
    [r * 1.0, r * 0.15, r * 0.6], [r * 0.55, r * 1.0, r * 0.6], [-r * 0.6, r * 0.95, r * 0.6], [-r * 1.05, r * 0.1, r * 0.5],
    [-r * 1.25, -r * 0.75 * tall, r * 0.3], [-r * 1.75 + f(0), -r * 1.6 * tall, 1], [-r * 0.82, -r * 1.08 * tall, r * 0.25],
    [-r * 0.5 + f(0.33), -r * 2.3 * tall, 1], [-r * 0.02, -r * 1.22 * tall, r * 0.25], [r * 0.52 + f(0.66), -r * 1.75 * tall, 1],
    [r * 0.88, -r * 0.72, r * 0.45],
  ]);
}

function flameHead(s, tall) {
  return (c, H) => {
    const r = H.r, P = H.P || {};
    paint(c, (cc) => flamePath(cc, r, s, tall), HOT.ember.main, { shade: HOT.ember.deep, light: HOT.ember.light, sd: r * 0.25, ld: 1.6 });
    at(c, r * 0.08, r * 0.3, 0, (cc) => paint(cc, (b) => flamePath(b, r, s + 0.2, tall * 0.9), HOT.ember.light, { outline: false, shade: false, light: false }), 0.64);
    ellipse(c, r * 0.12, r * 0.58, r * 0.42, r * 0.28, HOT.ember.pale, { outline: false, shade: false, light: false });
    eyes(c, r * 0.4, r * 0.12, { gap: r * 0.5, r: Math.max(1.4, r * 0.15), shut: P.eyes === 'shut', happy: P.eyes === 'happy', brow: P.brow, look: P.look || 0 });
    if ((P.mouth || 'grin') !== 'none') mouth(c, r * 0.48, r * 0.6, P.mouth || 'grin', r * 0.2);
  };
}

// A barbecue apron, so the Ember does not get fire on its fire.
function apron(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH, top = -h + 2.5, bot = 4.5;
    line(c, [[-w * 0.3, top], [-w * 0.05, -h - 3]], col.dark, 1.5);
    line(c, [[w * 0.38, top], [w * 0.2, -h - 3]], col.dark, 1.5);
    const build = (cc) => roundPath(cc, [[-w * 0.36, top, 2], [w * 0.44, top, 2], [w * 0.56, bot, 2.5], [-w * 0.44, bot, 2.5]]);
    paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 2.2 });
    clipped(c, build, (cc) => { cc.fillStyle = col.light; cc.fillRect(-w, bot - 2.2, w * 2, 2.2); });
    rrect(c, -w * 0.1, -h * 0.32, w * 0.42, h * 0.28, 1.2, shade(col.main, -0.08), { shade: false, light: false, lw: 1.3, line: col.dark });
    paint(c, build, null);
  };
}

// The bow at the back of the apron strings.
function apronBow(col) {
  return (c, J) => {
    const w = J.L.bodyW, y = -J.L.bodyH * 0.45;
    ellipse(c, -w * 0.6, y - 1.8, 2.6, 1.8, col.main, { rot: -0.5, lw: 1.5, shade: col.dark, light: false });
    ellipse(c, -w * 0.62, y + 1.8, 2.6, 1.8, col.main, { rot: 0.5, lw: 1.5, shade: col.dark, light: false });
  };
}

// A puffy oven mitt for throwing fire. Grip space: up the fingers is -y.
function ovenMitt(col) {
  return (c) => {
    ellipse(c, 3.6, -0.8, 2.1, 2.8, col.main, { shade: col.dark, light: false, rot: 0.45, lw: 2 });
    const build = (cc) => roundPath(cc, [[-3.8, 3.2, 1.5], [-4.2, -3.2, 3], [-1.2, -6.8, 3], [3, -5.8, 3], [4, 3.2, 1.5]], 2);
    paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 1.8, ld: 1, lw: 2 });
    rrect(c, -4.4, 1.8, 9, 3.4, 1.2, col.light, { light: false, sd: 1, lw: 1.8 });
  };
}

// A fist of stone, bigger than it has any right to be.
function stoneFist(fill, s = 1) {
  return (c) => {
    paint(c, (cc) => blobPath(cc, 0, 0.4, 5.2 * s, 4.8 * s, 6, 0.1, 4), fill, { sd: 1.8, ld: 1 });
    line(c, [[1.6 * s, -2.6 * s], [2 * s, 2.6 * s]], shade(fill, -0.32), 1);
  };
}

// A blocky foot of stone. Used as folk's boot hook.
function stoneFoot(fill) {
  return (c, x, y, near) => rpoly(c, [[x - 3.6, y], [x - 3.2, y - 4.6], [x + 3.4, y - 4.6], [x + 5.6, y]], 1.6, near ? fill : shade(fill, -0.14), { sd: 1.2, ld: 0.8 });
}

// A boxing glove in the player color, so the Magma Brute does not set fire to what it punches.
// Grip space: up is toward the knuckles, so the cuff sits toward the arm.
function glove(col, far = false) {
  return (c) => {
    const fill = far ? shade(col.main, -0.12) : col.main;
    rrect(c, -4.6, 1.6, 9.2, 4.6, 1.6, far ? shade(col.light, -0.12) : col.light, { light: false, sd: 1.2 });
    const g = (cc) => roundPath(cc, [[-5.4, 2.4, 3], [-5.9, -5, 5], [0.4, -8.4, 5], [5.9, -4.4, 5], [5.2, 2.4, 3]], 3);
    paint(c, g, fill, { shade: col.dark, light: col.light, sd: 2.4, ld: 1.4 });
    limb(c, [[-3.4, -0.6], [2.6, -2.4]], 1.6, shade(fill, -0.15), { lw: 1.2 });
  };
}

// The angle that points a hand-held thing along the arm, from shoulder to hand.
const gripOf = (sh, hd) => Math.atan2(hd[0] - sh[0], -(hd[1] - sh[1]));

// An umbrella in the player color. Grip space: the hand is at 0, the canopy up the shaft.
function umbrella(col, len) {
  return (c) => {
    limb(c, [[0, -2], [0, 4], [-0.6, 6.6], [-3.2, 7], [-4.4, 5.2]], 2.4, E.wood, { smooth: true });
    limb(c, [[0, 1], [0, -len - 10]], 1.8, E.iron);
    const R = 19, rim = -len, top = -len - 14;
    const ribs = [-R, -R * 0.5, 0, R * 0.5, R];
    const build = (cc) => {
      cc.moveTo(-R, rim);
      cc.bezierCurveTo(-R * 0.98, top + 2, R * 0.98, top + 2, R, rim);
      for (let i = ribs.length - 1; i > 0; i--) cc.quadraticCurveTo((ribs[i] + ribs[i - 1]) / 2, rim - 3.4, ribs[i - 1], rim);
      cc.closePath();
    };
    paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 2.8, ld: 1.6 });
    clipped(c, build, (cc) => { for (const x of ribs.slice(1, -1)) line(cc, [[0, top + 1], [x, rim]], col.dark, 1.1); });
    paint(c, build, null);
    limb(c, [[0, top + 2], [0, top - 2.5]], 2, E.iron);
  };
}

// The Stormcaller's beard, which is a cloud. Fluffy, and a little damp.
function cloudBeard(c, H) {
  const r = H.r;
  soft(c, [[r * 0.0, r * 0.42], [r * 0.5, r * 0.3], [r * 1.08, r * 0.46], [r * 1.12, r * 0.95], [r * 0.86, r * 1.18], [r * 0.7, r * 1.62], [r * 0.36, r * 1.34], [r * 0.1, r * 1.5], [-r * 0.12, r * 0.98]], E.beard, { shade: E.cloudLight, light: '#ffffff', sd: 2, lw: 2.2 });
}

// ---------------------------------------------------------------------------------------------------
// Pebble: a small stone golem in a bobble hat and scarf. Hits things with both fists.
// ---------------------------------------------------------------------------------------------------

function pebbleLook(col, flap) {
  return {
    headR: 11.5, bodyW: 21, bodyH: 15, legLen: 7.5, legW: 7, armLen: 11.5, armW: 6.2,
    skin: E.pebble, sleeve: E.stone, hand: E.pebble, trousers: E.stoneDark,
    body: stoneTorso(E.stoneDark, HOT.ember, { coreY: 0.45, coreX: 0.2, shape: 'belly' }),
    head: rockHead(E.pebble, { seed: 3 }),
    hat: bobbleHat(col),
    back: scarfTail(col, flap),
    beforeNear: scarfWrap(col),
    boot: stoneFoot(E.stoneDark),
    nearItem: stoneFist(E.pebble, 1.15), nearOver: true,
    farItem: stoneFist(shade(E.pebble, -0.14), 1.1), farOver: true,
  };
}

// Both fists up over the head, then down like a dropped piano.
function slamPose(t) {
  const k = strike(t), up = Math.max(0, -k), dn = Math.max(0, k);
  const pose = idlePose(0);
  const hand = k < 0 ? [lerp(6, 0, up), lerp(-2, -21, up)] : [lerp(6, 15, dn), lerp(-2, 1, dn)];
  pose.nearHand = hand;
  pose.farHand = [hand[0] - 4.5, hand[1] - 1];
  pose.lean = k < 0 ? -up * 0.12 : dn * 0.22;
  pose.squash = k < 0 ? -up * 0.06 : dn * 0.07;
  pose.bob = k < 0 ? -up * 1.5 : dn * 1;
  pose.nearFoot = [3.5 + dn * 3, 0];
  pose.farFoot = [-3 - dn * 1.5, 0];
  pose.brow = 1;
  pose.mouth = k > 0.45 ? 'open' : k < -0.4 ? 'grit' : 'flat';
  return pose;
}

// Chips of rock flying off whatever just got hit.
function chips(ctx, x, y, u) {
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i - 1) * 0.7;
    const d = 4 + u * 10;
    ellipse(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.9 + u * u * 6, 1.8, 1.5, E.stoneLight, { lw: 1.4, light: false, sd: 0.6 });
  }
  line(ctx, [[x - 8, y + 1], [x - 12, y + 1]], OUTLINE, 1.2);
  line(ctx, [[x + 8, y + 1], [x + 12, y + 1]], OUTLINE, 1.2);
}

const pebble = {
  w: 86, h: 80,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, flap = 0;
    if (p.anim === 'attack') {
      pose = slamPose(t);
      flap = strike(t);
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 4.4, lift: 3, bounce: 1.6, swing: 4.5 });
      pose.nearHand = [8.5 - pose._s * 4.5, -1.5 - Math.abs(pose._s)];
      pose.farHand = [-5 + pose._s * 4.5, -1.5 - Math.abs(pose._s)];
      flap = Math.sin(t * TAU * 2);
    } else {
      pose = idlePose(t);
      pose.nearHand = [9.5, -1.5 - wave(t) * 0.5];
      pose.farHand = [-6.5, -1 - wave(t) * 0.5];
      flap = wave(t) * 0.4;
    }
    folk(ctx, pebbleLook(p.color, flap), pose);
    if (p.anim === 'attack' && t >= 0.5 && t < 0.75) chips(ctx, 24, -1, (t - 0.5) / 0.25);
  },
};

// ---------------------------------------------------------------------------------------------------
// Ember: a fire sprite on a body of charcoal, in a barbecue apron and an oven mitt. Throws fire.
// ---------------------------------------------------------------------------------------------------

function emberLook(col, s, tall) {
  return {
    headR: 12, bodyW: 15, bodyH: 13, legLen: 7, legW: 4.2, armLen: 12, armW: 3.9,
    skin: HOT.ember.main, sleeve: E.coal, hand: E.coal, trousers: E.coal,
    body: stoneTorso(E.coal, HOT.ember, { coreY: 0.5, coreR: 2.4, seed: 11 }),
    overBody: apron(col),
    back: apronBow(col),
    head: flameHead(s, tall),
    boot: (c, x, y, near) => rpoly(c, [[x - 3, y], [x - 2.6, y - 3.6], [x + 3.6, y - 3.8], [x + 4.4, y]], 1.4, near ? '#5a5457' : '#4a4447', { sd: 1, ld: 0.6 }),
    nearItem: ovenMitt(col), nearOver: true,
  };
}

const ember = {
  w: 84, h: 80,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color;
    let pose, s = t, tall = 1, holding = false;
    if (p.anim === 'attack') {
      pose = throwPose(t);
      const k = pose._k;
      tall = 1 + Math.max(0, -k) * 0.25 + Math.max(0, k) * 0.1;
      holding = pose.holding && t > 0.08;
      s = t * 2;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { swing: 4 });
      pose.nearHand = [5 - pose._s * 4, -3 - Math.abs(pose._s)];
      s = t * 2;
    } else {
      pose = idlePose(t);
      pose.nearHand = [6.5, -4 - wave(t) * 0.6];
      pose.eyes = t > 0.7 && t < 0.8 ? 'happy' : 'open';
    }
    pose.mouth = pose.mouth === 'smile' ? 'grin' : pose.mouth;
    const look = emberLook(col, s, tall);
    if (holding) {
      look.front = (c, J) => {
        const h = J.P.nearHand;
        flame(c, h[0], h[1] - 4, 8, 11, t * 3);
      };
    }
    folk(ctx, look, pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// Frostling: a sprite of ice in a jumper. Throws ice.
// ---------------------------------------------------------------------------------------------------

function frostLook(col) {
  return {
    headR: 11, bodyW: 16, bodyH: 15, legLen: 9, legW: 4.8, armLen: 13, armW: 4.6,
    skin: HOT.ice.light, sleeve: col.main, hand: HOT.ice.light, trousers: HOT.ice.main,
    body: jumper(col),
    head: iceHead,
    hairBack: icicles,
    boot: (c, x, y, near) => rpoly(c, [[x - 3.2, y], [x - 2.2, y - 4.2], [x + 3, y - 4.2], [x + 5, y]], 1.4, near ? HOT.ice.light : HOT.ice.main, { shade: HOT.ice.deep, sd: 1, ld: 0.6 }),
  };
}

// A chunk of ice, held over the hand while it winds up.
function iceChunk(c) {
  rpoly(c, [[0, -10], [4.4, -5], [3, 0], [-2.8, 0.6], [-4.4, -4.6]], 1, HOT.ice.light, { shade: HOT.ice.main, light: '#ffffff', sd: 1.6, lw: 2 });
  line(c, [[0, -10], [0.4, -4], [3, 0]], '#ffffff', 1);
}

const frostling = {
  w: 84, h: 82,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose;
    const look = frostLook(p.color);
    if (p.anim === 'attack') {
      pose = throwPose(t);
      if (pose.holding && t > 0.08) { look.nearItem = iceChunk; look.nearOver = true; }
      // A frosty breath on the throw.
      if (t >= 0.5 && t < 0.75) {
        const u = (t - 0.5) / 0.25;
        look.front = (c, J) => {
          const hx = J.head[0] + 14 + u * 5, hy = J.head[1] + 4;
          for (let i = 0; i < 2; i++) blob(c, hx + i * 4, hy - i * 1.5, 2.4 + i * 0.8 - u * 0.6, 1.8 + i * 0.6, '#f4fbff', { lw: 1.2, light: false, shade: HOT.ice.light, sd: 0.8, seed: i + 2 });
        };
      }
    } else if (p.anim === 'walk') {
      pose = walkPose(t);
    } else {
      pose = idlePose(t);
      pose.look = wave(t) * 0.5;
    }
    folk(ctx, look, pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// Stormcaller: a slate golem with a cloud for a beard, its own rain cloud, and the sense to bring
// an umbrella. Points, and the storm does the rest.
// ---------------------------------------------------------------------------------------------------

const UMBRELLA_LEN = 21;

function stormLook(col, k, t, lag) {
  const charge = Math.max(0, -k);
  return {
    headR: 11, bodyW: 16, bodyH: 17, legLen: 9, legW: 5.2, armLen: 13, armW: 4.8,
    skin: E.slate, sleeve: E.slate, hand: E.slate, trousers: E.slateDark,
    body: stoneTorso(E.slate, HOT.storm, { coreY: 0.45, coreR: 3 + charge * 1.2, seed: 21 }),
    head: rockHead(E.slate, { seed: 9 }),
    beard: cloudBeard,
    farItem: umbrella(col, UMBRELLA_LEN),
    boot: stoneFoot(E.slate),
    front: (c, J) => {
      // The rain cloud follows the umbrella, a little behind.
      const P = J.P;
      const [cx, cy] = [P.farHand[0] - Math.sin(P.farGrip) * (UMBRELLA_LEN + 21) - lag, P.farHand[1] - Math.cos(P.farGrip) * (UMBRELLA_LEN + 21)];
      for (let i = 0; i < 3; i++) {
        const x = cx - 7 + i * 7, y = cy + 6 + ((t * 2 + i * 0.37) % 1) * 4;
        line(c, [[x, y], [x - 1, y + 2.6]], HOT.ice.deep, 1.3);
      }
      if (charge > 0.5) bolt(c, [cx + 2, cy + 3], [cx - 1, cy + 13], 7, { n: 2, jag: 5, w: 1.6 });
      paint(c, (cc) => cloudPath(cc, cx, cy, 30, 10), charge > 0.5 ? E.cloudLight : E.cloud, { shade: shade(E.cloud, -0.25), light: E.cloudLight, sd: 2.2, ld: 1.6 });
      if (charge > 0.2) {
        burst(c, P.nearHand[0], P.nearHand[1], 5 + charge * 4, HOT.storm.light, { rot: t * 4 });
        sparkle(c, P.nearHand[0], P.nearHand[1], 3 + charge * 3, '#ffffff');
      }
      if (k > 0.3) {
        const h = P.nearHand;
        bolt(c, [h[0] + 3, h[1]], [h[0] + 30, h[1] + 3], 3, { n: 5, jag: 8 });
        sparkle(c, h[0] + 3, h[1], 5, HOT.storm.pale);
      }
    },
  };
}

const stormcaller = {
  w: 100, h: 96,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, k = 0, lag = 0;
    if (p.anim === 'attack') {
      k = strike(t);
      const up = Math.max(0, -k), dn = Math.max(0, k);
      pose = idlePose(0);
      pose.nearHand = k < 0 ? [lerp(6, -1, up), lerp(-3, -21, up)] : [lerp(6, 14, dn), lerp(-3, -11, dn)];
      pose.lean = k < 0 ? -up * 0.08 : dn * 0.14;
      pose.nearFoot = [3.5 + dn * 3, 0];
      pose.brow = 1;
      pose.mouth = 'none';
      pose.look = 1;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { swing: 3.5 });
      pose.mouth = 'none';
      lag = 1.5 + Math.sin(t * TAU * 2) * 1;
    } else {
      pose = idlePose(t);
      pose.mouth = 'none';
    }
    pose.farHand = [-1, -17 + (pose.bob || 0) * 0.3];
    pose.farGrip = p.anim === 'walk' ? -0.1 + (pose._s || 0) * 0.05 : -0.08;
    pose.farBend = -1;
    folk(ctx, stormLook(p.color, k, t, lag), pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// Wisp: a ball of pale light in a wizard's hat much too small for it. It floats, it trails
// sparkles, and when it casts it goes off like a lamp somebody sat on. The hat goes with it.
// ---------------------------------------------------------------------------------------------------

// The ball's radius, and the hat's, which is not as big as it ought to be.
const WISP_R = 14, WISP_HAT = 11;

// The tiny hat, in the owner's color. Origin is the middle of the brim; r is the ball's radius.
function wizardHat(ctx, r, col) {
  // The point is left sharp: arcTo on a corner that narrow flings its line off across the box.
  const cone = (c) => roundPath(c, [
    [-r * 0.5, 0, 1.5], [-r * 0.38, -r * 0.6, 3], [-r * 0.6, -r * 1.36, 0], [r * 0.1, -r * 0.6, 3], [r * 0.48, 0, 1.5],
  ]);
  paint(ctx, cone, col.main, { shade: col.dark, light: col.light, sd: 2.2, ld: 1.2 });
  clipped(ctx, cone, (c) => { c.fillStyle = col.light; c.fillRect(-r, -r * 0.3, r * 2, r * 0.17); });
  paint(ctx, cone, null);
  star(ctx, r * 0.05, -r * 0.6, r * 0.2, '#ffd84a', { lw: 1.3, light: false, sd: 0.6, rot: 0.2 });
  ellipse(ctx, -r * 0.02, 0, r * 0.68, r * 0.19, col.main, { shade: col.dark, light: col.light, sd: 1.2, ld: 0.8 });
}

// Sparkles drifting off the back of the ball and fading. u runs 0..1 along the trail, so a loop of
// the animation hands each sparkle on to the next.
// Big ones get an outline so they show on snow; little ones are plain twinkles, or they read as specks.
function wispTrail(ctx, x, y, r, col, t, o = {}) {
  const n = 4, reach = o.reach ?? 18, drop = o.drop ?? 9;
  for (let i = 0; i < n; i++) {
    const u = (((t + i / n) % 1) + 1) % 1;
    const sx = x - r * 1.25 - u * reach, sy = y + r * 0.42 + u * drop + Math.sin(TAU * (u + i * 0.3)) * 1.6;
    const s = (1 - u) * 3.6 + 1.6;
    if (s > 4.2) star(ctx, sx, sy, s, HOT.wisp.light, { points: 4, inner: 0.52, lw: 1.2, shade: false, light: false, rot: u * 0.5 });
    else sparkle(ctx, sx, sy, s + 0.8, i % 2 ? col.light : HOT.wisp.light);
  }
}

const wisp = {
  w: 92, h: 86,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const walk = p.anim === 'walk', atk = p.anim === 'attack';
    const k = atk ? strike(t) : 0, up = Math.max(0, -k), dn = Math.max(0, k);
    let x = 0, y = -29, sq = 0, lean = 0, size = 1, hatUp = 0, hatTilt = -0.18;
    if (walk) {
      // Two little hops a loop, the way it walks: squashed at the bottom, stretched on the way up.
      const a = t * TAU * 2;
      y -= 3 * (0.5 - 0.5 * Math.cos(a));
      sq = 0.08 * Math.cos(a);
      lean = 0.14;
      hatTilt = -0.28 - Math.sin(a) * 0.08;
      hatUp = Math.max(0, -Math.sin(a)) * 1.4;
    } else if (atk) {
      // It draws itself in, dims, and screws up its eyes. Then it goes off.
      x = -4 * up + 6 * dn;
      y += up * 2 - dn * 1.5;
      size = 1 - 0.14 * up + 0.14 * dn;
      sq = up * 0.08 - dn * 0.07;
      lean = -0.16 * up + 0.18 * dn;
      hatUp = dn * 9;
      hatTilt = -0.18 - dn * 0.5 + up * 0.1;
    } else {
      y -= wave(t) * 1.6;
      sq = wave(t) * 0.035;
    }
    const r = WISP_R * size;

    // Its light, in the owner's color: a ring round the ball, and a great flare when it casts. The
    // outer spikes are the full color, so two players' Wisps are told apart even on snow.
    if (dn > 0.3) {
      burst(ctx, x, y, r * (1.75 + dn * 0.45), col.main, { points: 12, inner: 0.62, rot: t * 2 });
      burst(ctx, x, y, r * (1.55 + dn * 0.38), col.light, { points: 12, inner: 0.66, rot: t * 2 + 0.26 });
      burst(ctx, x, y, r * (1.3 + dn * 0.3), HOT.wisp.light, { points: 12, inner: 0.7, rot: t * 2 });
    } else {
      const spin = walk ? t : 0.1;
      burst(ctx, x, y, r * (1.6 - up * 0.2), col.main, { points: 12, inner: 0.74, rot: spin });
      burst(ctx, x, y, r * (1.32 - up * 0.16), col.light, { points: 12, inner: 0.84, rot: spin + 0.26 });
    }

    // The trail, over the light and under the ball. It streams out on the move and gets sucked in
    // on the wind-up.
    if (!atk || t >= 0.62) wispTrail(ctx, x, y, r, col, walk ? t * 2 : t, walk ? { reach: 24, drop: 7 } : {});
    else wispTrail(ctx, x, y, r, col, 1 - t * 2, { reach: 16 * (1 - up * 0.7), drop: 9 * (1 - up * 0.7) });

    at(ctx, x, y, lean, (c) => {
      // The ball, with a brighter middle.
      circle(c, 0, 0, r, HOT.wisp.main, { shade: HOT.wisp.deep, light: HOT.wisp.pale, sd: r * 0.3, ld: r * 0.2 });
      circle(c, -r * 0.24, -r * 0.24, r * 0.4, HOT.wisp.light, { outline: false, shade: false, light: false });
      // A face.
      ellipse(c, r * 0.16, r * 0.38, r * 0.2, r * 0.12, alpha('#ff6f6f', 0.4), { outline: false, shade: false, light: false });
      eyes(c, r * 0.4, -r * 0.02, { gap: r * 0.52, r: Math.max(1.4, r * 0.17), shut: up > 0.4, brow: up > 0.4 ? 1 : 0, look: atk ? 0.8 : 0.4 });
      mouth(c, r * 0.5, r * 0.5, dn > 0.3 ? 'o' : up > 0.4 ? 'flat' : 'smile', r * 0.2);
      // The hat, which is not big enough and knows it.
      at(c, -r * 0.1, -r * 0.92 - hatUp, hatTilt, (h) => wizardHat(h, WISP_HAT, col));
    }, [1 + sq, 1 - sq]);

    // The flare throws sparkles forward.
    if (atk && t >= 0.5 && t < 0.75) {
      const u = (t - 0.5) / 0.25;
      for (let i = 0; i < 3; i++) {
        const a = -0.5 + i * 0.5;
        const d = r * 1.6 + u * 12;
        star(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, 5.6 - u * 1.8, i === 1 ? HOT.wisp.light : col.light, { points: 4, inner: 0.5, lw: 1.3, shade: false, light: false });
      }
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Magma Brute: a hill of hot rock in boxing gloves and shorts. Gives warm hugs. Please do not.
// ---------------------------------------------------------------------------------------------------

const BRUTE = 1.6;

function bruteLook(col, t) {
  return {
    headR: 9.5, bodyW: 25, bodyH: 26, legLen: 10, legW: 7.6, armLen: 16, armW: 8,
    skin: E.basalt, sleeve: E.basaltArm, hand: E.basaltArm, trousers: E.basalt,
    body: (c, J) => {
      const w = J.L.bodyW, h = J.L.bodyH;
      const build = (cc) => roundPath(cc, [[-w * 0.6, -h + 2, 8], [-w * 0.2, -h - 2, 6], [w * 0.5, -h - 1, 8], [w * 0.44, 2, 4], [-w * 0.44, 2, 4]]);
      paint(c, build, E.basalt, { sd: 3.4, light: shade(E.basalt, 0.28) });
      speckle(c, build, -w * 0.5, -h, w, h, 31, shade(E.basalt, -0.3), 6);
      // Lava in the cracks, and a core like a furnace door.
      vein(c, [[-w * 0.38, -h * 0.82], [-w * 0.2, -h * 0.62], [-w * 0.26, -h * 0.4], [-w * 0.1, -h * 0.22]], HOT.ember, 1.6);
      vein(c, [[w * 0.36, -h * 0.85], [w * 0.22, -h * 0.66], [w * 0.3, -h * 0.5]], HOT.ember, 1.6);
      core(c, w * 0.08, -h * 0.58, 4.2, HOT.ember, { lw: 2, bg: HOT.ember.deep, k: 0.25, spread: 1.55 });
      // A boulder of a shoulder, round the back.
      blob(c, -w * 0.42, -h + 1, 7, 6, shade(E.basalt, 0.06), { seed: 7, sd: 2, light: shade(E.basalt, 0.3) });
      vein(c, [[-w * 0.5, -h + 3], [-w * 0.4, -h + 1]], HOT.ember, 1.2);
      // Boxing shorts, with a waistband.
      const shorts = (cc) => roundPath(cc, [[-w * 0.47, -6, 2], [w * 0.46, -6, 2], [w * 0.52, 6, 2], [w * 0.06, 6, 1.5], [0, 2.5, 1], [-w * 0.08, 6, 1.5], [-w * 0.52, 6, 2]]);
      paint(c, shorts, col.main, { shade: col.dark, light: col.light, sd: 2.2 });
      clipped(c, shorts, (cc) => { cc.fillStyle = col.light; cc.fillRect(-w, -6, w * 2, 2.8); cc.fillStyle = col.dark; cc.fillRect(w * 0.3, -3, 2, 10); });
      paint(c, shorts, null);
    },
    head: rockHead(E.basalt, { seed: 13, eyeColor: HOT.ember.light, glowMouth: true, veins: HOT.ember }),
    nearItem: glove(col), nearOver: true,
    farItem: glove(col, true), farOver: true,
    boot: stoneFoot(E.basalt),
  };
}

function brutePose(p) {
  const t = p.t || 0;
  let pose;
  if (p.anim === 'attack') {
    // A haymaker: the near glove goes way back, then all the way through.
    const k = strike(t), up = Math.max(0, -k), dn = Math.max(0, k);
    pose = idlePose(0);
    pose.nearHand = k < 0 ? [lerp(9, -7, up), lerp(-9, -16, up)] : [lerp(9, 21, dn), lerp(-9, -12, dn)];
    pose.farHand = [lerp(6, 4, up), lerp(-12, -18, Math.max(up, dn))];
    pose.lean = k < 0 ? -up * 0.14 : dn * 0.2;
    pose.squash = k < 0 ? up * 0.04 : -dn * 0.03;
    pose.nearFoot = [3.5 + dn * 4, 0];
    pose.farFoot = [-3 - dn * 2, 0];
    pose.brow = 1;
    pose.mouth = k > 0.45 ? 'open' : 'grit';
  } else if (p.anim === 'walk') {
    pose = walkPose(t, { stride: 5, lift: 3.6, bounce: 2.4, swing: 5, lean: 0.1 });
    pose.nearHand = [8 - pose._s * 5, -6 - Math.abs(pose._s)];
    pose.farHand = [-4 + pose._s * 5, -7 - Math.abs(pose._s)];
    pose.brow = 0.6;
  } else {
    pose = idlePose(t, { breath: 1 });
    pose.nearHand = [9, -8 - wave(t) * 0.8];
    pose.farHand = [5, -11 - wave(t) * 0.8];
    pose.brow = 0.5;
  }
  pose.headY = -3;
  const shY = -26 + 4.5;
  pose.nearGrip = gripOf([2.4, shY], pose.nearHand);
  pose.farGrip = gripOf([-2.6, shY], pose.farHand);
  return pose;
}

const magmabrute = {
  w: 128, h: 108,
  draw(ctx, p) {
    const t = p.t || 0;
    at(ctx, 0, 0, 0, (c) => folk(c, bruteLook(p.color, t), brutePose(p)), BRUTE);
    // Pow.
    if (p.anim === 'attack' && t >= 0.5 && t < 0.72) {
      const u = (t - 0.5) / 0.22;
      at(ctx, 50, -50, 0, (c) => {
        star(c, 0, 0, 6 + u * 3, HOT.ember.light, { points: 8, inner: 0.5, lw: 2, rot: u * 0.3 });
        for (let i = 0; i < 3; i++) {
          const a = -0.8 + i * 0.8;
          line(c, [[Math.cos(a) * (9 + u * 2), Math.sin(a) * (9 + u * 2)], [Math.cos(a) * (12 + u * 2), Math.sin(a) * (12 + u * 2)]], OUTLINE, 1.6);
        }
      });
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Crag: a big old rock golem in a knitted tank top, moss on its shoulders and a robin nesting on its
// head. It has stood on the same hill for a hundred years, and it tries very hard not to wake the bird.
// ---------------------------------------------------------------------------------------------------

const CRAG = 1.18;
// A craggier head than a Pebble's: a cliff for a brow and a jut of a jaw.
const CRAG_HEAD = [[-1.0, -0.22], [-0.84, -0.8], [-0.36, -0.94], [-0.06, -1.14], [0.36, -0.92], [0.84, -0.98], [1.1, -0.42], [1.14, 0.28], [1.04, 0.84], [0.42, 1.06], [-0.32, 0.98], [-0.9, 0.68]];

// A boulder of a shoulder with a cap of moss on it.
function mossyShoulder(ctx, x, y, r, fill, seed) {
  const build = (c) => blobPath(c, x, y, r, r * 0.86, 7, 0.14, seed);
  paint(ctx, build, fill, { sd: r * 0.32, ld: 1.4 });
  clipped(ctx, build, (c) => {
    soft(c, [[x - r * 1.3, y], [x - r * 0.7, y - r * 1.2], [x + r * 0.5, y - r * 1.3], [x + r * 1.3, y - r * 0.2], [x + r * 0.7, y + r * 0.1], [x + r * 0.2, y - r * 0.15], [x - r * 0.3, y + r * 0.3], [x - r * 0.9, y + r * 0.1]],
      E.moss, { lw: 1.4, sd: 1.2, shade: shade(E.moss, -0.22), light: shade(E.moss, 0.3), ld: 1 });
  });
  paint(ctx, build, null);
}

// A crag for a near shoulder: a jagged rock capping the top of the arm, with moss over its top.
// Long down the arm and pointed on top, so it reads as part of the arm and not as a ball held up.
// x, y is the shoulder; d is the way the arm runs, as a unit vector.
function cragShoulder(ctx, x, y, d, fill, seed) {
  at(ctx, x, y, Math.atan2(-d[0], d[1]), (c) => {
    // In here +y runs down the arm, and +x is its top side.
    const pts = [[-4.6, 8, 2], [-5.4, 1, 2.4], [-3.4, -3.6, 1.6], [0.4, -6.2, 0.6], [3.2, -3.2, 1.4], [6, -1.6, 0.6], [5.6, 4.6, 2], [3.2, 10, 2], [-1.2, 10.4, 2]];
    const build = (cc) => roundPath(cc, pts);
    paint(c, build, fill, { sd: 2.4, ld: 1.2 });
    clipped(c, build, (cc) => {
      soft(cc, [[-7, -2], [-4, -7.4], [1, -8.6], [6.4, -4.6], [4.4, -1.4], [2.6, -2.6], [0.6, -0.4], [-1.6, -2], [-4, 0]],
        E.moss, { lw: 1.4, sd: 1.2, shade: shade(E.moss, -0.22), light: shade(E.moss, 0.3), ld: 1 });
      line(cc, [[-2.6, 4.6], [0.2, 6.4], [-0.4, 9]], shade(fill, -0.32), 1);
    });
    paint(c, build, null);
  });
}

// A ridge of crags up the back and over the far shoulder, so it looks like a bit of a mountain.
function cragShards(c, J) {
  const w = J.L.bodyW, h = J.L.bodyH;
  for (const [x, y, len, ang, bw] of [[-w * 0.62, -h * 0.72, 11, -0.72, 8.5], [-w * 0.5, -h + 1, 15, -0.36, 9.5], [-w * 0.34, -h - 1, 12, -0.1, 8]]) {
    const ca = Math.cos(ang), sa = Math.sin(ang), tip = [x + sa * len, y - ca * len];
    rpoly(c, [[x - ca * bw / 2, y - sa * bw / 2], [tip[0], tip[1], 0.8], [x + ca * bw / 2, y + sa * bw / 2]], 1.6, shade(E.crag, -0.12), { sd: 1.8, ld: 1 });
    line(c, [[x + ca * 0.8, y + sa * 0.8], [lerp(x, tip[0], 0.7) + ca * 0.6, lerp(y, tip[1], 0.7) + sa * 0.6]], shade(E.crag, -0.32), 1);
  }
}

// A torso like a lump of hillside, with the far shoulder round the back.
function cragTorso(c, J) {
  const w = J.L.bodyW, h = J.L.bodyH;
  mossyShoulder(c, -w * 0.52, -h + 2, 8, shade(E.crag, -0.12), 51);
  const build = (cc) => roundPath(cc, [[-w * 0.62, -h + 1, 3], [-w * 0.3, -h - 2.5, 2], [w * 0.1, -h - 1, 2], [w * 0.5, -h + 0.5, 3], [w * 0.64, -h * 0.46, 3], [w * 0.5, 2.5, 2], [-w * 0.52, 2.5, 2], [-w * 0.68, -h * 0.5, 3]]);
  paint(c, build, E.crag, { sd: 3.2 });
  speckle(c, build, -w * 0.6, -h, w * 1.2, h, 57, shade(E.crag, -0.3), 6);
}

// A knitted tank top in the owner's color: ribbed at the hem and the neck, with cables up the front.
function tankTop(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH, top = -h + 1.5, bot = 3;
    const v = [w * 0.13, -h * 0.5];
    const build = (cc) => roundPath(cc, [[-w * 0.56, top + 2, 3], [-w * 0.14, top, 1.2], [v[0], v[1], 1.2], [w * 0.4, top, 1.2], [w * 0.6, top + 2.5, 3], [w * 0.55, bot, 2], [-w * 0.57, bot, 2]]);
    paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 2.8, ld: 1.4 });
    clipped(c, build, (cc) => {
      cc.fillStyle = col.dark;
      cc.fillRect(-w, bot - 4, w * 2, 4);
      cc.fillStyle = col.light;
      for (let x = -w; x < w; x += 2.4) cc.fillRect(x, bot - 4, 0.8, 4);
      for (const cx of [-w * 0.32, w * 0.34]) {
        const pts = [];
        for (let y = bot - 4; y > top - 3; y -= 2.6) pts.push([cx + (pts.length % 2 ? 1.3 : -1.3), y]);
        line(cc, pts, col.dark, 1.1);
      }
      line(cc, [[-w * 0.14, top], v, [w * 0.4, top]], col.light, 2.8);
    });
    paint(c, build, null);
  };
}

// A fist like a boulder, with knuckles.
function boulderFist(fill) {
  return (c) => {
    stoneFist(fill, 1.55)(c);
    line(c, [[-1.4, -3.4], [-1.2, 2.6]], shade(fill, -0.32), 1);
  };
}

// A robin, the size of a fist. o.flap lifts its wings, o.alarm opens its eyes wide.
function robin(ctx, x, y, s, o = {}) {
  at(ctx, x, y, o.tilt || 0, (c) => {
    poly(c, [[-2.8, -0.6], [-7.6, -3.8], [-6.8, 0.8]], shade(E.robin, -0.1), { lw: 1.3, light: false, sd: 0.8 });
    if (o.flap) ellipse(c, -1.4, -3.6, 3.4, 1.8, shade(E.robin, -0.16), { rot: -0.9 - o.flap * 0.3, lw: 1.2, light: false, sd: 0.6 });
    const body = (cc) => ellipsePath(cc, 0, 0, 4.4, 3.5);
    paint(c, body, E.robin, { sd: 1, ld: 0.8, lw: 1.5 });
    clipped(c, body, (cc) => { cc.beginPath(); ellipsePath(cc, 2.6, 1, 2.8, 2.8); cc.fillStyle = E.robinBreast; cc.fill(); });
    paint(c, body, null, { lw: 1.5 });
    circle(c, 3.2, -3.4, 2.6, E.robin, { lw: 1.5, sd: 0.8, light: false });
    ellipse(c, 4.4, -2.6, 1.2, 1.1, E.robinBreast, { outline: false, shade: false, light: false });
    poly(c, [[5.4, -4.1], [7.8, -3.5], [5.4, -2.8]], '#ffcf4a', { lw: 1.1, light: false, shade: false });
    dot(c, 3.9, -4, o.alarm ? 0.95 : 0.7, OUTLINE);
    ellipse(c, -0.8, -0.4, 2.8, 1.7, shade(E.robin, -0.12), { rot: o.flap ? -1.3 - o.flap * 0.4 : 0.2, lw: 1.2, light: false, sd: 0.6 });
  }, s);
}

// The nest, in head space, with the robin in it. bird: { hop 0..1, flap, alarm, bob }.
function birdNest(bird) {
  return (c, H) => {
    const r = H.r, y = -r * 0.9;
    ellipse(c, -r * 0.05, y - r * 0.32, r * 0.8, r * 0.24, shade(E.twig, -0.3), { light: false, shade: false, lw: 2 });
    robin(c, r * 0.02, y - r * 0.52 - (bird.hop || 0) * r * 0.7 + (bird.bob || 0), r / 10, { flap: bird.flap || 0, alarm: bird.alarm, tilt: bird.hop ? -0.15 : 0 });
    const bowl = (cc) => {
      cc.moveTo(-r * 0.94, y - r * 0.36);
      cc.quadraticCurveTo(-r * 0.92, y + r * 0.16, -r * 0.05, y + r * 0.16);
      cc.quadraticCurveTo(r * 0.86, y + r * 0.16, r * 0.84, y - r * 0.36);
      cc.quadraticCurveTo(-r * 0.05, y - r * 0.14, -r * 0.94, y - r * 0.36);
      cc.closePath();
    };
    paint(c, bowl, E.twig, { sd: 1.6, ld: 1 });
    clipped(c, bowl, (cc) => {
      for (let i = 0; i < 7; i++) {
        const x0 = -r * 0.95 + i * r * 0.3;
        line(cc, [[x0, y - r * 0.32], [x0 + r * 0.34, y + r * 0.14]], shade(E.twig, -0.32), 1);
        line(cc, [[x0 + r * 0.3, y - r * 0.3], [x0 - r * 0.02, y + r * 0.1]], shade(E.twig, 0.25), 0.9);
      }
    });
    paint(c, bowl, null);
    // Twigs that would not go in.
    limb(c, [[-r * 0.8, y - r * 0.28], [-r * 1.24, y - r * 0.56]], 1.4, E.twig, { lw: 1.3 });
    limb(c, [[r * 0.7, y - r * 0.22], [r * 1.08, y - r * 0.44]], 1.4, E.twig, { lw: 1.3 });
  };
}

function cragLook(col, bird) {
  return {
    headR: 10, bodyW: 24, bodyH: 21, legLen: 8.5, legW: 7.6, armLen: 15, armW: 7.2,
    skin: E.crag, sleeve: E.crag, hand: E.crag, trousers: E.cragDark,
    back: cragShards,
    body: cragTorso,
    overBody: tankTop(col),
    head: rockHead(E.crag, { seed: 19, outline: CRAG_HEAD, round: 0.16 }),
    hat: birdNest(bird),
    // The near shoulder sits a little way down the arm, so it reads as the top of the arm and never
    // covers the mouth.
    front: (c, J) => {
      const [sx, sy] = J.nearShoulder, [hx, hy] = J.P.nearHand, l = Math.hypot(hx - sx, hy - sy) || 1;
      const d = [(hx - sx) / l, (hy - sy) / l];
      cragShoulder(c, sx + d[0] * 2.5, sy + d[1] * 2.5 + 0.5, d, E.crag, 53);
    },
    boot: stoneFoot(E.cragDark),
    nearItem: boulderFist(E.crag), nearOver: true,
    farItem: boulderFist(shade(E.crag, -0.14)), farOver: true,
  };
}

function cragPose(p) {
  const t = p.t || 0, sh = [2.4, -21 + 4.5];
  let pose;
  if (p.anim === 'attack') {
    // A hammer of a fist: swung back past the hip and up behind the head, then over and down.
    const k = strike(t), up = Math.max(0, -k), dn = Math.max(0, k);
    pose = idlePose(0, { breath: 1 });
    if (k < 0) {
      const a = lerp(1.1, 3.8, up), rr = lerp(16.8, 18, up);
      pose.nearHand = [sh[0] + Math.cos(a) * rr, sh[1] + Math.sin(a) * rr];
    } else pose.nearHand = [lerp(10, 18, dn), lerp(-1.5, -5, dn)];
    pose.farHand = k < 0 ? [lerp(-7, 6, up), lerp(-1, -9, up)] : [lerp(-7, -9, dn), lerp(-1, -5, dn)];
    pose.lean = k < 0 ? -up * 0.14 : dn * 0.24;
    pose.squash = k < 0 ? -up * 0.05 : dn * 0.06;
    pose.bob = k < 0 ? -up * 1.5 : dn * 1.2;
    pose.nearFoot = [3.5 + dn * 3.5, 0];
    pose.farFoot = [-3 - dn * 1.5, 0];
    pose.headTilt = -up * 0.1 + dn * 0.08;
    pose.brow = 1;
    pose.mouth = k > 0.45 ? 'open' : k < -0.4 ? 'grit' : 'flat';
  } else if (p.anim === 'walk') {
    pose = walkPose(t, { stride: 5, lift: 3.4, bounce: 2.2, swing: 4.5, lean: 0.08 });
    pose.nearHand = [9.5 - pose._s * 4.5, -1.5 - Math.abs(pose._s)];
    pose.farHand = [-6 + pose._s * 4.5, -1.5 - Math.abs(pose._s)];
    pose.brow = 0.4;
  } else {
    pose = idlePose(t, { breath: 1 });
    pose.nearHand = [10, -1.5 - wave(t) * 0.6];
    pose.farHand = [-7, -1 - wave(t) * 0.6];
  }
  pose.headY = -2;
  pose.nearGrip = gripOf(sh, pose.nearHand);
  pose.farGrip = gripOf([-2.6, sh[1]], pose.farHand);
  return pose;
}

// What the robin is up to.
function cragBird(p) {
  const t = p.t || 0;
  if (p.anim === 'attack') {
    // It holds on through the wind-up, and goes up like a cork when the fist lands.
    const hop = t >= 0.45 && t < 0.95 ? Math.sin(((t - 0.45) / 0.5) * Math.PI) : 0;
    return { hop, flap: hop > 0.2 ? (Math.floor(t * 8) % 2 ? 1 : -1) : 0, alarm: t > 0.2 && t < 0.95 };
  }
  if (p.anim === 'walk') return { bob: Math.abs(Math.sin(t * TAU * 2)) * 0.8 };
  return { bob: Math.max(0, wave(t)) * 0.6 };
}

const crag = {
  w: 104, h: 94,
  draw(ctx, p) {
    const t = p.t || 0;
    at(ctx, 0, 0, 0, (c) => folk(c, cragLook(p.color, cragBird(p)), cragPose(p)), CRAG);
    if (p.anim === 'attack' && t >= 0.5 && t < 0.75) chips(ctx, 26, -1, (t - 0.5) / 0.25);
  },
};

// ---------------------------------------------------------------------------------------------------
// Boulder: a round golem in a crash helmet. It rolls up, then it head-butts the door.
// ---------------------------------------------------------------------------------------------------

function boulderBody(ctx, R, roll, col) {
  // The rock itself turns as it rolls. Its face and its helmet very much do not.
  at(ctx, 0, 0, roll, (c) => {
    const build = (cc) => blobPath(cc, 0, 0, R, R * 0.97, 9, 0.05, 5);
    paint(c, build, E.stone, { sd: 4.5, ld: 2 });
    clipped(c, build, (cc) => {
      for (const [x, y, r] of [[-12, 10, 6], [8, 14, 4.5], [-16, -6, 4], [14, -2, 3.5]]) {
        ellipse(cc, x, y, r, r * 0.8, shade(E.stone, 0.1), { lw: 1.4, light: false, sd: 1.2, line: shade(E.stone, -0.45) });
      }
      soft(cc, [[-R, 4], [-R * 0.7, -2], [-R * 0.45, 6], [-R * 0.6, 16], [-R, 18]], E.moss, { lw: 1.6, sd: 1.4, light: shade(E.moss, 0.3) });
    });
    speckle(c, build, -R, -R, 2 * R, 2 * R, 17, shade(E.stone, -0.3), 8);
    vein(c, [[-4, R * 0.9], [-1, R * 0.55], [-6, R * 0.3], [-3, R * 0.05]], HOT.ember, 1.6);
    vein(c, [[R * 0.88, R * 0.3], [R * 0.6, R * 0.38], [R * 0.48, R * 0.6]], HOT.ember, 1.4);
    paint(c, build, null, { lw: 2.6 });
  });
}

function crashHelmet(ctx, R, col) {
  const HR = R + 2.6, a0 = Math.PI + 0.3, a1 = TAU - 0.52;
  const p0 = [Math.cos(a0) * HR, Math.sin(a0) * HR], p1 = [Math.cos(a1) * HR, Math.sin(a1) * HR];
  const helm = (c) => { c.moveTo(p0[0], p0[1]); c.arc(0, 0, HR, a0, a1); c.quadraticCurveTo(0, -R * 0.12, p0[0], p0[1]); c.closePath(); };
  paint(ctx, helm, col.main, { shade: col.dark, light: col.light, sd: 3.4, ld: 2 });
  // A racing stripe, front to back.
  clipped(ctx, helm, (c) => {
    c.beginPath();
    c.arc(0, 0, HR - 3.4, a0 - 0.2, a1 + 0.2);
    c.lineWidth = 4.2;
    c.strokeStyle = col.light;
    c.stroke();
  });
  paint(ctx, helm, null);
  // The peak, and a gold star for effort.
  rpoly(ctx, [[p1[0] - 5, p1[1] - 1.5], [p1[0] + 9, p1[1] + 1.5], [p1[0] + 8, p1[1] + 4.2], [p1[0] - 4, p1[1] + 3]], 1.6, col.dark, { light: false, sd: 1.2 });
  star(ctx, -R * 0.42, -R * 0.62, 3.6, '#ffd84a', { lw: 1.5, rot: -0.2 });
  // A chin strap down the cheek.
  line(ctx, [[p1[0] - 3, p1[1] + 2], [R * 0.78, R * 0.4], [R * 0.45, R * 0.85]], OUTLINE, 1.4, { smooth: true });
}

const boulder = {
  w: 120, h: 90,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const walk = p.anim === 'walk', atk = p.anim === 'attack';
    const k = atk ? strike(t) : 0, up = Math.max(0, -k), dn = Math.max(0, k);
    const R = 26;
    const x = k < 0 ? -8 * up : 13 * dn;
    const tilt = k < 0 ? -0.2 * up : 0.26 * dn;
    const roll = walk ? t * TAU : atk ? (k < 0 ? -up * 0.7 : dn * 0.9) : 0;
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 2 : p.anim === 'idle' ? -wave(t) * 0.7 : 0;
    const sq = atk ? (k < 0 ? 0.06 * up : t >= 0.5 && t < 0.64 ? -0.07 : 0) : walk ? 0.025 * Math.cos(t * TAU * 4) : wave(t) * 0.015;
    const cy = -R - 5 + bob;

    // Little feet under it, running in walk, braced in a butt.
    const feet = [[-9, 0.5, false], [8, 0, true]];
    const footAt = ([fx, ph, near]) => {
      const a = (t + ph) * TAU;
      const sx = walk ? Math.sin(a) * 6 : atk ? (near ? dn * 5 - up * 3 : -dn * 2 - up * 4) : 0;
      const lift = walk ? Math.max(0, Math.cos(a)) * 3 : 0;
      limb(ctx, [[x + fx * 0.6, cy + R * 0.7], [x + fx + sx, -3 - lift]], 5.4, near ? E.stone : shade(E.stone, -0.14));
      rpoly(ctx, [[x + fx + sx - 3.6, -lift], [x + fx + sx - 3, -lift - 4.4], [x + fx + sx + 3.6, -lift - 4.4], [x + fx + sx + 5.8, -lift]], 1.6, near ? E.stone : shade(E.stone, -0.14), { sd: 1.2 });
    };
    footAt(feet[0]);

    // A stubby far arm.
    const armSwing = walk ? Math.sin(t * TAU) * 4 : atk ? -up * 6 + dn * 3 : wave(t) * 0.5;
    limb(ctx, [[x - R * 0.55, cy + 4], [x - R * 0.9 - armSwing, cy + 12]], 5.6, shade(E.stone, -0.14));
    circle(ctx, x - R * 0.9 - armSwing, cy + 12, 4, shade(E.stone, -0.14), { sd: 1.2, light: false });

    at(ctx, x, cy, tilt, (c) => {
      boulderBody(c, R, roll, col);
      // The face stays at the front, whatever the rock is doing.
      const brow = atk ? 1.2 : walk ? 0.6 : 0;
      eyes(c, R * 0.48, -R * 0.12, { gap: 7, r: 2.2, brow, look: 0.4, shut: atk && t >= 0.5 && t < 0.64 });
      ellipse(c, R * 0.42, R * 0.18, 3, 1.8, alpha('#ff6f6f', 0.4), { outline: false, shade: false, light: false });
      mouth(c, R * 0.6, R * 0.28, atk ? (k > 0.3 ? 'open' : 'grit') : 'grin', 3.6);
      crashHelmet(c, R, col);
    }, [1 + sq, 1 - sq]);

    // A stubby near arm, and the near foot.
    footAt(feet[1]);
    // In a butt the arms fly back, the way you would if you were a rock running at a door.
    const hand = atk ? [x + R * 0.62 - up * 4 - dn * 14, cy + 19 - dn * 3] : [x + R * 0.72 + armSwing, cy + 18];
    limb(ctx, [[x + R * 0.35, cy + 12], hand], 5.6, E.stone);
    circle(ctx, hand[0], hand[1], 4.2, E.stone, { sd: 1.2, light: false });

    // Bonk.
    if (atk && t >= 0.5 && t < 0.66) {
      const u = (t - 0.5) / 0.16, bx = x + R + 6, by = cy - 6;
      for (let i = 0; i < 3; i++) {
        const a = -1.2 + i * 1.1 + u * 0.5;
        star(ctx, bx + Math.cos(a) * (6 + u * 4), by + Math.sin(a) * (7 + u * 3), 3.2, '#ffd84a', { lw: 1.5, rot: u + i });
      }
      line(ctx, [[bx - 2, by - 12], [bx + 2, by - 17]], OUTLINE, 1.6);
      line(ctx, [[bx + 3, by + 9], [bx + 7, by + 13]], OUTLINE, 1.6);
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Lava Lobber: a small volcano on legs, with a scarf and a soup ladle. It ladles out fire.
// ---------------------------------------------------------------------------------------------------

function ladle(ctx, px, py, ang, len, loaded, s) {
  const tip = [px + Math.sin(ang) * len, py - Math.cos(ang) * len];
  limb(ctx, [[px, py], tip], 3.2, E.iron, { light: true });
  at(ctx, tip[0], tip[1], ang, (c) => {
    if (loaded) {
      blob(c, 0, -3.2, 5.6, 4.4, HOT.ember.main, { lumps: 6, wobble: 0.15, seed: 2 + Math.floor(s * 3), shade: HOT.ember.deep, light: HOT.ember.light, lw: 2 });
      ellipse(c, -1.2, -4, 2, 1.4, HOT.ember.pale, { outline: false, shade: false, light: false });
    }
    paint(c, (cc) => { cc.moveTo(-7, -1.5); cc.quadraticCurveTo(-7, 6.5, 0, 6.5); cc.quadraticCurveTo(7, 6.5, 7, -1.5); cc.closePath(); }, E.iron, { sd: 1.8, ld: 1 });
  });
  return tip;
}

const lobber = {
  w: 108, h: 96,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const walk = p.anim === 'walk', atk = p.anim === 'attack';
    const REST = -0.72, BACK = -1.2, HIT = 0.6;
    let ang = REST + (p.anim === 'idle' ? wave(t) * 0.03 : walk ? Math.sin(t * TAU * 2) * 0.05 : 0);
    if (atk) {
      if (t < 0.42) ang = lerp(REST, BACK, ease(t / 0.42));
      else if (t < 0.5) ang = lerp(BACK, HIT, easeIn((t - 0.42) / 0.08));
      else if (t < 0.62) ang = HIT - Math.sin(((t - 0.5) / 0.12) * Math.PI) * 0.12;
      else ang = lerp(HIT, REST, ease((t - 0.62) / 0.38));
    }
    const loaded = !atk || t < 0.5 || t >= 0.875;
    const rumble = atk && t > 0.1 && t < 0.5 ? (Math.floor(t * 8) % 2 ? 0.9 : -0.9) : 0;
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 1.6 : p.anim === 'idle' ? -wave(t) * 0.5 : 0;
    const puff = atk && t >= 0.5 ? (t - 0.5) / 0.5 : 0;
    const sq = atk && t >= 0.5 && t < 0.625 ? 0.06 : atk && t > 0.25 && t < 0.5 ? -0.03 : 0;

    // Four stubby legs, two behind and two in front.
    const legs = [[-15, 0.5, false], [13, 0, false], [-10, 0, true], [18, 0.5, true]];
    const leg = ([lx, ph, near]) => {
      const a = (t + ph) * TAU;
      const sx = walk ? Math.sin(a) * 4 : 0, lift = walk ? Math.max(0, Math.cos(a)) * 3.2 : 0;
      const fill = near ? E.lava : shade(E.lava, -0.16);
      limb(ctx, [[lx + rumble, -12 + bob], [lx + sx, -2.5 - lift]], 6.4, fill);
      rpoly(ctx, [[lx + sx - 3.8, -lift], [lx + sx - 3.2, -lift - 4.2], [lx + sx + 3.6, -lift - 4.2], [lx + sx + 5.6, -lift]], 1.6, fill, { sd: 1.2 });
    };
    leg(legs[0]); leg(legs[1]);

    at(ctx, rumble, bob - 9, 0, (c) => {
      at(c, 0, 0, 0, (v) => {
        // The cone, flared at the foot like a proper volcano.
        const cone = (cc) => roundPath(cc, [[-34, 2, 5], [-23, -11, 12], [-14, -36, 8], [-12, -46, 3], [12, -46, 3], [14, -36, 8], [23, -11, 12], [34, 2, 5]]);
        paint(v, cone, E.lava, { sd: 4.5, ld: 2 });
        clipped(v, cone, (cc) => {
          for (const [x, y, r] of [[-20, -6, 4.2], [18, -3, 3.6], [-9, -20, 3]]) ellipse(cc, x, y, r, r * 0.75, shade(E.lava, 0.12), { lw: 1.3, light: false, sd: 1, line: shade(E.lava, -0.45) });
        });
        speckle(v, cone, -30, -46, 60, 46, 41, shade(E.lava, -0.3), 6);
        paint(v, cone, null);
        // The crater, full and bubbling over.
        ellipse(v, 0, -46, 13, 4.2, shade(E.lava, 0.16), { light: false, sd: 1.4 });
        ellipse(v, 0, -46.4, 10, 2.9, HOT.ember.main, { shade: false, light: HOT.ember.light, ld: 1.2, lw: 1.6 });
        ellipse(v, 1, -46.6, 5, 1.3, HOT.ember.pale, { outline: false, shade: false, light: false });
        limb(v, [[7, -45], [8.6, -41], [8, -37.5]], 3.4, HOT.ember.main, { lw: 1.6 });
        limb(v, [[-6, -45], [-7.6, -41.5]], 3, HOT.ember.main, { lw: 1.6 });
        const bub = (t * (walk ? 2 : 1)) % 1;
        circle(v, -3, -48 - bub * 3, 1.6 + bub, HOT.ember.light, { lw: 1.2, light: false, shade: false });
        // A cheerful face, a little flushed.
        ellipse(v, 8, -14, 3.2, 1.9, alpha('#ff6f6f', 0.45), { outline: false, shade: false, light: false });
        eyes(v, 12, -20, { gap: 6, r: 1.9, brow: atk ? (t < 0.5 ? 1 : -0.5) : 0, shut: atk && t >= 0.5 && t < 0.625, happy: !atk && walk });
        mouth(v, 14, -12.5, atk ? (t >= 0.5 && t < 0.75 ? 'open' : 'grit') : 'smile', 2.8);
        // The scarf, wound round under the rim, and its ends flying out the back.
        const flap = walk ? Math.sin(t * TAU * 2) : atk ? strike(t) : wave(t) * 0.3;
        scarfEnd(v, [[-14, -31], [-20, -27 + flap], [-26, -24 - flap * 1.4], [-30, -18 + flap]], 5.2, 4.2, col);
        const band = (cc) => roundPath(cc, [[-15.2, -35.5], [15.2, -35.5], [17.6, -27.5], [-17.6, -27.5]], 2.6);
        paint(v, band, col.main, { shade: col.dark, light: col.light, sd: 2, ld: 1 });
        clipped(v, band, (cc) => { for (let x = -16; x <= 16; x += 4) line(cc, [[x, -36], [x + 1, -27]], col.dark, 0.8); });
        paint(v, band, null);
      }, [1 + sq, 1 - sq]);

      // A smoke puff after each shot.
      if (puff > 0 && puff < 0.6) {
        const u = puff / 0.6;
        paint(c, (cc) => cloudPath(cc, -3 - u * 6, -54 - u * 9, 12 + u * 6, 6 + u * 3), '#cfc9c4', { shade: '#a9a29c', light: '#ece8e4', sd: 1.6, ld: 1, lw: 2 });
      }

      // The arm that holds the ladle, and the ladle.
      const pv = [-7, -26];
      const tip = ladle(c, pv[0], pv[1], ang, 34, loaded, t);
      const grip = [pv[0] + Math.sin(ang) * 7, pv[1] - Math.cos(ang) * 7];
      limb(c, [[-1, -20], grip], 5.2, E.lava);
      circle(c, grip[0], grip[1], 3.6, E.lava, { sd: 1, light: false });
      // A fling of lava, just let go.
      if (atk && t >= 0.5 && t < 0.625) {
        flame(c, tip[0] + 8, tip[1] - 2, 9, 12, t * 2);
      }
    });

    leg(legs[2]); leg(legs[3]);
  },
};

// ---------------------------------------------------------------------------------------------------
// Gale: a little whirlwind with eyes, a scarf it cannot take off, and a duck it cannot put down.
// ---------------------------------------------------------------------------------------------------

function duck(ctx, x, y, s, flip = 1) {
  at(ctx, x, y, 0, (c) => {
    ellipse(c, 0, 0, 3.8, 2.8, '#fffdf5', { lw: 1.5, sd: 1, light: false });
    poly(c, [[-0.5, -1.5], [-3.5, -5], [1.5, -2.5]], '#fffdf5', { lw: 1.3, light: false, shade: false });
    circle(c, 3.2, -2.6, 2.2, '#fffdf5', { lw: 1.5, light: false, sd: 0.8 });
    poly(c, [[5, -3], [7.6, -2.2], [5, -1.4]], '#ff9f2e', { lw: 1.2, light: false, shade: false });
    dot(c, 3.8, -3.1, 0.6, OUTLINE);
  }, [s * flip, s]);
}

const gale = {
  w: 124, h: 88,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const walk = p.anim === 'walk', atk = p.anim === 'attack';
    const k = atk ? strike(t) : 0, up = Math.max(0, -k), dn = Math.max(0, k);
    const spin = walk ? t * 2 : atk ? t * 3 : t;
    const lean = (walk ? 7 : 1) - up * 8 + dn * 15;
    const shift = atk ? (k < 0 ? -4 * up : 7 * dn) : 0;
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 2 : -wave(t) * 1.2;
    const N = 7, top = -56 + bob, tipY = -3;
    const band = (u) => {
      const sway = walk ? Math.sin(TAU * t * 2 - u * 3) * (0.6 + u * 3.6)
        : atk ? Math.sin(TAU * t * 3 - u * 3) * u * 2.5
          : Math.sin(TAU * t - u * 2.5) * (0.4 + u * 2.4);
      return { x: shift + lean * Math.pow(1 - u, 1.3) + sway, y: lerp(top, tipY, u), hw: lerp(23, 3.4, Math.pow(u, 0.8)) };
    };
    const bands = [];
    for (let i = 0; i <= N; i++) bands.push(band(i / N));
    const T = bands[0];

    // A swirl of dust round the tip (the back half first), and the duck, when it is round the back.
    const tip = bands[N];
    const swirl = (from, to) => {
      ctx.beginPath();
      ctx.ellipse(tip.x, -2.5, 12, 3.2, 0, from, to);
      ctx.lineCap = 'round'; ctx.lineWidth = 3.6; ctx.strokeStyle = OUTLINE; ctx.stroke();
      ctx.lineWidth = 1.8; ctx.strokeStyle = E.dust; ctx.stroke();
    };
    const sa = TAU * spin;
    swirl(Math.PI + 0.3 + (sa % 1) * 0.3, TAU - 0.3);
    const db = band(0.58);
    const da = walk || atk ? TAU * (t + 0.1) : 2.4 + wave(t) * 0.15;
    const duckAt = [db.x + Math.cos(da) * (db.hw + 10), db.y + Math.sin(da) * 4 - 2];
    if (Math.sin(da) < 0) duck(ctx, duckAt[0], duckAt[1], 0.85, Math.cos(da) > 0 ? -1 : 1);

    // The scarf's long end, streaming out behind.
    const sb = band(0.3);
    const fl = (j) => Math.sin(TAU * (spin + j * 0.24)) * (1 + j * 1.1);
    const reach = 5.2 + dn * 2 + (walk ? 1 : 0);
    scarfEnd(ctx, [0, 1, 2, 3, 4].map((j) => [sb.x - sb.hw + 2 - j * reach, sb.y + 1 + j * (atk ? 0.6 : 2) + fl(j)]), 6, 4.4, col);

    // The funnel.
    const build = (c) => {
      const pts = [[T.x - T.hw * 0.5, T.y - 7], [T.x + T.hw * 0.5, T.y - 7]];
      for (const b of bands) pts.push([b.x + b.hw, b.y]);
      for (let i = N; i >= 0; i--) pts.push([bands[i].x - bands[i].hw, bands[i].y]);
      smoothPath(c, pts);
    };
    paint(ctx, build, E.wind, { shade: E.windShade, light: '#ffffff', sd: 3.4, ld: 2 });
    clipped(ctx, build, (c) => {
      const ph = spin % 1;
      for (let i = 0; i < N; i++) {
        const b = band((i + ph) / N);
        line(c, [[b.x - b.hw * 1.1, b.y - 1.5], [b.x, b.y + 2.4], [b.x + b.hw * 1.1, b.y - 1.5]], E.windLine, 1.6, { smooth: true });
      }
      for (let i = 0; i < N; i++) {
        const b = band((i + 0.5) / N), a = TAU * (spin + i * 0.37);
        if (Math.cos(a) > 0) line(c, [[b.x + Math.sin(a) * b.hw * 0.7 - 2, b.y + 0.6], [b.x + Math.sin(a) * b.hw * 0.7 + 3, b.y + 1.2]], '#ffffff', 1.6);
      }
    });
    paint(ctx, build, null);

    // The scarf, wound round its middle.
    const wrap = (c) => roundPath(c, [[sb.x - sb.hw - 1.5, sb.y - 3.4], [sb.x + sb.hw + 1.5, sb.y - 2.6], [sb.x + sb.hw + 1.2, sb.y + 3.6], [sb.x - sb.hw - 1.2, sb.y + 4.2]], 2.6);
    paint(ctx, wrap, col.main, { shade: col.dark, light: col.light, sd: 2, ld: 1 });
    clipped(ctx, wrap, (c) => { for (let x = -24; x <= 24; x += 3) line(c, [[sb.x + x, sb.y - 4], [sb.x + x + 1, sb.y + 5]], col.dark, 0.8); });
    paint(ctx, wrap, null);

    // Big eyes, up top. Nobody knows where it keeps them.
    const ex = T.x + 6, ey = T.y + 5;
    const brow = atk ? 1 : 0;
    ellipse(ctx, ex - 2, ey, 4.4, 5.4, '#ffffff', { lw: 2, shade: '#dde6ee', light: false, sd: 1.2 });
    ellipse(ctx, ex + 7.5, ey, 3.5, 5, '#ffffff', { lw: 2, shade: '#dde6ee', light: false, sd: 1.2 });
    const look = atk ? 1.6 : 1;
    dot(ctx, ex - 1 + look, ey + 0.5, 2.2, OUTLINE);
    dot(ctx, ex + 8.2 + look * 0.8, ey + 0.5, 1.9, OUTLINE);
    dot(ctx, ex - 1.6 + look, ey - 0.6, 0.7, '#ffffff');
    if (brow) {
      line(ctx, [[ex - 6, ey - 8.5], [ex + 1.5, ey - 5.5]], OUTLINE, 1.8);
      line(ctx, [[ex + 5, ey - 5.5], [ex + 11, ey - 8]], OUTLINE, 1.8);
    }
    mouth(ctx, ex + 4.5, ey + 9.5, atk ? (k > 0.3 ? 'open' : 'grit') : 'o', 2.4);

    // Things in front: the duck, dust, and speed lines in a charge.
    if (Math.sin(da) >= 0) duck(ctx, duckAt[0], duckAt[1], 0.85, Math.cos(da) > 0 ? -1 : 1);
    swirl(0.35, Math.PI - 0.5);
    for (let i = 0; i < 2; i++) {
      const a = sa + i * Math.PI;
      if (Math.sin(a) > -0.2) circle(ctx, tip.x + Math.cos(a) * 12, -2.5 + Math.sin(a) * 3.2, 1.7, E.dust, { lw: 1.3, light: false, shade: false });
    }
    if (dn > 0.3) {
      for (let i = 0; i < 3; i++) line(ctx, [[T.x - 30 - i * 3, -46 + i * 12], [T.x - 21 - i * 3, -46 + i * 12]], OUTLINE, 1.4);
    }
    if (atk && t >= 0.5 && t < 0.66) {
      const u = (t - 0.5) / 0.16, gx = T.x + T.hw + 3 + u * 3;
      for (let i = 0; i < 3; i++) line(ctx, [[gx, T.y + 6 + i * 9], [gx + 4 + u * 2, T.y + 4 + i * 9], [gx + 7 + u * 3, T.y + 7 + i * 9]], OUTLINE, 1.6, { smooth: true });
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------------------------------

// A standing stone, in local space: its foot at 0, 0. Lumpy on purpose. Returns its shape.
function slab(ctx, w, h, fill, seed, o = {}) {
  const j = (i, k) => (hash(seed + i * 1.3) - 0.5) * k;
  const build = (c) => roundPath(c, [
    [-w / 2 + j(1, 2), 1, 2],
    [-w / 2 - 1 + j(2, 3), -h * 0.55, w * 0.3],
    [-w / 2 + 2 + j(3, 3), -h + j(4, 4), w * 0.32],
    [w / 2 - 2 + j(5, 3), -h + 2 + j(6, 4), w * 0.32],
    [w / 2 + 1 + j(7, 2), -h * 0.5, w * 0.3],
    [w / 2 + j(8, 2), 1, 2],
  ]);
  paint(ctx, build, fill, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    c.fillStyle = shade(fill, -0.2); c.fillRect(w * 0.18, -h - 10, w, h + 20);
    c.fillStyle = shade(fill, 0.24); c.fillRect(-w / 2 - 2, -h - 10, w * 0.2, h + 20);
    // A patch or two of lichen.
    for (let i = 0; i < 2; i++) {
      c.beginPath();
      ellipsePath(c, -w * 0.3 + hash(seed + i * 7) * w * 0.5, -h * 0.2 - hash(seed + i * 11) * h * 0.6, 2.2 + hash(seed + i) * 1.6, 1.6 + hash(seed + i * 2) * 1.2);
      c.fillStyle = mix(fill, E.lichen, 0.35);
      c.fill();
    }
    if (o.moss) { c.fillStyle = E.moss; c.beginPath(); ellipsePath(c, -w * 0.1, -h - 1, w * 0.55, 5); c.fill(); }
  });
  speckle(ctx, build, -w / 2, -h, w, h, seed, alpha(shade(fill, -0.5), 0.5), Math.round(4 + h / 20));
  paint(ctx, build, null);
  return build;
}

// A rune cut into stone, glowing. s is its size.
function rune(ctx, x, y, s, hot = HOT.ember, kind = 0) {
  const shapes = [
    [[[0, -1], [0, 1]], [[0, -0.3], [0.6, -0.9]], [[0, 0.2], [-0.6, -0.4]]],
    [[[-0.6, -1], [0, 0], [0.6, -1]], [[0, 0], [0, 1]]],
    [[[-0.5, -1], [0.5, 0], [-0.5, 1]], [[0.5, -1], [0.5, 1]]],
  ][kind % 3];
  for (const seg of shapes) vein(ctx, seg.map(([u, v]) => [x + u * s, y + v * s]), hot, 1.3);
}

// A string of bunting, sagging between two points. For the big show.
function bunting(ctx, x1, y1, x2, y2, col, n = 5, sag = 8) {
  const cx = (x1 + x2) / 2, cy = Math.max(y1, y2) + sag;
  const q = (u) => [lerp(lerp(x1, cx, u), lerp(cx, x2, u), u), lerp(lerp(y1, cy, u), lerp(cy, y2, u), u)];
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.lineWidth = 1.2; ctx.strokeStyle = '#f6efe0'; ctx.stroke();
  for (let i = 0; i < n; i++) {
    const [x, y] = q((i + 0.5) / n);
    poly(ctx, [[x - 4.6, y], [x + 4.6, y], [x, y + 10]], i % 2 ? col.light : col.main, { lw: 1.8, light: false, sd: 1.4, shade: col.dark });
  }
}

// ----- The Standing Stones (keep) ------------------------------------------------------------------

function standingStones(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, active = p.active || 0;

  // The dais the whole thing stands on.
  rrect(ctx, -114, -14, 228, 16, 7, shade(E.stone, -0.12), { sd: 3, ld: 1.6 });

  // Stones at the back, smaller and darker, so the ring has depth. You see some through the arch.
  at(ctx, -64, -14, -0.03, (c) => slab(c, 24, 104, shade(E.stone, -0.14), 3));
  at(ctx, 64, -14, 0.04, (c) => slab(c, 24, 96, shade(E.stone, -0.14), 5));
  at(ctx, -12, -16, 0.04, (c) => slab(c, 20, 66, shade(E.stone, -0.22), 13));
  at(ctx, 14, -16, -0.05, (c) => slab(c, 18, 56, shade(E.stone, -0.22), 17));

  // The great arch: two uprights and a lintel.
  at(ctx, -38, -10, 0, (c) => slab(c, 32, 176, E.stone, 7));
  at(ctx, 38, -10, 0, (c) => slab(c, 32, 176, E.stone, 9));
  const lintel = (c) => roundPath(c, [[-64, -186, 4], [-60, -206, 6], [60, -208, 6], [64, -186, 4]]);
  paint(ctx, lintel, E.stone, { sd: 4, ld: 2 });
  speckle(ctx, lintel, -60, -208, 120, 22, 23, alpha(shade(E.stone, -0.5), 0.5), 8);
  clipped(ctx, lintel, (c) => { c.fillStyle = E.moss; c.beginPath(); ellipsePath(c, -20, -208, 30, 4); c.fill(); });
  paint(ctx, lintel, null);
  for (let i = 0; i < 4; i++) rune(ctx, -40 + i * 26, -196, 4.5, HOT.ember, i);

  // The core, floating in the arch. It is the bit that throws fire.
  const cy = -118, cr = 16 + active * 3;
  burst(ctx, 0, cy, cr * 1.85 + active * 8, HOT.ember.pale, { points: 12, inner: 0.8, rot: 0.1 });
  burst(ctx, 0, cy, cr * 1.4 + active * 5, HOT.ember.light, { points: 12, inner: 0.82, rot: 0.36 });
  if (active > 0.25) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      at(ctx, Math.cos(a) * cr * 0.9, cy + Math.sin(a) * cr * 0.9, a + Math.PI / 2, (c) => flame(c, 0, 0, 9, 10 + active * 6, i * 0.2, { halo: false }));
    }
  }
  core(ctx, 0, cy, cr, HOT.ember, { halo: false, lw: 2.6 });
  for (const [x, y, r, s] of [[-14, -150, 4, 1], [15, -88, 3.4, 2], [-17, -96, 2.8, 3]]) blob(ctx, x, y, r, r * 0.85, E.stoneLight, { seed: s, lw: 1.8, sd: 1.2 });

  // Banners down the uprights, in the owner's color.
  const emblem = (c, w) => flame(c, 0, w * 0.4, w * 0.5, w * 0.62, 0, { halo: false, lw: 1.6 });
  for (const x of [-38, 38]) {
    rrect(ctx, x - 14, -178, 28, 4, 1.5, E.wood, { light: false, sd: 1 });
    const bw = 22, top = -175, bh = 70;
    const build = (c) => roundPath(c, [[x - bw / 2, top], [x + bw / 2, top], [x + bw / 2, top + bh * 0.86], [x, top + bh], [x - bw / 2, top + bh * 0.86]], 1.2);
    paint(ctx, build, col.main, { shade: col.dark, light: col.light, sd: 4 });
    clipped(ctx, build, (c) => { c.fillStyle = col.light; c.fillRect(x - bw, top + bh * 0.62, bw * 2, 3); });
    paint(ctx, build, null);
    at(ctx, x, top + bh * 0.26, 0, (c) => emblem(c, bw));
  }
  for (const [x, y, kind] of [[-38, -70, 1], [38, -76, 2], [-38, -40, 0], [38, -44, 1]]) rune(ctx, x, y, 5.5, HOT.ember, kind);

  // A stone on the left that someone knitted a hat for. It is asleep. Stones mostly are.
  at(ctx, -88, -8, -0.06, (c) => {
    slab(c, 32, 122, E.stone, 31);
    const H = { r: 17, P: { eyes: 'shut', mouth: 'smile' } };
    at(c, 0, -106, 0, (h) => bobbleHat(col)(h, H));
    eyes(c, 2, -86, { gap: 9, r: 2, shut: true });
    mouth(c, 3, -78, 'smile', 3);
    ellipse(c, -4, -80, 3, 1.8, alpha('#ff6f6f', 0.4), { outline: false, shade: false, light: false });
    // Z, Z.
    line(c, [[14, -104], [19, -104], [14, -99], [19, -99]], OUTLINE, 1.4);
  });

  // A stone on the right that leans. Somebody propped it up with a stick, and that was that.
  at(ctx, 90, -8, 0.13, (c) => slab(c, 30, 112, E.stone, 37, { moss: true }));
  limb(ctx, [[112, -2], [102, -62]], 3.4, E.wood);

  // Bunting from the side stones to the arch. The band is coming.
  bunting(ctx, -84, -118, -54, -170, col, 4, 10);
  bunting(ctx, 82, -112, 54, -170, col, 4, 10);

  // Little stones at the front corners, and a flat altar.
  at(ctx, -108, 2, 0.05, (c) => slab(c, 18, 44, shade(E.stone, 0.04), 41));
  at(ctx, 108, 2, -0.06, (c) => slab(c, 18, 38, shade(E.stone, 0.04), 43));
  const altar = (c) => roundPath(c, [[-30, 2], [-27, -16], [27, -17], [30, 2]], 4);
  paint(ctx, altar, shade(E.stone, 0.06), { sd: 3, ld: 1.6 });
  rune(ctx, -14, -7, 4, HOT.ember, 2);
  rune(ctx, 0, -7, 4, HOT.ember, 0);
  rune(ctx, 14, -7, 4, HOT.ember, 1);

  cracks(ctx, hurt, [[-52, -170, 26, 120], [26, -170, 26, 120], [-100, -110, 22, 80], [80, -100, 22, 70], [-50, -206, 100, 14]], 61);
}

const keepArt = {
  w: 240, h: 260,
  draw(ctx, p) { rising(ctx, p, 220, 214, (c) => standingStones(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    const ph = (k) => loop(p.time + k, 1.3);
    flagpole(ctx, -56, -206, 26, p.color, ph(0), { w: 20, fh: 12 });
    flagpole(ctx, 56, -208, 26, p.color, ph(0.4), { w: 20, fh: 12 });
    // Sparks drift up off the core.
    for (let i = 0; i < 3; i++) {
      const u = loop(p.time + i * 0.7, 2.1);
      if (u < 0.85) sparkle(ctx, Math.sin(u * 7 + i * 2) * 10, -138 - u * 34, 2.6 * (1 - u) + 1, i % 2 ? HOT.ember.light : HOT.ember.pale);
    }
    if (p.hurt > 0.4) { smoke(ctx, -40, -190, p.time, p.hurt); smoke(ctx, 86, -118, p.time + 0.7, p.hurt); }
  },
};

// ----- The Summoning Ring (barracks) ---------------------------------------------------------------

function ringStones(ctx, front) {
  const n = 7;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const a = front ? u * Math.PI : Math.PI + u * Math.PI;
    const x = Math.cos(a) * 50, y = -7 + Math.sin(a) * 12;
    const s = 0.85 + hash(i * 3 + (front ? 1 : 9)) * 0.35;
    at(ctx, x, y, (hash(i + 5) - 0.5) * 0.3, (c) => slab(c, 9 * s, 12 * s, front ? E.stone : shade(E.stone, -0.12), i * 4 + (front ? 2 : 50)));
  }
}

function summoningRing(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The ground of the ring, with a glow in it.
  ellipse(ctx, 0, -7, 52, 13, shade(E.stone, -0.25), { light: false, sd: 2, lw: 2 });
  ellipse(ctx, 0, -7, 44, 9.5, mix(shade(E.stone, -0.25), HOT.ember.light, 0.4), { outline: false, shade: false, light: false });
  ringStones(ctx, false);

  // The doorway: two stones and a lintel.
  at(ctx, -30, -6, -0.02, (c) => slab(c, 18, 84, E.stone, 71));
  at(ctx, 30, -6, 0.02, (c) => slab(c, 18, 84, E.stone, 73));

  // The portal, swirling in the owner's color.
  const portal = (c) => ellipsePath(c, 0, -46, 20, 36);
  paint(ctx, portal, col.main, { shade: col.dark, light: col.light, sd: 4, ld: 2 });
  clipped(ctx, portal, (c) => {
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.ellipse(0, -46, 16 - i * 5, 30 - i * 9, 0, i * 1.3, i * 1.3 + Math.PI * 1.25);
      c.lineWidth = 2.4;
      c.strokeStyle = col.light;
      c.lineCap = 'round';
      c.stroke();
    }
  });
  paint(ctx, portal, null);
  const lintel = (c) => roundPath(c, [[-42, -84, 3], [-40, -98, 5], [40, -99, 5], [42, -84, 3]]);
  paint(ctx, lintel, E.stone, { sd: 3.4, ld: 1.8 });
  speckle(ctx, lintel, -40, -99, 80, 15, 75, alpha(shade(E.stone, -0.5), 0.5), 6);
  paint(ctx, lintel, null);
  rune(ctx, -20, -91, 3.8, HOT.ember, 0);
  rune(ctx, 0, -91, 3.8, HOT.ember, 1);
  rune(ctx, 20, -91, 3.8, HOT.ember, 2);

  // A Pebble on its way out, waving. It is very pleased to be summoned.
  at(ctx, 1, -26, 0, (c) => {
    ellipse(c, 0, 12, 11, 8, E.stoneDark, { sd: 2 });
    limb(c, [[7, 9], [15, 0], [15, -8]], 5.4, E.stone);
    circle(c, 15, -9, 4.6, E.pebble, { sd: 1.2, light: false });
    const H = { r: 10.5, P: { eyes: 'happy', mouth: 'grin', brow: 0 } };
    rockHead(E.pebble, { seed: 3 })(c, H);
    bobbleHat(col)(c, H);
  });
  ringStones(ctx, true);

  // A ticket machine. Please take a number.
  limb(ctx, [[48, 2], [48, -34]], 2.6, E.iron);
  rrect(ctx, 41, -47, 14, 14, 2.5, '#d8433a', { sd: 2 });
  rrect(ctx, 43.5, -38, 9, 2, 0.8, OUTLINE, { outline: false, shade: false, light: false });
  rpoly(ctx, [[44.5, -37], [51, -37], [52, -30], [48, -27], [45, -30]], 1, E.paper, { lw: 1.5, light: false, sd: 0.8 });
  line(ctx, [[46, -33], [50, -33]], alpha(OUTLINE, 0.6), 0.9);

  cracks(ctx, hurt, [[-38, -80, 14, 60], [24, -80, 14, 60], [-36, -98, 72, 10]], 81);
}

const barracksArt = {
  w: 120, h: 130,
  draw(ctx, p) { rising(ctx, p, 108, 100, (c) => summoningRing(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 0, -99, 12, p.color, loop(p.time, 1.2), { w: 16, fh: 9, shape: 'pennant' });
    // The portal turns.
    const a = loop(p.time, 2.4) * TAU;
    ctx.save();
    ctx.beginPath(); ellipsePath(ctx, 0, -46, 18.5, 34.5); ctx.clip();
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.ellipse(0, -46, 13 - i * 6, 24 - i * 10, 0, a + i * 2, a + i * 2 + 1.6);
      ctx.lineWidth = 2;
      ctx.strokeStyle = alpha('#ffffff', 0.55);
      ctx.stroke();
    }
    ctx.restore();
    if (p.hurt > 0.4) smoke(ctx, -22, -78, p.time, p.hurt);
  },
};

// ----- The Flame Pillar (tower) --------------------------------------------------------------------

function flamePillar(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The plinth.
  rrect(ctx, -26, -16, 52, 18, 3, shade(E.stone, -0.08), { sd: 3, ld: 1.6 });
  // The column, fluted and a little thinner at the top.
  const shaft = (c) => roundPath(c, [[-17, -14, 2], [-14, -100, 2], [14, -100, 2], [17, -14, 2]]);
  paint(ctx, shaft, E.stone, { shade: false, light: false, outline: false });
  clipped(ctx, shaft, (c) => {
    c.fillStyle = shade(E.stone, -0.2); c.fillRect(6, -110, 20, 100);
    c.fillStyle = shade(E.stone, 0.24); c.fillRect(-18, -110, 4, 100);
    for (const x of [-9, -3, 3, 9]) line(c, [[x * 1.1, -16], [x * 0.9, -100]], alpha(shade(E.stone, -0.5), 0.45), 1.1);
  });
  speckle(ctx, shaft, -16, -100, 32, 84, 91, alpha(shade(E.stone, -0.5), 0.5), 6);
  paint(ctx, shaft, null);
  rune(ctx, 0, -30, 5, HOT.ember, 1);

  // A long banner down the front, in the owner's color.
  const top = -98, bh = 52, bw = 20;
  const build = (c) => roundPath(c, [[-bw / 2, top], [bw / 2, top], [bw / 2, top + bh * 0.84], [0, top + bh], [-bw / 2, top + bh * 0.84]], 1.2);
  paint(ctx, build, col.main, { shade: col.dark, light: col.light, sd: 3.4 });
  clipped(ctx, build, (c) => { c.fillStyle = col.light; c.fillRect(-bw, top + 3, bw * 2, 2.6); });
  paint(ctx, build, null);
  flame(ctx, 0, top + 30, 10, 13, 0, { halo: false, lw: 1.6 });

  // The capital and the bowl.
  rrect(ctx, -22, -108, 44, 9, 2.5, E.stone, { sd: 2.4, ld: 1.4 });
  const bowl = (c) => { c.moveTo(-21, -120); c.lineTo(21, -120); c.quadraticCurveTo(20, -108, 0, -107); c.quadraticCurveTo(-20, -108, -21, -120); c.closePath(); };
  paint(ctx, bowl, shade(E.stone, -0.06), { sd: 2.6, ld: 1.4 });
  ellipse(ctx, 0, -120, 21, 3.6, shade(E.stone, -0.3), { light: false, shade: false, lw: 2 });

  // A kettle on the rim. Somebody always has the kettle on.
  at(ctx, 16, -121, 0, (c) => {
    limb(c, [[5, -3], [11, -10]], 2.6, E.copper);
    c.beginPath(); c.arc(0, -9, 5, Math.PI * 1.05, Math.PI * 1.95); c.lineWidth = 2.6; c.strokeStyle = OUTLINE; c.stroke();
    paint(c, (cc) => { cc.moveTo(-7, 0); cc.quadraticCurveTo(-8, -10, 0, -10.5); cc.quadraticCurveTo(8, -10, 7, 0); cc.closePath(); }, E.copper, { sd: 2, ld: 1.2, lw: 2.2 });
    circle(c, 0, -11, 1.6, shade(E.copper, -0.2), { lw: 1.4, light: false, shade: false });
  }, 1.15);
  cracks(ctx, hurt, [[-14, -96, 28, 40], [-14, -50, 28, 30]], 93);
}

const towerArt = {
  w: 110, h: 170,
  draw(ctx, p) { rising(ctx, p, 56, 128, (c) => flamePillar(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // The fire. Bigger, and leaning in, just after it shoots.
    const s = loop(p.time, 0.9), a = p.active || 0;
    at(ctx, -2, -119, a * 0.2, (c) => flame(c, 0, 0, 30 + a * 4, 30 + a * 7, s));
    // The kettle has boiled. It is always boiling.
    const u = loop(p.time, 1.4);
    for (let i = 0; i < 2; i++) {
      const v = (u + i * 0.5) % 1;
      ctx.globalAlpha = 1 - v;
      circle(ctx, 30 + v * 6, -134 - v * 12, 1.8 + v * 2.6, '#f6f7fa', { lw: 1.2, light: false, sd: 0.6 });
    }
    ctx.globalAlpha = 1;
    if (p.hurt > 0.4) smoke(ctx, -8, -112, p.time, p.hurt);
  },
};

// ----- The Spark Well (mine) -----------------------------------------------------------------------

function sparkWell(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // Posts behind the well.
  limb(ctx, [[-27, -24], [-27, -76]], 4, E.wood);
  limb(ctx, [[27, -24], [27, -76]], 4, E.wood);
  // The crank's axle, the rope, and a bucket of sparks.
  limb(ctx, [[-29, -62], [33, -62]], 3.2, shade(E.wood, 0.1));
  line(ctx, [[2, -62], [2, -47]], '#c9a66b', 1.3);
  rpoly(ctx, [[-4, -47], [8, -47], [6.6, -38], [-2.6, -38]], 1.4, E.iron, { sd: 1.4 });
  for (const [x, y] of [[0, -49], [4, -50.5], [6.5, -48.5]]) star(ctx, x, y, 2.6, HOT.ember.light, { points: 4, inner: 0.4, lw: 1.2 });
  limb(ctx, [[33, -62], [37, -56], [41, -58]], 2.2, E.iron);

  // The well: a round stone wall with fire-colored light inside.
  const wall = (c) => roundPath(c, [[-32, -27, 3], [32, -27, 3], [32, 2, 3], [-32, 2, 3]]);
  paint(ctx, wall, E.stone, { shade: false, light: false, outline: false });
  clipped(ctx, wall, (c) => {
    c.fillStyle = shade(E.stone, -0.2); c.fillRect(14, -30, 22, 36);
    c.fillStyle = shade(E.stone, 0.22); c.fillRect(-33, -30, 5, 36);
    c.strokeStyle = alpha(shade(E.stone, -0.6), 0.4); c.lineWidth = 1.1;
    c.beginPath();
    for (let r = 0, y = -18; y < 2; y += 9, r++) {
      c.moveTo(-34, y); c.lineTo(34, y);
      for (let x = -32 + (r % 2) * 7; x < 32; x += 14) { c.moveTo(x, y); c.lineTo(x, y - 9); }
    }
    c.stroke();
  });
  paint(ctx, wall, null);
  ellipse(ctx, 0, -27, 33, 7.5, shade(E.stone, 0.08), { sd: 1.6, ld: 1.2 });
  ellipse(ctx, 0, -27, 26, 4.6, '#3a2c2a', { shade: false, light: false, lw: 1.8 });
  ellipse(ctx, 0, -26.6, 21, 3.4, HOT.ember.main, { outline: false, shade: false, light: false });
  ellipse(ctx, 0, -26.4, 13, 2, HOT.ember.light, { outline: false, shade: false, light: false });

  // The roof, in the owner's color.
  gable(ctx, 0, -72, 80, 26, col.main, { shade: col.dark, rows: 3 });
  rrect(ctx, -42, -75, 84, 4, 1.6, E.wood, { light: false });

  // A Pebble, fishing. It has not caught anything, but it is very patient.
  at(ctx, -44, -1, 0, (c) => {
    limb(c, [[2, -12], [12, -36], [28, -50]], 1.8, E.wood, { smooth: true });
    line(c, [[28, -50], [36, -33]], '#f6efe0', 0.9);
    const H = { r: 8.5, P: { eyes: 'open', mouth: 'flat', look: 1 } };
    ellipse(c, 0, -6, 9, 7, E.stone, { sd: 2 });
    at(c, 1, -19, 0, (h) => { rockHead(E.stone, { seed: 5 })(h, H); bobbleHat(col)(h, H); });
    circle(c, 5, -11, 3.4, E.stone, { sd: 1, light: false });
  });

  cracks(ctx, hurt, [[-28, -24, 50, 20]], 101);
}

const mineArt = {
  w: 120, h: 120,
  draw(ctx, p) { rising(ctx, p, 92, 100, (c) => sparkWell(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // Sparks fizz up out of the well, and wink out.
    for (let i = 0; i < 4; i++) {
      const u = loop(p.time + i * 0.41, 1.6);
      const x = Math.sin(i * 2.3 + u * 4) * 12, y = -30 - u * 36;
      if (u < 0.9) sparkle(ctx, x, y, 3.6 * Math.sin(u * Math.PI) + 0.8, i % 2 ? HOT.ember.light : HOT.ember.pale);
    }
    if (p.hurt > 0.4) smoke(ctx, 20, -60, p.time, p.hurt);
  },
};

// ----- The Storm Spire (special) -------------------------------------------------------------------

function stormSpire(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, active = p.active || 0;
  // A rocky base.
  const base = (c) => roundPath(c, [[-38, 2, 4], [-30, -18, 6], [-10, -24, 6], [14, -23, 6], [32, -16, 6], [38, 2, 4]]);
  paint(ctx, base, shade(E.slate, 0.12), { sd: 3, ld: 1.6 });
  speckle(ctx, base, -36, -24, 72, 26, 111, alpha(shade(E.slate, -0.5), 0.5), 6);
  rune(ctx, -22, -8, 4, HOT.storm, 2);
  rune(ctx, 22, -7, 4, HOT.storm, 0);
  blob(ctx, -34, -3, 7, 5.5, shade(E.slate, 0.2), { seed: 4, sd: 1.8 });
  blob(ctx, 35, -2, 5.5, 4.5, shade(E.slate, 0.2), { seed: 8, sd: 1.6 });

  // The spire, with a ribbon wound round it in the owner's color. For luck. It does not work.
  const spire = (c) => roundPath(c, [[-15, -18, 2], [-9, -60, 6], [-5, -98, 2], [5, -98, 2], [9, -60, 6], [15, -18, 2]]);
  const halfW = (y) => lerp(15, 5, clamp((-18 - y) / 80));
  const turns = 4;
  const ribbonAt = (u) => { const y = lerp(-20, -94, u), a = u * turns * TAU; return [Math.sin(a) * halfW(y), y + Math.cos(a) * 2, Math.cos(a)]; };
  const strip = (front) => {
    for (let i = 0; i < 48; i++) {
      const a = ribbonAt(i / 48), b = ribbonAt((i + 1) / 48);
      if ((a[2] > 0) !== front) continue;
      line(ctx, [[a[0], a[1]], [b[0], b[1]]], front ? col.main : col.dark, 4.6);
    }
  };
  strip(false);
  paint(ctx, spire, E.slate, { shade: false, light: false, outline: false });
  clipped(ctx, spire, (c) => {
    c.fillStyle = shade(E.slate, -0.2); c.fillRect(3, -100, 16, 84);
    c.fillStyle = shade(E.slate, 0.25); c.fillRect(-16, -100, 3.5, 84);
  });
  speckle(ctx, spire, -14, -98, 28, 80, 113, alpha(shade(E.slate, -0.5), 0.6), 6);
  paint(ctx, spire, null);
  strip(true);
  for (const y of [-40, -64]) vein(ctx, [[-2, y + 4], [1, y], [-1, y - 4], [2, y - 8]], HOT.storm, 1.3);

  // A kite, stuck. Somebody flew it in a lightning storm, which is a lesson.
  at(ctx, 22, -66, 0.35, (c) => {
    line(c, [[0, 8], [-4, 16], [2, 22], [-2, 30]], '#f6efe0', 1, { smooth: true });
    for (const [x, y] of [[-3, 15], [1.6, 22], [-1.6, 29]]) poly(c, [[x - 2.6, y - 1.6], [x + 2.6, y + 1.6], [x + 2.6, y - 1.6], [x - 2.6, y + 1.6]], col.light, { lw: 1.1, light: false, shade: false });
    const kite = (cc) => roundPath(cc, [[0, -11], [7, -2], [0, 8], [-7, -2]], 1);
    paint(c, kite, col.main, { shade: col.dark, light: col.light, sd: 2 });
    clipped(c, kite, (cc) => { cc.fillStyle = col.light; cc.fillRect(0, -11, 8, 9); cc.fillRect(-8, -2, 8, 10); });
    paint(c, kite, null);
    line(c, [[0, -11], [0, 8]], OUTLINE, 1);
    line(c, [[-7, -2], [7, -2]], OUTLINE, 1);
  });

  // The crystal on top, which is where the lightning goes in.
  const cy = -104;
  burst(ctx, 0, cy - 2, 12 + active * 6, HOT.storm.light, { points: 8, inner: 0.6, rot: 0.2 });
  rpoly(ctx, [[0, cy - 14], [6.5, cy - 2], [3, cy + 9], [-3, cy + 9], [-6.5, cy - 2]], 1.2, HOT.storm.main, { shade: HOT.storm.deep, light: HOT.storm.light, sd: 2.4, lw: 2.2 });
  line(ctx, [[0, cy - 13], [-1, cy - 1], [2.6, cy + 8]], HOT.storm.pale, 1.2);
  if (active > 0.25) for (let i = 0; i < 4; i++) sparkle(ctx, Math.cos(i * 1.7) * 13, cy + Math.sin(i * 1.7) * 11, 4, HOT.storm.pale);
  cracks(ctx, hurt, [[-10, -90, 20, 60], [-28, -20, 50, 14]], 121);
}

const specialArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 76, 120, (c) => stormSpire(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // A small storm, kept as a pet. Now and then it forgets itself.
    const u = loop(p.time, 3.1), dx = Math.sin(p.time * 0.9) * 3;
    if (u < 0.08 || (p.active || 0) > 0.25) bolt(ctx, [dx - 2, -112], [0, -116 + 14], 5 + Math.floor(p.time), { n: 2, jag: 5, w: 1.8 });
    paint(ctx, (c) => cloudPath(c, dx, -116, 34, 10), u < 0.08 ? E.cloudLight : E.cloud, { shade: shade(E.cloud, -0.25), light: E.cloudLight, sd: 2.4, ld: 1.6 });
    if (p.hurt > 0.4) smoke(ctx, -10, -70, p.time, p.hurt);
  },
};

// ----- The Humming Crystal (special2) --------------------------------------------------------------

// The lean of the big crystal, and where its point ends up. live() hums from there.
const HUM_LEAN = 0.05, HUM_BASE = -22, HUM_H = 92;
const HUM_TIP = [Math.sin(HUM_LEAN) * HUM_H - 1.5, HUM_BASE - Math.cos(HUM_LEAN) * HUM_H];

// One crystal in the owner's color: a long six-sided prism with a point, its foot at 0, 0. Three
// faces show: a lit one on the left, the front, and one in shade. A paler light glows inside.
function prism(ctx, w, h, col, o = {}) {
  const hw = w / 2, sh = h - w * 0.85, tipX = -hw * 0.1;
  const fl = -hw * 0.38, fr = hw * 0.42;   // the edges of the front face
  const build = (c) => roundPath(c, [[-hw * 0.9, 1, 1], [-hw, -sh, 1.2], [tipX, -h, 1], [hw, -sh, 1.2], [hw * 0.9, 1, 1]]);
  paint(ctx, build, col.main, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    c.fillStyle = col.light;
    c.beginPath(); c.moveTo(-w, 4); c.lineTo(fl, 4); c.lineTo(fl, -sh - hw * 0.3); c.lineTo(tipX, -h); c.lineTo(-w, -h); c.closePath(); c.fill();
    c.fillStyle = col.dark;
    c.beginPath(); c.moveTo(w, 4); c.lineTo(fr, 4); c.lineTo(fr, -sh - hw * 0.2); c.lineTo(tipX, -h); c.lineTo(w, -h); c.closePath(); c.fill();
    // The light inside: a pale sliver up the front face, brighter when it has just gone off.
    c.fillStyle = mix(col.light, '#ffffff', o.bright ? 0.75 : 0.5);
    c.beginPath(); ellipsePath(c, (fl + fr) / 2 - 0.5, -h * 0.46, (fr - fl) * 0.26, h * 0.3); c.fill();
    line(c, [[fl + 1.6, -h * 0.12], [fl + 1.6, -sh - hw * 0.1]], '#ffffff', 1.2);
    line(c, [[fl, 4], [fl, -sh - hw * 0.3], [tipX, -h]], shade(col.dark, -0.1), 1.1);
    line(c, [[fr, 4], [fr, -sh - hw * 0.2], [tipX, -h]], shade(col.dark, -0.1), 1.1);
  });
  paint(ctx, build, null);
}

// A quaver, for the hum. x, y is the middle of its head.
function note(ctx, x, y, s, fill) {
  line(ctx, [[x + 2.2 * s, y - 0.4 * s], [x + 2.2 * s, y - 9 * s], [x + 5.4 * s, y - 6.2 * s], [x + 4.8 * s, y - 3.6 * s]], OUTLINE, 1.7, { smooth: true });
  ellipse(ctx, x, y, 2.8 * s, 2.1 * s, fill, { rot: -0.4, lw: 1.6, light: false, sd: 0.8 });
}

function hummingCrystal(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, active = p.active || 0;
  // The plinth: two steps of stone, with runes on the lower one.
  rrect(ctx, -44, -12, 88, 14, 4, shade(E.stone, -0.1), { sd: 3, ld: 1.6 });
  speckle(ctx, (c) => rrectPath(c, -44, -12, 88, 14, 4), -44, -12, 88, 14, 131, alpha(shade(E.stone, -0.5), 0.5), 6);
  rune(ctx, -32, -5, 3.4, HOT.ember, 0);
  rune(ctx, -20, -5, 3.4, HOT.ember, 2);
  rrect(ctx, -32, -24, 64, 14, 3, E.stone, { sd: 2.6, ld: 1.4 });
  clipped(ctx, (c) => rrectPath(c, -32, -24, 64, 14, 3), (c) => { c.fillStyle = E.moss; c.beginPath(); ellipsePath(c, -24, -24, 12, 3.4); c.fill(); });
  paint(ctx, (c) => rrectPath(c, -32, -24, 64, 14, 3), null);

  // A glow behind the point when it has just gone off.
  if (active > 0.25) burst(ctx, HUM_TIP[0], HUM_TIP[1] + 18, 24 + active * 5, col.light, { points: 10, inner: 0.66, rot: 0.2 });

  // The crystals: two small ones at its feet, and the big one, which leans. Only a little.
  at(ctx, -15, HUM_BASE + 1, -0.42, (c) => prism(c, 12, 30, col));
  at(ctx, 17, HUM_BASE + 1, 0.46, (c) => prism(c, 10, 24, col));
  at(ctx, 0, HUM_BASE, HUM_LEAN, (c) => prism(c, 30, HUM_H, col, { bright: active > 0.25 }));
  if (active > 0.25) for (let i = 0; i < 4; i++) sparkle(ctx, HUM_TIP[0] + Math.cos(i * 1.6 + 0.4) * 18, HUM_TIP[1] + 20 + Math.sin(i * 1.6 + 0.4) * 14, 4.2, '#ffffff');

  // A Pebble who lives next door, in knitted earmuffs. It has not heard a thing in years.
  at(ctx, 39, -11, 0, (c) => {
    ellipse(c, 0, -6, 10, 7.5, E.stoneDark, { sd: 2 });
    circle(c, 7, -5, 3.4, E.stone, { sd: 1, light: false });
    const H = { r: 9, P: { eyes: 'shut', mouth: 'smile' } };
    at(c, 0.5, -19, 0, (h) => {
      rockHead(E.pebble, { seed: 3 })(h, H);
      const r = H.r;
      limb(h, [[-r * 0.5, -r * 0.2], [-r * 0.42, -r * 1.04], [r * 0.3, -r * 1.16], [r * 0.76, -r * 0.62]], 2.6, col.dark, { smooth: true, lw: 2 });
      blob(h, -r * 0.48, r * 0.06, r * 0.5, r * 0.54, col.main, { lumps: 8, wobble: 0.12, seed: 6, shade: col.dark, light: col.light, sd: 1.8, ld: 1 });
    });
    // Fast asleep.
    for (const [x, y, s] of [[9, -34, 3.6], [14.5, -41, 2.6]]) {
      const z = [[x - s, y - s], [x + s, y - s], [x - s, y + s], [x + s, y + s]];
      line(c, z, OUTLINE, 3.4);
      line(c, z, E.paper, 1.4);
    }
  });

  cracks(ctx, hurt, [[-10, -104, 18, 50], [-8, -60, 18, 30], [-28, -22, 56, 8]], 141);
}

const special2Art = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 88, 118, (c) => hummingCrystal(c, p), special2Art); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    const col = p.color, a = p.active || 0;
    // The hum: rings going out from the crystal on both sides. They get shorter as they go, rather
    // than fainter: a see-through ring comes out olive on grass.
    for (let i = 0; i < 2; i++) {
      const u = loop(p.time + i * 0.8, 1.6);
      if (u > 0.9) continue;
      const rr = 21 + u * (15 + a * 8), sweep = lerp(0.5, 0.12, u);
      for (const side of [0, Math.PI]) {
        const arc = [];
        for (let j = 0; j <= 6; j++) { const b = side - sweep + (j / 6) * sweep * 2; arc.push([HUM_TIP[0] * 0.5 + Math.cos(b) * rr, -72 + Math.sin(b) * rr]); }
        line(ctx, arc, OUTLINE, 4, { smooth: true });
        line(ctx, arc, col.light, 1.8, { smooth: true });
      }
    }
    // And notes, floating up and out past the point, clear of the crystal so they never sit on it as
    // a blob. They pop in a little small and grow, and shrink a little before they go. Never tiny:
    // the stem keeps its weight, so a tiny note is a black squiggle.
    for (let i = 0; i < 2; i++) {
      const u = loop(p.time + i * 1.2, 2.4);
      const grow = Math.min(1, u / 0.08, (0.9 - u) / 0.12);
      if (grow <= 0) continue;
      const s = 1.35 * (0.62 + 0.38 * grow);
      const side = i ? 1 : -1;
      note(ctx, HUM_TIP[0] + side * (19 + u * 8) + Math.sin(u * 6 + i * 2) * 2.5, -92 - u * 20, s, E.paper);
    }
    if (p.hurt > 0.4) smoke(ctx, -8, -60, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Money and crest
// ---------------------------------------------------------------------------------------------------

// A Spark: a fat little four-point star with a twinkle beside it.
function currency(ctx, size) {
  const r = size * 0.44, lw = Math.max(1.2, size * 0.055);
  star(ctx, -size * 0.04, size * 0.04, r * 0.95, HOT.ember.light, { points: 4, inner: 0.42, lw, shade: HOT.ember.main, light: HOT.ember.pale, sd: r * 0.22, ld: r * 0.1 });
  circle(ctx, -size * 0.04, size * 0.04, r * 0.2, HOT.ember.pale, { outline: false, shade: false, light: false });
  if (size >= 20) star(ctx, size * 0.3, -size * 0.3, r * 0.32, HOT.ember.pale, { points: 4, inner: 0.4, lw: Math.max(1, lw * 0.7), shade: false, light: false });
}

// A standing stone with a flame in it, and a dot each of ice and storm.
function crest(ctx, size) {
  const s = size / 2, lw = Math.max(1.2, size * 0.045);
  const stone = (c) => roundPath(c, [[-s * 0.7, s * 0.92, s * 0.12], [-s * 0.78, -s * 0.4, s * 0.5], [-s * 0.3, -s * 0.94, s * 0.4], [s * 0.4, -s * 0.9, s * 0.4], [s * 0.8, -s * 0.36, s * 0.5], [s * 0.7, s * 0.92, s * 0.12]]);
  paint(ctx, stone, E.stone, { lw, sd: s * 0.14, ld: s * 0.06 });
  flame(ctx, 0, s * 0.48, s * 0.82, s * 1.06, 0.1, { halo: false, lw });
  circle(ctx, -s * 0.48, -s * 0.5, s * 0.14, HOT.ice.main, { lw: lw * 0.8, light: false, sd: s * 0.04 });
  circle(ctx, s * 0.48, -s * 0.5, s * 0.14, HOT.storm.main, { lw: lw * 0.8, light: false, sd: s * 0.04 });
}

export default {
  faction: 'elementals',
  units: { conscript: pebble, archer: ember, veteran: crag, mage: wisp, cavalry: gale, ram: boulder, catapult: lobber, frostling, magmabrute, stormcaller },
  buildings: { keep: keepArt, barracks: barracksArt, tower: towerArt, mine: mineArt, wall: wallGate('rock'), special: specialArt, special2: special2Art },
  currency,
  crest,
};
