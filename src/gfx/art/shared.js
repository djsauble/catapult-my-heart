// Rigs and parts that every faction can share. Read src/gfx/draw.js (the ART GUIDE) first.
//
//   folk(ctx, look, pose)        a posable little person: body, head, hat, two arms, two legs, items
//   idlePose, walkPose, ...      poses for folk, driven by p.anim and p.t
//   beast(ctx, look, pose, rider) a four-legged animal: horses, stags, boars, foxes, wolves, goats
//   beastPose(p, o)              its idle, walk (a trot), and attack (rear, lunge, or butt)
//   wheel, rock, log, catapultArm     siege parts
//   stones, crenels, cone, gable, door, window, flagpole    building parts
//   rising, scaffold, cracks, smoke  half-built and hurt buildings
//   stubFaction(opts)            a whole stand-in faction, for placeholders until real art lands
//
// Units face right. Origin is the ground. Up is -y. "Near" means the side toward the viewer,
// drawn on top. "Far" means the side away, drawn first and a touch darker.

import {
  OUTLINE, TAU, clamp, lerp, ease, wave, strike, pull, loop, hash, shade, alpha, at, clipped,
  paint, rrect, ellipse, circle, poly, rpoly, soft, limb, line, beam, dot, head, flag, pole, motif,
  blob, roundPath, ellipsePath,
  LINE, THIN, even, eyes, mouth, banner, sparkle, glow, rrectPath, smoothPath, star,
} from '../draw.js';

// ---------------------------------------------------------------------------------------------------
// Shared colors. Factions have their own, but these are handy and keep things related.
// ---------------------------------------------------------------------------------------------------

export const SKIN = { pale: '#f7d8bf', peach: '#f2bd94', tan: '#d8975f', brown: '#a86a40', deep: '#734528' };
export const HAIR = { black: '#2f2622', brown: '#6b4226', ginger: '#c4622d', blond: '#e8bf5a', grey: '#b9b3ab', white: '#f1ede4' };
export const STEEL = '#a3b1bf';      // blue-grey steel
export const IRON = '#6c7784';       // darker, for pots and hoops
export const WOOD = '#a8703d';
export const DARKWOOD = '#7a4b28';
export const ROPE = '#c9a66b';
export const GOLD = '#f2c230';
export const STONE = '#a9adb3';
export const LINEN = '#efe4c8';

// ---------------------------------------------------------------------------------------------------
// folk: the posable little person
// ---------------------------------------------------------------------------------------------------

// Proportions and colors. Override any of them in your look object.
export const FOLK = {
  headR: 11.5,      // head radius. About 40% of the height is head.
  bodyW: 17, bodyH: 17,
  legLen: 10, legW: 5.2,
  armLen: 13, armW: 5,
  skin: SKIN.peach, hair: HAIR.brown,
  tunic: '#8c8c8c',  // the body fill. Usually the player color.
  sleeve: null,      // defaults to the tunic
  hand: null,        // defaults to the skin. Set for gloves or gauntlets.
  trousers: '#6a5a4c', boots: '#5a3a24',
  belt: null, buckle: GOLD, trim: null, sash: null, pattern: null,
  ear: 'round', nose: true, blush: true, headShape: null, eyeColor: null,
  // Hooks. Each is optional, and gets (ctx, J): J has L, P, and the joints in body space.
  //   back      behind everything (capes, quivers, wings)
  //   farItem   held in the far hand. ctx is at the hand, turned by P.farGrip. Up (-y) is "up the shaft".
  //   body      replaces the default tunic
  //   overBody  after the body, before the head (breastplates, sashes, beards that hang low)
  //   head      in HEAD space: replaces the round face entirely (snouts, golem faces, beaks).
//             Call draw.js head() yourself inside it if you only want to add to the face.
//   hairBack, hairFront, beard, hat   in HEAD space: origin at the head's middle, J.r is its radius
  //   beforeNear after the head, before the near arm (bowstrings, lutes)
  //   nearItem  held in the near hand, drawn under the hand (so the fist grips it)
  //   front     on top of everything
  //   boot      (ctx, x, y, near) replaces the default boot
  // farOver / nearOver: true draws that item over the hand instead (shields, mugs).
};

// The resting pose. Every pose helper starts from this. Hands and grips are in BODY space:
// origin at the hip, before lean. Feet are in sprite space: origin on the ground.
export const STAND = {
  x: 0, bob: 0,          // body offset: bob below 0 lifts it
  hip: null,             // [x, y] to place the hip exactly (riders)
  lean: 0,               // radians, above 0 leans forward
  squash: 0,             // above 0: shorter and wider. Below 0: taller and thinner.
  nearFoot: [3.5, 0], farFoot: [-3, 0],
  nearHand: [6, -3], farHand: [-5, -3],
  nearGrip: 0, farGrip: 0,   // the angle of what each hand holds. 0 is straight up.
  nearBend: 0, farBend: 0,   // which way the elbow goes: 0 picks, 1 or -1 forces
  slide: 0,              // slides held items along their shaft (pikes in a thrust)
  headTilt: 0, headX: 0, headY: 0,
  eyes: 'open',          // 'open' | 'shut' | 'happy'
  brow: 0, look: 0, mouth: 'smile',
  seated: false,         // a rider: only the near leg shows, bent over the mount's side
};

function elbowOf(s, h, l1, l2, bend) {
  const dx = h[0] - s[0], dy = h[1] - s[1], d = Math.hypot(dx, dy);
  if (d >= l1 + l2 - 0.05 || d < 0.05) return [(s[0] + h[0]) / 2, (s[1] + h[1]) / 2];
  const a = Math.atan2(dy, dx);
  const b = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const e1 = [s[0] + Math.cos(a + b) * l1, s[1] + Math.sin(a + b) * l1];
  const e2 = [s[0] + Math.cos(a - b) * l1, s[1] + Math.sin(a - b) * l1];
  if (bend > 0) return e1;
  if (bend < 0) return e2;
  // Elbows like to sit low and toward the back.
  const score = (e) => e[1] - e[0] * 0.5;
  return score(e1) >= score(e2) ? e1 : e2;
}

// A point d along a held item's shaft from the hand (d above 0 goes toward the butt, below 0
// toward the tip). Handy for putting the other hand on a two-handed weapon.
export function along(hand, grip, d) {
  return [hand[0] - Math.sin(grip) * d, hand[1] + Math.cos(grip) * d];
}

function defaultBoot(ctx, x, y, color) {
  ellipse(ctx, x + 1.3, y - 2, 3.9, 2.5, color, { sd: 1.1, ld: 0.9 });
}

function defaultBody(ctx, J) {
  const { L } = J;
  const w = L.bodyW, h = L.bodyH;
  const build = (c) => roundPath(c, [[-w * 0.4, -h], [w * 0.42, -h], [w * 0.56, 2.5], [-w * 0.52, 2.5]], 5);
  paint(ctx, build, L.tunic, { shade: L.tunicShade, light: L.tunicLight, outline: false });
  if (L.pattern) motif(ctx, build, L.pattern.kind, L.pattern.color, L.pattern.size ?? 5);
  clipped(ctx, build, (c) => {
    if (L.trim) { c.fillStyle = L.trim; c.fillRect(-w, -0.2, w * 2, 3); }
    if (L.sash) {
      c.beginPath(); c.moveTo(-w, -h - 2); c.lineTo(-w + 5, -h - 2); c.lineTo(w, -h * 0.2); c.lineTo(w, -h * 0.2 + 5); c.closePath();
      c.fillStyle = L.sash; c.fill();
    }
    if (L.belt) {
      const by = -h * 0.36;
      c.fillStyle = L.belt; c.fillRect(-w, by - 1.6, w * 2, 3.4);
      c.lineWidth = 0.8; c.strokeStyle = shade(L.belt, -0.35); c.strokeRect(-w, by - 1.6, w * 2, 3.4);
    }
  });
  if (L.belt && L.buckle) rrect(ctx, 2.6, -h * 0.36 - 2.2, 3.6, 4.4, 1, L.buckle, { lw: 1.3, light: false, shade: false });
  paint(ctx, build, null);
}

// Draw a little person. Returns J, the joints, in case you want to hang more things on them.
export function folk(ctx, look, pose = {}) {
  const L = { ...FOLK, ...look };
  const P = { ...STAND, ...pose };
  const sleeve = L.sleeve || L.tunic, hand = L.hand || L.skin;
  const hipS = P.hip || [P.x, -L.legLen + P.bob];
  const shY = -L.bodyH + 4.5;
  const J = {
    L, P, hip: hipS,
    nearShoulder: [2.4, shY], farShoulder: [-2.6, shY],
    head: [1 + P.headX, -L.bodyH - L.headR + 5 + P.headY],
    nearHand: P.nearHand, farHand: P.farHand,
  };
  const body = (fn) => at(ctx, hipS[0], hipS[1], P.lean, fn, P.squash ? [1 + P.squash, 1 - P.squash] : 1);
  const arm = (c, sh, hd, bend, fill) => {
    const el = elbowOf(sh, hd, L.armLen * 0.5, L.armLen * 0.5, bend);
    limb(c, [sh, el, hd], L.armW, fill);
  };
  const fist = (c, hd, fill) => circle(c, hd[0], hd[1], L.armW * 0.62, fill, { light: false, sd: 1.2 });
  const item = (c, fn, hd, grip) => at(c, hd[0], hd[1], grip, (cc) => {
    if (P.slide) cc.translate(0, P.slide);
    fn(cc, J);
  });

  // Behind it all, then the far arm.
  body((c) => {
    if (L.back) L.back(c, J);
    const farSleeve = shade(sleeve, -0.14);
    if (L.farItem && !L.farOver) item(c, L.farItem, P.farHand, P.farGrip);
    arm(c, J.farShoulder, P.farHand, P.farBend, farSleeve);
    fist(c, P.farHand, shade(hand, -0.1));
    if (L.farItem && L.farOver) item(c, L.farItem, P.farHand, P.farGrip);
  });

  // Legs.
  const boot = L.boot || ((c, x, y, near) => defaultBoot(c, x, y, near ? L.boots : shade(L.boots, -0.12)));
  if (P.seated) {
    const hx = hipS[0], hy = hipS[1];
    const knee = [hx + 6.5, hy + 1.5], foot = [hx + 5.5, hy + L.legLen + 1];
    limb(ctx, [[hx + 1, hy], knee, foot], L.legW + 0.6, L.trousers);
    boot(ctx, foot[0] - 0.5, foot[1] + 1.5, true);
  } else {
    const legTop = (side) => [hipS[0] + side * 2.6, hipS[1] + 0.5];
    const fF = P.farFoot, nF = P.nearFoot;
    limb(ctx, [legTop(-1), [fF[0], fF[1] - 2]], L.legW, shade(L.trousers, -0.14));
    boot(ctx, fF[0], fF[1], false);
    limb(ctx, [legTop(1), [nF[0], nF[1] - 2]], L.legW, L.trousers);
    boot(ctx, nF[0], nF[1], true);
  }

  // Body, head, and the near arm.
  body((c) => {
    if (L.body) L.body(c, J); else defaultBody(c, J);
    if (L.overBody) L.overBody(c, J);
    at(c, J.head[0], J.head[1], P.headTilt, (h) => {
      const H = { ...J, r: L.headR };
      if (L.hairBack) L.hairBack(h, H);
      if (L.head) L.head(h, H);
      else head(h, 0, 0, L.headR, L.skin, {
        ear: L.ear, nose: L.nose, blush: L.blush, shape: L.headShape, mouth: P.mouth,
        eyes: { shut: P.eyes === 'shut', happy: P.eyes === 'happy', brow: P.brow, look: P.look, ...(L.eyeColor ? { color: L.eyeColor, glint: false } : {}) },
      });
      if (L.hairFront) L.hairFront(h, H);
      if (L.beard) L.beard(h, H);
      if (L.hat) L.hat(h, H);
    });
    if (L.beforeNear) L.beforeNear(c, J);
    if (L.nearItem && !L.nearOver) item(c, L.nearItem, P.nearHand, P.nearGrip);
    arm(c, J.nearShoulder, P.nearHand, P.nearBend, sleeve);
    fist(c, P.nearHand, hand);
    if (L.nearItem && L.nearOver) item(c, L.nearItem, P.nearHand, P.nearGrip);
    if (L.front) L.front(c, J);
  });
  return J;
}

// ---------------------------------------------------------------------------------------------------
// Poses for folk. Each takes t (0..1) and options, and gives a pose you can change before drawing.
// Fields that start with _ are extras for you, not for folk: _s and _c are the walk's sine and
// cosine (to sway a held thing in step), _k is strike(t), _lower is how far a weapon is lowered.
// ---------------------------------------------------------------------------------------------------

// Breathing. 4 frames: up, middle, down, middle.
export function idlePose(t, o = {}) {
  const b = wave(t);
  return {
    ...STAND,
    bob: -0.4 - b * (o.breath ?? 0.7),
    squash: b * 0.025,
    nearHand: [6, -3 - b * 0.5], farHand: [-5, -3 - b * 0.5],
    headTilt: b * 0.02,
  };
}

// Two steps a loop. Feet trade places, the lifted foot rises, the body dips on contact and rises
// as the feet pass, and the arms swing against the legs.
export function walkPose(t, o = {}) {
  const a = t * TAU, s = Math.sin(a), c = Math.cos(a);
  const stride = o.stride ?? 4.8, lift = o.lift ?? 3.4, bounce = o.bounce ?? 1.7, swing = o.swing ?? 4.5;
  return {
    ...STAND,
    bob: -bounce * (0.5 + 0.5 * Math.cos(2 * a)),
    squash: -0.03 * Math.cos(2 * a),
    lean: o.lean ?? 0.07,
    nearFoot: [0.6 + s * stride, -Math.max(0, c) * lift],
    farFoot: [-0.6 - s * stride, -Math.max(0, -c) * lift],
    nearHand: [5 - s * swing, -3 - Math.abs(s) * 0.8],
    farHand: [-3 + s * swing, -3 - Math.abs(s) * 0.8],
    headTilt: s * 0.03,
    _s: s, _c: c,
  };
}

// A two-handed jab forward: spears, pitchforks, pikes. Lowers the weapon, winds back, thrusts.
// o.height: where the hands are (body space y). o.reach: how far the thrust goes.
export function thrustPose(t, o = {}) {
  const k = strike(t);
  const lower = t < 0.72 ? ease(t / 0.22) : 1 - ease((t - 0.72) / 0.28);
  const grip = lerp(o.restGrip ?? 0.06, o.aim ?? 1.52, lower);
  const hand = [lerp(o.restHand?.[0] ?? 6, 4, lower) + k * (o.reach ?? 7), lerp(o.restHand?.[1] ?? -5, o.height ?? -7, lower)];
  return {
    ...STAND,
    lean: k * 0.13, squash: k < 0 ? -k * 0.05 : -k * 0.03,
    nearFoot: [3.5 + Math.max(0, k) * 3.2, 0], farFoot: [-3 - Math.max(0, k) * 1.4, 0],
    nearHand: hand, nearGrip: grip,
    farHand: along(hand, grip, o.gripGap ?? 9), farGrip: grip,
    brow: lower > 0.2 ? 1 : 0, mouth: k > 0.45 ? 'open' : k < -0.4 ? 'grit' : 'flat',
    _k: k, _lower: lower,
  };
}

