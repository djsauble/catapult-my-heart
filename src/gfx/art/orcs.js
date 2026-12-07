// Orcs: green skin, bone, patched leather, mud, and tusks. Cheap, many, and loud.
// Friendly-ugly, never frightening. Every orc has an underbite, two tusks, a nose like a
// doorknob, and ears that stick out the back. Goblins are smaller, yellower, and mostly ears.
// The pattern is the same as men.js: a look plus three poses, fed to the folk rig.

import {
  OUTLINE, TAU, lerp, ease, easeIn, wave, strike, loop, hash, shade, alpha, at, clipped,
  paint, rrect, ellipse, circle, poly, rpoly, soft, blob, limb, line, beam, dot, flag, banner, pole,
  sparkle, star, roundPath, rrectPath, ellipsePath, smoothPath, eyes, mouth,
} from '../draw.js';
import {
  ROPE, GOLD, folk, along, idlePose, walkPose, chopPose, throwPose, beast, beastPose, saddleCloth,
  rock, log, door, flagpole, rising, cracks, smoke, wallGate,
} from './shared.js';

// The Orc palette.
const O = {
  skin: '#649a33', goblin: '#b0cc56', ogre: '#bca86c', hog: '#eaa596',
  bone: '#efe5cb', tusk: '#fff8e4',
  leather: '#8a5a3b', patch: '#bf8f5c', hide: '#c9a173',
  mud: '#7b5737', mudWet: '#5f412a',
  wood: '#96643a', darkwood: '#6b4426', pale: '#c99f68', bark: '#7d5534',
  rope: ROPE, iron: '#80838b', stone: '#a79f92', daub: '#c69a68', burlap: '#cdac72',
  hair: '#2f2622', ginger: '#d8622c', mouth: '#7a2e2a',
};

// ---------------------------------------------------------------------------------------------------
// Faces
// ---------------------------------------------------------------------------------------------------

// A tusk, poking up from a lower lip at x, y. h is how tall.
function tusk(c, x, y, h) {
  rpoly(c, [[x - h * 0.42, y + 1.2], [x + h * 0.36, y + 1.2], [x + h * 0.1, y - h, 0.5]], 1, O.tusk, { lw: 1.6, light: false, sd: 0.9 });
}

// An orc's face, in head space: origin at the middle of the head, r its radius, P the pose.
// o.skin, o.tusks (2 or 1: an ogre has one large tooth), o.ear ('pointy' | 'round'), o.wart.
function orcFace(c, r, P, o = {}) {
  const skin = o.skin || O.skin;
  const open = P.mouth === 'open' ? 1 : P.mouth === 'o' ? 0.6 : 0;
  // The ear sticks out the back, so draw it first and let the head cover its root.
  if (o.ear === 'round') {
    ellipse(c, -r * 0.8, r * 0.08, r * 0.3, r * 0.38, shade(skin, -0.06), { light: false, sd: 1 });
  } else {
    rpoly(c, [[-r * 0.4, -r * 0.34], [-r * 1.62, -r * 0.66, 1.2], [-r * 0.62, r * 0.3]], 2.5, skin, { light: false, sd: 1.6 });
    line(c, [[-r * 0.72, -r * 0.2], [-r * 1.3, -r * 0.5]], shade(skin, -0.32), 1.2);
  }
  // A dome on top, and a jaw that juts out past the nose. The underbite is the whole look.
  soft(c, [[-r * 1.02, 0], [-r * 0.86, -r * 0.9], [r * 0.1, -r * 1.12], [r * 0.96, -r * 0.74], [r * 1.08, -r * 0.1],
    [r * 1.0, r * 0.22], [r * 1.3, r * 0.42], [r * 1.14, r * 1.02], [r * 0.15, r * 1.1], [-r * 0.84, r * 0.74]], skin, { sd: r * 0.24, ld: 1.6 });
  if (o.wart !== false) dot(c, -r * 0.12, r * 0.3, Math.max(0.9, r * 0.08), shade(skin, -0.28));
  // The mouth: a wide line, or a shout. Tusks stand on the lower lip either way.
  const lip = (u) => [lerp(r * 0.2, r * 1.2, u), lerp(r * 0.5, r * 0.4, u) + Math.sin(u * Math.PI) * r * 0.08 + open * r * 0.42 * Math.sin(u * Math.PI)];
  const grin = !open && P.mouth === 'grin';
  if (open) {
    rpoly(c, [[r * 0.18, r * 0.44], [r * 1.22, r * 0.34], lip(0.8), lip(0.5), lip(0.2)], 1.5, O.mouth, { lw: 1.6, light: false, shade: false });
  } else if (grin) {
    // A big toothy grin, up at the far corner. He is very pleased with himself.
    const g = (cc) => { cc.moveTo(r * 0.14, r * 0.38); cc.quadraticCurveTo(r * 0.7, r * 0.5, r * 1.26, r * 0.18); cc.quadraticCurveTo(r * 0.82, r * 0.98, r * 0.14, r * 0.38); cc.closePath(); };
    paint(c, g, O.mouth, { light: false, shade: false, outline: false });
    clipped(c, g, (cc) => line(cc, [[r * 0.1, r * 0.4], [r * 0.7, r * 0.52], [r * 1.3, r * 0.18]], '#fffdf5', r * 0.34, { smooth: true }));
    paint(c, g, null, { lw: 1.6 });
  } else {
    line(c, [lip(0), lip(0.35), lip(0.7), lip(1)], OUTLINE, 1.4, { smooth: true });
  }
  if (grin && (o.tusks ?? 2) === 2) {
    // The tusks stand on the bottom of the grin.
    tusk(c, r * 0.48, r * 0.62, r * 0.42);
    tusk(c, r * 0.98, r * 0.54, r * 0.34);
  } else if ((o.tusks ?? 2) === 1) {
    rrect(c, r * 0.62, lip(0.45)[1] - r * 0.36, r * 0.32, r * 0.36, 1, O.tusk, { lw: 1.4, light: false, shade: false });
  } else {
    const a = lip(0.24), b = lip(0.78);
    tusk(c, a[0], a[1], r * 0.44);
    tusk(c, b[0], b[1], r * 0.36);
  }
  // Nose: wide, flat, and pleased with itself.
  ellipse(c, r * 0.98, r * 0.04, r * 0.27, r * 0.21, skin, { light: false, sd: 1.2 });
  dot(c, r * 1.04, r * 0.12, Math.max(0.6, r * 0.06), shade(skin, -0.45));
  eyes(c, r * 0.4, -r * 0.24, {
    gap: r * 0.5, r: Math.max(1.3, r * 0.135), shut: P.eyes === 'shut', happy: P.eyes === 'happy',
    brow: P.brow || 0.45, look: P.look,
  });
}

// A goblin's face: a round head, enormous ears, a long nose, and a grin with one tooth.
function goblinFace(c, r, P, o = {}) {
  const skin = o.skin || O.goblin;
  // The far ear peeks over the top. The near one sticks out the back like a sail.
  rpoly(c, [[r * 0.05, -r * 0.72], [r * 0.6, -r * 1.62, 1], [r * 0.62, -r * 0.55]], 2, shade(skin, -0.12), { light: false, sd: 1 });
  rpoly(c, [[-r * 0.3, -r * 0.5], [-r * 2.0, -r * 1.05, 1.2], [-r * 0.62, r * 0.32]], 3, skin, { light: false, sd: 1.8 });
  line(c, [[-r * 0.75, -r * 0.32], [-r * 1.62, -r * 0.84]], '#d98a78', 1.4);
  ellipse(c, 0, 0, r, r * 0.94, skin, { sd: r * 0.24, ld: 1.6 });
  eyes(c, r * 0.34, -r * 0.14, {
    gap: r * 0.52, r: Math.max(1.4, r * 0.17), shut: P.eyes === 'shut', happy: P.eyes === 'happy',
    brow: P.brow, look: P.look,
  });
  // A long, pointy nose. It enters a room first.
  rpoly(c, [[r * 0.72, -r * 0.16], [r * 1.62, r * 0.3, 0.8], [r * 0.76, r * 0.36]], 2, skin, { light: false, sd: 1.2 });
  const m = P.mouth === 'smile' ? 'grin' : P.mouth;
  mouth(c, r * 0.4, r * 0.56, m, r * 0.24);
  if (m === 'grin' || m === 'flat') rrect(c, r * 0.36, r * 0.5, r * 0.2, r * 0.2, 0.5, O.tusk, { lw: 1, light: false, shade: false });
}

// ---------------------------------------------------------------------------------------------------
// Bodies, hats, and things to hold
// ---------------------------------------------------------------------------------------------------

// A ragged tunic in the player color, a leather belt with a bone buckle, and a patch sewn on crooked.
function orcBody(o = {}) {
  return (c, J) => {
    const { L } = J, w = L.bodyW, h = L.bodyH;
    const build = (cc) => roundPath(cc, [[-w * 0.5, -h, 5], [w * 0.46, -h, 5], [w * 0.58, 3.5, 2], [w * 0.3, 1.6, 1], [w * 0.08, 4.2, 1], [-w * 0.16, 1.8, 1], [-w * 0.36, 4.2, 1], [-w * 0.54, 3.2, 2]], 5);
    paint(c, build, L.tunic, { shade: L.tunicShade, light: L.tunicLight, outline: false });
    clipped(c, build, (cc) => {
      if (o.bare) {
        // A bare green chest with a sash across it.
        cc.fillStyle = L.skin; cc.fillRect(-w, -h - 2, w * 2, h * 0.72 + 2);
        cc.fillStyle = shade(L.skin, -0.2); cc.fillRect(w * 0.28, -h - 2, w, h * 0.72 + 2);
        cc.beginPath(); cc.moveTo(-w, -h - 1); cc.lineTo(-w + 6, -h - 1); cc.lineTo(w, -h * 0.34); cc.lineTo(w, -h * 0.34 + 6); cc.closePath();
        cc.fillStyle = L.tunic; cc.fill();
      }
      const by = -h * 0.3;
      cc.fillStyle = O.leather; cc.fillRect(-w, by - 2, w * 2, 4);
      cc.fillStyle = shade(O.leather, -0.3); cc.fillRect(-w, by + 1.2, w * 2, 0.9);
    });
    if (o.patch !== false && !o.bare) {
      const px = -w * 0.36, py = -h * 0.82;
      rpoly(c, [[px, py], [px + w * 0.32, py - 1], [px + w * 0.34, py + h * 0.3], [px + 0.5, py + h * 0.32]], 1, O.patch, { lw: 1.3, light: false, sd: 1 });
      line(c, [[px + 1.5, py + 1.5], [px + w * 0.32 - 1.5, py + 0.8]], shade(O.patch, -0.4), 0.9);
    }
    paint(c, build, null);
    rrect(c, w * 0.08, -h * 0.3 - 2.4, 4, 4.8, 1.2, O.bone, { lw: 1.3, light: false, sd: 1 });
  };
}

// Bare feet, big and green. Orcs do not hold with shoes.
function bareFoot(skin) {
  return (c, x, y, near) => {
    const f = near ? skin : shade(skin, -0.14);
    ellipse(c, x + 1.6, y - 2, 4.4, 2.5, f, { sd: 1.1, ld: 0.8 });
    if (near) { dot(c, x + 4.2, y - 2.6, 0.55, shade(skin, -0.45)); dot(c, x + 2.6, y - 2.9, 0.55, shade(skin, -0.45)); }
  };
}

// A topknot, tied with a bow in the player color. The Grunt is very proud of it.
function topknot(col) {
  return (c, H) => {
    const r = H.r;
    soft(c, [[-r * 0.62, -r * 0.82], [-r * 0.55, -r * 1.5], [-r * 0.05, -r * 1.78], [r * 0.38, -r * 1.42], [r * 0.18, -r * 0.92]], O.hair, { sd: 1.6, ld: 1 });
    // The bow: two loops and a knot.
    at(c, -r * 0.2, -r * 1.12, -0.2, (b) => {
      rpoly(b, [[0, 0], [-6.5, -4], [-6.5, 4]], 1.5, col.main, { shade: col.dark, light: col.light, sd: 1.4, lw: 2 });
      rpoly(b, [[0, 0], [6.5, -4], [6.5, 4]], 1.5, col.main, { shade: col.dark, light: col.light, sd: 1.4, lw: 2 });
      circle(b, 0, 0, 2.2, col.dark, { lw: 1.6, light: false, shade: false });
    });
  };
}

