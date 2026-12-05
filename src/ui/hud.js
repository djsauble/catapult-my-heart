// The heads-up display: everything drawn over the world in one player's window. Money, the round
// and the keeps, the minimap, the panel of cards, the war parties, the action, the hint line, the
// pickers' banners, toasts, the upgrade cards between rounds, and the player's own cursor, last.
//
//   import { createHud } from './ui/hud.js';
//   const hud = createHud();
//   hud.draw(ctx, view, game, time, { minimap, views, audio, deviceKind });   // the last argument is optional
//   hud.layout(view, game)   // where the clickable things are, in px relative to view.rect (SPEC2 C.3)
//
// ctx is in CSS pixels. Everything is scaled by one number taken from the window's size, so the same
// layout works from a 640 x 360 quarter of a small screen up to a whole 1920 x 1080 one. The design
// is drawn for a 960 x 540 window; text is never under 10 px, and never under 13 px at 960 wide.
//
// The look is the menus' look, for the in-game parts: flat off-black panels, off-white text and
// thick plain borders, and lime for whatever is picked. No gradients, no shadows on panels.

import { FACTIONS, PARTIES, PLAYER_COLORS } from '../sim/config.js';
import { drawIcon, drawCurrency, drawCrest } from '../gfx/sprites.js';
import { drawGlyph, glyphWidth } from './glyphs.js';
import { hintFor, cardList, PARTY_BUTTONS } from './controller.js';
import { refusal } from '../words.js';

export const SERIF = 'Georgia, "Iowan Old Style", "Palatino Linotype", "Times New Roman", serif';
const INK = '#343231';
const PANEL = 'rgba(52,50,49,0.86)';
const PAPER = '#faf9f6';
const LIME = '#32cd32';
const MUTED = '#c9c3b8';
const SHORT = '#ff9c8f';     // a cost you cannot pay yet
const OUTLINE = '#1d1b1a';
const CARD = '#4a4644';
// The parties' colors, lightened, for words on a dark panel.
const PARTY_TEXT = ['#ff9488', '#ffd95e', '#8fc3ff'];

// The HUD's own words. Short and plain, in the copy style. (The rest come from src/words.js.)
export const HUD_WORDS = {
  round: (n, of) => `Round ${n} of ${of}`,
  perSecond: (n) => `+${n} a second`,
  room: 'room',
  couch: 'On the couch',
  states: { home: 'At home', marching: 'Marching', holding: 'Holding' },
  home: (n) => `${n} home`,
  out: (n) => `${n} out`,
  ready: 'Ready',
  roadQuestion: (p) => `Party ${p}: which road?`,
  barracksQuestion: (name) => `${name}: which keep?`,
  to: 'to',
  keepOf: (name) => `${name}'s keep`,
  nobodyYet: 'Nobody in it yet. Recruit first.',
  of: (i, n) => `${i} of ${n}`,
  roundOver: (n) => `Round ${n} is over. Pick one.`,
  secondsLeft: (n) => (n === 1 ? '1 second left' : `${n} seconds left`),
  waiting: 'Waiting for the others.',
  stillThinking: 'Still thinking:',
  taken: 'Taken.',
  level: (n, max) => `${n} of ${max}`,
  win: 'You win.',
  lose: 'You lose.',
  draw: 'A draw.',
  nowPlaying: (title) => `Now playing: ${title}`,
  youHave: (n) => (n === 1 ? 'You have 1.' : `You have ${n}.`),
  stat: { hp: 'Health', dmg: 'Harm', speed: 'Speed' },
  over: 'Over',
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const finite = (n, d = 0) => (typeof n === 'number' && Number.isFinite(n) ? n : d);
const round1 = (n) => Math.round(n * 10) / 10;
const clock = (sec) => {
  const t = Math.max(0, Math.ceil(finite(sec)));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

// One number for the whole HUD, from the window's size.
export function hudScale(rect) {
  return clamp(Math.min(finite(rect && rect.w, 960) / 960, finite(rect && rect.h, 540) / 540), 0.62, 1.25);
}

// A font in CSS px, never under 10.
const px = (base, s) => Math.max(10, Math.round(base * s));
const font = (base, s, { bold = false, italic = false } = {}) => `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${px(base, s)}px ${SERIF}`;

// ------------------------------------------------------------------------------------------------
// Layout. Every rect is relative to view.rect, in CSS px.
// ------------------------------------------------------------------------------------------------

// The keeps for the top bar: allies (us first) on the left, enemies on the right, grouped by team.
function keepOrder(view, game) {
  const me = view.player === null || view.player === undefined ? null : game.players[view.player];
  const groups = new Map();
  for (const p of game.players) {
    if (!groups.has(p.team)) groups.set(p.team, []);
    groups.get(p.team).push(p);
  }
  const teams = [...groups.keys()].sort((a, b) => a - b);
  if (me) {
    teams.sort((a, b) => (a === me.team ? -1 : b === me.team ? 1 : a - b));
    groups.get(me.team).sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : a.id - b.id));
  }
  return teams.map((t) => groups.get(t));
}

function layoutFor(view, game) {
  const W = view.rect.w, H = view.rect.h;
  const s = hudScale(view.rect);
  const m = 10 * s;
  const map = game.map;

  // The minimap: top right, the map's own shape.
  const k = Math.min((176 * s) / map.width, (150 * s) / map.height);
  const minimap = { x: W - m - map.width * k, y: m, w: map.width * k, h: map.height * k };

  // The top bar: the round, the clock, and every keep. It sits in the middle if it can, and
  // always between the money and the minimap; with many keeps in a small window, the bars shrink.
  const groups = keepOrder(view, game);
  const nKeeps = groups.reduce((n, g) => n + g.length, 0);
  const teamGap = 16 * s;
  const spectator = view.player === null || view.player === undefined || !game.players[view.player];
  const roomL = spectator ? m : m + 218 * s + 8 * s, roomR = minimap.x - 8 * s;
  const keepW = Math.min(78 * s, (roomR - roomL - 20 * s - (groups.length - 1) * teamGap) / Math.max(1, nKeeps));
  const topW = Math.min(roomR - roomL, Math.max(210 * s, nKeeps * keepW + (groups.length - 1) * teamGap + 20 * s));
  const top = { x: clamp((W - topW) / 2, roomL, roomR - topW), y: m, w: topW, h: 64 * s, keepW, teamGap };

  const hintH = 32 * s;
  const hint = { x: m, y: H - m - hintH, w: W - 2 * m, h: hintH };
  const out = {
    scale: s, cards: [], parties: [], action: null, minimap, upgrades: [], panel: null, dock: null,
    top, money: null, hint, info: null, blocks: [minimap, top],
  };
  if (view.player === null || view.player === undefined || !game.players[view.player]) {
    out.hint = null;
    return out;
  }

  out.money = { x: m, y: m, w: 218 * s, h: 64 * s };

  // The panel: the building row over the unit row.
  const cw = 50 * s, ch = 62 * s, gap = 4 * s, pad = 8 * s, rowGap = 6 * s;
  const list = cardList(game, view.player);
  const buildings = list.filter((c) => c.kind === 'building');
  const units = list.filter((c) => c.kind === 'unit');
  const cols = Math.max(buildings.length, units.length, 1);
  const panel = { x: m, y: 0, w: cols * cw + (cols - 1) * gap + pad * 2, h: ch * 2 + rowGap + pad * 2 };
  panel.y = hint.y - 6 * s - panel.h;
  buildings.forEach((c, i) => out.cards.push({ ...c, x: panel.x + pad + i * (cw + gap), y: panel.y + pad, w: cw, h: ch }));
  units.forEach((c, i) => out.cards.push({ ...c, x: panel.x + pad + i * (cw + gap), y: panel.y + pad + ch + rowGap, w: cw, h: ch }));
  out.panel = panel;

  // The dock: three party badges and the action button.
  const bw = 102 * s, bh = 118 * s, aw = 112 * s, dg = 6 * s;
  const dock = { x: 0, y: hint.y - 6 * s - bh, w: bw * 3 + aw + dg * 3, h: bh };
  dock.x = W - m - dock.w;
  out.dock = dock;
  out.parties = [0, 1, 2].map((party) => ({ party, x: dock.x + party * (bw + dg), y: dock.y, w: bw, h: bh }));
  out.action = { x: dock.x + 3 * (bw + dg), y: dock.y, w: aw, h: bh };

  // The info box sits on top of the panel when there is a card to tell about.
  out.info = { x: panel.x, y: panel.y - 6 * s - 78 * s, w: panel.w, h: 78 * s };

  // The upgrade cards, between rounds: three in a row in the middle.
  const uw = Math.min(250 * s, (W - 4 * m) / 3 - 16 * s), uh = Math.min(286 * s, H - top.y - top.h - hintH - 110 * s);
  const ug = 20 * s;
  const ux = (W - (uw * 3 + ug * 2)) / 2;
  const areaTop = top.y + top.h + 8 * s, areaBottom = hint.y - 8 * s;
  const block = 40 * s + uh + 34 * s;
  const uy = areaTop + Math.max(0, (areaBottom - areaTop - block) / 2) + 40 * s;
  out.upgrades = [0, 1, 2].map((index) => ({ index, x: ux + index * (uw + ug), y: uy, w: uw, h: uh }));

  out.blocks = [panel, dock, minimap, top, out.money];
  return out;
}

