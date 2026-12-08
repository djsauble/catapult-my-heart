// The human at the controls: every line of SPEC 7.2, with hand-made input states and a fake HUD
// whose layout we choose. A real game runs underneath, on the tiny test map.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, raze, spawnUnit } from '../src/sim/game.js';
import { pointAlong } from '../src/sim/nav.js';
import { TINY, TINY_DEN, LONG } from './helpers/tinymap.mjs';
import { MAPS, MAP_ORDER } from '../src/sim/maps.js';
import {
  createController, createSpectator, rtMeaning, hintFor, cardList, glyphKind, colorName, partyLabel, barracksRoad, superIdle, LIFE, ZOOMS, UI_WORDS, HINT_WORDS,
} from '../src/ui/controller.js';
import { refusal, toast, HAZARDS, LOBBY, MODE_WORDS } from '../src/words.js';
import { FACTIONS, FACTION_ORDER, UPGRADE_ORDER, RULES } from '../src/sim/config.js';
import { padStyle, buttonWord } from '../src/ui/glyphs.js';

const FACTIONS_MEN = FACTIONS.men;

const RECT = { x: 0, y: 0, w: 960, h: 540 };

// A frame where these buttons went down.
function press(...names) {
  const on = Object.fromEntries(names.map((n) => [n, true]));
  return { pressed: on, held: on };
}
const idle = () => ({});

// A HUD layout we control: sixteen cards along the bottom left (six buildings over ten units),
// three badges and the action button along the bottom right, the super's badge over the action
// once its card is taken, a minimap in the top right, and three upgrade cards in the middle.
function fakeHud() {
  const cards = [];
  return {
    calls: 0,
    layout(view, game) {
      this.calls++;
      cards.length = 0;
      const list = cardList(game, view.player);
      const buildings = list.filter((c) => c.kind === 'building').length;
      list.forEach((c, i) => {
        const row = c.kind === 'building' ? 0 : 1;
        const col = c.kind === 'building' ? i : i - buildings;
        cards.push({ kind: c.kind, key: c.key, locked: c.locked, x: 10 + col * 50, y: 400 + row * 60, w: 46, h: 56 });
      });
      const p = game.players[view.player];
      return {
        scale: 1,
        cards: [...cards],
        parties: [0, 1, 2].map((party) => ({ party, x: 600 + party * 80, y: 440, w: 74, h: 90 })),
        action: { x: 850, y: 440, w: 100, h: 90 },
        super: p && p.super && p.super.unlocked ? { x: 850, y: 340, w: 100, h: 90 } : null,
        minimap: { x: 780, y: 10, w: 170, h: 170 },
        panel: { x: 0, y: 390, w: 520, h: 150 },
        upgrades: [0, 1, 2].map((index) => ({ index, x: 120 + index * 250, y: 150, w: 220, h: 240 })),
      };
    },
  };
}

function setup({ factions = ['men', 'orcs'], map = TINY, gold = 2000, sfx, coach = false, device = 'pad0' } = {}) {
  const game = createGame({
    map, seed: 3,
    players: map.slots.map((s, i) => ({ slot: i, faction: factions[i % factions.length], kind: i === 0 ? 'human' : 'bot' })),
  });
  if (gold) game.grant(0, gold);
  const hud = fakeHud();
  const sounds = [];
  const c = createController(game, { player: 0, device, rect: { ...RECT }, hud, sfx: sfx || ((n) => sounds.push(n)), coach });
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
  for (let i = 0; i < 7; i++) { c.update(press('rb'), 1 / 60); seen.push(v.armed.key); }
  // Men start with barracks, tower, mine, the wall, Militia, and Bowman. The Market, the Snack Bar,
  // the Veteran, the Wizard, and the rest are locked. The first press lands on the first unit, so
  // "RB, then B" buys somebody.
  assert.deepEqual(seen, ['conscript', 'archer', 'barracks', 'tower', 'mine', 'wall', 'conscript']);
  c.update(press('lb'), 1 / 60);
  assert.equal(v.armed.key, 'wall');
  c.update(press('left'), 1 / 60);
  assert.equal(v.armed.key, 'mine');
  c.update(press('right'), 1 / 60);
  assert.equal(v.armed.key, 'wall');
  assert.equal(v.armed.kind, 'building');
  assert.ok(sounds.filter((s) => s === 'ui_move').length >= 10);
});

test('with a card put away, the next step starts from it once somebody is in a party', () => {
  const { c, v, p } = setup();
  c.arm('building', 'tower');
  c.update(press('lt'), 1 / 60);
  c.update(press('rb'), 1 / 60);
  assert.equal(v.armed.key, 'conscript', 'every party is empty: the first step is still a unit');
  c.update(press('b'), 1 / 60);
  assert.equal(p.parties[0].reserve.length, 1);
  c.arm('building', 'tower');
  c.update(press('lt'), 1 / 60);
  c.update(press('rb'), 1 / 60);
  assert.equal(v.armed.key, 'tower', 'now it lands on the card last held');
});

