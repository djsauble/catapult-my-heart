// Men: the reference faction. Heraldic blue-grey steel, honest wood, and cloth in the player color.
// Steady, and good at everything a little. Other artists: copy from here. Each unit is a look
// (colors, hats, held things) plus three poses (idle, walk, attack) fed to the folk rig.

import {
  OUTLINE, TAU, clamp, lerp, ease, easeIn, wave, strike, loop, hash, shade, alpha, at, clipped,
  paint, rrect, ellipse, circle, poly, rpoly, soft, limb, line, beam, dot, flag, banner, pole,
  sparkle, motif, roundPath, rrectPath, ellipsePath, smoothPath, eyes, mouth, star, head as face,
} from '../draw.js';
import {
  SKIN, HAIR, WOOD, DARKWOOD, ROPE, GOLD, LINEN, folk, along, idlePose, walkPose, thrustPose,
  chopPose, bowPose, bow, arrow, bowstring, beast, beastPose, saddleCloth, wheel, rock, log,
  catapultArm, stones, crenels, cone, gable, door, window, flagpole, rising, cracks, smoke, wallGate,
} from './shared.js';

// The Men palette.
const M = {
  steel: '#a9b7c6', steelDark: '#7f8c9c', iron: '#6f7b88',
  wood: WOOD, darkwood: DARKWOOD, pale: '#c99a5e',
  linen: LINEN, leather: '#8a5a34', rope: ROPE,
  stone: '#b9bec4', stoneDark: '#959ba3', slate: '#6d7480',
  trousers: '#6f6253', boots: '#5a3a24', felt: '#7a5236',
  gold: GOLD, plaster: '#f1e6cc',
};

// ---------------------------------------------------------------------------------------------------
// Hats, hair, and held things
// ---------------------------------------------------------------------------------------------------

// A cooking pot, upside down, handle and all. The Militia's pride.
function potHelmet(c, H) {
  const r = H.r;
  limb(c, [[-r * 0.75, -r * 0.62], [-r * 1.7, -r * 0.95]], 2.8, M.iron);
  circle(c, -r * 1.72, -r * 0.96, 1.8, M.iron, { lw: 1.8, light: false });
  const pot = (cc) => roundPath(cc, [[-r * 1.02, -r * 0.3, 2], [-r * 0.94, -r * 1.32, 4], [r * 0.94, -r * 1.32, 4], [r * 1.02, -r * 0.3, 2]]);
  paint(c, pot, M.iron, { sd: 2.6, ld: 1.8 });
  // The rim, and a dent from last Tuesday.
  rrect(c, -r * 1.14, -r * 0.46, r * 2.28, r * 0.3, 2, shade(M.iron, -0.08), { light: false, sd: 1.2 });
  line(c, [[r * 0.25, -r * 1.0], [r * 0.42, -r * 0.82]], shade(M.iron, -0.35), 1.2);
}

// A felt cap with a long feather. The Bowman's.
function featherCap(color) {
  return (c, H) => {
    const r = H.r;
    limb(c, [[-r * 0.5, -r * 0.95], [-r * 1.3, -r * 1.9], [-r * 2.0, -r * 2.1]], 3.2, color.main, { smooth: true, light: true });
    const cap = (cc) => { cc.moveTo(-r * 1.05, -r * 0.3); cc.quadraticCurveTo(-r * 0.9, -r * 1.35, r * 0.2, -r * 1.25); cc.quadraticCurveTo(r * 1.2, -r * 1.05, r * 1.45, -r * 0.55); cc.quadraticCurveTo(r * 0.3, -r * 0.55, -r * 1.05, -r * 0.3); cc.closePath(); };
    paint(c, cap, M.felt, { sd: 2.4 });
    line(c, [[-r * 0.95, -r * 0.42], [r * 1.3, -r * 0.6]], shade(M.felt, -0.35), 1.2);
  };
}

// A morion: steel, a tall comb on top, and a boat-shaped brim. Very Pikeman.
function morion(c, H) {
  const r = H.r;
  const comb = (cc) => { cc.moveTo(-r * 0.7, -r * 0.95); cc.quadraticCurveTo(-r * 0.55, -r * 2.15, r * 0.2, -r * 2.05); cc.quadraticCurveTo(r * 0.75, -r * 1.7, r * 0.7, -r * 0.95); cc.closePath(); };
  paint(c, comb, M.steel, { sd: 2, ld: 1.4 });
  ellipse(c, 0, -r * 0.72, r * 0.98, r * 0.74, M.steel, { sd: 2.6, ld: 1.8 });
  const brim = (cc) => { cc.moveTo(-r * 1.55, -r * 0.72); cc.quadraticCurveTo(-r * 1.0, -r * 0.22, 0, -r * 0.26); cc.quadraticCurveTo(r * 1.1, -r * 0.22, r * 1.6, -r * 0.75); cc.quadraticCurveTo(r * 1.0, -r * 0.5, 0, -r * 0.52); cc.quadraticCurveTo(-r * 1.0, -r * 0.5, -r * 1.55, -r * 0.72); cc.closePath(); };
  paint(c, brim, M.steel, { sd: 1.4, ld: 1 });
  dot(c, -r * 0.55, -r * 0.62, 0.9, shade(M.steel, -0.4));
  dot(c, r * 0.55, -r * 0.62, 0.9, shade(M.steel, -0.4));
}

// A mustache that means business.
function mustache(c, H) {
  const r = H.r;
  soft(c, [[r * 0.45, r * 0.28], [r * 0.95, r * 0.22], [r * 1.25, r * 0.05], [r * 1.2, r * 0.38], [r * 0.8, r * 0.48], [r * 0.4, r * 0.48], [r * 0.05, r * 0.4], [r * 0.1, r * 0.12]], H.L.hair, { sd: 1.2, ld: 0.8, lw: 1.8 });
}

// A floppy velvet cap with a feather that is mostly for show. The Bard's.
function bardCap(color) {
  return (c, H) => {
    const r = H.r;
    limb(c, [[-r * 0.2, -r * 1.1], [-r * 1.2, -r * 1.75], [-r * 2.1, -r * 1.35]], 2.8, '#fff4d6', { smooth: true, light: false });
    ellipse(c, -r * 0.2, -r * 0.95, r * 1.35, r * 0.55, color.main, { rot: -0.18, shade: color.dark, sd: 2.4 });
    rrect(c, -r * 1.0, -r * 0.62, r * 1.95, r * 0.28, 2, shade(color.main, -0.3), { light: false, sd: 1 });
  };
}

// A kettle hat: steel with a wide brim. The Horseman's.
function kettleHat(c, H) {
  const r = H.r;
  ellipse(c, 0, -r * 0.62, r * 0.92, r * 0.78, M.steel, { sd: 2.4, ld: 1.8 });
  ellipse(c, 0, -r * 0.42, r * 1.45, r * 0.28, shade(M.steel, -0.05), { sd: 1.2, ld: 0.9 });
  limb(c, [[0, -r * 1.36], [0, -r * 1.6]], 2, M.steel);
}

// A great helm with a plume taller than common sense. The Knight's.
function greatHelm(color) {
  return (c, H) => {
    const r = H.r;
    // The plume, behind the helm, bobbing a little with the head.
    soft(c, [[-r * 0.1, -r * 0.9], [-r * 0.8, -r * 1.7], [-r * 1.1, -r * 2.7], [-r * 0.2, -r * 3.0], [r * 0.6, -r * 2.5], [r * 0.6, -r * 1.6], [r * 0.4, -r * 0.9]], color.main, { shade: color.dark, light: color.light, sd: 3 });
    line(c, [[0, -r * 1.0], [-r * 0.4, -r * 2.2], [-r * 0.5, -r * 2.7]], color.dark, 1.2, { smooth: true });
    const helm = (cc) => roundPath(cc, [[-r * 1.02, r * 0.95, 3], [-r * 1.08, -r * 0.7, 6], [-r * 0.3, -r * 1.12, 5], [r * 1.0, -r * 0.95, 5], [r * 1.12, r * 0.95, 3]]);
    paint(c, helm, M.steel, { sd: 3, ld: 2 });
    // The eye slit, a breathing grille, and a ridge down the middle.
    rrect(c, -r * 0.05, -r * 0.18, r * 1.2, r * 0.22, 1, OUTLINE, { outline: false, shade: false, light: false });
    for (let i = 0; i < 3; i++) dot(c, r * 0.55 + i * 2.4, r * 0.42, 0.8, OUTLINE);
    line(c, [[r * 0.25, -r * 1.05], [r * 0.25, r * 0.9]], shade(M.steel, -0.3), 1.1);
  };
}

// A pitchfork, in grip space: up the shaft is -y, the hand is at 0. Borrowed from a farm.
function pitchfork(c) {
  limb(c, [[0, 15], [0, -27]], 2.7, '#c08a50', { light: true });
  limb(c, [[-5.5, -41], [-5.5, -31], [0, -27.5], [5.5, -31], [5.5, -41]], 2, M.iron, { smooth: true });
  limb(c, [[0, -27.5], [0, -43]], 2, M.iron);
}

// A pike, much longer than the Pikeman. The hand holds it near the butt end.
function pike(color) {
  return (c) => {
    limb(c, [[0, 17], [0, -50]], 2.8, '#b98249', { light: true });
    // A tassel in the player color, so you know whose pike it is.
    soft(c, [[-1, -49], [3.5, -47], [4.2, -41], [1.5, -43], [-1, -40], [-3.5, -42], [-3, -47]], color.main, { shade: color.dark, sd: 1.6, lw: 1.8 });
    rpoly(c, [[0, -64, 1], [3.8, -55], [1.6, -49], [-1.6, -49], [-3.8, -55]], 1.5, M.steel, { sd: 1.6, ld: 1 });
  };
}

// A curved sword. Shiny, so it shows against the horse.
function sabre(c) {
  limb(c, [[0, 4], [0, -2]], 2.8, M.leather);
  limb(c, [[-4, -2.6], [4, -2.6]], 2.2, GOLD);
  paint(c, (cc) => { cc.moveTo(-1.8, -3); cc.quadraticCurveTo(-1.8, -20, 6, -31); cc.quadraticCurveTo(3.2, -19, 2.2, -3); cc.closePath(); }, '#e8eef4', { sd: 1.2, ld: 0.8, lw: 2.2 });
}

// A jousting lance: barber-pole stripes in the player color, a guard, and a pennant.
function lance(color, phase) {
  return (c) => {
    const build = (cc) => { cc.moveTo(-2.4, 16); cc.lineTo(2.4, 16); cc.lineTo(1.2, -50); cc.lineTo(0, -56); cc.lineTo(-1.2, -50); cc.closePath(); };
    paint(c, build, '#f6efe0', { shade: false, light: false });
    clipped(c, build, (cc) => { cc.fillStyle = color.main; for (let y = 16; y > -56; y -= 9) { cc.beginPath(); cc.moveTo(-3, y); cc.lineTo(3, y - 3); cc.lineTo(3, y - 7.5); cc.lineTo(-3, y - 4.5); cc.closePath(); cc.fill(); } });
    paint(c, build, null, { lw: 2 });
    flag(c, 1.5, -46, 13, 7, color.main, phase, { shape: 'swallowtail', dark: color.dark, light: color.light, amp: 1.6 });
    at(c, 0, -2, 0, (cc) => poly(cc, [[-5, 3], [5, 3], [1.8, -7], [-1.8, -7]], M.steel, { sd: 1.4, lw: 2 }));
  };
}

// The lute, held across the body. Body space: the bowl sits at the belly, the neck reaches
// forward and up, clear of the face.
function lute(c) {
  at(c, 2, -3.5, 1.0, (cc) => {
    limb(cc, [[0, -7], [0, -24]], 3.8, M.darkwood);
    rpoly(cc, [[-2, -24], [2, -24], [5.5, -29], [2.5, -30.5]], 1, M.darkwood, { lw: 2, light: false });
    for (let i = 0; i < 3; i++) dot(cc, 1 + i * 1.3, -25.5 - i * 1.6, 0.9, '#f6efe0');
    const bowl = (b) => { b.moveTo(0, -9.5); b.bezierCurveTo(9, -8.5, 10, 7, 0, 10); b.bezierCurveTo(-10, 7, -9, -8.5, 0, -9.5); b.closePath(); };
    paint(cc, bowl, '#e0a257', { shade: '#b0712f', light: '#f6c98a', sd: 2.6 });
    circle(cc, 0, -1.5, 2.6, '#3b2a20', { lw: 1.4, light: false, shade: false });
    rrect(cc, -3, 5, 6, 1.8, 0.6, M.darkwood, { lw: 1, light: false, shade: false });
    line(cc, [[-0.9, 5.6], [-0.7, -24]], '#fff4d6', 0.55, { raw: true });
    line(cc, [[0.9, 5.6], [0.7, -24]], '#fff4d6', 0.55, { raw: true });
  });
}

