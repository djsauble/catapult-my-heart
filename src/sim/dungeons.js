// Dungeons: doors on the map. A war party sent to one goes in, off the map, fights a monster nobody
// ever sees, and comes out with loot: money, armor, or a free card. Then the door shuts for a while
// and the dungeon restocks, with a tougher monster and better loot. Every number is RULES.dungeon.
//
// A map may have them: map.dungeons = [{ id, name, x, y }] (the door). A map with none plays as
// it did, with no extra draws from game.rng. game.dungeons lists them, in the map's order:
//   { index, id, name, x, y,
//     state      'open' (anyone may go in), 'busy' (a player's units are in), or 'shut' (restocking)
//     level      from 1, one more each time it restocks, up to RULES.dungeon.maxLevel
//     hp, maxHp  the monster's health. It mends while nobody is inside, and is fresh when it restocks.
//     owner      the player whose units are inside, or null
//     inside     the units in there, front first: [{ key, hp, maxHp, party, armored, lane, reborn,
//                pups, litterT }]. reborn: a Phoenix that has come back once already. pups and
//                litterT: a Mama Nutria's pups still about outside (unit ids) and her litter's clock,
//                or null and 0
//     shutLeft   seconds till a shut door opens again
//     cleared    how many times it has been won
//     fightT }   for the rules: seconds since the last blow in there
//
// GOING IN. An order within RULES.dungeon.radius of a door is an order into that dungeon (game.js
// puts party.order = { x, y, dungeon: index }, x and y the door's). The party walks to posts round
// the door as for any order. On the zone tick (lookAtDoors), a unit of such a party within
// RULES.dungeon.enter of the door, with nothing to fight, goes in if the dungeon is open, or busy
// with its own player's units. Only bought party units go in: no barracks troops, no summons (no wild
// nutria, no Hutch guards, and no pups: a pup is in its mother's party, but it waits at the door). Of
// several players' units at an open door, the nearest that can harm the monster goes first, and its
// player has the dungeon; the others wait on their posts and fight whoever comes. A unit that does
// no harm (a healer, or a Keg Runner) goes in only behind a fighter of its own player, never first.
// One at a far post walks up to the door when its turn comes. A unit goes in quietly: no 'death'
// event, no loss, nothing from the special rules. It is marked dead without kill(), so everything
// that held it lets go, and the sweep takes it off the map. It lives on as a record in `inside`,
// which still counts for its player's room and its party (game.js, census; its party's state is
// 'delving' while any are in), and grows with its player's health cards (mods.js, refreshMods).
// Nothing that works by place reaches it there, so a Mama Nutria in there has no pups hop out.
//
// THE FIGHT, every RULES.dungeon.tick seconds (stepDungeons): the party harms the monster by each
// unit's dmg / cd, times its player's unit harm (units that do not fight add nothing, and a healer
// mends the front unit instead). The monster harms the front unit: melee before shooters before
// siege, the muster order. Nobody is hidden in there: a Wolf in Sheep's Clothing bites from the
// first blow, so the monster hits it like anyone. A unit with no health left goes home for a snack,
// and counts as lost; a Phoenix comes straight back, in here, at the front, once.
// The special rules that promise to reach every unit of a player reach in here too (specials.js):
// Packed Lunch keeps the front from going home, Hard to Believe lets a share of the monster's blows
// go right through, Moonrise mends everyone in here, a Full Moon makes their blows land harder,
// Midnight Snack gives those that bite (not those that shoot) their share back, and the Snack Bar
// may put one sent home back in its reserve. Nothing that works by place does: no statuses, no
// auras, no burst, no goblins, no Howl, Rainbow, Sphinx, or Mom.
//   Won: one draw for the loot (RULES.dungeon.loot): money; or armor, more health for good for each
// unit in there that has none yet (u.armored); or a boost card not yet maxed, chosen with one more
// draw, for free. Armor with nobody to take it, or a card with none left, is money instead. The
// winners step out round the door and follow their party's plan as it stands, as new units with
// what their records kept: health, armor, a Phoenix's one comeback, and a Mama's pups and clock. A
// Wolf in Sheep's Clothing comes out seen: it has been biting in there. A party with winners
// in here has done its job, and holds by the door. Another party sent in, that had nobody in here,
// still goes in when the door opens. The door shuts for RULES.dungeon.restock seconds.
//   Lost (everyone in there went home): the door is open again at once, and the monster is as hurt
// as they left it, mending a little while nobody is in. So another party, or the other side, can
// finish it off. If only units that do no harm are left in there, they give up and walk out round
// the door, unhurt, and it is open again the same way. A player who is out of the game loses
// whoever was inside.
//
// EVENTS: { type: 'dungeon', phase, dungeon (index), player, x, y } at the door, with
//   'enter'  unit (its key) and id (the unit that left the map), once for each unit
//   'snack'  unit (its key): one went home from in there
//   'rise'   unit (its key): a Phoenix that went home from in there just now is straight back in there
//   'loot'   loot ('gold', 'armor', or 'upgrade'), amount (the money, or how many got armor, or 1),
//            and upgrade (the card's id, or null)
//   'fail'   out (how many walked out unhurt): 0 if everyone in there went home, or their player is
//            out; more if those left could do no harm, and gave up
//   'open'   it has restocked (player null)
import { RULES, FACTIONS, UPGRADES, UPGRADE_ORDER } from './config.js';
import { emit } from './combat.js';
import { forUnitsNear } from './grid.js';
import { hooks } from './specials.js';
import { spawnUnit, holdAt, postAt, sendAlong, placeOutside } from './units.js';

