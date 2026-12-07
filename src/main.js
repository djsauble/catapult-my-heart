// The loop, and the wiring that joins every piece. This file has no rules and draws nothing by
// itself. Each frame it decides who gets the buttons, moves the world along, passes the news
// round, picks the song, and asks the others to draw.
//
// A MAP OF THIS FILE
//   settings     what we remember between visits (music, sound, the last choices), in localStorage
//   the pieces   one Input, one GameAudio, one renderer, one HUD, the title page, and the overlays
//   matches      a game, its bots, and its windows. One for a real game, and one for each map
//                behind the title page, so flipping between maps does not start over each time.
//   the states   'title'    the title page, over a bots-only game on the map in focus
//                'play'     a game. Each human has a controller. A game with no humans has one
//                           spectator window that drifts to the fight.
//                'paused'   the pause card is up, and the world stands still
//                'ending'   the ending is up, and the winners keep cheering behind it
//   gamepads     a seat whose gamepad goes missing lets go of it, and the next gamepad to press
//                a button claims it, whatever its number
//   the frame    poll every device once, hand the buttons to whoever is in charge, step the
//                world at a fixed 1/60 s, share the events, set the music, then draw.
//   awake        the screen is kept awake in a game, and a hidden page pauses the fight
//   test links   ?demo=, ?play=, and friends. See linkStart() near the bottom.
//   window.app   the live pieces, for the console and for tools/smoke.mjs
//
// Nothing in here may stop the loop. Every piece is fenced on its own: a trouble is logged, shown
// in the trouble box, and the rest of the frame, and the next frame, come anyway. One player's
// broken window does not blank the others, and one broken controller does not stop the world.

import { Input, BUTTONS, deviceName } from './input.js';
import { MAPS, MAP_ORDER } from './sim/maps.js';
import { createGame } from './sim/game.js';
import { createBots } from './sim/bots.js';
import { FACTIONS, FACTION_ORDER, DIFFICULTY, PLAYER_COLORS, RULES } from './sim/config.js';
import { makeRng } from './sim/rng.js';
import { createRenderer, layoutViews } from './gfx/renderer.js';
import { createController, createSpectator } from './ui/controller.js';
import { createHud } from './ui/hud.js';
import { createLobby, watchedAt } from './ui/lobby.js';
import { createOverlays } from './ui/overlays.js';
import { GameAudio, TRACKS } from './audio/audio.js';
import { toast, PAUSE } from './words.js';

const STEP = 1 / 60;        // the world moves in steps this long, whatever the screen does
const MAX_STEPS = 5;        // steps in one frame at most, so one slow frame cannot snowball
const CHEER_FOR = 3;        // seconds the winners cheer before the ending covers them
const HEAD_START = 110;     // seconds a title-page game has played before anyone sees it
const TITLE_REST = 6;       // seconds a finished title-page game lingers before a fresh one
const STORE = 'catapult-my-heart';
const DEVICES = ['kbm', 'pad0', 'pad1', 'pad2'];   // who is who in a ?play= link

const q = new URLSearchParams(location.search);
const num = (name, fallback) => (q.has(name) && q.get(name) !== '' && Number.isFinite(Number(q.get(name))) ? Number(q.get(name)) : fallback);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Whether a word from outside (a link, or what we remembered) names one of ours. A plain lookup
// would also say yes to 'constructor' and 'toString', which every object has.
const known = (table, id) => typeof id === 'string' && Object.hasOwn(table, id);
const colorName = (player) => (PLAYER_COLORS[player] || {}).name || '';
const newSeed = () => Math.floor(Math.random() * 2 ** 31);
const speed = clamp(num('speed', 1), 0.1, 64);
const muted = q.get('mute') === '1';

// ---- settings -----------------------------------------------------------------------------------

function loadSettings() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { saved = null; }
  const s = saved && typeof saved === 'object' ? saved : {};
  const last = s.last && typeof s.last === 'object' ? s.last : {};
  const factions = {};
  for (const [device, f] of Object.entries(last.factions || {})) if (known(FACTIONS, f)) factions[device] = f;
  return {
    music: s.music !== false,
    sfx: s.sfx !== false,
    // A first visit starts on easy bots. Normal ones beat a new family before it learns the
    // buttons. After that, the lobby remembers whatever was picked last.
    last: { map: known(MAPS, last.map) ? last.map : MAP_ORDER[0], difficulty: known(DIFFICULTY, last.difficulty) ? last.difficulty : 'easy', factions },
  };
}

