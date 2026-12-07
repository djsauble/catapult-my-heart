// Mythical Creatures: storybook things, every one of them a little too pleased to exist. Lilac and
// lavender, cloud white, gold for anything shiny, and a rainbow here and there (a mane, a tail, a
// rose window, glitter, and one actual rainbow with a pot at the end of it).
//
// The player color goes on what they wear or sit under: the Gnome's tall hat and smock, the Pixie's
// petal dress, Bigfoot's overalls, a ball gown, a saddle cloth, the Minotaur's vest, the Cyclops's
// toga, the Phoenix's neckerchief and tail band, the Griffin's scarf, the Baby Dragon's bib, and on
// roofs, mushroom caps, a parasol, a pot, a well roof, and a headdress. The faction's own lilacs are
// kept pale and chalky, so a purple player still stands out from them.

import {
  OUTLINE, TAU, clamp, lerp, ease, easeIn, easeOut, wave, strike, loop, hash, shade, alpha, at, clipped, even,
  paint, rrect, ellipse, circle, poly, rpoly, soft, limb, line, beam, dot, eyes, mouth, star, sparkle,
  motif, head, rrectPath, ellipsePath, roundPath, smoothPath, polyPath,
} from '../draw.js';
import {
  SKIN, GOLD, WOOD, DARKWOOD, ROPE, folk, along, idlePose, walkPose, throwPose,
  beast, beastPose, saddleCloth, rock, stones, crenels, cone, gable, flagpole, rising, cracks, smoke, wallGate,
} from './shared.js';

// The Mythical palette.
const Y = {
  lilac: '#ddd0f2', lavender: '#bea9e3', lavDark: '#8f7bb8', lavDeep: '#5f4f8c',
  cloud: '#fdfbff', cloudShade: '#d9d0ee',
  stone: '#f3eef9', stoneShade: '#d8cee9', mortar: '#9d8fc0', marble: '#e4dcef', marbleShade: '#c3b6dc',
  goldDeep: '#c98d12', goldLight: '#ffe9a0',
  rainbow: ['#ff6b6b', '#ffa94d', '#ffe066', '#69db7c', '#4dabf7', '#a78bfa'],
  skin: SKIN.peach, rosy: '#f2968a', beard: '#fbf8f2', beardShade: '#dcd5e6', boot: '#7a4b28', trouser: '#9b8ac6',
  rod: '#c08a50', line: '#4a4060',
  pixie: '#ffe3d2', pixieHair: '#c69cf0', wing: '#eef6ff', vein: '#a99fdc', pixieWing: '#e6dcff',
  fur: '#7d5b43', furDark: '#5e4330', furFace: '#cba27c', bark: '#7c5537', leaf: '#6aa344',
  granny: '#f6d2b8', silver: '#ebe7f2', slipper: '#ffb3d1',
  unicorn: '#fdfaff', hoof: '#e8b830',
  bull: '#8e5b3b', bullDark: '#6c432b', muzzle: '#d9b38f', horn: '#f3e6c6', yarn: '#e0453a',
  giant: '#ddaa82', giantDark: '#b98761', boulder: '#a9a3b9', iris: '#7b5cc4',
  fire: '#ff8a2b', fireDeep: '#e0561f', fireLight: '#ffd166', firePale: '#fff3c4',
  eagle: '#9b6a3f', eagleLight: '#c99460', eagleHead: '#fbf8f2', lion: '#dfae66', lionDark: '#b8823f',
  beak: '#f2c230', talon: '#e9b949', lens: '#a8dcff', strap: '#7a4b28', cream: '#f8eccb', creamShade: '#e6d3a6',
  dragon: '#f7e7c9', dragonDark: '#dcc39a', belly: '#fffaf0', spike: '#f7c35f', dragonSpot: '#c6b0ee', dragonWing: '#ddd0f6',
  mom: '#a98bd8', momWing: '#d4c3f2', momBone: '#8a6bc0', momBelly: '#f6e6c8', bag: '#c8467d',
  shades: '#2e2a3d', stem: '#f6ecd8', gill: '#e6d5b8', frog: '#7cc35a', pot: '#d9825b',
  water: '#3e4a7e', straw: '#e6c47c', sand: '#ecd39c', sandShade: '#c9a866', sandDark: '#a98a52',
};

const GLITTER = ['#ff8fc7', '#ffd84a', '#8fd3ff', '#a6e88f', '#c9a8ff', '#ffffff'];

// ---------------------------------------------------------------------------------------------------
// Small things: points, rings, clouds, bubbles, stars, glitter
// ---------------------------------------------------------------------------------------------------

// Turn a point round a center by a (radians, clockwise on screen), the way ctx.rotate() does.
function turn(pt, c, a) {
  const s = Math.sin(a), co = Math.cos(a), dx = pt[0] - c[0], dy = pt[1] - c[1];
  return [c[0] + dx * co - dy * s, c[1] + dx * s + dy * co];
}

const mixPt = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];

// Where a point in folk's body space ends up in sprite space, for things drawn after folk().
function fromBody(J, pt, s = 1) {
  const [x, y] = turn(pt, [0, 0], J.P.lean || 0);
  return [(J.hip[0] + x) * s, (J.hip[1] + y) * s];
}

// A plain circle of line, no fill. Spectacles, monocles, and nose rings.
function ring(c, x, y, r, color, w = 1) {
  c.beginPath();
  c.arc(x, y, Math.max(0, r), 0, TAU);
  c.lineWidth = even(c, w);
  c.strokeStyle = color;
  c.stroke();
}

// A soft shadow on the ground, for things that fly.
function shadowUnder(ctx, x, y, rx, ry, a = 0.17) {
  ctx.beginPath();
  ellipsePath(ctx, x, y, rx, ry);
  ctx.fillStyle = alpha(OUTLINE, a);
  ctx.fill();
}

// A cloud: a row of round puffs on a flat bottom. x, y is the middle of the bottom. The middle
// puffs are the biggest. o.round bows the bottom down a little, for a cloud out in the sky.
function puffPath(c, x, y, w, h, n = 5, o = {}) {
  const C = [];
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0.5 : i / (n - 1);
    const env = Math.sin(Math.PI * (0.18 + 0.64 * u));
    C.push({ u, r: h * (0.3 + 0.34 * env) * (0.92 + hash((o.seed ?? 1) + i * 2.3) * 0.16) });
  }
  const x0 = x - w / 2 + C[0].r, x1 = x + w / 2 - C[n - 1].r;
  for (const p of C) { p.x = lerp(x0, x1, p.u); p.y = y - p.r * 0.72; }
  // Where each puff meets the next, on top.
  const meet = (A, B) => {
    const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1;
    const a = (A.r * A.r - B.r * B.r + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, A.r * A.r - a * a));
    const mx = A.x + (a * dx) / d, my = A.y + (a * dy) / d;
    const p1 = [mx - (hh * dy) / d, my + (hh * dx) / d], p2 = [mx + (hh * dy) / d, my - (hh * dx) / d];
    return p1[1] < p2[1] ? p1 : p2;
  };
  const ang = (P, pt) => { let a = Math.atan2(pt[1] - P.y, pt[0] - P.x); if (a < Math.PI * 0.5) a += TAU; return a; };
  let first = null;
  for (let i = 0; i < n; i++) {
    const P = C[i];
    const s = i === 0 ? Math.PI * 0.75 : ang(P, meet(C[i - 1], P));
    let e = i === n - 1 ? Math.PI * 2.25 : ang(P, meet(P, C[i + 1]));
    if (e <= s) e += TAU;
    if (i === 0) { first = [P.x + Math.cos(s) * P.r, P.y + Math.sin(s) * P.r]; c.moveTo(first[0], first[1]); }
    c.arc(P.x, P.y, P.r, s, e);
  }
  if (o.round) c.quadraticCurveTo(x, y + h * 0.22, first[0], first[1]);
  else c.lineTo(first[0], first[1]);
  c.closePath();
}

function cloud(ctx, x, y, w, h, n = 5, o = {}) {
  const build = (c) => puffPath(c, x, y, w, h, n, o);
  paint(ctx, build, o.fill || Y.cloud, { shade: o.shade || Y.cloudShade, light: '#ffffff', sd: o.sd ?? Math.min(6, h * 0.17), ld: 1.4, lw: o.lw });
  return build;
}

// A soap bubble: see-through, a rainbow sheen, a window of light, and a thin lavender rim.
function bubble(ctx, x, y, r, o = {}) {
  const lw = o.lw ?? 1.5;
  const b = (c) => ellipsePath(c, x, y, r, r);
  ctx.beginPath(); b(ctx); ctx.fillStyle = alpha('#e8f4ff', o.see ?? 0.5); ctx.fill();
  const arc = (a0, a1, color, w) => {
    ctx.beginPath(); ctx.arc(x, y, r * 0.74, a0, a1);
    ctx.lineWidth = even(ctx, w); ctx.lineCap = 'round'; ctx.strokeStyle = color; ctx.stroke();
  };
  arc(0.1, 0.8, alpha('#ff8fc7', 0.8), Math.max(0.8, lw * 0.9));
  arc(0.8, 1.5, alpha('#8fd3ff', 0.85), Math.max(0.8, lw * 0.9));
  arc(Math.PI * 1.1, Math.PI * 1.42, '#ffffff', Math.max(1, lw * 1.1));
  paint(ctx, b, null, { lw, line: o.line || '#6f63a8' });
}

// A wish: a gold star with a pale glow behind it.
function wishStar(ctx, x, y, r, o = {}) {
  circle(ctx, x, y, r * 1.3, '#fff6c8', { outline: false, light: false, shade: false });
  star(ctx, x, y, r, GOLD, { lw: o.lw ?? Math.max(1, r * 0.3), sd: r * 0.25, ld: r * 0.15, light: '#fff3b0', shade: Y.goldDeep, inner: 0.5 });
}

// A handful of glitter thrown toward dir (radians: 0 is forward, below 0 is up), u of the way out.
function glitter(ctx, x, y, u, o = {}) {
  const n = o.n ?? 10, reach = o.reach ?? 26, spread = o.spread ?? 0.9, seed = o.seed ?? 1, dir = o.dir ?? -0.2;
  for (let i = 0; i < n; i++) {
    const a = dir + (hash(seed + i * 3.7) - 0.5) * spread;
    const d = reach * u * (0.35 + hash(seed + i * 1.9) * 0.65);
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d + u * u * 6 * hash(seed + i * 5.3);
    const color = GLITTER[i % GLITTER.length], fill = color === '#ffffff' ? '#fff3b0' : color;
    // A colored rim, not a dark one: dark-rimmed glitter reads as specks of dirt.
    if (i % 3 === 0) star(ctx, px, py, 3.6 * (1 - u * 0.3), fill, { points: 4, inner: 0.36, lw: 1.1, line: shade(fill, -0.4), light: false, shade: false });
    else circle(ctx, px, py, 1.5 + hash(seed + i) * 0.7, color, { lw: 1, line: shade(fill, -0.4), light: false, shade: false });
  }
}

// A fistful of glitter, ready to throw. Grip space: the hand is at 0.
function glitterBall(c, s = 1) {
  for (const [dx, dy, i] of [[-2, -2, 0], [2, -2.5, 1], [0, -5, 2], [-1.6, 0.5, 3], [2, 0, 4]]) circle(c, dx * s, dy * s, 1.9 * s, GLITTER[i], { lw: 1, light: false, shade: false });
  star(c, 0.6 * s, -3 * s, 3.2 * s, '#fff3b0', { points: 4, inner: 0.36, lw: 1.1, light: false, shade: false });
}

// A little white daisy.
function daisy(c, x, y, s) {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    ellipse(c, x + Math.cos(a) * s * 0.75, y + Math.sin(a) * s * 0.75, s * 0.55, s * 0.32, '#fffdf5', { rot: a, lw: 1, light: false, shade: false });
  }
  circle(c, x, y, s * 0.45, GOLD, { lw: 1, light: false, shade: false });
}

// ---------------------------------------------------------------------------------------------------
// Wings and fire
// ---------------------------------------------------------------------------------------------------

// A pair of fairy wings from x, y. ang 0 points the big one up and a little back.
function fairyWing(c, x, y, s, ang, o = {}) {
  at(c, x, y, ang, (w) => {
    const fill = o.fill || Y.wing;
    ellipse(w, -s * 0.42, s * 0.1, s * 0.4, s * 0.22, shade(fill, -0.04), { rot: 0.55, lw: o.lw ?? 1.6, sd: 1, ld: o.rim ? 1.2 : 0.8, light: o.rim || '#ffffff' });
    ellipse(w, -s * 0.32, -s * 0.44, s * 0.34, s * 0.6, fill, { rot: -0.42, lw: o.lw ?? 1.8, sd: 1.2, ld: o.rim ? 1.5 : 1, light: o.rim || '#ffffff' });
    line(w, [[-s * 0.06, -s * 0.06], [-s * 0.32, -s * 0.5], [-s * 0.5, -s * 0.86]], o.vein || Y.vein, 1, { smooth: true });
  });
}

// A bird's wing from a root at x, y. ang 0 points it straight up; below 0 sweeps it back, and about
// -2 points it back and down, the bottom of a beat. Feathers fan out behind the leading edge.
// o.chord below 1 makes it narrower, as a wing seen edge-on at the bottom of a beat.
function featherWing(ctx, x, y, len, ang, fill, o = {}) {
  const n = o.feathers ?? 4, lw = o.lw ?? 2, L = len;
  at(ctx, x, y, ang, (c) => {
    // A rounded leading edge up to the tip, then a row of feather tips back down to the root.
    const pts = [[L * 0.16, 3, 3], [L * 0.22, -L * 0.42, L * 0.2], [L * 0.08, -L * 0.84, L * 0.16], [-L * 0.06, -L, 1.6]];
    const tips = [], valleys = [];
    let prev = [-L * 0.06, -L];
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      const tip = [lerp(-L * 0.06, -L * 0.6, Math.pow(u, 0.8)), lerp(-L, -L * 0.06, Math.pow(u, 1.15))];
      const valley = [lerp((prev[0] + tip[0]) / 2, L * 0.05, 0.24), lerp((prev[1] + tip[1]) / 2, -L * 0.1, 0.24)];
      pts.push([valley[0], valley[1], 1.2], [tip[0], tip[1], 1.6]);
      tips.push(tip); valleys.push(valley);
      prev = tip;
    }
    pts.push([-L * 0.26, L * 0.14, 3]);
    const build = (b) => roundPath(b, pts, 2);
    paint(c, build, fill, { shade: o.shade ?? true, light: false, sd: L * 0.08, lw });
    clipped(c, build, (k) => {
      if (o.tip) for (const tp of tips) { k.beginPath(); ellipsePath(k, tp[0], tp[1], L * 0.17, L * 0.17); k.fillStyle = o.tip; k.fill(); }
      k.beginPath(); ellipsePath(k, L * 0.08, -L * 0.36, L * 0.2, L * 0.46, -0.12); k.fillStyle = o.covert || shade(fill, 0.18); k.fill();
      for (const v of valleys) line(k, [v, mixPt(v, [L * 0.04, -L * 0.1], 0.5)], shade(fill, -0.32), 1.1);
    });
    paint(c, build, null, { lw });
    // Flames for feather tips, licking outward and curling up.
    if (o.flames) [[-L * 0.06, -L], ...tips].slice(0, o.flames).forEach((tp, i) => flameTongue(c, tp[0] * 0.9, tp[1] * 0.9, L * (0.4 - i * 0.1), L * (0.24 - i * 0.04), Math.atan2(tp[1], tp[0]) + Math.PI / 2, o.flameFill || Y.fireLight, Y.firePale, 1.8));
  }, o.chord && o.chord !== 1 ? [o.chord, 1] : 1);
}

// A bird's wing through a whole beat: beat 0 is up, 1 is down. Up top it points up and back; at
// the bottom it points back and down past the tail, seen edge-on, so it is long and narrow and the
// legs still show under it.
function beatingWing(ctx, x, y, len, beat, fill, o = {}) {
  const u = clamp((beat - 0.5) / 0.5);
  featherWing(ctx, x, y, len * (1 + u * 0.12), lerp(-0.35, -1.55, Math.min(1, beat / 0.5)) - u * 0.45 + (o.turn || 0) * (1 - u), fill, { ...o, chord: lerp(1, 0.42, u) });
}

// A bat's wing from x, y, for dragons. ang 0 points the arm straight up; the skin trails behind.
function batWing(ctx, x, y, len, ang, fill, bone, o = {}) {
  const L = len, lw = o.lw ?? 2.2;
  at(ctx, x, y, ang, (c) => {
    const wrist = [L * 0.08, -L * 0.62];
    const tips = o.ribs === 2 ? [[-L * 0.3, -L], [-L * 0.92, -L * 0.6]] : [[-L * 0.28, -L], [-L * 0.72, -L * 0.82], [-L * 0.98, -L * 0.42]];
    const back = [-L * 0.5, L * 0.08];
    const build = (b) => {
      b.moveTo(0, 0); b.lineTo(wrist[0], wrist[1]); b.lineTo(tips[0][0], tips[0][1]);
      let prev = tips[0];
      for (const tp of [...tips.slice(1), back]) {
        const mx = (prev[0] + tp[0]) / 2, my = (prev[1] + tp[1]) / 2;
        b.quadraticCurveTo(lerp(mx, wrist[0], 0.3), lerp(my, wrist[1], 0.3), tp[0], tp[1]);
        prev = tp;
      }
      b.closePath();
    };
    paint(c, build, fill, { shade: shade(fill, -0.14), light: false, sd: L * 0.07, lw });
    for (const tp of tips) limb(c, [wrist, tp], Math.max(1.2, L * 0.035), bone, { lw: lw * 0.75 });
    limb(c, [[0, 0], wrist], Math.max(1.8, L * 0.075), bone, { lw });
    poly(c, [[wrist[0] - 1, wrist[1] - 1], [wrist[0] + L * 0.06, wrist[1] - L * 0.1], [wrist[0] + L * 0.05, wrist[1] + 0.5]], Y.horn, { lw: lw * 0.6, light: false, shade: false });
  });
}

// One tongue of flame from a base at x, y, h tall, turned by rot (0 points it up). It bends like an
// S and its tip curls back (or forward, flipped), in a paler color.
function flameTongue(c, x, y, h, w, rot, fill, tip, lw = 1.8, flip = false) {
  at(c, x, y, rot, (k) => {
    const build = (b) => {
      b.moveTo(-w / 2, 0);
      b.bezierCurveTo(-w * 0.8, -h * 0.35, w * 0.25, -h * 0.5, -w * 0.05, -h * 0.78);
      b.quadraticCurveTo(-w * 0.2, -h * 0.96, -w * 0.7, -h);
      b.quadraticCurveTo(w * 0.45, -h * 0.98, w * 0.5, -h * 0.55);
      b.quadraticCurveTo(w * 0.6, -h * 0.22, w / 2, 0);
      b.closePath();
    };
    paint(k, build, fill, { shade: false, light: false, outline: false });
    clipped(k, build, (cc) => { cc.beginPath(); ellipsePath(cc, -w * 0.25, -h * 0.94, w * 0.7, h * 0.3); cc.fillStyle = tip; cc.fill(); });
    paint(k, build, null, { lw });
  }, flip ? [-1, 1] : 1);
}

// A jet of fire along +x from x, y: thin at the mouth, then fatter, ending in three wavy tongues
// (the top one curls up), with a pale core. len long, w tall at its widest. s makes it flicker.
function fireJet(ctx, x, y, len, w, s = 0) {
  if (len < 2) return;
  const f = (a) => Math.sin(TAU * (s + a)) * w * 0.07;
  const shape = (L, W) => (c) => {
    const X = (u) => x + L * u;
    c.moveTo(X(0), y - W * 0.1);
    c.quadraticCurveTo(X(0.28), y - W * 0.16, X(0.48), y - W * 0.42 + f(0));
    c.quadraticCurveTo(X(0.68), y - W * 0.66 + f(0.2), X(0.88), y - W * 0.62 + f(0.3));
    c.quadraticCurveTo(X(0.72), y - W * 0.36, X(0.8), y - W * 0.2 + f(0.4));
    c.quadraticCurveTo(X(0.96), y - W * 0.2 + f(0.5), X(1), y + f(0.55));
    c.quadraticCurveTo(X(0.9), y + W * 0.14, X(0.76), y + W * 0.18 + f(0.6));
    c.quadraticCurveTo(X(0.86), y + W * 0.36 + f(0.7), X(0.78), y + W * 0.52 + f(0.75));
    c.quadraticCurveTo(X(0.6), y + W * 0.5, X(0.44), y + W * 0.34 + f(0.8));
    c.quadraticCurveTo(X(0.24), y + W * 0.14, X(0), y + W * 0.1);
    c.closePath();
  };
  paint(ctx, shape(len, w), Y.fire, { shade: Y.fireDeep, light: false, sd: w * 0.1, lw: 2.2 });
  paint(ctx, shape(len * 0.8, w * 0.62), Y.fireLight, { outline: false, shade: false, light: false });
  paint(ctx, shape(len * 0.48, w * 0.3), Y.firePale, { outline: false, shade: false, light: false });
}

// A round puff of fire, lumpy at the edge, with a pale middle. smoky turns it grey at the edges.
function firePuff(ctx, x, y, r, s = 0, smoky = false) {
  const lump = (R, k) => (c) => {
    const pts = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + s * 0.6, rr = R * (i % 2 ? 0.86 : 1.06) * (1 + Math.sin(s * TAU + i) * 0.04 * k);
      pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.92]);
    }
    smoothPath(c, pts);
  };
  paint(ctx, lump(r, 1), smoky ? '#c9b8b0' : Y.fire, { shade: smoky ? '#a89a9a' : Y.fireDeep, light: false, sd: r * 0.2, lw: 2.2 });
  paint(ctx, lump(r * 0.66, 0.5), smoky ? Y.fire : Y.fireLight, { outline: false, shade: false, light: false });
  if (!smoky) paint(ctx, lump(r * 0.34, 0.2), Y.firePale, { outline: false, shade: false, light: false });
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

