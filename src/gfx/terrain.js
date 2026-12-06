// The ground the game is played on: grass, sand, snow, or ash, with roads, build zones, and the
// scenery. Everything flat is painted once into big tiles and blitted after that. Everything tall
// is a prop, so the renderer can sort it in with the units, and a unit can walk behind a tree.
//
//   import { createTerrain, THEMES } from './gfx/terrain.js';
//   const terrain = createTerrain(map, nav, { seed: 1 });   // nav is optional: it is made if missing
//   terrain.draw(ctx, { x, y, w, h })     // ctx is in world units. Blits only the tiles that touch rect.
//   terrain.drawGlow(ctx, rect, time)     // optional, right after draw: lava pulses and water glints
//   terrain.props                         // tall scenery, sorted by y: [{ x, y, r, w, h, kind, draw(ctx, time) }]
//                                         // draw() works in world units with the origin at the prop's foot,
//                                         // so translate to (x, y) first. It fits x from -w/2 to w/2, y from -h + 12 to 12.
//   terrain.thumbnail(w, h)               // a small canvas of the whole map. canvas.view = { x, y, scale }.
//   terrain.warm(ms?)                     // paint ahead of time. With ms, stops after about that long; true when all done.
//   terrain.dispose()                     // lets go of the tiles
//   terrain.bounds                        // the painted area: the map plus MARGIN on every side
//
// How the tiles stay seamless: every bit of scenery is placed for the whole map first, from the
// seed, and kept in lists. A tile paints whatever in those lists touches it, in the same order, at
// the same world spot. So a pebble on a seam is drawn half in one tile and half in the next.
//
// Props are cached at twice world size. Their shadows are baked into the ground, so the renderer
// does not need to draw another.

import {
  OUTLINE, LINE, TAU, shade, alpha, artFrame, even, hash,
  paint, ellipse, circle, rrect, rpoly, poly, soft, blobPath, roundPath,
  line, limb, beam, dot, at, flag,
} from './draw.js';
import { makeRng } from '../sim/rng.js';
import { ROAD_HALF_WIDTH, prepareMap } from '../sim/nav.js';

const HW = ROAD_HALF_WIDTH;
const TILE = 512;      // world units on a side, one pixel each
const PAD = 2;         // spare pixels round each tile, so a blit never samples past the edge
export const MARGIN = 300;   // ground painted beyond the map on every side
const SPRITE = 2;      // props are cached at this many pixels a world unit

// The light comes from the top left, as in draw.js.
const LX = -0.387, LY = -0.922;

// -------------------------------------------------------------------------------------------------
// Themes. ground and road are what the minimap and the lobby want. The rest is for the painter.
// -------------------------------------------------------------------------------------------------

export const THEMES = {
  meadow: {
    id: 'meadow', name: 'Meadow',
    ground: '#86bf5d', light: '#99cd6c', dark: '#72ac4e', warm: '#a8c862',
    tuft: '#5f9b40', tuftLight: '#b8e08a',
    road: '#dcb47b', roadEdge: '#a57a49', roadLight: '#ecd29f', rut: '#b88c57', roadShadow: '#3f6a26',
    zone: '#a7d379',
    plinth: '#ddd6c5', plinthDark: '#aba28e', plinthLine: '#776d5b',
    water: '#5bb4e5', waterDeep: '#3d8fcd', waterLight: '#cdefff', waterLine: '#2f6e9d', shore: '#c8b07a',
    shadow: '#2a4d1b', line: '#4b6d33',
    leaf: '#5aa63f', leaf2: '#4d9838', leafLight: '#8ec75c', bark: '#8a5a34', bush: '#4f9a3c', stone: '#b5b0a5', moss: '#6fae47',
    edge: '#355f2d', ring: '#faf9f6',
  },
  desert: {
    id: 'desert', name: 'Desert',
    ground: '#edd394', light: '#f5e0ac', dark: '#e2c381', warm: '#eabd80',
    tuft: '#c4a05c', tuftLight: '#f8e8bc',
    road: '#c98c59', roadEdge: '#93603a', roadLight: '#dba473', rut: '#ab7246', roadShadow: '#a07a3c',
    zone: '#f7e5b6',
    plinth: '#efcb9a', plinthDark: '#bf8f5f', plinthLine: '#8c6239',
    water: '#41c7c4', waterDeep: '#1fa0aa', waterLight: '#cff9f1', waterLine: '#17767c', shore: '#8fc25a',
    shadow: '#7a5428', line: '#a8824a',
    cactus: '#5fa24b', rock: '#d07b4c', bone: '#f5eddb', wood: '#9a6236', leaf: '#5aa63f', bark: '#a8784a', sand: '#e6c886',
    edge: '#dcb977', ring: '#fffaf0',
  },
  snow: {
    id: 'snow', name: 'Snow',
    ground: '#edf3fa', light: '#fbfdff', dark: '#d8e4f1', warm: '#e4ecf7',
    tuft: '#b4c7dc', tuftLight: '#ffffff',
    road: '#afbfd2', roadEdge: '#7f92aa', roadLight: '#c8d4e2', rut: '#93a5bb', roadShadow: '#8199b8',
    zone: '#dbe6f3',
    plinth: '#d2d9e1', plinthDark: '#98a4b3', plinthLine: '#65758a',
    water: '#c4e4f5', waterDeep: '#a2cfea', waterLight: '#ffffff', waterLine: '#7eaed0', shore: '#ffffff',
    shadow: '#6f86a6', line: '#8ea3bd',
    pine: '#2f7152', rock: '#98a3b1', snow: '#fbfdff', snowShade: '#c9d9eb', bark: '#7a5236',
    edge: '#e3ecf6', ring: '#3b4a5e',
  },
  volcano: {
    id: 'volcano', name: 'Volcano',
    ground: '#5d4c47', light: '#6c5954', dark: '#4d3e3a', warm: '#6b4b41',
    tuft: '#7c4b3b', tuftLight: '#a3826f',
    road: '#a8937f', roadEdge: '#3a2e2a', roadLight: '#bda892', rut: '#8c7866', roadShadow: '#1e1614',
    zone: '#746259',
    plinth: '#aa9b8e', plinthDark: '#6f6159', plinthLine: '#3c312c',
    water: '#f4691c', waterDeep: '#ffc94a', waterLight: '#fff0a0', waterLine: '#2b201d', shore: '#3a2c28',
    shadow: '#160f0d', line: '#2e2320',
    rock: '#4c4147', charred: '#3e3431', lava: '#f4691c', bush: '#c24e2c',
    edge: '#281e1c', ring: '#faf9f6',
  },
};

// -------------------------------------------------------------------------------------------------
// Small tools: numbers, noise, canvases
// -------------------------------------------------------------------------------------------------

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const rnd = (seed) => makeRng(((Math.imul(seed | 0, 2654435761) ^ 0x5bd1e995) >>> 0) || 1);
const sq = (x) => x * x;

function strHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function hash2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// Smooth value noise, 0..1.
function noise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s), c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, s) => noise(x, y, s) * 0.55 + noise(x * 2.13, y * 2.13, s + 17) * 0.3 + noise(x * 4.37, y * 4.37, s + 41) * 0.15;

function makeCanvas(w, h) {
  w = Math.max(1, Math.ceil(w));
  h = Math.max(1, Math.ceil(h));
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  throw new Error('terrain.js needs a canvas to draw on');
}

// How wide a line of sign text is. With no canvas about (in Node), a fair guess.
let measurer = null;
function textWidth(text, font) {
  if (!measurer) {
    try { measurer = makeCanvas(4, 4).getContext('2d'); } catch { return text.length * 7.4; }
  }
  measurer.font = font;
  return measurer.measureText(text).width;
}

// Draw fn into a blank layer the same size as ctx, then lay it over ctx with op.
// The layers are pooled by depth, so nesting works and nothing piles up.
const pool = [];
let depth = 0;
function withLayer(ctx, fn, op = 'source-over') {
  const c = ctx.canvas;
  let tmp = pool[depth];
  if (!tmp) tmp = pool[depth] = makeCanvas(c.width, c.height);
  if (tmp.width < c.width || tmp.height < c.height) { tmp.width = Math.max(tmp.width, c.width); tmp.height = Math.max(tmp.height, c.height); }
  const t = tmp.getContext('2d');
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.globalCompositeOperation = 'source-over';
  t.globalAlpha = 1;
  t.clearRect(0, 0, c.width, c.height);
  t.setTransform(ctx.getTransform());
  t.lineJoin = 'round';
  t.lineCap = 'round';
  depth++;
  try { fn(t); } finally { depth--; }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = op;
  ctx.drawImage(tmp, 0, 0, c.width, c.height, 0, 0, c.width, c.height);
  ctx.restore();
}

// A filled shape made of many overlapping parts (a tree top, a cloud of wool, a snowdrift), with
// one shade, one highlight, and an outline round the outside only. build(ctx) adds the parts.
function solid(ctx, build, base, o = {}) {
  const sh = o.shade === undefined ? shade(base, -0.24) : o.shade;
  const li = o.light === undefined ? shade(base, 0.3) : o.light;
  const sd = o.sd ?? 6, ld = o.ld ?? 3;
  withLayer(ctx, (L) => {
    L.beginPath(); build(L); L.fillStyle = base; L.fill();
    if (sh) withLayer(L, (S) => {
      S.beginPath(); build(S); S.fillStyle = sh; S.fill();
      S.globalCompositeOperation = 'destination-out';
      S.translate(LX * sd, LY * sd);
      S.beginPath(); build(S); S.fill();
    }, 'source-atop');
    if (li) withLayer(L, (G) => {
      G.beginPath(); build(G); G.fillStyle = li; G.fill();
      G.globalCompositeOperation = 'destination-out';
      G.translate(-LX * ld, -LY * ld);
      G.beginPath(); build(G); G.fill();
    }, 'source-atop');
    if (o.inside) { L.save(); L.globalCompositeOperation = 'source-atop'; o.inside(L); L.restore(); }
    if (o.outline !== false) {
      L.save();
      L.globalCompositeOperation = 'destination-over';
      L.beginPath(); build(L);
      L.lineJoin = 'round';
      L.lineWidth = even(L, o.lw ?? LINE) * 2;
      L.strokeStyle = o.line || OUTLINE;
      L.stroke();
      L.restore();
    }
  });
}

const balls = (list) => (p) => { for (const [x, y, r] of list) { p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); } };

// A lumpy rock outline with a flat bottom, as [x, y] points. y = 0 is the ground.
function rockPts(R, w, h, n = 7) {
  const pts = [[-w / 2, 2, 5]];
  for (let i = 1; i < n; i++) {
    const a = Math.PI + (i / n) * Math.PI, k = 0.8 + R() * 0.32;
    pts.push([Math.cos(a) * (w / 2) * (0.9 + R() * 0.12), Math.sin(a) * h * k]);
  }
  pts.push([w / 2, 2, 5]);
  return pts;
}

// -------------------------------------------------------------------------------------------------
// The sprite cache. Each picture is drawn once, origin at its foot, and blitted after that.
// -------------------------------------------------------------------------------------------------

const SPRITES = new Map();
function sprite(key, w, h, draw, ax = w / 2, ay = h - 12, scale = SPRITE) {
  let s = SPRITES.get(key);
  if (s) return s;
  const c = makeCanvas(w * scale, h * scale);
  const ctx = c.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, ax * scale, ay * scale);
  artFrame(ctx);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  try { draw(ctx); } catch (err) {
    // A broken picture should never stop a game. Show a plain lump, and say so once.
    console.warn(`terrain: could not draw ${key}:`, err);
    ctx.setTransform(scale, 0, 0, scale, ax * scale, ay * scale);
    ctx.fillStyle = '#8a8a8a';
    ctx.fillRect(-10, -20, 20, 20);
  }
  s = { img: c, w, h, ax, ay };
  SPRITES.set(key, s);
  return s;
}
const blit = (ctx, s, x = 0, y = 0) => ctx.drawImage(s.img, x - s.ax, y - s.ay, s.w, s.h);

// Little flat things for the ground, at one pixel a unit, centered.
const stamp = (key, w, h, draw) => sprite(key, w, h, draw, w / 2, h / 2, 1);

// A soft round glow, white in the middle. Tinted when drawn.
function glowSprite(color) {
  return sprite(`glow:${color}`, 128, 128, (c) => {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 64);
    g.addColorStop(0, alpha(color, 0.9));
    g.addColorStop(0.35, alpha(color, 0.45));
    g.addColorStop(1, alpha(color, 0));
    c.fillStyle = g;
    c.fillRect(-64, -64, 128, 128);
  }, 64, 64, 1);
}

// -------------------------------------------------------------------------------------------------
// Prop art. Each kind has dims(v) (its box, its footprint r, and how much room it wants) and
// draw(ctx, v, T), with the origin at the foot and up as -y. v picks a variant.
// -------------------------------------------------------------------------------------------------

const size = (kind, v, lo, span) => lo + hash(strHash(kind) % 997 + v * 7.31) * span;

// Leaf tops: a cloud of balls. Where a clump sits in front of the one behind it, a dark line
// follows its top edge, so it reads as clumps of leaves (and never as a row of little eyes).
function canopy(c, list, fill, R, o = {}) {
  const big = Math.max(...list.map((b) => b[2]));
  solid(c, balls(list), fill, {
    sd: o.sd ?? big * 0.34, ld: o.ld ?? 3.4, shade: o.shade, light: o.light,
    inside: (L) => {
      const dk = shade(fill, -0.3), lt = shade(fill, 0.34);
      const order = list.slice().sort((p, q) => p[1] - q[1]);
      L.lineCap = 'round';
      if (o.dark !== false) {
        L.strokeStyle = dk;
        L.lineWidth = even(L, 2.2 * (o.mark ?? 1));
        for (let i = 1; i < order.length; i++) {
          const [x, y, r] = order[i];
          L.save();
          L.beginPath();
          for (let j = 0; j < i; j++) { const [bx, by, br] = order[j]; L.moveTo(bx + br, by); L.arc(bx, by, br, 0, TAU); }
          L.clip();
          L.beginPath(); L.arc(x, y, r, Math.PI * (1.02 + R() * 0.06), Math.PI * (1.9 + R() * 0.06)); L.stroke();
          L.restore();
        }
      }
      // A soft highlight on the upper left of the clumps at the back.
      L.strokeStyle = lt;
      L.lineWidth = even(L, 2.4 * (o.mark ?? 1));
      for (let i = 0; i < Math.min(3, order.length); i++) {
        const [x, y, r] = order[i];
        L.beginPath(); L.arc(x, y, r * 0.68, Math.PI * (1.12 + R() * 0.06), Math.PI * (1.36 + R() * 0.08)); L.stroke();
      }
      if (o.inside) o.inside(L);
    },
  });
}

function trunk(c, k, h, bark, flare = 13) {
  rpoly(c, [[-flare * k, 3], [-6 * k, -9 * k], [-5 * k, -h], [5 * k, -h], [6.5 * k, -9 * k], [flare * k, 3]], 3, bark, { sd: 3.5 });
}

const KINDS = {};

// A variant for a kind. The jokes (a hat on a cactus, a door in a tree) are rare, and never two
// close together, or they stop being jokes. seen keeps where each kind's jokes went.
function pickVariant(kind, rng, x = 0, y = 0, seen = null) {
  const K = KINDS[kind], rare = K.rare || [];
  if (rare.length && rng() < (K.rareChance ?? 0.04)) {
    const list = seen && (seen[kind] || (seen[kind] = []));
    if (!list || !list.some((p) => sq(p.x - x) + sq(p.y - y) < 700 * 700)) {
      if (list) list.push({ x, y });
      return rare[Math.floor(rng() * rare.length)];
    }
  }
  const common = [];
  for (let v = 0; v < K.variants; v++) if (!rare.includes(v)) common.push(v);
  return common[Math.floor(rng() * common.length)];
}

// ---- meadow --------------------------------------------------------------------------------------

KINDS.oak = {
  variants: 6, sway: 0.011, rare: [5],
  dims(v) { const k = size('oak', v, 0.86, 0.34); return { w: Math.ceil(150 * k), h: Math.ceil(170 * k), r: 15 * k, s: 33 * k }; },
  draw(c, v, T, o = {}) {
    const R = rnd(v * 31 + 7), k = size('oak', v, 0.86, 0.34);
    const leaf = o.leaf || (v % 2 ? T.leaf2 : T.leaf);
    const th = 60 * k, cr = 43 * k, cy = -th - cr * 0.42;
    trunk(c, k, th + 6, T.bark);
    limb(c, [[1 * k, -th * 0.6], [12 * k, -th * 0.86]], 4 * k, T.bark);
    const list = [[0, cy, cr], [-cr * 0.66, cy + cr * 0.25, cr * 0.7], [cr * 0.66, cy + cr * 0.2, cr * 0.72], [-cr * 0.3, cy - cr * 0.45, cr * 0.66], [cr * 0.36, cy - cr * 0.4, cr * 0.64]];
    for (const b of list) { b[0] += (R() - 0.5) * 7 * k; b[1] += (R() - 0.5) * 6 * k; b[2] *= 0.94 + R() * 0.12; }
    canopy(c, list, leaf, R);
    if (o.plain) return;
    if (v % 3 === 1) {
      // Apples.
      for (let i = 0; i < 6; i++) {
        const b = list[i % list.length], a = R() * TAU, d = b[2] * (0.3 + R() * 0.45);
        circle(c, b[0] + Math.cos(a) * d, b[1] + Math.sin(a) * d, 3.4 * k, '#e0453a', { sd: 1.2, lw: 1.8 });
      }
    }
    if (v === 5) {
      // Somebody small lives here.
      paint(c, (p) => { p.moveTo(-4.5 * k, 2); p.lineTo(-4.5 * k, -8 * k); p.arc(0, -8 * k, 4.5 * k, Math.PI, 0); p.lineTo(4.5 * k, 2); p.closePath(); }, '#5a3a22', { lw: 1.8, shade: false });
      dot(c, 2.2 * k, -4 * k, 0.9, '#f2c230');
    }
    if (v === 2) {
      // A bird box.
      rrect(c, 4 * k, -th * 0.55, 9 * k, 11 * k, 1.5, '#e8b04a', { lw: 1.8, sd: 1 });
      dot(c, 8.5 * k, -th * 0.55 + 4.5 * k, 2 * k, '#3b2a1e');
    }
  },
};

KINDS.birch = {
  variants: 4, sway: 0.015,
  dims(v) { const k = size('birch', v, 0.85, 0.3); return { w: Math.ceil(110 * k), h: Math.ceil(198 * k), r: 10 * k, s: 26 * k }; },
  draw(c, v, T) {
    const R = rnd(v * 17 + 3), k = size('birch', v, 0.85, 0.3);
    const th = 92 * k;
    limb(c, [[0, 2], [-2 * k, -th * 0.5], [2 * k, -th]], 9 * k, '#f4f0e6', { smooth: true });
    for (let i = 0; i < 7; i++) {
      const y = -10 - R() * (th - 16), x = -3 * k + R() * 2;
      line(c, [[x, y], [x + 3 + R() * 2, y + 0.6]], '#3d3631', 1.9);
    }
    const cy = -th - 24 * k;
    const list = [[0, cy, 29 * k], [-18 * k, cy + 15 * k, 21 * k], [17 * k, cy + 12 * k, 22 * k], [-10 * k, cy - 24 * k, 22 * k], [11 * k, cy - 26 * k, 20 * k], [0, cy - 42 * k, 17 * k]];
    canopy(c, list, T.leafLight, R, { mark: 0.8 });
  },
};

KINDS.bush = {
  variants: 6, sway: 0.02,
  dims(v) { const k = size('bush', v, 0.8, 0.45); return { w: Math.ceil(78 * k), h: Math.ceil(64 * k), r: 22 * k, s: 24 * k }; },
  draw(c, v, T, o = {}) {
    const R = rnd(v * 13 + 11), k = size('bush', v, 0.8, 0.45);
    const list = [[-15 * k, -14 * k, 15 * k], [14 * k, -13 * k, 15.5 * k], [0, -24 * k, 17 * k], [-3 * k, -10 * k, 16 * k]];
    canopy(c, list, o.leaf || T.bush, R, { sd: 7 * k, mark: 0.7 });
    if (v % 3 === 1) {
      for (let i = 0; i < 7; i++) {
        const b = list[i % list.length], a = R() * TAU, d = b[2] * (0.2 + R() * 0.55);
        circle(c, b[0] + Math.cos(a) * d, b[1] + Math.sin(a) * d, 2.5, o.berry || '#e0453a', { sd: 0.8, lw: 1.4, light: false });
      }
    } else if (v % 3 === 2 && !o.plain) {
      for (let i = 0; i < 6; i++) {
        const b = list[i % list.length], a = R() * TAU, d = b[2] * (0.2 + R() * 0.55);
        const x = b[0] + Math.cos(a) * d, y = b[1] + Math.sin(a) * d;
        const petal = i % 2 ? '#ffffff' : '#ffb3d1';
        for (let j = 0; j < 5; j++) dot(c, x + Math.cos(j * 1.256) * 2.4, y + Math.sin(j * 1.256) * 2.4, 1.8, petal);
        dot(c, x, y, 1.3, '#f2b632');
      }
    }
  },
};

