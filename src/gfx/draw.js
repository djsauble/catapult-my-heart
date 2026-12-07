// The cartoon drawing kit. Every art file draws with this, so nine factions look like one game.
//
// ===================================================================================================
// ART GUIDE. Read this first. It is short, and it will save you an afternoon.
// ===================================================================================================
//
// THE LOOK
//   A storybook map seen from above, with chunky side-on cartoons standing on it. Big heads (about
//   40% of the height), stubby bodies, tiny legs, and weapons and hats that are too big. Flat fills,
//   then ONE shade and ONE highlight per shape, then a bold outline in warm dark brown (OUTLINE,
//   never black). Round joins everywhere. Saturated, friendly colors. Nothing grim: no blood, no
//   skulls. A beaten unit goes home for a snack. Every unit gets one silly touch (a pot for a
//   helmet, a ram-shaped ram, a cushion for the catapult arm, a cat asleep on the castle wall).
//
// THE BOX (section 6.2 of the spec)
//   Origin (0, 0) is the GROUND, between the feet (or the middle of a building's base). Up is -y.
//   Units face RIGHT. The renderer flips them, so never draw a left-facing unit.
//   An art entry is { w, h, draw(ctx, p), live?(ctx, p) }. The drawing must stay inside x from -w/2
//   to w/2 and y from -h + 12 to 12, or it gets cut off in the cache. Pick w and h to fit YOUR
//   unit's widest pose (a thrust, a lance): the Men use 80 to 124 wide. The box is centered on the
//   feet, so a spear that reaches far forward needs a wide box. Check with ?box=1 in the gallery.
//   Heights: foot units 52 to 58 (hat included), cavalry about 66, siege about 62 tall and 80
//   wide, big specials 76 to 92, goblins 36. Weapons may poke above that.
//   Do not draw the ground shadow, health bar, or selection ring. The renderer does those.
//
// PLAYER COLOR
//   p.color is { main, dark, light }. Put it on something big and obvious: a tunic, a saddle
//   cloth, a roof, a plume, a flag. Every unit and every building must show it, even at 1x.
//   Two players can field the same faction, so it is the only thing that tells them apart.
//   Keep faction greens and browns OFF that part. Fill with main, and pass { shade: c.dark,
//   light: c.light } to paint() for a crisp read. On buildings, the biggest roof is the place.
//
// ANIMATION
//   p.anim is 'idle', 'walk', or 'attack'. p.t runs 0..1 through it. Frames are cached at
//   t = 0, 1/n, 2/n... so test exactly those (the gallery shows them).
//   - idle loops (4 frames, about 1.6 s a loop). Breathe: a bob of a pixel, a little squash.
//   - walk loops (8 frames, about 0.55 s a loop: two steps). It must read as walking at 1x:
//     feet trade places, the lifted foot comes up 3 px, the body bobs DOWN when the feet are apart
//     and UP when they pass, and the free arm swings against the legs. shared.js walkPose() does it.
//     Wheeled things: spin the wheels (one turn a loop), bob a pixel, and show some feet pushing.
//   - attack plays once (8 frames). The blow lands at t = 0.5, which is frame 4 exactly. Wind up
//     on frames 1 to 3 (pull back, lean back, squash), hit on frame 4 (stretch, lean in, the
//     weapon at full reach, the mouth open), hold the follow-through on 5, recover on 6 and 7.
//     strike(t) gives that whole curve as one number (-1 wound up, +1 the blow, 0 at rest).
//     Make the wind-up BIG. A strum, a poke, or a nudge does not read at 1x: the Bard only started
//     to look like he was attacking when his arm went right up over his head first.
//   Frames are cached, so draw() must depend only on p (anim, t, color). It gets time = 0.
//   Anything that should move by itself (a flag on a building, smoke, a glowing core) goes in an
//   optional live(ctx, p) beside draw(). live() is NOT cached: it runs every frame with the real
//   p.time, drawn on top of the cached picture. Keep it cheap: a flag, a puff, a sparkle.
//   Buildings: p = { built, color, time, hurt, active }. Below built 1, draw it half-made: wrap
//   your drawing in rising() from shared.js. hurt 0..1: add cracks() over it, and smoke() in
//   live(). active (0..1, "just fired") is cached in halves: show it with a pose, not a flash.
//   live() should draw nothing while built < 1 (the flagpoles are not up yet).
//
// LINES AND SHADING
//   - LINE (2.5) for every outline. THIN (1.6) for lines inside a shape: planks, mortar, folds.
//     paint() keeps outlines even when you ctx.scale() a part, so a small crewman inside a
//     catapult has the same line weight as the catapult. Use at(ctx, x, y, rot, fn, scale).
//   - Draw back to front: far arm and far leg first, then the body, the head, the near arm.
//     Overlapping outlines are the look, not a mistake.
//   - The light comes from the top left, always, whatever you rotate. paint() handles it.
//   - One shade, one highlight. If a shape looks muddy, turn its highlight off ({ light: false }).
//     Round stone towers look round with a shade strip down the right and a thin highlight down
//     the left (see roundStone in men.js) rather than the usual crescent.
//
// LESSONS FROM DRAWING THE MEN (each one cost a round of screenshots)
//   - At 1x a unit is about 55 px tall and the outline is most of what you see. Details under
//     2 px vanish. Big shapes win: an oversized bow, a pot for a hat, a plume twice the size of
//     the head. Every Men unit is told apart by its hat or its mount first, its weapon second.
//   - Faces: the near eye is the bigger one, on the left; the far eye sits by the nose bump on
//     the right. Anything small and outlined near the eyes reads as a third eye. That is why
//     round ears have no outline. Keep weapons and poles OUT of the face: hold a staff at
//     x = 10 (body space) or more, not 7, or the shaft covers the far eye and nose.
//   - Long weapons: lower them in the attack and slide them back along the shaft (pose.slide) so
//     the tip stays in the box. The Pikeman's pike slides 16, the Militia's fork 9.
//   - A bowstring across the body looks like a scratch on the picture. Draw a slack string with
//     the bow, behind the body; bring it forward only while it is being drawn.
//   - A catapult at rest must still look like a catapult: cock the arm well up, not flat.
//     A ram with a flat roof looked like a wagon; a little A-frame roof made it a ram.
//   - Mounted: keep the weapon above the mount's head at rest (the lance tilts up), or the
//     head disappears. Lower it for the charge only.
//   - Check the units on snow and on dark rock (?bg=snow, ?bg=rock): white bits vanish on one,
//     dark outlines merge on the other. Big fills in the player color carry them on both.
//
// HOW TO MAKE A NEW UNIT, in practice
//   1. Copy the nearest Men unit (src/gfx/art/men.js). Change the look object (colors, hats,
//      held items) before you change any poses. Most units are folk() plus a pose helper from
//      shared.js (idlePose, walkPose, thrustPose, chopPose, throwPose, bowPose), with a few
//      numbers changed after. Animals: beast() and beastPose(), or folk() with a look.head hook.
//   2. Open tools/gallery.html?faction=yours&t=0.4 and look at it at 3x AND at 1x.
//      ?only=yourkey&scale=8 zooms on one unit or building. ?box=1 shows the box.
//   3. Fix the silhouette first, then color, then details. Then make the walk walk.
//   4. Screenshot it (node tools/shot.mjs), Read the PNG, and be honest. Then do it again.
//
// ===================================================================================================

