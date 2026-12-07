// Nutria Tamers: swamp folk in straw hats and waders, and the big brown water rodents they have
// tamed. Fur browns, pond and reed greens, mud, and one loud accent: the bright ORANGE buck teeth.
// The nutria are the stars: plump, earnest, and a bit smug, and always chewing something they
// should not (a hat, a beard, a stilt, the ammunition). The player color goes on what people and
// nutria wear (overalls, sweaters, robes, saddle cloths, jerseys, bibs, aprons) and on roofs,
// tarps, boats, and wheelbarrows. Fur, reeds, and mud keep the faction's own colors.

import {
  OUTLINE, TAU, clamp, lerp, ease, wave, strike, loop, hash, shade, alpha, mix, at, clipped, even,
  paint, rrect, ellipse, circle, poly, rpoly, soft, blob, limb, line, beam, dot, eyes, flag, banner,
  sparkle, glow, motif, rrectPath, ellipsePath, polyPath, roundPath, smoothPath,
} from '../draw.js';
import {
  SKIN, HAIR, ROPE, GOLD, folk, idlePose, walkPose, chopPose, throwPose, wheel, rising, cracks,
  smoke, flagpole, wallGate,
} from './shared.js';

// The Nutria palette.
const N = {
  fur: '#8a5b3b', furDark: '#68432b', belly: '#c09a72', pup: '#9c6c48', fawn: '#c9a174',
  muzzle: '#f1e8d8', nose: '#3a2a26', ear: '#5a3a28', whisker: '#fffaf0',
  teeth: '#ff8b1f', teethLight: '#ffc77e',
  paw: '#4a3a35', web: '#8a7068', tail: '#6e5a52', tailRing: '#4f413c',
  capy: '#a8733f', capySnout: '#5a4034',
  straw: '#e8c46a', strawDark: '#c39a45', band: '#7a4f2e',
  shirt: '#f2e7cc', patch: '#7fae5a', kerchief: '#f0b43c',
  rubber: '#5d7a3c', rubberDark: '#47602d', canvas: '#dccb98', felt: '#6e4a2e',
  mud: '#7d5a3a', mudDome: '#8f6a47', mudDark: '#5e4129', mudLight: '#a27b52', mudWet: '#694a30', mudGoo: '#5c3e26', mudGooDark: '#432c1a',
  pond: '#5b9ca3', pondDark: '#3f7a82', pondLight: '#a7dbd8',
  reed: '#8ea44c', reedDark: '#66803a', moss: '#7d9c3a', mossDark: '#5d7a2c', cattail: '#6e4426',
  lily: '#5f9a3e',
  wood: '#a8774a', woodDark: '#7a5234', woodPale: '#caa06a', plank: '#a39886', chip: '#f0d29a', willow: '#c4ad7e',
  stick: '#8c6642', stickDark: '#64482f', stickLight: '#b08a5e',
  carrot: '#f28b25', carrotDark: '#c8641a', leaf: '#62a340', leafDark: '#477c2f',
  turnip: '#f4ecdc', turnipTop: '#b2478b', frog: '#7fc24c', frogDark: '#5a9636',
  glowTail: '#fff3a6', firefly: '#f7ff9e', reedHat: '#cfb274', reedHatDark: '#a88d52', reedHatLight: '#e6d39c', orange: '#ff9a2b', cucumber: '#a6d870',
  iron: '#6f7b88', glass: '#3c3a4a', hole: '#4a3324', lamp: '#ffd36b', white: '#fffdf5', cream: '#f6ecd6',
};

// ---------------------------------------------------------------------------------------------------
// Little helpers: tapered tails, rings of rope, mesh, teeth, carrots, turnips, mud, and reeds
// ---------------------------------------------------------------------------------------------------

// Points along the soft curve smoothPath() draws through pts (open), per points a segment.
function sampleSmooth(pts, per = 3) {
  const out = [pts[0]];
  let prev = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const c = pts[i], e = [(c[0] + pts[i + 1][0]) / 2, (c[1] + pts[i + 1][1]) / 2];
    for (let k = 1; k <= per; k++) {
      const u = k / per, v = 1 - u;
      out.push([v * v * prev[0] + 2 * v * u * c[0] + u * u * e[0], v * v * prev[1] + 2 * v * u * c[1] + u * u * e[1]]);
    }
    prev = e;
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// A strip that runs from w0 wide to w1 wide along a soft curve: tails, reeds, willow leaves.
// Gives back the middle line, for rings or stripes.
function taper(c, pts, w0, w1, fill, o = {}) {
  const S = sampleSmooth(pts, 4), n = S.length, left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, w = lerp(w0, w1, i / (n - 1)) / 2;
    left.push([S[i][0] + nx * w, S[i][1] + ny * w]);
    right.push([S[i][0] - nx * w, S[i][1] - ny * w]);
  }
  paint(c, (b) => polyPath(b, [...left, ...right.reverse()]), fill, { sd: o.sd ?? Math.min(2, w0 * 0.3), ld: o.ld ?? 0.8, light: o.light ?? false, lw: o.lw });
  return S;
}

// A ring of thick line (a hoop, a coil of rope): an outline and a fill.
function hoop(c, cx, cy, rx, ry, w, fill, rot = 0, edge = 2.2) {
  for (const [col, lw] of [[OUTLINE, w + even(c, edge)], [fill, Math.max(0.4, w - even(c, edge))]]) {
    c.beginPath();
    ellipsePath(c, cx, cy, rx, ry, rot);
    c.lineWidth = lw;
    c.strokeStyle = col;
    c.stroke();
  }
}

// Crossed lines of net inside a shape.
function mesh(c, build, x0, y0, x1, y1, step, color, w = 0.9) {
  clipped(c, build, (cc) => {
    for (let x = x0 - (y1 - y0); x < x1; x += step) {
      line(cc, [[x, y1], [x + (y1 - y0), y0]], color, w);
      line(cc, [[x, y0], [x + (y1 - y0), y1]], color, w);
    }
  });
}

// Two big orange buck teeth, top left corner at x, y. The whole point of a nutria.
// On a small head they never get smaller than min sprite pixels a side, with a thin outline,
// so that at 1x they are still orange and not a dot of ink.
function buckTeeth(c, x, y, w, h, lw = 1.3, min = 3.6) {
  const m = min ? even(c, min) : 0;
  let small = false;
  if (w < m) { x -= (m - w) / 2; w = m; small = true; }
  if (h < m) { h = m; small = true; }
  if (small) lw = Math.min(lw, 1);
  const build = (b) => roundPath(b, [[x, y, 0.4], [x + w, y, 0.4], [x + w, y + h, w * 0.18], [x, y + h, w * 0.18]], 1);
  paint(c, build, N.teeth, { shade: small ? false : N.carrotDark, light: small ? false : N.teethLight, sd: w * 0.16, ld: w * 0.12, lw });
  line(c, [[x + w / 2, y + h * 0.1], [x + w / 2, y + h * 0.94]], OUTLINE, small ? 0.6 : Math.min(1, lw * 0.75));
}

// A carrot, its point at x, y, pointing along rot (0 is down), len long. Leaves at the top.
function carrot(c, x, y, len, rot = 0, o = {}) {
  const w = len * (o.fat ?? 0.32), lw = o.lw ?? (len < 10 ? 1.5 : 2.2);
  at(c, x, y, rot, (cc) => {
    if (o.leaves !== false) {
      const k = o.leafLen ?? 1;
      for (const [a, l0] of [[-0.45, 0.55], [0, 0.7], [0.45, 0.55]]) {
        const l = l0 * k;
        at(cc, 0, -len, a, (k) => soft(k, [[0, 1], [-w * 0.32, -len * l * 0.5], [0, -len * l], [w * 0.32, -len * l * 0.5]], N.leaf, { lw: lw * 0.8, light: false, sd: 1 }));
      }
    }
    const build = (b) => { b.moveTo(-w / 2, -len); b.quadraticCurveTo(-w * 0.45, -len * 0.35, 0, 0); b.quadraticCurveTo(w * 0.45, -len * 0.35, w / 2, -len); b.quadraticCurveTo(0, -len - w * 0.25, -w / 2, -len); b.closePath(); };
    paint(cc, build, N.carrot, { shade: N.carrotDark, light: '#ffb35e', sd: w * 0.22, ld: w * 0.12, lw });
    if (len >= 9) for (const u of [0.3, 0.55, 0.78]) line(cc, [[-w * 0.3 * (1 - u * 0.5), -len * u], [-w * 0.05, -len * u + 0.6]], N.carrotDark, 0.9);
  });
}

// A turnip: white, purple on top, a few leaves. Middle at x, y, r its radius.
function turnip(c, x, y, r, o = {}) {
  const lw = o.lw ?? (r < 4 ? 1.5 : 2);
  if (o.leaves !== false) for (const a of [-0.4, 0.15]) at(c, x, y - r * 0.8, a, (k) => soft(k, [[0, 1], [-r * 0.4, -r * 0.8], [0, -r * 1.6], [r * 0.4, -r * 0.8]], N.leaf, { lw: lw * 0.8, light: false, sd: 1 }));
  const build = (b) => { b.moveTo(0 + x, y + r * 1.25); b.quadraticCurveTo(x + r * 0.3, y + r * 0.85, x + r, y); b.quadraticCurveTo(x + r, y - r * 0.95, x, y - r * 0.95); b.quadraticCurveTo(x - r, y - r * 0.95, x - r, y); b.quadraticCurveTo(x - r * 0.3, y + r * 0.85, x, y + r * 1.25); b.closePath(); };
  paint(c, build, N.turnip, { shade: false, light: false, outline: false });
  clipped(c, build, (cc) => { cc.fillStyle = N.turnipTop; cc.beginPath(); ellipsePath(cc, x, y - r * 0.85, r * 1.3, r * 0.7); cc.fill(); });
  paint(c, build, null, { lw });
}

// A ball of mud, wet and pleased with itself.
function mudBall(c, x, y, r, o = {}) {
  blob(c, x, y, r, r * 0.92, N.mud, { seed: o.seed ?? 3, lumps: 6, wobble: 0.14, shade: N.mudDark, light: false, sd: r * 0.3, lw: o.lw ?? (r < 4 ? 1.6 : 2.2) });
  dot(c, x - r * 0.32, y - r * 0.35, Math.max(0.6, r * 0.2), alpha('#ffffff', 0.7));
}

// A reed with a cattail on it, its foot at x, y, h tall, leaning by lean.
function cattail(c, x, y, h, lean = 0, o = {}) {
  const top = [x + lean * h, y - h];
  limb(c, [[x, y], [x + lean * h * 0.4, y - h * 0.5], top], o.w ?? 1.8, N.reed, { smooth: true, lw: 1.6 });
  if (o.head !== false) {
    at(c, top[0] - lean * 2, top[1] + 4, lean * 0.6, (k) => {
      rrect(k, -2.2, -6, 4.4, 10, 2.2, N.cattail, { lw: 1.6, sd: 1, ld: 0.6 });
      line(k, [[0, -6], [0, -9]], N.reedDark, 1.1);
    });
  }
}

// A blade of reed: a long thin leaf, foot at x, y.
function reedBlade(c, x, y, h, bend, fill = N.reed) {
  taper(c, [[x, y], [x + bend * 0.3, y - h * 0.5], [x + bend, y - h]], 3, 0.6, fill, { lw: 1.6, sd: 0.8 });
}

// A lily pad, flat on the water.
function lilyPad(c, x, y, r, o = {}) {
  paint(c, (b) => { b.moveTo(x, y); b.arc(x, y, r, 0.35, TAU - 0.15); b.closePath(); }, N.lily, { lw: 1.6, sd: 1.2, light: false });
  if (o.flower) { circle(c, x - r * 0.2, y - r * 0.3, r * 0.38, '#ffb3cf', { lw: 1.4, light: false, sd: 0.8 }); dot(c, x - r * 0.2, y - r * 0.3, r * 0.14, GOLD); }
}

// A chip of wood flying off something that is being chewed.
function chip(c, x, y, s, rot) {
  at(c, x, y, rot, (k) => rpoly(k, [[-s, -s * 0.4], [s, -s * 0.6], [s * 0.7, s * 0.5], [-s * 0.8, s * 0.4]], 0.5, N.chip, { lw: 1.3, light: false, shade: false }));
}

// A wooden plank wall: a fill, grain lines, and an outline.
function planks(c, build, x0, y0, x1, y1, fill, o = {}) {
  paint(c, build, fill, { sd: o.sd ?? 3, ld: 1.6, outline: false });
  clipped(c, build, (cc) => {
    if (o.across) for (let y = y0 + o.step; y < y1; y += o.step) line(cc, [[x0, y], [x1, y]], shade(fill, -0.3), 1.1);
    else for (let x = x0 + (o.step ?? 8); x < x1; x += o.step ?? 8) line(cc, [[x + hash(x) * 1.2, y0], [x, y1]], shade(fill, -0.3), 1.1);
    for (let i = 0; i < (o.knots ?? 3); i++) dot(cc, lerp(x0, x1, hash(i * 3.3 + x0)), lerp(y0, y1, hash(i * 7.7 + y1)), 0.9, shade(fill, -0.35));
  });
  paint(c, build, null);
}

// ---------------------------------------------------------------------------------------------------
// The nutria: a head with orange teeth, and a plump body on short legs with webbed back feet
// ---------------------------------------------------------------------------------------------------

// Heavy lids over the eyes. A nutria always looks as if it knows where the carrots are.
function lids(c, x, y, gap, er, fur, k = 0.48) {
  const spots = gap > 0 ? [[x - gap / 2, 1, 1], [x + gap / 2, 0.78, 0.92]] : [[x, 1, 1]];
  for (const [ex, kx, ky] of spots) {
    const rx = er * kx * 1.25, ry = er * 1.4 * ky * 1.2;
    const ly = y - ry + 2 * ry * k;
    c.fillStyle = fur;
    c.fillRect(ex - rx * 1.25, y - ry * 1.5, rx * 2.5, ly - (y - ry * 1.5));
    line(c, [[ex - rx * 1.25, ly + 0.3], [ex + rx * 1.15, ly - 0.2]], OUTLINE, 1.2);
  }
}

// A nutria's head in head space, facing right: round, with a blunt snout, a pale muzzle,
// whiskers, small ears, and the teeth. o: { fur, bite 0..1, eyes 'open'|'shut'|'happy'|'smug',
// brow, look, chew(c, at), lw, mouth }.
function nutriaHead(c, r, o = {}) {
  const fur = o.fur || N.fur, bite = clamp(o.bite || 0), lw = o.lw ?? (r < 6 ? 1.6 : 2.5), small = r < 5;
  // Ears, behind the head.
  circle(c, r * 0.14, -r * 0.84, r * 0.26, shade(fur, -0.22), { light: false, sd: 1, lw });
  circle(c, -r * 0.38, -r * 0.78, r * 0.3, shade(fur, -0.04), { light: false, sd: 1, lw });
  if (!small) dot(c, -r * 0.33, -r * 0.74, r * 0.13, N.ear);
  // The jaw drops when it bites: a dark mouth, then the lower jaw and its own pair of teeth.
  if (bite > 0.05) {
    const g = o.gape || 1;
    ellipse(c, r * 0.9, r * (0.72 + (g - 1) * 0.3), r * 0.48 * Math.sqrt(g), r * (0.22 + bite * 0.42 * g), '#7a2e2a', { lw, light: false, shade: false });
    ellipse(c, r * 0.8, r * (0.8 + bite * 0.25 * g), r * 0.26, r * 0.14, '#e8737a', { outline: false, light: false, shade: false });
    at(c, r * 0.1, r * 0.5, bite * 0.95 * g, (j) => {
      soft(j, [[-r * 0.3, -r * 0.18], [r * 0.95, -r * 0.16], [r * 1.12, r * 0.16], [r * 0.55, r * 0.44], [-r * 0.25, r * 0.32]], N.muzzle, { lw, sd: 1, light: false });
      buckTeeth(j, r * 0.76, -r * 0.42, r * 0.32, r * 0.3, lw * 0.55);
    });
  }
  const hd = (b) => smoothPath(b, [[-r * 1.02, r * 0.08], [-r * 0.8, -r * 0.82], [r * 0.08, -r * 1.02], [r * 0.9, -r * 0.7], [r * 1.5, -r * 0.24], [r * 1.66, r * 0.24], [r * 1.36, r * 0.68], [r * 0.4, r * 0.92], [-r * 0.66, r * 0.82]]);
  paint(c, hd, fur, { sd: r * 0.24, ld: Math.min(1.6, r * 0.16), outline: false });
  clipped(c, hd, (cc) => {
    cc.beginPath(); ellipsePath(cc, r * 1.18, r * 0.42, r * 0.62, r * 0.46); cc.fillStyle = N.muzzle; cc.fill();
    cc.beginPath(); ellipsePath(cc, r * 0.5, r * 0.36, r * 0.22, r * 0.13); cc.fillStyle = alpha('#ff6f6f', 0.35); cc.fill();
  });
  paint(c, hd, null, { lw });
  // A dark nose with a shine on it.
  ellipse(c, r * 1.5, r * 0.06, r * 0.21, r * 0.16, N.nose, { outline: false, shade: false, light: false });
  if (!small) dot(c, r * 1.45, r * 0.01, r * 0.06, '#ffffff');
  // Eyes, high on the head.
  const ex = r * 0.44, ey = -r * 0.24, gap = small ? 0 : r * 0.46, er = Math.max(small ? 0.9 : 1.2, r * 0.15);
  eyes(c, ex, ey, { gap, r: er, shut: o.eyes === 'shut', happy: o.eyes === 'happy', brow: o.brow, look: o.look, glint: !small });
  if (o.eyes === 'smug') lids(c, ex, ey, gap, er, fur);
  // Whiskers, white, out the front.
  const wl = o.whiskers ?? (r < 9.5 ? 0.82 : 1);
  if (!small) for (const [x2, y2] of [[2.05, 0.02], [2.12, 0.36], [1.98, 0.7]]) line(c, [[r * 1.3, r * 0.32], [r * (1.3 + (x2 - 1.3) * wl), r * (0.32 + (y2 - 0.32) * wl)]], N.whisker, 1);
  // Whatever it is chewing goes under the teeth, so the teeth bite down on it.
  if (o.chew) o.chew(c, [r * 1.2, r * 0.88]);
  // The teeth. Orange, because that is what nutria teeth are. They are proud of them.
  buckTeeth(c, r * 0.98, r * 0.5, r * 0.42, r * (0.5 - bite * 0.08), small ? 1.2 : 1.4);
}

// A capybara's head: a big blunt box with tiny ears and eyes that are never more than half open.
function capyHead(c, r, o = {}) {
  const fur = o.fur || N.capy, lw = o.lw ?? 2.5;
  circle(c, -r * 0.18, -r * 0.84, r * 0.2, shade(fur, -0.24), { light: false, sd: 1, lw });
  circle(c, -r * 0.5, -r * 0.8, r * 0.22, shade(fur, -0.06), { light: false, sd: 1, lw });
  if (o.bite > 0.05) ellipse(c, r * 0.95, r * 0.62, r * 0.5, r * 0.18 * o.bite + 0.5, '#7a2e2a', { lw, light: false, shade: false });
  const hd = (b) => roundPath(b, [[-r * 0.92, -r * 0.5, r * 0.6], [r * 0.2, -r * 0.82, r * 0.6], [r * 1.5, -r * 0.5, r * 0.45], [r * 1.72, r * 0.4, r * 0.38], [r * 0.7, r * 0.74, r * 0.4], [-r * 0.82, r * 0.6, r * 0.5]]);
  paint(c, hd, fur, { sd: r * 0.24, ld: 1.6, outline: false });
  clipped(c, hd, (cc) => { cc.beginPath(); ellipsePath(cc, r * 1.72, r * 0.05, r * 0.38, r * 0.78); cc.fillStyle = N.capySnout; cc.fill(); });
  paint(c, hd, null, { lw });
  dot(c, r * 1.52, -r * 0.08, r * 0.08, '#2a201c');
  line(c, [[r * 1.05, r * 0.5], [r * 1.3, r * 0.56], [r * 1.48, r * 0.5]], OUTLINE, 1.2);
  // One small eye, high up, heavy-lidded. Unbothered.
  const ex = r * 0.38, ey = -r * 0.3, er = Math.max(1.2, r * 0.13);
  eyes(c, ex, ey, { gap: 0, r: er, shut: o.eyes === 'shut' });
  if (o.eyes !== 'shut') lids(c, ex, ey, 0, er, fur, 0.55);
}

// A webbed back foot, flat on the ground: heel at x, toes forward, s long.
function webFoot(c, x, y, s, fill, lw = 2, webbed = true) {
  soft(c, [[x - s * 0.15, y - s * 0.34], [x + s * 0.55, y - s * 0.5], [x + s * 1.1, y - s * 0.42], [x + s * 1.25, y], [x + s * 0.5, y + 0.6], [x - s * 0.2, y + 0.5]], fill, { lw, sd: 1, ld: 0.6 });
  if (s >= 5 && webbed !== false) for (const d of [-0.25, 0.15]) line(c, [[x + s * 0.55, y - s * 0.22], [x + s * 1.12, y - s * (0.22 + d)]], N.web, 0.9);
}

