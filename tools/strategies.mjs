// Scripted people, for the balance tool. Each one plays a seat the way a particular kind of person
// does: simply, on purpose, and only through game.command. None of them is clever. That is the
// point. Bots playing bots are a poor guide to how people play, so these stand in for people.
//
//   import { STRATEGIES, strategy } from './strategies.mjs';
//   playMatch({ map: 'desert', factions: ['men', 'orcs'], drivers: [strategy('kid'), null] });
//
// A strategy is a driver for playMatch: (game, playerId) => ({ step(dt) }). It looks round every
// second or so (a person is not a machine), and picks its own upgrade card in the intermission.
// Each has its own rng, made from the game's seed, its seat, and its name, so the same game plays
// out the same way every time. No Math.random, no clock.
//
// The cast:
//   rush          No mines, ever. Conscripts and archers at once, two to one, sent the shortest way
//                 in one lump as soon as there are 6. Again and again.
//   turtle        Towers and mines on every home spot first. Parties wait by the gate. From round
//                 7 on, everyone marches the shortest way, about every 45 seconds.
//   boom          A mine on every home spot before anything else. Then one big army, sent all at
//                 once when there is no room for more. Then another.
//                 (Once turtle and boom have put up as many buildings as they have home spots,
//                 rebuilding what was knocked down waits for spare money, so an army still comes.)
//   towers        Towers on every spot it holds, and the Bombard or Storm Spire when it has one.
//                 Three cheap units go to take the nearest zone nobody holds, for more spots. With
//                 every spot full, it buys a mixed army and sends lumps of 8.
//   barracks      The same, with barracks, every one pointed at the same enemy.
//   mass:<key>    Only that unit, and the cheapest thing it can until that is unlocked. Lumps of 8.
//                 Takes its unit's card when offered. Until then it takes any other unlock card,
//                 which makes its own card turn up sooner.
//   spam-action   A rusher who presses A the moment it lights up: at the biggest clump of enemies
//                 it can see, or at its own party for Call to Arms and Frenzy.
//   kid           A small child. Looks round every 2 to 4 seconds. Buys whatever is lit, at random.
//                 Sends parties of 1 to 3 down the same road every time. Now and then builds on a
//                 random spot (often a tower, rarely a mine). Presses A whenever it is ready, at
//                 wherever the cursor happens to be. Never defends. Takes the first card.
//   parent        A sensible first-timer. A mine or two, a tower when attacked, a small home guard
//                 sent to meet trouble, mixed parties of 6 down alternating roads, the action used
//                 on fights. Picks unlocks first.
//   idle          Has put the controller down to make a sandwich. Does nothing at all.
//   bot:<level>   A bot's brain in a person's seat, so with no bot income bonus. A yardstick.
//
// Exports: STRATEGIES (name -> driver factory), STRATEGY_ORDER, BLURBS, strategy(name) (which also
// understands 'mass:<key>' and 'bot:<level>'), massKeys(factionId), and roleOf(unitDef).
import { FACTIONS, UPGRADES, DIFFICULTY } from '../src/sim/config.js';
import { makeRng } from '../src/sim/rng.js';
import { createBots } from '../src/sim/bots.js';

const B = 0, Y = 1, X = 2;   // the war parties, in button order

// A short line about each, for reports.
export const BLURBS = {
  rush: 'No mines. Conscripts and archers in lumps of 6, the shortest way, forever.',
  turtle: 'Towers and mines first, everyone at home, and a march only from round 7.',
  boom: 'Mines on every home spot first, then one big army.',
  towers: 'Towers everywhere it may build, and the special if it shoots.',
  barracks: 'Barracks everywhere it may build, all pointed at one enemy.',
  'spam-action': 'A rusher who presses A the moment it is ready.',
  kid: 'A small child. Buys at random, sends 1 to 3 at a time, never defends.',
  parent: 'A sensible first-timer. A mine or two, mixed parties of 6.',
  idle: 'Has gone to make a sandwich.',
};

