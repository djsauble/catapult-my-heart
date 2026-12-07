// Werewolves: very large dogs, mostly. Slate-blue fur, cream shirts that did not survive the
// change, moon yellow, and midnight blue. They throw sticks (nobody brings them back), they would
// do anything for a biscuit, and they howl at anything round. Friendly-fierce: big eyebrows,
// wagging tails, and tongues out. Nothing here is scary for longer than a second.
//
// The player color goes on what is left of their clothes: overalls, shirts, a cardigan, a
// nightshirt, waistcoats, a cape, and the Night Runner's shirt and scarf. On the Howlitzer it is
// the stripes of the horn, and on the sheep costume the zip and the bow. Buildings wear it on
// their roofs, the awning, and the face of the Moon Dial. Fur stays slate, so two Werewolf players
// still look like two different teams.

import {
  OUTLINE, TAU, clamp, lerp, ease, wave, strike, ramp, loop, hash, shade, mix, alpha, at, clipped, even,
  paint, rrect, ellipse, circle, poly, rpoly, soft, limb, line, beam, dot, eyes, mouth, flag, banner,
  star, sparkle, glow, motif, rrectPath, ellipsePath, roundPath, smoothPath, polyPath,
} from '../draw.js';
import {
  GOLD, ROPE, WOOD, DARKWOOD, IRON, folk, along, idlePose, walkPose, chopPose, throwPose,
  wheel, gable, cone, door, window, flagpole, rising, cracks, smoke, stones, wallGate,
} from './shared.js';

// The Werewolf palette.
const F = {
  fur: '#7d8aa5', furDark: '#5f6a84', pale: '#dfe3ea',
  grey: '#b2b5bd', greyPale: '#f3f1ec',          // Greymuzzle
  lean: '#6c7792',                               // the Night Runner, who is all legs
  big: '#6f7a96',                                // the Big Bad and the Door Knocker
  alpha: '#5f6a88', silver: '#d6dce7', ruff: '#aeb7c8',  // the Alpha, his muzzle, and his ruff
  earIn: '#d99aa8', nose: '#2b2933', tongue: '#f08a9c', mouth: '#7a2e2a',
  shirt: '#f1e6cc', shirtDark: '#d6c6a2', shirtLight: '#fffaf0',
  midnight: '#2d375c', midnightLight: '#4a5682', cap: '#6870c4', capDark: '#474d96', capLight: '#a3a9ec', tweed: '#a8967c', slipper: '#b8505a',
  moon: '#f6d76b', moonLight: '#fff2b8', moonDark: '#d6a93a',
  stick: '#a8703d', leaf: '#6aa344', picket: '#f2ead6',
  biscuit: '#d9a258', biscuitDark: '#b37a36', biscuitLight: '#f2cd8d',
  brass: '#e3b544', brassDark: '#b4852a', brassLight: '#fde391',
  wool: '#f7f3e8', woolShade: '#d8d1c2', hoof: '#4a4248',
  wood: WOOD, darkwood: DARKWOOD, plank: '#b8946c', plankDark: '#8f6c4c', cane: '#6b3f22',
  siding: '#c2bbcc', sidingDark: '#9a92a8', trim: '#f3ecdc',
  stone: '#a8adb9', stoneDark: '#868b99', rock: '#8e93a3',
  clay: '#cf8156', brick: '#b0603f', ember: '#ff9a3c', glow: '#ffd06b',
  glass: '#3a3f5c', lamp: '#ffd76b',
  red: '#e0453a', white: '#fffdf5', bubble: '#eef8ff', bubbleShade: '#bcd8ea',
};

// ---------------------------------------------------------------------------------------------------
// Little geometry: turning points, soft strips, tufts, and bites out of round things
// ---------------------------------------------------------------------------------------------------

// Turn a point round the origin by a (radians, clockwise on screen).
const turn = (pt, a) => [pt[0] * Math.cos(a) - pt[1] * Math.sin(a), pt[0] * Math.sin(a) + pt[1] * Math.cos(a)];
// A point len from `from`, along angle a: 0 straight down, above 0 swinging forward (+x).
const reach = (from, a, len) => [from[0] + Math.sin(a) * len, from[1] + Math.cos(a) * len];

// Points along the same soft curve smoothPath() draws through pts (open).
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

function widthAt(widths, u) {
  if (typeof widths === 'number') return widths;
  const f = clamp(u) * (widths.length - 1), i = Math.min(widths.length - 2, Math.floor(f));
  return lerp(widths[i], widths[i + 1], f - i);
}

// The outline of a strip along pts, its width running through `widths` (a number or a list).
// o.tuft puffs every other point out (fur). o.tip adds a point past the end.
function stripOutline(pts, widths, o = {}) {
  const n = pts.length, L = [], R = [];
  let dx = 1, dy = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > 1e-6) { dx = (b[0] - a[0]) / l; dy = (b[1] - a[1]) / l; }
    const k = o.tuft && i > 0 && i < n - 1 && i % 2 ? 1 + o.tuft : 1;
    const hw = (widthAt(widths, n > 1 ? i / (n - 1) : 0) / 2) * k;
    L.push([pts[i][0] + dy * hw, pts[i][1] - dx * hw]);
    R.push([pts[i][0] - dy * hw, pts[i][1] + dx * hw]);
  }
  const tip = o.tip ? [[pts[n - 1][0] + dx * o.tip, pts[n - 1][1] + dy * o.tip]] : [];
  return [...L, ...tip, ...R.reverse()];
}

// A ring of tufts round cx, cy from angle a0 to a1: n spikes, each sticking out by `spike` of the
// radius. A part ring closes through the middle.
function tuftPath(c, cx, cy, rx, ry, n, spike, a0 = 0, a1 = TAU) {
  const full = Math.abs(a1 - a0) >= TAU - 1e-6, m = n * 2, pts = [];
  for (let i = 0; i <= m - (full ? 1 : 0); i++) {
    const a = a0 + (a1 - a0) * (i / m), k = i % 2 ? 1 + spike : 1;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, i % 2 ? 0.6 : 2]);
  }
  if (!full) pts.push([cx, cy, 2]);
  roundPath(c, pts, 1);
}

// Like tuftPath, but every tuft a different length: a proper ruff, not a lace collar.
function ruffPath(c, cx, cy, rx, ry, n, spike, seed) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * TAU, k = i % 2 ? 1 + spike * (0.55 + 0.9 * hash(seed + i * 1.7)) : 1;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, i % 2 ? 1 : 2]);
  }
  roundPath(c, pts, 1);
}

// A woolly outline: scallops all the way round.
function fleecePath(c, cx, cy, rx, ry, n = 12, puff = 0.17, a0 = 0) {
  for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * TAU, x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
    if (i === 0) { c.moveTo(x, y); continue; }
    const m = a0 + ((i - 0.5) / n) * TAU;
    c.quadraticCurveTo(cx + Math.cos(m) * rx * (1 + puff), cy + Math.sin(m) * ry * (1 + puff), x, y);
  }
  c.closePath();
}

// A round thing with a round bite out of it: biscuits and crescent moons. The bite is a circle of
// radius br, dist from the middle toward angle ang. bumps and amp scallop the edge.
function bitePath(c, cx, cy, R, ang, dist, br, bumps = 0, amp = 0) {
  const d = Math.max(1e-3, dist);
  const a = (R * R - br * br + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, R * R - a * a));
  const delta = Math.atan2(h, a), gamma = Math.atan2(h, d - a), n = 40;
  for (let i = 0; i <= n; i++) {
    const th = ang + delta + (TAU - 2 * delta) * (i / n);
    const rr = R * (1 + (i > 1 && i < n - 1 ? amp * Math.cos(bumps * th) : 0));
    if (i === 0) c.moveTo(cx + Math.cos(th) * rr, cy + Math.sin(th) * rr);
    else c.lineTo(cx + Math.cos(th) * rr, cy + Math.sin(th) * rr);
  }
  c.arc(cx + Math.cos(ang) * d, cy + Math.sin(ang) * d, br, ang + Math.PI + gamma, ang + Math.PI - gamma, true);
  c.closePath();
}

// A plain circle of line, no fill. Spectacles, rings, and rims.
function ring(c, x, y, r, color, w = 1) {
  c.beginPath();
  c.arc(x, y, Math.max(0, r), 0, TAU);
  c.lineWidth = even(c, w);
  c.strokeStyle = color;
  c.stroke();
}

// A flat disc with no outline. The flat way to glow: see-through yellow over grass goes olive.
function halo(c, x, y, rx, ry, color) {
  c.beginPath();
  ellipsePath(c, x, y, rx, ry);
  c.fillStyle = color;
  c.fill();
}

// ---------------------------------------------------------------------------------------------------
// Small things: leaves, sticks, biscuits, moons, paw prints
// ---------------------------------------------------------------------------------------------------

function leaf(c, x, y, rot, len, fill = F.leaf, lw = 1.4) {
  at(c, x, y, rot, (cc) => paint(cc, (b) => { b.moveTo(0, 0); b.quadraticCurveTo(len * 0.55, -len * 0.45, 0, -len); b.quadraticCurveTo(-len * 0.55, -len * 0.45, 0, 0); b.closePath(); }, fill, { lw, sd: len * 0.14, light: false }));
}

// A good stick: a bit bent, a side twig, and one leaf. Grip space: up the stick is -y.
function stick(c, len = 22, w = 2.7) {
  limb(c, [[0, 7], [0.9, -2], [-0.7, -len * 0.5], [0.5, -len]], w, F.stick, { smooth: true, lw: 2.2 });
  limb(c, [[0.2, -len * 0.38], [4.4, -len * 0.58]], w * 0.56, F.stick, { lw: 1.7 });
  leaf(c, 4.4, -len * 0.58, 0.9, 5.5 * w / 2.7);
}

// A big bundle of sticks, tied twice with red string, his whole collection. Body space, middle at
// x, y, len long.
function bundle(c, x, y, rot, len = 44) {
  const wood = shade(F.stick, 0.16);
  at(c, x, y, rot, (b) => {
    for (const [dy, k, a, sh, dx] of [[-3.6, 0.9, 0.05, -0.1, 2], [3.4, 0.86, 0.03, -0.16, -3], [-1.2, 1, -0.02, 0, 0], [1.4, 0.94, 0.06, 0.06, 4], [-2.4, 0.8, -0.08, 0.1, -5], [2.4, 0.9, -0.04, -0.06, 1]]) {
      const l = len * k;
      at(b, dx, dy, a, (s) => limb(s, [[-l / 2, 0], [-l * 0.1, 0.8], [l / 2, -0.5]], 2.6, shade(wood, sh), { smooth: true, lw: 1.8 }));
    }
    for (const sx of [-len * 0.2, len * 0.14]) limb(b, [[sx, -5.6], [sx + 0.8, 5.6]], 1.8, F.red, { lw: 1.3 });
    leaf(b, -len * 0.42, -3.4, -0.9, 5.5);
    leaf(b, len * 0.44, -2.6, 0.8, 5);
  });
}

// A dog biscuit: round, a scalloped edge, docking holes, a paw print, and a bite out of it.
function biscuit(c, x, y, r, o = {}) {
  const lw = o.lw ?? Math.max(1.2, r * 0.16);
  const bite = o.bite ?? true;
  const build = (b) => {
    if (bite) bitePath(b, x, y, r, -0.7, r * 0.95, r * 0.42, 9, 0.05);
    else fleecePath(b, x, y, r, r, 9, 0.06);
  };
  paint(c, build, F.biscuit, { shade: F.biscuitDark, light: F.biscuitLight, sd: r * 0.2, ld: r * 0.12, lw });
  if (r >= 3.5) {
    // A paw print pressed in the middle.
    const pr = r * 0.2, py = y + r * 0.12;
    const dark = shade(F.biscuit, -0.3);
    c.beginPath(); ellipsePath(c, x - r * 0.08, py, pr * 1.25, pr); c.fillStyle = dark; c.fill();
    for (const [dx, dy] of [[-0.42, -0.32], [-0.14, -0.5], [0.16, -0.46], [0.34, -0.22]]) dot(c, x + dx * r, py + dy * r, pr * 0.48, dark);
  }
  if (r >= 6) for (const [dx, dy] of [[-0.55, 0.3], [0.45, 0.4], [-0.3, 0.65], [0.2, 0.68]]) dot(c, x + dx * r, y + dy * r, r * 0.05, shade(F.biscuit, -0.25));
}

// A crescent moon, horns to the left, middle at x, y, R its radius. o.face: a sleepy face.
function crescent(c, x, y, R, o = {}) {
  const ang = Math.PI + (o.rot || 0);
  const build = (b) => bitePath(b, x, y, R, ang, R * 0.5, R * 0.86);
  paint(c, build, o.fill || F.moon, { shade: o.shade ?? F.moonDark, light: o.light ?? F.moonLight, sd: R * 0.2, ld: R * 0.12, lw: o.lw });
  if (o.face) {
    at(c, x, y, o.rot || 0, (f) => {
      // Sleepy: a shut eye and a small smile on the inside curve.
      f.beginPath(); f.arc(R * 0.42, -R * 0.18, R * 0.13, Math.PI * 0.1, Math.PI * 0.9);
      f.lineWidth = even(f, o.faceW ?? 1.2); f.lineCap = 'round'; f.strokeStyle = OUTLINE; f.stroke();
      f.beginPath(); f.arc(R * 0.42, R * 0.24, R * 0.12, Math.PI * 0.15, Math.PI * 0.85); f.stroke();
      halo(f, R * 0.56, R * 0.06, R * 0.1, R * 0.06, alpha('#ff6f6f', 0.45));
    });
  }
}

// A paw print: a pad and four toes. Flat, no outline. For name plates, crests, and doormats.
function pawPrint(c, x, y, s, color) {
  halo(c, x, y + s * 0.25, s * 0.5, s * 0.4, color);
  for (const [dx, dy] of [[-0.55, -0.3], [-0.2, -0.62], [0.2, -0.62], [0.55, -0.3]]) halo(c, x + dx * s, y + dy * s, s * 0.2, s * 0.24, color);
}

// ---------------------------------------------------------------------------------------------------
// The wolf: ears, a face, a tail, paws, and the clothes the change left them
// ---------------------------------------------------------------------------------------------------

// A tall pointed ear. Base middle at x, y; leans by rot (0 is straight up). inner: the pink inside,
// or null. flop: 0..1, the tip folds forward, the way a young dog's does.
function ear(c, x, y, rot, w, h, fur, inner, flop = 0) {
  at(c, x, y, rot, (e) => {
    const th = h * (1 - flop * 0.3);
    const build = (b) => {
      b.moveTo(-w / 2, 0);
      b.quadraticCurveTo(-w * 0.42, -h * 0.62, -w * 0.06, -th);
      b.quadraticCurveTo(w * 0.1, -th - h * 0.04, w * 0.2, -th + h * 0.08);
      b.quadraticCurveTo(w * 0.52, -h * 0.4, w / 2, 0);
      b.closePath();
    };
    paint(e, build, fur, { sd: Math.min(2, w * 0.2), light: false });
    if (inner) paint(e, (b) => { b.moveTo(-w * 0.24, -h * 0.1); b.quadraticCurveTo(-w * 0.2, -th * 0.6, -w * 0.03, -th * 0.8); b.quadraticCurveTo(w * 0.24, -h * 0.42, w * 0.24, -h * 0.1); b.closePath(); }, inner, { outline: false, light: false, shade: false });
    // The folded tip: the back of the ear, a shade darker, flopped over forward.
    if (flop > 0) at(e, w * 0.02, -th + 1.2, 0, (f) => rpoly(f, [[-w * 0.32, 0.6], [w * 0.28, -0.8], [w * (0.4 + 0.6 * flop), h * 0.36 * flop]], 1.2, shade(fur, -0.12), { lw: 2, light: false, sd: 1 }));
  });
}

function wolfEars(c, r, fur, o = {}) {
  const tilt = o.tilt ?? 0;
  ear(c, r * 0.3, -r * 0.56, 0.3 + tilt * 0.6, r * 0.62, r * 0.98, shade(fur, -0.16), shade(F.earIn, -0.12));
  ear(c, -r * 0.3, -r * 0.62, -0.2 + tilt, r * 0.72, r * 1.08, fur, F.earIn, o.flop || 0);
}

// How far the jaw drops for each mouth.
const JAW = { open: 0.62, grin: 0.3, o: 0.42, howl: 0.85, tongue: 0.12 };

// A wolf's head, in head space (r is H.r), facing right: ears, cheek tufts, a long snout with a
// pale muzzle, a jaw that drops, big eyebrows, and a nose like a wet blackberry.
// o: fur, pale, browColor, browW (how bushy), ears (false: the hat draws them), earTilt, flop,
// tongue (it lolls), cheeks (0..1, puffed up), mouth / jaw (override the pose).
function wolfFace(c, H, o = {}) {
  const r = H.r, P = H.P || {};
  const fur = o.fur || F.fur, pale = o.pale || F.pale;
  const m = o.mouth || P.mouth || 'smile';
  const jaw = o.jaw ?? JAW[m] ?? 0;
  const ch = o.cheeks || 0;
  const S = (x, y) => [x * r, y * r];
  if (o.ears !== false) wolfEars(c, r, fur, { tilt: o.earTilt, flop: o.flop });
  // Cheek tufts, sticking out behind.
  if (o.tufts !== false) rpoly(c, [S(-0.4, 0.12), S(-1.1, 0.32), S(-0.86, 0.52), S(-1.16, 0.8), S(-0.66, 0.84), S(-0.7, 1.06), S(-0.22, 0.86)], 1, shade(fur, -0.06), { light: false, sd: 1.6 });
  // The far cheek, blown up like a balloon, bulges up over the top of the snout.
  if (ch > 0) circle(c, r * 0.98, -r * 0.3, r * 0.5 * ch, shade(fur, 0.04), { sd: 1.4, light: false });
  // The mouth: the dark inside, then the lower jaw with the tongue in it.
  const hinge = S(0.48, 0.44), ja = jaw * 0.62;
  if (jaw > 0.05) {
    const tip = turn([r * 1.04, -r * 0.02], ja);
    poly(c, [[hinge[0] - r * 0.12, hinge[1] - r * 0.06], S(1.66, 0.33), [hinge[0] + tip[0], hinge[1] + tip[1]]], F.mouth, { outline: false, light: false, shade: false });
  }
  at(c, hinge[0], hinge[1], ja, (j) => {
    paint(j, (b) => smoothPath(b, [S(-0.28, -0.06), S(0.98, -0.07), S(1.12, 0.06), S(0.76, 0.3), S(0.1, 0.38), S(-0.42, 0.22)]), pale, { sd: 1.4, light: false });
    if (jaw > 0.05) {
      ellipse(j, r * 0.52, -r * 0.06, r * 0.4, r * 0.12, F.tongue, { lw: 1.1, light: false, shade: false });
      poly(j, [S(0.86, -0.06), S(0.98, -0.06), S(0.92, -0.24)], F.white, { lw: 0.9, light: false, shade: false });
    }
  });
  // The head and the top of the snout.
  const hb = (b) => smoothPath(b, [S(-0.58, 0.8), S(-0.98, 0.28), S(-0.88, -0.55), S(-0.2, -0.98), S(0.52, -0.8), S(0.86, -0.38), S(1.32, -0.24), S(1.76, -0.04), S(1.76, 0.32), S(1.2, 0.44), S(0.62, 0.48), S(0.2, 0.76)]);
  paint(c, hb, fur, { sd: r * 0.22, ld: 1.5, outline: false });
  clipped(c, hb, (cc) => {
    cc.fillStyle = pale;
    cc.beginPath(); ellipsePath(cc, r * 1.25, r * 0.38, r * 0.76, r * 0.27); cc.fill();
    cc.beginPath(); ellipsePath(cc, r * 0.06, r * 0.68, r * 0.5, r * 0.3); cc.fill();
  });
  paint(c, hb, null);
  if (jaw > 0.05) {
    // Two fangs, small and polite.
    for (const x of [1.3, 0.92]) poly(c, [S(x - 0.06, 0.38), S(x + 0.07, 0.38), S(x, 0.56)], F.white, { lw: 1, light: false, shade: false });
  } else {
    line(c, [S(0.74, 0.46), S(0.58, 0.36)], OUTLINE, 1.2);
    if (m === 'grit') rrect(c, r * 0.85, r * 0.36, r * 0.62, r * 0.16, 1, F.white, { lw: 1, light: false, shade: false });
  }
  // A puffed near cheek, round as a balloon, bulging out under the jaw. The eyes squeeze shut
  // above it.
  if (ch > 0) {
    const cr = r * (0.16 + 0.48 * ch);
    circle(c, r * 0.68, r * 0.42, cr, mix(fur, '#ffffff', 0.16), { sd: cr * 0.3, ld: cr * 0.16 });
    halo(c, r * 0.8, r * 0.56, cr * 0.42, cr * 0.26, alpha('#ff6f6f', 0.4));
  }
  // Lips in a big round O at the end of the snout, for blowing.
  if (o.pucker) {
    const k = o.pucker;
    ellipse(c, r * 1.82, r * 0.36, r * (0.12 + 0.2 * k), r * (0.16 + 0.24 * k), shade(pale, -0.08), { lw: 1.6, light: false, sd: 1 });
    ellipse(c, r * 1.86, r * 0.36, r * 0.13 * k + 0.3, r * 0.18 * k + 0.3, F.mouth, { lw: 1.1, light: false, shade: false });
  }
  // The nose.
  ellipse(c, r * 1.68, r * 0.05, r * 0.21, r * 0.16, F.nose, { lw: 1.3, light: false, shade: false });
  dot(c, r * 1.62, r * -0.01, Math.max(0.5, r * 0.05), '#ffffff');
  // Eyes, then eyebrows you could lose a biscuit in.
  const er = o.eyeR ?? Math.max(1.35, r * 0.15);
  eyes(c, r * 0.44, -r * 0.18, { gap: r * 0.5, r: er, shut: P.eyes === 'shut', happy: P.eyes === 'happy', look: P.look });
  const bt = P.brow || 0, bw = o.browW ?? 1, browC = o.browColor || shade(fur, -0.38);
  for (const [x, w] of [[r * 0.17, r * 0.5], [r * 0.7, r * 0.38]]) {
    const y = -r * 0.56;
    soft(c, [[x - w * 0.6 * bw, y + 0.6 - bt * 1.2], [x - w * 0.1, y - r * 0.15 * bw - bt * 0.3], [x + w * 0.55 * bw, y + 0.3 + bt * 1.4], [x + w * 0.05, y + r * 0.1 * bw]], browC, { lw: 1.2, light: false, shade: false });
  }
  // A tongue, lolling out of the side of the mouth.
  if (o.tongue || m === 'tongue') {
    const sw = o.tongueSway || 0;
    limb(c, [S(1.0, 0.44), S(1.1 + sw * 0.08, 0.74), S(1.03 + sw * 0.18, 0.98)], r * 0.32, F.tongue, { lw: 1.4, smooth: true });
    line(c, [S(1.04, 0.52), S(1.08 + sw * 0.06, 0.76)], shade(F.tongue, -0.28), 0.9);
  }
}

