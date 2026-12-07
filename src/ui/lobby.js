// The title page. Three steps, and each works with a gamepad, the keyboard, and the mouse:
//   1. where      pick one of the six maps, in one row: each card says its mode, its blurb, its
//                 terrain effect, and how many dungeons it has
//   2. who        sit down, pick a faction, and press ready. Seats nobody takes are bots. Each seat
//                 says where its keep is, and who it is where the seats are not alike (the castle)
//   3. controls   the button table, music and sound, and the song credits
//
//   import { createLobby } from './ui/lobby.js';
//   const lobby = createLobby(document.getElementById('ui'), { audio, settings, onSettings, onMap, onStart });
//   lobby.show();                // or show('who') or show('controls')
//   lobby.update(states, dt);    // every frame while it shows: one Input.poll() result per device
//   lobby.hide();   lobby.visible   lobby.step
//
// settings is a plain object the lobby reads and changes:
//   { music: true, sfx: true, last: { map, difficulty, factions: { [deviceId]: factionId } } }
// onSettings(settings) is called whenever any of it changes. onMap(mapId) is called when the map in
// focus changes (and once, the first time the lobby shows). lobby.mapInFocus says which it is now. onStart(config) is called when everyone
// is ready and the count of three is done, or when nobody sat down and someone chose to watch:
//   { map, difficulty, seed, seats: [{ slot, kind: 'human' | 'bot', faction, device: 'kbm' | 'pad0' | null }] }
// with one seat for every slot of the map, in slot order.
//
// The lobby builds its own DOM inside root and never touches the game or the canvas. Pictures
// (map thumbnails, crests, portraits) load on the side: if they fail, the words still work.
//
// Keys. Forward is A, RT (Enter), or a gamepad's Start: choose the map, sit down, then ready.
// Back is B, LT (Backspace), or the keyboard's Esc: ready, then seated, then gone, then the maps.
// Only the Watch button (Y, the 2 key, or a click) starts a game with nobody in it. Back or Tab
// opens Controls and settings. F switches full screen anywhere (see fullScreen below).
//
// The words name each device's own buttons: a seat's hints are for its own pad (a PlayStation
// pad's say Cross, a Switch pad's say B for its bottom button) or for the keyboard, and the words
// for everyone name the last pad pressed and the keys, or only keys when no gamepad is about.
//
// Extras, for tools and tests: lobby.join(device, slot?), lobby.state() (a copy of the seats and
// such), lobby.element. Shared with the overlays: el, keyed, buttonsFor, padWords, padWatcher,
// nowPlayingPanel, bandWaiting, controlsTable, clickWatcher, pictures, fullScreen. And with
// main.js: watchedAt, the level a game with nobody playing is played at.

import { FACTIONS, FACTION_ORDER, DIFFICULTY, DIFFICULTY_ORDER, PLAYER_COLORS } from '../sim/config.js';
import { MAPS, MAP_ORDER } from '../sim/maps.js';
import { deviceKind, deviceName, padStyle } from '../input.js';
import { makeRng } from '../sim/rng.js';
import { TITLE, TEASE, PREMISE, MODE_WORDS, LOBBY, PAUSE, CONTROLS, CREDITS, HAZARDS, SEAT_ROLES, tip, placeWords } from '../words.js';
import { buttonWord } from './glyphs.js';

const MAX_HUMANS = 4;
const GONE_AFTER = 2.5;     // seconds a seated device may be missing before its seat is let go
const COUNT_FROM = 3;       // the count of three, in seconds
const MESSAGE_FOR = 3.2;    // seconds a little note stays up
const THUMB = [480, 384];   // map thumbnail box in pixels (5 by 4). The map keeps its shape inside it.

// ---------------------------------------------------------------------------------------------
// A small kit for building the menus. The overlays use it too.
// ---------------------------------------------------------------------------------------------

// el('div', { className: 'x', 'data-act': 'go' }, 'words', child, [more, children])
export function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'className') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'style') node.style.cssText = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) node.append(kid);
  return node;
}

// ---- Whose buttons the words name
//
// The words in src/words.js name a gamepad's buttons the Xbox way ([A], [LB], [Start]) and the
// keyboard's keys by name ([Space], [Tab]). A page says which device it is talking to with how:
//   { kind: 'pad', style }   one gamepad: only its buttons, by its own names
//   { kind: 'kbm' }          the keyboard: only its keys
//   { kind: 'both', style }  everyone in the room: buttons by that pad's names, and the keys
// style is 'xbox', 'ps', or 'switch' (state.style from src/input.js). The names are the ones the
// HUD draws (buttonWord in src/ui/glyphs.js), so a Switch pad's bottom button is B, as printed.

const PAD_NAMES = { A: 'a', B: 'b', X: 'x', Y: 'y', LB: 'lb', RB: 'rb', LT: 'lt', RT: 'rt', L3: 'l3', R3: 'r3', Start: 'start', Back: 'back' };
const BOX = /\[([^\]]+)\]/;
// A run of boxes in a row, like '[A], [Space], or [Enter]' or '[LB] [RB] or [Q] [E]'.
const RUN = /\[[^\]]+\](?:(?:,? or |,? and | |, )\[[^\]]+\])*/g;
const isPad = (box) => Object.hasOwn(PAD_NAMES, box.slice(1, -1));

// A box's name for a pad of this style: [A] is [Cross] on a PlayStation pad, and [B] on a Switch.
const padBox = (box, style) => {
  const name = box.slice(1, -1);
  return isPad(box) && style ? `[${buttonWord(style, PAD_NAMES[name])}]` : box;
};

// The words, with only the buttons for how, by their own names.
export function buttonsFor(text, how = null) {
  if (!how || typeof text !== 'string') return text;
  const style = how.kind === 'kbm' ? null : (how.style || 'xbox');
  return text.replace(RUN, (run) => {
    const parts = run.split(/(\[[^\]]+\])/).filter((s) => s !== '');
    const boxes = parts.filter((s) => BOX.test(s));
    const joins = parts.filter((s) => !BOX.test(s));
    // Choices are split at 'or' and at the commas of a list with an 'or' in it. Boxes joined by
    // 'and' or a space go together: '[LB] and [RB]' is one choice.
    const choices = [];
    let cur = { boxes: [boxes[0]], joins: [] };
    const listOfChoices = joins.some((j) => / or /.test(j));
    joins.forEach((j, i) => {
      if (listOfChoices && (/ or /.test(j) || j === ', ')) { choices.push(cur); cur = { boxes: [], joins: [] }; } else cur.joins.push(j);
      cur.boxes.push(boxes[i + 1]);
    });
    choices.push(cur);
    const kindOf = (c) => (c.boxes.every(isPad) ? 'pad' : c.boxes.some(isPad) ? 'mixed' : 'kbm');
    let keep = choices;
    if (how.kind === 'pad' || how.kind === 'kbm') {
      keep = choices.filter((c) => kindOf(c) === how.kind || kindOf(c) === 'mixed');
      if (!keep.length) keep = choices;   // nothing of theirs here: say what there is
    }
    if (keep === choices) return style ? run.replace(/\[[^\]]+\]/g, (b) => padBox(b, style)) : run;
    const said = keep.map((c) => c.boxes.map((b, i) => (i ? c.joins[i - 1] : '') + padBox(b, style)).join(''));
    if (said.length < 3) return said.join(' or ');
    return `${said.slice(0, -1).join(', ')}, or ${said[said.length - 1]}`;
  });
}

