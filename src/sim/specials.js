// The special stuff, all in one place: what special units do beyond their plain stats, what
// special buildings do, the nine static abilities, the nine actions, and the nine supers.
//
// The core rules call these hooks at the right moments. Every number lives in config.js:
// FACTIONS[id].static, .action, and .super, unit.def.traits, and building.def.traits. Chance comes
// from game.rng, never Math.random.
//
// A word on who is who:
//   a unit has `type` (its key), `def` (its config entry), `owner`, `team`, `status`, `boost`,
//     `calm` (seconds since it last swung or was hit), `tgt` (what it fights), and `moved`
//   a building has `kind`, `def`, `owner`, `team`, `built` (0..1), `dead`, and `wrapT` (seconds
//     left wrapped in vines: a wrapped building does nothing, so its aura and trait wait too)
//   a player has `mods`, `upgrades`, `done` (finished buildings by kind), `faction`, and `super`
//     ({ id, unlocked, cooldown, max, radius, active }: active is the seconds left of one that lasts)
//   a hit is { from, owner, team, kind, via, x, y, projectile? }. `from` is the unit or building
//     that struck, or null for an action or an area. `via` is 'melee', 'shot', 'siege', 'magic',
//     'blast', 'burn', 'sting', or 'root'. A hit with chain: true is a spark that already jumped.
//   `strong` is true once the player has taken the s_action (or s_static) card.
//   a wall (game.walls) keeps enemies out of a zone once its gates are up: see units.js. Anything
//     that makes units near an enemy wall puts them outside it (placeOutside), and anything that
//     picks a fight for a unit skips what a wall keeps it from (wallInWay).
//
// Where each faction's things live:
//   everyone    the Veteran (config only), the Mage (hit: its hex; the frog status is in units.js)
//   elves       keen (mods), storm (area), Blade Dancer (incoming), Treesinger (act), Moonwell (building),
//               Fletchery (mods), moonrise (super)
//   dwarves     veins (mods), quake (action), Keg Runner (act), Clanker (core splash), Bombard (core shooter),
//               Mason's Hut (building), gerald (super, and Gerald himself: a core buildingsOnly unit)
//   men         drill (mods), call (action and area), Pikeman (core reach and bonus), Knight
//               (unit and outgoing), Bard (unit), Market (mods), Snack Bar (death and delveHome),
//               lunch (super, incoming, and delveBlow)
//   orcs        horde (mods), frenzy (action), Berserker (unit), the Coat (death), Ogre (core splash),
//               War Drums (building), Rude Totem (building), family (super)
//   woodland    regrow (unit), tangle (area), Bear (core splash), Skunk (land and area), Old Mossy
//               (config only), Beehive (building), Scarecrow (core: game.decoys, and lureFor in
//               units.js), overgrowth (super and area; game.js stops a wrapped building)
//   elementals  unstable (death), meteor (area), Frostling (hit), Magma Brute (unit), Stormcaller
//               and the Storm Spire (hit and land), Humming Crystal (mods), shock (super)
//   nutria      gnaw (mods, and damage() in combat.js), swarm (action and area; its wild nutria
//               have u.wild, which game.js reads), Wrangler (hit), Mama Nutria (unit), Capybara
//               (unit), Nutria Hutch (building and razed), Mud Wallow (building), chew (super and
//               outgoing)
//   werewolves  snack (mods, hit, and delveBite), howl (action; the fear status is in units.js),
//               Alpha (unit), Wolf in Sheep's Clothing (hit; u.hidden is read here in findMark and
//               chainOn, and in units.js and game.js), Big Bad (core splash), Moon Dial (building),
//               Dog Groomer (mods), moon (super, unit, outgoing, hit, delveDmg, and delveBite)
//   mythical    believe (mods, incoming, and delveBlow), rainbow (action and area), Phoenix (death
//               and delveHome), Griffin (core flies), Baby Dragon (core splash, and hit), Wishing Well
//               (mods and building), Sphinx (building), mom (super and area)
import { RULES, FACTIONS } from './config.js';
import { emit, damage, heal, kill, addArea, addStatus } from './combat.js';
import { forUnitsNear } from './grid.js';
import { pointAlong } from './nav.js';
import { refreshMods } from './mods.js';
import { spawnUnit, holdAt, sendAlong, postAt, walkToward, wallAt, wallInWay, nearestGate, placeOutside } from './units.js';

const isUnit = (thing) => thing.type !== undefined;
const actionOf = (p) => FACTIONS[p.faction].action;
const superOf = (p) => FACTIONS[p.faction].super;
const DODGE = Object.fromEntries(RULES.dodgeable.map((via) => [via, true]));
// A finished building that is not wrapped in vines does its job.
const working = (b) => !b.dead && b.built >= 1 && !(b.wrapT > 0);

// How many of a player's buildings of a kind are working.
function workingCount(game, p, kind) {
  if (!(p.done[kind] > 0)) return 0;
  let n = 0;
  for (const b of game.buildings) if (b.owner === p.id && b.kind === kind && working(b)) n++;
  return n;
}

// Living units of another team whose edge is within r of (x, y). A fresh list, so it is safe to
// hurt them one by one even if that makes more units (goblins) or fewer.
function foesIn(game, team, x, y, r) {
  const out = [];
  forUnitsNear(game, x, y, r + RULES.maxUnitRadius, (u) => {
    if (u.team !== team && Math.hypot(u.x - x, u.y - y) - u.radius <= r) out.push(u);
  });
  return out;
}

