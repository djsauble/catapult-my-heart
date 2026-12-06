// The special stuff, all in one place: what special units do beyond their plain stats, what
// special buildings do, the six static abilities, and the six actions.
//
// The core rules call these hooks at the right moments. Every number lives in config.js:
// FACTIONS[id].static and .action, unit.def.traits, and building.def.traits. Chance comes from
// game.rng, never Math.random.
//
// A word on who is who:
//   a unit has `type` (its key), `def` (its config entry), `owner`, `team`, `status`, `boost`,
//     `calm` (seconds since it last swung or was hit), `tgt` (what it fights), and `moved`
//   a building has `kind`, `def`, `owner`, `team`, `built` (0..1), `dead`
//   a player has `mods`, `upgrades`, `done` (finished buildings by kind), and `faction`
//   a hit is { from, owner, team, kind, via, x, y, projectile? }. `from` is the unit or building
//     that struck, or null for an action or an area. `via` is 'melee', 'shot', 'siege', 'magic',
//     'blast', 'burn', or 'sting'. A hit with chain: true is a spark that already jumped.
//   `strong` is true once the player has taken the s_action (or s_static) card.
//
// Where each faction's things live:
//   elves       keen (mods), storm (area), Blade Dancer (incoming), Treesinger (act), Moonwell (building)
//   dwarves     veins (mods), quake (action), Keg Runner (act), Clanker (core splash), Bombard (core shooter)
//   men         drill (mods), call (action and area), Pikeman (core reach and bonus), Knight
//               (unit and outgoing), Bard (unit), Market (mods)
//   orcs        horde (mods), frenzy (action), Berserker (unit), the Coat (death), Ogre (core splash),
//               War Drums (building)
//   woodland    regrow (unit), tangle (area), Bear (core splash), Skunk (land and area), Old Mossy
//               (config only), Beehive (building)
//   elementals  unstable (death), meteor (area), Frostling (hit), Magma Brute (unit), Stormcaller
//               and the Storm Spire (hit and land)
import { RULES, FACTIONS } from './config.js';
import { emit, damage, heal, kill, addArea, addStatus } from './combat.js';
import { forUnitsNear } from './grid.js';
import { spawnUnit, holdAt, sendAlong, postAt, walkToward } from './units.js';

const isUnit = (thing) => thing.type !== undefined;
const actionOf = (p) => FACTIONS[p.faction].action;
const DODGE = Object.fromEntries(RULES.dodgeable.map((via) => [via, true]));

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
  // must be near something the player owns: you cannot shout that far.
  call: {
    check(game, p, x, y) {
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
        const post = postAt(game, plan, plan.next++);
        // They rush in from a little way off, all round the spot.
        const ang = (i / count) * Math.PI * 2 + game.rng() * 0.6;
        const u = spawnUnit(game, p.id, a.unit, post.x + Math.cos(ang) * a.rush, post.y + Math.sin(ang) * a.rush, { life: a.life, post });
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
};

// ------------------------------------------------------------------------------------------------
// Areas. tick() runs every step while timeLeft > 0, and end() once when it runs out.
// Areas are plain data: { id, kind, owner, team, x, y, r, timeLeft, duration, ...its own numbers }.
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
  call: {
    tick(game, a) {
      for (const id of a.units) {
        const u = game.byId.get(id);
        if (u && !u.dead) return;
      }
      a.timeLeft = 0;
    },
    end: null,
  },
};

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