// A note, for when the Bard is really going for it.
function note(c, x, y, s = 1, color = OUTLINE) {
  at(c, x, y, 0.15, (cc) => {
    ellipse(cc, 0, 0, 2.6 * s, 2 * s, color, { outline: false, light: false, shade: false, rot: -0.4 });
    line(cc, [[2.2 * s, -0.5 * s], [2.2 * s, -9 * s], [5.5 * s, -6.5 * s]], color, 1.4 * s);
  });
}

// A quiver on the back, in body space, with three fletchings showing over the shoulder.
function quiver(c) {
  at(c, -6, -7, -0.35, (cc) => {
    for (let i = 0; i < 3; i++) {
      const x = -2 + i * 2.2;
      limb(cc, [[x, -8], [x, -16]], 1.3, '#d9b27c', { lw: 1.2 });
      poly(cc, [[x, -14], [x + 2.4, -17], [x + 2.4, -21], [x, -18.5], [x - 2.4, -21], [x - 2.4, -17]], i === 1 ? '#f1ede4' : '#e0453a', { lw: 1.3, light: false, shade: false });
    }
    rrect(cc, -4.5, -10, 9, 18, 3, M.leather, { sd: 2 });
    line(cc, [[-4.5, -6], [4.5, -6]], shade(M.leather, -0.35), 1.2);
  });
}

// Curly-toed shoes for the Bard. He insists.
function curlyShoe(color) {
  return (c, x, y, near) => {
    const fill = near ? color : shade(color, -0.14);
    paint(c, (cc) => { cc.moveTo(x - 3, y); cc.lineTo(x - 2.6, y - 4); cc.quadraticCurveTo(x + 3, y - 4.6, x + 5.5, y - 2.5); cc.quadraticCurveTo(x + 8, y - 2.6, x + 7.8, y - 5); cc.quadraticCurveTo(x + 9.5, y + 0.5, x + 4, y + 0.3); cc.closePath(); }, fill, { sd: 1.2, ld: 0.8, lw: 2 });
  };
}

// The Veteran's whiskers: a grey fringe round the back of his head, two bushy brows, and a big
// grey mustache with its ends waxed up every morning. All in head space. Grey, not ivory, and
// kept short of the nose's reach: a long pale curl on a dark face reads as a tusk.
const WHISKER = '#c9c4bd';

function veteranFringe(c, H) {
  const r = H.r;
  soft(c, [[-r * 0.8, -r * 0.42], [-r * 1.08, -r * 0.12], [-r * 1.06, r * 0.3], [-r * 0.8, r * 0.58], [-r * 0.84, r * 0.12]], HAIR.grey, { shade: shade(HAIR.grey, -0.2), sd: 1, light: false, lw: 1.6 });
}

function veteranWhiskers(c, H) {
  const r = H.r, b = H.P.brow || 0;
  // Bushy brows that dip toward the nose when he means it.
  limb(c, [[-r * 0.06, -r * 0.24], [r * 0.14, -r * 0.37], [r * 0.36, -r * 0.33 + b * 1.2]], 2.4, WHISKER, { smooth: true, lw: 1.3 });
  limb(c, [[r * 0.58, -r * 0.35 + b * 1.2], [r * 0.76, -r * 0.4], [r * 0.92, -r * 0.3]], 2, WHISKER, { smooth: true, lw: 1.3 });
  const tache = (cc) => {
    cc.moveTo(r * 0.7, r * 0.2);
    cc.quadraticCurveTo(r * 1.0, r * 0.14, r * 1.16, r * 0.14);
    cc.quadraticCurveTo(r * 1.3, r * 0.12, r * 1.3, -r * 0.02);
    cc.quadraticCurveTo(r * 1.5, r * 0.22, r * 1.3, r * 0.44);
    cc.quadraticCurveTo(r * 1.04, r * 0.66, r * 0.72, r * 0.54);
    cc.quadraticCurveTo(r * 0.4, r * 0.68, r * 0.14, r * 0.5);
    cc.quadraticCurveTo(-r * 0.04, r * 0.34, r * 0.08, r * 0.14);
    cc.quadraticCurveTo(r * 0.2, r * 0.26, r * 0.4, r * 0.24);
    cc.quadraticCurveTo(r * 0.56, r * 0.18, r * 0.7, r * 0.2);
    cc.closePath();
  };
  paint(c, tache, WHISKER, { shade: shade(WHISKER, -0.2), light: '#e8e5e0', sd: 1.4, ld: 0.8, lw: 1.8 });
  // A few combed strands, so it reads as hair.
  line(c, [[r * 0.5, r * 0.32], [r * 0.62, r * 0.48]], shade(WHISKER, -0.3), 0.9);
  line(c, [[r * 0.92, r * 0.28], [r * 1.0, r * 0.46]], shade(WHISKER, -0.3), 0.9);
}

// An old campaigner's hat: a bicorne in the player color, worn fore and aft, with a gold edge
// and a gold loop. Nobody else in the army has a hat this grand, and he has had it longest.
// No round cockade: a white disc with a dot on a hat this close to the face reads as an eye.
function bicorne(col) {
  return (c, H) => {
    const r = H.r;
    const top = (cc) => {
      cc.moveTo(-r * 1.68, -r * 0.5);
      cc.bezierCurveTo(-r * 1.2, -r * 0.9, -r * 0.95, -r * 1.8, r * 0.02, -r * 1.78);
      cc.bezierCurveTo(r * 0.95, -r * 1.76, r * 1.2, -r * 0.9, r * 1.7, -r * 0.52);
    };
    const hat = (cc) => {
      top(cc);
      cc.quadraticCurveTo(r * 0.8, -r * 0.92, 0, -r * 0.88);
      cc.quadraticCurveTo(-r * 0.8, -r * 0.9, -r * 1.68, -r * 0.5);
      cc.closePath();
    };
    paint(c, hat, col.main, { shade: col.dark, light: col.light, sd: 3, ld: 1.6 });
    // The gold edge, just inside the top.
    clipped(c, hat, (cc) => { cc.beginPath(); top(cc); cc.lineWidth = 4.4; cc.strokeStyle = GOLD; cc.stroke(); });
    paint(c, hat, null);
    // The gold loop down the front, and its button.
    limb(c, [[r * 0.42, -r * 1.62], [r * 0.5, -r * 1.0]], 1.6, GOLD, { lw: 1.2 });
    circle(c, r * 0.5, -r * 1.02, r * 0.16, GOLD, { lw: 1.2, light: false, sd: 0.6 });
  };
}

// A sword's hilt, in grip space: the hand is at 0, the blade would go up (-y).
function hilt(c) {
  limb(c, [[0, 5.5], [0, -2]], 2.8, M.leather);
  circle(c, 0, 6.8, 2.1, GOLD, { lw: 1.6, light: false, sd: 0.8 });
  limb(c, [[-4.8, -2.6], [4.8, -2.6]], 2.4, GOLD);
}

// The Veteran's arming sword. Old, straight, and polished till it twinkles.
function longsword(c) {
  const blade = (cc) => { cc.moveTo(-2.1, -3.4); cc.lineTo(-2.1, -27); cc.lineTo(0, -31.5); cc.lineTo(2.1, -27); cc.lineTo(2.1, -3.4); cc.closePath(); };
  paint(c, blade, '#eef3f8', { sd: 1.2, ld: 0.8, lw: 2.2 });
  line(c, [[0, -5.5], [0, -25]], shade(M.steel, -0.2), 1);
  hilt(c);
  sparkle(c, 3.6, -27, 3.4, '#ffffff');
}

// A medal on a ribbon in the player color. The only one he has, and he keeps it shining.
function medal(c, x, y, col) {
  poly(c, [[x - 2.8, y - 5.5], [x + 2.8, y - 5.5], [x + 1.8, y - 0.6], [x - 1.8, y - 0.6]], col.main, { lw: 1.4, light: false, shade: col.dark, sd: 0.8 });
  circle(c, x, y + 1.6, 3.1, GOLD, { lw: 1.6, sd: 1, ld: 0.8, shade: '#c98d12', light: '#ffe9a0' });
  star(c, x, y + 1.6, 1.6, '#ffe9a0', { outline: false, light: false, shade: false });
}

// A hanky for polishing the medal, in grip space: bunched in the fist, one corner hanging down.
function hanky(c) {
  poly(c, [[-0.6, -1], [3.2, 1.2], [1.4, 6.8], [-1.6, 2.6]], '#fffdf5', { lw: 1.4, light: false, sd: 1 });
  soft(c, [[-3, -5], [0.6, -7.2], [3.4, -4.6], [2.4, -0.6], [-0.8, 0.4], [-3.4, -2]], '#fffdf5', { lw: 1.5, light: false, sd: 1 });
  line(c, [[-1.4, -4.6], [1.2, -2.2]], '#d8d2c6', 0.9);
}

// A pointed hat with stars, three sizes too big, with a tip that has given up. The Wizard's.
// pop lifts it off his head (it jumps when a spell works), tilt tips it back.
function wizardHat(col, pop = 0, tilt = 0) {
  return (c, H) => {
    const r = H.r;
    at(c, 0, -pop, tilt, (h) => {
      ellipse(h, 0, -r * 0.48, r * 1.78, r * 0.36, col.dark, { shade: shade(col.dark, -0.3), light: col.main, sd: 1.8, ld: 1 });
      const cone = (cc) => {
        cc.moveTo(-r * 1.08, -r * 0.55);
        cc.quadraticCurveTo(-r * 0.62, -r * 1.65, -r * 0.34, -r * 2.5);
        cc.quadraticCurveTo(-r * 0.5, -r * 2.92, -r * 1.25, -r * 2.9);
        cc.lineTo(-r * 1.7, -r * 2.78);
        cc.quadraticCurveTo(-r * 0.62, -r * 3.62, r * 0.12, -r * 2.78);
        cc.quadraticCurveTo(r * 0.56, -r * 1.7, r * 1.08, -r * 0.55);
        cc.quadraticCurveTo(0, -r * 0.3, -r * 1.08, -r * 0.55);
        cc.closePath();
      };
      paint(h, cone, col.dark, { shade: shade(col.dark, -0.3), light: col.main, sd: 3, ld: 1.6 });
      clipped(h, cone, (cc) => { cc.fillStyle = GOLD; cc.fillRect(-r * 2, -r * 0.98, r * 4, r * 0.3); });
      paint(h, cone, null);
      star(h, -r * 0.16, -r * 1.5, r * 0.36, GOLD, { lw: 1.2, light: false, sd: 0.8 });
      star(h, r * 0.5, -r * 1.16, r * 0.2, GOLD, { outline: false, light: false, shade: false, rot: 0.3 });
      star(h, -r * 0.48, -r * 2.28, r * 0.2, GOLD, { outline: false, light: false, shade: false, rot: -0.2 });
      circle(h, -r * 1.72, -r * 2.76, 2.4, GOLD, { lw: 1.6, sd: 0.8 });
    });
  };
}

// A wand with a star on the end, in grip space. It came with the hat.
function wand(c) {
  limb(c, [[0, 3], [0, -13]], 2, M.darkwood, { lw: 2 });
  star(c, 0, -16.5, 4.6, GOLD, { lw: 1.6, sd: 1, light: '#ffe9a0' });
}

// A spellbook with far too many bookmarks: one for every spell he means to try, and one for lunch.
// Held on its side, page edge to the back, so the bookmarks fan out behind him.
function spellbook(c, x, y, rot) {
  const marks = ['#e0453a', '#f2c230', '#5fb04a', '#ff7ab8', '#4aa3e0', '#fffdf5', '#b06ad8'];
  at(c, x, y, rot, (b) => {
    for (let i = 0; i < 7; i++) {
      const by = -6 + i * 2, len = 4 + hash(i + 4) * 4.5, a = (hash(i + 11) - 0.5) * 0.5 - 0.15;
      at(b, -5, by, a, (m) => rrect(m, -len, -1, len + 2, 2.1, 0.6, marks[i], { lw: 1.1, light: false, shade: false }));
    }
    limb(b, [[1, 7], [2.5, 11.5]], 1.4, marks[0], { lw: 1 });
    limb(b, [[-2, 7], [-3.5, 12]], 1.4, marks[3], { lw: 1 });
    rrect(b, -6, -7.5, 12, 15, 1.6, M.leather, { sd: 2, ld: 1 });
    rrect(b, -6.4, -6.2, 2.4, 12.4, 0.6, LINEN, { lw: 1.3, light: false, shade: false });
    star(b, 1, 0, 3, GOLD, { lw: 1.2, light: false, shade: false });
  });
}