// Where an elbow (or knee) goes between a shoulder and a hand. dir picks the side it bends to.
function elbowAt(sh, hd, l1, l2, dir = 1) {
  const dx = hd[0] - sh[0], dy = hd[1] - sh[1], d = Math.hypot(dx, dy);
  if (d >= l1 + l2 - 0.05 || d < 0.05) return [(sh[0] + hd[0]) / 2, (sh[1] + hd[1]) / 2];
  const a = Math.atan2(dy, dx), b = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [sh[0] + Math.cos(a + b * dir) * l1, sh[1] + Math.sin(a + b * dir) * l1];
}

// ---------------------------------------------------------------------------------------------------
// Gnome (conscript): a garden gnome with a fishing rod, and a goldfish he will not let go of
// ---------------------------------------------------------------------------------------------------

const ROD = 30;

// The tall pointed hat, as tall as the gnome under it, in the player color. HEAD space.
// stream (0..1) blows it back flat, for a gnome going much faster than gnomes should.
function gnomeHat(col, flop = 0, stream = 0) {
  return (c, H) => {
    const r = H.r, m = (a, b) => [lerp(a[0], b[0], stream) * r, lerp(a[1], b[1], stream) * r];
    const tip = m([-0.9 - flop / r, -3.0], [-2.75, -1.35]), A = m([-0.62, -1.7], [-1.75, -0.8]), B = m([0.5, -1.75], [0.05, -1.95]);
    const build = (b) => {
      b.moveTo(-r * 1.12, -r * 0.26);
      b.quadraticCurveTo(A[0], A[1], tip[0], tip[1]);
      b.quadraticCurveTo(B[0], B[1], r * 1.14, -r * 0.42);
      b.quadraticCurveTo(0, -r * 0.68, -r * 1.12, -r * 0.26);
      b.closePath();
    };
    paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 2.8 });
    line(c, [[-r * 0.05, -r * 0.72], m([-0.3, -1.5], [-0.8, -1.2]), m([-0.62 - flop * 0.5 / r, -2.25], [-2.0, -1.3])], col.dark, 1.2, { smooth: true });
  };
}

// A big white beard, a mustache, and a round red nose on top of it all. HEAD space.
function gnomeBeard(c, H) {
  const r = H.r;
  soft(c, [[-r * 0.62, r * 0.05], [-r * 0.2, r * 0.42], [r * 0.5, r * 0.42], [r * 1.12, r * 0.5], [r * 1.08, r * 1.12], [r * 0.62, r * 1.56], [r * 0.05, r * 1.74], [-r * 0.45, r * 1.3], [-r * 0.78, r * 0.66]], Y.beard, { shade: Y.beardShade, sd: 2.2, ld: 1.2 });
  line(c, [[r * 0.2, r * 0.9], [r * 0.3, r * 1.3]], Y.beardShade, 1.1);
  soft(c, [[r * 0.2, r * 0.44], [r * 0.7, r * 0.3], [r * 1.25, r * 0.4], [r * 1.08, r * 0.7], [r * 0.62, r * 0.62]], Y.beard, { shade: Y.beardShade, sd: 1, light: false, lw: 2 });
  circle(c, r * 0.98, r * 0.2, r * 0.27, Y.rosy, { sd: 1, ld: 0.8 });
}

// A fishing rod in grip space: up the rod is -y, the hand at 0.
function fishingRod(c) {
  limb(c, [[0, 7], [0, -12]], 2.8, Y.rod);
  limb(c, [[0, -12], [0, -ROD]], 1.7, Y.rod, { lw: 1.8 });
  rrect(c, -1.9, -2, 3.8, 8, 1.4, '#d9b27c', { lw: 1.4, light: false, sd: 0.8 });
  circle(c, -3.6, 3, 2.5, Y.lavDark, { lw: 1.4, light: false, sd: 0.8 });
  dot(c, -3.6, 3, 0.8, Y.lilac);
}

// A small goldfish, caught a while ago. Hung by its mouth at x, y; rot -PI/2 hangs it straight down.
function fish(c, x, y, s, rot) {
  at(c, x, y, rot, (f) => {
    poly(f, [[-s * 2.1, 0], [-s * 3.3, -s * 1.15], [-s * 3.1, s * 1.15]], '#ffb347', { lw: 1.4, light: false, shade: false });
    ellipse(f, -s * 1.1, 0, s * 1.25, s * 0.82, '#ff8c2e', { lw: 1.6, sd: s * 0.3, ld: s * 0.2, light: '#ffc27a' });
    dot(f, -s * 0.45, -s * 0.22, Math.max(0.6, s * 0.22), OUTLINE);
  });
}

function gnomeLook(col, o = {}) {
  return {
    headR: 11, bodyW: 19, bodyH: 16, legLen: 7, legW: 5.4, armLen: 12, armW: 4.8,
    skin: Y.skin, hair: Y.beard, tunic: col.main, tunicShade: col.dark, tunicLight: col.light,
    trousers: Y.trouser, boots: Y.boot, belt: '#6b4226', buckle: GOLD,
    hairBack: (c, H) => soft(c, [[-H.r * 0.45, -H.r * 0.35], [-H.r * 1.12, -H.r * 0.15], [-H.r * 1.05, H.r * 0.5], [-H.r * 0.5, H.r * 0.35]], Y.beard, { lw: 2, light: false, shade: Y.beardShade, sd: 1.2 }),
    beard: gnomeBeard, hat: gnomeHat(col, o.flop || 0, o.stream || 0),
    nearItem: o.rod === false ? null : fishingRod,
    front: o.rod === false ? null : (c, J) => {
      // The beard again, over his upper arm, so only a forearm and a fist come out from under it.
      at(c, J.head[0], J.head[1], J.P.headTilt, (h) => gnomeBeard(h, { r: J.L.headR }));
      const tip = along(J.P.nearHand, J.P.nearGrip, -ROD);
      const f = [tip[0] + o.fish[0], tip[1] + o.fish[1]];
      line(c, [tip, f], alpha(Y.line, 0.85), 1);
      fish(c, f[0], f[1], 2.7, o.fishRot);
    },
  };
}

const gnome = {
  w: 108, h: 84,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, off = [0.5, 12], rot = -Math.PI / 2, flop = 0;
    if (p.anim === 'attack') {
      // A cast: the rod goes up and back over his shoulder, the fish flying up over his hat, then it
      // whips forward and the fish does the hitting.
      const k = strike(t), up = Math.min(1, Math.max(0, -k) * 1.5), dn = Math.max(0, k);
      pose = { ...idlePose(0), lean: k * 0.12, squash: up * 0.05 - dn * 0.03 };
      if (k < 0) {
        // Back first, then up, so the rod never crosses his face.
        const a = (1 - up) * (1 - up), b = 2 * up * (1 - up), c2 = up * up;
        pose.nearHand = [a * 13 + b * -6 + c2 * -3, a * -3 + b * -8 + c2 * -25];
        pose.nearGrip = lerp(0.55, -0.6, up);
        off = [lerp(0.5, 12, up), lerp(12, -7, up)];
        rot = lerp(-Math.PI / 2, 1.3, up);
      } else {
        pose.nearHand = [lerp(13, 14, dn), lerp(-3, -8, dn)];
        pose.nearGrip = lerp(0.55, 1.2, dn);
        off = [lerp(0.5, 9, dn), lerp(12, 3, dn)];
        rot = lerp(-Math.PI / 2, 0.3, dn);
      }
      pose.farHand = [lerp(-5, -7, up), lerp(-3, -6, up)];
      pose.nearFoot = [3.5 + dn * 3, 0];
      pose.farFoot = [-3 - dn, 0];
      pose.brow = up > 0.3 ? 1 : 0;
      pose.eyes = dn > 0.4 ? 'happy' : 'open';
      flop = k * 3;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 5, lift: 3, bounce: 1.8 });
      pose.nearHand = [13, -3 - pose._s * 0.5];
      pose.nearGrip = 0.55 + pose._s * 0.06;
      off = [1.5 - pose._s * 2, 11];
      rot = -Math.PI / 2 + pose._s * 0.4;
      flop = -pose._c * 2;
    } else {
      pose = idlePose(t);
      pose.nearHand = [13, -3];
      pose.nearGrip = 0.55;
      rot = -Math.PI / 2 + wave(t) * 0.4;   // the fish wriggles
      pose.eyes = 'happy';
    }
    pose.mouth = 'none';
    folk(ctx, gnomeLook(p.color, { fish: off, fishRot: rot, flop }), pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// Pixie (archer): tiny, hovering, chewing gum, and throwing glitter at people
// ---------------------------------------------------------------------------------------------------

// A short bob round the back of the head, and a top-knot.
function pixieHairBack(c, H) {
  const r = H.r;
  circle(c, -r * 0.45, -r * 1.2, r * 0.42, Y.pixieHair, { lw: 2, sd: 1, light: false });
  soft(c, [[r * 0.1, -r * 1.12], [-r * 0.72, -r * 1.05], [-r * 1.3, -r * 0.4], [-r * 1.25, r * 0.5], [-r * 0.75, r * 0.88], [-r * 0.2, r * 0.4], [r * 0.4, -r * 0.2], [r * 0.85, -r * 0.62]], Y.pixieHair, { lw: 2.2, sd: 1.6, light: false });
}

// A fringe swept back, a pointed ear poking out of it, and a daisy.
function pixieHairFront(c, H) {
  const r = H.r;
  soft(c, [[-r * 1.02, -r * 0.1], [-r * 0.85, -r * 0.82], [-r * 0.1, -r * 1.1], [r * 0.65, -r * 0.86], [r * 0.98, -r * 0.36], [r * 0.38, -r * 0.46], [-r * 0.2, -r * 0.34], [-r * 0.65, -r * 0.06]], Y.pixieHair, { lw: 2, sd: 1.4, ld: 1, light: shade(Y.pixieHair, 0.35) });
  rpoly(c, [[-r * 0.38, r * 0.02], [-r * 1.5, -r * 0.6, 1], [-r * 0.6, r * 0.4]], 2, Y.pixie, { lw: 1.8, light: false, sd: 1 });
  daisy(c, r * 0.36, -r * 0.96, r * 0.33);
}

// A dress of petals in the player color, and a collar of leaves.
function petalDress(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    const skirt = (b) => {
      b.moveTo(-w * 0.34, -h * 0.5); b.lineTo(w * 0.34, -h * 0.5);
      b.quadraticCurveTo(w * 0.85, -h * 0.1, w * 0.95, 4);
      for (let i = 0; i < 4; i++) {
        const x0 = lerp(w * 0.95, -w * 0.95, i / 4), x1 = lerp(w * 0.95, -w * 0.95, (i + 1) / 4);
        b.quadraticCurveTo((x0 + x1) / 2, 9, x1, 4);
      }
      b.quadraticCurveTo(-w * 0.85, -h * 0.1, -w * 0.34, -h * 0.5);
      b.closePath();
    };
    paint(c, skirt, col.main, { shade: col.dark, light: col.light, sd: 2 });
    for (let i = 1; i < 4; i++) { const x = lerp(w * 0.95, -w * 0.95, i / 4); line(c, [[x * 0.35, -h * 0.4], [x, 4]], col.dark, 1); }
    rpoly(c, [[-w * 0.36, -h], [w * 0.36, -h], [w * 0.34, -h * 0.42], [-w * 0.34, -h * 0.42]], 3, col.main, { shade: col.dark, light: col.light, sd: 1.6 });
    for (const [x, y, a, s] of [[-w * 0.3, -h + 1.5, -2.05, 7.5], [w * 0.3, -h + 1.5, 2.05, 7.5], [w * 0.05, -h + 2.5, Math.PI, 6.5]]) {
      at(c, x, y, a, (l) => paint(l, (b) => { b.moveTo(0, 0); b.quadraticCurveTo(s * 0.55, -s * 0.4, 0, -s); b.quadraticCurveTo(-s * 0.55, -s * 0.4, 0, 0); b.closePath(); }, '#aee38a', { lw: 1.4, light: false, shade: '#86c565', sd: 1 }));
    }
  };
}

function pixieLook(col, o = {}) {
  const flap = o.flap || 0;
  return {
    headR: 10, bodyW: 13, bodyH: 12, legLen: 7, legW: 3.4, armLen: 12, armW: 3.6,
    skin: Y.pixie, hand: Y.pixie, sleeve: Y.pixie, trousers: Y.pixie, ear: 'none', nose: false,
    body: petalDress(col),
    back: (c, J) => {
      fairyWing(c, -4, -J.L.bodyH + 3, 19.5, -0.35 + flap * 0.7, { fill: shade(Y.pixieWing, -0.08), vein: Y.lavDark });
      fairyWing(c, -2, -J.L.bodyH + 4, 22, -0.1 + flap, { fill: Y.pixieWing, vein: Y.lavDark });
    },
    hairBack: pixieHairBack, hairFront: pixieHairFront,
    beard: (c, H) => {
      // Bubblegum. She is always chewing. Sometimes it gets away from her.
      if (!o.gum) return;
      const r = H.r, br = r * 0.55 * o.gum;
      circle(c, r * 0.72 + br * 0.85, r * 0.58, br, '#ff9ccf', { lw: 1.6, light: '#ffd3ea', sd: br * 0.25, ld: br * 0.2 });
      dot(c, r * 0.72 + br * 0.55, r * 0.58 - br * 0.45, Math.max(0.6, br * 0.18), '#ffffff');
    },
    boot: (c, x, y, near) => poly(c, [[x - 2.2, y - 4], [x + 1.8, y - 4], [x + 4.6, y - 0.4], [x - 0.6, y + 0.3], [x - 2.6, y - 1.2]], near ? col.dark : shade(col.dark, -0.15), { lw: 1.6, light: false, sd: 0.8 }),
    // A pouch of glitter at her side, and a handful of it in the other hand when she throws.
    nearItem: o.pouch === false ? null : glitterPouch,
    farItem: o.holding ? (c) => glitterBall(c, 1) : null,
    farOver: true,
  };
}

// A drawstring pouch of glitter, hanging from the hand. Grip space.
function glitterPouch(c) {
  line(c, [[-1, -0.5], [0, 2.4], [1, -0.5]], GOLD, 1.1);
  soft(c, [[-1.6, 2], [1.6, 2], [3.6, 5], [3, 8.4], [0, 9.4], [-3, 8.4], [-3.6, 5]], Y.lavender, { lw: 1.6, sd: 1, ld: 0.8, light: Y.lilac, shade: Y.lavDark });
  star(c, 0, 6, 1.8, '#fff3b0', { points: 4, inner: 0.4, lw: 0.9, light: false, shade: false });
}