KINDS.boulder = {
  variants: 4, sway: 0,
  dims(v) { const k = size('boulder', v, 0.7, 0.6); return { w: Math.ceil(92 * k), h: Math.ceil(72 * k), r: 26 * k, s: 30 * k }; },
  draw(c, v, T) {
    const R = rnd(v * 19 + 5), k = size('boulder', v, 0.7, 0.6);
    const w = 72 * k, h = 50 * k, pts = rockPts(R, w, h);
    solid(c, (p) => roundPath(p, pts, 10 * k), T.stone, {
      sd: 8 * k, ld: 3,
      inside: (L) => {
        L.fillStyle = T.moss;
        L.beginPath();
        blobPath(L, -w * 0.1, -h * 0.95, w * 0.36, h * 0.3, 7, 0.25, v + 3);
        L.fill();
        line(L, [[w * 0.12, -h * 0.55], [w * 0.2, -h * 0.35], [w * 0.16, -h * 0.18]], shade(T.stone, -0.4), 2);
      },
    });
  },
};

KINDS.sheep = {
  variants: 2, sway: 0, rare: [1], rareChance: 0.3,
  dims() { return { w: 72, h: 58, r: 18, s: 30 }; },
  draw(c, v) {
    const leg = '#3d3532', wool = '#f8f4ea';
    for (const x of [-13, -5, 8, 15]) limb(c, [[x, -12], [x, 0]], 4.4, leg);
    const list = [[0, -24, 12]];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; list.push([Math.cos(a) * 17, -24 + Math.sin(a) * 9.5, 8.5]); }
    solid(c, balls(list), wool, { sd: 5, ld: 2.4, shade: '#ded6c4' });
    ellipse(c, 24, -27, 7.5, 9.8, leg, { rot: 0.35, sd: 2 });
    ellipse(c, 18.5, -33, 5, 2.6, leg, { rot: -0.6, light: false, sd: 1 });
    dot(c, 26.5, -29, 1.9, '#ffffff');
    dot(c, 27, -29, 0.9, OUTLINE);
    solid(c, balls([[20, -36, 4.5], [24, -37.5, 4], [17, -34, 3.5]]), wool, { sd: 2, ld: 1.4, shade: '#ded6c4' });
    if (v === 1) {
      // A bow, for best in show.
      poly(c, [[21, -41], [15, -45], [15, -38]], '#ff7ab8', { lw: 1.6 });
      poly(c, [[21, -41], [27, -45], [27, -38]], '#ff7ab8', { lw: 1.6 });
      circle(c, 21, -41, 2, '#ff7ab8', { lw: 1.4 });
    }
  },
};

KINDS.goose = {
  variants: 2, sway: 0, rare: [1], rareChance: 0.15,
  dims() { return { w: 58, h: 66, r: 12, s: 24 }; },
  draw(c, v) {
    const white = '#fbf8f0', orange = '#f29a2e';
    line(c, [[-4, -9], [-4, 0], [0, 1]], orange, 2.6);
    line(c, [[3, -9], [3, 0], [7, 1]], orange, 2.6);
    paint(c, (p) => { p.moveTo(-22, -24); p.quadraticCurveTo(-8, -32, 8, -24); p.quadraticCurveTo(16, -12, 4, -8); p.quadraticCurveTo(-14, -4, -18, -14); p.closePath(); }, white, { sd: 3 });
    soft(c, [[-14, -20], [-2, -24], [6, -18], [-6, -12]], '#e4ded0', { lw: 1.6, light: false });
    limb(c, [[5, -22], [10, -34], [9, -44]], 7, white, { smooth: true });
    ellipse(c, 11, -46, 6.5, 5.5, white, { sd: 1.5 });
    poly(c, [[16, -48], [26, -45.5], [16, -42]], orange, { lw: 1.8, light: false });
    dot(c, 12.5, -47.5, 1.4, OUTLINE);
    // He has opinions.
    line(c, [[9.5, -51.5], [15.5, -49.5]], OUTLINE, 1.6);
    if (v === 1) {
      ellipse(c, 11, -53, 7, 2.2, '#5b84c4', { lw: 1.6, light: false });
      rrect(c, 7, -60, 8, 7, 2, '#5b84c4', { lw: 1.6 });
    }
  },
};

KINDS.scarecrow = {
  variants: 1, sway: 0.01,
  dims() { return { w: 112, h: 142, r: 10, s: 42 }; },
  draw(c) {
    const pole = '#8a5a34', straw = '#e9c45a';
    limb(c, [[0, 2], [0, -98]], 6, pole);
    limb(c, [[-38, -72], [38, -72]], 5, pole);
    const tuft = (x, y, dir) => { for (let i = -2; i <= 2; i++) line(c, [[x, y], [x + dir * (8 + Math.abs(i) * 1.5), y + i * 3.4]], straw, 2.2); };
    tuft(-40, -72, -1);
    tuft(40, -72, 1);
    for (let i = -3; i <= 3; i++) line(c, [[i * 5, -40], [i * 6.5, -28 + Math.abs(i)]], straw, 2.4);
    rpoly(c, [[-30, -80], [30, -80], [22, -38], [-22, -38]], 6, '#5b84c4', { sd: 4 });
    rrect(c, 6, -68, 11, 11, 2, '#f2c230', { lw: 1.8, sd: 1 });
    line(c, [[8, -66], [15, -59]], OUTLINE, 1.2);
    ellipse(c, 0, -96, 15, 16, '#d9c08a', { sd: 3 });
    circle(c, -5, -99, 2.5, OUTLINE, { outline: false, light: false, shade: false });
    circle(c, 6, -99, 2.5, OUTLINE, { outline: false, light: false, shade: false });
    c.save();
    c.setLineDash([2.2, 2.2]);
    line(c, [[-7, -89], [0, -86], [8, -89]], OUTLINE, 1.6, { smooth: true });
    c.restore();
    ellipse(c, 0, -108, 27, 6, straw, { sd: 2 });
    paint(c, (p) => { p.moveTo(-14, -109); p.quadraticCurveTo(-13, -127, 0, -127); p.quadraticCurveTo(13, -127, 14, -109); p.closePath(); }, straw, { sd: 3 });
    rrect(c, -14, -114, 28, 5, 1, '#e0453a', { lw: 1.6, light: false, shade: false });
    // A crow, who is not frightened at all.
    ellipse(c, 30, -80, 9, 6.5, '#3a3540', { sd: 2, light: '#5e5768' });
    circle(c, 36, -88, 5.2, '#3a3540', { sd: 1.4, light: '#5e5768' });
    poly(c, [[40, -89], [47, -87], [40, -85.5]], '#f2b632', { lw: 1.4, light: false });
    dot(c, 37.5, -89.5, 1.3, '#ffffff');
    line(c, [[22, -79], [17, -76]], '#3a3540', 3);
  },
};

function drawDuck(c, baby) {
  const s = baby ? 0.62 : 1, body = baby ? '#ffd84a' : '#fbf8f0';
  c.strokeStyle = 'rgba(255,255,255,0.7)';
  c.lineWidth = even(c, 1.6);
  c.beginPath();
  c.ellipse(-1 * s, 1, 17 * s, 3.5 * s, 0, 0, Math.PI);
  c.stroke();
  poly(c, [[-14 * s, -8 * s], [-20 * s, -14 * s], [-10 * s, -11 * s]], body, { lw: 1.8, light: false });
  ellipse(c, -2 * s, -6 * s, 14 * s, 7.5 * s, body, { sd: 2 });
  circle(c, 8 * s, -16 * s, 6.5 * s, body, { sd: 1.6 });
  ellipse(c, 15 * s, -15 * s, 4.6 * s, 2.2 * s, '#f29a2e', { lw: 1.6, light: false });
  dot(c, 9.5 * s, -17.5 * s, 1.3, OUTLINE);
  line(c, [[-8 * s, -7 * s], [0, -4 * s], [5 * s, -7 * s]], shade(body, -0.25), 1.6, { smooth: true });
}

// ---- desert --------------------------------------------------------------------------------------

KINDS.saguaro = {
  variants: 6, sway: 0, rare: [5],
  dims(v) { const k = size('saguaro', v, 0.8, 0.4); return { w: Math.ceil(90 * k), h: Math.ceil(150 * k), r: 13 * k, s: 30 * k }; },
  draw(c, v, T) {
    const R = rnd(v * 23 + 9), k = size('saguaro', v, 0.8, 0.4);
    const h = 108 * k, w = 23 * k, g = T.cactus, rib = shade(g, -0.28), spine = '#fff3c8';
    const arm = (side, y0, out, up) => {
      const x0 = side * w * 0.3, x1 = side * (w * 0.5 + out);
      limb(c, [[x0, y0], [x1, y0], [x1, y0 - up]], 15 * k, g, { light: true });
      line(c, [[x1, y0 - 3], [x1, y0 - up + 2]], rib, 1.4);
    };
    if (v !== 3) arm(-1, -h * (0.42 + R() * 0.1), 12 * k, 30 * k + R() * 14 * k);
    if (v % 2 === 0) arm(1, -h * (0.55 + R() * 0.1), 11 * k, 24 * k + R() * 12 * k);
    rrect(c, -w / 2, -h, w, h + 3, w / 2, g, { sd: 5 * k });
    for (const x of [-w * 0.18, w * 0.18]) line(c, [[x, -h + 8], [x, -4]], rib, 1.5);
    for (let i = 0; i < 10; i++) { const y = -8 - R() * (h - 16), x = (R() - 0.5) * w * 0.8; line(c, [[x - 1.4, y], [x + 1.4, y - 1]], spine, 1.1); }
    if (v % 3 === 0) {
      for (let j = 0; j < 5; j++) dot(c, Math.cos(j * 1.256) * 3.2, -h - 1 + Math.sin(j * 1.256) * 3.2, 2.6, '#ff7ab8');
      dot(c, 0, -h - 1, 1.8, '#f2c230');
    }
    if (v === 5) {
      // Every cactus wants a hat. This one got one.
      ellipse(c, 0, -h + 3, 26 * k, 5 * k, '#9a6236', { sd: 2, rot: -0.08 });
      paint(c, (p) => { p.moveTo(-12 * k, -h + 2); p.quadraticCurveTo(-13 * k, -h - 20 * k, 0, -h - 18 * k); p.quadraticCurveTo(13 * k, -h - 20 * k, 12 * k, -h + 2); p.closePath(); }, '#9a6236', { sd: 3 });
      rrect(c, -12 * k, -h - 3 * k, 24 * k, 4 * k, 1, '#3b2a1e', { lw: 1.4, light: false, shade: false });
    }
  },
};

KINDS.palm = {
  variants: 4, sway: 0.02,
  dims(v) { const k = size('palm', v, 0.85, 0.3); return { w: Math.ceil(150 * k), h: Math.ceil(175 * k), r: 12 * k, s: 30 * k }; },
  draw(c, v, T) {
    const R = rnd(v * 29 + 13), k = size('palm', v, 0.85, 0.3);
    const lean = (v % 2 ? 1 : -1) * (14 + R() * 12) * k, h = 128 * k;
    const top = [lean, -h];
    limb(c, [[0, 2], [lean * 0.2, -h * 0.5], top], 11 * k, T.bark, { smooth: true, light: true });
    for (let i = 1; i < 9; i++) {
      const t = i / 9, x = lean * (t * t * 0.8 + t * 0.2), y = -h * t;
      line(c, [[x - 5 * k, y + 1.5], [x + 5 * k, y - 1.5]], shade(T.bark, -0.3), 1.5);
    }
    const leaf = T.leaf, dark = shade(leaf, -0.2);
    const frond = (a, len, col) => {
      const ex = top[0] + Math.cos(a) * len, ey = top[1] + Math.sin(a) * len * 0.75 + len * 0.25;
      const mx = top[0] + Math.cos(a) * len * 0.5, my = top[1] + Math.sin(a) * len * 0.5 - len * 0.18;
      const nx = -Math.sin(a) * 9 * k, ny = Math.cos(a) * 9 * k;
      paint(c, (p) => { p.moveTo(top[0], top[1]); p.quadraticCurveTo(mx + nx, my + ny, ex, ey); p.quadraticCurveTo(mx - nx, my - ny, top[0], top[1]); p.closePath(); }, col, { sd: 2.2 });
      line(c, [[top[0], top[1]], [mx, my], [ex, ey]], shade(col, -0.3), 1.3, { smooth: true });
    };
    for (const a of [-2.6, -0.5, -1.55]) frond(a, 50 * k, dark);
    for (const a of [-3.0, 0.1, -2.1, -1.0, 2.75, 0.4]) frond(a, 56 * k, leaf);
    for (let i = 0; i < 3; i++) circle(c, top[0] - 5 * k + i * 5 * k, top[1] + 5 * k + (i % 2) * 2, 4.2 * k, '#7a5230', { sd: 1.5 });
  },
};

KINDS.redrock = {
  variants: 5, sway: 0,
  dims(v) { const k = size('redrock', v, 0.75, 0.5); return v % 5 === 2 ? { w: Math.ceil(70 * k), h: Math.ceil(130 * k), r: 18 * k, s: 28 * k } : { w: Math.ceil(110 * k), h: Math.ceil(84 * k), r: 32 * k, s: 36 * k }; },
  draw(c, v, T) {
    const R = rnd(v * 37 + 1), k = size('redrock', v, 0.75, 0.5), rock = T.rock;
    const bands = (L, w, h) => {
      L.fillStyle = alpha(shade(rock, -0.2), 0.6);
      for (let y = -h * 0.25; y > -h; y -= 11 * k) L.fillRect(-w, y, w * 2, 3.2 * k);
    };
    if (v % 5 === 2) {
      // A hoodoo: a stack with a hat of harder rock.
      const pts = [[-15 * k, 2], [-12 * k, -40 * k], [-16 * k, -70 * k], [-9 * k, -95 * k], [9 * k, -95 * k], [15 * k, -66 * k], [11 * k, -36 * k], [17 * k, 2]];
      solid(c, (p) => roundPath(p, pts, 7 * k), rock, { sd: 6 * k, inside: (L) => bands(L, 30 * k, 100 * k) });
      solid(c, (p) => { p.ellipse(0, -100 * k, 24 * k, 9 * k, -0.08, 0, TAU); }, '#b8693f', { sd: 4 });
      return;
    }
    const w = 90 * k, h = 58 * k;
    if (v % 5 === 4) {
      // A little mesa: flat on top.
      const pts = [[-w / 2, 2], [-w * 0.42, -h * 0.7], [-w * 0.3, -h], [w * 0.32, -h], [w * 0.44, -h * 0.65], [w / 2, 2]];
      solid(c, (p) => roundPath(p, pts, 6 * k), rock, { sd: 7 * k, inside: (L) => bands(L, w, h) });
      return;
    }
    const pts = rockPts(R, w, h);
    solid(c, (p) => roundPath(p, pts, 11 * k), rock, { sd: 8 * k, inside: (L) => bands(L, w, h) });
    if (v % 5 === 1) {
      const p2 = rockPts(R, w * 0.5, h * 0.55);
      at(c, w * 0.32, 4, 0, (q) => solid(q, (p) => roundPath(p, p2, 7 * k), shade(rock, -0.06), { sd: 5 * k }));
    }
  },
};

KINDS.tumbleweed = {
  variants: 3, sway: 0.03,
  dims() { return { w: 54, h: 54, r: 16, s: 22 }; },
  draw(c, v) {
    const R = rnd(v * 41 + 2), r = 17 + v * 1.5, cy = -r + 1;
    c.fillStyle = alpha('#c9a466', 0.55);
    c.beginPath(); c.arc(0, cy, r, 0, TAU); c.fill();
    const strand = (col, w) => {
      for (let i = 0; i < 12; i++) {
        const a = R() * TAU, b = a + 1.5 + R() * 2.5, rr = r * (0.5 + R() * 0.5);
        c.beginPath();
        c.arc((R() - 0.5) * r * 0.5, cy + (R() - 0.5) * r * 0.5, rr, a, b);
        c.strokeStyle = col;
        c.lineWidth = even(c, w);
        c.stroke();
      }
    };
    strand('#8a6738', 2.4);
    strand('#d8b77a', 1.6);
    c.beginPath(); c.arc(0, cy, r, 0, TAU);
    c.strokeStyle = OUTLINE; c.lineWidth = even(c, 2); c.stroke();
  },
};

KINDS.deadwood = {
  variants: 3, sway: 0,
  dims(v) { const k = size('deadwood', v, 0.85, 0.3); return { w: Math.ceil(110 * k), h: Math.ceil(120 * k), r: 10 * k, s: 30 * k }; },
  draw(c, v) {
    const R = rnd(v * 43 + 5), k = size('deadwood', v, 0.85, 0.3), wood = '#e6d8bb';
    const h = 76 * k;
    const branch = (x, y, a, len, w) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      limb(c, [[x, y], [(x + ex) / 2 + (R() - 0.5) * 8, (y + ey) / 2], [ex, ey]], w, wood, { smooth: true, light: true });
      return [ex, ey];
    };
    branch(0, 2, -Math.PI / 2 + (R() - 0.5) * 0.2, h, 10 * k);
    const [x1, y1] = branch(0, -h * 0.55, -2.3, 34 * k, 6 * k);
    branch(x1, y1, -2.0, 14 * k, 3.5 * k);
    const [x2, y2] = branch(0, -h * 0.8, -0.7, 30 * k, 5.5 * k);
    branch(x2, y2, -1.3, 14 * k, 3 * k);
    branch(0, -h + 4, -1.8, 20 * k, 4 * k);
  },
};

KINDS.crab = {
  variants: 1, sway: 0,
  dims() { return { w: 40, h: 34, r: 8, s: 14 }; },
  draw(c) {
    const red = '#e0563a';
    for (const s of [-1, 1]) {
      line(c, [[s * 6, -6], [s * 12, -2], [s * 13, 1]], OUTLINE, 1.8);
      limb(c, [[s * 6, -9], [s * 12, -14]], 3, red);
      circle(c, s * 14, -16, 4, red, { lw: 1.6, sd: 1 });
    }
    ellipse(c, 0, -8, 9, 6, red, { sd: 2 });
    line(c, [[-3, -13], [-3, -18]], OUTLINE, 1.6);
    line(c, [[3, -13], [3, -18]], OUTLINE, 1.6);
    dot(c, -3, -19, 1.8, '#ffffff'); dot(c, -3, -19, 0.9, OUTLINE);
    dot(c, 3, -19, 1.8, '#ffffff'); dot(c, 3, -19, 0.9, OUTLINE);
  },
};

// ---- snow ----------------------------------------------------------------------------------------

KINDS.pine = {
  variants: 6, sway: 0.01,
  dims(v) { const k = size('pine', v, 0.8, 0.45); return { w: Math.ceil(110 * k), h: Math.ceil(185 * k), r: 14 * k, s: 30 * k }; },
  draw(c, v, T, o = {}) {
    const R = rnd(v * 47 + 3), k = size('pine', v, 0.8, 0.45);
    const green = o.leaf || T.pine, h = 160 * k, w = 46 * k;
    rrect(c, -5 * k, -18 * k, 10 * k, 20 * k, 2, T.bark, { sd: 2 });
    const tiers = 4;
    for (let i = 0; i < tiers; i++) {
      const base = -14 * k - i * h * 0.2, top = base - h * 0.36 - (i === tiers - 1 ? h * 0.08 : 0), hw = w * (1 - i * 0.2);
      const build = (p) => {
        p.moveTo(0, top);
        p.quadraticCurveTo(hw * 0.4, top + (base - top) * 0.5, hw, base);
        for (let j = 3; j >= 1; j--) { const x = -hw + (2 * hw * j) / 4; p.quadraticCurveTo(x + hw / 4, base + 6 * k, x, base); }
        p.lineTo(-hw, base);
        p.quadraticCurveTo(-hw * 0.4, top + (base - top) * 0.5, 0, top);
        p.closePath();
      };
      solid(c, build, green, {
        sd: 6 * k, ld: 2.4,
        inside: o.bare ? null : (L) => {
          // Snow on the branches: a cap on the upper part of each tier.
          const sy = top + (base - top) * (0.42 + R() * 0.12);
          L.fillStyle = T.snow;
          L.beginPath();
          L.moveTo(-hw * 1.2, top - 20);
          L.lineTo(hw * 1.2, top - 20);
          L.lineTo(hw * 1.2, sy - 4);
          for (let j = 4; j >= 0; j--) { const x = -hw + (2 * hw * j) / 4; L.quadraticCurveTo(x + hw / 4, sy + 7 * k * (j % 2 ? 1 : 0.4), x, sy + (j % 2) * 3); }
          L.closePath();
          L.fill();
          L.fillStyle = T.snowShade;
          L.fillRect(hw * 0.25, top, hw, (sy - top) + 2);
        },
      });
    }
    if (!o.bare) solid(c, balls([[0, -14 * k - (tiers - 1) * h * 0.2 - h * 0.44, 5.5 * k]]), T.snow, { sd: 1.5, ld: 1 });
  },
};

KINDS.snowrock = {
  variants: 4, sway: 0,
  dims(v) { const k = size('snowrock', v, 0.7, 0.6); return { w: Math.ceil(96 * k), h: Math.ceil(76 * k), r: 27 * k, s: 30 * k }; },
  draw(c, v, T) {
    const R = rnd(v * 53 + 7), k = size('snowrock', v, 0.7, 0.6);
    const w = 74 * k, h = 52 * k, pts = rockPts(R, w, h);
    solid(c, (p) => roundPath(p, pts, 10 * k), T.rock, {
      sd: 8 * k,
      inside: (L) => {
        L.fillStyle = T.snow;
        L.beginPath();
        L.moveTo(-w, -h * 2);
        L.lineTo(w, -h * 2);
        L.lineTo(w, -h * 0.62);
        for (let j = 6; j >= 0; j--) { const x = -w / 2 + (w * j) / 6; L.quadraticCurveTo(x + w / 12, -h * (0.5 + (j % 2) * 0.12), x, -h * (0.62 + R() * 0.08)); }
        L.lineTo(-w, -h * 0.6);
        L.closePath();
        L.fill();
        L.fillStyle = T.snowShade;
        L.fillRect(w * 0.12, -h * 1.2, w * 0.4, h * 0.5);
      },
    });
  },
};