// An overhead chop or slash: swords, axes, clubs, hammers. Raised behind the head, brought down.
export function chopPose(t, o = {}) {
  const k = strike(t);
  // The grip goes from resting (about upright) to raised back, then whips forward and down.
  const rest = o.restGrip ?? 0.25;
  const grip = k < 0 ? lerp(rest, o.backGrip ?? -1.9, -k) : lerp(rest, o.hitGrip ?? 2.0, k);
  const hand = k < 0 ? [lerp(7, -1, -k), lerp(-4, -17, -k)] : [lerp(7, 13, k), lerp(-4, -6, k)];
  return {
    ...STAND,
    lean: k * 0.16, squash: k < 0 ? -k * 0.05 : -k * 0.03,
    nearFoot: [3.5 + Math.max(0, k) * 3, 0], farFoot: [-3 - Math.max(0, k), 0],
    nearHand: hand, nearGrip: grip,
    farHand: [lerp(-5, -7, Math.abs(k)), lerp(-3, -6, Math.abs(k))],
    brow: 1, mouth: k > 0.45 ? 'open' : k < -0.4 ? 'grit' : 'flat',
    _k: k,
  };
}

// An overhand throw: rocks, acorns, bottles. The throwing hand is the near one.
export function throwPose(t, o = {}) {
  const k = strike(t);
  const hand = k < 0 ? [lerp(5, -7, -k), lerp(-3, -16, -k)] : [lerp(5, 14, k), lerp(-3, -10, k)];
  return {
    ...STAND,
    lean: k * 0.15, squash: k < 0 ? -k * 0.05 : -k * 0.03,
    nearFoot: [3.5 + Math.max(0, k) * 2.5, 0], farFoot: [-3, 0],
    nearHand: hand, farHand: [lerp(-5, 8, -Math.min(0, k)), lerp(-3, -10, -Math.min(0, k))],
    brow: 1, mouth: k > 0.45 ? 'open' : 'flat',
    holding: t < 0.5,
    _k: k,
  };
}

// Shooting a bow held in the FAR hand, drawn with the near hand. Gives the pose plus
// bowHand, nock (where the near hand is), and drawn (0..1) for drawing the string.
export function bowPose(t, o = {}) {
  const raise = t < 0.75 ? ease(t / 0.14) : 1 - ease((t - 0.75) / 0.25);
  const drawn = pull(t, 0.5, 0.14);
  const released = t >= 0.5;
  const bowHand = [lerp(o.restX ?? 9, 12, raise), lerp(o.restY ?? -6, -10, raise)];
  let nock;
  if (!released) nock = [lerp(bowHand[0] - 2, -1, drawn), lerp(-4, -10.5, Math.max(drawn, raise))];
  else { const r = ease((t - 0.62) / 0.38); nock = [lerp(-7, 5, r), lerp(-14, -3, r)]; }   // the hand flies back, open
  return {
    ...STAND,
    lean: -drawn * 0.06 + (released && t < 0.62 ? -0.05 : 0),
    squash: -drawn * 0.02,
    nearFoot: [4.5, 0], farFoot: [-3.5, 0],
    farHand: bowHand, farGrip: lerp(0.05, -0.08, raise), farBend: 1,
    nearHand: nock, nearGrip: Math.PI / 2,
    brow: raise > 0.3 ? 0.7 : 0, look: 0.6, mouth: released && t < 0.65 ? 'o' : 'flat',
    drawn, released, raise,
  };
}

// ---------------------------------------------------------------------------------------------------
// Bows, arrows, and other things to hold
// ---------------------------------------------------------------------------------------------------

// A bow in grip space (up the bow is -y). The belly bulges forward (+x). size is half its height.
// Returns the two tips, for the string.
export function bow(ctx, size = 17, wood = WOOD, o = {}) {
  const s = size, bulge = o.bulge ?? s * 0.38;
  const pts = [[-1.5, -s], [bulge * 0.55, -s * 0.72], [bulge, -s * 0.2], [bulge, s * 0.2], [bulge * 0.55, s * 0.72], [-1.5, s]];
  limb(ctx, pts, o.w ?? 3.4, wood, { smooth: true });
  // Recurved tips, and a leather grip.
  limb(ctx, [[-1.5, -s], [-0.2, -s - 2.5]], 2.2, wood);
  limb(ctx, [[-1.5, s], [-0.2, s + 2.5]], 2.2, wood);
  rrect(ctx, bulge - 2.4, -3.5, 4.8, 7, 1.5, o.grip || '#6b4226', { light: false, lw: 1.6 });
  return [[-1.5, -s], [-1.5, s]];
}

// An arrow pointing up its own -y, nock at 0. Fletching in a color you like.
export function arrow(ctx, len = 24, o = {}) {
  limb(ctx, [[0, 0], [0, -len]], 1.6, o.shaft || '#d9b27c', { lw: 1.6 });
  poly(ctx, [[0, -len - 5], [2.4, -len + 0.5], [-2.4, -len + 0.5]], o.head || STEEL, { lw: 1.5, light: false });
  poly(ctx, [[0, 1], [2.6, 3.5], [2.6, -2], [0, -4]], o.fletch || '#f1ede4', { lw: 1.3, light: false, shade: false });
  poly(ctx, [[0, 1], [-2.6, 3.5], [-2.6, -2], [0, -4]], shade(o.fletch || '#f1ede4', -0.15), { lw: 1.3, light: false, shade: false });
}

// A string from tip to tip, pulled to a point if one is given. All points in the same space.
export function bowstring(ctx, tipA, tipB, nock = null) {
  line(ctx, nock ? [tipA, nock, tipB] : [tipA, tipB], '#f6efe0', 1.1);
}

// ---------------------------------------------------------------------------------------------------
// beast: four legs, a body, a neck, a head, and a tail. Horses, stags, boars, goats, foxes, wolves.
// ---------------------------------------------------------------------------------------------------

export const BEAST = {
  bodyLen: 36, bodyH: 17, legLen: 14, legW: 5.2,
  neckLen: 15, neckW: 9, neckAngle: -0.95,   // radians from forward; -PI/2 is straight up
  headLen: 15, headH: 9, headAngle: 0.55,     // the head points down-forward this much
  coat: '#b5763f', belly: null, mane: '#4a2c1a', hoof: '#3a2a20', muzzle: null, socks: null,
  ears: 'horse',     // 'horse' | 'pointy' | 'round' | 'none'
  tail: 'horse',     // 'horse' | 'short' | 'bushy' | 'none'
  maneStyle: 'horse',// 'horse' | 'none'
  blaze: null,       // a stripe down the face
  eyeR: 1.4,
  // Hooks, all optional: cloth(ctx, B) over the body (saddle blankets, barding),
  // headGear(ctx, B) in head space (head armor, antlers, a hat), extra(ctx, B) on top of it all.
  clothOver: false,  // true draws the cloth over the near legs too: long barding that hides them
};

// Gait and attack for a beast. o.attack: 'rear' | 'lunge' | 'butt'.
export function beastPose(p, o = {}) {
  const t = p.t || 0;
  if (p.anim === 'walk') {
    const a = t * TAU;
    return { bob: -1.4 * (0.5 + 0.5 * Math.cos(2 * a)), phase: t, swing: o.swing ?? 0.5, pitch: Math.sin(2 * a) * 0.015, neck: Math.sin(2 * a) * 0.05, tail: Math.sin(a) * 0.25 };
  }
  if (p.anim === 'attack') {
    const k = strike(t);
    const kind = o.attack || 'rear';
    if (kind === 'rear') return { bob: 0, pitch: k < 0 ? k * 0.22 : k * 0.04, front: k < 0 ? -k : 0, neck: k < 0 ? k * 0.3 : k * 0.12, tail: k * 0.4, k };
    if (kind === 'butt') return { bob: 0, x: k * 5, pitch: k > 0 ? k * 0.08 : k * 0.05, neck: k > 0 ? 0.55 * k : k * 0.2, tail: k * 0.3, k };
    return { bob: 0, x: k * 6, pitch: k * 0.05, neck: k * 0.2, tail: k * 0.3, k };
  }
  const b = wave(t);
  return { bob: b * 0.5, neck: b * 0.04, tail: b * 0.12, ear: b };
}

// Draws the beast. rider(ctx, seat) is drawn on its back, where seat is [x, y] in the beast's
// (pitched) space. Returns B, with the seat and head positions.
export function beast(ctx, look, pose = {}, rider = null) {
  const L = { ...BEAST, ...look };
  const P = { bob: 0, x: 0, pitch: 0, phase: 0, swing: 0, front: 0, neck: 0, tail: 0, ...pose };
  const len = L.bodyLen, bh = L.bodyH;
  const bodyY = -L.legLen - bh / 2 + 3;
  const pivot = P.pitch < 0 ? [-len * 0.34, 0] : [len * 0.3, 0];
  const B = { L, P };
  ctx.save();
  ctx.translate(P.x, P.bob);
  ctx.translate(pivot[0], pivot[1]); ctx.rotate(P.pitch); ctx.translate(-pivot[0], -pivot[1]);

  const legAt = (x, phase, near, isFront) => {
    const top = [x, bodyY + bh * 0.15];
    let ang = 0, lift = 0;
    if (P.swing) {
      const a = (P.phase + phase) * TAU;
      ang = Math.sin(a) * P.swing;
      lift = Math.max(0, Math.cos(a)) * 4.5;
    }
    if (isFront && P.front) { ang = 0.6 * P.front; lift = 7 * P.front; }
    const legLen = -top[1] - lift * 0.6;
    const foot = [top[0] + Math.sin(ang) * legLen, top[1] + Math.cos(ang) * legLen];
    const knee = [(top[0] + foot[0]) / 2 + (isFront ? -1 : 1) * lift * 0.5, (top[1] + foot[1]) / 2];
    const fill = near ? L.coat : shade(L.coat, -0.16);
    limb(ctx, [top, knee, foot], L.legW, fill);
    if (L.socks) limb(ctx, [[(knee[0] + foot[0]) / 2, (knee[1] + foot[1]) / 2], foot], L.legW, near ? L.socks : shade(L.socks, -0.14));
    rrect(ctx, foot[0] - 2.8, foot[1] - 2.6, 5.8, 3.6, 1.2, L.hoof, { light: false, sd: 1, lw: 2 });
  };
  const fx = len * 0.3, bx = -len * 0.3;
  // Far legs first. A trot: near-front with far-back, then far-front with near-back.
  legAt(fx - 3, 0.5, false, true);
  legAt(bx - 3, 0, false, false);

  // Tail.
  const tailBase = [-len * 0.47, bodyY - bh * 0.22];
  if (L.tail !== 'none') {
    at(ctx, tailBase[0], tailBase[1], 0.2 + P.tail, (c) => {
      if (L.tail === 'horse') soft(c, [[0, -2], [-6, 0], [-10, 8], [-9, 17], [-5, 20], [-4, 10], [1, 3]], L.mane, { sd: 2 });
      else if (L.tail === 'bushy') soft(c, [[0, -3], [-8, -6], [-15, -2], [-16, 6], [-9, 7], [-2, 4]], L.mane, { sd: 2 });
      else limb(c, [[0, 0], [-4, -3], [-6, -1]], 3.5, L.coat);
    });
  }

  // Body.
  const bodyBuild = (c) => roundPath(c, [[-len / 2, bodyY - bh / 2 + 1], [len / 2 - 2, bodyY - bh / 2], [len / 2, bodyY + bh / 2 - 2], [-len / 2 + 2, bodyY + bh / 2]], bh * 0.48);
  paint(ctx, bodyBuild, L.coat, { sd: 3 });
  if (L.belly) clipped(ctx, bodyBuild, (c) => { c.fillStyle = L.belly; c.beginPath(); ellipsePath(c, 0, bodyY + bh * 0.62, len * 0.4, bh * 0.35); c.fill(); });
  if (L.belly) paint(ctx, bodyBuild, null);

  // Neck and head.
  const neckBase = [len * 0.34, bodyY - bh * 0.1];
  const na = L.neckAngle + P.neck;
  const neckTop = [neckBase[0] + Math.cos(na) * L.neckLen, neckBase[1] + Math.sin(na) * L.neckLen];
  B.neckTop = neckTop;
  if (L.neckLen > 1) limb(ctx, [neckBase, neckTop], L.neckW, L.coat);
  const ha = L.headAngle + P.neck * 0.6;
  at(ctx, neckTop[0], neckTop[1], ha, (c) => {
    const hl = L.headLen, hh = L.headH;
    // Ears behind the head.
    if (L.ears === 'horse') { rpoly(c, [[-1, -hh * 0.4], [-2.5, -hh - 4.5], [2.5, -hh * 0.5]], 1, L.coat, { light: false }); }
    else if (L.ears === 'pointy') { rpoly(c, [[-2, -hh * 0.3], [-1, -hh - 6], [4, -hh * 0.4]], 1, L.coat, { light: false }); }
    else if (L.ears === 'round') { circle(c, 0, -hh * 0.55, 3, L.coat, { light: false }); }
    const hb = (cc) => roundPath(cc, [[-3, -hh * 0.55], [hl * 0.55, -hh * 0.5], [hl, -hh * 0.05], [hl - 0.5, hh * 0.45], [hl * 0.35, hh * 0.55], [-3, hh * 0.35]], hh * 0.42);
    paint(c, hb, L.coat, { sd: 2.4 });
    if (L.muzzle) {
      clipped(c, hb, (cc) => { cc.fillStyle = L.muzzle; cc.beginPath(); ellipsePath(cc, hl - 1, hh * 0.15, hl * 0.3, hh * 0.6); cc.fill(); });
      paint(c, hb, null);
    }
    if (L.blaze) clipped(c, hb, (cc) => { line(cc, [[1, -hh * 0.5], [hl * 0.8, -hh * 0.1]], L.blaze, 2.6); });
    if (L.blaze) paint(c, hb, null);
    dot(c, hl * 0.32, -hh * 0.1, L.eyeR, OUTLINE);
    dot(c, hl * 0.32 - L.eyeR * 0.3, -hh * 0.1 - L.eyeR * 0.4, L.eyeR * 0.35, '#ffffff');
    dot(c, hl - 2.2, hh * 0.12, 0.9, shade(L.muzzle || L.coat, -0.5));
    B.headLen = hl;
    if (L.headGear) L.headGear(c, B);
  });

  // Mane down the back of the neck.
  if (L.maneStyle === 'horse') {
    const n = 4;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const x = lerp(neckBase[0] - 2, neckTop[0] - 1, u), y = lerp(neckBase[1] - 3, neckTop[1] - 3, u);
      ellipse(ctx, x - 2, y, 3.2, 2.4, L.mane, { light: false, sd: 1, rot: na });
    }
    soft(ctx, [[neckTop[0] - 1, neckTop[1] - 7], [neckTop[0] + 4, neckTop[1] - 6], [neckTop[0] + 1, neckTop[1] - 2]], L.mane, { light: false });
  }

  if (L.cloth && !L.clothOver) L.cloth(ctx, { ...B, bodyY, len, bh });

  // Near legs.
  legAt(fx, 0, true, true);
  legAt(bx, 0.5, true, false);
  if (L.cloth && L.clothOver) L.cloth(ctx, { ...B, bodyY, len, bh });

  B.seat = [-len * 0.06, bodyY - bh / 2 + 1];
  if (rider) rider(ctx, B.seat, B);
  if (L.extra) L.extra(ctx, B);
  ctx.restore();
  return B;
}

