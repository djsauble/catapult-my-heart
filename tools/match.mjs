// Plays ONE whole game with no screen, as fast as it can, and says how it went.
//
// As a command (from the repo folder):
//
//   node tools/match.mjs --map desert --factions men,orcs --difficulty hard,normal --seed 3
//   node tools/match.mjs --map volcano --difficulty easy --seed 9 --log
//
//   --map         meadow | desert | snow | volcano (default desert)
//   --factions    one per seat, in seat order. Short lists go round again. (default men) Any of
//                 elves, dwarves, men, orcs, woodland, elementals, nutria, werewolves, mythical
//   --difficulty  easy | normal | hard, one for every seat or one per seat (default normal)
//   --seed        the game's seed (default 1)
//   --dt          the step, in seconds (default 1/30)
//   --minutes     give up after this many minutes of game time (default 40)
//   --styles      bot styles per seat: balanced | rush | turtle (default balanced)
//   --log         also print a timeline of the big moments: marches, razings, captures, walls going
//                 up and coming down, actions and supers, keeps falling
//   --json        print the whole result as JSON instead
//
// As a module:
//
//   import { playMatch } from './match.mjs';
//   const result = playMatch({
//     map: 'desert',                       // a map id, or a map object
//     factions: ['men', 'orcs'],           // one per seat, or fewer to go round again
//     difficulty: 'normal',                // or one per seat: ['hard', 'normal']
//     seed: 7, dt: 1 / 30, maxMinutes: 40,
//     drivers: [null, (game, playerId) => ({ step(dt) { ... } })],   // optional: who drives each seat. null is a bot.
//     options: { rounds: 10 },             // optional createGame options
//     styles: ['balanced', 'rush'],        // optional bot styles per seat
//     log: false,                          // true to keep a timeline in result.log
//     tune: null,                          // optional numbers laid over the bots' behaviour (see bots.js)
//   });
//
//   result = { map, seed, factions, difficulty, winner (team or null),
//              kind ('conquest' | 'time' | 'draw' | 'unfinished'), seconds (fight time), round,
//              steps, ms (wall time), errors: [],
//              players: [{ id, team, faction, kind, difficulty, alive, exiled, keepHp (0..1), stats,
//                          upgrades, unitsTrained: { [key]: n }, buildingsBuilt: { [kind]: n } (a wall
//                          counts once, when its last gate is up; see wallDone), cards: [the upgrade
//                          cards' names], actionsUsed, supersUsed, refused: { [reason]: n },
//                          commands: { [type]: n }, goldAtEnd, waves, plan }],
//              log: [{ t, round, text }] (with log: true) }
//
// Every seat is played by a bot unless a driver is given for it. A driven seat is made as kind
// 'human', so it gets no bot income bonus, and if its driver has not picked an upgrade a second
// into an intermission, the runner picks the first card for it.
import { createGame } from '../src/sim/game.js';
import { createBots } from '../src/sim/bots.js';
import { MAPS } from '../src/sim/maps.js';
import { FACTION_ORDER, PARTIES } from '../src/sim/config.js';

const clock = () => (globalThis.performance ? performance.now() : Date.now());
const list = (v, n, fallback) => {
  const a = Array.isArray(v) ? v : v === undefined || v === null ? [] : [v];
  if (!a.length) return Array.from({ length: n }, () => fallback);
  return Array.from({ length: n }, (_, i) => a[i % a.length]);
};

// True for the 'built' event of a gate that finished its wall, the first time: each gate says
// 'built', and a wall counts once, when the last is up. `done` is a Set of the walls counted so far.
// The balance tool's runner counts the same way.
export function wallDone(game, e, done) {
  const gate = game.byId.get(e.building);
  const w = gate && gate.wall !== null ? game.wallById(gate.wall) : null;
  if (!w || w.built < 1 || done.has(w.id)) return false;
  done.add(w.id);
  return true;
}