test('an unlocked card joins the steps once it is unlocked', () => {
  const { c, v, game } = setup();
  game.unlock(0, 'special');
  c.update(press('lb'), 1 / 60);
  assert.equal(v.armed.key, 'conscript');
  c.update(press('lb'), 1 / 60);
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
  // A build that works clears the refusal, and the spot just built on reads as ours, not as trouble.
  c.arm('building', 'mine');
  aimAt(c, game.spots[0].x, game.spots[0].y);
  c.update(press('rt'), 1 / 60);
  assert.equal(v.toasts.filter((t) => t.kind === 'no').length, 0, 'the old "point at a glowing spot" is gone');
  aimAt(c, game.spots[0].x, game.spots[0].y);
  assert.deepEqual(rtMeaning(v, game), { kind: 'nospot', why: 'mine' });
  assert.equal(hintFor(v, game)[0].text, 'Point at another glowing spot');
  c.update(press('rt'), 1 / 60);
  assert.equal(lastToast(v), UI_WORDS.mine);
  // Somebody else's building on a spot is "taken".
  game.spots[0].building = game.buildingById(game.players[1].keep).id;
  c.pointAt(game.spots[0].x, game.spots[0].y);
  assert.deepEqual(rtMeaning(v, game), { kind: 'nospot', why: 'taken' });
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
  c.arm('unit', 'conscript');
  c.update(press('b'), 1 / 60);
  c.update(press('x'), 1 / 60);
  c.update(press('lt'), 1 / 60);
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

test('LT puts away one thing per press: the card, then the picker (and its party), then the party', () => {
  const { c, v, sounds } = setup();
  c.arm('unit', 'conscript');
  c.update(press('b'), 1 / 60);
  c.update(press('lt'), 1 / 60);
  sounds.length = 0;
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
  // One press of B picked the party and opened its roads, so one press of LT lets both go.
  c.update(press('lt'), 1 / 60);
  assert.equal(v.picker, null);
  assert.equal(v.party, null);
  // A party picked with no picker open (after an order) is let go by itself.
  v.party = 1;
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
  cursorAt(c, 10 + 8 * 50 + 10, 470); // the ninth unit card: Knight, locked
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
  // The same roads a party marches, by the same names.
  assert.deepEqual(v.picker.options.map((o) => o.id), game.routesFor(0).map((r) => r.id));
  assert.deepEqual(v.picker.options.map((o) => o.name), ['the Middle', 'the Long Way']);
  assert.deepEqual(v.picker.options.map((o) => o.target), [1, 1]);
  assert.ok(v.picker.options[0].points.length > 2, 'the road its troops would walk');
  assert.deepEqual(v.picker.options[1].points, game.nav.joinRoute(game.routesFor(0)[1], b).points, 'drawn from the barracks, as its troops will walk it');
  assert.equal(v.picker.index, 0, 'starts on the road its troops take now');
  c.update(press('rt'), 1 / 60);
  assert.equal(v.picker, null);
  assert.deepEqual(b.assign, { mode: 'route', target: 1, route: 'r0_0' });
  assert.ok(sounds.includes('ui_pick'));
  // RB steps to the long way round, and RT sends them down it.
  c.update(press('rt'), 1 / 60);
  c.update(press('rb'), 1 / 60);
  assert.equal(v.picker.index, 1);
  c.update(press('rt'), 1 / 60);
  assert.deepEqual(b.assign, { mode: 'route', target: 1, route: 'r0_1' });
  assert.deepEqual(b.path, game.nav.joinRoute(game.routesFor(0)[1], b).points, 'the line drawn is the line they walk');
  // Opened again, it starts on that road.
  c.update(press('rt'), 1 / 60);
  assert.equal(v.picker.index, 1);
  c.update(press('lt'), 1 / 60);
  c.update(press('rt'), 1 / 60);
  assert.equal(v.picker.kind, 'barracks');
  c.update(press('y'), 1 / 60);
  assert.equal(v.picker, null);
  assert.deepEqual(b.assign, { mode: 'party', party: 1 });
  assert.equal(v.party, null, 'feeding a party does not pick it');
});

test('the barracks picker steps through every road a party could march, to every enemy', () => {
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
  assert.deepEqual(v.picker.options.map((o) => o.id), game.routesFor(0).map((r) => r.id));
  assert.deepEqual([...new Set(v.picker.options.map((o) => o.target))].sort(), [2, 3]);
  assert.equal(v.picker.options[v.picker.index].target, b.assign.target, 'it starts on a road to the keep they go to now');
  assert.equal(v.picker.options[v.picker.index].id, barracksRoad(game, 0, b).id);
  const first = v.picker.index;
  c.update(press('rb'), 1 / 60);
  assert.notEqual(v.picker.index, first);
  const other = v.picker.options[v.picker.index];
  c.update(press('rt'), 1 / 60);
  assert.deepEqual(b.assign, { mode: 'route', target: other.target, route: other.id });
  assert.equal(lastToast(v), UI_WORDS.barracksDown('Barracks', other.name, colorName(game, other.target)));
});

test('on the desert a barracks can send its troops the long way round, down the Noodle', () => {
  const map = MAPS.desert;
  const game = createGame({ map, seed: 4, players: map.slots.map((s, i) => ({ slot: i, faction: 'dwarves', kind: i === 0 ? 'human' : 'bot' })) });
  game.grant(0, 1000);
  const c = createController(game, { player: 0, device: 'pad0', rect: RECT, hud: fakeHud(), coach: false });
  const v = c.view;
  const home = game.zones.find((z) => z.home === 0);
  assert.ok(game.command(0, { type: 'build', kind: 'barracks', spot: home.spots[0] }).ok);
  const b = game.buildingById(game.spots[home.spots[0]].building);
  for (let i = 0; i < 5 * 60; i++) game.step(1 / 60);
  c.onEvents(game.takeEvents());
  const roads = game.routesFor(0);
  assert.equal(roads.length, 3, 'one keep, three roads to it');
  const noodle = roads.find((r) => r.name === 'the Noodle');
  assert.ok(noodle);
  aimAt(c, b.x, b.y);
  c.update(press('rt'), 1 / 60);
  assert.equal(v.picker.kind, 'barracks');
  assert.match(lineOf(v, game), /\[lb\]\[rb\] Change the road/);
  while (v.picker.options[v.picker.index].id !== noodle.id) c.update(press('rb'), 1 / 60);
  c.update(press('rt'), 1 / 60);
  assert.deepEqual(b.assign, { mode: 'route', target: 1, route: noodle.id });
  assert.equal(lastToast(v), `Your Mead Hall sends its troops down the Noodle, to ${colorName(game, 1)}.`);
  const mid = pointAlong(noodle.points, noodle.length / 2, noodle.cum);
  assert.ok(b.path.some((q) => Math.hypot(q.x - mid.x, q.y - mid.y) < 30), 'its troops will walk the whole winding way');
  assert.equal(barracksRoad(game, 0, b), noodle);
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
  assert.equal(lastToast(v), UI_WORDS.emptyParty('B', 'B'));
  assert.equal(lastToast(v), 'Party B has nobody in it. Pick a unit card, then press B.');
  assert.equal(v.picker, null, 'an empty party opens no roads, so LB and RB still step through the cards');
  assert.equal(v.party, null);
  // Opened anyway (by a tool), a march refused as empty closes the picker.
  c.openPartyPicker(0);
  c.update(press('b'), 1 / 60);
  assert.equal(lastToast(v), refusal('empty', { party: 0 }));
  assert.equal(v.picker, null);
  assert.equal(v.party, null);
  c.arm('unit', 'archer');
  for (let i = 0; i < 7; i++) c.update(press('y'), 1 / 60);
  assert.equal(p.parties[1].reserve.length, 6, '200 Moonpetals buy six Longbows');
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
  // Riders are pop 2, so two more reserves of them fill the cap of 50, and one more is too many.
  game.unlock(0, 'cavalry');
  c.arm('unit', 'cavalry');
  for (let i = 0; i < 12; i++) c.update(press('y'), 1 / 60);
  for (let i = 0; i < 8; i++) c.update(press('x'), 1 / 60);
  assert.equal(game.players[0].pop, 50);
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
  say({ type: 'exiled', player: 0, host: 1 });
  assert.deepEqual(v.toasts.slice(-2).map((t) => t.text), [toast('exiled'), UI_WORDS.couch('Red')]);
  assert.equal(say({ type: 'exiled', player: 1, host: 0 }), toast('host', { name: 'Red' }), 'people are called by their color');
  const n = v.toasts.length;
  c.onEvents([{ type: 'captured', zone: mid, player: 1, from: null }, { type: 'razed', owner: 1, kind: 'mine' }, null, 7, { nonsense: true }]);
  assert.equal(v.toasts.length, n, 'other people\'s news is not ours');
});

test('the action coming back makes a toast and a sound', () => {
  const { c, v, p, sounds } = setup({ factions: ['dwarves', 'men'] });
  p.action.cooldown = 0.01;
  c.update(idle(), 1 / 60);
  p.action.cooldown = 0;
  c.update(idle(), 1 / 60);
  assert.equal(lastToast(v), toast('ready', { name: 'Earthshaker' }));
  assert.ok(sounds.includes('ready'));
});

// ------------------------------------------------------------------------------------------------
// What the reviewers found: a first game, the hint line, and news that was missing
// ------------------------------------------------------------------------------------------------

const lineOf = (v, game) => hintFor(v, game).map((h) => `[${h.buttons.join('][')}] ${h.text}`).join('   ');
const some = (n, key = 'conscript') => (c) => { c.arm('unit', key); for (let i = 0; i < n; i++) c.update(press('b'), 1 / 60); c.update(press('lt'), 1 / 60); };

test('the first-game coach says three things, once each, and stops after the first march', () => {
  const { c, v, p } = setup({ coach: true });
  wait(c, 2.9);
  assert.equal(v.toasts.length, 0, 'it waits a moment first');
  wait(c, 0.2);
  assert.equal(lastToast(v), UI_WORDS.coachCard('RB', 'Militia'));
  assert.equal(v.toasts[v.toasts.length - 1].life, LIFE.coach);
  c.update(press('rb'), 1 / 60);
  assert.equal(lastToast(v), UI_WORDS.coachAdd('B'));
  c.update(press('y'), 1 / 60);
  // The card is still in hand, where Y would only recruit another, so it says to put it away first.
  assert.equal(lastToast(v), UI_WORDS.coachMarchHolding('LT', 'Y'), 'it follows the party the child used');
  assert.ok(!v.toasts.some((t) => t.text === UI_WORDS.coachAdd('B')), 'and the lesson before it is gone');
  c.update(press('lt'), 1 / 60);
  c.update(press('y'), 1 / 60);
  c.update(press('y'), 1 / 60);
  assert.equal(p.parties[1].state, 'marching');
  const said = v.toasts.map((t) => t.text);
  c.update(press('rb'), 1 / 60);
  wait(c, 4);
  assert.ok(!v.toasts.some((t) => !said.includes(t.text) && /^Press|^Your money/.test(t.text)), 'nothing more after the first march');
  // A keyboard player reads keys, and a player who already has somebody is not coached at all.
  const game = createGame({ map: TINY, seed: 2, players: [{ slot: 0, faction: 'woodland', kind: 'human' }, { slot: 1, faction: 'men', kind: 'bot' }] });
  const kb = createController(game, { player: 0, device: 'kbm', rect: RECT, hud: fakeHud() });
  wait(kb, 3.1);
  assert.equal(lastToast(kb.view), 'Your money grows by itself. Press E to pick a Hedgehog.');
  game.players[0].parties[2].reserve.push('conscript');
  const old = createController(game, { player: 0, device: 'pad0', rect: RECT, hud: fakeHud() });
  wait(old, 4);
  assert.equal(old.view.toasts.length, 0);
});

test('RT with a unit card in hand says to use B, Y, or X, and sends nobody', () => {
  const { c, v, p, game } = setup();
  some(1)(c);
  c.arm('unit', 'archer');
  aimAt(c, 700, 1100);
  assert.deepEqual(rtMeaning(v, game), { kind: 'unitcard' });
  c.update(press('rt'), 1 / 60);
  assert.equal(lastToast(v), UI_WORDS.unitCard('B, Y, or X'));
  assert.equal(v.toasts[v.toasts.length - 1].kind, 'no');
  assert.equal(p.parties[0].order, null);
  assert.equal(p.parties[0].state, 'home');
  assert.ok(!lineOf(v, game).includes('[rt]'), 'B, Y, and X already say it');
});

test('right after a march, the party buttons come first; an order that turns marchers round says so', () => {
  const { c, v, p, game } = setup();
  some(3)(c);
  c.update(press('b'), 1 / 60);
  c.update(press('b'), 1 / 60);
  assert.equal(p.parties[0].state, 'marching');
  for (let i = 0; i < 90; i++) game.step(1 / 60);
  c.update(idle(), 1 / 60);
  aimAt(c, 600, 1200);
  assert.match(lineOf(v, game), /^\[b\]\[y\]\[x\] Pick a party {3}\[rt\] Call your parties here/);
  c.update(press('rt'), 1 / 60);
  assert.equal(p.parties[0].state, 'holding');
  assert.equal(lastToast(v), UI_WORDS.stopped(['B']));
  assert.equal(lastToast(v), 'Party B turned around to come here.');
  wait(c, 5.1);
  assert.match(lineOf(v, game), /^\[rt\] Send your parties here/, 'later, RT comes first again');
});

test('a recruit for a party that is out waits at home, and says so', () => {
  const { c, v, p, game } = setup();
  some(1)(c);
  c.update(press('b'), 1 / 60);
  c.update(press('b'), 1 / 60);
  for (let i = 0; i < 30; i++) game.step(1 / 60);
  c.arm('unit', 'archer');
  c.update(press('b'), 1 / 60);
  assert.deepEqual(p.parties[0].reserve, ['archer']);
  assert.equal(lastToast(v), UI_WORDS.waits('Bowman', 'B'));
  assert.equal(lastToast(v), 'Your Bowman waits at home. Press B twice to send it along.');
});

test('every round starts with empty hands: no party picked and no card held', () => {
  const { c, v, game } = setup();
  some(1)(c);
  v.party = 0;
  c.arm('building', 'tower');
  game.skipTo('intermission');
  c.update(idle(), 1 / 60);
  assert.equal(v.party, null);
  assert.equal(v.armed, null);
  assert.equal(v.picker, null);
  assert.ok(!lineOf(v, game).includes('party B'));
});

test('a card unlocked between rounds is announced, tagged New, and first in line', () => {
  const { c, v, game, p } = setup();
  some(1)(c);
  game.skipTo('intermission');
  c.update(idle(), 1 / 60);
  const info = game.upgradeInfo(0, p.offers[0]);
  assert.equal(info.kind, 'unlock', 'the first card is an unlock');
  c.update(press('a'), 1 / 60);
  c.onEvents(game.takeEvents());
  const kind = p.unlocked[info.key] && FACTIONS_MEN.units[info.key] ? 'unit' : 'building';
  assert.deepEqual(v.fresh, { kind, key: info.key });
  game.skipTo('fight');   // the bot picks its first card; nobody runs the bots in here
  c.onEvents(game.takeEvents());
  assert.equal(game.phase, 'fight');
  c.update(idle(), 1 / 60);
  assert.ok(v.toasts.some((t) => t.text === toast('unlocked', { name: info.name })), `toasts: ${v.toasts.map((t) => t.text)}`);
  c.update(press('rb'), 1 / 60);
  assert.equal(v.armed.key, info.key, 'the first RB of the round picks it up');
  assert.deepEqual(v.fresh, { kind, key: info.key }, 'the tag stays for the round');
});

test('a fresh card is first in line even when every party is empty, and the hint names it', () => {
  const { c, v, game, p } = setup();
  game.skipTo('intermission');
  c.update(idle(), 1 / 60);
  const at = p.offers.findIndex((id) => game.upgradeInfo(0, id).kind === 'unlock');
  assert.ok(at >= 0, 'an unlock is on offer');
  const info = game.upgradeInfo(0, p.offers[at]);
  v.pickIndex = at;
  c.update(press('a'), 1 / 60);
  c.onEvents(game.takeEvents());
  game.skipTo('fight');
  c.onEvents(game.takeEvents());
  c.update(idle(), 1 / 60);
  assert.ok(p.parties.every((q) => !q.reserve.length && !q.count), 'nobody in any party');
  assert.ok(hintFor(v, game).some((h) => h.text === HINT_WORDS.pickNamed(info.name)), `hint: ${lineOf(v, game)}`);
  c.update(press('rb'), 1 / 60);
  assert.equal(v.armed.key, info.key, 'the first RB picks up the new card, not the first unit');
  c.update(press('lt'), 1 / 60);
  c.update(press('rb'), 1 / 60);
  assert.equal(v.armed.kind, 'unit', 'after that, an empty party leads to a unit again');
});

test('a march says where the party is off to, and the lessons come down once it is done', () => {
  const { c, v, game, p } = setup({ coach: true });
  wait(c, 3.1);
  c.update(press('rb'), 1 / 60);
  c.update(press('b'), 1 / 60);
  c.update(press('lt'), 1 / 60);
  c.update(press('b'), 1 / 60);
  const route = v.picker.routes[v.picker.index];
  c.update(press('b'), 1 / 60);
  assert.equal(p.parties[0].state, 'marching');
  assert.equal(lastToast(v), UI_WORDS.marched('B', colorName(game, route.target)));
  c.update(idle(), 1 / 60);
  assert.ok(!v.toasts.some((t) => /^Press|^Put the card/.test(t.text)), `no lesson is left up: ${v.toasts.map((t) => t.text)}`);
});

test('an action with a ring that catches nobody says so', () => {
  const { c, v, p, game } = setup({ factions: ['woodland', 'orcs'] });
  p.action.cooldown = 0;
  aimAt(c, 700, 1100);
  c.update(press('a'), 1 / 60);
  assert.ok(p.action.cooldown > 0, 'it was used');
  assert.equal(lastToast(v), UI_WORDS.caught('Tangle'));
  v.toasts.length = 0;
  spawnUnit(game, 1, 'conscript', 720, 1100, {});
  p.action.cooldown = 0;
  c.update(press('a'), 1 / 60);
  assert.equal(v.toasts.length, 0, 'somebody was in it: nothing to say');
});

test('a ring that mends friends (Rainbow) catches them too, and one that catches nobody says where it goes', () => {
  const { c, v, p, game } = setup({ factions: ['mythical', 'orcs'] });
  p.action.cooldown = 0;
  aimAt(c, 700, 1100);
  c.update(press('a'), 1 / 60);
  assert.ok(p.action.cooldown > 0, 'it was used');
  assert.equal(lastToast(v), UI_WORDS.caught('Rainbow', true));
  assert.match(lastToast(v), /Aim it at a fight\.$/);
  v.toasts.length = 0;
  spawnUnit(game, 0, 'conscript', 720, 1100, {});
  p.action.cooldown = 0;
  c.update(press('a'), 1 / 60);
  assert.ok(p.action.cooldown > 0);
  assert.equal(v.toasts.length, 0, 'a friend under it: nothing to say');
});

test('"a" or "an" goes by how a name sounds: a Unicorn, an Alpha', () => {
  assert.equal(HINT_WORDS.recruit('Unicorn'), 'Add a Unicorn to a party');
  assert.equal(HINT_WORDS.recruit('Alpha'), 'Add an Alpha to a party');
  assert.equal(HINT_WORDS.build('Acorn Hoard'), 'Build an Acorn Hoard here');
  assert.equal(HINT_WORDS.pickNamed('Hedgehog'), 'Pick a Hedgehog');
  assert.equal(HINT_WORDS.pickNamed('Ogre'), 'Pick an Ogre');
});

test('a barracks says which road it sends its troops down when it is built, pointed, or told to feed a party', () => {
  const { c, v, game } = setup();
  assert.ok(game.command(0, { type: 'build', kind: 'barracks', spot: 0 }).ok);
  const b = game.buildingById(game.spots[0].building);
  for (let i = 0; i < 5 * 60; i++) game.step(1 / 60);
  c.onEvents(game.takeEvents());
  // Where they go, on top, and how to change it under that.
  const news = v.toasts.filter((t) => t.kind === 'news').map((t) => t.text);
  assert.deepEqual(news.slice(-2), [UI_WORDS.barracksChange('Barracks', 'RT'), UI_WORDS.barracksDown('Barracks', 'the Middle', 'Red')]);
  assert.deepEqual(news.slice(-2), ['Point at your Barracks and press RT to pick its road.', 'Your Barracks sends its troops down the Middle, to Red.']);
  aimAt(c, b.x, b.y);
  c.update(press('rt'), 1 / 60);
  assert.equal(v.picker.options.length, 2);
  assert.match(lineOf(v, game), /^\[rt\] Take this road {3}\[lb\]\[rb\] Change the road {3}\[b\]\[y\]\[x\] Keep its troops home for a party {3}\[lt\] Never mind$/);
  c.update(press('rb'), 1 / 60);
  c.update(press('rt'), 1 / 60);
  assert.equal(lastToast(v), 'Your Barracks sends its troops down the Long Way, to Red.');
  c.update(press('rt'), 1 / 60);
  c.update(press('y'), 1 / 60);
  assert.equal(lastToast(v), 'Troops from your Barracks now wait at home for party Y.');
  // With the keyboard, a click does it.
  assert.equal(UI_WORDS.barracksChange('Mud Pit', null), 'Click your Mud Pit to pick its road.');
});

test('RT with every party empty, while barracks troops walk past, says why they are not sent', () => {
  const { c, v, game, p } = setup({ factions: ['elves', 'orcs'] });
  assert.ok(game.command(0, { type: 'build', kind: 'barracks', spot: 0 }).ok);
  for (let i = 0; i < 15 * 60; i++) game.step(1 / 60);
  c.onEvents(game.takeEvents());
  assert.ok(game.units.some((u) => u.owner === 0 && u.source !== null), 'a troop is out');
  assert.ok(p.parties.every((q) => !q.reserve.length && !q.count));
  aimAt(c, 700, 1000);
  assert.ok(!lineOf(v, game).includes('[rt]'), 'the hint line does not offer to send anyone');
  c.update(press('rt'), 1 / 60);
  const no = v.toasts.filter((t) => t.kind === 'no').map((t) => t.text);
  assert.deepEqual(no, ['Troops from your Bower follow their own road.']);
  assert.ok(v.toasts.some((t) => t.kind === 'news' && t.text === 'Point at your Bower and press RT to pick its road.'));
  assert.ok(!v.toasts.some((t) => /^Nobody to send/.test(t.text)));
  // With somebody in a party, RT sends the parties, and says so.
  c.arm('unit', 'archer');
  c.update(press('b'), 1 / 60);
  c.update(press('lt'), 1 / 60);
  aimAt(c, 700, 1000);
  assert.match(lineOf(v, game), /\[rt\] Send your parties here/);
});

test('the hint line offers R3 when there is trouble, L3 after a jump, and the left stick when lost', () => {
  const { c, v, game } = setup();
  some(1)(c);
  const keep = game.buildingById(game.players[0].keep);
  aimAt(c, keep.x, keep.y);
  c.update(idle(), 1 / 60);
  assert.ok(!lineOf(v, game).includes('[r3]'));
  assert.ok(!lineOf(v, game).includes('[move]'), 'home is in view');
  c.onEvents([{ type: 'alert', player: 0, kind: 'zone', x: 1200, y: 400 }]);
  assert.match(lineOf(v, game), /\[r3\] Go see/);
  c.update(press('r3'), 1 / 60);
  assert.match(lineOf(v, game), /\[l3\] Go home/);
  c.update(press('l3'), 1 / 60);
  assert.ok(!lineOf(v, game).includes('[l3]'), 'home again: no need to say it');
  wait(c, LIFE.alert);
  assert.ok(!lineOf(v, game).includes('[r3]'), 'old trouble is not news');
  c.jumpTo(game.map.width - 10, 10);
  c.update(idle(), 1 / 60);
  assert.match(lineOf(v, game), /\[move\] Look around$/);
  // An exile is shown the way to the new home for a while.
  c.onEvents([{ type: 'exiled', player: 0, host: 1 }]);
  assert.match(lineOf(v, game), new RegExp(`\\[l3\\] ${HINT_WORDS.newHome}`));
});

test('a refusal is a short "no" toast: only the newest is kept, and it goes quickly', () => {
  const { c, v, p } = setup({ gold: 0 });
  p.gold = 0;
  c.toast('Round 2. Off you go.');
  c.update(press('b'), 1 / 60);
  c.arm('unit', 'archer');
  c.update(press('b'), 1 / 60);
  const no = v.toasts.filter((t) => t.kind === 'no');
  assert.equal(no.length, 1);
  assert.equal(no[0].text, refusal('gold', { faction: 'men' }));
  assert.equal(v.toasts.filter((t) => t.kind === 'news').length, 1, 'the news stays');
  wait(c, LIFE.no + 0.05);
  assert.equal(v.toasts.filter((t) => t.kind === 'no').length, 0);
  assert.equal(v.toasts.filter((t) => t.kind === 'news').length, 1);
});

test('the cursor slows over a card, a badge, or a spot it can build on', () => {
  const { c, v, game } = setup();
  const push = () => { const x = v.cursor.sx; c.update({ aim: { x: 1, y: 0 } }, 1 / 60); return v.cursor.sx - x; };
  cursorAt(c, 300, 200);
  const open = push();
  cursorAt(c, 15, 410);
  assert.equal(v.hoverHud.type, 'card');
  const card = push();
  assert.ok(Math.abs(open - 15) < 0.01, `full speed on the map: ${open}`);
  assert.ok(Math.abs(card - 15 * 0.4) < 0.01, `slow over a card: ${card}`);
  c.arm('building', 'tower');
  aimAt(c, game.spots[0].x, game.spots[0].y);
  assert.equal(v.hoverSpot, 0);
  assert.ok(push() < 7, 'slow over a spot we can build on');
});

test('PlayStation and Switch pads get their own button names and pictures', () => {
  assert.equal(padStyle('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'ps');
  assert.equal(padStyle('054c-09cc-Wireless Controller'), 'ps');
  assert.equal(padStyle('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'), 'switch');
  assert.equal(padStyle('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'), 'xbox');
  assert.equal(padStyle(undefined), 'xbox');
  assert.equal(buttonWord('pad', 'rb'), 'RB');
  assert.equal(buttonWord('kbm', 'rb'), 'E');
  assert.equal(buttonWord('kbm', 'b'), '1');
  assert.equal(buttonWord('ps', 'rb'), 'R1');
  assert.equal(buttonWord('ps', 'b'), 'Circle');
  assert.equal(buttonWord('switch', 'a'), 'B', 'a Switch names its bottom button B');
  const names = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'l3', 'r3', 'start', 'back', 'up', 'move'];
  for (const kind of ['ps', 'switch']) {
    for (const b of names) {
      const { ctx, fonts } = fakeCtx();
      const w = drawGlyph(ctx, kind, b, 10, 20, 24);
      assert.ok(Math.abs(w - glyphWidth(kind, b, 24)) < 0.01, `${kind} ${b}`);
      for (const f of fonts) assert.ok(pxOf(f) >= 10, `${kind} ${b}: ${f}`);
    }
  }
  // The controller takes the style from the input, and its words follow.
  const { c, v } = setup();
  c.update({ style: 'ps' }, 1 / 60);
  assert.equal(v.padStyle, 'ps');
  assert.equal(glyphKind(v), 'ps');
  c.update(press('b'), 1 / 60);
  // A PlayStation pad has no B: the party goes by its button's name.
  assert.equal(lastToast(v), 'Party Circle has nobody in it. Pick a unit card, then press Circle.');
  assert.equal(partyLabel(v, 2), 'Square');
  // On a Switch the game's B button is the one marked A, so that party is party A.
  c.update({ style: 'switch' }, 1 / 60);
  c.update(press('b'), 1 / 60);
  assert.equal(lastToast(v), 'Party A has nobody in it. Pick a unit card, then press A.');
  // An Xbox pad keeps B, Y, and X.
  c.update({ style: 'xbox' }, 1 / 60);
  assert.equal(partyLabel(v, 0), 'B');
  assert.equal(refusal('empty', { party: 1, partyLabel: 'Triangle' }), 'Party Triangle has nobody in it.');
  // The keyboard's badges say 1, 2, and 3, and so do its words.
  const kb = setup({ device: 'kbm' });
  assert.equal(partyLabel(kb.v, 0), '1');
  kb.c.update(press('b'), 1 / 60);
  assert.equal(lastToast(kb.v), 'Party 1 has nobody in it. Pick a unit card, then press 1.');
});

test('the hint line says what the buttons do right now', () => {
  const { c, v, game, p } = setup({ factions: ['elves', 'orcs'] });
  const line = () => hintFor(v, game).map((h) => `[${h.buttons.join('][')}] ${h.text}`).join('   ');
  p.action.cooldown = 0;
  aimAt(c, 700, 1100);
  // Nobody in any party: sending can only be refused, so the line leads to the first unit card.
  // An action with a ring lands at the cursor, and says so. One without a ring (Frenzy) does not.
  assert.equal(line(), '[lb][rb] Pick a Glade Guard   [a] Arrow Storm here');
  const orcs = setup({ factions: ['orcs', 'elves'] });
  orcs.p.action.cooldown = 0;
  assert.ok(hintFor(orcs.v, orcs.game).some((h) => h.buttons[0] === 'a' && h.text === 'Frenzy'));
  c.arm('building', 'tower');
  aimAt(c, game.spots[0].x, game.spots[0].y);
  assert.equal(line(), '[rt] Build a Lookout Bough here   [lt] Put it away   [lb][rb] Other cards');
  aimAt(c, 300, 300);
  assert.match(line(), /^\[rt\] Point at a glowing spot/);
  c.arm('unit', 'conscript');
  c.update(idle(), 1 / 60);
  assert.match(line(), /^\[b\]\[y\]\[x\] Add a Glade Guard to a party {3}\[lt\] Put it away {3}\[lb\]\[rb\] Other cards$/);
  c.update(press('b'), 1 / 60);
  c.update(press('lt'), 1 / 60);
  aimAt(c, 700, 1100);
  // Nothing of ours is in this window, so the line ends with the left stick.
  assert.equal(line(), '[rt] Send your parties here   [b][y][x] Pick a party   [a] Arrow Storm here   [lb][rb] Pick a card   [move] Look around');
  c.update(press('b'), 1 / 60);
  aimAt(c, 700, 1100);
  assert.equal(line(), '[b] March   [lb][rb] Change the road   [rt] Go where you point   [lt] Never mind');
  v.picker = null;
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
  assert.equal(hintFor(v, game)[0].text, 'Add a Militia to a party');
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
  c.update({ ...press('rb', 'b') }, 1 / 60); // RB picks up the first unit; B then adds one to party B
  assert.deepEqual(v.armed, { kind: 'unit', key: 'conscript' });
  assert.deepEqual(p.parties[0].reserve, ['conscript']);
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
  assert.deepEqual(sounds, ['ui_move', 'ui_back', 'denied'], 'an empty party says no');
  c.arm('unit', 'conscript');
  c.update(press('b'), 1 / 60);
  c.update(press('lt'), 1 / 60);
  sounds.length = 0;
  c.update(press('b'), 1 / 60);
  assert.deepEqual(sounds, ['ui_pick']);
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
// New toys: the Wall card, the super's button, and the news they make
// ------------------------------------------------------------------------------------------------

test('the Wall card: step to it, point inside a zone we own, and RT walls it', () => {
  const { c, v, game, p, sounds } = setup();
  for (let i = 0; i < 6; i++) c.update(press('rb'), 1 / 60);
  assert.deepEqual(v.armed, { kind: 'building', key: 'wall' });
  // A spot does not reach for the cursor: the card is for the whole zone.
  aimAt(c, game.spots[0].x + 55, game.spots[0].y);
  assert.equal(v.hoverSpot, -1);
  assert.equal(v.hoverZone, 0);
  aimAt(c, 700, 1400);
  assert.equal(v.hoverZone, 0);
  assert.deepEqual(rtMeaning(v, game), { kind: 'wall', zone: 0 });
  assert.equal(lineOf(v, game), '[rt] Wall this zone   [lt] Put it away   [lb][rb] Other cards');
  const gold = p.gold, cost = game.costOf(0, 'wall');
  game.takeEvents();
  c.update(press('rt'), 1 / 60);
  assert.equal(game.walls.length, 1);
  assert.equal(game.zones[0].wall, game.walls[0].id);
  assert.equal(p.gold, gold - cost);
  assert.ok(game.takeEvents().some((e) => e.type === 'build' && e.kind === 'wall' && e.owner === 0), 'the command went out');
  assert.deepEqual(v.armed, { kind: 'building', key: 'wall' }, 'the card stays in hand');
  // Again: we walled it just now. That worked, so the words do not say no; they point on, as a
  // building card does on the spot it just filled.
  assert.deepEqual(rtMeaning(v, game), { kind: 'nozone', zone: 0, why: 'ours' });
  assert.equal(hintFor(v, game)[0].text, HINT_WORDS.anotherZone);
  c.update(press('rt'), 1 / 60);
  assert.equal(lastToast(v), UI_WORDS.ourWall);
  assert.equal(game.walls.length, 1);
  // Somebody else's wall is a plain no.
  game.walls[0].owner = 1;
  c.update(idle(), 1 / 60);
  assert.deepEqual(rtMeaning(v, game), { kind: 'nozone', zone: 0, why: 'walled' });
  assert.equal(hintFor(v, game)[0].text, HINT_WORDS.walled);
  c.update(press('rt'), 1 / 60);
  assert.equal(lastToast(v), refusal('walled'));
  game.walls[0].owner = 0;
  // A zone that is not ours, and no zone at all.
  aimAt(c, 700, 900);
  assert.equal(v.hoverZone, 2);
  assert.deepEqual(rtMeaning(v, game), { kind: 'nozone', zone: 2, why: 'notYours' });
  assert.equal(hintFor(v, game)[0].text, HINT_WORDS.zoneNotYours);
  c.update(press('rt'), 1 / 60);
  assert.equal(lastToast(v), refusal('zone'));
  aimAt(c, 120, 900);
  assert.equal(v.hoverZone, null);
  assert.deepEqual(rtMeaning(v, game), { kind: 'nozone', zone: null, why: 'none' });
  assert.equal(hintFor(v, game)[0].text, HINT_WORDS.wallPoint);
  c.update(press('rt'), 1 / 60);
  assert.equal(lastToast(v), UI_WORDS.noZone);
  assert.ok(sounds.filter((s) => s === 'denied').length >= 3);
  assert.ok(p.parties.every((q) => q.order === null), 'and the army stays home');
  // With the card put away, there is no zone under the cursor.
  c.update(press('lt'), 1 / 60);
  aimAt(c, 700, 1400);
  assert.equal(v.hoverZone, null);
});

test('the Wall card short of money: RT asks anyway, and the rules say how short', () => {
  const { c, v, game, p } = setup({ factions: ['elves', 'orcs'] });
  c.arm('building', 'wall');
  p.gold = 10;
  aimAt(c, 700, 1400);
  assert.deepEqual(rtMeaning(v, game), { kind: 'wall', zone: 0 });
  c.update(press('rt'), 1 / 60);
  assert.equal(game.walls.length, 0);
  assert.equal(lastToast(v), 'Not enough Moonpetals.');
  // The info box shows its name and its price, in red, and the cursor carries its picture.
  const hud = createHud();
  const d = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: 960, h: 540 }, hud, coach: false });
  d.arm('building', 'wall');
  d.pointAt(700, 1400);
  const { ctx, texts } = fakeCtx();
  hud.draw(ctx, d.view, game, 1, { views: [d.view] });
  assert.ok(texts.some((t) => t.str === 'Thorn Hedge'), 'its name');
  assert.ok(texts.some((t) => t.str === String(game.costOf(0, 'wall'))), 'its price');
});

test('the super\'s button: silent while locked; at the cursor when ready; "not yet" after', () => {
  const { c, v, game, p, sounds } = setup();
  aimAt(c, 700, 1100);
  game.takeEvents();
  c.update(press('super'), 1 / 60);
  assert.equal(game.takeEvents().filter((e) => e.type === 'denied' || e.type === 'super').length, 0, 'locked: no command at all');
  assert.equal(v.toasts.length, 0, 'and not a word');
  assert.ok(!sounds.includes('denied'));
  assert.ok(!lineOf(v, game).includes('[super]'));
  // Its card is taken. When it is ready there is news, with a sound of its own, and the hint line says so.
  game.unlock(0, 'super');
  p.super.cooldown = 0.01;
  c.update(idle(), 1 / 60);
  p.super.cooldown = 0;
  c.update(idle(), 1 / 60);
  assert.equal(lastToast(v), toast('ready', { name: 'Packed Lunch' }));
  assert.ok(sounds.includes('super_ready'));
  // Nobody of ours is out, so it would keep nobody from going home: the line says to wait, and the
  // button is refused, not spent.
  assert.match(lineOf(v, game), /\[super\] Packed Lunch, once a party is out(   |$)/);
  c.update(press('super'), 1 / 60);
  assert.ok(!game.takeEvents().some((e) => e.type === 'super'), 'nobody out: not spent');
  assert.equal(p.super.cooldown, 0);
  assert.equal(lastToast(v), UI_WORDS.superNobody('Packed Lunch'));
  spawnUnit(game, 0, 'conscript', 700, 1300, {});
  assert.match(lineOf(v, game), /\[super\] Packed Lunch(   |$)/);
  c.update(press('super'), 1 / 60);
  const ev = game.takeEvents().find((e) => e.type === 'super');
  assert.ok(ev && ev.player === 0 && ev.id === 'lunch', 'the command went out');
  assert.ok(Math.abs(ev.x - 700) < 1 && Math.abs(ev.y - 1100) < 1, 'at the cursor');
  assert.equal(p.super.cooldown, p.super.max);
  assert.ok(!v.toasts.some((t) => t.text === toast('ready', { name: 'Packed Lunch' })), 'the ready news is old news');
  assert.ok(!lineOf(v, game).includes('[super]'), 'coming back: off the line');
  c.update(press('super'), 1 / 60);
  assert.equal(lastToast(v), refusal('cooldown'));
  assert.equal(v.toasts[v.toasts.length - 1].kind, 'no');
  // A super that lands at the cursor says "here", but only where it would catch something: at home
  // it says where to point it, and the button is refused, not spent (it would be minutes coming back).
  // Call Mom flies from home over the cursor: from home toward home, she would find nobody.
  for (const [faction, words] of [['dwarves', 'Gerald here'], ['woodland', 'Overgrowth here'], ['mythical', 'Call Mom here'], ['elementals', 'Static Shock']]) {
    const t = setup({ factions: [faction, 'men'] });
    t.game.unlock(0, 'super');
    const keep = t.game.buildingById(t.game.players[1].keep);
    // Static Shock works on enemy units wherever they are: one is out.
    if (faction === 'elementals') spawnUnit(t.game, 1, 'conscript', keep.x, keep.y + 300, {});
    aimAt(t.c, keep.x, keep.y + 120);
    assert.ok(hintFor(t.v, t.game).some((h) => h.buttons[0] === 'super' && h.text === words), `${faction}: ${lineOf(t.v, t.game)}`);
    const home = t.game.buildingById(t.game.players[0].keep);
    aimAt(t.c, home.x, home.y - 60);
    t.game.takeEvents();
    t.c.update(press('super'), 1 / 60);
    const went = t.game.takeEvents().some((e) => e.type === 'super');
    if (faction === 'elementals') { assert.ok(went, 'Static Shock works from anywhere'); continue; }
    const name = words.replace(' here', ''), flies = faction === 'mythical';
    assert.ok(hintFor(t.v, t.game).some((h) => h.buttons[0] === 'super' && h.text === (flies ? HINT_WORDS.fireOver(name) : HINT_WORDS.fireAt(name))), `${faction} at home: ${lineOf(t.v, t.game)}`);
    assert.ok(!went, `${faction} at home: not spent`);
    assert.equal(t.p.super.cooldown, 0);
    assert.equal(t.p.stats.supers, 0);
    assert.equal(lastToast(t.v), flies ? UI_WORDS.superMissesWay(name) : UI_WORDS.superMisses(name));
    assert.ok(t.sounds.includes('denied'));
  }
});

test('RT on the super\'s badge picks it up; RT on the map sets it off; LT puts it down', () => {
  const { c, v, game, p } = setup({ factions: ['woodland', 'orcs'] });
  cursorAt(c, 900, 380);
  assert.equal(v.hoverHud, null, 'no badge before its card');
  game.unlock(0, 'super');
  cursorAt(c, 900, 380);
  assert.deepEqual(v.hoverHud, { type: 'super' });
  assert.equal(rtMeaning(v, game).kind, 'aimSuper');
  assert.match(lineOf(v, game), /\[rt\] Aim Overgrowth/);
  c.update(press('rt'), 1 / 60);
  assert.equal(v.aiming, true);
  assert.equal(v.aimingSuper, true);
  c.update(press('lt'), 1 / 60);
  assert.equal(v.aiming, false);
  assert.equal(v.aimingSuper, false);
  c.update(press('rt'), 1 / 60);
  // A in the meantime uses the action, and the super stays in hand.
  p.action.cooldown = 0;
  aimAt(c, 700, 1200);
  c.update(press('a'), 1 / 60);
  assert.ok(p.action.cooldown > 0);
  assert.equal(v.aimingSuper, true);
  aimAt(c, 700, 300);
  assert.equal(rtMeaning(v, game).kind, 'super');
  assert.match(lineOf(v, game), /^\[rt\] Overgrowth here/);
  c.update(press('rt'), 1 / 60);
  assert.equal(v.aiming, false);
  assert.equal(v.aimingSuper, false);
  assert.ok(game.areas.some((a) => a.kind === 'overgrowth'));
  cursorAt(c, 900, 380);
  c.update(press('rt'), 1 / 60);
  assert.equal(v.aiming, false, 'coming back: it stays put');
  assert.equal(lastToast(v), refusal('cooldown'));
});

test('a super that works anywhere goes off from its badge at once: no "Aim", no "here", no target', () => {
  for (const faction of ['orcs', 'nutria', 'werewolves']) {
    const { c, v, game } = setup({ factions: [faction, 'men'] });
    const s = FACTIONS[faction].super;
    game.unlock(0, 'super');
    // Somebody of ours out for it to work on (The Whole Family brings its own).
    if (faction !== 'orcs') spawnUnit(game, 0, 'conscript', 700, 1300, {});
    cursorAt(c, 900, 380);
    assert.deepEqual(v.hoverHud, { type: 'super' });
    assert.deepEqual(rtMeaning(v, game), { kind: 'aimSuper' });
    assert.match(lineOf(v, game), new RegExp(`\\[rt\\] ${s.name}(   |$)`));
    game.takeEvents();
    c.update(press('rt'), 1 / 60);
    assert.ok(game.takeEvents().some((e) => e.type === 'super' && e.id === s.id), `${s.name} went`);
    assert.equal(v.aiming, false);
    assert.equal(v.aimingSuper, false);
  }
});

test('a super that works on units wherever they are, with nobody out for it, is refused and not spent', () => {
  // A child pressed Back with every party home and empty, and Full Moon went off on nobody, for a
  // rest of nearly three minutes.
  for (const [faction, on] of [['werewolves', 'ours'], ['nutria', 'ours'], ['men', 'ours'], ['elves', 'ours'], ['elementals', 'theirs']]) {
    const { c, v, game, p, sounds } = setup({ factions: [faction, 'men'] });
    const s = FACTIONS[faction].super;
    game.unlock(0, 'super');
    aimAt(c, 700, 1100);
    const words = on === 'theirs' ? HINT_WORDS.outTheirs(s.name) : HINT_WORDS.outOurs(s.name);
    assert.ok(hintFor(v, game).some((h) => h.buttons[0] === 'super' && h.text === words), `${faction}: ${lineOf(v, game)}`);
    game.takeEvents();
    c.update(press('super'), 1 / 60);
    assert.ok(!game.takeEvents().some((e) => e.type === 'super'), `${s.name}: not spent`);
    assert.equal(p.super.cooldown, 0);
    assert.equal(lastToast(v), on === 'theirs' ? UI_WORDS.superNoFoes(s.name) : UI_WORDS.superNobody(s.name));
    assert.ok(sounds.includes('denied'));
    // RT on its badge says the same, and does the same.
    cursorAt(c, 900, 380);
    assert.ok(lineOf(v, game).includes(`[rt] ${words}`), `${faction} on the badge: ${lineOf(v, game)}`);
    c.update(press('rt'), 1 / 60);
    assert.equal(p.super.cooldown, 0);
    aimAt(c, 700, 1100);
    // An enemy is nobody for our own super, and one of ours is nobody for Static Shock.
    spawnUnit(game, on === 'theirs' ? 0 : 1, 'conscript', 700, 1300, {});
    c.update(press('super'), 1 / 60);
    assert.ok(!game.takeEvents().some((e) => e.type === 'super'), `${s.name}: still nobody for it`);
    spawnUnit(game, on === 'theirs' ? 1 : 0, 'conscript', 720, 1300, {});
    assert.ok(hintFor(v, game).some((h) => h.buttons[0] === 'super' && h.text === s.name), `${faction}, with somebody: ${lineOf(v, game)}`);
    c.update(press('super'), 1 / 60);
    assert.ok(game.takeEvents().some((e) => e.type === 'super' && e.id === s.id), `${s.name} went`);
  }
  // A party all down a dungeon is out: the rules reach them in there. Moonrise counts a friend's too.
  const players = [{ id: 0, team: 0, super: { id: 'moon' } }, { id: 1, team: 0, super: { id: 'moonrise' } }, { id: 2, team: 1, super: { id: 'shock' } }];
  const inDungeon = (owner) => ({ players, units: [], dungeons: [{ owner, inside: [{ key: 'conscript' }] }] });
  assert.equal(superIdle(inDungeon(null), players[0]), 'ours');
  assert.equal(superIdle(inDungeon(0), players[0]), null);
  assert.equal(superIdle(inDungeon(0), players[1]), null, 'Moonrise mends a friend\'s units too');
  assert.equal(superIdle(inDungeon(2), players[0]), 'ours', 'an enemy in a dungeon is nobody for Full Moon');
  assert.equal(superIdle(inDungeon(0), players[2]), 'theirs', 'nor for Static Shock, which reaches only the map');
  assert.equal(superIdle(inDungeon(null), { id: 0, team: 0, super: { id: 'family' } }), null, 'The Whole Family brings its own');
});

test('Call Mom is aimed: RT on her badge picks her up, and she flies only where she would find somebody', () => {
  const { c, v, game, p } = setup({ factions: ['mythical', 'men'] });
  game.unlock(0, 'super');
  cursorAt(c, 900, 380);
  assert.match(lineOf(v, game), /\[rt\] Aim Call Mom/);
  c.update(press('rt'), 1 / 60);
  assert.equal(v.aimingSuper, true, 'in hand, not flown at whatever is under her badge');
  assert.equal(p.super.cooldown, 0);
  // Behind her own keep, away from everyone: refused, not spent.
  const home = game.buildingById(p.keep);
  aimAt(c, home.x + 300, home.y);
  assert.match(lineOf(v, game), /^\[rt\] Call Mom, over some enemies/);
  game.takeEvents();
  c.update(press('rt'), 1 / 60);
  assert.ok(!game.takeEvents().some((e) => e.type === 'super'));
  assert.equal(lastToast(v), UI_WORDS.superMissesWay('Call Mom'));
  // An enemy out in the field, past the cursor but under her way, is somebody.
  spawnUnit(game, 1, 'conscript', home.x + 450, home.y + 30, {});
  assert.match(lineOf(v, game), /^\[rt\] Call Mom here/);
  c.update(press('rt'), 1 / 60);
  const ev = game.takeEvents().find((e) => e.type === 'super');
  assert.ok(ev && ev.id === 'mom', 'she went');
  assert.equal(v.aimingSuper, false);
  assert.ok(game.areas.some((a) => a.kind === 'dragon'));
});

test('Call Mom pointed at enemies past where she turns for home says she cannot fly that far', () => {
  // A child pointed her at a far keep, and was told to point her over some enemies.
  const { c, v, game, p } = setup({ factions: ['mythical', 'men'] });
  game.unlock(0, 'super');
  const s = FACTIONS.mythical.super;
  const length = s.length;
  try {
    s.length = 400;
    const home = game.buildingById(p.keep);
    const far = spawnUnit(game, 1, 'conscript', home.x + 700, home.y, {});
    aimAt(c, home.x + 700, home.y);
    c.update(idle(), 1 / 60);
    assert.match(lineOf(v, game), /\[super\] Too far for Call Mom/);
    game.takeEvents();
    c.update(press('super'), 1 / 60);
    assert.ok(!game.takeEvents().some((e) => e.type === 'super'), 'not spent');
    assert.equal(lastToast(v), UI_WORDS.superTooFar('Call Mom'));
    // Nobody at all that way: the usual words.
    far.dead = true;
    game.units = game.units.filter((u) => !u.dead);
    c.update(press('super'), 1 / 60);
    assert.equal(lastToast(v), UI_WORDS.superMissesWay('Call Mom'));
    // Near enough: off she goes.
    spawnUnit(game, 1, 'conscript', home.x + 300, home.y, {});
    aimAt(c, home.x + 300, home.y);
    c.update(press('super'), 1 / 60);
    assert.ok(game.takeEvents().some((e) => e.type === 'super' && e.id === 'mom'), 'she went');
  } finally {
    s.length = length;
  }
});

test('with the super in hand, only its badge wears the lime "in hand" border, not the action\'s', () => {
  const game = createGame({ map: TINY, seed: 3, players: [{ faction: 'woodland', kind: 'human' }, { faction: 'men', kind: 'bot' }] });
  game.unlock(0, 'super');
  const p = game.players[0];
  p.action.cooldown = 12;
  const hud = createHud();
  const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: 1280, h: 720 }, hud, coach: false });
  const L = hud.layout(c.view, game);
  // A box's border is drawn half its width inside the box.
  const lime = (strokes, r) => strokes.some((k) => k.style === '#32cd32' && k.y >= r.y && k.y <= r.y + 6 && k.x >= r.x && k.x <= r.x + r.w);
  for (const [what, set] of [['the action', () => { c.view.aiming = true; c.view.aimingSuper = false; }], ['the super', () => { c.view.aiming = true; c.view.aimingSuper = true; }]]) {
    set();
    c.pointAt(700, 300);
    const { ctx, strokes } = fakeCtx();
    hud.draw(ctx, c.view, game, 1, { views: [c.view] });
    assert.equal(lime(strokes, L.action), what === 'the action', `${what} in hand: the action's badge`);
    assert.equal(lime(strokes, L.super), what === 'the super', `${what} in hand: the super's badge`);
  }
});