const pixie = {
  w: 84, h: 80,
  draw(ctx, p) {
    const t = p.t || 0, atk = p.anim === 'attack', walk = p.anim === 'walk';
    let pose, hover, flap, holding = false, gum = 0;
    if (atk) {
      // She throws with the far hand: up behind her head (so her face stays clear), then over.
      pose = throwPose(t);
      const k = pose._k, up = Math.max(0, -k), dn = Math.max(0, k);
      pose.farHand = k < 0 ? [lerp(-5, -9, up), lerp(-3, -20, up)] : [lerp(-5, 13, dn), lerp(-3, -9, dn)];
      pose.nearHand = [3.2, 4.2];
      pose.nearGrip = -0.1;
      pose.nearBend = 1;
      holding = t >= 0.1 && t < 0.42;
      hover = 10 + up * 2.5;
      flap = wave(t, 3) * 0.5;
      pose.mouth = k > 0.4 ? 'open' : 'smile';
    } else if (walk) {
      pose = walkPose(t, { stride: 2, lift: 1.4, bounce: 0, swing: 3 });
      pose.nearHand = [3.2 - pose._s * 1.2, 4.2];
      pose.nearGrip = pose._s * 0.15;
      pose.nearBend = 1;
      hover = 11 + Math.sin(t * TAU * 2) * 1.2;
      flap = wave(t, 2) * 0.6;
      pose.lean = 0.2;
    } else {
      pose = idlePose(t, { breath: 0.4 });
      pose.nearHand = [3.2, 4.2];
      pose.nearBend = 1;
      hover = 9 - wave(t) * 2;
      flap = wave(t) * 0.45;
      gum = t >= 0.74 ? 1 : t >= 0.49 ? 0.6 : 0;
      pose.mouth = 'smile';
    }
    if (!walk) { pose.nearFoot = [2.4, 0]; pose.farFoot = [-1.6, -1.5]; }
    // Little pointed feet, dangling under the hem.
    pose.nearFoot = [pose.nearFoot[0], pose.nearFoot[1] + 4];
    pose.farFoot = [pose.farFoot[0], pose.farFoot[1] + 4];
    at(ctx, 0, -hover * 1.12, 0, (c) => folk(c, pixieLook(p.color, { flap, holding, gum }), pose), 1.12);
    if (atk && t >= 0.42) {
      // The handful leaves as she lets go: a fan ahead of her on the blow, then wider and fainter.
      const u = 0.35 + 0.65 * easeOut((t - 0.42) / 0.5);
      at(ctx, 0, 0, 0, (c) => {
        c.globalAlpha = t < 0.62 ? 1 : lerp(1, 0.35, (t - 0.62) / 0.38);
        glitter(c, 15, -30, u, { seed: 3, reach: 25, dir: -0.15, n: 12, spread: 1.3 });
      });
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Bigfoot (veteran): big, shaggy, out of focus, and carrying a whole branch. Owns a camera.
// ---------------------------------------------------------------------------------------------------

const BIG = 1.5;   // he is drawn half as big again as everyone else

// A fringe of shaggy tufts hanging off the line from a to b toward dir (radians). Only the jagged
// edge is outlined, so it melts into whatever it is drawn over.
function fringe(c, a, b, n, len, dir, fill, lw = 1.8) {
  const jag = [];
  for (let i = 0; i <= 2 * n; i++) {
    const m = mixPt(a, b, i / (2 * n)), out = i % 2 ? len * (0.8 + hash(i * 3.1 + n) * 0.4) : 0;
    jag.push([m[0] + Math.cos(dir) * out, m[1] + Math.sin(dir) * out]);
  }
  const ix = -Math.cos(dir) * 2, iy = -Math.sin(dir) * 2;
  paint(c, (k) => polyPath(k, [...jag, [b[0] + ix, b[1] + iy], [a[0] + ix, a[1] + iy]]), fill, { outline: false, shade: false, light: false });
  line(c, jag, OUTLINE, lw);
}

// Where folk() puts an elbow, so things can be hung on it afterward.
function folkElbow(sh, hd, len, bend) {
  if (bend) return elbowAt(sh, hd, len / 2, len / 2, bend > 0 ? 1 : -1);
  const e1 = elbowAt(sh, hd, len / 2, len / 2, 1), e2 = elbowAt(sh, hd, len / 2, len / 2, -1);
  return e1[1] - e1[0] * 0.5 >= e2[1] - e2[0] * 0.5 ? e1 : e2;
}

// An ape's head: a peaked dome of fur, a bare leathery face, a heavy brow over small deep-set eyes,
// a flat wide nose, and a long upper lip.
function bigfootHead(c, H) {
  const r = H.r, P = H.P;
  const skull = (b) => roundPath(b, [[-r * 0.9, r * 0.6, 4], [-r * 1.04, -r * 0.3, 5], [-r * 0.58, -r * 1.0, 4], [-r * 0.1, -r * 1.42, 1.4], [r * 0.5, -r * 1.0, 4], [r * 0.9, -r * 0.45, 4], [r * 1.0, r * 0.5, 4], [r * 0.55, r * 1.08, 4], [-r * 0.35, r * 1.02, 4]]);
  paint(c, skull, Y.fur, { sd: r * 0.26, ld: 1.4 });
  line(c, [[-r * 0.1, -r * 1.3], [-r * 0.32, -r * 0.82]], Y.furDark, 1.2);
  ellipse(c, -r * 0.3, r * 0.1, r * 0.2, r * 0.27, Y.furFace, { lw: 1.6, light: false, sd: 0.8 });
  soft(c, [[r * 0.1, -r * 0.4], [r * 0.82, -r * 0.48], [r * 1.2, -r * 0.08], [r * 1.25, r * 0.52], [r * 1.02, r * 1.0], [r * 0.45, r * 1.08], [r * 0.04, r * 0.8], [-r * 0.04, r * 0.15]], Y.furFace, { light: false, sd: 1.8 });
  // Shadow under the brow, the eyes in it, then the brow itself.
  ellipse(c, r * 0.66, -r * 0.1, r * 0.5, r * 0.2, shade(Y.furFace, -0.28), { outline: false, light: false, shade: false });
  eyes(c, r * 0.64, -r * 0.08, { gap: r * 0.42, r: 1.25, shut: P.eyes === 'shut', happy: P.eyes === 'happy', look: P.look });
  soft(c, [[r * 0.04, -r * 0.3], [r * 0.32, -r * 0.6], [r * 0.9, -r * 0.62], [r * 1.26, -r * 0.34], [r * 1.02, -r * 0.18], [r * 0.6, -r * 0.3], [r * 0.18, -r * 0.16]], shade(Y.furFace, -0.08), { light: shade(Y.furFace, 0.2), shade: false, lw: 1.9 });
  if (P.brow > 0) line(c, [[r * 0.4, -r * 0.42], [r * 0.95, -r * 0.3]], shade(Y.furFace, -0.4), 1.2);
  // A flat wide nose, and a long upper lip under it.
  ellipse(c, r * 1.0, r * 0.2, r * 0.32, r * 0.17, shade(Y.furFace, -0.1), { lw: 1.6, light: false, sd: 0.8 });
  dot(c, r * 0.9, r * 0.25, 0.9, '#3a2a22');
  dot(c, r * 1.14, r * 0.25, 0.8, '#3a2a22');
  if (P.mouth === 'open' || P.mouth === 'grit') mouth(c, r * 0.86, r * 0.72, P.mouth, r * 0.26);
  else paint(c, (b) => { b.moveTo(r * 0.5, r * 0.7); b.quadraticCurveTo(r * 0.85, r * 0.9, r * 1.14, r * 0.66); }, null, { lw: 1.4 });
  // Shaggy sideburns down the back of the face.
  fringe(c, [r * 0.02, r * 0.1], [r * 0.4, r * 1.05], 3, r * 0.42, 2.3, Y.fur);
}

// His body: a big furry barrel with a hump of shoulders. Shared with the blur.
function bigfootTorso(b, w, h) {
  roundPath(b, [[-w * 0.5, 3, 6], [-w * 0.58, -h * 0.55, 8], [-w * 0.32, -h * 1.02, 9], [w * 0.14, -h * 1.1, 8], [w * 0.5, -h * 0.76, 7], [w * 0.62, -h * 0.2, 7], [w * 0.5, 3, 6]]);
}

// Overalls in the player color, a wide bib and fat straps, over a furry front. For the pockets.
function overalls(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    const torso = (b) => bigfootTorso(b, w, h);
    paint(c, torso, Y.fur, { sd: 3.4 });
    fringe(c, [-w * 0.55, -h * 0.6], [-w * 0.12, -h * 1.06], 3, 3.6, -2.4, Y.fur);
    const bib = (b) => roundPath(b, [[-w * 0.38, -h * 0.68, 2], [w * 0.42, -h * 0.72, 2], [w * 0.52, -h * 0.32, 3], [w * 0.6, 3.5, 3], [-w * 0.54, 3.5, 3], [-w * 0.5, -h * 0.3, 3]]);
    paint(c, bib, col.main, { shade: col.dark, light: col.light, sd: 3 });
    rrect(c, -w * 0.12, -h * 0.58, w * 0.38, h * 0.24, 2, col.dark, { lw: 1.6, light: false, shade: false });
    limb(c, [[-w * 0.3, -h * 0.66], [-w * 0.36, -h * 0.86]], 4.6, col.main, { lw: 2 });
    limb(c, [[w * 0.32, -h * 0.7], [w * 0.16, -h * 1.06]], 4.6, col.main, { lw: 2 });
    for (const [x, y] of [[-w * 0.3, -h * 0.65], [w * 0.32, -h * 0.69]]) circle(c, x, y, 2, GOLD, { lw: 1.2, light: false, sd: 0.6 });
  };
}

// His own camera, on a strap. He has a great many photos of you, all blurry.
function camera(c, J) {
  const w = J.L.bodyW, h = J.L.bodyH;
  line(c, [[-w * 0.4, -h + 2], [-w * 0.42, -h * 0.4]], '#3a2f2a', 1.3);
  rrect(c, -w * 0.62, -h * 0.44, 10, 7, 1.6, '#3e3a48', { lw: 1.6, light: '#6a6478', sd: 1 });
  circle(c, -w * 0.62 + 5, -h * 0.44 + 3.6, 2.4, '#a8dcff', { lw: 1.3, light: false, shade: false });
  rrect(c, -w * 0.62 + 0.8, -h * 0.44 - 1.7, 2.8, 1.8, 0.5, '#e9e4f2', { lw: 1, light: false, shade: false });
}

// A huge bare foot, hence the name: long, flat, five round toes, and shaggy ankles over it. The
// overalls are rolled up so as not to hide it.
function bigFoot(col) {
  return (c, x, y, near) => {
    const sole = near ? Y.furFace : shade(Y.furFace, -0.16), fur = near ? Y.fur : shade(Y.fur, -0.14);
    rrect(c, x - 4.6, y - 10, 9.2, 3.4, 1.4, near ? col.dark : shade(col.dark, -0.12), { lw: 1.8, light: false, shade: false });
    soft(c, [[x - 5, y + 0.4], [x - 5.4, y - 4.4], [x - 1, y - 6.4], [x + 5, y - 4.8], [x + 9.6, y - 3], [x + 10.4, y + 0.4]], sole, { sd: 1.4, lw: 2.2, light: false });
    for (let i = 0; i < 5; i++) {
      const a = -1.2 + i * 0.52;
      circle(c, x + 8.4 + Math.cos(a) * 2.6, y - 2.2 + Math.sin(a) * 2.4, 1.5 - i * 0.08, sole, { lw: 1.2, light: false, shade: false });
    }
    fringe(c, [x - 5, y - 6.8], [x + 4.6, y - 6.8], 3, 3.2, Math.PI / 2, fur, 1.6);
  };
}

// A branch, leaves and all. Grip space.
function branch(c) {
  limb(c, [[0, 6], [0.6, -4], [-1, -12], [0.8, -19]], 5, Y.bark, { smooth: true, light: true });
  limb(c, [[0, -8], [4, -12], [5.5, -15]], 2.8, Y.bark, { smooth: true });
  for (const [x, y, a] of [[5.5, -15, 0.4], [1, -19.5, -0.2], [-2.5, -17, -0.9], [3, -21, 0.5]]) {
    at(c, x, y, a, (l) => paint(l, (b) => { b.moveTo(0, 0); b.quadraticCurveTo(3.6, -2.6, 0, -7); b.quadraticCurveTo(-3.6, -2.6, 0, 0); b.closePath(); }, Y.leaf, { lw: 1.6, sd: 1, light: false }));
  }
}

function bigfootLook(col) {
  return {
    headR: 11, bodyW: 26, bodyH: 24, legLen: 12, legW: 8, armLen: 27, armW: 7.6,
    skin: Y.fur, hand: Y.furDark, sleeve: Y.fur, trousers: col.main,
    head: bigfootHead, body: overalls(col), overBody: camera, boot: bigFoot(col), nearItem: branch,
    front: (c, J) => {
      // Shaggy elbows.
      const P = J.P, sh = J.nearShoulder, el = folkElbow(sh, P.nearHand, J.L.armLen, P.nearBend);
      const dir = Math.atan2(el[1] - sh[1], el[0] - sh[0]) + 1.75, o = J.L.armW * 0.45;
      const off = (pt) => [pt[0] + Math.cos(dir) * o, pt[1] + Math.sin(dir) * o];
      fringe(c, off(mixPt(sh, el, 0.6)), off(mixPt(el, P.nearHand, 0.25)), 2, 3.6, dir + 0.5, Y.fur, 1.6);
    },
  };
}

// The blur: a fur-colored copy of him with no outline at all, a little to one side. Two of these,
// one each side, and he looks like every photo ever taken of him.
function bigfootGhost(ctx, L, P, dx) {
  const fur = Y.fur, none = { outline: false, light: false, shade: false };
  at(ctx, dx, 0, 0, (c) => {
    c.globalAlpha = 0.3;
    const hip = P.hip || [P.x, -L.legLen + P.bob];
    for (const [side, f] of [[-1, P.farFoot], [1, P.nearFoot]]) {
      line(c, [[hip[0] + side * 2.6, hip[1] + 0.5], [f[0], f[1] - 3]], fur, L.legW + 3);
      ellipse(c, f[0] + 2.6, f[1] - 3, 8.6, 4, fur, none);
    }
    at(c, hip[0], hip[1], P.lean, (b) => {
      paint(b, (k) => bigfootTorso(k, L.bodyW, L.bodyH), fur, none);
      circle(b, 1 + P.headX, -L.bodyH - L.headR + 4 + P.headY, L.headR * 1.18, fur, none);
      for (const [sh, hd, bend] of [[[-2.6, -L.bodyH + 4.5], P.farHand, P.farBend], [[2.4, -L.bodyH + 4.5], P.nearHand, P.nearBend]]) {
        line(b, [sh, folkElbow(sh, hd, L.armLen, bend), hd], fur, L.armW + 3);
        circle(b, hd[0], hd[1], L.armW * 0.75, fur, none);
      }
      line(b, [along(P.nearHand, P.nearGrip, 5), along(P.nearHand, P.nearGrip, -18)], fur, 6.5);
      circle(b, ...along(P.nearHand, P.nearGrip, -22), 7, Y.leaf, none);
    }, P.squash ? [1 + P.squash, 1 - P.squash] : 1);
  }, BIG);
}

const bigfoot = {
  w: 130, h: 100,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose;
    if (p.anim === 'attack') {
      // The branch goes right round behind him and up over his far shoulder, then down. Hard.
      const k = strike(t), up = Math.max(0, -k), dn = Math.max(0, k);
      pose = { ...idlePose(0), lean: 0.12 + dn * 0.08 - up * 0.1, headX: 4, headY: 2 };
      if (k <= 0) {
        const u = up, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c2 = u * u;
        pose.nearHand = [a * 13 + b * -24 + c2 * -10, a * 3 + b * 2 + c2 * -37];
        pose.nearGrip = lerp(0.55, -2.3, u);
      } else {
        // On the way back he lifts it up out of the hole before it swings upright again.
        const back = t > 0.5 ? 1 - dn : 0;
        pose.nearHand = [lerp(13, 15, dn) - back * 5, lerp(3, -10, dn) - back * 8];
        pose.nearGrip = lerp(0.55, 2.1, Math.sqrt(dn));
      }
      pose.farHand = [lerp(-9, -14, up) + dn * 4, lerp(3, -6, up)];
      pose.nearFoot = [4.5 + dn * 4, 0];
      pose.farFoot = [-4.5 - dn * 2, 0];
      pose.brow = up > 0.2 ? 1 : 0;
      pose.mouth = dn > 0.3 ? 'open' : up > 0.4 ? 'grit' : 'smile';
    } else if (p.anim === 'walk') {
      // A slow, heavy stroll, the big feet well apart.
      pose = walkPose(t, { stride: 5.4, lift: 3.4, bounce: 1.4, swing: 3, lean: 0.14 });
      pose.headX = 4; pose.headY = 2;
      pose.nearHand = [13 - pose._s * 3, 3 - Math.abs(pose._s)];
      pose.nearGrip = 0.55 + pose._s * 0.1;
      pose.farHand = [-9 + pose._s * 4, 3];
      pose.headTilt = pose._s * 0.05;
    } else {
      pose = idlePose(t);
      pose.lean = 0.12; pose.headX = 4; pose.headY = 2;
      pose.nearHand = [13, 3 + wave(t) * 0.6];
      pose.nearGrip = 0.55;
      pose.farHand = [-9, 3];
      pose.nearFoot = [5, 0]; pose.farFoot = [-5, 0];
      pose.look = 0.6;
    }
    const look = bigfootLook(p.color);
    const P = { ...pose, nearBend: pose.nearBend || 0, farBend: pose.farBend || 0, headX: pose.headX || 0, headY: pose.headY || 0 };
    bigfootGhost(ctx, look, P, -3.2);
    bigfootGhost(ctx, look, P, 3.2);
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), BIG);
  },
};

// ---------------------------------------------------------------------------------------------------
// Fairy Godmother (mage): spectacles, a bun, a wand with a star on it, and wings far too small
// ---------------------------------------------------------------------------------------------------

function gown(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH, hem = J.L.legLen - 4.4;
    const build = (b) => roundPath(b, [[-w * 0.34, -h], [w * 0.3, -h], [w * 0.62, -h * 0.35], [w * 0.8, hem], [-w * 0.84, hem], [-w * 0.64, -h * 0.35]], 6);
    paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 3.2 });
    clipped(c, build, (k) => {
      k.fillStyle = col.light; k.fillRect(-w, hem - 3, w * 2, 3);
      k.fillStyle = col.dark; k.fillRect(-w, -h * 0.5, w * 2, 3.2);
    });
    paint(c, build, null);
    star(c, w * 0.12, -h * 0.5 + 1.6, 2.6, GOLD, { lw: 1.2, light: false, sd: 0.6 });
    // A lace collar.
    for (let i = 0; i < 4; i++) circle(c, -w * 0.24 + i * 3.4, -h + 1.4, 2, '#fffdf5', { lw: 1.2, light: false, shade: false });
  };
}

// A big bun on top, with a knitting needle through it (possibly a spare wand), and curls at the back.
function gmHairBack(c, H) {
  const r = H.r;
  limb(c, [[-r * 1.45, -r * 1.05], [-r * 0.2, -r * 1.5]], 1.6, Y.lavDark, { lw: 1.4 });
  circle(c, -r * 0.55, -r * 1.12, r * 0.52, Y.silver, { sd: 1.6, ld: 1 });
  c.beginPath(); c.arc(-r * 0.55, -r * 1.12, r * 0.28, 2.4, 5.6); c.lineWidth = even(c, 1); c.strokeStyle = shade(Y.silver, -0.28); c.stroke();
  for (const [x, y] of [[-r * 0.98, -r * 0.1], [-r * 0.9, r * 0.38]]) circle(c, x, y, r * 0.32, Y.silver, { lw: 1.8, light: false, sd: 1 });
}

// A row of tight grey curls, the kind that come from a very long time under a dryer.
function gmHairFront(c, H) {
  const r = H.r;
  for (const [a, s] of [[-2.75, 0.36], [-2.3, 0.38], [-1.85, 0.38], [-1.42, 0.36], [-1.02, 0.31], [-0.68, 0.25]]) {
    circle(c, Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, r * s, Y.silver, { lw: 1.8, sd: 1, ld: 0.8, light: '#ffffff' });
  }
}

// Round spectacles, perched where they always are. HEAD space, over the eyes.
function spectacles(c, H) {
  const r = H.r, y = r * 0.04;
  ring(c, r * 0.15, y, r * 0.27, GOLD, 1.3);
  ring(c, r * 0.68, y, r * 0.2, GOLD, 1.3);
  line(c, [[r * 0.42, y - 0.4], [r * 0.48, y - 0.4]], GOLD, 1.3);
  line(c, [[-r * 0.12, y - 0.5], [-r * 0.55, y - r * 0.1]], GOLD, 1.1);
}

function wand(c) {
  limb(c, [[0, 5], [0, -18]], 2, '#fffdf5', { lw: 1.8 });
  wishStar(c, 0, -22.5, 5.2, { lw: 1.8 });
}

function godmotherLook(col, flap) {
  return {
    headR: 11.5, bodyW: 25, bodyH: 18, legLen: 7, legW: 5, armLen: 13, armW: 5.2,
    skin: Y.granny, hair: Y.silver, sleeve: col.main, trousers: Y.granny,
    body: gown(col),
    back: (c, J) => {
      // Wings. Very small ones, sticking out behind. They have never once got her off the ground.
      const y = -J.L.bodyH + 2;
      fairyWing(c, -9, y, 12.5, -0.85 + flap * 0.3, { fill: shade(Y.pixieWing, -0.08), vein: Y.lavDark, rim: GOLD, lw: 1.6 });
      fairyWing(c, -8, y + 1, 13.5, -0.6 + flap * 0.3, { fill: Y.pixieWing, vein: Y.lavDark, rim: GOLD, lw: 1.6 });
    },
    hairBack: gmHairBack, hairFront: gmHairFront, beard: spectacles,
    boot: (c, x, y, near) => {
      // Big fluffy slippers.
      const fill = near ? Y.slipper : shade(Y.slipper, -0.14);
      ellipse(c, x + 1.8, y - 2.6, 6, 3.4, fill, { sd: 1.2, ld: 0.8, lw: 1.9 });
      for (const [dx, dy] of [[-3, -5.2], [0, -5.8], [3, -5.4]]) circle(c, x + 1.8 + dx, y - 2.6 + dy * 0.5, 1.6, fill, { outline: false, light: false, shade: false });
      circle(c, x + 6.4, y - 4, 2.8, '#fffdf5', { lw: 1.4, light: false, shade: '#ecdff0', sd: 0.8 });
    },
    nearItem: wand,
  };
}

// Her head again, on top of an arm that has gone up behind it.
function godmotherHeadAgain(c, J) {
  const L = J.L, P = J.P;
  at(c, J.head[0], J.head[1], P.headTilt, (h) => {
    const H = { ...J, r: L.headR };
    gmHairBack(h, H);
    head(h, 0, 0, L.headR, L.skin, { mouth: P.mouth, eyes: { shut: P.eyes === 'shut', happy: P.eyes === 'happy', brow: P.brow, look: P.look } });
    gmHairFront(h, H);
    spectacles(h, H);
  });
}

const godmother = {
  w: 100, h: 92,
  draw(ctx, p) {
    const t = p.t || 0, atk = p.anim === 'attack';
    let pose, flap;
    if (atk) {
      const k = strike(t), up = Math.max(0, -k);
      pose = { ...idlePose(0), lean: k * 0.1, squash: k < 0 ? -k * 0.04 : -k * 0.03 };
      // The wand goes up behind her head, so her face (and her spectacles) stay clear.
      pose.nearHand = k < 0 ? [lerp(13, -8, up), lerp(-5, -34, up)] : [lerp(13, 15, k), lerp(-5, -13, k)];
      pose.nearGrip = k < 0 ? lerp(0.25, -0.5, up) : lerp(0.25, 1.1, k);
      pose.farHand = [-6, -7];
      pose.eyes = k > 0.35 ? 'happy' : 'open';
      pose.brow = k < -0.3 ? 0.5 : 0;
      pose.mouth = k > 0.35 ? 'open' : k < -0.3 ? 'o' : 'smile';
      flap = wave(t, 4);
    } else if (p.anim === 'walk') {
      // A brisk waddle: she rocks from foot to foot, and the slippers go out in front in turn.
      pose = walkPose(t, { stride: 5.4, lift: 2.6, bounce: 2.4, swing: 2.5, lean: 0.06 });
      pose.lean = 0.06 + pose._s * 0.07;
      pose.headTilt = -pose._s * 0.06;
      pose.nearHand = [13, -5 - pose._s];
      pose.nearGrip = 0.3 + pose._s * 0.05;
      flap = wave(t, 2);
    } else {
      pose = idlePose(t);
      pose.nearHand = [13, -5];
      pose.nearGrip = 0.3;
      pose.farHand = [-4, -6];
      pose.eyes = 'happy';
      flap = wave(t, 2);
    }
    const look = godmotherLook(p.color, flap);
    if (atk && strike(t) < 0) look.front = godmotherHeadAgain;
    if (atk && t >= 0.5) {
      // A burst at the wand's tip: a big clean star with rays round it, then a few sparkles drifting.
      const u = clamp((t - 0.5) / 0.42);
      look.front = (c, J) => {
        const tip = along(J.P.nearHand, J.P.nearGrip, -22.5);
        const R = lerp(10.5, 7, u), a0 = u * 0.8;
        if (u < 0.6) {
          for (let i = 0; i < 8; i++) {
            const a = a0 + (i / 8) * TAU, r0 = R * 0.62, r1 = R * (i % 2 ? 0.95 : 1.25);
            line(c, [[tip[0] + Math.cos(a) * r0, tip[1] + Math.sin(a) * r0], [tip[0] + Math.cos(a) * r1, tip[1] + Math.sin(a) * r1]], i % 2 ? '#ffffff' : '#ffd84a', 2);
          }
          star(c, tip[0], tip[1], lerp(9, 6, u / 0.6), GOLD, { lw: 1.8, sd: 1.4, ld: 1, light: '#fff3b0', shade: Y.goldDeep, inner: 0.5 });
        }
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + 0.6;
          sparkle(c, tip[0] + Math.cos(a) * (6 + u * 12), tip[1] + Math.sin(a) * (6 + u * 12) - u * 6, 3.4 * (1 - u * 0.5), i % 2 ? '#ffe066' : '#ffffff');
        }
      };
    }
    folk(ctx, look, pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// Unicorn (cavalry): very proud of itself, and ridden by a gnome holding on for dear life
// ---------------------------------------------------------------------------------------------------

// A ribbon of rainbow: one outlined stroke along pts with n bands of color laid along it.
function rainbowRibbon(c, pts, w, bands) {
  limb(c, pts, w, Y.rainbow[bands[0]], { smooth: true });
  const n = bands.length, bw = (w - 2.5) / n;
  for (let i = 1; i < n; i++) {
    const off = -((w - 2.5) / 2) + bw * (i + 0.5);
    const band = pts.map((pt, j) => {
      const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      return [pt[0] - (dy / l) * off, pt[1] + (dx / l) * off];
    });
    line(c, band.slice(0, pts.length - 1).concat([mixPt(band[pts.length - 2], band[pts.length - 1], 0.7)]), Y.rainbow[bands[i]], bw + 0.4, { smooth: true });
  }
}

// One big rainbow mane flowing down the back of the neck and out behind, flicked back by the wind.
function rainbowMane(c, B, flick = 0) {
  const L = B.L, P = B.P;
  const len = L.bodyLen, bh = L.bodyH, bodyY = -L.legLen - bh / 2 + 3;
  const base = [len * 0.34, bodyY - bh * 0.1], top = B.neckTop;
  const na = L.neckAngle + (P.neck || 0);
  const back = [Math.sin(na), -Math.cos(na)];
  const at2 = (u, out, fx, fy) => [lerp(top[0], base[0], u) + back[0] * out + fx, lerp(top[1], base[1], u) + back[1] * out + fy];
  const pts = [at2(-0.15, 1.5, 1, 0), at2(0.25, 4.6, -flick * 1.5, 0), at2(0.65, 5.4, -flick * 3, 1), at2(0.95, 5, -2 - flick * 5, 2.5), at2(1.15, 4, -6 - flick * 7, 3.5 - flick * 2)];
  rainbowRibbon(c, pts, 10.5, [5, 0, 2, 4]);
  // Its forelock.
  soft(c, [[top[0] - 1, top[1] - 6.5], [top[0] + 6.5, top[1] - 5.5], [top[0] + 3, top[1] - 1], [top[0] - 2, top[1] - 2]], Y.rainbow[5], { light: false, sd: 1, lw: 2 });
}

// The rainbow tail: one outlined tail with the bands laid along it.
function rainbowTail(ctx, L, P, sway) {
  beastFrame(ctx, L, P, (c, B) => {
    at(c, -B.len * 0.47, B.bodyY - B.bh * 0.22, 0.25 + sway, (cc) => {
      const pts = [[0, -2], [-6, 0], [-9, 6], [-8, 13], [-4, 17]];
      limb(cc, pts, 9.5, Y.rainbow[2], { smooth: true });
      for (let i = 0; i < 3; i++) {
        const off = (i - 1) * 2.4;
        const band = pts.map((pt, j) => {
          const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)];
          const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
          return [pt[0] - (dy / l) * off, pt[1] + (dx / l) * off];
        });
        if (i !== 1) line(cc, band.slice(0, 4), [Y.rainbow[0], 0, Y.rainbow[4]][i], 2.3, { smooth: true });
      }
    });
  });
}

