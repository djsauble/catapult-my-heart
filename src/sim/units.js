// Units: how they walk, what they pick a fight with, and how they swing.
//
// Every unit is on a PATH (a line of points from nav), holding a POST, or standing still.
//   job 'march'  walks a path to an enemy keep (`goal`), then attacks it. When it falls, on to the next.
//   job 'post'   walks a path to a post (or straight there if it is close), then holds it.
//   job 'free'   stands where it is. Summoned things, and everyone once the war is won.
// On the way, a unit fights what it meets: the nearest enemy within its notice range. It will
// not chase farther than its leash (u.leash, RULES.leash but for a Nutria Hutch's guards) from
// where it left its path (its anchor, ax and ay), and it goes back to its path when the fight is
// over. Nobody picks a fight with a unit that is hidden (u.hidden: a Wolf in Sheep's Clothing that
// has not yet landed a blow or been hurt), though blasts and splashes hurt it as they hurt anyone.
//
// WALLS (game.walls, see game.js) are rings round zones. Once a wall's gates are all up, a unit of
// another team that began a step outside its ring may not end the step inside: it walks round the
// ring rather than into it (moveToward), and the crowd's last word puts it back on the ring if it
// was pushed in anyway (separate). Units inside when the wall went up may walk about inside, and
// out, but not back in. Gates are not solid: everyone walks through them, and the wall's own team
// walks in and out as it likes. A melee unit outside cannot fight anything inside but a gate of
// that wall; a shooter shoots over it, at what is in range. A unit held at a ring with nothing
// else to fight (u.walled, for half a second after) goes for the nearest gate, round the ring if
// need be. A unit that flies (traits.flies) takes no notice of walls, and goes over buildings, but
// does not stop on one: one that did not walk this step is pushed off it like anyone (separate),
// or a Griffin crowded onto an enemy keep would bite it from where no defender can reach.
//
// STATUSES (u.status, seconds left of each): stun (stands still and does nothing), frog (a frog,
// for now: it does nothing either, just like a stun, wherever a stun is read), root (cannot walk),
// slow, haste, cheer (swings faster), weak (hits softer), burn (hurts now and then), fear (a Howl:
// it lets go of its fight and runs straight away from u.fearX, u.fearY, at its own speed, round
// buildings and walls; a stun or a root still holds it, and when the fear wears off it picks up its
// march or its post again, or, with neither, walks back to where it stood when the fear began:
// u.back, u.backX, u.backY), and mend (it was mended just now, for the picture). The longer one
// wins (addStatus in combat.js).
//
// DECOYS (game.decoys, the Scarecrows standing): a unit that fights goes for a finished enemy decoy
// near enough before anything else, wall rules and all, but only while it has no enemy unit in
// reach to fight: one in reach it fights, and keeps fighting. If a Scarecrow pulled units off a
// fight, an army fighting beside one would take no harm at all (see lureFor, which acquire asks).
//
// The hot loops here walk the spatial grid by hand and make no garbage. Keep it that way: 400
// units fighting should cost well under 1.5 ms a step.
import { RULES, FACTIONS } from './config.js';
import { hooks } from './specials.js';
import { emit, damage, launch, splash, kill, shotVia } from './combat.js';
import { cellSpan, buildingsAt } from './grid.js';
import { refreshUnit } from './mods.js';

const LOOK = 28;            // how far ahead on its path a unit aims
const SPAN = new Int32Array(4);
const SHUT = [];            // acquire(): the finished enemy walls the unit looking is outside of
const HELD = RULES.think * 2; // seconds a unit held at a wall remembers it (u.walled)
let SX = 0, SY = 0, SDX = 1, SDY = 0; // the last point sampled on a path, and the way the path heads there

// ------------------------------------------------------------------------------------------------
// Making units, and telling them where to go
// ------------------------------------------------------------------------------------------------

// A unit steps onto the map. opts: { party, source, life, lane, post: { x, y }, points, goal, job, leash, wild }.
// With post it holds that spot. With points it walks them (job 'march' by default, toward `goal`,
// a keep building). With neither it stands where it is.
export function spawnUnit(game, ownerId, key, x, y, opts = {}) {
  const p = game.players[ownerId];
  if (!p) return null;
  const def = FACTIONS[p.faction].units[key];
  if (!def) return null;
  const rng = game.rng;
  const maxHp = def.hp * p.mods.unitHp;
  const W = game.map.width, H = game.map.height;
  x = Math.min(W - def.radius, Math.max(def.radius, x));
  y = Math.min(H - def.radius, Math.max(def.radius, y));
  const u = {
    id: game.nextId++, owner: p.id, team: p.team, faction: p.faction, type: key,
    party: opts.party ?? null,
    x, y, radius: def.radius, facing: 1,
    hp: maxHp, maxHp,
    anim: 'idle', animT: 0, attackDur: 0.4,   // the picture: 'idle' | 'walk' | 'attack', and seconds into it
    idleT: 0,                                 // the picture: seconds since it last took a step
    target: null,
    status: { stun: 0, frog: 0, root: 0, slow: 0, haste: 0, cheer: 0, weak: 0, burn: 0, fear: 0, mend: 0 },
    fearX: x, fearY: y,                       // what a frightened unit runs from
    back: false, backX: x, backY: y,          // a frightened unit with no path or post: where it goes back to
    hidden: !!def.traits.sneaky,              // nobody picks a fight with it, for now (a Wolf in Sheep's Clothing)
    life: opts.life || 0,
    wild: !!opts.wild,                        // nobody's at all: zones take no notice of it (the Nutria Swarm's)
    source: opts.source ?? null,
    cheering: false,          // the war is won, and it is very pleased about it
    // The rest is for the rules.
    def, dead: false,
    tgt: null, sieging: false,               // the thing it is fighting; sieging: its goal keep, no leash
    vx: 0, vy: 0, moved: false,
    px: x, py: y,                            // where it stood when this step began
    cool: rng() * def.cd * 0.5,              // seconds until it may swing again
    windup: -1,                              // seconds until the blow in progress lands, or -1
    swing: false, swingT: 0,                 // busy swinging (heavier in the crowd), and for how long
    blow: null,                              // what a blow due this step lands on
    swingAt: null,                           // what the swing in progress began on
    think: rng() * RULES.think,              // seconds until it looks around again
    lane: opts.lane ?? (rng() * 2 - 1) * RULES.laneWidth,
    job: 'free', path: null, cum: null, plen: 0, pd: 0, pi: 0, resume: false, arrived: false, stuck: 0,
    post: null, atPost: false, goal: null,
    ax: x, ay: y,                            // its anchor, for the leash
    leash: opts.leash || RULES.leash,        // how far from its anchor it will chase
    calm: 99,                                // seconds since it last swung or was hit
    boost: { speed: 1, rate: 1, dmg: 1 },    // aura multipliers, reset to 1 every step
    burnBy: null, burnT: 0,
    ranged: false, range: 0, reach: RULES.meleeReach, notice: RULES.noticeMelee, minRange: 0, fights: true,
    // For the special rules (specials.js).
    auraT: 0,                                // seconds until its aura or song looks around again
    run: 0, still: 0, lastX: x, lastY: y,    // the Knight's run-up
    mendTgt: null, waiting: false,           // the Treesinger: who she mends, and whether she waits for a fight
    mark: null,                              // the Keg Runner: what he is running at
    walled: null, walledT: 0,                // the enemy wall it was held at lately, and how long ago
    flies: false,                            // over walls and buildings (refreshUnit sets it)
    aura: null,                              // the Alpha: its friends near it, looked for now and then
    pups: null, litterT: 0, born: 0,         // Mama Nutria: her pups about, seconds to the next, and how many so far
    reborn: false,                           // the Phoenix: it has come back once already
    armored: false,                          // it won armor in a dungeon, for good (dungeons.js)
  };
  refreshUnit(game, u);
  game.units.push(u);
  game.byId.set(u.id, u);
  emit(game, 'spawn', { unit: u.id, owner: u.owner, x: u.x, y: u.y });
  if (opts.post) holdAt(game, u, opts.post.x, opts.post.y);
  else if (opts.points) sendAlong(game, u, opts.points, { goal: opts.goal ?? null, job: opts.job || 'march', cum: opts.cum || null, from: opts.from || 0 });
  return u;
}