// A bandana in the player color, knotted at the back with the ends flying.
function bandana(col, flap = 0) {
  return (c, H) => {
    const r = H.r;
    limb(c, [[-r * 0.9, -r * 0.4], [-r * 1.5, -r * 0.2 + flap], [-r * 1.75, r * 0.2 + flap]], 3.2, col.dark, { smooth: true });
    limb(c, [[-r * 0.9, -r * 0.4], [-r * 1.55, -r * 0.6 + flap * 0.6], [-r * 1.95, -r * 0.4 + flap]], 3.2, col.main, { smooth: true });
    const cap = (cc) => { cc.moveTo(-r * 1.04, -r * 0.18); cc.quadraticCurveTo(-r * 0.95, -r * 1.25, r * 0.15, -r * 1.16); cc.quadraticCurveTo(r * 0.98, -r * 1.0, r * 1.0, -r * 0.5); cc.quadraticCurveTo(r * 0.2, -r * 0.58, -r * 1.04, -r * 0.18); cc.closePath(); };
    paint(c, cap, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    dot(c, -r * 0.2, -r * 0.82, 1, col.light);
    dot(c, r * 0.35, -r * 0.86, 1, col.light);
    circle(c, -r * 0.95, -r * 0.38, 2.4, col.dark, { lw: 1.6, light: false, shade: false });
  };
}

// A mohawk like a hedge on fire, and a headband in the player color with long ends.
function mohawk(col, flap = 0) {
  return (c, H) => {
    const r = H.r;
    // Four spikes along the top, each swept back as if he were going very fast.
    const pts = [[r * 0.6, -r * 0.8]];
    for (let i = 0; i < 4; i++) {
      const a = lerp(-1.25, -2.6, i / 3), b = lerp(-1.25, -2.6, (i + 0.5) / 3);
      pts.push([Math.cos(a - 0.3) * r * (2.15 - i * 0.12), Math.sin(a - 0.3) * r * (2.15 - i * 0.12)], [Math.cos(b) * r * 1.05, Math.sin(b) * r * 1.05]);
    }
    pts.push([-r * 0.95, -r * 0.3]);
    rpoly(c, pts, 1.2, O.ginger, { sd: 1.8, ld: 1.1 });
    limb(c, [[-r * 0.95, -r * 0.3], [-r * 1.55, -r * 0.1 + flap], [-r * 2.0, r * 0.35 + flap]], 3, col.dark, { smooth: true });
    limb(c, [[-r * 0.95, -r * 0.3], [-r * 1.6, -r * 0.45 + flap * 0.5], [-r * 2.1, -r * 0.25 + flap]], 3, col.main, { smooth: true });
    at(c, 0, 0, 0, (b) => {
      const band = (cc) => { cc.moveTo(-r * 1.0, -r * 0.2); cc.quadraticCurveTo(0, -r * 0.82, r * 1.02, -r * 0.42); cc.lineTo(r * 1.0, -r * 0.12); cc.quadraticCurveTo(0, -r * 0.5, -r * 1.0, r * 0.12); cc.closePath(); };
      paint(b, band, col.main, { shade: col.dark, light: col.light, sd: 1.4, lw: 2 });
    });
  };
}

// A club with a knot in it. In grip space: up the shaft is -y, the hand is at 0.
function club(c) {
  limb(c, [[0, 6], [0, -8]], 3.4, O.darkwood);
  soft(c, [[-2.2, -6], [2.2, -6], [5, -16], [5.2, -26], [1.5, -31], [-3.5, -29], [-5, -20], [-3.6, -11]], O.wood, { sd: 2.6, ld: 1.4 });
  dot(c, 1.5, -19, 1.2, shade(O.wood, -0.38));
  line(c, [[-2.5, -24], [-1, -21]], shade(O.wood, -0.3), 1);
  // A sticking plaster, from the last time.
  at(c, 2.2, -25.5, 0.6, (p) => rrect(p, -3.2, -1.3, 6.4, 2.6, 1, '#f3c9a0', { lw: 1.2, light: false, shade: false }));
}

// A cartoon bone, big enough to hit a hog-rider's problems with.
function boneClub(c) {
  limb(c, [[0, 4], [0, -21]], 4.2, O.bone, { light: true });
  for (const [x, y, r] of [[-2.4, -23.5, 3.3], [2.4, -23.5, 3.3], [-2.1, 5.5, 2.9], [2.1, 5.5, 2.9]]) circle(c, x, y, r, O.bone, { sd: 1.1, ld: 0.8, lw: 2 });
  // Paint the shaft again, with no outline, so the knobs join it instead of crossing it.
  limb(c, [[0, 3], [0, -20]], 2.4, O.bone, { lw: 0 });
}

// A hand axe: a wooden haft and a broad, slightly chipped blade.
function axe(c) {
  limb(c, [[0, 7], [0, -17]], 2.8, O.wood, { light: true });
  paint(c, (cc) => { cc.moveTo(0, -18); cc.lineTo(3, -18); cc.quadraticCurveTo(11, -22, 11, -12); cc.quadraticCurveTo(6, -11, 3, -9.5); cc.lineTo(0, -10); cc.closePath(); }, '#c9d0d6', { sd: 1.4, ld: 1, lw: 2 });
  rrect(c, -1.8, -19, 3.6, 10, 1, O.leather, { lw: 1.4, light: false, sd: 0.8 });
}

// A tree with one leaf left on it. The Ogre calls it Gerald.
function treeClub(c) {
  const build = (cc) => roundPath(cc, [[-2.6, 8, 2], [2.6, 8, 2], [4.8, -26, 4], [-4.8, -26, 4]], 3);
  paint(c, build, O.bark, { sd: 2.4, ld: 1.2 });
  clipped(c, build, (cc) => { line(cc, [[-1.5, 4], [-2.2, -20]], shade(O.bark, -0.3), 1); line(cc, [[2, -2], [2.4, -18]], shade(O.bark, -0.3), 1); });
  paint(c, build, null);
  ellipse(c, 0, -26, 4.8, 2.2, shade(O.pale, 0.1), { light: false, sd: 1 });
  limb(c, [[3.5, -14], [8.5, -18]], 2, O.bark);
  ellipse(c, 10.6, -19.2, 3.4, 1.8, '#5fa84a', { rot: -0.4, lw: 1.5, light: false, sd: 1 });
}

// A big wooden spoon. A goblin's weapon of choice, and also his dinner.
function spoon(c) {
  limb(c, [[0, 5], [0, -12]], 2, O.pale, { lw: 1.8 });
  ellipse(c, 0, -15.5, 3.4, 4.6, O.pale, { sd: 1.2, ld: 0.8, lw: 2 });
  ellipse(c, 0.4, -15.2, 1.8, 2.8, shade(O.pale, -0.2), { outline: false, light: false, shade: false });
}

// A walking cane, very respectable, for the gentleman in the coat. Held by the hook: the shaft
// hangs down (+y) from the hand.
function cane(c) {
  limb(c, [[0, 29], [0, 0], [0.5, -4], [4, -5.5], [6.5, -3]], 2.6, '#4a3a5a', { smooth: true, lw: 2.2 });
  rrect(c, -1.7, 27, 3.4, 3.5, 1, GOLD, { lw: 1.2, light: false, shade: false });
}

// A rock in the hand. Small. The Rock Lobber was told to use small ones.
function pebble(c) { rock(c, 0, -2.5, 3.6, O.stone, 7); }

// A burlap sack of rocks over the shoulder, in body space.
function rockSack(c) {
  at(c, -8, -9, -0.25, (s) => {
    rock(s, -2.5, -11, 3.4, O.stone, 3);
    rock(s, 2.5, -11.5, 3, shade(O.stone, -0.1), 5);
    soft(s, [[-6, -9], [6, -9], [8, 0], [6, 8], [-6, 8], [-8, 0]], O.burlap, { sd: 2.4, ld: 1.2 });
    line(s, [[-5, -7.5], [5, -7.5]], O.rope, 1.6);
    line(s, [[-2, 2], [-1, 4], [1, 3.5]], shade(O.burlap, -0.35), 1);
  });
}

// ---------------------------------------------------------------------------------------------------
// Looks
// ---------------------------------------------------------------------------------------------------

const tunicOf = (col) => ({ tunic: col.main, tunicShade: col.dark, tunicLight: col.light });

// The orc build: a bigger head, broad shoulders, bare green arms, and short legs.
function orcLook(col, o = {}) {
  return {
    ...tunicOf(col), headR: 12.5, bodyW: 20, bodyH: 18, legLen: 9, legW: 5.8, armLen: 13, armW: 5.6,
    skin: O.skin, sleeve: O.skin, trousers: O.leather, boots: O.skin,
    body: orcBody(o.bodyOpts), boot: bareFoot(o.skin || O.skin),
    head: (c, H) => orcFace(c, H.r, H.P, o.face),
    ...o,
  };
}

function goblinLook(col, o = {}) {
  return {
    ...tunicOf(col), headR: 11, bodyW: 13, bodyH: 11, legLen: 6, legW: 4.2, armLen: 10, armW: 4,
    skin: O.goblin, sleeve: O.goblin, trousers: O.leather, boots: O.goblin,
    body: orcBody({ patch: false }), boot: bareFoot(O.goblin),
    head: (c, H) => goblinFace(c, H.r, H.P),
    ...o,
  };
}

// ---------------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------------

const grunt = {
  w: 96, h: 84,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose;
    if (p.anim === 'attack') {
      pose = chopPose(t, { restGrip: 0.45, backGrip: -2.0, hitGrip: 1.95 });
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { lean: 0.1 });
      pose.nearHand = [13, -5 - pose._s * 0.6];
      pose.nearGrip = 0.48 + pose._s * 0.06;
      pose.mouth = 'flat';
    } else {
      pose = idlePose(t);
      pose.nearHand = [13, -5];
      pose.nearGrip = 0.45;
      pose.farHand = [-5, -2];
      pose.mouth = 'flat';
    }
    folk(ctx, orcLook(p.color, { hat: topknot(p.color), nearItem: club }), pose);
  },
};

const rockLobber = {
  w: 84, h: 84,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color;
    let pose, toss = null, holding = true, flap = 0;
    if (p.anim === 'attack') {
      pose = throwPose(t);
      holding = pose.holding;
      flap = strike(t) * 2;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { swing: 4 });
      flap = pose._s * 1.5;
      pose.nearHand = [9 - pose._s * 2, -2];
    } else {
      // He tosses a pebble up and catches it, to look busy.
      pose = idlePose(t);
      const u = Math.sin(t * Math.PI);
      pose.nearHand = [13, -5 - u * 3];
      pose.look = 0.6;
      pose.headTilt = -u * 0.08;
      toss = [17, -10 - u * 24];
      holding = false;
    }
    const look = orcLook(col, { hat: bandana(col, flap), back: rockSack, headR: 12 });
    if (holding) { look.nearItem = pebble; look.nearOver = true; }
    if (toss) look.front = (c) => rock(c, toss[0], toss[1], 3.6, O.stone, 7);
    folk(ctx, look, pose);
  },
};

const berserker = {
  w: 100, h: 92,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color;
    let pose, k = 0, flap = 0;
    if (p.anim === 'attack') {
      // Both axes go up together, then come down together. Subtle, he is not.
      pose = chopPose(t, { restGrip: 0.9, backGrip: -1.6, hitGrip: 2.1 });
      k = pose._k;
      pose.farHand = [pose.nearHand[0] - 7, pose.nearHand[1] + 1.5];
      pose.farGrip = pose.nearGrip - 0.3;
      pose.brow = 1.4;
      flap = k * 2.5;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { bounce: 2.4, lift: 4.4, lean: 0.14 });
      pose.nearHand = [12, -4 - pose._s];
      pose.nearGrip = 0.95;
      pose.farHand = [-4 + pose._s * 4, -4];
      pose.farGrip = 0.3;
      pose.brow = 1.2;
      pose.mouth = 'grit';
      flap = pose._s * 2;
    } else {
      // He bounces on his toes. He has been waiting all day for this.
      pose = idlePose(t, { breath: 1.8 });
      pose.nearHand = [12, -4 - wave(t) * 1.5];
      pose.nearGrip = 0.9;
      pose.farHand = [-5, -5 - wave(t) * 1.5];
      pose.farGrip = -0.2;
      pose.brow = 1.2;
      pose.mouth = 'grit';
      flap = wave(t) * 1.5;
    }
    const look = orcLook(col, {
      hat: mohawk(col, flap), nearItem: axe, farItem: axe, bodyOpts: { bare: true },
      trousers: col.dark,
      // Steam out of his ears when he is cross, which is always, but more so now.
      front: (c, J) => {
        if (p.anim !== 'attack' || t < 0.3 || t > 0.8) return;
        // Two puffs, each a little cloud, coming off the tip of the ear.
        const [hx, hy] = J.head, r = J.L.headR, u = t < 0.45 ? 0.65 : 1;
        blob(c, hx - r * 1.8, hy - r * 0.9, 5.4 * u, 4 * u, '#f4f1ec', { lumps: 6, wobble: 0.25, seed: 3, lw: 1.6, light: false, sd: 1.2 });
        if (u === 1) blob(c, hx - r * 2.35, hy - r * 1.4, 4, 3, '#f4f1ec', { lumps: 5, wobble: 0.25, seed: 8, lw: 1.5, light: false, sd: 1 });
      },
    });
    folk(ctx, look, pose);
  },
};

// A frying pan, in grip space: the hand at 0, the pan up the handle (-y). Cast iron, well
// seasoned. The near one still has a rasher of bacon stuck to it, from breakfast.
const PAN = '#6a6670', LID = '#bcc3cb';
function fryingPan(bacon = false) {
  return (c) => {
    limb(c, [[0, 5], [0, -7]], 3.4, O.darkwood);
    limb(c, [[0, -6], [0, -11]], 2.6, PAN, { lw: 2 });
    circle(c, 0, -19, 8.6, PAN, { sd: 2, ld: 1.4 });
    circle(c, 0.3, -18.8, 6.1, shade(PAN, -0.28), { lw: 1.2, line: shade(PAN, -0.55), light: false, shade: false });
    line(c, [[-4.8, -21.5], [-2.6, -24.4]], alpha('#ffffff', 0.55), 1.3);
    if (bacon) {
      const pts = [[-5, -16.5], [-2.5, -19.2], [0, -17.4], [2.5, -20.4], [5, -18.6]];
      limb(c, pts, 4.6, '#d65a4e', { smooth: true, lw: 1.5, cap: 'butt' });
      line(c, pts, '#fbe6d4', 1.3, { smooth: true });
    }
  };
}

// A hanky in the player color, polka-dotted, with a knot at each corner. Sun hat, battle hat.
function hanky(col) {
  return (c, H) => {
    const r = H.r;
    for (const [x, y, a] of [[-r * 0.78, -r * 0.92, -0.75], [r * 0.7, -r * 0.96, 0.65]]) {
      at(c, x, y, a, (k) => {
        rpoly(k, [[-2.4, 1.5], [0, -6.5], [2.4, 1.5]], 1.2, col.main, { shade: col.dark, light: false, sd: 1, lw: 2 });
        circle(k, 0, -0.5, 2.1, col.dark, { lw: 1.6, light: false, shade: false });
      });
    }
    const cap = (cc) => { cc.moveTo(-r * 1.0, -r * 0.3); cc.quadraticCurveTo(-r * 0.94, -r * 1.24, r * 0.1, -r * 1.18); cc.quadraticCurveTo(r * 0.96, -r * 1.08, r * 0.98, -r * 0.46); cc.quadraticCurveTo(r * 0.1, -r * 0.7, -r * 1.0, -r * 0.3); cc.closePath(); };
    paint(c, cap, col.main, { shade: col.dark, light: col.light, sd: 2.2 });
    clipped(c, cap, (cc) => { for (const [x, y] of [[-r * 0.5, -r * 0.62], [-r * 0.05, -r * 0.95], [r * 0.45, -r * 0.7], [-r * 0.55, -r * 1.05]]) dot(cc, x, y, r * 0.11, col.light); });
    paint(c, cap, null);
  };
}