// A bushy tail. Base at x, y (body space), turned by wag (above 0 swings it forward and up).
// o.pts: the centerline from the base (default: back, then up). o.size, o.tip (the pale end).
function wolfTail(c, x, y, wag, fur, o = {}) {
  const s = o.size ?? 0.86;
  const base = o.pts || [[0, 0], [-6, -3], [-11, -9], [-13, -17], [-11, -25]];
  at(c, x, y, wag, (t) => {
    const S = sampleSmooth(base.map(([a, b]) => [a * s, b * s]), 3);
    const outline = stripOutline(S, (o.widths || [5, 9, 11, 10.5, 7.5]).map((w) => w * s), { tuft: 0.24, tip: 4 * s });
    const build = (b) => smoothPath(b, outline);
    paint(t, build, fur, { sd: 2.4 * s, light: false, outline: false });
    clipped(t, build, (cc) => { const e = S[S.length - 1]; halo(cc, e[0], e[1], 5.5 * s, 5.5 * s, o.tip || F.pale); });
    paint(t, build, null);
  });
}

// A big soft paw for a foot, a furry ankle where the trousers gave up, and a ragged hem.
function pawFoot(fur, cloth) {
  return (c, x, y, near) => {
    const f = near ? fur : shade(fur, -0.14);
    limb(c, [[x - 0.3, y - 6], [x + 0.2, y - 2.5]], 4.6, f);
    if (cloth) poly(c, [[x - 3.4, y - 7.4], [x + 3.3, y - 7.4], [x + 2.6, y - 5], [x + 1.2, y - 6.4], [x - 0.2, y - 4.6], [x - 1.6, y - 6.2], [x - 3, y - 4.8]], near ? cloth : shade(cloth, -0.14), { lw: 1.4, light: false, shade: false });
    ellipse(c, x + 1.8, y - 2.3, 4.7, 2.9, f, { sd: 1.1, ld: 0.8 });
    line(c, [[x + 3.8, y - 3.6], [x + 3.6, y - 1]], shade(f, -0.42), 0.9);
    line(c, [[x + 5.3, y - 3.1], [x + 5.1, y - 0.9]], shade(f, -0.42), 0.9);
  };
}

// Three claws on a paw at hd, pointing along a (0 is forward). For the swipes.
function claws(c, hd, a, size = 1) {
  for (const d of [-0.55, 0, 0.55]) {
    const b = a + d, x = hd[0] + Math.cos(b) * 3.6 * size, y = hd[1] + Math.sin(b) * 3.6 * size;
    poly(c, [[x - Math.sin(b) * 1.3, y + Math.cos(b) * 1.3], [x + Math.cos(b) * 3.8 * size, y + Math.sin(b) * 3.8 * size], [x + Math.sin(b) * 1.3, y - Math.cos(b) * 1.3]], F.shirtLight, { lw: 1.4, light: false, shade: false });
  }
}

// Fluff poking out of the collar.
function chestTuft(fill = F.pale) {
  return (c, J) => {
    const h = J.L.bodyH;
    rpoly(c, [[-3.5, -h - 0.5], [5, -h - 0.5], [3.6, -h + 3.4], [2.4, -h + 2], [1.3, -h + 4.8], [0.1, -h + 2.2], [-1.2, -h + 3.8], [-2.2, -h + 1.6]], 0.6, fill, { lw: 1.4, light: false, sd: 0.8 });
  };
}

// A shirt that did not survive the change: a ragged hem and a rip with fur showing through.
// o.rip: where the rip is ([x, y] in body space, or false). o.cut(ctx, w, h): more, clipped to it.
function tornShirt(fill, dark, light, o = {}) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH, fur = o.fur || F.fur, n = 6;
    const hem = [];
    for (let i = 0; i <= n; i++) hem.push([lerp(w * 0.56, -w * 0.52, i / n), 2.6 + (i % 2 ? -2.8 : 0.4) + hash(i + (o.seed || 0)) * 0.8, 0.5]);
    const build = (b) => roundPath(b, [[-w * 0.4, -h, 5], [w * 0.42, -h, 5], ...hem], 5);
    paint(c, build, fill, { shade: dark, light, outline: false });
    clipped(c, build, (cc) => {
      if (o.rip !== false) {
        const [rx, ry] = o.rip || [-w * 0.16, -h * 0.42];
        cc.beginPath();
        polyPath(cc, [[rx - 2.6, ry - 2.6], [rx + 0.4, ry - 1], [rx + 2.4, ry - 3], [rx + 1.2, ry + 0.4], [rx + 2.8, ry + 2.6], [rx - 0.2, ry + 1.4], [rx - 2.4, ry + 3]]);
        cc.fillStyle = fur; cc.fill();
      }
      if (o.cut) o.cut(cc, w, h);
    });
    paint(c, build, null);
  };
}

const WOLF = { headR: 11, bodyW: 18, bodyH: 17, legLen: 9, legW: 5.6, armLen: 15, armW: 5.2, ear: 'none', nose: false, blush: false };

// The parts every werewolf shares. o.fur, o.trousers, o.face (wolfFace options), o.wag.
function wolfLook(col, o = {}) {
  const fur = o.fur || F.fur, cloth = o.trousers ?? F.midnight;
  return {
    ...WOLF,
    skin: fur, hand: fur, sleeve: fur, trousers: cloth || fur,
    tunic: col.main, tunicShade: col.dark, tunicLight: col.light,
    boot: pawFoot(fur, cloth),
    back: (c) => wolfTail(c, -6, -3, o.wag || 0, fur, { tip: o.tip }),
    head: (c, H) => wolfFace(c, H, { fur, ...(o.face || {}) }),
  };
}

// ---------------------------------------------------------------------------------------------------
// Hats, specs, and things to hold
// ---------------------------------------------------------------------------------------------------

// Scruff's cowlick. He has tried water. He has tried licking it.
function cowlick(c, H) {
  const r = H.r;
  for (const [a, l, w] of [[-0.55, 0.9, 2.8], [-0.05, 1.3, 3.4], [0.42, 0.85, 2.6]]) {
    at(c, r * 0.06, -r * 0.84, a, (k) => soft(k, [[-w, 0.5], [-w * 0.7, -l * r * 0.55], [w * 0.5, -l * r], [w * 0.8, -l * r * 0.4], [w, 0.8]], shade(F.furDark, -0.1), { lw: 1.7, light: false, sd: 1 }));
  }
}

// A fence picket, with a bit of the rail still nailed on. Grip space: up the picket is -y.
function picket(c) {
  const build = (b) => roundPath(b, [[-2.9, 9, 1], [2.9, 9, 1], [2.9, -24, 0.6], [0, -29.5, 0.6], [-2.9, -24, 0.6]], 1);
  paint(c, build, F.picket, { sd: 1.6, ld: 1 });
  line(c, [[-0.6, 7], [-0.9, -21]], shade(F.picket, -0.2), 1);
  at(c, 0, -14, -0.14, (r) => {
    rrect(r, -2.5, -2.3, 12.5, 4.6, 1, F.plank, { lw: 2, sd: 1.2 });
    dot(r, 0, 0, 0.9, IRON);
    line(r, [[10, 2], [11.5, 3.5]], shade(F.plank, -0.3), 1);
  });
  dot(c, 0, -4, 0.8, IRON);
}

// A walking cane with a crook. Grip space, held at the crook. up: held by the end and swung.
function cane(len, up) {
  return (c) => {
    if (up) {
      limb(c, [[0, 5], [0, -len]], 2.8, F.cane, { light: true });
      limb(c, [[0, -len + 0.5], [0.4, -len - 3.5], [3.4, -len - 5.8], [6.3, -len - 3.6], [6.4, -len - 0.5]], 2.8, F.cane, { smooth: true });
      rrect(c, -2, -len + 3, 4, 2.4, 0.8, GOLD, { lw: 1.2, light: false, shade: false });
    } else {
      limb(c, [[0, -1], [0, len]], 2.8, F.cane, { light: true });
      limb(c, [[0, -0.5], [0.4, -3.8], [3.2, -5.8], [5.9, -3.7], [6, -0.8]], 2.8, F.cane, { smooth: true });
      rrect(c, -2, 2, 4, 2.4, 0.8, GOLD, { lw: 1.2, light: false, shade: false });
      ellipse(c, 0, len, 2, 1.3, '#3a2a20', { lw: 1.2, light: false, shade: false });
    }
  };
}

// Half-moon reading glasses, gold, worn for dignity. Head space.
function spectacles(c, H) {
  const r = H.r;
  for (const [x, rr] of [[0.17, 0.28], [0.69, 0.21]]) ring(c, x * r, -0.12 * r, rr * r, GOLD, 1.4);
  line(c, [[0.45 * r, -0.16 * r], [0.48 * r, -0.16 * r]], GOLD, 1.3);
  line(c, [[-0.11 * r, -0.16 * r], [-0.55 * r, -0.32 * r]], GOLD, 1.1);
}

// A nightcap, midnight blue with moon-yellow stars, long enough to trip over. The ears go
// through two holes he cut himself. Head space. swing moves the tip.
function nightcap(fur, swing = 0) {
  return (c, H) => {
    const r = H.r;
    const tip = [-r * 1.85 + swing, -r * 0.1 + Math.abs(swing) * 0.4];
    ear(c, r * 0.32, -r * 0.92, 0.3, r * 0.58, r * 0.85, shade(fur, -0.16), shade(F.earIn, -0.12));
    const cap = (b) => {
      b.moveTo(r * 0.95, -r * 0.7);
      b.quadraticCurveTo(r * 0.85, -r * 1.5, -r * 0.05, -r * 1.55);
      b.quadraticCurveTo(-r * 1.1, -r * 1.65, tip[0], tip[1]);
      b.quadraticCurveTo(-r * 1.25, -r * 0.85, -r * 1.0, -r * 0.32);
      b.quadraticCurveTo(-r * 0.05, -r * 1.08, r * 0.95, -r * 0.7);
      b.closePath();
    };
    paint(c, cap, F.cap, { shade: F.capDark, light: F.capLight, sd: 2.2 });
    clipped(c, cap, (cc) => {
      for (const [x, y, s] of [[0.2, -1.22, 1], [-0.78, -1.2, 0.9], [-1.4, -0.62, 0.7]]) star(cc, x * r, y * r, 3.6 * s, F.moon, { lw: 1.1, shade: false, light: false });
    });
    paint(c, cap, null);
    limb(c, [[-r * 1.0, -r * 0.34], [-r * 0.05, -r * 1.02], [r * 0.95, -r * 0.72]], 3.2, F.moonLight, { smooth: true });
    ear(c, -r * 0.32, -r * 1.02, -0.22, r * 0.66, r * 0.88, fur, F.earIn);
    ellipse(c, -r * 0.32, -r * 1.04, r * 0.36, r * 0.11, F.capDark, { lw: 1.6, light: false, shade: false });
    // A little moon for a bobble.
    littleMoon(c, tip[0] - 0.5, tip[1] + 2, 3.6, { lw: 1.6 });
  };
}

// A bowler hat, a size too small, perched between the ears. Head space. lift: it hops off.
function bowler(col, lift = 0) {
  return (c, H) => {
    const r = H.r;
    at(c, r * 0.02, -r * 0.9 - lift, -0.16 - lift * 0.04, (b) => {
      const dome = (k) => { k.moveTo(-r * 0.56, 0); k.quadraticCurveTo(-r * 0.6, -r * 0.86, 0, -r * 0.86); k.quadraticCurveTo(r * 0.6, -r * 0.86, r * 0.56, 0); k.closePath(); };
      paint(b, dome, F.midnightLight, { shade: F.midnight, light: shade(F.midnightLight, 0.25), sd: 2 });
      clipped(b, dome, (cc) => { cc.fillStyle = col.main; cc.fillRect(-r, -r * 0.34, r * 2, r * 0.28); cc.fillStyle = col.dark; cc.fillRect(-r, -r * 0.1, r * 2, r * 0.06); });
      paint(b, dome, null);
      ellipse(b, 0, 0, r * 0.86, r * 0.15, F.midnightLight, { lw: 2, light: shade(F.midnightLight, 0.25), shade: F.midnight, sd: 0.8 });
      // A feather, from somewhere. He will not say where.
      at(b, r * 0.38, -r * 0.3, 0.5, (f) => leaf(f, 0, 0, 0, r * 0.62, F.moon, 1.3));
    });
  };
}

// A little crown, gold, and slightly crooked. Head space.
function littleCrown(c, H) {
  const r = H.r;
  at(c, r * 0.0, -r * 0.98, -0.16, (k) => {
    const s = r * 0.42;
    rpoly(k, [[-s, 0], [-s * 1.08, -s * 0.95], [-s * 0.5, -s * 0.45], [0, -s * 1.25], [s * 0.5, -s * 0.45], [s * 1.08, -s * 0.95], [s, 0]], 0.8, GOLD, { lw: 1.6, sd: 1, light: '#ffe9a0' });
    dot(k, 0, -s * 0.35, 1.1, F.red);
    for (const x of [-s * 1.08, 0, s * 1.08]) dot(k, x, x === 0 ? -s * 1.25 : -s * 0.95, 1.1, F.white);
  });
}

// A top hat, tall and a little dented, worn at a jaunty angle. The ears, squashed out sideways
// from under the brim, are drawn first. Head space.
function topHat(col, fur, lift = 0) {
  return (c, H) => {
    const r = H.r;
    ear(c, r * 0.62, -r * 0.62, 0.75 - lift * 0.05, r * 0.6, r * 0.9, shade(fur, -0.16), shade(F.earIn, -0.12));
    ear(c, -r * 0.62, -r * 0.6, -0.8 + lift * 0.05, r * 0.66, r * 0.98, fur, F.earIn);
    at(c, -r * 0.05, -r * 0.86 - lift, -0.12 - lift * 0.03, (k) => {
      const crown = (b) => roundPath(b, [[-r * 0.52, 0, 1], [-r * 0.6, -r * 1.25, 2], [r * 0.6, -r * 1.25, 2], [r * 0.52, 0, 1]], 2);
      paint(k, crown, F.midnight, { shade: shade(F.midnight, -0.3), light: F.midnightLight, sd: 2.4 });
      clipped(k, crown, (cc) => { cc.fillStyle = col.main; cc.fillRect(-r, -r * 0.36, r * 2, r * 0.24); });
      paint(k, crown, null);
      line(k, [[r * 0.15, -r * 1.2], [r * 0.3, -r * 0.95]], shade(F.midnight, 0.25), 1);
      ellipse(k, 0, 0, r * 0.95, r * 0.17, F.midnight, { lw: 2, light: F.midnightLight, shade: false });
    });
  };
}

// A giant brass door knocker, always upright, the way it hangs on a door: a plate with a brass
// wolf's head on it, and a ring hanging from the wolf's mouth. Middle of the plate at x, y; s its
// size. swing: the ring swings on its hinge (above 0 forward). ouch: the brass wolf winces.
const KNOCK = { r: 9.4, ear: 14, hinge: 4.6, ring: 8.8, hole: 5.6 };
const knockBottom = (s) => (KNOCK.hinge + KNOCK.ring * 2 - 0.6) * s;   // plate middle to ring bottom
function knocker(c, x, y, s, swing = 0, ouch = false) {
  at(c, x, y, 0, (k) => {
    // The ring, behind the plate, hanging from the hinge in the mouth.
    at(k, 0, KNOCK.hinge, -swing, (r) => {
      const ringB = (b) => { ellipsePath(b, 0, KNOCK.ring - 0.6, KNOCK.ring, KNOCK.ring); ellipsePath(b, 0, KNOCK.ring - 0.6, KNOCK.hole, KNOCK.hole); };
      paint(r, ringB, F.brass, { shade: F.brassDark, light: F.brassLight, rule: 'evenodd', sd: 1.8, ld: 1 });
    });
    // The plate: a brass wolf, cross about the whole business.
    for (const sx of [-1, 1]) poly(k, [[sx * 3, -6.5], [sx * 8.6, -KNOCK.ear], [sx * 9, -3.6]], F.brass, { lw: 2, light: false, shade: F.brassDark, sd: 1 });
    circle(k, 0, 0, KNOCK.r, F.brass, { shade: F.brassDark, light: F.brassLight, sd: 2.4, ld: 1.2 });
    ellipse(k, 0, 3.4, 4.8, 3.6, shade(F.brass, 0.14), { lw: 1.6, light: false, shade: F.brassDark, sd: 1 });
    dot(k, 0, 1.3, 1.6, F.brassDark);
    if (ouch) {
      // Eyes screwed shut: >  <
      for (const sx of [-1, 1]) line(k, [[sx * 5.2, -4.4], [sx * 2.6, -2.8], [sx * 5.2, -1.2]], OUTLINE, 1.3);
    } else {
      for (const sx of [-1, 1]) { dot(k, sx * 3.6, -2.4, 1.25, OUTLINE); line(k, [[sx * 5.8, -5.6], [sx * 1.6, -3.9]], OUTLINE, 1.2); }
    }
    // The hinge the ring hangs from.
    rrect(k, -2.8, KNOCK.hinge - 1.4, 5.6, 3.2, 1, F.brassDark, { lw: 1.6, light: false, shade: false });
  }, s);
}

// ---------------------------------------------------------------------------------------------------
// Clothes
// ---------------------------------------------------------------------------------------------------