KINDS.snowbush = {
  variants: 4, sway: 0.015,
  dims(v) { const k = size('snowbush', v, 0.8, 0.45); return { w: Math.ceil(80 * k), h: Math.ceil(66 * k), r: 22 * k, s: 24 * k }; },
  draw(c, v, T) {
    const R = rnd(v * 59 + 1), k = size('snowbush', v, 0.8, 0.45);
    const list = [[-15 * k, -14 * k, 15 * k], [14 * k, -13 * k, 15.5 * k], [0, -24 * k, 17 * k], [-3 * k, -10 * k, 16 * k]];
    canopy(c, list, '#3f7a5c', R, {
      sd: 7 * k, mark: 0.7,
      inside: (L) => {
        L.fillStyle = T.snow;
        L.beginPath();
        for (const [x, y, r] of list) { L.moveTo(x + r, y - r * 0.55); L.ellipse(x, y - r * 0.55, r * 0.95, r * 0.6, 0, 0, TAU); }
        L.fill();
      },
    });
    if (v % 2) for (let i = 0; i < 6; i++) { const b = list[i % 4]; circle(c, b[0] + (R() - 0.5) * b[2], b[1] + R() * b[2] * 0.5, 2.3, '#e0453a', { lw: 1.3, sd: 0.7, light: false }); }
  },
};

function drawSnowman(c, T, v, s = 1) {
  const snow = T.snow, coal = '#2f2b30';
  solid(c, balls([[0, -20 * s, 20 * s]]), snow, { sd: 5 * s, shade: T.snowShade });
  solid(c, balls([[0, -50 * s, 14 * s]]), snow, { sd: 4 * s, shade: T.snowShade });
  line(c, [[-12 * s, -24 * s], [-26 * s, -36 * s], [-30 * s, -34 * s]], '#7a5236', 2.6);
  line(c, [[12 * s, -24 * s], [25 * s, -14 * s]], '#7a5236', 2.6);
  dot(c, 0, -28 * s, 2 * s, coal);
  dot(c, 0, -18 * s, 2 * s, coal);
  dot(c, -4 * s, -53 * s, 1.8 * s, coal);
  dot(c, 5 * s, -53 * s, 1.8 * s, coal);
  poly(c, [[1 * s, -49 * s], [14 * s, -46.5 * s], [1 * s, -45 * s]], '#f28a2e', { lw: 1.6, light: false });
  const scarf = ['#e0453a', '#2f7fe0', '#1fb5a8'][v % 3];
  rrect(c, -13 * s, -40 * s, 26 * s, 6 * s, 3, scarf, { lw: 1.8, sd: 1 });
  rrect(c, 5 * s, -38 * s, 6 * s, 14 * s, 2, scarf, { lw: 1.8, sd: 1 });
  if (v % 3 === 0) {
    ellipse(c, 0, -62 * s, 14 * s, 3.5 * s, '#2f2b30', { light: '#5a5560', sd: 1 });
    rrect(c, -9 * s, -80 * s, 18 * s, 18 * s, 2, '#2f2b30', { light: '#5a5560', sd: 1.5 });
    rrect(c, -9 * s, -66 * s, 18 * s, 3 * s, 1, '#e0453a', { lw: 1.4, light: false, shade: false });
  } else if (v % 3 === 1) {
    paint(c, (p) => { p.moveTo(-12 * s, -60 * s); p.quadraticCurveTo(-12 * s, -76 * s, 0, -76 * s); p.quadraticCurveTo(12 * s, -76 * s, 12 * s, -60 * s); p.closePath(); }, '#9b5de5', { sd: 2 });
    circle(c, 0, -78 * s, 4 * s, '#ffffff', { sd: 1 });
  } else {
    // A bucket. It was the only hat left.
    rpoly(c, [[-10 * s, -60 * s], [10 * s, -60 * s], [7 * s, -76 * s], [-7 * s, -76 * s]], 2, '#a9b4c2', { sd: 2 });
  }
}

KINDS.snowman = {
  variants: 3, sway: 0,
  dims() { return { w: 70, h: 96, r: 18, s: 30 }; },
  draw(c, v, T) { drawSnowman(c, T, v, 1); },
};

function drawPenguin(c, v, s = 1) {
  const body = '#2f3440', belly = '#fbfbf8', orange = '#f29a2e';
  if (v === 2) {
    // Belly down, and going somewhere.
    ellipse(c, 0, -8 * s, 18 * s, 8 * s, body, { sd: 2, light: '#4c5363' });
    ellipse(c, 1 * s, -5 * s, 13 * s, 4 * s, belly, { light: false, shade: false, lw: 1.4 });
    poly(c, [[17 * s, -10 * s], [24 * s, -8 * s], [17 * s, -6 * s]], orange, { lw: 1.4, light: false });
    dot(c, 13 * s, -11 * s, 1.3, '#ffffff');
    line(c, [[-17 * s, -9 * s], [-24 * s, -12 * s]], orange, 2.4);
    return;
  }
  line(c, [[-4 * s, 0], [-1 * s, 0]], orange, 2.6);
  line(c, [[3 * s, 0], [6 * s, 0]], orange, 2.6);
  ellipse(c, 0, -16 * s, 11 * s, 16 * s, body, { sd: 2.4, light: '#4c5363' });
  ellipse(c, 2 * s, -13 * s, 7.5 * s, 11 * s, belly, { light: false, shade: '#dfe3ea', sd: 1.4 });
  ellipse(c, -8 * s, -15 * s, 3.5 * s, 9 * s, body, { rot: 0.25, light: false, sd: 1 });
  poly(c, [[6 * s, -26 * s], [14 * s, -24 * s], [6 * s, -22 * s]], orange, { lw: 1.4, light: false });
  dot(c, 4 * s, -27 * s, 1.6, '#ffffff');
  dot(c, 4.5 * s, -27 * s, 0.8, OUTLINE);
  if (v === 1) {
    rrect(c, -9 * s, -21 * s, 18 * s, 4.5 * s, 2, '#e0453a', { lw: 1.4, sd: 0.8 });
    rrect(c, -8 * s, -19 * s, 4 * s, 10 * s, 1.5, '#e0453a', { lw: 1.4, sd: 0.8 });
  }
}

KINDS.penguin = {
  variants: 3, sway: 0,
  dims() { return { w: 54, h: 52, r: 10, s: 18 }; },
  draw(c, v) { drawPenguin(c, v, 1); },
};

// ---- volcano -------------------------------------------------------------------------------------

KINDS.charred = {
  variants: 5, sway: 0.006, rare: [3], rareChance: 0.1,
  dims(v) { const k = size('charred', v, 0.8, 0.4); return { w: Math.ceil(120 * k), h: Math.ceil(140 * k), r: 11 * k, s: 30 * k }; },
  draw(c, v, T) {
    const R = rnd(v * 61 + 9), k = size('charred', v, 0.8, 0.4), wood = T.charred;
    const h = 86 * k;
    const branch = (x, y, a, len, w) => {
      const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
      limb(c, [[x, y], [(x + ex) / 2 + (R() - 0.5) * 10, (y + ey) / 2 + (R() - 0.5) * 6], [ex, ey]], w, wood, { smooth: true, light: '#64564f' });
      return [ex, ey];
    };
    trunk(c, k * 0.9, h * 0.5, wood, 12);
    branch(0, -h * 0.45, -Math.PI / 2 + (R() - 0.5) * 0.3, h * 0.55, 8 * k);
    for (let i = 0; i < 4; i++) {
      const y = -h * (0.45 + i * 0.13), a = (i % 2 ? -0.6 : -2.5) + (R() - 0.5) * 0.4;
      const [ex, ey] = branch(0, y, a, (26 + R() * 16) * k, (5 - i * 0.6) * k);
      branch(ex, ey, a + (R() - 0.5) * 1.2, 12 * k, 2.6 * k);
    }
    for (let i = 0; i < 4; i++) {
      const x = (R() - 0.5) * 8 * k, y = -8 - R() * h * 0.5;
      dot(c, x, y, 2.4 * k, '#ff7a2a');
      dot(c, x, y, 1.1 * k, '#ffd36a');
    }
    if (v === 3) {
      // One brave leaf.
      soft(c, [[18 * k, -h * 0.95], [26 * k, -h * 1.05], [22 * k, -h * 0.9]], '#7bc152', { lw: 1.6 });
    }
  },
};

KINDS.firebush = {
  variants: 4, sway: 0.018,
  dims(v) { const k = size('firebush', v, 0.8, 0.45); return { w: Math.ceil(78 * k), h: Math.ceil(64 * k), r: 22 * k, s: 24 * k }; },
  draw(c, v, T) {
    const R = rnd(v * 67 + 3), k = size('firebush', v, 0.8, 0.45);
    const list = [[-15 * k, -14 * k, 15 * k], [14 * k, -13 * k, 15.5 * k], [0, -24 * k, 17 * k], [-3 * k, -10 * k, 16 * k]];
    canopy(c, list, v % 2 ? '#c24e2c' : '#b8432f', R, { sd: 7 * k, mark: 0.8, light: '#f08a4a' });
    for (let i = 0; i < 5; i++) { const b = list[i % 4]; dot(c, b[0] + (R() - 0.5) * b[2], b[1] + (R() - 0.5) * b[2], 1.8, '#ffd36a'); }
  },
};

KINDS.basalt = {
  variants: 6, sway: 0,
  dims(v) {
    const k = size('basalt', v, 0.7, 0.55);
    if (v % 3 === 1) return { w: Math.ceil(100 * k), h: Math.ceil(130 * k), r: 30 * k, s: 34 * k };
    if (v % 3 === 2) return { w: Math.ceil(90 * k), h: Math.ceil(120 * k), r: 24 * k, s: 30 * k };
    return { w: Math.ceil(96 * k), h: Math.ceil(74 * k), r: 27 * k, s: 30 * k };
  },
  draw(c, v, T) {
    const R = rnd(v * 71 + 11), k = size('basalt', v, 0.7, 0.55), rock = T.rock;
    if (v % 3 === 1) {
      // A crooked spire of black rock, with a seam that glows.
      const pts = [[-32 * k, 2], [-24 * k, -34 * k], [-16 * k, -70 * k], [-10 * k, -98 * k], [-2 * k, -116 * k], [6 * k, -96 * k], [14 * k, -62 * k], [24 * k, -30 * k], [34 * k, 2]].map((p) => [p[0] + (R() - 0.5) * 4 * k, p[1], 4 * k]);
      solid(c, (p) => roundPath(p, pts, 4 * k), rock, {
        sd: 9 * k, light: '#6f6270',
        inside: (L) => {
          const seam = [[-4 * k, -100 * k], [2 * k, -70 * k], [-6 * k, -44 * k], [4 * k, -12 * k]];
          line(L, seam, '#7a2a14', 4.4);
          line(L, seam, '#ff8a2a', 2.4);
          line(L, seam, '#ffe07a', 0.9);
        },
      });
      const p2 = rockPts(R, 30 * k, 18 * k, 5);
      at(c, 30 * k, 3, 0, (q) => solid(q, (p) => roundPath(p, p2, 4), shade(rock, 0.06), { sd: 4, light: '#6f6270' }));
      return;
    }
    if (v % 3 === 2) {
      // Obsidian shards, glassy.
      const glass = '#2f2a3c';
      for (const [x, ht, lean] of [[-20, 70, -0.25], [16, 58, 0.3], [0, 100, 0.05]]) {
        const hx = x * k, hh = ht * k, tip = [hx + Math.sin(lean) * hh, -hh];
        poly(c, [[hx - 13 * k, 2], tip, [hx + 13 * k, 2]], glass, { sd: 5 * k, light: '#7c70a8', ld: 2.4 });
        line(c, [[hx - 3 * k, -6], [tip[0] - 2 * k, tip[1] + 14 * k]], '#a99cd8', 1.6);
      }
      return;
    }
    const w = 76 * k, h = 50 * k, pts = rockPts(R, w, h, 6).map((p) => [p[0], p[1], 3]);
    solid(c, (p) => roundPath(p, pts, 4), rock, {
      sd: 8 * k, light: '#6f6270',
      inside: (L) => {
        const crack = [[-w * 0.2, -h * 0.9], [-w * 0.05, -h * 0.6], [-w * 0.15, -h * 0.35], [w * 0.05, -h * 0.1]];
        line(L, crack, '#7a2a14', 4.4);
        line(L, crack, '#ff8a2a', 2.4);
        line(L, crack, '#ffe07a', 0.9);
      },
    });
  },
};

// ---- anywhere ------------------------------------------------------------------------------------

// A wooden sign with words on it. The text picks its size.
function signDims(lines) {
  const font = 'bold 11px Georgia, "Times New Roman", serif';
  const tw = Math.max(...lines.map((t) => textWidth(t, font)));
  return { w: Math.ceil(Math.max(60, tw + 34)), h: 78 + lines.length * 13, font, tw };
}
function drawSign(c, lines, T) {
  const { font, tw } = signDims(lines);
  const bw = tw + 18, bh = 10 + lines.length * 13, top = -40 - bh;
  limb(c, [[0, 2], [0, top + 6]], 5, '#8a5a34');
  rrect(c, -bw / 2, top, bw, bh, 3, '#d9a768', { sd: 2.4 });
  c.font = font;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#3b2a1e';
  lines.forEach((t, i) => c.fillText(t, 0, top + 5 + 6.5 + i * 13));
  dot(c, -bw / 2 + 4, top + 4, 1.1, '#5a3a22');
  dot(c, bw / 2 - 4, top + 4, 1.1, '#5a3a22');
}

// -------------------------------------------------------------------------------------------------
// Landmarks: one funny thing each. Each gives { w, h, r, draw(c, T) } and may add a live part.
// -------------------------------------------------------------------------------------------------

const LANDMARKS = {};

LANDMARKS.windmill = {
  w: 310, h: 340, r: 60, top: 370,
  hub: [0, -214],
  draw(c, T) {
    // Sacks of flour, and one of something else.
    rrect(c, -62, -26, 124, 28, 7, '#b9b2a2', { sd: 4 });
    for (let x = -50; x < 60; x += 22) line(c, [[x, -24], [x + 4, 0]], '#8f887a', 1.4);
    rpoly(c, [[-54, -22], [54, -22], [37, -198], [-37, -198]], 6, '#f3e7cd', { sd: 9 });
    for (const y of [-70, -130]) line(c, [[-50 + (-y - 22) * 0.1, y], [50 - (-y - 22) * 0.1, y]], '#d9c9a7', 2);
    paint(c, (p) => { p.moveTo(-14, -22); p.lineTo(-14, -52); p.arc(0, -52, 14, Math.PI, 0); p.lineTo(14, -22); p.closePath(); }, '#7a4a2a', { sd: 3 });
    dot(c, 8, -38, 1.6, '#f2c230');
    circle(c, 0, -122, 11, '#6fa7d6', { sd: 2 });
    line(c, [[-11, -122], [11, -122]], OUTLINE, 1.8);
    line(c, [[0, -133], [0, -111]], OUTLINE, 1.8);
    rrect(c, -48, -210, 96, 14, 4, '#8a3e2c', { sd: 2 });
    paint(c, (p) => { p.moveTo(-46, -206); p.quadraticCurveTo(-44, -262, 0, -268); p.quadraticCurveTo(44, -262, 46, -206); p.closePath(); }, '#b5543b', { sd: 6 });
    at(c, 6, -262, 0, (q) => KINDS.goose.draw(q, 1, T), 0.8);
    // The sacks.
    const sack = (x, label) => {
      paint(c, (p) => { p.moveTo(x - 13, 2); p.quadraticCurveTo(x - 17, -18, x - 6, -26); p.lineTo(x + 6, -26); p.quadraticCurveTo(x + 17, -18, x + 13, 2); p.closePath(); }, '#efe6d2', { sd: 3 });
      line(c, [[x - 6, -27], [x - 3, -31], [x + 3, -31], [x + 6, -27]], '#8a6a44', 2);
      c.font = 'bold 6.5px Georgia, serif';
      c.textAlign = 'center';
      c.fillStyle = '#8a6a44';
      c.fillText(label, x, -9);
    };
    sack(76, 'FLOUR');
    sack(104, 'FLOUR');
    sack(-80, 'NOT FLOUR');
  },
  sails(c) {
    for (let i = 0; i < 4; i++) {
      at(c, 0, 0, (i * Math.PI) / 2 + 0.3, (q) => {
        beam(q, 0, 0, 142, 0, 6, '#8a5a34', { light: false });
        const cloth = i === 2 ? '#f6efe0' : '#f4efe2';
        rrect(q, 28, 3, 112, 30, 3, cloth, { sd: 2.5 });
        for (let x = 46; x < 140; x += 19) line(q, [[x, 4], [x, 32]], '#c9bfa8', 1.4);
        line(q, [[30, 18], [138, 18]], '#c9bfa8', 1.4);
        if (i === 2) rrect(q, 70, 8, 16, 14, 2, '#e0453a', { lw: 1.6, sd: 1 });
      });
    }
    circle(c, 0, 0, 11, '#6b4a2e', { sd: 2 });
    circle(c, 0, 0, 4, '#3b2a1e', { light: false, shade: false, lw: 1.4 });
  },
};

LANDMARKS.fish = {
  w: 640, h: 300, r: 120,
  draw(c, T) {
    const bone = T.bone, sy = -100, sand = T.sand;
    // The tail: a fan of bones.
    for (const [ex, ey, w] of [[-292, sy - 70, 10], [-298, sy + 40, 10], [-292, sy - 34, 6], [-294, sy + 6, 6]]) limb(c, [[-214, sy], [ex, ey]], w, bone, { light: true });
    // Ribs, back to front: spines up and ribs down into the sand.
    for (let i = 0; i < 8; i++) {
      const x = -176 + i * 38, up = 44 + 34 * Math.sin((i / 7) * Math.PI);
      limb(c, [[x, sy], [x - 9, sy - up * 0.6], [x - 3, sy - up]], 6, bone, { smooth: true, light: true });
      limb(c, [[x, sy], [x - 16, sy + 36], [x - 8, sy + 86]], 8, bone, { smooth: true, light: true });
    }
    limb(c, [[-214, sy], [-40, sy - 8], [140, sy - 4]], 12, bone, { smooth: true, light: true });
    for (let i = 0; i < 11; i++) {
      const x = -196 + i * 32;
      rrect(c, x - 6, sy - 10 - Math.sin((i / 10) * Math.PI) * 4, 12, 16, 4, bone, { lw: 2, sd: 1.5 });
    }
    // The head.
    soft(c, [[118, sy - 70], [200, sy - 72], [268, sy - 20], [262, sy + 34], [200, sy + 60], [130, sy + 54], [104, sy]], bone, { sd: 7 });
    circle(c, 196, sy - 22, 21, shade(sand, -0.08), { sd: 4, light: false });
    line(c, [[208, sy + 22], [232, sy + 30], [256, sy + 20]], OUTLINE, 2.4, { smooth: true });
    for (let i = 0; i < 4; i++) line(c, [[214 + i * 11, sy + 24 + Math.sin(i) * 2], [215 + i * 11, sy + 31]], OUTLINE, 1.6);
    line(c, [[150, sy - 50], [148, sy + 40]], shade(bone, -0.25), 2.2);
    // A lizard, sunbathing, in very small sunglasses.
    at(c, 186, sy - 76, -0.12, (q) => {
      line(q, [[-24, 2], [-38, 8], [-44, 4]], '#6fae47', 4);
      ellipse(q, -8, -1, 18, 6, '#6fae47', { sd: 1.6 });
      ellipse(q, 12, -4, 8, 5.5, '#6fae47', { sd: 1.4 });
      for (const x of [-16, 0]) { line(q, [[x, 3], [x - 4, 8]], '#4d8f33', 2.4); }
      rrect(q, 11, -8, 6, 3.6, 1.2, '#2b2420', { outline: false, light: false, shade: false });
      rrect(q, 17.5, -8, 5, 3.6, 1.2, '#2b2420', { outline: false, light: false, shade: false });
      line(q, [[9, -7], [22, -7.5]], '#2b2420', 1.2);
    });
    // Sand drifted up round it.
    sandMound(c, T, (p) => {
      p.moveTo(-318, 10);
      p.bezierCurveTo(-270, -26, -170, -40, -60, -36);
      p.bezierCurveTo(40, -32, 120, -54, 200, -46);
      p.bezierCurveTo(262, -40, 300, -16, 320, 10);
    });
  },
};

