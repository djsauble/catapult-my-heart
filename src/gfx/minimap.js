// The little map in the corner: the whole map at a glance, with zones tinted by owner (a walled zone
// gets a second ring, where its wall stands), dungeon doors (gold while open, pulsing in the color
// of whoever is in there while busy, grey while shut), buildings as squares (a wall's gates as small
// ones), units as dots, Mom on the wing (a line of fire the way she came, and a dot where she is),
// trouble blinking, and a frame for every window looking at it. In fog (game.fog) a light veil lies
// over the ground, under the dots. For the view's own player it also shows the road being picked,
// the roads its parties are marching, and its war parties as bigger dots in the party colors. A Wolf
// in Sheep's Clothing nobody has noticed yet (u.hidden) is a dot only on its own side's map: to
// everyone else, and on the big map, it is just a sheep.
//
//   import { createMinimap, fogLevel, FOG } from './gfx/minimap.js';
//   const minimap = createMinimap(terrain);                  // terrain: the renderer's
//   minimap.draw(ctx, rect, game, view, { views, time, big })   // rect in CSS px. view may be null or a spectator.
//   minimap.toWorld(rect, sx, sy)                             // the world point under (sx, sy), or null
//   minimap.toMini(rect, x, y)                                // and the other way round
//   fogLevel(game)                                            // how thick the fog is, 0 to 1 (the renderer's too)
//
// big: true draws keeps as little pictures and units a bit larger. The renderer's overview uses it.
// The ground comes from terrain.thumbnail() with no walls (the walls standing now are drawn here),
// made at the screen's real pixel size and remade only when the rect changes size. Nothing here
// touches the page until draw() is called.

import { drawIcon } from './sprites.js';
import { PLAYER_COLORS, PARTIES, RULES } from '../sim/config.js';

// Fog's color, and how long it takes to roll in and to lift.
export const FOG = '#eef0ee';
const FOG_FADE = 1;

// How thick the fog is: 0 with none, 1 once it has rolled in, and back to 0 as it lifts. It comes
// and goes over FOG_FADE seconds at each end of RULES.effects.fog.duration.
export function fogLevel(game) {
  const left = game && typeof game.fog === 'number' && game.fog > 0 ? game.fog : 0;
  if (!left) return 0;
  const D = RULES.effects && RULES.effects.fog ? RULES.effects.fog.duration : left;
  return Math.max(0, Math.min(1, left / FOG_FADE, (D - left) / FOG_FADE));
}

const OUTLINE = '#2b2420';
const OFF_WHITE = '#faf9f6';
const TAU = Math.PI * 2;
const NEUTRAL = { main: '#a39b90', dark: '#6f685f', light: '#d8d2c8' };
const colorAt = (i) => (Number.isInteger(i) && i >= 0 ? PLAYER_COLORS[i % PLAYER_COLORS.length] : NEUTRAL);
const finite = (n) => typeof n === 'number' && Number.isFinite(n);
// Seconds, for blinking and for not remaking the ground too often, when the caller gives no time.
const clock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) / 1000;

