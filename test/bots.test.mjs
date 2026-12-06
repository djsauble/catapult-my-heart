// Tests for the computer players (src/sim/bots.js) and the one-game runner (tools/match.mjs).
// Run with: node --test test/bots.test.mjs
//
// Most of these play whole games with no screen. A game on the desert takes a few tenths of a second.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, raze, spawnUnit, holdAt } from '../src/sim/game.js';
import { createBots, STYLES } from '../src/sim/bots.js';
import { DIFFICULTY, RULES } from '../src/sim/config.js';
import { MAPS, MAP_ORDER } from '../src/sim/maps.js';
import { playMatch } from '../tools/match.mjs';

const FACTIONS6 = ['men', 'orcs', 'elves', 'dwarves', 'woodland', 'elementals'];
const COMMAND_KINDS = ['build', 'recruit', 'march', 'order', 'assign', 'action', 'pick'];

// A game with every seat filled. kinds and levels go round if short.
function make(mapId, { kinds = ['bot'], levels = [undefined], factions = FACTIONS6, seed = 7, difficulty = 'normal', options = {} } = {}) {
  const map = MAPS[mapId];
  return createGame({
    map, seed, difficulty, options,
    players: map.slots.map((s, i) => ({
      faction: factions[i % factions.length], kind: kinds[i % kinds.length], difficulty: levels[i % levels.length],
    })),
  });
}

// Steps a game and its bots. Wraps game.command first, so every command can be counted by seat.
function watch(game) {
  const log = [];
  const command = game.command;
  game.command = (id, cmd) => {
    const res = command(id, cmd);
    log.push({ id, type: cmd && cmd.type, ok: res.ok, reason: res.reason, t: game.time });
    return res;
  };
  return log;
}

function run(game, bots, seconds, dt = 1 / 30) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n && game.phase !== 'over'; i++) {
    game.step(dt);
    bots.step(dt);
    game.takeEvents();
  }
}

// A short summary of a match that leaves out the wall time.
const gist = (r) => JSON.stringify({ ...r, ms: 0, players: r.players.map((p) => ({ ...p })) });

test('the same seed gives the same game twice', () => {
  const a = playMatch({ map: 'desert', factions: ['orcs', 'elves'], difficulty: ['hard', 'normal'], seed: 11 });
  const b = playMatch({ map: 'desert', factions: ['orcs', 'elves'], difficulty: ['hard', 'normal'], seed: 11 });
  assert.equal(gist(a), gist(b));
  assert.notEqual(a.kind, 'unfinished');
  // And a different seed gives a different game.
  const c = playMatch({ map: 'desert', factions: ['orcs', 'elves'], difficulty: ['hard', 'normal'], seed: 12 });
  assert.notEqual(gist(a), gist(c));
});

test('the brains themselves are the same twice: same plans, same notes', () => {
  const play = () => {
    const game = make('meadow', { seed: 3 });
    const bots = createBots(game);
    run(game, bots, 200);
    return [...bots.brains.values()].map((b) => b.notes.map((n) => `${n.t.toFixed(3)} ${n.text}`).join('\n') + b.plan).join('\n--\n');
  };
  assert.equal(play(), play());
});

for (const mapId of MAP_ORDER) {
  test(`a bots-only game on ${mapId} runs to an ending, with no errors and nothing nonsensical`, () => {
    const map = MAPS[mapId];
    const r = playMatch({ map: mapId, factions: FACTIONS6.slice(0, map.slots.length), difficulty: 'normal', seed: 5, dt: 1 / 30 });
    assert.deepEqual(r.errors, []);
    assert.ok(['conquest', 'time', 'draw'].includes(r.kind), `the game ended (${r.kind})`);
    if (r.kind !== 'draw') assert.ok(Number.isInteger(r.winner));
    let sent = 0, refused = 0;
    for (const p of r.players) {
      assert.equal(p.refused.bad || 0, 0, `seat ${p.id} sent nonsense`);
      for (const n of Object.values(p.commands)) sent += n;
      for (const n of Object.values(p.refused)) refused += n;
      assert.ok(p.stats.trained > 10, `seat ${p.id} trained an army`);
      assert.ok(p.stats.built >= 2, `seat ${p.id} built something`);
      assert.ok(Object.keys(p.upgrades).length >= 1, `seat ${p.id} picked upgrades`);
    }
    assert.ok(refused <= sent * 0.02, `rarely refused: ${refused} of ${sent}`);
  });
}

