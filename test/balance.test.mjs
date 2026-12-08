// Tests for the balance tool: the scripted people (tools/strategies.mjs), the worker that plays
// one job (tools/balance-worker.mjs), and the tool itself (tools/balance.mjs).
// Run with: node --test test/balance.test.mjs
//
// Games here are short (a few rounds of 30 to 60 seconds), so the whole file takes a few seconds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/sim/game.js';
import { createBots } from '../src/sim/bots.js';
import { FACTION_ORDER, FACTIONS, RULES, UPGRADES } from '../src/sim/config.js';
import { MAPS } from '../src/sim/maps.js';
import { validateMap } from '../src/sim/nav.js';
import { playMatch } from '../tools/match.mjs';
import { STRATEGIES, STRATEGY_ORDER, strategy, massKeys } from '../tools/strategies.mjs';
import { runJob, runMatch, runDuel, runRaid, ARENA } from '../tools/balance-worker.mjs';
import { runPool, runProbes, seedFor, wilson } from '../tools/balance.mjs';

const SHORT = { rounds: 8, roundTime: 30 };   // seven intermissions, so every script picks cards

test('every strategy plays a short game without throwing or sending nonsense', () => {
  const cast = [...STRATEGY_ORDER, 'mass:archer', 'mass:catapult', 'mass:knight', 'mass:ogre', 'mass:goblinstack', 'bot:normal'];
  cast.forEach((name, i) => {
    const special = name.startsWith('mass:') ? FACTION_ORDER.find((f) => FACTIONS[f].units[name.slice(5)] && FACTIONS[f].units[name.slice(5)].base === null) : null;
    const mine = special || FACTION_ORDER[i % FACTION_ORDER.length];
    const foe = FACTION_ORDER[(i + 2) % FACTION_ORDER.length];
    const r = runMatch({ map: 'desert', factions: [mine, foe], levels: 'easy', drivers: [name, null], seed: 40 + i, options: SHORT });
    assert.equal(r.errors, 0, `${name}: ${r.error}`);
    assert.notEqual(r.kind, 'unfinished', name);
    const p = r.players[0];
    assert.equal(p.refused.bad, undefined, `${name} sent a command the game called nonsense`);
    if (name === 'idle') assert.deepEqual(Object.keys(p.commands), ['pick'], 'idle only has its cards picked for it');
    else assert.ok((p.commands.recruit || 0) + (p.commands.build || 0) > 0, `${name} never bought anything`);
  });
});

test('every faction can mash its action without the game calling it nonsense', () => {
  FACTION_ORDER.forEach((f, i) => {
    for (const name of ['spam-action', 'kid']) {
      const r = runMatch({ map: 'desert', factions: [f, FACTION_ORDER[(i + 1) % FACTION_ORDER.length]], levels: 'easy', drivers: [name, null], seed: 70 + i, options: { rounds: 3, roundTime: 60 } });
      assert.equal(r.errors, 0, `${name} as ${f}: ${r.error}`);
      assert.equal(r.players[0].refused.bad, undefined, `${name} as ${f}`);
      if (name === 'spam-action') assert.ok(r.players[0].stats.actions >= 2, `spam-action as ${f} used its action ${r.players[0].stats.actions} times`);
    }
  });
});

test("strategy('mass:archer') buys only archers, since it can from the start", () => {
  for (const f of ['men', 'orcs', 'elves']) {
    const r = runMatch({ map: 'desert', factions: [f, 'dwarves'], levels: 'normal', drivers: ['mass:archer', null], seed: 5, options: SHORT });
    const p = r.players[0];
    assert.deepEqual(Object.keys(p.bought), ['archer'], `${f}: bought ${JSON.stringify(p.bought)}`);
    assert.ok(p.bought.archer >= 8, `${f}: only ${p.bought.archer} archers`);
    assert.deepEqual(Object.keys(p.spentBuildings), []);
  }
});

