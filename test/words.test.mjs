// The words: every line a player can read keeps to the copy style, names real buttons, and says
// what the menus really do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../src/words.js';
import { MAPS, MAP_ORDER } from '../src/sim/maps.js';
import { FACTION_ORDER, FACTIONS, RULES, UPGRADES, UPGRADE_ORDER, DIFFICULTY, DIFFICULTY_ORDER, PARTIES } from '../src/sim/config.js';
import { createGame } from '../src/sim/game.js';
import { LABELS } from '../src/input.js';
import { TINY } from './helpers/tinymap.mjs';

const {
  refusal, bark, toast, floater, listOf, tip, TIPS, CONTROLS, LOBBY, PAUSE, ENDINGS, AWARDS, TURNED_UP,
  TOASTS, REFUSALS, BARKS, FACTION_BARKS, FLOATERS, CREDITS, HAZARDS, SEAT_ROLES, placeWords,
} = W;

// Every string in a value, walking arrays and objects. Functions are left out: the tests below
// call the ones that matter with real arguments.
function strings(value, out = [], where = '') {
  if (typeof value === 'string') out.push([where, value]);
  else if (Array.isArray(value)) value.forEach((v, i) => strings(v, out, `${where}[${i}]`));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) strings(v, out, `${where}.${k}`);
  return out;
}

// The words that functions make, with the sort of arguments the game passes.
function made() {
  const out = [];
  const say = (where, s) => out.push([where, s]);
  for (const k of Object.keys(REFUSALS)) for (const f of FACTION_ORDER) say(`refusal ${k}`, refusal(k, { faction: f, party: 1, key: 'archer' }));
  for (const k of Object.keys(TOASTS)) say(`toast ${k}`, toast(k, { zone: 'the Hay Bales', name: 'Mine', amount: 12, faction: 'men', round: 2, rounds: RULES.rounds, device: 'Gamepad 2', color: 'Blue' }));
  for (const k of Object.keys(TOASTS)) say(`toast ${k} (empty)`, toast(k, {}));
  // The dungeons' and the land's toasts, with what the controller gives them.
  for (const k of ['delveIn', 'lootGold', 'lootArmor', 'lootCard', 'delveLost', 'delveGaveUp']) {
    say(`toast ${k} one party`, toast(k, { party: 'B', name: 'the Rabbit Hole', amount: 1, faction: 'men', card: 'Sharp Sticks' }));
    say(`toast ${k} two parties`, toast(k, { party: 'B and Y', many: true, name: "the Dragon's Spare Room", amount: 5, faction: 'nutria', card: 'Big Boots' }));
  }
  say('toast delveRise', toast('delveRise', { unit: 'Phoenix', name: 'the Truffle Cellar' }));
  for (const kind of Object.keys(HAZARDS)) say(`toast hazard ${kind}`, toast('hazard', { kind }));
  for (let n = 1; n <= 3; n++) say(`LOBBY.dungeons ${n}`, LOBBY.dungeons(n));
  for (const k of Object.keys(BARKS)) for (const f of FACTION_ORDER) for (let n = 0; n < 1; n += 0.05) say(`bark ${k} ${f}`, bark(k, f, n));
  for (const k of Object.keys(FLOATERS)) say(`floater ${k}`, floater(k, 0.5));
  say('LOBBY.by', LOBBY.by('The Catapults'));
  say('LOBBY.waiting 1', LOBBY.waiting(1));
  say('LOBBY.waiting 3', LOBBY.waiting(3));
  say('LOBBY.counting', LOBBY.counting(3));
  say('LOBBY.taken', LOBBY.taken('Gamepad 1'));
  say('LOBBY.wandered', LOBBY.wandered('Gamepad 1'));
  say('LOBBY.watchLevel', LOBBY.watchLevel('Easy', 'Normal'));
  say('PAUSE.who pad', PAUSE.who('Gamepad 1', 'pad'));
  say('PAUSE.who kbm', PAUSE.who('Keyboard and mouse', 'kbm'));
  say('PAUSE.lost', PAUSE.lost('Gamepad 2', 'pad'));
  say('PAUSE.lost color', PAUSE.lost('Gamepad 2', 'pad', 'Blue'));
  say('PAUSE.alsoWaiting 1', PAUSE.alsoWaiting('Red', 1));
  say('PAUSE.alsoWaiting 2', PAUSE.alsoWaiting('Red and Gold', 2));
  say('ENDINGS.named', ENDINGS.named('Blue and Red', 2));
  say('ENDINGS.watched', ENDINGS.watched('Purple', 1));
  say('ENDINGS.how.time', ENDINGS.how.time(RULES.rounds));
  say('ENDINGS.how.even', ENDINGS.how.even(RULES.rounds));
  say('ENDINGS.took', ENDINGS.took(1));
  say('ENDINGS.took rounds', ENDINGS.took(12, 7));
  for (let n = 0; n < TIPS.length; n++) say(`tip ${n}`, tip(n));
  return out;
}

const ALL = [...strings({ LOBBY, PAUSE, ENDINGS, TIPS, CONTROLS, AWARDS, TURNED_UP, CREDITS, BARKS, FACTION_BARKS, FLOATERS, HAZARDS, SEAT_ROLES, TITLE: W.TITLE, TEASE: W.TEASE, PREMISE: W.PREMISE }), ...made()];

// The buttons a [mark] may name: a gamepad's, then the keyboard's.
const PAD_MARKS = ['A', 'B', 'X', 'Y', 'RT', 'LT', 'LB', 'RB', 'L3', 'R3', 'Start', 'Back'];
const KEY_MARKS = ['Space', 'Enter', 'Backspace', 'Esc', 'Tab', 'Q', 'E', 'H', 'G', 'P', 'F', 'R', '1', '2', '3'];
const marks = (s) => [...s.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]);

test('the four old helpers keep their names and shapes', () => {
  assert.equal(typeof refusal, 'function');
  assert.equal(typeof bark, 'function');
  assert.equal(typeof toast, 'function');
  assert.equal(typeof floater, 'function');
  assert.equal(refusal('gold', { faction: 'elves' }), 'Not enough Moonpetals.');
  assert.equal(refusal('no such reason'), REFUSALS.bad());
  assert.equal(toast('no such toast'), '');
  assert.equal(floater('no such floater'), '');
});