const settings = loadSettings();
// A &mute=1 visit is quiet, but it does not change what we remember, unless someone turns the
// sound back on by hand.
const remembered = { music: settings.music, sfx: settings.sfx };
if (muted) { settings.music = false; settings.sfx = false; }

function saveSettings() {
  const out = { ...settings };
  if (muted && !out.music) out.music = remembered.music;
  if (muted && !out.sfx) out.sfx = remembered.sfx;
  try { localStorage.setItem(STORE, JSON.stringify(out)); } catch { /* private mode: we forget, and that is fine */ }
}
function onSettings() {
  audio.setOptions({ music: settings.music, sfx: settings.sfx });
  saveSettings();
}

// ---- the pieces ---------------------------------------------------------------------------------

const canvas = document.getElementById('view');
const root = document.getElementById('ui');
const input = new Input();
const audio = new GameAudio();
audio.setOptions({ music: settings.music, sfx: settings.sfx });
input.onGesture = () => { audio.resume(); };
const renderer = createRenderer(canvas);
const hud = createHud();

const S = {
  state: 'title',
  match: null,               // the real game: a ?play= link, the lobby's choice, or bots on their own
  title: null,               // the game behind the title page
  titles: new Map(),         // map id -> its title-page game, kept so a second look carries on
  clock: 0,                  // real seconds since the page opened
  intensity: 0.3, heatT: 0,  // how hot the fight sounds, smoothed
  keepAlarm: -99,            // when a human's keep last cried for help
  seenPads: new Set(),       // gamepads we have seen at least once
  told: new Map(),           // trouble already logged, with a count
  problems: 0,               // renderer problems already passed on
  perf: [],                  // the last 300 frames: { ms, gap }
  frames: 0,                 // frames drawn since the page opened, so tests can wait for a few
  lastInput: 0,              // when somebody last pressed or pushed anything, on any device
  keysThisFrame: false,      // the keyboard or mouse pressed something this frame
  whistle: false,            // blow the whistle on the first frame of a new game's first round
};
const current = () => (S.state === 'title' ? S.title : S.match);

const lobby = createLobby(root, {
  audio, settings, onSettings,
  onMap(mapId) { if (S.state === 'title') showTitleGame(mapId); },
  onStart(config) { startPlay(config); },
});
const overlays = createOverlays(root, {
  audio, settings, onSettings,
  onResume() {
    // A seat that lost its gamepad waits for one to claim it. Only the keyboard may carry on
    // without it (a gamepad with a flat battery should not trap anybody).
    if (!S.keysThisFrame && askForPad()) return;
    overlays.hide();
    if (S.match) S.state = 'play';
  },
  onQuit() { toTitle(); },
  onAgain() {
    const m = S.match;
    if (!m) { toTitle(); return; }
    // The seats as they are now, so a gamepad that came back under a new number keeps its seat.
    const seats = m.config.seats.map((s) => {
      const h = m.humans.find((x) => x.player === s.slot);
      return h ? { ...s, device: h.device || h.was || s.device } : s;
    });
    startPlay({ ...m.config, seats, seed: newSeed() });
  },
});

// Runs one piece of the frame. If it throws, the trouble is told and the rest of the frame goes on.
// drew: the piece draws, so put the pen back as it was, in case it left a clip or a save() behind.
// Nothing of ours is saved across pieces, so unwinding to the bottom of the stack is safe.
function fence(fn, drew = false) {
  try {
    fn();
  } catch (err) {
    trouble(err);
    const c = drew && renderer.ctx;
    if (c) {
      for (let i = 0; i < 16; i++) c.restore();
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
      if (c.setLineDash) c.setLineDash([]);
    }
  }
}

// ---- matches ------------------------------------------------------------------------------------

