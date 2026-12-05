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
// A is the faction's action, the D-pad zooms, L3 goes home, and R3 goes to trouble.
// The meaning of RT depends on what is in hand and what is under the cursor: rtMeaning() below
// works it out, and the hint line (hintFor) reads the same answer, so the screen never fibs.
//
// Extra view fields, beyond SPEC 7.1:
//   time        seconds this view has been running
//   deviceKind  'pad' | 'kbm', for button pictures
//   zoomStep    0, 1, or 2 (ZOOMS)
//   aiming      true while the action is "in hand" (RT on the action button picks it up; RT fires it)
//   hoverHud    null, or what part of the HUD the cursor is on:
//               { type: 'card', kind, key, locked } | { type: 'party', party } | { type: 'action' } |
//               { type: 'minimap' } | { type: 'panel' } | { type: 'upgrade', index }
//   rtWill      what RT would do right now (see rtMeaning)
//   out         true once this player is knocked out of the game
//   lastCard    the index of the card last held, so LB and RB pick up where they left off
// Flags, alerts, and toasts carry t, their age in seconds. It counts up, and they are dropped when old.

import { FACTIONS, PARTIES } from '../sim/config.js';
import { refusal, toast } from '../words.js';

export const ZOOMS = [0.6, 0.8, 1.0];
const START_ZOOM = 1;
const CAM_SPEED = 1100;      // world units a second at full push, divided by zoom
const CURSOR_SPEED = 900;    // CSS px a second at full push
const BEYOND = 200;          // how far past the map's edge the window may look
const EDGE_BAND = 4;         // px: a mouse this close to the window's edge scrolls it
const STICKY = 70;           // world units: how far a build spot reaches out to the cursor
export const LIFE = { flag: 2.5, alert: 6, toast: 3.5 };
const MAX_TOASTS = 3;
const MAX_ALERTS = 6;
export const PARTY_BUTTONS = ['b', 'y', 'x'];

// Lines this file says that are not in src/words.js. Short, plain, and kind.
export const UI_WORDS = {
  noSpot: 'Point at a glowing spot first.',
  taken: 'Somebody already built there.',
  noRoads: 'Nobody left to march at.',
  quiet: 'All quiet. Suspiciously quiet.',
  noHome: 'You have no keep to go home to.',
};

// 'a Hedgehog', but 'an Acorn Hoard'.
const aOrAn = (name) => `${/^[aeiou]/i.test(String(name)) ? 'an' : 'a'} ${name}`;

// What the hint line says, by meaning. Each is a short phrase that follows a button picture.
export const HINT_WORDS = {
  sendAll: 'Send everyone here',
  sendParty: (p) => `Send party ${p} here`,
  pickParty: 'Pick a party',
  build: (name) => `Build ${aOrAn(name)} here`,
  glowing: 'Point at a glowing spot',
  notYours: 'That spot is not yours',
  taken: 'That spot is taken',
  putAway: 'Put it away',
  otherCards: 'Other cards',
  pickCard: 'Pick a card',
  recruit: (name) => `Add ${aOrAn(name)} to that party`,
  recruitTo: (name, p) => `Add ${aOrAn(name)} to party ${p}`,
  changeRoad: 'Change the road',
  march: 'March',
  goCursor: 'Go to the cursor',
  neverMind: 'Never mind',
  pickRoad: 'Pick a road',
  letGo: (p) => `Let go of party ${p}`,
  changeWhere: 'Change where',
  sendThere: 'Send them there',
  feed: 'Feed a party instead',
  holdCard: (name) => `Pick ${name}`,
  locked: (name) => `${name} is locked`,
  pickPartyN: (p) => `Pick party ${p}`,
  aim: (name) => `Aim ${name}`,
  fire: (name) => `${name} here`,
  soon: (name) => `${name} soon`,
  look: 'Look there',
  pointBarracks: (name) => `Point this ${name} at someone`,
  lookAround: 'Look around',
  cards: 'Look at the cards',
  take: 'Take this one',
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const finite = (n, d = 0) => (typeof n === 'number' && Number.isFinite(n) ? n : d);
const kindOf = (device) => (typeof device === 'string' && device.startsWith('pad') ? 'pad' : 'kbm');
const partyName = (i) => (PARTIES[i] ? PARTIES[i].name : '?');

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

// A unit's or building's name in a player's faction.
export function thingName(game, playerId, kind, key) {
  const p = game.players[playerId];
  const f = p && FACTIONS[p.faction];
  if (!f) return key || '';
  const thing = kind === 'building' ? f.buildings[key] : f.units[key];
  return thing ? thing.name : key || '';
}

// A blank view. Everything the renderer and HUD read is here from the start.
function makeView(player, device, rect) {
  return {
    player, device, deviceKind: kindOf(device),
    rect: { x: finite(rect && rect.x), y: finite(rect && rect.y), w: Math.max(1, finite(rect && rect.w, 960)), h: Math.max(1, finite(rect && rect.h, 540)) },
    cam: { x: 0, y: 0, zoom: ZOOMS[START_ZOOM] },
    cursor: { sx: 0, sy: 0, x: 0, y: 0 },
    armed: null, party: null, picker: null,
    hoverSpot: -1, hoverBuilding: null,
    pickIndex: 0,
    flags: [], alerts: [], toasts: [],
    shake: 0,
    time: 0, zoomStep: START_ZOOM, aiming: false, hoverHud: null, rtWill: null, out: false, lastCard: 0,
  };
}

// Smaller windows look a little farther out, so four players on one screen still see a fight.
function zoomFor(view) {
  const k = Math.sqrt(Math.min(view.rect.w / 960, view.rect.h / 540));
  return ZOOMS[view.zoomStep] * clamp(k, 0.82, 1);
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
  };
}