// The Bruiser: the biggest orc who still fits through a door. A frying pan in each hand, a pot
// lid strapped on for a shoulder guard, and a hanky on his head. He grins. He always grins.
// His swing is a big overhead BONK with the near pan, the far one swung out behind for balance.
const bruiser = {
  w: 108, h: 94,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color;
    let pose, bonk = false;
    if (p.anim === 'attack') {
      pose = chopPose(t);
      const k = pose._k;
      // The near pan goes straight up first and then back. The hand climbs up the back of his
      // head, so the arm never crosses the grin.
      // The far pan swings the other way: low in front for the wind-up, out behind for the blow.
      const up = ease(Math.min(1, -k * 1.6)), back = ease(Math.max(0, (-k - 0.5) * 2));
      pose.nearHand = k < 0 ? [lerp(lerp(12, -7.5, up), -8.5, back), lerp(-6, -30, up) + back * 4] : [lerp(12, 17, k), lerp(-6, -9, k)];
      pose.nearGrip = k < 0 ? lerp(lerp(1.15, 0, up), -1.3, back) : lerp(1.15, 1.95, k);
      pose.farHand = k < 0 ? [lerp(-8, 6, -k), lerp(-5, -4, -k)] : [lerp(-8, -9, k), lerp(-5, -8, k)];
      pose.farGrip = k < 0 ? lerp(-1.6, 1.6, -k) : lerp(-1.6, -1.2, k);
      pose.mouth = k > 0.45 ? 'open' : 'grin';
      pose.brow = 1.1;
      bonk = t >= 0.5 && t < 0.7;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 4.4, bounce: 2.2, swing: 3, lean: 0.08 });
      const s = pose._s;
      pose.nearHand = [12 - s * 2, -6 - Math.abs(s)];
      pose.nearGrip = 1.1 + s * 0.12;
      pose.farHand = [-8 + s * 3, -5];
      pose.farGrip = -1.6 - s * 0.15;
      pose.mouth = 'grin';
      pose.brow = 0.6;
    } else {
      // The far pan is held out behind, low, so its handle shows and it is clear of the lid.
      pose = idlePose(t, { breath: 1.2 });
      const b = wave(t);
      pose.nearHand = [12, -6 - b];
      pose.nearGrip = 1.15;
      pose.farHand = [-8, -5 - b];
      pose.farGrip = -1.6;
      pose.mouth = 'grin';
      pose.brow = 0.6;
    }
    const look = orcLook(col, {
      headR: 13, bodyW: 27, bodyH: 20, legLen: 9.5, legW: 7, armLen: 14, armW: 7,
      body: orcBody({ patch: false }), hat: hanky(col),
      nearItem: fryingPan(true), farItem: fryingPan(false),
      overBody: (c, J) => {
        const w = J.L.bodyW, h = J.L.bodyH;
        // The pot lid, strapped on the top of his shoulder: a dome, a rim, and a knob, tipped
        // back so it stands up over the shoulder line where it shows, and not on his chest.
        at(c, -w * 0.44, -h + 2.2, -0.72, (l) => {
          const dome = (cc) => { cc.moveTo(-8, 1.5); cc.quadraticCurveTo(-7.1, -6.2, 0, -6.4); cc.quadraticCurveTo(7.1, -6.2, 8, 1.5); cc.closePath(); };
          paint(l, dome, LID, { sd: 1.8, ld: 1.2 });
          rrect(l, -9, 0.2, 18, 2.8, 1.4, shade(LID, -0.12), { lw: 1.8, light: false, shade: false });
          circle(l, 0, -7.1, 2.3, O.darkwood, { lw: 1.6, light: false, sd: 0.7 });
        });
        // The strap that holds it on, across his chest and round under the near arm.
        limb(c, [[-w * 0.36, -h + 3], [w * 0.05, -h * 0.55], [w * 0.5, -h * 0.22]], 2.6, O.leather, { smooth: true, lw: 2 });
      },
      front: (c, J) => {
        if (!bonk) return;
        // BONK: a star and a few lines where the pan lands.
        const [px, py] = along(J.P.nearHand, J.P.nearGrip, -19);
        for (let i = 0; i < 3; i++) {
          const a = -2.75 + i * 0.48;
          line(c, [[px + Math.cos(a) * 11.5, py + Math.sin(a) * 11.5], [px + Math.cos(a) * 18, py + Math.sin(a) * 18]], OUTLINE, 2.2);
        }
        star(c, px + 4, py - 14, 7, '#ffd84a', { lw: 2, light: false, sd: 1.2 });
      },
    });
    // His head sits up out of his shoulders, so the lid shows under his ear.
    pose.headY = (pose.headY || 0) - 2;
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), 1.16);
  },
};

// A feather, quill at 0 and a pointed tip up its -y. For masks and rattles.
function feather(c, fill, len) {
  const w = len * 0.22;
  rpoly(c, [[0, 0.5, 1], [w, -len * 0.38, w], [w * 0.7, -len * 0.78, w * 0.6], [0, -len, 0.3], [-w * 0.7, -len * 0.78, w * 0.6], [-w, -len * 0.38, w]], 1, fill, { lw: 1.5, light: false, sd: 1 });
  line(c, [[0, 0.5], [0, -len * 0.9]], shade(fill, -0.35), 0.9);
}

// A gourd rattle with a plume of feathers, in grip space: the hand at 0, the gourd up the stick.
// shaking draws the little lines that say it is being shaken, very hard.
const GOURD = '#e3aa45', MASK = '#d9a55e';
function rattle(col, shaking = false) {
  return (c) => {
    limb(c, [[0, 5], [0, -9]], 2.4, O.pale, { lw: 2 });
    for (const [a, fill, len] of [[-0.55, col.main, 10], [0.05, O.bone, 11], [0.6, col.light, 9.5]]) at(c, 0, -19.5, a, (f) => feather(f, fill, len));
    const gourd = (cc) => ellipsePath(cc, 0, -14.5, 5.4, 6.2);
    paint(c, gourd, GOURD, { sd: 1.8, ld: 1.1 });
    clipped(c, gourd, (cc) => { for (const y of [-17, -12.5]) line(cc, [[-6, y], [0, y + 1.2], [6, y]], col.dark, 1.3, { smooth: true }); });
    paint(c, gourd, null);
    rrect(c, -2, -9.6, 4, 2.6, 1, O.rope, { lw: 1.3, light: false, shade: false });
    if (shaking) {
      for (const side of [-1, 1]) {
        line(c, [[side * 8.4, -20], [side * 10.2, -14.5], [side * 8.4, -9]], OUTLINE, 1.8, { smooth: true });
        line(c, [[side * 12, -18.5], [side * 13.6, -14.5], [side * 12, -10.5]], OUTLINE, 1.6, { smooth: true });
      }
    }
  };
}

// A long robe in the player color, with a rope belt, a zigzag hem, and a necklace of teeth.
function robe(col) {
  return (c, J) => {
    const { L } = J, w = L.bodyW, h = L.bodyH, hem = L.legLen - 4.6;
    const build = (cc) => roundPath(cc, [[-w * 0.46, -h, 5], [w * 0.42, -h, 5], [w * 0.6, -h * 0.25, 4], [w * 0.74, hem, 1.5], [w * 0.36, hem - 2, 1], [w * 0.06, hem + 0.5, 1], [-w * 0.26, hem - 2, 1], [-w * 0.58, hem + 0.2, 1.5], [-w * 0.6, -h * 0.25, 4]], 4);
    paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 3, outline: false });
    clipped(c, build, (cc) => {
      const pts = [];
      for (let i = 0; i <= 9; i++) pts.push([-w + i * w * 0.24, hem - 3.4 - (i % 2) * 2.8]);
      line(cc, pts, col.light, 1.6);
      cc.fillStyle = O.rope; cc.fillRect(-w, -h * 0.34 - 1.6, w * 2, 3.2);
      cc.fillStyle = shade(O.rope, -0.3); cc.fillRect(-w, -h * 0.34 + 1, w * 2, 0.7);
    });
    paint(c, build, null);
    for (let i = 0; i < 5; i++) {
      const u = i / 4, x = lerp(-w * 0.28, w * 0.36, u), y = -h + 2.6 + Math.sin(u * Math.PI) * 4.4;
      rpoly(c, [[x - 1.5, y - 0.6], [x + 1.5, y - 0.6], [x + 0.2, y + 3.4]], 0.6, O.tusk, { lw: 1.2, light: false, shade: false });
    }
  };
}

// The mask: carved wood, with the silliest face the carver could manage. Cross-eyed, eyebrows up
// in surprise, and a tongue out. Feathers on top, and the orc's own tusks poke out underneath.
function sillyMask(c, r, col) {
  // The strap that ties it on, round the back of his head.
  limb(c, [[r * 0.1, -r * 0.5], [-r * 0.5, -r * 0.42], [-r * 0.98, -r * 0.18]], 2.4, O.leather, { smooth: true, lw: 1.8 });
  for (const [a, fill, len] of [[-0.85, col.dark, r * 1.1], [-0.35, col.main, r * 1.35], [0.15, col.light, r * 1.1]]) at(c, r * 0.35, -r * 0.92, a, (f) => feather(f, fill, len));
  const m = (cc) => smoothPath(cc, [[r * 0.5, -r * 1.12], [r * 1.25, -r * 0.88], [r * 1.48, -r * 0.1], [r * 1.22, r * 0.52], [r * 0.5, r * 0.66], [-r * 0.06, r * 0.3], [-r * 0.14, -r * 0.42], [r * 0.04, -r * 0.98]]);
  paint(c, m, MASK, { sd: 2.4, ld: 1.2 });
  // Wood grain round the edge, and stripes on the cheeks in the player color.
  clipped(c, m, (cc) => {
    line(cc, [[r * 0.02, -r * 0.1], [r * 0.08, r * 0.2], [r * 0.3, r * 0.42]], shade(MASK, -0.25), 1, { smooth: true });
    line(cc, [[r * 1.2, -r * 0.72], [r * 1.36, -r * 0.42]], shade(MASK, -0.25), 1);
    for (const x of [r * 0.04, r * 1.3]) rrect(cc, x - r * 0.12, r * 0.0, r * 0.24, r * 0.36, 1, col.main, { outline: false, light: false, shade: false });
  });
  paint(c, m, null);
  // Eyebrows, very high: he has just heard something astonishing.
  line(c, [[r * 0.08, -r * 0.82], [r * 0.42, -r * 0.98], [r * 0.7, -r * 0.84]], OUTLINE, 1.5, { smooth: true });
  line(c, [[r * 0.82, -r * 0.86], [r * 1.06, -r * 0.98], [r * 1.28, -r * 0.8]], OUTLINE, 1.5, { smooth: true });
  // Big round eyes, looking at each other.
  for (const [x, rr, look] of [[r * 0.4, r * 0.3, 1], [r * 1.02, r * 0.26, -1]]) {
    circle(c, x, -r * 0.44, rr, '#fffdf5', { lw: 1.5, light: false, shade: false });
    dot(c, x + look * rr * 0.42, -r * 0.4, rr * 0.48, OUTLINE);
  }
  // An O of a mouth, and the tongue out of it.
  ellipse(c, r * 0.72, r * 0.18, r * 0.24, r * 0.2, O.mouth, { lw: 1.5, light: false, shade: false });
  const tg = (cc) => roundPath(cc, [[r * 0.56, r * 0.2, 1], [r * 0.9, r * 0.2, 1], [r * 0.92, r * 0.7, r * 0.17], [r * 0.56, r * 0.72, r * 0.17]], 2);
  paint(c, tg, '#e8737a', { lw: 1.5, light: false, sd: 1 });
  line(c, [[r * 0.73, r * 0.3], [r * 0.74, r * 0.52]], shade('#e8737a', -0.3), 1);
  tusk(c, r * 0.3, r * 0.84, r * 0.4);
  tusk(c, r * 1.12, r * 0.74, r * 0.34);
}

// The Shaman: a skinny orc in a long robe and a very silly mask, with a feathered rattle. He
// casts by shaking it: up over his head, shake shake shake, then point. Sparkles. Done.
const shaman = {
  w: 106, h: 92,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color;
    let pose, shaking = false, burst = 0;
    if (p.anim === 'attack') {
      pose = chopPose(t);
      const k = pose._k;
      if (k < 0) {
        // Both arms up, and shake. The hand goes up the back of his head, so the arm never
        // crosses the mask, and the rattle flips side to side every frame.
        const up = ease(Math.min(1, -k * 1.5));
        pose.nearHand = [lerp(13, -9, ease(Math.min(1, -k * 2))), lerp(-6, -30, up)];
        pose.nearGrip = lerp(0.75, -0.1, -k) + Math.cos(t * TAU * 4) * 0.5 * -k;
        pose.farHand = [lerp(-5, -10, -k), lerp(-4, -27, up)];
        pose.lean = k * 0.08;
        pose.headTilt = k * 0.12;
        shaking = k < -0.3;
      } else {
        // Point it at them.
        pose.nearHand = [lerp(13, 16, k), lerp(-6, -14, k)];
        pose.nearGrip = lerp(0.75, 1.25, k);
        pose.farHand = [lerp(-5, -9, k), lerp(-4, -7, k)];
        pose.lean = k * 0.12;
      }
      burst = t >= 0.5 && t < 0.75 ? (t < 0.6 ? 1 : 2) : 0;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 4, bounce: 2, swing: 3.5, lean: 0.05 });
      const s = pose._s;
      pose.nearHand = [13, -7 - Math.abs(s) * 1.5];
      pose.nearGrip = 0.7 + s * 0.3;
    } else {
      // A little dance on the spot, the rattle going tick, tick.
      pose = idlePose(t, { breath: 1.4 });
      pose.nearHand = [13, -6 - wave(t) * 1.5];
      pose.nearGrip = 0.75 + wave(t) * 0.25;
      pose.farHand = [-5, -4];
      pose.headTilt = wave(t) * 0.06;
    }
    const look = orcLook(col, {
      headR: 12, bodyW: 18, bodyH: 16, legLen: 10, legW: 4.8, armLen: 12.5, armW: 5,
      body: robe(col),
      head: (c, H) => { orcFace(c, H.r, H.P, { wart: false }); sillyMask(c, H.r, col); },
      nearItem: rattle(col, shaking),
      front: (c, J) => {
        if (!burst) return;
        // Sparkles out of the rattle, the size of the spell.
        // A ring of stars out of the rattle: tight on the shake, then flying apart.
        const [gx, gy] = along(J.P.nearHand, J.P.nearGrip, -15);
        const d = burst === 1 ? 10 : 14.5, s = burst === 1 ? 1 : 0.95;
        const ring = [[-1.6, '#ffd84a', 5], [-0.7, col.light, 4.2], [0.15, '#ffd84a', 4.6], [1.0, col.light, 4], [1.85, '#ffd84a', 3.6]];
        for (const [a, fill, r] of ring) star(c, gx + Math.cos(a) * d * 0.9, gy + Math.sin(a) * d, r * s, fill, { lw: 1.6, light: false, sd: 0.8 });
        sparkle(c, gx + d * 0.5, gy - d * 0.45, 3.4 * s, '#fffbe0');
      },
    });
    folk(ctx, look, pose);
  },
};