// A match from a config: { map, difficulty, seed, seats: [{ slot, kind, faction, device }] }.
function makeMatch(config, { title = false } = {}) {
  const map = known(MAPS, config.map) ? MAPS[config.map] : MAPS[MAP_ORDER[0]];
  const asked = known(DIFFICULTY, config.difficulty) ? config.difficulty : 'normal';
  const seed = Number.isFinite(config.seed) ? config.seed >>> 0 : newSeed();
  const given = new Map((config.seats || []).map((s, i) => [Number.isInteger(s.slot) ? s.slot : i, s]));
  const seats = map.slots.map((slot, i) => {
    const s = given.get(i) || {};
    return {
      slot: i,
      kind: s.kind === 'human' ? 'human' : 'bot',
      faction: known(FACTIONS, s.faction) ? s.faction : FACTION_ORDER[i % FACTION_ORDER.length],
      device: s.kind === 'human' ? s.device || null : null,
    };
  });
  // Easy bots are too polite to finish each other off. With nobody playing, they would stand
  // about for twenty minutes, so a game that is only watched is played at normal (watchedAt, which
  // the title page uses to say so).
  const difficulty = seats.every((s) => s.kind === 'bot') ? watchedAt(asked) : asked;
  // Everybody, bot or person, goes by their color. A child knows they are Blue. They do not know
  // they are Player 2.
  const game = createGame({
    map, seed, difficulty,
    players: seats.map((s) => ({ slot: s.slot, faction: s.faction, kind: s.kind, difficulty, name: colorName(s.slot) || undefined })),
  });
  return {
    config: { map: map.id, difficulty, seed, seats },
    game, bots: createBots(game), title,
    // gone: the seat's gamepad went missing. device is then null, and was is the one it had,
    // until any gamepad claims the seat with a press.
    humans: seats.filter((s) => s.kind === 'human').map((s) => ({ player: s.slot, device: s.device || 'kbm', was: null, controller: null, gone: false, nagT: 0, nagText: '' })),
    spectator: null, views: [], overview: null, fitted: '',
    acc: 0, overAt: null,
  };
}

// Windows for a match, from the screen's size. Controllers are made the first time.
function fit(m, force = false) {
  const W = renderer.width, H = renderer.height;
  const n = Math.max(1, m.humans.length);
  const key = `${n}|${W}x${H}`;
  if (!force && key === m.fitted) return;
  m.fitted = key;
  const { rects, overview } = layoutViews(n, W, H);
  m.overview = overview;
  if (m.humans.length) {
    m.humans.forEach((h, i) => {
      if (h.controller) h.controller.setRect(rects[i]);
      // A person's own clicks, refusals, and "ready" chime come from their side of the room, as
      // their alarms do.
      else h.controller = createController(m.game, { player: h.player, device: h.device, rect: rects[i], hud, sfx: (name) => audio.sfx(name, { pan: panFor(h.player) }), minimap: () => renderer.minimap });
    });
    m.views = m.humans.map((h) => h.controller.view);
  } else {
    if (m.spectator) m.spectator.setRect(rects[0]);
    else m.spectator = createSpectator(m.game, { rect: rects[0] });
    m.views = [m.spectator.view];
  }
}

// One step of the world, and the news shared out. The news is taken straight after the step, and
// each one it is shared with is fenced, so a fault in the bots or the band cannot hold up the
// world or pile up the news.
function stepOnce(m, { sound = false, feed = true } = {}) {
  const g = m.game;
  g.step(STEP);
  const events = g.takeEvents();
  fence(() => m.bots.step(STEP));
  if (g.phase === 'over' && m.overAt === null) m.overAt = S.clock;
  if (!events.length || !feed) return;
  fence(() => renderer.addEvents(events));
  for (const h of m.humans) if (h.controller) fence(() => h.controller.onEvents(events));
  if (m.spectator) fence(() => m.spectator.onEvents(events));
  if (sound) fence(() => audio.onEvents(events, { audible, game: g, panFor }));
  for (const ev of events) {
    if (ev.type === 'alert' && ev.kind === 'keep' && m.humans.some((h) => h.player === ev.player)) S.keepAlarm = S.clock;
  }
}

// Real time in, fixed steps out. &speed=N takes N times as many. Each step is paid for before it
// is taken, so a step that throws still costs its time, and the world cannot speed up.
function runWorld(m, dt, opts) {
  const most = Math.ceil(MAX_STEPS * speed);
  m.acc = Math.min(m.acc + dt * speed, most * STEP);
  let n = 0;
  while (m.acc >= STEP - 1e-9 && n < most) {
    m.acc -= STEP;
    n++;
    stepOnce(m, opts);
  }
}

// Plays a game forward quickly, with nobody looking: for &t= and the title page's head start.
function fastForward(m, seconds, dt = STEP) {
  const g = m.game;
  for (let t = 0; t < seconds - 1e-9 && g.phase !== 'over'; t += dt) {
    g.step(dt);
    m.bots.step(dt);
    g.takeEvents();
  }
}