function lengths(points) {
  const cum = new Float64Array(points.length);
  for (let i = 1; i < points.length; i++) cum[i] = cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return cum;
}

// Puts a unit on a line of points. Pass `cum` if you have it (routes do). The points are never
// changed, so a route's line can be shared by everyone who walks it.
export function sendAlong(game, u, points, { cum = null, goal = null, job = 'march', from = 0 } = {}) {
  if (!points || points.length === 0) { u.path = null; return; }
  if (points.length === 1) { points = [{ x: u.x, y: u.y }, points[0]]; cum = null; }
  u.path = points;
  u.cum = cum || lengths(points);
  u.plen = u.cum[u.cum.length - 1];
  u.pd = Math.min(from, u.plen);
  u.pi = 0;
  u.job = job;
  u.goal = goal;
  u.arrived = false;
  u.stuck = 0;
  u.resume = false;
  u.cheering = false;
  u.atPost = false;
  u.ax = u.x; u.ay = u.y;
}

// Sends a unit to hold a post. It goes by road if the post is far, and straight there if it is near.
export function holdAt(game, u, x, y) {
  u.post = { x, y };
  u.goal = null;
  u.cheering = false;
  u.arrived = false;
  u.atPost = false;
  if (Math.hypot(x - u.x, y - u.y) < RULES.arrivedNear) {
    u.path = null;
    u.job = 'post';
    u.stuck = 0;
  } else {
    const way = game.nav.path(u, u.post);
    sendAlong(game, u, way.points, { job: 'post' });
  }
}

// Post number k of a plan to hold the spot (plan.x, plan.y): a loose sunflower ring, so a crowd
// does not stack. Posts stay on the map and out of buildings.
// plan.face is the way the party looks as it comes in, so mirrored seats get mirrored rings.
// The plan remembers the posts it gave out (plan.taken). A post too close to one already given
// (pushed against the map's edge or a building, or too tight for two big units) is skipped for
// the next free one round the ring. `radius` is the size of the unit that will stand there.
export function postAt(game, plan, k, radius = 12) {
  const W = game.map.width, H = game.map.height;
  const face = plan.face || 0;
  const taken = plan.taken || (plan.taken = []);
  const clear = Math.max(16, radius + 4); // from a building's edge
  let x = plan.x, y = plan.y;
  for (let tries = 0; tries < 400; tries++, k++) {
    const ang = face + k * 2.399963;
    const r = k === 0 ? 0 : RULES.postSpacing * Math.sqrt(k);
    x = Math.min(W - 30, Math.max(30, plan.x + Math.cos(ang) * r));
    y = Math.min(H - 30, Math.max(30, plan.y + Math.sin(ang) * r));
    for (const b of game.buildings) {
      if (b.dead || b.kind === 'wall') continue; // a gate is no bar
      const dx = x - b.x, dy = y - b.y, R = b.radius + clear;
      const d = Math.hypot(dx, dy);
      if (d >= R) continue;
      if (d < 0.01) x = b.x + R;
      else { x = b.x + (dx / d) * R; y = b.y + (dy / d) * R; }
    }
    // Two units of radius 12 may stand on posts 18 apart, as close as an open ring ever puts them.
    let free = true;
    for (let i = 0; i < taken.length; i++) {
      const q = taken[i];
      if (Math.hypot(q.x - x, q.y - y) < (radius + (q.r ?? 12)) * 0.75) { free = false; break; }
    }
    if (free) break;
  }
  taken.push({ x, y, r: radius });
  if (!(plan.next > k)) plan.next = k + 1;
  return { x, y };
}

// Stops whatever a unit is doing, so it can take new orders.
export function clearTarget(u) {
  u.tgt = null;
  u.target = null;
  u.sieging = false;
  u.windup = -1;
}

// Points a unit at something to fight. It closes in and swings by itself.
export function setTarget(u, t) {
  u.tgt = t;
  u.target = t.id;
  u.sieging = false;
}

// Lets go of the target, and picks its path up again where it left off.
export function dropTarget(u) {
  u.tgt = null;
  u.target = null;
  u.sieging = false;
  u.resume = true;
  return null;
}

// ------------------------------------------------------------------------------------------------
// Each step
// ------------------------------------------------------------------------------------------------