function unicornLook(col, proud, dip = 0, flick = 0) {
  return {
    coat: Y.unicorn, hoof: Y.hoof, mane: Y.rainbow[5], muzzle: '#f2e8fb',
    bodyLen: 39, bodyH: 19, legLen: 14, legW: 5.8,
    neckLen: 15, neckW: 10.5, neckAngle: -1.12, headLen: 15.5, headH: 9.5, headAngle: 0.42 + dip,
    ears: 'horse', tail: 'none', maneStyle: 'none',
    headGear: (c, B) => {
      // The horn: gold, twisted, and polished every morning.
      const hb = [B.headLen * 0.36, -8.2];
      at(c, hb[0], hb[1], -0.05, (h) => {
        const horn = (b) => { b.moveTo(-2.6, 1); b.lineTo(0, -15); b.lineTo(2.6, 1); b.closePath(); };
        paint(h, horn, GOLD, { shade: Y.goldDeep, light: '#fff3b0', sd: 1.2, lw: 2 });
        for (let i = 0; i < 4; i++) line(h, [[-2.2 + i * 0.5, -1 - i * 3.4], [1.8 - i * 0.4, -2.6 - i * 3.4]], Y.goldDeep, 1);
      });
      if (proud) {
        // Eyes shut, chin up, lashes out. It knows.
        circle(c, B.headLen * 0.32, -0.9, 2.2, Y.unicorn, { outline: false, light: false, shade: false });
        c.beginPath(); c.arc(B.headLen * 0.32, -1.6, 1.9, Math.PI * 0.1, Math.PI * 0.9);
        c.lineWidth = even(c, 1.3); c.strokeStyle = OUTLINE; c.stroke();
        line(c, [[B.headLen * 0.32 - 1.6, -0.6], [B.headLen * 0.32 - 3.2, 0.6]], OUTLINE, 1);
      }
    },
    cloth: (c, B) => {
      rainbowMane(c, B, flick);
      saddleCloth(col, { trim: GOLD, w: 23, h: 17 })(c, B);
      const y = B.bodyY - B.bh / 2 - 1;
      for (let i = 0; i < 3; i++) dot(c, -B.len * 0.06 - 7 + i * 7, y + 8, 1.4, col.light);
    },
  };
}

// The gnome on top: holding on round the neck, eyes like saucers, hat blown back.
function riderLook(col, flop, stream) {
  const look = { ...gnomeLook(col, { rod: false, flop, stream }), armLen: 15 };
  look.beard = (c, H) => {
    const r = H.r;
    gnomeBeard(c, H);
    for (const [x, er] of [[r * 0.15, r * 0.27], [r * 0.66, r * 0.22]]) {
      circle(c, x, -r * 0.02, er, '#fffdf5', { lw: 1.5, light: false, shade: false });
      dot(c, x + er * 0.25, -r * 0.02, er * 0.4, OUTLINE);
    }
    ellipse(c, r * 0.62, r * 0.88, r * 0.16, r * 0.22, '#7a2e2a', { lw: 1.4, light: false, shade: false });
  };
  return look;
}

const unicorn = {
  w: 116, h: 104,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, atk = p.anim === 'attack', walk = p.anim === 'walk';
    const bp = beastPose(p, { attack: 'butt', swing: 0.62 });
    if (walk) bp.bob = -2.2 * (0.5 + 0.5 * Math.cos(t * TAU * 2));
    const k = atk ? strike(t) : 0, dn = Math.max(0, k);
    // The wind-up: right up on its back legs, front hooves well off the ground. Then down and in,
    // head low and the horn level.
    if (atk && k < 0) { bp.pitch = k * 0.3; bp.front = -k; bp.x = k * 2; }
    if (atk && k > 0) { bp.x = k * 4.4; bp.neck = 0.62 * k; bp.pitch = 0.08 * k; }
    const flick = walk ? 0.6 + 0.4 * Math.sin(t * TAU * 2) : atk ? Math.abs(k) * 0.6 : wave(t) * 0.15;
    const look = unicornLook(col, !atk, dn * 0.62, flick);
    const sway = walk ? Math.sin(t * TAU) * 0.2 : atk ? k * 0.3 : wave(t) * 0.1;
    rainbowTail(ctx, look, bp, sway);
    beast(ctx, look, bp, (c, seat) => {
      const pose = { ...idlePose(p.anim === 'idle' ? t : 0), hip: [0, 0], seated: true };
      // Flat along its back, arms round its neck.
      pose.lean = 0.62 + dn * 0.12;
      pose.nearHand = [19, -9];
      pose.farHand = [18, -11];
      // Head up, looking where they are going, which is too fast.
      pose.headTilt = walk || atk ? -0.4 : -0.1;
      pose.brow = -1;
      if (walk) {
        // At a gallop his legs fly out behind him.
        const f = Math.sin(t * TAU * 2);
        pose.bob = -Math.abs(f) * 2.4;
        pose.seated = false;
        pose.nearFoot = [-9, -1 - f * 2.5];
        pose.farFoot = [-12, -4 + f * 2.5];
      } else if (atk) pose.bob = -dn * 2;
      pose.mouth = 'none';
      const flop = atk ? -k * 4 : 0, stream = walk ? 0.85 + 0.15 * Math.sin(t * TAU * 2) : atk ? Math.abs(k) * 0.7 : 0.15;
      at(c, seat[0] - 4.5, seat[1] + 1, 0, (cc) => folk(cc, riderLook(col, flop, stream), pose), 0.78);
    });
  },
};

// ---------------------------------------------------------------------------------------------------
// Minotaur (ram): a bull-headed bruiser who only charges buildings. He got lost in a maze once and
// blames doors. These days he takes a ball of string everywhere.
// ---------------------------------------------------------------------------------------------------

function bullHorn(c, r, x, far) {
  const fill = far ? shade(Y.horn, -0.18) : Y.horn;
  limb(c, [[x, -r * 0.7], [x - r * 0.45, -r * 1.2], [x - r * 0.2, -r * 1.7]], far ? 4.6 : 5.4, fill, { smooth: true, light: !far });
  limb(c, [[x - r * 0.2, -r * 1.7], [x + r * 0.15, -r * 1.95], [x + r * 0.55, -r * 1.95]], far ? 3 : 3.6, fill, { smooth: true });
}

function bullHead(k) {
  return (c, H) => {
    const r = H.r, P = H.P;
    bullHorn(c, r, r * 0.05, true);
    // An ear out the back.
    at(c, -r * 0.7, -r * 0.35, -0.5, (e) => paint(e, (b) => { b.moveTo(0, 0); b.quadraticCurveTo(-r * 0.4, -r * 0.45, -r * 0.85, -r * 0.1); b.quadraticCurveTo(-r * 0.4, r * 0.2, 0, 0); b.closePath(); }, Y.bull, { lw: 2, sd: 1, light: false }));
    ellipse(c, 0, -r * 0.05, r * 0.98, r * 0.92, Y.bull, { sd: r * 0.26, ld: 1.4 });
    // A curly fringe.
    for (const [x, y] of [[-r * 0.3, -r * 0.82], [r * 0.1, -r * 0.92], [r * 0.45, -r * 0.72]]) circle(c, x, y, r * 0.24, Y.bullDark, { lw: 1.6, light: false, sd: 0.8 });
    const mz = (b) => roundPath(b, [[r * 0.15, -r * 0.05], [r * 1.18, -r * 0.12], [r * 1.5, r * 0.35], [r * 1.32, r * 0.88], [r * 0.38, r * 0.88], [r * 0.02, r * 0.42]], r * 0.35);
    paint(c, mz, Y.muzzle, { sd: 1.8, light: false });
    dot(c, r * 1.25, r * 0.32, 1.3, '#5a3a2a');
    dot(c, r * 0.95, r * 0.36, 1.1, '#5a3a2a');
    ring(c, r * 1.12, r * 0.66, r * 0.24, GOLD, 1.8);
    eyes(c, r * 0.12, -r * 0.3, { gap: r * 0.36, r: 1.5, brow: P.brow, shut: P.eyes === 'shut', look: P.look });
    if (P.mouth === 'open') mouth(c, r * 0.8, r * 0.72, 'open', r * 0.2);
    bullHorn(c, r, r * 0.42, false);
    // Steam from the nose, on the wind-up.
    if (k < -0.3) {
      const u = -k;
      for (const [dx, dy, s] of [[5, 1, 2.2], [9, -1.5, 2.8]]) circle(c, r * 1.5 + dx * u, r * 0.35 + dy * u, s * u, '#ffffff', { lw: 1.2, light: false, sd: 0.6 });
    }
  };
}

function hoof(c, x, y, near) {
  rrect(c, x - 3.6, y - 6, 10, 6.2, 2.2, near ? '#4a3a34' : '#3a2e2a', { lw: 2, light: false, sd: 1.2 });
  line(c, [[x + 2.4, y - 5.4], [x + 2.4, y]], '#2a201c', 1.1);
  fringe(c, [x - 3.6, y - 6.2], [x + 6, y - 6.2], 2, 2.4, Math.PI / 2, near ? Y.bullDark : shade(Y.bullDark, -0.14), 1.6);
}

// A bruiser's chest: wide at the shoulders, narrow at the waist, in a vest of the player color that
// is open down the front.
function bruiserVest(col) {
  return (c, J) => {
    const w = J.L.bodyW, h = J.L.bodyH;
    const torso = (b) => roundPath(b, [[-w * 0.36, 3, 4], [-w * 0.6, -h * 0.72, 7], [-w * 0.46, -h - 1.5, 6], [w * 0.52, -h - 1.5, 6], [w * 0.74, -h * 0.68, 7], [w * 0.42, 3, 4]]);
    paint(c, torso, col.main, { shade: col.dark, light: col.light, sd: 3.6 });
    const vee = (b) => polyPath(b, [[w * 0.02, -h - 3], [w * 0.54, -h - 3], [w * 0.3, -h * 0.4]]);
    clipped(c, torso, (k) => paint(k, vee, Y.bull, { shade: Y.bullDark, light: false, sd: 2, lw: 2.2 }));
    line(c, [[w * 0.14, -h * 0.82], [w * 0.3, -h * 0.66], [w * 0.44, -h * 0.82]], Y.bullDark, 1.2);
    paint(c, torso, null);
  };
}

function minotaurLook(col, k) {
  return {
    headR: 11, bodyW: 26, bodyH: 20, legLen: 12.5, legW: 8, armLen: 18, armW: 9.4,
    skin: Y.bull, hand: Y.bullDark, sleeve: Y.bull, trousers: Y.bullDark,
    head: bullHead(k), boot: hoof, body: bruiserVest(col),
    back: (c, J) => {
      // His arms hang off the ends of those shoulders, not the middle of his chest.
      const w = J.L.bodyW, h = J.L.bodyH;
      J.nearShoulder = [w * 0.38, -h + 6];
      J.farShoulder = [-w * 0.32, -h + 4.5];
    },
    overBody: (c, J) => {
      const w = J.L.bodyW, h = J.L.bodyH;
      // A champion's belt: he won it from a door.
      rrect(c, -w * 0.42, -h * 0.2, w * 0.88, 5.4, 2, '#4a3426', { lw: 1.8, light: false, sd: 1 });
      ellipse(c, w * 0.2, -h * 0.2 + 2.7, 5.8, 4.4, GOLD, { lw: 1.8, sd: 1.2, light: '#fff3b0', shade: Y.goldDeep });
      star(c, w * 0.2, -h * 0.2 + 2.7, 2.5, '#fff3b0', { lw: 1, light: false, shade: false });
      // The ball of string, tucked in at the back, so he never gets lost again.
      const [bx, by] = YARN(w, h);
      circle(c, bx, by, 4.6, Y.lavender, { lw: 1.8, sd: 1.2, light: Y.lilac, shade: Y.lavDark });
      line(c, [[bx - 3, by - 1.4], [bx + 2.6, by + 2.4]], Y.lavDeep, 1);
      line(c, [[bx - 2, by + 2.8], [bx + 3, by - 1.6]], Y.lavDeep, 1);
      line(c, [[bx - 3.4, by + 1], [bx + 1, by - 3.6]], Y.lavDeep, 1);
    },
  };
}

// Where the ball of string sits, in body space.
const YARN = (w, h) => [-w * 0.46, -h * 0.12];