test("strategy('mass:knight') buys the cheapest thing until knights are unlocked, then only knights", () => {
  const game = createGame({ map: MAPS.desert, seed: 3, players: [{ faction: 'men', kind: 'human' }, { faction: 'orcs', kind: 'human' }] });
  const bought = [];
  const command = game.command;
  game.command = (id, cmd) => {
    const res = command(id, cmd);
    if (res.ok && cmd.type === 'recruit') bought.push({ unit: cmd.unit, t: game.time });
    return res;
  };
  const driver = strategy('mass:knight')(game, 0);
  const run = (s) => { for (let i = 0; i < s * 30; i++) { game.step(1 / 30); driver.step(1 / 30); game.takeEvents(); } };
  run(40);
  assert.ok(bought.length >= 4);
  assert.ok(bought.every((b) => b.unit === 'conscript'), 'Militia are the cheapest thing the Men can buy');
  const at = game.time;
  game.unlock(0, 'knight');
  game.grant(0, 2000);
  run(30);
  const after = bought.filter((b) => b.t > at);
  assert.ok(after.length >= 4, `only ${after.length} bought after the unlock`);
  assert.ok(after.every((b) => b.unit === 'knight'), JSON.stringify(after.map((b) => b.unit)));
});

test('strategy() knows every name, mass:<key>, and bot:<level>, and says so plainly when it does not', () => {
  for (const name of STRATEGY_ORDER) assert.equal(strategy(name), STRATEGIES[name]);
  for (const f of FACTION_ORDER) for (const key of massKeys(f)) assert.equal(typeof strategy(`mass:${key}`), 'function');
  assert.equal(typeof strategy('bot:hard'), 'function');
  assert.throws(() => strategy('tickle'), /no strategy called tickle/);
  assert.throws(() => strategy('bot:legendary'), /no strategy/);
  // A seat whose faction lacks the unit still plays, buying the cheapest thing.
  const r = runMatch({ map: 'desert', factions: ['men', 'orcs'], drivers: ['mass:bear', null], seed: 2, options: { rounds: 2, roundTime: 60 } });
  assert.equal(r.errors, 0);
  assert.deepEqual(Object.keys(r.players[0].bought), ['conscript']);
});

test("the worker's game runner plays exactly the game playMatch plays", () => {
  const cases = [
    { map: 'desert', factions: ['orcs', 'elves'], difficulty: ['hard', 'normal'], seed: 11, drivers: null },
    { map: 'desert', factions: ['woodland', 'men'], difficulty: 'easy', seed: 12, drivers: ['parent', null] },
    { map: 'snow', factions: ['dwarves', 'elementals', 'men'], difficulty: 'normal', seed: 13, drivers: ['kid', null, 'rush'] },
  ];
  for (const c of cases) {
    const options = { rounds: 4, roundTime: 60 };
    const a = playMatch({ ...c, options, drivers: c.drivers ? c.drivers.map((n) => (n ? strategy(n) : null)) : null });
    const b = runMatch({ map: c.map, factions: c.factions, levels: c.difficulty, seed: c.seed, drivers: c.drivers, options });
    const gist = (r, trained, built) => ({
      winner: r.winner, kind: r.kind, seconds: r.seconds, round: r.round, steps: r.steps,
      players: r.players.map((p) => ({ stats: p.stats, trained: p[trained], built: p[built], refused: p.refused, commands: p.commands, gold: p.goldAtEnd, upgrades: p.upgrades })),
    });
    assert.deepEqual(gist(b, 'trained', 'built'), gist(a, 'unitsTrained', 'buildingsBuilt'), `${c.map} seed ${c.seed}`);
  }
});

test('the runner watches the money, the cards, and the first blows', () => {
  const r = runMatch({ map: 'desert', factions: ['men', 'orcs'], levels: 'normal', seed: 21, options: { rounds: 5, roundTime: 120 } });
  for (const p of r.players) {
    const spent = Object.values(p.spentUnits).reduce((s, v) => s + v, 0) + Object.values(p.spentBuildings).reduce((s, v) => s + v, 0);
    assert.ok(Math.abs(spent - p.stats.spent) < 0.05, `spending adds up: ${spent} against ${p.stats.spent}`);
    assert.ok(p.offers.length >= 1 && p.offers.every((o) => o.length === 3));
    assert.equal(p.picks.length, p.offers.length);
    for (let k = 0; k < p.picks.length; k++) assert.ok(p.offers[k].includes(p.picks[k]));
    assert.ok(p.capShare >= 0 && p.capShare <= 1);
    assert.ok(p.goldMean >= 0);
  }
  assert.ok(r.firstKeepHit === null || r.firstKeepHit > 0);
});