export const OUTLINE = '#2b2420';
export const LINE = 2.5;
export const THIN = 1.6;
export const TAU = Math.PI * 2;

const WARM_DARK = [43, 36, 32];
const WARM_LIGHT = [255, 250, 236];
const BIG = 1e4;
// The light comes from up here, a little to the left (in screen space).
const LIGHT_DIR = (() => { const x = -0.42, y = -1; const l = Math.hypot(x, y); return [x / l, y / l]; })();

// ---------------------------------------------------------------------------------------------------
// Numbers and animation curves
// ---------------------------------------------------------------------------------------------------

export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const easeIn = (t) => { t = clamp(t); return t * t; };
export const easeOut = (t) => { t = clamp(t); return 1 - (1 - t) * (1 - t); };
// 0 before a, 1 after b, a straight line between.
export const ramp = (t, a, b) => clamp((t - a) / (b - a));
// A sine that loops n times as t goes 0..1.
export const wave = (t, n = 1, phase = 0) => Math.sin(TAU * (t * n + phase));
// Seconds into a 0..1 loop of the given period. For live() parts.
export const loop = (time, period = 1) => (((time / period) % 1) + 1) % 1;
// A steady fake random number from a whole number. Same n, same answer.
export function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

// The whole attack in one number. 0 at rest, sinks to -1 at the full wind-up (t about 0.38),
// snaps to +1 at the blow (t = at), holds a moment, then eases back to 0 by t = 1.
export function strike(t, at = 0.5) {
  const w0 = at * 0.22, w1 = at * 0.76;
  if (t < w0) return 0;
  if (t < w1) return -ease((t - w0) / (w1 - w0));
  if (t < at) return -1 + 2 * easeIn((t - w1) / (at - w1));
  const r = (t - at) / (1 - at);
  return r < 0.22 ? 1 : 1 - ease((r - 0.22) / 0.78);
}

