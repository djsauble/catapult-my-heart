// Harm, help, and the things that fly.
//
// Everything that hurts goes through damage(). Every unit that falls goes through kill(), and
// every building through raze(). Shots are launched with launch() and land in stepProjectiles().
// Areas (a storm, a stink cloud, a meteor on its way) are added with addArea() and tick in
// stepAreas(). The special rules plug in through the hooks in specials.js.
import { RULES, PROJECTILES } from './config.js';
import { hooks, AREAS } from './specials.js';
import { forUnitsNear } from './grid.js';
import { refreshMods } from './mods.js';

const MAX_EVENTS = 20000; // if nobody takes the events, keep only the newest

// Something happened. Renderers and audio key off these, so say it plainly.
export function emit(game, type, data) {
  const ev = data ? Object.assign({ type }, data) : { type };
  game.events.push(ev);
  if (game.events.length > MAX_EVENTS) game.events.splice(0, game.events.length - MAX_EVENTS / 2);
  return ev;
}

// Something of a player's is in trouble. No more than one of each kind every few seconds.
export function alert(game, playerId, kind, x, y) {
  const p = game.players[playerId];
  if (!p || !p.alive) return;
  if (game.time - p.alertAt[kind] < RULES.alertGap) return;
  p.alertAt[kind] = game.time;
  emit(game, 'alert', { player: playerId, kind, x, y });
}

// Gives a unit a status effect for some seconds. A longer one already running wins.
// For burn, `by` is the player who lit the fire, so they get the credit.
export function addStatus(unit, name, seconds, by = null) {
  if (!unit || unit.dead || unit.type === undefined || !(seconds > 0)) return;
  if (!(name in unit.status)) return;
  if (unit.status[name] < seconds) unit.status[name] = seconds;
  if (name === 'burn' && by !== null) unit.burnBy = by;
}

const isUnit = (thing) => thing.type !== undefined;
// Where a shot meets a unit, for the pictures: about chest high, a little higher on big ones.
const chestOf = (u) => Math.min(36, Math.max(16, Math.round((u.radius || 12) * 1.7)));

// Harm. `hit` says who struck and how: { from, owner, team, kind, via, x, y }.
//   from   the unit or building that struck, or null (an action, an area, a burn, a super)
//   owner  the player who gets the credit, or null
//   team   the striker's team. Nobody harms their own side, ever.
//   kind   'melee', a projectile kind, 'blast', 'burn', or anything the special rules like
//   via    'melee', 'shot', 'siege', 'magic', 'blast', or 'burn': what resist looks at
// Gives back the harm done. The special rules may cut it to nothing on the way in (a dodge), or
// stop it short of sending a unit home (Packed Lunch): see hooks.incoming.
export function damage(game, target, amount, hit) {
  if (!target || target.dead || !(amount > 0) || !hit) return 0;
  if (hit.team === target.team) return 0;
  const unit = isUnit(target);
  let dmg = amount;

  // Outgoing: what the attacker brings.
  const from = hit.from;
  if (from) {
    const owner = game.players[from.owner];
    if (isUnit(from)) {
      dmg *= owner.mods.unitDmg * from.boost.dmg;
      if (from.ranged) dmg *= owner.mods.shotDmg;
      if (from.status.weak > 0) dmg *= RULES.status.weak;
      const def = from.def;
      if (!unit) {
        dmg *= def.vsBuildings * owner.mods.buildingDmg;
        // A keep's walls are thick: siege does it only this share of its harm.
        if (target.kind === 'keep' && def.tags.includes('siege') && RULES.keep.vsSiege !== undefined) dmg *= RULES.keep.vsSiege;
      }
      else if (def.traits.bonus) {
        let best = 1;
        for (const tag of target.def.tags) if (def.traits.bonus[tag] > best) best = def.traits.bonus[tag];
        dmg *= best;
      }
    } else if (from.kind === 'keep' || from.kind === 'tower') {
      dmg *= owner.mods.towerDmg * owner.mods.shotDmg;
    }
  }
  dmg = hooks.outgoing(game, target, dmg, hit);

  // Incoming: what the target shrugs off.
  if (unit) {
    const resist = target.def.traits.resist;
    if (resist && resist[hit.via] !== undefined) dmg *= resist[hit.via];
  }
  dmg = hooks.incoming(game, target, dmg, hit);
  if (!(dmg > 0) || target.dead) return 0;

  target.hp -= dmg;
  if (unit) target.calm = 0;
  else {
    target.hurtT = 0;
    if (from && isUnit(from)) { target.hitBy = from; target.hitAt = game.time; }
    alert(game, target.owner, target.kind === 'keep' ? 'keep' : 'building', target.x, target.y);
  }
  emit(game, 'hit', { x: target.x, y: target.y, kind: hit.kind, target: target.id, building: !unit, dmg });
  hooks.hit(game, target, dmg, hit);
  if (target.hp <= 0 && !target.dead) {
    const by = hit.owner ?? null;
    if (unit) kill(game, target, by);
    else raze(game, target, by);
  }
  return dmg;
}

