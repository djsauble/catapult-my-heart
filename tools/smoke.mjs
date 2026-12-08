// Walks the whole game in headless Chrome, the way a family would, and checks every step against
// the game itself. It presses real keys, clicks a real mouse, and pushes fake gamepads.
//
//   npm run smoke
//   node tools/smoke.mjs [--out shots] [--only title,seats,keys,pad,four,three,cards,super,couch,newest,dungeon,land,castle,piggy,demos] [--speed 20] [--at-once 3]
//
// Each check prints one line, ok or FAIL. A screenshot of each step goes in --out (shots/ by
// default, which git ignores). The exit code is 1 if any check failed or any page had an error.
//
// It looks as well as counts. At the main steps it reads the canvas back: every window must show
// a world (not a blank off-black square, and plenty of colors), and every player's panel must be
// there in its ink and paper. The title page and the pause and ending cards must be on screen,
// not hidden or covered. The title walk runs with sound on, and the band must be playing.
//
// What it walks:
//   title    the title page, with a game going on behind it, and a card for every map, none cut
//            off; the right arrow goes round every map and back to the first, and the keyboard goes
//            from the maps to the seats, sits down, readies up, waits out the count of three, and
//            plays. Sound on.
//   seats    the seats on Mount Kaboom at 720p, three people on one team, every faction trio (729):
//            every word of every seat shows, and no seat runs under the footer. Then at 640 x 360,
//            nothing runs off the window
//   keys     ?play=meadow&humans=1&rich=1: the keyboard builds a mine and the second special
//            building, walls home, recruits two into party B and a Veteran and a Mage into party Y,
//            marches them, sends everyone somewhere, uses the action and the super (R), and pauses
//            and carries on. All sixteen cards fit the window. Pointed at the zone it just walled,
//            the Wall card says to point at another, not "no". A gate knocked down by the other
//            side brings the whole wall down, and the news says so.
//   pad      ?play=meadow&humans=2: a gamepad does most of that as human 2, the super on Back (which
//            does not pause), then wanders off
//   four     ?play=volcano&humans=4: four windows, and each one follows its own player, with all
//            sixteen cards in each. Then two gamepads drop and come back in the other order, and
//            each child claims their own seat
//   three    ?play=snow&humans=3: three windows and the whole map in the spare quarter
//   cards    &round=2: the upgrade cards, and picking one starts the round
//   super    &round=4: the super is card 1 after round 3, taking it puts its badge on screen, R with
//            nobody of ours out is refused and not spent, and once one is out R sets it off
//   couch    Chrome's own sound rule, and only a gamepad (a PlayStation one): the band waits, the
//            title page says a key or a click lets it in, and it names the pad's own buttons
//   newest   once for each of the three newest factions (Nutria Tamers, Werewolves, Mythical
//            Creatures): the keyboard sits down on the title page, turns its seat to that faction,
//            readies up, and plays as it. Every card fits, a common soldier is recruited and
//            marched, Space sets off the action and R the super (its card given by hand), and each
//            does what it says: wild nutria, a Howl, a rainbow, The Big Chew, a Full Moon over the
//            window, and Mom flying over some enemies
//   dungeon  ?play=meadow&humans=2: the keyboard clicks a door and a gamepad steers onto the other
//            and presses RT, each with eight in party B. Both parties walk there and go in, off the
//            map, fight the monster, and come out by the door with loot, and a toast says what
//   land     once for each map in MAP_ORDER, from a few seconds before its terrain effect is due:
//            it comes on time, a toast says what to do, R3 goes to see it (but the fog's), and it
//            is on screen a moment later
//   castle   ?play=castle: the castle starts walled, with a gate on each road in, the camp
//            owns the flank fields, the band plays its own song, and it plays a minute and a half
//   piggy    ?play=piggy&humans=3: three windows, each at its own keep, the whole map in the spare
//            quarter, every card fits, and the band plays its own song
//   demos   ?demo=<map>&speed=20 on every map in MAP_ORDER, to the ending, and then play again; and one
//            more on Three Cold Corners with the three newest factions in it
import { mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPage } from './browser.mjs';
import { FACTIONS, FACTION_ORDER, RULES } from '../src/sim/config.js';
import { MAPS, MAP_ORDER } from '../src/sim/maps.js';
import { HAZARDS, toast } from '../src/words.js';
import { UI_WORDS } from '../src/ui/controller.js';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
// shots/ in the repo by default, wherever this is run from. Git ignores it.
const OUT = resolve(opt('out', fileURLToPath(new URL('../shots', import.meta.url))));
const ONLY = opt('only', '').split(',').map((s) => s.trim()).filter(Boolean);
const SPEED = Number(opt('speed', 20)) || 20;
// How many Chromes the demos may run at once. Three is kind to a shared machine.
const AT_ONCE = Math.max(1, Math.min(4, Number(opt('at-once', 3)) || 3));
await mkdir(OUT, { recursive: true });

let failed = 0, passed = 0;
function check(ok, what) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (ok) passed++; else failed++;
  return ok;
}

// ---- a page with the game in it, and fake gamepads ------------------------------------------------

const BTN = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 };
// ids: what each pad says it is (src/input.js reads a PlayStation or Switch pad from it).
const padScript = (n, ids = []) => `
  const ids = ${JSON.stringify(ids)};
  window.__pads = Array.from({ length: ${n} }, (_, i) => ({ connected: true, index: i, id: ids[i] || 'fake pad ' + i, mapping: 'standard',
    axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }));
  navigator.getGamepads = () => window.__pads;`;

async function openGame(path, { width = 1600, height = 900, pads = 0, ids = [], autoplay = true, gesture = true } = {}) {
  const page = await openPage({ width, height, autoplay, gesture });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: padScript(pads, ids) });
  await page.goto(path, { wait: 300 });
  const g = {
    page,
    ev: (js) => page.eval(`(() => { ${js} })()`),
    // Waits until the game has drawn n more frames, so a press is always seen, however busy the machine.
    async frames(n = 2) {
      const at = await page.eval('window.app ? app.frames : 0');
      for (let i = 0; i < 400; i++) {
        await page.wait(10);
        if ((await page.eval('window.app ? app.frames : 0')) >= at + n) return;
      }
    },
    async until(js, ms = 5000) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await g.ev(js)) return true;
        await page.wait(50);
      }
      return false;
    },
    async key(code) { await page.key(code, 'down'); await g.frames(2); await page.key(code, 'up'); await g.frames(2); },
    async click(x, y, button = 'left') { await page.mouse(x, y, 'move'); await g.frames(2); await page.mouse(x, y, 'down', button); await g.frames(2); await page.mouse(x, y, 'up', button); await g.frames(2); },
    async move(x, y) { await page.mouse(x, y, 'move'); await g.frames(3); },
    async pad(i, name) {
      await g.ev(`const b = window.__pads[${i}].buttons[${BTN[name]}]; b.pressed = true; b.value = 1;`);
      await g.frames(2);
      await g.ev(`const b = window.__pads[${i}].buttons[${BTN[name]}]; b.pressed = false; b.value = 0;`);
      await g.frames(2);
    },
    async stick(i, axes, ms) {
      await g.ev(`window.__pads[${i}].axes = ${JSON.stringify(axes)};`);
      await page.wait(ms);
      await g.ev(`window.__pads[${i}].axes = [0, 0, 0, 0];`);
      await g.frames(2);
    },
    // Where a world point is on the page, in a window.
    screenOf: (v, x, y) => g.ev(`const v = app.views[${v}]; return { x: v.rect.x + v.rect.w / 2 + (${x} - v.cam.x) * v.cam.zoom, y: v.rect.y + v.rect.h / 2 + (${y} - v.cam.y) * v.cam.zoom };`),
    // Steers a gamepad's cursor onto a world point with the right stick. done(js) says when it is there.
    async steer(i, v, x, y, done) {
      for (let tries = 0; tries < 50; tries++) {
        if (await g.ev(done)) return true;
        const at = await g.ev(`const c = app.views[${v}].cursor, z = app.views[${v}].cam.zoom; return { x: c.x, y: c.y, z };`);
        const dx = (x - at.x) * at.z, dy = (y - at.y) * at.z, d = Math.hypot(dx, dy) || 1;
        const push = Math.min(1, d / 260 + 0.28);
        await g.stick(i, [0, 0, (dx / d) * push, (dy / d) * push], Math.max(25, Math.min(220, d * 0.6)));
      }
      return g.ev(done);
    },
    shot: (name) => page.screenshot(join(OUT, `${name}.png`)),
  };
  return g;
}

// label: what the log calls it, when one name runs more than once (newest: nutria).
async function section(name, fn, label = name) {
  if (ONLY.length && !ONLY.includes(name)) return;
  console.log(`\n-- ${label}`);
  let g = null;
  try {
    g = await fn((...a) => openGame(...a).then((x) => { g = x; return x; }));
  } catch (err) {
    check(false, `${label} ran to the end (${String(err && err.message || err).split('\n')[0]})`);
  } finally {
    if (g) {
      check(g.page.errors.length === 0, `${label}: no page errors${g.page.errors.length ? `:\n     ${g.page.errors.slice(0, 8).join('\n     ')}` : ''}`);
      const probs = await g.ev('return app.renderer.problems.join(" | ")').catch(() => '');
      check(!probs, `${label}: the renderer skipped no layers${probs ? ` (${probs})` : ''}`);
      await g.page.close();
    }
  }
}

// ---- looking at the screen ------------------------------------------------------------------------
// The checks above the screen can all pass while the screen is blank. These look at it.