// A bowstring or a sling: 0 at rest, pulls to 1 just before the release at t = at, then 0.
export function pull(t, at = 0.5, from = 0.1) {
  if (t >= at) return 0;
  return ease((t - from) / (at - 0.06 - from));
}

// ---------------------------------------------------------------------------------------------------
// Color
// ---------------------------------------------------------------------------------------------------

const colorMemo = new Map();
const memo = (key, make) => {
  let v = colorMemo.get(key);
  if (v === undefined) { v = make(); if (colorMemo.size > 4000) colorMemo.clear(); colorMemo.set(key, v); }
  return v;
};

export function rgb(c) {
  if (Array.isArray(c)) return c;
  let h = String(c || '#888888').trim().replace('#', '');
  if (h.length === 3 || h.length === 4) h = h.split('').map((ch) => ch + ch).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function hex(c) {
  return '#' + c.slice(0, 3).map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
}

// Blend two colors. t = 0 is a, t = 1 is b.
export function mix(a, b, t) {
  return memo(`m${a}|${b}|${t}`, () => {
    const A = rgb(a), B = rgb(b);
    return hex([lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)]);
  });
}

// Darker (amount below 0) or lighter (above 0). -0.25 is a good shade, 0.3 a good highlight.
// Darkening keeps the hue rich and leans warm; lightening leans toward warm paper white.
export function shade(c, amount) {
  return memo(`s${c}|${amount}`, () => {
    const A = rgb(c);
    if (amount >= 0) return hex(A.map((v, i) => lerp(v, WARM_LIGHT[i], amount)));
    const k = 1 + amount;
    return hex(A.map((v, i) => lerp(v * k, WARM_DARK[i], -amount * 0.18)));
  });
}

// A pale, chalky version: toward plain white. Good for cloth trims and moonlight.
export function tint(c, amount = 0.4) { return mix(c, '#ffffff', amount); }

// A CSS color with see-through.
export function alpha(c, a) { const [r, g, b] = rgb(c); return `rgba(${r},${g},${b},${a})`; }

// { main, dark, light } from one color, shaped like a player color.
export function tones(c) { return { main: c, dark: shade(c, -0.32), light: shade(c, 0.45) }; }

// ---------------------------------------------------------------------------------------------------
// Transforms. paint() keeps outlines even under ctx.scale(), measured against the frame that
// sprites.js marks with artFrame() before it calls your draw(). You never need to call artFrame.
// ---------------------------------------------------------------------------------------------------

let frameScale = 0;   // 0: nobody marked a frame, so take ctx.scale() at face value

export function artFrame(ctx) {
  frameScale = ctx.getTransform ? matScale(ctx.getTransform()) : 0;
}

function matScale(m) { return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1; }

// How much bigger a local unit is than a sprite pixel, right now.
function nested(ctx) {
  if (!frameScale || !ctx.getTransform) return 1;
  return matScale(ctx.getTransform()) / frameScale;
}

// A line width in local units that comes out as lw sprite pixels.
export function even(ctx, lw = LINE) { return lw / nested(ctx); }

