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
//                 it can see, or at its own party for Call to Arms, Frenzy, and the Rainbow. It
//                 knows the Nutria Swarm cannot go inside an enemy wall.
//   kid           A small child. Looks round every 2 to 4 seconds. Buys whatever is lit, at random.
//                 Sends parties of 1 to 3 down the same road every time: the one the road picker
//                 offers first. Loves dungeons: from round 3, its biggest party is for the dungeon
//                 (it marches nowhere else), and in it goes, whatever is in there, the moment it has
//                 8 and a door is open with nobody at home's door; out again, down its road. Once it
//                 has its first ten units, it walls home the first time it has the money (once: a
//                 wall that falls is forgotten). Now and then sets its heart on a building (often a
//                 tower, rarely a mine), saves up for it, and puts it on a random spot. Presses A,
//                 and the super's button, whenever they are ready, at wherever the cursor happens to
//                 be. Never defends. Takes the first card (the super, when it comes).
//   parent        A sensible first-timer on their second or third game, who has read the tips. Three
//                 mines over the first five minutes, a tower when attacked, a home guard sent to meet
//                 trouble (and the other parties called back when it is a crowd), mixed parties of 6
//                 down each road in turn, the action used on fights, and the super on the biggest
//                 fight (6 or more of its own in it; The Big Chew once 4 of its own are knocking on
//                 buildings). From round 5, a full party goes into an open dungeon first when it has
//                 half as much health again, all together, as the monster there when it is well (the
//                 door shows it): it gathers a little short of the door, goes in all together, and
//                 on down its road when it comes out. Picks the super first, then unlocks.
//   idle          Has put the controller down to make a sandwich. Does nothing at all.
//   flood         A cheap trick: one mine, a barracks on every spot it may build (all pointed at the
//                 nearest enemy keep), a guard of 3, then conscripts and archers sent in lumps of 10,
//                 every party down the shortest road at once. Uses its action near its own fights.
//   deathball     A cheap trick: two mines, then everything waits at home until 34 are there, and
//                 every party goes down the shortest road at once. Again and again.
//   greed         A cheap trick: a mine on every home spot first (and the Market), then one huge army
//                 sent all at once when the cap is reached.
//   camp          A cheap trick: two mines, a crowd kept at home until 2:00, then everyone stands just
//                 outside the nearest enemy keep's reach, in front of its gate, and new recruits follow.
//   waller        Has just found the wall card. A wall round every zone it owns, home first, saving up
//                 for each; towers in its walled zones (a mine now and then), and three cheap units off
//                 to take another zone to wall; a few cheap ones for trouble at home. From round 6, one
//                 big crowd, sent all at once when 30 wait. Action on fights, super on the biggest.
//   delver        Lives on dungeon loot. One mine (a second at 2:30), a guard of 3, and two parties of
//                 front line and shooters (a Veteran now and then) that take turns in the nearest open
//                 dungeon, each sent once it has half as much health again as the monster there when
//                 it is well (both together once one is not enough), gathered short of the door to go
//                 in all together, and home again after to fill up. From round 7, one big crowd down
//                 the shortest road when 24 wait. Action on fights, super on the biggest.
//   bot:<level>   A bot's brain in a person's seat, so it earns what a person earns. A yardstick.
//
// A party's state, as the rules keep it (party.state): 'home', 'marching', 'holding', or 'delving'
// (some of its units are in a dungeon, off the map: they come out with the party's plan as it is
// then). An order within RULES.dungeon.radius of a door is an order into that dungeon.
//
// Exports: STRATEGIES (name -> driver factory), STRATEGY_ORDER, BLURBS, strategy(name) (which also
// understands 'mass:<key>' and 'bot:<level>'), massKeys(factionId), and roleOf(unitDef).
import { FACTIONS, UPGRADES, DIFFICULTY } from '../src/sim/config.js';
import { makeRng } from '../src/sim/rng.js';
import { createBots } from '../src/sim/bots.js';
import { wallAt } from '../src/sim/units.js';

const B = 0, Y = 1, X = 2;   // the war parties, in button order