test('the practice field is a proper map, and a staged fight adds up', () => {
  assert.deepEqual(validateMap(ARENA), []);
  const a = runDuel({ a: { faction: 'men', key: 'knight' }, b: { faction: 'men', key: 'conscript' }, seed: 1, side: 0 });
  assert.equal(a.a.n * a.a.cost, a.a.worth);
  assert.ok(Math.abs(a.a.worth - a.b.worth) <= 30, 'both sides bring about the same money');
  assert.ok(a.a.left >= 0 && a.a.left <= a.a.worth && a.b.left >= 0 && a.b.left <= a.b.worth);
  assert.ok(a.a.alive === 0 || a.b.alive === 0 || a.timedOut || a.walkedOff);
  // Rams only hit buildings: two lots of them walk past each other and that is that.
  const rams = runDuel({ a: { faction: 'orcs', key: 'ram' }, b: { faction: 'elves', key: 'ram' }, seed: 1 });
  assert.equal(rams.a.left, rams.a.worth);
  assert.equal(rams.b.left, rams.b.worth);
  // One catapult outranges a tower, so one is enough.
  const siege = runJob({ type: 'siege', unit: { faction: 'men', key: 'catapult' }, target: 'tower', seed: 1 });
  assert.equal(siege.least.n, 1);
  assert.ok(siege.least.fell);
});

test('a staged fight can put a front line in front, or a few helpers in a big party', () => {
  // Shooters behind a front line: 16 of each side's own conscripts first, then 800 of the unit tried.
  const r = runDuel({ a: { faction: 'elves', key: 'archer' }, b: { faction: 'orcs', key: 'archer' }, seed: 1, side: 0, screen: 0.5 });
  assert.equal(r.screen, 16);
  const bare = runDuel({ a: { faction: 'elves', key: 'archer' }, b: { faction: 'orcs', key: 'archer' }, seed: 1, side: 0 });
  assert.equal(r.a.n, bare.a.n, 'the same archers either way');
  assert.equal(r.a.worth, r.a.n * r.a.cost + 16 * 25, 'the worth counts the front line too');
  assert.ok(r.a.left >= 0 && r.a.left <= r.a.worth && r.b.left >= 0 && r.b.left <= r.b.worth);
  // Helpers: a full budget of conscripts, and a quarter of the budget of the unit tried.
  const h = runDuel({ a: { faction: 'men', key: 'bard' }, b: { faction: 'men', key: 'conscript' }, seed: 1, side: 1, screen: 1, part: 0.25 });
  assert.equal(h.screen, 32);
  assert.ok(h.a.n >= 3 && h.a.n <= 4, `${h.a.n} Bards for 200`);
  assert.ok(Math.abs(h.a.n * h.a.cost - h.b.n * h.b.cost) <= 30);
});

test('the units probe judges shooters behind a front line, and helpers as a few in a party', async () => {
  const { data } = await runProbes('units', { factions: ['men', 'woodland'], budget: 400, workers: 0 });
  const u = data.probes.units;
  const of = (f, key) => u.units.find((x) => x.faction === f && x.key === key);
  // Bare, a Bard is a free win and sits out as a foe. Judged, he plays his part.
  assert.ok(!('men:bard' in of('men', 'conscript').vs));
  assert.ok('men:bard' in of('men', 'conscript').judged.vs);
  assert.ok('woo:skunk' in of('men', 'archer').judged.vs);
  // Rams sit out as foes either way.
  assert.ok(!('men:ram' in of('men', 'conscript').judged.vs));
  for (const x of u.units) if (x.key !== 'ram') assert.ok(x.judged.won >= 0 && x.judged.won <= 1 && x.judged.n > 0, `${x.faction} ${x.key}`);
  assert.deepEqual([...new Set(u.fights.map((f) => f.format))].sort(), ['bare', 'helper', 'screen']);
});

test('a seat may be tuned alone, and the cards probe makes one seat take a card the other never takes', async () => {
  const yes = { pickSense: 1, taste: { b_blades: 50 } }, no = { pickSense: 1, taste: { b_blades: -50 } };
  const r = runMatch({ map: 'desert', factions: ['men', 'men'], levels: 'normal', seatTunes: [yes, no], seed: 5, options: SHORT });
  assert.equal(r.errors, 0, r.error);
  const offered = (p) => p.offers.some((o) => o.includes('b_blades'));
  if (offered(r.players[0])) assert.ok(r.players[0].picks.includes('b_blades'), 'the taker took it');
  assert.ok(!r.players[1].picks.includes('b_blades'), 'the other never did');
  const { data, text } = await runProbes('cards', { cards: ['b_blades'], factions: ['men'], games: 1, rounds: 4, roundTime: 30, workers: 0 });
  assert.equal(data.probes.cards.cards.b_blades.n, 2);
  assert.match(text, /taker won/);
});