// ------------------------------------------------------------------------------------------------
// Drawing helpers
// ------------------------------------------------------------------------------------------------

function rrect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// A flat panel with a thick plain border.
function panel(ctx, r, s, { fill = PANEL, border = PAPER, lw = 2.5, radius = 6 } = {}) {
  const w = Math.max(2, lw * s);
  rrect(ctx, r.x + w / 2, r.y + w / 2, r.w - w, r.h - w, radius * s);
  ctx.fillStyle = fill;
  ctx.fill();
  if (border) {
    ctx.lineWidth = w;
    ctx.strokeStyle = border;
    ctx.stroke();
  }
}

function text(ctx, str, x, y, f, color = PAPER, align = 'left', baseline = 'middle') {
  ctx.font = f;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
}

const widthOf = (ctx, str, f) => { ctx.font = f; return ctx.measureText(str).width; };

// Cuts a line short with an ellipsis so it fits.
function fit(ctx, str, maxW, f) {
  ctx.font = f;
  if (ctx.measureText(str).width <= maxW + 0.5) return str;
  let lo = 0, hi = str.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(str.slice(0, mid).trimEnd() + '...').width <= maxW) lo = mid; else hi = mid - 1;
  }
  return lo > 0 ? str.slice(0, lo).trimEnd() + '...' : '';
}

// Wraps words into at most maxLines lines; the last one is cut short if it must be.
function wrap(ctx, str, maxW, f, maxLines = 3) {
  ctx.font = f;
  const words = String(str || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= maxW || !line) { line = next; continue; }
    lines.push(line);
    line = words[i];
    if (lines.length === maxLines - 1) { line = words.slice(i).join(' '); break; }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) lines.length = maxLines;
  if (lines.length) lines[lines.length - 1] = fit(ctx, lines[lines.length - 1], maxW, f);
  return lines;
}

// The shape of a party's flag, with its pole side at x and its top at y.
function flagPath(ctx, shape, x, y, w, h) {
  ctx.beginPath();
  if (shape === 'pennant') {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x, y + h);
  } else if (shape === 'swallowtail') {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w * 0.66, y + h / 2);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
  } else {
    ctx.rect(x, y, w, h);
  }
  ctx.closePath();
}

// A party flag on a little pole. x, y is the foot of the pole.
function partyFlag(ctx, party, x, y, size, s) {
  const P = PARTIES[party];
  if (!P) return;
  const lw = Math.max(1.5, 2 * s);
  ctx.lineWidth = lw;
  ctx.strokeStyle = OUTLINE;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - size);
  ctx.stroke();
  flagPath(ctx, P.shape, x + lw / 2, y - size, size * 0.85, size * 0.58);
  ctx.fillStyle = P.color;
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function padlock(ctx, cx, cy, size, s) {
  const w = size * 0.62, h = size * 0.5;
  ctx.lineWidth = Math.max(1.5, size * 0.1);
  ctx.strokeStyle = OUTLINE;
  ctx.beginPath();
  ctx.arc(cx, cy - h * 0.15, w * 0.32, Math.PI, 0);
  ctx.lineTo(cx + w * 0.32, cy + h * 0.1);
  ctx.moveTo(cx - w * 0.32, cy + h * 0.1);
  ctx.lineTo(cx - w * 0.32, cy - h * 0.15);
  ctx.strokeStyle = '#d8d2c8';
  ctx.lineWidth = Math.max(2, size * 0.12);
  ctx.stroke();
  rrect(ctx, cx - w / 2, cy, w, h, size * 0.08);
  ctx.fillStyle = '#e3b23c';
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.07);
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy + h * 0.42, size * 0.06, 0, Math.PI * 2);
  ctx.fillStyle = OUTLINE;
  ctx.fill();
}

// A little couch, for the exiled. Cozy.
function couch(ctx, cx, cy, size) {
  const w = size, h = size * 0.62, lw = Math.max(1.2, size * 0.08);
  ctx.lineWidth = lw;
  ctx.strokeStyle = OUTLINE;
  ctx.lineJoin = 'round';
  rrect(ctx, cx - w * 0.38, cy - h / 2, w * 0.76, h * 0.55, size * 0.12);
  ctx.fillStyle = '#c86b4a';
  ctx.fill();
  ctx.stroke();
  rrect(ctx, cx - w * 0.5, cy - h * 0.1, w, h * 0.45, size * 0.12);
  ctx.fillStyle = '#e08a62';
  ctx.fill();
  ctx.stroke();
  for (const sx of [-1, 1]) {
    rrect(ctx, cx + sx * w * 0.5 - (sx > 0 ? w * 0.18 : 0), cy - h * 0.3, w * 0.18, h * 0.7, size * 0.08);
    ctx.fillStyle = '#c86b4a';
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(cx - w * 0.42, cy + h * 0.35, lw * 1.2, h * 0.18);
  ctx.fillRect(cx + w * 0.42 - lw * 1.2, cy + h * 0.35, lw * 1.2, h * 0.18);
}

// A tiny house, for "waiting at home".
function house(ctx, cx, cy, size, color) {
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.5, cy - size * 0.02);
  ctx.lineTo(cx, cy - size * 0.48);
  ctx.lineTo(cx + size * 0.5, cy - size * 0.02);
  ctx.lineTo(cx + size * 0.36, cy - size * 0.02);
  ctx.lineTo(cx + size * 0.36, cy + size * 0.44);
  ctx.lineTo(cx - size * 0.36, cy + size * 0.44);
  ctx.lineTo(cx - size * 0.36, cy - size * 0.02);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.fillRect(cx - size * 0.1, cy + size * 0.12, size * 0.2, size * 0.32);
}

// A tiny somebody, for the head count.
function person(ctx, cx, cy, size, color = PAPER) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.24, size * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.32, cy + size * 0.42);
  ctx.quadraticCurveTo(cx - size * 0.32, cy - size * 0.02, cx, cy - size * 0.02);
  ctx.quadraticCurveTo(cx + size * 0.32, cy - size * 0.02, cx + size * 0.32, cy + size * 0.42);
  ctx.closePath();
  ctx.fill();
}