// A short line about each, for reports.
export const BLURBS = {
  rush: 'No mines. Conscripts and archers in lumps of 6, the shortest way, forever.',
  turtle: 'Towers and mines first, everyone at home, and a march only from round 7.',
  boom: 'Mines on every home spot first, then one big army.',
  towers: 'Towers everywhere it may build, and the special if it shoots.',
  barracks: 'Barracks everywhere it may build, all pointed at one enemy.',
  'spam-action': 'A rusher who presses A the moment it is ready.',
  kid: 'A small child. Buys at random, walls home, mashes the super, sends 1 to 3 at a time, loves a dungeon, never defends.',
  parent: 'A sensible first-timer. Three mines, a tower and the home guard when attacked, mixed parties of 6 (into a dungeon first when big enough), the super on the biggest fight.',
  idle: 'Has gone to make a sandwich.',
  flood: 'One mine, barracks on every spot at one keep, then lumps of 10 down one road.',
  deathball: 'Two mines, then everything waits at home and goes at once at 34.',
  greed: 'Mines on every home spot, then one huge army at the cap.',
  camp: 'Two mines, then at 2:00 everyone stands at the enemy\'s door, and stays.',
  waller: 'Walls every zone it owns, then towers in them, then one big crowd late.',
  delver: 'Lives on dungeon loot: two parties take turns in the dungeons, then one big crowd late.',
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
    // True where an enemy wall stands round the spot: the Nutria Swarm cannot go there, and a
    // person sees the wall.
    walled: (x, y) => wallAt(game, p.team, x, y),
    act(x, y) {
      if (p.action.cooldown > 0 || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      return cmd({ type: 'action', x, y }).ok;
    },
    // The super: its own button, once its card is taken.
    superReady: () => p.super.unlocked && p.super.cooldown <= 0,
    sup(x, y) {
      if (!k.superReady() || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      return cmd({ type: 'super', x, y }).ok;
    },
    // Its own home zone's index, or -1.
    homeZone: () => game.zones.findIndex((z) => z.home === id),
    // A wall round a zone it owns, if it can have one now.
    wall(zi) {
      if (!game.canWall(id, zi).ok) return false;
      return cmd({ type: 'wall', zone: zi }).ok;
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
// The special buildings an unlock card can open up, for the scripts that want units first.
const BUILDINGS = ['special', 'special2'];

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

// The biggest clump of enemy units within r of one another: { x, y, n }, or null. outside: only
// enemies outside any enemy wall.
function biggestClump(k, r, outside = false) {
  const foes = outside ? k.foes().filter((u) => !k.walled(u.x, u.y)) : k.foes();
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
// nearest its own army, or its own army for the actions that help friends. Not inside an enemy
// wall for the Nutria Swarm, which cannot go there.
function mashSpot(k) {
  const id = k.p.action.id;
  if (id === 'call' || id === 'frenzy' || id === 'rainbow') return frontOf(k);
  const outside = id === 'swarm';
  const clump = biggestClump(k, k.p.action.radius || 130, outside);
  if (clump && !(outside && k.walled(clump.x, clump.y))) return clump;
  const from = frontOf(k);
  if (!from) return null;
  let best = null, bestD = Infinity;
  for (const b of k.foeBuildings()) {
    if (outside && k.walled(b.x, b.y)) continue;
    const d = Math.hypot(b.x - from.x, b.y - from.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

// The biggest fight its own units are in: the middle of what the most of them, close together, are
// hitting. { x, y, n, at } (at: the thing nearest the middle that they hit), or null with fewer
// than `least` of its own fighting.
function biggestFight(k, least) {
  const fighting = k.units().filter((u) => u.tgt && !u.tgt.dead);
  if (fighting.length < least) return null;
  let best = null;
  const stride = Math.max(1, Math.floor(fighting.length / 40));
  for (let i = 0; i < fighting.length; i += stride) {
    const a = fighting[i];
    const near = fighting.filter((u) => Math.hypot(u.x - a.x, u.y - a.y) < 300);
    if (!best || near.length > best.length) best = near;
  }
  if (best.length < least) return null;
  const x = best.reduce((s, u) => s + u.tgt.x, 0) / best.length;
  const y = best.reduce((s, u) => s + u.tgt.y, 0) / best.length;
  let at = best[0].tgt;
  for (const u of best) if (Math.hypot(u.tgt.x - x, u.tgt.y - y) < Math.hypot(at.x - x, at.y - y)) at = u.tgt;
  return { x, y, n: best.length, at };
}

// The super, the way a sensible person uses it: at the biggest fight, once 6 or more of its own are
// in it. Gerald goes to the enemy building nearest the fight (he only knocks on buildings), and
// Overgrowth onto the enemy shooter nearest it. Call Mom flies from home over the fight. The others
// work anywhere, so the fight will do. The Big Chew is only for buildings: once 4 or more of its own
// are knocking on them.
function superAtFight(k) {
  if (!k.superReady()) return;
  const id = k.p.super.id;
  if (id === 'chew') {
    const at = k.units().filter((u) => u.tgt && !u.tgt.dead && u.tgt.kind !== undefined);
    if (at.length >= 4) k.sup(at[0].x, at[0].y);
    return;
  }
  const fight = biggestFight(k, 6);
  if (!fight) return;
  if (id === 'gerald' || id === 'overgrowth') {
    let best = null, bestD = id === 'gerald' ? 600 : 500;
    for (const b of k.foeBuildings()) {
      if (id === 'overgrowth' && !b.def.shoots) continue;
      const d = Math.hypot(b.x - fight.x, b.y - fight.y);
      if (d < bestD) { bestD = d; best = b; }
    }
    if (best) k.sup(best.x, best.y);
    return;
  }
  k.sup(fight.x, fight.y);
}

// The open dungeon nearest home whose monster a party can take on, by a person's rule of thumb: the
// door shows the monster's health, and the party has more health all together than `times` that
// (or than `times` what it has when it is well, with `well`). health: the party's (healthOf), or
// Infinity for a child, who does no sums at all. Or null.
function doorFor(k, health, times = 1, well = false) {
  const g = k.gate();
  if (!g) return null;
  let best = null, bestD = Infinity;
  for (const d of k.game.dungeons) {
    if (d.state !== 'open' || health < (well ? d.maxHp : d.hp) * times) continue;
    const dd = Math.hypot(d.x - g.x, d.y - g.y);
    if (dd < bestD) { bestD = dd; best = d; }
  }
  return best;
}

// The health of a party, all together: its units out on the map, and those waiting at home.
function healthOf(k, i) {
  let hp = 0;
  for (const key of k.p.parties[i].reserve) hp += k.f.units[key].hp * k.p.mods.unitHp;
  for (const u of k.game.units) if (!u.dead && u.owner === k.id && u.party === i) hp += u.hp;
  return hp;
}

// A trip into a dungeon the careful way: the party waits a little short of the door (toward its
// gate) for everyone, then in they all go together (units that go in one by one are beaten one by
// one). startTrip(k, i, door) sends party i off and gives the trip, or null. tripStep(k, trip), every
// look, gives what it is up to: 'gathering', 'in' (going in, in there, or waiting at the door),
// 'out' (out again, with someone left), 'gone' (everyone went home for snacks), or 'off' (the door
// would not open for a minute: it gives up, and the party is where it is).
function startTrip(k, i, door) {
  const g = k.gate();
  if (!g) return null;
  const d = Math.hypot(g.x - door.x, g.y - door.y) || 1;
  const at = { x: door.x + ((g.x - door.x) / d) * 200, y: door.y + ((g.y - door.y) / d) * 200 };
  return k.order(i, at.x, at.y) ? { i, door, at, gather: true, t: k.game.time } : null;
}
function tripStep(k, tr) {
  if (!k.size(tr.i)) return 'gone';
  if (!tr.gather) return inDungeon(k, tr.i) ? 'in' : 'out';
  const us = k.units().filter((u) => u.party === tr.i);
  const there = us.filter((u) => Math.hypot(u.x - tr.at.x, u.y - tr.at.y) < 160).length;
  if (tr.door.state === 'open' && !k.p.parties[tr.i].reserve.length && (there >= us.length || k.game.time - tr.t > 40)) {
    if (k.order(tr.i, tr.door.x, tr.door.y)) tr.gather = false;
    return 'in';
  }
  return tr.door.state !== 'open' && k.game.time - tr.t > 60 ? 'off' : 'gathering';
}

// True while party i is sent into a dungeon and has anyone out on the map or in there.
function inDungeon(k, i) {
  const q = k.p.parties[i];
  return !!q.order && q.order.dungeon !== undefined && q.count > 0;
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
          if (party.reserve.length || (party.count && party.state !== 'holding' && party.state !== 'delving')) k.order(i, at.x, at.y);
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
  const st = { road: null, want: [1, 2, 3], wish: null, walled: false, delve: -1, saving: -1, sulk: -99 };
  return shell(game, id, 'kid', {
    every: [2, 4],
    think(k) {
      const { p, rng } = k;
      // A wall round home, the first time it has the money for one after its first ten units: a
      // child loves a wall. It does not save up for it, so the wall comes when its pockets happen to
      // be full (often while it saves for something else). Once it falls, it is forgotten. (Put up
      // after the first three units, or again every time it had the money, the wall took the units
      // that win a child its early games: two children beat easy on the meadow half as often.)
      const home = k.homeZone();
      if (!st.walled && home >= 0 && p.stats.trained >= 10 && k.wall(home)) st.walled = true;
      // Now and then (about once a minute and a bit) it sets its heart on a building: often a tower,
      // rarely a mine. It saves up for that, buying nothing else, and puts it on a random spot the
      // moment it can. (Buying units first, it never had the money for one.)
      if (!st.wish && rng() < 0.04) {
        const roll = rng();
        st.wish = roll < 0.6 ? 'tower' : roll < 0.85 ? 'barracks' : roll < 0.95 ? 'mine' : roll < 0.975 ? 'special' : 'special2';
        if (!p.unlocked[st.wish]) st.wish = 'tower';
      }
      if (st.wish) {
        const free = k.spots(false);
        if (!free.length) st.wish = null;
        else if (p.gold >= game.costOf(id, st.wish)) {
          k.build(st.wish, free[rng.int(free.length)]);
          st.wish = null;
        }
      }
      // Otherwise, whatever is lit, at random, into whichever button is nearest the thumb.
      const buys = st.wish ? 0 : rng() < 0.3 ? 2 : 1;
      for (let b = 0; b < buys; b++) {
        const lit = k.f.unitOrder.filter((key) => k.lit(key) && k.afford(key));
        if (!lit.length) break;
        k.recruit(lit[rng.int(lit.length)], rng.int(3));
      }
      // A door! From round 3 (before that it is busy finding the buttons), once it has seen a
      // dungeon open, its biggest party is for the dungeon: it marches nowhere else, and the moment
      // it has eight (as far as a child counts) and a door is open with nobody at home's door, in it
      // goes, whatever is in there. One party at a time. Out again with the loot, off they go down
      // its road to show everyone, and it thinks of other things for a minute and a half. A monster
      // that sent them all home for snacks is not its friend for two and a half. (Sent in from the
      // start, at every chance, with whatever it had, often one or two, a child fed the dungeons
      // thirty units a game, and a parent and a child beat two easy bots one game in eight, not six
      // in ten. Saving six from the start, two in five.)
      if (st.delve >= 0 && !inDungeon(k, st.delve)) {
        const routes = k.routes();
        if (!st.road || !routes.some((r) => r.id === st.road.id)) st.road = routes[0] || null;
        if (!p.parties[st.delve].count) st.sulk = game.time + 150;
        else { st.sulk = game.time + 90; k.march(st.delve, st.road); }
        st.delve = -1;
      }
      if (st.delve < 0 && game.time >= st.sulk && game.round >= 3) {
        const door = doorFor(k, Infinity);
        if (st.saving < 0 && door) {
          for (let i = 0; i < 3; i++) if (k.size(i) > 0 && (st.saving < 0 || k.size(i) > k.size(st.saving))) st.saving = i;
        }
        if (st.saving >= 0 && door && k.size(st.saving) >= 8 && !crowdAtHome(k) && k.order(st.saving, door.x, door.y)) {
          st.delve = st.saving;
          st.saving = -1;
        }
      }
      // Parties of 1 to 3, down the same road every time: the one the road picker offers first,
      // since pressing the party's button twice takes it.
      for (let i = 0; i < 3; i++) {
        if (i === st.delve || i === st.saving || p.parties[i].reserve.length < st.want[i]) continue;
        const routes = k.routes();
        if (!routes.length) break;
        if (!st.road || !routes.some((r) => r.id === st.road.id)) st.road = routes[0];
        if (k.march(i, st.road)) st.want[i] = 1 + rng.int(3);
      }
      // A, whenever it is ready, wherever the cursor happens to be: somewhere near its own units. And
      // the super's button too, the moment it lights up.
      for (const [ready, press] of [[k.ready, k.act], [k.superReady, k.sup]]) {
        if (!ready()) continue;
        const mine = k.units();
        const at = mine.length ? mine[rng.int(mine.length)] : k.home();
        if (at) press(at.x + (rng() * 2 - 1) * 200, at.y + (rng() * 2 - 1) * 200);
      }
    },
    pick: () => 0,
  });
}

// A sensible first-timer, on their second or third game. They have read the tips on the title page:
// build a mine early, put a tower where the road comes in, and send everybody home when the keep is
// in trouble. They are not quick, and they do not plan ahead.
function parent(game, id) {
  const MIX = ['front', 'front', 'ranged', 'ranged', 'extra', 'siege'];
  const st = { fill: Y, slot: 0, key: null, marches: 0, towerAt: -99, guardAt: -99, guardSpot: null, calledAt: -99, trip: null, delveAt: -99 };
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
      // Trouble at home: a tower if there is money for one, the home guard goes to meet them, and
      // with a real crowd at the door, any party still near home comes back to help.
      const near = k.foes().filter((u) => Math.hypot(u.x - home.x, u.y - home.y) < 600);
      const trouble = near.length >= 2;
      if (trouble) {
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
        if (near.length >= 5 && game.time - st.calledAt > 10) {
          const mine = k.units();
          for (const i of [Y, X]) {
            const us = mine.filter((u) => u.party === i);
            const close = us.filter((u) => Math.hypot(u.x - home.x, u.y - home.y) < 1200).length;
            if ((us.length && close * 2 >= us.length) || (!us.length && p.parties[i].reserve.length)) k.order(i, at.x, at.y);
          }
          st.calledAt = game.time;
        }
      }
      // The action, on a fight. The ones that help friends go on its own, and the Nutria Swarm,
      // which cannot go inside an enemy wall, beside its own when the fight is in there.
      if (k.ready()) {
        const fighting = k.units().filter((u) => u.tgt && !u.tgt.dead && u.tgt.type !== undefined);
        if (fighting.length >= 3) {
          const id = p.action.id;
          const helpers = id === 'call' || id === 'frenzy' || id === 'rainbow';
          const pts = helpers ? fighting : fighting.map((u) => u.tgt);
          let x = pts.reduce((s, u) => s + u.x, 0) / pts.length;
          let y = pts.reduce((s, u) => s + u.y, 0) / pts.length;
          if (helpers || (id === 'swarm' && k.walled(x, y))) {
            // The fight may be in two places. Shout at the one of ours nearest the middle.
            let best = fighting[0];
            for (const u of fighting) if (Math.hypot(u.x - x, u.y - y) < Math.hypot(best.x - x, best.y - y)) best = u;
            x = best.x; y = best.y;
          }
          if (!(id === 'swarm' && k.walled(x, y))) k.act(x, y);
        }
      }
      // The super, at the biggest fight.
      superAtFight(k);
      // Mines: one at once, a second after a minute and a half, a third after five minutes. It saves
      // up for them, but not with enemies at the door: then the money goes on defenders.
      const wantMines = game.time > 300 ? 3 : game.time > 90 ? 2 : 1;
      const free = k.spots(true);
      if (!trouble && p.owned.mine < wantMines && free.length) {
        if (!k.build('mine', free[free.length - 1])) return;
      }
      // After the first wave, a home guard of 3 in party B, and up to 6 while there is trouble.
      // Otherwise parties of 6 in Y and X. Under attack it buys what it can pay for now.
      for (let tries = 0; tries < 4; tries++) {
        const guard = (st.marches >= 1 && k.size(B) < 3) || (trouble && k.size(B) < 6);
        const party = guard ? B : st.fill;
        if (!guard && p.parties[party].reserve.length >= 6) break;
        if (trouble && st.key && !k.afford(st.key)) st.key = null;
        const key = st.key || choose(k, guard ? 'front' : MIX[st.slot % MIX.length]);
        if (!key) break;
        st.key = key;
        if (!k.afford(key) || !k.recruit(key, party)) break;
        st.key = null;
        if (!guard) st.slot++;
      }
      // A full party marches, down each road in turn. Not while the keep is in trouble. From round
      // 5 (by then its first waves have done their work), with a dungeon open and the party plainly
      // a match for its monster (half as much health again, all together, as the monster has when
      // it is well: it mends while they walk), into the dungeon first: the party waits a little
      // short of the door for everyone, then in they all go (startTrip), and once out, on down its
      // road. A trip that sent them all home
      // for snacks puts it off dungeons for three minutes. (Going from the start whenever its party
      // had the monster's health, it lost twenty units a game in there, and a parent and a child
      // beat two easy bots a third of the time, not six in ten. Every trip, won or lost, is a wave
      // that does not go: from round 1, even with all of them won, two in five.)
      const routes = k.routes();
      const trip = st.trip ? tripStep(k, st.trip) : null;
      if (trip === 'gone') { st.trip = null; st.delveAt = game.time + 180; }
      else if (trip === 'out' || trip === 'off') {
        if (routes.length && k.march(st.trip.i, routes[st.marches % routes.length])) st.marches++;
        st.trip = null;
      }
      if (!trouble && p.parties[st.fill].reserve.length >= 6) {
        const door = !st.trip && game.time >= st.delveAt && game.round >= 5 ? doorFor(k, healthOf(k, st.fill), 1.5, true) : null;
        const trip = door ? startTrip(k, st.fill, door) : null;
        if (trip) {
          st.trip = trip;
          st.fill = st.fill === Y ? X : Y;
          st.slot = 0;
        } else if (routes.length && k.march(st.fill, routes[st.marches % routes.length])) {
          st.marches++;
          st.fill = st.fill === Y ? X : Y;
          st.slot = 0;
        }
      }
    },
    // The super first (the tips say so), then unlocks (units before the buildings), then the plain
    // sensible boosts.
    pick: (k) => pickFrom(k, [
      'u_super',
      (u) => UPGRADES[u].kind === 'unlock' && !BUILDINGS.includes(k.cardKey(u)),
      (u) => UPGRADES[u].kind === 'unlock',
      ...BOOSTS,
    ]),
  });
}

// ------------------------------------------------------------------------------------------------
// Cheap tricks: plans simple enough for a child to copy that beat the bots far more often than they
// should. Kept here so the styles probe keeps an eye on them.
// ------------------------------------------------------------------------------------------------

// The nearest enemy seat with a keep standing, or null.
function nearestFoe(k) {
  const h = k.home();
  let best = null, bestD = Infinity;
  for (const t of k.game.targetsFor(k.id)) {
    const q = k.game.players[t];
    const kp = q.keep !== null ? k.game.buildingById(q.keep) : null;
    const d = kp && h ? Math.hypot(kp.x - h.x, kp.y - h.y) : Infinity;
    if (best === null || d < bestD) { bestD = d; best = t; }
  }
  return best;
}

// The shortest road to that seat's keep (or any road, with none to it).
function roadTo(k, foe) {
  let best = null;
  for (const r of k.routes()) if ((foe === null || r.target === foe) && (!best || r.length < best.length)) best = r;
  return best || k.shortest();
}

// Enemies within r of home: { n, x, y }, or null for fewer than 2.
function crowdAtHome(k, r = 650) {
  const home = k.home();
  if (!home) return null;
  const near = k.foes().filter((u) => Math.hypot(u.x - home.x, u.y - home.y) < r);
  if (near.length < 2) return null;
  return { n: near.length, x: near.reduce((s, u) => s + u.x, 0) / near.length, y: near.reduce((s, u) => s + u.y, 0) / near.length };
}

// With minN or more enemies near home, every party not out on a march meets them, halfway between
// them and the keep. At most every 6 s.
function meetAtHome(k, st, minN) {
  const t = crowdAtHome(k);
  if (!t || t.n < minN) return false;
  if (k.game.time - st.defAt < 6) return true;
  st.defAt = k.game.time;
  const home = k.home();
  const mine = k.units();
  for (let i = 0; i < 3; i++) {
    const us = mine.filter((u) => u.party === i);
    const far = us.filter((u) => Math.hypot(u.x - home.x, u.y - home.y) > 1300).length;
    if (far > 0 && far * 2 >= us.length) continue;
    if (us.length || k.p.parties[i].reserve.length) k.order(i, (t.x + home.x) / 2, (t.y + home.y) / 2);
  }
  return true;
}

// Recruits choose(k, st)'s units into the party with the smallest reserve, or into `party`.
function fillUp(k, st, choose, tries, party = null) {
  for (let t = 0; t < tries; t++) {
    const key = st.key || choose(k, st);
    if (!key) break;
    st.key = key;
    if (k.f.units[key].pop > k.popRoom()) { st.key = null; break; }
    if (!k.afford(key)) break;
    let i = party;
    if (i === null) { i = B; for (const j of [Y, X]) if (k.p.parties[j].reserve.length < k.p.parties[i].reserve.length) i = j; }
    if (!k.recruit(key, i)) break;
    st.key = null;
    st.n++;
  }
}

// Mines at the back of home, to a schedule of [seconds, how many]. True while saving for one.
function minesBy(k, schedule) {
  let want = 0;
  for (const [t, n] of schedule) if (k.game.time >= t) want = n;
  const free = k.spots(true);
  if (k.p.owned.mine >= want || !free.length) return false;
  const g = k.gate();
  if (g) free.sort((a, b) => Math.hypot(b.x - g.x, b.y - g.y) - Math.hypot(a.x - g.x, a.y - g.y));
  if (k.p.gold >= k.game.costOf(k.id, 'mine')) { k.build('mine', free[0]); return false; }
  return true;
}

// How many wait at home: the reserves, and party units within 1200 of the keep.
function waitingAtHome(k) {
  const home = k.home();
  let n = k.p.parties.reduce((s, q) => s + q.reserve.length, 0);
  if (home) for (const u of k.units()) if (u.party !== null && Math.hypot(u.x - home.x, u.y - home.y) < 1200) n += u.def.pop || 1;
  return n;
}

// The action, the way a person watching their own fights uses it: on the worthiest clump of 4 or
// more enemies near its own units or buildings (2 or more, once it has waited 20 s), Earthshaker and
// Meteor also on a building three of ours are knocking on, Frenzy with 8 fighting, Call to Arms on
// a fight of 3 or more, or on a crowd of 4 at home, and the Rainbow on the middle of 4 or more of its
// own fighting. The Nutria Swarm only on enemies outside their walls.
function actNear(k, st) {
  if (!k.ready()) { st.readyAt = null; return; }
  if (st.readyAt === null) st.readyAt = k.game.time;
  const { game, p } = k;
  const a = p.action.id;
  const mine = k.units();
  const fighting = mine.filter((u) => u.tgt && !u.tgt.dead);
  const home = k.home();
  if (a === 'frenzy') { if (fighting.length >= 8 && home) k.act(home.x, home.y); return; }
  if (a === 'rainbow') {
    if (fighting.length < 4) return;
    const cx = fighting.reduce((s, u) => s + u.x, 0) / fighting.length;
    const cy = fighting.reduce((s, u) => s + u.y, 0) / fighting.length;
    let best = fighting[0];
    for (const u of fighting) if (Math.hypot(u.x - cx, u.y - cy) < Math.hypot(best.x - cx, best.y - cy)) best = u;
    k.act(best.x, best.y);
    return;
  }
  if (a === 'call') {
    if (fighting.length >= 3) {
      const cx = fighting.reduce((s, u) => s + u.tgt.x, 0) / fighting.length;
      const cy = fighting.reduce((s, u) => s + u.tgt.y, 0) / fighting.length;
      let best = fighting[0];
      for (const u of fighting) if (Math.hypot(u.x - cx, u.y - cy) < Math.hypot(best.x - cx, best.y - cy)) best = u;
      k.act((best.x + cx) / 2, (best.y + cy) / 2);
    } else {
      const t = crowdAtHome(k, 500);
      if (t && t.n >= 4 && home) k.act((t.x + home.x) / 2, (t.y + home.y) / 2);
    }
    return;
  }
  const r = (p.action.radius || 130) * 0.9;
  const ours = mine.concat(game.buildings.filter((b) => !b.dead && b.owner === k.id));
  const outside = a === 'swarm';
  const pool = k.foes().filter((f) => ours.some((u) => Math.hypot(u.x - f.x, u.y - f.y) < 450) && !(outside && k.walled(f.x, f.y)));
  let clump = null;
  for (const c of pool) {
    let n = 0, sx = 0, sy = 0, v = 0;
    for (const f of pool) {
      if (Math.hypot(f.x - c.x, f.y - c.y) > r) continue;
      n++; sx += f.x; sy += f.y; v += (f.def.cost || 20) * (f.hp / f.maxHp);
    }
    if (!clump || v > clump.v) clump = { x: sx / n, y: sy / n, n, v };
  }
  if (clump && outside && k.walled(clump.x, clump.y)) clump = null;
  if (clump && clump.n >= 4) { k.act(clump.x, clump.y); return; }
  if (a === 'quake' || a === 'meteor') {
    const hit = new Map();
    for (const u of fighting) if (u.tgt.kind) hit.set(u.tgt, (hit.get(u.tgt) || 0) + 1);
    let best = null, bn = 0;
    for (const [b, n] of hit) if (n > bn) { bn = n; best = b; }
    if (best && bn >= 3) { k.act(best.x, best.y); return; }
  }
  if (clump && clump.n >= 2 && game.time - st.readyAt > 20) k.act(clump.x, clump.y);
}

// A barracks flood done properly. One mine, then a barracks on every spot it may build, all pointed
// at the nearest enemy keep, and a guard of 3 at home. With every spot full, conscripts and archers,
// two to one, and every party goes down the shortest road whenever 10 are waiting. Three barracks are
// enough: the bot it floods spends its time defending, and its next wave waits off the map.
function flood(game, id) {
  const st = { n: 0, key: null, defAt: -99, readyAt: null };
  return shell(game, id, 'flood', {
    every: [0.75, 1.25],
    think(k) {
      const p = k.p;
      const foe = nearestFoe(k);
      for (const b of game.buildings) {
        if (foe === null || b.dead || b.owner !== id || b.kind !== 'barracks') continue;
        if (b.assign && b.assign.mode === 'route' && b.assign.target === foe) continue;
        k.cmd({ type: 'assign', building: b.id, mode: 'route', target: foe });
      }
      if (minesBy(k, [[0, 1]])) return;
      const free = k.spots(false);
      if (free.length) {
        const h = k.home();
        if (h) free.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y));
        if (p.gold >= game.costOf(id, 'barracks')) k.build('barracks', free[0]);
        if (k.size(B) < 3) fillUp(k, st, () => 'conscript', 3, B);
        meetAtHome(k, st, 4);
        actNear(k, st);
        return;
      }
      fillUp(k, st, () => (st.n % 3 === 2 ? 'archer' : 'conscript'), 10);
      meetAtHome(k, st, 4);
      if (p.parties.reduce((s, q) => s + q.reserve.length, 0) >= 10) {
        const route = roadTo(k, foe);
        for (let i = 0; i < 3; i++) k.march(i, route);
      }
      actNear(k, st);
    },
    pick: (k) => pickFrom(k, ['b_bunks', 's_static', 'b_income', 'b_blades', 'b_armor', 'b_bricks']),
  });
}

// One big crowd. Two mines, then front line and shooters two to one (now and then siege), kept off
// the map until 34 or more wait at home, then every party down the shortest road at once.
function deathball(game, id) {
  const st = { n: 0, key: null, defAt: -99, readyAt: null, marchedAt: -99 };
  const choose = (k) => {
    const front = k.ofRole('front'), ranged = k.ofRole('ranged'), siege = k.ofRole('siege');
    let pool = st.n % 3 === 2 ? ranged : front;
    if (st.n % 9 === 8 && siege.length) pool = siege;
    if (!pool.length) pool = front;
    const fits = pool.filter((key) => k.f.units[key].pop <= k.popRoom());
    return fits.length ? fits[k.rng.int(fits.length)] : null;
  };
  return shell(game, id, 'deathball', {
    every: [0.75, 1.25],
    think(k) {
      if (!minesBy(k, [[0, 1], [60, 2]])) fillUp(k, st, choose, 12);
      meetAtHome(k, st, 3);
      const home = waitingAtHome(k);
      const capped = k.popRoom() < 2 || k.p.parties.every((q) => q.reserve.length >= 12);
      if ((home >= 34 || (capped && home >= 12)) && game.time - st.marchedAt > 20) {
        const route = roadTo(k, nearestFoe(k));
        let sent = false;
        for (let i = 0; i < 3; i++) if (k.march(i, route)) sent = true;
        if (sent) st.marchedAt = game.time;
      }
      actNear(k, st);
    },
    pick: (k) => pickFrom(k, [(u) => UPGRADES[u].kind === 'unlock' && !BUILDINGS.includes(k.cardKey(u)), ...BOOSTS]),
  });
}

// Greed: a mine on every home spot first (and the Market, for Men), a guard only when there is
// trouble, then one huge army, sent all at once when the cap is reached.
function greed(game, id) {
  const st = { n: 0, key: null, defAt: -99, readyAt: null, marchedAt: -99 };
  const pays = !!FACTIONS[game.players[id].faction].buildings.special.traits.income;
  const choose = (k) => {
    const front = k.ofRole('front'), ranged = k.ofRole('ranged'), siege = k.ofRole('siege');
    let pool = st.n % 3 === 2 ? ranged : front;
    if (st.n % 8 === 7 && siege.length) pool = siege;
    if (!pool.length) pool = front;
    const fits = pool.filter((key) => k.f.units[key].pop <= k.popRoom());
    return fits.length ? fits[k.rng.int(fits.length)] : null;
  };
  return shell(game, id, 'greed', {
    every: [0.75, 1.25],
    think(k) {
      const p = k.p;
      const free = k.spots(true);
      if (pays && p.unlocked.special && p.owned.special < 2 && free.length) {
        if (p.gold >= game.costOf(id, 'special')) k.build('special', free[0]);
        else { meetAtHome(k, st, 4); return; }
      }
      if (free.length && p.owned.mine < 6) {
        if (p.gold >= game.costOf(id, 'mine')) k.build('mine', free[free.length - 1]);
        const t = crowdAtHome(k);
        if (t && t.n >= 3) { fillUp(k, st, () => k.cheapest(), 4, B); meetAtHome(k, st, 3); }
        return;
      }
      fillUp(k, st, choose, 12);
      meetAtHome(k, st, 3);
      const capped = k.popRoom() < 3 || p.parties.every((q) => q.reserve.length >= 12);
      if (capped && waitingAtHome(k) >= 20 && game.time - st.marchedAt > 30) {
        const route = roadTo(k, nearestFoe(k));
        let sent = false;
        for (let i = 0; i < 3; i++) if (k.march(i, route)) sent = true;
        if (sent) st.marchedAt = game.time;
      }
      actNear(k, st);
    },
    pick: (k) => pickFrom(k, ['b_income', 'b_mines', (u) => pays && k.cardKey(u) === 'special', 's_static', 'b_muster', 'u_catapult', 'b_blades', 'b_armor']),
  });
}

// Camp at the door: two mines, a crowd of front line and shooters, two to one, kept at home until
// 2:00. Then everyone goes to stand just outside the nearest enemy keep's reach, in front of its
// gate, and whoever is bought after follows. It never marches. A child pointing at the enemy's
// castle with the trigger, a little short of it. It won nineteen games in twenty against a normal
// bot that had spent its money on mines and had nothing at home.
function camp(game, id) {
  const st = { n: 0, key: null, defAt: -99, readyAt: null, orderAt: -99 };
  const choose = (k) => {
    const pool = st.n % 3 === 2 && k.ofRole('ranged').length ? k.ofRole('ranged') : k.ofRole('front');
    const fits = pool.filter((key) => k.f.units[key].pop <= k.popRoom());
    return fits.length ? fits[k.rng.int(fits.length)] : null;
  };
  return shell(game, id, 'camp', {
    every: [0.75, 1.25],
    think(k) {
      if (minesBy(k, [[0, 1], [45, 2]])) { meetAtHome(k, st, 3); return; }
      fillUp(k, st, choose, 12);
      const foe = nearestFoe(k);
      const q = foe === null ? null : game.players[foe];
      const kp = q && q.keep !== null ? game.buildingById(q.keep) : null;
      if (game.time < 120 || !kp) { meetAtHome(k, st, 3); actNear(k, st); return; }
      // 430 from the keep's middle, toward its gate: the keep reaches 250.
      const eg = game.nav.nodes.get(game.map.slots[kp.slot].node);
      const d = Math.hypot(eg.x - kp.x, eg.y - kp.y) || 1;
      const at = { x: kp.x + ((eg.x - kp.x) / d) * 430, y: kp.y + ((eg.y - kp.y) / d) * 430 };
      if (game.time - st.orderAt > 5) {
        st.orderAt = game.time;
        for (let i = 0; i < 3; i++) {
          const party = k.p.parties[i];
          const there = party.order && Math.hypot(party.order.x - at.x, party.order.y - at.y) < 30 && party.state === 'holding';
          if (k.size(i) && (!there || party.reserve.length)) k.order(i, at.x, at.y);
        }
      }
      actNear(k, st);
    },
    pick: (k) => pickFrom(k, ['b_blades', 'b_armor', 'b_bulk', 'b_muster', (u) => UPGRADES[u].kind === 'unlock' && !BUILDINGS.includes(k.cardKey(u)), 's_action']),
  });
}

// Somebody who has just found the wall card and thinks it is the best thing in the game. A wall round
// every zone it owns, home first, saving up for each. Then towers in its walled zones, with a mine
// now and then to pay for them, and three cheap units off to take another zone to wall. Units only
// for trouble at home, until round 6: then one big crowd, kept at home until 30 wait (or the cap),
// and everyone goes down the shortest road at once. Again and again. Its action goes on fights near
// its own things, and its super on the biggest fight.
function waller(game, id) {
  const PLAN = ['tower', 'mine', 'tower', 'tower', 'mine', 'tower'];
  const st = { n: 0, key: null, fill: Y, zoneAt: -99, grabAt: -99, defAt: -99, readyAt: null, marchedAt: -99 };
  const choose = (k) => {
    const front = k.ofRole('front'), ranged = k.ofRole('ranged'), siege = k.ofRole('siege');
    let pool = st.n % 3 === 2 ? ranged : front;
    if (st.n % 8 === 7 && siege.length) pool = siege;
    if (!pool.length) pool = front;
    const fits = pool.filter((key) => k.f.units[key].pop <= k.popRoom());
    return fits.length ? fits[k.rng.int(fits.length)] : null;
  };
  return shell(game, id, 'waller', {
    every: [1, 2],
    think(k) {
      const p = k.p;
      const late = game.round >= 6;
      actNear(k, st);
      superAtFight(k);
      // Trouble at home: a few cheap ones to meet it, whatever it is saving for.
      const t = crowdAtHome(k);
      if (t && t.n >= 3) fillUp(k, st, () => k.cheapest(), 4, B);
      meetAtHome(k, st, 3);
      // 1. A wall round every zone it owns, home first. It saves up for each, but late on it does
      // not let a wall keep the crowd waiting.
      const zones = game.zones.filter((z) => z.owner === id && z.wall === null).sort((a, b) => (b.home === id) - (a.home === id));
      for (const z of zones) {
        const can = game.canWall(id, z.index);
        if (can.ok) { k.wall(z.index); return; }
        if (can.reason === 'gold' && !late) return;
      }
      // 2. Towers in its walled zones, by the gate first, and a mine now and then. Then three cheap
      // units go to take another zone, to wall that too.
      if (!late) {
        const free = k.spots(false).filter((s) => game.zones[s.zone].wall !== null);
        if (free.length) {
          const have = { mine: p.owned.mine, tower: p.owned.tower };
          let kind = 'tower';
          for (const want of PLAN) { if (have[want] > 0) have[want]--; else { kind = want; break; } }
          const g = k.gate();
          if (g) free.sort((a, b) => Math.hypot(a.x - g.x, a.y - g.y) - Math.hypot(b.x - g.x, b.y - g.y));
          if (p.gold >= game.costOf(id, kind)) k.build(kind, kind === 'tower' ? free[0] : free[free.length - 1]);
          return;
        }
        grabZone(k, st);
        return;
      }
      // 3. Late: one big crowd, everyone at once when 30 wait at home, or the cap is reached.
      fillUp(k, st, choose, 12);
      const waiting = waitingAtHome(k);
      const capped = k.popRoom() < 2 || p.parties.every((q) => q.reserve.length >= 12);
      if ((waiting >= 30 || (capped && waiting >= 12)) && game.time - st.marchedAt > 20) {
        const route = roadTo(k, nearestFoe(k));
        let sent = false;
        for (let i = 0; i < 3; i++) if (k.march(i, route)) sent = true;
        if (sent) st.marchedAt = game.time;
      }
    },
    pick: (k) => pickFrom(k, ['u_super', 'b_bricks', 'b_towers', 'b_income', 'b_mines', 'u_catapult', 'u_ram', 'b_armor', 'b_blades']),
  });
}

// Lives on dungeon loot. One mine (a second at 2:30), a guard of 3 at home, and two parties of
// front line and shooters, two to one, with a Veteran now and then once it has the card. They take
// turns in the nearest open dungeon: each goes once it has half as much health again as the monster
// there when it is well (the door shows it), both parties together once one alone is not enough,
// gathers a little short of the door, goes in all together (startTrip), and comes home after to fill
// up again. From round 7 it keeps everyone at home until 24 wait, and sends one big
// crowd down the shortest road. Again and again. Its action goes on fights near its own things, and
// its super on the biggest fight.
function delver(game, id) {
  const st = { n: 0, key: null, defAt: -99, readyAt: null, marchedAt: -99, trips: [null, null, null] };
  const choose = (k) => {
    const front = k.ofRole('front'), ranged = k.ofRole('ranged');
    let pool = st.n % 3 === 2 ? ranged : front;
    if (st.n % 5 === 4 && k.lit('veteran')) pool = ['veteran'];
    if (!pool.length) pool = front;
    const fits = pool.filter((key) => k.f.units[key].pop <= k.popRoom());
    return fits.length ? fits[k.rng.int(fits.length)] : null;
  };
  return shell(game, id, 'delver', {
    every: [1, 2],
    think(k) {
      const p = k.p;
      actNear(k, st);
      superAtFight(k);
      const t = crowdAtHome(k);
      if (t && t.n >= 3) fillUp(k, st, () => k.cheapest(), 4, B);
      meetAtHome(k, st, 3);
      if (minesBy(k, [[0, 1], [150, 2]])) return;
      if (k.size(B) < 3) fillUp(k, st, () => k.cheapest(), 3, B);
      // Out with the loot, or everyone gone home for snacks, or the door would not open: home to
      // fill up again.
      const home = doorstep(k);
      for (const i of [Y, X]) {
        const trip = st.trips[i] ? tripStep(k, st.trips[i]) : null;
        if (!trip || trip === 'gathering' || trip === 'in') continue;
        st.trips[i] = null;
        if (p.parties[i].count && home) k.order(i, home.x, home.y);
      }
      if (game.round < 7) {
        // Fill whichever party is at home and smaller, and send it in when it is big enough.
        const free = [Y, X].filter((i) => !st.trips[i]);
        if (!free.length) return;
        const i = free.length > 1 && k.size(X) < k.size(Y) ? X : free[0];
        fillUp(k, st, choose, 6, i);
        if (t) return;
        for (const j of free) {
          const door = doorFor(k, healthOf(k, j), 1.5, true);
          if (door && (st.trips[j] = startTrip(k, j, door))) return;
        }
        // Not one alone, but both together, when both are home.
        if (free.length === 2 && k.size(Y) && k.size(X)) {
          const door = doorFor(k, healthOf(k, Y) + healthOf(k, X), 1.5, true);
          if (door) { st.trips[Y] = startTrip(k, Y, door); st.trips[X] = startTrip(k, X, door); }
        }
        return;
      }
      // Late: one big crowd, everyone at once when 24 wait.
      fillUp(k, st, choose, 12);
      const waiting = waitingAtHome(k);
      const capped = k.popRoom() < 2 || p.parties.every((q) => q.reserve.length >= 12);
      if ((waiting >= 24 || (capped && waiting >= 12)) && game.time - st.marchedAt > 20) {
        const route = roadTo(k, nearestFoe(k));
        let marched = false;
        for (let i = 0; i < 3; i++) if (k.march(i, route)) marched = true;
        if (marched) st.marchedAt = game.time;
      }
    },
    pick: (k) => pickFrom(k, ['u_super', 'u_veteran', 'b_blades', 'b_armor', 'b_bulk', 'b_income', 'b_boots', 'b_muster', 'b_mines', 's_action']),
  });
}

// A bot's brain in a person's seat. The seat stays a person's, so it earns what a person earns.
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
  flood,
  deathball,
  greed,
  camp,
  waller,
  delver,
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
