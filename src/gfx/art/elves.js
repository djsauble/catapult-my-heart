// Elves: leaf greens, silver, pale wood, curls, and leaves. Tall pointed hoods in the player color,
// with the ears poked out through holes cut for the purpose. Fast, far-sighted, and a bit fragile.
// Built the same way as the Men (src/gfx/art/men.js): each unit is a look plus three poses for the
// folk or beast rig. What the kit lacks (hoods, long ears, leaves, clumps of foliage, curly bows,
// roots for legs, a bendy sapling) is made here.

import {
  OUTLINE, LINE, TAU, lerp, ease, easeIn, wave, strike, loop, shade, alpha, at, clipped,
  even, paint, rrect, ellipse, circle, poly, rpoly, soft, limb, line, beam, dot, eyes, mouth, flag,
  banner, star, sparkle, glow, roundPath, rrectPath, ellipsePath, smoothPath,
} from '../draw.js';
import {
  GOLD, folk, along, idlePose, walkPose, thrustPose, bowPose, arrow, bowstring, beast, beastPose,
  saddleCloth, wheel, stones, flagpole, rising, cracks, smoke, wallGate,
} from './shared.js';

// The Elves palette.
const E = {
  leaf: '#55a64c', leafDark: '#2f6e3a', leafLight: '#9ad36f', canopy: '#4c9e4c', canopyBack: '#3a8644',
  tunic: '#3f8f55', tunicDark: '#2b6a3e', tunicLight: '#7cc08a',
  silver: '#d5dde4', silverDark: '#98a6b3', silverLight: '#f4f7fa',
  paleWood: '#dfc28c', wood: '#b98a55', bark: '#9a7350', root: '#ad8658', trunk: '#c4a983',
  birch: '#f2eee4', petal: '#e6e0ff', petalShade: '#ad9fdc', gold: '#f0d77a',
  water: '#a9e2f5', stone: '#d6d9df', soil: '#6b4a32', fern: '#6fae4c',
  skin: '#f8dfca', skinTan: '#e6bb93', skinDeep: '#a86e4b',
  blond: '#f2d78c', silverHair: '#eeecf6', auburn: '#c4602e', darkHair: '#4a3428',
  trousers: '#5c6b4c', boots: '#b08454',
  shaft: '#d9b27c', straw: '#e8c56a', strawDark: '#c29a45', moon: '#fff3b8', moonShade: '#e2c15a',
};

// ---------------------------------------------------------------------------------------------------
// Leaves, foliage, and small things
// ---------------------------------------------------------------------------------------------------

// A leaf from its stem at x, y, pointing along rot (0 is right, -PI/2 is up). len long, w wide.
function leaf(ctx, x, y, len, w, rot, fill, o = {}) {
  at(ctx, x, y, rot, (c) => {
    const build = (b) => { b.moveTo(0, 0); b.quadraticCurveTo(len * 0.42, -w, len, 0); b.quadraticCurveTo(len * 0.5, w * 0.95, 0, 0); b.closePath(); };
    paint(c, build, fill, { sd: Math.min(2, w * 0.45), lw: o.lw ?? 1.8, shade: o.shade, light: o.light ?? false });
    if (len > 7 && o.vein !== false) line(c, [[1.2, 0], [len * 0.78, -w * 0.05]], shade(fill, -0.32), 0.9);
  });
}

// Leafy clumps that share one outline: canopies, hedges, and Longshots. list is [[x, y, r], ...],
// back to front. Each clump gets a shaded underside, so the pile looks lumpy and round.
function clumps(ctx, list, fill, o = {}) {
  const dark = o.dark || shade(fill, -0.3), light = o.light ?? shade(fill, 0.28);
  ctx.beginPath();
  for (const [x, y, r] of list) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
  ctx.lineJoin = 'round';
  ctx.lineWidth = even(ctx, o.lw ?? LINE) * 2;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.fillStyle = dark;
  ctx.fill();
  ctx.fillStyle = fill;
  for (const [x, y, r] of list) { ctx.beginPath(); ctx.arc(x - r * 0.1, y - r * 0.13, r * 0.84, 0, TAU); ctx.fill(); }
  if (light) {
    ctx.fillStyle = light;
    for (const [x, y, r] of list) {
      if (r < 6) continue;
      ctx.beginPath(); ellipsePath(ctx, x - r * 0.38, y - r * 0.45, r * 0.3, r * 0.17, -0.5); ctx.fill();
    }
  }
}

// A stroke that is wide at the first point and thin at the last: saplings, ponytails, tails.
function taper(ctx, pts, w0, w1, fill, o = {}) {
  const n = pts.length - 1, left = [], right = [];
  pts.forEach((pt, i) => {
    const a = pts[Math.min(n, i + 1)], b = pts[Math.max(0, i - 1)];
    const dx = a[0] - b[0], dy = a[1] - b[1], d = Math.hypot(dx, dy) || 1;
    const w = lerp(w0, w1, i / n) / 2;
    left.push([pt[0] - (dy / d) * w, pt[1] + (dx / d) * w]);
    right.push([pt[0] + (dy / d) * w, pt[1] - (dx / d) * w]);
  });
  paint(ctx, (b) => smoothPath(b, [...left, ...right.reverse()]), fill, { sd: o.sd ?? 2, ld: o.ld ?? 1.2, shade: o.shade, light: o.light, lw: o.lw });
}

// A bent limb that thins as it goes, in steps. All the outlines first, then all the fills, so
// the steps do not show. For roots and twigs, where taper() would make a claw of the knee.
function taperLimb(ctx, pts, w0, w1, fill) {
  const lw = even(ctx, LINE), n = pts.length - 1;
  const seg = (i) => { ctx.beginPath(); ctx.moveTo(pts[i][0], pts[i][1]); ctx.lineTo(pts[i + 1][0], pts[i + 1][1]); };
  const width = (i) => lerp(w0, w1, n > 1 ? i / (n - 1) : 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = OUTLINE;
  for (let i = 0; i < n; i++) { seg(i); ctx.lineWidth = width(i) + lw; ctx.stroke(); }
  ctx.strokeStyle = fill;
  for (let i = 0; i < n; i++) { seg(i); ctx.lineWidth = Math.max(0.4, width(i) - lw); ctx.stroke(); }
}

// A long elf ear, from the side of the head out past the hood. Head space, r is the head radius.
function elfEar(c, r, skin, o = {}) {
  const tip = [-r * (o.len ?? 1.3), -r * (o.rise ?? 0.62)];
  rpoly(c, [[-r * 0.22, -r * 0.08], [tip[0], tip[1], 1], [-r * 0.5, r * 0.4]], 2.5, skin, { light: false, sd: 1.2, lw: 2.2 });
  line(c, [[-r * 0.42, r * 0.14], [tip[0] * 0.72, tip[1] * 0.62]], shade(skin, -0.25), 1.1);
}

// The face edge of a hood or a cap of hair, and the shape around it. Head space.
function capEdge(b, r) {
  b.moveTo(r * 0.95, -r * 0.5);
  b.quadraticCurveTo(r * 0.12, -r * 0.82, -r * 0.36, -r * 0.14);
  b.quadraticCurveTo(-r * 0.56, r * 0.6, -r * 0.4, r * 1.1);
}
function capShape(b, r) {
  capEdge(b, r);
  b.quadraticCurveTo(-r * 1.15, r * 1.15, -r * 1.16, -r * 0.1);
  b.quadraticCurveTo(-r * 1.1, -r * 1.15, r * 0.1, -r * 1.2);
  b.quadraticCurveTo(r * 0.85, -r * 1.15, r * 0.95, -r * 0.5);
  b.closePath();
}
// A cap over the back of the head (hood cowl or hair), with only the face edge outlined.
function cap(c, r, fill, dark) {
  paint(c, (b) => capShape(b, r), fill, { shade: dark, light: false, outline: false, sd: r * 0.2 });
  c.beginPath();
  capEdge(c, r);
  c.lineWidth = even(c, LINE);
  c.lineCap = 'round';
  c.strokeStyle = OUTLINE;
  c.stroke();
}

// A tall pointed hood in the player color, with a curl at the tip. The ears come out through
// holes. Everybody else thinks the holes are strange. Gives the hairBack and hat hooks for folk.
function hood(col, o = {}) {
  const tall = o.tall ?? 2.4, lean = o.lean ?? 0.55;
  return {
    hairBack(c, H) {
      const r = H.r, tx = -r * lean, ty = -r * tall;
      const build = (b) => {
        b.moveTo(r * 0.35, r * 1.15);
        b.quadraticCurveTo(r * 1.15, r * 0.75, r * 1.05, -r * 0.3);
        b.quadraticCurveTo(r * 1.0, -r * 1.15, r * 0.1, -r * 1.3);
        b.quadraticCurveTo(-r * 0.3, -r * 1.5, tx, ty);
        b.quadraticCurveTo(-r * 0.85, -r * 1.55, -r * 1.15, -r * 0.85);
        b.quadraticCurveTo(-r * 1.4, -r * 0.1, -r * 1.2, r * 0.75);
        b.quadraticCurveTo(-r * 0.95, r * 1.3, -r * 0.3, r * 1.3);
        b.closePath();
      };
      paint(c, build, col.main, { shade: col.dark, light: col.light, sd: r * 0.26, ld: 1.6 });
      limb(c, [[tx + 0.6, ty + 1], [tx - r * 0.22, ty - r * 0.2], [tx - r * 0.48, ty + r * 0.04], [tx - r * 0.34, ty + r * 0.26]], 2.4, col.main, { smooth: true });
    },
    hat(c, H) {
      const r = H.r;
      if (o.fringe !== false) soft(c, [[r * 0.1, -r * 0.78], [r * 0.85, -r * 0.62], [r * 0.95, -r * 0.3], [r * 0.62, -r * 0.42], [r * 0.4, -r * 0.24], [r * 0.12, -r * 0.42]], H.L.hair, { lw: 1.8, sd: 1, light: false });
      cap(c, r, col.main, col.dark);
      elfEar(c, r, H.L.skin);
      if (o.extra) o.extra(c, H);
    },
  };
}

// Soft pointed boots with turned-up toes.
function elfBoot(color) {
  return (c, x, y, near) => {
    const fill = near ? color : shade(color, -0.14);
    paint(c, (b) => { b.moveTo(x - 3, y); b.lineTo(x - 2.8, y - 4.2); b.quadraticCurveTo(x + 2.5, y - 4.6, x + 5, y - 2.4); b.quadraticCurveTo(x + 7, y - 2.2, x + 7.4, y - 3.8); b.quadraticCurveTo(x + 7.8, y + 0.2, x + 3, y + 0.2); b.closePath(); }, fill, { sd: 1.1, ld: 0.8, lw: 2 });
  };
}

// Every elf starts from this look: slim, pale, long-eared, hooded.
function elfLook(col, over = {}) {
  const h = hood(col, over.hood);
  return {
    headR: 11, bodyW: 15, bodyH: 16, legLen: 11, legW: 4.6, armW: 4.6, armLen: 13,
    skin: E.skin, hair: E.blond, ear: 'none',
    tunic: E.tunic, tunicShade: E.tunicDark, tunicLight: E.tunicLight,
    trousers: E.trousers, boots: E.boots, belt: E.paleWood, buckle: E.silver,
    boot: elfBoot(E.boots),
    hairBack: h.hairBack, hat: h.hat,
    ...over,
  };
}

// A small round robin. Robins are the friendliest-looking birds there are.
function bird(ctx, x, y, s = 1, o = {}) {
  at(ctx, x, y, o.rot || 0, (c) => {
    poly(c, [[-3.5, -3], [-8.5, -5.5], [-8, -1.6]], '#6f5038', { lw: 1.4, light: false, shade: false });
    ellipse(c, 0, -3.6, 5, 3.9, '#8a6446', { sd: 1.2, ld: 0.7, lw: 1.6 });
    ellipse(c, 2.2, -2.6, 2.8, 2.4, '#f08a3c', { outline: false, light: false, shade: false });
    circle(c, 3.6, -7.2, 3, '#8a6446', { sd: 1, ld: 0.6, lw: 1.6 });
    if (o.sing) {
      poly(c, [[6.2, -8], [9.4, -10], [6.6, -7.2]], GOLD, { lw: 1.1, light: false, shade: false });
      poly(c, [[6.2, -6.6], [9.2, -5.4], [6.4, -6.2]], GOLD, { lw: 1.1, light: false, shade: false });
    } else poly(c, [[6.2, -8], [8.9, -7], [6.2, -6]], GOLD, { lw: 1.1, light: false, shade: false });
    dot(c, 4.5, -7.9, 0.75, OUTLINE);
    if (o.flap) poly(c, [[-1, -5], [-4, -11], [1.5, -7]], '#6f5038', { lw: 1.3, light: false, shade: false });
    else ellipse(c, -0.6, -3.8, 3, 1.9, '#6f5038', { lw: 1.2, light: false, shade: false, rot: -0.25 });
  }, s);
}

// A music note whose head is a leaf. Treesingers do not sing ordinary notes.
function leafNote(c, x, y, s, color) {
  at(c, x, y, 0, (g) => {
    leaf(g, -1.6, 0.4, 5.4, 3.2, -0.5, color, { lw: 1.3, vein: false });
    line(g, [[2.6, -2], [2.6, -10], [6, -7.6]], OUTLINE, 1.4);
  }, s);
}

// ---------------------------------------------------------------------------------------------------
// Held things
// ---------------------------------------------------------------------------------------------------

// A spear with a leaf-shaped blade and a ribbon in the player color. Grip space: up is -y.
function leafSpear(col, len = 30) {
  return (c) => {
    limb(c, [[0, 14], [0, -len]], 2.6, E.paleWood, { light: true });
    soft(c, [[-1, -len + 1], [4, -len + 3], [6.5, -len + 9], [3, -len + 6.5], [0.5, -len + 10], [-1.5, -len + 5]], col.main, { shade: col.dark, lw: 1.6, sd: 1 });
    paint(c, (b) => { b.moveTo(0, -len + 1); b.quadraticCurveTo(5.5, -len - 6, 0, -len - 15); b.quadraticCurveTo(-5.5, -len - 6, 0, -len + 1); b.closePath(); }, E.silver, { sd: 1.4, ld: 0.9, lw: 2 });
    line(c, [[0, -len - 1], [0, -len - 12]], E.silverDark, 1);
  };
}

// A big leaf for a shield, with a bite out of it. Something was hungry, and it was not sorry.
function leafShield(c, x, y) {
  at(c, x, y, 0.12, (g) => {
    const build = (b) => {
      b.moveTo(0, 12);
      b.quadraticCurveTo(-10, 4, -7, -6);
      b.quadraticCurveTo(-4.5, -12.5, 0, -16);
      b.quadraticCurveTo(5.5, -11.5, 7.4, -5);
      b.quadraticCurveTo(4.2, -3.6, 6.6, -0.8);
      b.quadraticCurveTo(4.4, 1.6, 7.2, 3.6);
      b.quadraticCurveTo(6.4, 9, 0, 12);
      b.closePath();
    };
    paint(g, build, E.leaf, { shade: E.leafDark, light: E.leafLight, sd: 2.6, ld: 1.4 });
    clipped(g, build, (cc) => {
      line(cc, [[0, 11], [-0.6, -14]], E.leafDark, 1.3);
      for (const [y0, dx] of [[5, -6], [-1, -6], [-7, -4.5], [4, 6], [-3, 5.5], [-9, 4]]) line(cc, [[-0.3, y0], [dx, y0 - 4]], E.leafDark, 1);
    });
    limb(g, [[0, 11], [0.6, 15], [3, 16]], 1.8, E.leafDark, { smooth: true });
  }, 0.9);
}

// A long elvish bow with curls at the tips. Grip space: up the bow is -y, the belly bulges +x.
// o.sprout grows a sprig of leaves on it: elves use wood that is not quite finished being a tree.
function elfBow(c, s = 20, wood = E.paleWood, o = {}) {
  const b = o.bulge ?? s * 0.3;
  limb(c, [[-1, -s], [b * 0.6, -s * 0.72], [b, -s * 0.2], [b, s * 0.2], [b * 0.6, s * 0.72], [-1, s]], 3.2, wood, { smooth: true, light: true });
  limb(c, [[-1, -s], [0.4, -s - 3], [3, -s - 3.6], [3.4, -s - 1.2], [1.8, -s - 0.6]], 1.9, wood, { smooth: true });
  limb(c, [[-1, s], [0.4, s + 3], [3, s + 3.6], [3.4, s + 1.2], [1.8, s + 0.6]], 1.9, wood, { smooth: true });
  if (o.sprout) {
    leaf(c, b * 0.62 + 1, -s * 0.66, 7, 4, -0.35, E.leaf, { lw: 1.5, vein: false });
    leaf(c, b * 0.75 + 1, -s * 0.52, 6, 3.4, 0.5, E.leafLight, { lw: 1.5, vein: false });
  }
  rrect(c, b - 2.3, -3.6, 4.6, 7.2, 1.5, E.silver, { light: false, lw: 1.6 });
  return [[-1, -s], [-1, s]];
}

// The string ends of a bow held in hand hd at grip g, in body space.
function bowTips(hd, g, s) {
  return [along(hd, g, s), along(hd, g, -s)].map((q) => [q[0] - Math.cos(g), q[1] - Math.sin(g)]);
}

// A quiver of birch bark, with fletchings in the player color showing over the shoulder.
function quiver(col) {
  return (c) => at(c, -8, -3, -0.75, (cc) => {
    for (let i = 0; i < 3; i++) {
      const x = -2 + i * 2.2;
      limb(cc, [[x, -8], [x, -16]], 1.3, '#d9b27c', { lw: 1.2 });
      poly(cc, [[x, -14], [x + 2.4, -17], [x + 2.4, -21], [x, -18.5], [x - 2.4, -21], [x - 2.4, -17]], i === 1 ? col.light : col.main, { lw: 1.3, light: false, shade: false });
    }
    const build = (b) => rrectPath(b, -4.5, -10, 9, 18, 3);
    paint(cc, build, E.birch, { sd: 2, shade: '#cfc8b8' });
    clipped(cc, build, (g) => { for (const [x, y] of [[-2, -6], [1.5, -1], [-1, 4]]) line(g, [[x, y], [x + 2.5, y]], '#4a3a30', 1.2); });
  });
}

// A curved blade like a long willow leaf. Grip space: the hand at 0, the blade up -y.
function leafBlade(c, len = 16) {
  limb(c, [[0, 4], [0, -1.5]], 2.4, E.bark);
  limb(c, [[-3, -1.8], [3, -1.8]], 1.8, E.gold);
  paint(c, (b) => { b.moveTo(-1.6, -2.2); b.quadraticCurveTo(-4, -len * 0.62, 2.8, -len); b.quadraticCurveTo(3.4, -len * 0.5, 1.7, -2.2); b.closePath(); }, E.silverLight, { sd: 1.2, ld: 0.7, lw: 2, shade: E.silverDark });
}

// A swoosh of white in front of a blow, for blows too quick to see.
function swoosh(c, x, y, r, a0, a1, amount) {
  if (amount <= 0) return;
  c.save();
  c.globalAlpha = amount;
  c.beginPath();
  c.arc(x, y, r, a0, a1);
  c.arc(x + 2, y + 1, r * 0.72, a1, a0, true);
  c.closePath();
  c.fillStyle = '#ffffff';
  c.fill();
  c.restore();
}

// ---------------------------------------------------------------------------------------------------
// Looks
// ---------------------------------------------------------------------------------------------------

function gladeLook(col) {
  return elfLook(col, {
    trim: col.main, belt: E.silver, buckle: E.gold, sleeve: col.main, nearItem: leafSpear(col),
    beforeNear: (c, J) => leafShield(c, J.P.farHand[0], J.P.farHand[1]),
  });
}

function longbowLook(col) {
  return elfLook(col, {
    hair: E.darkHair, skin: E.skinTan, trim: E.silver, back: quiver(col),
    hood: { tall: 2.3, lean: 0.95 },
  });
}

// ---------------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------------

const gladeGuard = {
  w: 100, h: 86,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose;
    if (p.anim === 'attack') {
      pose = thrustPose(t, { restHand: [14, -6], restGrip: 0.04, height: -7, reach: 8 });
      pose.slide = pose._lower * 10;
      pose.farHand = [9 + Math.max(0, pose._k) * 3, -2];
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { swing: 3 });
      pose.nearHand = [14, -6 - pose._s * 0.6];
      pose.nearGrip = 0.08 + pose._s * 0.05;
      pose.farHand = [9, -2 - Math.abs(pose._s) * 0.6];
    } else {
      pose = idlePose(t);
      pose.nearHand = [14, -6 - wave(t) * 0.4];
      pose.nearGrip = 0.04;
      pose.farHand = [9, -2];
    }
    folk(ctx, gladeLook(p.color), pose);
  },
};