// Little pictures for the boost cards that have no unit or building to show.
function boostPicture(ctx, id, faction, color, cx, cy, size) {
  const lw = Math.max(1.5, size * 0.045);
  ctx.save();
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = OUTLINE;
  const S = size;
  const fill = (c) => { ctx.fillStyle = c; ctx.fill(); ctx.stroke(); };
  switch (id) {
    case 'b_blades': // a sword with a very shiny edge
      ctx.translate(cx, cy);
      ctx.rotate(-Math.PI / 4);
      rrect(ctx, -S * 0.06, -S * 0.44, S * 0.12, S * 0.62, S * 0.04); fill('#dfe6ee');
      ctx.beginPath(); ctx.moveTo(0, -S * 0.4); ctx.lineTo(0, S * 0.14); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = lw * 0.6; ctx.stroke();
      ctx.strokeStyle = OUTLINE; ctx.lineWidth = lw;
      rrect(ctx, -S * 0.2, S * 0.17, S * 0.4, S * 0.08, S * 0.03); fill('#e3b23c');
      rrect(ctx, -S * 0.045, S * 0.25, S * 0.09, S * 0.18, S * 0.03); fill('#8a5a34');
      break;
    case 'b_armor': // a shield in our color
      ctx.beginPath();
      ctx.moveTo(cx - S * 0.32, cy - S * 0.36);
      ctx.lineTo(cx + S * 0.32, cy - S * 0.36);
      ctx.quadraticCurveTo(cx + S * 0.34, cy + S * 0.1, cx, cy + S * 0.42);
      ctx.quadraticCurveTo(cx - S * 0.34, cy + S * 0.1, cx - S * 0.32, cy - S * 0.36);
      fill(color.main);
      ctx.beginPath(); ctx.moveTo(cx, cy - S * 0.36); ctx.lineTo(cx, cy + S * 0.4); ctx.moveTo(cx - S * 0.3, cy - S * 0.08); ctx.lineTo(cx + S * 0.3, cy - S * 0.08); ctx.stroke();
      break;
    case 'b_boots': // a boot with laces, at last
      ctx.beginPath();
      ctx.moveTo(cx - S * 0.2, cy - S * 0.38);
      ctx.lineTo(cx + S * 0.08, cy - S * 0.38);
      ctx.lineTo(cx + S * 0.08, cy + S * 0.06);
      ctx.quadraticCurveTo(cx + S * 0.38, cy + S * 0.1, cx + S * 0.38, cy + S * 0.3);
      ctx.lineTo(cx - S * 0.24, cy + S * 0.3);
      ctx.closePath();
      fill('#9a6236');
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(cx - S * 0.12, cy - S * 0.26 + i * S * 0.1); ctx.lineTo(cx + S * 0.04, cy - S * 0.22 + i * S * 0.1); ctx.strokeStyle = '#faf9f6'; ctx.stroke(); }
      ctx.strokeStyle = OUTLINE;
      rrect(ctx, cx - S * 0.26, cy + S * 0.28, S * 0.66, S * 0.08, S * 0.03); fill('#4a3322');
      break;
    case 'b_quick': // an hourglass in a hurry
      ctx.beginPath();
      ctx.moveTo(cx - S * 0.24, cy - S * 0.36); ctx.lineTo(cx + S * 0.24, cy - S * 0.36);
      ctx.lineTo(cx + S * 0.03, cy); ctx.lineTo(cx + S * 0.24, cy + S * 0.36);
      ctx.lineTo(cx - S * 0.24, cy + S * 0.36); ctx.lineTo(cx - S * 0.03, cy); ctx.closePath();
      fill('#cfe9f7');
      ctx.beginPath(); ctx.moveTo(cx - S * 0.14, cy + S * 0.34); ctx.lineTo(cx, cy + S * 0.16); ctx.lineTo(cx + S * 0.14, cy + S * 0.34); ctx.closePath(); fill('#e3b23c');
      rrect(ctx, cx - S * 0.3, cy - S * 0.42, S * 0.6, S * 0.07, S * 0.03); fill('#8a5a34');
      rrect(ctx, cx - S * 0.3, cy + S * 0.35, S * 0.6, S * 0.07, S * 0.03); fill('#8a5a34');
      break;
    case 'b_muster': // a bigger tent
      ctx.beginPath();
      ctx.moveTo(cx - S * 0.42, cy + S * 0.32); ctx.lineTo(cx, cy - S * 0.36); ctx.lineTo(cx + S * 0.42, cy + S * 0.32); ctx.closePath();
      fill(color.main);
      ctx.beginPath(); ctx.moveTo(cx - S * 0.1, cy + S * 0.32); ctx.lineTo(cx, cy + S * 0.02); ctx.lineTo(cx + S * 0.1, cy + S * 0.32); ctx.closePath(); fill(INK);
      ctx.beginPath(); ctx.moveTo(cx, cy - S * 0.36); ctx.lineTo(cx, cy - S * 0.46); ctx.stroke();
      flagPath(ctx, 'pennant', cx, cy - S * 0.47, S * 0.16, S * 0.1); fill(LIME);
      break;
    case 'b_bulk': // a price tag, slightly lower
      ctx.beginPath();
      ctx.moveTo(cx - S * 0.36, cy - S * 0.16); ctx.lineTo(cx + S * 0.16, cy - S * 0.16); ctx.lineTo(cx + S * 0.38, cy + S * 0.04);
      ctx.lineTo(cx + S * 0.16, cy + S * 0.24); ctx.lineTo(cx - S * 0.36, cy + S * 0.24); ctx.closePath();
      fill('#f2e3b6');
      ctx.beginPath(); ctx.arc(cx + S * 0.18, cy + S * 0.04, S * 0.04, 0, Math.PI * 2); fill(PAPER);
      text(ctx, '-10%', cx - S * 0.1, cy + S * 0.05, `bold ${Math.round(S * 0.18)}px ${SERIF}`, OUTLINE, 'center');
      break;
    case 'b_income': case 'b_loot':
      drawCurrency(ctx, faction, cx - S * 0.14, cy + S * 0.1, S * 0.5);
      drawCurrency(ctx, faction, cx + S * 0.16, cy + S * 0.14, S * 0.46);
      drawCurrency(ctx, faction, cx, cy - S * 0.14, S * 0.5);
      break;
    case 'b_mines': drawIcon(ctx, faction, 'mine', color, cx, cy, S * 0.9); break;
    case 'b_towers': drawIcon(ctx, faction, 'tower', color, cx, cy, S * 0.9); break;
    case 'b_bricks': drawIcon(ctx, faction, 'keep', color, cx, cy, S * 0.9); break;
    case 'b_bunks': drawIcon(ctx, faction, 'barracks', color, cx, cy, S * 0.9); break;
    default: drawCrest(ctx, faction, cx, cy, S * 0.86);
  }
  ctx.restore();
}

// Tiny meters for a unit card: health, harm, and speed, out of five.
const PIPS = { hp: [1, 90, 140, 260, 450], dmg: [1, 8, 12, 17, 24], speed: [1, 50, 61, 80, 100] };
function pipCount(kind, v) {
  let n = 0;
  for (const edge of PIPS[kind]) if (v >= edge) n++;
  return clamp(n, 1, 5);
}

// One short line about what makes a unit special, worked out from its numbers.
export function unitNote(def) {
  if (!def) return '';
  const t = def.traits || {};
  if (def.tags.includes('support')) return 'Does not fight.';
  if (t.buildingsOnly) return 'Only hits buildings.';
  if (t.keg) return 'Goes boom.';
  if (t.bonus && t.bonus.mounted) return 'Strong against riders.';
  if (t.bonus && (t.bonus.archer || t.bonus.siege)) return 'Strong against archers and siege.';
  if (def.vsBuildings >= 1.5) return 'Great against buildings.';
  if (def.range >= 250) return 'Shoots very far.';
  if (t.splash) return 'Hits a crowd.';
  if (def.range > 0) return 'Shoots from afar.';
  if (t.resist && (t.resist.shot || 1) <= 0.5) return 'Shrugs off arrows.';
  return '';
}

// ------------------------------------------------------------------------------------------------
// The HUD
// ------------------------------------------------------------------------------------------------

export function createHud() {
  const hud = {
    minimap: null,   // the last minimap draw() was given, so the controller can ask it where a click lands
    layout: (view, game) => layoutFor(view, game),
    draw(ctx, view, game, time = 0, opts = {}) {
      if (!ctx || !view || !game || !view.rect) return;
      opts = opts || {};
      if (opts.minimap) hud.minimap = opts.minimap;
      const L = layoutFor(view, game);
      const r = view.rect;
      ctx.save();
      try {
        ctx.beginPath();
        ctx.rect(r.x, r.y, r.w, r.h);
        ctx.clip();
        ctx.translate(r.x, r.y);
        drawAll(ctx, view, game, finite(time), opts, L);
      } finally {
        ctx.restore();
      }
    },
  };
  return hud;
}

function drawAll(ctx, view, game, time, opts, L) {
  const s = L.scale;
  const p = view.player === null || view.player === undefined ? null : game.players[view.player];
  const kind = opts.deviceKind || view.deviceKind || (typeof view.device === 'string' && view.device.startsWith('pad') ? 'pad' : 'kbm');
  ctx.lineJoin = 'round';

  if (!p) {
    drawTop(ctx, view, game, L, s);
    drawMinimap(ctx, view, game, L, s, opts, time);
    if (opts.audio && typeof opts.audio.nowPlaying === 'function') drawSong(ctx, view, L, s, opts.audio);
    return;
  }

  const phase = game.phase;
  if (phase === 'intermission') drawSheet(ctx, view, game, L, s, p);
  drawTop(ctx, view, game, L, s);
  drawMoney(ctx, view, game, L, s, p);
  drawMinimap(ctx, view, game, L, s, opts, time);
  let below = L.top.y + L.top.h;
  if (phase === 'fight' && p.alive) {
    drawInfo(ctx, view, game, L, s, p);
    drawPanel(ctx, view, game, L, s, p);
    drawDock(ctx, view, game, L, s, p, kind);
    below = Math.max(below, drawBanner(ctx, view, game, L, s, p, kind));
  }
  if (phase !== 'over') drawHint(ctx, view, game, L, s, kind);
  if (phase !== 'over') drawToasts(ctx, view, game, L, s, below);
  if (phase === 'over') drawEnding(ctx, view, game, s, p);
  drawCursor(ctx, view, game, L, s, p, time);
}