// A saddle blanket in the player color, for beast look.cloth.
export function saddleCloth(color, o = {}) {
  return (ctx, B) => {
    const y = B.bodyY - B.bh / 2 - 1, w = o.w ?? B.len * 0.46, h = o.h ?? B.bh * 0.85;
    const x = -B.len * 0.06 - w / 2;
    rpoly(ctx, [[x, y], [x + w, y], [x + w - 1, y + h], [x + 1, y + h]], 3, color.main, { shade: color.dark, sd: 2.4 });
    line(ctx, [[x + 2, y + h - 2.2], [x + w - 3, y + h - 2.2]], o.trim || GOLD, 1.6);
  };
}

// ---------------------------------------------------------------------------------------------------
// Siege parts
// ---------------------------------------------------------------------------------------------------

// A wooden wheel. spin is the turn of the spokes in radians. o.spokes, o.rim, o.hub.
export function wheel(ctx, x, y, r, spin = 0, o = {}) {
  const wood = o.wood || WOOD, n = o.spokes ?? 6;
  circle(ctx, x, y, r, o.rim || DARKWOOD, { sd: 2, ld: 1.2 });
  circle(ctx, x, y, r - 2.6, shade(wood, -0.38), { light: false, shade: false, lw: 1.4 });
  at(ctx, x, y, spin, (c) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      limb(c, [[0, 0], [Math.cos(a) * (r - 2.4), Math.sin(a) * (r - 2.4)]], 1.8, wood, { lw: 1.4 });
    }
  });
  circle(ctx, x, y, Math.max(1.8, r * 0.26), o.hub || IRON, { sd: 1, ld: 0.8, lw: 1.8 });
}

// A lumpy rock. The same lumps for the same seed.
export function rock(ctx, x, y, r, color = '#9a9389', seed = 3) {
  paint(ctx, (c) => {
    const pts = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU, k = 0.82 + hash(seed + i) * 0.3;
      pts.push([x + Math.cos(a) * r * k, y + Math.sin(a) * r * k * 0.9]);
    }
    roundPath(c, pts, r * 0.35);
  }, color, { sd: r * 0.35, ld: Math.min(1.4, r * 0.2) });
}

// A log from one point to another, r thick, with bark lines and a ringed end at the second point.
export function log(ctx, x1, y1, x2, y2, r, color = WOOD, o = {}) {
  const a = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1);
  at(ctx, x1, y1, a, (c) => {
    rrect(c, 0, -r, len, r * 2, r * 0.7, color, { sd: r * 0.45 });
    for (let i = 1; i < 4; i++) line(c, [[len * i / 4 - 3, -r * 0.35 + (i % 2)], [len * i / 4 + 3, -r * 0.3 + (i % 2)]], shade(color, -0.3), 1);
    if (o.end !== false) {
      ellipse(c, len, 0, r * 0.45, r, shade(color, 0.25), { light: false, sd: 1 });
      ellipse(c, len, 0, r * 0.2, r * 0.45, shade(color, 0.05), { outline: false, light: false, shade: false });
    }
  });
}

// A throwing arm on a pivot. angle 0 points straight up; below 0 leans back. len to the cup.
// payload(ctx) draws whatever sits in the cup (origin at the cup). Returns the cup's position.
export function catapultArm(ctx, px, py, angle, len, o = {}) {
  const tip = [px + Math.sin(angle) * len, py - Math.cos(angle) * len];
  limb(ctx, [[px, py], tip], o.w ?? 4.6, o.wood || WOOD, { light: true });
  at(ctx, tip[0], tip[1], angle, (c) => {
    // A cup that opens upward and forward.
    paint(c, (cc) => { cc.moveTo(-6, -3); cc.quadraticCurveTo(-6, 5, 0, 5); cc.quadraticCurveTo(6, 5, 6, -3); cc.closePath(); }, o.cup || DARKWOOD, { sd: 1.6 });
    if (o.payload) o.payload(c);
  });
  circle(ctx, px, py, 3, o.hub || IRON, { sd: 1, lw: 2 });
  return tip;
}

// ---------------------------------------------------------------------------------------------------
// Building parts
// ---------------------------------------------------------------------------------------------------

// Mortar lines for a block wall, clipped to a shape. s is the block height.
export function stones(ctx, build, x0, y0, x1, y1, o = {}) {
  const s = o.size ?? 8, w = o.width ?? s * 1.7, color = o.color || alpha(OUTLINE, 0.35);
  clipped(ctx, build, (c) => {
    c.strokeStyle = color;
    c.lineWidth = o.lw ?? 1.1;
    c.lineCap = 'round';
    c.beginPath();
    for (let y = y1, r = 0; y > y0; y -= s, r++) {
      c.moveTo(x0, y); c.lineTo(x1, y);
      for (let x = x0 + ((r % 2) ? w / 2 : 0) + hash(r) * 2; x < x1; x += w) { c.moveTo(x, y); c.lineTo(x, y - s); }
    }
    c.stroke();
  });
}

// Merlons along a wall top: the teeth of a castle. x is the left end, y the wall top.
export function crenels(ctx, x, y, w, fill, o = {}) {
  const mw = o.merlon ?? 9, gap = o.gap ?? 6, h = o.h ?? 8, n = Math.max(1, Math.floor((w + gap) / (mw + gap)));
  const used = n * mw + (n - 1) * gap, x0 = x + (w - used) / 2;
  for (let i = 0; i < n; i++) {
    if (o.missing && o.missing(i)) continue;
    rrect(ctx, x0 + i * (mw + gap), y - h, mw, h + 2, 1.5, fill, { sd: 2 });
  }
}

// A cone roof with rows of shingles. baseY is the eave, h its height. The tip is at baseY - h.
export function cone(ctx, cx, baseY, w, h, fill, o = {}) {
  const build = (c) => { c.moveTo(cx, baseY - h); c.quadraticCurveTo(cx + w * 0.22, baseY - h * 0.45, cx + w / 2, baseY); c.quadraticCurveTo(cx, baseY + w * 0.12, cx - w / 2, baseY); c.quadraticCurveTo(cx - w * 0.22, baseY - h * 0.45, cx, baseY - h); c.closePath(); };
  paint(ctx, build, fill, { shade: o.shade ?? shade(fill, -0.22), light: o.light, sd: w * 0.16, ld: 2 });
  clipped(ctx, build, (c) => {
    const rows = o.rows ?? 4;
    for (let i = 1; i <= rows; i++) {
      const y = baseY - h + (h * i) / (rows + 0.6);
      const half = (w / 2) * ((y - (baseY - h)) / h) * 1.05;
      line(c, [[cx - half, y], [cx, y + 2.2], [cx + half, y]], shade(fill, -0.3), 1.2, { smooth: true });
    }
  });
  paint(ctx, build, null);
}

// A gable roof seen from the end: a triangle with overhanging eaves and shingle rows.
export function gable(ctx, cx, baseY, w, h, fill, o = {}) {
  const pts = [[cx - w / 2, baseY, 2], [cx, baseY - h, 3], [cx + w / 2, baseY, 2]];
  const build = (c) => roundPath(c, pts, 2);
  paint(ctx, build, fill, { shade: o.shade ?? shade(fill, -0.2), sd: w * 0.08, ld: 2 });
  clipped(ctx, build, (c) => {
    const rows = o.rows ?? 4;
    for (let i = 1; i <= rows; i++) {
      const y = baseY - h + (h * i) / (rows + 0.4);
      const half = (w / 2) * ((y - (baseY - h)) / h);
      line(c, [[cx - half, y], [cx + half, y]], shade(fill, -0.3), 1.2);
      for (let x = cx - half + ((i % 2) ? 4 : 8); x < cx + half; x += 8) line(c, [[x, y], [x, y - h / (rows + 0.4) + 1]], shade(fill, -0.25), 0.9);
    }
  });
  paint(ctx, build, null);
}

// An arched door with planks, an iron ring, and a step.
export function door(ctx, x, y, w, h, o = {}) {
  const wood = o.wood || DARKWOOD;
  const build = (c) => { c.moveTo(x - w / 2, y); c.lineTo(x - w / 2, y - h + w / 2); c.arc(x, y - h + w / 2, w / 2, Math.PI, 0); c.lineTo(x + w / 2, y); c.closePath(); };
  paint(ctx, build, wood, { sd: 2.4 });
  clipped(ctx, build, (c) => { for (let i = 1; i < 3; i++) line(c, [[x - w / 2 + (w * i) / 3, y], [x - w / 2 + (w * i) / 3, y - h]], shade(wood, -0.3), 1.1); });
  paint(ctx, build, null);
  if (o.ring !== false) circle(ctx, x + w * 0.22, y - h * 0.42, 1.4, GOLD, { lw: 1.2, shade: false, light: false });
}

// A window: dark glass, a glint, an optional flower box (o.flowers) and shutters (o.shutters).
export function window(ctx, x, y, w, h, o = {}) {
  const frame = o.frame || DARKWOOD;
  if (o.shutters) {
    rrect(ctx, x - w / 2 - w * 0.45, y - h, w * 0.45, h, 1, o.shutters, { lw: 2 });
    rrect(ctx, x + w / 2, y - h, w * 0.45, h, 1, o.shutters, { lw: 2 });
  }
  const build = (c) => { c.moveTo(x - w / 2, y); c.lineTo(x - w / 2, y - h + w / 2); c.arc(x, y - h + w / 2, w / 2, Math.PI, 0); c.lineTo(x + w / 2, y); c.closePath(); };
  paint(ctx, build, o.glass || '#3c3a4a', { shade: false, light: false, lw: 2.4, line: OUTLINE });
  if (o.lit) clipped(ctx, build, (c) => { c.fillStyle = o.lit; c.fillRect(x - w, y - h, w * 2, h); });
  line(ctx, [[x - w * 0.15, y - h + 2.5], [x - w * 0.25, y - h * 0.45]], alpha('#ffffff', 0.55), 1.2);
  if (o.cross !== false && w > 6) { line(ctx, [[x, y - h + 1], [x, y]], frame, 1.2); line(ctx, [[x - w / 2, y - h * 0.45], [x + w / 2, y - h * 0.45]], frame, 1.2); }
  if (o.flowers) {
    rrect(ctx, x - w / 2 - 2, y - 1, w + 4, 4, 1, WOOD, { lw: 1.8 });
    for (let i = 0; i < 3; i++) circle(ctx, x - w / 2 + 1 + (i * (w - 2)) / 2, y - 2.5, 1.9, o.flowers[i % o.flowers.length], { lw: 1.2, light: false, shade: false });
  }
}

// A pole with a waving flag. Use in live(): phase from loop(p.time, 1.2).
export function flagpole(ctx, x, baseY, h, color, phase, o = {}) {
  pole(ctx, x, baseY - h, baseY, { w: o.poleW ?? 2.2 });
  flag(ctx, x + 1, baseY - h + 1, o.w ?? 18, o.fh ?? 11, color.main || color, phase, { shape: o.shape || 'swallowtail', dark: color.dark, light: color.light, emblem: o.emblem });
}

// ---------------------------------------------------------------------------------------------------
// Half-built and hurt
// ---------------------------------------------------------------------------------------------------

// Poles and planks over a building being built. w wide, from the ground up to h.
// o.ceiling is the highest y anything may reach (a negative number): a brace that would poke
// past it stops there instead, at the same slant.
export function scaffold(ctx, w, h, o = {}) {
  const wood = o.wood || '#c99a5e';
  const ceiling = o.ceiling ?? -Infinity;
  const posts = [-w / 2, -w / 6, w / 6, w / 2];
  for (const x of posts) limb(ctx, [[x, 2], [x, -h]], 2.4, wood);
  for (let y = -14; y > -h + 4; y -= 22) {
    beam(ctx, -w / 2 - 4, y, w / 2 + 4, y, 3.4, wood, { sd: 1, ld: 0.8 });
    for (let i = 0; i < posts.length - 1; i++) {
      // The brace climbs 20 over a bay. Its round end adds 0.65, and 0.35 more is for luck.
      const rise = Math.min(20, y - ceiling - 1);
      if (rise <= 0) continue;
      line(ctx, [[posts[i], y], [posts[i] + (posts[i + 1] - posts[i]) * (rise / 20), y - rise]], shade(wood, -0.2), 1.3);
    }
  }
}

// The roomiest of the spec's boxes that a building w wide could be drawn in. Up to 110 wide it
// might be a tower (170 tall) or anything else (120 wide), so the guess is 120 x 170. Up to 120 it
// is not a tower, so 120 x 140. Wider than that, it is a keep: 240 x 260. rising() guesses with
// this when it is not told the box. The guess is never smaller than the real box, so it never
// trims anything that used to show.
function roomiestBox(w) {
  if (w <= 110) return { w: 120, h: 170 };
  if (w <= 120) return { w: 120, h: 140 };
  return { w: 240, h: 260 };
}

// Draws a building that rises from the ground as p.built goes 0 to 1. fn(ctx) draws the whole
// building; h is its full height and w its width. Below 1 you get a cleared plot, the building
// cut off at its current height, and scaffolding, a bucket on a rope, and a lunch on a plank.
// box ({ w, h }, the art entry's box) keeps the dirt and the scaffolding inside it, because the
// sprite cache cuts off anything outside. Pass it to be exact. Leave it out and it is guessed
// from w, which is right for keeps, and for anything as wide as its box.
export function rising(ctx, p, w, h, fn, box = roomiestBox(w)) {
  const built = clamp(p.built ?? 1);
  if (built >= 1) { fn(ctx); return; }
  // Room each side of the middle, and the top of the box (a negative y).
  const room = box.w / 2, ceiling = -(box.h - 12);
  // The plot: a mound of dirt and a string outline on stakes. The mound is a bit wider than the
  // building, if the box has room. Its outline adds 1.25, so it stops 1.5 short of the edge.
  ellipse(ctx, 0, 1, Math.min(w * 0.58, room - 1.5), 6, '#b08a5a', { light: false, sd: 2 });
  const shown = Math.max(0, (built - 0.12) / 0.88);
  if (shown > 0) {
    const top = -h * shown;
    clipped(ctx, (c) => c.rect(-w, top, w * 2, h + 20), fn);
    const edge = Math.min(w / 2, room - 1);
    line(ctx, [[-edge, top], [edge, top]], alpha(OUTLINE, 0.6), 1.6);
  } else {
    for (const x of [-w / 2.4, w / 2.4]) limb(ctx, [[x, 2], [x, -8]], 2, '#c99a5e');
    line(ctx, [[-w / 2.4, -7], [w / 2.4, -7]], '#f6efe0', 1);
  }
  // The posts' round tops reach 2.45 over sh, so they stop short of the ceiling by that much.
  const sh = Math.min(Math.max(24, h * Math.min(1, shown + 0.22)), -ceiling - 2.5);
  scaffold(ctx, w * 0.9, sh, { ceiling });
  // A bucket on a rope, and a lunch somebody left on a plank.
  line(ctx, [[w * 0.32, -sh + 2], [w * 0.32, -sh * 0.55]], ROPE, 1.2);
  rpoly(ctx, [[w * 0.32 - 3.5, -sh * 0.55], [w * 0.32 + 3.5, -sh * 0.55], [w * 0.32 + 2.6, -sh * 0.55 + 5], [w * 0.32 - 2.6, -sh * 0.55 + 5]], 1, IRON, { lw: 1.8 });
  ellipse(ctx, -w * 0.3, -18.5, 3.2, 2, '#e9c27a', { lw: 1.6, light: false });
}