// Whether a human (or the spectator, in a game with no humans) can see a spot of the world.
function seen(views, x, y, margin = 80) {
  for (const v of views) {
    const z = v.cam.zoom || 1;
    if (Math.abs(x - v.cam.x) <= v.rect.w / 2 / z + margin && Math.abs(y - v.cam.y) <= v.rect.h / 2 / z + margin) return true;
  }
  return false;
}
function audible(x, y) {
  const m = S.match;
  return !!m && seen(m.views, x, y);
}
// Where in the room a person's own news comes from: toward their window's side of the screen.
function panFor(player) {
  const m = S.match;
  const v = m && m.views.find((x) => x.player === player);
  const W = renderer.width;
  if (!v || !v.rect || !(W > 0)) return 0;
  return clamp(((v.rect.x + v.rect.w / 2) / W * 2 - 1) * 0.6, -0.6, 0.6);
}

// ---- the title page -----------------------------------------------------------------------------

// A bots-only game for behind the title page. later: play its head start bit by bit, later.
function titleMatch(mapId, { later = false } = {}) {
  const map = known(MAPS, mapId) ? MAPS[mapId] : MAPS[MAP_ORDER[0]];
  const seed = newSeed();
  const factions = makeRng(seed).shuffle([...FACTION_ORDER]);
  const m = makeMatch({
    map: map.id, difficulty: 'normal', seed,
    seats: map.slots.map((_, i) => ({ slot: i, kind: 'bot', faction: factions[i % factions.length] })),
  }, { title: true });
  m.headStart = HEAD_START;
  if (!later) headStart(m);
  return m;
}

// A head start, so there is something going on behind the menu. Steps of 1/30 s keep it quick.
// ms: play only about that many milliseconds' worth now, a second of game at a time.
function headStart(m, ms = Infinity) {
  const end = performance.now() + ms;
  while (m.headStart > 0 && m.game.phase !== 'over') {
    const chunk = Math.min(1, m.headStart);
    fastForward(m, chunk, 1 / 30);
    m.headStart -= chunk;
    if (performance.now() >= end) return;
  }
  m.headStart = 0;
}

// The other maps' title games are made a little at a time while the title page is up, a few
// milliseconds a frame, so a first look at a map costs only its ground, the same as a second look.
function prepareTitles() {
  if (S.frames < 30) return;   // let the page settle, and the lobby make its pictures, first
  for (const id of MAP_ORDER) {
    const m = S.titles.get(id);
    if (!m) { S.titles.set(id, titleMatch(id, { later: true })); return; }
    if (m.headStart > 0) { headStart(m, 3); return; }
  }
}

function showTitleGame(mapId) {
  let m = S.titles.get(mapId);
  if (!m || m.game.phase === 'over') {
    m = titleMatch(mapId);
    S.titles.set(mapId, m);
  }
  headStart(m);   // whatever is left of it
  S.title = m;
  if (renderer.game !== m.game) renderer.setGame(m.game, { seed: m.config.seed, warm: false });
  fit(m, true);
}

function toTitle() {
  overlays.hide();
  S.state = 'title';
  S.match = null;
  lobby.show('where');
  showTitleGame(lobby.mapInFocus);
}

// ---- a real game --------------------------------------------------------------------------------

// Builds the game first and only then hides the menus, so a game that will not build leaves
// the title page (or the ending) up, with the trouble showing, instead of an empty screen.
function startPlay(config, { t = 0, round = 0, rich = false } = {}) {
  let m;
  try { m = makeMatch(config); } catch (err) { trouble(err); return null; }
  lobby.hide();
  overlays.hide();
  if (rich) for (const p of m.game.players) { m.game.grant(p.id, 5000); m.game.unlock(p.id, 'all'); }
  if (t > 0) fastForward(m, t);
  if (round >= 2) m.game.skipTo(Math.floor(round));
  m.game.takeEvents();
  renderer.setGame(m.game, { seed: m.config.seed });
  S.match = m;
  S.state = 'play';
  S.intensity = 0.3;
  S.keepAlarm = -99;
  // The referee blows the whistle for round 1, as for every round after. (The rules said so when
  // the game was made, but nobody was listening yet.)
  S.whistle = m.game.phase === 'fight';
  audio.setMusic(null);   // a new game: the band starts every song from the top
  fit(m, true);
  return m;
}

// extra: more for the pause card, such as { hidden: true } when the page was hidden.
function pause(device, extra = {}) {
  if (S.state !== 'play') return;
  S.state = 'paused';
  // watching: nobody is playing, so the card offers to stop watching, not to give up.
  // mine: the side of whoever paused, so the card can remind them what their knacks do.
  overlays.showPause({ device, watching: !(S.match && S.match.humans.length), mine: sideOf(S.match && S.match.humans.find((h) => h.device === device)), ...extra });
}
function sideOf(h) {
  const g = S.match ? S.match.game : null;
  const p = h && g ? g.players[h.player] : null;
  // From round superRound on, a super not yet taken is card 1 on the next cards.
  return p ? { faction: p.faction, color: colorName(p.id), superOn: !!(p.super && p.super.unlocked), superNext: g.round >= RULES.superRound } : null;
}