// ---------------------------------------------------------------------------------------------------
// Looks: one function per unit, from the player color.
// ---------------------------------------------------------------------------------------------------

const tunicOf = (col) => ({ tunic: col.main, tunicShade: col.dark, tunicLight: col.light });

function militiaLook(col) {
  return {
    ...tunicOf(col), skin: SKIN.peach, hair: HAIR.ginger, trousers: '#7d6c58', boots: '#6a4a2e',
    belt: M.rope, buckle: null, trim: shade(col.main, -0.3),
    hairBack: (c, H) => soft(c, [[-H.r * 0.5, -H.r * 0.4], [-H.r * 1.15, -H.r * 0.1], [-H.r * 0.95, H.r * 0.45], [-H.r * 0.5, H.r * 0.2]], HAIR.ginger, { lw: 2 }),
    hat: potHelmet, nearItem: pitchfork,
  };
}

function bowmanLook(col) {
  return {
    ...tunicOf(col), skin: SKIN.tan, hair: HAIR.black, trousers: '#5f5a4a', boots: M.leather,
    belt: M.leather, trim: col.light,
    back: quiver, hat: featherCap(col),
    hairBack: (c, H) => soft(c, [[-H.r * 0.4, -H.r * 0.5], [-H.r * 1.1, -H.r * 0.2], [-H.r * 1.0, H.r * 0.35], [-H.r * 0.4, H.r * 0.1]], HAIR.black, { lw: 2 }),
  };
}

function pikemanLook(col) {
  return {
    ...tunicOf(col), skin: SKIN.pale, hair: HAIR.brown, trousers: col.dark, boots: M.boots,
    pattern: { kind: 'stripes', color: col.light, size: 2.6 }, belt: M.leather,
    hat: morion, beard: mustache, nearItem: pike(col),
    overBody: (c, J) => {
      const h = J.L.bodyH, w = J.L.bodyW;
      // A breastplate, rounded like a soup tureen.
      const plate = (cc) => roundPath(cc, [[-w * 0.38, -h + 0.5], [w * 0.4, -h + 0.5], [w * 0.5, -h * 0.5], [w * 0.1, -h * 0.34], [-w * 0.42, -h * 0.42]], 4);
      paint(c, plate, M.steel, { sd: 2.4, ld: 1.6 });
      line(c, [[w * 0.12, -h + 1.5], [w * 0.2, -h * 0.42]], shade(M.steel, -0.3), 1.1);
    },
  };
}

function bardLook(col) {
  return {
    tunic: col.light, tunicShade: shade(col.light, -0.2), pattern: { kind: 'diamonds', color: col.main, size: 5 },
    sleeve: col.main, skin: SKIN.brown, hair: HAIR.black, trousers: '#efe2c4', belt: M.leather, trim: col.dark, armLen: 14,
    boot: curlyShoe('#8a3b2e'), hat: bardCap(col),
    hairBack: (c, H) => { for (let i = 0; i < 3; i++) circle(c, -H.r * (0.6 + i * 0.12), -H.r * 0.1 + i * 3.2, 2.8, HAIR.black, { lw: 1.8, light: false }); },
  };
}

const SCABBARD = -2.15;   // the Veteran's scabbard: back and down from the hip

// The Veteran: broad and grand. A bicorne, cape, and sleeves in the player color, a dented
// breastplate, a medal, and a sword at his hip (in his hand when it counts).
function veteranLook(col, drawn) {
  return {
    ...tunicOf(col), skin: SKIN.brown, hair: HAIR.grey, trousers: M.trousers, boots: M.boots,
    bodyW: 19.5, bodyH: 17.5, legW: 5.8, armW: 5.6, armLen: 13.5,
    belt: M.leather, trim: col.dark,
    hairFront: veteranFringe, beard: veteranWhiskers, hat: bicorne(col),
    back: (c, J) => {
      const h = J.L.bodyH, w = J.L.bodyW, sw = J.P._cape || 0;
      const cape = (cc) => roundPath(cc, [[w * 0.1, -h + 1.5], [-w * 0.42, -h + 2], [-w * 0.58 - 5 + sw, 7.5], [-w * 0.1 + sw * 0.4, 8.5]], 3);
      paint(c, cape, col.main, { shade: col.dark, light: col.light, sd: 3 });
      line(c, [[-w * 0.28, -h + 5], [-w * 0.46 - 2 + sw * 0.8, 6.5]], col.dark, 1.3);
      // The scabbard, slung back from the far hip. Only its end shows past him.
      at(c, w * 0.3, -h * 0.36, SCABBARD + (J.P._scab || 0), (cc) => {
        limb(cc, [[0, -3.6], [0, -24]], 3.6, '#5a3a24');
        limb(cc, [[0, -22.5], [0, -25.5]], 3.8, GOLD, { lw: 1.6 });
      });
    },
    overBody: (c, J) => {
      const h = J.L.bodyH, w = J.L.bodyW;
      // The breastplate. The dent is from the Battle of the Big Puddle, and he will tell you about it.
      const plate = (cc) => roundPath(cc, [[-w * 0.4, -h + 0.5], [w * 0.42, -h + 0.5], [w * 0.56, -h * 0.42], [w * 0.12, -h * 0.2], [-w * 0.46, -h * 0.3]], 4);
      paint(c, plate, M.steel, { sd: 2.6, ld: 1.6 });
      clipped(c, plate, (cc) => {
        // A dent goes in, so it is dark up top and catches the light below.
        ellipse(cc, w * 0.2, -h * 0.52, 3, 2.2, shade(M.steel, -0.28), { outline: false, light: false, shade: false, rot: 0.3 });
        line(cc, [[w * 0.2 - 1.6, -h * 0.52 + 1.6], [w * 0.2 + 2.4, -h * 0.52 + 1]], '#f4f8fb', 1.2);
      });
      line(c, [[w * 0.06, -h + 2], [w * 0.14, -h * 0.3]], shade(M.steel, -0.3), 1.1);
      medal(c, -w * 0.24, -h + 5, col);
      // The hilt, at his hip, when the sword is home.
      if (!drawn) at(c, w * 0.3, -h * 0.36, SCABBARD + (J.P._scab || 0), (cc) => { rrect(cc, -2.6, -5.4, 5.2, 2.6, 0.8, GOLD, { lw: 1.4, light: false, shade: false }); hilt(cc); });
    },
  };
}
// The Wizard: still learning. A robe in the player color, a hat in its darkest shade, a wand,
// and a spellbook hugged to his chest.
function wizardLook(col) {
  return {
    ...tunicOf(col), skin: SKIN.pale, hair: HAIR.blond, boots: '#5f3a6e',
    bodyW: 15.5, bodyH: 16, legW: 4.6, armW: 4.6, armLen: 12.5,
    hairBack: (c, H) => soft(c, [[-H.r * 0.3, -H.r * 0.6], [-H.r * 1.2, -H.r * 0.4], [-H.r * 1.25, H.r * 0.25], [-H.r * 0.95, H.r * 0.15], [-H.r * 0.9, H.r * 0.55], [-H.r * 0.45, H.r * 0.2]], HAIR.blond, { lw: 2, sd: 1.2 }),
    body: (c, J) => {
      const h = J.L.bodyH, w = J.L.bodyW, sw = J.P._sway || 0, hem = 8;
      const robe = (cc) => roundPath(cc, [[-w * 0.38, -h], [w * 0.4, -h], [w * 0.64 + sw, hem], [-w * 0.62 + sw, hem]], 4);
      paint(c, robe, col.main, { shade: col.dark, light: col.light, outline: false });
      clipped(c, robe, (cc) => {
        cc.fillStyle = GOLD; cc.fillRect(-w, hem - 2.8, w * 2, 2.8);
        cc.fillStyle = M.rope; cc.fillRect(-w, -h * 0.36 - 1.3, w * 2, 2.6);
      });
      paint(c, robe, null);
    },
    overBody: (c, J) => {
      // The book, tucked under the far arm, and the far hand holding it up.
      spellbook(c, -7, -6.5, -0.12);
      circle(c, -2.5, 0.5, J.L.armW * 0.62, J.L.skin, { light: false, sd: 1.2 });
    },
    nearItem: wand,
  };
}

// ---------------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------------

const militia = {
  w: 96, h: 80,
  draw(ctx, p) {
    let pose;
    if (p.anim === 'attack') {
      pose = thrustPose(p.t, { restHand: [12, -6], restGrip: 0.2, height: -7, reach: 7.5 });
      pose.slide = pose._lower * 9;
    } else if (p.anim === 'walk') {
      pose = walkPose(p.t);
      pose.nearHand = [12, -6 - pose._s * 0.6];
      pose.nearGrip = 0.26 + pose._s * 0.06;
    } else {
      pose = idlePose(p.t);
      pose.nearHand = [12, -6];
      pose.nearGrip = 0.2;
      pose.farHand = [-4, -3];
    }
    folk(ctx, militiaLook(p.color), pose);
  },
};

const bowman = {
  w: 82, h: 80,   // 82, not 80: the arrow's tip leaves the string a hair past 40
  draw(ctx, p) {
    let pose;
    const atk = p.anim === 'attack';
    if (atk) pose = bowPose(p.t);
    else if (p.anim === 'walk') { pose = walkPose(p.t, { swing: 4 }); pose.farHand = [11, -4 - pose._s * 0.5]; pose.farGrip = 0.24; pose.farBend = 1; }
    else { pose = idlePose(p.t); pose.farHand = [11, -4]; pose.farGrip = 0.22; pose.farBend = 1; pose.nearHand = [5, -2]; }
    const look = bowmanLook(p.color);
    const drawing = atk && pose.drawn > 0.05 && !pose.released;
    // A slack string sits behind the body with the bow. A drawn one comes forward to the hand.
    look.farItem = (c) => { const [a, b] = bow(c, 17, '#b77a3f'); if (!drawing) bowstring(c, a, b); };
    if (drawing) {
      look.beforeNear = (c, J) => {
        const g = J.P.farGrip, hd = J.P.farHand;
        const tips = [along(hd, g, 17), along(hd, g, -17)].map((q) => [q[0] - Math.cos(g) * 1.5, q[1] - Math.sin(g) * 1.5]);
        bowstring(c, tips[0], tips[1], J.P.nearHand);
      };
    }
    if (atk && !pose.released && pose.raise > 0.5) look.nearItem = (c) => arrow(c, 25, { fletch: p.color.light });
    folk(ctx, look, pose);
  },
};

const pikeman = {
  w: 120, h: 100,
  draw(ctx, p) {
    let pose;
    if (p.anim === 'attack') {
      pose = thrustPose(p.t, { restHand: [7, -6], restGrip: 0.02, height: -8, reach: 8, gripGap: 10 });
      pose.slide = pose._lower * 16;
    } else if (p.anim === 'walk') {
      pose = walkPose(p.t, { swing: 4 });
      pose.nearHand = [7, -6 - pose._s * 0.5];
      pose.nearGrip = -0.1 + pose._s * 0.03;
    } else {
      pose = idlePose(p.t);
      pose.nearHand = [7, -6];
      pose.nearGrip = 0;
    }
    folk(ctx, pikemanLook(p.color), pose);
  },
};

