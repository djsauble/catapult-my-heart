// The balance tool. It plays the game thousands of times with no screen, and says what looks
// lopsided. Bots playing bots are a poor guide to how people play, so it also plays scripted
// people (tools/strategies.mjs) against the bots: a rusher, a turtle, a small child, and others.
//
//   node tools/balance.mjs <probe>[,<probe>...] [options]
//   npm run balance                      every probe at a modest size, in about a minute
//   npm run balance -- factions --games 20
//
// Probes:
//   factions  Every faction against every other, 1 against 1 on the desert, both seats. The win
//             matrix, each faction's win share with a rough 95% interval, and the most lopsided pairings.
//   mirror    The same faction in every seat, on each map: is a seat or a side favored?
//   teams     The 2 against 2, three-way, and 3 against 3 maps with random factions. Win share per
//             faction when present, per seat, and per side.
//   ladder    Hard against normal, normal against easy, and hard against easy. Mirror factions on
//             the desert, both seats, and on one team map.
//   styles    Every strategy (and mass:<key> for every unit) as seat 0 on the desert against a bot
//             at each level. Then rush, turtle, boom, and parent against one another.
//   pacing    Bots on every map: how long games last, how they end, when the first keep is hit,
//             when the first building falls, money, the pop cap, and how often actions are used.
//   usage     Over the factions probe's games: what is bought, built, and picked, per faction,
//             and how the winners' cards differ from the losers'. Flags anything never used.
//   units     Staged fights on a flat road, equal money's worth of one unit against another, for
//             every pair. Then how much of each it takes to knock down a Watch Tower and a keep.
//   all       Every probe at a modest size. With --out <dir>, writes report.txt and report.json there.
//
// Options:
//   --games N         games (or fights) per cell, overriding each probe's own size. Or one probe at
//                     a time: --games styles=24,vs=12 (vs is styles' strategy-against-strategy part)
//   --maps a,b        narrow the maps (mirror, teams, ladder's team map, pacing)
//   --factions a,b    narrow the factions
//   --difficulty L    the bots' level (default normal). styles plays all three unless this is given.
//   --strategies a,b  narrow the styles probe
//   --budget N        money's worth on each side in the units probe's fights (default 800)
//   --dt S            the step, in seconds (default 1/30)
//   --seed N          the first seed (default 1)
//   --workers N       how many games at once (default: the smaller of 8 and the cores less 4). 0 runs in-line.
//   --json FILE       also write everything to a JSON file
//   --out DIR         for 'all': write report.txt and report.json into DIR
//   --minutes M       give up on a game after M minutes of game time (default 40)
//   --rounds R, --round-time S   shorter games, for quick looks and tests
//
// It is deterministic: the same command gives the same numbers, however many workers there are.
// A progress line goes to stderr. Every table says how many games it stands on, and games that
// did not finish or had errors are counted and shown, never hidden.
//
// As a module: runProbes(names, options) gives { text, data }. runPool(jobs, { workers }) plays a
// list of jobs (see tools/balance-worker.mjs). PROBES and PROBE_ORDER list the probes.
import { Worker } from 'node:worker_threads';
import os from 'node:os';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FACTIONS, FACTION_ORDER, UPGRADES, UPGRADE_ORDER, DIFFICULTY_ORDER, UNIT_KEYS } from '../src/sim/config.js';
import { MAPS, MAP_ORDER } from '../src/sim/maps.js';
import { makeRng } from '../src/sim/rng.js';
import { runJob, SIEGE_FIXED, DUEL_BUDGET } from './balance-worker.mjs';
import { STRATEGY_ORDER, BLURBS, massKeys, roleOf } from './strategies.mjs';

// ------------------------------------------------------------------------------------------------
// The pool
// ------------------------------------------------------------------------------------------------

export function defaultWorkers() {
  const cores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  return Math.max(1, Math.min(8, cores - 4));
}

// Plays every job and gives back their accounts, in job order. A job that throws comes back as
// { error }. workers 0 plays them in-line, one after another.
export function runPool(jobs, { workers = defaultWorkers(), label = 'games', progress = null } = {}) {
  const results = new Array(jobs.length);
  const t0 = Date.now();
  let done = 0;
  const tell = () => { if (progress) progress(label, done, jobs.length, (Date.now() - t0) / 1000); };
  if (!workers || workers < 1 || !jobs.length) {
    for (let i = 0; i < jobs.length; i++) {
      try { results[i] = runJob(jobs[i]); } catch (err) { results[i] = { error: String(err && err.stack ? err.stack : err) }; }
      done++;
      tell();
    }
    return Promise.resolve(results);
  }
  return new Promise((resolve) => {
    const url = new URL('./balance-worker.mjs', import.meta.url);
    let next = 0, live = 0, falls = 0;
    const finish = () => {
      // Anything never played (every worker kept falling over) is marked, not dropped.
      for (let i = 0; i < jobs.length; i++) if (results[i] === undefined) results[i] = { error: 'never played: the workers kept falling over' };
      resolve(results);
    };
    const start = () => {
      const w = new Worker(url);
      live++;
      let current = -1;
      const feed = () => {
        if (next < jobs.length) { current = next++; w.postMessage({ type: 'job', i: current, job: jobs[current] }); }
        else { current = -1; w.terminate(); }
      };
      w.on('message', (msg) => {
        results[msg.i] = msg.error ? { error: msg.error } : msg.result;
        done++;
        tell();
        feed();
      });
      w.on('error', (err) => {
        falls++;
        if (current >= 0 && results[current] === undefined) {
          results[current] = { error: `worker: ${err && err.stack ? err.stack : err}` };
          done++;
          tell();
        }
        current = -1;
      });
      w.on('exit', () => {
        live--;
        if (next < jobs.length && falls <= workers * 3) start();
        else if (live === 0) finish();
      });
      feed();
    };
    for (let k = 0; k < Math.min(workers, jobs.length); k++) start();
  });
}

// ------------------------------------------------------------------------------------------------
// Little helpers: seeds, sums, and tables
// ------------------------------------------------------------------------------------------------

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// A game's seed, from the first seed and a few labels. The same labels give the same seed, so
// two cells that share a game number share a seed, which keeps comparisons fair.
export function seedFor(base, ...parts) {
  let h = Math.imul(hash(parts.join(':')) ^ Math.imul(base >>> 0, 2246822519), 3266489917) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h % 2147483646) + 1;
}

// A rough 95% interval for a share (Wilson's). k may be fractional: a draw counts half.
export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = k / n, z2 = z * z, d = 1 + z2 / n;
  const c = (p + z2 / (2 * n)) / d;
  const h = (z * Math.sqrt(Math.max(0, p * (1 - p) / n + z2 / (4 * n * n)))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

const pct = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '-' : `${Math.round(x * 100)}%`);
const span = ([lo, hi]) => `${pct(lo)} to ${pct(hi)}`;
const clock = (s) => (s === null || s === undefined || !Number.isFinite(s) ? '-' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
const num = (x, places = 1) => (x === null || x === undefined || !Number.isFinite(x) ? '-' : x.toFixed(places));
const sum = (xs) => xs.reduce((s, x) => s + x, 0);
const mean = (xs) => (xs.length ? sum(xs) / xs.length : null);
function quantile(xs, q) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const at = (s.length - 1) * q, lo = Math.floor(at), hi = Math.ceil(at);
  return s[lo] + (s[hi] - s[lo]) * (at - lo);
}
const median = (xs) => quantile(xs, 0.5);

// A plain text table. The first `left` columns line up on the left, the rest on the right.
function grid(head, rows, left = 1) {
  const all = [head, ...rows].map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c))));
  const w = head.map((_, c) => Math.max(...all.map((r) => (r[c] || '').length)));
  return all.map((r) => r.map((cell, c) => (c < left ? (cell || '').padEnd(w[c]) : (cell || '').padStart(w[c]))).join('  ').trimEnd()).join('\n');
}

const SHORT = { elves: 'elv', dwarves: 'dwa', men: 'men', orcs: 'orc', woodland: 'woo', elementals: 'ele' };
const unitLabel = (faction, key) => `${SHORT[faction] || faction}:${key}`;