// The pause card asks for the first seat whose gamepad went missing, by color. Any gamepad may
// claim it with a press. False if no seat is waiting.
function askForPad() {
  const m = S.match;
  const h = m && m.humans.find((x) => x.gone);
  if (!h) return false;
  S.state = 'paused';
  overlays.showPause({
    device: h.was || 'pad0', lost: true, player: h.player, color: colorName(h.player), mine: sideOf(h),
    waiting: m.humans.filter((x) => x.gone).map((x) => colorName(x.player)),
  });
  return true;
}

function showEnding() {
  const m = S.match;
  S.state = 'ending';
  // devices: what each person played with, so the ending can say 'Gamepad 2' under 'Blue'.
  const devices = Object.fromEntries(m.humans.map((h) => [h.player, h.device || h.was || null]));
  overlays.showEnding({ game: m.game, humans: m.humans.map((h) => h.player), devices });
}

// ---- gamepads coming and going ------------------------------------------------------------------

const anyPressed = (s) => BUTTONS.some((b) => s.pressed[b]);

// Returns the gamepads whose press this frame was claiming a seat, so it does nothing else.
function watchPads(states) {
  const here = new Set(states.map((s) => s.id));
  for (const id of here) if (id !== 'kbm') S.seenPads.add(id);
  // A gamepad press may wake the band, where the browser allows it. Where the browser can say it
  // has had no key or click yet, asking would only be refused, so we do not ask.
  const ua = navigator.userActivation;
  if ((!ua || ua.hasBeenActive) && audio.waiting && states.some((s) => s.id !== 'kbm' && anyPressed(s))) audio.resume();
  const claimed = new Set();
  const m = S.match;
  if (!m || S.state === 'title') return claimed;
  // A seat whose gamepad vanishes lets go of it, and waits. Gamepads that come back may come back
  // under other numbers, so a number alone never puts anybody back in a seat.
  let lost = false;
  for (const h of m.humans) {
    if (h.gone || h.device === 'kbm' || here.has(h.device) || !S.seenPads.has(h.device)) continue;
    h.gone = true;
    h.was = h.device;
    h.device = null;
    h.nagT = 0;
    lost = true;
  }
  // A press on a gamepad that has no seat claims the first seat that waits. The pause card names
  // that seat's color, so the right child presses.
  for (const s of states) {
    if (s.id === 'kbm' || !anyPressed(s) || m.humans.some((h) => h.device === s.id)) continue;
    const h = m.humans.find((x) => x.gone);
    if (!h) break;
    h.device = s.id;
    h.gone = false;
    h.was = null;
    claimed.add(s.id);
    if (h.controller) {
      const v = h.controller.view;
      v.device = s.id;
      v.deviceKind = 'pad';
      // The "missing" note is old news now.
      const stale = v.toasts ? v.toasts.findIndex((t) => t.text === h.nagText) : -1;
      if (stale >= 0) v.toasts.splice(stale, 1);
      h.controller.toast(toast('welcomeBack'));
    }
  }
  if (S.state === 'play' && lost) askForPad();
  // While paused: say so if a gamepad wanders off now, and ask for the next seat after a claim.
  else if (S.state === 'paused' && (lost || (claimed.size && m.humans.some((h) => h.gone)))) askForPad();
  return claimed;
}

// A seat with no gamepad says so in its own window, every few seconds, until one claims it.
function nagMissing(m, dt) {
  for (const h of m.humans) {
    if (!h.gone || !h.controller) continue;
    h.nagT -= dt;
    if (h.nagT > 0) continue;
    h.nagT = 3;
    const name = deviceName(h.was || 'pad0');
    let text = toast('padMissing', { device: name, color: colorName(h.player) });
    if (!text && typeof PAUSE.lost === 'function') text = PAUSE.lost(name, 'pad');
    h.nagText = text;
    h.controller.toast(text);
  }
}