const bard = {
  w: 84, h: 88,
  draw(ctx, p) {
    let pose;
    const t = p.t || 0;
    const atk = p.anim === 'attack';
    if (atk) {
      // A windmill strum: the arm goes up over the head, then comes down across every string at once.
      const k = strike(t);
      pose = { ...idlePose(0), lean: k * 0.16, squash: k < 0 ? -k * 0.05 : -k * 0.04, headTilt: k < 0 ? k * 0.1 : -k * 0.14 };
      pose.nearHand = k < 0 ? [lerp(3, -3, -k), lerp(-3, -29, -k)] : [lerp(3, 15, k), lerp(-3, 3, k)];
      pose.eyes = k > 0.3 ? 'shut' : 'open';
      pose.brow = k < -0.3 ? -0.8 : 0;
      pose.mouth = k > 0.3 ? 'open' : k < -0.3 ? 'o' : 'smile';
      pose.nearFoot = [3.5 + Math.max(0, k) * 2, k < 0 ? -k * 3 : 0];
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { bounce: 2.8, lift: 4.4, swing: 0 });
      pose.nearHand = [3, -3 - Math.sin(t * TAU * 2) * 1.5];
      pose.eyes = 'happy';
    } else {
      pose = idlePose(t);
      pose.nearHand = [3, -3 - wave(t) * 1.5];
      pose.lean = wave(t) * 0.04;
      pose.eyes = 'happy';
    }
    pose.farHand = [11.5, -10];
    pose.farBend = 1;
    const look = bardLook(p.color);
    look.beforeNear = (c) => lute(c);
    look.front = (c) => {
      if (!atk || t < 0.5) return;
      const u = clamp((t - 0.5) / 0.45);
      note(c, 12 + u * 6, -16 - u * 14, 1.1, OUTLINE);
      if (u > 0.2) note(c, 4 + u * 3, -30 - u * 6, 0.85, p.color.dark);
    };
    folk(ctx, look, pose);
  },
};

// The Veteran stands at ease, feet apart, one hand behind his back and the other polishing his
// medal. He marches like it is still parade day, and the sword only comes out for the blow.
const veteran = {
  w: 104, h: 84,
  draw(ctx, p) {
    const t = p.t || 0;
    let pose, drawn = false;
    if (p.anim === 'attack') {
      // At rest the blade leans forward, clear of his mustache. The wind-up swings it back first
      // and lifts it after, so it goes up over his shoulder, under his chin, and never across
      // his face.
      pose = chopPose(t, { restGrip: 0.75, hitGrip: 2.0 });
      const k = pose._k;
      if (k < 0) {
        const u = -k;
        pose.nearGrip = lerp(0.75, -0.85, Math.sqrt(u));
        pose.nearHand = [lerp(7, -6.5, Math.sqrt(u)), lerp(-4, -12.5, u * u)];
      }
      pose._cape = k * 2.5;
      drawn = true;
    } else if (p.anim === 'walk') {
      const s = Math.sin(t * TAU), c = Math.cos(t * TAU);
      pose = walkPose(t, { swing: 6.5, lift: 4.6, stride: 5, lean: -0.01 });
      // Arms swing high, parade style.
      pose.nearHand = [5 - s * 6.5, -3 - Math.max(0, -s) * 5];
      pose.farHand = [-3 + s * 6.5, -3 - Math.max(0, s) * 5];
      pose.headTilt = -0.05;
      pose._cape = -1.5 - c * 1.5;
      pose._scab = s * 0.06;
    } else {
      // At ease. The hanky goes round and round, and the medal twinkles back.
      const a = t * TAU;
      pose = idlePose(t, { breath: 0.5 });
      pose.nearFoot = [6.5, 0]; pose.farFoot = [-6, 0];
      pose.farHand = [-8.5, -6];
      pose.nearHand = [2.6 + Math.cos(a) * 1.1, -9.2 + Math.sin(a) * 0.9];
      pose.nearGrip = -0.8;
      pose.lean = -0.03;
      pose.eyes = 'happy';
    }
    const look = veteranLook(p.color, drawn);
    look.nearItem = drawn ? longsword : p.anim === 'idle' ? hanky : null;
    if (p.anim === 'idle') {
      look.nearOver = true;
      look.front = (c, J) => {
        const r = 2 + 1.6 * Math.cos(t * TAU * 2);
        sparkle(c, -J.L.bodyW * 0.24 - 4, -J.L.bodyH + 3, r, '#ffffff');
      };
    }
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), 1.14);
  },
};

// The Wizard waves his wand, shuts his eyes, and hopes. When it works, his hat jumps off his head.
const mage = {
  w: 90, h: 92,
  draw(ctx, p) {
    const t = p.t || 0, col = p.color;
    let pose, pop = 0, tilt = 0, amazed = false;
    if (p.anim === 'attack') {
      const k = strike(t);
      pose = { ...idlePose(0), lean: k * 0.12, squash: k < 0 ? -k * 0.05 : -k * 0.03 };
      pose.nearFoot = [3.5 + Math.max(0, k) * 2.5, 0];
      // The wand tips back before the hand comes up past his face, so it goes over his shoulder,
      // not straight up his nose.
      if (k < 0) { const u = Math.sqrt(-k); pose.nearHand = [lerp(11, -7, u), lerp(-5.5, -21, -k * -k)]; pose.nearGrip = lerp(0.72, -0.95, u); }
      else { pose.nearHand = [lerp(11, 15, k), lerp(-5.5, -13, k)]; pose.nearGrip = lerp(0.72, 1.5, k); }
      if (t < 0.5) { pose.eyes = k < -0.3 ? 'shut' : 'open'; pose.mouth = k < -0.3 ? 'grit' : 'flat'; }
      else if (t < 0.8) { amazed = true; pop = 6 * (1 - (t - 0.5) / 0.4); tilt = -0.18; pose.mouth = 'o'; }
      else { pose.eyes = 'happy'; pose.mouth = 'grin'; pop = 1; tilt = -0.06; }
    } else if (p.anim === 'walk') {
      pose = walkPose(t, { swing: 0, bounce: 2 });
      const s = pose._s;
      pose.nearHand = [11 - s * 1.5, -5.5 - Math.abs(s) * 0.8];
      pose.nearGrip = 0.68 + s * 0.12;
      pose._sway = -s * 1.4;
      // The hat slips down on every step, and wobbles.
      pop = -Math.abs(s) * 1.4;
      tilt = s * 0.07;
    } else {
      pose = idlePose(t);
      pose.nearHand = [11, -5.5];
      pose.nearGrip = 0.72;
      pop = -wave(t) * 0.8;
      tilt = wave(t) * 0.03;
    }
    pose.farHand = [-2.5, 0.5];
    const look = wizardLook(col);
    look.hat = wizardHat(col, pop, tilt);
    if (amazed) {
      look.head = (c, H) => face(c, 0, 0, H.r, look.skin, { mouth: 'o', eyes: { r: 2.4, brow: -1 } });
    }
    look.front = (c, J) => {
      if (p.anim !== 'attack' || t < 0.5 || t > 0.8) return;
      // The spell comes out of the star. Even he did not expect that.
      const tip = along(J.P.nearHand, J.P.nearGrip, -16.5);
      const u = clamp((t - 0.5) / 0.3);
      const big = 7.5 * (1 - u * 0.6);
      star(c, tip[0] + u * 2, tip[1], big, '#fffbe0', { lw: 1.6, light: false, shade: col.light, sd: 1.4, inner: 0.42 });
      for (let i = 0; i < 4; i++) {
        const a = -1.6 + i * 0.95, d = 8 + u * 8;
        sparkle(c, tip[0] + u * 2 + Math.cos(a) * d, tip[1] + Math.sin(a) * d, 3.4 * (1 - u * 0.5), i % 2 ? '#ffe9a0' : '#ffffff');
      }
      star(c, tip[0] + 2 + u * 6, tip[1] - 9 - u * 8, 2.4, col.light, { lw: 1.2, light: false, shade: false, rot: u });
    };
    at(ctx, 0, 0, 0, (c) => folk(c, look, pose), 0.95);
  },
};

// The horse under the Horseman, and the warhorse under the Knight.
function horseLook(col, o = {}) {
  return { coat: '#b8743a', mane: '#4a2c1a', blaze: '#f6efe0', hoof: '#3a2a20', cloth: saddleCloth(col, { trim: GOLD, w: 22, h: 17 }), ...o };
}

const horseman = {
  w: 100, h: 92,
  draw(ctx, p) {
    const bp = beastPose(p, { attack: 'lunge' });
    const t = p.t || 0;
    beast(ctx, horseLook(p.color), bp, (c, seat) => {
      let pose;
      if (p.anim === 'attack') {
        pose = chopPose(t, { restGrip: 0.5, backGrip: -1.3, hitGrip: 2.1 });
      } else {
        pose = { ...idlePose(p.anim === 'walk' ? 0 : t), nearHand: [8, -5], nearGrip: 0.55, farHand: [6, -5] };
        if (p.anim === 'walk') pose.bob = Math.sin(t * TAU * 2) * 0.6;
      }
      pose.hip = [0, 0];
      pose.seated = true;
      at(c, seat[0], seat[1], 0, (cc) => folk(cc, {
        ...tunicOf(p.color), skin: SKIN.peach, hair: HAIR.brown, trousers: '#6a5a48', boots: M.boots,
        belt: M.leather, trim: p.color.light, hat: kettleHat, nearItem: sabre,
        hairBack: (h, H) => soft(h, [[-H.r * 0.4, -H.r * 0.4], [-H.r * 1.1, -H.r * 0.1], [-H.r * 0.9, H.r * 0.5], [-H.r * 0.4, H.r * 0.2]], HAIR.brown, { lw: 2 }),
      }, pose), 0.86);
    });
  },
};

const knight = {
  w: 126, h: 100,  // 126, not 124: the lance's tip at full stretch
  draw(ctx, p) {
    const col = p.color;
    const t = p.t || 0;
    const bp = beastPose(p, { attack: 'lunge' });
    const phase = p.anim === 'walk' ? t * 2 : t;
    const caparison = (c, B) => {
      const y = B.bodyY - B.bh / 2 - 1, x0 = -B.len / 2 - 3, x1 = B.len / 2 + 3, bottom = B.bodyY + B.bh / 2 + 3;
      const wav = (u) => Math.sin(u * 9 + phase * TAU) * 1.2;
      const build = (cc) => {
        cc.moveTo(x0 + 2, y + 4);
        cc.quadraticCurveTo(0, y - 3, x1 - 2, y + 2);
        cc.lineTo(x1, bottom + wav(1));
        for (let i = 6; i >= 0; i--) { const u = i / 6; cc.quadraticCurveTo(lerp(x0, x1, u + 1 / 12), bottom + 3 + wav(u), lerp(x0, x1, u), bottom + wav(u)); }
        cc.closePath();
      };
      paint(c, build, col.main, { shade: col.dark, light: col.light, sd: 3 });
      motif(c, build, 'diamonds', alpha(col.light, 0.55), 8);
      clipped(c, build, (cc) => { cc.fillStyle = GOLD; cc.fillRect(x0 - 2, bottom - 3.2, x1 - x0 + 4, 2.6); });
      paint(c, build, null);
    };
    beast(ctx, {
      coat: '#ece7dd', mane: '#b9b3ab', hoof: '#4a3c32', bodyLen: 40, bodyH: 19, legLen: 15, neckW: 10.5, legW: 6,
      neckLen: 17, neckAngle: -1.12, headLen: 16, headH: 9.5,
      cloth: caparison, clothOver: true,
      headGear: (c, B) => {
        // A chanfron, and a small plume of its own. The horse insisted.
        rpoly(c, [[1, -5], [12, -4], [15, 0], [10, 2.2], [1, 3]], 2, M.steel, { sd: 1.4, lw: 2 });
        soft(c, [[1, -5], [-1, -11], [3, -14], [5, -9], [4, -5]], col.main, { shade: col.dark, lw: 2 });
      },
    }, bp, (c, seat) => {
      let pose;
      const k = p.anim === 'attack' ? strike(t) : 0;
      const charge = Math.max(0, k);
      pose = { ...idlePose(p.anim === 'idle' ? t : 0), nearHand: [5 + k * 8, -7 + charge * 1.5], nearGrip: lerp(1.1, 1.52, charge) + Math.min(0, k) * 0.1, farHand: [4, -6], lean: k * 0.18 };
      if (p.anim === 'walk') pose.bob = Math.sin(t * TAU * 2) * 0.6;
      pose.hip = [0, 0];
      pose.seated = true;
      pose.mouth = 'none';
      pose.slide = 2;
      at(c, seat[0] - 1, seat[1], 0, (cc) => folk(cc, {
        tunic: M.steel, tunicShade: M.steelDark, sleeve: M.steel, hand: M.steelDark, skin: SKIN.peach,
        trousers: M.steel, boots: M.steelDark, nose: false, ear: 'none', blush: false,
        hat: greatHelm(col), nearItem: lance(col, phase),
        overBody: (b, J) => {
          // A tabard over the armor, pale so it stands out from the barding, with a gold crown.
          const h = J.L.bodyH, w = J.L.bodyW;
          rpoly(b, [[-w * 0.3, -h + 1], [w * 0.36, -h + 1], [w * 0.44, 3], [-w * 0.36, 3]], 2.5, col.light, { shade: shade(col.light, -0.2) });
          line(b, [[-w * 0.3, -h + 2.5], [w * 0.36, -h + 2.5]], col.main, 2.2);
          crown(b, 1, -h * 0.55, 3.2);
        },
      }, pose), 0.86);
    });
  },
};