test('every word the pictures float up has its lines here, so these tests read them', () => {
  const fx = readFileSync(new URL('../src/gfx/fx.js', import.meta.url), 'utf8');
  const kinds = [...new Set([...fx.matchAll(/floatWord\('([a-z]+)'/g)].map((m) => m[1]))];
  assert.ok(kinds.length > 10, `fx.js asks for ${kinds.length} kinds`);
  for (const k of kinds) assert.ok(FLOATERS[k] && FLOATERS[k].length, `FLOATERS.${k}`);
});

test('no line is empty or says undefined, null, NaN, or [object Object]', () => {
  for (const [where, s] of ALL) {
    assert.equal(typeof s, 'string', where);
    if (where.includes('instrumental')) continue;
    assert.ok(s.trim().length > 0, `${where} is empty`);
    assert.doesNotMatch(s, /undefined|null|NaN|\[object Object\]/, `${where}: ${s}`);
  }
});

test('no emoji, and no exclamation marks', () => {
  for (const [where, s] of ALL) {
    assert.doesNotMatch(s, /!/, `${where}: ${s}`);
    assert.doesNotMatch(s, /\p{Extended_Pictographic}/u, `${where}: ${s}`);
  }
});

test('every [mark] names a real button or key, and the brackets match', () => {
  for (const [where, s] of ALL) {
    assert.equal((s.match(/\[/g) || []).length, (s.match(/\]/g) || []).length, `${where}: ${s}`);
    for (const m of marks(s)) assert.ok(PAD_MARKS.includes(m) || KEY_MARKS.includes(m), `${where} names [${m}]`);
  }
});

test('every tip that names a gamepad button also names a key or a click', () => {
  for (const [n, t] of TIPS.entries()) {
    const ms = marks(t);
    const pad = ms.filter((m) => PAD_MARKS.includes(m) && !KEY_MARKS.includes(m));
    if (!pad.length) {
      // No button by name without its key box, either: 'RT on the map' would slip past the marks.
      assert.doesNotMatch(t, /\b(RT|LT|LB|RB|L3|R3)\b(?!\])/, `tip ${n} names a button without a key box: ${t}`);
      continue;
    }
    assert.ok(ms.some((m) => KEY_MARKS.includes(m)) || /click/i.test(t), `tip ${n} is gamepad only: ${t}`);
  }
  assert.equal(tip(0), TIPS[0]);
  assert.equal(tip(TIPS.length), TIPS[0]);
  assert.equal(tip(-1), TIPS[TIPS.length - 1]);
});

test('the title page tells the keyboard what to press, not just a gamepad', () => {
  // A on the keyboard is the A key, which moves left. Lines on the shared screen name both.
  for (const key of ['choose', 'sitHere', 'whoHint', 'controlsHint', 'menuButtons', 'whereHint', 'watchKeys']) {
    const ms = marks(LOBBY[key]);
    if (ms.some((m) => PAD_MARKS.includes(m))) assert.ok(ms.some((m) => KEY_MARKS.includes(m)), `LOBBY.${key}: ${LOBBY[key]}`);
  }
  assert.match(LOBBY.choose, /\[Enter\]/);
});

test('only the seat that A would fill says to sit there', () => {
  assert.match(LOBBY.sitHere, /sit here/);
  assert.doesNotMatch(LOBBY.free, /\[A\]|play here|sit here/);
});

test('the band line never promises that a gamepad can wake the band', () => {
  // Browsers only let sound start after a key or a click. A gamepad button does not count.
  for (const s of [LOBBY.bandAsleep, toast('bandWaiting')]) {
    assert.match(s, /key/);
    assert.match(s, /click/);
    assert.doesNotMatch(s, /any button|gamepad/i);
  }
});

test('the give-up question says A presses the lit button', () => {
  // A used to mean yes while No was lit, so B then A ended the game for everyone.
  for (const kind of ['pad', 'kbm']) {
    assert.match(PAUSE.reallyKeys[kind], /lit one/);
    assert.doesNotMatch(PAUSE.reallyKeys[kind], /for yes/);
  }
  assert.match(ENDINGS.moveHint, /lit one/);
  assert.equal(PAUSE.who('Keyboard and mouse', 'kbm'), 'The keyboard pressed pause.');
  assert.equal(PAUSE.who('Gamepad 2', 'pad'), 'Gamepad 2 pressed pause.');
  assert.match(PAUSE.lost('Gamepad 2', 'pad', 'Blue'), /^Blue's gamepad wandered off\./);
});

test('taking a zone reads right whatever the zone is called', () => {
  for (const id of MAP_ORDER) {
    for (const z of MAPS[id].zones) {
      const s = toast('captured', { zone: z.name });
      assert.equal(s, `You took ${z.name}.`);
      assert.doesNotMatch(s, /\bis yours\b/);
    }
  }
  assert.equal(toast('captured', { zone: 'the Hay Bales' }), 'You took the Hay Bales.');
  assert.equal(toast('lostZone', { zone: 'the Hay Bales' }), 'You lost the Hay Bales.');
  assert.equal(toast('captured', {}), 'You took a zone.');
});

test('lists keep the Oxford comma', () => {
  assert.equal(listOf([]), '');
  assert.equal(listOf(['Blue']), 'Blue');
  assert.equal(listOf(['Blue', 'Red']), 'Blue and Red');
  assert.equal(listOf(['Blue', 'Red', 'Gold']), 'Blue, Red, and Gold');
  assert.equal(listOf(['Blue', '', 'Gold']), 'Blue and Gold');
  // A list of three or more keys or buttons in a line has its comma too: '[B], [Y], or [X]'.
  for (const [where, s] of ALL) {
    assert.doesNotMatch(s, /\[[^\]]+\], \[[^\]]+\] (or|and) \[/, `${where}: ${s}`);
  }
});

test('the controls table has every row filled, once', () => {
  const ids = new Set();
  for (const r of CONTROLS) {
    assert.ok(!ids.has(r.id), `two rows called ${r.id}`);
    ids.add(r.id);
    for (const k of ['pad', 'kbm', 'does']) assert.ok(typeof r[k] === 'string' && r[k].length, `${r.id}.${k}`);
  }
  // The other ways that work are listed too.
  assert.match(CONTROLS.find((r) => r.id === 'cards').pad, /D-pad/);
  assert.match(CONTROLS.find((r) => r.id === 'pause').kbm, /\bP\b/);
});

test('the super has its row, on the buttons src/input.js gives it, and the new refusals have words', () => {
  const row = CONTROLS.find((r) => r.id === 'super');
  assert.ok(row, 'a row for the super');
  assert.deepEqual(row.buttons, ['super']);
  assert.equal(row.pad, LABELS.pad.super);
  assert.equal(row.kbm, LABELS.kbm.super);
  assert.match(row.does, new RegExp(`after round ${RULES.superRound}\\.`), 'it says when its card comes');
  // Back is the super in a fight, so it does not pause.
  assert.doesNotMatch(CONTROLS.find((r) => r.id === 'pause').pad, /Back/);
  for (const k of ['zone', 'walled', 'wall', 'locked', 'cooldown']) assert.notEqual(refusal(k), REFUSALS.bad(), `refusal ${k} has its own words`);
  assert.match(PAUSE.superLater, new RegExp(`after round ${RULES.superRound}:$`));
  assert.equal(toast('super', { color: 'Red', name: 'Static Shock' }), 'Red used Static Shock.');
  assert.equal(toast('wallDown', { zone: 'the Hay Bales' }), 'Your wall around the Hay Bales fell over.');
});