// ---- top left: money and room -------------------------------------------------------------------

function drawMoney(ctx, view, game, L, s, p) {
  const r = L.money;
  const f = FACTIONS[p.faction];
  panel(ctx, r, s);
  const pad = 10 * s;
  const coin = 30 * s;
  drawCurrency(ctx, p.faction, r.x + pad + coin / 2, r.y + 21 * s, coin);
  const amount = String(Math.floor(finite(p.gold)));
  const big = font(23, s, { bold: true });
  text(ctx, amount, r.x + pad + coin + 6 * s, r.y + 22 * s, big);
  const aw = widthOf(ctx, amount, big);
  text(ctx, fit(ctx, f.currency.name, r.w - pad * 2 - coin - aw - 12 * s, font(15, s)), r.x + pad + coin + 12 * s + aw, r.y + 23 * s, font(15, s), MUTED);
  const y2 = r.y + 48 * s;
  text(ctx, HUD_WORDS.perSecond(round1(finite(p.income))), r.x + pad, y2, font(15, s), PAPER);
  // Room for units: "12 / 30", with a little somebody.
  const room = `${p.pop} / ${p.popCap}`;
  const rf = font(15, s, { bold: true });
  const rw = widthOf(ctx, room, rf);
  const full = p.pop >= p.popCap;
  text(ctx, room, r.x + r.w - pad, y2, rf, full ? SHORT : PAPER, 'right');
  person(ctx, r.x + r.w - pad - rw - 10 * s, y2, 16 * s, full ? SHORT : PAPER);
  if (p.exiled) {
    // A little tag hangs under the money: they are sleeping on a friend's couch.
    const tf = font(15, s, { bold: true });
    const tw = widthOf(ctx, HUD_WORDS.couch, tf) + 40 * s;
    const tag = { x: r.x, y: r.y + r.h + 4 * s, w: tw, h: 26 * s };
    panel(ctx, tag, s, { fill: '#7a4a2e', border: PAPER, lw: 2 });
    couch(ctx, tag.x + 16 * s, tag.y + tag.h / 2, 20 * s);
    text(ctx, HUD_WORDS.couch, tag.x + 30 * s, tag.y + tag.h / 2 + 1, tf);
  }
}

// ---- top middle: the round, the clock, and every keep -------------------------------------------

function drawTop(ctx, view, game, L, s) {
  const r = L.top;
  panel(ctx, r, s);
  const phase = game.phase;
  const round = HUD_WORDS.round(Math.min(game.round, game.rounds), game.rounds);
  const t = phase === 'intermission' ? clock(game.pickTimeLeft) : phase === 'over' ? HUD_WORDS.over : clock(game.roundTimeLeft);
  const f = font(17, s, { bold: true });
  const gap = 14 * s;
  const w1 = widthOf(ctx, round, f), w2 = widthOf(ctx, t, f);
  const x0 = r.x + (r.w - w1 - gap - w2) / 2;
  text(ctx, round, x0, r.y + 18 * s, f);
  const low = phase === 'fight' && game.roundTimeLeft <= 15;
  text(ctx, t, x0 + w1 + gap, r.y + 18 * s, f, low ? LIME : MUTED);

  // The keeps, as little health bars in their owners' colors.
  const groups = keepOrder(view, game);
  const keepW = r.keepW, teamGap = r.teamGap;
  const n = groups.reduce((k, g) => k + g.length, 0);
  let x = r.x + (r.w - (n * keepW + (groups.length - 1) * teamGap)) / 2;
  const y = r.y + 45 * s;
  groups.forEach((group, gi) => {
    if (gi > 0) {
      // A small divider between sides.
      ctx.fillStyle = MUTED;
      ctx.fillRect(x - teamGap / 2 - 1 * s, y - 8 * s, 2 * s, 16 * s);
    }
    for (const q of group) {
      drawKeepBar(ctx, game, q, x, y, keepW, s, q.id === view.player);
      x += keepW;
    }
    x += teamGap;
  });
}

function drawKeepBar(ctx, game, q, x, y, w, s, mine) {
  const keep = game.slotKeeps ? game.slotKeeps[q.slot] : game.buildingById(q.keep);
  const col = PLAYER_COLORS[q.color] || PLAYER_COLORS[0];
  const crest = 22 * s;
  const fallen = !keep || keep.dead || q.keep === null;
  const cx = x + crest / 2 + 2 * s;
  // A disc in the owner's color behind the crest, so two of one faction can be told apart.
  ctx.beginPath();
  ctx.arc(cx, y, crest * 0.56, 0, Math.PI * 2);
  ctx.fillStyle = fallen ? '#6f685f' : col.main;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, 2 * s);
  ctx.strokeStyle = mine ? LIME : OUTLINE;
  ctx.stroke();
  ctx.save();
  if (fallen) ctx.globalAlpha *= 0.5;
  drawCrest(ctx, q.faction, cx, y, crest * 0.86);
  ctx.restore();
  const bx = x + crest + 6 * s, bw = Math.max(8 * s, w - crest - 14 * s), bh = 10 * s;
  if (fallen) {
    // Crossed out. Nobody is hurt: the keep is just having a lie down. An exile gets a couch
    // where the bar was.
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = Math.max(2, 3 * s);
    ctx.lineCap = 'round';
    const r = crest * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx - r, y - r);
    ctx.lineTo(cx + r, y + r);
    ctx.moveTo(cx - r, y + r);
    ctx.lineTo(cx + r, y - r);
    ctx.stroke();
    if (q.exiled && q.alive) couch(ctx, bx + bw / 2, y, 24 * s);
    else {
      ctx.fillStyle = 'rgba(250,249,246,0.35)';
      ctx.fillRect(bx, y - 1 * s, bw, 2 * s);
    }
    return;
  }
  rrect(ctx, bx, y - bh / 2, bw, bh, bh / 2);
  ctx.fillStyle = '#1d1b1a';
  ctx.fill();
  const share = clamp(keep.hp / keep.maxHp, 0, 1);
  if (share > 0) {
    rrect(ctx, bx, y - bh / 2, Math.max(bh, bw * share), bh, bh / 2);
    ctx.fillStyle = col.main;
    ctx.fill();
  }
  rrect(ctx, bx, y - bh / 2, bw, bh, bh / 2);
  ctx.lineWidth = Math.max(1.2, 1.5 * s);
  ctx.strokeStyle = PAPER;
  ctx.stroke();
}

// ---- top right: the minimap ---------------------------------------------------------------------

function drawMinimap(ctx, view, game, L, s, opts, time) {
  const r = L.minimap;
  const mm = opts.minimap;
  let drawn = false;
  if (mm && typeof mm.draw === 'function') {
    ctx.save();
    try {
      // The minimap works in canvas CSS px, like the controller's clicks on it.
      ctx.translate(-view.rect.x, -view.rect.y);
      mm.draw(ctx, { x: view.rect.x + r.x, y: view.rect.y + r.y, w: r.w, h: r.h }, game, view, { views: opts.views || [view], time });
      drawn = true;
    } catch {
      drawn = false;
    } finally {
      ctx.restore();
    }
  }
  if (!drawn) plainMinimap(ctx, view, game, r, s, opts.views || [view]);
  ctx.lineWidth = Math.max(2, 2.5 * s);
  ctx.strokeStyle = PAPER;
  ctx.strokeRect(r.x, r.y, r.w, r.h);
}