test('the worker pool gives the same results as playing in-line', async () => {
  const jobs = [
    { type: 'match', map: 'desert', factions: ['men', 'orcs'], levels: 'normal', seed: 1, options: { rounds: 3, roundTime: 60 } },
    { type: 'match', map: 'desert', factions: ['elves', 'dwarves'], levels: ['hard', 'easy'], drivers: ['kid', null], seed: 2, options: { rounds: 3, roundTime: 60 } },
    { type: 'match', map: 'meadow', factions: ['woodland', 'elementals', 'men', 'orcs'], levels: 'easy', seed: 3, options: { rounds: 2, roundTime: 60 } },
    { type: 'duel', a: { faction: 'orcs', key: 'ogre' }, b: { faction: 'woodland', key: 'bear' }, seed: 4, side: 1 },
    { type: 'siege', unit: { faction: 'dwarves', key: 'kegrunner' }, target: 'keep', seed: 5 },
    { type: 'nonsense' },
  ];
  const pooled = await runPool(jobs, { workers: 2 });
  const inline = await runPool(jobs, { workers: 0 });
  assert.equal(pooled.length, jobs.length);
  assert.ok(pooled[5].error && inline[5].error, 'a job that throws comes back as an error, not a crash');
  assert.deepEqual(pooled.slice(0, 5), inline.slice(0, 5));
});

test('the factions probe with one game per pairing gives a full matrix, the same way twice', async () => {
  const opts = { games: 1, rounds: 3, roundTime: 60, workers: 2 };
  const a = await runProbes('factions', opts);
  const m = a.data.probes.factions.matrix;
  assert.deepEqual(Object.keys(m), FACTION_ORDER);
  for (const x of FACTION_ORDER) {
    for (const y of FACTION_ORDER) {
      if (x === y) continue;
      assert.equal(m[x][y].n, 2, `${x} against ${y} has both seats`);
      assert.equal(m[x][y].w + m[x][y].l + m[x][y].d, 2);
      assert.equal(m[x][y].w, m[y][x].l);
    }
  }
  // Every pairing, once with each faction in each seat.
  const pairs = FACTION_ORDER.length * (FACTION_ORDER.length - 1);
  assert.equal(a.data.probes.factions.games.length, pairs);
  assert.match(a.text, new RegExp(`Stands on ${pairs} games`));
  for (const f of FACTION_ORDER) assert.match(a.text, new RegExp(`\\n${f} `));
  const b = await runProbes('factions', { ...opts, workers: 0 });
  assert.equal(b.text, a.text);
});

test('no two cells of a probe play the same starts', async () => {
  // Bot brains seed from the game seed, so shared seeds would repeat the same luck in every cell.
  const opts = { games: 2, rounds: 1, roundTime: 5, workers: 2 };
  const f = await runProbes('factions', opts);
  const seeds = f.data.probes.factions.games.map((g) => g.seed);
  assert.equal(new Set(seeds).size, seeds.length, 'every pairing, seat, and game has its own seed');
  const m = await runProbes('mirror', { ...opts, maps: ['desert'] });
  const ms = m.data.probes.mirror.games.map((g) => g.seed);
  assert.equal(new Set(ms).size, ms.length, 'every faction has its own seeds');
});

test('a patch changes the numbers in the workers, and nothing here', async () => {
  const patch = 'data:text/javascript,export default (c) => { c.RULES.popCap = 7; }';
  // Two rounds of two minutes: normal bots dig and put up towers first, and gather an army after.
  const job = { type: 'match', map: 'desert', factions: ['men', 'elves'], levels: 'normal', seed: 3, options: { rounds: 2, roundTime: 120 } };
  const [patched] = await runPool([{ ...job, patch }], { workers: 1 });
  const [plain] = await runPool([job], { workers: 1 });
  assert.ok(!patched.error, String(patched.error));
  // Bigger Parties still adds its room to the patched cap.
  for (const p of patched.players) {
    const cap = 7 + UPGRADES.b_muster.room * (p.upgrades.b_muster || 0);
    assert.ok(p.popMax <= cap, `pop ${p.popMax} on a cap of ${cap}`);
  }
  assert.ok(plain.players.some((p) => p.popMax > 7), 'without it, the usual cap');
  assert.equal(RULES.popCap, 50, 'this thread is untouched');
});