// Cracks for a hurt building. hurt 0..1. areas: [[x, y, w, h], ...] where cracks may go.
export function cracks(ctx, hurt, areas, seed = 1) {
  if (hurt < 0.15 || !areas.length) return;
  const n = Math.ceil(hurt * 5);
  for (let i = 0; i < n; i++) {
    const a = areas[i % areas.length];
    const x = a[0] + hash(seed + i * 5) * a[2], y = a[1] + hash(seed + i * 9) * a[3];
    const len = 6 + hash(seed + i) * 8;
    const pts = [[x, y]];
    let px = x, py = y;
    for (let j = 0; j < 4; j++) { px += (hash(seed + i * 13 + j) - 0.5) * 7; py += len / 4; pts.push([px, py]); }
    line(ctx, pts, alpha(OUTLINE, 0.85), 1.5);
    if (hurt > 0.5) line(ctx, [pts[2], [pts[2][0] + 4, pts[2][1] + 2]], alpha(OUTLINE, 0.85), 1.2);
  }
  if (hurt > 0.6) {
    // Soot.
    for (let i = 0; i < 3; i++) {
      const a = areas[i % areas.length];
      ctx.beginPath();
      ellipsePath(ctx, a[0] + hash(seed + 40 + i) * a[2], a[1] + hash(seed + 50 + i) * a[3], 6, 4);
      ctx.fillStyle = alpha('#3b332e', 0.25);
      ctx.fill();
    }
  }
}

// Smoke puffs rising from x, y. For live(): it loops by itself. amount 0..1.
export function smoke(ctx, x, y, time, amount = 1, color = '#8f8a86') {
  const n = 3;
  for (let i = 0; i < n; i++) {
    const u = loop(time + i / n * 1.8, 1.8);
    const r = (3 + u * 7) * (0.6 + amount * 0.5);
    ctx.globalAlpha = (1 - u) * 0.75;
    circle(ctx, x + Math.sin(u * 5 + i) * 3 + u * 6, y - u * 30, r, color, { lw: 1.6, light: false, sd: r * 0.3 });
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------------------------------
// stubFaction: a whole stand-in faction from a few colors. Placeholder files use this until the
// real art lands, so the game is playable from the first day. Real art should not use it.
// ---------------------------------------------------------------------------------------------------

export function stubFaction(o) {
  const skin = o.skin || SKIN.peach, cloth = o.cloth || '#8a8a8a', metal = o.metal || STEEL, wood = o.wood || WOOD;
  const lookFor = (p, extra = {}) => ({ skin, ear: o.ear || 'round', hair: o.hair || HAIR.brown, tunic: p.color.main, trousers: cloth, boots: shade(cloth, -0.3), belt: wood, ...extra });
  const hat = (c, H) => paint(c, (cc) => { cc.moveTo(-H.r * 1.05, -H.r * 0.2); cc.quadraticCurveTo(0, -H.r * 1.8, H.r * 1.05, -H.r * 0.2); cc.closePath(); }, o.hat || metal);
  const spear = (c) => { limb(c, [[0, 12], [0, -30]], 2.4, wood); poly(c, [[0, -38], [3, -30], [-3, -30]], metal, { lw: 1.8 }); };
  const club = (c) => { limb(c, [[0, 6], [0, -16]], 3.5, wood); circle(c, 0, -18, 5, wood); };
  const person = (extra = {}, item = spear, attack = thrustPose, s = 1) => ({
    w: Math.round(80 * s), h: Math.round(86 * s),
    draw(ctx, p) {
      const pose = p.anim === 'walk' ? walkPose(p.t) : p.anim === 'attack' ? attack(p.t) : idlePose(p.t);
      if (p.anim !== 'attack' && item === spear) { pose.nearHand = [7, -6]; pose.nearGrip = 0.1; }
      at(ctx, 0, 0, 0, (c) => folk(c, { ...lookFor(p, extra), hat: extra.hat === undefined ? hat : extra.hat, nearItem: item }, pose), s);
    },
  });
  const archer = {
    w: 80, h: 80,
    draw(ctx, p) {
      const pose = p.anim === 'attack' ? bowPose(p.t) : p.anim === 'walk' ? { ...walkPose(p.t), farHand: [9, -6] } : { ...idlePose(p.t), farHand: [9, -6] };
      let tips = null;
      folk(ctx, {
        ...lookFor(p), hat,
        farItem: (c) => { bow(c, 16, wood); },
        beforeNear: (c, J) => {
          const g = J.P.farGrip, hd = J.P.farHand;
          tips = [along(hd, g, 16), along(hd, g, -16)].map((q) => [q[0] - Math.cos(g) * 1.5, q[1] - Math.sin(g) * 1.5]);
          bowstring(c, tips[0], tips[1], pose.drawn > 0.05 ? J.P.nearHand : null);
        },
        nearItem: p.anim === 'attack' && !pose.released ? (c) => arrow(c, 22) : null,
      }, pose);
    },
  };
  const mount = {
    w: 100, h: 92,
    draw(ctx, p) {
      const bp = beastPose(p);
      beast(ctx, { coat: o.mount || '#8a6a4a', mane: shade(o.mount || '#8a6a4a', -0.4), cloth: saddleCloth(p.color), ears: o.mountEars || 'pointy', tail: 'bushy', maneStyle: 'none', headAngle: 0.3, neckAngle: -0.7 }, bp, (c, seat) => {
        const rp = p.anim === 'attack' ? thrustPose(p.t) : idlePose(0);
        at(c, seat[0], seat[1], 0, (cc) => folk(cc, { ...lookFor(p), hat, nearItem: spear }, { ...rp, hip: [0, 0], seated: true, nearFoot: [0, 0], farFoot: [0, 0], nearGrip: p.anim === 'attack' ? rp.nearGrip : 0.4, nearHand: p.anim === 'attack' ? rp.nearHand : [7, -6] }), 0.85);
      });
    },
  };
  const siege = (kind) => ({
    w: 100, h: 84,
    draw(ctx, p) {
      const spin = p.anim === 'walk' ? p.t * TAU : 0, k = p.anim === 'attack' ? strike(p.t) : 0;
      beam(ctx, -30, -12, 28, -12, 6, wood);
      if (kind === 'ram') {
        rpoly(ctx, [[-32, -34], [26, -34], [20, -48], [-26, -48]], 3, p.color.main, { shade: p.color.dark });
        limb(ctx, [[-18, -34], [-18, -14]], 3, wood); limb(ctx, [[16, -34], [16, -14]], 3, wood);
        log(ctx, -26 + k * 7, -24, 34 + k * 7, -24, 5.5, shade(wood, -0.1));
        circle(ctx, 36 + k * 7, -24, 6, metal);
      } else {
        limb(ctx, [[-4, -14], [-4, -40]], 4, wood); limb(ctx, [[-4, -40], [10, -14]], 3.6, wood);
        const ang = p.anim === 'attack' ? (k > 0 ? lerp(-1.25, 0.3, k) : -1.25 - k * 0.12) : -1.25;
        catapultArm(ctx, -4, -16, ang, 40, { payload: p.anim !== 'attack' || p.t < 0.5 ? (c) => rock(c, 0, -3, 5) : null });
        flag(ctx, -4, -46, 14, 9, p.color.main, p.t, { shape: 'pennant' });
      }
      wheel(ctx, -18, -9, 9, spin, { wood });
      wheel(ctx, 16, -9, 9, spin, { wood });
    },
  });
  const units = {
    conscript: person(),
    archer,
    cavalry: mount,
    ram: siege('ram'),
    catapult: siege('catapult'),
  };
  for (const [key, spec] of Object.entries(o.specials || {})) {
    units[key] = person({ headR: 11.5 * (spec.head ?? 1), hat: spec.hat === false ? null : undefined, skin: spec.skin || skin }, spec.item === 'club' ? club : spear, spec.item === 'club' ? chopPose : thrustPose, spec.scale ?? 1);
  }
  const roofed = (w, h, roofH, body) => ({
    w, h,
    draw(ctx, p) {
      rising(ctx, p, w * 0.8, h - 14, (c) => {
        rrect(c, -w * 0.36, -(h - roofH - 16), w * 0.72, h - roofH - 16, 3, body);
        gable(c, 0, -(h - roofH - 16) + 2, w * 0.86, roofH, p.color.main);
        door(c, 0, 0, 12, 18);
      });
      cracks(ctx, p.hurt || 0, [[-w * 0.3, -(h - roofH - 16), w * 0.6, h - roofH - 26]], 4);
    },
  });
  return {
    faction: o.faction,
    units,
    buildings: {
      keep: roofed(240, 260, 110, o.wall || STONE),
      barracks: roofed(120, 130, 50, o.wall || LINEN),
      tower: {
        w: 110, h: 170,
        draw(ctx, p) {
          rising(ctx, p, 50, 150, (c) => {
            rrect(c, -18, -110, 36, 110, 3, o.wall || STONE);
            cone(c, 0, -106, 54, 44, p.color.main);
          });
        },
      },
      mine: {
        w: 120, h: 120,
        draw(ctx, p) {
          rising(ctx, p, 100, 70, (c) => {
            blob(c, 0, -26, 50, 30, o.rock || '#9a8f80', { seed: 2 });
            door(c, 0, 0, 22, 28, { wood: '#3a3030' });
            flagpole(c, 26, -46, 30, p.color, 0.2);
          });
        },
      },
      special: roofed(120, 140, 60, o.wall || LINEN),
    },
    currency(ctx, size) { circle(ctx, 0, 0, size * 0.42, o.coin || GOLD, { lw: Math.max(1.2, size * 0.06) }); },
    crest(ctx, size) {
      const s = size / 2;
      rpoly(ctx, [[-s * 0.8, -s * 0.85], [s * 0.8, -s * 0.85], [s * 0.8, 0], [0, s * 0.95], [-s * 0.8, 0]], s * 0.2, o.crest || cloth, { lw: Math.max(1.2, size * 0.05) });
    },
  };
}

// ===================================================================================================
// Walls
// ===================================================================================================
// A Wall is a ring round a build zone. Where a road crosses the ring there is a gate: a building of
// kind 'wall' standing on the road. Between the gates the renderer stands short pieces of wall round
// the circle and sorts them in with the units by y. Nothing is ever turned, so every gate and every
// piece is seen from the front, whichever way the road or the ring runs.
//
//   wallGate(material)   the art entry for a faction's buildings.wall: a gatehouse with an open
//                        doorway, so units are seen walking through it. { w, h, draw, live,
//                        material, piece }, box 120 x 130. In a faction file:
//                          buildings: { ..., wall: wallGate('stone') }
//   wallGate(m).piece    one short piece of the ring: { w, h, step, draw(ctx, p) }, box 56 x 72, with
//                        p = { color, built (0..1: it rises out of the ground), hurt (0..1), variant }.
//                        variant is any whole number. Neighbors differ a little, and now and then
//                        one has something silly on it. Stand the pieces `step` (40) apart round the
//                        circle: they are 46 to 54 wide, so neighbors overlap and read as one wall.
//                        Pieces have no outline down their ends, so the overlaps do not show.
//   WALL_MATERIALS       hedge (elves, woodland), stone (men, dwarves), wood (orcs), rock (elementals),
//                        and reed, picket, and storybook for the three new factions.

const GREY = { main: '#a39b90', dark: '#6f685f', light: '#d8d2c8' };
const WALLC = {
  stone: '#b9bec4', iron: '#6f7b88',
  leaf: '#4f9a45', leafDark: '#367a3b', leafLight: '#8cc860', thorn: '#5d4330', twig: '#8a6a44',
  stakes: ['#a8703d', '#8f5d33', '#bf9259', '#9c6a3c', '#83562f'],
  rock: '#9ea2ab',
  reed: '#d2bb74', mud: '#7b5737', cattail: '#7a4a28', stem: '#6f9a45',
  picket: '#fbf8ef',
  pastel: ['#f8c8da', '#dccbf3', '#c8ecd9', '#fbe6a6'],
  dirt: '#b08a5a', cream: '#fbf1cf', pink: '#ff9ec4', yellow: '#ffd84a', white: '#fffdf5',
};
const GATE_BOX = { w: 120, h: 130 };
const PIECE_BOX = { w: 56, h: 72 };
const WALL_STEP = 40;
const BEAT = WALL_STEP / 3;              // merlons, stakes, and bundles repeat this often, so a row keeps time
const DOOR = { hw: 20, spring: -40 };   // the gate's opening: half its width, and where its round top starts

// Small helpers ----------------------------------------------------------------------------------

// Strokes a path with the outline, LINE wide unless told. For the tops of pieces, which have no ends.
function outlineOf(ctx, build, w = LINE, color = OUTLINE) {
  ctx.beginPath();
  build(ctx);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = even(ctx, w);
  ctx.strokeStyle = color;
  ctx.stroke();
}

// A soft, bumpy edge from x0 to x1 along y, for hedge tops. Call it after a moveTo or lineTo at x0.
function bumps(c, x0, x1, y, size, n, seed) {
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const xa = x0 + i * w;
    c.quadraticCurveTo(xa + w / 2, y - size * (1.4 + hash(seed + i) * 0.9), xa + w, y);
  }
}

// A wall face from x0 to x1 and up to top, with a round-topped doorway through it.
function archedFace(c, x0, x1, top, hw = DOOR.hw, spring = DOOR.spring) {
  c.moveTo(x0, 2); c.lineTo(x0, top); c.lineTo(x1, top); c.lineTo(x1, 2);
  c.lineTo(hw, 2); c.lineTo(hw, spring); c.arc(0, spring, hw, 0, Math.PI, true); c.lineTo(-hw, 2);
  c.closePath();
}

// The doorway, as points: up one side, round the top, down the other.
function doorPts(hw = DOOR.hw, spring = DOOR.spring, n = 12) {
  const pts = [[-hw, 2], [-hw, spring]];
  for (let i = 1; i < n; i++) { const a = Math.PI + (i / n) * Math.PI; pts.push([Math.cos(a) * hw, spring + Math.sin(a) * hw]); }
  pts.push([hw, spring], [hw, 2]);
  return pts;
}

// The thickness of the wall, seen round the inside of a doorway. The middle stays see-through.
function reveal(ctx, fill, hw = DOOR.hw, spring = DOOR.spring, d = 4) {
  const outer = doorPts(hw, spring), inner = doorPts(hw - d, spring + d);
  paint(ctx, (c) => { roundPath(c, outer, 0); roundPath(c, inner, 0); }, shade(fill, -0.34), { rule: 'evenodd', outline: false, shade: false, light: false });
  line(ctx, inner, alpha(OUTLINE, 0.45), THIN);
}

// A band in the owner's color from x0 to x1, h tall, outlined along its top and foot only.
function colorBand(ctx, x0, x1, y, h, col) {
  const build = (c) => c.rect(x0, y, x1 - x0, h);
  paint(ctx, build, col.main, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    c.fillStyle = col.dark; c.fillRect(x0, y + h * 0.62, x1 - x0, h);
    c.fillStyle = col.light; c.fillRect(x0, y, x1 - x0, Math.min(1.3, h * 0.22));
  });
  outlineOf(ctx, (c) => { c.moveTo(x0, y); c.lineTo(x1, y); c.moveTo(x0, y + h); c.lineTo(x1, y + h); }, THIN + 0.4);
}

// A heart, its middle at x, y, about 2s wide.
function heartPath(c, x, y, s) {
  c.moveTo(x, y + s * 0.95);
  c.bezierCurveTo(x - s * 1.5, y - s * 0.05, x - s * 0.75, y - s * 1.25, x, y - s * 0.42);
  c.bezierCurveTo(x + s * 0.75, y - s * 1.25, x + s * 1.5, y - s * 0.05, x, y + s * 0.95);
  c.closePath();
}