const minotaur = {
  w: 120, h: 96,
  draw(ctx, p) {
    const t = p.t || 0, atk = p.anim === 'attack';
    const S = 1.24;
    let pose, k = 0;
    if (atk) {
      // Paws the ground and snorts, then head down and through the door. Then sees stars.
      k = strike(t);
      const go = Math.max(0, k), back = Math.max(0, -k);
      pose = { ...idlePose(0) };
      pose.x = go * 7.6 - back * 2;
      pose.lean = go * 0.42 - back * 0.14;
      pose.headTilt = 0.12 + go * 0.55 - back * 0.1;
      pose.nearFoot = [3.5 + go * 9 - back * 4, back > 0.3 ? -2.2 * Math.abs(Math.sin(t * 40)) : 0];
      pose.farFoot = [-4 - go * 3, 0];
      pose.nearHand = [lerp(14, 4, go) - back * 3, lerp(-3, 2, go)];
      pose.farHand = [lerp(-11, -14, go) - back * 2, lerp(-3, 0, go)];
      pose.brow = 1;
      pose.mouth = go > 0.3 ? 'open' : 'none';
      pose.eyes = go > 0.6 ? 'shut' : 'open';
    } else if (p.anim === 'walk') {
      // A swagger: big steps, fists swinging.
      pose = walkPose(t, { stride: 7, lift: 4, bounce: 1.8, lean: 0.12 });
      pose.nearHand = [13 - pose._s * 4, -5];
      pose.farHand = [-10 + pose._s * 4, -4];
      pose.headTilt = 0.12;
      pose.brow = 1;
    } else {
      pose = idlePose(t);
      pose.nearHand = [14, -3 - wave(t) * 0.6]; pose.farHand = [-11, -3];
      pose.nearFoot = [5, 0]; pose.farFoot = [-4.5, 0];
      pose.headTilt = 0.1;
      pose.brow = 0.6;
    }
    if (pose.mouth !== 'open') pose.mouth = 'none';
    pose.headY = -3;
    const look = minotaurLook(p.color, k);
    // The loose end of the string, hanging down behind him to a little curl on the ground.
    const hip = [pose.x || 0, -look.legLen + (pose.bob || 0)];
    const b = turn(YARN(look.bodyW, look.bodyH), [0, 0], pose.lean || 0);
    const ball = [(hip[0] + b[0]) * S, (hip[1] + b[1]) * S];
    const sw = atk ? -Math.max(0, k) * 4 : p.anim === 'walk' ? Math.sin(t * TAU) * 1.5 : 0;
    line(ctx, [ball, [ball[0] - 3 + sw * 0.3, ball[1] + 8], [ball[0] + sw * 0.6, ball[1] + 14], [ball[0] - 4 + sw, -3], [ball[0] - 9 + sw, -0.5], [ball[0] - 12 + sw, -3.5], [ball[0] - 9 + sw, -5]], Y.lavDark, 2, { smooth: true });
    let J = null;
    at(ctx, 0, 0, 0, (c) => { J = folk(c, look, pose); }, S);
    // Stars, after the door.
    if (atk && t > 0.55 && t < 0.97 && J) {
      const hd = fromBody(J, [J.head[0] - 2, J.head[1] - 17], S);
      const u = (t - 0.55) / 0.42;
      for (let i = 0; i < 3; i++) {
        const a = u * TAU * 1.2 + (i / 3) * TAU;
        star(ctx, hd[0] + Math.cos(a) * 13, hd[1] + Math.sin(a) * 4, 4.4, '#ffe066', { lw: 1.6, light: false, sd: 1 });
      }
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// Cyclops (catapult): a one-eyed giant sitting down, with a sled of boulders and a monocle
// ---------------------------------------------------------------------------------------------------

function boulderSled(ctx, x, rockY) {
  beam(ctx, x - 18, -4, x + 18, -4, 4, WOOD, { grain: true });
  limb(ctx, [[x - 21, -9], [x - 20, -2], [x + 18, -1.5], [x + 22, -5]], 2.2, DARKWOOD, { smooth: true });
  rock(ctx, x - 9, -12 + rockY, 7, Y.boulder, 2);
  rock(ctx, x + 7, -11 + rockY, 6.5, shade(Y.boulder, -0.06), 5);
  rock(ctx, x - 1, -21 + rockY * 1.4, 6.5, shade(Y.boulder, 0.06), 8);
}

function cyclopsHead(ctx, x, y, o) {
  const r = 15.5;
  ellipse(ctx, x - r * 0.88, y + 2, 3.6, 5, Y.giant, { lw: 2, light: false, sd: 1 });
  ellipse(ctx, x, y, r, r * 0.96, Y.giant, { shade: Y.giantDark, sd: 3.4, ld: 1.6 });
  // One curl of hair on top, kept very neat.
  limb(ctx, [[x - 2, y - r + 1], [x - 4, y - r - 3], [x + 0.5, y - r - 4.4], [x + 2.5, y - r - 1.8]], 2.2, '#6b4226', { smooth: true, lw: 1.8 });
  ellipse(ctx, x + 2, y + 7, 3, 2.2, alpha('#ff6f6f', 0.4), { outline: false, light: false, shade: false });
  ellipse(ctx, x + 14.5, y + 5.5, 2.6, 2.2, Y.giant, { lw: 1.6, light: false, sd: 0.8, shade: Y.giantDark });
  // The eye. Big, lilac, and helped by a monocle.
  const ex = x + 6, ey = y - 2;
  const white = (b) => ellipsePath(b, ex, ey, 6.4, 7);
  paint(ctx, white, '#fffdf5', { shade: false, light: false, lw: 2 });
  clipped(ctx, white, (c) => {
    circle(c, ex + 1.6, ey + 0.8, 3.8, Y.iris, { outline: false, light: false, shade: false });
    dot(c, ex + 2, ey + 1, 1.9, OUTLINE);
    dot(c, ex + 0.6, ey - 0.8, 1, '#ffffff');
    if (o.squint) { c.fillStyle = Y.giant; c.fillRect(ex - 8, ey - 10, 16, 9.5); }
  });
  paint(ctx, white, null, { lw: 2 });
  if (o.squint) line(ctx, [[ex - 6.2, ey - 0.6], [ex + 6.2, ey - 0.2]], OUTLINE, 1.5);
  ring(ctx, ex, ey, 9, GOLD, 2.2);
  line(ctx, [[ex - 3, ey + 8.6], [ex - 7, ey + 15], [ex - 4, y + r + 2]], GOLD, 1, { smooth: true });
  // One brow, doing the work of two.
  const by = o.squint ? ey - 7.5 : o.wide ? ey - 11.5 : ey - 10;
  limb(ctx, [[ex - 7, by + (o.squint ? -1 : 0)], [ex + 6, by + (o.squint ? 2 : 0)]], 3, '#6b4226', { lw: 1.6 });
  // The mouth: a big grin, or a tongue out while he aims.
  if (o.squint) {
    line(ctx, [[x + 3, y + 9.5], [x + 10, y + 9]], OUTLINE, 1.4);
    ellipse(ctx, x + 9.5, y + 11, 2, 2.4, '#ef7d86', { lw: 1.3, light: false, shade: false });
  } else {
    mouth(ctx, x + 7, y + 9.5, o.wide ? 'open' : 'grin', 3.6);
  }
}

const cyclops = {
  w: 120, h: 96,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, atk = p.anim === 'attack', walk = p.anim === 'walk';
    // The far arm does the throwing, so the rock goes up behind his head and the face stays clear.
    const REST = [-24, -14], PILE = [-38, -28], UP = [-23, -70], OUT = [36, -62], FOLLOW = [30, -40];
    let hand = REST, holding = false, lean = 0, squint = false, wide = false, bob = 0, pebble = 0;
    let near = [27, -27], nearFoot = [35, -3], farFoot = [26, -3];
    if (atk) {
      if (t < 0.1) hand = REST;
      else if (t < 0.24) { const u = ease((t - 0.1) / 0.14); hand = mixPt(REST, PILE, u); lean = -0.05 * u; holding = u > 0.85; }
      else if (t < 0.4) { const u = ease((t - 0.24) / 0.16); hand = mixPt(PILE, UP, u); lean = lerp(-0.05, -0.12, u); holding = true; squint = u > 0.4; }
      else if (t < 0.5) { const u = easeIn((t - 0.4) / 0.1); hand = mixPt(UP, OUT, u); lean = lerp(-0.12, 0.12, u); holding = u < 0.6; squint = u < 0.5; }
      else if (t < 0.64) { const u = ease((t - 0.5) / 0.14); hand = mixPt(OUT, FOLLOW, u); lean = 0.14; wide = true; }
      else { const u = ease((t - 0.64) / 0.36); hand = mixPt(FOLLOW, REST, u); lean = lerp(0.14, 0, u); wide = u < 0.5; }
      // The near hand braces on his knee, then holds a thumb out at arm's length to aim.
      near = squint ? [35, -60] : [35, -21];
    } else if (walk) {
      // A bottom shuffle: heave, scoot, heave, scoot.
      const s = Math.sin(t * TAU), c2 = Math.cos(t * TAU);
      bob = -Math.abs(Math.sin(t * TAU * 2)) * 4;
      nearFoot = [35 + s * 3, -3 - Math.max(0, c2) * 4];
      farFoot = [26 - s * 3, -3 - Math.max(0, -c2) * 4];
      hand = [-22 + s * 3, -8];
      near = [16 - s * 3, -9];
      lean = 0.06;
    } else {
      // Tossing a pebble, waiting for something to throw a bigger one at.
      pebble = 4 + wave(t) * 4;
      near = [36, -21];
    }
    const hip = [-4, -10 + bob];
    const tilt = (pt) => turn([pt[0], pt[1] + bob], hip, lean);

    // The sled of boulders behind him, tied to his belt.
    const loaded = !atk || t < 0.2 || t > 0.8;
    boulderSled(ctx, -35, walk ? -Math.abs(Math.sin(t * TAU * 2)) : 0);
    if (!loaded) rock(ctx, -36, -21, 5, Y.boulder, 11);
    line(ctx, [tilt([-20, -14]), [-24, -6], [-21, -9]], ROPE, 1.4, { smooth: true });

    // The far arm and whatever it holds: behind him while he winds up, across the front of him once
    // he lets go. Then the far leg.
    const fsh = tilt([-12, -42]), thrown = atk && t >= 0.44 && t < 0.8;
    const farArm = () => {
      if (holding) rock(ctx, hand[0] - 2, hand[1] - 4, 7.5, Y.boulder, 13);
      limb(ctx, [fsh, elbowAt(fsh, hand, 21, 21, hand[1] < fsh[1] - 10 ? 1 : -1), hand], 9.5, thrown ? Y.giant : Y.giantDark, { light: thrown });
      circle(ctx, hand[0], hand[1], 5.4, thrown ? Y.giant : Y.giantDark, { light: false, sd: 1.2, shade: Y.giantDark });
      // The boulder, just leaving his fingertips.
      if (atk && t >= 0.46 && t < 0.56) rock(ctx, hand[0] + 9, hand[1] - 4, 7.5, Y.boulder, 13);
    };
    if (!thrown) farArm();
    const farKnee = [16, -19 + bob * 0.5];
    limb(ctx, [[hip[0] + 2, hip[1] - 2], farKnee, [farFoot[0] - 3, farFoot[1] - 3]], 11, Y.giantDark);
    ellipse(ctx, farFoot[0], farFoot[1] - 1, 7, 4, shade(Y.giantDark, -0.06), { lw: 2, light: false, sd: 1 });

    // Torso and head, leaning together.
    at(ctx, hip[0], hip[1], lean, (c) => {
      c.translate(-hip[0], -hip[1]);
      const b = bob;
      const torso = (k) => roundPath(k, [[-21, -1 + b], [-20, -34 + b], [-9, -46 + b], [10, -46 + b], [19, -32 + b], [19, -1 + b]], 11);
      paint(c, torso, Y.giant, { shade: Y.giantDark, sd: 4 });
      const toga = (k) => { k.moveTo(-26, -32 + b); k.lineTo(6, -50 + b); k.lineTo(28, -34 + b); k.lineTo(28, 4 + b); k.lineTo(-26, 4 + b); k.closePath(); };
      clipped(c, torso, (k) => {
        paint(k, toga, col.main, { shade: col.dark, light: col.light, sd: 4, outline: false });
        line(k, [[-26, -32 + b], [6, -50 + b]], GOLD, 2.4);
      });
      paint(c, torso, null);
      circle(c, 6, -47 + b, 3, GOLD, { lw: 1.6, sd: 0.8 });
      line(c, [[-20, -13 + b], [19, -12 + b]], ROPE, 2.6);
    });
    if (thrown) farArm();
    at(ctx, hip[0], hip[1], lean, (c) => { c.translate(-hip[0], -hip[1]); cyclopsHead(c, 4, -59 + bob, { squint, wide }); });

    // Near leg, with a sandal.
    const knee = [24, -21 + bob * 0.5];
    limb(ctx, [[hip[0] + 8, hip[1]], knee, [nearFoot[0] - 3, nearFoot[1] - 3]], 12, Y.giant, { light: true });
    ellipse(ctx, nearFoot[0], nearFoot[1] - 1, 7.5, 4.4, Y.giant, { shade: Y.giantDark, lw: 2, light: false, sd: 1.2 });
    rrect(ctx, nearFoot[0] - 7, nearFoot[1] - 2, 14, 3, 1.2, '#8a5a34', { lw: 1.6, light: false, shade: false });

    // Near arm: over his knee, tossing a pebble, or a thumb held out to aim with.
    const sh = tilt([9, -42]);
    limb(ctx, [sh, elbowAt(sh, near, 18, 18, 1), near], 10, Y.giant, { light: true });
    circle(ctx, near[0], near[1], 5.6, Y.giant, { shade: Y.giantDark, sd: 1.4, ld: 0.8 });
    if (squint) {
      // A thumb up, to measure the castle by. Curled fingers in front.
      for (const dy of [-1.6, 1.6]) line(ctx, [[near[0] + 2.4, near[1] + dy], [near[0] + 5, near[1] + dy]], Y.giantDark, 1.2);
      limb(ctx, [[near[0] - 1, near[1] - 3.5], [near[0] - 2.6, near[1] - 9]], 5, Y.giant, { lw: 2 });
    }
    if (pebble) rock(ctx, near[0] + 1, near[1] - 6 - pebble, 2.8, Y.boulder, 4);
  },
};

// ---------------------------------------------------------------------------------------------------
// Phoenix (special): a small, smug fire bird in sunglasses. Flaps in place, spits fire.
// ---------------------------------------------------------------------------------------------------

function plume(c, pts, w, fill, tip) {
  limb(c, pts, w, fill, { smooth: true, light: Y.fireLight });
  const e = pts[pts.length - 1], d = pts[pts.length - 2];
  const a = Math.atan2(e[1] - d[1], e[0] - d[0]);
  // A flame for a tip, licking on past the end and curling up.
  flameTongue(c, e[0] + Math.cos(a) * 1.5, e[1] + Math.sin(a) * 1.5, w * 2.2, w * 1.3, a + Math.PI / 2, tip, Y.firePale, 1.8, true);
}

function phoenixBody(c, col, o) {
  const a = lerp(-0.4, -2.1, o.beat);
  // The tail: three plumes of fire, tied together with a band in the player color, white edged.
  plume(c, [[-8, 2], [-18, 6], [-28, 12], [-34, 20]], 5, Y.fireDeep, Y.fireLight);
  plume(c, [[-8, 0], [-20, 1], [-31, 4], [-38, 9]], 5.6, Y.fire, Y.fireLight);
  plume(c, [[-8, -2], [-18, -5], [-28, -5], [-34, -1]], 5, Y.fireDeep, Y.firePale);
  rpoly(c, [[-31, -9.6], [-21.6, -9], [-20.6, 16.4], [-30, 17.6]], 1.6, Y.cloud, { light: false, shade: Y.cloudShade, sd: 1, lw: 2.2 });
  rpoly(c, [[-28.8, -9.2], [-23.6, -8.8], [-22.8, 16], [-27.8, 17]], 1, col.main, { shade: col.dark, light: col.light, sd: 1.4, lw: 1.2 });
  featherWing(c, -3, -5, 23, a - 0.2, shade(Y.fire, -0.16), { tip: Y.fireDeep, covert: shade(Y.fireLight, -0.15), feathers: 4, flames: 2, flameFill: shade(Y.fireLight, -0.12) });
  // Legs, tucked up as it flies.
  for (const [x, dx] of [[-2, 0], [3, 1.5]]) {
    limb(c, [[x, 7], [x + dx, 15]], 1.8, Y.talon, { lw: 1.6 });
    line(c, [[x + dx - 2, 16.5], [x + dx, 15], [x + dx + 2.4, 16.6]], Y.talon, 1.5);
  }
  const body = (b) => ellipsePath(b, 0, 0, 13, 10.5, -0.2);
  paint(c, body, Y.fire, { shade: Y.fireDeep, light: Y.fireLight, sd: 3 });
  clipped(c, body, (k) => { k.beginPath(); ellipsePath(k, 7, 7, 7, 5.5); k.fillStyle = Y.fireLight; k.fill(); });
  paint(c, body, null);
  // The head, the flame on top of it, and the sunglasses.
  const hx = 11 + o.head * 2, hy = -11 - o.head;
  for (const [dx, dy, s, rot] of [[-5, -4, 1, -0.95], [-2, -6, 1.25, -0.45], [2, -6.5, 0.95, -0.05]]) {
    flameTongue(c, hx + dx, hy + dy, 10 * s, 6 * s, rot + o.flick * 0.18, Y.fireLight, Y.firePale);
  }
  circle(c, hx, hy, 7.6, Y.fire, { shade: Y.fireDeep, light: Y.fireLight, sd: 2 });
  // A big neckerchief, in the player color with a white edge, knotted round the back.
  soft(c, [[hx - 12, hy + 3], [hx - 19, hy - 1], [hx - 18, hy + 8]], col.dark, { lw: 1.8, light: false, shade: false });
  const kerchief = (b) => roundPath(b, [[hx - 14, hy + 1.5, 2], [hx + 11, hy + 5, 2], [hx + 4, hy + 27, 3], [hx - 8, hy + 17, 3]]);
  paint(c, kerchief, col.main, { shade: col.dark, light: col.light, sd: 3 });
  clipped(c, kerchief, (k) => { k.beginPath(); kerchief(k); k.lineWidth = 5; k.strokeStyle = Y.cloud; k.stroke(); });
  paint(c, kerchief, null);
  // The beak, open when it spits.
  const bx = hx + 6.5, by = hy + 0.5;
  if (o.open) {
    poly(c, [[bx - 1, by + 1], [bx + 6, by + 4.5], [bx, by + 4]], Y.goldDeep, { lw: 1.6, light: false, shade: false });
    poly(c, [[bx - 1, by - 2.5], [bx + 6.5, by - 0.8], [bx + 4.5, by + 1.4], [bx - 0.5, by + 1]], Y.beak, { lw: 1.6, light: false, sd: 0.8 });
  } else {
    poly(c, [[bx - 1, by - 2.5], [bx + 6.5, by], [bx + 4.6, by + 2.6], [bx - 0.6, by + 2.4]], Y.beak, { lw: 1.6, light: false, sd: 0.8 });
  }
  // Sunglasses. Of course it wears sunglasses. And one eyebrow up over them.
  line(c, [[hx - 6, hy - 2.6], [hx, hy - 3]], Y.shades, 1.8);
  const lens = (b) => roundPath(b, [[hx - 1, hy - 6, 2], [hx + 8.4, hy - 5.4, 2], [hx + 7.4, hy + 1.2, 3], [hx + 0.2, hy + 0.8, 3]]);
  paint(c, lens, Y.shades, { lw: 1.8, light: false, shade: false });
  line(c, [[hx + 1.6, hy - 4.4], [hx + 3.6, hy - 1]], alpha('#ffffff', 0.75), 1.3);
  line(c, [[hx + 4.6, hy - 4.6], [hx + 5.6, hy - 2.8]], alpha('#ffffff', 0.75), 1);
  line(c, [[hx + 1, hy - 8.6 - o.smug], [hx + 7, hy - 7.4]], OUTLINE, 1.5);
  featherWing(c, -1, -3, 25, a, Y.fire, { tip: Y.fireDeep, covert: Y.fireLight, feathers: 4, flames: 2 });
}

const phoenix = {
  w: 112, h: 86,
  draw(ctx, p) {
    const t = p.t || 0, atk = p.anim === 'attack', walk = p.anim === 'walk';
    let beat, bob, tilt = 0, x = 0, head = 0, open = false, smug = 1;
    if (atk) {
      const k = strike(t);
      beat = k < 0 ? 0.5 + k * 0.5 : 0.5 + k * 0.5;
      tilt = k < 0 ? k * 0.22 : k * 0.16;
      x = k < 0 ? k * 3 : k * 2;
      head = k < 0 ? k : k * 0.6;
      bob = k < 0 ? -k * 1.5 : 0;
      open = t >= 0.46 && t < 0.78;
      smug = k > 0 ? 0 : 1.5;
    } else if (walk) {
      beat = 0.5 + 0.5 * wave(t, 2);
      bob = -wave(t, 2) * 1.8;
      tilt = 0.14;
    } else {
      beat = 0.5 + 0.5 * wave(t);
      bob = -wave(t) * 2;
      smug = 1.6;
    }
    at(ctx, x, -41 + bob, tilt, (c) => {
      phoenixBody(c, p.color, { beat, head, open, smug, flick: walk ? wave(t, 2) : wave(t) });
      if (atk && t >= 0.5 && t < 0.86) {
        const u = (t - 0.5) / 0.36;
        fireJet(c, 21, -10, 28 * (1 - Math.max(0, u - 0.5) * 1.7), 13, t * 3);
      }
    });
  },
};

// ---------------------------------------------------------------------------------------------------
// Griffin (special): eagle in front, lion behind, flying goggles on, and a blanket to sit on
// ---------------------------------------------------------------------------------------------------

// An eagle's leg: feathered trousers at the top, a scaly shin, and a big three-toed foot that
// opens wide to grab.
function talon(c, hip, foot, open, far) {
  const f = far ? (k) => shade(k, -0.16) : (k) => k;
  limb(c, [hip, foot], 3.8, f(Y.talon), { lw: 2 });
  const a = Math.atan2(foot[1] - hip[1], foot[0] - hip[0]);
  for (const d of [-1, 0, 1]) {
    const ta = a + d * lerp(0.45, 0.85, open), len = lerp(4.5, 6.5, open);
    const k1 = [foot[0] + Math.cos(ta) * len * 0.55, foot[1] + Math.sin(ta) * len * 0.55], k2 = [foot[0] + Math.cos(ta + 0.5 * (1 - open)) * len, foot[1] + Math.sin(ta + 0.5 * (1 - open)) * len];
    limb(c, [foot, k1, k2], 2.4, f(Y.talon), { lw: 1.8 });
    dot(c, k2[0], k2[1], 1.3, OUTLINE);
  }
  const m = mixPt(hip, foot, 0.42);
  soft(c, [[hip[0] - 4.5, hip[1] - 1], [hip[0] + 4.5, hip[1] - 1], [m[0] + 4, m[1]], [m[0] + 1.5, m[1] + 2.5], [m[0] - 1, m[1] + 1], [m[0] - 3.5, m[1] + 2.5], [m[0] - 4.5, m[1]]], f(Y.eagleLight), { lw: 1.8, sd: 1, light: false });
}

function griffinBody(c, col, o) {
  const k = o.k;
  beatingWing(c, 4, -54, 34, o.beat, shade(Y.eagle, -0.18), { feathers: 6, covert: shade(Y.eagleLight, -0.16), turn: -0.25 });
  // The lion's tail, swishing behind.
  limb(c, [[-24, -44], [-34, -42 + o.swish * 2], [-42, -48 + o.swish * 3], [-44, -56 + o.swish * 4]], 3.6, Y.lion, { smooth: true });
  soft(c, [[-44, -54 + o.swish * 4], [-49, -60 + o.swish * 4], [-44, -64 + o.swish * 4], [-40, -58 + o.swish * 4]], Y.lionDark, { lw: 2, light: false, sd: 1 });
  // Far legs: a lion's at the back, an eagle's in front.
  limb(c, [[-16, -38], [-21, -28], [-17, -21]], 6, shade(Y.lion, -0.16));
  ellipse(c, -16, -20, 4.2, 2.8, shade(Y.lion, -0.2), { lw: 2, light: false, sd: 1 });
  const open = clamp(k * 1.4);
  talon(c, [10, -38], [lerp(13, 28, Math.max(0, k)) - 2, lerp(-26, -33, Math.max(0, k))], open * 0.8, true);
  // The body: lion behind, feathers in front.
  const body = (b) => roundPath(b, [[-28, -50], [-6, -56], [14, -58], [22, -46], [12, -34], [-24, -34]], 10);
  paint(c, body, Y.lion, { shade: Y.lionDark, sd: 3 });
  clipped(c, body, (kk) => {
    kk.beginPath(); ellipsePath(kk, 14, -46, 15, 15); kk.fillStyle = Y.eagleLight; kk.fill();
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      kk.beginPath(); kk.arc(6 + i * 5 + (j % 2) * 2.5, -52 + j * 5, 2.4, 0.2, Math.PI - 0.2);
      kk.lineWidth = even(kk, 1); kk.strokeStyle = shade(Y.eagleLight, -0.3); kk.stroke();
    }
  });
  paint(c, body, null);
  // A blanket in the player color, for whoever is brave enough.
  const blanket = (b) => roundPath(b, [[-18, -55, 2], [4, -58, 2], [5, -40, 3], [-17, -38, 3]]);
  paint(c, blanket, col.main, { shade: col.dark, light: col.light, sd: 2.6 });
  line(c, [[-16, -42], [4, -44]], GOLD, 1.6);
  for (const x of [-14, -7, 0]) circle(c, x, -38.5 - x * 0.06, 1.4, GOLD, { lw: 1, light: false, shade: false });
  // The neck, white, with a cream bib of scalloped feathers down the front.
  limb(c, [[11, -50], [17, -58]], 13, Y.eagleHead);
  const scallops = (b, move) => {
    if (move) b.moveTo(21, -60);
    b.quadraticCurveTo(25.5, -52, 22.5, -43);
    for (let i = 0; i < 4; i++) {
      const x0 = lerp(22.5, 7, i / 4), x1 = lerp(22.5, 7, (i + 1) / 4), y0 = lerp(-43, -45, i / 4), y1 = lerp(-43, -45, (i + 1) / 4);
      b.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + 4.5, x1, y1);
    }
  };
  paint(c, (b) => { b.moveTo(8, -56); b.lineTo(21, -60); scallops(b, false); b.closePath(); }, Y.cream, { outline: false, light: false, shade: Y.creamShade, sd: 1.6 });
  paint(c, (b) => scallops(b, true), null, { lw: 2 });
  const hx = 21, hy = -62;
  for (const [dx, dy] of [[-8, -3], [-9, 1], [-7, 4]]) poly(c, [[hx - 3, hy + dy - 2], [hx + dx, hy + dy + 1], [hx - 3, hy + dy + 2.5]], Y.eagleHead, { lw: 1.6, light: false, shade: false });
  circle(c, hx, hy, 9, Y.eagleHead, { shade: '#ddd6e6', sd: 2 });
  const beakOpen = o.open;
  if (beakOpen) poly(c, [[hx + 5, hy + 1.5], [hx + 12, hy + 5], [hx + 5, hy + 4.5]], Y.goldDeep, { lw: 1.6, light: false, shade: false });
  paint(c, (b) => { b.moveTo(hx + 4.5, hy - 3.5); b.quadraticCurveTo(hx + 12, hy - 4, hx + 13.5, hy + 2); b.quadraticCurveTo(hx + 12.5, hy + 4.5, hx + 10.5, hy + 3); b.quadraticCurveTo(hx + 8, hy + 1.5, hx + 4.5, hy + 2); b.closePath(); }, Y.beak, { lw: 1.8, sd: 1, light: false });
  // Flying goggles. Safety first.
  line(c, [[hx - 7.5, hy - 1], [hx + 0.5, hy - 2.6]], Y.strap, 2.2);
  circle(c, hx + 3, hy - 2.4, 3.7, Y.lens, { lw: 2, shade: false, light: '#ffffff', ld: 1 });
  dot(c, hx + 3.6, hy - 2, 1.3, OUTLINE);
  line(c, [[hx + 0.5, hy - 7.5 + (o.k < 0 ? 1 : 0)], [hx + 6.5, hy - 6]], OUTLINE, 1.6);
  // Near legs.
  limb(c, [[-10, -38], [-13, -28], [-8, -21]], 6.2, Y.lion);
  ellipse(c, -7, -20, 4.4, 2.9, Y.lion, { lw: 2, light: false, sd: 1 });
  talon(c, [13, -38], [lerp(17, 33, Math.max(0, k)), lerp(-25, -35, Math.max(0, k))], open, false);
  beatingWing(c, 2, -52, 36, o.beat, Y.eagle, { feathers: 6, covert: Y.eagleLight });
  // A flying scarf in the player color, to go with the goggles. Its ends stream up and back in the
  // wind, wavy, with a fringe.
  const fl = o.flutter;
  for (const [dy, w, ph] of [[-1, 5.5, 0], [3, 4.6, 0.4]]) {
    const wv = (i) => Math.sin(fl + ph + i * 1.4) * (1 + i * 0.7);
    const pts = [[8, -55 + dy], [0, -61 + dy + wv(1)], [-9, -65 + dy + wv(2)], [-18, -66 + dy + wv(3)]];
    limb(c, pts, w, ph ? col.dark : col.main, { smooth: true, lw: 2 });
    const e = pts[3];
    for (const d of [-1.5, 0, 1.5]) line(c, [[e[0] - 1, e[1] + d], [e[0] - 4.5, e[1] + d * 1.3]], ph ? col.dark : col.main, 1.3);
  }
  rpoly(c, [[6, -58], [19, -55], [18, -47], [7, -49]], 3, col.main, { shade: col.dark, light: col.light, sd: 1.8, lw: 2.2 });
}

const griffin = {
  w: 124, h: 104,
  draw(ctx, p) {
    const t = p.t || 0, atk = p.anim === 'attack', walk = p.anim === 'walk';
    let beat, bob, pitch = 0, x = 0, k = 0, swish;
    if (atk) {
      k = strike(t);
      beat = k < 0 ? 0.5 + k * 0.5 : 0.5 + k * 0.5;
      pitch = k < 0 ? k * 0.18 : k * 0.12;
      x = k < 0 ? k * 3 : k * 9;
      bob = 0;
      swish = k;
    } else if (walk) {
      beat = 0.5 + 0.5 * wave(t, 2);
      bob = -wave(t, 2) * 2;
      pitch = 0.08;
      swish = Math.sin(t * TAU);
    } else {
      beat = 0.5 + 0.5 * wave(t);
      bob = -wave(t) * 2.4;
      swish = wave(t) * 0.6;
    }
    // A shadow on the ground, a little smaller when it is higher up.
    shadowUnder(ctx, x + 2, 0, 24 + bob * 0.6, 4);
    at(ctx, x, bob, 0, (c) => {
      at(c, 0, -44, pitch, (cc) => { cc.translate(0, 44); griffinBody(cc, p.color, { beat, k, open: atk && k > 0.3, swish, flutter: t * TAU * (walk ? 2 : 1) }); });
    });
  },
};

// ---------------------------------------------------------------------------------------------------
// Baby Dragon (special): round, wobbly, in a bib. Breathes a little fire and is surprised every time.
// ---------------------------------------------------------------------------------------------------