// A goblin. Small, quick, and fresh out of a coat. Fights with a spoon.
const goblin = {
  w: 60, h: 58,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose;
    if (p.anim === 'attack') {
      pose = chopPose(t, { restGrip: 0.3, backGrip: -1.6, hitGrip: 1.8 });
      pose.nearHand = [pose.nearHand[0] * 0.75, pose.nearHand[1] * 0.75];
      pose.farHand = [-3, -3];
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 3.6, lift: 3, bounce: 2, swing: 3 });
      pose.nearHand = [6, -4 - pose._s];
      pose.nearGrip = 0.3;
      pose.mouth = 'grin';
    } else {
      pose = idlePose(t);
      pose.nearHand = [6, -4];
      pose.nearGrip = 0.25;
      pose.farHand = [-3, -2];
      pose.mouth = 'grin';
    }
    pose.nearFoot = [pose.nearFoot[0] * 0.8, pose.nearFoot[1]];
    pose.farFoot = [pose.farFoot[0] * 0.8, pose.farFoot[1]];
    folk(ctx, goblinLook(p.color, { nearItem: spoon, hat: beanie(p.color) }), pose);
  },
};

// A knitted hat with a bobble, in the player color. It came with the coat.
function beanie(col) {
  return (c, H) => {
    const r = H.r;
    const cap = (cc) => { cc.moveTo(-r * 0.92, -r * 0.3); cc.quadraticCurveTo(-r * 0.9, -r * 1.25, 0, -r * 1.22); cc.quadraticCurveTo(r * 0.9, -r * 1.2, r * 0.9, -r * 0.4); cc.quadraticCurveTo(0, -r * 0.62, -r * 0.92, -r * 0.3); cc.closePath(); };
    paint(c, cap, col.main, { shade: col.dark, light: col.light, sd: 2.2 });
    clipped(c, cap, (cc) => { for (let i = -2; i <= 2; i++) line(cc, [[i * r * 0.32, -r * 1.3], [i * r * 0.3 + 0.5, -r * 0.4]], col.dark, 0.9); });
    rrect(c, -r * 0.98, -r * 0.6, r * 1.92, r * 0.32, 1.5, col.light, { shade: shade(col.light, -0.2), light: false, sd: 1, lw: 2 });
    circle(c, -r * 0.1, -r * 1.3, r * 0.3, col.light, { sd: 1, lw: 2 });
  };
}

// The Ogre: big, kind to his mum, and holding a whole tree. A daisy behind his ear.
const ogre = {
  w: 124, h: 112,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color;
    let pose;
    if (p.anim === 'attack') {
      // Gerald goes right up over his head, and then right down on yours.
      pose = chopPose(t);
      const k = pose._k;
      pose.nearHand = k < 0 ? [lerp(9, -4, -k), lerp(-7, -36, -k)] : [lerp(9, 17, k), lerp(-7, -7, k)];
      pose.nearGrip = k < 0 ? lerp(0.55, -0.7, -k) : lerp(0.55, 1.9, k);
      pose.farHand = along(pose.nearHand, pose.nearGrip, 5);
      pose.farGrip = pose.nearGrip;
      pose.lean = k * 0.12;
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { stride: 4, bounce: 2.2, swing: 3, lean: 0.06 });
      pose.nearHand = [9, -7 - pose._s * 0.6];
      pose.nearGrip = 0.6;
      pose.mouth = 'flat';
    } else {
      pose = idlePose(t, { breath: 1.1 });
      pose.nearHand = [9, -7];
      pose.nearGrip = 0.55;
      pose.farHand = [-6, -2];
      pose.eyes = t > 0.6 && t < 0.9 ? 'shut' : 'open';
    }
    const look = {
      ...tunicOf(col), headR: 12, bodyW: 27, bodyH: 25, legLen: 10, legW: 8, armLen: 17, armW: 7.5,
      skin: O.ogre, sleeve: O.ogre, trousers: O.leather, boots: O.ogre,
      boot: bareFoot(O.ogre), nearItem: treeClub,
      head: (c, H) => {
        orcFace(c, H.r, H.P, { skin: O.ogre, tusks: 1, ear: 'round' });
        // A tuft of hair, and a daisy his mum gave him.
        limb(c, [[-H.r * 0.1, -H.r * 1.05], [-H.r * 0.3, -H.r * 1.45], [H.r * 0.1, -H.r * 1.6]], 2, O.hair, { smooth: true });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          ellipse(c, -H.r * 0.78 + Math.cos(a) * 2.6, -H.r * 0.5 + Math.sin(a) * 2.6, 1.9, 1.3, '#fffdf5', { rot: a, lw: 1, light: false, shade: false });
        }
        circle(c, -H.r * 0.78, -H.r * 0.5, 1.5, GOLD, { lw: 1, light: false, shade: false });
      },
      body: (c, J) => {
        // A smock in the player color, round as a barrel, with a patch on the belly.
        const w = J.L.bodyW, h = J.L.bodyH;
        const build = (cc) => smoothPath(cc, [[-w * 0.45, -h], [w * 0.4, -h], [w * 0.62, -h * 0.45], [w * 0.55, 3], [-w * 0.5, 3], [-w * 0.6, -h * 0.5]]);
        paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 3.5 });
        clipped(c, build, (cc) => {
          cc.fillStyle = O.rope; cc.fillRect(-w, -h * 0.28, w * 2, 3);
          cc.fillStyle = O.ogre; cc.beginPath(); ellipsePath(cc, w * 0.08, -h - 1, w * 0.26, 4); cc.fill();
        });
        paint(c, build, null);
        rpoly(c, [[w * 0.02, -h * 0.68], [w * 0.36, -h * 0.72], [w * 0.4, -h * 0.4], [w * 0.04, -h * 0.38]], 1.5, O.patch, { lw: 1.4, light: false, sd: 1 });
        for (let i = 0; i < 4; i++) line(c, [[w * 0.06 + i * 2.6, -h * 0.74], [w * 0.06 + i * 2.6, -h * 0.66]], shade(O.patch, -0.45), 0.8);
      },
    };
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), 1.4);
  },
};

// The hog. Pink, round, and smarter than it lets on.
function hogLook(col, phase) {
  return {
    coat: O.hog, hoof: '#5a4038', bodyLen: 38, bodyH: 24, legLen: 7, legW: 6.8,
    neckLen: 4, neckW: 16, neckAngle: -0.5, headLen: 17, headH: 16, headAngle: 0.18,
    ears: 'none', tail: 'none', maneStyle: 'none', eyeR: 1.5,
    cloth: (c, B) => {
      // Mud on his bottom, and a saddle cloth in the player color.
      clipped(c, (cc) => roundPath(cc, [[-B.len / 2, B.bodyY - B.bh / 2 + 1], [B.len / 2 - 2, B.bodyY - B.bh / 2], [B.len / 2, B.bodyY + B.bh / 2 - 2], [-B.len / 2 + 2, B.bodyY + B.bh / 2]], B.bh * 0.48), (cc) => {
        cc.fillStyle = O.mud; cc.beginPath(); ellipsePath(cc, -B.len * 0.45, B.bodyY + B.bh * 0.3, 9, 7); cc.fill();
        dot(cc, -B.len * 0.2, B.bodyY + B.bh * 0.42, 1.8, O.mud);
      });
      saddleCloth(col, { trim: O.bone, w: 21, h: 19 })(c, B);
    },
    headGear: (c, B) => {
      const hl = B.headLen, hh = B.L.headH;
      // The snout, two nostrils, a small tusk, and an ear that flops forward.
      ellipse(c, hl + 0.5, hh * 0.12, 3.2, hh * 0.32, shade(O.hog, -0.08), { light: false, sd: 1.2, lw: 2 });
      dot(c, hl + 1.2, hh * 0.02, 0.8, shade(O.hog, -0.5));
      dot(c, hl + 1.2, hh * 0.24, 0.8, shade(O.hog, -0.5));
      rpoly(c, [[hl - 5, hh * 0.42], [hl - 2.5, hh * 0.42], [hl - 3, hh * 0.02, 0.5]], 0.8, O.tusk, { lw: 1.4, light: false, shade: false });
      rpoly(c, [[-1, -hh * 0.4], [4, -hh * 0.98], [11, -hh * 0.62, 1], [7, -hh * 0.3]], 1.5, shade(O.hog, -0.04), { light: false, sd: 1.2 });
    },
    extra: (c, B) => {
      // A curly tail. It wags when he trots.
      const bx = -B.L.bodyLen * 0.5 + 1, by = -B.L.legLen - B.L.bodyH / 2 + 3 - B.L.bodyH * 0.2;
      at(c, bx, by, phase, (cc) => limb(cc, [[0, 0], [-4, -1], [-6, -4], [-4, -6.5], [-2, -5], [-3, -3]], 2.2, O.hog, { smooth: true, lw: 2 }));
    },
  };
}

const hogRider = {
  w: 104, h: 94,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color;
    const bp = beastPose(p, { attack: 'butt', swing: 0.6 });
    const tailPhase = p.anim === 'walk' ? Math.sin(t * TAU * 2) * 0.4 : 0;
    beast(ctx, hogLook(col, tailPhase), bp, (c, seat) => {
      let pose;
      if (p.anim === 'attack') {
        pose = chopPose(t, { restGrip: 0.75, backGrip: -1.5, hitGrip: 2.0 });
      } else {
        pose = { ...idlePose(p.anim === 'walk' ? 0 : t), nearHand: [12, -7], nearGrip: 0.75, farHand: [6, -3] };
        if (p.anim === 'walk') { pose.bob = Math.sin(t * TAU * 2) * 0.8; pose.mouth = 'open'; }
      }
      pose.hip = [0, 0];
      pose.seated = true;
      at(c, seat[0], seat[1], 0, (cc) => folk(cc, orcLook(col, {
        nearItem: boneClub, trousers: O.leather,
        // A leather riding cap, and goggles. The hog is not that fast. He wears them anyway.
        hat: (h, H) => {
          const r = H.r;
          ellipse(h, -r * 0.05, -r * 0.58, r * 0.98, r * 0.6, O.leather, { sd: 2.2, ld: 1.4 });
          limb(h, [[-r * 0.95, -r * 0.55], [r * 0.95, -r * 0.75]], 2.4, col.main, { lw: 2 });
          for (const [gx, gr] of [[r * 0.28, r * 0.3], [r * 0.82, r * 0.24]]) {
            circle(h, gx, -r * 0.72, gr, O.iron, { lw: 1.8, light: false, sd: 0.8 });
            circle(h, gx, -r * 0.72, gr * 0.6, '#bfe6f2', { outline: false, light: false, shade: false });
          }
        },
      }), pose), 0.84);
    });
  },
};

// ---------------------------------------------------------------------------------------------------
// The Big Log: four goblins carrying a log on their heads. The last one is too short to help,
// and holds his arms up anyway.
// ---------------------------------------------------------------------------------------------------

const bigLog = {
  w: 136, h: 84,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color, walk = p.anim === 'walk', atk = p.anim === 'attack';
    const k = atk ? strike(t) : 0;
    const shove = k < 0 ? k * 7 : k * 10;
    const crew = [[-42, 0.0, 0.84], [-18, 0.5, 1], [5, 0.25, 1], [28, 0.75, 1]];
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 1.2 : p.anim === 'idle' ? wave(t) * 0.4 : 0;
    const logY = -38 + bob;
    // The crew, back to front. The front one wears a helmet: he is the pointy end.
    crew.forEach(([x, ph, s], i) => {
      let pose;
      if (walk) pose = walkPose((t + ph) % 1, { stride: 3.4, lift: 2.6, bounce: 0.8, swing: 0 });
      else pose = idlePose(p.anim === 'idle' ? (t + ph) % 1 : 0, { breath: 0.4 });
      if (atk) {
        pose.lean = k * 0.25;
        pose.nearFoot = [3.5 + Math.max(0, k) * 3, 0];
        pose.farFoot = [-3 - Math.max(0, k) * 2, 0];
        pose.mouth = k > 0.4 ? 'open' : k < -0.3 ? 'grit' : 'flat';
        pose.eyes = k > 0.6 ? 'shut' : 'open';
      }
      pose.nearHand = [5, -14];
      pose.farHand = [-2, -14];
      pose.nearBend = -1;
      if (s < 1) { pose.nearHand = [4, -17]; pose.farHand = [-2, -17]; pose.look = 1; pose.mouth = 'o'; pose.brow = -1; }
      else pose.headY = 1;
      // Beanies in the player color all round, but the one at the front wears a helmet. He is
      // the pointy end, and he has been told so.
      const look = goblinLook(col, { hat: beanie(col) });
      if (i === 3) look.hat = (c, H) => { ellipse(c, 0, -H.r * 0.72, H.r * 0.98, H.r * 0.56, O.iron, { sd: 2, ld: 1.2 }); rrect(c, -H.r * 1.08, -H.r * 0.5, H.r * 2.16, H.r * 0.24, 1, col.main, { shade: col.dark, light: false, sd: 1 }); };
      at(ctx, x + shove * 0.5, 0, 0, (c) => folk(c, look, pose), s * 0.92);
    });
    // The log, with a stub of a branch, a flag in the player color tied to it, and one leaf.
    const lx = shove;
    log(ctx, -58 + lx, logY, 50 + lx, logY, 7, O.bark);
    limb(ctx, [[-24 + lx, logY - 5], [-28 + lx, logY - 12]], 3, O.bark);
    ellipse(ctx, -30 + lx, logY - 13.5, 3.2, 1.8, '#5fa84a', { rot: -0.6, lw: 1.5, light: false, sd: 1 });
    pole(ctx, 4 + lx, logY - 28, logY - 4, { w: 2.2, knobColor: O.bone });
    flag(ctx, 5 + lx, logY - 27, 21, 13, col.main, walk ? t * 2 : t, { shape: 'swallowtail', dark: col.dark, light: col.light, amp: 2 });
    // Rope lashings, and an iron band at the business end.
    for (const x of [-34, 10]) line(ctx, [[x + lx, logY - 7], [x + 2 + lx, logY + 7]], O.rope, 1.8);
    rrect(ctx, 38 + lx, logY - 7.6, 5, 15.2, 1.5, O.iron, { sd: 1, light: false, lw: 2 });
  },
};

// ---------------------------------------------------------------------------------------------------
// The Flinger: a bent branch on a sledge, a basket, and a goblin in a helmet who seems to enjoy
// this. The next goblin waits his turn at the back, helmet already on.
// ---------------------------------------------------------------------------------------------------

// A helmet in the player color, with a bone knob on top. Every goblin who flies wears one.
function flyingHelmet(col) {
  return (c, H) => {
    const r = H.r;
    ellipse(c, 0, -r * 0.78, r * 0.98, r * 0.56, col.main, { shade: col.dark, light: col.light, sd: 2 });
    rrect(c, -r * 1.1, -r * 0.5, r * 2.2, r * 0.24, 1, col.dark, { light: false, sd: 1 });
    circle(c, 0, -r * 1.36, 1.8, O.bone, { lw: 1.4, light: false, sd: 0.6 });
  };
}

