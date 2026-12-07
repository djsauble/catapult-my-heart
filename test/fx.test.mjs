// Tests for the effects, the minimap, and the renderer, done with no screen. Run with:
//   node --test test/fx.test.mjs
// A bots-only game is played on every real map. Every event goes to fx.js, and now and then the
// renderer, the effects, and the minimap draw into a pretend canvas that writes down anything a
// real canvas would choke on: a throw, a NaN, or an Infinity. It also notes the size of every word
// drawn on the world, so words stay big enough to read from the couch.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const MAP_IDS = ['meadow', 'desert', 'snow', 'volcano'];
const DT = 1 / 30;

// A pretend 2D context. Every method is fine, but a number that is not finite is written down,
// and so is the font of every word drawn.
function pretendCanvas() {
  const bad = [];
  const fonts = [];
  const own = {
    font: '10px serif',
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    measureText: (t) => ({ width: String(t).length * 7 }),
    fillText(text, ...args) {
      for (const v of args) if (typeof v === 'number' && !Number.isFinite(v)) bad.push(`fillText(${text}) at ${v}`);
      const m = /(\d+(?:\.\d+)?)px/.exec(own.font);
      fonts.push({ text: String(text), px: m ? Number(m[1]) : NaN });
    },
  };
  const ctx = new Proxy(own, {
    get(o, k) {
      if (k in o) return o[k];
      return (...args) => { for (const v of args) if (typeof v === 'number' && !Number.isFinite(v)) { bad.push(`${String(k)}(${args.join(', ')})`); break; } };
    },
    set(o, k, v) {
      if (typeof v === 'number' && !Number.isFinite(v)) bad.push(`${String(k)} = ${v}`);
      o[k] = v;
      return true;
    },
  });
  return { ctx, bad, fonts };
}

async function load() {
  const [fx, minimap, renderer, maps, game, bots, config] = await Promise.all([
    import('../src/gfx/fx.js'), import('../src/gfx/minimap.js'), import('../src/gfx/renderer.js'),
    import('../src/sim/maps.js'), import('../src/sim/game.js'), import('../src/sim/bots.js'), import('../src/sim/config.js'),
  ]);
  return {
    ...fx, ...minimap, ...renderer, MAPS: maps.MAPS, createGame: game.createGame, createBots: bots.createBots, FACTION_ORDER: config.FACTION_ORDER,
    spawnUnit: game.spawnUnit, raze: game.raze,
  };
}

function botsGame(L, id, rounds = 3) {
  const map = L.MAPS[id];
  const g = L.createGame({
    map, seed: 11,
    players: map.slots.map((s, i) => ({ slot: i, faction: L.FACTION_ORDER[(i + 1) % L.FACTION_ORDER.length], kind: 'bot' })),
    options: { rounds, roundTime: 120, pickTime: 1 },
  });
  for (const p of g.players) { g.unlock(p.id, 'all'); g.grant(p.id, 2000); }
  return { g, bots: L.createBots(g) };
}

test('fx.js, minimap.js, and renderer.js import in Node, with nothing drawn', async () => {
  const L = await load();
  assert.equal(typeof L.createFx, 'function');
  assert.equal(typeof L.createMinimap, 'function');
  assert.equal(typeof L.createRenderer, 'function');
  const fx = L.createFx({ seed: 3, theme: 'snow' });
  fx.add([{ type: 'boom', x: 10, y: 10, r: 60, kind: 'meteor' }, { type: 'nonsense' }, null], null);
  fx.step(0.1, null);
  assert.ok(fx.count > 0, 'a meteor makes a mess');
  const r = L.createRenderer(null);
  assert.equal(typeof r.drawWorld, 'function');
  r.drawWorld({ rect: { x: 0, y: 0, w: 100, h: 100 } }, null);   // no canvas: quietly nothing
  const lv = L.layoutViews(3, 1280, 720);
  assert.equal(lv.rects.length, 3);
  assert.ok(lv.overview);
});