// The monster at a level.
const monsterHp = (level) => RULES.dungeon.hp + RULES.dungeon.hpStep * (level - 1);
const monsterDmg = (level) => RULES.dungeon.dmg + RULES.dungeon.dmgStep * (level - 1);

// Melee first, shooters next, siege last: the muster order (game.js), front to back.
function rankOf(def) {
  if (def.tags.includes('siege')) return 2;
  if (def.range > 0 || def.tags.includes('support')) return 1;
  return 0;
}

// The harm a unit does the monster each second, before its player's cards. A healer, a helper, and a
// unit with no blow do none.
const harmOf = (def) => (def.traits.healer || def.tags.includes('support') || !(def.dmg > 0) ? 0 : def.dmg / def.cd);
// True if a unit can fight a monster, and so open a dungeon. The controller asks, to say why a party
// of healers stands at a door.
export const fightsMonsters = (def) => !!def && harmOf(def) > 0;

// The dungeons of a map, as the game keeps them.
export function makeDungeons(map) {
  return (map.dungeons || []).map((d, index) => {
    const maxHp = monsterHp(1);
    return {
      index, id: d.id, name: d.name || d.id, x: d.x, y: d.y,
      state: 'open', level: 1, hp: maxHp, maxHp, owner: null, inside: [], shutLeft: 0, cleared: 0,
      fightT: 0,
    };
  });
}

// The dungeon whose door is nearest (x, y), within max, or null.
export function dungeonNear(game, x, y, max = Infinity) {
  let best = null, bestD = max;
  for (const d of game.dungeons) {
    const dd = Math.hypot(d.x - x, d.y - y);
    if (dd <= bestD) { bestD = dd; best = d; }
  }
  return best;
}

// ------------------------------------------------------------------------------------------------
// The doors, on the zone tick
// ------------------------------------------------------------------------------------------------

const FOUND = [];    // the units of parties sent into the dungeon being looked at, near its door
let GAME = null, DOOR = null;

// A unit that may go in through DOOR: a bought unit of a party sent in there, with nothing to fight.
function found(u) {
  if (u.party === null || u.life > 0 || u.tgt || u.mark || !u.def.buyable || u.def.tags.includes('summon')) return;
  const order = GAME.players[u.owner].parties[u.party].order;
  if (order && order.dungeon === DOOR.index) FOUND.push(u);
}