// With no minimap to hand: the roads, the zones, the keeps, and the windows, plainly.
function plainMinimap(ctx, view, game, r, s, views) {
  const map = game.map;
  const k = Math.min(r.w / map.width, r.h / map.height);
  const X = (x) => r.x + x * k, Y = (y) => r.y + y * k;
  ctx.fillStyle = '#5d6b4a';
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = '#d8c39a';
  ctx.lineWidth = Math.max(1.5, 110 * k);
  ctx.lineCap = 'round';
  for (const e of game.nav.edges) {
    ctx.beginPath();
    e.points.forEach((pt, i) => (i ? ctx.lineTo(X(pt.x), Y(pt.y)) : ctx.moveTo(X(pt.x), Y(pt.y))));
    ctx.stroke();
  }
  for (const z of game.zones) {
    ctx.beginPath();
    ctx.arc(X(z.x), Y(z.y), z.r * k, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(1, 1.5 * s);
    ctx.strokeStyle = z.owner === null ? 'rgba(250,249,246,0.6)' : PLAYER_COLORS[game.players[z.owner].color].main;
    ctx.stroke();
  }
  for (const u of game.units) {
    ctx.fillStyle = PLAYER_COLORS[game.players[u.owner].color].main;
    ctx.fillRect(X(u.x) - 1, Y(u.y) - 1, 2.5, 2.5);
  }
  for (const b of game.buildings) {
    const sz = b.kind === 'keep' ? 8 * s : 4 * s;
    ctx.fillStyle = PLAYER_COLORS[game.players[b.owner].color].main;
    ctx.fillRect(X(b.x) - sz / 2, Y(b.y) - sz / 2, sz, sz);
    ctx.lineWidth = 1;
    ctx.strokeStyle = OUTLINE;
    ctx.strokeRect(X(b.x) - sz / 2, Y(b.y) - sz / 2, sz, sz);
  }
  for (const v of views) {
    if (!v || !v.cam || !v.rect) continue;
    const hw = v.rect.w / 2 / v.cam.zoom, hh = v.rect.h / 2 / v.cam.zoom;
    ctx.lineWidth = v === view ? Math.max(1.5, 2 * s) : 1;
    ctx.strokeStyle = v.player === null || v.player === undefined ? PAPER : PLAYER_COLORS[game.players[v.player].color].light;
    ctx.strokeRect(X(v.cam.x - hw), Y(v.cam.y - hh), hw * 2 * k, hh * 2 * k);
  }
}

// ---- the song, for a spectator -------------------------------------------------------------------

function drawSong(ctx, view, L, s, audio) {
  let title = '';
  try { const np = audio.nowPlaying(); title = np && np.title; } catch { title = ''; }
  if (!title) return;
  const f = font(15, s, { italic: true });
  const str = HUD_WORDS.nowPlaying(title);
  const w = Math.min(view.rect.w - 20 * s, widthOf(ctx, str, f) + 20 * s);
  const r = { x: 10 * s, y: view.rect.h - 10 * s - 28 * s, w, h: 28 * s };
  panel(ctx, r, s, { lw: 2 });
  text(ctx, fit(ctx, str, w - 20 * s, f), r.x + 10 * s, r.y + r.h / 2 + 1, f);
}

// ---- lower left: the panel of cards -------------------------------------------------------------

function cardUnder(view) {
  const h = view.hoverHud;
  return h && h.type === 'card' ? h : null;
}

function drawPanel(ctx, view, game, L, s, p) {
  panel(ctx, L.panel, s);
  const hov = cardUnder(view);
  for (const c of L.cards) {
    const armed = view.armed && view.armed.kind === c.kind && view.armed.key === c.key;
    const over = hov && hov.kind === c.kind && hov.key === c.key;
    const cost = game.costOf(p.id, c.key);
    const short = !c.locked && !(p.gold + 1e-9 >= cost);
    const lift = armed ? 3 * s : 0;
    const x = c.x, y = c.y - lift, w = c.w, h = c.h;
    rrect(ctx, x, y, w, h, 5 * s);
    ctx.fillStyle = armed ? '#5b5753' : CARD;
    ctx.fill();
    // The portrait, in our color. Dimmed when locked or when we cannot pay.
    ctx.save();
    if (c.locked) ctx.globalAlpha *= 0.3;
    else if (short) ctx.globalAlpha *= 0.5;
    drawIcon(ctx, p.faction, c.key, p.color, x + w / 2, y + h * 0.37, Math.min(w, h * 0.66) * 0.86);
    ctx.restore();
    if (c.locked) padlock(ctx, x + w / 2, y + h * 0.34, w * 0.5, s);
    // The cost, on a strip along the bottom.
    const sh = 19 * s;
    ctx.fillStyle = 'rgba(29,27,26,0.75)';
    ctx.fillRect(x + 2 * s, y + h - sh - 2 * s, w - 4 * s, sh);
    if (!c.locked && Number.isFinite(cost)) {
      const cf = font(15, s, { bold: true });
      const label = String(cost);
      const tw = widthOf(ctx, label, cf);
      const coin = 13 * s;
      const total = coin + 2 * s + tw;
      const x0 = x + (w - total) / 2;
      drawCurrency(ctx, p.faction, x0 + coin / 2, y + h - sh / 2 - 2 * s, coin);
      text(ctx, label, x0 + coin + 2 * s, y + h - sh / 2 - 1 * s, cf, short ? SHORT : PAPER);
    }
    // How many of this building we have: a little number in the corner.
    if (c.kind === 'building' && !c.locked && p.owned && p.owned[c.key] > 0) {
      const n = String(p.owned[c.key]);
      const rr = 9 * s;
      ctx.beginPath();
      ctx.arc(x + w - rr + 1 * s, y + rr - 1 * s, rr, 0, Math.PI * 2);
      ctx.fillStyle = PAPER;
      ctx.fill();
      ctx.lineWidth = Math.max(1, 1.5 * s);
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      text(ctx, n, x + w - rr + 1 * s, y + rr, font(14, s, { bold: true }), OUTLINE, 'center');
    }
    // A bright frame on the card in hand, a plain one under the cursor.
    if (armed || over) {
      const lw = armed ? Math.max(3, 4 * s) : Math.max(2, 2.5 * s);
      rrect(ctx, x - lw / 2, y - lw / 2, w + lw, h + lw, 6 * s);
      ctx.lineWidth = lw;
      ctx.strokeStyle = armed ? LIME : PAPER;
      ctx.stroke();
    }
  }
}

// The name, one-line description, and cost of the card in hand (else the card under the cursor).
function drawInfo(ctx, view, game, L, s, p) {
  const hov = cardUnder(view);
  const card = view.armed || (hov ? { kind: hov.kind, key: hov.key } : null);
  if (!card || (card.kind !== 'building' && card.kind !== 'unit')) return;
  const f = FACTIONS[p.faction];
  const def = card.kind === 'building' ? f.buildings[card.key] : f.units[card.key];
  if (!def) return;
  const r = L.info;
  const pad = 10 * s;
  const lines = wrap(ctx, def.desc || '', r.w - pad * 2, font(15, s), 2);
  let note = '';
  if (card.kind === 'building') note = p.owned && p.owned[card.key] ? HUD_WORDS.youHave(p.owned[card.key]) : '';
  else note = unitNote(def);
  const hasPips = card.kind === 'unit';
  const lineH = 18 * s;
  // The meters, measured first, so the note can go beside them or on a line of its own.
  const lf = font(15, s), nf2 = font(15, s, { italic: true });
  const meterW = hasPips ? ['hp', 'dmg', 'speed'].reduce((w, k) => w + widthOf(ctx, HUD_WORDS.stat[k], lf) + 5 * s + 60 * s, 0) : 0;
  const noteW = note ? widthOf(ctx, note, nf2) : 0;
  const besides = !hasPips || meterW + noteW <= r.w - pad * 2;
  const extra = (hasPips || note ? 22 * s : 0) + (besides ? 0 : 20 * s);
  const h = pad + 22 * s + lines.length * lineH + extra + pad * 0.6;
  const box = { x: r.x, y: L.panel.y - 6 * s - h, w: r.w, h };
  L.info = box;
  panel(ctx, box, s);
  // Name and cost.
  const nf = font(18, s, { bold: true });
  const locked = !p.unlocked[card.key];
  const cost = game.costOf(p.id, card.key);
  const costStr = locked ? '' : String(cost);
  const cf = font(17, s, { bold: true });
  const cw = costStr ? widthOf(ctx, costStr, cf) + 22 * s : 0;
  text(ctx, fit(ctx, def.name, box.w - pad * 2 - cw, nf), box.x + pad, box.y + pad + 9 * s, nf);
  if (costStr) {
    text(ctx, costStr, box.x + box.w - pad, box.y + pad + 9 * s, cf, p.gold + 1e-9 >= cost ? PAPER : SHORT, 'right');
    drawCurrency(ctx, p.faction, box.x + box.w - pad - widthOf(ctx, costStr, cf) - 11 * s, box.y + pad + 9 * s, 17 * s);
  } else {
    padlock(ctx, box.x + box.w - pad - 10 * s, box.y + pad + 6 * s, 20 * s, s);
  }
  let y = box.y + pad + 22 * s + lineH / 2;
  for (const line of lines) { text(ctx, line, box.x + pad, y, lf, PAPER); y += lineH; }
  // For a unit: three tiny meters a child can read, and a note about what it is good at.
  let x = box.x + pad;
  y += 3 * s;
  if (hasPips) {
    const dps = def.dmg > 0 ? def.dmg / Math.max(0.1, def.cd) : 0;
    const meters = [['hp', def.hp], ['dmg', dps], ['speed', def.speed]];
    for (const [k, v] of meters) {
      const label = HUD_WORDS.stat[k];
      text(ctx, label, x, y, lf, MUTED);
      x += widthOf(ctx, label, lf) + 5 * s;
      const n = k === 'dmg' && dps === 0 ? 0 : pipCount(k, v);
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(x + 4 * s, y, 4 * s, 0, Math.PI * 2);
        ctx.fillStyle = i < n ? LIME : 'rgba(250,249,246,0.18)';
        ctx.fill();
        x += 10 * s;
      }
      x += 10 * s;
    }
  }
  if (note) {
    if (!besides) { x = box.x + pad; y += 20 * s; }
    text(ctx, fit(ctx, note, box.x + box.w - pad - x, nf2), x, y, nf2, PAPER);
  }
}