test('a raid: one catapult cannot knock a keep down from afar, and a siege party can', () => {
  const lone = runRaid({ faction: 'men', group: { catapult: 1 }, target: 'keep', seed: 1, limit: 120 });
  assert.equal(lone.fell, false);
  assert.equal(lone.left, 0, 'the keep shot back');
  const party = runRaid({ faction: 'men', group: { ram: 2, catapult: 2, conscript: 5, archer: 3 }, target: 'keep', seed: 1, limit: 300 });
  assert.equal(party.fell, true);
  assert.equal(party.count, 12);
  assert.ok(party.seconds > 10 && party.seconds < 300);
  const tower = runRaid({ faction: 'orcs', group: { ogre: 1 }, target: 'tower', seed: 1, limit: 120 });
  assert.equal(tower.fell, false, 'one Ogre does not knock a tower down');
});

test('the runner notes when an enemy first walks into each home zone, and when each keep falls', () => {
  const r = runMatch({ map: 'desert', factions: ['men', 'orcs'], levels: 'normal', drivers: ['idle', null], seed: 4 });
  const [me, bot] = r.players;
  assert.equal(r.kind, 'conquest');
  assert.ok(me.intrudedAt > 30 && me.intrudedAt < r.seconds, `first visitor at ${me.intrudedAt}`);
  assert.ok(Math.abs(me.keepFellAt - r.seconds) < 0.1, 'the idle keep fell at the end');
  assert.equal(bot.keepFellAt, null);
});

test('the kid sets its heart on a building now and then, and sends everyone down the first road', () => {
  const game = createGame({ map: MAPS.desert, seed: 9, players: [{ faction: 'woodland', kind: 'human' }, { faction: 'men', kind: 'human' }] });
  const roads = [];
  const command = game.command;
  game.command = (id, cmd) => { const res = command(id, cmd); if (id === 0 && res.ok && cmd.type === 'march') roads.push(cmd.route); return res; };
  const kid = strategy('kid')(game, 0);
  const firstRoad = game.routesFor(0)[0].id;
  for (let i = 0; i < 30 * 400 && game.phase !== 'over'; i++) {
    game.step(1 / 30); kid.step(1 / 30); game.takeEvents();
    if (game.phase === 'intermission' && !game.players[0].picked) game.command(0, { type: 'pick', index: 0 });
  }
  assert.ok(game.players[0].stats.built >= 2, `built ${game.players[0].stats.built}`);
  assert.ok(roads.length >= 10 && roads.every((r) => r === firstRoad), 'the road the picker offers first');
});

test('the camp digs two mines, waits at home until 2:00, then stands at the enemy\'s door and never marches', () => {
  // Against someone who has gone to make a sandwich, so the camp is left to stand where it was sent.
  const game = createGame({ map: MAPS.desert, seed: 5, players: [{ faction: 'men', kind: 'human' }, { faction: 'orcs', kind: 'human' }] });
  const sent = [];
  const command = game.command;
  game.command = (id, cmd) => { const res = command(id, cmd); if (id === 0 && res.ok && (cmd.type === 'march' || cmd.type === 'order')) sent.push({ ...cmd, t: game.time }); return res; };
  const camp = strategy('camp')(game, 0);
  const idle = strategy('idle')(game, 1);
  for (let i = 0; i < 30 * 200 && game.phase !== 'over'; i++) {
    game.step(1 / 30); camp.step(1 / 30); idle.step(1 / 30); game.takeEvents();
    if (game.phase === 'intermission') for (const p of game.players) if (!p.picked) game.command(p.id, { type: 'pick', index: 0 });
  }
  assert.equal(game.players[0].owned.mine, 2);
  assert.ok(!sent.some((c) => c.type === 'march'), 'it never marches');
  const keep = game.slotKeeps[1];
  const door = sent.filter((c) => c.t >= 120);
  assert.ok(door.length > 0 && door.every((c) => Math.abs(Math.hypot(c.x - keep.x, c.y - keep.y) - 430) < 1), 'sent to stand 430 from the enemy keep');
  assert.ok(game.units.filter((u) => !u.dead && u.owner === 0 && Math.hypot(u.x - keep.x, u.y - keep.y) < 700).length >= 10, 'and they are there');
});

