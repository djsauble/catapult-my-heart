// Woodland Creatures: fur browns, autumn orange, bark, and moss. Small animals with strong
// opinions, backed by very large friends. Everyone here is an animal, a tree, or a home for one.
// The player color goes on what they wear (vests, saddle cloths, a knitted jumper, hard hats,
// pyjamas, a sash, a bandana) and on doors, roofs, and tablecloths. Fur and bark keep the
// faction's own colors, so two Woodland players still look like two different teams.

import {
  OUTLINE, TAU, lerp, ease, wave, strike, loop, hash, shade, alpha, at, clipped, even,
  paint, rrect, ellipse, circle, poly, rpoly, soft, blob, limb, line, beam, dot, eyes, mouth, flag, banner,
  sparkle, motif, star, rrectPath, ellipsePath, roundPath, smoothPath,
} from '../draw.js';
import {
  GOLD, ROPE, folk, along, idlePose, walkPose, chopPose, throwPose, beast, beastPose,
  saddleCloth, log, gable, door, flagpole, rising, cracks, smoke, wallGate,
} from './shared.js';

// The Woodland palette.
const W = {
  quill: '#6b4b34', face: '#e9c795', paw: '#c98f6a',
  cream: '#f4e3c3', pink: '#ef9e9a', nose: '#3a2a26',
  squirrel: '#a85a2a', tail: '#d68d4c',
  fox: '#e2782c', sock: '#4b3322',
  mouse: '#e2dbd6', steel: '#b9c3cf',
  wool: '#f3ebd9', ramFace: '#5a4842', ramLeg: '#4a3e3a', horn: '#d9bd86',
  beaver: '#8e5c35', beaverBelly: '#c4935f', beaverTail: '#4f3b2f', teeth: '#f4a640',
  bear: '#8c5b36', muzzle: '#d3a36c',
  skunk: '#3b3640', white: '#f7f2e6',
  bark: '#7c5537', barkDark: '#5b3d27', barkLight: '#a27a4f',
  twig: '#94653a', ring: '#ead098', wood: '#b98a55',
  leaf: '#6aa344', leafDark: '#4a8034', leafLight: '#98c95a', moss: '#7d9c3a',
  autumn: '#e07a2f', amber: '#eaa83a', rust: '#c75a2b',
  acorn: '#c98a3e', cap: '#7a5236',
  earth: '#9a7048', grass: '#78ad48', straw: '#e6c47c', honey: '#e9a21f',
  glass: '#3c3a4a', lamp: '#ffd36b', stone: '#aaa59c', stink: '#b5d36a',
  badger: '#8d8782', badgerDark: '#3b3539', pin: '#e0b884', flour: '#fffdf5',
  toad: '#a8924c', toadBelly: '#efe1a6', toadEye: '#f0b43a', reed: '#6f8f3a', cattail: '#7d4a2a',
  crow: '#3d3b4c', beak: '#e9a23a', turnip: '#f6efe2', turnipTop: '#a8529a',
};

// Turn a point round a center by a (radians, clockwise on screen).
function turn(pt, c, a) {
  const s = Math.sin(a), co = Math.cos(a), dx = pt[0] - c[0], dy = pt[1] - c[1];
  return [c[0] + dx * co - dy * s, c[1] + dx * s + dy * co];
}

// ---------------------------------------------------------------------------------------------------
// Little things: acorns, leaves, quills, fleece, bark
// ---------------------------------------------------------------------------------------------------

// An acorn, middle at x, y, s about its radius. Money, ammunition, and decoration.
function acorn(c, x, y, s, o = {}) {
  const lw = o.lw ?? (s < 4 ? 1.5 : 2.2);
  paint(c, (b) => {
    b.moveTo(x - s * 0.82, y - s * 0.25);
    b.quadraticCurveTo(x - s * 0.9, y + s * 0.85, x, y + s * 1.12);
    b.quadraticCurveTo(x + s * 0.9, y + s * 0.85, x + s * 0.82, y - s * 0.25);
    b.closePath();
  }, o.nut || W.acorn, { lw, sd: s * 0.32, ld: s * 0.2 });
  const cap = (b) => {
    b.moveTo(x - s * 1.02, y - s * 0.12);
    b.quadraticCurveTo(x - s, y - s, x, y - s);
    b.quadraticCurveTo(x + s, y - s, x + s * 1.02, y - s * 0.12);
    b.quadraticCurveTo(x, y + s * 0.14, x - s * 1.02, y - s * 0.12);
    b.closePath();
  };
  paint(c, cap, W.cap, { lw, sd: s * 0.22, light: s >= 5 });
  if (s >= 5) {
    clipped(c, cap, (cc) => { for (let i = -2; i <= 2; i++) line(cc, [[x + i * s * 0.42 - s * 0.3, y - s], [x + i * s * 0.42 + s * 0.3, y]], shade(W.cap, -0.3), 1); });
    paint(c, cap, null, { lw });
  }
  limb(c, [[x, y - s * 0.95], [x + s * 0.25, y - s * 1.4]], Math.max(1, s * 0.26), W.cap, { lw: Math.min(lw, 2) });
}

// A plain leaf with its stalk at x, y, pointing along rot (0 is up).
function leaf(c, x, y, rot, len, fill, o = {}) {
  at(c, x, y, rot, (cc) => {
    const w = len * (o.wide ?? 0.55);
    paint(cc, (b) => { b.moveTo(0, 0); b.quadraticCurveTo(w, -len * 0.4, 0, -len); b.quadraticCurveTo(-w, -len * 0.4, 0, 0); b.closePath(); }, fill, { lw: o.lw ?? 1.6, sd: len * 0.1, ld: len * 0.06 });
    if (len >= 7) line(cc, [[0, -len * 0.12], [0, -len * 0.75]], shade(fill, -0.3), 0.9);
  });
}

// An oak leaf, lobes and all. Stalk at x, y, pointing along rot.
const OAK = [[0.12, -0.1], [0.38, -0.22], [0.14, -0.36], [0.42, -0.5], [0.16, -0.62], [0.32, -0.78], [0.08, -0.9]];
function oakLeaf(c, x, y, rot, len, fill, o = {}) {
  const pts = [[0, 0.04], ...OAK, [0, -1.04], ...OAK.slice().reverse().map(([a, b]) => [-a, b])].map(([a, b]) => [a * len, b * len]);
  at(c, x, y, rot, (cc) => {
    limb(cc, [[0, 0], [0, len * 0.16]], Math.max(1, len * 0.06), shade(fill, -0.2), { lw: o.lw ?? 1.6 });
    paint(cc, (b) => smoothPath(b, pts), fill, { lw: o.lw ?? 1.8, sd: len * 0.08, ld: len * 0.05 });
    line(cc, [[0, 0], [0, -len * 0.8]], shade(fill, -0.32), o.vein ?? 1.1);
  });
}

// Quills: a spiky fan round cx, cy, from angle a0 to a1 (radians), n spikes.
function quillFan(c, cx, cy, rx, ry, a0, a1, n, spike, fill) {
  const pts = [];
  for (let i = 0; i <= n * 2; i++) {
    const a = a0 + (a1 - a0) * (i / (n * 2)), out = i % 2 === 1, k = out ? 1 + spike : 1;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, out ? 0.7 : 2]);
  }
  rpoly(c, pts, 1, fill, { sd: 2.4, ld: 1.4 });
  // Pale tips, the way real quills have them.
  for (let i = 1; i < n * 2; i += 2) {
    const a = a0 + (a1 - a0) * (i / (n * 2)), k = 1 + spike;
    line(c, [[cx + Math.cos(a) * rx * (k - 0.22), cy + Math.sin(a) * ry * (k - 0.22)], [cx + Math.cos(a) * rx * (k - 0.06), cy + Math.sin(a) * ry * (k - 0.06)]], '#e8d2b0', 1.3);
  }
}

// A woolly outline: scallops all the way round.
function fleecePath(c, cx, cy, rx, ry, n = 12, puff = 0.17) {
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
    if (i === 0) { c.moveTo(x, y); continue; }
    const m = ((i - 0.5) / n) * TAU;
    c.quadraticCurveTo(cx + Math.cos(m) * rx * (1 + puff), cy + Math.sin(m) * ry * (1 + puff), x, y);
  }
  c.closePath();
}

// Bark: a fill that looks round (a shade down the right, a highlight down the left) and grooves.
function barkFill(c, build, x0, w, o = {}) {
  const fill = o.fill || W.bark, top = o.top ?? -200, bottom = o.bottom ?? 4;
  paint(c, build, fill, { shade: false, light: false, outline: false });
  clipped(c, build, (cc) => {
    cc.fillStyle = shade(fill, -0.2); cc.fillRect(x0 + w * 0.7, top - 20, w, bottom - top + 40);
    cc.fillStyle = shade(fill, 0.18); cc.fillRect(x0 + w * 0.1, top - 20, w * 0.07, bottom - top + 40);
    const n = o.grooves ?? Math.max(3, Math.round(w / 11));
    const step = Math.max(8, (bottom - top) / 8);
    for (let i = 1; i < n; i++) {
      const x = x0 + (w * i) / n, pts = [];
      for (let y = bottom; y > top - step; y -= step) pts.push([x + Math.sin(y * 0.13 + i * 2.1) * 1.8, y]);
      line(cc, pts, shade(fill, -0.34), 1.2, { smooth: true });
    }
  });
  paint(c, build, null, { lw: o.lw });
}

// Hurt wood: pale gashes where chunks came off. Cracks do not show on dark bark, so these do.
function gashes(c, hurt, areas, seed = 1) {
  if (hurt < 0.3) return;
  const n = Math.ceil(hurt * 4);
  for (let i = 0; i < n; i++) {
    const a = areas[i % areas.length];
    const x = a[0] + hash(seed + i * 7) * a[2], y = a[1] + hash(seed + i * 11) * a[3], r = 3.2 + hash(seed + i) * 2.6;
    rpoly(c, [[x - r, y + r * 0.1], [x - r * 0.2, y - r * 0.7], [x + r, y - r * 0.3], [x + r * 0.3, y + r * 0.6]], 1, W.ring, { lw: 1.8, light: false, sd: 1.2 });
    line(c, [[x - r * 0.4, y - r * 0.1], [x + r * 0.5, y - r * 0.25]], shade(W.ring, -0.35), 0.9);
  }
}

// A slice of log, for a wheel: bark rim, pale wood, rings, and a crack that turns with it.
function logSlice(c, x, y, r, spin, far = false) {
  const k = far ? -0.18 : 0;
  circle(c, x, y, r, shade(W.bark, k), { sd: 1.6, ld: 1 });
  circle(c, x, y, r - 2.3, shade(W.ring, k), { lw: 1.2, light: false, sd: 1.4 });
  ring(c, x, y, r * 0.55, shade(W.ring, k - 0.25));
  ring(c, x, y, r * 0.28, shade(W.ring, k - 0.25));
  at(c, x, y, spin, (cc) => { line(cc, [[r * 0.2, 0], [r - 2.8, 0.5]], shade(W.ring, k - 0.5), 1.3); dot(cc, -r * 0.45, -r * 0.3, 1.1, shade(W.ring, k - 0.45)); });
  dot(c, x, y, 1.6, W.barkDark);
}

// A plain circle of line, no fill. For tree rings, spectacles, and signs.
function ring(c, x, y, r, color, w = 1) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.lineWidth = even(c, w);
  c.strokeStyle = color;
  c.stroke();
}

// Points along the same soft curve smoothPath() draws through pts (open), per points a segment.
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

// A fluffy tail along a centerline: widths run base to tip, and every other point puffs out.
// Gives the outline (for paint with smoothPath) and the centerline (for a stripe down the middle).
function tailShape(pts, widths, fluff = 0.22) {
  const S = sampleSmooth(pts, 3), n = S.length, left = [], right = [];
  const widthAt = (u) => { const f = u * (widths.length - 1), i = Math.min(widths.length - 2, Math.floor(f)); return lerp(widths[i], widths[i + 1], f - i); };
  let tx = 0, ty = -1;
  for (let i = 0; i < n; i++) {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    tx = (b[0] - a[0]) / l; ty = (b[1] - a[1]) / l;
    const w = widthAt(i / (n - 1)) / 2, k = i > 0 && i % 2 ? 1 + fluff : 1;
    left.push([S[i][0] - ty * w * k, S[i][1] + tx * w * k]);
    right.push([S[i][0] + ty * w * k, S[i][1] - tx * w * k]);
  }
  const e = S[n - 1], we = widths[widths.length - 1] / 2;
  const tip = [[e[0] + tx * we * 0.8 - ty * we * 0.6, e[1] + ty * we * 0.8 + tx * we * 0.6], [e[0] + tx * we * 1.15, e[1] + ty * we * 1.15], [e[0] + tx * we * 0.8 + ty * we * 0.6, e[1] + ty * we * 0.8 - tx * we * 0.6]];
  return { outline: [...left, ...tip, ...right.reverse()], mid: S };
}

// Paints a tail from tailShape(): fill, a lighter stripe, and an optional tip in another color.
function fluffyTail(c, pts, widths, fill, o = {}) {
  const { outline, mid } = tailShape(pts, widths, o.fluff ?? 0.22);
  const build = (b) => smoothPath(b, outline);
  paint(c, build, fill, { shade: o.shade ?? true, light: false, outline: false, sd: o.sd ?? 3 });
  clipped(c, build, (cc) => {
    if (o.stripe) line(cc, mid.slice(2, -2), o.stripe, o.stripeW ?? 4, { smooth: true });
    if (o.tip) { const e = mid[mid.length - 1]; cc.beginPath(); ellipsePath(cc, e[0], e[1], o.tipR ?? 8, o.tipR ?? 8); cc.fillStyle = o.tip; cc.fill(); }
  });
  paint(c, build, null, { lw: o.lw });
  return mid;
}

// Replays what beast() does to the canvas, so a tail can go behind its body.
function beastFrame(ctx, L, P, fn) {
  const len = L.bodyLen, pitch = P.pitch || 0;
  const pivot = pitch < 0 ? [-len * 0.34, 0] : [len * 0.3, 0];
  ctx.save();
  ctx.translate(P.x || 0, P.bob || 0);
  ctx.translate(pivot[0], pivot[1]); ctx.rotate(pitch); ctx.translate(-pivot[0], -pivot[1]);
  fn(ctx, { len, bh: L.bodyH, bodyY: -L.legLen - L.bodyH / 2 + 3 });
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------
// Hedgehog (conscript): a twig for a sword, an acorn cup for a helmet, and quills for everything else
// ---------------------------------------------------------------------------------------------------

function hedgehogFace(c, H) {
  const r = H.r, P = H.P;
  circle(c, -r * 0.05, -r * 0.74, r * 0.27, W.face, { sd: 1, light: false, lw: 2 });
  soft(c, [[-r * 0.72, -r * 0.3], [-r * 0.15, -r * 0.86], [r * 0.72, -r * 0.55], [r * 1.78, r * 0.08], [r * 1.86, r * 0.4], [r * 0.85, r * 0.8], [-r * 0.15, r * 0.94], [-r * 0.78, r * 0.45]], W.face, { sd: 2.4, ld: 1.4 });
  c.beginPath(); ellipsePath(c, r * 0.25, r * 0.4, r * 0.2, r * 0.12); c.fillStyle = alpha('#ff6f6f', 0.4); c.fill();
  eyes(c, r * 0.42, -r * 0.14, { gap: r * 0.44, r: 1.6, shut: P.eyes === 'shut', happy: P.eyes === 'happy', brow: P.brow, look: P.look });
  // A shiny black nose at the end of a long snout.
  circle(c, r * 1.8, r * 0.24, 2.5, OUTLINE, { outline: false, shade: false, light: false });
  dot(c, r * 1.74, r * 0.14, 0.7, '#ffffff');
  if (P.mouth !== 'none') mouth(c, r * 1.05, r * 0.6, P.mouth, r * 0.17);
}

// Half an acorn, worn as a helmet. It fits. Mostly.
function acornHelmet(c, H) {
  const r = H.r;
  const cap = (b) => {
    b.moveTo(-r * 0.98, -r * 0.48);
    b.quadraticCurveTo(-r * 0.95, -r * 1.42, r * 0.05, -r * 1.42);
    b.quadraticCurveTo(r * 0.98, -r * 1.38, r * 0.92, -r * 0.55);
    b.quadraticCurveTo(0, -r * 0.26, -r * 0.98, -r * 0.48);
    b.closePath();
  };
  paint(c, cap, W.cap, { sd: 2.2, ld: 1.4 });
  clipped(c, cap, (cc) => {
    for (let i = -3; i <= 3; i++) {
      line(cc, [[i * 4 - 4, -r * 1.5], [i * 4 + 4, -r * 0.3]], shade(W.cap, -0.3), 1);
      line(cc, [[i * 4 + 4, -r * 1.5], [i * 4 - 4, -r * 0.3]], shade(W.cap, -0.3), 1);
    }
  });
  paint(c, cap, null);
  limb(c, [[r * 0.05, -r * 1.38], [r * 0.32, -r * 1.85]], 2.6, W.cap);
}

// A twig with a leaf on it. Sharpened, a little. Held in grip space: up the blade is -y.
function twigSword(c) {
  limb(c, [[0, 6], [0.8, -6], [-0.5, -16], [0.6, -26]], 2.8, W.twig, { smooth: true });
  limb(c, [[0.3, -11], [4.5, -16]], 1.6, W.twig, { lw: 2 });
  leaf(c, 0.5, -25, 0.5, 8, W.leaf, { lw: 1.6 });
  limb(c, [[-4.5, -1], [4.5, -2.2]], 2.2, W.twig);
  line(c, [[-1.6, -3.4], [1.6, 0.8]], W.grass, 1.3);
}

function hedgehogLook(col, k) {
  const bristle = Math.max(0, -k) * 0.4;   // the quills stand up on the wind-up
  return {
    headR: 10.5, bodyW: 17, bodyH: 15, legLen: 8, legW: 5.4, armLen: 12, armW: 4.6,
    skin: W.face, hand: W.paw, trousers: W.quill, boots: W.paw,
    tunic: col.main, tunicShade: col.dark, tunicLight: col.light, belt: '#5a3a24', buckle: GOLD, trim: col.dark,
    back: (c, J) => quillFan(c, -1, -J.L.bodyH * 0.55, 10.5, 10, -1.7, -4.3, 6, 0.55 + bristle, W.quill),
    hairBack: (c, H) => quillFan(c, -H.r * 0.12, -H.r * 0.05, H.r * 1.02, H.r * 0.98, -1.15, -4.15, 7, 0.5 + bristle, W.quill),
    head: hedgehogFace, hat: acornHelmet, nearItem: twigSword,
  };
}

const hedgehog = {
  w: 96, h: 78,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, k = 0;
    if (p.anim === 'attack') {
      pose = chopPose(t, { restGrip: 0.35, backGrip: -1.7, hitGrip: 2.0 });
      k = pose._k;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 4.2, lift: 3 });
      pose.nearHand = [11, -3 - pose._s * 0.6];
      pose.nearGrip = 0.95 + pose._s * 0.06;
    } else {
      // En garde. The twig points at the enemy, and well clear of the nose.
      pose = idlePose(t);
      pose.nearHand = [11, -3];
      pose.nearGrip = 0.95;
    }
    at(ctx, 0, 0, 0, (c) => folk(c, hedgehogLook(p.color, k), pose), 1.08);
  },
};