// A five-petal flower, r across a petal.
function posy(ctx, x, y, r, petals = WALLC.pink, middle = WALLC.yellow) {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU - Math.PI / 2;
    circle(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.78, petals, { lw: 1.1, light: false, shade: false });
  }
  circle(ctx, x, y, r * 0.62, middle, { lw: 1, light: false, shade: false });
}

// Leaves: a hedge's fill, rows of leaf scallops, the light along the top, and the outline (o.outline
// false to leave it off, for pieces). build is the shape; x0..x1, y0..y1 its rough box.
function leafy(ctx, build, x0, y0, x1, y1, seed = 1, o = {}) {
  paint(ctx, build, WALLC.leaf, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    c.fillStyle = WALLC.leafDark; c.fillRect(x0 - 4, y1 - 8, x1 - x0 + 8, 12);
    c.lineWidth = 1.3; c.lineCap = 'round'; c.strokeStyle = alpha(WALLC.leafDark, 0.9);
    c.beginPath();
    for (let y = y0 + 9, r = 0; y < y1 - 4; y += 7, r++) {
      for (let x = x0 - 6 + (r % 2) * 4 + hash(seed + r) * 3; x < x1 + 6; x += 8) {
        c.moveTo(x + 3.4, y); c.arc(x, y, 3.4, 0.1 * Math.PI, 0.9 * Math.PI);
      }
    }
    c.stroke();
    c.fillStyle = WALLC.leafLight;
    for (let x = x0 - 2 + hash(seed) * 4; x < x1 + 4; x += 7) { c.beginPath(); ellipsePath(c, x, y0 + 4 + hash(seed + x) * 2, 3.2, 1.6, -0.3); c.fill(); }
  });
  if (o.outline !== false) paint(ctx, build, null);
}

// A bald patch in a hurt hedge: twigs where the leaves were.
function baldPatch(ctx, build, x, y, r, seed) {
  clipped(ctx, build, (c) => {
    c.beginPath(); ellipsePath(c, x, y, r, r * 0.7); c.fillStyle = WALLC.twig; c.fill();
    for (let i = 0; i < 4; i++) {
      const a = hash(seed + i) * TAU;
      line(c, [[x, y], [x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.6]], shade(WALLC.twig, -0.4), 1.1);
    }
  });
}

// One sharpened stake, standing at 0, h tall, w wide. The tip is dipped in the owner's color.
// broken: snapped off short, with no tip.
function stake(ctx, w, h, wood, col, broken = false) {
  const tip = w * 1.15;
  const pts = broken
    ? [[-w / 2, 0], [-w / 2, -h + 1], [-w * 0.15, -h - 2.5], [w * 0.12, -h + 1.5], [w / 2, -h - 1.5], [w / 2, 0]]
    : [[-w / 2, 0], [-w / 2, -h + tip], [0, -h], [w / 2, -h + tip], [w / 2, 0]];
  const build = (c) => roundPath(c, pts, 0.8);
  paint(ctx, build, wood, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    c.fillStyle = shade(wood, -0.2); c.fillRect(w * 0.16, -h - 4, w, h + 6);
    c.fillStyle = shade(wood, 0.22); c.fillRect(-w / 2, -h - 4, w * 0.2, h + 6);
    if (!broken) {
      c.fillStyle = col.main; c.fillRect(-w, -h - 1, w * 2, tip + 5);
      c.fillStyle = col.dark; c.fillRect(w * 0.16, -h - 1, w, tip + 5);
      c.fillStyle = col.light; c.fillRect(-w / 2, -h - 1, w * 0.2, tip + 5);
    }
    line(c, [[-w * 0.05, -h * 0.55], [-w * 0.05, -h * 0.3]], shade(wood, -0.35), 1);
  });
  paint(ctx, build, null);
}

// A standing rock, its foot at 0, w wide and h tall: craggy and lopsided, never a neat slab (a row
// of neat round-topped slabs looks like something grim). A crack down it glows in the owner's color.
function standingRock(ctx, w, h, fill, seed, col, o = {}) {
  const j = (i, s) => (hash(seed * 3 + i) - 0.5) * s;
  const pts = [[-w * 0.55, 0, 2], [-w * 0.58 + j(1, 2), -h * 0.36, 5], [-w * 0.42 + j(2, 3), -h * 0.78, 4], [-w * 0.12 + j(3, 4), -h, 3.5],
    [w * 0.2 + j(4, 3), -h * 0.86 + j(5, h * 0.1), 3], [w * 0.46 + j(6, 2), -h * 0.52, 5], [w * 0.55, 0, 2]];
  const build = (c) => roundPath(c, pts, 4);
  paint(ctx, build, fill, { shade: false, light: false, outline: false });
  const crack = [[-w * 0.08, -h * 0.86], [w * 0.1, -h * 0.66], [-w * 0.06, -h * 0.47], [w * 0.12, -h * 0.28], [w * 0.02, -h * 0.12]];
  clipped(ctx, build, (c) => {
    c.fillStyle = shade(fill, -0.2); c.fillRect(w * 0.2, -h - 4, w, h + 8);
    c.fillStyle = shade(fill, 0.24); c.fillRect(-w / 2, -h - 4, w * 0.17, h + 8);
    for (let i = 0; i < 5; i++) dot(c, (hash(seed + i) - 0.5) * w * 0.8, -h * (0.12 + hash(seed + i * 3) * 0.76), 0.8 + hash(seed * 2 + i) * 0.7, alpha(shade(fill, -0.5), 0.5));
    if (o.moss) { c.fillStyle = '#7aa84e'; c.beginPath(); ellipsePath(c, -w * 0.15, -h + 1, w * 0.45, 4.5); c.fill(); }
    line(c, crack, alpha(col.main, 0.4), 5);
    line(c, crack, col.light, 1.7);
  });
  paint(ctx, build, null);
}

// A bundle of reeds, its foot at x, h tall and w wide, tied at the waist with the owner's color.
function reedBundle(ctx, x, h, w, col, seed, ties = [0.5]) {
  const n = 5, tips = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    tips.push([x + lerp(-w * 0.62, w * 0.62, u), -h + (i % 2 ? 7 : hash(seed + i) * 3)]);
  }
  const pts = [[x - w / 2, 2], [x - w * 0.42, -h * 0.5], ...tips, [x + w * 0.42, -h * 0.5], [x + w / 2, 2]];
  const build = (c) => roundPath(c, pts, 1);
  paint(ctx, build, WALLC.reed, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => {
    c.fillStyle = shade(WALLC.reed, -0.2); c.fillRect(x + w * 0.18, -h - 4, w, h + 8);
    c.fillStyle = shade(WALLC.reed, 0.25); c.fillRect(x - w * 0.62, -h - 4, w * 0.18, h + 8);
    for (let i = 1; i < 4; i++) {
      const u = i / 4;
      line(c, [[x + lerp(-w * 0.45, w * 0.45, u), 2], [x + lerp(-w * 0.4, w * 0.4, u), -h * 0.5], [x + lerp(-w * 0.62, w * 0.62, u), -h + 4]], alpha(shade(WALLC.reed, -0.45), 0.6), 1);
    }
  });
  paint(ctx, build, null);
  for (const t of ties) {
    const y = -h * t, half = w * 0.48;
    rrect(ctx, x - half, y - 2.8, half * 2, 5.6, 1.4, col.main, { shade: col.dark, light: col.light, lw: 1.8, sd: 1.4 });
  }
}

// A cattail: a stem, a brown sausage, and a spike on top.
function cattail(ctx, x0, y0, x1, y1) {
  line(ctx, [[x0, y0], [x1, y1 - 3]], OUTLINE, 3.6);
  line(ctx, [[x0, y0], [x1, y1 - 3]], WALLC.stem, 1.4);
  const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2;
  at(ctx, x1, y1, a, (c) => {
    rrect(c, -2.4, -4, 4.8, 10, 2.4, WALLC.cattail, { lw: 1.6, sd: 1, ld: 0.8 });
    line(c, [[0, -4], [0, -8]], OUTLINE, 1.2);
  });
}

// A white picket at x, h tall. bite: somebody had a chew on its right side.
function picket(ctx, x, h, w = 6.2, bite = false) {
  const r = x + w / 2, l = x - w / 2, y0 = -h + 4.5;
  const pts = [[l, 2], [l, y0], [x, -h], [r, y0]];
  if (bite) pts.push([r, y0 + 1.5], [r - 2.2, y0 + 2.2], [r - 3.8, y0 + 4.4], [r - 2.6, y0 + 5.6], [r - 4, y0 + 7.4], [r - 2.8, y0 + 8.8], [r - 3.6, y0 + 10.6], [r - 1.6, y0 + 12.2], [r, y0 + 12.6]);
  pts.push([r, 2]);
  const build = (c) => roundPath(c, pts, 0.4);
  paint(ctx, build, WALLC.picket, { shade: false, light: false, outline: false });
  clipped(ctx, build, (c) => { c.fillStyle = '#ddd6c6'; c.fillRect(x + w * 0.12, -h - 2, w, h + 6); });
  paint(ctx, build, null, { lw: 2.2 });
}

// A little round pebble person, sitting, with a face. For the rock wall.
function pebbleFolk(ctx, x, y, r, o = {}) {
  blob(ctx, x, y - r * 0.85, r * 1.1, r * 0.9, o.fill || '#b0b4bc', { seed: 4, lw: 2, sd: r * 0.3 });
  eyes(ctx, x + r * 0.3, y - r, { gap: r * 0.45, r: Math.max(1, r * 0.16), shut: !!o.asleep, happy: !o.asleep });
  mouth(ctx, x + r * 0.35, y - r * 0.55, 'smile', r * 0.2);
  ellipse(ctx, x - r * 0.05, y - r * 0.62, r * 0.18, r * 0.1, alpha('#ff6f6f', 0.45), { outline: false, light: false, shade: false });
}

// A bobble hat, knitted in the owner's color, sitting on whatever is at x, y.
function bobble(ctx, x, y, r, col) {
  paint(ctx, (c) => { c.moveTo(x - r, y); c.quadraticCurveTo(x - r, y - r * 1.25, x, y - r * 1.25); c.quadraticCurveTo(x + r, y - r * 1.25, x + r, y); c.closePath(); }, col.main, { shade: col.dark, light: col.light, lw: 2 });
  rrect(ctx, x - r * 1.05, y - r * 0.32, r * 2.1, r * 0.5, r * 0.2, col.light, { lw: 1.8, light: false, sd: 1 });
  circle(ctx, x, y - r * 1.35, r * 0.34, WALLC.white, { lw: 1.6, light: false, sd: 0.8 });
}

// The rest of a little bird: a round body, a beak, a tail, an eye.
function birdie(ctx, x, y, fill = '#7fb3e0') {
  poly(ctx, [[x - 4, y - 3.5], [x - 8, y - 6], [x - 7, y - 2]], shade(fill, -0.2), { lw: 1.4, light: false, shade: false });
  ellipse(ctx, x, y - 3.6, 4.6, 3.8, fill, { lw: 1.8, sd: 1.2 });
  poly(ctx, [[x + 3.6, y - 5.2], [x + 6.8, y - 4.4], [x + 3.6, y - 3.4]], '#f2a63a', { lw: 1.2, light: false, shade: false });
  dot(ctx, x + 1.8, y - 5, 0.9, OUTLINE);
}

// Pieces --------------------------------------------------------------------------------------------

// A piece rises out of the ground as built goes 0 to 1: first a ridge of dirt, then the top of the
// wall pushing up through it.
function emerge(ctx, p, fn) {
  if (p.built >= 1) { fn(ctx); return; }
  const k = ease(p.built);
  if (k > 0.03) clipped(ctx, (c) => c.rect(-PIECE_BOX.w / 2, -PIECE_BOX.h + 12, PIECE_BOX.w, PIECE_BOX.h - 12 + 0.5), (c) => at(c, 0, (1 - k) * 58, 0, fn));
  ellipse(ctx, 0, 1.5, 24, 4, WALLC.dirt, { light: false, sd: 1.4, lw: 2 });
  for (let i = 0; i < 3; i++) circle(ctx, -15 + i * 14 + hash(p.variant + i) * 4, -0.5 - hash(p.variant * 3 + i) * 2, 2.1, shade(WALLC.dirt, -0.12), { lw: 1.4, light: false, shade: false });
}

function pieceEntry(painter) {
  return {
    w: PIECE_BOX.w, h: PIECE_BOX.h, step: WALL_STEP,
    draw(ctx, p = {}) {
      const q = {
        color: p.color && p.color.main ? p.color : GREY,
        built: clamp(Number.isFinite(p.built) ? p.built : 1),
        hurt: clamp(Number.isFinite(p.hurt) ? p.hurt : 0),
        variant: Number.isFinite(p.variant) ? Math.abs(Math.trunc(p.variant)) : 0,
      };
      emerge(ctx, q, (c) => painter(c, q));
    },
  };
}

// Grey blocks, a course painted in the owner's color, and little battlements. Now and then a
// sock hung out to dry, or a bird.
function stonePiece(ctx, p) {
  const { color: col, hurt, variant: v } = p, S = WALLC.stone, W = 24, top = -36;
  const body = (c) => c.rect(-W, top, W * 2, -top + 2);
  paint(ctx, body, S, { shade: false, light: false, outline: false });
  clipped(ctx, body, (c) => { c.fillStyle = shade(S, -0.16); c.fillRect(-W, -7, W * 2, 9); });
  stones(ctx, body, -W - (v % 3) * 5, top, W, 2, { size: 9, width: 15, color: alpha(shade(S, -0.6), 0.4) });
  outlineOf(ctx, (c) => { c.moveTo(-W, 2); c.lineTo(W, 2); });
  for (let i = -1; i <= 1; i++) {
    if (hurt > 0.5 && hash(v * 5 + i + 2) < hurt - 0.3) continue;
    rrect(ctx, i * BEAT - 4.5, top - 15, 9, 10, 1.5, S, { sd: 2, ld: 1.2 });
  }
  colorBand(ctx, -W, W, top - 6, 6.5, col);
  const silly = v % 6;
  if (silly === 1) {
    // A sock, hung over a battlement to dry.
    const x = -BEAT;
    rpoly(ctx, [[x - 2.6, top - 15], [x + 2.6, top - 15], [x + 2.6, top - 2], [x + 6, top + 1], [x + 5, top + 4], [x - 2.6, top + 2]], 1.2, col.light, { lw: 1.6, light: false, sd: 1 });
    line(ctx, [[x - 2.6, top - 11], [x + 2.6, top - 11]], col.main, 1.4);
    line(ctx, [[x - 2.6, top - 8], [x + 2.6, top - 8]], col.main, 1.4);
  } else if (silly === 4) {
    birdie(ctx, BEAT, top - 15);
  }
  cracks(ctx, hurt, [[-20, top + 2, 40, 22]], 7 + v);
}