const good = (g) => g && !g.error;
const done = (g) => good(g) && g.kind !== 'unfinished';
// What a team scored in a finished game: 1 for a win, a half for a draw, 0 for a loss.
const scoreFor = (g, team) => (g.winner === null ? 0.5 : g.winner === team ? 1 : 0);

function tally(games) {
  const t = { games: games.length, conquest: 0, time: 0, draw: 0, unfinished: 0, withErrors: 0, crashed: 0, errors: [] };
  for (const g of games) {
    if (!good(g)) { t.crashed++; if (g && g.error) t.errors.push(g.error); continue; }
    t[g.kind] = (t[g.kind] || 0) + 1;
    if (g.errors > 0) { t.withErrors++; if (g.error) t.errors.push(g.error); }
  }
  return t;
}
function standsOn(t, what = 'games') {
  const crashed = t.crashed ? `, and ${t.crashed} that fell over before the end` : '';
  return `Stands on ${t.games} ${what}: ${t.conquest} by conquest, ${t.time} on time, ${t.draw} drawn, ${t.unfinished} unfinished, ${t.withErrors} with errors${crashed}.`;
}
function errorNotes(t) {
  if (!t.errors.length) return [];
  const seen = new Map();
  for (const e of t.errors) {
    const line = String(e).split('\n')[0].slice(0, 200);
    seen.set(line, (seen.get(line) || 0) + 1);
  }
  return ['', `Errors (${t.errors.length}), first lines:`, ...[...seen].slice(0, 6).map(([line, n]) => `  ${n} x ${line}`)];
}

// Wins, draws, and losses, and the share (a draw counts half).
function wdl() { return { w: 0, d: 0, l: 0, n: 0 }; }
function addScore(r, s) { r.n++; if (s === 1) r.w++; else if (s === 0) r.l++; else r.d++; }
const share = (r) => (r.n ? (r.w + r.d / 2) / r.n : null);
const interval = (r) => wilson(r.w + r.d / 2, r.n);

// The ends of a seat's games, as short codes: +k won by conquest, +t won on time, -k and -t lost
// those ways, = a draw, ? unfinished.
function endsOf(games, team = 0) {
  const c = { '+k': 0, '+t': 0, '-k': 0, '-t': 0, '=': 0, '?': 0, '!': 0 };
  for (const g of games) {
    if (!good(g)) { c['!']++; continue; }
    if (g.kind === 'unfinished') c['?']++;
    else if (g.winner === null) c['=']++;
    else c[`${g.winner === team ? '+' : '-'}${g.kind === 'conquest' ? 'k' : 't'}`]++;
  }
  return Object.entries(c).filter(([, n]) => n).map(([k, n]) => `${k}${n}`).join(' ');
}

// ------------------------------------------------------------------------------------------------
// The context every probe gets
// ------------------------------------------------------------------------------------------------

const SIZES = {   // [full, modest]: games per cell, unless --games says otherwise
  factions: [20, 6], mirror: [20, 4], teams: [60, 20], ladder: [6, 2], styles: [24, 6], vs: [12, 3], pacing: [30, 8], units: [1, 1],
};

// --games 12 sets every probe's size. --games styles=24,vs=12 sets just those.
function parseGames(v) {
  if (v === undefined || v === null || v === true) return {};
  if (typeof v === 'number') return v > 0 ? { all: Math.floor(v) } : {};
  const out = {};
  for (const part of String(v).split(',')) {
    const [a, b] = part.split('=');
    if (b === undefined) { if (Number(a) > 0) out.all = Math.floor(Number(a)); }
    else if (Number(b) > 0) {
      if (!SIZES[a.trim()]) throw new Error(`There is no probe size called ${a.trim()}. Try ${Object.keys(SIZES).join(', ')}.`);
      out[a.trim()] = Math.floor(Number(b));
    }
  }
  return out;
}

function makeContext(o = {}) {
  const factions = o.factions && o.factions.length ? o.factions : FACTION_ORDER;
  for (const f of factions) if (!FACTIONS[f]) throw new Error(`There is no faction called ${f}.`);
  const maps = o.maps && o.maps.length ? o.maps : null;
  if (maps) for (const m of maps) if (!MAPS[m]) throw new Error(`There is no map called ${m}.`);
  const levels = o.difficulty ? String(o.difficulty).split(',') : null;
  if (levels) for (const l of levels) if (!DIFFICULTY_ORDER.includes(l)) throw new Error(`There is no level called ${l}.`);
  const options = {};
  if (o.rounds) options.rounds = Number(o.rounds);
  if (o.roundTime) options.roundTime = Number(o.roundTime);
  const ctx = {
    seed: Number.isFinite(Number(o.seed)) ? Number(o.seed) : 1,
    dt: Number(o.dt) > 0 ? Number(o.dt) : 1 / 30,
    minutes: Number(o.minutes) > 0 ? Number(o.minutes) : 40,
    games: parseGames(o.games),
    modest: !!o.modest,
    factions, maps, levels,
    difficulty: levels ? levels[0] : 'normal',
    strategies: o.strategies && o.strategies.length ? o.strategies : null,
    options,
    budget: Number(o.budget) > 0 ? Number(o.budget) : DUEL_BUDGET,
    workers: o.workers === undefined || o.workers === null ? defaultWorkers() : Math.max(0, Math.floor(Number(o.workers))),
    progress: o.progress || null,
    cache: {},
  };
  ctx.size = (name) => ctx.games[name] ?? ctx.games.all ?? SIZES[name][ctx.modest ? 1 : 0];
  ctx.match = (spec) => ({ type: 'match', dt: ctx.dt, maxMinutes: ctx.minutes, options: ctx.options, ...spec });
  ctx.run = (jobs, label) => runPool(jobs, { workers: ctx.workers, label, progress: ctx.progress });
  ctx.randomFactions = (seed, n) => { const rng = makeRng(seed); return Array.from({ length: n }, () => factions[rng.int(factions.length)]); };
  ctx.setup = () => {
    const bits = [`seed ${ctx.seed}`, `step ${ctx.dt === 1 / 30 ? '1/30' : num(ctx.dt, 4)} s`];
    if (ctx.options.rounds) bits.push(`${ctx.options.rounds} rounds`);
    if (ctx.options.roundTime) bits.push(`${ctx.options.roundTime} s rounds`);
    if (ctx.minutes !== 40) bits.push(`games stopped after ${ctx.minutes} minutes`);
    return bits.join(', ');
  };
  return ctx;
}

// Which teams a map has, and the seats on each.
function sidesOf(mapId) {
  const sides = new Map();
  MAPS[mapId].slots.forEach((s, i) => sides.set(s.team, [...(sides.get(s.team) || []), i]));
  return [...sides.entries()].sort((a, b) => a[0] - b[0]);
}
const sideName = (mapId, team) => {
  const seats = sidesOf(mapId).find(([t]) => t === team)[1];
  return seats.length === 1 ? `seat ${seats[0]}` : `side ${team} (seats ${seats.join(', ')})`;
};

// ------------------------------------------------------------------------------------------------
// factions
// ------------------------------------------------------------------------------------------------

function factionPairs(ctx) {
  const fs = ctx.factions;
  const out = [];
  for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) out.push([fs[i], fs[j]]);
  return out;
}

async function factionGames(ctx) {
  if (ctx.cache.factions) return ctx.cache.factions;
  if (ctx.factions.length < 2) throw new Error('The factions probe needs at least two factions.');
  const N = ctx.size('factions');
  const jobs = [];
  for (const [a, b] of factionPairs(ctx)) {
    for (const flip of [0, 1]) {
      for (let g = 0; g < N; g++) {
        jobs.push(ctx.match({ map: 'desert', factions: flip ? [b, a] : [a, b], levels: ctx.difficulty, seed: seedFor(ctx.seed, 'factions', g) }));
      }
    }
  }
  ctx.cache.factions = await ctx.run(jobs, 'factions');
  return ctx.cache.factions;
}