function helmetGoblin(c, col, cheer = 0) {
  // Just a head, two arms up, and a helmet in the player color.
  const r = 10;
  limb(c, [[-5, 4], [-8 - cheer, -9 - cheer * 2]], 3.6, O.goblin);
  limb(c, [[5, 4], [9 + cheer, -8 - cheer * 2]], 3.6, O.goblin);
  circle(c, -8 - cheer, -10 - cheer * 2, 2.4, O.goblin, { lw: 1.8, light: false, sd: 0.8 });
  circle(c, 9 + cheer, -9 - cheer * 2, 2.4, O.goblin, { lw: 1.8, light: false, sd: 0.8 });
  goblinFace(c, r, { mouth: 'open', eyes: 'happy', brow: 0, look: 0 });
  flyingHelmet(col)(c, { r });
}

function logWheel(c, x, y, r, spin) {
  circle(c, x, y, r, O.pale, { sd: 2, ld: 1.2 });
  circle(c, x, y, r * 0.62, shade(O.pale, -0.08), { light: false, shade: false, lw: 1.2, line: shade(O.pale, -0.45) });
  circle(c, x, y, r * 0.28, shade(O.pale, -0.15), { light: false, shade: false, lw: 1.2, line: shade(O.pale, -0.45) });
  at(c, x, y, spin, (cc) => line(cc, [[0, 0], [r * 0.85, 0]], shade(O.pale, -0.45), 1.2));
}

const flinger = {
  w: 120, h: 90,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const walk = p.anim === 'walk', atk = p.anim === 'attack';
    const spin = walk ? t * TAU : 0;
    const REST = -0.92, HIT = 0.3;
    let ang = REST + (p.anim === 'idle' ? wave(t) * 0.015 : 0);
    if (atk) {
      if (t < 0.42) ang = REST - ease(t / 0.42) * 0.14 + Math.sin(t * 60) * 0.01;
      else if (t < 0.5) ang = lerp(REST - 0.14, HIT, easeIn((t - 0.42) / 0.08));
      else if (t < 0.62) ang = HIT - Math.sin(((t - 0.5) / 0.12) * Math.PI) * 0.16;
      else ang = lerp(HIT, REST, ease((t - 0.62) / 0.38));
    }
    const loaded = !atk || t < 0.5 || t > 0.86;
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 0.8 : 0;

    // Far wheels.
    logWheel(ctx, -12, -11, 9, spin + 0.5);
    logWheel(ctx, 28, -11, 9, spin + 0.5);
    ctx.save();
    ctx.translate(0, bob);
    // The sledge and the frame, lashed together with more rope than wood.
    beam(ctx, -30, -14, 44, -14, 7, O.wood, { grain: true });
    beam(ctx, 2, -16, 14, -47, 4.4, O.wood);
    beam(ctx, 26, -16, 14, -47, 4.4, shade(O.wood, -0.1));
    for (let i = 0; i < 3; i++) line(ctx, [[9.5, -43 + i * 2.4], [18.5, -45 + i * 2.4]], O.rope, 1.4);
    // The arm: a springy branch with a basket on the end.
    const px = 0, py = -20, len = 40;
    const tip = [px + Math.sin(ang) * len, py - Math.cos(ang) * len];
    limb(ctx, [[px, py], [lerp(px, tip[0], 0.5) + Math.cos(ang) * 1.5, lerp(py, tip[1], 0.5) + Math.sin(ang) * 1.5], tip], 4.6, O.bark, { smooth: true, light: true });
    circle(ctx, px, py, 3, O.darkwood, { sd: 1, lw: 2 });
    at(ctx, tip[0], tip[1], ang, (c) => {
      if (loaded) at(c, 0, -7, -ang * 0.6, (g) => helmetGoblin(g, col, atk && t > 0.4 ? 1.5 : 0), 0.74);
      const basket = (cc) => { cc.moveTo(-7.5, -4); cc.quadraticCurveTo(-7, 5, 0, 5.5); cc.quadraticCurveTo(7, 5, 7.5, -4); cc.closePath(); };
      paint(c, basket, O.burlap, { sd: 1.6 });
      clipped(c, basket, (cc) => { for (let y = -2; y < 6; y += 2.6) line(cc, [[-8, y], [8, y]], shade(O.burlap, -0.3), 0.9); });
      paint(c, basket, null);
    });
    if (!atk || t < 0.46 || t > 0.62) line(ctx, [[-25, -20], [px + Math.sin(ang) * 18, py - Math.cos(ang) * 18]], O.rope, 1.2);
    limb(ctx, [[-25, -16], [-25, -23]], 2.4, O.darkwood);
    // A round hide shield in the player color, hung on the side. Whose flinger is it? Says here.
    circle(ctx, 30, -27, 9.5, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    circle(ctx, 30, -27, 3, O.bone, { lw: 1.6, sd: 0.8, light: false });
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; dot(ctx, 30 + Math.cos(a) * 6.8, -27 + Math.sin(a) * 6.8, 0.8, col.dark); }
    ctx.restore();

    // The next goblin, helmet on, waiting his turn. He pushes, then holds his ears, then cheers.
    let gp;
    if (walk) { gp = walkPose(t, { swing: 0, lean: 0.25, stride: 3.4 }); gp.nearHand = [9, -8]; gp.farHand = [8, -9]; }
    else if (atk && t >= 0.5 && t < 0.78) gp = { ...idlePose(0), nearHand: [4, -16], farHand: [-4, -16], eyes: 'happy', mouth: 'open', bob: -3 };
    else if (atk && t >= 0.25) gp = { ...idlePose(0), nearHand: [-1, -12], farHand: [-6, -11], eyes: 'shut', mouth: 'grit', headY: 1 };
    else { gp = idlePose(p.anim === 'idle' ? t : 0, { breath: 1.4 }); gp.nearHand = [6, -6]; gp.farHand = [-3, -3]; gp.mouth = 'grin'; }
    at(ctx, -42, 0, 0, (c) => folk(c, goblinLook(col, { hat: flyingHelmet(col) }), gp), 0.86);

    // Near wheels.
    logWheel(ctx, -14, -9, 10, spin);
    logWheel(ctx, 30, -9, 10, spin);
  },
};

// ---------------------------------------------------------------------------------------------------
// Three Goblins in a Coat. A trench coat in the player color, a hat, a fake mustache, a cane, and
// absolutely nothing suspicious: an ear out of one side, a nose out of the front, and four feet.
// ---------------------------------------------------------------------------------------------------

const goblinStack = {
  w: 108, h: 108,
  draw(ctx, p) {
    const col = p.color, t = p.t || 0, walk = p.anim === 'walk', atk = p.anim === 'attack';
    const k = atk ? strike(t) : 0;
    // The whole stack sways from the hem. Badly.
    const sway = walk ? Math.sin(t * TAU) * 0.075 : p.anim === 'idle' ? wave(t) * 0.035 : k * 0.08;
    const bob = walk ? -Math.abs(Math.cos(t * TAU)) * 1.4 : p.anim === 'idle' ? -wave(t) * 0.5 : 0;

    // Four feet under the hem, each with a mind of its own.
    const feet = [[-9, 0.0], [-3, 0.5], [4, 0.25], [10, 0.75]];
    feet.forEach(([x, ph], i) => {
      const a = (t + ph) * TAU;
      const s = walk ? Math.sin(a) * 3 : 0, lift = walk ? Math.max(0, Math.cos(a)) * 2.6 : 0;
      const near = i % 2 === 1;
      limb(ctx, [[x, -9], [x + s, -2 - lift]], 3.4, near ? O.goblin : shade(O.goblin, -0.14));
      ellipse(ctx, x + s + 1.5, -1.8 - lift, 3.4, 2.1, near ? O.goblin : shade(O.goblin, -0.14), { sd: 1, light: false });
    });

    at(ctx, 0, -7 + bob, sway, (c) => {
      // The far sleeve.
      const sh = [-6, -50];
      limb(c, [sh, [-10, -36], [-8, -28]], 6.5, col.dark);
      circle(c, -8, -27, 2.6, O.goblin, { lw: 1.8, light: false, sd: 0.8 });
      // The middle goblin's ear, out the back of the coat. Nobody mention it.
      rpoly(c, [[-12, -30], [-24, -37, 1], [-12, -24]], 2, O.goblin, { light: false, sd: 1.2 });
      line(c, [[-14, -29.5], [-21, -35]], '#d98a78', 1.2);
      // The coat.
      const coat = (cc) => roundPath(cc, [[-13, -56, 5], [13, -56, 5], [16, -24, 4], [18, 0, 2], [6, 2, 1], [-6, 0, 1], [-17, 1, 2], [-15, -24, 4]], 4);
      paint(c, coat, col.main, { shade: col.dark, light: col.light, sd: 3 });
      clipped(c, coat, (cc) => {
        // Lapels, a belt, and a seam.
        cc.fillStyle = shade(col.main, -0.18);
        cc.beginPath(); cc.moveTo(-2, -57); cc.lineTo(9, -57); cc.lineTo(5, -38); cc.closePath(); cc.fill();
        cc.fillStyle = col.dark; cc.fillRect(-20, -27, 40, 4.5);
        line(cc, [[4, -38], [6, 2]], col.dark, 1.2);
      });
      paint(c, coat, null);
      rrect(c, 1.5, -28, 6, 6.5, 1.2, GOLD, { lw: 1.4, light: false, sd: 0.8 });
      for (const y of [-46, -15, -7]) circle(c, 9, y, 1.5, shade(GOLD, -0.2), { lw: 1.1, light: false, shade: false });
      // The middle goblin peeks out between the buttons: one eye, and the whole of his nose.
      const peek = k > 0.3 ? 2 : 0;
      ellipse(c, 12.6, -40, 3.4, 3.4, OUTLINE, { outline: false, light: false, shade: false });
      dot(c, 12.2, -40.6, 1.6, '#fffdf5');
      dot(c, 12.9, -40.3, 0.8 + peek * 0.15, OUTLINE);
      rpoly(c, [[13.5, -38.5], [24 + peek, -35], [14, -34.5]], 1.5, O.goblin, { light: false, sd: 1 });
      // A popped collar behind the head, then the top goblin.
      rpoly(c, [[-11, -54], [-7, -65], [-1, -56]], 1.5, shade(col.main, -0.1), { light: false, sd: 1 });
      rpoly(c, [[4, -56], [11, -65], [12, -54]], 1.5, shade(col.main, -0.1), { light: false, sd: 1 });
      at(c, 1, -61, 0, (h) => {
        const r = 11;
        goblinFace(h, r, { mouth: atk && k > 0.3 ? 'open' : 'flat', eyes: 'open', brow: atk ? 1 : -0.3, look: 0.3 });
        // A fake mustache, convincing to nobody.
        soft(h, [[r * 0.3, r * 0.42], [r * 0.9, r * 0.32], [r * 1.35, r * 0.5], [r * 1.0, r * 0.68], [r * 0.6, r * 0.58], [r * 0.25, r * 0.7], [r * 0.05, r * 0.52]], O.hair, { lw: 1.6, sd: 1, ld: 0.6 });
        // A hat with a band in the player color.
        ellipse(h, 0, -r * 0.62, r * 1.5, r * 0.3, '#5c4a3e', { sd: 1.2, ld: 0.8 });
        const crown = (cc) => roundPath(cc, [[-r * 0.85, -r * 0.62, 2], [-r * 0.7, -r * 1.55, 3], [0, -r * 1.35, 2], [r * 0.7, -r * 1.55, 3], [r * 0.85, -r * 0.62, 2]], 2);
        paint(h, crown, '#5c4a3e', { sd: 2, ld: 1.2 });
        clipped(h, crown, (cc) => { cc.fillStyle = col.light; cc.fillRect(-r, -r * 0.92, r * 2, r * 0.24); });
        paint(h, crown, null);
      });
      // The near sleeve, with the cane.
      let hand, grip;
      if (atk) {
        hand = k < 0 ? [lerp(14, 4, -k), lerp(-26, -60, -k)] : [lerp(14, 20, k), lerp(-26, -36, k)];
        grip = k < 0 ? lerp(-0.12, 2.7, -k) : lerp(-0.12, -1.3, k);
      } else {
        hand = [14, -26 + (walk ? Math.sin(t * TAU) * 1.2 : 0)];
        grip = walk ? -0.12 + Math.sin(t * TAU) * 0.3 : -0.12;
      }
      at(c, hand[0], hand[1], grip, (g) => cane(g));
      limb(c, [[2, -50], [lerp(2, hand[0], 0.5) - 1, lerp(-50, hand[1], 0.5) + 1], hand], 6.5, col.main, { smooth: true });
      circle(c, hand[0], hand[1], 2.7, O.goblin, { lw: 1.8, light: false, sd: 0.8 });
    });
  },
};

// ---------------------------------------------------------------------------------------------------
// Building parts
// ---------------------------------------------------------------------------------------------------

// A cone roof of stitched hides in the player color, with patches in lighter and darker hides.
function hideRoof(ctx, cx, baseY, w, h, col, seed = 1) {
  const build = (c) => { c.moveTo(cx, baseY - h); c.quadraticCurveTo(cx + w * 0.2, baseY - h * 0.45, cx + w / 2, baseY); c.quadraticCurveTo(cx, baseY + w * 0.1, cx - w / 2, baseY); c.quadraticCurveTo(cx - w * 0.2, baseY - h * 0.45, cx, baseY - h); c.closePath(); };
  paint(ctx, build, col.main, { shade: col.dark, light: col.light, sd: w * 0.14, ld: 2 });
  clipped(ctx, build, (c) => {
    for (let i = 0; i < 4; i++) {
      const u = 0.3 + hash(seed + i) * 0.55, half = (w / 2) * u * 0.85;
      const x = cx + (hash(seed * 3 + i) - 0.5) * 2 * half, y = baseY - h + h * u;
      const s = 4 + w * 0.05;
      const fill = i % 2 ? shade(col.main, 0.22) : shade(col.main, -0.12);
      rpoly(c, [[x - s, y - s * 0.7], [x + s, y - s * 0.8], [x + s * 0.9, y + s * 0.7], [x - s * 1.1, y + s * 0.6]], 1, fill, { lw: 1.2, light: false, shade: false, line: shade(col.dark, -0.2) });
    }
    // Stitched seams down the roof.
    for (const u of [-0.55, -0.15, 0.3, 0.7]) {
      const pts = [];
      for (let j = 0; j <= 6; j++) { const v = j / 6; pts.push([cx + u * (w / 2) * v, baseY - h + h * v]); }
      if (c.setLineDash) c.setLineDash([2, 2.5]);
      line(c, pts, shade(col.dark, -0.15), 1.1);
      if (c.setLineDash) c.setLineDash([]);
    }
  });
  paint(ctx, build, null);
}