// A clipped hedge, with thorns along the top, a ribbon in the owner's color woven through it, and
// the odd flower. Now and then a bow, or somebody peeking out.
function hedgePiece(ctx, p) {
  const { color: col, hurt, variant: v } = p, W = 25, top = -40;
  const body = (c) => { c.moveTo(-W, 2); c.lineTo(-W, top); bumps(c, -W, W, top, 1.8, 6, v * 7 + 1); c.lineTo(W, 2); c.closePath(); };
  leafy(ctx, body, -W, top - 4, W, 2, v * 3 + 1, { outline: false });
  // The ribbon goes in and out of the leaves.
  colorBand(ctx, -W, W, -19, 5.5, col);
  for (const x of [-BEAT * 0.75, BEAT * 0.75]) {
    blob(ctx, x, -16.5, 4.6, 5.2, WALLC.leaf, { seed: v + x, lw: 1.8, light: false, shade: WALLC.leafDark, sd: 1.6 });
  }
  if (hurt >= 0.3) baldPatch(ctx, body, -9 + (v % 3) * 7, -30, 7, v);
  if (hurt >= 0.6) baldPatch(ctx, body, 11 - (v % 2) * 18, -8, 6, v + 9);
  outlineOf(ctx, (c) => { c.moveTo(-W, top); bumps(c, -W, W, top, 1.8, 6, v * 7 + 1); });
  outlineOf(ctx, (c) => { c.moveTo(-W, 2); c.lineTo(W, 2); });
  for (let i = 0; i < 4; i++) {
    const x = -18 + i * 12 + hash(v + i) * 3;
    at(ctx, x, top - 2.4, (hash(v * 2 + i) - 0.5) * 0.9, (c) => poly(c, [[-1.6, 0.6], [0, -3.8], [1.6, 0.6]], WALLC.thorn, { lw: 1, light: false, shade: false }));
  }
  if (v % 3 !== 1) posy(ctx, -12 + hash(v * 5) * 22, -30 + hash(v * 7) * 4, 2, [WALLC.pink, WALLC.white, WALLC.yellow][v % 3], v % 3 === 2 ? '#f08a3a' : WALLC.yellow);
  const silly = v % 6;
  if (silly === 1) {
    // A bow on the ribbon.
    for (const s of [-1, 1]) rpoly(ctx, [[0, -16.5], [s * 7, -21], [s * 7, -12]], 1.5, col.main, { shade: col.dark, lw: 1.8, sd: 1.2 });
    circle(ctx, 0, -16.5, 2.4, col.light, { lw: 1.6, light: false, shade: false });
  } else if (silly === 4) {
    // Somebody is in there.
    ellipse(ctx, 6, -29, 7, 4.2, '#2c3a28', { outline: false, light: false, shade: false });
    for (const x of [3.4, 8.6]) { circle(ctx, x, -29.2, 1.9, WALLC.white, { lw: 1, light: false, shade: false }); dot(ctx, x + 0.5, -29, 0.95, OUTLINE); }
  }
}

// Sharpened stakes of all sorts, the tips dipped in the owner's color, lashed with two ropes. Now
// and then a boot left on a stake, or a pot for a hat.
function woodPiece(ctx, p) {
  const { color: col, hurt, variant: v } = p;
  const tops = [];
  for (let i = 0; i < 3; i++) {
    for (const k of [i * 2, i * 2 + 1]) {
      if (k > 4) continue;
      const x = -16 + k * 8 + (hash(v * 11 + k) - 0.5) * 1.6;
      const w = 6.6 + hash(v * 13 + k) * 2.6;
      const h = 38 + hash(v * 17 + k) * 13;
      const broken = hurt > 0.3 && hash(v * 19 + k) < hurt * 0.55;
      const tilt = (hash(v * 23 + k) - 0.5) * 0.1;
      tops[k] = [x + Math.sin(tilt) * h, 2 - Math.cos(tilt) * (broken ? h * 0.62 : h), broken];
      at(ctx, x, 2, tilt, (c) => stake(c, w, broken ? h * 0.62 : h, WALLC.stakes[(v + k * 2) % 5], col, broken));
    }
  }
  for (const y of [-12, -29]) {
    limb(ctx, [[-23.5, y], [23.5, y + 0.8]], 2.4, ROPE, { lw: 2 });
    for (let k = 0; k < 5; k++) line(ctx, [[-17.6 + k * 8, y - 2.6], [-14.4 + k * 8, y + 3]], shade(ROPE, -0.3), 1.2);
  }
  const silly = v % 6;
  if (silly === 1 && !tops[1][2]) {
    // A boot. Nobody knows whose.
    const [x, y] = tops[1];
    rpoly(ctx, [[x - 3.6, y + 6], [x - 3.6, y - 4], [x + 2.6, y - 4], [x + 2.6, y + 2], [x + 8, y + 3], [x + 8, y + 6.5]], 1.6, '#6e4a2c', { lw: 1.8, sd: 1.2 });
    line(ctx, [[x - 3.6, y - 1.5], [x + 2.6, y - 1.5]], shade('#6e4a2c', -0.35), 1);
  } else if (silly === 4 && !tops[3][2]) {
    // A pot, upside down, for a hat.
    const [x, y] = tops[3];
    rpoly(ctx, [[x - 6, y + 3], [x - 4.5, y - 4], [x + 4.5, y - 4], [x + 6, y + 3]], 1.4, WALLC.iron, { lw: 1.8, sd: 1.4 });
    rrect(ctx, x + 5, y - 1.6, 4.5, 1.8, 0.8, '#5a4030', { lw: 1.2, light: false, shade: false });
  }
}

// Standing rocks with a faint glow in their cracks, and pebbles at their feet. Now and then a
// pebble having a nap, or a rock in a knitted hat.
function rockPiece(ctx, p) {
  const { color: col, hurt, variant: v } = p;
  for (let i = 0; i < 2; i++) {
    const x = -10 + i * 20 + (hash(v * 3 + i) - 0.5) * 3;
    // Now and then a low, fat boulder instead of a tall stone.
    const boulder = (v + i) % 3 === 0;
    const w = boulder ? 22 + hash(v * 5 + i) * 3 : 16 + hash(v * 5 + i) * 4;
    const h = (boulder ? 22 + hash(v * 7 + i) * 7 : 36 + hash(v * 7 + i) * 14) - (hurt > 0.6 && i === v % 2 ? 8 : 0);
    const tilt = (hash(v * 9 + i) - 0.5) * 0.12;
    at(ctx, x, 2, tilt, (c) => {
      standingRock(c, w, h, i % 2 ? shade(WALLC.rock, -0.06) : WALLC.rock, v * 13 + i, col, { moss: (v + i) % 4 === 0 });
      if (v % 6 === 5 && i === 1) bobble(c, -w * 0.08, -h + 1.5, w * 0.36, col);
    });
  }
  for (let i = 0; i < 3; i++) blob(ctx, -20 + i * 19 + hash(v + i) * 4, -1.5, 3.2 + hash(v * 2 + i) * 1.4, 2.6, shade(WALLC.rock, 0.08), { seed: v + i, lw: 1.8, sd: 1, light: false });
  if (v % 6 === 2) pebbleFolk(ctx, 0, 1.5, 6, { asleep: true });
  cracks(ctx, hurt, [[-16, -34, 12, 24], [5, -36, 12, 24]], 13 + v);
}

// Bundles of reeds tied in the owner's color, standing in a bank of mud. Now and then a cattail,
// and now and then a snail.
function reedPiece(ctx, p) {
  const { color: col, hurt, variant: v } = p;
  if (v % 2 === 0) cattail(ctx, -BEAT + 1, -30, -BEAT - 3, -48);
  for (let i = -1; i <= 1; i++) {
    const h = 40 + hash(v * 5 + i + 3) * 9 - (hurt > 0.5 && hash(v * 7 + i) < hurt - 0.3 ? 12 : 0);
    reedBundle(ctx, i * BEAT, h, 15, col, v * 9 + i, [0.48]);
  }
  if (v % 3 === 1) cattail(ctx, BEAT + 2, -32, BEAT + 5, -48);
  const mud = (c) => { c.moveTo(-26, 2); c.lineTo(-26, -5); bumps(c, -26, 26, -5, 1.2, 7, v * 4); c.lineTo(26, 2); c.closePath(); };
  paint(ctx, mud, WALLC.mud, { shade: false, light: false, outline: false });
  clipped(ctx, mud, (c) => { c.fillStyle = shade(WALLC.mud, 0.18); for (let i = 0; i < 4; i++) { c.beginPath(); ellipsePath(c, -20 + i * 13 + hash(v + i) * 4, -4.5, 2.6, 0.9); c.fill(); } });
  outlineOf(ctx, (c) => { c.moveTo(-26, -5); bumps(c, -26, 26, -5, 1.2, 7, v * 4); });
  outlineOf(ctx, (c) => { c.moveTo(-26, 2); c.lineTo(26, 2); });
  if (v % 6 === 3) {
    // A snail, out for a slow walk.
    rpoly(ctx, [[-8, -4], [3, -4], [5, -7], [4, -8.5], [2, -6.5], [-8, -5.8]], 1, '#d8c7a8', { lw: 1.4, light: false, shade: false });
    circle(ctx, -3.5, -9, 4.4, '#e88f6a', { lw: 1.8, sd: 1.2 });
    line(ctx, [[-3.5, -9], [-2.2, -10.2], [-1.6, -8.6], [-3.2, -7.4], [-5.4, -8.8]], shade('#e88f6a', -0.4), 1, { smooth: true });
  }
  cracks(ctx, hurt, [[-18, -34, 36, 18]], 17 + v);
}

// A neat white picket fence on rails in the owner's color. One picket has been chewed. Now and
// then a sunflower looks over, or there is a bone.
function picketPiece(ctx, p) {
  const { color: col, hurt, variant: v } = p;
  if (v % 6 === 4) {
    line(ctx, [[-4, 0], [-4.5, -48]], OUTLINE, 3.6);
    line(ctx, [[-4, 0], [-4.5, -48]], WALLC.stem, 1.5);
    posy(ctx, -4.5, -51, 3.4, WALLC.yellow, '#7a4a28');
  }
  const chewed = v % 2 === 0 ? (v >> 1) % 5 : -1;
  for (let k = 0; k < 5; k++) {
    const gone = hurt > 0.5 && hash(v * 31 + k) < hurt - 0.35;
    if (gone) continue;
    const lean = hurt > 0.3 && hash(v * 37 + k) < hurt * 0.5 ? (hash(k + v) - 0.5) * 0.5 : 0;
    at(ctx, -16 + k * 8, 0, lean, (c) => picket(c, 0, 42 + (k % 2) * 1.5, 6.2, k === chewed));
  }
  colorBand(ctx, -24.5, 24.5, -33, 5.5, col);
  colorBand(ctx, -24.5, 24.5, -14, 5.5, col);
  if (v % 6 === 2) {
    // A bone, for later.
    at(ctx, 12, -2, -0.15, (c) => {
      limb(c, [[-5, 0], [5, 0]], 2.6, WALLC.white, { lw: 1.6 });
      for (const s of [-1, 1]) for (const d of [-1.6, 1.6]) circle(c, s * 5.6, d, 1.8, WALLC.white, { lw: 1.4, light: false, shade: false });
    });
  }
  cracks(ctx, hurt, [[-18, -36, 36, 26]], 19 + v);
}

// Pastel stone in pink, lilac, mint, and butter, with a heart-shaped hole through it, a course in the
// owner's color, and round battlements. Now and then a twinkle.
function storyPiece(ctx, p) {
  const { color: col, hurt, variant: v } = p, W = 24, top = -34;
  const hx = (v % 3 - 1) * 7, hy = -17;
  const body = (c) => { c.rect(-W, top, W * 2, -top + 2); heartPath(c, hx, hy, 6.5); };
  paint(ctx, body, WALLC.pastel[0], { shade: false, light: false, outline: false, rule: 'evenodd' });
  ctx.save();
  ctx.beginPath(); body(ctx); ctx.clip('evenodd');
  for (let r = 0; r < 5; r++) {
    const y = top + r * 7.2;
    ctx.fillStyle = WALLC.pastel[(r + v) % 4];
    ctx.fillRect(-W - 1, y, W * 2 + 2, 7.4);
    for (let x = -W + ((r + v) % 2) * 6 - 6; x < W; x += 12) line(ctx, [[x, y], [x, y + 7.2]], alpha('#7a6a8a', 0.4), 1);
    line(ctx, [[-W, y], [W, y]], alpha('#7a6a8a', 0.4), 1);
  }
  ctx.fillStyle = alpha('#7a6a8a', 0.18); ctx.fillRect(-W, -6, W * 2, 8);
  ctx.restore();
  // The inside of the heart, and its edge.
  clipped(ctx, (c) => heartPath(c, hx, hy, 6.5), (c) => { c.fillStyle = alpha('#5b4a6a', 0.45); c.beginPath(); heartPath(c, hx - 1.4, hy - 1.6, 6.5); c.rect(hx - 20, hy - 20, 40, 40); c.fill('evenodd'); });
  outlineOf(ctx, (c) => heartPath(c, hx, hy, 6.5), 2.2);
  outlineOf(ctx, (c) => { c.moveTo(-W, 2); c.lineTo(W, 2); });
  for (let i = -1; i <= 1; i++) {
    if (hurt > 0.5 && hash(v * 5 + i + 4) < hurt - 0.3) continue;
    const x = i * BEAT;
    paint(ctx, (c) => { c.moveTo(x - 5, top - 4); c.lineTo(x - 5, top - 9); c.arc(x, top - 9, 5, Math.PI, 0); c.lineTo(x + 5, top - 4); c.closePath(); }, WALLC.pastel[(i + v + 5) % 4], { sd: 1.6, ld: 1.2 });
  }
  colorBand(ctx, -W, W, top - 5, 5.5, col);
  if (v % 6 === 2) { sparkle(ctx, 15, -42, 4.5, '#fff4b8'); sparkle(ctx, -16, -28, 2.6, WALLC.white); }
  if (v % 6 === 5) star(ctx, -BEAT, top - 18, 3.6, WALLC.yellow, { lw: 1.6 });
  cracks(ctx, hurt, [[-20, top + 2, 40, 24]], 23 + v);
}

// Gates -----------------------------------------------------------------------------------------------

