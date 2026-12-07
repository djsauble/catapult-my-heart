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
//   the ground and its glow; zone rings, capture arcs, and the footing of each wall; scorch marks,
//   cracks, molehills, and splats of snow; build spots (a For Sale sign, or a glow and a ghost when a
//   building card is armed); with the Wall card in hand, the rings this player could wall and where
//   their gates would go; route lines, and the roads this player's parties are marching; the strip
//   Mom scorched and the fire behind her, and her shadow; areas (vines for Overgrowth, a Nutria
//   Swarm's holes, the ground under a Rainbow, and the land's: where a fireball or a snowball will
//   land, the geese's circle, a sandstorm's shadow, and pigs snorting in their dust, with the way
//   they will run, and the dust behind them once they do); ground shadows and owner rings, a Nutria
//   Hutch's burrows, and the hearts round a Capybara; props, buildings, units, dungeon doors, geese
//   and pigs, and the pieces of every wall, sorted by y (units standing behind a building, a door,
//   or a wall piece are drawn again over it, see-through; a frog is drawn in a unit's place; a
//   building in vines has vines on); projectiles, and the volcano's fireballs and the snowman's
//   snowballs in their arcs; puffs and sparks; a sandstorm, over everybody in it; the bolts and
//   sparkles of supers; then what is in the air over everything: the arc of a Rainbow and the
//   sparkles on those it mends, and Mom. Then, in screen pixels so they stay readable at any zoom: a
//   moonlit or lightning wash (and Full Moon's night, with the moon in the window's top corner), fog,
//   zone names, party pennants, health bars (a building going up gets a progress bar, and a unit in
//   dungeon armor a little shield), each door's monster bar or restock clock and its sign, status
//   marks (and a lunch box over every unit of a player whose Packed Lunch is out, a glint on every
//   unit of one whose Full Moon is up, a net over a unit a Wrangler caught, ice round one a snowball
//   froze, a glint across one in dungeon armor, mud on the feet of one slowed by a Mud Wallow, a "?"
//   over a Sphinx asking its riddle and over whoever stopped to think, and a frightened unit's sweat
//   and its dust), order flags, floating words and speech bubbles, a sign on the edge for each party
//   out of sight (a party all down a dungeon is at its door), alerts, the gates' health bars again
//   (on top: they are the only sign of how hurt a wall is), the action's and the super's rings at
//   this player's cursor while each is ready (only the one in hand, with one in hand; Call Mom shows
//   her way instead), and other humans' cursors. Signs that must be seen keep clear of the HUD (see
//   safeArea).
//
// DUNGEONS (game.dungeons). Each door is a mound with a stone doorway, sorted in with everybody, by
// its state: open (a warm glow down the tunnel, a pair of eyes, a welcome mat), busy (shut and
// rattling, a BUSY tag, the flag of whoever is in there, and the monster's health over it), or shut
// (boarded up, BACK SOON, a bar filling as it restocks, and z's). With this player's cursor near
// enough that an order there goes in, a lime ring says so. fx.js does the poofs, the loot, and
// what flies out of the keyhole.
//
// THE LAND (map.effect). Its areas are drawn as above; its geese and pigs are kept a moment after
// their area ends (to fly off, and to run off the end of the road). Fog (game.fog) is a veil over
// each window, the minimap, and the overview, coming and going over a second.
//
// A Wolf in Sheep's Clothing that nobody has noticed yet (u.hidden) is drawn by its art, a sheep,
// in every window. Only in its own side's windows does it have its owner's ring and a little mark
// that says it is a wolf; everyone else sees just a sheep (no ring, no bar, no marks, no cursor
// over it, and no dot on the minimap), like the sheep in the meadow.
//
// WALLS. A wall (game.walls) is a footing on the ground, its gates (buildings of kind 'wall', drawn
// like any building), and short pieces stood round the ring between the gates. Where the pieces go
// is worked out once for each zone and faction (from game.wallPlan) and kept. They rise with
// wall.built and crack with the worst-hurt gate. When a wall falls, fx.breaches says so, and its
// pieces tumble in a wave from the gate that broke. Props in a wall's line go when it goes up, and
// stay gone. The Wall card in hand (view.armed.key 'wall')
// lights the rings this player could wall, and view.hoverZone's ring strongly: lime, with a ghost
// of the wall and its gates, if it can be walled; red, with its gates marked, if not (but not
// over a wall of our own, which just shows).
//
// Speed: everything is culled to the window, only what is visible is sorted, and every small
// picture is drawn once and blitted after that. Nothing here throws because of odd game state:
// each layer is fenced, and a broken one is reported once and skipped.

import {
  drawUnit, drawBuilding, animPhase, unitTop, buildingTop, unitBox, buildingBox, warmUp, drawWallPiece, wallPieceBox, drawFrog,
} from './sprites.js';
import { createTerrain, THEMES } from './terrain.js';
import { createFx, sprite, blit, PICS, goblinPicture, BREACH_WAVE, DOOR, DUST, throwPoint } from './fx.js';
import { createMinimap, fogLevel, FOG } from './minimap.js';
import { fullMoon } from './art/werewolves.js';
import { momDragon } from './art/mythical.js';
import { PLAYER_COLORS, PARTIES, RULES, FACTIONS } from '../sim/config.js';
import {
  OUTLINE, TAU, artFrame, paint, star, rrect, ellipse, circle, limb, line, flag, shade, alpha, glow,
  rpoly, soft, sparkle, blobPath, clamp, hash, easeIn, easeOut, beam, dot, rrectPath,
} from './draw.js';

const SERIF = 'Georgia, "Iowan Old Style", "Palatino Linotype", "Times New Roman", serif';
const OFF_BLACK = '#343231';
const OFF_WHITE = '#faf9f6';
export const DIVIDER = 4;   // CSS px between windows

const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const NEUTRAL = { main: '#a39b90', dark: '#6f685f', light: '#d8d2c8' };
const colorAt = (i) => (Number.isInteger(i) && i >= 0 ? PLAYER_COLORS[i % PLAYER_COLORS.length] : NEUTRAL);
// How strongly a zone is shaded in its owner's color, by theme. Pale snow takes a color easily;
// dark volcano rock needs more of it to show, and so, a little, do the grey-green moor and the
// brown-green farm.
const ZONE_FILL = { meadow: 0.17, desert: 0.17, snow: 0.16, volcano: 0.24, castle: 0.19, piggy: 0.19 };
// The bar over a building that is going up: sawdust and fresh planks, not health.
const BUILD_TINT = { main: '#e0b25a', light: '#fff1c9' };
const LIME = '#32cd32';      // the HUD's lime, for yes
const NO = '#e0453a';        // a polite red no
// The elementals' storm, for Static Shock.
const STORM = { main: '#9b6bff', deep: '#6a3fd1', light: '#d6c4ff', pale: '#f3edff' };
const HEX = '#c27bff';
const SHOCK_PASSES = [[12, STORM.main, 0.45], [5.5, STORM.light, 1], [2, '#ffffff', 1]];
// Walls: from a gate's middle to the middle of the first piece, along the ring, so the ends of the
// pieces tuck behind the gatehouse. And how long one piece takes to topple in a breach.
const WALL_GAP = 50;
const TUMBLE = 0.45;
// A frog stands in for a unit: scale 1 for a foot unit, more for a big one. Its top is about this high.
const FROG_TOP = -40;
const frogScale = (u) => clamp((u.radius || 12) / 12, 1, 1.5);
const isFrog = (u) => !!(u.status && u.status.frog > 0);
// The three newest factions. Full Moon's night is this blue, multiplied over the window with a
// little midnight laid on top, and it comes and goes over FADE seconds. Mom is MOM_SIZE world units
// wide, flies MOM_ALT up, and beats her wings in MOM_FRAMES pictures. The strip she scorched fades
// TRAIL_FADE seconds after she has gone. A net is drawn over a rooted unit a Wrangler caught in the
// last NET_SHOW seconds.
const MOON_Y = '#f6d76b';
const NIGHT = '#4a5aa6';
const NIGHT_SKY = '#1d2552';
// How deep that night is, by theme: the volcano's rock is dark already, and the moor nearly so.
const NIGHT_DEPTH = { meadow: 0.62, desert: 0.64, snow: 0.66, volcano: 0.42, castle: 0.56, piggy: 0.6 };
const FADE = 1;
const MOM_SIZE = 360, MOM_ALT = 230, MOM_FRAMES = 8;
const TRAIL_FADE = 2.5;
const NET_SHOW = 2;
const RAINBOW = ['#ff6b6b', '#ffa94d', '#ffe066', '#6fd08c', '#5cb4ff', '#a98cff'];
// Dungeons: the monster's health bar (it is purple, as far as anyone can tell from the eyes), the
// bar of a shut door filling as it restocks, and the wood of the sign with its name. A door's mound
// by theme: its earth, the earth in shade, and the stone round its doorway. Its cap is the theme's
// own ground.
const MONSTER = { main: '#8a63c9', light: '#d7c2ff' };
const RESTOCK = { main: '#7fc3e8', light: '#e3f5ff' };
const SIGN_WOOD = '#ecd3a0';
const GRASSY = new Set(['meadow', 'castle', 'piggy']);
const MOUND = {
  meadow: ['#8a6a4a', '#6b4f36', '#b9b3aa'], desert: ['#c99a5e', '#a77a44', '#d8c39a'], snow: ['#9a8574', '#7a6656', '#a9b4c2'],
  volcano: ['#4d3e3a', '#3a2e2a', '#8a7d78'], castle: ['#7d6a52', '#5f503e', '#a4a8a6'], piggy: ['#7a5a3e', '#5e4330', '#b9a98f'],
};
// The land: geese in a flock, pigs in a herd, sand in a storm, and the color of the warning rings,
// which are nobody's.
const GEESE = 7, PIGS = 12;
const SAND = '#d9bd85', SAND_LIGHT = '#f1dfb8';
const HAZARD_RING = '#efe9df';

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
  // Packed Lunch: a red lunch box with a handle, and a sandwich that will not quite fit in.
  lunch: () => sprite('m|lunch', 24, 22, 12, 12, (g) => {
    limb(g, [[-4, -5], [-4, -8], [4, -8], [4, -5]], 1.6, '#7a5236', { lw: 1.2 });
    paint(g, (c) => { c.moveTo(-6, -4); c.quadraticCurveTo(-1, -10, 5, -5); c.lineTo(4, -3); c.lineTo(-5, -3); c.closePath(); }, '#f0cd8a', { lw: 1.3, light: false });
    line(g, [[-5, -4.4], [4, -4.6]], '#6fbf4a', 1.4, { raw: true });
    rrect(g, -9, -4, 18, 11, 2.5, '#e0453a', { lw: 1.6, shade: '#b53328' });
    rrect(g, -2, -1.5, 4, 3, 0.8, '#f2c230', { lw: 1.1, light: false, shade: false });
  }),
  // Frightened by a Howl: three startled lines and a big drop of sweat.
  fear: () => sprite('m|fear', 26, 24, 12, 12, (g) => {
    for (const [x0, y0, x1, y1] of [[-8, -1, -11, -7], [-3, -3, -3.5, -10], [2, -1, 5, -7]]) {
      line(g, [[x0, y0], [x1, y1]], OUTLINE, 3.4, { raw: true });
      line(g, [[x0, y0], [x1, y1]], '#ffffff', 1.6, { raw: true });
    }
    paint(g, (c) => { c.moveTo(8, -3); c.quadraticCurveTo(12.5, 3, 11.5, 5.5); c.arc(8, 5.5, 3.5, 0, Math.PI); c.quadraticCurveTo(3.5, 3, 8, -3); c.closePath(); }, '#8fd3ff', { lw: 1.5, light: false, sd: 1 });
    circle(g, 6.8, 4.6, 0.9, '#ffffff', { outline: false, light: false, shade: false });
  }),
  // A Wolf in Sheep's Clothing nobody has noticed yet, for its own side: a tuft of wool with a
  // wolf's ears poking out.
  sneak: () => sprite('m|sneak', 24, 22, 12, 12, (g) => {
    for (const s of [-1, 1]) {
      rpoly(g, [[s * 1.5, -1], [s * 6.5, -10], [s * 8.5, -1]], 0.8, '#7d8aa5', { lw: 1.4 });
      rpoly(g, [[s * 3.6, -2], [s * 6.3, -7], [s * 7.2, -2]], 0.5, '#d99aa8', { outline: false, light: false, shade: false });
    }
    paint(g, (c) => blobPath(c, 0, 2.5, 9, 5.5, 7, 0.22, 3), '#f7f3e8', { lw: 1.5, shade: '#d8d1c2' });
    for (const x of [-3, 3]) circle(g, x, 2, 1.1, OUTLINE, { outline: false, light: false, shade: false });
  }),
  // A Wrangler's net, over a unit it caught: a dome of rope with weights round the bottom. Its
  // foot is the anchor; it is drawn 44 tall and scaled to the unit.
  net: () => sprite('m|net', 46, 52, 23, 47, (g) => {
    const dome = (c) => { c.moveTo(-19, 0); c.bezierCurveTo(-21, -30, -11, -44, 0, -44); c.bezierCurveTo(11, -44, 21, -30, 19, 0); c.closePath(); };
    g.save();
    g.beginPath(); dome(g); g.clip();
    g.fillStyle = 'rgba(232,216,176,0.12)';
    g.fillRect(-23, -47, 46, 52);
    g.lineCap = 'round';
    for (const [w, col] of [[2.4, 'rgba(43,36,32,0.55)'], [1.2, '#e8d8b0']]) {
      g.lineWidth = w; g.strokeStyle = col;
      g.beginPath();
      for (let i = -48; i <= 48; i += 8) { g.moveTo(i, 4); g.lineTo(i + 52, -48); g.moveTo(i, 4); g.lineTo(i - 52, -48); }
      g.stroke();
    }
    g.restore();
    g.beginPath(); g.moveTo(-19, 0); g.bezierCurveTo(-21, -30, -11, -44, 0, -44); g.bezierCurveTo(11, -44, 21, -30, 19, 0);
    g.lineWidth = 3.2; g.strokeStyle = OUTLINE; g.stroke();
    g.lineWidth = 1.6; g.strokeStyle = '#c9a874'; g.stroke();
    for (let x = -17; x <= 17; x += 8.5) circle(g, x, 0, 2.2, '#6f7a82', { lw: 1.2, light: false, sd: 0.6 });
    circle(g, 0, -45, 2.4, '#c9a874', { lw: 1.2, light: false, shade: false });
  }),
  // Stuck in a Mud Wallow: mud round the feet, and a drop or two flying.
  mud: () => sprite('m|mud', 44, 22, 22, 14, (g) => {
    paint(g, (c) => blobPath(c, 0, 3, 17, 5.5, 9, 0.22, 6), '#7a5a3e', { lw: 1.4, shade: '#5e4330', light: '#9a7654', sd: 1.4 });
    for (const [x, y, r] of [[-12, -5, 1.8], [11, -7, 1.5], [3, -9, 1.2]]) circle(g, x, y, r, '#7a5a3e', { lw: 1.1, light: false, shade: false });
  }),
  // A Sphinx's riddle: a big gold "?" over it, and small ones over whoever stopped to think.
  riddle: () => sprite('m|riddle', 40, 48, 20, 24, (g) => {
    g.font = `bold 42px ${SERIF}`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 7; g.strokeStyle = OUTLINE; g.strokeText('?', 0, 3);
    g.fillStyle = '#f2c94c'; g.fillText('?', 0, 3);
  }),
  think: () => sprite('m|think', 20, 24, 10, 12, (g) => {
    g.font = `bold 20px ${SERIF}`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 4.5; g.strokeStyle = OUTLINE; g.strokeText('?', 0, 2);
    g.fillStyle = '#fff3b0'; g.fillText('?', 0, 2);
  }),
  // Frozen stiff by a giant snowball: a block of ice round the unit, with frost on it. Its foot is
  // the anchor; it is drawn 44 tall and scaled to the unit, like the net.
  ice: () => sprite('m|ice', 48, 56, 24, 50, (g) => {
    const block = (c) => rrectPath(c, -20, -46, 40, 49, 7);
    g.beginPath(); block(g);
    g.fillStyle = 'rgba(196,232,255,0.42)'; g.fill();
    g.save(); g.beginPath(); block(g); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath(); g.moveTo(-20, -30); g.lineTo(-6, -46); g.lineTo(2, -46); g.lineTo(-20, -20); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(8, 3); g.lineTo(20, -10); g.lineTo(20, -4); g.lineTo(14, 3); g.closePath(); g.fill();
    g.restore();
    g.beginPath(); block(g);
    g.lineJoin = 'round';
    g.lineWidth = 3.2; g.strokeStyle = 'rgba(43,36,32,0.6)'; g.stroke();
    g.lineWidth = 1.8; g.strokeStyle = '#8fd0f4'; g.stroke();
    line(g, [[-13, -40], [-13, -30]], '#ffffff', 1.6, { raw: true });
    for (const [x, y, r] of [[12, -38, 1.6], [-10, -8, 1.3], [6, -22, 1.1]]) sparkle(g, x, y, r * 2.2, '#ffffff');
  }),
  // Dungeon armor: a little steel shield, worn next to the health bar.
  shield: () => sprite('m|shield', 16, 18, 8, 9, (g) => {
    paint(g, (c) => { c.moveTo(-5.5, -6.5); c.lineTo(5.5, -6.5); c.lineTo(5.5, -1); c.quadraticCurveTo(5, 4.5, 0, 7.5); c.quadraticCurveTo(-5, 4.5, -5.5, -1); c.closePath(); }, '#c9d3dd', { lw: 1.5, shade: '#9aa6b3', light: '#f2f6fa', sd: 1.4 });
    line(g, [[0, -5], [0, 5.5]], '#8d99a6', 1.2);
  }),
};
const MARK_ORDER = ['stun', 'fear', 'burn', 'slow', 'weak', 'haste', 'cheer', 'mend'];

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
  // A Mage's hex: a star of purple light with a short trail of sparks behind it. It wobbles in
  // flight (see drawProjectiles).
  hex: () => sprite('p|hex', 44, 28, 28, 14, (g) => {
    for (const [x, y, r, a] of [[-23, 1.5, 1.8, 0.4], [-17, -2, 2.5, 0.55], [-11, 1.5, 3.2, 0.75]]) {
      g.fillStyle = alpha(HEX, a); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    glow(g, 0, 0, 14, HEX, 0.8);
    star(g, 0, 0, 9, '#b46cf2', { lw: 1.6, rot: 0.2 });
    star(g, 0, 0, 4.6, '#efd9ff', { outline: false, light: false, shade: false, rot: 0.2 });
    sparkle(g, 0, 0, 3, '#ffffff');
  }),
  // The three newest factions' shots. Mud, with a drip or two trailing behind.
  mud: () => sprite('p|mud', 24, 16, 13, 8, (g) => {
    for (const [x, y, r] of [[-11, -1.5, 1.2], [-8, 1.8, 1.7]]) circle(g, x, y, r, '#7a5a3e', { lw: 1.1, light: false, shade: false });
    paint(g, (c) => blobPath(c, 0, 0, 5.8, 4.8, 6, 0.22, 4), '#7a5a3e', { lw: 1.5, shade: '#5e4330', light: '#9a7654' });
  }),
  // A turnip, leaves and all. It tumbles (SPINS), so the leaves go round after it.
  turnip: () => sprite('p|turnip', 26, 30, 13, 15, (g) => {
    for (const [a, c] of [[-0.55, '#5aa63f'], [0.05, '#6fb64a'], [0.6, '#8ed05c']]) {
      g.save(); g.translate(0, -4); g.rotate(a);
      soft(g, [[0, 0], [-3.2, -5], [0, -11.5], [3.2, -5]], c, { lw: 1.3 });
      g.restore();
    }
    const bulb = (c) => { c.moveTo(0, 9); c.bezierCurveTo(-8, 4, -7.5, -5, 0, -5); c.bezierCurveTo(7.5, -5, 8, 4, 0, 9); c.closePath(); };
    paint(g, bulb, '#f6eef8', { lw: 1.6, shade: '#e2d2ea', light: false });
    paint(g, (c) => { c.moveTo(-6.9, -1); c.bezierCurveTo(-6, -5.2, 6, -5.2, 6.9, -1); c.quadraticCurveTo(0, 2.2, -6.9, -1); c.closePath(); }, '#b65fb0', { outline: false, light: false, shade: false });
    paint(g, bulb, null, { lw: 1.6 });
    line(g, [[0, 9], [0.8, 12.5]], '#c9b8cc', 1.2);
  }),
  // A Wrangler's net, thrown open: rope in a ring, mesh across it, weights round the edge. It opens
  // as it flies (see drawProjectiles).
  net: () => sprite('p|net', 30, 30, 15, 15, (g) => {
    g.save();
    g.beginPath(); g.arc(0, 0, 10.5, 0, TAU); g.clip();
    g.fillStyle = 'rgba(232,216,176,0.18)';
    g.fillRect(-12, -12, 24, 24);
    for (const [w, col] of [[2, 'rgba(43,36,32,0.5)'], [1, '#e8d8b0']]) {
      g.lineWidth = w; g.strokeStyle = col;
      g.beginPath();
      for (let i = -12; i <= 12; i += 4.5) { g.moveTo(i, -12); g.lineTo(i, 12); g.moveTo(-12, i); g.lineTo(12, i); }
      g.stroke();
    }
    g.restore();
    g.beginPath(); g.arc(0, 0, 10.5, 0, TAU);
    g.lineWidth = 3.2; g.strokeStyle = OUTLINE; g.stroke();
    g.lineWidth = 1.6; g.strokeStyle = '#c9a874'; g.stroke();
    for (let i = 0; i < 8; i++) circle(g, Math.cos((i / 8) * TAU) * 10.5, Math.sin((i / 8) * TAU) * 10.5, 1.7, '#6f7a82', { lw: 1, light: false, shade: false });
  }),
  // A good stick, with a fork and one leaf. It goes end over end (SPINS).
  stick: () => sprite('p|stick', 32, 18, 16, 9, (g) => {
    limb(g, [[-12, 1.5], [0, 0], [12, -1]], 3, '#a8703d', { lw: 1.4 });
    limb(g, [[3, 0], [8, -5]], 2, '#a8703d', { lw: 1.2 });
    soft(g, [[8, -5], [10.5, -9], [13.5, -7], [11, -4]], '#6aa344', { lw: 1.1 });
  }),
  // A ball of breath, huffed: white, soft, curled up inside. It rolls (SPINS, slowly), and a few
  // smaller puffs trail it (see drawProjectiles).
  puff: () => sprite('p|puff', 30, 30, 15, 15, (g) => {
    paint(g, (c) => blobPath(c, 0, 0, 10, 9.4, 7, 0.14, 7), '#fbf8f0', { lw: 1.6, shade: '#ddd7cb', light: false, line: '#8f887f' });
    line(g, [[-5, 2], [-2.5, -3.5], [2.5, -3.5], [4.5, 0.5], [1.5, 3], [-1, 0.5]], '#c9c2b6', 1.4, { smooth: true });
  }),
  // A handful of glitter: sparkles in pink, gold, and lilac, a little apart.
  glitter: () => sprite('p|glitter', 36, 28, 18, 14, (g) => {
    for (const [x, y, r, c] of [[6, 0, 8.5, '#ff8fd0'], [-3, -6, 6, '#ffd23f'], [-4, 6, 5.4, '#b89cff'], [-11, -1, 4, '#ff8fd0'], [-15.5, 4, 3, '#ffd23f']]) {
      sparkle(g, x, y, r + 1.8, 'rgba(43,36,32,0.75)');
      sparkle(g, x, y, r, c);
      sparkle(g, x, y, r * 0.4, '#ffffff');
    }
  }),
};
// How fast each spinning shot turns, in radians a second. A goblin flails more slowly; a stick goes
// end over end; a puff only rolls.
const SPINS = { rock: 10, boulder: 10, cannonball: 10, acorn: 10, log: 10, stink: 10, pod: 10, goblin: 7, turnip: 8, stick: 16, puff: 3 };
const LOBBED = { rock: 1, cannonball: 1, acorn: 1, log: 1, stink: 1, pod: 1, goblin: 1, note: 1, mud: 1, turnip: 1, net: 1, stick: 1, puff: 1 };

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