// A daub wall: mud and straw, with a few timber posts showing.
function daubWall(ctx, x, y, w, h, o = {}) {
  const build = (c) => rrectPath(c, x, y, w, h, o.r ?? 3);
  paint(ctx, build, o.fill || O.daub, { sd: o.sd ?? 4, ld: 2 });
  clipped(ctx, build, (c) => {
    for (let i = 0; i < (o.posts ?? 3); i++) {
      const px = x + (w * (i + 0.5)) / (o.posts ?? 3);
      c.fillStyle = O.darkwood; c.fillRect(px - 2, y, 4, h);
    }
    for (let i = 0; i < 8; i++) {
      const sx = x + hash(i * 5 + (o.seed || 0)) * w, sy = y + hash(i * 3 + 1 + (o.seed || 0)) * h;
      line(c, [[sx, sy], [sx + 4, sy - 1]], shade(o.fill || O.daub, -0.25), 1);
    }
  });
  paint(ctx, build, null);
}

// A pair of big tusks, arching over a door. x is the middle, w the gap, h how high they reach.
function tuskArch(ctx, x, w, h) {
  for (const side of [-1, 1]) {
    const bx = x + side * w / 2;
    paint(ctx, (c) => {
      c.moveTo(bx - 4, 2); c.lineTo(bx + 4, 2);
      c.quadraticCurveTo(bx + 4 - side * 2, -h * 0.75, x + side * 3, -h);
      c.quadraticCurveTo(bx - side * 6, -h * 0.72, bx - 4, 2);
      c.closePath();
    }, O.tusk, { sd: 2.2, ld: 1.4 });
    for (let i = 1; i < 3; i++) line(ctx, [[bx - 3.5, -h * i * 0.18], [bx + 3.5, -h * i * 0.18 - 1]], shade(O.bone, -0.25), 1);
  }
}

// A pig, asleep in a puddle. Every good hut has one.
function sleepyHog(ctx, x, y, s = 1) {
  at(ctx, x, y, 0, (c) => {
    ellipse(c, 0, 0, 20, 4, O.mudWet, { light: false, sd: 1.6, lw: 2 });
    ellipse(c, -1, -6, 12, 7, O.hog, { sd: 2, ld: 1.2 });
    circle(c, 10, -6, 5.5, O.hog, { sd: 1.6 });
    ellipse(c, 15, -5, 2, 2.8, shade(O.hog, -0.08), { light: false, sd: 0.8, lw: 1.6 });
    rpoly(c, [[7, -10], [10, -14], [12, -9.5]], 1, shade(O.hog, -0.05), { lw: 1.6, light: false, shade: false });
    eyes(c, 11, -7, { gap: 0, r: 1, shut: true });
    limb(c, [[-12, -7], [-15, -9], [-16, -6]], 1.6, O.hog, { lw: 1.6 });
    clipped(c, (cc) => ellipsePath(cc, -1, -6, 12, 7), (cc) => { cc.fillStyle = O.mud; cc.beginPath(); ellipsePath(cc, -5, -1, 8, 4); cc.fill(); });
  }, s);
}

// A big stew pot on three stones. The stew is mostly turnips.
function stewPot(ctx, x, y) {
  for (const dx of [-8, 0, 8]) rock(ctx, x + dx, y - 2.5, 3.6, O.stone, 11 + dx);
  paint(ctx, (c) => { c.moveTo(x - 12, y - 18); c.quadraticCurveTo(x - 13, y - 3, x, y - 3); c.quadraticCurveTo(x + 13, y - 3, x + 12, y - 18); c.closePath(); }, '#4d4a4f', { sd: 2.4, ld: 1.2 });
  ellipse(ctx, x, y - 18, 12.5, 3.2, '#c9b46a', { light: false, sd: 1, lw: 2 });
  limb(ctx, [[x + 4, y - 18], [x + 11, y - 30]], 2.2, O.pale);
}

// ---------------------------------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------------------------------

// The Big Hut: one great hut, two little ones, tusks over the door, a stew pot, and a hog asleep
// in a puddle. When the keep throws a rock, an orc pops out of the smoke hole to do it.
function bigHut(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  const active = (p.active || 0) > 0.25;
  // The roof poles poke out the top.
  limb(ctx, [[-4, -200], [-16, -236]], 3.2, O.bark);
  limb(ctx, [[4, -200], [15, -238]], 3.2, O.bark);
  limb(ctx, [[0, -200], [1, -240]], 3.2, shade(O.bark, -0.1));
  for (let i = 0; i < 3; i++) line(ctx, [[-6, -214 + i * 2.6], [6, -215 + i * 2.6]], O.rope, 1.5);
  // The great hut.
  daubWall(ctx, -66, -112, 132, 112, { posts: 4, seed: 3, sd: 6 });
  hideRoof(ctx, 0, -104, 196, 112, col, 5);
  // An orc in the smoke hole, with a rock, when it fires.
  if (active) {
    at(ctx, 0, -210, 0, (c) => {
      limb(c, [[4, -8], [12, -20]], 4.6, O.skin);
      rock(c, 13, -24, 4.4, O.stone, 3);
      orcFace(c, 9, { mouth: 'open', eyes: 'open', brow: 1, look: 0.5 });
    });
  }
  // A window, with shutters in the player color and a flower pot, because orcs like nice things.
  for (const side of [-1, 1]) {
    const x = side * 44;
    rrect(ctx, x - 14, -78, 7, 18, 1.5, col.main, { shade: col.dark, lw: 2 });
    rrect(ctx, x + 7, -78, 7, 18, 1.5, col.main, { shade: col.dark, lw: 2 });
    rrect(ctx, x - 7, -78, 14, 18, 3, '#3a3036', { light: false, shade: false, lw: 2.2 });
    line(ctx, [[x - 3, -75], [x - 5, -66]], alpha('#ffffff', 0.4), 1.2);
  }
  rrect(ctx, 32, -63, 24, 5, 1.5, O.wood, { lw: 1.8, light: false });
  for (const [dx, f] of [[36, '#ff7ab8'], [44, '#fffdf5'], [52, GOLD]]) { limb(ctx, [[dx, -63], [dx, -67]], 1.2, '#5fa84a', { lw: 1 }); circle(ctx, dx, -69, 2.2, f, { lw: 1.2, light: false, shade: false }); }
  // The door, and the tusks over it.
  door(ctx, 0, 0, 34, 50, { wood: O.darkwood });
  circle(ctx, 9, -24, 2.4, O.bone, { lw: 1.4, light: false, sd: 0.8 });
  tuskArch(ctx, 0, 52, 80);
  // The little huts either side.
  for (const side of [-1, 1]) {
    const x = side * 86;
    daubWall(ctx, x - 22, -48, 44, 48, { posts: 2, seed: side + 7, fill: shade(O.daub, -0.04) });
    hideRoof(ctx, x, -42, 64, 52, col, 9 + side);
    door(ctx, x + side * 4, 0, 12, 20, { wood: O.darkwood, ring: false });
  }
  // A plinth of packed mud, the stew pot, and the hog.
  ellipse(ctx, 0, 1, 118, 5, shade(O.mud, 0.15), { light: false, sd: 2 });
  stewPot(ctx, -50, 2);
  sleepyHog(ctx, 60, 4, 0.9);
  cracks(ctx, hurt, [[-60, -108, 40, 50], [20, -108, 40, 50], [-100, -44, 30, 30], [70, -44, 30, 30], [-40, -170, 80, 50]], 61);
}