const LANDING = [];  // units whose blow is due this step
const NONE = [];     // no buildings in the way: a flier's
const READY = [];    // units with a target, that may start a swing this step

export function stepUnits(game, dt) {
  const units = game.units;
  LANDING.length = 0;
  READY.length = 0;
  // Units are stepped one at a time, so each picks a fight with, and closes on, where the others
  // stood when the step began. Else whoever is stepped second sees its foes a step nearer.
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    u.px = u.x;
    u.py = u.y;
  }
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!u.dead) stepUnit(game, u, dt);
  }
  // Everyone has moved. The blows due this step all land, even from a unit that falls to one of
  // them, and then everyone in reach starts a swing. Done one unit at a time, a fair fight would
  // go to whoever happens to be stepped first.
  for (let i = 0; i < LANDING.length; i++) {
    const u = LANDING[i];
    const t = u.blow;
    u.blow = null;
    release(game, u, t);
    u.swingAt = null;
  }
  for (let i = 0; i < READY.length; i++) {
    const u = READY[i];
    const t = u.tgt;
    if (!u.dead && t && !t.dead && u.windup < 0 && u.cool <= 0 && inReach(u, t)) startAttack(u);
  }
  LANDING.length = 0;
  READY.length = 0;
}

function stepUnit(game, u, dt) {
  const s = u.status;
  u.animT += dt;
  u.swingT += dt;
  u.calm += dt;
  u.moved = false;

  // Status effects wear off. Fire hurts, a little at a time.
  if (s.burn > 0) {
    const tick = RULES.status.burnTick;
    u.burnT += dt;
    // A little slack: steps that add up to a tick can fall a hair short in floating point, and
    // the burn's last tick would be lost as it runs out.
    while (u.burnT >= tick - 1e-9 && !u.dead) {
      u.burnT -= tick;
      const by = u.burnBy;
      const team = by !== null && game.players[by] ? game.players[by].team : -1;
      damage(game, u, RULES.status.burn * tick, { from: null, owner: by, team, kind: 'burn', via: 'burn', x: u.x, y: u.y });
    }
    if (u.dead) return;
  } else u.burnT = 0;
  if (s.stun > 0) s.stun = Math.max(0, s.stun - dt);
  if (s.frog > 0) s.frog = Math.max(0, s.frog - dt);
  if (s.root > 0) s.root = Math.max(0, s.root - dt);
  if (s.slow > 0) s.slow = Math.max(0, s.slow - dt);
  if (s.haste > 0) s.haste = Math.max(0, s.haste - dt);
  if (s.cheer > 0) s.cheer = Math.max(0, s.cheer - dt);
  if (s.weak > 0) s.weak = Math.max(0, s.weak - dt);
  if (s.burn > 0) s.burn = Math.max(0, s.burn - dt);
  if (s.fear > 0) s.fear = Math.max(0, s.fear - dt);
  if (s.mend > 0) s.mend = Math.max(0, s.mend - dt);
  if (u.walled !== null && ((u.walledT += dt) > HELD || u.walled.dead)) u.walled = null;

  // A summoned unit goes home when its time is up.
  if (u.life > 0) {
    u.life -= dt;
    if (u.life <= 0) { u.life = 0; kill(game, u, null, true); return; }
  }
  if (u.cool > 0) u.cool -= dt;

  hooks.unit(game, u, dt);
  if (u.dead) return;

  // Stunned, or a frog for now: no walking, no swinging, and no thinking.
  if (s.stun > 0 || s.frog > 0) {
    u.windup = -1;
    u.vx = 0; u.vy = 0;
    u.swing = false;
    setAnim(u, 'idle');
    return;
  }
  // Frightened: no swinging, no shooting, and no thinking. Away it runs.
  if (s.fear > 0) { flee(game, u, dt); settleAnim(u, dt); return; }
  if (hooks.act(game, u, dt)) { settleAnim(u, dt); return; }

  // A blow in progress lands halfway through the swing, once everyone has moved (stepUnits).
  if (u.windup >= 0) {
    u.windup -= dt;
    if (u.windup < 0) { u.blow = u.tgt; LANDING.push(u); }
  }

  if (u.tgt && (u.tgt.dead || u.tgt.team === u.team)) dropTarget(u);

  u.think -= dt;
  if (u.think <= 0) {
    u.think += RULES.think;
    if (u.think <= 0) u.think = RULES.think;
    think(game, u);
  }

  const speed = moveSpeed(game, u);
  if (u.tgt) {
    engage(game, u, dt, speed);
    if (u.tgt) READY.push(u);
  } else travel(game, u, dt, speed);
  settleAnim(u, dt);
}

// A step straight away from what frightened it, round buildings, and round the ring of an enemy
// wall. It lets go of its fight, and picks its path up again once the fear wears off, or goes back
// to its post. One with neither (Gerald, say, or a march at its end) remembers where it stood when
// the fear began, and goes back there (travel), or it would stand about wherever it ran to, with
// what it was busy with out of sight. Running into an enemy wall is not trying to get in: it is
// not held there (u.walled), so it does not go for a gate when the fear wears off.
function flee(game, u, dt) {
  u.windup = -1;
  if (u.tgt) dropTarget(u); else u.resume = true;
  if (!u.back && !(u.path && !u.arrived) && !(u.job === 'post' && u.post)) {
    u.back = true;
    u.backX = u.x;
    u.backY = u.y;
  }
  let dx = u.x - u.fearX, dy = u.y - u.fearY;
  let d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.01) { const a = u.id * 2.399963; dx = Math.cos(a); dy = Math.sin(a); d = 1; }
  const walled = u.walled, walledT = u.walledT;
  moveToward(game, u, u.x + (dx / d) * 60, u.y + (dy / d) * 60, moveSpeed(game, u), dt, null, Infinity);
  u.walled = walled;
  u.walledT = walledT;
}

function setAnim(u, anim) {
  if (u.anim !== anim) { u.anim = anim; u.animT = 0; }
}

// How long a unit stands still before its picture stops walking, in seconds. A crowd creeping
// up to its posts takes a step, waits a moment, and takes another; without this it twitches
// between walking and standing.
const STILL = 0.15;

