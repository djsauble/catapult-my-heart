// Effects: puffs, stars, planks, coins, confetti, fireworks, sparks, floating words, and speech
// bubbles. The game says what happened (its events), and this file makes it look like a party.
//
//   import { createFx, sprite } from './gfx/fx.js';
//   const fx = createFx({ seed: 7, theme: 'meadow' });
//   fx.add(events, game)            // turn game events into effects
//   fx.step(dt, game)               // move everything along. Also hammers, frogs, and fireworks at the end.
//   fx.drawGround(ctx, rect, time)  // scorch marks, cracks, and molehills. ctx in world units. Before units.
//   fx.draw(ctx, rect, time)        // particles. ctx in world units. After units.
//   fx.drawText(ctx, game, cam)     // floating words and speech bubbles, in CSS px. cam says where the world is.
//   fx.say(unitId, text, seconds)   // a speech bubble over a unit
//   fx.cheer(thing, { sky })        // a firework (or confetti) over a winner's unit or building.
//                                   // sky (optional) is the world y it bursts at.
//   fx.shake(rect)                  // how hard a window over this world rect should shake right now (CSS px)
//   fx.count                        // live particles
//   fx.breaches                     // walls coming down: [{ zone, owner, x, y, r, origin, age, life }].
//                                   // origin is the angle of the gate that fell. The renderer tumbles the pieces.
//   fx.supers                       // supers going off: [{ id, player, team, x, y, age, life, units, pts }].
//                                   // Moonrise lists the units it mended (units), Static Shock where it struck
//                                   // (pts, x and y in turn). The renderer draws the moonlight and the bolts.
//   fx.nets                         // unit id -> fx.clock when a Wrangler's net last caught it. The
//                                   // renderer draws the net over a unit caught lately that is still rooted.
//   fx.frozen                       // unit id -> fx.clock when a giant snowball last landed on it. The
//                                   // renderer puts a block of ice round a unit frozen lately that is still stunned.
//   DOOR (export)                   // where things are on a dungeon door's picture, for the renderer and the keyhole
//
// Dungeons ('dungeon' events): a unit going in is a small poof at the door, one sent home from in
// there pops out as the usual puff, and a Phoenix that comes back in there sends a lick of flame
// out of the keyhole. Loot bursts out of the door: coins and the amount for money, a shower of
// shiny bits for armor, confetti and the card's name for a free card. A failed run gets a rude
// raspberry, and a door that opens again a puff of dust. While a fight goes on in there, stars,
// puffs, and the odd sock fly out of the keyhole, and now and then a word.
// The land ('hazard' events): the volcano coughs as it throws, the snowman puffs as it throws,
// geese come down in a flurry of feathers and honk now and then, a sandstorm blows in and out in
// dust, and pigs snort in a cloud before they run, and oink as they go. The renderer draws the
// rest from the areas. Landings come as booms of kind 'fireball' and 'snowball'.
//
// Some things are watched rather than told: a unit turning into a frog and back (a poof each way),
// a blow that Packed Lunch kept from sending a unit home (crumbs), a Wolf in Sheep's Clothing found
// out (its fleece comes off), and a Sphinx asking its riddle (somebody who stopped to think says
// so). Some are told by who turned up: a wild nutria digs its way out, a Hutch's guard hops out of
// the straw, a Pup splashes out of the pond, and a Phoenix that comes back does it in a burst of
// flame. And a building hit while The Big Chew is on throws off orange tooth marks.
//
// sprite(key, w, h, ax, ay, draw) is the little picture cache the renderer shares. Pictures are
// made the first time they are drawn, so this file imports cleanly in Node, where nothing is drawn.
//
// There is a cap on particles (CAP). They live in a ring, so when it is full the oldest one makes
// room for the newest. Nobody notices a puff that was nearly gone anyway.

import { OUTLINE, TAU, artFrame, paint, star, sparkle, rrect, ellipse, circle, blobPath, shade, alpha, line, limb, glow, rpoly, soft, clamp } from './draw.js';
import { drawCurrency, unitTop } from './sprites.js';
import { flungGoblin } from './art/orcs.js';
import { PLAYER_COLORS, FACTIONS, RULES } from '../sim/config.js';

export const CAP = 600;
const MAX_BUBBLES = 6;          // speech bubbles alive in the whole game
const BUBBLES_PER_WINDOW = 3;   // and in one window
const MAX_FLOATERS = 24;
const MAX_DECALS = 24;
const TEXT_MIN = 13;            // CSS px: no floating word or bubble is smaller than this
const SERIF = 'Georgia, "Iowan Old Style", "Palatino Linotype", "Times New Roman", serif';

// words.js may be mid-edit while others build, so it is fetched politely. Until it arrives (or if
// it never does) a few plain words stand in.
let WORDS = null;
import('../words.js').then((m) => { WORDS = m; }).catch(() => { WORDS = null; });
const SPARE = {
  death: ['Poof.'], dodge: ['Missed.'], captured: ['Ours.'], razed: ['Timber.'], built: ['Ta-da.'],
  breach: ['Wall, gone.'], frog: ['Ribbit.'], gerald: ['Hello, Gerald.'], lunch: ['Nom.'],
  swarm: ['Nutria.'], howl: ['Awoo.'], rainbow: ['Ooh.'], chew: ['Chomp.'], moon: ['Awoo.'],
  mom: ['Hi, Mom.'], reborn: ['Back again.'], fear: ['Eep.'], riddle: ['Hmm.'], unmasked: ['Baa?'],
  bonk: ['Bonk.'], raspberry: ['Pbbbt.'], shiny: ['Shiny.'], honk: ['Honk.'], brr: ['Brr.'], oink: ['Oink.'],
};
const SPARE_BARKS = {
  march: ['Off we go.'], fight: ['Oi.'], capture: ['Ours now.'], win: ['Hooray.'], couch: ['Nice couch.'], poof: ['Snack time.'],
  family: ['Everybody out.'],
};
const pickFrom = (list, n) => list[Math.floor(clamp(n, 0, 0.9999) * list.length)];
function floatWord(kind, n) {
  try { if (WORDS && WORDS.floater) { const s = WORDS.floater(kind, n); if (s) return s; } } catch { /* fall through */ }
  return pickFrom(SPARE[kind] || ['Hm.'], n);
}
function barkLine(kind, faction, n) {
  try { if (WORDS && WORDS.bark) { const s = WORDS.bark(kind, faction, n); if (s) return s; } } catch { /* fall through */ }
  return pickFrom(SPARE_BARKS[kind] || ['Hm.'], n);
}

// ---------------------------------------------------------------------------------------------------
// Little pictures, cached. Drawn at `res` pixels a unit, with the anchor (ax, ay) at the origin.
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

const SPRITES = new Map();
const spriteWarned = new Set();

// A cached picture: { img, w, h, ax, ay } in picture units, or null where there is no canvas.
export function sprite(key, w, h, ax, ay, draw, res = 3) {
  const had = SPRITES.get(key);
  if (had !== undefined) return had;
  const c = makeCanvas(w * res, h * res);
  if (!c) { SPRITES.set(key, null); return null; }
  const g = c.getContext('2d');
  g.setTransform(res, 0, 0, res, ax * res, ay * res);
  artFrame(g);
  g.save();
  try { draw(g); } catch (err) {
    if (!spriteWarned.has(key)) { spriteWarned.add(key); if (typeof console !== 'undefined') console.warn('[fx] picture', key, err && err.message); }
  }
  g.restore();
  const s = { img: c, w, h, ax, ay };
  SPRITES.set(key, s);
  return s;
}

// Draw a sprite centered on its anchor at x, y, k times its size.
export function blit(ctx, s, x, y, k = 1) {
  if (s) ctx.drawImage(s.img, x - s.ax * k, y - s.ay * k, s.w * k, s.h * k);
}

const colorOfPlayer = (id) => PLAYER_COLORS[((id | 0) % PLAYER_COLORS.length + PLAYER_COLORS.length) % PLAYER_COLORS.length] || PLAYER_COLORS[0];

// The pictures. Each is small, drawn once, and blitted forever after.
export const PICS = {
  puff: (color) => sprite(`puff|${color}`, 30, 30, 15, 15, (g) => {
    paint(g, (c) => blobPath(c, 0, 0, 11, 10, 7, 0.12, 3), color, { shade: shade(color, -0.12), light: false, sd: 3, lw: 1.6, line: shade(color, -0.35) });
  }),
  star: (color = '#ffd84a') => sprite(`star|${color}`, 18, 18, 9, 9, (g) => star(g, 0, 0, 7, color, { lw: 1.8 })),
  sparkle: (color) => sprite(`sparkle|${color}`, 18, 18, 9, 9, (g) => { sparkle(g, 0, 0, 8, color); sparkle(g, 0, 0, 3.5, '#ffffff'); }),
  streak: (color) => sprite(`streak|${color}`, 22, 10, 11, 5, (g) => {
    line(g, [[-8, 0], [8, 0]], alpha(color, 0.35), 7, { raw: true });
    line(g, [[-7, 0], [7, 0]], color, 3.4, { raw: true });
    line(g, [[-2, 0], [7, 0]], '#ffffff', 1.3, { raw: true });
  }),
  plank: (color) => sprite(`plank|${color}`, 22, 10, 11, 5, (g) => {
    rrect(g, -9, -3, 18, 6, 1.5, color, { lw: 1.6 });
    line(g, [[-5, 0], [5, 0]], shade(color, -0.3), 1);
  }),
  shard: (color) => sprite(`shard|${color}`, 16, 16, 8, 8, (g) => rpoly(g, [[-5, -3], [1, -6], [6, -1], [3, 5], [-4, 4]], 1.2, color, { lw: 1.6 })),
  leaf: (color = '#6fb64a') => sprite(`leaf|${color}`, 16, 12, 8, 6, (g) => {
    soft(g, [[-7, 0], [-2, -5], [6, -2], [7, 0], [2, 4], [-3, 3]], color, { lw: 1.4 });
    line(g, [[-6, 0], [6, -1]], shade(color, -0.35), 1);
  }),
  note: (color = '#7a4bd1') => sprite(`note|${color}`, 16, 20, 7, 12, (g) => {
    limb(g, [[2.5, 4], [2.5, -9]], 1.6, color, { lw: 1.4 });
    paint(g, (c) => { c.moveTo(2.5, -9); c.quadraticCurveTo(8, -7, 7, -2); c.quadraticCurveTo(6, -5, 2.5, -5); c.closePath(); }, color, { lw: 1.4, light: false });
    ellipse(g, 0, 4.5, 3.4, 2.6, color, { rot: -0.4, lw: 1.6 });
  }),
  heart: (color = '#ff6f91') => sprite(`heart|${color}`, 16, 16, 8, 8, (g) => {
    paint(g, (c) => { c.moveTo(0, 5); c.bezierCurveTo(-8, -1, -5, -8, 0, -4); c.bezierCurveTo(5, -8, 8, -1, 0, 5); c.closePath(); }, color, { lw: 1.6 });
  }),
  plus: (color = '#4fc35a') => sprite(`plus|${color}`, 16, 16, 8, 8, (g) => {
    rpoly(g, [[-2, -6], [2, -6], [2, -2], [6, -2], [6, 2], [2, 2], [2, 6], [-2, 6], [-2, 2], [-6, 2], [-6, -2], [-2, -2]], 0.8, color, { lw: 1.6 });
  }),
  ember: (color = '#ff9a2a') => sprite(`ember|${color}`, 14, 14, 7, 7, (g) => { glow(g, 0, 0, 7, color, 0.9); circle(g, 0, 0, 1.8, '#fff2b0', { outline: false, shade: false, light: false }); }),
  hammer: () => sprite('hammer', 22, 22, 11, 11, (g) => {
    limb(g, [[-1, 8], [3, -4]], 2.6, '#b07a45');
    rrect(g, -3, -9, 12, 6, 1.5, '#9aa3ad', { lw: 1.8 });
  }),
  sandwich: () => sprite('sandwich', 22, 18, 11, 9, (g) => {
    rpoly(g, [[-8, 3], [8, 3], [6, 6], [-6, 6]], 1.5, '#e8c07a', { lw: 1.6 });
    soft(g, [[-9, 1], [-4, 0], [0, 2], [4, 0], [9, 1], [9, 3], [-9, 3]], '#6fbf4a', { lw: 1.4, light: false });
    rpoly(g, [[-8, -1], [8, -1], [8, 1], [-8, 1]], 0.5, '#e56b5d', { lw: 1.2, light: false, shade: false });
    paint(g, (c) => { c.moveTo(-8, -1); c.quadraticCurveTo(-8, -7, 0, -7); c.quadraticCurveTo(8, -7, 8, -1); c.closePath(); }, '#f0cd8a', { lw: 1.6 });
  }),
  horn: () => sprite('horn', 34, 22, 6, 11, (g) => {
    paint(g, (c) => { c.moveTo(-2, -2); c.lineTo(14, -4); c.quadraticCurveTo(22, -10, 26, -9); c.lineTo(26, 9); c.quadraticCurveTo(22, 10, 14, 4); c.lineTo(-2, 2); c.closePath(); }, '#f2c230', { lw: 1.8 });
    ellipse(g, 26, 0, 2.5, 9, '#c9971c', { lw: 1.8 });
    rrect(g, -5, -2.5, 5, 5, 1, '#c9971c', { lw: 1.6 });
  }),
  coin: () => sprite('coin', 16, 16, 8, 8, (g) => { circle(g, 0, 0, 6, '#f2c230', { lw: 1.8 }); circle(g, 0, 0, 3, '#ffe08a', { outline: false, light: false, shade: false }); }),
  scorch: () => sprite('scorch', 64, 40, 32, 20, (g) => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30);
    gr.addColorStop(0, 'rgba(30,22,18,0.55)');
    gr.addColorStop(0.6, 'rgba(30,22,18,0.3)');
    gr.addColorStop(1, 'rgba(30,22,18,0)');
    g.fillStyle = gr;
    g.scale(1, 0.6);
    g.beginPath(); g.arc(0, 0, 30, 0, TAU); g.fill();
  }, 2),
  goblin: (color) => sprite(`goblin|${color.main}`, 30, 30, 15, 15, (g) => flungGoblin(g, color, 18, 0)),
  // A bite out of something: the curve of the bite, and the two orange teeth that did it.
  teeth: () => sprite('teeth', 22, 18, 11, 9, (g) => {
    paint(g, (c) => { c.moveTo(-9, -3); c.quadraticCurveTo(0, 7, 9, -3); c.quadraticCurveTo(0, 2, -9, -3); c.closePath(); }, '#fff6e8', { lw: 1.6, light: false });
    for (const s of [-1, 1]) rrect(g, s > 0 ? 0.4 : -4.4, -7, 4, 7.5, 1.2, '#ff8b1f', { lw: 1.4, shade: '#d96a10', light: '#ffc27a' });
  }),
  // A round drop: mud, pond water, or sweat.
  drop: (color) => sprite(`drop|${color}`, 12, 14, 6, 8, (g) => {
    paint(g, (c) => { c.moveTo(0, -6); c.quadraticCurveTo(4.6, 0, 3.6, 2.6); c.arc(0, 2.6, 3.6, 0, Math.PI); c.quadraticCurveTo(-4.6, 0, 0, -6); c.closePath(); }, color, { lw: 1.3, light: false, sd: 1 });
    circle(g, -1.2, 1.6, 0.9, 'rgba(255,255,255,0.7)', { outline: false, light: false, shade: false });
  }),
  // A sock out of a dungeon's keyhole: a toe, a heel, and stripes. Nobody knows whose.
  sock: (color) => sprite(`sock|${color}`, 18, 20, 9, 10, (g) => {
    const build = (c) => { c.moveTo(-3, -8); c.lineTo(3, -8); c.lineTo(3, 2); c.quadraticCurveTo(8, 2, 8, 5.5); c.quadraticCurveTo(8, 8.5, 3, 8.5); c.lineTo(-1, 8.5); c.quadraticCurveTo(-3, 8.5, -3, 5); c.closePath(); };
    paint(g, build, color, { lw: 1.4, light: false, sd: 1 });
    g.save(); g.beginPath(); build(g); g.clip();
    g.fillStyle = '#ffffff';
    for (const y of [-6.5, -3]) g.fillRect(-4, y, 8, 1.6);
    g.fillRect(-4, 4.5, 14, 4.5);
    g.restore();
    paint(g, build, null, { lw: 1.4 });
  }),
  // A goose feather, white, with a quill.
  feather: () => sprite('feather', 16, 12, 8, 6, (g) => {
    soft(g, [[-7, 0.5], [-2, -3.5], [5, -2.2], [7, 0], [2, 2.6], [-4, 2.2]], '#fbfbf6', { lw: 1.2, shade: '#dcd9cf', light: false });
    line(g, [[-7.5, 0.6], [6, -0.6]], '#c9c2b6', 0.9);
  }),
  // Where Gerald came up, or went down: a heap of fresh dirt, with a worm who is not pleased.
  molehill: () => sprite('molehill', 84, 48, 42, 30, (g) => {
    g.fillStyle = 'rgba(40,28,20,0.28)';
    g.beginPath(); g.ellipse(2, 4, 36, 11, 0, 0, TAU); g.fill();
    paint(g, (c) => { c.moveTo(-34, 4); c.bezierCurveTo(-28, -12, -12, -22, 2, -21); c.bezierCurveTo(16, -20, 30, -10, 35, 4); c.quadraticCurveTo(0, 10, -34, 4); c.closePath(); }, '#7a5a3e', { lw: 2, shade: '#5e4330', light: '#9a7654' });
    for (const [x, y, r] of [[-12, -12, 3.2], [6, -16, 2.6], [16, -7, 3], [-22, -2, 2.4], [24, 0, 2.2], [-3, -4, 2.8]]) paint(g, (c) => blobPath(c, x, y, r, r * 0.8, 5, 0.2, x + y), '#6b4f36', { lw: 1.2, light: false, shade: false });
    limb(g, [[-6, -18], [-4, -25], [0, -27], [2, -24]], 2.6, '#e89aa0', { smooth: true, lw: 1.3 });
    circle(g, 1.3, -24.5, 0.7, OUTLINE, { outline: false, light: false, shade: false });
    for (const s of [-1, 1]) limb(g, [[s * 30, 2], [s * 32, -6]], 1.4, '#6fb64a', { lw: 1 });
  }),
};