for (const id of MAP_IDS) {
  test(`${id}: a bots-only game, every event through fx and the renderer, with no throw and no NaN`, async () => {
    const L = await load();
    const { g, bots } = botsGame(L, id);
    const pc = pretendCanvas();
    const canvas = { width: 1280, height: 720, getContext: () => pc.ctx, getBoundingClientRect: () => ({ width: 1280, height: 720 }) };
    const renderer = L.createRenderer(canvas);
    renderer.setGame(g, { seed: 11, warm: false });
    // The ground and the props need a real canvas to paint on. In Node they are skipped, and the
    // renderer's note about it is kept off the console.
    renderer.skip.add('ground');
    const warn = console.warn;
    console.warn = (...args) => { if (!(args[0] === '[renderer]' && /^prop /.test(String(args[1])))) warn(...args); };
    const fx = renderer.fx;
    const mini = L.createMinimap(renderer.terrain);
    const views = [
      { player: 0, rect: { x: 0, y: 0, w: 638, h: 358 }, cam: { x: 0, y: 0, zoom: 1 }, cursor: { sx: 0, sy: 0, x: 0, y: 0 }, flags: [], alerts: [], toasts: [], picker: null, party: null },
      { player: null, rect: { x: 642, y: 362, w: 638, h: 358 }, cam: { x: g.map.width / 2, y: g.map.height / 2, zoom: 0.6 }, flags: [], alerts: [] },
    ];
    const v = views[0];
    const thrown = [];
    let events = 0, frames = 0;
    for (let i = 0; i < 30 * 60 * 8 && g.phase !== 'over'; i++) {
      g.step(DT); bots.step(DT);
      const ev = g.takeEvents();
      events += ev.length;
      for (const e of ev) {
        if (e.type === 'alert' && e.player === 0) v.alerts.push({ x: e.x, y: e.y, t: 0, kind: e.kind });
        if (e.type === 'order' && e.player === 0) v.flags.push({ x: e.x, y: e.y, t: 0, party: e.party });
      }
      renderer.addEvents(ev);
      for (const list of [v.alerts, v.flags]) { for (const it of list) it.t += DT; while (list.length && list[0].t > 6) list.shift(); }
      if (i % 20) continue;
      // Look somewhere new each time: home, a crowd, somebody's keep, out in the woods.
      const units = g.units.filter((u) => !u.dead);
      const spot = [
        () => g.buildingById(g.players[0].keep),
        () => units[(i / 20) % Math.max(1, units.length) | 0],
        () => g.buildings[(i / 20) % Math.max(1, g.buildings.length) | 0],
        () => ({ x: 120, y: 120 }),
      ][(i / 20) % 4]();
      if (spot && Number.isFinite(spot.x)) { v.cam.x = spot.x; v.cam.y = spot.y - 60; v.cursor.x = spot.x; v.cursor.y = spot.y; }
      v.cam.zoom = [0.6, 0.8, 1][(i / 20) % 3];
      v.party = (i / 40) % 4 < 3 ? ((i / 40) % 4) | 0 : null;
      const routes = g.routesFor(0);
      v.picker = (i / 20) % 5 === 0 && routes.length ? { kind: 'party', party: 0, routes, index: (i / 100) % routes.length | 0 } : null;
      v.toasts = (i / 20) % 3 === 0 ? [{ text: 'Hello.', t: 0 }] : [];
      try {
        renderer.begin(i * DT, DT * 20);
        for (const w of views) renderer.drawWorld(w, g, views);
        renderer.drawOverview({ x: 642, y: 0, w: 638, h: 358 }, g, views);
        renderer.end();
        mini.draw(pc.ctx, { x: 500, y: 10, w: 120, h: 100 }, g, v, { views, time: i * DT });
        frames++;
      } catch (err) {
        thrown.push(err && err.stack ? err.stack.split('\n').slice(0, 3).join(' ') : String(err));
        if (thrown.length > 3) break;
      }
      assert.ok(Number.isFinite(fx.shake({ x: 0, y: 0, w: 5000, h: 5000 })), 'shake is a number');
    }
    // Let the ending's fireworks run, if it ended.
    for (let i = 0; i < 90; i++) {
      g.step(DT); renderer.addEvents(g.takeEvents());
      renderer.begin(i * DT, DT); renderer.drawWorld(v, g, views); renderer.end();
    }
    console.warn = warn;
    const problems = renderer.problems.filter((p) => !/^prop /.test(p));
    assert.ok(events > 500, `the game happened (${events} events)`);
    assert.ok(frames > 50, `the renderer drew (${frames} frames)`);
    assert.deepEqual(thrown, []);
    assert.deepEqual(problems, []);
    assert.deepEqual(pc.bad.slice(0, 10), [], `${pc.bad.length} numbers a canvas would choke on`);
    assert.ok(pc.fonts.length > 0, 'some words were drawn');
    const small = pc.fonts.filter((f) => !(f.px >= 11));
    assert.deepEqual(small.slice(0, 5), [], 'no word on the world under 11 px, even in a 640 x 360 window');
  });
}