// The rig's resting look: a nutria, about 50 px long with its tail.
const RODENT = {
  len: 34, h: 21, leg: 6, r: 9, fur: N.fur, belly: N.belly, legW: 4.2,
  tail: 24, tailW: 4.4, tailUp: 0,   // tailUp lifts the end of the tail off the ground
  headFn: null, hx: 0.42, hy: -0.04, shape: 'nutria',
  // Hooks: cloth(ctx, B) over the body, headGear(ctx, B) in head space, extra(ctx, B) on top.
};

// Gaits and attacks for the rig. o.gait: 'trot' (default) or 'bound'.
function critterPose(p, o = {}) {
  const t = p.t || 0;
  if (p.anim === 'walk') {
    const n = o.steps ?? 1, a = t * TAU * n;
    if (o.gait === 'bound') {
      // A gallop in two beats: stretched out in the air (front paws far forward, back feet kicked
      // out behind, tail up), then gathered, all four feet bunched under the belly on the ground.
      const s = Math.sin(a);
      return { gait: 'bound', step: t * n, stride: o.stride ?? 5.5, lift: o.lift ?? 4.5, bob: -(0.5 + 0.5 * s) * (o.bounce ?? 5), pitch: -s * (o.rock ?? 0.09), plant: false, wag: s * 0.3, dip: s * 0.06, tailLift: (0.5 + 0.5 * s) * (o.tailLift ?? 6) };
    }
    return { gait: 'trot', step: t * n, stride: o.stride ?? 3.2, lift: o.lift ?? 2.8, bob: -(o.bounce ?? 1.3) * (0.5 + 0.5 * Math.cos(2 * a)), plant: true, wag: Math.sin(a) * 0.25, dip: Math.sin(2 * a) * 0.05 };
  }
  if (p.anim === 'attack') {
    const k = strike(t);
    return {
      x: k < 0 ? k * (o.back ?? 3) : k * (o.reach ?? 6), pitch: k < 0 ? k * 0.1 : k * 0.05, dip: k < 0 ? k * 0.4 : k * 0.18,
      bite: clamp(k * 1.4, 0, 1), push: Math.max(0, k), wag: k * 0.4, brow: k !== 0 ? 1 : 0, eyes: 'open', _k: k,
    };
  }
  const b = wave(t);
  return { bob: -0.3 - b * 0.6, squash: b * 0.03, wag: b * 0.15, dip: b * 0.04, eyes: o.idleEyes || 'smug' };
}

// Draws a nutria (or a capybara) side on, facing right. Origin on the ground under its middle.
// Returns B: { cy, len, h, seat, head } in the rig's space, for riders and hats.
function critter(ctx, look, pose = {}) {
  const L = { ...RODENT, ...look };
  const P = { x: 0, bob: 0, pitch: 0, gait: null, step: 0, stride: 3, lift: 2.6, reach: 0, push: 0, bite: 0, dip: 0, wag: 0, squash: 0, plant: true, ...pose };
  const { len, h, leg } = L;
  const cy = -(leg + h / 2);
  const B = { L, P, cy, len, h };
  ctx.save();
  ctx.translate(P.x, P.bob);
  if (P.pitch) { const pv = P.pitch < 0 ? -len * 0.3 : len * 0.3; ctx.translate(pv, cy); ctx.rotate(P.pitch); ctx.translate(-pv, -cy); }
  if (P.squash) { ctx.translate(0, cy + h / 2); ctx.scale(1 + P.squash, 1 - P.squash); ctx.translate(0, -(cy + h / 2)); }
  const ground = P.plant ? -P.bob : 0;
  const ph = P.gait === 'bound' ? { nf: 0, ff: 0.1, nh: 0.5, fh: 0.6 } : { nf: 0, fh: 0, ff: 0.5, nh: 0.5 };
  const footAt = (x, phase, front) => {
    let dx = 0, lift = 0;
    if (P.gait) { const a = (P.step + phase) * TAU; dx = Math.sin(a) * P.stride; lift = Math.max(0, Math.cos(a)) * P.lift; }
    if (front) { dx += P.reach * 5; lift += P.reach * 4; } else dx -= P.push * 3;
    return [x + dx, ground - lift];
  };
  const fx = len * 0.27, hx = -len * 0.22;
  const front = (top, foot, fill) => {
    limb(ctx, [top, [foot[0], foot[1] - 1.6]], L.legW, fill);
    ellipse(ctx, foot[0] + 1, foot[1] - 1.3, L.legW * 0.62, L.legW * 0.4, N.paw, { light: false, sd: 0.8, lw: 2 });
  };
  const hind = (top, foot, fill) => {
    limb(ctx, [top, [foot[0] - 1, foot[1] - 2]], L.legW * 1.1, fill);
    webFoot(ctx, foot[0] - 2, foot[1], L.legW * 1.45, N.paw, 2, L.webbed);
  };
  const far = shade(L.fur, -0.18);
  // Legs, all of them tucked under the body: far ones first, a shade darker.
  front([fx - 3, cy + h * 0.2], footAt(fx - 3, ph.ff, true), far);
  hind([hx - 2, cy + h * 0.3], footAt(hx + 1, ph.fh, false), far);
  hind([hx + 1, cy + h * 0.3], footAt(hx + 3, ph.nh, false), shade(L.fur, -0.04));
  front([fx, cy + h * 0.2], footAt(fx, ph.nf, true), L.fur);
  // The tail: long, round, and scaly, like a very large rat's. Nutria are not sorry about it.
  if (L.tail) {
    const b = [-len * 0.44, cy + h * 0.22], tl = L.tail, wg = P.wag * 6, up = L.tailUp + (P.tailLift || 0);
    const S = taper(ctx, [b, [b[0] - tl * 0.28, b[1] + h * 0.3 - up * 0.3], [b[0] - tl * 0.62, ground - 2 - up * 0.7 + wg * 0.4], [b[0] - tl, ground - 2.5 - up + wg]], L.tailW, 1.1, N.tail, { sd: 1.2 });
    for (let i = 3; i < S.length - 3; i += 3) {
      const a = S[i - 1], q = S[i + 1], l = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, w = lerp(L.tailW, 1.1, i / S.length) * 0.42;
      line(ctx, [[S[i][0] - (q[1] - a[1]) / l * w, S[i][1] + (q[0] - a[0]) / l * w], [S[i][0] + (q[1] - a[1]) / l * w, S[i][1] - (q[0] - a[0]) / l * w]], N.tailRing, 0.9);
    }
  }
  // The body: a plump bean, the rump higher than the shoulders.
  const body = L.shape === 'capy'
    ? (b) => roundPath(b, [[-len * 0.52, cy + h * 0.1, h * 0.4], [-len * 0.42, cy - h * 0.52, h * 0.45], [len * 0.28, cy - h * 0.56, h * 0.45], [len * 0.52, cy - h * 0.1, h * 0.4], [len * 0.46, cy + h * 0.5, h * 0.3], [-len * 0.44, cy + h * 0.5, h * 0.3]])
    : (b) => smoothPath(b, [[-len * 0.54, cy + h * 0.22], [-len * 0.48, cy - h * 0.46], [-len * 0.12, cy - h * 0.66], [len * 0.26, cy - h * 0.5], [len * 0.52, cy - h * 0.06], [len * 0.48, cy + h * 0.42], [len * 0.05, cy + h * 0.6], [-len * 0.4, cy + h * 0.56]]);
  paint(ctx, body, L.fur, { sd: h * 0.16, ld: 1.6, outline: false });
  clipped(ctx, body, (c) => {
    c.beginPath(); ellipsePath(c, len * 0.08, cy + h * 0.58, len * 0.36, h * 0.24); c.fillStyle = L.belly; c.fill();
    // A few darker guard hairs along the back.
    if (L.haunch !== false) for (let i = 0; i < 4; i++) {
      const x = lerp(-len * 0.38, len * 0.18, i / 3), y = cy - h * (0.44 - Math.abs(i - 1.3) * 0.04);
      line(c, [[x, y], [x - 2.5, y + 2.2]], shade(L.fur, -0.3), 1);
    }
  });
  paint(ctx, body, null);
  B.body = body;
  // The line of the haunch, so it is a rump and not a sack. Small ones go without: on a pup it
  // drew a 5 on its hip.
  if (L.haunch !== false) {
    ctx.beginPath();
    ctx.arc(hx - h * 0.04, cy + h * 0.12, h * 0.33, -Math.PI * 0.62, Math.PI * 0.42);
    ctx.lineWidth = even(ctx, 1.4);
    ctx.lineCap = 'round';
    ctx.strokeStyle = shade(L.fur, -0.38);
    ctx.stroke();
  }
  if (L.cloth) L.cloth(ctx, B);
  if (L.clothOver) L.clothOver(ctx, B);
  // The head, a little low, the way nutria carry it.
  const head = [len * L.hx + (P.headX || 0), cy + h * L.hy + (P.headY || 0)];
  B.head = head;
  // Where the mouth is, in the space critter() was called in: for chips and crumbs.
  const turn = (q, a, o) => { const cs = Math.cos(a), sn = Math.sin(a), dx = q[0] - o[0], dy = q[1] - o[1]; return [o[0] + dx * cs - dy * sn, o[1] + dx * sn + dy * cs]; };
  let mouthAt = turn([head[0] + L.r * 1.3, head[1] + L.r * 0.8], P.dip || 0, head);
  if (P.pitch) mouthAt = turn(mouthAt, P.pitch, [P.pitch < 0 ? -len * 0.3 : len * 0.3, cy]);
  B.mouth = [mouthAt[0] + P.x, mouthAt[1] + P.bob];
  at(ctx, head[0], head[1], P.dip, (c) => {
    (L.headFn || nutriaHead)(c, L.r, { fur: L.fur, bite: P.bite, gape: P.gape, eyes: P.eyes, brow: P.brow, look: P.look, chew: L.chew, lw: L.lw, whiskers: L.whiskers });
    if (L.headGear) L.headGear(c, B);
  });
  B.seat = [-len * 0.08, cy - h * 0.55];
  if (L.extra) L.extra(ctx, B);
  ctx.restore();
  return B;
}

// ---------------------------------------------------------------------------------------------------
// The tamers: straw hats, overalls, waders, neckerchiefs
// ---------------------------------------------------------------------------------------------------

// Patched overalls in the player color over a cream shirt. A body hook for folk().
function overalls(col, o = {}) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    const torso = (b) => roundPath(b, [[-w * 0.4, -h], [w * 0.42, -h], [w * 0.56, 2.5], [-w * 0.52, 2.5]], 5);
    paint(c, torso, o.shirt || N.shirt, { outline: false, sd: 2 });
    clipped(c, torso, (cc) => {
      const bib = (b) => roundPath(b, [[-w * 0.36, -h * 0.68], [w * 0.4, -h * 0.68], [w * 0.7, 5], [-w * 0.7, 5]], 2.5);
      paint(cc, bib, col.main, { shade: col.dark, light: col.light, sd: 2.4, lw: 2 });
      limb(cc, [[-w * 0.26, -h * 0.64], [-w * 0.16, -h - 2]], 2.6, col.main, { lw: 1.8 });
      limb(cc, [[w * 0.32, -h * 0.64], [w * 0.24, -h - 2]], 2.6, col.main, { lw: 1.8 });
      dot(cc, -w * 0.25, -h * 0.6, 1.1, GOLD);
      dot(cc, w * 0.31, -h * 0.6, 1.1, GOLD);
      // A patch, sewn on crooked, in a color nobody would pick on purpose.
      at(cc, -w * 0.08, -h * 0.28, 0.22, (pp) => {
        rrect(pp, -2.8, -2.8, 5.6, 5.6, 0.6, o.patch || N.patch, { lw: 1.3, light: false, shade: false });
        for (const s of [-1.8, 0, 1.8]) line(pp, [[s, -3.4], [s, -2.2]], OUTLINE, 0.7);
      });
    });
    paint(c, torso, null);
  };
}

// A neckerchief, knotted at the side. An overBody hook.
function kerchief(color, o = {}) {
  return (c, J) => {
    const h = J.L.bodyH;
    // Low and forward, so the point hangs over the chest and does not hide under the chin.
    at(c, o.x || 0, 0, 0, (k) => {
      rpoly(k, [[-3.5, -h + 2.5], [9.5, -h + 3], [3.6, -h + 12.5]], 1.2, color, { lw: 1.8, sd: 1.2, light: false });
      if (o.dots !== false) for (const [x, y] of [[1.5, -h + 4.8], [6, -h + 5], [3.8, -h + 8]]) dot(k, x, y, 0.6, N.white);
      circle(k, -3, -h + 3.5, 1.9, shade(color, -0.15), { lw: 1.4, light: false, shade: false });
    });
  };
}

// Rubber boots, good for ponds. A boot hook for folk().
function wellie(color) {
  return (c, x, y, near) => {
    const f = near ? color : shade(color, -0.14);
    rpoly(c, [[x - 3, y - 6], [x + 2.4, y - 6], [x + 2.6, y - 2.8], [x + 5.6, y - 2.2], [x + 5.8, y + 0.2], [x - 3.2, y + 0.2]], 1.4, f, { sd: 1.1, ld: 0.8, lw: 2 });
    line(c, [[x - 3, y - 4.6], [x + 2.4, y - 4.6]], shade(f, -0.3), 0.9);
  };
}

// Hair poking out under the back of a hat.
function hairTuft(color) {
  return (c, H) => soft(c, [[-H.r * 0.45, -H.r * 0.45], [-H.r * 1.12, -H.r * 0.12], [-H.r * 1.0, H.r * 0.42], [-H.r * 0.5, H.r * 0.2]], color, { lw: 2 });
}

// A wide straw hat: a flat brim, a round crown, a band, and the weave. Head space.
// o.band: a band color. o.nutria: a small nutria lies on top, chewing a straw it pulled out.
// o.frayed: a ragged brim with a bite out of it.
function strawHat(o = {}) {
  return (c, H) => {
    const r = H.r, bw = r * (o.brim ?? 1.75);
    at(c, 0, 0, o.tilt ?? -0.06, (h) => {
      const brim = (b) => {
        if (!o.frayed) { ellipsePath(b, 0, -r * 0.52, bw, r * 0.34); return; }
        const pts = [];
        for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU, k = i % 2 ? 0.92 : 1.04; pts.push([Math.cos(a) * bw * k, -r * 0.52 + Math.sin(a) * r * 0.34 * k]); }
        pts.splice(4, 2, [bw * 0.3, -r * 0.3], [bw * 0.45, -r * 0.45], [bw * 0.6, -r * 0.28]);
        polyPath(b, pts);
      };
      paint(h, brim, N.straw, { shade: N.strawDark, light: '#f6e2a0', sd: 2, ld: 1.2 });
      clipped(h, brim, (k) => { for (let i = -6; i <= 6; i++) line(k, [[i * bw * 0.15, -r * 0.62], [i * bw * 0.17, -r * 0.2]], alpha(N.strawDark, 0.7), 0.8); });
      const crown = (b) => { b.moveTo(-r * 0.9, -r * 0.55); b.bezierCurveTo(-r * 0.98, -r * 1.6, r * 0.98, -r * 1.6, r * 0.9, -r * 0.55); b.closePath(); };
      paint(h, crown, N.straw, { shade: N.strawDark, light: '#f6e2a0', sd: 2.2, ld: 1.4 });
      clipped(h, crown, (k) => { for (let y = -r * 0.85; y > -r * 1.5; y -= r * 0.2) line(k, [[-r, y], [r, y - 0.5]], alpha(N.strawDark, 0.75), 0.8); });
      paint(h, crown, null);
      rrect(h, -r * 0.88, -r * 0.82, r * 1.76, r * 0.24, 1, o.band || N.band, { lw: 1.6, light: false, sd: 0.8 });
      if (o.frayed) {
        // A hole in the crown, and a tuft of white hair coming out of it.
        ellipse(h, -r * 0.3, -r * 1.18, r * 0.2, r * 0.13, OUTLINE, { outline: false, light: false, shade: false });
        soft(h, [[-r * 0.42, -r * 1.2], [-r * 0.5, -r * 1.5], [-r * 0.28, -r * 1.42], [-r * 0.15, -r * 1.62], [-r * 0.16, -r * 1.2]], HAIR.white, { lw: 1.5, light: false, sd: 0.8 });
      }
      if (o.reed) limb(h, [[-r * 0.7, -r * 0.75], [-r * 1.25, -r * 1.9], [-r * 1.5, -r * 2.15]], 1.6, N.reed, { lw: 1.6, smooth: true });
      if (o.nutria) hatNutria(h, r);
    });
  };
}

// The little nutria that lives on the Swamp Hand's hat, chewing a straw it pulled out of it.
function hatNutria(c, r) {
  const s = r / 11;
  // Its tail hangs down over the back of the brim, the tip in the air.
  taper(c, [[-r * 0.62, -r * 1.46], [-r * 1.2, -r * 1.24], [-r * 1.62, -r * 0.76], [-r * 1.86, -r * 0.18]], 3.8 * s, 1.3, N.tail, { lw: 1.6 });
  // A size bigger than it was: it is the star, and it knows it.
  at(c, 0, -r * 1.3, 0, (q) => {
    soft(q, [[-r * 0.9, -r * 0.04], [-r * 0.8, -r * 0.65], [-r * 0.1, -r * 0.78], [r * 0.4, -r * 0.5], [r * 0.36, -r * 0.06], [-r * 0.3, r * 0.04]], N.fur, { lw: 1.8, sd: 1.6, ld: 0.8 });
    ellipse(q, r * 0.4, -r * 0.06, 2 * s, 1.4 * s, N.paw, { lw: 1.4, light: false, shade: false });
    at(q, r * 0.42, -r * 0.48, 0.16, (k) => nutriaHead(k, r * 0.52, {
      eyes: 'smug', lw: 1.7,
      // A straw it pulled out of the hat, sticking out of its mouth like a toothpick.
      chew: (cc, m) => limb(cc, [[m[0] - 1.5, m[1] + 0.2], [m[0] + r * 0.62, m[1] - r * 0.12]], 3.4, N.straw, { lw: 1.4 }),
    }));
  }, 1.24);
}

// ---------------------------------------------------------------------------------------------------
// Swamp Hand (conscript): a straw hat, patched overalls, and a pond net on a long pole
// ---------------------------------------------------------------------------------------------------

// The pond net, in grip space: up the pole is -y. The bag hangs the way gravity says, so it
// needs the angle the pole is held at (grip plus lean).
function pondNet(c, J) {
  const g = (J.P.nearGrip || 0) + (J.P.lean || 0);
  limb(c, [[0, 12], [0, -34]], 4, N.woodPale, { light: true });
  const C = [0, -41], gv = [Math.sin(g), Math.cos(g)], pv = [gv[1], -gv[0]];
  const T = [C[0] + gv[0] * 15 + pv[0] * 2, C[1] + gv[1] * 15 + pv[1] * 2];
  const pt = (a, b) => [C[0] + gv[0] * a + pv[0] * b, C[1] + gv[1] * a + pv[1] * b];
  const bag = (b) => smoothPath(b, [pt(0, 6), pt(6, 6.5), T, pt(6, -5.5), pt(0, -6), pt(-2, 0)]);
  paint(c, bag, alpha(N.white, 0.35), { shade: false, light: false, outline: false });
  mesh(c, bag, C[0] - 20, C[1] - 20, C[0] + 20, C[1] + 20, 3.2, alpha(N.cream, 0.95), 0.8);
  paint(c, bag, null, { lw: 1.6 });
  hoop(c, C[0], C[1], 6, 6, 3.4, N.wood, 0, 1.6);
}

function swampHandLook(col) {
  return {
    headR: 11, skin: SKIN.peach, hair: HAIR.brown,
    tunic: N.shirt, sleeve: N.shirt, body: overalls(col), trousers: col.main, boot: wellie(N.rubber),
    hairBack: hairTuft(HAIR.brown), overBody: kerchief(N.kerchief, { x: -5.5 }),
    hat: strawHat({ nutria: true }), nearItem: pondNet,
  };
}