// The direction toward the light, in local units, as a unit vector.
function lightVector(ctx) {
  if (!ctx.getTransform) return LIGHT_DIR;
  const m = ctx.getTransform();
  const det = m.a * m.d - m.b * m.c || 1;
  // Inverse of the linear part, applied to the screen-space light direction.
  const x = (m.d * LIGHT_DIR[0] - m.c * LIGHT_DIR[1]) / det;
  const y = (-m.b * LIGHT_DIR[0] + m.a * LIGHT_DIR[1]) / det;
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

// Run fn with the origin moved to x, y and turned by rot (radians, clockwise).
// s may be a number or [sx, sy]. Everything is put back afterward.
export function at(ctx, x, y, rot, fn, s = 1) {
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  if (s !== 1) { if (Array.isArray(s)) ctx.scale(s[0], s[1]); else ctx.scale(s, s); }
  fn(ctx);
  ctx.restore();
}

// Draw fn clipped to a shape.
export function clipped(ctx, build, fn) {
  ctx.save();
  ctx.beginPath();
  build(ctx);
  ctx.clip();
  fn(ctx);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------
// Paths. These only trace; paint() and the shape helpers fill and outline.
// ---------------------------------------------------------------------------------------------------

export function rrectPath(ctx, x, y, w, h, r = 4) {
  if (w < 0) { x += w; w = -w; }
  if (h < 0) { y += h; h = -h; }
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function ellipsePath(ctx, cx, cy, rx, ry, rot = 0) {
  ctx.moveTo(cx + Math.cos(rot) * rx, cy + Math.sin(rot) * rx);
  ctx.ellipse(cx, cy, Math.abs(rx), Math.abs(ry), rot, 0, TAU);
  ctx.closePath();
}

export function polyPath(ctx, pts, close = true) {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
}

// A polygon with rounded corners. r is the corner radius; a point [x, y, r] sets its own.
export function roundPath(ctx, pts, r = 4) {
  const n = pts.length;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[n - 1], pts[0]);
  ctx.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i], prev = pts[(i + n - 1) % n], next = pts[(i + 1) % n];
    const m = mid(p, next);
    const room = Math.min(Math.hypot(p[0] - prev[0], p[1] - prev[1]), Math.hypot(next[0] - p[0], next[1] - p[1])) / 2;
    const rr = Math.max(0, Math.min(p[2] ?? r, room));
    if (rr > 0.01) ctx.arcTo(p[0], p[1], m[0], m[1], rr); else ctx.lineTo(p[0], p[1]);
  }
  ctx.closePath();
}

// A soft closed curve through the midpoints of the points: blobs, leaves, clouds, manes.
export function smoothPath(ctx, pts, close = true) {
  const n = pts.length;
  if (!close) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < n - 1; i++) {
      const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
    }
    ctx.lineTo(pts[n - 1][0], pts[n - 1][1]);
    return;
  }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const s = mid(pts[n - 1], pts[0]);
  ctx.moveTo(s[0], s[1]);
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
  }
  ctx.closePath();
}

// A lumpy round blob, the same every time for the same seed.
export function blobPath(ctx, cx, cy, rx, ry, lumps = 7, wobble = 0.12, seed = 1) {
  const pts = [];
  for (let i = 0; i < lumps; i++) {
    const a = (i / lumps) * TAU + hash(seed + i * 3.1) * 0.4;
    const k = 1 + (hash(seed * 7 + i) - 0.5) * 2 * wobble;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  smoothPath(ctx, pts);
}

// ---------------------------------------------------------------------------------------------------
// Painting: fill, one shade, one highlight, outline.
// ---------------------------------------------------------------------------------------------------

// The heart of the kit. build(ctx) traces the shape. Options:
//   shade: true (derived), a color, or false. sd: its thickness (local units, default 2.6).
//   light: true (derived), a color, or false. ld: its thickness (default 1.6).
//   lw: outline width in sprite pixels (default LINE). line: outline color. outline: false to skip.
//   rule: 'evenodd' for shapes with holes.
// The shade is a crescent on the side away from the light; the highlight a thin rim facing it.
export function paint(ctx, build, fill, o = {}) {
  const rule = o.rule || 'nonzero';
  ctx.beginPath();
  build(ctx);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill(rule);
    const flat = typeof fill === 'string';
    const sh = o.shade === undefined ? flat : o.shade;
    const li = o.light === undefined ? flat : o.light;
    if (sh || li) {
      const [lx, ly] = lightVector(ctx);
      ctx.save();
      ctx.clip(rule);
      if (sh) {
        const d = o.sd ?? 2.6;
        ctx.beginPath();
        ctx.rect(-BIG, -BIG, 2 * BIG, 2 * BIG);
        ctx.save(); ctx.translate(lx * d, ly * d); build(ctx); ctx.restore();
        ctx.fillStyle = sh === true ? shade(fill, -0.22) : sh;
        ctx.fill('evenodd');
      }
      if (li) {
        const d = o.ld ?? 1.6;
        ctx.beginPath();
        ctx.rect(-BIG, -BIG, 2 * BIG, 2 * BIG);
        ctx.save(); ctx.translate(-lx * d, -ly * d); build(ctx); ctx.restore();
        ctx.fillStyle = li === true ? shade(fill, 0.32) : li;
        ctx.fill('evenodd');
      }
      ctx.restore();
      ctx.beginPath();
      build(ctx);
    }
  }
  if (o.outline !== false) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = even(ctx, o.lw ?? LINE);
    ctx.strokeStyle = o.line || OUTLINE;
    ctx.stroke();
  }
}