test('the dungeons and the land have their words: a toast for each, a tip for each, and a name on each map card', () => {
  // Every map's terrain effect, and every kind the rules have, is named and gets a first toast.
  const kinds = new Set([...Object.keys(RULES.effects), ...MAP_ORDER.map((id) => MAPS[id].effect).filter(Boolean)]);
  for (const kind of kinds) {
    assert.ok(HAZARDS[kind], `HAZARDS.${kind}`);
    assert.ok(HAZARDS[kind].name && !/\./.test(HAZARDS[kind].name), `HAZARDS.${kind}.name is a name: ${HAZARDS[kind].name}`);
    // The first toast hangs in a narrow column: two people side by side on a 720p screen.
    assert.ok(toast('hazard', { kind }).length <= 50, `the ${kind} toast is short: ${toast('hazard', { kind })}`);
    assert.equal(toast('hazard', { kind }), HAZARDS[kind].first);
  }
  assert.ok(toast('hazard', {}).length > 0, 'an unknown kind still says something');
  // A tip for dungeons, and one for each map's effect that names its map.
  assert.ok(TIPS.some((t) => /dungeon/i.test(t) && /\[RT\]/.test(t) && /click/.test(t)), 'a tip says how to send a party into a dungeon');
  assert.ok(TIPS.some((t) => /loot/i.test(t) && /armor/.test(t) && /card/.test(t)), 'a tip says what the loot is');
  for (const id of MAP_ORDER) assert.ok(TIPS.some((t) => t.startsWith(`On ${MAPS[id].name},`)), `a tip for ${id}'s ${MAPS[id].effect}`);
  // The dungeon toasts name the party, and the dungeon or the amount or the card. They fit the news
  // column of two people side by side on a 720p screen, with the longest names there are.
  assert.equal(toast('delveIn', { party: 'B', name: 'the Rabbit Hole' }), 'Party B went into the Rabbit Hole.');
  assert.equal(toast('lootGold', { party: 'B and Y', many: true, amount: 220, faction: 'elves' }), 'Parties B and Y found 220 Moonpetals.');
  assert.equal(toast('lootArmor', { party: '1', amount: 3 }), 'Party 1 found 3 suits of armor.');
  assert.equal(toast('lootArmor', { party: 'X', amount: 1 }), 'Party X found a suit of armor.');
  assert.equal(toast('lootCard', { party: 'Y', card: 'Big Boots' }), 'Party Y found a card: Big Boots.');
  assert.equal(toast('delveOpen', { name: "the Dragon's Spare Room" }), "The Dragon's Spare Room is open again.");
  const longest = MAP_ORDER.flatMap((id) => MAPS[id].dungeons || []).reduce((a, d) => (d.name.length > a.length ? d.name : a), '');
  // A dungeon gives a boost card (dungeons.js), by the name its player's faction calls it.
  let card = '';
  for (const f of FACTION_ORDER) {
    const g = createGame({ map: TINY, seed: 1, players: [{ slot: 0, faction: f, kind: 'human' }, { slot: 1, faction: 'men', kind: 'bot' }] });
    for (const id of UPGRADE_ORDER) {
      const name = UPGRADES[id].kind === 'boost' ? (g.upgradeInfo(0, id) || {}).name || '' : '';
      if (name.length > card.length) card = name;
    }
  }
  const money = FACTION_ORDER.reduce((a, f) => (FACTIONS[f].currency.name.length > FACTIONS[a].currency.name.length ? f : a));
  for (const k of ['delveIn', 'lootGold', 'lootArmor', 'lootCard', 'delveLost', 'delveGaveUp', 'delveRise', 'delveOpen']) {
    const line = toast(k, { party: 'Circle', name: longest, amount: 999, faction: money, card, unit: 'Phoenix' });
    assert.ok(line.length <= 52, `${k} is short: ${line} (${line.length})`);
  }
  assert.equal(LOBBY.dungeons(1), 'A dungeon');
  assert.equal(LOBBY.dungeons(3), 'Three dungeons');
});

test('the seats say who they are on the maps where that matters, one line for each seat', () => {
  for (const [id, roles] of Object.entries(SEAT_ROLES)) {
    assert.ok(MAPS[id], `SEAT_ROLES.${id} is a map`);
    assert.equal(roles.length, MAPS[id].slots.length, `one role, or null, for each of ${id}'s seats`);
  }
  // Siege the Castle: the castle at the bottom is seat 0, and the camp is at the top. A child does
  // not know 'besiegers', and the README, the map card, and Camp Knock-Knock all say camp.
  assert.match(SEAT_ROLES.castle[0], /castle/i);
  assert.match(SEAT_ROLES.castle[1], /camp/i);
  assert.doesNotMatch(SEAT_ROLES.castle[1], /besieg/i);
  assert.ok(MAPS.castle.zones.some((z) => z.home === 0 && z.startWall), 'seat 0 of the castle map starts walled');
  // Piggy in the Middle: seat 1 is the middle, and the piggy. Its place says middle too.
  assert.match(SEAT_ROLES.piggy[1], /piggy/i);
  assert.deepEqual(SEAT_ROLES.piggy.map(Boolean), [false, true, false]);
  const ys = MAPS.piggy.slots.map((s) => s.keep.y);
  assert.ok(ys[1] > ys[2] && ys[1] < ys[0], 'seat 1 of the piggy map is the middle keep');
  const k = MAPS.piggy.slots[1].keep;
  assert.equal(placeWords(k.x, k.y, MAPS.piggy.width, MAPS.piggy.height), 'Middle');
});

test('prizes have one name each, and the ending says whose keeps stand', () => {
  const names = new Set();
  for (const a of [...AWARDS, TURNED_UP]) {
    assert.ok(!names.has(a.name), `two prizes called ${a.name}`);
    names.add(a.name);
    assert.ok(a.line && a.line.endsWith('.'), a.name);
    // In this game a host is the one you sleep on when your keep falls. No prize may use the word.
    assert.doesNotMatch(a.name, /\bHost\b/);
  }
  assert.doesNotMatch(ENDINGS.how.conquest, /Every other keep/);
});

test('Open-Plan Living counts a wall once, as the Built column does, however many gates it has', () => {
  const g = createGame({ map: MAPS.desert, seed: 1, players: MAPS.desert.slots.map(() => ({ kind: 'human', faction: 'men' })) });
  for (const p of g.players) { g.grant(p.id, 5000); g.unlock(p.id, 'all'); }
  const home = (id) => g.zones.findIndex((z) => z.home === id);
  assert.ok(g.command(0, { type: 'wall', zone: home(0) }).ok, 'player 0 walls home');
  const spots = g.spots.map((s, i) => i).filter((i) => g.spots[i].zone === home(1)).slice(0, 2);
  for (const i of spots) assert.ok(g.command(1, { type: 'build', kind: 'mine', spot: i }).ok, 'player 1 builds a mine');
  assert.ok(g.walls.find((w) => w.owner === 0).gates.length > 1, 'the wall has more than one gate');
  const garden = AWARDS.find((a) => a.id === 'garden');
  assert.deepEqual(g.players.slice(0, 2).map((p) => garden.score(p, g)), [1, 2]);
});

// ------------------------------------------------------------------------------------------------
// The words in config.js: every card, every tip line about the rules, and every level. Numbers
// there are typed by hand, so these read each number a line says and check it against the field
// it quotes. When a number changes and its words do not, they fail, and name the card.
// ------------------------------------------------------------------------------------------------