// Reads the canvas back. Every window must show a world, and (hud) every player's panel must be
// drawn. Returns { problems: [...], seen } where seen says what it found, for the log.
function looks(g, { hud = true } = {}) {
  return g.ev(`
    const c = document.getElementById('view'), r = app.renderer;
    const k = c.width / (r.width || c.width);
    const near = (d, i, col, tol) => Math.abs(d[i] - col[0]) <= tol && Math.abs(d[i + 1] - col[1]) <= tol && Math.abs(d[i + 2] - col[2]) <= tol;
    const OFF_BLACK = [0x34, 0x32, 0x31];
    const small = document.createElement('canvas');
    const sc = small.getContext('2d', { willReadFrequently: true });
    const problems = [], seen = [];
    const st = r.stats || {};
    if (st.windows !== app.views.length) problems.push('the renderer drew ' + st.windows + ' windows for ' + app.views.length + ' views');
    if (!((st.units || 0) + (st.props || 0) > 0)) problems.push('no units and no scenery were drawn');
    app.views.forEach((v, n) => {
      const R = v.rect, name = 'window ' + (n + 1);
      const w = 120, h = Math.max(10, Math.round(120 * R.h / R.w));
      small.width = w; small.height = h;
      sc.drawImage(c, R.x * k, R.y * k, R.w * k, R.h * k, 0, 0, w, h);
      const d = sc.getImageData(0, 0, w, h).data;
      let blank = 0;
      const colors = new Set();
      for (let i = 0; i < d.length; i += 4) { if (near(d, i, OFF_BLACK, 4)) blank++; colors.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]); }
      const share = blank / (w * h);
      seen.push(name + ' ' + Math.round(share * 100) + '% blank, ' + colors.size + ' colors');
      if (share > 0.3) problems.push(name + ' is ' + Math.round(share * 100) + '% blank');
      if (colors.size < 50) problems.push(name + ' has only ' + colors.size + ' colors');
      if (!${hud} || v.player === null || app.state === 'title') return;
      const L = app.hud.layout(v, app.game), p = L && L.panel;
      if (!p) { problems.push(name + ' has no panel in its layout'); return; }
      const x = Math.round((R.x + p.x) * k), y = Math.round((R.y + p.y) * k), pw = Math.max(1, Math.round(p.w * k)), ph = Math.max(1, Math.round(p.h * k));
      const pd = c.getContext('2d').getImageData(x, y, pw, ph).data;
      let ink = 0, paper = 0;
      for (let i = 0; i < pd.length; i += 4) {
        if (0.3 * pd[i] + 0.59 * pd[i + 1] + 0.11 * pd[i + 2] < 90) ink++;
        if (pd[i] > 230 && pd[i + 1] > 228 && pd[i + 2] > 222) paper++;
      }
      const all = pw * ph;
      seen.push('its panel ' + Math.round(ink / all * 100) + '% ink, ' + (paper / all * 100).toFixed(1) + '% paper');
      if (ink / all < 0.3) problems.push(name + ': the panel is not there (' + Math.round(ink / all * 100) + '% ink)');
      if (paper / all < 0.005) problems.push(name + ': the panel has no paper-white edge or words');
    });
    return { problems, seen: seen.join('; ') };
  `);
}
async function checkLooks(g, what, opts) {
  const r = await looks(g, opts);
  check(r.problems.length === 0, `${what}: the screen shows it (${r.problems.length ? r.problems.join('; ') : r.seen})`);
}

// Every card of every player (sixteen, for every faction) is in their window, and none sits on
// another, or on a party badge, the action, or the super.
async function checkCards(g, what) {
  const r = await g.ev(`return import('./src/sim/config.js').then(({ FACTIONS }) => {
    const problems = [], counts = [];
    const over = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
    app.views.forEach((v, n) => {
      if (v.player === null) return;
      const f = FACTIONS[app.game.players[v.player].faction], want = f.buildingOrder.length + f.unitOrder.length;
      const L = app.hud.layout(v, app.game), name = 'window ' + (n + 1);
      counts.push(want);
      if (!L || L.cards.length !== want) { problems.push(name + ' has ' + (L ? L.cards.length : 0) + ' cards of ' + want); return; }
      const dock = [...L.parties, L.action, L.super].filter(Boolean);
      L.cards.forEach((c, i) => {
        if (c.x < -0.5 || c.y < -0.5 || c.x + c.w > v.rect.w + 0.5 || c.y + c.h > v.rect.h + 0.5) problems.push(name + ': ' + c.key + ' is off the window');
        for (const d of [...L.cards.slice(i + 1), ...dock]) if (over(c, d)) problems.push(name + ': ' + c.key + ' sits on ' + (d.key || 'the dock'));
      });
    });
    return { problems, counts: counts.join(', ') };
  })`);
  check(!r.problems.length, `${what}: every card fits (${r.problems.length ? r.problems.slice(0, 4).join('; ') : `${r.counts} cards`})`);
}

// Steps through window v's cards with press() until the one with this key is in hand, the way a
// person would: at most once round all sixteen.
async function stepTo(g, v, key, press) {
  const held = () => g.ev(`const a = app.views[${v}].armed; return a ? a.key : null`);
  for (let i = 0; i < 16 && (await held()) !== key; i++) await press();
  return (await held()) === key;
}

// A free spot in a player's home zone, the one nearest the middle of window v.
const freeSpot = (g, v, pid) => g.ev(`const v = app.views[${v}]; const z = app.game.zones.find((z) => z.home === ${pid});
  const list = z.spots.filter((i) => app.game.canBuild(${pid}, i)).map((i) => app.game.spots[i]);
  list.sort((a, b) => Math.hypot(a.x - v.cam.x, a.y - v.cam.y) - Math.hypot(b.x - v.cam.x, b.y - v.cam.y));
  return { i: list[0].index, x: list[0].x, y: list[0].y };`);

// A player's home zone: where it is, and how many gates its wall will have.
const homeZone = (g, pid) => g.ev(`const z = app.game.zones.find((z) => z.home === ${pid}); return { zone: z.index, x: z.x, y: z.y, r: z.r, gates: app.game.wallPlan(z.index).gates.length };`);

// The wall round a zone, as the rules have it: who owns it, and its gates.
const wallOf = (g, zone) => g.ev(`const w = app.game.walls.find((w) => w.zone === ${zone} && !w.dead); if (!w) return null;
  const gates = w.gates.map((id) => app.game.buildingById(id)).filter(Boolean);
  return { owner: w.owner, built: w.built, gates: gates.length, ok: gates.every((b) => b.kind === 'wall' && b.owner === w.owner && b.wall === w.id), all: app.game.walls.length };`);

// Lets the gates go up: plays ahead in steps of ten seconds until the wall stands.
async function raiseWall(g, zone) {
  for (let i = 0; i < 12; i++) {
    const w = await wallOf(g, zone);
    if (!w || w.built >= 1) break;
    await g.ev('app.advance(10)');
  }
  await g.frames(3);
  const w = await wallOf(g, zone);
  return !!w && w.built >= 1;
}

// A DOM screen (sel: '.lobby' or '.overlay') is really on screen: it has a size, it is visible and
// not see-through, nothing covers its middle, and it has words in it. inner: the part to measure.
function shownWhy(g, sel, inner) {
  return g.ev(`
    const host = document.querySelector(${JSON.stringify(sel)});
    if (!host) return 'it is missing';
    const box = (${JSON.stringify(inner)} && host.querySelector(${JSON.stringify(inner)})) || host;
    const r = box.getBoundingClientRect(), cs = getComputedStyle(box), hs = getComputedStyle(host);
    if (!(r.width > 100 && r.height > 60)) return 'it has no size (' + Math.round(r.width) + ' x ' + Math.round(r.height) + ')';
    if (cs.visibility !== 'visible' || hs.visibility !== 'visible') return 'it is invisible';
    if (Number(cs.opacity) < 0.9 || Number(hs.opacity) < 0.9) return 'it is see-through';
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (!hit || !hit.closest(${JSON.stringify(sel)})) return 'something covers it';
    if ((box.textContent || '').trim().length < 20) return 'it has no words';
    return '';
  `);
}
async function checkShown(g, sel, inner, what) {
  const why = await shownWhy(g, sel, inner);
  check(!why, `${what} is on screen${why ? ` (${why})` : ''}`);
}

// The band is playing a song, and notes keep coming.
async function checkBand(g, track, what) {
  const ok = await g.until(`return app.audio.trackId === ${JSON.stringify(track)} && app.audio.ctx && app.audio.ctx.state === 'running'`, 3000);
  const n0 = await g.ev('return app.audio.stats.notes');
  await g.page.wait(900);
  const n1 = await g.ev('return app.audio.stats.notes');
  const now = await g.ev('return app.audio.trackId');
  check(ok && n1 > n0, `${what}: the band plays ${track} (${now || 'nothing'}, ${n1 - n0} notes in 0.9 s)`);
}

// ---- the title page -------------------------------------------------------------------------------