const swampHand = {
  w: 112, h: 90,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose;
    if (p.anim === 'attack') {
      // Up over the head, then down with a scoop, as if the enemy were a very large frog.
      pose = chopPose(t, { restGrip: 0.16, backGrip: -0.9, hitGrip: 1.55 });
      pose.slide = Math.max(0, pose._k) * 9 - Math.max(0, -pose._k) * 6;
    } else if (p.anim === 'walk') {
      pose = walkPose(t);
      pose.nearHand = [12, -6 - pose._s * 0.6];
      pose.nearGrip = 0.2 + pose._s * 0.06;
    } else {
      pose = idlePose(t);
      pose.nearHand = [12, -6];
      pose.nearGrip = 0.16;
      pose.farHand = [-4, -3];
    }
    folk(ctx, swampHandLook(p.color), pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// Mud Slinger (archer): a big wooden spoon, a bucket of mud on the belt, and goggles
// ---------------------------------------------------------------------------------------------------

// A floppy canvas hat with swimming goggles pushed up onto the crown: amber lenses on a strap
// that goes round the hat. Head space.
function goggleHat(c, H) {
  const r = H.r;
  const hat = (b) => { b.moveTo(-r * 1.45, -r * 0.28); b.quadraticCurveTo(-r * 1.05, -r * 0.62, -r * 0.84, -r * 0.7); b.bezierCurveTo(-r * 0.92, -r * 1.6, r * 0.92, -r * 1.6, r * 0.86, -r * 0.7); b.quadraticCurveTo(r * 1.12, -r * 0.62, r * 1.5, -r * 0.34); b.quadraticCurveTo(0, -r * 0.6, -r * 1.45, -r * 0.28); b.closePath(); };
  paint(c, hat, N.canvas, { shade: shade(N.canvas, -0.12), light: tintOf(N.canvas), sd: 1.4, ld: 1.2 });
  clipped(c, hat, (k) => { k.fillStyle = N.felt; k.fillRect(-r * 1.2, -r * 0.86, r * 2.4, r * 0.2); });
  paint(c, hat, null);
  // A splat of mud on the crown. It was a good shot. It was not meant for the hat.
  blob(c, -r * 0.42, -r * 1.16, r * 0.24, r * 0.17, N.mud, { seed: 5, lumps: 6, wobble: 0.3, lw: 1.4, light: false, sd: 1 });
  // The goggles, up on the crown and tipped back: a strap round the hat, two amber lenses.
  line(c, [[-r * 0.86, -r * 0.95], [-r * 0.2, -r * 1.3], [r * 0.5, -r * 1.42], [r * 0.86, -r * 1.2]], '#5a4a40', 2.2, { smooth: true });
  at(c, r * 0.3, -r * 1.36, -0.35, (g) => {
    for (const [x, s2] of [[-r * 0.2, 1], [r * 0.3, 0.86]]) {
      ellipse(g, x, 0, r * 0.25 * s2, r * 0.2 * s2, '#c9d3de', { lw: 1.6, light: false, sd: 0.8 });
      ellipse(g, x, 0, r * 0.15 * s2, r * 0.11 * s2, '#e8a032', { outline: false, light: false, shade: false });
    }
  });
}

// A held item drawn a size smaller (or bigger), from the hand.
const sized = (fn, s) => (s === 1 ? fn : (c, J) => at(c, 0, 0, 0, (k) => fn(k, J), s));

// The ladle, in grip space: a long handle in the hand, a deep bowl at the top, and a big wet
// ball of mud heaped in it, slopping over the rim.
function mudSpoon(loaded) {
  return (c) => {
    limb(c, [[0, 8], [0, -30]], 4, N.woodPale, { light: true });
    const bowl = (b) => { b.moveTo(-7.4, -37); b.arc(0, -37, 7.4, Math.PI, 0, true); b.closePath(); };
    if (loaded) {
      // The mud, heaped up over the rim, wet and shining, and drips running down the outside.
      blob(c, 0.4, -42, 6.8, 6.4, N.mudGoo, { seed: 7, lumps: 8, wobble: 0.14, shade: N.mudGooDark, light: false, sd: 2.2, lw: 2 });
      line(c, [[-4.2, -42], [-3.4, -45], [-1, -46.6]], alpha('#ffffff', 0.75), 1.5, { smooth: true });
      dot(c, 2.6, -45.4, 0.9, alpha('#ffffff', 0.7));
    }
    paint(c, bowl, N.woodPale, { shade: N.wood, light: tintOf(N.woodPale), sd: 2 });
    line(c, [[-5.5, -36], [5.5, -36]], N.wood, 1.1);
    if (loaded) for (const [x, l, s2] of [[6.2, 7, 1], [-6.6, 4.5, -1]]) soft(c, [[x - s2 * 1.8, -37.4], [x + s2 * 1.6, -37.6], [x + s2 * 1.9, -37 + l * 0.6], [x + s2 * 1.2, -37 + l], [x + s2 * 0.3, -37 + l * 0.6]], N.mudGoo, { lw: 1.6, light: false, sd: 0.8 });
    else ellipse(c, 0, -37.5, 5, 1.4, N.mudWet, { outline: false, light: false, shade: false });
  };
}

function mudLook(col, loaded, far = false, ladle = 1) {
  return {
    headR: 11, skin: SKIN.tan, hair: HAIR.black, tunic: col.main, tunicShade: col.dark, tunicLight: col.light,
    trousers: N.mudDark, boot: wellie(N.rubberDark), belt: N.band, buckle: null, trim: col.dark,
    hairBack: hairTuft(HAIR.black), hat: goggleHat,
    // While he winds up, the far hand has the ladle, up behind his head, so no arm crosses his face.
    nearItem: far ? null : sized(mudSpoon(loaded), ladle), farItem: far ? sized(mudSpoon(loaded), ladle) : null,
    head: null,
    beard: (c, H) => blob(c, H.r * 0.15, H.r * 0.5, H.r * 0.2, H.r * 0.14, N.mud, { seed: 9, lumps: 5, wobble: 0.3, outline: false, light: false, shade: false }),
    // The bucket of mud hangs on the back hip, slopping over, where the near arm cannot hide it.
    back: (c) => at(c, -8.5, -6, 0.12, (k) => {
      line(k, [[-5, -3], [0, -9], [5, -3]], ROPE, 1.4, { smooth: true });
      rpoly(k, [[-5.6, -5], [5.6, -5], [4.6, 6.5], [-4.6, 6.5]], 1.4, '#8f9aa6', { lw: 2, sd: 1.6 });
      line(k, [[-5.2, -0.5], [5.2, -0.5]], '#6c7784', 1.1);
      soft(k, [[-6.5, -4.5], [-3, -7.5], [2, -8], [6.6, -5], [5, -2.5], [4.6, 1.5], [3.4, -2.6], [-4, -3]], N.mud, { lw: 1.6, sd: 1, light: false });
      dot(k, -1, -6.4, 0.8, alpha('#ffffff', 0.7));
    }),
    overBody: (c, J) => {
      // Splats on the shirt.
      const h = J.L.bodyH;
      blob(c, -3, -h * 0.72, 1.8, 1.4, N.mud, { seed: 2, lumps: 5, wobble: 0.3, outline: false, light: false, shade: false });
      blob(c, 4, -h * 0.5, 1.4, 1.1, N.mud, { seed: 4, lumps: 5, wobble: 0.3, outline: false, light: false, shade: false });
    },
  };
}

const mudSlinger = {
  w: 104, h: 90,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, grip, loaded = true, far = false;
    if (p.anim === 'attack') {
      pose = throwPose(t);
      const k = pose._k;
      // The ladle goes right back over the hat, hand up behind it, out of his face, then flicks
      // forward. It slides back through the hand at both ends of the swing, to stay in the box.
      far = k < -0.2;
      grip = k < 0 ? lerp(0.05, -1.05, -k) : lerp(0.05, 1.3, k);
      pose.slide = Math.abs(k) * 10;
      loaded = t < 0.5 || t > 0.9;
      if (far) {
        pose.farHand = [lerp(0, -7, -k), lerp(-8, -28, -k)];
        pose.farGrip = grip;
        pose.nearHand = [7, -7];
      } else pose.nearHand = k < 0 ? [11, -8] : [lerp(11, 14, k), lerp(-8, -10, k)];
    } else if (p.anim === 'walk') {
      pose = walkPose(t);
      pose.nearHand = [11, -8 - pose._s * 0.6];
      grip = 0.06 + pose._s * 0.06;
    } else {
      // Bouncing the mud in the ladle, high over the hat, waiting.
      pose = idlePose(t);
      pose.nearHand = [11, -8 - Math.max(0, wave(t)) * 2];
      grip = 0.06;
      pose.eyes = 'happy';
    }
    pose.nearGrip = grip;
    folk(ctx, mudLook(p.color, loaded, far), pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// Head Tamer (veteran): a burly old tamer with an oar, and a calm nutria worn like a scarf.
// The nutria is chewing the end of his beard. He has stopped asking it not to.
// ---------------------------------------------------------------------------------------------------

// The oar, in grip space: held near the middle, the blade up. Something has had a nibble at it.
function oar(c) {
  limb(c, [[0, 20], [0, -24]], 4.2, N.woodPale, { light: true });
  circle(c, 0, 21.5, 2.2, N.woodPale, { lw: 1.8, light: false, sd: 0.8 });
  const blade = (b) => roundPath(b, [[-1.6, -22, 1], [1.6, -22, 1], [4.8, -30, 2], [4.6, -37, 1], [2.6, -38.5, 1.2], [2.8, -40.5, 1.2], [4.5, -42, 1], [4.2, -46, 3], [0, -49, 3], [-4.2, -46, 3], [-4.8, -30, 2]], 2);
  paint(c, blade, N.woodPale, { shade: N.wood, sd: 2, ld: 1 });
  line(c, [[0, -26], [0, -46]], shade(N.woodPale, -0.25), 1);
}

function whiteBeard(c, H) {
  const r = H.r;
  soft(c, [[-r * 0.35, r * 0.15], [r * 0.4, r * 0.32], [r * 1.0, r * 0.24], [r * 1.05, r * 0.7], [r * 0.7, r * 1.25], [r * 0.3, r * 1.5], [-r * 0.1, r * 1.1], [-r * 0.45, r * 0.6]], HAIR.white, { sd: 2, ld: 1, lw: 2.2 });
  soft(c, [[r * 0.35, r * 0.28], [r * 0.85, r * 0.2], [r * 1.15, r * 0.36], [r * 0.85, r * 0.48], [r * 0.45, r * 0.45]], HAIR.white, { sd: 1, light: false, lw: 1.8 });
  // Bushy white brows.
  soft(c, [[r * 0.05, -r * 0.3], [r * 0.4, -r * 0.48], [r * 0.6, -r * 0.3], [r * 0.3, -r * 0.2]], HAIR.white, { lw: 1.5, light: false, sd: 0.6 });
}

function headTamerLook(col, k) {
  return {
    headR: 12, bodyW: 22, bodyH: 19, legLen: 10, legW: 6.4, armLen: 15, armW: 6.2,
    skin: SKIN.tan, hair: HAIR.white, tunic: col.main, tunicShade: col.dark, tunicLight: col.light,
    pattern: { kind: 'stripes', color: alpha(col.light, 0.45), size: 1.6 },
    trousers: N.rubber, boot: wellie(N.rubberDark), belt: N.band, buckle: GOLD,
    hairBack: hairTuft(HAIR.white), beard: whiteBeard, hat: strawHat({ frayed: true, band: col.dark, brim: 1.7 }),
    nearItem: oar,
    // The nutria's back end and tail hang down behind his shoulder.
    back: (c, J) => {
      const h = J.L.bodyH;
      taper(c, [[-8, -h + 3], [-13, -h + 9], [-12, -h + 18], [-15, -4]], 4.2, 2, N.tail, { sd: 1 });
      ellipse(c, -9, -h + 2, 7, 5.6, shade(N.fur, -0.08), { sd: 1.6, light: false });
      webFoot(c, -15, -h + 8, 4, N.paw, 1.8);
    },
    // Its middle lies across his shoulders, round behind his neck, and down the front of his
    // near shoulder to his chest.
    overBody: (c, J) => {
      const h = J.L.bodyH;
      soft(c, [[-12, -h + 3], [-9, -h - 3], [0, -h - 4.5], [9, -h - 3], [14, -h + 2], [15.5, -h + 8], [10, -h + 9], [7, -h + 3], [2, -h + 3], [-6, -h + 5]], N.fur, { sd: 2, ld: 1.2 });
      line(c, [[-4, -h - 2.2], [-6, -h + 0.6]], shade(N.fur, -0.3), 1);
      line(c, [[2, -h - 2.6], [0.5, -h + 0.2]], shade(N.fur, -0.3), 1);
    },
    // Its head rests on his chest, under his beard, in front of everything. Eyes shut. It has the
    // end of his beard in its teeth.
    front: (c, J) => {
      const h = J.L.bodyH, lift = Math.min(0, k) * 1.2;
      ellipse(c, 11, -h + 12, 2.6, 1.8, N.paw, { lw: 1.6, light: false, shade: false });
      at(c, 13, -h + 8.5 + lift, 0.12, (hh) => nutriaHead(hh, 7.2, {
        eyes: k > 0.3 ? 'open' : 'shut', lw: 2, brow: k > 0.3 ? -1 : 0,
        // A white tuft of his beard, pulled down into its mouth.
        chew: (cc, m) => {
          taper(cc, [[m[0] - 1, m[1] - 0.5], [m[0] + 3.5, m[1] + 2.5], [m[0] + 2.5, m[1] + 6.5], [m[0] + 4.5, m[1] + 8.5]], 4.2, 1.2, HAIR.white, { lw: 1.4, sd: 0.6 });
          taper(cc, [[m[0] - 1, m[1] - 0.5], [m[0] - 0.5, m[1] + 3.5], [m[0] - 2.5, m[1] + 6]], 3.2, 1, HAIR.white, { lw: 1.4, sd: 0.6 });
        },
      }));
    },
  };
}

const headTamer = {
  w: 124, h: 100,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, k = 0;
    if (p.anim === 'attack') {
      // The oar goes up behind the hat, blade high, then comes down in front at knee height.
      pose = chopPose(t, { restGrip: 0.1, backGrip: -0.62, hitGrip: 1.82 });
      k = pose._k;
      pose.slide = k < 0 ? -k * 3 - 6 : k * 8 - 6 * (1 - k);
      pose.nearHand = k < 0 ? [lerp(11, -2, -k), lerp(-3, -21, -k)] : [lerp(11, 13, k), lerp(-3, -6, k)];
    } else if (p.anim === 'walk') {
      // The knob of the oar rests just off the ground, the way a walking stick would.
      pose = walkPose(t, { stride: 4.2, bounce: 1.4, swing: 3.6 });
      pose.nearHand = [11, -3 - pose._s * 0.5];
      pose.nearGrip = 0.08 + pose._s * 0.04;
      pose.slide = -9;
    } else {
      pose = idlePose(t, { breath: 0.9 });
      pose.nearHand = [11, -2.5];
      pose.nearGrip = 0.06;
      pose.farHand = [-4, -2];
      pose.eyes = 'happy';
      pose.slide = -9.5;
    }
    at(ctx, 0, 0, 0, (c) => folk(c, headTamerLook(p.color, k), pose), 1.08);
  },
};

// ---------------------------------------------------------------------------------------------------
// Bog Witch (mage): a pointed hat of reeds and moss, a staff with a glowing cattail, and a frog
// ---------------------------------------------------------------------------------------------------

// A frog, sitting. x, y is its bottom. s scales it. o.tongue: 0..1, out to catch a fly.
function frog(c, x, y, s = 1, o = {}) {
  at(c, x, y, 0, (f) => {
    ellipse(f, -2.5, -1.5, 3, 2, N.frogDark, { lw: 1.8, light: false, sd: 0.8 });
    ellipse(f, 0, -4.2, 5.4, 3.8, N.frog, { sd: 1.4, ld: 0.8, lw: 2 });
    for (const [ex, er] of [[-1.6, 2.1], [2.6, 1.9]]) {
      circle(f, ex, -7.4, er, N.frog, { lw: 1.8, light: false, sd: 0.8 });
      dot(f, ex + 0.3, -7.4, er * 0.5, OUTLINE);
      dot(f, ex, -7.9, er * 0.18, '#ffffff');
    }
    line(f, [[1.5, -3.2], [3.6, -2.8], [5, -3.8]], OUTLINE, 1.1, { smooth: true });
    ellipse(f, 3.5, -0.8, 2, 1.2, N.frogDark, { lw: 1.5, light: false, shade: false });
    if (o.tongue > 0) {
      const len = o.tongue * 10;
      line(f, [[4.6, -3.4], [4.6 + len, -5 - len * 0.2]], '#e8737a', 1.6);
      dot(f, 4.6 + len, -5 - len * 0.2, 1.4, '#e8737a');
    }
  }, s);
}

// The hat: a tall cone of dried reeds, pale as straw, with a fat floppy tip folded over behind,
// a band in the player color, a brim of moss, and a frog. A size bigger than her head, like
// every good witch's hat. Head space.
function witchHat(col, o = {}) {
  return (c, H) => at(c, 0, -1.5, 0, (k) => {
    const r = H.r * 1.2;
    const cone = (b) => { b.moveTo(-r * 0.9, -r * 0.6); b.quadraticCurveTo(-r * 0.42, -r * 1.3, -r * 0.34, -r * 2.12); b.lineTo(r * 0.1, -r * 2.2); b.quadraticCurveTo(r * 0.3, -r * 1.3, r * 0.92, -r * 0.6); b.closePath(); };
    const tip = (b) => { b.moveTo(-r * 0.36, -r * 2.08); b.lineTo(r * 0.12, -r * 2.2); b.bezierCurveTo(r * 0.12, -r * 2.78, -r * 0.92, -r * 2.62, -r * 1.06, -r * 1.56); b.quadraticCurveTo(-r * 0.66, -r * 1.86, -r * 0.36, -r * 2.08); b.closePath(); };
    const reeds = (kk, x0, x1) => { for (let i = -5; i <= 5; i++) line(kk, [[i * r * 0.2, -r * 0.5], [i * r * 0.05 - r * 0.14, -r * 2.1]], i % 2 ? N.reedHatDark : N.reedHatLight, 1); };
    paint(k, cone, N.reedHat, { shade: N.reedHatDark, light: N.reedHatLight, sd: 2.6, ld: 1.4 });
    clipped(k, cone, (kk) => {
      reeds(kk);
      // The band, in the player color, round the bottom of the cone.
      kk.fillStyle = col.main; kk.fillRect(-r * 1.2, -r * 1.3, r * 2.4, r * 0.4);
      kk.fillStyle = col.light; kk.fillRect(-r * 1.2, -r * 1.26, r * 2.4, r * 0.07);
      line(kk, [[-r * 1.2, -r * 1.3], [r * 1.2, -r * 1.3]], OUTLINE, 1.3);
      line(kk, [[-r * 1.2, -r * 0.9], [r * 1.2, -r * 0.9]], OUTLINE, 1.3);
    });
    paint(k, cone, null);
    // The tip has given up and flopped over backward. It is folded, not broken: it was like that
    // when she found it.
    paint(k, tip, N.reedHat, { shade: N.reedHatDark, light: N.reedHatLight, sd: 2, ld: 1.2 });
    paint(k, tip, null);
    line(k, [[-r * 0.3, -r * 2.12], [r * 0.06, -r * 2.2]], N.reedHatDark, 1.2);
    // The brim: moss, raised clear of her eyes, dripping at the back and at the front tip.
    soft(k, [[-r * 1.5, -r * 0.48], [-r * 0.8, -r * 0.86], [r * 0.6, -r * 0.88], [r * 1.55, -r * 0.56], [r * 0.9, -r * 0.42], [r * 0.3, -r * 0.3], [-r * 0.2, -r * 0.42], [-r * 0.9, -r * 0.26]], N.moss, { shade: N.mossDark, light: '#a6c45a', sd: 1.8 });
    for (const [x, y, l] of [[-r * 1.2, -r * 0.36, 4.5], [-r * 0.85, -r * 0.3, 3], [r * 1.38, -r * 0.54, 3.5]]) limb(k, [[x, y], [x - 0.4, y + l]], 2.6, N.moss, { lw: 1.4 });
    // A cattail tucked in the band.
    limb(k, [[r * 0.32, -r * 1.1], [r * 0.82, -r * 1.95]], 2.6, N.reed, { lw: 1.4 });
    at(k, r * 0.8, -r * 1.92, 0.5, (kk) => rrect(kk, -1.8, -4.6, 3.6, 7, 1.8, N.cattail, { lw: 1.4, light: false, sd: 0.8 }));
    frog(k, -r * 1.18, -r * 0.72, 0.72, { tongue: o.tongue || 0 });
  });
}

// The staff, in grip space: a crooked stick with a cattail on top that glows like a lamp.
function cattailStaff(power) {
  return (c) => {
    limb(c, [[0, 12], [0.6, -8], [-0.6, -22], [0, -33]], 4.2, N.stick, { smooth: true, light: true });
    reedBlade(c, 0.5, -30, 12, 6, N.reed);
    reedBlade(c, -0.5, -30, 10, -5, N.reedDark);
    // It glows even at rest, warm gold, like a lamp left on for someone.
    glow(c, 0, -40, 9 + power * 5, '#ffd760', 0.5 + power * 0.3);
    rrect(c, -3.3, -47, 6.6, 14, 3.3, mix2(N.cattail, '#f0b840', 0.35 + power * 0.6), { lw: 2, sd: 1.4, ld: 0.8, light: '#ffe9a0' });
    line(c, [[0, -47], [0, -52]], N.reedDark, 1.3);
    if (power > 0.5) for (const [x, y] of [[-6, -46], [6, -38], [4, -52]]) sparkle(c, x, y, 2 + power * 2.5, N.firefly);
  };
}

// A blend of two colors, for a cattail that warms up. Rounded to tenths, so the color memo stays small.
const mix2 = (a, b, t) => mix(a, b, Math.round(clamp(t) * 10) / 10);
const tintOf = (c) => shade(c, 0.3);

// A long robe in the player color, down to the boots, with a hem of moss. A body hook.
function robe(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH, hem = J.L.legLen - 3.5;
    const build = (b) => roundPath(b, [[-w * 0.4, -h, 5], [w * 0.42, -h, 5], [w * 0.72, hem, 2], [-w * 0.72, hem, 2]], 5);
    paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 3 });
    clipped(c, build, (k) => {
      line(k, [[w * 0.1, -h * 0.4], [w * 0.2, hem]], col.dark, 1.2);
      line(k, [[-w * 0.3, -h * 0.2], [-w * 0.4, hem]], col.dark, 1.2);
      k.fillStyle = N.moss;
      k.beginPath(); k.moveTo(-w, hem + 2); k.lineTo(-w, hem - 2.4);
      for (let i = 0; i <= 8; i++) { const x = -w + (i / 8) * w * 2; k.quadraticCurveTo(x - w / 8, hem - 5.5 + (i % 2) * 2, x, hem - 2.4); }
      k.lineTo(w, hem + 2); k.closePath(); k.fill();
    });
    paint(c, build, null);
    // A shawl of moss over the shoulders, and a shell on a string.
    soft(c, [[-w * 0.46, -h + 1], [0, -h - 1.5], [w * 0.48, -h + 1], [w * 0.2, -h + 6], [-w * 0.2, -h + 6.5]], N.moss, { shade: N.mossDark, sd: 1.4, light: false, lw: 2 });
    circle(c, w * 0.08, -h + 8, 1.8, '#f2d6c4', { lw: 1.3, light: false, sd: 0.6 });
  };
}

