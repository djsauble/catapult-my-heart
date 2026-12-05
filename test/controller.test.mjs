// The human at the controls: every line of SPEC 7.2, with hand-made input states and a fake HUD
// whose layout we choose. A real game runs underneath, on the tiny test map.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, raze, spawnUnit } from '../src/sim/game.js';
import { TINY } from './helpers/tinymap.mjs';
import { MAPS } from '../src/sim/maps.js';
import {
  createController, createSpectator, rtMeaning, hintFor, cardList, LIFE, ZOOMS, UI_WORDS,
} from '../src/ui/controller.js';
import { refusal, toast } from '../src/words.js';

const RECT = { x: 0, y: 0, w: 960, h: 540 };

// A frame where these buttons went down.
function press(...names) {
  const on = Object.fromEntries(names.map((n) => [n, true]));
  return { pressed: on, held: on };
}
const idle = () => ({});

// A HUD layout we control: twelve cards along the bottom left, three badges and the action button
// along the bottom right, a minimap in the top right, and three upgrade cards in the middle.
function fakeHud() {
  const cards = [];
  return {
    calls: 0,
    layout(view, game) {
      this.calls++;
      cards.length = 0;
      cardList(game, view.player).forEach((c, i) => {
        const row = c.kind === 'building' ? 0 : 1;
        const col = c.kind === 'building' ? i : i - 4;
        cards.push({ kind: c.kind, key: c.key, locked: c.locked, x: 10 + col * 50, y: 400 + row * 60, w: 46, h: 56 });
      });
      return {
        scale: 1,
        cards: [...cards],
        parties: [0, 1, 2].map((party) => ({ party, x: 600 + party * 80, y: 440, w: 74, h: 90 })),
        action: { x: 850, y: 440, w: 100, h: 90 },
        minimap: { x: 780, y: 10, w: 170, h: 170 },
        panel: { x: 0, y: 390, w: 420, h: 150 },
        upgrades: [0, 1, 2].map((index) => ({ index, x: 120 + index * 250, y: 150, w: 220, h: 240 })),
      };
    },
  };
}

function setup({ factions = ['men', 'orcs'], map = TINY, gold = 2000, sfx } = {}) {
  const game = createGame({
    map, seed: 3,
    players: map.slots.map((s, i) => ({ slot: i, faction: factions[i % factions.length], kind: i === 0 ? 'human' : 'bot' })),
  });
  if (gold) game.grant(0, gold);
  const hud = fakeHud();
  const sounds = [];
  const c = createController(game, { player: 0, device: 'pad0', rect: { ...RECT }, hud, sfx: sfx || ((n) => sounds.push(n)) });
  return { game, c, v: c.view, hud, sounds, p: game.players[0] };
}

// Puts the cursor on a screen point inside the window.
function cursorAt(c, sx, sy) {
  c.update({ pointer: { x: c.view.rect.x + sx, y: c.view.rect.y + sy, moved: true } }, 1 / 60);
}
// Puts the window over a world point, and the cursor on it.
function aimAt(c, x, y) {
  c.jumpTo(x, y);
  c.pointAt(x, y);
}
const lastToast = (v) => (v.toasts.length ? v.toasts[v.toasts.length - 1].text : '');
// Lets time pass in small frames, as a real loop would.
function wait(c, seconds, state = {}) {
  for (let t = 0; t < seconds - 1e-9; t += 0.05) c.update(state, Math.min(0.05, seconds - t));
}

// ------------------------------------------------------------------------------------------------

test('a new controller looks at its own keep, with the cursor in the middle', () => {
  const { v, game } = setup();
  const keep = game.buildingById(game.players[0].keep);
  assert.equal(v.player, 0);
  assert.equal(v.device, 'pad0');
  assert.equal(v.deviceKind, 'pad');
  assert.ok(Math.abs(v.cam.x - keep.x) < 1 && Math.abs(v.cam.y - keep.y) < 1, `cam ${v.cam.x},${v.cam.y}`);
  assert.equal(v.cam.zoom, ZOOMS[1]);
  assert.equal(v.cursor.sx, 480);
  assert.equal(v.cursor.sy, 270);
  // The view has every field SPEC 7.1 names.
  for (const k of ['player', 'device', 'rect', 'cam', 'cursor', 'armed', 'party', 'picker', 'hoverSpot', 'hoverBuilding', 'pickIndex', 'flags', 'alerts', 'toasts', 'shake']) {
    assert.ok(k in v, k);
  }
});

test('LB, RB, and the D-pad step through the cards, skip locked ones, and wrap', () => {
  const { c, v, sounds } = setup();
  const seen = [];
  for (let i = 0; i < 6; i++) { c.update(press('rb'), 1 / 60); seen.push(v.armed.key); }
  // Men start with barracks, tower, mine, Militia, and Bowman. The Market and the rest are locked.
  assert.deepEqual(seen, ['barracks', 'tower', 'mine', 'conscript', 'archer', 'barracks']);
  c.update(press('lb'), 1 / 60);
  assert.equal(v.armed.key, 'archer');
  c.update(press('left'), 1 / 60);
  assert.equal(v.armed.key, 'conscript');
  c.update(press('right'), 1 / 60);
  assert.equal(v.armed.key, 'archer');
  assert.equal(v.armed.kind, 'unit');
  assert.ok(sounds.filter((s) => s === 'ui_move').length >= 9);
});

test('an unlocked card joins the steps once it is unlocked', () => {
  const { c, v, game } = setup();
  game.unlock(0, 'special');
  c.update(press('rb'), 1 / 60);
  c.update(press('rb'), 1 / 60);
  c.update(press('rb'), 1 / 60);
  c.update(press('rb'), 1 / 60);
  assert.equal(v.armed.key, 'special');
});

test('a building card builds on our spot with RT, and stays in hand', () => {
  const { c, v, game } = setup();
  c.arm('building', 'tower');
  const spot = game.spots[0];
  aimAt(c, spot.x, spot.y);
  assert.equal(v.hoverSpot, 0);
  assert.equal(rtMeaning(v, game).kind, 'build');
  c.update(press('rt'), 1 / 60);
  assert.equal(game.spots[0].building !== null, true);
  assert.equal(game.buildingById(game.spots[0].building).kind, 'tower');
  assert.deepEqual(v.armed, { kind: 'building', key: 'tower' });
  // And again, on the next spot.
  aimAt(c, game.spots[1].x, game.spots[1].y);
  c.update(press('rt'), 1 / 60);
  assert.equal(game.buildingById(game.spots[1].building).kind, 'tower');
});

test('build spots pull the cursor a little while a building card is in hand', () => {
  const { c, v, game } = setup();
  const spot = game.spots[0];
  aimAt(c, spot.x + 55, spot.y);
  assert.equal(v.hoverSpot, -1, 'nothing in hand: a near miss is a miss');
  c.arm('building', 'mine');
  c.pointAt(spot.x + 55, spot.y);
  assert.equal(v.hoverSpot, 0);
  c.update(press('rt'), 1 / 60);
  assert.equal(game.buildingById(game.spots[0].building).kind, 'mine');
});