LANDMARKS.ship = {
  w: 660, h: 420, r: 130,
  draw(c, T) {
    const wood = T.wood, dark = shade(wood, -0.3), sand = T.sand;
    // An anchor, nowhere near the sea.
    at(c, -250, -40, 0.5, (q) => {
      limb(q, [[0, -36], [0, 26]], 7, '#8d96a3');
      q.beginPath(); q.arc(0, -42, 7, 0, TAU); q.lineWidth = even(q, 4); q.strokeStyle = OUTLINE; q.stroke();
      limb(q, [[-22, 14], [0, 28], [22, 14]], 6, '#8d96a3', { smooth: true });
    });
    at(c, 10, -40, -0.12, (q) => {
      // Mast, sail, and a crow's nest.
      limb(q, [[-10, -110], [-14, -300]], 9, wood, { light: true });
      const sail = [[-90, -270], [70, -270], [74, -230], [58, -205], [66, -178], [40, -168], [10, -176], [-20, -160], [-50, -174], [-74, -160], [-88, -190]];
      soft(q, sail, '#efe4c8', { sd: 6 });
      line(q, [[-60, -250], [-50, -190]], '#d6c7a2', 1.6);
      line(q, [[20, -250], [28, -190]], '#d6c7a2', 1.6);
      beam(q, -96, -272, 80, -272, 6, wood, { light: false });
      rpoly(q, [[-34, -300], [8, -300], [4, -278], [-30, -278]], 3, dark, { sd: 2 });
      flag(q, -14, -336, 34, 18, '#e0453a', 0.3, { shape: 'pennant' });
      limb(q, [[-14, -300], [-14, -338]], 3, wood);
      // The hull, nose up as if it hit a wave and stayed.
      const hull = (p) => {
        p.moveTo(-240, -150);
        p.lineTo(230, -170);
        p.quadraticCurveTo(250, -176, 268, -196);
        p.quadraticCurveTo(250, -100, 190, -40);
        p.lineTo(-200, -30);
        p.quadraticCurveTo(-246, -70, -240, -150);
        p.closePath();
      };
      solid(q, hull, wood, {
        sd: 12,
        inside: (L) => {
          for (let i = 1; i < 5; i++) line(L, [[-250, -150 + i * 26], [0, -156 + i * 28], [260, -176 + i * 30]], dark, 2, { smooth: true });
          rrect(L, -250, -164, 520, 12, 3, shade(wood, 0.15), { outline: false, light: false, shade: false });
        },
      });
      for (const x of [-120, -40, 40, 120]) { circle(q, x, -112 + x * 0.04, 10, '#3b4a5e', { sd: 2, light: false }); circle(q, x - 2, -114 + x * 0.04, 3, '#9fc6e8', { outline: false, light: false, shade: false }); }
      rpoly(q, [[-236, -150], [-110, -156], [-110, -205], [-226, -200]], 4, shade(wood, 0.08), { sd: 6 });
      for (const x of [-206, -172, -138]) rrect(q, x, -192, 18, 22, 3, '#ffd98a', { sd: 2, light: false });
      for (let x = -90; x < 220; x += 22) limb(q, [[x, -156 - x * 0.04], [x, -176 - x * 0.04]], 3, dark);
      beam(q, -96, -180, 226, -192, 4, dark, { light: false });
    });
    // Sand piled up round the hull.
    sandMound(c, T, (p) => {
      p.moveTo(-304, 10);
      p.bezierCurveTo(-250, -56, -140, -76, 0, -66);
      p.bezierCurveTo(120, -58, 220, -84, 288, -40);
      p.quadraticCurveTo(312, -18, 320, 10);
    });
    at(c, 190, 0, 0, (q) => KINDS.crab.draw(q, 0, T));
  },
};

LANDMARKS.snowman = {
  w: 380, h: 450, r: 90,
  draw(c, T) {
    const snow = T.snow, coal = '#2f2b30', sh = T.snowShade;
    // A heap of snowballs, for later.
    solid(c, balls([[-120, -14, 14], [-100, -14, 14], [-110, -36, 14], [-138, -12, 12]]), snow, { sd: 4, shade: sh });
    solid(c, balls([[0, -82, 86], [-60, -16, 30], [60, -16, 32]]), snow, { sd: 14, shade: sh, ld: 4 });
    solid(c, balls([[0, -204, 62]]), snow, { sd: 11, shade: sh, ld: 4 });
    // Arms: one waving, one holding a sign.
    limb(c, [[-52, -214], [-104, -262], [-120, -300]], 6, '#7a5236', { smooth: true });
    line(c, [[-104, -262], [-130, -264]], '#7a5236', 4);
    paint(c, (p) => { p.moveTo(-130, -296); p.quadraticCurveTo(-136, -318, -120, -322); p.quadraticCurveTo(-104, -318, -108, -298); p.closePath(); }, '#e0453a', { sd: 3 });
    ellipse(c, -134, -306, 5, 8, '#e0453a', { rot: -0.5, sd: 2 });
    limb(c, [[52, -200], [96, -176], [112, -180]], 6, '#7a5236', { smooth: true });
    at(c, 118, -150, 0.06, (q) => {
      limb(q, [[0, 0], [0, -48]], 4, '#8a5a34');
      rrect(q, -36, -78, 72, 32, 3, '#d9a768', { sd: 2.4 });
      q.font = 'bold 10px Georgia, serif';
      q.textAlign = 'center';
      q.textBaseline = 'middle';
      q.fillStyle = '#3b2a1e';
      q.fillText('DO NOT', 0, -69);
      q.fillText('MELT', 0, -56);
    });
    for (const y of [-232, -200, -168]) dot(c, 0, y, 5, coal);
    for (const y of [-120, -84]) dot(c, 0, y, 5.5, coal);
    solid(c, balls([[0, -302, 46]]), snow, { sd: 9, shade: sh });
    dot(c, -14, -312, 4.6, coal);
    dot(c, 16, -312, 4.6, coal);
    for (let i = 0; i < 5; i++) dot(c, -14 + i * 7, -284 + Math.sin((i / 4) * Math.PI) * 6, 2.8, coal);
    poly(c, [[2, -302], [58, -292], [2, -292]], '#f28a2e', { sd: 2, lw: 2 });
    // A scarf, a hat, and a robin who has made himself at home.
    rrect(c, -46, -266, 92, 16, 6, '#e0453a', { sd: 3 });
    rrect(c, 18, -262, 18, 52, 5, '#e0453a', { sd: 3 });
    for (const y of [-246, -230]) line(c, [[19, y], [35, y]], '#ffffff', 3);
    ellipse(c, -4, -344, 56, 9, '#2f2b30', { light: '#5a5560', sd: 2, rot: -0.1 });
    rrect(c, -36, -406, 62, 62, 4, '#2f2b30', { light: '#5a5560', sd: 3 });
    rrect(c, -36, -362, 62, 10, 2, '#e0453a', { lw: 2, light: false, shade: false });
    at(c, 4, -404, 0, (q) => {
      ellipse(q, 0, -8, 10, 8, '#8a5a34', { sd: 2 });
      ellipse(q, 3, -6, 6, 5, '#e8743a', { light: false, shade: false, lw: 1.4 });
      circle(q, 8, -15, 5.5, '#8a5a34', { sd: 1.4 });
      poly(q, [[13, -16], [18, -15], [13, -13]], '#f2b632', { lw: 1.2, light: false });
      dot(q, 10, -16, 1.2, OUTLINE);
    });
    // And a very small friend.
    at(c, 150, 2, 0, (q) => drawSnowman(q, T, 1, 0.8));
  },
};

LANDMARKS.igloo = {
  w: 370, h: 260, r: 110, top: 330,
  smoke: [-40, -172],
  draw(c, T) {
    const ice = '#f4f9fe', joint = '#b7cde3';
    // A mailbox. Nobody knows who brings the mail.
    limb(c, [[-160, 2], [-160, -52]], 5, '#8a5a34');
    rrect(c, -176, -74, 32, 22, 9, '#e0453a', { sd: 2.4 });
    limb(c, [[-146, -72], [-146, -84]], 2, '#f2b632');
    // The chimney, which is not how igloos work.
    rpoly(c, [[-52, -150], [-28, -150], [-28, -184], [-52, -184]], 2, '#b5543b', { sd: 3 });
    for (const y of [-160, -172]) line(c, [[-52, y], [-28, y]], '#8a3e2c', 1.4);
    solid(c, (p) => { p.moveTo(-124, 4); p.bezierCurveTo(-124, -140, 124, -140, 124, 4); p.closePath(); }, ice, {
      sd: 16, shade: '#d0e1f1', ld: 4,
      inside: (L) => {
        for (const [y, w] of [[-26, 124], [-56, 116], [-84, 98], [-108, 68]]) {
          line(L, [[-w, y], [w, y]], joint, 2);
          for (let x = -w + ((y / 26) % 2 ? 18 : 34); x < w; x += 34) line(L, [[x, y], [x, y + 28]], joint, 2);
        }
      },
    });
    // The way in, with a warm light, and a mat.
    paint(c, (p) => { p.ellipse(84, 6, 42, 6, 0, 0, TAU); }, '#e0453a', { sd: 1.5 });
    solid(c, (p) => { p.moveTo(30, 4); p.bezierCurveTo(30, -70, 112, -70, 112, 4); p.closePath(); }, ice, { sd: 8, shade: '#d0e1f1' });
    paint(c, (p) => { p.moveTo(52, 4); p.bezierCurveTo(52, -42, 92, -42, 92, 4); p.closePath(); }, '#3b4a5e', { shade: false, light: false });
    paint(c, (p) => { p.moveTo(60, 4); p.bezierCurveTo(60, -28, 84, -28, 84, 4); p.closePath(); }, '#ffcf6a', { shade: false, light: false, outline: false });
    at(c, 128, 4, 0, (q) => drawPenguin(q, 1, 1.15));
  },
};

LANDMARKS.volcano = {
  w: 660, h: 500, r: 160, top: 700,
  crater: [0, -388],
  draw(c, T) {
    const rock = '#6e5249', top = -388;
    const cone = (p) => {
      p.moveTo(-318, 4);
      p.bezierCurveTo(-200, -60, -110, -240, -72, top);
      p.quadraticCurveTo(0, top - 14, 72, top);
      p.bezierCurveTo(110, -240, 200, -60, 318, 4);
      p.quadraticCurveTo(0, 26, -318, 4);
      p.closePath();
    };
    solid(c, cone, rock, {
      sd: 40, ld: 6, shade: '#553f39', light: '#8a6c60',
      inside: (L) => {
        // Rivers of lava down the sides.
        for (const pts of [
          [[-30, top + 4], [-50, top + 70], [-36, top + 140], [-80, top + 230], [-96, top + 300]],
          [[26, top + 4], [52, top + 90], [40, top + 150], [86, top + 260]],
          [[4, top + 6], [-6, top + 60], [10, top + 110]],
        ]) {
          line(L, pts, '#7a2a14', 13, { smooth: true });
          line(L, pts, '#f4691c', 8, { smooth: true });
          line(L, pts, '#ffd36a', 2.6, { smooth: true });
        }
        // Little rocks on its slopes.
        for (const [x, y] of [[-200, -60], [-150, -120], [180, -80], [130, -170], [-90, -250], [230, -30]]) {
          L.fillStyle = '#4a3631';
          L.beginPath(); L.ellipse(x, y, 9, 5, 0, 0, TAU); L.fill();
        }
      },
    });
    // The crater, full and glowing.
    ellipse(c, 0, top + 2, 72, 15, '#3a2723', { light: false, sd: 3 });
    ellipse(c, 0, top + 4, 58, 9, '#f4691c', { light: '#ffd36a', shade: false, ld: 3, lw: 1.6 });
    // It is not happy. It has never been happy.
    for (const s of [-1, 1]) {
      ellipse(c, s * 56, -232, 22, 18, '#fbf6ec', { sd: 3 });
      circle(c, s * 50, -228, 8, OUTLINE, { outline: false, light: false, shade: false });
      dot(c, s * 50 - 2.5, -231, 2.4, '#ffffff');
      limb(c, [[s * 86, -268], [s * 26, -248]], 11, '#3a2723');
    }
    paint(c, (p) => {
      p.moveTo(-50, -150);
      p.quadraticCurveTo(0, -196, 50, -150);
      p.quadraticCurveTo(0, -176, -50, -150);
      p.closePath();
    }, '#3a2723', { light: false, shade: false });
    // Rocks round its feet.
    for (const [x, rx, ry] of [[-290, 24, 14], [-250, 16, 10], [270, 22, 13], [304, 14, 9]]) ellipse(c, x, -6, rx, ry, '#4c4147', { sd: 3, light: '#6f6270' });
  },
};

LANDMARKS.marshmallow = {
  w: 470, h: 370, r: 80, top: 430,
  steam: [70, -306],
  draw(c, T) {
    // A very long stick, planted on purpose, holding the marshmallow over the lava.
    limb(c, [[-112, 4], [-40, -100], [34, -214]], 13, '#9a6236', { smooth: true, light: true });
    line(c, [[-70, -50], [-96, -70]], '#9a6236', 6);
    at(c, 70, -238, 0.18, (q) => {
      // Toasted on the outside, gooey within, and a little burnt underneath.
      const side = (p) => roundPath(p, [[-76, -52, 4], [76, -52, 4], [76, 52, 26], [-76, 52, 26]], 20);
      solid(q, side, '#e3a453', {
        sd: 14, ld: 4, shade: '#b8702f', light: '#f7cf86',
        inside: (L) => {
          L.fillStyle = '#9a5525';
          L.beginPath(); blobPath(L, -10, 44, 60, 16, 9, 0.3, 4); L.fill();
          L.fillStyle = '#6e3a1c';
          L.beginPath(); blobPath(L, 26, 40, 20, 10, 7, 0.3, 11); L.fill();
          L.fillStyle = '#f1c27a';
          L.beginPath(); blobPath(L, -44, -18, 18, 10, 7, 0.3, 8); L.fill();
          L.beginPath(); blobPath(L, 30, -10, 14, 8, 7, 0.3, 5); L.fill();
        },
      });
      solid(q, (p) => { p.ellipse(0, -52, 76, 22, 0, 0, TAU); }, '#fdf6e8', { sd: 5, shade: '#eee0c4' });
      soft(q, [[-20, 52], [-8, 50], [-6, 74], [-12, 90], [-18, 72]], '#fdf6e8', { sd: 2 });
    });
    // A sign, from experience.
    at(c, -176, 4, 0, (q) => drawSign(q, ['DO NOT EAT', '(WE TRIED)'], T));
  },
};

// A name we do not know: a big sign that says what it is.
function genericLandmark(name) {
  const lines = [String(name || 'a landmark').toUpperCase()];
  const d = signDims(lines), k = 1.7;
  return { w: Math.ceil((d.w + 20) * k), h: Math.ceil(d.h * k + 10), r: 24, draw(c, T) { at(c, 0, 0, 0, (q) => drawSign(q, lines, T), k); } };
}

// Which picture a landmark's name asks for, by whole words, so a rubber duck is not a duck pond.
function landmarkFor(name) {
  const n = ` ${String(name || '').toLowerCase().replace(/[^a-z]+/g, ' ')} `;
  const has = (w) => n.includes(` ${w} `);
  if (has('duck pond') || has('pond') && has('ducks')) return 'duckpond';
  if (has('windmill')) return 'windmill';
  if (has('skeleton') && has('fish') || has('fish bones') || has('fishbone')) return 'fish';
  if (has('ship') || has('shipwreck') || has('boat')) return 'ship';
  if (has('snowman')) return 'snowman';
  if (has('igloo')) return 'igloo';
  if (has('marshmallow')) return 'marshmallow';
  if (has('volcano')) return 'volcano';
  return null;
}

// -------------------------------------------------------------------------------------------------
// Ground stamps: tufts, flowers, pebbles. Small, calm, and low in contrast.
// -------------------------------------------------------------------------------------------------

function blades(c, n, col, tip, len, R) {
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 2.6, lean = (i - (n - 1) / 2) * 1.6 + (R() - 0.5) * 1.5, l = len * (0.7 + R() * 0.4);
    c.strokeStyle = i % 2 ? tip : col;
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(x, 4);
    c.quadraticCurveTo(x + lean * 0.3, 4 - l * 0.6, x + lean, 4 - l);
    c.stroke();
  }
}

function flower(c, x, y, petal, mid, r = 2.1) {
  for (let j = 0; j < 5; j++) {
    c.fillStyle = petal;
    c.beginPath();
    c.arc(x + Math.cos(j * 1.2566) * r, y + Math.sin(j * 1.2566) * r, r * 0.85, 0, TAU);
    c.fill();
  }
  c.fillStyle = mid;
  c.beginPath();
  c.arc(x, y, r * 0.7, 0, TAU);
  c.fill();
}

function pebble(c, col, rx, ry, line) {
  c.fillStyle = shade(col, -0.25);
  c.beginPath(); c.ellipse(0.6, 1, rx, ry, 0, 0, TAU); c.fill();
  c.fillStyle = col;
  c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, TAU); c.fill();
  c.fillStyle = shade(col, 0.35);
  c.beginPath(); c.ellipse(-rx * 0.3, -ry * 0.35, rx * 0.4, ry * 0.3, 0, 0, TAU); c.fill();
  if (line) { c.strokeStyle = line; c.lineWidth = 1; c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, TAU); c.stroke(); }
}