// Every line a player can read in config.js, with where it lives.
function factionLines(id) {
  const f = FACTIONS[id];
  const out = [[`${f.name} blurb`, f.blurb]];
  for (const part of ['static', 'action']) {
    const s = f[part];
    out.push([`${f.name} ${s.name} (${part})`, s.desc], [`${f.name} ${s.upgrade.name} (${part} card)`, s.upgrade.desc], [`${f.name} ${s.upgrade.name} (${part} card flavor)`, s.upgrade.flavor]);
  }
  // The super is its own card: its name, desc, and flavor.
  out.push([`${f.name} ${f.super.name} (super)`, f.super.desc], [`${f.name} ${f.super.name} (super flavor)`, f.super.flavor]);
  for (const [key, u] of Object.entries(f.units)) {
    out.push([`${f.name} ${u.name} (${key})`, u.desc]);
    if (u.flavor) out.push([`${f.name} ${u.name} (${key} flavor)`, u.flavor]);
  }
  for (const [kind, b] of Object.entries(f.buildings)) {
    out.push([`${f.name} ${b.name} (${kind})`, b.desc]);
    if (b.flavor) out.push([`${f.name} ${b.name} (${kind} flavor)`, b.flavor]);
  }
  return out;
}
function configLines() {
  const out = FACTION_ORDER.flatMap(factionLines);
  for (const id of UPGRADE_ORDER) {
    const u = UPGRADES[id];
    if (u.desc) out.push([`${u.name} (${id})`, u.desc], [`${u.name} (${id} flavor)`, u.flavor]);
  }
  for (const id of DIFFICULTY_ORDER) out.push([`${DIFFICULTY[id].name} (difficulty)`, DIFFICULTY[id].desc]);
  return out;
}
// Every name a player can read on a map: its name and blurb, its zones, junctions, roads, landmarks,
// and dungeons.
function mapLines() {
  const out = [];
  for (const id of MAP_ORDER) {
    const m = MAPS[id];
    out.push([`${id} name`, m.name], [`${id} blurb`, m.blurb]);
    for (const z of m.zones) out.push([`${id} zone ${z.id}`, z.name]);
    for (const [k, n] of Object.entries(m.nodes)) if (n.name) out.push([`${id} junction ${k}`, n.name]);
    for (const e of m.edges) if (e.name) out.push([`${id} road ${e.a}-${e.b}`, e.name]);
    for (const f of m.features) if (f.name) out.push([`${id} landmark`, f.name]);
    for (const d of m.dungeons || []) out.push([`${id} dungeon ${d.id}`, d.name]);
  }
  return out;
}

// The numbers a line says, in order: digits ('20%', '4.5', '7'), counting words ('three'), and
// rough shares ('half', 'a third', 'twice'). 'One' is left out: it is mostly 'each one'.
const COUNTS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const SHARES = { half: 0.5, 'a third': 1 / 3, 'a quarter': 0.25, twice: 2, double: 2 };
const NUMBER = new RegExp(`(\\d+(?:\\.\\d+)?)(%?)|\\b(${[...Object.keys(SHARES), ...Object.keys(COUNTS)].join('|')})\\b`, 'gi');
function saidIn(line) {
  return [...line.matchAll(NUMBER)].map((m) => {
    if (m[1] !== undefined) {
      const places = (m[1].split('.')[1] || '').length;
      return m[2] ? { text: m[0], value: Number(m[1]) / 100, places: places + 2 } : { text: m[0], value: Number(m[1]), places };
    }
    const w = m[3].toLowerCase();
    return w in COUNTS ? { text: m[0], value: COUNTS[w], places: 0 } : { text: m[0], value: SHARES[w], rough: true };
  });
}

// A number is said fairly when the truth, rounded the way the line rounds it, is what it says
// ('7 seconds' for 7.2, '36%' for 0.364). 'Half', 'a third', and 'twice' may be a tenth off.
const roundTo = (n, places) => Math.round(n * 10 ** places) / 10 ** places;
function fair(said, truth) {
  if (!Number.isFinite(truth)) return false;
  if (said.rough) return Math.abs(truth - said.value) <= said.value * 0.1;
  return Math.abs(roundTo(truth, said.places) - said.value) < 1e-9;
}
const shown = (n) => String(roundTo(n, 3));

// A claim: a line, the numbers it should say in order ([truth or [truths], 'the field']), any
// numbers that only count things in the picture, and promises in words ([true or false, 'what']).
function checkClaim(problems, { where, line, says = [], picture = [], holds = [] }) {
  if (typeof line !== 'string' || !line) { problems.push(`${where} has no words`); return; }
  const said = saidIn(line).filter((n) => !picture.includes(n.text.toLowerCase()));
  if (said.length !== says.length) {
    const has = said.map((n) => `'${n.text}'`).join(', ') || 'no number';
    const wants = says.map(([, what]) => what).join(', ') || 'none';
    problems.push(`${where} says ${has}, but the test expects these, in order: ${wants}. "${line}"`);
    return;
  }
  says.forEach(([truth, what], i) => {
    for (const t of [].concat(truth)) {
      if (!fair(said[i], t)) problems.push(`${where} says '${said[i].text}' for ${what}, but the rules make it ${shown(t)}. "${line}"`);
    }
  });
  for (const [ok, what] of holds) if (!ok) problems.push(`${where} promises ${what}, and the rules do not. "${line}"`);
}
function noProblems(problems) {
  assert.equal(problems.length, 0, `\n  ${problems.join('\n  ')}`);
}

// A player's numbers on the first second of a game: what their faction's always-on knack
// already does to their barracks and mines (Drill Sergeant and Deep Veins).
function startMods(faction) {
  const g = createGame({ map: TINY, seed: 1, players: [{ kind: 'human', faction }, { kind: 'bot', faction: 'men' }] });
  return g.players[0].mods;
}

// What each always-on knack and each action says, by id. A new one needs a line here.
const STATIC_SAYS = {
  keen: (s) => ({ desc: [[s.range, 'range']], up: [[s.strongRange, 'strongRange']] }),
  veins: (s) => ({ desc: [[s.mine, 'mine']], up: [[s.strongMine, 'strongMine']] }),
  drill: (s) => ({ desc: [[s.train, 'train'], [s.discount, 'discount']], up: [[s.strongTrain, 'strongTrain'], [s.strongDiscount, 'strongDiscount']] }),
  horde: (s) => ({ desc: [[s.discount, 'discount'], [s.room, 'room']], up: [[s.strongDiscount, 'strongDiscount'], [s.strongRoom, 'strongRoom']] }),
  regrow: (s) => ({ desc: [[s.calm, 'calm'], [s.rate, 'rate']], up: [[s.calm, 'calm'], [s.strongRate, 'strongRate']] }),
  unstable: (s) => ({ desc: [], up: [], upHolds: [[s.strongDmg > s.dmg && s.strongRadius > s.radius, 'harder and wider bursts']] }),
  gnaw: (s) => ({ desc: [[s.buildings, 'buildings']], up: [[s.strongBuildings, 'strongBuildings']] }),
  snack: (s) => ({ desc: [[s.share, 'share']], up: [[s.strongShare, 'strongShare']] }),
  believe: (s) => ({ desc: [[s.chance, 'chance']], up: [[s.strongChance, 'strongChance']] }),
};
const ACTION_SAYS = {
  storm: (a) => ({ desc: [[a.duration, 'duration']], up: [[a.strongDuration, 'strongDuration']] }),
  quake: (a) => ({
    desc: [[a.stun, 'stun']], holds: [[a.buildingDmg > 0, 'harm to buildings']],
    up: [[a.strongStun, 'strongStun']], upHolds: [[a.strongBuildingDmg > a.buildingDmg * 1.25, 'much more harm to buildings']],
  }),
  call: (a) => ({
    desc: [[a.count, 'count'], [a.life, 'life']],
    up: [[a.strongCount, 'strongCount'], [a.count, 'count']],
    upFlavor: [[a.strongCount - a.count, 'strongCount less count']],
  }),
  frenzy: (a) => ({
    desc: [[a.duration, 'duration']], up: [[a.strongDuration, 'strongDuration']],
    holds: [[a.friends === true, 'friends\' units too'], [RULES.status.hasteMove > 1 && RULES.status.hasteAttack > 1, 'walking and attacking faster']],
  }),
  tangle: (a) => ({ desc: [[a.duration, 'duration']], up: [[a.strongDuration, 'strongDuration']], holds: [[a.squeeze > 0, 'a squeeze']] }),
  meteor: (a) => ({ desc: [], up: [[a.strongRadius / a.radius - 1, 'strongRadius over radius']] }),
  swarm: (a) => ({
    desc: [[a.count, 'count'], [a.life, 'life']], up: [[a.strongCount, 'strongCount'], [a.count, 'count']],
    holds: [[a.radius === 0, 'anywhere at all, with no circle']],
  }),
  howl: (a) => ({ desc: [[a.duration, 'duration']], up: [[a.strongDuration, 'strongDuration']], holds: [[a.radius > 0, 'a circle']] }),
  rainbow: (a) => ({
    desc: [[a.duration, 'duration'], [a.mend, 'mend']], up: [[a.strongDuration, 'strongDuration']],
    holds: [[a.radius > 0 && a.dazzle > 0 && RULES.status.weak < 1, 'a circle, and enemies who hit softer'],
      // 'mend 14 a second' left a child asking 14 what: every mending line says health.
      [/\bmend \d+ health a second\b/.test(a.desc), 'health mended, as the other mending lines say']],
  }),
};