// ---------------------------------------------------------------------------------------------------
// Squirrel (archer): throws acorns, keeps the good ones in its cheeks
// ---------------------------------------------------------------------------------------------------

function tuftedEar(c, x, y, rot, fill) {
  at(c, x, y, rot, (cc) => {
    rpoly(cc, [[-3.2, 2], [-0.4, -8], [3.2, 2]], 1.4, fill, { lw: 2, light: false, sd: 1.2 });
    poly(cc, [[-1.4, 0.5], [-0.4, -5], [1.4, 0.5]], shade(fill, -0.4), { outline: false, light: false, shade: false });
    rpoly(cc, [[-2, -6], [-2.2, -11], [0.6, -7.5]], 0.6, fill, { lw: 1.6, light: false, shade: false });
  });
}

function squirrelHead(c, H, cheeks) {
  const r = H.r, P = H.P, fur = W.squirrel;
  tuftedEar(c, r * 0.32, -r * 0.72, 0.28, shade(fur, -0.14));
  ellipse(c, 0, 0, r, r * 0.95, fur, { sd: r * 0.26, ld: 1.6 });
  tuftedEar(c, -r * 0.3, -r * 0.78, -0.22, fur);
  // A cream muzzle, and cheeks. When it is not busy, they are full of acorns.
  ellipse(c, r * 0.7, r * 0.38, r * 0.48, r * 0.38, W.cream, { sd: 1.2, light: false, lw: 2 });
  if (cheeks) circle(c, r * 0.28, r * 0.46, r * 0.42, W.cream, { sd: 1.4, light: false, lw: 2 });
  eyes(c, r * 0.42, -r * 0.12, { gap: r * 0.5, r: 1.9, shut: P.eyes === 'shut', happy: P.eyes === 'happy', brow: P.brow, look: P.look });
  ellipse(c, r * 1.12, r * 0.18, 1.9, 1.5, W.nose, { outline: false, shade: false, light: false });
  // Two big front teeth.
  rrect(c, r * 0.86, r * 0.56, 3.4, 3.4, 0.8, '#fffdf5', { lw: 1.2, light: false, shade: false });
  line(c, [[r * 0.86 + 1.7, r * 0.6], [r * 0.86 + 1.7, r * 0.56 + 3.2]], OUTLINE, 0.8);
  if (P.mouth === 'open') mouth(c, r * 0.62, r * 0.62, 'o', r * 0.16);
}

// The tail: the whole point of a squirrel. In body space, from the back of the hip.
function squirrelTail(c, sway, flick) {
  const pts = [[-3, -2], [-13 + sway, -6], [-20 + sway * 1.5, -17], [-20 + sway * 2, -31], [-13 + sway * 2 + flick, -41], [-4 + sway + flick * 1.4, -43], [1 + flick * 1.6, -37]];
  fluffyTail(c, pts, [7, 15, 17, 15, 11], W.tail, { stripe: shade(W.tail, 0.28), stripeW: 4.5 });
}

function squirrelLook(col, o) {
  return {
    headR: 10.5, bodyW: 16, bodyH: 15, legLen: 9, legW: 5, armLen: 14, armW: 4.4,
    skin: W.squirrel, hand: W.squirrel, trousers: W.squirrel, boots: shade(W.squirrel, -0.25),
    tunic: col.main, tunicShade: col.dark, tunicLight: col.light, trim: col.light, belt: '#5a3a24', buckle: null,
    head: (c, H) => squirrelHead(c, H, o.cheeks),
    overBody: (c, J) => {
      // A knitted scarf, its ends flying out over the tail.
      const h = J.L.bodyH, f = o.flap || 0;
      rpoly(c, [[-2, -h + 1], [-10, -h + 2 + f], [-15, -h + 3 + f * 1.4], [-13, -h + 7 + f * 1.4], [-14.5, -h + 10 + f * 1.2], [-8, -h + 8 + f * 0.6], [-2, -h + 6]], 1.4, col.main, { shade: col.dark, light: col.light, sd: 1.8, lw: 2 });
      line(c, [[-10, -h + 3.5 + f], [-12, -h + 7 + f]], col.dark, 1);
      // A pouch of spare acorns on the hip.
      rrect(c, 2, -6.5, 7, 7, 2.5, '#8a5a34', { lw: 2, sd: 1.4 });
      acorn(c, 5.5, -8, 2.2, { lw: 1.3 });
    },
    beforeNear: (c, J) => {
      const h = J.L.bodyH;
      rrect(c, -6.5, -h + 2.5, 14, 5, 2.5, col.main, { shade: col.dark, light: col.light, sd: 1.6, lw: 2 });
      line(c, [[-4, -h + 3.2], [-4, -h + 6.8]], col.light, 1);
      line(c, [[0, -h + 3.2], [0, -h + 6.8]], col.light, 1);
      line(c, [[4, -h + 3.2], [4, -h + 6.8]], col.light, 1);
    },
    nearItem: o.holding ? (c) => acorn(c, 0, -4.2, 3.4, { lw: 1.7 }) : null,
  };
}

const squirrel = {
  w: 84, h: 84,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, sway = 0, flick = 0, cheeks = false, holding = true;
    if (p.anim === 'attack') {
      pose = throwPose(t);
      // A big wind-up, acorn held high over the ears, so the throw reads from across the map.
      const k = pose._k;
      if (k < 0) pose.nearHand = [lerp(5, -3, -k), lerp(-3, -27, -k)];
      holding = pose.holding;
      flick = Math.max(0, k) * 5 - Math.max(0, -k) * 3;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { bounce: 2.6, lift: 3.8 });
      sway = Math.cos(t * TAU * 2) * 1.6;
      pose.nearHand = [6, -6 - pose._s * 0.5];
    } else {
      pose = idlePose(t);
      // Holding an acorn up to the mouth, cheeks already full. It is saving that one.
      pose.nearHand = [7, -9];
      pose.farHand = [4, -9.5];
      cheeks = true;
      sway = wave(t) * 1.5;
    }
    const flap = p.anim === 'walk' ? Math.sin(t * TAU * 2) * 1.5 : p.anim === 'attack' ? -flick * 0.3 : wave(t) * 0.6;
    const look = squirrelLook(p.color, { cheeks, holding, flap });
    look.back = (c) => squirrelTail(c, sway, flick);
    folk(ctx, look, pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// Badger (veteran): has kept this wood tidy for forty years, and has had quite enough. An apron,
// a rolling pin, and flour on everything
// ---------------------------------------------------------------------------------------------------

// One eye under a heavy lid, on dark fur. lid 0 is wide open, 1 is shut. slant tips the lid down
// toward the nose, for a cross look.
function lidEye(c, x, y, rx, ry, lid, slant = 0) {
  if (lid >= 1) { line(c, [[x - rx * 1.1, y], [x, y + ry * 0.5], [x + rx * 1.1, y]], W.white, 1.4, { smooth: true }); return; }
  const e = (b) => ellipsePath(b, x, y, rx, ry);
  const ly = y - ry + ry * 2 * lid;
  paint(c, e, W.flour, { shade: false, light: false, lw: 1.2 });
  clipped(c, e, (cc) => {
    dot(cc, x + rx * 0.3, y + ry * 0.3, rx * 0.7, OUTLINE);
    cc.beginPath(); cc.moveTo(x - rx - 2, y - ry - 2); cc.lineTo(x + rx + 2, y - ry - 2); cc.lineTo(x + rx + 2, ly + slant); cc.lineTo(x - rx - 2, ly - slant); cc.closePath();
    cc.fillStyle = W.badgerDark; cc.fill();
  });
  if (lid > 0) line(c, [[x - rx * 1.2, ly - slant * 1.1], [x + rx * 1.2, ly + slant * 1.1]], OUTLINE, 1.4);
}

function badgerHead(c, H) {
  const r = H.r, P = H.P;
  // Small round ears, dark inside, pale round the rim.
  for (const [x, y, k] of [[-r * 0.56, -r * 0.74, -0.16], [-r * 0.08, -r * 0.88, 0]]) {
    circle(c, x, y, r * 0.3, shade(W.white, k - 0.04), { light: false, sd: 1, lw: 2 });
    circle(c, x + 0.5, y + 0.7, r * 0.16, W.badgerDark, { outline: false, light: false, shade: false });
  }
  const hd = (b) => smoothPath(b, [[-r * 0.92, -r * 0.15], [-r * 0.5, -r * 0.92], [r * 0.45, -r * 0.82], [r * 1.5, -r * 0.04], [r * 1.64, r * 0.4], [r * 0.8, r * 0.86], [-r * 0.2, r * 0.96], [-r * 0.9, r * 0.52]]);
  paint(c, hd, W.white, { shade: shade(W.white, -0.2), sd: 2.6, ld: 1.4, outline: false });
  clipped(c, hd, (cc) => {
    // A dark band from the nose, through the eye, back to the ear. White over it, the famous stripe,
    // and white under it, the cheeks.
    cc.beginPath();
    cc.moveTo(r * 1.4, r * 0.02);
    cc.quadraticCurveTo(r * 0.3, -r * 0.5, -r * 1.2, -r * 0.62);
    cc.lineTo(-r * 1.2, r * 0.14);
    cc.quadraticCurveTo(r * 0.3, r * 0.3, r * 1.5, r * 0.26);
    cc.closePath();
    cc.fillStyle = W.badgerDark; cc.fill();
    // Grey at the back of the neck.
    cc.beginPath(); ellipsePath(cc, -r * 1.08, r * 0.72, r * 0.5, r * 0.5); cc.fillStyle = W.badger; cc.fill();
  });
  paint(c, hd, null);
  // Heavy lids, tipped down toward the nose.
  const lid = P.eyes === 'shut' ? 1 : P.mouth === 'open' ? 0.08 : 0.42;
  const slant = Math.max(0.6, P.brow || 0) * 0.9;
  for (const [x, s] of [[r * 0.2, 1], [r * 0.62, 0.8]]) lidEye(c, x, -r * 0.14, 2.3 * s, 2.7 * s, lid, slant * s);
  // A big black nose. She does not smile. She has not smiled since the spring.
  ellipse(c, r * 1.58, r * 0.22, 2.9, 2.4, OUTLINE, { outline: false, shade: false, light: false });
  dot(c, r * 1.5, r * 0.11, 0.8, '#ffffff');
  if (P.mouth !== 'none') mouth(c, r * 1.02, r * 0.62, P.mouth === 'smile' ? 'flat' : P.mouth, r * 0.17);
}

// A big apron in the player color, tied in a bow at the back, with a spoon in the pocket.
function apron(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    const torso = (b) => roundPath(b, [[-w * 0.42, -h], [w * 0.4, -h], [w * 0.58, 2.5], [-w * 0.54, 2.5]], 6);
    paint(c, torso, W.badger, { sd: 2.6, ld: 1.4 });
    const bx = -w * 0.5, by = -h * 0.4;
    limb(c, [[bx, by], [bx - 4, by + 9]], 3.2, col.dark, { lw: 2 });
    limb(c, [[bx + 1, by], [bx - 1, by + 10]], 3.2, col.main, { lw: 2 });
    ellipse(c, bx - 3.4, by - 2.2, 3.6, 2.4, col.main, { rot: -0.5, shade: col.dark, light: false, sd: 1.2, lw: 2 });
    ellipse(c, bx - 3.4, by + 2.2, 3.6, 2.4, col.main, { rot: 0.5, shade: col.dark, light: false, sd: 1.2, lw: 2 });
    circle(c, bx, by, 2.2, col.dark, { lw: 1.6, light: false, shade: false });
    // The bib, and a skirt that comes down to the knees.
    const ap = (b) => roundPath(b, [[-w * 0.12, -h + 2.5, 2], [w * 0.42, -h + 2.5, 2], [w * 0.5, -h * 0.42, 1], [w * 0.7, 5.5, 3], [-w * 0.52, 5.5, 3], [-w * 0.48, -h * 0.42, 1]], 3);
    paint(c, ap, col.main, { shade: col.dark, light: col.light, sd: 2.8 });
    line(c, [[-w * 0.46, -h * 0.42], [w * 0.5, -h * 0.42]], col.dark, 1.8);
    limb(c, [[-w * 0.08, -h + 3], [-w * 0.2, -h - 2]], 2.4, col.dark, { lw: 1.6 });
    // A pocket, with a wooden spoon in it.
    limb(c, [[w * 0.3, -1], [w * 0.36, -9]], 1.8, W.wood, { lw: 1.6 });
    ellipse(c, w * 0.37, -10.5, 2, 2.8, W.wood, { lw: 1.6, light: false, sd: 0.8, rot: 0.1 });
    rrect(c, w * 0.1, -3, w * 0.36, 7, 2, col.main, { shade: col.dark, light: false, sd: 1.2, lw: 2 });
    // Flour: a paw print where she wiped her hands.
    c.fillStyle = alpha(W.flour, 0.85);
    c.beginPath(); ellipsePath(c, w * 0.16, -h * 0.66, 2.4, 1.9); c.fill();
    for (const [dx, dy] of [[-2.6, -2.6], [0, -3.6], [2.6, -2.6]]) dot(c, w * 0.16 + dx, -h * 0.66 + dy, 0.95, alpha(W.flour, 0.85));
  };
}

// A rolling pin, held by one handle. Grip space: up the pin is -y.
function rollingPin(c) {
  limb(c, [[0, 4], [0, -5]], 3.2, W.wood);
  limb(c, [[0, -24], [0, -30]], 3.2, W.wood);
  const pin = (b) => rrectPath(b, -4.4, -25.5, 8.8, 21.5, 3.6);
  paint(c, pin, W.pin, { sd: 2.2, ld: 1.2 });
  clipped(c, pin, (cc) => line(cc, [[-1.6, -22], [-1.4, -12]], alpha(W.flour, 0.8), 2.2));
  paint(c, pin, null);
}

// A cloud of flour on the ground where the pin landed. It stays there when the pin comes back up,
// rising and spreading as u runs 0 to 1. Solid white, so on grass it is flour, not a skunk.
function flourPuff(c, x, y, u) {
  const s = 0.9 + u * 0.45, rise = u * 4;
  paint(c, (b) => fleecePath(b, x, y - rise, 7.5 * s, 6 * s, 7, 0.4), W.flour, { lw: 1.8, line: '#9a8e80', light: false, sd: 2, shade: '#e9e1d2' });
  for (const [dx, dy, r] of [[9, 3, 1.8], [-9, -5, 1.6], [3, -8.5, 1.5], [-6.5, 5, 1.4]]) {
    circle(c, x + dx * (s + u * 0.3), y + dy * (s + u * 0.3) - rise, r * (1 - u * 0.25), W.flour, { lw: 1.2, line: '#9a8e80', light: false, shade: false });
  }
}

function badgerLook(col) {
  return {
    headR: 11.5, bodyW: 21, bodyH: 17, legLen: 8, legW: 6.4, armLen: 14, armW: 5.6,
    skin: W.white, hand: W.badgerDark, sleeve: W.badger, trousers: W.badgerDark, boots: shade(W.badgerDark, 0.14),
    body: apron(col), head: badgerHead,
    nearItem: rollingPin,
  };
}

const badger = {
  w: 108, h: 84,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, puff = 0;
    if (p.anim === 'attack') {
      pose = chopPose(t, { restGrip: 0.9, backGrip: -1.9, hitGrip: 1.95 });
      // The pin goes right up behind her head first, the paw up by her ear, clear of her eyes.
      // Then: bonk.
      if (pose._k < 0) pose.nearHand = [lerp(11, -5, -pose._k), lerp(-3, -24, -pose._k)];
      if (t >= 0.5 && t < 0.88) puff = 0.02 + (t - 0.5) / 0.4;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 4.4, lift: 3, bounce: 1.4, swing: 3.6, lean: 0.06 });
      pose.nearHand = [11, -3 - pose._s * 0.6];
      pose.nearGrip = 0.9 + pose._s * 0.06;
      pose.brow = 1; pose.mouth = 'flat';
    } else {
      // Had enough: a fist on the hip, the pin held out and tapping, and one foot tapping with it.
      pose = idlePose(t, { breath: 0.5 });
      const tap = Math.floor(t * 4) % 2 === 1;
      pose.nearHand = [11, tap ? -4.5 : -3]; pose.nearGrip = tap ? 0.66 : 0.95;
      pose.farHand = [-8, -6]; pose.farBend = 1;
      pose.nearFoot = [4.5, tap ? -2.4 : 0];
      pose.brow = 1; pose.mouth = 'flat';
    }
    at(ctx, 0, 0, 0, (c) => {
      // The flour goes down first, on the ground where the pin lands, so the pin lands on it.
      if (puff > 0) flourPuff(c, 29.5, -5, puff);
      folk(c, badgerLook(p.color), pose);
    }, 1.15);
  },
};