test('the HUD draws the super\'s badge and its words, at every size, in big enough letters', () => {
  const game = volcano4();
  const hud = createHud();
  for (const [W, H] of EVERY_SIZE) {
    for (const device of ['pad0', 'kbm']) {
      for (const cd of [0, 40]) {
        game.unlock(0, 'super');
        game.players[0].super.cooldown = cd;
        const c = createController(game, { player: 0, device, rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
        const L = hud.layout(c.view, game);
        c.update({ pointer: { x: L.super.x + 5, y: L.super.y + 5, moved: true } }, 1 / 60);
        const { ctx, fonts, texts } = fakeCtx();
        hud.draw(ctx, c.view, game, 1, { views: [c.view], deviceKind: c.view.deviceKind });
        const small = Math.min(...fonts.map(pxOf));
        assert.ok(small >= (W >= 958 && H >= 538 ? 13 : 10), `${W}x${H} ${device}: smallest text is ${small} px`);
        // Its info box: the name, what it does, and how long it takes to come back.
        assert.ok(texts.some((t) => t.str === 'The Whole Family'), `${W}x${H}: its name`);
        assert.ok(texts.some((t) => /^Comes back \d+ seconds/.test(t.str)), `${W}x${H}: when it comes back`);
        if (cd) assert.ok(texts.some((t) => t.str === String(cd)), `${W}x${H}: the seconds to wait`);
      }
    }
  }
});

test('a wall that falls, a wall we knock down, and a super somebody else sets off are news', () => {
  const { c, v, game } = setup();
  const zone = game.zones[0];
  // Our wall: one line for it, not one for each gate, and trouble R3 goes to.
  assert.ok(game.command(0, { type: 'wall', zone: 0 }).ok);
  game.step(5);
  game.takeEvents();
  raze(game, game.buildingById(game.walls[0].gates[0]), 1);
  c.onEvents(game.takeEvents());
  assert.deepEqual(v.toasts.map((t) => t.text), [toast('wallDown', { zone: zone.name })]);
  assert.equal(v.toasts[0].text, 'Your wall around South Yard fell over.');
  assert.equal(v.alerts.length, 1);
  assert.match(lineOf(v, game), /\[r3\] Go see/);
  c.jumpTo(700, 300);
  c.update(press('r3'), 1 / 60);
  assert.ok(Math.hypot(v.cam.x - zone.x, v.cam.y - zone.y) < 200, `R3 went to the wall: ${v.cam.x}, ${v.cam.y}`);
  // Theirs, and we did it: happier news, and no trouble.
  assert.ok(game.command(1, { type: 'wall', zone: 1 }).ok);
  game.takeEvents();
  raze(game, game.buildingById(game.walls[0].gates[0]), 0);
  c.onEvents(game.takeEvents());
  assert.equal(lastToast(v), toast('breach', { color: colorName(game, 1) }));
  assert.equal(lastToast(v), 'You knocked down Red\'s wall. All of it.');
  assert.equal(v.alerts.length, 1);
  // Somebody else sets off their super: everyone hears who, and what. Our own needs no news.
  c.onEvents([{ type: 'super', player: 1, id: 'family', x: 1, y: 2 }]);
  assert.equal(lastToast(v), 'Red used The Whole Family.');
  const n = v.toasts.length;
  c.onEvents([{ type: 'super', player: 0, id: 'lunch', x: 1, y: 2 }, { type: 'breach', zone: 2, owner: 1, by: 1, x: 0, y: 0, r: 1 }]);
  assert.equal(v.toasts.length, n);
});

test('the cards between rounds: a new unit or building is tagged New, and the super is not a card', () => {
  for (const [id, fresh] of [['u_veteran', { kind: 'unit', key: 'veteran' }], ['u_mage', { kind: 'unit', key: 'mage' }], ['u_building2', { kind: 'building', key: 'special2' }]]) {
    const { c, v, game } = setup();
    game.applyUpgrade(0, id);
    c.onEvents([{ type: 'pick', player: 0, upgrade: id }]);
    assert.deepEqual(v.fresh, fresh, id);
    c.onEvents([{ type: 'round_start', round: 2 }]);
    assert.equal(v.lastCard, cardList(game, 0).findIndex((k) => k.key === fresh.key), `${id}: first in line`);
  }
  // The super's card: crest and star, no price, no level. Taken, it is no card in the panel, and
  // the round starts with its news.
  const { c, v, game, p } = setup();
  game.skipTo(4);
  c.update(idle(), 1 / 60);
  assert.equal(p.offers[0], 'u_super');
  const hud = createHud();
  const d = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: 960, h: 540 }, hud, coach: false });
  let f = fakeCtx();
  hud.draw(f.ctx, d.view, game, 0);
  assert.ok(f.texts.some((t) => t.str === 'Super'), 'its label');
  assert.ok(f.texts.some((t) => t.str === 'Packed Lunch'), 'its name');
  const info = game.upgradeInfo(0, 'u_super');
  assert.equal(info.key, null);
  assert.ok(!f.texts.some((t) => /^1 of 1$/.test(t.str)), 'no level');
  c.update(press('a'), 1 / 60);
  c.onEvents(game.takeEvents());
  assert.equal(p.super.unlocked, true);
  assert.equal(v.fresh, null, 'no New tag on any card');
  game.skipTo('fight');
  c.onEvents(game.takeEvents());
  assert.ok(v.toasts.some((t) => t.text === UI_WORDS.superUnlocked('Packed Lunch', 'Back')), v.toasts.map((t) => t.text).join(' | '));
  f = fakeCtx();
  hud.draw(f.ctx, d.view, game, 0);
  assert.ok(hud.layout(d.view, game).super, 'its badge is in the dock');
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

import { createHud, hudScale, isCompact, isNarrow, unitNote, HUD_WORDS } from '../src/ui/hud.js';
import { drawGlyph, glyphWidth } from '../src/ui/glyphs.js';

// em: how wide a letter is, as a share of the font's size. 0.55 measures a little wide, so boxes
// are tested with room to spare; Georgia bold in Chrome is about 0.525 over a long line.
function fakeCtx({ em = 0.55 } = {}) {
  const fonts = [];
  const texts = [];
  // Every stroke, with its style and where its path began (a rounded box begins on its top edge).
  const strokes = [];
  let font = '10px serif';
  let start = null;
  const target = {
    get font() { return font; },
    set font(f) { font = f; fonts.push(f); },
    measureText: (str) => ({ width: String(str).length * parseFloat(font.match(/(\d+(\.\d+)?)px/)[1]) * em }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    fillText: (str, x, y) => { texts.push({ str: String(str), x, y, font }); if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(`text at ${x}, ${y}`); },
    beginPath: () => { start = null; },
    moveTo: (x, y) => { if (!start) start = { x, y }; },
    stroke: () => { strokes.push({ style: target.strokeStyle, lw: target.lineWidth, ...(start || {}) }); },
  };
  const ctx = new Proxy(target, {
    get(t, k) { if (k in t) return t[k]; return typeof k === 'string' && /^[a-z]/.test(k) ? () => {} : undefined; },
    set(t, k, v) { if (k === 'font') t.font = v; else t[k] = v; return true; },
  });
  return { ctx, fonts, texts, strokes };
}
const pxOf = (f) => parseFloat(f.match(/(\d+(\.\d+)?)px/)[1]);
const overlap = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (r, W, H) => r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= W + 0.01 && r.y + r.h <= H + 0.01;
const SIZES = [[640, 360], [800, 900], [960, 540], [1280, 720], [1920, 1080]];
// Every window the game makes: one player on a 720p, 768p, 900p, or 1080p screen; two side by side
// (638 x 718, 958 x 1078, and 800 x 900 for a tall pair); and a quarter each for three or four, of
// a 1080p or 720p screen, or of a small 960 x 540 one (478 x 268: there the dock goes over the cards).
const EVERY_SIZE = [[478, 268], [640, 360], [638, 358], [958, 538], [960, 540], [638, 718], [800, 900], [958, 1078], [1280, 720], [1366, 768], [1600, 900], [1920, 1080]];
const holds = (outer, r) => r.x >= outer.x - 0.01 && r.y >= outer.y - 0.01 && r.x + r.w <= outer.x + outer.w + 0.01 && r.y + r.h <= outer.y + outer.h + 0.01;

test('the info boxes never cut their words short: every card, the action, and the super, in every window', () => {
  // A compact box once had one line for a card, so every new card lost what was new about it
  // ("...or turn into a frog", "Enemies must break a gate to get in"). This fake measures a little
  // wide, so the boxes' room to spare is tested too.
  const map = MAPS.meadow;
  const hud = createHud();
  for (const faction of FACTION_ORDER) {
    const game = createGame({ map, seed: 1, players: map.slots.map((s, i) => ({ slot: i, faction: i ? 'men' : faction, kind: i ? 'bot' : 'human' })) });
    game.unlock(0, 'all');
    const f = FACTIONS[faction];
    for (const [W, H] of EVERY_SIZE) {
      const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
      const said = () => { const { ctx, texts } = fakeCtx(); hud.draw(ctx, c.view, game, 1, { views: [c.view] }); return texts.map((t) => t.str).join(' '); };
      for (const card of cardList(game, 0)) {
        const def = card.kind === 'building' ? f.buildings[card.key] : f.units[card.key];
        c.arm(card.kind, card.key);
        assert.ok(said().includes(def.desc), `${f.name} ${def.name} at ${W}x${H}`);
      }
      c.view.armed = null;
      for (const [type, desc] of [['action', f.action.desc], ['super', f.super.desc]]) {
        c.view.hoverHud = { type };
        assert.ok(said().includes(desc), `${f.name} ${type} at ${W}x${H}`);
      }
    }
  }
});

test('the newest factions\' special units each say what their numbers do not show, whole in a big window', () => {
  // A net, little ones, mending, a pack, sneaking, a second go, flying, and fire. An Alpha leads only
  // its own player's units, so its note says yours, not friends (friends are teammates too).
  const want = { wrangler: /net/, mama: /Little ones/, capybara: /Mends friends/, alpha: /^Your units near it hit harder/, sheep: /till it bites/, phoenix: /Comes back once/, griffin: /Flies over walls/, dragon: /on fire/ };
  const map = MAPS.meadow;
  const hud = createHud();
  for (const faction of ['nutria', 'werewolves', 'mythical']) {
    const f = FACTIONS[faction];
    const game = createGame({ map, seed: 1, players: map.slots.map((s, i) => ({ slot: i, faction: i ? 'men' : faction, kind: i ? 'bot' : 'human' })) });
    game.unlock(0, 'all');
    const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: 1920, h: 1080 }, hud, coach: false });
    for (const key of f.unitOrder.filter((k) => f.units[k].base === null)) {
      const u = f.units[key];
      const note = unitNote(u);
      if (want[key]) assert.match(note, want[key], `${u.name}: "${note}"`);
      assert.ok(note, `${u.name} has a note`);
      c.arm('unit', key);
      const { ctx, texts } = fakeCtx();
      hud.draw(ctx, c.view, game, 1, { views: [c.view] });
      assert.ok(texts.some((t) => t.str === note), `${u.name}'s note, whole, at 1920x1080`);
      assert.ok(texts.some((t) => t.str === u.name), `${u.name}'s name, whole, at 1920x1080`);
    }
  }
});