// What a unit is for. 'front' fights up close, 'ranged' shoots, 'siege' knocks on buildings,
// 'support' helps friends, and 'keg' goes boom.
export function roleOf(def) {
  if (def.traits.keg) return 'keg';
  if (def.tags.includes('support') || def.traits.healer || def.traits.cheerAura) return 'support';
  if (def.tags.includes('siege')) return 'siege';
  if (def.range > 0) return 'ranged';
  return 'front';
}

// Every unit key a faction can buy: the ones a mass:<key> strategy makes sense for.
export function massKeys(factionId) {
  const f = FACTIONS[factionId];
  return f ? f.unitOrder.filter((key) => f.units[key].buyable) : [];
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ------------------------------------------------------------------------------------------------
// The hands: what a person can see and press. Every press goes through game.command.
// ------------------------------------------------------------------------------------------------

function hands(game, id, name) {
  const p = game.players[id];
  const f = FACTIONS[p.faction];
  const rng = makeRng((Math.imul((game.seed >>> 0) + 1, 2654435761) ^ hash(name) ^ Math.imul(id + 1, 40503)) >>> 0);
  const cmd = (c) => game.command(id, c);
  const lit = (key) => Object.hasOwn(f.units, key) && f.units[key].buyable && !!p.unlocked[key];
  const k = {
    game, id, p, f, rng, cmd, lit,
    // Things on the map.
    units: () => game.units.filter((u) => u.owner === id && !u.dead),
    foes: () => game.units.filter((u) => u.team !== p.team && !u.dead),
    foeBuildings: () => game.buildings.filter((b) => b.team !== p.team && !b.dead),
    home: () => (p.home !== null ? game.buildingById(p.home) : null),
    gate() {
      const h = k.home();
      return h ? game.nav.nodes.get(game.map.slots[h.slot].node) : null;
    },
    routes: () => game.routesFor(id),
    shortest() {
      let best = null;
      for (const r of game.routesFor(id)) if (!best || r.length < best.length) best = r;
      return best;
    },
    // Free spots this player may build on. home: only in its own home zone.
    spots(homeOnly = false) {
      return game.spots.filter((s) => game.canBuild(id, s.index) && (!homeOnly || game.zones[s.zone].home === id));
    },
    // Lit units of a role, in panel order.
    ofRole: (role) => f.unitOrder.filter((key) => lit(key) && roleOf(f.units[key]) === role),
    cheapest() {
      let best = null, bestC = Infinity;
      for (const key of f.unitOrder) {
        if (!lit(key)) continue;
        const c = game.costOf(id, key);
        if (c < bestC) { bestC = c; best = key; }
      }
      return best;
    },
    afford: (key) => game.canBuy(id, key).ok,   // lit, room in the pop cap, and the money
    size: (i) => p.parties[i].reserve.length + p.parties[i].count,
    room: (i) => 12 - p.parties[i].reserve.length,
    popRoom: () => p.popCap - p.pop,
    recruit(key, party) {
      if (!lit(key) || k.room(party) <= 0 || !k.afford(key)) return false;
      return cmd({ type: 'recruit', unit: key, party }).ok;
    },
    build(kind, spot) {
      if (!spot || !p.unlocked[kind] || p.gold < game.costOf(id, kind)) return false;
      return cmd({ type: 'build', kind, spot: spot.index }).ok;
    },
    march(party, route) {
      if (!route || !k.size(party)) return false;
      return cmd({ type: 'march', party, route: route.id }).ok;
    },
    order(party, x, y) {
      if (party !== null && !k.size(party)) return false;
      return cmd({ type: 'order', party, x, y }).ok;
    },
    ready: () => p.action.cooldown <= 0,
    act(x, y) {
      if (p.action.cooldown > 0 || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      return cmd({ type: 'action', x, y }).ok;
    },
    // The unlock card's unit or building, or null for a boost.
    cardKey(upgradeId) {
      if (!UPGRADES[upgradeId] || UPGRADES[upgradeId].kind !== 'unlock') return null;
      const info = game.upgradeInfo(id, upgradeId);
      return info ? info.key : null;
    },
  };
  return k;
}

// The first offer that matches the earliest wish. A wish is an upgrade id or a test. Else card 0.
function pickFrom(k, wishes) {
  const offers = k.p.offers || [];
  for (const wish of wishes) {
    const i = offers.findIndex((id) => (typeof wish === 'function' ? wish(id) : id === wish));
    if (i >= 0) return i;
  }
  return 0;
}

const BOOSTS = ['b_blades', 'b_armor', 'b_bulk', 'b_income', 'b_muster', 'b_boots', 's_action', 's_static', 'b_quick', 'b_mines', 'b_towers', 'b_bricks'];

// The shell every strategy lives in. It looks round now and then while fighting, picks a card in
// the intermission, and does nothing once its player is out.
//   every: [least, most] seconds between looks round
//   think(k): one look round
//   tick(k, dt): every step, for things that cannot wait (pressing A the instant it lights up)
//   pick(k): the index of the card to take, or null to let the runner pick for it
function shell(game, id, name, { every = [1, 1], think = null, tick = null, pick = null } = {}) {
  const k = hands(game, id, name);
  let next = every[0] * k.rng();
  return {
    hands: k,
    step(dt) {
      const p = k.p;
      if (!p.alive) return;
      if (game.phase === 'intermission') {
        if (pick && !p.picked && p.offers && p.offers.length) {
          const i = pick(k);
          if (i !== null) k.cmd({ type: 'pick', index: Number.isInteger(i) && i >= 0 && i < p.offers.length ? i : 0 });
        }
        return;
      }
      if (game.phase !== 'fight') return;
      if (tick) tick(k, dt);
      if (game.time < next) return;
      next = game.time + every[0] + (every[1] - every[0]) * k.rng();
      if (think) think(k);
    },
  };
}

// ------------------------------------------------------------------------------------------------
// Bits more than one strategy uses
// ------------------------------------------------------------------------------------------------

// The biggest clump of enemy units within r of one another: { x, y, n }, or null.
function biggestClump(k, r) {
  const foes = k.foes();
  if (!foes.length) return null;
  let best = null;
  const stride = Math.max(1, Math.floor(foes.length / 60));   // a crowd of 200 should not make this slow
  for (let i = 0; i < foes.length; i += stride) {
    const a = foes[i];
    let n = 0, sx = 0, sy = 0;
    for (const b of foes) {
      if (Math.abs(b.x - a.x) > r || Math.abs(b.y - a.y) > r || Math.hypot(b.x - a.x, b.y - a.y) > r) continue;
      n++; sx += b.x; sy += b.y;
    }
    if (!best || n > best.n) best = { x: sx / n, y: sy / n, n };
  }
  return best;
}

// The own unit nearest an enemy keep: the front of its army. Or the home keep, with nobody out.
function frontOf(k) {
  const mine = k.units();
  const keeps = k.foeBuildings().filter((b) => b.kind === 'keep');
  if (!mine.length || !keeps.length) return k.home();
  let best = mine[0], bestD = Infinity;
  for (const u of mine) {
    for (const kp of keeps) {
      const d = Math.hypot(u.x - kp.x, u.y - kp.y);
      if (d < bestD) { bestD = d; best = u; }
    }
  }
  return best;
}

// Where a button-masher aims its action: the biggest clump of enemies, or the enemy building
// nearest its own army, or its own army for the actions that help friends.
function mashSpot(k) {
  const id = k.p.action.id;
  if (id === 'call' || id === 'frenzy') return frontOf(k);
  const clump = biggestClump(k, k.p.action.radius || 130);
  if (clump) return clump;
  const from = frontOf(k);
  if (!from) return null;
  let best = null, bestD = Infinity;
  for (const b of k.foeBuildings()) {
    const d = Math.hypot(b.x - from.x, b.y - from.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

// A spot to hold near home: just up the road from the gate, toward the middle of the map.
function doorstep(k) {
  const g = k.gate();
  if (!g) return null;
  const mx = k.game.map.width / 2 - g.x, my = k.game.map.height / 2 - g.y;
  const d = Math.hypot(mx, my) || 1;
  return { x: g.x + (mx / d) * 140, y: g.y + (my / d) * 140 };
}

// A fighter for a mixed party: front line and shooters, now and then something heavier.
function mixedKey(k, n) {
  const front = k.ofRole('front');
  const ranged = k.ofRole('ranged');
  const siege = k.ofRole('siege');
  let pool = n % 3 === 2 ? ranged : front;
  if (n % 8 === 7 && siege.length) pool = siege;
  if (!pool.length) pool = front.length ? front : ranged;
  const fits = pool.filter((key) => k.f.units[key].pop <= k.popRoom());
  return fits.length ? fits[k.rng.int(fits.length)] : null;
}

// Fill party `st.fill` with what choose() gives, and march it in lumps of `lump`. With no room
// left for more, a smaller lump goes, so a full pop cap never leaves everyone at home for good.
function lumps(k, st, lump, choose, route = () => k.shortest()) {
  const p = k.p;
  for (let tries = 0; tries < 8; tries++) {
    if (p.parties[st.fill].reserve.length >= lump) break;
    const key = st.key || choose(st.n);
    if (!key) break;
    st.key = key;   // a person saves for the thing they meant to buy
    if (!k.afford(key)) break;
    if (!k.recruit(key, st.fill)) break;
    st.key = null;
    st.n++;
  }
  const party = p.parties[st.fill];
  const stuck = !st.key || k.f.units[st.key].pop > k.popRoom() || party.reserve.length >= 12;
  const go = party.reserve.length >= lump
    || (stuck && party.reserve.length >= Math.min(4, lump))
    || (stuck && party.reserve.length > 0 && k.units().length === 0);
  if (go && k.march(st.fill, route())) {
    st.fill = st.fill === Y ? X : st.fill === X ? B : Y;
    st.key = null;
    return true;
  }
  return false;
}

// Three cheap units in party B, sent to take the nearest zone nobody holds. For more spots. It
// does not pick fights over zones someone else holds, and it buys a new three at most every 45 s.
function grabZone(k, st) {
  const { game, p } = k;
  if (game.time - (st.zoneAt ?? -99) < 12) return;
  st.zoneAt = game.time;
  const g = k.gate();
  if (!g) return;
  let zone = null, bestD = Infinity;
  for (const z of game.zones) {
    if (z.home !== null || z.owner !== null) continue;
    const d = Math.hypot(z.x - g.x, z.y - g.y);
    if (d < bestD) { bestD = d; zone = z; }
  }
  if (!zone) return;
  if (k.size(B) === 0 && game.time - (st.grabAt ?? -99) >= 45) {
    st.grabAt = game.time;
    for (let i = 0; i < 3; i++) {
      const key = k.cheapest();
      if (!key || !k.recruit(key, B)) break;
    }
  }
  const party = p.parties[B];
  const there = party.order && Math.hypot(party.order.x - zone.x, party.order.y - zone.y) < 30;
  if (k.size(B) && (!there || party.reserve.length)) k.order(B, zone.x, zone.y);
}

// True once it has put up as many buildings as it has home spots (or every spot is full). After
// that, rebuilding what was knocked down waits until there is money to spare, so a player whose
// mines keep getting flattened still gets an army some day.
function builtOut(k, st) {
  if (!st.out && (k.p.stats.built >= k.game.zones.filter((z) => z.home === k.id).reduce((n, z) => n + z.spots.length, 0) || k.spots(true).length === 0)) st.out = true;
  return !!st.out;
}

// ------------------------------------------------------------------------------------------------
// The strategies
// ------------------------------------------------------------------------------------------------

// No mines. Two conscripts for every archer, in lumps of 6, the shortest way. spam: press A the
// instant it lights up, too.
function rusher(name, spam) {
  return (game, id) => {
    const st = { fill: Y, n: 0, key: null, mashAt: -99 };
    return shell(game, id, name, {
      every: [0.5, 1],
      tick: spam ? (k) => {
        if (!k.ready() || game.time - st.mashAt < 0.25) return;
        st.mashAt = game.time;
        const at = mashSpot(k);
        if (at) k.act(at.x, at.y);
      } : null,
      think: (k) => lumps(k, st, 6, (n) => (n % 3 === 2 ? 'archer' : 'conscript')),
      pick: (k) => pickFrom(k, ['b_blades', 'b_armor', 'b_bulk', 'b_muster', 'b_boots', 'b_income', 's_action', 'b_quick']),
    });
  };
}

// Towers and mines first. Everyone waits by the gate. Only late does it march.
function turtle(game, id) {
  const PLAN = ['mine', 'tower', 'tower', 'mine', 'tower', 'mine'];
  const st = { n: 0, key: null, heldAt: -99, marchAt: -99, out: false };
  return shell(game, id, 'turtle', {
    every: [1, 2],
    think(k) {
      const p = k.p;
      // 1. The home zone, in PLAN order, until every spot is full. It saves up for these.
      const free = k.spots(true);
      const out = builtOut(k, st);
      if (free.length && (!out || p.gold >= game.costOf(id, 'tower') + 150)) {
        const have = { mine: p.owned.mine, tower: p.owned.tower };
        let kind = 'tower';
        for (const want of PLAN) { if (have[want] > 0) have[want]--; else { kind = want; break; } }
        const g = k.gate();
        if (g) free.sort((a, b) => Math.hypot(a.x - g.x, a.y - g.y) - Math.hypot(b.x - g.x, b.y - g.y));
        const spot = kind === 'tower' ? free[0] : free[free.length - 1];   // towers by the gate, mines at the back
        if (p.gold < game.costOf(id, kind)) return;
        k.build(kind, spot);
        if (!out) return;
      }
      // 2. Units, shooters first, into whichever party is smallest.
      for (let tries = 0; tries < 6; tries++) {
        const key = st.key || mixedKey(k, st.n + 2);   // +2: starts with a shooter
        if (!key) break;
        st.key = key;
        let party = B;
        for (const i of [Y, X]) if (k.size(i) < k.size(party)) party = i;
        if (!k.afford(key) || !k.recruit(key, party)) break;
        st.key = null;
        st.n++;
      }
      // 3. Late: everyone marches the shortest way, about every 45 seconds.
      const late = game.round >= 7;
      if (late) {
        let total = 0;
        for (let i = 0; i < 3; i++) total += p.parties[i].reserve.length;
        if (total >= 8 && game.time - st.marchAt >= 45) {
          const route = k.shortest();
          let sent = false;
          for (let i = 0; i < 3; i++) if (k.march(i, route)) sent = true;
          if (sent) st.marchAt = game.time;
        }
        return;
      }
      // 4. Before that: everyone waits by the gate.
      const at = doorstep(k);
      if (at && game.time - st.heldAt >= 8) {
        for (let i = 0; i < 3; i++) {
          const party = p.parties[i];
          if (party.reserve.length || (party.count && party.state !== 'holding')) k.order(i, at.x, at.y);
        }
        st.heldAt = game.time;
      }
    },
    pick: (k) => pickFrom(k, ['b_towers', 'b_bricks',
      (u) => k.cardKey(u) === 'special' && !!k.f.buildings.special.shoots,
      'b_mines', 'b_income', 'b_armor', 'u_catapult', 'u_ram', 'b_blades']),
  });
}

// A mine on every home spot first. Then one big army, sent all at once when there is no room left.
function boom(game, id) {
  const st = { n: 0, key: null, out: false };
  return shell(game, id, 'boom', {
    every: [1, 2],
    think(k) {
      const p = k.p;
      const free = k.spots(true);
      const out = builtOut(k, st);
      if (free.length && !out) {
        if (p.gold >= game.costOf(id, 'mine')) k.build('mine', free[0]);
        return;   // saving for the next mine, and nothing else
      }
      if (free.length && p.gold >= game.costOf(id, 'mine') + 150) k.build('mine', free[0]);
      for (let tries = 0; tries < 10; tries++) {
        const key = st.key || mixedKey(k, st.n);
        if (!key) break;
        st.key = key;
        let party = B;
        for (const i of [Y, X]) if (p.parties[i].reserve.length < p.parties[party].reserve.length) party = i;
        if (!k.afford(key) || !k.recruit(key, party)) break;
        st.key = null;
        st.n++;
      }
      let waiting = 0, full = true;
      for (let i = 0; i < 3; i++) { waiting += p.parties[i].reserve.length; if (p.parties[i].reserve.length < 12) full = false; }
      const capped = k.popRoom() < 1 || (st.key && k.f.units[st.key].pop > k.popRoom());
      if (waiting >= 8 && (capped || full)) {
        const route = k.shortest();
        for (let i = 0; i < 3; i++) k.march(i, route);
      }
    },
    pick: (k) => pickFrom(k, ['b_mines', 'b_income', 'u_catapult', 'u_ram', 'b_muster', 'b_blades', 'b_armor', 's_static']),
  });
}

// Spends nearly everything on one kind of building, wherever it may build. A few cheap units go
// to take a zone for more spots. With every spot full, a mixed army in lumps of 8.
function builder(name, kindFor, after = null) {
  return (game, id) => {
    const st = { fill: Y, n: 0, key: null, zoneAt: -99 };
    return shell(game, id, name, {
      every: [1, 2],
      think(k) {
        const p = k.p;
        if (after) after(k, st);
        grabZone(k, st);
        const free = k.spots(false);
        if (free.length) {
          const h = k.home();
          if (h) free.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y));
          const kind = kindFor(k);
          if (p.gold >= game.costOf(id, kind)) k.build(kind, free[0]);
          return;   // saving for the next one
        }
        lumps(k, st, 8, (n) => mixedKey(k, n));
      },
      pick: null,
    });
  };
}

function towers(game, id) {
  const shoots = !!FACTIONS[game.players[id].faction].buildings.special.shoots;
  const make = builder('towers', (k) => {
    const p = k.p;
    if (shoots && p.unlocked.special && p.owned.special * 2 < p.owned.tower) return 'special';
    return 'tower';
  });
  const d = make(game, id);
  const k = d.hands;
  const prefs = ['b_towers', 'b_bricks', (u) => shoots && k.cardKey(u) === 'special', 'b_income', 'b_mines', 'b_armor', 'b_blades'];
  return withPick(game, id, d, () => pickFrom(k, prefs));
}

function barracks(game, id) {
  let foe = null;
  // Every barracks points at the same enemy: the first one it saw, until that one is out.
  const point = (k) => {
    const targets = game.targetsFor(id);
    if (!targets.length) return;
    if (foe === null || !targets.includes(foe)) foe = targets[0];
    for (const b of game.buildings) {
      if (b.dead || b.owner !== id || b.kind !== 'barracks') continue;
      if (b.assign && b.assign.mode === 'route' && b.assign.target === foe) continue;
      k.cmd({ type: 'assign', building: b.id, mode: 'route', target: foe });
    }
  };
  const d = builder('barracks', () => 'barracks', point)(game, id);
  const k = d.hands;
  return withPick(game, id, d, () => pickFrom(k, ['b_bunks', 'b_income', 'b_blades', 'b_armor', 'b_bricks', 'b_mines']));
}

// Wraps a driver so it picks its cards with `pick`.
function withPick(game, id, d, pick) {
  const p = game.players[id];
  return {
    hands: d.hands,
    step(dt) {
      if (game.phase === 'intermission' && p.alive && !p.picked && p.offers && p.offers.length) {
        const i = pick();
        d.hands.cmd({ type: 'pick', index: Number.isInteger(i) && i >= 0 && i < p.offers.length ? i : 0 });
        return;
      }
      d.step(dt);
    },
  };
}

// Only one unit, in lumps of 8. Until it is unlocked: the cheapest thing it can buy.
function mass(key) {
  return (game, id) => {
    const st = { fill: Y, n: 0, key: null };
    const f = FACTIONS[game.players[id].faction];
    const has = Object.hasOwn(f.units, key) && f.units[key].buyable;
    return shell(game, id, `mass:${key}`, {
      every: [0.75, 1.5],
      think(k) {
        // Its unit has just been unlocked: stop saving for the stopgap.
        if (has && k.lit(key) && st.key && st.key !== key) st.key = null;
        lumps(k, st, 8, () => (has && k.lit(key) ? key : k.cheapest()));
      },
      pick: (k) => {
        if (!has || k.lit(key)) return pickFrom(k, ['b_blades', 'b_armor', 'b_bulk', 'b_muster', 'b_boots', 'b_income']);
        // Its own card if offered. Else any other unlock, so its own turns up sooner.
        return pickFrom(k, [(u) => k.cardKey(u) === key, (u) => UPGRADES[u].kind === 'unlock', 'b_blades', 'b_armor', 'b_bulk']);
      },
    });
  };
}

// A small child. Slow, cheerful, and a little random.
function kid(game, id) {
  const st = { road: null, want: [1, 2, 3] };
  return shell(game, id, 'kid', {
    every: [2, 4],
    think(k) {
      const { p, rng } = k;
      // Whatever is lit, at random, into whichever button is nearest the thumb.
      const buys = rng() < 0.3 ? 2 : 1;
      for (let b = 0; b < buys; b++) {
        const lit = k.f.unitOrder.filter((key) => k.lit(key) && k.afford(key));
        if (!lit.length) break;
        k.recruit(lit[rng.int(lit.length)], rng.int(3));
      }
      // Now and then, a building on a random spot. Often a tower, rarely a mine.
      if (rng() < 0.15) {
        const free = k.spots(false);
        if (free.length) {
          const roll = rng();
          let kind = roll < 0.6 ? 'tower' : roll < 0.85 ? 'barracks' : roll < 0.95 ? 'mine' : 'special';
          if (!p.unlocked[kind]) kind = 'tower';
          k.build(kind, free[rng.int(free.length)]);
        }
      }
      // Parties of 1 to 3, down the same road every time.
      for (let i = 0; i < 3; i++) {
        if (p.parties[i].reserve.length < st.want[i]) continue;
        const routes = k.routes();
        if (!routes.length) break;
        if (!st.road || !routes.some((r) => r.id === st.road.id)) st.road = routes[rng.int(routes.length)];
        if (k.march(i, st.road)) st.want[i] = 1 + rng.int(3);
      }
      // A, whenever it is ready, wherever the cursor happens to be: somewhere near its own units.
      if (k.ready()) {
        const mine = k.units();
        const at = mine.length ? mine[rng.int(mine.length)] : k.home();
        if (at) k.act(at.x + (rng() * 2 - 1) * 200, at.y + (rng() * 2 - 1) * 200);
      }
    },
    pick: () => 0,
  });
}

// A sensible first-timer.
function parent(game, id) {
  const MIX = ['front', 'front', 'ranged', 'ranged', 'extra', 'siege'];
  const st = { fill: Y, slot: 0, key: null, marches: 0, towerAt: -99, guardAt: -99, guardSpot: null };
  // The unit for one place in the mix. A person saves up for the thing they chose.
  const choose = (k, role) => {
    let pool = role === 'extra'
      ? k.f.unitOrder.filter((key) => k.lit(key) && k.f.units[key].base === null)
      : k.ofRole(role);
    if (!pool.length) pool = k.ofRole(role === 'siege' || role === 'extra' ? 'front' : role);
    if (!pool.length) pool = k.ofRole('front');
    const fits = pool.filter((key) => k.f.units[key].pop <= k.popRoom());
    return fits.length ? fits[k.rng.int(fits.length)] : null;
  };
  return shell(game, id, 'parent', {
    every: [1.5, 2.5],
    think(k) {
      const p = k.p;
      const home = k.home();
      if (!home) return;
      // Trouble at home: a tower, and the home guard goes to meet them.
      const near = k.foes().filter((u) => Math.hypot(u.x - home.x, u.y - home.y) < 600);
      if (near.length >= 2) {
        const cx = near.reduce((s, u) => s + u.x, 0) / near.length;
        const cy = near.reduce((s, u) => s + u.y, 0) / near.length;
        if (game.time - st.towerAt > 20) {
          const free = k.spots(true).sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
          if (free.length && k.build('tower', free[0])) st.towerAt = game.time;
        }
        const at = { x: (cx + home.x) / 2, y: (cy + home.y) / 2 };
        const moved = !st.guardSpot || Math.hypot(at.x - st.guardSpot.x, at.y - st.guardSpot.y) > 200;
        if (k.size(B) && (moved || game.time - st.guardAt > 10)) {
          if (k.order(B, at.x, at.y)) { st.guardAt = game.time; st.guardSpot = at; }
        }
      }
      // The action, on a fight.
      if (k.ready()) {
        const fighting = k.units().filter((u) => u.tgt && !u.tgt.dead && u.tgt.type !== undefined);
        if (fighting.length >= 3) {
          const helpers = p.action.id === 'call' || p.action.id === 'frenzy';
          const pts = helpers ? fighting : fighting.map((u) => u.tgt);
          let x = pts.reduce((s, u) => s + u.x, 0) / pts.length;
          let y = pts.reduce((s, u) => s + u.y, 0) / pts.length;
          if (helpers) {
            // The fight may be in two places. Shout at the one of ours nearest the middle.
            let best = fighting[0];
            for (const u of fighting) if (Math.hypot(u.x - x, u.y - y) < Math.hypot(best.x - x, best.y - y)) best = u;
            x = best.x; y = best.y;
          }
          k.act(x, y);
        }
      }
      // A mine at once, and a second one after two minutes. Saves up for them.
      const wantMines = game.time > 120 ? 2 : 1;
      const free = k.spots(true);
      if (p.owned.mine < wantMines && free.length) {
        if (!k.build('mine', free[free.length - 1])) return;
      }
      // After the first wave, a home guard of 3 in party B. Otherwise parties of 6 in Y and X.
      for (let tries = 0; tries < 4; tries++) {
        const guard = st.marches >= 1 && k.size(B) < 3;
        const party = guard ? B : st.fill;
        if (!guard && p.parties[party].reserve.length >= 6) break;
        const key = st.key || choose(k, guard ? 'front' : MIX[st.slot % MIX.length]);
        if (!key) break;
        st.key = key;
        if (!k.afford(key) || !k.recruit(key, party)) break;
        st.key = null;
        if (!guard) st.slot++;
      }
      if (p.parties[st.fill].reserve.length >= 6) {
        const routes = k.routes();
        if (routes.length && k.march(st.fill, routes[st.marches % routes.length])) {
          st.marches++;
          st.fill = st.fill === Y ? X : Y;
          st.slot = 0;
        }
      }
    },
    // Unlocks first (units before the building), then the plain sensible boosts.
    pick: (k) => pickFrom(k, [
      (u) => UPGRADES[u].kind === 'unlock' && k.cardKey(u) !== 'special',
      (u) => UPGRADES[u].kind === 'unlock',
      ...BOOSTS,
    ]),
  });
}

// A bot's brain in a person's seat. The seat stays a person's, so there is no bot income bonus.
function botSeat(level) {
  return (game, id) => {
    const bots = createBots(game, { difficulty: level });
    for (const other of [...bots.brains.keys()]) bots.release(other);
    bots.adopt(id, { difficulty: level });
    return { brain: bots.brains.get(id), step: (dt) => bots.step(dt) };
  };
}

const idle = () => ({ step() {} });

export const STRATEGIES = {
  rush: rusher('rush', false),
  turtle,
  boom,
  towers,
  barracks,
  'spam-action': rusher('spam-action', true),
  kid,
  parent,
  idle,
};
export const STRATEGY_ORDER = Object.keys(STRATEGIES);

// The driver factory for a strategy name: one of STRATEGY_ORDER, 'mass:<unitKey>', or 'bot:<level>'.
export function strategy(name) {
  if (typeof name !== 'string') throw new Error('A strategy needs a name.');
  if (Object.hasOwn(STRATEGIES, name)) return STRATEGIES[name];
  if (name.startsWith('mass:') && name.length > 5) return mass(name.slice(5));
  if (name === 'bot') return botSeat('normal');
  if (name.startsWith('bot:') && Object.hasOwn(DIFFICULTY, name.slice(4))) return botSeat(name.slice(4));
  throw new Error(`There is no strategy called ${name}. Try one of ${STRATEGY_ORDER.join(', ')}, mass:<unit>, or bot:<level>.`);
}
