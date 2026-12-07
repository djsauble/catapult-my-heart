// Dwarves: rust, steel, gold, enormous beards, rivets, and horned helmets. Slow, sturdy, and rich.
// Every dwarf is the folk rig made short and wide, with a beard that hangs to the belt. The beard
// covers the chest, so the player color goes on the sleeves and the tunic's skirt, and on one big
// thing besides: a shield, a saddle cloth, a panel, a keg, a roof, or a door.

import {
  OUTLINE, TAU, clamp, lerp, ease, easeIn, wave, strike, loop, hash, shade, alpha, at, clipped,
  paint, rrect, ellipse, circle, poly, rpoly, soft, limb, line, beam, dot, eyes, mouth, flag, banner,
  pole, star, sparkle, glow, roundPath, rrectPath, ellipsePath, smoothPath, polyPath,
} from '../draw.js';
import {
  SKIN, ROPE, folk, along, idlePose, walkPose, chopPose, beast, beastPose, rock, stones, flagpole,
  rising, cracks, smoke, wallGate,
} from './shared.js';

// The Dwarf palette.
const D = {
  rust: '#b5532d', rustDark: '#7f3a1f', rustLight: '#e9a07a',
  steel: '#a5b0bb', steelDark: '#76828e', bright: '#e3e9ef',
  iron: '#7c8692', ironDark: '#4b525b',
  gold: '#e3b23c', goldDark: '#a87a16', goldLight: '#ffe08a', brass: '#d49a3c',
  horn: '#f1e4c4',
  wood: '#a06737', darkwood: '#6e4325', pale: '#c99a5e', leather: '#7d4b2a',
  trousers: '#6b4c3b', boots: '#4d3223',
  stone: '#aca498', stoneDark: '#8a8278',
  grass: '#7cb24d', grassDark: '#5b8c36',
  glass: '#bfe3ee', lamp: '#ffd75e',
};
const BEARD = { ginger: '#dc7a30', brown: '#7a4a2a', soot: '#6e625b', white: '#f1ece2', blond: '#e8bf5a', grey: '#b0a99f', silver: '#d3d0ca' };

// ---------------------------------------------------------------------------------------------------
// Small parts: rivets, horns, springs, and a two-bone reach for the machines
// ---------------------------------------------------------------------------------------------------

// A rivet: a dark dot with a pin of light. Dwarves put them on everything, including spoons.
function rivet(c, x, y, r = 1.1, color = D.ironDark) {
  dot(c, x, y, r, color);
  if (r >= 1) dot(c, x - r * 0.3, y - r * 0.35, r * 0.4, alpha('#ffffff', 0.75));
}

// A curved horn that tapers from a base w wide to a point, bending through ctrl.
function horn(c, base, ctrl, tip, w, fill, o = {}) {
  const L = [], R = [], n = 8;
  for (let i = 0; i <= n; i++) {
    const u = i / n, v = 1 - u;
    const x = v * v * base[0] + 2 * v * u * ctrl[0] + u * u * tip[0];
    const y = v * v * base[1] + 2 * v * u * ctrl[1] + u * u * tip[1];
    const dx = 2 * v * (ctrl[0] - base[0]) + 2 * u * (tip[0] - ctrl[0]);
    const dy = 2 * v * (ctrl[1] - base[1]) + 2 * u * (tip[1] - ctrl[1]);
    const l = Math.hypot(dx, dy) || 1, hw = (w / 2) * (1 - u * 0.86);
    L.push([x - (dy / l) * hw, y + (dx / l) * hw]);
    R.push([x + (dy / l) * hw, y - (dx / l) * hw]);
  }
  const pts = [...L, ...R.reverse()];
  paint(c, (cc) => polyPath(cc, pts), fill, { sd: Math.min(2, w * 0.32), ld: Math.min(1.2, w * 0.2), ...o });
}

// A coil spring from a to b.
function spring(c, a, b, coils, amp, color, w = 2.2) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  const pts = [a];
  const n = coils * 2;
  for (let i = 1; i < n; i++) {
    const u = i / n, s = i % 2 ? 1 : -1;
    pts.push([a[0] + dx * u + nx * amp * s, a[1] + dy * u + ny * amp * s]);
  }
  pts.push(b);
  limb(c, pts, w, color, { lw: 1.6 });
}

// Where the elbow (or knee) goes between a shoulder s and a hand h. bend picks the side.
function joint(s, h, l1, l2, bend = 1) {
  const dx = h[0] - s[0], dy = h[1] - s[1], d = Math.hypot(dx, dy);
  if (d >= l1 + l2 - 0.05 || d < 0.05) return [(s[0] + h[0]) / 2, (s[1] + h[1]) / 2];
  const a = Math.atan2(dy, dx);
  const b = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [s[0] + Math.cos(a + bend * b) * l1, s[1] + Math.sin(a + bend * b) * l1];
}

// ---------------------------------------------------------------------------------------------------
// Beards and hats. All in head space: origin at the middle of the head, H.r its radius, facing right.
// ---------------------------------------------------------------------------------------------------

// An enormous beard. It hangs to the belt. o.len: how far down, in head radii. o.braids: two
// braids with gold beads. o.fork: a forked tip. Also draws the mustache, a mouth in the beard when
// the pose shouts, and a big round nose with a rosy tip (the mead, mostly). o.mass: false leaves the
// beard itself out, for a dwarf who has drawn his own.
function beard(color, o = {}) {
  return (c, H) => {
    const r = H.r, len = o.len ?? 1.8, P = H.P || {}, skin = (H.L && H.L.skin) || SKIN.peach;
    const dark = shade(color, -0.25), lite = shade(color, 0.28);
    const b = len * r;
    if (o.braids) {
      for (const bx of [0.05 * r, 0.66 * r]) {
        limb(c, [[bx, b - 6], [bx + 0.5, b + 4]], 3.4, color, { lw: 1.8 });
        rrect(c, bx - 2, b + 2.2, 4.5, 3.6, 1.2, D.gold, { lw: 1.6, light: false, sd: 0.8 });
      }
    }
    const tip = o.fork
      ? [[0.08 * r, b - 0.05 * r], [0.24 * r, b + 0.12 * r], [0.4 * r, b - 0.25 * r], [0.6 * r, b + 0.12 * r], [0.8 * r, b - 0.1 * r]]
      : [[0.02 * r, b - 0.1 * r], [0.42 * r, b + 0.12 * r], [0.8 * r, b - 0.12 * r]];
    const pts = [
      [-0.5 * r, -0.22 * r], [-0.6 * r, 0.6 * r], [-0.42 * r, 0.45 * r + b * 0.42], ...tip,
      [1.02 * r, 0.35 * r + b * 0.42], [1.18 * r, 0.7 * r], [1.05 * r, 0.28 * r],
      [0.62 * r, 0.42 * r], [0.12 * r, 0.5 * r], [-0.3 * r, 0.12 * r],
    ];
    if (o.mass !== false) {
      soft(c, pts, color, { shade: dark, light: lite, sd: 2.6, ld: 1.4 });
      // A few strands, so it reads as hair and not a bib.
      line(c, [[0.12 * r, 0.95 * r], [0.08 * r, b * 0.75]], dark, 1.1);
      line(c, [[0.58 * r, 1.0 * r], [0.62 * r, b * 0.8]], dark, 1.1);
      line(c, [[-0.25 * r, 0.8 * r], [-0.26 * r, b * 0.55]], dark, 1.1);
    }
    // The mouth shows only when it is busy.
    const m = P.mouth;
    if (m === 'open' || m === 'o') ellipse(c, 0.72 * r, 0.88 * r, 0.22 * r, m === 'o' ? 0.18 * r : 0.26 * r, '#7a2e2a', { lw: 1.6, light: false, shade: false });
    else if (m === 'grit' || m === 'grin') rrect(c, 0.48 * r, 0.74 * r, 0.5 * r, 0.22 * r, 1.2, '#fffdf5', { lw: 1.5, light: false, shade: false });
    // The mustache, a shade lighter so it shows on the beard.
    soft(c, [[0.4 * r, 0.34 * r], [0.95 * r, 0.3 * r], [1.38 * r, 0.42 * r], [1.4 * r, 0.75 * r], [1.08 * r, 0.62 * r],
      [0.78 * r, 0.6 * r], [0.42 * r, 0.82 * r], [0.12 * r, 0.7 * r], [0.2 * r, 0.42 * r]], shade(color, 0.12), { sd: 1.3, ld: 0.8, lw: 2 });
    // The nose.
    ellipse(c, 0.98 * r, 0.14 * r, 0.3 * r, 0.27 * r, skin, { sd: 1.4, ld: 0.9 });
    dot(c, 1.04 * r, 0.22 * r, 0.12 * r, alpha('#ff5f5f', 0.5));
  };
}

// The classic: a steel dome, a band in the player color with gold rivets, and two horns that are
// mostly for show.
function hornedHelm(col) {
  return (c, H) => {
    const r = H.r;
    horn(c, [-0.72 * r, -0.72 * r], [-1.62 * r, -0.72 * r], [-1.5 * r, -1.78 * r], 0.46 * r, D.horn);
    const dome = (cc) => { cc.moveTo(-1.06 * r, -0.3 * r); cc.bezierCurveTo(-1.02 * r, -1.62 * r, 1.02 * r, -1.62 * r, 1.06 * r, -0.3 * r); cc.closePath(); };
    paint(c, dome, D.steel, { sd: 2.6, ld: 1.8 });
    line(c, [[0.05 * r, -1.22 * r], [0.12 * r, -0.62 * r]], shade(D.steel, -0.28), 1.2);
    helmBand(c, r, col);
    horn(c, [0.68 * r, -0.8 * r], [1.58 * r, -0.88 * r], [1.38 * r, -1.84 * r], 0.42 * r, D.horn);
  };
}

// A wide band round a helmet, in the player color, with gold rivets.
function helmBand(c, r, col) {
  rrect(c, -1.15 * r, -0.66 * r, 2.3 * r, 0.44 * r, 2, col.main, { shade: col.dark, light: col.light, sd: 1.6, ld: 0.9 });
  for (const x of [-0.75, -0.25, 0.25, 0.75]) dot(c, x * r, -0.44 * r, 0.95, D.gold);
}

// A short cape in the player color, flaring out behind. Body space. swing: -1..1, for the walk.
function cape(col, swing = 0) {
  return (c) => {
    const flare = 3 + swing * 2;
    rpoly(c, [[-8, -15], [4, -15], [0, 1], [-11 - flare, 4], [-14 - flare * 0.6, 0]], 3, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    line(c, [[-6, -12], [-12 - flare * 0.8, 1]], col.dark, 1.2);
  };
}

// A steel cap with ram's horns curled down the sides. The Shieldbeard's, and older than he is.
function ramHelm(c, H) {
  const r = H.r;
  const dome = (cc) => { cc.moveTo(-1.06 * r, -0.3 * r); cc.bezierCurveTo(-1.0 * r, -1.55 * r, 1.0 * r, -1.55 * r, 1.06 * r, -0.3 * r); cc.closePath(); };
  paint(c, dome, D.steel, { sd: 2.6, ld: 1.8 });
  limb(c, [[0, -1.22 * r], [0, -1.5 * r]], 2.4, D.steelDark);
  circle(c, 0, -1.55 * r, 1.8, D.gold, { lw: 1.6, light: false, sd: 0.8 });
  rrect(c, -1.14 * r, -0.52 * r, 2.28 * r, 0.32 * r, 2, D.steelDark, { sd: 1.2, ld: 0.8 });
  for (const x of [-0.75, -0.25, 0.25, 0.75]) rivet(c, x * r, -0.36 * r, 0.9, D.ironDark);
  limb(c, [[-0.2 * r, -0.75 * r], [-0.95 * r, -1.05 * r], [-1.42 * r, -0.55 * r], [-1.3 * r, 0.05 * r], [-0.85 * r, 0.12 * r], [-0.78 * r, -0.25 * r]], 4.2, D.horn, { smooth: true, light: true });
}

// A miner's hard hat with a candle on top, for seeing in the dark and setting off crossbows.
function candleHat(t, col) {
  return (c, H) => {
    const r = H.r;
    const lean = Math.sin(t * TAU * 2) * 0.12;
    // The candle, its drip, and the flame.
    rrect(c, -0.2 * r, -2.05 * r, 0.42 * r, 0.75 * r, 1.2, '#fbf3df', { sd: 1, ld: 0.6, lw: 2 });
    line(c, [[0.16 * r, -2.0 * r], [0.16 * r, -1.72 * r]], '#e9dcc0', 1.4);
    at(c, 0, -2.08 * r, lean, (f) => {
      paint(f, (cc) => { cc.moveTo(0, -0.62 * r); cc.quadraticCurveTo(0.3 * r, -0.2 * r, 0.18 * r, 0); cc.quadraticCurveTo(0, 0.08 * r, -0.18 * r, 0); cc.quadraticCurveTo(-0.3 * r, -0.2 * r, 0, -0.62 * r); cc.closePath(); }, '#ffc93c', { shade: '#f08a24', light: '#fff3b0', lw: 1.6, sd: 1.2 });
    });
    rrect(c, -0.4 * r, -1.42 * r, 0.82 * r, 0.22 * r, 1, D.brass, { lw: 1.6, light: false, sd: 0.6 });
    const dome = (cc) => { cc.moveTo(-1.04 * r, -0.4 * r); cc.bezierCurveTo(-1.0 * r, -1.6 * r, 1.0 * r, -1.6 * r, 1.04 * r, -0.4 * r); cc.closePath(); };
    paint(c, dome, '#e0ad4a', { sd: 2.6, ld: 1.6 });
    at(c, 0, -0.14 * r, 0, (b) => helmBand(b, r, col));
    // A brim that sticks out in front, for the rain that never comes underground.
    paint(c, (cc) => { cc.moveTo(-1.16 * r, -0.44 * r); cc.lineTo(0.95 * r, -0.5 * r); cc.quadraticCurveTo(1.7 * r, -0.54 * r, 1.72 * r, -0.28 * r); cc.lineTo(-1.16 * r, -0.2 * r); cc.closePath(); }, '#e9bd62', { sd: 1.2, ld: 0.8 });
  };
}

// A leather cap with ear flaps, and goggles pushed up out of the way. Safety first, then kegs.
function goggleCap(c, H) {
  const r = H.r;
  const cap = (cc) => { cc.moveTo(-1.06 * r, 0.25 * r); cc.lineTo(-1.08 * r, -0.4 * r); cc.bezierCurveTo(-1.0 * r, -1.45 * r, 1.0 * r, -1.45 * r, 1.04 * r, -0.36 * r); cc.lineTo(-0.5 * r, -0.3 * r); cc.lineTo(-0.55 * r, 0.25 * r); cc.closePath(); };
  paint(c, cap, '#8a5634', { sd: 2.4, ld: 1.4 });
  line(c, [[-0.15 * r, -1.2 * r], [-0.05 * r, -0.4 * r]], shade('#8a5634', -0.35), 1.1);
  line(c, [[-1.05 * r, -0.55 * r], [1.02 * r, -0.62 * r]], OUTLINE, 2.2);
  for (const [x, rr] of [[0.05 * r, 0.32 * r], [0.68 * r, 0.27 * r]]) {
    circle(c, x, -0.68 * r, rr, D.brass, { lw: 1.8, light: false, sd: 0.8 });
    circle(c, x, -0.68 * r, rr * 0.62, '#7fd0e8', { outline: false, shade: false, light: false });
    dot(c, x - rr * 0.2, -0.75 * r, rr * 0.18, '#ffffff');
  }
}

// A knitted hat with a bobble, in the player color. The crews wear them. Their mothers insist.
function bobbleHat(col) {
  return (c, H) => {
    const r = H.r;
    const cap = (cc) => { cc.moveTo(-1.08 * r, -0.3 * r); cc.bezierCurveTo(-1.1 * r, -1.35 * r, 0.1 * r, -1.75 * r, 1.08 * r, -0.3 * r); cc.closePath(); };
    paint(c, cap, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    rrect(c, -1.16 * r, -0.55 * r, 2.3 * r, 0.36 * r, 2, col.light, { shade: shade(col.light, -0.18), light: false, sd: 1.2 });
    circle(c, -0.42 * r, -1.42 * r, 0.32 * r, '#fffdf5', { sd: 1.2, ld: 0.6 });
  };
}

// A dwarf boot: big, round-toed, and resoled twice.
function dwarfBoot(color) {
  return (c, x, y, near) => {
    const f = near ? color : shade(color, -0.12);
    paint(c, (cc) => roundPath(cc, [[x - 3.4, y + 0.2], [x - 3.2, y - 5.2], [x + 1.8, y - 5.4], [x + 6.4, y - 2.6], [x + 6.2, y + 0.3]], 2.2), f, { sd: 1.2, ld: 0.8 });
    line(c, [[x - 2.8, y - 0.7], [x + 5.6, y - 0.7]], shade(f, -0.4), 1.1);
  };
}

// ---------------------------------------------------------------------------------------------------
// Looks and poses
// ---------------------------------------------------------------------------------------------------

// Short legs, a wide body, a big head. The proportions every dwarf shares.
const DWARF = { headR: 12, bodyW: 21, bodyH: 15, legLen: 7, legW: 6, armLen: 12, armW: 5.4, ear: 'round', blush: false };
// Dwarves walk with short steps and a lot of conviction.
const WADDLE = { stride: 4, lift: 3, bounce: 1.5, swing: 3.4 };

function dwarfLook(col, o = {}) {
  const { beardColor = BEARD.ginger, beardLen, braids, fork, swing = 0, ...rest } = o;
  return {
    ...DWARF,
    tunic: col.main, tunicShade: col.dark, tunicLight: col.light,
    skin: SKIN.peach, trousers: D.trousers, belt: D.leather, buckle: D.gold, trim: col.dark,
    boot: dwarfBoot(D.boots),
    beard: beardColor ? beard(beardColor, { len: beardLen, braids, fork }) : null,
    hat: hornedHelm(col),
    back: cape(col, swing),
    ...rest,
  };
}

// ---------------------------------------------------------------------------------------------------
// Things to hold. Grip space: up the shaft is -y, the hand is at 0.
// ---------------------------------------------------------------------------------------------------

// A bearded axe: the blade hooks down like a beard. Of course it does.
function beardedAxe(c) {
  limb(c, [[0, 9], [0, -27]], 3.2, D.wood, { light: true });
  rrect(c, -2.4, 6.5, 4.8, 3.4, 1, D.gold, { lw: 1.4, light: false, sd: 0.8 });
  const blade = (cc) => { cc.moveTo(0, -30); cc.lineTo(5, -30); cc.quadraticCurveTo(10, -32, 13.5, -36); cc.quadraticCurveTo(17.5, -25, 13, -11); cc.quadraticCurveTo(9, -15.5, 5, -21); cc.lineTo(0, -21); cc.closePath(); };
  paint(c, blade, D.bright, { shade: D.steel, sd: 2.2, ld: 1 });
  line(c, [[13.6, -32.5], [15.4, -24], [12.8, -14.5]], '#ffffff', 1.1, { smooth: true });
  rrect(c, -3.2, -32, 6.4, 12, 1.8, D.iron, { sd: 1.2, light: false });
  rivet(c, 0, -28.5, 1); rivet(c, 0, -23.5, 1);
  poly(c, [[-3.2, -29], [-7.5, -26.5], [-3.2, -24]], D.iron, { lw: 1.8, light: false, sd: 0.8 });
}

// A war hammer for the Boar Rider: a head like an anvil, rivets on both ends.
function warHammer(c) {
  limb(c, [[0, 8], [0, -23]], 2.8, D.wood, { light: true });
  rrect(c, -7, -31, 14, 9.5, 2.2, D.steel, { sd: 2, ld: 1 });
  rrect(c, -8.2, -31.6, 3.4, 10.7, 1.2, D.steelDark, { lw: 2, light: false, sd: 0.8 });
  rrect(c, 4.8, -31.6, 3.4, 10.7, 1.2, D.steelDark, { lw: 2, light: false, sd: 0.8 });
  rivet(c, 0, -26.2, 1.1);
}

// A crossbow, in body space. x, y is the trigger hand; a is the aim (0 is level, below 0 is up).
// cocked: the string is back on the nut. loaded: a bolt sits on top.
function crossbow(c, x, y, a, o = {}) {
  at(c, x, y, a, (cc) => {
    const px = 18, back = o.cocked ? 4 : 0.8;
    const tips = [[px - back, -11.5], [px - back, 11.5]];
    // The string behind, then the steel prod, then the stock on top of both.
    line(cc, [tips[0], o.cocked ? [2, -2] : [px + 1.5, -2], tips[1]], '#fffdf5', 1.3);
    limb(cc, [tips[0], [px + 1.5, -6], [px + 3, 0], [px + 1.5, 6], tips[1]], 3.6, D.steel, { smooth: true, light: true });
    for (const tp of tips) circle(cc, tp[0], tp[1], 1.6, D.gold, { lw: 1.3, light: false, shade: false });
    const stock = (b) => roundPath(b, [[-13, -3.8], [21, -3.8], [22, 1], [4, 1.8], [-2, 6], [-13, 5]], 2);
    paint(cc, stock, D.pale, { shade: D.wood, sd: 2, ld: 0.9 });
    rrect(cc, px - 2.5, -4.6, 5, 9, 1.2, D.iron, { lw: 1.8, light: false, sd: 1 });
    rivet(cc, -7, 0.8, 1, D.goldDark);
    if (o.loaded) {
      limb(cc, [[0, -5.6], [27, -5.6]], 2, '#d9b27c', { lw: 1.6 });
      poly(cc, [[33, -5.6], [27, -8.6], [27, -2.6]], D.bright, { lw: 1.6, light: false });
      poly(cc, [[0.5, -5.6], [-3, -9], [3, -8.6], [5.5, -5.6]], o.fletch || '#f1ede4', { lw: 1.3, light: false, shade: false });
    }
    // The crank at the back, for winding it up again.
    circle(cc, -11, 0.5, 3, D.iron, { lw: 1.6, light: false, sd: 0.8 });
    const ca = o.crank ?? 0.6;
    limb(cc, [[-11, 0.5], [-11 + Math.cos(ca) * 5.5, 0.5 + Math.sin(ca) * 5.5]], 1.8, D.ironDark, { lw: 1.4 });
  });
}

// A round dwarf shield in the player color: a steel rim, a gold boss, and rivets all the way round.
function roundShield(col) {
  return (c) => {
    const R = 14.5, cx = 1.5;
    circle(c, cx, 0, R, D.steelDark, { sd: 2, ld: 1.2 });
    circle(c, cx, 0, R - 3, col.main, { shade: col.dark, light: col.light, sd: 2.6, ld: 1.4, lw: 1.6 });
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + 0.3; rivet(c, cx + Math.cos(a) * (R - 1.5), Math.sin(a) * (R - 1.5), 0.9, D.ironDark); }
    line(c, [[cx - R + 4, 0], [cx + R - 4, 0]], col.dark, 2.2);
    line(c, [[cx, -R + 4], [cx, R - 4]], col.dark, 2.2);
    circle(c, cx, 0, 4.4, D.gold, { sd: 1.4, ld: 0.9, shade: D.goldDark, light: D.goldLight });
  };
}

// A keg, lying on its side, painted in the player color, with a fuse that will not stop fizzing.
function keg(c, x, y, rot, col, t) {
  at(c, x, y, rot, (k) => {
    const body = (b) => roundPath(b, [[-9.5, -8], [9.5, -8], [11, 0], [9.5, 8], [-9.5, 8], [-11, 0]], 5);
    paint(k, body, col.main, { shade: col.dark, light: col.light, sd: 2.6, ld: 1.4 });
    clipped(k, body, (cc) => { for (const sx of [-6.5, 6.5]) { cc.fillStyle = D.ironDark; cc.fillRect(sx - 1.3, -9, 2.6, 18); } });
    line(k, [[-9, -3], [9, -3]], col.dark, 1); line(k, [[-9, 3], [9, 3]], col.dark, 1);
    paint(k, body, null);
    // The round end faces forward, with the fuse coming out of the bung.
    ellipse(k, 10, 0, 3, 7.4, shade(col.main, 0.12), { light: false, sd: 1.2 });
    circle(k, 10.6, -1, 1.6, D.darkwood, { lw: 1.2, light: false, shade: false });
    line(k, [[11, -1.5], [14, -5], [13, -8.5], [16, -11]], '#3a2c22', 1.5, { smooth: true });
  });
  // Sparks at the end of the fuse, a different fizz every frame.
  const fx = x + Math.cos(rot) * 16 - Math.sin(rot) * -11, fy = y + Math.sin(rot) * 16 + Math.cos(rot) * -11;
  const f = Math.floor(t * 8);
  sparkle(c, fx, fy, 4.2 + (f % 2) * 1.4, '#ffd43b');
  sparkle(c, fx, fy, 2.2, '#fffbe0');
  for (let i = 0; i < 3; i++) dot(c, fx + Math.cos(i * 2.1 + f) * 5, fy + Math.sin(i * 2.1 + f) * 4.5, 0.9, '#ff8a2a');
}

// ---------------------------------------------------------------------------------------------------
// Foot units
// ---------------------------------------------------------------------------------------------------

const axebeard = {
  w: 104, h: 84,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose;
    if (p.anim === 'attack') pose = chopPose(t, { restGrip: 0.25, backGrip: -2.0, hitGrip: 1.35 });
    else if (p.anim === 'walk') {
      pose = walkPose(t, WADDLE);
      pose.nearHand = [12, -5 - pose._s * 0.6];
      pose.nearGrip = 0.28 + pose._s * 0.05;
    } else {
      pose = idlePose(t);
      pose.nearHand = [12, -5];
      pose.nearGrip = 0.25;
      pose.farHand = [-5, -2];
    }
    folk(ctx, dwarfLook(p.color, { beardColor: BEARD.ginger, braids: true, nearItem: beardedAxe, swing: pose._s || 0 }), pose);
  },
};