const longbow = {
  w: 88, h: 86,
  draw(ctx, p) {
    const t = p.t || 0, atk = p.anim === 'attack', S = 21;
    let pose;
    if (atk) pose = bowPose(t, { restX: 10, restY: -9 });
    else if (p.anim === 'walk') { pose = walkPose(t, { swing: 4 }); pose.farHand = [11, -9 - pose._s * 0.5]; pose.farGrip = 0.2; pose.farBend = 1; }
    else {
      pose = idlePose(t); pose.farHand = [11, -9]; pose.farGrip = 0.18; pose.farBend = 1; pose.nearHand = [4, -2];
      // He is very pleased with his bow. Ask him about it. Actually, do not.
      pose.eyes = 'happy'; pose.headTilt = -0.06;
    }
    const look = longbowLook(p.color);
    const drawing = atk && pose.drawn > 0.05 && !pose.released;
    look.farItem = (c) => { const [a, b] = elfBow(c, S, E.paleWood, { sprout: true }); if (!drawing) bowstring(c, a, b); };
    if (drawing) look.beforeNear = (c, J) => { const tips = bowTips(J.P.farHand, J.P.farGrip, S); bowstring(c, tips[0], tips[1], J.P.nearHand); };
    if (atk && !pose.released && pose.raise > 0.5) look.nearItem = (c) => arrow(c, 27, { fletch: p.color.main, head: E.silver });
    folk(ctx, look, pose);
  },
};

// The Blade Dancer: a tutu in the player color, two willow-leaf blades, and a spin so quick that
// for one frame you only see the back of her head.
function dancerLook(col, back) {
  const r0 = 10.5;
  const ponytail = (c, H) => {
    // Hangs down when she is still, and streams out behind when she is not.
    const r = H.r, f = H.P._flow ?? 0.3;
    const pts = [[-r * 0.45, -r * 0.95], [-r * 1.15, -r * lerp(1.05, 1.12, f)], [-r * lerp(1.45, 1.75, f), -r * lerp(0.45, 0.8, f)], [-r * lerp(1.5, 2.15, f), r * lerp(0.4, -0.3, f)], [-r * lerp(1.3, 2.4, f), r * lerp(1.1, 0.35, f)]];
    taper(c, pts, 7.5, 2.4, E.auburn, { shade: shade(E.auburn, -0.25) });
    circle(c, -r * 0.6, -r * 0.92, 2.8, col.main, { shade: col.dark, lw: 1.8, light: false });
  };
  const look = {
    headR: r0, bodyW: 13, bodyH: 15, legLen: 12, legW: 4, armW: 4.2, armLen: 13,
    skin: E.skin, hair: E.auburn, ear: 'none', sleeve: E.skin,
    tunic: E.tunic, tunicShade: E.tunicDark, tunicLight: E.tunicLight, belt: E.silver, buckle: null,
    trousers: E.skin, boots: E.silver, boot: elfBoot(E.silver),
    hairBack: ponytail,
    overBody: (c, J) => {
      // The tutu. She says it is for balance.
      const f = J.P._flow ?? 0.3;
      const build = (b) => {
        b.moveTo(-7, -7);
        b.quadraticCurveTo(0, -9, 7.5, -7);
        b.lineTo(15 + f * 2, 0);
        const n = 6;
        for (let i = 0; i < n; i++) { const x0 = 15 + f * 2 - (i * (29 + f * 3)) / n, x1 = 15 + f * 2 - ((i + 1) * (29 + f * 3)) / n; b.quadraticCurveTo((x0 + x1) / 2, 4.5, x1, 0.5); }
        b.closePath();
      };
      paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
      clipped(c, build, (g) => { for (const x of [-8, -3, 2, 7, 12]) line(g, [[x * 0.5, -7], [x, 2]], col.light, 1); });
      paint(c, build, null);
    },
  };
  if (back) {
    // Seen from behind, mid-spin: all hair, two ears, and a headband.
    look.head = (c, H) => {
      const r = H.r;
      for (const s of [-1, 1]) rpoly(c, [[s * r * 0.55, -r * 0.2], [s * r * 1.65, -r * 0.9, 1], [s * r * 0.6, r * 0.4]], 2.5, H.L.skin, { light: false, sd: 1.2, lw: 2.2 });
      circle(c, 0, 0, r, E.auburn, { sd: r * 0.3 });
      limb(c, [[-r * 0.95, -r * 0.35], [0, -r * 0.55], [r * 0.95, -r * 0.35]], 2.6, col.main, { smooth: true });
      limb(c, [[0, -r * 0.6], [-1, r * 0.2], [1, r * 1.0]], 4.4, shade(E.auburn, -0.12), { smooth: true });
    };
    look.hairBack = null;
  } else {
    look.hat = (c, H) => {
      const r = H.r;
      soft(c, [[r * 0.15, -r * 0.82], [r * 0.95, -r * 0.65], [r * 1.05, -r * 0.2], [r * 0.6, -r * 0.4], [r * 0.3, -r * 0.2], [r * 0.12, -r * 0.45]], E.auburn, { lw: 1.8, sd: 1, light: false });
      cap(c, r, E.auburn, shade(E.auburn, -0.25));
      elfEar(c, r, H.L.skin, { len: 1.6 });
      // A headband in the player color, over the top of the head.
      limb(c, [[r * 0.84, -r * 0.6], [r * 0.1, -r * 1.02], [-r * 0.78, -r * 0.8]], 3.6, col.main, { smooth: true });
    };
  }
  return look;
}

const bladeDancer = {
  w: 100, h: 84,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    let pose, back = false, swish = 0;
    if (p.anim === 'attack') {
      const k = strike(t), w = Math.max(0, -k), hit = Math.max(0, k);
      pose = { ...idlePose(0) };
      pose.squash = w * 0.09 - hit * 0.05;
      pose.bob = w * 2.2 - hit * 1.2;
      pose.lean = -w * 0.1 + hit * 0.2;
      pose.nearHand = k < 0 ? [lerp(9, -2, w), lerp(-5, -14, w)] : [lerp(9, 15, hit), lerp(-5, -8, hit)];
      pose.nearGrip = k < 0 ? lerp(0.6, -1.6, w) : lerp(0.6, 1.75, hit);
      pose.farHand = k < 0 ? [lerp(-7, 5, w), lerp(-6, -13, w)] : [lerp(-7, 12, hit), lerp(-6, -16, hit)];
      pose.farGrip = k < 0 ? lerp(-0.6, -1.9, w) : lerp(-0.6, 1.0, hit);
      pose.nearBend = -1; pose.farBend = -1;
      pose.nearFoot = [3 + hit * 6, -w * 2.5]; pose.farFoot = [-3 - hit * 2, 0];
      pose.brow = 1; pose.mouth = hit > 0.4 ? 'open' : 'flat';
      pose._flow = 0.3 + hit * 0.7 + w * 0.4;
      back = t >= 0.3 && t < 0.45;
      swish = t >= 0.45 && t < 0.72 ? (t < 0.6 ? 1 : 0.55) : 0;
    } else if (p.anim === 'walk') {
      // Skipping, because walking is for people with no rhythm.
      pose = walkPose(t, { bounce: 3.4, lift: 4.8, stride: 5.4, swing: 0, lean: 0.1 });
      pose.nearHand = [10, -6 - pose._s]; pose.nearGrip = 0.55;
      pose.farHand = [-7, -7 + pose._s]; pose.farGrip = -0.55;
      pose._flow = 0.8;
    } else {
      // On her toes, light, and a little smug about it.
      const b = Math.abs(Math.sin(t * TAU));
      pose = idlePose(t);
      pose.bob = -0.5 - b * 2;
      pose.nearFoot = [4, -b * 1.5]; pose.farFoot = [-3, -b * 1.5];
      pose.nearHand = [9, -5 - b]; pose.nearGrip = 0.6;
      pose.farHand = [-7, -6 - b]; pose.farGrip = -0.6;
      pose._flow = 0.3;
    }
    const look = dancerLook(col, back);
    look.nearItem = (c) => leafBlade(c, 17);
    look.farItem = (c) => leafBlade(c, 15);
    if (swish) look.front = (c) => { swoosh(c, 6, -9, 21, -1.35, 0.9, swish); };
    folk(ctx, look, pose);
  },
};

// The Oakshield: an old soldier of the Glade, tall and as straight as a young oak, behind a great
// oak leaf in the player color. He has stood up straight through more battles than anyone can
// count, and he does not stop for a swing. There is a leaf stuck in his hair. Nobody has told him,
// and after all this time it would be unkind.

// The right half of an oak leaf, lobe by lobe from the tip: [control x, y, notch x, y]. The left
// half is the same, the other way round.
const OAK = [[7.5, -19.5, 4.4, -12], [12.8, -12.5, 6.6, -4.5], [14.8, -3, 7.2, 3.6], [12.8, 9.5, 2.6, 12.6]];