// Nearest the door first, then the older unit.
function nearer(a, b) {
  return Math.hypot(a.x - DOOR.x, a.y - DOOR.y) - Math.hypot(b.x - DOOR.x, b.y - DOOR.y) || a.id - b.id;
}

// Who goes in where. Units at a door walk in, if it will have them.
export function lookAtDoors(game) {
  const list = game.dungeons;
  for (let i = 0; i < list.length; i++) {
    const d = list[i];
    if (d.state === 'shut' || !sentTo(game, d)) continue;
    GAME = game; DOOR = d;
    FOUND.length = 0;
    const enter = RULES.dungeon.enter;
    // Twice as far as the door takes them in, for units holding the far posts of a big party.
    forUnitsNear(game, d.x, d.y, enter * 2, found);
    if (FOUND.length) {
      FOUND.sort(nearer);
      // Whose turn: the busy dungeon's player, or the player of the nearest unit at the door (or at
      // its post, for one that will walk up) that can harm the monster. Nobody opens a dungeon with
      // only healers and helpers: they could never win, and the door would never be free again.
      let who = d.owner;
      if (d.state === 'open') {
        for (const u of FOUND) {
          if (harmOf(u.def) > 0 && (u.atPost || Math.hypot(u.x - d.x, u.y - d.y) <= enter)) { who = u.owner; break; }
        }
      }
      if (who !== null) {
        // The fighters first, so the ones who do no harm follow them in, never lead.
        for (let pass = 0; pass < 2; pass++) {
          for (const u of FOUND) {
            if (u.owner !== who || u.dead || (harmOf(u.def) > 0) !== (pass === 0)) continue;
            if (Math.hypot(u.x - d.x, u.y - d.y) <= enter) {
              if (pass === 0 || (d.state === 'busy' && d.owner === who)) goIn(game, d, u);
            } else if (u.atPost) holdAt(game, u, d.x, d.y);
          }
        }
      }
    }
    FOUND.length = 0;
    GAME = null; DOOR = null;
  }
}

// True if any party of a player still in the game is sent into dungeon d.
function sentTo(game, d) {
  for (const p of game.players) {
    if (!p.alive) continue;
    for (const party of p.parties) if (party.order && party.order.dungeon === d.index) return true;
  }
  return false;
}

// A unit leaves the map, quietly, for dungeon d.
function goIn(game, d, u) {
  if (d.state === 'open') {
    d.state = 'busy';
    d.owner = u.owner;
    d.fightT = 0;
  }
  const r = {
    key: u.type, hp: u.hp, maxHp: u.maxHp, party: u.party, armored: u.armored, lane: u.lane, reborn: u.reborn,
    pups: u.pups ? u.pups.filter((v) => !v.dead).map((v) => v.id) : null, litterT: u.litterT,
  };
  // Front first: after everyone already in of its rank or nearer the front.
  const rank = rankOf(u.def), units = FACTIONS[game.players[u.owner].faction].units;
  let at = d.inside.length;
  while (at > 0 && rankOf(units[d.inside[at - 1].key]) > rank) at--;
  d.inside.splice(at, 0, r);
  // Off the map: marked, not killed. Whatever held it lets go, and the sweep takes it away.
  u.dead = true;
  u.tgt = null;
  u.target = null;
  u.windup = -1;
  emit(game, 'dungeon', { phase: 'enter', dungeon: d.index, player: u.owner, x: d.x, y: d.y, unit: u.type, id: u.id });
}

// ------------------------------------------------------------------------------------------------
// Each step, while the fight is on
// ------------------------------------------------------------------------------------------------