// ---------------------------------------------------------------------------------------------------
// Wise Toad (mage): a robe with stars, a bulrush for a staff, and a hat that is much too small.
// Mages turn people into frogs. He has heard about this. He takes it personally.
// ---------------------------------------------------------------------------------------------------

// A pointed hat, much too small, perched at the back of the head. Head space.
function tinyHat(c, x, y, r, col) {
  at(c, x, y, -0.34, (h) => {
    ellipse(h, 0, 0, r * 0.62, r * 0.17, col.dark, { light: false, sd: 1, lw: 2 });
    const cone = (b) => { b.moveTo(-r * 0.42, -r * 0.04); b.quadraticCurveTo(-r * 0.24, -r * 0.78, r * 0.14, -r * 1.36); b.quadraticCurveTo(r * 0.2, -r * 0.64, r * 0.42, -r * 0.04); b.closePath(); };
    paint(h, cone, col.main, { shade: col.dark, light: col.light, sd: 2 });
    line(h, [[-r * 0.38, -r * 0.2], [r * 0.39, -r * 0.2]], GOLD, 2);
    star(h, r * 0.04, -r * 0.66, 2.3, GOLD, { lw: 1.2, light: false, shade: false });
  });
}

function toadHead(col, puff) {
  return (c, H) => {
    const r = H.r, P = H.P;
    const bump = (x, y, R, far) => circle(c, x, y, R, far ? shade(W.toad, -0.14) : W.toad, { sd: R * 0.35, ld: 1, light: !far });
    const eye = (x, y, R) => {
      if (P.eyes === 'shut') {
        line(c, [[x - R, y - R * 0.1], [x, y + R * 0.45], [x + R, y - R * 0.1]], OUTLINE, 1.3, { smooth: true });
        return;
      }
      circle(c, x, y, R, W.toadEye, { lw: 1.2, light: false, sd: R * 0.4, shade: shade(W.toadEye, -0.25) });
      ellipse(c, x + R * 0.18, y + R * 0.1, R * 0.64, R * 0.3, OUTLINE, { outline: false, light: false, shade: false });
      dot(c, x - R * 0.32, y - R * 0.42, R * 0.26, '#ffffff');
      // A heavy lid: wise, or sleepy, or both. Cross, it comes down toward the nose.
      const b = P.brow || 0;
      const lid = (bb) => { bb.moveTo(x - R * 1.5, y - R * 0.25 - b * R * 0.15); bb.lineTo(x + R * 1.5, y - R * 0.25 + b * R * 0.4); bb.lineTo(x + R * 1.5, y - R * 1.6); bb.lineTo(x - R * 1.5, y - R * 1.6); bb.closePath(); };
      clipped(c, (bb) => ellipsePath(bb, x, y, R + 0.5, R + 0.5), (cc) => paint(cc, lid, shade(W.toad, 0.06), { light: false, shade: false, lw: 1.3 }));
    };
    bump(r * 0.66, -r * 0.6, r * 0.32, true);
    const hd = (b) => smoothPath(b, [[-r * 0.98, r * 0.12], [-r * 0.72, -r * 0.56], [r * 0.3, -r * 0.72], [r * 1.22, -r * 0.3], [r * 1.44, r * 0.2], [r * 1.06, r * 0.66], [0, r * 0.82], [-r * 0.86, r * 0.6]]);
    paint(c, hd, W.toad, { sd: r * 0.28, ld: 1.6, outline: false });
    clipped(c, hd, (cc) => { cc.beginPath(); ellipsePath(cc, r * 0.45, r * 0.95, r * 1.05, r * 0.42); cc.fillStyle = W.toadBelly; cc.fill(); });
    paint(c, hd, null);
    // Warts, which are distinguished.
    for (const [x, y, s] of [[-r * 0.55, -r * 0.16, 1.3], [-r * 0.28, r * 0.18, 1], [-r * 0.66, r * 0.3, 0.9]]) dot(c, x, y, s, shade(W.toad, -0.28));
    tinyHat(c, -r * 0.3, -r * 0.6, r, col);
    bump(r * 0.1, -r * 0.62, r * 0.4, false);
    eye(r * 0.66, -r * 0.64, r * 0.2);
    eye(r * 0.1, -r * 0.66, r * 0.27);
    dot(c, r * 1.2, -r * 0.06, 0.8, shade(W.toad, -0.5));
    // A long, wide mouth. Open, it says something solemn, and the something is "ribbit".
    if (P.mouth === 'open' || P.mouth === 'o') {
      paint(c, (b) => { b.moveTo(r * 1.34, r * 0.2); b.quadraticCurveTo(r * 0.8, r * 0.8, r * 0.1, r * 0.3); b.quadraticCurveTo(r * 0.7, r * 0.38, r * 1.34, r * 0.2); b.closePath(); }, '#7a2e2a', { lw: 1.4, light: false, shade: false });
    } else {
      line(c, [[r * 1.34, r * 0.2], [r * 0.6, r * 0.38], [-r * 0.12, r * 0.3], [-r * 0.32, r * 0.1]], OUTLINE, 1.4, { smooth: true });
    }
    // The throat, which swells up when he has something to say.
    if (puff > 0.05) {
      const R = r * (0.2 + puff * 0.36);
      ellipse(c, r * 0.86, r * 0.56 + R * 0.78, R * 1.12, R, W.toadBelly, { sd: R * 0.3, ld: 1, lw: 2 });
      dot(c, r * 0.86 - R * 0.42, r * 0.56 + R * 0.4, R * 0.22, alpha('#ffffff', 0.8));
    }
  };
}

// A robe in the player color, with stars on it, open over a round pale belly. The robe is most of
// him, so the player color is most of what you see.
function toadRobe(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH, hem = J.L.legLen - 2;
    const robe = (b) => roundPath(b, [[-w * 0.42, -h, 7], [w * 0.3, -h, 7], [w * 0.56, -h * 0.3, 8], [w * 0.6, hem, 3], [-w * 0.68, hem, 3]]);
    // The belly, which the robe has given up trying to cover. It pokes out in front.
    const belly = (b) => ellipsePath(b, w * 0.56, -h * 0.4, w * 0.3, h * 0.56);
    paint(c, belly, W.toadBelly, { sd: 2.4, ld: 1.2 });
    line(c, [[w * 0.62, -h * 0.5], [w * 0.8, -h * 0.47]], shade(W.toadBelly, -0.25), 1.1);
    line(c, [[w * 0.6, -h * 0.24], [w * 0.77, -h * 0.21]], shade(W.toadBelly, -0.25), 1.1);
    paint(c, robe, col.main, { shade: col.dark, light: col.light, outline: false, sd: 3 });
    clipped(c, robe, (cc) => { cc.fillStyle = col.dark; cc.fillRect(-w, hem - 3, w * 2, 3); });
    paint(c, robe, null);
    for (const [x, y, s] of [[-w * 0.16, -h * 0.68, 3.2], [-w * 0.44, -h * 0.2, 2.6], [w * 0.1, -h * 0.12, 2.4], [-w * 0.18, hem - 5, 2.2]]) star(c, x, y, s, col.light, { outline: false, light: false, shade: false });
  };
}

// A webbed foot, three toes and a lot of opinion.
function webbedFoot(c, x, y, near) {
  const f = near ? W.toad : shade(W.toad, -0.16);
  rpoly(c, [[x - 3.2, y], [x - 1.8, y - 3.6], [x + 3.4, y - 3.4], [x + 8.2, y - 1.4], [x + 6, y - 0.5], [x + 8.4, y + 0.6], [x + 2.6, y + 0.7]], 1.2, f, { lw: 2, light: false, sd: 1 });
}

// A bulrush for a staff. Grip space: up the stalk is -y. The brown head's middle is 32.75 up.
const RUSH_HEAD = 32.75;
function bulrush(c, glow) {
  limb(c, [[0, 8], [0.6, -11], [0, -28]], 2.6, W.reed, { smooth: true });
  rrect(c, -3.2, -39, 6.4, 12.5, 3.2, W.cattail, { sd: 1.8, ld: 1 });
  limb(c, [[0, -39], [0.4, -44]], 1.4, W.reed, { lw: 1.6 });
  if (glow > 0) {
    for (const [x, y, s] of [[-6.5, -41, 4.2], [6, -34, 5], [-5, -26, 3.4], [3, -49, 3.6]]) sparkle(c, x, y, s * (0.5 + glow * 0.55), '#fffbe0');
  }
}

// Sparkles along the arc the bulrush just swept, from over his head down to the front. Body
// space, so it can sit on top of everything. u runs 1 (just now) to 0 (gone).
function spellTrail(c, P, u) {
  const d = RUSH_HEAD - (P.slide || 0), hd = P.farHand;
  for (let i = 1; i <= 5; i++) {
    const g = P.farGrip - i * 0.26;
    if (g < -0.5 || i > 1 + u * 4.5) continue;
    const x = hd[0] + Math.sin(g) * d, y = hd[1] - Math.cos(g) * d, s = 1 - i / 6;
    // Outlined stars, so the spell still shows on snow, with plain sparkles between them.
    if (i % 2) star(c, x, y, 2.2 + s * 2.8, '#fff3a6', { lw: 1.3, light: false, shade: false });
    else sparkle(c, x, y, 2.4 + s * 3.6, '#f4f7b0');
  }
}

function toadLook(col, o) {
  return {
    headR: 11.2, bodyW: 25, bodyH: 16, legLen: 6, legW: 5.4, armLen: 12, armW: 4.8,
    skin: W.toad, hand: W.toad, sleeve: col.main, trousers: W.toad, boots: W.toad,
    body: toadRobe(col), head: toadHead(col, o.puff), boot: webbedFoot,
    farItem: (c) => bulrush(c, o.glow),
    front: o.trail > 0 ? (c, J) => spellTrail(c, J.P, o.trail) : null,
  };
}

const toad = {
  w: 118, h: 84,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, puff = 0, glow = 0, trail = 0;
    if (p.anim === 'attack') {
      // A slow, solemn wave of the bulrush: up and back, eyes closed, throat filling. Then down it
      // comes at the enemy, and he says the word. The word is "ribbit".
      const k = strike(t), w = Math.max(0, -k), h = Math.max(0, k);
      pose = { ...idlePose(0), lean: k * 0.06, squash: k * 0.035, bob: -w * 1.6 };
      pose.farHand = k < 0 ? [lerp(12, 6, w), lerp(-7, -13, w)] : [lerp(12, 15, h), lerp(-7, -10, h)];
      pose.farGrip = k < 0 ? lerp(0.12, -0.45, w) : lerp(0.12, 0.86, h);
      pose.slide = h * 12;
      // Both paws on the bulrush for the solemn part. On the blow the near paw is over the far
      // one, where the stalk comes out from behind his belly, so it is seen to hold something.
      const two = Math.min(1, Math.abs(k) * 3);
      const lower = along(pose.farHand, pose.farGrip, lerp(7, 1, h));
      pose.nearHand = [lerp(7, lower[0], two), lerp(-5, lower[1], two)];
      pose.eyes = k < -0.3 ? 'shut' : 'open';
      pose.brow = h > 0.3 ? 1 : 0;
      pose.mouth = h > 0.5 ? 'open' : 'smile';
      puff = k < 0 ? w * 0.45 : h;
      glow = h;
      if (t >= 0.5 && t < 0.88) trail = 1 - (t - 0.5) / 0.38;
    } else if (p.anim === 'walk') {
      // A waddle, planting the bulrush: he squashes down on every step and the stalk rocks.
      pose = walkPose(t, { stride: 4.4, lift: 3, bounce: 2.6, swing: 3, lean: 0.03 });
      const down = 0.5 - 0.5 * Math.cos(t * TAU * 2);
      pose.squash = down * 0.08 - 0.02;
      pose.farHand = [12 + pose._s * 2.6, -7 - Math.abs(pose._s) * 1.2];
      pose.farGrip = 0.12 + pose._s * 0.16;
      pose.headTilt = pose._s * 0.07;
    } else {
      // A paw on the belly, a slow blink, and the throat going in and out.
      pose = idlePose(t);
      pose.nearHand = [7, -5 - wave(t) * 0.5];
      pose.farHand = [12, -7];
      pose.farGrip = 0.12;
      if (Math.floor(t * 4) === 3) pose.eyes = 'shut';
      puff = Math.max(0, wave(t)) * 0.35;
    }
    at(ctx, 0, 0, 0, (c) => folk(c, toadLook(p.color, { puff, glow, trail }), pose), 1.12);
  },
};

// ---------------------------------------------------------------------------------------------------
// Fox Rider (cavalry): a mouse in a thimble, on a fox, with a sewing needle for a lance
// ---------------------------------------------------------------------------------------------------

function mouseHead(c, H) {
  const r = H.r, P = H.P;
  soft(c, [[-r * 0.85, -r * 0.2], [-r * 0.3, -r * 0.88], [r * 0.6, -r * 0.6], [r * 1.5, r * 0.18], [r * 1.48, r * 0.55], [r * 0.5, r * 0.88], [-r * 0.6, r * 0.75]], W.mouse, { sd: 2.2, ld: 1.4 });
  circle(c, r * 1.42, r * 0.33, 2.1, W.pink, { lw: 1.8, light: false, sd: 0.8 });
  for (const dy of [-1.6, 1.4]) line(c, [[r * 1.15, r * 0.5], [r * 1.75, r * 0.5 + dy * 1.6]], alpha(OUTLINE, 0.7), 0.8);
  eyes(c, r * 0.42, -r * 0.05, { gap: r * 0.45, r: 1.6, shut: P.eyes === 'shut', happy: P.eyes === 'happy', brow: P.brow, look: P.look });
  if (P.mouth === 'open') mouth(c, r * 0.8, r * 0.6, 'open', r * 0.2);
}

// A thimble for a helmet, with a feather in the player color: without the feather it is just a
// thimble. The ears go through two holes. The mouse made the holes. The tailor has not been told.
function thimble(col) {
  return (c, H) => {
    const r = H.r;
    soft(c, [[-r * 0.2, -r * 1.0], [-r * 0.9, -r * 1.9], [-r * 1.9, -r * 2.3], [-r * 2.1, -r * 1.7], [-r * 1.3, -r * 1.2], [-r * 0.7, -r * 0.85]], col.main, { shade: col.dark, light: col.light, sd: 2 });
    for (const [x, y, k] of [[-r * 0.78, -r * 1.25, -0.12], [r * 0.5, -r * 1.38, 0]]) {
      circle(c, x, y, r * 0.62, shade(W.mouse, k), { sd: 1.4, light: false });
      circle(c, x + 0.5, y + 0.6, r * 0.36, W.pink, { outline: false, light: false, shade: false });
    }
    const th = (b) => roundPath(b, [[-r * 0.96, -r * 0.32, 2], [-r * 0.78, -r * 1.2, 5], [r * 0.78, -r * 1.2, 5], [r * 0.96, -r * 0.32, 2]]);
    paint(c, th, W.steel, { sd: 2.4, ld: 1.6 });
    for (let x = -1; x <= 1; x++) dot(c, x * r * 0.42, -r * 0.86, 1, shade(W.steel, -0.35));
  };
}

// A sewing needle, couched like a lance, with the thread still in it and a pennant. In grip space.
function needle(col, phase) {
  return (c) => {
    // Mirrored, so it flies above the needle and not over the fox's face.
    at(c, 0, 0, 0, (m) => flag(m, 1, -37, 12, 8, col.main, phase, { shape: 'swallowtail', dark: col.dark, light: col.light, amp: 1.4 }), [-1, 1]);
    line(c, [[0, 8], [3, 11], [3, 16], [7, 19], [8, 24]], col.main, 1.8, { smooth: true });
    limb(c, [[0, 10], [0, -38]], 2.4, W.steel, { lw: 1.8, light: true });
    poly(c, [[-1.2, -38], [1.2, -38], [0, -47]], W.steel, { lw: 1.6, light: false, sd: 0.8 });
    ellipse(c, 0, 7.5, 0.55, 1.8, OUTLINE, { outline: false, shade: false, light: false });
  };
}

function mouseLook(col, phase = 0) {
  return {
    headR: 10, bodyW: 15, bodyH: 14, legLen: 8, armLen: 11, armW: 4.2, legW: 4.4,
    skin: W.mouse, hand: W.pink, trousers: W.mouse, boots: W.pink,
    tunic: col.main, tunicShade: col.dark, tunicLight: col.light, belt: '#5a3a24', buckle: GOLD,
    back: (c) => limb(c, [[-6, 0], [-12, 2], [-17, -1], [-17, -7]], 1.6, W.pink, { smooth: true, lw: 1.6 }),
    head: mouseHead, hat: thimble(col), nearItem: needle(col, phase),
  };
}

function foxHead(bite) {
  return (c) => {
    // Ears: the far one first, a shade darker. Then the jaw, then the head over it.
    rpoly(c, [[0, -3], [3, -13], [7, -4]], 1.2, shade(W.fox, -0.16), { lw: 2, light: false, sd: 1 });
    if (bite > 0) at(c, 4, 3, bite * 0.45, (cc) => rpoly(cc, [[-1, -1], [12, 0.5], [11.5, 3], [0, 3.2]], 1.5, W.cream, { lw: 2, light: false, sd: 1 }));
    const hd = (b) => smoothPath(b, [[-6, -4], [2, -7.5], [10, -3.5], [17.5, 0.5], [18, 3], [9, 4.8], [-1, 6], [-6.5, 3]]);
    paint(c, hd, W.fox, { sd: 2.2, ld: 1.4 });
    clipped(c, hd, (cc) => { cc.beginPath(); ellipsePath(cc, 6, 6.2, 12, 4.2); cc.fillStyle = W.cream; cc.fill(); });
    paint(c, hd, null);
    rpoly(c, [[-4.5, -2], [-3, -13], [2, -4.5]], 1.2, W.fox, { lw: 2, light: false, sd: 1 });
    poly(c, [[-3, -3.5], [-2.6, -10], [0.4, -4.5]], W.sock, { outline: false, light: false, shade: false });
    circle(c, 17.6, 1.6, 2, OUTLINE, { outline: false, shade: false, light: false });
    // A sly eye. Foxes always look like they know something.
    ellipse(c, 6.5, -1.4, 1.5, 1.9, OUTLINE, { outline: false, shade: false, light: false, rot: 0.3 });
    dot(c, 6.1, -2, 0.55, '#ffffff');
    line(c, [[4.6, -4.2], [8.6, -3.4]], OUTLINE, 1.1);
  };
}