test('every always-on knack and action, and its card, says the numbers the rules use', () => {
  const problems = [];
  for (const id of FACTION_ORDER) {
    const f = FACTIONS[id];
    for (const [part, table] of [['static', STATIC_SAYS], ['action', ACTION_SAYS]]) {
      const s = f[part];
      if (!table[s.id]) { problems.push(`${f.name} ${s.name} (${part} ${s.id}) has no line in the test's ${part} table`); continue; }
      const c = table[s.id](s);
      checkClaim(problems, { where: `${f.name} ${s.name}`, line: s.desc, says: c.desc, holds: c.holds });
      checkClaim(problems, { where: `${f.name} ${s.upgrade.name} card`, line: s.upgrade.desc, says: c.up, holds: c.upHolds });
      if (c.upFlavor) checkClaim(problems, { where: `${f.name} ${s.upgrade.name} card's flavor`, line: s.upgrade.flavor, says: c.upFlavor });
    }
  }
  noProblems(problems);
});

// What each super says, by id. A new one needs a line here.
const SUPER_SAYS = {
  moonrise: () => ({ desc: [] }),
  gerald: (s, f) => ({
    desc: [[s.life, 'life']],
    holds: [[!!f.units[s.unit] && f.units[s.unit].traits.buildingsOnly === true && f.units[s.unit].buyable === false, 'a mole who knocks on buildings, and cannot be bought']],
  }),
  lunch: (s) => ({ desc: [[s.duration, 'duration']] }),
  family: (s, f) => ({
    desc: [[s.count, 'count']],
    holds: [[!!f.units[s.unit] && s.desc.includes(f.units[s.unit].name), 'the units it names']],
  }),
  // A wrapped mine still digs (game.js), so the words say so, or a child aims the vines at mines for nothing.
  overgrowth: (s) => ({ desc: [[s.duration, 'duration'], [s.keepDuration, 'keepDuration']], holds: [[s.radius > 0, 'a circle'], [/\bmines dig on\b/i.test(s.desc), 'mines dig on']] }),
  shock: (s) => ({ desc: [[s.stun, 'stun']], holds: [[s.dmg > 0 && s.radius === 0, 'a jolt, everywhere on the map']] }),
  chew: (s) => ({ desc: [[s.duration, 'duration'], [s.mult, 'mult']] }),
  // 'Heal twice as much from bites': Midnight Snack, the Werewolves' gift. Not 'snack twice as much':
  // in this game a snack is what a beaten unit goes home for, so that read as a drawback.
  moon: (s, f) => ({
    desc: [[s.duration, 'duration'], [s.dmg, 'dmg'], [s.speed, 'speed'], [s.snack, 'snack']],
    holds: [[/\bheal twice as much from (their )?bites\b/i.test(s.desc) && !/\bsnack\b/i.test(s.desc) && f.static.id === 'snack', 'more healing from bites']],
  }),
  mom: (s) => ({ holds: [[s.speed > 0 && s.length > s.beyond && s.dmg > 0 && s.buildingDmg > 0 && s.reach > 0, 'a dragon who scorches what she flies over']] }),
};

test('every super has its words, and says the numbers the rules use', () => {
  const problems = [];
  const ids = new Set();
  for (const id of FACTION_ORDER) {
    const f = FACTIONS[id];
    const s = f.super;
    if (ids.has(s.id)) problems.push(`two supers called ${s.id}`);
    ids.add(s.id);
    for (const k of ['name', 'desc', 'flavor']) if (typeof s[k] !== 'string' || !s[k]) problems.push(`${f.name} super has no ${k}`);
    if (!SUPER_SAYS[s.id]) { problems.push(`${f.name} ${s.name} (super ${s.id}) has no line in the test's super table`); continue; }
    const c = SUPER_SAYS[s.id](s, f);
    checkClaim(problems, { where: `${f.name} ${s.name} (super)`, line: s.desc, says: c.desc, holds: c.holds });
  }
  noProblems(problems);
});

// What special units say, by key. Any unit not here may say no numbers at all.
const UNIT_SAYS = {
  bladedancer: (u) => [[u.traits.dodge, 'traits.dodge']],
  shieldbeard: (u) => [[[u.traits.resist.shot, u.traits.resist.siege, u.traits.resist.magic], 'traits.resist, shot, siege, and magic']],
  berserker: (u) => [[u.traits.berserk.maxRate, 'traits.berserk.maxRate']],
  goblinstack: (u) => [[u.traits.coat.count, 'traits.coat.count']],
  frostling: (u) => [[u.traits.chill, 'traits.chill']],
  stormcaller: (u) => [[u.traits.chain.jumps, 'traits.chain.jumps']],
  wrangler: (u) => [[u.traits.net, 'traits.net']],
  mama: (u) => [[u.traits.litter.every, 'traits.litter.every'], [u.traits.litter.max, 'traits.litter.max']],
  capybara: (u) => [[u.traits.mendAura.rate, 'traits.mendAura.rate']],
  alpha: (u) => [[u.traits.packAura.dmg, 'traits.packAura.dmg']],
  phoenix: (u) => [[u.traits.reborn, 'traits.reborn']],
  dragon: (u) => [[u.traits.ignite, 'traits.ignite']],
};
// Numbers that count what is in the picture, not anything the rules do.
const PICTURE = {
  'orcs ram': ['four'],             // Big Log: four goblins carry it
  'woodland catapult': ['two'],     // Beaver Flinger: two beavers work it
  'mythical ram': ['half'],         // Minotaur: half bull
  'mythical griffin': ['half'],     // Griffin: half eagle, half lion
};