async function factionsProbe(ctx) {
  const games = await factionGames(ctx);
  const fs = ctx.factions;
  const N = ctx.size('factions');
  const cell = Object.fromEntries(fs.map((a) => [a, Object.fromEntries(fs.map((b) => [b, wdl()]))]));
  const overall = Object.fromEntries(fs.map((a) => [a, wdl()]));
  const seat0 = wdl();
  for (const g of games) {
    if (!done(g)) continue;
    const [a, b] = g.factions;
    const s = scoreFor(g, 0);
    addScore(cell[a][b], s); addScore(cell[b][a], 1 - s);
    addScore(overall[a], s); addScore(overall[b], 1 - s);
    addScore(seat0, s);
  }
  const t = tally(games);
  const lines = [];
  lines.push(`FACTIONS: who beats whom, one on one, on the desert (The Long Way Round), ${ctx.difficulty} bots in both seats.`);
  lines.push(`${N} seed${N === 1 ? "" : "s"} for each pairing and seat, ${2 * N} games a pairing. ${ctx.setup()}.`);
  lines.push(standsOn(t));
  lines.push('');
  lines.push(`Win share of the row against the column, over both seats. A draw counts half. ${2 * N} games a cell.`);
  lines.push(grid(['', ...fs], fs.map((a) => [a, ...fs.map((b) => (a === b ? '-' : pct(share(cell[a][b]))))])));
  lines.push('');
  lines.push('Each faction over all its games:');
  lines.push(grid(['faction', 'games', 'won', 'drew', 'lost', 'share', '95% interval'],
    fs.map((f) => { const r = overall[f]; return [f, r.n, r.w, r.d, r.l, pct(share(r)), span(interval(r))]; })));
  const pairs = factionPairs(ctx).map(([a, b]) => ({ a, b, r: cell[a][b] })).filter((x) => x.r.n);
  pairs.sort((x, y) => Math.abs(share(y.r) - 0.5) - Math.abs(share(x.r) - 0.5) || (x.a + x.b).localeCompare(y.a + y.b));
  lines.push('');
  lines.push('The most lopsided pairings:');
  for (const { a, b, r } of pairs.slice(0, 3)) {
    const [hi, lo, rr] = share(r) >= 0.5 ? [a, b, r] : [b, a, cell[b][a]];
    lines.push(`  ${hi} beat ${lo} ${rr.w + rr.d / 2} of ${rr.n} (${pct(share(rr))}, 95%: ${span(interval(rr))}).`);
  }
  lines.push('');
  lines.push(`Seat 0 (the bottom of the map) won ${pct(share(seat0))} of the finished games (95%: ${span(interval(seat0))}).`);
  lines.push(...errorNotes(t));
  return {
    name: 'factions', text: lines.join('\n'),
    data: {
      size: N, map: 'desert', difficulty: ctx.difficulty, tally: { ...t, errors: t.errors.slice(0, 20) },
      matrix: cell, overall: Object.fromEntries(fs.map((f) => [f, { ...overall[f], share: share(overall[f]), interval: interval(overall[f]) }])),
      seat0: { ...seat0, share: share(seat0), interval: interval(seat0) },
      lopsided: pairs.slice(0, 3).map(({ a, b, r }) => ({ a, b, share: share(r), n: r.n })),
      games,
    },
  };
}

// ------------------------------------------------------------------------------------------------
// mirror
// ------------------------------------------------------------------------------------------------

async function mirrorProbe(ctx) {
  const maps = ctx.maps || MAP_ORDER;
  const fs = ctx.factions;
  const N = ctx.size('mirror');
  const jobs = [];
  for (const map of maps) for (const f of fs) for (let g = 0; g < N; g++) {
    jobs.push(ctx.match({ map, factions: [f], levels: ctx.difficulty, seed: seedFor(ctx.seed, 'mirror', map, g) }));
  }
  const games = await ctx.run(jobs, 'mirror');
  const lines = [];
  lines.push(`MIRROR: the same faction in every seat, ${ctx.difficulty} bots. Is a seat or a side favored?`);
  lines.push(`${N} games for each faction on each map. ${ctx.setup()}.`);
  const data = { size: N, maps: {} };
  const t = tally(games);
  lines.push(standsOn(t));
  for (const map of maps) {
    const mine = games.filter((g, i) => jobs[i].map === map);
    const sides = sidesOf(map);
    const fair = 1 / sides.length;
    const by = Object.fromEntries(fs.map((f) => [f, Object.fromEntries(sides.map(([team]) => [team, wdl()]))]));
    const all = Object.fromEntries(sides.map(([team]) => [team, wdl()]));
    for (const g of mine) {
      if (!done(g)) continue;
      for (const [team] of sides) {
        // A draw on a three-way map is shared three ways, so it counts a third, not a half.
        const s = g.winner === null ? fair : g.winner === team ? 1 : 0;
        for (const r of [by[g.factions[0]][team], all[team]]) { r.n++; if (s === 1) r.w++; else if (s === 0) r.l++; else r.d++; }
      }
    }
    const tm = tally(mine);
    lines.push('');
    lines.push(`${MAPS[map].name} (${map}, ${MAPS[map].mode}). ${standsOn(tm)} A fair share is ${pct(fair)}.`);
    const shareOf = (r) => (r.n ? (r.w + r.d * fair) / r.n : null);
    lines.push(grid(['faction', ...sides.map(([team]) => sideName(map, team))],
      [...fs.map((f) => [f, ...sides.map(([team]) => pct(shareOf(by[f][team])))]),
        ['all', ...sides.map(([team]) => `${pct(shareOf(all[team]))} (${span(wilson(all[team].w + all[team].d * fair, all[team].n))})`)]]));
    const flagged = sides.filter(([team]) => { const [lo, hi] = wilson(all[team].w + all[team].d * fair, all[team].n); return lo > fair || hi < fair; });
    for (const [team] of flagged) lines.push(`  Lopsided: ${sideName(map, team)} wins ${pct(shareOf(all[team]))}, and the interval leaves out ${pct(fair)}.`);
    data.maps[map] = { tally: { ...tm, errors: tm.errors.slice(0, 5) }, fair, sides: Object.fromEntries(sides.map(([team, seats]) => [team, { seats, ...all[team], share: shareOf(all[team]) }])), byFaction: by };
  }
  lines.push(...errorNotes(t));
  data.games = games;
  return { name: 'mirror', text: lines.join('\n'), data };
}

// ------------------------------------------------------------------------------------------------
// teams
// ------------------------------------------------------------------------------------------------

async function teamsProbe(ctx) {
  const maps = (ctx.maps || MAP_ORDER).filter((m) => MAPS[m].slots.length > 2);
  const N = ctx.size('teams');
  const jobs = [];
  for (const map of maps) for (let g = 0; g < N; g++) {
    const seed = seedFor(ctx.seed, 'teams', map, g);
    jobs.push(ctx.match({ map, factions: ctx.randomFactions(seedFor(ctx.seed, 'teams-factions', map, g), MAPS[map].slots.length), levels: ctx.difficulty, seed }));
  }
  const games = await ctx.run(jobs, 'teams');
  const t = tally(games);
  const lines = [];
  lines.push(`TEAMS: the bigger maps with random factions in every seat, ${ctx.difficulty} bots.`);
  lines.push(`${N} games on each map. ${ctx.setup()}.`);
  lines.push(standsOn(t));
  const data = { size: N, maps: {} };
  for (const map of maps) {
    const mine = games.filter((g, i) => jobs[i].map === map);
    const sides = sidesOf(map);
    const fair = 1 / sides.length;
    const n = MAPS[map].slots.length;
    const seat = Array.from({ length: n }, wdl);
    const side = Object.fromEntries(sides.map(([team]) => [team, wdl()]));
    const fac = Object.fromEntries(ctx.factions.map((f) => [f, wdl()]));
    const add = (r, s) => { r.n++; if (s === 1) r.w++; else if (s === 0) r.l++; else r.d++; };
    for (const g of mine) {
      if (!done(g)) continue;
      const s = (team) => (g.winner === null ? fair : g.winner === team ? 1 : 0);
      for (const [team] of sides) add(side[team], s(team));
      g.players.forEach((p, i) => { add(seat[i], s(p.team)); add(fac[p.faction], s(p.team)); });
    }
    const shareOf = (r) => (r.n ? (r.w + r.d * fair) / r.n : null);
    const iv = (r) => wilson(r.w + r.d * fair, r.n);
    const tm = tally(mine);
    lines.push('');
    lines.push(`${MAPS[map].name} (${map}, ${MAPS[map].mode}). ${standsOn(tm)} A fair share is ${pct(fair)}.`);
    if (sides.some(([, seats]) => seats.length > 1)) {
      lines.push('By side:');
      lines.push(grid(['side', 'games', 'share', '95% interval'], sides.map(([team]) => [sideName(map, team), side[team].n, pct(shareOf(side[team])), span(iv(side[team]))])));
    }
    lines.push('By seat:');
    lines.push(grid(['seat', 'team', 'games', 'share', '95% interval'], seat.map((r, i) => [`seat ${i}`, MAPS[map].slots[i].team, r.n, pct(shareOf(r)), span(iv(r))])));
    lines.push('By faction, when present (a seat each time it was played):');
    lines.push(grid(['faction', 'seats', 'share', '95% interval'], ctx.factions.map((f) => [f, fac[f].n, pct(shareOf(fac[f])), span(iv(fac[f]))])));
    data.maps[map] = { tally: { ...tm, errors: tm.errors.slice(0, 5) }, fair, side, seat, faction: fac };
  }
  lines.push(...errorNotes(t));
  data.games = games;
  return { name: 'teams', text: lines.join('\n'), data };
}