// After a step: is it busy swinging, and which picture shows.
// swing is for the rules (a unit mid-swing is harder to push, see mass()). It runs from the start
// of a swing until the swing is over, whatever the picture does meanwhile.
// The picture swings until the blow lands. After that it finishes the swing only if the unit
// stands still; one that moves on walks, rather than sliding over the ground in its swing pose.
// Walking stops once it has stood still for STILL, and a walk that starts again within that
// time carries on where it was.
function settleAnim(u, dt) {
  if (u.windup >= 0 || (u.swing && u.swingT < u.attackDur)) {
    if (!u.swing) { u.swing = true; u.swingT = 0; }
  } else u.swing = false;
  u.idleT = u.moved ? 0 : u.idleT + dt;
  if (u.windup >= 0) setAnim(u, 'attack');
  else if (u.anim === 'attack' && u.animT < u.attackDur && !u.moved) { /* the swing follows through */ }
  else setAnim(u, u.moved || (u.anim === 'walk' && u.idleT < STILL) ? 'walk' : 'idle');
}

// How fast a unit walks right now: its stat, its owner's boots, auras, and status effects.
export function speedOf(game, u) {
  return moveSpeed(game, u);
}

// One step toward (x, y) at the unit's own speed, round buildings, for units the special rules
// drive themselves (see hooks.act). `ignore` is a building it means to walk up to.
export function walkToward(game, u, x, y, dt, ignore = null) {
  moveToward(game, u, x, y, moveSpeed(game, u), dt, ignore, Infinity);
}

function moveSpeed(game, u) {
  const s = u.status;
  if (s.root > 0) return 0;
  let v = u.def.speed * game.players[u.owner].mods.unitSpeed * u.boost.speed;
  if (s.slow > 0) v *= RULES.status.slow;
  if (s.haste > 0) v *= RULES.status.hasteMove;
  return v;
}

function attackRate(u) {
  const s = u.status;
  let r = u.boost.rate;
  if (s.haste > 0) r *= RULES.status.hasteAttack;
  if (s.cheer > 0) r *= RULES.status.cheerAttack;
  return r;
}

// How far it is from a unit to the near side of a thing, the way its reach is measured.
function gapTo(u, t) {
  return Math.hypot(t.x - u.x, t.y - u.y) - t.radius - (u.ranged ? 0 : u.radius);
}

function inReach(u, t) {
  const g = gapTo(u, t);
  return g <= (u.ranged ? u.range : u.reach) && !(u.minRange > 0 && g < u.minRange);
}

// Looks around: a new fight, a better one, or the keep at the end of the road.
function think(game, u) {
  if (u.job === 'march' && u.goal && u.goal.dead) redirect(game, u);
  if (!u.fights) return;
  let t = u.tgt;
  // A wall stands between it and what it was fighting (it went up, or they walked in): let go.
  if (t && game.walls.length && wallInWay(game, u, t)) t = dropTarget(u);
  // Busy with a unit it can reach: keep at it, Scarecrow or no Scarecrow.
  if (t && t.type !== undefined && inReach(u, t)) return;
  const best = acquire(game, u);
  if (best && best !== t) setTarget(u, best);
  // At the end of a march, with nothing else to fight, go for the keep.
  if (!u.tgt && u.job === 'march' && u.arrived && u.goal && !u.goal.dead) besiege(game, u, u.goal);
  // Held at a wall, with nothing else to fight: go for its nearest gate.
  if (!u.tgt && u.walled) besiege(game, u, nearestGate(game, u.walled, u.x, u.y));
}

// Lays siege to a building: no leash, till it falls. With a wall in the way, to that wall's
// nearest gate instead.
function besiege(game, u, b) {
  const w = b && game.walls.length ? wallInWay(game, u, b) : null;
  const t = w ? nearestGate(game, w, u.x, u.y) : b;
  if (!t) return;
  setTarget(u, t);
  u.sieging = true;
}

// The nearest enemy unit or building it can see, that is not past the leash. Siege that prefers
// buildings picks a building whenever it can see one. A unit picks a unit over a building, unless
// the building is a good deal nearer. An enemy decoy (a Scarecrow) within its pull beats them all,
// but an enemy unit already in reach.
function acquire(game, u) {
  const tr = u.def.traits;
  const notice = u.notice;
  const pad = u.ranged ? 0 : u.radius;
  const limit = u.leash + (u.ranged ? u.range : u.reach + u.radius) + 24;
  const lim2 = limit * limit;
  const minRange = u.minRange;
  const ax = u.ax, ay = u.ay, team = u.team;
  let best = null, bestScore = Infinity;
  // The finished enemy walls it is outside of. Nothing inside one is fair game for a melee unit
  // but that wall's gates, nor for a shooter unless it is in range already.
  const shut = shutFor(game, u);
  const reachOver = u.ranged ? u.range : -Infinity;

  // A Scarecrow near enough comes first, unless an enemy unit is in reach already (near).
  const lure = game.decoys.length ? lureFor(game, u, shut) : null;
  const reach = u.ranged ? u.range : u.reach;
  let near = false;

  if (!tr.buildingsOnly) {
    const g = game.grid, units = game.units, start = g.start, items = g.items, cols = g.cols;
    const unitPenalty = tr.prefersBuildings ? 10000 : 0;
    cellSpan(g, u.x, u.y, notice + RULES.maxUnitRadius + 24, SPAN);
    const c0 = SPAN[0], c1 = SPAN[1], r0 = SPAN[2], r1 = SPAN[3];
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        const c = cy * cols + cx;
        for (let k = start[c], end = start[c + 1]; k < end; k++) {
          const v = units[items[k]];
          if (v.team === team || v.dead || v.hidden) continue;
          const dx = v.px - u.x, dy = v.py - u.y; // where it stood when the step began (see stepUnits)
          const gap = Math.sqrt(dx * dx + dy * dy) - v.radius - pad;
          if (gap > notice) continue;
          if (minRange > 0 && gap < minRange) continue;
          const ex = v.px - ax, ey = v.py - ay;
          if (ex * ex + ey * ey > lim2) continue;
          if (shut && gap > reachOver && behind(v.px, v.py, -1, shut)) continue;
          if (gap <= reach) near = true;
          const score = gap + unitPenalty;
          if (score < bestScore) { bestScore = score; best = v; }
        }
      }
    }
  }
  if (lure && !near) return lure;

  const buildingPenalty = tr.prefersBuildings || tr.buildingsOnly ? 0 : 60;
  const bs = game.buildings;
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (b.team === team || b.dead) continue;
    const dx = b.x - u.x, dy = b.y - u.y;
    const gap = Math.sqrt(dx * dx + dy * dy) - b.radius - pad;
    if (gap > notice) continue;
    if (minRange > 0 && gap < minRange) continue;
    if (Math.hypot(b.x - ax, b.y - ay) - b.radius > limit) continue;
    if (shut && gap > reachOver && behind(b.x, b.y, b.wall, shut)) continue;
    const score = gap + buildingPenalty;
    if (score < bestScore) { bestScore = score; best = b; }
  }
  return best;
}

