// The heads-up display: everything drawn over the world in one player's window. A thin band in the
// player's color along the top edge, money, the round and the keeps, the minimap, the panel of
// cards, the war parties, the action, the hint line, the pickers' banners, toasts, the upgrade
// cards between rounds, and the player's own cursor, last. A spectator's window (nobody playing)
// gets the round, the keeps, the minimap, the song, and "Just watching", with how to stop.
// While the fog is up (a terrain effect), a word after the clock says so. On a dungeon's door, the
// cursor carries a little door (locked while the dungeon is shut), and a party with units in a
// dungeon says so on its badge.
//
//   import { createHud } from './ui/hud.js';
//   const hud = createHud();
//   hud.draw(ctx, view, game, time, { minimap, views, audio, deviceKind });   // the last argument is optional
//   hud.layout(view, game)   // where the clickable things are, in px relative to view.rect (SPEC2 C.3)
//
// ctx is in CSS pixels. Everything is scaled by one number taken from the window's size, so the same
// layout works from a 640 x 360 quarter of a small screen up to a whole 1920 x 1080 one. The design
// is drawn for a 960 x 540 window; text is never under 10 px, and never under 13 px at 960 wide.
// A short window (isCompact) gets a compact layout: one row at the top, one strip at the bottom,
// with the building cards on a row over the unit cards where they will not all fit in one.
// A narrow one (isNarrow: two players side by side on a 720p screen) gets the compact layout too,
// with the party badges on a row of their own over the cards, so it can all be drawn bigger. So
// does a compact window too small across for the cards beside the badges (a quarter of a small screen).
// A full layout puts the buildings over the units, and wraps the units on to a third row where
// the panel would meet the dock. Cards never get smaller to fit: they take another row.
// The dock: three party badges, the action, and the super's badge, once its card is taken. The
// cards keep clear of the super's place from the start, so they never move when it comes.
//
// Beyond SPEC2 C.3, layout() also gives: super (the super's badge, or null while its card is not
// taken); compact (true or false); narrow (true or false); stacked (true when the dock sits on a
// row of its own over the cards: a narrow window, or a compact one too small for them side by side); clear,
// the band of world between the HUD's top and bottom, { x, y, w, h } (the controller frames home
// and roads in it); news, where the news toasts hang right now ({ x, y, w, h, n }, or null when
// none show); banner, where a picker's banner hangs; upgradesOverMinimap (true when the cards
// between rounds reach under the minimap, which then is not drawn till the fight); and dock, top,
// money, hint, info, and blocks (where RT does nothing).
//
// The look is the menus' look, for the in-game parts: flat off-black panels, off-white text and
// thick plain borders, and lime for whatever is picked. No gradients, no shadows on panels.

import { FACTIONS, PARTIES, PLAYER_COLORS, RULES, UPGRADES } from '../sim/config.js';
import { drawIcon, drawCurrency, drawCrest } from '../gfx/sprites.js';
import { drawGlyph, glyphWidth } from './glyphs.js';
import { hintFor, cardList, colorName, partyLabel, PARTY_BUTTONS } from './controller.js';
import { refusal } from '../words.js';

// What share of the idle money an exile still gets (the rules say).
const EXILE_SHARE = RULES && Number.isFinite(RULES.exileIncome) ? RULES.exileIncome : 0.6;

export const SERIF = 'Georgia, "Iowan Old Style", "Palatino Linotype", "Times New Roman", serif';
const INK = '#343231';
const PANEL = 'rgba(52,50,49,0.86)';
const PAPER = '#faf9f6';
const LIME = '#32cd32';
const MUTED = '#c9c3b8';
const SHORT = '#ff9c8f';     // a cost you cannot pay yet
const OUTLINE = '#1d1b1a';
const CARD = '#4a4644';
const GOLD = '#e3b23c';      // the super, ready
// The parties' colors, lightened, for words on a dark panel.
const PARTY_TEXT = ['#ff9488', '#ffd95e', '#8fc3ff'];