test('a spot that is not ours gets a plain toast, and the army stays home', () => {
  const { c, v, game, sounds } = setup();
  c.arm('building', 'tower');
  const mid = game.spots.findIndex((s) => game.zones[s.zone].owner === null);
  aimAt(c, game.spots[mid].x, game.spots[mid].y);
  assert.equal(v.hoverSpot, mid);
  c.update(press('rt'), 1 / 60);
  assert.equal(game.spots[mid].building, null);
  assert.equal(lastToast(v), refusal('spot'));
  assert.ok(sounds.includes('denied'));
  // Bare grass far from any spot explains what to do instead.
  aimAt(c, 120, 1200);
  c.update(press('rt'), 1 / 60);
  assert.equal(lastToast(v), UI_WORDS.noSpot);
  assert.equal(game.players[0].parties.every((p) => p.order === null), true);
  // A taken spot says so.
  c.arm('building', 'mine');
  aimAt(c, game.spots[0].x, game.spots[0].y);
  c.update(press('rt'), 1 / 60);
  aimAt(c, game.spots[0].x, game.spots[0].y);
  c.update(press('rt'), 1 / 60);
  assert.equal(lastToast(v), UI_WORDS.taken);
});

test('with a unit card in hand, B, Y, and X recruit into that party', () => {
  const { c, v, p } = setup();
  c.arm('unit', 'conscript');
  c.update(press('b'), 1 / 60);
  c.update(press('y'), 1 / 60);
  c.update(press('x'), 1 / 60);
  c.update(press('b'), 1 / 60);
  assert.deepEqual(p.parties.map((x) => x.reserve.length), [2, 1, 1]);
  assert.deepEqual(v.armed, { kind: 'unit', key: 'conscript' }, 'the card stays in hand');
  assert.equal(v.picker, null);
});

test('the first party press opens its picker on the last road; the second marches', () => {
  const { c, v, p, game } = setup();
  c.arm('unit', 'conscript');
  c.update(press('b'), 1 / 60);
  c.update(press('b'), 1 / 60);
  c.update(press('lt'), 1 / 60);
  assert.equal(v.armed, null);
  c.update(press('b'), 1 / 60);
  assert.equal(v.party, 0);
  assert.equal(v.picker.kind, 'party');
  assert.equal(v.picker.party, 0);
  assert.deepEqual(v.picker.routes.map((r) => r.id), game.routesFor(0).map((r) => r.id));
  assert.equal(v.picker.index, 0);
  // While the picker is open, LB and RB change the road.
  c.update(press('rb'), 1 / 60);
  assert.equal(v.picker.index, 1);
  assert.equal(v.armed, null, 'the cards did not move');
  const chosen = v.picker.routes[1].id;
  c.update(press('b'), 1 / 60);
  assert.equal(v.picker, null);
  assert.equal(v.party, null);
  assert.equal(p.parties[0].route, chosen);
  assert.equal(p.parties[0].state, 'marching');
  // Next time, the picker starts on the road it used last.
  c.arm('unit', 'archer');
  c.update(press('b'), 1 / 60);
  c.update(press('lt'), 1 / 60);
  c.update(press('b'), 1 / 60);
  assert.equal(v.picker.routes[v.picker.index].id, chosen);
});

test('another party button while a picker is open switches to that party', () => {
  const { c, v } = setup();
  c.update(press('b'), 1 / 60);
  assert.equal(v.picker.party, 0);
  c.update(press('x'), 1 / 60);
  assert.equal(v.picker.party, 2);
  assert.equal(v.party, 2);
});

test('RT with a party picked orders only that party; with none it orders all', () => {
  const { c, v, p, game } = setup();
  c.arm('unit', 'conscript');
  c.update(press('b'), 1 / 60);
  c.update(press('y'), 1 / 60);
  c.update(press('lt'), 1 / 60);
  c.update(press('b'), 1 / 60);
  aimAt(c, 700, 1100);
  assert.deepEqual(rtMeaning(v, game), { kind: 'order', party: 0 });
  c.update(press('rt'), 1 / 60);
  assert.equal(v.picker, null, 'the picker closes');
  assert.equal(v.party, 0, 'the party stays picked, so RT can send it again');
  assert.equal(p.parties[0].state, 'holding');
  assert.deepEqual(p.parties[0].order, { x: 700, y: 1100 });
  assert.equal(p.parties[1].order, null);
  c.update(press('lt'), 1 / 60);
  assert.equal(v.party, null);
  aimAt(c, 600, 1200);
  c.update(press('rt'), 1 / 60);
  assert.deepEqual(p.parties[0].order, { x: 600, y: 1200 });
  assert.deepEqual(p.parties[1].order, { x: 600, y: 1200 });
  // Orders leave a flag.
  c.onEvents(game.takeEvents());
  assert.equal(v.flags.length, 2);
  assert.deepEqual(v.flags.map((f) => f.party), [0, null]);
});

test('LT puts away one thing per press: the card, then the picker, then the party', () => {
  const { c, v, sounds } = setup();
  c.update(press('b'), 1 / 60);            // party B picked, its picker open
  cursorAt(c, 10 + 1 * 50 + 10, 410);      // over the tower card
  assert.equal(v.hoverHud.type, 'card');
  c.update(press('rt'), 1 / 60);           // picks the card up; the picker closes; B stays picked
  assert.deepEqual(v.armed, { kind: 'building', key: 'tower' });
  assert.equal(v.picker, null);
  assert.equal(v.party, 0);
  c.update(press('b'), 1 / 60);            // a building card in hand: B opens the picker again
  assert.equal(v.picker.kind, 'party');
  assert.equal(v.armed, null);
  c.arm('unit', 'archer');                 // and now a card too
  v.picker = { kind: 'party', party: 0, routes: v.picker ? v.picker.routes : [], index: 0 };
  c.update(press('lt'), 1 / 60);
  assert.equal(v.armed, null);
  assert.ok(v.picker);
  assert.equal(v.party, 0);
  c.update(press('lt'), 1 / 60);
  assert.equal(v.picker, null);
  assert.equal(v.party, 0);
  c.update(press('lt'), 1 / 60);
  assert.equal(v.party, null);
  c.update(press('lt'), 1 / 60);            // nothing left: nothing happens
  assert.equal(sounds.filter((s) => s === 'ui_back').length, 3);
});

test('RT on a card picks it up, and on a locked card says it is locked', () => {
  const { c, v } = setup();
  cursorAt(c, 10 + 2 * 50 + 10, 410); // mine
  c.update(press('rt'), 1 / 60);
  assert.deepEqual(v.armed, { kind: 'building', key: 'mine' });
  cursorAt(c, 10 + 6 * 50 + 10, 470); // the seventh unit card: Knight, locked
  c.update(press('rt'), 1 / 60);
  assert.deepEqual(v.armed, { kind: 'building', key: 'mine' });
  assert.equal(lastToast(v), refusal('locked', { faction: 'men', key: 'knight' }));
  assert.match(lastToast(v), /Knight/);
});

