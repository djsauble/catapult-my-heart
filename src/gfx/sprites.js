// Draws and caches every unit, building, icon, coin, and crest.
//
//   drawUnit(ctx, faction, type, color, anim, t, x, y, { facing, scale, time, alpha })
//   drawBuilding(ctx, faction, kind, color, x, y, { built, time, hurt, active, scale, alpha })
//   drawIcon(ctx, faction, key, color, x, y, size)
//   drawCurrency(ctx, faction, x, y, size)
//   drawCrest(ctx, faction, x, y, size)
//   drawWallPiece(ctx, faction, color, x, y, { built, hurt, variant, scale, alpha })
//   drawFrog(ctx, color, x, y, scale, time, facing)
//   unitBox(faction, type), buildingBox(faction, kind), wallPieceBox(faction)
//
// x, y is where the thing stands on the ground. color is a player index (0..5), or a
// { main, dark, light } object, or null for a neutral grey.
//
// How the cache works: each picture is drawn once into an offscreen canvas at 2x (more when the
// screen is zoomed in) and blitted after that. Animation frames are cached by rounding t to a
// frame: walk 8, attack 8, idle 4. Buildings round built to eighths and hurt to thirds.
// Art may also have a live(ctx, p) part, which is not cached and is drawn on top every frame.
// Canvases are made only when something is drawn, so importing this in Node is safe.
// Bad art never throws: it draws a grey placeholder and says so once on the console.

import { artFrame, clamp, paint, ellipse, rrect, circle, eyes, roundPath, tones } from './draw.js';
import elves from './art/elves.js';
import dwarves from './art/dwarves.js';
import men from './art/men.js';
import orcs from './art/orcs.js';
import woodland from './art/woodland.js';
import elementals from './art/elementals.js';
import nutria from './art/nutria.js';
import werewolves from './art/werewolves.js';
import mythical from './art/mythical.js';
import { wallGate, frogArt } from './art/shared.js';

const ART = { elves, dwarves, men, orcs, woodland, elementals, nutria, werewolves, mythical };

// The same as PLAYER_COLORS in src/sim/config.js. Kept here so the pictures never depend on rules.
const COLORS = [
  { main: '#2f7fe0', dark: '#1a4f99', light: '#9cc9ff' },
  { main: '#e0453a', dark: '#96261f', light: '#ffa69e' },
  { main: '#f2b632', dark: '#a87510', light: '#ffe08a' },
  { main: '#9b5de5', dark: '#5f2fa3', light: '#d2b3ff' },
  { main: '#1fb5a8', dark: '#0e756c', light: '#8eeae1' },
  { main: '#ff7ab8', dark: '#b8437a', light: '#ffc2de' },
];
const NEUTRAL = { main: '#a39b90', dark: '#6f685f', light: '#d8d2c8' };

// How many cached frames each animation has, and how long a loop of it is meant to take.
// The renderer can use animPhase() to turn a unit's animT into t.
export const ANIM = {
  idle: { frames: 4, period: 1.6 },
  walk: { frames: 8, period: 0.55 },
  attack: { frames: 8, period: 0 },
};

// t for a unit, from what the sim says: its anim, seconds into it, and how long a swing takes.
export function animPhase(anim, animT = 0, attackDur = 0.6) {
  if (anim === 'attack') return clamp(animT / Math.max(0.05, attackDur || 0.6), 0, 0.999);
  const period = (ANIM[anim] || ANIM.idle).period;
  return ((animT / period) % 1 + 1) % 1;
}

export function colorOf(color) {
  if (color && typeof color === 'object' && color.main) return color;
  if (typeof color === 'string') return tones(color);
  if (Number.isInteger(color)) return COLORS[((color % COLORS.length) + COLORS.length) % COLORS.length];
  return NEUTRAL;
}

// ---------------------------------------------------------------------------------------------------
// Canvases, and a cache that forgets the oldest pictures when it gets too big
// ---------------------------------------------------------------------------------------------------

function makeCanvas(w, h) {
  w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return null;
}

