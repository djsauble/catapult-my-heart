// Tests for the balance tool: the scripted people (tools/strategies.mjs), the worker that plays
// one job (tools/balance-worker.mjs), and the tool itself (tools/balance.mjs).
// Run with: node --test test/balance.test.mjs
//
// Games here are short (a few rounds of 30 to 60 seconds), so the whole file takes a few seconds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/sim/game.js';
import { FACTION_ORDER, FACTIONS } from '../src/sim/config.js';
import { MAPS } from '../src/sim/maps.js';
import { validateMap } from '../src/sim/nav.js';
import { playMatch } from '../tools/match.mjs';
import { STRATEGIES, STRATEGY_ORDER, strategy, massKeys } from '../tools/strategies.mjs';
import { runJob, runMatch, runDuel, ARENA } from '../tools/balance-worker.mjs';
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
      const r = runMatch({ map: 'desert', factions: [f, FACTION_ORDER[(i + 1) % 6]], levels: 'easy', drivers: [name, null], seed: 70 + i, options: { rounds: 3, roundTime: 60 } });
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
  assert.equal(a.data.probes.factions.games.length, 30);
  assert.match(a.text, /Stands on 30 games/);
  for (const f of FACTION_ORDER) assert.match(a.text, new RegExp(`\\n${f} `));
  const b = await runProbes('factions', { ...opts, workers: 0 });
  assert.equal(b.text, a.text);
});

test('the little sums are right', () => {
  const [lo, hi] = wilson(50, 100);
  assert.ok(Math.abs(lo - 0.404) < 0.01 && Math.abs(hi - 0.596) < 0.01);
  assert.deepEqual(wilson(0, 0), [0, 1]);
  assert.equal(seedFor(1, 'a', 2), seedFor(1, 'a', 2));
  assert.notEqual(seedFor(1, 'a', 2), seedFor(2, 'a', 2));
  assert.ok(seedFor(7, 'x') >= 1 && seedFor(7, 'x') < 2 ** 31);
});