// Standing buildings of another team whose edge is within r of (x, y).
function foeBuildingsIn(game, team, x, y, r) {
  const out = [];
  for (const b of game.buildings) {
    if (!b.dead && b.team !== team && Math.hypot(b.x - x, b.y - y) - b.radius <= r) out.push(b);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------
// Actions
//
// check() says whether the action may go off at (x, y): null if so, or a refusal reason. run()
// makes it happen. The core checks the phase and the cooldown first, then check(), then starts
// the cooldown, emits the action event, and calls run().
// ------------------------------------------------------------------------------------------------

export const ACTIONS = {
  // Elves. Arrows rain on a circle for a while. The area does the work.
  storm: {
    check: null,
    run(game, p, x, y, strong) {
      const a = actionOf(p);
      addArea(game, {
        kind: 'storm', owner: p.id, x, y, r: a.radius, duration: strong ? a.strongDuration : a.duration,
        every: a.tick, dmg: a.dmg, buildingShare: a.buildingShare, acc: a.tick, volleys: 0,
      });
    },
  },

  // Dwarves. One great stamp: harm, a stun, and cracks in the ground for the picture.
  quake: {
    check: null,
    run(game, p, x, y, strong) {
      const a = actionOf(p);
      const r = a.radius;
      emit(game, 'boom', { x, y, r, kind: 'quake' });
      addArea(game, { kind: 'quake', owner: p.id, x, y, r, duration: a.show });
      const hit = { from: null, owner: p.id, team: p.team, kind: 'quake', via: 'blast', x, y };
      const stun = strong ? a.strongStun : a.stun;
      for (const u of foesIn(game, p.team, x, y, r)) {
        damage(game, u, a.dmg, hit);
        addStatus(u, 'stun', stun);
      }
      const hard = strong ? a.strongBuildingDmg : a.buildingDmg;
      for (const b of foeBuildingsIn(game, p.team, x, y, r)) damage(game, b, hard, hit);
    },
  },

  // Men. Militia turn up at the cursor, hold it, and go home when their time is up. The cursor
  // must be near something the player owns: you cannot shout that far. Nor over an enemy wall:
  // they turn up outside it.
  call: {
    check(game, p, x, y) {
      const W = game.map.width, H = game.map.height;
      if (wallAt(game, p.team, Math.min(W - 30, Math.max(30, x)), Math.min(H - 30, Math.max(30, y)))) return 'wall';
      const reach = actionOf(p).reach;
      for (const u of game.units) if (!u.dead && u.owner === p.id && Math.hypot(u.x - x, u.y - y) <= reach) return null;
      for (const b of game.buildings) if (!b.dead && b.owner === p.id && Math.hypot(b.x - x, b.y - y) - b.radius <= reach) return null;
      return 'range';
    },
    run(game, p, x, y, strong) {
      const a = actionOf(p);
      const W = game.map.width, H = game.map.height;
      const cx = Math.min(W - 30, Math.max(30, x)), cy = Math.min(H - 30, Math.max(30, y));
      const count = strong ? a.strongCount : a.count;
      const plan = { x: cx, y: cy, next: 0 };
      const area = addArea(game, {
        kind: 'call', owner: p.id, x: cx, y: cy, r: RULES.postSpacing * Math.sqrt(count) + 24, duration: a.life, units: [],
      });
      for (let i = 0; i < count; i++) {
        const spot = postAt(game, plan, plan.next++);
        const post = placeOutside(game, p.team, cx, cy, spot.x, spot.y);
        // They rush in from a little way off, all round the spot.
        const ang = (i / count) * Math.PI * 2 + game.rng() * 0.6;
        const at = placeOutside(game, p.team, cx, cy, post.x + Math.cos(ang) * a.rush, post.y + Math.sin(ang) * a.rush);
        const u = spawnUnit(game, p.id, a.unit, at.x, at.y, { life: a.life, post });
        if (u) area.units.push(u.id);
      }
    },
  },

  // Orcs. Everyone of yours, everywhere, goes fast.
  frenzy: {
    check: null,
    run(game, p, x, y, strong) {
      const a = actionOf(p);
      const t = strong ? a.strongDuration : a.duration;
      // friends: the whole side goes fast, friends' units too (on the team maps, a war cry carries).
      for (const u of game.units) if (!u.dead && (u.owner === p.id || (a.friends && u.team === p.team))) addStatus(u, 'haste', t);
    },
  },

  // Woodland. Roots grab every enemy in the circle, and anyone who walks in while it lasts.
  tangle: {
    check: null,
    run(game, p, x, y, strong) {
      const a = actionOf(p);
      const area = addArea(game, {
        kind: 'tangle', owner: p.id, x, y, r: a.radius, duration: strong ? a.strongDuration : a.duration,
        squeeze: a.squeeze || 0, every: a.tick || 0.5, acc: 0,
      });
      grab(game, area);
    },
  },

  // Elementals. A meteor is on its way. It lands when the area runs out.
  meteor: {
    check: null,
    run(game, p, x, y, strong) {
      const a = actionOf(p);
      addArea(game, {
        kind: 'meteor', owner: p.id, x, y, r: strong ? a.strongRadius : a.radius, duration: a.delay,
        dmg: a.dmg, edgeDmg: a.edgeDmg, buildingMult: a.buildingMult,
      });
    },
  },

  // Nutria Tamers. Wild nutria pop up at the cursor, anywhere at all but inside an enemy wall, and
  // bite whatever comes near till they wander off (a retire, not a loss). Free, in no party, and
  // taking no room, like Call to Arms' Militia. But they are wild, and work for nobody: they take no
  // zone and hold none (u.wild), or a swarm could take any empty zone from across the map. The area
  // marks the spot while they are about.
  swarm: {
    check(game, p, x, y) {
      const W = game.map.width, H = game.map.height;
      return wallAt(game, p.team, Math.min(W - 30, Math.max(30, x)), Math.min(H - 30, Math.max(30, y))) ? 'wall' : null;
    },
    run(game, p, x, y, strong) {
      const a = actionOf(p);
      const W = game.map.width, H = game.map.height;
      const cx = Math.min(W - 30, Math.max(30, x)), cy = Math.min(H - 30, Math.max(30, y));
      const count = strong ? a.strongCount : a.count;
      const plan = { x: cx, y: cy, next: 0 };
      const area = addArea(game, {
        kind: 'swarm', owner: p.id, x: cx, y: cy, r: RULES.postSpacing * Math.sqrt(count) + 24, duration: a.life, units: [],
      });
      const radius = FACTIONS[p.faction].units[a.unit].radius;
      for (let i = 0; i < count; i++) {
        const spot = postAt(game, plan, plan.next++, radius);
        const post = placeOutside(game, p.team, cx, cy, spot.x, spot.y);
        const u = spawnUnit(game, p.id, a.unit, post.x, post.y, { life: a.life, post, wild: true });
        if (u) area.units.push(u.id);
      }
    },
  },

  // Werewolves. Every enemy unit in the circle is frightened, and runs straight away from it (the
  // fear status: see units.js).
  howl: {
    check: null,
    run(game, p, x, y, strong) {
      const a = actionOf(p);
      const t = strong ? a.strongDuration : a.duration;
      for (const u of foesIn(game, p.team, x, y, a.radius)) {
        addStatus(u, 'fear', t);
        u.fearX = x;
        u.fearY = y;
      }
    },
  },

  // Mythical Creatures. A rainbow on the circle for a while. The area does the work.
  rainbow: {
    check: null,
    run(game, p, x, y, strong) {
      const a = actionOf(p);
      addArea(game, {
        kind: 'rainbow', owner: p.id, x, y, r: a.radius, duration: strong ? a.strongDuration : a.duration,
        mend: a.mend, dazzle: a.dazzle, every: RULES.auraTick, acc: 0,
      });
    },
  },
};

// ------------------------------------------------------------------------------------------------
// Supers
//
// Like the actions: check() says whether the super may go off at (x, y), null if so, or a refusal
// reason; run() makes it happen. The core checks the phase, the card, and the cooldown first, then
// check(), then starts the cooldown, counts it, emits the super event, and calls run(). A super that
// lasts a while sets p.super.active to its seconds, and the core counts them down.
// ------------------------------------------------------------------------------------------------

export const SUPERS = {
  // Elves. Every unit on the side, wherever it is, mended all the way: in a dungeon too (dungeons.js),
  // where a unit is a record with no place on the map, so it is mended quietly.
  moonrise: {
    check: null,
    run(game, p) {
      for (const u of game.units) if (!u.dead && u.team === p.team && u.hp < u.maxHp) heal(game, u, u.maxHp - u.hp);
      for (const d of game.dungeons) {
        if (d.owner === null || game.players[d.owner].team !== p.team) continue;
        for (const r of d.inside) r.hp = r.maxHp;
      }
    },
  },

  // Dwarves. Gerald pops up at the cursor, anywhere at all, walls or no walls. He knocks on the
  // buildings near him, one after another, and tunnels home when his time is up (a retire, not a loss).
  gerald: {
    check: null,
    run(game, p, x, y) {
      const s = superOf(p);
      const W = game.map.width, H = game.map.height;
      const u = spawnUnit(game, p.id, s.unit, Math.min(W, Math.max(0, x)), Math.min(H, Math.max(0, y)), { life: s.life });
      if (u) p.super.active = s.life;
    },
  },

  // Men. For a while, harm cannot send a unit of theirs home (see hooks.incoming).
  lunch: {
    check: null,
    run(game, p) {
      p.super.active = superOf(p).duration;
    },
  },

  // Orcs. The family pours out of the home gate (a host's, for an orc on a friend's couch) and
  // marches by road on the nearest enemy keep. Free, in no party, and taking no room, like barracks
  // troops, so they go on to the next keep when theirs falls.
  family: {
    check: null,
    run(game, p) {
      const s = superOf(p);
      const home = game.buildingById(p.home);
      if (!home) return;
      let goal = null, bestD = Infinity;
      for (const q of game.players) {
        if (!q.alive || q.team === p.team || q.keep === null) continue;
        const k = game.buildingById(q.keep);
        if (!k) continue;
        const d = Math.hypot(k.x - home.x, k.y - home.y);
        if (d < bestD) { bestD = d; goal = k; }
      }
      if (!goal) return;
      const gate = game.nav.nodes.get(game.map.slots[home.slot].node);
      const points = game.nav.path(gate, game.nav.nodes.get(game.map.slots[goal.slot].node)).points;
      // In rows down the road from the gate, a few abreast.
      for (let i = 0; i < s.count; i++) {
        const d = Math.floor(i / s.abreast) * s.gap;
        const lane = ((i % s.abreast) - (s.abreast - 1) / 2) * (2 * RULES.laneWidth / s.abreast);
        const at = pointAlong(points, d);
        const spot = placeOutside(game, p.team, gate.x, gate.y, at.x - at.dy * lane, at.y + at.dx * lane);
        spawnUnit(game, p.id, s.unit, spot.x, spot.y, { lane, points, goal, job: 'march', from: d });
      }
    },
  },

  // Woodland. Vines wrap every enemy building in the circle: it does nothing till they let go (see
  // b.wrapT in game.js). A keep shakes them off sooner. The area is for the picture.
  overgrowth: {
    check: null,
    run(game, p, x, y) {
      const s = superOf(p);
      addArea(game, { kind: 'overgrowth', owner: p.id, x, y, r: s.radius, duration: s.duration });
      p.super.active = s.duration;
      const owners = [];
      for (const b of foeBuildingsIn(game, p.team, x, y, s.radius)) {
        const t = b.kind === 'keep' ? s.keepDuration : s.duration;
        if (!(b.wrapT >= t)) b.wrapT = t;
        if (!owners.includes(b.owner)) owners.push(b.owner);
      }
      // A wrapped Market earns nothing, and so on: their owners' numbers are made fresh.
      for (const id of owners) refreshMods(game, game.players[id]);
    },
  },

  // Elementals. Every enemy unit on the map, wherever it is, gets a jolt and a stun. Only units
  // of players on another side: nobody else.
  shock: {
    check: null,
    run(game, p, x, y) {
      const s = superOf(p);
      const list = [];
      for (const u of game.units) {
        const q = game.players[u.owner];
        if (!u.dead && q && q.team !== p.team) list.push(u);
      }
      const hit = { from: null, owner: p.id, team: p.team, kind: 'spark', via: 'magic', x, y };
      for (const u of list) {
        damage(game, u, s.dmg, hit);
        addStatus(u, 'stun', s.stun);
      }
    },
  },

  // Nutria Tamers. For a while their units do `mult` times the harm to buildings (see
  // hooks.outgoing), on top of Orange Teeth.
  chew: {
    check: null,
    run(game, p) {
      p.super.active = superOf(p).duration;
    },
  },

  // Werewolves. For a while every unit of theirs, wherever it is, hits harder (hooks.outgoing),
  // walks faster (hooks.unit), and gets more back from Midnight Snack (hooks.hit).
  moon: {
    check: null,
    run(game, p) {
      p.super.active = superOf(p).duration;
    },
  },

  // Mythical Creatures. Mom flies from the home keep (a host's, for one on a friend's couch) over
  // the cursor and on past it, scorching every enemy she passes, once each. She stays over the map.
  // A cursor right on the keep sends her over the middle of the map. The area does the work.
  mom: {
    check: null,
    run(game, p, x, y) {
      const s = superOf(p);
      const home = game.buildingById(p.home);
      if (!home) return;
      const W = game.map.width, H = game.map.height;
      let dx = x - home.x, dy = y - home.y, d = Math.hypot(dx, dy);
      if (d < 1) { dx = W / 2 - home.x; dy = H / 2 - home.y; d = Math.hypot(dx, dy); }
      if (d < 1) { dx = 1; dy = 0; d = 1; }
      const ux = dx / d, uy = dy / d;
      const length = Math.max(1, Math.min(s.length, d + s.beyond, toEdge(home.x, home.y, ux, uy, W, H)));
      const duration = length / s.speed;
      addArea(game, {
        kind: 'dragon', owner: p.id, x: home.x, y: home.y, r: s.reach, duration,
        fromX: home.x, fromY: home.y, toX: home.x + ux * length, toY: home.y + uy * length,
        d: 0, length, heading: Math.atan2(uy, ux), speed: s.speed,
        dmg: s.dmg, burn: s.burn, buildingDmg: s.buildingDmg, keepShare: s.keepShare, scorched: [],
      });
      p.super.active = duration;
    },
  },
};

// How far from (x, y) the way (ux, uy) runs before it leaves a W by H map.
function toEdge(x, y, ux, uy, W, H) {
  let t = Infinity;
  if (ux > 1e-9) t = Math.min(t, (W - x) / ux); else if (ux < -1e-9) t = Math.min(t, -x / ux);
  if (uy > 1e-9) t = Math.min(t, (H - y) / uy); else if (uy < -1e-9) t = Math.min(t, -y / uy);
  return Math.max(0, t);
}

// ------------------------------------------------------------------------------------------------
// Areas. tick() runs every step while timeLeft > 0, and end() once when it runs out.
// Areas are plain data: { id, kind, owner, team, x, y, r, timeLeft, duration, ...its own numbers }.
// The land's own (fireball, geese, sandstorm, snowball, and stampede) belong to nobody, and join
// this list from effects.js.
// ------------------------------------------------------------------------------------------------

function volley(game, a) {
  a.volleys++;
  const hit = { from: null, owner: a.owner, team: a.team, kind: 'arrow', via: 'shot', x: a.x, y: a.y };
  for (const u of foesIn(game, a.team, a.x, a.y, a.r)) damage(game, u, a.dmg, hit);
  for (const b of foeBuildingsIn(game, a.team, a.x, a.y, a.r)) damage(game, b, a.dmg * a.buildingShare, hit);
}

function grab(game, a) {
  if (!(a.timeLeft > 0)) return;
  for (const u of foesIn(game, a.team, a.x, a.y, a.r)) {
    addStatus(u, 'root', a.timeLeft);
    addStatus(u, 'weak', a.timeLeft);
  }
}

export const AREAS = {
  // A volley as it starts, then one every `every` seconds: 8 in 4 seconds. No more, no fewer.
  storm: {
    tick(game, a, dt) {
      a.acc += dt;
      const total = Math.round(a.duration / a.every);
      while (a.acc >= a.every - 1e-6 && a.volleys < total) { a.acc -= a.every; volley(game, a); }
    },
    end(game, a) {
      const total = Math.round(a.duration / a.every);
      while (a.volleys < total) volley(game, a);
    },
  },
  // Cracks in the ground, for the picture. The stamp already happened.
  quake: { tick: null, end: null },
  // The roots hold on, and squeeze a little now and then.
  tangle: {
    tick(game, a, dt) {
      grab(game, a);
      if (!(a.squeeze > 0)) return;
      a.acc += dt;
      if (a.acc < a.every - 1e-6) return;
      a.acc -= a.every;
      const hit = { from: null, owner: a.owner, team: a.team, kind: 'tangle', via: 'root', x: a.x, y: a.y };
      for (const u of foesIn(game, a.team, a.x, a.y, a.r)) damage(game, u, a.squeeze * a.every, hit);
    },
    end: null,
  },
  stink: {
    tick(game, a, dt) {
      a.acc -= dt;
      if (a.acc > 0) return;
      a.acc += RULES.auraTick;
      for (const u of foesIn(game, a.team, a.x, a.y, a.r)) addStatus(u, 'weak', a.weak);
    },
    end: null,
  },
  meteor: {
    tick: null,
    end(game, a) {
      emit(game, 'boom', { x: a.x, y: a.y, r: a.r, kind: 'meteor' });
      const hit = { from: null, owner: a.owner, team: a.team, kind: 'meteor', via: 'blast', x: a.x, y: a.y };
      // Full harm in the middle, falling to edgeDmg at the rim.
      const harm = (d) => a.dmg - (a.dmg - a.edgeDmg) * Math.min(1, Math.max(0, d / a.r));
      for (const u of foesIn(game, a.team, a.x, a.y, a.r)) damage(game, u, harm(Math.hypot(u.x - a.x, u.y - a.y) - u.radius), hit);
      for (const b of foeBuildingsIn(game, a.team, a.x, a.y, a.r)) {
        damage(game, b, harm(Math.hypot(b.x - a.x, b.y - a.y) - b.radius) * a.buildingMult, hit);
      }
    },
  },
  // The rally flag. It comes down when the last of its Militia goes home.
  call: { tick: lastOneHome, end: null },
  // Vines, for the picture. The buildings they wrap keep count themselves (b.wrapT).
  overgrowth: { tick: null, end: null },
  // The swarm's spot. It is gone when the last of its nutria wanders off.
  swarm: { tick: lastOneHome, end: null },
  // The rainbow: friends under it mend, a little every `every` seconds, and enemies under it are
  // dazzled (weak) all the while, and for a moment after.
  rainbow: {
    tick(game, a, dt) {
      const list = unitsIn(game, a.x, a.y, a.r);
      for (const u of list) if (u.team !== a.team) addStatus(u, 'weak', a.dazzle);
      a.acc += dt;
      if (a.acc < a.every - 1e-6) return;
      a.acc -= a.every;
      for (const u of list) if (u.team === a.team && u.hp < u.maxHp) heal(game, u, a.mend * a.every);
    },
    end: null,
  },
  // Mom on the wing: she gets as far as the time says, and scorches what is near the way she came.
  // She ends where her flight ends, however the steps fell.
  dragon: {
    tick(game, a, dt) {
      const d = Math.min(a.length, (a.duration - a.timeLeft + dt) * a.speed);
      scorch(game, a, a.d, d);
    },
    end(game, a) {
      if (a.d < a.length) scorch(game, a, a.d, a.length);
    },
  },
};

// An area's units have all gone home: it is over.
function lastOneHome(game, a) {
  for (const id of a.units) {
    const u = game.byId.get(id);
    if (u && !u.dead) return;
  }
  a.timeLeft = 0;
}

// Living units of any team whose edge is within r of (x, y). A fresh list.
function unitsIn(game, x, y, r) {
  const out = [];
  forUnitsNear(game, x, y, r + RULES.maxUnitRadius, (u) => {
    if (Math.hypot(u.x - x, u.y - y) - u.radius <= r) out.push(u);
  });
  return out;
}

// How far (px, py) is from the line from (ax, ay) to (bx, by).
function toSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy;
  let t = len2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / len2 : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  return Math.hypot(ax + vx * t - px, ay + vy * t - py);
}

// Mom flies from d0 to d1 along her way. Every enemy unit and building within her reach of that bit
// of it, that she has not scorched yet, is scorched now: a unit takes dmg and burns, a building
// takes buildingDmg, and a keep keepShare of that.
function scorch(game, a, d0, d1) {
  const c = Math.cos(a.heading), s = Math.sin(a.heading);
  const ax = a.fromX + c * d0, ay = a.fromY + s * d0, bx = a.fromX + c * d1, by = a.fromY + s * d1;
  a.d = d1;
  a.x = bx;
  a.y = by;
  const r = a.r, done = a.scorched;
  const hit = { from: null, owner: a.owner, team: a.team, kind: 'dragon', via: 'blast', x: bx, y: by };
  const list = [];
  forUnitsNear(game, (ax + bx) / 2, (ay + by) / 2, (d1 - d0) / 2 + r + RULES.maxUnitRadius, (u) => {
    if (u.team !== a.team && !done.includes(u.id) && toSegment(u.x, u.y, ax, ay, bx, by) - u.radius <= r) list.push(u);
  });
  for (const u of list) {
    done.push(u.id);
    damage(game, u, a.dmg, hit);
    addStatus(u, 'burn', a.burn, a.owner);
  }
  for (const b of game.buildings) {
    if (b.dead || b.team === a.team || done.includes(b.id) || toSegment(b.x, b.y, ax, ay, bx, by) - b.radius > r) continue;
    done.push(b.id);
    damage(game, b, b.kind === 'keep' ? a.buildingDmg * a.keepShare : a.buildingDmg, hit);
  }
}

// ------------------------------------------------------------------------------------------------
// Special buildings
// ------------------------------------------------------------------------------------------------

// Moonwell: friends near it mend.
function moonwell(game, b, h, dt) {
  b.auraT -= dt;
  if (b.auraT > 0) return;
  b.auraT += RULES.auraTick;
  const list = [];
  forUnitsNear(game, b.x, b.y, h.range + RULES.maxUnitRadius, (u) => {
    if (u.team === b.team && u.hp < u.maxHp && Math.hypot(u.x - b.x, u.y - b.y) - u.radius <= h.range) list.push(u);
  });
  for (const u of list) heal(game, u, h.rate * RULES.auraTick);
}

// The owner's units near something with an aura that boosts them (b.aura, or a unit's u.aura),
// made fresh now and then. `but` is left out: an Alpha does not lead itself. Boosts are reset
// every step, so the aura works every step, on this list.
function ownNear(game, b, range, dt, but = null) {
  b.auraT -= dt;
  if (b.auraT <= 0) {
    b.auraT += RULES.auraTick;
    const list = b.aura || (b.aura = []);
    list.length = 0;
    forUnitsNear(game, b.x, b.y, range, (u) => { if (u.owner === b.owner && u !== but) list.push(u); });
  }
  return b.aura;
}

// War Drums: the owner's units near it walk and swing faster. Two drums do not stack.
function drums(game, b, d, dt) {
  const list = ownNear(game, b, d.range, dt);
  if (!list) return;
  const speed = 1 + d.speed, rate = 1 + d.rate;
  for (let i = 0; i < list.length; i++) {
    const u = list[i];
    if (u.dead) continue;
    if (u.boost.speed < speed) u.boost.speed = speed;
    if (u.boost.rate < rate) u.boost.rate = rate;
  }
}

// The Moon Dial, and the Alpha: the owner's units near it hit harder. Neither stacks, with itself
// or with the other: the biggest wins. `but` is the Alpha itself.
function hitHarder(game, b, h, dt, but = null) {
  const list = ownNear(game, b, h.range, dt, but);
  if (!list) return;
  const dmg = 1 + h.dmg;
  for (let i = 0; i < list.length; i++) {
    const u = list[i];
    if (!u.dead && u.boost.dmg < dmg) u.boost.dmg = dmg;
  }
}

// Beehive: bees sting and slow every enemy near it.
function beehive(game, b, bees, dt) {
  b.auraT -= dt;
  if (b.auraT > 0) return;
  b.auraT += bees.tick;
  const hit = { from: b, owner: b.owner, team: b.team, kind: 'bees', via: 'sting', x: b.x, y: b.y };
  for (const u of foesIn(game, b.team, b.x, b.y, bees.range)) {
    damage(game, u, bees.dps * bees.tick, hit);
    addStatus(u, 'slow', bees.slow);
  }
}

// Mason's Hut: mends its owner's other finished buildings near it. Never a keep: a keep that could
// be mended would never lose the last round on health.
function masonsHut(game, b, h, dt) {
  b.auraT -= dt;
  if (b.auraT > 0) return;
  b.auraT += RULES.auraTick;
  for (const o of game.buildings) {
    if (o === b || o.dead || o.owner !== b.owner || o.kind === 'keep' || o.built < 1 || o.hp >= o.maxHp) continue;
    if (Math.hypot(o.x - b.x, o.y - b.y) - o.radius > h.range) continue;
    heal(game, o, h.rate * RULES.auraTick);
  }
}

// Rude Totem: enemies near it hit softer (weak). Mud Wallow: enemies near it walk slower (slow).
function foeAura(game, b, name, s, dt) {
  b.auraT -= dt;
  if (b.auraT > 0) return;
  b.auraT += RULES.auraTick;
  for (const u of foesIn(game, b.team, b.x, b.y, s.range)) addStatus(u, name, s.seconds);
}

// Sphinx: every `every` seconds, from the moment it is up, a riddle. Every enemy unit near it stops
// to think (a stun). b.auraT is the seconds till the next one.
function sphinx(game, b, r, dt) {
  b.auraT -= dt;
  if (b.auraT > 0) return;
  b.auraT += r.every;
  for (const u of foesIn(game, b.team, b.x, b.y, r.range)) addStatus(u, 'stun', r.stun);
}

// Nutria Hutch: guard nutria on posts round it, all of them as soon as it is up. They chase no
// farther than `range` from their posts, and walk back. Each post keeps its own time: `every`
// seconds after its guard goes home, a new one hops out onto it (post.wait counts down), so four
// beaten at once are all back at once. They go home when the hutch falls (hooks.razed).
function hutch(game, b, h, dt) {
  const posts = b.guards;
  if (!posts) {
    b.guards = [];
    const plan = { x: b.x, y: b.y, next: 0 };
    const radius = FACTIONS[b.faction].units[h.unit].radius;
    for (let i = 0; i < h.count; i++) {
      const spot = postAt(game, plan, plan.next++, radius);
      b.guards.push({ x: spot.x, y: spot.y, unit: guardOut(game, b, h, spot), wait: 0 });
    }
    return;
  }
  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    if (post.unit && !post.unit.dead) continue;
    if (post.unit) { post.unit = null; post.wait = h.every; }   // it went home just now
    post.wait -= dt;
    if (post.wait <= 0) post.unit = guardOut(game, b, h, post);
  }
}