// A great oak leaf for a shield, with an acorn for a boss. Upright, its middle at x, y.
function oakShield(c, x, y, col, rot = 0.08) {
  at(c, x, y, rot, (g) => {
    const build = (b) => {
      b.moveTo(0, -19);
      for (const [cx, cy, nx, ny] of OAK) b.quadraticCurveTo(cx, cy, nx, ny);
      b.lineTo(0, 13.6);
      b.lineTo(-OAK[OAK.length - 1][2], OAK[OAK.length - 1][3]);
      for (let i = OAK.length - 1; i >= 0; i--) {
        const [cx, cy] = OAK[i], [nx, ny] = i ? OAK[i - 1].slice(2) : [0, -19];
        b.quadraticCurveTo(-cx, cy, i ? -nx : nx, ny);
      }
      b.closePath();
    };
    paint(g, build, col.main, { shade: col.dark, light: col.light, sd: 3.2, ld: 1.6 });
    clipped(g, build, (cc) => {
      line(cc, [[0, 13], [0, -16]], col.dark, 1.6);
      for (const [y0, x1, y1] of [[-10.5, 5.2, -15], [-3.5, 9.4, -8.2], [3, 10.6, -0.4], [8.5, 8.4, 7.6]]) {
        line(cc, [[0, y0], [x1, y1]], col.dark, 1.1);
        line(cc, [[0, y0], [-x1, y1]], col.dark, 1.1);
      }
    });
    paint(g, build, null);
    limb(g, [[0, 13], [0.6, 16.4], [2.8, 17.8]], 2.2, E.bark, { smooth: true });
    // The acorn. It was his first shield. He has upgraded since.
    ellipse(g, 0, 0.8, 3.3, 4, '#c98e52', { sd: 1.2, ld: 0.7, lw: 1.6 });
    rrect(g, -4.2, -4.4, 8.4, 4.2, 2, E.bark, { sd: 1, light: false, lw: 1.6 });
    limb(g, [[0, -4.4], [0.6, -6.6]], 1.3, E.bark, { lw: 1.2 });
  });
}

// flow: how far the silver tail streams out behind, 0 (hanging) to 1 (straight out).
function oakshieldLook(col, flow = 0.2) {
  const hair = '#dcd6ee', hairShade = '#a9a1c9';
  return elfLook(col, {
    headR: 11.5, bodyW: 16.5, bodyH: 18, legLen: 13, legW: 5, armW: 5, armLen: 14,
    hair, tunic: E.tunic, tunicShade: E.tunicDark, tunicLight: E.tunicLight, sleeve: E.tunic,
    trim: E.silver, belt: E.bark, buckle: E.silver, boots: E.bark, boot: elfBoot(E.bark),
    // A short cape in the player color, for the march.
    back: (c, J) => {
      const h = J.L.bodyH, f = 2 + flow * 4;
      rpoly(c, [[-7, -h + 1], [4, -h + 1], [2, 5], [-10 - f, 8], [-13 - f * 0.7, 2]], 3, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
      line(c, [[-5, -h + 4], [-10 - f * 0.8, 6]], col.dark, 1.2);
    },
    hairBack: (c, H) => {
      const r = H.r;
      taper(c, [[-r * 0.5, -r * 0.6], [-r * 1.15, -r * 0.35], [-r * lerp(1.4, 1.75, flow), r * lerp(0.45, 0.15, flow)], [-r * lerp(1.35, 2.05, flow), r * lerp(1.3, 0.65, flow)], [-r * lerp(1.15, 2.25, flow), r * lerp(2.0, 1.15, flow)]], 8, 2.6, hair, { shade: hairShade });
      circle(c, -r * 0.95, -r * 0.4, 2.4, E.silver, { lw: 1.6, light: false, sd: 0.8 });
    },
    hat: (c, H) => {
      const r = H.r;
      soft(c, [[r * 0.15, -r * 0.82], [r * 0.95, -r * 0.65], [r * 1.05, -r * 0.25], [r * 0.6, -r * 0.42], [r * 0.3, -r * 0.24], [r * 0.12, -r * 0.45]], hair, { lw: 1.8, sd: 1, light: false, shade: hairShade });
      cap(c, r, hair, hairShade);
      elfEar(c, r, H.L.skin, { len: 1.45, rise: 0.66 });
      // A silver circlet, polished every morning.
      limb(c, [[r * 0.86, -r * 0.58], [r * 0.1, -r * 0.98], [-r * 0.8, -r * 0.78]], 2.2, E.silver, { smooth: true });
      // The leaf.
      leaf(c, -r * 0.15, -r * 1.02, 11, 5.6, -1.85, E.leaf, { lw: 1.6 });
    },
    beforeNear: (c, J) => oakShield(c, J.P.farHand[0] + 2, J.P.farHand[1], col),
    nearItem: (c) => leafBlade(c, 18),
  });
}

const oakshield = {
  w: 104, h: 94,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, flow = 0.15, swish = 0;
    if (p.anim === 'attack') {
      // The sword comes up off the ground, round behind him at chest height (low enough to keep
      // it out of his face), and across in a flat cut.
      const k = strike(t), w = Math.max(0, -k), hit = Math.max(0, k);
      pose = { ...idlePose(0) };
      pose.nearHand = k < 0 ? [lerp(9, -6, w), lerp(-5, -7, w)] : [lerp(9, 17, hit), lerp(-5, -8, hit)];
      pose.nearGrip = k < 0 ? lerp(Math.PI, Math.PI + 1.95, Math.min(1, w * 1.4)) : lerp(Math.PI, 2.0, hit);
      // The shield stays where it is, out in front and below his chin. He does not flinch.
      pose.farHand = [15 + hit, -3 - w];
      // A swing that would fold anyone else in half. He leans by about a whisker.
      pose.lean = -w * 0.03 + hit * 0.04;
      pose.squash = -w * 0.04 - hit * 0.02;
      pose.headTilt = -0.08;
      pose.nearFoot = [3.5 + hit * 5, 0]; pose.farFoot = [-3 - hit * 2, 0];
      pose.brow = 0.6; pose.mouth = hit > 0.45 ? 'open' : w > 0.4 ? 'flat' : 'smile';
      // And after the blow, a calm little smile, as if it were nothing. To him it was nothing.
      if (t >= 0.6 && t < 0.85) { pose.eyes = 'happy'; pose.mouth = 'smile'; pose.brow = 0; }
      flow = 0.2 + hit * 0.5;
      swish = t >= 0.45 && t < 0.7 ? (t < 0.6 ? 0.9 : 0.45) : 0;
    } else if (p.anim === 'walk') {
      // A march, chin up, back straight, as if somebody important were watching.
      // The sword is carried point down and forward, the way he was taught.
      pose = walkPose(t, { stride: 5, swing: 2.5, lean: 0, bounce: 1.3, lift: 3.8 });
      pose.nearHand = [8 - pose._s * 1.5, -4 - Math.abs(pose._s) * 0.6]; pose.nearGrip = 2.45 + pose._s * 0.06;
      pose.farHand = [15, -3 - Math.abs(pose._s) * 0.5];
      pose.headTilt = -0.07;
      flow = 0.4;
    } else {
      // At ease: the point of the sword on the ground, a hand on the pommel, the shield up.
      pose = idlePose(t);
      pose.nearHand = [9, -5 - wave(t) * 0.4]; pose.nearGrip = Math.PI;
      pose.farHand = [15, -3];
      pose.lean = -0.02;
      pose.headTilt = -0.07 + wave(t) * 0.01;
    }
    const look = oakshieldLook(p.color, flow);
    if (swish) look.front = (c) => swoosh(c, 2, -12, 25, -0.55, 0.85, swish);
    // A head taller than the Glade Guard, or near enough. He stands up straight, which helps.
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), 1.07);
  },
};

// The Longshot: a sniper dressed as a bush, with a bow taller than he is and a monocle. When he
// lets go of the string the monocle pops out. It does this every time.
function longshotLook(col, popped) {
  const bush = [[-9, -14, 7.5], [-11, -3, 7], [-3, -19, 6], [-3, -4, 7.5], [3, -12, 6], [-7, 5, 6.5], [1, 3, 6]];
  return elfLook(col, {
    skin: E.skin, hair: E.silverHair, legLen: 9, bodyH: 15,
    tunic: E.leafDark, tunicShade: shade(E.leafDark, -0.2),
    back: (c) => clumps(c, bush, E.leaf),
    overBody: (c) => clumps(c, [[-4, -10, 6], [2, -4, 5.5], [-6, -1, 5.5]], E.leaf),
    hood: {
      tall: 1.95, lean: 0.5,
      extra: (c, H) => {
        const r = H.r;
        // Leaves stuck all over the hood. He did it himself, and he is very pleased.
        for (const [x, y, rot, k] of [[-1.15, -0.55, -2.7, 0], [-0.85, -1.15, -2.1, 1], [-1.25, 0.35, 2.7, 1], [0.55, -1.05, -0.75, 0]]) leaf(c, r * x, r * y, 8, 4.6, rot, k ? E.leafLight : E.leaf, { lw: 1.5, vein: false });
        // A twig with a flower in it, for the full bush effect.
        leaf(c, -r * 0.4, -r * 1.35, 7, 4, -2.1, E.leaf, { lw: 1.4, vein: false });
        leaf(c, r * 0.2, -r * 1.3, 6, 3.6, -1.0, E.leafLight, { lw: 1.4, vein: false });
        limb(c, [[-r * 0.1, -r * 1.3], [-r * 0.05, -r * 2.0]], 1.4, E.bark, { lw: 1.4 });
        circle(c, -r * 0.05, -r * 2.05, 2, '#ffd1e6', { lw: 1.3, light: false, shade: false });
        dot(c, -r * 0.05, -r * 2.05, 0.8, GOLD);
        if (!popped) {
          circle(c, r * 0.15, r * 0.05, r * 0.3, alpha('#e8f6ff', 0.35), { line: '#7a8794', lw: 1.6, shade: false, light: false });
          line(c, [[r * 0.15 - r * 0.24, r * 0.25], [-r * 0.2, r * 0.9], [-r * 0.1, r * 1.3]], E.gold, 0.9, { smooth: true });
        } else {
          line(c, [[-r * 0.2, r * 0.9], [r * 0.25, r * 1.5]], E.gold, 0.9);
          circle(c, r * 0.3, r * 1.75, r * 0.26, alpha('#e8f6ff', 0.35), { line: '#7a8794', lw: 1.5, shade: false, light: false });
        }
      },
    },
  });
}

const longshot = {
  w: 92, h: 90,
  draw(ctx, p) {
    const t = p.t || 0, atk = p.anim === 'attack', S = 25;
    let pose;
    if (atk) {
      pose = bowPose(t, { restX: 15, restY: -11 });
      pose.farHand = [pose.farHand[0], pose.farHand[1] - 4];
      if (!pose.released) pose.nearHand = [pose.nearHand[0], pose.nearHand[1] - 4 * pose.raise];
      if (pose.released && t < 0.8) { pose.brow = -1; pose.mouth = 'o'; }
    } else if (p.anim === 'walk') {
      // A bush that walks. It does try to be quiet about it.
      pose = walkPose(t, { stride: 3.6, bounce: 1.2, swing: 2.5, lift: 2.6, lean: 0.12 });
      pose.farHand = [15, -11]; pose.farGrip = 0.22; pose.farBend = 1;
      pose.look = 0.6;
    } else {
      pose = idlePose(t, { breath: 0.4 });
      pose.farHand = [15, -11]; pose.farGrip = 0.2; pose.farBend = 1; pose.nearHand = [5, -3];
      pose.look = 0.7; pose.mouth = 'flat';
    }
    const look = longshotLook(p.color, atk && t >= 0.5 && t < 0.8);
    const drawing = atk && pose.drawn > 0.05 && !pose.released;
    look.farItem = (c) => { const [a, b] = elfBow(c, S, '#cfa86e', { bulge: 7 }); if (!drawing) bowstring(c, a, b); };
    if (drawing) look.beforeNear = (c, J) => { const tips = bowTips(J.P.farHand, J.P.farGrip, S); bowstring(c, tips[0], tips[1], J.P.nearHand); };
    if (atk && !pose.released && pose.raise > 0.5) look.nearItem = (c) => arrow(c, 30, { fletch: p.color.main, head: E.silver });
    folk(ctx, look, pose);
  },
};

// The Treesinger: a long robe in the player color, silver hair, a flower crown, and a staff that
// is still growing. When she sings, the bud on top opens and leafy notes come out.
function singerLook(col, bloom) {
  return {
    headR: 11, bodyW: 15, bodyH: 17, legLen: 11, legW: 4.4, armW: 4.4, armLen: 13,
    skin: E.skinDeep, hair: '#dcd6ee', ear: 'none', sleeve: col.main, hand: E.skinDeep,
    trousers: shade(col.main, -0.2), boots: E.paleWood, boot: elfBoot(E.paleWood),
    hairBack: (c, H) => {
      const r = H.r;
      soft(c, [[r * 0.3, -r * 1.05], [-r * 0.85, -r * 1.1], [-r * 1.3, -r * 0.3], [-r * 1.35, r * 0.8], [-r * 1.2, r * 1.6], [-r * 0.8, r * 1.3], [-r * 0.55, r * 1.75], [-r * 0.3, r * 1.15], [-r * 0.2, r * 0.5]], H.L.hair, { shade: '#a9a1c9', sd: 2.2 });
    },
    hat: (c, H) => {
      const r = H.r;
      cap(c, r, H.L.hair, '#a9a1c9');
      elfEar(c, r, H.L.skin, { len: 1.35, rise: 0.7 });
      // A crown of flowers. She made it herself, during a very long song.
      const spots = [[-r * 0.95, -r * 0.55], [-r * 0.55, -r * 0.98], [0, -r * 1.12], [r * 0.5, -r * 0.98], [r * 0.88, -r * 0.62]];
      limb(c, spots, 2, E.leafDark, { smooth: true, lw: 1.6 });
      const colors = ['#ffd1e6', '#fffdf5', GOLD, '#ffd1e6', '#fffdf5'];
      spots.forEach(([x, y], i) => { circle(c, x, y, 2.5, colors[i], { lw: 1.4, light: false, sd: 0.8 }); dot(c, x, y, 0.8, i === 2 ? '#e09a2a' : GOLD); });
    },
    body: (c, J) => {
      const h = J.L.bodyH, w = J.L.bodyW, s = J.P._s || 0, hem = J.L.legLen - 3.5;
      const n = 6, x0 = -w * 1.0 + s * 1.2, x1 = w * 0.95 + s * 1.2;
      const build = (b) => {
        b.moveTo(-w * 0.4, -h); b.lineTo(w * 0.42, -h);
        b.quadraticCurveTo(w * 0.5, -h * 0.3, x1, hem);
        for (let i = 0; i < n; i++) { const a = x1 - (i * (x1 - x0)) / n, z = x1 - ((i + 1) * (x1 - x0)) / n; b.quadraticCurveTo((a + z) / 2, hem + 3.2, z, hem); }
        b.quadraticCurveTo(-w * 0.6, -h * 0.3, -w * 0.4, -h);
        b.closePath();
      };
      paint(c, build, col.main, { shade: col.dark, light: col.light, outline: false, sd: 3 });
      clipped(c, build, (g) => {
        g.fillStyle = E.silver; g.fillRect(-w, hem - 2.6, w * 2, 3);
        line(g, [[w * 0.1, -h], [w * 0.2, hem]], col.dark, 1.1);
        g.fillStyle = E.leafDark; g.fillRect(-w, -h * 0.62, w * 2, 3);
      });
      paint(c, build, null);
      leaf(c, 3, -h * 0.55, 6, 3.4, 0.4, E.leaf, { lw: 1.4, vein: false });
    },
    farItem: (c) => {
      // A staff that is a branch that is still growing. It has opinions about music.
      limb(c, [[0, 15], [0.5, -10], [-0.5, -26], [1, -34]], 3.2, E.bark, { smooth: true });
      limb(c, [[1, -34], [4, -37], [6.5, -34.5], [4.5, -32]], 2, E.bark, { smooth: true });
      leaf(c, 0, -20, 8, 4.6, -0.5, E.leaf, { lw: 1.6 });
      leaf(c, 0, -27, 7, 4, -2.7, E.leafLight, { lw: 1.6 });
      if (bloom > 0.05) {
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + (i / 5) * TAU;
          at(c, 1, -38, a, (g) => ellipse(g, 3.2 * bloom, 0, 3.4 * bloom, 2.1 * bloom, '#ffd1e6', { lw: 1.4, light: false, sd: 0.8 }));
        }
        circle(c, 1, -38, 1.8, GOLD, { lw: 1.3, light: false, sd: 0.6 });
      } else {
        paint(c, (b) => { b.moveTo(1, -35); b.quadraticCurveTo(4.5, -38, 1, -43); b.quadraticCurveTo(-2.5, -38, 1, -35); b.closePath(); }, '#ffb3d1', { lw: 1.5, sd: 1 });
      }
    },
  };
}

