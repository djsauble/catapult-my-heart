// Terrain effects: the land joins in. Each real map has one (map.effect), and it treats every team
// alike: it harms as team -1, so nobody gets the credit or a bounty, and a unit it sends home for a
// snack counts as lost. A map with none (the test maps) plays as it did, with no extra draws from
// game.rng and no events. Every number is RULES.effects[kind].
//
// The effect is stepped once a tick while the fight is on, just before the areas (game.js). Nothing
// happens before its `first` seconds of fighting, so the opening is calm; then it comes once every
// `every` seconds. The intermission does not count, and nothing happens in it.
//   game.effect  { kind, next (the game.time it comes next), times (how many times so far) }, or null
//   game.fog     seconds of fog left, or 0
//
// WHERE. Places are picked with game.rng (one draw each) from points along the roads and, for
// fireballs and snowballs, points spread over the zones that are nobody's home. Every circle an
// effect puts down stays clear of every home zone's wall ring (zone.r + RULES.wall.pad, the map's
// own home zones), with room for a gate on the ring besides, so no effect ever reaches into a home
// or onto its wall. Nothing here ever harms a keep. A map with nowhere for one to happen (a small
// test map) just does not get it. placesFor(game) gives the lists, worked out once from the map.
// The areas an effect puts down belong to nobody (owner null, team -1), so they stay, and finish
// what they started, when a player is out of the game.
//
// WHO. The land picks no fights, so it takes no notice of who is hidden (a Wolf in Sheep's
// Clothing), wild, frightened, or on guard: it harms them all alike, and any harm shows a hidden
// unit (specials.js, hooks.hit). Its harm has no owner, so nothing a striker's side brings (Midnight
// Snack, Orange Teeth, The Big Chew, a Full Moon) adds to it, and it is never a blow or a shot, so
// nothing dodges it (Hard to Believe draws nothing). A Phoenix it beats comes back as from any
// harm. Units in a dungeon are off the map, out of its way.
//
// THE SIX (map.effect):
//   fireballs  The volcano (the landmark named in its config, else the middle of the map) throws
//              `count` fireballs at places on roads and in zones. Each is an area of kind 'fireball'
//              ({ from: the volcano }) for `warn` seconds, then lands: a 'boom' of kind 'fireball', and
//              harm from dmg in the middle to edgeDmg at the rim (measured to each thing's edge), to
//              buildings buildingShare of that (hit kind 'fireball', via 'blast').
//   geese      Geese land on a unit picked at random among those clear of the homes (or on a road, if
//              nobody is out) and stay `duration` seconds: an area of kind 'geese'. Every RULES.auraTick
//              they peck everyone in the circle, dps a second in all (hit kind 'peck', via 'sting'), and
//              slow them for `slow` seconds. Buildings are not worth pecking.
//   sandstorm  A storm sits on a road for `duration` seconds: an area of kind 'sandstorm'. Units in it
//              are slow and weak (sand in their armor) while they are in it, and `linger` seconds after.
//   snowballs  The giant snowman (the landmark named in its config, else the middle of the map) throws
//              `count` snowballs at places on roads and in zones. Each is an area of kind 'snowball'
//              ({ from: the snowman }) for its `flight`, then lands: a 'boom' of kind 'snowball'; units
//              in the circle take dmg (hit kind 'snowball', via 'blast') and are frozen stiff (stunned)
//              for `stun` seconds. Buildings are only dusted.
//   fog        Fog over the whole map for `duration` seconds (game.fog). Every shooter (ranged units,
//              towers, special shooters, and keeps) sees and shoots only `range` as far: units keep
//              their range (mods.js, refreshUnit), and buildings work theirs out for each shot (game.js).
//              A minimum range stays as it is, and a keep still shoots back at whoever hurt it lately,
//              wherever they stand (RULES.keepShootsBack).
//   stampede   Pigs run the length of a road picked at random, or of the part of it clear of the homes,
//              at least `shortest` long: an area of kind 'stampede' with the line they run (points, cum,
//              length), how far the head has got along it (d), and its heading (radians), at the head
//              (x, y), r its width. They wait `warn` seconds at the end they start from, then run at
//              `speed`. Each unit the head passes within `width` (to its edge), whichever way it is
//              walking, is trampled once: dmg (hit kind 'trample', via 'blast') and a stun. Buildings
//              are left alone, and so is a unit that flies (u.flies): pigs run under a Griffin. The
//              area ends as the pigs reach the far end.
//
// EVENTS: { type: 'hazard', kind (the effect's kind), phase, x, y, r }:
//   'warn'    a fireball or a snowball is on its way to (x, y), or pigs are about to set off from there
//   'start'   geese land, a storm sets in, pigs set off; fog rolls in (fog has no x, y, or r)
//   'strike'  a fireball or a snowball lands
//   'end'     geese fly off, a storm blows over, the pigs are done; the fog lifts (no x, y, or r)
// Harm comes as the usual 'hit' events, of kind 'fireball', 'peck', 'snowball', or 'trample'.
import { RULES } from './config.js';
import { emit, damage, addArea, addStatus } from './combat.js';
import { AREAS } from './specials.js';
import { forUnitsNear } from './grid.js';
import { pointAlong } from './nav.js';
import { refreshUnit } from './mods.js';

