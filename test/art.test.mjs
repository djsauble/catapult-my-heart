// Tests for the art, done with no screen. Run with: node --test test/art.test.mjs
// Every faction's pictures are drawn into a pretend canvas that writes nothing down but
// complaints: a throw, a NaN or an Infinity handed to the canvas, a color the canvas would
// quietly ignore, a radius a real canvas would refuse, or a save() with no restore(). One broken
// faction file fails its own tests here, long before it blanks the gallery or the game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artFrame } from '../src/gfx/draw.js';

const FACTIONS = ['elves', 'dwarves', 'men', 'orcs', 'woodland', 'elementals', 'nutria', 'werewolves', 'mythical'];
const ANIMS = ['idle', 'walk', 'attack'];
const FRAMES = 8;
// Blue, and pink: a dark player color and a light one.
const COLORS = [
  { main: '#2f7fe0', dark: '#1a4f99', light: '#9cc9ff' },
  { main: '#ff7ab8', dark: '#b8437a', light: '#ffc2de' },
];
// The building states sprites.js caches: built in eighths, hurt in thirds, active in halves.
const BUILT = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => i / 8);
const HURT = [0, 1 / 3, 2 / 3, 1];
const ACTIVE = [0, 0.5, 1];
const SIZES = [12, 24, 96];
const MAX_TOLD = 20;

// A color a canvas understands: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb() or hsl() with real numbers,
// or a plain color name. Anything else is ignored by a real canvas, and the last color stays on.
const NUM = String.raw`[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?(?:%|deg)?`;
const COLOR_FN = new RegExp(String.raw`^(?:rgba?|hsla?)\(\s*${NUM}(?:\s*[,/\s]\s*${NUM}){2,3}\s*\)$`, 'i');
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const NAMED = /^[a-z]+$/i;
const NOT_COLORS = new Set(['undefined', 'null', 'nan', 'infinity']);
const isColor = (v) => typeof v === 'string' && (HEX.test(v) || COLOR_FN.test(v) || (NAMED.test(v) && !NOT_COLORS.has(v.toLowerCase())));
const COLOR_PROPS = new Set(['fillStyle', 'strokeStyle', 'shadowColor']);