// A gamepad couch that came straight into a fight (a ?play= link, or a title page nobody touched
// with a key) hears nothing, and the title page's line about it is gone. Each window says so once,
// a few seconds in, and the note goes as soon as the band is let in.
const BAND_NOTE_AT = 3;
function tellBand(m) {
  const text = toast('bandWaiting');
  if (!text) return;
  if (!m.bandTold) {
    if (m.game.time < BAND_NOTE_AT || !audio.waiting) return;
    m.bandTold = true;
    for (const h of m.humans) if (h.controller) h.controller.toast(text, 'news', 8);
  } else if (!audio.waiting && !m.bandGone) {
    m.bandGone = true;
    for (const h of m.humans) {
      const v = h.controller && h.controller.view;
      if (v) v.toasts = v.toasts.filter((t) => t.text !== text);
    }
  }
}

// ---- every frame --------------------------------------------------------------------------------

const IDLE = Object.freeze({ id: null, move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, pointer: null, held: {}, pressed: {}, released: {}, nav: {} });

function pollAll() {
  const states = input.devices().map((id) => input.poll(id));
  input.endFrame();
  return states;
}

// claimed: gamepads whose press this frame claimed a seat. That press does nothing else.
function play(states, dt, claimed) {
  const m = S.match;
  // Start on a player's device pauses (Esc or P on the keyboard). The keyboard may always pause,
  // and in a game with nobody playing, anyone may. A gamepad's Back does not: in a fight it is the
  // super. The keyboard's Back is Tab, and its super is R, so Tab still pauses and shows the controls.
  for (const s of states) {
    if (!(s.pressed.start || (s.id === 'kbm' && s.pressed.back)) || claimed.has(s.id)) continue;
    if (s.id === 'kbm' || !m.humans.length || m.humans.some((h) => h.device === s.id)) { pause(s.id); return; }
  }
  if (S.whistle) { S.whistle = false; audio.sfx('round_start'); }
  const byId = new Map(states.map((s) => [s.id, s]));
  for (const h of m.humans) fence(() => h.controller.update((!claimed.has(h.device) && byId.get(h.device)) || IDLE, dt));
  if (m.spectator) fence(() => m.spectator.update(dt));
  nagMissing(m, dt);
  fence(() => tellBand(m));
  runWorld(m, dt, { sound: true });
  if (m.overAt !== null && S.clock - m.overAt >= CHEER_FOR) showEnding();
}

function update(dt) {
  renderer.resize();
  const states = pollAll();
  S.keysThisFrame = states.some((s) => s.id === 'kbm' && anyPressed(s));
  if (states.some((s) => anyPressed(s) || Math.hypot(s.move.x, s.move.y) > 0.3 || Math.hypot(s.aim.x, s.aim.y) > 0.3 || (s.pointer && s.pointer.moved))) S.lastInput = S.clock;
  const claimed = watchPads(states);
  const state = S.state;   // one owner of the buttons a frame, even if it changes on the way
  if (state === 'title') {
    fence(() => lobby.update(states, dt));
    const t = S.title;
    if (S.state === 'title' && t) {
      fence(() => {
        fit(t);
        t.spectator.update(dt);
        runWorld(t, dt, { sound: false });
        if (t.overAt !== null && S.clock - t.overAt > TITLE_REST) { S.titles.delete(t.config.map); showTitleGame(t.config.map); }
      });
      fence(prepareTitles);
    }
  } else if (state === 'play') {
    fit(S.match);
    play(states, dt, claimed);
  } else if (state === 'paused') {
    fit(S.match);
    fence(() => overlays.update(states, dt));
  } else if (state === 'ending') {
    fit(S.match);
    fence(() => overlays.update(states, dt));
    // The world is over, but the winners still cheer.
    if (S.state === 'ending') runWorld(S.match, dt, { sound: false });
  }
  fence(() => music(dt));
  keepAwake();
  passOnProblems();
}

// The song for the moment, and how hot the fight is near the people watching.
function music(dt) {
  let want = null;
  const m = S.match;
  if (S.state === 'title') want = 'title';
  else if (m) {
    const g = m.game;
    if (g.phase === 'over') want = wonOrLost(m);
    else if (g.phase === 'intermission') want = 'shop';
    else want = TRACKS[g.map.theme] ? g.map.theme : TRACKS[g.map.id] ? g.map.id : 'title';
  }
  audio.setMusic(want);
  if (!m || S.state !== 'play' || m.game.phase !== 'fight') return;
  S.heatT -= dt;
  if (S.heatT > 0) return;
  S.heatT = 0.25;
  let fighting = 0;
  for (const u of m.game.units) if (!u.dead && u.target !== null && u.target !== undefined && seen(m.views, u.x, u.y, 60)) fighting++;
  const alarm = S.clock - S.keepAlarm < 6 ? 0.35 : 0;
  const target = Math.min(1, 0.3 + 0.7 * Math.min(1, fighting / 24) + alarm);
  S.intensity += (target - S.intensity) * (1 - Math.exp(-0.25 / 2.5));
  audio.setIntensity(S.intensity);
}

