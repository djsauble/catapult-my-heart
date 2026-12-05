// The screens that sit over a game: the pause card, the ending, and a small box for trouble.
//
//   import { createOverlays } from './ui/overlays.js';
//   const overlays = createOverlays(document.getElementById('ui'), { audio, settings, onSettings, onResume, onQuit, onAgain });
//   overlays.showPause({ device, lost })    // who paused. Shows the controls for that kind of device, and the song.
//                                           // lost: true says the device wandered off, instead of "pressed pause".
//   overlays.showEnding({ game, humans })   // humans: [playerId]. Who won, everyone's stats, and a few silly prizes.
//   overlays.update(states, dt)             // every frame while one shows: one Input.poll() result per device
//   overlays.hide()    overlays.active      // null | 'pause' | 'ending'
//   overlays.trouble(error)                 // shows an error in a corner. It never stops the game.
//
// Pause: Start or Esc carries on (onResume). B or Backspace asks "Really give up?", and then A or
// Space says yes (onQuit). Music and sound can be switched there, which calls onSettings(settings).
// The ending: A, RT, or Enter plays again (onAgain). B or Backspace goes to the title page (onQuit).
// Both screens work with the mouse, too. The ending ignores buttons for its first moment, so a
// button mashed in the last second of a fight does not skip it.
//
// Extras, for tools and tests: overlays.element, overlays.awards(game, humans) (the prizes it would give).

import { PLAYER_COLORS, FACTIONS } from '../sim/config.js';
import { deviceKind, deviceName } from '../input.js';
import { makeRng } from '../sim/rng.js';
import { PAUSE, ENDINGS, AWARDS, TURNED_UP, LOBBY, listOf } from '../words.js';
import { el, keyed, nowPlayingPanel, controlsTable, clickWatcher, pictures } from './lobby.js';

const GUARD = 0.8;   // seconds the ending ignores buttons
const MAX_AWARDS = 4, MIN_AWARDS = 3;

const colorOf = (p) => PLAYER_COLORS[p.color ?? p.id] || PLAYER_COLORS[0];

// Who won, in words, for the people in the room. Returns { title, how, took, band, winners }.
export function describeEnding(game, humans = null) {
  const players = game.players || [];
  const H = (humans && humans.length ? humans : players.filter((p) => p.kind === 'human').map((p) => p.id))
    .filter((id) => players[id]);
  const outcome = game.outcome || { kind: 'draw', team: game.winner ?? null };
  const team = outcome.team ?? game.winner ?? null;
  const winners = team === null ? [] : players.filter((p) => p.team === team);
  const names = (list) => listOf(list.map((p) => colorOf(p).name));

  let title, band;
  if (team === null) {
    title = ENDINGS.draw;
    band = ENDINGS.band.draw;
  } else if (!H.length) {
    title = ENDINGS.watched(names(winners), winners.length);
    band = ENDINGS.band.watched;
  } else {
    const won = H.filter((id) => players[id].team === team);
    if (won.length === H.length) {
      title = H.length === 1 ? ENDINGS.you : ENDINGS.youAll;
      band = ENDINGS.band.win;
    } else if (!won.length) {
      title = ENDINGS.bots;
      band = ENDINGS.band.lose;
    } else {
      title = ENDINGS.named(names(won.map((id) => players[id])), won.length);
      band = ENDINGS.band.mixed;
    }
  }

  const rounds = game.rounds || 10;
  let how;
  if (outcome.kind === 'conquest') how = ENDINGS.how.conquest;
  else if (outcome.kind === 'time') how = ENDINGS.how.time(rounds);
  else {
    const standing = (game.buildings || []).some((b) => b.kind === 'keep' && !b.dead && b.hp > 0);
    how = standing ? ENDINGS.how.even(rounds) : ENDINGS.how.allFell;
  }
  const minutes = Math.max(1, Math.round((game.time || 0) / 60));
  const took = ENDINGS.took(minutes, outcome.kind === 'conquest' ? Math.max(1, Math.min(game.round || 1, rounds)) : null);
  return { title, how, took, band, winners: winners.map((p) => p.id), team };
}