export function createMinimap(terrain) {
  const map = terrain && terrain.map ? terrain.map : null;
  const W = map && map.width > 0 ? map.width : 1, H = map && map.height > 0 ? map.height : 1;
  const edge = terrain && terrain.theme && terrain.theme.edge ? terrain.theme.edge : '#343231';
  // Ground pictures by size. The HUD's little maps and the big overview share this minimap, so
  // each size keeps its own picture rather than taking turns with one.
  const thumbs = new Map();   // 'w x h' -> canvas, the most recently used last
  let made = [];              // when the last few were made, in seconds

  // Where the map sits inside a rect: scale, and the top-left corner.
  function fit(rect) {
    const s = Math.min(rect.w / W, rect.h / H);
    return { s, x: rect.x + (rect.w - W * s) / 2, y: rect.y + (rect.h - H * s) / 2 };
  }

  function ground(pw, ph, now) {
    const key = `${pw}x${ph}`;
    const had = thumbs.get(key);
    if (had) { thumbs.delete(key); thumbs.set(key, had); return had; }
    if (!terrain || !terrain.thumbnail) return null;
    // A rect that keeps changing size (a window being dragged) makes at most four a second, and
    // borrows the newest picture in between.
    made = made.filter((t) => now - t < 1 && t <= now);
    if (made.length >= 4 && thumbs.size) return [...thumbs.values()].pop();
    let c = null;
    try { c = terrain.thumbnail(pw, ph, { walls: false }); } catch { c = null; }
    if (!c) return thumbs.size ? [...thumbs.values()].pop() : null;
    made.push(now);
    thumbs.set(key, c);
    while (thumbs.size > 6) thumbs.delete(thumbs.keys().next().value);
    return c;
  }

  function draw(ctx, rect, game, view, { views = null, time = null, big = false } = {}) {
    if (!ctx || !rect || !(rect.w > 2 && rect.h > 2)) return;
    const real = clock();
    if (!finite(time)) time = real;
    const m = ctx.getTransform ? ctx.getTransform() : { a: 1 };
    const pr = Math.abs(m.a) || 1;
    const f = fit(rect);
    const s = f.s;
    const X = (x) => f.x + x * s, Y = (y) => f.y + y * s;

    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
    ctx.fillStyle = edge;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    const img = ground(Math.max(8, Math.round(rect.w * pr)), Math.max(8, Math.round(rect.h * pr)), real);
    if (img) ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h);

    if (game) {
      // Zones, tinted by owner, with capture progress.
      ctx.lineCap = 'round';
      for (const z of game.zones || []) {
        if (!finite(z.x) || !finite(z.r)) continue;
        const r = Math.max(3, z.r * s);
        const owned = z.owner !== null && z.owner !== undefined;
        const c = owned ? colorAt(colorIndexOf(game, z.owner)) : null;
        ctx.beginPath(); ctx.arc(X(z.x), Y(z.y), r, 0, TAU);
        if (owned) {
          ctx.globalAlpha = 0.28; ctx.fillStyle = c.main; ctx.fill();
          ctx.globalAlpha = 1; ctx.lineWidth = big ? 3 : 2; ctx.strokeStyle = c.main; ctx.stroke();
        } else {
          ctx.globalAlpha = 0.75; ctx.lineWidth = big ? 2 : 1.5; ctx.strokeStyle = OFF_WHITE; ctx.stroke();
        }
        // A wall: a second ring outside the first, in the wall owner's color. Faint while it goes up.
        if (z.wall !== null && z.wall !== undefined) {
          const w = game.wallById ? game.wallById(z.wall) : null;
          const wr = Math.max(r + 2.5, (w && finite(w.r) ? w.r : z.r + RULES.wall.pad) * s);
          const wc = colorAt(colorIndexOf(game, w ? w.owner : z.owner));
          ctx.globalAlpha = w && w.built < 1 ? 0.5 : 1;
          ctx.beginPath(); ctx.arc(X(z.x), Y(z.y), wr, 0, TAU);
          ctx.lineWidth = big ? 5 : 3.4; ctx.strokeStyle = OUTLINE; ctx.stroke();
          ctx.lineWidth = big ? 3 : 2; ctx.strokeStyle = wc.main; ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const cap = z.capture;
        if (cap && cap.by !== null && cap.by !== undefined && cap.progress > 0) {
          ctx.globalAlpha = 1;
          ctx.lineWidth = big ? 5 : 3.5;
          ctx.strokeStyle = colorAt(colorIndexOf(game, cap.by)).main;
          ctx.beginPath(); ctx.arc(X(z.x), Y(z.y), r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, cap.progress)); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;

      // Fog: a light veil over the ground. The dots go on top.
      const fog = fogLevel(game);
      if (fog > 0) {
        ctx.globalAlpha = 0.32 * fog;
        ctx.fillStyle = FOG;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.globalAlpha = 1;
      }

      // Dungeon doors, as little arches: gold while open, pulsing in the owner's color while busy,
      // grey while shut.
      for (const d of game.dungeons || []) {
        if (!d || !finite(d.x) || !finite(d.y)) continue;
        const x = X(d.x), y = Y(d.y), w = big ? 6.5 : 4.4, h = w * 1.5;
        let fill = '#f2c230';
        if (d.state === 'busy') {
          const c = colorAt(colorIndexOf(game, d.owner));
          const ph = (time * 1.6 + d.index * 0.37) % 1;
          ctx.globalAlpha = 1 - ph;
          ctx.lineWidth = 2; ctx.strokeStyle = c.main;
          ctx.beginPath(); ctx.arc(x, y - h * 0.4, w + ph * (big ? 14 : 9), 0, TAU); ctx.stroke();
          ctx.globalAlpha = 1;
          fill = c.main;
        } else if (d.state === 'shut') fill = '#9a948c';
        ctx.beginPath();
        ctx.moveTo(x - w, y + h * 0.35); ctx.lineTo(x - w, y - h * 0.4); ctx.arc(x, y - h * 0.4, w, Math.PI, 0); ctx.lineTo(x + w, y + h * 0.35); ctx.closePath();
        ctx.fillStyle = fill; ctx.fill();
        ctx.lineWidth = big ? 2 : 1.5; ctx.strokeStyle = OUTLINE; ctx.stroke();
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(x - w * 0.35, y - h * 0.3, w * 0.7, h * 0.65);
      }

      // The road being picked, when this view's route picker is open: the minimap is the only
      // place a whole road can be seen at once.
      const me = view && Number.isInteger(view.player) && game.players && game.players[view.player] ? view.player : null;
      if (me !== null && view.picker) drawPicker(ctx, view.picker, game, me, X, Y, s);
      // Marching parties' roads, faint, in the party's color.
      if (me !== null) drawTrails(ctx, game, me, view, X, Y);

      // Units, as dots, one color at a time. This view's own war parties come last, bigger, in the
      // party's color (B red, Y gold, X blue) with a dark edge, so a child can find them.
      const dot = big ? Math.max(3, 34 * s) : Math.max(2.2, 30 * s);
      const units = game.units || [];
      const myTeam = me !== null ? game.players[me].team : null;
      for (let pi = 0; pi < (game.players || []).length; pi++) {
        ctx.fillStyle = colorAt(colorIndexOf(game, pi)).main;
        for (const u of units) {
          if (u.owner !== pi || u.dead || !finite(u.x)) continue;
          if (pi === me && Number.isInteger(u.party)) continue;
          if (u.hidden && u.team !== myTeam) continue;
          ctx.fillRect(X(u.x) - dot / 2, Y(u.y) - dot / 2, dot, dot);
        }
      }

      // Buildings, as squares with a dark edge. Keeps are bigger, and in the big map, pictures.
      for (const b of game.buildings || []) {
        if (!b || b.dead || !finite(b.x)) continue;
        const c = colorAt(colorIndexOf(game, b.owner));
        const keep = b.kind === 'keep';
        if (keep && big) {
          const size = Math.max(20, Math.min(56, 240 * s));
          ctx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(43,36,32,0.35)';
          ctx.beginPath(); ctx.ellipse(X(b.x), Y(b.y) + size * 0.32, size * 0.5, size * 0.16, 0, 0, TAU); ctx.fill();
          try { drawIcon(ctx, b.faction, 'keep', colorIndexOf(game, b.owner), X(b.x), Y(b.y), size); } catch { /* a square will do */ }
          const hpF = b.maxHp > 0 ? Math.max(0, Math.min(1, b.hp / b.maxHp)) : 0;
          const bw = size * 0.9, bx = X(b.x) - bw / 2, by = Y(b.y) + size * 0.5 + 2;
          ctx.fillStyle = OUTLINE; ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
          ctx.fillStyle = c.main; ctx.fillRect(bx, by, bw * hpF, 4);
          continue;
        }
        const sz = keep ? Math.max(7, 150 * s) : b.kind === 'wall' ? Math.max(3, 44 * s) : Math.max(4, 70 * s);
        ctx.globalAlpha = b.built < 1 ? 0.6 : 1;
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(X(b.x) - sz / 2 - 1, Y(b.y) - sz / 2 - 1, sz + 2, sz + 2);
        ctx.fillStyle = c.main;
        ctx.fillRect(X(b.x) - sz / 2, Y(b.y) - sz / 2, sz, sz);
        if (keep) { ctx.fillStyle = c.light; ctx.fillRect(X(b.x) - sz / 4, Y(b.y) - sz / 4, sz / 2, sz / 2); }
      }
      ctx.globalAlpha = 1;

      // Mom on the wing ('dragon' areas): the way she has come, in fire, and a dot where she is.
      for (const a of game.areas || []) {
        if (!a || a.kind !== 'dragon' || a.cancelled || !finite(a.fromX) || !finite(a.fromY) || !finite(a.x) || !finite(a.y)) continue;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(X(a.fromX), Y(a.fromY)); ctx.lineTo(X(a.x), Y(a.y));
        ctx.lineWidth = big ? 6 : 4; ctx.strokeStyle = OUTLINE; ctx.stroke();
        ctx.lineWidth = big ? 3.5 : 2.2; ctx.strokeStyle = '#ff8a2a'; ctx.stroke();
        ctx.beginPath(); ctx.arc(X(a.x), Y(a.y), big ? 6 : 4.5, 0, TAU);
        ctx.fillStyle = '#c9a9f0'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = OUTLINE; ctx.stroke();
      }

      // This view's own war parties, over everything, so they never hide under their own keep.
      if (me !== null) {
        const pd = Math.max(4, dot * 1.9);
        for (let party = 0; party < PARTIES.length; party++) {
          for (const pass of [0, 1]) {
            ctx.fillStyle = pass ? PARTIES[party].color : OUTLINE;
            const d = pass ? pd : pd + 2;
            for (const u of units) {
              if (u.owner !== me || u.party !== party || u.dead || !finite(u.x)) continue;
              ctx.fillRect(X(u.x) - d / 2, Y(u.y) - d / 2, d, d);
            }
          }
        }
      }
    }

    // Trouble, blinking.
    if (view && Array.isArray(view.alerts)) {
      for (const a of view.alerts) {
        if (!a || !finite(a.x) || !finite(a.y)) continue;
        const age = finite(a.t) ? a.t : 0;
        if (age > 6) continue;
        const ph = (time * 2.2) % 1;
        ctx.globalAlpha = 1 - ph;
        ctx.lineWidth = 2.5; ctx.strokeStyle = '#ff5a4a';
        ctx.beginPath(); ctx.arc(X(a.x), Y(a.y), 4 + ph * (big ? 22 : 14), 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ff5a4a';
        ctx.beginPath(); ctx.arc(X(a.x), Y(a.y), big ? 4 : 3, 0, TAU); ctx.fill();
      }
    }

    // Every window, as a frame in its player's color. This view's is the brightest.
    const list = Array.isArray(views) ? views : view ? [view] : [];
    const drawFrame = (v, mine) => {
      if (!v || !v.rect || !v.cam) return;
      const z = finite(v.cam.zoom) && v.cam.zoom > 0.05 ? v.cam.zoom : 1;
      if (!finite(v.cam.x) || !finite(v.cam.y)) return;
      const ww = v.rect.w / z, wh = v.rect.h / z;
      const x0 = X(v.cam.x - ww / 2), y0 = Y(v.cam.y - wh / 2), w = ww * s, h = wh * s;
      const c = Number.isInteger(v.player) ? colorAt(game ? colorIndexOf(game, v.player) : v.player) : { main: OFF_WHITE, light: OFF_WHITE };
      ctx.lineJoin = 'round';
      ctx.globalAlpha = mine ? 1 : 0.85;
      ctx.lineWidth = mine ? 4 : 3; ctx.strokeStyle = OUTLINE;
      ctx.strokeRect(x0, y0, w, h);
      ctx.lineWidth = mine ? 2.2 : 1.4; ctx.strokeStyle = mine ? c.light : c.main;
      ctx.strokeRect(x0, y0, w, h);
      ctx.globalAlpha = 1;
    };
    for (const v of list) if (v !== view) drawFrame(v, false);
    if (view) drawFrame(view, true);

    ctx.restore();
    // A plain frame round the whole thing.
    ctx.lineWidth = 2;
    ctx.strokeStyle = OUTLINE;
    ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
  }

  function toWorld(rect, sx, sy) {
    if (!rect || !finite(sx) || !finite(sy)) return null;
    if (sx < rect.x || sy < rect.y || sx > rect.x + rect.w || sy > rect.y + rect.h) return null;
    const f = fit(rect);
    const x = (sx - f.x) / f.s, y = (sy - f.y) / f.s;
    if (x < 0 || y < 0 || x > W || y > H) return null;
    return { x, y };
  }

  function toMini(rect, x, y) {
    const f = fit(rect);
    return { x: f.x + x * f.s, y: f.y + y * f.s };
  }

  return { draw, toWorld, toMini, fit, get terrain() { return terrain; } };
}

function colorIndexOf(game, owner) {
  const p = game && game.players ? game.players[owner] : null;
  return p && Number.isInteger(p.color) ? p.color : owner;
}

const goodPoints = (pts) => Array.isArray(pts) && pts.length > 1 && pts.every((p) => p && finite(p.x) && finite(p.y));

function polyline(ctx, pts, X, Y) {
  ctx.beginPath();
  ctx.moveTo(X(pts[0].x), Y(pts[0].y));
  for (let i = 1; i < pts.length; i++) ctx.lineTo(X(pts[i].x), Y(pts[i].y));
}

// The roads on offer in a route picker: the others thin and faint, the chosen one bold, and a
// ring round the keep at its end.
function drawPicker(ctx, pk, game, me, X, Y, s) {
  const items = pk.kind === 'party' ? pk.routes : pk.kind === 'barracks' ? pk.options : null;
  if (!Array.isArray(items) || !items.length) return;
  const idx = Number.isInteger(pk.index) ? pk.index : 0;
  const c = colorAt(colorIndexOf(game, me));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1.5; ctx.strokeStyle = c.main;
  items.forEach((it, i) => { if (i !== idx && it && goodPoints(it.points)) { polyline(ctx, it.points, X, Y); ctx.stroke(); } });
  ctx.globalAlpha = 1;
  const ch = items[idx];
  if (!ch || !goodPoints(ch.points)) return;
  polyline(ctx, ch.points, X, Y);
  ctx.lineWidth = 4; ctx.strokeStyle = OUTLINE; ctx.stroke();
  ctx.lineWidth = 2.5; ctx.strokeStyle = c.light; ctx.stroke();
  const q = game.players[ch.target];
  const keep = q && q.keep !== null && q.keep !== undefined && game.buildingById ? game.buildingById(q.keep) : null;
  if (keep && finite(keep.x)) {
    const r = Math.max(5, 120 * s);
    ctx.beginPath(); ctx.arc(X(keep.x), Y(keep.y), r, 0, TAU);
    ctx.lineWidth = 4.5; ctx.strokeStyle = OUTLINE; ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = c.light; ctx.stroke();
  }
}

// The road each marching party of this player took, dashed in the party's color.
function partyRoute(game, party) {
  const plan = party.plan;
  if (plan && plan.kind === 'route' && plan.route && goodPoints(plan.route.points)) return plan.route.points;
  if (party.route === null || party.route === undefined) return null;
  const all = game.nav && game.nav.routes;
  if (all) for (const list of Object.values(all)) {
    if (!Array.isArray(list)) continue;
    for (const r of list) if (r && r.id === party.route && goodPoints(r.points)) return r.points;
  }
  return null;
}

function drawTrails(ctx, game, me, view, X, Y) {
  const p = game.players[me];
  if (!p || !Array.isArray(p.parties)) return;
  const pk = view.picker;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  for (let i = 0; i < p.parties.length && i < PARTIES.length; i++) {
    const party = p.parties[i];
    if (!party || party.state !== 'marching') continue;
    if (pk && pk.kind === 'party' && pk.party === i) continue;
    const pts = partyRoute(game, party);
    if (!pts) continue;
    polyline(ctx, pts, X, Y);
    ctx.setLineDash([4, 3]);
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2; ctx.strokeStyle = PARTIES[i].color;
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  ctx.globalAlpha = 1;
}