// Torn overalls in the player color over a cream shirt. A patch on the bib.
function overalls(col) {
  const shirt = tornShirt(F.shirt, F.shirtDark, F.shirtLight, { rip: false });
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    shirt(c, J);
    // Overalls right up the chest: the shirt only shows at the collar and the sleeves.
    const all = (b) => roundPath(b, [[-w * 0.46, -h * 0.78, 3], [-w * 0.14, -h * 0.8, 1], [-w * 0.1, -h * 0.94, 1.5], [w * 0.5, -h * 0.94, 1.5], [w * 0.54, -h * 0.6, 2], [w * 0.6, 3, 3], [-w * 0.54, 3, 3]], 2);
    paint(c, all, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    for (const [x0, x1] of [[-w * 0.06, -w * 0.24], [w * 0.44, w * 0.28]]) limb(c, [[x0, -h * 0.9], [x1, -h + 0.2]], 2.6, col.main, { lw: 1.8 });
    line(c, [[-w * 0.5, -h * 0.2], [w * 0.56, -h * 0.2]], col.dark, 1.2);
    // A patch, sewn on by somebody who loves him.
    at(c, w * 0.2, -h * 0.55, 0.15, (k) => { rrect(k, -2.8, -2.6, 5.6, 5.2, 0.6, F.moon, { lw: 1.3, light: false, shade: false }); line(k, [[-1.9, -1.4], [1.9, -1.4]], shade(F.moon, -0.35), 0.7); });
    dot(c, -w * 0.04, -h * 0.86, 1.1, GOLD);
    dot(c, w * 0.44, -h * 0.86, 1.1, GOLD);
  };
}

// A cardigan in the player color: knit ribs, a ribbed hem, and three good buttons.
function cardigan(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    const build = (b) => roundPath(b, [[-w * 0.42, -h], [w * 0.42, -h], [w * 0.6, 1], [-w * 0.54, 1]], 5);
    paint(c, build, col.main, { shade: col.dark, light: col.light, outline: false });
    clipped(c, build, (cc) => {
      for (let x = -w; x < w; x += 2.8) line(cc, [[x, -h], [x + 0.6, 4]], alpha(col.dark, 0.4), 0.8);
      cc.fillStyle = col.dark; cc.fillRect(-w, -2.1, w * 2, 3.2);
      cc.beginPath(); polyPath(cc, [[w * 0.08, -h - 1], [w * 0.5, -h - 1], [w * 0.3, -h * 0.35]]); cc.fillStyle = F.shirt; cc.fill();
    });
    paint(c, build, null);
    line(c, [[w * 0.08, -h], [w * 0.3, -h * 0.35], [w * 0.36, 1]], shade(col.main, -0.4), 1.1);
    for (let i = 0; i < 3; i++) circle(c, w * 0.3 + i * 0.6, -h * 0.28 + i * 3.6, 1.2, F.brass, { lw: 1, light: false, shade: false });
    rrect(c, -w * 0.3, -h * 0.42, 6, 5, 1, col.dark, { lw: 1.3, light: false, shade: false });
  };
}

// A long, chunky knitted scarf in the player color with cream stripes: a thick wrap under the jaw,
// and one long fringed end down the chest (drawn after the head, so it shows).
function scarfFront(col) {
  return (c, J) => {
    const h = J.L.bodyH;
    const stripes = (cc, x0, x1, y0, y1, across) => {
      cc.fillStyle = F.shirtLight;
      if (across) for (let y = y0 + 2.4; y < y1; y += 4.6) cc.fillRect(x0, y, x1 - x0, 1.9);
      else for (let x = x0 + 1.6; x < x1; x += 4.4) cc.fillRect(x, y0, 1.9, y1 - y0);
    };
    const end = (b) => roundPath(b, [[-3.8, -h + 1], [1.8, -h + 1.5], [2.2, -h + 14.5], [-3.6, -h + 15]], 1.4);
    paint(c, end, col.main, { shade: col.dark, sd: 1.4, light: false, outline: false });
    clipped(c, end, (cc) => stripes(cc, 0, 10, -h + 1, -h + 15, true));
    paint(c, end, null, { lw: 2 });
    for (let i = 0; i < 4; i++) line(c, [[-2.6 + i * 1.6, -h + 15.2], [-2.5 + i * 1.6, -h + 17.6]], col.main, 1.2);
    const wrap = (b) => roundPath(b, [[-7.5, -h - 3.4], [9.5, -h - 3.8], [10.2, -h + 2.6], [-8, -h + 2.2]], 2.8);
    paint(c, wrap, col.main, { shade: col.dark, sd: 1.6, light: col.light, ld: 0.8, outline: false });
    clipped(c, wrap, (cc) => stripes(cc, -9, 11, -h - 5, -h + 4, false));
    paint(c, wrap, null, { lw: 2 });
  };
}

// The scarf's other end, flying out behind (back): wide, drooping, and fringed.
function scarfBack(c, J, col, flap) {
  const h = J.L.bodyH;
  const pts = [[-4, -h - 0.5], [-9, -h + 1.5 + flap * 0.4], [-13.5, -h + 5 + flap * 0.8], [-16, -h + 10 + flap * 1.1]];
  const build = (b) => roundPath(b, stripOutline(pts, [5.6, 5], {}), 1.4);
  paint(c, build, col.main, { shade: col.dark, sd: 1.2, light: false, outline: false });
  clipped(c, build, (cc) => { cc.fillStyle = F.shirtLight; for (let y = -h + 1; y < -h + 14; y += 4.4) cc.fillRect(-22, y, 20, 1.9); });
  paint(c, build, null, { lw: 2 });
  const e = pts[3];
  for (let i = 0; i < 4; i++) line(c, [[e[0] - 2.4 + i * 1.6, e[1] + 1.6], [e[0] - 2.6 + i * 1.6, e[1] + 4]], col.main, 1.2);
}

// A big cozy slipper, with a cream pompom right on the toe. Greymuzzle's feet are old, and they
// have earned it.
function slipper(color) {
  return (c, x, y, near) => {
    const f = near ? color : shade(color, -0.16);
    paint(c, (b) => { b.moveTo(x - 4.4, y + 0.2); b.lineTo(x - 4, y - 4.6); b.quadraticCurveTo(x + 2, y - 6.4, x + 7.6, y - 3); b.quadraticCurveTo(x + 9, y + 0.4, x + 3.4, y + 0.4); b.closePath(); }, f, { sd: 1.2, ld: 0.8, lw: 2 });
    line(c, [[x - 3.6, y - 4], [x + 1.6, y - 5]], shade(f, 0.3), 1.2);
    circle(c, x + 7, y - 3.6, 2.4, near ? F.shirtLight : shade(F.shirtLight, -0.16), { lw: 1.4, light: false, sd: 0.7 });
  };
}

// A nightshirt to the ankles, in the player color with moon-yellow stars. sway swings the hem.
function nightshirt(col, sway) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH, hem = J.L.legLen - 6.5;
    const build = (b) => roundPath(b, [[-w * 0.4, -h, 5], [w * 0.42, -h, 5], [w * 0.66 + sway, hem, 2], [-w * 0.62 + sway * 1.2, hem, 2]], 5);
    paint(c, build, col.main, { shade: col.dark, light: col.light, outline: false });
    clipped(c, build, (cc) => {
      for (const [x, y] of [[-4, -12], [4, -6], [-6, -1], [3, 2], [6, -14]]) star(cc, x, y, 1.9, F.moon, { outline: false, shade: false, light: false });
      cc.fillStyle = col.light; cc.fillRect(-w * 2, hem - 2.2, w * 4, 2.4);
    });
    paint(c, build, null);
    chestTuft()(c, J);
  };
}

// A waistcoat in the player color over a cream shirt, a V at the neck, and buttons.
function waistcoat(col, o = {}) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    tornShirt(F.shirt, F.shirtDark, F.shirtLight, { rip: o.rip ?? false, seed: 4 })(c, J);
    const build = (b) => roundPath(b, [[-w * 0.42, -h + 0.5, 4], [w * 0.0, -h + 0.5, 1], [w * 0.24, -h * 0.4, 1], [w * 0.42, -h + 1, 1], [w * 0.5, -h + 2, 3], [w * 0.6, 1.5, 2], [w * 0.28, 4.2, 1], [-w * 0.54, 2, 3]], 3);
    paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 3 });
    for (let i = 0; i < 3; i++) circle(c, w * 0.28 + i * 0.9, -h * 0.32 + i * 3.6, 1.2, GOLD, { lw: 1, light: false, shade: false });
    if (o.watch) {
      line(c, [[w * 0.3, -h * 0.25], [w * 0.0, -h * 0.12], [-w * 0.22, -h * 0.22]], GOLD, 1.3, { smooth: true });
      rrect(c, -w * 0.32, -h * 0.3, 4.4, 2.6, 0.8, col.dark, { lw: 1, light: false, shade: false });
    }
  };
}

// A bow tie. Body space, at x, y.
function bowTie(c, x, y, fill, s = 1) {
  at(c, x, y, 0, (k) => {
    poly(k, [[0, 0], [-4.4, -2.8], [-4.4, 2.8]], fill, { lw: 1.4, light: false, sd: 0.8 });
    poly(k, [[0, 0], [4.4, -2.8], [4.4, 2.8]], fill, { lw: 1.4, light: false, sd: 0.8 });
    circle(k, 0, 0, 1.5, shade(fill, -0.2), { lw: 1.2, light: false, shade: false });
  }, s);
}

// A rosette, Best in Show: ribbon tails and a ring of pleats in the player color, gold middle.
function rosette(c, x, y, s, col) {
  at(c, x, y, 0, (k) => {
    poly(k, [[-1, 0], [-4, 9], [-2, 8], [-1, 10]], col.dark, { lw: 1.3, light: false, shade: false });
    poly(k, [[1, 0], [4, 9], [2, 8.5], [1, 10]], col.main, { lw: 1.3, light: false, shade: false });
    paint(k, (b) => tuftPath(b, 0, 0, 3.6, 3.6, 9, 0.35), col.main, { shade: col.dark, light: col.light, lw: 1.4, sd: 1 });
    circle(k, 0, 0, 2.2, GOLD, { lw: 1.2, light: '#ffe9a0', sd: 0.6 });
  }, s);
}

// ---------------------------------------------------------------------------------------------------
// Scruff (conscript): all elbows and enthusiasm, in torn overalls, with a bit of fence
// ---------------------------------------------------------------------------------------------------

const scruff = {
  w: 100, h: 84,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color;
    let pose, wag;
    // At rest the picket is held out in front in the far paw, nearly upright, so it stays behind
    // his nose and never across it. The near paw takes it for the swing.
    const REST = [21, -6], GRIP = 0.22;
    let near = false;
    if (p.anim === 'attack') {
      // The swing goes down and round behind him (never past his face), then over and down.
      pose = chopPose(t);
      const k = pose._k, u = Math.max(0, -k), g = Math.max(0, k);
      if (Math.abs(k) < 0.05) {
        pose.farHand = REST; pose.farGrip = GRIP; pose.nearHand = [1, 1]; pose.nearBend = 1;
      } else {
        near = true;
        pose.nearHand = k < 0 ? [lerp(REST[0], -9, u), lerp(REST[1], -8, u)] : [lerp(REST[0], 14, g), REST[1]];
        pose.nearGrip = k < 0 ? lerp(GRIP, TAU - 2.1, u) : lerp(GRIP, 2.1, g);
        pose.slide = -5 * u;
      }
      wag = -0.1 + u * 0.3;
      if (k > 0.4) pose.mouth = 'open';
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { bounce: 2.4, lift: 3.8, stride: 5 });
      pose.farHand = [REST[0], REST[1] - pose._s * 0.8];
      pose.farGrip = GRIP + pose._s * 0.08;
      pose.mouth = 'tongue';
      wag = -0.2 + Math.cos(t * TAU * 2) * 0.22;
    } else {
      // The tail never stops.
      pose = idlePose(t);
      pose.farHand = REST;
      pose.farGrip = GRIP;
      pose.nearHand = [1, 1 - wave(t) * 0.5];
      pose.nearBend = 1;
      pose.mouth = 'tongue';
      wag = -0.28 + Math.cos(t * TAU * 2) * 0.18;
    }
    const look = wolfLook(col, { trousers: col.main, wag, face: { flop: 1, tongueSway: Math.sin(t * TAU * 2) } });
    look.armLen = 16.5;
    look.sleeve = F.shirt;
    look.body = overalls(col);
    look.hairFront = cowlick;
    if (near) look.nearItem = picket; else { look.farItem = picket; look.farOver = true; }
    // Claws out on the swipe, on the paw that holds the picket: cream, outlined.
    if (p.anim === 'attack') look.front = (c, J) => { if (pose._k > 0.3) claws(c, J.P.nearHand, 0.2, 0.95); };
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), 1.06);
  },
};

// ---------------------------------------------------------------------------------------------------
// Stick Flinger (archer): throws sticks. Nobody brings them back. Carries one in his mouth.
// ---------------------------------------------------------------------------------------------------

function stickInMouth(c, H) {
  const r = H.r;
  limb(c, [[r * 0.15, r * 0.5], [r * 1.2, r * 0.42], [r * 2.4, r * 0.48]], 2.6, F.stick, { smooth: true, lw: 2 });
  leaf(c, r * 2.2, r * 0.46, 0.5, 5);
  // The near side of the mouth, over the stick, so he is biting it.
  line(c, [[r * 0.95, r * 0.36], [r * 1.25, r * 0.56]], OUTLINE, 1.2);
}

// A neckerchief in the player color, with dots, knotted at the back of his neck.
function neckerchief(col) {
  return (c, J) => {
    const h = J.L.bodyH;
    const cloth = (b) => roundPath(b, [[-3, -h + 0.5, 1], [10, -h + 0.5, 1], [4.6, -h + 10, 1.4]], 1);
    paint(c, cloth, col.light, { shade: shade(col.light, -0.12), sd: 1.6, lw: 2, light: false });
    for (const [x, y] of [[1, -h + 2.4], [6.6, -h + 2.4], [3.8, -h + 5.6], [4.6, -h + 8.4]]) dot(c, x, y, 1.15, col.main);
    rpoly(c, [[-3.4, -h + 1], [-8, -h - 1.6], [-7.4, -h + 3.4]], 0.6, col.light, { lw: 1.6, light: false, shade: shade(col.light, -0.12), sd: 0.8 });
  };
}

const flinger = {
  w: 100, h: 92,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color;
    let pose, wag, holding = false, mouthStick = false;
    if (p.anim === 'attack') {
      pose = throwPose(t);
      const k = pose._k, u = Math.max(0, -k), g = Math.max(0, k);
      // A stick from the bundle, held low at his hip, then swung right back over his shoulder,
      // then let go with his arm thrown straight out in front, under his chin.
      if (k <= 0) { pose.nearHand = [lerp(6, -5, u), lerp(-2, -26, u)]; pose.nearGrip = lerp(-1.75, -0.9, u); }
      else { pose.nearHand = [lerp(6, 24, g), lerp(-2, -16, g)]; pose.nearBend = 1; }
      pose.farHand = [-5, -6];
      holding = pose.holding;
      pose.mouth = g > 0.3 ? 'grin' : 'flat';
      wag = g * 0.3;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { bounce: 2.2, lift: 3.6 });
      pose.farHand = [-5, -6];
      mouthStick = true;
      pose.mouth = 'smile';
      wag = -0.15 + Math.cos(t * TAU * 2) * 0.22;
    } else {
      pose = idlePose(t);
      pose.farHand = [-5, -6];
      pose.nearHand = [7, -3];
      mouthStick = true;
      pose.eyes = 'happy';
      wag = -0.2 + Math.cos(t * TAU * 2) * 0.25;
    }
    const look = wolfLook(col, { wag });
    look.sleeve = col.main;
    look.body = tornShirt(col.main, col.dark, col.light, { rip: [-4, -9], seed: 2 });
    look.overBody = (c, J) => {
      const w = J.L.bodyW, h = J.L.bodyH;
      limb(c, [[w * 0.36, 2], [w * 0.16, -h + 0.5]], 1.7, F.midnight, { lw: 1.4 });
      dot(c, w * 0.35, 0, 1, F.brass);
      chestTuft()(c, J);
    };
    // The neckerchief goes on after the head, so it shows under his chin.
    look.beforeNear = neckerchief(col);
    // The bundle of sticks, tucked under the far arm at chest height, poking out front and back.
    const tail = look.back;
    look.back = (c, J) => { tail(c, J); bundle(c, 0, -J.L.bodyH * 0.5, 0.42, 42); };
    if (mouthStick) look.beard = stickInMouth;
    if (holding) look.nearItem = (c) => stick(c, 22);
    folk(ctx, look, pose);
    // The stick, just let go of, sailing up and away, well clear of his head.
    if (p.anim === 'attack' && t >= 0.5 && t < 0.75) {
      const u = (t - 0.5) / 0.25;
      at(ctx, 28 + u * 9, -54 - u * 10, 1.3 + u * 4, (c) => stick(c, 18));
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Greymuzzle (veteran): old, grey, dignified, in a cardigan and slippers, with a cane he will use
// ---------------------------------------------------------------------------------------------------

const greymuzzle = {
  w: 100, h: 86,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color, atk = p.anim === 'attack';
    let pose, wag, flap, swinging = false, grump = -1;
    const lean = () => { pose.nearHand = [12, -1]; pose.nearGrip = 0; pose.farHand = [-6, -6]; };
    if (atk) {
      pose = chopPose(t, { restGrip: 2.6, hitGrip: 1.9 });
      const k = pose._k, u = Math.max(0, -k), g = Math.max(0, k);
      pose.farHand = [-6, -6];
      if (u > 0.05) {
        // The cane goes back over his shoulder, crook up behind his ear, well away from his face.
        swinging = true;
        pose.nearHand = [lerp(4, -10, u), lerp(-12, -16, u)];
        pose.nearGrip = lerp(-1.57, -0.5, u);
        pose.lean = -0.1 * u;
      } else if (g > 0.4) {
        swinging = true;
      } else {
        // At rest, it is a walking cane again: on the ground, below his chin.
        lean();
        pose.lean = 0.08;
      }
      wag = 0;
      flap = -k * 2;
      if (t >= 0.5 && t < 0.75) grump = (t - 0.5) / 0.25;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 4, bounce: 1.2, lift: 3, swing: 2, lean: 0.14 });
      const s = pose._s;
      pose.nearHand = [12 + s * 2.4, -1 - Math.max(0, -s) * 1.5];
      pose.nearGrip = s * 0.12;
      pose.farHand = [-6, -6];
      wag = Math.sin(t * TAU) * 0.12;
      flap = Math.sin(t * TAU * 2) * 1.5;
    } else {
      pose = idlePose(t, { breath: 0.5 });
      pose.lean = 0.12;
      lean();
      wag = wave(t) * 0.08;
      flap = wave(t) * 0.6;
    }
    pose.headX = 1;
    const look = wolfLook(col, { fur: F.grey, trousers: F.tweed, wag: wag - 0.45, tip: F.greyPale, face: { pale: F.greyPale, browColor: F.greyPale, browW: 1.5, earTilt: 0.12 } });
    look.sleeve = col.main;
    look.boot = slipper(F.slipper);
    look.body = cardigan(col);
    // The scarf goes on after the head, so the wrap sits right under his jaw.
    look.beforeNear = scarfFront(col);
    const tail = look.back;
    look.back = (c, J) => { tail(c, J); scarfBack(c, J, col, flap); };
    look.beard = (c, H) => {
      spectacles(c, H);
      if (grump < 0) return;
      // Harrumph: three huffs out of the side of his mouth.
      const r = H.r;
      for (let i = 0; i < 3; i++) {
        const a = -0.5 + i * 0.5, d0 = r * (2.0 + grump * 0.3), d1 = d0 + r * 0.45;
        line(c, [[r * 0.1 + Math.cos(a) * d0, r * 0.4 + Math.sin(a) * d0 * 0.6], [r * 0.1 + Math.cos(a) * d1, r * 0.4 + Math.sin(a) * d1 * 0.6]], OUTLINE, 1.6);
      }
    };
    look.nearItem = cane(swinging ? 20 : 10.5, swinging);
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), 1.06);
  },
};

// ---------------------------------------------------------------------------------------------------
// Moon Gazer (mage): a nightshirt, a nightcap, and a moon on a stick. Points at the sky.
// ---------------------------------------------------------------------------------------------------

// A little full moon, round as a biscuit, with craters and a sleepy face. Middle at x, y.
function littleMoon(c, x, y, r, o = {}) {
  circle(c, x, y, r, F.moon, { shade: F.moonDark, light: F.moonLight, sd: r * 0.22, ld: r * 0.12, lw: o.lw });
  for (const [dx, dy, k] of [[-0.45, -0.35, 0.2], [0.42, 0.42, 0.15], [-0.2, 0.55, 0.11]]) halo(c, x + dx * r, y + dy * r, k * r, k * r * 0.85, alpha(F.moonDark, 0.4));
  if (r >= 5) {
    c.lineWidth = even(c, 1.1); c.lineCap = 'round'; c.strokeStyle = OUTLINE;
    for (const ex of [-0.05, 0.42]) { c.beginPath(); c.arc(x + ex * r, y - r * 0.12, r * 0.14, Math.PI * 0.1, Math.PI * 0.9); c.stroke(); }
    c.beginPath(); c.arc(x + r * 0.2, y + r * 0.12, r * 0.16, Math.PI * 0.15, Math.PI * 0.85); c.stroke();
  }
}

