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