const keepArt = {
  w: 240, h: 260,
  draw(ctx, p) { rising(ctx, p, 200, 240, (c) => bigHut(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 1, -234, 6, p.color, loop(p.time, 1.3), { w: 24, fh: 13 });
    flagpole(ctx, -86, -94, 12, p.color, loop(p.time + 0.3, 1.2), { w: 15, fh: 9, shape: 'pennant' });
    flagpole(ctx, 86, -94, 12, p.color, loop(p.time + 0.6, 1.2), { w: 15, fh: 9, shape: 'pennant' });
    smoke(ctx, -50, -36, p.time, 0.4, '#e6e0d8');
    // Z, z, z, from the hog.
    const u = loop(p.time, 2.4);
    ctx.globalAlpha = 1 - u;
    zed(ctx, 74 + u * 6, -14 - u * 16, 3 + u * 2);
    ctx.globalAlpha = 1;
    if (p.hurt > 0.4) { smoke(ctx, -30, -140, p.time, p.hurt); smoke(ctx, 40, -90, p.time + 0.7, p.hurt); }
  },
};

// A letter Z, for sleeping things.
function zed(ctx, x, y, s) {
  line(ctx, [[x - s, y - s], [x + s, y - s], [x - s, y + s], [x + s, y + s]], OUTLINE, 1.4);
}

// The Mud Pit: a lean-to with a hide roof, a rack of clubs, and a pit of warm mud with an orc
// in it, relaxing, a towel on his head. A rubber duck keeps him company.
function mudPit(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The lean-to at the back: a mud wall, a doorway with a curtain, and a roof of hides in the
  // player color.
  limb(ctx, [[-46, -24], [-46, -100]], 4, O.wood);
  limb(ctx, [[34, -24], [34, -78]], 4, O.wood);
  daubWall(ctx, -50, -88, 88, 64, { posts: 3, seed: 21, fill: shade(O.daub, -0.08) });
  const doorway = (c) => { c.moveTo(-30, -24); c.lineTo(-30, -52); c.quadraticCurveTo(-30, -66, -16, -66); c.quadraticCurveTo(-2, -66, -2, -52); c.lineTo(-2, -24); c.closePath(); };
  paint(ctx, doorway, '#3a3036', { light: false, shade: false });
  clipped(ctx, doorway, (c) => { soft(c, [[-32, -68], [-12, -68], [-16, -48], [-14, -24], [-26, -24], [-24, -48]], col.light, { shade: shade(col.light, -0.2), lw: 1.6 }); });
  paint(ctx, doorway, null);
  // A towel rail, with a spare towel. Orcs are very particular about towels.
  limb(ctx, [[6, -56], [28, -56]], 2.2, O.darkwood);
  rpoly(ctx, [[10, -57], [22, -57], [23, -40], [18, -42], [14, -39], [9, -41]], 1.5, col.main, { shade: col.dark, lw: 2 });
  line(ctx, [[10, -46], [22, -46]], col.light, 1.6);
  const roof = (c) => roundPath(c, [[-62, -94, 3], [-40, -108, 3], [48, -82, 3], [48, -70, 3]], 3);
  paint(ctx, roof, col.main, { shade: col.dark, light: col.light, sd: 4 });
  clipped(ctx, roof, (c) => {
    for (let i = 0; i < 3; i++) {
      const x = -44 + i * 32, y = -98 + i * 9.5;
      rpoly(c, [[x, y - 5], [x + 14, y - 1], [x + 13, y + 7], [x - 2, y + 4]], 1, i % 2 ? shade(col.main, 0.22) : shade(col.main, -0.14), { lw: 1.2, light: false, shade: false, line: shade(col.dark, -0.2) });
    }
  });
  paint(ctx, roof, null);
  // The pit: a ring of stones, warm mud, an orc having a lovely time, and a duck.
  ellipse(ctx, 0, -8, 54, 17, O.stone, { sd: 3, ld: 1.4 });
  for (let i = 0; i < 9; i++) { const a = Math.PI * (0.05 + i * 0.11); line(ctx, [[Math.cos(a) * 52, -8 + Math.sin(a) * 15.5], [Math.cos(a) * 46, -8 + Math.sin(a) * 12.5]], shade(O.stone, -0.35), 1); }
  ellipse(ctx, 0, -9, 46, 12, O.mudWet, { light: false, shade: false, lw: 2 });
  at(ctx, -10, -12, 0, (c) => {
    // Shoulders, arms along the rim, and a happy face under a towel.
    ellipse(c, 0, -4, 17, 9, O.skin, { sd: 2.4, ld: 1.2 });
    limb(c, [[-12, -6], [-26, -1]], 6, O.skin);
    limb(c, [[12, -6], [26, -1]], 6, O.skin);
    at(c, 1, -16, 0, (h) => {
      const r = 12;
      orcFace(h, r, { mouth: 'smile', eyes: 'happy', brow: -0.5, look: 0 });
      // The towel, folded just so.
      paint(h, (cc) => { cc.moveTo(-r * 1.08, -r * 0.4); cc.quadraticCurveTo(-r * 0.95, -r * 1.45, r * 0.2, -r * 1.4); cc.quadraticCurveTo(r * 1.05, -r * 1.25, r * 0.95, -r * 0.62); cc.quadraticCurveTo(0, -r * 0.85, -r * 1.08, -r * 0.4); cc.closePath(); }, col.light, { shade: shade(col.light, -0.22), sd: 2 });
      line(h, [[-r * 0.85, -r * 0.78], [r * 0.7, -r * 1.0]], col.main, 2.2);
    });
  });
  // Mud up to his chest.
  paint(ctx, (c) => { c.moveTo(-46, -10); c.quadraticCurveTo(-30, -14, -16, -10); c.quadraticCurveTo(0, -13, 46, -10); c.quadraticCurveTo(36, 2, 0, 2); c.quadraticCurveTo(-36, 2, -46, -10); c.closePath(); }, O.mud, { light: false, sd: 2, lw: 2 });
  for (const [x, y] of [[-32, -5], [10, -4], [34, -7]]) dot(ctx, x, y, 1.3, shade(O.mud, 0.25));
  // The duck.
  at(ctx, 24, -10, 0, (c) => {
    ellipse(c, 0, 0, 6, 3.6, '#ffd84a', { sd: 1.2, lw: 1.8 });
    circle(c, 3.8, -4.8, 3.2, '#ffd84a', { sd: 1, lw: 1.8 });
    poly(c, [[6.5, -5.2], [9.8, -4.4], [6.5, -3.3]], '#f08a2a', { lw: 1.3, light: false, shade: false });
    dot(c, 4.5, -5.7, 0.75, OUTLINE);
  }, 1.1);
  cracks(ctx, hurt, [[-44, -84, 14, 50], [4, -84, 28, 24]], 71);
}

const barracksArt = {
  w: 120, h: 130,
  draw(ctx, p) { rising(ctx, p, 100, 108, (c) => mudPit(c, p), barracksArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // The mud goes bloop.
    for (let i = 0; i < 2; i++) {
      const u = loop(p.time + i * 0.9, 1.8);
      if (u < 0.6) {
        const r = 1 + u * 4;
        ctx.globalAlpha = 1 - u / 0.6;
        circle(ctx, i ? 26 : -34, -5 - u * 2, r, shade(O.mud, 0.15), { lw: 1.3, light: false, sd: r * 0.3 });
        ctx.globalAlpha = 1;
      }
    }
    flagpole(ctx, -46, -100, 12, p.color, loop(p.time, 1.2), { w: 15, fh: 9, shape: 'pennant' });
    if (p.hurt > 0.4) smoke(ctx, 0, -86, p.time, p.hurt);
  },
};

// The Lobber Perch: a tree trunk with a basket on top, an orc in the basket, and a pulley for
// hauling up more rocks. Rocks are delivered. Rocks are thrown. That is the whole job.
function lobberPerch(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  const active = (p.active || 0) > 0.25;
  // The trunk, with a ladder up the side.
  const trunk = (c) => roundPath(c, [[-15, 2, 3], [-11, -100, 2], [11, -100, 2], [15, 2, 3]], 3);
  paint(ctx, trunk, O.bark, { sd: 4, ld: 1.6 });
  clipped(ctx, trunk, (c) => { for (const [x, y] of [[-4, -20], [5, -30], [-6, -70], [3, -88]]) line(c, [[x, y], [x + 1, y - 12]], shade(O.bark, -0.3), 1.2); });
  paint(ctx, trunk, null);
  // A knot hole, and a goblin who lives in it. He pays no rent.
  ellipse(ctx, 2, -54, 5.5, 7, '#2e2622', { light: false, shade: false, lw: 2.2 });
  dot(ctx, 0.2, -55, 1.3, '#fffdf5');
  dot(ctx, 4.2, -55, 1.1, '#fffdf5');
  dot(ctx, 0.6, -54.8, 0.6, OUTLINE);
  dot(ctx, 4.5, -54.8, 0.5, OUTLINE);
  rpoly(ctx, [[3, -52.5], [8.5, -50], [3.5, -49]], 1, O.goblin, { lw: 1.4, light: false, shade: false });
  limb(ctx, [[11, -40], [20, -50]], 3.4, O.bark);
  limb(ctx, [[-19, 0], [-16, -98]], 2, O.pale);
  limb(ctx, [[-25, 0], [-22, -98]], 2, O.pale);
  for (let y = -10; y > -96; y -= 10) line(ctx, [[-25, y], [-16, y]], O.pale, 2);
  // Rocks at the foot, waiting their turn.
  rock(ctx, 18, -5, 6, O.stone, 3);
  rock(ctx, 28, -4, 4.5, shade(O.stone, -0.06), 5);
  rock(ctx, 23, -12, 4, O.stone, 7);
  // The pulley and a bucket of rocks halfway up.
  limb(ctx, [[10, -104], [36, -114]], 3, O.wood);
  circle(ctx, 34, -113, 3, O.iron, { lw: 1.6, sd: 1 });
  line(ctx, [[36.5, -112], [36.5, -66]], O.rope, 1.2);
  line(ctx, [[31.5, -112], [31.5, -60]], O.rope, 1.2);
  rock(ctx, 36, -68, 3, O.stone, 9);
  rock(ctx, 40, -67, 2.6, O.stone, 4);
  rpoly(ctx, [[30, -66], [43, -66], [41, -56], [32, -56]], 1.5, O.burlap, { lw: 1.8 });
  // The orc on the perch, a rock in hand. When it fires, the arm goes over and the rock is gone.
  at(ctx, -4, -116, 0, (c) => {
    const look = orcLook(col, { hat: bandana(col, active ? 2 : 0) });
    const pose = active
      ? { ...idlePose(0), nearHand: [15, -12], farHand: [-6, -6], lean: 0.2, brow: 1, mouth: 'open', look: 1 }
      : { ...idlePose(0), nearHand: [13, -8], farHand: [-5, -4], brow: 0.6, mouth: 'flat', look: 1 };
    if (!active) { look.nearItem = pebble; look.nearOver = true; }
    folk(c, look, pose);
  }, 0.72);
  // The basket, wrapped in a hide in the player color.
  const nest = (c) => roundPath(c, [[-25, -124, 3], [25, -124, 3], [21, -98, 4], [-21, -98, 4]], 3);
  paint(ctx, nest, O.burlap, { sd: 3 });
  clipped(ctx, nest, (c) => {
    c.fillStyle = col.main; c.fillRect(-30, -119, 60, 14);
    c.fillStyle = col.dark; c.fillRect(-30, -107, 60, 2.4);
    c.fillStyle = col.light; c.fillRect(-30, -119, 60, 1.6);
    for (let x = -22; x < 24; x += 8) line(c, [[x, -119], [x + 3, -105]], col.dark, 1.1);
  });
  paint(ctx, nest, null);
  rrect(ctx, -27, -127, 54, 5, 2, O.wood, { light: false, sd: 1.4 });
  // Spare rocks on the rim, for later. There is always a later.
  rock(ctx, -15, -130, 4, O.stone, 3);
  rock(ctx, -21.5, -129.5, 3.4, shade(O.stone, -0.08), 5);
  rock(ctx, -18, -135, 3.2, O.stone, 9);
  cracks(ctx, hurt, [[-10, -90, 20, 30], [-10, -44, 20, 36]], 81);
}

const towerArt = {
  w: 110, h: 170,
  draw(ctx, p) { rising(ctx, p, 66, 136, (c) => lobberPerch(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 22, -126, 25, p.color, loop(p.time, 1.2), { w: 17, fh: 10 });
    if (p.hurt > 0.4) smoke(ctx, -6, -110, p.time, p.hurt);
  },
};

// A tooth, root down. For the quarry, the cart, and the money.
function molar(ctx, x, y, s, fill = O.tusk, lw) {
  const build = (c) => {
    c.moveTo(x - s * 0.9, y - s * 0.1);
    c.bezierCurveTo(x - s * 1.05, y - s * 1.05, x - s * 0.35, y - s * 1.05, x, y - s * 0.78);
    c.bezierCurveTo(x + s * 0.35, y - s * 1.05, x + s * 1.05, y - s * 1.05, x + s * 0.9, y - s * 0.1);
    c.bezierCurveTo(x + s * 0.8, y + s * 0.4, x + s * 0.7, y + s * 0.95, x + s * 0.42, y + s * 0.95);
    c.bezierCurveTo(x + s * 0.2, y + s * 0.95, x + s * 0.15, y + s * 0.4, x, y + s * 0.4);
    c.bezierCurveTo(x - s * 0.15, y + s * 0.4, x - s * 0.2, y + s * 0.95, x - s * 0.42, y + s * 0.95);
    c.bezierCurveTo(x - s * 0.7, y + s * 0.95, x - s * 0.8, y + s * 0.4, x - s * 0.9, y - s * 0.1);
    c.closePath();
  };
  paint(ctx, build, fill, { shade: shade(fill, -0.16), light: '#ffffff', sd: s * 0.28, ld: s * 0.12, lw });
}

// The Tooth Quarry: a hill with a mouth for a door, big teeth set in it, a pair of pliers the
// size of an orc, and a cart of teeth in the player color. Do not ask from where.
function toothQuarry(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  const hill = (c) => smoothPath(c, [[-58, 2], [-56, -24], [-38, -56], [-10, -74], [18, -70], [42, -46], [56, -16], [58, 2]]);
  const rockC = '#ab9f8a';
  paint(ctx, hill, rockC, { shade: false, light: false, outline: false });
  clipped(ctx, hill, (c) => {
    c.fillStyle = shade(rockC, -0.16);
    c.beginPath(); ellipsePath(c, 48, -10, 34, 70); c.fill();
    c.fillStyle = shade(rockC, 0.15);
    c.beginPath(); ellipsePath(c, -40, -44, 10, 34); c.fill();
  });
  paint(ctx, hill, null);
  // Teeth growing out of the hill, which is not a thing hills do.
  molar(ctx, -30, -52, 8);
  molar(ctx, 14, -60, 9.5);
  molar(ctx, 36, -34, 7);
  // The pliers, stuck on the big one.
  at(ctx, 14, -60, -0.5, (c) => {
    limb(c, [[-3, -6], [-8, -26]], 3.4, O.iron);
    limb(c, [[3, -6], [2, -27]], 3.4, shade(O.iron, -0.1));
    circle(c, 0, -8, 2.4, O.iron, { lw: 1.6, sd: 0.8 });
    rrect(c, -10, -34, 4.6, 10, 2, col.main, { shade: col.dark, lw: 1.8 });
    rrect(c, 0, -35, 4.6, 10, 2, col.main, { shade: col.dark, lw: 1.8 });
  });
  // The door is a mouth. Teeth top and bottom. In you go.
  const mouthHole = (c) => { c.moveTo(-30, 0); c.lineTo(-30, -20); c.quadraticCurveTo(-28, -38, -10, -38); c.quadraticCurveTo(8, -38, 10, -20); c.lineTo(10, 0); c.closePath(); };
  paint(ctx, mouthHole, '#2e2622', { shade: false, light: false, lw: 2.6 });
  for (let i = 0; i < 4; i++) { const x = -24 + i * 9.5; rpoly(ctx, [[x - 3.6, -35 + Math.abs(i - 1.5) * 1.6], [x + 3.6, -35 + Math.abs(i - 1.5) * 1.6], [x, -27 + Math.abs(i - 1.5) * 1.6]], 1.2, O.tusk, { lw: 1.6, light: false, sd: 0.8 }); }
  for (let i = 0; i < 3; i++) { const x = -20 + i * 10; rpoly(ctx, [[x - 3.4, 0], [x + 3.4, 0], [x, -7]], 1.2, O.tusk, { lw: 1.6, light: false, sd: 0.8 }); }
  // A toothbrush, leaning on the hill. Big enough for a hill.
  at(ctx, -47, 0, -0.17, (c) => {
    rrect(c, -2.2, -46, 4.4, 46, 2, col.light, { shade: col.main, lw: 2 });
    rrect(c, -2.6, -58, 7.5, 12, 1.5, '#fffdf5', { lw: 1.8, light: false, sd: 1 });
    for (let i = 0; i < 3; i++) line(c, [[-2, -55 + i * 3.5], [4.5, -55 + i * 3.5]], '#9cc9ff', 1);
  });
  // Rails, and the cart of teeth.
  line(ctx, [[-4, -2.6], [56, -2.6]], O.iron, 1.8);
  for (const x of [16, 26, 36, 46]) molar(ctx, x + (x % 20 ? 1 : 0), -22 - (x === 26 || x === 36 ? 3 : 0), 4.4, O.tusk, 1.6);
  const cart = (c) => roundPath(c, [[12, -19, 1.5], [52, -19, 1.5], [48, -5, 2], [16, -5, 2]]);
  paint(ctx, cart, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
  line(ctx, [[13, -15.5], [51, -15.5]], col.dark, 1.2);
  circle(ctx, 21, -4, 3.4, O.iron, { sd: 1, lw: 2 });
  circle(ctx, 43, -4, 3.4, O.iron, { sd: 1, lw: 2 });
  cracks(ctx, hurt, [[-44, -54, 30, 26], [24, -58, 24, 26]], 91);
}

const mineArt = {
  w: 120, h: 120,
  draw(ctx, p) { rising(ctx, p, 100, 80, (c) => toothQuarry(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 42, -38, 26, p.color, loop(p.time, 1.3), { w: 14, fh: 9 });
    // The teeth gleam. They have been brushed.
    const tw = loop(p.time, 2.4);
    for (const [x, y, ph] of [[-33, -57, 0], [10, -66, 0.33], [38, -38, 0.66]]) {
      const u = loop(tw + ph, 1);
      if (u < 0.3) sparkle(ctx, x, y, 4.5 * Math.sin((u / 0.3) * Math.PI), '#fffbe0');
    }
    if (p.hurt > 0.4) smoke(ctx, -10, -40, p.time, p.hurt);
  },
};

// War Drums: a big drum and a little drum on a log stand, two banners, and a drummer in ear
// muffs. Boom. Boom. Boom-boom.
function drumBody(ctx, x, y, w, h, col) {
  const top = y - h;
  const side = (c) => { c.moveTo(x - w / 2, top); c.lineTo(x - w / 2 + 2, y); c.quadraticCurveTo(x, y + w * 0.16, x + w / 2 - 2, y); c.lineTo(x + w / 2, top); c.closePath(); };
  paint(ctx, side, col.main, { shade: col.dark, light: col.light, sd: w * 0.12 });
  clipped(ctx, side, (c) => {
    // Bone-white lacing, zig and zag.
    const n = Math.max(4, Math.round(w / 9));
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push([x - w / 2 + (w * i) / n, i % 2 ? y - 4 : top + 4]);
    line(c, pts, O.bone, 1.6);
    c.fillStyle = O.leather; c.fillRect(x - w, top, w * 2, 3.2); c.fillRect(x - w, y - 3, w * 2, 6);
  });
  paint(ctx, side, null);
  ellipse(ctx, x, top, w / 2, w * 0.14, O.hide, { light: '#f0d8b0', sd: 1.6 });
}

function warDrums(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // Banners on poles at the back.
  for (const side of [-1, 1]) {
    const x = side * 44;
    limb(ctx, [[x, 2], [x, -118]], 3, O.wood);
    tusk(ctx, x - 1, -118, 9);
    banner(ctx, x, -108, 18, 34, col.main, { foot: 'notch', shade: col.dark, bar: O.darkwood, emblem: (c, w) => { circle(c, 0, -1, w * 0.22, O.bone, { lw: 1.4, light: false, sd: 0.8 }); } });
  }
  // The drummer, in ear muffs. Loud is the point, but he has to live with it.
  at(ctx, -6, -48, 0, (c) => {
    const look = orcLook(col, {
      nearItem: (g) => { limb(g, [[0, 4], [0, -15]], 2.2, O.pale); circle(g, 0, -16.5, 2.8, O.bone, { lw: 1.6, sd: 0.8 }); },
      farItem: (g) => { limb(g, [[0, 4], [0, -15]], 2.2, O.pale); circle(g, 0, -16.5, 2.8, O.bone, { lw: 1.6, sd: 0.8 }); },
      hat: (h, H) => {
        const r = H.r;
        limb(h, [[-r * 0.7, -r * 0.1], [-r * 0.3, -r * 1.15], [r * 0.5, -r * 1.05]], 2.2, O.iron, { smooth: true });
        circle(h, -r * 0.7, r * 0.02, r * 0.42, col.light, { shade: shade(col.light, -0.25), lw: 2 });
        circle(h, -r * 0.7, r * 0.02, r * 0.18, '#fffdf5', { outline: false, light: false, shade: false });
      },
    });
    folk(c, look, { ...idlePose(0), nearHand: [10, -20], farHand: [-4, -21], nearGrip: 0.7, farGrip: -0.3, eyes: 'happy', mouth: 'open', farBend: 1 });
  }, 0.78);
  // The log stand.
  beam(ctx, -44, -4, 44, -4, 6, O.bark, { grain: true });
  limb(ctx, [[-34, 0], [-22, -30]], 3.6, O.wood);
  limb(ctx, [[34, 0], [24, -24]], 3.6, O.wood);
  // The drums.
  drumBody(ctx, 26, -22, 26, 26, col);
  drumBody(ctx, -4, -10, 50, 36, col);
  cracks(ctx, hurt, [[-24, -42, 40, 30], [18, -44, 16, 20]], 101);
}

const specialArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 100, 124, (c) => warDrums(c, p)); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // Boom. Boom. Boom-boom. The rings go out from the big drum on the beat.
    const beat = loop(p.time, 1.6);
    for (const at0 of [0, 0.25, 0.5, 0.625]) {
      const u = (beat - at0 + 1) % 1;
      if (u < 0.22) {
        const r = 30 + u * 70, a = 1 - u / 0.22;
        ctx.globalAlpha = a * 0.8;
        ctx.beginPath();
        ctx.ellipse(-4, -46, r, r * 0.32, 0, Math.PI * 1.08, Math.PI * 1.92);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = p.color.light;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    if (p.hurt > 0.4) smoke(ctx, 20, -60, p.time, p.hurt);
  },
};

// The Rude Totem: three carved faces, one on another, each as rude as wood can be. The bottom one
// blows a raspberry, the middle one sticks its tongue out as far as it goes, and the top one
// pokes its tongue out of the side and wiggles its ears. A goblin at the foot is practising.
// When it has just done its thing, the tongues come out further and the goblin jumps for joy.

// A band round the pole in the player color, with a zigzag painted on in the light color.
function totemBand(ctx, y, w, h, col) {
  const build = (c) => rrectPath(c, -w / 2, y - h, w, h, 2.5);
  paint(ctx, build, col.main, { shade: col.dark, light: col.light, sd: 2.2, outline: false });
  clipped(ctx, build, (c) => {
    const pts = [];
    for (let i = 0; i <= 10; i++) pts.push([-w / 2 + (i * w) / 10, y - h / 2 + (i % 2 ? -h * 0.24 : h * 0.24)]);
    line(c, pts, col.light, 1.5);
  });
  paint(ctx, build, null);
}

// A carved tongue, hanging down from x, y: w wide and len long, turned by rot. lw is its outline.
const TONGUE = '#e8737a';
function carvedTongue(ctx, x, y, w, len, rot = 0, lw = 2) {
  at(ctx, x, y, rot, (c) => {
    paint(c, (cc) => roundPath(cc, [[-w / 2, 0, 1], [w / 2, 0, 1], [w / 2, len, w / 2], [-w / 2, len, w / 2]], 2), TONGUE, { light: false, sd: Math.min(1.4, w * 0.25), lw });
    if (lw >= 2) line(c, [[0, w * 0.3], [0, len - w * 0.55]], shade(TONGUE, -0.3), 1.1);
  });
}

// One of the top face's ears, pegged on at the side, wiggling by wig radians, painted inside in
// the player color. Drawn in live().
function totemEar(ctx, side, wig, col) {
  at(ctx, side * 13, -106, side * wig, (c) => {
    rpoly(c, [[0, -5.5], [side * 25, -11, 2.5], [side * 19, -1, 2], [0, 5.5]], 2.5, O.wood, { light: false, sd: 1.8 });
    rpoly(c, [[side * 4, -2.6], [side * 19.5, -8.4, 1.5], [side * 15.5, -2.6, 1.5], [side * 4, 2.2]], 1.5, col.main, { shade: col.dark, light: false, sd: 1, lw: 1.5 });
    circle(c, side * 1.5, 0, 2.2, O.darkwood, { lw: 1.6, light: false, sd: 0.7 });
  });
}

function rudeTotem(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  const active = (p.active || 0) > 0.25, more = active ? 7 : 0;
  // A mound of packed mud, a couple of rocks, and the pole behind the faces.
  ellipse(ctx, 0, 0, 34, 5, shade(O.mud, 0.15), { light: false, sd: 2 });
  rock(ctx, -27, -3, 4.5, O.stone, 3);
  rock(ctx, 26, -3, 3.8, shade(O.stone, -0.06), 7);
  rrect(ctx, -13, -118, 26, 116, 4, O.bark, { sd: 3 });

  // The bottom face: eyes screwed shut, cheeks puffed out, blowing a raspberry.
  rrect(ctx, -21, -41, 42, 38, 9, O.wood, { sd: 4, ld: 1.6 });
  for (const side of [-1, 1]) {
    line(ctx, [[side * 15, -35], [side * 8, -31.5], [side * 15, -28]], OUTLINE, 2.2);
    line(ctx, [[side * 16, -38], [side * 8, -37]], OUTLINE, 1.5);
    ellipse(ctx, side * 15.5, -20, 7.6, 6.4, shade(O.wood, 0.1), { sd: 1.8, ld: 1.2 });
    ellipse(ctx, side * 16, -19, 3.4, 2.1, alpha('#ff6f6f', 0.45), { outline: false, light: false, shade: false });
  }
  ellipse(ctx, 0, -19.5, 6.2, 4.2, shade(O.wood, -0.12), { light: false, sd: 1.2, lw: 2 });
  ellipse(ctx, 0, -19.5, 3.4, 1.5, O.mouth, { outline: false, light: false, shade: false });
  carvedTongue(ctx, 0, -19, 6.6, 8 + more * 0.5);
  line(ctx, [[-4, -6.5], [0, -5.5], [4, -6.5]], shade(O.wood, -0.35), 1.2, { smooth: true });
  // Pfffft.
  for (const side of [-1, 1]) {
    line(ctx, [[side * 7.5, -14], [side * 11, -11]], OUTLINE, 1.4);
    line(ctx, [[side * 9, -17], [side * 13.5, -15.5]], OUTLINE, 1.4);
    if (active) for (const [dx, dy] of [[14, -12], [17.5, -8], [12, -7]]) dot(ctx, side * dx, dy, 1.4, '#bfe6f2');
  }
  totemBand(ctx, -41, 50, 11, col);

  // The middle face: an orc, painted all over in the player color, cross-eyed, with the longest
  // tongue in the valley.
  rrect(ctx, -18, -85, 36, 33, 8, col.main, { shade: col.dark, light: col.light, sd: 3.5, ld: 1.6 });
  rrect(ctx, -17.5, -81, 35, 6, 3, col.dark, { light: false, sd: 1.4, lw: 2 });
  for (const side of [-1, 1]) {
    circle(ctx, side * 7.5, -70, 4.6, '#fffdf5', { lw: 1.8, light: false, shade: false });
    dot(ctx, side * 5.5, -69.5, 2.2, OUTLINE);
  }
  ellipse(ctx, 0, -63.5, 4.4, 3.5, col.light, { shade: col.main, sd: 1.2, lw: 2 });
  rrect(ctx, -12, -59.5, 24, 6.5, 3, O.mouth, { light: false, shade: false, lw: 2 });
  carvedTongue(ctx, 0, -56.5, 8.5, 21 + more);
  tusk(ctx, -9.5, -53.5, 7.5);
  tusk(ctx, 9.5, -53.5, 7.5);
  totemBand(ctx, -85, 42, 9, col);

  // The top face: eyebrows up, eyes on the enemy, tongue out of the corner of the mouth, and a
  // topknot with a bow on, like the Grunt's. The ears are pegged on in live(), so they wiggle.
  rrect(ctx, -15, -119, 30, 25, 10, O.wood, { sd: 3, ld: 1.4 });
  soft(ctx, [[-6, -116], [-5.5, -122.5], [0, -126], [5.5, -122.5], [6, -116]], O.hair, { sd: 1.4, ld: 0.8 });
  at(ctx, 0, -120, 0, (b) => {
    rpoly(b, [[0, 0], [-6.5, -3.6], [-6.5, 3.6]], 1.5, col.main, { shade: col.dark, light: col.light, sd: 1.2, lw: 2 });
    rpoly(b, [[0, 0], [6.5, -3.6], [6.5, 3.6]], 1.5, col.main, { shade: col.dark, light: col.light, sd: 1.2, lw: 2 });
    circle(b, 0, 0, 2, col.dark, { lw: 1.6, light: false, shade: false });
  });
  for (const side of [-1, 1]) {
    circle(ctx, side * 6, -107.5, 4.2, '#fffdf5', { lw: 1.8, light: false, shade: false });
    dot(ctx, side * 6 + 1.8, -108, 2, OUTLINE);
    line(ctx, [[side * 9.5, -114], [side * 6, -115.5], [side * 2.5, -114.5]], OUTLINE, 1.5, { smooth: true });
  }
  ellipse(ctx, 1, -100, 4.2, 2.6, O.mouth, { light: false, shade: false, lw: 1.8 });
  limb(ctx, [[3, -99.5], [8 + more * 0.3, -98], [12 + more * 0.6, -101]], 4.2, TONGUE, { smooth: true, lw: 2 });
  cracks(ctx, hurt, [[-18, -40, 36, 24], [-15, -82, 30, 22], [-11, -114, 22, 16]], 111);
}

// The goblin at the foot, tongue out at the totem. He is getting quite good. He is there from the
// first stake, practising on the scaffold, so he stands outside the part that rises.
function totemGoblin(ctx, p) {
  const col = p.color, active = (p.active || 0) > 0.25;
  at(ctx, -39, 0, 0, (c) => {
    // Hands clasped, ever so innocent, chin up, tongue out. When the totem goes, he jumps for joy.
    const pose = { ...idlePose(0), nearHand: [2.5, -1.5], farHand: [0, -1.5], eyes: active ? 'happy' : 'shut', mouth: 'open', brow: active ? -0.6 : 0.8, headTilt: -0.14, bob: active ? -6 : -0.4 };
    folk(c, goblinLook(col, {
      hat: (h, H) => { carvedTongue(h, H.r * 0.44, H.r * 0.6, H.r * 0.42, H.r * 0.62, 0, 1.3); beanie(col)(h, H); },
    }), pose);
  }, 0.86);
}

const special2Art = {
  w: 120, h: 140,
  draw(ctx, p) {
    rising(ctx, p, 64, 124, (c) => rudeTotem(c, p), special2Art);
    totemGoblin(ctx, p);
  },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    // Wiggle, wiggle. Both ears flap together, quick, then rest a moment, then go again.
    const u = loop(p.time, 1.8);
    const wig = u < 0.6 ? Math.sin(u / 0.6 * TAU * 3) * 0.3 : 0;
    totemEar(ctx, -1, wig, p.color);
    totemEar(ctx, 1, wig, p.color);
    if (p.hurt > 0.4) smoke(ctx, 6, -62, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Money and crest
// ---------------------------------------------------------------------------------------------------

// A Tooth: a big molar with a gold filling. Somebody's. Do not ask.
function currency(ctx, size) {
  const s = size * 0.46;
  molar(ctx, 0, s * 0.05, s, O.tusk, Math.max(1.2, size * 0.055));
  if (size >= 20) {
    ellipse(ctx, s * 0.25, -s * 0.42, s * 0.2, s * 0.13, GOLD, { lw: Math.max(0.8, size * 0.025), light: false, shade: false });
    sparkle(ctx, -s * 0.4, -s * 0.5, s * 0.24, '#ffffff');
  }
}

// A round hide shield with a grinning orc on it. Friendly. Mostly.
function crest(ctx, size) {
  const s = size / 2;
  const lw = Math.max(1.2, size * 0.045);
  circle(ctx, 0, 0, s * 0.92, O.leather, { lw, sd: s * 0.12, ld: s * 0.06 });
  circle(ctx, 0, 0, s * 0.74, O.skin, { lw: Math.max(0.8, size * 0.025), sd: s * 0.12, ld: s * 0.05 });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; dot(ctx, Math.cos(a) * s * 0.83, Math.sin(a) * s * 0.83, Math.max(0.6, s * 0.045), O.bone); }
  if (size < 20) {
    tuskPair(ctx, s, lw);
    return;
  }
  // The face, straight on: ears out over the rim, two eyes under level brows, a wide nose, a
  // grin, and two tusks. He is pleased to see you.
  for (const side of [-1, 1]) {
    rpoly(ctx, [[side * s * 0.62, -s * 0.22], [side * s * 1.0, -s * 0.5, s * 0.04], [side * s * 0.66, s * 0.08]], s * 0.06, O.skin, { lw: Math.max(1, size * 0.03), light: false, sd: s * 0.06 });
    dot(ctx, side * s * 0.24, -s * 0.16, s * 0.085, OUTLINE);
    dot(ctx, side * s * 0.24 - s * 0.03, -s * 0.19, s * 0.03, '#ffffff');
    line(ctx, [[side * s * 0.38, -s * 0.36], [side * s * 0.12, -s * 0.33]], OUTLINE, Math.max(1, size * 0.03));
  }
  ellipse(ctx, 0, s * 0.06, s * 0.16, s * 0.11, shade(O.skin, -0.1), { lw: Math.max(0.8, size * 0.02), light: false, shade: false });
  line(ctx, [[-s * 0.4, s * 0.24], [0, s * 0.4], [s * 0.4, s * 0.24]], OUTLINE, Math.max(1, size * 0.03), { smooth: true });
  tuskPair(ctx, s, lw);
}

function tuskPair(ctx, s, lw) {
  for (const side of [-1, 1]) {
    rpoly(ctx, [[side * s * 0.36, s * 0.36], [side * s * 0.16, s * 0.38], [side * s * 0.3, s * 0.02, s * 0.03]], s * 0.04, O.tusk, { lw: Math.max(1, lw * 0.7), light: false, shade: false });
  }
}

// The Flinger's goblin in flight, for whoever draws projectiles: a goblin in a helmet in the
// player color, arms up, having the time of his life. Centered on 0, 0 and about size across.
// color is { main, dark, light }. spin is radians, if you want him to tumble.
export function flungGoblin(ctx, color, size = 18, spin = 0) {
  const col = color && color.main ? color : { main: '#a39b90', dark: '#6f685f', light: '#d8d2c8' };
  at(ctx, 0, 0, spin, (c) => helmetGoblin(c, col, 1.5), size / 26);
}

export default {
  faction: 'orcs',
  units: {
    conscript: grunt, archer: rockLobber, veteran: bruiser, mage: shaman, cavalry: hogRider, ram: bigLog, catapult: flinger,
    berserker, goblinstack: goblinStack, ogre, goblin,
  },
  buildings: {
    keep: keepArt, barracks: barracksArt, tower: towerArt, mine: mineArt, special: specialArt, special2: special2Art,
    wall: wallGate('wood'),
  },
  currency,
  crest,
};