const crossbeard = {
  w: 92, h: 84,
  draw(ctx, p) {
    const t = p.t || 0, atk = p.anim === 'attack';
    let pose, grip = [5, -3], aim = 0.26, cocked = true, loaded = true, crank = 0.6;
    if (atk) {
      const raise = t < 0.6 ? ease(t / 0.16) : 1 - ease((t - 0.6) / 0.18);
      pose = { ...idlePose(0), brow: raise > 0.3 ? 1 : 0, look: 1, mouth: 'flat', nearFoot: [5, 0], farFoot: [-3.5, 0] };
      grip = [lerp(5, 3, raise), lerp(-3, -9, raise)];
      aim = lerp(0.26, -0.03, raise);
      if (t >= 0.5) {
        cocked = t >= 0.875; loaded = t >= 0.875;
        if (t < 0.62) { grip[0] -= 2.5; aim -= 0.14; pose.lean = -0.07; pose.mouth = 'o'; }
        else {
          // Wind it back up. Grumbling.
          aim = lerp(aim, 0.2, ease((t - 0.62) / 0.12));
          crank = (t - 0.62) * TAU * 3;
          pose.brow = 1; pose.mouth = 'grit'; pose.look = -0.5;
        }
      }
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { ...WADDLE, swing: 2.5 });
      grip = [5, -3 - Math.abs(pose._s) * 0.6];
    } else {
      pose = idlePose(t);
      grip = [5, -3 - wave(t) * 0.4];
    }
    const ca = Math.cos(aim), sa = Math.sin(aim);
    const fwd = (d, s = 0) => [grip[0] + ca * d - sa * s, grip[1] + sa * d + ca * s];
    pose.nearHand = atk && t >= 0.62 ? fwd(-11 + Math.cos(crank) * 5.5, 0.5 + Math.sin(crank) * 5.5) : fwd(0, 2.5);
    pose.farHand = fwd(11, 3);
    pose.farBend = 1;
    const look = dwarfLook(p.color, { beardColor: '#9a6035', fork: true, hat: candleHat(t, p.color), swing: pose._s || 0 });
    look.beforeNear = (c) => crossbow(c, grip[0], grip[1], aim, { cocked, loaded, crank, fletch: p.color.light });
    folk(ctx, look, pose);
  },
};

const shieldbeard = {
  w: 96, h: 84,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    let pose, hand = [12, -6], grip = 0;
    if (p.anim === 'attack') {
      // A shield bash: hunker down behind it, then shove the whole thing forward.
      const k = strike(t);
      pose = {
        ...idlePose(0), lean: k * 0.2, squash: k < 0 ? -k * 0.06 : -k * 0.03,
        nearFoot: [3.5 + Math.max(0, k) * 4, 0], farFoot: [-3 - Math.max(0, k) * 2, 0],
        brow: 1, mouth: k > 0.4 ? 'open' : k < -0.4 ? 'grit' : 'flat',
      };
      hand = k < 0 ? [lerp(12, 7, -k), lerp(-6, -4, -k)] : [lerp(12, 22, k), lerp(-6, -8, k)];
      grip = k < 0 ? k * 0.1 : k * 0.16;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, WADDLE);
      hand = [12, -6 - Math.abs(pose._s) * 0.6];
      pose.farHand = [-6 + pose._s * 2.5, -3];
    } else {
      pose = idlePose(t);
      pose.eyes = t > 0.7 && t < 0.8 ? 'shut' : 'open';
    }
    pose.nearHand = hand; pose.nearGrip = grip;
    const whiskers = beard(BEARD.white, { len: 2.15, braids: true });
    folk(ctx, dwarfLook(col, {
      beardColor: null, skin: SKIN.tan, hat: ramHelm, nearItem: roundShield(col), nearOver: true, swing: pose._s || 0,
      // The beard goes on last, over the top of the shield. It is the first line of defense.
      front: (c, J) => at(c, J.head[0], J.head[1], J.P.headTilt, (h) => whiskers(h, { ...J, r: J.L.headR })),
    }), pose);
  },
};