// The full moon on a stick, like a lantern. Grip space: the stick runs up -y. lit 0..1 when the
// spell goes off.
function moonStick(col, lit = 0) {
  return (c) => {
    limb(c, [[0, 12], [0, -23]], 2.4, F.stick, { light: true });
    if (lit > 0) {
      // A glow, the flat way: a solid pale disc and rays. See-through yellow on grass goes olive.
      circle(c, 1, -31, 6 + 6 * lit, F.moonLight, { outline: false, shade: false, light: false });
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2; line(c, [[1 + Math.cos(a) * (13 + lit), -31 + Math.sin(a) * (13 + lit)], [1 + Math.cos(a) * (14 + lit * 4.5), -31 + Math.sin(a) * (14 + lit * 4.5)]], F.moonDark, 1.6); }
    }
    littleMoon(c, 0, -30.5, 7.6, { lw: 2 });
    for (const s of [-1, 1]) ellipse(c, s * 2.6, -21.5, 2.6, 1.6, col.main, { rot: s * 0.4, lw: 1.3, light: false, shade: col.dark, sd: 0.6 });
    circle(c, 0, -21.5, 1.1, col.dark, { lw: 1, light: false, shade: false });
  };
}

const gazer = {
  w: 100, h: 100,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color, atk = p.anim === 'attack';
    let pose, sway = 0, swing = 0, lit = 0, k = 0, point = 0;
    if (atk) {
      k = strike(t);
      const up = Math.max(0, -k), hit = Math.max(0, k);
      pose = { ...idlePose(0), lean: -0.06 * up - 0.08 * hit, squash: -0.04 * (up + hit) };
      // Points at the sky, his arm straight up out in front of his nose; the moon goes up high
      // over his head like a lantern; and out comes a howl.
      point = Math.min(1, up * 1.6 + hit);
      // The upper arm goes out under his chin to the elbow; the forearm (drawn in front) goes
      // straight up in front of his nose.
      pose.nearHand = point >= 0.5 ? [lerp(7, 23, point), lerp(-1, -15, point)] : [lerp(7, 14, point * 2), lerp(-1, -8, point * 2)];
      pose.nearBend = 1;
      pose.farHand = [lerp(18, 3, point), lerp(-8, -19, point)];
      pose.farGrip = lerp(0.1, -0.3, point);
      pose.headTilt = -0.14 * up - 0.4 * hit;
      pose.mouth = hit > 0.3 ? 'howl' : up > 0.3 ? 'o' : 'smile';
      pose.eyes = hit > 0.3 ? 'shut' : 'open';
      pose.brow = up > 0.3 ? -0.6 : 0;
      lit = hit;
      swing = up * 4 - hit * 3;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 4, lift: 3, bounce: 1.4, swing: 2 });
      pose.farHand = [18, -8 - pose._s * 0.5];
      pose.nearHand = [7 - pose._s * 2, -1];
      sway = -pose._s * 2;
      swing = Math.sin(t * TAU * 2) * 1.5;
    } else {
      pose = idlePose(t);
      pose.farHand = [18, -8];
      pose.nearHand = [7, -1];
      // A yawn, once a breath. It is very late, and he has been up all night.
      if (Math.floor(t * 4) === 2) { pose.mouth = 'o'; pose.eyes = 'shut'; pose.headTilt = -0.1; }
      swing = wave(t) * 1;
    }
    pose.farBend = 1;
    if (pose.farGrip === 0) pose.farGrip = 0.1;
    const look = wolfLook(col, { wag: sway * 0.04, trousers: null, face: { ears: false } });
    look.sleeve = col.main;
    look.body = nightshirt(col, sway);
    look.hat = nightcap(F.fur, swing);
    look.farItem = moonStick(col, lit);
    // The forearm, pointing at the sky, and one finger.
    look.front = (c, J) => {
      if (point < 0.5) return;
      const e = J.P.nearHand, hd = [lerp(7, 28, point), lerp(-1, -38, point)], w = J.L.armW;
      circle(c, e[0], e[1], w * 0.62, col.main, { light: false, sd: 1 });
      limb(c, [e, hd], w, col.main);
      circle(c, hd[0], hd[1], w * 0.62, F.fur, { light: false, sd: 1.2 });
      limb(c, [[hd[0] + 0.5, hd[1] - 2], [hd[0] + 1.6, hd[1] - 7]], 2.2, F.fur, { lw: 1.6 });
    };
    folk(ctx, look, pose);
    // Stars, out of the sky and onto whoever was being pointed at.
    if (atk && t >= 0.5 && t < 0.85) {
      const u = (t - 0.5) / 0.35;
      for (let i = 0; i < 3; i++) {
        const a = -1.5 + i * 0.6, d = 6 + u * 12;
        star(ctx, 30 + Math.cos(a) * d, -66 + Math.sin(a) * d * 0.7 + u * 10, 5.6 * (1 - u * 0.3), F.moon, { lw: 1.6, light: F.moonLight, shade: F.moonDark, sd: 1.2 });
      }
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Night Runner (cavalry): a lean werewolf on all fours, scarf streaming. The wolf is the mount.
// ---------------------------------------------------------------------------------------------------

const runner = {
  w: 136, h: 96,
  draw(ctx, p) { at(ctx, 0, 0, 0, (c) => runnerDraw(c, p), 1.08); },
};

// A leg that tapers from a thick top to a thin ankle, bending smoothly through its joints, on a
// big soft paw.
function dogLeg(ctx, pts, w0, w1, fill, pawRot = 0) {
  const S = sampleSmooth(pts, 3);
  const build = (b) => smoothPath(b, stripOutline(S, [w0, lerp(w0, w1, 0.6), w1, w1]));
  paint(ctx, build, fill, { sd: 1.4, light: false });
  const e = pts[pts.length - 1];
  ellipse(ctx, e[0] + 2, e[1] - 0.4, 5, 3, fill, { sd: 1, light: false, rot: pawRot });
  line(ctx, [[e[0] + 3.4, e[1] - 2], [e[0] + 3.6, e[1] + 0.6]], shade(fill, -0.42), 0.9);
}

function runnerDraw(ctx, p) {
  const col = p.color, t = p.t || 0, walk = p.anim === 'walk', atk = p.anim === 'attack';
  const fur = F.lean;
  // fa, ha: front and hind leg angles [far, near] (0 down, above 0 forward). fb, hb: how bent.
  let x = 0, bob = 0, pitch = 0, stretch = 0, wag = 0, k = 0, jaw = 0, tongue = true, flap = 0;
  let fa = [0.05, -0.05], ha = [0.05, -0.05], fb = [0, 0], hb = [0, 0];
  let earTilt = -0.15, brow = 0, eyesK = 'open', streaming = true;
  if (walk) {
    // A gallop: gathered (all four paws under the middle), then stretched out flat, then again.
    const a = t * TAU;
    const g = (ph) => Math.sin(a + ph);
    fa = [g(0.25) * 0.8, g(0) * 0.8];
    ha = [-g(-0.55) * 0.75, -g(-0.8) * 0.75];
    fb = [Math.max(0, Math.cos(a + 0.25)), Math.max(0, Math.cos(a))];
    hb = [Math.max(0, -Math.cos(a - 0.55)), Math.max(0, -Math.cos(a - 0.8))];
    stretch = g(0) * 0.07;
    bob = -2.5 - g(0.4) * 2.2;
    pitch = -g(-0.2) * 0.06;
    wag = -0.55 + g(0) * 0.12;
    earTilt = -0.55;
    flap = a * 2;
  } else if (atk) {
    // A pounce: a crouch with the bottom wiggling, a leap, and a landing.
    k = strike(t);
    const up = Math.max(0, -k), go = Math.max(0, k);
    x = -3 * up + 13 * go;
    bob = 4.5 * up - 9 * go;
    pitch = 0.1 * up - 0.2 * go;
    fa = [-0.25 * up + 1.25 * go, -0.35 * up + 1.15 * go];
    fb = [0.6 * up + 0.15 * go, 0.7 * up + 0.1 * go];
    ha = [0.35 * up - 0.85 * go, 0.25 * up - 0.95 * go];
    hb = [0.6 * up, 0.5 * up];
    stretch = 0.1 * go - 0.05 * up;
    wag = up > 0.2 ? Math.sin(t * 70) * 0.35 * up : -0.6 * go;
    jaw = go > 0.3 ? 0.7 : 0;
    tongue = go < 0.3;
    earTilt = up > 0 ? 0.15 : -0.35 * go;
    brow = up > 0.2 || go > 0.2 ? 1 : 0;
    flap = t * TAU * 3;
    streaming = up > 0.2 || go > 0.2;
  } else {
    const b = wave(t);
    bob = b * 0.6;
    wag = Math.cos(t * TAU * 2) * 0.35;
    eyesK = 'open';
    streaming = false;
  }
  const bodyY = -26;
  const sx = 1 + stretch;
  ctx.save();
  ctx.translate(x, bob);
  ctx.translate(4, bodyY); ctx.rotate(pitch); ctx.translate(-4, -bodyY);

  const shoulder = [12 * sx, bodyY + 2], hip = [-13 * sx, bodyY + 1];
  // Front legs: elbow, a wrist that bends, and the paw. Hind legs: a thick thigh, the knee
  // forward, the hock back the way a dog's goes, and the paw.
  const frontLeg = (i, near) => {
    const f = near ? fur : shade(fur, -0.16), a = fa[i], b = fb[i];
    const s0 = [shoulder[0] - (near ? 0 : 3), shoulder[1]];
    const el = reach(s0, a + 0.14, 9.5);
    const wr = reach(el, a - b * 1.7 - 0.18, 7.5 - b * 1.5);
    const paw = reach(wr, a - b * 1.2 + 1.0, 3.6);
    dogLeg(ctx, [s0, el, wr, paw], near ? 7 : 6.4, near ? 4 : 3.6, f, -(a - b * 1.2) * 0.4);
  };
  const hindLeg = (i, near) => {
    const f = near ? fur : shade(fur, -0.16), a = ha[i], b = hb[i];
    const h0 = [hip[0] - (near ? 0 : 3), hip[1]];
    const knee = reach(h0, a + 0.75 + b * 0.5, 8.5);
    const hock = reach(knee, a - 0.62 - b * 0.4, 8);
    const paw = reach(hock, a + 0.12 + b * 0.9, 6);
    dogLeg(ctx, [h0, knee, hock, paw], near ? 9 : 8.2, near ? 4 : 3.6, f);
  };
  frontLeg(0, false);
  hindLeg(0, false);
  wolfTail(ctx, hip[0] - 4, bodyY - 3, wag + 0.9, fur, { pts: [[0, 0], [-7, -1], [-13, -4], [-17, -9], [-19, -15]], widths: [5, 8.5, 10, 9, 6.5] });

  // Neck and the knot of the scarf, where the long end comes from.
  const neck = [17 * sx, bodyY - 4], hc = [26 * sx, bodyY - 14];
  const knot = [neck[0] - 1, neck[1] - 4.5];

  // The scarf's long end: streaming out behind in the run and the pounce, wavy, with a fringe;
  // at rest it just hangs down over his shoulder.
  let sp;
  if (streaming) {
    sp = [knot];
    for (let j = 1; j <= 6; j++) sp.push([knot[0] - j * 6.4, knot[1] - 1 - j * 0.9 + Math.sin(flap - j * 1.1) * (0.6 + j * 0.85)]);
  } else {
    sp = [knot, [knot[0] - 3, knot[1] + 4], [knot[0] - 4.2, knot[1] + 10], [knot[0] - 3.4, knot[1] + 15.5]];
  }
  const drawEnd = () => {
    const sb = (b) => roundPath(b, stripOutline(sp, [5.2, 4.6], {}), 1.4);
    paint(ctx, sb, col.main, { shade: col.dark, sd: 1.4, light: false, outline: false });
    clipped(ctx, sb, (c) => { for (let j = 1; j < sp.length; j += 2) { const q = sp[j]; c.beginPath(); ellipsePath(c, q[0], q[1], 2.4, 2.4); c.fillStyle = col.light; c.fill(); } });
    paint(ctx, sb, null, { lw: 2 });
    const e = sp[sp.length - 1], e0 = sp[sp.length - 2];
    const dx = e[0] - e0[0], dy = e[1] - e0[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    for (let i = -1.5; i <= 1.5; i += 1) line(ctx, [[e[0] - uy * i * 1.3, e[1] + ux * i * 1.3], [e[0] - uy * i * 1.3 + ux * 3, e[1] + ux * i * 1.3 + uy * 3]], col.main, 1.2);
  };
  if (streaming) drawEnd();

  // The body: deep chest, tucked waist, a shirt in the player color, torn at the back.
  const torso = (b) => smoothPath(b, [[-19 * sx, bodyY - 2], [-12 * sx, bodyY - 7], [4 * sx, bodyY - 8], [17 * sx, bodyY - 7], [21 * sx, bodyY + 1], [15 * sx, bodyY + 9], [2 * sx, bodyY + 5], [-11 * sx, bodyY + 6], [-20 * sx, bodyY + 3]]);
  paint(ctx, torso, fur, { sd: 3, outline: false });
  clipped(ctx, torso, (c) => {
    c.beginPath();
    const hemX = -6 * sx;
    c.moveTo(30, bodyY - 14); c.lineTo(hemX + 1, bodyY - 14);
    for (let i = 0; i <= 6; i++) c.lineTo(hemX + (i % 2 ? -3 : 0.5), bodyY - 10 + i * 3.4);
    c.lineTo(30, bodyY + 12); c.closePath();
    c.fillStyle = col.main; c.fill();
    c.fillStyle = col.dark; c.fillRect(-30, bodyY + 4, 60, 8);
    c.fillStyle = col.light; c.fillRect(hemX + 2, bodyY - 8, 26, 1.6);
    c.beginPath(); ellipsePath(c, 18 * sx, bodyY + 3, 5, 5); c.fillStyle = F.pale; c.fill();
  });
  paint(ctx, torso, null);

  // Neck and a big friendly head, tongue out.
  limb(ctx, [neck, hc], 11.5, fur);
  at(ctx, hc[0], hc[1], pitch * -0.5 + (atk ? -0.1 * Math.max(0, k) : 0.08), (c) => {
    wolfFace(c, { r: 12.2, P: { mouth: jaw > 0 ? 'open' : tongue ? 'tongue' : 'smile', brow, eyes: eyesK } }, { fur, earTilt, tongueSway: walk ? 2.2 : 0.6 });
  });
  // The scarf round his neck: a band that wraps it, and a knot on the near side.
  const nd = [hc[0] - neck[0], hc[1] - neck[1]], nl = Math.hypot(nd[0], nd[1]), nx = nd[0] / nl, ny = nd[1] / nl;
  const bc = [neck[0] + nx * 3, neck[1] + ny * 3], px = -ny, py = nx;
  limb(ctx, [[bc[0] - px * 6.2, bc[1] - py * 6.2], [bc[0] + nx * 1.6, bc[1] + ny * 1.6], [bc[0] + px * 6.2, bc[1] + py * 6.2]], 5, col.main, { smooth: true, lw: 2 });
  line(ctx, [[bc[0] - px * 4 - nx * 1.2, bc[1] - py * 4 - ny * 1.2], [bc[0] + px * 4 - nx * 1.2, bc[1] + py * 4 - ny * 1.2]], col.light, 1.2);
  if (!streaming) drawEnd();
  circle(ctx, knot[0], knot[1], 2.8, col.main, { shade: col.dark, light: col.light, sd: 0.8, lw: 1.8 });

  frontLeg(1, true);
  hindLeg(1, true);
  ctx.restore();
  // Speed lines on the leap.
  if (atk && k > 0.5) for (let i = 0; i < 3; i++) line(ctx, [[-44 - i * 3 + x, -42 + i * 9 + bob], [-34 - i * 3 + x, -42 + i * 9 + bob]], OUTLINE, 1.4);
}

// ---------------------------------------------------------------------------------------------------
// Door Knocker (ram): huge, polite, and very loud. Only knocks on buildings.
// ---------------------------------------------------------------------------------------------------

const doorKnocker = {
  w: 156, h: 116,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color, atk = p.anim === 'attack';
    const KS = 0.86, LEG = 8.5, kb = knockBottom(KS), kr = KNOCK.r * KS;
    // Where the knocker is (the middle of its plate, body space), how its ring swings, and whether
    // it is up behind his head. At rest it stands on the ground in front of him: it is heavy.
    let pose, wag, lift = 0, kx = 18, ky = 0, swing = 0, behind = false, ouch = false, knock = -1;
    const rest = (P) => { kx = 18; ky = LEG - P.bob - kb; P.nearHand = [kx - kr * 0.8, ky - kr * 0.55]; P.farHand = [kx + kr * 0.8, ky - kr * 0.7]; };
    if (atk) {
      const k = strike(t), u = Math.max(0, -k), g = Math.max(0, k);
      if (u > 0.2) {
        // Up it goes, over his head, both paws on the ring. He leans back under the weight.
        pose = { ...idlePose(0), lean: -0.1 - 0.12 * u, squash: -0.05 * u, headX: 2.5, headTilt: 0.04, brow: 1, mouth: u > 0.8 ? 'grit' : 'o' };
        kx = lerp(1, -3, u); ky = lerp(-47, -51, u);
        const rc = ky + (KNOCK.hinge + KNOCK.ring - 0.6) * KS;
        pose.nearHand = [kx - KNOCK.ring * KS, rc + 1];
        pose.farHand = [kx + KNOCK.ring * KS, rc];
        behind = true;
        swing = 0.25 * u;
        wag = 0.3;
      } else {
        // Then down and forward, plate first, at door height, with all of him behind it. KNOCK.
        pose = { ...idlePose(0), lean: 0.18 * g, squash: -0.03 * g, nearFoot: [3.5 + g * 4, 0], farFoot: [-3 - g * 1.5, 0], brow: 1, mouth: g > 0.5 ? 'open' : 'flat' };
        rest(pose);
        kx = lerp(kx, 33, g); ky = lerp(ky, -24, g);
        pose.nearHand = [kx - kr * 0.95, ky + kr * 0.45];
        pose.farHand = [kx - kr * 0.6, ky + kr * 0.8];
        swing = -0.55 * g;
        ouch = g > 0.9;
        knock = t >= 0.5 && t < 0.72 ? (t - 0.5) / 0.22 : -1;
        lift = g > 0.9 ? 3 : 0;
        wag = -0.1;
      }
    } else if (p.anim === 'walk') {
      // Carried in front, a slow heavy waddle. The ring swings in time.
      pose = walkPose(t, { stride: 4, bounce: 1.6, swing: 0, lean: 0.06 });
      kx = 18; ky = -10.5;
      pose.nearHand = [kx - kr * 0.95, ky + 1];
      pose.farHand = [kx + kr * 0.95, ky];
      swing = Math.sin(t * TAU * 2) * 0.4;
      wag = Math.cos(t * TAU * 2) * 0.15;
    } else {
      // Leaning on it, paws folded on top, very pleased with it.
      pose = idlePose(t, { breath: 0.9 });
      rest(pose);
      wag = Math.cos(t * TAU * 2) * 0.2;
      pose.eyes = 'happy';
    }
    pose.nearBend = -1;
    const look = wolfLook(col, { fur: F.big, wag, face: { browW: 1.3 } });
    Object.assign(look, { headR: 12, bodyW: 30, bodyH: 22, legLen: LEG, legW: 8, armLen: 19, armW: 7.4 });
    look.sleeve = F.shirt;
    look.body = waistcoat(col, { rip: [-8, -13] });
    look.overBody = (c, J) => bowTie(c, 4, -J.L.bodyH + 1.5, col.dark, 1.2);
    look.hat = bowler(col, lift);
    // The knocker, kept upright against his lean.
    const draw = (c, J) => {
      at(c, kx, ky, -J.P.lean, (k) => {
        knocker(k, 0, 0, KS, swing, ouch);
        if (knock >= 0) {
          // Knock knock: lines out of the plate, and a little star where it hit.
          for (let i = 0; i < 6; i++) {
            const a = -1.3 + i * 0.52, d0 = kr + 3 + knock * 3, d1 = kr + 8 + knock * 5;
            line(k, [[Math.cos(a) * d0 + 2, Math.sin(a) * d0], [Math.cos(a) * d1 + 2, Math.sin(a) * d1]], OUTLINE, 2);
          }
          star(k, kr + 3, -kr * 0.9, 4.4 - knock * 1.5, F.moonLight, { lw: 1.4, light: false, shade: F.moon });
        }
      });
    };
    if (behind) {
      const back = look.back;
      look.back = (c, J) => { back(c, J); draw(c, J); };
    } else look.beforeNear = draw;
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), 1.36);
  },
};