// Bots build no walls and set off no supers, so the game above never shows them. Here one is
// staged: a six-seat map with one of each faction, every home walled, a crowd in the middle (with
// somebody standing just behind a wall, and frogs), one wall knocked down, the middle zone ready
// to wall, and every super set off. It is drawn in player 0's window with the Wall card in hand,
// over a zone it can wall and over one it cannot, and in a window that belongs to nobody.
test('walls, a breach, frogs, vines, lunch, and every super, drawn with the Wall card in hand', async () => {
  const L = await load();
  const map = L.MAPS.volcano;
  const g = L.createGame({
    map, seed: 5,
    players: map.slots.map((s, i) => ({ slot: i, faction: L.FACTION_ORDER[i % L.FACTION_ORDER.length], kind: 'bot' })),
    options: { rounds: 3, roundTime: 120, pickTime: 1 },
  });
  for (const p of g.players) { g.unlock(p.id, 'all'); g.grant(p.id, 5000); }
  const pc = pretendCanvas();
  const canvas = { width: 1280, height: 720, getContext: () => pc.ctx, getBoundingClientRect: () => ({ width: 1280, height: 720 }) };
  const renderer = L.createRenderer(canvas);
  renderer.setGame(g, { seed: 5, warm: false });
  renderer.skip.add('ground');
  const said = [];
  const warn = console.warn;
  console.warn = (...args) => { if (!(args[0] === '[renderer]' && /^prop /.test(String(args[1])))) said.push(args.map(String).join(' ')); };
  const homeOf = (id) => g.zones.findIndex((z) => z.home === id);
  const mid = g.zones.findIndex((z) => z.home === null);
  const seen = { breaches: 0, supers: 0, frogs: 0, pieces: 0 };
  const views = [
    { player: 0, rect: { x: 0, y: 0, w: 638, h: 358 }, cam: { x: 0, y: 0, zoom: 0.8 }, cursor: { sx: 0, sy: 0, x: 0, y: 0 }, flags: [], alerts: [], toasts: [], picker: null, party: null,
      armed: { kind: 'building', key: 'wall' }, hoverZone: null, hoverSpot: -1, hoverBuilding: null },
    { player: null, rect: { x: 642, y: 362, w: 638, h: 358 }, cam: { x: g.map.width / 2, y: g.map.height / 2, zoom: 0.36 }, flags: [], alerts: [] },
  ];
  const v = views[0];
  let frame = 0;
  // A frame looking at (x, y), with the cursor over zone hz.
  const draw = (x, y, hz) => {
    v.cam.x = x; v.cam.y = y; v.cursor.x = x; v.cursor.y = y; v.hoverZone = hz;
    renderer.begin(frame * DT, DT);
    for (const w of views) renderer.drawWorld(w, g, views);
    renderer.drawOverview({ x: 642, y: 0, w: 638, h: 358 }, g, views);
    renderer.end();
    renderer.minimap.draw(pc.ctx, { x: 500, y: 10, w: 120, h: 100 }, g, v, { views, time: frame * DT });
    const d = renderer.fx.debug();
    seen.breaches = Math.max(seen.breaches, d.breaches); seen.supers = Math.max(seen.supers, d.supers); seen.frogs = Math.max(seen.frogs, d.frogs);
    seen.pieces = Math.max(seen.pieces, renderer.stats.pieces);
    frame++;
  };
  const run = (seconds, at, hz) => {
    for (let t = 0; t < seconds; t += DT) {
      g.step(DT);
      renderer.addEvents(g.takeEvents());
      draw(at.x, at.y, hz);
    }
  };
  try {
    // Every home walled, and drawn going up.
    for (const p of g.players) assert.ok(g.command(p.id, { type: 'wall', zone: homeOf(p.id) }).ok, `player ${p.id} walls home`);
    const home0 = g.wallPlan(homeOf(0));
    run(4.5, home0, homeOf(0));
    assert.ok(g.walls.length === g.players.length && g.walls.every((w) => w.built >= 1), 'the walls are up');
    // A crowd in the middle, somebody just inside player 0's wall behind its south side, and frogs.
    const m = g.zones[mid];
    for (const p of g.players) for (let i = 0; i < 6; i++) {
      L.spawnUnit(g, p.id, ['conscript', 'mage', 'veteran'][i % 3], m.x + Math.cos(p.id + i) * 120, m.y + Math.sin(p.id * 2 + i) * 90);
    }
    const behind = L.spawnUnit(g, 0, 'conscript', home0.x, home0.y + home0.r - 18);
    assert.ok(behind, 'a unit behind the wall');
    let frogs = 0;
    for (const u of g.units) if (!u.dead && u.type === 'conscript' && frogs < 4) { u.status.frog = 2; frogs++; }
    // The middle is player 0's to wall: the ghost of a wall in lime. Player 0's walled home: red.
    g.zones[mid].owner = 0;
    assert.ok(g.canWall(0, mid).ok, 'player 0 could wall the middle');
    assert.equal(g.canWall(0, homeOf(0)).reason, 'walled');
    run(0.5, m, mid);
    run(0.3, home0, homeOf(0));
    // Every super, each where it does something.
    const enemyOf = (p) => g.players.find((q) => q.team !== p.team);
    for (const p of g.players) {
      const foe = enemyOf(p);
      const keep = g.buildingById(foe.keep);
      const at = p.super.id === 'gerald' || p.super.id === 'overgrowth' ? { x: keep.x + 40, y: keep.y + 40 } : { x: m.x, y: m.y };
      const res = g.command(p.id, { type: 'super', x: at.x, y: at.y });
      assert.ok(res.ok, `${p.super.id}: ${res.reason}`);
    }
    // And one wall comes down: player 3's, to player 0.
    const w3 = g.walls.find((w) => w.owner === 3);
    L.raze(g, g.buildingById(w3.gates[0]), 0);
    assert.ok(!g.walls.includes(w3), 'the wall fell');
    run(0.4, w3, null);
    assert.ok(g.players.some((p) => p.super.id === 'lunch' && p.super.active > 0), 'lunch is out');
    assert.ok(g.buildings.some((b) => !b.dead && b.wrapT > 0), 'a building is in vines');
    const vined = g.buildings.find((b) => !b.dead && b.wrapT > 0);
    run(0.6, vined, null);
    run(0.8, m, mid);
    run(0.4, home0, null);
  } finally {
    console.warn = warn;
  }
  const problems = renderer.problems.filter((p) => !/^prop /.test(p));
  assert.deepEqual(problems, [], 'every layer drew');
  assert.deepEqual(said.filter((s) => /\[fx\]|\[renderer\]/.test(s)), [], 'no event or picture complained');
  assert.deepEqual(pc.bad.slice(0, 10), [], `${pc.bad.length} numbers a canvas would choke on`);
  assert.ok(seen.breaches >= 1, 'a breach was shown');
  assert.ok(seen.supers >= 2, 'Moonrise and Static Shock were shown');
  assert.ok(seen.frogs >= 1, 'a frog was seen');
  assert.ok(seen.pieces > 20, `wall pieces were drawn (${seen.pieces})`);
  const small = pc.fonts.filter((f) => !(f.px >= 11));
  assert.deepEqual(small.slice(0, 5), [], 'no word on the world under 11 px');
});