// A pretend 2D context. It keeps the transform (the kit reads it to keep outlines even), and
// writes any complaint into `told` with `where` in front. A real canvas would draw. It counts the
// calls that would leave ink (marks), so a picture that quietly draws nothing is caught too.
const INK = new Set(['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'drawImage']);
function pretendCanvas(where, told) {
  const say = (what) => { if (told.length < MAX_TOLD) told.push(`${where}: ${what}`); };
  const finite = (name, args) => {
    for (const v of args) if (typeof v === 'number' && !Number.isFinite(v)) { say(`${name}() was handed ${v}`); return; }
  };
  const gradient = () => ({
    addColorStop(offset, color) {
      if (!Number.isFinite(offset) || offset < 0 || offset > 1) say(`addColorStop(${offset}): a real canvas throws`);
      if (!isColor(color)) say(`addColorStop with ${JSON.stringify(color)}: a real canvas throws`);
    },
  });
  let m = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 };
  const stack = [];
  const own = {
    getTransform: () => ({ ...m }),
    setTransform(a, b, c, d, e, f) {
      if (a && typeof a === 'object') ({ a, b, c, d, e, f } = a);
      finite('setTransform', [a, b, c, d, e, f]);
      m = { a, b, c, d, e, f };
    },
    resetTransform() { m = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
    transform(a, b, c, d, e, f) {
      finite('transform', [a, b, c, d, e, f]);
      m = { a: m.a * a + m.c * b, b: m.b * a + m.d * b, c: m.a * c + m.c * d, d: m.b * c + m.d * d, e: m.a * e + m.c * f + m.e, f: m.b * e + m.d * f + m.f };
    },
    save() { stack.push({ ...m }); },
    restore() { if (stack.length) m = stack.pop(); else say('restore() with nothing saved'); },
    translate(x, y) { finite('translate', [x, y]); m.e += m.a * x + m.c * y; m.f += m.b * x + m.d * y; },
    scale(x, y) { finite('scale', [x, y]); m.a *= x; m.b *= x; m.c *= y; m.d *= y; },
    rotate(r) {
      finite('rotate', [r]);
      const c = Math.cos(r), s = Math.sin(r), { a, b, c: cc, d } = m;
      m.a = a * c + cc * s; m.b = b * c + d * s; m.c = -a * s + cc * c; m.d = -b * s + d * c;
    },
    arc(...args) { finite('arc', args); if (args[2] < 0) say(`arc() radius ${args[2]}: a real canvas throws`); },
    ellipse(...args) { finite('ellipse', args); if (args[2] < 0 || args[3] < 0) say(`ellipse() radii ${args[2]}, ${args[3]}: a real canvas throws`); },
    arcTo(...args) { finite('arcTo', args); if (args[4] < 0) say(`arcTo() radius ${args[4]}: a real canvas throws`); },
    roundRect(...args) {
      finite('roundRect', args);
      const r = [].concat(args[4] ?? 0);
      if (r.some((v) => typeof v === 'number' && v < 0)) say('roundRect() with a negative corner: a real canvas throws');
    },
    setLineDash(list) {
      if (!Array.isArray(list)) { say('setLineDash() without a list'); return; }
      if (list.some((v) => !Number.isFinite(v) || v < 0)) say(`setLineDash([${list}]): a real canvas ignores it`);
    },
    createLinearGradient(...args) { finite('createLinearGradient', args); return gradient(); },
    createRadialGradient(...args) {
      finite('createRadialGradient', args);
      if (args[2] < 0 || args[5] < 0) say('createRadialGradient() with a negative radius: a real canvas throws');
      return gradient();
    },
    measureText: () => ({ width: 10 }),
    get depth() { return stack.length; },
    marks: 0,
  };
  return new Proxy(own, {
    get(o, k) {
      if (k in o) return o[k];
      // Every other method: moveTo, lineTo, fill, stroke, fillRect, and so on.
      return (...args) => { if (INK.has(k)) o.marks++; finite(String(k), args); };
    },
    set(o, k, v) {
      if (typeof v === 'number' && !Number.isFinite(v)) say(`${String(k)} was set to ${v}`);
      if (COLOR_PROPS.has(k) && typeof v !== 'object' && !isColor(v)) say(`${String(k)} was set to ${JSON.stringify(v)}, which is not a color`);
      o[k] = v;
      return true;
    },
  });
}

// Draws one thing and notes what went wrong. fn(ctx) does the drawing. With ink, a picture that
// leaves no mark at all is wrong too: a frog that draws nothing is an invisible frog.
function attempt(where, told, fn, { ink = false } = {}) {
  const ctx = pretendCanvas(where, told);
  artFrame(ctx);
  try {
    fn(ctx);
  } catch (err) {
    if (told.length < MAX_TOLD) told.push(`${where}: threw ${err && err.stack ? err.stack.split('\n').slice(0, 2).join(' ') : err}`);
    return;
  }
  if (ctx.depth !== 0) {
    if (told.length < MAX_TOLD) told.push(`${where}: ${ctx.depth} save() left without a restore()`);
  }
  if (ink && ctx.marks === 0 && told.length < MAX_TOLD) told.push(`${where}: drew nothing`);
}

// Each faction file is loaded on its own, so one broken file fails only its own tests.
const loaded = new Map();
function artOf(f) {
  if (!loaded.has(f)) loaded.set(f, import(`../src/gfx/art/${f}.js`).then((m) => m.default));
  return loaded.get(f);
}

for (const f of FACTIONS) {
  test(`${f}: every unit, every animation, every frame, in two colors`, async () => {
    const art = await artOf(f);
    assert.equal(art.faction, f, 'the file says which faction it is');
    const told = [];
    let drawn = 0;
    for (const [key, u] of Object.entries(art.units)) {
      assert.ok(Number.isFinite(u.w) && u.w > 0 && Number.isFinite(u.h) && u.h > 12, `${key} has a box`);
      assert.equal(typeof u.draw, 'function', `${key} can be drawn`);
      for (const anim of ANIMS) {
        for (let i = 0; i < FRAMES; i++) {
          for (const color of COLORS) {
            const p = { anim, t: i / FRAMES, color, time: 0 };
            attempt(`${key} ${anim} ${i}/${FRAMES}`, told, (ctx) => u.draw(ctx, p), { ink: true });
            // live() is drawn every frame with the real clock, so give it odd times too.
            if (u.live) for (const time of [0, 1.3, 1000.25]) attempt(`${key} live ${anim} ${i}/${FRAMES} at ${time}`, told, (ctx) => u.live(ctx, { ...p, time }));
            drawn++;
          }
        }
      }
    }
    assert.deepEqual(told, [], `${told.length} problems in ${drawn} pictures`);
  });

  test(`${f}: every building, built, hurt, and busy, with its live part`, async () => {
    const art = await artOf(f);
    const told = [];
    for (const [kind, b] of Object.entries(art.buildings)) {
      assert.ok(Number.isFinite(b.w) && b.w > 0 && Number.isFinite(b.h) && b.h > 12, `${kind} has a box`);
      assert.equal(typeof b.draw, 'function', `${kind} can be drawn`);
      for (const built of BUILT) for (const hurt of HURT) for (const active of ACTIVE) {
        const p = { built, hurt, active, color: COLORS[(BUILT.indexOf(built) + HURT.indexOf(hurt)) % 2], time: 0 };
        const state = `built ${built}, hurt ${hurt.toFixed(2)}, active ${active}`;
        attempt(`${kind} ${state}`, told, (ctx) => b.draw(ctx, p), { ink: true });
        if (b.live) for (const time of [0, 2.7, 1000.25]) attempt(`${kind} live, ${state}, at ${time}`, told, (ctx) => b.live(ctx, { ...p, time }));
      }
    }
    assert.deepEqual(told, []);
  });

  test(`${f}: money and crest at three sizes`, async () => {
    const art = await artOf(f);
    assert.equal(typeof art.currency, 'function');
    assert.equal(typeof art.crest, 'function');
    const told = [];
    for (const size of SIZES) {
      attempt(`currency at ${size}`, told, (ctx) => art.currency(ctx, size));
      attempt(`crest at ${size}`, told, (ctx) => art.crest(ctx, size));
    }
    assert.deepEqual(told, []);
  });
}

test('orcs: the goblin, on foot and in flight', async () => {
  const art = await artOf('orcs');
  const { flungGoblin } = await import('../src/gfx/art/orcs.js');
  assert.ok(art.units.goblin, 'goblins hop out of the coat, so they need a picture');
  assert.equal(typeof flungGoblin, 'function', 'the projectile picture is exported for the renderer');
  const told = [];
  for (const size of [8, 18, 40]) {
    for (const spin of [0, 1.3, -7, 100]) {
      for (const color of [COLORS[0], COLORS[1], null, undefined]) {
        attempt(`flungGoblin size ${size} spin ${spin} color ${color ? color.main : color}`, told, (ctx) => flungGoblin(ctx, color, size, spin));
      }
    }
  }
  attempt('flungGoblin with only a context', told, (ctx) => flungGoblin(ctx));
  assert.deepEqual(told, []);
});

// The shared kit in shared.js: wall gates and pieces in every material, and the frog.
const kitOf = () => import('../src/gfx/art/shared.js');
const MATERIALS = ['hedge', 'stone', 'wood', 'rock', 'reed', 'picket', 'storybook'];
// Variants the renderer might hand a piece: small, big, negative, and not whole numbers at all.
const VARIANTS = [0, 1, 2, 3, 4, 5, 6, 7, 11, 1e6 + 1, -3, 2.5, NaN, undefined];

test('the kit: every wall material has a gate and a piece', async () => {
  const { WALL_MATERIALS, wallGate } = await kitOf();
  assert.deepEqual([...WALL_MATERIALS].sort(), [...MATERIALS].sort());
  for (const m of MATERIALS) {
    const gate = wallGate(m);
    assert.equal(gate.material, m, `${m} says what it is made of`);
    assert.ok(Number.isFinite(gate.w) && gate.w > 0 && Number.isFinite(gate.h) && gate.h > 12, `${m} gate has a box`);
    assert.equal(typeof gate.draw, 'function', `${m} gate can be drawn`);
    assert.equal(typeof gate.live, 'function', `${m} gate has a live part`);
    const piece = gate.piece;
    assert.ok(piece && Number.isFinite(piece.w) && piece.w > 0 && Number.isFinite(piece.h) && piece.h > 12, `${m} piece has a box`);
    assert.ok(Number.isFinite(piece.step) && piece.step > 0 && piece.step < piece.w, `${m} pieces stand closer than they are wide, so they overlap`);
    assert.equal(typeof piece.draw, 'function', `${m} piece can be drawn`);
  }
  assert.equal(wallGate('marzipan').material, 'stone', 'a material nobody has heard of is stone');
});

test('the kit: every gate, built, hurt, and busy, with its live part', async () => {
  const { wallGate } = await kitOf();
  const told = [];
  for (const m of MATERIALS) {
    const gate = wallGate(m);
    for (const built of BUILT) for (const hurt of HURT) for (const active of ACTIVE) {
      const p = { built, hurt, active, color: COLORS[(BUILT.indexOf(built) + HURT.indexOf(hurt)) % 2], time: 0 };
      const state = `built ${built}, hurt ${hurt.toFixed(2)}, active ${active}`;
      attempt(`${m} gate ${state}`, told, (ctx) => gate.draw(ctx, p));
      for (const time of [0, 2.7, 1000.25]) attempt(`${m} gate live, ${state}, at ${time}`, told, (ctx) => gate.live(ctx, { ...p, time }));
    }
    attempt(`${m} gate with no color`, told, (ctx) => { gate.draw(ctx, { built: 1, hurt: 0, active: 0, time: 0 }); gate.live(ctx, { built: 1, hurt: 1, time: 3 }); });
  }
  assert.deepEqual(told, []);
});

test('the kit: every wall piece, rising, hurt, in every variant', async () => {
  const { wallGate } = await kitOf();
  const told = [];
  let drawn = 0;
  for (const m of MATERIALS) {
    const piece = wallGate(m).piece;
    for (const built of BUILT) for (const hurt of HURT) for (const variant of VARIANTS) {
      const color = COLORS[drawn++ % 2];
      attempt(`${m} piece built ${built}, hurt ${hurt.toFixed(2)}, variant ${variant}`, told, (ctx) => piece.draw(ctx, { color, built, hurt, variant, time: 0 }));
    }
    attempt(`${m} piece with nothing said`, told, (ctx) => piece.draw(ctx, {}));
    attempt(`${m} piece with a null color`, told, (ctx) => piece.draw(ctx, { color: null, built: 1, hurt: 0, variant: 3 }));
  }
  assert.deepEqual(told, [], `${told.length} problems in ${drawn} pieces`);
});

test('the kit: the frog, every anim and frame, in two colors', async () => {
  const { frogArt } = await kitOf();
  assert.ok(Number.isFinite(frogArt.w) && frogArt.w > 0 && Number.isFinite(frogArt.h) && frogArt.h > 12, 'the frog has a box');
  assert.equal(typeof frogArt.draw, 'function');
  const told = [];
  for (const anim of ANIMS) for (let i = 0; i < FRAMES; i++) for (const color of COLORS) {
    attempt(`frog ${anim} ${i}/${FRAMES}`, told, (ctx) => frogArt.draw(ctx, { anim, t: i / FRAMES, color, time: 0 }), { ink: true });
  }
  attempt('frog with nothing said', told, (ctx) => frogArt.draw(ctx, {}));
  assert.deepEqual(told, []);
});

test('sprites.js draws wall pieces and frogs, and never throws without a canvas', async () => {
  const { drawWallPiece, drawFrog, wallPieceBox, buildingBox, buildingTop } = await import('../src/gfx/sprites.js');
  const { FACTION_ORDER } = await import('../src/sim/config.js');
  const told = [];
  for (const f of [...FACTION_ORDER, 'nobody']) {
    const box = wallPieceBox(f);
    assert.ok(Number.isFinite(box.w) && Number.isFinite(box.h) && Number.isFinite(box.step), `${f} has a wall piece box`);
    assert.ok(buildingBox(f, 'wall').h > 12, `${f} has a gate box`);
    assert.ok(Number.isFinite(buildingTop(f, 'wall')) && Number.isFinite(buildingTop(f, 'special2')), `${f} gate and special2 have a top`);
    attempt(`${f} drawWallPiece`, told, (ctx) => {
      drawWallPiece(ctx, f, 0, 10, 20, { variant: 7, built: 0.5, hurt: 0.4 });
      drawWallPiece(ctx, f, null, 0, 0);
    });
  }
  attempt('drawFrog', told, (ctx) => { drawFrog(ctx, 3, 0, 0, 1.4, 12.3, -1); drawFrog(ctx, null, 0, 0); });
  assert.deepEqual(told, []);
});

test('every unit and building in the rules has a picture', async () => {
  const { FACTIONS: RULES, FACTION_ORDER } = await import('../src/sim/config.js');
  assert.deepEqual([...FACTION_ORDER].sort(), [...FACTIONS].sort());
  const missing = [];
  for (const f of FACTION_ORDER) {
    const art = await artOf(f);
    const rules = RULES[f];
    const units = new Set([...Object.keys(rules.units), ...(rules.unitOrder || [])]);
    const kinds = new Set([...Object.keys(rules.buildings), ...(rules.buildingOrder || [])]);
    for (const key of units) if (!art.units[key] || typeof art.units[key].draw !== 'function') missing.push(`${f} unit ${key}`);
    for (const kind of kinds) if (!art.buildings[kind] || typeof art.buildings[kind].draw !== 'function') missing.push(`${f} building ${kind}`);
  }
  assert.deepEqual(missing, [], 'these have rules but no art');
});

test("sprites.js's player colors are the rules' player colors", async () => {
  const { PLAYER_COLORS } = await import('../src/sim/config.js');
  const { colorOf } = await import('../src/gfx/sprites.js');
  assert.equal(PLAYER_COLORS.length, 6);
  PLAYER_COLORS.forEach((c, i) => {
    const mine = colorOf(i);
    assert.deepEqual({ main: mine.main, dark: mine.dark, light: mine.light }, { main: c.main, dark: c.dark, light: c.light }, `color ${i} (${c.name})`);
  });
  // colorOf wraps round, so this says the copy has six colors, not seven.
  assert.deepEqual(colorOf(PLAYER_COLORS.length), colorOf(0));
});

test('the pretend canvas notices what it is meant to', () => {
  // So a green run above means the art is clean, not that this file stopped looking.
  const told = [];
  attempt('nan', told, (ctx) => ctx.lineTo(NaN, 2));
  attempt('infinity', told, (ctx) => { ctx.lineWidth = Infinity; });
  attempt('radius', told, (ctx) => ctx.arc(0, 0, -1, 0, 1));
  attempt('color', told, (ctx) => { ctx.fillStyle = 'rgba(NaN, 0, 0, 1)'; });
  attempt('stop', told, (ctx) => ctx.createRadialGradient(0, 0, 1, 0, 0, 5).addColorStop(1.5, '#fff'));
  attempt('save', told, (ctx) => ctx.save());
  attempt('throw', told, () => { throw new Error('a hat fell off'); });
  assert.equal(told.length, 7, told.join('\n'));
  const fine = [];
  attempt('fine', fine, (ctx) => {
    ctx.save(); ctx.translate(3, 4); ctx.fillStyle = '#2b2420'; ctx.strokeStyle = 'rgba(43, 36, 32, 0.6)';
    ctx.arc(0, 0, 0, 0, 7); ctx.ellipse(1, 2, 3, 4, 0, 0, 7); ctx.restore();
  });
  assert.deepEqual(fine, []);
});