// ---------------------------------------------------------------------------------------------------
// Howlitzer (catapult): a gramophone horn on wheels. One werewolf howls in, a puff of sound comes out.
// ---------------------------------------------------------------------------------------------------

// The horn: narrow at n, flaring out to a bell at b. Petals alternate the player color and cream,
// so a gold player's horn is still gold and not just brass; the rim and the stem are brass.
function horn(ctx, n, b, bellR, col, wob = 0) {
  const dx = b[0] - n[0], dy = b[1] - n[1], len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  const width = (u) => 2.2 + (bellR - 2.2) * Math.pow(u, 3) * (1 + wob);
  const pt = (u, s) => [n[0] + ux * len * u + nx * width(u) * s, n[1] + uy * len * u + ny * width(u) * s];
  const N = 14;
  const build = (c) => {
    c.moveTo(...pt(0, -1));
    for (let i = 1; i <= N; i++) c.lineTo(...pt(i / N, -1));
    for (let i = N; i >= 0; i--) c.lineTo(...pt(i / N, 1));
    c.closePath();
  };
  paint(ctx, build, F.shirt, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    // Petals: a band each, alternating.
    const bands = 6;
    for (let j = 0; j < bands; j++) {
      if (j % 2 === 0) continue;
      const s0 = -1 + (2 * j) / bands, s1 = -1 + (2 * (j + 1)) / bands;
      c.beginPath();
      c.moveTo(...pt(0, s0));
      for (let i = 1; i <= N; i++) c.lineTo(...pt(i / N, s0));
      for (let i = N; i >= 0; i--) c.lineTo(...pt(i / N, s1));
      c.closePath();
      c.fillStyle = col.main; c.fill();
    }
    // The stem end is brass, where it meets the pipe.
    c.beginPath(); c.moveTo(...pt(0, -1.4)); c.lineTo(...pt(0.22, -1.4)); c.lineTo(...pt(0.22, 1.4)); c.lineTo(...pt(0, 1.4)); c.closePath();
    c.fillStyle = F.brass; c.fill();
    c.fillStyle = alpha(OUTLINE, 0.16);
    c.beginPath(); c.moveTo(...pt(0, 0.3)); for (let i = 1; i <= N; i++) c.lineTo(...pt(i / N, 0.3)); for (let i = N; i >= 0; i--) c.lineTo(...pt(i / N, 1)); c.closePath(); c.fill();
    c.fillStyle = alpha('#ffffff', 0.35);
    c.beginPath(); c.moveTo(...pt(0, -0.85)); for (let i = 1; i <= N; i++) c.lineTo(...pt(i / N, -0.85)); for (let i = N; i >= 0; i--) c.lineTo(...pt(i / N, -0.65)); c.closePath(); c.fill();
  });
  paint(ctx, build, null);
  // The bell's open end: a brass rim round a dark throat, the player color painted inside.
  const rot = Math.atan2(uy, ux);
  const rr = width(1);
  ellipse(ctx, b[0], b[1], rr * 0.34, rr, F.brass, { rot, shade: F.brassDark, light: F.brassLight, sd: 1.4, lw: 2.2 });
  ellipse(ctx, b[0] + ux * 0.8, b[1] + uy * 0.8, rr * 0.24, rr * 0.8, col.dark, { rot, outline: false, shade: shade(col.dark, -0.3), light: false, sd: 2 });
  ellipse(ctx, b[0] + ux * 1.2, b[1] + uy * 1.2, rr * 0.1, rr * 0.34, '#2a2230', { rot, outline: false, shade: false, light: false });
}

const howlitzer = {
  w: 148, h: 104,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color, walk = p.anim === 'walk', atk = p.anim === 'attack';
    const spin = walk ? t * TAU : 0;
    const k = atk ? strike(t) : 0, up = Math.max(0, -k), go = Math.max(0, k);
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 0.9 : 0;
    const wob = atk && t >= 0.5 && t < 0.7 ? Math.sin(((t - 0.5) / 0.2) * Math.PI * 2) * 0.08 : 0;
    // The kick: the whole cart rocks back on its wheels when it goes off.
    const kick = atk && t >= 0.5 ? go : 0;
    const X = 5 - kick * 2;   // the cart sits a little forward, so the howler has room behind it
    const BELL = [X + 31, -60], NARROW = [X - 4, -42];
    ctx.save();
    ctx.translate(X - 16, -10); ctx.rotate(-0.035 * kick); ctx.translate(-(X - 16), 10);

    // Far wheels.
    wheel(ctx, X - 18, -11, 9.5, spin + 0.4, { wood: shade(F.wood, -0.2), rim: shade(F.darkwood, -0.2) });
    wheel(ctx, X + 20, -11, 9.5, spin + 0.4, { wood: shade(F.wood, -0.2), rim: shade(F.darkwood, -0.2) });

    ctx.save();
    ctx.translate(0, bob);
    at(ctx, X, 0, 0, (c) => {
      // The gramophone cabinet, painted in the player color, with a crank on its side.
      const box = (b) => rrectPath(b, -27, -33, 54, 22, 3);
      paint(c, box, col.main, { shade: col.dark, light: col.light, sd: 3 });
      clipped(c, box, (cc) => {
        cc.fillStyle = F.wood; cc.fillRect(-30, -34, 60, 4); cc.fillRect(-30, -14.5, 60, 4);
        line(cc, [[-30, -30], [30, -30]], OUTLINE, 1.2); line(cc, [[-30, -14.5], [30, -14.5]], OUTLINE, 1.2);
        rrectPath(cc, -22, -27.5, 20, 11, 2); cc.strokeStyle = col.dark; cc.lineWidth = even(cc, 1.4); cc.stroke();
        rrectPath(cc, 2, -27.5, 20, 11, 2); cc.stroke();
      });
      paint(c, box, null);
      for (const x of [-23, 23]) circle(c, x, -14.5, 1.4, F.brass, { lw: 1, light: false, shade: false });
      // The record: black, with the player color in the middle. It turns when it rolls.
      ellipse(c, 2, -34, 19, 3.6, '#2a2430', { lw: 2, shade: false, light: '#4a4452', ld: 0.8 });
      ellipse(c, 2, -34, 6, 1.4, col.main, { lw: 1, shade: false, light: false });
      at(c, 2, -34, 0, (r) => { const a = spin * 2; line(r, [[Math.cos(a) * 9, Math.sin(a) * 1.6], [Math.cos(a) * 15, Math.sin(a) * 2.8]], '#6a6474', 1); });
      // The crank.
      const ca = walk ? t * TAU * 2 : atk ? t * 8 : 0.8;
      limb(c, [[14, -22], [14 + Math.cos(ca) * 6, -22 + Math.sin(ca) * 6]], 2, IRON, { lw: 1.6 });
      circle(c, 14 + Math.cos(ca) * 6, -22 + Math.sin(ca) * 6, 1.8, F.darkwood, { lw: 1.4, light: false });
      circle(c, 14, -22, 1.8, F.brass, { lw: 1.4, light: false, shade: false });
      // The bracket, and the pipe back to the mouthpiece.
      limb(c, [[4, -35], [8, -47]], 2.6, F.brassDark, { lw: 1.8 });
      limb(c, [[-4, -42], [-15, -46], [-25, -40], [-28, -30]], 3.2, F.brass, { smooth: true, lw: 2 });
      rpoly(c, [[-32, -28], [-25, -28], [-26.5, -32], [-29.5, -32]], 0.8, F.brassDark, { lw: 1.6, light: false });
      // A pennant on the back, for morale.
      limb(c, [[-22, -33], [-22, -58]], 1.8, F.darkwood, { lw: 1.6 });
      flag(c, -21, -58, 12, 7, col.main, walk ? t * 2 : t, { shape: 'pennant', dark: col.dark, light: col.light, amp: 1.3 });
    });
    horn(ctx, NARROW, BELL, 21, col, wob);
    ctx.restore();
    // Near wheels.
    wheel(ctx, X - 16, -10, 10.5, spin);
    wheel(ctx, X + 22, -10, 10.5, spin);
    ctx.restore();

    // The howler, at the back. Earmuffs: it is very loud in there.
    let pose;
    if (walk) {
      pose = walkPose(t, { swing: 0, lean: 0.22 });
      pose.nearHand = [12, -9]; pose.farHand = [11, -10];
    } else if (atk) {
      pose = { ...idlePose(0), lean: lerp(0, -0.24, up) + go * 0.2, squash: -0.07 * up, headTilt: -0.3 * up + 0.1 * go };
      pose.nearHand = [lerp(8, 4, up), lerp(-6, -12, up)];
      pose.farHand = [lerp(-4, -7, up), lerp(-4, -9, up)];
      pose.mouth = go > 0.3 ? 'howl' : 'flat';
      pose.eyes = go > 0.3 || up > 0.5 ? 'shut' : 'open';
    } else {
      pose = idlePose(t);
      pose.nearHand = [7, -6]; pose.farHand = [-4, -4];
    }
    const look = wolfLook(col, { wag: 0.35 + Math.cos(t * TAU * 2) * (walk ? 0.2 : 0.25), face: { cheeks: atk ? up * 0.8 : 0 } });
    look.body = tornShirt(F.shirt, F.shirtDark, F.shirtLight, { seed: 7 });
    look.overBody = (c, J) => {
      const w = J.L.bodyW, h = J.L.bodyH;
      for (const [x0, x1] of [[w * 0.34, w * 0.16], [-w * 0.06, -w * 0.24]]) limb(c, [[x0, 2], [x1, -h + 0.5]], 2.2, col.main, { lw: 1.6 });
      chestTuft()(c, J);
    };
    look.hat = (c, H) => {
      const r = H.r;
      limb(c, [[-r * 0.62, -r * 0.5], [-r * 0.2, -r * 1.05], [r * 0.5, -r * 0.62]], 2, IRON, { smooth: true, lw: 1.6 });
      circle(c, -r * 0.6, -r * 0.42, r * 0.38, col.main, { shade: col.dark, light: col.light, sd: 1.2, lw: 2 });
      circle(c, r * 0.52, -r * 0.56, r * 0.3, col.dark, { light: false, sd: 1, lw: 2 });
    };
    at(ctx, -43, 0, 0, (c) => folk(c, look, pose), 0.9);

    // The puff of sound: one big cream cloud bursts out of the bell, then breaks up, shrinks, and
    // scatters. Opaque, all of it, and bold rings of sound round it.
    if (atk && t >= 0.5 && t < 0.9) {
      const u = (t - 0.5) / 0.4, ux = 0.89, uy = -0.46, nx = -uy, ny = ux;
      const B = [BELL[0] + 2, BELL[1] - 1];
      const d = 8 + u * 8, cx = B[0] + ux * d, cy = B[1] + uy * d;
      for (const [a, b, r] of [[-2, -9, 6], [-2, 9, 6], [5, -8.5, 6.8], [5, 8.5, 6.8], [11, 0, 6.6], [3, 0, 9.4]]) {
        const sc = 1 + u * 0.7, x = cx + (ux * a + nx * b) * sc, y = cy + (uy * a + ny * b) * sc;
        circle(ctx, x, y, r * (1 - 0.5 * u), F.shirtLight, { lw: 2, light: false, shade: F.woolShade, sd: 1.5 });
      }
      if (u < 0.6) {
        const ang = Math.atan2(uy, ux);
        for (let i = 0; i < 2; i++) {
          ctx.beginPath();
          ctx.arc(cx, cy, 17 + i * 5.5 + u * 5, ang - 0.85, ang + 0.85);
          ctx.lineWidth = even(ctx, 2.6 - i * 0.4); ctx.lineCap = 'round'; ctx.strokeStyle = OUTLINE; ctx.stroke();
        }
      }
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Alpha: the biggest, proudest wolf. Chest out, a cape, a rosette, a ruff, and a crown (small).
// ---------------------------------------------------------------------------------------------------

function alphaBody(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    // Fur, with a great silver chest, puffed right out.
    const build = (b) => roundPath(b, [[-w * 0.42, -h], [w * 0.44, -h], [w * 0.66, -h * 0.42], [w * 0.5, 2.5], [-w * 0.52, 2.5]], 6);
    paint(c, build, F.alpha, { outline: false, sd: 3 });
    clipped(c, build, (cc) => { cc.beginPath(); ellipsePath(cc, w * 0.4, -h * 0.55, w * 0.34, h * 0.5); cc.fillStyle = F.silver; cc.fill(); });
    paint(c, build, null);
    for (let i = 0; i < 3; i++) line(c, [[w * 0.3 + i * 2.6, -h * 0.78 + i * 1.2], [w * 0.36 + i * 2.6, -h * 0.62 + i * 1.2]], shade(F.silver, -0.25), 1);
    // A vest in the player color, torn at the hem, open over the chest.
    const n = 5, hem = [];
    for (let i = 0; i <= n; i++) hem.push([lerp(w * 0.22, -w * 0.52, i / n), 1 + (i % 2 ? -3.2 : 0.4), 0.5]);
    const vest = (b) => roundPath(b, [[-w * 0.42, -h + 0.5, 5], [w * 0.08, -h + 0.5, 2], [w * 0.16, -h * 0.5, 2], ...hem], 3);
    paint(c, vest, col.main, { shade: col.dark, light: col.light, sd: 3 });
    // A belt, and Best in Show, big, on the chest.
    rrect(c, -w * 0.52, -4.6, w * 1.06, 4.2, 1.2, F.midnight, { lw: 1.8, light: false, sd: 1 });
    rosette(c, w * 0.4, -h * 0.5, 1.6, col);
  };
}

// The cape, in the player color, flaring out behind. Body space. sway moves its hem.
function cape(c, J, col, sway) {
  const w = J.L.bodyW, h = J.L.bodyH, hem = J.L.legLen - 2, s = sway;
  const back = -w * 1.5 + s;
  const build = (b) => {
    b.moveTo(w * 0.05, -h + 0.5);
    b.quadraticCurveTo(-w * 0.7, -h - 1 + s * 0.2, back, hem - 3);
    for (let i = 0; i < 4; i++) {
      const x0 = lerp(back, -w * 0.2 + s * 0.3, i / 4), x1 = lerp(back, -w * 0.2 + s * 0.3, (i + 1) / 4);
      b.quadraticCurveTo((x0 + x1) / 2, hem + 2 + (i % 2) * 1.5, x1, hem - 1 + i * 0.6);
    }
    b.lineTo(w * 0.1, -h * 0.4);
    b.closePath();
  };
  paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 4 });
  clipped(c, build, (cc) => {
    for (const x of [-0.45, -0.85]) line(cc, [[w * x * 0.4, -h + 2], [w * x * 1.3 + s * 0.6, hem]], col.dark, 1.2, { smooth: true });
    cc.fillStyle = GOLD; cc.fillRect(back - 10, hem - 3.5, w * 2.5, 2);
  });
  paint(c, build, null);
}

const alphaUnit = {
  w: 124, h: 112,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color, atk = p.anim === 'attack';
    let pose, k = 0, wag, sway;
    if (atk) {
      k = strike(t);
      pose = { ...idlePose(0), lean: k * 0.16, squash: k < 0 ? -k * 0.05 : -k * 0.03, brow: 1, mouth: k > 0.3 ? 'open' : 'grit' };
      // Both paws right up and back, then down in one great swipe.
      // Both paws up and back behind his head (never across his face), then down in one great swipe.
      pose.nearHand = k < 0 ? [lerp(7, -12, -k), lerp(-5, -36, -k)] : [lerp(7, 19, k), lerp(-5, -1, k)];
      pose.farHand = k < 0 ? [lerp(-5, -14, -k), lerp(-4, -30, -k)] : [lerp(-5, 13, k), lerp(-4, -6, k)];
      pose.nearFoot = [3.5 + Math.max(0, k) * 3, 0];
      wag = -0.1;
      sway = -k * 3;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 4.4, bounce: 1.4, swing: 3.4, lean: -0.04 });
      pose.headTilt = -0.08;
      wag = Math.cos(t * TAU * 2) * 0.2;
      sway = -3 - Math.sin(t * TAU) * 4.5;
    } else {
      // Paws on hips, elbows back, chest out, chin up. The whole idle is a pose for a portrait.
      pose = idlePose(t, { breath: 0.9 });
      pose.nearHand = [-8, -5];
      pose.farHand = [-11, -4];
      pose.nearBend = 1;
      pose.farBend = 1;
      pose.lean = -0.12;
      pose.headTilt = -0.15;
      wag = Math.cos(t * TAU * 2) * 0.22;
      sway = wave(t) * 1.2;
    }
    const look = wolfLook(col, { fur: F.alpha, wag, tip: F.silver, face: { pale: F.silver, browW: 1.3 } });
    Object.assign(look, { headR: 12, bodyW: 23, bodyH: 20, legLen: 8.5, legW: 7, armLen: atk && k < 0 ? lerp(17, 25, -k) : 17, armW: 6.6 });
    look.body = alphaBody(col);
    const tail = look.back;
    look.back = (c, J) => { cape(c, J, col, sway); tail(c, J); };
    look.overBody = (c, J) => {
      const h = J.L.bodyH;
      // The ruff: a magnificent mane round the neck, wider than his shoulders, in pointed tufts
      // no two the same.
      paint(c, (b) => ruffPath(b, -1, -h + 1.5, 15, 6.8, 13, 0.32, 3), F.ruff, { sd: 2.2, light: shade(F.ruff, 0.3), ld: 1 });
      paint(c, (b) => ruffPath(b, 3, -h + 2.5, 8.5, 4, 9, 0.3, 7), shade(F.ruff, 0.16), { lw: 1.6, light: false, sd: 1 });
    };
    look.hat = littleCrown;
    if (atk) look.front = (c, J) => { if (k > 0.2) claws(c, J.P.nearHand, 0.6, 1.1); };
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), 1.4);
    // Claw marks, where the swipe went.
    if (atk && t >= 0.5 && t < 0.75) {
      for (let i = 0; i < 3; i++) line(ctx, [[26 + i * 5, -62 + i * 2], [42 + i * 4, -46 + i * 2], [48 + i * 2, -24 + i * 2]], F.white, 2.2, { smooth: true });
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Wolf in Sheep's Clothing (sheep): zipped into a costume. Tiptoes. Throws the hood back to bite.
// ---------------------------------------------------------------------------------------------------

// A woolly edge through pts: each side bulges outward in a little scallop. Points go round
// counterclockwise on screen (up the front, back over the top), so outward is to the right.
function woollyPath(c, pts, puff = 0.35) {
  const n = pts.length;
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const k = (a[2] ?? puff) * l;
    c.quadraticCurveTo((a[0] + b[0]) / 2 - (dy / l) * k, (a[1] + b[1]) / 2 + (dx / l) * k, b[0], b[1]);
  }
  c.closePath();
}

// The costume: a round fleece body down to the knees, curls in the wool, and a wide zip down the
// front in the player color, with a gold pull. The wolf's own tail pokes out of the back seam.
function sheepCostume(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    const build = (b) => fleecePath(b, 0.5, -h * 0.44, w * 0.74, h * 0.74, 11, 0.2, 0.3);
    paint(c, build, F.wool, { shade: F.woolShade, sd: 3.4, light: '#ffffff', ld: 1.4, outline: false });
    clipped(c, build, (cc) => {
      // Curls.
      cc.lineWidth = even(cc, 1.1); cc.lineCap = 'round'; cc.strokeStyle = F.woolShade;
      for (const [x, y] of [[-9, -14], [-4, -5], [-11, -3], [-5, -18], [-1, 2]]) { cc.beginPath(); cc.arc(x, y, 2.3, 0.4, Math.PI * 1.6); cc.stroke(); }
      // The zip panel.
      const z0 = w * 0.16, z1 = w * 0.58;
      const zip = (b) => { b.moveTo(z0, -h - 4); b.lineTo(z1, -h - 4); b.quadraticCurveTo(z1 + 4, -h * 0.4, z1 - 1, 9); b.lineTo(z0 - 3, 9); b.quadraticCurveTo(z0 + 2, -h * 0.4, z0, -h - 4); b.closePath(); };
      paint(cc, zip, col.main, { shade: col.dark, light: col.light, sd: 1.6, ld: 1, lw: 1.6 });
      // The teeth, down the middle.
      const zx = (y) => lerp(z0, z1, 0.5) + 1.6 * Math.sin(((y + h) / (h + 9)) * Math.PI) - 1.4 * ((y + h) / (h + 9));
      for (let y = -h - 2; y < 9; y += 2) { const x = zx(y); cc.fillStyle = '#e6e8ee'; cc.fillRect(x - 1.3 + ((y / 2) & 1 ? 0.6 : -0.6), y, 2.6, 1.1); }
    });
    paint(c, build, null);
  };
}