export function playMatch({
  map = 'desert', factions = ['men'], difficulty = 'normal', seed = 1, dt = 1 / 30, maxMinutes = 40,
  drivers = null, options = {}, styles = null, log = false, tune = null,
} = {}) {
  const m = typeof map === 'string' ? MAPS[map] : map;
  if (!m) throw new Error(`There is no map called ${map}.`);
  const n = m.slots.length;
  const seatFactions = list(factions, n, 'men');
  const seatLevels = list(difficulty, n, 'normal');
  const seatStyles = list(styles, n, 'balanced');
  const seatDrivers = list(drivers, n, null);
  const errors = [];
  const t0 = clock();

  const game = createGame({
    map: m, seed, difficulty: seatLevels[0], options,
    players: m.slots.map((slot, i) => ({
      slot: i, faction: seatFactions[i], kind: seatDrivers[i] ? 'human' : 'bot', difficulty: seatLevels[i],
    })),
  });

  // Count every command and every refusal, whoever sends it.
  const per = game.players.map(() => ({ refused: {}, commands: {}, trained: {}, built: {} }));
  const wallsDone = new Set();
  const command = game.command;
  game.command = (id, cmd) => {
    const res = command(id, cmd);
    const rec = per[id];
    if (rec && cmd && typeof cmd.type === 'string') {
      rec.commands[cmd.type] = (rec.commands[cmd.type] || 0) + 1;
      if (!res.ok) rec.refused[res.reason] = (rec.refused[res.reason] || 0) + 1;
    }
    return res;
  };

  const bots = createBots(game, tune ? { tune } : {});
  game.players.forEach((p, i) => {
    if (seatDrivers[i]) bots.release(i);
    else if (seatStyles[i] !== 'balanced') bots.adopt(i, { style: seatStyles[i] });
  });
  const driven = seatDrivers.map((make, i) => {
    if (!make) return null;
    try { return make(game, i); } catch (err) { errors.push(`driver ${i}: ${err && err.stack ? err.stack : err}`); return null; }
  });

  const timeline = [];
  const say = (text) => { if (log) timeline.push({ t: game.time, round: game.round, text }); };
  const name = (id) => (id === null || id === undefined ? 'nobody' : `${game.players[id].name} (${game.players[id].faction})`);
  const routeName = (id) => {
    for (const rs of game.nav.routes) for (const r of rs) if (r.id === id) return r.name;
    return id;
  };

  const limit = maxMinutes * 60;
  let elapsed = 0, steps = 0, lastError = null;
  while (game.phase !== 'over' && elapsed < limit && errors.length < 20) {
    try {
      game.step(dt);
    } catch (err) {
      errors.push(`step: ${err && err.stack ? err.stack : err}`);
    }
    try {
      bots.step(dt);
    } catch (err) {
      errors.push(`bots: ${err && err.stack ? err.stack : err}`);
    }
    driven.forEach((d, i) => {
      if (!d || typeof d.step !== 'function') return;
      try { d.step(dt); } catch (err) { errors.push(`driver ${i}: ${err && err.stack ? err.stack : err}`); }
    });
    // A driven seat that has not picked a card a second in gets the first one.
    if (game.phase === 'intermission' && game.pickAge >= 1) {
      game.players.forEach((p, i) => {
        if (seatDrivers[i] && p.alive && !p.picked && p.offers && p.offers.length) game.command(i, { type: 'pick', index: 0 });
      });
    }
    if (game.lastError && game.lastError !== lastError) {
      lastError = game.lastError;
      errors.push(`command: ${lastError && lastError.stack ? lastError.stack : lastError}`);
    }
    for (const e of game.takeEvents()) {
      switch (e.type) {
        case 'recruit': { const r = per[e.player]; if (r) r.trained[e.unit] = (r.trained[e.unit] || 0) + 1; break; }
        case 'spawn': {
          const u = game.unitById(e.unit);
          if (u && u.source !== null && u.party === null) per[u.owner].trained[u.type] = (per[u.owner].trained[u.type] || 0) + 1;
          break;
        }
        case 'built': {
          const r = per[e.owner];
          const wall = e.kind === 'wall';
          if (!r || (wall && !wallDone(game, e, wallsDone))) break;
          r.built[e.kind] = (r.built[e.kind] || 0) + 1;
          if (wall) say(`${name(e.owner)} puts a wall round ${game.zones[game.byId.get(e.building).zone].name}`);
          break;
        }
        case 'march': say(`${name(e.player)} sends party ${PARTIES[e.party].name} down ${routeName(e.route)}`); break;
        case 'razed':
          if (e.kind === 'keep') say(`${name(e.owner)} loses its keep, to ${name(e.by)}`);
          else if (e.by !== null && e.kind !== 'wall') say(`${name(e.by)} knocks down ${name(e.owner)}'s ${e.kind}`);
          break;
        case 'breach': say(`${name(e.by)} breaks through ${name(e.owner)}'s wall round ${game.zones[e.zone].name}`); break;
        case 'super': say(`${name(e.player)} sets off ${e.id} at ${Math.round(e.x)}, ${Math.round(e.y)}`); break;
        case 'captured': say(`${name(e.player)} takes ${game.zones[e.zone].name}${e.from !== null ? ` from ${name(e.from)}` : ''}`); break;
        case 'exiled': say(`${name(e.player)} goes to sleep on ${name(e.host)}'s couch`); break;
        case 'eliminated': say(`${name(e.player)} is out of the war`); break;
        case 'action': say(`${name(e.player)} uses ${e.id} at ${Math.round(e.x)}, ${Math.round(e.y)}`); break;
        case 'round_end': say(`--- round ${e.round} ends ---`); break;
        case 'pick': { const info = game.upgradeInfo(e.player, e.upgrade); say(`${name(e.player)} picks ${info && info.name ? info.name : e.upgrade}`); break; }
        case 'over': say(`=== over: ${e.kind}, ${e.winner === null ? 'nobody' : `team ${e.winner}`} wins ===`); break;
        default: break;
      }
    }
    elapsed += dt;
    steps++;
  }

  // Brains' own notes, folded into the timeline.
  if (log) {
    for (const [id, brain] of bots.brains) for (const nt of brain.notes) timeline.push({ t: nt.t, round: nt.round, text: `  ${game.players[id].name} ${nt.text}`, brain: true });
    timeline.sort((a, b) => a.t - b.t || (a.brain ? 1 : 0) - (b.brain ? 1 : 0));
  }

  const kind = game.outcome ? game.outcome.kind : 'unfinished';
  const result = {
    map: m.id, seed, factions: seatFactions, difficulty: seatLevels,
    winner: game.outcome ? game.outcome.team : null, kind,
    seconds: game.time, round: game.round, steps, ms: clock() - t0, errors,
    players: game.players.map((p, i) => {
      const keep = game.slotKeeps[p.slot];
      const brain = bots.brains.get(i);
      return {
        id: p.id, team: p.team, faction: p.faction, kind: p.kind, difficulty: p.difficulty,
        alive: p.alive, exiled: p.exiled,
        keepHp: keep && !keep.dead ? keep.hp / keep.maxHp : 0,
        stats: { ...p.stats }, upgrades: { ...p.upgrades },
        cards: Object.entries(p.upgrades).map(([id, n]) => {
          const info = game.upgradeInfo(p.id, id);
          const label = info && info.name ? info.name : id;
          return n > 1 ? `${label} x${n}` : label;
        }),
        unitsTrained: per[i].trained, buildingsBuilt: per[i].built,
        actionsUsed: p.stats.actions, supersUsed: p.stats.supers, refused: per[i].refused, commands: per[i].commands,
        goldAtEnd: p.gold, waves: brain ? brain.waves : 0, plan: brain ? brain.plan : null,
      };
    }),
  };
  if (log) result.log = timeline;
  return result;
}