function sparkleAt(c, x, y, r, col) {
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(x, y - r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.quadraticCurveTo(x, y, x, y + r);
  c.quadraticCurveTo(x, y, x - r, y);
  c.quadraticCurveTo(x, y, x, y - r);
  c.fill();
}

// Every stamp for a theme, by name: [w, h, draw].
function stampsFor(T) {
  const id = T.id, R = rnd(strHash(id) % 1000);
  const S = {};
  if (id === 'meadow') {
    for (let i = 0; i < 4; i++) S[`tuft${i}`] = [18, 16, (c) => blades(c, 3 + (i % 3), T.tuft, i % 2 ? T.tuftLight : shade(T.tuft, -0.1), 8 + i * 1.5, R)];
    S.buttercups = [20, 16, (c) => { blades(c, 3, T.tuft, T.tuft, 6, R); flower(c, -4, -3, '#ffd93b', '#f29a2e'); flower(c, 4, -1, '#ffd93b', '#f29a2e', 1.8); flower(c, 1, -6, '#ffe46a', '#f29a2e', 1.6); }];
    S.daisies = [20, 16, (c) => { blades(c, 2, T.tuft, T.tuft, 5, R); flower(c, -3, -2, '#ffffff', '#f2c230'); flower(c, 4, -4, '#fffaf0', '#f2c230', 1.8); }];
    S.pinks = [16, 14, (c) => { blades(c, 2, T.tuft, T.tuft, 5, R); flower(c, 0, -3, '#ff9ec7', '#ffffff', 2); }];
    S.blues = [16, 14, (c) => { blades(c, 2, T.tuft, T.tuft, 5, R); flower(c, -1, -3, '#9cc9ff', '#ffffff', 1.9); flower(c, 4, 0, '#b8a2ff', '#ffffff', 1.5); }];
    S.clover = [14, 12, (c) => { c.fillStyle = shade(T.tuft, -0.05); for (const [x, y] of [[-2.5, 0], [2.5, 0], [0, -3.5]]) { c.beginPath(); c.arc(x, y, 2.6, 0, TAU); c.fill(); } }];
    S.pebble0 = [12, 10, (c) => pebble(c, '#c9c4b8', 3.6, 2.6)];
    S.pebble1 = [10, 8, (c) => pebble(c, '#b8b2a4', 2.6, 2)];
    S.mushroom = [14, 14, (c) => {
      c.fillStyle = '#f6efe0'; c.fillRect(-1.5, -2, 3, 6);
      c.fillStyle = '#e0453a'; c.beginPath(); c.ellipse(0, -2, 5.5, 3.6, 0, Math.PI, 0); c.fill();
      c.fillStyle = '#ffffff'; for (const [x, y] of [[-2.5, -3.5], [1.5, -4.5], [3.2, -2.6]]) { c.beginPath(); c.arc(x, y, 0.9, 0, TAU); c.fill(); }
    }];
    S.stump = [30, 24, (c) => {
      c.fillStyle = shade(T.bark, -0.2); c.beginPath(); c.ellipse(0, 3, 11, 6, 0, 0, TAU); c.fill();
      c.fillRect(-11, -3, 22, 6);
      c.fillStyle = '#d9b07a'; c.beginPath(); c.ellipse(0, -3, 11, 6, 0, 0, TAU); c.fill();
      c.strokeStyle = '#a77d4b'; c.lineWidth = 1; c.beginPath(); c.ellipse(0, -3, 6, 3.2, 0, 0, TAU); c.stroke();
      c.strokeStyle = alpha(OUTLINE, 0.6); c.lineWidth = 1.4; c.beginPath(); c.ellipse(0, -3, 11, 6, 0, 0, TAU); c.stroke();
    }];
  } else if (id === 'desert') {
    for (let i = 0; i < 3; i++) S[`tuft${i}`] = [18, 16, (c) => blades(c, 3 + i, T.tuft, shade(T.tuft, 0.25), 7 + i * 2, R)];
    S.pebble0 = [12, 10, (c) => pebble(c, '#c98a5c', 3.6, 2.6)];
    S.pebble1 = [10, 8, (c) => pebble(c, '#b9a07a', 2.6, 2)];
    S.pebble2 = [12, 10, (c) => pebble(c, '#d9b48a', 3.4, 2.4)];
    S.barrel = [22, 22, (c) => {
      c.fillStyle = shade(T.cactus, -0.25); c.beginPath(); c.ellipse(0, 2, 7.5, 6, 0, 0, TAU); c.fill();
      c.fillStyle = T.cactus; c.beginPath(); c.ellipse(0, 0, 7, 6.5, 0, 0, TAU); c.fill();
      c.strokeStyle = shade(T.cactus, -0.3); c.lineWidth = 1; for (const x of [-3, 0, 3]) { c.beginPath(); c.moveTo(x, -6); c.quadraticCurveTo(x * 1.4, 0, x, 6); c.stroke(); }
      flower(c, 0, -6, '#ff7ab8', '#f2c230', 1.5);
      c.strokeStyle = alpha(OUTLINE, 0.6); c.lineWidth = 1.2; c.beginPath(); c.ellipse(0, 0, 7, 6.5, 0, 0, TAU); c.stroke();
    }];
    S.stick = [26, 12, (c) => {
      c.strokeStyle = alpha(OUTLINE, 0.5); c.lineWidth = 4.4; c.beginPath(); c.moveTo(-10, 2); c.lineTo(9, -2); c.moveTo(3, -1); c.lineTo(7, -5); c.stroke();
      c.strokeStyle = '#efe4cb'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-10, 2); c.lineTo(9, -2); c.moveTo(3, -1); c.lineTo(7, -5); c.stroke();
    }];
    S.shell = [14, 12, (c) => {
      c.fillStyle = '#ffd6c9'; c.beginPath(); c.moveTo(0, 3); c.arc(0, 3, 6, Math.PI * 1.1, Math.PI * 1.9); c.closePath(); c.fill();
      c.strokeStyle = '#d99a8a'; c.lineWidth = 0.9; for (let a = 1.2; a < 1.9; a += 0.17) { c.beginPath(); c.moveTo(0, 3); c.lineTo(Math.cos(a * Math.PI) * 6, 3 + Math.sin(a * Math.PI) * 6); c.stroke(); }
    }];
    S.tracks = [34, 14, (c) => { c.fillStyle = alpha('#a8824a', 0.55); for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(-14 + i * 5.6, (i % 2 ? -2.4 : 2.4), 1.1, 0, TAU); c.fill(); } }];
  } else if (id === 'snow') {
    S.spark0 = [10, 10, (c) => sparkleAt(c, 0, 0, 3.2, '#ffffff')];
    S.spark1 = [10, 10, (c) => sparkleAt(c, 0, 0, 2.6, '#bfe0ff')];
    S.spark2 = [8, 8, (c) => { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(0, 0, 1.3, 0, TAU); c.fill(); }];
    S.mound = [30, 16, (c) => {
      c.fillStyle = alpha(T.shadow, 0.22); c.beginPath(); c.ellipse(2, 2, 13, 4.5, 0, 0, TAU); c.fill();
      c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(0, 0, 12, 5, 0, Math.PI, 0); c.fill();
    }];
    S.twig = [20, 14, (c) => {
      c.strokeStyle = '#7a5236'; c.lineWidth = 1.6; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-6, 4); c.lineTo(2, -4); c.moveTo(-2, 0); c.lineTo(-6, -4); c.moveTo(2, -4); c.lineTo(6, -5); c.stroke();
    }];
    S.tracks = [36, 16, (c) => {
      c.strokeStyle = alpha(T.shadow, 0.45); c.lineWidth = 1; c.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const x = -14 + i * 9, y = i % 2 ? -3 : 3;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + 3, y); c.moveTo(x, y); c.lineTo(x - 1.5, y - 2.2); c.moveTo(x, y); c.lineTo(x - 1.5, y + 2.2); c.stroke();
      }
    }];
    S.ice = [30, 16, (c) => {
      c.fillStyle = alpha('#bfe0f4', 0.8); c.beginPath(); c.ellipse(0, 0, 13, 5.5, 0, 0, TAU); c.fill();
      c.strokeStyle = '#ffffff'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-6, -1); c.lineTo(2, -3); c.stroke();
    }];
    S.pebble0 = [12, 10, (c) => pebble(c, '#9aa5b3', 3.4, 2.4)];
  } else {
    S.ash0 = [16, 14, (c) => { c.fillStyle = alpha('#b3a79f', 0.55); for (let i = 0; i < 6; i++) { c.beginPath(); c.arc((R() - 0.5) * 11, (R() - 0.5) * 8, 0.8 + R() * 0.9, 0, TAU); c.fill(); } }];
    S.ash1 = [16, 14, (c) => { c.fillStyle = alpha('#8f837c', 0.6); for (let i = 0; i < 5; i++) { c.beginPath(); c.arc((R() - 0.5) * 11, (R() - 0.5) * 8, 0.9 + R(), 0, TAU); c.fill(); } }];
    S.pebble0 = [12, 10, (c) => pebble(c, '#3a3340', 3.6, 2.6, alpha('#1a1418', 0.5))];
    S.pebble1 = [12, 10, (c) => pebble(c, '#7a6c66', 3, 2.2)];
    S.ember = [10, 10, (c) => { c.fillStyle = alpha('#ff7a2a', 0.5); c.beginPath(); c.arc(0, 0, 3, 0, TAU); c.fill(); c.fillStyle = '#ffc04a'; c.beginPath(); c.arc(0, 0, 1.3, 0, TAU); c.fill(); }];
    for (let i = 0; i < 2; i++) S[`tuft${i}`] = [16, 14, (c) => blades(c, 3 + i, T.tuft, T.tuftLight, 6 + i * 2, R)];
    S.vent = [24, 16, (c) => {
      c.fillStyle = '#2a1f1c'; c.beginPath(); c.ellipse(0, 0, 8, 4.5, 0, 0, TAU); c.fill();
      c.fillStyle = '#f4691c'; c.beginPath(); c.ellipse(0, 0.5, 5, 2.4, 0, 0, TAU); c.fill();
      c.fillStyle = '#ffd36a'; c.beginPath(); c.ellipse(0, 0.6, 2.4, 1, 0, 0, TAU); c.fill();
      c.strokeStyle = '#80706a'; c.lineWidth = 1.4; c.beginPath(); c.ellipse(0, -0.5, 9, 5.5, 0, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
    }];
    S.stump = [30, 24, (c) => {
      c.fillStyle = '#2b2321'; c.beginPath(); c.ellipse(0, 3, 10, 5.5, 0, 0, TAU); c.fill();
      c.fillRect(-10, -3, 20, 6);
      c.fillStyle = '#4a3d39'; c.beginPath(); c.ellipse(0, -3, 10, 5.5, 0, 0, TAU); c.fill();
      c.fillStyle = '#ff7a2a'; c.beginPath(); c.arc(2, -3, 1.6, 0, TAU); c.fill();
    }];
  }
  return S;
}

// -------------------------------------------------------------------------------------------------
// Road distance: a bucket grid of road segments, so "how far is the nearest road" is quick.
// -------------------------------------------------------------------------------------------------

function roadIndex(paths) {
  const CELL = 128, cells = new Map();
  const key = (cx, cy) => cx * 100003 + cy;
  for (const pts of paths) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const seg = [a.x, a.y, b.x, b.y];
      const x0 = Math.floor(Math.min(a.x, b.x) / CELL), x1 = Math.floor(Math.max(a.x, b.x) / CELL);
      const y0 = Math.floor(Math.min(a.y, b.y) / CELL), y1 = Math.floor(Math.max(a.y, b.y) / CELL);
      for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
        const k = key(cx, cy);
        let list = cells.get(k);
        if (!list) cells.set(k, (list = []));
        list.push(seg);
      }
    }
  }
  // Distance to the nearest road's middle, or `max` if none is that close.
  return function dist(x, y, max = 200) {
    const reach = Math.ceil(max / CELL);
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    let best = max * max;
    for (let i = cx - reach; i <= cx + reach; i++) for (let j = cy - reach; j <= cy + reach; j++) {
      const list = cells.get(key(i, j));
      if (!list) continue;
      for (const [ax, ay, bx, by] of list) {
        const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
        const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2)) : 0;
        const d = sq(ax + vx * t - x) + sq(ay + vy * t - y);
        if (d < best) best = d;
      }
    }
    return Math.sqrt(best);
  };
}

// What color each kind of prop is on the thumbnail. Small fry (ducks, signs, crabs) are left off.
const THUMB_DOT = {
  oak: { any: '#3f7a30' }, birch: { any: '#6aa84a' }, bush: { any: '#3f7a30' }, boulder: { any: '#8f8b82' },
  sheep: { any: '#f8f4ea' }, scarecrow: { any: '#5b84c4' },
  saguaro: { any: '#4d8a3c' }, palm: { any: '#4d8a3c' }, redrock: { any: '#b8623b' }, deadwood: { any: '#d9ccb0' }, tumbleweed: { any: '#b9955c' },
  pine: { any: '#2a634a' }, snowbush: { any: '#4f8a6a' }, snowrock: { any: '#8792a0' }, snowman: { any: '#ffffff' },
  charred: { any: '#3a302d' }, firebush: { any: '#b8452b' }, basalt: { any: '#3d3540' },
};

// The whole map at its own shape, as big as fits in w by h, for the title page. It makes a terrain
// of its own and lets it go after, so it costs a terrain's making (13 to 30 ms): the title page
// has a worker do it (src/gfx/thumbs.js), so the page never stops for it.
export function mapThumbnail(map, w, h, options) {
  const s = Math.min(w / map.width, h / map.height);
  const terrain = createTerrain(map, null, options);
  try {
    return terrain.thumbnail(Math.round(map.width * s), Math.round(map.height * s));
  } finally {
    terrain.dispose();
  }
}

// -------------------------------------------------------------------------------------------------
// The terrain
// -------------------------------------------------------------------------------------------------