function foxLook(col, bite) {
  return {
    coat: W.fox, belly: W.cream, socks: W.sock, hoof: '#3a2a20',
    bodyLen: 40, bodyH: 15, legLen: 14, legW: 4.3,
    neckLen: 9, neckW: 10, neckAngle: -0.72, headLen: 3, headH: 3, headAngle: 0.18,
    ears: 'none', tail: 'none', maneStyle: 'none',
    headGear: (c) => at(c, 0, 0, 0, foxHead(bite), 1.22),
    cloth: (c, B) => {
      saddleCloth(col, { trim: W.cream, w: 27, h: 18 })(c, B);
      // A little saddle on top, so the mouse has somewhere to sit.
      const y = B.bodyY - B.bh / 2 - 1;
      rpoly(c, [[-B.len * 0.06 - 8, y + 1], [-B.len * 0.06 + 7, y + 1], [-B.len * 0.06 + 9, y - 3], [-B.len * 0.06 - 10, y - 3.5]], 2, '#8a5a34', { lw: 2, sd: 1.2 });
    },
  };
}

// The fox's tail goes behind its body, so it is drawn first, in the same frame beast() uses.
function foxTail(ctx, L, P, wag) {
  beastFrame(ctx, L, P, (c, B) => {
    at(c, -B.len * 0.44, B.bodyY - B.bh * 0.25, wag, (cc) => {
      fluffyTail(cc, [[3, 0], [-7, -3], [-16, -4], [-23, -1], [-27, 3]], [6, 11, 13, 11, 8], W.fox, { tip: W.white, tipR: 7.5, fluff: 0.18 });
    });
  });
}

const foxRider = {
  w: 118, h: 92,
  draw(ctx, p) { at(ctx, 0, 0, 0, (c) => foxRiderDraw(c, p), 1.08); },
};

// Drawn a touch over size, so the fox stands as tall as other factions' horses.
function foxRiderDraw(ctx, p) {
  const t = p.t || 0, col = p.color;
  const bp = beastPose(p, { attack: 'lunge' });
  const k = p.anim === 'attack' ? strike(t) : 0, charge = Math.max(0, k);
  const look = foxLook(col, charge > 0.3 ? charge : 0);
  const wag = p.anim === 'walk' ? Math.sin(t * TAU) * 0.16 : p.anim === 'idle' ? wave(t) * 0.12 : k * 0.25;
  foxTail(ctx, look, bp, wag);
  beast(ctx, look, bp, (c, seat) => {
    const pose = { ...idlePose(p.anim === 'idle' ? t : 0), lean: k * 0.15 };
    pose.nearHand = [5 + k * 8, -7 + charge * 1.5];
    pose.nearGrip = lerp(1.05, 1.5, charge) + Math.min(0, k) * 0.15;
    pose.farHand = [5, -5];
    if (p.anim === 'walk') pose.bob = Math.sin(t * TAU * 2) * 0.6;
    pose.hip = [0, 0];
    pose.seated = true;
    pose.mouth = charge > 0.4 ? 'open' : 'none';
    pose.brow = k !== 0 ? 1 : 0;
    at(c, seat[0] - 1, seat[1] + 1, 0, (cc) => folk(cc, mouseLook(col, p.anim === 'walk' ? t * 2 : t), pose), 0.82);
  });
}

// ---------------------------------------------------------------------------------------------------
// Ram: an actual ram, and a cross one. Somebody knitted it a jumper.
// ---------------------------------------------------------------------------------------------------

// A ram's horn: a thick spiral from the top of the head, back, down, and round. Head space.
function horn(c, fill, far) {
  const pts = [[1, -6], [-5, -10.5], [-11.5, -8.5], [-14.5, -1.5], [-11.5, 5], [-5.5, 7], [-2, 3], [-4, -1], [-7.5, 0]];
  limb(c, pts.slice(0, 6), far ? 5.5 : 6.8, fill, { smooth: true, light: !far });
  limb(c, pts.slice(4), far ? 4 : 5, fill, { smooth: true });
  if (!far) for (const [x, y, a] of [[-5, -10.5, 0.4], [-11.5, -8.5, 0.9], [-14.5, -1.5, 1.6], [-11.5, 5, 2.3]]) {
    line(c, [[x + Math.cos(a) * 2.6, y + Math.sin(a) * 2.6], [x - Math.cos(a) * 2.6, y - Math.sin(a) * 2.6]], shade(fill, -0.3), 1);
  }
}

// The head, facing right and a little down. k is the attack: below 0 winding up, above 0 the butt.
function ramFace(c, k) {
  horn(c, shade(W.horn, -0.24), true);
  const face = (b) => roundPath(b, [[-5, -6.5, 3], [6, -7, 3], [16, -1, 3], [15.5, 4.5, 3], [6, 7, 3], [-5, 5, 3]]);
  paint(c, face, W.ramFace, { sd: 2.2 });
  // A woolly fringe on top.
  paint(c, (b) => fleecePath(b, -1, -6.5, 7, 3.8, 7, 0.3), W.wool, { sd: 1.2, light: false, lw: 2 });
  // An eye under a very cross brow.
  ellipse(c, 6, -1.4, 2.4, 2.1, '#fffdf5', { lw: 1.3, light: false, shade: false });
  dot(c, 6.8, -1, 1.2, OUTLINE);
  line(c, [[2.6, -5.4], [9.6, -2.6]], OUTLINE, 2);
  dot(c, 14.2, 1.4, 1, '#2a201c');
  line(c, [[9.5, 4.4], [11.5, 3.6], [13.4, 4.2]], '#2a201c', 1.2);
  horn(c, W.horn, false);
  // Steam from the nose, when it is very cross indeed.
  if (k < -0.3) {
    const u = -k;
    for (const [dx, dy, r] of [[4, 1, 1.9], [8, -1, 2.6]]) circle(c, 17 + dx * u, 2 + dy * u, r * u, '#ffffff', { lw: 1.2, light: false, sd: 0.6 });
  }
}

// The jumper: in the player color, with a band of diamonds and ribbed cuffs. The ram did not ask for it.
function jumper(c, cx, cy, rx, ry, col) {
  const x0 = cx - rx * 0.62, x1 = cx + rx * 0.6, y0 = cy - ry * 1.08, y1 = cy + ry * 1.0;
  const build = (b) => roundPath(b, [[x0, y0 + 1.5, 5], [x1, y0, 5], [x1 + 2, y1, 4], [x0 - 2, y1 + 1, 4]]);
  paint(c, build, col.main, { shade: false, light: false, outline: false });
  clipped(c, build, (cc) => {
    cc.fillStyle = alpha(col.dark, 0.5); cc.fillRect(x0, y0 + (y1 - y0) * 0.62, x1 - x0 + 6, 20);
    cc.fillStyle = alpha(col.light, 0.55); cc.fillRect(x0, y0, x1 - x0 + 6, 2.4);
    cc.fillStyle = col.light;
    for (let x = x0 - 2; x < x1 + 4; x += 6.4) {
      cc.beginPath(); cc.moveTo(x, cy - 1); cc.lineTo(x + 3.2, cy - 4.6); cc.lineTo(x + 6.4, cy - 1); cc.lineTo(x + 3.2, cy + 2.6); cc.closePath(); cc.fill();
    }
    cc.fillStyle = col.dark; cc.fillRect(x0 - 4, y1 - 3.6, x1 - x0 + 8, 6);
    for (let x = x0 - 2; x < x1 + 4; x += 3.2) line(cc, [[x, y1 - 3.6], [x, y1 + 3]], shade(col.dark, -0.25), 0.9);
  });
  paint(c, build, null);
}

// The ram, drawn by hand: wool, a jumper, thin dark legs, and horns that mean business.
const ram = {
  w: 116, h: 84,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, atk = p.anim === 'attack', walk = p.anim === 'walk';
    let x = 0, bob = 0, pitch = 0, neck = 0, k = 0;
    const legs = [[0, 0], [0, 0], [0, 0], [0, 0]];   // [swing, lift]: far front, far back, near front, near back
    if (walk) {
      const a = t * TAU;
      bob = -1.4 * (0.5 + 0.5 * Math.cos(2 * a));
      [0.5, 0, 0, 0.5].forEach((ph, i) => { const aa = (t + ph) * TAU; legs[i] = [Math.sin(aa) * 0.42, Math.max(0, Math.cos(aa)) * 3.6]; });
      neck = Math.sin(2 * a) * 0.06;
    } else if (atk) {
      // Rears back, glares, then puts its head down and goes.
      k = strike(t);
      x = k < 0 ? k * 5 : k * 10;
      pitch = k < 0 ? k * 0.1 : k * 0.05;
      neck = k < 0 ? k * 0.35 : k * 0.85;
      if (k < 0) { legs[0] = [0.35 * k, 0]; legs[2] = [0.35 * k, 0]; legs[1] = [0.2 * -k, 0]; legs[3] = [0.2 * -k, 0]; }
      else { legs[1] = [-0.5 * k, 0]; legs[3] = [-0.5 * k, 0]; legs[0] = [0.25 * k, 0]; legs[2] = [0.25 * k, 0]; }
    } else {
      const b = wave(t);
      bob = b * 0.5; neck = b * 0.05;
    }
    at(ctx, x, 0, 0, (c) => {
      const cy = -27 + bob, rx = 24, ry = 13;
      const leg = (lx, [sw, lift], far) => {
        const top = [lx, cy + 6], len = -top[1] - lift * 0.6;
        const foot = [top[0] + Math.sin(sw) * len, top[1] + Math.cos(sw) * len];
        const knee = [(top[0] + foot[0]) / 2 + lift * 0.4, (top[1] + foot[1]) / 2];
        const fill = far ? shade(W.ramLeg, -0.2) : W.ramLeg;
        limb(c, [top, knee, foot], 4.4, fill);
        rrect(c, foot[0] - 2.6, foot[1] - 2.6, 5.4, 3.4, 1.2, '#2a221f', { light: false, sd: 0.8, lw: 2 });
      };
      c.save();
      c.translate(0, cy); c.rotate(pitch); c.translate(0, -cy);
      leg(12, legs[0], true);
      leg(-15, legs[1], true);
      leg(15, legs[2], false);
      leg(-12, legs[3], false);
      // A tail, which is more wool.
      paint(c, (b) => fleecePath(b, -rx - 1, cy - 4, 4.6, 3.6, 6, 0.3), W.wool, { sd: 1.2, lw: 2, light: false });
      paint(c, (b) => fleecePath(b, 0, cy, rx, ry, 14, 0.13), W.wool, { sd: 3.4, ld: 1.6 });
      jumper(c, 0, cy, rx, ry, col);
      // The neck, and the head on it.
      const nb = [rx * 0.66, cy - 4];
      const na = -0.85 + neck;
      const nt = [nb[0] + Math.cos(na) * 9, nb[1] + Math.sin(na) * 9];
      limb(c, [nb, nt], 12, W.wool);
      paint(c, (b) => fleecePath(b, nb[0] + 2, nb[1] - 1, 6.5, 7.5, 8, 0.25), W.wool, { sd: 1.6, light: false, lw: 2 });
      at(c, nt[0] + 1, nt[1], 0.3 + neck * 0.9, (h) => ramFace(h, k), 1.2);
      c.restore();
    }, 1.12);
  },
};

// ---------------------------------------------------------------------------------------------------
// Beaver Flinger (catapult): two beavers, a springy branch, and a rope they gnaw through to fire
// ---------------------------------------------------------------------------------------------------

function beaverHead(c, H) {
  const r = H.r, P = H.P;
  circle(c, -r * 0.45, -r * 0.78, r * 0.26, W.beaver, { light: false, sd: 1, lw: 2 });
  ellipse(c, 0, 0, r, r * 0.93, W.beaver, { sd: r * 0.26, ld: 1.6 });
  ellipse(c, r * 0.68, r * 0.32, r * 0.46, r * 0.38, W.beaverBelly, { sd: 1.2, light: false, lw: 2 });
  // The teeth. Orange, because that is what beaver teeth are. Look it up.
  rrect(c, r * 0.72, r * 0.6, 4.2, 4.6, 1, W.teeth, { lw: 1.3, light: false, shade: false });
  line(c, [[r * 0.72 + 2.1, r * 0.65], [r * 0.72 + 2.1, r * 0.6 + 4.3]], OUTLINE, 0.8);
  ellipse(c, r * 1.08, r * 0.16, 2.2, 1.7, W.nose, { outline: false, shade: false, light: false });
  eyes(c, r * 0.36, -r * 0.14, { gap: r * 0.46, r: 1.6, shut: P.eyes === 'shut', happy: P.eyes === 'happy', brow: P.brow, look: P.look });
  if (P.mouth === 'open' || P.mouth === 'o') mouth(c, r * 0.5, r * 0.68, 'o', r * 0.16);
}

