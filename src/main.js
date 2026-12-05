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
//   the frame    poll every device once, hand the buttons to whoever is in charge, step the
//                world at a fixed 1/60 s, share the events, set the music, then draw.
//   test links   ?demo=, ?play=, and friends. See linkStart() near the bottom.
//   window.app   the live pieces, for the console and for tools/smoke.mjs
//
// Nothing in here may stop the loop. Every frame is fenced: a trouble is logged, shown in the
// trouble box, and the next frame comes anyway.

import { Input, BUTTONS } from './input.js';
import { MAPS, MAP_ORDER } from './sim/maps.js';
import { createGame } from './sim/game.js';
import { createBots } from './sim/bots.js';
import { FACTIONS, FACTION_ORDER, DIFFICULTY } from './sim/config.js';
import { makeRng } from './sim/rng.js';
import { createRenderer, layoutViews } from './gfx/renderer.js';
import { createController, createSpectator } from './ui/controller.js';
import { createHud } from './ui/hud.js';
import { createLobby } from './ui/lobby.js';
import { createOverlays } from './ui/overlays.js';
import { GameAudio, TRACKS } from './audio/audio.js';
import { toast } from './words.js';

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
  for (const [device, f] of Object.entries(last.factions || {})) if (FACTIONS[f]) factions[device] = f;
  return {
    music: s.music !== false,
    sfx: s.sfx !== false,
    // A first visit starts on easy bots. Normal ones beat a new family before it learns the
    // buttons. After that, the lobby remembers whatever was picked last.
    last: { map: MAPS[last.map] ? last.map : MAP_ORDER[0], difficulty: DIFFICULTY[last.difficulty] ? last.difficulty : 'easy', factions },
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
const sfx = (name) => audio.sfx(name);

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
};
const current = () => (S.state === 'title' ? S.title : S.match);

const lobby = createLobby(root, {
  audio, settings, onSettings,
  onMap(mapId) { if (S.state === 'title') showTitleGame(mapId); },
  onStart(config) { startPlay(config); },
});
const overlays = createOverlays(root, {
  audio, settings, onSettings,
  onResume() { overlays.hide(); if (S.match) S.state = 'play'; },
  onQuit() { toTitle(); },
  onAgain() { if (S.match) startPlay({ ...S.match.config, seed: newSeed() }); else toTitle(); },
});

// ---- matches ------------------------------------------------------------------------------------

// A match from a config: { map, difficulty, seed, seats: [{ slot, kind, faction, device }] }.
function makeMatch(config, { title = false } = {}) {
  const map = MAPS[config.map] || MAPS[MAP_ORDER[0]];
  const difficulty = DIFFICULTY[config.difficulty] ? config.difficulty : 'normal';
  const seed = Number.isFinite(config.seed) ? config.seed >>> 0 : newSeed();
  const given = new Map((config.seats || []).map((s, i) => [Number.isInteger(s.slot) ? s.slot : i, s]));
  const seats = map.slots.map((slot, i) => {
    const s = given.get(i) || {};
    return {
      slot: i,
      kind: s.kind === 'human' ? 'human' : 'bot',
      faction: FACTIONS[s.faction] ? s.faction : FACTION_ORDER[i % FACTION_ORDER.length],
      device: s.kind === 'human' ? s.device || null : null,
    };
  });
  const game = createGame({
    map, seed, difficulty,
    players: seats.map((s) => ({ slot: s.slot, faction: s.faction, kind: s.kind, difficulty })),
  });
  return {
    config: { map: map.id, difficulty, seed, seats },
    game, bots: createBots(game), title,
    humans: seats.filter((s) => s.kind === 'human').map((s) => ({ player: s.slot, device: s.device || 'kbm', controller: null, gone: false })),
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
      else h.controller = createController(m.game, { player: h.player, device: h.device, rect: rects[i], hud, sfx, minimap: () => renderer.minimap });
    });
    m.views = m.humans.map((h) => h.controller.view);
  } else {
    if (m.spectator) m.spectator.setRect(rects[0]);
    else m.spectator = createSpectator(m.game, { rect: rects[0] });
    m.views = [m.spectator.view];
  }
}