// War Drums: the owner's units near it walk and swing faster. Boosts are reset every step, so
// the drum beats every step, on a list it makes fresh now and then. Two drums do not stack.
function drums(game, b, d, dt) {
  b.auraT -= dt;
  if (b.auraT <= 0) {
    b.auraT += RULES.auraTick;
    const list = b.aura || (b.aura = []);
    list.length = 0;
    forUnitsNear(game, b.x, b.y, d.range, (u) => { if (u.owner === b.owner) list.push(u); });
  }
  const list = b.aura;
  if (!list) return;
  const speed = 1 + d.speed, rate = 1 + d.rate;
  for (let i = 0; i < list.length; i++) {
    const u = list[i];
    if (u.dead) continue;
    if (u.boost.speed < speed) u.boost.speed = speed;
    if (u.boost.rate < rate) u.boost.rate = rate;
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

function findMark(game, u, notice) {
  let best = null, bestD = Infinity;
  for (const b of game.buildings) {
    if (b.dead || b.team === u.team) continue;
    const d = Math.hypot(b.x - u.x, b.y - u.y) - b.radius;
    if (d <= notice && d < bestD) { bestD = d; best = b; }
  }
  if (best) return best;
  forUnitsNear(game, u.x, u.y, notice + RULES.maxUnitRadius, (v) => {
    if (v.team === u.team) return;
    const d = Math.hypot(v.x - u.x, v.y - u.y) - v.radius;
    if (d <= notice && d < bestD) { bestD = d; best = v; }
  });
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

// The Coat falls, and three goblins hop out and carry on where it left off.
function hopOut(game, coat, c) {
  for (let i = 0; i < c.count; i++) {
    const ang = (i / c.count) * Math.PI * 2 + game.rng() * 0.5;
    const x = coat.x + Math.cos(ang) * 10, y = coat.y + Math.sin(ang) * 10;
    const g = spawnUnit(game, coat.owner, c.unit, x, y, {
      party: coat.party, source: coat.source, life: coat.life, lane: coat.lane + (i - (c.count - 1) / 2) * 14,
    });
    if (!g) continue;
    if (coat.job === 'post' && coat.post) {
      holdAt(game, g, coat.post.x + Math.cos(ang) * 16, coat.post.y + Math.sin(ang) * 16);
    } else if (coat.path) {
      sendAlong(game, g, coat.path, { cum: coat.cum, goal: coat.goal, job: coat.job, from: coat.pd });
      g.arrived = coat.arrived;
      g.resume = true;
    } else {
      g.goal = coat.goal;
      g.cheering = coat.cheering;
    }
  }
}

// A spark jumps on from what it hit to the nearest enemies it has not hit yet, weaker each time.
function chainOn(game, first, hit, ch) {
  const from = hit.from;
  const base = isUnit(from) ? from.def.dmg : (from.def.shoots ? from.def.shoots.dmg : 0);
  const seen = new Set([first]);
  let at = first, amount = base;
  for (let j = 0; j < ch.jumps; j++) {
    amount *= ch.falloff;
    let next = null, bestD = Infinity;
    forUnitsNear(game, at.x, at.y, ch.range + RULES.maxUnitRadius, (v) => {
      if (v.team === hit.team || seen.has(v)) return;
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
  // A player's numbers changed (an upgrade, a building finished or fell). The static abilities
  // that change numbers, and the Market, go here.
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
    }
    // A finished Market earns, each one. Its discount comes once, however many you have.
    const sb = f.buildings.special.traits;
    const markets = p.done.special || 0;
    if (markets > 0) {
      if (sb.income) mods.income += sb.income * markets;
      if (sb.discount) mods.discount *= 1 - sb.discount;
    }
  },

  // Once a step, for every finished building, before units act.
  building(game, b, dt) {
    const tr = b.def.traits;
    if (tr.healAura) moonwell(game, b, tr.healAura, dt);
    else if (tr.drums) drums(game, b, tr.drums, dt);
    else if (tr.bees) beehive(game, b, tr.bees, dt);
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
    // Regrowth: a unit that has not fought for a while mends a share of its health a second.
    const regrow = game.players[u.owner].mods.regrow;
    if (regrow && u.calm >= regrow.calm && u.hp < u.maxHp) heal(game, u, u.maxHp * regrow.rate * dt);
  },

  // Give back true to take over a unit for this step.
  act(game, u, dt) {
    const tr = u.def.traits;
    if (tr.keg) return kegRunner(game, u, tr.keg, dt);
    if (tr.healer) return treesinger(game, u, tr.healer, dt);
    return false;
  },

  // What the attacker brings: the Knight's charge.
  outgoing(game, target, amount, hit) {
    const from = hit.from;
    if (from && hit.via === 'melee' && isUnit(from)) {
      const c = from.def.traits.charge;
      if (c) {
        if (from.run >= c.run) amount *= c.mult;
        from.run = 0;
      }
    }
    return amount;
  },

  // What the target takes: the Blade Dancer's dodge. Not while stunned or rooted.
  incoming(game, target, amount, hit) {
    if (!isUnit(target)) return amount;
    const dodge = target.def.traits.dodge;
    if (dodge && DODGE[hit.via] && target.status.stun <= 0 && target.status.root <= 0 && game.rng() < dodge) {
      emit(game, 'dodge', { unit: target.id, x: target.x, y: target.y });
      return 0;
    }
    return amount;
  },

  // After harm has landed: the Frostling's chill, and sparks that jump.
  hit(game, target, dealt, hit) {
    const from = hit.from;
    if (!from || !from.def) return;
    const tr = from.def.traits;
    if (tr.chill && isUnit(target)) addStatus(target, 'slow', tr.chill);
    if (tr.chain && hit.via === 'magic' && !hit.chain) chainOn(game, target, hit, tr.chain);
  },

  // A shot landed: a spark is a zap for the picture, and a skunk's shot leaves a cloud.
  land(game, p) {
    if (p.kind === 'spark') emit(game, 'zap', { fromX: p.fromX, fromY: p.fromY, toX: p.toX, toY: p.toY });
    const st = p.from && p.from.def && p.from.def.traits.stink;
    if (st) addArea(game, { kind: 'stink', owner: p.owner, x: p.toX, y: p.toY, r: st.radius, duration: st.duration, weak: st.weak, acc: 0 });
  },

  // A unit fell. Units that went home without being beaten do nothing special.
  death(game, u, by, retired) {
    if (retired) return;
    const tr = u.def.traits;
    if (tr.coat) hopOut(game, u, tr.coat);
    const b = game.players[u.owner].mods.burst;
    if (b) burst(game, u, b);
  },

  // A building fell. The core has already paid the bounty and freed its spot.
  razed(game, b, by) {},
};
