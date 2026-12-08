// The balance tool. It plays the game thousands of times with no screen, and says what looks
// lopsided. Bots playing bots are a poor guide to how people play, so it also plays scripted
// people (tools/strategies.mjs) against the bots: a rusher, a turtle, a small child, and others.
//
//   node tools/balance.mjs <probe>[,<probe>...] [options]
//   npm run balance                      every probe at a modest size, in two or three minutes
//   npm run balance -- factions --games 20
//
// Probes:
//   factions  Every faction against every other, 1 against 1 on the desert, both seats: 36 pairings
//             of the nine. The win matrix, each faction's win share with a rough 95% interval, and the
//             most lopsided pairings.
//   mirror    The same faction in every seat, on each map: is a seat or a side favored?
//   teams     The 2 against 2, three-way, and 3 against 3 maps with random factions. Win share per
//             faction when present, per seat, and per side.
//   ladder    Hard against normal, normal against easy, and hard against easy. Mirror factions on
//             the desert, both seats, and on one team map.
//   styles    Every strategy (and mass:<key> for every unit) as seat 0 on the desert against a bot
//             at each level. Then rush, turtle, boom, and parent against one another. With idle, when
//             the first enemy walks into the person's home zone and when the keep falls.
//   couch     Scripted people side by side on the team maps, against bots: a parent and a child, two
//             children, a parent and two children, and one person or two with a bot friend. The game
//             is made for this. --strategies narrows the lineups (parent+kid, kid+kid, ...).
//   pacing    Bots on every map (the castle and the piggy too): how long games last, how they end,
//             when the first keep is hit, when the first building falls, money, the pop cap, how
//             often actions and supers are used, and on each map how often parties go into its
//             dungeons and what they bring out, and how many units the land (its terrain effect)
//             sends home.
//   usage     Over the factions probe's games: what is bought, built (walls and the second special
//             building too), and picked, per faction; walls put up, lost, and broken, and supers
//             set off; trips into the desert's dungeons, won and lost, the loot by kind, and the
//             units its sandstorms sent home; and how the winners' cards differ from the losers'.
//             Flags anything never used, a super whose card was taken but never set off, and a
//             faction that never won a dungeon.
//   units     Staged fights on a flat road, equal money's worth of one unit against another, for
//             every pair of the units a faction can buy (the Veteran and the Mage too): bare, and
//             (for any pair with a shooter, a thrower, or a helper in it) with a front line of
//             conscripts on both sides. Then how much of each it takes to knock down a Watch Tower
//             and a keep.
//   siege     Every unit alone against a Watch Tower and a keep with nobody to help them, and how
//             long siege parties (4 siege units and an escort of 8) take to knock down a keep.
//   cards     Is each upgrade card worth taking? Mirror bots on the desert, one that always takes the
//             card and one that never does. A cleaner answer than usage's "won when picked". The
//             super's card (u_super) too: its taker sets it off, as any bot does.
//   all       Every probe at a modest size. With --out <dir>, writes report.txt and report.json there.
//
// Options:
//   --games N         games (or fights) per cell, overriding each probe's own size. Or one probe at
//                     a time: --games styles=24,vs=12 (vs is styles' strategy-against-strategy part)
//   --maps a,b        narrow the maps (mirror, teams, ladder's team map, pacing)
//   --factions a,b    narrow the factions
//   --difficulty L    the bots' level (default normal). styles and couch play all three unless this is given.
//   --strategies a,b  narrow the styles probe, or the couch probe's lineups
//   --cards a,b       narrow the cards probe (card ids, such as b_muster,u_building,u_super)
//   --budget N        money's worth on each side in the units probe's fights (default 800)
//   --formation F     the units probe's fights: 'march' (default), strung out the way a party leaves its
//                     gate, or 'block', four abreast and all together, as when a party meets a crowd at a post
//   --screen S        the front line in the units probe's fights with a shooter or helper in them, as a
//                     share of the budget (default 0.5). 0 fights everything bare.
//   --dt S            the step, in seconds (default 1/30)
//   --seed N          the first seed (default 1)
//   --workers N       how many games at once (default: the smaller of 8 and the cores less 4). 0 runs in-line.
//   --json FILE       also write everything to a JSON file
//   --out DIR         for 'all': write report.txt and report.json into DIR
//   --minutes M       give up on a game after M minutes of game time (default 40)
//   --rounds R, --round-time S   shorter games, for quick looks and tests
//   --patch FILE      an experiment: a module that changes numbers in memory before every job, so a
//                     number can be tried without touching src/sim. It changes the objects in
//                     src/sim/config.js when imported, or its default export does, given that module.
//                     FACTIONS holds final numbers: change each faction's copy, not just RULES.
//   --tune JSON       numbers laid over the bots' behaviour, as createBots' tune: '{"normal":{"waveGap":40}}'
//
// It is deterministic: the same command gives the same numbers, however many workers there are.
// A progress line goes to stderr. Every table says how many games it stands on, and games that
// did not finish or had errors are counted and shown, never hidden.
//
// As a module: runProbes(names, options) gives { text, data }. runPool(jobs, { workers }) plays a
// list of jobs (see tools/balance-worker.mjs). PROBES and PROBE_ORDER list the probes.
import { Worker } from 'node:worker_threads';
import os from 'node:os';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { FACTIONS, FACTION_ORDER, UPGRADES, UPGRADE_ORDER, DIFFICULTY_ORDER, UNIT_KEYS } from '../src/sim/config.js';
import { MAPS, MAP_ORDER } from '../src/sim/maps.js';
import { makeRng } from '../src/sim/rng.js';
import { runJob, loadPatch, SIEGE_FIXED, DUEL_BUDGET } from './balance-worker.mjs';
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
    return (async () => {
      for (let i = 0; i < jobs.length; i++) {
        try {
          if (jobs[i].patch) await loadPatch(jobs[i].patch);
          results[i] = runJob(jobs[i]);
        } catch (err) { results[i] = { error: String(err && err.stack ? err.stack : err) }; }
        done++;
        tell();
      }
      return results;
    })();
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

// A game's seed, from the first seed and a few labels. The same labels give the same seed. Every
// probe puts what varies (the faction, the pairing, the seat, the strategy, the level) into the
// labels, so no two cells play the same starts. Bot brains seed from the game seed, so shared
// seeds would repeat the same luck in every cell, and the intervals would be far too narrow.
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

const SHORT = {
  elves: 'elv', dwarves: 'dwa', men: 'men', orcs: 'orc', woodland: 'woo', elementals: 'ele', nutria: 'nut', werewolves: 'wer', mythical: 'myt',
};
const unitLabel = (faction, key) => `${SHORT[faction] || faction}:${key}`;
// Every kind a player puts up, in the order the build cards show them (a wall counts once).
const KINDS = FACTIONS[FACTION_ORDER[0]].buildingOrder;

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