// The silly prizes. Each goes to the one player who is clearly best at it. Every human gets one if
// there is one to be had (proudest first), and then the rest are filled in a seeded order so the
// same game always gives the same prizes. A human with none at the end gets one for turning up.
export function pickAwards(game, humans = null) {
  const players = game.players || [];
  const H = humans && humans.length ? humans : players.filter((p) => p.kind === 'human').map((p) => p.id);
  const results = [];
  AWARDS.forEach((a, rank) => {
    let vals;
    try { vals = players.map((p) => Number(a.score(p, game)) || 0); } catch { return; }
    if (!vals.length) return;
    const best = a.want === 'fewest' ? Math.min(...vals) : Math.max(...vals);
    const at = vals.flatMap((v, k) => (v === best ? [k] : []));
    if (at.length !== 1) return;
    if (a.when && !a.when(best)) return;
    results.push({ award: a, rank, player: players[at[0]].id, value: best });
  });
  const chosen = [];
  const has = new Set();
  const take = (r) => { chosen.push(r); has.add(r.player); };
  for (const id of H) {
    const r = results.find((x) => x.player === id && !chosen.includes(x));
    if (r && chosen.length < MAX_AWARDS) take(r);
  }
  const rng = makeRng(((game.seed || 1) * 2654435761) >>> 0);
  const rest = rng.shuffle(results.filter((r) => !chosen.includes(r)));
  for (const r of rest) if (chosen.length < MAX_AWARDS && !has.has(r.player)) take(r);
  for (const r of rest) if (chosen.length < MIN_AWARDS && !chosen.includes(r)) take(r);
  // Anyone still empty-handed gets a prize for turning up.
  for (const id of H) if (!has.has(id) && players[id] && chosen.length < MAX_AWARDS) take({ award: TURNED_UP, rank: AWARDS.length, player: id, value: 1 });
  return chosen;
}

const firstFrame = (error) => {
  const stack = error && typeof error.stack === 'string' ? error.stack.split('\n') : [];
  const line = stack.find((l) => /\.m?js:\d+/.test(l));
  if (!line) return '';
  const m = line.match(/([\w./-]+\.m?js:\d+)(?::\d+)?\)?\s*$/);
  return m ? m[1].replace(/^.*\/(src|tools|test)\//, '$1/') : '';
};