// A tiny gold crown. Used on tabards, coins, crests, and the Market sign.
function crown(c, x, y, s) {
  rpoly(c, [[x - s, y + s * 0.6], [x - s, y - s * 0.5], [x - s * 0.5, y], [x, y - s * 0.8], [x + s * 0.5, y], [x + s, y - s * 0.5], [x + s, y + s * 0.6]], 0.6, GOLD, { lw: Math.max(1, s * 0.4), light: false, sd: s * 0.3 });
}

const ram = {
  w: 108, h: 88,   // 108, not 104: the iron ram's nose on the swing
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const walk = p.anim === 'walk', atk = p.anim === 'attack';
    const spin = walk ? t * TAU : 0;
    const k = atk ? strike(t) : 0;
    const jolt = atk && t >= 0.5 && t < 0.64 ? -1.5 : 0;
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 1 : 0;
    ctx.save();
    ctx.translate(jolt, 0);

    // Far wheels, a step back and a shade darker.
    wheel(ctx, -23, -12, 9.5, spin + 0.3, { wood: shade(M.wood, -0.2), rim: shade(M.darkwood, -0.2) });
    wheel(ctx, 13, -12, 9.5, spin + 0.3, { wood: shade(M.wood, -0.2), rim: shade(M.darkwood, -0.2) });

    // The crew's legs, shuffling along inside.
    const legs = [[-12, 0], [-2, 0.5], [7, 0.25]];
    for (const [x, ph] of legs) {
      const a = (t + ph) * TAU;
      const s = walk ? Math.sin(a) : 0, lift = walk ? Math.max(0, Math.cos(a)) * 2.5 : 0;
      limb(ctx, [[x, -16], [x + s * 3, -2 - lift]], 3.6, '#6a5a48');
      ellipse(ctx, x + s * 3 + 1.2, -1.6 - lift, 3, 2, M.boots, { light: false, sd: 1 });
    }

    ctx.translate(0, bob);
    // The frame.
    beam(ctx, -36, -16, 30, -16, 6, M.wood, { grain: true });
    beam(ctx, -30, -14, -28, -48, 5, M.wood);
    beam(ctx, 24, -14, 22, -48, 5, M.wood);
    beam(ctx, -29, -20, -6, -45, 3.4, shade(M.wood, -0.1));

    // The log, hung from the roof on ropes. It swings back, then forward, then thunk.
    const dx = k < 0 ? k * 9 : k * 11, dy = -Math.abs(k) * 2.5;
    line(ctx, [[-14, -48], [-14 + dx, -30 + dy]], M.rope, 1.6);
    line(ctx, [[10, -48], [10 + dx, -30 + dy]], M.rope, 1.6);
    log(ctx, -30 + dx, -28 + dy, 30 + dx, -28 + dy, 6.5, '#9a6436', { end: false });
    ramHead(ctx, 30 + dx, -28 + dy, k);

    // A little A-frame roof in the player color, shingled, with a knob on top.
    gable(ctx, -3, -45, 80, 24, col.main, { shade: col.dark, rows: 3 });
    rrect(ctx, -44, -48, 82, 4, 1.5, M.darkwood, { light: false });
    circle(ctx, -3, -70, 2.6, GOLD, { sd: 1, lw: 2 });

    // Near wheels.
    wheel(ctx, -20, -10, 10, spin);
    wheel(ctx, 16, -10, 10, spin);
    ctx.restore();
  },
};

// The iron cap on the ram's log, shaped like a ram. Of course it is.
function ramHead(c, x, y, k) {
  at(c, x - 2, y, 0, (cc) => {
    const face = (b) => roundPath(b, [[-3, -8], [6, -8.5], [12, -3], [12, 4], [6, 7.5], [-3, 7.5]], 4);
    paint(cc, face, M.iron, { sd: 2.4, ld: 1.4 });
    // A curly horn.
    limb(cc, [[1, -5], [-3, -9], [-7, -6], [-6, 0], [-2, 1], [-1, -3]], 2.8, '#d8c9a8', { smooth: true });
    eyes(cc, 7, -2, { gap: 0, r: 1.2, brow: k > 0.3 ? 1.2 : 0.6 });
    dot(cc, 10.6, 2.6, 0.9, OUTLINE);
  }, 1.2);
}

const catapult = {
  w: 108, h: 86,   // 108, not 104: the crewman's saucepan handle, and the rock when the arm is cocked
  draw(ctx, p) {
    const col = p.color, t = p.t || 0;
    const walk = p.anim === 'walk', atk = p.anim === 'attack';
    const spin = walk ? t * TAU : 0;
    const REST = -0.95, HIT = 0.24;
    let ang = REST + (p.anim === 'idle' ? wave(t) * 0.01 : 0);
    if (atk) {
      if (t < 0.42) ang = REST - ease(t / 0.42) * 0.1 + Math.sin(t * 60) * 0.01;
      else if (t < 0.5) ang = lerp(REST - 0.1, HIT, easeIn((t - 0.42) / 0.08));
      else if (t < 0.62) ang = HIT - Math.sin(((t - 0.5) / 0.12) * Math.PI) * 0.14;
      else ang = lerp(HIT, REST, ease((t - 0.62) / 0.38));
    }
    const loaded = !atk || t < 0.5 || t > 0.86;
    const bob = walk ? -Math.abs(Math.sin(t * TAU * 2)) * 0.8 : 0;

    // Far wheel.
    wheel(ctx, -18, -12, 10, spin + 0.4, { wood: shade(M.wood, -0.2), rim: shade(M.darkwood, -0.2) });
    wheel(ctx, 20, -12, 10, spin + 0.4, { wood: shade(M.wood, -0.2), rim: shade(M.darkwood, -0.2) });
    ctx.save();
    ctx.translate(0, bob);
    // The cart and the A-frame. The cushion on the crossbar is in the player color, and soft.
    beam(ctx, -34, -15, 34, -15, 6.5, M.wood, { grain: true });
    beam(ctx, -6, -16, 4, -46, 4.4, M.wood);
    beam(ctx, 16, -16, 4, -46, 4.4, shade(M.wood, -0.08));
    const squish = atk && t >= 0.5 && t < 0.62 ? 0.7 : 1;
    ellipse(ctx, -0.5, -45, 5 * squish, 4.2, col.main, { shade: col.dark, light: col.light });
    // The winch.
    circle(ctx, -24, -21, 4.5, M.darkwood, { sd: 1.4 });
    limb(ctx, [[-24, -21], [-24 + Math.cos(atk ? t * 14 : 0.6) * 5, -21 + Math.sin(atk ? t * 14 : 0.6) * 5]], 1.8, M.iron);
    if (!atk || t < 0.46 || t > 0.62) line(ctx, [[-24, -24], [-8 + Math.sin(ang) * 22, -20 - Math.cos(ang) * 22]], M.rope, 1.2);
    // The arm, with a rock in the cup when loaded.
    catapultArm(ctx, -8, -20, ang, 42, { wood: '#b07a44', payload: loaded ? (c) => rock(c, 0, -3.5, 5.5, '#9a9389', 5) : null });
    // A pennant at the back, for morale.
    pole(ctx, 30, -46, -16, { w: 2 });
    flag(ctx, 31, -46, 13, 8, col.main, walk ? t * 2 : t, { shape: 'pennant', dark: col.dark, light: col.light, amp: 1.5 });
    ctx.restore();
    // The crewman at the back, pushing, cranking, or cheering.
    crewman(ctx, -38, p, col);
    // Near wheels.
    wheel(ctx, -20, -10, 10.5, spin);
    wheel(ctx, 22, -10, 10.5, spin);
  },
};

// A small Militia who works the catapult. Pushes when it rolls, cranks after a shot, and cheers.
function crewman(ctx, x, p, col) {
  const t = p.t || 0;
  let pose;
  if (p.anim === 'walk') {
    pose = walkPose(t, { swing: 0, lean: 0.22 });
    pose.nearHand = [11, -9]; pose.farHand = [10, -10];
  } else if (p.anim === 'attack' && t >= 0.5 && t < 0.72) {
    pose = { ...idlePose(0), nearHand: [5, -22], farHand: [-4, -21], eyes: 'happy', mouth: 'grin', bob: -2 };
  } else if (p.anim === 'attack' && t >= 0.72) {
    const a = t * 30;
    pose = { ...idlePose(0), nearHand: [10 + Math.cos(a) * 2, -9 + Math.sin(a) * 2], farHand: [9, -9], lean: 0.12, brow: 1, mouth: 'flat' };
  } else {
    pose = idlePose(p.anim === 'idle' ? t : 0);
    pose.nearHand = [6, -6]; pose.farHand = [-4, -4];
    if (p.anim === 'attack') { pose.eyes = 'shut'; pose.mouth = 'flat'; pose.nearHand = [3, -16]; pose.farHand = [-2, -16]; pose.headY = 2; }
  }
  const look = militiaLook(col);
  look.nearItem = null;
  at(ctx, x, 0, 0, (c) => folk(c, look, pose), 0.72);
}

// ---------------------------------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------------------------------

// Stone that looks round: a shade down the right side and a highlight down the left.
function roundStone(ctx, build, x, w, fill, o = {}) {
  paint(ctx, build, fill, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    c.fillStyle = shade(fill, -0.2); c.fillRect(x + w * 0.68, -400, w, 800);
    c.fillStyle = shade(fill, 0.25); c.fillRect(x + w * 0.08, -400, w * 0.1, 800);
  });
  stones(ctx, build, x - 2, o.top ?? -400, x + w + 2, o.bottom ?? 4, { size: o.size ?? 9, width: o.width, color: alpha(shade(fill, -0.6), 0.4) });
  paint(ctx, build, null);
}

// A flat stone wall with a shade along its foot and right end.
function flatStone(ctx, x, y, w, h, fill = M.stone, o = {}) {
  const build = (c) => rrectPath(c, x, y, w, h, o.r ?? 2);
  paint(ctx, build, fill, { sd: o.sd ?? 4, ld: 2 });
  stones(ctx, build, x, y, x + w, y + h, { size: o.size ?? 9, color: alpha(shade(fill, -0.6), 0.4) });
  paint(ctx, build, null);
}

// An arrow slit.
function slit(ctx, x, y, h = 10) { rrect(ctx, x - 1.6, y - h, 3.2, h, 1.6, '#3a3340', { shade: false, light: false, lw: 2 }); }

// Laundry on a line: a sock, a shirt, and some very personal shorts. In the player color.
function laundry(ctx, x1, y1, x2, y2, col) {
  const mid = [(x1 + x2) / 2, Math.max(y1, y2) + 5];
  line(ctx, [[x1, y1], mid, [x2, y2]], '#f6efe0', 1, { smooth: true });
  const along = (u) => [lerp(lerp(x1, mid[0], u), lerp(mid[0], x2, u), u), lerp(lerp(y1, mid[1], u), lerp(mid[1], y2, u), u)];
  const [ax, ay] = along(0.25), [bx, by] = along(0.52), [cx, cy] = along(0.78);
  rpoly(ctx, [[ax - 2, ay], [ax + 2, ay], [ax + 2, ay + 6], [ax + 4.5, ay + 8], [ax + 4, ay + 10], [ax - 2, ay + 9]], 1, col.light, { lw: 1.6, light: false });
  rpoly(ctx, [[bx - 6, by], [bx + 6, by], [bx + 8, by + 3], [bx + 5, by + 4], [bx + 4, by + 10], [bx - 4, by + 10], [bx - 5, by + 4], [bx - 8, by + 3]], 1, '#fffdf5', { lw: 1.6, light: false });
  rpoly(ctx, [[cx - 5, cy], [cx + 5, cy], [cx + 5, cy + 7], [cx + 1, cy + 7], [cx, cy + 4], [cx - 1, cy + 7], [cx - 5, cy + 7]], 1, col.main, { lw: 1.6, light: false });
  dot(ctx, cx - 2, cy + 2.5, 0.8, col.light);
  dot(ctx, cx + 2.5, cy + 3.5, 0.8, col.light);
}