// factions was [20, 6] with six factions, 15 pairings. With nine there are 36, so a cell has fewer
// games, and each faction about as many as before: 192 at full size, in 864 games.
const SIZES = {   // [full, modest]: games per cell, unless --games says otherwise
  factions: [12, 4], mirror: [20, 4], teams: [60, 20], ladder: [6, 2], styles: [24, 6], vs: [12, 3], couch: [24, 4], pacing: [30, 8], units: [1, 1], cards: [10, 1],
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

// --patch: a file: URL as it is, or a path, which must be there before any game is played.
function patchUrl(p) {
  if (p.startsWith('file:')) return p;
  const file = path.resolve(p);
  if (!existsSync(file)) throw new Error(`There is no patch file at ${file}. npm run starts in the repo folder, so give a full path.`);
  return pathToFileURL(file).href;
}

function makeContext(o = {}) {
  const factions = o.factions && o.factions.length ? o.factions : FACTION_ORDER;
  for (const f of factions) if (!FACTIONS[f]) throw new Error(`There is no faction called ${f}.`);
  const maps = o.maps && o.maps.length ? o.maps : null;
  if (maps) for (const m of maps) if (!MAPS[m]) throw new Error(`There is no map called ${m}.`);
  if (o.cards) for (const id of o.cards) if (!UPGRADES[id]) throw new Error(`There is no card called ${id}.`);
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
    cards: o.cards && o.cards.length ? o.cards : null,
    options,
    budget: Number(o.budget) > 0 ? Number(o.budget) : DUEL_BUDGET,
    screen: o.screen !== undefined && o.screen !== null && Number(o.screen) >= 0 ? Number(o.screen) : null,
    formation: o.formation === 'block' ? 'block' : 'march',
    workers: o.workers === undefined || o.workers === null ? defaultWorkers() : Math.max(0, Math.floor(Number(o.workers))),
    progress: o.progress || null,
    cache: {},
    // An experiment: a module that changes numbers in memory before each job, and numbers laid
    // over the bots' behaviour (createBots' tune). Neither touches a file in src/sim.
    patch: o.patch ? patchUrl(String(o.patch)) : null,
    tune: typeof o.tune === 'string' ? JSON.parse(o.tune) : o.tune && typeof o.tune === 'object' ? o.tune : null,
  };
  ctx.size = (name) => ctx.games[name] ?? ctx.games.all ?? SIZES[name][ctx.modest ? 1 : 0];
  ctx.match = (spec) => ({ type: 'match', dt: ctx.dt, maxMinutes: ctx.minutes, options: ctx.options, ...(ctx.tune ? { tune: ctx.tune } : {}), ...spec });
  ctx.run = (jobs, label) => runPool(ctx.patch ? jobs.map((j) => ({ ...j, patch: ctx.patch })) : jobs, { workers: ctx.workers, label, progress: ctx.progress });
  ctx.randomFactions = (seed, n) => { const rng = makeRng(seed); return Array.from({ length: n }, () => factions[rng.int(factions.length)]); };
  ctx.setup = () => {
    const bits = [`seed ${ctx.seed}`, `step ${ctx.dt === 1 / 30 ? '1/30' : num(ctx.dt, 4)} s`];
    if (ctx.options.rounds) bits.push(`${ctx.options.rounds} rounds`);
    if (ctx.options.roundTime) bits.push(`${ctx.options.roundTime} s rounds`);
    if (ctx.minutes !== 40) bits.push(`games stopped after ${ctx.minutes} minutes`);
    if (ctx.patch) bits.push(`numbers patched by ${path.basename(new URL(ctx.patch).pathname)}`);
    if (ctx.tune) bits.push(`bots tuned by ${JSON.stringify(ctx.tune)}`);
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
        jobs.push(ctx.match({ map: 'desert', factions: flip ? [b, a] : [a, b], levels: ctx.difficulty, seed: seedFor(ctx.seed, 'factions', ...(flip ? [b, a] : [a, b]), g) }));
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
    jobs.push(ctx.match({ map, factions: [f], levels: ctx.difficulty, seed: seedFor(ctx.seed, 'mirror', map, f, g) }));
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
      jobs.push({ ...ctx.match({ map: 'desert', factions: [f, f], levels: flip ? [lo, hi] : [hi, lo], seed: seedFor(ctx.seed, 'ladder', hi, lo, f, flip, g) }), meta: { pair: `${hi} v ${lo}`, hard: flip ? 1 : 0 } });
    }
    // The team map: the harder level on one side, random factions mirrored across the two sides.
    const sides = sidesOf(teamMap);
    for (const flip of [0, 1]) for (let g = 0; g < N * fs.length; g++) {
      const pick = ctx.randomFactions(seedFor(ctx.seed, 'ladder-factions', teamMap, hi, lo, g), sides[0][1].length);
      const factions = [], levels = [];
      for (const [team, seats] of sides) seats.forEach((s, k) => { factions[s] = pick[k % pick.length]; levels[s] = (team === 0) !== !!flip ? hi : lo; });
      jobs.push({ ...ctx.match({ map: teamMap, factions, levels, seed: seedFor(ctx.seed, 'ladder', teamMap, hi, lo, flip, g) }), meta: { pair: `${hi} v ${lo}`, hard: flip ? sides[1][0] : sides[0][0] } });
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
      jobs.push(ctx.match({ map: 'desert', factions: [mineF, foeF], levels: [level, level], drivers: [name, null], seed: seedFor(ctx.seed, 'styles', name, level, g) }));
      metas.push({ part: 'bots', name, level, faction: special || 'any' });
    }
  }
  const vsNames = (ctx.strategies || VS).filter((n) => VS.includes(n));
  for (let i = 0; i < vsNames.length; i++) for (let j = i + 1; j < vsNames.length; j++) for (const flip of [0, 1]) for (let g = 0; g < Nvs; g++) {
    const f = fs[g % fs.length];
    const [a, b] = flip ? [vsNames[j], vsNames[i]] : [vsNames[i], vsNames[j]];
    jobs.push(ctx.match({ map: 'desert', factions: [f, f], levels: ctx.difficulty, drivers: [a, b], seed: seedFor(ctx.seed, 'styles-vs', a, b, g) }));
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
  // The clock a new player faces. With nobody at the controls: when the first enemy walks into the
  // home zone, and how often the keep still stands at 5:00 and 7:00. And how long won games last.
  const clockRows = [];
  for (const name of names.filter((x) => ['idle', 'kid', 'parent', 'rush'].includes(x))) {
    for (const level of levels) {
      const mine = games.filter((g, i) => metas[i].part === 'bots' && metas[i].name === name && metas[i].level === level && done(g));
      if (!mine.length) continue;
      const me = mine.map((g) => g.players[0]);
      const visit = me.map((p) => (p.intrudedAt === null || p.intrudedAt === undefined ? Infinity : p.intrudedAt));
      const fell = me.map((p) => (p.keepFellAt === null || p.keepFellAt === undefined ? Infinity : p.keepFellAt));
      const standing = (s) => pct(fell.filter((x) => x >= s).length / fell.length);
      const won = mine.filter((g) => g.winner === 0).map((g) => g.seconds);
      clockRows.push([name, level, mine.length, clock(median(visit)), pct(visit.filter((x) => x >= 150).length / visit.length), clock(median(fell)), standing(300), standing(420), clock(median(won))]);
      data[`clock:${name}:${level}`] = { games: mine.length, visitor: median(visit), visitorAfter230: visit.filter((x) => x >= 150).length / visit.length, keepFell: median(fell), standing5: fell.filter((x) => x >= 300).length / fell.length, standing7: fell.filter((x) => x >= 420).length / fell.length, wonSeconds: median(won) };
    }
  }
  if (clockRows.length) {
    lines.push('');
    lines.push('The clock: when the first enemy walked into the person\'s home zone, when the person\'s keep fell (medians;');
    lines.push('"-" is never), how often it still stood at 5:00 and 7:00, and how long the person\'s won games lasted.');
    lines.push(grid(['strategy', 'level', 'games', 'first visitor', 'at 2:30 or later', 'keep fell', 'stood at 5:00', 'at 7:00', 'won games last'], clockRows, 2));
  }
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
  const rows1 = [], rows2 = [], rows3 = [], rows4 = [], rows5 = [], data = { size: N, maps: {} };
  const actionUse = {};   // action id -> { uses, minutes }
  const superUse = {};    // super id -> { uses, minutes, players }, over the players who took its card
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
      if (!p.upgrades.u_super) continue;
      const sid = FACTIONS[p.faction].super.id;
      const s = superUse[sid] || (superUse[sid] = { uses: 0, minutes: 0, players: 0, name: FACTIONS[p.faction].super.name });
      s.uses += p.stats.supers;
      s.minutes += p.fightT / 60;
      s.players++;
    }
    rows1.push([map, mine.length, clock(Math.min(...lens)), clock(quantile(lens, 0.25)), clock(median(lens)), clock(quantile(lens, 0.75)), clock(Math.max(...lens)),
      pct(k('conquest') / (mine.length || 1)), pct(k('time') / (mine.length || 1)), pct(k('draw') / (mine.length || 1)), mine.length - fin.length + (games.filter((g, i) => jobs[i].map === map).length - mine.length)]);
    rows2.push([map, num(median(fin.map((g) => g.round)), 0), Object.entries(rounds).sort((a, b) => a[0] - b[0]).map(([r, n]) => `r${r}:${n}`).join(' '),
      clock(median(hits)), `${mine.length - hits.length}`, clock(median(razes)), `${mine.length - razes.length}`]);
    rows3.push([map, num(perMin((p) => p.stats.trained)), num(perMin((p) => p.stats.earned), 0), num(perMin((p) => p.stats.spent), 0),
      num(median(players.map((p) => p.goldAtEnd)), 0), num(median(players.map((p) => p.goldMean)), 0), num(mean(players.map((p) => p.goldMean)), 0),
      pct(players.filter((p) => p.goldMean > 600).length / (players.length || 1)), pct(capShare)]);
    const peak = (f) => { const xs = players.map(f).filter(Number.isFinite); return xs.length ? `${num(median(xs), 0)} (${num(Math.max(...xs), 0)})` : '-'; };
    rows4.push([map, peak((p) => p.popMax), peak((p) => p.unitsMax), peak((p) => p.troopsMax)]);
    // The world: dungeons and the land, per player per 10 minutes of fighting.
    const all = (k) => sum(players.map((p) => p.world[k]));
    const tenMin = fightSum / 600 || 1;
    const loot = (k) => sum(players.map((p) => p.world.loot[k]));
    const won = all('won'), lost = all('lost');
    const effect = MAPS[map].effect || '-';
    rows5.push([map, num(all('runs') / tenMin), pct(won + lost ? won / (won + lost) : null), num(all('snacks') / tenMin),
      won ? `${pct(loot('gold') / won)} / ${pct(loot('armor') / won)} / ${pct(loot('upgrade') / won)}` : '-',
      effect, num(all('landLost') / tenMin), num(all('landRazed') / tenMin)]);
    data.maps[map] = {
      games: mine.length, lengths: { min: Math.min(...lens), q1: quantile(lens, 0.25), median: median(lens), q3: quantile(lens, 0.75), max: Math.max(...lens) },
      ends: { conquest: k('conquest'), time: k('time'), draw: k('draw'), unfinished: k('unfinished') }, rounds,
      firstKeepHit: { median: median(hits), never: mine.length - hits.length }, firstRazed: { median: median(razes), never: mine.length - razes.length },
      perPlayerMinute: { trained: perMin((p) => p.stats.trained), earned: perMin((p) => p.stats.earned), spent: perMin((p) => p.stats.spent) },
      goldAtEnd: median(players.map((p) => p.goldAtEnd)), goldHeld: median(players.map((p) => p.goldMean)), goldHeldMean: mean(players.map((p) => p.goldMean)),
      richShare: players.filter((p) => p.goldMean > 600).length / (players.length || 1), capShare,
      popMax: players.map((p) => p.popMax), unitsMax: players.map((p) => p.unitsMax), troopsMax: players.map((p) => p.troopsMax),
      world: {
        perTenMinutes: { trips: all('runs') / tenMin, snacks: all('snacks') / tenMin, landLost: all('landLost') / tenMin, landRazed: all('landRazed') / tenMin },
        won, lost, loot: { gold: loot('gold'), armor: loot('armor'), upgrade: loot('upgrade') }, effect,
      },
    };
  }
  lines.push('');
  lines.push('How long the fighting lasts (minutes:seconds, intermissions not counted), and how games end:');
  lines.push(grid(['map', 'games', 'shortest', 'q1', 'median', 'q3', 'longest', 'conquest', 'on time', 'drawn', 'unfinished'], rows1));
  lines.push('');
  lines.push('When things happen. "none" counts the games where it never did.');
  lines.push(grid(['map', 'round ended', 'rounds', 'first keep hit', 'none', 'first building falls', 'none'], rows2));
  lines.push('');
  lines.push('Money and might, per player. Rates are per minute of fighting. "Gold held" is each player\'s average pile over the');
  lines.push('fighting, as the median and the mean of players, and the share of players whose average was over 600.');
  lines.push(grid(['map', 'units trained', 'earned', 'spent', 'gold left at end', 'gold held', 'mean', 'over 600', 'time at pop cap'], rows3));
  lines.push('  Units trained counts barracks troops too. Earned counts bounties too.');
  lines.push('');
  lines.push('The most each player ever had at once, as the median of players (and the most of all): pop (party units, as the');
  lines.push('cap counts them), units on the map (barracks troops and summons too), and barracks troops alone.');
  lines.push(grid(['map', 'pop', 'units on the map', 'barracks troops'], rows4));
  lines.push('');
  lines.push('The world, per player per 10 minutes of fighting: trips into dungeons, the share of them won, units that went');
  lines.push('home for a snack in there, the loot of those won (gold / armor / a card), and the map\'s terrain effect: the');
  lines.push('units it sent home, and the buildings it knocked down.');
  lines.push(grid(['map', 'trips', 'won', 'snacks in there', 'loot', 'the land', 'sent home', 'knocked down'], rows5));
  lines.push('');
  lines.push('How often each action is used, per player who has it, per 10 minutes of fighting:');
  lines.push(grid(['action', 'uses', 'per 10 min'], Object.entries(actionUse).map(([id, a]) => [`${a.name} (${id})`, a.uses, num((a.uses / (a.minutes || 1)) * 10)])));
  lines.push('');
  lines.push('And each super, per player who took its card, per 10 minutes of the whole game\'s fighting (the card comes after');
  lines.push('round 3, so a super used at every chance shows well under its cooldown\'s rate):');
  lines.push(grid(['super', 'players', 'uses', 'per 10 min'], Object.entries(superUse).map(([id, s]) => [`${s.name} (${id})`, s.players, s.uses, num((s.uses / (s.minutes || 1)) * 10)])));
  lines.push(...errorNotes(t));
  data.actions = actionUse;
  data.supers = superUse;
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
  for (const f of fs) {
    U[f] = {
      players: 0, unitMoney: {}, units: {}, free: {}, buildMoney: {}, built: {}, cards: {}, walls: { up: 0, lost: 0, broke: 0 }, supers: 0, superCards: 0,
      world: { runs: 0, won: 0, lost: 0, snacks: 0, gold: 0, armored: 0, loot: { gold: 0, armor: 0, upgrade: 0 }, landLost: 0, landRazed: 0 },
    };
  }
  for (const g of games) {
    if (!done(g)) continue;
    for (const p of g.players) {
      const u = U[p.faction];
      if (!u) continue;
      u.players++;
      for (const k of ['up', 'lost', 'broke']) u.walls[k] += p.walls[k];
      for (const k of ['runs', 'won', 'lost', 'snacks', 'gold', 'armored', 'landLost', 'landRazed']) u.world[k] += p.world[k];
      for (const k of ['gold', 'armor', 'upgrade']) u.world.loot[k] += p.world.loot[k];
      u.supers += p.stats.supers;
      if (p.upgrades.u_super) u.superCards++;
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
  // The common units by key, then each faction's specials in its own order, named.
  const nc = UNIT_KEYS.length;
  for (let i = 0; i < Math.max(...fs.map((f) => keys(f).length)); i++) {
    const label = i < nc ? UNIT_KEYS[i] : `special ${i - nc + 1}`;
    rowsU.push([label, ...fs.map((f) => { const k = keys(f)[i]; return k ? `${i >= nc ? `${k} ` : ''}${pct((U[f].unitMoney[k] || 0) / totalU(f))}` : '-'; })]);
  }
  rowsU.push(['units bought a game', ...fs.map((f) => num(sum(Object.values(U[f].units)) / (U[f].players || 1)))]);
  rowsU.push(['free troops a game', ...fs.map((f) => num(sum(Object.values(U[f].free)) / (U[f].players || 1)))]);
  lines.push(grid(['', ...fs], rowsU));
  lines.push('');
  lines.push('Buildings finished, per player per game (and the share of building money each took). A wall counts once,');
  lines.push('when its last gate is up:');
  lines.push(grid(['', ...fs], KINDS.map((k) => [k, ...fs.map((f) => {
    const total = sum(Object.values(U[f].buildMoney)) || 1;
    return `${num((U[f].built[k] || 0) / (U[f].players || 1))} (${pct((U[f].buildMoney[k] || 0) / total)})`;
  })])));
  lines.push('');
  lines.push('Walls and supers, per player per game. Walls put up, lost (knocked down by others, or with the keep), and');
  lines.push('broken (others\' walls this player knocked down). Supers set off, by everyone, then by those who had the card.');
  const per = (f, n) => num(n / (U[f].players || 1));
  lines.push(grid(['', ...fs], [
    ['walls put up', ...fs.map((f) => per(f, U[f].walls.up))],
    ['walls lost', ...fs.map((f) => per(f, U[f].walls.lost))],
    ['walls broken', ...fs.map((f) => per(f, U[f].walls.broke))],
    ['supers set off', ...fs.map((f) => per(f, U[f].supers))],
    ['  with the card', ...fs.map((f) => `${num(U[f].supers / (U[f].superCards || 1))} (${U[f].superCards})`)],
    ['the super', ...fs.map((f) => FACTIONS[f].super.id)],
  ]));
  lines.push('');
  lines.push('Dungeons and the land, per player per game. Trips into a dungeon (one starts with the first unit in), won, and');
  lines.push('lost; units that went home for a snack in there; each kind of loot, the money it brought, and the units it');
  lines.push('armored. Then the units the land (the desert\'s sandstorms) sent home, and the buildings it knocked down.');
  const W = (f, k) => per(f, U[f].world[k]);
  lines.push(grid(['', ...fs], [
    ['trips', ...fs.map((f) => W(f, 'runs'))],
    ['  won', ...fs.map((f) => W(f, 'won'))],
    ['  lost', ...fs.map((f) => W(f, 'lost'))],
    ['snacks in there', ...fs.map((f) => W(f, 'snacks'))],
    ['loot: gold', ...fs.map((f) => `${per(f, U[f].world.loot.gold)} (${num(U[f].world.gold / (U[f].players || 1), 0)})`)],
    ['  armor', ...fs.map((f) => `${per(f, U[f].world.loot.armor)} (${per(f, U[f].world.armored)})`)],
    ['  a card', ...fs.map((f) => per(f, U[f].world.loot.upgrade))],
    ['sent home by the land', ...fs.map((f) => W(f, 'landLost'))],
    ['knocked down by it', ...fs.map((f) => W(f, 'landRazed'))],
  ]));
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
    const tail = UPGRADES[id].kind !== 'boost' ? ` ${unlockKey(f, id) || '?'}` : '';
    return c && c.timesOffered ? `${pct(c.timesPicked / c.timesOffered)}${tail}` : `-${tail}`;
  })])));
  // Flags.
  const flags = [];
  for (const f of fs) {
    const never = keys(f).filter((k) => !U[f].units[k]);
    if (never.length) flags.push(`${f} never bought: ${never.join(', ')}.`);
    const neverB = KINDS.filter((k) => !U[f].built[k]);
    if (neverB.length) flags.push(`${f} never built: ${neverB.join(', ')}.`);
    if (U[f].superCards && !U[f].supers) flags.push(`${f} took the super's card ${U[f].superCards} times, and never set it off.`);
    if (U[f].players && !U[f].world.won) flags.push(`${f} never won a dungeon${U[f].world.runs ? `, in ${U[f].world.runs} trips` : ', and never went into one'}.`);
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

// What an unlock card opens up for a faction: a unit key, a building kind, or for the super's card
// the super's id. null for a boost.
function unlockKey(f, id) {
  const fac = FACTIONS[f];
  if (UPGRADES[id] && UPGRADES[id].kind === 'super') return fac.super.id;
  for (const key of fac.unitOrder) if (fac.units[key].unlock === id) return key;
  for (const kind of fac.buildingOrder) if (fac.buildings[kind].unlock === id) return kind;
  return null;
}

// The key a bot's taste for a card goes by (bots.js, cardScore): an unlock card's unit or building,
// and for any other card (the super's too) the card's own id.
function tasteKey(f, id) {
  return UPGRADES[id] && UPGRADES[id].kind === 'unlock' ? unlockKey(f, id) : id;
}

// A card's name in the tables: a boost's own, else what it unlocks.
function cardName(id) {
  if (UPGRADES[id].name) return UPGRADES[id].name;
  if (UPGRADES[id].kind === 'super') return 'the super';
  if (id.startsWith('u_')) return `unlock ${id.slice(2).replace(/(\d)$/, ' $1')}`;
  return id === 's_static' ? 'stronger static' : id === 's_action' ? 'stronger action' : id;
}

// ------------------------------------------------------------------------------------------------
// units
// ------------------------------------------------------------------------------------------------

const MARGIN = 0.05;   // a fight closer than this (in share of money's worth left) is a tie

// Each matchup is fought the way those units are used. Two front-line units meet bare. A matchup
// with a shooter or a thrower in it is fought with a front line on both sides (runDuel's screen):
// nobody sends archers down the road alone. A matchup with a helper in it (a healer, the Bard, the
// Skunk, the Wrangler, whose help does not add up when there are many) is fought as a few of them in
// a big party: each side brings a full budget of conscripts and a quarter budget of the unit being
// tried. The bots buy them that way too, one a party (bots.js, roleOf). Rams only knock on
// buildings, and sit out.
const SCREEN = 0.5;
const HELPER = { screen: 1, part: 0.25 };
const fronty = (d) => { const role = roleOf(d); return role === 'front' || role === 'keg'; };
const helper = (d) => roleOf(d) === 'support' || !!d.traits.stink || !!d.traits.net;

async function unitsProbe(ctx) {
  const N = ctx.size('units');
  const screen = ctx.screen ?? SCREEN;
  const entries = [];
  for (const f of ctx.factions) for (const key of massKeys(f)) entries.push({ faction: f, key });
  const name = (e) => FACTIONS[e.faction].units[e.key].name;
  const def = (e) => FACTIONS[e.faction].units[e.key];
  // How a matchup is judged: 'bare', 'screen', or 'helper'.
  const formatOf = (i, j) => {
    const a = def(entries[i]), b = def(entries[j]);
    if (screen <= 0 || a.traits.buildingsOnly || b.traits.buildingsOnly) return 'bare';
    if (helper(a) || helper(b)) return 'helper';
    return fronty(a) && fronty(b) ? 'bare' : 'screen';
  };
  const jobs = [], metas = [];
  for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) for (const side of [0, 1]) for (let g = 0; g < N; g++) {
    jobs.push({ type: 'duel', a: entries[i], b: entries[j], side, seed: seedFor(ctx.seed, 'duel', g, side), dt: ctx.dt, budget: ctx.budget, formation: ctx.formation });
    metas.push({ i, j, format: 'bare' });
  }
  for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
    const format = formatOf(i, j);
    if (format === 'bare') continue;
    const how = format === 'helper' ? HELPER : { screen, part: 1 };
    for (const side of [0, 1]) for (let g = 0; g < N; g++) {
      jobs.push({ type: 'duel', a: entries[i], b: entries[j], side, seed: seedFor(ctx.seed, `duel-${format}`, g, side), dt: ctx.dt, budget: ctx.budget, formation: ctx.formation, ...how });
      metas.push({ i, j, format });
    }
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
  // Each pairing's average, in each format: the share of its own money's worth each side kept.
  const pairs = { bare: new Map(), screen: new Map(), helper: new Map() };
  fights.forEach((r, k) => {
    if (!good(r)) return;
    const { i, j } = metas[k];
    const bag = pairs[metas[k].format];
    const key = `${i}|${j}`;
    const p = bag.get(key) || { i, j, sa: [], sb: [], secs: [] };
    p.sa.push(r.a.left / r.a.worth); p.sb.push(r.b.left / r.b.worth); p.secs.push(r.seconds);
    bag.set(key, p);
  });
  const siegeOf = (x, target) => sieges.find((r, k) => metas[siegeAt + k].i === x && metas[siegeAt + k].target === target);
  // Units that never fight back (rams, healers, the Bard) are a free win for everybody in a bare
  // fight, so the bare table leaves them out as foes. In a party, only rams sit out.
  const sitsOut = (e) => {
    const d = def(e), role = roleOf(d);
    if (d.traits.buildingsOnly) return 'only hits buildings';
    if (role === 'support' || (!(d.dmg > 0) && role !== 'keg')) return 'does not really fight';
    return null;
  };
  // Per unit: each matchup's margin (points of worth kept ahead of the foe), from `pick`.
  const tableOf = (pick) => {
    const per = entries.map(() => ({ kept: [], w: 0, d: 0, l: 0, n: 0, vs: [] }));
    for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
      const got = pick(i, j);
      if (!got) continue;
      const sa = mean(got.p.sa), sb = mean(got.p.sb), m = sa - sb;
      for (const [x, o, mine, mm] of [[i, j, sa, m], [j, i, sb, -m]]) {
        if (got.skip(entries[o])) continue;
        per[x].kept.push(mine);
        per[x].vs.push({ o, m: mm, format: got.format });
        per[x].n++;
        if (mm > MARGIN) per[x].w++; else if (mm < -MARGIN) per[x].l++; else per[x].d++;
      }
    }
    return per;
  };
  const bareSkip = (e) => !!sitsOut(e), partySkip = (e) => !!def(e).traits.buildingsOnly;
  const per = tableOf((i, j) => { const p = pairs.bare.get(`${i}|${j}`); return p ? { p, skip: bareSkip, format: 'bare' } : null; });
  const judged = tableOf((i, j) => {
    const format = formatOf(i, j);
    const p = pairs[format].get(`${i}|${j}`);
    return p ? { p, skip: format === 'bare' ? bareSkip : partySkip, format } : null;
  });
  const wonOf = (r) => (r.n ? (r.w + r.d / 2) / r.n : null);
  const nScreened = fights.filter((r, k) => metas[k].format === 'screen').length;
  const nHelped = fights.filter((r, k) => metas[k].format === 'helper').length;
  const lines = [];
  lines.push(`UNITS: staged fights. About ${ctx.budget} money's worth of one unit against the same of another, set down facing each`);
  lines.push('other on a long flat road, strung out the way a party leaves its gate. No bots, no buildings in reach, and no');
  lines.push('actions. Each faction\'s own prices and static abilities apply. Splash and range count for more in bigger fights,');
  lines.push(`so try --budget 400 or 1200 too. Every pairing of ${entries.length} units, fought from both ends of the road, ${N} time${N > 1 ? 's' : ''} each.`);
  lines.push(`Stands on ${fights.length} fights (${nScreened} with a front line, ${nHelped} as helpers in a party): ${timedOut} ran out of time (90 s), ${walked} ended with one side walking off past the other, ${fell} fell over.`);
  const quiet = entries.filter((e) => sitsOut(e));
  lines.push(`"Kept" is the average share of its own money's worth still standing at the end (health counts). "Won" counts`);
  lines.push(`matchups where it kept more than ${Math.round(MARGIN * 100)} points more than its foe (a closer one is half a win).`);
  lines.push('');
  lines.push(`Bare: one unit against the other, and nothing else. Foes that never fight back are a free win for everybody, so`);
  lines.push(`they are left out as foes: ${quiet.map((e) => unitLabel(e.faction, e.key)).join(', ')}.`);
  const fmt = (v) => `${unitLabel(entries[v.o].faction, entries[v.o].key)} ${v.m >= 0 ? '+' : ''}${Math.round(v.m * 100)}`;
  const costOf = (x) => { const tw = siegeOf(x, 'tower'); return good(tw) ? tw.cost : ctxCost(fights, metas, x); };
  const rows = entries.map((e, x) => {
    const r = per[x];
    const vs = [...r.vs].sort((a, b) => b.m - a.m);
    const cost = costOf(x);
    return [unitLabel(e.faction, e.key), name(e), Number.isFinite(cost) ? Math.round(cost) : '-', pct(mean(r.kept)), pct(wonOf(r)),
      vs.slice(0, 3).map(fmt).join(', '), vs.slice(-3).reverse().map(fmt).join(', ')];
  });
  lines.push(grid(['unit', 'name', 'cost', 'kept', 'won', 'beats most (points kept ahead)', 'loses to most'], rows, 2));
  lines.push('');
  const ns = Math.max(1, Math.round((ctx.budget * screen) / FACTIONS.men.units.conscript.cost));
  const nh = Math.round((ctx.budget * HELPER.screen) / FACTIONS.men.units.conscript.cost);
  lines.push(`Judged, each matchup the way those units are used. Two front-line units meet bare, as above. A matchup with a`);
  lines.push(`shooter or a thrower in it is fought with a front line on both sides: ${ns} of each side's own conscripts in front, the`);
  lines.push(`unit being tried behind. A matchup with a helper in it (${entries.filter((e) => helper(def(e))).map((e) => unitLabel(e.faction, e.key)).join(', ')}) is fought as a few`);
  lines.push(`helpers in a big party: ${nh} conscripts and ${Math.round(ctx.budget * HELPER.part)} money's worth of the unit being tried, each side. Only rams sit out as foes.`);
  lines.push('"won" is over every matchup, "front" over front-line foes, and "shooters" over the rest (shooters, throwers, and helpers).');
  const rowsJ = entries.map((e, x) => {
    const r = judged[x];
    const vs = [...r.vs].sort((a, b) => b.m - a.m);
    const part = (want) => {
      const xs = r.vs.filter((v) => fronty(def(entries[v.o])) === want);
      return xs.length ? pct(xs.reduce((s, v) => s + (v.m > MARGIN ? 1 : v.m < -MARGIN ? 0 : 0.5), 0) / xs.length) : '-';
    };
    return [unitLabel(e.faction, e.key), name(e), roleOf(def(e)), pct(mean(r.kept)), pct(wonOf(r)), part(true), part(false),
      vs.slice(0, 3).map(fmt).join(', '), vs.slice(-3).reverse().map(fmt).join(', ')];
  });
  lines.push(grid(['unit', 'name', 'role', 'kept', 'won', 'front', 'shooters', 'beats most (points kept ahead)', 'loses to most'], rowsJ, 3));
  const flags = [];
  entries.forEach((e, x) => {
    const r = judged[x];
    if (!r.n || def(e).traits.buildingsOnly) return;
    const won = wonOf(r);
    if (won > 0.85) flags.push(`${unitLabel(e.faction, e.key)} (${name(e)}) beats nearly everything for its money: won ${pct(won)} of ${r.n} matchups.`);
    if (won < 0.2) flags.push(`${unitLabel(e.faction, e.key)} (${name(e)}) loses to nearly everything for its money: won ${pct(won)} of ${r.n} matchups.`);
  });
  lines.push('');
  lines.push(flags.length ? 'Flags (judged; over 85% or under 20%):' : 'No unit wins over 85% or under 20% of its judged matchups.');
  for (const f of flags) lines.push(`  ${f}`);
  // Knocking things down.
  lines.push('');
  const tw = FACTIONS.men.buildings.tower, kp = FACTIONS.men.buildings.keep;
  lines.push(`Knocking things down: a column of one unit walks up to the Men's Watch Tower (${tw.hp} health, shoots ${tw.shoots.range}) and, separately,`);
  lines.push(`to the Men's keep (${kp.hp} health, shoots ${kp.shoots.range}). "Least" is the smallest group that knocked it down within 150 s, trying`);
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
      size: N, entries, margin: MARGIN, budget: ctx.budget, screen,
      units: entries.map((e, x) => ({ ...e, name: name(e), role: roleOf(def(e)), kept: mean(per[x].kept), won: wonOf(per[x]), w: per[x].w, d: per[x].d, l: per[x].l, n: per[x].n,
        vs: Object.fromEntries(per[x].vs.map((v) => [unitLabel(entries[v.o].faction, entries[v.o].key), Math.round(v.m * 1000) / 1000])),
        judged: { kept: mean(judged[x].kept), won: wonOf(judged[x]), w: judged[x].w, d: judged[x].d, l: judged[x].l, n: judged[x].n,
          vs: Object.fromEntries(judged[x].vs.map((v) => [unitLabel(entries[v.o].faction, entries[v.o].key), Math.round(v.m * 1000) / 1000])) } })),
      flags, siegeFlags: sflags,
      sieges: sieges.map((r, k) => ({ ...metas[siegeAt + k], ...r })),
      fights: fights.map((r, k) => (good(r) ? { i: metas[k].i, j: metas[k].j, format: metas[k].format, side: r.side, seed: r.seed, a: r.a, b: r.b, seconds: r.seconds, timedOut: r.timedOut, walkedOff: r.walkedOff } : { ...metas[k], error: r.error })),
    },
  };
}