function witchLook(col, power, tongue) {
  return {
    headR: 11, skin: SKIN.peach, hair: HAIR.grey, tunic: col.main, sleeve: col.main, trousers: N.mudDark,
    boot: wellie(N.mudDark), body: robe(col),
    hairBack: (c, H) => soft(c, [[-H.r * 0.4, -H.r * 0.5], [-H.r * 1.25, -H.r * 0.1], [-H.r * 1.3, H.r * 1.0], [-H.r * 0.8, H.r * 1.3], [-H.r * 0.4, H.r * 0.4]], HAIR.grey, { lw: 2 }),
    hat: witchHat(col, { tongue }), nearItem: cattailStaff(power),
  };
}

const bogWitch = {
  w: 120, h: 104,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, power = 0, tongue = 0;
    if (p.anim === 'attack') {
      // A big wave of the staff: up and back over the hat, then swept out toward the enemy.
      const k = strike(t);
      pose = { ...idlePose(0), lean: k * 0.12, squash: k < 0 ? -k * 0.04 : -k * 0.03, brow: k < -0.3 ? -0.8 : 0 };
      pose.nearHand = k < 0 ? [lerp(11, -1, -k), lerp(-6, -26, -k)] : [lerp(11, 15, k), lerp(-6, -12, k)];
      pose.nearGrip = k < 0 ? lerp(0.05, -0.7, -k) : lerp(0.05, 0.7, k);
      // Up and back, the butt of the staff slides up through the hand, out of her face.
      pose.slide = k < 0 ? k * 10 : 0;
      pose.farHand = k < 0 ? [-6, lerp(-3, -12, -k)] : [lerp(-6, 4, k), -6];
      pose.mouth = k > 0.3 ? 'open' : k < -0.3 ? 'o' : 'smile';
      pose.eyes = k > 0.3 ? 'happy' : 'open';
      power = Math.max(0, k);
      tongue = t >= 0.5 && t < 0.75 ? 1 : 0;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 3.6, bounce: 1.2 });
      pose.nearHand = [11, -6 - pose._s * 0.5];
      pose.nearGrip = 0.04 + pose._s * 0.05;
      power = 0.35;
    } else {
      pose = idlePose(t);
      pose.nearHand = [11, -6];
      pose.nearGrip = 0.04;
      pose.farHand = [-3, -5];
      pose.eyes = 'happy';
      power = 0.3 + Math.max(0, wave(t)) * 0.1;
    }
    folk(ctx, witchLook(p.color, power, tongue), pose);
    // Fireflies, let out of the cattail when she waves it: they stream out of it in an arc,
    // up and over and down onto whoever she pointed at.
    if (p.anim === 'attack' && t >= 0.5 && t < 0.95) {
      const u = (t - 0.5) / 0.45, g = pose.nearGrip, hip = [0, -10 + (pose.bob || 0)], d = 40 + (pose.slide || 0);
      const top = [pose.nearHand[0] + Math.sin(g) * d, pose.nearHand[1] - Math.cos(g) * d];
      const ln = pose.lean || 0, cx = hip[0] + top[0] * Math.cos(ln) - top[1] * Math.sin(ln), cy = hip[1] + top[0] * Math.sin(ln) + top[1] * Math.cos(ln);
      const P1 = [cx + 9, cy - 15], P2 = [Math.min(cx + 13, 52), cy + 16];
      for (let i = 0; i < 6; i++) {
        const tau = 0.2 + i * 0.15 + u * 0.22;
        if (tau > 1) continue;
        const v = 1 - tau, j = (i % 2 ? 2.2 : -2.2) * Math.min(1, tau * 3);
        const x = v * v * cx + 2 * v * tau * P1[0] + tau * tau * P2[0] + j * 0.6, y = v * v * cy + 2 * v * tau * P1[1] + tau * tau * P2[1] + j;
        glow(ctx, x, y, 4.5, N.firefly, 0.6);
        circle(ctx, x, y, 1.7, '#f6f25a', { lw: 0.8, line: '#8a7a22', light: false, shade: false });
      }
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Wrangler: a lean tamer who throws a round net, with a coil of rope on the shoulder
// ---------------------------------------------------------------------------------------------------

// A straw cowboy hat: a pinched crown with a band in the player color, and a deep brim that
// curls up at both ends. The brim is thick enough to show its straw at 1x. Head space.
function cowboyHat(col) {
  return (c, H) => {
    const r = H.r;
    const crown = (b) => { b.moveTo(-r * 0.78, -r * 0.62); b.lineTo(-r * 0.72, -r * 1.42); b.quadraticCurveTo(-r * 0.3, -r * 1.66, 0, -r * 1.42); b.quadraticCurveTo(r * 0.3, -r * 1.66, r * 0.74, -r * 1.42); b.lineTo(r * 0.82, -r * 0.62); b.closePath(); };
    paint(c, crown, N.straw, { shade: N.strawDark, light: '#f6e2a0', sd: 2.2 });
    clipped(c, crown, (k) => { for (let y = -r * 1.2; y > -r * 1.7; y -= r * 0.2) line(k, [[-r, y], [r, y]], alpha(N.strawDark, 0.7), 0.8); });
    paint(c, crown, null);
    rrect(c, -r * 0.78, -r * 1.3, r * 1.6, r * 0.38, 1, col.main, { shade: col.dark, light: false, lw: 1.6, sd: 0.8 });
    const brim = (b) => smoothPath(b, [
      [-r * 1.66, -r * 1.06], [-r * 1.3, -r * 0.5], [-r * 0.5, -r * 0.3], [r * 0.5, -r * 0.3], [r * 1.32, -r * 0.5], [r * 1.7, -r * 1.08],
      [r * 1.25, -r * 0.84], [r * 0.4, -r * 0.92], [-r * 0.4, -r * 0.92], [-r * 1.22, -r * 0.82],
    ]);
    paint(c, brim, N.straw, { shade: N.strawDark, light: '#f6e2a0', sd: 1.4, ld: 1 });
    clipped(c, brim, (k) => { for (let i = -7; i <= 7; i++) line(k, [[i * r * 0.22, -r * 1.0], [i * r * 0.24, -r * 0.25]], alpha(N.strawDark, 0.55), 0.8); });
    paint(c, brim, null, { lw: 2 });
  };
}

// The net, gathered up and hanging from the hand on a short rope, with lead weights at the hem
// and a carrot tied in the middle for bait. Drawn in body space at the hand. swing turns it
// round the hand: 0 hangs down, PI points straight up.
function netBundle(c, hand, lean, swing = 0, rope = 0) {
  at(c, hand[0], hand[1], -lean + swing, (k) => {
    if (rope) line(k, [[0, 0], [0, rope + 1]], ROPE, 1.6);
    k.translate(0, rope);
    const bag = (b) => smoothPath(b, [[-1.5, -1], [1.5, -1], [5.6, 8], [3, 12.5], [-4, 12.5], [-6, 8]]);
    paint(k, bag, alpha(N.white, 0.3), { shade: false, light: false, outline: false });
    carrot(k, 0.5, 10, 6.5, Math.PI * 0.92, { lw: 1.4, leaves: true, leafLen: 0.6 });
    mesh(k, bag, -10, -4, 10, 18, 3.2, alpha(N.cream, 0.95), 0.8);
    paint(k, bag, null, { lw: 1.6 });
    for (const x of [-4.2, -1.4, 1.4, 4.2]) circle(k, x, 12 + Math.abs(x) * -0.2, 1.3, '#8f9aa6', { lw: 1.2, light: false, shade: false });
  });
}

// The net, thrown: a wide open circle flying out, weights round the rim, the rope back to the hand.
function netOpen(c, cx, cy, open, hand) {
  line(c, [hand, [cx - 2, cy]], ROPE, 1.6);
  const rx = 6 + open * 11, ry = 2.5 + open * 4.5;
  const disc = (b) => ellipsePath(b, cx, cy, rx, ry, -0.25);
  paint(c, disc, alpha(N.white, 0.28), { shade: false, light: false, outline: false });
  mesh(c, disc, cx - 20, cy - 12, cx + 20, cy + 12, 3.2, alpha(N.cream, 0.95), 0.8);
  paint(c, disc, null, { lw: 1.6 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, x = cx + Math.cos(a) * rx * Math.cos(-0.25) - Math.sin(a) * ry * Math.sin(-0.25), y = cy + Math.cos(a) * rx * Math.sin(-0.25) + Math.sin(a) * ry * Math.cos(-0.25);
    circle(c, x, y, 1.3, '#8f9aa6', { lw: 1.2, light: false, shade: false });
  }
}

// A poncho in the player color, wider than he is, with a zigzag and a fringe. An overBody hook.
function poncho(col) {
  return (c, J) => {
    const h = J.L.bodyH, w = J.L.bodyW;
    const hem = 1.5;
    const build = (b) => roundPath(b, [[-w * 0.34, -h - 0.5, 3], [w * 0.38, -h - 0.5, 3], [w * 0.84, hem, 2], [-w * 0.8, hem, 2]], 2.5);
    paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    clipped(c, build, (k) => {
      const y = -h * 0.3, zz = [];
      for (let i = 0; i <= 8; i++) zz.push([-w + i * w * 0.25, y + (i % 2 ? -2 : 1.2)]);
      line(k, zz, col.light, 2.2);
      line(k, [[-w, hem - 2.2], [w, hem - 2.2]], col.dark, 1.4);
    });
    paint(c, build, null);
    for (let i = 0; i <= 7; i++) { const x = lerp(-w * 0.76, w * 0.8, i / 7); line(c, [[x, hem + 0.4], [x + 0.3, hem + 3]], col.dark, 1.3); }
  };
}

function wranglerLook(col, o) {
  return {
    headR: 10.5, bodyW: 15, bodyH: 17, legLen: 12, legW: 4.8, armLen: 14, armW: 4.6,
    skin: SKIN.brown, hair: HAIR.black, tunic: N.shirt, sleeve: col.main, tunicShade: shade(N.shirt, -0.12),
    trousers: '#6a5a4a', boot: wellie(N.felt), belt: N.band, buckle: GOLD,
    hairBack: hairTuft(HAIR.black), hat: cowboyHat(col),
    // A coil of rope over the far shoulder: the back of it shows behind, the front across the chest.
    // While he swings the net round his head, the net is behind him too.
    back: (c, J) => {
      const h = J.L.bodyH;
      for (let i = 0; i < 2; i++) hoop(c, -11 + i * 2.2, -h + 7 + i * 1.4, 5.4, 7.2, 4, shade(ROPE, -i * 0.1), 0.35, 1.6);
      if (o.held && o.overhead) netBundle(c, J.P.farHand, J.P.lean || 0, o.swing, 9);
    },
    overBody: (c, J) => {
      const h = J.L.bodyH;
      poncho(col)(c, J);
      kerchief(N.kerchief)(c, J);
      limb(c, [[-6, -h + 1], [1, -h * 0.55], [7.5, -h * 0.18]], 3.6, ROPE, { smooth: true, lw: 1.5 });
    },
    front: (c, J) => {
      if (o.held && !o.overhead) netBundle(c, J.P.nearHand, J.P.lean || 0, o.swing || 0);
      if (o.thrown) netOpen(c, o.thrown[0], o.thrown[1], o.thrown[2], J.P.nearHand);
    },
  };
}

const wrangler = {
  w: 110, h: 92,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, held = true, thrown = null, swing = 0, overhead = false;
    if (p.anim === 'attack') {
      pose = throwPose(t);
      const k = pose._k;
      // Round and round over the head, then out it goes. The hand goes back and up behind the
      // hat, out of his face, and the net spins round above it on its rope.
      // The far hand does the swinging, behind his head, so his face stays clear; the near hand
      // takes the rope for the throw.
      if (k < -0.15) {
        overhead = true;
        pose.farHand = [lerp(-5, -7, -k), lerp(-8, -26, -k)];
        pose.nearHand = [7, -9];
        swing = Math.PI + Math.sin(-k * 7) * 0.7;
      }
      if (t < 0.12 || t >= 0.875) pose.nearHand = [8.5, -9];
      if (t >= 0.5 && t < 0.875) {
        // Out it flies, well clear of his nose, opens wide, and drops on whoever was there.
        held = false;
        const keys = [[0.5, 30, -20, 0.75], [0.625, 35, -11, 1], [0.75, 31, -3, 0.8], [0.875, 24, 0, 0.4]];
        let i = 0;
        while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
        const a = keys[i], b = keys[i + 1], u = clamp((t - a[0]) / (b[0] - a[0]));
        thrown = [lerp(a[1], b[1], u), lerp(a[2], b[2], u), lerp(a[3], b[3], u)];
        if (t >= 0.7) pose.nearHand = [lerp(14, 6, clamp((t - 0.7) / 0.175)), -8];
      }
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 5.2, lift: 3.6 });
      pose.nearHand = [8.5, -9 - pose._s * 0.8];
    } else {
      pose = idlePose(t);
      // Swinging the net a little, the way some people jingle keys.
      pose.nearHand = [8.5 + wave(t) * 1.2, -9];
      pose.mouth = 'flat';
      pose.look = 0.6;
    }
    folk(ctx, wranglerLook(p.color, { held, thrown, swing, overhead }), pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// Nutria Rider (cavalry): a small tamer on a very large nutria, steering it with a carrot on a stick
// ---------------------------------------------------------------------------------------------------

// The carrot rod, in grip space. The carrot hangs from the end, so it needs the grip angle.
function carrotRod(g, swing) {
  return (c) => {
    limb(c, [[0, 4], [0.5, -20], [2, -36]], 3.8, N.stick, { smooth: true, lw: 1.8 });
    const tip = [2, -36], gv = [Math.sin(g + swing), Math.cos(g + swing)];
    const end = [tip[0] + gv[0] * 13, tip[1] + gv[1] * 13];
    line(c, [tip, end], N.white, 1);
    at(c, end[0], end[1], -g, (k) => carrot(k, 0, 12, 12, 0, { lw: 1.6 }));
  };
}

function riderLook(col, rod) {
  return {
    // Pale and ginger, so his face stands out against all that brown fur. His waders are long:
    // the boot hangs down the nutria's side, below the saddle cloth.
    headR: 11, skin: SKIN.pale, hair: HAIR.ginger, tunic: col.main, tunicShade: col.dark, tunicLight: col.light,
    legLen: 27, trousers: N.rubber, boot: wellie(N.rubberDark), belt: N.band, trim: col.dark,
    hairBack: (c, H) => { for (const [x, y] of [[-0.88, 0.1], [-0.72, 0.5]]) circle(c, H.r * x, H.r * y, 2.8, HAIR.ginger, { lw: 1.6, light: false }); },
    hat: strawHat({ band: col.main, brim: 1.6 }), overBody: kerchief(N.kerchief), nearItem: rod,
  };
}

// A saddle cloth in the player color with a fringe, and a little saddle on it.
function nutriaSaddle(col, o = {}) {
  return (ctx, B) => {
    const { len, h, cy } = B, w = o.w ?? len * 0.5, x = -len * 0.08 - w / 2 + (o.x || 0), y = cy - h * 0.55, dh = o.h ?? h * 0.72;
    const build = (b) => roundPath(b, [[x, y + 1, 3], [x + w, y - 1, 3], [x + w + 2, y + dh, 2], [x - 1, y + dh + 1, 2]], 3);
    paint(ctx, build, col.main, { shade: col.dark, light: col.light, sd: 2.6 });
    clipped(ctx, build, (c) => { c.fillStyle = col.light; c.fillRect(x - 3, y + dh - 3.4, w + 8, 1.8); });
    paint(ctx, build, null);
    for (let i = 0; i <= 6; i++) line(ctx, [[x + i * (w + 2) / 6, y + dh + 0.5], [x + i * (w + 2) / 6 + 0.4, y + dh + 3.2]], col.dark, 1.2);
    if (o.saddle !== false) rpoly(ctx, [[x + w * 0.2, y - 1], [x + w * 0.82, y - 2], [x + w * 0.9, y - 6], [x + w * 0.66, y - 3.6], [x + w * 0.3, y - 3.4], [x + w * 0.12, y - 6.5]], 2, N.felt, { lw: 2, sd: 1.2 });
  };
}

const nutriaRider = {
  w: 122, h: 100,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const bp = critterPose(p, { gait: 'bound', steps: 2, stride: 8, lift: 4, bounce: 5, rock: 0.06, reach: 7, tailLift: 7 });
    const k = p.anim === 'attack' ? strike(t) : 0;
    // It is always looking at the carrot.
    bp.eyes = 'open';
    bp.look = 0.8;
    bp.dip = (bp.dip || 0) - 0.12;
    if (k > 0) { bp.gape = 1.5; bp.look = 0; }
    // The rider sits on the saddle, in the rig's own space, so the two bound along together.
    // When it bites he whips the carrot up and back out of reach, as he always does.
    const rider = (c, B) => {
      const pose = { ...idlePose(p.anim === 'idle' ? t : 0), lean: k * 0.12 };
      pose.hip = [0, 0];
      pose.seated = true;
      pose.nearHand = k > 0 ? [lerp(8, 11.5, k), lerp(-5, -10, k)] : [8, -5];
      pose.nearGrip = k > 0 ? lerp(1.05, 0.55, k) : 1.05 - k * 0.1;
      pose.farHand = [6, -3];
      pose.mouth = k > 0.3 ? 'open' : 'smile';
      pose.eyes = k > 0.3 ? 'happy' : 'open';
      if (p.anim === 'walk') pose.bob = Math.sin(t * TAU * 4) * 0.8;
      const swing = p.anim === 'walk' ? Math.sin(t * TAU * 2) * 0.25 : p.anim === 'attack' ? (k < 0 ? -k * 0.3 : k * 0.5) : wave(t) * 0.08;
      const look = riderLook(col, carrotRod(pose.nearGrip + (bp.pitch || 0) + pose.lean, swing));
      at(c, B.seat[0] + 3, B.seat[1] + 1.5, 0, (cc) => folk(cc, look, pose), 0.8);
    };
    critter(ctx, { len: 48, h: 28, leg: 10, r: 11, legW: 5.4, tail: 30, tailW: 5.6, tailUp: 4, cloth: nutriaSaddle(col, { x: -4 }), extra: rider }, bp);
  },
};

// ---------------------------------------------------------------------------------------------------
// Gnaw Gang (ram): three nutria in matching jerseys who only chew buildings
// ---------------------------------------------------------------------------------------------------

// A knitted rugby jersey in the player color: the body itself between two seams, so its top
// edge is the curve of the back. Two pale hoops go round the middle. A cloth hook.
function jersey(col) {
  return (ctx, B) => {
    const { len, h, cy } = B;
    const x0 = -len * 0.34, x1 = len * 0.24, y0 = cy - h, y1 = cy + h;
    const knit = (b) => { b.moveTo(x0 + 1.5, y0); b.quadraticCurveTo(x0 - 3, cy, x0 + 1.5, y1); b.lineTo(x1, y1); b.quadraticCurveTo(x1 + 4.5, cy, x1, y0); b.closePath(); };
    clipped(ctx, B.body, (c) => {
      paint(c, knit, col.main, { shade: col.dark, light: col.light, sd: h * 0.16, ld: 1.4, outline: false });
      clipped(c, knit, (k) => {
        for (const u of [0.36, 0.62]) {
          const x = lerp(x0, x1, u);
          line(k, [[x + 1.2, y0], [x - 1.4, cy], [x + 1.2, y1]], col.light, 2.6, { smooth: true });
        }
      });
      paint(c, knit, null, { lw: 2 });
    });
    paint(ctx, B.body, null);
  };
}

const gnawGang = {
  w: 136, h: 84,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, atk = p.anim === 'attack', walk = p.anim === 'walk';
    // A pile of three on a slant, faces fanned out like a totem pole: the far one up the bank and
    // reared up, the middle one level, the near one down low, nose to the ground. All three face
    // the enemy, each with clear air in front of its mouth, so they can all chew the same wall
    // at three heights at once. Each has its own offset in time, so they scurry out of step.
    const crew = [
      { x: 6, y: -25, off: 0, s: 1.2, tilt: -0.16, head: -0.08, far: 0.14 },
      { x: -4, y: -12.5, off: 0.66, s: 1.26, tilt: -0.05, head: 0.02, far: 0.07 },
      { x: -14, y: 0, off: 0.33, s: 1.3, tilt: 0.06, head: 0.16, far: 0 },
    ];
    const mouths = [];
    for (const m of crew) {
      const tt = (t + m.off) % 1;
      let pose;
      if (walk) {
        pose = critterPose({ anim: 'walk', t: tt }, { steps: 2, stride: 5, lift: 4, bounce: 1.8 });
        pose.pitch = m.tilt * 0.4;
      } else if (atk) {
        // Gnawing: a rear back, then the head goes in, and goes in, and goes in.
        const k = strike(t), chomp = Math.sin((t + m.off) * TAU * 6);
        pose = { x: k < 0 ? k * 4 : k * 5, pitch: m.tilt + (k < 0 ? k * 0.1 : 0.03), bite: k > 0 ? 0.45 + 0.55 * Math.abs(chomp) : 0, dip: k < 0 ? k * 0.35 : 0.12 + chomp * 0.12, brow: 1, eyes: 'open', push: Math.max(0, k), reach: k < 0 ? -k * 0.3 : 0 };
      } else {
        pose = critterPose({ anim: 'idle', t: tt });
        pose.pitch = m.tilt;
      }
      pose.dip = (pose.dip || 0) + m.head;
      at(ctx, m.x, m.y, 0, (c) => {
        const B = critter(c, {
          len: 32, h: 20, leg: 7, r: 8.8, legW: 4.2, tail: 16, tailW: 4.2, tailUp: 7,
          fur: shade(N.fur, -m.far), cloth: jersey(col),
        }, pose);
        mouths.push([m.x + B.mouth[0] * m.s, m.y + B.mouth[1] * m.s]);
      }, m.s);
    }
    // Wood chips, flying off whatever they are chewing: out of every mouth, forward, and up and
    // back over their heads.
    if (atk && t >= 0.5 && t < 0.95) {
      const u = (t - 0.5) / 0.45;
      mouths.forEach((mo, j) => {
        for (let i = 0; i < 4; i++) {
          const s = j * 4 + i, a = -0.15 - (i / 3) * 1.95 + (hash(s) - 0.5) * 0.3, d = 5 + u * (13 + hash(s + 9) * 9) * (i === 3 ? 1.5 : 1);
          const x = clamp(mo[0] + 3 + Math.cos(a) * d, -60, 62), y = Math.max(-68, mo[1] - 2 + Math.sin(a) * d * 1.1 + u * u * 7);
          chip(ctx, x, y, 2 + hash(s + 3) * 0.7, u * 7 + s);
        }
      });
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Turnip Tosser (catapult): a bent willow branch on a little raft on wheels, flinging turnips.
// A tamer pulls the rope. A nutria sits in the crate and eats the ammunition.
// ---------------------------------------------------------------------------------------------------

// The willow arm: a springy branch from the pivot, pale bark, leaves trailing, a basket on the
// end. bow bends it: hauled down hard, it bows like a fishing rod with a big one on.
function willowArm(ctx, px, py, ang, len, loaded, bow = 0.12) {
  const pts = [];
  // Walk out along the branch, turning as we go: the foot of it stands up straighter than the
  // line to the tip, and the tip droops below it. The tip ends up where a straight arm would.
  let x = px, y = py;
  pts.push([x, y]);
  for (let i = 1; i <= 6; i++) { const u = (i - 0.5) / 6, a = ang + bow * (1 - 2 * u); x += Math.sin(a) * len / 6; y -= Math.cos(a) * len / 6; pts.push([x, y]); }
  limb(ctx, pts, 7, N.willow, { smooth: true, light: true });
  for (const [u, d] of [[0.34, 1], [0.55, -1], [0.72, 1]]) {
    const q = pts[Math.round(u * 6)];
    taper(ctx, [q, [q[0] + d * 4, q[1] + 5], [q[0] + d * 2.5, q[1] + 14]], 4.4, 0.8, N.reed, { lw: 1.5 });
  }
  const tip = pts[6];
  at(ctx, tip[0], tip[1], ang - bow, (c) => {
    if (loaded) turnip(c, 0, -5, 5.6, { lw: 1.8 });
    paint(c, (b) => { b.moveTo(-7.5, -3); b.quadraticCurveTo(-7.5, 5.5, 0, 5.5); b.quadraticCurveTo(7.5, 5.5, 7.5, -3); b.closePath(); }, N.straw, { shade: N.strawDark, sd: 1.6 });
    for (const x of [-3.5, 0, 3.5]) line(c, [[x, -2.5], [x * 0.8, 4.5]], N.strawDark, 0.9);
  });
  // Rope lashings at the pivot.
  circle(ctx, px, py, 4, ROPE, { sd: 1, lw: 2 });
  line(ctx, [[px - 2.8, py - 1.8], [px + 2.8, py + 1.8]], shade(ROPE, -0.3), 1.1);
  return pts;
}

function turnipCrew(ctx, x, p, col) {
  const t = p.t || 0;
  let pose;
  if (p.anim === 'walk') { pose = walkPose(t, { swing: 0, lean: 0.24 }); pose.nearHand = [11, -9]; pose.farHand = [10, -10]; }
  else if (p.anim === 'attack' && t < 0.5) {
    // Hauling on the rope: leaning right back, heels dug in, teeth gritted.
    const k = strike(t);
    pose = { ...idlePose(0), lean: k * 0.32, squash: -k * 0.04, nearFoot: [3.5 - k * 4, 0], farFoot: [-3 + k * 1.5, 0], nearHand: [lerp(10, 5, -k), lerp(-12, -10, -k)], farHand: [lerp(8, 3, -k), lerp(-12, -9, -k)], brow: 1, mouth: 'grit' };
  } else if (p.anim === 'attack' && t < 0.8) pose = { ...idlePose(0), nearHand: [5, -24], farHand: [-4, -23], eyes: 'happy', mouth: 'grin', bob: -3 };
  else { pose = idlePose(p.anim === 'idle' ? t : 0); pose.nearHand = [7, -7]; pose.farHand = [-4, -4]; }
  const look = swampHandLook(col);
  look.hat = strawHat({ band: col.dark });
  look.nearItem = null;
  at(ctx, x, 0, 0, (c) => folk(c, look, pose), 0.7);
  return pose;
}

const turnipTosser = {
  w: 128, h: 100,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, walk = p.anim === 'walk', atk = p.anim === 'attack';
    const spin = walk ? t * TAU : 0;
    // The arm rests cocked up and back. The tamer hauls it right down to the rim of the crate,
    // bowing it, and lets go: it snaps upright at 0.5.
    const REST = -0.8, DOWN = -1.38, HIT = 0.3;
    let ang = REST + (p.anim === 'idle' ? wave(t) * 0.015 : 0), haul = 0;
    if (atk) {
      if (t < 0.42) { haul = ease(clamp((t - 0.08) / 0.3)); ang = lerp(REST, DOWN, haul); }
      else if (t < 0.5) { haul = 1 - (t - 0.42) / 0.08; ang = lerp(HIT, DOWN, haul); }
      else if (t < 0.62) ang = HIT - Math.sin(((t - 0.5) / 0.12) * Math.PI) * 0.18;
      else ang = lerp(HIT, REST, ease((t - 0.62) / 0.38));
    }
    const loaded = !atk || t < 0.5;
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 0.9 : 0;
    const px = 10, py = -48, armLen = 34;

    wheel(ctx, -26, -11, 10, spin + 0.4, { wood: shade(N.wood, -0.2), rim: shade(N.woodDark, -0.2) });
    wheel(ctx, 24, -11, 10, spin + 0.4, { wood: shade(N.wood, -0.2), rim: shade(N.woodDark, -0.2) });
    ctx.save();
    ctx.translate(0, bob);
    // The raft: a row of logs, ends on, lashed together in two places, and a plank to stand on.
    for (let i = 0; i < 9; i++) {
      const x = -40 + i * 9.5;
      circle(ctx, x, -23, 5.4, N.stickLight, { lw: 2, light: false, sd: 1.2, shade: N.stick });
      hoop(ctx, x, -23, 2.4, 2.4, 0.6, shade(N.stickLight, -0.25));
    }
    for (const x of [-26, 19]) for (const d of [-1.6, 0, 1.6]) line(ctx, [[x + d, -28.5], [x + d + 0.4, -17.5]], ROPE, 1.3);
    beam(ctx, -46, -31, 42, -31, 4.6, N.woodPale, { grain: true });
    // The trigger rope, from the arm back behind the crate to the tamer's hands. Taut while he
    // hauls; gone slack once he lets go.
    const armPts = (() => { const a = ang + 0.06; return [px + Math.sin(a) * armLen * 0.55, py - Math.cos(a) * armLen * 0.55]; })();
    if (!atk || t < 0.5) limb(ctx, [armPts, [-30, -40], [-44, -27]], 2.6, ROPE, { lw: 1.4 });
    else limb(ctx, [[-44, -27], [-36, -30], [-30, -33]], 2.6, ROPE, { lw: 1.4, smooth: true });
    // The crate of turnips at the back, and the nutria in it, eating the ammunition. It ducks
    // when the basket comes down. It does not stop eating.
    const crate = (b) => rrectPath(b, -43, -45, 22, 13, 1.5);
    for (const [x, y] of [[-26, -46], [-22.5, -47.5]]) turnip(ctx, x, y, 3.6, { lw: 1.6 });
    const duck = haul * 6;
    at(ctx, -36, -45 + duck, 0, (c) => {
      soft(c, [[-6, 2], [-5, -6], [0, -9], [5, -5], [4, 2]], N.fur, { sd: 1.6, lw: 2 });
      at(c, 2, -9, -0.15, (h) => nutriaHead(h, 6.2, { eyes: haul > 0.5 ? 'shut' : 'smug', lw: 2, chew: (cc, m) => turnip(cc, m[0] + 2.5, m[1] + 1.5, 3.4, { lw: 1.4, leaves: false }) }));
    });
    planks(ctx, crate, -43, -45, -21, -32, N.woodPale, { across: true, step: 4.4, knots: 2, sd: 2 });
    // The mast and the sail, in the player color, at the front. It is a raft. Rafts have sails.
    limb(ctx, [[38, -31], [38, -79]], 3.6, N.stickDark);
    const sail = (b) => { b.moveTo(40, -76); b.quadraticCurveTo(52, -60, 60, -37); b.quadraticCurveTo(50, -36, 40, -35); b.closePath(); };
    paint(ctx, sail, col.main, { shade: col.dark, light: col.light, sd: 3 });
    clipped(ctx, sail, (c) => { rrect(c, 43, -52, 6, 6, 0.6, col.light, { lw: 1.2, light: false, shade: false }); line(c, [[40, -56], [56, -50]], col.dark, 1.1); });
    paint(ctx, sail, null);
    flag(ctx, 39, -80, 11, 7, col.main, walk ? t * 2 : t, { shape: 'pennant', dark: col.dark, light: col.light, amp: 1.4 });
    // The A-frame of crossed sticks, and the willow arm on it.
    limb(ctx, [[-2, -33], [px, py + 1]], 4.4, N.stickDark);
    limb(ctx, [[22, -33], [px, py + 1]], 4.4, N.stick);
    willowArm(ctx, px, py, ang, armLen, loaded, 0.08 + haul * 0.45);
    ctx.restore();
    turnipCrew(ctx, -43.5, p, col);
    wheel(ctx, -24, -10, 11, spin);
    wheel(ctx, 26, -10, 11, spin);
  },
};

// ---------------------------------------------------------------------------------------------------
// Mama Nutria: very large, in a bonnet and apron, with pups riding on her back
// ---------------------------------------------------------------------------------------------------

// A pup's head and shoulders, peeking up from its mother's back. Head r is r.
function pupPeek(c, x, y, r, o = {}) {
  at(c, x, y, o.rot || 0, (k) => {
    ellipse(k, -r * 0.4, r * 0.85, r * 0.95, r * 0.6, N.fawn, { sd: 1, light: false, lw: 2 });
    if (o.paws) for (const px of [-r * 0.1, r * 0.6]) ellipse(k, px, o.paws === 'up' ? -r * 0.2 : r * 1.15, 1.9, 1.4, N.paw, { lw: 1.4, light: false, shade: false });
    nutriaHead(k, r, { fur: N.fawn, eyes: o.eyes || 'open', bite: o.bite || 0, lw: 2, chew: o.chew });
  });
}

// The bonnet: a cap in the player color over the back of the head, a frill round the front,
// and strings tied in a bow under the chin. Head space.
function bonnet(col) {
  return (c, B) => {
    const r = B.L.r;
    const cap = (b) => { b.moveTo(r * 0.08, -r * 1.02); b.bezierCurveTo(-r * 0.55, -r * 1.5, -r * 1.42, -r * 1.05, -r * 1.3, r * 0.12); b.quadraticCurveTo(-r * 1.0, r * 0.5, -r * 0.48, r * 0.4); b.quadraticCurveTo(-r * 0.62, -r * 0.42, r * 0.08, -r * 1.02); b.closePath(); };
    paint(c, cap, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    motif(c, cap, 'dots', alpha(col.light, 0.8), 4.2, { x0: -r * 1.6, x1: r, y0: -r * 1.7, y1: r });
    paint(c, cap, null);
    // The frill: a soft white band round the face, with a wavy edge.
    limb(c, [[r * 0.16, -r * 1.04], [-r * 0.3, -r * 0.62], [-r * 0.5, -r * 0.1], [-r * 0.46, r * 0.42]], r * 0.3, N.white, { smooth: true, lw: 1.8 });
    for (const [x, y] of [[r * 0.02, -r * 0.92], [-r * 0.28, -r * 0.6], [-r * 0.42, -r * 0.2], [-r * 0.44, r * 0.2]]) line(c, [[x, y], [x + r * 0.12, y + r * 0.04]], shade(N.white, -0.25), 1);
    // The strings, and the bow under the chin.
    limb(c, [[-r * 0.4, r * 0.42], [-r * 0.05, r * 0.82], [r * 0.25, r * 0.95]], 1.6, col.light, { smooth: true, lw: 1.3 });
    ellipse(c, r * 0.12, r * 0.98, r * 0.24, r * 0.15, col.main, { lw: 1.5, light: false, sd: 0.6, rot: -0.3 });
    ellipse(c, r * 0.42, r * 0.98, r * 0.22, r * 0.14, col.main, { lw: 1.5, light: false, sd: 0.6, rot: 0.3 });
    circle(c, r * 0.27, r * 0.98, r * 0.09, col.dark, { lw: 1.2, light: false, shade: false });
  };
}

// The apron: a bib in the player color that hangs from her neck down her chest, tied round her
// middle with a bow on her back, a frill at her belly, and a pocket with a carrot in it for later.
function apron(col) {
  return (ctx, B) => {
    const { len, h, cy } = B;
    const bib = (b) => roundPath(b, [[len * 0.1, cy - h * 0.6, 3], [len * 0.7, cy - h * 0.6, 3], [len * 0.7, cy + h * 0.42, 3], [len * 0.0, cy + h * 0.46, 4], [-len * 0.02, cy + h * 0.02, 4]], 4);
    // The strings, round her middle and over her back to the bow.
    limb(ctx, [[len * 0.02, cy + h * 0.06], [-len * 0.06, cy - h * 0.26], [-len * 0.1, cy - h * 0.6]], 2.8, col.light, { smooth: true, lw: 1.4 });
    clipped(ctx, B.body, (c) => {
      paint(c, bib, col.main, { shade: col.dark, light: col.light, sd: 3 });
      clipped(c, bib, (k) => { k.fillStyle = col.light; k.fillRect(-len, cy - h * 0.1, len * 2, 2); });
      paint(c, bib, null, { lw: 2.2 });
    });
    paint(ctx, B.body, null);
    // The frill, at her belly.
    limb(ctx, [[len * 0.0, cy + h * 0.44], [len * 0.22, cy + h * 0.5], [len * 0.44, cy + h * 0.4]], 4.2, N.white, { smooth: true, lw: 1.8 });
    for (let i = 0; i < 6; i++) { const u = i / 5, x = lerp(len * 0.02, len * 0.42, u), y = cy + h * (0.46 + Math.sin(u * Math.PI) * 0.04); line(ctx, [[x, y], [x + 0.6, y + 1.8]], shade(N.white, -0.25), 1); }
    // A bow on her back, where the strings are tied.
    for (const a of [-0.6, 0.5]) ellipse(ctx, -len * 0.1 + Math.sin(a) * 4.4, cy - h * 0.6 - 1, 4, 2.4, col.light, { lw: 1.6, light: false, sd: 0.8, rot: a });
    circle(ctx, -len * 0.1, cy - h * 0.6 - 1, 1.8, col.main, { lw: 1.3, light: false, shade: false });
    // The pocket, and a big carrot in it, for later.
    carrot(ctx, len * 0.12, cy + h * 0.3, 15, -0.18, { lw: 1.7, fat: 0.36 });
    rrect(ctx, len * 0.03, cy + h * 0.04, len * 0.2, h * 0.3, 2, col.light, { lw: 1.6, light: false, sd: 1, shade: shade(col.light, -0.15) });
  };
}

const mamaNutria = {
  w: 124, h: 96,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, atk = p.anim === 'attack';
    const bp = critterPose(p, { stride: 6, lift: 4, bounce: 1.6, reach: 5, idleEyes: 'happy' });
    const k = bp._k || 0;
    // Her head held up, proud, so the bib on her chest shows under her chin.
    const L = { len: 56, h: 33, leg: 8, r: 15.5, legW: 5.8, tail: 26, tailW: 6.4, tailUp: 2, hx: 0.47, hy: -0.32, whiskers: 0.8, cloth: apron(col), headGear: bonnet(col) };
    // The pups on her back: one waving, one chewing the bonnet's ribbon. They bounce when she bites.
    const hop = atk && t >= 0.5 && t < 0.75 ? -4 : 0;
    L.extra = (c, B) => {
      const y = B.cy - B.h * 0.5, r = B.L.r;
      const back = [B.head[0] - r * 1.2, B.head[1]];
      const pup2 = [-B.len * 0.1, y - 5 + hop * 0.7];
      // The ribbon from the back of the bonnet to the pup's mouth.
      limb(c, [back, [back[0] - 4, back[1] - 1], [pup2[0] + 9, pup2[1] + 6.5]], 3.2, col.light, { smooth: true, lw: 1.4 });
      pupPeek(c, -B.len * 0.34, y - 4 + hop, 7, { eyes: atk && k > 0.3 ? 'open' : 'happy', paws: hop ? 'up' : true, rot: -0.1 });
      pupPeek(c, pup2[0], pup2[1], 6.6, { eyes: 'smug', rot: 0.15 });
    };
    at(ctx, -4, 0, 0, (c) => critter(c, L, bp));
  },
};

// ---------------------------------------------------------------------------------------------------
// Capybara: the nutria's much bigger, much calmer cousin. An orange sits on its head. A bird
// sits on the orange. Nobody knows how long they have been there. Nobody is going to ask.
// ---------------------------------------------------------------------------------------------------

function orangeAndBird(c, x, y, r, flap) {
  circle(c, x, y, r, N.orange, { shade: '#e0701a', light: '#ffc27a', sd: r * 0.3, lw: 2 });
  for (let i = 0; i < 5; i++) dot(c, x - r * 0.4 + hash(i) * r * 0.8, y - r * 0.3 + hash(i + 4) * r * 0.7, 0.5, '#e0701a');
  limb(c, [[x, y - r], [x + 0.6, y - r - 2]], 1.4, N.woodDark, { lw: 1.3 });
  soft(c, [[x + 0.5, y - r - 1], [x + 3.5, y - r - 3], [x + 5, y - r - 0.5]], N.leaf, { lw: 1.3, light: false, sd: 0.6 });
  // A little brown bird on top of the orange.
  at(c, x - 1, y - r - 1.5, 0, (b) => {
    ellipse(b, 0, -3, 4.2, 3.2, '#9a7458', { lw: 1.8, sd: 1, light: false });
    circle(b, 3, -5.6, 2.4, '#9a7458', { lw: 1.6, light: false, sd: 0.6 });
    poly(b, [[5, -6.2], [7.4, -5.5], [5, -4.8]], GOLD, { lw: 1.1, light: false, shade: false });
    dot(b, 3.6, -6.1, 0.7, OUTLINE);
    if (flap) { limb(b, [[-1, -4], [-5, -10]], 2, '#7a5a42', { lw: 1.4 }); limb(b, [[0.5, -4.5], [1.5, -11]], 2, '#7a5a42', { lw: 1.4 }); }
    else poly(b, [[-2, -4.2], [-6.4, -2.6], [-2, -1.6]], '#7a5a42', { lw: 1.3, light: false, shade: false });
  });
}

// A knitted blanket in the player color, draped over the capybara's back: it follows the curve
// of the back, hangs down the side with its corners lower than its middle, has a scalloped hem,
// and a tassel on each corner.
function capyBlanket(col) {
  return (ctx, B) => {
    const { len, h, cy } = B, x0 = -len * 0.32, x1 = len * 0.17, mid = cy + h * 0.22, low = cy + h * 0.44;
    const hemAt = (u) => lerp(low, mid, Math.sin(u * Math.PI));
    const drape = (b) => {
      b.moveTo(x0 + 3, cy - h); b.lineTo(x1 - 3, cy - h);
      b.quadraticCurveTo(x1 + 1, cy - h * 0.1, x1 + 3, low);
      const n = 7;
      for (let i = n - 1; i >= 0; i--) {
        const ua = i / n, ub = (i + 1) / n, xa = lerp(x0 - 3, x1 + 3, ua), xb = lerp(x0 - 3, x1 + 3, ub);
        b.quadraticCurveTo((xa + xb) / 2, (hemAt(ua) + hemAt(ub)) / 2 + 3.2, xa, hemAt(ua));
      }
      b.quadraticCurveTo(x0 - 1, cy - h * 0.1, x0 + 3, cy - h);
      b.closePath();
    };
    clipped(ctx, (b) => { B.body(b); b.rect(x0 - 10, cy, x1 - x0 + 20, h); }, (c) => {
      paint(c, drape, col.main, { shade: col.dark, light: col.light, sd: 3 });
      motif(c, drape, 'checks', alpha(col.light, 0.4), 4.5, { x0: x0 - 4, x1: x1 + 4, y0: cy - h, y1: low + 6 });
      // Folds where it hangs.
      clipped(c, drape, (k) => { for (const u of [0.22, 0.78]) { const x = lerp(x0, x1, u); line(k, [[x, cy - h * 0.3], [x + (u - 0.5) * 3, low]], col.dark, 1.4); } });
      paint(c, drape, null, { lw: 2.2 });
    });
    paint(ctx, B.body, null);
    // Tassels at the two bottom corners.
    for (const x of [x0 - 3, x1 + 3]) {
      line(ctx, [[x, low], [x, low + 2]], col.dark, 1.2);
      soft(ctx, [[x - 2, low + 1.6], [x + 2, low + 1.6], [x + 1.4, low + 7], [x - 1.4, low + 7]], col.light, { lw: 1.4, light: false, sd: 0.6 });
    }
  };
}

const capybara = {
  w: 128, h: 100,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, atk = p.anim === 'attack';
    let bp;
    if (p.anim === 'walk') bp = critterPose(p, { stride: 6, lift: 3.2, bounce: 0.9 });
    else if (atk) {
      // It rears up, slowly, front feet off the ground, and then it shoves, the whole of it, with
      // a squash. The eyes do not open any wider. They never do.
      const k = strike(t);
      bp = { x: k < 0 ? k * 4 : k * 12, pitch: k < 0 ? k * 0.15 : 0.03 * k, squash: k > 0 ? k * 0.07 : k * 0.03, dip: k < 0 ? k * 0.12 : k * 0.12, push: Math.max(0, k), bite: 0 };
    } else bp = critterPose(p);
    bp.eyes = 'open';
    const flap = atk && t >= 0.5 && t < 0.75;
    at(ctx, -7, 0, 0, (c) => critter(c, {
      len: 72, h: 40, leg: 10, r: 14.5, legW: 9, tail: 0, shape: 'capy', fur: N.capy, belly: shade(N.capy, 0.15), webbed: false,
      headFn: capyHead, hx: 0.42, hy: -0.22, cloth: capyBlanket(col),
      headGear: (cc) => orangeAndBird(cc, -2, -14.5 - 5.5 - (flap ? 1.5 : 0), 5.8, flap),
    }, bp));
  },
};

// ---------------------------------------------------------------------------------------------------
// Wild Nutria: one small, fast, toothy nutria on all fours, chewing a stick it found somewhere
// ---------------------------------------------------------------------------------------------------

// A bandana in the player color, knotted round the neck, the point hanging under the chin.
// Head space, so the head does not hide it.
function bandana(col) {
  return (c, B) => {
    const r = B.L.r;
    rpoly(c, [[-r * 1.05, r * 0.32], [r * 0.72, r * 0.78], [r * 0.1, r * 1.8], [-r * 0.55, r * 1.2]], 2, col.main, { shade: col.dark, light: col.light, sd: 2, lw: 2 });
    for (const [x, y] of [[-r * 0.2, r * 0.9], [r * 0.25, r * 1.2], [-r * 0.6, r * 0.6]]) dot(c, x, y, 0.9, col.light);
    rpoly(c, [[-r * 1.0, r * 0.35], [-r * 1.55, r * 0.05], [-r * 1.45, r * 0.75]], 1, col.dark, { lw: 1.6, light: false, shade: false });
    circle(c, -r * 1.02, r * 0.38, r * 0.2, col.dark, { lw: 1.4, light: false, shade: false });
  };
}

// A little cape in the player color, tied at the neck and streaming back past its rump. Every
// wild nutria has one. Nobody knows where they get them. A cloth hook.
function cape(col, flap) {
  return (ctx, B) => {
    const { len, h, cy } = B, f = flap * 2.6;
    const nx = len * 0.24, ny = cy - h * 0.44;
    const tx = -len * 0.8, ty = cy - h * 0.8 - f;
    const build = (b) => {
      b.moveTo(nx, ny);
      // Lying on the back, just inside its curve, then lifting off behind the rump.
      b.quadraticCurveTo(-len * 0.1, cy - h * 0.66, -len * 0.4, cy - h * 0.56);
      b.quadraticCurveTo(-len * 0.6, cy - h * 0.52 - f * 0.4, tx, ty);
      // The trailing edge, rippling in the wind of its own speed.
      b.quadraticCurveTo(tx + 3.5, ty + 2.5, tx - 0.5, ty + 5 + f * 0.3);
      b.quadraticCurveTo(tx + 4, ty + 8, tx + 3, ty + 10 + f * 0.5);
      // Down the side, in a soft swag, and back up to the knot.
      b.quadraticCurveTo(-len * 0.3, cy + h * 0.42, nx - 1.5, ny + 4.5);
      b.closePath();
    };
    paint(ctx, build, col.main, { shade: col.dark, light: col.light, sd: 2 });
    clipped(ctx, build, (c) => line(c, [[nx - 3, ny + 2], [-len * 0.26, cy - h * 0.3], [tx + 3, ty + 5]], col.dark, 1.3, { smooth: true }));
    paint(ctx, build, null, { lw: 2 });
    circle(ctx, nx, ny + 0.8, 2, col.dark, { lw: 1.4, light: false, shade: false });
  };
}

const wildNutria = {
  w: 64, h: 58,
  draw(ctx, p) {
    const bp = critterPose(p, { steps: 2, stride: 5, lift: 4, bounce: 1.6, reach: 3, back: 2.2 });
    // A stick it found somewhere, pale and fresh, with a leaf still on it. Held up, like a cigar
    // it is very proud of.
    const stick = (c, m) => {
      if (bp.bite > 0.3) return;
      limb(c, [[m[0] - 3, m[1] + 2.6], [m[0] + 7.5, m[1] - 4.6]], 4, N.woodPale, { lw: 1.4 });
      limb(c, [[m[0] + 3.4, m[1] - 1.8], [m[0] + 6.4, m[1] + 0.2]], 2.8, N.woodPale, { lw: 1.2 });
      at(c, m[0] + 7.2, m[1] - 4.4, 0.6, (k) => soft(k, [[0, 0.5], [-2, -2.8], [0, -6], [2, -2.8]], N.leaf, { lw: 1.3, light: false, sd: 0.6 }));
    };
    const flap = p.anim === 'walk' ? Math.cos((p.t || 0) * TAU * 4) : p.anim === 'attack' ? clamp(strike(p.t || 0)) : wave(p.t || 0) * 0.3;
    at(ctx, -3, 0, 0, (c) => critter(c, { len: 30, h: 18, leg: 6, r: 8, legW: 3.8, tail: 12, tailW: 3.6, tailUp: 5, cloth: cape(p.color, flap), headGear: bandana(p.color), chew: stick }, bp));
  },
};

// ---------------------------------------------------------------------------------------------------
// Pup: all head and teeth, in a bib, chewing the corner of the bib
// ---------------------------------------------------------------------------------------------------

const pupArt = {
  w: 58, h: 54,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    let bp;
    if (p.anim === 'attack') {
      const k = strike(t);
      bp = { x: k < 0 ? k * 2 : k * 2.5, bob: k > 0 ? -k * 4 : 0, pitch: k < 0 ? k * 0.12 : k * 0.08, bite: clamp(k * 1.4, 0, 1), dip: k < 0 ? k * 0.3 : 0, brow: 1, eyes: 'open', plant: false };
    } else if (p.anim === 'walk') {
      // A waddle with a hop in it.
      bp = critterPose(p, { steps: 2, stride: 2, lift: 2, bounce: 2.2 });
    } else bp = { ...critterPose(p), eyes: Math.floor(t * 4) === 2 ? 'shut' : 'happy' };
    // The bib, tied on in head space so it moves with the head, a size up from a doll's. Its
    // corner is pulled up into the mouth, under the teeth, and is being chewed.
    const bib = (ctx2, B) => {
      const r = B.L.r, bite = B.P.bite || 0, d = bite * 3;
      at(ctx2, B.head[0], B.head[1], B.P.dip || 0, (c) => {
        const build = (b) => roundPath(b, [[-9.5, 5.5 + d, 2.5], [10.5, 7.5 + d, 2.5], [9.5, 17.5, 6], [-5.5, 17.5, 6]], 3);
        paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 2.2 });
        clipped(c, build, (k) => { k.fillStyle = col.light; k.fillRect(-11, 7.5 + d, 23, 2); });
        paint(c, build, null, { lw: 2 });
        dot(c, 1, 13, 1.4, N.white);
        if (bite <= 0.3) {
          poly(c, [[4.6, 7.6], [10.4, 7.8], [r * 1.18, r * 0.36], [r * 0.86, r * 0.42]], col.light, { shade: col.main, sd: 1.4, light: false, lw: 1.8 });
          buckTeeth(c, r * 0.98, r * 0.5, r * 0.42, r * 0.5, 1.4);
        }
      });
    };
    at(ctx, -5.7, 0, 0, (c2) => critter(c2, {
      len: 20, h: 14, leg: 3.5, r: 10.5, legW: 3.6, tail: 11, tailW: 3, tailUp: 4, fur: N.pup, belly: shade(N.pup, 0.25),
      hx: 0.42, hy: -0.62, extra: bib, haunch: false,
    }, bp));
  },
};