// ---- lower right: the war parties and the action ------------------------------------------------

function drawDock(ctx, view, game, L, s, p, kind) {
  const f = FACTIONS[p.faction];
  const hov = view.hoverHud;
  for (const b of L.parties) {
    const i = b.party;
    const party = p.parties[i];
    const P = PARTIES[i];
    const lit = view.party === i;
    const over = hov && hov.type === 'party' && hov.party === i;
    panel(ctx, b, s, { fill: lit ? 'rgba(74,70,68,0.95)' : PANEL, border: lit ? LIME : over ? PAPER : 'rgba(250,249,246,0.75)', lw: lit ? 4 : 2.5 });
    const pad = 8 * s;
    // The button, and the party's flag in its color and shape.
    const g = 26 * s;
    drawGlyph(ctx, kind, PARTY_BUTTONS[i], b.x + pad, b.y + pad + g / 2, g);
    partyFlag(ctx, i, b.x + b.w - pad - 30 * s, b.y + pad + g, g, s);
    // What it is doing, in the party's color once it is out.
    const st = HUD_WORDS.states[party.state] || HUD_WORDS.states.home;
    const sf = font(16, s, { bold: true });
    text(ctx, fit(ctx, st, b.w - pad * 2, sf), b.x + pad, b.y + 49 * s, sf, party.state === 'home' ? PAPER : PARTY_TEXT[i] || PAPER);
    // The first few in the reserve, as tiny portraits.
    const res = party.reserve;
    const icon = 22 * s;
    let x = b.x + pad;
    const show = Math.min(res.length, 3);
    for (let k = 0; k < show; k++) {
      drawIcon(ctx, p.faction, res[k], p.color, x + icon / 2, b.y + 73 * s, icon);
      x += icon + 2 * s;
    }
    if (res.length > show) text(ctx, `+${res.length - show}`, x + 1 * s, b.y + 74 * s, font(15, s, { bold: true }), MUTED);
    // How many wait at home (a little house), and how many are out (a little flag).
    const cf = font(17, s, { bold: true });
    const cy = b.y + b.h - pad - 9 * s;
    house(ctx, b.x + pad + 8 * s, cy, 16 * s, res.length ? PAPER : MUTED);
    text(ctx, String(res.length), b.x + pad + 20 * s, cy + 1 * s, cf, res.length ? PAPER : MUTED);
    const outStr = String(party.count);
    const ow = widthOf(ctx, outStr, cf);
    text(ctx, outStr, b.x + b.w - pad, cy + 1 * s, cf, party.count ? PAPER : MUTED, 'right');
    ctx.save();
    if (!party.count) ctx.globalAlpha *= 0.55;
    partyFlag(ctx, i, b.x + b.w - pad - ow - 18 * s, cy + 8 * s, 16 * s, s * 0.7);
    ctx.restore();
  }

  // The action button, with a wipe that shrinks as it comes back.
  const a = L.action;
  const act = p.action;
  const ready = act.cooldown <= 0;
  const over = hov && hov.type === 'action';
  const aiming = !!view.aiming;
  panel(ctx, a, s, { border: aiming ? LIME : ready ? PAPER : 'rgba(250,249,246,0.6)', lw: aiming ? 4 : 2.5, fill: ready ? 'rgba(74,70,68,0.95)' : PANEL });
  const pad = 8 * s;
  const g = 26 * s;
  const gw = drawGlyph(ctx, kind, 'a', a.x + pad, a.y + pad + g / 2, g);
  const cx = a.x + a.w / 2, cy = a.y + 56 * s;
  // The faction's crest beside the button, when there is room for it (a Space bar is wide).
  const crest = 28 * s;
  if (a.w - pad * 2 - gw >= crest + 4 * s) drawCrest(ctx, p.faction, a.x + a.w - pad - crest / 2, a.y + pad + g / 2, crest);
  let nf = font(15, s, { bold: true });
  const longest = f.action.name.split(' ').reduce((w, word) => Math.max(w, widthOf(ctx, word, nf)), 0);
  if (longest > a.w - pad * 2) nf = font(15, s);
  const nameLines = wrap(ctx, f.action.name, a.w - pad * 1.5, nf, 2);
  let ny = a.y + a.h - pad - 8 * s - (nameLines.length - 1) * 17 * s;
  if (!ready) {
    // The wipe: the dark part shrinks from the top as the action comes back.
    const share = clamp(act.cooldown / Math.max(1, act.max), 0, 1);
    ctx.save();
    rrect(ctx, a.x + 3 * s, a.y + 3 * s, a.w - 6 * s, a.h - 6 * s, 5 * s);
    ctx.clip();
    ctx.fillStyle = 'rgba(20,19,18,0.62)';
    const wh = (a.h - 6 * s) * share;
    ctx.fillRect(a.x, a.y + a.h - 3 * s - wh, a.w, wh);
    ctx.restore();
    text(ctx, String(Math.ceil(act.cooldown)), cx, cy, font(24, s, { bold: true }), PAPER, 'center');
  } else {
    text(ctx, HUD_WORDS.ready, cx, cy, font(18, s, { bold: true }), LIME, 'center');
  }
  for (const line of nameLines) { text(ctx, line, cx, ny, nf, PAPER, 'center'); ny += 17 * s; }
  if (over && !aiming) {
    rrect(ctx, a.x + 1 * s, a.y + 1 * s, a.w - 2 * s, a.h - 2 * s, 6 * s);
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.strokeStyle = PAPER;
    ctx.stroke();
  }
}

// ---- the banner, while a picker is open ---------------------------------------------------------