const inRect = (r, x, y) => !!r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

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
// The order is SPEC 7.2's, with one change: with a building card in hand, RT on bare ground never
// sends the army off (a child aiming for a spot would be very surprised). It explains instead.
//
//   { kind: 'build', key, spot }        build there; the card stays in hand
//   { kind: 'nospot', why }             a building card is in hand but the cursor is not on a spot
//                                       we can use. why: 'none' | 'taken' | 'notYours'
//   { kind: 'confirm' }                 the barracks picker is open: send its troops at the one shown
//   { kind: 'card', card }              the cursor is on a card: pick it up
//   { kind: 'party', party }            the cursor is on a party badge: same as pressing its button
//   { kind: 'aim' }                     the cursor is on the action button: pick the action up
//   { kind: 'look' }                    the cursor is on the minimap: jump there
//   { kind: 'none' }                    the cursor is on the HUD, on nothing in particular
//   { kind: 'action' }                  the action is in hand: use it at the cursor
//   { kind: 'barracks', building }      the cursor is on one of our barracks: open its picker
//   { kind: 'order', party }            send a party (or all three, when party is null) to the cursor
// ------------------------------------------------------------------------------------------------

export function rtMeaning(view, game) {
  const p = view.player === null || view.player === undefined ? null : game.players[view.player];
  if (!p || !p.alive || game.phase !== 'fight') return { kind: 'none' };
  const hov = view.hoverHud;
  const armed = view.armed;
  if (armed && armed.kind === 'building' && !hov && view.hoverSpot >= 0 && game.canBuild(p.id, view.hoverSpot)) {
    return { kind: 'build', key: armed.key, spot: view.hoverSpot };
  }
  if (view.picker && view.picker.kind === 'barracks') return { kind: 'confirm' };
  if (hov) {
    if (hov.type === 'card') return { kind: 'card', card: { kind: hov.kind, key: hov.key, locked: hov.locked } };
    if (hov.type === 'party') return { kind: 'party', party: hov.party };
    if (hov.type === 'action') return { kind: 'aim' };
    if (hov.type === 'minimap') return { kind: 'look' };
    return { kind: 'none' };
  }
  if (armed && armed.kind === 'building') {
    const spot = view.hoverSpot >= 0 ? game.spots[view.hoverSpot] : null;
    const why = !spot ? 'none' : spot.building !== null ? 'taken' : 'notYours';
    return { kind: 'nospot', why };
  }
  if (view.aiming) return { kind: 'action' };
  if (!armed && view.hoverBuilding !== null) {
    const b = game.buildingById(view.hoverBuilding);
    if (b && b.owner === p.id && b.kind === 'barracks') return { kind: 'barracks', building: b.id };
  }
  return { kind: 'order', party: view.party === null || view.party === undefined ? null : view.party };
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

  if (picker && picker.kind === 'party') {
    add([PARTY_BUTTONS[picker.party]], HINT_WORDS.march, 0);
    add(['lb', 'rb'], HINT_WORDS.changeRoad, 1);
    add(['rt'], rt, 2);
    add(['lt'], HINT_WORDS.neverMind, 3);
    return out;
  }
  if (picker && picker.kind === 'barracks') {
    add(['rt'], rt, 0);
    add(['lb', 'rb'], HINT_WORDS.changeWhere, 1);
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
    add(['rt'], m.kind === 'order' ? '' : rt, 2);
    add(['lb', 'rb'], HINT_WORDS.otherCards, 3);
    return out;
  }
  if (view.party !== null && view.party !== undefined) {
    add(['rt'], rt, 0);
    add([PARTY_BUTTONS[view.party]], HINT_WORDS.pickRoad, 1);
    add(['lt'], HINT_WORDS.letGo(partyName(view.party)), 2);
    add(['a'], ready ? actName : HINT_WORDS.soon(actName), ready ? 3 : 5);
    return out;
  }
  add(['rt'], rt, 0);
  add(['b', 'y', 'x'], HINT_WORDS.pickParty, 1);
  add(['a'], ready ? actName : HINT_WORDS.soon(actName), ready ? 2 : 4);
  add(['lb', 'rb'], HINT_WORDS.pickCard, 3);
  return out;
}