function wonOrLost(m) {
  if (!m.humans.length) return 'win';   // nobody was playing, so everybody gets to cheer
  const team = m.game.winner;
  // A draw: nobody gets the concert, and the band puts everyone on hold.
  if (team === null || team === undefined) return 'shop';
  return m.humans.some((h) => m.game.players[h.player].team === team) ? 'win' : 'lose';
}

// Each window, its HUD, and the whole-map quarter are drawn on their own, so one that breaks
// does not blank the others.
function draw(time, dt) {
  const m = current();
  renderer.begin(time, S.state === 'paused' ? 0 : dt);
  try {
    if (m && m.views.length) {
      if (renderer.game !== m.game) renderer.setGame(m.game, { seed: m.config.seed, warm: false });
      fence(() => renderer.warm(4));
      const opts = { minimap: renderer.minimap, views: m.views, audio };
      for (const v of m.views) {
        fence(() => renderer.drawWorld(v, m.game, m.views), true);
        if (S.state !== 'title') fence(() => hud.draw(renderer.ctx, v, m.game, time, { ...opts, deviceKind: v.deviceKind }), true);
      }
      if (m.overview) fence(() => renderer.drawOverview(m.overview, m.game, m.views), true);
    }
  } finally {
    renderer.end();
  }
}

// ---- the screen stays awake, and a hidden page waits ---------------------------------------------

// Gamepads do not tell the computer that anybody is there, so on a couch with only gamepads the
// screen could go to sleep in the middle of a fight. We ask it not to: always in a fight, and on
// the other screens for a while after the last press. The browser lets go when the page is
// hidden, so we ask again when it comes back.
const AWAKE_AFTER_INPUT = 10 * 60;   // seconds the menus keep the screen awake after a press
const wake = { lock: null, asking: false, retryAt: 0 };
function keepAwake() {
  const want = S.state === 'play' || S.clock - S.lastInput < AWAKE_AFTER_INPUT;
  if (!want) {
    const lock = wake.lock;
    wake.lock = null;
    if (lock) lock.release().catch(() => {});
    return;
  }
  if (wake.lock || wake.asking || S.clock < wake.retryAt || document.hidden) return;
  if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') return;
  wake.asking = true;
  navigator.wakeLock.request('screen').then((lock) => {
    wake.asking = false;
    wake.lock = lock;
    lock.addEventListener('release', () => { if (wake.lock === lock) wake.lock = null; });
  }, () => {
    // Not allowed here (a browser setting, or low battery). Ask again in a while, not every frame.
    wake.asking = false;
    wake.retryAt = S.clock + 30;
  });
}

// A hidden page pauses the fight and sends the band to sleep. Coming back, the pause card waits
// for somebody to press Start, so nobody is dropped back into a fight mid-swing.
document.addEventListener('visibilitychange', () => {
  try {
    if (document.hidden) {
      // The card shows the controls of whoever is playing first, a gamepad on a gamepad couch.
      const first = S.match && S.match.humans.find((h) => h.device);
      if (S.state === 'play') pause(first ? first.device : 'kbm', { hidden: true });
      audio.hush(true);
    } else {
      audio.hush(false);
    }
  } catch (err) { trouble(err); }
});

// ---- trouble ------------------------------------------------------------------------------------

function trouble(err) {
  const msg = String((err && err.message) || err);
  const n = (S.told.get(msg) || 0) + 1;
  S.told.set(msg, n);
  if (n === 1 || n % 600 === 0) console.error(err);   // once, and now and then after, not every frame
  try { overlays.trouble(err); } catch { /* the box itself is broken; the console has it */ }
}

// The renderer skips a broken layer and says so once. Pass that on, so somebody sees it.
function passOnProblems() {
  while (S.problems < renderer.problems.length) trouble(new Error(`The renderer skipped a layer. ${renderer.problems[S.problems++]}`));
}

addEventListener('error', (e) => trouble(e.error || e.message));
addEventListener('unhandledrejection', (e) => trouble(e.reason));

let last = null;
function frame(now) {
  requestAnimationFrame(frame);   // first, so nothing below can stop the next frame coming
  const dt = last === null ? STEP : clamp((now - last) / 1000, 0, 0.1);
  const gap = last === null ? 0 : now - last;
  last = now;
  S.clock += dt;
  const t0 = performance.now();
  try { update(dt); } catch (err) { trouble(err); }
  try { draw(now / 1000, dt); } catch (err) { trouble(err); }
  S.frames++;
  S.perf.push({ ms: performance.now() - t0, gap });
  if (S.perf.length > 300) S.perf.shift();
}

