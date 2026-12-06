// Draws the world into each player's window: the ground, the zones, the spots for sale, the roads
// a party might take, the storms and the stink clouds, everybody standing in the right order,
// the things in the air, the mess, and the little signs over heads that say who is who.
//
//   import { createRenderer, layoutViews } from './gfx/renderer.js';
//   const renderer = createRenderer(canvas);
//   renderer.resize();                         // match the canvas to its CSS size (pixel ratio capped at 2)
//   renderer.setGame(game, { seed });          // new terrain, minimap, and effects. Warms the sprites in play.
//   renderer.warm(ms)                          // optional, once a frame: true when the ground is all painted
//   renderer.addEvents(events);                // game events become puffs, planks, and words
//   renderer.begin(time, dt);                  // clear, and move the effects along
//   renderer.drawWorld(view, game, views?);    // one window. views (optional) shows the other humans' cursors.
//   renderer.drawOverview(rect, game, views);  // the whole map, for the spare quarter of a 3-player screen
//   renderer.end();
//   renderer.say(unitId, text, seconds)        // a speech bubble
//   renderer.ctx, renderer.terrain, renderer.minimap, renderer.fx, renderer.stats
//
//   layoutViews(count, width, height)          // { rects, overview }. A thin gap between windows is the divider.
//
// What drawWorld draws, in order, clipped to view.rect:
//   the ground and its glow; zone rings and capture arcs; scorch marks and cracks; build spots
//   (a For Sale sign, or a glow and a ghost when a building card is armed); route lines, and the
//   roads this player's parties are marching; areas; ground shadows and owner rings; props,
//   buildings, and units sorted by y (units standing behind a building are drawn again over it,
//   see-through); projectiles; puffs and sparks. Then, in screen pixels so they stay readable at
//   any zoom: zone names, party pennants, health bars (a building going up gets a progress bar),
//   status marks, order flags, floating words and speech bubbles, a sign on the edge for each
//   party out of sight, alerts, other humans' cursors, and the action ring at this player's
//   cursor. Signs that must be seen keep clear of the HUD (see safeArea).
//
// Speed: everything is culled to the window, only what is visible is sorted, and every small
// picture is drawn once and blitted after that. Nothing here throws because of odd game state:
// each layer is fenced, and a broken one is reported once and skipped.

import { drawUnit, drawBuilding, animPhase, unitTop, buildingTop, unitBox, buildingBox, warmUp } from './sprites.js';
import { createTerrain, THEMES } from './terrain.js';
import { createFx, sprite, blit, PICS, goblinPicture } from './fx.js';
import { createMinimap } from './minimap.js';
import { PLAYER_COLORS, PARTIES, RULES } from '../sim/config.js';
import {
  OUTLINE, TAU, artFrame, paint, star, rrect, ellipse, circle, limb, line, flag, shade, alpha, glow,
  rpoly, soft, sparkle, blobPath, clamp, hash,
} from './draw.js';

const SERIF = 'Georgia, "Iowan Old Style", "Palatino Linotype", "Times New Roman", serif';
const OFF_BLACK = '#343231';
const OFF_WHITE = '#faf9f6';
export const DIVIDER = 4;   // CSS px between windows

const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const NEUTRAL = { main: '#a39b90', dark: '#6f685f', light: '#d8d2c8' };
const colorAt = (i) => (Number.isInteger(i) && i >= 0 ? PLAYER_COLORS[i % PLAYER_COLORS.length] : NEUTRAL);
// How strongly a zone is shaded in its owner's color, by theme. Pale snow takes a color easily;
// dark volcano rock needs more of it to show.
const ZONE_FILL = { meadow: 0.17, desert: 0.17, snow: 0.16, volcano: 0.24 };
// The bar over a building that is going up: sawdust and fresh planks, not health.
const BUILD_TINT = { main: '#e0b25a', light: '#fff1c9' };

// The part of a window the HUD does not cover, in CSS px: { x0, y0, x1, y1 }. Signs that must be
// seen (trouble, and where your parties went) are kept inside it. The HUD may say what it leaves
// clear in either of two ways, and this takes the first it finds:
//   view.safe = { top, right, bottom, left }   insets from the window's edges, or
//   view.clear = { x, y, w, h }                the band of world between the HUD's top and bottom
//                                              (hud.layout().clear), relative to the window.
// Without either, it guesses from the HUD's own sizes. The minimap hangs lower than the top bar,
// so the box has a notch in its top right corner: { x, y }, the minimap's lower left corner. With
// toasts: true and nothing from the HUD, it also keeps clear of toasts under the top bar; they
// come and go, so only trouble steps round them.
export function safeArea(view, g, rect, { toasts = false } = {}) {
  const sv = view && view.safe, cv = view && view.clear;
  const s = clamp(Math.min(rect.w / 960, rect.h / 540), 0.62, 1.25);
  const m = 10 * s;
  const W = g && g.map && g.map.width > 0 ? g.map.width : 1, H = g && g.map && g.map.height > 0 ? g.map.height : 1;
  const mk = Math.min((176 * s) / W, (150 * s) / H);
  const notch = { x: rect.x + rect.w - m - W * mk - 6 * s, y: rect.y + m + H * mk + 6 * s };
  let ins = null;
  if (sv && [sv.top, sv.right, sv.bottom, sv.left].every(Number.isFinite)) ins = { ...sv };
  else if (cv && [cv.x, cv.y, cv.w, cv.h].every(Number.isFinite) && cv.w > 0 && cv.h > 0) {
    ins = { top: cv.y, right: rect.w - cv.x - cv.w, bottom: rect.h - cv.y - cv.h, left: cv.x };
    // News hangs in a column under the money box, inside the clear band (src/ui/hud.js
    // drawToasts): two at most in a compact window, three in a full one, below the couch tag if
    // there is one. Trouble steps below it while it shows.
    if (toasts && view && Array.isArray(view.toasts) && !view.picker) {
      const compact = 268 * s > 0.32 * rect.h;
      const n = Math.min(compact ? 2 : 3, view.toasts.filter((t) => t && t.kind !== 'no').length);
      const p = g && Number.isInteger(view.player) ? g.players[view.player] : null;
      if (n) ins.top = Math.max(ins.top, m + (compact ? 44 : 68) * s + (p && p.exiled ? 30 * s : 0) + n * 28 * s);
    }
  } else {
    // The HUD's layout (src/ui/hud.js): a short window gets one row at the top and one strip at
    // the bottom; a tall one gets the top bar, and the panel and party badges over the hint line.
    const compact = 268 * s > 0.32 * rect.h;
    ins = compact
      ? { top: m + 44 * s, right: 0, bottom: m + 30 * s + 5 * s + 66 * s + 4 * s, left: 0 }
      : { top: m + 64 * s + 8 * s, right: 0, bottom: m + 32 * s + 6 * s + 146 * s + 8 * s, left: 0 };
    const n = toasts && view && Array.isArray(view.toasts) ? Math.min(3, view.toasts.length) : 0;
    if (n) ins.top = Math.max(ins.top, m + (compact ? 44 : 72) * s + n * 28 * s + 4 * s);
  }
  let x0 = rect.x + Math.max(0, ins.left), x1 = rect.x + rect.w - Math.max(0, ins.right);
  let y0 = rect.y + Math.max(0, ins.top), y1 = rect.y + rect.h - Math.max(0, ins.bottom);
  // A window too small for its HUD still gets a strip in the middle.
  if (x1 - x0 < 60) { const c = (x0 + x1) / 2; x0 = Math.max(rect.x, c - 30); x1 = Math.min(rect.x + rect.w, c + 30); }
  if (y1 - y0 < 50) { const c = clamp((y0 + y1) / 2, rect.y + 25, rect.y + rect.h - 25); y0 = c - 25; y1 = c + 25; }
  // HUD insets that already reach under the minimap need no notch.
  if (notch.y <= y0 || notch.x >= x1) return { x0, y0, x1, y1, notch: null };
  notch.y = Math.min(notch.y, y1 - 30);
  return { x0, y0, x1, y1, notch };
}

// Is (x, y) in the box, and not in its notch?
function inBox(box, x, y, m = 0) {
  if (x < box.x0 + m || x > box.x1 - m || y < box.y0 + m || y > box.y1 - m) return false;
  return !(box.notch && x > box.notch.x - m && y < box.notch.y + m);
}

// Where a sign pointing at (tx, ty) sits on the edge of a box { x0, y0, x1, y1, notch }, m inside
// it: { x, y, ang }, where ang points from the box's middle toward the target.
function edgePoint(box, tx, ty, m) {
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const dx = tx - cx, dy = ty - cy;
  const hw = Math.max(2, (box.x1 - box.x0) / 2 - m), hh = Math.max(2, (box.y1 - box.y0) / 2 - m);
  const t = Math.min(hw / Math.max(1e-6, Math.abs(dx)), hh / Math.max(1e-6, Math.abs(dy)));
  let x = cx + dx * t, y = cy + dy * t;
  // Under the minimap: slide down the line toward the middle until it is clear of it.
  const n = box.notch;
  if (n && x > n.x - m && y < n.y + m) {
    const ny = n.y + m;
    const k = Math.abs(dy) > 1e-6 ? (ny - cy) / dy : 0;
    if (dy < 0 && k > 0 && k < t && cx + dx * k > n.x - m) { x = cx + dx * k; y = ny; }
    else { const kx = Math.abs(dx) > 1e-6 ? (n.x - m - cx) / dx : 0; if (kx > 0 && kx < t) { x = cx + dx * kx; y = cy + dy * kx; } }
  }
  return { x, y, ang: Math.atan2(dy, dx) };
}

// -------------------------------------------------------------------------------------------------
// Windows on one screen
// -------------------------------------------------------------------------------------------------

// 1: the whole screen. 2: side by side. 3: a 2x2 grid, with the overview in the fourth quarter.
// 4: a 2x2 grid. A thin gap is left between windows; begin() paints it off-black.
export function layoutViews(count, width, height) {
  const W = Math.max(0, Math.floor(Number(width) || 0)), H = Math.max(0, Math.floor(Number(height) || 0));
  const n = Math.max(1, Math.min(4, Math.floor(Number(count)) || 1));
  const g = DIVIDER / 2;
  const hw = Math.floor(W / 2), hh = Math.floor(H / 2);
  const R = (x, y, w, h) => ({ x, y, w: Math.max(0, w), h: Math.max(0, h) });
  if (n === 1) return { rects: [R(0, 0, W, H)], overview: null };
  if (n === 2) return { rects: [R(0, 0, hw - g, H), R(hw + g, 0, W - hw - g, H)], overview: null };
  const q = [
    R(0, 0, hw - g, hh - g), R(hw + g, 0, W - hw - g, hh - g),
    R(0, hh + g, hw - g, H - hh - g), R(hw + g, hh + g, W - hw - g, H - hh - g),
  ];
  if (n === 3) return { rects: q.slice(0, 3), overview: q[3] };
  return { rects: q, overview: null };
}

// -------------------------------------------------------------------------------------------------
// Little pictures. All drawn once with the kit, then blitted. World ones are in world units;
// screen ones are in CSS px.
// -------------------------------------------------------------------------------------------------

const FOOT_SIZES = [10, 13, 16, 20];
const footBucket = (r) => (r <= 11 ? 0 : r <= 14 ? 1 : r <= 17 ? 2 : 3);