await section('title', async (open) => {
  // Sound on: this walk listens for the band.
  const g = await open('/index.html');
  await g.until('return window.app && app.frames > 20');
  check(await g.ev('return app.state') === 'title', 'the page opens on the title page');
  check(await g.ev('return app.lobby.visible && app.lobby.step === "where"'), 'the lobby shows the maps');
  await checkShown(g, '.lobby', null, 'the title page');
  const t0 = await g.ev('return app.game.time');
  await g.page.wait(800);
  const t1 = await g.ev('return app.game.time');
  check(t1 > t0 && t0 > 60, `a bots-only game is running behind it (${t0.toFixed(1)} s, then ${t1.toFixed(1)} s)`);
  check(await g.ev('return app.game.players.every((p) => p.kind === "bot") && app.views.length === 1 && app.views[0].player === null'), 'its window is a spectator\'s');
  await g.shot('01-title');
  const cards = await g.ev('return [...document.querySelectorAll(".lobby .map-card")].map((c) => c.querySelector(".map-name").textContent)');
  check(cards.length === MAP_ORDER.length && cards.every((n, i) => n === MAPS[MAP_ORDER[i]].name), `a card for each of the ${MAP_ORDER.length} maps (${cards.join(', ')})`);
  await g.key('ArrowRight');
  check(await g.ev('return app.lobby.mapInFocus') === MAP_ORDER[1], 'the right arrow looks at the next map');
  await checkBand(g, 'title', 'a key press wakes the band');
  check(await g.ev('return app.soundWaiting === false'), 'and the band is no longer waiting for a key');
  check(await g.until(`return app.game.map.id === ${JSON.stringify(MAP_ORDER[1])}`), 'and the game behind the page moves to it');
  await g.page.wait(300);
  await checkLooks(g, 'the game behind the title page', { hud: false });
  // On to the last map, and round again to the first. Every card is whole on the page.
  const focus = [];
  for (let i = 2; i <= MAP_ORDER.length; i++) {
    await g.key('ArrowRight');
    focus.push(await g.ev('return app.lobby.mapInFocus'));
    if (i === MAP_ORDER.length - 1) {
      check(await g.until(`return app.game.map.id === ${JSON.stringify(MAP_ORDER[i])}`), `the game behind the page moves to ${MAPS[MAP_ORDER[i]].name}`);
      await g.page.wait(300);
      await g.shot('01-title-last-map');
    }
  }
  check(focus.join(',') === [...MAP_ORDER.slice(2), MAP_ORDER[0]].join(','), `the right arrow reaches every map, and comes round to the first (${focus.join(', ')})`);
  const clipped = await g.ev(`const box = document.querySelector('.lobby').getBoundingClientRect();
    return [...document.querySelectorAll('.lobby .map-card')].filter((c) => { const r = c.getBoundingClientRect();
      return r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.bottom > innerHeight + 0.5 || [...c.children].some((k) => k.scrollWidth > k.clientWidth + 1); })
      .map((c) => c.querySelector('.map-name').textContent)`);
  check(clipped.length === 0, `no map card is cut off at 1600 x 900${clipped.length ? ` (${clipped.join(', ')})` : ''}`);
  await g.key('Enter');
  check(await g.ev('return app.lobby.step') === 'who', 'Enter chooses the map and goes to the seats');
  await g.key('Space');
  check(await g.ev('return app.lobby.state().seats.some((s) => s.device === "kbm")'), 'Space takes a seat');
  await g.shot('02-who');
  await checkShown(g, '.lobby', null, 'the seats page');
  await g.key('Space');
  check(await g.ev('return app.lobby.state().seats.find((s) => s.device === "kbm").ready'), 'Space again is ready');
  check(await g.until('return app.lobby.state().count !== null', 2000), 'the count of three starts');
  await g.page.wait(300);
  await g.shot('03-counting');
  check(await g.until('return app.state === "play"', 6000), 'the count ends in a game');
  check(await g.ev('return app.controllers.length === 1 && app.controllers[0].view.device === "kbm" && app.game.map.id === "meadow"'), 'the keyboard plays on Buttercup Crossing');
  check(await g.ev('return app.game.players.filter((p) => p.kind === "human").length === 1'), 'one human, and bots in the other seats');
  await g.page.wait(500);
  await g.shot('04-playing');
  await checkLooks(g, 'the first game');
  await checkBand(g, 'meadow', 'in the game');
  check(await g.ev('return app.awake || !navigator.wakeLock'), 'the screen is kept awake in a game');
  await g.key('Escape');
  check(await g.ev('return app.state') === 'paused', 'Esc pauses');
  await checkShown(g, '.overlay', '.card', 'the pause card');
  // Give up: Backspace asks "Really?" with No lit, so left to Yes, then Space.
  await g.key('Backspace');
  await g.key('ArrowLeft');
  await g.key('Space');
  check(await g.until('return app.state === "title" && app.lobby.visible'), 'giving up goes back to the title page');
  await checkBand(g, 'title', 'back on the title page');
  return g;
});

// ---- the seats, three to a team ---------------------------------------------------------------------

// Each seat's words: what it shows, how many of its lines are cut short, and whether any seat runs
// under the footer.
const SEATS = `
  const t = document.querySelector('.teams');
  const foot = document.querySelector('.who-foot').getBoundingClientRect().top;
  const seats = [...[...document.querySelectorAll('.team')][0].querySelectorAll('.seat.is-taken')];
  return {
    names: seats.map((s) => s.querySelector('.seat-name span').textContent).join('/'),
    squeeze: t.className.replace(/^teams teams-[0-9] ?/, ''),
    cut: [...document.querySelectorAll('.seat-lines li')].filter((li) => li.scrollWidth > li.clientWidth + 1).length,
    under: [...document.querySelectorAll('.seat')].filter((s) => s.getBoundingClientRect().bottom > foot + 0.5).length,
  };`;

await section('seats', async (open) => {
  // A gamepad has no mouse to rest on a line cut short, so every word must show.
  const g = await open('/tools/lobbyview.html?screen=who&map=volcano&humans=4&mute=1&seed=7', { width: 1280, height: 720 });
  await g.until('return !!document.querySelector(".teams") && !!window.lv', 3000);
  await g.page.wait(300);
  const first = await g.ev(SEATS);
  check(first.squeeze.includes('is-tight') && first.cut === 0 && first.under === 0, `three on a team: every word shows (${first.names}, ${first.squeeze}, ${first.cut} cut, ${first.under} under the footer)`);
  await g.shot('03-seats-kaboom');
  // Every trio: the keyboard turns the first seat, and gamepads 1 and 2 the others. A tap waits
  // out its frames, so no press is lost under the next.
  const bad = [], seen = new Set();
  const n = FACTION_ORDER.length;
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      for (let c = 0; c < n; c++) {
        const r = await g.ev(SEATS);
        seen.add(r.names);
        if (r.cut || r.under) bad.push(`${r.names} (${r.cut} cut, ${r.under} under)`);
        await g.ev('return lv.tap(1, "right")');
      }
      await g.ev('return lv.tap(0, "right")');
    }
    await g.page.key('ArrowRight'); await g.page.wait(25);
  }
  check(bad.length === 0 && seen.size === n ** 3, `and for every trio of factions (${seen.size} of ${n ** 3})${bad.length ? `: ${bad.slice(0, 4).join('; ')}` : ''}`);
  // A very small window (640 x 360) shrinks the page to fit: no seat runs under the footer, and no
  // seat, button, or footer runs off the window.
  await g.page.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 360, deviceScaleFactor: 1, mobile: false });
  await g.frames(3);
  const small = await g.ev(SEATS);
  const off = await g.ev(`return [...document.querySelectorAll('.lobby .seat, .lobby button, .who-foot')].filter((e) => e.offsetParent)
    .map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width && (r.bottom > innerHeight + 0.5 || r.right > innerWidth + 0.5))
    .map(([e]) => (e.textContent || e.className).trim().slice(0, 24))`);
  check(off.length === 0 && small.under === 0, `at 640 x 360 the seats page fits the window (${small.under} under the footer${off.length ? `; ${off.slice(0, 4).join('; ')} off it` : ''})`);
  await g.shot('03-seats-small');
  await g.page.send('Emulation.clearDeviceMetricsOverride', {});
  return g;
});

// ---- the keyboard and mouse ----------------------------------------------------------------------