// ------------------------------------------------------------------------------------------------
// siege
// ------------------------------------------------------------------------------------------------

// Siege parties: 4 siege units and an escort of 8, the size of a round 4 wave or so.
const PARTIES_FOR_SIEGE = [
  { name: '2 rams, 2 catapults, 5 conscripts, 3 archers', group: { ram: 2, catapult: 2, conscript: 5, archer: 3 } },
  { name: '4 catapults, 5 conscripts, 3 archers', group: { catapult: 4, conscript: 5, archer: 3 } },
  { name: '4 rams, 5 conscripts, 3 archers', group: { ram: 4, conscript: 5, archer: 3 } },
];
const SIEGE_BOOSTS = [[], ['b_blades', 'b_armor']];

async function siegeProbe(ctx) {
  const fs = ctx.factions;
  const limit = 600;
  const jobs = [], metas = [];
  for (const f of fs) for (const key of massKeys(f)) for (const target of ['tower', 'keep']) {
    jobs.push({ type: 'raid', faction: f, group: { [key]: 1 }, target, seed: seedFor(ctx.seed, 'lone', f, key, target), dt: ctx.dt, limit });
    metas.push({ part: 'lone', f, key, target });
  }
  for (const f of fs) for (const [pi, party] of PARTIES_FOR_SIEGE.entries()) for (const boosts of SIEGE_BOOSTS) {
    jobs.push({ type: 'raid', faction: f, group: party.group, target: 'keep', upgrades: boosts, seed: seedFor(ctx.seed, 'raid', f, pi, boosts.length), dt: ctx.dt, limit });
    metas.push({ part: 'party', f, pi, boosts: boosts.join(' ') || 'none' });
  }
  const results = await ctx.run(jobs, 'siege');
  const fell = results.filter((r) => !good(r)).length;
  const lines = [];
  lines.push('SIEGE: buildings against attackers, with nobody to help them but their own shooting. The targets are the Men\'s');
  lines.push(`Watch Tower and keep. Every unit alone, then siege parties. Each try stops after ${limit} s. ${ctx.setup()}.`);
  lines.push(`Stands on ${results.length} tries, ${fell} fell over.`);
  const show = (r) => (!good(r) ? 'fell over' : r.fell ? clock(r.seconds) : r.left ? `stood at ${pct(r.hpLeft)}` : `held (${pct(r.hpLeft)})`);
  const lone = (f, key, target) => results.find((r, k) => metas[k].part === 'lone' && metas[k].f === f && metas[k].key === key && metas[k].target === target);
  lines.push('');
  lines.push('One unit alone: how long until the building falls (minutes:seconds), or "held" when the building won (and its health');
  lines.push('left), or "stood" when time ran out with the unit still there.');
  const rowsLone = [];
  for (const f of fs) for (const key of massKeys(f)) {
    rowsLone.push([unitLabel(f, key), FACTIONS[f].units[key].name, show(lone(f, key, 'tower')), show(lone(f, key, 'keep'))]);
  }
  lines.push(grid(['unit', 'name', 'tower', 'keep'], rowsLone, 2));
  lines.push('');
  lines.push('Siege parties against a keep, set down together outside its reach. Everything unlocked; boosts as named.');
  const head = ['faction'];
  for (const party of PARTIES_FOR_SIEGE) for (const boosts of SIEGE_BOOSTS) head.push(`${party.name.split(',')[0]}${boosts.length ? ' +' + boosts.map((b) => b.slice(2)).join('+') : ''}`);
  const rowsParty = fs.map((f) => {
    const row = [f];
    PARTIES_FOR_SIEGE.forEach((party, pi) => SIEGE_BOOSTS.forEach((boosts) => {
      const k = metas.findIndex((m) => m.part === 'party' && m.f === f && m.pi === pi && m.boosts === (boosts.join(' ') || 'none'));
      const r = results[k];
      row.push(good(r) && r.fell ? `${clock(r.seconds)} (${r.left} left)` : show(r));
    }));
    return row;
  });
  lines.push(`Parties: ${PARTIES_FOR_SIEGE.map((p) => p.name).join('; ')}.`);
  lines.push(grid(head, rowsParty));
  return { name: 'siege', text: lines.join('\n'), data: { limit, results: results.map((r, k) => ({ ...metas[k], ...r })) } };
}