function rtText(m, view, game, actName) {
  const pid = view.player;
  switch (m.kind) {
    case 'build': return HINT_WORDS.build(thingName(game, pid, 'building', m.key));
    case 'nospot': return m.why === 'taken' ? HINT_WORDS.taken : m.why === 'notYours' ? HINT_WORDS.notYours : HINT_WORDS.glowing;
    case 'confirm': return HINT_WORDS.sendThere;
    case 'card': {
      const name = thingName(game, pid, m.card.kind, m.card.key);
      return m.card.locked ? HINT_WORDS.locked(name) : HINT_WORDS.holdCard(name);
    }
    case 'party': {
      if (view.armed && view.armed.kind === 'unit') return HINT_WORDS.recruitTo(thingName(game, pid, 'unit', view.armed.key), partyName(m.party));
      if (view.picker && view.picker.kind === 'party' && view.picker.party === m.party) return HINT_WORDS.march;
      return HINT_WORDS.pickPartyN(partyName(m.party));
    }
    case 'aim': return HINT_WORDS.aim(actName);
    case 'look': return HINT_WORDS.look;
    case 'action': return HINT_WORDS.fire(actName);
    case 'barracks': {
      const b = game.buildingById(m.building);
      return HINT_WORDS.pointBarracks(b ? thingName(game, pid, 'building', b.kind) : 'Barracks');
    }
    case 'order':
      if (view.picker && view.picker.kind === 'party') return HINT_WORDS.goCursor;
      return m.party === null ? HINT_WORDS.sendAll : HINT_WORDS.sendParty(partyName(m.party));
    default: return '';
  }
}

// ------------------------------------------------------------------------------------------------
// The controller
// ------------------------------------------------------------------------------------------------