// What the game knows about where its effect may happen, worked out once (see placesFor).
const LAND = new WeakMap();

// The map's effect, as the game keeps it, or null for none.
export function makeEffect(game) {
  const kind = game.map.effect;
  if (typeof kind !== 'string' || !Object.hasOwn(RULES.effects, kind)) return null;
  return { kind, next: RULES.effects[kind].first, times: 0 };
}

// Where the game's effect may happen: { places: [{ x, y }] (the middles a circle may go on), runs:
// [{ points, cum, length }] (the roads pigs may run), from: { x, y } or null (who throws) }. Worked
// out once, the first time it is asked, from the map alone.
export function placesFor(game) {
  let land = LAND.get(game);
  if (!land) {
    land = lay(game);
    LAND.set(game, land);
  }
  return land;
}

function lay(game) {
  const land = { places: [], runs: [], from: null };
  const e = game.effect;
  if (!e) return land;
  const E = RULES.effects[e.kind], map = game.map, nav = game.nav;
  const clear = (x, y, r) => clearOfHomes(game, x, y, r);
  const roads = (r) => {
    for (const edge of nav.edges) for (const p of edge.points) if (clear(p.x, p.y, r)) land.places.push({ x: p.x, y: p.y });
  };
  // Points spread evenly over the zones that are nobody's home, about as far apart as a party's posts
  // are loose: a sunflower's seeds.
  const zones = (r) => {
    const gap = RULES.postSpacing * 2;
    for (const z of map.zones) {
      if (z.home !== undefined && z.home !== null) continue;
      const n = Math.floor((z.r / gap) ** 2);
      for (let k = 0; k < n; k++) {
        const far = gap * Math.sqrt(k + 0.5), a = k * 2.399963;
        const x = z.x + Math.cos(a) * far, y = z.y + Math.sin(a) * far;
        if (clear(x, y, r)) land.places.push({ x, y });
      }
    }
  };
  // Who throws: the landmark by its name, else the middle of the map.
  const thrower = (name) => {
    const f = (map.features || []).find((x) => x.type === 'landmark' && x.name === name);
    return f ? { x: f.x, y: f.y } : { x: map.width / 2, y: map.height / 2 };
  };
  switch (e.kind) {
    case 'fireballs': case 'snowballs':
      roads(E.radius);
      zones(E.radius);
      land.from = thrower(E.landmark);
      break;
    case 'geese': case 'sandstorm':
      roads(E.radius);
      break;
    case 'stampede': {
      // Each road, or each stretch of it between home rings, far enough out that nobody inside one
      // is ever within the herd's width.
      const r = E.width + RULES.maxUnitRadius;
      for (const edge of nav.edges) {
        let run = [];
        const done = () => {
          if (run.length >= 2) {
            const cum = [0];
            for (let i = 1; i < run.length; i++) cum.push(cum[i - 1] + Math.hypot(run[i].x - run[i - 1].x, run[i].y - run[i - 1].y));
            const length = cum[cum.length - 1];
            if (length >= E.shortest) land.runs.push({ points: run, cum, length });
          }
          run = [];
        };
        for (const p of edge.points) {
          if (clear(p.x, p.y, r)) run.push({ x: p.x, y: p.y });
          else done();
        }
        done();
      }
      break;
    }
  }
  return land;
}

// ------------------------------------------------------------------------------------------------
// Each tick, while the fight is on
// ------------------------------------------------------------------------------------------------

export function stepEffects(game, dt) {
  const e = game.effect;
  if (!e) return;
  // The fog thins away on its own.
  if (game.fog > 0) {
    game.fog -= dt;
    if (game.fog <= 1e-9) lift(game);
  }
  // A little slack, as for a burn: steps that add up to the time can fall a hair short.
  if (game.time < e.next - 1e-9) return;
  const E = RULES.effects[e.kind];
  e.next += E.every;
  e.times++;
  COMES[e.kind](game, E, placesFor(game));
}

const hazard = (game, kind, phase, x, y, r) => emit(game, 'hazard', { kind, phase, x, y, r });

// One draw: a place (or a unit) from the list, or null if there is none, and then no draw.
function pick(game, list) {
  return list.length ? list[Math.floor(game.rng() * list.length)] : null;
}