// One step of the world, and the news shared out.
function stepOnce(m, { sound = false, feed = true } = {}) {
  const g = m.game;
  g.step(STEP);
  m.bots.step(STEP);
  const events = g.takeEvents();
  if (g.phase === 'over' && m.overAt === null) m.overAt = S.clock;
  if (!events.length || !feed) return;
  renderer.addEvents(events);
  for (const h of m.humans) if (h.controller) h.controller.onEvents(events);
  if (m.spectator) m.spectator.onEvents(events);
  if (sound) audio.onEvents(events, { audible, game: g });
  for (const ev of events) {
    if (ev.type === 'alert' && ev.kind === 'keep' && m.humans.some((h) => h.player === ev.player)) S.keepAlarm = S.clock;
  }
}

// Real time in, fixed steps out. &speed=N takes N times as many.
function runWorld(m, dt, opts) {
  const most = Math.ceil(MAX_STEPS * speed);
  m.acc = Math.min(m.acc + dt * speed, most * STEP);
  let n = 0;
  while (m.acc >= STEP - 1e-9 && n < most) {
    stepOnce(m, opts);
    m.acc -= STEP;
    n++;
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

// ---- the title page -----------------------------------------------------------------------------

function titleMatch(mapId) {
  const map = MAPS[mapId] || MAPS[MAP_ORDER[0]];
  const seed = newSeed();
  const factions = makeRng(seed).shuffle([...FACTION_ORDER]);
  const m = makeMatch({
    map: map.id, difficulty: 'normal', seed,
    seats: map.slots.map((_, i) => ({ slot: i, kind: 'bot', faction: factions[i % factions.length] })),
  }, { title: true });
  // A head start, so there is something going on behind the menu. Steps of 1/30 s keep it quick.
  fastForward(m, HEAD_START, 1 / 30);
  return m;
}

function showTitleGame(mapId) {
  let m = S.titles.get(mapId);
  if (!m || m.game.phase === 'over') {
    m = titleMatch(mapId);
    S.titles.set(mapId, m);
  }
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
  fit(m, true);
  return m;
}

function pause(device, lost = false) {
  if (S.state !== 'play') return;
  S.state = 'paused';
  overlays.showPause({ device, lost });
}

function showEnding() {
  const m = S.match;
  S.state = 'ending';
  overlays.showEnding({ game: m.game, humans: m.humans.map((h) => h.player) });
}

// ---- gamepads coming and going ------------------------------------------------------------------

const anyPressed = (s) => BUTTONS.some((b) => s.pressed[b]);

function watchPads(states) {
  const here = new Set(states.map((s) => s.id));
  for (const id of here) if (id !== 'kbm') S.seenPads.add(id);
  // A gamepad press may wake the band, where the browser allows it.
  if (states.some((s) => s.id !== 'kbm' && anyPressed(s))) audio.resume();
  const m = S.match;
  if (!m || S.state === 'title') return;
  const missing = (h) => h.device !== 'kbm' && !here.has(h.device) && S.seenPads.has(h.device);
  // A gamepad that comes back under a new number takes over for the one that went missing.
  for (const s of states) {
    if (s.id === 'kbm' || !anyPressed(s) || m.humans.some((h) => h.device === s.id)) continue;
    const lost = m.humans.find(missing);
    if (!lost) break;
    lost.device = s.id;
    lost.gone = false;
    if (lost.controller) { lost.controller.view.device = s.id; lost.controller.toast(toast('welcomeBack')); }
  }
  for (const h of m.humans) {
    if (!missing(h)) { h.gone = false; continue; }
    if (h.gone) continue;   // already said so; if they carried on without it, so be it
    h.gone = true;
    pause(h.device, true);
  }
}

// ---- every frame --------------------------------------------------------------------------------

const IDLE = Object.freeze({ id: null, move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, pointer: null, held: {}, pressed: {}, released: {}, nav: {} });

function pollAll() {
  const states = input.devices().map((id) => input.poll(id));
  input.endFrame();
  return states;
}

function play(states, dt) {
  const m = S.match;
  // Start or Back on a player's device pauses. The keyboard may always pause, and in a game
  // with nobody playing, anyone may.
  for (const s of states) {
    if (!(s.pressed.start || s.pressed.back)) continue;
    if (s.id === 'kbm' || !m.humans.length || m.humans.some((h) => h.device === s.id)) { pause(s.id); return; }
  }
  const byId = new Map(states.map((s) => [s.id, s]));
  for (const h of m.humans) h.controller.update(byId.get(h.device) || IDLE, dt);
  if (m.spectator) m.spectator.update(dt);
  runWorld(m, dt, { sound: true });
  if (m.overAt !== null && S.clock - m.overAt >= CHEER_FOR) showEnding();
}

function update(dt) {
  renderer.resize();
  const states = pollAll();
  watchPads(states);
  const state = S.state;   // one owner of the buttons a frame, even if it changes on the way
  if (state === 'title') {
    lobby.update(states, dt);
    const t = S.title;
    if (S.state === 'title' && t) {
      fit(t);
      t.spectator.update(dt);
      runWorld(t, dt, { sound: false });
      if (t.overAt !== null && S.clock - t.overAt > TITLE_REST) { S.titles.delete(t.config.map); showTitleGame(t.config.map); }
    }
  } else if (state === 'play') {
    fit(S.match);
    play(states, dt);
  } else if (state === 'paused') {
    fit(S.match);
    overlays.update(states, dt);
  } else if (state === 'ending') {
    fit(S.match);
    overlays.update(states, dt);
    // The world is over, but the winners still cheer.
    if (S.state === 'ending') runWorld(S.match, dt, { sound: false });
  }
  music(dt);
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
  if (team === null || team === undefined) return 'lose';
  return m.humans.some((h) => m.game.players[h.player].team === team) ? 'win' : 'lose';
}

function draw(time, dt) {
  const m = current();
  renderer.begin(time, S.state === 'paused' ? 0 : dt);
  if (m && m.views.length) {
    if (renderer.game !== m.game) renderer.setGame(m.game, { seed: m.config.seed, warm: false });
    renderer.warm(4);
    const opts = { minimap: renderer.minimap, views: m.views, audio };
    for (const v of m.views) {
      renderer.drawWorld(v, m.game, m.views);
      if (S.state !== 'title') hud.draw(renderer.ctx, v, m.game, time, { ...opts, deviceKind: v.deviceKind });
    }
    if (m.overview) renderer.drawOverview(m.overview, m.game, m.views);
  }
  renderer.end();
}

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
  const wanted = (q.get('factions') || '').split(',').map((s) => s.trim()).filter((f) => FACTIONS[f]);
  const spare = makeRng(seed ^ 0x5eed).shuffle(FACTION_ORDER.filter((f) => !wanted.includes(f)));
  const factions = map.slots.map((_, i) => wanted[i] || spare.shift() || FACTION_ORDER[i % FACTION_ORDER.length]);
  const seats = map.slots.map((_, i) => ({ slot: i, kind: 'bot', faction: factions[i], device: null }));
  const order = map.slots.map((s, i) => i).sort((a, b) => (map.slots[a].kind === 'human' ? 0 : 1) - (map.slots[b].kind === 'human' ? 0 : 1) || a - b);
  order.slice(0, clamp(Math.floor(humans), 0, Math.min(DEVICES.length, map.slots.length))).forEach((slot, k) => {
    seats[slot].kind = 'human';
    seats[slot].device = DEVICES[k];
  });
  const difficulty = DIFFICULTY[q.get('difficulty')] ? q.get('difficulty') : settings.last.difficulty;
  return { map: mapId, difficulty, seed, seats };
}

function linkStart() {
  const opts = { t: Math.max(0, num('t', 0)), round: num('round', 0), rich: q.get('rich') === '1' };
  if (MAPS[q.get('demo')]) return !!startPlay(linkConfig(q.get('demo'), 0), opts);
  if (MAPS[q.get('play')]) return !!startPlay(linkConfig(q.get('play'), num('humans', 1)), opts);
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