// Grey stone: two square towers with tall roofs in the owner's color, banners down the front,
// battlements over the arch, the portcullis wound right up, and a doorbell.
function stoneGate(ctx, p) {
  const col = p.color, hurt = p.hurt, S = WALLC.stone;
  const gone = (seed) => (i) => hurt > 0.55 && hash(i * 7 + seed) < hurt - 0.4;
  const face = (c) => archedFace(c, -32, 32, -72);
  paint(ctx, face, S, { shade: false, light: false, outline: false });
  clipped(ctx, face, (c) => { c.fillStyle = shade(S, -0.16); c.fillRect(-32, -8, 64, 10); });
  stones(ctx, face, -32, -72, 32, 2, { size: 9, width: 15, color: alpha(shade(S, -0.6), 0.4) });
  const ring = (c) => { c.moveTo(-27, DOOR.spring); c.arc(0, DOOR.spring, 27, Math.PI, 0); c.lineTo(20, DOOR.spring); c.arc(0, DOOR.spring, 20, 0, Math.PI, true); c.closePath(); };
  paint(ctx, ring, shade(S, 0.16), { lw: THIN, shade: false, light: false });
  for (let i = 1; i < 7; i++) {
    const a = Math.PI + (i / 7) * Math.PI;
    line(ctx, [[Math.cos(a) * 20, DOOR.spring + Math.sin(a) * 20], [Math.cos(a) * 27, DOOR.spring + Math.sin(a) * 27]], alpha(OUTLINE, 0.5), 1.1);
  }
  reveal(ctx, S);
  // The portcullis, wound right up: only its teeth show.
  clipped(ctx, (c) => roundPath(c, doorPts(16, DOOR.spring + 4), 0), (c) => {
    for (let x = -12; x <= 12; x += 6) {
      line(c, [[x, -66], [x, -52]], WALLC.iron, 2.2);
      poly(c, [[x - 1.7, -52.5], [x + 1.7, -52.5], [x, -48]], WALLC.iron, { lw: 1, light: false, shade: false });
    }
    line(c, [[-20, -56], [20, -56]], WALLC.iron, 2.2);
  });
  paint(ctx, face, null);
  crenels(ctx, -32, -72, 64, S, { merlon: 9, gap: 5.5, h: 8, missing: gone(3) });
  for (const side of [-1, 1]) {
    const x = side * 41;
    const tower = (c) => rrectPath(c, x - 14, -84, 28, 86, 2);
    paint(ctx, tower, S, { sd: 3.4, ld: 1.8, outline: false });
    stones(ctx, tower, x - 14, -84, x + 14, 2, { size: 9, width: 14, color: alpha(shade(S, -0.6), 0.4) });
    paint(ctx, tower, null);
    cone(ctx, x, -82, 35, 32, col.main, { shade: col.dark, light: col.light, rows: 3 });
    banner(ctx, x, -70, 17, 36, col.main, { foot: 'notch', shade: col.dark, bar: '#6f5a46' });
  }
  // A doorbell, with a pull. Visitors should ring first.
  line(ctx, [[27, -38], [22, -38], [22, -35]], WALLC.iron, 1.6);
  paint(ctx, (c) => { c.moveTo(18.5, -27); c.quadraticCurveTo(18.5, -35, 22, -35); c.quadraticCurveTo(25.5, -35, 25.5, -27); c.closePath(); }, GOLD, { lw: 1.6, sd: 1.2 });
  line(ctx, [[22, -27], [22.5, -16]], ROPE, 1.2);
  rpoly(ctx, [[21, -17], [24, -17], [24.6, -11], [20.4, -11]], 0.8, col.main, { lw: 1.3, light: false, shade: false });
  cracks(ctx, hurt, [[-30, -70, 8, 30], [22, -70, 8, 30], [-54, -40, 26, 36], [28, -40, 26, 36]], 71);
}

// A clipped hedge with an arch through it, a trellis in the owner's color lining the arch, thorns,
// flowers, and a topiary rabbit on top.
function hedgeGate(ctx, p) {
  const col = p.color, hurt = p.hurt, top = -76, hw = DOOR.hw + 6;
  const face = (c) => {
    c.moveTo(-50, 2); c.lineTo(-50, top + 8); c.quadraticCurveTo(-50, top, -42, top);
    bumps(c, -42, 42, top, 2, 9, 5);
    c.quadraticCurveTo(50, top, 50, top + 8); c.lineTo(50, 2);
    c.lineTo(hw, 2); c.lineTo(hw, DOOR.spring); c.arc(0, DOOR.spring, hw, 0, Math.PI, true); c.lineTo(-hw, 2);
    c.closePath();
  };
  // The rabbit, behind the top, so its feet are in the hedge.
  at(ctx, 2, top - 3, 0, (c) => {
    for (const [x, rot] of [[-5, -0.22], [4, 0.16]]) {
      const ear = (cc) => ellipsePath(cc, x, -20, 4.2, 11, rot);
      leafy(c, ear, x - 5, -32, x + 5, -9, 9 + x);
    }
    const bod = (cc) => ellipsePath(cc, 0, -6, 12, 9);
    leafy(c, bod, -12, -15, 12, 3, 13);
    circle(c, -12, -3, 4, WALLC.leaf, { shade: WALLC.leafDark, light: WALLC.leafLight, lw: 2 });
  });
  leafy(ctx, face, -50, top - 4, 50, 2, 3);
  if (hurt >= 0.3) baldPatch(ctx, face, -38, -46, 8, 3);
  if (hurt >= 0.6) { baldPatch(ctx, face, 36, -22, 7, 5); baldPatch(ctx, face, 10, -66, 6, 8); }
  if (hurt > 0) paint(ctx, face, null);
  // The trellis, lining the arch.
  const frame = (c) => { roundPath(c, doorPts(hw, DOOR.spring), 0); roundPath(c, doorPts(DOOR.hw, DOOR.spring), 0); };
  paint(ctx, frame, col.main, { rule: 'evenodd', shade: col.dark, light: col.light, sd: 2, ld: 1.2 });
  for (let i = 1; i < 6; i++) {
    const a = Math.PI + (i / 6) * Math.PI;
    line(ctx, [[Math.cos(a) * DOOR.hw, DOOR.spring + Math.sin(a) * DOOR.hw], [Math.cos(a) * hw, DOOR.spring + Math.sin(a) * hw]], col.dark, 1.4);
  }
  for (const s of [-1, 1]) for (const y of [-8, -22, -34]) line(ctx, [[s * DOOR.hw, y], [s * hw, y]], col.dark, 1.4);
  reveal(ctx, WALLC.leaf, DOOR.hw, DOOR.spring, 3);
  for (let i = 0; i < 8; i++) {
    const x = -40 + i * 11.5 + hash(i) * 3;
    at(ctx, x, top - 2.2, (hash(i * 2) - 0.5) * 0.9, (c) => poly(c, [[-1.6, 0.6], [0, -3.8], [1.6, 0.6]], WALLC.thorn, { lw: 1, light: false, shade: false }));
  }
  for (const [x, y, f] of [[-40, -58, 0], [-34, -20, 1], [38, -48, 2], [42, -12, 0], [-10, -70, 2]]) posy(ctx, x, y, 2.2, [WALLC.pink, WALLC.white, WALLC.yellow][f], f === 2 ? '#f08a3a' : WALLC.yellow);
}

// Two towers of sharpened stakes lashed with rope, a log across the top, hides in the owner's color,
// and a cooking pot and a ladle hung up for a doorbell.
function woodGate(ctx, p) {
  const col = p.color, hurt = p.hurt;
  for (const side of [-1, 1]) {
    for (let i = 3; i >= 0; i--) {
      const x = side * (27 + i * 7.6);
      const broken = hurt > 0.5 && hash(i * 5 + side) < hurt - 0.35;
      const h = 98 - i * 7 + hash(i * 3 + side + 2) * 7;
      at(ctx, x, 2, side * (hash(i + 7 + side) - 0.3) * 0.05, (c) => stake(c, 8.4, broken ? h * 0.7 : h, WALLC.stakes[(i + (side > 0 ? 2 : 0)) % 5], col, broken));
    }
    for (const y of [-20, -54]) {
      limb(ctx, [[side * 22, y], [side * 55, y + 1.5]], 2.4, ROPE, { lw: 2 });
      for (let i = 0; i < 4; i++) line(ctx, [[side * (25.5 + i * 7.6) - 1.4, y - 2.6], [side * (25.5 + i * 7.6) + 1.6, y + 3]], shade(ROPE, -0.3), 1.2);
    }
  }
  log(ctx, -54, -71, 55, -72, 5.6, WOOD);
  for (const x of [-27, 27]) for (const d of [-2.4, 0, 2.4]) line(ctx, [[x + d - 1.5, -78], [x + d + 1.5, -65]], ROPE, 1.4);
  // A hide down each tower, with a handprint on it. Everybody wanted to do one.
  for (const side of [-1, 1]) {
    const x = side * 38.5, y = -64, w = 22, h = 34;
    const pts = [[x - w / 2, y], [x + w / 2, y], [x + w / 2 + 1.5, y + h * 0.55], [x + w / 2 - 2, y + h], [x, y + h - 5], [x - w / 2 + 2, y + h], [x - w / 2 - 1.5, y + h * 0.55]];
    rpoly(ctx, pts, 2, col.main, { shade: col.dark, light: col.light, sd: 3 });
    const hx = x + side * 0.5, hy = y + 19;
    ellipse(ctx, hx, hy, 4.4, 4.8, WALLC.cream, { outline: false, light: false, shade: false });
    for (const [dx, len] of [[-3.1, 5.5], [-1, 7], [1.2, 7.2], [3.2, 5.8]]) line(ctx, [[hx + dx * 0.8, hy - 2], [hx + dx, hy - 2 - len]], WALLC.cream, 2.3);
    line(ctx, [[hx - 3.5, hy + 0.5], [hx - 7, hy - 3]], WALLC.cream, 2.3);
    for (const s of [-1, 1]) dot(ctx, x + s * (w / 2 - 2.5), y + 2.5, 1.3, OUTLINE);
  }
  // The doorbell: bang the pot with the ladle.
  line(ctx, [[12, -66], [12, -60]], ROPE, 1.2);
  paint(ctx, (c) => { c.moveTo(5.5, -60); c.lineTo(18.5, -60); c.quadraticCurveTo(18.5, -50, 12, -50); c.quadraticCurveTo(5.5, -50, 5.5, -60); c.closePath(); }, WALLC.iron, { lw: 1.8, sd: 1.6 });
  rrect(ctx, 4.5, -61.5, 15, 2.6, 1, shade(WALLC.iron, -0.15), { lw: 1.4, light: false, shade: false });
  line(ctx, [[-4, -66], [-4, -62]], ROPE, 1.2);
  limb(ctx, [[-4, -62], [-3, -52]], 1.8, '#b98a55', { lw: 1.4 });
  ellipse(ctx, -2.8, -50.5, 3, 2.2, '#b98a55', { lw: 1.4, light: false, sd: 0.8 });
  cracks(ctx, hurt, [[-52, -60, 22, 40], [30, -60, 22, 40], [-50, -76, 100, 8]], 41);
}

// Two standing stones and a stone across the top, the cracks glowing faintly in the owner's color,
// banners down the stones, and a pebble sitting up on the top to see who is coming.
function rockGate(ctx, p) {
  const col = p.color, hurt = p.hurt, R = WALLC.rock;
  at(ctx, -49, 2, -0.08, (c) => standingRock(c, 13, 30, shade(R, -0.12), 3, col));
  at(ctx, 49, 2, 0.08, (c) => standingRock(c, 12, 26, shade(R, -0.12), 4, col));
  at(ctx, -35, 2, -0.02, (c) => standingRock(c, 28, 84, R, 7, col, { moss: true }));
  at(ctx, 35, 2, 0.02, (c) => standingRock(c, 28, 82, shade(R, -0.04), 9, col));
  const lintel = (c) => roundPath(c, [[-56, -77, 4], [-53, -97, 7], [54, -98, 7], [57, -78, 4]]);
  paint(ctx, lintel, R, { shade: false, light: false, outline: false });
  clipped(ctx, lintel, (c) => {
    c.fillStyle = shade(R, -0.2); c.fillRect(-60, -84, 120, 10);
    c.fillStyle = shade(R, 0.24); c.fillRect(-60, -99, 120, 4);
    for (let i = 0; i < 9; i++) dot(c, -48 + i * 12 + hash(i) * 4, -92 + hash(i * 3) * 10, 0.9 + hash(i * 5) * 0.6, alpha(shade(R, -0.5), 0.5));
    const crack = [[-30, -97], [-24, -90], [-14, -88], [-6, -82], [2, -78]];
    line(c, crack, alpha(col.main, 0.4), 5);
    line(c, crack, col.light, 1.7);
  });
  paint(ctx, lintel, null);
  for (const side of [-1, 1]) banner(ctx, side * 35, -74, 17, 36, col.main, { foot: 'point', shade: col.dark, bar: '#8a5a34' });
  pebbleFolk(ctx, -24, -97, 7.5, { fill: '#b8bcc4' });
  cracks(ctx, hurt, [[-46, -70, 20, 60], [26, -70, 20, 60], [-40, -95, 80, 12]], 51);
}

// Two great bundles of reeds and a bent bundle over the top, all tied in the owner's color, mud at
// their feet, cattails, and a jar with a firefly in it for a lamp.
function reedGate(ctx, p) {
  const col = p.color, hurt = p.hurt;
  cattail(ctx, -44, -80, -50, -104);
  cattail(ctx, 44, -84, 48, -106);
  for (const side of [-1, 1]) reedBundle(ctx, side * 36, 96 - (hurt > 0.6 && side > 0 ? 14 : 0), 25, col, side + 4, [0.2, 0.47, 0.74]);
  const arch = [[-26, -54], [-24, -72], [-12, -84], [0, -86.5], [12, -84], [24, -72], [26, -54]];
  limb(ctx, arch, 12, WALLC.reed, { smooth: true });
  line(ctx, arch.map(([x, y]) => [x * 0.86, y + 1.5]), alpha(shade(WALLC.reed, -0.45), 0.6), 1, { smooth: true });
  line(ctx, arch.map(([x, y]) => [x * 1.08, y - 2.5]), alpha(shade(WALLC.reed, -0.45), 0.6), 1, { smooth: true });
  for (const [x, y, a] of [[-23, -70, -0.55], [0, -86.5, 0], [23, -70, 0.55]]) at(ctx, x, y, a, (c) => rrect(c, -3, -8, 6, 16, 1.4, col.main, { shade: col.dark, light: col.light, lw: 1.8, sd: 1.4 }));
  // The jar lamp. live() makes the firefly glow.
  line(ctx, [[0, -80], [0, -74]], ROPE, 1.2);
  rrect(ctx, -4.5, -74, 9, 11, 3, alpha('#d8f0ff', 0.55), { lw: 1.8, light: false, shade: false });
  rrect(ctx, -5, -75.5, 10, 3, 1, '#b98a55', { lw: 1.4, light: false, shade: false });
  for (const side of [-1, 1]) {
    const mud = (c) => { c.moveTo(side * 22, 2); c.quadraticCurveTo(side * 24, -7, side * 36, -8); c.quadraticCurveTo(side * 50, -7, side * 52, 2); c.closePath(); };
    paint(ctx, mud, WALLC.mud, { sd: 2, ld: 1.2 });
  }
  cracks(ctx, hurt, [[-46, -80, 20, 60], [26, -80, 20, 60]], 61);
}