test('between rounds the cards keep clear of the minimap, or it waits for the fight, in every window and on every map', () => {
  // With four people on a 1080p screen, the minimap sat over the third card's corner, and at
  // 960 x 540 over its kind and most of its picture.
  const hud = createHud();
  const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    const game = createGame({ map, seed: 1, players: map.slots.map((s, i) => ({ slot: i, faction: 'men', kind: i ? 'bot' : 'human' })) });
    game.skipTo('intermission');
    for (const [W, H] of EVERY_SIZE) {
      const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
      const L = hud.layout(c.view, game);
      const under = L.upgrades.some((r) => over(r, L.minimap));
      assert.equal(L.upgradesOverMinimap, under, `${id} ${W}x${H}`);
      // Only a quarter of a small screen has no room to move them down.
      if (W >= 600) assert.ok(!under, `${id} ${W}x${H}: a card is under the minimap`);
      // And the clock under them still fits over the hint line.
      for (const r of L.upgrades) assert.ok(r.y + r.h + 24 * L.scale <= L.hint.y, `${id} ${W}x${H}: the cards run into the hint line`);
    }
  }
});

test('a card between rounds never cuts its rules short, the super\'s least of all, in every window', () => {
  // Two people at 720p read the super's card cut off mid-word, with its joke shown whole under it.
  const map = MAPS.meadow;
  const hud = createHud();
  for (const faction of FACTION_ORDER) {
    const game = createGame({ map, seed: 1, players: map.slots.map((s, i) => ({ slot: i, faction: i ? 'men' : faction, kind: i ? 'bot' : 'human' })) });
    game.skipTo('intermission');
    const p = game.players[0];
    const ids = UPGRADE_ORDER.filter((id) => { const info = game.upgradeInfo(0, id); return info && info.desc; });
    assert.ok(ids.includes('u_super'));
    // Down to a quarter of a 720p screen. Smaller than that, three cards across leave too little room.
    for (const [W, H] of EVERY_SIZE.filter(([w]) => w >= 638)) {
      const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
      for (let i = 0; i < ids.length; i += 3) {
        p.offers = ids.slice(i, i + 3);
        p.picked = false;
        const { ctx, texts } = fakeCtx();
        hud.draw(ctx, c.view, game, 1, { views: [c.view] });
        const all = texts.map((t) => t.str).join(' ');
        for (const id of p.offers) assert.ok(all.includes(game.upgradeInfo(0, id).desc), `${faction} ${id} at ${W}x${H}`);
      }
    }
  }
});