// The HUD's own words. Short and plain, in the copy style. (The rest come from src/words.js.)
export const HUD_WORDS = {
  round: (n, of) => `Round ${n} of ${of}`,
  roundShort: (n, of) => `${n} of ${of}`,
  perSecond: (n) => `+${n} a second`,
  room: 'room',
  couch: 'On the couch',
  slower: (share) => `money -${Math.round((1 - share) * 100)}%`,
  fresh: 'New',
  always: 'Always:',
  comesBack: (n) => `Comes back ${n} seconds after you use it.`,
  // 'delving': some of the party are in a dungeon. It fits a compact badge, as Marching does.
  states: { home: 'At home', marching: 'Marching', holding: 'Holding', delving: 'Exploring' },
  // By the clock, while the fog (a terrain effect) is up: shooters cannot see far.
  foggy: 'Foggy',
  home: (n) => `${n} home`,
  out: (n) => `${n} out`,
  ready: 'Ready',
  roadQuestion: (p) => `Party ${p}: which road?`,
  barracksQuestion: (name) => `${name}: which road?`,
  to: 'to',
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
  watching: 'Just watching.',
  or: 'or',
  toStop: 'to stop.',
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

// The size the full layout would be drawn at: the 960 x 540 design, fit inside the window.
const fitScale = (rect) => clamp(Math.min(finite(rect && rect.w, 960) / 960, finite(rect && rect.h, 540) / 540), 0.62, 1.25);

// A window much taller than it is wide, so narrow that the full layout would shrink to fit across
// it and its words would sit at the floor: two players side by side on a 720p screen (638 x 720).
// It has height to spare, so it gets the compact layout with the party badges on their own row,
// sized to its width (about 700 design px across), not to the 960 of the full one.
export function isNarrow(rect) {
  const w = finite(rect && rect.w, 960), h = finite(rect && rect.h, 540);
  return h >= w * 0.9 && fitScale(rect) < 0.75;
}

// One number for the whole HUD, from the window's size.
export function hudScale(rect) {
  if (isNarrow(rect)) return clamp(Math.min(finite(rect.w, 960) / 700, finite(rect.h, 540) / 540), 0.62, 1.25);
  return fitScale(rect);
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

// A window is compact when the full layout's two bands (268 design px between them) would take
// more than about a third of its height: every window of a three or four player game, and a whole
// laptop-sized screen. Compact puts the money, the round, and the keeps on one short row at the top,
// and every card, the parties, and the action on one strip at the bottom, so the world gets the middle.
export function isCompact(rect) {
  return isNarrow(rect) || 268 * fitScale(rect) > 0.32 * finite(rect && rect.h, 540);
}

// The cards in rows: [[card, ...], ...]. With oneRow, all of them in one row if that fits in room
// (px, the panel's pads included), the kinds a little apart. Otherwise each kind starts a row of
// its own, and a kind too long for room goes on in the next row: six buildings over ten units, or
// over seven units and the other three.
function cardRows(list, { room, cw, gap, pad, group, oneRow }) {
  const kinds = [];
  for (const c of list) if (!kinds.includes(c.kind)) kinds.push(c.kind);
  const n = list.length;
  if (oneRow && n && pad * 2 + n * cw + (n - 1) * gap + (kinds.length - 1) * group <= room + 0.01) return [list];
  const most = Math.max(1, Math.floor((room - pad * 2 + gap) / (cw + gap) + 1e-6));
  const rows = [];
  for (const k of kinds) {
    const of = list.filter((c) => c.kind === k);
    for (let i = 0; i < of.length; i += most) rows.push(of.slice(i, i + most));
  }
  return rows.length ? rows : [[]];
}

// Lays rows of cards into out, in a panel with its left edge at x and its bottom at bottom.
// Gives the panel.
function placeCards(out, rows, { x, bottom, cw, ch, gap, pad, group, rowGap }) {
  let widest = cw;
  for (const row of rows) {
    let w = 0, last = null;
    for (const c of row) { if (last && last !== c.kind) w += group; w += cw + gap; last = c.kind; }
    widest = Math.max(widest, w - gap);
  }
  const h = pad * 2 + rows.length * ch + (rows.length - 1) * rowGap;
  const panel = { x, y: bottom - h, w: widest + pad * 2, h };
  rows.forEach((row, r) => {
    let cx = x + pad, last = null;
    for (const c of row) {
      if (last && last !== c.kind) cx += group;
      out.push({ ...c, x: cx, y: panel.y + pad + r * (ch + rowGap), w: cw, h: ch });
      cx += cw + gap;
      last = c.kind;
    }
  });
  return panel;
}

function layoutFor(view, game) {
  const W = view.rect.w, H = view.rect.h;
  const s = hudScale(view.rect);
  const m = 10 * s;
  const map = game.map;
  const spectator = view.player === null || view.player === undefined || !game.players[view.player];
  const compact = !spectator && isCompact(view.rect);
  const narrow = compact && isNarrow(view.rect);

  // The minimap: top right, the map's own shape.
  const k = Math.min((176 * s) / map.width, (150 * s) / map.height);
  const minimap = { x: W - m - map.width * k, y: m, w: map.width * k, h: map.height * k };

  // The top bar: the round, the clock, and every keep. It sits in the middle if it can, and
  // always between the money and the minimap; with many keeps in a small window, the bars shrink.
  // A compact one fills the room between the money and the minimap, all on one line (drawTop
  // works out the keeps' width there, once it can measure the words).
  const groups = keepOrder(view, game);
  const nKeeps = groups.reduce((n, g) => n + g.length, 0);
  let top, money = null;
  if (compact) {
    money = { x: m, y: m, w: 176 * s, h: 40 * s };
    const tx = money.x + money.w + 6 * s;
    top = { x: tx, y: m, w: minimap.x - 6 * s - tx, h: 40 * s, keepW: 0, teamGap: 10 * s, compact: true };
  } else {
    const teamGap = 16 * s;
    const roomL = spectator ? m : m + 218 * s + 8 * s, roomR = minimap.x - 8 * s;
    const keepW = Math.min(78 * s, (roomR - roomL - 20 * s - (groups.length - 1) * teamGap) / Math.max(1, nKeeps));
    // On a map with fog, there is room from the start for the word that says so after the clock.
    const least = (map.effect === 'fog' ? 262 : 210) * s;
    const topW = Math.min(roomR - roomL, Math.max(least, nKeeps * keepW + (groups.length - 1) * teamGap + 20 * s));
    top = { x: clamp((W - topW) / 2, roomL, roomR - topW), y: m, w: topW, h: 64 * s, keepW, teamGap };
    if (!spectator) money = { x: m, y: m, w: 218 * s, h: 64 * s };
  }

  const hintH = (compact ? 30 : 32) * s;
  const hint = { x: m, y: H - m - hintH, w: W - 2 * m, h: hintH };
  const out = {
    scale: s, compact, narrow, stacked: false, cards: [], parties: [], action: null, super: null, minimap, upgrades: [], upgradesOverMinimap: false, panel: null, dock: null,
    top, money, hint, info: null, blocks: [minimap, top], clear: null, banner: null, news: null,
  };
  if (spectator) {
    out.hint = null;
    return out;
  }

  const list = cardList(game, view.player);
  const me = game.players[view.player];
  const hasSuper = !!(me && me.super && me.super.unlocked);
  let panel, dock;
  if (compact) {
    // One strip at the bottom: the cards (buildings, a little gap, then units) and the dock beside
    // them. Where one row of cards will not fit beside the dock, the buildings go on a row over the
    // units. A narrow window has no room for the dock beside the cards, so it sits on a row above.
    const sh = 66 * s;
    const cw = 42 * s, ch = 56 * s, gap = 3 * s, pad = 5 * s, group = 4 * s, rowGap = 4 * s;
    const bw = 84 * s, sw = 100 * s, dg = 4 * s;
    // The cards keep clear of the super's badge from the first second, so they stay put when it comes.
    // Where they would take more than two rows beside the dock (a quarter of a screen under about
    // 940 px across), the dock goes on a row of its own above them, as in a narrow window: a tower
    // of cards would cover the money and the top bar.
    let stacked = narrow;
    const opts = { cw, gap, pad, group, oneRow: true };
    let rows = cardRows(list, { ...opts, room: narrow ? W - 2 * m : W - 2 * m - (bw * 4 + sw + dg * 4) - 6 * s });
    if (!narrow && rows.length > 2) { stacked = true; rows = cardRows(list, { ...opts, room: W - 2 * m }); }
    out.stacked = stacked;
    panel = placeCards(out.cards, rows, { x: m, bottom: hint.y - 5 * s, cw, ch, gap, pad, group, rowGap });
    const dw = bw * 4 + dg * 3 + (hasSuper ? dg + sw : 0);
    const dy = stacked ? panel.y - 4 * s - sh : hint.y - 5 * s - sh;
    dock = { x: W - m - dw, y: dy, w: dw, h: sh };
    out.parties = [0, 1, 2].map((party) => ({ party, x: dock.x + party * (bw + dg), y: dy, w: bw, h: sh }));
    out.action = { x: dock.x + 3 * (bw + dg), y: dy, w: bw, h: sh };
    if (hasSuper) out.super = { x: out.action.x + bw + dg, y: dy, w: sw, h: sh };
    const shelf = Math.min(panel.y, dy);
    out.info = { x: panel.x, y: shelf - 4 * s - 70 * s, w: panel.w, h: 70 * s };
    out.clear = { x: 0, y: m + 44 * s, w: W, h: shelf - 4 * s - (m + 44 * s) };
  } else {
    // The panel: the building row over the unit row. Where that is too wide to sit beside the
    // dock, a row wraps on to the next, so the units take two rows.
    const cw = 50 * s, ch = 62 * s, gap = 4 * s, pad = 8 * s, rowGap = 6 * s;
    const bw = 102 * s, bh = 118 * s, aw = 112 * s, sw = 96 * s, dg = 6 * s;
    const room = W - 2 * m - (bw * 3 + aw + sw + dg * 4) - 8 * s;
    const rows = cardRows(list, { room, cw, gap, pad, group: 0, oneRow: false });
    panel = placeCards(out.cards, rows, { x: m, bottom: hint.y - 6 * s, cw, ch, gap, pad, group: 0, rowGap });

    // The dock: three party badges, the action button, and the super's badge once its card is taken.
    dock = { x: 0, y: hint.y - 6 * s - bh, w: bw * 3 + aw + dg * 3 + (hasSuper ? dg + sw : 0), h: bh };
    dock.x = W - m - dock.w;
    out.parties = [0, 1, 2].map((party) => ({ party, x: dock.x + party * (bw + dg), y: dock.y, w: bw, h: bh }));
    out.action = { x: dock.x + 3 * (bw + dg), y: dock.y, w: aw, h: bh };
    if (hasSuper) out.super = { x: out.action.x + aw + dg, y: dock.y, w: sw, h: bh };

    // The info box sits on top of the panel when there is a card to tell about.
    out.info = { x: panel.x, y: panel.y - 6 * s - 78 * s, w: panel.w, h: 78 * s };
    const cy = top.y + top.h + 8 * s;
    out.clear = { x: 0, y: cy, w: W, h: Math.min(panel.y, dock.y) - 8 * s - cy };
  }
  out.panel = panel;
  out.dock = dock;
  // Where a picker's banner hangs (its width depends on its words).
  out.banner = { x: 0, y: top.y + top.h + 8 * s, w: W, h: 60 * s };

  // The upgrade cards, between rounds: three in a row in the middle. A narrow window's are narrow,
  // so their words take more lines; it has height to spare, so they are taller.
  const uw = Math.min(250 * s, (W - 4 * m) / 3 - 16 * s), uh = Math.min((narrow ? 340 : 286) * s, H - top.y - top.h - hintH - 110 * s);
  const ug = 20 * s;
  const ux = (W - (uw * 3 + ug * 2)) / 2;
  const areaTop = top.y + top.h + 8 * s, areaBottom = hint.y - 8 * s;
  const block = 40 * s + uh + 34 * s;
  let uy = areaTop + Math.max(0, (areaBottom - areaTop - block) / 2) + 40 * s;
  // In a window of about 1280 x 720 or less, the third card reaches under the minimap: the row goes
  // down below it, as far as there is room over the hint line. Where there is not room enough (a
  // quarter of a small screen), the minimap waits out the pick (drawAll): nothing moves till then.
  const below = minimap.y + minimap.h + 8 * s;
  if (ux + uw * 3 + ug * 2 > minimap.x - 4 * s && uy < below) uy = Math.max(uy, Math.min(below, areaBottom - uh - 34 * s));
  out.upgrades = [0, 1, 2].map((index) => ({ index, x: ux + index * (uw + ug), y: uy, w: uw, h: uh }));
  out.upgradesOverMinimap = out.upgrades.some((r) => r.x < minimap.x + minimap.w && minimap.x < r.x + r.w && r.y < minimap.y + minimap.h && minimap.y < r.y + r.h);

  out.blocks = [panel, dock, minimap, top, money];
  out.news = newsColumn(view, game, out);
  return out;
}

// Where the news toasts hang (drawToasts): a column under the money box, below the couch tag if
// there is one, one row a toast, at most two in a compact window and three in a full one. Only in
// a fight, and not while a picker is open: its banner has the reader's attention then, and between
// rounds the upgrade cards do. null when none show.
function newsColumn(view, game, L) {
  if (!L.money || !L.minimap || !L.hint || game.phase !== 'fight' || view.picker) return null;
  const n = Math.min(L.compact ? 2 : 3, (view.toasts || []).filter((t) => t && t.kind !== 'no').length);
  if (!n) return null;
  const s = L.scale, row = 24 * s, gap = 4 * s;
  const p = game.players[view.player];
  const x = L.money.x, y = L.money.y + L.money.h + 4 * s + (p && p.exiled ? 30 * s : 0);
  return { x, y, w: Math.max(1, L.minimap.x - 8 * s - x), h: n * row + (n - 1) * gap, n, row, gap };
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
  // One line: all of it, cut short with '...', not the words that fit with nothing to say more.
  if (maxLines <= 1) return words.length ? [fit(ctx, words.join(' '), maxW, f)] : [];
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
      text(ctx, `-${Math.round(UPGRADES.b_bulk.amount * 100)}%`, cx - S * 0.1, cy + S * 0.05, `bold ${Math.round(S * 0.18)}px ${SERIF}`, OUTLINE, 'center');
      break;
    case 'b_income': case 'b_loot':
      drawCurrency(ctx, faction, cx - S * 0.14, cy + S * 0.1, S * 0.5);
      drawCurrency(ctx, faction, cx + S * 0.16, cy + S * 0.14, S * 0.46);
      drawCurrency(ctx, faction, cx, cy - S * 0.14, S * 0.5);
      break;
    case 'u_super': // the faction's crest, with a gold star over its shoulder
      drawCrest(ctx, faction, cx - S * 0.06, cy + S * 0.04, S * 0.8);
      star(ctx, cx + S * 0.3, cy - S * 0.28, S * 0.2, GOLD, Math.max(1, S / 60));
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
  if (t.hex) return t.hex.frogChance > 0 ? 'Casts from afar. Sometimes makes a frog.' : 'Casts from afar.';
  // What the newest factions' specials do that their numbers do not show.
  if (t.net) return 'Its net holds them still.';
  if (t.litter) return 'Little ones hop out.';
  if (t.mendAura) return 'Mends friends near it.';
  if (t.packAura) return 'Your units near it hit harder.';
  if (t.sneaky) return 'Unnoticed till it bites.';
  if (t.reborn) return 'Comes back once.';
  if (t.flies) return 'Flies over walls.';
  if (t.ignite) return 'Sets things on fire.';
  if (def.base === 'veteran') return 'Tough, and hits hard.';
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
  const base = opts.deviceKind || view.deviceKind || (typeof view.device === 'string' && view.device.startsWith('pad') ? 'pad' : 'kbm');
  // A PlayStation or Switch pad gets its own button pictures.
  const kind = base === 'pad' && (view.padStyle === 'ps' || view.padStyle === 'switch') ? view.padStyle : base;
  ctx.lineJoin = 'round';

  if (!p) {
    drawTop(ctx, view, game, L, s);
    drawMinimap(ctx, view, game, L, s, opts, time);
    const songW = opts.audio && typeof opts.audio.nowPlaying === 'function' ? drawSong(ctx, view, L, s, opts.audio) : 0;
    if (game.phase !== 'over') drawWatching(ctx, view, L, s, songW);
    return;
  }

  const phase = game.phase;
  if (phase === 'intermission') drawSheet(ctx, view, game, L, s, p);
  // A thin band in the player's color along the window's top edge, so on a split screen each
  // child can tell at a glance which window is theirs.
  const own = PLAYER_COLORS[p.color] || PLAYER_COLORS[0];
  ctx.fillStyle = own.main;
  ctx.fillRect(0, 0, view.rect.w, Math.max(3, 5 * s));
  drawTop(ctx, view, game, L, s);
  drawMoney(ctx, view, game, L, s, p);
  // Between rounds the cards come first: where they reach under the minimap, it waits.
  if (!(phase === 'intermission' && p.alive && L.upgradesOverMinimap)) drawMinimap(ctx, view, game, L, s, opts, time);
  if (phase === 'fight' && p.alive) {
    drawInfo(ctx, view, game, L, s, p);
    drawPanel(ctx, view, game, L, s, p);
    drawDock(ctx, view, game, L, s, p, kind);
    drawBanner(ctx, view, game, L, s, p, kind);
  }
  if (phase !== 'over') drawHint(ctx, view, game, L, s, kind);
  if (phase === 'fight') drawToasts(ctx, view, game, L, s);
  if (phase === 'over') drawEnding(ctx, view, game, s, p);
  // Between rounds a gamepad picks with left and right, and its cursor (left wherever the fight
  // left it) would only sit on a card's name. A mouse that has moved still points and clicks.
  if (phase === 'fight' || (kind === 'kbm' && view.pointing)) drawCursor(ctx, view, game, L, s, p, time);
}

// ---- top left: money and room -------------------------------------------------------------------

function drawMoney(ctx, view, game, L, s, p) {
  const r = L.money;
  const f = FACTIONS[p.faction];
  panel(ctx, r, s);
  const pad = 10 * s;
  const amount = String(Math.floor(finite(p.gold)));
  const room = `${p.pop} / ${p.popCap}`;
  const full = p.pop >= p.popCap;
  if (L.compact) {
    // One line: the coin, the amount, and the room for units. The money's name and the rate go.
    const coin = 24 * s, y = r.y + r.h / 2;
    drawCurrency(ctx, p.faction, r.x + 8 * s + coin / 2, y, coin);
    text(ctx, amount, r.x + 38 * s, y + 1, font(20, s, { bold: true }));
    const rf = font(14, s, { bold: true });
    const rw = widthOf(ctx, room, rf);
    text(ctx, room, r.x + r.w - 8 * s, y + 1, rf, full ? SHORT : PAPER, 'right');
    person(ctx, r.x + r.w - 8 * s - rw - 8 * s, y, 13 * s, full ? SHORT : PAPER);
  } else {
    const coin = 30 * s;
    drawCurrency(ctx, p.faction, r.x + pad + coin / 2, r.y + 21 * s, coin);
    const big = font(23, s, { bold: true });
    text(ctx, amount, r.x + pad + coin + 6 * s, r.y + 22 * s, big);
    const aw = widthOf(ctx, amount, big);
    text(ctx, fit(ctx, f.currency.name, r.w - pad * 2 - coin - aw - 12 * s, font(15, s)), r.x + pad + coin + 12 * s + aw, r.y + 23 * s, font(15, s), MUTED);
    const y2 = r.y + 48 * s;
    text(ctx, HUD_WORDS.perSecond(round1(finite(p.income))), r.x + pad, y2, font(15, s), PAPER);
    // Room for units: "12 / 30", with a little somebody.
    const rf = font(15, s, { bold: true });
    const rw = widthOf(ctx, room, rf);
    text(ctx, room, r.x + r.w - pad, y2, rf, full ? SHORT : PAPER, 'right');
    person(ctx, r.x + r.w - pad - rw - 10 * s, y2, 16 * s, full ? SHORT : PAPER);
  }
  if (p.exiled) {
    // A little tag hangs under the money: they are sleeping on a friend's couch, and the money
    // comes slower there, so the tag says by how much.
    const tf = font(15, s, { bold: true });
    const words = `${HUD_WORDS.couch}, ${HUD_WORDS.slower(EXILE_SHARE)}`;
    const tw = widthOf(ctx, words, tf) + 40 * s;
    const tag = { x: r.x, y: r.y + r.h + 4 * s, w: tw, h: 26 * s };
    panel(ctx, tag, s, { fill: '#7a4a2e', border: PAPER, lw: 2 });
    couch(ctx, tag.x + 16 * s, tag.y + tag.h / 2, 20 * s);
    text(ctx, words, tag.x + 30 * s, tag.y + tag.h / 2 + 1, tf);
  }
}

// ---- top middle: the round, the clock, and every keep -------------------------------------------

function drawTop(ctx, view, game, L, s) {
  const r = L.top;
  panel(ctx, r, s);
  const phase = game.phase;
  const n0 = Math.min(game.round, game.rounds);
  const round = HUD_WORDS.round(n0, game.rounds);
  const t = phase === 'intermission' ? clock(game.pickTimeLeft) : phase === 'over' ? HUD_WORDS.over : clock(game.roundTimeLeft);
  const low = phase === 'fight' && game.roundTimeLeft <= 15;
  // A small word after the clock while the fog is up.
  const fog = phase === 'fight' && finite(game.fog) > 0 ? HUD_WORDS.foggy : '';
  if (r.compact) {
    // One line: the round, the clock (and the fog), then the keeps in whatever room is left.
    const f = font(15, s, { bold: true });
    const ff = font(14, s, { italic: true });
    const pad = 8 * s, y = r.y + r.h / 2;
    const groups = keepOrder(view, game);
    const n = groups.reduce((k, g) => k + g.length, 0);
    const clockW = widthOf(ctx, t, f);
    const tw = clockW + (fog ? 6 * s + widthOf(ctx, fog, ff) : 0);
    const room = (w) => (r.w - pad * 2 - w - 6 * s - tw - 10 * s - (groups.length - 1) * r.teamGap) / Math.max(1, n);
    let words = round;
    let keepW = Math.min(64 * s, room(widthOf(ctx, words, f)));
    // Short of room, the round loses its word, so the keep bars stay big enough to read: keep
    // health decides a game that runs out of rounds.
    if (keepW < 48 * s) { words = HUD_WORDS.roundShort(n0, game.rounds); keepW = Math.min(64 * s, room(widthOf(ctx, words, f))); }
    const rw = widthOf(ctx, words, f);
    text(ctx, words, r.x + pad, y + 1, f);
    text(ctx, t, r.x + pad + rw + 6 * s, y + 1, f, low ? LIME : MUTED);
    if (fog) text(ctx, fog, r.x + pad + rw + 12 * s + clockW, y + 1, ff, PAPER);
    let x = r.x + pad + rw + 6 * s + tw + 10 * s;
    groups.forEach((group, gi) => {
      if (gi > 0) {
        ctx.fillStyle = MUTED;
        ctx.fillRect(x + r.teamGap / 2 - 1 * s, y - 8 * s, 2 * s, 16 * s);
        x += r.teamGap;
      }
      for (const q of group) {
        drawKeepBar(ctx, game, q, x, y, keepW, s, q.id === view.player, { crest: 18 * s, bh: 8 * s, inGap: 3 * s, outGap: 5 * s });
        x += keepW;
      }
    });
    return;
  }
  const f = font(17, s, { bold: true });
  const ff = font(15, s, { italic: true });
  const gap = 14 * s;
  const w1 = widthOf(ctx, round, f), w2 = widthOf(ctx, t, f), w3 = fog ? 8 * s + widthOf(ctx, fog, ff) : 0;
  const x0 = r.x + (r.w - w1 - gap - w2 - w3) / 2;
  text(ctx, round, x0, r.y + 18 * s, f);
  text(ctx, t, x0 + w1 + gap, r.y + 18 * s, f, low ? LIME : MUTED);
  if (fog) text(ctx, fog, x0 + w1 + gap + w2 + 8 * s, r.y + 18 * s, ff, PAPER);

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

function drawKeepBar(ctx, game, q, x, y, w, s, mine, { crest = 22 * s, bh = 10 * s, inGap = 6 * s, outGap = 8 * s } = {}) {
  const keep = game.slotKeeps ? game.slotKeeps[q.slot] : game.buildingById(q.keep);
  const col = PLAYER_COLORS[q.color] || PLAYER_COLORS[0];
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
  const bx = x + crest + inGap, bw = Math.max(6 * s, w - crest - inGap - outGap);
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
    if (q.exiled && q.alive) couch(ctx, bx + bw / 2, y, Math.min(24 * s, bw));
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

// Gives back how far right it reached, so the line beside it can keep clear.
function drawSong(ctx, view, L, s, audio) {
  let title = '';
  try { const np = audio.nowPlaying(); title = np && np.title; } catch { title = ''; }
  if (!title) return 0;
  const f = font(15, s, { italic: true });
  const str = HUD_WORDS.nowPlaying(title);
  const w = Math.min(view.rect.w - 20 * s, widthOf(ctx, str, f) + 20 * s);
  const r = { x: 10 * s, y: view.rect.h - 10 * s - 28 * s, w, h: 28 * s };
  panel(ctx, r, s, { lw: 2 });
  text(ctx, fit(ctx, str, w - 20 * s, f), r.x + 10 * s, r.y + r.h / 2 + 1, f);
  return r.x + r.w;
}

// Nobody is playing: say so, and how to stop. Any device may pause a bots-only game, so it shows
// both the keyboard's key and the gamepad's button. Bottom right, clear of the song.
function drawWatching(ctx, view, L, s, leftEdge = 0) {
  // The Start button's word is small in its pill, so the pictures are a size up here.
  const f = font(15, s, { bold: true }), g = Math.max(19, 32 * s), gap = 6 * s, pad = 10 * s, h = 36 * s;
  const lead = HUD_WORDS.watching, or = HUD_WORDS.or, tail = HUD_WORDS.toStop;
  const kw = glyphWidth('kbm', 'start', g), pw = glyphWidth('pad', 'start', g);
  const w = pad * 2 + widthOf(ctx, lead, f) + gap + kw + gap + widthOf(ctx, or, f) + gap + pw + gap + widthOf(ctx, tail, f);
  const x = view.rect.w - 10 * s - w;
  if (x < leftEdge + 8 * s) return;   // too narrow to sit beside the song; the song matters less
  const r = { x, y: view.rect.h - 10 * s - h, w, h };
  panel(ctx, r, s, { lw: 2 });
  const y = r.y + r.h / 2;
  let cx = r.x + pad;
  text(ctx, lead, cx, y + 1, f); cx += widthOf(ctx, lead, f) + gap;
  cx += drawGlyph(ctx, 'kbm', 'start', cx, y, g) + gap;
  text(ctx, or, cx, y + 1, f, MUTED); cx += widthOf(ctx, or, f) + gap;
  cx += drawGlyph(ctx, 'pad', 'start', cx, y, g) + gap;
  text(ctx, tail, cx, y + 1, f);
}

// ---- lower left: the panel of cards -------------------------------------------------------------

function cardUnder(view) {
  const h = view.hoverHud;
  return h && h.type === 'card' ? h : null;
}

// How many of a building a player has standing. A wall counts once, however many gates it has.
function ownedCount(game, p, key) {
  if (key === 'wall') return (game.walls || []).filter((w) => w && !w.dead && w.owner === p.id).length;
  return p.owned ? p.owned[key] || 0 : 0;
}

function drawPanel(ctx, view, game, L, s, p) {
  panel(ctx, L.panel, s);
  const hov = cardUnder(view);
  for (const c of L.cards) {
    const armed = view.armed && view.armed.kind === c.kind && view.armed.key === c.key;
    const over = hov && hov.kind === c.kind && hov.key === c.key;
    const cost = game.costOf(p.id, c.key);
    const short = !c.locked && !(p.gold + 1e-9 >= cost);
    const tight = L.compact;
    const lift = armed && !tight ? 3 * s : 0;
    const x = c.x, y = c.y - lift, w = c.w, h = c.h;
    rrect(ctx, x, y, w, h, (tight ? 4 : 5) * s);
    ctx.fillStyle = armed ? '#5b5753' : CARD;
    ctx.fill();
    // The portrait, in our color. Faint when locked. Only a little dimmer when we cannot pay yet,
    // so it can still be told apart; the cost in red already says "not yet".
    ctx.save();
    if (c.locked) ctx.globalAlpha *= 0.3;
    else if (short) ctx.globalAlpha *= 0.8;
    if (tight) drawIcon(ctx, p.faction, c.key, p.color, x + w / 2, y + 19 * s, 34 * s);
    else drawIcon(ctx, p.faction, c.key, p.color, x + w / 2, y + h * 0.37, Math.min(w, h * 0.66) * 0.86);
    ctx.restore();
    if (c.locked) padlock(ctx, x + w / 2, y + (tight ? 17 * s : h * 0.34), w * 0.5, s);
    // The cost, on a strip along the bottom. A compact card has no room for the coin.
    const sh = (tight ? 15 : 19) * s;
    const inset = (tight ? 1.5 : 2) * s;
    ctx.fillStyle = 'rgba(29,27,26,0.75)';
    ctx.fillRect(x + inset, y + h - sh - inset, w - inset * 2, sh);
    if (!c.locked && Number.isFinite(cost)) {
      const cf = font(15, s, { bold: true });
      const label = String(cost);
      if (tight) text(ctx, label, x + w / 2, y + h - inset - sh / 2 + 1, cf, short ? SHORT : PAPER, 'center');
      else {
        const tw = widthOf(ctx, label, cf);
        const coin = 13 * s;
        const total = coin + 2 * s + tw;
        const x0 = x + (w - total) / 2;
        drawCurrency(ctx, p.faction, x0 + coin / 2, y + h - sh / 2 - 2 * s, coin);
        text(ctx, label, x0 + coin + 2 * s, y + h - sh / 2 - 1 * s, cf, short ? SHORT : PAPER);
      }
    }
    // A card unlocked between rounds wears a little lime tag for the round.
    if (view.fresh && view.fresh.kind === c.kind && view.fresh.key === c.key && !c.locked) {
      const tf = font(13, s, { bold: true });
      const tw = widthOf(ctx, HUD_WORDS.fresh, tf) + 8 * s, th = 15 * s;
      const tag = { x: x + (w - tw) / 2, y: y - th * 0.55, w: tw, h: th };
      rrect(ctx, tag.x, tag.y, tag.w, tag.h, 4 * s);
      ctx.fillStyle = LIME;
      ctx.fill();
      ctx.lineWidth = Math.max(1, 1.5 * s);
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      text(ctx, HUD_WORDS.fresh, tag.x + tag.w / 2, tag.y + tag.h / 2 + 1, tf, OUTLINE, 'center');
    }
    // How many of this building we have: a little number in the corner.
    const have = c.kind === 'building' && !c.locked ? ownedCount(game, p, c.key) : 0;
    if (have > 0) {
      const n = String(have);
      const rr = (tight ? 7 : 9) * s;
      ctx.beginPath();
      ctx.arc(x + w - rr + 1 * s, y + rr - 1 * s, rr, 0, Math.PI * 2);
      ctx.fillStyle = PAPER;
      ctx.fill();
      ctx.lineWidth = Math.max(1, 1.5 * s);
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();
      text(ctx, n, x + w - rr + 1 * s, y + rr, font(tight ? 13 : 14, s, { bold: true }), OUTLINE, 'center');
    }
    // A bright frame on the card in hand, a plain one under the cursor.
    if (armed || over) {
      const lw = armed ? Math.max(3, 4 * s) : Math.max(2, 2.5 * s);
      const out = tight ? lw / 4 : lw / 2;   // a compact card has only 3 px to its neighbours
      rrect(ctx, x - out, y - out, w + out * 2, h + out * 2, (tight ? 5 : 6) * s);
      ctx.lineWidth = lw;
      ctx.strokeStyle = armed ? LIME : PAPER;
      ctx.stroke();
    }
  }
}

// The action: its name, what it does, and the faction's always-on knack, in a box over the dock.
// Shown while the cursor rests on the action button, or while the action is in hand.
function drawActionInfo(ctx, view, game, L, s, p) {
  const f = FACTIONS[p.faction];
  if (!f || !L.dock) return;
  const pad = 10 * s;
  const w = L.dock.w;
  const lf = font(15, s);
  const nf = font(L.compact ? 17 : 18, s, { bold: true });
  // The box grows to fit its words: up to three lines, never cut short in any window the game makes.
  const desc = wrap(ctx, f.action.desc || '', w - pad * 2, lf, 3);
  const back = L.compact ? '' : HUD_WORDS.comesBack(Math.round(finite(p.action.max, f.action.cooldown)));
  const always = `${HUD_WORDS.always} ${f.static.name}. ${f.static.desc || ''}`.trim();
  const alwaysLines = wrap(ctx, always, w - pad * 2, lf, 2);
  const lineH = 18 * s;
  const h = pad + 22 * s + (desc.length + (back ? 1 : 0) + alwaysLines.length) * lineH + pad * 0.4;
  const box = { x: L.dock.x + L.dock.w - w, y: L.dock.y - (L.compact ? 4 : 6) * s - h, w, h };
  panel(ctx, box, s);
  text(ctx, fit(ctx, f.action.name, box.w - pad * 2 - 30 * s, nf), box.x + pad, box.y + pad + 9 * s, nf);
  drawCrest(ctx, p.faction, box.x + box.w - pad - 11 * s, box.y + pad + 9 * s, 22 * s);
  let y = box.y + pad + 22 * s + lineH / 2;
  for (const line of desc) { text(ctx, line, box.x + pad, y, lf, PAPER); y += lineH; }
  if (back) { text(ctx, fit(ctx, back, box.w - pad * 2, font(15, s, { italic: true })), box.x + pad, y, font(15, s, { italic: true }), MUTED); y += lineH; }
  for (const line of alwaysLines) { text(ctx, line, box.x + pad, y, lf, MUTED); y += lineH; }
}

// The super: its name, what it does, and how long it takes to come back, in a box over the dock.
// Shown while the cursor rests on its badge, or while it is in hand. Its words are long, and it
// comes seldom, so the box grows to fit them, up to three lines.
function drawSuperInfo(ctx, view, game, L, s, p) {
  const f = FACTIONS[p.faction];
  if (!f || !f.super || !L.dock) return;
  const pad = 10 * s;
  const w = L.dock.w;
  const lf = font(15, s);
  const nf = font(L.compact ? 17 : 18, s, { bold: true });
  const desc = wrap(ctx, f.super.desc || '', w - pad * 2, lf, 3);
  const back = HUD_WORDS.comesBack(Math.round(finite(p.super && p.super.max, f.super.cooldown)));
  const lineH = 18 * s;
  const h = pad + 22 * s + (desc.length + 1) * lineH + pad * 0.4;
  const box = { x: L.dock.x + L.dock.w - w, y: L.dock.y - (L.compact ? 4 : 6) * s - h, w, h };
  panel(ctx, box, s, { border: GOLD });
  text(ctx, fit(ctx, f.super.name, box.w - pad * 2 - 30 * s, nf), box.x + pad, box.y + pad + 9 * s, nf);
  star(ctx, box.x + box.w - pad - 11 * s, box.y + pad + 9 * s, 11 * s, GOLD, s);
  let y = box.y + pad + 22 * s + lineH / 2;
  for (const line of desc) { text(ctx, line, box.x + pad, y, lf, PAPER); y += lineH; }
  const bf = font(15, s, { italic: true });
  text(ctx, fit(ctx, back, box.w - pad * 2, bf), box.x + pad, y, bf, MUTED);
}

// The name, description, and cost of the card in hand (else the card under the cursor).
// With the cursor on the action button, or the action in hand, the action's own box instead, and
// the same for the super.
function drawInfo(ctx, view, game, L, s, p) {
  const hov = cardUnder(view);
  const hudType = view.hoverHud && view.hoverHud.type;
  if ((view.aiming && view.aimingSuper) || hudType === 'super') { drawSuperInfo(ctx, view, game, L, s, p); return; }
  if (view.aiming || hudType === 'action') { drawActionInfo(ctx, view, game, L, s, p); return; }
  const card = view.armed || (hov ? { kind: hov.kind, key: hov.key } : null);
  if (!card || (card.kind !== 'building' && card.kind !== 'unit')) return;
  const f = FACTIONS[p.faction];
  const def = card.kind === 'building' ? f.buildings[card.key] : f.units[card.key];
  if (!def) return;
  const r = L.info;
  const pad = 10 * s;
  // The box grows to fit the description, up to three lines: every card's fits in two in every
  // window the game makes, and the new ones say what is new about them at the end (a frog, a gate).
  const lines = wrap(ctx, def.desc || '', r.w - pad * 2, font(15, s), 3);
  let note = '';
  if (card.kind === 'building') { const n = ownedCount(game, p, card.key); note = n ? HUD_WORDS.youHave(n) : ''; } else note = unitNote(def);
  const hasPips = card.kind === 'unit';
  const lineH = 18 * s;
  // The meters, measured first, so the note can go beside them or on a line of its own.
  const lf = font(15, s), nf2 = font(15, s, { italic: true });
  const meterW = hasPips ? ['hp', 'dmg', 'speed'].reduce((w, k) => w + widthOf(ctx, HUD_WORDS.stat[k], lf) + 5 * s + 60 * s, 0) : 0;
  let noteW = note ? widthOf(ctx, note, nf2) : 0;
  let besides = !hasPips || meterW + noteW <= r.w - pad * 2;
  // A compact box keeps short: a note that will not fit beside the meters is left out.
  if (L.compact && !besides) { note = ''; noteW = 0; besides = true; }
  const extra = (hasPips || note ? 22 * s : 0) + (besides ? 0 : 20 * s);
  const h = pad + 22 * s + lines.length * lineH + extra + pad * 0.6;
  const shelf = L.stacked && L.dock ? Math.min(L.panel.y, L.dock.y) : L.panel.y;
  const box = { x: r.x, y: shelf - (L.compact ? 4 : 6) * s - h, w: r.w, h };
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
  const tight = L.compact;
  // Which parties a barracks of ours feeds, for a little barracks mark on their badges.
  const fed = [false, false, false];
  for (const b of game.buildings) {
    if (b && !b.dead && b.owner === p.id && b.kind === 'barracks' && b.assign && b.assign.mode === 'party' && fed[b.assign.party] === false) fed[b.assign.party] = true;
  }
  for (const b of L.parties) {
    const i = b.party;
    const party = p.parties[i];
    const lit = view.party === i;
    const over = hov && hov.type === 'party' && hov.party === i;
    panel(ctx, b, s, { fill: lit ? 'rgba(74,70,68,0.95)' : PANEL, border: lit ? LIME : over ? PAPER : 'rgba(250,249,246,0.75)', lw: lit ? 4 : 2.5 });
    const pad = (tight ? 6 : 8) * s;
    // The button, and the party's flag in its color and shape. Keycaps stay big enough for their words.
    const g = (tight && kind !== 'kbm' ? 22 : 26) * s;
    const gw = drawGlyph(ctx, kind, PARTY_BUTTONS[i], b.x + pad, b.y + (tight ? 17 * s : pad + g / 2), g);
    const fs = (tight ? 20 : 26) * s;
    const flagX = b.x + b.w - pad - fs * 1.15;
    partyFlag(ctx, i, flagX, b.y + (tight ? 7 * s + fs : pad + g), fs, s);
    if (fed[i]) {
      const icon = (tight ? 16 : 20) * s;
      const ix = (b.x + pad + gw + flagX) / 2;
      if (flagX - (b.x + pad + gw) >= icon) drawIcon(ctx, p.faction, 'barracks', p.color, ix, b.y + (tight ? 16 * s : pad + g / 2), icon);
    }
    // What it is doing, in the party's color once it is out.
    const st = HUD_WORDS.states[party.state] || HUD_WORDS.states.home;
    // Bold if it fits; "Marching" in a compact badge does not, so it goes plain rather than short.
    let sf = font(tight ? 15 : 16, s, { bold: true });
    if (widthOf(ctx, st, sf) > b.w - pad * 2) sf = font(tight ? 15 : 16, s);
    text(ctx, fit(ctx, st, b.w - pad * 2, sf), b.x + pad, b.y + (tight ? 37 : 49) * s, sf, party.state === 'home' ? PAPER : PARTY_TEXT[i] || PAPER);
    const res = party.reserve;
    if (!tight) {
      // The first few in the reserve, as tiny portraits.
      const icon = 22 * s;
      let x = b.x + pad;
      const show = Math.min(res.length, 3);
      for (let k = 0; k < show; k++) {
        drawIcon(ctx, p.faction, res[k], p.color, x + icon / 2, b.y + 73 * s, icon);
        x += icon + 2 * s;
      }
      if (res.length > show) text(ctx, `+${res.length - show}`, x + 1 * s, b.y + 74 * s, font(15, s, { bold: true }), MUTED);
    }
    // How many wait at home (a little house), and how many are out (a little flag). New recruits
    // waiting while the party is out light the house up, since they will not catch up by themselves.
    const cf = font(tight ? 14 : 17, s, { bold: true });
    const cy = tight ? b.y + 55 * s : b.y + b.h - pad - 9 * s;
    const hs = (tight ? 12 : 16) * s;
    const waiting = res.length && party.state !== 'home';
    const homeCol = waiting ? LIME : res.length ? PAPER : MUTED;
    house(ctx, b.x + pad + hs / 2, cy, hs, homeCol);
    text(ctx, String(res.length), b.x + pad + hs + 4 * s, cy + 1 * s, cf, homeCol);
    const outStr = String(party.count);
    const ow = widthOf(ctx, outStr, cf);
    text(ctx, outStr, b.x + b.w - pad, cy + 1 * s, cf, party.count ? PAPER : MUTED, 'right');
    ctx.save();
    if (!party.count) ctx.globalAlpha *= 0.55;
    const ff = (tight ? 11 : 16) * s;
    partyFlag(ctx, i, b.x + b.w - pad - ow - ff * 1.1, cy + ff / 2, ff, s * 0.7);
    ctx.restore();
  }

  // The action button, with a wipe that shrinks as it comes back.
  const a = L.action;
  const act = p.action;
  const ready = act.cooldown <= 0;
  const over = hov && hov.type === 'action';
  // In hand: the action, not the super (which is in hand with aiming set too, and lights its own badge).
  const aiming = !!view.aiming && !view.aimingSuper;
  panel(ctx, a, s, { border: aiming ? LIME : ready ? PAPER : 'rgba(250,249,246,0.6)', lw: aiming ? 4 : 2.5, fill: ready ? 'rgba(74,70,68,0.95)' : PANEL });
  const pad = (tight ? 6 : 8) * s;
  const g = (tight && kind !== 'kbm' ? 22 : 26) * s;
  const gy = tight ? a.y + 17 * s : a.y + pad + g / 2;
  const gw = drawGlyph(ctx, kind, 'a', a.x + pad, gy, g);
  const cx = a.x + a.w / 2, cy = a.y + (tight ? 46 : 56) * s;
  // The faction's crest beside the button, when there is room for it (a Space bar is wide).
  const crest = (tight ? 22 : 28) * s;
  if (a.w - pad * 2 - gw >= crest + (tight ? 8 : 4) * s) drawCrest(ctx, p.faction, a.x + a.w - pad - crest / 2, gy, crest);
  let nf = font(15, s, { bold: true });
  const longest = f.action.name.split(' ').reduce((w, word) => Math.max(w, widthOf(ctx, word, nf)), 0);
  if (longest > a.w - pad * 2) nf = font(15, s);
  // A compact button has no room for the name; the hint line already says "A Frenzy".
  const nameLines = tight ? [] : wrap(ctx, f.action.name, a.w - pad * 1.5, nf, 2);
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
    text(ctx, HUD_WORDS.ready, cx, cy, font(tight ? 17 : 18, s, { bold: true }), LIME, 'center');
  }
  for (const line of nameLines) { text(ctx, line, cx, ny, nf, PAPER, 'center'); ny += 17 * s; }
  if (over && !aiming) {
    rrect(ctx, a.x + 1 * s, a.y + 1 * s, a.w - 2 * s, a.h - 2 * s, 6 * s);
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.strokeStyle = PAPER;
    ctx.stroke();
  }
  drawSuper(ctx, view, L, s, p, kind);
}

// The super's badge, beside the action, once its card is taken: its button, a gold star, the same
// shrinking wipe as the action's while it comes back, and its name. Gold, not paper, when ready:
// it is the bigger button. Lime while it is in hand, or while one that lasts is still going.
function drawSuper(ctx, view, L, s, p, kind) {
  const r = L.super;
  const f = FACTIONS[p.faction];
  if (!r || !f || !f.super || !p.super) return;
  const sp = p.super;
  const tight = L.compact;
  const ready = sp.cooldown <= 0;
  const hov = view.hoverHud;
  const aiming = !!view.aiming && !!view.aimingSuper;
  const on = finite(sp.active) > 0;
  panel(ctx, r, s, { border: aiming || on ? LIME : ready ? GOLD : 'rgba(250,249,246,0.6)', lw: aiming ? 4 : ready ? 3.5 : 2.5, fill: ready ? 'rgba(74,70,68,0.95)' : PANEL });
  const pad = (tight ? 6 : 8) * s;
  // A pad's Back is a slim pill, so it is drawn a size up from the action's round A, to keep its word big enough.
  const g = 26 * s;
  const gy = tight ? r.y + 17 * s : r.y + pad + g / 2;
  const gw = drawGlyph(ctx, kind, 'super', r.x + pad, gy, g);
  const cx = r.x + r.w / 2;
  if (!ready) {
    const share = clamp(sp.cooldown / Math.max(1, finite(sp.max, 1)), 0, 1);
    ctx.save();
    rrect(ctx, r.x + 3 * s, r.y + 3 * s, r.w - 6 * s, r.h - 6 * s, 5 * s);
    ctx.clip();
    ctx.fillStyle = 'rgba(20,19,18,0.62)';
    const wh = (r.h - 6 * s) * share;
    ctx.fillRect(r.x, r.y + r.h - 3 * s - wh, r.w, wh);
    ctx.restore();
  }
  if (tight) {
    // Beside the button: a small gold star once it is ready, and the seconds to wait till then.
    // Under them, its name, in lime once it is ready.
    const right = r.x + r.w - pad;
    if (ready) {
      const st = 18 * s;
      if (right - (r.x + pad + gw) >= st + 4 * s) star(ctx, right - st / 2, gy, st / 2, GOLD, s);
    } else text(ctx, String(Math.ceil(sp.cooldown)), right, gy + 1, font(16, s, { bold: true }), PAPER, 'right');
    // Bold if its longest word fits; 'Overgrowth' in a quarter of a small screen does not.
    let nf = font(14, s, { bold: true });
    const longest = f.super.name.split(' ').reduce((w, word) => Math.max(w, widthOf(ctx, word, nf)), 0);
    if (longest > r.w - pad * 1.5) nf = font(14, s);
    const lines = wrap(ctx, f.super.name, r.w - pad * 1.5, nf, 2);
    let y = r.y + (lines.length > 1 ? 39 : 46) * s;
    for (const line of lines) { text(ctx, line, cx, y, nf, ready ? LIME : PAPER, 'center'); y += 15 * s; }
  } else {
    // The middle: the seconds while it comes back, or a big gold star once it is ready. Its name under that.
    const my = r.y + 56 * s;
    if (!ready) text(ctx, String(Math.ceil(sp.cooldown)), cx, my, font(24, s, { bold: true }), PAPER, 'center');
    else star(ctx, cx, my, 15 * s, GOLD, s);
    let nf = font(15, s, { bold: true });
    const longest = f.super.name.split(' ').reduce((w, word) => Math.max(w, widthOf(ctx, word, nf)), 0);
    if (longest > r.w - pad * 2) nf = font(15, s);
    const lines = wrap(ctx, f.super.name, r.w - pad * 1.5, nf, 2);
    let ny = r.y + r.h - pad - 8 * s - (lines.length - 1) * 17 * s;
    for (const line of lines) { text(ctx, line, cx, ny, nf, PAPER, 'center'); ny += 17 * s; }
  }
  if (hov && hov.type === 'super' && !aiming) {
    rrect(ctx, r.x + 1 * s, r.y + 1 * s, r.w - 2 * s, r.h - 2 * s, 6 * s);
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.strokeStyle = PAPER;
    ctx.stroke();
  }
}

// A five-pointed star with a dark edge.
function star(ctx, cx, cy, r, fill, s) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, 1.8 * s);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
}

// ---- the banner, while a picker is open ---------------------------------------------------------

function drawBanner(ctx, view, game, L, s, p, kind) {
  const pk = view.picker;
  if (!pk) return 0;
  const f = FACTIONS[p.faction];
  let title = '', name = '', target = null, empty = false, count = 0, index = 0;
  if (pk.kind === 'party') {
    const route = pk.routes[pk.index];
    title = HUD_WORDS.roadQuestion(partyLabel(view, pk.party));
    if (route) { name = route.name; target = game.players[route.target]; }
    const party = p.parties[pk.party];
    empty = !party.reserve.length && !party.count;
    count = pk.routes.length;
    index = pk.index;
  } else {
    // A barracks picks out of the same roads, and its banner reads the same way.
    const b = game.buildingById(pk.building);
    title = HUD_WORDS.barracksQuestion(b ? f.buildings[b.kind].name : f.buildings.barracks.name);
    const o = pk.options[pk.index];
    if (o) { name = o.name || ''; target = game.players[o.target]; }
    count = pk.options.length;
    index = pk.index;
  }
  const tf = font(19, s, { bold: true }), lf = font(16, s), bf = font(16, s, { bold: true });
  const pad = 12 * s;
  const second = target && name ? [name + ',', HUD_WORDS.to] : [];
  // People go by their color, as on the keep bars: "to Red", not "to Bot 3".
  const who = target ? colorName(game, target.id) : '';
  const targetName = target ? `${who}.` : '';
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
  // A refusal takes the hint box for a moment, right where the child is already reading.
  const no = (view.toasts || []).filter((t) => t.kind === 'no').pop();
  if (no) {
    const nf = font(16, s, { bold: true });
    const pad = 14 * s;
    const w = Math.min(r.w, widthOf(ctx, no.text, nf) + pad * 2);
    const box = { x: r.x + (r.w - w) / 2, y: r.y, w, h: r.h };
    panel(ctx, box, s, { lw: 2.5, border: SHORT });
    text(ctx, fit(ctx, no.text, w - pad * 2, nf), box.x + box.w / 2, box.y + box.h / 2 + 1, nf, PAPER, 'center');
    return;
  }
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

// News hangs in a column under the money box (L.news), newest on top, so the middle of the window
// (where the keep and the fighting are) stays clear. None while a picker is open, or between
// rounds over the upgrade cards; the toasts keep ageing meanwhile. Refusals ('no') are not here:
// drawHint shows them.
function drawToasts(ctx, view, game, L, s) {
  const col = L.news;
  if (!col) return;
  const list = (view.toasts || []).filter((t) => t && t.kind !== 'no');
  const f = font(16, s, { bold: true });
  const pad = 10 * s, h = col.row, gap = col.gap;
  const x = col.x, most = col.w;
  let y = col.y;
  const shown = list.slice(-col.n).reverse();
  shown.forEach((t, k) => {
    // A long line (a dungeon's name with PlayStation party names) goes a size or two smaller before
    // it is cut short.
    let tf = f;
    for (let base = 15; base >= 14 && widthOf(ctx, t.text, tf) > most - pad * 2; base--) tf = font(base, s, { bold: true });
    const w = Math.min(most, widthOf(ctx, t.text, tf) + pad * 2);
    panel(ctx, { x, y, w, h }, s, { border: k === 0 ? PAPER : 'rgba(250,249,246,0.6)', lw: 2 });
    text(ctx, fit(ctx, t.text, w - pad * 2, tf), x + pad, y + h / 2 + 1, tf, PAPER);
    y += h + gap;
  });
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
    // A new unit or building says what it will cost, as its card in the panel will.
    const cost = info.kind === 'unlock' && info.key ? game.costOf(p.id, info.key) : NaN;
    drawUpgrade(ctx, r, info, p, col, lit, p.picked, s, cost);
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
    const names = waiting.map((q) => colorName(game, q.id));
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
      const str = names[i] + (i < waiting.length - 1 ? ', ' : '.');
      text(ctx, str, x, ny, nf, (PLAYER_COLORS[q.color] || PLAYER_COLORS[0]).light);
      x += widthOf(ctx, str, nf);
    });
  }
}