const treesinger = {
  w: 84, h: 92,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    let pose, bloom = 0, song = -1;
    if (p.anim === 'attack') {
      // She does not fight. She sings, which on a battlefield is braver.
      const k = strike(t), w = Math.max(0, -k), hit = Math.max(0, k);
      pose = { ...idlePose(0) };
      pose.nearHand = k < 0 ? [lerp(5, 2, w), lerp(-3, -6, w)] : [lerp(5, 10, hit), lerp(-3, -25, hit)];
      pose.nearBend = 1;
      pose.headTilt = -w * 0.04 - hit * 0.16;
      pose.lean = -hit * 0.08 + w * 0.06;
      pose.squash = w * 0.04 - hit * 0.05;
      pose.eyes = hit > 0.3 ? 'shut' : 'open';
      pose.mouth = hit > 0.3 ? 'open' : w > 0.3 ? 'o' : 'smile';
      pose.brow = w > 0.3 ? -0.8 : 0;
      bloom = t < 0.45 ? 0 : t < 0.55 ? (t - 0.45) / 0.1 : t < 0.85 ? 1 : 1 - (t - 0.85) / 0.15;
      song = t >= 0.45 ? (t - 0.45) / 0.55 : -1;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 3.8, bounce: 1.2, swing: 3, lean: 0.04 });
      pose.eyes = 'happy';
    } else {
      pose = idlePose(t);
      pose.lean = wave(t) * 0.04;
      pose.headTilt = wave(t) * 0.05;
      pose.eyes = 'happy';
      pose.nearHand = [4, -3 - wave(t) * 0.8];
    }
    pose.farHand = [13, -8]; pose.farGrip = 0.05; pose.farBend = 1;
    const look = singerLook(col, bloom);
    if (song >= 0) {
      look.front = (c) => {
        const u = song;
        leafNote(c, 17 + u * 9, -22 - u * 14, 1.15, E.leafDark);
        if (u > 0.2) leafNote(c, 24 + u * 6, -14 - u * 12, 0.9, col.dark);
        if (u < 0.6) sparkle(c, 20 + u * 4, -6 - u * 6, 3.6 * (1 - u), '#fffbe0');
      };
    }
    folk(ctx, look, pose);
  },
};

// The Moonweaver: a robe in the player color scattered with stars, a tall hood with a star on it,
// and a staff with a crescent moon on top. The moon is asleep. It only wakes up when she sweeps
// the staff round at somebody, and it is never pleased about it.

// Where the moon sits on the staff, in grip space, and how big it is.
const MOON = { x: 2.5, y: -41.5, r: 9 };

// A small outlined star, for robes and spells. Outlined, so it shows on a gold robe too.
function twinkle(c, x, y, r, fill = '#fffbe0', rot = 0) {
  star(c, x, y, r, fill, { lw: 1.1, light: false, shade: false, inner: 0.45, rot });
}

// The staff, in grip space: the hand at 0, up the staff is -y. awake: the moon's eye is open.
function moonStaff(awake, snore = -1) {
  return (c) => {
    limb(c, [[0, 14], [0.4, -10], [-0.3, -24], [0, -32]], 3, E.paleWood, { smooth: true, light: true });
    leaf(c, -0.3, -20, 7, 4, -2.6, E.leaf, { lw: 1.5, vein: false });
    const { x, y, r } = MOON;
    // A crescent opening forward, sitting on the staff by its back.
    const build = (b) => { b.arc(x, y, r, 0.62, TAU - 0.62); b.arc(x + r * 0.49, y - r * 0.09, r * 0.78, TAU - 1.0, 1.0, true); b.closePath(); };
    paint(c, build, E.moon, { shade: E.moonShade, light: '#fffdf0', sd: 2.4, ld: 1.2, lw: 2.2 });
    rrect(c, -2.6, y + r - 2.4, 5.2, 3.6, 1.2, E.silver, { lw: 1.5, light: false, sd: 0.8 });
    // Its face, along the inside of the curve, looking forward.
    ellipse(c, x - r * 0.12, y + r * 0.02, 1.5, 1.3, E.moon, { lw: 1.2, light: false, shade: false });
    dot(c, x - r * 0.62, y + r * 0.22, 1.1, alpha('#ff9a8a', 0.6));
    if (awake) {
      eyes(c, x - r * 0.5, y - r * 0.28, { gap: 0, r: 1.2, brow: 0.9 });
      mouth(c, x - r * 0.42, y + r * 0.42, 'o', 1.6);
    } else {
      eyes(c, x - r * 0.5, y - r * 0.24, { gap: 0, r: 1.2, shut: true });
      mouth(c, x - r * 0.42, y + r * 0.44, 'smile', 1.5);
    }
    // Snoring, softly, in little z's.
    if (snore >= 0) {
      for (const [dx, dy, s] of [[x - 2, y - r - 3.5, 3], [x + 2.5, y - r - 8, 3.8]]) {
        const zy = dy - snore * 1.2;
        line(c, [[dx, zy], [dx + s, zy], [dx, zy + s], [dx + s, zy + s]], OUTLINE, 1.2);
      }
    }
  };
}

function moonweaverLook(col, awake, snore) {
  return elfLook(col, {
    headR: 10.5, bodyW: 13.5, bodyH: 16, legLen: 10, legW: 4, armW: 4.2, armLen: 12.5,
    skin: E.skin, hair: E.silverHair, sleeve: col.main, trousers: shade(col.main, -0.2),
    boots: E.silverDark, boot: elfBoot(E.silverDark),
    hood: {
      tall: 2.9, lean: 1.0,
      extra: (c, H) => {
        const r = H.r;
        twinkle(c, -r * 0.55, -r * 1.45, 2.6);
        twinkle(c, -r * 0.95, -r * 0.35, 2, '#fffbe0', 0.4);
      },
    },
    body: (c, J) => {
      // A long robe, scattered with stars. The hem swings with the walk.
      const h = J.L.bodyH, w = J.L.bodyW, s = J.P._s || 0, hem = J.L.legLen - 3.5;
      const n = 5, x0 = -w * 1.0 + s * 1.2, x1 = w * 0.95 + s * 1.2;
      const build = (b) => {
        b.moveTo(-w * 0.4, -h); b.lineTo(w * 0.42, -h);
        b.quadraticCurveTo(w * 0.5, -h * 0.3, x1, hem);
        for (let i = 0; i < n; i++) { const a = x1 - (i * (x1 - x0)) / n, z = x1 - ((i + 1) * (x1 - x0)) / n; b.quadraticCurveTo((a + z) / 2, hem + 3.2, z, hem); }
        b.quadraticCurveTo(-w * 0.6, -h * 0.3, -w * 0.4, -h);
        b.closePath();
      };
      paint(c, build, col.main, { shade: col.dark, light: col.light, outline: false, sd: 3 });
      clipped(c, build, (g) => {
        g.fillStyle = E.silver; g.fillRect(-w * 1.3, hem - 2.6, w * 2.6, 3);
        for (const [x, y, r, rot] of [[-3.5, -12, 2.6, 0], [3, -7, 2, 0.5], [-7, -2, 2.4, 0.2], [1, 2, 2.6, 0.9], [-11, 4.5, 2, 0.3], [8, 3, 2, 0.1]]) twinkle(g, x, y, r, '#fffbe0', rot);
        for (const [x, y] of [[-1, -4], [5, -12], [-6, -8], [4.5, -1.5], [-4, 5]]) dot(g, x, y, 0.9, '#fffbe0');
      });
      paint(c, build, null);
      // A sash of silver with a little moon for a clasp.
      line(c, [[-w * 0.45, -h * 0.55], [w * 0.5, -h * 0.62]], E.silver, 2.4);
    },
    nearItem: moonStaff(awake, snore),
  });
}

// Where her hand and staff are at the moment of the spell, so the stars know where to start.
const WEAVE = { hand: [14, -11], grip: 0.82, slide: 10 };

const moonweaver = {
  w: 116, h: 88,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    let pose, awake = false, snore = -1, spell = -1;
    if (p.anim === 'attack') {
      // Swung back low, the staff across her middle and the moon out behind her, then up over
      // the top and forward, moon first. It goes back low so it never goes across her face.
      const k = strike(t), w = Math.max(0, -k), hit = Math.max(0, k);
      pose = { ...idlePose(0) };
      pose.nearHand = k < 0 ? [lerp(13.5, -5, w), lerp(-5, -6, w)] : [lerp(13.5, WEAVE.hand[0], hit), lerp(-5, WEAVE.hand[1], hit)];
      pose.nearGrip = k < 0 ? lerp(0.06, -1.2, Math.min(1, w * 2)) : lerp(0.06, WEAVE.grip, hit);
      pose.slide = hit * WEAVE.slide;
      pose.farHand = k < 0 ? [lerp(-4, 8, w), lerp(-4, -10, w)] : [lerp(-4, -8, hit), lerp(-4, -8, hit)];
      pose.lean = -w * 0.1 + hit * 0.14;
      pose.squash = w * 0.04 - hit * 0.05;
      pose.nearFoot = [3.5 + hit * 4, 0]; pose.farFoot = [-3 - hit * 1.5, 0];
      pose.brow = w > 0.3 ? 1 : 0;
      pose.mouth = hit > 0.4 ? 'open' : w > 0.3 ? 'flat' : 'smile';
      awake = t >= 0.4 && t < 0.88;
      spell = t >= 0.5 && t < 0.95 ? (t - 0.5) / 0.45 : -1;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 3.8, bounce: 1.3, swing: 3, lean: 0.05 });
      pose.nearHand = [13.5, -5 - pose._s * 0.6]; pose.nearGrip = 0.06 + pose._s * 0.06;
    } else {
      pose = idlePose(t);
      pose.nearHand = [13.5, -5 - wave(t) * 0.4]; pose.nearGrip = 0.06;
      pose.farHand = [-4, -4 - wave(t) * 0.4];
      snore = t;
    }
    const look = moonweaverLook(col, awake, snore);
    if (spell >= 0) {
      look.front = (c) => {
        // A pale trail where the moon went round, then a spray of stars from where it stopped.
        const u = spell, [hx, hy] = WEAVE.hand, R = -(MOON.y + WEAVE.slide) + 1;
        const [mx, my] = along(WEAVE.hand, WEAVE.grip, MOON.y + WEAVE.slide);
        if (u < 0.45) {
          c.save();
          c.globalAlpha = (1 - u / 0.45) * 0.8;
          c.beginPath();
          c.arc(hx, hy, R + 3, -1.75, -0.42);
          c.arc(hx + 1, hy + 2, R - 4, -0.42, -1.75, true);
          c.closePath();
          c.fillStyle = '#fff7d6';
          c.fill();
          c.restore();
        }
        if (u < 0.3) sparkle(c, mx + 3, my, 9 * (1 - u / 0.3), '#ffffff');
        [[GOLD, -0.75, 0], ['#fffbe0', -0.1, 0.12], [col.light, 0.55, 0.24]].forEach(([fill, a, delay]) => {
          const v = Math.max(0, Math.min(1, (u - delay) / (1 - delay)));
          if (u < delay) return;
          const dist = 5 + v * 11;
          twinkle(c, mx + 2 + Math.cos(a) * dist, my + Math.sin(a) * dist, 4.6 * (1 - v * 0.5), fill, v * 2.5);
        });
      };
    }
    folk(ctx, look, pose);
  },
};

// ---------------------------------------------------------------------------------------------------
// The Stag Rider. The stag does the steering. The rider does the waving.
// ---------------------------------------------------------------------------------------------------

// Antlers, in the stag's head space but drawn upright, with a bird's nest in them. They tip
// forward when the stag puts its head down. The bird stays level, because it has done this before.
function antlers(c, B) {
  const bone = '#f3e7cb';
  const tip = -(B.P.neck || 0) * 0.6;
  at(c, 1.5, -B.L.headH * 0.42, -B.L.headAngle, (g) => {
    const one = (dx, dy, rot, fill) => at(g, dx, dy, rot, (h) => {
      limb(h, [[0, 0], [-4, -7], [-5, -14], [-3, -21], [1, -27]], 5.2, fill, { smooth: true });
      limb(h, [[-3.4, -5.5], [3, -9.5]], 4.2, fill);
      limb(h, [[-4.9, -13], [1.5, -17]], 4.2, fill);
      limb(h, [[-4, -19.5], [-9.5, -24.5]], 4, fill);
    });
    one(-3, 1, -0.45, shade(bone, -0.26));
    one(0, 0, 0.18, bone);
    at(g, -3, -15, tip, (n) => {
      ellipse(n, 0, 0, 4.6, 2.6, '#b5834f', { lw: 1.6, sd: 1, light: false });
      line(n, [[-3.4, -0.3], [3.4, 0.5]], '#c99a5e', 0.9);
      bird(n, 0.5, -1, 0.5, { sing: (B.P.k || 0) > 0.3, flap: (B.P.k || 0) > 0.3 });
    });
  });
}

function riderSpear(col, phase) {
  return (c) => {
    limb(c, [[0, 12], [0, -32]], 2.4, E.paleWood, { light: true });
    flag(c, 1.2, -30, 13, 7, col.main, phase, { shape: 'swallowtail', dark: col.dark, light: col.light, amp: 1.5 });
    paint(c, (b) => { b.moveTo(0, -31); b.quadraticCurveTo(4.5, -37, 0, -45); b.quadraticCurveTo(-4.5, -37, 0, -31); b.closePath(); }, E.silver, { sd: 1.2, lw: 1.9 });
  };
}

const stagRider = {
  w: 118, h: 104,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const bp = beastPose(p, { attack: 'butt', swing: 0.45 });
    const phase = p.anim === 'walk' ? t * 2 : t;
    beast(ctx, {
      coat: '#c98a4e', belly: '#f4e4c8', muzzle: '#ead5b2', mane: '#8a5a34', hoof: '#4a3a2e',
      bodyLen: 38, bodyH: 17, legLen: 16, legW: 4.6, neckLen: 15, neckW: 9.5, neckAngle: -0.78,
      headLen: 15, headH: 9, headAngle: 0.5,
      ears: 'pointy', tail: 'short', maneStyle: 'none',
      cloth: saddleCloth(col, { trim: E.silver, w: 22, h: 16 }),
      headGear: (c, B) => antlers(c, B),
    }, bp, (c, seat) => {
      const k = p.anim === 'attack' ? strike(t) : 0, hit = Math.max(0, k), w = Math.max(0, -k);
      let pose;
      // The spear rides behind him like a standard, and swings down past the antlers to charge.
      if (p.anim === 'attack') {
        pose = { ...idlePose(0), farHand: hit > 0 ? [lerp(-4, 13, hit), lerp(-5, -8, hit)] : [-4 - w * 2, -5 + w], farGrip: hit > 0 ? lerp(-0.35, 1.35, hit) : -0.35 - w * 0.3, nearHand: [9, -6], lean: k * 0.16 };
        pose.mouth = hit > 0.3 ? 'open' : 'flat'; pose.brow = 1;
      } else if (p.anim === 'walk') {
        pose = { ...idlePose(0), farHand: [-4, -5], farGrip: -0.35, nearHand: [9, -5], bob: Math.sin(t * TAU * 2) * 0.6 };
      } else {
        // The rider is proud of the stag. The stag is proud of the nest.
        pose = { ...idlePose(t), farHand: [-4, -5], farGrip: -0.35 + wave(t) * 0.03, nearHand: [9, -5], eyes: 'happy', headTilt: -0.05 };
      }
      pose.hip = [0, 0];
      pose.seated = true;
      at(c, seat[0], seat[1], 0, (cc) => folk(cc, elfLook(col, { hood: { tall: 2.2, lean: 0.7 }, sleeve: col.main, farItem: riderSpear(col, phase) }), pose), 0.82);
    });
  },
};