// A soft shadow and a ring in the owner's color, for the ground under a unit. The dark edge
// under the ring keeps it readable on snow, and the bright middle keeps it readable on the
// volcano's dark rock.
function footDisc(ci, b) {
  const r = FOOT_SIZES[b], c = colorAt(ci);
  const rx = r * 1.3 + 4, ry = rx * 0.42;
  const w = rx * 2 + 12, h = ry * 2 + 12;
  return sprite(`foot|${ci}|${b}`, w, h, w / 2, h / 2, (g) => {
    g.fillStyle = 'rgba(25,18,14,0.30)';
    g.beginPath(); g.ellipse(1.5, 1.5, rx * 0.95, ry * 1.0, 0, 0, TAU); g.fill();
    g.lineWidth = 4.6; g.strokeStyle = 'rgba(43,36,32,0.55)';
    g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.stroke();
    g.lineWidth = 2.8; g.strokeStyle = c.main;
    g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.stroke();
    g.lineWidth = 1; g.strokeStyle = alpha(c.light, 0.9);
    g.beginPath(); g.ellipse(0, -0.6, rx - 1.2, ry - 0.9, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  }, 2);
}

const softShadow = () => sprite('softshadow', 64, 32, 32, 16, (g) => {
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30);
  gr.addColorStop(0, 'rgba(25,18,14,0.42)');
  gr.addColorStop(0.7, 'rgba(25,18,14,0.22)');
  gr.addColorStop(1, 'rgba(25,18,14,0)');
  g.fillStyle = gr;
  g.save(); g.scale(1, 0.5); g.beginPath(); g.arc(0, 0, 30, 0, TAU); g.fill(); g.restore();
}, 2);