test('a card between rounds with room for one line of its joke cuts it short with "...", never mid-sentence', () => {
  // With three or four people, a joke with room for one line read 'The moon came out early', and
  // stopped there, as if that were all of it.
  const map = MAPS.volcano;
  const hud = createHud();
  const pieces = (str) => str.split(' ').length >= 2;
  for (const faction of FACTION_ORDER) {
    const game = createGame({ map, seed: 1, players: map.slots.map((s, i) => ({ slot: i, faction: i ? 'men' : faction, kind: i ? 'bot' : 'human' })) });
    game.skipTo('intermission');
    const p = game.players[0];
    const ids = UPGRADE_ORDER.filter((id) => { const info = game.upgradeInfo(0, id); return info && info.desc; });
    for (const [W, H] of [...EVERY_SIZE, [320, 180]]) {
      const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
      for (let i = 0; i < ids.length; i += 3) {
        p.offers = ids.slice(i, i + 3);
        p.picked = false;
        const { ctx, texts } = fakeCtx();
        hud.draw(ctx, c.view, game, 1, { views: [c.view] });
        const drawn = texts.map((t) => t.str);
        const all = drawn.join(' ');
        for (const id of p.offers) {
          const info = game.upgradeInfo(0, id);
          for (const words of [info.desc, info.flavor]) {
            if (!words || all.includes(words)) continue;
            const part = drawn.filter((t) => pieces(t) && words.includes(t));
            const cut = drawn.some((t) => t.endsWith('...') && words.includes(t.slice(0, -3).trimEnd()));
            assert.ok(!part.length || cut, `${faction} ${id} at ${W}x${H}: "${part.join(' / ')}" with no "..."`);
          }
        }
      }
    }
  }
});