// Fills SHUT with the finished enemy walls unit u is outside of, and gives back how many. A flier
// is never shut out.
function shutFor(game, u) {
  const walls = game.walls;
  if (!walls.length || u.flies) return 0;
  let shut = 0;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (w.team === u.team || w.built < 1) continue;
    const dx = u.x - w.x, dy = u.y - w.y;
    if (dx * dx + dy * dy >= w.r * w.r) SHUT[shut++] = w;
  }
  return shut;
}

// The enemy decoy (a Scarecrow) that pulls unit u, or null: the nearest finished, unwrapped one
// within its pull that u may fight, past no wall in SHUT (the first `shut` of them, see shutFor).
// acquire() lets it pull only a unit with no enemy unit in reach.
function lureFor(game, u, shut) {
  const decoys = game.decoys;
  const pad = u.ranged ? 0 : u.radius;
  const limit = u.leash + (u.ranged ? u.range : u.reach + u.radius) + 24;
  const minRange = u.minRange, reachOver = u.ranged ? u.range : -Infinity;
  let lure = null, lureGap = Infinity;
  for (let i = 0; i < decoys.length; i++) {
    const b = decoys[i];
    if (b.team === u.team || b.dead || b.built < 1 || b.wrapT > 0) continue;
    const dx = b.x - u.x, dy = b.y - u.y;
    const edge = Math.sqrt(dx * dx + dy * dy) - b.radius;
    if (edge > b.def.traits.decoy) continue;
    const gap = edge - pad;
    if (minRange > 0 && gap < minRange) continue;
    if (Math.hypot(b.x - u.ax, b.y - u.ay) - b.radius > limit) continue;
    if (shut && gap > reachOver && behind(b.x, b.y, b.wall, shut)) continue;
    if (gap < lureGap) { lureGap = gap; lure = b; }
  }
  return lure;
}

// True if (x, y) is inside one of the first n walls in SHUT, other than the wall `except`.
function behind(x, y, except, n) {
  for (let i = 0; i < n; i++) {
    const w = SHUT[i];
    if (w.id === except) continue;
    const dx = x - w.x, dy = y - w.y;
    if (dx * dx + dy * dy < w.r * w.r) return true;
  }
  return false;
}

// Its goal keep has fallen: on to the nearest enemy keep still standing. With none, it cheers.
// Nearest to the keep that fell, not to the unit, so a party spread round it goes on together.
function redirect(game, u) {
  const from = u.goal || u;
  let best = null, bestD = Infinity;
  for (const p of game.players) {
    if (!p.alive || p.team === u.team || p.keep === null) continue;
    const k = game.byId.get(p.keep);
    if (!k || k.dead) continue;
    const d = Math.hypot(k.x - from.x, k.y - from.y);
    if (d < bestD) { bestD = d; best = k; }
  }
  if (!best) {
    u.goal = null;
    u.job = 'free';
    u.path = null;
    u.arrived = false;
    u.cheering = true;
    u.ax = u.x; u.ay = u.y;
    return;
  }
  const node = game.nav.nodes.get(game.map.slots[best.slot].node);
  const way = game.nav.path(u, node);
  sendAlong(game, u, way.points, { goal: best, job: 'march' });
}

// It has a target: get in reach and swing.
function engage(game, u, dt, speed) {
  const t = u.tgt;
  // A unit closes on where its target stood when the step began (see stepUnits).
  const tx = t.type !== undefined ? t.px : t.x, ty = t.type !== undefined ? t.py : t.y;
  const dx = tx - u.x, dy = ty - u.y;
  const cd = Math.sqrt(dx * dx + dy * dy);
  const gap = cd - t.radius - (u.ranged ? 0 : u.radius);
  const reach = u.ranged ? u.range : u.reach;
  if (dx > 1) u.facing = 1; else if (dx < -1) u.facing = -1;

  // Too close to hit (a catapult with a unit in its face): back off.
  if (u.minRange > 0 && gap < u.minRange) {
    if (speed <= 0 || cd < 0.01 || u.windup >= 0) { u.vx = 0; u.vy = 0; return; }
    const lx = u.x - u.ax, ly = u.y - u.ay;
    if (!u.sieging && lx * lx + ly * ly > u.leash * u.leash) { dropTarget(u); travel(game, u, dt, speed); return; }
    moveToward(game, u, u.x - (dx / cd) * 60, u.y - (dy / cd) * 60, speed, dt, null, Infinity);
    if (dx > 1) u.facing = 1; else if (dx < -1) u.facing = -1;
    return;
  }

  // In reach: stand and swing. The swing starts once everyone has moved (stepUnits).
  if (gap <= reach) {
    u.vx = 0; u.vy = 0;
    return;
  }
  if (u.windup >= 0) { u.vx = 0; u.vy = 0; return; } // finish the swing first

  // Out of reach: close in, but not past the leash.
  if (!u.sieging) {
    const lx = u.x - u.ax, ly = u.y - u.ay;
    if (lx * lx + ly * ly > u.leash * u.leash) { dropTarget(u); travel(game, u, dt, speed); return; }
  }
  // A melee unit closes a little past the edge of its reach, and farther on a target walking
  // away, so it is still in reach when that target has taken its own step.
  let want;
  if (u.ranged) want = gap - (reach - 8);
  else {
    const away = t.type !== undefined && cd > 0.01 ? (t.vx * dx + t.vy * dy) / cd : 0;
    want = gap - reach + 1 + (away > 0 ? away * dt : 0);
  }
  moveToward(game, u, tx, ty, speed, dt, t, want);
  if (dx > 1) u.facing = 1; else if (dx < -1) u.facing = -1;
}