// ------------------------------------------------------------------------------------------------
// ladder
// ------------------------------------------------------------------------------------------------

const LADDER = [['hard', 'normal'], ['normal', 'easy'], ['hard', 'easy']];

async function ladderProbe(ctx) {
  const N = ctx.size('ladder');
  const fs = ctx.factions;
  const teamMap = (ctx.maps || ['meadow']).find((m) => MAPS[m].slots.length > 2 && sidesOf(m).length === 2) || 'meadow';
  const jobs = [];
  for (const [hi, lo] of LADDER) {
    for (const f of fs) for (const flip of [0, 1]) for (let g = 0; g < N; g++) {
      jobs.push({ ...ctx.match({ map: 'desert', factions: [f, f], levels: flip ? [lo, hi] : [hi, lo], seed: seedFor(ctx.seed, 'ladder', g) }), meta: { pair: `${hi} v ${lo}`, hard: flip ? 1 : 0 } });
    }
    // The team map: the harder level on one side, random factions mirrored across the two sides.
    const sides = sidesOf(teamMap);
    for (const flip of [0, 1]) for (let g = 0; g < N * fs.length; g++) {
      const pick = ctx.randomFactions(seedFor(ctx.seed, 'ladder-factions', teamMap, g), sides[0][1].length);
      const factions = [], levels = [];
      for (const [team, seats] of sides) seats.forEach((s, k) => { factions[s] = pick[k % pick.length]; levels[s] = (team === 0) !== !!flip ? hi : lo; });
      jobs.push({ ...ctx.match({ map: teamMap, factions, levels, seed: seedFor(ctx.seed, 'ladder', teamMap, g) }), meta: { pair: `${hi} v ${lo}`, hard: flip ? sides[1][0] : sides[0][0] } });
    }
  }
  const metas = jobs.map((j) => j.meta);
  const games = await ctx.run(jobs.map(({ meta, ...j }) => j), 'ladder');
  const t = tally(games);
  const lines = [];
  lines.push('LADDER: does the harder bot win? Bots of two levels, mirror factions.');
  lines.push(`On the desert: every faction against itself, ${N} games each way round. On ${teamMap}: the harder level on one side, random factions mirrored across, ${N * fs.length} games each way round. ${ctx.setup()}.`);
  lines.push(standsOn(t));
  const rows = [], data = { size: N, teamMap, rows: [] };
  for (const [hi, lo] of LADDER) {
    for (const map of ['desert', teamMap]) {
      const idx = games.map((g, i) => i).filter((i) => metas[i].pair === `${hi} v ${lo}` && jobs[i].map === map);
      const r = wdl(), lens = [], byF = Object.fromEntries(fs.map((f) => [f, wdl()]));
      for (const i of idx) {
        const g = games[i];
        if (!done(g)) continue;
        const s = scoreFor(g, metas[i].hard);
        addScore(r, s);
        lens.push(g.seconds);
        if (map === 'desert') addScore(byF[g.factions[0]], s);
      }
      // Seen from the harder side, whichever side that was in each game.
      const seen = idx.map((i) => (good(games[i]) ? { ...games[i], winner: games[i].winner === null ? null : games[i].winner === metas[i].hard ? 0 : 1 } : games[i]));
      rows.push([`${hi} v ${lo}`, map, idx.length, `${r.w + r.d / 2}`, pct(share(r)), span(interval(r)), clock(median(lens)), endsOf(seen, 0)]);
      data.rows.push({ pair: `${hi} v ${lo}`, map, games: idx.length, ...r, share: share(r), interval: interval(r), medianSeconds: median(lens), byFaction: map === 'desert' ? byF : undefined });
    }
  }
  lines.push('');
  lines.push(grid(['pairing', 'map', 'games', 'harder won', 'share', '95% interval', 'median length', 'ends (harder side)'], rows, 2));
  lines.push('  Ends: +k won by conquest, +t won on time, -k and -t lost those ways, = drawn, ? unfinished.');
  lines.push('');
  lines.push('On the desert, by faction (the harder side\'s share):');
  lines.push(grid(['pairing', ...fs], data.rows.filter((r) => r.map === 'desert').map((r) => [r.pair, ...fs.map((f) => pct(share(r.byFaction[f])))])));
  lines.push(...errorNotes(t));
  data.games = games;
  data.meta = metas;
  return { name: 'ladder', text: lines.join('\n'), data };
}

// ------------------------------------------------------------------------------------------------
// styles
// ------------------------------------------------------------------------------------------------

// The faction that owns a special unit key, or null for a common key.
function ownerOf(key) {
  for (const f of FACTION_ORDER) if (FACTIONS[f].units[key] && FACTIONS[f].units[key].base === null && FACTIONS[f].units[key].buyable) return f;
  return null;
}

function styleList(ctx) {
  if (ctx.strategies) return ctx.strategies;
  const out = [...STRATEGY_ORDER];
  for (const key of UNIT_KEYS) out.push(`mass:${key}`);
  for (const f of ctx.factions) for (const key of massKeys(f)) if (FACTIONS[f].units[key].base === null) out.push(`mass:${key}`);
  out.push('bot:normal');
  return out;
}

const VS = ['rush', 'turtle', 'boom', 'parent'];