// A wooden For Sale sign on the plinth. Once a spot has lost a building, it says so.
function saleSign(again) {
  return sprite(`sale|${again ? 1 : 0}`, 60, 54, 30, 46, (g) => {
    limb(g, [[0, 4], [0, -22]], 3.2, '#9a6a3e');
    const top = again ? -44 : -39, hgt = again ? 26 : 20;
    rrect(g, -25, top, 50, hgt, 3, '#f6e7c6', { lw: 2 });
    g.fillStyle = '#7a5236';
    for (const x of [-21, 21]) { g.beginPath(); g.arc(x, top + 3.5, 0.9, 0, TAU); g.fill(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#b8432f';
    g.font = `bold 8px ${SERIF}`;
    g.fillText('FOR SALE', 0, top + 10.5, 42);
    if (again) { g.font = `italic bold 6.4px ${SERIF}`; g.fillStyle = '#5a4a3c'; g.fillText('AGAIN', 0, top + 19.5, 40); }
  });
}

const crossedSwords = () => sprite('swords', 40, 40, 20, 20, (g) => {
  for (const s of [-1, 1]) {
    g.save();
    g.rotate(s * 0.78);
    limb(g, [[0, 12], [0, -14]], 3.6, '#dfe5ea');
    rrect(g, -6, 6, 12, 3.2, 1.2, '#c9971c', { lw: 1.8 });
    limb(g, [[0, 9], [0, 15]], 2.6, '#7a5236');
    g.restore();
  }
});

// The flag at the head of a capture arc.
function smallFlag(ci) {
  const c = colorAt(ci);
  return sprite(`sflag|${ci}`, 30, 36, 6, 32, (g) => {
    limb(g, [[0, 2], [0, -28]], 2.4, '#8a5a34');
    flag(g, 1, -27, 18, 12, c.main, 0.15, { shape: 'pennant', dark: c.dark, light: c.light, lw: 2 });
  });
}

// Party pennants (screen px): a tiny pole, a flag in the party's color and shape, and its letter.
function pennant(pi, lit) {
  const P = PARTIES[pi] || PARTIES[0];
  return sprite(`pen|${pi}|${lit ? 1 : 0}`, 26, 26, 3, 23, (g) => {
    if (lit) { g.fillStyle = 'rgba(255,250,236,0.85)'; g.beginPath(); g.ellipse(9, -14, 11, 8, 0, 0, TAU); g.fill(); }
    limb(g, [[0, 1], [0, -20]], 1.8, '#5a4030', { lw: 1.6 });
    const fw = 15, fh = 11;
    if (P.shape === 'square') rrect(g, 1, -20, fw - 2, fh, 1.2, P.color, { lw: 1.6, light: false });
    else flag(g, 1, -20, fw, fh, P.color, 0.1, { shape: P.shape === 'swallowtail' ? 'swallowtail' : 'pennant', amp: 1, lw: 1.6 });
    g.fillStyle = P.id === 'Y' ? OUTLINE : '#ffffff';
    g.font = `bold 8px ${SERIF}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(P.name, P.shape === 'pennant' ? 5.6 : 6.6, -14.4);
  });
}

// The flag planted where an order was given (screen px).
function orderFlag(pi, ci) {
  const P = PARTIES[pi];
  const color = P ? P.color : colorAt(ci).main;
  const shape = P ? P.shape : 'banner';
  return sprite(`oflag|${pi}|${ci}`, 40, 46, 6, 40, (g) => {
    g.fillStyle = 'rgba(25,18,14,0.3)';
    g.beginPath(); g.ellipse(2, 1, 9, 3.5, 0, 0, TAU); g.fill();
    limb(g, [[0, 1], [0, -34]], 2.4, '#7a5236');
    circle(g, 0, -35, 2.2, '#f2c230', { lw: 1.4 });
    if (shape === 'square') rrect(g, 1, -33, 20, 14, 1.5, color, { lw: 2, light: false });
    else flag(g, 1, -33, 22, 15, color, 0.2, { shape: shape === 'swallowtail' ? 'swallowtail' : shape === 'pennant' ? 'pennant' : 'banner', lw: 2 });
    if (P) {
      g.fillStyle = P.id === 'Y' ? OUTLINE : '#ffffff';
      g.font = `bold 10px ${SERIF}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(P.name, 8.5, -25.5);
    }
  });
}

// Status marks (screen px).
const MARKS = {
  slow: () => sprite('m|slow', 18, 18, 9, 9, (g) => {
    for (let i = 0; i < 3; i++) {
      g.save(); g.rotate((i / 3) * Math.PI);
      line(g, [[0, -7.5], [0, 7.5]], '#2f5f86', 5, { raw: true });
      line(g, [[0, -7.5], [0, 7.5]], '#dff4ff', 2.6, { raw: true });
      g.restore();
    }
    circle(g, 0, 0, 2, '#ffffff', { lw: 1.2 });
  }),
  burn: () => sprite('m|burn', 18, 20, 9, 16, (g) => {
    paint(g, (c) => { c.moveTo(0, 2); c.bezierCurveTo(-7, 1, -6, -7, -1, -13); c.bezierCurveTo(0, -8, 4, -9, 3, -12); c.bezierCurveTo(8, -6, 7, 1, 0, 2); c.closePath(); }, '#ff8a2a', { lw: 1.6, shade: '#e25a1c' });
    paint(g, (c) => { c.moveTo(0, 0); c.bezierCurveTo(-3, -1, -3, -5, 0, -7); c.bezierCurveTo(3, -5, 3, -1, 0, 0); c.closePath(); }, '#ffe08a', { outline: false, light: false, shade: false });
  }),
  haste: () => sprite('m|haste', 18, 20, 9, 10, (g) => rpoly(g, [[2, -9], [-5, 1], [0, 1], [-2, 9], [6, -2], [1, -2], [3, -9]], 0.6, '#ffd84a', { lw: 1.6 })),
  weak: () => sprite('m|weak', 22, 20, 11, 9, (g) => {
    paint(g, (c) => blobPath(c, 0, -2, 8, 5, 6, 0.15, 4), '#aeb6c4', { lw: 1.6 });
    for (const x of [-3, 2]) paint(g, (c) => { c.moveTo(x, 3); c.quadraticCurveTo(x + 1.6, 6, x, 8); c.quadraticCurveTo(x - 1.6, 6, x, 3); c.closePath(); }, '#7fb3e8', { lw: 1.2, light: false, shade: false });
    line(g, [[-3.5, -3], [-1.5, -2.2]], OUTLINE, 1.1); line(g, [[1.5, -2.2], [3.5, -3]], OUTLINE, 1.1);
  }),
  mend: () => PICS.plus('#4fc35a'),
  cheer: () => PICS.note('#7a4bd1'),
  stun: () => PICS.star('#ffd84a'),
  roots: () => sprite('m|roots', 40, 20, 20, 12, (g) => {
    for (const s of [-1, 1]) {
      limb(g, [[s * 4, 6], [s * 10, 0], [s * 7, -6], [s * 12, -9]], 2.6, '#8a5a34', { smooth: true, lw: 1.6 });
      limb(g, [[s * 9, 6], [s * 16, 2], [s * 15, -3]], 2.2, '#7a4b2c', { smooth: true, lw: 1.6 });
    }
    soft(g, [[-12, -9], [-9, -13], [-6, -10]], '#6fb64a', { lw: 1.2 });
    soft(g, [[12, -9], [9, -13], [6, -10]], '#6fb64a', { lw: 1.2 });
  }),
};
const MARK_ORDER = ['stun', 'burn', 'slow', 'weak', 'haste', 'cheer', 'mend'];

const alertSign = () => sprite('alert', 30, 30, 15, 15, (g) => {
  circle(g, 0, 0, 11, '#e0453a', { lw: 2.4, shade: '#b53328' });
  g.fillStyle = '#ffffff';
  g.font = `bold 16px ${SERIF}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('!', 0, 1);
});

function cursorArrow(ci) {
  const c = colorAt(ci);
  const pts = [[0, 0], [0, 17], [4.5, 13], [8, 20], [11, 18.5], [7.5, 12], [13, 12]];
  return sprite(`cur|${ci}`, 26, 30, 5, 5, (g) => {
    // A pale halo first, so it stands out even in a crowd of its own color.
    g.save();
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts) g.lineTo(p[0], p[1]); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = 'rgba(255,250,236,0.95)'; g.stroke();
    g.restore();
    rpoly(g, pts, 1, c.main, { lw: 2.2, shade: c.dark, light: c.light });
  });
}

// Projectiles, pointing right (world units).
const PROJ = {
  arrow: () => sprite('p|arrow', 26, 10, 13, 5, (g) => {
    line(g, [[-10, 0], [8, 0]], OUTLINE, 3, { raw: true });
    line(g, [[-10, 0], [8, 0]], '#b07a45', 1.6, { raw: true });
    rpoly(g, [[7, -2.6], [12, 0], [7, 2.6]], 0.3, '#d5dbe0', { lw: 1.2, light: false });
    for (const s of [-1, 1]) rpoly(g, [[-11, 0], [-8, s * 3.2], [-5, s * 3.2], [-7, 0]], 0.3, '#faf9f6', { lw: 1.1, light: false, shade: false });
  }),
  bolt: () => sprite('p|bolt', 22, 10, 11, 5, (g) => {
    line(g, [[-8, 0], [6, 0]], OUTLINE, 4, { raw: true });
    line(g, [[-8, 0], [6, 0]], '#7a5236', 2.4, { raw: true });
    rpoly(g, [[5, -3], [10, 0], [5, 3]], 0.3, '#8f979f', { lw: 1.3, light: false });
    rpoly(g, [[-9, -2.6], [-5, -2.6], [-5, 2.6], [-9, 2.6]], 0.3, '#e0453a', { lw: 1.1, light: false, shade: false });
  }),
  rock: () => sprite('p|rock', 12, 12, 6, 6, (g) => paint(g, (c) => blobPath(c, 0, 0, 3.2, 2.9, 6, 0.15, 2), '#a39c93', { lw: 1.3, sd: 1 })),
  boulder: () => sprite('p|boulder', 24, 24, 12, 12, (g) => {
    paint(g, (c) => blobPath(c, 0, 0, 8, 7.2, 7, 0.14, 5), '#a39c93', { lw: 2 });
    line(g, [[-3, -1], [0, 1], [2, -2]], shade('#a39c93', -0.35), 1.1);
  }),
  cannonball: () => sprite('p|cannonball', 16, 16, 8, 8, (g) => { circle(g, 0, 0, 5.2, '#3c3a3e', { lw: 1.6, light: '#77737a' }); circle(g, -1.8, -1.8, 1.2, '#b9b5bd', { outline: false, light: false, shade: false }); }),
  note: () => PICS.note('#7a4bd1'),
  acorn: () => sprite('p|acorn', 14, 16, 7, 8, (g) => {
    ellipse(g, 0, 1.5, 3.8, 4.6, '#c98a3e', { lw: 1.4 });
    paint(g, (c) => { c.moveTo(-4.6, -0.8); c.quadraticCurveTo(0, -6.5, 4.6, -0.8); c.closePath(); }, '#7a5236', { lw: 1.4, light: false });
    limb(g, [[0, -4], [1, -6.5]], 1.2, '#7a5236', { lw: 1 });
  }),
  log: () => sprite('p|log', 30, 14, 15, 7, (g) => {
    rrect(g, -12, -4.5, 22, 9, 3, '#7c5537', { lw: 1.8 });
    ellipse(g, 10, 0, 3.2, 4.5, '#c08850', { lw: 1.6 });
    line(g, [[9, 0], [11, 0]], '#7c5537', 1);
  }),
  stink: () => sprite('p|stink', 20, 20, 10, 10, (g) => {
    circle(g, 0, 1, 5.5, '#b5d36a', { lw: 1.6, shade: '#8fae45' });
    for (const x of [-3, 2]) line(g, [[x, -4], [x - 1.5, -6.5], [x + 0.5, -8.5]], '#7b9a3a', 1.2, { smooth: true });
  }),
  fire: () => sprite('p|fire', 26, 16, 16, 8, (g) => {
    glow(g, 0, 0, 9, '#ff9a2a', 0.6);
    paint(g, (c) => { c.moveTo(4, 0); c.bezierCurveTo(4, -6, -6, -5, -14, -1); c.quadraticCurveTo(-8, 0, -14, 2); c.bezierCurveTo(-6, 5, 4, 6, 4, 0); c.closePath(); }, '#ff8a2a', { lw: 1.4, shade: '#e25a1c' });
    circle(g, 0.5, 0, 2.4, '#ffe08a', { outline: false, light: false, shade: false });
  }),
  ice: () => sprite('p|ice', 22, 12, 11, 6, (g) => {
    rpoly(g, [[-8, 0], [-2, -3.6], [9, 0], [-2, 3.6]], 0.4, '#bfe9ff', { lw: 1.4, line: '#2f5f86', shade: '#8cc6ea' });
    line(g, [[-5, 0], [6, 0]], '#ffffff', 1);
  }),
  spark: () => sprite('p|spark', 26, 14, 13, 7, (g) => {
    glow(g, 0, 0, 10, '#b78cff', 0.55);
    line(g, [[-10, 1], [-4, -3], [0, 2], [5, -2], [10, 0]], '#9b6bff', 3.4, { raw: true });
    line(g, [[-10, 1], [-4, -3], [0, 2], [5, -2], [10, 0]], '#ffffff', 1.4, { raw: true });
  }),
  pod: () => sprite('p|pod', 18, 18, 9, 9, (g) => {
    ellipse(g, 0, 1, 4.5, 5.6, '#b9c24a', { lw: 1.4, shade: '#7f8f2a' });
    line(g, [[0, -4], [0, 6]], '#6f7a22', 1);
    limb(g, [[0, -4.4], [1.5, -7], [3.5, -6.2]], 1.3, '#2f6e3a', { smooth: true, lw: 1 });
  }),
};
const SPINS = { rock: 1, boulder: 1, cannonball: 1, acorn: 1, log: 1, stink: 1, pod: 1, goblin: 1 };
const LOBBED = { rock: 1, cannonball: 1, acorn: 1, log: 1, stink: 1, pod: 1, goblin: 1, note: 1 };

const meteorRock = () => sprite('meteor', 90, 90, 30, 60, (g) => {
  for (let i = 0; i < 3; i++) {
    const w = 10 - i * 3;
    g.lineCap = 'round';
    g.strokeStyle = ['rgba(255,138,42,0.45)', 'rgba(255,201,74,0.7)', 'rgba(255,242,176,0.9)'][i];
    g.lineWidth = w * 2;
    g.beginPath(); g.moveTo(6, -6); g.lineTo(52, -52); g.stroke();
  }
  glow(g, 0, 0, 24, '#ff8a2a', 0.6);
  paint(g, (c) => blobPath(c, 0, 0, 13, 12, 8, 0.15, 9), '#5a4a44', { lw: 2.4, light: '#8a7a72' });
  line(g, [[-6, -2], [-1, 2], [4, -3]], '#ff9a2a', 2);
  line(g, [[-2, 6], [3, 4]], '#ff9a2a', 2);
});

const rootTuft = () => sprite('tuft', 50, 40, 25, 30, (g) => {
  g.fillStyle = 'rgba(58,40,26,0.45)';
  g.beginPath(); g.ellipse(0, 4, 13, 4, 0, 0, TAU); g.fill();
  for (const [x, s, h] of [[-9, -1, 18], [0, 1, 26], [9, 1, 16]]) {
    limb(g, [[x, 4], [x + s * 4, -h * 0.4], [x - s * 3, -h * 0.75], [x + s * 5, -h]], 3.6, '#8a5a34', { smooth: true, lw: 1.8 });
  }
  for (const [x, y, r, c] of [[-13, -12, -0.6, '#6fb64a'], [-6, -19, -0.2, '#8ed05c'], [7, -27, 0.4, '#5aa63f'], [14, -14, 0.8, '#6fb64a'], [3, -11, 0.2, '#8ed05c']]) {
    g.save(); g.translate(x, y); g.rotate(r);
    soft(g, [[-6, 0], [-2, -4], [5, -2], [6, 0], [2, 3], [-3, 2]], c, { lw: 1.4 });
    g.restore();
  }
});

const stinkLines = () => sprite('stinklines', 30, 30, 15, 26, (g) => {
  for (const x of [-8, 0, 8]) line(g, [[x, 0], [x - 3, -6], [x + 3, -12], [x - 3, -18], [x + 1, -23]], '#7b9a3a', 2.2, { smooth: true, raw: true });
});

const sparkleLine = (c) => PICS.sparkle(c);

// -------------------------------------------------------------------------------------------------
// Lines along roads
// -------------------------------------------------------------------------------------------------

const pathCache = new WeakMap();
function pathOf(points) {
  let p = pathCache.get(points);
  if (p) return p;
  if (typeof Path2D === 'undefined') return null;
  p = { path: new Path2D(), cum: null, len: 0 };
  p.path.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) p.path.lineTo(points[i].x, points[i].y);
  const cum = new Float64Array(points.length);
  for (let i = 1; i < points.length; i++) cum[i] = cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  p.cum = cum;
  p.len = cum[points.length - 1];
  pathCache.set(points, p);
  return p;
}

const validPoints = (pts) => Array.isArray(pts) && pts.length > 1 && pts[0] && Number.isFinite(pts[0].x) && Number.isFinite(pts[pts.length - 1].y);

// Chevrons marching along a line toward its end. Adds them to the current path.
function chevrons(ctx, points, info, wr, time, spacing = 84, speed = 110) {
  const cum = info.cum, len = info.len;
  let i = 1;
  const x0 = wr.x - 30, y0 = wr.y - 30, x1 = wr.x + wr.w + 30, y1 = wr.y + wr.h + 30;
  for (let d = (time * speed) % spacing + 30; d < len - 20; d += spacing) {
    while (i < points.length - 1 && cum[i] < d) i++;
    const a = points[i - 1], b = points[i];
    const seg = cum[i] - cum[i - 1] || 1;
    const t = (d - cum[i - 1]) / seg;
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const dx = (b.x - a.x) / seg, dy = (b.y - a.y) / seg;
    ctx.moveTo(x - dx * 8 - dy * 11, y - dy * 8 + dx * 11);
    ctx.lineTo(x + dx * 6, y + dy * 6);
    ctx.lineTo(x - dx * 8 + dy * 11, y - dy * 8 - dx * 11);
  }
}

// -------------------------------------------------------------------------------------------------
// The renderer
// -------------------------------------------------------------------------------------------------

export function createRenderer(canvas) {
  const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  let dpr = 1, cssW = 0, cssH = 0;
  let game = null, terrain = null, minimap = null;
  let fx = createFx();
  let time = 0, frameStart = 0, frameDt = 0, luck = 0;
  const showT = new WeakMap();   // view -> seconds until its next firework
  let seenViews = [], frameViews = [];
  const wasBuilt = new Set();          // spots that have had a building: their sign says AGAIN
  const told = new Set();
  const problems = [];
  const stats = { units: 0, buildings: 0, props: 0, projectiles: 0, particles: 0, windows: 0, ms: 0, worldMs: 0 };

  // Reused every frame, so the hot loops make no garbage.
  const pool = [];
  const list = [];
  const visUnits = [];
  const visBuildings = [];
  const unitOpts = { facing: 1, scale: 1, time: 0, alpha: 1 };
  const bOpts = { built: 1, time: 0, hurt: 0, active: 0, scale: 1, alpha: 1 };
  const boxes = new Map();
  const tops = new Map();
  let colors = [];
  let tallest = -1;   // the tallest prop on this map, for culling

  function complain(what, err) {
    if (told.has(what)) return;
    told.add(what);
    const text = `${what}: ${err && err.message ? err.message : err}`;
    problems.push(text);
    if (typeof console !== 'undefined') console.warn('[renderer]', text);
  }

  // A layer that throws is skipped, said once, and the frame goes on. Tools may also skip layers
  // by name on purpose (renderer.skip), to see what each one costs.
  const skip = new Set();
  function fenced(name, fn) {
    if (skip.size && skip.has(name)) return;
    try { fn(); } catch (err) { complain(name, err); }
  }

  const boxOf = (faction, key, isBuilding) => {
    const k = `${isBuilding ? 'b' : 'u'}|${faction}|${key}`;
    let b = boxes.get(k);
    if (!b) { b = isBuilding ? buildingBox(faction, key) : unitBox(faction, key); boxes.set(k, b); }
    return b;
  };
  // built is for a building going up: its picture is cached in eighths, and so is its top.
  const topOf = (faction, key, isBuilding, built = 1) => {
    const b8 = isBuilding && built < 1 ? Math.floor(clamp(built, 0, 1) * 8) / 8 : 1;
    const k = `${isBuilding ? 'b' : 'u'}|${faction}|${key}|${b8}`;
    let t = tops.get(k);
    if (t === undefined) {
      try { t = isBuilding ? buildingTop(faction, key, b8) : unitTop(faction, key); } catch { t = isBuilding ? -110 : -60; }
      if (!Number.isFinite(t)) t = isBuilding ? -110 : -60;
      tops.set(k, t);
    }
    return t;
  };
  const colorIndexOf = (owner) => {
    const p = game && game.players ? game.players[owner] : null;
    return p && Number.isInteger(p.color) ? p.color : (Number.isInteger(owner) ? owner : -1);
  };

  function entry(i) {
    let e = pool[i];
    if (!e) { e = { y: 0, t: 0, o: null }; pool[i] = e; }
    return e;
  }
  const byY = (a, b) => a.y - b.y;

  // ---- setup --------------------------------------------------------------------------------------

  function resize() {
    if (!canvas) return;
    const ratio = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1;
    dpr = Math.min(2, Math.max(1, ratio));
    let w = 0, h = 0;
    if (canvas.getBoundingClientRect) { const b = canvas.getBoundingClientRect(); w = b.width; h = b.height; }
    if (!(w > 0 && h > 0)) {
      // Hidden, or not laid out yet: keep the size we had, or guess from the pixels. Never take
      // the pixel width as the CSS width, or a 2x screen doubles the canvas on every call.
      if (cssW > 0 && cssH > 0) return;
      w = (canvas.width || 300) / dpr; h = (canvas.height || 150) / dpr;
    }
    cssW = w; cssH = h;
    const pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function setGame(g, { seed = 1, warm = true } = {}) {
    if (terrain && terrain.dispose) { try { terrain.dispose(); } catch { /* it is going anyway */ } }
    terrain = null; minimap = null; tallest = -1;
    game = g || null;
    wasBuilt.clear();
    fx = createFx({ seed, theme: game && game.map ? game.map.theme : 'meadow' });
    if (!game) return;
    terrain = createTerrain(game.map, game.nav, { seed });
    minimap = createMinimap(terrain);
    if (warm) {
      const done = new Set();
      for (const p of game.players) {
        const key = `${p.faction}|${p.color}`;
        if (done.has(key)) continue;
        done.add(key);
        try { warmUp(p.faction, p.color, Math.max(2, dpr)); } catch (err) { complain('warmUp', err); }
      }
    }
  }

  function begin(t, dt) {
    frameStart = now();
    time = Number.isFinite(t) ? t : time;
    frameDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    seenViews = frameViews.length ? frameViews.slice() : seenViews;
    frameViews.length = 0;
    stats.units = 0; stats.buildings = 0; stats.props = 0; stats.projectiles = 0; stats.windows = 0; stats.worldMs = 0;
    fenced('effects', () => fx.step(Number.isFinite(dt) ? dt : 0, game));
    colors = game ? game.players.map((p) => (Number.isInteger(p.color) ? p.color : p.id)) : [];
    if (game && game.spots) for (const s of game.spots) if (s.building !== null && s.building !== undefined) wasBuilt.add(s.index);
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = OFF_BLACK;
    ctx.fillRect(0, 0, cssW || canvas.width, cssH || canvas.height);
  }

  function end() {
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stats.particles = fx.count;
    stats.ms = now() - frameStart;
  }

  // ---- one window ---------------------------------------------------------------------------------

  function drawWorld(view, g, views) {
    if (!ctx || !view || !view.rect) return;
    g = g || game;
    if (!g) return;
    if (g !== game) setGame(g, { warm: false });
    if (!terrain) return;
    const t0 = now();
    frameViews.push(view);
    stats.windows++;
    const rect = view.rect;
    if (!(rect.w > 2 && rect.h > 2)) return;
    const W = g.map.width, H = g.map.height;
    const cam = view.cam || {};
    const zoom = Number.isFinite(cam.zoom) && cam.zoom > 0.05 ? Math.min(6, cam.zoom) : 1;
    const cx = Number.isFinite(cam.x) ? cam.x : W / 2, cy = Number.isFinite(cam.y) ? cam.y : H / 2;
    const me = Number.isInteger(view.player) && g.players[view.player] ? view.player : null;

    // Shake when something big goes off in this window.
    const probe = { x: cx - rect.w / 2 / zoom, y: cy - rect.h / 2 / zoom, w: rect.w / zoom, h: rect.h / zoom };
    let sh = 0;
    try { sh = fx.shake(probe); } catch { sh = 0; }
    if (Number.isFinite(view.shake) && view.shake) sh += view.shake;
    const shx = sh ? Math.sin(time * 71.3) * sh : 0, shy = sh ? Math.cos(time * 57.9) * sh * 0.8 : 0;
    const ox = Math.round((rect.x + rect.w / 2 - cx * zoom + shx) * dpr) / dpr;
    const oy = Math.round((rect.y + rect.h / 2 - cy * zoom + shy) * dpr) / dpr;
    const wr = { x: (rect.x - ox) / zoom, y: (rect.y - oy) / zoom, w: rect.w / zoom, h: rect.h / zoom };
    const A = dpr * zoom, E = ox * dpr, F = oy * dpr;
    const k = clamp(Math.sqrt(zoom), 0.8, 1.2) * clamp(rect.h / 640, 0.85, 1);
    // Words on the world are sized by the window, the way the HUD is, not by the zoom, so they
    // stay readable from the couch in a small window.
    const ts = clamp(Math.min(rect.w / 960, rect.h / 540), 0.62, 1.25);
    const S = { g, view, me, rect, zoom, ox, oy, wr, A, E, F, k, ts, cursorUnit: null, safe: null, clear: null };
    if (me !== null) { S.safe = safeArea(view, g, rect); S.clear = safeArea(view, g, rect, { toasts: true }); }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.setTransform(A, 0, 0, A, E, F);

    fenced('ground', () => { terrain.draw(ctx, wr); terrain.drawGlow(ctx, wr, time); });
    ctx.setTransform(A, 0, 0, A, E, F);
    artFrame(ctx);
    fenced('zones', () => drawZones(S));
    fenced('decals', () => fx.drawGround(ctx, wr, time));
    fenced('spots', () => drawSpots(S));
    fenced('lines', () => drawLines(S));
    fenced('areas', () => drawAreas(S));
    ctx.setTransform(A, 0, 0, A, E, F);
    ctx.globalAlpha = 1;
    fenced('gather', () => gather(S));
    if (g.phase === 'over') fenced('fireworks', () => fireworksIn(view, g, wr));
    fenced('ground marks', () => drawFeet(S));
    fenced('things', () => drawSorted(S));
    ctx.setTransform(A, 0, 0, A, E, F);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    artFrame(ctx);
    fenced('projectiles', () => drawProjectiles(S));
    ctx.setTransform(A, 0, 0, A, E, F);
    fenced('effects', () => fx.draw(ctx, wr, time));

    // From here on, CSS px.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    artFrame(ctx);
    fenced('zone names', () => drawZoneNames(S));
    if (me !== null) fenced('pennants', () => drawPennants(S));
    fenced('bars', () => drawBars(S));
    fenced('marks', () => drawMarks(S));
    // Order flags stand on the ground, so speech bubbles go over them, not the other way round.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    if (me !== null) fenced('flags', () => drawFlags(S));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    fenced('words', () => fx.drawText(ctx, g, { ox, oy, zoom, rect, k, ts, top: S.clear ? S.clear.y0 : rect.y }));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    if (me !== null) {
      fenced('party marks', () => drawPartyMarks(S));
      fenced('alerts', () => drawAlerts(S));
      fenced('action ring', () => drawActionRing(S));
    }
    fenced('cursors', () => drawCursors(S, views || seenViews));
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.setLineDash([]);
    stats.worldMs += now() - t0;
  }

  // At the end, every window with winners in it gets its own fireworks now and then. They burst
  // high in this window's sky, so they read as fireworks and not as sparks in the crowd.
  function fireworksIn(view, g, wr) {
    let t = showT.get(view);
    if (t === undefined) t = 0;
    t -= frameDt;
    if (t <= 0) {
      t = 0.2 + hash(++luck) * 0.25;
      const win = (o) => g.winner === null || o.team === g.winner;
      const pool = [];
      for (const u of visUnits) if (win(u)) pool.push(u);
      for (const b of visBuildings) if (win(b)) pool.push(b);
      if (pool.length) fx.cheer(pool[Math.floor(hash(++luck) * pool.length) % pool.length], { sky: wr.y + wr.h * (0.24 + hash(++luck) * 0.16) });
    }
    showT.set(view, t);
  }

  const outside = (wr, x, y, m) => x < wr.x - m || x > wr.x + wr.w + m || y < wr.y - m || y > wr.y + wr.h + m;

  // ---- zones ---------------------------------------------------------------------------------------

  function drawZones(S) {
    const { g, wr } = S;
    const theme = terrain.theme || THEMES.meadow;
    const fill = ZONE_FILL[g.map && g.map.theme] || ZONE_FILL.meadow;
    ctx.lineCap = 'round';
    for (const z of g.zones) {
      if (!Number.isFinite(z.x) || !Number.isFinite(z.r)) continue;
      if (outside(wr, z.x, z.y, z.r + 30)) continue;
      const wob = z.contested ? Math.sin(time * 9) * 4 : 0;
      const r = Math.max(10, z.r + wob);
      if (z.owner !== null && z.owner !== undefined) {
        const c = colorAt(colorIndexOf(z.owner));
        const lw = z.home !== null && z.home !== undefined ? 11 : 7;
        ctx.globalAlpha = fill;
        ctx.fillStyle = c.main;
        ctx.beginPath(); ctx.arc(z.x, z.y, r, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = lw + 5; ctx.strokeStyle = OUTLINE;
        ctx.beginPath(); ctx.arc(z.x, z.y, r, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = lw; ctx.strokeStyle = c.main;
        ctx.stroke();
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = 2; ctx.strokeStyle = c.light;
        ctx.beginPath(); ctx.arc(z.x, z.y, r - lw / 2 + 1, Math.PI * 0.95, Math.PI * 1.75); ctx.stroke();
      } else {
        ctx.globalAlpha = 0.6;
        ctx.setLineDash([28, 20]);
        ctx.lineDashOffset = -time * 12;
        ctx.lineWidth = 6; ctx.strokeStyle = theme.ring || OFF_WHITE;
        ctx.beginPath(); ctx.arc(z.x, z.y, r, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
      }
      // Capture in progress: a marching line just inside the ring, with a flag carried at its head,
      // so it never looks like the zone is already theirs.
      const cap = z.capture;
      if (cap && cap.by !== null && cap.by !== undefined && cap.progress > 0) {
        const c = colorAt(colorIndexOf(cap.by));
        const a0 = -Math.PI / 2, a1 = a0 + TAU * clamp(cap.progress, 0, 1);
        const rc = r - 20;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 14; ctx.strokeStyle = OUTLINE;
        ctx.beginPath(); ctx.arc(z.x, z.y, rc, a0, a1); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.lineWidth = 9; ctx.strokeStyle = c.light;
        ctx.stroke();
        ctx.setLineDash([16, 12]);
        ctx.lineDashOffset = time * 40;
        ctx.strokeStyle = c.main;
        ctx.stroke();
        ctx.setLineDash([]);
        blit(ctx, smallFlag(colorIndexOf(cap.by)), z.x + Math.cos(a1) * rc, z.y + Math.sin(a1) * rc, 1.4);
      }
      if (z.contested) {
        ctx.globalAlpha = 1;
        const s = crossedSwords();
        const bob = Math.sin(time * 6) * 3;
        blit(ctx, s, z.x, z.y - r - 10 + bob, 1.6);
      }
    }
    ctx.globalAlpha = 1;
  }

  // A zone's name under its ring, so a child can say "Goose Corner" out loud.
  function drawZoneNames(S) {
    const { g, wr, zoom, ox, oy, ts } = S;
    if (zoom < 0.6) return;
    const size = Math.round(Math.max(12, 15 * ts));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic ${size}px ${SERIF}`;
    ctx.lineJoin = 'round';
    for (const z of g.zones) {
      if (!z.name || outside(wr, z.x, z.y + z.r, 40)) continue;
      const sx = ox + z.x * zoom, sy = oy + (z.y + z.r) * zoom + size;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 3.5; ctx.strokeStyle = OUTLINE;
      ctx.strokeText(z.name, sx, sy);
      ctx.fillStyle = z.owner !== null && z.owner !== undefined ? colorAt(colorIndexOf(z.owner)).light : OFF_WHITE;
      ctx.fillText(z.name, sx, sy);
    }
    ctx.globalAlpha = 1;
  }

  // ---- build spots ---------------------------------------------------------------------------------

  function drawSpots(S) {
    const { g, view, me, wr } = S;
    const armed = me !== null && view.armed && view.armed.kind === 'building' ? view.armed.key : null;
    const player = me !== null ? g.players[me] : null;
    const pc = player ? colorAt(colorIndexOf(me)) : NEUTRAL;
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    for (const s of g.spots) {
      if (outside(wr, s.x, s.y, 90)) continue;
      if (s.building !== null && s.building !== undefined) { wasBuilt.add(s.index); continue; }
      const can = armed ? g.canBuild(me, s.index) : false;
      const hover = armed && view.hoverSpot === s.index;
      if (can) {
        ctx.globalAlpha = hover ? 0.6 + 0.25 * pulse : 0.38 + 0.22 * pulse;
        ctx.fillStyle = pc.light;
        ctx.beginPath(); ctx.ellipse(s.x, s.y - 2, 50, 36, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = hover ? 1 : 0.75;
        ctx.lineWidth = hover ? 5 : 3;
        ctx.strokeStyle = hover ? OFF_WHITE : pc.main;
        ctx.setLineDash(hover ? [] : [10, 8]);
        ctx.lineDashOffset = -time * 20;
        ctx.beginPath(); ctx.ellipse(s.x, s.y - 2, 52 + (hover ? pulse * 4 : 0), 38 + (hover ? pulse * 3 : 0), 0, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      } else if (hover) {
        // Armed, pointing at a spot that is not yours: a polite red no.
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = 4; ctx.strokeStyle = '#e0453a';
        ctx.beginPath(); ctx.ellipse(s.x, s.y - 2, 50, 36, 0, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (hover && can && player) {
        bOpts.built = 1; bOpts.time = time; bOpts.hurt = 0; bOpts.active = 0; bOpts.scale = 1;
        bOpts.alpha = 0.55 + 0.15 * pulse;
        drawBuilding(ctx, player.faction, armed, colorIndexOf(me), s.x, s.y, bOpts);
        bOpts.alpha = 1;
      } else {
        blit(ctx, saleSign(wasBuilt.has(s.index)), s.x + 2, s.y - 2, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- route lines ----------------------------------------------------------------------------------

  function routeFaint(points, c) {
    const info = pathOf(points);
    if (!info) return;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 15; ctx.strokeStyle = OUTLINE;
    ctx.stroke(info.path);
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 9; ctx.strokeStyle = c.light;
    ctx.setLineDash([26, 14]);
    ctx.stroke(info.path);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  function routeBold(points, c, wr) {
    const info = pathOf(points);
    if (!info) return;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 24; ctx.strokeStyle = OUTLINE;
    ctx.stroke(info.path);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 17; ctx.strokeStyle = c.main;
    ctx.stroke(info.path);
    ctx.beginPath();
    chevrons(ctx, points, info, wr, time);
    ctx.lineWidth = 8; ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ctx.lineWidth = 4.5; ctx.strokeStyle = OFF_WHITE;
    ctx.stroke();
  }

  function routeDotted(points, c, wr) {
    const info = pathOf(points);
    if (!info) return;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.setLineDash([1, 22]);
    ctx.lineDashOffset = -time * 40;
    ctx.lineWidth = 13; ctx.strokeStyle = OUTLINE;
    ctx.globalAlpha = 0.7;
    ctx.stroke(info.path);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 8.5; ctx.strokeStyle = c.light;
    ctx.stroke(info.path);
    ctx.setLineDash([]);
    ctx.beginPath();
    chevrons(ctx, points, info, wr, time, 240, 60);
    ctx.lineWidth = 7; ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ctx.lineWidth = 3.5; ctx.strokeStyle = c.main;
    ctx.stroke();
  }

  function targetRing(g, target, c) {
    const p = g.players[target];
    const keep = p && p.keep !== null && g.buildingById ? g.buildingById(p.keep) : null;
    if (!keep) return;
    const r = keep.radius + 46 + Math.sin(time * 4) * 6;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 12; ctx.strokeStyle = OUTLINE;
    ctx.beginPath(); ctx.ellipse(keep.x, keep.y - 10, r, r * 0.62, 0, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.setLineDash([30, 16]);
    ctx.lineDashOffset = -time * 30;
    ctx.lineWidth = 7; ctx.strokeStyle = c.main;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // The road a marching party took, faint and dashed in the party's color, so its player can see
  // where it went after it walks out of the window.
  function partyRoute(g, party) {
    const plan = party.plan;
    if (plan && plan.kind === 'route' && plan.route && validPoints(plan.route.points)) return plan.route.points;
    if (party.route === null || party.route === undefined) return null;
    const all = g.nav && g.nav.routes;
    if (all) for (const list of Object.values(all)) {
      if (!Array.isArray(list)) continue;
      for (const r of list) if (r && r.id === party.route && validPoints(r.points)) return r.points;
    }
    return null;
  }

  function drawTrails(S) {
    const { g, view, me } = S;
    const p = g.players[me];
    if (!p || !Array.isArray(p.parties)) return;
    const pk = view.picker;
    ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
    for (let i = 0; i < p.parties.length && i < PARTIES.length; i++) {
      const party = p.parties[i];
      if (!party || party.state !== 'marching') continue;
      if (pk && pk.kind === 'party' && pk.party === i) continue;   // the picker shows this one
      const pts = partyRoute(g, party);
      const info = pts ? pathOf(pts) : null;
      if (!info) continue;
      ctx.setLineDash([20, 16]);
      ctx.lineDashOffset = -time * 24 + i * 12;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = 10; ctx.strokeStyle = OUTLINE;
      ctx.stroke(info.path);
      ctx.globalAlpha = 0.62;
      ctx.lineWidth = 5.5; ctx.strokeStyle = PARTIES[i].color;
      ctx.stroke(info.path);
    }
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1;
  }

  function drawLines(S) {
    const { g, view, me, wr } = S;
    if (me === null) return;
    drawTrails(S);
    const c = colorAt(colorIndexOf(me));
    // The hovered barracks' road, when it is ours.
    if (view.hoverBuilding !== null && view.hoverBuilding !== undefined && !view.picker) {
      const b = g.buildingById ? g.buildingById(view.hoverBuilding) : null;
      if (b && b.kind === 'barracks' && b.owner === me && validPoints(b.path)) {
        routeDotted(b.path, c, wr);
        if (b.assign && b.assign.mode === 'route') targetRing(g, b.assign.target, c);
      }
    }
    const pk = view.picker;
    if (!pk) return;
    const items = pk.kind === 'party' ? pk.routes : pk.kind === 'barracks' ? pk.options : null;
    if (!Array.isArray(items) || !items.length) return;
    const idx = Number.isInteger(pk.index) ? pk.index : 0;
    for (let i = 0; i < items.length; i++) if (i !== idx && items[i] && validPoints(items[i].points)) routeFaint(items[i].points, c);
    const ch = items[idx];
    if (ch && validPoints(ch.points)) {
      routeBold(ch.points, c, wr);
      if (ch.target !== null && ch.target !== undefined) targetRing(g, ch.target, c);
    }
    if (pk.kind === 'barracks') {
      const b = g.buildingById ? g.buildingById(pk.building) : null;
      if (b) {
        ctx.lineWidth = 6; ctx.strokeStyle = c.light;
        ctx.setLineDash([12, 8]); ctx.lineDashOffset = -time * 20;
        ctx.beginPath(); ctx.ellipse(b.x, b.y, b.radius + 26, (b.radius + 26) * 0.6, 0, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- areas ----------------------------------------------------------------------------------------

  function drawAreas(S) {
    const { g, wr, A, E, F } = S;
    for (const a of g.areas) {
      if (!a || a.cancelled || !Number.isFinite(a.x) || !Number.isFinite(a.r)) continue;
      if (outside(wr, a.x, a.y, a.r + 160)) continue;
      const c = colorAt(colorIndexOf(a.owner));
      const dur = a.duration > 0 ? a.duration : 1;
      const left = Number.isFinite(a.timeLeft) ? a.timeLeft : 0;
      const prog = clamp(1 - left / dur, 0, 1);
      const fade = clamp(Math.min(left / 0.4, (dur - left) / 0.15 + 0.2), 0, 1);
      switch (a.kind) {
        case 'storm': {
          ctx.globalAlpha = 0.16 * fade;
          ctx.fillStyle = '#2b2a3a';
          ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, TAU); ctx.fill();
          ctx.globalAlpha = 0.85 * fade;
          ctx.setLineDash([22, 14]); ctx.lineDashOffset = -time * 50;
          ctx.lineWidth = 5; ctx.strokeStyle = c.main;
          ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, TAU); ctx.stroke();
          ctx.setLineDash([]);
          const s = PROJ.arrow();
          if (!s) break;
          const ak = 1.45;
          for (let i = 0; i < 26; i++) {
            const ph = time * 1.7 + hash(a.id * 13 + i);
            const cyc = Math.floor(ph), f = ph - cyc;
            const ang = hash(a.id * 7 + i * 31 + cyc * 3) * TAU, rad = Math.sqrt(hash(a.id * 5 + i * 17 + cyc * 11)) * a.r * 0.92;
            const gx = a.x + Math.cos(ang) * rad, gy = a.y + Math.sin(ang) * rad;
            if (f < 0.8) {
              const hgt = (1 - f / 0.8) * 170;
              const rot = 1.25;
              const co = Math.cos(rot) * A, si = Math.sin(rot) * A;
              ctx.globalAlpha = fade;
              ctx.setTransform(co, si, -si, co, E + A * (gx - hgt * 0.32), F + A * (gy - hgt));
              ctx.drawImage(s.img, -s.ax * ak, -s.ay * ak, s.w * ak, s.h * ak);
              ctx.setTransform(A, 0, 0, A, E, F);
            } else {
              // Stuck in the ground for a moment.
              const co = Math.cos(1.25) * A, si = Math.sin(1.25) * A;
              ctx.globalAlpha = fade * (1 - (f - 0.8) / 0.2);
              ctx.setTransform(co, si, -si, co, E + A * gx, F + A * (gy - 10));
              ctx.drawImage(s.img, (-s.ax - 6) * ak, -s.ay * ak, s.w * ak, s.h * ak);
              ctx.setTransform(A, 0, 0, A, E, F);
            }
          }
          break;
        }
        case 'quake': {
          ctx.globalAlpha = 0.6 * (1 - prog);
          ctx.lineWidth = 10 * (1 - prog) + 2;
          ctx.strokeStyle = '#c9a070';
          ctx.beginPath(); ctx.ellipse(a.x, a.y, a.r * (0.4 + 0.7 * prog), a.r * (0.4 + 0.7 * prog) * 0.62, 0, 0, TAU); ctx.stroke();
          break;
        }
        case 'tangle': {
          const grow = clamp((dur - left) / 0.35, 0, 1);
          const rr = a.r * grow;
          ctx.globalAlpha = 0.22 * fade;
          ctx.fillStyle = '#3d5a1e';
          ctx.beginPath(); ctx.arc(a.x, a.y, rr, 0, TAU); ctx.fill();
          // A ring of vine that wriggles round the edge.
          ctx.beginPath();
          for (let j = 0; j <= 72; j++) {
            const th = (j / 72) * TAU;
            const w = rr + Math.sin(th * 9 + time * 2) * 7;
            const px = a.x + Math.cos(th) * w, py = a.y + Math.sin(th) * w;
            if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py);
          }
          ctx.lineJoin = 'round';
          ctx.globalAlpha = 0.9 * fade;
          ctx.lineWidth = 10; ctx.strokeStyle = OUTLINE; ctx.stroke();
          ctx.lineWidth = 6; ctx.strokeStyle = '#8a5a34'; ctx.stroke();
          ctx.lineWidth = 2; ctx.strokeStyle = '#6fb64a'; ctx.stroke();
          const leaf = PICS.leaf('#6fb64a');
          if (leaf) for (let j = 0; j < 14; j++) {
            const th = (j / 14) * TAU + 0.2;
            const w = rr + Math.sin(th * 9 + time * 2) * 7;
            blit(ctx, leaf, a.x + Math.cos(th) * w, a.y + Math.sin(th) * w - 3, 1.3 * grow);
          }
          const s = rootTuft();
          if (!s) break;
          ctx.globalAlpha = fade;
          for (let i = 0; i < 13; i++) {
            const ang = hash(a.id * 3 + i * 7) * TAU, rad = Math.sqrt(hash(a.id * 11 + i * 5)) * a.r * 0.85;
            const sway = 1 + Math.sin(time * 3 + i) * 0.06;
            blit(ctx, s, a.x + Math.cos(ang) * rad, a.y + Math.sin(ang) * rad * 0.9, grow * (0.8 + hash(i) * 0.5) * sway);
          }
          break;
        }
        case 'stink': {
          const s = PICS.puff('#b5d36a');
          if (!s) break;
          for (let i = 0; i < 7; i++) {
            const ang = time * 0.5 + i * 0.9, rad = a.r * (0.15 + 0.45 * hash(a.id + i));
            const px = a.x + Math.cos(ang) * rad, py = a.y + Math.sin(ang) * rad * 0.6;
            ctx.globalAlpha = 0.45 * fade;
            blit(ctx, s, px, py - 18, (a.r * 0.42) / 11 * (1 + 0.1 * Math.sin(time * 2 + i)));
          }
          const sl = stinkLines();
          if (sl) for (let i = 0; i < 2; i++) {
            const f = (time * 0.6 + i * 0.5) % 1;
            ctx.globalAlpha = fade * Math.sin(f * Math.PI) * 0.9;
            blit(ctx, sl, a.x + (i ? 18 : -16), a.y - 30 - f * 30, 1);
          }
          break;
        }
        case 'meteor': {
          const rr = a.r * (0.3 + 0.7 * prog);
          ctx.globalAlpha = 0.12 + 0.4 * prog;
          ctx.fillStyle = '#1a120f';
          ctx.beginPath(); ctx.ellipse(a.x, a.y, rr, rr * 0.62, 0, 0, TAU); ctx.fill();
          ctx.globalAlpha = 0.9;
          ctx.setLineDash([18, 12]); ctx.lineDashOffset = time * 60;
          ctx.lineWidth = 5; ctx.strokeStyle = c.main;
          ctx.beginPath(); ctx.ellipse(a.x, a.y, a.r, a.r * 0.62, 0, 0, TAU); ctx.stroke();
          ctx.setLineDash([]);
          break;
        }
        case 'call': {
          ctx.globalAlpha = 0.5 * fade;
          ctx.setLineDash([10, 10]);
          ctx.lineWidth = 3; ctx.strokeStyle = c.light;
          ctx.beginPath(); ctx.ellipse(a.x, a.y, a.r, a.r * 0.62, 0, 0, TAU); ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = fade;
          artFrame(ctx);
          ctx.fillStyle = 'rgba(25,18,14,0.3)';
          ctx.beginPath(); ctx.ellipse(a.x + 2, a.y + 1, 10, 4, 0, 0, TAU); ctx.fill();
          limb(ctx, [[a.x, a.y + 1], [a.x, a.y - 54]], 3, '#7a5236');
          circle(ctx, a.x, a.y - 55, 3, '#f2c230');
          flag(ctx, a.x + 1, a.y - 53, 30, 20, c.main, time * 0.9, { shape: 'swallowtail', dark: c.dark, light: c.light });
          break;
        }
        default: break;
      }
      ctx.globalAlpha = 1;
    }
    ctx.setTransform(A, 0, 0, A, E, F);
    ctx.globalAlpha = 1;
  }

  // ---- props, buildings, and units -------------------------------------------------------------------

  function gather(S) {
    const { g, wr, view, me } = S;
    list.length = 0;
    visUnits.length = 0;
    visBuildings.length = 0;
    let n = 0;
    const x0 = wr.x, y0 = wr.y, x1 = wr.x + wr.w, y1 = wr.y + wr.h;
    for (const b of g.buildings) {
      if (!b || b.dead || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
      const box = boxOf(b.faction, b.kind, true);
      if (b.x + box.w / 2 < x0 || b.x - box.w / 2 > x1 || b.y - box.h + 12 > y1 + 30 || b.y + 30 < y0) continue;
      const e = entry(n++); e.y = b.y; e.t = 1; e.o = b; list.push(e);
      visBuildings.push(b);
    }
    const cur = me !== null && view.cursor && Number.isFinite(view.cursor.x) ? view.cursor : null;
    let best = null, bd = Infinity;
    for (const u of g.units) {
      if (!u || u.dead || !Number.isFinite(u.x) || !Number.isFinite(u.y)) continue;
      if (u.x < x0 - 70 || u.x > x1 + 70 || u.y < y0 - 30 || u.y > y1 + 130) continue;
      const e = entry(n++); e.y = u.y; e.t = 2; e.o = u; list.push(e);
      visUnits.push(u);
      if (cur) {
        const dx = u.x - cur.x, dy = u.y - 22 - cur.y;
        const d = dx * dx + dy * dy;
        if (d < bd && d < (u.radius + 20) * (u.radius + 20)) { bd = d; best = u; }
      }
    }
    S.cursorUnit = best;
    const props = terrain.props;
    if (tallest < 0) for (const p of props) tallest = Math.max(tallest, p.h || 0);
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (p.y - tallest > y1) break;   // sorted by y: nothing after this can reach up into the window
      if (p.y - p.h + 12 > y1) continue;
      if (p.y + 12 < y0 || p.x + p.w / 2 < x0 || p.x - p.w / 2 > x1) continue;
      const e = entry(n++); e.y = p.y; e.t = 0; e.o = p; list.push(e);
      stats.props++;
    }
    list.sort(byY);
    stats.units += visUnits.length;
    stats.buildings += visBuildings.length;
  }

  function drawFeet() {
    const sh = softShadow();
    if (sh) {
      for (const b of visBuildings) {
        const k = (b.radius || 40) / 22;
        ctx.globalAlpha = b.built < 1 ? 0.5 : 1;
        blit(ctx, sh, b.x + 6, b.y + 4, k);
      }
    }
    ctx.globalAlpha = 1;
    for (const u of visUnits) {
      const s = footDisc(colors[u.owner] ?? u.owner, footBucket(u.radius));
      if (!s) continue;
      const lift = u.cheering ? Math.abs(Math.sin(time * 7 + u.id * 1.7)) : 0;
      blit(ctx, s, u.x, u.y + 1, (u.radius || 12) / FOOT_SIZES[footBucket(u.radius)] * (1 - lift * 0.15));
    }
  }

  function drawSorted(S) {
    const { A, E, F } = S;
    unitOpts.time = time;
    bOpts.time = time;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const o = e.o;
      if (e.t === 0) {
        ctx.save();
        try { ctx.translate(o.x, o.y); o.draw(ctx, time); } catch (err) { complain('prop ' + o.kind, err); } finally { ctx.restore(); }
      } else if (e.t === 1) {
        drawOneBuilding(o);
        ghostsBehind(o, i);
      } else {
        drawOneUnit(o, 1);
      }
    }
    ctx.setTransform(A, 0, 0, A, E, F);
  }

  function drawOneUnit(o, fade) {
    const ci = colors[o.owner] ?? o.owner;
    const t = animPhase(o.anim, o.animT, o.attackDur);
    let y = o.y;
    if (o.cheering) y -= Math.abs(Math.sin(time * 7 + o.id * 1.7)) * 9;
    unitOpts.facing = o.facing < 0 ? -1 : 1;
    unitOpts.alpha = (o.life > 0 && o.life < 0.5 ? 0.4 + o.life * 1.2 : 1) * fade;
    drawUnit(ctx, o.faction, o.type, ci, o.anim, t, o.x, y, unitOpts);
  }

  // Units standing behind a building (north of it, inside its picture) are drawn again on top of
  // it, see-through, with their owner's ring. So a child defending the keep sees who is knocking.
  // The list is sorted by y, so only the entries just before this building need a look.
  function ghostsBehind(b, i) {
    const box = boxOf(b.faction, b.kind, true);
    const top = b.y + Math.max(topOf(b.faction, b.kind, true), -box.h + 12) + 10;
    const hw = box.w * 0.42;
    for (let j = i - 1; j >= 0; j--) {
      const e = list[j];
      if (e.y <= top) break;
      if (e.t !== 2) continue;
      const u = e.o;
      if (u.y >= b.y || Math.abs(u.x - b.x) > hw) continue;
      const foot = footDisc(colors[u.owner] ?? u.owner, footBucket(u.radius));
      ctx.globalAlpha = 0.55;
      if (foot) blit(ctx, foot, u.x, u.y + 1, (u.radius || 12) / FOOT_SIZES[footBucket(u.radius)]);
      ctx.globalAlpha = 1;
      drawOneUnit(u, 0.5);
    }
    unitOpts.alpha = 1;
    ctx.globalAlpha = 1;
  }

  function drawOneBuilding(b) {
    const ci = colors[b.owner] ?? b.owner;
    const built = Number.isFinite(b.built) ? b.built : 1;
    const expect = b.maxHp * (built >= 1 ? 1 : RULES.buildStartHp + (1 - RULES.buildStartHp) * built);
    const hurt = expect > 0 ? clamp(1 - b.hp / expect, 0, 1) : 0;
    const sh = b.def && b.def.shoots;
    const active = sh && built >= 1 ? clamp(1 - (sh.cd - (b.cooldown || 0)) / 0.45, 0, 1) : 0;
    bOpts.built = built; bOpts.hurt = hurt; bOpts.active = active; bOpts.alpha = 1; bOpts.scale = 1;
    drawBuilding(ctx, b.faction, b.kind, ci, b.x, b.y, bOpts);
    if (b.hurtT < 0.14) {
      // A white flash when struck: the same picture again, added on top.
      ctx.globalCompositeOperation = 'lighter';
      bOpts.alpha = 0.7 * (1 - b.hurtT / 0.14);
      drawBuilding(ctx, b.faction, b.kind, ci, b.x, b.y, bOpts);
      ctx.globalCompositeOperation = 'source-over';
      bOpts.alpha = 1;
    }
  }

  // ---- things in the air -------------------------------------------------------------------------------

  function drawProjectiles(S) {
    const { g, wr, A, E, F } = S;
    const shadow = softShadow();
    const x0 = wr.x - 40, y0 = wr.y - 40, x1 = wr.x + wr.w + 40, y1 = wr.y + wr.h + 300;
    // A Treesinger's sparkly line to whoever she is mending.
    for (const u of visUnits) {
      const m = u.mendTgt;
      if (!m || m.dead || !Number.isFinite(m.x)) continue;
      ctx.globalAlpha = 0.55 + 0.2 * Math.sin(time * 6);
      ctx.setLineDash([2, 9]); ctx.lineDashOffset = -time * 30; ctx.lineCap = 'round';
      ctx.lineWidth = 3; ctx.strokeStyle = '#a8f08a';
      ctx.beginPath(); ctx.moveTo(u.x, u.y - 30); ctx.lineTo(m.x, m.y - 24); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      blit(ctx, sparkleLine('#d8ffc8'), m.x + Math.sin(time * 5) * 6, m.y - 30 + Math.cos(time * 4) * 5, 0.8);
    }
    for (const p of g.projectiles) {
      if (!p || p.done || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      stats.projectiles++;
      const z = Number.isFinite(p.z) ? p.z : 0;
      let s = null, rot = Number.isFinite(p.angle) ? p.angle : 0, k = 1;
      const kind = p.kind;
      if (kind === 'goblin') { s = goblinPicture(colorAt(colors[p.owner] ?? p.owner)); }
      else if (kind === 'rock' && p.splash > 0) { s = PROJ.boulder(); }
      else { const make = PROJ[kind] || PROJ.arrow; s = make(); }
      if (!s) continue;
      if (SPINS[kind]) rot = time * (kind === 'goblin' ? 7 : 10) + p.id;
      else if (kind === 'note') rot = Math.sin(time * 8 + p.id) * 0.4;
      if (LOBBED[kind] && z > 4 && shadow) {
        ctx.globalAlpha = clamp(0.5 - z / 600, 0.15, 0.5);
        blit(ctx, shadow, p.x, p.y, 0.28);
        ctx.globalAlpha = 1;
      }
      const sy = p.y - z;
      const co = Math.cos(rot) * A, si = Math.sin(rot) * A;
      ctx.setTransform(co, si, -si, co, E + A * p.x, F + A * sy);
      ctx.drawImage(s.img, -s.ax * k, -s.ay * k, s.w * k, s.h * k);
    }
    ctx.setTransform(A, 0, 0, A, E, F);
    // Meteors on their way down, from up and to the right.
    const m = meteorRock();
    for (const a of g.areas) {
      if (!a || a.cancelled || a.kind !== 'meteor' || !m) continue;
      const dur = a.duration > 0 ? a.duration : 1;
      const prog = clamp(1 - a.timeLeft / dur, 0, 1);
      const mx = a.x + 300 * (1 - prog), my = a.y - 800 * (1 - prog) - 10;
      if (outside(wr, mx, my, 120) && outside(wr, a.x, a.y, a.r)) continue;
      blit(ctx, m, mx, my, 0.7 + 0.7 * prog);
    }
  }

  // ---- signs over heads (CSS px) --------------------------------------------------------------------

  function drawPennants(S) {
    const { view, me, zoom, ox, oy, k } = S;
    const picked = Number.isInteger(view.party) ? view.party : null;
    for (const u of visUnits) {
      if (u.owner !== me || !Number.isInteger(u.party)) continue;
      const lit = picked === u.party;
      const s = pennant(u.party, lit);
      if (!s) continue;
      const top = topOf(u.faction, u.type, false);
      const hop = u.cheering ? Math.abs(Math.sin(time * 7 + u.id * 1.7)) * 9 : 0;
      const sx = ox + u.x * zoom + 2 * k, sy = oy + (u.y + top - hop) * zoom - 2 * k;
      ctx.globalAlpha = picked === null ? 0.92 : lit ? 1 : 0.4;
      blit(ctx, s, sx, sy, k * (lit ? 1.2 : 0.95));
    }
    ctx.globalAlpha = 1;
  }

  function bar(x, y, w, h, f, c) {
    x = Math.round(x * dpr) / dpr; y = Math.round(y * dpr) / dpr;
    ctx.fillStyle = OUTLINE;
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = '#5e5650';
    ctx.fillRect(x, y, w, h);
    const fw = w * clamp(f, 0, 1);
    ctx.fillStyle = c.main;
    ctx.fillRect(x, y, fw, h);
    ctx.fillStyle = c.light;
    ctx.fillRect(x, y, fw, Math.max(1, h * 0.34));
  }

  function drawBars(S) {
    const { g, view, me, zoom, ox, oy, k, ts } = S;
    const hoverB = view.hoverBuilding;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const b of visBuildings) {
      const isKeep = b.kind === 'keep';
      const built = Number.isFinite(b.built) ? clamp(b.built, 0, 1) : 1;
      const going = built < 1;
      // A building going up starts at part health, so it counts as hurt only below what it
      // should have by now.
      const expect = going ? b.maxHp * (RULES.buildStartHp + (1 - RULES.buildStartHp) * built) : b.maxHp;
      const hurt = b.hp < expect - 0.5;
      const hovered = hoverB !== null && hoverB !== undefined && hoverB === b.id;
      const c = colorAt(colors[b.owner] ?? b.owner);
      // The top of the picture as it stands now: a scaffold is lower than the finished thing.
      const top = topOf(b.faction, b.kind, true, going ? built : 1);
      const sx = ox + b.x * zoom;
      let sy = oy + (b.y + top) * zoom - 12 * k;
      if (going) {
        // Going up: a sawdust-colored bar of how far along it is, with a little hammer.
        const w = Math.round(54 * k), h = Math.max(4, Math.round(6 * k));
        bar(sx - w / 2, sy, w, h, built, BUILD_TINT);
        const hm = PICS.hammer();
        if (hm) blit(ctx, hm, sx - w / 2 - 8 * k, sy + h / 2, 0.75 * k);
        sy -= h + 4;
      }
      if (isKeep || hurt || (hovered && !going)) {
        const w = Math.round((isKeep ? 96 : 54) * k), h = Math.max(4, Math.round((isKeep ? 8 : 6) * k));
        bar(sx - w / 2, sy, w, h, b.hp / (b.maxHp || 1), c);
        const owner = g.players[b.owner];
        if (isKeep && owner && owner.id !== me) {
          ctx.font = `bold ${Math.round(Math.max(12, 15 * ts))}px ${SERIF}`;
          ctx.textAlign = 'left';
          ctx.lineWidth = 3.5; ctx.strokeStyle = OUTLINE;
          const tx = sx + w / 2 + 6 * k, ty = sy + h / 2;
          ctx.strokeText(owner.name || '', tx, ty);
          ctx.fillStyle = c.light;
          ctx.fillText(owner.name || '', tx, ty);
        }
      }
      // A barracks' next troop, as a little bar under it. When it is waiting (its troops are all
      // out, or the party it feeds is full), the bar goes dim and the barracks snoozes.
      if (b.kind === 'barracks' && !going && Number.isFinite(b.train)) {
        const owner = g.players[b.owner];
        const every = (b.def && b.def.train ? b.def.train.every : RULES.barracks.every) / (owner && owner.mods ? owner.mods.trainSpeed || 1 : 1);
        const w = Math.round(40 * k), h = Math.max(3, Math.round(4 * k));
        const f = b.train / (every || 9);
        const by = oy + b.y * zoom + 16 * k;
        if (f >= 0.999) {
          ctx.globalAlpha = 0.5;
          bar(sx - w / 2, by, w, h, 1, { main: '#cfc8bf', light: '#ffffff' });
          ctx.globalAlpha = 1;
          snooze(sx + w / 2 + 3 * k, by + h / 2, k, ts, b.id);
        } else {
          bar(sx - w / 2, by, w, h, f, { main: c.light, light: '#ffffff' });
        }
      }
    }
    const cu = S.cursorUnit;
    for (const u of visUnits) {
      if (!(u.hp < u.maxHp - 0.5) && u !== cu) continue;
      const c = colorAt(colors[u.owner] ?? u.owner);
      const top = topOf(u.faction, u.type, false);
      // Unit bars shrink with the zoom, so a crowd seen from far off is not all bars.
      const w = Math.max(12, Math.round((16 + (u.radius || 12)) * Math.min(k, zoom * 1.05))), h = Math.max(3, Math.round(4 * Math.min(1, zoom + 0.2)));
      const sx = ox + u.x * zoom, sy = oy + (u.y + top) * zoom - 7 * k - (me !== null && u.owner === me && Number.isInteger(u.party) ? 20 * k : 0);
      bar(sx - w / 2, sy, w, h, u.hp / (u.maxHp || 1), c);
    }
  }

  // Two little z's drifting up from a barracks that has nothing to do.
  function snooze(x, y, k, ts, id) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 2; i++) {
      const f = (time * 0.45 + i * 0.5 + id * 0.137) % 1;
      const size = Math.round(Math.max(11, (13 + 4 * f) * ts));
      ctx.globalAlpha = Math.sin(f * Math.PI) * 0.95;
      ctx.font = `italic bold ${size}px ${SERIF}`;
      const zx = x + 4 * k + f * 9 * k, zy = y - 2 * k - f * 16 * k;
      ctx.lineWidth = 3; ctx.strokeStyle = OUTLINE;
      ctx.strokeText('z', zx, zy);
      ctx.fillStyle = OFF_WHITE;
      ctx.fillText('z', zx, zy);
    }
    ctx.globalAlpha = 1;
  }

  function drawMarks(S) {
    const { me, zoom, ox, oy, k } = S;
    for (const u of visUnits) {
      const st = u.status;
      if (!st) continue;
      const sx = ox + u.x * zoom, footY = oy + u.y * zoom;
      if (st.root > 0) {
        const s = MARKS.roots();
        ctx.globalAlpha = 1;
        blit(ctx, s, sx, footY + 2 * zoom, zoom * (u.radius / 12) * 0.95);
      }
      let n = 0;
      for (const m of MARK_ORDER) if (st[m] > 0) n++;
      if (!n) continue;
      const top = topOf(u.faction, u.type, false);
      const bump = (me !== null && u.owner === me && Number.isInteger(u.party) ? 20 * k : 0) + ((u.hp < u.maxHp - 0.5) || u === S.cursorUnit ? 8 * k : 0);
      const y = oy + (u.y + top) * zoom - 14 * k - bump;
      let i = 0;
      for (const m of MARK_ORDER) {
        if (!(st[m] > 0)) continue;
        const x = sx + (i - (n - 1) / 2) * 17 * k;
        i++;
        if (m === 'stun') {
          const s = MARKS.stun();
          for (let j = 0; j < 3; j++) {
            const a = time * 5 + j * 2.09;
            blit(ctx, s, sx + Math.cos(a) * 13 * k, y + 6 * k + Math.sin(a) * 4 * k, k * 0.72);
          }
          continue;
        }
        const s = MARKS[m]();
        let kk = k, dy = 0;
        if (m === 'burn') kk *= 1 + Math.sin(time * 18 + u.id) * 0.08;
        else if (m === 'cheer') dy = Math.sin(time * 6 + u.id) * 2.5 * k;
        else if (m === 'mend') dy = -((time * 0.8 + u.id * 0.13) % 1) * 5 * k;
        else if (m === 'weak') dy = Math.sin(time * 2 + u.id) * 1.2 * k;
        blit(ctx, s, x, y + dy, kk);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- this player's flags, alerts, and the action ring ------------------------------------------------

  function drawFlags(S) {
    const { view, me, zoom, ox, oy, k, rect } = S;
    if (!Array.isArray(view.flags)) return;
    for (const f of view.flags) {
      if (!f || !Number.isFinite(f.x) || !Number.isFinite(f.y)) continue;
      // t is the flag's age. The controller drops flags at 2.5 s, so they fade out just before.
      const age = Number.isFinite(f.t) ? f.t : 0;
      const a = age < 1.7 ? 1 : clamp(1 - (age - 1.7) / 0.8, 0, 1);
      if (a <= 0) continue;
      const sx = ox + f.x * zoom, sy = oy + f.y * zoom;
      if (sx < rect.x - 30 || sx > rect.x + rect.w + 30 || sy < rect.y - 10 || sy > rect.y + rect.h + 50) continue;
      const pop = age < 0.18 ? 0.4 + (age / 0.18) * 0.75 : age < 0.3 ? 1.15 - ((age - 0.18) / 0.12) * 0.15 : 1;
      ctx.globalAlpha = a;
      blit(ctx, orderFlag(Number.isInteger(f.party) ? f.party : -1, colors[me] ?? me), sx, sy, k * pop);
    }
    ctx.globalAlpha = 1;
  }

  // An arrow head at (ex, ey) pointing along ang, turned by hand so nothing needs a save and a
  // restore.
  function arrowHead(ex, ey, ang, size, color) {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const pt = (px, py) => [ex + px * ca - py * sa, ey + px * sa + py * ca];
    const p1 = pt(14 * size, 0), p2 = pt(-4 * size, -11 * size), p3 = pt(-4 * size, 11 * size);
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2.4; ctx.strokeStyle = OUTLINE; ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // Trouble. On show: a bouncing "!" over it. Out of the window, or under the HUD: an arrow on
  // the edge of the part of the window the HUD leaves clear, pointing at it.
  function drawAlerts(S) {
    const { view, zoom, ox, oy, k } = S;
    if (!Array.isArray(view.alerts)) return;
    const s = alertSign();
    if (!s) return;
    const box = S.clear || { x0: S.rect.x, y0: S.rect.y, x1: S.rect.x + S.rect.w, y1: S.rect.y + S.rect.h };
    for (const al of view.alerts) {
      if (!al || !Number.isFinite(al.x) || !Number.isFinite(al.y)) continue;
      const age = Number.isFinite(al.t) ? al.t : 0;
      const a = age < 5 ? 1 : clamp(1 - (age - 5), 0, 1);
      if (a <= 0) continue;
      const sx = ox + al.x * zoom, sy = oy + al.y * zoom;
      const bob = Math.abs(Math.sin(time * 6)) * 8 * k;
      ctx.globalAlpha = a;
      if (inBox(box, sx, sy, 12 * k)) {
        let y = Math.max(box.y0 + 16 * k, sy - 60 * k - bob);
        if (box.notch && sx > box.notch.x - 12 * k) y = Math.max(y, box.notch.y + 16 * k);
        blit(ctx, s, sx, Math.min(y, sy), k * 1.2);
        continue;
      }
      const e = edgePoint(box, sx, sy, 24 * k);
      arrowHead(e.x, e.y, e.ang, k * 1.25 * (1 + Math.sin(time * 8) * 0.08), '#e0453a');
      blit(ctx, s, e.x - Math.cos(e.ang) * 28 * k, e.y - Math.sin(e.ang) * 28 * k, k * 1.25);
    }
    ctx.globalAlpha = 1;
  }

  // Where your war parties went. A party with members on the map but none of them in sight gets
  // a sign on the edge of the window: its flag and letter, and an arrow pointing at its middle.
  const partyAt = [0, 1, 2].map(() => ({ n: 0, x: 0, y: 0, seen: false }));
  function drawPartyMarks(S) {
    const { g, me, view, zoom, ox, oy, k } = S;
    const p = g.players[me];
    if (!p || !p.alive || g.phase === 'over') return;
    const box = S.safe;
    if (!box) return;
    for (const q of partyAt) { q.n = 0; q.x = 0; q.y = 0; q.seen = false; }
    for (const u of g.units) {
      if (!u || u.dead || u.owner !== me || !Number.isInteger(u.party) || !Number.isFinite(u.x) || !Number.isFinite(u.y)) continue;
      const q = partyAt[u.party];
      if (!q) continue;
      q.n++; q.x += u.x; q.y += u.y;
      if (!q.seen) {
        if (inBox(box, ox + u.x * zoom, oy + (u.y - 20) * zoom)) q.seen = true;
      }
    }
    const placed = [];
    const picked = Number.isInteger(view.party) ? view.party : null;
    for (let i = 0; i < partyAt.length; i++) {
      const q = partyAt[i];
      if (!q.n || q.seen) continue;
      const tx = ox + (q.x / q.n) * zoom, ty = oy + (q.y / q.n - 20) * zoom;
      const e = edgePoint(box, tx, ty, 26 * k);
      // Two parties headed the same way would sit on one spot: slide the later one along the edge.
      let x = e.x, y = e.y;
      for (let tries = 0; tries < 3; tries++) {
        const near = placed.find((o) => Math.hypot(o.x - x, o.y - y) < 46 * k);
        if (!near) break;
        const along = Math.abs(Math.cos(e.ang)) > Math.abs(Math.sin(e.ang)) ? [0, 1] : [1, 0];
        x = clamp(x + along[0] * 48 * k, box.x0 + 20 * k, box.x1 - 20 * k);
        y = clamp(y + along[1] * 48 * k, box.y0 + 20 * k, box.y1 - 20 * k);
      }
      placed.push({ x, y });
      const ang = Math.atan2(ty - y, tx - x);
      const lit = picked === i;
      const sc = k * (lit ? 1.4 : 1.2);
      ctx.globalAlpha = picked === null || lit ? 1 : 0.75;
      arrowHead(x, y, ang, sc * 0.9, PARTIES[i].color);
      // A pale disc behind the flag, so it reads on any ground.
      const bx = x - Math.cos(ang) * 24 * sc, by = y - Math.sin(ang) * 24 * sc;
      ctx.fillStyle = 'rgba(250,249,246,0.92)';
      ctx.beginPath(); ctx.arc(bx, by, 16 * sc, 0, TAU); ctx.fill();
      ctx.lineWidth = 2.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
      // The pennant's pole foot is its anchor; its middle is about 8 right and 9.5 up of that.
      const pen = pennant(i, false), pk = sc * 1.25;
      if (pen) blit(ctx, pen, bx - 8 * pk, by + 9.5 * pk, pk);
    }
    ctx.globalAlpha = 1;
  }

  function drawActionRing(S) {
    const { g, view, me, zoom, ox, oy } = S;
    const p = g.players[me];
    if (!p || !p.alive || !p.action || g.phase !== 'fight') return;
    if (!(p.action.cooldown <= 0) || !(p.action.radius > 0)) return;
    const cur = view.cursor;
    if (!cur || !Number.isFinite(cur.x) || !Number.isFinite(cur.y)) return;
    const c = colorAt(colors[me] ?? me);
    const sx = ox + cur.x * zoom, sy = oy + cur.y * zoom, r = p.action.radius * zoom;
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([12, 9]);
    ctx.lineDashOffset = -time * 24;
    ctx.lineWidth = 4.5; ctx.strokeStyle = OUTLINE;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 2.5; ctx.strokeStyle = c.light;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  function drawCursors(S, views) {
    const { view, zoom, ox, oy, k, rect } = S;
    if (!Array.isArray(views)) return;
    for (const v of views) {
      if (!v || v === view || !Number.isInteger(v.player) || !v.cursor) continue;
      if (v.player === view.player) continue;
      const x = v.cursor.x, y = v.cursor.y;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const sx = ox + x * zoom, sy = oy + y * zoom;
      if (sx < rect.x || sx > rect.x + rect.w || sy < rect.y || sy > rect.y + rect.h) continue;
      const s = cursorArrow(colors[v.player] ?? v.player);
      blit(ctx, s, sx, sy, k * 0.9);
    }
  }

  // ---- the whole map ----------------------------------------------------------------------------------

  const OVERVIEW_CAPTIONS = {
    meadow: 'As seen by a passing goose.',
    desert: 'As seen by a passing vulture. A friendly one.',
    snow: 'As seen by a passing snowflake.',
    volcano: 'As seen by a very brave bird.',
  };

  function drawOverview(rect, g, views) {
    if (!ctx || !rect || !(rect.w > 4 && rect.h > 4)) return;
    g = g || game;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath(); ctx.rect(rect.x, rect.y, rect.w, rect.h); ctx.clip();
    ctx.fillStyle = OFF_BLACK;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    const ts = clamp(rect.h / 26, 14, 22);
    const pad = Math.round(ts * 0.6);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = OFF_WHITE;
    ctx.font = `bold ${Math.round(ts)}px ${SERIF}`;
    ctx.fillText('The whole map', rect.x + pad, rect.y + pad + ts * 0.85);
    const tw = ctx.measureText('The whole map').width;
    const theme = g && g.map ? g.map.theme : 'meadow';
    ctx.font = `italic ${Math.round(Math.max(12, ts * 0.7))}px ${SERIF}`;
    ctx.fillStyle = '#cfcac2';
    ctx.fillText(OVERVIEW_CAPTIONS[theme] || OVERVIEW_CAPTIONS.meadow, rect.x + pad + tw + ts * 0.6, rect.y + pad + ts * 0.85);
    const top = Math.round(pad * 1.6 + ts);
    const inner = { x: rect.x + pad, y: rect.y + top, w: rect.w - pad * 2, h: rect.h - top - pad };
    if (minimap && g && inner.w > 10 && inner.h > 10) fenced('overview', () => minimap.draw(ctx, inner, g, null, { views: views || seenViews, time, big: true }));
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const renderer = {
    canvas, ctx,
    resize, setGame, begin, end, drawWorld, drawOverview,
    addEvents(events) { fenced('events', () => fx.add(events, game)); },
    warm(ms) { return terrain ? terrain.warm(ms) : true; },
    say(unitId, text, seconds) { fx.say(unitId, text, seconds); },
    // A world point in CSS px for a view, for anyone who wants to pin a thing to the map.
    project(view, x, y) {
      const r = view.rect, c = view.cam || {};
      const z = c.zoom || 1;
      return { x: r.x + r.w / 2 + (x - c.x) * z, y: r.y + r.h / 2 + (y - c.y) * z };
    },
    stats,
    problems,
    skip,
    get terrain() { return terrain; },
    get minimap() { return minimap; },
    get fx() { return fx; },
    get game() { return game; },
    get dpr() { return dpr; },
    get width() { return cssW; },
    get height() { return cssH; },
    get views() { return seenViews; },
  };
  if (canvas) resize();
  return renderer;
}