// ---------------------------------------------------------------------------------------------------
// A tiny seeded chance, so the same game makes the same mess.
// ---------------------------------------------------------------------------------------------------

function chance(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Particle kinds.
const PUFF = 1, STAR = 2, SPARK = 3, PLANK = 4, COIN = 5, SPARKLE = 6, CONFETTI = 7, RING = 8, ZAP = 9,
  LEAF = 10, NOTE = 11, EMBER = 12, ROCKET = 13, SHARD = 14, HAMMER = 15, HEART = 16, SNACK = 17, HORN = 18, PLUS = 19,
  TEETH = 20, DROP = 21, SOCK = 22, FEATHER = 23;

// The dust a place kicks up, by theme: pale on the moor, brown on the farm. The renderer kicks it up too.
export const DUST = { meadow: '#e2cda0', desert: '#ecd39c', snow: '#ffffff', volcano: '#9a8a80', castle: '#cfcbb8', piggy: '#b8946a' };
const BLAST = {
  keg: { shake: 7, ring: '#ffb03a' },
  meteor: { shake: 14, ring: '#ff6a2a' },
  // The land's: the volcano's fireballs land hard, the snowman's snowballs land soft.
  fireball: { shake: 9, ring: '#ff7a2a' },
  snowball: { shake: 4, ring: '#eaf6ff' },
  quake: { shake: 11, ring: '#c9a070' },
  burst: { shake: 0, ring: '#b78cff' },
  cannon: { shake: 2.5, ring: '#e8e1d6' },
  rock: { shake: 0, ring: '#e8e1d6' },
  hex: { shake: 0, ring: '#c27bff' },
  puff: { shake: 1.5, ring: '#fbf8f0' },
};
// What a wall throws about when it comes down, by its material (FACTIONS[f].buildings.wall.material).
const RUBBLE = {
  stone: { k: 'shard', color: '#b9b3aa' }, hedge: { k: 'leaf', color: '#5aa63f' },
  wood: { k: 'plank', color: '#b07a45' }, rock: { k: 'shard', color: '#8d8296' },
  reed: { k: 'leaf', color: '#b8a55a' }, picket: { k: 'plank', color: '#f2ead6' }, storybook: { k: 'shard', color: '#e4d6f6' },
};
const DIRT = '#8a6a4a';
const HEX = '#c27bff';
// The three newest factions' things.
const MUD = '#7a5a3e';
const TURNIP = '#f1e4f4';
const STRAW = '#e8c66a';
const POND = '#8fd3ff';
const MOON = '#f6d76b';
const GLITTER = ['#ffb3e0', '#ffe08a', '#d8c4ff', '#ffffff'];
const CHEW = '#ff8b1f';
// How long each super's pictures last, in seconds. Static Shock is quick; Moonrise lingers.
const SUPER_LIFE = { moonrise: 2.2, shock: 0.9 };
const BREACH_LIFE = 1.6;
// A wall falls in a wave from the gate that broke: the far side goes down this long after.
export const BREACH_WAVE = 0.55;
// A dungeon door, in world units from its foot (the middle of its doorstep), up as -y: the doorway
// is 2 * half wide, its sides go straight up to spring and its arch tops out at top. The keyhole is
// at key, the owner's flag stands on the mound at flag, and the mound is w wide and h tall.
export const DOOR = { half: 26, spring: -40, top: -66, key: [9, -28], flag: [40, -84], w: 196, h: 104 };
// What flies out of a busy dungeon's keyhole, and the socks' colors. Nobody knows whose they are.
const SOCKS = ['#e0453a', '#2f7fe0', '#f2b632', '#6fbf4a', '#ff7ab8', '#9b5de5'];
const RASPBERRY = '#d6336c';
const ICE = '#dff4ff';
const FROZEN_FOR = 4;   // seconds a snowball's mark is remembered (it lasts as long as the stun)

// Where the land throws from, on a landmark's picture (src/gfx/terrain.js draws them with their
// foot that share of ry below the feature's middle): the volcano's crater, and the giant snowman's
// waving hand. { x, y (the ground under it), z (how high up) }, or null if the map has no such landmark.
const THROWS = { volcano: { foot: 0.55, dx: 0, z: 380 }, 'giant snowman': { foot: 0.45, dx: -120, z: 300 } };
export function throwPoint(map, name) {
  const T = THROWS[name];
  const f = T && map && Array.isArray(map.features) ? map.features.find((o) => o && o.type === 'landmark' && o.name === name && Number.isFinite(o.x) && Number.isFinite(o.y)) : null;
  if (!f) return null;
  return { x: f.x + T.dx, y: f.y + (f.ry || f.rx || 0) * T.foot, z: T.z };
}

export function createFx({ seed = 1, theme = 'meadow' } = {}) {
  const rnd = chance((seed * 2654435761) >>> 0);
  const R = (lo, hi) => lo + (hi - lo) * rnd();
  let dust = DUST[theme] || DUST.meadow;
  let clock = 0;

  // The ring of particles. A slot with life 0 is free.
  const P = new Array(CAP);
  for (let i = 0; i < CAP; i++) {
    P[i] = { k: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, bounce: 0, drag: 0, age: 0, life: 0, size: 1, grow: 0,
      rot: 0, vr: 0, color: '#fff', color2: '#fff', alpha: 1, faction: null, pts: null, x2: 0, y2: 0, delay: 0 };
  }
  let next = 0, live = 0;

  function spawn(k, x, y, life) {
    const p = P[next];
    next = (next + 1) % CAP;
    p.k = k; p.x = x; p.y = y; p.z = 0; p.vx = 0; p.vy = 0; p.vz = 0; p.g = 0; p.bounce = 0.3; p.drag = 0;
    p.age = 0; p.life = life; p.size = 1; p.grow = 0; p.rot = 0; p.vr = 0; p.color = '#ffffff'; p.color2 = '#ffffff'; p.alpha = 1;
    p.faction = null; p.pts = null; p.delay = 0;
    return p;
  }

  const decals = [];     // { kind: 'scorch' | 'crack' | 'molehill', x, y, r, age, life, pts }
  const floaters = [];   // { text, x, y, age, life, color, size, delay }
  const bubbles = [];    // { unit, x, y, top, text, age, life, w, font }
  const blasts = [];     // { x, y, power, age }
  const pendingBarks = new Map();   // `${player}:${party}` -> clock time it expires
  const hammerT = new Map();        // building id -> seconds until its next tap
  const breaches = [];              // see fx.breaches
  const supers = [];                // see fx.supers
  const frogs = new Set();          // ids of units that are frogs right now
  const nets = new Map();           // see fx.nets
  const sheep = new Set();          // ids of Wolves in Sheep's Clothing nobody has noticed yet
  const riddles = new Map();        // Sphinx id -> its b.auraT at the last step
  const frozen = new Map();         // see fx.frozen
  const doorT = new Map();          // dungeon index -> seconds until its keyhole next coughs something up
  const noiseT = new Map();         // geese or pigs area id -> seconds until they next say so
  let lastDeathWord = -9, lastDodgeWord = -9, lastFightBark = -9, lastWinBark = -9, lastFrogWord = -9, lastLunchWord = -9, lastRebornWord = -9,
    lastSheepWord = -9, lastRiddleWord = -9, lastBonkWord = -9, lastBrrWord = -9, fireworkT = 0;
  let hitBudget = 0, healBudget = 0, lunchBudget = 0, chewBudget = 0, doorBudget = 0;
  // Within one batch of events: the super that is catching what it did (the units Moonrise mends,
  // the units Static Shock strikes), the first gate that fell (where a breach starts), whether a
  // wall's gates have said Ta-da yet, whether anyone's lunch is out, whether anyone is chewing, and
  // whether the volcano or the snowman has already been seen to throw.
  let catching = null, firstGate = null, wallDone = false, lunchOut = false, chewOut = false, thrown = false;

  // ---- making things ------------------------------------------------------------------------------

  function puff(x, y, size, color, o = {}) {
    const p = spawn(PUFF, x + (o.dx || 0), y, o.life ?? R(0.5, 0.8));
    p.z = o.z ?? 0; p.size = size; p.grow = o.grow ?? 0.9; p.color = color; p.alpha = o.alpha ?? 1;
    p.vx = o.vx ?? R(-12, 12); p.vy = o.vy ?? R(-4, 4); p.vz = o.vz ?? R(8, 26); p.drag = o.drag ?? 1.5;
    p.rot = R(0, TAU); p.vr = R(-1, 1);
    p.delay = o.delay || 0;
    return p;
  }

  function stars(x, y, n, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + R(-0.4, 0.4);
      const p = spawn(STAR, x, y, R(0.55, 0.8));
      p.z = o.z ?? 18; p.size = o.size ?? R(0.55, 0.8); p.color = o.color || '#ffd84a';
      p.vx = Math.cos(a) * R(50, 90); p.vy = Math.sin(a) * R(10, 25); p.vz = R(40, 80); p.drag = 2.5;
      p.vr = R(-8, 8);
    }
  }

  function debris(k, x, y, n, color, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = R(0, TAU), sp = R(o.spMin ?? 40, o.spMax ?? 120);
      const p = spawn(k, x + R(-6, 6), y + R(-4, 4), o.life ?? R(0.9, 1.4));
      p.z = o.z ?? R(10, 30); p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp * 0.45;
      p.vz = R(o.upMin ?? 140, o.upMax ?? 260); p.g = o.g ?? 620; p.bounce = 0.35; p.color = color;
      p.size = o.size ?? R(0.8, 1.2); p.rot = R(0, TAU); p.vr = R(-12, 12);
      if (o.faction) p.faction = o.faction;
    }
  }

  function sparks(x, y, n, color, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = R(0, TAU), sp = R(o.spMin ?? 60, o.spMax ?? 160);
      const p = spawn(SPARK, x, y, o.life ?? R(0.18, 0.32));
      p.z = o.z ?? 16; p.vx = Math.cos(a) * sp; p.vy = 0; p.vz = Math.sin(a) * sp; p.drag = 4;
      p.rot = Math.atan2(-p.vz, p.vx); p.color = color; p.size = o.size ?? R(0.6, 1);
    }
  }

  function twinkles(k, x, y, n, color, o = {}) {
    for (let i = 0; i < n; i++) {
      const p = spawn(k, x + R(-(o.spread ?? 12), o.spread ?? 12), y + R(-4, 4), o.life ?? R(0.6, 1));
      p.z = (o.z ?? 16) + R(-6, 6); p.vz = o.vz ?? R(14, 34); p.vx = R(-10, 10); p.drag = 1;
      p.color = color; p.size = o.size ?? R(0.6, 1); p.rot = o.spin ? R(-0.5, 0.5) : 0; p.vr = o.spin ? R(-3, 3) : 0;
      p.delay = o.delay ? R(0, o.delay) : 0;
    }
  }

  function ring(x, y, r, color, o = {}) {
    const p = spawn(RING, x, y, o.life ?? 0.45);
    p.size = r; p.color = color; p.alpha = o.alpha ?? 0.9; p.delay = o.delay || 0; p.grow = o.width ?? 7;
    return p;
  }

  function confetti(x, y, n, colors, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = R(0, TAU), d = Math.sqrt(rnd()) * (o.r ?? 30);
      const p = spawn(CONFETTI, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6, R(1.4, 2.4));
      p.z = R(o.zMin ?? 30, o.zMax ?? 80); p.vz = R(60, 160); p.g = 260; p.bounce = 0;
      p.vx = R(-40, 40); p.vy = R(-12, 12); p.drag = 1.6; p.rot = R(0, TAU); p.vr = R(4, 12) * (rnd() < 0.5 ? -1 : 1);
      p.color = colors[i % colors.length]; p.size = R(0.8, 1.3);
    }
  }

  function zap(x1, y1, x2, y2) {
    const p = spawn(ZAP, x1, y1, 0.22);
    p.x2 = x2; p.y2 = y2;
    const n = 7, pts = [];
    const nx = -(y2 - y1), ny = x2 - x1, l = Math.hypot(nx, ny) || 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, j = i === 0 || i === n ? 0 : R(-1, 1) * Math.min(14, l * 0.12);
      pts.push(x1 + (x2 - x1) * t + (nx / l) * j, y1 + (y2 - y1) * t + (ny / l) * j);
    }
    p.pts = pts;
    p.color = '#b78cff';
  }

  function word(text, x, y, color = '#faf9f6', o = {}) {
    if (!text) return;
    if (floaters.length >= MAX_FLOATERS) floaters.shift();
    floaters.push({ text, x, y, age: 0, life: o.life ?? 1.4, color, size: o.size ?? 15, delay: o.delay || 0, rise: o.rise ?? 34 });
  }

  function say(unitId, text, seconds = 2.4) {
    if (!text || unitId === null || unitId === undefined) return;
    for (let i = 0; i < bubbles.length; i++) if (bubbles[i].unit === unitId) { bubbles.splice(i, 1); break; }
    if (bubbles.length >= MAX_BUBBLES) bubbles.shift();
    bubbles.push({ unit: unitId, x: NaN, y: NaN, top: -60, text: String(text), age: 0, life: Math.max(0.5, seconds || 2.4), w: 0, font: '' });
  }

  function decal(kind, x, y, r, life) {
    if (decals.length >= MAX_DECALS) decals.shift();
    const d = { kind, x, y, r, age: 0, life, pts: null };
    if (kind === 'crack') {
      const arms = [];
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU + R(-0.3, 0.3);
        const pts = [x, y];
        let px = x, py = y, a = a0;
        const steps = 4 + Math.floor(R(0, 3));
        for (let s = 0; s < steps; s++) {
          a += R(-0.5, 0.5);
          const len = (r / steps) * R(0.8, 1.15);
          px += Math.cos(a) * len; py += Math.sin(a) * len * 0.62;
          pts.push(px, py);
        }
        arms.push(pts);
      }
      d.pts = arms;
    } else if (kind === 'snow') {
      // A splat of snow: a few lumps round the middle, flat on the ground.
      const lumps = [[0, 0, r * 0.62]];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + R(-0.4, 0.4), far = r * R(0.45, 0.75);
        lumps.push([Math.cos(a) * far, Math.sin(a) * far * 0.6, r * R(0.22, 0.36)]);
      }
      d.pts = lumps;
    }
    decals.push(d);
  }

  function blast(x, y, power) {
    if (!(power > 0)) return;
    if (blasts.length >= 16) blasts.shift();
    blasts.push({ x, y, power, age: 0 });
  }

  function poof(x, y, big = false) {
    const n = big ? 7 : 5;
    for (let i = 0; i < n; i++) puff(x + R(-10, 10), y + R(-3, 3), R(big ? 11 : 8, big ? 16 : 13), '#ffffff', { z: R(8, 26), vz: R(10, 30), life: R(0.5, 0.8) });
    stars(x, y, big ? 4 : 3);
  }

  // One bit of rubble flung from (x, y), after a wait.
  function bit(k, x, y, color, delay, out) {
    const a = out + R(-0.7, 0.7), sp = R(50, 120);
    const p = spawn(k, x + R(-8, 8), y + R(-4, 4), R(0.9, 1.3));
    p.z = R(14, 40); p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp * 0.45;
    p.vz = R(150, 250); p.g = 620; p.bounce = 0.35; p.color = color;
    p.size = R(0.8, 1.15); p.rot = R(0, TAU); p.vr = R(-12, 12); p.delay = delay;
  }

  // The material a player's wall is made of.
  function rubbleOf(game, owner) {
    const p = game && game.players ? game.players[owner] : null;
    const w = p && FACTIONS[p.faction] && FACTIONS[p.faction].buildings.wall;
    return RUBBLE[w && w.material] || RUBBLE.stone;
  }
  const kindOf = (r) => (r.k === 'leaf' ? LEAF : r.k === 'plank' ? PLANK : SHARD);

  // A wall comes down: dust and bits all the way round the ring, in a wave from the gate that broke.
  function breach(e, game) {
    const x = Number.isFinite(e.x) ? e.x : 0, y = Number.isFinite(e.y) ? e.y : 0, r = Number.isFinite(e.r) && e.r > 0 ? e.r : 300;
    let origin = -Math.PI / 2;
    if (firstGate && Math.abs(Math.hypot(firstGate.x - x, firstGate.y - y) - r) < 80) origin = Math.atan2(firstGate.y - y, firstGate.x - x);
    firstGate = null;
    const rub = rubbleOf(game, e.owner), k = kindOf(rub);
    const n = Math.round(clamp((TAU * r) / 95, 12, 30));
    for (let i = 0; i < n; i++) {
      const a = origin + (i / n) * TAU;
      let d = Math.abs(((a - origin) % TAU + TAU) % TAU);
      if (d > Math.PI) d = TAU - d;
      const delay = (d / Math.PI) * BREACH_WAVE + 0.05;
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      puff(px, py, R(14, 22), dust, { z: R(4, 26), vz: R(14, 40), vx: Math.cos(a) * R(10, 40), vy: Math.sin(a) * R(4, 14), life: R(0.9, 1.3), delay });
      if (i % 2 === 0) bit(k, px, py, rub.color, delay, a);
      if (i % 5 === 0) {
        const s = spawn(STAR, px, py, R(0.55, 0.8));
        s.z = 30; s.size = 0.6; s.color = '#ffd84a'; s.vz = R(40, 70); s.vx = Math.cos(a) * 50; s.drag = 2.5; s.vr = R(-8, 8); s.delay = delay;
      }
    }
    blast(x, y, 9);
    const gx = x + Math.cos(origin) * r, gy = y + Math.sin(origin) * r;
    word(floatWord('breach', rnd()), gx, gy - 130, '#faf9f6', { size: 22, life: 2.2 });
    breaches.push({ zone: e.zone, owner: e.owner, x, y, r, origin, age: 0, life: BREACH_LIFE });
    if (breaches.length > 12) breaches.shift();
  }

  // Gerald comes up, or goes down: a heap of dirt and a spray of clods.
  function molehill(x, y) {
    for (let i = 0; i < 7; i++) puff(x + R(-20, 20), y + R(-6, 6), R(9, 15), DIRT, { z: R(2, 20), vz: R(20, 50), life: R(0.6, 1) });
    debris(SHARD, x, y, 8, '#6b4f36', { spMax: 110, upMin: 160, upMax: 260, size: R(0.6, 0.9) });
    stars(x, y, 2, { z: 34 });
    decal('molehill', x, y, 34, 8);
  }

  // A blow Packed Lunch kept from sending a unit home: crumbs, and now and then a word.
  function crumbs(u) {
    if (lunchBudget < 1) return;
    lunchBudget -= 1;
    debris(SHARD, u.x, u.y, 4, rnd() < 0.5 ? '#e8c07a' : '#c98a3e', { z: 26, spMin: 30, spMax: 80, upMin: 80, upMax: 150, size: 0.42, life: 0.7 });
    if (rnd() < 0.25) { const p = spawn(SNACK, u.x, u.y, 1); p.z = 34; p.vz = 40; p.drag = 0.6; p.vr = R(-2, 2); p.size = 0.6; }
    if (clock - lastLunchWord > 2.5 && rnd() < 0.3) { lastLunchWord = clock; word(floatWord('lunch', rnd()), u.x, u.y - 64, '#ffe08a', { size: 13 }); }
  }
  const lunchFor = (game, owner) => {
    const p = game && game.players ? game.players[owner] : null;
    return !!(p && p.super && p.super.id === 'lunch' && p.super.active > 0);
  };
  // Is this unit one that a blow would have sent home, but lunch said no?
  const saved = (game, u) => !!(u && !u.dead && u.hp <= 1.001 && lunchFor(game, u.owner));

  // A unit turns into a frog, or back: a small green-and-white poof.
  function frogPoof(u, into) {
    const y = u.y;
    for (let i = 0; i < 4; i++) puff(u.x + R(-9, 9), y + R(-3, 3), R(7, 11), i === 0 ? '#9fdc7a' : '#ffffff', { z: R(6, 22), vz: R(10, 28), life: R(0.45, 0.7) });
    stars(u.x, y, 2, { z: 26, size: 0.5 });
    if (into && clock - lastFrogWord > 1.5 && rnd() < 0.4) { lastFrogWord = clock; word(floatWord('frog', rnd()), u.x, y - 46, '#c8f5a8', { size: 13 }); }
  }

  // Watches every unit for frogs coming and going. A frog that went home goes with its own poof.
  // And for a Wolf in Sheep's Clothing that has just been found out: its fleece comes off.
  function frogWatch(game) {
    if (!game || !Array.isArray(game.units)) return;
    for (const u of game.units) {
      if (u.hidden && !u.dead) sheep.add(u.id);
      if (u.dead || !u.status || !(u.status.frog > 0) || frogs.has(u.id)) continue;
      frogs.add(u.id);
      frogPoof(u, true);
    }
    if (sheep.size) {
      for (const id of sheep) {
        const u = game.unitById ? game.unitById(id) : null;
        if (!u) { sheep.delete(id); continue; }
        if (u.hidden) continue;
        sheep.delete(id);
        for (let i = 0; i < 4; i++) puff(u.x + R(-10, 10), u.y + R(-3, 3), R(8, 12), '#f7f3e8', { z: R(16, 36), vz: R(20, 50), vx: R(-40, 40), life: R(0.5, 0.8) });
        stars(u.x, u.y, 2, { z: 40, size: 0.55 });
        if (clock - lastSheepWord > 1.5) { lastSheepWord = clock; word(floatWord('unmasked', rnd()), u.x, u.y - 70, '#f7f3e8', { size: 15 }); }
      }
    }
    if (!frogs.size) return;
    for (const id of frogs) {
      const u = game.unitById ? game.unitById(id) : null;
      if (!u) { frogs.delete(id); continue; }
      if (!(u.status && u.status.frog > 0)) { frogs.delete(id); frogPoof(u, false); }
    }
  }

  // Watches every Sphinx for a riddle (its b.auraT jumps up when it asks one: the rules send no
  // event). Somebody stopped to think says so, now and then. The renderer draws the "?" marks.
  function riddleWatch(game) {
    if (!game || !Array.isArray(game.buildings)) return;
    for (const b of game.buildings) {
      const r = b.def && b.def.traits ? b.def.traits.riddle : null;
      if (!r || b.dead || !(b.built >= 1)) continue;
      const was = riddles.get(b.id);
      riddles.set(b.id, b.auraT);
      if (was === undefined || !(b.auraT > was + 0.5)) continue;
      if (clock - lastRiddleWord < 2 || !game.units) continue;
      let who = null, bd = Infinity;
      for (const u of game.units) {
        if (u.dead || u.team === b.team || !(u.status && u.status.stun > 0)) continue;
        const d = Math.hypot(u.x - b.x, u.y - b.y);
        if (d < bd && d <= r.range + 30) { bd = d; who = u; }
      }
      if (who) { lastRiddleWord = clock; word(floatWord('riddle', rnd()), who.x, who.y - 72, '#fff3b0', { size: 15 }); }
    }
    if (riddles.size > 32) for (const id of riddles.keys()) { const b = game.buildingById ? game.buildingById(id) : null; if (!b) riddles.delete(id); }
  }

  // The Big Chew is on for this player.
  const chewFor = (game, owner) => {
    const p = game && game.players ? game.players[owner] : null;
    return !!(p && p.super && p.super.id === 'chew' && p.super.active > 0);
  };

  // A building hit just now by a unit of a player whose Big Chew is on: tooth marks fly off it.
  function chewBite(e, game, x, y) {
    if (chewBudget < 1 || !game.buildingById) return;
    const b = game.buildingById(e.target);
    const by = b ? b.hitBy : null;
    if (!by || !chewFor(game, by.owner) || !(game.time - b.hitAt < 0.2)) return;
    chewBudget -= 1;
    debris(TEETH, x, y, 1, CHEW, { z: R(40, 80), spMin: 50, spMax: 120, upMin: 140, upMax: 230, size: R(1.15, 1.5), life: 1 });
  }

  // Somebody turned up. A wild nutria digs its way out of the ground, a Hutch's guard hops out of
  // the straw, a Pup splashes out of the pond, and a Phoenix that comes back does it in flames.
  function turnUp(u) {
    const x = u.x, y = u.y;
    if (u.reborn && u.type === 'phoenix') {
      ring(x, y, 46, '#ffb03a', { life: 0.45, width: 8 });
      puff(x, y, 18, '#ffc94a', { z: 22, life: 0.35, grow: 0.8, vz: 0 });
      for (let i = 0; i < 4; i++) puff(x + R(-14, 14), y + R(-5, 5), R(9, 13), i % 2 ? '#ff8a3a' : '#ffe08a', { z: R(10, 34), vz: R(30, 60), life: R(0.4, 0.7) });
      twinkles(EMBER, x, y, 8, '#ff9a2a', { spread: 18, z: 24, vz: R(50, 80), life: 0.9 });
      if (clock - lastRebornWord > 1.2) { lastRebornWord = clock; word(floatWord('reborn', rnd()), x, y - 70, '#ffd27a', { size: 15 }); }
      return;
    }
    if (u.wild) {
      for (let i = 0; i < 2; i++) puff(x + R(-6, 6), y + R(-2, 2), R(6, 9), DIRT, { z: 2, vz: R(14, 30), life: R(0.4, 0.6) });
      debris(SHARD, x, y, 3, '#6b4f36', { spMin: 20, spMax: 70, upMin: 110, upMax: 170, size: R(0.45, 0.6), life: 0.7 });
      return;
    }
    if (u.type === 'nutria') {
      // A Hutch's guard: out of the straw, with some of the straw.
      debris(PLANK, x, y, 3, STRAW, { spMin: 20, spMax: 70, upMin: 100, upMax: 170, size: R(0.4, 0.55), life: 0.8 });
      puff(x, y, 7, dust, { z: 4, vz: 12, life: 0.4 });
      return;
    }
    if (u.type === 'pup') {
      debris(DROP, x, y, 4, POND, { spMin: 20, spMax: 60, upMin: 90, upMax: 150, size: R(0.5, 0.7), life: 0.6 });
      twinkles(HEART, x, y, 1, '#ff8fb1', { z: 26, vz: 30, life: 0.9, size: 0.55 });
    }
  }

  // A super went off. The ones that touch the whole map keep a record for the renderer.
  function superFx(e, game) {
    const x = Number.isFinite(e.x) ? e.x : 0, y = Number.isFinite(e.y) ? e.y : 0;
    const p = game && game.players ? game.players[e.player] : null;
    const team = p ? p.team : null;
    // The three newest factions' supers start at home.
    const home = p && game.buildingById ? game.buildingById(p.home) : null;
    const hx = home ? home.x : x, hy = home ? home.y : y;
    switch (e.id) {
      case 'moonrise': case 'shock': {
        const rec = { id: e.id, player: e.player, team, x, y, age: 0, life: SUPER_LIFE[e.id], units: [], pts: [] };
        supers.push(rec);
        if (supers.length > 8) supers.shift();
        catching = rec;
        break;
      }
      case 'gerald':
        molehill(x, y);
        word(floatWord('gerald', rnd()), x, y - 80, '#ffe08a', { size: 18, delay: 0.25 });
        break;
      case 'lunch': {
        for (let i = 0; i < 3; i++) {
          const s = spawn(SNACK, x + R(-30, 30), y + R(-10, 10), 1.4);
          s.z = R(20, 40); s.vz = R(40, 70); s.drag = 0.6; s.vr = R(-2, 2); s.size = 0.9; s.delay = i * 0.12;
        }
        break;
      }
      case 'family': {
        const slot = home && game.map && game.map.slots ? game.map.slots[home.slot] : null;
        const gate = slot && game.nav && game.nav.nodes ? game.nav.nodes.get(slot.node) : null;
        const gx = gate ? gate.x : home ? home.x : x, gy = gate ? gate.y : home ? home.y : y;
        for (let i = 0; i < 12; i++) puff(gx + R(-50, 50), gy + R(-18, 18), R(16, 26), dust, { z: R(2, 30), vz: R(14, 40), vx: R(-40, 40), life: R(1, 1.6), delay: R(0, 0.5) });
        stars(gx, gy, 3, { z: 40 });
        // One of the family says something on the way out.
        let best = null, bd = 260;
        if (game && game.units) for (const u of game.units) {
          if (u.dead || u.owner !== e.player || u.party !== null) continue;
          const d = Math.hypot(u.x - gx, u.y - gy);
          if (d < bd) { bd = d; best = u; }
        }
        if (best) say(best.id, barkLine('family', best.faction, rnd()), 2.6);
        break;
      }
      case 'overgrowth':
        twinkles(LEAF, x, y, 12, '#6fb64a', { z: 10, vz: 60, spread: 80, life: 1.1, spin: true });
        break;
      // The Big Chew: tooth marks burst out of the keep. The renderer has nothing to add: the tooth
      // marks off each building chewed say the rest.
      case 'chew':
        debris(TEETH, hx, hy, 14, CHEW, { z: R(50, 90), spMin: 60, spMax: 190, upMin: 180, upMax: 300, size: R(1, 1.4), life: 1.4 });
        stars(hx, hy, 3, { z: 70 });
        word(floatWord('chew', rnd()), hx, hy - 170, '#ffb36a', { size: 22, life: 2 });
        break;
      // Full Moon: the renderer brings the night (p.super.active). A howl goes up at home.
      case 'moon':
        twinkles(SPARKLE, hx, hy, 6, MOON, { spread: 60, z: 90, vz: 30, life: 1.2 });
        word(floatWord('moon', rnd()), hx, hy - 170, '#ffe9a0', { size: 22, life: 2 });
        break;
      // Call Mom: the wind of her wings at home as she takes off. The renderer flies her (the
      // 'dragon' area).
      case 'mom':
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          puff(hx + Math.cos(a) * 60, hy + Math.sin(a) * 26, R(14, 20), dust, { z: R(4, 20), vx: Math.cos(a) * 60, vy: Math.sin(a) * 20, vz: R(10, 30), life: R(0.8, 1.1) });
        }
        twinkles(LEAF, hx, hy, 6, '#6fb64a', { z: 20, vz: 70, spread: 70, life: 1.1, spin: true });
        word(floatWord('mom', rnd()), hx, hy - 170, '#ffd0e8', { size: 22, life: 2 });
        break;
      default: break;
    }
  }

  // ---- dungeons -------------------------------------------------------------------------------------

  // A sock flung out of a busy dungeon's keyhole, at height z.
  function sock(x, y, z) {
    const p = spawn(SOCK, x, y, R(1.1, 1.5));
    p.z = z; p.vx = R(-90, 90); p.vy = R(8, 40); p.vz = R(170, 250); p.g = 620; p.bounce = 0.3;
    p.rot = R(0, TAU); p.vr = R(-10, 10); p.size = R(0.9, 1.15); p.color = SOCKS[Math.floor(rnd() * SOCKS.length) % SOCKS.length];
  }

  // Something happened at a dungeon's door, whose foot is (x, y).
  function delve(e, game, x, y) {
    const p = game && game.players ? game.players[e.player] : null;
    switch (e.phase) {
      // In they go, one at a time: a small poof in the doorway. A whole party going in at once
      // shares a budget, so it is a few poofs and not a fog.
      case 'enter':
        if (doorBudget < 1) break;
        doorBudget -= 1;
        for (let i = 0; i < 2; i++) puff(x + R(-14, 14), y + R(0, 4), R(7, 10), '#ffffff', { z: R(8, 26), vz: R(10, 24), life: R(0.4, 0.6) });
        if (rnd() < 0.4) stars(x, y + 2, 1, { z: 30, size: 0.5 });
        break;
      // Home for a snack from in there: out of the doorway, in the usual puff.
      case 'snack':
        poof(x, y + 8, false);
        if (rnd() < 0.3) { const s = spawn(SNACK, x, y + 8, 1.3); s.z = 30; s.vz = 46; s.vy = 20; s.drag = 0.6; s.vr = R(-2, 2); s.size = 0.8; }
        if (clock - lastDeathWord > 0.9 && rnd() < 0.3) { lastDeathWord = clock; word(floatWord('death', rnd()), x, y - 90, '#faf9f6', { size: 13 }); }
        break;
      // A Phoenix back for another go, in there: a lick of flame out of the keyhole.
      case 'rise': {
        const kx = x + DOOR.key[0], kz = -DOOR.key[1];
        puff(kx, y + 2, 12, '#ffc94a', { z: kz, life: 0.35, grow: 0.8, vz: 0 });
        twinkles(EMBER, kx, y + 2, 6, '#ff9a2a', { spread: 10, z: kz, vz: R(50, 80), life: 0.8 });
        if (clock - lastRebornWord > 1.2) { lastRebornWord = clock; word(floatWord('reborn', rnd()), x, y - 110, '#ffd27a', { size: 15 }); }
        break;
      }
      case 'loot': loot(e, game, p, x, y); break;
      // Everybody in there went home, or gave up: the monster blows a raspberry after them.
      case 'fail':
        puff(x, y + 6, 20, RASPBERRY, { z: 26, vz: 6, vy: 30, life: 0.7, grow: 0.7, alpha: 0.9 });
        for (let i = 0; i < 4; i++) {
          puff(x + R(-12, 12), y + 6, R(8, 12), i % 2 ? '#f07ca8' : '#ffd0e0', { z: R(14, 34), vx: R(-50, 50), vy: R(30, 70), vz: R(10, 30), life: R(0.5, 0.8), delay: 0.05 + i * 0.05 });
        }
        debris(DROP, x, y + 4, 5, '#f07ca8', { z: 26, spMin: 30, spMax: 90, upMin: 60, upMax: 140, size: R(0.5, 0.7), life: 0.7 });
        word(floatWord('raspberry', rnd()), x, y - 100, '#ffb3d0', { size: 18, life: 1.8 });
        break;
      // Restocked: the door opens again, and the lights come on inside.
      case 'open':
        for (let i = 0; i < 4; i++) puff(x + R(-24, 24), y + R(0, 6), R(9, 13), dust, { z: R(4, 20), vz: R(10, 30), life: R(0.6, 0.9) });
        twinkles(SPARKLE, x, y + 2, 4, '#ffe9a8', { spread: DOOR.half, z: 30, vz: 20, life: 0.9 });
        break;
      default: break;
    }
  }

  // The loot bursts out of the door: coins and the amount, a shower of shiny bits, or confetti
  // and the card's name.
  function loot(e, game, p, x, y) {
    ring(x, y + 4, 60, '#ffe08a', { life: 0.5, width: 6, alpha: 0.8 });
    if (e.loot === 'gold') {
      debris(COIN, x, y + 6, 12, '#f2c230', { z: 30, upMin: 220, upMax: 330, spMin: 30, spMax: 120, life: 1.6, size: 1, faction: p ? p.faction : null });
      twinkles(SPARKLE, x, y + 4, 5, '#fff3b0', { spread: 30, z: 40, vz: 50, life: 1 });
      word(`+${Math.round(e.amount || 0)}`, x, y - 120, '#ffd84a', { size: 22, life: 2, delay: 0.3 });
    } else if (e.loot === 'armor') {
      debris(SHARD, x, y + 6, 10, '#d5dde6', { z: 30, upMin: 200, upMax: 300, spMin: 30, spMax: 110, life: 1.3, size: R(0.6, 0.9) });
      twinkles(SPARKLE, x, y + 4, 12, '#ffffff', { spread: 44, z: 46, vz: R(50, 80), life: 1.2, delay: 0.3 });
      twinkles(SPARKLE, x, y + 4, 6, '#bfe3ff', { spread: 30, z: 30, vz: 40, life: 1 });
      word(floatWord('shiny', rnd()), x, y - 120, '#e8f1ff', { size: 20, life: 2, delay: 0.3 });
    } else {
      const c = colorOfPlayer(p && Number.isInteger(p.color) ? p.color : e.player);
      confetti(x, y + 4, 40, [c.main, c.light, '#ffffff', '#ffd84a'], { r: 40, zMin: 60, zMax: 120 });
      const info = e.upgrade && game && typeof game.upgradeInfo === 'function' ? game.upgradeInfo(e.player, e.upgrade) : null;
      word(info && info.name ? info.name : floatWord('built', rnd()), x, y - 130, '#ffe08a', { size: 20, life: 2.4, delay: 0.3 });
    }
  }

  // A fight going on in a dungeon: stars, puffs, and the odd sock out of the keyhole, and now and
  // then a word.
  function delving(game, dt) {
    const list = game && Array.isArray(game.dungeons) ? game.dungeons : null;
    if (!list || !list.length || game.phase === 'over') return;
    for (const d of list) {
      if (!d || d.state !== 'busy' || !Number.isFinite(d.x) || !Number.isFinite(d.y)) { if (d && doorT.size) doorT.delete(d.index); continue; }
      let t = doorT.get(d.index);
      if (t === undefined) t = R(0, 0.3);
      t -= dt;
      if (t <= 0 && game.phase === 'fight') {
        t = R(0.3, 0.6);
        const kx = d.x + DOOR.key[0], kz = -DOOR.key[1], roll = rnd();
        if (roll < 0.12) sock(kx, d.y + 2, kz);
        else if (roll < 0.45) stars(kx, d.y + 2, 1, { z: kz, size: R(0.45, 0.65) });
        else puff(kx + R(-3, 3), d.y + 2, R(5, 8), '#ece7dd', { z: kz, vx: R(-30, 30), vy: R(5, 25), vz: R(20, 40), life: R(0.5, 0.8) });
        if (clock - lastBonkWord > 3.5 && rnd() < 0.25) { lastBonkWord = clock; word(floatWord('bonk', rnd()), kx + 34, d.y - 60, '#faf9f6', { size: 14 }); }
      }
      doorT.set(d.index, t);
    }
  }

  // ---- the land -------------------------------------------------------------------------------------

  // Geese honk now and then, and pigs on the run oink.
  function noises(game, dt) {
    const areas = game && Array.isArray(game.areas) ? game.areas : null;
    if (!areas || game.phase !== 'fight') return;
    for (const a of areas) {
      if (!a || a.cancelled || !Number.isFinite(a.x) || !Number.isFinite(a.y)) continue;
      const geese = a.kind === 'geese';
      if (!geese && !(a.kind === 'stampede' && a.running)) continue;
      let t = noiseT.get(a.id);
      if (t === undefined) t = R(0.6, 1.4);
      t -= dt;
      if (t <= 0) {
        t = R(1.4, 2.6);
        const r = Number.isFinite(a.r) && a.r > 0 ? a.r : 60;
        word(floatWord(geese ? 'honk' : 'oink', rnd()), a.x + R(-r, r) * 0.6, a.y - (geese ? 60 : 70), geese ? '#ffffff' : '#ffc2d4', { size: 15 });
      }
      noiseT.set(a.id, t);
    }
    if (noiseT.size > 16) for (const id of noiseT.keys()) if (!areas.some((a) => a && a.id === id)) noiseT.delete(id);
  }

  // The land joins in: a 'hazard' event at (x, y).
  function hazard(e, game, x, y) {
    const r = Number.isFinite(e.r) && e.r > 0 ? e.r : 100;
    switch (e.kind) {
      // The volcano coughs, or the snowman puffs, as it throws: once for the whole throw.
      case 'fireballs': case 'snowballs': {
        if (e.phase !== 'warn' || thrown) break;
        thrown = true;
        const E = RULES.effects[e.kind];
        const at = throwPoint(game && game.map, E && E.landmark);
        if (!at) break;
        if (e.kind === 'fireballs') {
          for (let i = 0; i < 6; i++) puff(at.x + R(-40, 40), at.y, R(18, 28), i % 3 ? '#6b625c' : '#8b827a', { z: at.z + R(0, 30), vz: R(40, 90), vx: R(-30, 30), life: R(1.2, 1.8), delay: i * 0.08 });
          twinkles(EMBER, at.x, at.y, 8, '#ff9a2a', { spread: 40, z: at.z, vz: R(80, 140), life: 1 });
          blast(at.x, at.y, 3);
        } else {
          for (let i = 0; i < 4; i++) puff(at.x + R(-14, 14), at.y, R(8, 12), '#ffffff', { z: at.z + R(-10, 10), vz: R(10, 30), vx: R(-30, 30), life: R(0.5, 0.8) });
          twinkles(SPARKLE, at.x, at.y, 3, ICE, { spread: 16, z: at.z, life: 0.7 });
        }
        break;
      }
      // Down they come in a flurry of feathers, and off they go in another.
      case 'geese': {
        const start = e.phase === 'start';
        twinkles(FEATHER, x, y, start ? 8 : 6, '#ffffff', { spread: r * 0.6, z: start ? 70 : 30, vz: start ? -10 : 40, life: 1.4, spin: true });
        if (start) word(floatWord('honk', rnd()), x, y - 80, '#ffffff', { size: 18 });
        break;
      }
      // A storm blows in, and out, in a ring of dust.
      case 'sandstorm': {
        const n = e.phase === 'start' ? 12 : 8;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + R(-0.2, 0.2);
          puff(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.5, R(18, 28), dust, { z: R(4, 30), vx: Math.cos(a) * R(20, 50), vy: Math.sin(a) * R(8, 20), vz: R(10, 30), life: R(0.9, 1.4), alpha: 0.8 });
        }
        break;
      }
      // Pigs snort in a cloud at one end of a road, set off in a bigger one, and pull up at the other.
      case 'stampede':
        if (e.phase === 'warn') {
          for (let i = 0; i < 6; i++) puff(x + R(-30, 30), y + R(-10, 10), R(12, 18), dust, { z: R(4, 20), vz: R(10, 30), life: R(0.8, 1.2) });
          word(floatWord('oink', rnd()), x, y - 80, '#ffc2d4', { size: 18 });
        } else if (e.phase === 'start') {
          for (let i = 0; i < 10; i++) puff(x + R(-40, 40), y + R(-14, 14), R(14, 22), dust, { z: R(4, 26), vz: R(20, 40), vx: R(-40, 40), life: R(0.9, 1.4) });
          stars(x, y, 2, { z: 40 });
          blast(x, y, 2.5);
        } else {
          for (let i = 0; i < 6; i++) puff(x + R(-30, 30), y + R(-10, 10), R(14, 20), dust, { z: R(4, 20), vz: R(14, 30), life: R(0.8, 1.2) });
        }
        break;
      default: break;   // fog: the renderer draws it, from game.fog
    }
  }

  // ---- events ---------------------------------------------------------------------------------------

  function unitOf(game, id) { return game && game.unitById ? game.unitById(id) : null; }

  function onEvent(e, game) {
    const x = Number.isFinite(e.x) ? e.x : 0, y = Number.isFinite(e.y) ? e.y : 0;
    switch (e.type) {
      case 'spawn': {
        puff(x, y, R(6, 9), dust, { z: 2, vz: R(4, 10), life: 0.45 });
        const u = game ? unitOf(game, e.unit) : null;
        if (u && (u.wild || u.reborn || u.type === 'nutria' || u.type === 'pup')) turnUp(u);
        if (pendingBarks.size && u && u.party !== null) {
          const key = `${u.owner}:${u.party}`;
          const until = pendingBarks.get(key);
          if (until !== undefined) {
            pendingBarks.delete(key);
            if (until >= clock) say(u.id, barkLine('march', u.faction, rnd()), 2.4);
          }
        }
        break;
      }
      case 'attack':
        if (e.kind === 'melee' && e.unit !== undefined && clock - lastFightBark > 3.5 && rnd() < 0.03) {
          const u = unitOf(game, e.unit);
          if (u) { lastFightBark = clock; say(u.id, barkLine('fight', u.faction, rnd()), 1.8); }
        }
        // A swing at somebody lunch is keeping on their feet: the blow does nothing, so there is no
        // hit to show it. Crumbs say it instead.
        if (lunchOut && e.kind === 'melee' && e.unit !== undefined) {
          const u = unitOf(game, e.unit);
          const t = u && u.target !== null && u.target !== undefined ? unitOf(game, u.target) : null;
          if (saved(game, t)) crumbs(t);
        }
        if (e.building !== undefined && e.kind === 'cannonball') puff(x + R(-8, 8), y, 10, '#d9d4cc', { z: 62, vz: 20, life: 0.7 });
        break;
      case 'hit': {
        if (lunchOut && !e.building) { const u = unitOf(game, e.target); if (saved(game, u)) crumbs(u); }
        // Static Shock: every unit it strikes gets a bolt from the renderer, not sparks from here.
        if (catching && catching.id === 'shock' && e.kind === 'spark' && !e.building) {
          if (catching.pts.length < 1200) catching.pts.push(x, y);
          break;
        }
        // A Wrangler's net: the renderer draws it over the unit, whatever the budget says.
        if (e.kind === 'net' && !e.building && e.target !== undefined) nets.set(e.target, clock);
        // A giant snowball: the renderer puts the ice round the unit, whatever the budget says.
        if (e.kind === 'snowball' && !e.building && e.target !== undefined) frozen.set(e.target, clock);
        if (chewOut && e.building && game) chewBite(e, game, x, y);
        if (hitBudget < 1) break;
        hitBudget -= 1;
        const z = e.building ? 34 : 18;
        switch (e.kind) {
          case 'melee': sparks(x, y, 2, '#fff6cc', { z }); if (rnd() < 0.5) stars(x, y, 1, { z, size: 0.45 }); break;
          case 'arrow': case 'bolt': sparks(x, y, 2, '#ffffff', { z, spMax: 110 }); break;
          // The three newest factions' shots: a splat, turnip bits, a net that lands, wood chips, a
          // soft puff, and glitter everywhere. And Mom's scorch: embers and a wisp of smoke.
          case 'mud':
            puff(x, y, R(6, 8), MUD, { z: z - 4, life: 0.4, grow: 0.5 });
            debris(DROP, x, y, 3, MUD, { z, spMin: 30, spMax: 80, upMin: 60, upMax: 120, size: R(0.5, 0.7), life: 0.5 });
            break;
          case 'turnip':
            puff(x, y, R(7, 10), dust, { z: z - 6, life: 0.45 });
            debris(SHARD, x, y, 2, TURNIP, { z, spMax: 90, upMin: 90, upMax: 160, size: R(0.5, 0.7), life: 0.8 });
            twinkles(LEAF, x, y, 1, '#6fb64a', { z, life: 0.7, spin: true });
            break;
          case 'net': sparks(x, y, 1, '#e8d8b0', { z, spMax: 80 }); break;
          case 'stick':
            debris(PLANK, x, y, 2, '#a8703d', { z, spMin: 30, spMax: 90, upMin: 80, upMax: 150, size: R(0.35, 0.5), life: 0.6 });
            if (rnd() < 0.4) stars(x, y, 1, { z, size: 0.45 });
            break;
          case 'puff': puff(x, y, R(8, 11), '#fbf8f0', { z, life: 0.5, alpha: 0.9 }); break;
          case 'glitter':
            for (let i = 0; i < 3; i++) twinkles(SPARKLE, x, y, 1, GLITTER[i % 3 + (rnd() < 0.3 ? 1 : 0)], { z, life: 0.5, size: R(0.5, 0.8) });
            break;
          case 'dragon':
            twinkles(EMBER, x, y, e.building ? 6 : 3, '#ff9a2a', { z, vz: R(40, 70), life: 0.8, spread: e.building ? 40 : 12 });
            puff(x, y, e.building ? 18 : 10, '#6b625c', { z: z + 10, vz: 30, life: 0.9, alpha: 0.75 });
            break;
          case 'rock': case 'acorn': case 'log': case 'pod': case 'cannonball':
            puff(x, y, R(6, 9), dust, { z: z - 6, life: 0.45 }); if (rnd() < 0.5) stars(x, y, 1, { z, size: 0.45 }); break;
          case 'goblin': stars(x, y, 2, { z, size: 0.55 }); break;
          case 'fire': case 'burn': twinkles(EMBER, x, y, e.kind === 'burn' ? 1 : 3, '#ff9a2a', { z, vz: R(30, 50), life: 0.6 }); break;
          case 'ice': twinkles(SPARKLE, x, y, 3, '#bfe9ff', { z, life: 0.5 }); break;
          case 'spark': twinkles(SPARKLE, x, y, 2, '#c9a8ff', { z, life: 0.4 }); break;
          case 'note': twinkles(NOTE, x, y, 1, '#7a4bd1', { z: z + 6, vz: 30, life: 0.9, spin: true }); break;
          case 'stink': puff(x, y, 9, '#b5d36a', { z, life: 0.6, alpha: 0.8 }); break;
          case 'tangle': twinkles(LEAF, x, y, 1, '#6fb64a', { z: 8, life: 0.7, spin: true }); break;
          case 'bees': if (rnd() < 0.25) twinkles(SPARKLE, x, y, 1, '#ffd84a', { z, life: 0.3, size: 0.5 }); break;
          case 'hex': twinkles(SPARKLE, x, y, 1, '#e7c2ff', { z, life: 0.45, size: 0.8 }); break;
          // The land's: frost on whoever a snowball froze, a feather off whoever a goose pecked, and
          // stars for whoever the pigs bowled over.
          case 'snowball':
            twinkles(SPARKLE, x, y, 2, ICE, { z, life: 0.5 });
            if (clock - lastBrrWord > 2 && rnd() < 0.35) { lastBrrWord = clock; word(floatWord('brr', rnd()), x, y - 70, '#dff4ff', { size: 15 }); }
            break;
          case 'peck': if (rnd() < 0.35) twinkles(FEATHER, x, y, 1, '#ffffff', { z: z + 8, vz: R(20, 40), life: 0.9, spin: true }); break;
          case 'trample':
            stars(x, y, 2, { z: z + 10, size: 0.6 });
            puff(x, y, R(8, 11), dust, { z: 4, life: 0.5 });
            break;
          case 'quake': case 'meteor': case 'keg': case 'burst': case 'fireball': break;   // their booms carry it
          default: sparks(x, y, 1, '#ffffff', { z });
        }
        break;
      }
      case 'dodge':
        sparks(x, y, 2, '#ffffff', { z: 20, spMin: 80 });
        if (clock - lastDodgeWord > 1.5 && rnd() < 0.5) { lastDodgeWord = clock; word(floatWord('dodge', rnd()), x, y - 40, '#faf9f6', { size: 13 }); }
        break;
      case 'death': {
        poof(x, y, false);
        // Gerald tunnels home: another molehill.
        if (e.unitType === 'gerald') molehill(x, y);
        if (!e.retired && rnd() < 0.16) {
          const p = spawn(SNACK, x, y, 1.3);
          p.z = 26; p.vz = 46; p.drag = 0.6; p.vr = R(-2, 2); p.size = 0.8;
        }
        if (clock - lastDeathWord > 0.9 && rnd() < 0.3) { lastDeathWord = clock; word(floatWord('death', rnd()), x, y - 44, '#faf9f6', { size: 13 }); }
        break;
      }
      case 'build':
        puff(x, y, 14, dust, { z: 4 });
        break;
      case 'built': {
        const c = colorOfPlayer(e.owner);
        // A wall's gates all finish at once: less confetti each, and one Ta-da for the lot.
        const gate = e.kind === 'wall';
        confetti(x, y, gate ? 8 : 18, [c.main, c.light, '#ffffff', '#ffd84a'], { r: 30, zMin: 50, zMax: 90 });
        twinkles(SPARKLE, x, y, gate ? 3 : 5, '#fffbe0', { z: 40, spread: 30, life: 0.9 });
        if (!gate || !wallDone) word(floatWord('built', rnd()), x, y - 110, '#ffe08a', { size: 16 });
        if (gate) wallDone = true;
        hammerT.delete(e.building);
        break;
      }
      case 'razed': {
        // A gate: a little rubble, and no word. The breach that follows says it for the whole wall.
        if (e.kind === 'wall') {
          if (!firstGate) firstGate = { x, y };
          const rub = rubbleOf(game, e.owner);
          for (let i = 0; i < 5; i++) puff(x + R(-34, 34), y + R(-10, 10), R(14, 22), dust, { z: R(4, 40), vz: R(10, 40), life: R(0.8, 1.3), vx: R(-40, 40) });
          debris(kindOf(rub), x, y, 4, rub.color, { z: R(20, 50) });
          stars(x, y, 2, { z: 40 });
          hammerT.delete(e.building);
          break;
        }
        const keep = e.kind === 'keep';
        const n = keep ? 14 : 8;
        for (let i = 0; i < n; i++) puff(x + R(-40, 40), y + R(-12, 12), R(14, keep ? 30 : 22), dust, { z: R(4, 40), vz: R(10, 40), life: R(0.8, 1.4), vx: R(-40, 40) });
        debris(PLANK, x, y, keep ? 12 : 7, '#b07a45', { z: R(20, 50) });
        debris(SHARD, x, y, keep ? 8 : 4, '#a8a29a', { z: R(10, 40) });
        stars(x, y, keep ? 5 : 3, { z: 40 });
        word(floatWord('razed', rnd()), x, y - (keep ? 170 : 100), '#faf9f6', { size: keep ? 22 : 16, life: 1.8 });
        if (keep) blast(x, y, 12);
        hammerT.delete(e.building);
        break;
      }
      case 'bounty': {
        const p0 = game && game.players ? game.players[e.player] : null;
        const faction = p0 ? p0.faction : null;
        debris(COIN, x, y, 5, '#f2c230', { z: 30, upMin: 160, upMax: 240, spMin: 20, spMax: 70, life: 1.4, size: 1, faction });
        word(`+${Math.round(e.amount || 0)}`, x, y - 70, '#ffd84a', { size: 16, delay: 0.35 });
        break;
      }
      case 'captured': {
        const zone = game && game.zones ? game.zones[e.zone] : null;
        const r = zone ? zone.r : 200;
        const c = colorOfPlayer(e.player);
        confetti(x, y, 44, [c.main, c.light, c.dark, '#ffffff'], { r: r * 0.85, zMin: 60, zMax: 120 });
        word(floatWord('captured', rnd()), x, y - 30, c.light, { size: 20, life: 1.8 });
        // Somebody of theirs in the zone says so.
        if (game && game.units) {
          let best = null, bd = Infinity;
          for (const u of game.units) {
            if (u.dead || u.owner !== e.player) continue;
            const d = Math.hypot(u.x - x, u.y - y);
            if (d < bd && d < r) { bd = d; best = u; }
          }
          if (best) say(best.id, barkLine('capture', best.faction, rnd()), 2.4);
        }
        break;
      }
      case 'march': {
        const h = spawn(HORN, x, y, 1.3);
        h.z = 46; h.vz = 6; h.size = 1;
        for (let i = 0; i < 3; i++) puff(x + 22, y, R(7, 10), '#ffffff', { z: 48, vx: R(30, 60), vz: R(4, 16), life: 0.7, delay: i * 0.12 });
        twinkles(NOTE, x + 20, y, 3, '#7a4bd1', { z: 54, vz: 34, life: 1.1, spin: true, spread: 14, delay: 0.5 });
        pendingBarks.set(`${e.player}:${e.party}`, clock + 4);
        break;
      }
      case 'action': {
        if (e.id === 'tangle') twinkles(LEAF, x, y, 10, '#6fb64a', { z: 10, vz: 50, spread: 60, life: 1, spin: true });
        else if (e.id === 'frenzy' && game && game.units) {
          let n = 0;
          for (const u of game.units) {
            if (u.dead || u.owner !== e.player) continue;
            puff(u.x, u.y, 7, '#ff7a5a', { z: 44, vz: 30, life: 0.6, alpha: 0.85 });
            if (++n >= 40) break;
          }
        } else if (e.id === 'call') ring(x, y, 70, '#faf9f6', { life: 0.5, width: 4, alpha: 0.7 });
        // Nutria Swarm: each one digs its own way out (see turnUp). A word, now and then.
        else if (e.id === 'swarm') { if (rnd() < 0.5) word(floatWord('swarm', rnd()), x, y - 70, '#f2d7b0', { size: 16 }); }
        // Howl: rings of sound from the point, as big as the howl, and the howl itself.
        else if (e.id === 'howl') {
          const p = game && game.players ? game.players[e.player] : null;
          const r = p && p.action && p.action.radius > 0 ? p.action.radius : 150;
          for (let i = 0; i < 4; i++) ring(x, y, r * (0.75 + i * 0.12), i % 2 ? '#dfe6ff' : MOON, { life: 0.6, width: 6 - i, alpha: 0.85, delay: i * 0.14 });
          word(floatWord('howl', rnd()), x, y - 60, '#ffe9a0', { size: 22, life: 1.6 });
          // Somebody it frightened says so, a moment later.
          let who = null, bd = Infinity;
          if (game && game.units) for (const u of game.units) {
            if (u.dead || !(u.status && u.status.fear > 0) || u.fearX !== e.x || u.fearY !== e.y) continue;
            const d = Math.hypot(u.x - x, u.y - y);
            if (d < bd) { bd = d; who = u; }
          }
          if (who) word(floatWord('fear', rnd()), who.x, who.y - 70, '#bfe6ff', { size: 15, delay: 0.35 });
        }
        // Rainbow: a puff of sparkles where it lands. The renderer draws the rainbow (the area).
        else if (e.id === 'rainbow') {
          for (let i = 0; i < 6; i++) twinkles(SPARKLE, x, y, 1, GLITTER[i % GLITTER.length], { spread: 60, z: 30, vz: 50, life: 0.9 });
          if (rnd() < 0.5) word(floatWord('rainbow', rnd()), x, y - 150, '#ffffff', { size: 16 });
        }
        break;
      }
      case 'boom': {
        const kind = BLAST[e.kind] ? e.kind : 'rock';
        const B = BLAST[kind];
        const r = Number.isFinite(e.r) && e.r > 0 ? e.r : 60;
        blast(x, y, B.shake);
        if (kind === 'hex') {
          // A Mage's bolt bursting: a small ring of purple light and a few sparkles. No shake.
          ring(x, y, Math.max(24, r * 1.1), B.ring, { life: 0.35, width: 5, alpha: 0.8 });
          twinkles(SPARKLE, x, y, 3, '#f0d4ff', { spread: r * 0.7, z: 12, life: 0.5, size: 0.8 });
          if (rnd() < 0.5) twinkles(SPARKLE, x, y, 1, HEX, { z: 20, vz: 40, life: 0.6 });
          break;
        }
        if (kind === 'rock') {
          for (let i = 0; i < 4; i++) puff(x + R(-14, 14), y + R(-6, 6), R(8, 13), dust, { z: 4, vz: R(10, 30) });
          debris(SHARD, x, y, 2, '#a8a29a', { upMin: 100, upMax: 180, spMax: 80 });
          break;
        }
        if (kind === 'puff') {
          // Big Bad huffs: a wide, soft gust that rolls out from where it lands, with leaves and
          // somebody's straw in it.
          ring(x, y, r * 1.15, B.ring, { life: 0.5, width: 10, alpha: 0.75 });
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * TAU + R(-0.2, 0.2);
            puff(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.18, R(12, 17), '#fbf8f0', { z: R(4, 16), vx: Math.cos(a) * R(70, 110), vy: Math.sin(a) * R(25, 40), vz: R(6, 20), life: R(0.6, 0.9), alpha: 0.9 });
          }
          twinkles(LEAF, x, y, 4, '#6fb64a', { spread: r * 0.6, z: 16, vz: R(50, 80), life: 1, spin: true });
          debris(PLANK, x, y, 3, STRAW, { spMin: 60, spMax: 150, upMin: 120, upMax: 200, size: R(0.4, 0.6), life: 0.9 });
          break;
        }
        ring(x, y, r, B.ring, { life: kind === 'meteor' || kind === 'fireball' ? 0.55 : 0.4, width: kind === 'meteor' ? 12 : kind === 'fireball' ? 10 : 8 });
        if (kind === 'keg') {
          puff(x, y, 26, '#fff2b0', { z: 20, life: 0.25, grow: 0.6, vz: 0 });
          for (let i = 0; i < 8; i++) puff(x + R(-30, 30), y + R(-12, 12), R(12, 18), '#8b827a', { z: R(10, 40), vz: R(20, 50), life: R(0.8, 1.2) });
          debris(PLANK, x, y, 6, '#b07a45', {});
          sparks(x, y, 6, '#ffd84a', { z: 20 });
          decal('scorch', x, y, r * 0.8, 6);
        } else if (kind === 'meteor') {
          puff(x, y, 34, '#fff2b0', { z: 20, life: 0.3, grow: 0.8, vz: 0 });
          for (let i = 0; i < 10; i++) puff(x + R(-r * 0.6, r * 0.6), y + R(-r * 0.3, r * 0.3), R(14, 22), rnd() < 0.5 ? '#ff8a3a' : '#ffc94a', { z: R(4, 30), vz: R(20, 60), life: R(0.5, 0.9) });
          for (let i = 0; i < 8; i++) puff(x + R(-r * 0.5, r * 0.5), y + R(-r * 0.25, r * 0.25), R(16, 24), '#6b625c', { z: R(20, 60), vz: R(20, 50), life: R(1, 1.6), delay: 0.15 });
          debris(SHARD, x, y, 10, '#4a3f3b', { spMax: 200 });
          twinkles(EMBER, x, y, 10, '#ff9a2a', { spread: r * 0.6, z: 20, vz: 60, life: 1 });
          decal('scorch', x, y, r, 8);
        } else if (kind === 'quake') {
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU;
            puff(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.5, R(13, 19), dust, { z: 4, vx: Math.cos(a) * 30, vy: Math.sin(a) * 12, life: R(0.8, 1.2) });
          }
          debris(SHARD, x, y, 8, '#9b8c7c', { spMax: 160 });
          decal('crack', x, y, r * 0.9, 4);
        } else if (kind === 'burst') {
          twinkles(SPARKLE, x, y, 5, '#d2b3ff', { spread: r * 0.5, z: 14, life: 0.5 });
          twinkles(EMBER, x, y, 3, '#ff9a2a', { spread: r * 0.4, z: 14, life: 0.5 });
        } else if (kind === 'cannon') {
          for (let i = 0; i < 5; i++) puff(x + R(-20, 20), y + R(-8, 8), R(11, 16), '#cfc8bf', { z: R(4, 24), vz: R(14, 36) });
          debris(SHARD, x, y, 3, '#8f8a84', {});
          decal('scorch', x, y, r * 0.5, 4);
        } else if (kind === 'fireball') {
          // The volcano's: a meteor's little cousin.
          puff(x, y, 30, '#fff2b0', { z: 20, life: 0.3, grow: 0.8, vz: 0 });
          for (let i = 0; i < 9; i++) puff(x + R(-r * 0.55, r * 0.55), y + R(-r * 0.28, r * 0.28), R(13, 20), rnd() < 0.5 ? '#ff8a3a' : '#ffc94a', { z: R(4, 28), vz: R(20, 60), life: R(0.5, 0.9) });
          for (let i = 0; i < 6; i++) puff(x + R(-r * 0.45, r * 0.45), y + R(-r * 0.22, r * 0.22), R(15, 22), '#6b625c', { z: R(20, 56), vz: R(20, 50), life: R(1, 1.5), delay: 0.15 });
          debris(SHARD, x, y, 6, '#4a3f3b', { spMax: 180 });
          twinkles(EMBER, x, y, 10, '#ff9a2a', { spread: r * 0.6, z: 20, vz: 60, life: 1 });
          decal('scorch', x, y, r * 0.9, 8);
        } else if (kind === 'snowball') {
          // The snowman's: a soft white burst, chunks of snow, and a splat left on the ground.
          puff(x, y, 30, '#ffffff', { z: 16, life: 0.3, grow: 0.9, vz: 0 });
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU + R(-0.15, 0.15);
            puff(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.18, R(12, 18), '#ffffff', { z: R(4, 20), vx: Math.cos(a) * R(60, 110), vy: Math.sin(a) * R(25, 45), vz: R(10, 40), life: R(0.6, 0.9) });
          }
          debris(SHARD, x, y, 8, '#f4fbff', { spMax: 160, upMin: 120, upMax: 220 });
          twinkles(SPARKLE, x, y, 6, ICE, { spread: r * 0.6, z: 14, life: 0.8 });
          decal('snow', x, y, r * 0.75, 6);
        }
        break;
      }
      case 'dungeon':
        delve(e, game, x, y);
        break;
      case 'hazard':
        hazard(e, game, x, y);
        break;
      case 'zap': {
        const ok = Number.isFinite(e.fromX) && Number.isFinite(e.toX);
        if (!ok) break;
        zap(e.fromX, e.fromY - 22, e.toX, e.toY - 18);
        twinkles(SPARKLE, e.toX, e.toY, 1, '#e5d4ff', { z: 18, life: 0.3 });
        break;
      }
      case 'heal':
        // Moonrise: every unit it mends gets a sparkle from the renderer, so none of the budget goes on it.
        if (catching && catching.id === 'moonrise' && e.target !== undefined) {
          const u = unitOf(game, e.target);
          if (u && u.team === catching.team) { if (catching.units.length < 600) catching.units.push(u.id); break; }
        }
        if (healBudget < 1) break;
        healBudget -= 1;
        twinkles(rnd() < 0.35 ? HEART : PLUS, x, y, 1, rnd() < 0.35 ? '#ff6f91' : '#4fc35a', { z: 22, vz: 26, life: 0.9, size: 0.7 });
        twinkles(SPARKLE, x, y, 1, '#c8ffb0', { z: 16, life: 0.6, size: 0.6 });
        break;
      case 'exiled': {
        if (!game || !game.units) break;
        for (const u of game.units) {
          if (!u.dead && u.owner === e.player) { say(u.id, barkLine('couch', u.faction, rnd()), 2.6); break; }
        }
        break;
      }
      case 'breach':
        breach(e, game);
        break;
      case 'super':
        superFx(e, game);
        break;
      case 'over': {
        fireworkT = 0;
        if (!game || !game.units) break;
        let n = 0;
        for (const u of game.units) {
          if (u.dead || (e.winner !== null && u.team !== e.winner)) continue;
          if (rnd() < 0.2) { say(u.id, barkLine('win', u.faction, rnd()), 3); if (++n >= 3) break; }
        }
        lastWinBark = clock;
        break;
      }
      default: break;
    }
  }

  // ---- moving things along ------------------------------------------------------------------------

  // A rocket goes off: a flash, a ring of streaks, and a crackle of twinkles a moment later.
  function burst(p) {
    const color = p.color, color2 = p.color2 || '#ffffff';
    const flash = spawn(EMBER, p.x, p.y, 0.25);
    flash.z = p.z; flash.color = '#fff2b0'; flash.size = 7;
    const n = 34, big = R(170, 250);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + R(-0.08, 0.08), sp = big * R(0.85, 1.05);
      const s = spawn(SPARK, p.x, p.y, R(0.9, 1.3));
      s.z = p.z; s.vx = Math.cos(a) * sp; s.vz = Math.sin(a) * sp; s.g = 70; s.drag = 1.6; s.bounce = 0;
      s.color = i % 2 ? color : color2; s.size = 1.6; s.rot = a;
    }
    for (let i = 0; i < 14; i++) {
      const a = R(0, TAU), d = R(30, 90);
      const s = spawn(SPARKLE, p.x + Math.cos(a) * d, p.y, R(0.4, 0.7));
      s.z = p.z + Math.sin(a) * d; s.vz = -20; s.color = i % 2 ? '#ffffff' : color; s.size = R(0.7, 1.1);
      s.delay = R(0.35, 0.7);
    }
  }

  // Fireworks (or, for somebody cheering, now and then a shower of confetti) over a winner's thing.
  // A rocket climbs well over the rooftops before it bursts. sky, if given, is the world y it
  // should burst at (high in a window), and it climbs to there.
  function launch(at, sky) {
    if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return;
    const c = colorOfPlayer(at.owner);
    if (at.type !== undefined && rnd() < 0.3) {
      confetti(at.x, at.y, 26, [c.main, c.light, '#ffffff', '#ffd84a'], { r: 60, zMin: 90, zMax: 150 });
      return;
    }
    const life = R(0.8, 1.05);
    const y = at.y + R(-40, 40);
    const height = Number.isFinite(sky) ? clamp(y - sky, 320, 900) : R(400, 520);
    const p = spawn(ROCKET, at.x + R(-120, 120), y, life);
    p.z = 10; p.vz = (height - 10) / life;
    p.color = rnd() < 0.7 ? c.main : ['#ffd84a', c.light][Math.floor(rnd() * 2)];
    p.color2 = rnd() < 0.5 ? '#ffffff' : ['#ffd84a', c.light, '#ff7ab8', '#8eeae1'][Math.floor(rnd() * 4)];
  }

  function celebrate(game, dt) {
    if (!game || game.phase !== 'over') return;
    fireworkT -= dt;
    if (fireworkT > 0) return;
    fireworkT = R(0.12, 0.28);
    // Over a winner's keep, or over a cheering winner. A draw gets fireworks for everybody.
    const places = [];
    for (const b of game.buildings) if (!b.dead && b.kind === 'keep' && (game.winner === null || b.team === game.winner)) places.push(b);
    let n = 0;
    for (const u of game.units) {
      if (u.dead || !u.cheering || (game.winner !== null && u.team !== game.winner)) continue;
      if (rnd() < 0.25) { places.push(u); if (++n > 12) break; }
    }
    if (!places.length) return;
    launch(places[Math.floor(rnd() * places.length)]);
    if (clock - lastWinBark > 4) {
      lastWinBark = clock;
      const cheering = game.units.filter((u) => !u.dead && u.cheering);
      if (cheering.length) { const u = cheering[Math.floor(rnd() * cheering.length)]; say(u.id, barkLine('win', u.faction, rnd()), 2.6); }
    }
  }

  function hammers(game, dt) {
    if (!game || !game.buildings || game.phase === 'over') return;
    for (const b of game.buildings) {
      if (b.dead || !(b.built < 1)) continue;
      let t = hammerT.get(b.id);
      if (t === undefined) t = R(0, 0.3);
      t -= dt;
      if (t <= 0 && game.phase === 'fight') {
        t = R(0.35, 0.6);
        const x = b.x + R(-b.radius * 0.8, b.radius * 0.8), z = R(10, 30 + 40 * b.built);
        const h = spawn(HAMMER, x, b.y + 4, 0.42);
        h.z = z + 10; h.size = 0.9; h.rot = -0.6;
        puff(x, b.y + 4, R(6, 9), dust, { z, vz: R(10, 20), life: 0.45 });
      }
      hammerT.set(b.id, t);
    }
    if (hammerT.size > 64) {
      for (const id of hammerT.keys()) { const b = game.buildingById ? game.buildingById(id) : null; if (!b || b.built >= 1) hammerT.delete(id); }
    }
  }

  function step(dt, game) {
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.1);
    clock += dt;
    hitBudget = Math.min(8, hitBudget + dt * 150);
    healBudget = Math.min(4, healBudget + dt * 24);
    lunchBudget = Math.min(4, lunchBudget + dt * 12);
    chewBudget = Math.min(4, chewBudget + dt * 14);
    doorBudget = Math.min(6, doorBudget + dt * 12);
    if (nets.size) for (const [id, t] of nets) if (clock - t > 4) nets.delete(id);
    if (frozen.size) for (const [id, t] of frozen) if (clock - t > FROZEN_FOR) frozen.delete(id);
    for (let i = breaches.length - 1; i >= 0; i--) { breaches[i].age += dt; if (breaches[i].age >= breaches[i].life) breaches.splice(i, 1); }
    for (let i = supers.length - 1; i >= 0; i--) { supers[i].age += dt; if (supers[i].age >= supers[i].life) supers.splice(i, 1); }
    live = 0;
    for (let i = 0; i < CAP; i++) {
      const p = P[i];
      if (p.life <= 0) continue;
      if (p.delay > 0) { p.delay -= dt; live++; continue; }
      p.age += dt;
      if (p.age >= p.life) {
        p.life = 0;
        if (p.k === ROCKET) burst(p);
        continue;
      }
      live++;
      if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy *= f; if (!p.g) p.vz *= f; }
      if (p.g) p.vz -= p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.z < 0) {
        if (p.g) { p.z = 0; p.vz = -p.vz * p.bounce; p.vx *= 0.55; p.vy *= 0.55; p.vr *= 0.4; } else p.z = 0;
      }
      p.rot += p.vr * dt;
      if (p.k === ROCKET && rnd() < 0.6) {
        const s = spawn(EMBER, p.x, p.y, 0.35);
        s.z = p.z; s.color = '#ffd84a'; s.size = 0.6;
      }
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      if (f.delay > 0) { f.delay -= dt; continue; }
      f.age += dt;
      if (f.age >= f.life) floaters.splice(i, 1);
    }
    const finder = game && typeof game.unitById === 'function' ? game : null;
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.age += dt;
      // The speaker has gone home: the bubble goes with the poof.
      if (finder) { const u = finder.unitById(b.unit); if (!u || u.dead) b.life = Math.min(b.life, b.age + 0.3); }
      if (b.age >= b.life) bubbles.splice(i, 1);
    }
    for (let i = decals.length - 1; i >= 0; i--) { decals[i].age += dt; if (decals[i].age >= decals[i].life) decals.splice(i, 1); }
    for (let i = blasts.length - 1; i >= 0; i--) { blasts[i].age += dt; if (blasts[i].age > 0.8) blasts.splice(i, 1); }
    if (pendingBarks.size) for (const [k, until] of pendingBarks) if (until < clock) pendingBarks.delete(k);
    hammers(game, dt);
    delving(game, dt);
    noises(game, dt);
    frogWatch(game);
    riddleWatch(game);
    celebrate(game, dt);
  }

  // ---- drawing --------------------------------------------------------------------------------------

  function drawGround(ctx, rect) {
    if (!decals.length) return;
    const x0 = rect.x, y0 = rect.y, x1 = rect.x + rect.w, y1 = rect.y + rect.h;
    for (const d of decals) {
      if (d.x + d.r < x0 || d.x - d.r > x1 || d.y + d.r < y0 || d.y - d.r > y1) continue;
      const a = 1 - Math.pow(d.age / d.life, 2);
      if (d.kind === 'scorch') {
        const s = PICS.scorch();
        if (!s) continue;
        ctx.globalAlpha = a;
        blit(ctx, s, d.x, d.y, d.r / 30);
      } else if (d.kind === 'molehill') {
        // It heaps up fast, then sits there.
        const s = PICS.molehill();
        if (!s) continue;
        ctx.globalAlpha = a;
        blit(ctx, s, d.x, d.y, (d.r / 34) * (0.4 + 0.6 * Math.min(1, d.age / 0.25)));
      } else if (d.kind === 'snow' && d.pts) {
        // A splat of snow, a little blue under its lumps, melting away.
        for (const [fill, dy, k] of [['#c9def0', 2, 1], ['#ffffff', 0, 0.94]]) {
          ctx.globalAlpha = a * 0.85;
          ctx.fillStyle = fill;
          ctx.beginPath();
          for (const [dx, ly, r] of d.pts) { ctx.moveTo(d.x + dx + r * k, d.y + ly + dy); ctx.ellipse(d.x + dx, d.y + ly + dy, r * k, r * k * 0.6, 0, 0, TAU); }
          ctx.fill();
        }
      } else if (d.kind === 'crack' && d.pts) {
        ctx.globalAlpha = a;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        for (const pass of [[7, 'rgba(255,240,210,0.35)'], [4, '#3a2b22']]) {
          ctx.lineWidth = pass[0];
          ctx.strokeStyle = pass[1];
          ctx.beginPath();
          for (const pts of d.pts) {
            ctx.moveTo(pts[0], pts[1]);
            for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
          }
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // ctx is in world units with no turn in it: a, e, f from its transform let a particle be turned
  // with one setTransform instead of a save and a restore.
  function draw(ctx, rect, time = 0) {
    const m = ctx.getTransform();
    const A = m.a, E = m.e, F = m.f;
    // Culled by where they show (high fireworks stand far over their spot on the ground).
    const x0 = rect.x - 40, y0 = rect.y - 60, x1 = rect.x + rect.w + 40, y1 = rect.y + rect.h + 60;
    let drawn = 0;
    for (let i = 0; i < CAP; i++) {
      const p = P[i];
      if (p.life <= 0 || p.delay > 0) continue;
      const sy = p.y - p.z;
      if (p.x < x0 || p.x > x1 || sy < y0 || sy > y1) continue;
      const u = p.age / p.life;
      drawn++;
      switch (p.k) {
        case PUFF: {
          const s = PICS.puff(p.color);
          if (!s) break;
          ctx.globalAlpha = p.alpha * (u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4);
          blit(ctx, s, p.x, sy, (p.size / 11) * (1 + p.grow * u));
          break;
        }
        case STAR: case PLANK: case SHARD: case LEAF: case NOTE: case HAMMER: case SNACK: case HEART: case PLUS: case SPARKLE: case EMBER: case COIN: case SPARK: case HORN:
        case TEETH: case DROP: case SOCK: case FEATHER: {
          let s = null, k = p.size, rot = p.rot;
          if (p.k === STAR) { s = PICS.star(p.color); k *= 1 - u * 0.4; }
          else if (p.k === TEETH) s = PICS.teeth();
          else if (p.k === SOCK) s = PICS.sock(p.color);
          // A feather rocks as it drifts down.
          else if (p.k === FEATHER) { s = PICS.feather(); rot = Math.sin(time * 4 + i) * 0.7; }
          else if (p.k === DROP) { s = PICS.drop(p.color); rot = 0; }
          else if (p.k === PLANK) s = PICS.plank(p.color);
          else if (p.k === SHARD) s = PICS.shard(p.color);
          else if (p.k === LEAF) s = PICS.leaf(p.color);
          else if (p.k === NOTE) { s = PICS.note(p.color); rot = Math.sin(time * 6 + i) * 0.3; }
          else if (p.k === HEART) { s = PICS.heart(p.color); rot = 0; }
          else if (p.k === PLUS) { s = PICS.plus(p.color); rot = 0; }
          else if (p.k === SPARKLE) { s = PICS.sparkle(p.color); k *= 0.5 + 0.5 * Math.sin(u * Math.PI); rot = 0; }
          else if (p.k === EMBER) { s = PICS.ember(p.color); k *= 1 - u * 0.6; rot = 0; }
          else if (p.k === SNACK) { s = PICS.sandwich(); rot = Math.sin(time * 4 + i) * 0.25; }
          else if (p.k === HORN) { s = PICS.horn(); rot = -0.35 + Math.sin(u * 22) * 0.08; k *= u < 0.12 ? u / 0.12 : 1; }
          else if (p.k === HAMMER) { s = PICS.hammer(); rot = -0.9 + Math.abs(Math.sin(u * Math.PI * 2)) * 1.1; }
          else if (p.k === SPARK) { s = PICS.streak(p.color); rot = Math.atan2(-p.vz, p.vx || 0.001); k *= 1 - u * 0.5; }
          else if (p.k === COIN) {
            ctx.globalAlpha = u < 0.75 ? 1 : 1 - (u - 0.75) / 0.25;
            if (p.faction) drawCurrency(ctx, p.faction, p.x, sy, 14 * p.size);
            else blit(ctx, PICS.coin(), p.x, sy, p.size);
            break;
          }
          if (!s) break;
          ctx.globalAlpha = p.alpha * (u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3);
          if (rot) {
            const c = Math.cos(rot) * A, n = Math.sin(rot) * A;
            ctx.setTransform(c, n, -n, c, E + A * p.x, F + A * sy);
            ctx.drawImage(s.img, -s.ax * k, -s.ay * k, s.w * k, s.h * k);
            ctx.setTransform(A, 0, 0, A, E, F);
          } else blit(ctx, s, p.x, sy, k);
          break;
        }
        case CONFETTI: {
          ctx.globalAlpha = u < 0.8 ? 1 : 1 - (u - 0.8) / 0.2;
          ctx.fillStyle = p.color;
          const w = 5 * p.size * Math.abs(Math.cos(p.rot)) + 1, h = 3.4 * p.size;
          ctx.fillRect(p.x - w / 2, sy - h / 2, w, h);
          break;
        }
        case RING: {
          ctx.globalAlpha = p.alpha * (1 - u);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.grow * (1 - u * 0.6);
          ctx.beginPath();
          ctx.ellipse(p.x, p.y - p.z, Math.max(1, p.size * (0.35 + 0.75 * Math.sqrt(u))), Math.max(1, p.size * (0.35 + 0.75 * Math.sqrt(u)) * 0.62), 0, 0, TAU);
          ctx.stroke();
          break;
        }
        case ZAP: {
          const pts = p.pts;
          if (!pts) break;
          ctx.globalAlpha = 1 - u;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          for (const [w, c] of ZAP_PASSES) {
            ctx.lineWidth = w;
            ctx.strokeStyle = c;
            ctx.beginPath();
            ctx.moveTo(pts[0], pts[1]);
            for (let j = 2; j < pts.length; j += 2) ctx.lineTo(pts[j], pts[j + 1]);
            ctx.stroke();
          }
          break;
        }
        case ROCKET: {
          ctx.globalAlpha = 1;
          blit(ctx, PICS.ember(p.color), p.x, sy, 1.2);
          break;
        }
        default: break;
      }
    }
    ctx.globalAlpha = 1;
    return drawn;
  }

  // Floating words and speech bubbles, in CSS px. cam = { ox, oy, zoom, rect, k, ts, top }: a world
  // point (x, y) is at ox + x * zoom, oy + y * zoom. k scales the gaps a little with zoom. ts
  // scales the words with the window, like the HUD, and words never go under 13 px, so they can
  // be read from the couch.
  function drawText(ctx, game, cam) {
    const { ox, oy, zoom, rect } = cam;
    const k = cam.k || 1;
    const ts = Number.isFinite(cam.ts) && cam.ts > 0 ? cam.ts : clamp(Math.min(rect.w / 960, rect.h / 540), 0.62, 1.25);
    const rx0 = rect.x, ry0 = rect.y, rx1 = rect.x + rect.w, ry1 = rect.y + rect.h;
    // Bubbles keep below this line (the HUD's top bar and toasts), when the renderer says where it is.
    const top = Number.isFinite(cam.top) ? clamp(cam.top, ry0, ry1 - 40) : ry0;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const f of floaters) {
      if (f.delay > 0) continue;
      const sx = ox + f.x * zoom, sy0 = oy + f.y * zoom;
      if (sx < rx0 - 60 || sx > rx1 + 60 || sy0 < ry0 - 40 || sy0 > ry1 + 80) continue;
      const u = f.age / f.life;
      const pop = u < 0.08 ? 0.6 + 0.4 * (u / 0.08) * 1.15 : u < 0.14 ? 1.15 - (u - 0.08) / 0.06 * 0.15 : 1;
      const sy = sy0 - f.rise * (1 - Math.pow(1 - u, 2));
      const size = Math.round(Math.max(TEXT_MIN, f.size * ts * 1.1));
      ctx.font = `bold ${size}px ${SERIF}`;
      ctx.globalAlpha = u < 0.65 ? 1 : 1 - (u - 0.65) / 0.35;
      ctx.lineWidth = Math.max(3, size * 0.24);
      ctx.strokeStyle = OUTLINE;
      ctx.fillStyle = f.color;
      // The pop is a quick squash and stretch of the whole word, not a smaller font.
      if (pop !== 1) { ctx.save(); ctx.translate(sx, sy); ctx.scale(pop, pop); ctx.strokeText(f.text, 0, 0); ctx.fillText(f.text, 0, 0); ctx.restore(); }
      else { ctx.strokeText(f.text, sx, sy); ctx.fillText(f.text, sx, sy); }
    }
    ctx.globalAlpha = 1;
    // Newest bubbles first, and only a few in one window.
    let shown = 0;
    const size = Math.round(Math.max(TEXT_MIN, 17 * ts));
    const bk = size / 13;   // the bubble's gaps grow with its words
    const font = `${size}px ${SERIF}`;
    for (let i = bubbles.length - 1; i >= 0 && shown < BUBBLES_PER_WINDOW; i--) {
      const b = bubbles[i];
      const u = game && game.unitById ? game.unitById(b.unit) : null;
      if (u && !u.dead) {
        b.x = u.x; b.y = u.y;
        b.top = topOf(u.faction, u.type);
      }
      if (!Number.isFinite(b.x)) continue;
      const sx = ox + b.x * zoom, sy = oy + (b.y + b.top) * zoom - 8 * k;
      if (sx < rx0 - 80 || sx > rx1 + 80 || sy < ry0 - 20 || sy > ry1 + 60) continue;
      shown++;
      ctx.font = font;
      if (b.font !== font) { b.w = ctx.measureText(b.text).width; b.font = font; }
      const age = b.age, life = b.life;
      const pop = age < 0.12 ? 0.4 + 0.6 * (age / 0.12) : 1;
      ctx.globalAlpha = age > life - 0.3 ? Math.max(0, (life - age) / 0.3) : 1;
      const w = b.w + 14 * bk, h = size + 10 * bk;
      // Keep the bubble inside the window, but the tail still points at the speaker. It pops
      // out of the speaker's head, so it grows from there.
      let bx = sx - w * 0.3;
      bx = Math.max(rx0 + 4, Math.min(rx1 - w - 4, bx));
      const by = Math.max(top + 4, sy - h - 7 * bk);
      if (pop !== 1) { ctx.save(); ctx.translate(sx, sy); ctx.scale(pop, pop); ctx.translate(-sx, -sy); }
      ctx.beginPath();
      const r = Math.min(8 * bk, h / 2);
      ctx.moveTo(bx + r, by);
      ctx.arcTo(bx + w, by, bx + w, by + h, r);
      ctx.arcTo(bx + w, by + h, bx, by + h, r);
      const tx = Math.max(bx + r + 4, Math.min(bx + w - r - 4, sx));
      ctx.lineTo(tx + 5 * bk, by + h);
      ctx.lineTo(sx, Math.max(by + h + 2, sy));
      ctx.lineTo(tx - 3 * bk, by + h);
      ctx.arcTo(bx, by + h, bx, by, r);
      ctx.arcTo(bx, by, bx + w, by, r);
      ctx.closePath();
      ctx.fillStyle = '#faf9f6';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.fillStyle = '#343231';
      ctx.fillText(b.text, bx + w / 2, by + h / 2 + 1);
      if (pop !== 1) ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // How hard a window looking at this world rect should shake, in CSS px.
  function shake(rect) {
    let m = 0;
    for (const b of blasts) {
      if (b.x < rect.x - 150 || b.x > rect.x + rect.w + 150 || b.y < rect.y - 150 || b.y > rect.y + rect.h + 150) continue;
      const f = 1 - b.age / 0.6;
      if (f > 0) m += b.power * f * f;
    }
    return Math.min(16, m);
  }

  return {
    add(events, game) {
      if (!events || !events.length) return;
      catching = null; firstGate = null; wallDone = false; thrown = false;
      lunchOut = !!(game && Array.isArray(game.players) && game.players.some((p) => p && p.super && p.super.id === 'lunch' && p.super.active > 0));
      chewOut = !!(game && Array.isArray(game.players) && game.players.some((p) => p && p.super && p.super.id === 'chew' && p.super.active > 0));
      for (const e of events) {
        if (!e || !e.type) continue;
        try { onEvent(e, game); } catch (err) { if (typeof console !== 'undefined') console.warn('[fx]', e.type, err && err.message); }
      }
      catching = null; firstGate = null;
    },
    step,
    draw,
    drawGround,
    drawText,
    say,
    shake,
    // A firework (or confetti) over a winner's unit or building. The renderer calls this for each
    // window at the end, so every window looking at winners gets a show.
    // opts.sky is the world y to burst at, high in the window that asked.
    cheer(thing, opts) { launch(thing, opts && opts.sky); },
    setTheme(id) { dust = DUST[id] || DUST.meadow; },
    get count() { return live; },
    get clock() { return clock; },
    get breaches() { return breaches; },
    get supers() { return supers; },
    get nets() { return nets; },
    get frozen() { return frozen; },
    // For tests and tools: what is alive right now.
    debug() {
      return { particles: live, floaters: floaters.length, bubbles: bubbles.length, decals: decals.length, blasts: blasts.length, breaches: breaches.length,
        supers: supers.length, frogs: frogs.size, nets: nets.size, frozen: frozen.size, words: floaters.map((f) => f.text) };
    },
  };
}

const ZAP_PASSES = [[7, 'rgba(155,107,255,0.45)'], [3.5, '#b78cff'], [1.5, '#ffffff']];

// The top of a unit's picture, remembered, for bubbles.
const tops = new Map();
export function topOf(faction, type) {
  const key = `${faction}|${type}`;
  let t = tops.get(key);
  if (t === undefined) {
    try { t = unitTop(faction, type); } catch { t = -60; }
    if (!Number.isFinite(t)) t = -60;
    tops.set(key, t);
  }
  return t;
}

// Exposed for the renderer's projectiles: the flung goblin, in an owner's color.
export function goblinPicture(color) { return PICS.goblin(color && color.main ? color : PLAYER_COLORS[0]); }