// Shading that suits the size of the shape, so small things are not all shade.
const fit = (size, o) => ({ sd: Math.min(2.6, size * 0.3), ld: Math.min(1.6, size * 0.16), ...o });

export function rrect(ctx, x, y, w, h, r, fill, o = {}) {
  paint(ctx, (c) => rrectPath(c, x, y, w, h, r), fill, fit(Math.min(Math.abs(w), Math.abs(h)), o));
}

export function ellipse(ctx, cx, cy, rx, ry, fill, o = {}) {
  paint(ctx, (c) => ellipsePath(c, cx, cy, rx, ry, o.rot || 0), fill, fit(Math.min(rx, ry) * 2, o));
}

export function circle(ctx, cx, cy, r, fill, o = {}) { ellipse(ctx, cx, cy, r, r, fill, o); }

function boxSize(pts) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  return Math.min(x1 - x0, y1 - y0);
}

// A polygon. Corners are sharp but the outline joins are round.
export function poly(ctx, pts, fill, o = {}) {
  paint(ctx, (c) => polyPath(c, pts), fill, fit(boxSize(pts), o));
}

// A polygon with rounded corners (r, or a third number on a point).
export function rpoly(ctx, pts, r, fill, o = {}) {
  paint(ctx, (c) => roundPath(c, pts, r), fill, fit(boxSize(pts), o));
}

// A soft shape through the given points.
export function soft(ctx, pts, fill, o = {}) {
  paint(ctx, (c) => smoothPath(c, pts), fill, fit(boxSize(pts), o));
}

export function blob(ctx, cx, cy, rx, ry, fill, o = {}) {
  paint(ctx, (c) => blobPath(c, cx, cy, rx, ry, o.lumps ?? 7, o.wobble ?? 0.12, o.seed ?? 1), fill, fit(Math.min(rx, ry) * 2, o));
}

// A plain stroke with round ends, no outline. For strings, ropes, mortar, whiskers.
export function line(ctx, pts, color = OUTLINE, w = THIN, o = {}) {
  ctx.beginPath();
  if (o.smooth && pts.length > 2) smoothPath(ctx, pts, false); else polyPath(ctx, pts, false);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = o.raw ? w : even(ctx, w);
  ctx.strokeStyle = color;
  ctx.stroke();
}

// A thick outlined stroke along points: arms, legs, poles, shafts, tails.
// w is the width of the fill. The outline adds LINE / 2 each side, same as every other shape.
// o.smooth bends it through the points. o.light draws a thin highlight stripe along it.
export function limb(ctx, pts, w, fill, o = {}) {
  const lw = even(ctx, o.lw ?? LINE);
  const trace = () => {
    ctx.beginPath();
    if (o.smooth && pts.length > 2) smoothPath(ctx, pts, false); else polyPath(ctx, pts, false);
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = o.cap || 'round';
  trace();
  ctx.strokeStyle = o.line || OUTLINE;
  ctx.lineWidth = w + lw;
  ctx.stroke();
  trace();
  ctx.strokeStyle = fill;
  ctx.lineWidth = Math.max(0.4, w - lw);
  ctx.stroke();
  if (o.light && w > 3.5) {
    const [lx, ly] = lightVector(ctx);
    ctx.save();
    ctx.translate(-lx * w * 0.18, -ly * w * 0.18);
    trace();
    ctx.strokeStyle = o.light === true ? shade(fill, 0.3) : o.light;
    ctx.lineWidth = Math.max(0.4, (w - lw) * 0.32);
    ctx.stroke();
    ctx.restore();
  }
}

// A plank or beam between two points, with square-ish ends. For frames, posts, and siege.
export function beam(ctx, x1, y1, x2, y2, w, fill, o = {}) {
  const a = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1);
  at(ctx, x1, y1, a, (c) => {
    rrect(c, 0, -w / 2, len, w, o.r ?? Math.min(2, w / 3), fill, o);
    if (o.grain) line(c, [[w * 0.6, 0], [len - w * 0.6, 0]], shade(fill, -0.25), 1);
  });
}

export function dot(ctx, x, y, r, color = OUTLINE) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
}

// ---------------------------------------------------------------------------------------------------
// Faces. Units face right, so eyes and nose sit toward +x.
// ---------------------------------------------------------------------------------------------------