const kegRunner = {
  w: 96, h: 84,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    let pose, kc = [10, -6], kr = 0, flap = 0;
    if (p.anim === 'attack') {
      // Hug it close, lean back, then shove it at whatever is in front. He is having a lovely time.
      const k = strike(t);
      pose = {
        ...idlePose(0), lean: k * 0.24, squash: k < 0 ? -k * 0.05 : -k * 0.03,
        nearFoot: [3.5 + Math.max(0, k) * 4, 0], farFoot: [-3 - Math.max(0, k) * 2, 0],
        eyes: k > 0.3 ? 'happy' : 'open', brow: k < -0.3 ? 1 : 0, mouth: k > 0.3 ? 'open' : 'grit',
      };
      kc = k < 0 ? [lerp(10, 5, -k), lerp(-6, -12, -k)] : [lerp(10, 17, k), lerp(-6, -3, k)];
      kr = k < 0 ? k * 0.35 : k * 0.25;
      flap = k;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 6.5, lift: 5, bounce: 2.6, swing: 0, lean: 0.2 });
      kc = [10, -6 - Math.abs(pose._s) * 1.2];
      kr = pose._s * 0.06;
      pose.eyes = 'happy'; pose.mouth = 'grin';
      flap = Math.sin(t * TAU * 2);
    } else {
      pose = idlePose(t);
      kc = [10, -6 - wave(t) * 0.5];
      pose.mouth = 'grin';
    }
    pose.nearHand = [kc[0] - 3, kc[1] + 6.5];
    pose.farHand = [kc[0] - 8, kc[1] + 2];
    const running = p.anim === 'walk';
    folk(ctx, dwarfLook(col, {
      beardColor: BEARD.soot, beardLen: 1.55, skin: SKIN.peach, hat: goggleCap, armLen: 14,
      // A long scarf in the player color, flying out behind him when he runs.
      back: (c) => {
        const tail = running
          ? [[-2, -15], [-9, -18 + flap * 2], [-16, -12 - flap * 3], [-24, -17 + flap * 3]]
          : [[-2, -15], [-8, -12], [-10, -5 + flap], [-9.5, 2]];
        const tail2 = running ? [[-3, -13], [-9, -10 - flap * 2], [-16, -7 + flap * 2]] : [[-3, -13], [-5, -7], [-4.5, -1]];
        limb(c, tail2, 5, col.dark, { smooth: true });
        limb(c, tail, 6.4, col.main, { smooth: true });
        line(c, tail.slice(1), col.light, 1.5, { smooth: true });
        const end = tail[tail.length - 1];
        for (const d of [-2, 0, 2]) line(c, [end, [end[0] + (running ? -3.5 : d), end[1] + (running ? d : 3.5)]], col.dark, 1.3);
      },
      beforeNear: (c) => keg(c, kc[0], kc[1], kr, col, t),
    }), pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// The Graybeard: the oldest dwarf in the hall. His beard is so long that he braids it and tucks it
// into his belt, so he does not trip on it. His hammer is older than the hill, his helmet has fit
// him since he was a boy (he says), and one eyebrow is always up. He has seen it all before.
// ---------------------------------------------------------------------------------------------------

// Bigger and wider than the others, the way a door is bigger than a window.
const OLD = { headR: 12.5, bodyW: 24, bodyH: 16, legLen: 7.5, legW: 6.8, armLen: 13, armW: 6 };

// A plait from (x0, y0) down to (x1, y1), w wide: a fat strand with its locks crossing left and right
// all the way down, the upper lock over the lower, the way hair hangs.
function plait(c, x0, y0, x1, y1, w, color) {
  const dark = shade(color, -0.3), lite = shade(color, 0.32);
  const n = Math.max(2, Math.round((y1 - y0) / 4.6)), seg = (y1 - y0) / n;
  limb(c, [[x0, y0], [x1, y1]], w, color);
  for (let i = n - 1; i >= 0; i--) {
    const u = (i + 0.5) / n, x = lerp(x0, x1, u), y = lerp(y0, y1, u), s = i % 2 ? 1 : -1;
    ellipse(c, x + s * w * 0.15, y, w * 0.42, seg * 0.7, color, { rot: -s * 0.55, shade: dark, light: lite, sd: 1.2, ld: 0.7, lw: 1.6 });
  }
}

// A great silver beard: a cloud from ear to ear and down to the belt, gathered at the bottom into one
// fat braid. The belt (drawn later, over it) holds it all in; below the belt the braid hangs on down
// over his tunic, nearly to his boots, with a gold bead and a tuft at the end that will not stay tidy.
// H.belt is where the belt is and H.end where the braid stops, both in head space.
function braidedBeard(color) {
  const face = beard(color, { len: 1.4, mass: false });
  return (c, H) => {
    const r = H.r, dark = shade(color, -0.28);
    const bx = 0.34 * r, belt = H.belt ?? 1.42 * r, end = H.end ?? 2.05 * r, sway = H.braidSway || 0;
    const tx = bx + sway;
    // The cloud: from ear to ear, puffed out past his cheeks, and down under the belt.
    const cloud = [[-0.58 * r, -0.1 * r], [-0.74 * r, 0.55 * r], [-0.6 * r, 1.1 * r], [-0.24 * r, belt + 1], [0.34 * r, belt + 2],
      [0.86 * r, belt + 1], [1.2 * r, 1.0 * r], [1.26 * r, 0.6 * r], [1.0 * r, 0.32 * r], [0.5 * r, 0.42 * r], [0.0 * r, 0.4 * r], [-0.3 * r, 0.1 * r]];
    soft(c, cloud, color, { shade: dark, light: shade(color, 0.3), sd: 2.8, ld: 1.4 });
    line(c, [[-0.3 * r, 0.75 * r], [-0.24 * r, 1.12 * r]], dark, 1.1);
    line(c, [[0.86 * r, 0.9 * r], [0.8 * r, 1.2 * r]], dark, 1.1);
    // The braid, from the bottom of the cloud to a gold ring, and the tuft below the ring.
    soft(c, [[tx - 2.8, end - 0.5], [tx + 3, end - 0.5], [tx + 4.2, end + 3.6], [tx + 1.6, end + 2.6], [tx + 0.2, end + 4.6],
      [tx - 1.4, end + 2.6], [tx - 3.8, end + 3.4]], color, { shade: dark, light: false, sd: 1, lw: 1.8 });
    plait(c, bx, belt - 0.6 * r, tx, end - 0.5, 8.4, color);
    rrect(c, tx - 3.1, end - 1.3, 6.2, 2.4, 1, D.gold, { light: false, shade: D.goldDark, lw: 1.5, sd: 0.8 });
    face(c, H);
  };
}

// Silver tufts behind the ears, sticking out. Everything above them went years ago.
function oldTufts(color) {
  return (c, H) => {
    const r = H.r;
    soft(c, [[-0.6 * r, -0.5 * r], [-1.16 * r, -0.56 * r], [-0.98 * r, -0.3 * r], [-1.3 * r, -0.12 * r], [-1.02 * r, 0.06 * r],
      [-1.22 * r, 0.34 * r], [-0.7 * r, 0.36 * r]], color, { sd: 1.4, ld: 0.8, lw: 2 });
  };
}

// The tiny horned helmet he has worn since he was a lad, perched on a bald head that shines. Then the
// eyebrows, which are bushy and do not agree: the near one is up, the far one is not having it.
function tinyHelm(col, color, raise = 0) {
  return (c, H) => {
    const r = H.r;
    sparkle(c, -0.52 * r, -0.58 * r, 2.8, '#fffdf5');
    at(c, 0.1 * r, -0.86 * r, 0.14, (h) => {
      horn(h, [-0.36 * r, -0.2 * r], [-0.8 * r, -0.22 * r], [-0.72 * r, -0.78 * r], 0.26 * r, D.horn, { lw: 2 });
      const dome = (cc) => { cc.moveTo(-0.54 * r, 0.04 * r); cc.bezierCurveTo(-0.52 * r, -0.76 * r, 0.52 * r, -0.76 * r, 0.54 * r, 0.04 * r); cc.closePath(); };
      paint(h, dome, D.steel, { sd: 1.6, ld: 1.1 });
      rrect(h, -0.6 * r, -0.17 * r, 1.2 * r, 0.28 * r, 1.4, col.main, { shade: col.dark, light: col.light, sd: 1, ld: 0.6, lw: 2 });
      horn(h, [0.34 * r, -0.22 * r], [0.78 * r, -0.26 * r], [0.68 * r, -0.8 * r], 0.24 * r, D.horn, { lw: 2 });
    });
    // Near: up, arched, enormous, and wondering, with tufts that go their own way. Far: flat, low, and
    // squinting. Whiter than the beard, so it shows on the bald head.
    const u = raise * 2.4, brow = shade(color, 0.45), browDark = shade(color, -0.18);
    const near = [[-0.3, -0.36, 0.5], [-0.42, -0.6, 0.7], [-0.2, -0.62, 0.9], [-0.12, -0.84, 1], [0.04, -0.72, 1], [0.16, -0.9, 1],
      [0.3, -0.74, 1], [0.46, -0.8, 0.9], [0.52, -0.62, 0.8], [0.64, -0.46, 0.6], [0.46, -0.46, 0.7], [0.26, -0.54, 0.9], [0.04, -0.5, 1], [-0.14, -0.42, 0.8]];
    soft(c, near.map(([x, y, k]) => [x * r, y * r - u * k]), brow, { shade: browDark, light: false, sd: 1.3, lw: 2 });
    soft(c, [[0.5 * r, -0.3 * r], [0.76 * r, -0.36 * r], [1.0 * r, -0.26 * r], [1.02 * r, -0.12 * r], [0.76 * r, -0.16 * r], [0.52 * r, -0.14 * r]], brow, { shade: browDark, light: false, sd: 0.9, lw: 1.8 });
  };
}

// A long cloak in the player color, nearly to the ground, for a dwarf with a reputation.
function cloak(col, swing = 0) {
  return (c) => {
    const flare = 2.5 + swing * 2.5;
    rpoly(c, [[-9, -16], [5, -16], [1, 1], [-15 - flare, 3.5], [-18 - flare * 0.7, -2]], 3, col.main, { shade: col.dark, light: col.light, sd: 2.6 });
    line(c, [[-6, -12], [-12 - flare * 0.8, 2]], col.dark, 1.2);
    line(c, [[-1, -11], [-4 - flare * 0.4, 1.5]], col.dark, 1.2);
  };
}

// A great two-handed hammer: a head like a small anvil, a band in the player color, and gold at the
// end of the handle. It has a name. He will not tell you what it is. shift slides it down the shaft,
// for holding it by the far hand, which is higher up.
function greatHammer(col, shift = 0) {
  return (c) => {
    if (shift) c.translate(0, shift);
    limb(c, [[0, 9], [0, -25]], 3.8, D.darkwood, { light: true });
    for (const y of [2, 5.5]) line(c, [[-2.2, y + 1], [2.2, y - 1]], D.leather, 1.6);
    circle(c, 0, 10.5, 2.6, D.gold, { lw: 1.6, sd: 0.9, light: D.goldLight });
    const hd = (b) => rrectPath(b, -10.5, -37, 21, 13, 3);
    paint(c, hd, D.steel, { sd: 2.4, ld: 1.2 });
    clipped(c, hd, (b) => {
      b.fillStyle = col.main; b.fillRect(-4, -38, 8, 15);
      b.fillStyle = col.dark; b.fillRect(-4, -28.5, 8, 5);
      b.fillStyle = col.light; b.fillRect(-4, -36, 8, 1.8);
    });
    paint(c, hd, null);
    for (const s of [-1, 1]) rrect(c, s * 10.5 - 2.5, -38.4, 5, 15.8, 1.6, D.steelDark, { lw: 2, light: D.steel, sd: 1 });
    line(c, [[-8, -34.5], [-2.5, -34.5]], alpha('#ffffff', 0.6), 1.2);
  };
}

// Dust and a bonk where the hammer lands. x, y is the face of the hammer, in body space.
function bonk(c, x, y, big) {
  const s = big ? 1 : 0.6;
  for (const [dx, dy, r] of [[-7, -2, 4.2], [7, -2.5, 4.6], [0, -5, 3.6], [11, 0, 3]]) circle(c, x + dx * s, y + dy * s, r * s, '#e9dfcc', { lw: 1.6, light: false, sd: 1.2 });
  if (big) {
    star(c, x + 10, y - 9, 4.4, '#ffd43b', { lw: 1.5, light: false, sd: 1 });
    for (const a of [-2.6, -0.5, -0.1]) line(c, [[x + Math.cos(a) * 10, y - 3 + Math.sin(a) * 10], [x + Math.cos(a) * 15, y - 3 + Math.sin(a) * 15]], OUTLINE, 1.4);
  }
}

// The hammer is held by where the near hand goes on it (H) and its angle (G). The far hand is a
// little higher up the shaft. At rest he carries it on his far shoulder, by the far hand alone,
// with the head up behind his own; the near hand is on his hip.
const GRIP_GAP = 7;
const HAMMER = { rest: [[4.5, -9.6], -0.7], back: [[-4, -18], -0.95], hit: [[15, -13], 1.8] };

const greybeard = {
  w: 124, h: 92,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    let pose, H = HAMMER.rest[0], G = HAMMER.rest[1], raise = 0, k = 0, hip = [-5, -5.5];
    if (p.anim === 'attack') {
      k = strike(t);
      // On the way back it stays out in front until the last moment, then goes back on his shoulder,
      // rather than standing straight up over his head like a hat.
      const back = t > 0.5 && k > 0;
      const to = k < 0 ? HAMMER.back : HAMMER.hit, u = back ? Math.pow(k, 0.4) : Math.abs(k);
      H = [lerp(HAMMER.rest[0][0], to[0][0], u), lerp(HAMMER.rest[0][1], to[0][1], u)];
      G = lerp(HAMMER.rest[1], to[1], u);
      // On the way back up, it comes up in front of him and well clear of his nose.
      if (back) { const a = Math.sin(Math.PI * u); H = [H[0] + a * 3.5, H[1] - a * 1.5]; }
      pose = {
        ...idlePose(0), lean: k * (k < 0 ? 0.18 : 0.15), squash: k < 0 ? -k * 0.05 : -k * 0.03,
        nearFoot: [4 + Math.max(0, k) * 3.5, 0], farFoot: [-3.5 - Math.max(0, k) * 1.5, 0],
        mouth: k > 0.45 ? 'open' : k < -0.4 ? 'grit' : 'flat',
      };
      raise = k > 0.6 ? 1 : k < -0.4 ? 0.5 : 0;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { ...WADDLE, stride: 5.2, lift: 3.6 });
      H = [4.5, -9.6 - Math.abs(pose._s) * 0.6];
      G = -0.7 + pose._s * 0.04;
      hip = [-5 + pose._s * 1.2, -5.5];
    } else {
      pose = idlePose(t);
      H = [4.5, -9.6 - wave(t) * 0.4];
      // The eyebrow goes up a little further, now and then. He is not convinced.
      raise = t >= 0.5 && t < 0.75 ? 0.45 : 0;
    }
    // Both hands on it once he means business. Behind his head while it points up or back.
    const both = Math.abs(k) > 0.15, behind = G < 0.1;
    pose.farHand = along(H, G, -GRIP_GAP); pose.farGrip = G; pose.farBend = 1;
    pose.nearHand = both ? H : hip; pose.nearGrip = G;
    pose.nearBend = both ? 0 : 1;
    const silver = BEARD.silver, whiskers = braidedBeard(silver);
    // A size up from the others. He was always big, and the years have not shrunk him.
    at(ctx, 0, 0, 0, (c) => folk(c, dwarfLook(col, {
      ...OLD, beardColor: null, hairBack: oldTufts(silver), hat: tinyHelm(col, silver, raise),
      skin: SKIN.peach, back: cloak(col, pose._s || 0),
      farItem: behind ? greatHammer(col, GRIP_GAP) : null,
      nearItem: behind ? null : greatHammer(col),
      // The beard goes over his arms (there is a lot of it), and the belt goes over the beard, which is
      // the whole point of the belt. Then his hand, back on top.
      front: (c, J) => {
        const by = -J.L.bodyH * 0.36;
        // The braid stops short of his boots, which have stopped it short often enough.
        at(c, J.head[0], J.head[1], J.P.headTilt, (h) => whiskers(h, { ...J, r: J.L.headR, belt: by - J.head[1], end: J.L.legLen - 5.8 - J.P.bob - J.head[1], braidSway: -(pose._s || 0) * 1.4 }));
        rrect(c, -1.5, by - 2.2, 13.5, 4.4, 1, D.leather, { outline: false, light: false, sd: 0.8 });
        line(c, [[-1.5, by - 2.2], [12, by - 2.2]], OUTLINE, 1.4);
        line(c, [[-1.5, by + 2.2], [12, by + 2.2]], OUTLINE, 1.4);
        rrect(c, 3.2, by - 3.7, 7.4, 7.4, 1.6, D.gold, { shade: D.goldDark, light: D.goldLight, lw: 1.8, sd: 1 });
        rrect(c, 5.4, by - 1.5, 3, 3, 0.6, D.leather, { lw: 1.2, light: false, shade: false });
        const hd = J.P.nearHand;
        circle(c, hd[0], hd[1], J.L.armW * 0.62, J.L.skin, { light: false, sd: 1.2 });
        if (p.anim === 'attack' && t >= 0.5 && t < 0.75) {
          const head = along(H, G, -30.5), face = [head[0] + Math.cos(G) * 13, head[1] + Math.sin(G) * 13];
          bonk(c, face[0], face[1], t < 0.6);
        }
      },
    }), pose), 1.07);
  },
};

// ---------------------------------------------------------------------------------------------------
// The Runebeard: a dwarf who reads stones. The runes in his beard glow when he is thinking, which is
// always. He holds up a tablet of carved runes, and when he shoves it at something, it listens.
// ---------------------------------------------------------------------------------------------------

const RUNE = { glow: '#7ff1ff', core: '#effeff', cut: '#5d5650' };

// One rune: a few straight strokes, centered on x, y, s tall. Five kinds, the dwarves' favorites.
function rune(c, x, y, s, kind, color, w = 1.2) {
  const h = s / 2, q = s * 0.32;
  const strokes = [
    [[[0, -h], [0, h]], [[0, -h * 0.35], [q, -h * 0.85]], [[0, h * 0.1], [q, -h * 0.4]]],
    [[[0, -h], [0, h]], [[-q, -h], [0, -h * 0.25], [q, -h]]],
    [[[0, -h], [0, h]], [[0, -h * 0.55], [q, -h * 0.1], [0, h * 0.35]]],
    [[[-q, -h], [q, h]], [[q, -h], [-q, h]]],
    [[[0, -h], [q, 0], [0, h], [-q, 0], [0, -h]]],
  ][((kind % 5) + 5) % 5];
  for (const st of strokes) line(c, st.map(([a, b]) => [x + a, y + b]), color, w);
}

// A rune that glows: a soft halo of see-through strokes, then a bright core.
function glowRune(c, x, y, s, kind, bright = 1) {
  rune(c, x, y, s, kind, alpha(RUNE.glow, 0.3 + bright * 0.3), 2.6 + bright * 1.4);
  rune(c, x, y, s, kind, bright > 0.5 ? RUNE.core : RUNE.glow, 1.2);
}

// A long dark beard with glowing runes in it.
function runeBeard(color, bright) {
  const mass = beard(color, { len: 1.9 });
  return (c, H) => {
    const r = H.r;
    mass(c, H);
    glowRune(c, 0.0 * r, 1.22 * r, 4.6, 0, bright);
    glowRune(c, 0.58 * r, 1.32 * r, 4.6, 2, bright);
    glowRune(c, 0.28 * r, 1.82 * r, 4.4, 4, bright);
  };
}

// A tall felt hat in the player color, with holes cut for the horns of the helmet underneath. He
// will not take the helmet off. He tried the hat without the holes, once.
function runeHat(col, bright) {
  return (c, H) => {
    const r = H.r;
    const hat = (cc) => {
      cc.moveTo(-1.08 * r, -0.4 * r);
      cc.quadraticCurveTo(-0.62 * r, -1.35 * r, -0.12 * r, -2.2 * r);
      cc.quadraticCurveTo(0.5 * r, -2.85 * r, 1.12 * r, -2.5 * r);
      cc.quadraticCurveTo(0.5 * r, -2.3 * r, 0.52 * r, -1.4 * r);
      cc.quadraticCurveTo(0.7 * r, -0.85 * r, 1.08 * r, -0.4 * r);
      cc.closePath();
    };
    paint(c, hat, col.main, { shade: col.dark, light: col.light, sd: 2.8, ld: 1.5 });
    // A gold star on the tip, a band with a rune, and a brim.
    star(c, 1.14 * r, -2.5 * r, 3.2, D.gold, { lw: 1.4, light: false, sd: 0.8 });
    ellipse(c, 0, -0.42 * r, 1.36 * r, 0.24 * r, col.dark, { shade: shade(col.dark, -0.2), light: col.main, sd: 1.2, ld: 0.8 });
    rrect(c, -0.98 * r, -0.88 * r, 1.98 * r, 0.34 * r, 1.5, D.gold, { shade: D.goldDark, light: D.goldLight, sd: 1, ld: 0.6 });
    glowRune(c, 0.12 * r, -0.71 * r, 3, 3, bright);
    // The horns, through their holes.
    for (const [b, m, tip, w] of [[[-0.6, -1.1], [-1.42, -1.1], [-1.28, -1.95], 0.36], [[0.42, -1.12], [1.22, -1.2], [1.08, -2.02], 0.34]]) {
      ellipse(c, b[0] * r, b[1] * r, 0.2 * r, 0.14 * r, shade(col.dark, -0.35), { outline: false, light: false, shade: false });
      horn(c, [b[0] * r, b[1] * r], [m[0] * r, m[1] * r], [tip[0] * r, tip[1] * r], w * r, D.horn);
    }
  };
}

// The tablet: a stone with an arched top and runes cut in it. They glow when he means it. A corner
// is chipped. Nobody talks about the corner.
// It is grey slate, so it reads as stone and not as ice: the runes are cut in dark, and the glow sits
// down in the cuts. It only spills out over the stone when he means it. It is square, with iron on
// its corners and rivets in the iron, because it is a dwarf's.
function runeTablet(c, x, y, rot, bright) {
  at(c, x, y, rot, (k) => {
    const slate = '#8f8a86';
    const slab = (b) => roundPath(b, [[-8, -9.5, 1.5], [8, -9.5, 1.5], [8, 6.5, 0.6], [5, 10, 0.6], [-8, 10, 1.5]], 1.5);
    paint(k, slab, slate, { shade: shade(slate, -0.28), light: shade(slate, 0.34), sd: 2.4, ld: 1.3 });
    // A few flecks, and the scar where the corner went.
    clipped(k, slab, (cc) => { for (const [fx, fy] of [[-5.4, 1.2], [5.2, 0.4], [-1, 8.4], [0.6, -7.4]]) dot(cc, fx, fy, 0.55, shade(slate, 0.4)); });
    line(k, [[7.6, 7], [5.5, 9.6]], shade(slate, 0.35), 1);
    // Iron on three corners. The fourth went with the corner.
    for (const [cx, cy, sx, sy] of [[-8, -9.5, 1, 1], [8, -9.5, -1, 1], [-8, 10, 1, -1]]) {
      poly(k, [[cx, cy], [cx + sx * 5.2, cy], [cx, cy + sy * 5.2]], D.iron, { lw: 1.5, light: false, sd: 0.8 });
      rivet(k, cx + sx * 1.6, cy + sy * 1.6, 0.8);
    }
    for (const [rx, ry, kind] of [[-2.6, -2.6, 0], [2.6, -2.6, 2], [-2.6, 5, 4], [2.4, 4.6, 1]]) {
      if (bright > 0.5) rune(k, rx, ry, 5.4, kind, alpha(RUNE.glow, (bright - 0.5) * 1.1), 3.8);
      rune(k, rx, ry, 5.4, kind, RUNE.cut, 2.3);
      rune(k, rx, ry, 5.4, kind, bright > 0.8 ? RUNE.core : alpha(RUNE.glow, 0.45 + bright * 0.55), 1.1);
    }
  });
}