// Words on a unit that promise something its traits must do. The check gets the unit and its faction.
const UNIT_PROMISES = [
  [/turn into a frog/i, (u) => !!u.traits.hex && u.traits.hex.frogChance > 0 && u.traits.hex.frog > 0, 'a frog now and then'],
  [/may burn, slow down, hit softer/i, (u) => !!u.traits.hex && ['burn', 'slow', 'weak'].every((k) => u.traits.hex[k] > 0), 'a burn, a slow, or a weak spell'],
  [/hits hard, and takes a lot of hitting/i, (u, f) => u.hp >= f.units.conscript.hp * 1.5 && u.dmg >= f.units.conscript.dmg * 1.5, 'more health and harm than the first unit'],
  [/only for a while/i, (u) => u.tags.includes('summon') && u.buyable === false, 'a summoned unit that goes home'],
  [/only (hits|butts|head-butts) buildings/i, (u) => u.traits.buildingsOnly === true, 'it hits only buildings'],
  [/mostly at buildings/i, (u) => u.traits.prefersBuildings === true, 'it picks buildings first'],
  [/hard on archers and siege/i, (u) => u.traits.bonus && u.traits.bonus.archer > 1 && u.traits.bonus.siege > 1, 'extra harm to archers and siege'],
  [/bad news for riders/i, (u) => u.traits.bonus && u.traits.bonus.mounted > 1, 'extra harm to riders'],
  [/everything near what/i, (u) => u.traits.splash > 0, 'a splash'],
  [/does not fight/i, (u) => u.dmg === 0, 'no harm'],
  [/dodges/i, (u) => u.traits.dodge > 0, 'a dodge'],
  [/goes boom/i, (u) => !!u.traits.keg, 'a keg'],
  [/attack faster/i, (u) => !!u.traits.cheerAura, 'a song that hurries friends'],
  [/is stuck for/i, (u) => u.traits.net > 0, 'a net that roots'],
  [/hops out every/i, (u, f) => !!u.traits.litter && !!f.units[u.traits.litter.unit] && u.desc.includes(f.units[u.traits.litter.unit].name), 'the little ones it names'],
  [/friends near it mend/i, (u) => !!u.traits.mendAura, 'friends who mend'],
  [/hit \d+% harder/i, (u) => !!u.traits.packAura, 'friends who hit harder'],
  [/nobody notices it/i, (u) => u.traits.sneaky === true, 'a sneaky one'],
  [/comes straight back/i, (u) => u.traits.reborn > 0, 'a second go'],
  [/flies over walls and buildings/i, (u) => u.traits.flies === true, 'it flies'],
  [/burns for/i, (u) => u.traits.ignite > 0, 'fire that burns'],
];

test('every unit card says the numbers its traits use, and does what its words promise', () => {
  const problems = [];
  for (const id of FACTION_ORDER) {
    const f = FACTIONS[id];
    for (const [key, u] of Object.entries(f.units)) {
      const where = `${f.name} ${u.name} (${key})`;
      const holds = UNIT_PROMISES.filter(([re]) => re.test(u.desc)).map(([, ok, what]) => [ok(u, f), what]);
      // A ram that hits only buildings says so, or a child sends it at an army.
      if (u.traits.buildingsOnly) holds.push([/\bonly\b/i.test(u.desc), 'to say it hits only buildings']);
      checkClaim(problems, { where, line: u.desc, says: UNIT_SAYS[key] ? UNIT_SAYS[key](u) : [], picture: PICTURE[`${id} ${key}`], holds });
    }
  }
  noProblems(problems);
});

test('every building card says the numbers the rules use, from the first second of a game', () => {
  const problems = [];
  for (const id of FACTION_ORDER) {
    const f = FACTIONS[id];
    const mods = startMods(id);
    const b = f.buildings;
    const say = (kind, says, holds = []) => checkClaim(problems, { where: `${f.name} ${b[kind].name} (${kind})`, line: b[kind].desc, says, holds });
    // Drill Sergeant trains faster from the first second, so the Men's Barracks says so.
    say('barracks', [[b.barracks.train.every / mods.trainSpeed, 'train.every, at the faction\'s own training speed']]);
    // Deep Veins digs more from the first second, so the Dwarves' Deep Dig says so.
    say('mine', [[b.mine.income * mods.mine, 'income, at the faction\'s own digging speed']]);
    say('tower', []);
    say('keep', []);
    // A wall says what it does, and no numbers: its price and its gates' health change with the rules.
    // It says that one gate down takes the whole wall with it (game.js), since the info box is all
    // a player reads about it.
    say('wall', [], /\bgate/.test(b.wall.desc) ? [[RULES.wall.gateRadius > 0 && b.wall.hp > 0, 'gates to break']] : []);
    if (!/\bthe whole wall falls\b/.test(b.wall.desc)) problems.push(`${f.name} ${b.wall.name} (wall) does not say that the whole wall falls with one gate`);
    const t = b.special.traits, s = b.special.shoots;
    const says = [], holds = [];
    if (t.healAura) says.push([t.healAura.rate, 'healAura.rate']);
    if (t.income) says.push([t.income, 'income']);
    if (t.discount) says.push([t.discount, 'discount']);
    if (t.drums) says.push([[t.drums.speed, t.drums.rate], 'drums.speed and drums.rate']);
    if (t.chain) says.push([t.chain.jumps, 'chain.jumps']);
    if (t.bees) holds.push([t.bees.dps > 0 && t.bees.slow > 0, 'stings that slow']);
    if (t.guards) {
      says.push([t.guards.count, 'guards.count'], [t.guards.every, 'guards.every']);
      holds.push([!!f.units[t.guards.unit] && f.units[t.guards.unit].buyable === false, 'guards nobody can buy']);
    }
    if (t.moonlight) {
      says.push([t.moonlight.dmg, 'moonlight.dmg']);
      // It does not stack with the Alpha, and says so by the Alpha's name.
      const pack = Object.values(f.units).find((u) => u.traits.packAura);
      holds.push([!pack || (b.special.desc.includes(pack.name) && pack.traits.packAura.dmg <= t.moonlight.dmg), 'no stacking with its pack leader']);
    }
    if (/cannot hit what is close/.test(b.special.desc)) holds.push([s && s.minRange > 0, 'a blind spot up close']);
    if (/wide hits/.test(b.special.desc)) holds.push([s && s.splash > 0, 'a splash']);
    say('special', says, holds);
    // The second special building. A new trait needs a branch here.
    const t2 = b.special2.traits, d2 = b.special2.desc;
    const says2 = [], holds2 = [];
    if (!['volley', 'repairAura', 'snack', 'scare', 'decoy', 'quicken', 'mire', 'groom', 'riddle'].some((k) => t2[k])) problems.push(`${f.name} ${b.special2.name} (special2) has a trait the test's table does not know`);
    if (t2.volley) says2.push([t2.volley, 'volley']);
    if (t2.repairAura) {
      says2.push([t2.repairAura.rate, 'repairAura.rate']);
      holds2.push([t2.repairAura.range > 0, 'buildings near it']);
    }
    if (t2.snack) says2.push([1 / t2.snack, 'one time in (1 / snack)']);
    if (t2.scare) holds2.push([t2.scare.range > 0 && t2.scare.seconds > 0 && RULES.status.weak < 1, 'enemies near it hit softer']);
    if (t2.decoy) holds2.push([t2.decoy > 0 && b.special2.hp > b.tower.hp, 'a sturdy thing enemies go for first']);
    if (t2.quicken) says2.push([t2.quicken, 'quicken']);
    // Stuck is the Wrangler's net, which holds them still. Mud only slows them.
    if (t2.mire) holds2.push([t2.mire.range > 0 && t2.mire.seconds > 0 && RULES.status.slow < 1, 'enemies near it walk slower'], [!/\bstuck\b/i.test(d2), 'that enemies are held still ("stuck")']);
    if (t2.groom) says2.push([t2.groom, 'groom']);
    if (t2.riddle) says2.push([t2.riddle.every, 'riddle.every'], [t2.riddle.stun, 'riddle.stun']);
    // These do not stack, and say so; the rest do, and do not. A parent who builds a second
    // Snack Bar in the hope of more snacks pays for nothing.
    const once = !!(t2.volley || t2.quicken || t2.snack || t2.groom);
    if (once !== /one is plenty/i.test(d2)) problems.push(`${f.name} ${b.special2.name} (special2) ${once ? 'does not stack, so it must say' : 'stacks, so it may not say'} "One is plenty."`);
    say('special2', says2, holds2);
  }
  noProblems(problems);
});