// Help. Works on units and buildings. Gives back the health actually mended.
export function heal(game, thing, amount) {
  if (!thing || thing.dead || !(amount > 0)) return 0;
  const room = thing.maxHp - thing.hp;
  if (room <= 0) return 0;
  const got = Math.min(room, amount);
  thing.hp += got;
  if (isUnit(thing)) {
    if (thing.status.mend < 0.05) emit(game, 'heal', { x: thing.x, y: thing.y, target: thing.id });
    if (thing.status.mend < 0.6) thing.status.mend = 0.6;
  } else if (game.time - (thing.mendAt ?? -99) > 0.6) {
    thing.mendAt = game.time;
    emit(game, 'heal', { x: thing.x, y: thing.y, target: thing.id });
  }
  return got;
}

// A unit goes home for a snack. `retired` is for units that leave without being beaten: a
// summoned unit at the end of its time, or everyone of a player who is out of the game.
export function kill(game, u, by = null, retired = false) {
  if (!u || u.dead) return;
  u.dead = true;
  u.hp = 0;
  u.tgt = null;
  u.target = null;
  u.windup = -1;
  emit(game, 'death', { unit: u.id, owner: u.owner, faction: u.faction, unitType: u.type, x: u.x, y: u.y, by, retired });
  if (!retired) {
    game.players[u.owner].stats.lost++;
    const killer = by !== null ? game.players[by] : null;
    if (killer && killer.team !== u.team) killer.stats.kills++;
  }
  hooks.death(game, u, by, retired);
}

// A building falls. Whoever struck the last blow gets a bounty, unless `bounty` is false.
// A keep takes its home zone with it (game._keepFell), and a gate its whole wall (game._wallFell).
export function raze(game, b, by = null, { bounty = true } = {}) {
  if (!b || b.dead) return;
  b.dead = true;
  b.hp = 0;
  b.tgt = null;
  b.target = null;
  if (b.spot !== null) {
    const spot = game.spots[b.spot];
    if (spot && spot.building === b.id) spot.building = null;
  }
  game.buildingsDirty = true;
  const owner = game.players[b.owner];
  owner.owned[b.kind] = Math.max(0, (owner.owned[b.kind] || 0) - 1);
  if (b.built >= 1) owner.done[b.kind] = Math.max(0, (owner.done[b.kind] || 0) - 1);

  const killer = by !== null && by !== undefined ? game.players[by] : null;
  if (killer && bounty && killer.team !== b.team) {
    const base = b.kind === 'keep' ? RULES.keepBounty : b.def.cost * RULES.bountyShare;
    const amount = base * killer.mods.loot;
    killer.gold += amount;
    killer.stats.earned += amount;
    killer.stats.razed++;
    emit(game, 'bounty', { player: killer.id, amount, x: b.x, y: b.y });
  }
  emit(game, 'razed', { building: b.id, owner: b.owner, kind: b.kind, x: b.x, y: b.y, by: killer ? killer.id : null });
  hooks.razed(game, b, by);
  refreshMods(game, owner);
  if (b.kind === 'keep') game._keepFell(b, by);
  else if (b.kind === 'wall') game._wallFell(b, by);   // one gate down, and the whole wall comes down
}

// What a shot is, for resist and dodge: 'siege' for siege (or a building's splash), 'magic' for a
// spark or anything shot by something tagged 'magic' (a Mage), else 'shot'.
export function shotVia(def, projectile, siege) {
  if (siege) return 'siege';
  if (projectile === 'spark' || (def.tags !== undefined && def.tags.includes('magic'))) return 'magic';
  return 'shot';
}

// Harm everything of another team within r of (x, y): full in the middle, half at the edge.
// `skip` is spared (it already took its blow).
export function splash(game, x, y, r, amount, hit, skip = null) {
  if (!(r > 0) || !(amount > 0)) return;
  const victims = [];
  forUnitsNear(game, x, y, r + RULES.maxUnitRadius, (u) => { if (u !== skip && u.team !== hit.team) victims.push(u); });
  for (const u of victims) {
    const d = Math.max(0, Math.hypot(u.x - x, u.y - y) - u.radius);
    if (d <= r) damage(game, u, amount * (1 - 0.5 * d / r), hit);
  }
  const buildings = game.buildings;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.dead || b === skip || b.team === hit.team) continue;
    const d = Math.max(0, Math.hypot(b.x - x, b.y - y) - b.radius);
    if (d <= r) damage(game, b, amount * (1 - 0.5 * d / r), hit);
  }
}