test('RT on a party badge is the same as pressing its button', () => {
  const { c, v, p } = setup();
  c.arm('unit', 'archer');
  cursorAt(c, 600 + 80 + 20, 470); // badge Y
  assert.deepEqual(v.hoverHud, { type: 'party', party: 1 });
  c.update(press('rt'), 1 / 60);
  assert.deepEqual(p.parties[1].reserve, ['archer']);
  c.update(press('lt'), 1 / 60);
  c.update(press('rt'), 1 / 60);
  assert.equal(v.picker.kind, 'party');
  assert.equal(v.picker.party, 1);
  c.update(press('rt'), 1 / 60);
  assert.equal(p.parties[1].state, 'marching');
});

test('RT on one of our barracks opens its picker; RT confirms, and B, Y, or X feeds a party', () => {
  const { c, v, game, sounds } = setup();
  assert.ok(game.command(0, { type: 'build', kind: 'barracks', spot: 0 }).ok);
  const b = game.buildingById(game.spots[0].building);
  game.step(5);
  aimAt(c, b.x, b.y);
  assert.equal(v.hoverBuilding, b.id);
  assert.equal(rtMeaning(v, game).kind, 'barracks');
  c.update(press('rt'), 1 / 60);
  assert.equal(v.picker.kind, 'barracks');
  assert.equal(v.picker.building, b.id);
  assert.deepEqual(v.picker.options.map((o) => o.target), [1]);
  assert.ok(v.picker.options[0].points.length > 2, 'the road its troops would walk');
  assert.equal(v.picker.index, 0, 'starts on its current target');
  c.update(press('rt'), 1 / 60);
  assert.equal(v.picker, null);
  assert.deepEqual(b.assign, { mode: 'route', target: 1 });
  assert.ok(sounds.includes('ui_pick'));
  c.update(press('rt'), 1 / 60);
  assert.equal(v.picker.kind, 'barracks');
  c.update(press('y'), 1 / 60);
  assert.equal(v.picker, null);
  assert.deepEqual(b.assign, { mode: 'party', party: 1 });
  assert.equal(v.party, null, 'feeding a party does not pick it');
});

test('the barracks picker steps through every enemy with a keep standing', () => {
  const game = createGame({
    map: MAPS.meadow, seed: 2,
    players: MAPS.meadow.slots.map((s, i) => ({ slot: i, faction: 'men', kind: i === 0 ? 'human' : 'bot' })),
  });
  game.grant(0, 1000);
  const c = createController(game, { player: 0, device: 'kbm', rect: RECT, hud: fakeHud() });
  const home = game.zones.find((z) => z.home === 0);
  assert.ok(game.command(0, { type: 'build', kind: 'barracks', spot: home.spots[0] }).ok);
  const b = game.buildingById(game.spots[home.spots[0]].building);
  c.openBarracksPicker(b.id);
  const v = c.view;
  assert.deepEqual(v.picker.options.map((o) => o.target).sort(), [2, 3]);
  assert.equal(v.picker.options[v.picker.index].target, b.assign.target);
  const first = v.picker.index;
  c.update(press('rb'), 1 / 60);
  assert.notEqual(v.picker.index, first);
  const other = v.picker.options[v.picker.index].target;
  c.update(press('rt'), 1 / 60);
  assert.deepEqual(b.assign, { mode: 'route', target: other });
});

test('A uses the action at the cursor, and says so when it is not ready', () => {
  const { c, v, game, p } = setup({ factions: ['elves', 'orcs'] });
  p.action.cooldown = 0;
  aimAt(c, 700, 1200);
  c.update(press('a'), 1 / 60);
  assert.equal(p.action.cooldown, p.action.max);
  const storm = game.areas.find((a) => a.kind === 'storm');
  assert.ok(storm);
  assert.equal(Math.round(storm.x), 700);
  assert.equal(Math.round(storm.y), 1200);
  c.update(press('a'), 1 / 60);
  assert.equal(lastToast(v), refusal('cooldown'));
});

test('Call to Arms too far from home makes the range toast', () => {
  const { c, v, p } = setup({ factions: ['men', 'orcs'] });
  p.action.cooldown = 0;
  c.update(idle(), 1 / 60);
  aimAt(c, 700, 300);
  c.update(press('a'), 1 / 60);
  assert.equal(lastToast(v), refusal('range'));
  assert.equal(p.action.cooldown, 0);
});

test('RT on the action button picks the action up; RT on the map uses it; LT puts it down', () => {
  const { c, v, p, game } = setup({ factions: ['elves', 'orcs'] });
  cursorAt(c, 870, 470);
  assert.equal(rtMeaning(v, game).kind, 'aim');
  c.update(press('rt'), 1 / 60);
  assert.equal(v.aiming, false, 'not ready yet, so it stays put');
  assert.equal(lastToast(v), refusal('cooldown'));
  p.action.cooldown = 0;
  c.update(press('rt'), 1 / 60);
  assert.equal(v.aiming, true);
  c.update(press('lt'), 1 / 60);
  assert.equal(v.aiming, false);
  c.update(press('rt'), 1 / 60);
  aimAt(c, 650, 1000);
  assert.equal(rtMeaning(v, game).kind, 'action');
  c.update(press('rt'), 1 / 60);
  assert.equal(v.aiming, false);
  assert.ok(game.areas.some((a) => a.kind === 'storm'));
});

test('D-pad up and down zoom in three steps', () => {
  const { c, v } = setup();
  assert.equal(v.zoomStep, 1);
  c.update(press('up'), 1 / 60);
  assert.equal(v.cam.zoom, ZOOMS[2]);
  c.update(press('up'), 1 / 60);
  assert.equal(v.zoomStep, 2);
  c.update(press('down'), 1 / 60);
  c.update(press('down'), 1 / 60);
  c.update(press('down'), 1 / 60);
  assert.equal(v.zoomStep, 0);
  assert.equal(v.cam.zoom, ZOOMS[0]);
  // Smaller windows look a little farther out.
  c.setRect({ x: 0, y: 0, w: 640, h: 360 });
  assert.ok(v.cam.zoom < ZOOMS[0]);
});

test('L3 goes home, and R3 goes to the latest trouble', () => {
  const { c, v, game } = setup();
  const keep = game.buildingById(game.players[0].keep);
  c.jumpTo(700, 600);
  assert.ok(Math.abs(v.cam.y - 600) < 1);
  c.update(press('l3'), 1 / 60);
  assert.ok(Math.abs(v.cam.x - keep.x) < 1 && Math.abs(v.cam.y - keep.y) < 1);
  c.update(press('r3'), 1 / 60);
  assert.equal(lastToast(v), UI_WORDS.quiet);
  c.onEvents([{ type: 'alert', player: 0, kind: 'building', x: 400, y: 900 }, { type: 'alert', player: 1, kind: 'keep', x: 700, y: 160 }]);
  assert.equal(v.alerts.length, 1);
  assert.equal(lastToast(v), toast('building'));
  c.update(press('r3'), 1 / 60);
  assert.ok(Math.abs(v.cam.x - 400) < 1 && Math.abs(v.cam.y - 900) < 1);
});