// Two dot eyes. x, y is the middle between them. In a three-quarter view facing right, the near
// eye (left) is the bigger one and the far eye (right, by the nose) is narrower.
// o.gap: distance between eyes. o.r: eye size. o.shut: closed (little arcs). o.happy: ^ ^.
// o.brow: 0 none, else brows tilted that much (1 = cross, -1 = worried). o.look: -1..1 shifts pupils.
export function eyes(ctx, x, y, o = {}) {
  const gap = o.gap ?? 5, r = o.r ?? 1.5, color = o.color || OUTLINE;
  const spots = gap > 0 ? [[x - gap / 2, y, 1, 1], [x + gap / 2, y, 0.78, 0.92]] : [[x, y, 1, 1]];
  for (const [ex, ey, kx, ky] of spots) {
    const k = ky, rx = r * kx, ry = r * 1.4 * ky;
    if (o.shut || o.happy) {
      ctx.beginPath();
      if (o.happy) ctx.arc(ex, ey + ry * 0.4, rx * 1.3, Math.PI * 1.15, Math.PI * 1.85);
      else ctx.arc(ex, ey - ry * 0.2, rx * 1.3, Math.PI * 0.15, Math.PI * 0.85);
      ctx.lineWidth = even(ctx, 1.3);
      ctx.lineCap = 'round';
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ellipsePath(ctx, ex + (o.look || 0) * rx * 0.5, ey, rx, ry);
      ctx.fillStyle = color;
      ctx.fill();
      if (o.glint !== false && r >= 1.3) dot(ctx, ex + (o.look || 0) * rx * 0.5 - rx * 0.3, ey - ry * 0.4, rx * 0.32, '#ffffff');
    }
    if (o.brow) {
      const b = o.brow, bw = rx * 1.6;
      // Cross brows dip toward the nose (the +x side). Worried ones lift there.
      line(ctx, [[ex - bw, ey - ry - 1.6 - b * 0.9], [ex + bw, ey - ry - 1.6 + b * 0.9]], color, 1.3);
    }
  }
}

// A mouth at x, y. kind: 'smile', 'grin', 'open', 'o', 'flat', 'grit', 'none'. s is its size.
export function mouth(ctx, x, y, kind = 'smile', s = 2.4) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = even(ctx, 1.3);
  ctx.beginPath();
  if (kind === 'smile') { ctx.arc(x, y - s * 0.55, s, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke(); }
  else if (kind === 'flat') { ctx.moveTo(x - s * 0.7, y); ctx.lineTo(x + s * 0.7, y); ctx.stroke(); }
  else if (kind === 'grin' || kind === 'open' || kind === 'grit') {
    const h = kind === 'open' ? s * 1.25 : s * 0.85;
    ctx.moveTo(x - s, y - h * 0.25);
    ctx.quadraticCurveTo(x, y - h * 0.4, x + s, y - h * 0.25);
    ctx.quadraticCurveTo(x + s * 0.6, y + h, x - s * 0.1, y + h * 0.8);
    ctx.quadraticCurveTo(x - s * 0.8, y + h * 0.5, x - s, y - h * 0.25);
    ctx.closePath();
    ctx.fillStyle = kind === 'grit' ? '#fffdf5' : '#7a2e2a';
    ctx.fill();
    if (kind === 'open') { ctx.save(); ctx.clip(); ctx.beginPath(); ellipsePath(ctx, x, y + h * 0.85, s * 0.7, h * 0.4); ctx.fillStyle = '#e8737a'; ctx.fill(); ctx.restore(); }
    if (kind === 'grin') { ctx.save(); ctx.clip(); ctx.fillStyle = '#fffdf5'; ctx.fillRect(x - s, y - h, s * 2, h * 0.75); ctx.restore(); }
    ctx.stroke();
  } else if (kind === 'o') {
    ctx.arc(x, y + s * 0.2, s * 0.55, 0, TAU);
    ctx.fillStyle = '#7a2e2a';
    ctx.fill();
    ctx.stroke();
  }
}

