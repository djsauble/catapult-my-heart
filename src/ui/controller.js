// One human at the controls: their window on the world, their cursor, and what their buttons do.
// No DOM in here, so it runs in Node with a fake input state.
//
//   import { createController, createSpectator } from './ui/controller.js';
//   const c = createController(game, { player: 0, device: 'kbm', rect, hud, sfx });
//   c.view                    // what the renderer and the HUD draw (SPEC 7.1, plus the extras below)
//   c.update(inputState, dt)  // inputState is what Input.poll(device) gave this frame
//   c.setRect(rect)           // the window moved or changed size
//   c.onEvents(events)        // game.takeEvents(), so alerts, flags, and toasts follow what happened
//
//   const s = createSpectator(game, { rect });   // nobody at the controls: a camera that drifts to the fight
//   s.view   s.update(dt)   s.setRect(rect)   s.onEvents(events)
//
// What the buttons do is SPEC 7.2, which is a child's design made exact. The short version:
// RT selects, LT puts things away, LB and RB step through the cards, B Y X are the war parties,
// A is the faction's action, Back (R on the keyboard) is its super once its card is taken, the
// D-pad zooms, L3 goes home, and R3 goes to trouble.
// The meaning of RT depends on what is in hand and what is under the cursor: rtMeaning() below
// works it out, and the hint line (hintFor) reads the same answer, so the screen never fibs.
//
// The Wall card is a building card that goes round a zone, not on a spot: in hand, the zone whose
// ring holds the cursor is view.hoverZone, and RT walls it ({ type: 'wall', zone }).
// The super goes off at the cursor the moment its button is pressed, like the action with A. While
// its card is not taken, the button does nothing and says nothing. Its badge in the dock can be
// picked up with RT too, like the action's; one that works wherever the cursor is goes off at once.
// One that lands where you point (Overgrowth, Gerald), or flies over it (Call Mom), is never spent
// where it would catch nothing (superCatches): the button says why instead, and the hint line says
// where to point it. Nor is one that works on your units wherever they are (Full Moon, The Big
// Chew, Packed Lunch, Moonrise), or on the enemy's (Static Shock), while none of them are out
// (superIdle): the hint line says to wait for them.
//
// A dungeon's door: with nothing in hand (or a party picked), RT on a door sends the parties (or
// the picked one) into its dungeon. It is the plain 'order' command, at the door: the rules take an
// order within RULES.dungeon.radius of a door as an order into it. A shut or busy one makes them
// wait by the door, and RT's words say so first. Parties with nobody who fights (only healers, or
// Keg Runners) wait there too, and the news says they need a fighter. Parties sent to a door that
// somebody else gets into first, or wins while they wait, are told so. The news of a trip comes from
// the 'dungeon' events: going in (once a party a trip), the loot, a run that failed, and for
// everyone, a door open again.
// The land's terrain effect gets one toast, the first time it goes off in a game, and an alert
// where it is, so R3 goes to see.
//
// Extra view fields, beyond SPEC 7.1:
//   time        seconds this view has been running
//   deviceKind  'pad' | 'kbm', for button pictures
//   zoomStep    0, 1, or 2 (ZOOMS)
//   aiming      true while the action is "in hand" (RT on the action button picks it up; RT fires it)
//   aimingSuper true while what is "in hand" is the super, not the action (aiming is true then too)
//   hoverZone   null, or the index of the zone whose wall's ring holds the cursor, while the Wall
//               card is in hand (the renderer lights that ring, not the build spots)
//   hoverDungeon  null, or the index (in game.dungeons) of the dungeon whose door is within
//               RULES.dungeon.radius of the cursor, when the cursor is on the map
//   lesson      null, or 'dungeons' while the hint line says, once in a game, that doors lead to loot
//   hoverHud    null, or what part of the HUD the cursor is on:
//               { type: 'card', kind, key, locked } | { type: 'party', party } | { type: 'action' } |
//               { type: 'super' } | { type: 'minimap' } | { type: 'panel' } | { type: 'upgrade', index }
//   rtWill      what RT would do right now (see rtMeaning)
//   out         true once this player is knocked out of the game
//   lastCard    the index of the card last held, so LB and RB pick up where they left off
//   padStyle    null, or what this pad's buttons are called ('xbox' | 'ps' | 'switch'), from the
//               input state's style. glyphKind(view) turns it into a kind for drawGlyph.
//   away        true when nothing of ours is in the window (the hint then offers the left stick)
//   fresh       null, or { kind, key }: the card unlocked between rounds, tagged New for a round
//   freshFirst  true from the round's start until a card is picked up: the first LB or RB lands
//               on the fresh card
//   pointing    true once this device has a mouse that has moved, so the HUD draws its cursor
//               between rounds (a gamepad or a keyboard alone pick cards with left and right)
//   clear       null, or { x, y, w, h }: the band of the window the HUD leaves for the world
//               (hud.layout().clear), less the news column under the money while news shows
//               there, so the renderer can keep its signs and arrows inside it and clear of both
//   marchedAt, jumpedAt, exiledAt   view.time of the last march, R3 jump, and move to a couch
// Flags, alerts, and toasts carry t, their age in seconds. It counts up, and they are dropped when old.
// Toasts also carry kind: 'news' (a column under the money) or 'no' (a refusal, shown in the hint
// box; only the newest is kept), and life, in seconds.
//
// createController also takes coach: false, to skip the first-game lessons (tests use it).

import { FACTIONS, PARTIES, PLAYER_COLORS, RULES } from '../sim/config.js';
import { pointAlong, nearestOnPolyline, polylineLength } from '../sim/nav.js';
import { fightsMonsters } from '../sim/dungeons.js';
import { refusal, toast, listOf } from '../words.js';
import { buttonWord } from './glyphs.js';

export const ZOOMS = [0.6, 0.8, 1.0];
const START_ZOOM = 1;
const CAM_SPEED = 1100;      // world units a second at full push, divided by zoom
const CURSOR_SPEED = 900;    // CSS px a second at full push
const FRICTION = 0.4;        // the cursor slows to this share over a card, a badge, or a spot we can use
const BEYOND = 200;          // how far past the map's edge the window may look
const EDGE_BAND = 4;         // px: a mouse this close to the window's edge scrolls it
const STICKY = 70;           // world units: how far a build spot reaches out to the cursor
const HOME_PAD = 50;         // world units round the keep and its spots, when the window frames home
const KEEP_TOP = 120;        // world units of the keep's picture above its foot that home framing counts
const SHORT_BAND = 400;      // px: a clear band shorter than this moves the window to show a road being picked
const ROAD_LOOK = 450;       // world units along a road: the nearest point a picker puts in the middle
const ROAD_APART = 80;       // world units: a road this far from every other road has gone its own way
// Seconds each thing lives. 'no' is a refusal; it sits in the hint box, so it is short.
export const LIFE = { flag: 2.5, alert: 6, toast: 3.5, no: 1.6, coach: 6 };
const MAX_TOASTS = 3;
const MAX_ALERTS = 6;
const RECENT = { march: 5, jump: 6, couch: 20 };   // seconds a hint stays changed after these
// The hint line's one lesson about dungeons: from this many seconds into a game (or after the first
// march, if that is sooner), for this many seconds of a quiet hint line.
const LESSON = { from: 60, for: 20 };
export const PARTY_BUTTONS = ['b', 'y', 'x'];

// 'a Hedgehog', but 'an Acorn Hoard', and 'a Unicorn': it starts with a "you", not a vowel.
const aOrAn = (name) => `${/^[aeiou]/i.test(String(name)) && !/^(uni|use|usu|eu|one\b)/i.test(String(name)) ? 'an' : 'a'} ${name}`;

// Lines this file says that are not in src/words.js. Short, plain, and kind. Button names come
// from buttonWord(), so a keyboard player reads "Press 1" and a gamepad player "Press B".
export const UI_WORDS = {
  noSpot: 'Point at a glowing spot first.',
  taken: 'Somebody already built there.',
  mine: 'You built there already. Point at another glowing spot.',
  // The Wall card, pointed at no zone, or at one no road goes into.
  noZone: 'Point inside a zone you own first.',
  noRoad: 'No road goes into that zone. It is safe as it is.',
  // The Wall card, pointed at the zone we just walled (it looks like a refusal otherwise).
  ourWall: 'You walled that one already. Point inside another zone you own.',
  // A super that lands where you point, pointed where it would catch nothing: it is not spent.
  superMisses: (name) => `Nothing for ${name} here. Point at enemy buildings first.`,
  // The same, for one that flies from home over the cursor (Call Mom). She only flies so far.
  superMissesWay: (name) => `Nothing for ${name} that way. Point it over some enemies, not too far off.`,
  // The same, with enemies that way, but past where she turns for home.
  superTooFar: (name) => `${name} cannot fly that far. Point nearer home.`,
  // One that works on your units wherever they are, with none out (superIdle): it is not spent.
  superNobody: (name) => `Nobody out there for ${name}. Send a party first.`,
  // Static Shock, with no enemy units on the map.
  superNoFoes: (name) => `No enemies out there for ${name}. Wait till they come.`,
  // The super's card was taken between rounds: what it is called, and how to set it off.
  superUnlocked: (name, btn) => `${name} is unlocked. Press ${btn} when it is ready.`,
  noRoads: 'Nobody left to march at.',
  quiet: 'All quiet. Suspiciously quiet.',
  noHome: 'You have no keep to go home to.',
  emptyParty: (p, btn) => `Party ${p} has nobody in it. Pick a unit card, then press ${btn}.`,
  unitCard: (btns) => `Press ${btns} to add it to a party.`,
  // Parties that were marching, turned round by an order. Short enough for the news column of two
  // people side by side at 720p, PlayStation names and all ('Parties Circle and Triangle').
  stopped: (names) => `${names.length > 1 ? 'Parties' : 'Party'} ${listOf(names)} turned around to come here.`,
  // mends: it mends friends too (Rainbow), so a fight of any sort is where it goes.
  caught: (name, mends = false) => `${name} caught nobody. Aim it at ${mends ? 'a fight' : 'the other side'}.`,
  barracksAt: (name, who) => `Your ${name} sends its troops at ${who}.`,
  barracksDown: (name, road, who) => `Your ${name} sends its troops down ${road}, to ${who}.`,
  // B, Y, or X in a barracks' picker: its troops stay home in that party's reserve, and go when it marches.
  barracksFeeds: (name, p) => `Troops from your ${name} now wait at home for party ${p}.`,
  // How to change a barracks' road. rt is the button's word; the keyboard's is a click.
  barracksChange: (name, rt) => (rt ? `Point at your ${name} and press ${rt} to pick its road.` : `Click your ${name} to pick its road.`),
  // RT with every party empty, while barracks troops are out: they are not sent, and here is why.
  troopsOwnRoad: (name) => `Troops from your ${name} follow their own road.`,
  waits: (name, btn) => `Your ${name} waits at home. Press ${btn} twice to send it along.`,
  couch: (who) => `Your parties now leave from ${who}'s keep. Money comes a bit slower.`,
  // The first-game coach: three short lessons, each once, until the first recruit and march.
  coachCard: (rb, name) => `Your money grows by itself. Press ${rb} to pick ${aOrAn(name)}.`,
  coachAdd: (b, p = 'B') => `Press ${b} to add it to party ${p}.`,
  coachMarch: (b) => `Press ${b} twice to send them off.`,
  // The same, while the unit card is still in hand: B would only recruit another.
  coachMarchHolding: (lt, b) => `${lt} puts the card away. Then press ${b} twice to send them off.`,
  marched: (p, who) => `Party ${p} is off to see ${who}.`,
  // RT on a dungeon's door that is shut, or busy with somebody else: they go, and wait there.
  // who is 'Party B' or 'Your parties'; color is who is in there.
  waitShut: (who) => `${who} will wait by the door till it opens.`,
  waitBusy: (who, color) => `${who} will wait by the door till ${color ? `${color} comes` : 'the others come'} out.`,
  // RT on a door with nobody sent who fights (healers, or Keg Runners): they only follow a fighter
  // in, so they would stand at the door with no word why.
  noFighter: (who, many) => `${who} ${many ? 'need' : 'needs'} a fighter to go in.`,
  // A door our parties are sent to: somebody else got in first, or won it, and it shut. Ours wait.
  firstIn: (color, name) => `${color} got into ${name} first. Yours will wait.`,
  wonShut: (color, name, n) => `${color} won ${name}. It opens in ${n === 1 ? '1 second' : `${n} seconds`}.`,
};