export function stepDungeons(game, dt) {
  const D = RULES.dungeon;
  for (const d of game.dungeons) {
    if (d.state === 'shut') {
      d.shutLeft = Math.max(0, d.shutLeft - dt);
      if (d.shutLeft <= 0) restock(game, d);
    } else if (d.state === 'open') {
      if (d.hp < d.maxHp) d.hp = Math.min(d.maxHp, d.hp + d.maxHp * D.heal * dt);
    } else {
      d.fightT += dt;
      // A little slack, as for a burn: steps that add up to a tick can fall a hair short.
      while (d.state === 'busy' && d.fightT >= D.tick - 1e-9) {
        d.fightT = Math.max(0, d.fightT - D.tick);
        fight(game, d, D.tick);
      }
    }
  }
}

// One blow each way, t seconds' worth.
function fight(game, d, t) {
  const p = game.players[d.owner];
  const units = FACTIONS[p.faction].units;
  let harm = 0, mend = 0;
  for (const r of d.inside) {
    const def = units[r.key];
    if (def.traits.healer) mend += def.traits.healer.rate;
    harm += harmOf(def);
  }
  // Nobody left in there can harm the monster (the fighters went home, and the healers stayed): they
  // give up and walk out empty-handed, and the door is free again.
  if (harm <= 0) { giveUp(game, d, p); return; }
  // The party's blows, with its player's cards, and a Full Moon (specials.js). None past what the
  // monster had left.
  const struck = Math.min(d.hp, harm * (p.mods.unitDmg * hooks.delveDmg(game, p)) * t);
  d.hp = Math.max(0, d.hp - struck);
  // Midnight Snack: each unit's own share of what the blows did, for those that bite.
  if (p.mods.biteBack > 0) for (const r of d.inside) hooks.delveBite(game, p, r, struck * harmOf(units[r.key]) / harm);
  const front = d.inside[0];
  if (mend > 0) front.hp = Math.min(front.maxHp, front.hp + mend * t);
  if (d.hp <= 0) { win(game, d); return; }
  front.hp -= hooks.delveBlow(game, p, front, monsterDmg(d.level) * t);
  if (front.hp > 0) return;
  p.stats.lost++;
  emit(game, 'dungeon', { phase: 'snack', dungeon: d.index, player: p.id, x: d.x, y: d.y, unit: front.key });
  // A Phoenix comes straight back, at the front, once (specials.js). Anyone else is gone.
  if (hooks.delveHome(game, p, front)) {
    emit(game, 'dungeon', { phase: 'rise', dungeon: d.index, player: p.id, x: d.x, y: d.y, unit: front.key });
    return;
  }
  d.inside.shift();
  if (!d.inside.length) {
    emit(game, 'dungeon', { phase: 'fail', dungeon: d.index, player: p.id, x: d.x, y: d.y, out: 0 });
    reopen(d);
  }
}

// Those still in there cannot win: they come out round the door, unhurt by giving up, and follow
// their party's plan. If that is still the order into here they wait on their posts, and go in again
// only behind a fighter of theirs. The monster stays as hurt as it is.
function giveUp(game, d, p) {
  emit(game, 'dungeon', { phase: 'fail', dungeon: d.index, player: p.id, x: d.x, y: d.y, out: d.inside.length });
  stepOut(game, d, p);
  reopen(d);
}