// A round cartoon head at x, y, facing right, with a face. Returns nothing; draw hats after.
// o: { eyes: {...eyes options}, mouth: 'smile', nose: true, ear: 'round' | 'pointy' | 'none',
//      blush: true, shape: [rx, ry] for a not-quite-round head, light/shade like paint }
export function head(ctx, x, y, r, skin, o = {}) {
  const [rx, ry] = o.shape || [r, r];
  ellipse(ctx, x, y, rx, ry, skin, { sd: r * 0.26, ld: 1.6, ...(o.paint || {}) });
  const ear = o.ear ?? 'round';
  if (ear === 'round') {
    // No outline: an outlined ear this small reads as a third eye.
    const ex = x - rx * 0.48, ey = y + ry * 0.14, er = r * 0.25;
    ellipse(ctx, ex, ey, er, er * 1.2, shade(skin, -0.07), { outline: false, light: false, shade: false });
    ctx.beginPath();
    ctx.arc(ex + er * 0.2, ey, er * 0.7, Math.PI * 0.55, Math.PI * 1.45);
    ctx.lineWidth = even(ctx, 1.2);
    ctx.lineCap = 'round';
    ctx.strokeStyle = shade(skin, -0.4);
    ctx.stroke();
  } else if (ear === 'pointy') {
    rpoly(ctx, [[x - rx * 0.32, y - ry * 0.05], [x - rx * 1.15, y - ry * 0.62, 1], [x - rx * 0.52, y + ry * 0.32]], 2, skin, { light: false });
  }
  if (o.blush !== false) {
    ctx.beginPath();
    ellipsePath(ctx, x + rx * 0.12, y + ry * 0.42, r * 0.2, r * 0.12);
    ctx.fillStyle = alpha('#ff6f6f', 0.4);
    ctx.fill();
  }
  eyes(ctx, x + rx * 0.4, y + ry * 0.04, { gap: r * 0.5, r: Math.max(1.3, r * 0.15), ...(o.eyes || {}) });
  if (o.nose !== false) ellipse(ctx, x + rx * 0.92, y + ry * 0.24, r * 0.2, r * 0.18, skin, { light: false, sd: 1 });
  if (o.mouth !== 'none') mouth(ctx, x + rx * 0.5, y + ry * 0.55, o.mouth || 'smile', r * 0.18);
}

// ---------------------------------------------------------------------------------------------------
// Cloth, poles, stars, glows, and patterns
// ---------------------------------------------------------------------------------------------------

// A flag that waves. Hangs from a pole at x (its left edge), top at y, flies right.
// phase 0..1 loops one wave (use p.t in a unit, loop(p.time) in live()).
// o.shape: 'banner' | 'pennant' | 'swallowtail'. o.amp: how much it waves. o.emblem(ctx, cx, cy, s).
export function flag(ctx, x, y, w, h, fill, phase = 0, o = {}) {
  const shape = o.shape || 'banner', amp = o.amp ?? h * 0.16, k = o.waves ?? 1.1, n = 12;
  const off = (u) => Math.sin(TAU * (u * k - phase)) * amp * (0.2 + u) + (o.droop || 0) * u * u;
  const topY = (u) => y + off(u) + (shape === 'pennant' ? u * h * 0.5 : 0);
  const botY = (u) => y + h + off(u) - (shape === 'pennant' ? u * h * 0.5 : 0);
  const build = (c) => {
    c.moveTo(x, topY(0));
    for (let i = 1; i <= n; i++) { const u = i / n; c.lineTo(x + u * w, topY(u)); }
    if (shape === 'swallowtail') c.lineTo(x + w * 0.76, y + h / 2 + off(0.76));
    for (let i = n; i >= 0; i--) { const u = i / n; c.lineTo(x + u * w, botY(u)); }
    c.closePath();
  };
  paint(ctx, build, fill, { shade: false, light: false, outline: false });
  // Folds: the side of each ripple facing away is in shade, the crest catches the light.
  clipped(ctx, build, (c) => {
    for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n, um = (u0 + u1) / 2;
      const slope = Math.cos(TAU * (um * k - phase));
      if (slope < -0.35 || slope > 0.75) {
        c.fillStyle = slope < 0 ? (o.dark || shade(fill, -0.25)) : (o.light || shade(fill, 0.3));
        c.fillRect(x + u0 * w - 0.3, y - h, (u1 - u0) * w + 0.6, h * 3);
      }
    }
    if (o.emblem) o.emblem(c, x + w * 0.42, y + h / 2 + off(0.42), h);
  });
  paint(ctx, build, null, { lw: o.lw });
}