async function stylesProbe(ctx) {
  const N = ctx.size('styles');
  const Nvs = ctx.size('vs');
  const fs = ctx.factions;
  const levels = ctx.levels || DIFFICULTY_ORDER;
  const names = styleList(ctx);
  const jobs = [], metas = [];
  for (const name of names) {
    const special = name.startsWith('mass:') ? ownerOf(name.slice(5)) : null;
    if (special && !fs.includes(special)) continue;
    for (const level of levels) for (let g = 0; g < N; g++) {
      const mineF = special || fs[g % fs.length];
      const foeF = special ? fs[g % fs.length] : fs[seedFor(ctx.seed, 'styles-foe', g) % fs.length];
      jobs.push(ctx.match({ map: 'desert', factions: [mineF, foeF], levels: [level, level], drivers: [name, null], seed: seedFor(ctx.seed, 'styles', g) }));
      metas.push({ part: 'bots', name, level, faction: special || 'any' });
    }
  }
  const vsNames = (ctx.strategies || VS).filter((n) => VS.includes(n));
  for (let i = 0; i < vsNames.length; i++) for (let j = i + 1; j < vsNames.length; j++) for (const flip of [0, 1]) for (let g = 0; g < Nvs; g++) {
    const f = fs[g % fs.length];
    const [a, b] = flip ? [vsNames[j], vsNames[i]] : [vsNames[i], vsNames[j]];
    jobs.push(ctx.match({ map: 'desert', factions: [f, f], levels: ctx.difficulty, drivers: [a, b], seed: seedFor(ctx.seed, 'styles-vs', g) }));
    metas.push({ part: 'vs', a, b });
  }
  const games = await ctx.run(jobs, 'styles');
  const t = tally(games);
  const lines = [];
  lines.push('STYLES: scripted people in seat 0 on the desert, against one bot.');
  lines.push(`${N} games for each strategy and level. The person plays every faction in turn (or the one that owns the unit,`);
  lines.push(`for a special mass:<unit>), against a bot of a seeded random faction. ${ctx.setup()}.`);
  lines.push(standsOn(t));
  lines.push('');
  lines.push(`Each cell: games won of games, the share, the median game length, and how they ended (+k won by conquest,`);
  lines.push(`+t won on time, -k and -t lost those ways, = drawn, ? unfinished, ! fell over).`);
  const rows = [], data = { size: N, sizeVs: Nvs, rows: [] };
  const cells = {};
  for (const name of names) {
    const special = name.startsWith('mass:') ? ownerOf(name.slice(5)) : null;
    if (special && !fs.includes(special)) continue;
    const row = [name, special || 'any'];
    const d = { name, faction: special || 'any', blurb: BLURBS[name] || null, levels: {} };
    for (const level of levels) {
      const mine = games.filter((g, i) => metas[i].part === 'bots' && metas[i].name === name && metas[i].level === level);
      const r = wdl();
      const lens = [];
      for (const g of mine) if (done(g)) { addScore(r, scoreFor(g, 0)); lens.push(g.seconds); }
      row.push(`${r.w + r.d / 2}/${r.n}`, pct(share(r)), clock(median(lens)), endsOf(mine, 0));
      d.levels[level] = { ...r, share: share(r), interval: interval(r), medianSeconds: median(lens), ends: endsOf(mine, 0) };
      cells[`${name}|${level}`] = d.levels[level];
    }
    rows.push(row);
    data.rows.push(d);
  }
  lines.push(grid(['strategy', 'faction', ...levels.flatMap((l) => [`${l}: won`, 'share', 'length', 'ends'])], rows, 2));
  // Things worth a second look.
  const notes = [];
  const c = (name, level) => cells[`${name}|${level}`];
  if (c('kid', 'easy')) notes.push(`A small child (kid) beat easy ${c('kid', 'easy').w} of ${c('kid', 'easy').n} times${c('kid', 'easy').w === 0 ? '. Not once. Easy should be beatable by a child.' : '.'}`);
  if (c('parent', 'normal')) notes.push(`A first-timer (parent) beat normal ${c('parent', 'normal').w} of ${c('parent', 'normal').n} times, and easy ${c('parent', 'easy') ? c('parent', 'easy').w : '-'} of ${c('parent', 'easy') ? c('parent', 'easy').n : '-'}.`);
  if (levels.includes('hard')) {
    const tricks = data.rows.filter((r) => r.levels.hard && r.levels.hard.share >= 0.5 && !r.name.startsWith('bot:'));
    for (const r of tricks) notes.push(`${r.name}${r.faction !== 'any' ? ` (${r.faction})` : ''} beats hard ${pct(r.levels.hard.share)} of the time. A cheap trick that beats the hardest bot.`);
  }
  if (levels.includes('easy')) {
    const hopeless = data.rows.filter((r) => r.levels.easy && r.levels.easy.n && r.levels.easy.share === 0 && r.name !== 'idle');
    if (hopeless.length) notes.push(`Never beat easy: ${hopeless.map((r) => r.name).join(', ')}.`);
  }
  const idle = data.rows.find((r) => r.name === 'idle');
  if (idle) notes.push(`With nobody at the controls (idle), the bots took a median of ${levels.map((l) => `${clock(idle.levels[l].medianSeconds)} (${l})`).join(', ')} to finish the job.`);
  if (notes.length) { lines.push(''); lines.push('Worth a second look:'); for (const n of notes) lines.push(`  ${n}`); }
  // Strategy against strategy.
  if (vsNames.length > 1) {
    const vsGames = games.filter((g, i) => metas[i].part === 'vs');
    const tv = tally(vsGames);
    const m = Object.fromEntries(vsNames.map((a) => [a, Object.fromEntries(vsNames.map((b) => [b, wdl()]))]));
    games.forEach((g, i) => {
      if (metas[i].part !== 'vs' || !done(g)) return;
      const s = scoreFor(g, 0);
      addScore(m[metas[i].a][metas[i].b], s);
      addScore(m[metas[i].b][metas[i].a], 1 - s);
    });
    lines.push('');
    lines.push(`Strategy against strategy, on the desert with both seats played by scripts and the same faction on both sides.`);
    lines.push(`${standsOn(tv)} ${2 * Nvs} games a cell. Win share of the row against the column:`);
    lines.push(grid(['', ...vsNames], vsNames.map((a) => [a, ...vsNames.map((b) => (a === b ? '-' : pct(share(m[a][b]))))])));
    data.vs = m;
  }
  lines.push(...errorNotes(t));
  data.games = games;
  data.meta = metas;
  return { name: 'styles', text: lines.join('\n'), data };
}

// ------------------------------------------------------------------------------------------------
// pacing
// ------------------------------------------------------------------------------------------------

async function pacingProbe(ctx) {
  const maps = ctx.maps || MAP_ORDER;
  const N = ctx.size('pacing');
  const jobs = [];
  for (const map of maps) for (let g = 0; g < N; g++) {
    jobs.push(ctx.match({ map, factions: ctx.randomFactions(seedFor(ctx.seed, 'pacing-factions', map, g), MAPS[map].slots.length), levels: ctx.difficulty, seed: seedFor(ctx.seed, 'pacing', map, g) }));
  }
  const games = await ctx.run(jobs, 'pacing');
  const t = tally(games);
  const lines = [];
  lines.push(`PACING: how games go, ${ctx.difficulty} bots, random factions, on every map.`);
  lines.push(`${N} games a map. ${ctx.setup()}.`);
  lines.push(standsOn(t));
  const rows1 = [], rows2 = [], rows3 = [], data = { size: N, maps: {} };
  const actionUse = {};   // action id -> { uses, minutes }
  for (const map of maps) {
    const mine = games.filter((g, i) => jobs[i].map === map).filter(good);
    const fin = mine.filter((g) => g.kind !== 'unfinished');
    const lens = fin.map((g) => g.seconds);
    const k = (kind) => mine.filter((g) => g.kind === kind).length;
    const rounds = {};
    for (const g of fin) rounds[g.round] = (rounds[g.round] || 0) + 1;
    const hits = mine.map((g) => g.firstKeepHit).filter((x) => x !== null);
    const razes = mine.map((g) => g.firstRazed).filter((x) => x !== null);
    const players = mine.flatMap((g) => g.players.filter((p) => p.fightT > 0));
    const perMin = (f) => mean(players.map((p) => f(p) / (p.fightT / 60)));
    const fightSum = sum(players.map((p) => p.fightT));
    const capShare = fightSum ? sum(players.map((p) => p.capShare * p.fightT)) / fightSum : null;
    for (const p of players) {
      const id = FACTIONS[p.faction].action.id;
      const a = actionUse[id] || (actionUse[id] = { uses: 0, minutes: 0, name: FACTIONS[p.faction].action.name });
      a.uses += p.stats.actions;
      a.minutes += p.fightT / 60;
    }
    rows1.push([map, mine.length, clock(Math.min(...lens)), clock(quantile(lens, 0.25)), clock(median(lens)), clock(quantile(lens, 0.75)), clock(Math.max(...lens)),
      pct(k('conquest') / (mine.length || 1)), pct(k('time') / (mine.length || 1)), pct(k('draw') / (mine.length || 1)), mine.length - fin.length + (games.filter((g, i) => jobs[i].map === map).length - mine.length)]);
    rows2.push([map, num(median(fin.map((g) => g.round)), 0), Object.entries(rounds).sort((a, b) => a[0] - b[0]).map(([r, n]) => `r${r}:${n}`).join(' '),
      clock(median(hits)), `${mine.length - hits.length}`, clock(median(razes)), `${mine.length - razes.length}`]);
    rows3.push([map, num(perMin((p) => p.stats.trained)), num(perMin((p) => p.stats.earned), 0), num(perMin((p) => p.stats.spent), 0),
      num(median(players.map((p) => p.goldAtEnd)), 0), num(median(players.map((p) => p.goldMean)), 0), pct(capShare)]);
    data.maps[map] = {
      games: mine.length, lengths: { min: Math.min(...lens), q1: quantile(lens, 0.25), median: median(lens), q3: quantile(lens, 0.75), max: Math.max(...lens) },
      ends: { conquest: k('conquest'), time: k('time'), draw: k('draw'), unfinished: k('unfinished') }, rounds,
      firstKeepHit: { median: median(hits), never: mine.length - hits.length }, firstRazed: { median: median(razes), never: mine.length - razes.length },
      perPlayerMinute: { trained: perMin((p) => p.stats.trained), earned: perMin((p) => p.stats.earned), spent: perMin((p) => p.stats.spent) },
      goldAtEnd: median(players.map((p) => p.goldAtEnd)), goldHeld: median(players.map((p) => p.goldMean)), capShare,
    };
  }
  lines.push('');
  lines.push('How long the fighting lasts (minutes:seconds, intermissions not counted), and how games end:');
  lines.push(grid(['map', 'games', 'shortest', 'q1', 'median', 'q3', 'longest', 'conquest', 'on time', 'drawn', 'unfinished'], rows1));
  lines.push('');
  lines.push('When things happen. "none" counts the games where it never did.');
  lines.push(grid(['map', 'round ended', 'rounds', 'first keep hit', 'none', 'first building falls', 'none'], rows2));
  lines.push('');
  lines.push('Money and might, per player. Rates are per minute of fighting. "Gold held" is the median of each player\'s average pile.');
  lines.push(grid(['map', 'units trained', 'earned', 'spent', 'gold left at end', 'gold held', 'time at pop cap'], rows3));
  lines.push('  Units trained counts barracks troops too. Earned counts bounties too.');
  lines.push('');
  lines.push('How often each action is used, per player who has it, per 10 minutes of fighting:');
  lines.push(grid(['action', 'uses', 'per 10 min'], Object.entries(actionUse).map(([id, a]) => [`${a.name} (${id})`, a.uses, num((a.uses / (a.minutes || 1)) * 10)])));
  lines.push(...errorNotes(t));
  data.actions = actionUse;
  data.games = games;
  return { name: 'pacing', text: lines.join('\n'), data };
}