// Square white posts with balls on top, a curved arbor in the owner's color, a sign with a paw
// print, picket fence each side, and a dog bowl. The left ball has been chewed.
function picketGate(ctx, p) {
  const col = p.color, hurt = p.hurt;
  for (const side of [-1, 1]) {
    for (const [k, x] of [[0, 36], [1, 44], [2, 52]].map(([k, d]) => [k, side * d])) {
      if (hurt > 0.5 && hash(k * 3 + side) < hurt - 0.35) continue;
      picket(ctx, x, 40 + (k % 2) * 1.5, 6.2, side > 0 && k === 1);
    }
    colorBand(ctx, side < 0 ? -57 : 30, side < 0 ? -30 : 57, -33, 5.5, col);
    colorBand(ctx, side < 0 ? -57 : 30, side < 0 ? -30 : 57, -14, 5.5, col);
  }
  // The arbor, then the posts in front of it.
  const arc = [];
  for (let i = 0; i <= 12; i++) { const a = Math.PI + (i / 12) * Math.PI; arc.push([Math.cos(a) * 27, -84 + Math.sin(a) * 16]); }
  limb(ctx, arc, 7, col.main, { light: col.light });
  line(ctx, arc.map(([x, y]) => [x * 1.02, y + 1.6]), col.dark, 1.6);
  for (const x of [-7, 7]) line(ctx, [[x, -98.5], [x * 1.25, -81]], '#f6efe0', 1);
  rrect(ctx, -12, -82, 24, 12, 2, col.main, { shade: col.dark, light: col.light, sd: 2 });
  const paw = (x, y) => { ellipse(ctx, x, y + 1.4, 2.6, 2.1, WALLC.cream, { outline: false, light: false, shade: false }); for (const [dx, dy] of [[-2.6, -1.4], [-0.9, -2.8], [0.9, -2.8], [2.6, -1.4]]) dot(ctx, x + dx, y + dy, 0.9, WALLC.cream); };
  paw(0, -75.5);
  for (const side of [-1, 1]) {
    const x = side * 27;
    const post = (c) => rrectPath(c, x - 5.5, -84, 11, 86, 1.5);
    paint(ctx, post, WALLC.picket, { shade: '#ddd6c6', sd: 3, ld: 1.4 });
    rrect(ctx, x - 7, -89, 14, 5.5, 1.5, WALLC.picket, { shade: '#ddd6c6', lw: 2.2 });
    if (side < 0) {
      // Somebody had a bite of this one: two tooth-marks' worth out of its upper right.
      const r = 5.6, cy = -95, a0 = 0.35, a1 = -1.45;
      const ball = (c) => {
        c.moveTo(x + Math.cos(a0) * r, cy + Math.sin(a0) * r);
        c.arc(x, cy, r, a0, a1 + TAU);
        c.quadraticCurveTo(x - 0.4, cy - 2.2, x + 1.2, cy - 1.6);
        c.quadraticCurveTo(x + 1.4, cy + 0.6, x + Math.cos(a0) * r, cy + Math.sin(a0) * r);
        c.closePath();
      };
      paint(ctx, ball, WALLC.picket, { shade: '#ddd6c6', lw: 2.2, sd: 1.6, ld: 1 });
    } else circle(ctx, x, -95, 5.6, WALLC.picket, { shade: '#ddd6c6', lw: 2.2 });
  }
  // The dog bowl, with somebody's name on it. Nobody can read it.
  paint(ctx, (c) => { c.moveTo(35, -7); c.lineTo(51, -7); c.lineTo(48.5, 1); c.lineTo(37.5, 1); c.closePath(); }, col.main, { shade: col.dark, light: col.light, lw: 2, sd: 1.6 });
  line(ctx, [[39.5, -3.5], [46.5, -3.5]], col.light, 1.2);
  at(ctx, 43, -9, 0.1, (c) => {
    limb(c, [[-4.5, 0], [4.5, 0]], 2.4, WALLC.white, { lw: 1.6 });
    for (const s of [-1, 1]) for (const d of [-1.4, 1.4]) circle(c, s * 5, d, 1.6, WALLC.white, { lw: 1.3, light: false, shade: false });
  });
  cracks(ctx, hurt, [[-32, -80, 10, 70], [22, -80, 10, 70]], 81);
}

// Pastel stone: round towers with roofs in the owner's color and gold hearts on top, heart-shaped
// windows, round battlements, a heart for a keystone, and the tail of something that is asleep up there.
function storyGate(ctx, p) {
  const col = p.color, hurt = p.hurt, top = -70;
  const face = (c) => archedFace(c, -32, 32, top);
  paint(ctx, face, WALLC.pastel[0], { shade: false, light: false, outline: false });
  clipped(ctx, face, (c) => {
    for (let r = 0; r < 10; r++) {
      const y = top + r * 7.4;
      c.fillStyle = WALLC.pastel[r % 4];
      c.fillRect(-33, y, 66, 7.6);
      for (let x = -32 + (r % 2) * 6 - 6; x < 32; x += 12) line(c, [[x, y], [x, y + 7.4]], alpha('#7a6a8a', 0.4), 1);
      line(c, [[-32, y], [32, y]], alpha('#7a6a8a', 0.4), 1);
    }
    c.fillStyle = alpha('#7a6a8a', 0.18); c.fillRect(-32, -7, 64, 9);
  });
  reveal(ctx, WALLC.pastel[1]);
  paint(ctx, face, null);
  paint(ctx, (c) => heartPath(c, 0, -60, 6), GOLD, { lw: 2, sd: 1.6, ld: 1 });
  for (let i = -2; i <= 2; i++) {
    if (hurt > 0.55 && hash(i * 7 + 9) < hurt - 0.4) continue;
    const x = i * 12.5;
    paint(ctx, (c) => { c.moveTo(x - 5, top + 1); c.lineTo(x - 5, top - 4); c.arc(x, top - 4, 5, Math.PI, 0); c.lineTo(x + 5, top + 1); c.closePath(); }, WALLC.pastel[(i + 6) % 4], { sd: 1.6, ld: 1.2 });
  }
  // A small dragon, asleep on the battlements, tail hanging down. Nobody is to wake it.
  limb(ctx, [[-20, top - 6], [-25, top + 4], [-21, top + 13], [-25, top + 21]], 4.2, '#9fd8a8', { smooth: true });
  poly(ctx, [[-25, top + 17], [-30, top + 24], [-22.5, top + 27]], '#7cc08a', { lw: 1.8, light: false, sd: 1 });
  for (const x of [-17, -12]) poly(ctx, [[x - 2.5, top - 12], [x, top - 17], [x + 2.5, top - 12]], '#f7b6cf', { lw: 1.6, light: false, shade: false });
  ellipse(ctx, -14, top - 8, 9, 5.6, '#9fd8a8', { shade: '#7cc08a', lw: 2.2, sd: 2 });
  ellipse(ctx, -4.5, top - 9, 5, 4.2, '#9fd8a8', { shade: '#7cc08a', lw: 2.2, sd: 1.4 });
  eyes(ctx, -3.5, -9.6 + top, { r: 1.2, gap: 0, shut: true });
  dot(ctx, -0.6, top - 8.2, 0.7, OUTLINE);
  line(ctx, [[2, top - 18], [5.5, top - 18], [2, top - 14.5], [5.5, top - 14.5]], OUTLINE, 1.2);
  for (const side of [-1, 1]) {
    const x = side * 41;
    const tower = (c) => rrectPath(c, x - 13, -80, 26, 82, 3);
    paint(ctx, tower, side < 0 ? WALLC.pastel[2] : WALLC.pastel[1], { shade: false, light: false, outline: false });
    clipped(ctx, tower, (c) => {
      c.fillStyle = shade(side < 0 ? WALLC.pastel[2] : WALLC.pastel[1], -0.14); c.fillRect(x + 4.5, -82, 12, 86);
      c.fillStyle = shade(side < 0 ? WALLC.pastel[2] : WALLC.pastel[1], 0.3); c.fillRect(x - 11, -82, 2.4, 86);
      for (let y = -72; y < 2; y += 9) line(c, [[x - 13, y], [x + 13, y + 1.4]], alpha('#7a6a8a', 0.35), 1);
    });
    paint(ctx, tower, null);
    paint(ctx, (c) => heartPath(c, x, -54, 4.2), '#5b4a6a', { lw: 2, shade: false, light: false });
    paint(ctx, (c) => heartPath(c, x, -26, 3.4), '#5b4a6a', { lw: 2, shade: false, light: false });
    cone(ctx, x, -78, 34, 30, col.main, { shade: col.dark, light: col.light, rows: 3 });
    paint(ctx, (c) => heartPath(c, x, -110, 3.4), GOLD, { lw: 1.8, sd: 1.2, ld: 0.8 });
  }
  cracks(ctx, hurt, [[-30, -66, 8, 30], [22, -66, 8, 30], [-52, -60, 22, 50], [30, -60, 22, 50]], 91);
}

// The firefly in the reed gate's jar.
function firefly(ctx, p) {
  const k = 0.55 + 0.45 * Math.sin((p.time || 0) * 3.1);
  glow(ctx, 0 + Math.sin((p.time || 0) * 1.7) * 1.2, -68, 10, '#fff3a0', 0.5 * k);
  dot(ctx, 0 + Math.sin((p.time || 0) * 1.7) * 1.2, -68, 1.4, '#fffbe0');
}

// Each material: its gate painter, how big the gate is (for the scaffold), where its pennants
// stand ([x, the foot of the pole, the pole's height]), where smoke comes from, and its piece.
const GATES = {
  stone: { gate: stoneGate, size: [108, 114], flags: [[-41, -113, 8], [41, -113, 8]], smoke: [[-20, -76], [36, -60]], piece: stonePiece },
  hedge: { gate: hedgeGate, size: [100, 100], flags: [], smoke: [[-30, -70], [24, -60]], piece: hedgePiece },
  wood: { gate: woodGate, size: [110, 104], flags: [[-27, -96, 10], [27, -97, 10]], smoke: [[-30, -70], [30, -60]], piece: woodPiece },
  rock: { gate: rockGate, size: [112, 100], flags: [[44, -96, 16]], smoke: [[-20, -90], [36, -70]], piece: rockPiece },
  reed: { gate: reedGate, size: [104, 100], flags: [[-36, -92, 10], [36, -92, 10]], smoke: [[-30, -80], [30, -70]], piece: reedPiece, live: firefly },
  picket: { gate: picketGate, size: [114, 104], flags: [[0, -99, 10]], smoke: [[-26, -80], [30, -40]], piece: picketPiece },
  storybook: { gate: storyGate, size: [108, 112], flags: [[16, -77, 16]], smoke: [[-20, -74], [36, -60]], piece: storyPiece },
};

export const WALL_MATERIALS = Object.freeze(Object.keys(GATES));

// The art entry for a gate in the given material (stone if it is not one of WALL_MATERIALS).
export function wallGate(material) {
  const name = GATES[material] ? material : 'stone';
  const g = GATES[name];
  const piece = pieceEntry(g.piece);
  const art = {
    w: GATE_BOX.w, h: GATE_BOX.h, material: name, piece,
    draw(ctx, p) {
      const q = { ...p, color: p.color && p.color.main ? p.color : GREY, hurt: clamp(Number.isFinite(p.hurt) ? p.hurt : 0) };
      rising(ctx, q, g.size[0], g.size[1], (c) => g.gate(c, q), GATE_BOX);
    },
    live(ctx, p) {
      if ((p.built ?? 1) < 1) return;
      const col = p.color && p.color.main ? p.color : GREY, time = Number.isFinite(p.time) ? p.time : 0, hurt = p.hurt || 0;
      g.flags.forEach(([x, y, h], i) => flagpole(ctx, x, y, h, col, loop(time + i * 0.37, 1.25), { w: 14, fh: 8, shape: 'pennant', poleW: 1.8 }));
      if (g.live) g.live(ctx, { ...p, time });
      if (hurt > 0.4) g.smoke.forEach(([x, y], i) => smoke(ctx, x, y, time + i * 0.7, hurt));
    },
  };
  return art;
}

// ===================================================================================================
// The frog
// ===================================================================================================
// A mage can turn a unit into a frog for a couple of seconds. frogArt is a unit-style entry
// ({ w, h, draw }, p = { anim, t, color, time }) for the picture that stands in for it: plump,
// startled, in the owner's color, with a pale belly and a small crown, because what else would a
// frog under a spell wear. It never walks or fights, so every anim draws the idle: it breathes,
// and blinks on the third idle frame. Sized to stand in for a foot unit at scale 1.

export const frogArt = {
  w: 60, h: 56,
  draw(ctx, p = {}) {
    const col = p.color && p.color.main ? p.color : GREY;
    const t = Number.isFinite(p.t) ? p.t : 0;
    const b = wave(t), blink = (p.anim || 'idle') === 'idle' && t >= 0.5 && t < 0.75;
    const sq = b * 0.035;
    const belly = WALLC.cream;
    // Far legs, a touch darker.
    ellipse(ctx, -8, -6.5, 8, 6, shade(col.main, -0.16), { light: false, sd: 2 });
    limb(ctx, [[9, -9], [12.5, -1]], 3.6, shade(col.main, -0.16));
    at(ctx, 0, 0, 0, (c) => {
      // The body, breathing.
      const bod = (cc) => smoothPath(cc, [[-17, -4], [-16, -17], [-6, -25], [8, -25], [18, -17], [19, -6], [10, 1], [-8, 1]]);
      paint(c, bod, col.main, { shade: col.dark, light: col.light, sd: 3.4, ld: 1.8, outline: false });
      clipped(c, bod, (cc) => {
        cc.fillStyle = belly; cc.beginPath(); ellipsePath(cc, 7, -5, 11, 8.5); cc.fill();
        cc.fillStyle = shade(belly, -0.12); cc.beginPath(); ellipsePath(cc, 10, -1, 9, 3.6); cc.fill();
        for (const [x, y, r] of [[-9, -18, 2.6], [-3, -21.5, 1.8], [-13, -11, 1.9], [-5, -13, 1.4]]) dot(cc, x, y, r, col.dark);
      });
      paint(c, bod, null);
    }, [1 + sq, 1 - sq]);
    // The near back leg: a big haunch and a webbed foot.
    ellipse(ctx, -7, -6, 9, 7, col.main, { shade: col.dark, light: col.light, sd: 2.4 });
    paint(ctx, (c) => { c.moveTo(-6, 1); c.lineTo(5, -0.5); c.lineTo(7, 1.5); c.lineTo(3.5, 2.2); c.lineTo(4.5, 3.4); c.lineTo(-6, 2.6); c.closePath(); }, col.main, { shade: col.dark, lw: 2, light: false, sd: 1 });
    // The near front leg.
    limb(ctx, [[11, -7.5], [14.5, -1]], 3.8, col.main);
    for (const dx of [-1.6, 1, 3.4]) circle(ctx, 14.5 + dx, 0.4, 1.4, col.main, { lw: 1.3, light: false, shade: false });
    // Eyes on top: big, round, startled. Far eye first.
    const eye = (x, y, r, far) => {
      circle(ctx, x, y, r, far ? shade(col.main, -0.08) : col.main, { shade: col.dark, light: far ? false : col.light, sd: 1.6, lw: 2.2 });
      if (blink) {
        ctx.beginPath(); ctx.arc(x + 0.4, y - 0.4, r * 0.55, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.lineWidth = even(ctx, 1.5); ctx.lineCap = 'round'; ctx.strokeStyle = OUTLINE; ctx.stroke();
      } else {
        circle(ctx, x + 0.4, y - 0.4, r * 0.66, '#ffffff', { lw: 1.4, light: false, shade: false });
        dot(ctx, x + r * 0.22, y - 0.6, r * 0.22, OUTLINE);
      }
    };
    eye(13.5, -25.5 - b * 0.5, 5, true);
    eye(4, -27 - b * 0.5, 6, false);
    // A small crown, slipping.
    at(ctx, -3.5, -29.5 - b * 0.5, -0.45, (c) => {
      rpoly(c, [[-4, 0], [-4.4, -5.5], [-2, -3], [0, -6.5], [2, -3], [4.4, -5.5], [4, 0]], 0.6, GOLD, { lw: 1.6, sd: 1, ld: 0.6 });
      dot(c, 0, -1.6, 0.9, '#e0453a');
    });
    // A wide, wobbly, worried mouth from the snout back under the eye, and a blush.
    line(ctx, [[5, -16.4], [8.5, -15], [12, -16.4], [15.5, -15], [19, -16.6]], OUTLINE, 1.8, { smooth: true });
    ellipse(ctx, 13.5, -19.6, 2.2, 1.2, alpha('#ff6f6f', 0.5), { outline: false, light: false, shade: false });
    dot(ctx, 19.6, -19.6, 0.8, shade(col.main, -0.5));
    // A bead of worry.
    paint(ctx, (c) => { c.moveTo(-11, -27); c.quadraticCurveTo(-8.6, -23.5, -9, -22.2); c.quadraticCurveTo(-11, -20.4, -12.8, -22.4); c.quadraticCurveTo(-13, -24, -11, -27); c.closePath(); }, '#bfe6ff', { lw: 1.3, light: false, shade: false });
  },
};