function drawUpgrade(ctx, r, info, p, col, lit, picked, s, cost = NaN) {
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
  // The taken card says so on its label line (a tag above it would sit on the round's title).
  const label = picked && lit ? HUD_WORDS.taken : info.label;
  text(ctx, fit(ctx, label, r.w - pad * 2, font(15, s, { bold: true })), cx, y, font(15, s, { bold: true }), lit ? LIME : MUTED, 'center');
  y += 14 * s;
  const pic = Math.min(84 * s, r.h * 0.3);
  if (info.key) drawIcon(ctx, p.faction, info.key, p.color, cx, y + pic / 2, pic);
  else boostPicture(ctx, info.id, p.faction, col, cx, y + pic / 2, pic);
  y += pic + 16 * s;
  const nf = font(20, s, { bold: true });
  const nameLines = wrap(ctx, info.name, r.w - pad * 2, nf, 2);
  for (const line of nameLines) { text(ctx, line, cx, y, nf, PAPER, 'center'); y += 23 * s; }
  y += 2 * s;
  // The description is the rules of the choice, so it gets every line it needs, and the joke under
  // it gets what is left (up to three lines, or none).
  const df = font(15, s);
  const ff = font(15, s, { italic: true });
  const foot = (info.kind === 'boost' && info.max > 1) || Number.isFinite(cost);
  const bottom = r.y + r.h - pad - (foot ? 22 * s : 0) + 9 * s;
  const room = () => Math.floor((bottom - y) / (18 * s));
  for (const line of wrap(ctx, info.desc, r.w - pad * 2, df, Math.max(1, room()))) { text(ctx, line, cx, y, df, PAPER, 'center'); y += 18 * s; }
  y += 4 * s;
  const left = Math.min(3, room());
  if (left > 0) for (const line of wrap(ctx, info.flavor, r.w - pad * 2, ff, left)) { text(ctx, line, cx, y, ff, MUTED, 'center'); y += 18 * s; }
  if (Number.isFinite(cost)) {
    const cf = font(15, s, { bold: true });
    const label = String(Math.round(cost));
    const coin = 15 * s, cw = coin + 4 * s + widthOf(ctx, label, cf);
    const fy = r.y + r.h - pad - 4 * s;
    drawCurrency(ctx, p.faction, cx - cw / 2 + coin / 2, fy, coin);
    text(ctx, label, cx - cw / 2 + coin + 4 * s, fy + 1, cf, lit ? PAPER : MUTED);
  }
  if (info.kind === 'boost' && info.max > 1) {
    text(ctx, HUD_WORDS.level(info.level + 1, info.max), cx, r.y + r.h - pad - 4 * s, font(15, s, { bold: true }), lit ? LIME : MUTED, 'center');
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
    // A target: two rings and four ticks. The action's wears the crest, and the super's a gold star.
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
    if (view.aimingSuper) star(ctx, x + S * 0.75, y + S * 0.75, S * 0.34, GOLD, s);
    else drawCrest(ctx, p.faction, x + S * 0.75, y + S * 0.75, S * 0.7);
  } else if (armed && armed.kind === 'building' && armed.key !== 'wall') {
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
    } else if (armed && armed.kind === 'building') {
      // The Wall: it goes round the zone under the cursor, so no ring on a spot, only its picture.
      rider(ctx, p, armed.key, x + S * 0.95, y + S * 0.95, S * 0.9, col, s);
    } else if (!onHud && view.party !== null && view.party !== undefined) {
      // The picked party's pennant, carried on the cursor's tail.
      partyFlag(ctx, view.party, x + S * 0.52, y + S * 0.98, S * 0.95, s);
    }
    // On a dungeon's door, RT sends them in: a little door rides beside the arrow, locked while it
    // is shut, with a dot in the color of whoever is in there while it is busy.
    const will = view.rtWill;
    if (!onHud && !armed && will && will.kind === 'dungeon') {
      const q = will.state === 'busy' ? game.players[will.owner] : null;
      door(ctx, x + S * 0.98, y + S * 0.36, S * 0.82, will.state, q ? PLAYER_COLORS[q.color] || null : null, s);
    }
  }
  ctx.restore();
}