// ------------------------------------------------------------------------------------------------
// usage
// ------------------------------------------------------------------------------------------------

async function usageProbe(ctx) {
  const games = await factionGames(ctx);
  const fs = ctx.factions;
  const t = tally(games);
  const U = {};
  for (const f of fs) U[f] = { players: 0, unitMoney: {}, units: {}, free: {}, buildMoney: {}, built: {}, cards: {} };
  for (const g of games) {
    if (!done(g)) continue;
    for (const p of g.players) {
      const u = U[p.faction];
      if (!u) continue;
      u.players++;
      for (const [k, v] of Object.entries(p.spentUnits)) u.unitMoney[k] = (u.unitMoney[k] || 0) + v;
      for (const [k, v] of Object.entries(p.bought)) u.units[k] = (u.units[k] || 0) + v;
      for (const [k, v] of Object.entries(p.free)) u.free[k] = (u.free[k] || 0) + v;
      for (const [k, v] of Object.entries(p.spentBuildings)) u.buildMoney[k] = (u.buildMoney[k] || 0) + v;
      for (const [k, v] of Object.entries(p.built)) u.built[k] = (u.built[k] || 0) + v;
      const offered = new Set(p.offers.flat()), picked = new Set(p.picks);
      const s = scoreFor(g, p.team);
      for (const id of UPGRADE_ORDER) {
        const c = u.cards[id] || (u.cards[id] = { offered: 0, picked: 0, timesOffered: 0, timesPicked: 0, whenPicked: wdl(), whenPassed: wdl(), whenNever: wdl() });
        c.timesOffered += p.offers.filter((o) => o.includes(id)).length;
        c.timesPicked += p.picks.filter((x) => x === id).length;
        if (picked.has(id)) { c.picked++; addScore(c.whenPicked, s); } else { addScore(c.whenNever, s); if (offered.has(id)) addScore(c.whenPassed, s); }
        if (offered.has(id)) c.offered++;
      }
    }
  }
  const lines = [];
  lines.push(`USAGE: what the ${ctx.difficulty} bots buy, build, and pick, over the factions probe's games.`);
  lines.push(standsOn(t) + ' Every seat of every finished game counts once.');
  lines.push('');
  lines.push('Money spent on each unit, as a share of the faction\'s money spent on units. Barracks troops are free and not counted here.');
  const keys = (f) => FACTIONS[f].unitOrder.filter((k) => FACTIONS[f].units[k].buyable);
  const totalU = (f) => sum(Object.values(U[f].unitMoney)) || 1;
  const rowsU = [];
  for (let i = 0; i < 8; i++) {
    const label = i < 5 ? UNIT_KEYS[i] : `special ${i - 4}`;
    rowsU.push([label, ...fs.map((f) => { const k = keys(f)[i]; return k ? `${i >= 5 ? `${k} ` : ''}${pct((U[f].unitMoney[k] || 0) / totalU(f))}` : '-'; })]);
  }
  rowsU.push(['units bought a game', ...fs.map((f) => num(sum(Object.values(U[f].units)) / (U[f].players || 1)))]);
  rowsU.push(['free troops a game', ...fs.map((f) => num(sum(Object.values(U[f].free)) / (U[f].players || 1)))]);
  lines.push(grid(['', ...fs], rowsU));
  lines.push('');
  lines.push('Buildings finished, per player per game (and the share of building money each took):');
  lines.push(grid(['', ...fs], ['barracks', 'tower', 'mine', 'special'].map((k) => [k, ...fs.map((f) => {
    const total = sum(Object.values(U[f].buildMoney)) || 1;
    return `${num((U[f].built[k] || 0) / (U[f].players || 1))} (${pct((U[f].buildMoney[k] || 0) / total)})`;
  })])));
  lines.push('');
  lines.push('Upgrade cards, all factions together. "Won when picked" against "won when offered and passed over" is a hint, not proof:');
  lines.push('bots pick by the situation they are in, and a player who is winning may simply pick differently.');
  const all = {};
  for (const id of UPGRADE_ORDER) {
    const a = all[id] = { offered: 0, picked: 0, timesOffered: 0, timesPicked: 0, whenPicked: wdl(), whenPassed: wdl() };
    for (const f of fs) {
      const c = U[f].cards[id];
      if (!c) continue;
      a.offered += c.offered; a.picked += c.picked; a.timesOffered += c.timesOffered; a.timesPicked += c.timesPicked;
      for (const k of ['w', 'd', 'l', 'n']) { a.whenPicked[k] += c.whenPicked[k]; a.whenPassed[k] += c.whenPassed[k]; }
    }
  }
  const cardName = (id) => (UPGRADES[id].name || (id.startsWith('u_') ? `unlock ${id.slice(2).replace(/(\d)$/, ' $1')}` : id === 's_static' ? 'stronger static' : id === 's_action' ? 'stronger action' : id));
  lines.push(grid(['card', 'name', 'offered', 'picked', 'pick rate', 'won when picked', 'won when passed over', 'gap'],
    UPGRADE_ORDER.map((id) => {
      const a = all[id];
      const gap = share(a.whenPicked) !== null && share(a.whenPassed) !== null ? share(a.whenPicked) - share(a.whenPassed) : null;
      return [id, cardName(id), a.timesOffered, a.timesPicked, pct(a.timesOffered ? a.timesPicked / a.timesOffered : null),
        `${pct(share(a.whenPicked))} of ${a.whenPicked.n}`, `${pct(share(a.whenPassed))} of ${a.whenPassed.n}`, gap === null ? '-' : `${gap >= 0 ? '+' : ''}${Math.round(gap * 100)}`];
    }), 2));
  lines.push('');
  lines.push('Pick rate (picked when offered), by faction. For unlock cards the unit or building is named:');
  lines.push(grid(['card', ...fs], UPGRADE_ORDER.map((id) => [id, ...fs.map((f) => {
    const c = U[f].cards[id];
    const tail = id.startsWith('u_') ? ` ${unlockKey(f, id) || '?'}` : '';
    return c && c.timesOffered ? `${pct(c.timesPicked / c.timesOffered)}${tail}` : `-${tail}`;
  })])));
  // Flags.
  const flags = [];
  for (const f of fs) {
    const never = keys(f).filter((k) => !U[f].units[k]);
    if (never.length) flags.push(`${f} never bought: ${never.join(', ')}.`);
    const neverB = ['barracks', 'tower', 'mine', 'special'].filter((k) => !U[f].built[k]);
    if (neverB.length) flags.push(`${f} never built: ${neverB.join(', ')}.`);
    const neverC = UPGRADE_ORDER.filter((id) => U[f].cards[id] && U[f].cards[id].timesOffered > 0 && U[f].cards[id].timesPicked === 0);
    if (neverC.length) flags.push(`${f} never picked, though offered: ${neverC.map((id) => `${id} (${U[f].cards[id].timesOffered} times)`).join(', ')}.`);
    const scarce = keys(f).filter((k) => U[f].units[k] && (U[f].unitMoney[k] || 0) / totalU(f) < 0.02);
    if (scarce.length) flags.push(`${f} hardly ever bought (under 2% of unit money): ${scarce.join(', ')}.`);
  }
  for (const id of UPGRADE_ORDER) if (!all[id].timesOffered) flags.push(`${id} was never offered to anyone.`);
  lines.push('');
  lines.push(flags.length ? 'Never used, or nearly:' : 'Everything was used at least once.');
  for (const f of flags) lines.push(`  ${f}`);
  lines.push(...errorNotes(t));
  return { name: 'usage', text: lines.join('\n'), data: { factions: U, cards: all, flags } };
}