test('RT on the minimap jumps the window there', () => {
  const { c, v } = setup();
  // TINY is 1400 x 1800, fit into a 170 x 170 box: the middle of the box is the middle of the map.
  cursorAt(c, 865, 95);
  assert.equal(v.hoverHud.type, 'minimap');
  c.update(press('rt'), 1 / 60);
  assert.ok(Math.abs(v.cam.x - 700) < 2 && Math.abs(v.cam.y - 900) < 2, `${v.cam.x}, ${v.cam.y}`);
  // A real minimap's toWorld is used when there is one.
  const game = createGame({ map: TINY, seed: 1, players: [{ slot: 0, faction: 'men', kind: 'human' }, { slot: 1, faction: 'men', kind: 'bot' }] });
  const asked = [];
  const mm = { toWorld: (rect, sx, sy) => { asked.push([rect, sx, sy]); return { x: 300, y: 500 }; } };
  const c2 = createController(game, { player: 0, device: 'pad0', rect: { x: 100, y: 50, w: 960, h: 540 }, hud: fakeHud(), minimap: mm });
  cursorAt(c2, 865, 95);
  c2.update(press('rt'), 1 / 60);
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0][0], { x: 880, y: 60, w: 170, h: 170 });
  assert.deepEqual([asked[0][1], asked[0][2]], [965, 145]);
  // 300 is too near the edge for a 960-wide window at zoom 0.8: it may look 200 past it, no more.
  assert.ok(Math.abs(c2.view.cam.x - (-200 + 480 / 0.8)) < 1e-6, `clamped near the map: ${c2.view.cam.x}`);
  assert.ok(Math.abs(c2.view.cam.y - 500) < 1e-6);
});

test('the left stick moves the window, and it stays near the map', () => {
  const { c, v } = setup();
  const x0 = v.cam.x;
  c.update({ move: { x: 1, y: 0 } }, 0.1);
  assert.ok(Math.abs(v.cam.x - (x0 + 1100 * 0.1 / v.cam.zoom)) < 1e-6 || v.cam.x > x0);
  for (let i = 0; i < 100; i++) c.update({ move: { x: -1, y: -1 } }, 0.1);
  const hw = v.rect.w / 2 / v.cam.zoom, hh = v.rect.h / 2 / v.cam.zoom;
  assert.ok(Math.abs(v.cam.x - (-200 + hw)) < 1e-6, `x ${v.cam.x}`);
  assert.ok(Math.abs(v.cam.y - (-200 + hh)) < 1e-6, `y ${v.cam.y}`);
  for (let i = 0; i < 100; i++) c.update({ move: { x: 1, y: 1 } }, 0.1);
  assert.ok(Math.abs(v.cam.x - (1400 + 200 - hw)) < 1e-6);
  assert.ok(Math.abs(v.cam.y - (1800 + 200 - hh)) < 1e-6);
});

test('the right stick moves the cursor, which stays in the window and pushes it along', () => {
  const { c, v } = setup();
  c.update({ aim: { x: 0.15, y: 0 } }, 0.1);
  const small = v.cursor.sx - 480;
  assert.ok(small > 0 && small < 10, `a light touch moves a little: ${small}`);
  c.update({ aim: { x: 1, y: 0 } }, 0.1);
  assert.ok(Math.abs(v.cursor.sx - 480 - small - 90) < 1e-6, 'a full push is 900 px a second');
  const camBefore = v.cam.x;
  for (let i = 0; i < 20; i++) c.update({ aim: { x: 1, y: 0 } }, 0.1);
  assert.equal(v.cursor.sx, v.rect.w);
  assert.ok(v.cam.x > camBefore, 'pushing on the edge scrolls');
  for (let i = 0; i < 200; i++) c.update({ aim: { x: 1, y: 1 } }, 0.1);
  assert.equal(v.cursor.sx, v.rect.w);
  assert.equal(v.cursor.sy, v.rect.h);
  const hw = v.rect.w / 2 / v.cam.zoom;
  assert.ok(v.cam.x <= 1400 + 200 - hw + 1e-6);
  // The world cursor matches the screen one.
  assert.ok(Math.abs(v.cursor.x - (v.cam.x + (v.cursor.sx - v.rect.w / 2) / v.cam.zoom)) < 1e-6);
});

test('the mouse moves the cursor only when it has moved, and clamps to the window', () => {
  const game = createGame({ map: TINY, seed: 1, players: [{ slot: 0, faction: 'men', kind: 'human' }, { slot: 1, faction: 'men', kind: 'bot' }] });
  const c = createController(game, { player: 0, device: 'kbm', rect: { x: 100, y: 100, w: 960, h: 540 }, hud: fakeHud() });
  const v = c.view;
  c.update({ pointer: { x: 400, y: 300, moved: true } }, 1 / 60);
  assert.deepEqual([v.cursor.sx, v.cursor.sy], [300, 200]);
  c.update({ pointer: { x: 400, y: 300, moved: false }, move: { x: 1, y: 0 } }, 0.2);
  assert.deepEqual([v.cursor.sx, v.cursor.sy], [300, 200], 'the cursor rides along with the window');
  c.update({ pointer: { x: 2000, y: 10, moved: true } }, 1 / 60);
  assert.deepEqual([v.cursor.sx, v.cursor.sy], [960, 0]);
  // A mouse resting on the very edge pushes the window.
  const x0 = v.cam.x;
  c.jumpTo(700, 900);
  const x1 = v.cam.x;
  c.update({ pointer: { x: 100 + 959, y: 300, moved: true } }, 1 / 60);
  c.update({ pointer: { x: 100 + 959, y: 300, moved: false } }, 0.1);
  assert.ok(v.cam.x > x1, `edge push ${x0} ${x1} ${v.cam.x}`);
});

test('in the intermission, left and right light a card, and RT or A takes it', () => {
  const { c, v, game, p, sounds } = setup();
  game.skipTo(2);
  assert.equal(game.phase, 'intermission');
  c.update(idle(), 1 / 60);
  assert.equal(v.pickIndex, 0);
  c.update({ nav: { right: true } }, 1 / 60);
  assert.equal(v.pickIndex, 1);
  c.update({ ...press('rb'), nav: { right: true } }, 1 / 60);
  assert.equal(v.pickIndex, 2, 'one step, even with the bumper and the stick at once');
  c.update(press('rb'), 1 / 60);
  assert.equal(v.pickIndex, 2, 'it stops at the end');
  c.update(press('lb'), 1 / 60);
  assert.equal(v.pickIndex, 1);
  const want = p.offers[1];
  c.update(press('a'), 1 / 60);
  assert.equal(p.picked, true);
  const picks = game.takeEvents().filter((e) => e.type === 'pick' && e.player === 0);
  assert.equal(picks[0].upgrade, want);
  assert.ok(sounds.includes('ui_pick'));
  // After picking, nothing more until the next round.
  c.update(press('rt'), 1 / 60);
  c.update({ nav: { left: true } }, 1 / 60);
  assert.equal(v.pickIndex, 1);
  assert.deepEqual(hintFor(v, game), []);
});