// A hard hat in the player color. Beavers are in construction.
function hardHat(col) {
  return (c, H) => {
    const r = H.r;
    const dome = (b) => { b.moveTo(-r * 0.95, -r * 0.45); b.quadraticCurveTo(-r * 0.95, -r * 1.45, 0, -r * 1.45); b.quadraticCurveTo(r * 0.95, -r * 1.45, r * 0.95, -r * 0.45); b.closePath(); };
    paint(c, dome, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    line(c, [[0, -r * 1.42], [0, -r * 0.5]], col.light, 2.2);
    rrect(c, -r * 1.15, -r * 0.58, r * 2.6, r * 0.26, 2, col.dark, { light: false, shade: false, lw: 2 });
  };
}

function beaverLook(col) {
  return {
    headR: 10.5, bodyW: 18, bodyH: 14, legLen: 7, legW: 5.4, armLen: 11, armW: 4.6,
    skin: W.beaver, hand: shade(W.beaver, -0.08), trousers: W.beaver, boots: '#4b3a30',
    body: (c, J) => {
      const w = J.L.bodyW, h = J.L.bodyH;
      const build = (b) => roundPath(b, [[-w * 0.42, -h], [w * 0.4, -h], [w * 0.58, 2.5], [-w * 0.54, 2.5]], 6);
      paint(c, build, W.beaver, { outline: false, sd: 2.4 });
      clipped(c, build, (cc) => { cc.beginPath(); ellipsePath(cc, w * 0.32, -h * 0.35, w * 0.32, h * 0.72); cc.fillStyle = W.beaverBelly; cc.fill(); });
      paint(c, build, null);
    },
    back: (c) => at(c, -7, -1, 0.45, (cc) => {
      const tail = (b) => rrectPath(b, -15, -3.5, 16, 7, 3.5);
      paint(cc, tail, W.beaverTail, { sd: 1.6 });
      clipped(cc, tail, (k) => { for (let i = -14; i < 2; i += 3.5) { line(k, [[i, -4], [i + 3, 4]], shade(W.beaverTail, 0.25), 0.8); line(k, [[i + 3, -4], [i, 4]], shade(W.beaverTail, 0.25), 0.8); } });
      paint(cc, tail, null);
    }),
    head: beaverHead, hat: hardHat(col),
  };
}

// The springy branch: bends as one smooth curve. bend is how far the tip leans (below 0, back).
function springBranch(c, bx, by, bend, len) {
  const n = 6, pts = [[bx, by]];
  let x = bx, y = by;
  for (let i = 1; i <= n; i++) { const a = bend * (i / n); x += Math.sin(a) * len / n; y -= Math.cos(a) * len / n; pts.push([x, y]); }
  limb(c, pts, 5, W.twig, { smooth: true, light: true });
  leaf(c, pts[2][0], pts[2][1], bend * 0.33 - 1.3, 8, W.leaf);
  leaf(c, pts[4][0], pts[4][1], bend * 0.66 + 1.2, 7, W.autumn);
  return { tip: pts[n], ang: bend };
}

function crewBeaver(ctx, x, pose, col, s = 0.72) {
  at(ctx, x, 0, 0, (c) => folk(c, beaverLook(col), pose), s);
}

const flinger = {
  w: 124, h: 96,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const walk = p.anim === 'walk', atk = p.anim === 'attack';
    const spin = walk ? t * TAU : 0;
    const REST = -1.15;
    let bend = REST + (p.anim === 'idle' ? wave(t) * 0.02 : 0);
    if (atk) {
      if (t < 0.5) bend = REST - ease(t / 0.45) * 0.06;
      else if (t < 0.6) bend = 0.65;
      else if (t < 0.7) bend = -0.3;
      else if (t < 0.8) bend = 0.2;
      else bend = lerp(-0.4, REST, ease((t - 0.8) / 0.2));
    }
    const loaded = !atk || t < 0.5 || t >= 0.87;
    const snapped = atk && t >= 0.5 && t < 0.8;
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 0.9 : 0;
    const peg = [-30, -29];

    // The rear beaver: pushes, gnaws the rope to fire, falls over, and hauls the branch back.
    let rp;
    if (walk) { rp = walkPose(t, { swing: 0, lean: 0.28 }); rp.nearHand = [12, -9]; rp.farHand = [11, -10]; }
    else if (atk && t < 0.5) {
      rp = { ...idlePose(0), lean: 0.42, headTilt: 0.35 + Math.sin(t * 50) * 0.08, nearHand: [9, -6], farHand: [8, -8], brow: 1, mouth: 'grit', eyes: 'shut' };
    } else if (atk && t < 0.8) {
      rp = { ...idlePose(0), lean: -0.3, bob: 1, nearHand: [2, -19], farHand: [-6, -18], mouth: 'o', brow: -1 };
    } else if (atk) {
      rp = { ...idlePose(0), lean: -0.22, nearHand: [9, -15], farHand: [6, -13], brow: 1, mouth: 'grit' };
    } else { rp = idlePose(t); rp.nearHand = [7, -6]; rp.farHand = [-4, -4]; }

    // The front beaver, the foreman: points the way, then covers its ears.
    let fp;
    if (walk) { fp = walkPose((t + 0.5) % 1, { swing: 3 }); fp.nearHand = [13, -13]; }
    else if (atk && t >= 0.375 && t < 0.62) { fp = { ...idlePose(0), nearHand: [1, -17], farHand: [-3, -17], eyes: 'shut', mouth: 'flat', headY: 1 }; }
    else if (atk && t >= 0.62 && t < 0.87) { fp = { ...idlePose(0), nearHand: [4, -24], farHand: [-5, -22], eyes: 'happy', mouth: 'open', bob: -2 }; }
    else { fp = idlePose(p.anim === 'idle' ? t : 0); fp.nearHand = [13, -13]; fp.farHand = [-4, -4]; }

    // Far wheels.
    logSlice(ctx, -22, -11, 9.5, spin + 0.4, true);
    logSlice(ctx, 22, -11, 9.5, spin + 0.4, true);

    ctx.save();
    ctx.translate(0, bob);
    // The log the whole thing is built on, and the player-colored blanket on it.
    log(ctx, -36, -21, 34, -21, 7.5, W.bark);
    const cloth = (b) => { b.moveTo(-17, -29); b.lineTo(13, -29); b.lineTo(15, -15); for (let i = 5; i >= 0; i--) b.quadraticCurveTo(-17 + (i + 0.5) * 5.4, -10, -17 + i * 5.4, -15); b.closePath(); };
    paint(ctx, cloth, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    line(ctx, [[-16, -26], [13, -26]], col.light, 1.6);
    // A pennant at the front, on a stick, for morale.
    limb(ctx, [[27, -27], [27, -52]], 2, W.twig);
    flag(ctx, 28, -52, 13, 8, col.main, walk ? t * 2 : t, { shape: 'pennant', dark: col.dark, light: col.light, amp: 1.5 });
    // The branch, wedged into a split stump.
    rpoly(ctx, [[-12, -27], [0, -27], [-1, -36], [-11, -36]], 2, W.barkLight, { sd: 1.6 });
    const br = springBranch(ctx, -6, -34, bend, 40);
    at(ctx, br.tip[0], br.tip[1], br.ang + Math.PI / 2, (c) => {
      // The cup: a bowl of bark, and a log to throw.
      paint(c, (b) => { b.moveTo(-7.5, -2); b.quadraticCurveTo(-7.5, 5, 0, 5); b.quadraticCurveTo(7.5, 5, 7.5, -2); b.closePath(); }, W.barkDark, { sd: 1.4 });
      if (loaded) log(c, -7, -2.5, 7, -2.5, 3.6, '#c08850');
    });
    // The rope that holds it back, until somebody bites it.
    if (!atk || t < 0.5) line(ctx, [br.tip, peg], ROPE, 1.6);
    else if (snapped) { line(ctx, [peg, [peg[0] + 2, peg[1] - 6]], ROPE, 1.6); line(ctx, [br.tip, [br.tip[0] - 1, br.tip[1] + 6]], ROPE, 1.6); }
    else line(ctx, [br.tip, [peg[0] - 8, peg[1] + 6]], ROPE, 1.6);
    limb(ctx, [[peg[0], peg[1] + 4], [peg[0], peg[1] - 2]], 2.6, W.twig);
    ctx.restore();

    crewBeaver(ctx, 45, fp, col);
    crewBeaver(ctx, -44, rp, col);
    // Near wheels.
    logSlice(ctx, -20, -10, 10, spin);
    logSlice(ctx, 24, -10, 10, spin);
  },
};

// ---------------------------------------------------------------------------------------------------
// Bear: woke up early from her nap, and came in her pyjamas
// ---------------------------------------------------------------------------------------------------

function bearHead(c, H) {
  const r = H.r, P = H.P;
  ellipse(c, 0, 0, r, r * 0.95, W.bear, { sd: r * 0.26, ld: 1.6 });
  ellipse(c, r * 0.74, r * 0.3, r * 0.5, r * 0.38, W.muzzle, { sd: 1.4, light: false });
  ellipse(c, r * 1.1, r * 0.1, 2.8, 2.1, OUTLINE, { outline: false, shade: false, light: false });
  dot(c, r * 1.04, r * 0.02, 0.8, '#ffffff');
  eyes(c, r * 0.32, -r * 0.2, { gap: r * 0.42, r: 1.6, shut: P.eyes === 'shut', happy: P.eyes === 'happy', brow: P.brow, look: P.look });
  if (P.mouth !== 'none') mouth(c, r * 0.82, r * 0.58, P.mouth, P.mouth === 'o' ? r * 0.3 : r * 0.2);
}

// A floppy nightcap in the player color, with a bobble. The near ear pokes out of it.
function nightcap(col) {
  return (c, H) => {
    const r = H.r;
    const cap = (b) => {
      b.moveTo(r * 0.92, -r * 0.5);
      b.quadraticCurveTo(r * 0.75, -r * 1.35, -r * 0.1, -r * 1.3);
      b.quadraticCurveTo(-r * 1.3, -r * 1.5, -r * 1.85, r * 0.2);
      b.quadraticCurveTo(-r * 1.25, -r * 0.4, -r * 1.0, -r * 0.3);
      b.quadraticCurveTo(0, -r * 0.62, r * 0.92, -r * 0.5);
      b.closePath();
    };
    paint(c, cap, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    motif(c, cap, 'slant', alpha(col.light, 0.75), 3, { x0: -40, x1: 30, y0: -30, y1: 10 });
    paint(c, cap, null);
    limb(c, [[-r * 1.02, -r * 0.36], [-r * 0.1, -r * 0.6], [r * 0.9, -r * 0.5]], 3.2, W.cream, { smooth: true });
    circle(c, -r * 1.85, r * 0.24, r * 0.3, W.cream, { sd: 1.4 });
    // Round ears, poking through holes she cut in it herself.
    for (const [x, y, k] of [[-r * 0.38, -r * 1.3, -0.14], [r * 0.34, -r * 1.24, 0]]) {
      circle(c, x, y, r * 0.33, shade(W.bear, k), { light: false, sd: 1.2 });
      circle(c, x + 0.6, y + 0.6, r * 0.15, shade(W.bear, k - 0.25), { outline: false, light: false, shade: false });
    }
  };
}

function pyjamas(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    const build = (b) => roundPath(b, [[-w * 0.42, -h], [w * 0.36, -h], [w * 0.56, 3], [-w * 0.54, 3]], 8);
    paint(c, build, col.main, { shade: col.dark, light: col.light, outline: false, sd: 3 });
    motif(c, build, 'stripes', alpha(col.light, 0.7), 2.6);
    paint(c, build, null);
    for (let i = 0; i < 3; i++) circle(c, w * 0.22 + i * 0.6, -h + 4 + i * 5, 1.3, W.cream, { lw: 1.2, light: false, shade: false });
    poly(c, [[-2, -h], [5, -h], [2, -h + 4]], W.cream, { lw: 1.6, light: false, shade: false });
  };
}

// A big paw with claws, on top of everything, so a swipe looks like a swipe.
function bearPaw(c, hd, k) {
  circle(c, hd[0], hd[1], 4.8, W.bear, { sd: 1.4, light: false });
  for (const d of [-0.6, 0, 0.6]) {
    const a = (k > 0 ? 0.2 : -0.6) + d;
    const x = hd[0] + Math.cos(a) * 4.2, y = hd[1] + Math.sin(a) * 4.2;
    poly(c, [[x, y - 1], [x + Math.cos(a) * 3.4, y + Math.sin(a) * 3.4], [x, y + 1]], W.cream, { lw: 1.1, light: false, shade: false });
  }
}

function bearLook(col, k) {
  return {
    headR: 12, bodyW: 24, bodyH: 19, legLen: 8, legW: 7.4, armLen: 17, armW: 6.4,
    skin: W.bear, hand: W.bear, sleeve: col.main, trousers: W.bear, boots: shade(W.bear, -0.25),
    body: pyjamas(col), head: bearHead, hat: nightcap(col),
    front: (c, J) => bearPaw(c, J.P.nearHand, k),
  };
}

const bear = {
  w: 120, h: 104,
  draw(ctx, p) {
    const t = p.t || 0, atk = p.anim === 'attack';
    let pose, k = 0;
    if (atk) {
      k = strike(t);
      pose = { ...idlePose(0), lean: k * 0.18, squash: k < 0 ? -k * 0.05 : -k * 0.03, brow: 1, mouth: k > 0.3 ? 'open' : 'grit' };
      pose.nearHand = k < 0 ? [lerp(8, -2, -k), lerp(-5, -33, -k)] : [lerp(8, 20, k), lerp(-5, 0, k)];
      pose.farHand = [lerp(-5, -8, Math.abs(k)), lerp(-4, -9, Math.abs(k))];
      pose.nearFoot = [3.5 + Math.max(0, k) * 3, 0];
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 4, bounce: 1.5, swing: 3.5, lean: 0.05 });
      pose.headTilt = pose._s * 0.06;
    } else {
      pose = idlePose(t);
      // A big yawn, once a breath. She was in the middle of a nap.
      if (Math.floor(t * 4) === 2) { pose.mouth = 'o'; pose.eyes = 'shut'; pose.headTilt = -0.08; }
      else pose.eyes = 'happy';
    }
    at(ctx, 0, 0, 0, (c) => folk(c, bearLook(p.color, k), pose), 1.42);
    // Swipe marks, where the claws went.
    if (atk && t >= 0.5 && t < 0.75) {
      for (let i = 0; i < 3; i++) line(ctx, [[22 + i * 5, -58 + i * 2], [38 + i * 4, -44 + i * 2], [44 + i * 2, -22 + i * 2]], alpha('#fffdf5', 0.9), 2.2, { smooth: true });
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Skunk: lobs a stink cloud, from a handstand. Real skunks do this. Wears a peg on its own nose.
// ---------------------------------------------------------------------------------------------------

const SKUNK_TAIL = [[0, 0], [-6, -7], [-9, -18], [-6, -29], [2, -34], [9, -31]];

function skunkHead(c, col, mouthOpen) {
  // In head space: the middle of the head at 0, 0.
  circle(c, -3, -6.5, 2.6, W.skunk, { lw: 2, light: false, sd: 1 });
  const hd = (b) => smoothPath(b, [[-7, -2], [-3, -7.5], [4, -6], [11, -1], [11.5, 2], [4, 5], [-4, 5.5], [-7.5, 2]]);
  paint(c, hd, W.skunk, { sd: 2, ld: 1.2 });
  clipped(c, hd, (cc) => { cc.beginPath(); cc.moveTo(11, -0.6); cc.quadraticCurveTo(2, -6, -8, -6.5); cc.lineTo(-8, -9.5); cc.quadraticCurveTo(3, -9.5, 12, -2.2); cc.closePath(); cc.fillStyle = W.white; cc.fill(); });
  paint(c, hd, null);
  eyes(c, 2.5, -1.2, { gap: 3.2, r: 1.3, color: '#fffdf5', glint: false });
  dot(c, 1.9, -1.2, 0.7, OUTLINE);
  dot(c, 4.9, -1.2, 0.55, OUTLINE);
  circle(c, 11.6, 0.6, 1.6, W.pink, { lw: 1.4, light: false, shade: false });
  // A clothes peg on its own nose. Even a skunk has limits.
  at(c, 8, -1.5, -0.35, (cc) => { rrect(cc, -1.4, -6, 2.8, 7, 0.8, W.wood, { lw: 1.3, light: false, sd: 0.8 }); line(cc, [[0, -5.5], [0, 0.5]], shade(W.wood, -0.35), 0.8); });
  if (mouthOpen) mouth(c, 6, 3.2, 'o', 1.6);
  // A bandana in the player color.
  rpoly(c, [[-8, 2], [7, 4.5], [-1, 14]], 1.8, col.main, { shade: col.dark, light: col.light, sd: 2, lw: 2 });
  circle(c, -7, 2.8, 2.2, col.dark, { lw: 1.6, light: false, shade: false });
}

function skunkTail(c, col, sway) {
  at(c, 0, 0, sway, (cc) => {
    limb(cc, SKUNK_TAIL, 14, W.skunk, { smooth: true });
    line(cc, SKUNK_TAIL.slice(1, 5).map(([x, y]) => [x + 1, y]), W.white, 4.4, { smooth: true });
    // A bow on the tail, in the player color. It is trying.
    at(cc, -5, -9, -0.5, (k) => {
      limb(k, [[0, 0], [-3, 7]], 2.6, col.dark, { lw: 1.6 });
      limb(k, [[0, 0], [3, 7.5]], 2.6, col.main, { lw: 1.6 });
      ellipse(k, -5, -1, 5.6, 3.6, col.main, { shade: col.dark, light: col.light, sd: 1.4, lw: 2, rot: 0.4 });
      ellipse(k, 5, -1, 5.6, 3.6, col.main, { shade: col.dark, light: col.light, sd: 1.4, lw: 2, rot: -0.4 });
      circle(k, 0, 0, 2.6, col.dark, { lw: 1.8, light: false, shade: false });
    });
  });
}

function skunkLeg(c, top, foot, fill) {
  limb(c, [top, foot], 5, fill);
  ellipse(c, foot[0] + 1, foot[1] - 1.2, 3, 1.8, fill, { lw: 1.8, light: false, shade: false });
}

function stinkCloud(c, x, y, u) {
  const a = 1 - u * 0.6;
  c.globalAlpha = a;
  for (const [dx, dy, r] of [[0, 0, 5], [5, -3, 4], [4, 3, 3.6], [-4, -2, 3.4]]) circle(c, x + dx * (1 + u), y + dy * (1 + u), r * (0.7 + u * 0.6), W.stink, { lw: 1.6, light: false, sd: 1.4, shade: '#8fae45' });
  for (const dx of [-3, 3]) line(c, [[x + dx, y - 6 - u * 6], [x + dx + 2, y - 9 - u * 6], [x + dx, y - 12 - u * 6]], '#7b9a3a', 1.2);
  c.globalAlpha = 1;
}

const skunk = {
  w: 112, h: 80,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, atk = p.anim === 'attack', walk = p.anim === 'walk';
    let theta = 0, bob = 0, sway = 0;
    const lift = [0, 0, 0, 0], step = [0, 0, 0, 0];   // far front, far back, near front, near back
    if (walk) {
      const a = t * TAU, s = Math.sin(a), co = Math.cos(a);
      bob = -1.3 * (0.5 + 0.5 * Math.cos(2 * a));
      step[0] = s * 3.2; step[3] = s * 3.2; step[1] = -s * 3.2; step[2] = -s * 3.2;
      lift[0] = lift[3] = Math.max(0, co) * 2.6; lift[1] = lift[2] = Math.max(0, -co) * 2.6;
      sway = Math.sin(a) * 0.08;
    } else if (atk) {
      // A handstand, tail first.
      if (t < 0.12) theta = 0;
      else if (t < 0.45) theta = ease((t - 0.12) / 0.33) * 1.05;
      else if (t < 0.62) theta = 1.05 + Math.sin(((t - 0.45) / 0.17) * Math.PI) * 0.12;
      else theta = 1.05 * (1 - ease((t - 0.62) / 0.38));
      sway = t >= 0.45 && t < 0.7 ? 0.38 : t < 0.45 ? -0.18 * ease(t / 0.45) : 0;
    } else {
      bob = -0.3 - wave(t) * 0.5;
      sway = wave(t) * 0.06;
    }
    const S = [9, -11];
    // Everything but the front legs turns round the shoulders.
    const body = (fn) => { ctx.save(); ctx.translate(S[0], S[1]); ctx.rotate(theta); ctx.translate(-S[0], -S[1] + bob); fn(ctx); ctx.restore(); };

    skunkLeg(ctx, [S[0] - 2, S[1] + bob], [7 + step[0], -lift[0]], shade(W.skunk, -0.2));
    body((c) => {
      skunkLeg(c, [-10, -12], [-12 + step[1], -lift[1]], shade(W.skunk, -0.2));
      at(c, -12, -17, 0, (cc) => skunkTail(cc, col, sway));
      const torso = (b) => ellipsePath(b, -1, -15, 15, 9.5);
      paint(c, torso, W.skunk, { sd: 3, ld: 1.4 });
      clipped(c, torso, (cc) => { cc.beginPath(); ellipsePath(cc, -1, -24.5, 15, 5.5); cc.fillStyle = W.white; cc.fill(); });
      paint(c, torso, null);
      skunkLeg(c, [-7, -11], [-8 + step[3], -lift[3]], W.skunk);
    });
    skunkLeg(ctx, [S[0] + 2, S[1] + bob], [11 + step[2], -lift[2]], W.skunk);
    body((c) => at(c, 16, -18, -theta * 0.75, (cc) => skunkHead(cc, col, atk && t >= 0.45 && t < 0.7)));
    // The stink, launched from the tail.
    if (atk && t >= 0.5) {
      const u = (t - 0.5) / 0.5;
      const tip = turn([-12 + SKUNK_TAIL[5][0], -17 + SKUNK_TAIL[5][1]], [-12, -17], 0.38);
      const s = turn([tip[0], tip[1] + bob], S, theta);
      stinkCloud(ctx, s[0] + 6 + u * 8, s[1] - 2 - u * 4, u);
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Old Mossy (ent): a walking tree with a moss mustache, a mushroom, a sash, and a bird who lives there
// ---------------------------------------------------------------------------------------------------

function rootLeg(c, hip, foot, far) {
  const fill = far ? shade(W.bark, -0.18) : W.bark;
  const knee = [(hip[0] + foot[0]) / 2 + 2.5, (hip[1] + foot[1]) / 2];
  limb(c, [hip, knee, [foot[0], foot[1] - 3]], 8.5, fill);
  for (const d of [-5, 0, 5]) limb(c, [[foot[0], foot[1] - 3], [foot[0] + d * 1.3 + 2, foot[1] + 0.5]], 3.2, fill);
}

// A branch for an arm: shoulder, elbow, hand, three twig fingers, and some leaves.
// ang 0 points down, PI / 2 forward, PI up.
function branchArm(c, sh, ang, far) {
  const fill = far ? shade(W.bark, -0.18) : W.bark;
  const el = [sh[0] + Math.sin(ang) * 14, sh[1] + Math.cos(ang) * 14];
  const a2 = ang + 0.4;
  const hd = [el[0] + Math.sin(a2) * 12, el[1] + Math.cos(a2) * 12];
  limb(c, [sh, el, hd], 8, fill, { light: !far });
  for (const d of [-0.55, 0, 0.55]) { const a3 = a2 + d; limb(c, [hd, [hd[0] + Math.sin(a3) * 7, hd[1] + Math.cos(a3) * 7]], 3, fill); }
  leaf(c, el[0], el[1], -ang + 2.2, 8, far ? W.leafDark : W.leaf);
  leaf(c, el[0], el[1], -ang + 3.4, 7, far ? shade(W.amber, -0.15) : W.amber);
  return hd;
}

function entCanopy(c) {
  const crown = (b) => fleecePath(b, -1, -80, 38, 18, 9, 0.3);
  paint(c, crown, W.leaf, { shade: W.leafDark, light: false, outline: false, sd: 6 });
  clipped(c, crown, (cc) => {
    // Clumps of leaves, lit from the top left, a few of them turning.
    for (const [x, y, r, fill] of [[-24, -84, 11, W.leaf], [-4, -93, 12, W.leaf], [18, -88, 11, W.amber], [-14, -71, 9, W.leaf], [8, -74, 10, W.leaf], [30, -76, 8, W.autumn]]) {
      cc.beginPath(); ellipsePath(cc, x + 2, y + 3, r, r * 0.8); cc.fillStyle = shade(fill, -0.25); cc.fill();
      cc.beginPath(); ellipsePath(cc, x, y, r, r * 0.8); cc.fillStyle = fill; cc.fill();
      cc.beginPath(); ellipsePath(cc, x - r * 0.3, y - r * 0.32, r * 0.5, r * 0.34); cc.fillStyle = shade(fill, 0.3); cc.fill();
    }
  });
  paint(c, crown, null);
  // Moss hanging down, like a fringe that needs a trim.
  for (const [x, len] of [[-20, 10], [-9, 7], [12, 9], [25, 6]]) line(c, [[x, -63], [x - 1, -63 + len * 0.5], [x + 0.5, -63 + len]], W.moss, 2.4, { smooth: true });
}

function nestAndBird(c, startled) {
  ellipse(c, 4, -100, 9, 4, '#8a6440', { sd: 1.4, light: false });
  for (const [a, b] of [[-4, 2], [0, 6], [6, 11]]) line(c, [[a, -100], [b, -98]], shade('#8a6440', -0.3), 1);
  const by = startled ? -110 : -104;
  at(c, 5, by, startled ? -0.2 : 0, (b) => {
    ellipse(b, 0, 0, 4.6, 3.8, '#a5704a', { sd: 1.2, lw: 2 });
    ellipse(b, 2.2, 1.2, 2.4, 2, '#f0a04a', { outline: false, light: false, shade: false });
    poly(b, [[3.8, -1.8], [7.4, -1], [3.8, -0.2]], '#f2c230', { lw: 1.2, light: false, shade: false });
    dot(b, 2, -1.6, 0.8, OUTLINE);
    if (startled) {
      limb(b, [[-1, -1], [-6, -7]], 2.2, '#8a5a38', { lw: 1.6 });
      limb(b, [[1, -2], [3, -9]], 2.2, '#8a5a38', { lw: 1.6 });
    } else poly(b, [[-4, -1], [-8, -3], [-7, 1]], '#8a5a38', { lw: 1.4, light: false, shade: false });
  });
}

const ent = {
  w: 128, h: 122,
  // Drawn a little under full size, so the bird on top stays near the height of other big specials.
  draw(ctx, p) { at(ctx, 0, 0, 0, (c) => entDraw(c, p), 0.88); },
};

function entDraw(ctx, p) {
  const col = p.color, t = p.t || 0, atk = p.anim === 'attack', walk = p.anim === 'walk';
  let bob = 0, lean = 0, near = 0.5, far = -0.55, k = 0;
  let nf = [9, 0], ff = [-9, 0];
  if (walk) {
    const a = t * TAU, s = Math.sin(a), co = Math.cos(a);
    nf = [9 + s * 5.5, -Math.max(0, co) * 4.5];
    ff = [-9 - s * 5.5, -Math.max(0, -co) * 4.5];
    bob = -1.8 * (0.5 + 0.5 * Math.cos(2 * a));
    lean = 0.04 + s * 0.03;
    near = 0.5 - s * 0.3; far = -0.55 + s * 0.3;
  } else if (atk) {
    k = strike(t);
    lean = k * 0.13;
    near = k < 0 ? lerp(0.5, 3.3, -k) : lerp(0.5, 1.15, k);
    far = -0.55 - Math.max(0, -k) * 0.5;
    nf = [9 + Math.max(0, k) * 4, 0];
  } else {
    const b = wave(t);
    bob = -0.5 - b * 0.7;
    near = 0.5 + b * 0.06; far = -0.55 - b * 0.06;
  }
  const startled = atk && t >= 0.5 && t < 0.87;
  const hip = [0, -18];
  const trunkSpace = (fn) => { ctx.save(); ctx.translate(0, bob); ctx.translate(hip[0], hip[1]); ctx.rotate(lean); ctx.translate(-hip[0], -hip[1]); fn(ctx); ctx.restore(); };

  rootLeg(ctx, [-7, -18 + bob], ff, true);
  trunkSpace((c) => {
    branchArm(c, [-11, -54], far, true);
    const trunk = (b) => roundPath(b, [[-18, -12, 5], [-15, -63, 6], [-6, -68, 6], [10, -67, 6], [15, -62, 6], [19, -12, 5]]);
    barkFill(c, trunk, -18, 37, { top: -68, bottom: -12, grooves: 4 });
    // A mushroom, growing where nobody asked it to.
    limb(c, [[-17, -36], [-21, -37]], 2.6, W.cream, { lw: 1.6 });
    paint(c, (b) => { b.moveTo(-27, -37); b.quadraticCurveTo(-25, -44, -19.5, -42); b.quadraticCurveTo(-17, -40, -18, -37); b.closePath(); }, '#d9473a', { lw: 1.8, sd: 1, light: false });
    dot(c, -23, -40, 0.9, '#fffdf5'); dot(c, -20.5, -41, 0.7, '#fffdf5');
    // The sash, in the player color, tied in a bow round the back.
    const sash = (b) => roundPath(b, [[-19, -36, 2], [20, -32, 2], [20.5, -22, 2], [-19.5, -26, 2]]);
    paint(c, sash, col.main, { shade: col.dark, light: col.light, sd: 2.6 });
    line(c, [[-18, -33.5], [19.5, -29.5]], col.light, 1.4);
    limb(c, [[-17, -29], [-23, -18]], 4, col.dark, { lw: 2 });
    limb(c, [[-16, -29], [-19, -15]], 4, col.main, { lw: 2 });
    ellipse(c, -22, -34, 5, 3.4, col.main, { rot: -0.6, shade: col.dark, light: false, sd: 1.4, lw: 2 });
    ellipse(c, -22, -25, 5, 3.4, col.main, { rot: 0.6, shade: col.dark, light: false, sd: 1.4, lw: 2 });
    circle(c, -18.5, -29.5, 2.6, col.dark, { lw: 1.8, light: false, shade: false });
    // The face: two knotholes for eyes, mossy brows, a knot for a nose, and a mustache.
    for (const [x, y, rx, ry] of [[3.5, -49, 2.9, 3.5], [11.5, -48.5, 2.3, 3.1]]) {
      ellipse(c, x, y, rx, ry, '#3a2a20', { lw: 1.6, light: false, shade: false });
      dot(c, x + 0.5, y - 1, 0.9, '#f6efd8');
    }
    const brow = k < -0.2 ? 1.2 : 0;
    soft(c, [[-1, -53 + brow * 0.5], [4, -56.5], [8, -54 + brow], [4, -52.5]], W.moss, { lw: 1.6, light: false, sd: 1 });
    soft(c, [[8.5, -53 + brow], [12, -56], [16, -53], [12, -51.5]], W.moss, { lw: 1.6, light: false, sd: 1 });
    if (atk && k > 0.3) ellipse(c, 10.5, -36.5, 4, 2.6, '#3a2a20', { lw: 1.4, light: false, shade: false });
    ellipse(c, 18, -43, 3.6, 3, W.barkLight, { lw: 2, light: false, sd: 1 });
    soft(c, [[4, -40], [11, -42], [19, -41], [22, -37], [17, -36.5], [12, -38.5], [8, -36], [3.5, -37]], W.moss, { lw: 1.8, sd: 1.2, ld: 0.8 });
    entCanopy(c);
    nestAndBird(c, startled);
  });
  rootLeg(ctx, [7, -18 + bob], nf, false);
  trunkSpace((c) => branchArm(c, [13, -52], near, false));
}

// ---------------------------------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------------------------------

// A round window: dark glass, a warm light, a cross of frame, and a rim.
function roundWindow(c, x, y, r, o = {}) {
  circle(c, x, y, r + 1.6, o.rim || W.barkLight, { sd: 1, light: false, lw: 2 });
  circle(c, x, y, r, o.lit ? W.lamp : W.glass, { shade: o.lit ? '#f0a83a' : false, light: false, lw: 1.6, sd: r * 0.4 });
  line(c, [[x - r, y], [x + r, y]], W.barkDark, 1.3);
  line(c, [[x, y - r], [x, y + r]], W.barkDark, 1.3);
}

// A round front door, the kind every burrow should have. In the player color.
function roundDoor(c, x, y, r, col) {
  circle(c, x, y, r + 3.6, W.stone, { sd: 2, ld: 1.2 });
  for (let i = 0; i < 9; i++) {
    const a = Math.PI + (i / 8) * Math.PI;
    line(c, [[x + Math.cos(a) * r, y + Math.sin(a) * r], [x + Math.cos(a) * (r + 3.6), y + Math.sin(a) * (r + 3.6)]], shade(W.stone, -0.35), 1);
  }
  const d = (b) => ellipsePath(b, x, y, r, r);
  paint(c, d, col.main, { shade: col.dark, light: col.light, sd: r * 0.24 });
  clipped(c, d, (cc) => { for (let i = -2; i <= 2; i++) line(cc, [[x + i * r * 0.36, y - r], [x + i * r * 0.36, y + r]], col.dark, 1.1); });
  paint(c, d, null);
  circle(c, x, y, r * 0.16, GOLD, { lw: 1.4, sd: 0.8 });
}

// ---------------------------------------------------------------------------------------------------
// The Great Oak (keep): many doors, all of them small
// ---------------------------------------------------------------------------------------------------

function greatOak(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, active = (p.active || 0) > 0.25;
  // The canopy at the back, darker.
  for (const [x, y, rx, ry, s] of [[-72, -158, 43, 34, 1], [73, -156, 43, 34, 2], [0, -190, 74, 42, 3], [-44, -204, 42, 28, 4], [46, -202, 42, 28, 5]]) {
    blob(ctx, x, y, rx, ry, W.leafDark, { seed: s, lumps: 8, wobble: 0.1, light: false, sd: 5 });
  }
  // Big branches.
  limb(ctx, [[-22, -126], [-54, -146], [-92, -150]], 15, W.bark, { smooth: true, light: true });
  limb(ctx, [[22, -126], [56, -144], [94, -148]], 14, W.bark, { smooth: true, light: true });
  limb(ctx, [[2, -138], [-4, -166], [6, -192]], 15, W.bark, { smooth: true, light: true });

  // The trunk, flared at the foot, and its roots.
  const trunk = (c) => { c.moveTo(-68, 2); c.quadraticCurveTo(-44, -4, -42, -40); c.lineTo(-36, -136); c.quadraticCurveTo(0, -146, 36, -136); c.lineTo(42, -40); c.quadraticCurveTo(44, -4, 70, 2); c.closePath(); };
  barkFill(ctx, trunk, -68, 138, { top: -142, bottom: 2, grooves: 9 });
  for (const [pts, w] of [[[[-56, -2], [-84, 0], [-100, 4]], 10], [[[56, -2], [86, -1], [104, 4]], 10], [[[-30, 0], [-44, 6]], 7], [[[30, 0], [46, 6]], 7]]) limb(ctx, pts, w, W.bark, { smooth: true });

  // The front door, in the player color, with a mat that is too small for anyone but a mouse.
  paint(ctx, (c) => { c.moveTo(-21, 0); c.lineTo(-21, -30); c.arc(0, -30, 21, Math.PI, 0); c.lineTo(21, 0); c.closePath(); }, W.barkLight, { sd: 2 });
  door(ctx, 0, 0, 32, 44, { wood: col.main });
  rrect(ctx, -11, -2.5, 22, 4, 1.5, W.straw, { lw: 1.6, light: false, sd: 1 });
  // A lantern on a hook.
  line(ctx, [[24, -48], [30, -48], [30, -44]], W.barkDark, 1.4);
  rrect(ctx, 26.5, -44, 7, 9, 2, W.lamp, { lw: 1.8, light: false, sd: 1.2, shade: '#f0a83a' });

  // Doors up the trunk, with a ladder and a balcony. Everybody has their own front door.
  beam(ctx, -40, -76, -10, -76, 4, W.wood);
  door(ctx, -24, -77, 14, 20, { wood: col.main });
  for (const x of [-36, -28]) limb(ctx, [[x, 0], [x, -78]], 2.4, W.wood);
  for (let y = -8; y > -76; y -= 9) line(ctx, [[-36, y], [-28, y]], W.wood, 2.2);
  door(ctx, 22, -110, 12, 17, { wood: col.main });
  beam(ctx, 10, -109, 40, -109, 4, W.wood);
  for (const x of [12, 20, 28, 36]) limb(ctx, [[x, -110], [x, -118]], 1.6, W.wood, { lw: 1.6 });
  line(ctx, [[10, -118], [40, -118]], W.wood, 2.2);
  roundWindow(ctx, 20, -64, 6.5, { lit: true });
  roundWindow(ctx, -12, -122, 5.5, { lit: true });
  // A tiny door in the root, for a beetle with a very small key.
  rrect(ctx, 49, -9, 6, 8, 3, col.main, { lw: 1.4, light: false, shade: col.dark, sd: 1 });
  // A knothole with a squirrel in it. When the Oak shoots, the squirrel throws.
  circle(ctx, -24, -38, 8, '#3a2a20', { lw: 2, light: false, shade: false });
  at(ctx, -24, -35, 0, (c) => {
    ellipse(c, 0, 0, 5.5, 5, W.squirrel, { sd: 1.4, lw: 2 });
    tuftedEar(c, -3, -4, -0.2, W.squirrel);
    ellipse(c, 3.2, 1.4, 2.6, 2, W.cream, { lw: 1.4, light: false, shade: false });
    eyes(c, 1.5, -1, { gap: 3, r: 1.1, glint: false, brow: active ? 1 : 0 });
    if (active) { limb(c, [[-3, 3], [-6, -6]], 3, W.squirrel, { lw: 1.8 }); acorn(c, -6.5, -9.5, 2.4, { lw: 1.4 }); }
  });

  // The canopy in front: leaves, some turning, and acorns.
  for (const [x, y, r, fill, s] of [
    [-92, -146, 24, W.leaf, 11], [-58, -174, 30, W.amber, 12], [-18, -208, 32, W.leaf, 13], [26, -214, 30, W.leafLight, 14],
    [62, -178, 32, W.leaf, 15], [96, -146, 22, W.autumn, 16], [2, -226, 24, W.leaf, 17], [-30, -160, 18, W.leafLight, 18], [34, -160, 18, W.leaf, 19],
  ]) {
    const clump = (b) => fleecePath(b, x, y, r, r * 0.8, 7 + (s % 3), 0.22);
    paint(ctx, clump, fill, { sd: Math.min(5, r * 0.2), light: false });
    clipped(ctx, clump, (c) => { c.beginPath(); ellipsePath(c, x - r * 0.3, y - r * 0.3, r * 0.45, r * 0.28); c.fillStyle = shade(fill, 0.28); c.fill(); });
  }
  for (const [x, y] of [[-74, -132], [46, -136], [88, -128], [-104, -128], [-8, -148]]) acorn(ctx, x, y, 4.4, { lw: 1.8 });
  // A banner from each big branch, and a swing on the left.
  banner(ctx, -62, -150, 17, 32, col.main, { foot: 'notch', shade: col.dark, emblem: (c, w) => oakLeaf(c, 0, w * 0.4, 0, w * 0.75, W.cream, { lw: 1.4, vein: 0.9 }) });
  banner(ctx, 66, -148, 17, 32, col.main, { foot: 'notch', shade: col.dark, emblem: (c, w) => oakLeaf(c, 0, w * 0.4, 0, w * 0.75, W.cream, { lw: 1.4, vein: 0.9 }) });
  line(ctx, [[-102, -140], [-102, -96]], ROPE, 1.4);
  line(ctx, [[-89, -142], [-89, -96]], ROPE, 1.4);
  rrect(ctx, -106, -97, 21, 4, 1.5, W.wood, { lw: 1.8, light: false, sd: 1 });

  cracks(ctx, hurt, [[-34, -130, 26, 40], [12, -100, 24, 40], [-36, -60, 20, 40], [24, -48, 16, 30]], 61);
  gashes(ctx, hurt, [[-30, -132, 20, 30], [4, -96, 24, 24], [-34, -64, 14, 24], [26, -40, 10, 20]], 62);
}

const keepArt = {
  w: 240, h: 260,
  draw(ctx, p) { rising(ctx, p, 220, 236, (c) => greatOak(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 0, -230, 18, p.color, loop(p.time, 1.3), { w: 22, fh: 12 });
    // A leaf drifting down, now and then.
    const u = loop(p.time, 5.2);
    if (u < 0.6) {
      const v = u / 0.6;
      leaf(ctx, -70 + Math.sin(v * 9) * 8 + v * 20, -130 + v * 126, Math.sin(v * 7) * 1.2, 6, W.amber, { lw: 1.4 });
    }
    if (p.hurt > 0.4) { smoke(ctx, -20, -150, p.time, p.hurt); smoke(ctx, 40, -100, p.time + 0.7, p.hurt); }
  },
};

// ---------------------------------------------------------------------------------------------------
// Burrow (barracks): a hill with a round door, a crooked chimney, and a pinecone to practice on
// ---------------------------------------------------------------------------------------------------

function burrow(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The chimney, behind the hill, and not quite straight.
  rpoly(ctx, [[17, -52], [29, -52], [31, -88], [19, -90]], 2, W.stone, { sd: 2.4 });
  rrect(ctx, 16, -95, 17, 6, 2, shade(W.stone, -0.15), { light: false, sd: 1.4 });

  const hill = (c) => { c.moveTo(-58, 2); c.bezierCurveTo(-58, -52, -30, -78, 2, -78); c.bezierCurveTo(34, -78, 58, -50, 58, 2); c.closePath(); };
  paint(ctx, hill, W.earth, { shade: false, light: false, outline: false });
  clipped(ctx, hill, (c) => {
    c.fillStyle = shade(W.earth, -0.18); c.beginPath(); ellipsePath(c, 50, -10, 30, 70); c.fill();
    // The grass on top, with a wavy hem.
    c.beginPath(); c.moveTo(-70, -80);
    c.lineTo(70, -80); c.lineTo(70, -44);
    for (let i = 10; i >= 0; i--) { const x = -62 + i * 12.4; c.quadraticCurveTo(x + 6.2, -40 + (i % 2 ? -4 : 4) - Math.abs(x) * 0.12, x, -44 - Math.abs(x) * 0.14); }
    c.closePath(); c.fillStyle = W.grass; c.fill();
    c.fillStyle = shade(W.grass, 0.25); c.beginPath(); ellipsePath(c, -18, -72, 22, 6); c.fill();
    for (const [x, y, r] of [[-40, -18, 3], [-30, -8, 2.2], [38, -14, 2.6], [46, -26, 2], [26, -6, 2.4]]) { c.beginPath(); ellipsePath(c, x, y, r, r * 0.7); c.fillStyle = shade(W.stone, -0.1); c.fill(); }
  });
  paint(ctx, hill, null);

  roundDoor(ctx, -10, -19, 18, col);
  rrect(ctx, -22, -1.5, 24, 4, 1.5, W.straw, { lw: 1.6, light: false, sd: 1 });
  // A round window with shutters, and a window box.
  rrect(ctx, 21, -42, 6, 15, 1.5, col.main, { lw: 1.8, shade: col.dark, light: false, sd: 1 });
  rrect(ctx, 43, -42, 6, 15, 1.5, col.main, { lw: 1.8, shade: col.dark, light: false, sd: 1 });
  roundWindow(ctx, 35, -35, 7.5, { lit: true });
  // Flowers and mushrooms on the roof.
  for (const [x, y, f] of [[-34, -60, '#ff7ab8'], [-24, -68, '#fffdf5'], [30, -64, '#f2c230'], [40, -56, '#fffdf5']]) {
    line(ctx, [[x, y + 5], [x, y]], W.leafDark, 1.4);
    circle(ctx, x, y, 2.4, f, { lw: 1.4, light: false, sd: 0.8 });
    dot(ctx, x, y, 0.8, '#f2c230');
  }
  limb(ctx, [[-44, -42], [-44, -47]], 2.4, W.cream, { lw: 1.6 });
  paint(ctx, (c) => { c.moveTo(-50, -46); c.quadraticCurveTo(-44, -54, -38, -46); c.closePath(); }, '#d9473a', { lw: 1.8, light: false, sd: 1 });
  // A pinecone on a stick, for practice. It wears an acorn cap. It has never won.
  limb(ctx, [[-49, 2], [-49, -22]], 2.4, W.twig);
  limb(ctx, [[-55, -16], [-43, -16]], 2, W.twig);
  const cone = (c) => ellipsePath(c, -49, -27, 6, 8.5);
  paint(ctx, cone, '#8a5a34', { sd: 2 });
  clipped(ctx, cone, (c) => { for (let i = -3; i <= 3; i++) { line(c, [[-55, -32 + i * 4], [-43, -26 + i * 4]], shade('#8a5a34', -0.35), 1); line(c, [[-55, -26 + i * 4], [-43, -32 + i * 4]], shade('#8a5a34', -0.35), 1); } });
  paint(ctx, cone, null);
  at(ctx, -49, -27, 0, (c) => acornHelmet(c, { r: 6.4 }));
  // Spare twig swords in a pot.
  for (const a of [-0.3, 0, 0.25]) at(ctx, 46, -9, a, (c) => { limb(c, [[0, 0], [0, -20]], 2, W.twig); leaf(c, 0, -19, 0.4, 5, W.leaf, { lw: 1.2 }); });
  rpoly(ctx, [[40, -12], [52, -12], [50, 1], [42, 1]], 2, '#c46b3a', { sd: 1.6 });

  cracks(ctx, hurt, [[-40, -60, 26, 26], [10, -60, 30, 20], [24, -24, 20, 18]], 71);
}

const barracksArt = {
  w: 120, h: 130,
  draw(ctx, p) { rising(ctx, p, 112, 96, (c) => burrow(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    smoke(ctx, 24, -96, p.time, 0.35, '#d8d2ca');
    flagpole(ctx, -16, -76, 24, p.color, loop(p.time, 1.2), { w: 15, fh: 9 });
    if (p.hurt > 0.4) smoke(ctx, -14, -56, p.time + 0.5, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Owl Roost (tower): an old tree, a birdhouse, and an owl in spectacles who is asleep until needed
// ---------------------------------------------------------------------------------------------------

function owl(c, x, y, awake) {
  at(c, x, y, 0, (o) => {
    if (awake) {
      // Wings out, an acorn held over the edge.
      soft(o, [[-6, -2], [-18, -6], [-20, 2], [-8, 6]], '#8a6440', { sd: 1.4, lw: 2 });
      soft(o, [[6, -2], [18, -8], [21, 0], [8, 6]], '#8a6440', { sd: 1.4, lw: 2 });
      acorn(o, 21, 4, 3, { lw: 1.5 });
    }
    ellipse(o, 0, 2, 9.5, 10, '#9b7653', { sd: 2.4, ld: 1.4 });
    ellipse(o, 0, 5, 5.5, 6, '#e8d3ad', { outline: false, light: false, sd: 1.2 });
    for (let i = 0; i < 3; i++) line(o, [[-2.5 + i * 2.5, 3 + (i % 2)], [-1.5 + i * 2.5, 4.5 + (i % 2)]], '#9b7653', 1);
    // Ear tufts and a pale face.
    poly(o, [[-8, -5], [-9, -12], [-4, -7]], '#9b7653', { lw: 1.8, light: false, sd: 1 });
    poly(o, [[8, -5], [9, -12], [4, -7]], '#9b7653', { lw: 1.8, light: false, sd: 1 });
    ellipse(o, -3.6, -3, 4.2, 4, '#efe2c4', { lw: 1.6, light: false, shade: false });
    ellipse(o, 3.6, -3, 4.2, 4, '#efe2c4', { lw: 1.6, light: false, shade: false });
    if (awake) {
      circle(o, -3.6, -3, 2.4, OUTLINE, { outline: false, light: false, shade: false });
      circle(o, 3.6, -3, 2.4, OUTLINE, { outline: false, light: false, shade: false });
      dot(o, -4.3, -3.8, 0.8, '#ffffff'); dot(o, 2.9, -3.8, 0.8, '#ffffff');
    } else {
      eyes(o, 0, -3, { gap: 7.2, r: 1.6, shut: true });
    }
    // Spectacles. Asleep, they slide down the beak.
    const sy = awake ? -3 : -0.5;
    for (const sx of [-3.6, 3.6]) ring(o, sx, sy, 3.6, GOLD, 1.2);
    line(o, [[-0.4, sy], [0.4, sy]], GOLD, 1.2);
    poly(o, [[-1.6, 0], [1.6, 0], [0, 3.6]], '#e9a23a', { lw: 1.3, light: false, shade: false });
  });
}

function owlRoost(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, awake = (p.active || 0) > 0.25;
  const trunk = (c) => { c.moveTo(-30, 2); c.quadraticCurveTo(-17, -4, -16, -26); c.lineTo(-13, -94); c.lineTo(13, -94); c.lineTo(16, -26); c.quadraticCurveTo(17, -4, 30, 2); c.closePath(); };
  barkFill(ctx, trunk, -30, 60, { top: -94, bottom: 2, grooves: 5 });
  limb(ctx, [[-20, -1], [-38, 4]], 7, W.bark);
  limb(ctx, [[20, -1], [38, 4]], 7, W.bark);
  // A stub of a branch with a few leaves on it, and some ivy.
  limb(ctx, [[12, -62], [24, -72], [30, -72]], 5, W.bark, { smooth: true });
  leaf(ctx, 30, -72, 1.3, 9, W.leaf);
  leaf(ctx, 26, -72, -0.4, 8, W.amber);
  for (const [x, y] of [[-15, -12], [-13, -24], [-15, -36], [-12, -46]]) leaf(ctx, x, y, -0.9, 7, W.leafDark, { lw: 1.4 });
  // A ladder, for the owl's visitors.
  for (const x of [-6, 4]) limb(ctx, [[x, 0], [x, -94]], 2.2, W.wood);
  for (let y = -8; y > -92; y -= 9) line(ctx, [[-6, y], [4, y]], W.wood, 2);

  // The roost: a wooden box with a round door.
  const box = (c) => rrectPath(c, -25, -128, 50, 36, 3);
  paint(ctx, box, W.wood, { sd: 3 });
  clipped(ctx, box, (c) => { for (let y = -120; y < -92; y += 8) line(c, [[-25, y], [25, y]], shade(W.wood, -0.3), 1.1); });
  paint(ctx, box, null);
  beam(ctx, -30, -92, 30, -92, 5, W.barkDark);
  circle(ctx, 0, -110, 13, '#3a2a20', { lw: 2.2, light: false, shade: false });
  owl(ctx, 0, -110, awake);
  limb(ctx, [[-8, -96], [8, -96]], 2.4, W.twig);
  // A basket of acorns, hanging ready.
  line(ctx, [[22, -126], [32, -126], [32, -116]], W.barkDark, 1.4);
  rpoly(ctx, [[26, -116], [38, -116], [36, -106], [28, -106]], 2, W.straw, { sd: 1.4 });
  acorn(ctx, 30, -118, 2.4, { lw: 1.3 });
  acorn(ctx, 34.5, -118.5, 2.4, { lw: 1.3 });
  // The roof, in the player color.
  gable(ctx, 0, -125, 66, 28, col.main, { shade: col.dark, rows: 3 });
  rrect(ctx, -34, -128, 68, 4, 1.5, W.barkDark, { light: false });

  cracks(ctx, hurt, [[-12, -84, 24, 40], [-20, -126, 40, 20], [-14, -40, 28, 30]], 81);
  gashes(ctx, hurt, [[6, -84, 6, 30], [-16, -120, 32, 14], [-14, -44, 8, 26]], 82);
}

const towerArt = {
  w: 110, h: 170,
  draw(ctx, p) { rising(ctx, p, 70, 152, (c) => owlRoost(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 0, -153, 10, p.color, loop(p.time, 1.2), { w: 15, fh: 9 });
    if (p.hurt > 0.4) smoke(ctx, -14, -132, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Acorn Hoard (mine): a hollow stump, very full, with a squirrel diving in head first
// ---------------------------------------------------------------------------------------------------

function acornHoard(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  const stump = (c) => { c.moveTo(-46, 2); c.quadraticCurveTo(-36, -4, -36, -18); c.lineTo(-34, -48); c.lineTo(34, -48); c.lineTo(36, -18); c.quadraticCurveTo(36, -4, 46, 2); c.closePath(); };
  barkFill(ctx, stump, -46, 92, { top: -48, bottom: 2, grooves: 7 });
  limb(ctx, [[-34, -1], [-52, 4]], 7, W.bark);
  limb(ctx, [[34, -1], [52, 4]], 7, W.bark);
  // The cut top: pale rings round a hole full of acorns.
  ellipse(ctx, 0, -48, 34, 8, W.ring, { light: false, sd: 1.6 });
  ellipse(ctx, 0, -48.5, 27, 5.5, '#4a3424', { outline: false, light: false, shade: false });
  // The heap.
  soft(ctx, [[-30, -48], [-22, -62], [-8, -74], [8, -74], [22, -62], [30, -48], [0, -44]], shade(W.acorn, -0.2), { sd: 3, light: false });
  // The squirrel, all the way in. Only the back half is still with us.
  at(ctx, 9, -70, 0.25, (c) => {
    limb(c, [[-2, 0], [-6, -14], [-2, -26], [6, -28], [8, -22]], 9, W.tail, { smooth: true });
    line(c, [[-4, -10], [-3, -22], [3, -26]], shade(W.tail, 0.3), 3, { smooth: true });
    limb(c, [[-1, -2], [-4, -9]], 4, W.squirrel); ellipse(c, -4.5, -10.5, 2.8, 1.8, shade(W.squirrel, -0.25), { lw: 1.6, light: false });
    limb(c, [[3, -2], [6, -8]], 4, W.squirrel); ellipse(c, 6.5, -9.5, 2.8, 1.8, shade(W.squirrel, -0.25), { lw: 1.6, light: false });
    ellipse(c, 1, 1, 6, 4, W.squirrel, { sd: 1.4 });
  });
  for (const [x, y, s] of [[-24, -53, 4.5], [-13, -55, 4.8], [-1, -54, 4.8], [11, -55, 4.6], [23, -53, 4.4], [-18, -62, 4.4], [-6, -64, 4.6], [17, -62, 4.2], [-11, -72, 4.2], [0, -78, 4.2]]) acorn(ctx, x, y, s, { lw: 1.8 });
  // A little door in the side, with the hoard spilling out of it.
  paint(ctx, (c) => { c.moveTo(-26, 0); c.lineTo(-26, -12); c.arc(-18, -12, 8, Math.PI, 0); c.lineTo(-10, 0); c.closePath(); }, '#3a2a20', { light: false, shade: false });
  for (const [x, y] of [[-22, -3], [-15, -3], [-6, -2]]) acorn(ctx, x, y, 3.2, { lw: 1.5 });

  // A sack in the player color, for when the stump is full. It is always full.
  const sack = (c) => smoothPath(c, [[-56, 2], [-58, -12], [-52, -24], [-44, -26], [-38, -20], [-36, -8], [-38, 2]]);
  paint(ctx, sack, col.main, { shade: col.dark, light: col.light, sd: 3 });
  limb(ctx, [[-52, -24], [-43, -25]], 2.6, '#c9a66b', { lw: 1.6 });
  acorn(ctx, -48, -29, 3.6, { lw: 1.6 });
  // A wheelbarrow in the player color, full, and a little lopsided.
  limb(ctx, [[30, -12], [22, -18]], 2.4, W.wood);
  limb(ctx, [[33, -8], [33, 0]], 2.2, W.wood);
  for (const [x, y] of [[38, -23], [45, -24], [51, -22], [42, -28]]) acorn(ctx, x, y, 3.3, { lw: 1.5 });
  rpoly(ctx, [[29, -20], [58, -20], [54, -6], [33, -8]], 2, col.main, { shade: col.dark, light: col.light, sd: 2.2 });
  line(ctx, [[31, -16.5], [56, -16.5]], col.light, 1.4);
  circle(ctx, 52, -4.5, 4.6, W.barkDark, { sd: 1, lw: 2 });
  dot(ctx, 52, -4.5, 1.2, W.ring);

  cracks(ctx, hurt, [[-30, -40, 24, 30], [6, -40, 24, 30]], 91);
  gashes(ctx, hurt, [[-30, -40, 18, 24], [12, -38, 16, 24]], 92);
}

const mineArt = {
  w: 120, h: 120,
  draw(ctx, p) { rising(ctx, p, 104, 86, (c) => acornHoard(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, -22, -62, 26, p.color, loop(p.time, 1.3), { w: 15, fh: 9 });
    // The golden acorn. Everybody is looking for it. It is right there.
    const u = loop(p.time, 2.6);
    if (u < 0.3) sparkle(ctx, 0, -84, 5 * Math.sin((u / 0.3) * Math.PI), '#fffbe0');
    if (p.hurt > 0.4) smoke(ctx, 10, -60, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Beehive (special): a straw skep on a table, a tablecloth in the player color, and a sign for bears
// ---------------------------------------------------------------------------------------------------

function beehive(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The table, and its cloth.
  rrect(ctx, -9, -36, 18, 36, 3, W.bark, { sd: 2.4 });
  const cloth = (c) => { c.moveTo(-44, -44); c.lineTo(44, -44); c.lineTo(46, -24); for (let i = 7; i >= 0; i--) c.quadraticCurveTo(-46 + (i + 0.5) * 11.5, -17, -46 + i * 11.5, -24); c.closePath(); };
  paint(ctx, cloth, col.main, { shade: col.dark, light: col.light, sd: 3 });
  motif(ctx, cloth, 'checks', alpha(col.light, 0.55), 5.5, { x0: -50, x1: 50, y0: -46, y1: -14 });
  paint(ctx, cloth, null);
  rrect(ctx, -46, -48, 92, 5, 2, W.wood, { light: false, sd: 1.4 });

  // The skep: coils of straw, a little door, and honey where it should not be.
  const dome = (c) => { c.moveTo(-36, -47); c.bezierCurveTo(-38, -86, -22, -114, 0, -114); c.bezierCurveTo(22, -114, 38, -86, 36, -47); c.closePath(); };
  paint(ctx, dome, W.straw, { sd: 6, ld: 2.4 });
  clipped(ctx, dome, (c) => {
    for (let y = -55; y > -114; y -= 9) {
      line(c, [[-40, y + 3], [0, y - 1], [40, y + 3]], shade(W.straw, -0.3), 1.6, { smooth: true });
      for (let x = -36 + ((y / 9) % 2 ? 4 : 0); x < 40; x += 8) line(c, [[x, y + 1], [x + 2, y - 5]], shade(W.straw, -0.18), 0.9);
    }
  });
  paint(ctx, dome, null);
  paint(ctx, (c) => { c.moveTo(-8, -47); c.quadraticCurveTo(-8, -56, 0, -56); c.quadraticCurveTo(8, -56, 8, -47); c.closePath(); }, '#3a2a20', { light: false, shade: false });
  paint(ctx, (c) => { c.moveTo(4, -47); c.lineTo(10, -47); c.quadraticCurveTo(9.5, -40, 8, -38); c.quadraticCurveTo(6, -36, 5.5, -39); c.closePath(); }, W.honey, { lw: 1.6, light: false, sd: 1 });
  // A ribbon round the top, in the player color.
  rpoly(ctx, [[-14, -106], [14, -106], [16, -100], [-16, -100]], 1.5, col.main, { shade: col.dark, light: false, sd: 1.4, lw: 2 });

  // A sign that says, in pictures, no bears. The Bear has read it. The Bear does not care.
  limb(ctx, [[-48, 2], [-48, -26]], 2.4, W.wood);
  circle(ctx, -48, -34, 10, '#fffdf5', { sd: 1.6 });
  at(ctx, -48, -33, 0, (c) => {
    circle(c, -3.6, -4, 2, W.bear, { lw: 1.2, light: false, shade: false });
    circle(c, 3.6, -4, 2, W.bear, { lw: 1.2, light: false, shade: false });
    circle(c, 0, 0, 5, W.bear, { lw: 1.4, light: false, shade: false });
    ellipse(c, 0, 1.8, 2.4, 1.8, W.muzzle, { outline: false, light: false, shade: false });
    dot(c, 0, 0.8, 0.9, OUTLINE);
  });
  ring(ctx, -48, -34, 8.4, '#d83a2e', 2.4);
  line(ctx, [[-54, -40], [-42, -28]], '#d83a2e', 2.4);

  // A pot of honey, with the dipper still in it.
  limb(ctx, [[48, -16], [54, -26]], 1.8, W.wood);
  rpoly(ctx, [[40, -15], [56, -15], [57, -2], [52, 1], [44, 1], [39, -2]], 3, '#c46b3a', { sd: 2 });
  rrect(ctx, 39, -17, 18, 4, 1.5, W.honey, { lw: 1.6, light: false, sd: 1 });

  cracks(ctx, hurt, [[-26, -100, 22, 30], [6, -94, 22, 30], [-20, -70, 40, 18]], 101);
}

function bee(c, x, y, flap) {
  c.beginPath();
  ellipsePath(c, x - 1, y - 2.2 - flap, 1.6, 2.2);
  ellipsePath(c, x + 1, y - 2.2 - flap, 1.6, 2.2);
  c.fillStyle = 'rgba(255,255,255,0.85)';
  c.fill();
  ellipse(c, x, y, 2.6, 1.9, '#f2c230', { lw: 1.2, light: false, shade: false });
  line(c, [[x - 0.2, y - 1.6], [x - 0.2, y + 1.6]], OUTLINE, 1);
}

const specialArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 104, 116, (c) => beehive(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 0, -113, 14, p.color, loop(p.time, 1.2), { w: 14, fh: 8 });
    // Bees, going about their business, which is mostly going round in circles.
    for (let i = 0; i < 6; i++) {
      const u = loop(p.time + i * 0.37, 2.2 + (i % 3) * 0.5) * TAU;
      const x = Math.cos(u * (i % 2 ? 1 : -1)) * (22 + i * 5) + (i % 3 - 1) * 6;
      const y = -76 + Math.sin(u * 2) * (10 + i * 2) - i * 4;
      bee(ctx, x, y, Math.sin(p.time * 40 + i) > 0 ? 1 : 0);
    }
    if (p.hurt > 0.4) smoke(ctx, -8, -100, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Scarecrow (special2): a turnip for a head, a patched coat in the player color, and two crows who
// are not scared of it in the slightest
// ---------------------------------------------------------------------------------------------------

// A fan of straw poking out of something, pointing along ang (0 is +x).
function strawTuft(c, x, y, ang, len, seed = 1) {
  at(c, x, y, ang, (k) => {
    const n = 5, spread = 1.1, pts = [[0, -2.6]];
    for (let i = 0; i < n; i++) {
      const a = -spread / 2 + (spread * i) / (n - 1), L = len * (0.72 + hash(seed + i) * 0.4);
      pts.push([Math.cos(a) * L, Math.sin(a) * L]);
      if (i < n - 1) { const m = a + spread / (n - 1) / 2; pts.push([Math.cos(m) * len * 0.45, Math.sin(m) * len * 0.45]); }
    }
    pts.push([0, 2.6]);
    poly(k, pts, W.straw, { lw: 1.6, light: false, sd: 1.2 });
  });
}

// A crow sitting on something, feet at x, y, facing right (flip: left). asleep, caw, and leaf (a
// stolen turnip leaf in its beak) say what it is up to. None of it is being scared.
function crow(c, x, y, o = {}) {
  at(c, x, y, 0, (k) => {
    poly(k, [[-4, -4.5], [-13, -2], [-12, 1.5], [-3, -1]], shade(W.crow, -0.1), { lw: 1.8, light: false, sd: 1 });
    ellipse(k, 0, -5.5, 7, 5.4, W.crow, { sd: 1.8, ld: 1.1 });
    soft(k, [[-6, -7], [1.5, -8.5], [3.5, -4.5], [-1, -2.2], [-7, -3.5]], shade(W.crow, 0.16), { lw: 1.6, light: false, sd: 1 });
    for (const fx of [-1.5, 1.8]) line(k, [[fx, -1.2], [fx, 0.6], [fx + 1.4, 0.8]], W.beak, 1.4);
    const hx = 5, hy = o.asleep ? -9.5 : -11.5;
    circle(k, hx, hy, 4.4, W.crow, { sd: 1.4, ld: 0.9 });
    if (o.caw) {
      poly(k, [[hx + 2.6, hy - 1.4], [hx + 9.5, hy - 3.6], [hx + 3.4, hy + 0.1]], W.beak, { lw: 1.4, light: false, sd: 0.8 });
      poly(k, [[hx + 2.6, hy + 0.6], [hx + 8.5, hy + 2.6], [hx + 3, hy + 2]], shade(W.beak, -0.12), { lw: 1.4, light: false, shade: false });
    } else poly(k, [[hx + 2.6, hy - 1.7], [hx + 9.5, hy + 0.2], [hx + 2.6, hy + 1.6]], W.beak, { lw: 1.4, light: false, sd: 0.8 });
    if (o.leaf) leaf(k, hx + 8, hy + 1, 2.3, 9, W.leaf, { lw: 1.3, wide: 0.5 });
    if (o.asleep) line(k, [[hx - 0.4, hy - 0.8], [hx + 1.2, hy + 0.3], [hx + 2.8, hy - 0.8]], W.flour, 1.3, { smooth: true });
    else { dot(k, hx + 1.4, hy - 1.2, 1.5, W.flour); dot(k, hx + 1.9, hy - 1.1, 0.8, OUTLINE); }
  }, o.flip ? [-1, 1] : 1);
}

// A turnip with its top just showing, for the patch.
function smallTurnip(c, x, y) {
  leaf(c, x - 1, y - 4, -0.45, 8, W.leafDark, { lw: 1.4, wide: 0.5 });
  leaf(c, x + 1, y - 4, 0.4, 9, W.leaf, { lw: 1.4, wide: 0.5 });
  const b = (k) => { k.moveTo(x - 5, y); k.quadraticCurveTo(x - 5, y - 6, x, y - 6); k.quadraticCurveTo(x + 5, y - 6, x + 5, y); k.closePath(); };
  paint(c, b, W.turnip, { lw: 1.8, light: false, sd: 1.4 });
  clipped(c, b, (k) => { k.fillStyle = W.turnipTop; k.fillRect(x - 6, y - 7, 12, 3.4); });
  paint(c, b, null, { lw: 1.8 });
}

// The head: a turnip, purple on top, with its leaves for hair and a face somebody painted on.
function turnipHead(c, x, y, r, boo, bitten) {
  for (const [a, len, fill] of [[-0.6, 11, W.leafDark], [0.05, 12.5, W.leaf], [0.6, 10.5, W.leaf]]) leaf(c, x + a * 3, y - r * 0.88, a * (boo ? 1.35 : 1), len, fill, { wide: 0.5, lw: 1.6 });
  // A bite out of the far side, when it has been a long day. Crows.
  const side = bitten ? [[x + r * 0.96, y - r * 0.4], [x + r * 0.6, y - r * 0.22], [x + r * 0.78, y + r * 0.02], [x + r * 0.58, y + r * 0.22], [x + r * 0.9, y + r * 0.45]] : [[x + r * 0.96, y - r * 0.4], [x + r * 0.9, y + r * 0.45]];
  const bulb = (b) => smoothPath(b, [[x, y - r], ...side, [x + r * 0.25, y + r], [x - r * 0.25, y + r], [x - r * 0.9, y + r * 0.45], [x - r * 0.96, y - r * 0.4]]);
  paint(c, bulb, W.turnip, { sd: 3, ld: 1.6, outline: false });
  clipped(c, bulb, (k) => {
    k.beginPath(); k.moveTo(x - r * 1.2, y - r * 1.2); k.lineTo(x + r * 1.2, y - r * 1.2); k.lineTo(x + r * 1.2, y - r * 0.32);
    for (let i = 4; i >= 0; i--) k.quadraticCurveTo(x - r * 1.2 + (i + 0.5) * r * 0.48, y - r * (i % 2 ? 0.5 : 0.18), x - r * 1.2 + i * r * 0.48, y - r * 0.34);
    k.closePath(); k.fillStyle = W.turnipTop; k.fill();
    k.fillStyle = shade(W.turnipTop, 0.3); k.beginPath(); ellipsePath(k, x - r * 0.45, y - r * 0.68, r * 0.3, r * 0.14); k.fill();
  });
  paint(c, bulb, null);
  limb(c, [[x, y + r * 0.95], [x + 1.5, y + r * 1.35]], 1.6, shade(W.turnip, -0.2), { lw: 1.4 });
  // The face, painted on, facing us. Shouting BOO, when it has been told to.
  for (const ex of [-r * 0.36, r * 0.36]) {
    dot(c, x + ex, y - r * 0.02 - (boo ? 1 : 0), boo ? 2.2 : 1.9, OUTLINE);
    dot(c, x + ex - 0.6, y - r * 0.12 - (boo ? 1 : 0), 0.7, '#ffffff');
    if (boo) line(c, [[x + ex - 2.6, y - r * 0.38 + (ex < 0 ? -1.4 : 0)], [x + ex + 2.6, y - r * 0.38 + (ex < 0 ? 0 : -1.4)]], OUTLINE, 1.3);
  }
  for (const ex of [-r * 0.6, r * 0.6]) { c.beginPath(); ellipsePath(c, x + ex, y + r * 0.3, r * 0.17, r * 0.1); c.fillStyle = alpha('#ff6f6f', 0.45); c.fill(); }
  if (boo) {
    ellipse(c, x, y + r * 0.48, r * 0.26, r * 0.3, '#7a2e2a', { lw: 1.5, light: false, shade: false });
  } else {
    line(c, [[x - r * 0.4, y + r * 0.3], [x, y + r * 0.58], [x + r * 0.4, y + r * 0.3]], OUTLINE, 1.6, { smooth: true });
  }
}

function scarecrow(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, boo = (p.active || 0) > 0.25;
  // The patch it is meant to be guarding, which is going fine, thank you.
  ellipse(ctx, 0, -1, 52, 6.5, W.earth, { light: false, sd: 2 });
  for (const [x, y] of [[-40, -2], [-26, -1], [27, -1], [41, -2]]) smallTurnip(ctx, x, y);
  // The pole and the crossbar.
  beam(ctx, 0, 2, 0, -98, 6, W.wood, { grain: true });
  beam(ctx, -42, -81, 42, -81, 5, W.wood);
  // Straw at the cuffs and under the coat, then the sleeves, then the coat.
  strawTuft(ctx, -37, -81, Math.PI, 9, 3);
  strawTuft(ctx, 37, -81, 0, 9, 5);
  for (const [x, a, s] of [[-11, 1.9, 7], [-2, 1.6, 11], [9, 1.3, 9]]) strawTuft(ctx, x, -48, a, 9, s);
  for (const sgn of [-1, 1]) {
    const sl = (b) => roundPath(b, [[sgn * 9, -89], [sgn * 37, -87.5], [sgn * 38, -75], [sgn * 9, -73]], 3);
    paint(ctx, sl, sgn < 0 ? shade(col.main, -0.08) : col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    clipped(ctx, sl, (k) => { k.fillStyle = col.dark; k.fillRect(sgn < 0 ? -38 : 33, -90, 5, 18); });
    paint(ctx, sl, null);
  }
  const coat = (b) => roundPath(b, [[-15, -91, 4], [15, -91, 4], [20, -50, 1.5], [14, -45, 1], [8, -50, 1], [2, -45, 1], [-4, -50, 1], [-10, -45, 1], [-15, -50, 1], [-20, -48, 1.5]], 3);
  paint(ctx, coat, col.main, { shade: col.dark, light: col.light, sd: 3 });
  // Patches: one plaid, one plain, both sewn on by somebody in a hurry.
  const plaid = (b) => rrectPath(b, -14, -72, 10, 10, 1);
  paint(ctx, plaid, W.straw, { light: false, shade: false, lw: 1.6 });
  motif(ctx, plaid, 'bands', alpha(W.rust, 0.6), 2, { x0: -16, x1: -2, y0: -74, y1: -60 });
  motif(ctx, plaid, 'stripes', alpha(W.rust, 0.6), 2, { x0: -16, x1: -2, y0: -74, y1: -60 });
  paint(ctx, plaid, null, { lw: 1.6 });
  rrect(ctx, -32, -86, 7, 7, 1, W.earth, { light: false, shade: false, lw: 1.5 });
  rrect(ctx, 6, -55, 8, 6, 1, W.leafDark, { light: false, shade: false, lw: 1.5 });
  for (const [a, b] of [[[-15.5, -69], [-12.5, -69]], [[-15.5, -65], [-12.5, -65]], [[-5.5, -70], [-2.5, -70]], [[-33, -83], [-30, -83]], [[5, -52], [8, -52]]]) line(ctx, [a, b], OUTLINE, 0.9);
  // Two buttons that do not match, and a bit of rope for a belt.
  circle(ctx, 5, -78, 2.2, GOLD, { lw: 1.4, light: false, sd: 0.8 });
  circle(ctx, 5, -68, 2, W.cream, { lw: 1.4, light: false, sd: 0.8 });
  line(ctx, [[-18, -58], [0, -56.5], [18.5, -58.5]], ROPE, 2.6, { smooth: true });
  limb(ctx, [[2, -57], [4, -51]], 1.8, ROPE, { lw: 1.4 });
  // A straw collar, and the head on top.
  for (const [x, a, s] of [[-7, -2.3, 2], [0, -1.57, 4], [7, -0.85, 6]]) strawTuft(ctx, x, -89, a, 8, s);
  turnipHead(ctx, 0, -101, 13, boo, hurt > 0.5);
  // The crows. One is asleep. The other has taken a leaf, and would like to see you try.
  crow(ctx, -26, -88, { flip: true, asleep: true });
  crow(ctx, 27, -88, { leaf: !boo, caw: boo });

  cracks(ctx, hurt, [[-14, -86, 26, 26], [-34, -88, 16, 10], [18, -88, 14, 10]], 111);
  gashes(ctx, hurt, [[-3, -40, 6, 30]], 112);
}

// The sleeping crow's snore: a z, drawn as three strokes.
function zed(c, x, y, s, a) {
  c.globalAlpha = Math.max(0, Math.min(1, a));
  line(c, [[x - s, y - s], [x + s, y - s], [x - s, y + s], [x + s, y + s]], OUTLINE, 1.5);
  c.globalAlpha = 1;
}

const scarecrowArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 100, 126, (c) => scarecrow(c, p), scarecrowArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 45, -4, 38, p.color, loop(p.time, 1.2), { w: 12, fh: 8, shape: 'pennant' });
    // The sleeping crow snores. Even through the BOO.
    const u = loop(p.time, 2.6);
    for (let i = 0; i < 2; i++) { const v = (u + i * 0.5) % 1; zed(ctx, -34 - v * 9, -104 - v * 16, 1.4 + v * 1.4, v < 0.15 ? v / 0.15 : 1 - (v - 0.15) / 0.85); }
    // Smoke goes up beside the head, in the air, not over the coat, where it looked like dirt.
    if (p.hurt > 0.4) smoke(ctx, 17, -91, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Money and crest
// ---------------------------------------------------------------------------------------------------

function currency(ctx, size) {
  const s = size * 0.34;
  at(ctx, 0, size * 0.05, -0.22, (c) => acorn(c, 0, 0, s, { lw: Math.max(1.2, size * 0.055) }));
}

function crest(ctx, size) {
  const s = size / 2, lw = Math.max(1.2, size * 0.045);
  // A slice of oak, rings and all, with an autumn oak leaf and an acorn on it.
  circle(ctx, 0, 0, s * 0.9, W.bark, { lw, sd: s * 0.12, ld: s * 0.06 });
  circle(ctx, 0, 0, s * 0.72, W.ring, { lw: Math.max(0.8, lw * 0.6), light: false, sd: s * 0.08 });
  for (const r of [0.5, 0.3]) ring(ctx, 0, 0, s * r, shade(W.ring, -0.25), Math.max(0.6, lw * 0.45));
  oakLeaf(ctx, -s * 0.1, s * 0.5, -0.45, s * 1.1, W.autumn, { lw, vein: Math.max(0.6, lw * 0.5) });
  acorn(ctx, s * 0.32, s * 0.12, s * 0.24, { lw: Math.max(1, lw * 0.85) });
}

export default {
  faction: 'woodland',
  units: { conscript: hedgehog, archer: squirrel, veteran: badger, mage: toad, cavalry: foxRider, ram, catapult: flinger, bear, skunk, ent },
  buildings: { keep: keepArt, barracks: barracksArt, tower: towerArt, mine: mineArt, special: specialArt, special2: scarecrowArt, wall: wallGate('hedge') },
  currency,
  crest,
};