function guardOut(game, b, h, post) {
  const at = placeOutside(game, b.team, b.x, b.y, post.x, post.y);
  return spawnUnit(game, b.owner, h.unit, at.x, at.y, { post: { x: post.x, y: post.y }, leash: h.range, lane: 0 });
}

// Snack Bar: a beaten unit of a war party (one that was bought, not summoned) may go straight
// back to its party's reserve, if there is room there. It was counted in the pop while it stood,
// so going back takes no more room. One working Snack Bar is enough; more do not raise the odds.
// It is the same for one sent home from a dungeon (key is its type, def its config entry).
function snack(game, p, key, def, partyIndex) {
  const odds = FACTIONS[p.faction].buildings.special2.traits.snack;
  if (!odds || !(p.done.special2 > 0) || !def.buyable || def.tags.includes('summon')) return;
  let bar = null;
  for (const b of game.buildings) if (b.owner === p.id && b.kind === 'special2' && working(b)) { bar = b; break; }
  if (!bar) return;
  const party = p.parties[partyIndex];
  if (party.reserve.length >= RULES.reserveMax || p.pop > p.popCap) return;
  if (game.rng() >= odds) return;
  party.reserve.push(key);
  emit(game, 'recruit', { player: p.id, party: partyIndex, unit: key, building: bar.id });
}