export function createOverlays(root, options = {}) {
  const { audio = null } = options;
  const settings = options.settings || {};
  if (typeof settings.music !== 'boolean') settings.music = true;
  if (typeof settings.sfx !== 'boolean') settings.sfx = true;
  const call = (fn, ...args) => { if (typeof fn === 'function') { try { fn(...args); } catch (err) { console.error(err); } } };
  const sfx = (name) => { if (audio && audio.sfx) { try { audio.sfx(name); } catch { /* quiet */ } } };

  const host = el('div', { className: 'overlay', hidden: true });
  const box = el('div', { className: 'trouble', hidden: true, role: 'status' });
  root.append(host, box);
  const clicks = clickWatcher();
  pictures.load();
  pictures.listeners.add(() => { if (S.active) S.dirty = true; });   // crests, once they can be drawn

  const S = {
    active: null,
    device: 'kbm', kind: 'kbm',
    lost: false,         // the device that paused went missing, and the card says so
    confirm: false,      // "Really give up?" is showing
    focus: 0,            // the lit button
    fresh: false,        // the first update after a show ignores buttons
    guard: 0,            // seconds left that the ending ignores buttons
    game: null, humans: [],
    dirty: false,
  };
  let now = null;

  // The buttons on each screen, in order, for up and down.
  const PAUSE_ITEMS = ['resume', 'music', 'sfx', 'quit'];
  const REALLY_ITEMS = ['yes', 'no'];
  const ENDING_ITEMS = ['again', 'quit'];
  const items = () => (S.active === 'ending' ? ENDING_ITEMS : S.confirm ? REALLY_ITEMS : PAUSE_ITEMS);

  function press(what) {
    switch (what) {
      case 'resume': sfx('ui_pick'); call(options.onResume); break;
      case 'quit':
        if (S.active === 'ending') { sfx('ui_back'); call(options.onQuit); } else { S.confirm = true; S.focus = 1; sfx('ui_back'); S.dirty = true; }
        break;
      case 'yes': sfx('ui_back'); call(options.onQuit); break;
      case 'no': S.confirm = false; S.focus = 0; sfx('ui_back'); S.dirty = true; break;
      case 'again': sfx('ui_pick'); call(options.onAgain); break;
      case 'music': case 'sfx':
        settings[what] = !settings[what];
        sfx('ui_pick');
        call(options.onSettings, settings);
        S.dirty = true;
        break;
      default: break;
    }
  }

  // On the press, as on the title page, so a redraw in between cannot lose it.
  host.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const t = e.target.closest('[data-act]');
    if (!t || !host.contains(t)) return;
    e.preventDefault();
    if (S.active === 'ending' && S.guard > 0) return;
    press(t.getAttribute('data-act'));
  });

  // ---- Drawing

  const btn = (act, label, keys, i) => el('button', {
    type: 'button', 'data-act': act,
    className: `btn${S.focus === i ? ' is-focus' : ''}${(act === 'music' || act === 'sfx') && settings[act] ? ' is-on' : ''}`,
    'aria-pressed': act === 'music' || act === 'sfx' ? String(!!settings[act]) : null,
  }, el('span', { text: label }), keys ? el('span', { className: 'btn-keys' }, keyed(keys)) : null);

  function renderPause() {
    const kind = S.kind;
    const panel = nowPlayingPanel(audio, 'now ink');
    now = panel;
    const onOff = (v) => (v ? LOBBY.on : LOBBY.off);
    const side = [panel.panel,
      el('section', {}, el('h3', { text: PAUSE.settings }),
        el('div', { className: 'row', style: 'margin-top: 0.4rem' },
          btn('music', `${LOBBY.music}: ${onOff(settings.music)}`, null, S.confirm ? -1 : 1),
          btn('sfx', `${LOBBY.sound}: ${onOff(settings.sfx)}`, null, S.confirm ? -1 : 2)))];
    if (S.confirm) {
      side.push(el('div', { className: 'really' },
        el('h2', { text: PAUSE.really }),
        el('p', {}, keyed(PAUSE.reallyKeys[kind])),
        el('div', { className: 'row' }, btn('yes', PAUSE.yes, null, 0), btn('no', PAUSE.no, null, 1))));
    } else {
      side.push(el('div', { className: 'actions' },
        btn('resume', PAUSE.resume, PAUSE.resumeKeys[kind], 0),
        btn('quit', PAUSE.quit, PAUSE.quitKeys[kind], 3)));
    }
    side.push(el('p', { className: 'hint' }, keyed(PAUSE.moveHint[kind])));
    return el('div', { className: 'card pause-card', role: 'dialog', 'aria-label': PAUSE.title },
      el('header', {}, el('h1', { text: PAUSE.title }), el('p', { className: 'who', text: `${(S.lost ? PAUSE.lost : PAUSE.who)(deviceName(S.device))} ${PAUSE.quip}` })),
      el('div', { className: 'cols' },
        el('section', {}, el('h3', { text: PAUSE.controls, style: 'margin-bottom: 0.4rem' }), controlsTable([kind], { menu: false })),
        el('div', { className: 'side' }, side)));
  }

  function renderEnding() {
    now = null;
    const game = S.game;
    const d = describeEnding(game, S.humans);
    const won = new Set(d.winners);
    const players = [...game.players].sort((a, b) => (won.has(b.id) - won.has(a.id)) || (a.team - b.team) || (a.id - b.id));
    const head = el('tr', {}, el('th', { text: ENDINGS.player }), el('th', { className: 'fac', text: ENDINGS.faction }),
      ENDINGS.stats.map((s) => el('th', { text: s.label })));
    const rows = players.map((p) => {
      const c = colorOf(p);
      const f = FACTIONS[p.faction];
      return el('tr', { className: won.has(p.id) ? 'is-winner' : null },
        el('td', { className: 'who' }, el('span', { className: 'swatch', style: `--pc: ${c.main}` }), c.name,
          el('small', { text: p.kind === 'bot' ? LOBBY.bot : (p.name || '') }),
          won.has(p.id) ? el('span', { className: 'won', text: ENDINGS.won }) : null),
        el('td', { className: 'fac' }, pictures.crest(p.faction, '', 72), f ? f.name : p.faction),
        ENDINGS.stats.map((s) => { let v = 0; try { v = s.get(p); } catch { v = 0; } return el('td', { text: Number(v || 0).toLocaleString('en-US') }); }));
    });
    const awards = pickAwards(game, S.humans).map((r) => {
      const p = game.players[r.player];
      const c = colorOf(p);
      return el('div', { className: 'award' },
        el('b', { text: r.award.name }),
        el('span', { className: 'to' }, el('span', { className: 'swatch', style: `--pc: ${c.main}` }), c.name),
        el('p', { text: r.award.line }));
    });
    return el('div', { className: 'card ending-card', role: 'dialog', 'aria-label': d.title },
      el('header', {}, el('h1', { text: d.title }), el('p', { className: 'how', text: `${d.how} ${d.took}` }), el('p', { className: 'band', text: d.band })),
      el('table', { className: 'scores' }, el('thead', {}, head), el('tbody', {}, rows)),
      awards.length ? el('section', {}, el('h2', { text: ENDINGS.awards, style: 'margin-bottom: 0.5rem' }), el('div', { className: 'awards' }, awards)) : null,
      el('footer', { className: 'actions' },
        btn('again', ENDINGS.again, ENDINGS.againKeys, 0),
        btn('quit', ENDINGS.title, ENDINGS.titleKeys, 1)));
  }

  function render() {
    S.dirty = false;
    host.textContent = '';
    if (!S.active) return;
    host.setAttribute('data-screen', S.active);
    host.append(S.active === 'pause' ? renderPause() : renderEnding());
  }

  // ---- Buttons

  function handle(st, clicked) {
    const p = st.pressed || {};
    const nav = st.nav || {};
    const rt = p.rt && !(st.id === 'kbm' && clicked);
    const list = items();
    const move = (dir) => {
      const j = Math.max(0, Math.min(list.length - 1, S.focus + dir));
      if (j !== S.focus) { S.focus = j; sfx('ui_move'); S.dirty = true; }
    };

    if (S.active === 'ending') {
      if (S.guard > 0) return;
      if (p.a || rt) press('again');
      else if (p.b || p.lt) press('quit');
      else if (nav.left || nav.up) move(-1);
      else if (nav.right || nav.down) move(1);
      return;
    }

    // pause
    if (p.start) { press('resume'); return; }
    if (S.confirm) {
      if (p.a) press('yes');
      else if (rt) press(REALLY_ITEMS[S.focus]);
      else if (p.b || p.lt) press('no');
      else if (nav.left || nav.up) move(-1);
      else if (nav.right || nav.down) move(1);
      return;
    }
    if (p.b || p.lt) press('quit');
    else if (p.a || rt) press(list[S.focus]);
    else if (nav.up || nav.left) move(-1);
    else if (nav.down || nav.right) move(1);
  }

  function update(states = [], dt = 1 / 60) {
    const clicked = clicks.take();
    if (!S.active) return;
    dt = Math.min(0.25, Math.max(0, Number(dt) || 0));
    if (S.guard > 0) S.guard -= dt;
    if (S.fresh) {
      S.fresh = false;
    } else {
      for (const st of states || []) {
        if (!st || !st.id) continue;
        const was = S.active;
        handle(st, clicked);
        if (S.active !== was) break;
      }
    }
    if (S.dirty && S.active) render();
    if (now) now.paint();
  }

  // lost: true when the game paused itself because this device went missing.
  function showPause({ device = 'kbm', lost = false } = {}) {
    S.active = 'pause';
    S.device = device || 'kbm';
    S.lost = !!lost;
    S.kind = deviceKind(S.device);
    S.confirm = false;
    S.focus = 0;
    S.fresh = true;
    host.hidden = false;
    render();
  }

  function showEnding({ game, humans = null } = {}) {
    if (!game) return;
    S.active = 'ending';
    S.game = game;
    S.humans = humans && humans.length ? [...humans] : (game.players || []).filter((p) => p.kind === 'human').map((p) => p.id);
    S.confirm = false;
    S.focus = 0;
    S.fresh = true;
    S.guard = GUARD;
    host.hidden = false;
    render();
  }

  function hide() {
    S.active = null;
    S.confirm = false;
    S.game = null;
    now = null;
    host.hidden = true;
    host.textContent = '';
  }

  // ---- Trouble

  const T = { seen: new Map(), msg: '', hidden: null };
  const tMsg = el('p', { className: 'msg' });
  const tWhere = el('p', { className: 'where' });
  const tCount = el('span');
  const tHide = el('button', { type: 'button', className: 'link', text: 'Hide' });
  box.append(el('b', { text: 'Something went wrong. The game carried on.' }), tMsg, tWhere, el('div', { className: 'foot' }, tCount, tHide));
  tHide.addEventListener('click', (e) => { e.preventDefault(); T.hidden = T.msg; box.hidden = true; });

  function trouble(error) {
    const msg = String((error && (error.message || error)) || 'Something odd happened.').slice(0, 400);
    const n = (T.seen.get(msg) || 0) + 1;
    T.seen.set(msg, n);
    if (msg !== T.msg) {
      T.msg = msg;
      tMsg.textContent = msg;
      tWhere.textContent = firstFrame(error);
    }
    tCount.textContent = n > 1 ? `Seen ${n.toLocaleString('en-US')} times.` : 'Seen once.';
    if (T.hidden === msg) return;   // hidden on purpose, and it is the same trouble as before
    T.hidden = null;
    box.hidden = false;
  }

  return {
    showPause, showEnding, hide, update, trouble,
    get active() { return S.active; },
    get element() { return host; },
    awards: (game, humans) => pickAwards(game, humans),
  };
}