// What each boost card says, by id. A new boost needs a line here.
const BOOST_SAYS = {
  b_blades: (u) => [[u.amount, 'amount']],
  b_armor: (u) => [[u.amount, 'amount']],
  b_boots: (u) => [[u.amount, 'amount']],
  b_income: (u) => [[u.amount, 'amount']],
  b_mines: (u) => [[u.amount, 'amount']],
  b_towers: (u) => [[u.amount, 'amount']],
  b_bricks: (u) => [[u.amount, 'amount']],
  b_bunks: (u) => [[u.amount, 'amount'], [u.room, 'room']],
  b_muster: (u) => [[u.room, 'room']],
  b_quick: (u) => [[u.amount, 'amount']],
  b_loot: (u) => [[u.amount, 'amount']],
  b_bulk: (u) => [[u.amount, 'amount']],
};

test('every boost card says the numbers the rules use', () => {
  const problems = [];
  for (const id of UPGRADE_ORDER) {
    const u = UPGRADES[id];
    if (u.kind !== 'boost' || u.from) continue;   // unlocks and knack cards take their words from the faction
    if (!BOOST_SAYS[id]) { problems.push(`${u.name} (${id}) has no line in the test's boost table`); continue; }
    checkClaim(problems, { where: `${u.name} (${id})`, line: u.desc, says: BOOST_SAYS[id](u) });
  }
  noProblems(problems);
});

// Words on a bot level that promise something its numbers must do, wherever it plays: alone with
// people, or on the couch.
const LEVEL_PROMISES = [
  [/thinks slowly/, (d) => d.think > DIFFICULTY.normal.think, 'slower thinking than normal'],
  [/thinks fast/, (d) => d.think < DIFFICULTY.normal.think, 'faster thinking than normal'],
  [/earns less/, (d) => d.income < 1 && !(d.couch && d.couch.income >= 1), 'less money than a person, even on the couch'],
  [/small parties/, (d) => d.partySize < DIFFICULTY.normal.partySize && d.plays.push === false, 'smaller parties than normal, and no big waves'],
  [/slow to attack/, (d) => [d.plays, d.couch && d.couch.plays].every((p) => !p || !(p.firstWave < DIFFICULTY.normal.plays.firstWave)), 'a first wave no sooner than normal\'s, even on the couch'],
  [/builds towers/, (d) => d.plays.towers > 0, 'towers at home'],
  [/helps its friends/, (d) => (d.plays.help ?? 1) > 0, 'help for a friend'],
  [/misses very little/, (d) => d.defend > DIFFICULTY.normal.defend && d.actionUse > DIFFICULTY.normal.actionUse, 'sharper eyes than normal'],
  [/door open/, (d) => d.plays.hold === 0 && !(d.couch && d.couch.plays && d.couch.plays.hold > 0), 'nobody at its gate, even on the couch'],
];

test('each bot level says who it is for, and does what its words promise', () => {
  const problems = [];
  for (const id of DIFFICULTY_ORDER) {
    const d = DIFFICULTY[id];
    const holds = LEVEL_PROMISES.filter(([re]) => re.test(d.desc)).map(([, ok, what]) => [ok(d), what]);
    checkClaim(problems, { where: `${d.name} (difficulty)`, line: d.desc, holds });
    if (!/^For /.test(d.desc)) problems.push(`${d.name} does not start by saying who it is for: "${d.desc}"`);
  }
  noProblems(problems);
  // Who each is for, so a child knows which to pick.
  assert.match(DIFFICULTY.easy.desc, /child/);
  assert.match(DIFFICULTY.normal.desc, /grown-up's first game/);
  assert.match(DIFFICULTY.hard.desc, /played before/);
  // The README quotes hard's share of a person's money in two places. It has moved before.
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const share = `${Math.round(DIFFICULTY.hard.income * 100)}%`;
  assert.ok(readme.includes(`Hard has the smallest one: it earns ${share} of what a person would.`), `the README's bots section says hard earns ${share}`);
  assert.ok(readme.includes(`to ${share}, because a family on a couch`), `the README's rough list says hard went to ${share}`);
  const shares = DIFFICULTY_ORDER.flatMap((id) => [DIFFICULTY[id], DIFFICULTY[id].bots, DIFFICULTY[id].couch]).filter((s) => s && s.income !== undefined).map((s) => s.income);
  assert.equal(Math.max(...shares), DIFFICULTY.hard.income, 'hard has the smallest handicap');
});

test('the tips quote the rules, not numbers typed by hand', () => {
  const fromRules = new Set([RULES.rounds, RULES.barracks.every, RULES.costStep.barracks, RULES.captureTime, RULES.superRound]);
  for (const t of TIPS) {
    for (const m of t.replace(/\[[^\]]*\]/g, '').matchAll(/\d+(?:\.\d+)?/g)) {
      assert.ok(fromRules.has(Number(m[0])), `a tip says ${m[0]}, which is not a number from RULES: ${t}`);
    }
  }
  assert.ok(TIPS.some((t) => t.includes(`After ${RULES.rounds} rounds`)), 'a tip says how many rounds there are');
  assert.ok(TIPS.some((t) => t.includes(`every ${RULES.barracks.every} seconds`) && t.includes(`${RULES.costStep.barracks} more than the last`)), 'a tip says what a barracks does, and what the next one costs');
  assert.ok(TIPS.some((t) => t.includes(`for ${RULES.captureTime} seconds`)), 'a tip says how long it takes to take a zone');
  // The new toys each have a tip: walls, the super (and when its card comes, and its button), mages, and frogs.
  assert.ok(TIPS.some((t) => /\bwall\b/i.test(t) && /\bgate\b/.test(t)), 'a tip says what a wall does');
  // A Griffin flies over a wall whose gates all stand. The tip that says enemies need a gate names it,
  // and so does the README, and each flier's own card says so.
  const fliers = FACTION_ORDER.flatMap((id) => Object.values(FACTIONS[id].units)).filter((u) => u.traits.flies);
  assert.ok(fliers.length > 0 && fliers.every((u) => TIPS.some((t) => /knock down a gate/.test(t) && t.includes(`Only a ${u.name} flies over.`))), 'the wall tip names the fliers');
  assert.ok(fliers.every((u) => /Enemies cannot get in until they knock a gate down[^\n]*Only a [^\n]*flies over\./.test(readFileSync(new URL('../README.md', import.meta.url), 'utf8')) && /flies over walls/i.test(u.desc)), 'the README says a Griffin flies over a wall');
  assert.ok(TIPS.some((t) => t.includes(`After round ${RULES.superRound}`) && /\[Back\]/.test(t) && /\[R\]/.test(t)), 'a tip says when the super comes, and which button sets it off');
  assert.ok(TIPS.some((t) => /Mages/.test(t) && /frog/.test(t)), 'a tip says what a mage does');
  assert.ok(TIPS.some((t) => /^A frog cannot/.test(t)), 'a tip says what a frog cannot do');
  // 'Three roads make three headaches': one road for each war party.
  assert.equal(COUNTS.three, PARTIES.length, 'the three-roads tip counts the war parties');
  // A child who builds only towers wins one game in ten against easy. No tip may send them there.
  assert.ok(TIPS.every((t) => !/build (them|towers) where the roads/i.test(t)), 'a tip steers children to towers');
  assert.ok(TIPS.some((t) => /Towers guard/.test(t) && /War parties win/.test(t)), 'a tip says towers guard and war parties win');
});