test('in the intermission, a gamepad\'s RT takes the lit card, wherever its cursor was left', () => {
  const { c, v, game, p } = setup();
  game.skipTo(2);
  // The cursor sits over the middle card, left there from the fight. The first card is lit.
  c.pointAt(game.map.width / 2, game.map.height / 2);
  v.cursor.sx = 120 + 250 + 50; v.cursor.sy = 200;
  c.update(idle(), 1 / 60);
  assert.equal(v.hoverHud && v.hoverHud.index, 1);
  assert.equal(v.pickIndex, 0);
  const want = p.offers[0];
  c.update(press('rt'), 1 / 60);
  assert.equal(p.upgrades[want], 1, 'the lit card, not the one under the cursor');
});

test('in the intermission, the mouse lights the card it is on, and a click takes it', () => {
  const { c, v, game, p } = setup();
  game.skipTo(3);
  cursorAt(c, 120 + 2 * 250 + 50, 200);
  assert.equal(v.pickIndex, 2);
  const want = p.offers[2];
  c.update(press('rt'), 1 / 60);
  assert.equal(p.picked, true);
  assert.equal(p.upgrades[want], 1);
});

test('refusals from the sim become toasts in plain words', () => {
  const { c, v, p } = setup({ factions: ['elves', 'orcs'], gold: 0 });
  aimAt(c, 700, 1000);
  c.update(press('rt'), 1 / 60);
  assert.equal(lastToast(v), refusal('empty', { party: null }));
  assert.match(lastToast(v), /^Nobody to send/);
  c.update(press('b'), 1 / 60);
  c.update(press('b'), 1 / 60);
  assert.equal(lastToast(v), refusal('empty', { party: 0 }));
  assert.equal(lastToast(v), 'Party B has nobody in it.');
  assert.equal(v.picker, null, 'a march refused as empty closes the picker, so LB and RB step through the cards again');
  assert.equal(v.party, null);
  c.arm('unit', 'archer');
  for (let i = 0; i < 6; i++) c.update(press('y'), 1 / 60);
  assert.equal(p.parties[1].reserve.length, 5, '200 Moonpetals buy five Longbows');
  assert.equal(lastToast(v), refusal('gold', { faction: 'elves' }));
  assert.equal(lastToast(v), 'Not enough Moonpetals.');
  assert.ok(v.toasts.length <= 3);
});

test('a full party and a full house say so', () => {
  const { c, v, game } = setup({ gold: 9000 });
  c.arm('unit', 'conscript');
  for (let i = 0; i < 13; i++) c.update(press('b'), 1 / 60);
  assert.equal(lastToast(v), refusal('full', { party: 0 }));
  assert.match(lastToast(v), /Party B/);
  for (let i = 0; i < 12; i++) c.update(press('y'), 1 / 60);
  for (let i = 0; i < 7; i++) c.update(press('x'), 1 / 60);
  assert.equal(game.players[0].pop, 30);
  assert.equal(lastToast(v), refusal('pop'));
});

test('flags, alerts, and toasts grow old and go; at most three toasts show', () => {
  const { c, v } = setup();
  c.onEvents([
    { type: 'order', player: 0, party: 1, x: 10, y: 20 },
    { type: 'order', player: 1, party: 1, x: 10, y: 20 },
    { type: 'alert', player: 0, kind: 'keep', x: 1, y: 2 },
  ]);
  assert.equal(v.flags.length, 1);
  assert.equal(v.alerts.length, 1);
  assert.equal(v.toasts.length, 1);
  assert.equal(v.toasts[0].text, toast('keep'));
  wait(c, 1);
  assert.ok(Math.abs(v.flags[0].t - 1) < 1e-9, 't is its age, counting up');
  wait(c, 1);
  assert.equal(v.flags.length, 1);
  wait(c, 0.6);
  assert.equal(v.flags.length, 0, `flags live ${LIFE.flag} s`);
  assert.equal(v.toasts.length, 1);
  wait(c, 1);
  assert.equal(v.toasts.length, 0, `toasts live ${LIFE.toast} s`);
  assert.equal(v.alerts.length, 1);
  wait(c, 2.5);
  assert.equal(v.alerts.length, 0, `alerts live ${LIFE.alert} s`);
  for (const text of ['one', 'two', 'three', 'four']) c.toast(text);
  assert.deepEqual(v.toasts.map((t) => t.text), ['two', 'three', 'four']);
  c.toast('two');
  assert.deepEqual(v.toasts.map((t) => t.text), ['three', 'four', 'two'], 'the same words again move to the front');
});

test('news for this player becomes a toast', () => {
  const { c, v, game } = setup();
  const say = (ev) => { c.onEvents([ev]); return lastToast(v); };
  const mid = game.zones.findIndex((z) => z.home === null);
  assert.equal(say({ type: 'captured', zone: mid, player: 0, from: null }), toast('captured', { zone: 'The Middle' }));
  assert.equal(say({ type: 'captured', zone: mid, player: 1, from: 0 }), toast('lostZone', { zone: 'The Middle' }));
  assert.equal(say({ type: 'razed', owner: 0, kind: 'tower', building: 9 }), toast('razed', { name: 'Watch Tower' }));
  assert.equal(say({ type: 'round_start', round: 4 }), toast('roundStart', { round: 4, rounds: game.rounds }));
  assert.equal(say({ type: 'exiled', player: 0, host: 1 }), toast('exiled'));
  assert.equal(say({ type: 'exiled', player: 1, host: 0 }), toast('host', { name: 'Bot 2' }));
  const n = v.toasts.length;
  c.onEvents([{ type: 'captured', zone: mid, player: 1, from: null }, { type: 'razed', owner: 1, kind: 'mine' }, null, 7, { nonsense: true }]);
  assert.equal(v.toasts.length, n, 'other people\'s news is not ours');
});

test('the action coming back makes a toast', () => {
  const { c, v, p } = setup({ factions: ['dwarves', 'men'] });
  p.action.cooldown = 0.01;
  c.update(idle(), 1 / 60);
  p.action.cooldown = 0;
  c.update(idle(), 1 / 60);
  assert.equal(lastToast(v), toast('ready', { name: 'Earthshaker' }));
});