function drawBanner(ctx, view, game, L, s, p, kind) {
  const pk = view.picker;
  if (!pk) return 0;
  const f = FACTIONS[p.faction];
  let title = '', name = '', target = null, empty = false, count = 0, index = 0;
  if (pk.kind === 'party') {
    const route = pk.routes[pk.index];
    title = HUD_WORDS.roadQuestion(PARTIES[pk.party].name);
    if (route) { name = route.name; target = game.players[route.target]; }
    const party = p.parties[pk.party];
    empty = !party.reserve.length && !party.count;
    count = pk.routes.length;
    index = pk.index;
  } else {
    const b = game.buildingById(pk.building);
    title = HUD_WORDS.barracksQuestion(b ? f.buildings[b.kind].name : f.buildings.barracks.name);
    const o = pk.options[pk.index];
    if (o) target = game.players[o.target];
    count = pk.options.length;
    index = pk.index;
  }
  const tf = font(19, s, { bold: true }), lf = font(16, s), bf = font(16, s, { bold: true });
  const pad = 12 * s;
  const second = target ? (pk.kind === 'party' ? [name + ',', HUD_WORDS.to] : []) : [];
  const targetName = target ? (pk.kind === 'party' ? `${target.name}.` : `${HUD_WORDS.keepOf(target.name)}.`) : '';
  const countStr = count > 1 ? HUD_WORDS.of(index + 1, count) : '';
  const sw = 14 * s;
  const lineW = second.reduce((w, t) => w + widthOf(ctx, t, lf) + 6 * s, 0) + sw + 6 * s + widthOf(ctx, targetName, bf) + (countStr ? 16 * s + widthOf(ctx, countStr, lf) : 0);
  const w = Math.min(view.rect.w - 20 * s, Math.max(widthOf(ctx, title, tf), lineW, empty ? widthOf(ctx, HUD_WORDS.nobodyYet, lf) : 0) + pad * 2 + glyphWidth(kind, 'lb', 24 * s) * 2 + 20 * s);
  const h = (empty ? 82 : 60) * s;
  const r = { x: (view.rect.w - w) / 2, y: L.top.y + L.top.h + 8 * s, w, h };
  panel(ctx, r, s, { border: LIME, lw: 3 });
  // LB and RB on either side, because that is how the choice changes.
  const g = 24 * s;
  drawGlyph(ctx, kind, 'lb', r.x + pad * 0.7, r.y + h / 2, g);
  const rbw = glyphWidth(kind, 'rb', g);
  drawGlyph(ctx, kind, 'rb', r.x + r.w - pad * 0.7 - rbw, r.y + h / 2, g);
  const inner = { x: r.x + pad + rbw + 6 * s, w: r.w - 2 * (pad + rbw + 6 * s) };
  text(ctx, fit(ctx, title, inner.w, tf), r.x + r.w / 2, r.y + 19 * s, tf, PAPER, 'center');
  // Line two: the road's name, and who is at the end of it, in their color.
  let x = r.x + (r.w - lineW) / 2;
  const y = r.y + 42 * s;
  for (const t of second) { text(ctx, t, x, y, lf, PAPER); x += widthOf(ctx, t, lf) + 6 * s; }
  if (target) {
    const col = PLAYER_COLORS[target.color] || PLAYER_COLORS[0];
    rrect(ctx, x, y - sw / 2, sw, sw, 3 * s);
    ctx.fillStyle = col.main;
    ctx.fill();
    ctx.lineWidth = Math.max(1, 1.5 * s);
    ctx.strokeStyle = PAPER;
    ctx.stroke();
    x += sw + 6 * s;
    text(ctx, targetName, x, y, bf, col.light);
    x += widthOf(ctx, targetName, bf);
  }
  if (countStr) text(ctx, countStr, x + 16 * s, y, lf, MUTED);
  if (empty) text(ctx, HUD_WORDS.nobodyYet, r.x + r.w / 2, r.y + 64 * s, font(15, s, { italic: true }), SHORT, 'center');
  return r.y + r.h;
}

// ---- bottom middle: the hint line ---------------------------------------------------------------

function hintParts(ctx, parts, s, kind, f, g) {
  const gap = 4 * s, after = 7 * s;
  return parts.map((h) => {
    let w = 0;
    for (const b of h.buttons) w += glyphWidth(kind, b, g) + gap;
    if (h.buttons.length) w += after - gap;
    w += widthOf(ctx, h.text, f);
    return { ...h, w };
  });
}

function drawHint(ctx, view, game, L, s, kind) {
  const r = L.hint;
  if (!r) return;
  let parts = hintFor(view, game);
  if (!parts.length) return;
  const f = font(16, s);
  const g = Math.max(19, 26 * s);
  const sep = 22 * s, pad = 12 * s;
  let sized = hintParts(ctx, parts, s, kind, f, g);
  const total = () => sized.reduce((w, h) => w + h.w, 0) + sep * (sized.length - 1) + pad * 2;
  // Too long for the window: drop the least important part, then the next, until it fits.
  while (sized.length > 1 && total() > r.w) {
    let worst = 0;
    for (let i = 1; i < sized.length; i++) if (sized[i].rank > sized[worst].rank) worst = i;
    sized.splice(worst, 1);
  }
  parts = sized;
  const w = Math.min(r.w, total());
  const box = { x: r.x + (r.w - w) / 2, y: r.y, w, h: r.h };
  panel(ctx, box, s, { lw: 2.5 });
  let x = box.x + pad;
  const y = box.y + box.h / 2;
  for (const h of parts) {
    for (const b of h.buttons) x += drawGlyph(ctx, kind, b, x, y, g) + 4 * s;
    if (h.buttons.length) x += 3 * s;
    const room = box.x + box.w - pad - x + 2;
    text(ctx, fit(ctx, h.text, room, f), x, y + 1 * s, f, PAPER);
    x += widthOf(ctx, h.text, f) + sep;
  }
}

// ---- toasts ---------------------------------------------------------------------------------------

// Stacked just above the hint line when they fit between the panel and the dock. In a narrower
// window they hang from under the top bar (and the banner) instead, out of the cursor's way.
function drawToasts(ctx, view, game, L, s, below) {
  const list = view.toasts || [];
  if (!list.length || !L.hint) return;
  const f = font(17, s, { bold: true });
  const pad = 14 * s, h = 30 * s, gap = 5 * s;
  const widths = list.map((t) => Math.min(view.rect.w - 40 * s, widthOf(ctx, t.text, f) + pad * 2));
  const widest = Math.max(...widths);
  const cx = view.rect.w / 2;
  const left = L.panel ? L.panel.x + L.panel.w : 0, right = L.dock ? L.dock.x : view.rect.w;
  const low = game.phase !== 'fight' || !L.panel || (cx - widest / 2 >= left + 8 * s && cx + widest / 2 <= right - 8 * s);
  for (let i = list.length - 1, k = 0; i >= 0; i--, k++) {
    const w = widths[i];
    // The newest is nearest the hint line, or nearest the top bar.
    const y = low ? L.hint.y - 8 * s - h - k * (h + gap) : below + 8 * s + k * (h + gap);
    const r = { x: cx - w / 2, y, w, h };
    panel(ctx, r, s, { border: k === 0 ? PAPER : 'rgba(250,249,246,0.6)', lw: 2 });
    text(ctx, fit(ctx, list[i].text, w - pad * 2, f), cx, r.y + h / 2 + 1, f, PAPER, 'center');
  }
}

// ---- between rounds: the upgrade cards -----------------------------------------------------------

function drawSheet(ctx, view, game, L, s, p) {
  const W = view.rect.w, H = view.rect.h;
  ctx.fillStyle = 'rgba(40,38,37,0.72)';
  ctx.fillRect(0, 0, W, H);
  const cards = L.upgrades;
  const top = cards.length ? cards[0].y : H / 2;
  const tf = font(26, s, { bold: true });
  if (!p.alive) {
    text(ctx, refusal('dead'), W / 2, H / 2, tf, PAPER, 'center');
    return;
  }
  text(ctx, HUD_WORDS.roundOver(Math.max(1, game.round)), W / 2, top - 22 * s, tf, PAPER, 'center');
  const offers = p.offers || [];
  const col = PLAYER_COLORS[p.color] || PLAYER_COLORS[0];
  offers.forEach((id, i) => {
    const r = cards[i];
    if (!r) return;
    const info = game.upgradeInfo(p.id, id);
    if (!info) return;
    const lit = view.pickIndex === i;
    drawUpgrade(ctx, r, info, p, col, lit, p.picked, s);
  });
  const by = cards.length ? cards[0].y + cards[0].h + 24 * s : H / 2;
  if (!p.picked) {
    const left = Math.ceil(finite(game.pickTimeLeft));
    text(ctx, HUD_WORDS.secondsLeft(left), W / 2, by, font(18, s, { bold: true }), left <= 5 ? LIME : PAPER, 'center');
  } else {
    // Who is still thinking, in their colors.
    const waiting = game.players.filter((q) => q.alive && !q.picked && q.kind === 'human');
    const lf = font(18, s, { bold: true }), nf = font(18, s, { bold: true });
    const first = HUD_WORDS.waiting;
    if (!waiting.length) { text(ctx, first, W / 2, by, lf, PAPER, 'center'); return; }
    const names = waiting.map((q) => q.name);
    const lead = `${first} ${HUD_WORDS.stillThinking} `;
    const total = widthOf(ctx, lead, lf) + names.reduce((w, n, i) => w + widthOf(ctx, n + (i < names.length - 1 ? ', ' : '.'), nf), 0);
    let x = W / 2 - total / 2;
    if (total > W - 20 * s) {
      text(ctx, first, W / 2, by, lf, PAPER, 'center');
      x = W / 2 - (total - widthOf(ctx, lead, lf)) / 2;
    } else {
      text(ctx, lead, x, by, lf, PAPER);
      x += widthOf(ctx, lead, lf);
    }
    const ny = total > W - 20 * s ? by + 24 * s : by;
    waiting.forEach((q, i) => {
      const str = q.name + (i < waiting.length - 1 ? ', ' : '.');
      text(ctx, str, x, ny, nf, (PLAYER_COLORS[q.color] || PLAYER_COLORS[0]).light);
      x += widthOf(ctx, str, nf);
    });
  }
}