// ------------------------------------------------------------------------------------------------
// cards
// ------------------------------------------------------------------------------------------------

// Is a card worth taking? The usage probe's "won when picked" is only a hint: bots pick by the
// situation they are in. So here two bots of the same faction play the desert, and they differ in
// one thing only: one always takes the card when it is offered, and the other never does. Both
// pick every other card on purpose (no random picks). The share the taker wins says what the card
// is worth against whatever else would have been picked.
async function cardsProbe(ctx) {
  const N = ctx.size('cards');
  const fs = ctx.factions;
  const ids = ctx.cards || UPGRADE_ORDER;
  const jobs = [], metas = [];
  for (const id of ids) for (const f of fs) for (const flip of [0, 1]) for (let g = 0; g < N; g++) {
    const key = tasteKey(f, id);
    const yes = { pickSense: 1, taste: { [key]: 50 } }, no = { pickSense: 1, taste: { [key]: -50 } };
    jobs.push(ctx.match({ map: 'desert', factions: [f, f], levels: ctx.difficulty, seatTunes: flip ? [no, yes] : [yes, no], seed: seedFor(ctx.seed, 'cards', id, f, flip, g) }));
    metas.push({ id, f, yes: flip ? 1 : 0 });
  }
  const games = await ctx.run(jobs, 'cards');
  const t = tally(games);
  const lines = [];
  lines.push(`CARDS: is each upgrade card worth taking? ${ctx.difficulty} bots, the same faction in both seats, on the desert. One seat`);
  lines.push('always takes the card when it is offered, the other never does, and otherwise they pick alike. Every faction,');
  lines.push(`both ways round, ${N} game${N === 1 ? '' : 's'} each: ${2 * N * fs.length} games a card. ${ctx.setup()}.`);
  lines.push(standsOn(t));
  lines.push('"Taker won" is the share the taker won (a draw is half). Over about 65% is a must-pick; under about 35%, a trap.');
  lines.push('"Taken" is how many times the taker took it a game, on average.');
  const rows = [], data = { size: N, cards: {} };
  for (const id of ids) {
    const r = wdl();
    const byF = Object.fromEntries(fs.map((f) => [f, wdl()]));
    let taken = 0, n = 0;
    games.forEach((g, i) => {
      const m = metas[i];
      if (m.id !== id || !done(g)) return;
      const s = scoreFor(g, g.players[m.yes].team);
      addScore(r, s); addScore(byF[m.f], s);
      taken += g.players[m.yes].picks.filter((x) => x === id).length;
      n++;
    });
    const name = cardName(id);
    const flag = share(r) > 0.65 ? 'must-pick?' : share(r) < 0.35 ? 'trap?' : '';
    rows.push([id, name, r.n, pct(share(r)), span(interval(r)), num(n ? taken / n : null), fs.map((f) => pct(share(byF[f]))).join(' '), flag]);
    data.cards[id] = { ...r, share: share(r), interval: interval(r), taken: n ? taken / n : null, byFaction: byF };
  }
  lines.push(grid(['card', 'name', 'games', 'taker won', '95% interval', 'taken', `by faction (${fs.map((f) => SHORT[f] || f).join(' ')})`, ''], rows, 2));
  lines.push(...errorNotes(t));
  data.games = games;
  return { name: 'cards', text: lines.join('\n'), data };
}