test('the hint line says what the buttons do right now', () => {
  const { c, v, game, p } = setup({ factions: ['elves', 'orcs'] });
  const line = () => hintFor(v, game).map((h) => `[${h.buttons.join('][')}] ${h.text}`).join('   ');
  p.action.cooldown = 0;
  aimAt(c, 700, 1100);
  assert.equal(line(), '[rt] Send everyone here   [b][y][x] Pick a party   [a] Arrow Storm   [lb][rb] Pick a card');
  c.arm('building', 'tower');
  aimAt(c, game.spots[0].x, game.spots[0].y);
  assert.equal(line(), '[rt] Build a Lookout Bough here   [lt] Put it away   [lb][rb] Other cards');
  aimAt(c, 300, 300);
  assert.match(line(), /^\[rt\] Point at a glowing spot/);
  c.arm('unit', 'conscript');
  assert.match(line(), /^\[b\]\[y\]\[x\] Add a Glade Guard to that party {3}\[lt\] Put it away/);
  c.update(press('lt'), 1 / 60);
  c.update(press('b'), 1 / 60);
  aimAt(c, 700, 1100);
  assert.equal(line(), '[b] March   [lb][rb] Change the road   [rt] Go to the cursor   [lt] Never mind');
  c.update(press('lt'), 1 / 60);
  assert.match(line(), /^\[rt\] Send party B here {3}\[b\] Pick a road {3}\[lt\] Let go of party B/);
  // Ranks say what to drop first.
  for (const h of hintFor(v, game)) assert.equal(typeof h.rank, 'number');
  p.action.cooldown = 10;
  c.update(press('lt'), 1 / 60);
  assert.match(line(), /\[a\] Arrow Storm soon/);
});

test('the Men see Men words in the hint line', () => {
  const { c, v, game } = setup({ factions: ['men', 'orcs'] });
  c.arm('building', 'tower');
  aimAt(c, game.spots[0].x, game.spots[0].y);
  assert.equal(hintFor(v, game)[0].text, 'Build a Watch Tower here');
  c.arm('unit', 'conscript');
  assert.equal(hintFor(v, game)[0].text, 'Add a Militia to that party');
});

test('a knocked-out player can look around, and nothing throws', () => {
  const game = createGame({
    map: MAPS.snow, seed: 4,
    players: MAPS.snow.slots.map((s, i) => ({ slot: i, faction: ['men', 'orcs', 'elves'][i], kind: 'human' })),
  });
  const c = createController(game, { player: 0, device: 'pad1', rect: RECT, hud: fakeHud() });
  c.arm('unit', 'conscript');
  c.update(press('b'), 1 / 60);
  raze(game, game.buildingById(game.players[0].keep), 1);
  game.step(1 / 60);
  assert.equal(game.players[0].alive, false);
  assert.equal(game.phase, 'fight');
  c.onEvents(game.takeEvents());
  const v = c.view;
  assert.equal(lastToast(v), toast('eliminated'));
  const all = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'l3', 'r3', 'up', 'down', 'left', 'right', 'start', 'back'];
  for (let i = 0; i < 30; i++) c.update({ ...press(...all), move: { x: 1, y: 0.5 }, aim: { x: -1, y: 1 }, nav: { left: true } }, 1 / 30);
  assert.equal(v.out, true);
  assert.equal(v.armed, null);
  assert.equal(v.picker, null);
  assert.equal(hintFor(v, game)[0].text, refusal('dead'));
  assert.equal(game.takeEvents().filter((e) => e.type === 'denied').length, 0, 'no commands were tried');
  // In the intermission too.
  game.skipTo('intermission');
  for (let i = 0; i < 5; i++) c.update({ ...press(...all), nav: { right: true } }, 1 / 30);
});

test('an exiled player still plays', () => {
  const game = createGame({
    map: MAPS.meadow, seed: 4,
    players: MAPS.meadow.slots.map((s, i) => ({ slot: i, faction: 'orcs', kind: i < 2 ? 'human' : 'bot' })),
  });
  game.grant(0, 500);
  const c = createController(game, { player: 0, device: 'kbm', rect: RECT, hud: fakeHud() });
  raze(game, game.buildingById(game.players[0].keep), 2);
  game.step(1 / 60);
  c.onEvents(game.takeEvents());
  assert.equal(game.players[0].exiled, true);
  c.arm('unit', 'conscript');
  c.update(press('b'), 1 / 60);
  assert.equal(game.players[0].parties[0].reserve.length, 1);
  c.update(press('l3'), 1 / 60);
  const host = game.buildingById(game.players[0].home);
  assert.ok(Math.hypot(c.view.cam.x - host.x, c.view.cam.y - host.y) < 400, 'L3 goes to the keep we sleep at');
});

test('when the game is over, the buttons do nothing', () => {
  const { c, v, game, p } = setup();
  raze(game, game.buildingById(game.players[1].keep), 0);
  game.step(1 / 60);
  assert.equal(game.phase, 'over');
  c.arm('unit', 'conscript');
  c.update(press('b'), 1 / 60);
  c.update(press('rt'), 1 / 60);
  c.update(press('a'), 1 / 60);
  assert.equal(p.parties[0].reserve.length, 0);
  assert.equal(v.armed, null);
  assert.deepEqual(hintFor(v, game), []);
});

test('two buttons in one frame make sense, and junk input does not throw', () => {
  const { c, v, p } = setup();
  c.update({ ...press('rb', 'b') }, 1 / 60); // RB arms the barracks card; B then opens B's picker
  assert.equal(v.armed, null);
  assert.equal(v.picker.party, 0);
  for (const junk of [undefined, null, {}, { move: null }, { move: { x: NaN, y: 'x' } }, { pointer: { x: NaN } }, { pressed: { rt: true } }]) {
    c.update(junk, 1 / 60);
    c.update(junk, NaN);
    c.update(junk, -1);
  }
  assert.ok(Number.isFinite(v.cam.x) && Number.isFinite(v.cam.y) && Number.isFinite(v.cursor.x));
  assert.equal(p.alive, true);
});

test('setRect keeps the cursor in the window and the camera near the map', () => {
  const { c, v } = setup();
  cursorAt(c, 900, 500);
  c.setRect({ x: 640, y: 360, w: 640, h: 360 });
  assert.deepEqual(v.rect, { x: 640, y: 360, w: 640, h: 360 });
  assert.ok(v.cursor.sx <= 640 && v.cursor.sy <= 360);
  assert.equal(v.cursor.sx, 600);
  assert.equal(v.cursor.sy, 500 * 360 / 540);
});

test('sounds: a move for a change, a pick for a pick, and a back for a cancel', () => {
  const { c, sounds } = setup();
  c.update(press('rb'), 1 / 60);
  assert.deepEqual(sounds, ['ui_move']);
  c.update(press('lt'), 1 / 60);
  assert.deepEqual(sounds, ['ui_move', 'ui_back']);
  c.update(press('b'), 1 / 60);
  assert.deepEqual(sounds, ['ui_move', 'ui_back', 'ui_pick']);
  // No sfx given: nothing breaks.
  const game = createGame({ map: TINY, seed: 1, players: [{ slot: 0, faction: 'men', kind: 'human' }, { slot: 1, faction: 'men', kind: 'bot' }] });
  const quiet = createController(game, { player: 0, rect: RECT });
  quiet.update(press('rb'), 1 / 60);
  quiet.update(press('rt'), 1 / 60);
  assert.equal(quiet.view.device, 'kbm');
});