// The cap on cached pixels (4 bytes each). Measured after warmUp at resolution 2, with every
// faction's units, buildings, wall pieces, and frog: the costliest player (nutria, 12 units) is
// 10.2 M px, so the biggest map's six players are 61.4 M px. 84 M leaves over a quarter spare for
// buildings going up, hurt states, icons, and zooming in.
const MAX_PIXELS = 84e6;
const cache = new Map();
let cachedPixels = 0;

function remember(key, canvas) {
  cache.set(key, canvas);
  cachedPixels += canvas.width * canvas.height;
  while (cachedPixels > MAX_PIXELS && cache.size > 1) {
    const [oldKey, old] = cache.entries().next().value;
    cache.delete(oldKey);
    cachedPixels -= old.width * old.height;
  }
}

function recall(key) {
  const c = cache.get(key);
  if (c) { cache.delete(key); cache.set(key, c); }   // most recently used goes to the back
  return c;
}

export function clearSpriteCache() { cache.clear(); cachedPixels = 0; }
export function spriteStats() { return { pictures: cache.size, pixels: cachedPixels }; }

// The cache resolution for this ctx and scale: enough pixels to stay crisp, not more.
function resFor(ctx, scale) {
  let k = 1;
  if (ctx && ctx.getTransform) { const m = ctx.getTransform(); k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1; }
  const eff = k * Math.abs(scale || 1);
  return eff <= 0.7 ? 1 : eff <= 2.05 ? 2 : eff <= 3.05 ? 3 : 4;
}

// Things that went wrong in art, once each, for the gallery to show.
export const artProblems = [];
const told = new Set();
function complain(what, err) {
  if (told.has(what)) return;
  told.add(what);
  const text = `${what}: ${err && err.message ? err.message : err}`;
  artProblems.push(text);
  if (typeof console !== 'undefined') console.warn('[art]', text);
}

// Draws art into a fresh canvas with the origin at the ground, w/2 from the left and h - 12 down.
function render(box, res, fn, what) {
  const c = makeCanvas(box.w * res, box.h * res);
  if (!c) return null;
  const g = c.getContext('2d');
  g.setTransform(res, 0, 0, res, (box.w / 2) * res, (box.h - 12) * res);
  artFrame(g);
  g.save();
  try {
    fn(g);
  } catch (err) {
    complain(what, err);
    g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(res, 0, 0, res, (box.w / 2) * res, (box.h - 12) * res);
    artFrame(g);
    g.save();
    placeholderUnit.draw(g, { color: NEUTRAL });
  }
  g.restore();
  return c;
}

// ---------------------------------------------------------------------------------------------------
// Placeholders: a grey hooded somebody, and a grey tent. Never wrong, never pretty.
// ---------------------------------------------------------------------------------------------------

const placeholderUnit = {
  w: 60, h: 64,
  draw(ctx, p) {
    const c = (p && p.color) || NEUTRAL;
    paint(ctx, (g) => roundPath(g, [[-11, 0], [-9, -30], [0, -44], [9, -30], [11, 0]], 6), '#a39b90');
    ellipse(ctx, 2, -28, 7, 6, '#4a4440', { light: false, shade: false });
    eyes(ctx, 3, -28, { gap: 5, r: 1.3, color: '#fff8e0', glint: false });
    rrect(ctx, -11, -12, 22, 5, 2, c.main, { light: false });
  },
};

const placeholderBuilding = {
  w: 120, h: 120,
  draw(ctx, p) {
    const c = (p && p.color) || NEUTRAL;
    paint(ctx, (g) => roundPath(g, [[-44, 0], [-40, -50], [0, -84], [40, -50], [44, 0]], 6), '#bdb5a8');
    paint(ctx, (g) => roundPath(g, [[-10, 0], [-8, -30], [8, -30], [10, 0]], 3), '#4a4440');
    rrect(ctx, -40, -56, 80, 7, 3, c.main, { light: false });
  },
};