// What each effect does when its time comes.
const COMES = {
  fireballs(game, E, land) {
    for (let i = 0; i < E.count; i++) {
      const at = pick(game, land.places);
      if (!at) return;
      addArea(game, {
        kind: 'fireball', owner: null, x: at.x, y: at.y, r: E.radius, duration: E.warn, from: { x: land.from.x, y: land.from.y },
        dmg: E.dmg, edgeDmg: E.edgeDmg, buildingShare: E.buildingShare,
      });
      hazard(game, 'fireballs', 'warn', at.x, at.y, E.radius);
    }
  },

  geese(game, E, land) {
    // On a unit out and about, clear of the homes; else on a road.
    const out = [];
    for (const u of game.units) if (!u.dead && clearOfHomes(game, u.x, u.y, E.radius)) out.push(u);
    const at = out.length ? pick(game, out) : pick(game, land.places);
    if (!at) return;
    addArea(game, { kind: 'geese', owner: null, x: at.x, y: at.y, r: E.radius, duration: E.duration, dps: E.dps, slow: E.slow, acc: 0 });
    hazard(game, 'geese', 'start', at.x, at.y, E.radius);
  },

  sandstorm(game, E, land) {
    const at = pick(game, land.places);
    if (!at) return;
    addArea(game, { kind: 'sandstorm', owner: null, x: at.x, y: at.y, r: E.radius, duration: E.duration, linger: E.linger, acc: 0 });
    hazard(game, 'sandstorm', 'start', at.x, at.y, E.radius);
  },

  snowballs(game, E, land) {
    for (let i = 0; i < E.count; i++) {
      const at = pick(game, land.places);
      if (!at) return;
      addArea(game, {
        kind: 'snowball', owner: null, x: at.x, y: at.y, r: E.radius, duration: E.flight, from: { x: land.from.x, y: land.from.y },
        dmg: E.dmg, stun: E.stun,
      });
      hazard(game, 'snowballs', 'warn', at.x, at.y, E.radius);
    }
  },

  fog(game, E) {
    game.fog = E.duration;
    refreshAll(game);
    emit(game, 'hazard', { kind: 'fog', phase: 'start' });
  },

  stampede(game, E, land) {
    // One draw for the road and which end they start from.
    const n = land.runs.length;
    if (!n) return;
    const k = Math.floor(game.rng() * 2 * n);
    const run = land.runs[k >> 1];
    const points = k & 1 ? run.points.slice().reverse() : run.points.slice();
    const cum = k & 1 ? run.cum.map((c) => run.length - c).reverse() : run.cum.slice();
    const head = pointAlong(points, 0, cum);
    addArea(game, {
      kind: 'stampede', owner: null, x: head.x, y: head.y, r: E.width, duration: E.warn + run.length / E.speed,
      points, cum, length: run.length, d: 0, heading: Math.atan2(head.dy, head.dx),
      warn: E.warn, speed: E.speed, dmg: E.dmg, stun: E.stun, running: false, trampled: [],
    });
    hazard(game, 'stampede', 'warn', head.x, head.y, E.width);
  },
};

// True if a circle of radius r round (x, y) stays out of every home's wall ring, with a gate's room.
function clearOfHomes(game, x, y, r) {
  const pad = RULES.wall.pad + RULES.wall.gateRadius;
  for (const z of game.map.zones) {
    if (z.home === undefined || z.home === null) continue;
    if (Math.hypot(x - z.x, y - z.y) < z.r + pad + r) return false;
  }
  return true;
}

// Every unit works its range out afresh: the fog came or went.
function refreshAll(game) {
  for (const u of game.units) if (!u.dead) refreshUnit(game, u);
}

function lift(game) {
  game.fog = 0;
  refreshAll(game);
  emit(game, 'hazard', { kind: 'fog', phase: 'end' });
}

// ------------------------------------------------------------------------------------------------
// The areas the land puts down. They join the factions' own (specials.js, AREAS), and tick and end
// the same way. They belong to nobody, so they stay when a player is out of the game.
// ------------------------------------------------------------------------------------------------

const harmFrom = (kind, via, x, y) => ({ from: null, owner: null, team: -1, kind, via, x, y });

// Living units whose edge is within r of (x, y), every team. A fresh list, so it is safe to hurt
// them one by one even if that makes more units (goblins) or fewer.
function unitsIn(game, x, y, r) {
  const out = [];
  forUnitsNear(game, x, y, r + RULES.maxUnitRadius, (u) => {
    if (Math.hypot(u.x - x, u.y - y) - u.radius <= r) out.push(u);
  });
  return out;
}