test('a controller with no HUD still plays from the map', () => {
  const game = createGame({ map: TINY, seed: 1, players: [{ slot: 0, faction: 'men', kind: 'human' }, { slot: 1, faction: 'men', kind: 'bot' }] });
  game.grant(0, 500);
  const c = createController(game, { player: 0, device: 'pad0', rect: RECT });
  c.arm('building', 'mine');
  aimAt(c, game.spots[2].x, game.spots[2].y);
  c.update(press('rt'), 1 / 60);
  assert.equal(game.buildingById(game.spots[2].building).kind, 'mine');
});

// ------------------------------------------------------------------------------------------------
// The spectator
// ------------------------------------------------------------------------------------------------

test('the spectator drifts toward a fight, and never snaps', () => {
  const game = createGame({ map: MAPS.meadow, seed: 5, players: MAPS.meadow.slots.map((s, i) => ({ slot: i, faction: 'men', kind: 'bot' })) });
  const s = createSpectator(game, { rect: { x: 0, y: 0, w: 1600, h: 900 } });
  const v = s.view;
  assert.equal(v.player, null);
  assert.equal(v.armed, null);
  assert.deepEqual(v.toasts, []);
  // A scuffle in the far corner: blue and red, close together.
  const fx = 2900, fy = 600;
  for (let i = 0; i < 6; i++) spawnUnit(game, 0, 'conscript', fx - 40 + i * 6, fy + i * 4, {});
  for (let i = 0; i < 6; i++) spawnUnit(game, 2, 'conscript', fx + 40 + i * 6, fy - i * 4, {});
  const d0 = Math.hypot(v.cam.x - fx, v.cam.y - fy);
  let last = { x: v.cam.x, y: v.cam.y }, biggest = 0;
  for (let i = 0; i < 60 * 8; i++) {
    s.update(1 / 60);
    biggest = Math.max(biggest, Math.hypot(v.cam.x - last.x, v.cam.y - last.y));
    last = { x: v.cam.x, y: v.cam.y };
  }
  const d1 = Math.hypot(v.cam.x - fx, v.cam.y - fy);
  assert.ok(d1 < d0 * 0.4, `closer: ${d0.toFixed(0)} -> ${d1.toFixed(0)}`);
  assert.ok(biggest < 12, `no frame moved more than a few px: ${biggest.toFixed(2)}`);
  assert.ok(v.cam.zoom > 0.3 && v.cam.zoom <= 1);
});

test('the spectator tours the keeps on a quiet map, and copes with an empty one', () => {
  const game = createGame({ map: TINY, seed: 1, players: [{ slot: 0, faction: 'men', kind: 'bot' }, { slot: 1, faction: 'men', kind: 'bot' }] });
  const s = createSpectator(game, { rect: RECT });
  for (let i = 0; i < 60 * 20; i++) s.update(1 / 60);
  assert.equal(s.goal.why, 'tour');
  assert.ok(Number.isFinite(s.view.cam.x));
  // Nothing at all on the map.
  game.buildings.length = 0;
  game.units.length = 0;
  s.onEvents([{ type: 'hit', x: 5, y: 5 }, null, { type: 'death' }]);
  for (let i = 0; i < 200; i++) s.update(1 / 30);
  s.setRect({ x: 0, y: 0, w: 640, h: 360 });
  s.update(NaN);
  assert.ok(Number.isFinite(s.view.cam.x) && Number.isFinite(s.view.cam.y) && Number.isFinite(s.view.cam.zoom));
  assert.equal(hintFor(s.view, game).length, 0);
});

test('the spectator follows a marching party when nobody is fighting', () => {
  const game = createGame({ map: MAPS.desert, seed: 5, players: MAPS.desert.slots.map((s, i) => ({ slot: i, faction: 'orcs', kind: 'bot' })) });
  game.grant(1, 1000);
  for (let i = 0; i < 6; i++) game.command(1, { type: 'recruit', unit: 'conscript', party: 0 });
  game.command(1, { type: 'march', party: 0, route: game.routesFor(1)[0].id });
  const s = createSpectator(game, { rect: RECT });
  for (let i = 0; i < 60 * 6; i++) { game.step(1 / 60); s.update(1 / 60); }
  assert.equal(s.goal.why, 'march');
});

// ------------------------------------------------------------------------------------------------
// The HUD, in Node: its layout, and a draw of every state through a fake canvas that writes down
// every font it is asked for.
// ------------------------------------------------------------------------------------------------

import { createHud, hudScale } from '../src/ui/hud.js';
import { drawGlyph, glyphWidth } from '../src/ui/glyphs.js';

function fakeCtx() {
  const fonts = [];
  const texts = [];
  let font = '10px serif';
  const target = {
    get font() { return font; },
    set font(f) { font = f; fonts.push(f); },
    measureText: (str) => ({ width: String(str).length * parseFloat(font.match(/(\d+(\.\d+)?)px/)[1]) * 0.55 }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    fillText: (str, x, y) => { texts.push({ str: String(str), x, y, font }); if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(`text at ${x}, ${y}`); },
  };
  const ctx = new Proxy(target, {
    get(t, k) { if (k in t) return t[k]; return typeof k === 'string' && /^[a-z]/.test(k) ? () => {} : undefined; },
    set(t, k, v) { if (k === 'font') t.font = v; else t[k] = v; return true; },
  });
  return { ctx, fonts, texts };
}
const pxOf = (f) => parseFloat(f.match(/(\d+(\.\d+)?)px/)[1]);
const overlap = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (r, W, H) => r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= W + 0.01 && r.y + r.h <= H + 0.01;
const SIZES = [[640, 360], [800, 900], [960, 540], [1280, 720], [1920, 1080]];

test('the HUD layout fits every window size, with nothing on top of anything else', () => {
  for (const mapId of ['meadow', 'volcano', 'desert']) {
    const map = MAPS[mapId];
    const game = createGame({ map, seed: 1, players: map.slots.map((s, i) => ({ slot: i, faction: 'dwarves', kind: i === 0 ? 'human' : 'bot' })) });
    const hud = createHud();
    for (const [W, H] of SIZES) {
      const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud });
      const L = hud.layout(c.view, game);
      assert.equal(L.scale, hudScale({ w: W, h: H }));
      const named = { panel: L.panel, dock: L.dock, top: L.top, money: L.money, minimap: L.minimap, hint: L.hint };
      for (const [k, r] of Object.entries(named)) assert.ok(inside(r, W, H), `${mapId} ${W}x${H}: ${k} is inside`);
      const keys = Object.keys(named);
      for (let i = 0; i < keys.length; i++) {
        for (let j = i + 1; j < keys.length; j++) assert.ok(!overlap(named[keys[i]], named[keys[j]]), `${mapId} ${W}x${H}: ${keys[i]} and ${keys[j]} overlap`);
      }
      assert.equal(L.cards.length, 12);
      for (const card of L.cards) assert.ok(card.x >= L.panel.x && card.x + card.w <= L.panel.x + L.panel.w + 0.01, 'cards sit in the panel');
      assert.deepEqual(L.parties.map((p) => p.party), [0, 1, 2]);
      for (const r of [...L.parties, L.action]) assert.ok(inside(r, W, H) && r.x >= L.dock.x - 0.01, 'badges sit in the dock');
      for (const u of L.upgrades) {
        assert.ok(inside(u, W, H), `${W}x${H}: upgrade card inside`);
        assert.ok(!overlap(u, L.top) && !overlap(u, L.hint), `${W}x${H}: upgrade cards clear of the top bar and the hint`);
      }
    }
  }
});