// Plain words that name a pad's buttons, with no boxes: 'B, Y, and X', 'A button:'. Only the
// button names are changed, and only for a pad that is not an Xbox one.
export function padWords(text, style) {
  if (!style || style === 'xbox' || typeof text !== 'string') return text;
  return text.replace(/\b(LB|RB|LT|RT|L3|R3|Start|Back|A|B|X|Y)\b/g, (w) => buttonWord(style, PAD_NAMES[w]));
}

// Watches the devices for a page: what style each gamepad is, and which pad was pressed last.
// see(states) once a frame gives true when the names a page shows may have changed.
export function padWatcher() {
  const styles = new Map();   // pad id -> 'xbox' | 'ps' | 'switch'
  let last = null;            // the pad pressed most recently
  let fed = false;            // see() has been given a frame's states since the last reset()
  let shown = '';
  const touched = (st) => Object.values(st.pressed || {}).some(Boolean) || Object.values(st.nav || {}).some(Boolean);
  // Before a frame's states come in (a page drawn the moment it shows), ask the browser.
  const known = () => {
    if (fed || typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return styles;
    const list = new Map();
    try {
      [...(navigator.getGamepads() || [])].forEach((p, i) => { if (p && p.connected !== false && i < 8) list.set(`pad${i}`, padStyle(p.id)); });
    } catch { /* no gamepads here */ }
    return list;
  };
  const W = {
    styleOf: (id) => known().get(id) || 'xbox',
    // The room: everyone's buttons, by the last pad's names. With no gamepad about, only keys.
    room() {
      const all = known();
      if (!all.size) return { kind: 'kbm', style: null };
      return { kind: 'both', style: all.get(all.has(last) ? last : all.keys().next().value) };
    },
    // One device: its own buttons only.
    of: (device) => (deviceKind(device || 'kbm') === 'kbm' ? { kind: 'kbm', style: null } : { kind: 'pad', style: W.styleOf(device) }),
    // Forget the pads seen, for a page that has been away a while. The last pad pressed stays.
    reset() { fed = false; styles.clear(); shown = ''; },
    see(states) {
      fed = true;
      const here = new Set();
      for (const st of states || []) {
        if (!st || !st.id || st.id === 'kbm') continue;
        here.add(st.id);
        styles.set(st.id, st.style || 'xbox');
        if (touched(st)) last = st.id;
      }
      for (const id of [...styles.keys()]) if (!here.has(id)) styles.delete(id);
      const key = `${[...styles].join()}|${last}`;
      if (key === shown) return false;
      shown = key;
      return true;
    },
  };
  return W;
}

// Words with [X] marks turned into little key boxes: 'Press [A] to choose'.
// A box and the punctuation right after it stay on one line: '[A]:' never splits.
// how (optional): whose buttons to name, as in buttonsFor.
export function keyed(text, how = null) {
  text = buttonsFor(text, how);
  const out = [];
  const re = /\[([^\]]+)\]([:;,.)]*)/g;
  let at = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > at) out.push(text.slice(at, m.index));
    const box = el('kbd', { text: m[1] });
    out.push(m[2] ? el('span', { className: 'nowrap' }, box, m[2]) : box);
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

// True while the browser keeps the band quiet until somebody presses a key or clicks. A gamepad
// does not count. audio.waiting says so when the audio has it; otherwise this works it out.
export function bandWaiting(audio) {
  if (!audio) return false;
  if (typeof audio.waiting === 'boolean') return audio.waiting;
  const o = audio.options || {};
  if (o.music === false && o.sfx === false) return false;
  return !(audio.ctx && audio.ctx.state === 'running');
}

// The song that is playing, karaoke style: the sung part of the line in lime.
// Returns a function that repaints it, cheaply, and only when something changed.
export function nowPlayingPanel(audio, className = 'now ink') {
  const label = el('div', { className: 'now-label', text: LOBBY.nowPlaying });
  const title = el('div', { className: 'now-title' });
  const line = el('div', { className: 'karaoke' });
  const panel = el('section', { className, 'aria-live': 'off' }, label, title, line);
  let shown = null;
  const paint = () => {
    let key, np = null;
    const awake = !bandWaiting(audio);
    const musicOn = !(audio && audio.options && audio.options.music === false);
    if (audio && typeof audio.nowPlaying === 'function') {
      try { np = audio.nowPlaying(); } catch { np = null; }
    }
    if (!np || !np.title) key = `none|${awake}|${musicOn}`;
    else key = `${np.track}|${np.lyric}|${np.lit}|${np.lyric ? '' : np.next}|${awake}|${musicOn}`;
    if (key === shown) return;
    shown = key;
    title.textContent = '';
    line.textContent = '';
    if (!np || !np.title) {
      title.append(el('b', { text: 'The Catapults' }));
      line.append(el('span', { className: 'quiet', text: audio ? LOBBY.bandAsleep : LOBBY.noBand }));
      return;
    }
    title.append(el('b', { text: np.title }), ` ${LOBBY.by(np.artist)}`);
    if (!musicOn) line.append(el('span', { className: 'quiet', text: LOBBY.musicOff }));
    else if (!awake) line.append(el('span', { className: 'quiet', text: LOBBY.bandAsleep }));
    else if (np.lyric) line.append(el('span', { className: 'lit', text: np.lyric.slice(0, np.lit) }), np.lyric.slice(np.lit));
    else if (np.next) line.append(np.next);   // between lines, the next one waits, unlit
    else line.append(el('span', { className: 'quiet', text: LOBBY.instrumental }));
  };
  paint();
  return { panel, paint };
}

// The controls table. kinds: ['pad', 'kbm'] for both columns, or one of them. style: what the
// gamepad's buttons are called ('xbox', 'ps', or 'switch').
export function controlsTable(kinds = ['pad', 'kbm'], { menu = true, style = null } = {}) {
  const head = el('tr', {}, el('th', { text: LOBBY.whatItDoes }),
    kinds.map((k) => el('th', { text: k === 'pad' ? LOBBY.gamepad : LOBBY.keyboard })));
  const rows = CONTROLS.filter((r) => menu || !r.menu).map((r) => el('tr', {},
    el('td', { text: r.does }),
    kinds.map((k) => el('td', { className: 'btns', text: k === 'pad' ? padWords(r[k], style) : r[k] }))));
  return el('table', { className: 'ctl-table' }, el('thead', {}, head), el('tbody', {}, rows));
}

