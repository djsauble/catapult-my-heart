// Tests for the effects, the minimap, and the renderer, done with no screen. Run with:
//   node --test test/fx.test.mjs
// A bots-only game is played on every real map. Every event goes to fx.js, and now and then the
// renderer, the effects, and the minimap draw into a pretend canvas that writes down anything a
// real canvas would choke on: a throw, a NaN, or an Infinity. It also notes the size of every word
// drawn on the world, so words stay big enough to read from the couch.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const MAP_IDS = ['meadow', 'desert', 'snow', 'volcano', 'castle', 'piggy'];
const DT = 1 / 30;
// Which faction sits in each seat of a map's bots-only game: seat i gets FACTION_ORDER[i + this].
// Across the first four maps every faction plays, and the three newest play on two maps each at
// least. The castle and the piggy take a shift of 1.
const SEAT_SHIFT = { meadow: 6, desert: 1, snow: 2, volcano: 4 };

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
    FACTIONS: config.FACTIONS, RULES: config.RULES, PROJECTILES: config.PROJECTILES, spawnUnit: game.spawnUnit, raze: game.raze, kill: game.kill, damage: game.damage, launch: game.launch,
  };
}

// The factions go round, map after map (MAP_IDS' order), so all nine play on one map or another.
function botsGame(L, id, rounds = 3) {
  const map = L.MAPS[id];
  const shift = SEAT_SHIFT[id] ?? 1;
  const g = L.createGame({
    map, seed: 11,
    players: map.slots.map((s, i) => ({ slot: i, faction: L.FACTION_ORDER[(i + shift) % L.FACTION_ORDER.length], kind: 'bot' })),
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

test('the bots-only games below seat every faction, the three newest on more than one map', async () => {
  const L = await load();
  const seen = new Map();   // faction -> the maps it plays on
  for (const id of MAP_IDS) {
    for (const p of botsGame(L, id).g.players) { if (!seen.has(p.faction)) seen.set(p.faction, new Set()); seen.get(p.faction).add(id); }
  }
  assert.deepEqual([...seen.keys()].sort(), [...L.FACTION_ORDER].sort());
  for (const f of ['nutria', 'werewolves', 'mythical']) assert.ok(seen.get(f).size >= 2, `${f} plays on ${[...seen.get(f)].join(', ')}`);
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

// Nor do bots line up the three newest factions' things to be looked at. Here they are staged on
// the six-seat map, the three newest against three older ones: each new shot in the air and each
// landing, a Nutria Hutch and its guards, a Mud Wallow with enemies in its mud, Mama Nutria and her
// pups, a Capybara, a Wrangler's net, a Wolf in Sheep's Clothing nobody has noticed (then found
// out), a Sphinx asking its riddle, a Phoenix coming back, Big Bad's puff, the three actions, and
// the three supers (Call Mom's way shown first, with her super in hand). Four windows (each newest
// faction's, and one that is nobody's) and the overview look at each thing in turn.
test('the three newest factions: their shots, marks, actions, supers, and special things, drawn', async () => {
  const L = await load();
  const map = L.MAPS.volcano;
  const order = ['nutria', 'werewolves', 'mythical', 'elves', 'dwarves', 'men'];
  const g = L.createGame({
    map, seed: 9,
    players: map.slots.map((s, i) => ({ slot: i, faction: order[i % order.length], kind: 'bot' })),
    options: { rounds: 3, roundTime: 200, pickTime: 1 },
  });
  for (const p of g.players) { g.unlock(p.id, 'all'); g.grant(p.id, 8000); }
  if (g.phase !== 'fight') g.skipTo('fight');
  const [nut, wolf, myth, elf, dwarf, man] = g.players;
  assert.deepEqual([nut, wolf, myth].map((p) => p.faction), ['nutria', 'werewolves', 'mythical']);
  const pc = pretendCanvas();
  const canvas = { width: 1280, height: 720, getContext: () => pc.ctx, getBoundingClientRect: () => ({ width: 1280, height: 720 }) };
  const renderer = L.createRenderer(canvas);
  renderer.setGame(g, { seed: 9, warm: false });
  renderer.skip.add('ground');
  const fx = renderer.fx;
  const said = [];
  const warn = console.warn;
  console.warn = (...args) => { if (!(args[0] === '[renderer]' && /^prop /.test(String(args[1])))) said.push(args.map(String).join(' ')); };

  // Staging. A special building, up at once on the free spot nearest the keep.
  const keepOf = (p) => g.buildingById(p.keep);
  const build = (p, kind) => {
    const k = keepOf(p);
    const spots = g.spots.filter((s) => g.canBuild(p.id, s.index)).sort((a, b) => Math.hypot(a.x - k.x, a.y - k.y) - Math.hypot(b.x - k.x, b.y - k.y));
    assert.ok(spots.length, `${p.faction} has a spot for its ${kind}`);
    const res = g.command(p.id, { type: 'build', kind, spot: spots[0].index });
    assert.ok(res.ok, `${p.faction} builds its ${kind}: ${res.reason}`);
    const b = g.buildings.find((x) => !x.dead && x.owner === p.id && x.kind === kind);
    b.built = 0.999; b.hp = b.maxHp * 0.999;
    return b;
  };
  const hutch = build(nut, 'special'), wallow = build(nut, 'special2'), sphinx = build(myth, 'special2');
  const nk = keepOf(nut), wk = keepOf(wolf), mk = keepOf(myth), ek = keepOf(elf);
  const mud = [], thinkers = [];
  for (let i = 0; i < 3; i++) mud.push(L.spawnUnit(g, elf.id, 'conscript', wallow.x + 70 + i * 24, wallow.y + 60));
  for (let i = 0; i < 3; i++) thinkers.push(L.spawnUnit(g, dwarf.id, 'conscript', sphinx.x + 70 + i * 24, sphinx.y + 60));
  const mama = L.spawnUnit(g, nut.id, 'mama', nk.x + 150, nk.y + 120);
  mama.litterT = 7.5;   // her first pup is nearly due
  L.spawnUnit(g, nut.id, 'capybara', nk.x + 200, nk.y + 150);
  L.spawnUnit(g, nut.id, 'wrangler', wallow.x - 30, wallow.y + 70);
  const sheep = L.spawnUnit(g, wolf.id, 'sheep', wk.x + 160, wk.y + 140);
  L.spawnUnit(g, wolf.id, 'alpha', wk.x + 210, wk.y + 160);
  const scared = [];
  for (let i = 0; i < 4; i++) scared.push(L.spawnUnit(g, man.id, 'conscript', wk.x + 320 + i * 22, wk.y + 40));
  const phoenix = L.spawnUnit(g, myth.id, 'phoenix', mk.x + 160, mk.y + 140);
  // Nutria at the elves' door, for The Big Chew to show on.
  for (let i = 0; i < 6; i++) L.spawnUnit(g, nut.id, 'conscript', ek.x + Math.cos(i) * (ek.radius + 16), ek.y + Math.sin(i) * (ek.radius + 16));
  assert.ok(sheep && sheep.hidden, 'a Wolf in Sheep\'s Clothing, unnoticed');

  const views = [
    { player: nut.id, rect: { x: 0, y: 0, w: 638, h: 358 }, cam: { x: 0, y: 0, zoom: 0.8 }, cursor: { sx: 0, sy: 0, x: 0, y: 0 }, flags: [], alerts: [], toasts: [], picker: null, party: null },
    { player: wolf.id, rect: { x: 642, y: 0, w: 638, h: 358 }, cam: { x: 0, y: 0, zoom: 1 }, cursor: { sx: 0, sy: 0, x: 0, y: 0 }, flags: [], alerts: [], toasts: [], picker: null, party: null },
    { player: myth.id, rect: { x: 0, y: 362, w: 638, h: 358 }, cam: { x: 0, y: 0, zoom: 0.6 }, cursor: { sx: 0, sy: 0, x: 0, y: 0 }, flags: [], alerts: [], toasts: [], picker: null, party: null,
      aiming: true, aimingSuper: true },
    { player: null, rect: { x: 642, y: 362, w: 638, h: 358 }, cam: { x: 0, y: 0, zoom: 0.5 }, flags: [], alerts: [] },
  ];
  // What each window looks at, in turn.
  const areaOf = (kind) => g.areas.find((a) => a.kind === kind) || null;
  const look = [
    () => hutch, () => wallow, () => sphinx, () => sheep, () => g.units.find((u) => !u.dead && u.type === 'phoenix'),
    () => g.units.find((u) => !u.dead && u.type === 'mama'), () => g.units.find((u) => !u.dead && u.type === 'capybara'),
    () => areaOf('swarm'), () => areaOf('rainbow'), () => areaOf('dragon'), () => scared[0], () => ek, () => mk,
  ];
  const seen = { night: 0, flights: 0, nets: 0, fear: 0, pups: 0, guards: 0, mud: 0, thinking: 0, reborn: 0, unmasked: false, areas: new Set() };
  let frame = 0;
  const draw = () => {
    views.forEach((v, j) => {
      const at = look[(frame + j * 4) % look.length]() || mk;
      v.cam.x = at.x; v.cam.y = at.y - 40;
      if (v.cursor) { v.cursor.x = at.x + 40; v.cursor.y = at.y + 30; }
    });
    renderer.begin(frame * DT, DT);
    for (const w of views) renderer.drawWorld(w, g, views);
    renderer.drawOverview({ x: 642, y: 362, w: 638, h: 358 }, g, views);
    renderer.end();
    renderer.minimap.draw(pc.ctx, { x: 500, y: 10, w: 120, h: 100 }, g, views[1], { views, time: frame * DT });
    const d = fx.debug(), s = renderer.stats;
    seen.night = Math.max(seen.night, s.night); seen.flights = Math.max(seen.flights, s.flights); seen.nets = Math.max(seen.nets, d.nets);
    for (const a of g.areas) seen.areas.add(a.kind);
    for (const u of g.units) {
      if (u.dead) continue;
      if (u.status.fear > 0) seen.fear++;
      if (u.type === 'pup') seen.pups++;
      if (u.reborn) seen.reborn++;
      if (u.status.slow > 0 && mud.includes(u)) seen.mud++;
      if (u.status.stun > 0 && thinkers.includes(u)) seen.thinking++;
    }
    seen.guards = Math.max(seen.guards, (hutch.guards || []).filter((p) => p.unit && !p.unit.dead).length);
    frame++;
  };
  const run = (seconds) => { for (let t = 0; t < seconds; t += DT) { g.step(DT); renderer.addEvents(g.takeEvents()); draw(); } };
  const ready = (p) => { p.action.cooldown = 0; p.super.cooldown = 0; };
  try {
    run(0.6);   // the buildings finish: guards come out, the Sphinx asks, the Wallow muddies
    // Each new shot in the air, Big Bad's puff, and each new kind of hit landing.
    ['mud', 'turnip', 'net', 'stick', 'puff', 'glitter'].forEach((kind, i) => {
      assert.ok(L.PROJECTILES[kind], `${kind} flies`);
      L.launch(g, { kind, owner: myth.id, team: 99, x: mk.x - 200 + i * 60, y: mk.y + 220, toX: mk.x - 60 + i * 60, toY: mk.y + 250, dmg: 0 });
    });
    const target = mud[0];
    renderer.addEvents([
      { type: 'boom', kind: 'puff', x: wk.x + 300, y: wk.y + 60, r: 55 },
      ...['mud', 'turnip', 'net', 'stick', 'puff', 'glitter', 'dragon'].map((kind) => ({ type: 'hit', kind, x: target.x, y: target.y, target: target.id, building: false, dmg: 1 })),
      { type: 'hit', kind: 'dragon', x: ek.x, y: ek.y, target: ek.id, building: true, dmg: 1 },
    ]);
    target.status.root = 1.5;   // what the net does, in the rules
    run(0.3);
    // A Phoenix beaten, and back.
    L.kill(g, phoenix, elf.id);
    // The actions: a swarm beside the mud, a howl at the men, a rainbow over the Mythical's own.
    for (const p of [nut, wolf, myth]) ready(p);
    assert.ok(g.command(nut.id, { type: 'action', x: wallow.x + 160, y: wallow.y + 160 }).ok, 'Nutria Swarm');
    assert.ok(g.command(wolf.id, { type: 'action', x: scared[1].x, y: scared[1].y }).ok, 'Howl');
    assert.ok(g.command(myth.id, { type: 'action', x: mk.x + 160, y: mk.y + 140 }).ok, 'Rainbow');
    run(1.2);
    // Mom's way, with her super in hand, is drawn above. Now the supers.
    assert.ok(g.command(nut.id, { type: 'super', x: ek.x, y: ek.y }).ok, 'The Big Chew');
    assert.ok(g.command(wolf.id, { type: 'super', x: wk.x, y: wk.y }).ok, 'Full Moon');
    assert.ok(g.command(myth.id, { type: 'super', x: ek.x, y: ek.y }).ok, 'Call Mom');
    run(2);
    // Somebody notices the sheep.
    L.damage(g, sheep, 1, { from: null, owner: elf.id, team: elf.team, kind: 'melee', via: 'blast', x: sheep.x, y: sheep.y });
    seen.unmasked = !sheep.hidden;
    run(3.5);   // Mom flies on and goes, the strip she scorched fades, and the moon is still up
  } finally {
    console.warn = warn;
  }
  const problems = renderer.problems.filter((p) => !/^prop /.test(p));
  assert.deepEqual(problems, [], 'every layer drew');
  assert.deepEqual(said.filter((s) => /\[fx\]|\[renderer\]/.test(s)), [], 'no event or picture complained');
  assert.deepEqual(pc.bad.slice(0, 10), [], `${pc.bad.length} numbers a canvas would choke on`);
  const small = pc.fonts.filter((f) => !(f.px >= 11));
  assert.deepEqual(small.slice(0, 5), [], 'no word on the world under 11 px');
  // And the staging staged what it meant to.
  for (const kind of ['swarm', 'rainbow', 'dragon']) assert.ok(seen.areas.has(kind), `a ${kind} area was drawn`);
  assert.ok(seen.night > 0.9, `Full Moon brought the night (${seen.night})`);
  assert.ok(seen.flights >= 1, 'Mom flew');
  assert.ok(seen.nets >= 1, 'a net was remembered');
  assert.ok(seen.fear > 0, 'the howled-at ran');
  assert.ok(seen.pups > 0, 'Mama Nutria had pups');
  assert.ok(seen.guards >= 4, `the Hutch kept its guards (${seen.guards})`);
  assert.ok(seen.mud > 0, 'enemies stuck in the mud');
  assert.ok(seen.thinking > 0, 'enemies stopped to think');
  assert.ok(seen.reborn > 0, 'the Phoenix came back');
  assert.ok(seen.unmasked, 'the sheep was found out');
});

// Bots go into no dungeons, and the land comes only now and then, so both are staged here, on every
// map. Each door in turn: a party sent in by the rules (busy), the monster beaten (loot, then shut),
// restocked (open), and left hurt; then every 'dungeon' event at every door, by hand. Then the map's
// own terrain effect made to come now, with a crowd from both sides moved into its way, drawn from
// its warning to its end and a little after (the geese fly off, the pigs run on). Three windows (a
// player's with its cursor on the door, another player's, and nobody's), the overview, and the
// minimap look at it all. Nothing may complain, and each thing must have been drawn.
const LAND_AREAS = ['fireball', 'geese', 'sandstorm', 'snowball', 'stampede'];
for (const id of MAP_IDS) {
  test(`${id}: its dungeon doors in every state, their loot, and its terrain effect, drawn`, async () => {
    const L = await load();
    const map = L.MAPS[id];
    const g = L.createGame({
      map, seed: 21,
      players: map.slots.map((s, i) => ({ slot: i, faction: L.FACTION_ORDER[(i + 3) % L.FACTION_ORDER.length], kind: 'bot' })),
      options: { rounds: 3, roundTime: 400, pickTime: 1 },
    });
    for (const p of g.players) { g.unlock(p.id, 'all'); g.grant(p.id, 5000); }
    if (g.phase !== 'fight') g.skipTo('fight');
    assert.ok(g.dungeons.length >= 1, `${id} has doors`);
    assert.ok(g.effect, `${id} has a terrain effect`);
    const pc = pretendCanvas();
    const canvas = { width: 1280, height: 720, getContext: () => pc.ctx, getBoundingClientRect: () => ({ width: 1280, height: 720 }) };
    const renderer = L.createRenderer(canvas);
    renderer.setGame(g, { seed: 21, warm: false });
    renderer.skip.add('ground');
    const said = [];
    const warn = console.warn;
    console.warn = (...args) => { if (!(args[0] === '[renderer]' && /^prop /.test(String(args[1])))) said.push(args.map(String).join(' ')); };
    const views = [
      { player: 0, rect: { x: 0, y: 0, w: 638, h: 358 }, cam: { x: 0, y: 0, zoom: 1 }, cursor: { sx: 0, sy: 0, x: 0, y: 0 }, flags: [], alerts: [], toasts: [], picker: null, party: 2 },
      { player: 1, rect: { x: 642, y: 0, w: 638, h: 358 }, cam: { x: 0, y: 0, zoom: 0.7 }, cursor: { sx: 0, sy: 0, x: 0, y: 0 }, flags: [], alerts: [], toasts: [], picker: null, party: null },
      { player: null, rect: { x: 0, y: 362, w: 638, h: 358 }, cam: { x: 0, y: 0, zoom: 0.45 }, flags: [], alerts: [] },
    ];
    const seen = { doors: 0, critters: 0, fog: 0, frozen: 0, states: new Set(), dungeon: new Set(), hazard: new Set(), areas: new Set(), loot: new Set() };
    let frame = 0, at = { x: 0, y: 0 };
    const draw = () => {
      for (const v of views) { v.cam.x = at.x; v.cam.y = at.y - 40; if (v.cursor) { v.cursor.x = at.x + 30; v.cursor.y = at.y + 30; } }
      renderer.begin(frame * DT, DT);
      for (const v of views) renderer.drawWorld(v, g, views);
      renderer.drawOverview({ x: 642, y: 362, w: 638, h: 358 }, g, views);
      renderer.end();
      renderer.minimap.draw(pc.ctx, { x: 500, y: 10, w: 120, h: 100 }, g, views[0], { views, time: frame * DT });
      const s = renderer.stats;
      seen.doors = Math.max(seen.doors, s.doors); seen.critters = Math.max(seen.critters, s.critters); seen.fog = Math.max(seen.fog, s.fog);
      seen.frozen = Math.max(seen.frozen, renderer.fx.debug().frozen);
      for (const d of g.dungeons) seen.states.add(d.state);
      for (const a of g.areas) seen.areas.add(a.kind);
      frame++;
    };
    const step = (n = 1) => {
      for (let i = 0; i < n; i++) {
        g.step(DT);
        const ev = g.takeEvents();
        for (const e of ev) {
          if (e.type === 'dungeon') { seen.dungeon.add(e.phase); if (e.loot) seen.loot.add(e.loot); }
          if (e.type === 'hazard') seen.hazard.add(`${e.kind} ${e.phase}`);
        }
        renderer.addEvents(ev);
      }
    };
    const run = (seconds, every = 1) => { for (let t = 0; t < seconds; t += DT * every) { step(every); draw(); } };
    try {
      const p0 = g.players[0], f = L.FACTIONS[p0.faction];
      const key = f.unitOrder.find((k) => f.units[k].buyable !== false && !f.units[k].traits.healer && f.units[k].range === 0 && f.units[k].dmg > 0);
      for (const d of g.dungeons) {
        at = d;
        // In they go, by the rules: busy.
        for (let k = 0; k < 4; k++) L.spawnUnit(g, 0, key, d.x + (k - 1.5) * 26, d.y + 60, { party: 2 });
        const res = g.command(0, { type: 'order', party: 2, x: d.x, y: d.y });
        assert.ok(res.ok, `an order into ${d.name}: ${res.reason}`);
        for (let t = 0; t < 4 && d.state !== 'busy'; t += DT) { step(); if (frame % 3 === 0) draw(); else frame++; }
        assert.equal(d.state, 'busy', `${d.name} is busy`);
        run(1);
        // Beaten: loot, and out they come, in armor if that was the loot; the door shuts.
        d.hp = 0.5;
        for (let t = 0; t < 2 && d.state !== 'shut'; t += DT) { step(); draw(); }
        assert.equal(d.state, 'shut', `${d.name} shut`);
        for (const u of g.units) if (!u.dead && u.owner === 0 && u.party === 2) u.armored = true;
        run(0.6);
        // Restocked, and open again; then left hurt by somebody who lost.
        d.shutLeft = 0.1;
        run(0.4);
        assert.equal(d.state, 'open', `${d.name} opened again`);
        d.hp = d.maxHp * 0.4;
        run(0.3);
        // Every 'dungeon' event there is, at this door, by hand.
        const base = { type: 'dungeon', dungeon: d.index, player: 0, x: d.x, y: d.y };
        renderer.addEvents([
          { ...base, phase: 'enter', unit: key, id: -1 }, { ...base, phase: 'snack', unit: key }, { ...base, phase: 'rise', unit: 'phoenix' },
          { ...base, phase: 'loot', loot: 'gold', amount: 280, upgrade: null }, { ...base, phase: 'loot', loot: 'armor', amount: 3, upgrade: null },
          { ...base, phase: 'loot', loot: 'upgrade', amount: 1, upgrade: 'b_boots' }, { ...base, phase: 'fail', out: 0 }, { ...base, phase: 'open', player: null },
        ]);
        run(0.5);
      }
      // A door shut and one busy at once, if there are two.
      if (g.dungeons.length > 1) {
        const [a, b] = g.dungeons;
        a.state = 'shut'; a.shutLeft = 40; a.owner = null; a.inside = [];
        b.state = 'busy'; b.owner = 1; b.fightT = 0;
        b.inside = [{ key: 'conscript', hp: 100, maxHp: 100, party: 0, armored: false, lane: 0, reborn: false, pups: null, litterT: 0 }];
        at = b;
        run(0.4);
      }
      // The land, now. A crowd from both sides is put where it comes.
      g.effect.next = g.time;
      step();
      const land = g.areas.filter((a) => LAND_AREAS.includes(a.kind));
      if (g.effect.kind === 'fog') assert.ok(g.fog > 0, 'fog rolled in');
      else assert.ok(land.length > 0, `${g.effect.kind} came`);
      const crowd = g.units.filter((u) => !u.dead && u.def.buyable).slice(0, 24);
      crowd.forEach((u, i) => {
        const a = land[i % Math.max(1, land.length)];
        if (!a) return;
        const ang = i * 2.4, r = Math.sqrt((i % 8) / 8) * (a.kind === 'stampede' ? 40 : a.r * 0.7);
        u.x = a.x + Math.cos(ang) * r; u.y = a.y + Math.sin(ang) * r;
      });
      at = land.length ? { x: land[0].x, y: land[0].y } : g.dungeons[0];
      for (let t = 0; t < 30 && (g.fog > 0 || g.areas.some((a) => LAND_AREAS.includes(a.kind))); t += DT * 2) {
        const a = g.areas.find((o) => LAND_AREAS.includes(o.kind));
        if (a) at = { x: a.x, y: a.y };
        step(2); draw();
      }
      run(1.5, 2);   // after: the geese fly off, the pigs run on, the fog has lifted
    } finally {
      console.warn = warn;
    }
    const problems = renderer.problems.filter((p) => !/^prop /.test(p));
    assert.deepEqual(problems, [], 'every layer drew');
    assert.deepEqual(said.filter((s) => /\[fx\]|\[renderer\]/.test(s)), [], 'no event or picture complained');
    assert.deepEqual(pc.bad.slice(0, 10), [], `${pc.bad.length} numbers a canvas would choke on`);
    const small = pc.fonts.filter((f) => !(f.px >= 11));
    assert.deepEqual(small.slice(0, 5), [], 'no word on the world under 11 px');
    assert.ok(seen.doors >= 1, 'a door was drawn');
    for (const s of ['open', 'busy', 'shut']) assert.ok(seen.states.has(s), `a door was ${s}`);
    for (const ph of ['enter', 'loot', 'open']) assert.ok(seen.dungeon.has(ph), `the rules said '${ph}'`);
    assert.ok(pc.fonts.some((f) => g.dungeons.some((d) => f.text === d.name)), 'a door\'s sign was drawn');
    const kind = g.effect.kind;
    assert.ok([...seen.hazard].some((h) => h.startsWith(kind)), `the land said so (${[...seen.hazard].join(', ')})`);
    if (kind === 'fog') assert.ok(seen.fog > 0.9, `the fog rolled in (${seen.fog})`);
    if (kind === 'geese' || kind === 'stampede') assert.ok(seen.critters > 0, `${kind === 'geese' ? 'geese' : 'pigs'} were drawn`);
    if (kind === 'snowballs') assert.ok(seen.frozen > 0, 'somebody was frozen stiff');
    if (kind !== 'fog') assert.ok([...seen.areas].some((k) => LAND_AREAS.includes(k)), 'its area was drawn');
    assert.equal(renderer.stats.fog, 0, 'and the fog, if any, has lifted');
  });
}

test('fog comes and goes over a second, and the dungeon and land events make no fuss with no game', async () => {
  const L = await load();
  const D = L.RULES.effects.fog.duration;
  assert.equal(L.fogLevel(null), 0);
  assert.equal(L.fogLevel({ fog: 0 }), 0);
  assert.equal(L.fogLevel({ fog: D }), 0, 'it has only just begun to roll in');
  assert.equal(L.fogLevel({ fog: D / 2 }), 1);
  assert.ok(Math.abs(L.fogLevel({ fog: 0.5 }) - 0.5) < 1e-9, 'it is lifting');
  const fx = L.createFx({ seed: 2, theme: 'piggy' });
  const said = [];
  const warn = console.warn;
  console.warn = (...args) => said.push(args.map(String).join(' '));
  try {
    const events = [];
    for (const phase of ['enter', 'snack', 'rise', 'loot', 'fail', 'open']) events.push({ type: 'dungeon', phase, dungeon: 0, player: 0, x: 100, y: 100, loot: 'upgrade', upgrade: 'b_boots', amount: 1 });
    for (const [kind, phases] of Object.entries({ fireballs: ['warn', 'strike'], geese: ['start', 'end'], sandstorm: ['start', 'end'], snowballs: ['warn', 'strike'], fog: ['start', 'end'], stampede: ['warn', 'start', 'end'] })) {
      for (const phase of phases) events.push({ type: 'hazard', kind, phase, x: 300, y: 300, r: 100 });
    }
    for (const kind of ['fireball', 'snowball']) events.push({ type: 'boom', kind, x: 200, y: 200, r: 100 });
    for (const kind of ['fireball', 'snowball', 'peck', 'trample']) events.push({ type: 'hit', kind, x: 200, y: 200, target: 9, building: false, dmg: 5 });
    fx.add(events, null);
    for (let i = 0; i < 20; i++) fx.step(0.05, null);
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(said, []);
  assert.ok(fx.debug().frozen === 1, 'the snowball\'s mark is remembered');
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