test('the HUD draws every state without throwing, and its text is never too small', () => {
  const map = MAPS.meadow;
  const game = createGame({ map, seed: 2, players: map.slots.map((s, i) => ({ slot: i, faction: ['woodland', 'elementals', 'orcs', 'dwarves'][i], kind: i < 2 ? 'human' : 'bot' })) });
  game.grant(0, 3000);
  game.unlock(0, 'all');
  const hud = createHud();
  const states = [
    (c) => c.arm('building', 'tower'),
    (c) => c.arm('unit', 'bear'),
    (c) => c.openPartyPicker(1),
    (c) => { c.view.party = 2; c.toast('Somebody is on your lawn.'); c.toast('Plus 50 Acorns.'); c.toast('A really quite long toast, to see what happens when it is long.'); },
    (c) => { c.view.aiming = true; c.view.hoverHud = { type: 'card', kind: 'unit', key: 'skunk', locked: false }; },
    (c) => { c.view.hoverHud = { type: 'party', party: 0 }; game.players[0].parties[0].reserve.push('bear', 'skunk', 'ent', 'conscript'); },
  ];
  for (const [W, H] of SIZES) {
    for (const make of states) {
      const c = createController(game, { player: 0, device: W > 900 ? 'kbm' : 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud });
      make(c);
      const { ctx, fonts, texts } = fakeCtx();
      hud.draw(ctx, c.view, game, 1.5, { views: [c.view], deviceKind: c.view.deviceKind });
      assert.ok(texts.length > 10, 'it drew some words');
      const small = Math.min(...fonts.map(pxOf));
      assert.ok(small >= 10, `${W}x${H}: smallest text is ${small} px`);
      if (W >= 960 && H >= 540) assert.ok(small >= 13, `${W}x${H}: smallest text is ${small} px`);
    }
  }
  // The intermission, an exile, the end, and a spectator, at the smallest and the usual size.
  const spectator = createSpectator(game, { rect: { x: 0, y: 0, w: 640, h: 360 } });
  for (const [W, H] of [[640, 360], [960, 540]]) {
    const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud });
    const draw = (view, opts = {}) => {
      const { ctx, fonts, texts } = fakeCtx();
      hud.draw(ctx, view, game, 3, opts);
      const small = Math.min(...fonts.map(pxOf));
      assert.ok(small >= (W >= 960 ? 13 : 10), `${W}x${H}: smallest text is ${small} px`);
      return texts.map((t) => t.str);
    };
    spectator.setRect({ x: 0, y: 0, w: W, h: H });
    const watched = draw(spectator.view, { audio: { nowPlaying: () => ({ title: 'Thaw My Drawbridge' }) } });
    assert.ok(watched.includes('Now playing: Thaw My Drawbridge'));
    assert.ok(watched.some((t) => /^Round 1 of 10/.test(t)));
    assert.ok(!watched.some((t) => /home$/.test(t)), 'a spectator sees no party badges');
    void draw(c.view, { audio: { nowPlaying: () => { throw new Error('no band'); } } });
  }
  game.skipTo(2);
  const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: 640, h: 360 }, hud });
  c.update({}, 1 / 60);
  let { ctx, texts } = fakeCtx();
  hud.draw(ctx, c.view, game, 0);
  assert.ok(texts.some((t) => t.str === 'Round 1 is over. Pick one.'));
  assert.ok(texts.some((t) => /seconds left$/.test(t.str)));
  game.command(0, { type: 'pick', index: 0 });
  ({ ctx, texts } = fakeCtx());
  hud.draw(ctx, c.view, game, 0);
  assert.ok(texts.some((t) => t.str.startsWith('Waiting for the others.')));
  assert.ok(texts.some((t) => t.str.startsWith('Player 2')), 'names who is still thinking');
  game.skipTo('fight');
  raze(game, game.buildingById(game.players[0].keep), 2);
  game.step(1 / 60);
  ({ ctx, texts } = fakeCtx());
  hud.draw(ctx, c.view, game, 0);
  assert.ok(texts.some((t) => t.str === 'On the couch'));
  raze(game, game.buildingById(game.players[1].keep), 2);
  game.step(1 / 60);
  assert.equal(game.phase, 'over');
  ({ ctx, texts } = fakeCtx());
  hud.draw(ctx, c.view, game, 0);
  assert.ok(texts.some((t) => t.str === 'You lose.'));
  // Junk never throws.
  hud.draw(null, c.view, game, 0);
  hud.draw(fakeCtx().ctx, null, game, 0);
  hud.draw(fakeCtx().ctx, { ...c.view, cursor: { sx: NaN, sy: NaN } }, game, NaN, null);
});

test('button pictures: every button, both kinds of device, a width that matches', () => {
  const names = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'l3', 'r3', 'up', 'down', 'left', 'right', 'start', 'back', 'move', 'aim', 'dpad', 'leftright', 'updown', 'nonsense'];
  for (const kind of ['pad', 'kbm']) {
    for (const b of names) {
      const { ctx, fonts } = fakeCtx();
      const w = drawGlyph(ctx, kind, b, 10, 20, 24);
      assert.ok(w > 0 && Number.isFinite(w), `${kind} ${b}`);
      assert.ok(Math.abs(w - glyphWidth(kind, b, 24)) < 0.01 || kind === 'kbm', `${kind} ${b}: drawn ${w}, said ${glyphWidth(kind, b, 24)}`);
      for (const f of fonts) assert.ok(pxOf(f) >= 10, `${kind} ${b}: ${f}`);
    }
  }
  assert.ok(glyphWidth('kbm', 'a', 24) > glyphWidth('kbm', 'b', 24), 'Space is wider than 1');
  assert.ok(glyphWidth('pad', 'lb', 24) > glyphWidth('pad', 'b', 24), 'a bumper is wider than a face button');
  assert.equal(drawGlyph(null, 'pad', 'a', 0, 0, 24), 0);
  assert.equal(drawGlyph(fakeCtx().ctx, 'pad', 'a', NaN, 0, 24), 0);
});
