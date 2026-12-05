// The little map in the corner: the whole map at a glance, with zones tinted by owner, buildings
// as squares, units as dots, trouble blinking, and a frame for every window looking at it.
//
//   import { createMinimap } from './gfx/minimap.js';
//   const minimap = createMinimap(terrain);                  // terrain: the renderer's
//   minimap.draw(ctx, rect, game, view, { views, time, big })   // rect in CSS px. view may be null or a spectator.
//   minimap.toWorld(rect, sx, sy)                             // the world point under (sx, sy), or null
//   minimap.toMini(rect, x, y)                                // and the other way round
//
// big: true draws keeps as little pictures and units a bit larger. The renderer's overview uses it.
// The ground comes from terrain.thumbnail(), made at the screen's real pixel size and remade only
// when the rect changes size. Nothing here touches the page until draw() is called.

import { drawIcon } from './sprites.js';
import { PLAYER_COLORS } from '../sim/config.js';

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
    try { c = terrain.thumbnail(pw, ph); } catch { c = null; }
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
        const cap = z.capture;
        if (cap && cap.by !== null && cap.by !== undefined && cap.progress > 0) {
          ctx.globalAlpha = 1;
          ctx.lineWidth = big ? 5 : 3.5;
          ctx.strokeStyle = colorAt(colorIndexOf(game, cap.by)).main;
          ctx.beginPath(); ctx.arc(X(z.x), Y(z.y), r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, cap.progress)); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;

      // Units, as dots, one color at a time.
      const dot = big ? Math.max(3, 34 * s) : Math.max(2.2, 30 * s);
      const units = game.units || [];
      for (let pi = 0; pi < (game.players || []).length; pi++) {
        ctx.fillStyle = colorAt(colorIndexOf(game, pi)).main;
        for (const u of units) {
          if (u.owner !== pi || u.dead || !finite(u.x)) continue;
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
        const sz = keep ? Math.max(7, 150 * s) : Math.max(4, 70 * s);
        ctx.globalAlpha = b.built < 1 ? 0.6 : 1;
        ctx.fillStyle = OUTLINE;
        ctx.fillRect(X(b.x) - sz / 2 - 1, Y(b.y) - sz / 2 - 1, sz + 2, sz + 2);
        ctx.fillStyle = c.main;
        ctx.fillRect(X(b.x) - sz / 2, Y(b.y) - sz / 2, sz, sz);
        if (keep) { ctx.fillStyle = c.light; ctx.fillRect(X(b.x) - sz / 4, Y(b.y) - sz / 4, sz / 2, sz / 2); }
      }
      ctx.globalAlpha = 1;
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