// ---------------------------------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------------------------------

// A round window in a frame of sticks, lit warm.
function roundWin(c, x, y, r) {
  circle(c, x, y, r + 2, N.stick, { lw: 2, light: false, sd: 1 });
  circle(c, x, y, r, N.lamp, { shade: '#f0a83a', light: false, lw: 1.6, sd: r * 0.4 });
  line(c, [[x - r, y], [x + r, y]], N.stickDark, 1.2);
  line(c, [[x, y - r], [x, y + r]], N.stickDark, 1.2);
}

// Sticks laid over a mud surface, clipped to it, in a steady jumble.
function stickWeave(c, build, x0, y0, x1, y1, seed, n = 40, o = {}) {
  const w0 = o.w ?? 2.6, l0 = o.l ?? 12;
  clipped(c, build, (cc) => {
    for (let i = 0; i < n; i++) {
      const x = lerp(x0, x1, hash(seed + i * 3.1)), y = lerp(y0, y1, hash(seed + i * 5.7)), a = (hash(seed + i * 1.3) - 0.5) * 1.6, l = l0 + hash(seed + i) * l0 * 1.5;
      const fill = (o.fills || [N.stick, N.stickDark, N.stickLight])[i % (o.fills ? o.fills.length : 3)];
      limb(cc, [[x - Math.cos(a) * l / 2, y - Math.sin(a) * l / 2], [x + Math.cos(a) * l / 2, y + Math.sin(a) * l / 2]], w0 + hash(seed + i * 2) * w0 * 0.6, fill, { lw: 1.6, light: w0 > 3.5 });
    }
  });
}