// A ginger cat, asleep, which is what cats on castle walls do.
function cat(ctx, x, y, s = 1) {
  at(ctx, x, y, 0, (c) => {
    limb(c, [[-6, -1], [-10, -3], [-11, -7]], 2.4, '#e0883a', { smooth: true });
    ellipse(c, 0, -3, 7, 3.6, '#e0883a', { sd: 1.4 });
    circle(c, 6, -4.5, 3.4, '#e0883a', { sd: 1 });
    poly(c, [[4.2, -7], [5, -10], [6.4, -7.4]], '#e0883a', { lw: 1.4, light: false, shade: false });
    poly(c, [[6.8, -7.4], [8.4, -9.8], [8.8, -6.6]], '#e0883a', { lw: 1.4, light: false, shade: false });
    eyes(c, 7, -4.5, { gap: 2.4, r: 0.8, shut: true });
  }, s);
}

function castle(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  const missing = (seed) => (i) => hurt > 0.55 && hash(i * 7 + seed) < hurt - 0.4;

  // The great keep at the back, and the turret on top of it.
  const keep = (c) => rrectPath(c, -48, -172, 96, 150, 2);
  roundStone(ctx, keep, -48, 96, shade(M.stone, -0.05), { top: -172, bottom: -20, size: 10 });
  crenels(ctx, -50, -172, 100, shade(M.stone, -0.05), { merlon: 12, gap: 7, h: 10, missing: missing(1) });
  const turret = (c) => rrectPath(c, -17, -206, 34, 36, 2);
  roundStone(ctx, turret, -17, 34, M.stone, { top: -206, bottom: -170, size: 8 });
  slit(ctx, 0, -182, 9);
  cone(ctx, 0, -204, 48, 40, col.main, { shade: col.dark, light: col.light });
  banner(ctx, 0, -155, 32, 56, col.main, { foot: 'notch', shade: col.dark, emblem: (c, w) => crown(c, 0, 0, w * 0.2) });
  window(ctx, -29, -112, 10, 17, { flowers: ['#ff7ab8', '#fffdf5', '#f2c230'] });
  window(ctx, 29, -112, 10, 17, { flowers: ['#f2c230', '#ff7ab8', '#fffdf5'] });

  // The curtain wall, a cat, and the gate with its portcullis half up and a mat that says hello.
  const curtain = (c) => rrectPath(c, -66, -86, 132, 86, 2);
  paint(ctx, curtain, M.stone, { sd: 4, ld: 2 });
  stones(ctx, curtain, -66, -86, 66, 0, { size: 10, color: alpha(shade(M.stone, -0.6), 0.4) });
  paint(ctx, curtain, null);
  crenels(ctx, -66, -86, 132, M.stone, { merlon: 11, gap: 6, h: 9, missing: missing(5) });
  cat(ctx, -36, -86, 1.1);
  const arch = (c) => { c.moveTo(-19, 0); c.lineTo(-19, -32); c.arc(0, -32, 19, Math.PI, 0); c.lineTo(19, 0); c.closePath(); };
  paint(ctx, arch, shade(M.stone, 0.2), { sd: 2, ld: 1.4 });
  const hole = (c) => { c.moveTo(-14, 0); c.lineTo(-14, -32); c.arc(0, -32, 14, Math.PI, 0); c.lineTo(14, 0); c.closePath(); };
  paint(ctx, hole, '#3a3238', { shade: false, light: false });
  clipped(ctx, hole, (c) => {
    c.fillStyle = M.darkwood; c.fillRect(-14, -12, 28, 14);
    for (let x = -10; x <= 10; x += 5) line(c, [[x, -48], [x, -20]], M.iron, 2.2);
    for (let y = -42; y <= -24; y += 6) line(c, [[-14, y], [14, y]], M.iron, 2.2);
    for (let x = -10; x <= 10; x += 5) poly(c, [[x - 1.5, -20], [x + 1.5, -20], [x, -16]], M.iron, { lw: 1, light: false, shade: false });
  });
  paint(ctx, hole, null);
  rrect(ctx, -11, -2, 22, 4, 1.5, col.main, { lw: 1.8, light: false, shade: col.dark, sd: 1.2 });

  // Two round towers in front, with tall pointed roofs and arrow slits.
  for (const side of [-1, 1]) {
    const x = side * 86;
    const tower = (c) => rrectPath(c, x - 24, -138, 48, 140, 3);
    roundStone(ctx, tower, x - 24, 48, M.stone, { top: -138, bottom: 2, size: 10 });
    crenels(ctx, x - 26, -138, 52, M.stone, { merlon: 9, gap: 5, h: 8, missing: missing(side + 9) });
    slit(ctx, x, -96, 11);
    slit(ctx, x, -50, 11);
    cone(ctx, x, -142, 62, 54, col.main, { shade: col.dark, light: col.light });
  }

  // A plinth, so it all sits on something.
  rrect(ctx, -112, -6, 224, 8, 2, shade(M.stone, -0.12), { light: false, sd: 2 });
  laundry(ctx, -62, -116, -34, -122, col);

  cracks(ctx, hurt, [[-44, -165, 88, 60], [-60, -80, 40, 60], [20, -80, 40, 60], [-106, -130, 36, 100], [70, -130, 36, 100]], 11);
}

// The castle is drawn a touch under full size, so the flag on the middle turret fits in the box.
// At 1 it poked 15 px over the top, and icons and health bars only know about the box.
const KEEP_SCALE = 0.94;

const keepArt = {
  w: 240, h: 260,
  draw(ctx, p) {
    rising(ctx, p, 220 * KEEP_SCALE, 240 * KEEP_SCALE, (c) => at(c, 0, 0, 0, (cc) => castle(cc, p), KEEP_SCALE), keepArt);
  },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    const ph = (k) => loop(p.time + k, 1.3);
    at(ctx, 0, 0, 0, (c) => {
      flagpole(c, 0, -244, 4 + 10, p.color, ph(0), { w: 22, fh: 12 });
      flagpole(c, -86, -196, 14, p.color, ph(0.3), { w: 16, fh: 10, shape: 'pennant' });
      flagpole(c, 86, -196, 14, p.color, ph(0.6), { w: 16, fh: 10, shape: 'pennant' });
      if (p.hurt > 0.4) { smoke(c, -20, -176, p.time, p.hurt); smoke(c, 70, -140, p.time + 0.7, p.hurt); }
    }, KEEP_SCALE);
  },
};

// A timber hall with shutters in the player color, a sign over the door, a barrel, and a straw
// dummy wearing a pot. The dummy has never won.
function barracks(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The chimney, behind the roof.
  flatStone(ctx, 15, -100, 12, 30, shade(M.stone, -0.1), { size: 6, sd: 2 });
  rrect(ctx, 13, -103, 16, 5, 1.5, shade(M.stone, -0.2), { light: false, sd: 1.4 });

  // Walls: plaster in a dark timber frame.
  const wall = (c) => rrectPath(c, -42, -56, 80, 56, 2);
  paint(ctx, wall, M.plaster, { sd: 3 });
  clipped(ctx, wall, (c) => {
    const beamC = M.darkwood;
    for (const x of [-42, -16, 12, 38]) c.fillStyle = beamC, c.fillRect(x - 2, -56, 4, 56);
    c.fillRect(-42, -30, 80, 3.5);
    c.fillRect(-42, -56, 80, 4);
    line(c, [[-40, -30], [-18, -54]], beamC, 3, { raw: true });
    line(c, [[14, -54], [36, -30]], beamC, 3, { raw: true });
  });
  paint(ctx, wall, null);
  flatStone(ctx, -44, -9, 84, 9, shade(M.stone, -0.05), { size: 9, sd: 2 });

  // The roof: a tall gable, tiled in the player color.
  gable(ctx, -2, -52, 104, 52, col.main, { shade: col.dark, rows: 5 });
  window(ctx, -2, -70, 9, 11, { cross: false });

  // Door, sign, and windows with shutters.
  door(ctx, -2, 0, 16, 26);
  circle(ctx, -2, -40, 6.5, col.main, { shade: col.dark, light: col.light, sd: 2 });
  line(ctx, [[-5.5, -36.5], [1.5, -43.5]], M.iron, 1.4);
  line(ctx, [[1.5, -36.5], [-5.5, -43.5]], M.iron, 1.4);
  window(ctx, -29, -16, 9, 12, { shutters: col.main });
  window(ctx, 25, -16, 9, 12, { shutters: col.main });

  // A barrel, and the training dummy.
  rrect(ctx, -56, -14, 12, 14, 3, M.wood, { sd: 2 });
  line(ctx, [[-56, -10], [-44, -10]], M.iron, 1.4);
  line(ctx, [[-56, -4], [-44, -4]], M.iron, 1.4);
  limb(ctx, [[50, 0], [50, -26]], 2.6, M.wood);
  limb(ctx, [[43, -22], [57, -22]], 2.2, M.wood);
  ellipse(ctx, 50, -20, 6, 8, '#e3c07a', { sd: 2 });
  circle(ctx, 50, -19, 3, '#e0453a', { lw: 1.4, light: false, shade: false });
  circle(ctx, 50, -19, 1.2, '#fffdf5', { outline: false, light: false, shade: false });
  circle(ctx, 50, -31, 4.5, '#e3c07a', { sd: 1.4 });
  at(ctx, 50, -31, 0, (c) => potHelmet(c, { r: 4.6 }));

  cracks(ctx, hurt, [[-40, -52, 30, 20], [10, -52, 26, 20], [-30, -90, 50, 30]], 21);
}