test('words on the world are at least 13 px in a 960-wide window, and bubbles grow with the window', async () => {
  const L = await load();
  const fx = L.createFx({ seed: 1 });
  const unit = { id: 7, x: 500, y: 500, faction: 'men', type: 'conscript', dead: false };
  const game = { unitById: (id) => (id === 7 ? unit : null), players: [], units: [unit], zones: [] };
  fx.say(7, 'We brought our own pillows.', 5);
  fx.add([{ type: 'built', x: 500, y: 600, owner: 0 }, { type: 'bounty', x: 520, y: 600, amount: 50, player: 0 }], game);
  fx.step(0.5, game);
  const sizes = (w, h) => {
    const pc = pretendCanvas();
    const zoom = 0.6;
    fx.drawText(pc.ctx, game, { ox: w / 2 - 500 * zoom, oy: h / 2 - 500 * zoom, zoom, rect: { x: 0, y: 0, w, h }, k: 0.8 });
    return pc.fonts;
  };
  const small = sizes(640, 360), mid = sizes(960, 540), big = sizes(1920, 1080);
  assert.ok(small.length >= 2 && mid.length >= 2);
  for (const f of small) assert.ok(f.px >= 13, `"${f.text}" is ${f.px} px in a 640 x 360 window`);
  for (const f of mid) assert.ok(f.px >= 13, `"${f.text}" is ${f.px} px in a 960 x 540 window`);
  const bubble = (list) => list.find((f) => f.text.startsWith('We brought')).px;
  assert.ok(bubble(mid) >= 16, 'a bubble in a TV quarter is big enough to read from the couch');
  assert.ok(bubble(big) >= bubble(mid) && bubble(mid) >= bubble(small));
});