export function createTerrain(map, nav, { seed = 1 } = {}) {
  nav = nav || prepareMap(map);
  const T = THEMES[map.theme] || THEMES.meadow;
  const W = map.width, H = map.height;
  const rng = makeRng(((strHash(String(map.id || 'map')) ^ Math.imul((seed | 0) + 1, 2654435761)) >>> 0) || 1);
  const ns = 1 + Math.floor(rng() * 99991);
  const bounds = { x: -MARGIN, y: -MARGIN, w: W + MARGIN * 2, h: H + MARGIN * 2 };
  const features = map.features || [];
  const spots = map.zones.flatMap((z) => z.spots);
  const keeps = map.slots.map((s) => s.keep);
  const stubs = map.slots.map((s) => { const g = nav.nodes.get(s.node); return [{ x: s.keep.x, y: s.keep.y }, { x: g.x, y: g.y }]; });
  const roadPaths = [...nav.edges.map((e) => e.points), ...stubs];
  const roadDist = roadIndex(roadPaths);

  // How far outside the map a point is. Inside, it is minus the distance to the nearest edge.
  const outside = (x, y) => {
    const dx = Math.max(-x, 0, x - W), dy = Math.max(-y, 0, y - H);
    if (dx === 0 && dy === 0) return -Math.min(x, y, W - x, H - y);
    return Math.hypot(dx, dy);
  };
  const inEllipse = (f, x, y, k = 1) => sq((x - f.x) / (f.rx * k)) + sq((y - f.y) / ((f.ry || f.rx) * k)) < 1;
  const inZone = (x, y, pad = 0) => map.zones.some((z) => sq(z.x - x) + sq(z.y - y) < sq(z.r + pad));
  const nearSpot = (x, y, d) => spots.some((s) => sq(s.x - x) + sq(s.y - y) < d * d);
  const nearKeep = (x, y, d) => keeps.some((k) => sq(k.x - x) + sq(k.y - y) < d * d);
  const inYard = (x, y) => keeps.some((k) => sq((x - k.x) / 140) + sq((y - k.y - 6) / 104) < 1);

  // ---- the lists everything is painted from ----------------------------------------------------
  const L = {
    patches: [], zones: [], yards: [], grounds: [], flats: [], strokes: [], shadows: [],
    pools: [], edgeItems: [], roadBits: [], banks: [], plinths: [],
  };
  const props = [];
  const glows = [];
  const glints = [];
  const box = (x, y, rx, ry = rx) => ({ x0: x - rx, y0: y - ry, x1: x + rx, y1: y + ry });

  // Soft patches of lighter and darker ground, so it is not one flat color.
  for (let gy = bounds.y - 100; gy < bounds.y + bounds.h + 100; gy += 230) {
    for (let gx = bounds.x - 100; gx < bounds.x + bounds.w + 100; gx += 230) {
      const x = gx + rng() * 230, y = gy + rng() * 230, r = 120 + rng() * 170;
      const n = noise(x / 800, y / 800, ns + 3);
      const color = n > 0.56 ? T.light : n < 0.44 ? T.dark : rng() < 0.5 ? T.warm : T.light;
      L.patches.push({ ...box(x, y, r), x, y, r, color, a: 0.3 + rng() * 0.35, crisp: rng() < 0.3 });
    }
  }

  // Build zones get a soft cleared patch. Keeps stand in a little yard.
  for (const z of map.zones) L.zones.push({ ...box(z.x, z.y, z.r + 4), z });
  for (const k of keeps) L.yards.push({ ...box(k.x, k.y + 6, 150, 116), k });
  for (const s of spots) L.plinths.push({ ...box(s.x, s.y + 3, 52, 44), s });

  // ---- props ------------------------------------------------------------------------------------
  // Room for each prop's footprint, so they do not stand inside each other.
  const placed = [];
  const jokes = {};
  const PCELL = 96, pgrid = new Map();
  const pkey = (x, y) => Math.floor(x / PCELL) * 100003 + Math.floor(y / PCELL);
  const roomFor = (x, y, s) => {
    const cx = Math.floor(x / PCELL), cy = Math.floor(y / PCELL);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) {
      const list = pgrid.get(i * 100003 + j);
      if (list) for (const p of list) if (sq(p.x - x) + sq(p.y - y) < sq(p.s + s)) return false;
    }
    return true;
  };

  // A prop's foot must keep off roads, spots, keeps, and zones, and its top must not hang over a
  // road or a build spot.
  const showy = features.filter((f) => f.type === 'water' || f.type === 'landmark');
  function clearFor(x, y, d, { zones = true, features: shy = true } = {}) {
    if (x < 40 || x > W - 40 || y < 50 || y > H - 24) return false;
    if (roadDist(x, y, HW + 30 + d.r + 1) < HW + 30 + d.r) return false;
    if (nearSpot(x, y, 70 + d.r) || nearKeep(x, y, 170 + d.r)) return false;
    if (zones && inZone(x, y, d.r * 0.6)) return false;
    const pts = [[x, y - d.h * 0.45], [x - d.w * 0.34, y - d.h * 0.55], [x + d.w * 0.34, y - d.h * 0.55], [x, y - d.h * 0.8]];
    for (const [px, py] of pts) {
      if (roadDist(px, py, HW + 10) < HW + 8) return false;
      if (nearSpot(px, py, 60) || nearKeep(px, py, 120)) return false;
      if (shy && showy.some((f) => inEllipse(f, px, py, 1.08))) return false;
    }
    return true;
  }

  function addProp(kind, v, x, y, o = {}) {
    const K = KINDS[kind];
    const d = K.dims(v);
    const key = `${T.id}:${kind}:${v}`;
    let sp = null;
    const get = () => sp || (sp = sprite(key, d.w, d.h, (c) => K.draw(c, v, T)));
    const flip = o.flip ? -1 : 1, amp = K.sway || 0, ph = x * 0.0047 + y * 0.0023;
    const prop = {
      x, y, r: d.r, w: d.w, h: d.h, kind, shadow: false,
      draw(ctx, time = 0) {
        const s = get();
        if (amp || flip < 0) {
          const k = amp ? amp * (Math.sin(time * 1.3 + ph) + 0.35 * Math.sin(time * 2.9 + ph * 1.7)) : 0;
          ctx.save();
          ctx.transform(flip, 0, k, 1, 0, 0);
          ctx.drawImage(s.img, -s.ax, -s.ay, s.w, s.h);
          ctx.restore();
        } else ctx.drawImage(s.img, -s.ax, -s.ay, s.w, s.h);
      },
      warm: get,
    };
    props.push(prop);
    placed.push({ x, y, s: o.s ?? d.s });
    const k = pkey(x, y);
    if (!pgrid.has(k)) pgrid.set(k, []);
    pgrid.get(k).push(placed[placed.length - 1]);
    if (o.shadow !== false) {
      const rx = Math.max(d.r * 1.25, d.w * 0.3), ry = rx * 0.36;
      L.shadows.push({ ...box(x + 4, y + 1, rx * 1.15 + 3, ry * 1.2 + 3), x: x + 4, y: y + 1, rx, ry });
    }
    return prop;
  }

  // A prop with a picture of its own, for landmarks and families of ducks.
  function addCustom(kind, x, y, d, draw, { shadow = true, warm } = {}) {
    const prop = { x, y, r: d.r, w: d.w, h: d.h, kind, shadow: false, draw, warm };
    props.push(prop);
    placed.push({ x, y, s: d.r });
    const k = pkey(x, y);
    if (!pgrid.has(k)) pgrid.set(k, []);
    pgrid.get(k).push(placed[placed.length - 1]);
    if (shadow) {
      const rx = d.r * 1.15, ry = rx * 0.32;
      L.shadows.push({ ...box(x + 6, y + 2, rx * 1.15 + 3, ry * 1.2 + 3), x: x + 6, y: y + 2, rx, ry });
    }
    return prop;
  }

  function landmarkProp(id, x, y) {
    const M = LANDMARKS[id];
    const key = `${T.id}:landmark:${id}`;
    let body = null, extra = null;
    const get = () => body || (body = sprite(key, M.w, M.h, (c) => M.draw(c, T)));
    const glowImg = () => glowSprite('#ff8a2a');
    let draw = (ctx) => blit(ctx, get());
    if (id === 'windmill') {
      const sails = () => extra || (extra = sprite(`${key}:sails`, 300, 300, (c) => M.sails(c), 150, 150));
      draw = (ctx, time = 0) => {
        blit(ctx, get());
        const s = sails();
        ctx.save();
        ctx.translate(M.hub[0], M.hub[1]);
        ctx.rotate(time * 0.35);
        blit(ctx, s);
        ctx.restore();
      };
      const prop = addCustom('windmill', x, y, { w: M.w, h: M.top + 12, r: M.r }, draw, { warm: () => { sails(); return get(); } });
      prop.landmark = true;
      return prop;
    }
    const puff = () => extra || (extra = sprite('puff', 60, 60, (c) => solid(c, balls([[-8, -24, 12], [8, -26, 13], [0, -36, 12], [0, -20, 12]]), '#d8d2cc', { sd: 4, shade: '#b4aca6', lw: 2 })));
    const smoky = (from, count, speed, rise, sizeK, alphaK) => (ctx, time = 0) => {
      blit(ctx, get());
      const p = puff();
      for (let i = 0; i < count; i++) {
        const t = (time * speed + i / count) % 1;
        ctx.globalAlpha = alphaK * Math.sin(t * Math.PI);
        const s = sizeK * (0.5 + t * 0.9);
        ctx.drawImage(p.img, from[0] + Math.sin(t * 5 + i) * 14 - (p.w * s) / 2, from[1] - t * rise - p.h * s * 0.8, p.w * s, p.h * s);
      }
      ctx.globalAlpha = 1;
    };
    if (id === 'volcano') {
      const smoke = smoky(M.crater, 5, 0.12, 200, 1.6, 0.75);
      draw = (ctx, time = 0) => {
        smoke(ctx, time);
        const g = glowImg();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.35 + 0.15 * Math.sin(time * 1.7);
        ctx.drawImage(g.img, M.crater[0] - 110, M.crater[1] - 60, 220, 120);
        ctx.restore();
      };
    } else if (id === 'marshmallow') draw = smoky(M.steam, 3, 0.25, 70, 0.7, 0.55);
    else if (id === 'igloo') draw = smoky(M.smoke, 3, 0.2, 90, 0.75, 0.7);
    const dims = { w: M.w, h: Math.max(M.h, (M.top || 0) + 12), r: M.r };
    const prop = addCustom(id, x, y, dims, draw, { warm: () => { if (id !== 'fish' && id !== 'ship' && id !== 'snowman') puff(); return get(); } });
    prop.landmark = true;
    return prop;
  }

  // ---- features ---------------------------------------------------------------------------------
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const clumpKinds = { meadow: ['oak', 'oak', 'oak', 'birch'], desert: ['saguaro', 'saguaro', 'palm', 'deadwood'], snow: ['pine'], volcano: ['charred', 'charred', 'firebush'] }[T.id];
  const fringeKind = { meadow: 'bush', desert: 'tumbleweed', snow: 'snowbush', volcano: 'firebush' }[T.id];
  const rockKind = { meadow: 'boulder', desert: 'redrock', snow: 'snowrock', volcano: 'basalt' }[T.id];

  function addPool(f, i, extra = {}) {
    L.pools.push({ ...box(f.x, f.y, f.rx * 1.12 + 10, (f.ry || f.rx) * 1.12 + 10), f, seed: 40 + i * 7, ...extra });
    const ry = f.ry || f.rx;
    if (T.id === 'volcano') {
      glows.push({ x: f.x, y: f.y, r: Math.max(f.rx, ry) * 1.25, a: 0.45, sp: 1.1 + rng() * 0.6, ph: rng() * TAU });
      for (let j = 0; j < 3; j++) glows.push({ x: f.x + (rng() - 0.5) * f.rx, y: f.y + (rng() - 0.5) * ry * 0.8, r: 50 + rng() * 40, a: 0.5, sp: 2 + rng() * 1.5, ph: rng() * TAU });
    } else {
      for (let j = 0; j < 7; j++) {
        const a = rng() * TAU, d = Math.sqrt(rng()) * 0.7;
        glints.push({ x: f.x + Math.cos(a) * f.rx * d, y: f.y + Math.sin(a) * ry * d, r: 4 + rng() * 4, sp: 1.2 + rng() * 1.6, ph: rng() * TAU });
      }
    }
  }

  features.forEach((f, i) => {
    const ry = f.ry || f.rx;
    if (f.type === 'water') {
      addPool(f, i);
      if (T.id === 'desert') {
        // An oasis: palms round the bank.
        for (let j = 0; j < 7; j++) {
          const a = -Math.PI * 1.1 + (j / 6) * Math.PI * 1.2 + (rng() - 0.5) * 0.2;
          const x = f.x + Math.cos(a) * f.rx * 1.02, y = f.y + Math.sin(a) * ry * 1.02;
          const v = pickVariant('palm', rng, x, y, jokes);
          if (clearFor(x, y, KINDS.palm.dims(v), { features: false }) && roomFor(x, y, 26)) addProp('palm', v, x, y, { flip: rng() < 0.5 });
        }
      } else if (T.id === 'snow') {
        // Penguins, sliding about on the ice.
        for (let j = 0; j < 3; j++) {
          const a = rng() * TAU, d = 0.2 + rng() * 0.45;
          addProp('penguin', j % 3, f.x + Math.cos(a) * f.rx * d, f.y + Math.sin(a) * ry * d, { flip: rng() < 0.5, s: 14 });
        }
      } else if (T.id === 'volcano' && i === features.findIndex((g) => g.type === 'water')) {
        const s = signProp(['THE FLOOR', 'IS LAVA']);
        const a = Math.PI * 0.35, x = f.x + Math.cos(a) * f.rx * 1.08, y = f.y + Math.sin(a) * ry * 1.08;
        s(x, y);
      } else if (T.id === 'meadow') {
        for (let j = 0; j < 2; j++) {
          const a = Math.PI * (0.15 + j * 0.7) + rng() * 0.3, x = f.x + Math.cos(a) * f.rx * 1.1, y = f.y + Math.sin(a) * ry * 1.1;
          const v = pickVariant('bush', rng, x, y, jokes);
          if (clearFor(x, y, KINDS.bush.dims(v)) && roomFor(x, y, 22)) addProp('bush', v, x, y);
        }
      }
    } else if (f.type === 'trees') {
      L.grounds.push({ ...box(f.x, f.y, f.rx * 1.25, ry * 1.25), kind: 'shade', f });
      const tries = Math.ceil((f.rx * ry) / 300);
      for (let n = 0; n < tries; n++) {
        const a = rng() * TAU, d = Math.sqrt(rng());
        const x = f.x + Math.cos(a) * f.rx * d * 0.95, y = f.y + Math.sin(a) * ry * d * 0.95;
        const edgeish = d > 0.82;
        const kind = edgeish && rng() < 0.6 ? fringeKind : pick(clumpKinds);
        const v = pickVariant(kind, rng, x, y, jokes);
        const dm = KINDS[kind].dims(v);
        if (!clearFor(x, y, dm)) continue;
        if (!roomFor(x, y, dm.s * 0.85)) continue;
        addProp(kind, v, x, y, { flip: rng() < 0.5, s: dm.s * 0.85 });
      }
    } else if (f.type === 'rocks') {
      L.grounds.push({ ...box(f.x, f.y, f.rx * 1.15, ry * 1.15), kind: 'gravel', f });
      const count = 3 + Math.floor(rng() * 3);
      for (let n = 0, made = 0; n < 40 && made < count; n++) {
        const a = rng() * TAU, d = made === 0 ? rng() * 0.2 : 0.35 + rng() * 0.5;
        const x = f.x + Math.cos(a) * f.rx * d, y = f.y + Math.sin(a) * ry * d;
        const v = pickVariant(rockKind, rng, x, y, jokes);
        const dm = KINDS[rockKind].dims(v);
        if (!clearFor(x, y, dm) || !roomFor(x, y, dm.s * 0.8)) continue;
        addProp(rockKind, v, x, y, { flip: rng() < 0.5, s: dm.s * 0.8 });
        made++;
      }
    } else if (f.type === 'landmark') {
      const id = landmarkFor(f.name);
      if (id === 'duckpond') {
        addPool(f, i, { jetty: true });
        ducks(f);
        const a = Math.PI * 0.62, x = f.x + Math.cos(a) * f.rx * 1.05, y = f.y + Math.sin(a) * ry * 1.05;
        signProp(['DUCKS ONLY'])(x, y);
      } else if (id && LANDMARKS[id]) {
        L.grounds.push({ ...box(f.x, f.y, f.rx * 1.2, ry * 1.2), kind: id, f });
        const footY = f.y + ry * (id === 'volcano' ? 0.55 : 0.45);
        landmarkProp(id, f.x, footY);
        if (id === 'marshmallow') {
          // The fire it is toasting over.
          const px = f.x + 70, py = footY + 14;
          L.pools.push({ ...box(px, py, 76, 42), f: { x: px, y: py, rx: 62, ry: 28 }, seed: 99, lava: true });
          glows.push({ x: px, y: py, r: 120, a: 0.5, sp: 1.6, ph: 0 });
        }
        if (id === 'ship') signProp(['THE SEA:', 'THAT WAY', '(PROBABLY)'])(f.x - f.rx * 0.95, f.y + ry * 0.7);
      } else {
        L.grounds.push({ ...box(f.x, f.y, f.rx, ry), kind: 'gravel', f });
        const g = genericLandmark(f.name);
        const key = `landmark:sign:${f.name}`;
        let sp = null;
        const get = () => sp || (sp = sprite(key, g.w, g.h, (c) => g.draw(c, T)));
        addCustom('landmark', f.x, f.y + ry * 0.3, g, (ctx) => blit(ctx, get()), { warm: get }).landmark = true;
      }
    }
  });

  function signProp(lines) {
    return (x, y) => {
      const d = signDims(lines);
      const key = `sign:${lines.join('|')}`;
      let sp = null;
      const get = () => sp || (sp = sprite(key, d.w, d.h, (c) => drawSign(c, lines, T)));
      addCustom('sign', x, y, { w: d.w, h: d.h, r: 10 }, (ctx) => blit(ctx, get()), { warm: get, shadow: true });
    };
  }

  // A mother duck and her ducklings go round the pond, slowly, forever.
  function ducks(f) {
    const ry = f.ry || f.rx;
    let mom = null, kid = null;
    const get = () => {
      mom = mom || sprite('duck', 44, 36, (c) => drawDuck(c, false));
      kid = kid || sprite('duckling', 30, 26, (c) => drawDuck(c, true));
    };
    const ax = f.rx * 0.45, ay = ry * 0.36, foot = ay + 6;
    addCustom('ducks', f.x, f.y + foot, { w: Math.ceil(ax * 2 + 60), h: Math.ceil(ay * 2 + 60), r: 10 }, (ctx, time = 0) => {
      get();
      for (let i = 4; i >= 0; i--) {
        const a = time * 0.09 - i * 0.13, s = i ? kid : mom;
        const x = Math.cos(a) * ax, y = Math.sin(a) * ay + Math.sin(time * 3 + i) * 0.8 - foot;
        const dir = -Math.sin(a) >= 0 ? 1 : -1;
        ctx.save();
        ctx.translate(x, y);
        if (dir < 0) ctx.scale(-1, 1);
        blit(ctx, s);
        ctx.restore();
      }
    }, { shadow: false, warm: get });
  }

  // ---- scattered scenery ------------------------------------------------------------------------
  const MIX = {
    meadow: { grove: [['oak', 6], ['birch', 2], ['bush', 2]], open: [['bush', 6], ['boulder', 2], ['oak', 2], ['birch', 1]], rare: [['sheep', 7], ['scarecrow', 2], ['goose', 5]] },
    desert: { grove: [['saguaro', 5], ['redrock', 3], ['deadwood', 1]], open: [['saguaro', 3], ['tumbleweed', 3], ['redrock', 3], ['deadwood', 1]], rare: [['crab', 2]] },
    snow: { grove: [['pine', 8], ['snowbush', 2]], open: [['snowbush', 4], ['snowrock', 3], ['pine', 3]], rare: [['snowman', 3], ['penguin', 4]] },
    volcano: { grove: [['charred', 5], ['firebush', 3], ['basalt', 2]], open: [['basalt', 4], ['firebush', 3], ['charred', 3]], rare: [] },
  }[T.id];
  const weighted = (list) => {
    let total = 0;
    for (const [, w] of list) total += w;
    let r = rng() * total;
    for (const [k, w] of list) if ((r -= w) <= 0) return k;
    return list[0][0];
  };

  const notInFeature = (x, y) => !features.some((f) => inEllipse(f, x, y, 1.15));
  const attempts = Math.floor((W * H) / 1300);
  for (let n = 0; n < attempts; n++) {
    const x = 40 + rng() * (W - 80), y = 50 + rng() * (H - 74);
    const d = fbm(x / 620, y / 620, ns + 11);
    const grove = d > (T.id === 'meadow' ? 0.63 : 0.61);
    if (rng() > (grove ? 0.8 : 0.06)) continue;
    if (!notInFeature(x, y)) continue;
    const kind = weighted(grove ? MIX.grove : MIX.open);
    const v = pickVariant(kind, rng, x, y, jokes);
    const dm = KINDS[kind].dims(v);
    if (!clearFor(x, y, dm)) continue;
    const s = grove ? dm.s * 0.9 : dm.s + 40;
    if (!roomFor(x, y, s)) continue;
    addProp(kind, v, x, y, { flip: rng() < 0.5, s });
  }
  // A few odd ones, each in a quiet spot.
  for (const [kind, count] of MIX.rare) {
    for (let made = 0, n = 0; made < count && n < 400; n++) {
      const x = 80 + rng() * (W - 160), y = 80 + rng() * (H - 160);
      if (!notInFeature(x, y)) continue;
      const v = pickVariant(kind, rng, x, y, jokes);
      const dm = KINDS[kind].dims(v);
      if (!clearFor(x, y, dm) || !roomFor(x, y, dm.s + 50)) continue;
      if (kind === 'goose') {
        // Geese go about in gangs.
        addProp('goose', 0, x, y, { s: dm.s });
        for (let j = 1; j < 3; j++) {
          const gx = x + (rng() - 0.5) * 80, gy = y + 20 + rng() * 30;
          if (clearFor(gx, gy, dm) && roomFor(gx, gy, 12)) addProp('goose', pickVariant('goose', rng, gx, gy, jokes), gx, gy, { flip: rng() < 0.5, s: 12 });
        }
      } else addProp(kind, v, x, y, { flip: rng() < 0.5, s: dm.s + 20 });
      made++;
    }
  }

  // ---- flat things on the ground ----------------------------------------------------------------
  const STAMPS = stampsFor(T);
  const stampNames = Object.keys(STAMPS);
  const has = (n) => STAMPS[n] !== undefined;
  const choose = {
    meadow(r, n2, n3) {
      if (n2 > 0.64 && r < 0.42) return n3 > 0.5 ? 'buttercups' : r < 0.24 ? 'daisies' : r < 0.34 ? 'pinks' : 'blues';
      if (r < 0.42) return `tuft${Math.floor(r * 9.5) % 4}`;
      if (r < 0.47) return 'clover';
      if (r < 0.485) return 'pebble0';
      if (r < 0.5) return 'pebble1';
      if (r < 0.502) return 'mushroom';
      if (r < 0.5035) return 'stump';
      return null;
    },
    desert(r, n2) {
      if (r < 0.05 + n2 * 0.1) return `tuft${Math.floor(r * 60) % 3}`;
      if (r < 0.2) return `pebble${Math.floor(r * 40) % 3}`;
      if (r < 0.205) return 'barrel';
      if (r < 0.208) return 'stick';
      if (r < 0.216) return 'shell';
      if (r < 0.218) return 'tracks';
      return null;
    },
    snow(r, n2) {
      if (r < 0.1 + n2 * 0.15) return `spark${Math.floor(r * 31) % 3}`;
      if (r < 0.3) return 'mound';
      if (r < 0.31) return 'twig';
      if (r < 0.313) return 'tracks';
      if (r < 0.32) return 'ice';
      if (r < 0.326) return 'pebble0';
      return null;
    },
    volcano(r, n2) {
      if (r < 0.18) return `ash${Math.floor(r * 23) % 2}`;
      if (r < 0.26) return `pebble${Math.floor(r * 51) % 2}`;
      if (r < 0.27 + n2 * 0.04) return 'ember';
      if (r < 0.3) return `tuft${Math.floor(r * 77) % 2}`;
      if (r < 0.302) return 'vent';
      if (r < 0.304) return 'stump';
      return null;
    },
  }[T.id];
  const cell = T.id === 'meadow' ? 19 : T.id === 'snow' ? 26 : 22;
  for (let gy = -30; gy < H + 30; gy += cell) {
    for (let gx = -30; gx < W + 30; gx += cell) {
      const x = Math.round(gx + rng() * cell), y = Math.round(gy + rng() * cell);
      const r = rng();
      if (outside(x, y) > 20) continue;
      const n2 = noise(x / 300, y / 300, ns + 5), n3 = noise(x / 140, y / 140, ns + 9);
      let name = choose(r, n2, n3);
      if (!name || !has(name)) continue;
      if (inZone(x, y) && rng() < 0.65) continue;
      if (roadDist(x, y, HW + 10) < HW - 4) continue;
      if (nearSpot(x, y, 54) || inYard(x, y)) continue;
      if (features.some((f) => (f.type === 'water' || (f.type === 'landmark' && landmarkFor(f.name) === 'duckpond')) && inEllipse(f, x, y, 0.98))) continue;
      L.flats.push({ ...box(x, y, 18, 14), x, y, name });
    }
  }
  // Rocky ground round outcrops gets a few more stones.
  for (const f of features) {
    if (f.type !== 'rocks') continue;
    const ry = f.ry || f.rx;
    for (let n = 0; n < 24; n++) {
      const a = rng() * TAU, d = Math.sqrt(rng()) * 1.05;
      const x = Math.round(f.x + Math.cos(a) * f.rx * d), y = Math.round(f.y + Math.sin(a) * ry * d);
      const name = stampNames.find((s) => s.startsWith('pebble') && rng() < 0.6) || 'pebble0';
      if (has(name)) L.flats.push({ ...box(x, y, 18, 14), x, y, name });
    }
  }

  // Sand ripples in the desert, and glowing cracks on the volcano.
  if (T.id === 'desert') {
    for (let gy = -20; gy < H + 20; gy += 52) for (let gx = -20; gx < W + 20; gx += 52) {
      const x = gx + rng() * 52, y = gy + rng() * 52;
      if (noise(x / 420, y / 420, ns + 21) < 0.42 || rng() < 0.3) continue;
      if (roadDist(x, y, HW + 40) < HW + 30 || inZone(x, y, -20) || nearSpot(x, y, 60) || nearKeep(x, y, 150)) continue;
      if (features.some((f) => inEllipse(f, x, y, 1.05))) continue;
      const len = 26 + rng() * 40, ang = -0.25 + (noise(x / 900, y / 900, ns + 22) - 0.5) * 0.9;
      L.strokes.push({ ...box(x, y, len), x, y, len, ang, bow: 4 + rng() * 5, kind: 'ripple' });
    }
  } else if (T.id === 'volcano') {
    for (let n = 0; n < (W * H) / 65000; n++) {
      const x = rng() * W, y = rng() * H;
      if (roadDist(x, y, HW + 60) < HW + 50 || inZone(x, y, 10) || nearSpot(x, y, 80) || nearKeep(x, y, 170)) continue;
      if (features.some((f) => inEllipse(f, x, y, 1.1))) continue;
      const pts = [[x, y]];
      let a = rng() * TAU, px = x, py = y;
      for (let k = 0; k < 4 + Math.floor(rng() * 3); k++) { a += (rng() - 0.5) * 1.4; const l = 14 + rng() * 22; px += Math.cos(a) * l; py += Math.sin(a) * l; pts.push([px, py]); }
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      L.strokes.push({ x0: Math.min(...xs) - 6, y0: Math.min(...ys) - 6, x1: Math.max(...xs) + 6, y1: Math.max(...ys) + 6, pts, kind: 'crack', hot: rng() < 0.7 });
    }
  }

  // ---- roads ------------------------------------------------------------------------------------
  const degree = new Map();
  for (const e of nav.edges) { degree.set(e.a, (degree.get(e.a) || 0) + 1); degree.set(e.b, (degree.get(e.b) || 0) + 1); }
  const junctions = [...nav.nodes.values()].filter((n) => (degree.get(n.id) || 0) >= 3);

  // Wheel ruts: two lines a little in from each edge, stopped short of busy junctions.
  const ruts = [];
  for (const e of nav.edges) {
    const trimA = (degree.get(e.a) || 0) >= 3 ? 80 : 26, trimB = (degree.get(e.b) || 0) >= 3 ? 80 : 26;
    for (const off of [-HW * 0.42, HW * 0.42]) {
      const pts = [];
      for (let i = 0; i < e.points.length; i++) {
        if (e.cum[i] < trimA || e.cum[i] > e.length - trimB) continue;
        const a = e.points[Math.max(0, i - 1)], b = e.points[Math.min(e.points.length - 1, i + 1)];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        pts.push([e.points[i].x - ((b.y - a.y) / len) * off, e.points[i].y + ((b.x - a.x) / len) * off]);
      }
      if (pts.length > 1) ruts.push(pts);
    }
  }

  // Pebbles, flagstones, or footprints on the road, and grass, sand, or snow along its edges.
  for (const e of nav.edges) {
    for (let d = 20 + rng() * 40; d < e.length - 10; d += 26 + rng() * 52) {
      const i = Math.min(e.points.length - 2, e.points.findIndex((_, k) => e.cum[k] >= d) || 0);
      const a = e.points[Math.max(0, i)], b = e.points[i + 1] || a;
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
      const u = (rng() - 0.5) * 2 * HW * 0.8;
      const x = a.x + nx * u, y = a.y + ny * u;
      L.roadBits.push({ ...box(x, y, 16), x, y, ang: Math.atan2(ny, nx), r: rng(), s: 0.7 + rng() * 0.6 });
    }
    // Each theme's road edge: tufts of grass, drifts of sand, banks of snow, or bits of rock.
    const B = {
      meadow: { step: [11, 16], skip: 0.35, off: 3, r: [6, 11], stretch: 1 },
      desert: { step: [30, 60], skip: 0.5, off: 4, r: [10, 16], stretch: 2.6 },
      snow: { step: [12, 9], skip: 0.06, off: 5, r: [9, 14], stretch: 1.9 },
      volcano: { step: [16, 24], skip: 0.5, off: 3, r: [5, 10], stretch: 1 },
    }[T.id];
    for (let d = 6; d < e.length; d += B.step[0] + rng() * B.step[1]) {
      const i = Math.max(0, Math.min(e.points.length - 2, e.points.findIndex((_, k) => e.cum[k] >= d)));
      const a = e.points[i], b = e.points[i + 1] || a;
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
      for (const side of [-1, 1]) {
        if (rng() < B.skip) continue;
        const off = HW + B.off + (rng() - 0.5) * 5;
        const x = a.x + nx * off * side, y = a.y + ny * off * side;
        if (roadDist(x, y, HW + 10) < HW + B.off - 6) continue;
        if (nearKeep(x, y, 100)) continue;
        const r = B.r[0] + rng() * (B.r[1] - B.r[0]);
        // A long bank must not poke into another road where two meet.
        const ex = (-ny * side) * r * B.stretch, ey = (nx * side) * r * B.stretch;
        if (B.stretch > 1 && (roadDist(x + ex, y + ey, HW + 10) < HW - 2 || roadDist(x - ex, y - ey, HW + 10) < HW - 2)) continue;
        const reach = r * B.stretch + 12;
        L.banks.push({ ...box(x, y, reach), x, y, r, stretch: B.stretch, ang: Math.atan2(ny * side, nx * side), seed: Math.floor(rng() * 1000) });
      }
    }
  }

  // ---- the edge of the world --------------------------------------------------------------------
  // A wobbly line round the map at a given distance outside it.
  function ring(off, amp, tag) {
    const pts = [];
    let s = 0;
    const wob = (t) => off + amp * (noise(t / 260, tag * 3.1, ns + 31) * 2 - 1) + amp * 0.45 * (noise(t / 75, tag * 7.7, ns + 37) * 2 - 1);
    const side = (ax, ay, bx, by, nx, ny) => {
      const len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(len / 22));
      for (let i = 0; i < n; i++) {
        const t = i / n, d = wob(s + t * len);
        pts.push([ax + (bx - ax) * t + nx * d, ay + (by - ay) * t + ny * d]);
      }
      s += len;
    };
    const corner = (cx, cy, a0) => {
      for (let k = 0; k < 8; k++) {
        const a = a0 + (k / 8) * (Math.PI / 2), d = Math.max(4, wob(s));
        pts.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d]);
        s += 12;
      }
    };
    side(0, 0, W, 0, 0, -1); corner(W, 0, -Math.PI / 2);
    side(W, 0, W, H, 1, 0); corner(W, H, 0);
    side(W, H, 0, H, 0, 1); corner(0, H, Math.PI / 2);
    side(0, H, 0, 0, -1, 0); corner(0, 0, Math.PI);
    return pts;
  }
  const EDGE = {
    meadow: { rings: [[-2, 18, '#78b352'], [50, 22, '#629b45'], [120, 26, '#4c8238']], fade: true },
    desert: { rings: [[10, 30, '#e8cb8b'], [140, 30, '#e3c27f']], fade: true },
    snow: { rings: [[6, 26, '#f6f9fd'], [150, 30, '#eaf1f9']], fade: true },
    volcano: { rings: [[-2, 12, '#4a3b37'], [26, 10, '#2c2220'], [52, 8, '#cf4d19'], [212, 12, T.edge]], fade: false, lava: true },
  }[T.id];
  const edgeRings = EDGE.rings.map(([off, amp, color], i) => ({ pts: ring(off, amp, i + 1), color }));
  const fadeRings = EDGE.fade ? [[196, 24, 0.3], [222, 20, 0.55], [246, 16, 0.8], [272, 8, 1]].map(([off, amp, a], i) => ({ pts: ring(off, amp, 20 + i), color: alpha(T.edge, a) })) : [];
  const lavaLines = EDGE.lava ? [[95, 10], [130, 12], [168, 10]].map(([off, amp], i) => ring(off, amp, 40 + i)) : [];

  // The size of each picture out there, so its box covers every pixel it paints.
  const EDGE_BOX = { dune: [340, 72], drift: [180, 80] };
  function edgeItem(kind, v, x, y) {
    const [w, h] = EDGE_BOX[kind] || [KINDS[kind].dims(v).w, KINDS[kind].dims(v).h];
    return { x0: x - w / 2 - 2, x1: x + w / 2 + 2, y0: y - h + 10, y1: y + 14, x, y, kind, v };
  }

  // What stands out there: a wall of forest, dunes, snowdrifts, or crust on the lava.
  if (T.id === 'meadow') {
    for (let gy = bounds.y - 40; gy < bounds.y + bounds.h + 60; gy += 44) for (let gx = bounds.x - 40; gx < bounds.x + bounds.w + 40; gx += 46) {
      const x = gx + (rng() - 0.5) * 30, y = gy + (rng() - 0.5) * 26, o = outside(x, y);
      const min = y > H - 20 ? 118 : 26;
      if (o < min - 30 || o > 300) continue;
      if (o < min) { if (rng() < 0.55) L.edgeItems.push(edgeItem('bush', Math.floor(rng() * 6), x, y)); continue; }
      L.edgeItems.push(edgeItem('oak', Math.floor(rng() * 4), x, y));
    }
  } else if (T.id === 'desert') {
    // A sea of sand: dunes dropped at random, none on top of another.
    const dunes = [];
    for (let n = 0; n < 6000; n++) {
      const x = bounds.x - 60 + rng() * (bounds.w + 120), y = bounds.y - 20 + rng() * (bounds.h + 80), o = outside(x, y);
      if (o < (y > H ? 64 : 34) || o > 250) continue;
      if (dunes.some((q) => Math.abs(q.x - x) < 230 && Math.abs(q.y - y) < 58)) continue;
      dunes.push({ x, y });
      L.edgeItems.push({ ...edgeItem('dune', Math.floor(rng() * 4), x, y), flip: rng() < 0.5 });
    }
  } else if (T.id === 'snow') {
    for (let gy = bounds.y - 30; gy < bounds.y + bounds.h + 60; gy += 46) for (let gx = bounds.x - 40; gx < bounds.x + bounds.w + 40; gx += 64) {
      const x = gx + (rng() - 0.5) * 40, y = gy + (rng() - 0.5) * 24, o = outside(x, y);
      const min = y > H - 20 ? 80 : 18;
      if (o < min || o > 300) continue;
      const tree = o > min + 40 && o < 176 && rng() < 0.45;
      L.edgeItems.push(tree ? edgeItem('pine', Math.floor(rng() * 6), x, y) : edgeItem('drift', Math.floor(rng() * 4), x, y));
    }
  } else if (T.id === 'volcano') {
    for (let n = 0; n < (W + H) / 70; n++) {
      const side = Math.floor(rng() * 4), t = rng(), d = 90 + rng() * 90;
      const x = side === 0 ? t * W : side === 1 ? W + d : side === 2 ? t * W : -d;
      const y = side === 0 ? -d : side === 1 ? t * H : side === 2 ? H + d : t * H;
      const r = 18 + rng() * 26;
      L.edgeItems.push({ ...box(x, y, r * 1.35 + 4, r * 0.85 + 4), x, y, kind: 'crust', r, seed: n });
    }
    for (let s = 0; s < 2 * (W + H); s += 240) {
      let x, y;
      if (s < W) { x = s; y = -130; } else if (s < W + H) { x = W + 130; y = s - W; } else if (s < 2 * W + H) { x = 2 * W + H - s; y = H + 130; } else { x = -130; y = 2 * (W + H) - s; }
      glows.push({ x, y, r: 170, a: 0.35, sp: 0.7 + rng() * 0.6, ph: rng() * TAU });
    }
  }
  L.edgeItems.sort((a, b) => a.y - b.y);

  // ---- painting ---------------------------------------------------------------------------------
  let pathsReady = false, roadPath, rutPath, edgePaths, fadePaths, lavaPath;
  function makePaths() {
    if (pathsReady) return;
    pathsReady = true;
    roadPath = new Path2D();
    for (const pts of roadPaths) { roadPath.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) roadPath.lineTo(pts[i].x, pts[i].y); }
    rutPath = new Path2D();
    for (const pts of ruts) { rutPath.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) rutPath.lineTo(pts[i][0], pts[i][1]); }
    const around = (pts) => {
      const p = new Path2D();
      p.rect(bounds.x - 200, bounds.y - 200, cols * TILE + 400, rows * TILE + 400);
      p.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
      p.closePath();
      return p;
    };
    edgePaths = edgeRings.map((r) => ({ path: around(r.pts), color: r.color }));
    fadePaths = fadeRings.map((r) => ({ path: around(r.pts), color: r.color }));
    lavaPath = new Path2D();
    for (const pts of lavaLines) { lavaPath.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) lavaPath.lineTo(pts[i][0], pts[i][1]); lavaPath.closePath(); }
  }

  let stampSprites = null;
  function prepareSprites() {
    if (stampSprites) return;
    stampSprites = {};
    for (const [name, [w, h, draw]] of Object.entries(STAMPS)) stampSprites[name] = stamp(`${T.id}:stamp:${name}`, w, h, draw);
    // The edge pictures, drawn now so painting a tile never has to stop for one.
    for (const it of L.edgeItems) edgeSprite(it);
  }

  function edgeSprite(it) {
    if (it.kind === 'oak') return sprite(`${T.id}:edgeoak:${it.v}`, KINDS.oak.dims(it.v).w, KINDS.oak.dims(it.v).h, (c) => KINDS.oak.draw(c, it.v, T, { leaf: [shade(T.leaf, -0.12), shade(T.leaf2, -0.2), shade(T.leaf, -0.25), shade(T.leaf2, -0.08)][it.v % 4], plain: true }), undefined, undefined, 1);
    if (it.kind === 'bush') return sprite(`${T.id}:edgebush:${it.v}`, KINDS.bush.dims(it.v).w, KINDS.bush.dims(it.v).h, (c) => KINDS.bush.draw(c, it.v, T, { leaf: shade(T.bush, -0.08), plain: true }), undefined, undefined, 1);
    if (it.kind === 'pine') return sprite(`${T.id}:edgepine:${it.v}`, KINDS.pine.dims(it.v).w, KINDS.pine.dims(it.v).h, (c) => KINDS.pine.draw(c, it.v, T), undefined, undefined, 1);
    if (it.kind === 'dune') return sprite(`${T.id}:dune:${it.v}`, 340, 72, (c) => drawDune(c, it.v, T), undefined, undefined, 1);
    if (it.kind === 'drift') return sprite(`${T.id}:drift:${it.v}`, 180, 80, (c) => drawDrift(c, it.v, T), undefined, undefined, 1);
    return null;
  }

  function fillEllipse(ctx, x, y, rx, ry, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
  }

  const PAINT = {
    patches(ctx, it) {
      if (it.crisp) {
        ctx.fillStyle = alpha(it.color, it.a * 0.8);
        ctx.beginPath();
        blobPath(ctx, it.x, it.y, it.r * 0.7, it.r * 0.48, 8, 0.18, Math.floor(it.x + it.y));
        ctx.fill();
        return;
      }
      const g = ctx.createRadialGradient(it.x, it.y, 0, it.x, it.y, it.r);
      g.addColorStop(0, alpha(it.color, it.a));
      g.addColorStop(0.55, alpha(it.color, it.a * 0.7));
      g.addColorStop(1, alpha(it.color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(it.x, it.y, it.r, 0, TAU);
      ctx.fill();
    },
    zones(ctx, { z }) {
      const g = ctx.createRadialGradient(z.x, z.y, z.r * 0.3, z.x, z.y, z.r + 4);
      g.addColorStop(0, alpha(T.zone, 0.72));
      g.addColorStop(0.86, alpha(T.zone, 0.6));
      g.addColorStop(1, alpha(T.zone, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r + 4, 0, TAU);
      ctx.fill();
    },
    yards(ctx, { k }) {
      fillEllipse(ctx, k.x, k.y + 6, 140, 104, alpha(T.roadShadow, 0.16));
      fillEllipse(ctx, k.x, k.y + 6, 134, 98, T.roadEdge);
      fillEllipse(ctx, k.x, k.y + 6, 129, 93, T.road);
      fillEllipse(ctx, k.x, k.y + 10, 92, 62, alpha(T.roadLight, 0.55));
      // Flagstones, laid round the keep.
      ctx.strokeStyle = alpha(T.rut, 0.7);
      ctx.lineWidth = 2;
      for (const s of [0.55, 0.8]) { ctx.beginPath(); ctx.ellipse(k.x, k.y + 6, 129 * s, 93 * s, 0, 0, TAU); ctx.stroke(); }
      for (let a = 0.2; a < TAU; a += 0.52) {
        ctx.beginPath();
        ctx.moveTo(k.x + Math.cos(a) * 129 * 0.55, k.y + 6 + Math.sin(a) * 93 * 0.55);
        ctx.lineTo(k.x + Math.cos(a + 0.12) * 129 * 0.8, k.y + 6 + Math.sin(a + 0.12) * 93 * 0.8);
        ctx.moveTo(k.x + Math.cos(a + 0.26) * 129 * 0.8, k.y + 6 + Math.sin(a + 0.26) * 93 * 0.8);
        ctx.lineTo(k.x + Math.cos(a + 0.3) * 127, k.y + 6 + Math.sin(a + 0.3) * 91);
        ctx.stroke();
      }
    },
    grounds(ctx, it) {
      const { f } = it, ry = f.ry || f.rx;
      if (it.kind === 'shade') {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.scale(1, ry / f.rx);
        const g = ctx.createRadialGradient(0, 0, f.rx * 0.2, 0, 0, f.rx * 1.2);
        g.addColorStop(0, alpha(shade(T.dark, -0.12), 0.75));
        g.addColorStop(0.7, alpha(T.dark, 0.5));
        g.addColorStop(1, alpha(T.dark, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(0, 0, f.rx * 1.2, 0, TAU); ctx.fill();
        ctx.restore();
        return;
      }
      // Trodden, rocky, or scorched ground under an outcrop or a landmark.
      const tone = it.kind === 'volcano' || it.kind === 'marshmallow' ? shade(T.dark, -0.25) : it.kind === 'gravel' ? (T.id === 'volcano' ? T.light : shade(T.dark, -0.04)) : T.light;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(1, ry / f.rx);
      const g = ctx.createRadialGradient(0, 0, f.rx * 0.3, 0, 0, f.rx * 1.15);
      g.addColorStop(0, alpha(tone, 0.8));
      g.addColorStop(0.75, alpha(tone, 0.55));
      g.addColorStop(1, alpha(tone, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, f.rx * 1.15, 0, TAU); ctx.fill();
      ctx.restore();
    },
    flats(ctx, it) {
      const s = stampSprites[it.name];
      if (s) ctx.drawImage(s.img, it.x - s.ax, it.y - s.ay);
    },
    strokes(ctx, it) {
      if (it.kind === 'ripple') {
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.rotate(it.ang);
        ctx.lineCap = 'round';
        ctx.lineWidth = 2;
        ctx.strokeStyle = alpha(shade(T.dark, -0.12), 0.55);
        ctx.beginPath(); ctx.moveTo(-it.len / 2, 0); ctx.quadraticCurveTo(0, -it.bow, it.len / 2, 0); ctx.stroke();
        ctx.strokeStyle = alpha(T.light, 0.9);
        ctx.beginPath(); ctx.moveTo(-it.len / 2 + 3, -2.5); ctx.quadraticCurveTo(0, -it.bow - 2.5, it.len / 2 - 3, -2.5); ctx.stroke();
        ctx.restore();
        return;
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const trace = () => { ctx.beginPath(); ctx.moveTo(it.pts[0][0], it.pts[0][1]); for (let i = 1; i < it.pts.length; i++) ctx.lineTo(it.pts[i][0], it.pts[i][1]); };
      trace(); ctx.strokeStyle = '#2a1f1c'; ctx.lineWidth = 5; ctx.stroke();
      if (it.hot) { trace(); ctx.strokeStyle = '#e8541a'; ctx.lineWidth = 2.2; ctx.stroke(); trace(); ctx.strokeStyle = '#ffc04a'; ctx.lineWidth = 0.8; ctx.stroke(); }
      else { trace(); ctx.strokeStyle = '#3a2d29'; ctx.lineWidth = 2; ctx.stroke(); }
    },
    shadows(ctx, it) {
      fillEllipse(ctx, it.x, it.y, it.rx * 1.15, it.ry * 1.2, alpha(T.shadow, 0.1));
      fillEllipse(ctx, it.x, it.y, it.rx, it.ry, alpha(T.shadow, 0.18));
    },
    pools(ctx, it) { paintPool(ctx, it, T); },
    edgeItems(ctx, it) {
      if (it.kind === 'crust') {
        ctx.fillStyle = '#3a2a26';
        ctx.beginPath(); blobPath(ctx, it.x, it.y, it.r, it.r * 0.6, 7, 0.25, it.seed); ctx.fill();
        ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#4d3a35';
        ctx.beginPath(); blobPath(ctx, it.x - it.r * 0.2, it.y - it.r * 0.15, it.r * 0.5, it.r * 0.3, 6, 0.2, it.seed + 3); ctx.fill();
        return;
      }
      const s = edgeSprite(it);
      if (!s) return;
      if (it.flip) {
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.scale(-1, 1);
        ctx.drawImage(s.img, -s.ax, -s.ay, s.w, s.h);
        ctx.restore();
      } else ctx.drawImage(s.img, it.x - s.ax, it.y - s.ay, s.w, s.h);
    },
    roadBits(ctx, it) {
      ctx.save();
      ctx.translate(it.x, it.y);
      ctx.rotate(it.ang);
      ctx.scale(it.s, it.s);
      if (T.id === 'volcano') {
        // A flagstone.
        ctx.fillStyle = it.r < 0.5 ? T.roadLight : shade(T.road, -0.06);
        ctx.strokeStyle = T.rut;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); roundPath(ctx, [[-9, -7], [8, -8], [10, 5], [-7, 8]], 3); ctx.fill(); ctx.stroke();
      } else if (T.id === 'snow') {
        // Somebody walked this way.
        ctx.fillStyle = alpha(T.roadEdge, 0.45);
        ctx.beginPath(); ctx.ellipse(-3, -4, 2.2, 3.6, 0, 0, TAU); ctx.ellipse(3, 4, 2.2, 3.6, 0, 0, TAU); ctx.fill();
      } else {
        ctx.fillStyle = shade(T.roadEdge, 0.2);
        ctx.beginPath(); ctx.ellipse(0.6, 1, 3.6, 2.6, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = it.r < 0.5 ? shade(T.road, 0.25) : shade(T.roadEdge, 0.45);
        ctx.beginPath(); ctx.ellipse(0, 0, 3.4, 2.4, 0, 0, TAU); ctx.fill();
      }
      ctx.restore();
    },
    banks(ctx, it) {
      const along = it.ang + Math.PI / 2;
      if (T.id === 'snow') {
        ctx.fillStyle = alpha(T.shadow, 0.26);
        ctx.beginPath(); ctx.ellipse(it.x + 2, it.y + 3, it.r * it.stretch, it.r * 0.72, along, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.ellipse(it.x, it.y, it.r * it.stretch, it.r * 0.62, along, 0, TAU); ctx.fill();
        return;
      }
      if (T.id === 'desert') {
        // Sand blown onto the road: the color of the ground, so the edge just goes soft.
        ctx.fillStyle = T.ground;
        ctx.beginPath(); ctx.ellipse(it.x, it.y, it.r * it.stretch, it.r * 0.55, along, 0, TAU); ctx.fill();
        return;
      }
      if (T.id === 'volcano') {
        ctx.fillStyle = T.dark;
        ctx.beginPath(); blobPath(ctx, it.x, it.y, it.r * 0.8, it.r * 0.6, 5, 0.3, it.seed); ctx.fill();
        return;
      }
      ctx.fillStyle = T.id === 'meadow' ? shade(T.ground, -0.03) : T.ground;
      ctx.beginPath(); ctx.ellipse(it.x, it.y, it.r, it.r * 0.75, it.ang, 0, TAU); ctx.fill();
      if (T.id === 'meadow') {
        ctx.strokeStyle = T.tuft;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        const dx = Math.cos(it.ang), dy = Math.sin(it.ang);
        for (let k = -1; k <= 1; k++) {
          const bx = it.x + dy * k * 3, by = it.y - dx * k * 3;
          ctx.moveTo(bx, by); ctx.lineTo(bx - dx * 6 + k * 1.5, by - dy * 6 - 3);
        }
        ctx.stroke();
      }
    },
    plinths(ctx, { s }) { paintPlinth(ctx, s, T); },
  };

  function paintEdge(ctx) {
    for (const { path, color } of edgePaths) { ctx.fillStyle = color; ctx.fill(path, 'evenodd'); }
    if (EDGE.lava) {
      ctx.save();
      ctx.strokeStyle = alpha('#ffb347', 0.5);
      ctx.lineWidth = 3;
      ctx.setLineDash([90, 70, 30, 90]);
      ctx.stroke(lavaPath);
      ctx.strokeStyle = alpha('#9a2e10', 0.6);
      ctx.lineWidth = 3;
      ctx.setLineDash([30, 70]);
      ctx.lineDashOffset = 40;
      ctx.translate(0, 12);
      ctx.stroke(lavaPath);
      ctx.restore();
      // The lip of the cliff.
      ctx.save();
      ctx.strokeStyle = '#7a6660';
      ctx.lineWidth = 3;
      const p = new Path2D();
      const pts = edgeRings[0].pts;
      p.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
      p.closePath();
      ctx.stroke(p);
      ctx.restore();
    }
  }

  function paintRoads(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = alpha(T.roadShadow, 0.2);
    ctx.lineWidth = HW * 2 + 20;
    ctx.stroke(roadPath);
    ctx.strokeStyle = T.roadEdge;
    ctx.lineWidth = HW * 2 + 6;
    ctx.stroke(roadPath);
    ctx.strokeStyle = T.road;
    ctx.lineWidth = HW * 2 - 3;
    ctx.stroke(roadPath);
    ctx.strokeStyle = alpha(T.roadLight, 0.6);
    ctx.lineWidth = HW * 0.95;
    ctx.stroke(roadPath);
    ctx.strokeStyle = alpha(T.rut, T.id === 'snow' ? 0.55 : 0.5);
    ctx.lineWidth = T.id === 'snow' ? 3 : 5;
    ctx.setLineDash(T.id === 'snow' ? [] : [38, 14, 22, 12]);
    ctx.stroke(rutPath);
    ctx.restore();
  }

  // ---- tiles ------------------------------------------------------------------------------------
  const cols = Math.ceil(bounds.w / TILE), rows = Math.ceil(bounds.h / TILE);
  const tiles = new Array(cols * rows).fill(null);
  const tileBox = (i) => {
    const cx = i % cols, cy = Math.floor(i / cols);
    const x = bounds.x + cx * TILE - PAD, y = bounds.y + cy * TILE - PAD;
    return { x0: x, y0: y, x1: x + TILE + PAD * 2, y1: y + TILE + PAD * 2 };
  };
  // Sort every list's items into the tiles they touch, keeping their order.
  const ORDER = ['patches', 'zones', 'yards', 'grounds', 'flats', 'strokes', 'shadows', 'pools', 'EDGE', 'edgeItems', 'FADE', 'ROADS', 'roadBits', 'banks', 'plinths'];
  const buckets = [];
  for (let i = 0; i < tiles.length; i++) buckets.push({});
  for (const name of ORDER) {
    const list = L[name];
    if (!list) continue;
    for (const it of list) {
      const c0 = Math.max(0, Math.floor((it.x0 - bounds.x - PAD) / TILE)), c1 = Math.min(cols - 1, Math.floor((it.x1 - bounds.x + PAD) / TILE));
      const r0 = Math.max(0, Math.floor((it.y0 - bounds.y - PAD) / TILE)), r1 = Math.min(rows - 1, Math.floor((it.y1 - bounds.y + PAD) / TILE));
      for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
        const b = buckets[cy * cols + cx];
        (b[name] || (b[name] = [])).push(it);
      }
    }
  }

  let scratch = null, scratchCtx = null;
  const useBitmaps = typeof OffscreenCanvas !== 'undefined' && typeof OffscreenCanvas.prototype.transferToImageBitmap === 'function';

  function paintRegion(ctx, i) {
    const b = buckets[i], tb = tileBox(i);
    ctx.fillStyle = T.ground;
    ctx.fillRect(tb.x0, tb.y0, tb.x1 - tb.x0, tb.y1 - tb.y0);
    for (const name of ORDER) {
      if (name === 'EDGE') { if (tb.x0 < 60 || tb.y0 < 60 || tb.x1 > W - 60 || tb.y1 > H - 60) paintEdge(ctx); continue; }
      if (name === 'FADE') { if (tb.x0 < 0 || tb.y0 < 0 || tb.x1 > W || tb.y1 > H) for (const { path, color } of fadePaths) { ctx.fillStyle = color; ctx.fill(path, 'evenodd'); } continue; }
      if (name === 'ROADS') { paintRoads(ctx); continue; }
      const list = b[name];
      if (!list) continue;
      const fn = PAINT[name];
      for (const it of list) fn(ctx, it);
    }
  }

  function makeTile(i) {
    makePaths();
    prepareSprites();
    const size = TILE + PAD * 2;
    let canvas, ctx;
    if (useBitmaps) {
      if (!scratch) { scratch = new OffscreenCanvas(size, size); scratchCtx = scratch.getContext('2d'); }
      canvas = scratch; ctx = scratchCtx;
    } else {
      canvas = makeCanvas(size, size);
      ctx = canvas.getContext('2d');
    }
    const tb = tileBox(i);
    ctx.setTransform(1, 0, 0, 1, -tb.x0, -tb.y0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    artFrame(ctx);
    paintRegion(ctx, i);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    tiles[i] = useBitmaps ? canvas.transferToImageBitmap() : canvas;
    return tiles[i];
  }

  // ---- the public face --------------------------------------------------------------------------
  props.sort((a, b) => a.y - b.y);

  const terrain = {
    map, nav, theme: T, bounds, props, tileSize: TILE,
    get tilesMade() { return tiles.filter(Boolean).length; },
    tileCount: tiles.length,

    draw(ctx, rect) {
      const x0 = rect.x, y0 = rect.y, x1 = rect.x + rect.w, y1 = rect.y + rect.h;
      if (x0 < bounds.x || y0 < bounds.y || x1 > bounds.x + bounds.w || y1 > bounds.y + bounds.h) {
        ctx.fillStyle = T.edge;
        ctx.fillRect(x0, y0, rect.w, rect.h);
      }
      const c0 = Math.max(0, Math.floor((x0 - bounds.x) / TILE)), c1 = Math.min(cols - 1, Math.floor((x1 - bounds.x) / TILE));
      const r0 = Math.max(0, Math.floor((y0 - bounds.y) / TILE)), r1 = Math.min(rows - 1, Math.floor((y1 - bounds.y) / TILE));
      // One unit of overlap hides the seam that smoothing would leave between two blits.
      const o = 1;
      for (let cy = r0; cy <= r1; cy++) {
        for (let cx = c0; cx <= c1; cx++) {
          const i = cy * cols + cx;
          const img = tiles[i] || makeTile(i);
          ctx.drawImage(img, PAD - o, PAD - o, TILE + o * 2, TILE + o * 2, bounds.x + cx * TILE - o, bounds.y + cy * TILE - o, TILE + o * 2, TILE + o * 2);
        }
      }
    },

    drawGlow(ctx, rect, time = 0) {
      const x0 = rect.x, y0 = rect.y, x1 = rect.x + rect.w, y1 = rect.y + rect.h;
      if (glows.length) {
        const g = glowSprite('#ff8a2a');
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const it of glows) {
          if (it.x + it.r < x0 || it.x - it.r > x1 || it.y + it.r < y0 || it.y - it.r > y1) continue;
          ctx.globalAlpha = it.a * (0.6 + 0.4 * Math.sin(time * it.sp + it.ph));
          ctx.drawImage(g.img, it.x - it.r, it.y - it.r, it.r * 2, it.r * 2);
        }
        ctx.restore();
      }
      if (glints.length) {
        const s = sprite('glint', 24, 24, (c) => { sparkleAt(c, 0, 0, 10, '#ffffff'); }, 12, 12, 1);
        ctx.save();
        for (const it of glints) {
          if (it.x + it.r < x0 || it.x - it.r > x1 || it.y + it.r < y0 || it.y - it.r > y1) continue;
          const a = Math.sin(time * it.sp + it.ph);
          if (a <= 0.2) continue;
          ctx.globalAlpha = a * a * 0.9;
          ctx.drawImage(s.img, it.x - it.r, it.y - it.r, it.r * 2, it.r * 2);
        }
        ctx.restore();
      }
    },

    thumbnail(w, h) {
      const c = makeCanvas(w, h), g = c.getContext('2d');
      const s = Math.min(w / W, h / H), ox = (w - W * s) / 2, oy = (h - H * s) / 2;
      g.fillStyle = T.edge;
      g.fillRect(0, 0, w, h);
      g.setTransform(s, 0, 0, s, ox, oy);
      g.save();
      g.beginPath();
      g.rect(0, 0, W, H);
      g.clip();
      g.fillStyle = T.ground;
      g.fillRect(0, 0, W, H);
      for (const it of L.patches) if (!it.crisp) PAINT.patches(g, it);
      for (const it of L.zones) PAINT.zones(g, it);
      for (const it of L.grounds) if (it.kind === 'shade' || it.kind === 'gravel') PAINT.grounds(g, it);
      for (const it of L.pools) {
        const { f } = it;
        g.fillStyle = it.lava || T.id === 'volcano' ? T.lava : T.water;
        g.beginPath(); blobPath(g, f.x, f.y, f.rx * 0.9, (f.ry || f.rx) * 0.9, 9, 0.08, it.seed); g.fill();
      }
      // Tall things as dots of their own color, small ones smaller.
      for (const p of props) {
        const color = THUMB_DOT[p.kind] && (THUMB_DOT[p.kind][T.id] || THUMB_DOT[p.kind].any);
        if (!color) continue;
        g.fillStyle = color;
        const r = Math.max(p.w * 0.28, 1.2 / s);
        g.beginPath(); g.arc(p.x, p.y - p.h * 0.3, r, 0, TAU); g.fill();
      }
      g.lineCap = 'round';
      g.lineJoin = 'round';
      const road = new Path2D();
      for (const pts of roadPaths) { road.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) road.lineTo(pts[i].x, pts[i].y); }
      g.strokeStyle = T.roadEdge;
      g.lineWidth = Math.max(HW * 2 + 14, 3.4 / s);
      g.stroke(road);
      g.strokeStyle = T.road;
      g.lineWidth = Math.max(HW * 2, 2 / s);
      g.stroke(road);
      // The landmarks, as little pictures of themselves.
      for (const p of props) {
        if (!p.landmark) continue;
        const sp = p.warm && p.warm();
        if (!sp || !sp.img) continue;
        const k = Math.min(1.6, Math.max(1, 0.05 / s));
        g.imageSmoothingQuality = 'high';
        g.drawImage(sp.img, p.x - sp.ax * k, p.y - sp.ay * k, sp.w * k, sp.h * k);
      }
      g.strokeStyle = alpha(T.ring, 0.9);
      g.lineWidth = Math.max(12, 1.4 / s);
      for (const z of map.zones) { g.beginPath(); g.arc(z.x, z.y, z.r, 0, TAU); g.stroke(); }
      g.restore();
      g.setTransform(1, 0, 0, 1, 0, 0);
      c.view = { x: ox, y: oy, scale: s };
      return c;
    },

    warm(ms = Infinity) {
      const t0 = now();
      for (const p of props) if (p.warm) p.warm();
      for (let i = 0; i < tiles.length; i++) {
        if (tiles[i]) continue;
        makeTile(i);
        if (now() - t0 > ms) return tiles.every(Boolean);
      }
      return true;
    },

    dispose() {
      for (let i = 0; i < tiles.length; i++) {
        if (tiles[i] && typeof tiles[i].close === 'function') tiles[i].close();
        tiles[i] = null;
      }
    },
  };
  return terrain;
}

// -------------------------------------------------------------------------------------------------
// Painters that need no lists of their own
// -------------------------------------------------------------------------------------------------

function paintPlinth(ctx, s, T) {
  const x = s.x, y = s.y;
  const el = (cx, cy, rx, ry, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); ctx.fill(); };
  el(x + 3, y + 7, 48, 36, alpha(T.shadow, 0.2));
  el(x, y + 4, 44, 32, T.plinthDark);
  ctx.fillRect(x - 44, y - 2, 88, 6);
  el(x, y - 2, 44, 32, T.plinth);
  ctx.strokeStyle = alpha(T.plinthDark, 0.9);
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.ellipse(x, y - 2, 15, 11, 0, 0, TAU); ctx.stroke();
  for (let a = 0.3; a < TAU; a += TAU / 6) {
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * 15, y - 2 + Math.sin(a) * 11);
    ctx.lineTo(x + Math.cos(a) * 44, y - 2 + Math.sin(a) * 32);
    ctx.stroke();
  }
  ctx.strokeStyle = alpha(shade(T.plinth, 0.6), 0.9);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(x, y - 2, 40, 28, 0, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
  if (T.id === 'snow') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(x - 22, y - 18, 14, 6, -0.3, 0, TAU); ctx.ellipse(x + 26, y + 10, 10, 5, 0.4, 0, TAU); ctx.fill();
  }
  ctx.strokeStyle = alpha(T.plinthLine, 0.85);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(x, y - 2, 44, 32, 0, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x, y + 4, 44, 32, 0, 0, Math.PI); ctx.stroke();
}

function paintPool(ctx, it, T) {
  const { f, seed } = it, ry = f.ry || f.rx;
  const shape = (k, dy = 0) => { ctx.beginPath(); blobPath(ctx, f.x, f.y + dy, f.rx * k, ry * k, 10, 0.07, seed); };
  const lava = it.lava || T.id === 'volcano';
  if (lava) {
    shape(1.0); ctx.fillStyle = T.shore; ctx.fill();
    ctx.strokeStyle = T.waterLine; ctx.lineWidth = 3; ctx.stroke();
    shape(0.86); ctx.fillStyle = '#e8561a'; ctx.fill();
    shape(0.68, ry * 0.04); ctx.fillStyle = '#f9772a'; ctx.fill();
    shape(0.3, ry * 0.08); ctx.fillStyle = '#ffb840'; ctx.fill();
    shape(0.86); ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 3; ctx.stroke();
    // Crusty bits afloat, and a bubble or two.
    const R = rnd(seed);
    for (let i = 0; i < Math.max(2, Math.round(f.rx / 40)); i++) {
      const a = R() * TAU, d = 0.25 + R() * 0.5, x = f.x + Math.cos(a) * f.rx * d, y = f.y + Math.sin(a) * ry * d, r = 8 + R() * f.rx * 0.08;
      ctx.fillStyle = '#3a2a26';
      ctx.beginPath(); blobPath(ctx, x, y, r, r * 0.6, 6, 0.25, seed + i); ctx.fill();
      ctx.strokeStyle = '#ffd36a'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.strokeStyle = '#fff0a0';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = R() * TAU, d = R() * 0.55;
      ctx.beginPath(); ctx.arc(f.x + Math.cos(a) * f.rx * d, f.y + Math.sin(a) * ry * d, 3 + R() * 5, 0, TAU); ctx.stroke();
    }
    return;
  }
  const R = rnd(seed);
  if (T.id === 'desert') {
    shape(1.12); ctx.fillStyle = alpha(T.shore, 0.55); ctx.fill();
    shape(1.0); ctx.fillStyle = T.shore; ctx.fill();
  } else if (T.id === 'snow') {
    shape(1.06, 4); ctx.fillStyle = alpha(T.shadow, 0.25); ctx.fill();
    shape(1.0); ctx.fillStyle = '#ffffff'; ctx.fill();
  } else {
    shape(1.0); ctx.fillStyle = T.shore; ctx.fill();
    shape(1.0); ctx.strokeStyle = alpha(T.line, 0.4); ctx.lineWidth = 2; ctx.stroke();
  }
  shape(0.87); ctx.fillStyle = T.water; ctx.fill();
  ctx.save();
  shape(0.87); ctx.clip();
  shape(0.6, ry * 0.12); ctx.fillStyle = T.waterDeep; ctx.fill();
  // The bank's shadow on the water, along the top.
  shape(0.87, ry * 0.08); ctx.strokeStyle = alpha(T.waterDeep, 0.9); ctx.lineWidth = 10; ctx.stroke();
  if (T.id === 'snow') {
    // Ice: shine streaks and a few cracks.
    ctx.strokeStyle = alpha('#ffffff', 0.85);
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const x = f.x - f.rx * 0.4 + i * f.rx * 0.3, y = f.y - ry * 0.2 + i * ry * 0.1;
      ctx.lineWidth = 6 - i * 1.5;
      ctx.beginPath(); ctx.moveTo(x - 18, y + 14); ctx.lineTo(x + 18, y - 14); ctx.stroke();
    }
    ctx.strokeStyle = alpha('#7eaed0', 0.8);
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) {
      let x = f.x + (R() - 0.5) * f.rx, y = f.y + (R() - 0.5) * ry;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += (R() - 0.5) * 50; y += (R() - 0.5) * 30; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    // Skate marks: someone has been practising.
    ctx.strokeStyle = alpha('#ffffff', 0.6);
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(f.x + f.rx * 0.15, f.y + ry * 0.15, f.rx * 0.3, ry * 0.2, 0.3, 0.2, 5.6); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(f.x + f.rx * 0.18, f.y + ry * 0.12, f.rx * 0.26, ry * 0.18, 0.3, 0.6, 5.9); ctx.stroke();
  } else {
    // Ripples catch the light.
    ctx.strokeStyle = alpha(T.waterLight, 0.85);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const x = f.x + (R() - 0.5) * f.rx * 1.1, y = f.y + (R() - 0.5) * ry * 1.0, w = 10 + R() * 16;
      ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x, y - 4, x + w, y); ctx.stroke();
    }
  }
  ctx.restore();
  shape(0.87); ctx.strokeStyle = T.waterLine; ctx.lineWidth = 2.5; ctx.stroke();
  if (T.id === 'meadow') {
    // Lily pads, one with a frog on it, and reeds round the edge.
    for (let i = 0; i < 6; i++) {
      const a = R() * TAU, d = 0.35 + R() * 0.4, x = f.x + Math.cos(a) * f.rx * d, y = f.y + Math.sin(a) * ry * d, r = 9 + R() * 6;
      ctx.fillStyle = '#5aa63f';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.ellipse(x, y, r, r * 0.7, 0, 0.35, TAU - 0.1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = alpha('#2f5a1e', 0.7); ctx.lineWidth = 1.4; ctx.stroke();
      if (i === 0) {
        ctx.fillStyle = '#7bc152';
        ctx.beginPath(); ctx.ellipse(x - 1, y - 3, 6, 4.5, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x - 4, y - 7, 2, 0, TAU); ctx.arc(x + 2, y - 7, 2, 0, TAU); ctx.fill();
        ctx.fillStyle = OUTLINE; ctx.beginPath(); ctx.arc(x - 4, y - 7, 1, 0, TAU); ctx.arc(x + 2, y - 7, 1, 0, TAU); ctx.fill();
      } else if (i === 1) {
        flower(ctx, x + 2, y - 1, '#ffc2de', '#f2c230', 2.6);
      }
    }
    for (let i = 0; i < 5; i++) {
      const a = R() * TAU, x = f.x + Math.cos(a) * f.rx * 0.88, y = f.y + Math.sin(a) * ry * 0.88;
      reeds(ctx, x, y, R);
    }
    if (it.jetty) {
      // A little jetty, for the ducks to stand on when they have had enough of swimming.
      const jx = f.x - f.rx * 0.55, jy = f.y + ry * 0.5;
      ctx.save();
      ctx.translate(jx, jy);
      ctx.rotate(-0.5);
      ctx.fillStyle = '#6b4a2e';
      for (const px of [10, 60]) for (const py of [-14, 14]) { ctx.fillRect(px - 3, py - 2, 6, 10); }
      for (let k = 0; k < 7; k++) {
        ctx.fillStyle = k % 2 ? '#c4935a' : '#b9864e';
        ctx.fillRect(-6 + k * 11, -17, 10, 34);
        ctx.strokeStyle = alpha(OUTLINE, 0.7); ctx.lineWidth = 1.4;
        ctx.strokeRect(-6 + k * 11, -17, 10, 34);
      }
      ctx.restore();
    }
  } else if (T.id === 'desert') {
    for (let i = 0; i < 6; i++) {
      const a = R() * TAU, x = f.x + Math.cos(a) * f.rx * 0.92, y = f.y + Math.sin(a) * ry * 0.92;
      reeds(ctx, x, y, R, '#4d9838', '#7bc152');
    }
  } else if (T.id === 'snow') {
    // Snow heaped on the bank.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + R() * 0.4, x = f.x + Math.cos(a) * f.rx * 0.9, y = f.y + Math.sin(a) * ry * 0.9, r = 10 + R() * 12;
      ctx.fillStyle = alpha(T.shadow, 0.2);
      ctx.beginPath(); ctx.ellipse(x + 1, y + 3, r, r * 0.55, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.55, 0, 0, TAU); ctx.fill();
    }
  }
}