// A burst of light and runes off the front of the tablet when the spell goes.
function runeBurst(c, x, y, u) {
  glow(c, x, y, 14 - u * 3, RUNE.glow, 0.75 - u * 0.35);
  for (let i = 0; i < 5; i++) {
    const a = -1.1 + (i / 4) * 2.2, r0 = 8 + u * 2, r1 = 12 + u * 2;
    line(c, [[x + Math.cos(a) * r0, y + Math.sin(a) * r0], [x + Math.cos(a) * r1, y + Math.sin(a) * r1]], RUNE.glow, 1.8);
  }
  for (const [dx, dy, kind] of [[6, -9, 0], [10, 1, 3], [4, 9, 1]]) glowRune(c, x + dx + u * 3, y + dy, 4.6, kind, 1);
}

const SLIGHT = { headR: 11.5, bodyW: 19, bodyH: 14.5, legLen: 7, legW: 5.6, armLen: 12.5, armW: 5 };

const runebeard = {
  w: 112, h: 92,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    // Where the tablet is (its middle, in body space), and how it is turned.
    let pose, tab = [21, -10], rot = 0.06, bright = 0.35, burst = -1;
    if (p.anim === 'attack') {
      const k = strike(t);
      // Up over his head to wind up, then shoved straight out in front.
      if (k < 0) { tab = [lerp(21, 9, -k), lerp(-10, -34, -k)]; rot = lerp(0.06, -0.3, -k); bright = 0.35 + -k * 0.5; }
      else { tab = [lerp(21, 28, k), lerp(-10, -14, k)]; rot = lerp(0.06, 0.12, k); bright = 0.35 + k * 0.65; }
      pose = {
        ...idlePose(0), lean: k * 0.14, squash: k < 0 ? -k * 0.04 : -k * 0.03,
        nearFoot: [4 + Math.max(0, k) * 3.5, 0], farFoot: [-3 - Math.max(0, k) * 1.5, 0],
        brow: k < -0.3 ? 1 : 0, eyes: k > 0.5 ? 'shut' : 'open', mouth: k > 0.45 ? 'open' : k < -0.4 ? 'o' : 'flat',
      };
      if (t >= 0.5 && t < 0.75) burst = (t - 0.5) / 0.25;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { ...WADDLE, swing: 0 });
      tab = [21, -10 - Math.abs(pose._s) * 0.8];
      rot = 0.06 + pose._s * 0.05;
    } else {
      pose = idlePose(t);
      tab = [21, -10 - wave(t) * 0.5];
      bright = 0.3 + (wave(t) + 1) * 0.12;
    }
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const onTab = (x, y) => [tab[0] + x * cr - y * sr, tab[1] + x * sr + y * cr];
    pose.nearHand = onTab(-6, 7.5);
    pose.farHand = onTab(6.5, 1); pose.farBend = 1;
    const whiskers = runeBeard('#5a3c2c', bright);
    folk(ctx, dwarfLook(col, {
      ...SLIGHT, beardColor: null, hat: runeHat(col, bright), skin: SKIN.pale, swing: pose._s || 0,
      // The beard hangs over his arms, so the runes in it show. The tablet is held out in front of it.
      front: (c, J) => {
        at(c, J.head[0], J.head[1], J.P.headTilt, (h) => whiskers(h, { ...J, r: J.L.headR }));
        runeTablet(c, tab[0], tab[1], rot, bright);
        if (burst >= 0) runeBurst(c, tab[0] + 9, tab[1] - 2, burst);
        const hd = J.P.nearHand;
        circle(c, hd[0], hd[1], J.L.armW * 0.62, J.L.skin, { light: false, sd: 1.2 });
      },
    }), pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// The Clanker: a steam-powered suit of armor. The dwarf drives it from inside, by the porthole.
// ---------------------------------------------------------------------------------------------------

function clankerHammer(c) {
  limb(c, [[0, 6], [0, -22]], 3.6, D.darkwood, { light: true });
  rrect(c, -9, -32, 18, 12, 2.6, D.steel, { sd: 2.4, ld: 1.2 });
  rrect(c, -10.5, -33, 4, 14, 1.4, D.steelDark, { lw: 2, light: false, sd: 1 });
  rrect(c, 6.5, -33, 4, 14, 1.4, D.steelDark, { lw: 2, light: false, sd: 1 });
  rivet(c, 0, -26, 1.3);
}

const clanker = {
  w: 132, h: 104,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, walk = p.anim === 'walk', atk = p.anim === 'attack';
    const k = atk ? strike(t) : 0;
    let bob = 0, lean = 0, nF = [9, 0], fF = [-9, 0], farSwing = 0;
    if (walk) {
      const a = t * TAU, s = Math.sin(a), c = Math.cos(a);
      nF = [6 + s * 8, -Math.max(0, c) * 6];
      fF = [-6 - s * 8, -Math.max(0, -c) * 6];
      bob = 1.4 - 2.8 * (0.5 + 0.5 * Math.cos(2 * a));
      lean = 0.04;
      farSwing = -s;
    } else if (atk) {
      lean = k * 0.12;
      bob = k > 0 ? k * 2 : k * 1;
      nF = [9 + Math.max(0, k) * 5, 0];
      fF = [-9 - Math.max(0, k) * 2, 0];
    } else bob = wave(t) * 0.8;
    const hip = [0, -27 + bob];

    // Hammer pose: rest, raised high behind, then down in front.
    const REST = [[20, -8], 0.45], BACK = [[-2, -40], -1.35], HIT = [[24, -10], 2.0];
    const from = k < 0 ? BACK : HIT, u = Math.abs(k);
    const hand = [lerp(REST[0][0], from[0][0], u), lerp(REST[0][1], from[0][1], u)];
    const grip = lerp(REST[1], from[1], u) - farSwing * 0.08;
    if (walk) { hand[0] -= farSwing * 3; hand[1] += Math.abs(farSwing) * 1.5; }

    const leg = (root, foot, near) => {
      const ankle = [foot[0], foot[1] - 6.5];
      const knee = joint(root, ankle, 12, 12, -1);
      const metal = near ? D.iron : shade(D.iron, -0.18);
      limb(ctx, [root, knee, ankle], 9, metal, { light: near });
      circle(ctx, knee[0], knee[1], 3.4, near ? D.brass : shade(D.brass, -0.2), { lw: 2, sd: 1.2, ld: 0.8 });
      rrect(ctx, foot[0] - 8, foot[1] - 8, 19, 8, 3, metal, { sd: 2, ld: 1 });
      rivet(ctx, foot[0] + 6, foot[1] - 4.5, 1.1);
    };
    const bolt = (c, x, y, near) => circle(c, x, y, 4.6, near ? D.brass : shade(D.brass, -0.2), { sd: 1.4, ld: 0.9 });

    leg([hip[0] - 6, hip[1]], fF, false);
    at(ctx, hip[0], hip[1], lean, (c) => {
      // The far arm, a big iron claw.
      const fs = [-18, -24], fh = [-17 + farSwing * 5 + Math.max(0, k) * 6, -4 - Math.max(0, k) * 6];
      limb(c, [fs, joint(fs, fh, 13, 13, 1), fh], 8, shade(D.iron, -0.18));
      circle(c, fh[0], fh[1], 5.6, shade(D.steel, -0.2), { sd: 1.6, light: false });
      bolt(c, fs[0], fs[1], false);
      // The chimney behind.
      rrect(c, -18, -52, 8, 22, 1.5, D.ironDark, { sd: 1.6, ld: 0.8 });
      rrect(c, -19.5, -54.5, 11, 4.5, 1.5, D.brass, { light: false, sd: 1 });
      // The head is only for show. It has horns anyway.
      horn(c, [-5, -40], [-13, -41], [-12, -50], 4.6, D.horn);
      const lid = (h) => { h.moveTo(-10, -32); h.bezierCurveTo(-10, -50, 12, -50, 12, -32); h.closePath(); };
      paint(c, lid, D.steel, { sd: 2.4, ld: 1.4 });
      rrect(c, -1, -40, 12, 3.4, 1.4, atk && k > 0.3 ? '#ffffff' : D.lamp, { lw: 1.6, light: false, shade: false });
      horn(c, [8, -41], [16, -42], [15, -51], 4.4, D.horn);
      // The boiler, painted in the player color, with iron hoops.
      const boiler = (b) => ellipsePath(b, 0, -17, 21.5, 19);
      paint(c, boiler, col.main, { shade: col.dark, light: col.light, sd: 4, ld: 2 });
      clipped(c, boiler, (b) => {
        b.fillStyle = D.ironDark; b.fillRect(-30, -37, 60, 5); b.fillRect(-30, -4, 60, 6);
        b.fillStyle = shade(D.ironDark, 0.25); b.fillRect(-30, -37, 60, 1.5); b.fillRect(-30, -4, 60, 1.5);
      });
      paint(c, boiler, null);
      for (let y = -28; y <= -8; y += 5) rivet(c, -12, y, 1);
      // The gauge, which is always nearly in the red.
      circle(c, -8, -26, 3.8, '#fffdf5', { lw: 1.8, light: false, sd: 1 });
      const needle = -2.2 + (atk ? (k > 0 ? 1.6 + k * 0.6 : 0.8 - k * 0.6) : 0.9 + wave(t) * 0.15);
      line(c, [[-8, -26], [-8 + Math.cos(needle) * 2.8, -26 + Math.sin(needle) * 2.8]], '#d33a2c', 1.2);
      // The porthole, and the dwarf inside, pressed rather close to the glass.
      circle(c, 5, -16, 9, D.brass, { sd: 1.6, ld: 1 });
      const glass = (g) => ellipsePath(g, 5, -16, 6.6, 6.6);
      paint(c, glass, D.glass, { shade: false, light: false, lw: 1.6 });
      clipped(c, glass, (g) => {
        circle(g, 5, -15, 7.5, SKIN.peach, { outline: false, light: false, sd: 1.5 });
        eyes(g, 6, -17.5, { gap: 4, r: 1.3, brow: atk && k > 0.2 ? 1 : 0 });
        soft(g, [[-1, -13.5], [6, -14.5], [12, -13], [12, -8], [5, -10.5], [-1, -8]], BEARD.ginger, { sd: 1.2, lw: 1.6, light: false });
        ellipse(g, 8.5, -14.8, 2, 1.7, SKIN.peach, { lw: 1.4, light: false, sd: 0.6 });
      });
      line(c, [[1.5, -20], [3.5, -22]], alpha('#ffffff', 0.85), 1.4);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; rivet(c, 5 + Math.cos(a) * 7.8, -16 + Math.sin(a) * 7.8, 0.75, D.goldDark); }
    });
    leg([hip[0] + 6, hip[1]], nF, true);
    at(ctx, hip[0], hip[1], lean, (c) => {
      const s = [18, -22];
      c.save(); at(c, hand[0], hand[1], grip, clankerHammer); c.restore();
      limb(c, [s, joint(s, hand, 13, 13, -1), hand], 8.5, D.iron, { light: true });
      circle(c, hand[0], hand[1], 5.4, D.steel, { sd: 1.6, light: false });
      bolt(c, s[0], s[1], true);
    });
  },
  // Steam from the chimney. It does this all the time. It is fine.
  live(ctx, p) {
    const y0 = -82, x0 = -14;
    for (let i = 0; i < 2; i++) {
      const u = loop(p.time + i * 0.6, 1.2);
      ctx.globalAlpha = (1 - u) * 0.8;
      circle(ctx, x0 - u * 7, y0 - u * 14, 2.4 + u * 4, '#f4f1ec', { lw: 1.4, light: false, sd: 1 });
    }
    ctx.globalAlpha = 1;
  },
};

// ---------------------------------------------------------------------------------------------------
// The Boar Rider
// ---------------------------------------------------------------------------------------------------

function boarLook(col) {
  return {
    coat: '#9a6a4e', mane: '#4a3128', hoof: '#2f2520', bodyLen: 42, bodyH: 25, legLen: 8, legW: 6.6,
    neckLen: 3, neckW: 18, neckAngle: -0.15, headLen: 17, headH: 17, headAngle: 0.24,
    ears: 'pointy', tail: 'none', maneStyle: 'none', muzzle: '#d29b86', eyeR: 1.4,
    cloth: (c, B) => {
      const top = B.bodyY - B.bh / 2;
      // A bristly ridge down the back, and a tail with one curl in it.
      const spikes = [];
      for (let i = 0; i <= 9; i++) { const x = lerp(B.len * 0.52, -B.len * 0.42, i / 9); spikes.push([x, top + 3.5], [x - 2, top - 3.5 - (i % 2) * 1.8]); }
      spikes.push([-B.len * 0.45, top + 5]);
      paint(c, (cc) => polyPath(cc, spikes), '#4a3128', { shade: false, light: false, lw: 1.8 });
      limb(c, [[-B.len / 2 + 1, B.bodyY - 4], [-B.len / 2 - 4, B.bodyY - 7], [-B.len / 2 - 6, B.bodyY - 3], [-B.len / 2 - 3, B.bodyY - 2]], 2.4, '#9a6a4e', { smooth: true });
      // The saddle cloth, in the player color, with a gold fringe.
      const y = top - 1, w = 24, h = B.bh * 0.8, x = -B.len * 0.06 - w / 2;
      rpoly(c, [[x, y], [x + w, y], [x + w - 1, y + h], [x + 1, y + h]], 3, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
      line(c, [[x + 2, y + h - 2.2], [x + w - 3, y + h - 2.2]], D.gold, 1.8);
    },
    headGear: (c, B) => {
      const hl = B.headLen;
      // A pink snout, a tusk with a gold ring, and a brow with opinions.
      ellipse(c, hl + 0.5, 1.2, 3.8, 7, '#eaa898', { sd: 1.2, ld: 0.6, lw: 2.2 });
      ellipse(c, hl + 1.6, -0.8, 1, 1.4, '#7a3a3a', { outline: false, shade: false, light: false });
      ellipse(c, hl + 1.6, 3.4, 1, 1.4, '#7a3a3a', { outline: false, shade: false, light: false });
      horn(c, [hl - 6, 6], [hl + 2, 5], [hl - 1, -5], 4.6, D.horn);
      line(c, [[hl - 4.8, 3], [hl - 2.4, 3]], D.gold, 1.8);
      line(c, [[2, -7.4], [9, -4.4]], OUTLINE, 2);
    },
  };
}

const boarRider = {
  w: 108, h: 92,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const bp = beastPose(p, { attack: 'butt', swing: 0.55 });
    beast(ctx, boarLook(col), bp, (c, seat) => {
      let pose;
      if (p.anim === 'attack') pose = chopPose(t, { restGrip: 0.45, backGrip: -1.7, hitGrip: 2.0 });
      else {
        pose = { ...idlePose(p.anim === 'walk' ? 0 : t), nearHand: [9, -5], nearGrip: 0.42, farHand: [6, -5] };
        if (p.anim === 'walk') pose.bob = Math.sin(t * TAU * 2) * 0.7;
      }
      pose.hip = [0, 0];
      pose.seated = true;
      at(c, seat[0], seat[1], 0, (cc) => folk(cc, dwarfLook(col, { beardColor: BEARD.blond, beardLen: 1.7, skin: SKIN.pale, nearItem: warHammer }), pose), 0.86);
    });
  },
};

// ---------------------------------------------------------------------------------------------------
// The Iron Goat: a clanking mechanical goat with a wind-up key. It butts doors. Only doors.
// ---------------------------------------------------------------------------------------------------