// Hurt mud: holes knocked through, with a pale broken edge round each. Cracks hardly show on mud.
function holes(c, hurt, areas, seed = 1) {
  if (hurt < 0.3) return;
  const n = Math.ceil(hurt * 4);
  for (let i = 0; i < n; i++) {
    const a = areas[i % areas.length];
    const x = a[0] + hash(seed + i * 7) * a[2], y = a[1] + hash(seed + i * 11) * a[3], r = 4.5 + hash(seed + i) * 3;
    blob(c, x, y, r * 1.25, r * 0.95, N.mudLight, { seed: seed + i + 5, lumps: 7, wobble: 0.22, lw: 1.6, light: false, shade: false });
    blob(c, x + r * 0.12, y + r * 0.1, r, r * 0.72, '#2a201c', { seed: seed + i, lumps: 6, wobble: 0.25, lw: 1.6, light: false, shade: false });
  }
}

// A tamer with a mud ball, for lookouts. active (0, 0.5, 1): 1 is the throw, flung as hard as he
// can, the ball well out past the rail; 0.5 is the next ball, held up high over his hat.
function lookout(ctx, x, y, col, active, s = 0.7) {
  const look = swampHandLook(col);
  look.hat = strawHat({ band: col.dark });
  look.nearItem = active > 0.25 ? null : (c) => mudBall(c, 0, -4, 3.6);
  let pose;
  if (active > 0.75) pose = { ...idlePose(0), lean: 0.24, nearHand: [16, -14], farHand: [-8, -8], brow: 1, mouth: 'open' };
  else if (active > 0.25) pose = { ...idlePose(0), lean: -0.1, farHand: [-9, -22], nearHand: [7, -8], brow: 1, mouth: 'grit' };
  else pose = { ...idlePose(0), nearHand: [6, -11], farHand: [-4, -4], mouth: 'smile', look: 1 };
  const J = { hip: null };
  at(ctx, x, y, 0, (c) => { Object.assign(J, folk(c, look, pose)); }, s);
  if (active > 0.75) {
    // Out it goes, with a trail of drips behind it.
    const mx = x + 46 * s, my = y - 36 * s;
    for (const d of [-2.5, 1.5]) line(ctx, [[mx - 8, my + d], [mx - 17, my + d + 2.5]], alpha('#fffdf5', 0.9), 1.6);
    for (const [dx, dy, r] of [[-9, 4, 2], [-15, 7, 1.5], [-20, 9, 1.1]]) circle(ctx, mx + dx, my + dy, r, N.mud, { lw: 1.2, light: false, shade: false });
    mudBall(ctx, mx, my, 6);
  } else if (active > 0.25) {
    // The next one, held up over his hat, ready.
    const hand = [x + pose.farHand[0] * s, y + (pose.farHand[1] - 10.4) * s];
    mudBall(ctx, hand[0] - 2, hand[1] - 7, 6, { seed: 4 });
  }
}

// ---------------------------------------------------------------------------------------------------
// The Big Lodge (keep): a dome of sticks and mud on a pond island, a tarp on the roof where it
// leaked, a crooked chimney, a rowboat tied up, and a lookout who throws mud
// ---------------------------------------------------------------------------------------------------