// ---------------------------------------------------------------------------------------------------
// The Root Ram: a great log that walks on its own roots, wearing a blanket in the player color.
// It used to be a tree. It still has feelings about doors, and a sticking plaster on its nose.
// ---------------------------------------------------------------------------------------------------

const rootRam = {
  w: 128, h: 86,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const walk = p.anim === 'walk', atk = p.anim === 'attack';
    const k = atk ? strike(t) : 0, w = Math.max(0, -k), hit = Math.max(0, k);
    const tilt = -w * 0.2 + hit * 0.05;
    const shove = -w * 5 + hit * 13;
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 1.6 : atk ? 0 : -wave(t) * 0.8;
    const LY = -34, R = 14, X0 = -38, X1 = 34;
    const pivot = [X0 + 8, LY + R];
    const place = (x, y) => {
      const dx = x - pivot[0], dy = y - pivot[1], cs = Math.cos(tilt), sn = Math.sin(tilt);
      return [pivot[0] + dx * cs - dy * sn + shove, pivot[1] + dx * sn + dy * cs + bob];
    };

    // Roots for legs: four a side, scuttling one after another like a polite centipede.
    const roots = (near) => {
      const xs = [-29, -15, -1, 13];
      xs.forEach((x, i) => {
        const a = (t + i * 0.25 + (near ? 0 : 0.5)) * TAU;
        const sw = walk ? Math.sin(a) : 0, lift = walk ? Math.max(0, Math.cos(a)) * 4.5 : 0;
        const raise = atk && i >= 2 ? w * 8 : 0;
        const out = i < 2 ? -1 : 1;
        const hip = place(x + (near ? 3 : -1), LY + R * 0.6);
        const foot = [x * 1.25 + (near ? 4 : -1) + out * 4 + sw * 6 + hit * 5 * (i >= 2 ? 1 : 0.4), -lift - raise];
        const knee = [(hip[0] + foot[0]) / 2 + out * 7, (hip[1] + foot[1]) / 2 - 4];
        const fill = near ? E.root : shade(E.root, -0.22);
        // Thick where they leave the log, thin and curly where they touch the ground.
        limb(ctx, [foot, [foot[0] + out * 4, foot[1] + 1.2], [foot[0] + out * 5.5, foot[1] - 0.8]], 1.8, fill, { smooth: true });
        limb(ctx, [foot, [foot[0] - out * 3, foot[1] + 1.5]], 1.8, fill);
        taperLimb(ctx, [hip, [(hip[0] + knee[0]) / 2, (hip[1] + knee[1]) / 2 - 1.5], knee, [(knee[0] + foot[0]) / 2 + out * 0.8, (knee[1] + foot[1]) / 2], foot], near ? 7.5 : 6.8, 3.6, fill);
      });
    };
    roots(false);

    ctx.save();
    ctx.translate(shove, bob);
    ctx.translate(pivot[0], pivot[1]); ctx.rotate(tilt); ctx.translate(-pivot[0], -pivot[1]);
    // A twig on top, with leaves and a curl.
    limb(ctx, [[2, LY - R + 2], [3, LY - R - 8], [-1, LY - R - 15]], 2.6, E.bark, { smooth: true });
    limb(ctx, [[-1, LY - R - 15], [-4, LY - R - 18], [-6.5, LY - R - 15.5], [-4.5, LY - R - 13.5]], 1.6, E.bark, { smooth: true });
    leaf(ctx, 3, LY - R - 8, 9, 5, -0.6, E.leaf, { lw: 1.6 });
    leaf(ctx, 1, LY - R - 11, 8, 4.4, -2.5, E.leafLight, { lw: 1.6 });
    // The log.
    const body = (b) => rrectPath(b, X0, LY - R, X1 - X0, R * 2, R * 0.9);
    paint(ctx, body, E.bark, { sd: 4, ld: 2 });
    clipped(ctx, body, (c) => {
      for (const [x, y, len] of [[-30, -7, 14], [-12, 3, 16], [8, -6, 12], [-22, 8, 10], [12, 7, 10]]) line(c, [[x, LY + y], [x + len * 0.5, LY + y - 1.2], [x + len, LY + y]], shade(E.bark, -0.3), 1.2, { smooth: true });
      ellipse(c, -6, LY + 5, 2.6, 1.8, shade(E.bark, -0.4), { lw: 1.2, light: false, shade: false });
    });
    paint(ctx, body, null);
    // The blanket, draped over its back like it is a horse. It is not a horse.
    const cloth = (b) => { b.moveTo(-30, LY - R - 1.5); b.quadraticCurveTo(-12, LY - R - 4, 6, LY - R - 1.5); b.lineTo(8, LY + 3); b.lineTo(-32, LY + 3); b.closePath(); };
    paint(ctx, cloth, col.main, { shade: col.dark, light: col.light, sd: 3 });
    clipped(ctx, cloth, (c) => { c.fillStyle = E.silver; c.fillRect(-40, LY + 0.2, 60, 2.8); });
    paint(ctx, cloth, null);
    // The front: a cut end with rings, and a face that is cross about doors.
    ellipse(ctx, X1 - 2, LY, R * 0.5, R * 0.98, '#ecd3a2', { light: false, sd: 2 });
    ctx.beginPath(); ellipsePath(ctx, X1 - 1.6, LY, R * 0.3, R * 0.62); ctx.lineWidth = even(ctx, 1.1); ctx.strokeStyle = '#b98f5c'; ctx.stroke();
    ctx.beginPath(); ellipsePath(ctx, X1 - 1.3, LY, R * 0.12, R * 0.26); ctx.stroke();
    at(ctx, X1 - 1, LY - 3, 0, (c) => {
      rrect(c, -4.5, -1.3, 9, 2.6, 1, '#fff1dc', { lw: 1.2, light: false, shade: false });
      dot(c, -1.5, 0, 0.45, '#d9b98a'); dot(c, 1.5, 0, 0.45, '#d9b98a');
    });
    eyes(ctx, X1 - 11, LY - 3, { gap: 5.5, r: 1.7, brow: hit > 0.2 ? 1.4 : 0.9 });
    soft(ctx, [[X1 - 16, LY + 3], [X1 - 10, LY + 1.6], [X1 - 5, LY + 3.4], [X1 - 7, LY + 6], [X1 - 11, LY + 4.6], [X1 - 15, LY + 6.4]], E.fern, { lw: 1.6, sd: 1, light: false });
    ctx.restore();

    roots(true);
    // Thunk.
    if (atk && t >= 0.5 && t < 0.66) {
      const x = X1 + shove + 8, y = LY + bob;
      for (const [dx, dy] of [[5, -9], [8, 0], [5, 9]]) line(ctx, [[x + dx * 0.3, y + dy * 0.3], [x + dx, y + dy]], OUTLINE, 1.8);
    }
  },
};

// ---------------------------------------------------------------------------------------------------
// The Seed Slinger: a sapling in a tub on wheels, bent back and tied down. Let go of the rope and
// it flings a seed pod. A gardener with a watering can keeps it happy between shots.
// ---------------------------------------------------------------------------------------------------

// A sapling growing from bx, by, bent by `bend` radians at the top (0 straight up, below 0 back).
// Stiff at the bottom, bendy at the top. Returns the tip and its angle.
function sapling(ctx, bx, by, len, bend) {
  const n = 6, seg = len / n, pts = [[bx, by]], dirs = [0];
  let x = bx, y = by;
  for (let i = 0; i < n; i++) {
    const a = bend * Math.pow((i + 0.5) / n, 1.6);
    x += Math.sin(a) * seg; y -= Math.cos(a) * seg;
    pts.push([x, y]);
    dirs.push(bend * Math.pow((i + 1) / n, 1.6));
  }
  taper(ctx, pts, 9, 4, '#c09363', { sd: 1.4, ld: 1 });
  // Leaves along the way, on alternate sides.
  [[2, 1], [3, -1], [4, 1]].forEach(([i, side]) => leaf(ctx, pts[i][0], pts[i][1], 9, 5, dirs[i] - Math.PI / 2 + side * 1.0, i === 3 ? E.leafLight : E.leaf, { lw: 1.6 }));
  return { tip: pts[n], angle: dirs[n] };
}

// A seed pod: plump, green-gold, with a seam and a curl on top.
function pod(ctx, x, y, s = 1, rot = 0) {
  at(ctx, x, y, rot, (c) => {
    ellipse(c, 0, 0, 5, 6, '#b9c24a', { sd: 2, ld: 1.2, shade: '#7f8f2a' });
    line(c, [[0.6, -5], [1.4, 0], [0.6, 5]], '#6f7a22', 1, { smooth: true });
    limb(c, [[0, -6], [1, -8.5], [3, -8.6]], 1.4, E.leafDark, { smooth: true, lw: 1.3 });
  }, s);
}

function gardener(ctx, x, p, col) {
  const t = p.t || 0;
  let pose, can = false;
  if (p.anim === 'walk') {
    pose = walkPose(t, { swing: 0, lean: 0.22 });
    pose.nearHand = [11, -9]; pose.farHand = [10, -10];
  } else if (p.anim === 'attack' && t >= 0.5 && t < 0.75) {
    pose = { ...idlePose(0), nearHand: [5, -22], farHand: [-4, -21], eyes: 'happy', mouth: 'grin', bob: -2 };
  } else if (p.anim === 'attack' && t >= 0.75) {
    // Hauling it back down for the next one.
    pose = { ...idlePose(0), nearHand: [9, -14], farHand: [7, -12], lean: -0.22, brow: 1, mouth: 'grit', nearFoot: [6, 0], farFoot: [-4, 0] };
  } else if (p.anim === 'attack') {
    pose = { ...idlePose(0), nearHand: [3, -16], farHand: [-2, -16], eyes: 'shut', mouth: 'flat', headY: 2 };
  } else {
    pose = idlePose(t);
    pose.nearHand = [9, -8]; pose.farHand = [-3, -4];
    pose.nearGrip = -0.2;
    can = true;
  }
  const look = elfLook(col, {
    skin: E.skinTan, hair: E.auburn, tunic: '#e9dcc0', tunicShade: '#cdbd9c', tunicLight: '#fff8ea', back: null,
    hairBack: (c, H) => soft(c, [[-H.r * 0.4, -H.r * 0.5], [-H.r * 1.15, -H.r * 0.2], [-H.r * 1.0, H.r * 0.5], [-H.r * 0.4, H.r * 0.2]], E.auburn, { lw: 2 }),
    // A straw sun hat with a ribbon. Gardeners do not do hoods.
    hat: (c, H) => {
      const r = H.r;
      elfEar(c, r, H.L.skin, { len: 1.4, rise: 0.6 });
      ellipse(c, 0, -r * 0.62, r * 1.65, r * 0.34, '#e8c56a', { sd: 1.4, ld: 1 });
      ellipse(c, -r * 0.05, -r * 0.95, r * 0.85, r * 0.6, '#e8c56a', { sd: 2, ld: 1.2 });
      rrect(c, -r * 0.85, -r * 0.85, r * 1.7, r * 0.3, 1.5, col.main, { lw: 1.6, light: false, shade: col.dark, sd: 1 });
    },
    nearItem: can ? (c) => {
      // A watering can, mid-pour.
      at(c, 0, 0, 1.3, (g) => {
        rrect(g, -5, -4, 10, 9, 2.5, E.silver, { sd: 2, lw: 2 });
        limb(g, [[4, -1], [10, -6]], 2, E.silver, { lw: 1.8 });
        circle(g, 10.5, -6.5, 1.8, E.silverDark, { lw: 1.4, light: false });
        limb(g, [[-5, -3], [-7.5, 0], [-5, 3]], 1.6, E.silverDark, { smooth: true, lw: 1.5 });
      });
      for (const [dx, dy] of [[11, 9], [9, 13], [12.5, 15]]) dot(c, dx, dy, 1, '#7cc6f0');
    } : null,
  });
  at(ctx, x, 0, 0, (c) => folk(c, look, pose), 0.72);
}

const seedSlinger = {
  w: 112, h: 94,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const walk = p.anim === 'walk', atk = p.anim === 'attack';
    const spin = walk ? t * TAU : 0;
    const REST = -1.95, HIT = 1.15;
    let bend = REST + (p.anim === 'idle' ? wave(t) * 0.03 : 0);
    if (atk) {
      if (t < 0.42) bend = REST - ease(t / 0.42) * 0.15 + Math.sin(t * 70) * 0.015;
      else if (t < 0.5) bend = lerp(REST - 0.15, HIT, easeIn((t - 0.42) / 0.08));
      else if (t < 0.75) { const u = (t - 0.5) / 0.25; bend = HIT * Math.cos(u * Math.PI * 1.5) * (1 - u * 0.5); }
      else bend = lerp(-0.25, REST, ease((t - 0.75) / 0.25));
    }
    const tied = !atk || t < 0.46 || t >= 0.75;
    const loaded = !atk || t < 0.5 || t >= 0.87;
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 0.8 : 0;

    // Far wheels.
    wheel(ctx, -14, -12, 9.5, spin + 0.4, { wood: shade(E.paleWood, -0.2), rim: shade(E.wood, -0.25), hub: E.silverDark });
    wheel(ctx, 22, -12, 9.5, spin + 0.4, { wood: shade(E.paleWood, -0.2), rim: shade(E.wood, -0.25), hub: E.silverDark });
    ctx.save();
    ctx.translate(0, bob);
    beam(ctx, -28, -15, 36, -15, 6, E.wood, { grain: true });
    // The sapling, then the tub it grows in.
    const { tip, angle } = sapling(ctx, 6, -33, 38, bend);
    // A cup of two leaves at the top, with a pod in it when loaded.
    leaf(ctx, tip[0], tip[1], 11, 6, angle - Math.PI / 2 - 0.8, E.leafLight, { lw: 1.6 });
    if (loaded) pod(ctx, tip[0] + Math.sin(angle) * 4.5, tip[1] - Math.cos(angle) * 4.5, 1.15, angle);
    leaf(ctx, tip[0], tip[1], 11, 6, angle - Math.PI / 2 + 0.8, E.leaf, { lw: 1.6 });
    // The rope, taut when tied, slack when not.
    const peg = [-17, -33];
    if (tied) line(ctx, [peg, [tip[0] + Math.cos(angle) * 2, tip[1] + Math.sin(angle) * 2]], '#d9c08a', 1.6);
    else line(ctx, [peg, [-21, -26], [-22, -18]], '#d9c08a', 1.6, { smooth: true });
    const tub = (b) => roundPath(b, [[-20, -35, 2], [32, -35, 2], [28, -16, 3], [-16, -16, 3]]);
    paint(ctx, tub, col.main, { shade: col.dark, light: col.light, sd: 3 });
    clipped(ctx, tub, (c) => { c.fillStyle = E.silver; c.fillRect(-30, -30, 70, 3); c.fillRect(-30, -22, 70, 3); });
    paint(ctx, tub, null);
    ellipse(ctx, 6, -35, 25, 3, E.soil, { light: false, sd: 1.2 });
    rrect(ctx, -20, -36, 5, 7, 1.5, E.wood, { lw: 1.6, light: false });
    ctx.restore();
    gardener(ctx, -38, p, col);
    // Near wheels.
    wheel(ctx, -16, -10, 10, spin, { wood: E.paleWood, rim: E.wood, hub: E.silverDark });
    wheel(ctx, 24, -10, 10, spin, { wood: E.paleWood, rim: E.wood, hub: E.silverDark });
  },
};