await section('keys', async (open) => {
  const g = await open('/index.html?play=meadow&humans=1&rich=1&mute=1&factions=men,orcs,elves,dwarves&seed=3');
  await g.until('return window.app && app.frames > 10');
  check(await g.ev('return app.state === "play" && app.controllers.length === 1'), 'a play link skips the title page');
  await checkCards(g, 'one window at 1600 x 900');
  // A mine.
  for (let i = 0; i < 16 && (await g.ev('const a = app.views[0].armed; return a ? a.key : null')) !== 'mine'; i++) await g.key('KeyE');
  check(await g.ev('const a = app.views[0].armed; return !!a && a.key === "mine"'), 'E steps to the mine card');
  const spot = await g.ev('const z = app.game.zones.find((z) => z.home === 0); const i = z.spots.find((i) => app.game.canBuild(0, i)); const s = app.game.spots[i]; return { i, x: s.x, y: s.y };');
  let p = await g.screenOf(0, spot.x, spot.y);
  await g.move(p.x, p.y - 6);
  check(await g.ev('return app.views[0].hoverSpot') === spot.i, 'the mouse points at a spot in the home zone');
  await g.shot('10-keys-mine-armed');
  await g.click(p.x, p.y - 6);
  check(await g.ev(`const b = app.game.buildingById(app.game.spots[${spot.i}].building); return !!b && b.kind === "mine" && b.owner === 0`), 'a click builds a mine there');
  // The second special building, on another spot at home.
  check(await stepTo(g, 0, 'special2', () => g.key('KeyE')), 'E steps on to the second special building');
  const spot2 = await freeSpot(g, 0, 0);
  p = await g.screenOf(0, spot2.x, spot2.y);
  await g.move(p.x, p.y - 6);
  await g.click(p.x, p.y - 6);
  check(await g.ev(`const b = app.game.buildingById(app.game.spots[${spot2.i}].building); return !!b && b.kind === "special2" && b.owner === 0`), 'a click builds it there (the Snack Bar)');
  // A wall round home. The Wall card points at a zone, not a spot.
  check(await stepTo(g, 0, 'wall', () => g.key('KeyQ')), 'Q steps back to the Wall card');
  const home = await homeZone(g, 0);
  p = await g.screenOf(0, home.x + 40, home.y - 50);
  await g.move(p.x, p.y);
  check(await g.ev('return app.views[0].hoverZone') === home.zone, 'the cursor in the home zone lights its ring');
  await g.shot('11-keys-wall-plan');
  await g.click(p.x, p.y);
  let wall = await wallOf(g, home.zone);
  check(!!wall && wall.owner === 0 && wall.all === 1 && wall.ok && wall.gates === home.gates && home.gates > 0,
    `a click walls the home zone, with a gate on each road in (${wall ? `${wall.gates} gates of ${home.gates}` : 'no wall'})`);
  // Still pointing at it, with the card still in hand: the wall worked, so the words say where next.
  check(await g.ev('const m = app.views[0].rtWill; return !!m && m.kind === "nozone" && m.why === "ours"'), 'pointed at the zone it just walled, RT says to point at another, not "no"');
  check(await raiseWall(g, home.zone), 'the gates go up, and the wall stands');
  check(await g.ev('return (app.renderer.stats.pieces || 0) > 0'), `and the screen draws it (${await g.ev('return app.renderer.stats.pieces || 0')} pieces)`);
  await g.page.wait(300);
  await g.shot('12-keys-walled');
  await checkLooks(g, 'the walled home');
  // Two units in party B.
  await g.key('Backspace');
  for (let i = 0; i < 16 && (await g.ev('const a = app.views[0].armed; return a ? a.key : null')) !== 'conscript'; i++) await g.key('KeyE');
  check(await g.ev('const a = app.views[0].armed; return !!a && a.kind === "unit"'), 'E steps on to a unit card');
  await g.key('Digit1');
  await g.key('Digit1');
  check(await g.ev('return app.game.players[0].parties[0].reserve.length') === 2, '1 twice puts two in party B');
  await g.shot('11-keys-recruited');
  // March.
  await g.key('Backspace');
  await g.key('Digit1');
  check(await g.ev('const pk = app.views[0].picker; return !!pk && pk.kind === "party" && pk.party === 0'), '1 opens party B\'s road picker');
  await g.key('KeyE');
  const road = await g.ev('const pk = app.views[0].picker; return pk.routes[pk.index].id');
  await g.shot('12-keys-picker');
  await g.key('Digit1');
  check(await g.ev(`const q = app.game.players[0].parties[0]; return q.state === "marching" && q.route === ${JSON.stringify(road)}`), '1 again marches them down the road shown');
  // A Veteran and a Mage in party Y, and off they go.
  check(await stepTo(g, 0, 'veteran', () => g.key('KeyE')), 'E steps to the Veteran');
  await g.key('Digit2');
  check(await stepTo(g, 0, 'mage', () => g.key('KeyE')), 'and on to the Wizard');
  await g.key('Digit2');
  check(await g.ev('return app.game.players[0].parties[1].reserve.join(" ")') === 'veteran mage', '2 puts one of each in party Y');
  await g.key('Backspace');
  await g.key('Digit2');
  await g.key('Digit2');
  check(await g.ev('return app.game.players[0].parties[1].state') === 'marching', '2 twice marches them');
  check(await g.until('const us = app.game.units.filter((u) => u.owner === 0 && u.party === 1 && !u.dead); return us.some((u) => u.type === "veteran") && us.some((u) => u.type === "mage")', 4000),
    'and the Veteran and the Wizard walk out');
  // Everyone to a spot.
  const keep = await g.ev('const k = app.game.buildingById(app.game.players[0].keep); return { x: k.x, y: k.y };');
  p = await g.screenOf(0, keep.x + 260, keep.y - 280);
  await g.click(p.x, p.y);
  // Every party with somebody in it gets the order. Empty ones have nobody to tell.
  const orders = await g.ev('return app.game.players[0].parties.filter((q) => q.reserve.length || q.count).map((q) => q.order)');
  check(orders.length > 0 && orders.every((o) => o && Math.abs(o.x - (keep.x + 260)) < 30 && Math.abs(o.y - (keep.y - 280)) < 30), 'a click on the map sends everyone there');
  check(await g.ev('return app.views[0].flags.length > 0'), 'and plants a flag');
  await g.page.wait(600);
  await g.shot('13-keys-ordered');
  await checkLooks(g, 'the keyboard game');
  // The action.
  await g.ev('app.game.players[0].action.cooldown = 0;');
  p = await g.screenOf(0, keep.x + 120, keep.y - 160);
  await g.move(p.x, p.y);
  await g.key('Space');
  check(await g.ev('const q = app.game.players[0]; return q.stats.actions === 1 && q.action.cooldown > 30'), 'Space uses Call to Arms');
  check(await g.until('return app.game.units.some((u) => u.owner === 0 && u.life > 0)', 2000), 'and the Militia turn up');
  await g.page.wait(400);
  await g.shot('14-keys-action');
  // The super, on R. rich=1 has its card taken: Packed Lunch.
  await g.ev('app.game.players[0].super.cooldown = 0;');
  await g.key('KeyR');
  check(await g.ev('const q = app.game.players[0]; return q.stats.supers === 1 && q.super.cooldown > 30 && q.super.active > 0'), 'R sets off the super (Packed Lunch), and it starts to come back');
  await g.page.wait(400);
  await g.shot('14-keys-super');
  // The other side knocks a gate of the home wall down: the whole wall falls over, and the news
  // and an alert say so.
  const fell = await g.ev(`return import('./src/sim/combat.js').then((C) => {
    const g = app.game, w = g.walls.find((x) => x.zone === ${home.zone});
    if (!w) return null;
    const gate = g.buildingById(w.gates[0]), foe = g.players.find((q) => q.team !== g.players[0].team);
    C.damage(g, gate, 1e9, { from: null, owner: foe.id, team: foe.team, kind: 'rock', via: 'blast', x: gate.x, y: gate.y });
    app.advance(0.2);
    return { left: g.walls.filter((x) => x.zone === ${home.zone}).length, zone: g.zones[${home.zone}].wall, name: g.zones[${home.zone}].name };
  })`);
  await g.frames(3);
  const want = fell ? toast('wallDown', { zone: fell.name }) : '';
  const said = fell ? await g.ev(`const v = app.views[0]; return { toast: v.toasts.some((t) => t.text === ${JSON.stringify(want)}), alert: v.alerts.some((a) => a.kind === 'breach') }`) : {};
  check(!!fell && fell.left === 0 && fell.zone === null, `a gate knocked down by the other side brings the whole home wall down (${fell ? `${fell.left} left` : 'no wall to knock'})`);
  check(!!said.toast && !!said.alert, `and the news says "${want}", with an alert where it fell`);
  await g.page.wait(300);
  await g.shot('14-keys-wall-down');
  // Pause, and carry on.
  await g.key('Escape');
  check(await g.ev('return app.state === "paused" && app.overlays.active === "pause"'), 'Esc pauses');
  const tp = await g.ev('return app.game.time');
  await g.page.wait(500);
  check(await g.ev('return app.game.time') === tp, 'the world stands still while paused');
  await g.shot('15-keys-paused');
  await checkShown(g, '.overlay', '.card', 'the pause card');
  await g.key('Escape');
  check(await g.ev('return app.state === "play" && !app.overlays.active'), 'Esc again carries on');
  await g.page.wait(300);
  check(await g.ev('return app.game.time') > tp, 'and the world moves again');
  await g.key('Tab');
  check(await g.ev('return app.state') === 'paused', 'Tab shows the controls on the pause card');
  await g.key('Escape');
  return g;
});

// ---- a gamepad, as human 2 ----------------------------------------------------------------------