test('the HUD layout fits every window size, with nothing on top of anything else', () => {
  // Two, three, four, and six keeps on the top bar; one to four people at the screen; and every
  // card and the super's badge, or none of them yet.
  for (const mapId of ['desert', 'snow', 'meadow', 'volcano']) {
    const map = MAPS[mapId];
    const people = Math.min(4, map.slots.length);
    for (const all of [false, true]) {
      const game = createGame({ map, seed: 1, players: map.slots.map((s, i) => ({ slot: i, faction: FACTION_ORDER[i % FACTION_ORDER.length], kind: i < people ? 'human' : 'bot' })) });
      if (all) for (let i = 0; i < people; i++) game.unlock(i, 'all');
      const hud = createHud();
      for (const [W, H] of EVERY_SIZE) {
        for (let pl = 0; pl < people; pl++) {
          const at = `${mapId} p${pl} ${all ? 'all' : 'first'} ${W}x${H}`;
          const c = createController(game, { player: pl, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
          const L = hud.layout(c.view, game);
          const s = L.scale;
          assert.equal(s, hudScale({ w: W, h: H }));
          const named = { panel: L.panel, dock: L.dock, top: L.top, money: L.money, minimap: L.minimap, hint: L.hint };
          for (const [k, r] of Object.entries(named)) assert.ok(inside(r, W, H), `${at}: ${k} is inside`);
          const keys = Object.keys(named);
          for (let i = 0; i < keys.length; i++) {
            for (let j = i + 1; j < keys.length; j++) assert.ok(!overlap(named[keys[i]], named[keys[j]]), `${at}: ${keys[i]} and ${keys[j]} overlap`);
          }
          // Sixteen cards, every one whole, in the panel, on nothing else, and never smaller than a compact card.
          assert.equal(L.cards.length, 16);
          const others = { dock: L.dock, action: L.action, super: L.super, info: L.info, hint: L.hint, minimap: L.minimap, top: L.top, money: L.money, ...Object.fromEntries(L.parties.map((p) => [`badge ${p.party}`, p])) };
          L.cards.forEach((card, i) => {
            assert.ok(inside(card, W, H) && holds(L.panel, card), `${at}: ${card.key} sits in the panel, in the window`);
            assert.ok(card.w >= 42 * s - 1e-9 && card.h >= 56 * s - 1e-9, `${at}: ${card.key} is ${card.w.toFixed(0)} x ${card.h.toFixed(0)}`);
            for (const [k, r] of Object.entries(others)) assert.ok(!overlap(card, r), `${at}: ${card.key} is on the ${k}`);
            for (let j = i + 1; j < L.cards.length; j++) assert.ok(!overlap(card, L.cards[j]), `${at}: ${card.key} and ${L.cards[j].key}`);
          });
          // The buildings come first, and never share a row with the units.
          const rowOf = (k) => L.cards.filter((x) => x.kind === k).map((x) => x.y);
          if (new Set(L.cards.map((x) => x.y)).size > 1) assert.ok(Math.max(...rowOf('building')) < Math.min(...rowOf('unit')), `${at}: buildings over units`);
          assert.deepEqual(L.parties.map((p) => p.party), [0, 1, 2]);
          for (const r of [...L.parties, L.action]) assert.ok(inside(r, W, H) && holds(L.dock, r), `${at}: badges sit in the dock`);
          // The super's badge, beside the action, once its card is taken.
          if (all) {
            assert.ok(L.super && holds(L.dock, L.super) && !overlap(L.super, L.action) && L.parties.every((b) => !overlap(L.super, b)), `${at}: the super's badge`);
            assert.ok(Math.abs(L.super.y - L.action.y) < 0.01 && L.super.x > L.action.x, `${at}: beside the action`);
          } else assert.equal(L.super, null, `${at}: no super's badge before its card`);
          assert.ok(L.clear.y + L.clear.h <= Math.min(L.panel.y, L.dock.y) + 0.01, `${at}: the clear band ends over the bottom block`);
          assert.ok(!overlap(L.info, L.dock), `${at}: the info box is clear of the dock`);
          for (const u of L.upgrades) {
            assert.ok(inside(u, W, H), `${at}: upgrade card inside`);
            assert.ok(!overlap(u, L.top) && !overlap(u, L.hint), `${at}: upgrade cards clear of the top bar and the hint`);
          }
        }
      }
    }
  }
});

test('the cards stay put when the super comes, and the mouse lands on the card it is over', () => {
  const map = MAPS.meadow;
  for (const [W, H] of EVERY_SIZE) {
    const game = createGame({ map, seed: 1, players: map.slots.map((s, i) => ({ slot: i, faction: 'woodland', kind: i === 0 ? 'human' : 'bot' })) });
    const hud = createHud();
    const c = createController(game, { player: 0, device: 'kbm', rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
    const before = hud.layout(c.view, game).cards.map(({ x, y, w, h }) => ({ x, y, w, h }));
    game.unlock(0, 'all');
    const L = hud.layout(c.view, game);
    assert.deepEqual(L.cards.map(({ x, y, w, h }) => ({ x, y, w, h })), before, `${W}x${H}: the cards did not move`);
    assert.ok(L.super, `${W}x${H}: the badge came`);
    // The controller hit-tests the same rects: the middle of each card is that card.
    for (const card of L.cards) {
      c.update({ pointer: { x: card.x + card.w / 2, y: card.y + card.h / 2, moved: true } }, 1 / 60);
      assert.deepEqual(c.view.hoverHud, { type: 'card', kind: card.kind, key: card.key, locked: false }, `${W}x${H}: ${card.key}`);
    }
    c.update({ pointer: { x: L.super.x + L.super.w / 2, y: L.super.y + L.super.h / 2, moved: true } }, 1 / 60);
    assert.deepEqual(c.view.hoverHud, { type: 'super' });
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
    assert.ok(watched.some((t) => /^Round 1 of 12/.test(t)));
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
  assert.ok(texts.some((t) => t.str.startsWith('Red')), 'names who is still thinking, by color');
  game.skipTo('fight');
  raze(game, game.buildingById(game.players[0].keep), 2);
  game.step(1 / 60);
  ({ ctx, texts } = fakeCtx());
  hud.draw(ctx, c.view, game, 0);
  assert.ok(texts.some((t) => t.str === 'On the couch, money -40%'), 'the couch tag says the money comes slower');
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

// ------------------------------------------------------------------------------------------------
// Small windows: the compact HUD, home framed in the world between its bands, and roads to pick
// ------------------------------------------------------------------------------------------------

function volcano4() {
  const map = MAPS.volcano;
  return createGame({ map, seed: 11, players: map.slots.map((sl, i) => ({ slot: i, faction: ['orcs', 'men', 'dwarves', 'woodland', 'elves', 'elementals'][i], kind: i < 4 ? 'human' : 'bot' })) });
}

test('short windows get the compact HUD; two players at 1080p and big single windows keep the full one', () => {
  for (const [w, h] of [[638, 358], [681, 382], [718, 448], [958, 538], [1280, 720], [1366, 768], [1440, 900]]) assert.ok(isCompact({ w, h }) && !isNarrow({ w, h }), `${w}x${h}`);
  for (const [w, h] of [[958, 1078], [1920, 1080], [800, 900], [798, 898]]) assert.ok(!isCompact({ w, h }) && !isNarrow({ w, h }), `${w}x${h}`);
  const game = volcano4();
  game.unlock(0, 'all');
  const hud = createHud();
  // Sixteen cards and the dock fit one strip only on a big screen. Elsewhere the buildings go on a
  // row of their own over the units: the bands take a bit over a third of the window then.
  for (const [W, H, rows] of [[638, 358, 2], [958, 538, 2], [1280, 720, 2], [1366, 768, 2], [1600, 900, 1]]) {
    const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
    const L = hud.layout(c.view, game);
    assert.equal(L.compact, true);
    assert.ok(L.clear.h / H > (rows === 1 ? 0.7 : 0.55), `${W}x${H}: clear band ${L.clear.h.toFixed(0)} of ${H}`);
    assert.ok(L.top.h < 45 * L.scale && L.money.h < 45 * L.scale);
    assert.ok(L.panel.y >= L.clear.y + L.clear.h && L.dock.y >= L.clear.y + L.clear.h);
    assert.equal(new Set(L.cards.map((k) => k.y)).size, rows, `${W}x${H}: ${rows} rows of cards`);
    if (rows === 2) assert.deepEqual(L.cards.filter((k) => k.y === L.cards[0].y).map((k) => k.kind), Array(6).fill('building'), 'the buildings on top');
    assert.ok(L.panel.x + L.panel.w < L.dock.x, 'the cards and the dock share the strip');
    assert.ok(Math.abs(L.dock.y + L.dock.h - (L.panel.y + L.panel.h)) < 0.01, 'the dock sits on the bottom row');
    c.update(idle(), 1 / 60);
    assert.deepEqual(c.view.clear, L.clear, 'the view tells the renderer what the HUD leaves clear');
  }
});

test('two players side by side on a 720p screen get the compact HUD, its badges on a row over the cards, and bigger words', () => {
  for (const [w, h] of [[638, 718], [638, 720], [681, 766], [718, 898]]) {
    assert.ok(isNarrow({ w, h }) && isCompact({ w, h }), `${w}x${h}`);
    assert.ok(hudScale({ w, h }) > 0.9, `${w}x${h}: scale ${hudScale({ w, h })}, not the ${(w / 960).toFixed(2)} the full layout would get`);
  }
  for (const mapId of ['meadow', 'desert', 'volcano']) {
    const map = MAPS[mapId];
    for (const faction of ['orcs', 'woodland', 'elves']) {
      const game = createGame({ map, seed: 1, players: map.slots.map((s, i) => ({ slot: i, faction, kind: i < 2 ? 'human' : 'bot' })) });
      game.grant(0, 3000);
      game.unlock(0, 'all');
      const hud = createHud();
      const W = 638, H = 718;
      const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
      const L = hud.layout(c.view, game);
      assert.ok(L.compact && L.narrow);
      const named = { panel: L.panel, dock: L.dock, top: L.top, money: L.money, minimap: L.minimap, hint: L.hint };
      for (const [k, r] of Object.entries(named)) assert.ok(inside(r, W, H), `${mapId} ${faction}: ${k} is inside`);
      const keys = Object.keys(named);
      for (let i = 0; i < keys.length; i++) {
        for (let j = i + 1; j < keys.length; j++) assert.ok(!overlap(named[keys[i]], named[keys[j]]), `${mapId} ${faction}: ${keys[i]} and ${keys[j]} overlap`);
      }
      assert.ok(L.dock.y + L.dock.h <= L.panel.y, 'the badges sit on a row over the cards');
      assert.equal(new Set(L.cards.map((k) => k.y)).size, 2, 'two rows of cards: the buildings over the units');
      assert.ok(L.super && holds(L.dock, L.super), 'the super\'s badge fits on the badges\' row');
      for (const card of L.cards) assert.ok(card.x + card.w <= L.panel.x + L.panel.w + 0.01 && card.x + card.w <= W);
      assert.ok(L.clear.y + L.clear.h <= L.dock.y && L.clear.h / H > 0.6, `the world keeps ${(L.clear.h / H * 100).toFixed(0)}% of the window`);
      for (const u of L.upgrades) assert.ok(inside(u, W, H) && !overlap(u, L.top) && !overlap(u, L.hint));
      // Every state draws, and the smallest words are a size up from the 10 px floor they sat at.
      for (const make of [(x) => x.arm('unit', FACTIONS[faction].unitOrder[2]), (x) => x.arm('building', 'tower'), (x) => x.openPartyPicker(0), (x) => { x.view.hoverHud = { type: 'action' }; }, (x) => { x.toast('Somebody is on your lawn.'); x.toast('Round 2. Off you go.'); }]) {
        const d = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
        make(d);
        const { ctx, fonts } = fakeCtx();
        hud.draw(ctx, d.view, game, 1, { views: [d.view], deviceKind: 'pad' });
        const small = Math.min(...fonts.map(pxOf));
        assert.ok(small >= 12, `${mapId} ${faction}: smallest text is ${small} px`);
        // The info box over the bottom block stays clear of the badges.
        const Li = hud.layout(d.view, game);
        if (d.view.armed) assert.ok(Li.info.y + Li.info.h <= Li.dock.y + 0.01 || Li.info.x + Li.info.w <= Li.dock.x);
      }
    }
  }
});

test('a new controller in a small window frames its keep and every home spot in the clear band', () => {
  const game = volcano4();
  const hud = createHud();
  for (const [W, H, step] of [[638, 358, 0], [958, 538, 0], [958, 1078, 1]]) {
    for (let pl = 0; pl < 4; pl++) {
      const c = createController(game, { player: pl, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
      const v = c.view, L = hud.layout(v, game);
      assert.equal(v.zoomStep, step, `${W}x${H} p${pl}: zoom step`);
      if (L.compact) assert.ok(Math.abs(v.cam.zoom - ZOOMS[step] * Math.min(1, Math.max(0.6, L.clear.h / 350))) < 1e-9);
      const keep = game.buildingById(game.players[pl].keep);
      const zone = game.zones.find((z) => z.home === pl);
      for (const t of [keep, ...zone.spots.map((i) => game.spots[i])]) {
        const sx = W / 2 + (t.x - v.cam.x) * v.cam.zoom, sy = H / 2 + (t.y - v.cam.y) * v.cam.zoom;
        assert.ok(sx > 0 && sx < W && sy > L.clear.y - 2 && sy < L.clear.y + L.clear.h + 2, `${W}x${H} p${pl}: ${t.kind || 'spot'} at ${sx.toFixed(0)},${sy.toFixed(0)}`);
      }
      assert.ok(Math.abs(v.cursor.sy - (L.clear.y + L.clear.h / 2)) < 1, 'the cursor starts in the middle of the world we can see');
    }
  }
});

test('in a small window the road picker shows the road it is on, and puts the window back after', () => {
  const game = volcano4();
  const hud = createHud();
  const c = createController(game, { player: 1, device: 'pad1', rect: { x: 0, y: 0, w: 638, h: 358 }, hud, coach: false });
  const v = c.view;
  game.players[1].parties[0].reserve.push('conscript', 'conscript');
  const home = { x: v.cam.x, y: v.cam.y, zoom: v.cam.zoom };
  c.update(press('b'), 1 / 60);
  assert.equal(v.picker.kind, 'party');
  const L = hud.layout(v, game);
  const onScreen = (route) => {
    let seen = 0, n = 0;
    for (let d = 0; d < route.length; d += 20) {
      const pt = pointAlong(route.points, d, route.cum);
      const sx = 319 + (pt.x - v.cam.x) * v.cam.zoom, sy = 179 + (pt.y - v.cam.y) * v.cam.zoom;
      n++;
      if (sx > 0 && sx < 638 && sy > L.banner.y + L.banner.h && sy < L.clear.y + L.clear.h) seen++;
    }
    return seen;
  };
  const where = [];
  for (let k = 0; k < v.picker.routes.length; k++) {
    if (k) c.update(press('rb'), 1 / 60);
    assert.ok(onScreen(v.picker.routes[v.picker.index]) > 15, `road ${k + 1} is on screen below the banner`);
    where.push(`${Math.round(v.cam.x)},${Math.round(v.cam.y)}`);
  }
  assert.equal(new Set(where).size, where.length, 'each road gets its own view');
  c.update(press('lt'), 1 / 60);
  assert.equal(v.picker, null);
  assert.equal(v.party, null);
  assert.deepEqual({ x: v.cam.x, y: v.cam.y, zoom: v.cam.zoom }, home, 'the window is back home');
  // A march puts it back too; an order from the picker leaves it where the player was pointing.
  c.update(press('b'), 1 / 60);
  c.update(press('b'), 1 / 60);
  assert.equal(game.players[1].parties[0].state, 'marching');
  assert.deepEqual({ x: v.cam.x, y: v.cam.y, zoom: v.cam.zoom }, home);
  // A big window does not move at all.
  const big = createController(game, { player: 1, device: 'pad1', rect: { x: 0, y: 0, w: 958, h: 1078 }, hud, coach: false });
  const before = { ...big.view.cam };
  big.update(press('y'), 1 / 60);
  game.players[1].parties[1].reserve.push('conscript');
  big.update(press('y'), 1 / 60);
  assert.equal(big.view.picker.kind, 'party');
  assert.deepEqual({ ...big.view.cam }, before);
});

test('the HUD shows a refusal in the hint box, news under the money, the action\'s info, and a New tag', () => {
  const game = volcano4();
  game.unlock(0, 'cavalry');
  const hud = createHud();
  for (const [W, H, dev] of [[638, 358, 'pad0'], [958, 538, 'kbm'], [958, 1078, 'pad0']]) {
    const c = createController(game, { player: 0, device: dev, rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
    const v = c.view;
    const draw = () => { const f = fakeCtx(); hud.draw(f.ctx, v, game, 1, { views: [v], deviceKind: v.deviceKind }); return f; };
    const atLeast = W >= 958 ? 13 : 10;
    c.toast('Round 2. Off you go.');
    v.toasts.push({ text: 'Not enough Teeth.', t: 0, kind: 'no', life: LIFE.no });
    let { texts, fonts } = draw();
    const L = hud.layout(v, game);
    const no = texts.find((t) => t.str === 'Not enough Teeth.');
    assert.ok(no && no.y > L.hint.y && no.y < L.hint.y + L.hint.h, `${W}x${H}: the refusal is in the hint box`);
    assert.ok(!texts.some((t) => t.str === hintFor(v, game)[0].text), 'the hint steps aside for it');
    const news = texts.find((t) => t.str === 'Round 2. Off you go.');
    assert.ok(news && news.y > L.money.y + L.money.h && news.x < W / 3, `${W}x${H}: news hangs under the money`);
    assert.ok(Math.min(...fonts.map(pxOf)) >= atLeast);
    v.toasts.length = 0;
    v.hoverHud = { type: 'action' };
    ({ texts, fonts } = draw());
    assert.ok(texts.some((t) => t.str.startsWith('Always: Horde.')), `${W}x${H}: the static ability is named`);
    assert.ok(texts.some((t) => t.str === 'Frenzy'), 'and the action');
    assert.ok(Math.min(...fonts.map(pxOf)) >= atLeast);
    v.hoverHud = null;
    v.fresh = { kind: 'unit', key: 'cavalry' };
    ({ texts } = draw());
    assert.ok(texts.some((t) => t.str === 'New'));
    v.fresh = null;
    // No news under a picker's banner.
    c.toast('Somebody is on your lawn.');
    c.openPartyPicker(0);
    ({ texts } = draw());
    assert.ok(!texts.some((t) => t.str === 'Somebody is on your lawn.'));
  }
});

test('the news of a dungeon trip, with PlayStation names, is whole in a window of two at 720p, on every map', () => {
  // 'Parties Circle and Triangle went into the Dragon's Spare Ro...', and 'Party B stopped
  // marching. All your parties are coming he...'. A long line goes a size smaller before it is cut.
  const hud = createHud();
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    const game = createGame({ map, seed: 1, players: map.slots.map((s, i) => ({ slot: i, faction: 'men', kind: i < 2 ? 'human' : 'bot' })) });
    const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: 638, h: 718 }, hud, coach: false });
    const lines = [UI_WORDS.stopped(['Circle', 'Triangle']), toast('delveLost', { party: 'Circle and Triangle', many: true })];
    for (const d of map.dungeons) lines.push(toast('delveIn', { party: 'Circle and Triangle', many: true, name: d.name }), UI_WORDS.firstIn('Purple', d.name), UI_WORDS.wonShut('Purple', d.name, RULES.dungeon.restock));
    for (const line of lines) {
      c.toast(line);
      c.update(idle(), 1 / 60);
      // Measured as Chrome measures Georgia bold: the real column, not one with room to spare.
      const f = fakeCtx({ em: 0.525 });
      hud.draw(f.ctx, c.view, game, 1, { views: [c.view] });
      assert.ok(f.texts.some((t) => t.str === line), `${id}: "${line}" is whole`);
    }
  }
});

test('news keeps off the upgrade cards, and the clear band the renderer is told leaves the news column out', () => {
  const game = volcano4();
  const hud = createHud();
  for (const [W, H] of [[638, 358], [638, 718], [958, 1078]]) {
    const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: W, h: H }, hud, coach: false });
    const v = c.view;
    c.update(idle(), 1 / 60);
    const L0 = hud.layout(v, game);
    assert.equal(L0.news, null);
    assert.deepEqual(v.clear, L0.clear, `${W}x${H}: with no news, the whole band`);
    c.toast('You lost the Turnip Patch.');
    c.toast('Somebody is on your lawn.');
    c.update(idle(), 1 / 60);
    const L = hud.layout(v, game);
    assert.ok(L.news && L.news.n === 2, `${W}x${H}: two in the column`);
    assert.ok(v.clear.y >= L.news.y + L.news.h, `${W}x${H}: the band starts under the news (${v.clear.y.toFixed(0)} vs ${(L.news.y + L.news.h).toFixed(0)})`);
    assert.equal(v.clear.y + v.clear.h, L.clear.y + L.clear.h, 'and ends where it did');
    const f = fakeCtx();
    hud.draw(f.ctx, v, game, 1, { views: [v] });
    const shown = f.texts.find((t) => t.str === 'Somebody is on your lawn.');
    assert.ok(shown && shown.y > L.news.y && shown.y < L.news.y + L.news.row, 'drawn where the column says');
    // An open picker hides the news, and gives the band back.
    c.openPartyPicker(0);
    game.players[0].parties[0].reserve.push('conscript');
    c.openPartyPicker(0);
    c.update(idle(), 1 / 60);
    assert.equal(hud.layout(v, game).news, null);
    c.update(press('lt'), 1 / 60);
    game.players[0].parties[0].reserve.length = 0;
  }
  // Between rounds the cards are up: no news over them, and the band is whole.
  game.skipTo(2);
  const c = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: 958, h: 1078 }, hud, coach: false });
  c.update(idle(), 1 / 60);
  c.toast('You lost the Turnip Patch.');
  c.update(idle(), 1 / 60);
  const L = hud.layout(c.view, game);
  assert.equal(game.phase, 'intermission');
  assert.equal(L.news, null);
  const f = fakeCtx();
  hud.draw(f.ctx, c.view, game, 1, { views: [c.view] });
  assert.ok(f.texts.some((t) => t.str === 'Round 1 is over. Pick one.'));
  assert.ok(!f.texts.some((t) => t.str === 'You lost the Turnip Patch.'), 'no toast over the cards');
  assert.deepEqual(c.view.clear, L.clear);
});

// ------------------------------------------------------------------------------------------------
// The world: dungeons' doors, the land's tricks, and six maps on the title page
// ------------------------------------------------------------------------------------------------

// The world goes on, its news shared out each step, and each controller looks each frame.
function play(game, cs, seconds) {
  const list = Array.isArray(cs) ? cs : [cs];
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
    game.step(1 / 60);
    const events = game.takeEvents();
    for (const c of list) { c.onEvents(events); c.update(idle(), 1 / 60); }
  }
}
// Units of a party standing by the door, sent into its dungeon. They go in at the next zone tick.
function atDoor(game, n, { party = 0, key = 'conscript' } = {}) {
  const d = game.dungeons[0];
  for (let i = 0; i < n; i++) {
    const x = d.x - 30 + i * 30, y = d.y + 40 + party * 26;
    spawnUnit(game, 0, key, x, y, { party, post: { x, y } });
  }
  assert.ok(game.command(0, { type: 'order', party, x: d.x, y: d.y }).ok);
  return d;
}
// Beats the monster at its next blow, with the loot rolls given.
function lootWith(game, cs, ...rolls) {
  const real = game.rng, queue = [...rolls];
  game.rng = Object.assign(() => (queue.length ? queue.shift() : real()), { range: real.range, int: real.int, pick: real.pick, chance: real.chance, shuffle: real.shuffle });
  const d = game.dungeons[0];
  d.hp = 0.001;
  for (let i = 0; i < 60 && d.state !== 'shut'; i++) play(game, cs, 1 / 60);
  game.rng = real;
  assert.equal(d.state, 'shut');
}
const rtWords = (v, game) => (hintFor(v, game).find((h) => h.buttons.length === 1 && h.buttons[0] === 'rt') || {}).text;
const news = (v) => v.toasts.filter((t) => t.kind === 'news').map((t) => t.text);