// ---------------------------------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------------------------------

// A silver curl, for the very top of things.
function curlFinial(ctx, x, y, color = E.silver) {
  limb(ctx, [[x, y + 1], [x + 0.5, y - 4], [x + 3.5, y - 6.5], [x + 5.5, y - 4], [x + 3.5, y - 2.4]], 1.9, color, { smooth: true });
}

// A tall elvish roof: a cone whose tip leans over, shingled with leaves, in the player color.
// Like the hoods, but for houses. Returns the tip.
function hoodRoof(ctx, cx, baseY, w, h, col, o = {}) {
  const lean = o.lean ?? w * 0.1;
  const tx = cx + lean, ty = baseY - h;
  const n = o.scallops ?? Math.max(3, Math.round(w / 13));
  const build = (b) => {
    b.moveTo(cx - w / 2, baseY);
    b.quadraticCurveTo(cx - w * 0.14, baseY - h * 0.42, tx, ty);
    b.quadraticCurveTo(cx + w * 0.16, baseY - h * 0.45, cx + w / 2, baseY);
    for (let i = n - 1; i >= 0; i--) {
      const x0 = cx - w / 2 + ((i + 1) * w) / n, x1 = cx - w / 2 + (i * w) / n;
      b.quadraticCurveTo((x0 + x1) / 2, baseY + (o.drop ?? 6), x1, baseY);
    }
    b.closePath();
  };
  paint(ctx, build, col.main, { shade: col.dark, light: col.light, sd: w * 0.13, ld: 2 });
  const rows = o.rows ?? 3;
  clipped(ctx, build, (c) => {
    c.beginPath();
    for (let r = 1; r <= rows; r++) {
      const f = r / (rows + 0.7);
      const y = ty + (baseY - ty) * f, mx = tx + (cx - tx) * f, half = (w / 2) * f;
      const m = Math.max(2, Math.round(n * f));
      c.moveTo(mx - half, y);
      for (let i = 0; i < m; i++) {
        const x0 = mx - half + (i * 2 * half) / m, x1 = mx - half + ((i + 1) * 2 * half) / m;
        c.quadraticCurveTo((x0 + x1) / 2, y + 2 + 4 * f, x1, y);
      }
    }
    c.lineWidth = even(c, 1.3);
    c.strokeStyle = col.dark;
    c.stroke();
  });
  paint(ctx, build, null);
  if (o.finial !== false) curlFinial(ctx, tx, ty);
  return [tx, ty];
}

// A round window with a warm light in it.
function roundWindow(ctx, x, y, r, o = {}) {
  circle(ctx, x, y, r + 2.2, o.frame || E.paleWood, { sd: 1.4, lw: 2 });
  circle(ctx, x, y, r, '#ffd77a', { shade: '#e8a94a', light: false, sd: r * 0.4, lw: 1.8 });
  line(ctx, [[x - r, y], [x + r, y]], o.frame || E.paleWood, 1.4);
  line(ctx, [[x, y - r], [x, y + r]], o.frame || E.paleWood, 1.4);
}

// A pointed doorway. Elves do not do square ones.
function pointedArch(b, x, y, w, h) {
  b.moveTo(x - w / 2, y);
  b.lineTo(x - w / 2, y - h * 0.6);
  b.quadraticCurveTo(x - w / 2, y - h * 0.92, x, y - h);
  b.quadraticCurveTo(x + w / 2, y - h * 0.92, x + w / 2, y - h * 0.6);
  b.lineTo(x + w / 2, y);
  b.closePath();
}

// The houses in the Great Tree: x, y (the floor), width, and roof height.
const TREEHOUSES = [[-72, -150, 30, 38], [74, -150, 26, 32], [-2, -196, 26, 26]];
// Where a treehouse's roof comes to a point. Must match hoodRoof() as treehouse() calls it.
const roofTip = ([x, y, w, h]) => [x + w * 1.35 * 0.1, y - w * 0.68 - h];

// A little hut up a tree: a round wall, a window, a platform, and a hood roof.
function treehouse(ctx, x, y, w, roofH, col, o = {}) {
  ellipse(ctx, x, y + 1, w * 0.7, 4, E.wood, { light: false, sd: 1.6 });
  beam(ctx, x - w * 0.4, y + 3, x - w * 0.1, y + 11, 3, E.wood, { light: false });
  const wall = (b) => rrectPath(b, x - w / 2, y - w * 0.72, w, w * 0.72, 3);
  paint(ctx, wall, E.paleWood, { sd: 2.4 });
  clipped(ctx, wall, (c) => { for (let i = 1; i < 4; i++) line(c, [[x - w / 2 + (w * i) / 4, y - w], [x - w / 2 + (w * i) / 4, y]], shade(E.paleWood, -0.22), 1); });
  paint(ctx, wall, null);
  roundWindow(ctx, x + (o.winX ?? 0), y - w * 0.38, w * 0.13);
  return hoodRoof(ctx, x, y - w * 0.68, w * 1.35, roofH, col, { finial: o.finial ?? false });
}

// The Great Tree: a silver-barked giant with three houses in it, banners, a door at the bottom,
// and an elf asleep in a hammock who is meant to be on watch.
function greatTree(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The back of the canopy, and a side branch for the hammock.
  clumps(ctx, [[-82, -150, 34], [-46, -186, 40], [8, -196, 40], [56, -184, 38], [88, -150, 29], [0, -150, 40]], E.canopyBack);
  limb(ctx, [[36, -118], [76, -120], [104, -131]], 7, E.trunk, { smooth: true });
  clumps(ctx, [[104, -134, 11]], E.canopy);

  // The trunk, with roots and three big boughs.
  const trunk = (b) => roundPath(b, [
    [-108, 2, 2], [-72, -4, 16], [-48, -24, 18], [-40, -76, 22], [-46, -116, 12], [-84, -144, 6], [-74, -156, 6],
    [-32, -134, 12], [-14, -168, 8], [8, -168, 8], [26, -134, 12], [62, -158, 6], [74, -148, 6], [44, -116, 12],
    [40, -76, 22], [46, -24, 18], [70, -4, 16], [106, 2, 2],
  ]);
  paint(ctx, trunk, E.trunk, { sd: 7, ld: 3, shade: shade(E.trunk, -0.2) });
  clipped(ctx, trunk, (c) => {
    for (const x of [-30, -12, 8, 26]) line(c, [[x, 0], [x + 4, -40], [x - 3, -90], [x + 2, -130]], shade(E.trunk, -0.22), 1.5, { smooth: true });
    for (const [x, y] of [[-24, -60], [18, -120], [30, -40]]) ellipse(c, x, y, 4, 2.6, shade(E.trunk, -0.3), { lw: 1.2, light: false, shade: false });
  });
  paint(ctx, trunk, null);

  // The door, in a pointed arch, with silver leaf hinges and a lantern.
  paint(ctx, (b) => pointedArch(b, 0, 0, 34, 58), shade(E.trunk, -0.28), { sd: 2, light: false });
  const doorB = (b) => pointedArch(b, 0, 0, 26, 50);
  paint(ctx, doorB, E.paleWood, { sd: 3 });
  clipped(ctx, doorB, (c) => { for (const x of [-6.5, 0, 6.5]) line(c, [[x, 0], [x, -50]], shade(E.paleWood, -0.25), 1.2); });
  paint(ctx, doorB, null);
  leaf(ctx, -13, -30, 9, 5, 0, E.silver, { lw: 1.4, vein: false });
  leaf(ctx, -13, -12, 9, 5, 0, E.silver, { lw: 1.4, vein: false });
  circle(ctx, 6, -24, 1.8, E.gold, { lw: 1.3, light: false });
  line(ctx, [[-24, -52], [-24, -46]], E.silverDark, 1);
  rrect(ctx, -27.5, -46, 7, 9, 2, '#ffd77a', { lw: 1.6, light: false, shade: '#e8a94a', sd: 1.4 });
  roundWindow(ctx, -20, -90, 7);
  roundWindow(ctx, 24, -66, 6);

  // The front of the canopy.
  clumps(ctx, [[-96, -124, 19], [-64, -132, 24], [-32, -150, 22], [30, -152, 22], [62, -136, 24], [96, -122, 18]], E.canopy);

  // Banners in the player color, hanging from the boughs.
  const sprig = (c, w) => leaf(c, -w * 0.05, w * 0.35, w * 0.6, w * 0.32, -Math.PI / 2, E.silver, { lw: 1.3, vein: false });
  banner(ctx, -64, -112, 17, 42, col.main, { foot: 'notch', shade: col.dark, emblem: sprig, bar: E.paleWood });
  banner(ctx, 26, -124, 17, 40, col.main, { foot: 'notch', shade: col.dark, emblem: sprig, bar: E.paleWood });

  // The hammock, and the lookout in it, who is looking out of the insides of his eyelids.
  line(ctx, [[52, -120], [56, -100]], '#d9c08a', 1.4);
  line(ctx, [[102, -128], [98, -104]], '#d9c08a', 1.4);
  const sling = (b) => { b.moveTo(54, -101); b.quadraticCurveTo(77, -78, 100, -104); b.quadraticCurveTo(77, -91, 54, -101); b.closePath(); };
  paint(ctx, sling, '#f1e6cc', { sd: 1.6, lw: 2 });
  clipped(ctx, sling, (c) => { for (const x of [62, 74, 86]) { c.fillStyle = col.light; c.fillRect(x, -110, 5, 30); } });
  paint(ctx, sling, null, { lw: 2 });
  at(ctx, 63, -101, -0.3, (c) => {
    paint(c, (b) => { b.moveTo(-4, -2); b.quadraticCurveTo(-9, -8, -15, -6); b.quadraticCurveTo(-8, -2, -3, 3); b.closePath(); }, col.main, { shade: col.dark, lw: 1.6, sd: 1 });
    circle(c, 0, 0, 4.6, E.skin, { lw: 1.6, sd: 1 });
    eyes(c, 1.4, 0, { gap: 2.4, r: 0.8, shut: true });
  });
  elfBoot(E.boots)(ctx, 89, -101, true);
  for (const [x, y, s] of [[70, -112, 3], [76, -119, 4]]) line(ctx, [[x, y], [x + s, y], [x, y + s], [x + s, y + s]], OUTLINE, 1.2);

  // Three houses up in the branches.
  TREEHOUSES.forEach(([x, y, w, h], i) => treehouse(ctx, x, y, w, h, col, { winX: [-3, 3, 0][i] }));

  cracks(ctx, hurt, [[-36, -110, 30, 50], [12, -80, 26, 50], [-40, -40, 22, 30], [20, -40, 22, 30]], 61);
}