// ------------------------------------------------------------------------------------------------
// Special units
// ------------------------------------------------------------------------------------------------

// The Treesinger. She hums the most hurt friend near her back to health, and keeps close to
// them. With nobody to mend she stays by friends who are fighting, so she does not wander up the
// road alone. Gives back true while she is busy.
function treesinger(game, u, h, dt) {
  u.auraT -= dt;
  let f = u.mendTgt;
  if (f && (f.dead || f.hp >= f.maxHp || Math.hypot(f.x - u.x, f.y - u.y) > h.range + 40)) { f = u.mendTgt = null; u.auraT = 0; }
  if (u.auraT <= 0) {
    u.auraT = RULES.auraTick;
    let worst = 1, busy = false;
    f = null;
    forUnitsNear(game, u.x, u.y, h.range, (v) => {
      if (v === u || v.team !== u.team) return;
      if (v.tgt) busy = true;
      if (v.hp < v.maxHp && v.hp / v.maxHp < worst) { worst = v.hp / v.maxHp; f = v; }
    });
    u.mendTgt = f;
    u.waiting = busy;
  }
  if (f) {
    heal(game, f, h.rate * dt);
    const d = Math.hypot(f.x - u.x, f.y - u.y);
    if (d > h.stay) walkToward(game, u, f.x, f.y, dt);
    else { u.vx = 0; u.vy = 0; }
    if (f.x > u.x + 1) u.facing = 1; else if (f.x < u.x - 1) u.facing = -1;
    // She sings: a swing, over and over, while she mends. The picture is the attack one while she
    // stands, and a walk while she walks (see settleAnim in units.js).
    if (!u.swing || u.swingT >= u.attackDur) {
      u.swing = true; u.swingT = 0; u.attackDur = 0.8;
      if (!u.moved) { u.anim = 'attack'; u.animT = 0; }
    }
    u.resume = true;
    return true;
  }
  if (u.waiting) {
    u.vx = 0; u.vy = 0;
    u.resume = true;
    return true;
  }
  return false;
}