test('a speech bubble goes with its speaker when the speaker goes home', async () => {
  const L = await load();
  const fx = L.createFx({ seed: 1 });
  const unit = { id: 3, x: 100, y: 100, faction: 'orcs', type: 'conscript', dead: false };
  let here = true;
  const game = { unitById: (id) => (id === 3 && here ? unit : null) };
  // fx.step takes at most 0.1 s at a time, so time goes by in small steps.
  const wait = (s) => { for (let t = 0; t < s - 1e-9; t += 0.05) fx.step(0.05, game); };
  fx.say(3, 'Smash now?', 3);
  wait(0.5);
  assert.equal(fx.debug().bubbles, 1, 'still talking');
  here = false;
  wait(0.1);
  assert.equal(fx.debug().bubbles, 1, 'it fades with the poof');
  wait(0.3);
  assert.equal(fx.debug().bubbles, 0, 'and is gone well before its time is up');
});

test('the minimap shows the road being picked, and draws nothing a canvas would choke on', async () => {
  const L = await load();
  const { g } = botsGame(L, 'meadow');
  const mini = L.createMinimap({ map: g.map, theme: {}, thumbnail: () => null });
  const routes = g.routesFor(0);
  assert.ok(routes.length > 1);
  const strokes = (view) => {
    const pc = pretendCanvas();
    let n = 0;
    const counted = new Proxy(pc.ctx, { get(o, k) { if (k === 'stroke') return () => { n++; }; const v = o[k]; return typeof v === 'function' ? v.bind(o) : v; }, set(o, k, v) { o[k] = v; return true; } });
    mini.draw(counted, { x: 0, y: 0, w: 117, h: 90 }, g, view, { time: 1 });
    assert.deepEqual(pc.bad, []);
    return n;
  };
  const view = { player: 0, rect: { x: 0, y: 0, w: 640, h: 360 }, cam: { x: 500, y: 500, zoom: 1 }, alerts: [], picker: null };
  const without = strokes(view);
  view.picker = { kind: 'party', party: 1, routes, index: 1 };
  const withPicker = strokes(view);
  // Each road not chosen once, the chosen road twice (an outline and a line), and the target's ring twice.
  assert.equal(withPicker - without, routes.length - 1 + 2 + 2);
  assert.ok(mini.toWorld({ x: 0, y: 0, w: 117, h: 90 }, 58, 45), 'the middle of the little map is on the map');
});