function bigLodge(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, active = p.active || 0;
  // The pond: a real ring of water round the island, deep across the front, with lily pads on it.
  const pond = (c) => ellipsePath(c, 0, -3, 116, 13);
  paint(ctx, pond, N.pond, { shade: N.pondDark, light: false, sd: 3 });
  clipped(ctx, pond, (c) => { for (const [x, y, w] of [[-84, 3, 14], [-46, 7, 20], [-8, 5, 12], [30, 7, 18], [62, 2, 10]]) line(c, [[x, y], [x + w, y]], N.pondLight, 1.5); });
  // The island.
  soft(ctx, [[-98, -6], [-80, -14], [0, -17], [80, -14], [98, -6], [60, -1], [-60, -1]], N.mud, { shade: N.mudDark, light: N.mudLight, sd: 3 });
  for (const [x, y, r, fl] of [[-100, 2, 6, true], [-72, 4, 5, false], [-30, 4.5, 5.2, false], [16, 5, 4.5, true]]) lilyPad(ctx, x, y, r, { flower: fl });

  // The crooked chimney, behind the dome: mud bricks, leaning, and a tin cap.
  for (let i = 0; i < 6; i++) rrect(ctx, 30 + i * 2.2, -150 - i * 9, 16, 9.5, 2, i % 2 ? N.mudLight : N.mud, { sd: 1.4, ld: 1, lw: 2.2 });
  rpoly(ctx, [[40, -208], [60, -205], [56, -199], [44, -201]], 1.5, N.iron, { lw: 2, sd: 1 });

  // The lodge: a great dome of mud with sticks all over it.
  const dome = (c) => { c.moveTo(-92, -6); c.bezierCurveTo(-100, -100, -50, -170, -4, -170); c.bezierCurveTo(46, -170, 96, -104, 88, -6); c.closePath(); };
  paint(ctx, dome, N.mudDome, { shade: false, light: false, outline: false });
  clipped(ctx, dome, (c) => {
    c.fillStyle = N.mudDark; c.beginPath(); ellipsePath(c, 80, -60, 40, 120); c.fill();
    c.fillStyle = N.mudLight; c.beginPath(); ellipsePath(c, -60, -120, 14, 40, 0.5); c.fill();
  });
  stickWeave(ctx, dome, -92, -170, 88, -6, 11, 30, { w: 4.6, l: 16, fills: [N.stick, N.stickDark, N.stick, N.stickLight] });
  clipped(ctx, dome, (c) => {
    // Mud daubed over the sticks in places.
    for (const [x, y, r, s] of [[-50, -40, 14, 1], [20, -100, 16, 2], [-20, -140, 12, 3], [55, -40, 12, 4], [-70, -95, 10, 5]]) blob(c, x, y, r, r * 0.7, N.mudWet, { seed: s, outline: false, light: false, shade: false });
  });
  paint(ctx, dome, null);
  // Sticks poking out of the dome every which way, rooted in its edge. Nobody trims them.
  const bez = (P, u) => { const v = 1 - u; return [0, 1].map((i) => v * v * v * P[0][i] + 3 * v * v * u * P[1][i] + 3 * v * u * u * P[2][i] + u * u * u * P[3][i]); };
  const sides = [[[-92, -6], [-100, -100], [-50, -170], [-4, -170]], [[-4, -170], [46, -170], [96, -104], [88, -6]]];
  for (const [side, u, tilt, l] of [[0, 0.22, -0.4, 11], [0, 0.45, 0.3, 10], [0, 0.68, -0.3, 12], [0, 0.86, 0.4, 8], [1, 0.3, -0.3, 10], [1, 0.62, 0.35, 12], [1, 0.82, -0.25, 10]]) {
    const P = sides[side], a = bez(P, u), b = bez(P, u + 0.01), tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const tx = (b[0] - a[0]) / tl, ty = (b[1] - a[1]) / tl, nx = ty + tx * tilt, ny = -tx + ty * tilt, nl = Math.hypot(nx, ny);
    limb(ctx, [[a[0] - nx / nl * 6, a[1] - ny / nl * 6], [a[0] + nx / nl * l, a[1] + ny / nl * l]], 2.6, side ? N.stick : N.stickLight, { lw: 1.8 });
  }

  // The tarp where the roof leaked, in the player color, roped down to pegs.
  const tarp = (c) => { c.moveTo(-58, -132); c.bezierCurveTo(-40, -166, 30, -172, 58, -136); c.lineTo(52, -114); c.quadraticCurveTo(30, -120, 18, -108); c.quadraticCurveTo(0, -118, -16, -106); c.quadraticCurveTo(-36, -118, -54, -110); c.closePath(); };
  paint(ctx, tarp, col.main, { shade: col.dark, light: col.light, sd: 5 });
  clipped(ctx, tarp, (c) => {
    line(c, [[-30, -160], [-28, -106]], col.dark, 1.4);
    line(c, [[24, -164], [26, -108]], col.dark, 1.4);
    // A patch on the patch.
    rrect(c, -8, -150, 14, 12, 1, col.light, { lw: 1.4, light: false, shade: false });
  });
  paint(ctx, tarp, null);
  for (const [a, b] of [[[-54, -112], [-74, -70]], [[52, -116], [76, -72]]]) {
    line(ctx, [a, b], ROPE, 1.6);
    limb(ctx, [[b[0], b[1] + 4], [b[0], b[1] - 2]], 2.4, N.woodPale, { lw: 1.6 });
  }

  // Windows, and the door: an arch of sticks, a round-topped door in the player color, a mat.
  roundWin(ctx, -54, -70, 8);
  roundWin(ctx, 48, -78, 7);
  const arch = (c) => { c.moveTo(-26, -8); c.lineTo(-26, -40); c.arc(-2, -40, 24, Math.PI, 0); c.lineTo(22, -8); c.closePath(); };
  paint(ctx, arch, N.mudDark, { sd: 3, light: false });
  for (let i = 0; i <= 8; i++) { const a = Math.PI + (i / 8) * Math.PI; limb(ctx, [[-2 + Math.cos(a) * 20, -40 + Math.sin(a) * 20], [-2 + Math.cos(a) * 28, -40 + Math.sin(a) * 28]], 3, i % 2 ? N.stick : N.stickLight, { lw: 1.6 }); }
  const doorB = (c) => { c.moveTo(-18, -8); c.lineTo(-18, -38); c.arc(-2, -38, 16, Math.PI, 0); c.lineTo(14, -8); c.closePath(); };
  paint(ctx, doorB, col.main, { shade: col.dark, light: col.light, sd: 3 });
  clipped(ctx, doorB, (c) => { for (const x of [-10, -2, 6]) line(c, [[x, -60], [x, -8]], col.dark, 1.2); });
  paint(ctx, doorB, null);
  circle(ctx, 8, -28, 1.8, GOLD, { lw: 1.4, light: false, sd: 0.6 });
  // A knocker shaped like a pair of teeth.
  buckTeeth(ctx, -5, -48, 6, 6, 1.4);
  rrect(ctx, -16, -10, 28, 4, 1.5, N.reed, { lw: 1.6, light: false, sd: 1 });

  // Banners on poles each side of the door.
  banner(ctx, -48, -44, 16, 30, col.main, { foot: 'notch', shade: col.dark, bar: N.stick, emblem: (c, w) => buckTeeth(c, -w * 0.18, -w * 0.1, w * 0.36, w * 0.36, 1.2) });
  banner(ctx, 46, -44, 16, 30, col.main, { foot: 'notch', shade: col.dark, bar: N.stick, emblem: (c, w) => buckTeeth(c, -w * 0.18, -w * 0.1, w * 0.36, w * 0.36, 1.2) });

  // The lookout's perch on top, and the lookout. When the Lodge shoots, he throws mud.
  beam(ctx, -30, -166, 14, -166, 5, N.woodPale);
  for (const x of [-26, -14, -2, 10]) limb(ctx, [[x, -168], [x, -176]], 2, N.stick, { lw: 1.6 });
  lookout(ctx, -10, -168, col, active, 0.72);
  line(ctx, [[-30, -176], [14, -176]], N.stick, 2.4);

  // The rowboat, tied up, in the player color, floating out on the pond. There is a nutria in it,
  // chewing the oar.
  at(ctx, -18, 2.5, 0, (bt) => {
    line(bt, [[66, -12], [76, -8], [82, -6]], ROPE, 1.4, { smooth: true });
    limb(bt, [[64, -8], [64, -22]], 3.4, N.woodDark);
    const hull = (c) => { c.moveTo(72, -12); c.lineTo(112, -14); c.quadraticCurveTo(110, 2, 96, 4); c.lineTo(84, 4); c.quadraticCurveTo(74, 2, 72, -12); c.closePath(); };
    at(bt, 76, -4, Math.atan2(-19, 28) + Math.PI / 2, (c) => rrect(c, -3.2, -2, 6.4, 11, 2.6, N.woodPale, { lw: 1.6, light: false, sd: 0.8 }));
    soft(bt, [[84, -12], [84, -22], [91, -28], [98, -24], [99, -12]], N.fur, { sd: 1.6, lw: 2 });
    at(bt, 96, -29, 0.15, (h) => nutriaHead(h, 6.8, { eyes: 'smug', lw: 2, chew: (c, m) => limb(c, [[m[0] - 26, m[1] + 15], [m[0] + 1, m[1] + 0.5]], 3.4, N.woodPale, { lw: 1.6 }) }));
    paint(bt, hull, col.main, { shade: col.dark, light: col.light, sd: 3 });
    clipped(bt, hull, (c) => { c.fillStyle = N.white; c.fillRect(60, -9, 60, 2); c.fillStyle = alpha(N.pondDark, 0.55); c.fillRect(60, -2, 60, 8); });
    paint(bt, hull, null);
    rrect(bt, 70, -15, 44, 3.6, 1.5, N.woodDark, { light: false, lw: 2 });
    // Where the hull meets the water.
    line(bt, [[70, -2], [76, -1], [82, -2]], N.pondLight, 1.4);
    line(bt, [[104, -2], [110, -1], [115, -2.5]], N.pondLight, 1.4);
  });

  // Reeds and cattails at the water's edge.
  for (const [x, h, l] of [[-106, 34, -0.15], [-100, 44, 0.05], [-94, 30, 0.2], [-110, 26, -0.25]]) cattail(ctx, x, 2, h, l);
  reedBlade(ctx, -88, 2, 24, 6);

  cracks(ctx, hurt, [[-70, -120, 40, 50], [20, -110, 40, 50], [-80, -60, 40, 40], [40, -60, 30, 40]], 13);
  holes(ctx, hurt, [[-70, -100, 20, 30], [30, -100, 24, 30], [-76, -50, 16, 20], [56, -46, 12, 20]], 14);
}