// A little arched wooden door, for the cursor on a dungeon's door. state is rtMeaning's ('open',
// 'busy', or 'shut'), and who the color of whoever is in there, while it is busy.
function door(ctx, cx, cy, size, state, who, s) {
  const w = size * 0.62, h = size * 0.86;
  const x0 = cx - w / 2, x1 = cx + w / 2, bottom = cy + h / 2, spring = cy - h / 2 + w / 2;
  const lw = Math.max(1.5, 2.5 * s);
  ctx.beginPath();
  ctx.moveTo(x0, bottom);
  ctx.lineTo(x0, spring);
  ctx.arc(cx, spring, w / 2, Math.PI, 0);
  ctx.lineTo(x1, bottom);
  ctx.closePath();
  ctx.fillStyle = '#8a5a35';
  ctx.fill();
  ctx.lineWidth = lw * 1.8;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  // Open: a lime frame, like everything else you may pick. Otherwise a plain one.
  ctx.lineWidth = lw * 0.8;
  ctx.strokeStyle = state === 'open' ? LIME : PAPER;
  ctx.stroke();
  // Planks, and a knob.
  ctx.beginPath();
  for (const k of [-1, 1]) {
    ctx.moveTo(cx + (k * w) / 6, spring - w * 0.3);
    ctx.lineTo(cx + (k * w) / 6, bottom - lw);
  }
  ctx.lineWidth = Math.max(1, 1.2 * s);
  ctx.strokeStyle = 'rgba(29,27,26,0.55)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x1 - w * 0.2, cy + h * 0.08, Math.max(1.5, size * 0.055), 0, Math.PI * 2);
  ctx.fillStyle = GOLD;
  ctx.fill();
  if (state === 'shut') padlock(ctx, cx, cy + h * 0.12, size * 0.5, s);
  else if (state === 'busy') {
    ctx.beginPath();
    ctx.arc(x1, cy - h / 2 + w * 0.2, size * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = who ? who.main : MUTED;
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, 1.8 * s);
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
  }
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