function unlockKey(f, id) {
  const fac = FACTIONS[f];
  for (const key of fac.unitOrder) if (fac.units[key].unlock === id) return key;
  for (const kind of fac.buildingOrder) if (fac.buildings[kind].unlock === id) return kind;
  return null;
}

// ------------------------------------------------------------------------------------------------
// units
// ------------------------------------------------------------------------------------------------

const MARGIN = 0.05;   // a fight closer than this (in share of money's worth left) is a tie

async function unitsProbe(ctx) {
  const N = ctx.size('units');
  const entries = [];
  for (const f of ctx.factions) for (const key of massKeys(f)) entries.push({ faction: f, key });
  const jobs = [], metas = [];
  for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) for (const side of [0, 1]) for (let g = 0; g < N; g++) {
    jobs.push({ type: 'duel', a: entries[i], b: entries[j], side, seed: seedFor(ctx.seed, 'duel', g, side), dt: ctx.dt, budget: ctx.budget });
    metas.push({ i, j });
  }
  const siegeAt = jobs.length;
  for (let i = 0; i < entries.length; i++) for (const target of ['tower', 'keep']) {
    jobs.push({ type: 'siege', unit: entries[i], target, seed: seedFor(ctx.seed, 'siege', i), dt: ctx.dt });
    metas.push({ i, target });
  }
  const results = await ctx.run(jobs, 'units');
  const fights = results.slice(0, siegeAt);
  const sieges = results.slice(siegeAt);
  const fell = fights.filter((r) => !good(r)).length + sieges.filter((r) => !good(r)).length;
  const timedOut = fights.filter((r) => good(r) && r.timedOut).length;
  const walked = fights.filter((r) => good(r) && r.walkedOff).length;
  // Each pairing's average: the share of its own money's worth each side kept.
  const pair = new Map();
  fights.forEach((r, k) => {
    if (!good(r)) return;
    const { i, j } = metas[k];
    const key = `${i}|${j}`;
    const p = pair.get(key) || { i, j, sa: [], sb: [], secs: [] };
    p.sa.push(r.a.left / r.a.worth); p.sb.push(r.b.left / r.b.worth); p.secs.push(r.seconds);
    pair.set(key, p);
  });
  const siegeOf = (x, target) => sieges.find((r, k) => metas[siegeAt + k].i === x && metas[siegeAt + k].target === target);
  const name = (e) => FACTIONS[e.faction].units[e.key].name;
  const def = (e) => FACTIONS[e.faction].units[e.key];
  // Units that never fight back (rams, healers, the Bard) are a free win for everybody, so the
  // tables leave them out as foes. They still get a row of their own.
  const sitsOut = (e) => {
    const d = def(e), role = roleOf(d);
    if (d.traits.buildingsOnly) return 'only hits buildings';
    if (role === 'support' || (!(d.dmg > 0) && role !== 'keg')) return 'does not really fight';
    return null;
  };
  const per = entries.map(() => ({ kept: [], w: 0, d: 0, l: 0, n: 0, vs: [] }));
  for (const p of pair.values()) {
    const sa = mean(p.sa), sb = mean(p.sb), m = sa - sb;
    for (const [x, o, mine, mm] of [[p.i, p.j, sa, m], [p.j, p.i, sb, -m]]) {
      if (sitsOut(entries[o])) continue;
      per[x].kept.push(mine);
      per[x].vs.push({ o, m: mm });
      per[x].n++;
      if (mm > MARGIN) per[x].w++; else if (mm < -MARGIN) per[x].l++; else per[x].d++;
    }
  }
  const lines = [];
  lines.push(`UNITS: staged fights. About ${ctx.budget} money's worth of one unit against the same of another, set down facing each`);
  lines.push('other on a long flat road, strung out the way a party leaves its gate. No bots, no buildings in reach, and no');
  lines.push('actions. Each faction\'s own prices and static abilities apply. Splash and range count for more in bigger fights,');
  lines.push(`so try --budget 400 or 1200 too. Every pairing of ${entries.length} units, fought from both ends of the road, ${N} time${N > 1 ? 's' : ''} each.`);
  lines.push(`Stands on ${fights.length} fights: ${timedOut} ran out of time (90 s), ${walked} ended with one side walking off past the other, ${fell} fell over.`);
  const quiet = entries.filter((e) => sitsOut(e));
  lines.push(`"Kept" is the average share of its own money's worth still standing at the end (health counts). "Won" counts`);
  lines.push(`matchups where it kept more than ${Math.round(MARGIN * 100)} points more than its foe (a closer one is half a win). Both leave out`);
  lines.push(`foes that never fight back, which are a free win for everybody: ${quiet.map((e) => unitLabel(e.faction, e.key)).join(', ')}.`);
  lines.push('');
  const rows = entries.map((e, x) => {
    const r = per[x];
    const vs = [...r.vs].sort((a, b) => b.m - a.m);
    const fmt = (v) => `${unitLabel(entries[v.o].faction, entries[v.o].key)} ${v.m >= 0 ? '+' : ''}${Math.round(v.m * 100)}`;
    const tw = siegeOf(x, 'tower');
    const cost = good(tw) ? tw.cost : ctxCost(fights, metas, x);
    return [unitLabel(e.faction, e.key), name(e), Number.isFinite(cost) ? Math.round(cost) : '-', pct(mean(r.kept)), pct(r.n ? (r.w + r.d / 2) / r.n : null),
      vs.slice(0, 3).map(fmt).join(', '), vs.slice(-3).reverse().map(fmt).join(', ')];
  });
  lines.push(grid(['unit', 'name', 'cost', 'kept', 'won', 'beats most (points kept ahead)', 'loses to most'], rows, 2));
  const flags = [];
  entries.forEach((e, x) => {
    const r = per[x];
    if (!r.n) return;
    const won = (r.w + r.d / 2) / r.n;
    const why = sitsOut(e);
    if (won >= 0.85) flags.push(`${unitLabel(e.faction, e.key)} (${name(e)}) beats nearly everything for its money: won ${pct(won)} of ${r.n} matchups.`);
    if (won <= 0.15) flags.push(`${unitLabel(e.faction, e.key)} (${name(e)}) loses to nearly everything for its money: won ${pct(won)} of ${r.n} matchups${why ? `. It ${why}, so that is no surprise` : ''}.`);
  });
  lines.push('');
  lines.push(flags.length ? 'Flags:' : 'No unit beats or loses to nearly everything.');
  for (const f of flags) lines.push(`  ${f}`);
  // Knocking things down.
  lines.push('');
  lines.push('Knocking things down: a column of one unit walks up to the Men\'s Watch Tower (450 health, shoots 230) and, separately,');
  lines.push(`to the Men's keep (2600 health, shoots 250). "Least" is the smallest group that knocked it down within 150 s, trying`);
  lines.push(`about ${[60, 120, 240, 480, 960, 1920, 2880].join(', ')} and so on in money. "Seconds" is from 150 beyond its reach. The last columns use ${SIEGE_FIXED} money's worth.`);
  const fmtLeast = (r) => (!good(r) ? 'fell over' : r.least ? `${r.least.worth} (${r.least.n})` : 'could not');
  const fmtFixed = (r) => (!good(r) ? '-' : r.atFixed.fell ? `${num(r.atFixed.seconds, 0)} s` : `stood at ${pct(r.atFixed.hpLeft)}`);
  lines.push(grid(['unit', 'cost', 'tower: least', 'seconds', `with ${SIEGE_FIXED}`, 'keep: least', 'seconds', `with ${SIEGE_FIXED}`],
    entries.map((e, x) => {
      const tw = siegeOf(x, 'tower'), kp = siegeOf(x, 'keep');
      return [unitLabel(e.faction, e.key), good(tw) ? tw.cost : '-', fmtLeast(tw), good(tw) && tw.least ? num(tw.least.seconds, 0) : '-', fmtFixed(tw),
        fmtLeast(kp), good(kp) && kp.least ? num(kp.least.seconds, 0) : '-', fmtFixed(kp)];
    })));
  const sflags = [];
  entries.forEach((e, x) => {
    const tw = siegeOf(x, 'tower'), kp = siegeOf(x, 'keep');
    if (good(kp) && kp.least && kp.least.n === 1) sflags.push(`One ${name(e)} (${unitLabel(e.faction, e.key)}) knocks down a keep alone, in ${num(kp.least.seconds, 0)} s.`);
    else if (good(tw) && tw.least && tw.least.n === 1 && !def(e).tags.includes('siege')) sflags.push(`One ${name(e)} (${unitLabel(e.faction, e.key)}) knocks down a tower alone, in ${num(tw.least.seconds, 0)} s.`);
    if (good(kp) && !kp.least && !sitsOut(e)) sflags.push(`${name(e)} (${unitLabel(e.faction, e.key)}) could not knock down a keep with ${kp.tries.length ? kp.tries[kp.tries.length - 1].worth : '?'} money's worth.`);
  });
  if (sflags.length) { lines.push(''); lines.push('Worth a second look:'); for (const f of sflags) lines.push(`  ${f}`); }
  return {
    name: 'units', text: lines.join('\n'),
    data: {
      size: N, entries, margin: MARGIN,
      units: entries.map((e, x) => ({ ...e, name: name(e), kept: mean(per[x].kept), won: per[x].n ? (per[x].w + per[x].d / 2) / per[x].n : null, w: per[x].w, d: per[x].d, l: per[x].l, n: per[x].n,
        vs: Object.fromEntries(per[x].vs.map((v) => [unitLabel(entries[v.o].faction, entries[v.o].key), Math.round(v.m * 1000) / 1000])) })),
      flags, siegeFlags: sflags,
      sieges: sieges.map((r, k) => ({ ...metas[siegeAt + k], ...r })),
      fights: fights.map((r, k) => (good(r) ? { i: metas[k].i, j: metas[k].j, side: r.side, seed: r.seed, a: r.a, b: r.b, seconds: r.seconds, timedOut: r.timedOut, walkedOff: r.walkedOff } : { ...metas[k], error: r.error })),
    },
  };
}