// ------------------------------------------------------------------------------------------------
// couch
// ------------------------------------------------------------------------------------------------

// Scripted people together on one side of a team map, against bots. 'bot' is a bot friend at the
// same level as the enemy. People take the first seats of team 0; every other seat is a bot.
export const COUCH = [
  { id: 'parent+kid', map: 'meadow', people: ['parent', 'kid'] },
  { id: 'kid+kid', map: 'meadow', people: ['kid', 'kid'] },
  { id: 'parent+kid+kid', map: 'volcano', people: ['parent', 'kid', 'kid'] },
  { id: 'parent+bot', map: 'meadow', people: ['parent', 'bot'] },
  { id: 'kid+bot', map: 'meadow', people: ['kid', 'bot'] },
  { id: 'kid+kid+bot', map: 'volcano', people: ['kid', 'kid', 'bot'] },
];

async function couchProbe(ctx) {
  const N = ctx.size('couch');
  const levels = ctx.levels || DIFFICULTY_ORDER;
  const lineups = ctx.strategies ? COUCH.filter((c) => ctx.strategies.includes(c.id)) : COUCH;
  const jobs = [], metas = [];
  for (const c of lineups) for (const level of levels) for (let g = 0; g < N; g++) {
    const n = MAPS[c.map].slots.length;
    const drivers = Array.from({ length: n }, (_, i) => (c.people[i] && c.people[i] !== 'bot' ? c.people[i] : null));
    jobs.push(ctx.match({ map: c.map, factions: ctx.randomFactions(seedFor(ctx.seed, 'couch-factions', c.id, level, g), n), levels: level, drivers, seed: seedFor(ctx.seed, 'couch', c.id, level, g) }));
    metas.push({ id: c.id, level });
  }
  const games = await ctx.run(jobs, 'couch');
  const t = tally(games);
  const lines = [];
  lines.push('COUCH: scripted people on one side of a team map, against bots. The game is made for this: a parent and a');
  lines.push('child, or two children, side by side. "bot" in a lineup is a bot friend at the same level as the enemy.');
  lines.push(`${N} games for each lineup and level, random factions in every seat. ${ctx.setup()}.`);
  lines.push(standsOn(t));
  lines.push('');
  lines.push('Each cell: games the people\'s side won, the share, the median length of the games it won, and how they ended.');
  const rows = [], data = { size: N, rows: [] };
  for (const c of lineups) {
    const row = [c.id, c.map];
    const d = { id: c.id, map: c.map, people: c.people, levels: {} };
    for (const level of levels) {
      const mine = games.filter((g, i) => metas[i].id === c.id && metas[i].level === level);
      const r = wdl(), won = [];
      for (const g of mine) if (done(g)) { addScore(r, scoreFor(g, 0)); if (g.winner === 0) won.push(g.seconds); }
      row.push(`${r.w + r.d / 2}/${r.n}`, pct(share(r)), clock(median(won)), endsOf(mine, 0));
      d.levels[level] = { ...r, share: share(r), interval: interval(r), wonSeconds: median(won), ends: endsOf(mine, 0) };
    }
    rows.push(row);
    data.rows.push(d);
  }
  lines.push(grid(['lineup', 'map', ...levels.flatMap((l) => [`${l}: won`, 'share', 'won in', 'ends'])], rows, 2));
  lines.push(...errorNotes(t));
  data.games = games;
  data.meta = metas;
  return { name: 'couch', text: lines.join('\n'), data };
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

export const PROBES = { factions: factionsProbe, usage: usageProbe, mirror: mirrorProbe, teams: teamsProbe, ladder: ladderProbe, styles: stylesProbe, couch: couchProbe, pacing: pacingProbe, units: unitsProbe, siege: siegeProbe, cards: cardsProbe };
export const PROBE_ORDER = ['factions', 'usage', 'mirror', 'teams', 'ladder', 'styles', 'couch', 'pacing', 'units', 'siege', 'cards'];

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
    options: { probes: list, modest, seed: ctx.seed, dt: ctx.dt, difficulty: ctx.difficulty, levels: ctx.levels, factions: ctx.factions, maps: ctx.maps, games: ctx.games, minutes: ctx.minutes, gameOptions: ctx.options, strategies: ctx.strategies, cards: ctx.cards, budget: ctx.budget, screen: ctx.screen, formation: ctx.formation, patch: ctx.patch, tune: ctx.tune },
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
Factions: ${FACTION_ORDER.join(', ')}
Maps: ${MAP_ORDER.join(', ')}
Options: --games N  --maps a,b  --factions a,b  --difficulty normal  --strategies a,b  --cards a,b  --budget 800  --screen 0.5  --formation march  --dt 0.0333  --seed 1
         --workers N  --json FILE  --out DIR  --minutes M  --rounds R  --round-time S
         --patch FILE.mjs  --tune '{"normal":{"waveGap":40}}'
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
      strategies: listOf(a.strategies), cards: listOf(a.cards), dt: a.dt, seed: a.seed, workers: a.workers === undefined ? undefined : a.workers,
      minutes: a.minutes, rounds: a.rounds, roundTime: a['round-time'], budget: a.budget, screen: a.screen, formation: a.formation, progress,
      patch: typeof a.patch === 'string' ? a.patch : null, tune: typeof a.tune === 'string' ? a.tune : null,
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
