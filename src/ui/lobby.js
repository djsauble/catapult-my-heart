// The title page. Three steps, and each works with a gamepad, the keyboard, and the mouse:
//   1. where      pick one of the four maps
//   2. who        sit down, pick a faction, and press ready. Seats nobody takes are bots.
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
// Extras, for tools and tests: lobby.join(device, slot?), lobby.state() (a copy of the seats and
// such), lobby.element.

import { FACTIONS, FACTION_ORDER, DIFFICULTY, DIFFICULTY_ORDER, PLAYER_COLORS } from '../sim/config.js';
import { MAPS, MAP_ORDER } from '../sim/maps.js';
import { deviceKind, deviceName } from '../input.js';
import { makeRng } from '../sim/rng.js';
import { TITLE, TEASE, PREMISE, MODE_WORDS, LOBBY, CONTROLS, CREDITS, tip, placeWords } from '../words.js';

const MAX_HUMANS = 4;
const GONE_AFTER = 2.5;     // seconds a seated device may be missing before its seat is let go
const COUNT_FROM = 3;       // the count of three, in seconds
const MESSAGE_FOR = 3.2;    // seconds a little note stays up
const THUMB = [520, 390];   // map thumbnail box in pixels (4 by 3). The map keeps its shape inside it.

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

// Words with [X] marks turned into little key boxes: 'Press [A] to choose'.
// A box and the punctuation right after it stay on one line: '[A]:' never splits.
export function keyed(text) {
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
    const awake = !!(audio && audio.ctx && audio.ctx.state === 'running');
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

// The controls table. kinds: ['pad', 'kbm'] for both columns, or one of them.
export function controlsTable(kinds = ['pad', 'kbm'], { menu = true } = {}) {
  const head = el('tr', {}, el('th', { text: LOBBY.whatItDoes }),
    kinds.map((k) => el('th', { text: k === 'pad' ? LOBBY.gamepad : LOBBY.keyboard })));
  const rows = CONTROLS.filter((r) => menu || !r.menu).map((r) => el('tr', {},
    el('td', { text: r.does }),
    kinds.map((k) => el('td', { className: 'btns', text: r[k] }))));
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
  sprites: null, terrain: null, ready: null, thumbs: new Map(), listeners: new Set(),
  load() {
    if (this.ready) return this.ready;
    const warn = (what) => (err) => console.warn(`The menus could not load ${what}. Words only.`, err);
    this.ready = Promise.all([
      import('../gfx/sprites.js').then((m) => { this.sprites = m; }, warn('the pictures')),
      import('../gfx/terrain.js').then((m) => { this.terrain = m; }, warn('the maps')),
    ]).then(() => { for (const fn of this.listeners) fn(); });
    return this.ready;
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
  // Makes one map's thumbnail, if it is not made yet. Returns true if it made one.
  makeThumb(mapId) {
    if (!this.terrain || this.thumbs.has(mapId)) return false;
    let thumb = null;
    try {
      // Just the map, at its own shape, so the card shows round it instead of a letterbox.
      const m = MAPS[mapId];
      const s = Math.min(THUMB[0] / m.width, THUMB[1] / m.height);
      const terrain = this.terrain.createTerrain(m);
      thumb = terrain.thumbnail(Math.round(m.width * s), Math.round(m.height * s));
      if (terrain.dispose) terrain.dispose();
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
    dirty: true,
  };
  let now = null;             // the karaoke panel on the page, if any

  const empty = () => ({ device: null, faction: null, ready: false });
  const map = () => MAPS[S.map];
  const seatOf = (device) => S.seats.findIndex((s) => s.device === device);
  const humans = () => S.seats.filter((s) => s.device).length;
  const dirty = () => { S.dirty = true; };
  const say = (text) => { S.message = text; S.messageT = MESSAGE_FOR; dirty(); };

  pictures.listeners.add(dirty);
  pictures.load();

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

  const CTL = ['music', 'sfx', 'back'];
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

  function handle(st, clicked) {
    const p = st.pressed || {};
    const nav = st.nav || {};
    const id = st.id;
    const rt = p.rt && !(id === 'kbm' && clicked);
    const back = p.b || p.lt;

    if (p.back) {
      if (S.step === 'controls') closeControls(); else openControls();
      return;
    }

    if (S.step === 'where') {
      if (nav.left) focusMap(S.focus - 1);
      else if (nav.right) focusMap(S.focus + 1);
      else if (p.a || rt || p.start) chooseMap(S.focus);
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
      if (p.a) join(id);
      else if (back) stepBack(id);
      else if ((p.start || (rt && id === 'kbm')) && humans() === 0) watch();
      return;
    }
    const s = S.seats[i];
    if (p.a || rt) setReady(i, true);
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
    host.textContent = '';
    host.setAttribute('data-step', S.step);
    let page;
    if (S.step === 'who' && S.map) page = renderWho();
    else if (S.step === 'controls') page = renderControls();
    else page = renderWhere();
    host.append(page);
    if (S.message && S.step !== 'who') host.append(el('div', { className: 'message', role: 'status', text: S.message }));
  }

  function renderWhere() {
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
          el('span', { className: 'map-choose' }, keyed(LOBBY.choose)));
      })),
      el('div', { className: 'lower' }, panel.panel,
        el('p', { className: 'tip paper' }, el('span', {}, el('b', { text: LOBBY.tipLabel }), tip(S.tipN)))),
      el('footer', { className: 'hintbar ink' },
        el('span', {}, keyed(LOBBY.whereHint)),
        el('span', {}, el('button', { type: 'button', className: 'link', 'data-act': 'controls', text: LOBBY.controlsLink }), ' ', keyed(LOBBY.controlsKeys))));
  }

  function renderWho() {
    now = null;
    const m = map();
    const bots = botFactions();
    const teams = [...new Set(m.slots.map((s) => s.team))].sort((a, b) => a - b);
    const loners = teams.length > 2 && m.slots.length === teams.length;   // the three-way map: everyone on their own
    const tight = teams.some((t) => m.slots.filter((s) => s.team === t).length >= 3);
    const hs = humans();
    const waitingFor = S.seats.filter((s) => s.device && !s.ready).length;
    const d = DIFFICULTY[S.difficulty];

    let goPanel;
    if (S.message) {
      // A little note shows here for a moment, where people already look for news.
      goPanel = el('div', { className: 'go ink is-note', role: 'status' }, el('b', { text: S.message }));
    } else if (hs === 0) {
      goPanel = el('div', { className: 'go ink' },
        el('span', { className: 'hint' }, keyed(LOBBY.watchHint)),
        el('button', { type: 'button', className: 'btn', 'data-act': 'watch', text: LOBBY.watch }));
    } else if (S.count !== null) {
      // The count of three sits here, where it does not cover anyone's seat.
      goPanel = el('div', { className: 'go ink is-counting', role: 'status' },
        el('b', { className: 'count', text: LOBBY.counting(Math.max(1, Math.ceil(S.count))) }), el('span', { text: LOBBY.countQuip }));
    } else {
      goPanel = el('div', { className: 'go ink' }, el('span', { text: waitingFor ? LOBBY.waiting(waitingFor) : LOBBY.countQuip }));
    }

    const page = el('section', { className: 'step who' },
      el('header', { className: 'who-head ink' },
        el('div', {}, el('h2', { text: m.name }), el('p', { className: 'sub', text: `${MODE_WORDS[m.mode] || m.mode}. ${m.blurb}` })),
        el('p', { className: 'hint' }, keyed(LOBBY.whoHint), ' ',
          el('button', { type: 'button', className: 'link', 'data-act': 'where', text: LOBBY.backToMaps }), '. ',
          el('button', { type: 'button', className: 'link', 'data-act': 'controls', text: LOBBY.controlsLink }), ' ', keyed(LOBBY.controlsKeys), '.')),
      el('div', { className: `teams teams-${Math.min(3, teams.length)}${tight ? ' is-tight' : ''}` }, teams.map((t, ti) => el('section', { className: 'team' },
        el('h3', { className: 'team-name', text: loners ? LOBBY.alone : (LOBBY.teams[ti] || `Team ${ti + 1}`) }),
        m.slots.map((slot, i) => (slot.team === t ? seatCard(i, bots) : null))))),
      el('div', { className: 'who-foot' },
        el('div', { className: 'difficulty ink' },
          el('span', { className: 'label', text: LOBBY.difficulty }),
          DIFFICULTY_ORDER.map((id) => el('button', { type: 'button', className: `btn${id === S.difficulty ? ' is-on' : ''}`, 'data-act': 'diff', 'data-arg': id, 'aria-pressed': id === S.difficulty ? 'true' : 'false', text: DIFFICULTY[id].name })),
          el('span', { className: 'desc' }, `${d.desc} ${LOBBY.difficultyQuips[S.difficulty] || ''}`, el('br'), el('span', { className: 'diff-keys' }, keyed(LOBBY.difficultyKeys)))),
        goPanel));
    return page;
  }

  function seatCard(i, bots) {
    const m = map();
    const slot = m.slots[i];
    const s = S.seats[i];
    const color = PLAYER_COLORS[i] || PLAYER_COLORS[0];
    const place = placeWords(slot.keep.x, slot.keep.y, m.width, m.height);
    const who = el('div', { className: 'seat-who' }, el('span', { className: 'swatch', style: `--pc: ${color.main}` }),
      `${color.name}, ${place.toLowerCase()}`, s.device ? '. ' : '', s.device ? el('span', { className: 'nowrap', text: deviceName(s.device) }) : '');
    if (!s.device) {
      const f = FACTIONS[bots[i]];
      return el('div', { className: 'seat is-free', style: `--pc: ${color.main}`, 'data-act': 'seat', 'data-arg': i },
        pictures.crest(f.id),
        el('div', { className: 'seat-body' }, who,
          el('div', { className: 'seat-name', text: `${LOBBY.bot}: ${f.name}` }),
          el('div', { className: 'seat-free' }, keyed(LOBBY.free))));
    }
    const f = FACTIONS[s.faction];
    const kind = deviceKind(s.device);
    const specials = f.unitOrder.filter((k) => f.units[k] && !f.units[k].base && f.units[k].buyable !== false);
    // The arrows are for the mouse. They go away once you are ready.
    const arrow = (dir) => (s.ready ? null : el('button', {
      type: 'button', className: 'arrow', 'data-act': 'turn', 'data-arg': i, 'data-dir': dir,
      'aria-label': dir < 0 ? LOBBY.prev : LOBBY.next, text: dir < 0 ? '‹' : '›',
    }));
    const always = `${f.static.name}. ${f.static.desc}`;
    const action = `${f.action.name}. ${f.action.desc}`;
    return el('div', { className: `seat is-taken${s.ready ? ' is-ready' : ''}`, style: `--pc: ${color.main}`, 'data-act': 'seat', 'data-arg': i },
      pictures.crest(f.id),
      el('div', { className: 'seat-body' },
        el('div', { className: 'seat-top' },
          el('div', { className: 'seat-id' }, who, el('div', { className: 'seat-name' }, arrow(-1), el('span', { text: f.name }), arrow(1))),
          el('div', { className: 'seat-side' },
            el('div', { className: 'seat-status', text: s.ready ? LOBBY.ready : LOBBY.notReady }),
            el('button', { type: 'button', className: 'link seat-leave', 'data-act': 'leave', 'data-arg': i, text: LOBBY.leave }))),
        el('p', { className: 'seat-blurb', text: f.blurb, title: f.blurb }),
        el('ul', { className: 'seat-lines' },
          el('li', {}, el('b', { text: LOBBY.money }), f.currency.name),
          el('li', { title: always }, el('b', { text: LOBBY.always }), always),
          el('li', { title: action }, el('b', { text: LOBBY.action }), action)),
        el('div', { className: 'seat-specials' }, el('b', { text: LOBBY.specials }),
          specials.map((k) => el('span', {}, pictures.icon(f.id, k, i), f.units[k].name))),
        el('p', { className: 'seat-hint' }, keyed(s.ready ? LOBBY.readyHint[kind] : LOBBY.seatHint[kind]))));
  }

  function renderControls() {
    now = null;
    const onOff = (v) => (v ? LOBBY.on : LOBBY.off);
    const btn = (what, label, i) => el('button', {
      type: 'button',
      className: `btn${settings[what] ? ' is-on' : ''}${S.ctl === i ? ' is-focus' : ''}`,
      'data-act': 'toggle', 'data-arg': what, 'aria-pressed': settings[what] ? 'true' : 'false',
    }, `${label}: ${onOff(settings[what])}`);
    return el('section', { className: 'step controls' },
      el('header', { className: 'controls-head ink' }, el('h2', { text: LOBBY.controls }), el('p', { className: 'hint' }, keyed(LOBBY.controlsHint))),
      el('div', { className: 'controls-body' },
        controlsTable(['pad', 'kbm']),
        el('aside', { className: 'controls-side' },
          el('section', { className: 'settings ink' },
            el('h3', { text: LOBBY.settings }),
            el('div', { className: 'row' }, btn('music', LOBBY.music, 0), btn('sfx', LOBBY.sound, 1),
              el('button', { type: 'button', className: `btn${S.ctl === 2 ? ' is-focus' : ''}`, 'data-act': 'close', text: LOBBY.back }))),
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

    // Pictures: one map thumbnail a frame, until all four are made.
    if (pictures.terrain) {
      const missing = MAP_ORDER.find((id) => !pictures.thumbs.has(id));
      if (missing && pictures.makeThumb(missing) && S.step === 'where') dirty();
    }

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
        sfx('ui_move');
        dirty();
      } else {
        const was = Math.ceil(S.count);
        S.count -= dt;
        if (S.count <= 0) start();
        else if (Math.ceil(S.count) !== was) { sfx('ui_move'); dirty(); }
      }
    } else if (S.count !== null) {
      S.count = null;
      if (S.step === 'who') say(LOBBY.stopped);
      dirty();
    }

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