// Standing buildings whose edge is within r of (x, y), every team, but never a keep.
function buildingsIn(game, x, y, r) {
  const out = [];
  for (const b of game.buildings) {
    if (!b.dead && b.kind !== 'keep' && Math.hypot(b.x - x, b.y - y) - b.radius <= r) out.push(b);
  }
  return out;
}

// How far (x, y) is from the line from (ax, ay) to (bx, by).
function toLine(x, y, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / len2)) : 0;
  return Math.hypot(x - ax - vx * t, y - ay - vy * t);
}

// The pigs run on from a.d to d, trampling whoever the head passes on the ground.
function runOn(game, a, d) {
  const from = pointAlong(a.points, a.d, a.cum), to = pointAlong(a.points, d, a.cum);
  const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
  const reach = Math.hypot(to.x - from.x, to.y - from.y) / 2 + a.r + RULES.maxUnitRadius;
  const under = [];
  forUnitsNear(game, mx, my, reach, (u) => {
    if (!u.flies && !a.trampled.includes(u.id) && toLine(u.x, u.y, from.x, from.y, to.x, to.y) - u.radius <= a.r) under.push(u);
  });
  a.d = d;
  a.x = to.x;
  a.y = to.y;
  a.heading = Math.atan2(to.dy, to.dx);
  const hit = harmFrom('trample', 'blast', to.x, to.y);
  for (const u of under) {
    a.trampled.push(u.id);
    damage(game, u, a.dmg, hit);
    addStatus(u, 'stun', a.stun);
  }
}

Object.assign(AREAS, {
  // A fireball on its way. It lands when the area runs out.
  fireball: {
    tick: null,
    end(game, a) {
      hazard(game, 'fireballs', 'strike', a.x, a.y, a.r);
      emit(game, 'boom', { x: a.x, y: a.y, r: a.r, kind: 'fireball' });
      const hit = harmFrom('fireball', 'blast', a.x, a.y);
      // Full harm in the middle, falling to edgeDmg at the rim.
      const harm = (d) => a.dmg - (a.dmg - a.edgeDmg) * Math.min(1, Math.max(0, d / a.r));
      for (const u of unitsIn(game, a.x, a.y, a.r)) damage(game, u, harm(Math.hypot(u.x - a.x, u.y - a.y) - u.radius), hit);
      for (const b of buildingsIn(game, a.x, a.y, a.r)) {
        damage(game, b, harm(Math.hypot(b.x - a.x, b.y - a.y) - b.radius) * a.buildingShare, hit);
      }
    },
  },
  // Geese peck everyone in the circle now and then, and get under their feet.
  geese: {
    tick(game, a, dt) {
      const every = RULES.auraTick;
      a.acc += dt;
      while (a.acc >= every - 1e-9) {
        a.acc -= every;
        const hit = harmFrom('peck', 'sting', a.x, a.y);
        for (const u of unitsIn(game, a.x, a.y, a.r)) {
          damage(game, u, a.dps * every, hit);
          addStatus(u, 'slow', a.slow);
        }
      }
    },
    end(game, a) { hazard(game, 'geese', 'end', a.x, a.y, a.r); },
  },
  // Sand in everyone's armor.
  sandstorm: {
    tick(game, a, dt) {
      a.acc -= dt;
      if (a.acc > 0) return;
      a.acc += RULES.auraTick;
      for (const u of unitsIn(game, a.x, a.y, a.r)) {
        addStatus(u, 'slow', a.linger);
        addStatus(u, 'weak', a.linger);
      }
    },
    end(game, a) { hazard(game, 'sandstorm', 'end', a.x, a.y, a.r); },
  },
  // A snowball on its way. It lands when the area runs out.
  snowball: {
    tick: null,
    end(game, a) {
      hazard(game, 'snowballs', 'strike', a.x, a.y, a.r);
      emit(game, 'boom', { x: a.x, y: a.y, r: a.r, kind: 'snowball' });
      const hit = harmFrom('snowball', 'blast', a.x, a.y);
      for (const u of unitsIn(game, a.x, a.y, a.r)) {
        damage(game, u, a.dmg, hit);
        addStatus(u, 'stun', a.stun);
      }
    },
  },
  // Pigs. They wait, then run, and the area ends in the step they get to the far end: its last
  // step always takes them all the way.
  stampede: {
    tick(game, a, dt) {
      const t = a.duration - a.timeLeft + dt;   // seconds since they turned up, at the end of this step
      if (t < a.warn - 1e-9) return;
      if (!a.running) {
        a.running = true;
        hazard(game, 'stampede', 'start', a.x, a.y, a.r);
      }
      const d = Math.min(a.length, (t - a.warn) * a.speed);
      if (d > a.d) runOn(game, a, d);
    },
    end(game, a) { hazard(game, 'stampede', 'end', a.x, a.y, a.r); },
  },
});