function startAttack(u) {
  const cd = u.def.cd / attackRate(u);
  u.cool += cd; // keep the part of a step it went past, or every swing waits a little extra
  u.swingAt = u.tgt;
  u.attackDur = Math.min(0.8, Math.max(0.25, cd * 0.6));
  u.windup = u.attackDur * 0.5;
  u.swing = true;
  u.swingT = 0;
  u.anim = 'attack';
  u.animT = 0;
  u.calm = 0;
}

// The blow lands on t, or the shot leaves for it.
function release(game, u, t) {
  if (!t || t.dead) return;
  const def = u.def;
  const gap = gapTo(u, t);
  if (u.ranged) {
    if (gap > u.range + 30) return; // it got away
    const siege = def.tags.includes('siege');
    const sp = def.traits.splash || 0;
    launch(game, {
      kind: def.projectile, from: u, owner: u.owner, team: u.team, x: u.x, y: u.y, z0: 18, target: t,
      dmg: def.dmg, splash: sp, homing: sp === 0, boom: sp ? def.traits.boom || 'rock' : null,
      via: shotVia(def, def.projectile, siege), arc: siege ? 0.45 : undefined,
    });
    emit(game, 'attack', { unit: u.id, owner: u.owner, kind: def.projectile, x: u.x, y: u.y });
    return;
  }
  emit(game, 'attack', { unit: u.id, owner: u.owner, kind: 'melee', x: u.x, y: u.y });
  // The swing began in reach. It lands unless the target got farther off than it could walk
  // while the arm came down. A swing that turned on someone new mid-swing (its first target fell
  // or walked off) began nowhere near them, so they get no such room.
  const walk = t === u.swingAt && t.type !== undefined ? moveSpeed(game, t) * u.attackDur * 0.5 : 0;
  if (gap > u.reach + 10 + walk) return; // a swing at thin air
  const hit = { from: u, owner: u.owner, team: u.team, kind: 'melee', via: 'melee', x: t.x, y: t.y };
  damage(game, t, def.dmg, hit);
  if (def.traits.splash) splash(game, t.x, t.y, def.traits.splash, def.dmg, hit, t);
}

// No target: walk the path, go back to the post, go back to where a fright found it, or stand.
function travel(game, u, dt, speed) {
  if (u.path && !u.arrived) { u.back = false; followPath(game, u, dt, speed); return; }
  if (u.back && !(u.job === 'post' && u.post)) {
    const dx = u.backX - u.x, dy = u.backY - u.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > Math.max(14, u.radius + 2)) {
      moveToward(game, u, u.backX, u.backY, speed, dt, null, d);
      return;
    }
  }
  u.back = false;
  if (u.job === 'post' && u.post) {
    u.ax = u.post.x; u.ay = u.post.y;
    const dx = u.post.x - u.x, dy = u.post.y - u.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    // A big unit's neighbours, or a wall, can keep it off its post for good. Once it has stood
    // within its own width of the post for a second, near enough is good enough, and it stops
    // walking on the spot.
    const close = Math.max(14, u.radius + 2);
    if (d < close) u.stuck += dt; else u.stuck = 0;
    if (d > (u.atPost ? close : 3) && !(d < close && u.stuck > 1)) {
      u.atPost = false;
      moveToward(game, u, u.post.x, u.post.y, speed, dt, null, d);
    } else {
      u.atPost = true;
      u.vx = 0; u.vy = 0;
    }
    return;
  }
  u.vx = 0; u.vy = 0;
}

// The point a distance d along the unit's path, into SX, SY, and its heading into SDX, SDY.
// i is where to start looking. Gives back the segment it found.
function sample(u, d, i) {
  const pts = u.path, cum = u.cum, last = pts.length - 1;
  if (i > last - 1) i = last - 1;
  if (i < 0) i = 0;
  while (i > 0 && cum[i] > d) i--;
  while (i < last - 1 && cum[i + 1] < d) i++;
  const a = pts[i], b = pts[i + 1];
  const seg = cum[i + 1] - cum[i];
  let t = seg > 0 ? (d - cum[i]) / seg : 0;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  SX = a.x + (b.x - a.x) * t;
  SY = a.y + (b.y - a.y) * t;
  if (seg > 0) { SDX = (b.x - a.x) / seg; SDY = (b.y - a.y) / seg; }
  return i;
}

// Back from a fight: pick the path up again at the nearest point, not far behind where it left.
function rejoin(u) {
  const pts = u.path, cum = u.cum, last = pts.length - 1;
  let i = Math.min(u.pi, last - 1);
  while (i > 0 && cum[i] > u.pd - 60) i--;
  let best = Infinity, bestD = u.pd;
  const stop = u.pd + RULES.leash + 80;
  for (; i < last && cum[i] <= stop; i++) {
    const a = pts[i], b = pts[i + 1];
    const vx = b.x - a.x, vy = b.y - a.y;
    const len2 = vx * vx + vy * vy;
    let t = len2 > 0 ? ((u.x - a.x) * vx + (u.y - a.y) * vy) / len2 : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    const px = a.x + vx * t - u.x, py = a.y + vy * t - u.y;
    const dd = px * px + py * py;
    if (dd < best) { best = dd; bestD = cum[i] + Math.sqrt(len2) * t; }
  }
  u.pd = bestD;
  u.pi = Math.max(0, i - 1);
}

// The point a unit aims at, a distance d along its path, in its own lane. Into SX and SY.
function carrot(u, d) {
  u.pi = sample(u, d, u.pi);
  let lane = u.lane;
  if (u.job === 'post') {
    const k = (u.plen - d) / 60; // drift to the middle near the end, so it arrives right on its post
    if (k < 1) lane *= k > 0 ? k : 0;
  }
  SX -= SDY * lane;
  SY += SDX * lane;
}

// True if a unit cannot stand at (x, y) because a building is there. A gate is no bar.
function inBuilding(game, u, x, y) {
  const list = buildingsAt(game.bgrid, x, y);
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.dead || b.kind === 'wall') continue;
    const dx = x - b.x, dy = y - b.y, R = b.radius + u.radius;
    if (dx * dx + dy * dy < R * R) return true;
  }
  return false;
}