test('the words say four people at most, as the title page does', () => {
  const src = readFileSync(new URL('../src/ui/lobby.js', import.meta.url), 'utf8');
  const found = /const MAX_HUMANS = (\d+);/.exec(src);
  assert.ok(found, 'src/ui/lobby.js no longer says const MAX_HUMANS = N; this test reads it there');
  const word = Object.keys(COUNTS).find((w) => COUNTS[w] === Number(found[1]));
  assert.match(LOBBY.tooMany, new RegExp(`^${word}\\b`, 'i'));
  assert.ok(TIPS.some((t) => t.startsWith(`Up to ${word} people`)), 'a tip says how many people can play');
});

test('the title page, the page\'s description, and package.json count the factions there are', () => {
  const word = Object.keys(COUNTS).find((w) => COUNTS[w] === FACTION_ORDER.length);
  assert.ok(word, `no counting word for ${FACTION_ORDER.length}`);
  const say = new RegExp(`\\b${word} factions\\b`, 'i');
  assert.match(W.TEASE, say);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(/<meta name="description" content="([^"]*)"/.exec(html)[1], say);
  assert.match(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).description, say);
});

test('every faction shouts its own lines, of every everyday kind', () => {
  // 'family' is the Orcs' super, so only they need lines for it.
  const kinds = Object.keys(BARKS).filter((k) => k !== 'family');
  for (const id of FACTION_ORDER) {
    assert.ok(FACTION_BARKS[id], `${id} has no barks of its own`);
    for (const k of kinds) assert.ok((FACTION_BARKS[id][k] || []).length >= 2, `${id} has fewer than two '${k}' barks`);
  }
  assert.deepEqual(Object.keys(FACTION_BARKS).filter((id) => !FACTION_ORDER.includes(id)), [], 'barks for a faction that is not in the game');
  // A bubble is one line over a unit's head: a long one covers the fight.
  for (const [where, s] of strings({ BARKS, FACTION_BARKS })) assert.ok(s.length <= 40, `${where} is too long for a bubble: ${s}`);
});

test("a faction's words name only its own units, and the shared cards name nobody's", () => {
  const all = new Set(['Archer', 'Conscript', 'Cavalry', 'Mage']);   // the common keys, as words
  for (const id of FACTION_ORDER) for (const u of Object.values(FACTIONS[id].units)) all.add(u.name);
  const names = (line, list) => list.filter((n) => new RegExp(`\\b${n}s?\\b`).test(line));
  const problems = [];
  for (const id of FACTION_ORDER) {
    const own = Object.values(FACTIONS[id].units).map((u) => u.name).sort((a, b) => b.length - a.length);
    const foreign = [...all].filter((n) => !own.includes(n));
    const barks = Object.entries(FACTION_BARKS[id] || {}).flatMap(([k, list]) => list.map((line) => [`${FACTIONS[id].name} bark ${k}`, line]));
    for (const [where, line] of [...factionLines(id), ...barks]) {
      let rest = line;
      for (const n of own) rest = rest.split(n).join('');   // 'Root Ram' is not the woodland 'Ram'
      for (const n of names(rest, foreign)) problems.push(`${where} names ${n}, which is not one of the ${FACTIONS[id].name}' units. "${line}"`);
    }
  }
  for (const id of UPGRADE_ORDER) {
    const u = UPGRADES[id];
    if (!u.desc) continue;
    for (const n of names(`${u.desc} ${u.flavor}`, [...all])) problems.push(`${u.name} (${id}) is on every faction's cards, but names ${n}.`);
  }
  noProblems(problems);
});

// American words, and nothing grim. Nobody dies in this game: they go home for a snack.
// A biscuit is a cookie to a British child. To an American one it is what a dog gets, so the
// Werewolves may have theirs (it is their money, and they shout about it), and nobody else may say it.
const BRITISH = /\b(grey\w*|colour|favour|armour|honour|defence|behaviour|centre|metre|mum|jumpers?|plasters?|sweets|trousers|lorry|rubbish|fortnight|oi|oven gloves|all round|off bang|gone to ground|tastes of)\b/i;
const BISCUIT = /\bbiscuits?\b/i;
// A dungeon is a cellar, a cave, or a burrow, never a tomb.
const GRIM = /\b(dead|death|die|dies|died|dying|kill|kills|killed|killing|blood|bloody|bleed|skulls?|corpses?|graves?|murder|bones|gore|slain|slay|tombs?|crypts?|coffins?)\b/i;

test('every word a player reads is American, and kind', () => {
  const lines = [...configLines(), ...mapLines(), ...ALL.filter(([where]) => !/\.(id|get)$/.test(where))];
  const problems = [];
  const dogs = new Set(factionLines('werewolves').map(([, line]) => line));
  dogs.add(refusal('gold', { faction: 'werewolves' }));
  for (const line of Object.values(FACTION_BARKS.werewolves).flat()) dogs.add(line);
  for (const [where, line] of lines) {
    const b = BRITISH.exec(line) || (dogs.has(line) ? null : BISCUIT.exec(line));
    if (b) problems.push(`${where} says '${b[0]}', which an American child may not know: "${line}"`);
    const g = GRIM.exec(line);
    if (g) problems.push(`${where} says '${g[0]}'. Nobody dies in this game: "${line}"`);
  }
  noProblems(problems);
});

test('every card line in config.js keeps the copy style', () => {
  const problems = [];
  for (const [where, line] of configLines()) {
    if (!/[.?]$/.test(line)) problems.push(`${where} does not end in a period: "${line}"`);
    if (/!/.test(line)) problems.push(`${where} shouts: "${line}"`);
    if (/\p{Extended_Pictographic}/u.test(line)) problems.push(`${where} has an emoji: "${line}"`);
  }
  noProblems(problems);
});