function reeds(ctx, x, y, R, stem = '#4d8f33', tip = '#7a4a2a') {
  ctx.lineCap = 'round';
  for (let k = 0; k < 4; k++) {
    const bx = x + (k - 1.5) * 4, h = 18 + R() * 12, lean = (R() - 0.5) * 6;
    ctx.strokeStyle = stem;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bx, y + 3); ctx.quadraticCurveTo(bx + lean * 0.3, y - h * 0.5, bx + lean, y - h); ctx.stroke();
    if (k % 2 === 0) {
      ctx.fillStyle = tip;
      ctx.beginPath(); ctx.ellipse(bx + lean, y - h - 3, 2.4, 5, lean * 0.03, 0, TAU); ctx.fill();
    }
  }
}

// A drift of sand piled against something, in the color of the ground, so it melts into it.
function sandMound(c, T, top) {
  const sand = T.ground;
  c.save();
  c.beginPath(); top(c); c.closePath();
  c.fillStyle = sand;
  c.fill();
  c.clip();
  // Light on the top of the drift, and a little shade where it meets the thing it buries.
  c.strokeStyle = shade(sand, 0.3);
  c.lineWidth = 10;
  c.beginPath(); top(c); c.stroke();
  c.restore();
  c.beginPath(); top(c);
  c.strokeStyle = alpha(shade(sand, -0.3), 0.7);
  c.lineWidth = even(c, 1.6);
  c.stroke();
}