function unitArt(faction, type) {
  const art = ART[faction];
  const u = art && art.units && art.units[type];
  return u && typeof u.draw === 'function' ? u : null;
}

// A faction with no gate of its own gets a stone one, so its gates match its stone wall pieces.
const STONE_GATE = wallGate('stone');

function buildingArt(faction, kind) {
  const art = ART[faction];
  const b = art && art.buildings && art.buildings[kind];
  if (b && typeof b.draw === 'function') return b;
  return kind === 'wall' && art ? STONE_GATE : null;
}

const boxOf = (a, fallback) => ({ w: (a && a.w) || fallback.w, h: (a && a.h) || fallback.h });

export function unitBox(faction, type) { return boxOf(unitArt(faction, type), placeholderUnit); }
export function buildingBox(faction, kind) { return boxOf(buildingArt(faction, kind), placeholderBuilding); }

// ---------------------------------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------------------------------

// The cached picture of one unit frame, made if needed.
function unitImage(faction, type, col, a, frame, res) {
  const art = unitArt(faction, type);
  const entry = art || placeholderUnit;
  const key = `u|${art ? faction : '?'}|${art ? type : '?'}|${col.main}|${a}|${frame}|${res}`;
  let img = recall(key);
  if (!img) {
    img = render(boxOf(entry, placeholderUnit), res, (g) => entry.draw(g, { anim: a, t: frame / ANIM[a].frames, color: col, time: 0 }), `${faction}/${type} ${a}`);
    if (img) remember(key, img);
  }
  return img;
}