// Something takes flight. Options:
//   kind, from, owner, team, x, y       what, who, and where from
//   target                              what it is aimed at
//   toX, toY                            or where (a shot at the ground)
//   dmg, via, splash, boom              what it does when it lands. boom names the blast for the pictures.
//   homing                              it follows its target, and always lands on it if it lives
//   z0, arc                             how high it starts, and how high it arcs (a share of the distance)
//   z1                                  how high it ends. By itself: chest height on a unit it homes
//                                       in on, else the ground (a splash lands on the ground).
// A shot with no splash should home. A shot with splash lands where its target was going to be.
// Heights are for the pictures. How long a shot flies, and what it hits, take no notice of them.
export function launch(game, o) {
  const P = PROJECTILES[o.kind] || PROJECTILES.arrow;
  let tx = o.toX, ty = o.toY;
  if (tx === undefined && o.target) {
    tx = o.target.x;
    ty = o.target.y;
    if (!o.homing && o.target.vx) {
      const lead = Math.hypot(tx - o.x, ty - o.y) / P.speed;
      tx += o.target.vx * lead;
      ty += o.target.vy * lead;
    }
  }
  if (tx === undefined) return null;
  const d = Math.hypot(tx - o.x, ty - o.y);
  const z1 = Number.isFinite(o.z1) ? o.z1 : o.homing && o.target && isUnit(o.target) ? chestOf(o.target) : 0;
  const p = {
    id: game.nextId++, kind: o.kind, owner: o.owner ?? null, team: o.team ?? -1,
    x: o.x, y: o.y, z: o.z0 || 0, fromX: o.x, fromY: o.y, toX: tx, toY: ty, t: 0,
    angle: Math.atan2(ty - o.y, tx - o.x),
    z1,
    // For the rules.
    dur: Math.max(0.12, d / P.speed), h: Math.min(260, d * (o.arc ?? P.arc)), z0: o.z0 || 0,
    dmg: o.dmg || 0, via: o.via || 'shot', splash: o.splash || 0, boom: o.boom || null,
    from: o.from || null, aimed: o.target || null, homing: !!o.homing, done: false,
  };
  game.projectiles.push(p);
  return p;
}

export function stepProjectiles(game, dt) {
  const list = game.projectiles;
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.done) continue;
    if (p.homing && p.aimed && !p.aimed.dead) { p.toX = p.aimed.x; p.toY = p.aimed.y; }
    p.t += dt / p.dur;
    const t = p.t >= 1 ? 1 : p.t;
    const nx = p.fromX + (p.toX - p.fromX) * t, ny = p.fromY + (p.toY - p.fromY) * t;
    const nz = p.z0 * (1 - t) + (p.z1 || 0) * t + p.h * 4 * t * (1 - t);
    const sx = nx - p.x, sy = (ny - nz) - (p.y - p.z);
    if (sx * sx + sy * sy > 1e-6) p.angle = Math.atan2(sy, sx);
    p.x = nx; p.y = ny; p.z = nz;
    if (p.t >= 1) {
      p.done = true;
      land(game, p);
      continue;
    }
    list[w++] = p;
  }
  list.length = w;
}

function land(game, p) {
  const hit = { from: p.from, owner: p.owner, team: p.team, kind: p.kind, via: p.via, x: p.toX, y: p.toY, projectile: p };
  if (p.splash > 0) {
    if (p.boom) emit(game, 'boom', { x: p.toX, y: p.toY, r: p.splash, kind: p.boom });
    splash(game, p.toX, p.toY, p.splash, p.dmg, hit);
  } else if (p.aimed && !p.aimed.dead && p.homing) {
    damage(game, p.aimed, p.dmg, hit);
  }
  hooks.land(game, p);
}

// An area on the ground for a while: { kind, owner, x, y, r, duration, ...anything else }.
// It ticks by itself (see AREAS in specials.js) and goes away when its time is up.
export function addArea(game, a) {
  const owner = a.owner !== null && a.owner !== undefined ? game.players[a.owner] : null;
  const duration = a.duration ?? 1;
  const area = Object.assign({ id: game.nextId++, kind: 'storm', owner: null, team: owner ? owner.team : -1, x: 0, y: 0, r: 100, cancelled: false }, a, {
    timeLeft: a.timeLeft ?? duration, duration,
  });
  game.areas.push(area);
  return area;
}

export function stepAreas(game, dt) {
  const list = game.areas;
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.cancelled) continue; // its owner is out of the game: it goes quietly
    const h = AREAS[a.kind];
    if (a.timeLeft > 0 && h && h.tick) h.tick(game, a, dt);
    if (a.cancelled) continue;
    a.timeLeft -= dt;
    if (a.timeLeft <= 0) {
      if (h && h.end) h.end(game, a);
      continue;
    }
    list[w++] = a;
  }
  list.length = w;
}

// Living units whose middle is within r of (x, y), in a steady order. filter(u) may say no.
export function unitsNear(game, x, y, r, filter = null) {
  const out = [];
  forUnitsNear(game, x, y, r, (u) => { if (!filter || filter(u)) out.push(u); });
  return out;
}

// Living units of any team but `team` within r of (x, y).
export function enemiesNear(game, team, x, y, r) {
  return unitsNear(game, x, y, r, (u) => u.team !== team);
}

// Living units of `team` within r of (x, y).
export function friendsNear(game, team, x, y, r) {
  return unitsNear(game, x, y, r, (u) => u.team === team);
}

// Standing buildings whose edge is within r of (x, y).
export function buildingsNear(game, x, y, r, filter = null) {
  const out = [];
  for (const b of game.buildings) {
    if (b.dead) continue;
    if (Math.hypot(b.x - x, b.y - y) - b.radius > r) continue;
    if (!filter || filter(b)) out.push(b);
  }
  return out;
}