// A mouse click also comes through the input as the keyboard's RT (and Enter is RT too). The
// screens handle clicks themselves, so they ask this whether the keyboard's RT this frame was
// really a click, and ignore it if so.
export function clickWatcher() {
  let clicked = false;
  const mark = () => { clicked = true; };
  if (typeof window !== 'undefined') window.addEventListener('mousedown', mark, true);
  return {
    take() { const c = clicked; clicked = false; return c; },
    dispose() { if (typeof window !== 'undefined') window.removeEventListener('mousedown', mark, true); },
  };
}

// Pictures: crests, unit portraits, and map thumbnails. The drawing modules are loaded on the side,
// so a broken picture never breaks a menu.
export const pictures = {
  sprites: null, terrain: null, ready: null, thumbs: new Map(), listeners: new Set(), thumbing: false,
  load() {
    if (this.ready) return this.ready;
    const warn = (what) => (err) => console.warn(`The menus could not load ${what}. Words only.`, err);
    this.makeThumbs();
    this.ready = Promise.all([
      import('../gfx/sprites.js').then((m) => { this.sprites = m; }, warn('the pictures')),
      import('../gfx/terrain.js').then((m) => { this.terrain = m; }, warn('the maps')),
    ]).then(() => this.tell());
    return this.ready;
  },
  tell() { for (const fn of this.listeners) fn(); },
  // The map thumbnails cost 13 to 30 ms each to paint, which shows as a hitch on the title page.
  // So a worker paints them, off to the side (src/gfx/thumbs.js). Where a worker cannot draw, or
  // has not answered after a while, they are painted here instead, one at a time, when the page
  // has a quiet moment.
  makeThumbs() {
    if (this.thumbing) return;
    this.thumbing = true;
    const todo = () => MAP_ORDER.filter((id) => !this.thumbs.has(id));
    let worker = null, here = false, timer = 0;
    const stop = () => {
      if (timer) clearTimeout(timer);
      if (worker) { try { worker.terminate(); } catch { /* gone */ } worker = null; }
    };
    const paintHere = () => {
      stop();
      if (here) return;
      here = true;
      const quiet = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 120));
      const next = () => {
        const id = todo()[0];
        if (!id) return;
        if (!this.terrain) { this.load().then(() => { if (this.terrain) quiet(next); }); return; }
        quiet(() => { if (this.makeThumb(id)) this.tell(); next(); });
      };
      next();
    };
    try {
      if (typeof Worker === 'function' && typeof OffscreenCanvas === 'function') {
        worker = new Worker(new URL('../gfx/thumbs.js', import.meta.url), { type: 'module' });
      }
    } catch { worker = null; }
    if (!worker) { paintHere(); return; }
    worker.onmessage = (e) => {
      const { id, image, error } = (e && e.data) || {};
      if (image && !this.thumbs.has(id)) { this.thumbs.set(id, image); this.tell(); }
      if (error) { console.warn(`No thumbnail for ${id} from the worker. Painting it here.`, error); paintHere(); }
      if (!todo().length) stop();
    };
    worker.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); paintHere(); };
    worker.postMessage({ maps: todo(), box: THUMB });
    timer = setTimeout(() => { timer = 0; if (todo().length) paintHere(); }, 8000);
  },
  // A canvas with a faction's crest. Blank until the pictures load.
  crest(faction, className = 'crest', px = 144) {
    const c = el('canvas', { className, width: px, height: px, 'aria-hidden': 'true' });
    if (this.sprites) {
      try { this.sprites.drawCrest(c.getContext('2d'), faction, px / 2, px / 2, px * 0.96); } catch { /* words only */ }
    }
    return c;
  },
  // A canvas with a unit's portrait, in a player's color.
  icon(faction, key, color, px = 96) {
    const c = el('canvas', { width: px, height: px, 'aria-hidden': 'true' });
    if (this.sprites) {
      try { this.sprites.drawIcon(c.getContext('2d'), faction, key, color, px / 2, px / 2, px * 0.92); } catch { /* words only */ }
    }
    return c;
  },
  // Makes one map's thumbnail here, if it is not made yet. Returns true if it made one.
  makeThumb(mapId) {
    if (!this.terrain || this.thumbs.has(mapId)) return false;
    let thumb = null;
    try {
      // Just the map, at its own shape, so the card shows round it instead of a letterbox.
      thumb = this.terrain.mapThumbnail(MAPS[mapId], THUMB[0], THUMB[1]);
    } catch (err) {
      console.warn(`No thumbnail for ${mapId}.`, err);
    }
    this.thumbs.set(mapId, thumb);
    return true;
  },
  // A canvas showing a map's thumbnail, or a plain box until it is made.
  thumb(mapId, className = 'thumb') {
    const c = el('canvas', { className, width: THUMB[0], height: THUMB[1], 'aria-hidden': 'true' });
    const src = this.thumbs.get(mapId);
    if (src) {
      const g = c.getContext('2d');
      const x = Math.round((THUMB[0] - src.width) / 2), y = Math.round((THUMB[1] - src.height) / 2);
      g.drawImage(src, x, y);
      // A plain frame round the map itself.
      g.lineWidth = 6;
      g.strokeStyle = '#343231';
      g.strokeRect(x + 3, y + 3, src.width - 6, src.height - 6);
    }
    return c;
  },
};

const sfxOf = (audio) => (name) => { if (audio && audio.sfx) { try { audio.sfx(name); } catch { /* quiet */ } } };

// Full screen, for the TV. Browsers allow it only right after a key press or a click, so a
// gamepad's press is refused: toggle() then resolves false and the menus say to press F or click.
// The F key works anywhere, in a fight too. Where the browser allows it, Esc stays the game's
// (pause, and back), and holding Esc leaves full screen.
export const fullScreen = {
  get able() {
    return typeof document !== 'undefined' && !!document.documentElement && typeof document.documentElement.requestFullscreen === 'function' && document.fullscreenEnabled !== false;
  },
  get on() { return typeof document !== 'undefined' && !!document.fullscreenElement; },
  toggle() {
    if (!this.able) return Promise.resolve(false);
    try {
      if (this.on) return document.exitFullscreen().then(() => true, () => false);
      return document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => {
        try { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(['Escape']).catch(() => {}); } catch { /* not here */ }
        return true;
      }, () => false);
    } catch {
      return Promise.resolve(false);
    }
  },
  // Calls fn whenever full screen starts or stops (Esc, F11, or our button), so labels stay true.
  listen(fn) { if (typeof document !== 'undefined') document.addEventListener('fullscreenchange', fn); },
};
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyF' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) return;
    fullScreen.toggle();
  });
}