const barracksArt = {
  w: 120, h: 130,
  draw(ctx, p) { rising(ctx, p, 104, 106, (c) => barracks(c, p), barracksArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    smoke(ctx, 21, -106, p.time, 0.35, '#d8d2ca');
    if (p.hurt > 0.4) smoke(ctx, -20, -60, p.time + 0.5, p.hurt);
  },
};

// A stone tower with a timber lookout, a bell, and a guard with a spyglass. When it fires,
// the guard puts the spyglass down and gets out a bow.
function watchTower(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  const shaft = (c) => roundPath(c, [[-22, 2, 2], [-17, -86, 2], [17, -86, 2], [22, 2, 2]]);
  roundStone(ctx, shaft, -22, 44, M.stone, { top: -86, bottom: 2, size: 9, width: 14 });
  door(ctx, 0, 0, 13, 20);
  slit(ctx, 0, -46, 11);
  slit(ctx, 0, -70, 9);
  // Ivy, because nobody has had time to trim it.
  for (const [x, y] of [[-19, -10], [-17, -22], [-19, -32], [-15, -40], [-17, -50]]) ellipse(ctx, x, y, 3.6, 2.6, '#5f9a3e', { rot: -0.5, lw: 1.6, sd: 1 });

  // The lookout platform and its brackets.
  beam(ctx, -16, -70, -27, -88, 3.2, M.wood);
  beam(ctx, 16, -70, 27, -88, 3.2, M.wood);

  // The guard, peeking over the railing. A spyglass most days; a bow when the tower shoots.
  const active = (p.active || 0) > 0.25;
  at(ctx, 7, -89, 0, (c) => {
    const look = militiaLook(col);
    look.nearItem = active ? null : (g) => { at(g, 0, 0, Math.PI / 2 - 0.15, (h) => { rrect(h, -2.2, -15, 4.4, 15, 1.5, '#c9a05e', { lw: 1.8 }); rrect(h, -2.8, -17, 5.6, 4, 1, GOLD, { lw: 1.6, light: false }); }); };
    look.farItem = active ? (g) => { const [a, b] = bow(g, 13, '#b77a3f'); bowstring(g, a, b); } : null;
    const pose = { ...idlePose(0), nearHand: active ? [-4, -13] : [6, -13], farHand: active ? [12, -11] : [4, -11], nearGrip: 0, farGrip: 0, farBend: 1, brow: active ? 1 : 0, mouth: active ? 'o' : 'flat', look: 1 };
    folk(c, look, pose);
  }, 0.72);
  beam(ctx, -31, -88, 31, -88, 6.5, M.wood, { grain: true });
  for (const x of [-27, -14, 0, 14, 27]) limb(ctx, [[x, -90], [x, -95]], 2.4, M.pale);
  beam(ctx, -31, -95, 31, -95, 3.6, M.wood);
  // Roof posts, the bell, and the roof.
  limb(ctx, [[-27, -95], [-27, -121]], 2.6, M.wood);
  limb(ctx, [[27, -95], [27, -121]], 2.6, M.wood);
  line(ctx, [[-17, -121], [-17, -115]], M.rope, 1);
  paint(ctx, (c) => { c.moveTo(-20.5, -108); c.quadraticCurveTo(-20.5, -115, -17, -115); c.quadraticCurveTo(-13.5, -115, -13.5, -108); c.closePath(); }, GOLD, { lw: 1.8, sd: 1.2 });
  cone(ctx, 0, -121, 74, 27, col.main, { shade: col.dark, light: col.light, rows: 3 });

  cracks(ctx, hurt, [[-16, -88, 32, 40], [-18, -44, 36, 36]], 31);
}

const towerArt = {
  w: 110, h: 170,
  draw(ctx, p) { rising(ctx, p, 64, 150, (c) => watchTower(c, p), towerArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, 0, -145, 10, p.color, loop(p.time, 1.2), { w: 16, fh: 9 });
    if (p.hurt > 0.4) smoke(ctx, -12, -128, p.time, p.hurt);
  },
};

// A rocky hill with gold in it, a timber mouth, rails, and a cart in the player color.
function goldMine(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  const hill = (c) => smoothPath(c, [[-58, 2], [-54, -26], [-34, -58], [-8, -76], [18, -70], [42, -46], [56, -16], [58, 2]]);
  const rockC = '#ab9a80';
  paint(ctx, hill, rockC, { shade: false, light: false, outline: false });
  clipped(ctx, hill, (c) => {
    c.fillStyle = shade(rockC, -0.18);
    c.beginPath(); ellipsePath(c, 46, -10, 34, 70); c.fill();
    for (const [x, y, r, sd] of [[-30, -40, 9, 1], [8, -58, 8, 2], [30, -30, 7, 3], [-42, -12, 7, 4], [-12, -40, 6, 5]]) {
      ellipse(c, x, y, r, r * 0.7, shade(rockC, 0.12), { lw: 1.6, sd: 2, light: false, seed: sd });
    }
    for (const [x, y, s] of [[-22, -54, 1], [18, -48, 0.8], [-36, -28, 0.9], [38, -16, 0.8], [-2, -66, 0.7]]) {
      rpoly(c, [[x - 3 * s, y + 2 * s], [x - 1 * s, y - 2.5 * s], [x + 3 * s, y - 1.5 * s], [x + 2.5 * s, y + 2 * s]], 1, GOLD, { lw: 1.5, sd: 1, light: '#ffe9a0' });
    }
  });
  paint(ctx, hill, null);
  // Tufts of grass on top.
  for (const [x, y] of [[-26, -62], [-8, -77], [24, -66]]) {
    for (let i = -1; i <= 1; i++) limb(ctx, [[x + i * 2, y + 2], [x + i * 3.4, y - 3 + Math.abs(i)]], 1.8, '#6fa64a', { lw: 1.6 });
  }

  // The mine mouth, framed in timber.
  const mouth = (c) => { c.moveTo(-26, 0); c.lineTo(-26, -24); c.quadraticCurveTo(-26, -36, -10, -36); c.quadraticCurveTo(6, -36, 6, -24); c.lineTo(6, 0); c.closePath(); };
  paint(ctx, mouth, '#2e2622', { shade: false, light: false });
  beam(ctx, -27, 0, -26, -38, 5, M.wood);
  beam(ctx, 7, 0, 6, -38, 5, M.wood);
  beam(ctx, -33, -38, 13, -38, 6, M.wood, { grain: true });
  line(ctx, [[3, -35], [3, -31]], M.iron, 1);

  // Rails out of the mine, and the cart heaped with gold.
  for (const x of [-16, -6, 4, 14, 24, 34, 44]) rrect(ctx, x - 1.6, -3.5, 3.2, 4, 0.8, M.darkwood, { lw: 1.2, light: false, shade: false });
  line(ctx, [[-22, -2.6], [54, -2.6]], M.iron, 1.8);
  for (const [x, y] of [[23, -20], [28, -23], [33, -21.5], [38, -20.5], [30, -18.5]]) circle(ctx, x, y, 3.1, GOLD, { lw: 1.5, sd: 1, light: '#ffe9a0' });
  const cart = (c) => roundPath(c, [[17, -19, 1.5], [45, -19, 1.5], [42, -5, 2], [20, -5, 2]]);
  paint(ctx, cart, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
  line(ctx, [[18, -15.5], [44, -15.5]], col.dark, 1.2);
  circle(ctx, 24, -4, 3.4, M.iron, { sd: 1, lw: 2 });
  circle(ctx, 38, -4, 3.4, M.iron, { sd: 1, lw: 2 });

  // A pickaxe, left where somebody stopped for lunch.
  limb(ctx, [[-50, 0], [-38, -20]], 2.2, M.pale);
  paint(ctx, (c) => { c.moveTo(-45, -23); c.quadraticCurveTo(-38, -24, -31, -17); c.quadraticCurveTo(-37, -20.5, -39.5, -19.5); c.quadraticCurveTo(-42, -21, -45, -23); c.closePath(); }, M.steel, { lw: 1.8, sd: 1 });

  cracks(ctx, hurt, [[-40, -50, 30, 30], [14, -56, 28, 30]], 41);
}

const mineArt = {
  w: 120, h: 120,
  draw(ctx, p) { rising(ctx, p, 108, 80, (c) => goldMine(c, p), mineArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, -8, -76, 22, p.color, loop(p.time, 1.3), { w: 16, fh: 10 });
    // A lantern by the door, and the gold catching the light now and then.
    line(ctx, [[1, -35], [1, -30]], M.iron, 1);
    rrect(ctx, -2, -30, 6, 7, 1.5, '#ffcf5a', { lw: 1.6, light: false, sd: 1 });
    const tw = loop(p.time, 2.2);
    for (const [x, y, ph] of [[-22, -56, 0], [18, -50, 0.35], [33, -25, 0.7]]) {
      const u = loop(tw + ph, 1);
      if (u < 0.3) sparkle(ctx, x, y, 4.5 * Math.sin((u / 0.3) * Math.PI), '#fffbe0');
    }
    if (p.hurt > 0.4) smoke(ctx, -10, -40, p.time, p.hurt);
  },
};

// A market stall: a striped awning in the player color, a counter of good things, a shopkeeper
// with a mustache, and a cat who does not work here.
function market(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  // The shed at the back, the posts, and the sign on top.
  const shed = (c) => rrectPath(c, -44, -76, 88, 76, 2);
  paint(ctx, shed, M.pale, { sd: 3 });
  clipped(ctx, shed, (c) => { for (let x = -44 + 11; x < 44; x += 11) line(c, [[x, -76], [x, 0]], shade(M.pale, -0.25), 1.2); });
  paint(ctx, shed, null);
  rrect(ctx, -30, -116, 60, 18, 3, M.wood, { sd: 2.4 });
  limb(ctx, [[-20, -98], [-20, -92]], 2, M.darkwood);
  limb(ctx, [[20, -98], [20, -92]], 2, M.darkwood);
  at(ctx, -12, -107, 0, (c) => currency(c, 13));
  at(ctx, 12, -107, 0, (c) => crown(c, 0, 1, 4.8));
  at(ctx, 0, -107, 0, (c) => { line(c, [[-2.5, -3], [2.5, 3]], OUTLINE, 1.4); line(c, [[2.5, -3], [-2.5, 3]], OUTLINE, 1.4); });

  // The shopkeeper, leaning on the counter.
  at(ctx, 2, -25, 0, (c) => folk(c, {
    tunic: '#efe4c8', skin: SKIN.peach, hair: HAIR.brown, belt: null, beard: mustache, apron: true,
    overBody: (g, J) => rpoly(g, [[-5, -J.L.bodyH + 3], [6, -J.L.bodyH + 3], [8, 2], [-7, 2]], 2, col.light, { lw: 2, light: false }),
    hat: (g, H) => { ellipse(g, 0, -H.r * 0.9, H.r * 0.95, H.r * 0.45, col.main, { shade: col.dark }); },
  }, { ...idlePose(0), nearHand: [13, -27], farHand: [7, -3], eyes: 'happy', mouth: 'grin', headTilt: 0.06 }), 0.8);

  // The counter, and the goods on it.
  const counter = (c) => rrectPath(c, -50, -30, 100, 30, 2);
  paint(ctx, counter, M.wood, { sd: 3 });
  clipped(ctx, counter, (c) => { for (let y = -20; y < 0; y += 10) line(c, [[-50, y], [50, y]], shade(M.wood, -0.3), 1.2); });
  paint(ctx, counter, null);
  rrect(ctx, -53, -33, 106, 5, 2, M.darkwood, { light: false, sd: 1.4 });
  for (const [x, y] of [[-44, -36], [-38, -36], [-32, -36], [-41, -41], [-35, -41], [-38, -46]]) circle(ctx, x, y, 3.3, '#e0453a', { lw: 1.6, sd: 1, ld: 0.8 });
  ellipse(ctx, -22, -37, 6, 3.6, '#d99a52', { sd: 1.4 });
  ellipse(ctx, -19, -40.5, 5.5, 3.4, '#e0a85e', { sd: 1.4 });
  paint(ctx, (c) => { c.moveTo(30, -33); c.lineTo(30, -40); c.arc(22, -40, 8, 0, Math.PI * 1.55, false); c.lineTo(22, -40); c.closePath(); }, '#f2cf4a', { sd: 1.6, lw: 2 });
  paint(ctx, (c) => { c.moveTo(22, -40); c.lineTo(22, -48); c.arc(22, -40, 8, Math.PI * 1.5, Math.PI * 1.98, false); c.closePath(); }, '#ffe08a', { lw: 1.8, light: false, shade: false });
  cat(ctx, 41, -34, 0.9);

  // The awning: stripes of the player color and cream, with a scalloped edge.
  const awning = (c) => {
    c.moveTo(-50, -100); c.lineTo(50, -100); c.lineTo(58, -78);
    for (let i = 7; i >= 0; i--) { const x0 = -58 + (i + 1) * (116 / 8), x1 = -58 + i * (116 / 8); c.quadraticCurveTo((x0 + x1) / 2, -70, x1, -78); }
    c.closePath();
  };
  paint(ctx, awning, '#fff4dc', { shade: false, light: false, outline: false });
  clipped(ctx, awning, (c) => {
    for (let i = 0; i < 8; i += 2) {
      c.beginPath();
      c.moveTo(-50 + i * 12.5, -100); c.lineTo(-50 + (i + 1) * 12.5, -100); c.lineTo(-58 + (i + 1) * 14.5, -70); c.lineTo(-58 + i * 14.5, -70); c.closePath();
      c.fillStyle = col.main; c.fill();
    }
    c.fillStyle = alpha(OUTLINE, 0.18); c.fillRect(-60, -84, 120, 20);
  });
  paint(ctx, awning, null);
  limb(ctx, [[-50, 0], [-50, -78]], 3.4, M.darkwood);
  limb(ctx, [[50, 0], [50, -78]], 3.4, M.darkwood);

  cracks(ctx, hurt, [[-40, -70, 80, 30], [-46, -28, 90, 24]], 51);
}

const marketArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 112, 118, (c) => market(c, p), marketArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, -50, -100, 22, p.color, loop(p.time, 1.1), { w: 14, fh: 8, shape: 'pennant' });
    if (p.hurt > 0.4) smoke(ctx, 10, -80, p.time, p.hurt);
  },
};

// A pie, side on, sitting on x, y: a tin, a domed crust with a crimped edge, and two vents.
// o.slice takes a slice out of the front, cherries and all.
function pie(ctx, x, y, s = 1, o = {}) {
  at(ctx, x, y, 0, (c) => {
    rpoly(c, [[-8.5, -4], [8.5, -4], [6.8, 0], [-6.8, 0]], 1, M.steel, { lw: 2, light: false, sd: 1 });
    const crust = (cc) => { cc.moveTo(-9, -3.6); cc.quadraticCurveTo(-8, -11.5, 0, -11.5); cc.quadraticCurveTo(8, -11.5, 9, -3.6); cc.closePath(); };
    paint(c, crust, '#e9a95a', { shade: '#c27a36', light: '#ffd99c', sd: 1.8, ld: 1 });
    for (let i = -3; i <= 3; i++) dot(c, i * 2.5, -4.3, 0.9, '#b36a2c');
    line(c, [[-3, -9], [-1.6, -7.2]], '#9a5426', 1.2);
    line(c, [[1.4, -9.2], [2.8, -7.4]], '#9a5426', 1.2);
    if (o.slice) {
      poly(c, [[1.5, -3.8], [9, -3.8], [6.6, -10.4]], '#c8323a', { lw: 1.6, light: false, sd: 1 });
      dot(c, 5.4, -6, 1, '#ff8a8a');
    }
  }, s);
}