const keepArt = {
  w: 240, h: 260,
  draw(ctx, p) { rising(ctx, p, 200, 248, (c) => greatTree(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    const ph = (k) => loop(p.time + k, 1.3);
    // Flags on the three roofs.
    TREEHOUSES.forEach((th, i) => { const [x, y] = roofTip(th); flagpole(ctx, x, y + 1, i === 2 ? 7 : 9, p.color, ph(i * 0.3), { w: 13, fh: 8, shape: i ? 'pennant' : 'swallowtail' }); });
    // A leaf or two, coming down slowly.
    for (let i = 0; i < 2; i++) {
      const u = loop(p.time + i * 2.7, 5.4);
      const x = (i ? 50 : -60) + Math.sin(u * TAU * 2) * 10, y = -120 + u * 118;
      ctx.globalAlpha = u < 0.85 ? 1 : (1 - u) / 0.15;
      leaf(ctx, x, y, 7, 4, Math.sin(u * TAU * 2) * 0.8, i ? E.leafLight : E.leaf, { lw: 1.4, vein: false });
      ctx.globalAlpha = 1;
    }
    if (p.hurt > 0.4) { smoke(ctx, -30, -150, p.time, p.hurt); smoke(ctx, 50, -120, p.time + 0.7, p.hurt); }
  },
};

// The Bower: a hut of woven willow under a tall roof, with a curtain of vines for a door, and a
// target outside where every arrow is in the middle. One went through an apple. On purpose.
function bower(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  clumps(ctx, [[-42, -34, 14], [-33, -54, 16], [33, -56, 16], [44, -34, 13]], E.canopyBack);
  const wall = (b) => rrectPath(b, -35, -50, 70, 50, 4);
  paint(ctx, wall, E.paleWood, { sd: 3 });
  clipped(ctx, wall, (c) => {
    for (let y = -46, i = 0; y < 2; y += 5, i++) {
      line(c, [[-40, y], [40, y]], shade(E.paleWood, -0.28), 1.1);
      for (let x = -38 + (i % 2) * 6; x < 40; x += 12) line(c, [[x + 1, y - 2.5], [x + 5, y - 2.5]], shade(E.paleWood, 0.25), 1.4);
    }
    for (const x of [-26, -13, 13, 26]) line(c, [[x, -50], [x, 0]], shade(E.paleWood, -0.38), 1.6);
  });
  paint(ctx, wall, null);
  // A doorway hung with vines.
  const doorB = (b) => pointedArch(b, 0, 0, 22, 34);
  paint(ctx, doorB, '#3a3236', { shade: false, light: false });
  clipped(ctx, doorB, (c) => {
    for (const [x, len] of [[-7, 26], [-2.5, 20], [2, 28], [6.5, 22]]) {
      line(c, [[x, -36], [x + 1, -36 + len]], E.leafDark, 1.4);
      for (let y = -32; y < -36 + len; y += 6) leaf(c, x, y, 5, 3, (y % 12 ? 0.6 : 2.5), E.leaf, { lw: 1.2, vein: false });
    }
  });
  paint(ctx, doorB, null);
  // Climbing roses up the left side, and a lantern on the right.
  limb(ctx, [[-30, 0], [-33, -14], [-28, -28], [-32, -42]], 1.6, E.leafDark, { smooth: true, lw: 1.4 });
  for (const [x, y] of [[-33, -10], [-28, -24], [-31, -38]]) circle(ctx, x, y, 2.6, '#ff8fb8', { lw: 1.4, light: false, sd: 0.8 });
  roundWindow(ctx, 20, -30, 5);
  hoodRoof(ctx, -2, -46, 90, 58, col, { lean: 9 });
  line(ctx, [[-28, -46], [-28, -40]], E.silverDark, 1);
  rrect(ctx, -31.5, -40, 7, 9, 2, '#ffd77a', { lw: 1.6, light: false, shade: '#e8a94a', sd: 1.4 });

  // The target, with every arrow in the middle. And an apple on top, with an arrow through it.
  const tx = 46, ty = -22;
  limb(ctx, [[tx - 5, 0], [tx, ty - 4]], 2.4, E.wood);
  limb(ctx, [[tx + 5, 0], [tx, ty - 4]], 2.4, shade(E.wood, -0.15));
  circle(ctx, tx, ty, 8.5, '#fffdf5', { sd: 2 });
  circle(ctx, tx, ty, 5.9, '#e0453a', { lw: 1.4, light: false, sd: 1.2 });
  circle(ctx, tx, ty, 3.2, '#fffdf5', { lw: 1.2, light: false, shade: false });
  circle(ctx, tx, ty, 1.4, GOLD, { lw: 1.1, light: false, shade: false });
  for (const [dx, dy] of [[-7, -5], [-7.5, 0.5], [-6, 4]]) {
    limb(ctx, [[tx, ty], [tx + dx, ty + dy]], 1.4, '#d9b27c', { lw: 1.2 });
    poly(ctx, [[tx + dx, ty + dy], [tx + dx - 2.6, ty + dy - 1.6], [tx + dx - 2.6, ty + dy + 1.6]], col.main, { lw: 1.1, light: false, shade: false });
  }
  circle(ctx, tx, ty - 12.5, 4.2, '#e0453a', { sd: 1.4, lw: 1.8 });
  limb(ctx, [[tx, ty - 16.5], [tx + 1, ty - 19]], 1.2, E.bark, { lw: 1.1 });
  limb(ctx, [[tx - 8, ty - 14.5], [tx + 8, ty - 11.5]], 1.3, '#d9b27c', { lw: 1.2 });
  poly(ctx, [[tx - 8, ty - 14.5], [tx - 10.5, ty - 16.5], [tx - 10.2, ty - 12.9]], col.main, { lw: 1.1, light: false, shade: false });

  cracks(ctx, hurt, [[-34, -46, 26, 24], [10, -46, 24, 24], [-20, -96, 40, 30]], 71);
}

const barracksArt = {
  w: 120, h: 130,
  draw(ctx, p) { rising(ctx, p, 98, 112, (c) => bower(c, p), barracksArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // A firefly or two around the lantern.
    for (let i = 0; i < 2; i++) {
      const u = loop(p.time + i * 1.3, 2.6);
      const x = -28 + Math.sin(u * TAU + i) * 9, y = -46 + Math.cos(u * TAU * 2 + i) * 5;
      sparkle(ctx, x, y, 2.4 + Math.sin(u * TAU * 3) * 0.8, '#fff4a8');
    }
    if (p.hurt > 0.4) smoke(ctx, 10, -70, p.time + 0.5, p.hurt);
  },
};

// The Lookout Bough: a silver birch with a platform, a hood roof, a rope ladder, and a nest of
// chicks. The lookout reads until something needs shooting.
function lookout(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // Boughs and leaves behind the platform.
  limb(ctx, [[-4, -72], [-26, -88], [-38, -96]], 5, E.birch, { smooth: true });
  limb(ctx, [[4, -78], [26, -94], [38, -100]], 5, E.birch, { smooth: true });
  clumps(ctx, [[-38, -100, 13], [-27, -112, 14], [28, -114, 14], [39, -102, 13]], E.canopy);
  // The trunk.
  const trunk = (b) => roundPath(b, [[-20, 2, 2], [-10, -6, 6], [-8, -40, 8], [-7, -100, 3], [7, -100, 3], [8, -40, 8], [10, -6, 6], [20, 2, 2]]);
  paint(ctx, trunk, E.birch, { shade: '#d4cec0', sd: 4, ld: 2 });
  clipped(ctx, trunk, (c) => {
    for (const [x, y, w] of [[-7, -16, 6], [2, -28, 5], [-6, -46, 5], [1, -60, 6], [-5, -74, 4], [2, -86, 5], [-8, -6, 5], [4, -10, 4]]) line(c, [[x, y], [x + w, y + 0.6]], '#3f3633', 1.8);
  });
  paint(ctx, trunk, null);
  // The rope ladder.
  line(ctx, [[12, -82], [12, -2]], '#d9c08a', 1.2);
  line(ctx, [[20, -82], [20, -2]], '#d9c08a', 1.2);
  for (let y = -76; y < 0; y += 9) line(ctx, [[12, y], [20, y]], E.wood, 1.8);
  // The nest, with chicks who would like a worm, please.
  ellipse(ctx, -36, -89, 8, 3.6, '#b5834f', { sd: 1.4, light: false });
  for (const x of [-40, -36, -32]) {
    circle(ctx, x, -93, 2.6, '#f7dc6f', { lw: 1.4, light: false, sd: 0.8 });
    poly(ctx, [[x + 1, -95], [x + 3.8, -96.5], [x + 1.4, -93.2]], '#f08a3c', { lw: 1, light: false, shade: false });
  }
  line(ctx, [[-44, -89], [-28, -88]], '#d9aa6e', 1);

  // The lookout, behind the railing.
  const active = (p.active || 0) > 0.25;
  at(ctx, 4, -88, 0, (c) => {
    const look = elfLook(col, { hood: { tall: 1.9, lean: 0.5 } });
    let pose;
    if (active) {
      look.farItem = (g) => { const [a, b] = elfBow(g, 14); bowstring(g, a, b); };
      look.nearItem = (g) => arrow(g, 16, { fletch: col.main, head: E.silver });
      pose = { ...idlePose(0), nearHand: [-2, -13], nearGrip: Math.PI / 2, farHand: [13, -12], farGrip: 0, farBend: 1, brow: 1, mouth: 'flat', look: 1 };
    } else {
      // A book in the player color. It is about trees.
      look.beforeNear = (g) => at(g, 10, -13, -0.25, (h) => {
        rpoly(h, [[-5.5, -4.5], [0, -3], [0, 4.5], [-5.5, 3]], 1, col.main, { lw: 1.6, light: false, shade: col.dark, sd: 1 });
        rpoly(h, [[5.5, -4.5], [0, -3], [0, 4.5], [5.5, 3]], 1, col.light, { lw: 1.6, light: false, shade: false });
      });
      pose = { ...idlePose(0), nearHand: [12, -11], farHand: [8, -12], headTilt: 0.14, look: 0.8, eyes: 'open', mouth: 'smile' };
    }
    folk(c, look, pose);
  }, 0.72);
  // The platform and its railing.
  ellipse(ctx, 0, -84, 32, 6, E.wood, { sd: 2, ld: 1.2 });
  beam(ctx, -12, -72, -28, -83, 3, E.wood, { light: false });
  beam(ctx, 12, -72, 28, -83, 3, E.wood, { light: false });
  for (const x of [-26, -13, 0, 13, 26]) limb(ctx, [[x, -85], [x, -92]], 2.2, E.paleWood);
  limb(ctx, [[-28, -92], [-14, -94], [0, -92], [14, -94], [28, -92]], 2.6, E.paleWood, { smooth: true });
  // Posts and the roof.
  limb(ctx, [[-25, -92], [-23, -126]], 2.6, E.paleWood);
  limb(ctx, [[25, -92], [23, -126]], 2.6, E.paleWood);
  hoodRoof(ctx, 0, -123, 70, 26, col, { finial: false, lean: 7 });

  cracks(ctx, hurt, [[-8, -70, 16, 34], [-8, -36, 16, 30]], 81);
}

const towerArt = {
  w: 110, h: 170,
  draw(ctx, p) { rising(ctx, p, 64, 152, (c) => lookout(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 7, -148, 8, p.color, loop(p.time, 1.2), { w: 14, fh: 8 });
    if (p.hurt > 0.4) smoke(ctx, -6, -104, p.time, p.hurt);
  },
};

// A moonflower: petals like pale silk, a gold middle, and a sleepy face, because moonflowers
// stay up all night and are not morning people.
function moonflower(ctx, x, y, r, o = {}) {
  const n = o.petals ?? 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (o.rot || 0);
    at(ctx, x, y, a, (c) => ellipse(c, r * 0.55, 0, r * 0.5, r * 0.32, E.petal, { shade: E.petalShade, light: '#ffffff', sd: r * 0.14, ld: r * 0.06, lw: 1.8 }));
  }
  circle(ctx, x, y, r * 0.36, E.gold, { sd: r * 0.1, lw: 1.6 });
  if (o.face) {
    eyes(ctx, x + r * 0.05, y - r * 0.02, { gap: r * 0.28, r: Math.max(0.8, r * 0.06), shut: true });
    mouth(ctx, x + r * 0.05, y + r * 0.16, 'smile', r * 0.08);
  }
}

// The Petal Garden: moonflowers behind a picket fence in the player color, a watering can, and a
// snail who has been heading for the big flower since Tuesday.
function petalGarden(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  clumps(ctx, [[-42, -30, 14], [-22, -40, 14], [24, -40, 14], [44, -28, 13]], E.canopyBack);
  ellipse(ctx, 0, -12, 52, 9, E.soil, { light: false, sd: 2 });
  // Stems, then leaves, then flowers.
  const flowers = [[-30, -54, 12, -0.1], [2, -80, 16, 0.2], [30, -58, 13, 0], [-12, -36, 9, 0.3], [42, -34, 9, 0.1]];
  for (const [x, y] of flowers) limb(ctx, [[x * 0.6, -12], [x * 0.8 + 4, (y - 12) / 2], [x, y]], 2.4, E.leafDark, { smooth: true, lw: 2 });
  leaf(ctx, -10, -26, 12, 6, -2.4, E.leaf);
  leaf(ctx, 6, -34, 13, 6.5, -0.6, E.leafLight);
  leaf(ctx, 22, -24, 11, 6, -0.4, E.leaf);
  leaf(ctx, -26, -24, 10, 5.5, -2.8, E.leafLight);
  flowers.forEach(([x, y, r, rot], i) => moonflower(ctx, x, y, r, { rot, face: i === 1 }));
  // A heap of picked petals in a basket.
  rrect(ctx, -56, -12, 16, 10, 3, E.wood, { sd: 1.6 });
  for (const [x, y] of [[-52, -14], [-46, -15], [-49, -17]]) ellipse(ctx, x, y, 3.2, 2, E.petal, { lw: 1.3, light: false, shade: E.petalShade, sd: 0.8 });
  // The fence.
  rrect(ctx, -56, -14, 112, 4, 1.5, E.paleWood, { lw: 1.8, light: false, sd: 1 });
  rrect(ctx, -56, -6, 112, 4, 1.5, E.paleWood, { lw: 1.8, light: false, sd: 1 });
  for (let x = -48; x <= 48; x += 12) {
    rpoly(ctx, [[x - 4, 2], [x - 4, -16], [x, -22], [x + 4, -16], [x + 4, 2]], 1.2, col.main, { shade: col.dark, light: col.light, sd: 2, lw: 2 });
  }
  // The snail, on a picket, mid-journey.
  at(ctx, 24, -17, 0, (c) => {
    limb(c, [[-5, 0], [4, 0], [6, -3]], 2.6, '#d9c8a0', { lw: 1.4, smooth: true });
    line(c, [[5.4, -3], [6.6, -6.4]], OUTLINE, 0.9);
    line(c, [[6.2, -3], [8.2, -5.6]], OUTLINE, 0.9);
    circle(c, -0.5, -3.4, 3.8, '#e09a5a', { lw: 1.4, sd: 1 });
    line(c, [[-0.5, -3.4], [0.8, -4.4], [0.4, -5.6], [-1.4, -5.6], [-2.6, -3.8], [-1.6, -1.6], [1, -1.2], [2.6, -3.2]], shade('#e09a5a', -0.4), 0.9, { smooth: true });
  });
  // A watering can, resting.
  at(ctx, 47, -1, 0, (c) => {
    rrect(c, -5, -9, 10, 9, 2.5, E.silver, { sd: 2, lw: 1.8 });
    limb(c, [[4, -4], [9.5, -9]], 1.8, E.silver, { lw: 1.6 });
    limb(c, [[-4, -9], [0, -13], [4, -9]], 1.4, E.silverDark, { smooth: true, lw: 1.3 });
  });

  cracks(ctx, hurt, [[-40, -14, 30, 10], [10, -14, 30, 10]], 91);
}

const mineArt = {
  w: 120, h: 120,
  draw(ctx, p) { rising(ctx, p, 98, 100, (c) => petalGarden(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // The flowers twinkle now and then, and a petal floats off to be counted.
    const tw = loop(p.time, 2.4);
    for (const [x, y, ph] of [[-34, -60, 0], [8, -88, 0.33], [34, -64, 0.66]]) {
      const u = loop(tw + ph, 1);
      if (u < 0.3) sparkle(ctx, x, y, 4.5 * Math.sin((u / 0.3) * Math.PI), '#ffffff');
    }
    const u = loop(p.time, 4);
    ctx.globalAlpha = 1 - u;
    ellipse(ctx, 6 + Math.sin(u * TAU) * 8, -84 - u * 30, 3.2, 2, E.petal, { lw: 1.2, light: false, shade: E.petalShade, sd: 0.8, rot: u * 3 });
    ctx.globalAlpha = 1;
    flagpole(ctx, -48, -22, 14, p.color, loop(p.time, 1.3), { w: 12, fh: 7, shape: 'pennant' });
    if (p.hurt > 0.4) smoke(ctx, -6, -40, p.time, p.hurt);
  },
};

// The Moonwell: a ring of pale stone, water with the moon in it, a hood roof with a crescent on
// top, a silver bucket, and a frog. The water tastes of moonlight, and a little of pennies.
function moonwell(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // Posts, crossbar, and the bucket on its rope.
  for (const x of [-32, 32]) {
    limb(ctx, [[x, -24], [x * 0.97, -90]], 4, E.paleWood, { light: true });
    for (let i = 0; i < 3; i++) leaf(ctx, x + (i % 2 ? 2 : -2), -40 - i * 16, 7, 4, i % 2 ? -0.5 : -2.6, E.leaf, { lw: 1.4, vein: false });
  }
  beam(ctx, -36, -80, 36, -80, 4, E.wood);
  line(ctx, [[8, -80], [8, -56]], '#d9c08a', 1.3);
  rpoly(ctx, [[2, -56], [14, -56], [12.5, -46], [3.5, -46]], 1.5, E.silver, { sd: 1.6, lw: 1.8 });
  limb(ctx, [[3, -56], [8, -60], [13, -56]], 1.2, E.silverDark, { smooth: true, lw: 1.1 });
  // The well.
  const wall = (b) => { b.moveTo(-40, -26); b.lineTo(-40, -2); b.ellipse(0, -2, 40, 8, 0, Math.PI, 0, true); b.lineTo(40, -26); b.ellipse(0, -26, 40, 9, 0, 0, Math.PI, false); b.closePath(); };
  paint(ctx, wall, E.stone, { sd: 5, ld: 2, shade: '#b3b8c2' });
  stones(ctx, wall, -40, -36, 40, 8, { size: 8, color: alpha('#5a6070', 0.35) });
  paint(ctx, wall, null);
  ellipse(ctx, 0, -26, 40, 9, shade(E.stone, 0.1), { sd: 1.5, light: false });
  const pool = (b) => ellipsePath(b, 0, -26, 32, 6.2);
  paint(ctx, pool, E.water, { shade: '#6fb8d8', light: false, sd: 3 });
  clipped(ctx, pool, (c) => {
    paint(c, (b) => { b.arc(-6, -26, 4.2, 0.6, Math.PI * 2 - 0.6); b.arc(-3.6, -26.6, 3.4, Math.PI * 2 - 0.9, 0.9, true); b.closePath(); }, '#fff6c2', { outline: false, shade: false, light: false });
    circle(c, 14, -25, 1.8, GOLD, { lw: 1, light: false, shade: false });
    circle(c, 19, -27, 1.5, GOLD, { lw: 1, light: false, shade: false });
  });
  // The frog. He has been asked to leave. He has not.
  at(ctx, -26, -30, 0, (c) => {
    ellipse(c, 0, -3, 6, 4.4, '#7cc25a', { sd: 1.4, lw: 1.8 });
    circle(c, 2, -7.4, 2.4, '#7cc25a', { lw: 1.5, light: false, sd: 0.8 });
    circle(c, 5.4, -6.6, 2.4, '#7cc25a', { lw: 1.5, light: false, sd: 0.8 });
    dot(c, 2.4, -7.6, 1, OUTLINE); dot(c, 5.8, -6.8, 1, OUTLINE);
    line(c, [[2, -3], [5, -2.4], [6.6, -3.6]], OUTLINE, 1);
  });
  // The roof, with a crescent moon on top.
  const [tx, ty] = hoodRoof(ctx, 0, -86, 88, 26, col, { finial: false, lean: 6 });
  limb(ctx, [[tx, ty + 2], [tx, ty - 4]], 1.8, E.silver);
  paint(ctx, (b) => { b.arc(tx, ty - 9, 5, 0.5, Math.PI * 2 - 0.5); b.arc(tx + 2.4, ty - 9.6, 4, Math.PI * 2 - 0.85, 0.85, true); b.closePath(); }, E.silverLight, { sd: 1.2, lw: 1.8, shade: E.silverDark });

  cracks(ctx, hurt, [[-34, -22, 30, 16], [6, -22, 28, 16]], 101);
}

const specialArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 96, 124, (c) => moonwell(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // The water glows, and sparkles rise out of it, which is the mending.
    glow(ctx, 0, -27, 26, '#e8f8ff', 0.22 + Math.sin(p.time * 2) * 0.06);
    for (let i = 0; i < 3; i++) {
      const u = loop(p.time + i * 0.7, 2.1);
      sparkle(ctx, -16 + i * 14 + Math.sin(u * 7 + i) * 3, -30 - u * 40, 3.6 * Math.sin(u * Math.PI), '#ffffff');
    }
    if (p.hurt > 0.4) smoke(ctx, -10, -60, p.time, p.hurt);
  },
};

// The Fletchery: a workshop in the stump of a very old tree, with a hood roof on top for a lid and
// a sprout on the rim, because the stump has not quite finished being a tree. New arrows stand in
// a rack to dry. Out front is a straw target with one arrow dead in the middle, and a dozen more in
// the grass all around it. Everybody says the one in the middle was theirs.

// The stump is wider than its roof, so the cut face shows all round the roof like a hat brim.
const STUMP = { x: -10, top: -44, r: 36, face: 10 };
const FLETCH_ROOF = { x: -11, base: -46, w: 56, h: 54, lean: 10 };

// A finished arrow stuck in the ground at x, y, leaning by rot: a shaft and a white fletching,
// big enough to read as an arrow and not as a weed.
function stuckArrow(ctx, x, y, rot, fletch = '#fffdf5') {
  at(ctx, x, y, rot, (c) => {
    limb(c, [[0, 0], [0, -14]], 1.6, E.shaft, { lw: 1.3 });
    poly(c, [[0, -10.5], [2.3, -13.5], [2.3, -18], [0, -16], [-2.3, -18], [-2.3, -13.5]], fletch, { lw: 1.2, light: false, shade: false });
  });
}

function fletchery(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  const { x: SX, top: TOP, r: SR, face: FY } = STUMP;
  clumps(ctx, [[-44, -40, 12], [22, -50, 12], [34, -34, 10]], E.canopyBack);

  // The stump, with its roots spread out like toes, and the cut face on top.
  const stump = (b) => roundPath(b, [[SX - SR - 11, 2, 2], [SX - SR - 1, -8, 9], [SX - SR, TOP, 2], [SX + SR, TOP, 2], [SX + SR + 1, -8, 9], [SX + SR + 11, 2, 2]]);
  paint(ctx, stump, E.bark, { sd: 5, ld: 2 });
  clipped(ctx, stump, (c) => {
    for (const x of [-29, -18, 10, 22]) line(c, [[SX + x, 2], [SX + x + 2, -16], [SX + x - 1, -32], [SX + x + 1, TOP]], shade(E.bark, -0.3), 1.4, { smooth: true });
    for (const [x, len] of [[-41, 12], [30, 12]]) line(c, [[SX + x, 1], [SX + x + len * 0.4, -4], [SX + x + len * 0.7, -6]], shade(E.bark, -0.3), 1.2, { smooth: true });
    ellipse(c, SX - 24, -30, 2.4, 3.4, shade(E.bark, -0.45), { lw: 1.2, light: false, shade: false });
  });
  paint(ctx, stump, null);
  // The cut face, rings and all, which say the tree was older than anybody's grandmother.
  ellipse(ctx, SX, TOP, SR, FY, '#ecd3a2', { light: false, sd: 1.6 });
  ctx.beginPath();
  for (const f of [0.82, 0.62, 0.42]) ellipsePath(ctx, SX + (1 - f) * 3, TOP + (1 - f) * 1.5, SR * f, FY * f);
  ctx.lineWidth = even(ctx, 1.2); ctx.strokeStyle = '#b98f5c'; ctx.stroke();
  // The sprout, growing out of the rim. The stump has not quite finished being a tree.
  limb(ctx, [[SX + SR - 7, TOP + 2], [SX + SR - 4, TOP - 7], [SX + SR - 5, TOP - 15]], 2, E.bark, { smooth: true, lw: 2 });
  leaf(ctx, SX + SR - 4, TOP - 7, 9, 5, -0.5, E.leaf, { lw: 1.5 });
  leaf(ctx, SX + SR - 5, TOP - 15, 8, 4.6, -1.9, E.leafLight, { lw: 1.5 });

  // The door and a round window, cut into the stump.
  paint(ctx, (b) => pointedArch(b, SX - 6, 0, 22, 34), shade(E.bark, -0.3), { sd: 2, light: false });
  const doorB = (b) => pointedArch(b, SX - 6, 0, 16, 28);
  paint(ctx, doorB, E.paleWood, { sd: 2.6 });
  clipped(ctx, doorB, (c) => { for (const x of [-3, 2.5]) line(c, [[SX - 6 + x, 0], [SX - 6 + x, -30]], shade(E.paleWood, -0.25), 1.1); });
  paint(ctx, doorB, null);
  leaf(ctx, SX - 14, -20, 7, 4, 0, E.silver, { lw: 1.3, vein: false });
  circle(ctx, SX - 1, -13, 1.6, E.gold, { lw: 1.2, light: false });
  roundWindow(ctx, SX + 17, -24, 4.6);

  // The roof, narrower than the stump and sitting on it like a hat on a very wide head.
  hoodRoof(ctx, FLETCH_ROOF.x, FLETCH_ROOF.base, FLETCH_ROOF.w, FLETCH_ROOF.h, col, { lean: FLETCH_ROOF.lean, finial: false });

  // The drying rack, in front on the left: two posts, a rail, and new arrows standing in it
  // feathers up, the feathers freshly done in the player color.
  const RX = -46;
  limb(ctx, [[RX - 8, 2], [RX - 8, -22]], 2.4, E.wood);
  limb(ctx, [[RX + 8, 2], [RX + 8, -22]], 2.4, E.wood);
  for (let i = 0; i < 4; i++) {
    const x = RX - 5.4 + i * 3.6, top = -42 + (i % 2) * 3;
    limb(ctx, [[x, -2], [x, top + 4]], 1.4, E.shaft, { lw: 1.2 });
    poly(ctx, [[x, top + 8], [x + 3, top + 4], [x + 3, top - 2.5], [x, top], [x - 3, top - 2.5], [x - 3, top + 4]], i % 2 ? col.light : col.main, { lw: 1.2, light: false, shade: false });
  }
  beam(ctx, RX - 10, -18, RX + 10, -18, 2.6, E.paleWood, { light: false });
  // A pot of glue, with the brush left in it.
  rrect(ctx, RX + 9, -6, 7, 7, 2, col.main, { lw: 1.6, shade: col.dark, sd: 1.2, light: false });
  limb(ctx, [[RX + 12, -6], [RX + 15, -13]], 1.4, E.wood, { lw: 1.2 });

  // The target, on an easel, with every arrow but one in the grass all round it.
  const TX = 42, TY = -28, TR = 13;
  const misses = [[9, -2, -0.6], [20, -4, 0.35], [30, -7, -0.25], [51, -6, 0.3], [57, -1, -0.35],
    [3, 8, 0.45], [14, 6, -0.5], [24, 10, 0.25], [33, 5, 0.65], [41, 10, -0.3], [48, 7, 0.45], [56, 10, -0.55]];
  for (const [x, y, rot] of misses) if (y <= 0) stuckArrow(ctx, x, y, rot);
  limb(ctx, [[TX + 3, -2], [TX + 1, TY - 8]], 2.2, shade(E.wood, -0.2));
  limb(ctx, [[TX - 8, 2], [TX - 1, TY - 10]], 2.6, E.wood);
  limb(ctx, [[TX + 9, 2], [TX + 1, TY - 10]], 2.6, E.wood);
  const bale = (b) => ellipsePath(b, TX, TY, TR, TR);
  paint(ctx, bale, E.straw, { shade: E.strawDark, sd: 2.6 });
  clipped(ctx, bale, (c) => { for (const [x, y] of [[-10, -5], [-7, 5], [5, -9], [8, 6], [-2, 10], [10, -1]]) line(c, [[TX + x, TY + y], [TX + x + 3, TY + y - 1.2]], E.strawDark, 1); });
  paint(ctx, bale, null);
  circle(ctx, TX, TY, 9.4, '#fffdf5', { lw: 1.4, light: false, sd: 1.2 });
  circle(ctx, TX, TY, 6.4, col.main, { lw: 1.3, light: false, shade: col.dark, sd: 1.2 });
  circle(ctx, TX, TY, 2.8, GOLD, { lw: 1.1, light: false, shade: false });
  // The one. Right in the middle. Somebody is very proud of it.
  limb(ctx, [[TX, TY], [TX - 11, TY - 7]], 1.6, E.shaft, { lw: 1.3 });
  at(ctx, TX - 11, TY - 7, Math.atan2(-7, -11) + Math.PI / 2, (c) => {
    poly(c, [[0, 2.5], [2.8, -1], [2.8, -6], [0, -4], [-2.8, -6], [-2.8, -1]], col.main, { lw: 1.2, light: false, shade: col.dark });
  });
  for (const [x, y, rot] of misses) if (y > 0) stuckArrow(ctx, x, y, rot);

  cracks(ctx, hurt, [[SX - 30, -40, 16, 30], [SX + 10, -40, 14, 20], [FLETCH_ROOF.x - 8, -84, 18, 20]], 111);
}

const special2Art = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 112, 104, (c) => fletchery(c, p), special2Art); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    const R = FLETCH_ROOF;
    flagpole(ctx, R.x + R.lean, R.base - R.h + 1, 9, p.color, loop(p.time, 1.3), { w: 13, fh: 8, shape: 'pennant' });
    // Now and then a feather comes loose from the rack and wanders off.
    const u = loop(p.time, 4.6);
    ctx.globalAlpha = u < 0.8 ? 1 : (1 - u) / 0.2;
    at(ctx, -46 + u * 16 + Math.sin(u * TAU * 2) * 4, -36 + u * 34, Math.sin(u * TAU * 2) * 0.9, (c) => {
      soft(c, [[0, -3.4], [1.8, -1], [1.4, 2.6], [0, 3.6], [-1.4, 2.6], [-1.8, -1]], p.color.light, { lw: 1.2, light: false, shade: false });
      line(c, [[0, -3], [0, 4.6]], OUTLINE, 0.9);
    });
    ctx.globalAlpha = 1;
    if (p.hurt > 0.4) smoke(ctx, STUMP.x + 6, -70, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Money and crest
// ---------------------------------------------------------------------------------------------------

// A Moonpetal: a pale five-petal flower with a gold heart.
function currency(ctx, size) {
  const r = size * 0.46, lw = Math.max(1.1, size * 0.05);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * TAU;
    at(ctx, 0, 0, a, (c) => ellipse(c, r * 0.52, 0, r * 0.5, r * 0.36, E.petal, { lw, shade: E.petalShade, light: '#ffffff', sd: r * 0.14, ld: r * 0.07 }));
  }
  circle(ctx, 0, 0, r * 0.3, E.gold, { lw, sd: r * 0.08, shade: '#d6a933' });
}

// A pointed shield of leaf green, with a silver leaf and a crescent moon.
function crest(ctx, size) {
  const s = size / 2, lw = Math.max(1.2, size * 0.045);
  const shield = (b) => { b.moveTo(-s * 0.78, -s * 0.5); b.quadraticCurveTo(-s * 0.7, -s * 0.95, 0, -s * 0.95); b.quadraticCurveTo(s * 0.7, -s * 0.95, s * 0.78, -s * 0.5); b.quadraticCurveTo(s * 0.78, s * 0.45, 0, s * 0.97); b.quadraticCurveTo(-s * 0.78, s * 0.45, -s * 0.78, -s * 0.5); b.closePath(); };
  paint(ctx, shield, E.tunic, { lw, sd: s * 0.14, shade: E.tunicDark, light: E.tunicLight, ld: s * 0.06 });
  at(ctx, 0, s * 0.55, -Math.PI / 2, (c) => {
    const len = s * 1.15, w = s * 0.55;
    paint(c, (b) => { b.moveTo(0, 0); b.quadraticCurveTo(len * 0.42, -w, len, 0); b.quadraticCurveTo(len * 0.5, w * 0.95, 0, 0); b.closePath(); }, E.silverLight, { lw: lw * 0.8, sd: s * 0.08, shade: E.silverDark, light: false });
    line(c, [[s * 0.06, 0], [len * 0.82, 0]], E.silverDark, Math.max(0.8, lw * 0.5));
  });
  paint(ctx, (b) => { b.arc(s * 0.36, -s * 0.52, s * 0.2, 0.6, Math.PI * 2 - 0.6); b.arc(s * 0.45, -s * 0.55, s * 0.16, Math.PI * 2 - 0.95, 0.95, true); b.closePath(); }, E.gold, { lw: lw * 0.7, light: false, shade: false });
}

export default {
  faction: 'elves',
  units: { conscript: gladeGuard, archer: longbow, veteran: oakshield, mage: moonweaver, ram: rootRam, catapult: seedSlinger, cavalry: stagRider, bladedancer: bladeDancer, longshot, treesinger },
  buildings: { keep: keepArt, barracks: barracksArt, tower: towerArt, mine: mineArt, wall: wallGate('hedge'), special: specialArt, special2: special2Art },
  currency,
  crest,
};