test('over a game, a bot uses every kind of command', () => {
  const r = playMatch({ map: 'desert', factions: ['men', 'dwarves'], difficulty: 'normal', seed: 2 });
  for (const p of r.players) {
    for (const type of COMMAND_KINDS) assert.ok((p.commands[type] || 0) > 0, `seat ${p.id} never sent ${type}`);
  }
  assert.ok(r.players.every((p) => p.actionsUsed > 0));
  // Call to Arms only goes where Men have something within shouting distance.
  assert.equal(r.players[0].refused.range || 0, 0);
});

test('bots march in waves, take zones, defend, and build in the zones they take', () => {
  const game = make('desert', { factions: ['woodland', 'orcs'], seed: 4 });
  const log = watch(game);
  const bots = createBots(game);
  const marches = [];
  let captured = 0, zoneBuild = 0;
  const dt = 1 / 30;
  while (game.phase !== 'over' && game.round <= 6) {
    game.step(dt);
    bots.step(dt);
    for (const e of game.takeEvents()) {
      if (e.type === 'march') marches.push(e);
      if (e.type === 'captured') captured++;
      if (e.type === 'build' && game.zones[game.buildingById(e.building).zone].home === null) zoneBuild++;
    }
  }
  assert.ok(marches.length >= 4, 'several waves went out');
  // A wave is a crowd, not a dribble: parties march with several units in them.
  const sizes = [];
  for (const b of bots.brains.values()) for (const n of b.notes) {
    const m = /with (\d+) \(wave/.exec(n.text);
    if (m) sizes.push(Number(m[1]));
  }
  assert.ok(sizes.length >= 4 && sizes.every((n) => n >= 4), `waves of ${sizes.join(', ')}`);
  // No wave before the first minute: nobody gets rushed while finding the buttons.
  const first = log.find((c) => c.type === 'march' && c.ok);
  assert.ok(first && first.t > 60, `the first march came at ${first && first.t.toFixed(0)} s`);
  assert.ok(captured >= 1, 'somebody took the middle');
  assert.ok(zoneBuild >= 1, 'and built in it');
  assert.ok(log.some((c) => c.type === 'order'), 'orders were given (guard, defend, or zone)');
});

test('adopt and release work on a human seat', () => {
  const game = make('desert', { kinds: ['human', 'bot'], factions: ['men', 'orcs'], seed: 9 });
  const log = watch(game);
  const bots = createBots(game);
  assert.deepEqual([...bots.brains.keys()], [1], 'only the bot seat has a brain at first');
  run(game, bots, 30);
  assert.equal(log.filter((c) => c.id === 0).length, 0, 'nobody drives the person yet');

  const brain = bots.adopt(0, { difficulty: 'hard' });
  assert.ok(brain && bots.brains.get(0) === brain);
  assert.equal(brain.difficulty, 'hard');
  assert.equal(game.players[0].kind, 'human', 'adopting does not change who the seat belongs to');
  run(game, bots, 150);
  const mine = log.filter((c) => c.id === 0);
  assert.ok(mine.some((c) => c.type === 'build' && c.ok), 'the adopted seat builds');
  assert.ok(mine.some((c) => c.type === 'recruit' && c.ok), 'and recruits');
  assert.ok(typeof brain.plan === 'string' && brain.plan.length > 0);

  // In the intermission it picks for the person too, at once, without waiting for the clock.
  game.skipTo('intermission');
  bots.step(1 / 30);
  assert.equal(game.players[0].picked, true);
  game.skipTo('fight');

  assert.equal(bots.release(0), true);
  assert.equal(bots.brains.has(0), false);
  const before = log.filter((c) => c.id === 0).length;
  run(game, bots, 60);
  assert.equal(log.filter((c) => c.id === 0).length, before, 'released: it sends nothing more');
  assert.ok(log.filter((c) => c.id === 1 && c.t > 180).length > 0, 'the other bot plays on');
});

test('per-seat difficulty: each seat carries its own level, and the income and the brain follow it', () => {
  const game = make('meadow', { levels: ['hard', undefined, 'easy', 'bogus'], kinds: ['human', 'bot', 'bot', 'bot'], difficulty: 'normal', seed: 1 });
  assert.deepEqual(game.players.map((p) => p.difficulty), ['hard', 'normal', 'easy', 'normal']);
  game.step(1 / 30);
  const base = RULES.idleIncome;
  // Seat 0 is a person: no bot bonus, whatever its level says. Seat 2 is an easy bot.
  assert.ok(Math.abs(game.players[0].income - base) < 1e-9);
  assert.ok(Math.abs(game.players[1].income - base) < 1e-9);
  assert.ok(Math.abs(game.players[2].income - base * DIFFICULTY.easy.income) < 1e-9);
  assert.ok(Math.abs(game.players[3].income - base * DIFFICULTY.normal.income) < 1e-9);
  const bots = createBots(game);
  assert.equal(bots.brains.get(2).difficulty, 'easy');
  assert.equal(bots.brains.get(2).k.think, DIFFICULTY.easy.think);
  assert.equal(bots.brains.get(3).difficulty, 'normal');
  // The runner's per-seat list does the same.
  const r = playMatch({ map: 'desert', factions: ['elves'], difficulty: ['hard', 'easy'], seed: 3, options: { rounds: 1, roundTime: 20 } });
  assert.deepEqual(r.players.map((p) => p.difficulty), ['hard', 'easy']);
  // With no level of its own a seat takes the game's.
  const g2 = make('desert', { difficulty: 'hard' });
  assert.deepEqual(g2.players.map((p) => p.difficulty), ['hard', 'hard']);
});

test('a harder bot plays a quicker, bigger game than an easier one', () => {
  const game = make('desert', { levels: ['easy', 'hard'], factions: ['men'], seed: 6 });
  const log = watch(game);
  const bots = createBots(game);
  run(game, bots, 240);
  const easy = bots.brains.get(0), hard = bots.brains.get(1);
  assert.ok(hard.k.think < easy.k.think);
  assert.ok(hard.k.wave > easy.k.wave);
  const count = (id) => log.filter((c) => c.id === id && c.ok).length;
  assert.ok(count(1) > count(0), `hard sent ${count(1)} commands, easy ${count(0)}`);
  assert.ok(game.players[1].owned.mine > game.players[0].owned.mine);
});

test('styles: rush and turtle play whole games too', () => {
  assert.deepEqual(Object.keys(STYLES).sort(), ['balanced', 'rush', 'turtle']);
  const r = playMatch({ map: 'desert', factions: ['orcs', 'dwarves'], styles: ['rush', 'turtle'], seed: 8 });
  assert.deepEqual(r.errors, []);
  assert.notEqual(r.kind, 'unfinished');
  for (const p of r.players) assert.equal(p.refused.bad || 0, 0);
  const game = make('desert', { seed: 8 });
  const bots = createBots(game);
  const rush = bots.adopt(0, { style: 'rush' });
  const turtle = bots.adopt(1, { style: 'turtle' });
  assert.equal(rush.style, 'rush');
  assert.ok(rush.k.firstWave < turtle.k.firstWave);
  assert.equal(bots.adopt(0, { style: 'nonsense' }).style, 'balanced');
});

test('bots.step is cheap', () => {
  const game = make('volcano', { difficulty: 'hard', seed: 2 });
  const bots = createBots(game);
  let ms = 0, calls = 0;
  const dt = 1 / 30;
  while (game.phase !== 'over' && game.time < 600) {
    game.step(dt);
    const t = performance.now();
    bots.step(dt);
    ms += performance.now() - t;
    calls++;
    game.takeEvents();
  }
  const each = ms / calls;
  assert.ok(each < 0.05, `six hard bots cost ${each.toFixed(4)} ms a call`);
});

test('an exiled bot keeps playing from its host keep', () => {
  const game = make('meadow', { seed: 4, factions: ['men', 'elves', 'orcs', 'dwarves'] });
  const log = watch(game);
  const bots = createBots(game);
  run(game, bots, 150);
  const p = game.players[2];
  const keep = game.buildingById(p.keep);
  raze(game, keep, 0);
  game.step(1 / 30);
  assert.equal(p.exiled, true);
  assert.equal(p.alive, true);
  assert.equal(p.home, game.players[3].keep, 'its parties come out of the friend\'s keep');
  const t0 = game.time;
  run(game, bots, 200);
  if (game.phase === 'over') return; // the friend fell too; nothing more to see
  const after = log.filter((c) => c.id === 2 && c.t > t0 && c.ok);
  assert.ok(after.some((c) => c.type === 'recruit'), 'it still recruits');
  assert.ok(after.some((c) => c.type === 'march' || c.type === 'order'), 'and still sends its parties out');
  assert.equal(log.filter((c) => c.id === 2 && c.reason === 'bad').length, 0);
});

test('a bot knocked out of the game goes quiet, and nobody sends commands after the end', () => {
  const r = playMatch({ map: 'snow', factions: ['men', 'orcs', 'elves'], difficulty: 'hard', seed: 3 });
  assert.notEqual(r.kind, 'unfinished');
  for (const p of r.players) assert.equal(p.refused.dead || 0, 0, `seat ${p.id} kept talking after it was out`);
  for (const p of r.players) assert.equal(p.refused.phase || 0, 0, `seat ${p.id} spoke out of turn`);
});

test('the runner drives a seat with a driver function, as a person, and picks for it if it forgets', () => {
  let steps = 0;
  const lazy = () => ({ step() { steps++; } });
  const r = playMatch({ map: 'desert', factions: ['men', 'orcs'], drivers: [lazy, null], seed: 4, maxMinutes: 9 });
  assert.equal(r.players[0].kind, 'human');
  assert.equal(r.players[1].kind, 'bot');
  assert.ok(steps > 1000);
  assert.ok(Object.keys(r.players[0].upgrades).length >= 1, 'the forgetful seat still got cards');
  assert.equal(r.players[0].commands.pick > 0, true);
  // A lazy person loses to a bot, sooner or later.
  if (r.kind !== 'unfinished') assert.equal(r.winner, 1);
});

test('the runner catches errors instead of falling over', () => {
  const broken = () => ({ step() { throw new Error('a deliberate wobble'); } });
  const r = playMatch({ map: 'desert', factions: ['men'], drivers: [broken, null], seed: 1, maxMinutes: 1 });
  assert.ok(r.errors.length > 0);
  assert.match(r.errors[0], /deliberate wobble/);
});

test('a bot at its pop cap still marches, whichever attack party is the full one', () => {
  // Knights are pop 2, so 12 in one party and 3 in the other fill the cap, and neither can grow.
  // Rich and capped, the brain wants one big wave of both. It must not wait for it forever.
  for (const [full, small] of [[1, 2], [2, 1]]) {
    const game = make('desert', { kinds: ['human', 'bot'], factions: ['men'], difficulty: 'hard', seed: 5 });
    game.unlock(1, 'all');
    game.grant(1, 5000);
    const buy = (unit, party, n) => { for (let k = 0; k < n; k++) assert.ok(game.command(1, { type: 'recruit', unit, party }).ok); };
    buy('knight', full, 6); buy('conscript', full, 6);
    buy('conscript', small, 3);
    buy('knight', 0, 4); buy('conscript', 0, 1);
    const p = game.players[1];
    assert.equal(p.pop, p.popCap, 'the cap is reached');
    const log = watch(game);
    const bots = createBots(game, { tune: { firstWave: 0 } });
    run(game, bots, 120);
    const march = log.find((c) => c.id === 1 && c.type === 'march' && c.ok);
    assert.ok(march, `with party ${'BYX'[full]} full, it sent nobody in 120 s (plan: ${bots.brains.get(1).plan})`);
  }
});

test('with a ram unlocked, a bot still fields catapults, since the two do different jobs', () => {
  // Everything unlocked and money no object. The brain only fills its parties, against an army it
  // remembers as a usual mix.
  const tune = { firstWave: 1e9, zoneFrom: 1e9, wave: 12, waveGrow: 0, hold: 6, maxMines: 1, maxBarracks: 0, towerCap: 0, push: false, feed: false };
  const army = { total: 15, ranged: 0.35, mounted: 0.04, siege: 0.08, melee: 0.53, pikes: 0.02 };
  const counts = {};
  for (const faction of FACTIONS6) {
    const game = make('desert', { kinds: ['human', 'bot'], factions: ['men', faction], seed: 3 });
    const bots = createBots(game, { tune });
    const brain = bots.brains.get(1);
    game.unlock(1, 'all');
    game.grant(1, 20000);
    for (let t = 0; t < 90 && game.phase === 'fight'; t++) { brain.seen = { ...army }; run(game, bots, 1); }
    counts[faction] = { ram: 0, catapult: 0 };
    for (const pt of game.players[1].parties) for (const key of pt.reserve) if (key in counts[faction]) counts[faction][key]++;
  }
  const total = (key) => Object.values(counts).reduce((n, c) => n + c[key], 0);
  assert.ok(total('ram') > 0, 'rams are bought');
  assert.ok(total('catapult') > 0, `catapults are bought too: ${JSON.stringify(counts)}`);
});

test('a bot does not take an unlock card for a unit it would never buy', () => {
  // Against an army all of pikes, riders are a poor buy next to Militia, by far more than the dice
  // in its unit choice can make up. So the card is worth less than a plain boost.
  for (let seed = 1; seed <= 8; seed++) {
    const game = make('desert', { kinds: ['human', 'bot'], factions: ['orcs', 'men'], difficulty: 'hard', seed });
    const bots = createBots(game);
    bots.brains.get(1).seen = { total: 15, ranged: 0, mounted: 0, siege: 0, melee: 1, pikes: 1 };
    game.skipTo('intermission');
    const p = game.players[1];
    p.offers = ['u_cavalry', 'b_blades', 'b_armor'];
    bots.step(1 / 30);
    assert.equal(p.picked, true);
    assert.ok(!p.unlocked.cavalry, `seed ${seed}: it took riders it would never buy`);
  }
});

// A desert game where, after 100 s, a crowd of big orcs stands in front of the bot's keep (seat 1,
// hard Men) and will not go away. The bot is rich. Gives { game, bots, go }.
function ogresAtTheGate(seed) {
  const game = make('desert', { kinds: ['human', 'bot'], factions: ['orcs', 'men'], difficulty: 'hard', seed });
  const bots = createBots(game);
  const go = (seconds) => run(game, bots, seconds);
  go(100);
  const keep = game.buildingById(game.players[1].keep);
  for (let k = 0; k < 14; k++) {
    const x = keep.x - 160 + (k % 7) * 55, y = keep.y + 400 + Math.floor(k / 7) * 50;
    holdAt(game, spawnUnit(game, 0, 'ogre', x, y), x, y);
  }
  game.grant(1, 4000);
  return { game, bots, go };
}

test('a bot does not build where an enemy crowd stands', () => {
  for (const seed of [1, 2, 3]) {
    const { game, go } = ogresAtTheGate(seed);
    const bad = [];
    const command = game.command;
    game.command = (id, cmd) => {
      const res = command(id, cmd);
      if (id === 1 && cmd.type === 'build' && res.ok) {
        const s = game.spots[cmd.spot];
        const near = game.units.filter((u) => !u.dead && u.owner === 0 && Math.hypot(u.x - s.x, u.y - s.y) < 350).length;
        if (near >= 3) bad.push(`${cmd.kind} on spot ${cmd.spot} with ${near} ogres near`);
      }
      return res;
    };
    go(30);
    assert.deepEqual(bad, [], `seed ${seed}`);
  }
});

test('a party fighting off attackers is not ordered to the same spot again and again', () => {
  // Each order takes every member off what it is hitting, so new defenders wait and come out together.
  for (const seed of [1, 2]) {
    const { game, go } = ogresAtTheGate(seed);
    const last = new Map();
    let again = 0;
    const command = game.command;
    game.command = (id, cmd) => {
      if (id !== 1 || cmd.type !== 'order' || cmd.party === null) return command(id, cmd);
      const fighting = game.units.some((u) => !u.dead && u.owner === 1 && u.party === cmd.party && u.tgt);
      const res = command(id, cmd);
      if (res.ok) {
        const prev = last.get(cmd.party);
        if (prev && fighting && game.time - prev.t < 6 && Math.hypot(prev.x - cmd.x, prev.y - cmd.y) < 140) again++;
        last.set(cmd.party, { x: cmd.x, y: cmd.y, t: game.time });
      }
      return res;
    };
    go(40);
    assert.equal(again, 0, `seed ${seed}: re-ordered a fighting party to the same spot ${again} times`);
  }
});

// A desert game where the bot (seat 1, hard Men) has just taken the middle zone with one lone unit.
// Nobody guards it and it has no tower, so the brain does not call it safe, but no enemy is near.
function quietMiddle(seed) {
  const game = make('desert', { kinds: ['human', 'bot'], factions: ['orcs', 'men'], difficulty: 'hard', seed });
  const middle = game.zones.find((z) => z.home === null);
  holdAt(game, spawnUnit(game, 1, 'conscript', middle.x, middle.y), middle.x, middle.y);
  const bots = createBots(game);
  const go = (seconds) => run(game, bots, seconds);
  for (let k = 0; k < 20 && middle.owner !== 1; k++) go(0.5);
  assert.equal(middle.owner, 1, 'the bot took the middle');
  return { game, bots, middle, go };
}

test('a rich bot puts a first tower on a quiet zone it owns, guarded or not', () => {
  // The tower is what makes a zone safe, so it cannot wait for the zone to be safe first.
  for (const seed of [1, 2, 3]) {
    const { game, middle, go } = quietMiddle(seed);
    game.grant(1, 3000);
    go(30);
    const tower = game.buildings.find((bd) => !bd.dead && bd.owner === 1 && bd.kind === 'tower' && bd.zone === middle.index);
    assert.ok(tower, `seed ${seed}: no tower in ${middle.name}`);
  }
});

test('a bot does not take the special building card when the only free spots are where it will not build', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { game, bots, go } = quietMiddle(seed);
    go(1);
    // Fill every free spot at home, so only the middle has room.
    game.grant(1, 5000);
    for (const s of game.spots) {
      if (game.zones[s.zone].home === 1 && game.canBuild(1, s.index)) assert.ok(game.command(1, { type: 'build', kind: 'mine', spot: s.index }).ok);
    }
    assert.ok(game.spots.some((s) => game.canBuild(1, s.index)), 'free spots in the middle');
    game.skipTo('intermission');
    const p = game.players[1];
    p.offers = ['u_building', 'b_blades', 'b_armor'];
    bots.step(1 / 30);
    assert.equal(p.picked, true);
    assert.ok(!p.unlocked.special, `seed ${seed}: it took a building with nowhere it would put it`);
  }
});

test('bots.js keeps the rules clean: no clock, no Math.random, no DOM', () => {
  const src = readFileSync(new URL('../src/sim/bots.js', import.meta.url), 'utf8');
  const code = src.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
  for (const word of ['Math.random', 'Date', 'performance', 'window', 'document']) assert.ok(!code.includes(word), `bots.js uses ${word}`);
});