// Where a gate would go, for the Wall card: a little arch on two posts.
const gateMark = (color) => sprite(`gatemark|${color}`, 34, 34, 17, 26, (g) => {
  g.fillStyle = 'rgba(25,18,14,0.3)';
  g.beginPath(); g.ellipse(0, 3, 14, 4, 0, 0, TAU); g.fill();
  for (const s of [-1, 1]) rrect(g, s * 9 - 3, -16, 6, 19, 1.5, color, { lw: 1.6 });
  paint(g, (c) => { c.moveTo(-12, -14); c.quadraticCurveTo(0, -30, 12, -14); c.lineTo(8, -13); c.quadraticCurveTo(0, -24, -8, -13); c.closePath(); }, color, { lw: 1.6 });
});

// Moonrise: the moon, early, pleased with everybody.
const moonPic = () => sprite('moon', 80, 80, 40, 40, (g) => {
  glow(g, 0, 0, 38, '#eef3ff', 0.7);
  circle(g, 0, 0, 22, '#fff6d8', { lw: 2.2, shade: '#e8dcb4', light: '#ffffff' });
  for (const [x, y, r] of [[-9, -8, 3.4], [8, 9, 2.6], [11, -6, 1.8]]) circle(g, x, y, r, '#eee2bc', { lw: 1.1, light: false, shade: false });
  for (const s of [-1, 1]) line(g, [[s * 7 - 3, -1], [s * 7, 1], [s * 7 + 3, -1]], OUTLINE, 1.5, { smooth: true });
  line(g, [[-5, 6], [0, 9], [5, 6]], OUTLINE, 1.5, { smooth: true });
  for (const s of [-1, 1]) { g.fillStyle = 'rgba(255,140,150,0.4)'; g.beginPath(); g.arc(s * 11, 4, 2.6, 0, TAU); g.fill(); }
});

// Full Moon: the Werewolves' own moon, in screen px.
const fullMoonPic = () => sprite('fullmoon', 132, 132, 66, 66, (g) => fullMoon(g, 120), 2);

// Mom, at one moment of a wing beat (0 to MOM_FRAMES - 1), facing right, MOM_SIZE wide.
const momPic = (i) => sprite(`mom|${i}`, MOM_SIZE + 40, MOM_SIZE * 0.7 + 40, (MOM_SIZE + 40) / 2, (MOM_SIZE * 0.7 + 40) / 2,
  (g) => momDragon(g, MOM_SIZE, i / MOM_FRAMES), 2);

// A hole in the ground, with its heap of dirt: where a wild nutria came up, or where a Hutch's guard
// lives.
const burrow = () => sprite('burrow', 40, 24, 20, 12, (g) => {
  paint(g, (c) => blobPath(c, 0, 1, 16, 7.5, 9, 0.18, 5), '#8a6a4a', { lw: 1.6, shade: '#6b4f36', light: '#a8865f', sd: 1.6 });
  ellipse(g, 0, 1.5, 9.5, 4.2, '#2e221b', { lw: 1.3, light: false, shade: false });
  for (const [x, y, r] of [[-15, -2, 2.2], [14, -1, 1.9], [9, -6, 1.6], [-8, -6, 1.5]]) circle(g, x, y, r, '#7a5a3e', { lw: 1.1, light: false, shade: false });
});

// One flame of the fire Mom leaves behind her. Its foot is the anchor.
const flame = () => sprite('flame', 28, 40, 14, 37, (g) => {
  paint(g, (c) => { c.moveTo(0, 0); c.bezierCurveTo(-12, -1, -11, -14, -3, -26); c.bezierCurveTo(-2, -18, 3, -19, 2, -33); c.bezierCurveTo(12, -22, 13, -4, 0, 0); c.closePath(); }, '#ff8a2a', { lw: 1.8, shade: '#e25a1c' });
  paint(g, (c) => { c.moveTo(0, -2); c.bezierCurveTo(-6, -3, -5, -10, 0, -17); c.bezierCurveTo(5, -10, 6, -3, 0, -2); c.closePath(); }, '#ffe08a', { outline: false, light: false, shade: false });
});

// Vines wrapped round a building (Overgrowth), w wide and h tall, the base at the anchor. A few
// strands climb and cross, with leaves along them.
function vineWrap(w, h) {
  return sprite(`vines|${w}|${h}`, w + 16, h + 16, (w + 16) / 2, h + 8, (g) => {
    const strands = 7;
    for (let i = 0; i < strands; i++) {
      const x0 = -w / 2 + (w * (i + 0.5)) / strands, lean = (i % 2 ? 1 : -1) * w * 0.22;
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        pts.push([x0 + lean * t + Math.sin(t * 7 + i * 1.9) * w * 0.06, -h * t * (0.75 + 0.25 * hash(i * 3 + 1))]);
      }
      limb(g, pts, 3.4, '#5b8a2e', { smooth: true, lw: 1.5, light: '#8ed05c' });
      for (let k = 1; k < pts.length; k += 1) {
        const [x, y] = pts[k], s = (k + i) % 2 ? 1 : -1;
        g.save(); g.translate(x + s * 4, y); g.rotate(s * 0.7 + hash(i * 7 + k) * 0.6 - 0.3);
        soft(g, [[-5, 0], [-1.5, -3.6], [4.5, -1.5], [5, 0], [1.5, 3], [-2.5, 2.2]], k % 3 ? '#6fb64a' : '#8ed05c', { lw: 1.2 });
        g.restore();
      }
    }
    // A few blossoms, because vines are like that.
    for (let i = 0; i < 4; i++) {
      const x = (hash(i * 13 + 5) - 0.5) * w * 0.8, y = -h * (0.2 + 0.6 * hash(i * 17 + 2));
      for (let p = 0; p < 5; p++) circle(g, x + Math.cos((p / 5) * TAU) * 2.4, y + Math.sin((p / 5) * TAU) * 2.4, 1.8, '#ffb0c8', { lw: 0.9, light: false, shade: false });
      circle(g, x, y, 1.3, '#ffe08a', { outline: false, light: false, shade: false });
    }
  });
}

// ---- dungeons ----------------------------------------------------------------------------------
// A door, in world units, its foot (the middle of the doorstep) at the anchor, facing south (see
// DOOR in fx.js for where its parts are). The mound is one picture for each theme; what stands in
// its doorway is drawn over it, by the dungeon's state.

const doorHole = (c, inset = 0) => {
  const H = DOOR.half - inset, S = DOOR.spring;
  c.moveTo(-H, 2); c.lineTo(-H, S); c.arc(0, S, H, Math.PI, 0); c.lineTo(H, 2); c.closePath();
};

// A mound of earth with a stone doorway in it, a lantern by the door, and a mailbox, because the
// monster gets letters. Its cap is the theme's ground: grass, sand, snow, ash, moor, or farm.
function doorMound(T) {
  const id = T && T.id && MOUND[T.id] ? T.id : 'meadow';
  const [earth, earthDark, stone] = MOUND[id];
  const top = T && T.ground ? T.ground : '#86bf5d', topLight = T && T.light ? T.light : shade(top, 0.15);
  const w = DOOR.w + 24, h = DOOR.h + 50;
  return sprite(`door|${id}`, w, h, w / 2, DOOR.h + 20, (g) => {
    const H = DOOR.half, S = DOOR.spring;
    g.fillStyle = 'rgba(25,18,14,0.28)';
    g.beginPath(); g.ellipse(4, 6, 98, 15, 0, 0, TAU); g.fill();
    const hill = (c) => {
      c.moveTo(-94, 6); c.bezierCurveTo(-93, -42, -58, -98, 0, -100); c.bezierCurveTo(58, -98, 93, -42, 94, 6);
      c.quadraticCurveTo(0, 15, -94, 6); c.closePath();
    };
    paint(g, hill, earth, { lw: 2.4, shade: earthDark, sd: 7, light: false });
    // Its cap, with a lumpy hem, and a few tufts.
    g.save(); g.beginPath(); hill(g); g.clip();
    g.fillStyle = shade(top, -0.12);
    g.beginPath(); g.ellipse(2, -92, 108, 58, 0, 0, TAU); g.fill();
    g.fillStyle = top;
    g.beginPath(); g.ellipse(0, -96, 106, 56, 0, 0, TAU);
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (0.04 + i * 0.092);
      g.moveTo(Math.cos(a) * 104 + 10, -96 + Math.sin(a) * 56);
      g.arc(Math.cos(a) * 104, -96 + Math.sin(a) * 56, 10, 0, TAU);
    }
    g.fill();
    g.fillStyle = topLight;
    g.beginPath(); g.ellipse(-22, -86, 46, 9, -0.12, 0, TAU); g.fill();
    g.restore();
    paint(g, hill, null, { lw: 2.4 });
    // Tufts of grass, on a grassy cap.
    if (GRASSY.has(id)) for (const [x, y] of [[-60, -58], [-30, -84], [44, -70], [66, -40], [12, -92]]) {
      line(g, [[x - 3.5, y], [x - 1.5, y - 5]], shade(top, -0.3), 1.2);
      line(g, [[x, y], [x, y - 6.5]], shade(top, -0.3), 1.2);
      line(g, [[x + 3.5, y], [x + 1.5, y - 5]], shade(top, -0.3), 1.2);
    }
    for (const [x, y, r] of [[-70, -8, 3.4], [-56, -2, 2.4], [62, -6, 2.8], [-80, -22, 2.2]]) circle(g, x, y, r, shade(earth, 0.25), { lw: 1.2, light: false, shade: false });
    // The stones round the doorway, the dark of it, a keystone, and a doorstep.
    const frame = (c) => { c.moveTo(-H - 11, 3); c.lineTo(-H - 11, S); c.arc(0, S, H + 11, Math.PI, 0); c.lineTo(H + 11, 3); c.closePath(); };
    paint(g, frame, stone, { lw: 2.2, sd: 3 });
    g.lineCap = 'round';
    g.strokeStyle = shade(stone, -0.35); g.lineWidth = 1.2;
    g.beginPath();
    for (let i = 1; i < 7; i++) {
      const a = Math.PI + (i / 7) * Math.PI;
      g.moveTo(Math.cos(a) * H, S + Math.sin(a) * H); g.lineTo(Math.cos(a) * (H + 11), S + Math.sin(a) * (H + 11));
    }
    for (const s of [-1, 1]) for (const y of [-11, -26]) { g.moveTo(s * H, y); g.lineTo(s * (H + 11), y); }
    g.stroke();
    paint(g, doorHole, '#1e1713', { lw: 2, shade: false, light: false });
    rpoly(g, [[-7, S - H - 14], [7, S - H - 14], [5, S - H + 1], [-5, S - H + 1]], 1, shade(stone, 0.1), { lw: 1.8 });
    rrect(g, -H - 9, -1, (H + 9) * 2, 7, 2, shade(stone, -0.08), { lw: 1.8 });
    // A lantern on a hook, left of the door.
    limb(g, [[-H - 11, -58], [-H - 22, -58], [-H - 22, -53]], 1.6, '#4a4040', { lw: 1 });
    rrect(g, -H - 27, -53, 10, 13, 2.2, '#3d3734', { lw: 1.4, light: false });
    rrect(g, -H - 25, -51, 6, 8.5, 1.2, '#ffd36a', { outline: false, light: false, shade: false });
    // A mailbox on a post, right of the door, flag up.
    limb(g, [[68, 9], [68, -18]], 3, '#8a5a34');
    paint(g, (c) => { c.moveTo(56, -16); c.lineTo(56, -28); c.quadraticCurveTo(56, -36, 66, -36); c.lineTo(72, -36); c.quadraticCurveTo(82, -36, 82, -28); c.lineTo(82, -16); c.closePath(); }, '#4a7fc0', { lw: 1.8, sd: 2 });
    ellipse(g, 56, -24, 2.6, 6, shade('#4a7fc0', -0.25), { lw: 1.4, light: false, shade: false });
    limb(g, [[80, -24], [80, -40]], 1.6, '#7a7070', { lw: 1 });
    rrect(g, 80, -41, 7, 5, 1, '#e0453a', { lw: 1.2, light: false, shade: false });
  });
}

// What stands in the doorway: the door, shut (planks, iron bands, a ring to knock with, and a
// keyhole), or swung open toward us on its hinges.
const doorLeaf = (open) => sprite(`doorleaf|${open ? 1 : 0}`, 90, 90, 50, 80, (g) => {
  const H = DOOR.half, S = DOOR.spring, WOOD = '#9a6a3e', BAND = '#4a4446';
  if (open) {
    const leaf = (c) => { c.moveTo(-H, 3); c.lineTo(-H, S - 16); c.quadraticCurveTo(-H - 8, S - 22, -H - 19, S - 15); c.lineTo(-H - 20, 9); c.closePath(); };
    paint(g, leaf, WOOD, { lw: 2, shade: shade(WOOD, -0.25), sd: 4, light: false });
    for (const y of [-10, -44]) line(g, [[-H, y], [-H - 20, y + 4]], BAND, 2.6);
    return;
  }
  paint(g, (c) => doorHole(c, 1.5), WOOD, { lw: 2, sd: 3 });
  g.save(); g.beginPath(); doorHole(g, 1.5); g.clip();
  g.strokeStyle = shade(WOOD, -0.3); g.lineWidth = 1.2;
  g.beginPath(); for (const x of [-12, 0, 12]) { g.moveTo(x, 2); g.lineTo(x, DOOR.top); } g.stroke();
  for (const y of [-14, -48]) {
    g.fillStyle = BAND; g.fillRect(-H, y - 2.6, H * 2, 5.2);
    g.fillStyle = '#8d8790'; for (const x of [-18, -6, 6, 18]) { g.beginPath(); g.arc(x, y, 1, 0, TAU); g.fill(); }
  }
  g.restore();
  paint(g, (c) => doorHole(c, 1.5), null, { lw: 2 });
  // A ring to knock with, and the keyhole everything comes out of.
  g.lineWidth = 3.2; g.strokeStyle = OUTLINE; g.beginPath(); g.arc(-10, -28, 4.6, 0, TAU); g.stroke();
  g.lineWidth = 1.6; g.strokeStyle = '#c9971c'; g.stroke();
  const [kx, ky] = DOOR.key;
  circle(g, kx, ky - 1.6, 2.4, '#16110e', { outline: false, light: false, shade: false });
  rpoly(g, [[kx - 1.6, ky - 1], [kx + 1.6, ky - 1], [kx + 2.4, ky + 4], [kx - 2.4, ky + 4]], 0.4, '#16110e', { outline: false, light: false, shade: false });
});