// ---- edge pictures -------------------------------------------------------------------------------

// A dune: a sunny side with ripples, a crest that catches the light, and a shady side past it.
function drawDune(c, v, T) {
  const R = rnd(v * 83 + 5);
  const w = [96, 150, 120, 140][v % 4], h = [24, 40, 30, 34][v % 4], sand = T.edge;
  const peak = w * (0.08 + R() * 0.16);
  const body = (p) => {
    p.moveTo(-w, 8);
    p.bezierCurveTo(-w * 0.55, -h * 0.1, -w * 0.2, -h, peak, -h);
    p.bezierCurveTo(peak + w * 0.3, -h, w * 0.75, -h * 0.15, w, 8);
    p.closePath();
  };
  const slipCurve = (p) => p.bezierCurveTo(peak + w * 0.12, -h * 0.55, peak + w * 0.24, -h * 0.2, w * 0.48, 8);
  const slip = (p) => { p.moveTo(peak, -h); slipCurve(p); };
  c.fillStyle = shade(sand, 0.2);
  c.beginPath(); body(c); c.fill();
  c.save();
  c.beginPath(); body(c); c.clip();
  c.fillStyle = shade(sand, -0.1);
  c.beginPath(); slip(c); c.lineTo(w + 10, 10); c.lineTo(w + 10, -h - 10); c.lineTo(peak, -h - 10); c.closePath(); c.fill();
  c.strokeStyle = alpha(shade(sand, -0.14), 0.45);
  c.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) {
    const x = -w * 0.62 + i * w * 0.17, y = -h * (0.18 + i * 0.13);
    c.beginPath(); c.moveTo(x - 14, y + 3); c.quadraticCurveTo(x, y - 4, x + 16, y + 2); c.stroke();
  }
  c.restore();
  c.strokeStyle = alpha(shade(sand, -0.3), 0.45);
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(-w, 8);
  c.bezierCurveTo(-w * 0.55, -h * 0.1, -w * 0.2, -h, peak, -h);
  c.bezierCurveTo(peak + w * 0.3, -h, w * 0.75, -h * 0.15, w, 8);
  c.stroke();
  c.strokeStyle = alpha(shade(sand, 0.45), 0.8);
  c.lineWidth = 2.2;
  c.beginPath(); c.moveTo(-w * 0.32, -h * 0.74); c.bezierCurveTo(-w * 0.1, -h * 0.97, peak - 12, -h, peak, -h); slipCurve(c); c.stroke();
}

function drawDrift(c, v, T) {
  const w = 70 + v * 8, h = 26 + (v % 3) * 8;
  const list = [[-w * 0.5, -h * 0.35, h * 0.7], [0, -h * 0.55, h * 0.9], [w * 0.45, -h * 0.3, h * 0.65], [-w * 0.15, -h * 0.2, h * 0.8], [w * 0.2, -h * 0.25, h * 0.8]];
  solid(c, (p) => { balls(list)(p); p.rect(-w * 0.72, -h * 0.3, w * 1.4, h * 0.3 + 4); }, T.snow, { shade: T.snowShade, sd: h * 0.35, ld: 3, line: '#a9bdd4', lw: 2 });
}