await section('pad', async (open) => {
  const g = await open('/index.html?play=meadow&humans=2&rich=1&mute=1&factions=men,orcs,elves,dwarves&seed=3', { pads: 1 });
  await g.until('return window.app && app.frames > 10');
  check(await g.ev('return app.views.length === 2 && app.views[1].device === "pad0" && app.views[1].player === 1'), 'two windows, and the gamepad has the second');
  for (let i = 0; i < 16 && (await g.ev('const a = app.views[1].armed; return a ? a.key : null')) !== 'mine'; i++) await g.pad(0, 'rb');
  check(await g.ev('const a = app.views[1].armed; return !!a && a.key === "mine"'), 'RB steps to the mine card');
  const spot = await g.ev(`const v = app.views[1]; const z = app.game.zones.find((z) => z.home === 1);
    const list = z.spots.filter((i) => app.game.canBuild(1, i)).map((i) => app.game.spots[i]);
    list.sort((a, b) => Math.hypot(a.x - v.cam.x, a.y - v.cam.y) - Math.hypot(b.x - v.cam.x, b.y - v.cam.y));
    return { i: list[0].index, x: list[0].x, y: list[0].y };`);
  check(await g.steer(0, 1, spot.x, spot.y, `return app.views[1].hoverSpot === ${spot.i}`), 'the right stick steers the cursor onto a spot');
  await g.shot('20-pad-aim');
  await g.pad(0, 'rt');
  check(await g.ev(`const b = app.game.buildingById(app.game.spots[${spot.i}].building); return !!b && b.kind === "mine" && b.owner === 1`), 'RT builds a mine there');
  // The second special building, and a wall round home.
  check(await stepTo(g, 1, 'special2', () => g.pad(0, 'rb')), 'RB steps on to the second special building');
  const spot2 = await freeSpot(g, 1, 1);
  check(await g.steer(0, 1, spot2.x, spot2.y, `return app.views[1].hoverSpot === ${spot2.i}`), 'the right stick steers the cursor onto another spot');
  await g.pad(0, 'rt');
  check(await g.ev(`const b = app.game.buildingById(app.game.spots[${spot2.i}].building); return !!b && b.kind === "special2" && b.owner === 1`), 'RT builds it there (the Rude Totem)');
  check(await stepTo(g, 1, 'wall', () => g.pad(0, 'lb')), 'LB steps back to the Wall card');
  const home = await homeZone(g, 1);
  check(await g.steer(0, 1, home.x - 40, home.y - 60, `return app.views[1].hoverZone === ${home.zone} && !app.views[1].hoverHud`), 'the right stick lights the home zone\'s ring');
  await g.pad(0, 'rt');
  const wall = await wallOf(g, home.zone);
  check(!!wall && wall.owner === 1 && wall.ok && wall.gates === home.gates && home.gates > 0,
    `RT walls the home zone, with a gate on each road in (${wall ? `${wall.gates} gates of ${home.gates}` : 'no wall'})`);
  check(await raiseWall(g, home.zone), 'and the wall goes up');
  await g.page.wait(300);
  await g.shot('20-pad-walled');
  // A Veteran and a Mage, in party B.
  await g.pad(0, 'lt');
  check(await stepTo(g, 1, 'veteran', () => g.pad(0, 'rb')), 'RB steps to the Veteran');
  await g.pad(0, 'b');
  check(await stepTo(g, 1, 'mage', () => g.pad(0, 'rb')), 'and on to the Shaman');
  await g.pad(0, 'b');
  check(await g.ev('return app.game.players[1].parties[0].reserve.join(" ")') === 'veteran mage', 'B puts one of each in party B');
  await g.pad(0, 'lt');
  await g.pad(0, 'b');
  check(await g.ev('const pk = app.views[1].picker; return !!pk && pk.party === 0'), 'B opens the road picker');
  await g.shot('21-pad-picker');
  await g.pad(0, 'b');
  check(await g.ev('return app.game.players[1].parties[0].state') === 'marching', 'B again marches');
  check(await g.until('const us = app.game.units.filter((u) => u.owner === 1 && u.party === 0 && !u.dead); return us.some((u) => u.type === "veteran") && us.some((u) => u.type === "mage")', 4000),
    'and the Bruiser and the Shaman walk out');
  const keep = await g.ev('const k = app.game.buildingById(app.game.players[1].keep); return { x: k.x, y: k.y };');
  const goal = { x: keep.x - 200, y: keep.y - 260 };
  await g.steer(0, 1, goal.x, goal.y, `const c = app.views[1].cursor; return Math.hypot(c.x - ${goal.x}, c.y - ${goal.y}) < 40 && !app.views[1].hoverHud`);
  const at = await g.ev('const c = app.views[1].cursor; return { x: c.x, y: c.y };');
  await g.pad(0, 'rt');
  const orders = await g.ev('return app.game.players[1].parties.filter((q) => q.reserve.length || q.count).map((q) => q.order)');
  check(orders.length > 0 && orders.every((o) => o && Math.hypot(o.x - at.x, o.y - at.y) < 30), 'RT on the map sends everyone there');
  await g.ev('app.game.players[1].action.cooldown = 0;');
  await g.pad(0, 'a');
  check(await g.ev('const q = app.game.players[1]; return q.stats.actions === 1 && q.action.cooldown > 30'), 'A uses the action (Frenzy)');
  await g.page.wait(400);
  await g.shot('22-pad-action');
  // The super, on Back. In a fight Back is the super, and does not pause.
  await g.ev('app.game.players[1].super.cooldown = 0;');
  const grunts = await g.ev('return app.game.units.filter((u) => u.owner === 1 && !u.dead).length');
  await g.pad(0, 'back');
  check(await g.ev('const q = app.game.players[1]; return q.stats.supers === 1 && q.super.cooldown > 30'), 'Back sets off the super (The Whole Family), and it starts to come back');
  check(await g.ev('return app.state') === 'play', 'and Back does not pause');
  // However many the rules say: the balance pass has changed the size of the family more than once.
  check(await g.until(`return app.game.units.filter((u) => u.owner === 1 && !u.dead).length >= ${grunts} + ${FACTIONS.orcs.super.count}`, 3000), 'and the whole family turns up');
  await g.page.wait(400);
  await g.shot('22-pad-super');
  await checkLooks(g, 'two windows');
  await g.pad(0, 'start');
  check(await g.ev('return app.state') === 'paused', 'Start pauses');
  const keys = await g.ev('return [...document.querySelectorAll(".pause-card .actions kbd")].map((k) => k.textContent).join(" ")');
  check(keys === 'Start B', `and the pause card names the gamepad's own buttons, not keys (${keys})`);
  await g.shot('23-pad-paused');
  await g.pad(0, 'start');
  check(await g.ev('return app.state') === 'play', 'Start again carries on');
  // The gamepad wanders off, and comes back.
  await g.ev('window.__saved = window.__pads[0]; window.__pads = [];');
  check(await g.until('return app.state === "paused"', 2000), 'a gamepad that goes missing pauses the game');
  check(await g.ev('return /wandered off/.test(app.overlays.element.textContent)'), 'and the pause card says it wandered off');
  await g.shot('24-pad-lost');
  await g.ev('window.__pads = [window.__saved];');
  await g.frames(3);
  await g.pad(0, 'start');
  check(await g.ev('return app.state') === 'play', 'back again, Start carries on');
  return g;
});

// ---- four windows on the volcano -------------------------------------------------------------------

await section('four', async (open) => {
  const g = await open('/index.html?play=volcano&humans=4&mute=1&seed=5', { width: 1280, height: 720, pads: 3 });
  await g.until('return window.app && app.frames > 10');
  const views = await g.ev('return app.views.map((v) => ({ player: v.player, device: v.device, w: v.rect.w, h: v.rect.h }))');
  check(views.length === 4 && new Set(views.map((v) => v.player)).size === 4, `four windows for four players (${views.map((v) => `${v.player}:${v.device}`).join(', ')})`);
  check(views.every((v) => v.w >= 630 && v.h >= 350), `each window is about 640 x 360 (${views.map((v) => `${v.w}x${v.h}`).join(', ')})`);
  check(await g.ev('return app.views.every((v) => { const p = app.game.players[v.player]; const k = app.game.buildingById(p.keep); return Math.hypot(v.cam.x - k.x, v.cam.y - k.y) < 500; })'), 'each window starts at its own keep');
  await checkCards(g, 'four windows at 1280 x 720');
  for (let i = 0; i < 3; i++) {
    const before = await g.ev('return app.views.map((v) => v.cam.x)');
    await g.stick(i, [1, 0, 0, 0], 250);
    const after = await g.ev('return app.views.map((v) => v.cam.x)');
    const moved = after.map((x, k) => Math.abs(x - before[k]) > 30);
    check(moved[i + 1] && moved.filter(Boolean).length === 1, `gamepad ${i + 1}'s stick moves only window ${i + 2}`);
  }
  const before = await g.ev('return app.views.map((v) => v.cam.x)');
  await g.page.key('KeyD', 'down'); await g.page.wait(250); await g.page.key('KeyD', 'up'); await g.frames(2);
  const after = await g.ev('return app.views.map((v) => v.cam.x)');
  const moved = after.map((x, k) => Math.abs(x - before[k]) > 30);
  check(moved[0] && moved.filter(Boolean).length === 1, 'the keyboard moves only window 1');
  await g.page.wait(300);
  await g.shot('30-four');
  await checkLooks(g, 'four windows');
  // Gamepads 1 and 2 both drop, and come back the other way round. A number alone must not put
  // anybody back in a seat: each child claims their own with a press, as the card asks.
  await g.ev('window.__gone = [window.__pads[0], window.__pads[1]]; window.__pads[0] = null; window.__pads[1] = null;');
  check(await g.until('return app.state === "paused" && app.match.humans.filter((h) => h.gone).length === 2', 2000), 'two gamepads go missing, and their seats wait');
  await g.ev('const [a, b] = window.__gone; b.index = 0; a.index = 1; window.__pads[0] = b; window.__pads[1] = a;');
  await g.frames(3);
  check(await g.ev('return app.match.humans.filter((h) => h.gone).length') === 2, 'they come back under each other\'s numbers, and nobody is seated by number');
  await g.pad(1, 'a');   // the child from seat 2, on what is now gamepad 2
  check(await g.ev('return app.match.humans[1].device === "pad1" && app.match.humans[2].gone && app.state === "paused"'), 'the first press claims the first seat that waits, and the card asks for the next');
  await g.pad(1, 'start');
  check(await g.ev('return app.state') === 'paused', 'a gamepad cannot carry on while a seat still waits');
  await g.pad(0, 'a');
  check(await g.ev('return app.match.humans[2].device === "pad0" && !app.match.humans.some((h) => h.gone)'), 'the second press claims the second seat');
  if (await g.ev('return app.state') === 'paused') await g.pad(0, 'start');
  const was = await g.ev('return app.views.map((v) => v.cam.x)');
  await g.stick(1, [1, 0, 0, 0], 250);
  const now = await g.ev('return app.views.map((v) => v.cam.x)');
  const shifted = now.map((x, k) => Math.abs(x - was[k]) > 30);
  check(shifted[1] && shifted.filter(Boolean).length === 1, 'and each child drives their own window again');
  return g;
});