// The monster is beaten: loot, out they come, and the door shuts.
function win(game, d) {
  const D = RULES.dungeon, L = D.loot;
  const p = game.players[d.owner];
  const roll = game.rng() * (L.gold + L.armor + L.upgrade);
  let loot = roll < L.gold ? 'gold' : roll < L.gold + L.armor ? 'armor' : 'upgrade';
  let amount = 0, upgrade = null;
  if (loot === 'armor') {
    // Armor once per unit, for good: more health, and the same more of it now.
    for (const r of d.inside) {
      if (r.armored) continue;
      const more = r.maxHp * D.armor;
      r.maxHp += more;
      r.hp += more;
      r.armored = true;
      amount++;
    }
    if (!amount) loot = 'gold';
  } else if (loot === 'upgrade') {
    const open = UPGRADE_ORDER.filter((id) => UPGRADES[id].kind === 'boost' && (p.upgrades[id] || 0) < UPGRADES[id].max);
    if (open.length) {
      upgrade = open[Math.floor(game.rng() * open.length)];
      // Its owner's numbers are made fresh, and so is everyone in here (a health card counts for them too).
      game._upgrade(p, upgrade);
      amount = 1;
    } else loot = 'gold';
  }
  if (loot === 'gold') {
    amount = D.gold + D.goldStep * (d.level - 1);
    p.gold += amount;
    p.stats.earned += amount;
  }
  p.stats.dungeons++;
  d.cleared++;
  emit(game, 'dungeon', { phase: 'loot', dungeon: d.index, player: p.id, x: d.x, y: d.y, loot, amount, upgrade });
  // A party with winners in here has done what it was sent for. It holds by the door, and does not go
  // back in. A party sent in that has nobody in here yet still goes in when the door opens again.
  for (const r of d.inside) {
    const party = p.parties[r.party];
    if (party.order && party.order.dungeon === d.index) party.order = { x: party.order.x, y: party.order.y };
  }
  stepOut(game, d, p);
  d.state = 'shut';
  d.shutLeft = D.restock;
  d.owner = null;
  d.hp = 0;
  d.fightT = 0;
}

// Those in there (the winners, or those who gave up) step out round the door, each with its health,
// its armor, and its party, and follow their party's plan as it stands now.
function stepOut(game, d, p) {
  const units = FACTIONS[p.faction].units;
  const ring = { x: d.x, y: d.y, next: 0 };
  for (const r of d.inside) {
    const spot = postAt(game, ring, ring.next++, units[r.key].radius);
    const at = placeOutside(game, p.team, d.x, d.y, spot.x, spot.y);
    const u = spawnUnit(game, p.id, r.key, at.x, at.y, { party: r.party, lane: r.lane });
    if (!u) continue;
    u.maxHp = r.maxHp;
    u.hp = Math.min(r.hp, r.maxHp);
    u.armored = r.armored;
    u.reborn = r.reborn;
    // It bit the monster in there, so a Wolf in Sheep's Clothing has been seen.
    u.hidden = false;
    // A Mama's pups still about are hers again, and her litter's clock goes on where it stopped.
    if (r.pups) {
      u.pups = [];
      for (const id of r.pups) {
        const v = game.byId.get(id);
        if (v && !v.dead) u.pups.push(v);
      }
      u.litterT = r.litterT;
    }
    const plan = p.parties[r.party].plan;
    if (plan && plan.kind === 'route') {
      const route = plan.route;
      sendAlong(game, u, game.nav.joinRoute(route, u).points, { goal: game.slotKeeps[route.target] || null, job: 'march' });
    } else if (plan) {
      const post = postAt(game, plan, plan.next++, u.radius);
      holdAt(game, u, post.x, post.y);
    } else holdAt(game, u, d.x, d.y);
  }
  d.inside = [];
}

// Restocked: open again, one level tougher.
function restock(game, d) {
  d.level = Math.min(RULES.dungeon.maxLevel, d.level + 1);
  d.maxHp = monsterHp(d.level);
  d.hp = d.maxHp;
  d.state = 'open';
  d.shutLeft = 0;
  emit(game, 'dungeon', { phase: 'open', dungeon: d.index, player: null, x: d.x, y: d.y });
}

// Nobody inside any more: open at once, the monster as hurt as it is.
function reopen(d) {
  d.inside = [];
  d.state = 'open';
  d.owner = null;
  d.fightT = 0;
}

// A player is out of the game: whoever of theirs was inside is gone too.
export function leaveDungeons(game, playerId) {
  for (const d of game.dungeons) {
    if (d.owner !== playerId) continue;
    emit(game, 'dungeon', { phase: 'fail', dungeon: d.index, player: playerId, x: d.x, y: d.y, out: 0 });
    reopen(d);
  }
}