test('the flood puts up a mine and barracks, points every barracks at one keep, and sends its parties down one road', () => {
  // Against a turtle, so the free troops alone do not end it before the army marches.
  const game = createGame({ map: MAPS.desert, seed: 11, players: [{ faction: 'men', kind: 'human' }, { faction: 'orcs', kind: 'human' }] });
  const roads = new Set();
  const command = game.command;
  game.command = (id, cmd) => { const res = command(id, cmd); if (id === 0 && res.ok && cmd.type === 'march') roads.add(cmd.route); return res; };
  const flood = strategy('flood')(game, 0);
  const turtle = strategy('turtle')(game, 1);
  for (let i = 0; i < 30 * 420 && game.phase !== 'over'; i++) {
    game.step(1 / 30); flood.step(1 / 30); turtle.step(1 / 30); game.takeEvents();
    if (game.phase === 'intermission') for (const p of game.players) if (!p.picked) game.command(p.id, { type: 'pick', index: 0 });
  }
  const mine = game.buildings.filter((b) => !b.dead && b.owner === 0);
  assert.ok(game.players[0].stats.built >= 4, `built ${game.players[0].stats.built}`);
  const barracks = mine.filter((b) => b.kind === 'barracks');
  assert.ok(barracks.length >= 3, `${barracks.length} barracks standing`);
  assert.ok(barracks.every((b) => b.assign.mode === 'route' && b.assign.target === 1));
  assert.equal(roads.size, 1, `marched down ${roads.size} roads`);
});

test('the waller walls home first, then every zone it takes, puts towers inside, and sends one big crowd late', () => {
  // Against someone who has gone to make a sandwich, so nothing knocks its walls down.
  const game = createGame({ map: MAPS.desert, seed: 6, players: [{ faction: 'dwarves', kind: 'human' }, { faction: 'orcs', kind: 'human' }] });
  const sent = [];
  const command = game.command;
  game.command = (id, cmd) => { const res = command(id, cmd); if (id === 0 && res.ok && cmd.type !== 'pick') sent.push({ ...cmd, t: game.time, round: game.round }); return res; };
  const waller = strategy('waller')(game, 0);
  const idle = strategy('idle')(game, 1);
  for (let i = 0; i < 30 * 60 * 15 && game.phase !== 'over'; i++) {
    game.step(1 / 30); waller.step(1 / 30); idle.step(1 / 30); game.takeEvents();
    if (game.phase === 'intermission') for (const p of game.players) if (!p.picked) game.command(p.id, { type: 'pick', index: 0 });
  }
  const home = game.zones.findIndex((z) => z.home === 0);
  assert.equal(sent[0].type, 'wall', 'its first press is a wall');
  assert.equal(sent[0].zone, home, 'round home');
  const walled = sent.filter((c) => c.type === 'wall').map((c) => c.zone);
  const held = game.zones.filter((z) => z.owner === 0).map((z) => z.index);
  assert.ok(held.length > 1 && held.every((z) => walled.includes(z)), `it walled every zone it held: ${walled} of ${held}`);
  const towers = sent.filter((c) => c.type === 'build' && c.kind === 'tower');
  assert.ok(towers.length >= 3 && towers.every((c) => game.zones[game.spots[c.spot].zone].wall !== null), 'towers, all inside its walls');
  const marches = sent.filter((c) => c.type === 'march');
  assert.ok(marches.length >= 3, 'the big crowd went');
  assert.ok(marches.every((c) => c.round >= 6), 'and not before round 6');
  if (game.phase === 'over') assert.equal(game.winner, 0);
});