// ---- three windows and the overview -----------------------------------------------------------------

await section('three', async (open) => {
  const g = await open('/index.html?play=snow&humans=3&mute=1&seed=4&t=40', { pads: 2 });
  await g.until('return window.app && app.frames > 10');
  check(await g.ev('return app.views.length === 3 && app.views.every((v, i) => v.player === i)'), 'three windows for three players');
  const ov = await g.ev('return app.match.overview');
  check(!!ov && ov.w > 300 && ov.h > 200, `the spare quarter shows the whole map (${ov ? `${ov.x},${ov.y} ${ov.w}x${ov.h}` : 'none'})`);
  await g.page.wait(300);
  await g.shot('40-three');
  await checkLooks(g, 'three windows');
  return g;
});

// ---- the upgrade cards ----------------------------------------------------------------------------

await section('cards', async (open) => {
  const g = await open('/index.html?play=desert&humans=1&round=2&mute=1&seed=2&factions=elves,orcs');
  await g.until('return window.app && app.frames > 10');
  check(await g.ev('return app.game.phase === "intermission" && app.game.players[0].offers.length === 3'), 'round=2 opens on three upgrade cards');
  await g.page.wait(300);
  await g.shot('50-cards');
  await checkLooks(g, 'the upgrade cards', { hud: false });
  await g.key('ArrowRight');
  check(await g.ev('return app.views[0].pickIndex') === 1, 'the right arrow lights the second card');
  const want = await g.ev('return app.game.players[0].offers[1]');
  await g.key('Tab');
  check(await g.ev('return app.state') === 'paused', 'Back in the intermission pauses, and shows the controls');
  await g.key('Escape');
  await g.key('Enter');
  check(await g.ev(`return app.game.players[0].upgrades[${JSON.stringify(want)}] === 1`), `Enter takes the lit card (${want})`);
  check(await g.until('return app.game.phase === "fight" && app.game.round === 2', 3000), 'and round 2 starts');
  await g.page.wait(300);
  await g.shot('51-round2');
  await checkLooks(g, 'round 2');
  return g;
});

await section('super', async (open) => {
  const g = await open('/index.html?play=desert&humans=1&round=4&mute=1&seed=2&factions=elves,orcs');
  await g.until('return window.app && app.frames > 10');
  const offers = await g.ev('return app.game.players[0].offers');
  check(await g.ev('return app.game.phase === "intermission"') && offers[0] === 'u_super', `after round 3 the super is card 1 (${offers.join(', ')})`);
  await g.page.wait(300);
  await g.shot('52-super-card');
  check(await g.ev('return app.views[0].pickIndex') === 0, 'and it is the card lit');
  await g.key('Enter');
  check(await g.ev('return app.game.players[0].super.unlocked'), 'Enter takes it');
  check(await g.until('return app.game.phase === "fight" && app.game.round === 4', 3000), 'and round 4 starts');
  check(await g.ev('return !!app.hud.layout(app.views[0], app.game).super'), 'with the super\'s badge beside the action');
  await checkCards(g, 'with the badge');
  await g.ev('app.game.players[0].super.cooldown = 0;');
  // Nobody of ours is out yet, so Moonrise would mend nobody: R is refused, and it is not spent.
  check(!(await g.ev('return app.game.units.some((u) => u.owner === 0 && !u.dead)')), 'nobody of ours is out yet');
  await g.key('KeyR');
  const nobody = UI_WORDS.superNobody(FACTIONS.elves.super.name);
  check(await g.ev(`const q = app.game.players[0]; return q.stats.supers === 0 && q.super.cooldown === 0 && app.views[0].toasts.some((t) => t.text === ${JSON.stringify(nobody)})`), `so R is refused, not spent ("${nobody}")`);
  // One Archer out of the gate, and there is somebody for it.
  await g.ev(`const G = app.game, k = G.buildingById(G.players[0].keep); G.command(0, { type: 'recruit', party: 0, unit: 'archer' }); G.command(0, { type: 'order', party: 0, x: k.x, y: k.y - 250 });`);
  check(await g.until('return app.game.units.some((u) => u.owner === 0 && !u.dead)', 4000), 'one of ours steps out');
  await g.key('KeyR');
  check(await g.ev('const q = app.game.players[0]; return q.stats.supers === 1 && q.super.cooldown > 30'), 'R sets off Moonrise');
  await g.page.wait(500);
  await g.shot('53-super-moonrise');
  await checkLooks(g, 'Moonrise');
  return g;
});

// ---- a couch with only gamepads, and the browser's own rule about sound ----------------------------