const keepArt = {
  w: 240, h: 260,
  draw(ctx, p) { rising(ctx, p, 226, 214, (c) => bigLodge(c, p), keepArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    smoke(ctx, 52, -212, p.time, 0.4, '#d8d2ca');
    flagpole(ctx, -28, -176, 52, p.color, loop(p.time, 1.3), { w: 22, fh: 13 });
    // A ripple, now and then, where a fish (or a nutria) went under.
    const u = loop(p.time, 3.1);
    if (u < 0.5) { ctx.globalAlpha = 1 - u * 2; ctx.beginPath(); ellipsePath(ctx, -40, 2, 4 + u * 20, 1.5 + u * 4); ctx.lineWidth = 1.2; ctx.strokeStyle = N.pondLight; ctx.stroke(); ctx.globalAlpha = 1; }
    if (p.hurt > 0.4) { smoke(ctx, -40, -120, p.time, p.hurt); smoke(ctx, 30, -90, p.time + 0.7, p.hurt); }
  },
};

// ---------------------------------------------------------------------------------------------------
// Bait Shack (barracks): a shack on stilts, nets out to dry, a bell, and a nutria chewing a stilt
// ---------------------------------------------------------------------------------------------------

function baitShack(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  ellipse(ctx, 0, 0, 52, 6, N.pond, { shade: N.pondDark, light: false, sd: 2 });
  line(ctx, [[-30, 1], [-16, 1]], N.pondLight, 1.2);
  // The stilts and their braces.
  for (const x of [-34, 30]) limb(ctx, [[x, 2], [x, -36]], 4, N.woodDark);
  line(ctx, [[-34, -6], [30, -30]], N.woodDark, 2.2);
  line(ctx, [[-34, -30], [30, -6]], N.woodDark, 2.2);
  for (const x of [-12, 10]) limb(ctx, [[x, 2], [x, -36]], 4, N.wood);
  // The deck.
  beam(ctx, -46, -36, 46, -36, 6, N.woodPale, { grain: true });
  // The shack: weathered planks.
  const walls = (c) => rrectPath(c, -38, -82, 68, 44, 2);
  planks(ctx, walls, -38, -82, 30, -38, N.plank, { step: 7 });
  // The tin roof, in the player color, with ridges.
  const gableB = (c) => polyPath(c, [[-38, -80], [-6, -98], [30, -80]]);
  planks(ctx, gableB, -40, -99, 32, -79, shade(N.plank, -0.1), { step: 6, knots: 0, sd: 2 });
  const roof = (c) => roundPath(c, [[-52, -76, 2], [-6, -108, 3], [44, -78, 2], [40, -68, 2], [-6, -96, 2], [-48, -66, 2]], 2);
  paint(ctx, roof, col.main, { shade: col.dark, light: col.light, sd: 4 });
  clipped(ctx, roof, (c) => { for (let x = -54; x < 48; x += 5) line(c, [[x, -112], [x, -62]], alpha(col.dark, 0.7), 1); });
  paint(ctx, roof, null);
  limb(ctx, [[22, -88], [22, -104]], 3.4, N.iron, { lw: 2 });
  rrect(ctx, 18, -107, 8, 3, 1, shade(N.iron, -0.15), { lw: 1.8, light: false });
  // A patch on the roof, where the hail got in.
  at(ctx, 18, -86, 0.6, (c) => rrect(c, -4, -3, 8, 6, 0.6, '#b9c3cf', { lw: 1.4, light: false, sd: 0.8 }));
  // The door, a window, and a sign with a worm on it, which is what bait is.
  rrect(ctx, 6, -70, 14, 32, 1.5, N.woodDark, { sd: 2 });
  circle(ctx, 17, -54, 1.2, GOLD, { lw: 1.2, light: false, shade: false });
  rrect(ctx, -30, -70, 14, 12, 1, N.glass, { lw: 2, light: false, shade: false });
  line(ctx, [[-23, -70], [-23, -58]], N.woodDark, 1.4);
  rrect(ctx, -19, -90, 26, 10, 2, N.cream, { lw: 1.8, sd: 1 });
  limb(ctx, [[-15, -85], [-11, -87], [-7, -83], [-3, -87], [2, -84]], 2.2, '#e88a8a', { smooth: true, lw: 1.4 });
  // Nets drying on a line off the side, with cork floats.
  limb(ctx, [[-56, 2], [-56, -64]], 2.6, N.woodDark);
  line(ctx, [[-56, -62], [-38, -72]], ROPE, 1.2);
  const net = (c) => smoothPath(c, [[-56, -61], [-38, -71], [-40, -48], [-46, -40], [-54, -44]]);
  paint(ctx, net, alpha(N.white, 0.3), { shade: false, light: false, outline: false });
  mesh(ctx, net, -60, -76, -36, -38, 3.6, alpha(N.cream, 0.95), 0.9);
  paint(ctx, net, null, { lw: 1.6 });
  for (const [x, y] of [[-52, -62], [-46, -66], [-41, -69]]) ellipse(ctx, x, y, 2.4, 1.6, '#d9a85a', { lw: 1.4, light: false, sd: 0.6 });
  // The bell, on a bracket at the corner.
  line(ctx, [[30, -80], [44, -80], [44, -76]], N.woodDark, 2);
  paint(ctx, (c) => { c.moveTo(39.5, -66); c.quadraticCurveTo(39.5, -76, 44, -76); c.quadraticCurveTo(48.5, -76, 48.5, -66); c.closePath(); }, GOLD, { lw: 2, sd: 1.4 });
  dot(ctx, 44, -65, 1.4, N.woodDark);
  // Steps down to the water.
  for (const x of [34, 44]) limb(ctx, [[x, -36], [x + 6, 2]], 2.4, N.woodPale);
  for (let i = 1; i < 5; i++) line(ctx, [[34 + i * 1.2, -36 + i * 7.6], [44 + i * 1.2, -36 + i * 7.6]], N.woodPale, 2.2);
  // A nutria chewing a stilt. The shack has started to lean. Nobody has mentioned it.
  at(ctx, -26, 0, 0, (c) => {
    soft(c, [[-10, -1], [-11, -9], [-4, -14], [2, -11], [3, -2]], N.fur, { sd: 1.6, lw: 2 });
    taper(c, [[-10, -3], [-16, -1], [-20, 1]], 3, 1, N.tail, { lw: 1.6 });
    at(c, 1, -10, 0.1, (h) => nutriaHead(h, 6, { eyes: 'smug', lw: 2, bite: 0.3 }));
  });
  for (const [x, y, r] of [[-17, -14, 0.6], [-14, -18, 2.2], [-21, -16, 1.4]]) chip(ctx, x, y, 1.6, r);
  cracks(ctx, hurt, [[-34, -78, 30, 30], [0, -78, 26, 30], [-30, -100, 40, 16]], 23);
}

const barracksArt = {
  w: 120, h: 130,
  draw(ctx, p) { rising(ctx, p, 108, 108, (c) => baitShack(c, p), barracksArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    smoke(ctx, 22, -108, p.time, 0.35, '#d8d2ca');
    flagpole(ctx, -6, -104, 12, p.color, loop(p.time, 1.2), { w: 14, fh: 8 });
    if (p.hurt > 0.4) smoke(ctx, -16, -70, p.time + 0.5, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Mud Tower (tower): a rickety platform on tall stilts, a slinger with a spoon, and a mud bucket
// on a rope. A nutria rides up in the bucket, every time.
// ---------------------------------------------------------------------------------------------------

function mudTower(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, active = (p.active || 0) > 0.25;
  ellipse(ctx, 0, 0, 34, 5, N.mudWet, { light: false, sd: 1.6 });
  // Four crooked stilts, lashed with rope where they cross.
  for (const [a, b, f] of [[[-28, 2], [-16, -100], N.woodDark], [[26, 2], [16, -100], N.woodDark], [[-18, 2], [-10, -100], N.wood], [[18, 2], [11, -100], N.wood]]) limb(ctx, [a, [lerp(a[0], b[0], 0.5) + 1.5, -50], b], 3.6, f, { smooth: true });
  for (const [y0, y1] of [[-8, -40], [-46, -78]]) {
    line(ctx, [[-25, y0], [16, y1]], N.wood, 2.4);
    line(ctx, [[24, y0], [-16, y1]], N.wood, 2.4);
  }
  for (const [x, y] of [[-4, -24], [0, -62]]) { circle(ctx, x, y, 2.6, ROPE, { lw: 1.6, light: false, sd: 0.8 }); }
  // Mud splats on the legs, from misses.
  for (const [x, y, s] of [[-22, -30, 1], [16, -60, 2], [-10, -84, 3]]) blob(ctx, x, y, 3, 2.4, N.mud, { seed: s, lumps: 6, wobble: 0.3, lw: 1.4, light: false, sd: 1 });
  // The platform, the slinger, and the railing in front of him.
  beam(ctx, -32, -100, 32, -100, 6, N.woodPale, { grain: true });
  for (const x of [-26, 26]) limb(ctx, [[x, -102], [x, -141]], 3.4, N.woodDark);
  at(ctx, -4, -102, 0, (c) => {
    // A short ladle for the tower: a long one would not fit under the canopy.
    const look = mudLook(col, !active, false, 0.62);
    const pose = active
      ? { ...idlePose(0), lean: 0.38, nearHand: [16, -11], nearGrip: 1.1, farHand: [-5, -4], brow: 1, mouth: 'open', bob: -1 }
      : { ...idlePose(0), nearHand: [9, -8], nearGrip: 0.35, farHand: [-4, -4], look: 1 };
    folk(c, look, pose);
  }, 0.7);
  // Out past the edge of the canopy it goes.
  if ((p.active || 0) > 0.75) {
    for (const d of [-2, 2]) line(ctx, [[38, -140 + d], [28, -137 + d]], alpha('#fffdf5', 0.9), 1.5);
    for (const [dx, dy, r] of [[-6, 4, 1.6], [-11, 6.5, 1.1]]) circle(ctx, 46 + dx, -143 + dy, r, N.mud, { lw: 1.1, light: false, shade: false });
    mudBall(ctx, 46, -143, 5);
  }
  for (const x of [-26, -13, 0, 13, 26]) limb(ctx, [[x, -102], [x, -112]], 2, N.woodPale, { lw: 1.6 });
  beam(ctx, -30, -112, 30, -112, 3.4, N.wood);
  // The canopy: patched canvas in the player color.
  // Its eaves stand high, so the slinger's face shows under them.
  const canopy = (c) => { c.moveTo(-37, -138); c.quadraticCurveTo(-10, -153, 0, -156); c.quadraticCurveTo(10, -153, 37, -138); for (let i = 5; i >= 0; i--) c.quadraticCurveTo(-37 + (i + 0.5) * (74 / 6), -132, -37 + i * (74 / 6), -138); c.closePath(); };
  paint(ctx, canopy, col.main, { shade: col.dark, light: col.light, sd: 3 });
  clipped(ctx, canopy, (c) => { rrect(c, 8, -149, 9, 7, 1, col.light, { lw: 1.2, light: false, shade: false }); line(c, [[0, -156], [0, -130]], col.dark, 1.2); });
  paint(ctx, canopy, null);
  // The pulley arm, the rope, and the bucket with a nutria in it.
  beam(ctx, 26, -124, 44, -124, 3.4, N.woodDark);
  circle(ctx, 42, -121, 2.8, N.iron, { lw: 1.6, sd: 0.8 });
  line(ctx, [[44.5, -121], [44.5, 2]], ROPE, 1.2);
  line(ctx, [[39.5, -121], [39.5, -62]], ROPE, 1.2);
  at(ctx, 39.5, -60, 0, (c) => {
    line(c, [[-6, 0], [0, -4], [6, 0]], N.iron, 1.2);
    soft(c, [[-4, 0], [-3, -8], [2, -10], [5, -6], [5, 0]], N.fur, { sd: 1.2, lw: 1.8 });
    at(c, 3, -8, -0.1, (h) => nutriaHead(h, 5.5, { eyes: 'happy', lw: 1.8 }));
    rpoly(c, [[-6, 0], [6, 0], [5, 10], [-5, 10]], 1.2, '#8f9aa6', { lw: 2, sd: 1.2 });
    soft(c, [[-6, 0.5], [-3, -1.5], [3, -1], [6.5, 0.5], [4, 3], [-4, 3]], N.mud, { lw: 1.4, light: false, sd: 0.8 });
  });
  cracks(ctx, hurt, [[-24, -98, 48, 10], [-30, -150, 60, 14], [-20, -70, 40, 40]], 33);
}

const towerArt = {
  w: 110, h: 170,
  draw(ctx, p) { rising(ctx, p, 86, 154, (c) => mudTower(c, p), towerArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 0, -155, 4, p.color, loop(p.time, 1.2), { w: 14, fh: 8 });
    if (p.hurt > 0.4) smoke(ctx, -12, -140, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Carrot Patch (mine): rows of carrots, a wheelbarrow, a striped garden parasol in the player
// color, and under it a nutria who is definitely not eating the profits
// ---------------------------------------------------------------------------------------------------

// A nutria's face, front on: ears, cheeks stuffed out like a hamster's, a smug look, the teeth,
// and the leafy top of a carrot sticking out of the corner of its mouth. Middle at 0, 0.
function stuffedFace(c, R) {
  for (const s of [-1, 1]) circle(c, s * R * 0.66, -R * 0.74, R * 0.28, shade(N.fur, -0.12), { lw: 2, light: false, sd: 1 });
  ellipse(c, 0, 0, R, R * 0.92, N.fur, { sd: R * 0.22, ld: 1.4, lw: 2.2 });
  // The cheeks, bulging out past the sides of the head. Something is in there.
  for (const s of [-1, 1]) circle(c, s * R * 0.82, R * 0.42, R * 0.38, shade(N.fur, 0.06), { lw: 2, sd: 1.2, ld: 0.8 });
  ellipse(c, 0, R * 0.4, R * 0.44, R * 0.3, N.muzzle, { lw: 1.6, light: false, sd: 0.8 });
  ellipse(c, 0, R * 0.2, R * 0.2, R * 0.13, N.nose, { outline: false, shade: false, light: false });
  for (const s of [-1, 1]) for (const dy of [-0.05, 0.12]) line(c, [[s * R * 0.4, R * (0.38 + dy)], [s * R * 1.22, R * (0.28 + dy * 2)]], N.whisker, 1);
  // Eyes, big, sliding off to one side, with heavy lids: the look of somebody with a secret.
  for (const s of [-1, 1]) {
    const ex = s * R * 0.38, ey = -R * 0.18, rx = R * 0.15, ry = R * 0.2;
    ellipse(c, ex + R * 0.05, ey, rx, ry, OUTLINE, { outline: false, shade: false, light: false });
    dot(c, ex + R * 0.02, ey + ry * 0.1, rx * 0.36, '#ffffff');
    c.fillStyle = N.fur; c.fillRect(ex - rx * 1.6, ey - ry * 1.8, rx * 3.2, ry * 1.4);
    line(c, [[ex - rx * 1.4, ey - ry * 0.4], [ex + rx * 1.4, ey - ry * 0.5]], OUTLINE, 1.3);
  }
  // The carrot top, poking out of the corner of its mouth, and the teeth over it.
  for (const a of [0.5, 1.0, 1.5]) at(c, R * 0.26, R * 0.56, a, (k) => soft(k, [[0, 1], [-1.8, -4], [0, -8.5], [1.8, -4]], N.leaf, { lw: 1.3, light: false, sd: 0.6 }));
  buckTeeth(c, -R * 0.2, R * 0.48, R * 0.4, R * 0.46, 1.4);
}

function carrotPatch(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The parasol at the back, striped in the player color, for lounging under.
  limb(ctx, [[-22, -8], [-22, -84]], 3.4, N.woodPale);
  const top = [-22, -96];
  const canopy = (c) => {
    c.moveTo(-54, -70); c.quadraticCurveTo(-48, -92, top[0], top[1]); c.quadraticCurveTo(4, -92, 10, -70);
    for (let i = 5; i >= 0; i--) { const xa = -54 + i * (64 / 6), xb = xa + 64 / 6; c.quadraticCurveTo((xa + xb) / 2, -65.5, xa, -70); }
    c.closePath();
  };
  paint(ctx, canopy, col.main, { shade: col.dark, light: false, sd: 3 });
  clipped(ctx, canopy, (c) => {
    for (let i = 0; i < 6; i += 2) {
      const xa = -54 + i * (64 / 6), xb = xa + 64 / 6;
      c.fillStyle = col.light; c.beginPath(); c.moveTo(top[0], top[1]); c.lineTo(xa, -64); c.lineTo(xb, -64); c.closePath(); c.fill();
    }
  });
  paint(ctx, canopy, null);
  circle(ctx, top[0], top[1] - 1, 2.6, GOLD, { lw: 1.6, light: false, sd: 0.8 });
  // The patch: tilled earth in rows.
  const bed = (c) => roundPath(c, [[-56, -6, 6], [-44, -26, 8], [42, -28, 8], [56, -6, 6], [44, 4, 4], [-44, 4, 4]], 6);
  paint(ctx, bed, N.mud, { shade: N.mudDark, light: N.mudLight, sd: 3 });
  clipped(ctx, bed, (c) => { for (const y of [-19, -10, -1]) line(c, [[-60, y + 2], [60, y]], N.mudDark, 2); });
  paint(ctx, bed, null);
  // Carrots: orange shoulders peeking up, leafy tops. One row has a gap where some used to be.
  for (const [y, n, x0, x1] of [[-22, 6, -38, 36], [-13, 7, -46, 44], [-4, 7, -48, 46]]) {
    for (let i = 0; i < n; i++) {
      const x = lerp(x0, x1, i / (n - 1)) + (hash(y + i) - 0.5) * 3;
      if (x > -14 && x < 16 && y > -16) continue;
      rpoly(ctx, [[x - 2.6, y], [x + 2.6, y], [x + 1.8, y + 2.5], [x - 1.8, y + 2.5]], 1, N.carrot, { lw: 1.5, light: false, sd: 0.8 });
      for (const a of [-0.5, 0, 0.5]) at(ctx, x, y, a, (c) => soft(c, [[0, 1], [-2, -4], [0, -8], [2, -4]], hash(i + y) > 0.5 ? N.leaf : N.leafDark, { lw: 1.3, light: false, sd: 0.8 }));
    }
  }
  // The holes where those carrots were.
  for (const [x, y] of [[-6, -12], [8, -12.5]]) ellipse(ctx, x, y, 3, 1.4, '#3a2a20', { outline: false, light: false, shade: false });
  // The wheelbarrow, in the player color, full of carrots.
  limb(ctx, [[28, -14], [16, -20]], 3.4, N.woodDark);
  limb(ctx, [[32, -10], [32, 0]], 3.2, N.woodDark);
  for (const [x, y, a] of [[36, -24, -0.8], [44, -26, 0.4], [50, -23, 1.1], [40, -28, -0.2]]) carrot(ctx, x, y, 11, Math.PI - 1 + a, { lw: 1.5 });
  rpoly(ctx, [[27, -22], [58, -22], [54, -8], [32, -10]], 2, col.main, { shade: col.dark, light: col.light, sd: 2.2 });
  line(ctx, [[29, -18.5], [56, -18.5]], col.light, 1.4);
  wheel(ctx, 51, -5, 5, 0.3, { spokes: 4 });
  // The nutria, sitting up in the gap in the row, looking right at you. Cheeks full. A carrot top
  // sticking out of its mouth. Whistling, to show how innocent it is. It cannot whistle. Its
  // mouth is full.
  at(ctx, 1, 0, 0, (c) => {
    taper(c, [[-6, -3], [-14, -1], [-19, 1]], 3.4, 1, N.tail, { lw: 1.8 });
    ellipse(c, 0, -9, 9, 9.5, N.fur, { sd: 2, lw: 2.2 });
    ellipse(c, 0, -7.5, 5.4, 6.4, N.belly, { outline: false, light: false, shade: false });
    for (const s of [-1, 1]) webFoot(c, s * 4 - (s < 0 ? 4 : 0), 0, 3.6, N.paw, 1.8);
    at(c, 0, -24, 0, (h) => stuffedFace(h, 9));
    at(c, 15, -38, 0.2, (k) => { ellipse(k, 0, 0, 2, 1.5, OUTLINE, { outline: false, light: false, shade: false, rot: -0.4 }); line(k, [[1.7, -0.4], [1.7, -6], [4.2, -4.4]], OUTLINE, 1.2); });
  }, 1.22);
  cracks(ctx, hurt, [[-44, -24, 30, 20], [10, -24, 30, 20], [-48, -86, 50, 14]], 43);
  holes(ctx, hurt, [[-40, -20, 24, 10], [16, -20, 10, 8]], 44);
}

const mineArt = {
  w: 120, h: 120,
  draw(ctx, p) { rising(ctx, p, 112, 96, (c) => carrotPatch(c, p), mineArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // A flag on top of the parasol.
    flagpole(ctx, -22, -99, 12, p.color, loop(p.time, 1.3), { w: 14, fh: 8 });
    // A butterfly, going round and round the patch.
    const u = loop(p.time, 4.4) * TAU, x = Math.cos(u) * 30, y = -40 + Math.sin(u * 2) * 8, f = Math.sin(p.time * 30) > 0 ? 1 : 0.4;
    ellipse(ctx, x - 1.6, y, 2.2, 2.6 * f, '#ffd84a', { lw: 1.2, light: false, shade: false });
    ellipse(ctx, x + 1.6, y, 2.2, 2.6 * f, '#ffd84a', { lw: 1.2, light: false, shade: false });
    if (p.hurt > 0.4) smoke(ctx, -10, -40, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Nutria Hutch (special): a big wooden hutch with round doors and eyes in every one of them,
// and a sign that says, in pictures, beware
// ---------------------------------------------------------------------------------------------------

// A round door hole with a pair of eyes (and some teeth) looking out of the dark.
// A dark brown hole, so it reads as a doorway and not a hole in the world. Every pair of eyes in
// there has a pair of orange teeth under it, and some of them look very pleased with themselves.
function peepHole(c, x, y, r, o = {}) {
  circle(c, x, y, r + 2.2, N.woodDark, { lw: 2, light: false, sd: 1 });
  circle(c, x, y, r, N.hole, { lw: 1.6, light: false, shade: false });
  if (o.empty) return;
  eyePair(c, x, y - r * 0.18, r * 0.34, r * 0.24, o.smug);
  buckTeeth(c, x - r * 0.2, y + r * 0.22, r * 0.4, r * 0.4, 1.1);
}

// Two eyes looking out of the dark: whites, pupils, and on a smug one, heavy lids.
function eyePair(c, x, y, gap, er, smug) {
  for (const s of [-1, 1]) {
    const ex = x + s * gap;
    circle(c, ex, y, er, '#fffdf5', { lw: 1.2, light: false, shade: false });
    dot(c, ex + er * 0.25, y + er * 0.1, er * 0.5, OUTLINE);
    if (smug) {
      c.fillStyle = N.hole;
      c.beginPath(); c.arc(ex, y, er + 0.6, Math.PI, TAU); c.closePath(); c.fill();
      line(c, [[ex - er - 0.4, y + 0.2], [ex + er + 0.4, y - 0.3]], N.fur, 1.4);
    }
  }
}

function hutch(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  for (const x of [-40, 36]) limb(ctx, [[x, 2], [x, -16]], 3.6, N.woodDark);
  const box = (c) => rrectPath(c, -46, -86, 90, 72, 2);
  planks(ctx, box, -46, -86, 44, -14, N.woodPale, { across: true, step: 9, sd: 4 });
  beam(ctx, -48, -50, 46, -50, 4.4, N.wood);
  beam(ctx, -48, -14, 46, -14, 5, N.wood);
  // Wire mesh on one window.
  const win = (c) => rrectPath(c, 16, -80, 22, 24, 2);
  paint(ctx, win, N.hole, { light: false, shade: false });
  mesh(ctx, win, 12, -84, 42, -52, 4, alpha('#c9d3de', 0.9), 0.9);
  paint(ctx, win, null, { lw: 2 });
  // Somebody behind the wire, too.
  eyePair(ctx, 27, -71, 3.6, 2.4, true);
  buckTeeth(ctx, 25.4, -67, 3.6, 3.8, 1.1);
  peepHole(ctx, -28, -68, 9, { smug: true });
  peepHole(ctx, -4, -68, 9);
  peepHole(ctx, -30, -32, 9);
  peepHole(ctx, 26, -32, 9, { smug: true });
  // The middle door: a nutria with its head out, chewing the door frame.
  peepHole(ctx, -2, -32, 10, { empty: true });
  at(ctx, -1, -30, 0, (c) => nutriaHead(c, 8, { eyes: 'smug', lw: 2.2, bite: 0.3 }));
  for (const [x, y, r] of [[12, -38, 0.4], [15, -42, 1.6]]) chip(ctx, x, y, 1.6, r);
  // A ramp, for coming and going.
  beam(ctx, 16, -16, 30, 2, 5, N.wood);
  // The roof, in the player color.
  const roof = (c) => roundPath(c, [[-56, -82, 2], [-2, -116, 3], [54, -82, 2]], 2);
  paint(ctx, roof, col.main, { shade: col.dark, light: col.light, sd: 4 });
  clipped(ctx, roof, (c) => { for (let i = 1; i < 4; i++) { const y = -116 + i * 9; line(c, [[-60, y], [60, y]], col.dark, 1.2); } });
  paint(ctx, roof, null);
  rrect(ctx, -58, -85, 114, 4, 1.5, N.woodDark, { light: false });
  // The sign: a yellow triangle with a nutria and its teeth on it. The nutria on the sign
  // looks very pleased with itself, which is the warning.
  limb(ctx, [[48, 2], [48, -30]], 2.6, N.woodDark);
  rpoly(ctx, [[48, -58], [59, -34], [37, -34]], 2.5, '#ffd84a', { lw: 2.2, sd: 1.6 });
  at(ctx, 46.5, -41, 0, (c) => nutriaHead(c, 4.4, { eyes: 'smug', lw: 1.4 }));
  cracks(ctx, hurt, [[-40, -84, 34, 30], [6, -48, 30, 30], [-30, -110, 50, 20]], 53);
}

const specialArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 112, 118, (c) => hutch(c, p), specialArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, -2, -116, 12, p.color, loop(p.time, 1.2), { w: 14, fh: 8 });
    // Somebody in there blinks.
    for (const [x, y, ph] of [[-4, -69.6, 0], [-30, -33.6, 0.45]]) {
      if (loop(p.time + ph * 3, 2.7) < 0.06) for (const dx of [-3.06, 3.06]) { dot(ctx, x + dx, y, 2.9, N.hole); line(ctx, [[x + dx - 2.2, y], [x + dx + 2.2, y]], N.fur, 1.2); }
    }
    if (p.hurt > 0.4) smoke(ctx, 10, -96, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Mud Wallow (special2): a glistening mud pit, reeds, and a nutria at the spa with cucumbers on
// its eyes and a towel on its head. A banner on a reed pole says whose spa it is.
// ---------------------------------------------------------------------------------------------------

function mudWallow(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The reed pole with a banner on it: tall, so you can see the wallow from across the map.
  limb(ctx, [[-42, -6], [-41, -110]], 3, N.reedDark);
  for (let y = -100; y < -10; y += 14) line(ctx, [[-43.5, y], [-39.5, y - 1]], shade(N.reedDark, -0.3), 1);
  banner(ctx, -32, -96, 18, 34, col.main, { foot: 'notch', shade: col.dark, bar: N.reedDark, emblem: (c, w) => { buckTeeth(c, -w * 0.2, -w * 0.15, w * 0.4, w * 0.42, 1.2); } });
  // Reeds at the back.
  for (const [x, h, l] of [[28, 40, 0.1], [36, 52, -0.05], [44, 34, 0.25]]) cattail(ctx, x, -14, h, l);
  for (const [x, h, b] of [[22, 26, -6], [50, 22, 7], [-50, 24, -5]]) reedBlade(ctx, x, -12, h, b);
  // The pit: a rim of drier mud, then the wet, then the shine.
  ellipse(ctx, 0, -6, 56, 15, N.mudLight, { shade: N.mud, light: false, sd: 3 });
  const pit = (c) => ellipsePath(c, 1, -6, 48, 11);
  paint(ctx, pit, N.mudWet, { shade: N.mudDark, light: false, sd: 3 });
  clipped(ctx, pit, (c) => {
    for (const [x, y, w] of [[-34, -10, 12], [-6, -12, 8], [18, -2, 14], [-24, -1, 6]]) line(c, [[x, y], [x + w, y - 0.5]], alpha('#ffffff', 0.55), 1.6);
    // A wet gloss across the top, and a few glints: it is good mud, and it knows it.
    line(c, [[-40, -8], [-26, -14], [-8, -15.5]], alpha('#ffffff', 0.4), 2.4, { smooth: true });
    line(c, [[24, -14], [36, -12], [44, -8]], alpha('#ffffff', 0.35), 2, { smooth: true });
    for (const [x, y, r] of [[-30, -12.5, 1.1], [12, -13.5, 0.9], [38, -4, 1], [-12, 2, 0.8]]) dot(c, x, y, r, alpha('#ffffff', 0.85));
    for (const [x, y, r] of [[-20, -4, 2.2], [30, -9, 1.6], [6, 1, 1.4]]) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.lineWidth = 1.2; c.strokeStyle = alpha(N.mudLight, 0.9); c.stroke(); }
  });
  // The rubber ring, in the player color, floating.
  hoop(ctx, -22, -6, 9, 3.6, 4.4, col.main);
  for (const a of [0.6, 2.2, 3.8, 5.4]) dot(ctx, -22 + Math.cos(a) * 9, -6 + Math.sin(a) * 3.6, 1.4, N.white);
  // A bucket of cucumber slices, on the bank. For the eyes, and for later.
  rpoly(ctx, [[-36, -26], [-24, -26], [-26, -14], [-34, -14]], 1.5, '#8f9aa6', { lw: 2, sd: 1.2 });
  for (const [x, y] of [[-33, -27], [-29.5, -28.5], [-26.5, -27]]) { circle(ctx, x, y, 2.4, N.cucumber, { lw: 1.4, light: false, sd: 0.6 }); dot(ctx, x, y, 0.9, '#d9f0b0'); }
  // The nutria, at the spa: in the mud up to its middle, arms out along the edge, a towel on its
  // head in the player color, and a slice of cucumber on each eye.
  at(ctx, 8, -7, 0, (c) => {
    for (const x of [-13, 13]) { limb(c, [[x * 0.5, -6], [x, -2]], 3.6, N.fur, { lw: 2 }); ellipse(c, x + Math.sign(x) * 1.2, -1.6, 2.6, 1.7, N.paw, { lw: 1.4, light: false, shade: false }); }
    soft(c, [[-9, 1], [-10, -9], [-4, -15], [5, -15], [10, -8], [9, 1]], N.fur, { sd: 2, lw: 2.2 });
    ellipse(c, 1, -5, 5, 4.2, N.belly, { outline: false, light: false, shade: false });
    // The mud closes round its middle.
    soft(c, [[-13, -1], [-6, -3.5], [6, -3.5], [14, -1], [6, 2], [-6, 2]], N.mudWet, { lw: 1.6, light: false, sd: 0.8 });
    at(c, 3, -20, -0.15, (h) => {
      nutriaHead(h, 7.6, { eyes: 'shut', lw: 2 });
      for (const [x, y, sz] of [[2.6, -1.9, 2.5], [5.8, -1.6, 2]]) { circle(h, x, y, sz, N.cucumber, { lw: 1.4, light: false, sd: 0.6 }); dot(h, x, y, sz * 0.4, '#d9f0b0'); }
      soft(h, [[-8.5, -1], [-7.5, -9], [0, -12], [6, -8], [3.5, -5.5], [-3, -4]], col.main, { shade: col.dark, light: col.light, sd: 1.6, lw: 2 });
      line(h, [[-6, -6.5], [2, -9.4]], col.light, 1.2);
    });
  });
  cracks(ctx, hurt, [[-40, -14, 30, 8], [10, -14, 30, 8], [-44, -90, 6, 60]], 63);
}

const special2Art = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 112, 116, (c) => mudWallow(c, p), special2Art); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, -41, -110, 10, p.color, loop(p.time, 1.2), { w: 14, fh: 8, shape: 'pennant' });
    // Bubbles: up, pop, and up again.
    for (let i = 0; i < 3; i++) {
      const u = loop(p.time + i * 0.9, 2.2), x = [-34, 30, -6][i], r = 1.2 + u * 2.4;
      if (u < 0.85) { ctx.beginPath(); ctx.arc(x, -6 - u * 3, r, Math.PI, TAU); ctx.lineWidth = 1.4; ctx.strokeStyle = N.mudLight; ctx.stroke(); }
    }
    if (p.hurt > 0.4) smoke(ctx, 10, -30, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Money and crest
// ---------------------------------------------------------------------------------------------------

// Carrots. The best money: you can eat it, and the nutria will try.
function currency(ctx, size) {
  // The carrot runs corner to corner, point down to the right, leaves up to the left, and fills
  // the square: the point, the shoulders, and the leaf tips are 1.35 carrots end to end.
  const len = size * 0.74, lw = size < 20 ? 1.1 : Math.max(1.4, size * 0.045);
  at(ctx, 0, 0, -Math.PI / 4, (c) => carrot(c, 0, len * 0.675, len, 0, { lw, fat: 0.5, leafLen: 0.5 }));
}

// The badge: a nutria face, front on, with the teeth, on a pond-green round with a reed rim.
function crest(ctx, size) {
  const s = size / 2, lw = Math.max(1.1, size * 0.045), tiny = size < 20;
  circle(ctx, 0, 0, s * 0.92, N.reed, { lw, sd: s * 0.12, ld: s * 0.05 });
  circle(ctx, 0, 0, s * 0.76, N.pond, { lw: Math.max(0.8, lw * 0.6), light: false, sd: s * 0.1 });
  // Ears, head, muzzle.
  for (const x of [-1, 1]) circle(ctx, x * s * 0.48, -s * 0.44, s * 0.17, N.furDark, { lw, light: false, sd: s * 0.05 });
  ellipse(ctx, 0, -s * 0.04, s * 0.62, s * 0.55, N.fur, { lw, sd: s * 0.1, ld: s * 0.04 });
  ellipse(ctx, 0, s * 0.2, s * 0.34, s * 0.21, N.muzzle, { lw: tiny ? 0.8 : lw * 0.7, light: false, shade: false });
  if (!tiny) for (const sx of [-1, 1]) for (const dy of [-0.06, 0.08]) line(ctx, [[sx * s * 0.26, s * 0.18], [sx * s * 0.66, s * (0.14 + dy * 1.6)]], N.whisker, Math.max(0.6, lw * 0.4));
  for (const x of [-1, 1]) dot(ctx, x * s * 0.24, -s * 0.16, Math.max(0.7, s * 0.075), OUTLINE);
  if (!tiny) for (const x of [-1, 1]) dot(ctx, x * s * 0.24 - s * 0.025, -s * 0.185, s * 0.025, '#ffffff');
  ellipse(ctx, 0, s * 0.07, s * 0.13, s * 0.085, N.nose, { outline: false, shade: false, light: false });
  // The teeth: big, orange, and the first thing anyone sees.
  buckTeeth(ctx, -s * 0.19, s * 0.25, s * 0.38, s * 0.44, Math.max(0.8, lw * 0.7), 0);
}

export default {
  faction: 'nutria',
  units: {
    conscript: swampHand, archer: mudSlinger, veteran: headTamer, mage: bogWitch, cavalry: nutriaRider,
    ram: gnawGang, catapult: turnipTosser, wrangler, mama: mamaNutria, capybara, nutria: wildNutria, pup: pupArt,
  },
  // The wall is the kit's bundled reeds, which suit a people who build out of the pond.
  buildings: { keep: keepArt, barracks: barracksArt, tower: towerArt, mine: mineArt, special: specialArt, special2: special2Art, wall: wallGate('reed') },
  currency,
  crest,
};