const ironGoat = {
  w: 116, h: 96,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, walk = p.anim === 'walk', atk = p.anim === 'attack';
    const k = atk ? strike(t) : 0, a = t * TAU;
    const dx = atk ? (k < 0 ? k * 7 : k * 10) : 0;
    const pitch = atk ? (k < 0 ? k * 0.13 : k * 0.06) : 0;
    const bob = walk ? -1.3 * (0.5 + 0.5 * Math.cos(2 * a)) : p.anim === 'idle' ? wave(t) * 0.5 : 0;
    const turn = walk ? a : atk ? a * 0.5 : 0.7 + t * 0.6;
    const nod = atk ? (k > 0 ? k * 0.75 : k * 0.3) : walk ? Math.sin(2 * a) * 0.06 : wave(t) * 0.04;
    ctx.save();
    ctx.translate(dx, bob);
    const pv = pitch < 0 ? [-20, -6] : [22, -6];
    ctx.translate(pv[0], pv[1]); ctx.rotate(pitch); ctx.translate(-pv[0], -pv[1]);

    const leg = (x, phase, near, front) => {
      const top = [x, -30];
      let ang = 0, lift = 0;
      if (walk) { const b = (t + phase) * TAU; ang = Math.sin(b) * 0.42; lift = Math.max(0, Math.cos(b)) * 4.5; }
      if (atk && front && k < 0) { lift = -k * 6; ang = -k * 0.35; }
      // Feet land on the ground, whatever the body is doing up there.
      const foot = [top[0] + Math.sin(ang) * 24, -bob - lift];
      const knee = [(top[0] + foot[0]) / 2 + (front ? -1 : 1) * (2 + lift * 0.5), (top[1] + foot[1]) / 2];
      const metal = near ? D.steelDark : shade(D.steelDark, -0.2);
      limb(ctx, [top, knee], 5.4, metal);
      limb(ctx, [knee, [foot[0], foot[1] - 3]], 4.2, metal);
      circle(ctx, knee[0], knee[1], 2.5, near ? D.brass : shade(D.brass, -0.2), { lw: 1.6, light: false, sd: 0.8 });
      rrect(ctx, foot[0] - 3.4, foot[1] - 4.4, 7, 4.8, 1.2, near ? D.brass : shade(D.brass, -0.2), { lw: 1.8, light: false, sd: 1 });
    };
    leg(14, 0.5, false, true);
    leg(-18, 0, false, false);

    // The tail is a spring. It boings.
    const tw = walk ? Math.sin(a * 2) * 2 : atk ? k * 3 : 0;
    spring(ctx, [-28, -44], [-36 + tw, -56], 4, 2.6, D.steel);
    circle(ctx, -36 + tw, -57, 2.3, D.brass, { lw: 1.6, light: false, sd: 0.8 });

    // The body: a boiler on legs, with a panel in the player color.
    const body = (b) => roundPath(b, [[-31, -51], [17, -53], [23, -38], [18, -24], [-27, -24], [-33, -37]], 10);
    paint(ctx, body, D.iron, { sd: 3.4, ld: 1.8 });
    clipped(ctx, body, (c) => { c.fillStyle = shade(D.iron, -0.2); c.fillRect(-40, -29, 80, 8); });
    paint(ctx, body, null);
    rrect(ctx, -24, -49, 33, 20, 4, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    for (const [x, y] of [[-21, -46], [6, -46], [-21, -32], [6, -32]]) rivet(ctx, x, y, 1.1, D.goldDark);
    for (const y of [-47, -40, -33]) rivet(ctx, 13, y, 1);
    for (const y of [-47, -40, -33]) rivet(ctx, -28, y, 1);
    // A steam pipe, puffing when it means business.
    limb(ctx, [[10, -51], [10, -59]], 3.2, D.ironDark);
    rrect(ctx, 7.5, -61.5, 5, 3, 1, D.brass, { lw: 1.6, light: false, shade: false });
    if (atk && t >= 0.5 && t < 0.8) {
      const u = (t - 0.5) / 0.3;
      for (let i = 0; i < 2; i++) circle(ctx, 11 + i * 4 - u * 6, -66 - u * 8 - i * 4, 3 + u * 3 - i, '#f4f1ec', { lw: 1.4, light: false, sd: 1 });
    }

    // The wind-up key, turning. Everyone is too polite to mention it.
    const cw = Math.cos(turn), sw = Math.max(0.2, Math.abs(cw));
    limb(ctx, [[-10, -51], [-10, -58]], 3, shade(D.brass, -0.1));
    const lobes = cw >= 0 ? [-1, 1] : [1, -1];
    for (const s of lobes) {
      const lx = -10 + s * 5.4 * cw;
      ellipse(ctx, lx, -62, 4.6 * sw, 4.3, s * cw > 0 ? D.gold : shade(D.gold, -0.18), { sd: 1.2, ld: 0.8, lw: 2 });
      if (sw > 0.45) dot(ctx, lx, -62, 1.3 * sw, D.goldDark);
    }
    circle(ctx, -10, -62, 2.1, D.gold, { lw: 1.6, light: false, sd: 0.6 });

    // The neck, in hoops, and the head.
    limb(ctx, [[13, -44], [22, -57]], 10, D.iron);
    for (const u of [0.3, 0.65]) line(ctx, [[lerp(13, 22, u) - 4.5, lerp(-44, -57, u) - 2.5], [lerp(13, 22, u) + 4.5, lerp(-44, -57, u) + 2.5]], D.ironDark, 1.3);
    at(ctx, 23, -58, 0.38 + nod, (c) => {
      rpoly(c, [[-1, -3], [-10, 0], [-2, 3]], 1, D.steelDark, { light: false, sd: 1 });
      const hb = (cc) => roundPath(cc, [[-5, -7.5], [9, -7.5], [20, -1.5], [19, 5], [8, 7.5], [-5, 5.5]], 3.5);
      paint(c, hb, D.iron, { sd: 2.6, ld: 1.4 });
      line(c, [[8, 3.6], [18.5, 3.2]], D.ironDark, 1.2);
      rivet(c, 1, -4, 1); rivet(c, 1, 3, 1);
      circle(c, 8, -2, 3.3, D.lamp, { lw: 1.8, light: '#fff6c8', shade: '#e8a92a', sd: 1 });
      dot(c, 9, -2, 1.3, OUTLINE);
      dot(c, 17.5, 0.5, 0.9, OUTLINE);
      // A goat beard of steel wool, because every dwarf has one.
      blob(c, 13, 10, 4.6, 5.6, '#b7bdc2', { lumps: 7, wobble: 0.22, seed: 3, sd: 1.4, ld: 0.7, lw: 1.8 });
      for (const [x, y] of [[11.5, 8], [14, 11], [12, 12.5]]) line(c, [[x, y], [x + 1.5, y + 1]], '#8c949b', 1);
      // Curly brass horns, front and center for doors.
      limb(c, [[2, -6], [-4, -13], [-11, -11], [-12, -4], [-7, -2], [-6.5, -6.5]], 4, D.brass, { smooth: true, light: true });
    });
    leg(17, 0, true, true);
    leg(-15, 0.5, true, false);
    ctx.restore();
  },
};

// ---------------------------------------------------------------------------------------------------
// The Boulder Chucker: an iron cart, a spring, and a giant spoon. The boulder is nervous.
// ---------------------------------------------------------------------------------------------------

// An iron wheel: a solid disk with rivets that turn, and a gold hub.
function ironWheel(c, x, y, r, spin, far = false) {
  const m = far ? shade(D.iron, -0.2) : D.iron;
  circle(c, x, y, r, m, { sd: 2, ld: 1.2 });
  circle(c, x, y, r * 0.62, shade(m, -0.12), { lw: 1.4, light: false, shade: false });
  for (let i = 0; i < 6; i++) { const a = spin + (i / 6) * TAU; rivet(c, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, 0.9); }
  circle(c, x, y, Math.max(2, r * 0.28), far ? shade(D.gold, -0.2) : D.gold, { lw: 1.6, sd: 0.8, light: false });
}

// A small dwarf in a bobble hat who works the machines.
function crewDwarf(ctx, x, y, col, pose, extra = {}, s = 0.8) {
  const look = dwarfLook(col, { beardColor: BEARD.brown, beardLen: 1.7, hat: bobbleHat(col), ...extra });
  at(ctx, x, y, 0, (c) => folk(c, look, pose), s);
}

const chucker = {
  w: 116, h: 98,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, walk = p.anim === 'walk', atk = p.anim === 'attack';
    const spin = walk ? t * TAU : 0;
    const REST = -0.92, HIT = 0.32;
    let ang = REST + (p.anim === 'idle' ? wave(t) * 0.012 : 0);
    if (atk) {
      if (t < 0.42) ang = REST - ease(t / 0.42) * 0.12 + Math.sin(t * 60) * 0.012;
      else if (t < 0.5) ang = lerp(REST - 0.12, HIT, easeIn((t - 0.42) / 0.08));
      else if (t < 0.62) ang = HIT - Math.sin(((t - 0.5) / 0.12) * Math.PI) * 0.14;
      else ang = lerp(HIT, REST, ease((t - 0.62) / 0.38));
    }
    const loaded = !atk || t < 0.5 || t > 0.86;
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 0.8 : 0;

    ironWheel(ctx, -18, -11, 9.5, spin + 0.4, true);
    ironWheel(ctx, 20, -11, 9.5, spin + 0.4, true);
    ctx.save();
    ctx.translate(0, bob);
    // The cart: oak planks with iron corners, and a panel in the player color.
    const cart = (c) => rrectPath(c, -33, -33, 64, 18, 3);
    paint(ctx, cart, D.wood, { sd: 3, ld: 1.4 });
    clipped(ctx, cart, (c) => { line(c, [[-33, -24], [31, -24]], shade(D.wood, -0.3), 1.1); });
    paint(ctx, cart, null);
    rrect(ctx, -13, -31, 26, 13, 2.5, col.main, { shade: col.dark, light: col.light, sd: 2 });
    for (const [x, y] of [[-10, -28], [10, -28], [-10, -21], [10, -21]]) rivet(ctx, x, y, 0.9, D.goldDark);
    for (const x of [-33, 26]) rrect(ctx, x, -34, 7, 20, 1.5, D.ironDark, { lw: 2, light: false, sd: 1 });
    // The post and the pivot.
    rpoly(ctx, [[-6, -32], [10, -32], [6, -45], [-2, -45]], 2, D.stoneDark, { sd: 2, ld: 1 });
    const pv = [2, -44], L = 33;
    const along = (d) => [pv[0] + Math.sin(ang) * d, pv[1] - Math.cos(ang) * d];
    // The winch and the rope that holds the arm back until it does not.
    if (!atk || t < 0.46 || t > 0.62) line(ctx, [[-30, -20], along(25)], ROPE, 1.3);
    circle(ctx, -30, -20, 4.4, D.darkwood, { sd: 1.4, ld: 0.8 });
    const crank = atk && t > 0.62 ? t * 40 : 0.8;
    limb(ctx, [[-30, -20], [-30 + Math.cos(crank) * 5.5, -20 + Math.sin(crank) * 5.5]], 1.8, D.ironDark, { lw: 1.4 });
    // The spring that does the throwing.
    spring(ctx, [24, -33], along(15), 6, 3.4, D.steel, 2.4);
    // The arm: a giant soup spoon, riveted.
    const tip = along(L);
    limb(ctx, [pv, tip], 4.6, D.wood, { light: true });
    rivet(ctx, ...along(10), 1);
    rivet(ctx, ...along(22), 1);
    at(ctx, tip[0], tip[1], ang, (c) => {
      if (loaded) {
        rock(c, 0, -6, 7.5, '#9d968b', 5);
        // The boulder's face. It did not ask for this.
        at(c, 1, -6.5, -ang, (f) => { eyes(f, 1.5, -1, { gap: 3.4, r: 1.05, brow: -1 }); mouth(f, 2.2, 2.6, 'o', 1.4); });
      }
      paint(c, (cc) => { cc.moveTo(-9.5, -4); cc.quadraticCurveTo(-9.5, 6.5, 0, 6.5); cc.quadraticCurveTo(9.5, 6.5, 9.5, -4); cc.quadraticCurveTo(0, -1.5, -9.5, -4); cc.closePath(); }, D.steel, { sd: 1.8, ld: 1 });
    });
    circle(ctx, pv[0], pv[1], 3.4, D.brass, { sd: 1, lw: 2 });
    // A pennant at the front, so the boulder knows whose side it is on.
    pole(ctx, 28, -62, -33, { w: 2.2 });
    flag(ctx, 29, -62, 16, 10, col.main, walk ? t * 2 : t, { shape: 'pennant', dark: col.dark, light: col.light, amp: 1.6 });
    ctx.restore();

    // The crew: pushes when it rolls, plugs his ears for the throw, cheers, then winds it back.
    let pose;
    if (walk) {
      pose = walkPose(t, { ...WADDLE, swing: 0, lean: 0.25 });
      pose.nearHand = [11, -9]; pose.farHand = [10, -10];
    } else if (atk && t >= 0.5 && t < 0.72) {
      pose = { ...idlePose(0), nearHand: [5, -21], farHand: [-4, -20], eyes: 'happy', mouth: 'grin', bob: -2 };
    } else if (atk && t >= 0.72) {
      pose = { ...idlePose(0), nearHand: [11 + Math.cos(crank) * 2, -12 + Math.sin(crank) * 2], farHand: [10, -12], lean: 0.12, brow: 1, mouth: 'grit' };
    } else if (atk) {
      pose = { ...idlePose(0), nearHand: [-4, -21], farHand: [6, -22], eyes: 'shut', mouth: 'flat', headY: 1 };
    } else {
      pose = idlePose(t);
      pose.nearHand = [5, -4]; pose.farHand = [-6, -4];
    }
    crewDwarf(ctx, -43, 0, col, pose);
    ironWheel(ctx, -20, -10, 10.5, spin);
    ironWheel(ctx, 22, -10, 10.5, spin);
  },
};

// ---------------------------------------------------------------------------------------------------
// Gerald, the giant mole from the Deep Dig, summoned for sieges. Round, velvety, and very polite. He
// wears his spectacles for reading and his hard hat for everything else, and he digs through walls
// with both paws, saying sorry the whole time. His dungarees were a present from the miners.
// ---------------------------------------------------------------------------------------------------

const MOLE = { fur: '#79665d', furLight: '#a08c81', pink: '#ffb3c1', claw: '#fff1ea', nose: '#ff9fb0', glass: '#e6f6fb' };

// A big pink digging paw: a broad palm with four long claws, pointing along +x.
function molePaw(c, x, y, rot, far = false) {
  at(c, x, y, rot, (k) => {
    const pink = far ? shade(MOLE.pink, -0.14) : MOLE.pink, claw = far ? shade(MOLE.claw, -0.12) : MOLE.claw;
    for (let i = 0; i < 4; i++) {
      const v = i - 1.5, a = v * 0.28;
      const base = [5, v * 3.9], tip = [base[0] + Math.cos(a) * 12.5, base[1] + Math.sin(a) * 12.5 + 1.5];
      horn(k, base, [base[0] + Math.cos(a) * 7, base[1] + Math.sin(a) * 7 - 1], tip, 4.6, claw, { sd: 1, ld: 0.6, lw: 2 });
    }
    ellipse(k, 0, 0, 9, 8.6, pink, { shade: shade(pink, -0.2), sd: 2.2, ld: 1.2 });
    for (const v of [-1, 0, 1]) dot(k, 3.6, v * 3.7, 1.2, shade(pink, -0.28));
  });
}