// The hood, in head space: a roll of wool all round the face, a sheep's face on the forehead,
// big white eyes, and floppy ears out to the sides. The wolf's ears are squashed in underneath.
function sheepHood(c, H) {
  const r = H.r, S = (x, y, k) => [x * r, y * r, k];
  const O = 0.3, I = 0.06;
  const pts = [
    S(0.94, -0.7, O), S(0.62, -1.3, O), S(-0.12, -1.52, O), S(-0.86, -1.26, O), S(-1.36, -0.6, O), S(-1.42, 0.22, O),
    S(-1.06, 0.92, O), S(-0.4, 1.22, O), S(0.32, 1.12, I),
    S(0.14, 0.72, I), S(-0.3, 0.26, I), S(-0.34, -0.3, I), S(-0.04, -0.72, I), S(0.46, -0.9, I),
  ];
  paint(c, (b) => woollyPath(b, pts), F.wool, { shade: F.woolShade, light: '#ffffff', sd: 2.6, ld: 1 });
  for (const [x, y] of [[-0.8, -0.5], [-0.95, 0.35], [-0.35, -1.0]]) { c.beginPath(); c.arc(x * r, y * r, r * 0.2, 0.4, Math.PI * 1.6); c.lineWidth = even(c, 1.1); c.strokeStyle = F.woolShade; c.stroke(); }
  // The sheep: ears first, then its face, then a woolly topknot.
  const sx = r * 0.2, sy = -r * 1.34;
  ellipse(c, sx - r * 0.7, sy + r * 0.12, r * 0.42, r * 0.17, F.hoof, { rot: -0.55, lw: 1.8, light: false, sd: 0.8 });
  ellipse(c, sx + r * 0.72, sy + r * 0.14, r * 0.42, r * 0.17, shade(F.hoof, 0.12), { rot: 0.55, lw: 1.8, light: false, sd: 0.8 });
  at(c, sx, sy, 0.1, (f) => {
    ellipse(f, 0, 0, r * 0.62, r * 0.5, F.hoof, { lw: 2, light: shade(F.hoof, 0.35), ld: 1, sd: 1.2 });
    for (const [x, k] of [[-r * 0.2, 1], [r * 0.24, 0.86]]) {
      circle(f, x, -r * 0.06, r * 0.21 * k, F.white, { lw: 1.4, light: false, shade: false });
      dot(f, x + r * 0.06, -r * 0.04, r * 0.08 * k, OUTLINE);
    }
    f.beginPath(); f.arc(r * 0.06, r * 0.18, r * 0.12, Math.PI * 0.2, Math.PI * 0.8);
    f.lineWidth = even(f, 1.1); f.lineCap = 'round'; f.strokeStyle = '#f0c8cf'; f.stroke();
  });
  paint(c, (b) => fleecePath(b, sx - r * 0.06, sy - r * 0.5, r * 0.36, r * 0.2, 6, 0.4), F.wool, { lw: 1.8, light: false, sd: 0.8 });
}

// A hoof. On tiptoe in the walk: up on the very ends, the way you sneak past a farmer.
function hoof(tip) {
  return (c, x, y, near) => {
    const f = near ? F.hoof : shade(F.hoof, -0.14);
    if (tip) {
      rpoly(c, [[x - 1.9, y - 5.2], [x + 1.9, y - 5.2], [x + 1.4, y], [x - 1.4, y]], 0.8, f, { lw: 2, light: false, sd: 0.8 });
      line(c, [[x, y - 3.6], [x, y - 0.6]], shade(f, 0.35), 0.9);
    } else {
      rpoly(c, [[x - 2.6, y - 4.5], [x + 2.6, y - 4.5], [x + 3.4, y], [x - 2.2, y]], 1, f, { lw: 2, light: false, sd: 1 });
      line(c, [[x + 0.7, y - 3], [x + 0.9, y - 0.4]], shade(f, 0.35), 0.9);
    }
  };
}

const sheep = {
  w: 108, h: 94,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color, atk = p.anim === 'attack', walk = p.anim === 'walk';
    let pose, wag, hood = 0, k = 0, jaw;
    if (atk) {
      k = strike(t);
      hood = t < 0.12 ? 0 : t < 0.3 ? ramp(t, 0.12, 0.3) : t < 0.84 ? 1 : 1 - ramp(t, 0.84, 1);
      const up = Math.max(0, -k), go = Math.max(0, k);
      // Hood off, a crouch, then the whole wolf lunges, jaws first.
      pose = { ...idlePose(0), lean: -0.06 * up + 0.3 * go, squash: up * 0.07 - go * 0.04, x: go * 5 };
      pose.nearHand = [lerp(7, 12, up) + go * 4, lerp(-9, -11, up) + go * 3];
      pose.farHand = [lerp(5, 10, up) + go * 7, lerp(-9, -13, up) + go * 1];
      pose.nearBend = 1;
      pose.nearFoot = [3.5 + go * 5, 0];
      pose.headX = go * 6;
      pose.headTilt = -0.06 * up + 0.08 * go;
      pose.mouth = go > 0.3 ? 'open' : hood > 0.5 ? 'grin' : 'smile';
      if (go > 0.3) jaw = 0.62 + 0.3 * go;
      pose.brow = hood > 0.5 ? 1 : 0;
      wag = 0.2 + up * 0.3;
    } else if (walk) {
      // Tiptoe, tiptoe: hunched, paws up under the chin, a look back. Nothing to see here.
      pose = walkPose(t, { stride: 3.4, lift: 7, bounce: 1.6, swing: 0, lean: 0.22 });
      pose.nearHand = [9, -17 + pose._s * 0.8];
      pose.farHand = [7, -18 - pose._s * 0.8];
      pose.look = -1;
      pose.headTilt = -0.08;
      pose.mouth = 'flat';
      pose.brow = -0.6;
      wag = Math.sin(t * TAU) * 0.15;
    } else {
      pose = idlePose(t);
      pose.nearHand = [6, -8];
      pose.farHand = [4, -8];
      pose.eyes = 'happy';
      pose.mouth = 'smile';
      wag = Math.cos(t * TAU * 2) * 0.25;
    }
    const off = hood > 0.5;
    const look = wolfLook(col, { trousers: null, wag, face: { ears: off, tufts: off, earTilt: off ? 0.1 : 0, jaw } });
    Object.assign(look, { bodyW: 22, bodyH: 19, legLen: 13.5, legW: 4.4, armLen: 15, armW: 5.4 });
    look.skin = F.fur;
    look.sleeve = F.wool;
    look.hand = F.hoof;
    look.trousers = '#5f5760';
    look.boot = hoof(walk);
    look.body = sheepCostume(col);
    // Only the very end of a wolf's tail, poking out of the back seam.
    look.back = (c, J) => wolfTail(c, -J.L.bodyW * 0.5, -J.L.bodyH * 0.46, wag - 0.35, F.fur, { size: 0.48 });
    look.beforeNear = (c, J) => {
      const h = J.L.bodyH;
      // A big bow in the player color, and a bell, as all the best sheep wear.
      circle(c, 4, -h + 6.6, 3.2, GOLD, { lw: 1.5, light: '#ffe9a0', sd: 0.8 });
      dot(c, 4, -h + 8.4, 0.9, OUTLINE);
      bowTie(c, 4, -h + 1.5, col.main, 1.75);
      rrect(c, 9.6, -h + 2.5, 3.2, 5.2, 1, GOLD, { lw: 1.2, light: false, shade: false });
    };
    look.hairBack = (c, H) => {
      // The hood, thrown back: a white puff behind the head.
      if (!off) return;
      paint(c, (b) => fleecePath(b, -H.r * 1.05, H.r * 0.5, H.r * 0.78, H.r * 0.6, 9, 0.24), F.wool, { shade: F.woolShade, sd: 2, light: false });
    };
    if (!off) look.hat = sheepHood;
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), 1.2);
  },
};

// ---------------------------------------------------------------------------------------------------
// Big Bad: a very large wolf in a waistcoat and a top hat. He huffs, and he puffs.
// ---------------------------------------------------------------------------------------------------

// The puff, in head space, starting at the lips (x, y) and going right. u 0..1: at 0 it is one big
// cream cloud right at his mouth; then it breaks up, shrinks, and scatters. Opaque all the way:
// see-through white goes muddy over grass. Wind lines, and the straw from somebody's house.
function gust(c, x, y, u) {
  for (let i = 0; i < 3; i++) {
    const f = i - 1, x0 = x + 3 + u * 6, len = 15 + u * 3;
    line(c, [[x0, y + f * 2.5], [x0 + len * 0.45, y + f * 5 - 1.4], [x0 + len, y + f * 8.5], [x0 + len + 3, y + f * 8.5 - 3.2]], OUTLINE, 2.2, { smooth: true });
  }
  const mid = [x + 10, y];
  for (const [dx, dy, r] of [[2, -4.5, 4.4], [2, 4.5, 4.4], [9, -6, 5.6], [9, 6, 5.6], [16, 0, 5], [7, 0, 7.6]]) {
    const ox = x + dx, oy = y + dy, a = Math.atan2(oy - mid[1], ox - mid[0] + 0.01);
    circle(c, ox + u * 7 + Math.cos(a) * u * 6, oy + Math.sin(a) * u * 6, r * (1 - 0.42 * u), F.shirtLight, { lw: 1.9, light: false, shade: F.woolShade, sd: 1.4 });
  }
  // Two straws and a stick, which used to be a house.
  for (const [dx, dy, a, len, fill] of [[14, -12, 0.5, 11, '#ecc75a'], [20, 11, -0.7, 10, '#ecc75a'], [24, -2, 1.9, 9, F.stick]]) {
    at(c, x + dx + u * 6, y + dy * (1 + u * 0.4), a + u * 3, (s) => {
      limb(s, [[-len / 2, 0], [len / 2, 0]], 2.4, fill, { lw: 1.6 });
      line(s, [[len / 2 - 1, 0], [len / 2 + 2, -1.8]], fill === F.stick ? F.stick : '#c99a2e', 1.2);
    });
  }
}

// A shirt over a round belly, and a waistcoat in the player color stretched over it, its buttons
// doing their very best. A watch chain to the pocket.
function bigBadBody(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    const belly = (b) => smoothPath(b, [[-w * 0.44, -h], [w * 0.34, -h], [w * 0.6, -h * 0.66], [w * 0.84, -h * 0.26], [w * 0.74, 1.6], [w * 0.2, 4.8], [-w * 0.56, 2.6], [-w * 0.54, -h * 0.5]]);
    paint(c, belly, F.shirt, { shade: F.shirtDark, light: F.shirtLight, outline: false, sd: 3 });
    const edge = [[w * 0.06, -h - 3], [w * 0.36, -h * 0.5], [w * 0.62, -h * 0.28], [w * 0.72, -h * 0.06], [w * 0.62, 5.5]];
    clipped(c, belly, (cc) => {
      cc.beginPath();
      polyPath(cc, [[-w * 2, -h - 3], ...edge, [-w * 2, 6]]);
      cc.fillStyle = col.main; cc.fill();
      cc.fillStyle = col.dark; cc.fillRect(-w * 2, 0.6, w * 4, 6);
      cc.beginPath(); ellipsePath(cc, -w * 0.62, -h * 0.4, w * 0.24, h * 0.9); cc.fill();
      cc.beginPath(); ellipsePath(cc, w * 0.16, -h * 0.5, w * 0.18, h * 0.16); cc.fillStyle = col.light; cc.fill();
      line(cc, edge, OUTLINE, 1.6);
      // The points of the waistcoat, at the bottom.
      cc.beginPath(); polyPath(cc, [[w * 0.26, 0.6], [w * 0.56, 0.6], [w * 0.46, 4.6]]); cc.fillStyle = col.main; cc.fill();
      line(cc, [[w * 0.26, 0.6], [w * 0.46, 4.6], [w * 0.56, 0.6]], OUTLINE, 1.3);
    });
    paint(c, belly, null);
    for (const [x, y] of [[0.4, -0.44], [0.55, -0.27], [0.63, -0.09]]) circle(c, w * x, h * y, 1.5, GOLD, { lw: 1.1, light: false, shade: false });
    line(c, [[w * 0.55, -h * 0.27], [w * 0.2, -h * 0.1], [-w * 0.12, -h * 0.2]], GOLD, 1.3, { smooth: true });
    rrect(c, -w * 0.24, -h * 0.28, 5, 3, 0.8, col.dark, { lw: 1.1, light: false, shade: false });
  };
}

const bigbad = {
  w: 174, h: 120,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color, atk = p.anim === 'attack';
    let pose, wag, cheeks = 0, pucker = 0, lift = 0, puff = -1;
    if (atk) {
      if (t < 0.48) {
        // HUFF: in goes the breath. He leans back, swells up, and his cheeks blow up like balloons.
        const fill = ease(ramp(t, 0.1, 0.4));
        cheeks = fill;
        pose = { ...idlePose(0), lean: -0.24 * fill, squash: 0.09 * fill, headTilt: -0.14 * fill, brow: -0.5 * fill };
        pose.nearHand = [lerp(6, 13, fill), lerp(-3, -12, fill)];
        pose.farHand = [lerp(-5, -12, fill), lerp(-3, -15, fill)];
        pose.nearBend = 1;
        pose.mouth = 'flat';
        pose.eyes = fill > 0.4 ? 'shut' : 'open';
      } else {
        // PUFF: out it all comes. Lean in, lips in a great round O, the hat hops off his head.
        const go = 1 - ramp(t, 0.6, 1);
        cheeks = 0.55 * (1 - ramp(t, 0.5, 0.8));
        pucker = Math.max(0.35, go);
        pose = { ...idlePose(0), lean: 0.2 * go, squash: -0.05 * go, headTilt: 0.06 * go, brow: 1, x: 2 * go };
        pose.nearHand = [lerp(6, -4, go), lerp(-3, -6, go)];
        pose.farHand = [lerp(-5, -11, go), lerp(-3, -7, go)];
        pose.nearFoot = [3.5 + 3 * go, 0];
        pose.farFoot = [-3 - 2 * go, 0];
        pose.mouth = 'flat';
        lift = t < 0.75 ? 4 * (1 - ramp(t, 0.5, 0.75)) + 1.5 : 0;
        if (t < 0.9) puff = ramp(t, 0.5, 0.9);
      }
      wag = -0.1;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 4.6, bounce: 1.5, swing: 3.6, lean: 0.04 });
      wag = Math.cos(t * TAU * 2) * 0.2;
    } else {
      // Checks his pocket watch. He has places to blow down.
      pose = idlePose(t, { breath: 0.9 });
      pose.nearHand = [9, -11];
      pose.farHand = [-6, -4];
      pose.look = 0.6;
      pose.brow = 0.4;
      wag = Math.cos(t * TAU * 2) * 0.18;
    }
    const look = wolfLook(col, { fur: F.big, wag, face: { cheeks, pucker, browW: 1.4, ears: false } });
    Object.assign(look, { headR: 12.5, bodyW: 26, bodyH: 22, legLen: 8.5, legW: 7.4, armLen: 17, armW: 6.8 });
    look.sleeve = F.shirt;
    look.body = bigBadBody(col);
    look.overBody = (c, J) => {
      const h = J.L.bodyH;
      rpoly(c, [[-1, -h - 0.5], [7, -h - 0.5], [5, -h + 3], [3.5, -h + 9], [1.6, -h + 3]], 1, F.white, { lw: 1.6, light: false, sd: 1 });
    };
    const hat = topHat(col, F.big, lift);
    look.hat = (c, H) => { hat(c, H); if (puff >= 0) gust(c, H.r * 1.98, H.r * 0.34, puff); };
    if (!atk && p.anim !== 'walk') {
      // The pocket watch, on its chain from the waistcoat pocket.
      look.nearOver = true;
      look.nearItem = (c) => {
        line(c, [[-1, 1], [-8, 6], [-16, 4.6]], GOLD, 1.2, { smooth: true });
        circle(c, 0.5, -3.5, 4.4, GOLD, { lw: 1.6, light: '#ffe9a0', sd: 0.8 });
        circle(c, 0.5, -3.5, 3, F.white, { lw: 0.9, light: false, shade: false });
        line(c, [[0.5, -3.5], [0.5, -5.6], [1.9, -4.2]], OUTLINE, 0.9);
        rrect(c, -0.5, -9.4, 2, 1.8, 0.5, GOLD, { lw: 1, light: false, shade: false });
      };
    }
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), 1.42);
  },
};

// ---------------------------------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------------------------------

// Clapboard: a fill, a shade down the right, and plank lines across. Clipped to the shape.
function clapboard(ctx, build, x0, x1, y0, y1, fill, o = {}) {
  paint(ctx, build, fill, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    c.fillStyle = shade(fill, -0.16); c.fillRect(x1 - (x1 - x0) * 0.18, y0 - 10, (x1 - x0) * 0.4, y1 - y0 + 20);
    const step = o.step ?? 7;
    for (let y = y1 - step; y > y0; y -= step) line(c, [[x0 - 4, y + (o.tilt || 0) * (x0 - 4)], [x1 + 4, y + (o.tilt || 0) * (x1 + 4)]], shade(fill, -0.3), 1);
  });
  paint(ctx, build, null);
}

// A shutter hanging off its top hinge at x, y, swung out by a. Drawn in live(), where it creaks.
function hangingShutter(ctx, x, y, w, h, a, fill) {
  at(ctx, x, y, a, (c) => { rrect(c, 0, 0, w, h, 1, fill, { lw: 2, light: false, sd: 1 }); line(c, [[w / 2, 2], [w / 2, h - 2]], shade(fill, -0.3), 1); });
  dot(ctx, x, y, 1.2, IRON);
}

// A window with a moon-yellow light on, a frame, and shutters. o.hang: the right one has come off
// its bottom hinge, and is left to live(), where it swings.
function litWindow(ctx, x, y, w, h, o = {}) {
  if (o.shutters) {
    rrect(ctx, x - w / 2 - w * 0.45, y - h, w * 0.45, h, 1, o.shutters, { lw: 2, light: false, sd: 1 });
    if (o.hang === undefined) rrect(ctx, x + w / 2, y - h, w * 0.45, h, 1, o.shutters, { lw: 2, light: false, sd: 1 });
  }
  window(ctx, x, y, w, h, { lit: o.dark ? null : F.lamp, frame: o.frame || F.trim, glass: F.glass });
}

// A werewolf, waist up, for lookouts. Origin at x, y, scale s. throwing: he leans out, his arm right
// up and back behind his head (elbow out behind, never across his face), and a big stick in his
// paw. o.howl: nose to the sky. o.clipY: nothing of him below this line (the floor or the rail).
function lookout(ctx, x, y, s, col, throwing, o = {}) {
  const draw = (cc) => at(cc, x, y, 0, (c) => {
    const look = wolfLook(col);
    look.body = tornShirt(col.main, col.dark, col.light, { rip: false });
    look.overBody = chestTuft();
    look.back = null;
    look.sleeve = F.fur;
    const pose = { ...idlePose(0), farHand: [11, -7], nearHand: [9, -6], look: 1 };
    if (throwing) {
      Object.assign(pose, { lean: 0.22, nearHand: [-13, -31], nearBend: -1, nearGrip: -0.2, farHand: [14, -5], brow: 1, mouth: 'open' });
      look.armLen = 30;
      look.nearItem = (g) => stick(g, o.stick ?? 28, 4);
    } else if (o.howl) Object.assign(pose, { mouth: 'howl', eyes: 'shut', headTilt: -0.55 });
    else pose.mouth = 'tongue';
    folk(c, look, pose);
  }, s);
  if (o.clipY === undefined) draw(ctx);
  else clipped(ctx, (b) => polyPath(b, [[x - 80, o.clipY - 120], [x + 80, o.clipY - 120], [x + 80, o.clipY], [x - 80, o.clipY]]), draw);
}

// ---------------------------------------------------------------------------------------------------
// The Creaky Manor (keep): crooked, too many gables, shutters hanging off, a porch swing
// ---------------------------------------------------------------------------------------------------