// A banner hanging straight down from a bar: castles, halls, and tents. Pointed or notched foot.
// o.foot: 'point' | 'notch' | 'flat'. o.sway: a small sideways ripple, any number.
export function banner(ctx, x, y, w, h, fill, o = {}) {
  const foot = o.foot || 'point', sw = o.sway || 0;
  const pts = [[x - w / 2, y], [x + w / 2, y], [x + w / 2 + sw, y + h * 0.86]];
  if (foot === 'point') pts.push([x + sw * 1.2, y + h]);
  else if (foot === 'notch') pts.push([x + w / 2 + sw, y + h], [x + sw * 1.2, y + h * 0.8], [x - w / 2 + sw, y + h]);
  else pts.push([x + w / 2 + sw, y + h], [x - w / 2 + sw, y + h]);
  pts.push([x - w / 2 + sw, y + h * 0.86]);
  rpoly(ctx, pts.map((p) => [p[0], p[1], 1.2]), 1.2, fill, { shade: o.shade ?? shade(fill, -0.22), light: o.light ?? false, sd: w * 0.22 });
  if (o.emblem) at(ctx, x + sw * 0.5, y + h * 0.42, 0, (c) => o.emblem(c, w));
  beam(ctx, x - w / 2 - 2, y, x + w / 2 + 2, y, 2.6, o.bar || '#8a5a34', { light: false, shade: false });
}

// A pole with a knob on top. For flags and banners.
export function pole(ctx, x, top, bottom, o = {}) {
  limb(ctx, [[x, bottom], [x, top]], o.w ?? 2.4, o.color || '#8a5a34');
  if (o.knob !== false) circle(ctx, x, top - 1, o.knobR ?? 2.2, o.knobColor || '#f2c230', { sd: 1 });
}

// A star with a fill and outline. For crests, stun marks, and things that are very pleased.
export function star(ctx, x, y, r, fill = '#ffd84a', o = {}) {
  const n = o.points || 5, inner = o.inner || 0.48, pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i / (n * 2)) * TAU + (o.rot || 0);
    const rr = i % 2 ? r * inner : r;
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr, i % 2 ? 0.5 : 1]);
  }
  rpoly(ctx, pts, 1, fill, o);
}

// A four-point twinkle with no outline. For gold, magic, and polished helmets.
export function sparkle(ctx, x, y, r, color = '#fffbe0') {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fillStyle = color;
  ctx.fill();
}

// A soft round glow. For embers, magic cores, and lanterns. Not for characters' bodies.
export function glow(ctx, x, y, r, color, strength = 0.6) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, alpha(color, strength));
  g.addColorStop(1, alpha(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

// A pattern laid over a shape, clipped to it. kind: 'stripes' (upright), 'bands' (across),
// 'slant', 'checks', 'diamonds', 'dots'. s is the size of one repeat. Heraldry lives here.
export function motif(ctx, build, kind, color, s = 6, o = {}) {
  clipped(ctx, build, (c) => {
    c.fillStyle = color;
    const x0 = o.x0 ?? -200, x1 = o.x1 ?? 200, y0 = o.y0 ?? -300, y1 = o.y1 ?? 60;
    if (kind === 'stripes') for (let x = x0; x < x1; x += s * 2) c.fillRect(x, y0, s, y1 - y0);
    else if (kind === 'bands') for (let y = y0; y < y1; y += s * 2) c.fillRect(x0, y, x1 - x0, s);
    else if (kind === 'slant') {
      for (let x = x0 - (y1 - y0); x < x1; x += s * 2) {
        c.beginPath(); c.moveTo(x, y1); c.lineTo(x + s, y1); c.lineTo(x + s + (y1 - y0), y0); c.lineTo(x + (y1 - y0), y0); c.closePath(); c.fill();
      }
    } else if (kind === 'checks') {
      for (let y = y0, r = 0; y < y1; y += s, r++) for (let x = x0 + (r % 2) * s; x < x1; x += s * 2) c.fillRect(x, y, s, s);
    } else if (kind === 'diamonds') {
      for (let y = y0, r = 0; y < y1; y += s, r++) {
        for (let x = x0 + (r % 2) * s; x < x1; x += s * 2) {
          c.beginPath(); c.moveTo(x, y - s / 2); c.lineTo(x + s / 2, y); c.lineTo(x, y + s / 2); c.lineTo(x - s / 2, y); c.closePath(); c.fill();
        }
      }
    } else if (kind === 'dots') {
      for (let y = y0, r = 0; y < y1; y += s, r++) for (let x = x0 + (r % 2) * s / 2; x < x1; x += s) dot(c, x, y, s * 0.18, color);
    }
  });
}