// A pretzel, hung by its top from x, y.
function pretzel(ctx, x, y) {
  at(ctx, x, y + 3.8, 0, (c) => {
    limb(c, [[-2.4, 2.6], [0, 0.4], [3.4, -0.6], [3.2, -2.8], [1.2, -3.2], [0, -1.8], [-1.2, -3.2], [-3.2, -2.8], [-3.4, -0.6], [0, 0.4], [2.4, 2.6], [0, 3.4], [-2.4, 2.6]], 1.7, '#b8692c', { smooth: true, lw: 1.3 });
    dot(c, -2.2, -2.4, 0.5, '#fffdf5');
    dot(c, 2.4, -1.4, 0.5, '#fffdf5');
    dot(c, 0.6, 2.9, 0.5, '#fffdf5');
  }, [1.3, 1]);
}

// A small dog who sits up very nicely beside the counter, in case of crumbs.
function goodDog(ctx, x, y) {
  const coat = '#d9a066', patch = '#8a5a34';
  at(ctx, x, y, 0, (c) => {
    limb(c, [[-5, -3.5], [-8.5, -6.5], [-8.6, -11]], 2.3, coat, { smooth: true });
    ellipse(c, -1.5, -4.2, 6, 4.4, coat, { sd: 1.4 });
    soft(c, [[-4, -5], [-1.5, -14.5], [3.8, -15], [4.6, -5]], coat, { sd: 1.6 });
    limb(c, [[3, -11.5], [7, -12.2], [7.6, -14.4]], 2.4, coat);
    ellipse(c, 2.5, -1.2, 3, 1.6, shade(coat, 0.15), { sd: 0.8, light: false });
    circle(c, 3.4, -19, 4.8, coat, { sd: 1.4 });
    ellipse(c, 7.4, -17.6, 3.1, 2.3, '#f6efe0', { sd: 0.8, light: false });
    dot(c, 10.2, -18.4, 1, OUTLINE);
    soft(c, [[0.5, -22.5], [-2.2, -21.5], [-2.8, -16], [-0.6, -15.4], [1.2, -19]], patch, { lw: 1.6, light: false });
    eyes(c, 5.6, -20, { gap: 0, r: 1 });
    ellipse(c, 7.6, -14.6, 1.1, 1.6, '#ff8fa3', { lw: 1, light: false, shade: false });
  });
}

// A snack bar: a kiosk under a striped tent roof in the player color, pies cooling on the counter,
// pretzels on a string, a bell for service, and a giant pie on the roof so nobody walks past.
// The baker wears a hat taller than his patience, and the dog is being extremely good.
function snackBar(ctx, p) {
  const col = p.color, hurt = p.hurt || 0;
  const rung = (p.active || 0) > 0.25;

  // The kiosk, in cream clapboards.
  const hut = (c) => rrectPath(c, -42, -82, 84, 82, 2);
  paint(ctx, hut, M.plaster, { sd: 3 });
  clipped(ctx, hut, (c) => { for (let y = -74; y < 0; y += 8) line(c, [[-42, y], [42, y]], shade(M.plaster, -0.2), 1.2); });
  paint(ctx, hut, null);
  flatStone(ctx, -44, -7, 88, 7, shade(M.stone, -0.05), { size: 7, sd: 2 });

  // The service window, and the baker in it.
  const hole = (c) => rrectPath(c, -31, -78, 62, 42, 2);
  paint(ctx, hole, '#4a3a36', { shade: false, light: false });
  clipped(ctx, hole, (c) => {
    at(c, 1, -31, 0, (g) => folk(g, {
      tunic: '#fffdf5', skin: SKIN.peach, hair: HAIR.brown, belt: null, trousers: '#efe4c8',
      overBody: (b, J) => rpoly(b, [[-5, -J.L.bodyH + 4], [6, -J.L.bodyH + 4], [8, 2], [-7, 2]], 2, '#f1ede4', { lw: 2, light: false }),
      beard: mustache,
      hat: (h, H) => {
        const r = H.r;
        rrect(h, -r * 0.8, -r * 1.25, r * 1.6, r * 0.6, 2, '#fffdf5', { lw: 2, light: false, sd: 1 });
        soft(h, [[-r * 0.85, -r * 1.1], [-r * 1.05, -r * 2.1], [-r * 0.3, -r * 2.5], [r * 0.4, -r * 2.4], [r * 1.05, -r * 2.0], [r * 0.85, -r * 1.1]], '#fffdf5', { sd: 1.6 });
      },
    }, { ...idlePose(0), nearHand: [11, -9], farHand: [-4, -6], eyes: 'happy', mouth: 'grin', headTilt: 0.05 }), 0.74);
  });
  paint(ctx, hole, null, { lw: 2.4 });

  // The front of the counter, painted in the player color so the whole stall says whose it is.
  const front = (c) => rrectPath(c, -42, -36, 84, 29, 1);
  paint(ctx, front, col.main, { shade: col.dark, light: col.light, sd: 2.6 });
  clipped(ctx, front, (c) => { for (let x = -30; x < 42; x += 12) line(c, [[x, -36], [x, -7]], col.dark, 1.2); });
  paint(ctx, front, null, { lw: 2.2 });
  // The counter, and three pies cooling on it. One is already missing a slice. Nobody knows how.
  rrect(ctx, -40, -38, 80, 5, 1.5, M.darkwood, { light: false, sd: 1.4 });
  // Pretzels on a string, swagged along the front.
  const sag = (u) => [lerp(-38, 38, u), -30 + Math.sin(u * Math.PI) * 7];
  line(ctx, [sag(0), sag(0.25), sag(0.5), sag(0.75), sag(1)], '#fff4dc', 1.4, { smooth: true });
  for (const u of [0.12, 0.31, 0.5, 0.69, 0.88]) { const [x, y] = sag(u); pretzel(ctx, x, y); }
  pie(ctx, -21, -38);
  pie(ctx, -2, -38);
  pie(ctx, 17, -38, 1, { slice: true });

  // The bell for service, on an iron bracket, with a pull cord.
  limb(ctx, [[42, -66], [50, -66], [51.5, -68.5]], 1.8, M.iron, { smooth: true, lw: 1.6 });
  at(ctx, 49, -66, rung ? 0.4 : 0, (c) => {
    line(c, [[0, 0], [0, 2.5]], M.iron, 1.2);
    paint(c, (cc) => { cc.moveTo(-4.6, 10); cc.quadraticCurveTo(-4.6, 2.5, 0, 2.5); cc.quadraticCurveTo(4.6, 2.5, 4.6, 10); cc.closePath(); }, GOLD, { lw: 1.8, sd: 1.2, light: '#ffe9a0' });
    rrect(c, -5.6, 9.2, 11.2, 2.2, 1, shade(GOLD, -0.08), { lw: 1.6, light: false, shade: false });
    circle(c, rung ? 1.6 : 0, 12.4, 1.5, M.iron, { lw: 1.3, light: false, shade: false });
    line(c, [[0, 13.5], [0.5, 22], [-0.5, 27]], M.rope, 1.1, { smooth: true });
  });
  if (rung) for (const a of [-0.5, 0, 0.5]) line(ctx, [[49 + Math.cos(a - 1.2) * 9, -60 + Math.sin(a - 1.2) * 9], [49 + Math.cos(a - 1.2) * 12, -60 + Math.sin(a - 1.2) * 12]], OUTLINE, 1.3);

  // The roof: a tent of stripes in the player color and cream, fanned from the top.
  const roof = (c) => { c.moveTo(-58, -80); c.lineTo(0, -108); c.lineTo(58, -80); c.closePath(); };
  paint(ctx, roof, '#fff4dc', { shade: false, light: false, outline: false });
  clipped(ctx, roof, (c) => {
    c.fillStyle = col.main;
    for (let i = -6; i < 6; i += 2) { c.beginPath(); c.moveTo(0, -108); c.lineTo(i * 9.67, -80); c.lineTo((i + 1) * 9.67, -80); c.closePath(); c.fill(); }
    c.fillStyle = alpha(OUTLINE, 0.16);
    c.beginPath(); c.moveTo(0, -108); c.lineTo(58, -80); c.lineTo(0, -80); c.closePath(); c.fill();
  });
  paint(ctx, roof, null);
  // The scalloped edge.
  for (let i = 0; i < 8; i++) {
    const x0 = -58 + i * 14.5, x1 = x0 + 14.5;
    paint(ctx, (c) => { c.moveTo(x0, -81); c.lineTo(x1, -81); c.quadraticCurveTo((x0 + x1) / 2, -65, x0, -81); c.closePath(); }, i % 2 ? '#fff4dc' : col.main, { shade: i % 2 ? false : col.dark, light: false, sd: 1.4, lw: 2 });
  }
  // The giant pie on top, which is the sign.
  pie(ctx, 0, -103, 1.45);

  goodDog(ctx, -48.5, 0);
  cracks(ctx, hurt, [[-38, -30, 30, 22], [10, -30, 28, 22], [-28, -100, 56, 14]], 61);
}

const snackBarArt = {
  w: 120, h: 140,
  draw(ctx, p) { rising(ctx, p, 116, 124, (c) => snackBar(c, p), snackBarArt); },
  live(ctx, p) {
    if ((p.built ?? 1) < 1) return;
    flagpole(ctx, -52, -82, 22, p.color, loop(p.time, 1.1), { w: 13, fh: 8, shape: 'pennant' });
    // Steam off the pies, which are still too hot to eat. Says the baker.
    for (const [x, k] of [[-21, 0], [-2, 0.33], [17, 0.66]]) {
      const u = loop(p.time + k * 1.6, 1.6);
      const y = -50 - u * 14;
      ctx.globalAlpha = Math.sin(u * Math.PI) * 0.8;
      line(ctx, [[x, y + 6], [x + 1.6 * Math.sin(u * 6), y + 3], [x - 1.2, y], [x + 0.8, y - 3]], '#ffffff', 1.5, { smooth: true });
      ctx.globalAlpha = 1;
    }
    if (p.hurt > 0.4) smoke(ctx, 18, -92, p.time, p.hurt);
  },
};

// ---------------------------------------------------------------------------------------------------
// Money and crest
// ---------------------------------------------------------------------------------------------------

function currency(ctx, size) {
  const r = size * 0.44;
  circle(ctx, 0, 0, r, GOLD, { lw: Math.max(1.2, size * 0.055), sd: r * 0.22, ld: r * 0.12, shade: '#c98d12', light: '#ffe9a0' });
  circle(ctx, 0, 0, r * 0.76, shade(GOLD, -0.06), { lw: Math.max(0.8, size * 0.025), shade: false, light: false, line: '#b07a10' });
  crown(ctx, 0, r * 0.05, r * 0.45);
}

function crest(ctx, size) {
  const s = size / 2;
  const shield = (c) => roundPath(c, [[-s * 0.78, -s * 0.85, s * 0.12], [s * 0.78, -s * 0.85, s * 0.12], [s * 0.78, -s * 0.05, s * 0.3], [0, s * 0.95, s * 0.12], [-s * 0.78, -s * 0.05, s * 0.3]]);
  paint(ctx, shield, '#5b7fa6', { lw: Math.max(1.2, size * 0.045), sd: s * 0.12 });
  clipped(ctx, shield, (c) => { c.fillStyle = '#c9d3de'; c.fillRect(0, -s, s, s * 2); });
  paint(ctx, shield, null, { lw: Math.max(1.2, size * 0.045) });
  crown(ctx, 0, -s * 0.05, s * 0.42);
}

export default {
  faction: 'men',
  units: { conscript: militia, archer: bowman, ram, catapult, cavalry: horseman, pikeman, knight, bard, veteran, mage },
  buildings: { keep: keepArt, barracks: barracksArt, tower: towerArt, mine: mineArt, special: marketArt, special2: snackBarArt, wall: wallGate('stone') },
  currency,
  crest,
};