function drawUpgrade(ctx, r, info, p, col, lit, picked, s) {
  const dim = picked && !lit;
  ctx.save();
  if (dim) ctx.globalAlpha *= 0.45;
  panel(ctx, r, s, { fill: 'rgba(52,50,49,0.96)', border: lit ? col.main : 'rgba(250,249,246,0.8)', lw: lit ? 6 : 2.5, radius: 8 });
  if (lit) {
    // A second, inner line in lime: this is the one.
    rrect(ctx, r.x + 7 * s, r.y + 7 * s, r.w - 14 * s, r.h - 14 * s, 5 * s);
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.strokeStyle = LIME;
    ctx.stroke();
  }
  const pad = 14 * s;
  const cx = r.x + r.w / 2;
  let y = r.y + pad + 8 * s;
  text(ctx, fit(ctx, info.label, r.w - pad * 2, font(15, s, { bold: true })), cx, y, font(15, s, { bold: true }), lit ? LIME : MUTED, 'center');
  y += 14 * s;
  const pic = Math.min(84 * s, r.h * 0.3);
  if (info.key) drawIcon(ctx, p.faction, info.key, p.color, cx, y + pic / 2, pic);
  else boostPicture(ctx, info.id, p.faction, col, cx, y + pic / 2, pic);
  y += pic + 16 * s;
  const nf = font(20, s, { bold: true });
  const nameLines = wrap(ctx, info.name, r.w - pad * 2, nf, 2);
  for (const line of nameLines) { text(ctx, line, cx, y, nf, PAPER, 'center'); y += 23 * s; }
  y += 2 * s;
  const df = font(15, s);
  for (const line of wrap(ctx, info.desc, r.w - pad * 2, df, 3)) { text(ctx, line, cx, y, df, PAPER, 'center'); y += 18 * s; }
  y += 4 * s;
  const ff = font(15, s, { italic: true });
  const room = Math.max(1, Math.floor((r.y + r.h - pad - (info.kind === 'boost' && info.max > 1 ? 22 * s : 0) - y + 9 * s) / (18 * s)));
  for (const line of wrap(ctx, info.flavor, r.w - pad * 2, ff, Math.min(3, room))) { text(ctx, line, cx, y, ff, MUTED, 'center'); y += 18 * s; }
  if (info.kind === 'boost' && info.max > 1) {
    text(ctx, HUD_WORDS.level(info.level + 1, info.max), cx, r.y + r.h - pad - 4 * s, font(15, s, { bold: true }), lit ? LIME : MUTED, 'center');
  }
  if (picked && lit) {
    const tf = font(18, s, { bold: true });
    const tw = widthOf(ctx, HUD_WORDS.taken, tf) + 24 * s;
    const tag = { x: cx - tw / 2, y: r.y - 14 * s, w: tw, h: 28 * s };
    panel(ctx, tag, s, { fill: '#2f6e2f', border: LIME, lw: 2.5 });
    text(ctx, HUD_WORDS.taken, cx, tag.y + tag.h / 2 + 1, tf, PAPER, 'center');
  }
  ctx.restore();
}

// ---- the end --------------------------------------------------------------------------------------

function drawEnding(ctx, view, game, s, p) {
  const W = view.rect.w, H = view.rect.h;
  const word = game.winner === null || game.winner === undefined ? HUD_WORDS.draw : game.winner === p.team ? HUD_WORDS.win : HUD_WORDS.lose;
  const f = font(64, s, { bold: true });
  const w = Math.min(W - 20 * s, widthOf(ctx, word, f) + 80 * s);
  const h = 104 * s;
  const r = { x: (W - w) / 2, y: (H - h) / 2, w, h };
  panel(ctx, r, s, { fill: 'rgba(52,50,49,0.94)', border: game.winner === p.team ? LIME : PAPER, lw: 4 });
  text(ctx, word, W / 2, H / 2 + 3 * s, f, PAPER, 'center');
}

// ---- the cursor, last of all ---------------------------------------------------------------------

function drawCursor(ctx, view, game, L, s, p, time) {
  const c = view.cursor;
  if (!c || !Number.isFinite(c.sx) || !Number.isFinite(c.sy)) return;
  const col = PLAYER_COLORS[p.color] || PLAYER_COLORS[0];
  const S = Math.max(26, 32 * s);
  const x = c.sx, y = c.sy;
  const lw = Math.max(2, 3 * s);
  const onHud = !!view.hoverHud || game.phase !== 'fight' || !p.alive;
  const armed = !onHud && view.armed;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (!onHud && view.aiming) {
    // A target: two rings and four ticks.
    ring(ctx, x, y, S * 0.55, col, lw);
    ring(ctx, x, y, S * 0.16, col, lw);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * S * 0.3, y + Math.sin(a) * S * 0.3);
      ctx.lineTo(x + Math.cos(a) * S * 0.78, y + Math.sin(a) * S * 0.78);
      ctx.lineWidth = lw * 2.4;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.lineWidth = lw;
      ctx.strokeStyle = col.main;
      ctx.stroke();
    }
    drawCrest(ctx, p.faction, x + S * 0.75, y + S * 0.75, S * 0.7);
  } else if (armed && armed.kind === 'building') {
    // A ring where the building will go, with its picture riding along.
    const pulse = 1 + 0.06 * Math.sin(time * 6);
    ring(ctx, x, y, S * 0.62 * pulse, col, lw);
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * S * 0.62 * pulse, y + Math.sin(a) * S * 0.62 * pulse, lw * 1.1, 0, Math.PI * 2);
      ctx.fillStyle = PAPER;
      ctx.fill();
    }
    rider(ctx, p, armed.key, x + S * 0.7, y + S * 0.62, S * 0.95, col, s);
  } else {
    arrow(ctx, x, y, S, col, lw);
    if (armed && armed.kind === 'unit') {
      rider(ctx, p, armed.key, x + S * 0.95, y + S * 0.95, S * 0.9, col, s);
      // A little plus: this one is joining a party.
      const px2 = x + S * 1.35, py2 = y + S * 0.5;
      ctx.beginPath();
      ctx.arc(px2, py2, S * 0.2, 0, Math.PI * 2);
      ctx.fillStyle = LIME;
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, 2 * s);
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px2 - S * 0.1, py2); ctx.lineTo(px2 + S * 0.1, py2);
      ctx.moveTo(px2, py2 - S * 0.1); ctx.lineTo(px2, py2 + S * 0.1);
      ctx.stroke();
    } else if (!onHud && view.party !== null && view.party !== undefined) {
      // The picked party's pennant, carried on the cursor's tail.
      partyFlag(ctx, view.party, x + S * 0.52, y + S * 0.98, S * 0.95, s);
    }
  }
  ctx.restore();
}

function ring(ctx, x, y, r, col, lw) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.lineWidth = lw * 2.6;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.lineWidth = lw * 1.2;
  ctx.strokeStyle = col.main;
  ctx.stroke();
}

// A chunky arrow, tip at x, y, in the player's color with a dark edge.
function arrow(ctx, x, y, S, col, lw) {
  const pts = [[0, 0], [0, 0.82], [0.21, 0.63], [0.36, 0.95], [0.5, 0.88], [0.36, 0.57], [0.63, 0.57]];
  ctx.beginPath();
  pts.forEach(([px2, py2], i) => (i ? ctx.lineTo(x + px2 * S, y + py2 * S) : ctx.moveTo(x + px2 * S, y + py2 * S)));
  ctx.closePath();
  ctx.fillStyle = col.main;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  // One highlight along the left edge, as the art guide asks.
  ctx.beginPath();
  ctx.moveTo(x + 0.09 * S, y + 0.2 * S);
  ctx.lineTo(x + 0.09 * S, y + 0.58 * S);
  ctx.lineWidth = Math.max(1.5, lw * 0.7);
  ctx.strokeStyle = col.light;
  ctx.stroke();
}

// A small portrait on a dark disc, riding beside the cursor.
function rider(ctx, p, key, x, y, size, col, s) {
  ctx.beginPath();
  ctx.arc(x, y, size * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(52,50,49,0.9)';
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, 2.5 * s);
  ctx.strokeStyle = col.main;
  ctx.stroke();
  drawIcon(ctx, p.faction, key, p.color, x, y, size * 0.78);
}
