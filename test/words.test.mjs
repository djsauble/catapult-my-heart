// The words: every line a player can read keeps to the copy style, names real buttons, and says
// what the menus really do.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/words.js';
import { MAPS, MAP_ORDER } from '../src/sim/maps.js';
import { FACTION_ORDER } from '../src/sim/config.js';

const {
  refusal, bark, toast, floater, listOf, tip, TIPS, CONTROLS, LOBBY, PAUSE, ENDINGS, AWARDS, TURNED_UP,
  TOASTS, REFUSALS, BARKS, FACTION_BARKS, FLOATERS, CREDITS,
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
  for (const k of Object.keys(TOASTS)) say(`toast ${k}`, toast(k, { zone: 'the Hay Bales', name: 'Mine', amount: 12, faction: 'men', round: 2, rounds: 10, device: 'Gamepad 2', color: 'Blue' }));
  for (const k of Object.keys(TOASTS)) say(`toast ${k} (empty)`, toast(k, {}));
  for (const k of Object.keys(BARKS)) for (const f of FACTION_ORDER) for (let n = 0; n < 1; n += 0.05) say(`bark ${k} ${f}`, bark(k, f, n));
  for (const k of Object.keys(FLOATERS)) say(`floater ${k}`, floater(k, 0.5));
  say('LOBBY.by', LOBBY.by('The Catapults'));
  say('LOBBY.waiting 1', LOBBY.waiting(1));
  say('LOBBY.waiting 3', LOBBY.waiting(3));
  say('LOBBY.counting', LOBBY.counting(3));
  say('LOBBY.taken', LOBBY.taken('Gamepad 1'));
  say('LOBBY.wandered', LOBBY.wandered('Gamepad 1'));
  say('PAUSE.who pad', PAUSE.who('Gamepad 1', 'pad'));
  say('PAUSE.who kbm', PAUSE.who('Keyboard and mouse', 'kbm'));
  say('PAUSE.lost', PAUSE.lost('Gamepad 2', 'pad'));
  say('PAUSE.lost color', PAUSE.lost('Gamepad 2', 'pad', 'Blue'));
  say('PAUSE.alsoWaiting 1', PAUSE.alsoWaiting('Red', 1));
  say('PAUSE.alsoWaiting 2', PAUSE.alsoWaiting('Red and Gold', 2));
  say('ENDINGS.named', ENDINGS.named('Blue and Red', 2));
  say('ENDINGS.watched', ENDINGS.watched('Purple', 1));
  say('ENDINGS.how.time', ENDINGS.how.time(10));
  say('ENDINGS.how.even', ENDINGS.how.even(10));
  say('ENDINGS.took', ENDINGS.took(1));
  say('ENDINGS.took rounds', ENDINGS.took(12, 7));
  for (let n = 0; n < TIPS.length; n++) say(`tip ${n}`, tip(n));
  return out;
}

const ALL = [...strings({ LOBBY, PAUSE, ENDINGS, TIPS, CONTROLS, AWARDS, TURNED_UP, CREDITS, BARKS, FACTION_BARKS, FLOATERS, TITLE: W.TITLE, TEASE: W.TEASE, PREMISE: W.PREMISE }), ...made()];

// The buttons a [mark] may name: a gamepad's, then the keyboard's.
const PAD_MARKS = ['A', 'B', 'X', 'Y', 'RT', 'LT', 'LB', 'RB', 'L3', 'R3', 'Start', 'Back'];
const KEY_MARKS = ['Space', 'Enter', 'Backspace', 'Esc', 'Tab', 'Q', 'E', 'H', 'G', 'P', 'F', '1', '2', '3'];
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