// Walks along its path, keeping to its own place across the road.
function followPath(game, u, dt, speed) {
  if (u.resume) { rejoin(u); u.resume = false; }
  const plen = u.plen;
  let d = u.pd + LOOK < plen ? u.pd + LOOK : plen;
  carrot(u, d);
  // A path can run through a building: the straight step from where a unit stands to the road
  // can cross its own keep. It could never reach a point in there, so it aims past the building
  // and walks round.
  if (d < plen && !u.flies && inBuilding(game, u, SX, SY)) {
    do { d = Math.min(plen, d + 8); carrot(u, d); } while (d < plen && inBuilding(game, u, SX, SY));
    if (u.pd < d - LOOK) u.pd = d - LOOK;
  }
  const cx = SX, cy = SY;
  const gx = cx - u.x, gy = cy - u.y;
  const gap = Math.sqrt(gx * gx + gy * gy);
  if (gap < LOOK + 10) u.pd = Math.min(plen, u.pd + speed * dt);
  if (u.pd >= plen) {
    u.stuck += dt;
    if (gap < 14 || u.stuck > 3) { arrive(game, u); return; }
  }
  moveToward(game, u, cx, cy, speed, dt, null, Infinity);
  u.ax = u.x; u.ay = u.y;
}

function arrive(game, u) {
  u.vx = 0; u.vy = 0;
  if (u.job === 'post') {
    u.path = null; // the last bit to the post is done in travel()
    return;
  }
  u.arrived = true;
  u.ax = u.x; u.ay = u.y;
  if (u.goal && !u.goal.dead) {
    if (u.fights && !u.tgt) besiege(game, u, u.goal);
  } else if (u.job === 'march') redirect(game, u);
}

// One step toward (tx, ty), steering round buildings in the way (but not round `ignore`, which
// it means to hit, nor round gates, which are no bar), and round the ring of an enemy wall rather
// than into it. It goes no farther than maxStep.
function moveToward(game, u, tx, ty, speed, dt, ignore, maxStep) {
  const dx = tx - u.x, dy = ty - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  let step = speed * dt;
  if (step > d) step = d;
  if (step > maxStep) step = maxStep;
  if (d < 0.01 || step <= 0.001) { u.vx = 0; u.vy = 0; return; }
  let vx = dx / d, vy = dy / d;
  const list = u.flies ? NONE : buildingsAt(game.bgrid, u.x, u.y);
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (b.dead || b === ignore || b.kind === 'wall') continue;
    const bx = b.x - u.x, by = b.y - u.y;
    const R = b.radius + u.radius + 4;
    const bd = Math.sqrt(bx * bx + by * by);
    if (bd > R + 30 || bd < 0.01) continue;
    if (vx * bx + vy * by <= 0) continue;    // it is behind us
    const cross = vx * by - vy * bx;         // how far to one side of our line it is
    if (cross > R || cross < -R) continue;   // we will pass it by
    if (d < bd - R) continue;                // we stop before we get there
    const side = cross < 0 ? 1 : cross > 0 ? -1 : (u.id & 1 ? 1 : -1);
    const ux = (-by / bd) * side, uy = (bx / bd) * side;
    const w = Math.min(1, (R + 30 - bd) / 30);
    vx = vx * (1 - w) + ux * w;
    vy = vy * (1 - w) + uy * w;
    const n = Math.sqrt(vx * vx + vy * vy) || 1;
    vx /= n; vy /= n;
  }
  const walls = game.walls;
  if (walls.length && !u.flies) {
    const nx = u.x + vx * step, ny = u.y + vy * step;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (w.team === u.team || w.built < 1) continue;
      const ox = u.x - w.x, oy = u.y - w.y, R2 = w.r * w.r;
      const o2 = ox * ox + oy * oy;
      if (o2 < R2) continue;                       // inside it: free to walk about, and out
      const ex = nx - w.x, ey = ny - w.y;
      if (ex * ex + ey * ey >= R2) continue;       // this step stays outside
      // Round the ring instead, toward the side the place it wants is on.
      const gx = tx - w.x, gy = ty - w.y;
      const cross = ox * gy - oy * gx;
      const side = cross > 0 ? 1 : cross < 0 ? -1 : (u.id & 1 ? 1 : -1);
      const od = Math.sqrt(o2);
      vx = (-oy / od) * side; vy = (ox / od) * side;
      // It wanted in (a gate sits on the ring, so a gate counts): it is held at this wall.
      const R1 = w.r + 1;
      if (gx * gx + gy * gy < R1 * R1) { u.walled = w; u.walledT = 0; }
      break;
    }
  }
  u.x += vx * step;
  u.y += vy * step;
  u.vx = (vx * step) / dt;
  u.vy = (vy * step) / dt;
  u.moved = true;
  if (vx > 0.05) u.facing = 1; else if (vx < -0.05) u.facing = -1;
}

// ------------------------------------------------------------------------------------------------
// The crowd: units push apart gently, buildings are solid, the map has edges, and nobody steps
// into an enemy wall from outside. Gates are not solid. Fliers go over buildings and walls, but a
// flier that did not walk this step (it is fighting, or holding its post) is pushed off a building.
// ------------------------------------------------------------------------------------------------