// The Keg Runner. He runs at the nearest enemy building he can see (or, with none, the nearest
// enemy unit), and goes boom. Then he retires, which he has been looking forward to.
function kegRunner(game, u, k, dt) {
  u.auraT -= dt;
  let m = u.mark;
  if (u.auraT <= 0 || !m || m.dead) {
    u.auraT = RULES.think;
    m = u.mark = findMark(game, u, k.notice);
  }
  if (!m) {
    if (u.target !== null) u.target = null;
    return false;
  }
  u.target = m.id;
  const building = !isUnit(m);
  const gap = Math.hypot(m.x - u.x, m.y - u.y) - m.radius - u.radius;
  if (gap <= k.fuse) { goBoom(game, u, k); return true; }
  walkToward(game, u, m.x, m.y, dt, building ? m : null);
  u.resume = true;
  return true;
}

// Nothing behind an enemy wall but its gates. Held at a wall with nothing in sight, he runs round
// it to the nearest gate.
function findMark(game, u, notice) {
  let best = null, bestD = Infinity;
  const walls = game.walls.length > 0;
  for (const b of game.buildings) {
    if (b.dead || b.team === u.team) continue;
    const d = Math.hypot(b.x - u.x, b.y - u.y) - b.radius;
    if (d <= notice && d < bestD && !(walls && wallInWay(game, u, b))) { bestD = d; best = b; }
  }
  if (best) return best;
  forUnitsNear(game, u.x, u.y, notice + RULES.maxUnitRadius, (v) => {
    if (v.team === u.team || v.hidden) return;
    const d = Math.hypot(v.x - u.x, v.y - u.y) - v.radius;
    if (d <= notice && d < bestD && !(walls && wallInWay(game, u, v))) { bestD = d; best = v; }
  });
  if (!best && u.walled) best = nearestGate(game, u.walled, u.x, u.y);
  return best;
}