// What one of a unit actually cost its side in the staged fights (its faction's prices).
function ctxCost(fights, metas, x) {
  for (let k = 0; k < fights.length; k++) {
    const r = fights[k];
    if (!good(r)) continue;
    if (metas[k].i === x) return r.a.cost;
    if (metas[k].j === x) return r.b.cost;
  }
  return NaN;
}

// ------------------------------------------------------------------------------------------------
// All of it
// ------------------------------------------------------------------------------------------------

export const PROBES = { factions: factionsProbe, usage: usageProbe, mirror: mirrorProbe, teams: teamsProbe, ladder: ladderProbe, styles: stylesProbe, pacing: pacingProbe, units: unitsProbe };
export const PROBE_ORDER = ['factions', 'usage', 'mirror', 'teams', 'ladder', 'styles', 'pacing', 'units'];

// Runs the named probes, in the order given. Gives { text, data }.
export async function runProbes(names, options = {}) {
  let list = Array.isArray(names) ? names : String(names).split(',');
  list = list.map((n) => n.trim()).filter(Boolean);
  const modest = list.includes('all') || options.modest;
  if (list.includes('all')) list = PROBE_ORDER;
  for (const n of list) if (!PROBES[n]) throw new Error(`There is no probe called ${n}. Try ${PROBE_ORDER.join(', ')}, or all.`);
  const ctx = makeContext({ ...options, modest });
  const sections = [];
  for (const n of list) sections.push(await PROBES[n](ctx));
  const head = [
    'CATAPULT MY HEART: the balance report.',
    `Probes: ${list.join(', ')}${modest ? ' (modest sizes)' : ''}. Factions: ${ctx.factions.join(', ')}. ${ctx.setup()}.`,
    'The band will play for whoever wins. These numbers say who that tends to be.',
  ].join('\n');
  const rule = '-'.repeat(100);
  const text = [head, ...sections.map((s) => `${rule}\n${s.text}`)].join('\n\n') + '\n';
  const data = {
    tool: 'tools/balance.mjs',
    options: { probes: list, modest, seed: ctx.seed, dt: ctx.dt, difficulty: ctx.difficulty, levels: ctx.levels, factions: ctx.factions, maps: ctx.maps, games: ctx.games, minutes: ctx.minutes, gameOptions: ctx.options, strategies: ctx.strategies, budget: ctx.budget },
    probes: Object.fromEntries(sections.map((s) => [s.name, s.data])),
  };
  return { text, data };
}

// ------------------------------------------------------------------------------------------------
// The command line
// ------------------------------------------------------------------------------------------------

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) o[key] = true;
    else { o[key] = next; i++; }
  }
  return o;
}

const USAGE = `Usage: node tools/balance.mjs <probe>[,<probe>...] [options]
Probes: ${PROBE_ORDER.join(', ')}, all
Options: --games N  --maps a,b  --factions a,b  --difficulty normal  --strategies a,b  --budget 800  --dt 0.0333  --seed 1
         --workers N  --json FILE  --out DIR  --minutes M  --rounds R  --round-time S
Read the top of tools/balance.mjs for what each probe does.`;

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const a = parseArgs(process.argv.slice(2));
  if (a.help) {
    console.log(USAGE);
    process.exit(0);
  }
  // With no probe named (npm run balance), every probe at a modest size: about a minute.
  const names = a._.join(',') || 'all';
  if (!a._.length) process.stderr.write('No probe named, so running all of them at a modest size. --help says more.\n');
  const listOf = (v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : null);
  let lastTell = 0;
  const tty = !!process.stderr.isTTY;
  const progress = (label, n, total, secs) => {
    const now = Date.now();
    if (n < total && now - lastTell < (tty ? 200 : 5000)) return;
    lastTell = now;
    const line = `${label}: ${n} of ${total} played, ${Math.round(secs)} s`;
    if (tty) process.stderr.write(`\r${line}   ${n === total ? '\n' : ''}`);
    else process.stderr.write(`${line}\n`);
  };
  const t0 = Date.now();
  try {
    const { text, data } = await runProbes(names, {
      games: a.games, maps: listOf(a.maps), factions: listOf(a.factions), difficulty: typeof a.difficulty === 'string' ? a.difficulty : null,
      strategies: listOf(a.strategies), dt: a.dt, seed: a.seed, workers: a.workers === undefined ? undefined : a.workers,
      minutes: a.minutes, rounds: a.rounds, roundTime: a['round-time'], budget: a.budget, progress,
    });
    process.stdout.write(text);
    if (typeof a.json === 'string') writeFileSync(a.json, JSON.stringify(data));
    if (typeof a.out === 'string') {
      mkdirSync(a.out, { recursive: true });
      writeFileSync(path.join(a.out, 'report.txt'), text);
      writeFileSync(path.join(a.out, 'report.json'), JSON.stringify(data));
    }
    process.stderr.write(`Done in ${Math.round((Date.now() - t0) / 1000)} s.\n`);
  } catch (err) {
    console.error(err && err.message ? err.message : err);
    process.exitCode = 1;
  }
}