export function drawUnit(ctx, faction, type, color, anim, t, x, y, { facing = 1, scale = 1, time = 0, alpha = 1 } = {}) {
  const entry = unitArt(faction, type) || placeholderUnit;
  const a = ANIM[anim] ? anim : 'idle';
  const n = ANIM[a].frames;
  let tt = Number.isFinite(t) ? t : 0;
  tt = a === 'attack' ? clamp(tt, 0, 0.999) : ((tt % 1) + 1) % 1;
  const frame = Math.min(n - 1, Math.floor(tt * n));
  const col = colorOf(color);
  const img = unitImage(faction, type, col, a, frame, resFor(ctx, scale));
  if (!img) return;
  const box = boxOf(entry, placeholderUnit);
  ctx.save();
  if (alpha !== 1) ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.scale(facing < 0 ? -scale : scale, scale);
  ctx.drawImage(img, -box.w / 2, -box.h + 12, box.w, box.h);
  if (entry.live) {
    try { artFrame(ctx); entry.live(ctx, { anim: a, t: tt, color: col, time: Number.isFinite(time) ? time : 0 }); } catch (err) { complain(`${faction}/${type} live`, err); }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------------------------------

function buildingImage(faction, kind, col, b, h, ac, res) {
  const art = buildingArt(faction, kind);
  const entry = art || placeholderBuilding;
  const key = `b|${art ? faction : '?'}|${art ? kind : '?'}|${col.main}|${b}|${h}|${ac}|${res}`;
  let img = recall(key);
  if (!img) {
    img = render(boxOf(entry, placeholderBuilding), res, (g) => entry.draw(g, { built: b, color: col, time: 0, hurt: h, active: ac }), `${faction}/${kind}`);
    if (img) remember(key, img);
  }
  return img;
}

export function drawBuilding(ctx, faction, kind, color, x, y, { built = 1, time = 0, hurt = 0, active = 0, scale = 1, alpha = 1 } = {}) {
  const entry = buildingArt(faction, kind) || placeholderBuilding;
  const col = colorOf(color);
  const b = built >= 1 || !Number.isFinite(built) ? 1 : Math.floor(clamp(built) * 8) / 8;
  const h = Math.round(clamp(Number.isFinite(hurt) ? hurt : 0) * 3) / 3;
  const ac = Math.round(clamp(Number.isFinite(active) ? active : 0) * 2) / 2;
  const img = buildingImage(faction, kind, col, b, h, ac, resFor(ctx, scale));
  if (!img) return;
  const box = boxOf(entry, placeholderBuilding);
  ctx.save();
  if (alpha !== 1) ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  if (scale !== 1) ctx.scale(scale, scale);
  ctx.drawImage(img, -box.w / 2, -box.h + 12, box.w, box.h);
  if (entry.live) {
    const live = { built: b, color: col, time: Number.isFinite(time) ? time : 0, hurt: h, active: clamp(Number.isFinite(active) ? active : 0) };
    try { artFrame(ctx); entry.live(ctx, live); } catch (err) { complain(`${faction}/${kind} live`, err); }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------
// Walls: the short pieces the renderer stands round a build zone, between the gates
// ---------------------------------------------------------------------------------------------------

// Pieces are cached in this many variants. The renderer may pass any whole number.
const WALL_VARIANTS = 6;

// The faction's own piece (from its gate, buildings.wall.piece), or null.
function ownWallPiece(faction) {
  const art = ART[faction];
  const gate = art && art.buildings && art.buildings.wall;
  const piece = gate && gate.piece;
  return piece && typeof piece.draw === 'function' ? piece : null;
}

// How big a faction's wall piece is, and how far apart to stand them round the ring.
export function wallPieceBox(faction) {
  const piece = ownWallPiece(faction) || STONE_GATE.piece;
  return { w: piece.w || STONE_GATE.piece.w, h: piece.h || STONE_GATE.piece.h, step: piece.step || STONE_GATE.piece.step };
}

function wallPieceImage(faction, col, b, h, v, res) {
  const own = ownWallPiece(faction);
  const piece = own || STONE_GATE.piece;
  const key = `w|${own ? faction : '?'}|${col.main}|${b}|${h}|${v}|${res}`;
  let img = recall(key);
  if (!img) {
    img = render(boxOf(piece, STONE_GATE.piece), res, (g) => piece.draw(g, { color: col, built: b, hurt: h, variant: v, time: 0 }), `${faction}/wall piece`);
    if (img) remember(key, img);
  }
  return img;
}

// One piece of a faction's wall, standing at x, y. variant: any whole number, so neighbors differ.
// built rises it out of the ground (cached in eighths); hurt is cached in thirds, like buildings.
// A faction with no wall art of its own gets stone.
export function drawWallPiece(ctx, faction, color, x, y, { built = 1, hurt = 0, variant = 0, scale = 1, alpha = 1 } = {}) {
  const piece = ownWallPiece(faction) || STONE_GATE.piece;
  const b = built >= 1 || !Number.isFinite(built) ? 1 : Math.floor(clamp(built) * 8) / 8;
  const h = Math.round(clamp(Number.isFinite(hurt) ? hurt : 0) * 3) / 3;
  const v = Number.isFinite(variant) ? ((Math.trunc(variant) % WALL_VARIANTS) + WALL_VARIANTS) % WALL_VARIANTS : 0;
  const img = wallPieceImage(faction, colorOf(color), b, h, v, resFor(ctx, scale));
  if (!img) return;
  const box = boxOf(piece, STONE_GATE.piece);
  ctx.save();
  if (alpha !== 1) ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  if (scale !== 1) ctx.scale(scale, scale);
  ctx.drawImage(img, -box.w / 2, -box.h + 12, box.w, box.h);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------
// The frog: what a unit looks like for the two seconds a mage has turned it into one
// ---------------------------------------------------------------------------------------------------

function frogImage(col, frame, res) {
  const key = `f|${col.main}|${frame}|${res}`;
  let img = recall(key);
  if (!img) {
    img = render(frogArt, res, (g) => frogArt.draw(g, { anim: 'idle', t: frame / ANIM.idle.frames, color: col, time: 0 }), 'frog');
    if (img) remember(key, img);
  }
  return img;
}

// A frog in the owner's color standing at x, y. scale 1 stands in for a foot unit; pass a little
// more for big units. time (seconds) drives its breathing and blinking; facing -1 looks left.
export function drawFrog(ctx, color, x, y, scale = 1, time = 0, facing = 1) {
  const col = colorOf(color);
  const n = ANIM.idle.frames;
  const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const tt = Number.isFinite(time) ? ((time / ANIM.idle.period) % 1 + 1) % 1 : 0;
  const frame = Math.min(n - 1, Math.floor(tt * n));
  const img = frogImage(col, frame, resFor(ctx, s));
  if (!img) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing < 0 ? -s : s, s);
  ctx.drawImage(img, -frogArt.w / 2, -frogArt.h + 12, frogArt.w, frogArt.h);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------
// Icons: a tidy portrait of a unit (idle) or a building (finished), trimmed and scaled to fit.
// ---------------------------------------------------------------------------------------------------

const BUILDING_KINDS = new Set(['keep', 'barracks', 'tower', 'mine', 'special', 'special2', 'wall']);
const bounds = new Map();

// Where the ink is, in art units: [x0, y0, x1, y1]. Found once per thing by looking at pixels.
// It looks with room to spare round the box, because live() parts (chimney smoke, flags) may
// rise over the top of it, and an icon should fit the whole picture.
const INK_MARGIN = 40;
function inkBounds(id, box, draw) {
  if (bounds.has(id)) return bounds.get(id);
  const res = 1, M = INK_MARGIN;
  const c = makeCanvas((box.w + M * 2) * res, (box.h + M * 2) * res);
  if (!c) return null;   // no canvas here (Node): callers fall back to the box
  const g = c.getContext('2d', { willReadFrequently: true });
  const ox = box.w / 2 + M, oy = box.h - 12 + M;
  g.setTransform(res, 0, 0, res, ox * res, oy * res);
  artFrame(g);
  try { draw(g); } catch { /* the real draw below will complain */ }
  let found = null;
  try {
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        if (data[(y * c.width + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    if (x1 >= x0) found = [x0 / res - ox, y0 / res - oy, (x1 + 1) / res - ox, (y1 + 1) / res - oy];
  } catch { /* no pixels to read: use the box */ }
  found = found || [-box.w / 2, -box.h + 12, box.w / 2, 12];
  bounds.set(id, found);
  return found;
}

// The resting picture of a unit (idle, t 0) or a building (finished, or as far along as built),
// and where its ink is.
function still(faction, key, col, built = 1) {
  const isBuilding = BUILDING_KINDS.has(key);
  const art = isBuilding ? buildingArt(faction, key) : unitArt(faction, key);
  const entry = art || (isBuilding ? placeholderBuilding : placeholderUnit);
  const box = boxOf(entry, isBuilding ? placeholderBuilding : placeholderUnit);
  const b = isBuilding && built < 1 && Number.isFinite(built) ? Math.floor(clamp(built) * 8) / 8 : 1;
  const p = isBuilding ? { built: b, color: col, time: 0, hurt: 0, active: 0 } : { anim: 'idle', t: 0, color: col, time: 0 };
  const draw = (g) => { entry.draw(g, p); if (entry.live) entry.live(g, p); };
  const id = `${isBuilding ? 'b' : 'u'}|${art ? faction : '?'}|${art ? key : '?'}${b < 1 ? `|${b}` : ''}`;
  return { art, box, draw, ink: () => inkBounds(id, box, draw) };
}

// How far above the ground the top of a thing's resting picture is (a negative y, in art
// units). Handy for health bars and pennants. Smoke and flags that rise over the box do not
// count: the answer is never above the top of the box. Falls back to the top of its box.
export function unitTop(faction, type) {
  const s = still(faction, type, NEUTRAL);
  const b = s.ink();
  return b ? Math.max(b[1], -s.box.h + 12) : -s.box.h + 12;
}
// built (optional, 0..1) is for a building going up: the top of its scaffold. A gate ('wall')
// is about as tall as a barracks. A special2 with no picture yet is measured as the special.
export function buildingTop(faction, kind, built = 1) {
  let k = BUILDING_KINDS.has(kind) ? kind : 'keep';
  if (k === 'special2' && !buildingArt(faction, k)) k = 'special';
  const s = still(faction, k, NEUTRAL, built);
  const b = s.ink();
  return b ? Math.max(b[1], -s.box.h + 12) : -s.box.h + 12;
}

export function drawIcon(ctx, faction, key, color, x, y, size) {
  const col = colorOf(color);
  const res = resFor(ctx, 1);
  const { art, draw, ink } = still(faction, key, col);
  const ckey = `i|${art ? faction : '?'}|${art ? key : (BUILDING_KINDS.has(key) ? '?b' : '?u')}|${col.main}|${Math.round(size)}|${res}`;
  let img = recall(ckey);
  if (!img) {
    const b = ink();
    if (!b) return;
    const [bx0, by0, bx1, by1] = b;
    const px = Math.max(4, Math.round(size * res));
    const c = makeCanvas(px, px);
    if (!c) return;
    const g = c.getContext('2d');
    const fitTo = px * 0.92;
    const s = fitTo / Math.max(bx1 - bx0, by1 - by0, 1);
    g.setTransform(s, 0, 0, s, px / 2 - ((bx0 + bx1) / 2) * s, px / 2 - ((by0 + by1) / 2) * s);
    artFrame(g);
    g.save();
    try { draw(g); } catch (err) { complain(`${faction}/${key} icon`, err); }
    g.restore();
    img = c;
    remember(ckey, img);
  }
  ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
}

// ---------------------------------------------------------------------------------------------------
// Money and crests
// ---------------------------------------------------------------------------------------------------

function drawEmblem(ctx, which, faction, x, y, size) {
  const art = ART[faction];
  const fn = art && typeof art[which] === 'function' ? art[which] : null;
  const res = resFor(ctx, 1);
  const key = `${which}|${fn ? faction : '?'}|${Math.round(size)}|${res}`;
  let img = recall(key);
  if (!img) {
    const px = Math.max(4, Math.ceil(size * res));
    const c = makeCanvas(px, px);
    if (!c) return;
    const g = c.getContext('2d');
    g.setTransform(res, 0, 0, res, px / 2, px / 2);
    artFrame(g);
    g.save();
    try {
      if (fn) fn(g, size);
      else circle(g, 0, 0, size * 0.4, NEUTRAL.main, { lw: Math.max(1, size * 0.05) });
    } catch (err) {
      complain(`${faction} ${which}`, err);
    }
    g.restore();
    img = c;
    remember(key, img);
  }
  ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
}

export function drawCurrency(ctx, faction, x, y, size) { drawEmblem(ctx, 'currency', faction, x, y, size); }
export function drawCrest(ctx, faction, x, y, size) { drawEmblem(ctx, 'crest', faction, x, y, size); }

// Draws every frame of a faction in one color now, so the first fight does not stutter.
// Optional: call it when a game starts, once per player. pixelScale is the screen's pixel ratio
// times the zoom you expect (2 is right for most screens).
export function warmUp(faction, color, pixelScale = 2) {
  const art = ART[faction];
  if (!art || !makeCanvas(1, 1)) return;
  const col = colorOf(color);
  const res = resFor(null, pixelScale);
  for (const type of Object.keys(art.units || {})) {
    for (const [anim, { frames }] of Object.entries(ANIM)) for (let i = 0; i < frames; i++) unitImage(faction, type, col, anim, i, res);
  }
  for (const kind of Object.keys(art.buildings || {})) buildingImage(faction, kind, col, 1, 0, 0, res);
  if (!(art.buildings && art.buildings.wall)) buildingImage(faction, 'wall', col, 1, 0, 0, res);
  // Every wall piece, finished, and the frog: small, and a Wall goes up in the middle of a fight.
  for (let v = 0; v < WALL_VARIANTS; v++) wallPieceImage(faction, col, 1, 0, v, res);
  for (let i = 0; i < ANIM.idle.frames; i++) frogImage(col, i, res);
}

export const FACTION_ART = ART;