function goBoom(game, u, k) {
  const x = u.x, y = u.y;
  emit(game, 'boom', { x, y, r: k.radius, kind: 'keg' });
  const hit = { from: u, owner: u.owner, team: u.team, kind: 'keg', via: 'blast', x, y };
  for (const b of foeBuildingsIn(game, u.team, x, y, k.radius)) damage(game, b, k.building, hit);
  for (const v of foesIn(game, u.team, x, y, k.radius)) damage(game, v, k.unit, hit);
  u.mark = null;
  kill(game, u, null, true);
}

// Unit u takes up what `from` is doing: its post (a little way off it, by dx and dy, but never in
// an enemy wall its post is outside of, or it would leave `from` for a gate), its path (where it
// had got to), or its goal.
function sameErrand(game, from, u, dx, dy) {
  if (from.job === 'post' && from.post) {
    const at = placeOutside(game, u.team, from.post.x, from.post.y, from.post.x + dx, from.post.y + dy);
    holdAt(game, u, at.x, at.y);
  } else if (from.path) {
    sendAlong(game, u, from.path, { cum: from.cum, goal: from.goal, job: from.job, from: from.pd });
    u.arrived = from.arrived;
    u.resume = true;
  } else {
    u.goal = from.goal;
    u.cheering = from.cheering;
  }
}

// The Coat falls, and three goblins hop out and carry on where it left off.
function hopOut(game, coat, c) {
  for (let i = 0; i < c.count; i++) {
    const ang = (i / c.count) * Math.PI * 2 + game.rng() * 0.5;
    const { x, y } = placeOutside(game, coat.team, coat.x, coat.y, coat.x + Math.cos(ang) * 10, coat.y + Math.sin(ang) * 10);
    const g = spawnUnit(game, coat.owner, c.unit, x, y, {
      party: coat.party, source: coat.source, life: coat.life, lane: coat.lane + (i - (c.count - 1) / 2) * 14,
    });
    if (g) sameErrand(game, coat, g, Math.cos(ang) * 16, Math.sin(ang) * 16);
  }
}

// Mama Nutria: while fewer than `max` of her pups are about, one hops out every `every` seconds,
// beside her, in her party, on her errand. They take no room. When she goes home, they carry on.
function litter(game, mom, l, dt) {
  const pups = mom.pups || (mom.pups = []);
  let n = 0;
  for (let i = 0; i < pups.length; i++) if (!pups[i].dead) pups[n++] = pups[i];
  pups.length = n;
  if (n >= l.max) { mom.litterT = 0; return; }
  mom.litterT += dt;
  if (mom.litterT < l.every) return;
  mom.litterT -= l.every;
  const ang = mom.born++ * 2.399963;
  const ox = Math.cos(ang) * (mom.radius + 6), oy = Math.sin(ang) * (mom.radius + 6);
  const { x, y } = placeOutside(game, mom.team, mom.x, mom.y, mom.x + ox, mom.y + oy);
  const pup = spawnUnit(game, mom.owner, l.unit, x, y, { party: mom.party, source: mom.source, life: mom.life, lane: mom.lane });
  if (!pup) return;
  pups.push(pup);
  sameErrand(game, mom, pup, ox, oy);
}

// The Phoenix is beaten, and comes straight back where it fell, with a share of its health, in its
// party, on its errand, and in any armor it won. Only the once: the one that comes back has u.reborn.
// In a dungeon, it comes back in there (hooks.delveHome).
function rise(game, u, share) {
  const p = spawnUnit(game, u.owner, u.type, u.x, u.y, { party: u.party, source: u.source, life: u.life, lane: u.lane });
  if (!p) return;
  p.reborn = true;
  // Armor from a dungeon is for good (dungeons.js): it comes back wearing it.
  if (u.armored) { p.armored = true; p.maxHp = u.maxHp; }
  p.hp = p.maxHp * share;
  sameErrand(game, u, p, 0, 0);
}

// A spark jumps on from what it hit to the nearest enemies it has not hit yet, weaker each time.
// Not to one that is hidden: a jump is a spark picking its next target.
function chainOn(game, first, hit, ch) {
  const from = hit.from;
  const base = isUnit(from) ? from.def.dmg : (from.def.shoots ? from.def.shoots.dmg : 0);
  const seen = new Set([first]);
  let at = first, amount = base;
  for (let j = 0; j < ch.jumps; j++) {
    amount *= ch.falloff;
    let next = null, bestD = Infinity;
    forUnitsNear(game, at.x, at.y, ch.range + RULES.maxUnitRadius, (v) => {
      if (v.team === hit.team || v.hidden || seen.has(v)) return;
      const d = Math.hypot(v.x - at.x, v.y - at.y) - v.radius;
      if (d <= ch.range && d < bestD) { bestD = d; next = v; }
    });
    if (!next) break;
    seen.add(next);
    emit(game, 'zap', { fromX: at.x, fromY: at.y, toX: next.x, toY: next.y });
    damage(game, next, amount, { from, owner: hit.owner, team: hit.team, kind: 'spark', via: 'magic', x: next.x, y: next.y, chain: true });
    at = next;
  }
}

// A Mage's hex: one draw for each unit its bolt harms. Now and then a frog; else a burn, a slow,
// or a weak spell, even odds. `by` lit the fire, if it is one.
const HEXES = ['burn', 'slow', 'weak'];
function hexOn(game, u, h, by) {
  const r = game.rng();
  if (r < h.frogChance) { addStatus(u, 'frog', h.frog); return; }
  const name = HEXES[Math.min(HEXES.length - 1, Math.floor(((r - h.frogChance) / (1 - h.frogChance)) * HEXES.length))];
  addStatus(u, name, h[name], name === 'burn' ? by : null);
}