test('the kid walls home once and mashes the super; the parent takes the super and sets it off at a fight', () => {
  // On seed 9, after the second balance pass for all nine factions, the game was over in under eight
  // minutes, with one super. Eleven of the twelve seeds from 1 run long enough for two.
  const r = runMatch({ map: 'desert', factions: ['woodland', 'men'], levels: 'easy', drivers: ['kid', null], seed: 10 });
  const kid = r.players[0];
  assert.equal(kid.walls.up, 1, 'one wall, put up once');
  assert.equal(kid.built.wall, 1, 'counted once, though it has gates');
  assert.ok(kid.spentBuildings.wall > 0, 'and its money counted');
  assert.ok(kid.stats.supers >= 2, `it set off its super ${kid.stats.supers} times`);
  assert.equal(kid.refused.locked || 0, 0, 'never before it had the card');
  assert.equal(kid.refused.cooldown || 0, 0, 'nor before it was ready');
  // On seed 7 the parent won in round 3, with the desert's sandstorm, before the card came. On seed 8,
  // after the balance pass for all nine factions, it won in round 4, 24 seconds after Gerald was
  // ready, before a fight big enough for him. On seed 11 the game runs to round 8, and he goes twice.
  const game = createGame({ map: MAPS.desert, seed: 11, players: [{ faction: 'dwarves', kind: 'human' }, { faction: 'men', kind: 'bot', difficulty: 'easy' }] });
  const supers = [];
  const command = game.command;
  game.command = (id, cmd) => {
    const fighting = game.units.filter((u) => !u.dead && u.owner === 0 && u.tgt && !u.tgt.dead).length;
    const res = command(id, cmd);
    if (id === 0 && cmd.type === 'super') supers.push({ ok: res.ok, fighting, x: cmd.x, y: cmd.y });
    return res;
  };
  const parent = strategy('parent')(game, 0);
  const bots = createBots(game);
  for (let i = 0; i < 30 * 60 * 20 && game.phase !== 'over'; i++) { game.step(1 / 30); bots.step(1 / 30); parent.step(1 / 30); game.takeEvents(); }
  assert.equal(game.players[0].upgrades.u_super, 1, 'the parent took the super');
  assert.ok(supers.length >= 1 && supers.every((s) => s.ok && s.fighting >= 6), `and set it off at a fight: ${JSON.stringify(supers)}`);
});

test('the usage probe counts walls, supers, and dungeons, and the cards probe can try the super\'s card', async () => {
  const { data, text } = await runProbes('usage', { factions: ['men', 'dwarves'], games: 1, workers: 0 });
  const U = data.probes.usage.factions;
  assert.match(text, /walls put up/);
  assert.match(text, /supers set off/);
  assert.match(text, /\ntrips +[\d.]+ +[\d.]+/);
  assert.match(text, /sent home by the land/);
  let trips = 0;
  for (const f of ['men', 'dwarves']) {
    assert.ok(U[f].walls.up >= 0 && U[f].walls.lost >= 0 && U[f].walls.broke >= 0);
    assert.ok(U[f].supers >= 0 && U[f].superCards >= 0);
    const w = U[f].world;
    assert.ok(w.won + w.lost <= w.runs && w.loot.gold + w.loot.armor + w.loot.upgrade === w.won, `${f}: ${JSON.stringify(w)}`);
    trips += w.runs;
  }
  assert.ok(trips > 0, 'the bots went into the desert\'s dungeons');
  assert.match(text, /\n(wall|special2) /, 'walls and the second building have rows');
  assert.match(text, /u_super +\d+% (lunch|gerald)/, 'the super card names its super');
  const cards = await runProbes('cards', { cards: ['u_super'], factions: ['men'], games: 1, rounds: 5, roundTime: 30, workers: 0 });
  const c = cards.data.probes.cards.cards.u_super;
  assert.equal(c.n, 2);
  assert.equal(c.taken, 1, 'the taker took it, once a game');
  for (const g of cards.data.probes.cards.games) {
    const taker = g.players.find((p) => p.upgrades.u_super);
    assert.ok(taker && g.players.filter((p) => p.upgrades.u_super).length === 1, 'and the other never did');
  }
});

test('the couch probe: a parent and a child together beat two easy bots more often than not', async () => {
  // 384 games. The true rate was about 60% on the meadow with its geese (about 70% without), before
  // the bots went into dungeons. Now it is closer to half: 57% of 768 games (base seeds 1 and 2)
  // before the balance pass for all nine factions, and 53% after. That is too close for a short
  // count: on 24 the first seeds gave exactly half, on 48 too after the balance pass for the supers,
  // and on 96 they gave 48 before the pass for all nine and 45 after. 384 gave 203 on both base seeds.
  // The six factions the balance passes have looked at. The three newest (nutria, werewolves, and
  // mythical) are a first pass: with all nine in the draw, 24 of these seeds gave 10, and 96 gave 62.
  // Put them in once a balance pass has been over them.
  const { data, text } = await runProbes('couch', {
    strategies: ['parent+kid'], difficulty: 'easy', games: 384, workers: 8, factions: FACTION_ORDER.slice(0, 6),
  });
  const row = data.probes.couch.rows.find((r) => r.id === 'parent+kid');
  assert.equal(row.levels.easy.n, 384);
  assert.ok(row.levels.easy.w > 192, `won ${row.levels.easy.w} of 384`);
  assert.match(text, /COUCH/);
});