function babyDragonBody(c, col, o) {
  const { s, cN, surprised, inhale } = o;
  // Tail, with a spade on the end.
  const tw = o.wag;
  limb(c, [[-10, -12], [-22, -8], [-31, -10 + tw], [-35, -18 + tw * 1.5]], 7, Y.dragon, { smooth: true });
  at(c, -35, -18 + tw * 1.5, -0.46 + tw * 0.05, (k2) => paint(k2, (b) => { b.moveTo(0, 2); b.quadraticCurveTo(-7, -1, -4.5, -5.5); b.quadraticCurveTo(-2, -8, 0, -11); b.quadraticCurveTo(2, -8, 4.5, -5.5); b.quadraticCurveTo(7, -1, 0, 2); b.closePath(); }, Y.spike, { lw: 2, sd: 1, light: false }));
  // Far leg and far wing.
  limb(c, [[-5, -10], [-5 - s * 4, -2 - Math.max(0, -cN) * 3]], 6.5, Y.dragonDark);
  ellipse(c, -4 - s * 4, -1.5 - Math.max(0, -cN) * 3, 4.4, 2.6, Y.dragonDark, { lw: 2, light: false, sd: 1 });
  batWing(c, -9, -33, 16, -0.6 + o.flap * 0.5, shade(Y.dragonWing, -0.1), Y.lavDark, { lw: 2, ribs: 2 });
  // The round body, a pale belly, and the bib.
  const body = (b) => ellipsePath(b, -1, -21, 15.5, 17);
  paint(c, body, Y.dragon, { shade: Y.dragonDark, sd: 3.4 });
  clipped(c, body, (kk) => {
    // Lilac spots, like a very gentle leopard.
    for (const [x, y, r] of [[-12, -26, 3], [-7, -33, 2.3], [-13, -15, 2.4], [-5, -9, 1.8]]) { kk.beginPath(); ellipsePath(kk, x, y, r, r * 0.8); kk.fillStyle = Y.dragonSpot; kk.fill(); }
    kk.beginPath(); ellipsePath(kk, 6, -17, 9.5, 13); kk.fillStyle = Y.belly; kk.fill();
    for (let y = -26; y < -4; y += 5) line(kk, [[0, y], [15, y + 1]], shade(Y.belly, -0.12), 1);
  });
  paint(c, body, null);
  const bib = (b) => { b.moveTo(-3, -34); b.lineTo(15, -34); b.quadraticCurveTo(18, -15, 6, -12.5); b.quadraticCurveTo(-5, -15, -3, -34); b.closePath(); };
  paint(c, bib, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
  clipped(c, bib, (kk) => { kk.beginPath(); kk.moveTo(-6, -15); kk.quadraticCurveTo(6, -11, 20, -16); kk.lineWidth = even(kk, 2.4); kk.strokeStyle = '#fffdf5'; kk.stroke(); });
  paint(c, bib, null);
  // A little flame stitched on, so everyone knows whose bib it is.
  paint(c, (b) => { b.moveTo(4, -19); b.quadraticCurveTo(1, -22, 5, -27); b.quadraticCurveTo(5, -24, 8, -23); b.quadraticCurveTo(9, -20, 6, -19); b.closePath(); }, GOLD, { lw: 1.2, light: false, shade: false });
  // Head.
  const hx = 8, hy = -44;
  for (const [x, y, a] of [[-4, -8, -0.9], [-8, -2, -1.4], [-9, 4, -1.9]]) at(c, hx + x, hy + y, a, (kk) => poly(kk, [[-2.5, 1], [0, -4.5], [2.5, 1]], Y.spike, { lw: 1.6, light: false, shade: false }));
  circle(c, hx, hy, 12.5, Y.dragon, { shade: Y.dragonDark, sd: 3 });
  for (const [x, y, r] of [[-6, -6, 2.4], [-8, 1, 1.7]]) ellipse(c, hx + x, hy + y, r, r * 0.8, Y.dragonSpot, { outline: false, light: false, shade: false });
  for (const [x, y, a] of [[-2, -11, -0.25], [5, -12, 0.15]]) at(c, hx + x, hy + y, a, (kk) => rpoly(kk, [[-2.4, 1.5], [0, -5], [2.4, 1.5]], 1, Y.spike, { lw: 1.6, light: false, sd: 0.8 }));
  ellipse(c, hx + 10, hy + 3, 7.5, 6, Y.dragon, { shade: Y.dragonDark, sd: 1.6, ld: 1 });
  dot(c, hx + 15, hy + 1, 1, '#6b4a3a');
  dot(c, hx + 12.5, hy + 0.5, 0.9, '#6b4a3a');
  if (inhale) circle(c, hx + 8, hy + 6, 4.6, shade(Y.dragon, 0.2), { lw: 1.6, light: false, sd: 1 });
  ellipse(c, hx + 4, hy + 5, 2.6, 1.6, alpha('#ff6f6f', 0.45), { outline: false, light: false, shade: false });
  if (surprised) {
    for (const [x, r] of [[hx + 1.5, 3.6], [hx + 8, 2.8]]) {
      circle(c, x, hy - 3, r, '#fffdf5', { lw: 1.6, light: false, shade: false });
      dot(c, x + 0.6, hy - 3, r * 0.38, OUTLINE);
    }
    line(c, [[hx - 1.5, hy - 9.5], [hx + 3.5, hy - 10.5]], OUTLINE, 1.4);
    line(c, [[hx + 6.5, hy - 10], [hx + 10, hy - 9.5]], OUTLINE, 1.4);
    mouth(c, hx + 11, hy + 6.5, 'o', 2.6);
  } else {
    eyes(c, hx + 4.5, hy - 3, { gap: 6, r: 2.2, shut: inhale, happy: o.happy });
    if (!inhale) mouth(c, hx + 11, hy + 6, 'smile', 2.4);
  }
  // Near wing, near leg, a tiny near arm.
  batWing(c, -7, -31, 17, -0.45 + o.flap * 0.6, Y.dragonWing, Y.lavDark, { lw: 2, ribs: 2 });
  limb(c, [[4, -10], [4 + s * 4, -2 - Math.max(0, cN) * 3]], 7, Y.dragon);
  ellipse(c, 5.5 + s * 4, -1.6 - Math.max(0, cN) * 3, 4.8, 2.8, Y.dragon, { lw: 2, light: false, sd: 1 });
  for (let i = 0; i < 3; i++) dot(c, 8.5 + s * 4 + i * 0.1, -2.6 + i * 1.2 - Math.max(0, cN) * 3, 0.7, Y.belly);
  const arm = o.arm;
  limb(c, [[6, -26], arm], 4.2, Y.dragon);
  circle(c, arm[0], arm[1], 2.6, Y.dragon, { lw: 1.8, light: false, shade: false });
}

const babyDragon = {
  w: 96, h: 82,
  draw(ctx, p) {
    const t = p.t || 0, atk = p.anim === 'attack', walk = p.anim === 'walk';
    let rot = 0, bob = 0, s = 0, cN = 0, k = 0, surprised = false, inhale = false, flap = 0, lean = 0, wag = 0, happy = false;
    let arm = [13, -20];
    if (walk) {
      // A toddler's waddle: lean onto one foot, then the other.
      const a = t * TAU;
      s = Math.sin(a); cN = Math.cos(a);
      rot = Math.sin(a) * 0.1;
      bob = -Math.abs(Math.sin(a)) * 1.6;
      flap = wave(t, 2);
      wag = Math.sin(a) * 2;
      arm = [13 + s * 2, -21];
    } else if (atk) {
      k = strike(t);
      inhale = k < -0.3;
      surprised = t >= 0.5 && t < 0.92;
      lean = k < 0 ? k * 0.12 : k * 0.1;
      flap = k < 0 ? -k : wave(t, 3);
      arm = k < 0 ? [10, -24] : [15, -26];
      wag = k * 2;
    } else {
      bob = -wave(t) * 0.8;
      flap = wave(t) * 0.5;
      wag = wave(t) * 1.5;
      happy = true;
    }
    at(ctx, 0, bob, rot + lean, (c) => {
      babyDragonBody(c, p.color, { s, cN, surprised, inhale, flap, wag, happy, arm });
      // One fat round puff of fire, as big as his head, then smaller, then a smoke ring. He is as
      // surprised as anyone.
      if (atk && t >= 0.5 && t < 0.7) firePuff(c, 31 + (t - 0.5) * 20, -38 - (t - 0.5) * 12, lerp(10.5, 6.5, (t - 0.5) / 0.2), t * 3);
      else if (atk && t >= 0.7 && t < 0.8) firePuff(c, 35, -42, 4, t * 3, true);
      else if (atk && t >= 0.8 && t < 0.97) {
        const u = (t - 0.8) / 0.17;
        ring(c, 35 + u * 2, -46 - u * 6, 4 + u * 2.5, alpha('#9d97aa', 1 - u * 0.5), 2.2);
        circle(c, 30 + u, -42 - u * 4, 2.2, alpha('#c9c3d3', 1 - u * 0.5), { lw: 1.2, light: false, shade: false });
      }
    });
  },
};

// ---------------------------------------------------------------------------------------------------
// Buildings: shared bits
// ---------------------------------------------------------------------------------------------------

// Stone that looks round: a shade down the right side and a highlight down the left.
function roundStone(ctx, build, x, w, fill, o = {}) {
  paint(ctx, build, fill, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    c.fillStyle = o.shade || Y.stoneShade; c.fillRect(x + w * 0.68, -400, w, 800);
    c.fillStyle = '#ffffff'; c.fillRect(x + w * 0.1, -400, Math.max(1, w * 0.1), 800);
  });
  if (o.stones !== false) stones(ctx, build, x - 2, o.top ?? -400, x + w + 2, o.bottom ?? 4, { size: o.size ?? 8, width: o.width, color: alpha(Y.mortar, 0.5) });
  paint(ctx, build, null);
}

// A thin round turret with a tall cone in the player color and a gold ball on top.
function turret(ctx, x, top, bottom, w, coneH, col, o = {}) {
  if (o.corbel) poly(ctx, [[x - w / 2 - 1, bottom - 1], [x + w / 2 + 1, bottom - 1], [x + (o.corbel || 0), bottom + w]], Y.stoneShade, { lw: 2, light: false, sd: 1.4 });
  const build = (c) => rrectPath(c, x - w / 2, top, w, bottom - top, Math.min(3, w / 3));
  roundStone(ctx, build, x - w / 2, w, Y.stone, { top, bottom, size: 7, width: Math.max(6, w * 0.6) });
  if (o.window) rrect(ctx, x - 1.5, top + 8, 3, 7, 1.5, '#4a3f66', { lw: 1.6, light: false, shade: false });
  cone(ctx, x, top + 2, w + 8, coneH, col.main, { shade: col.dark, light: col.light, rows: Math.max(2, Math.round(coneH / 12)) });
  if (!o.knocked) circle(ctx, x, top + 1 - coneH, 2.4, GOLD, { lw: 1.8, sd: 0.8 });
}

// A pixie sitting on something, legs over the edge. When busy, she throws glitter.
// span is how far her glitter flies; u (0..1) how far along it is.
function sittingPixie(ctx, x, y, col, busy, s = 0.72, span = 60, u = 1) {
  const pose = { ...idlePose(0), hip: [0, 0], seated: true };
  if (busy) { pose.nearHand = [12, -16]; pose.farHand = [-4, -10]; pose.mouth = 'open'; pose.eyes = 'happy'; pose.lean = 0.12; }
  else { pose.nearHand = [8.5, 0.5]; pose.farHand = [-3, -2]; pose.mouth = 'smile'; }
  at(ctx, x, y, 0, (c) => folk(c, pixieLook(col, { flap: busy ? 0.4 : 0, pouch: false }), pose), s);
  if (busy) glitterArc(ctx, x + 13 * s, y - 17 * s, span, span * (span > 50 ? 0.42 : 0.3), u);
}

// A big arc of glitter thrown from x, y: up, over, and down again, span wide. u is how far it has got.
function glitterArc(ctx, x, y, span, h, u = 1, n = clamp(Math.round(Math.abs(span) / 5), 6, 10)) {
  for (let i = 0; i < n; i++) {
    const v = ((i + 0.5) / n) * u, px = x + v * span, py = y - 4 * h * v * (1 - v) + v * 10;
    const color = GLITTER[i % GLITTER.length], fill = color === '#ffffff' ? '#fff3b0' : color;
    if (i % 3 === 1) star(ctx, px, py, 4.6, fill, { points: 4, inner: 0.36, lw: 1.3, line: shade(fill, -0.45), light: false, shade: false });
    else circle(ctx, px, py, 2.6 + hash(i * 2.7) * 0.8, fill, { lw: 1.3, line: shade(fill, -0.45), light: false, shade: false });
  }
}

// ---------------------------------------------------------------------------------------------------
// The Storybook Castle (keep): far too many thin turrets, on a small cloud, with a drawbridge that
// goes nowhere at all
// ---------------------------------------------------------------------------------------------------

function storybookCastle(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, active = (p.active || 0) > 0.25;
  const knocked = (i) => hurt > 0.55 && hash(i * 7 + 3) < hurt - 0.35;
  shadowUnder(ctx, 0, 2, 104, 6, 0.14);

  // The back row of turrets, peeking over the hall.
  const backRow = [[-52, -188, -100, 12, 30], [30, -206, -120, 10, 28], [56, -178, -100, 12, 30], [-34, -168, -120, 8, 22]];
  backRow.forEach(([x, top, bottom, w, ch], i) => turret(ctx, x, top, bottom, w, ch, col, { knocked: knocked(i), window: i % 2 === 0 }));

  // The middle tower, with a rose window in rainbow glass.
  const mid = (c) => rrectPath(c, -22, -176, 44, 60, 3);
  roundStone(ctx, mid, -22, 44, Y.stone, { top: -176, bottom: -116, size: 8 });
  for (let i = 0; i < 6; i++) {
    paint(ctx, (c) => { c.moveTo(0, -150); c.arc(0, -150, 9, (i / 6) * TAU - Math.PI / 2, ((i + 1) / 6) * TAU - Math.PI / 2); c.closePath(); }, Y.rainbow[i], { outline: false, shade: false, light: false });
  }
  circle(ctx, 0, -150, 9, null, { lw: 2.2 });
  circle(ctx, 0, -150, 2.6, '#fffdf5', { lw: 1.4, light: false, shade: false });
  cone(ctx, 0, -174, 60, 56, col.main, { shade: col.dark, light: col.light, rows: 4 });
  if (!knocked(9)) circle(ctx, 0, -231, 3, GOLD, { lw: 2, sd: 1 });

  // The hall, with its battlements, windows, and gate.
  const hall = (c) => rrectPath(c, -62, -126, 124, 96, 2);
  paint(ctx, hall, Y.stone, { shade: Y.stoneShade, sd: 5, ld: 2 });
  stones(ctx, hall, -62, -126, 62, -30, { size: 10, color: alpha(Y.mortar, 0.45) });
  paint(ctx, hall, null);
  crenels(ctx, -62, -126, 124, Y.stone, { merlon: 10, gap: 6, h: 8, missing: (i) => hurt > 0.55 && hash(i * 5 + 1) < hurt - 0.4 });
  for (const x of [-36, 36]) {
    paint(ctx, (c) => { c.moveTo(x - 6, -80); c.lineTo(x - 6, -96); c.arc(x, -96, 6, Math.PI, 0); c.lineTo(x + 6, -80); c.closePath(); }, '#ffd36b', { shade: '#f0a83a', light: false, lw: 2.2, sd: 2 });
    line(ctx, [[x, -102], [x, -80]], Y.lavDeep, 1.3);
    rrect(ctx, x - 8, -81, 16, 3.5, 1.2, Y.stoneShade, { lw: 1.6, light: false, shade: false });
  }
  const gate = (c) => { c.moveTo(-15, -30); c.lineTo(-15, -58); c.arc(0, -58, 15, Math.PI, 0); c.lineTo(15, -30); c.closePath(); };
  paint(ctx, gate, '#9a6a44', { shade: '#7a4b28', sd: 3 });
  clipped(ctx, gate, (c) => { for (const x of [-7.5, 0, 7.5]) line(c, [[x, -76], [x, -30]], '#6b4226', 1.2); });
  paint(ctx, gate, null, { lw: 2.6 });
  for (const y of [-62, -42]) line(ctx, [[-13, y], [13, y]], GOLD, 1.8);
  wishStar(ctx, 0, -84, 5);

  // The pixie on the wall, throwing glitter at anyone who comes too close.
  sittingPixie(ctx, -44, -127, col, active, 1.08, 92, (p.active || 0) > 0.75 ? 0.65 : 1);

  // The front towers, and the extra little turrets stuck on wherever there was room.
  for (const side of [-1, 1]) {
    const x = side * 74;
    const tower = (c) => rrectPath(c, x - 15, -150, 30, 120, 3);
    roundStone(ctx, tower, x - 15, 30, Y.stone, { top: -150, bottom: -30, size: 9, width: 14 });
    rrect(ctx, x - 1.6, -128, 3.2, 10, 1.6, '#4a3f66', { lw: 1.8, light: false, shade: false });
    cone(ctx, x, -148, 42, 46, col.main, { shade: col.dark, light: col.light, rows: 4 });
    if (!knocked(side + 12)) circle(ctx, x, -195, 2.6, GOLD, { lw: 1.8, sd: 0.8 });
  }
  turret(ctx, -98, -130, -98, 9, 22, col, { corbel: 6, knocked: knocked(20) });
  turret(ctx, -30, -150, -127, 9, 20, col, { knocked: knocked(21) });
  turret(ctx, 36, -146, -127, 8, 18, col, { knocked: knocked(22) });
  turret(ctx, 99, -138, -108, 8, 18, col, { corbel: -6, knocked: knocked(23) });

  // The drawbridge: down, chained, and leading out past the end of the cloud into thin air.
  paint(ctx, (c) => { c.moveTo(64, -60); c.lineTo(64, -80); c.arc(71, -80, 7, Math.PI, 0); c.lineTo(78, -60); c.closePath(); }, '#3a3250', { shade: false, light: false, lw: 2.2 });
  at(ctx, 74, -62, 0.09, (c) => {
    rrect(c, 0, -4.5, 43, 9, 1.8, '#b07a44', { sd: 2.6, lw: 2.5 });
    for (let x = 7; x < 42; x += 7) line(c, [[x, -4], [x, 4]], '#7a4b28', 1.2);
  });
  for (const [x0, y0, x1, y1] of [[80, -108, 114, -60]]) {
    for (let i = 0; i <= 9; i++) {
      const u = i / 9;
      ellipse(ctx, lerp(x0, x1, u), lerp(y0, y1, u), 2.3, 1.4, '#9aa0b2', { rot: Math.atan2(y1 - y0, x1 - x0) + (i % 2 ? 0 : Math.PI / 2), lw: 1.3, light: false, shade: false });
    }
  }
  circle(ctx, 80, -108, 2.4, '#7d8294', { lw: 1.5, light: false, shade: false });

  // The cloud it all sits on.
  cloud(ctx, 0, -2, 232, 42, 8, { seed: 4, sd: 6 });
  for (const [x, y] of [[-70, -16], [52, -22], [-6, -12]]) line(ctx, [[x, y], [x + 10, y - 1]], alpha(Y.lavDark, 0.45), 1.4);

  cracks(ctx, hurt, [[-52, -120, 36, 50], [14, -120, 36, 50], [-84, -140, 20, 80], [64, -140, 20, 80], [-16, -170, 32, 30]], 131);
}