// What the hint line says, by meaning. Each is a short phrase that follows a button picture.
export const HINT_WORDS = {
  // Parties only: barracks troops follow their barracks' road and do not answer.
  sendAll: 'Send your parties here',
  callAll: 'Call your parties here',
  sendParty: (p) => `Send party ${p} here`,
  pickParty: 'Pick a party',
  build: (name) => `Build ${aOrAn(name)} here`,
  glowing: 'Point at a glowing spot',
  another: 'Point at another glowing spot',
  notYours: 'That spot is not yours',
  taken: 'That spot is taken',
  // The Wall card: RT walls the zone under the cursor, or the line says why it will not.
  wallHere: 'Wall this zone',
  wallPoint: 'Point inside a zone you own',
  zoneNotYours: 'That zone is not yours',
  walled: 'That zone has a wall',
  anotherZone: 'Point inside another zone you own',
  noRoad: 'No road goes in here',
  putAway: 'Put it away',
  otherCards: 'Other cards',
  pickCard: 'Pick a card',
  pickNamed: (name) => `Pick ${aOrAn(name)}`,
  recruit: (name) => `Add ${aOrAn(name)} to a party`,
  recruitTo: (name, p) => `Add ${aOrAn(name)} to party ${p}`,
  changeRoad: 'Change the road',
  march: 'March',
  goCursor: 'Go where you point',
  neverMind: 'Never mind',
  pickRoad: 'Pick a road',
  letGo: (p) => `Let go of party ${p}`,
  // The barracks picker: RT, or a click anywhere, takes the road on its banner, wherever the cursor is.
  sendThere: 'Take this road',
  feed: 'Keep its troops home for a party',
  goSee: 'Go see',
  goHome: 'Go home',
  newHome: 'Go to your new home',
  holdCard: (name) => `Pick ${name}`,
  locked: (name) => `${name} is locked`,
  pickPartyN: (p) => `Pick party ${p}`,
  aim: (name) => `Aim ${name}`,
  fire: (name) => `${name} here`,
  // A super that lands where you point, with nothing for it where the cursor is.
  fireAt: (name) => `${name}, at enemy buildings`,
  // A flier's (Call Mom's), with nobody under her way, or nobody short of where she turns for home.
  fireOver: (name) => `${name}, over some enemies`,
  tooFar: (name) => `Too far for ${name}`,
  // One that works on units wherever they are, with none of them out yet (superIdle).
  outOurs: (name) => `${name}, once a party is out`,
  outTheirs: (name) => `${name}, once enemies are out`,
  soon: (name) => `${name} soon`,
  look: 'Look there',
  pointBarracks: (name) => `Pick a road for this ${name}`,
  lookAround: 'Look around',
  cards: 'Look at the cards',
  take: 'Take this one',
  // A dungeon's door under the cursor. name is the dungeon's ('the Rabbit Hole').
  delveParty: (p, name) => `Send party ${p} into ${name}`,
  delveAll: (name) => `Send your parties into ${name}`,
  // The button comes first, so the line starts with what it does.
  delveShut: (n) => `Wait by the door. It opens in ${n === 1 ? '1 second' : `${n} seconds`}`,
  delveBusy: (color) => `Wait by the door. ${color} is in there`,
  // The one lesson about dungeons, early in a game on a map with doors. It follows RT's picture,
  // so it says where to point and what for.
  dungeonLesson: 'On a door: send them in for loot',
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const finite = (n, d = 0) => (typeof n === 'number' && Number.isFinite(n) ? n : d);
const kindOf = (device) => (typeof device === 'string' && device.startsWith('pad') ? 'pad' : 'kbm');
const partyName = (i) => (PARTIES[i] ? PARTIES[i].name : '?');
// What a party is called in this view's words. Parties are named after their buttons: B, Y, and X
// on an Xbox pad. A PlayStation or Switch pad has no B, Y, or X, or has them in other places, so
// there the party takes its own button's name: 'party Circle', or on a Switch 'party A'. The
// keyboard's badges say 1, 2, and 3, so there it is 'party 1'.
export function partyLabel(view, i) {
  const k = view ? glyphKind(view) : 'pad';
  return k === 'ps' || k === 'switch' || k === 'kbm' ? buttonWord(k, PARTY_BUTTONS[i]) : partyName(i);
}
// People are called by their color everywhere a child reads: 'Red', not 'Bot 3'.
export const colorName = (game, id) => {
  const q = game.players[id];
  return q ? (PLAYER_COLORS[q.color] || PLAYER_COLORS[0]).name : '';
};
// Which pictures and words fit this view's buttons: 'kbm', 'pad', or a pad's own style ('ps', 'switch').
export const glyphKind = (view) => (view.deviceKind === 'pad' && (view.padStyle === 'ps' || view.padStyle === 'switch') ? view.padStyle : view.deviceKind || 'kbm');
const empty = (party) => !party.reserve.length && !party.count;
const isWallCard = (armed) => !!armed && armed.kind === 'building' && armed.key === 'wall';
// A player's super, from their faction, and whether its card is taken.
const superOf = (p) => (p && FACTIONS[p.faction] ? FACTIONS[p.faction].super : null);
const superOn = (p) => !!(p && p.super && p.super.unlocked);
// A super lands where you point when it has a circle (Overgrowth), when it brings up one big
// friend there (Gerald), or when it flies from home over the cursor and on past it (Call Mom: the
// cursor is her way). The rest work wherever the cursor is, so their words do not say "here",
// and RT on their badge sets them off at once: there is nothing to aim.
export const superHere = (p) => {
  const s = superOf(p);
  return finite(p && p.super && p.super.radius) > 0 || !!(s && s.unit && !s.count) || flier(s);
};
// A super that flies from home over the cursor and `beyond` it.
const flier = (s) => finite(s && s.beyond) > 0;
// Whether a super that lands where you point would catch anything at (x, y): an enemy building in
// its circle, or near enough for its big friend to notice (a fighter's notice, past its edge), or
// anything of the enemy's under a flier's way. It comes back so slowly that one spent on nothing
// (at home, say) is not spent: the controller asks first.
export function superCatches(game, p, x, y) {
  const s = superOf(p);
  if (!s || !superHere(p)) return true;
  if (flier(s)) return flightCatches(game, p, s, x, y);
  const friend = s.unit && FACTIONS[p.faction].units[s.unit];
  const reach = finite(p.super.radius) > 0 ? p.super.radius : RULES.noticeMelee + finite(friend && friend.radius);
  return game.buildings.some((b) => b && !b.dead && b.team !== p.team && Math.hypot(b.x - x, b.y - y) - finite(b.radius) <= reach);
}

// A flier's way, as the rules fly it: from home (a host's keep, on a friend's couch) over (x, y)
// and `beyond` past it, no farther than `length` in all, and no farther than the map's edge.
// Whether an enemy unit or building is within her reach of the way. A cursor right on home sends
// her over the middle of the map; that one is let through.
function flightCatches(game, p, s, x, y) {
  const home = game.buildingById(p.home);
  if (!home) return true;
  const d = Math.hypot(x - home.x, y - home.y);
  if (d < 1) return true;
  const ux = (x - home.x) / d, uy = (y - home.y) / d;
  const W = game.map.width, H = game.map.height;
  let edge = Infinity;
  if (ux > 1e-9) edge = Math.min(edge, (W - home.x) / ux); else if (ux < -1e-9) edge = Math.min(edge, -home.x / ux);
  if (uy > 1e-9) edge = Math.min(edge, (H - home.y) / uy); else if (uy < -1e-9) edge = Math.min(edge, -home.y / uy);
  const len = Math.max(1, Math.min(finite(s.length, Infinity), d + finite(s.beyond), edge));
  const under = (t) => {
    if (!t || t.dead || t.team === p.team) return false;
    const along = clamp((t.x - home.x) * ux + (t.y - home.y) * uy, 0, len);
    return Math.hypot(home.x + ux * along - t.x, home.y + uy * along - t.y) - finite(t.radius) <= finite(s.reach);
  };
  return game.units.some(under) || game.buildings.some(under);
}

// A flier pointed at enemies past where she turns for home (her `length`): she would find them if
// she flew on, but she does not. A child pointing at a far keep is told so, not "over some enemies".
function tooFar(game, p, x, y) {
  const s = superOf(p);
  return !!s && flier(s) && !flightCatches(game, p, s, x, y) && flightCatches(game, p, { ...s, length: Infinity }, x, y);
}

// The supers that work wherever the cursor is, on whose units: 'ours' (the player's own), 'side'
// (everyone on the player's side, for Moonrise), or 'theirs' (every enemy's, for Static Shock).
// The Whole Family brings its own units, so it is never idle.
const SUPER_ON = { moonrise: 'side', lunch: 'ours', chew: 'ours', moon: 'ours', shock: 'theirs' };
// Whether a super that works on units has nobody to work on: 'ours' or 'theirs' when it has none (no
// unit on the map, nor, for our own, in a dungeon, where the rules reach them too), and null when it
// has some, or is not that kind. It comes back so slowly that one spent on nobody is not spent
// (fireSuper), as with superCatches.
export function superIdle(game, p) {
  const on = p && p.super ? SUPER_ON[p.super.id] : undefined;
  if (!on) return null;
  const counts = (id) => {
    const q = game.players[id];
    if (!q) return false;
    if (on === 'theirs') return q.team !== p.team;
    return on === 'side' ? q.team === p.team : id === p.id;
  };
  if (game.units.some((u) => u && !u.dead && counts(u.owner))) return null;
  if (on === 'theirs') return 'theirs';
  if ((game.dungeons || []).some((d) => d && d.owner !== null && d.inside.length && counts(d.owner))) return null;
  return 'ours';
}

// The zone whose wall's ring holds a world point, or null. A wall's ring is RULES.wall.pad past the
// zone's edge. Rings never meet on a real map; if two held the point, the nearer middle wins.
export function zoneUnder(game, x, y) {
  let best = null, bestD = Infinity;
  for (const z of game.zones) {
    const d = Math.hypot(z.x - x, z.y - y);
    if (d <= z.r + RULES.wall.pad && d < bestD) { best = z.index; bestD = d; }
  }
  return best;
}

// The cards in a player's panel, in order: the building row, then the unit row.
export function cardList(game, playerId) {
  const p = game.players[playerId];
  if (!p) return [];
  const f = FACTIONS[p.faction];
  const out = [];
  for (const key of f.buildingOrder) out.push({ kind: 'building', key, locked: !p.unlocked[key] });
  for (const key of f.unitOrder) if (f.units[key] && f.units[key].buyable !== false) out.push({ kind: 'unit', key, locked: !p.unlocked[key] });
  return out;
}

// The card LB (dir -1) or RB (dir 1) would pick up next: the one beside the card in hand, or, with
// nothing in hand, the card last held. Locked cards are skipped. null when every card is locked.
export function nextCard(view, game, dir = 1) {
  const cards = cardList(game, view.player);
  const n = cards.length;
  if (!n) return null;
  let at = view.armed ? cards.findIndex((c) => c.kind === view.armed.kind && c.key === view.armed.key) : -1;
  if (at < 0) {
    // The first step lands on the card last held. While every party is empty it lands on the first
    // unit instead, so a child's first "RB, then B" buys somebody. A card just unlocked between
    // rounds (view.freshFirst) wins over both: the toast and the hint line point at it.
    let from = clamp(finite(view.lastCard), 0, n - 1);
    const p = game.players[view.player];
    if (p && p.parties.every(empty) && !view.freshFirst) {
      const u = cards.findIndex((c) => c.kind === 'unit' && !c.locked);
      if (u >= 0) from = u;
    }
    at = from - dir;
  }
  for (let k = 1; k <= n; k++) {
    const j = (((at + dir * k) % n) + n) % n;
    if (!cards[j].locked) return { ...cards[j], index: j };
  }
  return null;
}

// A unit's or building's name in a player's faction.
export function thingName(game, playerId, kind, key) {
  const p = game.players[playerId];
  const f = p && FACTIONS[p.faction];
  if (!f) return key || '';
  const thing = kind === 'building' ? f.buildings[key] : f.units[key];
  return thing ? thing.name : key || '';
}

// The road a barracks sends its troops down, out of the roads this player's parties march
// (game.routesFor): the one it was given, or else the one to its keep that its way follows. A new
// barracks takes the shortest way to the nearest keep, which is nearly always one of them. null
// when it feeds a party, or when its way is none of them.
const ON_ROAD = 60;   // world units: a point this near a road is on it
export function barracksRoad(game, playerId, b) {
  if (!b || !b.assign || b.assign.mode !== 'route') return null;
  const routes = game.routesFor(playerId);
  if (b.assign.route) {
    const given = routes.find((r) => r.id === b.assign.route);
    if (given) return given;
  }
  const pts = b.path;
  if (!Array.isArray(pts) || pts.length < 2) return null;
  let best = null, most = 0;
  for (const r of routes) {
    if (r.target !== b.assign.target || !r.points || r.points.length < 2) continue;
    let on = 0, n = 0;
    for (let i = 0; i < pts.length; i += 2) {
      n++;
      if (nearestOnPolyline(r.points, pts[i].x, pts[i].y, r.cum || undefined).dist <= ON_ROAD) on++;
    }
    if (n && on / n > most) { most = on / n; best = r; }
  }
  return most >= 0.85 ? best : null;
}

// A blank view. Everything the renderer and HUD read is here from the start.
function makeView(player, device, rect) {
  return {
    player, device, deviceKind: kindOf(device),
    rect: { x: finite(rect && rect.x), y: finite(rect && rect.y), w: Math.max(1, finite(rect && rect.w, 960)), h: Math.max(1, finite(rect && rect.h, 540)) },
    cam: { x: 0, y: 0, zoom: ZOOMS[START_ZOOM] },
    cursor: { sx: 0, sy: 0, x: 0, y: 0 },
    armed: null, party: null, picker: null,
    hoverSpot: -1, hoverBuilding: null, hoverZone: null, hoverDungeon: null, lesson: null,
    pickIndex: 0,
    flags: [], alerts: [], toasts: [],
    shake: 0,
    time: 0, zoomStep: START_ZOOM, aiming: false, aimingSuper: false, hoverHud: null, rtWill: null, out: false, lastCard: 0,
    padStyle: null, away: false, fresh: null, freshFirst: false, clear: null, pointing: false,
    // When these last happened, in view.time, so the hint line can follow up for a few seconds.
    marchedAt: -99, jumpedAt: -99, exiledAt: -99,
  };
}

// Smaller windows look a little farther out, so four players on one screen still see a fight.
// A compact window (the HUD says so) sizes its zoom to the strip of world between the HUD's bands.
// In a quarter of a 720p screen, with its cards in two rows, that strip is about 200 px: zoomed
// out that far, home (its keep and every spot) still fits in it.
function zoomFor(view, layout) {
  const C = layout && layout.clear;
  const f = layout && layout.compact && C
    ? clamp(C.h / 350, 0.6, 1)
    : clamp(Math.sqrt(Math.min(view.rect.w / 960, view.rect.h / 540)), 0.82, 1);
  return ZOOMS[view.zoomStep] * f;
}

// World to window, and back. sx = rect.w / 2 + (x - cam.x) * zoom (SPEC 7.1).
export function toScreen(view, x, y) {
  const { cam, rect } = view;
  return { sx: rect.w / 2 + (x - cam.x) * cam.zoom, sy: rect.h / 2 + (y - cam.y) * cam.zoom };
}
export function toWorld(view, sx, sy) {
  const { cam, rect } = view;
  return { x: cam.x + (sx - rect.w / 2) / cam.zoom, y: cam.y + (sy - rect.h / 2) / cam.zoom };
}

// Keeps the window near the map: it may look up to BEYOND past an edge, and no farther.
function clampCam(view, map) {
  const { cam, rect } = view;
  const hw = rect.w / 2 / cam.zoom, hh = rect.h / 2 / cam.zoom;
  const fit = (v, size, half) => {
    const lo = -BEYOND + half, hi = size + BEYOND - half;
    return lo > hi ? size / 2 : clamp(v, lo, hi);
  };
  cam.x = fit(finite(cam.x, map.width / 2), map.width, hw);
  cam.y = fit(finite(cam.y, map.height / 2), map.height, hh);
}

function syncCursor(view) {
  const c = view.cursor;
  c.sx = clamp(finite(c.sx, view.rect.w / 2), 0, view.rect.w);
  c.sy = clamp(finite(c.sy, view.rect.h / 2), 0, view.rect.h);
  const w = toWorld(view, c.sx, c.sy);
  c.x = w.x;
  c.y = w.y;
}

// A neutral input state, with whatever the caller gave filled in. Fake states in tests can be sparse.
const NO_BUTTONS = Object.freeze({});
function tidyInput(s) {
  s = s || {};
  return {
    move: { x: finite(s.move && s.move.x), y: finite(s.move && s.move.y) },
    aim: { x: finite(s.aim && s.aim.x), y: finite(s.aim && s.aim.y) },
    pointer: s.pointer && Number.isFinite(s.pointer.x) && Number.isFinite(s.pointer.y) ? s.pointer : null,
    held: s.held || NO_BUTTONS,
    pressed: s.pressed || NO_BUTTONS,
    released: s.released || NO_BUTTONS,
    nav: s.nav || NO_BUTTONS,
    // What the pad's buttons are called, if the input says: 'xbox' | 'ps' | 'switch'.
    style: typeof s.style === 'string' ? s.style : null,
  };
}

const inRect = (r, x, y) => !!r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

// The part of the window the HUD leaves for the world, for the renderer's signs: its clear band,
// with the top moved down below the news column (layout.news) while news hangs there.
function clearOf(layout) {
  if (!layout || !layout.clear) return null;
  const c = { ...layout.clear };
  const n = layout.news;
  if (n && Number.isFinite(n.y) && Number.isFinite(n.h)) {
    const below = n.y + n.h + 4 * finite(layout.scale, 1);
    if (below > c.y) { c.h = Math.max(1, c.y + c.h - below); c.y = below; }
  }
  return c;
}

// What part of the HUD is under a point in the window, from hud.layout().
function hudUnder(layout, sx, sy, intermission) {
  if (!layout) return null;
  if (intermission) {
    for (const u of layout.upgrades || []) if (inRect(u, sx, sy)) return { type: 'upgrade', index: u.index };
    return null;
  }
  for (const c of layout.cards || []) if (inRect(c, sx, sy)) return { type: 'card', kind: c.kind, key: c.key, locked: !!c.locked };
  for (const p of layout.parties || []) if (inRect(p, sx, sy)) return { type: 'party', party: p.party };
  if (inRect(layout.action, sx, sy)) return { type: 'action' };
  if (inRect(layout.super, sx, sy)) return { type: 'super' };
  if (inRect(layout.minimap, sx, sy)) return { type: 'minimap' };
  for (const r of layout.blocks || [layout.panel]) if (inRect(r, sx, sy)) return { type: 'panel' };
  return null;
}

// The world point under a pixel of the minimap. Asks the real minimap if there is one; otherwise
// the map is fit inside the box, keeping its shape and centered, as terrain.thumbnail() does.
function minimapWorld(game, mm, rect, sx, sy) {
  if (mm && typeof mm.toWorld === 'function') {
    try {
      const w = mm.toWorld(rect, sx, sy);
      if (w && Number.isFinite(w.x) && Number.isFinite(w.y)) return w;
      if (w === null) return null;
    } catch { /* fall through to our own sums */ }
  }
  const map = game.map;
  const s = Math.min(rect.w / map.width, rect.h / map.height);
  if (!(s > 0)) return null;
  const ox = rect.x + (rect.w - map.width * s) / 2, oy = rect.y + (rect.h - map.height * s) / 2;
  return { x: clamp((sx - ox) / s, 0, map.width), y: clamp((sy - oy) / s, 0, map.height) };
}

// ------------------------------------------------------------------------------------------------
// What RT means right now. A pure function of the view and the game, so the hint line can ask too.
// The order is SPEC 7.2's, with one change: with a card in hand, RT on bare ground never sends the
// army off (a child aiming for a spot, or "selecting" a Hedgehog, would be very surprised). It
// explains instead.
//
//   { kind: 'build', key, spot }        build there; the card stays in hand
//   { kind: 'nospot', why }             a building card is in hand but the cursor is not on a spot
//                                       we can use. why: 'none' | 'taken' | 'mine' | 'notYours'
//                                       ('mine': our own building is there, likely just built)
//   { kind: 'wall', zone }              the Wall card is in hand, over a zone we may wall: wall it
//                                       (short of money too: the rules say so, as for a building)
//   { kind: 'nozone', zone, why }       the Wall card is in hand, but not over a zone we may wall.
//                                       why: 'none' (no zone here) | 'notYours' | 'walled' | 'noRoad'
//                                       ('ours': we walled it ourselves, likely just now)
//   { kind: 'unitcard' }                a unit card is in hand and the cursor is on the map: B, Y,
//                                       or X adds it to a party, so RT says so
//   { kind: 'confirm' }                 the barracks picker is open: send its troops down the road shown
//   { kind: 'card', card }              the cursor is on a card: pick it up
//   { kind: 'party', party }            the cursor is on a party badge: same as pressing its button
//   { kind: 'aim' }                     the cursor is on the action button: pick the action up
//   { kind: 'aimSuper' }                the cursor is on the super's badge: pick the super up (or set
//                                       it off at once, for one that works wherever the cursor is)
//   { kind: 'look' }                    the cursor is on the minimap: jump there
//   { kind: 'none' }                    the cursor is on the HUD, on nothing in particular
//   { kind: 'action' }                  the action is in hand: use it at the cursor
//   { kind: 'super' }                   the super is in hand: set it off at the cursor
//   { kind: 'barracks', building }      the cursor is on one of our barracks: open its picker
//   { kind: 'dungeon', dungeon, party, state, owner, opensIn }
//                                       the cursor is on a dungeon's door (nothing in hand): send a
//                                       party (or all three) into it. state: 'open' (in they go: it
//                                       is open, or busy with our own units), 'busy' (owner's units
//                                       are in there, so ours wait by the door), or 'shut' (it is
//                                       restocking, and opens in opensIn seconds; ours wait)
//   { kind: 'order', party }            send a party (or all three, when party is null) to the cursor
// ------------------------------------------------------------------------------------------------

export function rtMeaning(view, game) {
  const p = view.player === null || view.player === undefined ? null : game.players[view.player];
  if (!p || !p.alive || game.phase !== 'fight') return { kind: 'none' };
  const hov = view.hoverHud;
  const armed = view.armed;
  if (isWallCard(armed) && !hov) return wallMeaning(view, game, p);
  if (armed && armed.kind === 'building' && !hov && view.hoverSpot >= 0 && game.canBuild(p.id, view.hoverSpot)) {
    return { kind: 'build', key: armed.key, spot: view.hoverSpot };
  }
  if (view.picker && view.picker.kind === 'barracks') return { kind: 'confirm' };
  if (hov) {
    if (hov.type === 'card') return { kind: 'card', card: { kind: hov.kind, key: hov.key, locked: hov.locked } };
    if (hov.type === 'party') return { kind: 'party', party: hov.party };
    if (hov.type === 'action') return { kind: 'aim' };
    if (hov.type === 'super' && superOn(p)) return { kind: 'aimSuper' };
    if (hov.type === 'minimap') return { kind: 'look' };
    return { kind: 'none' };
  }
  if (armed && armed.kind === 'building') {
    const spot = view.hoverSpot >= 0 ? game.spots[view.hoverSpot] : null;
    let why = 'none';
    if (spot && spot.building !== null) {
      const b = game.buildingById(spot.building);
      why = b && b.owner === p.id ? 'mine' : 'taken';
    } else if (spot) why = 'notYours';
    return { kind: 'nospot', why };
  }
  if (armed && armed.kind === 'unit') return { kind: 'unitcard' };
  if (view.aiming) return { kind: view.aimingSuper ? 'super' : 'action' };
  if (!armed && view.hoverBuilding !== null) {
    const b = game.buildingById(view.hoverBuilding);
    if (b && b.owner === p.id && b.kind === 'barracks') return { kind: 'barracks', building: b.id };
  }
  const party = view.party === null || view.party === undefined ? null : view.party;
  const d = !armed && Number.isInteger(view.hoverDungeon) && game.dungeons ? game.dungeons[view.hoverDungeon] : null;
  if (d) {
    const state = d.state === 'shut' ? 'shut' : d.state === 'busy' && d.owner !== p.id ? 'busy' : 'open';
    return { kind: 'dungeon', dungeon: d.index, party, state, owner: state === 'busy' ? d.owner : null, opensIn: state === 'shut' ? Math.max(1, Math.ceil(finite(d.shutLeft))) : 0 };
  }
  return { kind: 'order', party };
}

// The dungeon whose door is within the rules' reach of a world point (an order there goes in), or
// null. The same test the rules make, so the words never promise what the order will not do.
export function dungeonUnder(game, x, y) {
  if (!game.dungeons || !game.dungeons.length || typeof game.dungeonNear !== 'function') return null;
  // The rules keep an order 30 inside the map's edge before they look for a door.
  const W = game.map.width, H = game.map.height;
  const d = game.dungeonNear(clamp(x, 30, W - 30), clamp(y, 30, H - 30), RULES.dungeon.radius);
  return d ? d.index : null;
}

// The Wall card on the map: the zone under the cursor, and whether we may wall it. Short of money
// it still says yes, so RT asks and the rules' "Not enough Acorns" answers, as for a building.
function wallMeaning(view, game, p) {
  const zi = view.hoverZone;
  const z = zi === null || zi === undefined ? null : game.zones[zi];
  if (!z) return { kind: 'nozone', zone: null, why: 'none' };
  const can = game.canWall(p.id, z.index);
  if (can.ok || can.reason === 'gold') return { kind: 'wall', zone: z.index };
  const w = can.reason === 'walled' ? (game.walls || []).find((x) => x && x.id === z.wall) : null;
  const why = w && w.owner === p.id ? 'ours' : can.reason === 'walled' ? 'walled' : z.owner !== p.id ? 'notYours' : can.reason === 'zone' ? 'noRoad' : 'notYours';
  return { kind: 'nozone', zone: z.index, why };
}

// ------------------------------------------------------------------------------------------------
// The hint line: what the buttons do right now, most important first.
// Gives [{ buttons: ['rt'], text, rank }]. rank 0 matters most; the HUD drops the highest ranks
// first when the line will not fit. buttons are names for drawGlyph.
// ------------------------------------------------------------------------------------------------

export function hintFor(view, game) {
  const out = [];
  const add = (buttons, text, rank) => { if (text) out.push({ buttons, text, rank }); };
  const p = view.player === null || view.player === undefined ? null : game.players[view.player];
  if (!p) return out;
  const f = FACTIONS[p.faction];
  const actName = f ? f.action.name : 'Action';
  if (game.phase === 'over') return out;
  if (!p.alive) {
    add([], refusal('dead'), 0);
    add(['move'], HINT_WORDS.lookAround, 1);
    return out;
  }
  if (game.phase === 'intermission') {
    if (p.picked || !p.offers || !p.offers.length) return out;
    add(['rt', 'a'], HINT_WORDS.take, 0);
    add(['lb', 'rb'], HINT_WORDS.cards, 1);
    return out;
  }

  const m = view.rtWill || rtMeaning(view, game);
  const rt = rtText(m, view, game, actName);
  const picker = view.picker;
  const armed = view.armed;
  const ready = p.action.cooldown <= 0;

  // The "where" buttons, while they matter: R3 when there is trouble, L3 just after a jump away
  // (or a move to a friend's couch), and the left stick when nothing of ours is in the window.
  const recent = (at, secs) => view.time - finite(at, -99) < secs;
  const where = (rank) => {
    if (view.alerts.some((a) => a.t < LIFE.alert)) add(['r3'], HINT_WORDS.goSee, rank);
    if (recent(view.exiledAt, RECENT.couch)) add(['l3'], HINT_WORDS.newHome, rank + 0.1);
    else if (recent(view.jumpedAt, RECENT.jump)) add(['l3'], HINT_WORDS.goHome, rank + 0.1);
  };
  // Last on the line, and first to go when it is crowded.
  const lookAround = () => { if (view.away) add(['move'], HINT_WORDS.lookAround, 6); };
  // An action with a ring lands at the cursor, so its words say "here": a child who reads only
  // the name fires it at home.
  const action = (rank) => add(['a'], ready ? (finite(p.action.radius) > 0 ? HINT_WORDS.fire(actName) : actName) : HINT_WORDS.soon(actName), ready ? rank : rank + 2);
  // The super, right after the action, but only once its card is taken and only while it is
  // ready: it comes back so slowly that "soon" would sit on the line for minutes. One that lands
  // where you point says "here" only where it would catch something.
  const sup = superOf(p);
  const superHint = (rank) => {
    if (!sup || !superOn(p) || p.super.cooldown > 0) return;
    add(['super'], superWords(view, game, p), rank);
  };

  if (picker && picker.kind === 'party') {
    // An empty party has nothing to march, so the line does not offer it.
    const party = p.parties[picker.party];
    if (party && !empty(party)) add([PARTY_BUTTONS[picker.party]], HINT_WORDS.march, 0);
    if (picker.routes.length > 1) add(['lb', 'rb'], HINT_WORDS.changeRoad, 1);
    add(['rt'], rt, 2);
    add(['lt'], HINT_WORDS.neverMind, 3);
    return out;
  }
  if (picker && picker.kind === 'barracks') {
    add(['rt'], rt, 0);
    if (picker.options.length > 1) add(['lb', 'rb'], HINT_WORDS.changeRoad, 1);
    add(['b', 'y', 'x'], HINT_WORDS.feed, 2);
    add(['lt'], HINT_WORDS.neverMind, 3);
    return out;
  }
  if (view.aiming) {
    add(['rt'], rt, 0);
    add(['lt'], HINT_WORDS.putAway, 1);
    return out;
  }
  if (armed && armed.kind === 'building') {
    add(['rt'], rt, 0);
    add(['lt'], HINT_WORDS.putAway, 1);
    add(['lb', 'rb'], HINT_WORDS.otherCards, 2);
    return out;
  }
  if (armed && armed.kind === 'unit') {
    add(['b', 'y', 'x'], HINT_WORDS.recruit(thingName(game, p.id, 'unit', armed.key)), 0);
    add(['lt'], HINT_WORDS.putAway, 1);
    // On the map, RT only says "use B, Y, or X", which the first part already does.
    add(['rt'], m.kind === 'unitcard' || m.kind === 'order' ? '' : rt, 2);
    add(['lb', 'rb'], HINT_WORDS.otherCards, 3);
    return out;
  }
  if (view.party !== null && view.party !== undefined) {
    add(['rt'], rt, 0);
    add([PARTY_BUTTONS[view.party]], HINT_WORDS.pickRoad, 1);
    add(['lt'], HINT_WORDS.letGo(partyLabel(view, view.party)), 2);
    where(2.5);
    action(3);
    superHint(3.5);
    lookAround();
    return out;
  }
  // Nobody in any party yet: sending or marching can only be refused, so the line leads to a card
  // (the one RB would pick, which is a unit while every party is empty).
  if (p.parties.every(empty)) {
    const next = nextCard(view, game, 1);
    if (next) add(['lb', 'rb'], HINT_WORDS.pickNamed(thingName(game, p.id, next.kind, next.key)), 0);
    if (m.kind !== 'order' && m.kind !== 'dungeon') add(['rt'], rt, 1);
    where(1.5);
    action(2);
    superHint(2.5);
    lookAround();
    return out;
  }
  // Just after a march, the party buttons come first: RT now would call the marchers back.
  if (recent(view.marchedAt, RECENT.march)) {
    add(['b', 'y', 'x'], HINT_WORDS.pickParty, 0);
    add(['rt'], rt, 1);
  } else {
    add(['rt'], rt, 0);
    // Once in a game, on a map with doors: there is loot behind them, and RT on one sends them in.
    if (view.lesson === 'dungeons') add(['rt'], HINT_WORDS.dungeonLesson, 0.5);
    add(['b', 'y', 'x'], HINT_WORDS.pickParty, 1);
  }
  where(1.5);
  action(2);
  superHint(2.5);
  add(['lb', 'rb'], HINT_WORDS.pickCard, 3);
  lookAround();
  return out;
}

// What the super's button (or RT, with it in hand) would do at the cursor, in words.
function superWords(view, game, p) {
  const sup = superOf(p);
  if (!sup) return '';
  if (!superHere(p)) {
    const idle = superIdle(game, p);
    return idle === 'ours' ? HINT_WORDS.outOurs(sup.name) : idle === 'theirs' ? HINT_WORDS.outTheirs(sup.name) : sup.name;
  }
  if (superCatches(game, p, view.cursor.x, view.cursor.y)) return HINT_WORDS.fire(sup.name);
  if (flier(sup)) return tooFar(game, p, view.cursor.x, view.cursor.y) ? HINT_WORDS.tooFar(sup.name) : HINT_WORDS.fireOver(sup.name);
  return HINT_WORDS.fireAt(sup.name);
}

function rtText(m, view, game, actName) {
  const pid = view.player;
  const sup = superOf(game.players[pid]);
  switch (m.kind) {
    case 'build': return HINT_WORDS.build(thingName(game, pid, 'building', m.key));
    case 'nospot': return m.why === 'taken' ? HINT_WORDS.taken : m.why === 'mine' ? HINT_WORDS.another : m.why === 'notYours' ? HINT_WORDS.notYours : HINT_WORDS.glowing;
    case 'wall': return HINT_WORDS.wallHere;
    case 'nozone': return m.why === 'notYours' ? HINT_WORDS.zoneNotYours : m.why === 'walled' ? HINT_WORDS.walled : m.why === 'ours' ? HINT_WORDS.anotherZone : m.why === 'noRoad' ? HINT_WORDS.noRoad : HINT_WORDS.wallPoint;
    case 'aimSuper': return sup ? (superHere(game.players[pid]) ? HINT_WORDS.aim(sup.name) : superWords(view, game, game.players[pid])) : '';
    case 'super': return superWords(view, game, game.players[pid]);
    case 'unitcard': return '';
    case 'confirm': return HINT_WORDS.sendThere;
    case 'card': {
      const name = thingName(game, pid, m.card.kind, m.card.key);
      return m.card.locked ? HINT_WORDS.locked(name) : HINT_WORDS.holdCard(name);
    }
    case 'party': {
      if (view.armed && view.armed.kind === 'unit') return HINT_WORDS.recruitTo(thingName(game, pid, 'unit', view.armed.key), partyLabel(view, m.party));
      if (view.picker && view.picker.kind === 'party' && view.picker.party === m.party) return HINT_WORDS.march;
      return HINT_WORDS.pickPartyN(partyLabel(view, m.party));
    }
    case 'aim': return HINT_WORDS.aim(actName);
    case 'look': return HINT_WORDS.look;
    case 'action': return HINT_WORDS.fire(actName);
    case 'barracks': {
      const b = game.buildingById(m.building);
      return HINT_WORDS.pointBarracks(b ? thingName(game, pid, 'building', b.kind) : 'Barracks');
    }
    case 'dungeon': {
      if (m.state === 'shut') return HINT_WORDS.delveShut(m.opensIn);
      if (m.state === 'busy') return HINT_WORDS.delveBusy(colorName(game, m.owner) || 'Somebody');
      const d = game.dungeons[m.dungeon];
      const name = d ? d.name : 'the dungeon';
      return m.party !== null ? HINT_WORDS.delveParty(partyLabel(view, m.party), name) : HINT_WORDS.delveAll(name);
    }
    case 'order': {
      if (view.picker && view.picker.kind === 'party') return HINT_WORDS.goCursor;
      if (m.party !== null) return HINT_WORDS.sendParty(partyLabel(view, m.party));
      // With a party out on a road, RT turns it round: say "call", not "send".
      const p = game.players[pid];
      return p && p.parties.some((q) => q.state === 'marching' && q.count > 0) ? HINT_WORDS.callAll : HINT_WORDS.sendAll;
    }
    default: return '';
  }
}

// How far along a road (or a barracks' way) it parts from every other choice in its list: the
// first point more than ROAD_APART from all of them, in world units. 0 when it is alone.
const parted = new WeakMap();
function partsAt(choice, list) {
  const others = list.filter((o) => o !== choice && o && o.points && o.points.length > 1);
  if (!others.length) return 0;
  const memo = parted.get(choice);
  if (memo && memo.n === others.length) return memo.d;
  const pts = choice.points;
  let walked = 0, found = 0;
  outer: for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    for (let t = 0; t < len; t += 25) {
      const x = a.x + ((b.x - a.x) * t) / len, y = a.y + ((b.y - a.y) * t) / len;
      if (others.every((o) => nearestOnPolyline(o.points, x, y, o.cum || undefined).dist > ROAD_APART)) { found = walked + t; break outer; }
    }
    walked += len;
  }
  parted.set(choice, { n: others.length, d: found });
  return found;
}