// ------------------------------------------------------------------------------------------------
// The command line
// ------------------------------------------------------------------------------------------------

const clockText = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function summary(r) {
  const out = [];
  const teams = new Map();
  for (const p of r.players) teams.set(p.team, [...(teams.get(p.team) || []), p]);
  const who = (team) => (teams.get(team) || []).map((p) => `${p.faction} (${p.difficulty})`).join(' and ');
  if (r.kind === 'conquest') out.push(`Team ${r.winner}, ${who(r.winner)}, wins by conquest in round ${r.round}, at ${clockText(r.seconds)} of fighting.`);
  else if (r.kind === 'time') out.push(`Team ${r.winner}, ${who(r.winner)}, wins on keep health when time ran out, at ${clockText(r.seconds)}.`);
  else if (r.kind === 'draw') out.push(`A draw, at ${clockText(r.seconds)}. The band plays to an empty field.`);
  else out.push(`Unfinished after ${clockText(r.seconds)} of fighting, in round ${r.round}.`);
  out.push(`Map ${r.map}, seed ${r.seed}. ${r.steps} steps in ${Math.round(r.ms)} ms.`);
  for (const p of r.players) {
    out.push('');
    const state = !p.alive ? 'out' : p.exiled ? 'on a couch' : `keep at ${Math.round(p.keepHp * 100)}%`;
    out.push(`Seat ${p.id}, team ${p.team}: ${p.faction}, ${p.kind} (${p.difficulty}). ${state}. ${Math.floor(p.goldAtEnd)} gold left.`);
    const army = Object.entries(p.unitsTrained).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(', ');
    out.push(`  army:      ${army || 'none'}`);
    const bs = Object.entries(p.buildingsBuilt).map(([k, n]) => `${n} ${k}`).join(', ');
    out.push(`  buildings: ${bs || 'none'}`);
    out.push(`  upgrades:  ${p.cards.join(', ') || 'none'}`);
    const s = p.stats;
    out.push(`  stats:     trained ${s.trained}, lost ${s.lost}, kills ${s.kills}, built ${s.built}, razed ${s.razed}, zones ${s.zones}, actions ${s.actions}, supers ${s.supers}, waves ${p.waves}`);
    const refused = Object.entries(p.refused).map(([k, n]) => `${n} ${k}`).join(', ');
    const cmds = Object.entries(p.commands).map(([k, n]) => `${n} ${k}`).join(', ');
    out.push(`  commands:  ${cmds || 'none'}${refused ? `; refused ${refused}` : ''}`);
  }
  if (r.errors.length) {
    out.push('');
    out.push(`${r.errors.length} errors:`);
    for (const e of r.errors.slice(0, 5)) out.push(`  ${e}`);
  }
  return out.join('\n');
}

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) o[key] = true;
    else { o[key] = next; i++; }
  }
  return o;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const a = parseArgs(process.argv.slice(2));
  const factions = typeof a.factions === 'string' ? a.factions.split(',') : ['men'];
  for (const f of factions) if (!FACTION_ORDER.includes(f)) { console.error(`There is no faction called ${f}. Try ${FACTION_ORDER.join(', ')}.`); process.exit(1); }
  const difficulty = typeof a.difficulty === 'string' ? a.difficulty.split(',') : 'normal';
  // The step may be written as a fraction, the way this header writes it: --dt 1/60.
  const [top, bottom = '1'] = typeof a.dt === 'string' ? a.dt.split('/') : ['1', '30'];
  const dt = Number(top) / Number(bottom);
  if (!(dt > 0)) { console.error(`A step of ${a.dt} seconds will not do. Try --dt 1/30.`); process.exit(1); }
  const result = playMatch({
    map: typeof a.map === 'string' ? a.map : 'desert',
    factions, difficulty,
    seed: a.seed !== undefined ? Number(a.seed) : 1,
    dt,
    maxMinutes: a.minutes !== undefined ? Number(a.minutes) : 40,
    styles: typeof a.styles === 'string' ? a.styles.split(',') : null,
    log: !!a.log,
  });
  if (a.json) console.log(JSON.stringify(result, null, 2));
  else {
    if (a.log) {
      for (const e of result.log) console.log(`${clockText(e.t).padStart(5)}  r${e.round}  ${e.text}`);
      console.log('');
    }
    console.log(summary(result));
  }
  process.exitCode = result.errors.length ? 1 : 0;
}