function porchSwing(ctx, x, y, col) {
  for (const dx of [-11, 11]) line(ctx, [[x + dx, y - 26], [x + dx * 0.9, y - 6]], IRON, 1.2);
  rrect(ctx, x - 13, y - 9, 26, 7, 2, F.plank, { sd: 1.4, lw: 2 });
  rrect(ctx, x - 14, y - 2.5, 28, 4, 1.5, F.plankDark, { light: false, sd: 1 });
  ellipse(ctx, x - 5, y - 4.5, 6, 3, col.light, { lw: 1.6, light: false, sd: 1 });
  ellipse(ctx, x + 6, y - 4.5, 5, 2.8, F.moon, { lw: 1.6, light: false, sd: 1 });
}

function manor(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, active = (p.active || 0) > 0.25;
  const roof = col.main, roofDark = col.dark;

  // The crooked chimney at the back, and its friend.
  at(ctx, -44, -168, -0.08, (c) => { rrect(c, -7, -40, 14, 44, 2, F.brick, { sd: 2.4 }); stones(c, (b) => rrectPath(b, -7, -40, 14, 44, 2), -7, -40, 7, 4, { size: 5, color: alpha(OUTLINE, 0.3) }); rrect(c, -9, -44, 18, 6, 1.5, shade(F.brick, -0.15), { light: false, sd: 1.2 }); });
  at(ctx, 34, -160, 0.06, (c) => { rrect(c, -5, -28, 10, 30, 2, F.brick, { sd: 2 }); rrect(c, -7, -31, 14, 5, 1.5, shade(F.brick, -0.15), { light: false, sd: 1 }); });

  // The main house: two floors and an attic, leaning a little to the left.
  at(ctx, -6, 0, -0.025, (c) => {
    const body = (b) => rrectPath(b, -62, -152, 118, 152, 2);
    clapboard(c, body, -62, 56, -152, 0, F.siding);
    gable(c, -3, -148, 138, 62, roof, { shade: roofDark, rows: 5 });
    circle(c, -3, -176, 9, F.trim, { sd: 1.4, light: false });
    circle(c, -3, -176, 6.4, F.lamp, { shade: '#f0b040', light: false, lw: 1.6, sd: 2 });
    clipped(c, (b) => ellipsePath(b, -3, -176, 6.4, 6.4), (cc) => { cc.beginPath(); bitePath(cc, -3.6, -176, 4.2, -0.6, 2.4, 3.6); cc.fillStyle = F.midnight; cc.fill(); });
    litWindow(c, -36, -96, 14, 22, { shutters: F.midnight });
    litWindow(c, 26, -96, 14, 22, { shutters: F.midnight, hang: true });
    litWindow(c, 34, -40, 14, 22, { shutters: F.midnight });
    // A dormer with a gable of its own, because one was not enough.
    rrect(c, -46, -150, 20, 18, 1.5, F.siding, { sd: 1.6 });
    window(c, -36, -135, 9, 12, { lit: F.lamp, frame: F.trim });
    gable(c, -36, -148, 30, 16, roof, { shade: roofDark, rows: 2 });
    rrect(c, 16, -168, 17, 16, 1.5, F.siding, { sd: 1.4 });
    circle(c, 24.5, -159, 4.6, F.lamp, { lw: 1.8, shade: '#f0b040', light: false, sd: 1.4 });
    gable(c, 24.5, -166, 27, 14, roof, { shade: roofDark, rows: 2 });
  });

  // The left wing, with its own gable, leaning the other way.
  at(ctx, -88, 0, 0.03, (c) => {
    const wing = (b) => rrectPath(b, -22, -112, 40, 112, 2);
    clapboard(c, wing, -22, 18, -112, 0, shade(F.siding, -0.05));
    gable(c, -2, -108, 56, 42, roof, { shade: roofDark, rows: 3 });
    litWindow(c, -2, -66, 12, 20, { shutters: F.midnight });
    hangingShutter(c, 4, -86, 5.4, 20, -0.45, F.midnight);
    window(c, -2, -126, 8, 10, { lit: F.lamp, frame: F.trim, cross: false });
  });

  // The tower on the right: tall, round-ish, and leaning out to look.
  at(ctx, 84, 0, 0.035, (c) => {
    const tower = (b) => roundPath(b, [[-20, 2, 2], [-18, -166, 2], [18, -166, 2], [20, 2, 2]], 2);
    clapboard(c, tower, -20, 20, -166, 2, shade(F.siding, 0.04), { step: 8 });
    litWindow(c, 0, -110, 11, 18, {});
    litWindow(c, 0, -60, 11, 18, {});
    // The lookout, keeping watch behind the railing, his feet on the floor and not through it.
    // When the Manor shoots, he leans right out over the rail with a big stick up behind him.
    for (const x of [-20, 20]) limb(c, [[x, -177], [x, -206]], 2.4, F.plankDark);
    if (!active) lookout(c, 1, -156, 0.8, col, false, { clipY: -166 });
    beam(c, -24, -166, 24, -166, 4.5, F.plankDark);
    for (const x of [-20, -10, 0, 10, 20]) limb(c, [[x, -168], [x, -176]], 1.8, F.trim, { lw: 1.6 });
    beam(c, -24, -177, 24, -177, 3, F.trim);
    cone(c, 0, -203, 48, 38, roof, { shade: roofDark, light: col.light, rows: 3 });
    if (active) {
      lookout(c, 5, -160, 0.88, col, true, { clipY: -176, stick: 30 });
      beam(c, -24, -177, 24, -177, 3, F.trim);
    }
  });

  // The porch: a deck, posts, a sloped roof in the player color, steps, and the swing.
  rrect(ctx, -104, -8, 182, 8, 2, F.plankDark, { sd: 2 });
  for (const x of [-100, -60, 22, 70]) limb(ctx, [[x, -6], [x, -44]], 3.4, F.trim);
  for (let x = -54; x < 70; x += 6) if (x < -26 || x > 8) limb(ctx, [[x, -8], [x, -20]], 1.6, F.trim, { lw: 1.4 });
  beam(ctx, -58, -20, -26, -20, 3, F.trim);
  beam(ctx, 8, -20, 70, -20, 3, F.trim);
  porchSwing(ctx, -80, -16, col);
  // The front door, with a flap in it for the ones who forgot their key.
  const dx = -9;
  door(ctx, dx, -8, 20, 34, { wood: F.midnight });
  rrect(ctx, dx - 6, -18, 12, 9, 2, shade(F.midnight, 0.2), { lw: 1.6, light: false, sd: 1 });
  circle(ctx, dx, -37, 3, F.brass, { lw: 1.4, sd: 0.8, light: F.brassLight });
  for (const [y, w] of [[-4, 28], [0, 34]]) rrect(ctx, dx - w / 2, y, w, 4, 1, F.stone, { lw: 1.6, light: false, sd: 1 });
  rrect(ctx, dx - 10, -9.5, 20, 3, 1, col.light, { lw: 1.4, light: false, shade: false });
  // The porch roof.
  const pr = (b) => roundPath(b, [[-110, -42, 2], [80, -42, 2], [76, -56, 2], [-104, -58, 2]], 2);
  paint(ctx, pr, roof, { shade: roofDark, light: col.light, sd: 3 });
  clipped(ctx, pr, (c) => { for (let x = -104; x < 80; x += 9) line(c, [[x, -58], [x - 2, -42]], shade(roof, -0.28), 1); });
  paint(ctx, pr, null);
  // A food bowl by the door, with a biscuit in it.
  ellipse(ctx, 24, -10, 7, 3, F.brass, { lw: 1.6, light: false, sd: 1 });
  biscuit(ctx, 24, -13, 3.2, { lw: 1.2 });
  // The weathervane: an arrow with a tail fin, and a big moon on top, of course.
  limb(ctx, [[-9, -210], [-9, -234]], 1.8, IRON, { lw: 1.6 });
  at(ctx, -9, -224, 0, (v) => {
    limb(v, [[-11, 0], [9, 0]], 2, IRON, { lw: 1.5 });
    poly(v, [[8, -3.6], [14.5, 0], [8, 3.6]], IRON, { lw: 1.5, light: false, shade: false });
    poly(v, [[-9, 0], [-15.5, -5], [-12.5, 0], [-15.5, 5]], F.moon, { lw: 1.5, light: false, shade: F.moonDark, sd: 0.8 });
  });
  dot(ctx, -9, -224, 1.6, F.brass);
  crescent(ctx, -9, -238.5, 7, { lw: 1.8, rot: -0.4 });

  cracks(ctx, hurt, [[-60, -140, 50, 40], [0, -130, 46, 40], [-100, -100, 30, 50], [66, -150, 30, 60], [-50, -70, 90, 30]], 141);
}