test("RT on a dungeon's door sends the parties in, and its words say so: open, busy, and shut", () => {
  const { game, c, v, p } = setup({ map: TINY_DEN });
  const d = game.dungeons[0];
  for (const party of [0, 1]) assert.ok(game.command(0, { type: 'recruit', unit: 'conscript', party }).ok);
  // Near enough to the door for the rules: an order here goes in.
  aimAt(c, d.x + 20, d.y - 30);
  c.update(idle(), 1 / 60);
  assert.equal(v.hoverDungeon, 0);
  assert.deepEqual(v.rtWill, { kind: 'dungeon', dungeon: 0, party: null, state: 'open', owner: null, opensIn: 0 });
  assert.equal(rtWords(v, game), 'Send your parties into the Test Cellar');
  c.update(press('rt'), 1 / 60);
  assert.deepEqual(p.parties.map((q) => q.order), [{ x: d.x, y: d.y, dungeon: 0 }, { x: d.x, y: d.y, dungeon: 0 }, null]);
  assert.ok(!news(v).some((t) => /wait by the door/.test(t)), 'an open door is no news');
  // B picks a party (its roads open), and RT on the door sends only that one, in.
  c.update(press('y'), 1 / 60);
  assert.equal(v.picker.kind, 'party');
  c.update(idle(), 1 / 60);
  assert.equal(rtWords(v, game), 'Send party Y into the Test Cellar');
  game.command(0, { type: 'order', party: null, x: 300, y: 300 });
  c.update(press('rt'), 1 / 60);
  assert.equal(v.picker, null);
  assert.deepEqual(p.parties.map((q) => q.order && q.order.dungeon), [undefined, 0, null]);
  c.update(press('lt'), 1 / 60);
  assert.equal(v.party, null);
  // Just past the door's reach, it is a plain order, as the rules have it.
  aimAt(c, d.x + RULES.dungeon.radius + 5, d.y);
  c.update(idle(), 1 / 60);
  assert.equal(v.hoverDungeon, null);
  assert.equal(v.rtWill.kind, 'order');
  // Shut, restocking: they will wait by the door, and the words say how long.
  d.state = 'shut';
  d.shutLeft = 39.2;
  aimAt(c, d.x, d.y);
  c.update(idle(), 1 / 60);
  assert.deepEqual([v.rtWill.state, v.rtWill.opensIn], ['shut', 40]);
  assert.equal(rtWords(v, game), 'Wait by the door. It opens in 40 seconds');
  c.update(press('rt'), 1 / 60);
  assert.deepEqual(p.parties.map((q) => q.order && q.order.dungeon), [0, 0, null], 'they go anyway, and wait');
  assert.equal(lastToast(v), UI_WORDS.waitShut('Your parties'));
  d.shutLeft = 0.4;
  c.update(idle(), 1 / 60);
  assert.equal(rtWords(v, game), 'Wait by the door. It opens in 1 second');
  // Busy with somebody else: they wait for them to come out.
  d.state = 'busy';
  d.shutLeft = 0;
  d.owner = 1;
  c.update(idle(), 1 / 60);
  assert.deepEqual([v.rtWill.state, v.rtWill.owner], ['busy', 1]);
  assert.equal(rtWords(v, game), `Wait by the door. ${colorName(game, 1)} is in there`);
  c.update(press('b'), 1 / 60);
  c.update(press('rt'), 1 / 60);
  assert.equal(lastToast(v), UI_WORDS.waitBusy('Party B', colorName(game, 1)));
  // Busy with our own: in they go.
  d.owner = 0;
  c.update(idle(), 1 / 60);
  assert.equal(v.rtWill.state, 'open');
  // A card in hand means what it always means.
  c.arm('unit', 'conscript');
  c.update(idle(), 1 / 60);
  assert.equal(v.rtWill.kind, 'unitcard');
  c.arm('building', 'tower');
  c.update(idle(), 1 / 60);
  assert.equal(v.rtWill.kind, 'nospot');
  c.update(press('lt'), 1 / 60);
  // The cursor slows over a door, as over anything else it can use.
  const push = (x) => { aimAt(c, x, d.y); c.update(idle(), 1 / 60); const sx = v.cursor.sx; c.update({ aim: { x: 1, y: 0 } }, 1 / 60); return v.cursor.sx - sx; };
  assert.ok(push(d.x - 20) < push(d.x - 300) * 0.6, 'slower on the door');
  // A map with no doors never has one under the cursor.
  const plain = setup();
  aimAt(plain.c, 1100, 900);
  plain.c.update(idle(), 1 / 60);
  assert.equal(plain.v.hoverDungeon, null);
  assert.equal(plain.v.rtWill.kind, 'order');
});

test('RT on a door with only healers sent says they need a fighter, and stops saying so once one goes', () => {
  // Four Treesingers sent to an open door stood there for good, with no word why.
  const { game, c, v, p } = setup({ map: TINY_DEN, factions: ['elves', 'orcs'] });
  const d = game.dungeons[0];
  game.unlock(0, 'all');
  for (let i = 0; i < 2; i++) assert.ok(game.command(0, { type: 'recruit', unit: 'treesinger', party: 0 }).ok);
  aimAt(c, d.x, d.y);
  c.update(press('b'), 1 / 60);
  c.update(idle(), 1 / 60);
  assert.equal(v.rtWill.kind, 'dungeon');
  c.update(press('rt'), 1 / 60);
  assert.equal(p.parties[0].order.dungeon, 0, 'they go, and wait');
  assert.equal(lastToast(v), UI_WORDS.noFighter('Party B', false));
  assert.equal(lastToast(v), 'Party B needs a fighter to go in.');
  c.update(press('lt'), 1 / 60);
  // All the parties, with a Longbow in another one: no such news.
  assert.ok(game.command(0, { type: 'recruit', unit: 'archer', party: 1 }).ok);
  v.toasts.length = 0;
  c.update(idle(), 1 / 60);
  assert.equal(v.rtWill.party, null);
  c.update(press('rt'), 1 / 60);
  assert.ok(!news(v).some((t) => /fighter/.test(t)), news(v).join(' | '));
  // Ours in there already: the healers follow them in, so that is no news either.
  d.state = 'busy';
  d.owner = 0;
  v.toasts.length = 0;
  c.update(press('b'), 1 / 60);
  c.update(press('rt'), 1 / 60);
  assert.ok(!news(v).some((t) => /fighter/.test(t)), news(v).join(' | '));
});

test('a party sent to a door hears when somebody else gets in first, and when they win and it shuts', () => {
  // A party told it would wait till Blue came out stood there 90 seconds after Blue won, with no word.
  const { game, c, v, p } = setup({ map: TINY_DEN });
  const d = game.dungeons[0];
  const red = colorName(game, 1);
  const ev = (phase, extra = {}) => ({ type: 'dungeon', phase, dungeon: d.index, player: 1, x: d.x, y: d.y, ...extra });
  // Nobody of ours is sent there: their trip is no news of ours.
  c.onEvents([ev('enter', { unit: 'grunt' })]);
  assert.deepEqual(news(v), []);
  c.onEvents([ev('fail', { out: 0 })]);
  // Party B on its way there.
  assert.ok(game.command(0, { type: 'recruit', unit: 'conscript', party: 0 }).ok);
  assert.ok(game.command(0, { type: 'order', party: 0, x: d.x, y: d.y }).ok);
  for (let i = 0; i < 60 && !(p.parties[0].count > 0); i++) game.step(1 / 30);
  assert.ok(p.parties[0].count > 0, 'out of the gate');
  game.takeEvents();
  // They get there first: said once, however many of theirs go in.
  d.state = 'busy';
  d.owner = 1;
  c.onEvents([ev('enter', { unit: 'grunt' }), ev('enter', { unit: 'grunt' })]);
  c.onEvents([ev('enter', { unit: 'grunt' })]);
  assert.deepEqual(news(v), [UI_WORDS.firstIn(red, d.name)]);
  // They win, and the door shuts with ours still waiting.
  d.state = 'shut';
  d.shutLeft = RULES.dungeon.restock;
  d.owner = null;
  c.onEvents([ev('loot', { loot: 'gold', amount: 100 })]);
  assert.equal(news(v)[news(v).length - 1], UI_WORDS.wonShut(red, d.name, RULES.dungeon.restock));
  assert.match(UI_WORDS.wonShut(red, d.name, RULES.dungeon.restock), new RegExp(`opens in ${RULES.dungeon.restock} seconds\\.$`));
  // The next trip of theirs is news again.
  v.toasts.length = 0;
  c.onEvents([ev('enter', { unit: 'grunt' })]);
  assert.deepEqual(news(v), [UI_WORDS.firstIn(red, d.name)]);
});