test('safeArea keeps signs clear of the HUD, and takes what the HUD says it covers', async () => {
  const L = await load();
  const { g } = botsGame(L, 'meadow');
  for (const rect of [{ x: 0, y: 0, w: 958, h: 1080 }, { x: 642, y: 362, w: 638, h: 358 }, { x: 0, y: 0, w: 1920, h: 1080 }]) {
    for (const toasts of [[], [{ text: 'a' }, { text: 'b' }, { text: 'c' }]]) {
      const box = L.safeArea({ player: 0, toasts }, g, rect, { toasts: true });
      const steady = L.safeArea({ player: 0, toasts }, g, rect);
      assert.ok(steady.y0 <= box.y0, 'toasts only ever push the top down');
      assert.ok(box.x0 >= rect.x && box.x1 <= rect.x + rect.w && box.x1 - box.x0 >= 60, JSON.stringify({ rect, box }));
      assert.ok(box.y0 >= rect.y && box.y1 <= rect.y + rect.h && box.y1 - box.y0 >= 50, JSON.stringify({ rect, box }));
      assert.ok(box.y0 > rect.y + 30 && box.y1 < rect.y + rect.h - 40, 'the top bar and the bottom row are left out');
      if (!toasts.length) assert.ok(box.notch && box.notch.y > box.y0 && box.notch.x < box.x1, 'and the minimap, which hangs lower, is a notch in the top right');
    }
  }
  const told = L.safeArea({ safe: { top: 200, right: 20, bottom: 200, left: 30 } }, g, { x: 10, y: 20, w: 800, h: 600 });
  assert.deepEqual(told, { x0: 40, y0: 220, x1: 790, y1: 420, notch: null }, 'insets that reach under the minimap need no notch');
  // The HUD's own clear band (hud.layout().clear) works too.
  const band = L.safeArea({ clear: { x: 0, y: 50, w: 800, h: 400 } }, g, { x: 10, y: 20, w: 800, h: 600 });
  assert.deepEqual([band.x0, band.y0, band.x1, band.y1], [10, 70, 810, 470]);
  assert.ok(band.notch && band.notch.y > 70, 'with the minimap as a notch');
  // News hangs under the money box, inside that band: trouble steps below it, a refusal (shown in
  // the hint box) does not count, and an open picker hides the news.
  const news = [{ text: 'a', kind: 'news' }, { text: 'b', kind: 'news' }, { text: 'no', kind: 'no' }];
  const below = L.safeArea({ player: 0, clear: { x: 0, y: 50, w: 800, h: 400 }, toasts: news }, g, { x: 10, y: 20, w: 800, h: 600 }, { toasts: true });
  assert.ok(below.y0 > band.y0, `the column pushes the top down (${below.y0})`);
  const refusalOnly = L.safeArea({ player: 0, clear: { x: 0, y: 50, w: 800, h: 400 }, toasts: [news[2]] }, g, { x: 10, y: 20, w: 800, h: 600 }, { toasts: true });
  assert.equal(refusalOnly.y0, band.y0);
  const picking = L.safeArea({ player: 0, clear: { x: 0, y: 50, w: 800, h: 400 }, toasts: news, picker: {} }, g, { x: 10, y: 20, w: 800, h: 600 }, { toasts: true });
  assert.equal(picking.y0, band.y0);
});