export function createController(game, { player, device = 'kbm', rect, hud = null, sfx = null, minimap = null } = {}) {
  const view = makeView(player, device, rect);
  const me = () => game.players[view.player] || null;
  const say = (name) => { if (typeof sfx === 'function') { try { sfx(name); } catch { /* sound is optional */ } } };
  let lastPhase = game.phase;
  let lastCooldown = me() ? me().action.cooldown : 0;
  let dragLook = false;          // RT went down on the minimap and is still held
  let lastPointer = null;        // where the mouse was last frame, in page px
  let mouseLed = false;          // the mouse moved the cursor last (so it may push the window's edge)

  // Input.poll says whether the mouse moved. A hand-made state may not, so then we look ourselves.
  const pointerMoved = (pt) => pt.moved === true
    || (pt.moved === undefined && (!lastPointer || lastPointer.x !== pt.x || lastPointer.y !== pt.y));

  // Start looking at our own keep, with the cursor in the middle.
  view.cam.zoom = zoomFor(view);
  view.cursor.sx = view.rect.w / 2;
  view.cursor.sy = view.rect.h / 2;
  lookHome();
  syncCursor(view);

  function lookHome() {
    const p = me();
    const keep = p ? game.buildingById(p.home) || game.buildingById(p.keep) || game.slotKeeps?.[p.slot] : null;
    if (keep) { view.cam.x = keep.x; view.cam.y = keep.y; } else { view.cam.x = game.map.width / 2; view.cam.y = game.map.height / 2; }
    clampCam(view, game.map);
  }

  function jumpTo(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    view.cam.x = x;
    view.cam.y = y;
    clampCam(view, game.map);
    syncCursor(view);
  }

  function addToast(text) {
    if (!text) return;
    const same = view.toasts.findIndex((t) => t.text === text);
    if (same >= 0) view.toasts.splice(same, 1);
    view.toasts.push({ text, t: 0 });
    while (view.toasts.length > MAX_TOASTS) view.toasts.shift();
  }

  // A refusal we spotted ourselves: a toast and the same "nope" sound the sim's denied event makes.
  function refuse(text) {
    addToast(text);
    say('denied');
  }

  function info(extra = {}) {
    const p = me();
    return { faction: p ? p.faction : null, ...extra };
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
    view.picker = null;
    view.lastCard = i;
    return true;
  }

  function putAway() {
    view.armed = null;
    view.aiming = false;
  }

  // LB, RB, and the D-pad's left and right: the card before or after, or the picker's choices.
  function step(dir) {
    const pk = view.picker;
    if (pk) {
      const list = pk.kind === 'party' ? pk.routes : pk.options;
      if (list.length > 1) {
        pk.index = (pk.index + dir + list.length) % list.length;
        say('ui_move');
      }
      return;
    }
    const cards = cardList(game, view.player);
    const n = cards.length;
    if (!n) return;
    let at = view.armed ? cards.findIndex((c) => c.kind === view.armed.kind && c.key === view.armed.key) : -1;
    if (at < 0) at = clamp(view.lastCard, 0, n - 1) - dir; // the first step lands on the card last held
    for (let k = 1; k <= n; k++) {
      const j = (((at + dir * k) % n) + n) % n;
      if (!cards[j].locked) {
        arm(cards[j].kind, cards[j].key);
        say('ui_move');
        return;
      }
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
    if (!routes.length) { view.picker = null; refuse(UI_WORDS.noRoads); return; }
    const party = p.parties[i];
    let index = routes.findIndex((r) => r.id === party.lastRoute);
    if (index < 0) index = routes.findIndex((r) => r.id === party.route);
    view.picker = { kind: 'party', party: i, routes, index: Math.max(0, index) };
    say('ui_pick');
  }

  function barracksOptions(b) {
    const out = [];
    for (const target of game.targetsFor(view.player)) {
      const q = game.players[target];
      const keep = q && game.buildingById(q.keep);
      if (!keep) continue;
      const slot = game.map.slots[q.slot];
      const gate = (slot && game.nav.nodes.get(slot.node)) || keep;
      let points = [];
      try { points = game.nav.path(b, gate).points; } catch { points = [{ x: b.x, y: b.y }, { x: gate.x, y: gate.y }]; }
      out.push({ target, points });
    }
    return out;
  }

  function openBarracksPicker(id) {
    const b = game.buildingById(id);
    if (!b || b.owner !== view.player || b.kind !== 'barracks') return false;
    const options = barracksOptions(b);
    if (!options.length) { refuse(UI_WORDS.noRoads); return false; }
    let index = b.assign && b.assign.mode === 'route' ? options.findIndex((o) => o.target === b.assign.target) : -1;
    putAway();
    view.picker = { kind: 'barracks', building: b.id, options, index: Math.max(0, index) };
    say('ui_pick');
    return true;
  }

  // The world moves on: a fallen barracks closes its picker, and a road to a fallen keep goes away.
  function refreshPicker() {
    const pk = view.picker;
    if (!pk) return;
    if (pk.kind === 'barracks') {
      const b = game.buildingById(pk.building);
      if (!b || b.owner !== view.player) { view.picker = null; return; }
      const targets = game.targetsFor(view.player);
      if (targets.length !== pk.options.length || pk.options.some((o, i) => o.target !== targets[i])) {
        const was = pk.options[pk.index] && pk.options[pk.index].target;
        pk.options = barracksOptions(b);
        if (!pk.options.length) { view.picker = null; return; }
        pk.index = Math.max(0, pk.options.findIndex((o) => o.target === was));
      }
      return;
    }
    const routes = game.routesFor(view.player);
    if (routes.length !== pk.routes.length || routes.some((r, i) => r !== pk.routes[i])) {
      const was = pk.routes[pk.index] && pk.routes[pk.index].id;
      if (!routes.length) { view.picker = null; return; }
      pk.routes = routes;
      pk.index = Math.max(0, routes.findIndex((r) => r.id === was));
    }
  }

  function send(cmd, words = {}) {
    const res = game.command(view.player, cmd);
    if (!res || !res.ok) addToast(refusal(res ? res.reason : 'bad', info(words)));
    return !!(res && res.ok);
  }

  function recruit(key, i) {
    const p = me();
    if (!p.unlocked[key]) { refuse(refusal('locked', info({ key }))); return; }
    send({ type: 'recruit', unit: key, party: i }, { party: i, key });
  }

  function march() {
    const pk = view.picker;
    const route = pk.routes[pk.index];
    if (!route) return;
    const marched = send({ type: 'march', party: pk.party, route: route.id }, { party: pk.party });
    const party = me().parties[pk.party];
    // Marched, or there was nobody to march: either way the picker is done with. Left open on an
    // empty party, LB and RB would change roads, and a child hunting for a unit card would be stuck.
    if (marched || (!party.reserve.length && !party.count)) {
      view.picker = null;
      view.party = null;
    }
  }

  // B, Y, or X.
  function pressParty(i) {
    if (view.armed && view.armed.kind === 'unit') { recruit(view.armed.key, i); return; }
    const pk = view.picker;
    if (pk && pk.kind === 'barracks') {
      if (send({ type: 'assign', building: pk.building, mode: 'party', party: i }, { party: i })) {
        view.picker = null;
        say('ui_pick');
      }
      return;
    }
    if (pk && pk.kind === 'party' && pk.party === i) { march(); return; }
    openPartyPicker(i);
  }

  function fireAction() {
    const c = view.cursor;
    if (send({ type: 'action', x: c.x, y: c.y })) {
      view.aiming = false;
      // "It is ready" is old news now.
      const p = me();
      const ready = toast('ready', { name: FACTIONS[p.faction].action.name });
      view.toasts = view.toasts.filter((t) => t.text !== ready);
    }
  }

  function pressRT() {
    const m = rtMeaning(view, game);
    const c = view.cursor;
    switch (m.kind) {
      case 'build':
        send({ type: 'build', kind: m.key, spot: m.spot }, { key: m.key });
        return;
      case 'nospot':
        refuse(m.why === 'taken' ? UI_WORDS.taken : m.why === 'notYours' ? refusal('spot', info()) : UI_WORDS.noSpot);
        return;
      case 'confirm': {
        const pk = view.picker;
        const o = pk.options[pk.index];
        if (o && send({ type: 'assign', building: pk.building, mode: 'route', target: o.target })) {
          view.picker = null;
          say('ui_pick');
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
      case 'look': lookAtMinimap(); dragLook = true; return;
      case 'action': fireAction(); return;
      case 'barracks': openBarracksPicker(m.building); return;
      case 'order':
        if (send({ type: 'order', party: m.party, x: c.x, y: c.y }, { party: m.party })) view.picker = null;
        return;
      default:
    }
  }

  function pressLT() {
    if (view.armed || view.aiming) { putAway(); say('ui_back'); return; }
    if (view.picker) { view.picker = null; say('ui_back'); return; }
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
    view.cam.zoom = zoomFor(view);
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
    // The right stick moves the cursor, gently for a light touch and fast for a full push.
    const ax = input.aim.x, ay = input.aim.y, m = Math.min(1, Math.hypot(ax, ay));
    let pushX = 0, pushY = 0;
    if (m > 0) {
      mouseLed = false;
      const speed = CURSOR_SPEED * (0.25 * m + 0.75 * m * m);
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
    if (hov || intermission || !me()) { view.hoverSpot = -1; view.hoverBuilding = null; return; }
    // Build spots reach out to the cursor a little when a building card is in hand, and they
    // prefer the ones we may build on, so a thumb on a stick can land on them.
    const building = view.armed && view.armed.kind === 'building';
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
      for (let i = 0; i < list.length; i++) if (list[i].t < life) list[k++] = list[i];
      list.length = k;
    };
    old(view.flags, LIFE.flag);
    old(view.alerts, LIFE.alert);
    old(view.toasts, LIFE.toast);
    view.shake = view.shake > 0.05 ? view.shake * Math.exp(-dt * 7) : 0;
  }

  function update(state, dt) {
    dt = clamp(finite(dt), 0, 0.25);
    const input = tidyInput(state);
    view.time += dt;
    age(dt);
    const p = me();
    view.out = !!p && !p.alive;

    if (game.phase !== lastPhase) {
      if (game.phase === 'intermission') { view.pickIndex = 0; view.picker = null; view.aiming = false; }
      if (game.phase === 'over') { view.picker = null; view.aiming = false; view.armed = null; view.party = null; }
      lastPhase = game.phase;
    }
    if (!p) { view.rtWill = null; return; }

    if (game.phase === 'intermission') {
      intermission(input, getLayout());
      view.rtWill = null;
      return;
    }

    moveCamera(input, dt);
    const pr = input.pressed;
    if (pr.up) zoom(1);
    if (pr.down) zoom(-1);
    hover(getLayout(), false);

    if (game.phase === 'over' || !p.alive) {
      if (!p.alive) { view.armed = null; view.picker = null; view.party = null; view.aiming = false; }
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
    if (pr.rt) pressRT();
    else if (dragLook && input.held.rt && view.hoverHud && view.hoverHud.type === 'minimap') lookAtMinimap();
    if (pr.l3) {
      if (game.buildingById(p.home)) { lookHome(); syncCursor(view); } else refuse(UI_WORDS.noHome);
    }
    if (pr.r3) {
      const last = view.alerts[view.alerts.length - 1];
      if (last) jumpTo(last.x, last.y); else addToast(UI_WORDS.quiet);
    }

    // The action coming back is news.
    const cd = p.action.cooldown;
    if (lastCooldown > 0 && cd <= 0 && game.phase === 'fight') addToast(toast('ready', { name: FACTIONS[p.faction].action.name }));
    lastCooldown = cd;

    hover(getLayout(), false);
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
    view.cam.zoom = zoomFor(view);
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
          if (ev.player === id) view.flags.push({ x: ev.x, y: ev.y, t: 0, party: ev.party ?? null });
          break;
        case 'captured': {
          const zone = game.zones[ev.zone];
          const name = zone ? zone.name : undefined;
          if (ev.player === id) addToast(toast('captured', { zone: name }));
          else if (ev.from === id) addToast(toast('lostZone', { zone: name }));
          break;
        }
        case 'razed':
          if (ev.owner === id && ev.kind !== 'keep' && p) addToast(toast('razed', { name: thingName(game, id, 'building', ev.kind) }));
          break;
        case 'exiled':
          if (ev.player === id) addToast(toast('exiled'));
          else if (ev.host === id && game.players[ev.player]) addToast(toast('host', { name: game.players[ev.player].name }));
          break;
        case 'eliminated':
          if (ev.player === id) addToast(toast('eliminated'));
          break;
        case 'round_start':
          if (ev.round > 1) addToast(toast('roundStart', { round: ev.round, rounds: game.rounds }));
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
// on the march; a slow tour of the keeps.
// ------------------------------------------------------------------------------------------------

const CELL = 320;           // world units: the size of a neighborhood when counting a crowd
const RETHINK = 1.2;        // seconds between looks for a better place to be
const TOUR = 9;             // seconds at each keep on the tour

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
      if (!ev || (ev.type !== 'hit' && ev.type !== 'death' && ev.type !== 'boom')) continue;
      if (!Number.isFinite(ev.x) || !Number.isFinite(ev.y)) continue;
      heat.push({ x: ev.x, y: ev.y, t: 0 });
      if (heat.length > 400) heat.shift();
    }
  }

  return { view, update, setRect, onEvents, get goal() { return goal; } };
}