const keepArt = {
  w: 240, h: 260,
  draw(ctx, p) { rising(ctx, p, 228, 236, (c) => storybookCastle(c, p), keepArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    const ph = (k) => loop(p.time + k, 1.3);
    flagpole(ctx, 0, -234, 10, p.color, ph(0), { w: 20, fh: 11 });
    flagpole(ctx, -74, -198, 9, p.color, ph(0.3), { w: 14, fh: 8, shape: 'pennant' });
    flagpole(ctx, 74, -198, 9, p.color, ph(0.6), { w: 14, fh: 8, shape: 'pennant' });
    // A twinkle here and there. It is that sort of castle.
    const tw = loop(p.time, 2.6);
    for (const [x, y, k] of [[-52, -220, 0], [30, -238, 0.33], [88, -166, 0.66], [-98, -156, 0.5]]) {
      const u = loop(tw + k, 1);
      if (u < 0.25) sparkle(ctx, x + 6, y, 4.5 * Math.sin((u / 0.25) * Math.PI), '#fffbe0');
    }
    if (p.hurt > 0.4) { smoke(ctx, -30, -150, p.time, p.hurt); smoke(ctx, 60, -120, p.time + 0.7, p.hurt); }
  },
};

// ---------------------------------------------------------------------------------------------------
// Fairy Ring (barracks): a ring of big spotted mushrooms, a tiny door, and a welcome mat
// ---------------------------------------------------------------------------------------------------

// o.stem 0 leaves the stem off, for a cap on a stem drawn some other way. o.y lifts it off the ground.
function mushroom(ctx, x, h, capW, capH, cap, o = {}) {
  if (o.y) { let b; at(ctx, 0, o.y, 0, (c) => { b = mushroom(c, x, h, capW, capH, cap, { ...o, y: 0 }); }); return b; }
  const sw = o.stem ?? capW * 0.3;
  if (sw > 0) soft(ctx, [[x - sw * 0.55, 1], [x - sw * 0.45, -h * 0.5], [x - sw * 0.4, -h], [x + sw * 0.4, -h], [x + sw * 0.5, -h * 0.5], [x + sw * 0.6, 1]], Y.stem, { sd: Math.min(2.4, sw * 0.2), lw: o.lw });
  const top = -h - capH * 0.7;
  const build = (c) => {
    c.moveTo(x - capW / 2, -h + capH * 0.2);
    c.bezierCurveTo(x - capW * 0.5, top - capH * 0.35, x + capW * 0.5, top - capH * 0.35, x + capW / 2, -h + capH * 0.2);
    c.quadraticCurveTo(x, -h - capH * 0.05, x - capW / 2, -h + capH * 0.2);
    c.closePath();
  };
  paint(ctx, build, cap, { shade: o.shade, light: o.light, sd: Math.min(5, capW * 0.08), lw: o.lw });
  if (o.spots !== false) {
    clipped(ctx, build, (c) => {
      for (let i = 0; i < (o.n ?? 5); i++) {
        const u = hash((o.seed ?? 1) + i * 3.1), v = hash((o.seed ?? 1) + i * 7.7);
        c.beginPath(); ellipsePath(c, x + (u - 0.5) * capW * 0.8, -h - capH * (0.2 + v * 0.55), capW * 0.07 + v * capW * 0.03, capW * 0.05 + v * capW * 0.02); c.fillStyle = '#fffdf5'; c.fill();
      }
    });
    paint(ctx, build, null, { lw: o.lw });
  }
  return build;
}

function fairyRing(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The ring itself, a darker circle in the grass, with spotted mushrooms standing round it: the
  // back half first, then the house, then the front half.
  ctx.beginPath(); ellipsePath(ctx, 0, -3, 47, 9); ctx.lineWidth = even(ctx, 4); ctx.strokeStyle = alpha('#2f5a22', 0.22); ctx.stroke();
  const ringAt = (a) => [Math.cos(a) * 46, -3 + Math.sin(a) * 9];
  const RING = [
    [-2.25, 16, 18, 10, Y.lavender, Y.lavDark, 21], [-0.9, 15, 17, 9, '#f8d77c', '#d9a640', 23],
    [Math.PI, 24, 24, 13, Y.lavender, Y.lavDark, 3], [0, 21, 24, 12, '#f8d77c', '#d9a640', 5],
    [2.35, 12, 17, 9, Y.lilac, Y.lavender, 17], [0.72, 11, 16, 8.5, Y.lavender, Y.lavDark, 19],
  ];
  const shroom = ([a, h, w, ch, cap, sh, seed]) => { const [x, y] = ringAt(a); mushroom(ctx, x, h, w, ch, cap, { shade: sh, seed, n: 3, lw: 2.2, y: y + 3 }); };
  RING.filter((m) => Math.sin(m[0]) < -0.01).forEach(shroom);
  // The big one: a house.
  const stem = (c) => smoothPath(c, [[-18, 1], [-20, -24], [-14, -50], [16, -50], [22, -24], [20, 1]]);
  paint(ctx, stem, Y.stem, { shade: Y.gill, sd: 4 });
  ellipse(ctx, 1, -50, 47, 6, Y.gill, { light: false, sd: 1.4 });
  clipped(ctx, (c) => ellipsePath(c, 1, -50, 47, 6), (c) => { for (let x = -40; x <= 40; x += 6) line(c, [[1, -50], [x, -45]], shade(Y.gill, -0.2), 1); });
  rpoly(ctx, [[22, -82], [28, -82], [29, -96], [21, -96]], 1.5, '#8a8fa0', { sd: 1.4, lw: 2 });
  rrect(ctx, 19, -100, 12, 4, 1.5, '#6c7280', { light: false, lw: 2 });
  mushroom(ctx, 1, 52, 104, 48, col.main, { shade: col.dark, light: col.light, seed: 11, n: 7, stem: 0 });
  // A very small door, a round window, and a welcome mat.
  paint(ctx, (c) => { c.moveTo(1.3, 0); c.lineTo(1.3, -9.4); c.arc(6, -9.4, 4.7, Math.PI, 0); c.lineTo(10.7, 0); c.closePath(); }, '#9a6a44', { shade: '#7a4b28', sd: 1.6, lw: 2 });
  line(ctx, [[6, -13], [6, 0]], '#6b4226', 1);
  circle(ctx, 9, -5.5, 1.1, GOLD, { lw: 0.9, light: false, shade: false });
  circle(ctx, -9, -30, 4.6, Y.lavDark, { lw: 2, light: false, shade: false });
  circle(ctx, -9, -30, 3, '#ffd36b', { outline: false, light: false, shade: '#f0a83a', sd: 1 });
  rrect(ctx, -6, -2.6, 24, 5.6, 2, '#ff9ccf', { lw: 1.8, light: '#ffd3ea', shade: '#e06aa4', sd: 1.2 });
  for (let x = -4; x <= 16; x += 4) line(ctx, [[x, 3], [x, 4.6]], '#e06aa4', 1);
  paint(ctx, (c) => { c.moveTo(6, 1.8); c.bezierCurveTo(2.5, -0.6, 3.6, -2.6, 6, -1.2); c.bezierCurveTo(8.4, -2.6, 9.5, -0.6, 6, 1.8); c.closePath(); }, '#ffffff', { outline: false, light: false, shade: false });
  // A doorbell: a bluebell on a hook.
  line(ctx, [[12.5, -12], [15.5, -12], [15.5, -9.5]], '#6b4226', 1.1);
  paint(ctx, (c) => { c.moveTo(13.3, -6.5); c.quadraticCurveTo(13.5, -9.8, 15.5, -9.8); c.quadraticCurveTo(17.5, -9.8, 17.7, -6.5); c.closePath(); }, '#8fb2ff', { lw: 1.3, light: false, shade: false });
  // The front of the ring.
  RING.filter((m) => Math.sin(m[0]) >= -0.01).forEach(shroom);
  for (const a of [1.95, 1.2]) { const [x, y] = ringAt(a); mushroom(ctx, x, 7, 8, 4.5, '#fffdf5', { spots: false, lw: 1.6, stem: 2.6, y: y + 3 }); }
  cracks(ctx, hurt, [[-14, -46, 30, 30], [-30, -92, 60, 28]], 141);
}

const barracksArt = {
  w: 120, h: 130,
  draw(ctx, p) { rising(ctx, p, 110, 112, (c) => fairyRing(c, p), barracksArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    smoke(ctx, 25, -101, p.time, 0.3, '#e4dcf2');
    flagpole(ctx, -14, -98, 14, p.color, loop(p.time, 1.2), { w: 14, fh: 8, shape: 'pennant' });
    // Fireflies, going round the ring.
    for (let i = 0; i < 4; i++) {
      const a = loop(p.time + i * 0.9, 3.6) * TAU + i * 1.6;
      const x = Math.cos(a) * (40 + i * 4), y = -26 + Math.sin(a * 2) * 10 - i * 6;
      circle(ctx, x, y, 2.6, alpha('#fff3a6', 0.55), { outline: false, light: false, shade: false });
      dot(ctx, x, y, 1.3, '#fffbe0');
    }
    if (p.hurt > 0.4) smoke(ctx, -20, -70, p.time + 0.5, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Cloud Perch (tower): a small cloud tied to a post, a pixie on it, and a parasol for the sun
// ---------------------------------------------------------------------------------------------------

// The post, the cloud, and the knot that ties them, for live() to hang things on.
const PERCH = { x: -16, top: -66, cx: 12, cy: -100 };

function cloudPerch(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, active = (p.active || 0) > 0.25, { x: px, top, cx, cy } = PERCH;
  // A flower in a pot, which the cloud waters.
  limb(ctx, [[34, -12], [33, -24], [35, -30]], 1.8, '#5f9a3e', { smooth: true, lw: 1.6 });
  at(ctx, 33, -20, -0.9, (c) => paint(c, (b) => { b.moveTo(0, 0); b.quadraticCurveTo(3, -2, 0, -6); b.quadraticCurveTo(-3, -2, 0, 0); b.closePath(); }, '#7cc35a', { lw: 1.4, light: false, sd: 0.8 }));
  for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; ellipse(ctx, 35 + Math.cos(a) * 3.6, -32 + Math.sin(a) * 3.6, 2.8, 1.7, '#ff9ccf', { rot: a, lw: 1.2, light: false, shade: false }); }
  circle(ctx, 35, -32, 2.1, GOLD, { lw: 1.2, light: false, shade: false });
  rpoly(ctx, [[26, -13], [42, -13], [40, 0], [28, 0]], 2, Y.pot, { sd: 2 });
  rrect(ctx, 25, -15, 18, 4, 1.5, shade(Y.pot, 0.1), { lw: 1.8, light: false, sd: 1 });
  // The post: a fat one, striped in the player color like a maypole that has seen things, standing
  // in a ring of stones.
  const post = (c) => rrectPath(c, px - 9, top, 18, -top + 2, 4);
  paint(ctx, post, '#fdfbff', { shade: Y.stoneShade, sd: 3 });
  motif(ctx, post, 'slant', col.main, 6, { x0: px - 28, x1: px + 28, y0: top - 6, y1: 6 });
  paint(ctx, post, null);
  for (const [dx, r, seed] of [[-13, 5.4, 2], [12, 5, 8], [-4, 4.2, 5], [5, 4.4, 11]]) rock(ctx, px + dx, -1.5, r, Y.marbleShade, seed);
  circle(ctx, px, top - 4, 5.4, GOLD, { lw: 2, sd: 1.2 });
  // The rope, tied in a bow round the post and hanging slack up to the cloud, like a balloon's.
  const knot = [px + 8, top + 8], belly = [cx - 8, cy + 3];
  limb(ctx, [knot, [px + 20, top + 2], [px + 13, top - 13], [px + 23, top - 24], belly], 3, ROPE, { smooth: true, lw: 2 });
  for (const sgn of [-1, 1]) ellipse(ctx, knot[0] + sgn * 3.6, knot[1] - 2.6, 3.8, 2.3, ROPE, { rot: sgn * 0.5, lw: 1.8, light: false, sd: 0.8 });
  limb(ctx, [knot, [knot[0] - 2, knot[1] + 6]], 2.2, ROPE, { lw: 1.6 });
  circle(ctx, knot[0], knot[1] - 1.5, 2, ROPE, { lw: 1.6, light: false, sd: 0.6 });
  // The cloud, and a knot on its belly where the rope goes in.
  const cl = cloud(ctx, cx, cy, 78, 28, 5, { seed: 9, round: true });
  circle(ctx, belly[0], belly[1] - 1, 2.2, ROPE, { lw: 1.6, light: false, shade: false });
  if (hurt > 0.5) clipped(ctx, cl, (c) => { for (const [x, y] of [[cx - 18, cy - 14], [cx + 16, cy - 20]]) ellipse(c, x, y, 9, 4.4, alpha('#8a8399', 0.35), { outline: false, light: false, shade: false }); });
  // Her parasol, in the player color, stuck in the cloud behind her.
  at(ctx, cx - 16, cy - 20, -0.4, (c) => {
    limb(c, [[0, 4], [0, -24]], 1.8, '#8a5a34', { lw: 1.6 });
    const can = (b) => { b.moveTo(-16, -22); b.quadraticCurveTo(-14, -36, 0, -37); b.quadraticCurveTo(14, -36, 16, -22); for (let i = 5; i >= 0; i--) { const x0 = -16 + ((i + 1) / 6) * 32, x1 = -16 + (i / 6) * 32; b.quadraticCurveTo((x0 + x1) / 2, -19, x1, -22); } b.closePath(); };
    paint(c, can, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    for (let i = 1; i < 6; i++) line(c, [[0, -36], [-16 + (i / 6) * 32, -22]], col.dark, 1);
    circle(c, 0, -38, 1.8, GOLD, { lw: 1.2, light: false, shade: false });
  });
  // A sack of glitter, and the pixie.
  rpoly(ctx, [[cx - 30, cy - 24], [cx - 20, cy - 25], [cx - 18, cy - 15], [cx - 32, cy - 14]], 3, Y.lavender, { sd: 1.4, lw: 2 });
  at(ctx, cx - 25, cy - 25, 0, (c) => glitterBall(c, 0.9));
  sittingPixie(ctx, cx + 2, cy - 24, col, active, 0.8, 28, (p.active || 0) > 0.75 ? 0.65 : 1);
  cracks(ctx, hurt, [[px - 7, top + 6, 14, -top - 12]], 151);
}

const towerArt = {
  w: 110, h: 170,
  draw(ctx, p) { rising(ctx, p, 90, 152, (c) => cloudPerch(c, p), towerArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // The cloud waters the flower. Nobody asked it to.
    for (let i = 0; i < 4; i++) {
      const u = loop(p.time + i * 0.27, 1.1);
      const x = 31 + i * 2.4, y = -88 + u * 52;
      paint(ctx, (c) => { c.moveTo(x, y - 3.6); c.quadraticCurveTo(x + 2, y, x, y + 1.4); c.quadraticCurveTo(x - 2, y, x, y - 3.6); c.closePath(); }, '#cfeaff', { lw: 1.2, line: '#7fb4dc', light: false, shade: false });
    }
    flagpole(ctx, PERCH.x, PERCH.top - 9, 12, p.color, loop(p.time, 1.2), { w: 13, fh: 8, shape: 'pennant' });
    if (p.hurt > 0.4) smoke(ctx, PERCH.cx + 24, PERCH.cy - 14, p.time, p.hurt, '#9a94a8');
  },
};

// ---------------------------------------------------------------------------------------------------
// Rainbow's End (mine): a pot of gold where a rainbow comes down, a ladder, and a gnome polishing it
// ---------------------------------------------------------------------------------------------------

const RB = { x: 4, y: -38, r0: 21, r1: 44, a0: -Math.PI - 0.72, a1: 0.36 };

function rainbowArc(ctx) {
  const { x, y, r0, r1, a0, a1 } = RB;
  const build = (c) => { c.arc(x, y, r1, a0, a1); c.arc(x, y, r0, a1, a0, true); c.closePath(); };
  paint(ctx, build, '#ffffff', { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    const bw = (r1 - r0) / 6;
    for (let i = 0; i < 6; i++) {
      c.beginPath(); c.arc(x, y, r1 - bw * (i + 0.5), a0 - 0.1, a1 + 0.1);
      c.lineWidth = bw + 0.4; c.strokeStyle = Y.rainbow[i]; c.stroke();
    }
    c.beginPath(); c.arc(x, y, r1 - 1.6, -2.2, -1.2); c.lineWidth = even(c, 1.4); c.strokeStyle = alpha('#ffffff', 0.7); c.stroke();
  });
  paint(ctx, build, null);
}

function rainbowsEnd(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, { x: rx, y: ry, r1 } = RB;
  rainbowArc(ctx);
  // Where the far end comes down: a little cloud sitting on the grass.
  cloud(ctx, -21, -2, 34, 17, 4, { seed: 3 });
  // A gnome sitting up on top of it, polishing.
  const seat = [rx + Math.cos(-1.88) * r1, ry + Math.sin(-1.88) * r1 + 2];
  at(ctx, seat[0], seat[1] + 1, 0.2, (c) => folk(c, gnomeLook(col, { rod: false }), { ...idlePose(0), hip: [0, 0], seated: true, nearHand: [9, 3], farHand: [-4, -2], eyes: 'happy', mouth: 'none' }), 0.52);
  rrect(ctx, seat[0] + 4, seat[1] + 1, 5, 4, 1.2, '#fffdf5', { lw: 1.2, light: false, shade: false });
  // The ladder he came up by, leaning on the outside of the rainbow. It holds. It should not.
  const top = [rx + Math.cos(-2.36) * (r1 + 1), ry + Math.sin(-2.36) * (r1 + 1)], foot = [-47, 1];
  const ext = mixPt(foot, top, 1.08), side = [4.6, 1.1];
  for (const sg of [-1, 1]) limb(ctx, [[foot[0] + side[0] * sg, foot[1] + side[1] * sg], [ext[0] + side[0] * sg, ext[1] + side[1] * sg]], 2.4, WOOD);
  for (let i = 1; i < 8; i++) { const m = mixPt(foot, ext, i / 8); line(ctx, [[m[0] - side[0], m[1] - side[1]], [m[0] + side[0], m[1] + side[1]]], WOOD, 2.2); }
  // The pot, in the player color, heaped with gold.
  for (const [x, y] of [[8, -30], [14, -33], [21, -35], [28, -33], [34, -30], [12, -37], [19, -39], [26, -37], [40, -29]]) circle(ctx, x, y, 3.6, GOLD, { lw: 1.6, sd: 1, light: '#ffe9a0', shade: Y.goldDeep });
  limb(ctx, [[8, -6], [4, 1]], 3, '#3e3a48');
  limb(ctx, [[40, -6], [44, 1]], 3, '#3e3a48');
  const pot = (c) => { c.moveTo(4, -27); c.bezierCurveTo(-2, -14, 6, -2, 24, -2); c.bezierCurveTo(42, -2, 50, -14, 44, -27); c.closePath(); };
  paint(ctx, pot, col.main, { shade: col.dark, light: col.light, sd: 4 });
  ellipse(ctx, 24, -27, 23, 4.6, shade(col.main, -0.15), { light: false, sd: 1.4 });
  rrect(ctx, 2, -30, 44, 4, 2, col.dark, { lw: 1.8, light: false, shade: false });
  // Coins that got away.
  for (const [x, y] of [[-40, -1.5], [52, -3], [-4, -1.5], [56, -1]]) ellipse(ctx, x, y, 3, 1.8, GOLD, { lw: 1.4, light: false, sd: 0.8, shade: Y.goldDeep });
  cracks(ctx, hurt, [[8, -24, 30, 16], [-24, -76, 40, 20]], 161);
}

const mineArt = {
  w: 120, h: 120,
  draw(ctx, p) { rising(ctx, p, 112, 108, (c) => rainbowsEnd(c, p), mineArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 30, -40, 18, p.color, loop(p.time, 1.3), { w: 13, fh: 8, shape: 'pennant' });
    const tw = loop(p.time, 2.2);
    for (const [x, y, k] of [[14, -38, 0], [28, -36, 0.4], [10, -76, 0.7]]) {
      const u = loop(tw + k, 1);
      if (u < 0.3) sparkle(ctx, x, y, 4.5 * Math.sin((u / 0.3) * Math.PI), '#fffbe0');
    }
    // A shine that runs down the rainbow into the pot.
    const u = loop(p.time, 3);
    if (u < 0.5) {
      const a = lerp(RB.a0 + 0.2, RB.a1, u / 0.5), r = (RB.r0 + RB.r1) / 2;
      sparkle(ctx, RB.x + Math.cos(a) * r, RB.y + Math.sin(a) * r, 4, '#ffffff');
    }
    if (p.hurt > 0.4) smoke(ctx, 24, -40, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Wishing Well (special): a round stone well, a little roof, a bucket, and a frog in a crown
// ---------------------------------------------------------------------------------------------------

function frogPrince(ctx, x, y) {
  at(ctx, x, y, 0, (c) => {
    ellipse(c, 0, -3.5, 6, 4, Y.frog, { sd: 1.4, lw: 2 });
    for (const dx of [-2.6, 2.6]) { circle(c, dx, -7.5, 2.4, Y.frog, { lw: 1.6, light: false, sd: 0.6 }); dot(c, dx + 0.5, -7.6, 1, OUTLINE); }
    line(c, [[-2.5, -2.6], [0, -1.4], [2.5, -2.6]], OUTLINE, 1);
    rpoly(c, [[-2.4, -9.6], [-2.4, -12.4], [-1.2, -11], [0, -13], [1.2, -11], [2.4, -12.4], [2.4, -9.6]], 0.4, GOLD, { lw: 1.1, light: false, shade: false });
  });
}

function wishingWell(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The posts, the axle, the rope, and the bucket.
  beam(ctx, -31, -32, -31, -96, 5, WOOD);
  beam(ctx, 31, -32, 31, -96, 5, WOOD);
  beam(ctx, -35, -80, 37, -80, 4, DARKWOOD);
  limb(ctx, [[37, -80], [42, -80], [42, -73]], 2, '#6c7280', { lw: 1.6 });
  line(ctx, [[0, -79], [0, -62]], ROPE, 1.4);
  rpoly(ctx, [[-6, -60], [6, -60], [5, -49], [-5, -49]], 1.5, WOOD, { sd: 1.4 });
  line(ctx, [[-5.6, -56], [5.6, -56]], '#6c7280', 1.2);
  paint(ctx, (c) => { c.moveTo(-6, -60); c.quadraticCurveTo(0, -66, 6, -60); }, null, { lw: 1.4 });
  // The well: round stones, a rim, and dark water with wishes at the bottom.
  const body = (c) => { c.moveTo(-36, -34); c.lineTo(-36, -4); c.quadraticCurveTo(0, 6, 36, -4); c.lineTo(36, -34); c.closePath(); };
  paint(ctx, body, Y.marble, { shade: Y.marbleShade, sd: 5 });
  stones(ctx, body, -36, -34, 36, 4, { size: 8, width: 12, color: alpha(Y.mortar, 0.55) });
  paint(ctx, body, null);
  ellipse(ctx, 0, -34, 39, 8.5, Y.stone, { shade: Y.stoneShade, sd: 2 });
  ellipse(ctx, 0, -34, 30, 5.4, Y.water, { light: false, shade: false, lw: 2 });
  for (const [x, y] of [[-10, -34], [6, -33], [16, -35]]) ellipse(ctx, x, y, 2, 1, GOLD, { outline: false, light: false, shade: false });
  frogPrince(ctx, -27, -36);
  // The roof, in the player color.
  gable(ctx, 0, -94, 98, 30, col.main, { shade: col.dark, rows: 3 });
  rrect(ctx, -50, -97, 100, 4, 1.5, DARKWOOD, { light: false });
  circle(ctx, 0, -123.5, 2.6, GOLD, { lw: 1.8, sd: 0.8 });
  cracks(ctx, hurt, [[-30, -28, 26, 24], [6, -28, 26, 24]], 171);
}

const specialArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 104, 126, (c) => wishingWell(c, p), specialArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // A wish, now and then: a star in a bubble, drifting out from under the roof and up.
    const u = loop(p.time, 4.2);
    if (u < 0.7) {
      const v = u / 0.7;
      const x = lerp(2, 52, ease(Math.min(1, v * 1.6))) + Math.sin(v * 9) * 2, y = lerp(-44, -126, v);
      const r = 8 * Math.min(1, v * 5);
      bubble(ctx, x, y, r, { lw: 1.4 });
      star(ctx, x, y, r * 0.55, GOLD, { lw: 1.2, light: false, sd: 0.8 });
    }
    if (p.hurt > 0.4) smoke(ctx, -14, -100, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Sphinx (special2): small, smug, made of stone, wearing reading glasses, and full of riddles
// ---------------------------------------------------------------------------------------------------

function sphinxStatue(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The plinth, with a cloth over the front in the player color.
  rrect(ctx, -44, -32, 88, 32, 2, Y.marble, { shade: Y.marbleShade, sd: 4 });
  rrect(ctx, -48, -3, 96, 5, 2, Y.marbleShade, { light: false, sd: 1 });
  const cloth = (c) => { c.moveTo(-36, -36); c.lineTo(36, -36); c.lineTo(34, -10); for (let i = 5; i >= 0; i--) { const x0 = -34 + ((i + 1) / 6) * 68, x1 = -34 + (i / 6) * 68; c.quadraticCurveTo((x0 + x1) / 2, -5, x1, -10); } c.closePath(); };
  paint(ctx, cloth, col.main, { shade: col.dark, light: col.light, sd: 3 });
  line(ctx, [[-35, -30], [35, -30]], GOLD, 1.8);
  // An eye on the cloth. It is watching you, and it is very pleased with itself.
  at(ctx, 0, -20, 0, (c) => {
    paint(c, (b) => { b.moveTo(-8, 0); b.quadraticCurveTo(0, -7, 8, 0); b.quadraticCurveTo(0, 7, -8, 0); b.closePath(); }, '#fffdf5', { lw: 1.6, light: false, shade: false });
    circle(c, 0.5, 0, 2.6, GOLD, { lw: 1.2, light: false, shade: false });
  });
  rrect(ctx, -48, -40, 96, 7, 2, Y.stone, { shade: Y.stoneShade, sd: 2 });

  // The sphinx: a sandstone lion lying down, tail curled, chest up, and a head in a striped headdress.
  const st = Y.sand, sd = Y.sandShade;
  limb(ctx, [[-34, -46], [-44, -48], [-47, -58], [-41, -63]], 3.8, st, { smooth: true });
  soft(ctx, [[-41, -63], [-46, -69], [-39, -70], [-37, -64]], Y.sandDark, { lw: 1.8, light: false, shade: false });
  // The far foreleg, then the body, the haunch, and the near foreleg with its big paw.
  rrect(ctx, 16, -49, 30, 8, 4, sd, { light: false, sd: 1.2 });
  const body = (c) => roundPath(c, [[-38, -40], [-37, -58], [-18, -66], [4, -66], [20, -58], [24, -40]], 11);
  paint(ctx, body, st, { shade: sd, sd: 4 });
  ellipse(ctx, 12, -54, 11, 14, st, { shade: sd, sd: 2.4, light: false });
  ellipse(ctx, -24, -51, 14, 11, st, { shade: sd, sd: 2.4 });
  ellipse(ctx, -11, -42.5, 7, 3.4, st, { shade: sd, sd: 1, light: false });
  rrect(ctx, 10, -47.5, 32, 8, 4, st, { shade: sd, sd: 1.6 });
  ellipse(ctx, 42, -44, 6.4, 4.6, st, { shade: sd, sd: 1.4, light: false });
  for (const dx of [-1.5, 1.5]) line(ctx, [[42 + dx * 1.6, -46], [42 + dx * 2, -41.5]], Y.sandDark, 1);
  // A book of riddles under that paw. The answer to all of them is "a sphinx".
  at(ctx, 47, -38.5, 0, (c) => {
    rpoly(c, [[-9, 0], [0, -2.2], [9, 0], [9, 3], [0, 1], [-9, 3]], 1, '#fffdf5', { lw: 1.6, light: false, sd: 0.8 });
    line(c, [[0, -2.2], [0, 1]], Y.lavDark, 1);
  });
  // Chisel marks, so nobody forgets it is a statue.
  clipped(ctx, body, (c) => {
    for (const pts of [[[-6, -66], [-6, -54]], [[-6, -54], [-22, -54]], [[-30, -46], [-30, -40]], [[2, -48], [2, -40]]]) line(c, pts, Y.sandDark, 1.1);
  });
  // The head, and its headdress in stripes of the player color and gold.
  const hx = 14, hy = -82;
  const nemes = (c) => roundPath(c, [[hx - 16, hy - 12, 9], [hx + 4, hy - 21, 9], [hx + 20, hy - 10, 4], [hx + 23, hy + 8, 2], [hx + 20, hy + 28, 2], [hx + 7, hy + 28, 2], [hx + 4, hy + 16, 2], [hx - 11, hy + 25, 2], [hx - 24, hy + 22, 2], [hx - 21, hy + 2, 4]]);
  paint(ctx, nemes, col.main, { shade: false, light: false, outline: false });
  clipped(ctx, nemes, (c) => {
    c.fillStyle = GOLD; for (let y = hy - 22; y < hy + 30; y += 6.5) c.fillRect(hx - 28, y, 54, 2.8);
    c.fillStyle = alpha(col.dark, 0.45); c.fillRect(hx - 28, hy - 24, 11, 56);
  });
  paint(ctx, nemes, null);
  // A big smug stone face.
  const face = (c) => roundPath(c, [[hx - 2, hy - 13, 6], [hx + 15, hy - 14, 6], [hx + 22, hy + 1, 3], [hx + 18, hy + 17, 6], [hx + 3, hy + 16, 6], [hx - 3, hy + 3, 4]]);
  paint(ctx, face, st, { shade: sd, sd: 2.8 });
  rrect(ctx, hx + 6, hy + 15, 5, 10, 1.6, Y.sandDark, { lw: 1.8, light: false, shade: false });
  for (let y = hy + 18; y < hy + 25; y += 3) line(ctx, [[hx + 6.6, y], [hx + 10.4, y]], shade(Y.sandDark, -0.2), 0.9);
  // Eyes half shut over the top of the glasses, one brow up.
  for (const [x, w] of [[hx + 6, 3.6], [hx + 15, 2.8]]) {
    paint(ctx, (c) => { c.moveTo(x - w, hy - 3); c.quadraticCurveTo(x, hy + 2.6, x + w, hy - 3); c.closePath(); }, '#fffdf5', { lw: 1.4, light: false, shade: false });
    dot(ctx, x + w * 0.2, hy - 1.4, w * 0.42, OUTLINE);
    line(ctx, [[x - w - 0.6, hy - 3.2], [x + w + 0.6, hy - 3.4]], OUTLINE, 2);
  }
  line(ctx, [[hx + 2, hy - 7], [hx + 9, hy - 7.6]], OUTLINE, 1.6);
  paint(ctx, (c) => { c.moveTo(hx + 12, hy - 7.2); c.quadraticCurveTo(hx + 15, hy - 11.5, hx + 18.5, hy - 8.5); }, null, { lw: 1.6 });
  // The nose, the reading glasses down at the end of it, and a smirk up one side.
  ellipse(ctx, hx + 21, hy + 4, 2.4, 3, st, { lw: 1.6, light: false, shade: false });
  for (const [x, w] of [[hx + 6.4, 7.4], [hx + 15.2, 5.6]]) rrect(ctx, x - w / 2, hy + 2.6, w, 4.4, 1.5, alpha('#e8f4ff', 0.65), { lw: 1.5, light: false, shade: false });
  line(ctx, [[hx + 10.1, hy + 4], [hx + 12.4, hy + 4]], OUTLINE, 1.4);
  line(ctx, [[hx + 2.7, hy + 3.6], [hx - 4, hy]], OUTLINE, 1.2);
  paint(ctx, (c) => { c.moveTo(hx + 7, hy + 11.2); c.quadraticCurveTo(hx + 12, hy + 12.4, hx + 16.5, hy + 8.6); }, null, { lw: 1.6 });
  line(ctx, [[hx + 16, hy + 7.6], [hx + 17.6, hy + 9.6]], OUTLINE, 1.3);
  cracks(ctx, hurt, [[-34, -60, 40, 14], [-40, -30, 26, 20], [16, -30, 24, 20]], 181);
}

const sphinxArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 104, 104, (c) => sphinxStatue(c, p), sphinxArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // A question mark, floating. The sphinx would like to ask you something.
    const bob = Math.sin(p.time * 2.2) * 2, x = 20, y = -113.5 + bob;
    limb(ctx, [[x - 4.5, y - 6], [x - 3, y - 10.5], [x + 2, y - 11.5], [x + 5, y - 7.5], [x + 2.5, y - 3.5], [x, y - 1.5], [x, y + 1.5]], 2.6, '#fffdf5', { smooth: true });
    circle(ctx, x, y + 6.5, 2, '#fffdf5', { lw: 1.8, light: false, shade: false });
    if (p.hurt > 0.4) smoke(ctx, -10, -60, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Money and crest
// ---------------------------------------------------------------------------------------------------

// A wish: a star in a soap bubble. Wishes are what they spend.
function currency(ctx, size) {
  const r = size * 0.44, lw = Math.max(1.1, size * 0.05);
  circle(ctx, 0, 0, r * 0.62, '#fff6c8', { outline: false, light: false, shade: false });
  star(ctx, 0, r * 0.04, r * 0.56, GOLD, { lw: lw * 0.9, sd: r * 0.12, ld: r * 0.08, light: '#fff3b0', shade: Y.goldDeep, inner: 0.5 });
  bubble(ctx, 0, 0, r, { lw, see: 0.3 });
}

// A shield of lilac, a rainbow over it, a cloud, and a gold star.
function crest(ctx, size) {
  const s = size / 2, lw = Math.max(1.2, size * 0.045);
  const shield = (c) => roundPath(c, [[-s * 0.8, -s * 0.85, s * 0.14], [s * 0.8, -s * 0.85, s * 0.14], [s * 0.8, -s * 0.05, s * 0.35], [0, s * 0.95, s * 0.14], [-s * 0.8, -s * 0.05, s * 0.35]]);
  paint(ctx, shield, Y.lavender, { lw, sd: s * 0.12, shade: Y.lavDark, light: Y.lilac, ld: s * 0.06 });
  clipped(ctx, shield, (c) => {
    const bands = size < 20 ? [0, 2, 4] : [0, 1, 2, 3, 4, 5];
    const bw = (s * 0.42) / bands.length;
    bands.forEach((b, i) => {
      c.beginPath(); c.arc(0, s * 0.25, s * 0.78 - bw * (i + 0.5), Math.PI, TAU);
      c.lineWidth = bw + 0.3; c.strokeStyle = Y.rainbow[b]; c.stroke();
    });
  });
  paint(ctx, shield, null, { lw });
  at(ctx, 0, 0, 0, (c) => cloud(c, 0, s * 0.5, s * 1.15, s * 0.42, 4, { seed: 2, lw: Math.max(1, lw * 0.8), sd: s * 0.06 }));
  star(ctx, 0, -s * 0.18, s * 0.34, GOLD, { lw: Math.max(1, lw * 0.85), sd: s * 0.06, light: '#fff3b0', shade: Y.goldDeep });
}

// ---------------------------------------------------------------------------------------------------
// Mom: the faction's super. A very large mother dragon, kindly but stern, flying in from the right
// side of the sky in curlers and an apron, with her handbag. Somebody is in trouble.
//
//   momDragon(ctx, size, flap)   size is her width in px (120 to 400 look right); flap 0..1 loops
//                                one beat of her wings. The origin is her middle, and she stays in a
//                                box size wide and 0.7 * size tall around it. Facing right.
// Call artFrame(ctx) first, the way sprites.js does before live(), so her outlines come out even.
// ---------------------------------------------------------------------------------------------------

// A soft shape along pts that goes from w0 wide at the start to w1 at the end. Necks and such.
function taper(c, pts, w0, w1, fill, o = {}) {
  const L = [], R = [];
  pts.forEach((pt, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = lerp(w0, w1, i / (pts.length - 1)) / 2;
    L.push([pt[0] - (dy / l) * w, pt[1] + (dx / l) * w]);
    R.push([pt[0] + (dy / l) * w, pt[1] - (dx / l) * w]);
  });
  soft(c, [...L, ...R.reverse()], fill, o);
}

// Her head, at its own middle: horns, curlers, a long snout, a kind half-shut eye under a brow
// raised just so, and reading glasses on a chain.
function momHead(c) {
  const hx = 0, hy = 0;
  limb(c, [[hx - 6, hy - 11], [hx - 17, hy - 19], [hx - 26, hy - 19]], 4.6, Y.horn, { smooth: true });
  limb(c, [[hx - 1, hy - 13], [hx - 11, hy - 23], [hx - 20, hy - 25]], 5.4, Y.horn, { smooth: true, light: true });
  const headB = (b) => roundPath(b, [[hx - 15, hy - 7, 9], [hx - 3, hy - 16, 9], [hx + 14, hy - 11, 7], [hx + 32, hy - 6, 6], [hx + 32, hy + 6, 5], [hx + 10, hy + 12, 6], [hx - 12, hy + 10, 8]]);
  paint(c, headB, Y.mom, { shade: Y.momBone, sd: 3.6, ld: 1.6 });
  clipped(c, headB, (k) => { k.beginPath(); ellipsePath(k, hx + 12, hy + 12, 22, 5); k.fillStyle = Y.momBelly; k.fill(); });
  paint(c, headB, null);
  for (const [x, y, fill, a] of [[hx - 8, hy - 15, '#ff9ccf', -0.5], [hx + 1, hy - 17, '#8fd3ff', -0.12], [hx + 10, hy - 14.5, '#ff9ccf', 0.3]]) {
    at(c, x, y, a, (k) => { rrect(k, -3.4, -6, 6.8, 10, 2.6, fill, { lw: 1.8, light: false, sd: 1 }); line(k, [[-3.2, -1], [3.2, -1]], shade(fill, -0.25), 1); });
  }
  dot(c, hx + 29, hy - 2, 1.6, OUTLINE);
  paint(c, (b) => { b.moveTo(hx + 12, hy + 5); b.quadraticCurveTo(hx + 20, hy + 8.5, hx + 28, hy + 4); }, null, { lw: 1.6 });
  const ex = hx + 3, ey = hy - 3;
  const eyeB = (b) => ellipsePath(b, ex, ey, 4.4, 4);
  paint(c, eyeB, '#fffdf5', { shade: false, light: false, lw: 1.8 });
  clipped(c, eyeB, (k) => { dot(k, ex + 1.2, ey + 0.8, 2.4, OUTLINE); dot(k, ex + 0.5, ey + 0.1, 0.7, '#ffffff'); k.fillStyle = Y.mom; k.fillRect(ex - 6, ey - 7, 12, 5.6); });
  paint(c, eyeB, null, { lw: 1.8 });
  line(c, [[ex - 4.4, ey - 1.4], [ex + 4.4, ey - 1.4]], OUTLINE, 1.4);
  line(c, [[ex - 4.5, ey - 8], [ex + 1, ey - 10.5], [ex + 5.5, ey - 8.5]], OUTLINE, 1.7, { smooth: true });
  const gx = ex + 11;
  paint(c, (b) => { b.moveTo(gx - 5, ey); b.lineTo(gx + 5, ey); b.quadraticCurveTo(gx + 5, ey + 5, gx, ey + 5); b.quadraticCurveTo(gx - 5, ey + 5, gx - 5, ey); b.closePath(); }, alpha('#e8f4ff', 0.6), { lw: 1.5, line: GOLD });
  line(c, [[gx - 5, ey + 0.5], [ex + 3, ey + 0.5]], GOLD, 1);
  line(c, [[gx - 4.5, ey + 4], [ex - 2, ey + 15], [ex - 9, ey + 14]], GOLD, 0.9, { smooth: true });
}

export function momDragon(ctx, size = 200, flap = 0) {
  const s = (Number.isFinite(size) && size > 0 ? size : 200) / 200;
  const f = Number.isFinite(flap) ? flap : 0;
  const e = Math.cos(f * TAU);           // 1 wings up, -1 wings down
  const ang = lerp(-1.15, 0.02, 0.5 + 0.5 * e);
  const bob = e * 2.5;                   // she rises a little on the downstroke
  at(ctx, 0, 0, 0, (c) => {
    c.translate(3, 2.5 + bob);
    // The far wing, darker, and a little ahead of the near one so both show.
    batWing(c, 12, -14, 50, ang + 0.5, shade(Y.momWing, -0.2), shade(Y.momBone, -0.12), { lw: 2.4 });
    // The tail, long and swishy, with a bow on it. She likes to look nice for these things.
    limb(c, [[-40, 8], [-60, 17], [-78, 14], [-90, 4]], 12, Y.mom, { smooth: true });
    at(c, -92, 2, -0.75, (k) => paint(k, (b) => { b.moveTo(0, 3); b.quadraticCurveTo(-8, 0, -5.5, -5); b.quadraticCurveTo(-2.5, -8, 0, -12); b.quadraticCurveTo(2.5, -8, 5.5, -5); b.quadraticCurveTo(8, 0, 0, 3); b.closePath(); }, Y.momBone, { lw: 2.2, sd: 1, light: false }));
    at(c, -66, 16, 0.3, (k) => {
      ellipse(k, -4.5, -3, 5, 3.2, '#ff8fc7', { rot: 0.5, lw: 1.8, light: false, sd: 1 });
      ellipse(k, 4.5, -3, 5, 3.2, '#ff8fc7', { rot: -0.5, lw: 1.8, light: false, sd: 1 });
      circle(k, 0, -2, 2.2, '#ff6fae', { lw: 1.4, light: false, shade: false });
    });
    // Far legs, tucked up: the hind one trailing back along her belly, as a flyer's should.
    limb(c, [[-30, 16], [-44, 23], [-58, 20]], 9, shade(Y.mom, -0.16));
    limb(c, [[18, 14], [24, 24], [30, 26]], 6, shade(Y.mom, -0.16));
    // The neck: thick at the shoulders, then a short S up to her head, cream down the front.
    taper(c, [[8, 8], [22, -4], [31, -12], [33, -22], [43, -30], [50, -34]], 34, 16, Y.mom, { shade: Y.momBone, sd: 3, ld: 1.6 });
    line(c, [[27, 6], [37, -4], [39, -16], [47, -23]], Y.momBelly, 5.5, { smooth: true });
    // The body, round and comfortable, with a cream belly.
    const body = (b) => ellipsePath(b, -8, 6, 42, 21, -0.05);
    paint(c, body, Y.mom, { shade: Y.momBone, sd: 5, ld: 2 });
    clipped(c, body, (k) => {
      k.beginPath(); ellipsePath(k, -4, 20, 38, 11, -0.05); k.fillStyle = Y.momBelly; k.fill();
      for (let x = -36; x < 30; x += 8) line(k, [[x, 11], [x - 1, 28]], shade(Y.momBelly, -0.15), 1.1);
    });
    paint(c, body, null);
    // The near wing, behind her apron so the apron always shows.
    batWing(c, -2, -12, 56, ang, Y.momWing, Y.momBone, { lw: 2.4 });
    // Her apron: white, pink spots, a frilly hem, and a wooden spoon in the pocket.
    const apron = (b) => { b.moveTo(-22, 2); b.lineTo(20, -1); b.quadraticCurveTo(26, 12, 22, 22); for (let i = 6; i >= 0; i--) { const x0 = lerp(-25, 22, (i + 1) / 7), x1 = lerp(-25, 22, i / 7); b.quadraticCurveTo((x0 + x1) / 2, 28.5, x1, 24); } b.quadraticCurveTo(-29, 14, -22, 2); b.closePath(); };
    paint(c, apron, '#fffdf8', { shade: '#e6def0', sd: 2.4, lw: 2.2 });
    motif(c, apron, 'dots', '#ff9ccf', 7, { x0: -32, x1: 28, y0: -4, y1: 30 });
    paint(c, apron, null, { lw: 2.2 });
    limb(c, [[-22, 2], [-31, -6], [-34, -12]], 2.2, '#fffdf8', { lw: 1.6, smooth: true });
    ellipse(c, -36, -14, 4.4, 2.8, '#fffdf8', { rot: 0.7, lw: 1.6, light: false, shade: false });
    ellipse(c, -32, -16, 4.4, 2.8, '#fffdf8', { rot: -0.4, lw: 1.6, light: false, shade: false });
    limb(c, [[8, 4], [13, -9]], 2.4, '#c99a5e', { lw: 1.8 });
    ellipse(c, 14, -11, 3, 4, '#c99a5e', { rot: 0.4, lw: 1.8, light: false, sd: 0.8 });
    rrect(c, 2, 7, 15, 10, 2.5, '#fffdf8', { lw: 1.8, light: false, shade: '#e6def0', sd: 1 });
    at(c, 53, -35, 0, momHead, 1.12);
    // A front arm, and her handbag on it.
    limb(c, [[26, 6], [32, 18], [38, 24]], 8, Y.mom);
    for (const d of [-0.5, 0, 0.5]) line(c, [[38, 24], [38 + Math.cos(0.9 + d) * 4.5, 24 + Math.sin(0.9 + d) * 4.5]], OUTLINE, 1.4);
    line(c, [[36, 22], [32, 34], [46, 34], [41, 22]], '#8a2f55', 1.7);
    const bag = (b) => roundPath(b, [[28, 34, 2], [50, 34, 2], [52, 50, 4], [26, 50, 4]]);
    paint(c, bag, Y.bag, { shade: shade(Y.bag, -0.25), light: '#f08ab3', sd: 2.6, lw: 2.2 });
    line(c, [[28, 38.5], [50, 38.5]], shade(Y.bag, -0.3), 1.2);
    rrect(c, 37, 36, 4.4, 4.4, 1, GOLD, { lw: 1.2, light: false, shade: false });
    // Near hind leg, tucked back.
    limb(c, [[-22, 17], [-36, 25], [-51, 23]], 10, Y.mom);
    for (const d of [-0.5, 0, 0.5]) line(c, [[-51, 23], [-51 - Math.cos(d) * 4.5, 23 + Math.sin(d) * 4.5]], OUTLINE, 1.4);
  }, s);
}

export default {
  faction: 'mythical',
  units: {
    conscript: gnome, archer: pixie, veteran: bigfoot, mage: godmother, cavalry: unicorn, ram: minotaur, catapult: cyclops,
    phoenix, griffin, dragon: babyDragon,
  },
  // The wall is the kit's storybook wall.
  buildings: { keep: keepArt, barracks: barracksArt, tower: towerArt, mine: mineArt, special: specialArt, special2: sphinxArt, wall: wallGate('storybook') },
  currency,
  crest,
};