// A short, chubby mole arm from the shoulder s to the wrist e: fat where it leaves the body, thinner at
// the wrist, where the paw goes over it. Not a tube. Moles do not have tubes.
function furArm(c, s, e, w0, w1, fill) {
  const dx = e[0] - s[0], dy = e[1] - s[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, a = Math.atan2(dy, dx);
  paint(c, (b) => {
    b.moveTo(s[0] + nx * w0 / 2, s[1] + ny * w0 / 2);
    b.quadraticCurveTo((s[0] + e[0]) / 2 + nx * w0 * 0.56, (s[1] + e[1]) / 2 + ny * w0 * 0.56, e[0] + nx * w1 / 2, e[1] + ny * w1 / 2);
    b.arc(e[0], e[1], w1 / 2, a + Math.PI / 2, a - Math.PI / 2, true);
    b.quadraticCurveTo((s[0] + e[0]) / 2 - nx * w0 * 0.5, (s[1] + e[1]) / 2 - ny * w0 * 0.5, s[0] - nx * w0 / 2, s[1] - ny * w0 / 2);
    b.arc(s[0], s[1], w0 / 2, a - Math.PI / 2, a + Math.PI / 2, true);
    b.closePath();
  }, fill, { shade: shade(fill, -0.2), light: MOLE.furLight, sd: 2.6, ld: 1.2 });
}

// A little pink foot with three nubbly toes. The toes are for balance, mostly.
function moleFoot(c, x, y, far) {
  const pink = far ? shade(MOLE.pink, -0.16) : MOLE.pink;
  for (const dx of [3, 6, 8.6]) ellipse(c, x + dx, y - 1.6 - (dx - 6) * 0.2, 2, 1.6, shade(MOLE.claw, far ? -0.12 : 0), { lw: 1.6, light: false, sd: 0.6 });
  ellipse(c, x, y - 3.4, 7.5, 3.8, pink, { sd: 1.4, ld: 0.8 });
}

const geraldArt = {
  w: 124, h: 104,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, walk = p.anim === 'walk', atk = p.anim === 'attack';
    const k = atk ? strike(t) : 0, a = t * TAU;
    // The body moves about the ground under his middle. Paws are [x, y, turn], in body space.
    let bob = 0, tip = 0, squash = 0, nF = [10, 0], fF = [-16, 0], twitch = 0, mood = 'smile', nod = 0;
    let nP = [33, -21, 0.3], fP = [38, -33, -0.1], high = false;
    if (walk) {
      // A shuffle: tiny steps, a lot of wiggle, and paws that paddle as if the air were soil.
      const s = Math.sin(a), cc = Math.cos(a);
      nF = [10 + s * 5, -Math.max(0, cc) * 3.2];
      fF = [-16 - s * 5, -Math.max(0, -cc) * 3.2];
      bob = -2 * (0.5 + 0.5 * Math.cos(2 * a));
      tip = s * 0.045;
      nod = Math.cos(2 * a) * 0.04;
      nP = [33 + s * 2.5, -21 - cc * 3, 0.3 + s * 0.2];
      fP = [38 - s * 2.5, -33 + cc * 3, -0.1 - s * 0.2];
    } else if (atk) {
      // Both paws up high to wind up, leaning back, then down through the wall in one big swipe.
      const u = Math.abs(k);
      if (k < 0) {
        // The near paw goes up behind his head (see below), so his face stays in view.
        const e = 1 - (1 - u) * (1 - u);
        nP = [lerp(33, 42, e), lerp(-21, -66, e), lerp(0.3, -1.0, e)];
        fP = [lerp(38, 30, u), lerp(-33, -68, u), lerp(-0.1, -1.4, u)];
        high = u > 0.3;
        mood = u > 0.5 ? 'grit' : 'smile';
      } else {
        nP = [lerp(33, 41, u), lerp(-21, -16, u), lerp(0.3, 1.05, u)];
        fP = [lerp(38, 41.5, u), lerp(-33, -30, u), lerp(-0.1, 0.85, u)];
        mood = u > 0.5 ? 'open' : 'smile';
      }
      tip = k * (k < 0 ? 0.16 : 0.08);
      nod = k * 0.08;
      squash = k < 0 ? -k * 0.04 : -k * 0.03;
      nF = [10 + Math.max(0, k) * 3, 0];
    } else {
      const b = wave(t);
      bob = -b * 0.8; squash = b * 0.02; twitch = b;
    }
    const fur = MOLE.fur, furDark = shade(fur, -0.2);

    moleFoot(ctx, fF[0], fF[1], true);
    ctx.save();
    ctx.translate(0, bob);
    ctx.rotate(tip);
    ctx.scale(1 + squash, 1 - squash);

    // A stubby pink tail.
    limb(ctx, [[-38, -15], [-45, -14], [-48, -17]], 4, MOLE.pink, { smooth: true });

    // The body: round, and velvety, with a sheen like a good pair of slippers.
    const body = (b) => ellipsePath(b, -8, -31, 33, 28.5);
    paint(ctx, body, fur, { shade: furDark, light: MOLE.furLight, sd: 5, ld: 3 });
    // The dungarees, in the player color: trousers up past his middle, and a bib up the front.
    clipped(ctx, body, (c) => {
      const legs = (b) => { b.moveTo(-50, -34); b.quadraticCurveTo(-8, -27, 30, -35); b.lineTo(30, 10); b.lineTo(-50, 10); b.closePath(); };
      paint(c, legs, col.main, { shade: col.dark, light: col.light, sd: 4, ld: 2 });
      for (const x of [-32, -4]) line(c, [[x, -28], [x - 1, -5]], col.dark, 1.3);
    });
    paint(ctx, body, null);
    for (let i = 0; i < 4; i++) { const x = -32 + i * 8, y = -52 + Math.abs(i - 1.5) * 3; line(ctx, [[x, y], [x - 1.5, y + 3]], shade(fur, -0.32), 1.2); }
    limb(ctx, [[2, -47], [-12, -58], [-24, -60]], 4.4, col.main, { smooth: true });
    rpoly(ctx, [[0, -48], [17, -46], [18, -26], [0, -24]], 3, col.main, { shade: col.dark, light: col.light, sd: 2.2 });
    circle(ctx, 3.5, -44.5, 2, D.brass, { lw: 1.4, light: false, sd: 0.6 });
    // A worm lives in the hip pocket. They are friends. It has come up to see what the noise is.
    const wy = atk ? -2 * Math.max(0, -k) : walk ? Math.sin(a * 2) * 0.6 : 0;
    limb(ctx, [[-17.5, -21], [-18.2, -27.5 + wy], [-16, -30.5 + wy]], 3.8, MOLE.pink, { smooth: true, lw: 1.8 });
    for (const y of [-24.5, -27]) line(ctx, [[-19.6, y + wy * 0.5], [-16.6, y + wy * 0.5]], shade(MOLE.pink, -0.25), 0.9);
    circle(ctx, -14.6, -31.4 + wy, 2.7, MOLE.pink, { lw: 1.8, light: false, sd: 0.9 });
    dot(ctx, -13.9, -32.2 + wy, 0.7, OUTLINE);
    line(ctx, [[-14.6, -30.2 + wy], [-13.6, -29.7 + wy], [-12.6, -30.2 + wy]], OUTLINE, 0.9);
    // The pocket: a patch with a round bottom, sewn on, open at the top.
    paint(ctx, (b) => { b.moveTo(-24, -24); b.lineTo(-11, -24); b.lineTo(-11, -18); b.quadraticCurveTo(-11, -13.5, -17.5, -13.5); b.quadraticCurveTo(-24, -13.5, -24, -18); b.closePath(); },
      col.dark, { lw: 1.8, light: false, shade: false });
    for (let x = -22.6; x < -12; x += 2.6) line(ctx, [[x, -22.4], [x + 1.2, -22.4]], col.light, 1);

    // The far paw, held up in front of his chest.
    furArm(ctx, [17, -38], [fP[0] - 3, fP[1] + 1], 15, 9, shade(fur, -0.12));
    molePaw(ctx, fP[0], fP[1], fP[2], true);
    // The near paw, on a short, strong arm: behind his head while it is up in the air.
    const nearPaw = () => { furArm(ctx, [19, -32], [nP[0] - 3, nP[1] + 1], 16, 9.5, fur); molePaw(ctx, nP[0], nP[1], nP[2]); };
    if (high) nearPaw();

    // The head: big and round, and a long snout with a pink nose that twitches.
    at(ctx, 20, -48, nod, (h) => {
      const nx = 31 + twitch * 0.6;
      paint(h, (b) => ellipsePath(b, 0, 0, 19, 18), fur, { shade: furDark, light: MOLE.furLight, sd: 3.4, ld: 2.2 });
      // The snout grows out of the face, so only its outer edge gets a line.
      const edge = (b) => { b.moveTo(6, -9); b.quadraticCurveTo(20, -8, nx - 2, -2); b.quadraticCurveTo(nx + 1, 5, nx - 4, 7.5); b.quadraticCurveTo(16, 10, 6, 7); };
      paint(h, (b) => { edge(b); b.closePath(); }, fur, { shade: furDark, light: MOLE.furLight, sd: 2.4, ld: 1.4, outline: false });
      paint(h, edge, null);
      ellipse(h, 5, 6.5, 4, 2.4, alpha('#ff7f8f', 0.45), { outline: false, light: false, shade: false });
      if (mood === 'open') ellipse(h, 17, 8.6, 3.2, 2.8, '#7a2e2a', { lw: 1.6, light: false, shade: false });
      else if (mood === 'grit') rrect(h, 14, 7, 6.5, 2.8, 1, '#fffdf5', { lw: 1.4, light: false, shade: false });
      else {
        mouth(h, 17, 7.6, 'smile', 2.6);
        rrect(h, 15.8, 8.2, 2.6, 2.8, 0.6, '#fffdf5', { lw: 1.1, light: false, shade: false });
      }
      for (const [y0, y1] of [[2.5, -2.5], [4, 4.5], [5.5, 10.5]]) line(h, [[nx - 9, y0], [nx + 8, y1]], alpha(OUTLINE, 0.7), 1);
      ellipse(h, nx, 2, 5.6, 5, MOLE.nose, { shade: shade(MOLE.nose, -0.2), light: '#ffd3dc', sd: 1.4, ld: 1 });
      dot(h, nx + 2.2, 3, 0.9, shade(MOLE.nose, -0.45));
      // Tiny eyes, behind tiny spectacles. He can see you. Mostly. The glass first, then the eyes on
      // it so they show, then the rims and a glint.
      const lenses = [[6.2, -2.6, 3.6], [12.9, -2.4, 3.1]];
      line(h, [[-6, -4], [2.6, -3.5]], D.goldDark, 1.3);
      line(h, [[9.8, -2.6], [9.9, -2.6]], D.goldDark, 1.4);
      for (const [x, y, r] of lenses) circle(h, x, y, r, alpha(MOLE.glass, 0.55), { outline: false, light: false, shade: false });
      eyes(h, 9.55, -2.3, { gap: 6.7, r: 1.5, happy: mood === 'open', shut: mood === 'grit' });
      for (const [x, y, r] of lenses) {
        circle(h, x, y, r, null, { line: D.goldDark, lw: 1.5 });
        line(h, [[x + r * 0.2, y - r * 0.7], [x + r * 0.6, y - r * 0.35]], alpha('#ffffff', 0.9), 0.9);
      }
      // The hard hat with the candle, the same as the miners wear. He had it made specially.
      at(h, -1, -7, 0.04, (hh) => candleHat(t, col)(hh, { r: 12.5 }));
    });

    if (!high) nearPaw();

    // The swipe: claw marks in the air, and some wall coming off.
    if (atk && t >= 0.5 && t < 0.75) {
      const fade = t < 0.6 ? 1 : 0.5;
      for (const dx of [0, 4.5, 9]) line(ctx, [[45 + dx, -39 + dx * 0.3], [50 + dx, -30 + dx * 0.3], [51 + dx * 0.6, -18]], alpha('#ffffff', 0.85 * fade), 2, { smooth: true });
      for (const [x, y, r, sd] of [[54, -50, 3, 2], [53, -12, 2.6, 5], [47, -58, 2.2, 7]]) rock(ctx, x + (1 - fade) * 3, y, r, '#b3ab9f', sd);
    }
    ctx.restore();
    moleFoot(ctx, nF[0], nF[1], false);
  },
};

// ---------------------------------------------------------------------------------------------------
// Buildings: shared bits
// ---------------------------------------------------------------------------------------------------

// A block of stone with mortar lines, shaded along its foot and right end.
function block(ctx, build, x0, y0, x1, y1, fill = D.stone, o = {}) {
  paint(ctx, build, fill, { sd: o.sd ?? 4, ld: 2 });
  stones(ctx, build, x0, y0, x1, y1, { size: o.size ?? 9, color: alpha(shade(fill, -0.6), 0.38) });
  paint(ctx, build, null);
}

// A stone chimney with a cap. Tilted a little, because nobody here owns a level.
function chimney(ctx, x, y, w, h, tilt = 0) {
  at(ctx, x, y, tilt, (c) => {
    block(c, (b) => rrectPath(b, -w / 2, -h, w, h + 4, 1.5), -w / 2, -h, w / 2, 4, D.stoneDark, { size: 6, sd: 2 });
    rrect(c, -w / 2 - 2.5, -h - 4, w + 5, 5.5, 1.5, shade(D.stoneDark, -0.15), { light: false, sd: 1.2 });
  });
}

// A round window with a warm light in it and shutters in the player color.
function roundWindow(ctx, x, y, r, col) {
  rrect(ctx, x - r * 2.1, y - r, r * 0.95, r * 2, 1.5, col.main, { shade: col.dark, light: false, sd: 1.2, lw: 2 });
  rrect(ctx, x + r * 1.15, y - r, r * 0.95, r * 2, 1.5, col.main, { shade: col.dark, light: false, sd: 1.2, lw: 2 });
  circle(ctx, x, y, r + 2.4, D.darkwood, { sd: 1.4, ld: 0.8 });
  circle(ctx, x, y, r, '#ffd77a', { shade: '#f0a93a', light: false, sd: r * 0.4, lw: 1.8 });
  line(ctx, [[x - r, y], [x + r, y]], D.darkwood, 1.4);
  line(ctx, [[x, y - r], [x, y + r]], D.darkwood, 1.4);
}

// A little goat, for grazing on roofs. Real goats are not wound up. They are just like that.
function goat(ctx, x, y, s, nibble = 0) {
  at(ctx, x, y, 0, (c) => beast(c, {
    coat: '#f3efe6', mane: '#d8d1c4', hoof: '#5a4a40', bodyLen: 30, bodyH: 15, legLen: 11, legW: 4.4,
    neckLen: 9, neckW: 7, neckAngle: 0.25 + nibble, headLen: 12, headH: 8, headAngle: 1.05, ears: 'pointy', tail: 'short', maneStyle: 'none',
    headGear: (h) => {
      limb(h, [[0, -4], [-4, -9], [-8, -8]], 2.4, '#b9ab93', { smooth: true });
      soft(h, [[9, 3], [12, 4], [11, 10], [8.5, 7]], '#e8e1d4', { lw: 1.6, light: false, sd: 0.8 });
    },
  }, { bob: 0 }), s);
}

// ---------------------------------------------------------------------------------------------------
// The Hall Under the Hill: a great door in a grassy mound, with chimneys and a goat on top.
// ---------------------------------------------------------------------------------------------------

function hall(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The chimneys and the turret stand on the hill, so they go first and the grass hides their feet.
  chimney(ctx, -66, -122, 15, 36, -0.05);
  chimney(ctx, 82, -96, 13, 26, 0.07);
  const tur = (c) => rrectPath(c, 20, -196, 36, 82, 3);
  block(ctx, tur, 20, -196, 56, -114, D.stone, { size: 8, sd: 5 });
  rrect(ctx, 34.5, -180, 7, 16, 3.5, '#3a3340', { shade: false, light: false, lw: 2 });
  // The turret wears a horned helmet, like everybody else here.
  horn(ctx, [22, -206], [6, -206], [8, -230], 9, D.horn);
  horn(ctx, [54, -206], [70, -206], [68, -230], 9, D.horn);
  const dome = (c) => { c.moveTo(14, -198); c.bezierCurveTo(15, -236, 61, -236, 62, -198); c.closePath(); };
  paint(ctx, dome, col.main, { shade: col.dark, light: col.light, sd: 6, ld: 2.4 });
  line(ctx, [[38, -225], [38, -201]], col.dark, 1.6);
  rrect(ctx, 12, -203, 52, 8, 2, D.gold, { shade: D.goldDark, light: D.goldLight, sd: 2 });
  for (const x of [18, 28, 38, 48, 58]) dot(ctx, x, -199, 1.2, D.goldDark);

  // The hill.
  const hill = (c) => smoothPath(c, [[-118, 8], [-118, -46], [-100, -108], [-56, -150], [0, -166], [54, -154], [98, -112], [118, -52], [118, 8]]);
  paint(ctx, hill, D.grass, { shade: D.grassDark, sd: 12, light: shade(D.grass, 0.28), ld: 3 });
  clipped(ctx, hill, (c) => {
    c.fillStyle = alpha(D.grassDark, 0.55);
    c.beginPath(); ellipsePath(c, 108, -40, 60, 140); c.fill();
    // Rocks poking through, and grass that never gets mowed.
    for (const [x, y, r, sd] of [[-96, -22, 13, 3], [104, -18, 11, 7], [-34, -140, 8, 4], [70, -128, 7, 9]]) rock(c, x, y, r, '#a49e94', sd);
  });
  paint(ctx, hill, null);
  for (const [x, y] of [[-106, -74], [-80, -120], [-20, -158], [90, -84], [110, -40], [-110, -12]]) {
    for (let i = -1; i <= 1; i++) limb(ctx, [[x + i * 2, y + 2], [x + i * 3.4, y - 3.5 + Math.abs(i)]], 1.8, D.grassDark, { lw: 1.4 });
  }
  for (const [x, y, f] of [[-84, -60, '#fffdf5'], [-76, -52, '#ffd43b'], [84, -66, '#ff8fc0'], [92, -58, '#fffdf5'], [-48, -128, '#ffd43b']]) circle(ctx, x, y, 2.2, f, { lw: 1.2, light: false, shade: false });

  // A goat on the roof. It came with the hill.
  goat(ctx, -24, -158, 0.66, 0);

  // A dry-stone wall along the foot of the hill, to keep the hill in.
  const footing = (c) => roundPath(c, [[-117, 4, 3], [117, 4, 3], [114, -12, 5], [-114, -12, 5]]);
  block(ctx, footing, -117, -12, 117, 4, D.stoneDark, { size: 8, sd: 3 });

  // Round windows, lit. Somebody is home, and somebody is baking.
  roundWindow(ctx, -96, -48, 8, col);
  roundWindow(ctx, 96, -48, 8, col);

  // Banners either side of the gate.
  const hammer = (c, w) => {
    limb(c, [[0, 4], [0, -2]], 1.8, D.goldDark);
    rrect(c, -w * 0.22, -w * 0.28, w * 0.44, w * 0.2, 1, D.gold, { lw: 1.2, light: false, sd: 0.6 });
  };
  for (const x of [-68, 68]) {
    limb(ctx, [[x - 15, -118], [x - 15, -112]], 2, D.darkwood);
    limb(ctx, [[x + 15, -118], [x + 15, -112]], 2, D.darkwood);
    banner(ctx, x, -114, 26, 58, col.main, { foot: 'notch', shade: col.dark, emblem: hammer, bar: D.darkwood });
  }

  // The gate: a stone arch with big blocks, and under it the great door in the player color.
  const arch = (c) => { c.moveTo(-50, 4); c.lineTo(-50, -66); c.arc(0, -66, 50, Math.PI, 0); c.lineTo(50, 4); c.closePath(); };
  paint(ctx, arch, D.stone, { sd: 4, ld: 2 });
  clipped(ctx, arch, (c) => {
    c.strokeStyle = alpha(shade(D.stone, -0.6), 0.45); c.lineWidth = 1.3; c.beginPath();
    for (let i = 0; i <= 8; i++) { const a = Math.PI + (i / 8) * Math.PI; c.moveTo(Math.cos(a) * 36, -66 + Math.sin(a) * 36); c.lineTo(Math.cos(a) * 52, -66 + Math.sin(a) * 52); }
    for (const y of [-50, -30, -10]) { c.moveTo(-52, y); c.lineTo(-36, y); c.moveTo(36, y); c.lineTo(52, y); }
    c.stroke();
  });
  paint(ctx, arch, null);
  const doorway = (c) => { c.moveTo(-36, 2); c.lineTo(-36, -66); c.arc(0, -66, 36, Math.PI, 0); c.lineTo(36, 2); c.closePath(); };
  paint(ctx, doorway, col.main, { shade: col.dark, light: col.light, sd: 5, ld: 2.4 });
  clipped(ctx, doorway, (c) => {
    for (const x of [-24, -12, 12, 24]) line(c, [[x, 4], [x, -104]], col.dark, 1.3);
    for (const y of [-22, -64]) {
      c.fillStyle = D.ironDark; c.fillRect(-40, y - 3.5, 80, 7);
      for (let x = -30; x <= 30; x += 10) rivet(c, x, y, 1.4, D.gold);
    }
  });
  paint(ctx, doorway, null);
  line(ctx, [[0, 2], [0, -102]], OUTLINE, 2);
  for (const s of [-1, 1]) {
    circle(ctx, s * 7, -43, 4.5, null, { lw: 2.6, line: D.goldDark });
    circle(ctx, s * 7, -48.5, 1.8, D.gold, { lw: 1.4, light: false });
  }
  // The keystone is a stone dwarf, with a stone beard, keeping an eye on the door.
  at(ctx, 0, -118, 0, (c) => {
    circle(c, 0, 0, 13, D.stone, { sd: 3, ld: 1.6 });
    soft(c, [[-12, 2], [-10, 16], [-2, 24], [6, 20], [12, 14], [12, 3], [4, 5], [-4, 5]], shade(D.stone, 0.06), { sd: 2.4, ld: 1.2 });
    for (const x of [-4, 2, 7]) line(c, [[x, 9], [x - 0.5, 18]], shade(D.stone, -0.3), 1.2);
    eyes(c, 0, -2, { gap: 8, r: 1.6, shut: true, color: shade(D.stone, -0.55) });
    ellipse(c, 0, 3, 3.6, 3, D.stone, { sd: 1, light: false });
    const helm = (h) => { h.moveTo(-14, -4); h.bezierCurveTo(-14, -21, 14, -21, 14, -4); h.closePath(); };
    paint(c, helm, D.stoneDark, { sd: 2, ld: 1.2 });
    rrect(c, -15, -7, 30, 4.5, 1.5, D.gold, { sd: 1, ld: 0.6 });
  });
  // Steps, and a doormat in the player color that says, in runes, wipe your boots.
  rrect(ctx, -46, -3, 92, 7, 2, D.stoneDark, { light: false, sd: 2 });
  rrect(ctx, -16, -5, 32, 4.5, 1.5, col.light, { lw: 1.8, light: false, shade: col.main, sd: 1.2 });
  for (const x of [-10, -4, 2, 8]) line(ctx, [[x, -3.5], [x + 2.5, -1.5]], col.dark, 1);
  // Lanterns by the door.
  for (const s of [-1, 1]) {
    limb(ctx, [[s * 52, -74], [s * 58, -74]], 1.8, D.ironDark);
    rrect(ctx, s * 58 - 3.5, -74, 7, 9, 2, D.lamp, { lw: 1.8, light: '#fff6c8', shade: '#e8a92a', sd: 1.4 });
  }

  cracks(ctx, hurt, [[-46, -110, 30, 40], [16, -110, 30, 40], [-44, -60, 14, 50], [30, -60, 14, 50], [22, -200, 32, 60], [-110, -90, 40, 50]], 13);
}