test('a trip into a dungeon: Exploring on the badge, the news once a party, and the loot says who found what', () => {
  const { game, c, v, p } = setup({ map: TINY_DEN });
  const them = createController(game, { player: 1, device: 'pad1', rect: { ...RECT }, hud: fakeHud(), coach: false });
  const cs = [c, them];
  const d = atDoor(game, 3);
  d.hp = d.maxHp = 1e9;
  play(game, cs, 0.5);
  assert.deepEqual([d.state, d.inside.length, p.parties[0].state], ['busy', 3, 'delving']);
  assert.deepEqual(news(v).filter((t) => /went into/.test(t)), ['Party B went into the Test Cellar.'], 'once, for three units');
  assert.deepEqual(news(them.view), [], 'not news for the other side');
  // The badge says so, in a word as long as Marching: it fits a compact badge in a real browser.
  // (This fake measures wide, so a compact badge cuts it short here.)
  assert.equal(HUD_WORDS.states.delving, 'Exploring');
  assert.ok(HUD_WORDS.states.delving.length <= HUD_WORDS.states.marching.length + 1);
  for (const [w, h] of [[1920, 1080], [800, 900], [960, 540], [640, 360]]) {
    const hud = createHud();
    const look = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w, h }, hud, coach: false });
    const f = fakeCtx();
    hud.draw(f.ctx, look.view, game, 1, { views: [look.view] });
    const full = !hud.layout(look.view, game).compact;
    assert.ok(f.texts.some((t) => (full ? t.str === 'Exploring' : t.str.startsWith('Expl'))), `${w}x${h}`);
  }
  // A second party joins them: that is news too, once.
  atDoor(game, 2, { party: 1 });
  play(game, cs, 0.5);
  assert.equal(d.inside.length, 5);
  assert.equal(news(v).filter((t) => t === 'Party Y went into the Test Cellar.').length, 1);
  play(game, cs, 1);
  assert.equal(news(v).filter((t) => /went into/.test(t)).length, 2);
  // Money: both parties found it.
  lootWith(game, cs, 0);
  assert.equal(lastToast(v), `Parties B and Y found ${RULES.dungeon.gold} Crowns.`);
  assert.ok(!news(them.view).some((t) => /found/.test(t)), 'their loot is not our news');
  // It opens again, one level tougher, and everybody hears.
  d.shutLeft = 0.01;
  play(game, cs, 0.1);
  assert.deepEqual([d.state, d.level], ['open', 2]);
  for (const x of [v, them.view]) assert.equal(lastToast(x), 'The Test Cellar is open again.');
  // Armor, for party B's three.
  assert.ok(game.command(0, { type: 'order', party: 0, x: d.x, y: d.y }).ok);
  play(game, cs, 1);
  assert.equal(d.inside.length, 3);
  lootWith(game, cs, RULES.dungeon.loot.gold + 0.01);
  assert.equal(lastToast(v), 'Party B found 3 suits of armor.');
  // A free card, by its name.
  d.shutLeft = 0.01;
  play(game, cs, 0.1);
  assert.ok(game.command(0, { type: 'order', party: 0, x: d.x, y: d.y }).ok);
  play(game, cs, 1);
  const was = { ...p.upgrades };
  lootWith(game, cs, 0.99, 0);
  const id = Object.keys(p.upgrades).find((k) => (p.upgrades[k] || 0) > (was[k] || 0));
  assert.ok(id, 'a card was taken');
  assert.equal(lastToast(v), `Party B found a card: ${game.upgradeInfo(0, id).name}.`);
  // A run that fails: everyone in there goes home, and the monster is left tired.
  d.shutLeft = 0.01;
  play(game, cs, 0.1);
  assert.ok(game.command(0, { type: 'order', party: 0, x: d.x, y: d.y }).ok);
  play(game, cs, 1);
  assert.ok(d.inside.length > 0);
  d.hp = d.maxHp = 1e9;
  for (const r of d.inside) r.hp = 0.001;
  play(game, cs, RULES.dungeon.tick * (d.inside.length + 1));
  assert.equal(d.state, 'open');
  assert.equal(lastToast(v), 'Party B lost. The monster is tired now.');
  assert.notEqual(p.parties[0].state, 'delving');
  // Healers who gave up, and a Phoenix back up: the news from the rules' own events.
  c.onEvents([{ type: 'dungeon', phase: 'fail', dungeon: 0, player: 0, x: d.x, y: d.y, out: 2 }]);
  assert.equal(lastToast(v), 'Your party gave up. Healers need a fighter.');
  c.onEvents([{ type: 'dungeon', phase: 'rise', dungeon: 0, player: 0, x: d.x, y: d.y, unit: 'conscript' }]);
  assert.equal(lastToast(v), `Your ${FACTIONS.men.units.conscript.name} got back up. Not done yet.`);
  // Nonsense is ignored.
  c.onEvents([{ type: 'dungeon', phase: 'loot', dungeon: 7, player: 0 }, { type: 'dungeon' }]);
});

test('the hint line mentions the dungeons once, early in a game on a map with doors, and never after a party goes in', () => {
  const firstGame = (map) => {
    const s = setup({ map, coach: true });
    // The coach's lessons come first: somebody in party B, and off they go.
    s.c.arm('unit', 'conscript');
    s.c.update(press('b'), 1 / 60);
    s.c.update(press('lt'), 1 / 60);
    s.c.update(press('b'), 1 / 60);
    s.c.update(press('b'), 1 / 60);
    assert.equal(s.p.parties[0].state, 'marching');
    return s;
  };
  const { game, c, v } = firstGame(TINY_DEN);
  wait(c, 3);
  assert.equal(v.lesson, null, 'not while the march is news');
  wait(c, 3);
  assert.equal(v.lesson, 'dungeons');
  // With RT's picture, so a child knows what to press, and where.
  assert.match(lineOf(v, game), /\[rt\] (Send|Call) your parties here   \[rt\] On a door: send them in for loot/);
  // Not over a card in hand: the lesson waits.
  c.arm('unit', 'conscript');
  c.update(idle(), 1 / 60);
  assert.equal(v.lesson, null);
  wait(c, 20);
  c.update(press('lt'), 1 / 60);
  c.update(idle(), 1 / 60);
  assert.equal(v.lesson, 'dungeons', 'back once the line is quiet');
  wait(c, 21);
  assert.equal(v.lesson, null);
  wait(c, 30);
  assert.equal(v.lesson, null, 'once a game');
  assert.doesNotMatch(lineOf(v, game), /On a door/);
  // A party sent in before the lesson comes: it never does.
  const early = firstGame(TINY_DEN);
  const d = early.game.dungeons[0];
  aimAt(early.c, d.x, d.y);
  early.c.update(press('rt'), 1 / 60);
  early.c.onEvents(early.game.takeEvents());
  wait(early.c, 30);
  assert.equal(early.v.lesson, null);
  // No doors, no lesson.
  const plain = firstGame(TINY);
  wait(plain.c, 30);
  assert.equal(plain.v.lesson, null);
});

test("the land's first trick of the game is one toast for everyone, and the fog has its word by the clock", () => {
  const map = { ...LONG, effect: 'fog' };
  const game = createGame({ map, seed: 3, players: map.slots.map((s, i) => ({ slot: i, faction: 'men', kind: 'human' })) });
  const hud = createHud();
  const cs = [0, 1].map((player) => createController(game, { player, device: `pad${player}`, rect: { ...RECT }, hud, coach: false }));
  const foggy = () => { const f = fakeCtx(); hud.draw(f.ctx, cs[0].view, game, 1, { views: [cs[0].view] }); return f.texts.some((t) => t.str === HUD_WORDS.foggy); };
  play(game, cs, RULES.effects.fog.first - 1);
  assert.equal(game.fog, 0);
  assert.ok(!foggy());
  play(game, cs, 1.1);
  assert.ok(game.fog > 0);
  for (const c of cs) assert.deepEqual(news(c.view).filter((t) => t === HAZARDS.fog.first).length, 1);
  assert.ok(foggy(), 'Foggy, by the clock');
  // In a small window too, where the top bar is one line.
  const small = createController(game, { player: 0, device: 'pad0', rect: { x: 0, y: 0, w: 640, h: 360 }, hud, coach: false });
  { const f = fakeCtx(); hud.draw(f.ctx, small.view, game, 1, { views: [small.view] }); assert.ok(f.texts.some((t) => t.str === HUD_WORDS.foggy)); }
  play(game, cs, RULES.effects.fog.duration);
  assert.equal(game.fog, 0);
  assert.ok(!foggy(), 'gone when the fog lifts');
  // Once a game: the next fog is not news. (It comes sooner here: a round is shorter than its wait.)
  for (const c of cs) c.view.toasts.length = 0;
  game.effect.next = game.time + 0.5;
  play(game, cs, 1);
  assert.ok(game.effect.times >= 2 && game.fog > 0);
  for (const c of cs) assert.ok(!news(c.view).includes(HAZARDS.fog.first));
  // Every kind says what it is, on its first warning or start, and not on a strike or an end.
  for (const kind of Object.keys(RULES.effects)) {
    const { c, v, game: g } = setup();
    c.onEvents([{ type: 'hazard', kind, phase: 'strike', x: 500, y: 500, r: 100 }, { type: 'hazard', kind, phase: 'end' }]);
    assert.deepEqual(news(v), []);
    assert.deepEqual(v.alerts, []);
    const first = kind === 'fog' ? { type: 'hazard', kind, phase: 'start' } : { type: 'hazard', kind, phase: kind === 'geese' || kind === 'sandstorm' ? 'start' : 'warn', x: 500, y: 500, r: 100 };
    c.onEvents([first]);
    c.onEvents([{ type: 'hazard', kind, phase: 'warn', x: 600, y: 500, r: 100 }]);
    assert.deepEqual(news(v), [HAZARDS[kind].first], kind);
    // Its words say to step aside, so it is trouble too: R3 goes there, and the minimap blinks
    // there. Once, with the words. The fog is everywhere, and has no place.
    if (kind === 'fog') { assert.deepEqual(v.alerts, [], 'the fog has no place'); continue; }
    assert.deepEqual(v.alerts.map((a) => [a.x, a.y, a.kind]), [[500, 500, 'hazard']], kind);
    assert.ok(lineOf(v, g).includes(`[r3] ${HINT_WORDS.goSee}`), `${kind}: ${lineOf(v, g)}`);
    c.update(press('r3'), 1 / 60);
    assert.ok(v.jumpedAt === v.time && !news(v).includes(UI_WORDS.quiet), `${kind}: R3 goes to see`);
  }
});

test("the spectator goes to see the land's tricks and a dungeon with somebody in it, but a real fight wins", () => {
  const game = createGame({ map: TINY_DEN, seed: 1, players: [{ slot: 0, faction: 'men', kind: 'bot' }, { slot: 1, faction: 'orcs', kind: 'bot' }] });
  const s = createSpectator(game, { rect: RECT });
  for (let i = 0; i < 60 * 3; i++) s.update(1 / 60);
  assert.equal(s.goal.why, 'tour');
  s.onEvents([{ type: 'hazard', kind: 'geese', phase: 'start', x: 300, y: 700, r: 110 }, { type: 'hazard', kind: 'fog', phase: 'start' }]);
  for (let i = 0; i < 60 * 1.5; i++) s.update(1 / 60);
  assert.deepEqual([s.goal.why, s.goal.x, s.goal.y], ['hazard', 300, 700]);
  for (let i = 0; i < 60 * 8; i++) s.update(1 / 60);
  assert.equal(s.goal.why, 'tour', 'and back when it is over');
  // Somebody in a dungeon.
  const d = game.dungeons[0];
  d.state = 'busy';
  d.owner = 0;
  d.inside = [{ key: 'conscript', hp: 100, maxHp: 100, party: 0, armored: false, lane: 0, reborn: false, pups: null, litterT: 0 }];
  for (let i = 0; i < 60 * 1.5; i++) s.update(1 / 60);
  assert.deepEqual([s.goal.why, s.goal.x, s.goal.y], ['dungeon', d.x, d.y]);
  // A real fight beats a dungeon, and the land's tricks.
  for (let i = 0; i < 6; i++) spawnUnit(game, 0, 'conscript', 600 + i * 8, 600, {});
  for (let i = 0; i < 6; i++) spawnUnit(game, 1, 'conscript', 640 + i * 8, 620, {});
  s.onEvents([{ type: 'hazard', kind: 'geese', phase: 'start', x: 300, y: 1200, r: 110 }]);
  for (let i = 0; i < 60 * 1.5; i++) s.update(1 / 60);
  assert.equal(s.goal.why, 'fight');
});

// A pretend page, just enough of one for the title page to build itself in Node.
function fakePage() {
  class Node {
    constructor(tag) { this.tagName = String(tag).toUpperCase(); this.kids = []; this.attrs = {}; this.className = ''; this.style = {}; this.hidden = false; this.text = ''; }
    get textContent() { return this.text + this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }
    set textContent(t) { this.kids = []; this.text = String(t); }
    set innerHTML(h) { this.kids = []; this.text = ''; }
    append(...kids) { for (const k of kids) this.kids.push(k instanceof Node ? k : String(k)); }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'hidden') this.hidden = true; }
    getAttribute(k) { return Object.hasOwn(this.attrs, k) ? this.attrs[k] : null; }
    addEventListener() {}
    getContext() { return null; }
    getBoundingClientRect() { return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }; }
    contains() { return true; }
    closest() { return null; }
    all() { return this.kids.flatMap((k) => (k instanceof Node ? [k, ...k.all()] : [])); }
    querySelectorAll(sel) { return this.all().filter((n) => n.className.split(' ').includes(sel.replace(/^\./, ''))); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const was = globalThis.document;
  globalThis.document = { createElement: (t) => new Node(t), createElementNS: (ns, t) => new Node(t), addEventListener() {}, documentElement: new Node('html') };
  return { root: new Node('div'), done: () => { if (was === undefined) delete globalThis.document; else globalThis.document = was; } };
}

test('the title page has all six maps in one row: left and right reach every one, round and round', async () => {
  const page = fakePage();
  try {
    const { createLobby, pictures } = await import('../src/ui/lobby.js');
    // No pictures in Node: the words are what is tested here.
    pictures.thumbing = true;
    pictures.ready = Promise.resolve();
    const looked = [];
    const lobby = createLobby(page.root, { seed: 1, settings: {}, onMap: (id) => looked.push(id) });
    lobby.show();
    const host = lobby.element;
    assert.equal(MAP_ORDER.length, 6);
    const cards = host.querySelectorAll('.map-card');
    assert.equal(cards.length, 6);
    cards.forEach((card, i) => {
      const m = MAPS[MAP_ORDER[i]];
      const text = card.textContent;
      for (const want of [m.name, MODE_WORDS[m.mode], m.blurb, HAZARDS[m.effect].name, LOBBY.dungeons(m.dungeons.length)]) {
        assert.ok(text.includes(want), `${m.id}'s card says ${want}: ${text}`);
      }
    });
    const pressed = (nav, buttons = {}) => lobby.update([{ id: 'kbm', nav, pressed: buttons, held: buttons }], 1 / 60);
    pressed({});   // the first frame after the page shows ignores buttons
    const seen = [];
    for (let i = 0; i < 6; i++) { pressed({ right: true }); seen.push(lobby.mapInFocus); }
    assert.deepEqual(seen, [...MAP_ORDER.slice(1), MAP_ORDER[0]], 'right reaches every map, then wraps');
    pressed({ left: true });
    assert.equal(lobby.mapInFocus, MAP_ORDER[5], 'left wraps the other way');
    assert.ok(looked.includes('castle') && looked.includes('piggy'));
    // The focus is drawn on the card in focus, and only there.
    assert.deepEqual(host.querySelectorAll('.map-card').map((n) => n.className.includes('is-focus')), [false, false, false, false, false, true]);
    // Siege the Castle: each seat says who it is.
    while (lobby.mapInFocus !== 'castle') pressed({ left: true });
    pressed({}, { a: true });
    assert.equal(lobby.step, 'who');
    const castle = host.querySelectorAll('.seat-who').map((n) => n.textContent);
    assert.match(castle[0], /The castle/);
    assert.match(castle[1], /The camp/);
    // Piggy in the Middle: the middle seat is the piggy, and only it.
    pressed({}, { b: true });
    assert.equal(lobby.step, 'where');
    while (lobby.mapInFocus !== 'piggy') pressed({ right: true });
    pressed({}, { a: true });
    const piggy = host.querySelectorAll('.seat-who').map((n) => n.textContent);
    assert.deepEqual(piggy.map((t) => /The piggy/.test(t)), [false, true, false]);
    assert.match(piggy[1], /middle/);
  } finally {
    page.done();
  }
});