// The title SVG: a small catapult flinging a heart.
function logo() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `
    <path d="M8 56h34L25 40z" fill="#faf9f6"/>
    <circle cx="13" cy="57" r="5" fill="#343231" stroke="#faf9f6" stroke-width="3"/>
    <circle cx="37" cy="57" r="5" fill="#343231" stroke="#faf9f6" stroke-width="3"/>
    <path d="M25 42L48 17" stroke="#faf9f6" stroke-width="5" stroke-linecap="round"/>
    <path d="M47 31c-9-6-13-10-10-15 2-3.4 6.6-3 10 .8 3.4-3.8 8-4.2 10-.8 3 5-1 9-10 15z" fill="#32cd32" stroke="#faf9f6" stroke-width="2"/>`;
  return svg;
}

// A game with nobody playing is played at normal when easy is asked for: easy bots are too polite
// to finish each other off, and would stand about for twenty minutes. main.js makes the game by
// this rule, and the title page says so beside the Watch button.
export const watchedAt = (difficulty) => (difficulty === 'easy' ? 'normal' : difficulty);

// ---------------------------------------------------------------------------------------------

export function createLobby(root, options = {}) {
  const { audio = null } = options;
  const onSettings = options.onSettings || (() => {});
  const onMap = options.onMap || (() => {});
  const onStart = options.onStart || (() => {});
  const sfx = sfxOf(audio);

  const settings = options.settings || {};
  if (typeof settings.music !== 'boolean') settings.music = true;
  if (typeof settings.sfx !== 'boolean') settings.sfx = true;
  if (!settings.last || typeof settings.last !== 'object') settings.last = {};
  if (!settings.last.factions || typeof settings.last.factions !== 'object') settings.last.factions = {};
  const save = () => { try { onSettings(settings); } catch (err) { console.error(err); } };

  const host = el('div', { className: 'lobby', hidden: true });
  root.append(host);
  const clicks = clickWatcher();

  const seedBase = Number.isFinite(options.seed) ? options.seed >>> 0 : Math.floor(Math.random() * 2 ** 31);
  const S = {
    visible: false,
    step: 'where',
    back: 'where',            // the step the controls page goes back to
    focus: Math.max(0, MAP_ORDER.indexOf(settings.last.map)),
    reported: null,           // the map last handed to onMap
    map: null,                // the chosen map
    seats: [],                // one per slot: { device, faction, ready }
    prefs: [],                // one per slot: the order a bot there likes the factions in
    difficulty: DIFFICULTY[settings.last.difficulty] ? settings.last.difficulty : 'normal',
    count: null,              // seconds left in the count of three, or null
    visits: 0,
    tipN: Math.floor(Math.random() * 1000),
    missing: new Map(),       // device -> seconds it has been gone
    message: null, messageT: 0,
    ctl: 0,                   // which settings button is lit on the controls page
    fresh: true,              // the first update after show ignores buttons (they were for the last screen)
    awake: false,             // whether the band could be heard, the last time the page was drawn
    squeeze: 0,               // 1: the seats are drawn snug, 2: compact, 3: packed (smaller, every word), 4: cut (one line each), because they did not fit
    dirty: true,
  };
  let now = null;             // the karaoke panel on the page, if any
  const pads = padWatcher();  // which gamepads are about, and what their buttons are called

  // Browsers keep sound off until a key or a click (a gamepad does not count). Until then, every
  // page says how to let the band in. With no audio at all, or everything switched off, it is quiet.
  const bandAwake = () => !bandWaiting(audio);
  const bandNote = () => (bandAwake() ? null : el('p', { className: 'band-note' }, LOBBY.bandAsleep));

  const empty = () => ({ device: null, faction: null, ready: false });
  const map = () => MAPS[S.map];
  const seatOf = (device) => S.seats.findIndex((s) => s.device === device);
  const humans = () => S.seats.filter((s) => s.device).length;
  const dirty = () => { S.dirty = true; };
  const say = (text) => { S.message = text; S.messageT = MESSAGE_FOR; dirty(); };

  pictures.listeners.add(dirty);
  pictures.load();
  // A new window size may fit the seats differently.
  if (typeof window !== 'undefined') window.addEventListener('resize', dirty);

  // ---- What the bots will play: each likes the factions in its own shuffled order, and takes
  // the first one nobody sitting down has picked, and no bot before it has taken.
  function botFactions() {
    const used = new Set(S.seats.filter((s) => s.device).map((s) => s.faction));
    return S.seats.map((s, i) => {
      if (s.device) return s.faction;
      const f = S.prefs[i].find((id) => !used.has(id)) || S.prefs[i][0];
      used.add(f);
      return f;
    });
  }

  function setupSeats() {
    const m = map();
    const rng = makeRng((seedBase + S.visits * 7919 + MAP_ORDER.indexOf(S.map) * 104729) >>> 0);
    S.seats = m.slots.map(() => empty());
    S.prefs = m.slots.map(() => rng.shuffle([...FACTION_ORDER]));
    S.count = null;
    S.missing.clear();
  }

  function go(step) {
    if (step === 'where' && S.step !== 'where') S.tipN++;
    if (step === 'who' && !S.map) chooseMap(S.focus, { quiet: true });
    // A note was about the page it was said on. It does not follow anyone to the next one.
    if (step !== S.step) S.message = null;
    S.step = step;
    S.count = null;
    dirty();
  }

  function focusMap(i) {
    const n = MAP_ORDER.length;
    S.focus = ((i % n) + n) % n;
    report();
    sfx('ui_move');
    dirty();
  }

  function report() {
    const id = MAP_ORDER[S.focus];
    if (id === S.reported) return;
    S.reported = id;
    try { onMap(id); } catch (err) { console.error(err); }
  }

  function chooseMap(i, { quiet = false } = {}) {
    S.focus = i;
    report();
    S.map = MAP_ORDER[i];
    S.visits++;
    settings.last.map = S.map;
    save();
    setupSeats();
    if (!quiet) {
      S.message = null;
      S.step = 'who';
      sfx('ui_pick');
      dirty();
    }
  }

  // ---- Seats

  function join(device, slot = null) {
    if (!S.map) return false;
    if (seatOf(device) >= 0) return false;
    if (humans() >= MAX_HUMANS) { say(LOBBY.tooMany); sfx('ui_back'); return false; }
    let i = slot;
    if (i === null || i === undefined) {
      i = map().slots.findIndex((sl, k) => sl.kind === 'human' && !S.seats[k].device);
      if (i < 0) i = S.seats.findIndex((s) => !s.device);
      if (i < 0) { say(LOBBY.full); sfx('ui_back'); return false; }
    } else if (!S.seats[i]) {
      return false;
    } else if (S.seats[i].device) {
      say(LOBBY.taken(deviceName(S.seats[i].device)));
      sfx('ui_back');
      return false;
    }
    const remembered = settings.last.factions[device];
    const faction = FACTIONS[remembered] ? remembered : botFactions()[i];
    S.seats[i] = { device, faction, ready: false };
    S.missing.delete(device);
    sfx('ui_pick');
    dirty();
    return true;
  }

  function leave(slot) {
    if (!S.seats[slot] || !S.seats[slot].device) return;
    S.seats[slot] = empty();
    sfx('ui_back');
    dirty();
  }

  function moveSeat(device, dir) {
    const from = seatOf(device);
    const n = S.seats.length;
    if (from < 0) return;
    for (let k = 1; k < n; k++) {
      const i = (((from + dir * k) % n) + n) % n;
      if (!S.seats[i].device) {
        S.seats[i] = S.seats[from];
        S.seats[from] = empty();
        sfx('ui_move');
        dirty();
        return;
      }
    }
    say(LOBBY.noOther);
    sfx('ui_back');
  }

  function moveTo(device, slot) {
    const from = seatOf(device);
    if (from < 0 || from === slot || !S.seats[slot] || S.seats[slot].device) return;
    S.seats[slot] = S.seats[from];
    S.seats[slot].ready = false;
    S.seats[from] = empty();
    sfx('ui_move');
    dirty();
  }

  function turnFaction(slot, dir) {
    const s = S.seats[slot];
    if (!s || !s.device || s.ready) return;
    const n = FACTION_ORDER.length;
    s.faction = FACTION_ORDER[(((FACTION_ORDER.indexOf(s.faction) + dir) % n) + n) % n];
    settings.last.factions[s.device] = s.faction;
    save();
    sfx('ui_move');
    dirty();
  }

  function setReady(slot, ready) {
    const s = S.seats[slot];
    if (!s || !s.device || s.ready === ready) return;
    s.ready = ready;
    sfx(ready ? 'ui_pick' : 'ui_back');
    dirty();
  }

  // B, LT, or Backspace: ready goes to seated, seated goes to gone, and with nobody seated it goes
  // back to the maps. Someone standing up while others sit does nothing.
  function stepBack(device) {
    const i = seatOf(device);
    if (i >= 0) {
      if (S.seats[i].ready) setReady(i, false);
      else leave(i);
      return;
    }
    if (humans() === 0) { go('where'); sfx('ui_back'); }
  }

  function setDifficulty(id) {
    if (!DIFFICULTY[id] || id === S.difficulty) return;
    S.difficulty = id;
    settings.last.difficulty = id;
    save();
    sfx('ui_move');
    dirty();
  }
  function turnDifficulty(dir) {
    const i = DIFFICULTY_ORDER.indexOf(S.difficulty);
    const j = Math.max(0, Math.min(DIFFICULTY_ORDER.length - 1, i + dir));
    if (j === i) { sfx('ui_back'); return; }
    setDifficulty(DIFFICULTY_ORDER[j]);
  }

  function start() {
    const bots = botFactions();
    const config = {
      map: S.map,
      difficulty: S.difficulty,
      seed: Math.floor(Math.random() * 2 ** 31),
      seats: S.seats.map((s, i) => ({ slot: i, kind: s.device ? 'human' : 'bot', faction: bots[i], device: s.device || null })),
    };
    S.count = null;
    // Everyone stands up again, so a trip back to the title page does not count down by itself.
    for (const s of S.seats) s.ready = false;
    sfx('ui_pick');
    dirty();
    try { onStart(config); } catch (err) { console.error(err); }
    return config;
  }

  function watch() {
    if (humans() > 0) return;
    start();
  }

  // ---- Controls and settings

  // Full screen is there only where the browser has it.
  const CTL = fullScreen.able ? ['music', 'sfx', 'full', 'back'] : ['music', 'sfx', 'back'];
  fullScreen.listen(dirty);
  function openControls() {
    S.back = S.step === 'controls' ? S.back : S.step;
    S.ctl = 0;
    go('controls');
    sfx('ui_pick');
  }
  function closeControls() {
    go(S.back === 'who' && S.map ? 'who' : 'where');
    sfx('ui_back');
  }
  function toggle(what) {
    if (what === 'full') {
      sfx('ui_pick');
      fullScreen.toggle().then((ok) => { if (!ok) say(LOBBY.fullRefused); dirty(); });
      return;
    }
    if (what !== 'music' && what !== 'sfx') return;
    settings[what] = !settings[what];
    save();
    sfx('ui_pick');
    dirty();
  }
  function pressCtl() {
    const what = CTL[S.ctl];
    if (what === 'back') closeControls();
    else toggle(what);
  }

  // ---- Buttons, one device at a time

  // Going forward is A, RT (Enter), or a gamepad's Start. Going back is B, LT (Backspace), or the
  // keyboard's Esc: a grown-up pressing Esc means "back", never "go". Esc is the keyboard's Start,
  // so the keyboard's Start counts as back here. Only the Watch button starts a game with nobody
  // in it (Y, the 2 key, or a click), so pressing on and on never lands in one by mistake.
  function handle(st, clicked) {
    const p = st.pressed || {};
    const nav = st.nav || {};
    const id = st.id;
    const kbm = id === 'kbm';
    const rt = p.rt && !(kbm && clicked);
    const yes = p.a || rt || (p.start && !kbm);
    const back = p.b || p.lt || (p.start && kbm);

    if (p.back) {
      if (S.step === 'controls') closeControls(); else openControls();
      return;
    }

    if (S.step === 'where') {
      if (nav.left) focusMap(S.focus - 1);
      else if (nav.right) focusMap(S.focus + 1);
      else if (yes) chooseMap(S.focus);
      return;
    }

    if (S.step === 'controls') {
      if (nav.up) { S.ctl = Math.max(0, S.ctl - 1); sfx('ui_move'); dirty(); } else if (nav.down) { S.ctl = Math.min(CTL.length - 1, S.ctl + 1); sfx('ui_move'); dirty(); } else if ((nav.left || nav.right) && CTL[S.ctl] !== 'back') toggle(CTL[S.ctl]);
      else if (p.a || rt) pressCtl();
      else if (back) closeControls();
      return;
    }

    // who
    const i = seatOf(id);
    if (p.lb) turnDifficulty(-1);
    if (p.rb) turnDifficulty(1);
    if (i < 0) {
      if (yes) join(id);
      else if (back) stepBack(id);
      else if (p.y && humans() === 0) watch();
      return;
    }
    const s = S.seats[i];
    if (yes) setReady(i, true);
    else if (back) stepBack(id);
    else if (!s.ready) {
      if (nav.left) turnFaction(i, -1);
      else if (nav.right) turnFaction(i, 1);
      else if (nav.up) moveSeat(id, -1);
      else if (nav.down) moveSeat(id, 1);
    }
  }

  // ---- The mouse

  // Things happen on the press, not the release: the page may be redrawn in between (the count
  // ticks, a note goes away), and a click on something redrawn would be lost.
  host.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const t = e.target.closest('[data-act]');
    if (!t || !host.contains(t)) return;
    e.preventDefault();
    const act = t.getAttribute('data-act');
    const arg = t.getAttribute('data-arg');
    const n = Number(arg);
    switch (act) {
      case 'map':
        if (S.focus !== n) { S.focus = n; report(); }
        chooseMap(n);
        break;
      case 'seat': {
        const mine = seatOf('kbm');
        if (mine < 0) join('kbm', n);
        else if (mine === n) setReady(n, !S.seats[n].ready);
        else if (S.seats[n].device) { say(LOBBY.taken(deviceName(S.seats[n].device))); sfx('ui_back'); } else moveTo('kbm', n);
        break;
      }
      case 'turn': turnFaction(n, Number(t.getAttribute('data-dir')) || 1); break;
      case 'leave': leave(n); break;
      case 'diff': setDifficulty(arg); break;
      case 'watch': watch(); break;
      case 'where': go('where'); sfx('ui_back'); break;
      case 'controls': openControls(); break;
      case 'close': closeControls(); break;
      case 'toggle': toggle(arg); break;
      default: break;
    }
  });

  // ---- Drawing the page

  function render() {
    S.dirty = false;
    draw(0);
    // Long faction words on a small window can push a seat under the footer. Then the seats are
    // drawn snug (no blurb), and if that is not enough, compact, as they always are on Mount Kaboom.
    // Compact and still too tall (three seats a team on a 16:9 screen): packed, a little smaller,
    // with every word still there. Only then does each line of a seat keep to one line, cut short
    // with "...", saying the rest when the mouse rests on it (a gamepad has no mouse).
    if (S.step === 'who' && S.map && seatsOverflow()) {
      draw(1);
      if (seatsOverflow()) draw(2);
      if (seatsOverflow()) draw(3);
      if (seatsOverflow()) draw(4);
    }
  }

  function draw(squeeze) {
    S.squeeze = squeeze;
    host.textContent = '';
    host.setAttribute('data-step', S.step);
    let page;
    if (S.step === 'who' && S.map) page = renderWho();
    else if (S.step === 'controls') page = renderControls();
    else page = renderWhere();
    host.append(page);
  }

  function seatsOverflow() {
    const foot = host.querySelector('.who-foot');
    if (!foot) return false;
    const limit = foot.getBoundingClientRect().top;
    return [...host.querySelectorAll('.seat')].some((s) => s.getBoundingClientRect().bottom > limit + 0.5);
  }

  // A little note, for a moment. Each page puts it where people already look for news, and
  // never on top of anything.
  const noteEl = () => (S.message ? el('b', { className: 'note', role: 'status', text: S.message }) : null);

  function renderWhere() {
    const room = pads.room();
    const panel = nowPlayingPanel(audio, 'now ink');
    now = panel;
    return el('section', { className: 'step where' },
      el('header', { className: 'masthead ink' }, logo(),
        el('div', {}, el('h1', { text: TITLE }), el('p', { className: 'tease', text: TEASE }))),
      el('div', { className: 'maps' }, MAP_ORDER.map((id, i) => {
        const m = MAPS[id];
        const focus = i === S.focus;
        return el('button', { type: 'button', className: `map-card${focus ? ' is-focus' : ''}`, 'data-act': 'map', 'data-arg': i, 'aria-current': focus ? 'true' : null },
          pictures.thumb(id),
          el('span', { className: 'map-name', text: m.name }),
          el('span', { className: 'map-mode', text: MODE_WORDS[m.mode] || m.mode }),
          el('span', { className: 'map-blurb', text: m.blurb }),
          mapTags(m),
          el('span', { className: 'map-choose' }, keyed(LOBBY.choose, room)));
      })),
      el('div', { className: 'lower' }, panel.panel,
        el('p', { className: 'tip paper' }, el('span', {}, el('b', { text: LOBBY.tipLabel }), keyed(tip(S.tipN), room)))),
      el('footer', { className: 'hintbar ink' },
        noteEl(),
        el('span', {}, keyed(LOBBY.whereHint, room)),
        el('span', {}, el('button', { type: 'button', className: 'link', 'data-act': 'controls', text: LOBBY.controlsLink }), ' ', keyed(LOBBY.controlsKeys, room))));
  }

  // A map's terrain effect, and its dungeons, as two little tags under its blurb.
  function mapTags(m) {
    const effect = m.effect && HAZARDS[m.effect] ? HAZARDS[m.effect].name : null;
    const dens = (m.dungeons || []).length;
    return el('span', { className: 'map-tags' },
      effect ? el('span', { className: 'map-tag', text: effect }) : null,
      dens ? el('span', { className: 'map-tag', text: LOBBY.dungeons(dens) }) : null);
  }

  function renderWho() {
    now = null;
    const room = pads.room();
    const m = map();
    const bots = botFactions();
    const teams = [...new Set(m.slots.map((s) => s.team))].sort((a, b) => a - b);
    const loners = teams.length > 2 && m.slots.length === teams.length;   // the three-way map: everyone on their own
    const tight = S.squeeze >= 2 || teams.some((t) => m.slots.filter((s) => s.team === t).length >= 3);
    const hs = humans();
    const waitingFor = S.seats.filter((s) => s.device && !s.ready).length;
    const d = DIFFICULTY[S.difficulty];
    // The one free seat that A or Space would sit you in. Only that one says so.
    const next = hs >= MAX_HUMANS ? -1 : (() => {
      const k = m.slots.findIndex((sl, j) => sl.kind === 'human' && !S.seats[j].device);
      return k >= 0 ? k : S.seats.findIndex((s) => !s.device);
    })();

    // Packed seats have no room for each seat's own hint, so the go box says it once, for the
    // kinds of device sitting down.
    const kinds = new Set(S.seats.filter((s) => s.device).map((s) => deviceKind(s.device)));
    const seatedHint = tight && kinds.size
      ? el('p', { className: 'seated-hint' }, keyed(LOBBY.seatHint[kinds.size > 1 ? 'both' : [...kinds][0]], { kind: 'both', style: room.style }))
      : null;

    // The box at the bottom right is where the news goes: the count of three (which always
    // shows), the Watch button, or who we are waiting for. A note sits on its own line in the
    // same box, so it never hides any of those.
    const note = noteEl();
    let goPanel;
    if (S.count !== null) {
      goPanel = el('div', { className: `go ink is-counting${note ? ' is-note' : ''}`, role: 'status' },
        el('div', { className: 'go-row' },
          el('b', { className: 'count', text: LOBBY.counting(Math.max(1, Math.ceil(S.count))) }), el('span', { text: LOBBY.countQuip })),
        note);
    } else if (hs === 0) {
      // Watching easy bots means watching normal ones (watchedAt), and the page says so.
      const level = watchedAt(S.difficulty);
      const levelNote = level !== S.difficulty && typeof LOBBY.watchLevel === 'function'
        ? ` ${LOBBY.watchLevel(DIFFICULTY[S.difficulty].name, DIFFICULTY[level].name)}` : '';
      goPanel = el('div', { className: `go ink${note ? ' is-note' : ''}` }, note,
        el('div', { className: 'go-row' },
          el('span', { className: 'hint' }, LOBBY.watchHint, levelNote),
          el('button', { type: 'button', className: 'btn', 'data-act': 'watch' },
            el('span', { text: LOBBY.watch }), el('span', { className: 'btn-keys' }, keyed(LOBBY.watchKeys, room)))));
    } else {
      // A note stands in for "Waiting for..." and the seated hint while it shows, so the box
      // never grows tall.
      goPanel = el('div', { className: `go ink${note ? ' is-note' : ''}` },
        note || el('div', { className: 'go-row' }, el('span', { text: waitingFor ? LOBBY.waiting(waitingFor) : LOBBY.countQuip })),
        note ? null : seatedHint);
    }

    const page = el('section', { className: 'step who' },
      el('header', { className: 'who-head ink' },
        el('div', {}, el('h2', { text: m.name }), el('p', { className: 'sub', text: `${MODE_WORDS[m.mode] || m.mode}. ${m.blurb}` }), bandNote()),
        el('p', { className: 'hint' }, keyed(LOBBY.whoHint, room), ' ',
          el('button', { type: 'button', className: 'link', 'data-act': 'where', text: LOBBY.backToMaps }), '. ',
          el('button', { type: 'button', className: 'link', 'data-act': 'controls', text: LOBBY.controlsLink }), ' ', keyed(LOBBY.controlsKeys, room), '.')),
      el('div', { className: `teams teams-${Math.min(3, teams.length)}${tight ? ' is-tight' : S.squeeze ? ' is-snug' : ''}${S.squeeze >= 3 ? ' is-packed' : ''}${S.squeeze >= 4 ? ' is-cut' : ''}` }, teams.map((t, ti) => el('section', { className: 'team' },
        el('h3', { className: 'team-name', text: loners ? LOBBY.alone : (LOBBY.teams[ti] || `Team ${ti + 1}`) }),
        m.slots.map((slot, i) => (slot.team === t ? seatCard(i, bots, i === next) : null))))),
      el('div', { className: 'who-foot' },
        el('div', { className: 'difficulty ink' },
          el('span', { className: 'label', text: LOBBY.difficulty }),
          DIFFICULTY_ORDER.map((id) => el('button', { type: 'button', className: `btn${id === S.difficulty ? ' is-on' : ''}`, 'data-act': 'diff', 'data-arg': id, 'aria-pressed': id === S.difficulty ? 'true' : 'false', text: DIFFICULTY[id].name })),
          el('span', { className: 'desc' }, `${d.desc} ${LOBBY.difficultyQuips[S.difficulty] || ''} `, el('span', { className: 'diff-keys' }, keyed(LOBBY.difficultyKeys, room)))),
        goPanel));
    return page;
  }

  function seatCard(i, bots, isNext = false) {
    const m = map();
    const slot = m.slots[i];
    const s = S.seats[i];
    const color = PLAYER_COLORS[i] || PLAYER_COLORS[0];
    const place = placeWords(slot.keep.x, slot.keep.y, m.width, m.height);
    // Who the seat is, where the seats are not alike: the castle, or the piggy in the middle.
    const role = SEAT_ROLES[m.id] && SEAT_ROLES[m.id][i];
    const who = el('div', { className: 'seat-who' }, el('span', { className: 'swatch', style: `--pc: ${color.main}` }),
      `${color.name}, ${place.toLowerCase()}`, s.device ? '. ' : '', s.device ? el('span', { className: 'nowrap', text: deviceName(s.device) }) : '',
      role ? ' ' : '', role ? el('b', { className: 'seat-role', text: role }) : '');
    if (!s.device) {
      const f = FACTIONS[bots[i]];
      return el('div', { className: 'seat is-free', style: `--pc: ${color.main}`, 'data-act': 'seat', 'data-arg': i },
        pictures.crest(f.id),
        el('div', { className: 'seat-body' }, who,
          el('div', { className: 'seat-name', text: `${LOBBY.bot}: ${f.name}` }),
          el('div', { className: `seat-free${isNext ? ' is-next' : ''}` }, keyed(isNext ? LOBBY.sitHere : LOBBY.free, pads.room()))));
    }
    const f = FACTIONS[s.faction];
    const kind = deviceKind(s.device);
    const mine = pads.of(s.device);   // this seat's own buttons, by its own pad's names
    const specials = f.unitOrder.filter((k) => f.units[k] && !f.units[k].base && f.units[k].buyable !== false);
    // The arrows are for the mouse. They go away once you are ready.
    const arrow = (dir) => (s.ready ? null : el('button', {
      type: 'button', className: 'arrow', 'data-act': 'turn', 'data-arg': i, 'data-dir': dir,
      'aria-label': dir < 0 ? LOBBY.prev : LOBBY.next, text: dir < 0 ? '‹' : '›',
    }));
    const always = `${f.static.name}. ${f.static.desc}`;
    const action = `${f.action.name}. ${f.action.desc}`;
    const sup = f.super ? `${f.super.name}. ${f.super.desc}` : '';
    // Packed, the specials are pictures under Ready and Leave, beside the who line and the name
    // (their names are in their titles), so that the lines under them keep every word.
    const packed = S.squeeze >= 3;
    const specialsEl = el('div', { className: 'seat-specials' }, packed ? null : el('b', { text: LOBBY.specials }),
      specials.map((k) => el('span', { title: f.units[k].name }, pictures.icon(f.id, k, i), packed ? null : f.units[k].name)));
    return el('div', { className: `seat is-taken${s.ready ? ' is-ready' : ''}`, style: `--pc: ${color.main}`, 'data-act': 'seat', 'data-arg': i },
      pictures.crest(f.id),
      el('div', { className: 'seat-body' },
        el('div', { className: 'seat-top' },
          el('div', { className: 'seat-id' }, who, el('div', { className: 'seat-name' }, arrow(-1), el('span', { text: f.name }), arrow(1))),
          el('div', { className: 'seat-side' },
            el('div', { className: 'seat-status', text: s.ready ? LOBBY.ready : LOBBY.notReady }),
            el('button', { type: 'button', className: 'link seat-leave', 'data-act': 'leave', 'data-arg': i, text: LOBBY.leave }),
            packed ? specialsEl : null)),
        el('p', { className: 'seat-blurb', text: f.blurb, title: f.blurb }),
        el('ul', { className: 'seat-lines' },
          el('li', { className: 'is-money' }, el('b', { text: LOBBY.money }), f.currency.name),
          el('li', { title: always }, el('b', { text: LOBBY.always }), always),
          el('li', { title: action }, el('b', { text: kind === 'kbm' ? PAUSE.action.kbm : padWords(LOBBY.action, mine.style) }), action),
          sup ? el('li', { className: 'is-super', title: sup }, el('b', { text: LOBBY.super }), sup) : null),
        packed ? null : specialsEl,
        el('p', { className: 'seat-hint' }, keyed(s.ready ? LOBBY.readyHint[kind] : LOBBY.seatHint[kind], mine))));
  }

  function renderControls() {
    now = null;
    const onOff = (v) => (v ? LOBBY.on : LOBBY.off);
    // On or off is in the words. Lime means lit, and only lit.
    const isOn = (what) => (what === 'full' ? fullScreen.on : !!settings[what]);
    const btn = (what, label) => el('button', {
      type: 'button',
      className: `btn${CTL[S.ctl] === what ? ' is-focus' : ''}`,
      'data-act': 'toggle', 'data-arg': what, 'aria-pressed': isOn(what) ? 'true' : 'false',
    }, `${label}: ${onOff(isOn(what))}`, what === 'full' ? el('span', { className: 'btn-keys' }, keyed(LOBBY.fullKeys, pads.room())) : null);
    return el('section', { className: 'step controls' },
      // A note stands in for the band's line while it shows, so the header stays two lines tall.
      el('header', { className: 'controls-head ink' }, el('h2', { text: LOBBY.controls }),
        el('div', { className: 'hint' }, el('p', {}, keyed(LOBBY.controlsHint, pads.room())), noteEl() || bandNote())),
      el('div', { className: 'controls-body' },
        controlsTable(['pad', 'kbm'], { style: pads.room().style }),
        el('aside', { className: 'controls-side' },
          el('section', { className: 'settings ink' },
            el('h3', { text: LOBBY.settings }),
            el('div', { className: 'row' }, btn('music', LOBBY.music), btn('sfx', LOBBY.sound),
              CTL.includes('full') ? btn('full', LOBBY.fullScreen) : null,
              el('button', { type: 'button', className: `btn${CTL[S.ctl] === 'back' ? ' is-focus' : ''}`, 'data-act': 'close', text: LOBBY.back }))),
          el('section', { className: 'credits ink' },
            el('h3', { text: LOBBY.credits }),
            el('p', { className: 'premise', text: PREMISE }),
            el('ol', {}, CREDITS.map((c) => el('li', {}, el('b', { text: `${c.title}.` }), ` ${c.where} ${c.line}`))),
            el('p', { className: 'by', text: LOBBY.creditsBy })))));
  }

  // ---- Every frame

  function update(states = [], dt = 1 / 60) {
    if (!S.visible) return;
    dt = Math.min(0.25, Math.max(0, Number(dt) || 0));
    const list = (states || []).filter((s) => s && s.id);
    const clicked = clicks.take();

    // The words name the buttons of the pads that are here, as each pad calls them.
    if (pads.see(list)) dirty();

    // A seated device that has been gone a while gives up its seat.
    const present = new Set(list.map((s) => s.id));
    S.seats.forEach((s, i) => {
      if (!s.device) return;
      if (present.has(s.device)) { S.missing.delete(s.device); return; }
      const t = (S.missing.get(s.device) || 0) + dt;
      S.missing.set(s.device, t);
      if (t > GONE_AFTER) {
        S.missing.delete(s.device);
        S.seats[i] = empty();
        say(LOBBY.wandered(deviceName(s.device)));
      }
    });

    if (S.fresh) {
      S.fresh = false;
    } else {
      for (const st of list) {
        const before = S.step;
        handle(st, clicked);
        // One change of step a frame. Anyone else's press waits for the new page.
        if (S.step !== before) break;
      }
    }

    // The count of three. Anyone standing up, or anyone new sitting down, stops it.
    // A device that has gone missing counts as not ready, so a game never starts without it.
    const seated = S.seats.filter((s) => s.device);
    const allReady = S.step === 'who' && seated.length > 0 && seated.every((s) => s.ready && !S.missing.has(s.device));
    if (allReady) {
      if (S.count === null) {
        S.count = COUNT_FROM;
        S.message = null;   // the count is the news now
        sfx('count');
        dirty();
      } else {
        const was = Math.ceil(S.count);
        S.count -= dt;
        if (S.count <= 0) start();
        else if (Math.ceil(S.count) !== was) { sfx('count'); dirty(); }
      }
    } else if (S.count !== null) {
      S.count = null;
      // Only worth saying if somebody is still sitting there waiting. If the last one left,
      // the Watch button is the news.
      if (S.step === 'who' && seated.length > 0) say(LOBBY.stopped);
      dirty();
    }
    // Nobody left to wait for, so "wait for everyone" is no longer true.
    if (S.message === LOBBY.stopped && !seated.length) { S.message = null; dirty(); }

    // The band wakes on a key or a click. When it does, the pages that tell you so change.
    const awake = bandAwake();
    if (awake !== S.awake) { S.awake = awake; dirty(); }

    if (S.message) {
      S.messageT -= dt;
      if (S.messageT <= 0) { S.message = null; dirty(); }
    }

    if (S.dirty) render();
    if (now) now.paint();
  }

  // ---- Showing and hiding

  function show(step = 'where') {
    if (!['where', 'who', 'controls'].includes(step)) step = 'where';
    if (step === 'controls') S.back = S.step === 'controls' ? S.back : (S.map ? S.step : 'where');
    if (step === 'where' || !S.visible) S.tipN++;
    S.visible = true;
    S.fresh = true;
    S.count = null;
    S.message = null;
    for (const s of S.seats) s.ready = false;
    host.hidden = false;
    if (step === 'who' && !S.map) chooseMap(S.focus, { quiet: true });
    S.step = step;
    report();
    render();
  }

  function hide() {
    S.visible = false;
    S.count = null;
    host.hidden = true;
  }

  return {
    show, hide, update,
    get visible() { return S.visible; },
    get step() { return S.step; },
    get mapInFocus() { return MAP_ORDER[S.focus]; },
    get element() { return host; },
    // For tools and tests.
    join(device, slot = null) { const ok = join(device, slot); if (S.dirty && S.visible) render(); return ok; },
    ready(device) { const i = seatOf(device); if (i >= 0) setReady(i, true); if (S.dirty && S.visible) render(); },
    state() {
      return {
        step: S.step, focus: S.focus, map: S.map, difficulty: S.difficulty, count: S.count, message: S.message,
        seats: S.seats.map((s, i) => ({ slot: i, device: s.device, faction: s.device ? s.faction : botFactions()[i], ready: s.ready, kind: s.device ? 'human' : 'bot' })),
      };
    },
  };
}