const keepArt = {
  w: 240, h: 260,
  draw(ctx, p) { rising(ctx, p, 200, 220, (c) => hall(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 38, -226, 22, p.color, loop(p.time, 1.3), { w: 22, fh: 12 });
    smoke(ctx, -66, -164, p.time, 0.5, '#d8d2ca');
    smoke(ctx, 82, -128, p.time + 0.9, 0.4, '#d8d2ca');
    if (p.hurt > 0.4) { smoke(ctx, -30, -100, p.time + 0.3, p.hurt); smoke(ctx, 40, -180, p.time + 1.1, p.hurt); }
  },
};

// ---------------------------------------------------------------------------------------------------
// The Mead Hall: a longhouse with a roof in the player color, goat-horn gables, and a big mug.
// ---------------------------------------------------------------------------------------------------

function meadHall(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  chimney(ctx, 22, -86, 11, 26, 0.04);
  // Walls: dark planks on a stone footing.
  const wall = (c) => rrectPath(c, -40, -56, 80, 56, 2);
  paint(ctx, wall, D.darkwood, { sd: 3, ld: 1.4 });
  clipped(ctx, wall, (c) => { for (let x = -32; x < 40; x += 8) line(c, [[x, -56], [x, 0]], shade(D.darkwood, -0.3), 1.2); });
  paint(ctx, wall, null);
  block(ctx, (c) => rrectPath(c, -43, -11, 86, 11, 2), -43, -11, 43, 0, D.stone, { size: 11, sd: 2 });

  // The roof: tall, steep, and tiled in the player color.
  const roof = (c) => roundPath(c, [[-56, -50, 3], [56, -50, 3], [38, -98, 4], [-38, -98, 4]]);
  paint(ctx, roof, col.main, { shade: col.dark, light: col.light, sd: 5, ld: 2 });
  clipped(ctx, roof, (c) => {
    for (let i = 1; i <= 4; i++) {
      const y = -98 + i * 10;
      for (let x = -60 + (i % 2) * 5; x < 60; x += 10) {
        c.beginPath(); c.arc(x, y - 4, 5, 0.15 * Math.PI, 0.85 * Math.PI);
        c.lineWidth = 1.2; c.strokeStyle = shade(col.main, -0.32); c.stroke();
      }
    }
  });
  paint(ctx, roof, null);
  beam(ctx, -40, -98, 40, -98, 5, D.wood, { light: false });
  // Crossed gable boards at each end, carved into goat horns.
  for (const s of [-1, 1]) {
    const x = s * 38;
    beam(ctx, x - s * 10, -84, x + s * 5, -110, 4, D.wood);
    beam(ctx, x + s * 8, -86, x - s * 4, -110, 4, D.wood);
    limb(ctx, [[x + s * 5, -110], [x + s * 10, -114], [x + s * 12, -109], [x + s * 9, -106]], 2.6, D.horn, { smooth: true });
    limb(ctx, [[x - s * 4, -110], [x - s * 9, -114], [x - s * 11, -109], [x - s * 8, -106]], 2.6, D.horn, { smooth: true });
  }
  rrect(ctx, -9, -86, 18, 10, 2, '#3a3340', { light: false, shade: false, lw: 2 });
  rrect(ctx, -9, -86, 18, 10, 2, alpha(D.lamp, 0.85), { outline: false, light: false, shade: false });

  // Shields on the wall, and the door.
  for (const x of [-26, 26]) {
    circle(ctx, x, -30, 8, D.steelDark, { sd: 1.6, ld: 1 });
    circle(ctx, x, -30, 6, D.rust, { shade: D.rustDark, light: D.rustLight, lw: 1.4, sd: 1.6 });
    circle(ctx, x, -30, 2.4, D.gold, { lw: 1.4, light: false, sd: 0.6 });
  }
  const dr = (c) => { c.moveTo(-10, 0); c.lineTo(-10, -24); c.arc(0, -24, 10, Math.PI, 0); c.lineTo(10, 0); c.closePath(); };
  paint(ctx, dr, D.wood, { sd: 2.4 });
  clipped(ctx, dr, (c) => { line(c, [[0, 0], [0, -34]], shade(D.wood, -0.35), 1.2); c.fillStyle = D.ironDark; c.fillRect(-11, -26, 22, 3.2); c.fillRect(-11, -10, 22, 3.2); });
  paint(ctx, dr, null);
  circle(ctx, 4, -16, 1.6, D.gold, { lw: 1.2, light: false, shade: false });

  // The sign: a tankard bigger than the door, with a head of foam on it.
  limb(ctx, [[40, -66], [53, -66]], 2.4, D.ironDark);
  line(ctx, [[43, -66], [43, -60]], D.ironDark, 1.2); line(ctx, [[50, -66], [50, -60]], D.ironDark, 1.2);
  at(ctx, 46.5, -50, 0, (c) => {
    limb(c, [[5, -6], [10, -6], [10, 4], [5, 4]], 2.6, D.goldDark);
    rrect(c, -6, -9, 12, 16, 2, D.gold, { shade: D.goldDark, light: D.goldLight, sd: 2 });
    line(c, [[-6, -4], [6, -4]], D.goldDark, 1.1);
    blob(c, 0, -10, 8, 4, '#fffdf5', { lumps: 6, wobble: 0.2, seed: 4, shade: '#e6dfcf', sd: 1.2, ld: 0.6, lw: 1.8 });
  });

  // Barrels by the wall, and a pair of boots. Somebody is having a nap back there.
  for (const [x, y] of [[-47, -1], [-35, -1], [-41, -17]]) {
    rrect(ctx, x - 6, y - 15, 12, 15, 3.5, D.wood, { sd: 2, ld: 1 });
    line(ctx, [[x - 6, y - 11], [x + 6, y - 11]], D.ironDark, 1.3);
    line(ctx, [[x - 6, y - 4], [x + 6, y - 4]], D.ironDark, 1.3);
  }
  for (const dx of [0, 6]) dwarfBoot(D.boots)(ctx, -55 + dx, 1, true);
  for (const [x, y, z] of [[-34, -40, 4], [-28, -48, 5.5]]) line(ctx, [[x, y], [x + z, y], [x, y + z], [x + z, y + z]], '#fffdf5', 1.8);
  cracks(ctx, hurt, [[-36, -52, 24, 30], [10, -52, 24, 30], [-30, -92, 60, 30]], 23);
}

// Ever so slightly better than a regular blob: the kit's blob with shade options passed through.
function blob(ctx, cx, cy, rx, ry, fill, o = {}) {
  paint(ctx, (c) => {
    const pts = [];
    const n = o.lumps ?? 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + hash((o.seed ?? 1) + i * 3.1) * 0.4;
      const kk = 1 + (hash((o.seed ?? 1) * 7 + i) - 0.5) * 2 * (o.wobble ?? 0.12);
      pts.push([cx + Math.cos(a) * rx * kk, cy + Math.sin(a) * ry * kk]);
    }
    smoothPath(c, pts);
  }, fill, o);
}