// Warm light down the tunnel behind an open door: somebody is home.
const doorGlow = () => sprite('doorglow', 60, 76, 30, 72, (g) => {
  g.save(); g.beginPath(); doorHole(g); g.clip();
  const gr = g.createRadialGradient(0, -6, 2, 0, -12, 44);
  gr.addColorStop(0, 'rgba(255,222,140,0.95)');
  gr.addColorStop(0.45, 'rgba(255,150,60,0.55)');
  gr.addColorStop(1, 'rgba(120,60,30,0)');
  g.fillStyle = gr;
  g.fillRect(-DOOR.half, DOOR.top - 2, DOOR.half * 2, -DOOR.top + 6);
  g.restore();
});

// A welcome mat, flat in front of an open door. The monster is very polite. Its top middle is the anchor.
const welcomeMat = () => sprite('mat', 64, 24, 32, 6, (g) => {
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) line(g, [[s * 24, -2 + i * 2.6], [s * 27.5, -2 + i * 2.6]], '#d9b98a', 1.1);
  rrect(g, -24, -4, 48, 14, 2, '#b8432f', { lw: 1.6, light: false, sd: 1.5 });
  rrect(g, -21, -2, 42, 10, 1.5, '#cf5a40', { outline: false, light: false, shade: false });
  g.fillStyle = '#f6e7c6';
  g.font = `bold 6px ${SERIF}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('WELCOME', 0, 3.2, 40);
});

// A shut door, boarded up while the dungeon restocks, with a sign on a nail.
const boards = () => sprite('boards', 100, 90, 50, 80, (g) => {
  const H = DOOR.half;
  beam(g, -H - 9, -56, H + 9, -12, 7, '#b07a45', { grain: true });
  beam(g, -H - 9, -14, H + 9, -52, 7, '#a8703d', { grain: true });
  for (const [x, y] of [[-H - 5, -54], [H + 5, -14], [-H - 5, -16], [H + 5, -50]]) dot(g, x, y, 1.2, '#3a3330');
  line(g, [[-12, -48], [0, -60], [12, -48]], OUTLINE, 1);
  dot(g, 0, -60, 1.4, '#3a3330');
  rrect(g, -20, -49, 40, 15, 2, '#f6e7c6', { lw: 1.6 });
  g.fillStyle = '#7a3b2a';
  g.font = `bold 6.4px ${SERIF}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('BACK SOON', 0, -41.2, 36);
});