export function separate(game, dt) {
  const units = game.units, g = game.grid;
  const start = g.start, items = g.items, cols = g.cols, n = g.size;
  const k = Math.min(0.5, dt * 10);
  const reachOut = RULES.maxUnitRadius + 6;
  for (let i = 0; i < n; i++) {
    const u = units[i];
    if (u.dead) continue;
    cellSpan(g, u.x, u.y, u.radius + reachOut, SPAN);
    const c0 = SPAN[0], c1 = SPAN[1], r0 = SPAN[2], r1 = SPAN[3];
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        const c = cy * cols + cx;
        for (let q = start[c], end = start[c + 1]; q < end; q++) {
          const j = items[q];
          if (j <= i) continue;
          const v = units[j];
          if (v.dead) continue;
          const dx = v.x - u.x, dy = v.y - u.y;
          const min = u.radius + v.radius;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min) continue;
          let d = Math.sqrt(d2), nx, ny;
          if (d < 0.01) {
            const a = ((u.id * 7 + v.id * 13) % 360) * (Math.PI / 180);
            nx = Math.cos(a); ny = Math.sin(a); d = 0;
          } else { nx = dx / d; ny = dy / d; }
          const push = (min - d) * k;
          const mu = mass(u), mv = mass(v);
          const wu = mv / (mu + mv), wv = mu / (mu + mv);
          u.x -= nx * push * wu; u.y -= ny * push * wu;
          v.x += nx * push * wv; v.y += ny * push * wv;
        }
      }
    }
  }
  const W = game.map.width, H = game.map.height;
  const walls = game.walls, nw = walls.length;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.dead) continue;
    const list = u.flies && u.moved ? NONE : buildingsAt(game.bgrid, u.x, u.y);
    for (let j = 0; j < list.length; j++) {
      const b = list[j];
      if (b.dead || b.kind === 'wall') continue;
      const dx = u.x - b.x, dy = u.y - b.y, R = b.radius + u.radius;
      const d2 = dx * dx + dy * dy;
      if (d2 >= R * R) continue;
      const d = Math.sqrt(d2);
      if (d < 0.01) { u.x = b.x + R; continue; }
      u.x = b.x + (dx / d) * R;
      u.y = b.y + (dy / d) * R;
    }
    const r = u.radius;
    if (u.x < r) u.x = r; else if (u.x > W - r) u.x = W - r;
    if (u.y < r) u.y = r; else if (u.y > H - r) u.y = H - r;
    // Last of all, so no push and no edge can put it in: out of any enemy wall it stepped into.
    if (nw && !u.flies) {
      for (let j = 0; j < nw; j++) {
        const w = walls[j];
        if (w.team === u.team || w.built < 1) continue;
        const dx = u.x - w.x, dy = u.y - w.y, R2 = w.r * w.r;
        if (dx * dx + dy * dy >= R2) continue;
        const ox = u.px - w.x, oy = u.py - w.y;
        if (ox * ox + oy * oy < R2) continue;      // it was inside when the step began: it may stay
        stepOut(game, u, w);
        break;
      }
    }
  }
}

// A unit stepped into an enemy wall from outside: back out onto the ring, where it would have
// stopped. If that is off the map or inside another wall it may not be in, back where it stood
// when the step began, which was fine.
function stepOut(game, u, w) {
  let dx = u.x - w.x, dy = u.y - w.y, d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.01) { dx = u.px - w.x; dy = u.py - w.y; d = Math.sqrt(dx * dx + dy * dy) || 1; }
  const k = (w.r + 0.01) / d;
  u.x = w.x + dx * k;
  u.y = w.y + dy * k;
  const r = u.radius, W = game.map.width, H = game.map.height;
  if (u.x < r || u.x > W - r || u.y < r || u.y > H - r || wallBreaks(game, u)) { u.x = u.px; u.y = u.py; }
}

// True if a unit stands inside an enemy wall it was outside of when the step began.
function wallBreaks(game, u) {
  const walls = game.walls;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (w.team === u.team || w.built < 1) continue;
    const dx = u.x - w.x, dy = u.y - w.y, ox = u.px - w.x, oy = u.py - w.y, R2 = w.r * w.r;
    if (dx * dx + dy * dy < R2 && ox * ox + oy * oy >= R2) return true;
  }
  return false;
}

// ------------------------------------------------------------------------------------------------
// Walls: what the special rules need to know about them
// ------------------------------------------------------------------------------------------------

// The finished wall of a team other than `team` whose ring has (x, y) inside, or null.
export function wallAt(game, team, x, y) {
  const walls = game.walls;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (w.team === team || w.built < 1) continue;
    const dx = x - w.x, dy = y - w.y;
    if (dx * dx + dy * dy < w.r * w.r) return w;
  }
  return null;
}

// The finished enemy wall that keeps unit u from fighting t, or null: u is outside its ring and t
// inside, and t is not one of its gates. A melee unit cannot reach over a wall. A shooter shoots
// over it at what is in range, but cannot walk up to what is not. A flier takes no notice.
export function wallInWay(game, u, t) {
  const walls = game.walls;
  if (!walls.length || u.flies) return null;
  if (u.ranged && gapTo(u, t) <= u.range) return null;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (w.team === u.team || w.built < 1 || t.wall === w.id) continue;
    const R2 = w.r * w.r;
    const ux = u.x - w.x, uy = u.y - w.y;
    if (ux * ux + uy * uy < R2) continue;
    const tx = t.x - w.x, ty = t.y - w.y;
    if (tx * tx + ty * ty < R2) return w;
  }
  return null;
}

// The standing gate of wall w nearest to (x, y), or null.
export function nearestGate(game, w, x, y) {
  if (!w || w.dead) return null;
  let best = null, bestD = Infinity;
  for (const id of w.gates) {
    const b = game.byId.get(id);
    if (!b || b.dead) continue;
    const d = Math.hypot(b.x - x, b.y - y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

// Where a unit of `team`, made by something standing at (fx, fy), steps onto the map if it would
// step out at (x, y): pushed out of any finished enemy wall its maker is outside of, onto the
// ring. A maker always stands somewhere fair, so failing that, it steps out where its maker stands.
export function placeOutside(game, team, fx, fy, x, y) {
  const walls = game.walls;
  let moved = false;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (w.team === team || w.built < 1) continue;
    const dx = x - w.x, dy = y - w.y, d = Math.sqrt(dx * dx + dy * dy), R = w.r;
    if (d >= R || Math.hypot(fx - w.x, fy - w.y) < R) continue;
    if (d < 0.01) return { x: fx, y: fy };
    x = w.x + (dx / d) * (R + 1);
    y = w.y + (dy / d) * (R + 1);
    moved = true;
  }
  if (!moved) return { x, y };
  const m = RULES.maxUnitRadius, W = game.map.width, H = game.map.height;
  if (x < m || y < m || x > W - m || y > H - m) return { x: fx, y: fy };
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (w.team === team || w.built < 1) continue;
    if (Math.hypot(x - w.x, y - w.y) < w.r && Math.hypot(fx - w.x, fy - w.y) >= w.r) return { x: fx, y: fy };
  }
  return { x, y };
}

// Heavier units, and units busy swinging or holding a post, are harder to push.
function mass(u) {
  const m = u.radius * u.radius;
  return u.windup >= 0 || u.swing || u.atPost ? m * 3 : m;
}