const barracksArt = {
  w: 120, h: 130,
  draw(ctx, p) { rising(ctx, p, 100, 112, (c) => meadHall(c, p), barracksArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    smoke(ctx, 23, -118, p.time, 0.35, '#d8d2ca');
    if (p.hurt > 0.4) smoke(ctx, -18, -70, p.time + 0.5, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// The Ballista Post: a giant crossbow on a post, a dwarf to wind it, and a banner to say whose.
// ---------------------------------------------------------------------------------------------------

function ballistaPost(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, fired = (p.active || 0) > 0.25;
  // The foot: a squat stone block with iron corners.
  const foot = (c) => roundPath(c, [[-27, 2, 2], [27, 2, 2], [21, -36, 3], [-21, -36, 3]]);
  block(ctx, foot, -27, -36, 27, 2, D.stone, { size: 9, sd: 4 });
  rrect(ctx, -10, -18, 20, 18, 2, '#3a3340', { light: false, shade: false, lw: 2 });
  clipped(ctx, (c) => rrectPath(c, -10, -18, 20, 18, 2), (c) => { for (const x of [-5, 0, 5]) line(c, [[x, -18], [x, 0]], D.ironDark, 2); });
  // The post, and its braces.
  beam(ctx, -19, -34, -6, -72, 4, D.wood);
  beam(ctx, 19, -34, 6, -72, 4, D.wood);
  beam(ctx, 0, -33, 0, -104, 15, D.wood, { light: true });
  for (const y of [-50, -78]) { rrect(ctx, -9, y - 3, 18, 6, 1.5, D.ironDark, { lw: 2, light: false, sd: 1 }); rivet(ctx, -4, y, 1, D.gold); rivet(ctx, 4, y, 1, D.gold); }
  // The deck.
  beam(ctx, -32, -104, 32, -104, 7, D.wood, { light: true });

  // The dwarf who works it, in a bobble hat. Cheers when it fires.
  const pose = fired
    ? { ...idlePose(0), nearHand: [5, -21], farHand: [-4, -20], eyes: 'happy', mouth: 'open', bob: -1.5 }
    : { ...idlePose(0), nearHand: [11, -9], farHand: [9, -10], lean: 0.08, look: 1, brow: 1, mouth: 'flat' };
  crewDwarf(ctx, -21, -107, col, pose, {}, 0.72);

  // The ballista itself, on a swivel.
  limb(ctx, [[2, -107], [2, -114]], 5, D.ironDark);
  at(ctx, 2, -118, -0.1, (c) => {
    const px = 18, back = fired ? 1 : 5;
    const tips = [[px - back, -18], [px - back, 18]];
    line(c, [tips[0], fired ? [px + 2, -2] : [-12, -2], tips[1]], '#f6efe0', 1.4);
    limb(c, [tips[0], [px + 2, -9], [px + 4, 0], [px + 2, 9], tips[1]], 4, D.steelDark, { smooth: true });
    for (const tp of tips) circle(c, tp[0], tp[1], 2, D.brass, { lw: 1.4, light: false, shade: false });
    const stock = (b) => roundPath(b, [[-20, -3.5], [26, -3.5], [26, 3.5], [-20, 3.5]], 2);
    paint(c, stock, D.wood, { sd: 1.6, ld: 0.8 });
    rrect(c, px - 3, -5, 6, 10, 1.5, D.iron, { lw: 1.8, light: false, sd: 1 });
    circle(c, -18, 0, 4, D.iron, { sd: 1, lw: 1.8 });
    limb(c, [[-18, 0], [-22, 5]], 1.8, D.ironDark, { lw: 1.4 });
    if (!fired) {
      limb(c, [[-10, -5.6], [34, -5.6]], 2.4, '#d9b27c', { lw: 1.8 });
      poly(c, [[41, -5.6], [33, -9.5], [33, -1.7]], D.steel, { lw: 1.8, light: false });
      poly(c, [[-10, -5.6], [-14, -9.6], [-7, -9], [-4, -5.6]], col.light, { lw: 1.4, light: false, shade: false });
    } else {
      // Twang.
      for (const dy of [-12, 12]) line(c, [[px + 9, dy * 0.6], [px + 13, dy * 0.9]], OUTLINE, 1.2);
    }
  });
  // The railing, and a banner in the player color hung from the front of the deck.
  for (const x of [-28, 28]) limb(ctx, [[x, -106], [x, -117]], 2.4, D.pale);
  beam(ctx, -30, -117, -12, -117, 3, D.wood, { light: false });
  banner(ctx, 0, -100, 30, 40, col.main, { foot: 'notch', shade: col.dark, bar: D.darkwood, emblem: (c, w) => { circle(c, 0, 0, w * 0.2, D.gold, { lw: 1.6, sd: 1, light: false }); } });

  cracks(ctx, hurt, [[-20, -32, 40, 26], [-6, -100, 12, 50]], 33);
}

const towerArt = {
  w: 110, h: 170,
  draw(ctx, p) { rising(ctx, p, 64, 150, (c) => ballistaPost(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    pole(ctx, 28, -146, -117, { w: 2.2 });
    flag(ctx, 29, -146, 16, 10, p.color.main, loop(p.time, 1.2), { shape: 'swallowtail', dark: p.color.dark, light: p.color.light });
    if (p.hurt > 0.4) smoke(ctx, -6, -100, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// The Deep Dig: a headframe over a shaft, a bucket of nuggets, a cart, and Gerald.
// ---------------------------------------------------------------------------------------------------

// Gerald the mole, in a hat with a candle. He has worked here longer than anyone.
function gerald(ctx, x, y) {
  at(ctx, x, y, 0, (c) => {
    soft(c, [[-14, 1], [-9, -7], [0, -9], [9, -7], [14, 1]], '#8a6748', { sd: 2, ld: 1 });
    for (const [dx, dy] of [[-8, -3], [6, -4], [0, -6]]) dot(c, dx, dy, 1, shade('#8a6748', -0.3));
    ellipse(c, 0, -10, 6.5, 6, '#5c4a42', { sd: 1.6, ld: 0.8 });
    ellipse(c, 5.8, -8.6, 2.2, 1.8, '#ff9fb0', { lw: 1.4, light: false, sd: 0.6 });
    eyes(c, 2.4, -11.5, { gap: 2.6, r: 0.9 });
    for (const s of [-1, 1]) ellipse(c, s * 4.5, -4.5, 2.6, 1.7, '#ffb8c4', { lw: 1.3, light: false, shade: false });
    const hat = (h) => { h.moveTo(-6, -13.5); h.bezierCurveTo(-6, -20, 6, -20, 6, -13.5); h.closePath(); };
    paint(c, hat, '#d9a441', { sd: 1.2, ld: 0.6, lw: 1.8 });
    rrect(c, -0.9, -22.5, 1.8, 4, 0.6, '#fbf3df', { lw: 1.2, light: false, shade: false });
    ellipse(c, 0, -24.2, 1.2, 1.8, '#ffc93c', { lw: 1, light: false, shade: false });
  });
}

function deepDig(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // A spoil heap of rock at the back, with gold in it.
  const heap = (c) => smoothPath(c, [[8, 2], [14, -24], [32, -40], [50, -30], [56, -10], [57, 2]]);
  paint(ctx, heap, '#a39a8d', { shade: '#857c70', sd: 5, ld: 2 });
  clipped(ctx, heap, (c) => {
    for (const [x, y, r, sd] of [[24, -24, 6, 2], [44, -28, 5, 4], [52, -10, 5, 6]]) rock(c, x, y, r, '#b3ab9f', sd);
    for (const [x, y] of [[34, -32], [18, -12], [46, -18]]) rpoly(c, [[x - 2.6, y + 1.8], [x - 1, y - 2.2], [x + 2.6, y - 1.4], [x + 2.2, y + 1.8]], 1, D.gold, { lw: 1.4, sd: 0.8, light: D.goldLight });
  });
  paint(ctx, heap, null);

  // The shaft: a hole in the ground with a timber collar.
  ellipse(ctx, -10, -3, 25, 7.5, '#2e2622', { shade: false, light: false });
  beam(ctx, -38, -2, 18, -2, 5, D.wood, { light: false });

  // The headframe: two legs, a crossbeam, and the big wheel at the top, its rim in the player color.
  const top = [-10, -86];
  beam(ctx, -36, -1, top[0] - 2, top[1] + 4, 5, shade(D.wood, -0.1));
  beam(ctx, 16, -1, top[0] + 2, top[1] + 4, 5, D.wood);
  beam(ctx, -30, -40, 10, -40, 4, D.wood);
  line(ctx, [[-30, -40], [top[0], top[1] + 8]], shade(D.wood, -0.35), 1.4);
  line(ctx, [[10, -40], [top[0], top[1] + 8]], shade(D.wood, -0.35), 1.4);
  // The rope down to the bucket, and the rope over to the winch.
  line(ctx, [[top[0] + 10, top[1]], [top[0] + 10, -50]], ROPE, 1.4);
  line(ctx, [[top[0] - 9, top[1] + 3], [-44, -22]], ROPE, 1.4);
  circle(ctx, top[0], top[1], 12, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
  circle(ctx, top[0], top[1], 8.4, shade(D.wood, -0.35), { lw: 1.4, light: false, shade: false });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3; limb(ctx, [top, [top[0] + Math.cos(a) * 8, top[1] + Math.sin(a) * 8]], 1.8, D.wood, { lw: 1.3 }); }
  circle(ctx, top[0], top[1], 2.6, D.iron, { lw: 1.6, sd: 0.8 });
  // The bucket, full of nuggets.
  limb(ctx, [[top[0] + 4, -46], [top[0] + 10, -52], [top[0] + 16, -46]], 1.4, D.ironDark, { lw: 1.2 });
  for (const [dx, dy] of [[5, -46], [10, -47.5], [15, -46], [8, -44], [13, -44]]) circle(ctx, top[0] + dx, dy, 2.6, D.gold, { lw: 1.3, sd: 0.8, light: D.goldLight });
  rpoly(ctx, [[top[0] + 3, -45], [top[0] + 17, -45], [top[0] + 15.5, -34], [top[0] + 4.5, -34]], 1.5, D.iron, { sd: 1.4, ld: 0.8 });
  line(ctx, [[top[0] + 3.6, -40.5], [top[0] + 16.4, -40.5]], D.ironDark, 1.1);
  // The winch.
  rrect(ctx, -54, -26, 20, 10, 2, D.wood, { sd: 1.4 });
  circle(ctx, -44, -22, 5.2, D.darkwood, { sd: 1.4, ld: 0.8 });
  limb(ctx, [[-44, -22], [-40, -28], [-37, -27]], 1.8, D.ironDark, { lw: 1.4 });
  limb(ctx, [[-52, -16], [-52, 0]], 2.6, D.wood);
  limb(ctx, [[-36, -16], [-36, 0]], 2.6, D.wood);

  // Rails, and a cart in the player color heaped with nuggets.
  for (const x of [14, 24, 34, 44, 53]) rrect(ctx, x - 1.6, -3.5, 3.2, 4, 0.8, D.darkwood, { lw: 1.2, light: false, shade: false });
  line(ctx, [[8, -2.6], [56, -2.6]], D.ironDark, 1.8);
  for (const [x, y] of [[24, -22], [29, -25.5], [35, -24], [40, -22], [31, -20.5]]) circle(ctx, x, y, 3.3, D.gold, { lw: 1.5, sd: 1, light: D.goldLight });
  const cart = (c) => roundPath(c, [[17, -21, 1.5], [47, -21, 1.5], [44, -6, 2], [20, -6, 2]]);
  paint(ctx, cart, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
  line(ctx, [[18, -16.5], [46, -16.5]], col.dark, 1.2);
  for (const x of [21, 43]) rivet(ctx, x, -19, 1, D.goldDark);
  ironWheel(ctx, 25, -4.5, 3.8, 0.3);
  ironWheel(ctx, 40, -4.5, 3.8, 0.9);

  gerald(ctx, -24, 5);
  cracks(ctx, hurt, [[-34, -80, 40, 30], [18, -36, 30, 24]], 43);
}

const mineArt = {
  w: 120, h: 120,
  draw(ctx, p) { rising(ctx, p, 100, 100, (c) => deepDig(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, -52, -16, 30, p.color, loop(p.time, 1.3), { w: 16, fh: 10 });
    const tw = loop(p.time, 2.4);
    for (const [x, y, ph] of [[34, -32, 0], [29, -26, 0.4], [-0, -48, 0.7]]) {
      const u = loop(tw + ph, 1);
      if (u < 0.3) sparkle(ctx, x, y, 4.5 * Math.sin((u / 0.3) * Math.PI), '#fffbe0');
    }
    if (p.hurt > 0.4) smoke(ctx, 30, -40, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// The Bombard: a fat cannon on a stone base. The gunner keeps his fingers in his ears.
// ---------------------------------------------------------------------------------------------------

function bombard(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, fired = (p.active || 0) > 0.25;
  // The base: a round stone drum.
  const drum = (c) => rrectPath(c, -44, -48, 88, 50, 4);
  block(ctx, drum, -44, -48, 44, 2, D.stone, { size: 10, sd: 6 });
  ellipse(ctx, 0, -48, 46, 7, shade(D.stone, 0.12), { sd: 2, ld: 1.2 });
  rrect(ctx, -44, -16, 88, 5, 1.5, D.ironDark, { lw: 2, light: false, sd: 1 });
  for (let x = -38; x <= 38; x += 12) rivet(ctx, x, -13.5, 1.1, D.gold);

  // A pyramid of cannonballs. One of them has been given a face, by someone with time on his hands.
  for (const [x, y] of [[40, -4], [50, -4], [45, -12], [30, -4]]) circle(ctx, x, y, 5, D.ironDark, { sd: 1.6, ld: 1 });
  eyes(ctx, 31, -5, { gap: 3, r: 0.9, color: '#fffdf5', glint: false });

  // The carriage.
  rpoly(ctx, [[-24, -48], [16, -48], [10, -66], [-16, -66]], 3, D.wood, { sd: 2.4, ld: 1.2 });
  rrect(ctx, -26, -52, 44, 5, 1.5, D.darkwood, { light: false, sd: 1 });

  // The barrel: fat, riveted, banded in the player color, and pointed at someone else.
  const recoil = fired ? -5 : 0;
  at(ctx, -4, -64, -0.55, (c) => {
    c.translate(recoil, 0);
    circle(c, -33, 0, 5.5, D.iron, { sd: 1.4 });
    const barrel = (b) => { b.moveTo(-28, -15); b.quadraticCurveTo(-34, 0, -28, 15); b.lineTo(36, 12); b.lineTo(36, -12); b.closePath(); };
    paint(c, barrel, D.iron, { sd: 4, ld: 2 });
    clipped(c, barrel, (b) => {
      b.fillStyle = col.main;
      b.fillRect(-18, -20, 9, 40); b.fillRect(14, -20, 9, 40);
      b.fillStyle = col.dark; b.fillRect(-18, 6, 9, 14); b.fillRect(14, 6, 9, 14);
      b.fillStyle = col.light; b.fillRect(-18, -16, 9, 3); b.fillRect(14, -16, 9, 3);
    });
    paint(c, barrel, null);
    for (const x of [-13.5, 18.5]) for (const y of [-8, 0, 8]) rivet(c, x, y, 1.1, D.gold);
    // The muzzle, flared.
    rpoly(c, [[34, -15], [44, -16], [44, 16], [34, 15]], 2.5, D.iron, { sd: 2, ld: 1.2 });
    ellipse(c, 44, 0, 3.4, 13, '#2e2622', { lw: 2, light: false, shade: false });
    line(c, [[-24, -12], [30, -10]], alpha('#ffffff', 0.45), 1.6);
  });
  // A trunnion where the barrel turns.
  circle(ctx, -4, -64, 4.4, D.brass, { sd: 1.2, ld: 0.8 });

  if (fired) {
    // Boom. A flash and a cloud, held for the picture.
    const mx = -4 + Math.cos(-0.55) * 48, my = -64 + Math.sin(-0.55) * 48;
    star(ctx, mx + 4, my - 2, 10, '#ffd43b', { points: 7, inner: 0.5, lw: 1.8, light: false });
    for (const [dx, dy, r] of [[8, -6, 7], [12, -14, 6], [3, -15, 5], [14, -1, 4.5]]) circle(ctx, mx + dx, my + dy, r, '#ece8e2', { lw: 1.8, light: false, sd: 1.6 });
  }

  cracks(ctx, hurt, [[-40, -44, 30, 26], [10, -44, 30, 26]], 53);

  // The gunner, down at the foot of it, fingers firmly in his ears. He has done this before.
  const gpose = { ...idlePose(0), nearHand: [-4, -21], farHand: [7, -23], eyes: fired ? 'shut' : 'open', mouth: fired ? 'o' : 'flat', brow: fired ? -1 : 0, headY: fired ? 1 : 0, look: 1, lean: fired ? -0.08 : 0 };
  crewDwarf(ctx, -44, 0, col, gpose, { beardColor: BEARD.grey, armLen: 13 }, 0.82);
}

const specialArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 100, 110, (c) => bombard(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    pole(ctx, -40, -100, -48, { w: 2.2 });
    flag(ctx, -39, -100, 17, 11, p.color.main, loop(p.time, 1.2), { shape: 'banner', dark: p.color.dark, light: p.color.light });
    if (p.hurt > 0.4) smoke(ctx, 12, -60, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// The Mason's Hut: a squat stone hut, a wall beside it that is nearly done, and a mug of tea on the
// windowsill that is nearly cold. The wall has been nearly done for some years. It is a good wall.
// ---------------------------------------------------------------------------------------------------

// A plumb line: a rod stuck in the wall and leaning out over it like a fishing rod, a string, and a
// brass bob, to say the wall is straight. It is. Nothing has ever bitten.
function plumbLine(ctx, x0, y0, x1, y1, drop) {
  limb(ctx, [[x0, y0], [x1, y1]], 2.4, D.wood);
  line(ctx, [[x1, y1 + 1], [x1, y1 + drop]], ROPE, 1.2);
  paint(ctx, (c) => { const by = y1 + drop; c.moveTo(x1 - 3, by); c.quadraticCurveTo(x1, by - 2.5, x1 + 3, by); c.lineTo(x1, by + 6); c.closePath(); }, D.brass, { lw: 1.6, sd: 1, ld: 0.6 });
}

// A wooden bucket of mortar with a trowel stuck in it, handle up. Or out of it, laid on the wall.
function mortarBucket(ctx, x, y, trowel) {
  blob(ctx, x, y - 12, 6.5, 3.2, '#cfc8bb', { lumps: 6, wobble: 0.18, seed: 6, shade: '#aaa297', sd: 1.2, ld: 0.6, lw: 1.8 });
  if (trowel) {
    at(ctx, x - 1, y - 13, 0.32, (c) => {
      poly(c, [[0, 0], [-3.4, -4.5], [0, -9], [3.4, -4.5]], D.bright, { lw: 1.6, light: false, sd: 1 });
      limb(c, [[0, -8], [0, -12]], 1.4, D.iron, { lw: 1.2 });
      limb(c, [[0, -12], [0, -19]], 2.8, D.pale, { lw: 1.6 });
    });
  }
  rpoly(ctx, [[x - 7.5, y - 12], [x + 7.5, y - 12], [x + 6, y], [x - 6, y]], 1.5, D.wood, { sd: 1.6, ld: 0.8 });
  for (const yy of [y - 9, y - 3.5]) line(ctx, [[x - 7, yy], [x + 7, yy]], D.ironDark, 1.4);
}

function masonsHut(ctx, p) {
  const col = p.color, hurt = p.hurt || 0, busy = (p.active || 0) > 0.25;
  // The half-built wall, stepping down to the right, and a plumb line on the top of it.
  const steps = [[8, 1], [56, 1], [56, -8], [49, -8], [49, -16], [41, -16], [41, -24], [32, -24], [32, -32], [23, -32], [23, -40], [8, -40]];
  const wall = (c) => roundPath(c, steps.map(([x, y]) => [x, y, 1.5]));
  block(ctx, wall, 8, -40, 56, 0, D.stone, { size: 8, sd: 3 });
  plumbLine(ctx, 13, -40, 29, -58, 19);
  if (busy) {
    // A new stone, just set and tapped down. The wall is now very slightly more done.
    rrect(ctx, 32.5, -32, 8.5, 8, 1.5, shade(D.stone, 0.08), { sd: 1.6, ld: 1 });
    for (const [x0, y0, x1, y1] of [[36, -36, 35, -40], [40, -35, 42, -38.5], [32, -35, 29.5, -38]]) line(ctx, [[x0, y0], [x1, y1]], OUTLINE, 1.3);
    at(ctx, 47, -18, -1.3, (c) => {
      poly(c, [[0, 0], [-3.4, -4.5], [0, -9], [3.4, -4.5]], D.bright, { lw: 1.6, light: false, sd: 1 });
      limb(c, [[0, -9], [0, -16]], 2.8, D.pale, { lw: 1.6 });
    });
  }
  mortarBucket(ctx, 49, 1, !busy);

  // The chimney, then the hut: squat, stone, and in no hurry.
  chimney(ctx, -29, -70, 11, 24, -0.05);
  const walls = (c) => roundPath(c, [[-54, 2, 2], [11, 2, 2], [9, -46, 3], [-52, -46, 3]]);
  block(ctx, walls, -54, -46, 11, 2, D.stone, { size: 9, sd: 4 });
  block(ctx, (c) => rrectPath(c, -56, -9, 68, 11, 2), -56, -9, 12, 2, D.stoneDark, { size: 11, sd: 2 });

  // The roof: low and wide, slates in the player color, and a ridge beam.
  const roof = (c) => roundPath(c, [[-58.5, -40, 3], [17, -40, 3], [-2, -78, 5], [-41, -78, 5]]);
  paint(ctx, roof, col.main, { shade: col.dark, light: col.light, sd: 5, ld: 2 });
  clipped(ctx, roof, (c) => {
    for (let i = 1; i <= 3; i++) {
      const y = -78 + i * 10;
      for (let x = -66 + (i % 2) * 5; x < 22; x += 10) {
        c.beginPath(); c.arc(x, y - 4, 5, 0.15 * Math.PI, 0.85 * Math.PI);
        c.lineWidth = 1.2; c.strokeStyle = shade(col.main, -0.32); c.stroke();
      }
    }
  });
  paint(ctx, roof, null);
  beam(ctx, -44, -78, 0, -78, 5, D.wood, { light: false });
  // Goat horns carved on the ends of the ridge, as on every roof a dwarf has ever built.
  limb(ctx, [[-42, -79], [-47.5, -84], [-46, -89.5], [-42.5, -87.5]], 3.4, D.horn, { smooth: true });
  limb(ctx, [[-1, -79], [4.5, -84], [3, -89.5], [-0.5, -87.5]], 3.4, D.horn, { smooth: true });

  // The door: oak, iron bands, and a stone step worn hollow in the middle.
  const dr = (c) => { c.moveTo(-41, -1); c.lineTo(-41, -20); c.arc(-33, -20, 8, Math.PI, 0); c.lineTo(-25, -1); c.closePath(); };
  paint(ctx, dr, D.wood, { sd: 2.4 });
  clipped(ctx, dr, (c) => { line(c, [[-33, 0], [-33, -30]], shade(D.wood, -0.35), 1.2); c.fillStyle = D.ironDark; c.fillRect(-42, -22, 18, 3); c.fillRect(-42, -9, 18, 3); });
  paint(ctx, dr, null);
  circle(ctx, -29.5, -13, 1.5, D.gold, { lw: 1.2, light: false, shade: false });
  rrect(ctx, -44, -2, 22, 4.5, 1.5, D.stoneDark, { light: false, sd: 1.2 });

  // The window, the sill, and the tea.
  roundWindow(ctx, -10, -27, 6, col);
  rrect(ctx, -23, -20, 26, 3.6, 1, D.wood, { light: false, sd: 1 });
  limb(ctx, [[2.6, -25], [5.2, -24.6], [5.2, -22], [2.6, -21.8]], 1.6, '#fbf3df', { lw: 1.4 });
  rrect(ctx, -3.6, -27.5, 6.8, 7.6, 1.4, '#fbf3df', { shade: '#e2d6bb', sd: 1.2, ld: 0.6, lw: 1.8 });
  line(ctx, [[-3, -24.4], [2.6, -24.4]], col.main, 1.6);

  cracks(ctx, hurt, [[-50, -42, 18, 26], [-22, -44, 26, 12], [-46, -74, 36, 24], [12, -36, 10, 26]], 63);
}

const special2Art = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 116, 104, (c) => masonsHut(c, p), special2Art); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // The tea is still steaming. Somebody will drink it in a minute.
    for (let i = 0; i < 2; i++) {
      const u = loop(p.time + i * 0.8, 1.6), x = -0.5 + i * 2, y = -30 - u * 12;
      ctx.globalAlpha = (1 - u) * 0.85;
      line(ctx, [[x, y], [x + 2 * Math.sin(u * 7 + i), y - 3], [x, y - 6]], '#fffdf5', 1.5, { smooth: true });
    }
    ctx.globalAlpha = 1;
    smoke(ctx, -30, -100, p.time, 0.35, '#d8d2ca');
    flagpole(ctx, -14, -78, 20, p.color, loop(p.time, 1.3), { w: 16, fh: 10 });
    if (p.hurt > 0.4) smoke(ctx, -16, -60, p.time + 0.5, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Money and crest
// ---------------------------------------------------------------------------------------------------

// A Nugget: lumpy, golden, and heavier than it looks.
function currency(ctx, size) {
  const r = size * 0.44, lw = Math.max(1.2, size * 0.055);
  const pts = [[-r * 0.95, r * 0.25], [-r * 0.75, -r * 0.55], [-r * 0.1, -r * 0.9], [r * 0.6, -r * 0.65], [r * 0.95, r * 0.05], [r * 0.6, r * 0.7], [-r * 0.35, r * 0.82]];
  paint(ctx, (c) => roundPath(c, pts, r * 0.32), D.gold, { lw, shade: D.goldDark, light: D.goldLight, sd: r * 0.32, ld: r * 0.14 });
  if (size >= 20) {
    line(ctx, [[-r * 0.35, -r * 0.4], [r * 0.05, -r * 0.05], [r * 0.5, -r * 0.2]], D.goldDark, Math.max(0.8, size * 0.025));
    line(ctx, [[r * 0.05, -r * 0.05], [-r * 0.05, r * 0.45]], D.goldDark, Math.max(0.8, size * 0.025));
  }
  sparkle(ctx, -r * 0.35, -r * 0.35, r * 0.4, '#fffbe0');
}

// A round rust shield with a steel rim, and a gold horned helmet on it.
function crest(ctx, size) {
  const s = size / 2, lw = Math.max(1.2, size * 0.045);
  circle(ctx, 0, 0, s * 0.94, D.steelDark, { lw, sd: s * 0.12, ld: s * 0.06 });
  circle(ctx, 0, 0, s * 0.74, D.rust, { lw: lw * 0.8, shade: D.rustDark, light: D.rustLight, sd: s * 0.14, ld: s * 0.06 });
  if (size >= 30) for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2; dot(ctx, Math.cos(a) * s * 0.84, Math.sin(a) * s * 0.84, s * 0.04, D.ironDark); }
  const r = s * 0.36;
  const hl = Math.max(1, size * 0.035);
  horn(ctx, [-r * 0.7, -r * 0.05], [-r * 1.7, -r * 0.1], [-r * 1.45, -r * 1.25], r * 0.5, D.horn, { lw: hl });
  horn(ctx, [r * 0.7, -r * 0.05], [r * 1.7, -r * 0.1], [r * 1.45, -r * 1.25], r * 0.5, D.horn, { lw: hl });
  paint(ctx, (c) => { c.moveTo(-r * 1.05, r * 0.3); c.bezierCurveTo(-r * 1.0, -r * 1.25, r * 1.0, -r * 1.25, r * 1.05, r * 0.3); c.closePath(); }, D.gold, { lw: hl, shade: D.goldDark, light: D.goldLight, sd: r * 0.25, ld: r * 0.12 });
  rrect(ctx, -r * 1.12, r * 0.15, r * 2.24, r * 0.38, r * 0.15, D.goldDark, { lw: hl, light: false, shade: false });
  // And a face and a beard under it, because a helmet with no beard is just a bowl.
  soft(ctx, [[-r * 1.0, r * 0.45], [-r * 0.95, r * 1.25], [-r * 0.3, r * 1.75], [0, r * 2.05], [r * 0.3, r * 1.75], [r * 0.95, r * 1.25], [r * 1.0, r * 0.45], [0, r * 0.42]], D.goldLight, { lw: hl, shade: D.gold, light: false, sd: r * 0.25 });
  if (size >= 24) {
    for (const x of [-0.4, 0.4]) dot(ctx, x * r, r * 0.78, Math.max(0.8, r * 0.11), OUTLINE);
    ellipse(ctx, 0, r * 1.02, r * 0.22, r * 0.18, D.goldLight, { lw: hl * 0.8, shade: D.gold, light: false, sd: r * 0.08 });
  }
}

export default {
  faction: 'dwarves',
  units: {
    conscript: axebeard, archer: crossbeard, veteran: greybeard, mage: runebeard,
    cavalry: boarRider, ram: ironGoat, catapult: chucker,
    shieldbeard, kegrunner: kegRunner, clanker, gerald: geraldArt,
  },
  buildings: {
    keep: keepArt, barracks: barracksArt, tower: towerArt, mine: mineArt, special: specialArt, special2: special2Art,
    wall: wallGate('stone'),
  },
  currency,
  crest,
};