await section('couch', async (open) => {
  // Chrome lets sound start only after a key press, a click, or a tap. A gamepad button does not count.
  const g = await open('/index.html', { pads: 1, ids: ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'], autoplay: false, gesture: false });
  await g.until('return window.app && app.frames > 20');
  await g.pad(0, 'right');
  await g.pad(0, 'left');
  const named = await g.ev('return [...document.querySelectorAll(".lobby .hintbar kbd")].map((k) => k.textContent).join(" ")');
  check(/^Cross /.test(named) && !/\bA\b/.test(named), `the title page names a PlayStation pad's buttons (${named})`);
  check(await g.ev('return app.state === "title" && app.soundWaiting === true'), 'gamepad presses alone leave the band waiting');
  const note = await g.ev(`return import('./src/words.js').then((w) => { const line = w.LOBBY && w.LOBBY.bandAsleep; return { line: line || '', shown: !!line && document.querySelector('.lobby').textContent.includes(line) }; })`);
  check(note.shown, `and the title page says what lets the band in ("${note.line}")`);
  await g.shot('70-couch-waiting');
  await g.key('KeyM');
  check(await g.until('return app.soundWaiting === false', 3000), 'one key press lets the band in');
  return g;
});

// ---- the three newest factions, each picked on the title page ----------------------------------------

// What each one's action and super leave behind, for the rules to show. me is the player.
const NEWEST = {
  nutria: {
    action: (me) => `return app.game.units.filter((u) => u.owner === ${me} && u.type === 'nutria' && u.wild && !u.dead).length >= ${FACTIONS.nutria.action.count}`,
    actionSays: `and ${FACTIONS.nutria.action.count} wild nutria pop up`,
    super: (me) => `return app.game.players[${me}].super.active > 0`,
    superSays: 'and it is on',
  },
  werewolves: {
    action: (me) => `return app.game.players[${me}].action.cooldown > 30`,
    actionSays: 'and it starts to come back',
    super: (me) => `return app.game.players[${me}].super.active > 0 && app.renderer.stats.night > 0.5`,
    superSays: 'and night falls over the window',
  },
  mythical: {
    action: (me) => `return app.game.areas.some((a) => a.kind === 'rainbow' && a.owner === ${me})`,
    actionSays: 'and a rainbow lands',
    super: (me) => `return app.game.areas.some((a) => a.kind === 'dragon' && a.owner === ${me}) && app.renderer.stats.flights > 0`,
    superSays: 'and Mom flies',
  },
};

// Somewhere for Call Mom to fly over: a point between home and the nearest enemy she can reach,
// close enough that her way runs on past it. Null while nobody is in reach.
const momAim = (g, me) => g.ev(`const G = app.game, p = G.players[${me}], home = G.buildingById(p.home);
  const s = ${JSON.stringify(FACTIONS.mythical.super)};
  let best = null;
  for (const t of [...G.units, ...G.buildings]) {
    if (!t || t.dead || t.team === p.team) continue;
    const d = Math.hypot(t.x - home.x, t.y - home.y);
    if (d < 1 || d - (t.radius || 0) - s.reach > s.length) continue;
    if (!best || d < best.d) best = { d, x: t.x, y: t.y };
  }
  if (!best) return null;
  const at = Math.max(200, best.d - 300);
  return { x: home.x + (best.x - home.x) / best.d * at, y: home.y + (best.y - home.y) / best.d * at };`);

for (const [k, faction] of ['nutria', 'werewolves', 'mythical'].entries()) {
  const F = FACTIONS[faction], want = NEWEST[faction];
  await section('newest', async (open) => {
    const g = await open('/index.html?mute=1');
    await g.until('return window.app && app.frames > 20 && app.state === "title"');
    await g.key('Enter');
    await g.key('Space');
    const seat = () => g.ev('const s = app.lobby.state().seats.find((s) => s.device === "kbm"); return s ? s.faction : null');
    check(!!(await seat()), 'Enter and Space sit the keyboard down');
    for (let i = 0; i < FACTION_ORDER.length && (await seat()) !== faction; i++) await g.key('ArrowRight');
    check(await seat() === faction, `the right arrow turns its seat to the ${F.name}`);
    await g.page.wait(300);
    await g.shot(`8${k}-${faction}-seat`);
    await checkShown(g, '.lobby', null, 'the seats page');
    await g.key('Space');
    check(await g.until('return app.state === "play"', 7000), 'Space readies up, and the count ends in a game');
    const me = await g.ev('return app.controllers.length === 1 ? app.controllers[0].view.player : null');
    check(me !== null && await g.ev(`return app.game.players[${me}].faction`) === faction, `the keyboard plays as the ${F.name}`);
    await checkCards(g, `the ${F.name}' cards`);
    // A common soldier, recruited into party B and marched.
    const conscript = F.units.conscript.name;
    check(await stepTo(g, 0, 'conscript', () => g.key('KeyE')), `E steps to the ${conscript}`);
    await g.key('Digit1');
    check(await g.ev(`return app.game.players[${me}].parties[0].reserve.join(" ")`) === 'conscript', `1 puts a ${conscript} in party B`);
    await g.key('Backspace');
    await g.key('Digit1');
    await g.key('Digit1');
    check(await g.ev(`return app.game.players[${me}].parties[0].state`) === 'marching', 'and 1 twice marches it');
    check(await g.until(`return app.game.units.some((u) => u.owner === ${me} && u.party === 0 && u.type === 'conscript' && !u.dead)`, 4000), `and the ${conscript} walks out`);
    // The action, on Space, at the cursor.
    const keep = await g.ev(`const b = app.game.buildingById(app.game.players[${me}].keep); return { x: b.x, y: b.y };`);
    await g.ev(`app.controllers[0].jumpTo(${keep.x + 120}, ${keep.y - 160});`);
    await g.frames(3);
    let p = await g.screenOf(0, keep.x + 120, keep.y - 160);
    await g.move(p.x, p.y);
    await g.ev(`app.game.players[${me}].action.cooldown = 0;`);
    await g.key('Space');
    check(await g.ev(`return app.game.players[${me}].stats.actions`) === 1, `Space uses ${F.action.name}`);
    check(await g.until(want.action(me), 2000), want.actionSays);
    await g.page.wait(600);
    await g.shot(`8${k}-${faction}-action`);
    await checkLooks(g, F.action.name);
    // The super, on R. Its card is given by hand: this game started on the title page.
    await g.ev(`app.game.unlock(${me}, 'super');`);
    if (F.super.beyond > 0) {
      // Mom wants enemies under her way, and no keep is near enough at the start. Play on till the
      // bots march some near (in round 2 or so), taking the first card between rounds.
      const t0 = await g.ev('return app.game.time');
      let aim = await momAim(g, me);
      for (let i = 0; i < 50 && !aim; i++) {
        await g.ev('if (app.game.phase === "intermission") app.game.skipTo("fight"); app.advance(10);');
        aim = await momAim(g, me);
      }
      await g.ev('if (app.game.phase === "intermission") app.game.skipTo("fight");');
      check(!!aim, `some enemies come near enough for Mom (${Math.round(await g.ev('return app.game.time') - t0)} s on)`);
      if (aim) {
        await g.ev(`app.controllers[0].jumpTo(${aim.x}, ${aim.y});`);
        await g.frames(3);
        p = await g.screenOf(0, aim.x, aim.y);
        await g.move(p.x, p.y);
      }
    }
    await g.ev(`app.game.players[${me}].super.cooldown = 0;`);
    await g.key('KeyR');
    check(await g.ev(`const q = app.game.players[${me}]; return q.stats.supers === 1 && q.super.cooldown > 30`), `R sets off ${F.super.name}, and it starts to come back`);
    check(await g.until(want.super(me), 3000), want.superSays);
    await g.page.wait(900);
    await g.shot(`8${k}-${faction}-super`);
    await checkLooks(g, F.super.name);
    return g;
  }, `newest: ${faction}`);
}

// ---- the world: dungeons, the land, and the two newest maps ---------------------------------------

// Plays ahead in steps until js is true, taking the first cards if a round ends on the way. Gives up
// after most seconds of game time.
async function playUntil(g, js, most = 90, step = 0.5) {
  for (let t = 0; t < most; t += step) {
    if (await g.ev(js)) return true;
    await g.ev(`if (app.game.phase === "intermission") app.game.skipTo("fight"); app.advance(${step});`);
  }
  return g.ev(js);
}

// A dungeon as the rules have it, and how many of a party are on the map, in there, and in all.
const doorOf = (g, i) => g.ev(`const d = app.game.dungeons[${i}]; return { name: d.name, x: d.x, y: d.y, state: d.state, owner: d.owner, inside: d.inside.length, hp: d.hp, maxHp: d.maxHp, cleared: d.cleared };`);
const partyOf = (g, pid, q) => g.ev(`const p = app.game.players[${pid}], q = p.parties[${q}];
  return { state: q.state, count: q.count, order: q.order, out: app.game.units.filter((u) => u.owner === ${pid} && u.party === ${q} && !u.dead).length };`);

await section('dungeon', async (open) => {
  // The keyboard (Men) and a gamepad (Orcs) each send party B into the door on their side.
  const g = await open('/index.html?play=meadow&humans=2&rich=1&mute=1&factions=men,orcs,elves,dwarves&seed=3', { pads: 1 });
  await g.until('return window.app && app.frames > 10');
  check(await g.ev('return app.game.dungeons.length') === MAPS.meadow.dungeons.length, `${MAPS.meadow.name} has its ${MAPS.meadow.dungeons.length} dungeons`);
  check(await stepTo(g, 0, 'conscript', () => g.key('KeyE')), 'E steps to the Militia');
  for (let i = 0; i < 8; i++) await g.key('Digit1');
  await g.key('Backspace');
  check(await stepTo(g, 1, 'conscript', () => g.pad(0, 'rb')), 'RB steps to the Grunt');
  for (let i = 0; i < 8; i++) await g.pad(0, 'b');
  await g.pad(0, 'lt');
  const counts = await g.ev('return [0, 1].map((p) => app.game.players[p].parties[0].reserve.length)');
  check(counts[0] === 8 && counts[1] === 8, `eight in each party B (${counts.join(' and ')})`);
  // The keyboard: the mouse on the door, with nothing in hand, and a click.
  const door0 = await doorOf(g, 0), door1 = await doorOf(g, 1);
  await g.ev(`app.controllers[0].jumpTo(${door0.x}, ${door0.y + 100});`);
  await g.frames(3);
  let p = await g.screenOf(0, door0.x, door0.y);
  await g.move(p.x, p.y);
  check(await g.ev('const m = app.views[0].rtWill; return app.views[0].hoverDungeon === 0 && !!m && m.kind === "dungeon" && m.state === "open"'), `the mouse on ${door0.name}: RT would send the party in`);
  await g.page.wait(300);
  await g.shot('90-dungeon-aim-keys');
  await g.click(p.x, p.y);
  check((await partyOf(g, 0, 0)).order?.dungeon === 0, 'a click sends party B into it');
  // The gamepad: the right stick steers onto the other door, and RT.
  await g.ev(`app.controllers[1].jumpTo(${door1.x}, ${door1.y + 100});`);
  await g.frames(3);
  check(await g.steer(0, 1, door1.x, door1.y, 'return app.views[1].hoverDungeon === 1 && !app.views[1].hoverHud'), `the right stick steers onto ${door1.name}`);
  await g.page.wait(300);
  await g.shot('90-dungeon-aim-pad');
  await g.pad(0, 'rt');
  check((await partyOf(g, 1, 0)).order?.dungeon === 1, 'RT sends party B into it');
  // They walk there, and go in: off the map, and the door is busy.
  const inside = (pid, i) => `const d = app.game.dungeons[${i}]; return d.state === 'busy' && d.owner === ${pid} && d.inside.length > 0
    && !app.game.units.some((u) => u.owner === ${pid} && u.party === 0 && !u.dead)`;
  check(await playUntil(g, `return (() => { ${inside(0, 0)} })() && (() => { ${inside(1, 1)} })()`, 60), 'both parties walk to their doors and go in');
  for (const [pid, i] of [[0, 0], [1, 1]]) {
    const q = await partyOf(g, pid, 0), d = await doorOf(g, i);
    check(q.state === 'delving' && q.out === 0 && d.inside === q.count, `player ${pid + 1}'s party is off the map, all ${d.inside} in ${d.name}, and delving`);
  }
  const hp0 = (await doorOf(g, 0)).hp;
  await g.ev('app.advance(2)');
  const hp1 = (await doorOf(g, 0)).hp;
  check(hp1 < hp0, `they fight the monster (${Math.round(hp0)}, then ${Math.round(hp1)})`);
  await g.ev(`app.controllers[0].jumpTo(${door0.x}, ${door0.y + 60});`);
  await g.page.wait(400);
  await g.shot('91-dungeon-busy');
  // They win, and come out with loot, and a toast says what.
  check(await playUntil(g, 'return app.game.dungeons.every((d) => d.cleared > 0 && d.state === "shut")', 60), 'both monsters are beaten, and both doors shut to restock');
  for (const [pid, i] of [[0, 0], [1, 1]]) {
    const q = await partyOf(g, pid, 0), d = await doorOf(g, i);
    check(q.out > 0 && q.state !== 'delving' && await g.ev(`return app.game.players[${pid}].stats.dungeons`) === 1, `player ${pid + 1}'s party steps back out (${q.out} of them), and the win is counted`);
    const said = await g.ev(`return app.views[${pid}].toasts.map((t) => t.text).filter((t) => / found /.test(t)).join(' ')`);
    check(!!said, `and a toast in window ${pid + 1} says what they found (${said || 'nothing'})`);
    check(Math.hypot(...await g.ev(`const us = app.game.units.filter((u) => u.owner === ${pid} && u.party === 0 && !u.dead); return [us.reduce((s, u) => s + u.x, 0) / us.length - ${d.x}, us.reduce((s, u) => s + u.y, 0) / us.length - ${d.y}];`)) < 250, 'by the door');
  }
  await g.page.wait(500);
  await g.shot('92-dungeon-loot');
  await checkLooks(g, 'after the dungeons');
  return g;
});

// Each map's own trick: when it comes, what it puts down, and how far into it to look.
const LAND = {
  fireballs: { area: 'fireball', look: RULES.effects.fireballs.warn - 0.6 },
  geese: { area: 'geese', look: 2, critters: true },
  sandstorm: { area: 'sandstorm', look: 3 },
  snowballs: { area: 'snowball', look: RULES.effects.snowballs.flight - 0.6 },
  fog: { area: null, look: 3 },
  stampede: { area: 'stampede', look: RULES.effects.stampede.warn + 0.8, critters: true },
};

for (const map of MAP_ORDER) {
  const M = MAPS[map], kind = M.effect, E = RULES.effects[kind], L = LAND[kind];
  await section('land', async (open) => {
    const g = await open(`/index.html?play=${map}&humans=1&mute=1&seed=7&t=${E.first - 4}`);
    await g.until('return window.app && app.frames > 10');
    const come = L.area ? `return app.game.areas.some((a) => a.kind === ${JSON.stringify(L.area)})` : 'return app.game.fog > 0';
    check(await g.ev('return app.game.effect && app.game.effect.kind') === kind && !(await g.ev(come)), `${M.name} has ${kind}, and none before ${E.first} s`);
    const came = await playUntil(g, come, 8, 0.25);
    const at = await g.ev('return app.game.time');
    // The rules' own slack (effects.js): steps that add up to `first` can fall a hair short of it.
    check(came && at >= E.first - 1e-6, `they come at ${at.toFixed(1)} s`);
    check(await g.until(`return app.views[0].toasts.some((t) => t.text === ${JSON.stringify(HAZARDS[kind].first)})`, 1500), `and a toast says what to do ("${HAZARDS[kind].first}")`);
    // And where: R3 goes to see it, and the minimap blinks there. The fog is everywhere.
    if (kind !== 'fog') check(await g.ev('return app.views[0].alerts.some((a) => a.kind === "hazard")'), 'and it is trouble R3 goes to see');
    // A little way into it, and the window on it: on the pigs' heads, as they run.
    await g.ev(`app.advance(${L.look})`);
    if (L.area) {
      const a = await g.ev(`const a = app.game.areas.find((a) => a.kind === ${JSON.stringify(L.area)}); return a ? { x: a.x, y: a.y } : null;`);
      if (a) await g.ev(`app.controllers[0].jumpTo(${a.x}, ${a.y});`);
    }
    await g.page.wait(kind === 'fog' ? 1300 : 250);
    const st = await g.ev('const s = app.renderer.stats; return { critters: s.critters, fog: s.fog, still: app.game.areas.filter((a) => a.owner === null).map((a) => a.kind).join(",") }');
    if (L.critters) check(st.critters > 0, `and the screen draws them (${st.critters})`);
    if (kind === 'fog') check(st.fog > 0.9 && await g.ev('return app.game.fog > 0'), `and the fog is thick on screen (${st.fog.toFixed(2)})`);
    else check(L.area && st.still.includes(L.area), `still going ${L.look} s on (${st.still || 'nothing'})`);
    await g.shot(`93-land-${map}`);
    await checkLooks(g, `${kind} on ${M.name}`);
    return g;
  }, `land: ${map}`);
}

await section('castle', async (open) => {
  // Sound on: the castle has its own song.
  const g = await open('/index.html?play=castle&humans=1&seed=5&difficulty=normal');
  await g.until('return window.app && app.frames > 10');
  const home = await homeZone(g, 0);
  const wall = await wallOf(g, home.zone);
  check(!!wall && wall.owner === 0 && wall.built >= 1 && wall.ok && wall.gates === home.gates && wall.all === 1,
    `${MAPS.castle.name}: the castle starts walled, with a gate on each road in (${wall ? `${wall.gates} gates of ${home.gates}` : 'no wall'})`);
  const fields = await g.ev('return app.game.zones.filter((z) => z.home === null || z.home === undefined).map((z) => z.owner)');
  check(fields.length > 0 && fields.every((o) => o === 1), `the camp starts with the flank fields (${fields.join(', ')})`);
  await g.page.wait(400);
  await g.shot('94-castle-walled');
  await checkLooks(g, 'the castle');
  await g.key('KeyH');   // the browser lets the band in after a key press
  await checkBand(g, 'castle', 'on the castle');
  await g.ev('app.advance(90)');
  check(await g.ev('return app.state === "play" && app.game.time >= 90 && app.game.phase === "fight"'), 'it plays a minute and a half');
  await g.ev(`app.controllers[0].jumpTo(${home.x}, ${home.y - 500});`);
  await g.page.wait(500);
  await g.shot('94-castle-play');
  await checkLooks(g, 'the castle, later');
  return g;
});

await section('piggy', async (open) => {
  // Sound on: the piggy has its own song too.
  const g = await open('/index.html?play=piggy&humans=3&seed=4&t=30', { pads: 2 });
  await g.until('return window.app && app.frames > 10');
  check(await g.ev('return app.views.length === 3 && app.views.every((v, i) => v.player === i)'), `${MAPS.piggy.name}: three windows for three people`);
  check(await g.ev('return app.views.every((v) => { const k = app.game.buildingById(app.game.players[v.player].keep); return Math.hypot(v.cam.x - k.x, v.cam.y - k.y) < 500; })'), 'each window starts at its own keep');
  const ov = await g.ev('return app.match.overview');
  check(!!ov && ov.w > 300 && ov.h > 200, `the spare quarter shows the whole map (${ov ? `${ov.x},${ov.y} ${ov.w}x${ov.h}` : 'none'})`);
  await checkCards(g, 'three windows at 1600 x 900');
  await g.page.wait(300);
  await g.shot('95-piggy-three');
  await checkLooks(g, 'three windows on the piggy');
  await g.key('KeyH');   // the browser lets the band in after a key press
  await checkBand(g, 'piggy', 'on the piggy');
  return g;
});

// ---- bots on their own, to the end, on every map ---------------------------------------------------

if (!ONLY.length || ONLY.includes('demos')) {
  console.log(`\n-- demos (${AT_ONCE} at once; this takes a minute or two)`);
  // Every map, and then the three newest factions each for themselves on Three Cold Corners.
  const maps = [...MAP_ORDER.map((map) => ({ map, name: map, factions: [] })),
    { map: 'snow', name: 'snow-newest', factions: ['nutria', 'werewolves', 'mythical'] }];
  // A few at a time: each worker takes the next map until none are left.
  const results = [];
  let nextMap = 0;
  const demo = async ({ map: id, name: map, factions }, k) => {
    const lines = [];
    const note = (ok, what) => lines.push([ok, what]);
    let g = null;
    try {
      const asked = factions.length ? `&factions=${factions.join(',')}` : '';
      g = await openGame(`/index.html?demo=${id}${asked}&speed=${SPEED}&mute=1&difficulty=normal&seed=${11 + k}`, { width: 960, height: 540 });
      if (factions.length) {
        await g.until('return window.app && !!app.game');
        const seated = await g.ev('return app.game.players.map((p) => p.faction)');
        note(factions.every((f) => seated.includes(f)), `${map}: the bots play as ${seated.join(', ')}`);
      }
      const started = Date.now();
      const done = await g.until('return app.state === "ending"', 420000);
      const end = await g.ev('const g = app.game; return { outcome: g.outcome, round: g.round, time: g.time, winners: g.players.filter((p) => p.team === g.winner).map((p) => p.faction) }');
      note(done, `${map}: reached the ending in ${((Date.now() - started) / 1000).toFixed(0)} s. ${end.outcome ? end.outcome.kind : 'no outcome'}, ` +
        `team ${end.outcome ? end.outcome.team : '-'} (${end.winners.join(', ') || 'nobody'}), round ${end.round}, ${(end.time / 60).toFixed(1)} minutes of fighting`);
      await g.page.wait(400);
      await g.shot(`6${k}-demo-${map}-ending`);
      const why = await shownWhy(g, '.overlay', '.card');
      note(!why, `${map}: the ending card is on screen${why ? ` (${why})` : ''}`);
      const fit = await g.ev('const c = document.querySelector(".overlay .card"); return { s: c.scrollHeight, c: c.clientHeight }');
      note(fit.s <= fit.c + 1, `${map}: the ending card fits a 960 x 540 window with no scrolling (${fit.s} of ${fit.c} px)`);
      const seed = await g.ev('return app.config.seed');
      await g.page.wait(900);   // the ending ignores buttons for a moment
      await g.key('Enter');
      const again = await g.until(`return app.state === "play" && app.config.seed !== ${seed} && app.game.phase !== "over"`, 3000);
      note(again, `${map}: play again starts a new game with the same seats`);
      await g.page.wait(500);
      await g.shot(`6${k}-demo-${map}-again`);
      const seen = await looks(g, { hud: false });
      note(!seen.problems.length, `${map}: the new game shows on screen (${seen.problems.join('; ') || seen.seen})`);
    } catch (err) {
      note(false, `${map}: ${String(err && err.message || err).split('\n')[0]}`);
    }
    if (g) {
      note(g.page.errors.length === 0, `${map}: no page errors${g.page.errors.length ? `:\n     ${g.page.errors.slice(0, 8).join('\n     ')}` : ''}`);
      await g.page.close();
    }
    return lines;
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, maps.length) }, async () => {
    while (nextMap < maps.length) { const k = nextMap++; results[k] = await demo(maps[k], k); }
  }));
  for (const lines of results) for (const [ok, what] of lines) check(ok, what);
}

console.log(`\n${passed} passed, ${failed} failed. Screenshots are in ${OUT}`);
process.exit(failed ? 1 : 0);