const keepArt = {
  w: 240, h: 260,
  draw(ctx, p) { rising(ctx, p, 228, 244, (c) => manor(c, p), keepArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    at(ctx, 84, 0, 0.035, (c) => flagpole(c, 0, -240, 12, p.color, loop(p.time, 1.3), { w: 18, fh: 10 }));
    // Chimney smoke, always: something is always cooking.
    smoke(ctx, -47, -214, p.time, 0.3, '#d8d2ca');
    // The shutter that came off its hinge, creaking in the breeze.
    const creak = 0.5 + Math.sin(p.time * 1.9) * 0.14 + Math.sin(p.time * 4.3) * 0.04;
    at(ctx, -6, 0, -0.025, (c) => hangingShutter(c, 33, -118, 6.3, 22, creak, F.midnight));
    if (p.hurt > 0.4) { smoke(ctx, -30, -150, p.time, p.hurt); smoke(ctx, 60, -120, p.time + 0.7, p.hurt); }
  },
};

// ---------------------------------------------------------------------------------------------------
// Kennel Club (barracks): a row of big dog houses with name plates, and a food bowl
// ---------------------------------------------------------------------------------------------------

// One dog house: plank walls, an arched door, a deep roof that hangs well over the walls, and a name
// plate with a picture on it, since not everybody reads.
function kennel(ctx, x, w, h, roofH, col, plate, o = {}) {
  const wood = o.wood || F.plank;
  const wall = (b) => rrectPath(b, x - w / 2, -h, w, h, 2);
  paint(ctx, wall, wood, { sd: 3 });
  clipped(ctx, wall, (c) => { for (let xx = x - w / 2 + 5.5; xx < x + w / 2; xx += 5.5) line(c, [[xx, -h], [xx, 0]], shade(wood, -0.28), 1); });
  paint(ctx, wall, null);
  // The door: a round arch, dark inside, and whoever lives there.
  const dw = w * 0.52, dh = h * 0.7;
  const doorB = (b) => { b.moveTo(x - dw / 2, 0); b.lineTo(x - dw / 2, -dh + dw / 2); b.arc(x, -dh + dw / 2, dw / 2, Math.PI, 0); b.lineTo(x + dw / 2, 0); b.closePath(); };
  paint(ctx, doorB, '#2e2836', { shade: false, light: false, outline: false });
  if (o.inside) clipped(ctx, doorB, (c) => o.inside(c, x, -dh * 0.5, dw));
  paint(ctx, doorB, null, { lw: 2.2 });
  gable(ctx, x, -h + 2, w + 8, roofH, col.main, { shade: col.dark, rows: 2 });
  rrect(ctx, x - 7, -h - roofH * 0.3 - 4, 14, 8, 1.5, F.trim, { lw: 1.6, light: false, sd: 1 });
  plate(ctx, x, -h - roofH * 0.3);
}

// A food bowl, side on, in the player color, heaped with biscuits.
function foodBowl(ctx, x, y, w, col) {
  const h = w * 0.36;
  ellipse(ctx, x, y - h, w / 2, w * 0.13, shade(col.dark, -0.2), { lw: 2, light: false, shade: false });
  for (const [dx, dy, r] of [[-0.24, -0.08, 0.17], [0.22, -0.06, 0.17], [-0.02, -0.12, 0.19], [-0.12, -0.3, 0.16], [0.12, -0.28, 0.15]]) biscuit(ctx, x + dx * w, y - h + dy * w, r * w, { bite: dx > 0.1 && dy < -0.2, lw: 1.3 });
  const bowl = (b) => { b.moveTo(x - w / 2, y - h); b.quadraticCurveTo(x, y - h + w * 0.18, x + w / 2, y - h); b.lineTo(x + w * 0.36, y); b.quadraticCurveTo(x, y + w * 0.06, x - w * 0.36, y); b.closePath(); };
  paint(ctx, bowl, col.main, { shade: col.dark, light: col.light, sd: 2, ld: 1.2 });
  line(ctx, [[x - w * 0.44, y - h * 0.5 + 0.6], [x + w * 0.44, y - h * 0.5 + 0.6]], col.light, 1.4);
  pawPrint(ctx, x + w * 0.04, y - h * 0.28, w * 0.09, col.dark);
}

function kennelClub(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // Three separate dog houses in a row, with room to walk between them.
  kennel(ctx, -40, 30, 32, 19, col, (c, x, y) => pawPrint(c, x, y, 5, OUTLINE), {
    // A muzzle, a nose, and a tongue, poking out to see who it is.
    inside: (c, x, y, dw) => {
      c.lineWidth = even(c, 1.4); c.lineCap = 'round'; c.strokeStyle = F.moon;
      for (const ex of [-3.4, 3.4]) { c.beginPath(); c.arc(x + ex, y - 2, 1.8, Math.PI * 1.15, Math.PI * 1.85); c.stroke(); }
      ellipse(c, x, y + 4.4, dw * 0.4, dw * 0.2, F.pale, { lw: 1.6, light: false, sd: 1 });
      ellipse(c, x, y + 3, dw * 0.16, dw * 0.1, F.nose, { lw: 1.2, light: false, shade: false });
      limb(c, [[x + 0.5, y + 6.5], [x + 1.4, y + 11]], 3.6, F.tongue, { lw: 1.4 });
    },
  });
  kennel(ctx, 40, 30, 32, 19, col, (c, x, y) => crescent(c, x, y, 3, { lw: 1 }), { wood: shade(F.plank, -0.08) });
  kennel(ctx, 0, 34, 38, 23, col, (c, x, y) => at(c, x, y, 0.6, (k) => limb(k, [[-4.5, 0], [4.5, 0]], 1.8, F.stick, { lw: 1.4 })), {
    wood: shade(F.plank, 0.06),
    // Happy eyes in the dark, and a cushion.
    inside: (c, x, y, dw) => {
      ellipse(c, x, y + 13, dw * 0.46, 3.5, col.light, { lw: 1.6, light: false, sd: 1 });
      c.lineWidth = even(c, 1.4); c.lineCap = 'round'; c.strokeStyle = F.moon;
      for (const ex of [-3, 3]) { c.beginPath(); c.arc(x + ex, y + 1, 1.8, Math.PI * 1.15, Math.PI * 1.85); c.stroke(); }
    },
  });
  rosette(ctx, 15, -42, 1.2, col);
  foodBowl(ctx, -20, 1, 17, col);
  cracks(ctx, hurt, [[-53, -28, 24, 24], [-13, -34, 26, 30], [29, -28, 24, 24]], 151);
}

const barracksArt = {
  w: 120, h: 130,
  draw(ctx, p) { rising(ctx, p, 118, 76, (c) => kennelClub(c, p), barracksArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 0, -58, 16, p.color, loop(p.time, 1.2), { w: 14, fh: 8 });
    // A tail sticking out of the right-hand kennel, wagging at everything.
    const wag = Math.sin(p.time * 9) * 0.35;
    wolfTail(ctx, 40, -6, 1.1 + wag, F.fur, { size: 0.7 });
    if (p.hurt > 0.4) smoke(ctx, -10, -60, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Howling Post (tower): a rocky spire, a perch on top, and a werewolf up there with sticks
// ---------------------------------------------------------------------------------------------------

function howlingPost(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, active = (p.active || 0) > 0.25;
  const spire = (b) => roundPath(b, [[-38, 3], [-33, -18], [-26, -30], [-29, -48], [-21, -62], [-19, -84], [-13, -96], [13, -98], [19, -80], [23, -66], [20, -50], [29, -36], [31, -16], [40, 3]], 3);
  paint(ctx, spire, F.rock, { shade: shade(F.rock, -0.22), sd: 7, ld: 2 });
  clipped(ctx, spire, (c) => {
    // Ledges, and the light catching their tops.
    for (const pts of [[[-29, -48], [-10, -44]], [[20, -50], [3, -56]], [[-26, -30], [-6, -24], [6, -28]], [[23, -66], [7, -72]], [[-19, -84], [-3, -80]], [[31, -16], [14, -12]]]) {
      line(c, pts, shade(F.rock, -0.4), 1.4);
      line(c, pts.map(([x, y]) => [x, y - 1.6]), shade(F.rock, 0.3), 1);
    }
  });
  paint(ctx, spire, null);
  // Grass, growing where grass can: on the ledges, and round the foot.
  for (const [x, y] of [[-18, -45.6], [12, -53.6], [-11, -81.6], [-31, 2], [33, 2], [24, -14]]) for (let i = -1; i <= 1; i++) limb(ctx, [[x + i * 2, y], [x + i * 3, y - 4.5 + Math.abs(i)]], 1.6, '#6fa64a', { lw: 1.4 });
  // A banner down the rock, in the player color, with a paw on it.
  banner(ctx, -2, -94, 20, 48, col.main, { foot: 'notch', shade: col.dark, bar: F.plankDark, emblem: (c, w) => pawPrint(c, 0, 0, w * 0.3, col.light) });
  // A bucket of spare sticks on a rope, for hauling up.
  line(ctx, [[22, -100], [31, -100], [31, -62]], ROPE, 1.2);
  for (const a of [-0.3, 0, 0.3]) at(ctx, 31, -56, a, (c) => limb(c, [[0, 0], [0, -14]], 1.8, F.stick, { lw: 1.6 }));
  rpoly(ctx, [[26, -60], [36, -60], [35, -50], [27, -50]], 1.5, IRON, { sd: 1.4, lw: 2 });
  // The perch, open to the sky, and the werewolf on it: howling, or throwing.
  lookout(ctx, 2, -96, 0.9, col, active, { howl: !active, stick: 22 });
  rrect(ctx, -28, -102, 56, 8, 2, F.plank, { sd: 2 });
  for (const x of [-24, -12, 12, 24]) limb(ctx, [[x, -102], [x, -113]], 1.8, F.plankDark, { lw: 1.6 });
  beam(ctx, -28, -113, 28, -113, 3, F.plankDark);
  cracks(ctx, hurt, [[-24, -90, 44, 30], [-24, -50, 48, 40]], 161);
}

const towerArt = {
  w: 110, h: 170,
  draw(ctx, p) { rising(ctx, p, 72, 160, (c) => howlingPost(c, p), towerArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, -24, -113, 40, p.color, loop(p.time, 1.2), { w: 15, fh: 9 });
    if (p.hurt > 0.4) smoke(ctx, -12, -110, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Biscuit Bakery (mine): a round oven, trays cooling, and the baker's hat on its hook
// ---------------------------------------------------------------------------------------------------

function bakery(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The chimney.
  at(ctx, -30, -40, -0.05, (c) => { rrect(c, -6, -42, 12, 46, 2, F.brick, { sd: 2 }); rrect(c, -8, -46, 16, 6, 1.5, shade(F.brick, -0.15), { light: false, sd: 1 }); });
  // The oven: a dome of clay, a brick arch, and the fire inside.
  const dome = (b) => { b.moveTo(-56, 0); b.bezierCurveTo(-56, -56, 12, -56, 12, 0); b.closePath(); };
  paint(ctx, dome, F.clay, { sd: 5, ld: 2 });
  clipped(ctx, dome, (c) => { for (let y = -8; y > -44; y -= 8) line(c, [[-60, y], [-22, y - 3], [16, y]], shade(F.clay, -0.25), 1.1, { smooth: true }); });
  paint(ctx, dome, null);
  const mouthB = (b) => { b.moveTo(-36, 0); b.lineTo(-36, -12); b.arc(-22, -12, 14, Math.PI, 0); b.lineTo(-8, 0); b.closePath(); };
  paint(ctx, mouthB, F.brick, { sd: 2 });
  const hole = (b) => { b.moveTo(-31, 0); b.lineTo(-31, -12); b.arc(-22, -12, 9, Math.PI, 0); b.lineTo(-13, 0); b.closePath(); };
  paint(ctx, hole, '#3a2a28', { shade: false, light: false });
  clipped(ctx, hole, (c) => { halo(c, -22, -2, 9, 7, F.ember); halo(c, -22, -1, 5, 4, F.glow); });
  paint(ctx, hole, null);
  rrect(ctx, -32, -8, 20, 3, 1, IRON, { lw: 1.4, light: false, shade: false });
  for (const x of [-27, -22, -17]) biscuit(ctx, x, -10, 2.2, { bite: false, lw: 1 });
  // The cooling rack under an awning in the player color.
  for (const x of [8, 54]) limb(ctx, [[x, 0], [x, -66]], 4.2, F.darkwood);
  const aw = (b) => { b.moveTo(2, -66); b.lineTo(58, -66); b.lineTo(55, -78); b.lineTo(6, -82); b.closePath(); };
  paint(ctx, aw, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
  motif(ctx, aw, 'stripes', alpha(col.light, 0.6), 4, { x0: 2, x1: 62, y0: -84, y1: -64 });
  paint(ctx, aw, null);
  for (const y of [-40, -20]) {
    beam(ctx, 10, y, 52, y, 4, F.darkwood, { light: false });
    for (let i = 0; i < 3; i++) biscuit(ctx, 18 + i * 13, y - 6, 5.8, { bite: y === -20 && i === 1, lw: 1.5 });
  }
  // The baker's hat, on a hook, waiting.
  line(ctx, [[54, -58], [49, -58], [49, -55]], IRON, 1.2);
  paint(ctx, (b) => fleecePath(b, 47, -61, 5.5, 4.5, 6, 0.3), F.white, { lw: 1.8, light: false, sd: 1 });
  rrect(ctx, 43, -57, 8, 4, 1, F.white, { lw: 1.6, light: false, sd: 0.8 });
  // A sack of flour, with a paw print on it where somebody leaned.
  paint(ctx, (b) => smoothPath(b, [[-56, 2], [-58, -10], [-54, -19], [-52, -22], [-55, -26], [-50, -26.5], [-46, -27], [-43, -25], [-45, -21], [-42, -12], [-42, 2]]), F.shirt, { sd: 2 });
  line(ctx, [[-53.5, -21.5], [-44.5, -21.5]], ROPE, 1.6);
  pawPrint(ctx, -49, -8, 3.4, alpha(F.biscuitDark, 0.7));
  cracks(ctx, hurt, [[-48, -40, 30, 26], [14, -60, 36, 14]], 171);
}

const mineArt = {
  w: 120, h: 120,
  draw(ctx, p) { rising(ctx, p, 116, 92, (c) => bakery(c, p), mineArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    smoke(ctx, -32, -90, p.time, 0.45, '#ece6dc');
    flagpole(ctx, 8, -82, 16, p.color, loop(p.time, 1.3), { w: 13, fh: 8 });
    // The fire, flickering.
    const f = 0.5 + 0.5 * Math.sin(p.time * 11) * Math.sin(p.time * 7.3);
    halo(ctx, -22, -3, 4 + f * 2, 3 + f, alpha(F.glow, 0.7));
    if (p.hurt > 0.4) smoke(ctx, 20, -60, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Moon Dial (special): a great stone dial, and a crescent moon for the pointer, in a nightcap
// ---------------------------------------------------------------------------------------------------

// The pointer's sleepy face, on the inside curve of the crescent. In the pointer's space.
function dialFace(c) {
  at(c, -2, -14, 0, (f) => {
    f.beginPath(); f.arc(-6, -2, 2.4, Math.PI * 0.1, Math.PI * 0.9);
    f.moveTo(6 + Math.cos(Math.PI * 0.1) * 2.4, -2 + Math.sin(Math.PI * 0.1) * 2.4); f.arc(6, -2, 2.4, Math.PI * 0.1, Math.PI * 0.9);
    f.lineWidth = even(f, 1.6); f.lineCap = 'round'; f.strokeStyle = OUTLINE; f.stroke();
    f.beginPath(); f.arc(0, 2, 3, Math.PI * 0.15, Math.PI * 0.85); f.stroke();
    halo(f, -9, 2, 2.6, 1.6, alpha('#ff6f6f', 0.45)); halo(f, 9, 2, 2.6, 1.6, alpha('#ff6f6f', 0.45));
  });
}

// The pointer: a crescent moon, sat on its back, wearing a nightcap on one horn. In dial space.
const dialMoon = (b) => bitePath(b, 0, -24, 26, -Math.PI / 2, 13, 22);
function dialPointer(c) {
  paint(c, dialMoon, F.moon, { shade: F.moonDark, light: F.moonLight, sd: 4, ld: 2 });
  dialFace(c);
  at(c, -22, -40, -0.5, (h) => {
    paint(h, (b) => { b.moveTo(-6, 2); b.quadraticCurveTo(-4, -10, 4, -16); b.quadraticCurveTo(10, -18, 12, -12); b.quadraticCurveTo(6, -10, 6, 2); b.closePath(); }, F.cap, { shade: F.capDark, light: F.capLight, sd: 1.6 });
    rrect(h, -7.5, -1, 15, 4, 1.5, F.moonLight, { lw: 1.6, light: false, shade: false });
    circle(h, 12.5, -11, 2.6, F.moonLight, { lw: 1.4, light: false, sd: 0.6 });
  });
}

function moonDial(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // Steps.
  rrect(ctx, -54, -10, 108, 12, 3, F.stoneDark, { sd: 2.4 });
  rrect(ctx, -44, -20, 88, 12, 3, F.stone, { sd: 2.4 });
  // The pedestal.
  const ped = (b) => roundPath(b, [[-16, -18, 2], [-12, -50, 2], [12, -50, 2], [16, -18, 2]], 2);
  paint(ctx, ped, F.stone, { sd: 4 });
  clipped(ctx, ped, (c) => { for (const x of [-8, 0, 8]) line(c, [[x, -50], [x * 1.25, -18]], shade(F.stone, -0.25), 1.1); });
  paint(ctx, ped, null);
  rrect(ctx, -20, -54, 40, 6, 2, F.stoneDark, { light: false, sd: 1.4 });
  // The dial: a stone rim round a face in the player color, with the hours marked round it in
  // bold, and the moon's own shadow falling across it, the way a sundial's does.
  ellipse(ctx, 0, -60, 50, 15, F.stone, { sd: 3, ld: 1.6 });
  const face = (b) => ellipsePath(b, 0, -61, 41, 11);
  paint(ctx, face, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
  clipped(ctx, face, (c) => {
    c.beginPath(); polyPath(c, [[-4, -63], [4, -63], [40, -54], [26, -50]]); c.fillStyle = shade(col.dark, -0.25); c.fill();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU, x0 = Math.cos(a) * 35, y0 = -61 + Math.sin(a) * 9.4, x1 = Math.cos(a) * 41, y1 = -61 + Math.sin(a) * 11;
      line(c, [[x0, y0], [x1, y1]], i % 3 ? col.light : F.white, i % 3 ? 1.6 : 2.6);
    }
  });
  paint(ctx, face, null);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, x = Math.cos(a) * 45.5, y = -60 + Math.sin(a) * 13;
    if (i % 2) circle(ctx, x, y, 2.2, F.moon, { lw: 1.2, light: false, shade: false });
    else crescent(ctx, x, y, 2.6, { lw: 1.1, rot: a });
  }
  at(ctx, 0, -66, 0, dialPointer);
  cracks(ctx, hurt, [[-12, -48, 24, 28], [-40, -18, 80, 8], [-30, -66, 60, 10]], 181);
}

const specialArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 108, 126, (c) => moonDial(c, p), specialArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // The moon glows, slowly, the flat way: a solid pale glow the shape of the moon that swells and
    // shrinks behind it, and short rays off its sides. See-through yellow over grass goes olive.
    const g = 0.5 + 0.5 * Math.sin(p.time * 1.7);
    at(ctx, 0, -66, 0, (c) => {
      for (const a of [-0.55, -0.15, 0.25, Math.PI + 0.55, Math.PI + 0.15, Math.PI - 0.25]) {
        const d0 = 31 + g * 1.5, d1 = 35 + g * 4;
        line(c, [[Math.cos(a) * d0, -24 + Math.sin(a) * d0], [Math.cos(a) * d1, -24 + Math.sin(a) * d1]], F.moonDark, 2.4);
      }
      at(c, 0, -24, 0, (h) => paint(h, (b) => bitePath(b, 0, 0, 26, -Math.PI / 2, 13, 22), F.moonLight, { outline: false, shade: false, light: false }), 1.12 + 0.06 * g);
      dialPointer(c);
    });
    for (let i = 0; i < 3; i++) {
      const u = loop(p.time + i * 0.9, 2.7);
      if (u < 0.4) sparkle(ctx, [-30, 28, 4][i], [-104, -96, -122][i], 5 * Math.sin((u / 0.4) * Math.PI), '#fffbe0');
    }
    flagpole(ctx, 50, -60, 26, p.color, loop(p.time, 1.2), { w: 13, fh: 8 });
    if (p.hurt > 0.4) smoke(ctx, -10, -60, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Dog Groomer (special2): a striped awning, a barber pole, a tub of bubbles, and a customer
// ---------------------------------------------------------------------------------------------------

function barberPole(ctx, x, y, h, col, phase) {
  const build = (b) => rrectPath(b, x - 4.5, y - h, 9, h, 4);
  paint(ctx, build, F.white, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    for (let i = -2; i < h / 7 + 2; i++) {
      const y0 = y - i * 7 + phase * 7;
      c.beginPath(); c.moveTo(x - 6, y0); c.lineTo(x + 6, y0 - 6); c.lineTo(x + 6, y0 - 9); c.lineTo(x - 6, y0 - 3); c.closePath();
      c.fillStyle = i % 2 ? col.main : F.red; c.fill();
    }
    c.fillStyle = alpha('#ffffff', 0.45); c.fillRect(x - 3, y - h, 1.6, h);
  });
  paint(ctx, build, null);
  for (const yy of [y - h, y]) rrect(ctx, x - 5.5, yy - 2.5, 11, 5, 2, GOLD, { lw: 1.6, light: '#ffe9a0', sd: 1 });
  circle(ctx, x, y - h - 4.5, 3, GOLD, { lw: 1.6, sd: 0.8 });
}

function groomer(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The shop.
  const shop = (b) => rrectPath(b, -40, -84, 86, 84, 2);
  clapboard(ctx, shop, -40, 46, -84, 0, F.trim, { step: 8 });
  rrect(ctx, -26, -110, 52, 20, 3, F.plank, { sd: 2 });
  // The sign: a comb and scissors.
  at(ctx, -8, -100, -0.3, (c) => { rrect(c, -6, -2, 12, 4, 1, F.white, { lw: 1.4, light: false, shade: false }); for (let i = -4; i <= 4; i += 2) line(c, [[i, 2], [i, 4.5]], OUTLINE, 1); });
  at(ctx, 10, -100, 0, (c) => { line(c, [[-5, -4], [5, 4]], IRON, 1.6); line(c, [[-5, 4], [5, -4]], IRON, 1.6); ring(c, -6, -5, 2, IRON, 1.4); ring(c, -6, 5, 2, IRON, 1.4); });
  for (const x of [-18, 18]) limb(ctx, [[x, -90], [x, -84]], 2, F.darkwood);
  // The window, and the door.
  window(ctx, -21, -26, 22, 30, { lit: F.lamp, frame: F.trim, glass: F.glass });
  door(ctx, 1, 0, 15, 32, { wood: F.midnight });
  pawPrint(ctx, 1, -20, 3.4, F.moon);
  // The striped awning in the player color, scalloped.
  const aw = (b) => {
    b.moveTo(-44, -84); b.lineTo(50, -84); b.lineTo(56, -64);
    for (let i = 7; i >= 0; i--) { const x0 = -50 + (i + 1) * (106 / 8), x1 = -50 + i * (106 / 8); b.quadraticCurveTo((x0 + x1) / 2, -57, x1, -64); }
    b.closePath();
  };
  paint(ctx, aw, F.white, { shade: false, light: false, outline: false });
  clipped(ctx, aw, (c) => {
    for (let i = 0; i < 8; i += 2) {
      c.beginPath(); c.moveTo(-44 + i * 11.75, -84); c.lineTo(-44 + (i + 1) * 11.75, -84); c.lineTo(-50 + (i + 1) * 13.25, -56); c.lineTo(-50 + i * 13.25, -56); c.closePath();
      c.fillStyle = col.main; c.fill();
    }
    c.fillStyle = alpha(OUTLINE, 0.16); c.fillRect(-60, -70, 120, 20);
  });
  paint(ctx, aw, null);
  barberPole(ctx, -50, -8, 46, col, 0);
  // The tub, the bubbles, and the customer, of whom only a tail with a bow on it can be seen.
  at(ctx, 10, 0, 0, (c) => {
    rpoly(c, [[4, -22], [44, -22], [40, 1], [8, 1]], 3, '#c7cfd9', { sd: 3, lw: 2.2 });
    line(c, [[5, -17], [43, -17]], shade('#c7cfd9', -0.25), 1.2);
    for (const x of [10, 38]) rrect(c, x - 2, 0, 4, 3, 1, IRON, { lw: 1.2, light: false, shade: false });
    for (const [x, y, r] of [[8, -24, 5], [15, -27, 6], [24, -26, 6.5], [33, -27, 6], [40, -24, 5], [20, -31, 4.6], [30, -32, 4.2]]) circle(c, x, y, r, F.bubble, { shade: F.bubbleShade, light: '#ffffff', lw: 1.6, sd: 1.2 });
    wolfTail(c, 26, -30, 0.95, F.fur, { size: 0.75 });
    at(c, 26, -40, 0, (k) => bowTie(k, 0, 0, F.red, 1));
    // A rubber duck, who is in charge.
    at(c, 41, -31, 0, (k) => {
      ellipse(k, 0, 0, 4, 2.8, '#ffd23f', { lw: 1.5, sd: 1, light: false });
      circle(k, 2.8, -3, 2.2, '#ffd23f', { lw: 1.4, light: false, sd: 0.6 });
      poly(k, [[4.6, -3.2], [7, -2.6], [4.6, -2]], '#ff9f2e', { lw: 1.1, light: false, shade: false });
      dot(k, 3.2, -3.6, 0.6, OUTLINE);
    });
  });
  cracks(ctx, hurt, [[-36, -80, 40, 30], [12, -80, 30, 36]], 191);
}

const special2Art = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 112, 114, (c) => groomer(c, p), special2Art); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // The pole turns, and bubbles go up.
    barberPole(ctx, -50, -8, 46, p.color, loop(p.time, 1.4));
    // Opaque bubbles that shrink away as they rise, rather than fading: see-through over grass
    // goes muddy.
    for (let i = 0; i < 4; i++) {
      const u = loop(p.time + i * 0.6, 2.4);
      circle(ctx, 24 + i * 7 + Math.sin(u * 6 + i) * 3, -34 - u * 40, (2 + i % 2) * (1 - u * 0.7), F.bubble, { lw: 1.2, light: '#ffffff', shade: false });
    }
    flagpole(ctx, 46, -84, 18, p.color, loop(p.time, 1.2), { w: 13, fh: 8, shape: 'pennant' });
    if (p.hurt > 0.4) smoke(ctx, -10, -84, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Money, crest, and the full moon
// ---------------------------------------------------------------------------------------------------

function currency(ctx, size) {
  const r = size * 0.4;
  at(ctx, 0, 0, -0.2, (c) => biscuit(c, 0, 0, r, { lw: Math.max(1.2, size * 0.055) }));
  if (size >= 20) for (const [dx, dy, s] of [[0.55, -0.62, 0.05], [0.72, -0.4, 0.04]]) dot(ctx, dx * size, dy * size, s * size, F.biscuitDark);
}

// A wolf sitting with its nose to the sky, howling: a bushy tail, a round haunch, one ear back,
// the jaw open, and a ruff at the throat. A silhouette for the crest and the moon. x, y is the
// ground under its front paws; s is its height.
const HOWLER = [
  [0.24, 0], [-0.44, 0], [-0.62, -0.02], [-0.72, -0.12], [-0.66, -0.17], [-0.5, -0.11], [-0.45, -0.27], [-0.36, -0.43],
  [-0.22, -0.55], [-0.15, -0.63], [-0.2, -0.72], [-0.27, -0.95], [-0.08, -0.84], [-0.02, -0.86], [0.2, -1.0], [0.29, -1.0],
  [0.28, -0.92], [0.16, -0.86], [0.23, -0.81], [0.04, -0.68], [0.11, -0.6], [0.03, -0.54], [0.1, -0.46], [0.05, -0.38],
  [0.1, -0.24], [0.12, -0.06],
];
function howlerSilhouette(c, x, y, s, fill, o = {}) {
  const build = (b) => roundPath(b, HOWLER.map(([a, k]) => [x + a * s, y + k * s]), s * 0.025);
  paint(c, build, fill, o.paint || { outline: false, shade: false, light: false });
}

function crest(ctx, size) {
  const s = size / 2, lw = Math.max(1.2, size * 0.045);
  const shield = (c) => roundPath(c, [[-s * 0.8, -s * 0.86, s * 0.14], [s * 0.8, -s * 0.86, s * 0.14], [s * 0.8, -s * 0.05, s * 0.3], [0, s * 0.95, s * 0.12], [-s * 0.8, -s * 0.05, s * 0.3]]);
  paint(ctx, shield, F.midnight, { lw, sd: s * 0.12, light: F.midnightLight, ld: s * 0.06 });
  clipped(ctx, shield, (c) => {
    circle(c, s * 0.3, -s * 0.36, s * 0.46, F.moon, { lw: Math.max(0.8, lw * 0.6), shade: F.moonDark, light: F.moonLight, sd: s * 0.1, ld: s * 0.05 });
    halo(c, -s, s * 0.62, s * 2, s * 0.5, F.midnightLight);
    if (size >= 20) for (const [x, y, r] of [[-s * 0.55, -s * 0.6, 0.07], [-s * 0.6, s * 0.05, 0.05], [s * 0.6, s * 0.35, 0.05]]) star(c, x, y, s * r * 2, F.moonLight, { outline: false, shade: false, light: false });
    howlerSilhouette(c, -s * 0.12, s * 0.62, s * 1.18, F.fur, { paint: { lw: Math.max(0.8, lw * 0.7), shade: F.furDark, light: false, sd: s * 0.06 } });
  });
  paint(ctx, shield, null, { lw });
}

// The full moon the Werewolves hang in the sky for their big moment. Middle at 0, 0, size across.
// Big, round, friendly, and if you look closely there is a wolf on it, howling back.
export function fullMoon(ctx, size) {
  const r = size * 0.46, lw = Math.max(1.4, size * 0.02);
  glow(ctx, 0, 0, r * 1.35, F.moonLight, 0.45);
  circle(ctx, 0, 0, r, F.moon, { lw, shade: F.moonDark, light: F.moonLight, sd: r * 0.12, ld: r * 0.06 });
  clipped(ctx, (b) => ellipsePath(b, 0, 0, r, r), (c) => {
    // Craters, soft, and the wolf, faint, sitting low on the left and howling back.
    for (const [x, y, k] of [[0.42, -0.42, 0.15], [0.5, 0.3, 0.11], [0.12, 0.62, 0.09], [-0.1, -0.7, 0.08]]) halo(c, x * r, y * r, k * r, k * r * 0.85, alpha(F.moonDark, 0.32));
    howlerSilhouette(c, -r * 0.22, r * 0.8, r * 0.92, alpha(F.moonDark, 0.4));
  });
  // A cheerful face, because it is that kind of moon.
  if (size >= 40) {
    ctx.lineWidth = even(ctx, Math.max(1.2, size * 0.014)); ctx.lineCap = 'round'; ctx.strokeStyle = alpha(OUTLINE, 0.6);
    for (const ex of [0.12, 0.52]) { ctx.beginPath(); ctx.arc(ex * r, -r * 0.16, r * 0.08, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(r * 0.32, 0, r * 0.12, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    halo(ctx, r * 0.02, r * 0.02, r * 0.09, r * 0.055, alpha('#ff8f8f', 0.4));
    halo(ctx, r * 0.66, r * 0.02, r * 0.09, r * 0.055, alpha('#ff8f8f', 0.4));
  }
}

export default {
  faction: 'werewolves',
  units: {
    conscript: scruff, archer: flinger, veteran: greymuzzle, mage: gazer, cavalry: runner,
    ram: doorKnocker, catapult: howlitzer, alpha: alphaUnit, sheep, bigbad,
  },
  // The wall is the kit's white picket fence, with the dog bowl and the chewed picket.
  buildings: { keep: keepArt, barracks: barracksArt, tower: towerArt, mine: mineArt, wall: wallGate('picket'), special: specialArt, special2: special2Art },
  currency,
  crest,
};