// ---- test links ---------------------------------------------------------------------------------
//   ?demo=meadow            bots on their own, with one spectator window
//   ?play=meadow&humans=2   no title page. The keyboard is human 1, and gamepads are the rest.
//                           Humans take the map's human seats first, then bot seats.
//   &factions=men,orcs      factions in slot order (the rest are shuffled in)
//   &difficulty=hard  &seed=7  &mute=1
//   &t=90                   play 90 seconds forward first
//   &round=3                start in the intermission before round 3
//   &speed=20               the world runs 20 times as fast
//   &rich=1                 money and every unlock for every player, for screenshots

function linkConfig(mapId, humans) {
  const map = MAPS[mapId];
  const seed = num('seed', null) ?? newSeed();
  const wanted = (q.get('factions') || '').split(',').map((s) => s.trim()).filter((f) => known(FACTIONS, f));
  const spare = makeRng(seed ^ 0x5eed).shuffle(FACTION_ORDER.filter((f) => !wanted.includes(f)));
  const factions = map.slots.map((_, i) => wanted[i] || spare.shift() || FACTION_ORDER[i % FACTION_ORDER.length]);
  const seats = map.slots.map((_, i) => ({ slot: i, kind: 'bot', faction: factions[i], device: null }));
  const order = map.slots.map((s, i) => i).sort((a, b) => (map.slots[a].kind === 'human' ? 0 : 1) - (map.slots[b].kind === 'human' ? 0 : 1) || a - b);
  order.slice(0, clamp(Math.floor(humans), 0, Math.min(DEVICES.length, map.slots.length))).forEach((slot, k) => {
    seats[slot].kind = 'human';
    seats[slot].device = DEVICES[k];
  });
  const difficulty = known(DIFFICULTY, q.get('difficulty')) ? q.get('difficulty') : settings.last.difficulty;
  return { map: mapId, difficulty, seed, seats };
}

function linkStart() {
  const opts = { t: Math.max(0, num('t', 0)), round: num('round', 0), rich: q.get('rich') === '1' };
  if (known(MAPS, q.get('demo'))) return !!startPlay(linkConfig(q.get('demo'), 0), opts);
  if (known(MAPS, q.get('play'))) return !!startPlay(linkConfig(q.get('play'), num('humans', 1)), opts);
  return false;
}

// ---- window.app: the live pieces ----------------------------------------------------------------

window.app = {
  renderer, hud, audio, input, lobby, overlays, settings,
  get state() { return S.state; },
  get match() { return current(); },
  get game() { const m = current(); return m ? m.game : null; },
  get bots() { const m = current(); return m ? m.bots : null; },
  get views() { const m = current(); return m ? m.views : []; },
  get controllers() { const m = S.state === 'title' ? null : S.match; return m ? m.humans.map((h) => h.controller) : []; },
  get spectator() { const m = current(); return m ? m.spectator : null; },
  get config() { return S.match ? S.match.config : null; },
  get speed() { return speed; },
  get frames() { return S.frames; },
  // True while there is sound to hear but the browser is waiting for a key press or a click
  // before it lets the band start. Gamepad buttons do not count. The title page says so.
  get soundWaiting() { return audio.waiting; },
  // Whether the screen is being kept awake right now.
  get awake() { return !!wake.lock; },
  // Moves the game on screen forward by some seconds at once, with the news shared as usual.
  advance(seconds) { const m = current(); if (m) for (let t = 0; t < seconds - 1e-9; t += STEP) stepOnce(m); },
  // Frame times over the last 300 frames: script ms (update and draw), and ms from frame to frame.
  perf() {
    const ms = S.perf.map((f) => f.ms).sort((a, b) => a - b), gaps = S.perf.map((f) => f.gap).filter((g) => g > 0);
    const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
    return { frames: ms.length, avgMs: avg(ms), p95Ms: ms[Math.floor(ms.length * 0.95)] || 0, worstMs: ms[ms.length - 1] || 0, gapAvg: avg(gaps), gapWorst: Math.max(0, ...gaps) };
  },
};

// ---- off we go ----------------------------------------------------------------------------------

try {
  if (!linkStart()) toTitle();
} catch (err) {
  trouble(err);
  if (!S.title && !S.match) { try { toTitle(); } catch (again) { trouble(again); } }
}
requestAnimationFrame(frame);