// Unstable. A burst can knock down another elemental, which bursts too, so bursts wait in a
// queue rather than going off inside one another.
function burst(game, u, b) {
  const queue = game.bursts;
  queue.push({ x: u.x, y: u.y, owner: u.owner, team: u.team, dmg: b.dmg, r: b.radius });
  if (game.bursting) return;
  game.bursting = true;
  try {
    for (let i = 0; i < queue.length; i++) {
      const q = queue[i];
      emit(game, 'boom', { x: q.x, y: q.y, r: q.r, kind: 'burst' });
      const hit = { from: null, owner: q.owner, team: q.team, kind: 'burst', via: 'blast', x: q.x, y: q.y };
      for (const v of foesIn(game, q.team, q.x, q.y, q.r)) damage(game, v, q.dmg, hit);
    }
  } finally {
    queue.length = 0;
    game.bursting = false;
  }
}

// ------------------------------------------------------------------------------------------------
// The hooks the core calls
// ------------------------------------------------------------------------------------------------

export const hooks = {
  // A player's numbers changed (an upgrade, a building finished, fell, or was wrapped or let go).
  // The static abilities that change numbers, the Market and the Wishing Well, the Fletchery, the
  // Humming Crystal, and the Dog Groomer go here.
  mods(game, p, mods) {
    const f = FACTIONS[p.faction];
    const st = f.static;
    const strong = (p.upgrades.s_static || 0) > 0;
    switch (st.id) {
      case 'keen': {
        const more = 1 + (strong ? st.strongRange : st.range);
        for (const key of st.affects) mods.rangeBy[key] = (mods.rangeBy[key] ?? 1) * more;
        break;
      }
      case 'veins':
        mods.mine += strong ? st.strongMine : st.mine;
        break;
      case 'drill':
        mods.trainSpeed += strong ? st.strongTrain : st.train;
        mods.costBy[st.unit] = (mods.costBy[st.unit] ?? 1) * (1 - (strong ? st.strongDiscount : st.discount));
        break;
      case 'horde':
        mods.unitCost *= 1 - (strong ? st.strongDiscount : st.discount);
        mods.popCap += strong ? st.strongRoom : st.room;
        break;
      case 'regrow':
        mods.regrow = { calm: st.calm, rate: strong ? st.strongRate : st.rate };
        break;
      case 'unstable':
        mods.burst = { dmg: strong ? st.strongDmg : st.dmg, radius: strong ? st.strongRadius : st.radius };
        break;
      case 'gnaw':
        mods.buildingDmg *= 1 + (strong ? st.strongBuildings : st.buildings);
        break;
      case 'snack':
        mods.biteBack = strong ? st.strongShare : st.share;
        break;
      case 'believe':
        mods.believe = strong ? st.strongChance : st.chance;
        break;
    }
    // A working Market earns, each one. Its discount comes once, however many you have.
    const sb = f.buildings.special.traits;
    if (sb.income || sb.discount) {
      const markets = workingCount(game, p, 'special');
      if (markets > 0) {
        if (sb.income) mods.income += sb.income * markets;
        if (sb.discount) mods.discount *= 1 - sb.discount;
      }
    }
    // A working Fletchery, Humming Crystal, or Dog Groomer. One is enough: more do not stack.
    const s2 = f.buildings.special2.traits;
    if ((s2.volley || s2.quicken || s2.groom) && workingCount(game, p, 'special2') > 0) {
      if (s2.volley) mods.shotDmg *= 1 + s2.volley;
      if (s2.quicken) { mods.actionCd *= 1 - s2.quicken; mods.superCd *= 1 - s2.quicken; }
      if (s2.groom) mods.unitSpeed *= 1 + s2.groom;
    }
  },

  // Once a step, for every finished building that is not wrapped in vines, before units act.
  building(game, b, dt) {
    const tr = b.def.traits;
    if (tr.healAura) moonwell(game, b, tr.healAura, dt);
    else if (tr.drums) drums(game, b, tr.drums, dt);
    else if (tr.bees) beehive(game, b, tr.bees, dt);
    else if (tr.repairAura) masonsHut(game, b, tr.repairAura, dt);
    else if (tr.scare) foeAura(game, b, 'weak', tr.scare, dt);
    else if (tr.mire) foeAura(game, b, 'slow', tr.mire, dt);
    else if (tr.moonlight) hitHarder(game, b, tr.moonlight, dt);
    else if (tr.riddle) sphinx(game, b, tr.riddle, dt);
    else if (tr.guards) hutch(game, b, tr.guards, dt);
  },

  // Once a step, for every unit, before it acts (and even while stunned).
  unit(game, u, dt) {
    const tr = u.def.traits;
    if (tr.berserk) {
      // Crosser as it gets hurt: up to maxRate times as fast at the very end.
      u.boost.rate *= 1 + (tr.berserk.maxRate - 1) * Math.max(0, 1 - u.hp / u.maxHp);
    }
    if (tr.charge) {
      // How far it has run lately. Standing still for a moment ends the run.
      const dx = u.x - u.lastX, dy = u.y - u.lastY;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > u.def.speed * dt * 0.25) { u.run += d; u.still = 0; }
      else if ((u.still += dt) > tr.charge.rest) u.run = 0;
      u.lastX = u.x; u.lastY = u.y;
    }
    if (tr.cheerAura) {
      u.auraT -= dt;
      if (u.auraT <= 0) {
        u.auraT += RULES.auraTick;
        const c = tr.cheerAura, team = u.team;
        forUnitsNear(game, u.x, u.y, c.range, (v) => { if (v.team === team) addStatus(v, 'cheer', c.seconds); });
      }
    }
    if (tr.burnAura) {
      u.auraT -= dt;
      if (u.auraT <= 0) {
        u.auraT += RULES.auraTick;
        const h = tr.burnAura;
        for (const v of foesIn(game, u.team, u.x, u.y, h.range)) addStatus(v, 'burn', h.seconds, u.owner);
      }
    }
    if (tr.packAura) hitHarder(game, u, tr.packAura, dt, u);
    if (tr.mendAura) {
      // The Capybara: friends near it mend, but not the Capybara.
      u.auraT -= dt;
      if (u.auraT <= 0) {
        u.auraT += RULES.auraTick;
        const m = tr.mendAura, team = u.team;
        forUnitsNear(game, u.x, u.y, m.range + RULES.maxUnitRadius, (v) => {
          if (v !== u && v.team === team && v.hp < v.maxHp && Math.hypot(v.x - u.x, v.y - u.y) - v.radius <= m.range) heal(game, v, m.rate * RULES.auraTick);
        });
      }
    }
    if (tr.litter) litter(game, u, tr.litter, dt);
    const p = game.players[u.owner];
    // Full Moon: everyone of theirs walks faster, wherever they are.
    if (p.super.active > 0 && p.super.id === 'moon') u.boost.speed *= 1 + superOf(p).speed;
    // Regrowth: a unit that has not fought for a while mends a share of its health a second.
    const regrow = p.mods.regrow;
    if (regrow && u.calm >= regrow.calm && u.hp < u.maxHp) heal(game, u, u.maxHp * regrow.rate * dt);
  },

  // Give back true to take over a unit for this step.
  act(game, u, dt) {
    const tr = u.def.traits;
    if (tr.keg) return kegRunner(game, u, tr.keg, dt);
    if (tr.healer) return treesinger(game, u, tr.healer, dt);
    return false;
  },

  // What the attacker brings: the Knight's charge, a Full Moon, and The Big Chew (only on buildings).
  outgoing(game, target, amount, hit) {
    const from = hit.from;
    if (!from || !isUnit(from)) return amount;
    if (hit.via === 'melee') {
      const c = from.def.traits.charge;
      if (c) {
        if (from.run >= c.run) amount *= c.mult;
        from.run = 0;
      }
    }
    const sp = game.players[from.owner].super;
    if (sp.active > 0) {
      if (sp.id === 'moon') amount *= 1 + superOf(game.players[from.owner]).dmg;
      else if (sp.id === 'chew' && !isUnit(target)) amount *= superOf(game.players[from.owner]).mult;
    }
    return amount;
  },

  // What the target takes: the Blade Dancer's dodge (not while stunned, a frog, or rooted), Hard
  // to Believe (the same kinds of harm, whatever the unit is up to, and one draw a blow, for the
  // Mythical Creatures' units alone), and Packed Lunch, which leaves a unit at 1 health at the least
  // while it lasts, whatever the harm.
  incoming(game, target, amount, hit) {
    if (!isUnit(target)) return amount;
    const s = target.status;
    const dodge = target.def.traits.dodge;
    if (dodge && DODGE[hit.via] && s.stun <= 0 && s.frog <= 0 && s.root <= 0 && game.rng() < dodge) {
      emit(game, 'dodge', { unit: target.id, x: target.x, y: target.y });
      return 0;
    }
    const owner = game.players[target.owner];
    if (owner.mods.believe > 0 && DODGE[hit.via] && game.rng() < owner.mods.believe) {
      emit(game, 'dodge', { unit: target.id, x: target.x, y: target.y });
      return 0;
    }
    const sp = owner.super;
    if (sp.active > 0 && sp.id === 'lunch' && amount > target.hp - 1) return target.hp - 1;
    return amount;
  },

  // After harm has landed: a Wolf in Sheep's Clothing is seen, once hurt or once its blow lands; the
  // Frostling's chill, a Mage's hex, sparks that jump, the Wrangler's net, and the Baby Dragon's
  // fire; and Midnight Snack (melee blows only, and not for harm past what the target had left). A
  // unit the blow sends home gets no hex (no draw is wasted on it), and no fire.
  hit(game, target, dealt, hit) {
    if (target.hidden) target.hidden = false;
    const from = hit.from;
    if (!from || !from.def) return;
    if (from.hidden) from.hidden = false;
    const tr = from.def.traits;
    if (tr.chill && isUnit(target)) addStatus(target, 'slow', tr.chill);
    if (tr.hex && isUnit(target) && target.hp > 0) hexOn(game, target, tr.hex, hit.owner ?? null);
    if (tr.chain && hit.via === 'magic' && !hit.chain) chainOn(game, target, hit, tr.chain);
    if (tr.net && isUnit(target)) addStatus(target, 'root', tr.net);
    if (tr.ignite && isUnit(target) && target.hp > 0) addStatus(target, 'burn', tr.ignite, hit.owner ?? null);
    if (hit.via === 'melee' && isUnit(from)) {
      const p = game.players[from.owner];
      const share = p.mods.biteBack;
      if (share > 0) {
        const done = target.hp < 0 ? dealt + target.hp : dealt;
        const moon = p.super.active > 0 && p.super.id === 'moon' ? superOf(p).snack : 1;
        heal(game, from, done * share * moon);
      }
    }
  },

  // A shot landed: a spark is a zap for the picture, and a skunk's shot leaves a cloud.
  land(game, p) {
    if (p.kind === 'spark') emit(game, 'zap', { fromX: p.fromX, fromY: p.fromY, toX: p.toX, toY: p.toY });
    const st = p.from && p.from.def && p.from.def.traits.stink;
    if (st) addArea(game, { kind: 'stink', owner: p.owner, x: p.toX, y: p.toY, r: st.radius, duration: st.duration, weak: st.weak, acc: 0 });
  },

  // A unit fell. Gerald going home, beaten or not, is the end of his super. Units that went home
  // without being beaten do nothing else special. A beaten Coat lets out its goblins, and a beaten
  // Phoenix comes back, once. Mama Nutria's pups need nothing: they carry on without her.
  death(game, u, by, retired) {
    const sp = game.players[u.owner].super;
    if (sp.active > 0 && sp.id === 'gerald' && u.type === superOf(game.players[u.owner]).unit) sp.active = 0;
    if (retired) return;
    const tr = u.def.traits;
    if (tr.coat) hopOut(game, u, tr.coat);
    if (tr.reborn && !u.reborn) rise(game, u, tr.reborn);
    const b = game.players[u.owner].mods.burst;
    if (b) burst(game, u, b);
    if (u.party !== null) snack(game, game.players[u.owner], u.type, u.def, u.party);
  },

  // In a dungeon (dungeons.js) a unit of player p is only a record: { key, hp, maxHp, party, reborn,
  // ... }. Only what promises to reach every unit of a player, wherever it is, reaches in there; what
  // works by place, a unit's own dodge, and statuses do not.
  //
  // What the party's blows in there are worth, on top of its player's unit harm: a Full Moon's.
  delveDmg(game, p) {
    const sp = p.super;
    return sp.active > 0 && sp.id === 'moon' ? 1 + superOf(p).dmg : 1;
  },

  // Midnight Snack in there: a unit that bites (not one that shoots, as on the map) gets back its
  // share of `done`, the harm its own blows just did, twice as much in a Full Moon. Quietly.
  delveBite(game, p, r, done) {
    const share = p.mods.biteBack;
    if (!(share > 0) || !(done > 0) || FACTIONS[p.faction].units[r.key].range > 0) return;
    const moon = p.super.active > 0 && p.super.id === 'moon' ? superOf(p).snack : 1;
    r.hp = Math.min(r.maxHp, r.hp + done * share * moon);
  },

  // The monster's blow lands here. Hard to Believe lets it go right through (one draw a blow, for
  // the Mythical Creatures' units alone), and Packed Lunch leaves the unit 1 health at the least, as
  // on the map.
  delveBlow(game, p, r, amount) {
    if (p.mods.believe > 0 && game.rng() < p.mods.believe) return 0;
    const sp = p.super;
    if (sp.active > 0 && sp.id === 'lunch' && amount > r.hp - 1) return Math.max(0, r.hp - 1);
    return amount;
  },

  // One went home for a snack from in there. A Phoenix comes straight back, in there, with its share
  // of its health, once: gives back true, and its record stays. Else the Snack Bar may put it back
  // in its reserve. Nobody is near it to burst on, and there is nowhere for goblins to hop out to, so
  // nothing else happens.
  delveHome(game, p, r) {
    const def = FACTIONS[p.faction].units[r.key];
    if (def.traits.reborn && !r.reborn) {
      r.reborn = true;
      r.hp = r.maxHp * def.traits.reborn;
      return true;
    }
    snack(game, p, r.key, def, r.party);
    return false;
  },

  // A building fell. The core has already paid the bounty and freed its spot. A Nutria Hutch's
  // guards go home with it.
  razed(game, b, by) {
    if (b.guards) for (const g of b.guards) if (g.unit && !g.unit.dead) kill(game, g.unit, null, true);
  },
};