// A tag on a busy door's nail, like a hotel's. Its string's top is the anchor.
const busyTag = () => sprite('busytag', 30, 26, 15, 4, (g) => {
  dot(g, 0, 0, 1.2, '#3a3330');
  line(g, [[-5, 6], [0, 0], [5, 6]], OUTLINE, 1);
  rrect(g, -10, 5, 20, 11, 2, '#ffe08a', { lw: 1.4 });
  g.fillStyle = '#7a3b2a';
  g.font = `bold 6px ${SERIF}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('BUSY', 0, 11, 18);
});

// ---- the land ------------------------------------------------------------------------------------

// A goose, side on, facing right, its feet at the anchor. Frames: 0 and 1 strut, 2 pecks, 3 and 4
// fly (wings up, wings down). Geese are white, loud, and sure of themselves.
const goosePic = (f) => sprite(`goose|${f}`, 64, 64, 30, 52, (g) => {
  const W = '#fbfbf6', SH = '#dcd9cf', ORANGE = '#f29a2e';
  const fly = f >= 3, peck = f === 2;
  if (fly) limb(g, [[-6, -14], [-14, -12]], 2, ORANGE, { lw: 1.1 });
  else {
    const s = f === 1 ? 1 : -1;
    for (const [hx, d] of [[-3, s], [4, -s]]) {
      limb(g, [[hx, -10], [hx + d * 3, -1]], 2, ORANGE, { lw: 1.2 });
      ellipse(g, hx + d * 3 + 2, 0, 4, 1.8, ORANGE, { lw: 1.1, light: false, shade: false });
    }
  }
  rpoly(g, [[-15, -19], [-25, -23], [-17, -12]], 1, W, { lw: 1.4, shade: false, light: false });
  soft(g, [[-19, -17], [-12, -24], [4, -25], [13, -19], [11, -11], [-2, -8], [-15, -10]], W, { lw: 1.8, shade: SH, light: false });
  if (peck) {
    limb(g, [[9, -20], [16, -13], [19, -6]], 6.5, W, { smooth: true, lw: 1.6 });
    circle(g, 20, -5, 4.6, W, { lw: 1.4, shade: false, light: false });
    rpoly(g, [[22, -7], [29, -1], [22, -2]], 0.6, ORANGE, { lw: 1.2, light: false });
    dot(g, 20.5, -7, 0.9, OUTLINE);
  } else {
    limb(g, [[9, -20], [12, -30], [12, -38]], 6, W, { smooth: true, lw: 1.6 });
    circle(g, 14, -40, 4.8, W, { lw: 1.4, shade: false, light: false });
    rpoly(g, [[17, -42], [25, -39.5], [17, -37]], 0.6, ORANGE, { lw: 1.2, light: false });
    dot(g, 15, -41.5, 0.9, OUTLINE);
  }
  if (fly) {
    const pts = f === 3 ? [[-9, -20], [-6, -44], [6, -52], [6, -36], [3, -21]] : [[-9, -18], [-4, -4], [8, 3], [7, -12], [3, -20]];
    soft(g, pts, '#f3f1ea', { lw: 1.6, shade: SH, light: false });
  } else soft(g, [[-12, -18], [-2, -22], [7, -18], [-2, -13]], '#f0eee6', { lw: 1.3, shade: false, light: false });
});

// A pig at a gallop, side on, facing right, its feet at the anchor. Four frames: the legs go round,
// and the ears flap. One of them has been in the mud. They all have.
const pigPic = (f) => sprite(`pig|${f}`, 66, 54, 30, 46, (g) => {
  const PINK = '#f6a7b9', DARK = '#df869c', SNOUT = '#f08aa4', HOOF = '#6b4f4a';
  const sw = [[-0.55, 0.5, 0.45, -0.5], [-0.15, 0.2, 0.1, -0.15], [0.5, -0.55, -0.5, 0.45], [0.15, -0.2, -0.15, 0.1]][f & 3];
  for (const [hx, a, far] of [[-9, sw[1], 1], [11, sw[3], 1], [-13, sw[0], 0], [7, sw[2], 0]]) {
    const fx = hx + Math.sin(a) * 9, fy = -1 - (1 - Math.cos(a)) * 3;
    limb(g, [[hx, -11], [fx, fy]], 3.8, far ? DARK : PINK, { lw: 1.3 });
    ellipse(g, fx, fy + 0.6, 2.2, 1.4, HOOF, { lw: 0.9, light: false, shade: false });
  }
  line(g, [[-18, -19], [-22, -23], [-25, -20], [-22, -17], [-23, -22]], DARK, 1.6, { smooth: true });
  ellipse(g, 0, -17, 18.5, 10.5, PINK, { lw: 1.8, shade: DARK });
  ellipse(g, -7, -12, 4.5, 2.6, '#9a7654', { outline: false, light: false, shade: false });
  circle(g, 16, -21, 7.6, PINK, { lw: 1.6, shade: DARK });
  ellipse(g, 23.5, -19.5, 3, 3.8, SNOUT, { lw: 1.3, light: false });
  for (const y of [-21, -18]) dot(g, 24.4, y, 0.7, '#8a4a5a');
  dot(g, 18.4, -24, 1.1, OUTLINE);
  const ear = [-0.7, -0.25, 0.35, -0.1][f & 3];
  g.save(); g.translate(12.5, -27); g.rotate(ear);
  rpoly(g, [[-3.4, 1], [3, 1], [-0.5, -8]], 0.8, DARK, { lw: 1.2, light: false });
  g.restore();
});

// A tumbleweed: a ball of dry twigs, going wherever the wind says.
const tumbleweed = () => sprite('tumbleweed', 40, 40, 20, 20, (g) => {
  g.lineCap = 'round';
  for (const [w, c] of [[3.2, 'rgba(43,36,32,0.7)'], [1.6, '#b08a52']]) {
    g.lineWidth = w; g.strokeStyle = c;
    g.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = hash(i * 3.7) * TAU, d = 4 + hash(i * 5.1) * 6, r = 6 + hash(i * 7.3) * 6;
      const cx = Math.cos(a) * d, cy = Math.sin(a) * d, a0 = hash(i * 9.9) * TAU;
      g.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
      g.arc(cx, cy, r, a0, a0 + 3.6);
    }
    g.stroke();
  }
});

// The volcano's fireball, flying right, its flames trailing behind it.
const fireballPic = () => sprite('fireball', 124, 64, 88, 32, (g) => {
  const tail = (c, w, len) => { c.moveTo(2, -w); c.quadraticCurveTo(-len * 0.45, -w * 0.8, -len, 0); c.quadraticCurveTo(-len * 0.45, w * 0.8, 2, w); c.closePath(); };
  for (const [w, len, col] of [[17, 84, 'rgba(255,138,42,0.45)'], [12, 62, 'rgba(255,190,70,0.75)'], [6, 40, 'rgba(255,242,176,0.95)']]) {
    g.beginPath(); tail(g, w, len); g.fillStyle = col; g.fill();
  }
  glow(g, 0, 0, 30, '#ff8a2a', 0.7);
  for (const s of [-1, 1]) paint(g, (c) => { c.moveTo(-3, s * 12); c.quadraticCurveTo(-18, s * 15, -28, s * 6); c.quadraticCurveTo(-15, s * 8, -4, s * 4); c.closePath(); }, '#ffa13a', { lw: 1.6, light: false, shade: false });
  paint(g, (c) => blobPath(c, 0, 0, 15, 14, 8, 0.14, 4), '#ff7a2a', { lw: 2.2, shade: '#d9481c', light: '#ffd27a' });
  circle(g, -2, -2, 6.5, '#ffe08a', { outline: false, light: false, shade: false });
});

// The giant snowman's giant snowball, with a twig in it. From his arm, probably.
const bigSnowball = () => sprite('bigsnowball', 64, 64, 32, 32, (g) => {
  limb(g, [[8, -18], [14, -29], [19, -31]], 1.8, '#7a5236', { lw: 1 });
  circle(g, 0, 0, 24, '#fbfdff', { lw: 2.4, shade: '#c9d9eb', light: false, sd: 6 });
  for (const [x, y, r] of [[-8, -7, 3], [7, 8, 2.4], [11, -9, 2], [-11, 9, 1.8]]) circle(g, x, y, r, '#e3ecf6', { outline: false, light: false, shade: false });
});

// A soft round haze, thickest in the middle: sand in a storm, or a bank of fog.
const haze = (color) => sprite(`haze|${color}`, 128, 128, 64, 64, (g) => {
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 64);
  gr.addColorStop(0, alpha(color, 0.92));
  gr.addColorStop(0.55, alpha(color, 0.72));
  gr.addColorStop(1, alpha(color, 0));
  g.fillStyle = gr;
  g.beginPath(); g.arc(0, 0, 64, 0, TAU); g.fill();
}, 2);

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
  // night: how dark Full Moon has made the world (0 to 1). flights: Mom's flights being drawn (the
  // strip she scorched stays a while after her). doors: dungeon doors drawn this frame, in every
  // window. critters: geese and pigs drawn. fog: how thick the fog is (0 to 1).
  const stats = {
    units: 0, buildings: 0, props: 0, pieces: 0, projectiles: 0, particles: 0, windows: 0, ms: 0, worldMs: 0, night: 0, flights: 0,
    doors: 0, critters: 0, fog: 0,
  };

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
  // Walls. Each zone's plan (game.wallPlan), and where the pieces stand round it for a faction,
  // worked out once a game. Then, reused every window: what each wall in sight looks like now, and
  // the units to draw again over the wall piece in front of them.
  let plans = [];
  const layouts = new Map();          // faction -> [zone index] -> { x, y, r, pieces, sorted, box } or null
  const wallLooks = [];
  const ghostAt = new Map();          // unit -> index in the list of the frontmost piece hiding it
  const ghostQ = [];                  // [{ i, u }], by i
  const pOpts = { built: 1, hurt: 0, variant: 0, scale: 1, alpha: 1 };
  const lunchOn = [];                 // player id -> Packed Lunch is out, this frame
  const wrapSeen = new Map();         // building id -> when it was first seen in vines
  // The three newest factions, looked at once a frame (begin): how strongly each player's Full Moon
  // is up (0 to 1, fading in and out) and the darkest night of them, the Sphinxes and Mud Wallows at
  // work, and the Rainbows, whose arcs are drawn in the air. Mom's flights are kept a while after
  // she has gone, so the strip she scorched can fade. A Nutria Swarm's holes are where its nutria
  // first stood.
  const moonOn = [];                  // player id -> 0..1
  let night = 0;
  const riddlers = [];                // Sphinx buildings
  const wallows = [];                 // Mud Wallow buildings
  const air = [];                     // rainbow areas
  const trails = [];                  // { id, fromX, fromY, heading, length, speed, r, d, gone, seen }
  const holeCache = new WeakMap();    // swarm area -> [x, y, x, y, ...]
  let viewTeam = null;                // the team of the window being drawn (null: nobody's window)
  // Scenery in a wall's line. terrain.js keeps props off a zone's edge, but a wall stands
  // RULES.wall.pad farther out, so a tree or a rock could stand up through it. Once a zone has had
  // a wall this game, the props along its ring are gone for good: the builders cleared the way.
  const walledOnce = new Set();       // zone indexes that have had a wall this game
  const cleared = new Set();          // the props taken away for a wall
  const WALL_CLEAR = 34;              // world units each side of the ring, plus half a prop's radius
  // The land, looked at once a frame (begin): sandstorms (drawn over everybody), and the geese and
  // pigs, kept a little after their area has gone so the geese can fly off and the pigs run on.
  // Where the volcano and the snowman throw from, worked out once a game (see throwPoint).
  const storms = [];                  // sandstorm areas
  const wild = [];                    // { id, kind: 'geese' | 'stampede', a (the area), gone, seen }
  const critters = [];                // reused, for the sorted list: { kind, x, y, z, frame, face, alpha }
  let throwers = { fire: null, snow: null };
  let fog = 0;                        // how thick the fog is this frame, 0 to 1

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

  // Takes away the props whose foot is in zone zi's wall's line.
  function clearWallLine(zi) {
    const plan = plans[zi];
    if (!terrain || !plan || !(plan.r > 0) || !Number.isFinite(plan.x)) return;
    for (const p of terrain.props) {
      if (Math.abs(Math.hypot(p.x - plan.x, p.y - plan.y) - plan.r) < WALL_CLEAR + 0.5 * (p.r || 0)) cleared.add(p);
    }
  }

  function entry(i) {
    let e = pool[i];
    if (!e) { e = { y: 0, t: 0, o: null, w: null }; pool[i] = e; }
    return e;
  }

  // Where a zone's wall pieces stand, for a faction: round the ring between the gates, a step apart,
  // the first and last WALL_GAP from each gate (see ringLayout in tools/gallery.html). variant is
  // the piece's place, so neighbors differ. sorted is pieces and gates by y, for the ghost of a wall.
  function layoutOf(zi, faction) {
    let byZone = layouts.get(faction);
    if (!byZone) { byZone = []; layouts.set(faction, byZone); }
    let L = byZone[zi];
    if (L !== undefined) return L;
    L = null;
    const plan = plans[zi];
    if (plan && plan.r > 0 && Number.isFinite(plan.x)) {
      const box = wallPieceBox(faction);
      const step = box.step > 0 ? box.step : 40, r = plan.r;
      const gates = plan.gates.map((c) => Math.atan2(c.y - plan.y, c.x - plan.x)).sort((a, b) => a - b);
      const pieces = [];
      const add = (a, v) => pieces.push({ a, v, x: plan.x + Math.cos(a) * r, y: plan.y + Math.sin(a) * r });
      if (!gates.length) {
        const n = Math.max(3, Math.round((TAU * r) / step));
        for (let i = 0; i < n; i++) add((i / n) * TAU, i);
      } else {
        gates.forEach((g0, i) => {
          const g1 = i + 1 < gates.length ? gates[i + 1] : gates[0] + TAU;
          const a0 = g0 + WALL_GAP / r, a1 = g1 - WALL_GAP / r;
          if (a1 <= a0) return;
          const n = Math.ceil(((a1 - a0) * r) / step);
          for (let k = 0; k <= n; k++) add(a0 + ((a1 - a0) * k) / n, i * 7 + k);
        });
      }
      const sorted = [...pieces, ...plan.gates.map((c) => ({ gate: true, x: c.x, y: c.y }))].sort((a, b) => a.y - b.y);
      L = { x: plan.x, y: plan.y, r, pieces, sorted, box };
    }
    byZone[zi] = L;
    return L;
  }

  // How a wall looks now, in a reused object: whose, how far up, how hurt (its worst gate), and,
  // for one coming down, its breach (fall).
  function lookAt(i, faction, ci, built, hurt, fall, box) {
    let o = wallLooks[i];
    if (!o) { o = {}; wallLooks[i] = o; }
    o.faction = faction; o.ci = ci; o.built = built; o.hurt = hurt; o.fall = fall; o.box = box;
    return o;
  }

  function wallHurt(g, w) {
    let worst = 0;
    for (const id of w.gates) {
      const b = g.buildingById(id);
      if (!b) continue;
      const built = Number.isFinite(b.built) ? b.built : 1;
      const expect = b.maxHp * (built >= 1 ? 1 : RULES.buildStartHp + (1 - RULES.buildStartHp) * built);
      const h = expect > 0 ? clamp(1 - b.hp / expect, 0, 1) : 0;
      if (h > worst) worst = h;
    }
    return worst;
  }

  // The top of a unit as drawn now: a frog is short.
  const headOf = (u) => (isFrog(u) ? FROG_TOP * frogScale(u) : topOf(u.faction, u.type, false));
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
    layouts.clear(); wrapSeen.clear(); walledOnce.clear(); cleared.clear();
    trails.length = 0; air.length = 0; riddlers.length = 0; wallows.length = 0; moonOn.length = 0; night = 0;
    storms.length = 0; wild.length = 0; fog = 0;
    fx = createFx({ seed, theme: game && game.map ? game.map.theme : 'meadow' });
    plans = game && typeof game.wallPlan === 'function' && Array.isArray(game.zones) ? game.zones.map((z, i) => game.wallPlan(i)) : [];
    if (!game) return;
    throwers = {
      fire: throwPoint(game.map, RULES.effects.fireballs.landmark),
      snow: throwPoint(game.map, RULES.effects.snowballs.landmark),
    };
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
    stats.units = 0; stats.buildings = 0; stats.props = 0; stats.pieces = 0; stats.projectiles = 0; stats.windows = 0; stats.worldMs = 0;
    stats.doors = 0; stats.critters = 0;
    fenced('effects', () => fx.step(Number.isFinite(dt) ? dt : 0, game));
    colors = game ? game.players.map((p) => (Number.isInteger(p.color) ? p.color : p.id)) : [];
    lunchOn.length = 0;
    if (game) for (const p of game.players) lunchOn.push(!!(p.super && p.super.id === 'lunch' && p.super.active > 0));
    fenced('newest', () => lookAround(game));
    fenced('land', () => lookAtLand(game));
    stats.night = night; stats.flights = trails.length; stats.fog = fog;
    if (wrapSeen.size) for (const id of wrapSeen.keys()) { const b = game && game.buildingById ? game.buildingById(id) : null; if (!b || !(b.wrapT > 0)) wrapSeen.delete(id); }
    if (game && game.spots) for (const s of game.spots) if (s.building !== null && s.building !== undefined) wasBuilt.add(s.index);
    if (game && game.walls && game.walls.length) {
      for (const w of game.walls) {
        if (w && Number.isInteger(w.zone) && !walledOnce.has(w.zone)) { walledOnce.add(w.zone); clearWallLine(w.zone); }
      }
    }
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

  // Once a frame: what the three newest factions have going on (see moonOn and the rest above).
  function lookAround(g) {
    moonOn.length = 0; night = 0;
    riddlers.length = 0; wallows.length = 0; air.length = 0;
    for (const t of trails) t.seen = false;
    if (g) {
      for (const p of g.players) {
        const sp = p.super;
        let m = 0;
        if (sp && sp.id === 'moon' && sp.active > 0) {
          const dur = FACTIONS[p.faction] && FACTIONS[p.faction].super.duration > 0 ? FACTIONS[p.faction].super.duration : sp.active;
          m = clamp(Math.min(sp.active / FADE, (dur - sp.active) / FADE), 0, 1);
        }
        moonOn.push(m);
        if (m > night) night = m;
      }
      for (const b of g.buildings) {
        const tr = b.def && b.def.traits;
        if (!tr || b.dead || !(b.built >= 1) || b.wrapT > 0) continue;
        if (tr.riddle) riddlers.push(b);
        else if (tr.mire) wallows.push(b);
      }
      for (const a of g.areas) {
        if (!a || a.cancelled) continue;
        if (a.kind === 'rainbow') air.push(a);
        else if (a.kind === 'swarm') holesOf(a, g);
        else if (a.kind === 'dragon' && Number.isFinite(a.fromX) && Number.isFinite(a.heading)) trailOf(a);
      }
    }
    // Mom has gone: the strip she scorched fades, and then it is forgotten.
    for (let i = trails.length - 1; i >= 0; i--) {
      const t = trails[i];
      if (t.seen) continue;
      if (t.gone < 0 || t.gone > time) { t.gone = time; t.d = t.length; }
      if (time - t.gone > TRAIL_FADE) trails.splice(i, 1);
    }
  }

  // Mom's flight, by the area that flies her.
  function trailOf(a) {
    let t = null;
    for (const o of trails) if (o.id === a.id) { t = o; break; }
    if (!t) {
      t = { id: a.id, fromX: a.fromX, fromY: a.fromY, heading: a.heading, length: a.length > 0 ? a.length : 1, speed: a.speed > 0 ? a.speed : 400, r: a.r > 0 ? a.r : 90, d: 0, gone: -1, seen: true };
      trails.push(t);
    }
    if (Number.isFinite(a.d)) t.d = clamp(a.d, 0, t.length);
    t.seen = true;
    t.gone = -1;
    return t;
  }

  // Where a Nutria Swarm's holes are: the posts its nutria were given, kept from the first look.
  function holesOf(a, g) {
    let h = holeCache.get(a);
    if (h) return h;
    h = [];
    for (const id of Array.isArray(a.units) ? a.units : []) {
      const u = g.unitById ? g.unitById(id) : null;
      const at = u && u.post && Number.isFinite(u.post.x) ? u.post : u;
      if (at && Number.isFinite(at.x) && Number.isFinite(at.y)) h.push(at.x, at.y);
    }
    holeCache.set(a, h);
    return h;
  }

  // Once a frame: the land's sandstorms, its geese and pigs (and those just gone), and the fog.
  function lookAtLand(g) {
    storms.length = 0;
    fog = fogLevel(g);
    for (const w of wild) w.seen = false;
    if (g) {
      for (const a of g.areas) {
        if (!a || a.cancelled || !Number.isFinite(a.x) || !Number.isFinite(a.y) || !(a.r > 0)) continue;
        if (a.kind === 'sandstorm') storms.push(a);
        else if (a.kind === 'geese' || (a.kind === 'stampede' && validPoints(a.points) && Array.isArray(a.cum) && a.cum.length === a.points.length)) {
          let w = null;
          for (const o of wild) if (o.id === a.id) { w = o; break; }
          if (!w) { w = { id: a.id, kind: a.kind, a, gone: -1, seen: true }; wild.push(w); }
          w.a = a; w.seen = true; w.gone = -1;
        }
      }
    }
    // Gone: the geese fly off and the pigs run on for a moment, and then they are forgotten.
    for (let i = wild.length - 1; i >= 0; i--) {
      const w = wild[i];
      if (w.seen) continue;
      if (w.gone < 0 || w.gone > time) w.gone = time;
      if (time - w.gone > 1.4) wild.splice(i, 1);
    }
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
    viewTeam = me !== null ? g.players[me].team : null;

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
    if (me !== null && armedWall(view)) fenced('wall plans', () => drawWallPlans(S));
    fenced('lines', () => drawLines(S));
    if (trails.length) fenced('scorch', () => drawScorch(S));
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
    if (storms.length) {
      ctx.setTransform(A, 0, 0, A, E, F);
      fenced('weather', () => drawWeather(S));
    }
    if (fx.supers.length) {
      ctx.setTransform(A, 0, 0, A, E, F);
      fenced('supers', () => drawSupers(S));
    }
    if (air.length || trails.length) {
      ctx.setTransform(A, 0, 0, A, E, F);
      ctx.globalAlpha = 1;
      fenced('air', () => drawAir(S));
    }

    // From here on, CSS px.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    artFrame(ctx);
    if (fx.supers.length || night > 0) fenced('washes', () => drawWashes(S));
    if (fog > 0) fenced('fog', () => drawFog(S));
    ctx.globalAlpha = 1;
    fenced('zone names', () => drawZoneNames(S));
    if (me !== null) fenced('pennants', () => drawPennants(S));
    fenced('bars', () => drawBars(S));
    if (g.dungeons && g.dungeons.length) fenced('doors', () => drawDoorSigns(S));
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
    }
    // A gate's bar is the only sign of how hurt its wall is, and the speech bubbles and alert
    // marks of a fight at a gate crowd over it, so the gates' bars go again, on top.
    if (g.walls && g.walls.length) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      fenced('gate bars', () => drawBars(S, true));
    }
    if (me !== null) fenced('action ring', () => drawActionRing(S));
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

  // The footing of a wall: a band of trodden ground in the owner's color, under everything, so the
  // ring reads from far off and the gaps between pieces do not look like holes.
  function footing(x, y, r, c, a) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    ctx.globalAlpha = 0.3 * a;
    ctx.lineWidth = 34; ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ctx.globalAlpha = 0.42 * a;
    ctx.lineWidth = 28; ctx.strokeStyle = '#8a7058';
    ctx.stroke();
    ctx.globalAlpha = 0.5 * a;
    ctx.lineWidth = 18; ctx.strokeStyle = c.main;
    ctx.stroke();
    ctx.globalAlpha = 0.7 * a;
    ctx.setLineDash([10, 14]);
    ctx.lineWidth = 2.5; ctx.strokeStyle = c.light;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawFootings(S) {
    const { g, wr } = S;
    for (const w of g.walls || []) {
      if (!w || w.dead || !Number.isFinite(w.x) || !(w.r > 0)) continue;
      if (outside(wr, w.x, w.y, w.r + 40)) continue;
      footing(w.x, w.y, w.r, colorAt(colorIndexOf(w.owner)), 0.55 + 0.45 * clamp(w.built, 0, 1));
    }
    for (const b of fx.breaches) {
      if (!Number.isFinite(b.x) || !(b.r > 0) || outside(wr, b.x, b.y, b.r + 40)) continue;
      const a = clamp(1 - b.age / (BREACH_WAVE + TUMBLE), 0, 1);
      if (a > 0) footing(b.x, b.y, b.r, colorAt(colorIndexOf(b.owner)), a);
    }
    ctx.globalAlpha = 1;
  }

  function drawZones(S) {
    const { g, wr } = S;
    const theme = terrain.theme || THEMES.meadow;
    const fill = ZONE_FILL[g.map && g.map.theme] || ZONE_FILL.meadow;
    ctx.lineCap = 'round';
    if ((g.walls && g.walls.length) || fx.breaches.length) drawFootings(S);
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
    for (let zi = 0; zi < g.zones.length; zi++) {
      const z = g.zones[zi];
      // A walled zone's name goes under its wall, where it can be read.
      const r = z.wall !== null && z.wall !== undefined && plans[zi] ? plans[zi].r + 20 : z.r;
      if (!z.name || outside(wr, z.x, z.y + r, 40)) continue;
      const sx = ox + z.x * zoom, sy = oy + (z.y + r) * zoom + size;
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
    // The Wall card goes on a zone, not a spot: the spots stay as they are (see drawWallPlans).
    const armed = me !== null && view.armed && view.armed.kind === 'building' && view.armed.key !== 'wall' ? view.armed.key : null;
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

  // ---- placing a wall ------------------------------------------------------------------------------

  const armedWall = (view) => !!(view.armed && view.armed.kind === 'building' && view.armed.key === 'wall');
  const ownWall = (g, zi, me) => {
    const z = g.zones[zi];
    const w = z && z.wall !== null && z.wall !== undefined ? (g.walls || []).find((x) => x && x.id === z.wall) : null;
    return !!w && w.owner === me;
  };

  // The Wall card in hand: every zone this player could wall now gets a soft ring where the wall
  // would stand, with a little arch where each gate would go. The zone under the cursor
  // (view.hoverZone) gets a strong ring: lime over a ghost of the wall itself if it can be walled,
  // red with red arches if not, and none over a wall of our own (one just put up is no refusal).
  function drawWallPlans(S) {
    const { g, view, me, wr } = S;
    if (typeof g.canWall !== 'function') return;
    const p = g.players[me];
    const ci = colorIndexOf(me), pc = colorAt(ci);
    const hz = Number.isInteger(view.hoverZone) ? view.hoverZone : null;
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    ctx.lineCap = 'round';
    for (let zi = 0; zi < plans.length; zi++) {
      const plan = plans[zi];
      if (!plan || !Number.isFinite(plan.x) || outside(wr, plan.x, plan.y, plan.r + 100)) continue;
      const hover = hz === zi;
      const can = g.canWall(me, zi);
      if (!can.ok && !hover) continue;
      // Our own wall, likely just put up: it is there to see, and no red "no" ring goes over it.
      if (!can.ok && can.reason === 'walled' && ownWall(g, zi, me)) continue;
      if (!hover) {
        ctx.globalAlpha = 0.5 + 0.3 * pulse;
        ctx.setLineDash([22, 16]); ctx.lineDashOffset = -time * 18;
        ctx.lineWidth = 10; ctx.strokeStyle = OUTLINE;
        ctx.beginPath(); ctx.arc(plan.x, plan.y, plan.r, 0, TAU); ctx.stroke();
        ctx.lineWidth = 6; ctx.strokeStyle = pc.light;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.85;
        const m = gateMark(pc.light);
        for (const c of plan.gates) blit(ctx, m, c.x, c.y, 1.3);
        continue;
      }
      const col = can.ok ? LIME : NO;
      if (can.ok && p) {
        // A ghost of the wall as it would stand, gates and all, in this player's colors, with the
        // lime ring over it.
        const L = layoutOf(zi, p.faction);
        if (L) {
          pOpts.built = 1; pOpts.hurt = 0; pOpts.scale = 1; pOpts.alpha = 0.4 + 0.15 * pulse;
          bOpts.built = 1; bOpts.time = time; bOpts.hurt = 0; bOpts.active = 0; bOpts.scale = 1; bOpts.alpha = 0.45 + 0.15 * pulse;
          for (const o of L.sorted) {
            if (outside(wr, o.x, o.y, 90)) continue;
            if (o.gate) drawBuilding(ctx, p.faction, 'wall', ci, o.x, o.y, bOpts);
            else { pOpts.variant = o.v; drawWallPiece(ctx, p.faction, ci, o.x, o.y, pOpts); }
          }
          pOpts.alpha = 1; bOpts.alpha = 1;
        }
      }
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 18; ctx.strokeStyle = OUTLINE;
      ctx.beginPath(); ctx.arc(plan.x, plan.y, plan.r, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 10 + 3 * pulse; ctx.strokeStyle = col;
      ctx.stroke();
      ctx.setLineDash([18, 22]); ctx.lineDashOffset = -time * 30;
      ctx.lineWidth = 3; ctx.strokeStyle = OFF_WHITE;
      ctx.stroke();
      ctx.setLineDash([]);
      if (!can.ok) {
        ctx.globalAlpha = 0.9;
        const m = gateMark(NO);
        for (const c of plan.gates) blit(ctx, m, c.x, c.y, 1.3);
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

  // Overgrowth's vines, made once for each area: strands that wander out from near the middle
  // toward the edge, as flat lists of x and y, and leaves along them in pairs (at: which point).
  const vineCache = new WeakMap();
  function vinesFor(a) {
    let V = vineCache.get(a);
    if (V) return V;
    const strands = [], leaves = [];
    const S = 11, N = 16, step = a.r * 0.068;
    let most = 0;
    for (let i = 0; i < S; i++) {
      let head = (i / S) * TAU + (hash(a.id * 3 + i) - 0.5) * 0.5;
      const d0 = a.r * (0.04 + 0.12 * hash(a.id + i * 5));
      let x = a.x + Math.cos(head) * d0, y = a.y + Math.sin(head) * d0;
      const ph = hash(a.id * 7 + i) * TAU, bend = 0.22 + 0.18 * hash(i * 11 + 3);
      const pts = [x, y];
      for (let j = 1; j < N; j++) {
        head += Math.sin(j * 0.85 + ph) * bend;
        const nx = x + Math.cos(head) * step, ny = y + Math.sin(head) * step;
        if (Math.hypot(nx - a.x, ny - a.y) > a.r * 0.95) break;
        x = nx; y = ny;
        pts.push(x, y);
        if (j % 2 === 1) for (const sd of [-1, 1]) {
          const lr = head + sd * 1.15;
          leaves.push({ x: x + Math.cos(lr) * 6, y: y + Math.sin(lr) * 6, rot: lr, ph: i * 1.7 + j + sd, k: 1.3 + hash(i * 31 + j + sd) * 0.6, at: j, light: (i + j + sd) % 3 === 0 });
        }
      }
      most = Math.max(most, pts.length / 2);
      strands.push(pts);
    }
    V = { strands, leaves, n: most };
    vineCache.set(a, V);
    return V;
  }

  function drawAreas(S) {
    const { g, wr, A, E, F } = S;
    for (const a of g.areas) {
      if (!a || a.cancelled || !Number.isFinite(a.x) || !Number.isFinite(a.r)) continue;
      if (a.kind === 'dragon') continue;   // Mom is drawn from her flight: drawScorch and drawAir
      // A stampede is a long thing, and its area's middle is only the herd's head: it culls its own.
      if (a.kind !== 'stampede' && outside(wr, a.x, a.y, a.r + 160)) continue;
      const c = colorAt(colorIndexOf(a.owner));
      const dur = a.duration > 0 ? a.duration : 1;
      const left = Number.isFinite(a.timeLeft) ? a.timeLeft : 0;
      const prog = clamp(1 - left / dur, 0, 1);
      const fade = clamp(Math.min(left / 0.4, (dur - left) / 0.15 + 0.2), 0, 1);
      switch (a.kind) {
        // The land's, all in nobody's colors. Where a fireball or a snowball will land: a shadow
        // that grows as it comes down, and a dashed ring that hurries as it gets close.
        case 'fireball': case 'snowball': {
          const fire = a.kind === 'fireball';
          const rr = a.r * (0.25 + 0.75 * prog);
          ctx.globalAlpha = (fire ? 0.12 : 0.1) + (fire ? 0.38 : 0.28) * prog;
          ctx.fillStyle = fire ? '#1a120f' : '#2c4058';
          ctx.beginPath(); ctx.arc(a.x, a.y, rr, 0, TAU); ctx.fill();
          ctx.setLineDash([18, 12]); ctx.lineDashOffset = time * (40 + 120 * prog);
          ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, TAU);
          ctx.globalAlpha = 0.45; ctx.lineWidth = 8; ctx.strokeStyle = OUTLINE; ctx.stroke();
          ctx.globalAlpha = 0.75 + 0.25 * Math.sin(time * (6 + 16 * prog));
          ctx.lineWidth = 4.5; ctx.strokeStyle = fire ? HAZARD_RING : '#d4efff'; ctx.stroke();
          ctx.setLineDash([]);
          break;
        }
        // Where the geese are pecking: a ring of white dots, and feathers left about.
        case 'geese': {
          const age = dur - left;
          ctx.globalAlpha = 0.6 * fade * clamp(age / 0.6, 0, 1);
          ctx.setLineDash([3, 13]); ctx.lineDashOffset = -time * 10;
          ctx.lineWidth = 5; ctx.strokeStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, TAU); ctx.stroke();
          ctx.setLineDash([]);
          const fe = PICS.feather();
          if (fe) {
            ctx.globalAlpha = 0.9 * fade;
            const shown = Math.min(10, Math.floor(age * 2));
            for (let i = 0; i < shown; i++) {
              const ang = hash(a.id * 5 + i * 2.3) * TAU, rad = Math.sqrt(hash(a.id * 9 + i * 4.1)) * a.r * 0.9;
              blit(ctx, fe, a.x + Math.cos(ang) * rad, a.y + Math.sin(ang) * rad, 1.1);
            }
          }
          break;
        }
        // A sandstorm's ground: a tan shadow and a dashed ring. The storm itself blows over everybody
        // (drawWeather).
        case 'sandstorm': {
          const f = clamp(Math.min((dur - left) / 0.8, left / 0.8), 0, 1);
          ctx.globalAlpha = 0.16 * f;
          ctx.fillStyle = '#a5824d';
          ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, TAU); ctx.fill();
          ctx.setLineDash([26, 16]); ctx.lineDashOffset = -time * 40;
          ctx.globalAlpha = 0.35 * f; ctx.lineWidth = 9; ctx.strokeStyle = OUTLINE; ctx.stroke();
          ctx.globalAlpha = 0.8 * f; ctx.lineWidth = 5; ctx.strokeStyle = SAND_LIGHT; ctx.stroke();
          ctx.setLineDash([]);
          break;
        }
        case 'stampede': stampedeGround(S, a); break;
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
        case 'overgrowth': {
          // Leafy vines creeping over the ground of the whole circle, out from the middle.
          const grow = easeOut(clamp((dur - left) / 0.8, 0, 1));
          const V = vinesFor(a);
          const rr = a.r * (0.3 + 0.7 * grow);
          ctx.globalAlpha = 0.26 * fade;
          ctx.fillStyle = '#3d6a1e';
          ctx.beginPath(); ctx.arc(a.x, a.y, rr, 0, TAU); ctx.fill();
          ctx.globalAlpha = 0.85 * fade;
          ctx.setLineDash([4, 14]); ctx.lineDashOffset = -time * 8;
          ctx.lineWidth = 6; ctx.strokeStyle = '#8ed05c';
          ctx.beginPath(); ctx.arc(a.x, a.y, rr, 0, TAU); ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineJoin = 'round'; ctx.lineCap = 'round';
          const reach = grow * V.n;
          // Smooth strands: curves through the middles of the steps.
          ctx.beginPath();
          for (const pts of V.strands) {
            const m = Math.min(pts.length / 2, Math.floor(reach) + 1);
            if (m < 2) continue;
            ctx.moveTo(pts[0], pts[1]);
            for (let j = 1; j < m - 1; j++) ctx.quadraticCurveTo(pts[j * 2], pts[j * 2 + 1], (pts[j * 2] + pts[j * 2 + 2]) / 2, (pts[j * 2 + 1] + pts[j * 2 + 3]) / 2);
            ctx.lineTo(pts[(m - 1) * 2], pts[(m - 1) * 2 + 1]);
          }
          for (const [w, col, al] of [[9, OUTLINE, 0.7], [5.5, '#5b8a2e', 1], [1.8, '#a8e07a', 1]]) {
            ctx.globalAlpha = al * fade;
            ctx.lineWidth = w; ctx.strokeStyle = col;
            ctx.stroke();
          }
          const lf = PICS.leaf('#6fb64a'), lf2 = PICS.leaf('#8ed05c');
          if (lf && lf2) {
            ctx.globalAlpha = fade;
            for (const L of V.leaves) {
              if (L.at > reach) continue;
              const rot = L.rot + Math.sin(time * 2.5 + L.ph) * 0.25;
              const co = Math.cos(rot) * A, si = Math.sin(rot) * A;
              ctx.setTransform(co, si, -si, co, E + A * L.x, F + A * L.y);
              const s = L.light ? lf2 : lf;
              ctx.drawImage(s.img, -s.ax * L.k, -s.ay * L.k, s.w * L.k, s.h * L.k);
            }
            ctx.setTransform(A, 0, 0, A, E, F);
          }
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
        case 'swarm': {
          // A ring of holes where the wild nutria came up. They stay while the swarm does.
          const s = burrow();
          const holes = holesOf(a, g);
          if (!s || !holes.length) break;
          const dig = easeOut(clamp((dur - left) / 0.3, 0, 1));
          ctx.globalAlpha = fade;
          for (let i = 0; i < holes.length; i += 2) blit(ctx, s, holes[i], holes[i + 1] - 1, 0.7 + 0.55 * dig);
          break;
        }
        case 'rainbow': {
          // The ground under the rainbow: a warm glow, and rings in its colors that ripple out.
          // The arc itself is in the air (drawAir).
          const grow = easeOut(clamp((dur - left) / 0.5, 0, 1));
          const rr = a.r * (0.4 + 0.6 * grow);
          ctx.globalAlpha = 0.16 * fade;
          ctx.fillStyle = '#fff3c4';
          ctx.beginPath(); ctx.arc(a.x, a.y, rr, 0, TAU); ctx.fill();
          ctx.lineWidth = 3.5;
          for (let i = 0; i < RAINBOW.length; i++) {
            const f = ((time * 0.35 + i / RAINBOW.length) % 1);
            ctx.globalAlpha = 0.7 * fade * (1 - f);
            ctx.strokeStyle = RAINBOW[i];
            ctx.beginPath(); ctx.arc(a.x, a.y, rr * (0.25 + 0.75 * f), 0, TAU); ctx.stroke();
          }
          ctx.globalAlpha = 0.8 * fade;
          ctx.setLineDash([14, 10]); ctx.lineDashOffset = -time * 20;
          ctx.lineWidth = 4; ctx.strokeStyle = c.light;
          ctx.beginPath(); ctx.arc(a.x, a.y, rr, 0, TAU); ctx.stroke();
          ctx.setLineDash([]);
          break;
        }
        default: break;
      }
      ctx.globalAlpha = 1;
    }
    ctx.setTransform(A, 0, 0, A, E, F);
    ctx.globalAlpha = 1;
  }

  // A stampede on the ground. Before the pigs set off: a cloud of dust where they start, and the way
  // they will run, dashed, with an arrow. Once they are off: the cloud settles, and dust is kicked
  // up behind the herd. The pigs themselves are sorted in with everybody (herd).
  function stampedeGround(S, a) {
    const { wr } = S;
    const pts = a.points, cum = a.cum;
    if (!validPoints(pts) || !Array.isArray(cum) || cum.length !== pts.length) return;
    const since = (a.duration > 0 ? a.duration : 0) - (Number.isFinite(a.timeLeft) ? a.timeLeft : 0);
    const warn = a.warn > 0 ? a.warn : 0;
    const puffPic = PICS.puff(dustOf());
    const p0 = along(pts, cum, 0), sx = p0.x, sy = p0.y;
    const cloud = since < warn ? 1 : clamp(1 - (since - warn) / 1.5, 0, 1);
    if (cloud > 0 && puffPic && !outside(wr, sx, sy, 160)) {
      for (let i = 0; i < 7; i++) {
        const ang = time * 1.3 + i * 0.9, rad = 24 + 24 * hash(a.id + i);
        ctx.globalAlpha = 0.65 * cloud;
        blit(ctx, puffPic, sx + Math.cos(ang) * rad, sy + Math.sin(ang) * rad * 0.5 - 14, 2 + 0.4 * Math.sin(time * 3 + i));
      }
    }
    if (since < warn) {
      const reach = Math.min(cum[cum.length - 1], 440);
      ctx.beginPath();
      for (let d = 0; d <= reach; d += 20) { const p = along(pts, cum, d); if (d) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }
      const end = along(pts, cum, reach), ex = end.x, ey = end.y, ang = Math.atan2(end.dy, end.dx);
      ctx.setLineDash([16, 12]); ctx.lineDashOffset = -time * 60;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.45; ctx.lineWidth = 9; ctx.strokeStyle = OUTLINE; ctx.stroke();
      ctx.globalAlpha = 0.6 + 0.35 * Math.sin(time * 9); ctx.lineWidth = 5; ctx.strokeStyle = HAZARD_RING; ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.9;
      if (!outside(wr, ex, ey, 40)) arrowHead(ex, ey, ang, 1.4, HAZARD_RING);
    } else if (puffPic && Number.isFinite(a.d)) {
      for (let k = 0; k < 6; k++) {
        const d = a.d - 240 - k * 34;
        if (d < 0) break;
        const p = along(pts, cum, d);
        if (outside(wr, p.x, p.y, 80)) continue;
        ctx.globalAlpha = 0.5 * (1 - k / 6);
        blit(ctx, puffPic, p.x + Math.sin(time * 5 + k) * 10, p.y - 10 - k * 2, 1.8 + k * 0.25);
      }
    }
    ctx.globalAlpha = 1;
  }

  // The dust this map kicks up.
  const dustOf = () => (game && game.map && DUST[game.map.theme]) || DUST.meadow;

  // In world units, over everybody: a sandstorm. A tan haze over its circle, clouds of sand rolling
  // through, streaks blowing across, and tumbleweeds. Those inside are hazy, but can be made out.
  function drawWeather(S) {
    const { wr, A, E, F } = S;
    const sand = haze(SAND), cloud = haze(SAND_LIGHT), tw = tumbleweed(), sh = softShadow();
    for (const a of storms) {
      if (outside(wr, a.x, a.y, a.r + 80)) continue;
      const dur = a.duration > 0 ? a.duration : 1, left = Number.isFinite(a.timeLeft) ? a.timeLeft : 0;
      const f = clamp(Math.min((dur - left) / 0.8, left / 0.8), 0, 1);
      if (!(f > 0)) continue;
      const wind = hash(a.id * 2.3) < 0.5 ? -1 : 1, tilt = (hash(a.id * 4.1) - 0.5) * 0.5;
      const wx = Math.cos(tilt) * wind, wy = Math.sin(tilt);
      if (sand) { ctx.globalAlpha = 0.6 * f; blit(ctx, sand, a.x, a.y, (a.r * 1.2) / 64); }
      if (cloud) for (let i = 0; i < 9; i++) {
        const ph = (time * 0.12 + hash(a.id + i * 3)) % 1;
        const al = (ph * 2 - 1) * a.r * 0.85, ac = (hash(a.id * 5 + i) * 2 - 1) * a.r * 0.6;
        ctx.globalAlpha = 0.5 * f * Math.sin(ph * Math.PI);
        blit(ctx, cloud, a.x + wx * al - wy * ac, a.y + wy * al + wx * ac * 0.75 - 20, (70 + 50 * hash(i * 1.7)) / 64);
      }
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 26; i++) {
        const ph = (time * (0.9 + hash(i * 3.3) * 0.5) + hash(a.id * 7 + i)) % 1;
        const ac = hash(a.id * 11 + i * 2.7) * 2 - 1;
        const half = Math.sqrt(Math.max(0, 1 - ac * ac)) * a.r * 0.92;
        const al = (ph * 2 - 1) * half, len = 26 + 22 * hash(i * 5.1);
        const x = a.x + wx * al - wy * ac * a.r * 0.92, y = a.y - 18 + wy * al + wx * ac * a.r * 0.7;
        ctx.moveTo(x, y); ctx.lineTo(x - wx * len, y - wy * len);
      }
      ctx.globalAlpha = 0.45 * f; ctx.lineWidth = 3.4; ctx.strokeStyle = SAND_LIGHT; ctx.stroke();
      ctx.globalAlpha = 0.7 * f; ctx.lineWidth = 1.4; ctx.strokeStyle = '#fffaf0'; ctx.stroke();
      if (tw) for (let i = 0; i < 3; i++) {
        const ph = (time * 0.2 + hash(a.id * 3 + i * 7)) % 1;
        const ac = (hash(a.id + i * 13) * 2 - 1) * a.r * 0.55, al = (ph * 2 - 1) * a.r * 0.9;
        const x = a.x + wx * al - wy * ac, y = a.y + wy * al + wx * ac * 0.75;
        const hop = Math.abs(Math.sin(ph * Math.PI * 6)) * 16, rot = time * 5 * wind + i;
        const show = f * clamp(Math.sin(ph * Math.PI) * 3, 0, 1);
        if (sh) { ctx.globalAlpha = 0.4 * show; blit(ctx, sh, x, y, 0.4); }
        ctx.globalAlpha = show;
        const co = Math.cos(rot) * A * 1.3, si = Math.sin(rot) * A * 1.3;
        ctx.setTransform(co, si, -si, co, E + A * x, F + A * (y - 12 - hop));
        ctx.drawImage(tw.img, -tw.ax, -tw.ay, tw.w, tw.h);
        ctx.setTransform(A, 0, 0, A, E, F);
      }
    }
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
      if (cur && !sheepHere(u)) {
        const dx = u.x - cur.x, dy = u.y - 22 - cur.y;
        const d = dx * dx + dy * dy;
        if (d < bd && d < (u.radius + 20) * (u.radius + 20)) { bd = d; best = u; }
      }
    }
    S.cursorUnit = best;
    if (g.dungeons && g.dungeons.length) n = gatherDoors(S, n);
    if (wild.length) n = gatherCritters(S, n);
    const props = terrain.props;
    if (tallest < 0) for (const p of props) tallest = Math.max(tallest, p.h || 0);
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (p.y - tallest > y1) break;   // sorted by y: nothing after this can reach up into the window
      if (p.y - p.h + 12 > y1) continue;
      if (p.y + 12 < y0 || p.x + p.w / 2 < x0 || p.x - p.w / 2 > x1) continue;
      if (cleared.size && cleared.has(p)) continue;   // in a wall's line
      const e = entry(n++); e.y = p.y; e.t = 0; e.o = p; list.push(e);
      stats.props++;
    }
    const pieces = (g.walls && g.walls.length) || fx.breaches.length ? gatherWalls(S, n) : n;
    list.sort(byY);
    if (pieces > n) findGhosts();
    else ghostQ.length = 0;
    stats.pieces += pieces - n;
    stats.units += visUnits.length;
    stats.buildings += visBuildings.length;
  }

  // Every wall piece in the window joins the sorted list (t 3), with a look shared by its wall.
  // Walls coming down (fx.breaches) are still here while they tumble.
  function gatherWalls(S, n) {
    const { g, wr } = S;
    const x0 = wr.x - 40, x1 = wr.x + wr.w + 40, y0 = wr.y - 20, y1 = wr.y + wr.h + 80;
    let k = 0;
    const push = (L, look) => {
      for (const pc of L.pieces) {
        if (pc.x < x0 || pc.x > x1 || pc.y < y0 || pc.y > y1) continue;
        const e = entry(n++); e.y = pc.y; e.t = 3; e.o = pc; e.w = look; list.push(e);
      }
    };
    for (const w of g.walls || []) {
      if (!w || w.dead) continue;
      const p = g.players[w.owner];
      const L = p ? layoutOf(w.zone, p.faction) : null;
      if (!L || outside(wr, L.x, L.y, L.r + 90)) continue;
      push(L, lookAt(k++, p.faction, colors[w.owner] ?? w.owner, clamp(Number.isFinite(w.built) ? w.built : 1, 0, 1), wallHurt(g, w), null, L.box));
    }
    for (const b of fx.breaches) {
      const p = g.players[b.owner];
      const L = p ? layoutOf(b.zone, p.faction) : null;
      if (!L || outside(wr, L.x, L.y, L.r + 90)) continue;
      push(L, lookAt(k++, p.faction, colors[b.owner] ?? b.owner, 1, 2 / 3, b, L.box));
    }
    return n;
  }

  // A unit standing just behind a wall piece is drawn again, see-through, over the frontmost piece
  // that hides it (pieces overlap, so only one of them should). The list is sorted by y, so only the
  // entries just before a piece need a look.
  function findGhosts() {
    ghostAt.clear();
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.t !== 3) continue;
      const pc = e.o, hw = e.w.box.w * 0.42, top = pc.y - (e.w.box.h - 18);
      for (let j = i - 1; j >= 0; j--) {
        const f = list[j];
        if (f.y <= top) break;
        if (f.t !== 2 || Math.abs(f.o.x - pc.x) > hw) continue;
        ghostAt.set(f.o, i);
      }
    }
    let n = 0;
    for (const [u, i] of ghostAt) {
      let q = ghostQ[n];
      if (!q) { q = { i: 0, u: null }; ghostQ[n] = q; }
      q.i = i; q.u = u; n++;
    }
    ghostQ.length = n;
    if (n > 1) ghostQ.sort((a, b) => a.i - b.i);
    ghostAt.clear();
  }

  // A Wolf in Sheep's Clothing nobody has noticed yet is just a sheep to the other side: no ring, no
  // bar, no cursor (in a window that is nobody's, too).
  const sheepHere = (u) => !!u.hidden && u.team !== viewTeam;
  const ringOf = (u) => colors[u.owner] ?? u.owner;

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
    // A Nutria Hutch's burrows, one at each guard's post.
    const hole = burrow();
    if (hole) for (const b of visBuildings) {
      if (!Array.isArray(b.guards) || !(b.built >= 1)) continue;
      for (const p of b.guards) if (p && Number.isFinite(p.x)) blit(ctx, hole, p.x, p.y + 4, 0.85);
    }
    // A Capybara's calm: a faint ring as far as it mends, with a few hearts drifting round it.
    for (const u of visUnits) {
      const m = u.def && u.def.traits ? u.def.traits.mendAura : null;
      if (!m || !(m.range > 0)) continue;
      ctx.globalAlpha = 0.22;
      ctx.setLineDash([6, 12]); ctx.lineDashOffset = -time * 6;
      ctx.lineWidth = 3; ctx.strokeStyle = '#ffb3c8';
      ctx.beginPath(); ctx.arc(u.x, u.y, m.range, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      const hs = PICS.heart('#ff7fa6');
      if (hs) for (let i = 0; i < 5; i++) {
        const a = time * 0.25 + (i / 5) * TAU + u.id;
        ctx.globalAlpha = 0.75 + 0.2 * Math.sin(time * 2 + i);
        blit(ctx, hs, u.x + Math.cos(a) * m.range, u.y + Math.sin(a) * m.range - 6, 1.1);
      }
    }
    ctx.globalAlpha = 1;
    for (const u of visUnits) {
      if (sheepHere(u)) { if (sh) blit(ctx, sh, u.x + 2, u.y + 2, (u.radius || 12) / 26); continue; }
      const s = footDisc(ringOf(u), footBucket(u.radius));
      if (!s) continue;
      const lift = u.cheering ? Math.abs(Math.sin(time * 7 + u.id * 1.7)) : 0;
      blit(ctx, s, u.x, u.y + 1, (u.radius || 12) / FOOT_SIZES[footBucket(u.radius)] * (1 - lift * 0.15));
    }
  }

  function drawSorted(S) {
    const { A, E, F } = S;
    unitOpts.time = time;
    bOpts.time = time;
    let gq = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const o = e.o;
      if (e.t === 0) {
        ctx.save();
        try { ctx.translate(o.x, o.y); o.draw(ctx, time); } catch (err) { complain('prop ' + o.kind, err); } finally { ctx.restore(); }
      } else if (e.t === 1) {
        drawOneBuilding(o);
        if (o.wrapT > 0) drawVines(o);
        ghostsBehind(o, i);
      } else if (e.t === 3) {
        drawPiece(S, o, e.w);
        while (gq < ghostQ.length && ghostQ[gq].i <= i) {
          if (ghostQ[gq].i === i) ghost(ghostQ[gq].u);
          gq++;
        }
      } else if (e.t === 4) {
        drawDoor(S, o, i);
      } else if (e.t === 5) {
        drawCritter(S, o);
      } else {
        drawOneUnit(o, 1);
      }
    }
    ctx.setTransform(A, 0, 0, A, E, F);
  }

  function drawOneUnit(o, fade) {
    const ci = colors[o.owner] ?? o.owner;
    let y = o.y;
    if (o.cheering) y -= Math.abs(Math.sin(time * 7 + o.id * 1.7)) * 9;
    const a = (o.life > 0 && o.life < 0.5 ? 0.4 + o.life * 1.2 : 1) * fade;
    // A frog for now: the frog, in the owner's color, looking the same way.
    if (isFrog(o)) {
      const was = ctx.globalAlpha;
      ctx.globalAlpha = was * a;
      drawFrog(ctx, ci, o.x, y, frogScale(o), time + o.id * 0.37, o.facing < 0 ? -1 : 1);
      ctx.globalAlpha = was;
      return;
    }
    const t = animPhase(o.anim, o.animT, o.attackDur);
    unitOpts.facing = o.facing < 0 ? -1 : 1;
    unitOpts.alpha = a;
    drawUnit(ctx, o.faction, o.type, ci, o.anim, t, o.x, y, unitOpts);
  }

  // A unit drawn again over what hides it, see-through, with its owner's ring.
  function ghost(u) {
    const foot = sheepHere(u) ? null : footDisc(ringOf(u), footBucket(u.radius));
    ctx.globalAlpha = 0.55;
    if (foot) blit(ctx, foot, u.x, u.y + 1, (u.radius || 12) / FOOT_SIZES[footBucket(u.radius)]);
    ctx.globalAlpha = 1;
    drawOneUnit(u, 0.5);
    unitOpts.alpha = 1;
  }

  // Units standing behind a building (north of it, inside its picture) are drawn again on top of
  // it, see-through, with their owner's ring. So a child defending the keep sees who is knocking.
  // The list is sorted by y, so only the entries just before this building need a look. A gate's
  // doorway is open, so whoever is walking through it is seen already.
  function ghostsBehind(b, i) {
    const box = boxOf(b.faction, b.kind, true);
    const top = b.y + Math.max(topOf(b.faction, b.kind, true), -box.h + 12) + 10;
    const hw = box.w * 0.42, door = b.kind === 'wall' ? 22 : -1;
    for (let j = i - 1; j >= 0; j--) {
      const e = list[j];
      if (e.y <= top) break;
      if (e.t !== 2) continue;
      const u = e.o;
      const dx = Math.abs(u.x - b.x);
      if (u.y >= b.y || dx > hw || dx < door) continue;
      ghost(u);
    }
    unitOpts.alpha = 1;
    ctx.globalAlpha = 1;
  }

  // One piece of a wall. A wall coming down tumbles in a wave from the gate that broke: each piece
  // hops, tips away from the middle of the ring, and sinks into the ground.
  function drawPiece(S, pc, look) {
    pOpts.variant = pc.v; pOpts.scale = 1; pOpts.alpha = 1;
    const f = look.fall;
    if (!f) {
      pOpts.built = look.built; pOpts.hurt = look.hurt;
      drawWallPiece(ctx, look.faction, look.ci, pc.x, pc.y, pOpts);
      return;
    }
    let d = Math.abs(((pc.a - f.origin) % TAU + TAU) % TAU);
    if (d > Math.PI) d = TAU - d;
    const t = clamp((f.age - (d / Math.PI) * BREACH_WAVE) / TUMBLE, 0, 1);
    if (t >= 1) return;
    pOpts.hurt = t > 0 ? 1 : look.hurt;
    pOpts.built = 1 - easeIn(clamp((t - 0.25) / 0.75, 0, 1));
    pOpts.alpha = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
    const c = Math.cos(pc.a);
    const side = Math.abs(c) > 0.3 ? Math.sign(c) : pc.v % 2 ? 1 : -1;
    const tilt = side * 0.75 * easeIn(t), hop = Math.sin(clamp(t / 0.35, 0, 1) * Math.PI) * 10;
    const { A, E, F } = S;
    const co = Math.cos(tilt) * A, si = Math.sin(tilt) * A;
    ctx.setTransform(co, si, -si, co, E + A * pc.x, F + A * (pc.y - hop));
    drawWallPiece(ctx, look.faction, look.ci, 0, 0, pOpts);
    ctx.setTransform(A, 0, 0, A, E, F);
    pOpts.alpha = 1;
  }

  // ---- dungeon doors, sorted in with everybody (t 4) ---------------------------------------------------

  function gatherDoors(S, n) {
    const { g, wr } = S;
    const x0 = wr.x - DOOR.w / 2, x1 = wr.x + wr.w + DOOR.w / 2, y0 = wr.y - 40, y1 = wr.y + wr.h + DOOR.h + 60;
    for (const d of g.dungeons) {
      if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.y) || d.x < x0 || d.x > x1 || d.y < y0 || d.y > y1) continue;
      const e = entry(n++); e.y = d.y; e.t = 4; e.o = d; list.push(e);
      stats.doors++;
    }
    return n;
  }

  // A door by its dungeon's state. Open: a warm glow down the tunnel, somebody's eyes, and a welcome
  // mat. Busy: shut, rattling now and then, a BUSY tag on it, and the flag of whoever is in there on
  // the mound (the keyhole's stars, puffs, and socks are fx.js's). Shut: boarded up until it
  // restocks. With an order here going into it, a ring round the door under the cursor says so.
  function drawDoor(S, d, i) {
    const { me, view } = S;
    const x = d.x, y = d.y;
    const cur = me !== null && view.cursor && Number.isFinite(view.cursor.x) ? view.cursor : null;
    if (cur && Math.hypot(cur.x - x, cur.y - y) <= RULES.dungeon.radius) {
      ctx.setLineDash([12, 9]); ctx.lineDashOffset = -time * 24;
      ctx.beginPath(); ctx.ellipse(x, y + 4, RULES.dungeon.radius + 30, (RULES.dungeon.radius + 30) * 0.5, 0, 0, TAU);
      ctx.globalAlpha = 0.5; ctx.lineWidth = 7; ctx.strokeStyle = OUTLINE; ctx.stroke();
      ctx.globalAlpha = 0.95; ctx.lineWidth = 4; ctx.strokeStyle = LIME; ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    blit(ctx, doorMound(terrain.theme || THEMES.meadow), x, y);
    if (d.state === 'open') {
      ctx.globalAlpha = 0.78 + 0.18 * Math.sin(time * 7 + d.index) * Math.sin(time * 3.1 + d.index);
      blit(ctx, doorGlow(), x, y);
      ctx.globalAlpha = 1;
      peepers(x, y, d.index);
      blit(ctx, doorLeaf(true), x, y);
      blit(ctx, welcomeMat(), x, y + 6);
    } else if (d.state === 'busy') {
      const burst = Math.max(0, Math.sin(time * 2.3 + d.index * 1.9));
      const jx = Math.sin(time * 43) * 2 * burst * burst;
      blit(ctx, doorLeaf(false), x + jx, y);
      blit(ctx, busyTag(), x + 12 + jx, y - 62);
      blit(ctx, smallFlag(colorIndexOf(d.owner)), x + DOOR.flag[0], y + DOOR.flag[1], 1.5);
    } else {
      blit(ctx, doorLeaf(false), x, y);
      blit(ctx, boards(), x, y);
    }
    ghostsAtDoor(d, i);
  }

  // Two eyes in the dark of an open doorway, looking about and blinking now and then. That is all
  // anyone has ever seen of a monster.
  function peepers(x, y, i) {
    if ((time * 0.37 + i * 0.29) % 1 > 0.95) return;
    const look = Math.sin(time * 0.8 + i * 2.1) * 2.6;
    for (const s of [-1, 1]) {
      const ex = x + s * 6 + look * 0.5, ey = y - 38;
      ctx.fillStyle = '#fffbe8';
      ctx.beginPath(); ctx.ellipse(ex, ey, 3.4, 4.4, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = OUTLINE;
      ctx.beginPath(); ctx.arc(ex + look * 0.45, ey + 0.8, 1.7, 0, TAU); ctx.fill();
    }
  }

  // Units standing behind a door's mound are drawn again over it, see-through.
  function ghostsAtDoor(d, i) {
    const top = d.y - DOOR.h + 12, hw = DOOR.w * 0.42;
    for (let j = i - 1; j >= 0; j--) {
      const e = list[j];
      if (e.y <= top) break;
      if (e.t !== 2 || Math.abs(e.o.x - d.x) > hw) continue;
      ghost(e.o);
    }
    unitOpts.alpha = 1;
    ctx.globalAlpha = 1;
  }

  // ---- the land's geese and pigs, sorted in with everybody (t 5) ----------------------------------------

  let nCrit = 0;
  function gatherCritters(S, n) {
    const { wr } = S;
    nCrit = 0;
    const x0 = wr.x - 50, x1 = wr.x + wr.w + 50, y0 = wr.y - 20, y1 = wr.y + wr.h + 60;
    for (const w of wild) {
      const a = w.a;
      if (w.kind === 'geese') { if (!outside(wr, a.x, a.y, a.r + 420)) flock(w); }
      else herd(w, wr);
    }
    for (let i = 0; i < nCrit; i++) {
      const c = critters[i];
      if (c.x < x0 || c.x > x1 || c.y < y0 || c.y - c.z > y1 || c.y - c.z < y0 - 60 || !(c.alpha > 0)) continue;
      const e = entry(n++); e.y = c.y; e.t = 5; e.o = c; list.push(e);
      stats.critters++;
    }
    return n;
  }

  function critter(kind, x, y, z, frame, face, a) {
    let c = critters[nCrit];
    if (!c) { c = { kind: '', x: 0, y: 0, z: 0, frame: 0, face: 1, alpha: 1 }; critters[nCrit] = c; }
    nCrit++;
    c.kind = kind; c.x = x; c.y = y; c.z = z; c.frame = frame; c.face = face; c.alpha = a;
  }

  // A flock of geese on their circle: in they come from one side, one after another, strut and peck
  // for as long as they stay, and off they go the way they came.
  function flock(w) {
    const a = w.a, r = a.r;
    const dur = a.duration > 0 ? a.duration : 1;
    const age = w.gone < 0 ? dur - (Number.isFinite(a.timeLeft) ? a.timeLeft : 0) : dur;
    const off = w.gone < 0 ? 0 : time - w.gone;
    const dir = hash(a.id * 1.3) < 0.5 ? -1 : 1;
    for (let j = 0; j < GEESE; j++) {
      const ang = ((j + hash(a.id * 7 + j * 3.1) * 0.7) / GEESE) * TAU + a.id, rad = r * (0.22 + 0.5 * hash(a.id * 3 + j * 5.7));
      const ph = j * 1.7 + a.id * 0.31;
      let x = a.x + Math.cos(ang) * rad + Math.sin(time * 0.6 + ph) * 14, z = 0, face = Math.cos(time * 0.6 + ph) >= 0 ? 1 : -1, al = 1, frame;
      const y = a.y + Math.sin(ang) * rad * 0.8 + Math.cos(time * 0.45 + ph) * 6;
      const land = clamp((age - j * 0.09) / 0.8, 0, 1);
      if (off > 0) {
        const s = Math.max(0, off - j * 0.07);
        z = easeIn(clamp(s, 0, 1)) * 220 + s * 30; x += dir * s * 170; face = dir; al = clamp(1 - s / 1.2, 0, 1);
        frame = 3 + (Math.floor(time * 10 + j) & 1);
      } else if (land < 1) {
        const k = 1 - easeOut(land);
        z = k * 170; x -= dir * k * 170; face = dir;
        frame = 3 + (Math.floor(time * 10 + j) & 1);
      } else frame = Math.sin(time * 2.3 + ph * 1.9) > 0.55 ? 2 : Math.floor(time * 5 + j) & 1;
      critter('goose', x, y, z, frame, face, al);
    }
  }

  // A herd of pigs. Before they set off, a few wait in the dust at their end of the road, pawing.
  // Then a dozen gallop along it behind the head (the area's d), a little to either side, and when
  // the area is done they run on off the end of it for a moment.
  function herd(w, wr) {
    const a = w.a, pts = a.points, cum = a.cum;
    const len = a.length > 0 ? a.length : cum[cum.length - 1];
    const off = w.gone < 0 ? 0 : time - w.gone;
    const width = a.r > 0 ? a.r : 55;
    if (w.gone < 0 && !a.running) {
      const p = along(pts, cum, 0), sx = p.x, sy = p.y, dx = p.dx, dy = p.dy;
      if (outside(wr, sx, sy, 200)) return;
      for (let j = 0; j < 3; j++) {
        const back = 18 + j * 20, side = (j - 1) * width * 0.6;
        critter('pig', sx - dx * back - dy * side, sy - dy * back + dx * side, Math.abs(Math.sin(time * 6 + j)) * 2,
          Math.floor(time * 3 + j) & 1 ? 1 : 3, dx < 0 ? -1 : 1, 1);
      }
      return;
    }
    const head = w.gone < 0 ? (Number.isFinite(a.d) ? a.d : 0) : len + off * (a.speed > 0 ? a.speed : 260);
    const al = off > 0 ? clamp(1 - off / 0.9, 0, 1) : 1;
    if (!(al > 0)) return;
    for (let j = 0; j < PIGS; j++) {
      const d = head - (16 + j * 19 + hash(a.id + j * 3) * 10);
      if (d < 0) continue;   // still coming out of the dust
      const p = along(pts, cum, Math.min(d, len));
      let x = p.x, y = p.y;
      if (d > len) { x += p.dx * (d - len); y += p.dy * (d - len); }
      const side = (hash(a.id * 5 + j * 11) - 0.5) * 1.6 * width;
      x -= p.dy * side; y += p.dx * side;
      if (outside(wr, x, y, 80)) continue;
      const face = p.dx < -0.05 ? -1 : p.dx > 0.05 ? 1 : j & 1 ? 1 : -1;
      critter('pig', x, y, Math.abs(Math.sin(time * 13 + j * 1.9)) * 7, Math.floor(time * 12 + j * 1.3) & 3, face, al);
    }
  }

  // The point d along a line of points (cum: the distances to each), and which way it goes there, in
  // a reused object.
  const AL = { x: 0, y: 0, dx: 1, dy: 0 };
  function along(points, cum, d) {
    const n = points.length;
    let lo = 0, hi = 1;
    if (d >= cum[n - 1]) { lo = n - 2; hi = n - 1; d = cum[n - 1]; }
    else if (d > 0) {
      hi = n - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
    } else d = 0;
    const a = points[lo], b = points[hi], seg = cum[hi] - cum[lo] || 1, t = clamp((d - cum[lo]) / seg, 0, 1);
    AL.x = a.x + (b.x - a.x) * t; AL.y = a.y + (b.y - a.y) * t;
    AL.dx = (b.x - a.x) / seg; AL.dy = (b.y - a.y) / seg;
    return AL;
  }

  function drawCritter(S, c) {
    const { A, E, F } = S;
    const sh = softShadow();
    if (sh) {
      ctx.globalAlpha = c.alpha * clamp(0.55 - c.z / 400, 0.12, 0.55);
      blit(ctx, sh, c.x, c.y + 1, c.kind === 'goose' ? 0.5 : 0.7);
    }
    const s = c.kind === 'goose' ? goosePic(c.frame) : pigPic(c.frame);
    if (s) {
      const k = A * 1.3;
      ctx.globalAlpha = c.alpha;
      ctx.setTransform(k * c.face, 0, 0, k, E + A * c.x, F + A * (c.y - c.z));
      ctx.drawImage(s.img, -s.ax, -s.ay, s.w, s.h);
      ctx.setTransform(A, 0, 0, A, E, F);
    }
    ctx.globalAlpha = 1;
  }

  // A building in vines (Overgrowth): vines climb it from the ground, and their leaves rustle.
  function drawVines(b) {
    const box = boxOf(b.faction, b.kind, true);
    const top = topOf(b.faction, b.kind, true, Number.isFinite(b.built) && b.built < 1 ? b.built : 1);
    const w = Math.round(box.w * 0.72 / 10) * 10, h = Math.round(clamp(-top - 6, 30, box.h - 12) / 10) * 10;
    let seen = wrapSeen.get(b.id);
    if (seen === undefined || seen > time) { seen = time; wrapSeen.set(b.id, seen); }
    const grow = easeOut(clamp((time - seen) / 0.6, 0, 1));
    const fade = clamp(b.wrapT / 0.5, 0, 1);
    const s = vineWrap(w, h);
    if (!s || !(grow > 0)) return;
    ctx.globalAlpha = fade;
    // It climbs from the ground up: only the bottom of the picture, at first.
    const sh = s.h * grow, ih = s.img.height * grow;
    ctx.drawImage(s.img, 0, s.img.height - ih, s.img.width, ih, b.x - s.ax, b.y - s.ay + s.h - sh, s.w, sh);
    const leaf = PICS.leaf('#8ed05c');
    if (leaf && grow >= 1) {
      for (let i = 0; i < 6; i++) {
        const lx = b.x + (hash(b.id * 7 + i) - 0.5) * w, ly = b.y - h * (0.15 + 0.75 * hash(b.id * 13 + i * 3));
        const rot = Math.sin(time * 9 + i * 2.1 + b.id) * 0.5 + (i % 2 ? 0.6 : -0.6);
        const co = Math.cos(rot), si = Math.sin(rot);
        ctx.save();
        ctx.transform(co, si, -si, co, lx, ly);
        blit(ctx, leaf, 0, 0, 1.1);
        ctx.restore();
      }
    }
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
      if (SPINS[kind]) rot = time * SPINS[kind] + p.id;
      else if (kind === 'note') rot = Math.sin(time * 8 + p.id) * 0.4;
      else if (kind === 'hex') { rot += Math.sin(time * 13 + p.id) * 0.3; k = 1.2 + 0.16 * Math.sin(time * 21 + p.id * 1.7); }
      // A net opens as it flies; glitter glints.
      else if (kind === 'net') { rot = Math.sin(time * 6 + p.id) * 0.3; k = 0.5 + 0.7 * easeOut(clamp(p.t, 0, 1)); }
      else if (kind === 'glitter') { rot += Math.sin(time * 9 + p.id) * 0.25; k = 1 + 0.15 * Math.sin(time * 25 + p.id); }
      if (LOBBED[kind] && z > 4 && shadow) {
        ctx.globalAlpha = clamp(0.5 - z / 600, 0.15, 0.5);
        blit(ctx, shadow, p.x, p.y, 0.28);
        ctx.globalAlpha = 1;
      }
      const sy = p.y - z;
      // A ball of breath leaves smaller puffs behind it, back the way it came.
      if (kind === 'puff') {
        const wisp = PICS.puff('#fbf8f0');
        const ba = Number.isFinite(p.angle) ? p.angle : 0;
        if (wisp) for (let j = 1; j <= 2; j++) {
          ctx.globalAlpha = 0.6 - j * 0.2;
          blit(ctx, wisp, p.x - Math.cos(ba) * 13 * j, sy - Math.sin(ba) * 13 * j, 0.7 - j * 0.18);
        }
        ctx.globalAlpha = 1;
      }
      const co = Math.cos(rot) * A, si = Math.sin(rot) * A;
      ctx.setTransform(co, si, -si, co, E + A * p.x, F + A * sy);
      ctx.drawImage(s.img, -s.ax * k, -s.ay * k, s.w * k, s.h * k);
      // Back to the world, so the next shot's shadow lands under it and not under this one.
      ctx.setTransform(A, 0, 0, A, E, F);
    }
    // Meteors on their way down, from up and to the right. And the land's: the volcano's fireballs
    // and the snowman's snowballs, in a high arc from where they were thrown.
    const m = meteorRock();
    for (const a of g.areas) {
      if (!a || a.cancelled) continue;
      if (a.kind === 'fireball' || a.kind === 'snowball') { if (Number.isFinite(a.x) && Number.isFinite(a.y)) thrownBall(S, a, shadow); continue; }
      if (a.kind !== 'meteor' || !m) continue;
      const dur = a.duration > 0 ? a.duration : 1;
      const prog = clamp(1 - a.timeLeft / dur, 0, 1);
      const mx = a.x + 300 * (1 - prog), my = a.y - 800 * (1 - prog) - 10;
      if (outside(wr, mx, my, 120) && outside(wr, a.x, a.y, a.r)) continue;
      blit(ctx, m, mx, my, 0.7 + 0.7 * prog);
    }
    ctx.globalAlpha = 1;
  }

  // Where a fireball or a snowball was thrown from: the volcano's crater or the snowman's hand
  // (throwPoint), when the area's from is that landmark; otherwise high over its from. { x, y (the
  // ground under it), z }, in a reused object.
  const fromSpot = { x: 0, y: 0, z: 0 };
  function throwFrom(a) {
    const L = a.kind === 'fireball' ? throwers.fire : throwers.snow;
    const f = a.from && Number.isFinite(a.from.x) && Number.isFinite(a.from.y) ? a.from : null;
    if (L && (!f || Math.hypot(L.x - f.x, L.y - f.y) < 500)) { fromSpot.x = L.x; fromSpot.y = L.y; fromSpot.z = L.z; }
    else if (f) { fromSpot.x = f.x; fromSpot.y = f.y; fromSpot.z = 260; }
    else { fromSpot.x = a.x; fromSpot.y = a.y; fromSpot.z = 700; }
    return fromSpot;
  }

  // A fireball or a giant snowball in the air: from where it was thrown, up in a high arc, and down
  // on its area, with its shadow running along the ground under it. A fireball points the way it
  // flies, flames behind; a snowball rolls over and over.
  function thrownBall(S, a, shadow) {
    const { wr, A, E, F } = S;
    const fire = a.kind === 'fireball';
    const from = throwFrom(a);
    const dur = a.duration > 0 ? a.duration : 1;
    const t = clamp(1 - (Number.isFinite(a.timeLeft) ? a.timeLeft : 0) / dur, 0, 1);
    const apex = 220 + Math.hypot(a.x - from.x, a.y - from.y) * 0.2;
    const gx = from.x + (a.x - from.x) * t, gy = from.y + (a.y - from.y) * t;
    const z = from.z * (1 - t) + apex * 4 * t * (1 - t), y = gy - z;
    if (outside(wr, gx, y, 120) && outside(wr, gx, gy, 80)) return;
    if (shadow && !outside(wr, gx, gy, 60)) {
      ctx.globalAlpha = clamp(0.5 - z / 1200, 0.12, 0.5);
      blit(ctx, shadow, gx, gy, fire ? 0.9 : 0.8);
    }
    const s = fire ? fireballPic() : bigSnowball();
    ctx.globalAlpha = 1;
    if (!s) return;
    const vx = a.x - from.x, vy = a.y - from.y + from.z - apex * 4 * (1 - 2 * t);
    const rot = fire ? Math.atan2(vy, vx) : time * 5 * (vx < 0 ? -1 : 1);
    const k = A * (fire ? 1.5 : 2.2);
    const co = Math.cos(rot) * k, si = Math.sin(rot) * k;
    ctx.setTransform(co, si, -si, co, E + A * gx, F + A * y);
    ctx.drawImage(s.img, -s.ax, -s.ay, s.w, s.h);
    ctx.setTransform(A, 0, 0, A, E, F);
  }

  // ---- supers ----------------------------------------------------------------------------------------

  // In world units, over the effects: a sparkle on every unit Moonrise mended, and a bolt from above
  // onto every unit Static Shock struck. Both are drawn, not spawned, so a whole army costs no
  // particles.
  function drawSupers(S) {
    const { g, wr } = S;
    for (const r of fx.supers) {
      if (r.id === 'moonrise') {
        const s = PICS.sparkle('#a9c2ff');
        if (!s) continue;
        let n = 0;
        for (const id of r.units) {
          const u = g.unitById(id);
          if (!u || outside(wr, u.x, u.y, 60)) continue;
          const t = (r.age - hash(id * 3.7) * 0.6) / 1.2;
          if (t <= 0 || t >= 1) continue;
          ctx.globalAlpha = Math.sin(t * Math.PI);
          const top = headOf(u);
          blit(ctx, s, u.x + Math.sin(time * 5 + id) * 8, u.y + top * 0.6 - t * 26, 1.3 + 0.6 * Math.sin(t * Math.PI));
          if (++n >= 240) break;
        }
      } else if (r.id === 'shock') {
        const pts = r.pts;
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        const glint = PICS.sparkle(STORM.pale);
        let n = 0;
        for (let i = 0; i + 1 < pts.length; i += 2) {
          const x = pts[i], y = pts[i + 1];
          if (outside(wr, x, y, 80)) continue;
          const t = (r.age - hash(i * 1.3 + 7) * 0.3) / 0.4;
          if (t <= 0 || t >= 1) continue;
          // A zigzag from high up and a little to one side, down to the unit's shoulders.
          ctx.beginPath();
          const sx = x + (hash(i + 3) - 0.5) * 60, sy = y - 300, ex = x, ey = y - 28;
          ctx.moveTo(sx, sy);
          for (let j = 1; j < 6; j++) {
            const f = j / 6;
            ctx.lineTo(sx + (ex - sx) * f + (hash(i * 7 + j) - 0.5) * 34, sy + (ey - sy) * f);
          }
          ctx.lineTo(ex, ey);
          const a = 1 - t;
          for (const [w, col, al] of SHOCK_PASSES) {
            ctx.globalAlpha = a * al;
            ctx.lineWidth = w; ctx.strokeStyle = col;
            ctx.stroke();
          }
          ctx.globalAlpha = a;
          if (glint) blit(ctx, glint, ex, ey, 1.6);
          if (++n >= 160) break;
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- the three newest factions, on the ground and in the air ------------------------------------------

  // Where Mom has been (her 'dragon' area, kept in trails): a scorched strip along her way, spots of
  // soot, the fire she leaves behind her dying down, and her shadow under her. On the ground, under
  // everybody.
  function drawScorch(S) {
    const { wr } = S;
    const soot = PICS.scorch(), fl = flame(), sh = softShadow();
    for (const t of trails) {
      const c = Math.cos(t.heading), s = Math.sin(t.heading);
      const age = t.gone < 0 ? 0 : time - t.gone;
      const fade = clamp(1 - age / TRAIL_FADE, 0, 1);
      const x0 = t.fromX, y0 = t.fromY, x1 = x0 + c * t.d, y1 = y0 + s * t.d;
      const m = t.r + 80;
      const inView = !(Math.max(x0, x1) < wr.x - m || Math.min(x0, x1) > wr.x + wr.w + m || Math.max(y0, y1) < wr.y - m || Math.min(y0, y1) > wr.y + wr.h + m);
      if (inView && t.d > 1 && fade > 0) {
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.2 * fade;
        ctx.lineWidth = t.r * 1.3; ctx.strokeStyle = '#2a1d16';
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        if (soot) for (let d = 30, i = 0; d < t.d; d += 64, i++) {
          const off = (hash(t.id * 7 + i) - 0.5) * t.r * 1.1;
          const px = x0 + c * d - s * off, py = y0 + s * d + c * off;
          if (outside(wr, px, py, 60)) continue;
          ctx.globalAlpha = fade * (0.6 + 0.4 * hash(i * 3 + t.id));
          blit(ctx, soot, px, py, 0.9 + 0.7 * hash(t.id + i * 5));
        }
        // The fire behind her: tall where she is, lower and fainter the farther back, and dying down
        // once she has gone. Each flame keeps its place on the ground as she flies on.
        const burn = t.gone < 0 ? 1 : clamp(1 - age / 1.2, 0, 1);
        if (fl && burn > 0) {
          for (let i = Math.floor(t.d / 18); i >= 0; i--) {
            const d = i * 18, back = t.d - d;
            if (back > 340) break;
            const off = (hash(t.id * 3 + i) - 0.5) * t.r * 1.1;
            const px = x0 + c * d - s * off, py = y0 + s * d + c * off;
            if (outside(wr, px, py, 60)) continue;
            const f = 1 - back / 340;
            ctx.globalAlpha = burn * Math.min(1, f * 1.6);
            blit(ctx, fl, px, py, (0.6 + 1.1 * f) * (0.85 + 0.15 * Math.sin(time * 19 + i * 2.3)) * (0.4 + 0.6 * burn));
          }
        }
      }
      // Her shadow, under her, or under where she flies off to.
      const at = momAt(t);
      if (sh && at && !outside(wr, at.gx, at.gy, 200)) {
        ctx.globalAlpha = 0.6 * at.alpha;
        blit(ctx, sh, at.gx, at.gy, 5.2 * at.k);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Where Mom is now, for one flight: on the ground (gx, gy), in the air (x, y), how big (k, as she
  // climbs from the keep), and how there (alpha: once her flight is done she flies on, and fades).
  // A reused object; null once she has quite gone.
  const momSpot = { gx: 0, gy: 0, x: 0, y: 0, k: 1, alpha: 1 };
  function momAt(t) {
    let d = t.d, al = 1;
    if (t.gone >= 0) {
      const since = time - t.gone;
      d = t.length + since * t.speed;
      al = clamp(1 - since / 0.8, 0, 1);
      if (!(al > 0)) return null;
    }
    const lift = easeOut(clamp(d / 260, 0, 1));
    momSpot.gx = t.fromX + Math.cos(t.heading) * d;
    momSpot.gy = t.fromY + Math.sin(t.heading) * d;
    momSpot.x = momSpot.gx;
    momSpot.y = momSpot.gy - MOM_ALT * (0.5 + 0.5 * lift);
    momSpot.k = 0.8 + 0.2 * lift;
    momSpot.alpha = al;
    return momSpot;
  }

  // In world units, over everything: the arc of every Rainbow (and a sparkle on each friend it is
  // mending), and Mom, wings beating, facing the way she flies.
  function drawAir(S) {
    for (const a of air) rainbowArc(S, a);
    for (const t of trails) momFlying(S, t);
    ctx.globalAlpha = 1;
  }

  // Two arcs from a rainbow's feet, (x - rx, y) and (x + rx, y), up toward its top, each `sweep`
  // of the way (PI / 2 meets in the middle).
  function arcPair(x, y, rx, ry, sweep) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, Math.PI, Math.PI + sweep);
    ctx.moveTo(x + Math.cos(TAU - sweep) * rx, y + Math.sin(TAU - sweep) * ry);
    ctx.ellipse(x, y, rx, ry, 0, TAU - sweep, TAU);
  }

  function rainbowArc(S, a) {
    const { wr } = S;
    if (!Number.isFinite(a.x) || !(a.r > 0) || outside(wr, a.x, a.y - a.r * 0.5, a.r * 1.6)) return;
    const dur = a.duration > 0 ? a.duration : 1;
    const left = Number.isFinite(a.timeLeft) ? a.timeLeft : 0;
    const fade = clamp(left / 0.5, 0, 1);
    // It grows up from both feet, and meets at the top.
    const sweep = easeOut(clamp((dur - left) / 0.6, 0, 1)) * Math.PI / 2;
    const n = RAINBOW.length, band = Math.max(5, a.r * 0.06);
    const rx = a.r * 0.96, ry = a.r * 1.08, mid = ((n - 1) / 2) * band;
    ctx.lineCap = 'butt';
    // A dark edge round the whole of it first, so it reads on snow.
    ctx.globalAlpha = 0.3 * fade;
    ctx.lineWidth = band * n + 3; ctx.strokeStyle = OUTLINE;
    arcPair(a.x, a.y, rx - mid, ry - mid, sweep); ctx.stroke();
    ctx.globalAlpha = 0.62 * fade;
    for (let i = 0; i < n; i++) {
      ctx.lineWidth = band + 0.6; ctx.strokeStyle = RAINBOW[i];
      arcPair(a.x, a.y, rx - i * band, ry - i * band, sweep); ctx.stroke();
    }
    ctx.lineCap = 'round';
    // A sparkle on each friend it is mending, in its colors.
    let shown = 0;
    for (const u of visUnits) {
      if (u.team !== a.team || !(u.status && u.status.mend > 0)) continue;
      const dx = u.x - a.x, dy = u.y - a.y, rr = a.r + (u.radius || 12);
      if (dx * dx + dy * dy > rr * rr) continue;
      const ph = (time * 0.9 + hash(u.id * 1.3)) % 1;
      const s = PICS.sparkle(RAINBOW[(u.id + Math.floor(time * 2)) % n]);
      ctx.globalAlpha = fade * Math.sin(ph * Math.PI);
      blit(ctx, s, u.x + Math.sin(time * 4 + u.id) * 9, u.y + headOf(u) * 0.55 - ph * 22, 1.15);
      if (++shown >= 80) break;
    }
  }

  function momFlying(S, t) {
    const { wr, A, E, F } = S;
    const at = momAt(t);
    if (!at || outside(wr, at.x, at.y, MOM_SIZE * 0.6)) return;
    const f = Math.floor((((time * 1.6 + t.id * 0.37) % 1) + 1) % 1 * MOM_FRAMES) % MOM_FRAMES;
    const pic = momPic(f);
    if (!pic) return;
    // She faces the way she flies, and dips her nose when she is going down the map.
    const c = Math.cos(t.heading), s = Math.sin(t.heading);
    const mx = c < -0.05 ? -1 : 1;
    const tilt = clamp(s * 0.35, -0.35, 0.35) * mx;
    const co = Math.cos(tilt) * A * at.k, si = Math.sin(tilt) * A * at.k;
    ctx.globalAlpha = at.alpha;
    ctx.setTransform(co * mx, si * mx, -si, co, E + A * at.x, F + A * at.y);
    ctx.drawImage(pic.img, -pic.ax, -pic.ay, pic.w, pic.h);
    ctx.setTransform(A, 0, 0, A, E, F);
  }

  // In screen px, over the whole window: Moonrise's pale wash and its moon (kept clear of the
  // HUD), Static Shock's flash, and Full Moon's night, with the moon hung in the window's top left
  // corner. Two Full Moons at once make one night.
  function drawWashes(S) {
    const { rect, ts } = S;
    if (night > 0) {
      const depth = NIGHT_DEPTH[S.g.map && S.g.map.theme] || NIGHT_DEPTH.meadow;
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = depth * night;
      ctx.fillStyle = NIGHT;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.22 * depth * night;
      ctx.fillStyle = NIGHT_SKY;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      const m = fullMoonPic();
      if (m) {
        const box = S.clear || { x0: rect.x, y0: rect.y, x1: rect.x + rect.w, y1: rect.y + rect.h };
        const k = 0.95 * ts;
        ctx.globalAlpha = night;
        blit(ctx, m, Math.max(box.x0, rect.x) + 70 * k, Math.max(box.y0, rect.y) + 68 * k + (1 - night) * 30 * k, k);
      }
      ctx.globalAlpha = 1;
    }
    for (const r of fx.supers) {
      if (r.id === 'moonrise') {
        const f = r.age < 0.35 ? r.age / 0.35 : clamp(1 - (r.age - 0.35) / (r.life - 0.35), 0, 1);
        ctx.globalAlpha = 0.2 * f;
        ctx.fillStyle = '#8796dc';
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        const m = moonPic();
        if (!m) continue;
        const box = S.clear || { x0: rect.x, y0: rect.y, x1: rect.x + rect.w, y1: rect.y + rect.h };
        const k = 1.1 * ts;
        const mx = Math.max(box.x0 + 50 * k, Math.min(box.x1 - 50 * k, rect.x + rect.w * 0.26));
        const rise = easeOut(clamp(r.age / 1.2, 0, 1));
        const my = Math.max(box.y0, rect.y) + 50 * k + (1 - rise) * 40 * k;
        ctx.globalAlpha = f;
        blit(ctx, m, mx, my, k);
      } else if (r.id === 'shock') {
        const f = clamp(1 - r.age / 0.3, 0, 1);
        if (!(f > 0)) continue;
        ctx.globalAlpha = 0.32 * f;
        ctx.fillStyle = STORM.light;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
    }
    ctx.globalAlpha = 1;
  }

  // In screen px, over the whole window: fog, while game.fog lasts, coming and going over a second
  // (fogLevel). A soft grey-white veil, and banks of it drifting slowly across the world, thin
  // enough that everyone can still be made out. Zone names, bars, marks, and cursors go on top.
  function drawFog(S) {
    const { rect, ox, oy, zoom } = S;
    ctx.globalAlpha = 0.3 * fog;
    ctx.fillStyle = FOG;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    const bank = haze(FOG);
    if (bank) {
      const cell = 560, drift = time * 14;
      const wx0 = (rect.x - ox) / zoom, wy0 = (rect.y - oy) / zoom, wx1 = wx0 + rect.w / zoom, wy1 = wy0 + rect.h / zoom;
      const i0 = Math.floor((wx0 - drift) / cell) - 1, i1 = Math.floor((wx1 - drift) / cell) + 1;
      const j0 = Math.floor(wy0 / cell) - 1, j1 = Math.floor(wy1 / cell) + 1;
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const h1 = hash(i * 31.7 + j * 17.3), h2 = hash(i * 7.1 + j * 13.9);
          const x = (i + 0.5 + (h1 - 0.5) * 0.6) * cell + drift, y = (j + 0.5 + (h2 - 0.5) * 0.6) * cell;
          ctx.globalAlpha = 0.4 * fog * (0.65 + 0.35 * Math.sin(time * 0.3 + h1 * 9));
          blit(ctx, bank, ox + x * zoom, oy + y * zoom, (cell * (1.1 + 0.5 * h2) * zoom) / 128);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---- dungeon doors' signs and bars (CSS px) -------------------------------------------------------

  // Over each door in sight: the monster's health while somebody is in there (or while it is still
  // hurt from the last go), with its eyes beside it; or, while it is shut, a bar that fills as it
  // restocks, with a "back soon" clock and some z's. Under it, the sign with its name, and a star
  // for each level of monster.
  function drawDoorSigns(S) {
    const { g, wr, zoom, ox, oy, k, ts } = S;
    for (const d of g.dungeons) {
      if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.y) || outside(wr, d.x, d.y - DOOR.h / 2, DOOR.w)) continue;
      const sx = ox + d.x * zoom;
      const by = oy + (d.y - DOOR.h - 8) * zoom - 8 * k;
      const w = Math.round(64 * k), h = Math.max(4, Math.round(7 * k));
      if (d.state === 'busy' || (d.state === 'open' && d.hp < d.maxHp - 0.5)) {
        ctx.globalAlpha = d.state === 'busy' ? 1 : 0.75;
        bar(sx - w / 2, by, w, h, d.hp / (d.maxHp || 1), MONSTER);
        monsterEyes(sx - w / 2 - 10 * k, by + h / 2, k);
        ctx.globalAlpha = 1;
      } else if (d.state === 'shut') {
        const f = 1 - clamp(d.shutLeft / (RULES.dungeon.restock || 1), 0, 1);
        bar(sx - w / 2, by, w, h, f, RESTOCK);
        clockFace(sx - w / 2 - 10 * k, by + h / 2, 7 * k, f);
        snooze(sx + w / 2 + 3 * k, by + h / 2, k, ts, d.index);
      }
      if (zoom >= 0.6 && d.name) doorSign(S, d, sx, oy + (d.y + 26) * zoom + 4 * k);
    }
    ctx.globalAlpha = 1;
  }

  // A hand-painted sign with a dungeon's name, and a star under it for each level of its monster.
  function doorSign(S, d, sx, top) {
    const { ts } = S;
    const size = Math.round(Math.max(12, 14 * ts));
    ctx.font = `italic bold ${size}px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const pw = ctx.measureText(d.name).width + 18 * ts, ph = size + 9 * ts;
    ctx.beginPath(); rrectPath(ctx, sx - pw / 2, top, pw, ph, 4 * ts);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = SIGN_WOOD; ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2.2; ctx.strokeStyle = OUTLINE; ctx.stroke();
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.arc(sx + s * (pw / 2 - 5 * ts), top + ph / 2, 1.3 * ts, 0, TAU);
      ctx.fillStyle = '#7a5236'; ctx.fill();
    }
    ctx.fillStyle = '#6b3f26';
    ctx.fillText(d.name, sx, top + ph / 2 + 1);
    const st = PICS.star('#ffd84a'), n = clamp(Math.round(d.level) || 1, 1, 9);
    if (st) for (let i = 0; i < n; i++) blit(ctx, st, sx + (i - (n - 1) / 2) * 15 * ts, top + ph + 8 * ts, ts);
  }

  // The monster's eyes, by its health bar: all anybody ever sees of it.
  function monsterEyes(x, y, k) {
    for (const s of [-1, 1]) {
      const ex = x + s * 3.4 * k;
      ctx.beginPath(); ctx.ellipse(ex, y, 3 * k, 3.8 * k, 0, 0, TAU);
      ctx.fillStyle = '#fffbe8'; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = OUTLINE; ctx.stroke();
      ctx.beginPath(); ctx.arc(ex + 0.7 * k, y + 0.9 * k, 1.5 * k, 0, TAU);
      ctx.fillStyle = OUTLINE; ctx.fill();
    }
  }

  // A little clock, its hand going round once while a dungeon restocks.
  function clockFace(x, y, r, f) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = OFF_WHITE; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = OUTLINE; ctx.stroke();
    const a = -Math.PI / 2 + f * TAU;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72);
    ctx.moveTo(x, y); ctx.lineTo(x + r * 0.42, y);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.6; ctx.stroke();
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
      const top = headOf(u);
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

  // gatesOnly: just the gates' bars (a wall's gates are buildings of kind 'wall'), drawn again last.
  function drawBars(S, gatesOnly = false) {
    const { g, view, me, zoom, ox, oy, k, ts } = S;
    const hoverB = view.hoverBuilding;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const b of visBuildings) {
      if (gatesOnly && b.kind !== 'wall') continue;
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
    if (gatesOnly) return;
    const cu = S.cursorUnit;
    for (const u of visUnits) {
      if ((!(u.hp < u.maxHp - 0.5) && u !== cu) || sheepHere(u)) continue;
      const c = colorAt(ringOf(u));
      const top = headOf(u);
      // Unit bars shrink with the zoom, so a crowd seen from far off is not all bars.
      const w = Math.max(12, Math.round((16 + (u.radius || 12)) * Math.min(k, zoom * 1.05))), h = Math.max(3, Math.round(4 * Math.min(1, zoom + 0.2)));
      const sx = ox + u.x * zoom, sy = oy + (u.y + top) * zoom - 7 * k - (me !== null && u.owner === me && Number.isInteger(u.party) ? 20 * k : 0);
      bar(sx - w / 2, sy, w, h, u.hp / (u.maxHp || 1), c);
      // Dungeon armor: a little shield by the bar.
      if (u.armored) blit(ctx, MARKS.shield(), sx - w / 2 - 6 * k, sy + h / 2, k * 0.85);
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

  // Is this unit in the mud of an enemy Mud Wallow?
  function inMire(u) {
    for (let i = 0; i < wallows.length; i++) {
      const b = wallows[i], m = b.def.traits.mire;
      if (b.team !== u.team && Math.hypot(u.x - b.x, u.y - b.y) - (u.radius || 12) <= m.range) return true;
    }
    return false;
  }

  // Is this unit stopped to think about an enemy Sphinx's riddle, asked just now?
  function thinking(u) {
    for (let i = 0; i < riddlers.length; i++) {
      const b = riddlers[i], r = b.def.traits.riddle;
      const age = r.every - b.auraT;
      if (b.team !== u.team && age >= 0 && age < r.stun + 0.15 && Math.hypot(u.x - b.x, u.y - b.y) - (u.radius || 12) <= r.range) return true;
    }
    return false;
  }

  function drawMarks(S) {
    const { me, zoom, ox, oy, k } = S;
    const nets = fx.nets, frozen = fx.frozen, clockNow = fx.clock, frost = RULES.effects.snowballs.stun + 0.15;
    for (const u of visUnits) {
      const st = u.status;
      // A Wolf in Sheep's Clothing nobody has noticed is a plain sheep to the other side: no marks.
      if (!st || sheepHere(u)) continue;
      const sx = ox + u.x * zoom, footY = oy + u.y * zoom;
      // A Wrangler's net goes over the unit it caught; other roots grab its feet. A giant snowball's
      // ice goes round the unit it froze, while it is stuck.
      const netted = st.root > 0 && nets.size > 0 && clockNow - (nets.get(u.id) ?? -99) < NET_SHOW;
      const iced = st.stun > 0 && frozen.size > 0 && clockNow - (frozen.get(u.id) ?? -99) < frost;
      ctx.globalAlpha = 1;
      if (st.root > 0 && !netted) blit(ctx, MARKS.roots(), sx, footY + 2 * zoom, zoom * (u.radius / 12) * 0.95);
      if (st.slow > 0 && wallows.length && inMire(u)) blit(ctx, MARKS.mud(), sx, footY + 2 * zoom, zoom * (u.radius / 12) * 0.9);
      if (netted) blit(ctx, MARKS.net(), sx, footY + 3 * zoom, zoom * clamp(-headOf(u) * 0.95, 26, 110) / 44);
      if (iced) blit(ctx, MARKS.ice(), sx, footY + 4 * zoom, zoom * clamp(-headOf(u) * 1.02, 28, 118) / 44);
      // Dungeon armor: a glint runs across it now and then.
      if (u.armored) armorGlint(u, sx, oy, zoom, k);
      // Frightened: a puff of dust at its heels and lines behind it, the way it is running.
      if (st.fear > 0) dashLines(u, sx, footY, zoom, k);
      // Full Moon: a moon-yellow glint now and then on every unit of the player whose moon is up.
      const moon = moonOn[u.owner] || 0;
      if (moon > 0 && !sheepHere(u)) {
        const tw = Math.sin(time * 3.1 + u.id * 1.37);
        if (tw > 0.2) {
          ctx.globalAlpha = moon * (tw - 0.2) / 0.8;
          blit(ctx, PICS.sparkle(MOON_Y), sx + ((u.id * 7) % 9 - 4) * zoom, oy + (u.y + headOf(u) * 0.62) * zoom, k * (0.8 + 0.4 * tw));
          ctx.globalAlpha = 1;
        }
      }
      // Packed Lunch: a lunch box at the end of the row, for as long as it lasts. And a Wolf in
      // Sheep's Clothing nobody has noticed yet: its wolf's ears, for its own side only.
      const lunch = lunchOn[u.owner] === true;
      const sneak = !!u.hidden && viewTeam !== null && u.team === viewTeam;
      let n = (lunch ? 1 : 0) + (sneak ? 1 : 0);
      for (const m of MARK_ORDER) if (st[m] > 0) n++;
      if (!n) continue;
      const top = headOf(u);
      const bump = (me !== null && u.owner === me && Number.isInteger(u.party) ? 20 * k : 0) + ((u.hp < u.maxHp - 0.5) || u === S.cursorUnit ? 8 * k : 0);
      const y = oy + (u.y + top) * zoom - 14 * k - bump;
      let i = 0;
      if (lunch) {
        const s = MARKS.lunch();
        blit(ctx, s, sx + (n - (sneak ? 2 : 1) - (n - 1) / 2) * 17 * k, y - 2 * k + Math.sin(time * 3 + u.id) * 2.2 * k, k);
      }
      if (sneak) blit(ctx, MARKS.sneak(), sx + (n - 1 - (n - 1) / 2) * 17 * k, y + Math.sin(time * 2.4 + u.id) * 1.5 * k, k);
      for (const m of MARK_ORDER) {
        if (!(st[m] > 0)) continue;
        const x = sx + (i - (n - 1) / 2) * 17 * k;
        i++;
        if (m === 'stun') {
          // Frozen stiff: the ice says so. Stopped to think, by a Sphinx: a "?" bobs over it.
          // Otherwise, stars go round.
          if (iced) continue;
          if (riddlers.length && thinking(u)) {
            blit(ctx, MARKS.think(), x, y - 4 * k - Math.abs(Math.sin(time * 4 + u.id)) * 4 * k, k * (1.35 + 0.08 * Math.sin(time * 9 + u.id)));
            continue;
          }
          const s = MARKS.stun();
          for (let j = 0; j < 3; j++) {
            const a = time * 5 + j * 2.09;
            blit(ctx, s, sx + Math.cos(a) * 13 * k, y + 6 * k + Math.sin(a) * 4 * k, k * 0.72);
          }
          continue;
        }
        const s = MARKS[m]();
        let kk = k, dx = 0, dy = 0;
        if (m === 'burn') kk *= 1 + Math.sin(time * 18 + u.id) * 0.08;
        else if (m === 'cheer') dy = Math.sin(time * 6 + u.id) * 2.5 * k;
        else if (m === 'mend') dy = -((time * 0.8 + u.id * 0.13) % 1) * 5 * k;
        else if (m === 'weak') dy = Math.sin(time * 2 + u.id) * 1.2 * k;
        else if (m === 'fear') { kk *= 1.15; dx = Math.sin(time * 31 + u.id) * 1.3 * k; dy = -Math.abs(Math.sin(time * 11 + u.id)) * 3.5 * k; }
        blit(ctx, s, x + dx, y + dy, kk);
      }
    }
    // A Sphinx asking its riddle: a big gold "?" pops up over it, and fades.
    for (const b of visBuildings) {
      const r = b.def && b.def.traits ? b.def.traits.riddle : null;
      if (!r || !(b.built >= 1) || b.wrapT > 0) continue;
      const age = r.every - b.auraT;
      if (!(age >= 0 && age < 1.6)) continue;
      const pop = age < 0.12 ? 0.4 + (age / 0.12) * 0.75 : age < 0.24 ? 1.15 - ((age - 0.12) / 0.12) * 0.15 : 1;
      ctx.globalAlpha = age < 1.1 ? 1 : 1 - (age - 1.1) / 0.5;
      const top = topOf(b.faction, b.kind, true);
      blit(ctx, MARKS.riddle(), ox + b.x * zoom, oy + (b.y + top) * zoom - 34 * k - age * 10 * k, k * 1.25 * pop);
    }
    ctx.globalAlpha = 1;
  }

  // A unit in dungeon armor (u.armored): every couple of seconds a glint runs across it.
  function armorGlint(u, sx, oy, zoom, k) {
    const ph = (time * 0.45 + hash(u.id * 1.7)) % 1;
    if (ph > 0.2) return;
    const f = ph / 0.2, r = (u.radius || 12) * zoom, top = headOf(u), a = Math.sin(f * Math.PI);
    const x = sx - r + 2 * r * f, y = oy + (u.y + top * 0.5) * zoom - (f - 0.5) * 8 * k;
    // A streak of shine across it, and a twinkle at its head.
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.75 * a;
    ctx.lineWidth = 3 * k; ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(x - 7 * k, y + 9 * k); ctx.lineTo(x + 5 * k, y - 6 * k); ctx.stroke();
    ctx.globalAlpha = a;
    blit(ctx, PICS.sparkle('#ffffff'), x + 5 * k, y - 6 * k, k * (1.1 + 0.9 * a));
    ctx.globalAlpha = 1;
  }

  // A frightened unit runs: three lines behind it and a scuff of dust at its heels, pointing back
  // at what frightened it (u.fearX, u.fearY). In screen px.
  function dashLines(u, sx, footY, zoom, k) {
    let dx = u.x - u.fearX, dy = u.y - u.fearY;
    const d = Math.hypot(dx, dy);
    if (!(d > 0.01)) return;
    dx /= d; dy /= d;
    const r = (u.radius || 12) * zoom, midY = footY - r * 1.3;
    ctx.lineCap = 'round';
    for (let j = 0; j < 3; j++) {
      const side = (j - 1) * 7 * k, len = (15 + 6 * ((j + 1) % 2)) * k * (0.8 + 0.2 * Math.sin(time * 23 + u.id + j));
      const bx = sx - dx * (r + 5 * k) - dy * side, by = midY - dy * (r + 5 * k) * 0.6 + dx * side;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - dx * len, by - dy * len * 0.6);
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 4.6 * k; ctx.strokeStyle = OUTLINE; ctx.stroke();
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 2.4 * k; ctx.strokeStyle = OFF_WHITE; ctx.stroke();
    }
    const dust = PICS.puff('#e2cda0');
    const f = (time * 3 + u.id * 0.31) % 1;
    ctx.globalAlpha = 0.7 * (1 - f);
    blit(ctx, dust, sx - dx * (r + 8 * k + f * 10 * k), footY - 3 * k - f * 4 * k, k * (0.45 + 0.4 * f));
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
    // A party all down a dungeon is where its door is.
    if (g.dungeons) for (const d of g.dungeons) {
      if (!d || d.owner !== me || d.state !== 'busy' || !Array.isArray(d.inside)) continue;
      for (const r of d.inside) {
        const q = partyAt[r.party];
        if (!q || q.n) continue;
        q.n = 1; q.x = d.x; q.y = d.y;
        q.seen = inBox(box, ox + d.x * zoom, oy + (d.y - 20) * zoom);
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

  // The circles the action and the super would cover, at the cursor, while each is ready: the
  // action's in the player's color, the super's (once its card is taken, if it has one) in gold.
  // Its button sets it off where the cursor is, so the circle shows before it is picked up too.
  // With one of them in hand (view.aiming, view.aimingSuper), only that one's.
  function drawActionRing(S) {
    const { g, view, me } = S;
    const p = g.players[me];
    if (!p || !p.alive || g.phase !== 'fight') return;
    const cur = view.cursor;
    if (!cur || !Number.isFinite(cur.x) || !Number.isFinite(cur.y)) return;
    const holding = view.aiming ? (view.aimingSuper ? 'super' : 'action') : null;
    if (holding !== 'super') aimRing(S, p.action, false);
    if (holding !== 'action' && p.super && p.super.unlocked) aimRing(S, p.super, true);
  }

  function aimRing(S, what, gold) {
    const { view, me, zoom, ox, oy } = S;
    if (!what || !(what.cooldown <= 0)) return;
    if (what.id === 'mom') { momWay(S); return; }
    // A Nutria Swarm has no circle of its own: its ring is where its holes will be.
    const p = S.g.players[me];
    const f = p ? FACTIONS[p.faction] : null;
    const radius = what.id === 'swarm' && f && f.action.id === 'swarm'
      ? RULES.postSpacing * Math.sqrt(what.strong ? f.action.strongCount : f.action.count) + 24 : what.radius;
    if (!(radius > 0)) return;
    const c = colorAt(colors[me] ?? me);
    const sx = ox + view.cursor.x * zoom, sy = oy + view.cursor.y * zoom, r = radius * zoom;
    ctx.globalAlpha = 0.55;
    ctx.setLineDash(gold ? [18, 9] : [12, 9]);
    ctx.lineDashOffset = -time * 24;
    ctx.lineWidth = gold ? 6 : 4.5; ctx.strokeStyle = OUTLINE;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = gold ? 3.5 : 2.5; ctx.strokeStyle = gold ? '#f2c230' : c.light;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  // Call Mom has no circle. Her way is shown instead, the way the rules will fly her: from the home
  // keep over the cursor and on past it, as far as she goes, and no farther than the map's edge.
  function momWay(S) {
    const { g, view, me, zoom, ox, oy, k } = S;
    const p = g.players[me];
    const home = p ? g.buildingById(p.home) : null;
    const s = p && FACTIONS[p.faction] ? FACTIONS[p.faction].super : null;
    if (!home || !s || !(s.length > 0)) return;
    const W = g.map.width, H = g.map.height;
    let dx = view.cursor.x - home.x, dy = view.cursor.y - home.y, d = Math.hypot(dx, dy);
    if (d < 1) { dx = W / 2 - home.x; dy = H / 2 - home.y; d = Math.hypot(dx, dy); }
    if (d < 1) { dx = 1; dy = 0; d = 1; }
    const ux = dx / d, uy = dy / d;
    let edge = Infinity;
    if (ux > 1e-9) edge = Math.min(edge, (W - home.x) / ux); else if (ux < -1e-9) edge = Math.min(edge, -home.x / ux);
    if (uy > 1e-9) edge = Math.min(edge, (H - home.y) / uy); else if (uy < -1e-9) edge = Math.min(edge, -home.y / uy);
    const len = Math.max(1, Math.min(s.length, d + (s.beyond || 0), Math.max(0, edge)));
    const x0 = ox + home.x * zoom, y0 = oy + home.y * zoom, x1 = ox + (home.x + ux * len) * zoom, y1 = oy + (home.y + uy * len) * zoom;
    const reach = (s.reach > 0 ? s.reach : 90) * zoom;
    // Her way, dashed, in gold. With the super in hand, the band she scorches too, faint.
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    if (view.aiming && view.aimingSuper) {
      ctx.globalAlpha = 0.14;
      ctx.lineWidth = reach * 2; ctx.strokeStyle = '#ff8a2a';
      ctx.stroke();
    }
    ctx.setLineDash([18, 9]);
    ctx.lineDashOffset = -time * 40;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 6; ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 3.5; ctx.strokeStyle = '#f2c230';
    ctx.stroke();
    ctx.setLineDash([]);
    arrowHead(x1, y1, Math.atan2(uy, ux), k, '#f2c230');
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
    castle: 'As seen by the royal pigeon, on its day off.',
    piggy: 'As seen by a flying pig. It happens.',
  };
  // In fog, nobody sees much of anything.
  const OVERVIEW_FOG = 'As seen by nobody. It is very foggy.';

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
    ctx.fillText(fog > 0.5 ? OVERVIEW_FOG : OVERVIEW_CAPTIONS[theme] || OVERVIEW_CAPTIONS.meadow, rect.x + pad + tw + ts * 0.6, rect.y + pad + ts * 0.85);
    const top = Math.round(pad * 1.6 + ts);
    const inner = { x: rect.x + pad, y: rect.y + top, w: rect.w - pad * 2, h: rect.h - top - pad };
    if (minimap && g && inner.w > 10 && inner.h > 10) fenced('overview', () => minimap.draw(ctx, inner, g, null, { views: views || seenViews, time, big: true }));
    // Full Moon reaches the whole map, so the whole map gets its night too, a little lighter.
    if (night > 0) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.65 * (NIGHT_DEPTH[theme] || NIGHT_DEPTH.meadow) * night;
      ctx.fillStyle = NIGHT;
      ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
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