test('the pacing probe covers the castle and the piggy, with their dungeons and the land', async () => {
  const { data, text } = await runProbes('pacing', { maps: ['castle', 'piggy'], games: 1, workers: 0, rounds: 4 });
  const P = data.probes.pacing;
  for (const map of ['castle', 'piggy']) {
    assert.equal(P.maps[map].games, 1, map);
    const w = P.maps[map].world;
    assert.equal(w.effect, MAPS[map].effect);
    assert.ok(w.perTenMinutes.trips >= 0 && w.perTenMinutes.landLost >= 0, map);
  }
  assert.match(text, /\ncastle .* fog/);
  assert.match(text, /\npiggy .* stampede/);
});

test('the kid, the parent, and the delver each go into dungeons their own way', () => {
  // Who went in when: the scripted person in seat 0, against a bot.
  const play = (name, seed, minutes = 14, level = 'easy', tune = null) => {
    const game = createGame({ map: MAPS.desert, seed, players: [{ faction: 'men', kind: 'human' }, { faction: 'orcs', kind: 'bot', difficulty: level }] });
    const me = strategy(name)(game, 0);
    const bots = createBots(game, tune ? { tune } : {});
    const trips = [];
    let wins = 0, inside = false;
    for (let i = 0; i < 30 * 60 * minutes && game.phase !== 'over'; i++) {
      game.step(1 / 30); me.step(1 / 30); bots.step(1 / 30);
      for (const e of game.takeEvents()) {
        if (e.type !== 'dungeon' || e.player !== 0) continue;
        if (e.phase === 'enter') { if (!inside) trips.push({ t: game.time, round: game.round, n: 0 }); inside = true; trips[trips.length - 1].n++; }
        if (e.phase === 'loot') wins++;
        if (e.phase === 'loot' || e.phase === 'fail') inside = false;
      }
      if (game.phase === 'intermission') for (const p of game.players) if (!p.picked) game.command(p.id, { type: 'pick', index: 0 });
    }
    return { trips, wins, game };
  };
  // The kid finds the doors in round 3, and goes in with its biggest party.
  const kid = play('kid', 4);
  assert.ok(kid.trips.length >= 1 && kid.trips.every((t) => t.round >= 3), `the kid went in: ${JSON.stringify(kid.trips)}`);
  // The parent only from round 5. Against a hard bot, so the game lasts that long, but one without its
  // answers to cheap tricks, and with its barracks as they were: with them, it seldom leaves a
  // first-timer a whole party to spare.
  const parent = play('parent', 2, 20, 'hard', { punishBuy: 0, floodTowers: 0, holdHome: 0, fallBack: 0,
    barracksAt: 35 / 0.9, barracksEvery: null, maxBarracks: 3, barracksFirst: Infinity });
  assert.ok(parent.trips.length >= 1 && parent.trips.every((t) => t.round >= 5), `the parent went in: ${JSON.stringify(parent.trips)}`);
  assert.ok(parent.wins >= 1, 'and won');
  // The delver lives on it: trip after trip, and loot from most of them.
  const delver = play('delver', 4);
  assert.ok(delver.trips.length >= 3 && delver.wins >= 2, `the delver: ${delver.trips.length} trips, ${delver.wins} won`);
  assert.ok(delver.trips[0].n >= 5 && delver.trips[0].t < 5 * 60, 'its first trip is a whole party, early on');
});

test('the little sums are right', () => {
  const [lo, hi] = wilson(50, 100);
  assert.ok(Math.abs(lo - 0.404) < 0.01 && Math.abs(hi - 0.596) < 0.01);
  assert.deepEqual(wilson(0, 0), [0, 1]);
  assert.equal(seedFor(1, 'a', 2), seedFor(1, 'a', 2));
  assert.notEqual(seedFor(1, 'a', 2), seedFor(2, 'a', 2));
  assert.ok(seedFor(7, 'x') >= 1 && seedFor(7, 'x') < 2 ** 31);
});