// ------------------------------------------------------------------------------------------------
// The controller
// ------------------------------------------------------------------------------------------------

export function createController(game, { player, device = 'kbm', rect, hud = null, sfx = null, minimap = null, coach: coaching = true } = {}) {
  const view = makeView(player, device, rect);
  const me = () => game.players[view.player] || null;
  const say = (name) => { if (typeof sfx === 'function') { try { sfx(name); } catch { /* sound is optional */ } } };
  let lastPhase = game.phase;
  let lastCooldown = me() ? me().action.cooldown : 0;
  let lastSuperCd = me() && me().super ? me().super.cooldown : 0;
  let superNews = false;         // the super's card was just taken: say so when the round starts
  let dragLook = false;          // RT went down on the minimap and is still held
  let lastPointer = null;        // where the mouse was last frame, in page px
  let mouseLed = false;          // the mouse moved the cursor last (so it may push the window's edge)
  let savedCam = null;           // where the window was before a picker moved it to show a road
  // The first-game coach. It stays quiet for a player who already has somebody in a party.
  // said: the lesson showing now, so the next one (or the end of the lessons) can take it down.
  const coach = { step: 0, party: 0, recruited: false, said: '', done: !coaching || game.round > 1 || !me() || !me().parties.every(empty) };
  // The hint line's one lesson about dungeons (view.lesson): shown, seconds it has shown so far.
  // Done once it has shown its time, or once a party of ours is sent into a dungeon.
  const lesson = { shown: 0, done: !coaching || !(game.dungeons && game.dungeons.length) };
  // Our trips into dungeons: dungeon index -> the parties already said to have gone in, so the news
  // says each once a trip, and the loot says who found it. The 'enter' news is said once a step.
  const trips = new Map();
  const entered = new Set();
  // Doors somebody else is in, whose news our parties sent there have had (othersNews).
  const told = new Set();
  let landSaid = false;          // the terrain effect's first toast is said once a game
  const word = (button) => buttonWord(glyphKind(view), button);
  const pname = (i) => partyLabel(view, i);

  // Input.poll says whether the mouse moved. A hand-made state may not, so then we look ourselves.
  const pointerMoved = (pt) => pt.moved === true
    || (pt.moved === undefined && (!lastPointer || lastPointer.x !== pt.x || lastPointer.y !== pt.y));

  // Start looking at home, with the cursor in the middle of the world we can see. The first press
  // of LB or RB picks up the first unit card.
  view.lastCard = Math.max(0, cardList(game, view.player).findIndex((c) => c.kind === 'unit'));
  view.cam.zoom = zoomFor(view, getLayout());
  view.cursor.sx = view.rect.w / 2;
  view.cursor.sy = view.rect.h / 2;
  lookHome(true);
  {
    const C = (getLayout() || {}).clear;
    if (C) view.cursor.sy = C.y + C.h / 2;
  }
  syncCursor(view);

  // The box round home: our keep (or the one we sleep at) and its zone's build spots, padded.
  function homeBox() {
    const p = me();
    const keep = p ? game.buildingById(p.home) || game.buildingById(p.keep) || game.slotKeeps?.[p.slot] : null;
    if (!keep) return null;
    const zone = game.zones.find((z) => z.home === keep.owner);
    // The keep's picture stands up from its foot. Counting part of it keeps a top seat's keep from
    // hiding under the top bar; counting all of it would push its far spots under the bottom strip.
    const pts = [keep, { x: keep.x, y: keep.y - KEEP_TOP }, ...((zone && zone.spots) || []).map((i) => game.spots[i]).filter(Boolean)];
    const x0 = Math.min(...pts.map((q) => q.x)) - HOME_PAD, x1 = Math.max(...pts.map((q) => q.x)) + HOME_PAD;
    const y0 = Math.min(...pts.map((q) => q.y)) - HOME_PAD, y1 = Math.max(...pts.map((q) => q.y)) + HOME_PAD;
    return { keep, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  }

  // The window goes home. With the HUD's clear band (the world between its top and bottom bands),
  // the keep and its spots sit in the middle of that band, and fit picks the zoom step that shows
  // all of them. Without a HUD, the keep sits in the middle of the window.
  function lookHome(fit = false) {
    const B = homeBox();
    const L = getLayout();
    const C = L && L.clear;
    if (!B) { view.cam.x = game.map.width / 2; view.cam.y = game.map.height / 2; }
    else if (!C) { view.cam.x = B.keep.x; view.cam.y = B.keep.y; }
    else {
      if (fit) {
        view.zoomStep = 1;
        const z = zoomFor(view, L);
        if (B.w * z > C.w || B.h * z > C.h) view.zoomStep = 0;
      }
      view.cam.zoom = zoomFor(view, L);
      view.cam.x = B.cx;
      view.cam.y = B.cy - (C.y + C.h / 2 - view.rect.h / 2) / view.cam.zoom;
    }
    clampCam(view, game.map);
  }

  function jumpTo(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    savedCam = null;   // the player chose where to look, so a picker closing leaves it there
    view.cam.x = x;
    view.cam.y = y;
    clampCam(view, game.map);
    syncCursor(view);
  }

  // Two kinds of toast. 'news' hangs in a column under the money. 'no' is a refusal: only the
  // newest is kept, it is short, and the HUD shows it in the hint box, where the child is reading.
  function addToast(text, kind = 'news', life = 0) {
    if (!text) return;
    if (kind === 'no') {
      view.toasts = view.toasts.filter((t) => t.kind !== 'no');
      view.toasts.push({ text, t: 0, kind: 'no', life: LIFE.no });
      return;
    }
    const same = view.toasts.findIndex((t) => t.text === text);
    if (same >= 0) view.toasts.splice(same, 1);
    view.toasts.push({ text, t: 0, kind: 'news', life: life || LIFE.toast });
    let news = view.toasts.filter((t) => t.kind !== 'no').length;
    while (news-- > MAX_TOASTS) view.toasts.splice(view.toasts.findIndex((t) => t.kind !== 'no'), 1);
  }
  const clearRefusals = () => { view.toasts = view.toasts.filter((t) => t.kind !== 'no'); };

  // A refusal we spotted ourselves: a toast and the same "nope" sound the sim's denied event makes.
  function refuse(text) {
    addToast(text, 'no');
    say('denied');
  }

  // In a short window, a picker moves the window to show the road being picked (the window would
  // otherwise show the keep, with the road running under the banner), and puts it back after.
  function framePicker() {
    const pk = view.picker;
    const L = pk && getLayout();
    const C = L && L.clear;
    if (!C || C.h >= SHORT_BAND) return;
    const list = pk.kind === 'party' ? pk.routes : pk.options;
    const choice = list[pk.index];
    const pts = choice && choice.points;
    if (!pts || pts.length < 2) return;
    if (!savedCam) savedCam = { x: view.cam.x, y: view.cam.y, step: view.zoomStep };
    // Roads often share their first stretch out of the gate. The window goes to just past where
    // this one parts from the others, so stepping through them shows a different road each time.
    const total = finite(choice.length, polylineLength(pts));
    const d = clamp(partsAt(choice, list) + 150, Math.min(ROAD_LOOK, total), Math.max(ROAD_LOOK, total - 100));
    const at = pointAlong(pts, d, choice.cum || undefined);
    // The road goes in the middle of what the banner leaves of the clear band.
    const top = L.banner ? Math.max(C.y, L.banner.y + L.banner.h) : C.y;
    view.zoomStep = 0;
    view.cam.zoom = zoomFor(view, L);
    view.cam.x = at.x;
    view.cam.y = at.y - ((top + C.y + C.h) / 2 - view.rect.h / 2) / view.cam.zoom;
    clampCam(view, game.map);
    syncCursor(view);
  }

  // Closes a picker, and puts the window back where it was if the picker moved it. An order given
  // from the picker leaves the window where the player was pointing (restore false).
  function closePicker(restore = true) {
    view.picker = null;
    if (savedCam && restore) {
      view.zoomStep = savedCam.step;
      view.cam.zoom = zoomFor(view, getLayout());
      view.cam.x = savedCam.x;
      view.cam.y = savedCam.y;
      clampCam(view, game.map);
      syncCursor(view);
    }
    savedCam = null;
  }

  function info(extra = {}) {
    const p = me();
    const out = { faction: p ? p.faction : null, ...extra };
    // Refusals that name a party use this view's name for it.
    if (Number.isInteger(out.party)) out.partyLabel = pname(out.party);
    return out;
  }

  function getLayout() {
    if (!hud || typeof hud.layout !== 'function') return null;
    try { return hud.layout(view, game); } catch { return null; }
  }

  // ---- things the buttons do -------------------------------------------------------------------

  function arm(kind, key) {
    const cards = cardList(game, view.player);
    const i = cards.findIndex((c) => c.kind === kind && c.key === key);
    if (i < 0) return false;
    view.armed = { kind, key };
    view.aiming = false;
    view.aimingSuper = false;
    if (view.picker) closePicker();
    view.lastCard = i;
    view.freshFirst = false;
    return true;
  }

  function putAway() {
    view.armed = null;
    view.aiming = false;
    view.aimingSuper = false;
  }

  // LB, RB, and the D-pad's left and right: the card before or after, or the picker's choices.
  function step(dir) {
    const pk = view.picker;
    if (pk) {
      const list = pk.kind === 'party' ? pk.routes : pk.options;
      if (list.length > 1) {
        pk.index = (pk.index + dir + list.length) % list.length;
        say('ui_move');
        framePicker();
      }
      return;
    }
    const next = nextCard(view, game, dir);
    if (next) {
      arm(next.kind, next.key);
      say('ui_move');
    }
  }

  function pickCard(card) {
    if (card.locked) { refuse(refusal('locked', info({ key: card.key }))); return; }
    if (view.armed && view.armed.kind === card.kind && view.armed.key === card.key) return;
    arm(card.kind, card.key);
    say('ui_pick');
  }

  function openPartyPicker(i) {
    const p = me();
    putAway();
    view.party = i;
    const routes = game.routesFor(view.player);
    if (!routes.length) { closePicker(); refuse(UI_WORDS.noRoads); return; }
    const party = p.parties[i];
    let index = routes.findIndex((r) => r.id === party.lastRoute);
    if (index < 0) index = routes.findIndex((r) => r.id === party.route);
    view.picker = { kind: 'party', party: i, routes, index: Math.max(0, index) };
    say('ui_pick');
    framePicker();
  }

  // A barracks picks a road the same way a party does, out of the same roads (game.routesFor), so
  // a child learns one picker. Each is drawn from the barracks itself, the way its troops will
  // walk it: by road to the nearest bit of that road, then along it (as the rules send them).
  function barracksOptions(b) {
    return game.routesFor(view.player).map((r) => {
      let points = r.points;
      try { points = game.nav.joinRoute(r, b).points; } catch { /* the road from the gate will do */ }
      return { id: r.id, name: r.name, target: r.target, route: r, points };
    });
  }

  function openBarracksPicker(id) {
    const b = game.buildingById(id);
    if (!b || b.owner !== view.player || b.kind !== 'barracks') return false;
    const options = barracksOptions(b);
    if (!options.length) { refuse(UI_WORDS.noRoads); return false; }
    // It starts on the road the troops take now, or at least on a road to the keep they go to.
    const road = barracksRoad(game, view.player, b);
    let index = road ? options.findIndex((o) => o.id === road.id) : -1;
    if (index < 0 && b.assign && b.assign.mode === 'route') index = options.findIndex((o) => o.target === b.assign.target);
    putAway();
    view.picker = { kind: 'barracks', building: b.id, options, index: Math.max(0, index) };
    say('ui_pick');
    framePicker();
    return true;
  }

  // The world moves on: a fallen barracks closes its picker, and a road to a fallen keep goes away.
  function refreshPicker() {
    const pk = view.picker;
    if (!pk) return;
    if (pk.kind === 'barracks') {
      const b = game.buildingById(pk.building);
      if (!b || b.dead || b.owner !== view.player) { closePicker(); return; }
      const routes = game.routesFor(view.player);
      if (routes.length !== pk.options.length || routes.some((r, i) => r.id !== pk.options[i].id)) {
        const was = pk.options[pk.index] && pk.options[pk.index].id;
        pk.options = barracksOptions(b);
        if (!pk.options.length) { closePicker(); return; }
        pk.index = Math.max(0, pk.options.findIndex((o) => o.id === was));
      }
      return;
    }
    const routes = game.routesFor(view.player);
    if (routes.length !== pk.routes.length || routes.some((r, i) => r !== pk.routes[i])) {
      const was = pk.routes[pk.index] && pk.routes[pk.index].id;
      if (!routes.length) { closePicker(); return; }
      pk.routes = routes;
      pk.index = Math.max(0, routes.findIndex((r) => r.id === was));
    }
  }

  function send(cmd, words = {}) {
    const res = game.command(view.player, cmd);
    if (!res || !res.ok) addToast(refusal(res ? res.reason : 'bad', info(words)), 'no');
    return !!(res && res.ok);
  }

  const buildingName = (b) => thingName(game, view.player, 'building', b ? b.kind : 'barracks');

  function recruit(key, i) {
    const p = me();
    if (!p.unlocked[key]) { refuse(refusal('locked', info({ key }))); return; }
    if (!send({ type: 'recruit', unit: key, party: i }, { party: i, key })) return;
    if (!coach.recruited) { coach.recruited = true; coach.party = i; }
    // Out on the map, a party does not wait for its new member, and nothing on the map says so.
    if (p.parties[i].state !== 'home') addToast(UI_WORDS.waits(thingName(game, p.id, 'unit', key), word(PARTY_BUTTONS[i])));
  }

  function march() {
    const pk = view.picker;
    const route = pk.routes[pk.index];
    if (!route) return;
    const marched = send({ type: 'march', party: pk.party, route: route.id }, { party: pk.party });
    const party = me().parties[pk.party];
    // Marched, or there was nobody to march: either way the picker is done with. Left open on an
    // empty party, LB and RB would change roads, and a child hunting for a unit card would be stuck.
    if (marched || empty(party)) {
      closePicker();
      view.party = null;
    }
    if (marched) {
      view.marchedAt = view.time;
      coach.done = true;
      // Off they go, and off goes the window's attention: say where to, so the child knows it worked.
      const who = route.target !== null && route.target !== undefined ? colorName(game, route.target) : '';
      if (who) addToast(UI_WORDS.marched(pname(pk.party), who));
    }
  }

  // B, Y, or X.
  function pressParty(i) {
    if (view.armed && view.armed.kind === 'unit') { recruit(view.armed.key, i); return; }
    const pk = view.picker;
    if (pk && pk.kind === 'barracks') {
      if (send({ type: 'assign', building: pk.building, mode: 'party', party: i }, { party: i })) {
        const b = game.buildingById(pk.building);
        closePicker();
        say('ui_pick');
        addToast(UI_WORDS.barracksFeeds(buildingName(b), pname(i)));
      }
      return;
    }
    if (pk && pk.kind === 'party' && pk.party === i) { march(); return; }
    // Nobody in it and nobody out: its roads could only be refused, so say what to do instead.
    const party = me().parties[i];
    if (party && empty(party)) { refuse(UI_WORDS.emptyParty(pname(i), word(PARTY_BUTTONS[i]))); return; }
    openPartyPicker(i);
  }

  function fireAction() {
    const c = view.cursor;
    const p = me();
    const act = FACTIONS[p.faction].action;
    const name = act.name;
    // An action with a ring that has nobody in it is spent for nothing. Say so, kindly. One that
    // mends friends under it (Rainbow) catches them too.
    const r = finite(p.action.radius);
    const mends = finite(act.mend) > 0;
    const someone = !(r > 0) || game.units.some((u) => u && !u.dead && (mends || u.team !== p.team) && Math.hypot(u.x - c.x, u.y - c.y) <= r + finite(u.radius));
    if (send({ type: 'action', x: c.x, y: c.y })) {
      // The action was in hand, so it is spent. A super in hand stays there.
      if (!view.aimingSuper) view.aiming = false;
      // "It is ready" is old news now.
      const ready = toast('ready', { name });
      view.toasts = view.toasts.filter((t) => t.text !== ready);
      if (!someone) addToast(UI_WORDS.caught(name, mends));
    }
  }

  // The super's button, or RT with the super in hand. While its card is not taken, nothing at all.
  // One that lands where you point, pointed where it would catch nothing, is not spent: it would
  // be minutes before it came back (a child presses Back to back out of a picker, at home). Nor is
  // one that works on units, with nobody out for it.
  function fireSuper() {
    const p = me();
    if (!superOn(p)) return;
    const c = view.cursor;
    const s = superOf(p);
    const idle = p.super.cooldown <= 0 ? superIdle(game, p) : null;
    if (idle) { refuse(idle === 'theirs' ? UI_WORDS.superNoFoes(s.name) : UI_WORDS.superNobody(s.name)); return; }
    if (p.super.cooldown <= 0 && !superCatches(game, p, c.x, c.y)) {
      refuse(!flier(s) ? UI_WORDS.superMisses(s.name) : tooFar(game, p, c.x, c.y) ? UI_WORDS.superTooFar(s.name) : UI_WORDS.superMissesWay(s.name));
      return;
    }
    if (send({ type: 'super', x: c.x, y: c.y })) {
      if (view.aimingSuper) { view.aiming = false; view.aimingSuper = false; }
      const ready = toast('ready', { name: superOf(p).name });
      view.toasts = view.toasts.filter((t) => t.text !== ready);
    }
  }

  function pressRT() {
    const m = rtMeaning(view, game);
    const c = view.cursor;
    switch (m.kind) {
      case 'build':
        // It worked, so any "point at a glowing spot" still showing is old news.
        if (send({ type: 'build', kind: m.key, spot: m.spot }, { key: m.key })) clearRefusals();
        return;
      case 'nospot':
        refuse(m.why === 'taken' ? UI_WORDS.taken : m.why === 'mine' ? UI_WORDS.mine : m.why === 'notYours' ? refusal('spot', info()) : UI_WORDS.noSpot);
        return;
      case 'wall':
        // Like a building: it worked, so the card stays in hand and old refusals go.
        if (send({ type: 'wall', zone: m.zone }, { key: 'wall' })) clearRefusals();
        return;
      case 'nozone':
        refuse(m.why === 'notYours' ? refusal('zone', info()) : m.why === 'walled' ? refusal('walled', info()) : m.why === 'ours' ? UI_WORDS.ourWall : m.why === 'noRoad' ? UI_WORDS.noRoad : UI_WORDS.noZone);
        return;
      case 'unitcard': {
        const [b, y, x] = PARTY_BUTTONS.map(word);
        refuse(UI_WORDS.unitCard(`${b}, ${y}, or ${x}`));
        return;
      }
      case 'confirm': {
        const pk = view.picker;
        const o = pk.options[pk.index];
        if (o && send({ type: 'assign', building: pk.building, mode: 'route', route: o.id })) {
          const b = game.buildingById(pk.building);
          closePicker();
          say('ui_pick');
          addToast(UI_WORDS.barracksDown(buildingName(b), o.name, colorName(game, o.target)));
        }
        return;
      }
      case 'card': pickCard(m.card); return;
      case 'party': pressParty(m.party); return;
      case 'aim':
        if (me().action.cooldown > 0) { refuse(refusal('cooldown', info())); return; }
        putAway();
        view.aiming = true;
        say('ui_pick');
        return;
      case 'aimSuper':
        if (me().super.cooldown > 0) { refuse(refusal('cooldown', info())); return; }
        // Nothing to aim: a click on its badge sets it off, like a button.
        if (!superHere(me())) { fireSuper(); return; }
        putAway();
        view.aiming = true;
        view.aimingSuper = true;
        say('ui_pick');
        return;
      case 'look': lookAtMinimap(); dragLook = true; return;
      case 'action': fireAction(); return;
      case 'super': fireSuper(); return;
      case 'barracks': openBarracksPicker(m.building); return;
      // An order at a door goes into its dungeon (the rules say so); otherwise it is an order.
      case 'dungeon':
      case 'order': {
        // Which parties were out on a road: an order turns them round, and that should not be a surprise.
        const p = me();
        // Nobody in any party, but barracks troops are out: they are not sent anywhere (they
        // follow their barracks' road), and "Recruit somebody first" would puzzle a child
        // watching their own troops walk past. Say why, and how to move them.
        if (m.party === null && p.parties.every(empty) && game.units.some((u) => u && !u.dead && u.owner === p.id && u.source !== null && u.source !== undefined && u.party === null)) {
          const name = thingName(game, p.id, 'building', 'barracks');
          refuse(UI_WORDS.troopsOwnRoad(name));
          addToast(UI_WORDS.barracksChange(name, glyphKind(view) === 'kbm' ? null : word('rt')));
          return;
        }
        const was = p.parties.map((q) => q.state === 'marching' && q.count > 0);
        if (!send({ type: 'order', party: m.party, x: c.x, y: c.y }, { party: m.party })) return;
        closePicker(false);
        const turned = [0, 1, 2].filter((i) => was[i] && (m.party === null || m.party === i) && p.parties[i].state !== 'marching');
        if (turned.length) addToast(UI_WORDS.stopped(turned.map(pname)));
        // A door they cannot go in yet, or nobody sent who could open it: they wait by it, and
        // the news says so, once the hint line has moved on with the cursor.
        if (m.kind === 'dungeon') {
          const who = m.party === null ? 'Your parties' : `Party ${pname(m.party)}`;
          if (!canDelve(p, m)) addToast(UI_WORDS.noFighter(who, m.party === null));
          else if (m.state !== 'open') addToast(m.state === 'shut' ? UI_WORDS.waitShut(who) : UI_WORDS.waitBusy(who, colorName(game, m.owner)));
        }
        return;
      }
      default:
    }
  }

  // True if a party sent into dungeon m (rtWill) has a unit that can fight its monster, or ours are
  // in there already for the rest to follow. Only bought party units go in (dungeons.js).
  function canDelve(p, m) {
    const d = game.dungeons && game.dungeons[m.dungeon];
    if (d && d.state === 'busy' && d.owner === p.id) return true;
    const units = FACTIONS[p.faction].units;
    const list = m.party === null ? [0, 1, 2] : [m.party];
    if (list.some((i) => p.parties[i].reserve.some((key) => fightsMonsters(units[key])))) return true;
    return game.units.some((u) => u && !u.dead && u.owner === p.id && list.includes(u.party) && u.def.buyable && !u.def.tags.includes('summon') && fightsMonsters(u.def));
  }

  function pressLT() {
    if (view.armed || view.aiming) { putAway(); say('ui_back'); return; }
    if (view.picker) {
      // One press of B picked the party and opened its roads, so one press of LT lets both go.
      if (view.picker.kind === 'party') view.party = null;
      closePicker();
      say('ui_back');
      return;
    }
    if (view.party !== null) { view.party = null; say('ui_back'); }
  }

  function lookAtMinimap() {
    const layout = getLayout();
    if (!layout || !layout.minimap) return;
    const r = layout.minimap;
    const abs = { x: view.rect.x + r.x, y: view.rect.y + r.y, w: r.w, h: r.h };
    const mm = typeof minimap === 'function' ? minimap() : minimap || (hud && hud.minimap) || null;
    const w = minimapWorld(game, mm, abs, view.rect.x + view.cursor.sx, view.rect.y + view.cursor.sy);
    if (w) jumpTo(w.x, w.y);
  }

  function zoom(dir) {
    const next = clamp(view.zoomStep + dir, 0, ZOOMS.length - 1);
    if (next === view.zoomStep) return;
    // Keep the world point under the cursor where it is.
    const before = { x: view.cursor.x, y: view.cursor.y };
    view.zoomStep = next;
    view.cam.zoom = zoomFor(view, getLayout());
    view.cam.x = before.x - (view.cursor.sx - view.rect.w / 2) / view.cam.zoom;
    view.cam.y = before.y - (view.cursor.sy - view.rect.h / 2) / view.cam.zoom;
    clampCam(view, game.map);
    syncCursor(view);
  }

  // ---- moving the window and the cursor --------------------------------------------------------

  function moveCamera(input, dt) {
    const { cam, cursor, rect } = view;
    const mv = input.move;
    if (mv.x || mv.y) {
      cam.x += mv.x * CAM_SPEED * dt / cam.zoom;
      cam.y += mv.y * CAM_SPEED * dt / cam.zoom;
    }
    // The right stick moves the cursor, gently for a light touch and fast for a full push. Over a
    // card, a badge, the action, or a spot we may build on, it slows down, so a thumb pushing hard
    // can still stop on the thing it was going for.
    const ax = input.aim.x, ay = input.aim.y, m = Math.min(1, Math.hypot(ax, ay));
    let pushX = 0, pushY = 0;
    if (m > 0) {
      mouseLed = false;
      const h = view.hoverHud;
      const onTarget = (h && (h.type === 'card' || h.type === 'party' || h.type === 'action' || h.type === 'super'))
        || (view.armed && view.armed.kind === 'building' && !isWallCard(view.armed) && view.hoverSpot >= 0 && game.canBuild(view.player, view.hoverSpot))
        || (!view.armed && !view.aiming && view.hoverDungeon !== null);
      const speed = CURSOR_SPEED * (0.25 * m + 0.75 * m * m) * (onTarget ? FRICTION : 1);
      const nx = cursor.sx + (ax / Math.hypot(ax, ay)) * speed * dt;
      const ny = cursor.sy + (ay / Math.hypot(ax, ay)) * speed * dt;
      // Pushing past the edge scrolls the window instead.
      if (nx < 0) pushX = nx; else if (nx > rect.w) pushX = nx - rect.w;
      if (ny < 0) pushY = ny; else if (ny > rect.h) pushY = ny - rect.h;
      cursor.sx = clamp(nx, 0, rect.w);
      cursor.sy = clamp(ny, 0, rect.h);
    }
    // The mouse: follow it only when it has moved, so a keyboard player who is not touching it is
    // not yanked about.
    const pt = input.pointer;
    if (pt) {
      if (pointerMoved(pt)) {
        cursor.sx = clamp(pt.x - rect.x, 0, rect.w);
        cursor.sy = clamp(pt.y - rect.y, 0, rect.h);
        mouseLed = true;
      }
      lastPointer = { x: pt.x, y: pt.y };
      // A resting mouse at the very edge of the window pushes it, as in every strategy game.
      if (mouseLed) {
        const lx = pt.x - rect.x, ly = pt.y - rect.y;
        const inside = lx >= 0 && lx <= rect.w && ly >= 0 && ly <= rect.h;
        if (inside) {
          const edge = CURSOR_SPEED * 0.9 * dt;
          if (lx < EDGE_BAND) pushX = -edge; else if (lx > rect.w - EDGE_BAND) pushX = edge;
          if (ly < EDGE_BAND) pushY = -edge; else if (ly > rect.h - EDGE_BAND) pushY = edge;
        }
      }
    }
    if (pushX || pushY) {
      cam.x += pushX / cam.zoom;
      cam.y += pushY / cam.zoom;
    }
    clampCam(view, game.map);
    syncCursor(view);
  }

  function hover(layout, intermission) {
    const c = view.cursor;
    const hov = hudUnder(layout, c.sx, c.sy, intermission);
    view.hoverHud = hov;
    if (hov || intermission || !me()) { view.hoverSpot = -1; view.hoverBuilding = null; view.hoverZone = null; view.hoverDungeon = null; return; }
    // The Wall card points at a whole zone, so the spots do not reach for it.
    const wall = isWallCard(view.armed);
    view.hoverZone = wall ? zoneUnder(game, c.x, c.y) : null;
    view.hoverDungeon = dungeonUnder(game, c.x, c.y);
    // Build spots reach out to the cursor a little when a building card is in hand, and they
    // prefer the ones we may build on, so a thumb on a stick can land on them.
    const building = view.armed && view.armed.kind === 'building' && !wall;
    const reach = building ? Math.max(STICKY, 56 / view.cam.zoom) : Math.max(40, 30 / view.cam.zoom);
    let best = -1, bestD = Infinity, mine = false;
    for (const s of game.spots) {
      const d = Math.hypot(s.x - c.x, s.y - c.y);
      if (d > reach) continue;
      const ok = building && game.canBuild(view.player, s.index);
      if ((ok && !mine) || ((ok === mine) && d < bestD)) { best = s.index; bestD = d; mine = ok; }
    }
    view.hoverSpot = best;
    const b = game.buildingNear(c.x, c.y, Math.max(4, 8 / view.cam.zoom));
    view.hoverBuilding = b ? b.id : null;
  }

  // ---- the intermission ------------------------------------------------------------------------

  function intermission(input, layout) {
    const p = me();
    const n = p && p.offers ? p.offers.length : 0;
    // The cursor follows the mouse, so it can point at a card. The sticks are for stepping.
    const pt = input.pointer;
    const moved = !!pt && pointerMoved(pt);
    if (moved) {
      view.cursor.sx = clamp(pt.x - view.rect.x, 0, view.rect.w);
      view.cursor.sy = clamp(pt.y - view.rect.y, 0, view.rect.h);
    }
    if (pt) lastPointer = { x: pt.x, y: pt.y };
    syncCursor(view);
    hover(layout, true);
    if (!p || !p.alive || p.picked || !n) return;
    view.pickIndex = clamp(view.pickIndex, 0, n - 1);
    const hov = view.hoverHud;
    if (hov && moved && hov.index !== view.pickIndex && hov.index < n) {
      view.pickIndex = hov.index;
      say('ui_move');
    }
    const left = input.nav.left || input.pressed.lb;
    const right = input.nav.right || input.pressed.rb;
    if (left && view.pickIndex > 0) { view.pickIndex--; say('ui_move'); }
    if (right && view.pickIndex < n - 1) { view.pickIndex++; say('ui_move'); }
    if (input.pressed.rt || input.pressed.a) {
      // A click takes the card under the mouse. A gamepad's cursor just sits wherever the fight
      // left it, so its RT takes the lit card, the same as A.
      const index = input.pressed.rt && pt && hov && hov.index < n ? hov.index : view.pickIndex;
      view.pickIndex = index;
      if (send({ type: 'pick', index })) say('ui_pick');
    }
  }

  // ---- once a frame ----------------------------------------------------------------------------

  function age(dt) {
    const old = (list, life) => {
      for (const it of list) it.t += dt;
      let k = 0;
      for (let i = 0; i < list.length; i++) if (list[i].t < (list[i].life || life)) list[k++] = list[i];
      list.length = k;
    };
    old(view.flags, LIFE.flag);
    old(view.alerts, LIFE.alert);
    old(view.toasts, LIFE.toast);
    view.shake = view.shake > 0.05 ? view.shake * Math.exp(-dt * 7) : 0;
  }

  // Is anything of ours (a unit or a building) inside the window?
  function oursInView() {
    const { cam, rect } = view;
    const hw = rect.w / 2 / cam.zoom, hh = rect.h / 2 / cam.zoom;
    const near = (o) => o && !o.dead && o.owner === view.player && Math.abs(o.x - cam.x) < hw && Math.abs(o.y - cam.y) < hh;
    return game.buildings.some(near) || game.units.some(near);
  }

  // The first-game coach: a lesson when the money has had a moment to grow, one when a unit card is
  // first in hand, and one after the first recruit. Each shows once; the first march ends it.
  // Each lesson takes the place of the one before, and a lesson that no longer fits what is in hand
  // goes: "Press B to add it" with a mine in hand, or "Press B twice" after the march, would fib.
  function coachSay(text) {
    unCoach();
    coach.said = text;
    addToast(text, 'news', LIFE.coach);
  }
  function unCoach() {
    if (coach.said) view.toasts = view.toasts.filter((t) => t.text !== coach.said);
    coach.said = '';
  }

  function coachStep() {
    if (coach.done || game.phase !== 'fight' || game.round > 1) {
      coach.done = true;
      if (coach.said) unCoach();
      return;
    }
    const holdingUnit = !!(view.armed && view.armed.kind === 'unit');
    if (!coach.recruited) {
      if (coach.step < 1 && view.time >= 3 && !view.armed && !view.picker) {
        const next = nextCard(view, game, 1);
        if (next && next.kind === 'unit') coachSay(UI_WORDS.coachCard(word('rb'), thingName(game, view.player, 'unit', next.key)));
        coach.step = 1;
      }
      if (coach.step < 2 && holdingUnit) {
        coachSay(UI_WORDS.coachAdd(word('b'), pname(0)));
        coach.step = 2;
      }
      // Stepped on to a building card: "add it to party B" no longer fits.
      if (coach.step === 2 && !holdingUnit && coach.said) unCoach();
      return;
    }
    if (coach.step < 3) {
      const b = word(PARTY_BUTTONS[coach.party]);
      coachSay(holdingUnit ? UI_WORDS.coachMarchHolding(word('lt'), b) : UI_WORDS.coachMarch(b));
      coach.step = 3;
    }
  }

  // The hint line's one lesson about dungeons, on a map with doors: once the coach is done (or a
  // minute in), while the line is quiet (nothing in hand, no party picked, and somebody in a party
  // to send), for LESSON.for seconds in all. A party sent into a dungeon ends it for good.
  function lessonStep(dt) {
    const p = me();
    const quiet = !lesson.done && game.phase === 'fight' && p && p.alive
      && (coach.done || game.time >= LESSON.from) && !coach.said
      && !view.armed && !view.aiming && !view.picker && (view.party === null || view.party === undefined)
      && view.time - view.marchedAt >= RECENT.march && !p.parties.every(empty);
    view.lesson = quiet ? 'dungeons' : null;
    if (!quiet) return;
    lesson.shown += dt;
    if (lesson.shown >= LESSON.for) { lesson.done = true; view.lesson = null; }
  }

  // Every round starts with empty hands: a party picked or a card held two minutes and a round of
  // cards ago is forgotten, and would only make RT do something surprising.
  function emptyHands() {
    closePicker();
    view.party = null;
    view.armed = null;
    view.aiming = false;
    view.aimingSuper = false;
  }

  function update(state, dt) {
    dt = clamp(finite(dt), 0, 0.25);
    const input = tidyInput(state);
    if (input.style) view.padStyle = input.style;
    if (input.pointer) view.pointing = true;
    view.time += dt;
    age(dt);
    const p = me();
    view.out = !!p && !p.alive;

    if (game.phase !== lastPhase) {
      if (game.phase === 'intermission') { view.pickIndex = 0; view.fresh = null; view.freshFirst = false; emptyHands(); }
      if (game.phase === 'fight' || game.phase === 'over') emptyHands();
      lastPhase = game.phase;
    }
    if (!p) { view.rtWill = null; return; }

    if (game.phase === 'intermission') {
      const L = getLayout();
      intermission(input, L);
      view.clear = clearOf(L);
      view.rtWill = null;
      return;
    }

    moveCamera(input, dt);
    const pr = input.pressed;
    if (pr.up) zoom(1);
    if (pr.down) zoom(-1);
    hover(getLayout(), false);

    if (game.phase === 'over' || !p.alive) {
      if (!p.alive) emptyHands();
      view.rtWill = null;
      return;
    }

    refreshPicker();
    if (input.released.rt || !input.held.rt) dragLook = false;

    // One thing per button per frame, in a fixed order so two at once still make sense.
    if (pr.lt) pressLT();
    if (pr.lb || pr.left) step(-1);
    if (pr.rb || pr.right) step(1);
    for (let i = 0; i < 3; i++) if (pr[PARTY_BUTTONS[i]]) pressParty(i);
    if (pr.a) fireAction();
    if (pr.super) fireSuper();
    if (pr.rt) pressRT();
    else if (dragLook && input.held.rt && view.hoverHud && view.hoverHud.type === 'minimap') lookAtMinimap();
    if (pr.l3) {
      if (game.buildingById(p.home)) { savedCam = null; lookHome(); syncCursor(view); view.jumpedAt = -99; view.exiledAt = -99; } else refuse(UI_WORDS.noHome);
    }
    if (pr.r3) {
      const last = view.alerts[view.alerts.length - 1];
      if (last) { jumpTo(last.x, last.y); view.jumpedAt = view.time; } else addToast(UI_WORDS.quiet);
    }

    // The action coming back is news, and has a little sound of its own.
    const cd = p.action.cooldown;
    if (lastCooldown > 0 && cd <= 0 && game.phase === 'fight') {
      addToast(toast('ready', { name: FACTIONS[p.faction].action.name }));
      say('ready');
    }
    lastCooldown = cd;
    // So is the super, once its card is taken, with a bigger sound.
    const scd = p.super ? p.super.cooldown : 0;
    if (superOn(p) && lastSuperCd > 0 && scd <= 0 && game.phase === 'fight') {
      addToast(toast('ready', { name: superOf(p).name }));
      say('super_ready');
    }
    lastSuperCd = scd;

    coachStep();
    lessonStep(dt);
    view.away = !oursInView();
    const L = getLayout();
    hover(L, false);
    view.clear = clearOf(L);
    view.rtWill = rtMeaning(view, game);
  }

  function setRect(rect) {
    if (!rect) return;
    const old = view.rect;
    const w = Math.max(1, finite(rect.w, old.w)), h = Math.max(1, finite(rect.h, old.h));
    const kx = w / old.w, ky = h / old.h;
    view.rect = { x: finite(rect.x), y: finite(rect.y), w, h };
    view.cursor.sx *= kx;
    view.cursor.sy *= ky;
    view.cam.zoom = zoomFor(view, getLayout());
    clampCam(view, game.map);
    syncCursor(view);
  }

  function onEvents(events) {
    if (!Array.isArray(events)) return;
    const id = view.player;
    const p = me();
    for (const ev of events) {
      if (!ev || typeof ev !== 'object') continue;
      switch (ev.type) {
        case 'alert':
          if (ev.player !== id) break;
          view.alerts.push({ x: ev.x, y: ev.y, t: 0, kind: ev.kind });
          while (view.alerts.length > MAX_ALERTS) view.alerts.shift();
          addToast(toast(ev.kind));
          break;
        case 'order':
          if (ev.player !== id) break;
          view.flags.push({ x: ev.x, y: ev.y, t: 0, party: ev.party ?? null });
          // Sent into a dungeon: the lesson about them has been learned.
          if (Number.isInteger(ev.dungeon)) { lesson.done = true; view.lesson = null; }
          break;
        case 'dungeon': delveNews(ev); break;
        case 'hazard':
          // The land's first trick of the game: what it is, and what to do. Once, for everyone. It says
          // "step aside", so it is trouble R3 can take us to, and the minimap blinks there (the fog
          // is everywhere, and has no place).
          if (landSaid || !p || (ev.phase !== 'warn' && ev.phase !== 'start')) break;
          landSaid = true;
          addToast(toast('hazard', { kind: ev.kind }), 'news', LIFE.coach);
          if (Number.isFinite(ev.x) && Number.isFinite(ev.y)) {
            view.alerts.push({ x: ev.x, y: ev.y, t: 0, kind: 'hazard' });
            while (view.alerts.length > MAX_ALERTS) view.alerts.shift();
          }
          break;
        // The coach follows what really happened, however it came about.
        case 'recruit':
          if (ev.player === id && !coach.recruited) { coach.recruited = true; coach.party = ev.party ?? 0; }
          break;
        case 'march':
          if (ev.player === id) coach.done = true;
          break;
        case 'captured': {
          const zone = game.zones[ev.zone];
          const name = zone ? zone.name : undefined;
          if (ev.player === id) addToast(toast('captured', { zone: name }));
          else if (ev.from === id) addToast(toast('lostZone', { zone: name }));
          break;
        }
        case 'razed':
          // A gate falling takes its whole wall with it, and 'breach' says so, once.
          if (ev.owner === id && ev.kind !== 'keep' && ev.kind !== 'wall' && p) addToast(toast('razed', { name: thingName(game, id, 'building', ev.kind) }));
          break;
        case 'breach': {
          // Our wall came down: news, and trouble R3 can take us to. Theirs, and it was us: happier news.
          const zone = game.zones[ev.zone];
          if (ev.owner === id) {
            view.alerts.push({ x: ev.x, y: ev.y, t: 0, kind: 'breach' });
            while (view.alerts.length > MAX_ALERTS) view.alerts.shift();
            addToast(toast('wallDown', { zone: zone ? zone.name : undefined }));
          } else if (ev.by === id && game.players[ev.owner]) addToast(toast('breach', { color: colorName(game, ev.owner) }));
          break;
        }
        case 'super': {
          // Everybody hears when somebody else sets off a super: who, by their color, and which.
          const q = game.players[ev.player];
          if (ev.player === id || !q || !p) break;
          const s = superOf(q);
          addToast(toast('super', { color: colorName(game, q.id), name: s ? s.name : undefined }));
          break;
        }
        case 'built': {
          // A new barracks picks its own road. Say which, and how to change it (that line first,
          // so it hangs under the news of where they go).
          if (ev.owner !== id || ev.kind !== 'barracks') break;
          const b = game.buildingById(ev.building);
          if (!b || !b.assign || b.assign.mode !== 'route') break;
          const name = thingName(game, id, 'building', 'barracks');
          const road = barracksRoad(game, id, b);
          const who = colorName(game, b.assign.target);
          addToast(UI_WORDS.barracksChange(name, glyphKind(view) === 'kbm' ? null : word('rt')), 'news', LIFE.coach);
          addToast(road ? UI_WORDS.barracksDown(name, road.name, who) : UI_WORDS.barracksAt(name, who), 'news', LIFE.coach);
          break;
        }
        case 'exiled':
          if (ev.player === id) {
            addToast(toast('exiled'));
            addToast(UI_WORDS.couch(colorName(game, ev.host)), 'news', LIFE.coach);
            view.exiledAt = view.time;
          } else if (ev.host === id && game.players[ev.player]) addToast(toast('host', { name: colorName(game, ev.player) }));
          break;
        case 'eliminated':
          if (ev.player === id) addToast(toast('eliminated'));
          break;
        case 'pick': {
          // A new card is news for the next round: it gets a tag, and the first RB lands on it.
          if (ev.player !== id || !p) break;
          const up = game.upgradeInfo(id, ev.upgrade);
          // The super is no card in the panel: it gets its own news when the round starts.
          if (up && up.kind === 'super') { superNews = true; break; }
          if (!up || up.kind !== 'unlock' || !up.key) break;
          view.fresh = { kind: FACTIONS[p.faction].units[up.key] ? 'unit' : 'building', key: up.key };
          break;
        }
        case 'round_start':
          if (ev.round > 1) addToast(toast('roundStart', { round: ev.round, rounds: game.rounds }));
          if (view.fresh && p) {
            const i = cardList(game, id).findIndex((c) => c.kind === view.fresh.kind && c.key === view.fresh.key);
            if (i >= 0) { view.lastCard = i; view.freshFirst = true; }
            addToast(toast('unlocked', { name: thingName(game, id, view.fresh.kind, view.fresh.key) }));
          }
          if (superNews && superOn(p)) addToast(UI_WORDS.superUnlocked(superOf(p).name, word('super')), 'news', LIFE.coach);
          superNews = false;
          break;
        case 'boom': {
          // A big bang on screen gives the window a little wobble. shake is in CSS px.
          const r = finite(ev.r);
          if (r < 90) break;
          const s = toScreen(view, finite(ev.x), finite(ev.y));
          if (s.sx > -100 && s.sx < view.rect.w + 100 && s.sy > -100 && s.sy < view.rect.h + 100) view.shake = Math.min(8, view.shake + r / 40);
          break;
        }
        default:
      }
    }
    // Who went into a dungeon this step: each party once a trip, all in one line.
    for (const i of entered) {
      const d = game.dungeons[i];
      const trip = trips.get(i) || new Set();
      trips.set(i, trip);
      const fresh = [];
      if (d && d.owner === id) for (const r of d.inside) if (!trip.has(r.party) && !fresh.includes(r.party)) fresh.push(r.party);
      fresh.sort((a, b) => a - b);
      for (const k of fresh) trip.add(k);
      if (fresh.length || !trip.size) addToast(toast('delveIn', { ...partyWords(fresh), name: d ? d.name : undefined }));
    }
    entered.clear();
  }

  // The parties of a trip in this view's words: { party: 'B and Y', many: true }, or nothing.
  const partyWords = (list) => (list.length ? { party: listOf(list.map(pname)), many: list.length > 1 } : {});

  // The news of our trips into dungeons, and a door open again for everyone. A Phoenix getting up
  // in there is news; a unit sent home in there is not (a long fight would bury the column).
  function delveNews(ev) {
    const id = view.player;
    const p = me();
    const d = game.dungeons && game.dungeons[ev.dungeon];
    if (!d || !p) return;
    if (ev.phase === 'open') { addToast(toast('delveOpen', { name: d.name })); return; }
    if (ev.player !== id) { othersNews(ev, d, p); return; }
    const who = () => partyWords([...(trips.get(d.index) || [])].sort((a, b) => a - b));
    switch (ev.phase) {
      case 'enter':
        entered.add(d.index);
        lesson.done = true;
        view.lesson = null;
        break;
      case 'rise':
        addToast(toast('delveRise', { unit: thingName(game, id, 'unit', ev.unit), name: d.name }));
        break;
      case 'loot': {
        const info = { ...who(), name: d.name, amount: ev.amount, faction: p.faction };
        if (ev.loot === 'armor') addToast(toast('lootArmor', info));
        else if (ev.loot === 'upgrade') {
          const up = ev.upgrade ? game.upgradeInfo(id, ev.upgrade) : null;
          addToast(toast('lootCard', { ...info, card: up ? up.name : undefined }));
        } else addToast(toast('lootGold', info));
        trips.delete(d.index);
        entered.delete(d.index);
        break;
      }
      case 'fail':
        // Out of the game: the 'eliminated' news says it all.
        if (p.alive) addToast(toast(ev.out > 0 ? 'delveGaveUp' : 'delveLost', { ...who(), name: d.name }));
        trips.delete(d.index);
        entered.delete(d.index);
        break;
      default:
    }
  }

  // Somebody else at a door a party of ours is sent to (and on its way, or waiting): they got there
  // first, and ours wait; or they won, and the door has shut with ours still waiting. Once a trip.
  function othersNews(ev, d, p) {
    const ours = p.parties.some((q) => q.order && q.order.dungeon === d.index && q.count > q.inside);
    const color = colorName(game, ev.player);
    if (ev.phase === 'enter') {
      if (ours && !told.has(d.index) && color) addToast(UI_WORDS.firstIn(color, d.name));
      told.add(d.index);
    } else if (ev.phase === 'loot' || ev.phase === 'fail') {
      told.delete(d.index);
      if (ev.phase === 'loot' && ours && color) addToast(UI_WORDS.wonShut(color, d.name, Math.ceil(finite(d.shutLeft, RULES.dungeon.restock))));
    }
  }

  return {
    view, update, setRect, onEvents,
    // Handy for tools and tests. The buttons do all of these too.
    arm: (kind, key) => arm(kind, key),
    openPartyPicker: (i) => openPartyPicker(i),
    openBarracksPicker: (id) => openBarracksPicker(id),
    jumpTo, lookHome: () => { lookHome(); syncCursor(view); },
    // Puts the cursor on a world point, as if the stick had taken it there.
    pointAt: (x, y) => {
      const s = toScreen(view, x, y);
      view.cursor.sx = s.sx;
      view.cursor.sy = s.sy;
      syncCursor(view);
      hover(getLayout(), game.phase === 'intermission');
      view.rtWill = rtMeaning(view, game);
    },
    toast: addToast,
  };
}

// ------------------------------------------------------------------------------------------------
// The spectator: nobody at the controls. The camera drifts toward the fight, and never snaps.
// It looks for, in order: the busiest spot where two teams are close together; the biggest party
// on the march; a slow tour of the keeps. The land's tricks as they go off (a fireball on its way,
// geese landing, pigs setting off), and a dungeon with somebody in it, are worth a look too: they
// beat a small scuffle, a march, and the tour, but never a real fight.
// ------------------------------------------------------------------------------------------------

const CELL = 320;           // world units: the size of a neighborhood when counting a crowd
const RETHINK = 1.2;        // seconds between looks for a better place to be
const TOUR = 9;             // seconds at each keep on the tour
// How much a sight is worth to the camera, against a fight's score (a fight of five a side is about
// 12), and how many seconds it stays worth a look. A busy dungeon is worth more the more are in it.
const SIGHTS = { hazard: { score: 8, life: 6 }, loot: { score: 7, life: 4 }, delving: { score: 4, each: 0.3 } };

export function createSpectator(game, { rect } = {}) {
  const view = makeView(null, null, rect);
  view.cam.x = game.map.width / 2;
  view.cam.y = game.map.height / 2;
  view.cam.zoom = 0.7;
  view.cursor.sx = view.rect.w / 2;
  view.cursor.sy = view.rect.h / 2;
  const vel = { x: 0, y: 0 };
  let goal = { x: view.cam.x, y: view.cam.y, spread: 400, score: 0, why: 'start' };
  let think = 0;
  let tourAt = 0, tourT = 0;
  const heat = [];   // recent hits: { x, y, t }
  const sights = []; // recent things worth a look: { x, y, t, score, life, why }

  // The best of the land's tricks going off, a dungeon just won, and the dungeons with somebody in.
  function sight() {
    let best = null;
    for (const s of sights) if (!best || s.score > best.score) best = s;
    for (const d of game.dungeons || []) {
      if (d.state !== 'busy') continue;
      const score = SIGHTS.delving.score + SIGHTS.delving.each * d.inside.length;
      if (!best || score > best.score) best = { x: d.x, y: d.y, score, why: 'dungeon' };
    }
    return best ? { x: best.x, y: best.y, score: best.score, spread: 500, why: best.why } : null;
  }

  // Every place where two teams are close, with a score: [{ x, y, score, spread, why }].
  function fights() {
    const cells = new Map();
    for (const u of game.units) {
      if (!u || u.dead) continue;
      const cx = Math.floor(u.x / CELL), cy = Math.floor(u.y / CELL);
      const k = cx * 4096 + cy;
      let c = cells.get(k);
      if (!c) { c = { cx, cy, teams: new Map(), n: 0, sx: 0, sy: 0 }; cells.set(k, c); }
      c.teams.set(u.team, (c.teams.get(u.team) || 0) + 1);
      c.n++;
      c.sx += u.x;
      c.sy += u.y;
    }
    for (const h of heat) {
      const k = Math.floor(h.x / CELL) * 4096 + Math.floor(h.y / CELL);
      const c = cells.get(k);
      if (c) c.hot = (c.hot || 0) + 1;
    }
    const out = [];
    for (const c of cells.values()) {
      // Sum the neighborhood: this cell and the eight round it.
      const teams = new Map();
      let n = 0, sx = 0, sy = 0, hot = 0;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const o = cells.get((c.cx + dx) * 4096 + (c.cy + dy));
          if (!o) continue;
          for (const [t, k] of o.teams) teams.set(t, (teams.get(t) || 0) + k);
          n += o.n; sx += o.sx; sy += o.sy; hot += o.hot || 0;
        }
      }
      if (teams.size < 2) continue;
      const counts = [...teams.values()].sort((a, b) => b - a);
      const score = counts[1] * 2 + (n - counts[0] - counts[1]) + n * 0.25 + hot * 0.5;
      out.push({ x: sx / n, y: sy / n, score, spread: CELL * 1.2, why: 'fight' });
    }
    return out;
  }

  function marching() {
    const groups = new Map();
    for (const u of game.units) {
      if (!u || u.dead || u.party === null || u.party === undefined) continue;
      const k = u.owner * 3 + u.party;
      let g = groups.get(k);
      if (!g) { g = { n: 0, sx: 0, sy: 0, minX: Infinity, maxX: -Infinity }; groups.set(k, g); }
      g.n++; g.sx += u.x; g.sy += u.y;
      g.minX = Math.min(g.minX, u.x); g.maxX = Math.max(g.maxX, u.x);
    }
    let best = null;
    for (const g of groups.values()) if (!best || g.n > best.n) best = g;
    return best && best.n >= 2 ? { x: best.sx / best.n, y: best.sy / best.n, score: best.n * 0.5, spread: Math.min(900, best.maxX - best.minX + 200), why: 'march' } : null;
  }

  function tour(dt) {
    const keeps = game.buildings.filter((b) => b && !b.dead && b.kind === 'keep');
    if (!keeps.length) return { x: game.map.width / 2, y: game.map.height / 2, score: 0, spread: 600, why: 'tour' };
    tourT += dt;
    if (tourT >= TOUR) { tourT = 0; tourAt++; }
    const k = keeps[tourAt % keeps.length];
    return { x: k.x, y: k.y - 120, score: 0, spread: 600, why: 'tour' };
  }

  function update(dt) {
    dt = clamp(finite(dt), 0, 0.25);
    view.time += dt;
    for (const h of heat) h.t += dt;
    while (heat.length && heat[0].t > 4) heat.shift();
    for (const s of sights) s.t += dt;
    for (let i = sights.length - 1; i >= 0; i--) if (sights[i].t > sights[i].life) sights.splice(i, 1);
    think -= dt;
    if (think <= 0) {
      think = RETHINK;
      let next = null, here = null;
      try {
        const list = fights();
        for (const f of list) {
          if (!next || f.score > next.score) next = f;
          // The fight we are watching, if it is still going (it may have shuffled along a bit).
          if (goal.why === 'fight' && Math.hypot(f.x - goal.x, f.y - goal.y) < CELL * 1.5 && (!here || f.score > here.score)) here = f;
        }
        const look = sight();
        if (look && (!next || look.score > next.score)) next = look;
        if (!next) next = marching();
      } catch { next = null; }
      if (!next) next = tour(RETHINK);
      // Stay with the fight we are watching unless another is clearly bigger, so the camera does not dither.
      goal = here && next.score <= here.score * 1.3 ? here : next;
    }
    // A soft spring with a speed limit: it eases off, drifts across, and eases in. Never a jump.
    const cam = view.cam;
    const dx = goal.x - cam.x, dy = goal.y - cam.y;
    const want = { x: dx * 0.9, y: dy * 0.9 };
    const sp = Math.hypot(want.x, want.y), max = 520;
    if (sp > max) { want.x *= max / sp; want.y *= max / sp; }
    const k = Math.min(1, dt * 1.6);
    vel.x += (want.x - vel.x) * k;
    vel.y += (want.y - vel.y) * k;
    cam.x += vel.x * dt;
    cam.y += vel.y * dt;
    // Zoom so the window shows a good piece of the fight.
    const wantZoom = clamp(view.rect.w / (1300 + finite(goal.spread, 400) * 1.5), 0.42, 1);
    cam.zoom += (wantZoom - cam.zoom) * Math.min(1, dt * 0.6);
    clampCam(view, game.map);
    syncCursor(view);
  }

  function setRect(rect) {
    if (!rect) return;
    view.rect = { x: finite(rect.x), y: finite(rect.y), w: Math.max(1, finite(rect.w, view.rect.w)), h: Math.max(1, finite(rect.h, view.rect.h)) };
    view.cursor.sx = view.rect.w / 2;
    view.cursor.sy = view.rect.h / 2;
    clampCam(view, game.map);
    syncCursor(view);
  }

  function onEvents(events) {
    if (!Array.isArray(events)) return;
    for (const ev of events) {
      if (!ev || !Number.isFinite(ev.x) || !Number.isFinite(ev.y)) continue;
      // The land's tricks, as they start (fog has no place), and a dungeon's winners stepping out.
      const kind = ev.type === 'hazard' && (ev.phase === 'warn' || ev.phase === 'start') ? 'hazard'
        : ev.type === 'dungeon' && ev.phase === 'loot' ? 'loot' : null;
      if (kind) {
        sights.push({ x: ev.x, y: ev.y, t: 0, score: SIGHTS[kind].score, life: SIGHTS[kind].life, why: kind });
        if (sights.length > 12) sights.shift();
        continue;
      }
      if (ev.type !== 'hit' && ev.type !== 'death' && ev.type !== 'boom') continue;
      heat.push({ x: ev.x, y: ev.y, t: 0 });
      if (heat.length > 400) heat.shift();
    }
  }

  return { view, update, setRect, onEvents, get goal() { return goal; } };
}
