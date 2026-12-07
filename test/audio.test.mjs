// Tests for the music and the sound effects, done with no ears. Run with: node --test test/audio.test.mjs
// The songs are data, so most of this reads the score: the notes that will be played, step by step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { TRACKS, TRACK_ORDER, DRUMS, BASS, PADS } from '../src/audio/songs.js';
import { compileSong, songStep, lyricAt } from '../src/audio/score.js';
import {
  midiToFreq, noteToMidi, parseChord, chordPcs, parseNotes, degreeSemis, voiceLead, splitLyric,
  vowelsOf, VOWELS, layerGains, LAYERS, LAYER_RAMPS, pc, SCALES, NOTE_PC,
} from '../src/audio/theory.js';
import {
  EVENT_TYPES, soundsFor, lookups, SILENT, PROJECTILES, BOOM_KINDS, ACTION_IDS, SUPER_IDS, FACTION_IDS, BUILDING_KINDS,
  LAUNCH_SOUND, LANDING_SOUND, BUILDING_HIT, BOOM_SOUND, ACTION_SOUND, SUPER_SOUND, Throttle, SFX_RULES, BIG_UNITS, BIG_SKINS,
} from '../src/audio/events.js';
import { SFX, SFX_NAMES, SUPER_LABELS } from '../src/audio/sfx.js';
import { measure, db } from '../src/audio/meter.js';
import { GameAudio, TRACKS as AUDIO_TRACKS } from '../src/audio/audio.js';
import { FACTIONS, FACTION_ORDER, PROJECTILES as RULES_PROJECTILES, BUILDING_KINDS as RULES_BUILDING_KINDS } from '../src/sim/config.js';

const scores = Object.fromEntries(TRACK_ORDER.map((id) => [id, compileSong(TRACKS[id])]));
const MAP_SONGS = ['meadow', 'desert', 'snow', 'volcano', 'castle', 'piggy'];
// Section 5.3 of the spec, copied here on purpose so the test notices if events.js drifts. The
// walls added 'breach', the supers 'super', and the world 'dungeon' and 'hazard'.
const SPEC_EVENTS = ['spawn', 'attack', 'hit', 'dodge', 'death', 'build', 'built', 'razed', 'bounty', 'captured',
  'recruit', 'march', 'order', 'action', 'boom', 'zap', 'heal', 'alert', 'round_end', 'round_start', 'pick',
  'exiled', 'eliminated', 'over', 'denied', 'breach', 'super', 'dungeon', 'hazard'];

// Every note of a part, with the step it falls on.
function notesOf(score, part) {
  const out = [];
  score.events.forEach((list, step) => { for (const ev of list) if (ev.part === part) out.push({ step, ev }); });
  return out;
}

test('notes turn into the right pitches', () => {
  assert.equal(midiToFreq(69), 440);
  assert.equal(noteToMidi('A4'), 69);
  assert.equal(noteToMidi('C4'), 60);
  assert.equal(noteToMidi('Bb3'), 58);
  assert.ok(Math.abs(midiToFreq(60) - 261.63) < 0.01);
  assert.throws(() => noteToMidi('H2'));
});

test('chords are spelled right', () => {
  assert.deepEqual(parseChord('I').intervals, [0, 4, 7]);
  assert.equal(parseChord('vi').root, 9);
  assert.deepEqual(parseChord('vi').intervals, [0, 3, 7]);
  assert.deepEqual(parseChord('V7').intervals, [0, 4, 7, 10]);
  assert.deepEqual(parseChord('ii7').intervals, [0, 3, 7, 10]);
  assert.deepEqual(parseChord('Imaj7').intervals, [0, 4, 7, 11]);
  assert.deepEqual(parseChord('Vsus4').intervals, [0, 5, 7]);
  assert.equal(parseChord('V/7').bass, 11, 'V with the leading tone in the bass');
  assert.equal(parseChord('VII', 'minor').root, 10);
  assert.equal(parseChord('bVII').root, 10);
  assert.deepEqual(chordPcs(parseChord('IV'), NOTE_PC.D), [7, 11, 2], 'IV in D is G, B, D');
  assert.throws(() => parseChord('VIII'));
});

test('melodies are written as scale degrees', () => {
  const notes = parseNotes("5,:2 1 3' !#4:8 r +2");
  assert.equal(notes.length, 6);
  assert.deepEqual(notes.map((n) => n.len), [2, 2, 2, 8, 8, 8], 'a length carries on until it changes');
  assert.equal(degreeSemis(notes[0]), -5);
  assert.equal(degreeSemis(notes[2]), 16);
  assert.equal(degreeSemis(notes[3]), 6);
  assert.ok(notes[3].wrong);
  assert.ok(notes[4].rest);
  assert.ok(notes[5].slur);
  assert.equal(degreeSemis(parseNotes('3')[0], 'minor'), 3);
  assert.throws(() => parseNotes('8'));
});

test('the pad moves from chord to chord as little as it can', () => {
  let prev = null;
  let moved = 0;
  for (const sym of ['I', 'V', 'vi', 'IV', 'I', 'V', 'vi', 'IV']) {
    const pcs = chordPcs(parseChord(sym), 0);
    const v = voiceLead(prev, pcs, 52, 74);
    assert.deepEqual([...v.map(pc)].sort(), [...pcs].sort());
    assert.ok(v.every((n) => n >= 52 && n <= 74));
    if (prev) moved += v.reduce((sum, n, i) => sum + Math.abs(n - prev[i]), 0);
    prev = v;
  }
  assert.ok(moved / 7 <= 5, `each change moves ${moved / 7} semitones in all, on average`);
});

test('every track has what the game needs', () => {
  assert.deepEqual(TRACK_ORDER, ['title', 'meadow', 'desert', 'snow', 'volcano', 'castle', 'piggy', 'shop', 'win', 'lose']);
  assert.equal(AUDIO_TRACKS, TRACKS);
  for (const id of TRACK_ORDER) {
    const t = TRACKS[id];
    assert.equal(t.id, id);
    assert.ok(t.title && typeof t.title === 'string', id);
    assert.equal(t.artist, 'The Catapults');
    assert.ok(t.bpm >= 60 && t.bpm <= 160, `${id} bpm`);
    assert.ok(NOTE_PC[t.key] !== undefined, `${id} key`);
    assert.ok(SCALES[t.mode], `${id} mode`);
    assert.equal(typeof t.followsIntensity, 'boolean');
    assert.ok(t.form.length && Object.keys(t.sections).length && Object.keys(t.phrases).length);
  }
  for (const id of MAP_SONGS) assert.ok(TRACKS[id].followsIntensity, `${id} should answer to the fight`);
  assert.ok(Math.abs(TRACKS.meadow.bpm - 124) <= 4 && Math.abs(TRACKS.desert.bpm - 100) <= 4);
  assert.ok(Math.abs(TRACKS.snow.bpm - 72) <= 4 && Math.abs(TRACKS.volcano.bpm - 138) <= 4);
  assert.ok(Math.abs(TRACKS.castle.bpm - 104) <= 4 && Math.abs(TRACKS.piggy.bpm - 132) <= 4);
  // Every map song has a key and a tempo of its own, so no two maps sound alike.
  const feels = MAP_SONGS.map((id) => `${TRACKS[id].key} ${TRACKS[id].mode}`);
  assert.equal(new Set(feels).size, MAP_SONGS.length, feels.join(', '));
  assert.equal(new Set(MAP_SONGS.map((id) => TRACKS[id].bpm)).size, MAP_SONGS.length);
});

test('drum, bass, and pad patterns line up with the bars', () => {
  for (const [name, pat] of Object.entries(DRUMS)) {
    const lengths = new Set(Object.values(pat).map((lane) => lane.length));
    assert.equal(lengths.size, 1, `drum pattern ${name} has lanes of different lengths`);
    const [len] = lengths;
    assert.ok(len % 16 === 0 || len % 20 === 0, `drum pattern ${name} is ${len} steps`);
    for (const lane of Object.values(pat)) assert.match(lane, /^[.xXoO123]+$/);
  }
  for (const [name, text] of Object.entries(BASS)) {
    assert.ok(text.length % 16 === 0 || text.length % 20 === 0, `bass ${name}`);
    assert.match(text, /^[-.13578a]+$/, `bass ${name}`);
  }
  for (const [name, text] of Object.entries(PADS)) {
    assert.ok(text.length % 16 === 0 || text.length % 20 === 0, `pad ${name}`);
    assert.match(text, /^[-.xa]+$/, `pad ${name}`);
  }
  // Every section's patterns fit its own bars, and every phrase fits its section.
  for (const id of TRACK_ORDER) {
    const t = TRACKS[id];
    for (const [name, sec] of Object.entries(t.sections)) {
      const steps = sec.steps || 16;
      for (const drums of [sec.drums, sec.fill].filter(Boolean)) {
        for (const lane of Object.values(DRUMS[drums])) assert.equal(lane.length % steps, 0, `${id} ${name} ${drums}`);
      }
      if (sec.bass) assert.equal(BASS[sec.bass].length % steps, 0, `${id} ${name} bass`);
      const pad = typeof sec.pad === 'string' ? sec.pad : sec.pad && sec.pad.pattern;
      if (pad) assert.equal(PADS[pad].length % steps, 0, `${id} ${name} pad`);
      for (const entry of [...(sec.vocal || []), ...(sec.lead || [])]) {
        if (entry === 'vocal') continue;
        const [bar, phraseName] = entry;
        const p = t.phrases[phraseName];
        const notes = parseNotes(typeof p === 'string' ? p : p.notes);
        const len = notes.reduce((sum, n) => sum + n.len, 0) - ((p && p.pickup) || 0);
        assert.ok(bar * steps + len <= sec.bars * steps, `${id} ${name}: "${phraseName}" runs past the section`);
      }
    }
  }
});

test('every song compiles, and loops at a sensible length', () => {
  for (const id of TRACK_ORDER) {
    const s = scores[id];
    assert.ok(s.totalSteps > 0);
    assert.ok(s.bars.some((b) => b.start === s.loopStep), `${id} loops to the top of a bar`);
    assert.ok(s.events.some((list) => list.length), `${id} has notes`);
  }
  for (const id of MAP_SONGS) {
    assert.ok(scores[id].loopLength >= 60 && scores[id].loopLength <= 240, `${id} loops every ${scores[id].loopLength} s`);
  }
  assert.ok(scores.title.loopLength >= 60);
  assert.ok(scores.shop.loopLength >= 30, 'the hold music outlasts the pick');
  // The win and lose songs start with a short sting, then loop the song part.
  for (const id of ['win', 'lose']) {
    const sting = scores[id].loopStep * scores[id].stepDur;
    assert.ok(sting > 2 && sting < 12, `${id} sting is ${sting} s`);
  }
});

test('after the end, a song goes back to its loop point', () => {
  for (const id of TRACK_ORDER) {
    const s = scores[id];
    assert.equal(songStep(s, 5), 5);
    assert.equal(songStep(s, s.totalSteps), s.loopStep);
    assert.equal(songStep(s, s.totalSteps + 7), s.loopStep + 7);
    assert.equal(songStep(s, s.totalSteps + (s.totalSteps - s.loopStep) * 3 + 2), s.loopStep + 2);
  }
});

test('the singer and the lead stay in key, apart from wrong notes marked as wrong', () => {
  let marked = 0;
  for (const id of TRACK_ORDER) {
    const s = scores[id];
    for (const part of ['vocal', 'lead']) {
      for (const { step, ev } of notesOf(s, part)) {
        const inKey = s.scale.includes(pc(ev.midi - ev.tonicPc));
        if (ev.wrong) {
          marked++;
          assert.ok(!inKey, `${id} ${part} at step ${step} is marked wrong but is in key`);
        } else assert.ok(inKey, `${id} ${part} at step ${step} (${s.bars[s.barOf[step]].section}) is out of key`);
      }
    }
  }
  assert.ok(marked >= 3, 'Gary\'s solo and the sad trombone have their wrong notes');
});

test('the singer lands on a note of the chord on the strong beats', () => {
  for (const id of TRACK_ORDER) {
    const s = scores[id];
    let strong = 0, good = 0;
    for (const { step, ev } of notesOf(s, 'vocal')) {
      if (ev.spoken) continue;
      const { bar, chord } = s.chordAt(step);
      if ((step - bar.start) % 8 !== 0) continue;
      strong++;
      if (chordPcs(chord, bar.tonicPc).includes(pc(ev.midi))) good++;
    }
    if (strong) assert.ok(good / strong >= 0.9, `${id}: ${good} of ${strong}`);
  }
});

test('the bass plays the chord, or walks into the next one', () => {
  for (const id of TRACK_ORDER) {
    const s = scores[id];
    for (const { step, ev } of notesOf(s, 'bass')) {
      const { bar, chord } = s.chordAt(step);
      if (ev.approach) {
        assert.ok(s.scale.includes(pc(ev.midi - bar.tonicPc)), `${id} approach at ${step} is in key`);
        continue;
      }
      const ok = chordPcs(chord, bar.tonicPc).includes(pc(ev.midi)) || pc(ev.midi) === pc(bar.tonicPc + chord.bass);
      assert.ok(ok, `${id} bass at step ${step} plays ${ev.midi} over ${chord.symbol}`);
      assert.ok(ev.midi >= 33 && ev.midi <= 60, `${id} bass ${ev.midi} is in the bass's range`);
    }
  }
});

test('the pad and the orchestra hits play only the notes of the chord', () => {
  for (const id of TRACK_ORDER) {
    const s = scores[id];
    for (const part of ['pad', 'orch']) {
      for (const { step, ev } of notesOf(s, part)) {
        const { bar, chord } = s.chordAt(step);
        const pcs = chordPcs(chord, bar.tonicPc);
        for (const n of ev.notes) assert.ok(pcs.includes(pc(n)), `${id} ${part} at ${step}`);
      }
    }
  }
});

test('key changes go where the timeline says', () => {
  const changes = (id) => scores[id].keyChanges.map((k) => [k.section, k.from, k.to]);
  // The anthem: up one for the first last chorus, up two more for the real last chorus, then home.
  assert.deepEqual(changes('title'), [['chorus', 0, 1], ['chorusX', 1, 3], ['turnaround', 3, 0]]);
  for (const id of MAP_SONGS) {
    const list = changes(id);
    assert.ok(list.length >= 2, `${id} has a key change`);
    assert.ok(list[0][0] === 'chorus' && list[0][2] > 0, `${id} goes up into the last chorus`);
    assert.deepEqual(list[list.length - 1], ['turnaround', list[list.length - 1][1], 0], `${id} comes home for the turnaround`);
    const last = scores[id].bars[scores[id].bars.length - 1];
    assert.equal(last.section, 'turnaround');
  }
  // In a raised chorus, the singer sings the very same tune, exactly that many semitones higher.
  for (const id of ['title', ...MAP_SONGS]) {
    const s = scores[id];
    const runs = [];
    for (const bar of s.bars) {
      if (bar.section !== 'chorus' || bar.sectionBar !== 0) continue;
      // From its own pickup (two steps early) up to, but not into, the next chorus's pickup.
      const from = bar.start - 2, until = bar.start + 8 * 16 - 2;
      runs.push({ shift: bar.shift, notes: notesOf(s, 'vocal').filter(({ step }) => step >= from && step < until).map(({ ev }) => ev.midi) });
    }
    const plain = runs.find((r) => r.shift === 0);
    const raised = runs.find((r) => r.shift > 0);
    assert.ok(plain && raised, `${id} has a plain and a raised chorus`);
    assert.deepEqual(raised.notes, plain.notes.map((m) => m + raised.shift), `${id} raised chorus`);
  }
  // And every bar knows its own key.
  for (const id of TRACK_ORDER) for (const bar of scores[id].bars) assert.equal(bar.tonicPc, pc(NOTE_PC[TRACKS[id].key] + bar.shift));
});

test('a fill every eight bars, and one fill that runs a beat too long', () => {
  for (const id of ['title', ...MAP_SONGS]) {
    const s = scores[id];
    const t = TRACKS[id];
    let filled = 0;
    for (const bar of s.bars) {
      const sec = t.sections[bar.section];
      if (!sec.fill || (bar.sectionBar + 1) % 8 !== 0) continue;
      const fill = DRUMS[sec.fill];
      const parts = new Set();
      for (let i = bar.start; i < bar.start + bar.steps; i++) for (const ev of s.events[i]) parts.add(ev.part);
      // The fill's toms and snares are what make it a fill. (Hats may be open or closed, so skip them.)
      for (const lane of Object.keys(fill)) if (lane !== 'hat') assert.ok(parts.has(lane), `${id} fill bar plays ${lane}`);
      filled++;
    }
    assert.ok(filled >= 3, `${id} has ${filled} fills`);
  }
  const long = scores.snow.bars.filter((b) => b.steps === 20);
  assert.equal(long.length, 1, 'the power ballad has one five-beat bar');
  assert.ok(notesOf(scores.snow, 'tom').filter(({ step }) => step >= long[0].start && step < long[0].start + 20).length >= 12);
});

test('lyric lines line up with what the singer sings', () => {
  for (const id of TRACK_ORDER) {
    const s = scores[id];
    const vocal = notesOf(s, 'vocal');
    let prevEnd = -1;
    for (const span of s.lyrics) {
      assert.ok(span.start >= prevEnd, `${id}: "${span.line}" overlaps the line before`);
      prevEnd = span.end;
      const mine = vocal.filter(({ step }) => step >= span.start && step < span.lastEnd);
      assert.ok(mine.length, `${id}: "${span.line}" has notes`);
      assert.equal(mine[0].step, span.start, `${id}: "${span.line}" shows up as its first note is sung`);
      const last = mine[mine.length - 1];
      assert.equal(last.step + last.ev.dur, span.lastEnd);
      assert.ok(span.end >= span.lastEnd || s.lyrics.some((o) => o.start === span.end), `${id}: "${span.line}" stays up until it is sung`);
      // One syllable for each note that starts a syllable, in order, and the karaoke light follows.
      assert.equal(span.syllables.length, mine.filter(({ ev }) => !ev.slur).length, `${id}: "${span.line}"`);
      assert.deepEqual(span.syllables.map((x) => x.step), mine.filter(({ ev }) => !ev.slur).map(({ step }) => step));
      const middle = span.syllables[Math.floor(span.syllables.length / 2)];
      const now = lyricAt(s, middle.step);
      assert.equal(now.line, span.line);
      assert.equal(now.lit, middle.end);
      assert.equal(lyricAt(s, span.lastEnd - 1).lit, span.line.length);
    }
    // Between lines, the lyric is empty, and every sung note belongs to a line.
    for (const { step } of vocal) assert.ok(s.lyrics.some((l) => step >= l.start && step < l.lastEnd), `${id} note at ${step} has a line`);
  }
  assert.equal(lyricAt(scores.title, 0).line, '', 'the intro has no words');
  assert.equal(lyricAt(scores.title, 0).next, 'I saw you on the battlements');
});

test('lyrics are in the house style: clean, short, and no shouting', () => {
  for (const id of TRACK_ORDER) {
    for (const span of scores[id].lyrics) {
      assert.ok(!span.line.includes('!'), `${id}: "${span.line}" shouts`);
      assert.ok(!span.line.includes('|'), `${id}: "${span.line}" still has syllable marks`);
      assert.ok(span.line.length <= 48, `${id}: "${span.line}" is too long for the title page`);
    }
  }
  const all = TRACK_ORDER.flatMap((id) => scores[id].lyrics.map((l) => l.line)).join(' ');
  assert.match(all, /You took my keep, now take my hand/);
});

test('every syllable has a vowel the singer can sing', () => {
  for (const id of TRACK_ORDER) {
    for (const [name, p] of Object.entries(TRACKS[id].phrases)) {
      if (typeof p === 'string' || !p.line) continue;
      for (const syl of splitLyric(p.line).syllables) {
        const v = vowelsOf(syl.text);
        assert.ok(v.length >= 1 && v.every((x) => VOWELS[x]), `${id} ${name} "${syl.text}"`);
      }
    }
  }
  assert.deepEqual(vowelsOf('bay'), ['e', 'i']);
  assert.deepEqual(vowelsOf('keep'), ['i']);
  assert.deepEqual(vowelsOf('you'), ['u']);
  assert.deepEqual(vowelsOf('heart'), ['a']);
  assert.deepEqual(vowelsOf('snow'), ['o']);
  assert.deepEqual(vowelsOf('now'), ['a', 'u']);
  assert.deepEqual(splitLyric('Ca|ta|pult my heart').text, 'Catapult my heart');
});

test('the singer slides into notes and lands a touch flat now and then', () => {
  for (const id of ['title', 'meadow', 'snow']) {
    const sung = notesOf(scores[id], 'vocal').filter(({ ev }) => !ev.spoken).map(({ ev }) => ev);
    const flat = sung.filter((ev) => ev.flat);
    assert.ok(flat.length >= 3 && flat.length < sung.length * 0.4, `${id}: ${flat.length} of ${sung.length} flat`);
    assert.ok(flat.every((ev) => ev.flat > 0 && ev.flat <= 40));
    assert.ok(sung.some((ev) => ev.from != null), `${id} slides from note to note`);
  }
});

test('the heat of the fight brings the band in, layer by layer, and the cowbell last', () => {
  const cold = layerGains(0);
  const hot = layerGains(1);
  for (const name of ['drums', 'bass', 'pad']) assert.equal(cold[name], 1);
  for (const name of LAYERS) assert.equal(hot[name], 1, name);
  for (const name of ['clap', 'lead', 'bells', 'orch', 'vocal', 'cowbell']) assert.equal(cold[name], 0, name);
  let prev = layerGains(0);
  for (let x = 0.05; x <= 1.0001; x += 0.05) {
    const g = layerGains(x);
    for (const name of LAYERS) assert.ok(g[name] >= prev[name], `${name} never drops as it heats up`);
    prev = g;
  }
  assert.ok(LAYER_RAMPS.cowbell[0] >= Math.max(...Object.values(LAYER_RAMPS).filter(Boolean).map((r) => r[0])));
  // A calm fight sits at 0.3 (src/main.js). The singer is in by then, because the words are the
  // jokes. The heat brings in everything else.
  const calm = layerGains(0.3);
  assert.equal(calm.vocal, 1, 'the singer sings in a calm fight');
  for (const name of ['lead', 'bells', 'orch', 'cowbell']) assert.ok(calm[name] < 0.5, `${name} waits for the heat`);
  assert.deepEqual(layerGains(7), hot);
  assert.deepEqual(layerGains(-1), cold);
});

test('every game event has a sound, or a reason to be quiet', () => {
  assert.deepEqual([...EVENT_TYPES].sort(), [...SPEC_EVENTS].sort());
  const game = {
    players: [{ faction: 'men', kind: 'human' }, { faction: 'orcs', kind: 'bot' }],
    unitById: (id) => (id === 9 ? { type: 'catapult' } : { type: 'conscript' }),
  };
  const look = lookups(game);
  const samples = {
    spawn: { unit: 1, owner: 0 }, attack: { unit: 1, owner: 0, kind: 'arrow' }, hit: { kind: 'melee', target: 4, building: false, dmg: 9 },
    dodge: { unit: 1 }, death: { unit: 1, owner: 1, faction: 'orcs', unitType: 'ogre', by: 0 },
    build: { building: 1, owner: 0, kind: 'tower' }, built: { building: 1, owner: 0, kind: 'tower' },
    razed: { building: 1, owner: 1, kind: 'mine', by: 0 }, bounty: { player: 0, amount: 50 },
    captured: { zone: 1, player: 0, from: null }, recruit: { player: 0, party: 0, unit: 'archer' },
    march: { player: 0, party: 1, route: 'r1' }, order: { player: 0, party: null }, action: { player: 0, id: 'call' },
    boom: { r: 140, kind: 'meteor' }, zap: { fromX: 0, fromY: 0, toX: 1, toY: 1 }, heal: {},
    alert: { player: 0, kind: 'keep' }, round_end: { round: 1 }, round_start: { round: 2 }, pick: { player: 0, upgrade: 'b_blades' },
    exiled: { player: 0, host: 2 }, eliminated: { player: 1 }, over: { winner: 0, kind: 'conquest' }, denied: { player: 0, reason: 'gold' },
    breach: { zone: 2, owner: 1, by: 0, r: 150 }, super: { player: 0, id: 'lunch' },
    dungeon: { phase: 'enter', dungeon: 0, player: 0, unit: 5 }, hazard: { kind: 'fireballs', phase: 'warn', r: 100 },
  };
  for (const type of SPEC_EVENTS) {
    const sounds = soundsFor({ type, x: 10, y: 10, ...samples[type] }, look);
    if (SILENT[type]) assert.equal(sounds.length, 0, `${type} is quiet on purpose: ${SILENT[type]}`);
    else assert.ok(sounds.length >= 1, `${type} makes a sound`);
    for (const s of sounds) {
      assert.ok(SFX_NAMES.includes(s.name), `${type} plays "${s.name}", which exists`);
      assert.ok(['world', 'near', 'ui'].includes(s.where));
    }
  }
  // Things only a person needs to hear stay quiet for bots.
  for (const type of ['recruit', 'order', 'pick', 'alert', 'bounty']) {
    assert.equal(soundsFor({ type, player: 1, x: 1, y: 1 }, look).length, 0, `a bot's ${type} is quiet`);
  }
  // A catapult launches; a rock lobber just tosses.
  assert.equal(soundsFor({ type: 'attack', unit: 9, kind: 'rock' }, look)[0].name, 'launch');
  assert.equal(soundsFor({ type: 'attack', unit: 1, kind: 'rock' }, look)[0].name, 'toss');
  assert.equal(soundsFor({ type: 'razed', kind: 'keep', owner: 1, by: 0 }, look)[0].name, 'keep_fall');
  // Your own recruit is a button press; a barracks doing it for you is background.
  assert.equal(soundsFor({ type: 'recruit', player: 0, party: 0, unit: 'conscript' }, look)[0].where, 'ui');
  assert.equal(soundsFor({ type: 'recruit', player: 0, party: 0, unit: 'conscript', building: 7 }, look)[0].where, 'world');
});

test('every projectile, blast, and faction action has its own sound', () => {
  for (const kind of PROJECTILES) {
    assert.ok(SFX_NAMES.includes(LAUNCH_SOUND[kind]), `launching ${kind}`);
    assert.ok(kind in LANDING_SOUND, `landing ${kind} on a unit is decided`);
    assert.ok(kind in BUILDING_HIT, `landing ${kind} on a building is decided`);
    for (const building of [false, true]) {
      for (const s of soundsFor({ type: 'hit', kind, target: 1, building })) assert.ok(SFX_NAMES.includes(s.name), `${kind} on ${building ? 'a building' : 'a unit'}`);
    }
  }
  assert.equal(soundsFor({ type: 'hit', kind: 'arrow', building: true })[0].name, 'thunk', 'an arrow in a wall goes thunk');
  assert.equal(soundsFor({ type: 'hit', kind: 'melee', building: true })[0].name, 'thud');
  for (const kind of BOOM_KINDS) assert.ok(SFX_NAMES.includes(soundsFor({ type: 'boom', kind, r: 100 })[0].name), kind);
  const actions = ACTION_IDS.map((id) => soundsFor({ type: 'action', id, player: 0 })[0].name);
  assert.equal(new Set(actions).size, ACTION_IDS.length, 'every action has a sound of its own');
  for (const name of actions) assert.ok(SFX_NAMES.includes(name));
});

test('each faction marches to its own silly horn', () => {
  const horns = FACTION_IDS.map((faction) => {
    const look = lookups({ players: [{ faction, kind: 'human' }] });
    return soundsFor({ type: 'march', player: 0, party: 0, x: 0, y: 0 }, look)[0].name;
  });
  assert.equal(new Set(horns).size, FACTION_IDS.length);
  for (const h of horns) assert.ok(SFX_NAMES.includes(h), h);
  assert.equal(soundsFor({ type: 'march', player: 3, faction: 'elves' })[0].name, 'horn_elves', 'a faction on the event works too');
  assert.equal(soundsFor({ type: 'march', player: 3 }, lookups(null))[0].name, 'horn', 'with nothing to go on, a plain horn');
});

test('a fight of two hundred does not turn into a wall of noise', () => {
  const throttle = new Throttle();
  let peak = 0, played = 0;
  const perSecond = [];
  for (let frame = 0; frame < 60 * 5; frame++) {
    const now = frame / 60;
    for (let i = 0; i < 6; i++) {
      for (const name of ['swing', 'thwack', 'twang', 'thunk', 'poof']) {
        if (throttle.allow(name, now)) { throttle.started(name, now, 0.15); played++; }
      }
    }
    peak = Math.max(peak, throttle.count);
    if (frame % 60 === 59) { perSecond.push(played); played = 0; }
  }
  assert.ok(peak <= throttle.voices, `at most ${throttle.voices} chatter sounds at once, saw ${peak}`);
  for (const n of perSecond) assert.ok(n <= 90, `${n} sounds in a second`);
  assert.ok(throttle.skipped > throttle.played * 5, 'most of the din is held back');
  // A button press still gets through a full mix, and so does an alarm.
  assert.ok(throttle.allow('ui_pick', 5.001));
  assert.ok(throttle.allow('alert', 5.002));
  // The same sound cannot fire twice inside its gap.
  const t = new Throttle();
  assert.ok(t.allow('coin', 1)); t.started('coin', 1, 0.3);
  assert.ok(!t.allow('coin', 1 + SFX_RULES.coin.gap / 2));
  assert.ok(t.allow('coin', 1 + SFX_RULES.coin.gap + 0.001));
});

test('the meter hears what it is meant to', () => {
  const rate = 8000;
  const sine = (f, amp, seconds = 2, dc = 0) => Float32Array.from({ length: rate * seconds }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / rate) + dc);
  const hum = measure([sine(100, 0.5)], rate);
  assert.ok(Math.abs(hum.peak - 0.5) < 0.01);
  assert.ok(Math.abs(hum.rmsDb - db(0.5 / Math.SQRT2)) < 0.1);
  assert.ok(hum.bands.bass > 0.95);
  assert.equal(hum.silentWindows, 0);
  const whistle = measure([sine(1000, 0.2)], rate);
  assert.ok(whistle.bands.mids > 0.95);
  assert.ok(Math.abs(measure([sine(440, 0.1, 1, 0.05)], rate).dc - 0.05) < 0.001);
  assert.equal(measure([new Float32Array(rate)], rate).silentWindows, 2);
});

test('GameAudio does nothing, quietly, where there is no sound', () => {
  const audio = new GameAudio();
  const warned = [];
  const warn = console.warn;
  console.warn = (msg) => warned.push(msg);
  try {
    audio.setMusic('meadow');
    audio.setIntensity(7);
    assert.equal(audio.intensity, 1);
    assert.equal(audio.sfx('coin'), false);
    audio.onEvents([{ type: 'march', player: 0, x: 1, y: 2 }], { audible: () => true });
    audio.setOptions({ music: false, sfx: false });
    assert.deepEqual(audio.options, { music: false, sfx: false });
    const np = audio.nowPlaying();
    assert.equal(np.title, 'Buttercup, Butter Me Up');
    assert.equal(np.artist, 'The Catapults');
    assert.equal(np.lyric, '');
    assert.equal(np.next, 'Met you down at the meadow fair');
    audio.setMusic('polka');
    assert.equal(audio.trackId, null);
    assert.equal(warned.length, 1);
    assert.deepEqual(audio.nowPlaying(), { title: '', artist: '', lyric: '', lit: 0, next: '', track: null, section: null });
    return audio.resume().then((ok) => assert.equal(ok, false));
  } finally {
    console.warn = warn;
  }
});

// ---------------------------------------------------------------------------------------------------
// Sounds for things the rules started saying after the first pass: roots, bees, zaps, dodges, and
// units that go home unbeaten.
// ---------------------------------------------------------------------------------------------------

// A pretend Web Audio graph, so a recipe can run in Node. It writes down every envelope, and
// complains where a real browser would throw: a number that is not finite, or an exponential
// ramp to zero or below. loudness is the sum of the envelope peaks: rough, but fair between two
// recipes made of the same tones and hisses.
function pretendAudio() {
  const problems = [], gains = [];
  const param = (value = 0) => {
    const p = { value, peak: 0, touched: false };
    const set = (name, v, t) => {
      if (!Number.isFinite(v) || !Number.isFinite(t)) problems.push(`${name}(${v}, ${t})`);
      p.peak = Math.max(p.peak, v);
      p.touched = true;
      return p;
    };
    p.setValueAtTime = (v, t) => set('setValueAtTime', v, t);
    p.linearRampToValueAtTime = (v, t) => set('linearRampToValueAtTime', v, t);
    p.exponentialRampToValueAtTime = (v, t) => { if (!(v > 0)) problems.push(`exponentialRampToValueAtTime(${v})`); return set('exponentialRampToValueAtTime', v, t); };
    p.setTargetAtTime = (v, t) => { if (!Number.isFinite(v) || !Number.isFinite(t)) problems.push(`setTargetAtTime(${v}, ${t})`); p.touched = true; return p; };
    return p;
  };
  const when = (name) => (t) => { if (t !== undefined && !Number.isFinite(t)) problems.push(`${name}(${t})`); };
  const node = (extra) => ({ connect: (to) => to, disconnect() {}, start: when('start'), stop: when('stop'), ...extra });
  const ctx = {
    currentTime: 0, sampleRate: 48000,
    createOscillator: () => node({ type: 'sine', frequency: param(440), detune: param(0) }),
    createGain: () => { const g = node({ gain: param(1) }); gains.push(g); return g; },
    createBiquadFilter: () => node({ type: 'lowpass', frequency: param(350), Q: param(1), gain: param(0) }),
    createBufferSource: () => node({ buffer: null, playbackRate: param(1) }),
  };
  let seed = 11;
  const engine = { ctx, rand: () => ((seed = (seed * 16807) % 2147483647) / 2147483647), noiseSource: () => ctx.createBufferSource() };
  return {
    play(name) {
      const out = ctx.createGain();
      const seconds = SFX[name](engine, out, 0.1, { rate: 1 });
      return { seconds, problems, loudness: gains.reduce((s, g) => s + (g !== out && g.gain.touched ? g.gain.peak : 0), 0) };
    },
  };
}

test('roots creak and bees buzz, softly, and not on every sting', () => {
  // The hits just as src/sim/specials.js sends them: once a tick, for each foe in reach.
  const root = soundsFor({ type: 'hit', x: 5, y: 6, kind: 'tangle', target: 4, building: false, dmg: 6 });
  const sting = soundsFor({ type: 'hit', x: 5, y: 6, kind: 'bees', target: 4, building: false, dmg: 3.5 });
  assert.equal(root.length, 1);
  assert.equal(root[0].name, 'creak');
  assert.equal(sting.length, 1);
  assert.equal(sting[0].name, 'bees');
  for (const s of [root[0], sting[0]]) {
    assert.ok(SFX_NAMES.includes(s.name), `${s.name} is a sound`);
    assert.equal(s.where, 'world', 'heard only where someone is looking');
    assert.ok(s.volume < soundsFor({ type: 'hit', kind: 'arrow', target: 4, building: false })[0].volume, `${s.name} is softer than an arrow landing`);
    const rule = SFX_RULES[s.name];
    assert.equal(rule.level, 0, `${s.name} is battle chatter, the first to go when it is busy`);
    assert.equal(rule.max, 1);
    assert.ok(rule.gap > 0.5, `${s.name} waits longer than one tick of the rules`);
  }
  // A Beehive stinging twelve foes, and a Tangle squeezing fifteen, every half second.
  for (const [name, foes, seconds, most, least] of [['bees', 12, 10, 10, 5], ['creak', 15, 6, 7, 3]]) {
    const throttle = new Throttle();
    let played = 0;
    for (let tick = 0; tick * 0.5 < seconds; tick++) {
      for (let i = 0; i < foes; i++) {
        const now = tick * 0.5 + i * 0.0001;
        if (throttle.allow(name, now)) { throttle.started(name, now, 0.45); played++; }
      }
    }
    assert.ok(played <= most && played >= least, `${name}: ${played} sounds for ${foes * seconds * 2} stings in ${seconds} s`);
  }
  // And they are quiet sounds to begin with: well under half as loud as a sword landing.
  const audio = pretendAudio();
  const thwack = audio.play('thwack').loudness;
  for (const name of ['creak', 'bees']) {
    const got = pretendAudio().play(name);
    assert.deepEqual(got.problems, [], `${name} builds a graph a browser would accept`);
    assert.ok(got.loudness < thwack / 2, `${name} (${got.loudness.toFixed(2)}) is gentle beside a thwack (${thwack.toFixed(2)})`);
    assert.ok(got.seconds > 0.1 && got.seconds < 0.6, `${name} is short`);
  }
});

test('a unit that goes home unbeaten gets a softer poof than a beaten one', () => {
  const death = (unitType, retired) => soundsFor({ type: 'death', unit: 3, owner: 1, faction: 'dwarves', unitType, x: 1, y: 2, by: retired ? null : 0, retired })[0];
  // Beaten: the poof is as it was, big for big folk.
  assert.equal(death('kegrunner', false).name, 'poof');
  assert.equal(death('ogre', false).name, 'poof_big');
  // Retired: a Keg Runner after his boom, Call to Arms Militia whose half minute is up, or the
  // troops of a player who is out. Big or small, it is the softer puff.
  for (const type of ['kegrunner', 'conscript', 'ogre']) {
    const home = death(type, true);
    assert.equal(home.name, 'poof_home', `${type} goes home with a happy little puff`);
    assert.ok(home.volume < death(type, false).volume, 'played softer');
    assert.equal(home.where, 'world');
  }
  assert.ok(SFX_NAMES.includes('poof_home'));
  const home = pretendAudio().play('poof_home'), beaten = pretendAudio().play('poof');
  assert.deepEqual(home.problems, []);
  assert.ok(home.loudness < beaten.loudness * 0.7, `the recipe itself is softer: ${home.loudness.toFixed(2)} against ${beaten.loudness.toFixed(2)}`);
  assert.ok(home.seconds <= beaten.seconds, 'and no longer');
  // A whole army going home at once is a few puffs, not fifty.
  const throttle = new Throttle();
  let played = 0;
  for (let i = 0; i < 50; i++) if (throttle.allow('poof_home', 3 + i * 0.001)) { throttle.started('poof_home', 3 + i * 0.001, home.seconds); played++; }
  assert.ok(played <= 2, `${played} puffs for 50 units`);
});

test('zaps and dodges, which the rules send now, make their sounds', () => {
  // Just as src/sim/specials.js sends them. A zap has no x and y, only where it jumps from and to.
  const zap = soundsFor({ type: 'zap', fromX: 10, fromY: 20, toX: 90, toY: 40 });
  const dodge = soundsFor({ type: 'dodge', unit: 7, x: 3, y: 4 });
  assert.equal(zap.length, 1);
  assert.equal(zap[0].name, 'zap');
  assert.equal(dodge.length, 1);
  assert.equal(dodge[0].name, 'dodge');
  for (const s of [zap[0], dodge[0]]) {
    assert.ok(SFX_NAMES.includes(s.name));
    assert.equal(SFX_RULES[s.name].level, 0, 'chatter');
    assert.deepEqual(pretendAudio().play(s.name).problems, []);
  }
  // A spark's chain jumps land as hits of kind 'spark'. The zap already said it, so they are quiet.
  assert.deepEqual(soundsFor({ type: 'hit', x: 1, y: 1, kind: 'spark', target: 2, building: false, dmg: 5 }), []);
});

// ---------------------------------------------------------------------------------------------------
// New toys: walls that come down all at once, the Mage's hexes, and a super for each faction.
// ---------------------------------------------------------------------------------------------------

test("the sound's copies of the rules' lists still match the rules", () => {
  // events.js keeps its own lists, so the sound never has to load the rules. When the rules grow a
  // projectile, a blast, a faction, an action, or a super, this says which list to add it to.
  // Without it, the new thing would just be quiet, or borrow somebody else's sound.
  for (const kind of Object.keys(RULES_PROJECTILES)) assert.ok(PROJECTILES.includes(kind), `the projectile ${kind} is in PROJECTILES`);
  assert.deepEqual([...BUILDING_KINDS].sort(), [...RULES_BUILDING_KINDS].sort());
  for (const [id, f] of Object.entries(FACTIONS)) {
    assert.ok(FACTION_IDS.includes(id), `${id} has a horn`);
    assert.ok(ACTION_IDS.includes(f.action.id), `${id}'s action, ${f.action.id}, has a sound`);
    assert.ok(SUPER_IDS.includes(f.super.id), `${id}'s super, ${f.super.id}, has a sound`);
    for (const [key, u] of Object.entries(f.units)) {
      if (u.projectile) assert.ok(PROJECTILES.includes(u.projectile), `${id} ${key} throws a ${u.projectile}`);
      if (u.traits && u.traits.boom) assert.ok(BOOM_KINDS.includes(u.traits.boom), `${id} ${key} makes a ${u.traits.boom} blast`);
    }
  }
});

test('a hex goes fwip and lands in a sparkle, and a frog says ribbit', () => {
  assert.equal(soundsFor({ type: 'attack', unit: 1, owner: 0, kind: 'hex', x: 1, y: 1 })[0].name, 'fwip');
  // A landing, just as src/sim/combat.js sends it: a little blast, then a hit for each thing it
  // harmed. The rules make a frog straight after its hit, so by the time the frame is heard,
  // unit 7 is a frog.
  const game = {
    players: [{ faction: 'men', kind: 'human' }],
    unitById: (id) => ({ type: 'conscript', status: { stun: 0, frog: id === 7 ? 2 : 0 } }),
  };
  const look = lookups(game);
  const landing = [
    { type: 'boom', x: 50, y: 50, r: 30, kind: 'hex' },
    { type: 'hit', x: 50, y: 50, kind: 'hex', target: 6, building: false, dmg: 14 },
    { type: 'hit', x: 52, y: 50, kind: 'hex', target: 7, building: false, dmg: 14 },
    { type: 'hit', x: 52, y: 50, kind: 'hex', target: 20, building: true, dmg: 4 },
  ];
  const heard = landing.map((ev) => soundsFor(ev, look).map((s) => s.name));
  assert.deepEqual(heard, [['sparkle'], ['sparkle'], ['sparkle', 'ribbit'], ['sparkle']]);
  // They all land at the same moment, so it is one sparkle, however many it hexes. The ribbit too.
  const throttle = new Throttle();
  const played = [];
  for (const names of heard) for (const name of names) if (throttle.allow(name, 1)) { throttle.started(name, 1, 0.3); played.push(name); }
  assert.deepEqual(played, ['sparkle', 'ribbit']);
  // With no game to ask (the mix tests, the jukebox's brawl), nobody is a frog: the same every time.
  assert.deepEqual(soundsFor(landing[2]).map((s) => s.name), ['sparkle']);
  // An arrow into a frog is just an arrow.
  assert.deepEqual(soundsFor({ type: 'hit', kind: 'arrow', target: 7, building: false }, look).map((s) => s.name), ['thunk']);
  // A small blast: softer than a rock, and heard only where somebody is looking.
  const boom = soundsFor(landing[0], look)[0];
  assert.equal(boom.where, 'world');
  assert.ok(boom.volume < soundsFor({ type: 'boom', kind: 'rock', r: 30 })[0].volume);
  // Chatter, the first to go when it is busy. Not the frog: the frog is the joke.
  for (const name of ['fwip', 'sparkle']) assert.equal(SFX_RULES[name].level, 0, `${name} is chatter`);
  assert.ok(SFX_RULES.ribbit.gap >= 0.5 && SFX_RULES.ribbit.max === 1, 'one frog at a time');
  for (const name of ['fwip', 'sparkle', 'ribbit']) {
    const got = pretendAudio().play(name);
    assert.deepEqual(got.problems, [], name);
    assert.ok(got.seconds > 0.1 && got.seconds < 0.4, `${name} is short: ${got.seconds}`);
  }
});

test('a breach brings the whole wall down in one long crash, and the gates go quietly with it', () => {
  const game = { players: [{ faction: 'dwarves', kind: 'human' }, { faction: 'orcs', kind: 'bot' }, { faction: 'elves', kind: 'bot' }] };
  const look = lookups(game);
  // Just as src/sim/game.js sends them: each gate razed, then the breach.
  const fall = [
    { type: 'razed', building: 11, owner: 0, kind: 'wall', by: 1, x: 100, y: 50 },
    { type: 'razed', building: 12, owner: 0, kind: 'wall', by: 1, x: 200, y: 150 },
    { type: 'breach', zone: 3, owner: 0, by: 1, x: 150, y: 100, r: 130 },
  ];
  const heard = fall.flatMap((ev) => soundsFor(ev, look));
  assert.deepEqual(heard.map((s) => s.name), ['wall_fall'], 'one crash, not a crumble for every gate');
  assert.equal(heard[0].where, 'ui', 'your own wall is heard wherever you are looking');
  assert.equal(soundsFor({ type: 'breach', zone: 3, owner: 1, by: 0, x: 1, y: 1, r: 130 }, look)[0].where, 'ui', 'and so is one you knocked down');
  assert.equal(soundsFor({ type: 'breach', zone: 3, owner: 0, by: null, x: 1, y: 1, r: 130 }, look)[0].where, 'ui', 'even when nobody did it');
  assert.equal(soundsFor({ type: 'breach', zone: 4, owner: 1, by: 2, x: 1, y: 1, r: 130 }, look)[0].where, 'near', 'two bots: hushed off screen, not skipped');
  // While a gate stands, it is a building like any other.
  for (const type of ['build', 'built']) assert.ok(soundsFor({ type, building: 11, owner: 0, kind: 'wall', x: 1, y: 1 }, look).length, type);
  assert.equal(soundsFor({ type: 'hit', kind: 'melee', building: true, target: 11, x: 1, y: 1 }, look)[0].name, 'thud');
  // Any other building still crumbles.
  assert.equal(soundsFor({ type: 'razed', building: 9, owner: 1, kind: 'special2', by: 0 }, look)[0].name, 'crumble');
  // News, like a keep falling, but smaller and sooner done.
  assert.equal(SFX_RULES.wall_fall.level, 2);
  assert.ok(SFX_RULES.wall_fall.gap >= 0.5);
  const wall = pretendAudio().play('wall_fall'), keep = pretendAudio().play('keep_fall');
  assert.deepEqual(wall.problems, []);
  assert.ok(wall.seconds < keep.seconds, `a wall (${wall.seconds} s) is over before a keep (${keep.seconds} s)`);
  assert.ok(wall.seconds > 1, 'but it is a long crash all the same');
});

test('every super has its own big sound, and a super that reaches everywhere is heard everywhere', () => {
  const game = { players: [{ faction: 'men', kind: 'human' }, { faction: 'orcs', kind: 'bot' }] };
  const look = lookups(game);
  const names = SUPER_IDS.map((id) => soundsFor({ type: 'super', player: 0, id, x: 5, y: 5 }, look)[0].name);
  assert.equal(new Set(names).size, SUPER_IDS.length, 'a sound for each super, and no two alike');
  const actions = new Set(Object.values(ACTION_SOUND));
  SUPER_IDS.forEach((id, i) => {
    const name = names[i];
    assert.equal(name, SUPER_SOUND[id]);
    assert.ok(SFX_NAMES.includes(name), `${name} exists`);
    assert.ok(!actions.has(name), `${name} is not an action's sound`);
    assert.ok(SUPER_LABELS[id], `the jukebox has a label for ${id}`);
    // News: it gets through a full mix, and the same super twice at once is one sound.
    assert.equal(SFX_RULES[name].level, 2, name);
    assert.ok(SFX_RULES[name].gap >= 0.5 && SFX_RULES[name].max === 1, name);
    const got = pretendAudio().play(name);
    assert.deepEqual(got.problems, [], name);
    // A little grander than an action, and done well before the jukebox would call it too long.
    assert.ok(got.seconds >= 1.2 && got.seconds <= 2.5, `${name} rings for ${got.seconds} s`);
  });
  // Your own super is heard in full. A bot's is hushed off screen, unless it reaches everywhere.
  for (const id of SUPER_IDS) assert.equal(soundsFor({ type: 'super', player: 0, id, x: 5, y: 5 }, look)[0].where, 'ui', id);
  assert.equal(soundsFor({ type: 'super', player: 1, id: 'shock', x: 5, y: 5 }, look)[0].where, 'ui', 'a jolt to every unit is heard by all');
  assert.equal(soundsFor({ type: 'super', player: 1, id: 'gerald', x: 5, y: 5 }, look)[0].where, 'near', 'a mole somewhere else is hushed');
  // A super nobody has written a sound for yet still makes one.
  assert.ok(SFX_NAMES.includes(soundsFor({ type: 'super', player: 0, id: 'polka', x: 5, y: 5 }, look)[0].name));
  // The controller plays super_ready by name when a super comes back. It is not the action's chime.
  assert.ok(SFX_NAMES.includes('super_ready'));
  assert.notEqual(SFX.super_ready, SFX.ready);
  assert.equal(SFX_RULES.super_ready.level, 2);
  assert.deepEqual(pretendAudio().play('super_ready').problems, []);
  // Gerald is big. Beaten, he gets the big poof. His time up, he tunnels home with the happy one.
  const gerald = (retired) => soundsFor({ type: 'death', unit: 3, owner: 0, faction: 'dwarves', unitType: 'gerald', x: 1, y: 2, by: retired ? null : 1, retired })[0].name;
  assert.equal(gerald(false), 'poof_big');
  assert.equal(gerald(true), 'poof_home');
});

test('every sound effect builds a graph a browser would accept', () => {
  for (const name of SFX_NAMES) {
    const got = pretendAudio().play(name);
    assert.deepEqual(got.problems, [], name);
    assert.ok(Number.isFinite(got.seconds) && got.seconds > 0 && got.seconds < 3, `${name} says how long it rings: ${got.seconds}`);
  }
});

// ---------------------------------------------------------------------------------------------------
// The band in a real game: who sings when it is calm, where a song picks up, and whose alarm is whose.
// ---------------------------------------------------------------------------------------------------

// A stand-in audio context that accepts anything a recipe asks of it and remembers every node it
// made. offline: true makes it look like an OfflineAudioContext, so GameAudio starts no timers.
function standInContext({ offline = true } = {}) {
  const made = [];
  const param = () => {
    const p = { value: 0 };
    for (const k of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues', 'setValueCurveAtTime']) p[k] = () => p;
    return p;
  };
  const node = (kind) => {
    const n = { kind, inputs: [], connect(to) { if (to && to.inputs) to.inputs.push(n); return to; }, disconnect() {}, start() {}, stop() {} };
    made.push(n);
    return new Proxy(n, { get: (o, k) => (k in o || typeof k !== 'string' ? o[k] : (o[k] = param())) });
  };
  class StandIn {}
  const base = Object.assign(new StandIn(), {
    currentTime: 0, sampleRate: 8000, state: 'running', made,
    createBuffer: (ch, len, rate) => ({ length: len, duration: len / rate, numberOfChannels: ch, getChannelData: () => new Float32Array(len) }),
  });
  base.destination = node('destination');
  const ctx = new Proxy(base, { get: (o, k) => (k in o || typeof k !== 'string' || !k.startsWith('create') ? o[k] : () => node(k.slice(6))) });
  return { ctx, StandIn, made, offline };
}

// Runs fn with GameAudio believing the stand-in is an offline context.
function withStandIn(fn) {
  const s = standInContext();
  const had = Object.hasOwn(globalThis, 'OfflineAudioContext'), was = globalThis.OfflineAudioContext;
  globalThis.OfflineAudioContext = s.StandIn;
  try { return fn(s); } finally { if (had) globalThis.OfflineAudioContext = was; else delete globalThis.OfflineAudioContext; }
}

test('in a calm fight the singer still sings, and spoken lines and featured parts never wait for the heat', async () => {
  const { Engine, SongPlayer } = await import('../src/audio/audio.js');
  const { scoreFor } = await import('../src/audio/score.js');
  withStandIn(({ ctx }) => {
    // Plays every step of a song once at an intensity, and counts the notes that went out each way.
    const play = (id, intensity) => {
      const stats = { notes: 0, late: 0, behind: 0 };
      const p = new SongPlayer(new Engine(ctx), TRACKS[id], { at: 0, intensity, stats });
      const ways = { steady: {}, layer: {} };
      const steady = p.steady.bind(p);
      p.steady = (name) => { ways.steady[name] = (ways.steady[name] || 0) + 1; return steady(name); };
      const sc = scoreFor(TRACKS[id]);
      const before = stats.notes;
      for (let abs = 0; abs < sc.totalSteps; abs++) p.playStep(abs);
      return { ways, notes: stats.notes - before, sc };
    };
    const count = (sc, test) => sc.events.reduce((n, list) => n + list.filter(test).length, 0);
    // Not hot at all: every spoken line of the volcano's breakdown still goes out, and nothing sung.
    const cold = play('volcano', 0);
    const spoken = count(cold.sc, (ev) => ev.spoken);
    assert.ok(spoken > 20, `the volcano has a spoken part (${spoken} syllables)`);
    assert.equal(cold.ways.steady.vocal, spoken, 'every spoken syllable is played, cold or not');
    // The meadow's turnaround is the cowbell's solo, and it plays whatever the heat.
    const meadow = play('meadow', 0);
    const solo = count(meadow.sc, (ev) => ev.layer === 'cowbell' && ev.feature);
    assert.ok(solo > 0, 'the cowbell solo is marked as featured');
    assert.equal(meadow.ways.steady.cowbell, solo);
    assert.ok(meadow.sc.bars.filter((b) => b.section === 'turnaround').length === 2);
    // Snow's sleigh bells never stop.
    const snow = play('snow', 0.3);
    assert.equal(snow.ways.steady.bells, count(snow.sc, (ev) => ev.layer === 'bells'));
    // Nobody could stop the cowbell in the piggy song, and the castle's orchestra hits were paid in advance.
    for (const [id, layer] of [['piggy', 'cowbell'], ['castle', 'orch']]) {
      const quiet = play(id, 0);
      assert.ok(quiet.ways.steady[layer] > 0);
      assert.equal(quiet.ways.steady[layer], count(quiet.sc, (ev) => ev.layer === layer), `${id}: every ${layer} plays, cold or not`);
    }
    // At the calm floor a game sits at, the sung words are heard too.
    for (const id of MAP_SONGS) {
      const calm = play(id, 0.3);
      const sung = count(calm.sc, (ev) => ev.part === 'vocal' && !ev.spoken);
      assert.ok(sung > 50, `${id} has a singer`);
      assert.ok(calm.notes >= sung, `${id}: the singer is in at a calm 0.3`);
    }
  });
});

test('a map song picks up where it left off, the hold music too, and a new game starts from the top', async () => {
  const { resumeStep, picksUp } = await import('../src/audio/audio.js');
  const { scoreFor } = await import('../src/audio/score.js');
  for (const id of MAP_SONGS) assert.ok(picksUp(id), id);
  assert.ok(picksUp('shop'));
  for (const id of ['title', 'win', 'lose', null, 'polka']) assert.ok(!picksUp(id), String(id));
  const snow = scoreFor(TRACKS.snow);
  assert.equal(resumeStep(snow, 0), 0);
  assert.equal(resumeStep(snow, -3), 0);
  // Mid-bar: the top of the next bar. Barely into one: the top of that one.
  const bar = snow.bars[5];
  assert.equal(resumeStep(snow, bar.start + 7.5), bar.start + bar.steps);
  assert.equal(resumeStep(snow, bar.start + 0.5), bar.start);
  // Past the end of the song: it loops, like the song does.
  const last = snow.bars[snow.bars.length - 1];
  assert.equal(resumeStep(snow, last.start + 9), snow.loopStep);
  assert.equal(resumeStep(snow, snow.totalSteps + 3.5), resumeStep(snow, snow.loopStep + 3.5));

  withStandIn(({ ctx }) => {
    const a = new GameAudio();
    a.init(ctx);
    const step = () => a.player.stepAt(ctx.currentTime);
    a.setMusic('snow');
    ctx.currentTime = 118;                       // most of round 1
    const where = step();
    a.setMusic('shop');                          // the upgrade cards
    assert.ok(Math.abs(a.places.snow - where) < 1e-9, 'the snow song remembers its place');
    ctx.currentTime = 124;
    a.setMusic('snow');                          // round 2
    const from = step();
    assert.ok(from >= where && from - where <= snow.bars[snow.barOf[Math.floor(where)]].steps, `round 2 picks up near step ${where.toFixed(0)}, at ${from}`);
    assert.equal(snow.bars[snow.barOf[from]].start, from, 'at the top of a bar');
    // Two rounds in, snow's key change has come round. From the top, a round never reached it.
    const change = snow.keyChanges[0].step;
    assert.ok(change * snow.stepDur > 120, 'the key change is past the first round');
    ctx.currentTime = 124 + (change - from) * snow.stepDur + 1;
    assert.ok(step() > change, 'and the second round gets there');
    // The hold music runs on from one intermission to the next.
    const shopWas = a.places.shop;
    a.setMusic('shop');
    assert.ok(step() > shopWas - 1 && shopWas > 0);
    // A win means the game is over: every place is forgotten, and the next game starts at the top.
    a.setMusic('win');
    assert.deepEqual(a.places, {});
    ctx.currentTime += 10;
    a.setMusic('snow');
    assert.ok(Math.abs(step()) < 1e-9);
    a.setMusic('title');
    a.setMusic('snow');
    assert.ok(Math.abs(step()) < 1e-9, 'the title song forgets too');
    a.dispose();
  });
});

test('the hold music says hello straight after its count-in, so a quick pick still hears a line', () => {
  const shop = scores.shop;
  const first = shop.lyrics[0];
  assert.ok(first.spoken);
  assert.ok(first.start * shop.stepDur < 4, `the first line starts at ${(first.start * shop.stepDur).toFixed(1)} s`);
});

test('a keep in trouble sounds like an emergency, a building gets a ding, and a zone is quiet', () => {
  const look = lookups({ players: [{ faction: 'men', kind: 'human' }, { faction: 'orcs', kind: 'human' }, { faction: 'elves', kind: 'bot' }] });
  const alert = (kind, player = 1) => soundsFor({ type: 'alert', player, kind, x: 1, y: 1 }, look);
  assert.equal(alert('keep')[0].name, 'alert_keep');
  assert.equal(alert('building')[0].name, 'alert');
  assert.deepEqual(alert('zone'), []);
  assert.deepEqual(alert('keep', 2), [], "a bot's alarm is not for us");
  assert.notEqual(SFX.alert_keep, SFX.alert);
  for (const name of ['alert', 'alert_keep']) {
    assert.ok(SFX_RULES[name].gap >= 4, `${name} does not nag`);
    assert.equal(SFX_RULES[name].level, 2, `${name} always gets through`);
  }
  const keep = pretendAudio().play('alert_keep'), ding = pretendAudio().play('alert');
  assert.ok(keep.loudness > ding.loudness, 'the keep is the louder of the two');
  assert.ok(ding.seconds < keep.seconds, 'and the longer');
  // A person's own news says whose it is, so it can come from their side of the room.
  for (const [ev, who] of [
    [{ type: 'alert', player: 1, kind: 'keep' }, 1], [{ type: 'alert', player: 0, kind: 'building' }, 0],
    [{ type: 'denied', player: 1, reason: 'gold' }, 1], [{ type: 'built', owner: 0, kind: 'mine', building: 4 }, 0],
    [{ type: 'recruit', player: 1, party: 0, unit: 'archer' }, 1], [{ type: 'pick', player: 0, upgrade: 'b_armor' }, 0],
  ]) assert.equal(soundsFor({ x: 1, y: 1, ...ev }, look)[0].who, who, ev.type);
  // Big news for the room stays in the middle.
  assert.equal(soundsFor({ type: 'round_start', round: 2 }, look)[0].who, undefined);
  assert.equal(soundsFor({ type: 'recruit', player: 1, party: 0, unit: 'archer' }, look)[0].volume, 1, 'your own recruit speaks up');
});

test('each person hears their own news from their side of the room', () => {
  withStandIn(({ ctx, made }) => {
    const a = new GameAudio();
    a.init(ctx);
    const game = { players: [{ faction: 'men', kind: 'human' }, { faction: 'orcs', kind: 'human' }] };
    const pans = () => made.filter((n) => n.kind === 'StereoPanner').map((n) => n.pan.value);
    a.onEvents([{ type: 'denied', player: 0, reason: 'gold' }], { game, panFor: (id) => (id === 0 ? -0.6 : 0.6) });
    a.onEvents([{ type: 'alert', player: 1, kind: 'keep', x: 1, y: 1 }], { game, panFor: (id) => (id === 0 ? -0.6 : 0.6) });
    assert.deepEqual(pans(), [-0.6, 0.6]);
    a.dispose();
  });
});

test('the band says when it is waiting for a key or a click, and sleeps while the page is hidden', async () => {
  const a = new GameAudio();
  assert.equal(a.waiting, false, 'with no Web Audio at all, there is nothing to wait for');
  let resumed = 0, suspended = 0;
  a.ctx = {
    state: 'suspended',
    resume() { resumed++; this.state = 'running'; return Promise.resolve(); },
    suspend() { suspended++; this.state = 'suspended'; return Promise.resolve(); },
  };
  assert.equal(a.waiting, true, 'a context the browser has not let start is waiting');
  a.setOptions({ music: false, sfx: false });
  assert.equal(a.waiting, false, 'with the music and the sound both off, nothing is waiting to be heard');
  a.setOptions({ music: true, sfx: true });
  assert.equal(await a.resume(), true);
  assert.equal(a.waiting, false);
  a.hush(true);
  assert.equal(a.ctx.state, 'suspended');
  assert.equal(suspended, 1);
  assert.equal(a.waiting, false, 'asleep on purpose is not waiting');
  assert.equal(await a.resume(), false, 'a key press while hidden does not wake it');
  a.hush(false);
  assert.equal(a.ctx.state, 'running');
  assert.equal(resumed, 2);
});

// ---------------------------------------------------------------------------------------------------
// The world: dungeons, and weather and wildlife on every map. And three new factions: the Nutria
// Tamers, the Werewolves, and the Mythical Creatures.
// ---------------------------------------------------------------------------------------------------

// The names the rules use for them, copied here on purpose, so these tests say what they expect. The
// tests at the end of the file read the rules themselves, and check the sound's lists against them.
const WORLD = {
  events: ['dungeon', 'hazard'],
  hazards: ['fireballs', 'geese', 'sandstorm', 'snowballs', 'fog', 'stampede'],
  hits: ['peck', 'trample', 'fireball', 'snowball'],
  booms: ['fireball', 'snowball', 'puff'],
  projectiles: ['mud', 'turnip', 'net', 'stick', 'puff', 'glitter'],
  factions: { nutria: ['swarm', 'chew'], werewolves: ['howl', 'moon'], mythical: ['rainbow', 'mom'] },
};

test('a trip into a dungeon is one creak and one scuffle, however many go in, and the loot says what it was', () => {
  const look = lookups({ players: [{ faction: 'men', kind: 'human' }, { faction: 'orcs', kind: 'bot' }] });
  const trip = (player, phase, more = {}) => soundsFor({ type: 'dungeon', phase, dungeon: 1, player, x: 400, y: 300, ...more }, look);
  // Going in: the door, and the scuffle behind it a moment later. Yours, from your side of the room.
  const enter = trip(0, 'enter', { unit: 7 });
  assert.deepEqual(enter.map((s) => s.name), ['door_in', 'scuffle']);
  for (const s of enter) { assert.equal(s.where, 'ui'); assert.equal(s.who, 0); }
  assert.ok(!enter[0].delay && enter[1].delay > 0.3 && enter[1].delay < 1.5, 'the scuffle starts as the door shuts');
  // A bot's trip is heard where somebody can see the door.
  for (const s of trip(1, 'enter', { unit: 8 })) { assert.equal(s.where, 'world'); assert.equal(s.who, undefined); }
  // Twelve go in, one at a time, each saying 'enter': one creak, one scuffle.
  const throttle = new Throttle();
  const played = [];
  for (let i = 0; i < 12; i++) {
    for (const s of trip(0, 'enter', { unit: 20 + i })) {
      const at = 3 + i * 0.15 + (s.delay || 0);
      if (throttle.allow(s.name, at)) { throttle.started(s.name, at, 1); played.push(s.name); }
    }
  }
  assert.deepEqual(played, ['door_in', 'scuffle']);
  // A unit sent home from inside: the usual poof, but quieter than one beaten out in the open.
  const snack = trip(0, 'snack', { unit: 7 })[0];
  assert.equal(snack.name, 'poof');
  assert.ok(snack.volume < soundsFor({ type: 'death', unit: 7, owner: 0, unitType: 'conscript', x: 1, y: 1, by: 1 })[0].volume);
  // A Phoenix sent home in there is straight back in there, behind the door, and its owner hears it.
  assert.deepEqual(trip(0, 'rise', { unit: 'phoenix' }).map((s) => [s.name, s.where, s.who]), [['reborn_inside', 'ui', 0]]);
  assert.deepEqual(trip(1, 'rise', { unit: 'phoenix' }).map((s) => [s.name, s.where]), [['reborn_inside', 'world']]);
  const muffled = pretendAudio().play('reborn_inside'), bright = pretendAudio().play('reborn');
  assert.ok(muffled.seconds > bright.seconds, 'and the monster has something to say about it');
  // Loot: three kinds, three sounds. A kind nobody told us about is treasure.
  const loot = ['gold', 'armor', 'upgrade'].map((kind) => trip(0, 'loot', { loot: kind, amount: 220, upgrade: 'b_armor' })[0].name);
  assert.equal(new Set(loot).size, 3);
  assert.equal(trip(0, 'loot', { loot: 'socks' })[0].name, loot[0]);
  assert.equal(trip(1, 'loot', { loot: 'gold' })[0].where, 'near', "a bot's loot is hushed off screen, not skipped");
  // Everybody home early, or the healers left in there gave up and walked out: nothing to show for
  // it either way. Then the door is open again.
  assert.equal(trip(0, 'fail', { out: 0 })[0].name, 'dungeon_fail');
  assert.equal(trip(0, 'fail', { out: 2 })[0].name, 'dungeon_fail');
  assert.equal(soundsFor({ type: 'dungeon', phase: 'open', dungeon: 1, player: null, x: 1, y: 1 }, look)[0].name, 'door_open');
  assert.deepEqual(trip(0, 'polka'), [], 'a phase with no sound is quiet');
  for (const name of ['door_in', 'scuffle', 'reborn_inside', ...loot, 'dungeon_fail', 'door_open']) {
    assert.ok(SFX_NAMES.includes(name), name);
    assert.ok(SFX_RULES[name] && SFX_RULES[name].level >= 1, `${name} is news, not chatter`);
    const got = pretendAudio().play(name);
    assert.deepEqual(got.problems, [], name);
    assert.ok(got.seconds > 0.3 && got.seconds < 2, `${name} rings for ${got.seconds} s`);
  }
  for (const name of ['door_in', 'scuffle']) assert.ok(SFX_RULES[name].gap >= 3 && SFX_RULES[name].max === 1, `${name}: once a trip`);
  for (const name of loot) assert.equal(SFX_RULES[name].level, 2, `${name} always gets through`);
});

test('the scuffle behind a dungeon door is put on the audio clock after the door', async () => {
  const { SCUFFLE_DELAY } = await import('../src/audio/events.js');
  withStandIn(({ ctx }) => {
    const a = new GameAudio();
    a.init(ctx);
    const heard = [];
    const play = a.sfx.bind(a);
    a.sfx = (name, opts) => { heard.push([name, opts.at]); return play(name, opts); };
    const game = { players: [{ faction: 'men', kind: 'human' }] };
    a.onEvents([{ type: 'dungeon', phase: 'enter', dungeon: 0, player: 0, unit: 3, x: 1, y: 1 }], { at: 10, game });
    assert.deepEqual(heard, [['door_in', 10], ['scuffle', 10 + SCUFFLE_DELAY]]);
    // With no time given, the door is now, and the scuffle a moment after now.
    ctx.currentTime = 40;
    a.onEvents([{ type: 'dungeon', phase: 'enter', dungeon: 0, player: 0, unit: 4, x: 1, y: 1 }], { game });
    assert.deepEqual(heard.slice(2).map(([name]) => name), ['door_in', 'scuffle']);
    assert.equal(heard[2][1], undefined);
    assert.ok(Math.abs(heard[3][1] - (40 + SCUFFLE_DELAY)) < 0.01);
    assert.equal(a.stats.sfx, 4, 'and all four were played');
    a.dispose();
  });
});

test('the weather and the wildlife are news, heard once each time, and the pecks and the trampling are chatter', async () => {
  const { HAZARD_SOUND, HAZARD_KINDS } = await import('../src/audio/events.js');
  const { RULES } = await import('../src/sim/config.js');
  assert.deepEqual([...HAZARD_KINDS].sort(), [...WORLD.hazards].sort());
  for (const kind of Object.keys(RULES.effects || {})) assert.ok(HAZARD_KINDS.includes(kind), `the rules' ${kind} has its sounds`);
  for (const kind of WORLD.booms) assert.ok(BOOM_KINDS.includes(kind) && SFX_NAMES.includes(BOOM_SOUND[kind]), `a ${kind} blast has its sound`);
  const hazard = (kind, phase, more = {}) => soundsFor({ type: 'hazard', kind, phase, x: 500, y: 500, r: 100, ...more });
  const names = (list) => list.map((s) => s.name);
  // Every kind says something, every sound exists, and every one is news with a rule of its own.
  for (const kind of WORLD.hazards) {
    const phases = Object.keys(HAZARD_SOUND[kind]);
    assert.ok(phases.length >= 1, `${kind} is heard`);
    for (const phase of phases) {
      for (const s of hazard(kind, phase)) {
        assert.ok(SFX_NAMES.includes(s.name), `${kind} ${phase}: ${s.name}`);
        assert.ok(['world', 'near', 'ui'].includes(s.where));
        assert.ok(SFX_RULES[s.name] && SFX_RULES[s.name] !== SFX_RULES.default, `${s.name} has a rule of its own`);
        // The last honk or oink as they go is chatter. Everything else is news.
        if (phase !== 'end' || !['geese', 'stampede'].includes(kind)) assert.ok(SFX_RULES[s.name].level >= 1, `${kind} ${phase}: ${s.name} is news`);
      }
    }
  }
  assert.deepEqual(hazard('polka', 'warn'), []);
  assert.deepEqual(hazard('fog', 'polka'), []);
  // The volcano: a grumble for everyone, a whistle where each fireball will land, and a boom when it
  // does. Three thrown at once: one grumble, three whistles. Each lands as a boom, which says it all.
  assert.deepEqual(hazard('fireballs', 'warn').map((s) => [s.name, s.where]), [['grumble', 'ui'], ['whistle', 'near']]);
  assert.deepEqual(hazard('fireballs', 'strike'), []);
  const throttle = new Throttle();
  const thrown = [];
  for (let i = 0; i < 3; i++) for (const s of hazard('fireballs', 'warn', { x: 300 * i })) if (throttle.allow(s.name, 5)) { throttle.started(s.name, 5, 2.4); thrown.push(s.name); }
  assert.deepEqual(thrown, ['grumble', 'whistle', 'whistle', 'whistle']);
  assert.ok(SFX_RULES.grumble.gap >= 3);
  const fireball = soundsFor({ type: 'boom', kind: 'fireball', x: 1, y: 1, r: 100 })[0];
  assert.deepEqual([fireball.name, fireball.where], ['fireball', 'near']);
  const warn = (RULES.effects && RULES.effects.fireballs && RULES.effects.fireballs.warn) || 2.5;
  assert.ok(pretendAudio().play('whistle').seconds <= warn, 'the whistle runs out as the fireball lands');
  // The geese: a gaggle of honks as they land. Their pecks honk now and then, softly.
  assert.deepEqual(names(hazard('geese', 'start')), ['honks']);
  const peck = soundsFor({ type: 'hit', x: 5, y: 5, kind: 'peck', target: 3, building: false, dmg: 2.5 })[0];
  assert.equal(peck.name, 'honk');
  assert.ok(peck.volume < soundsFor({ type: 'hit', kind: 'arrow', target: 3, building: false })[0].volume);
  assert.equal(SFX_RULES.honk.level, 0);
  assert.ok(SFX_RULES.honk.gap > 1 && SFX_RULES.honk.max === 1);
  // Eight units in the circle, pecked every half second for six seconds: a few honks, not a hundred.
  const t2 = new Throttle();
  let honks = 0;
  for (let tick = 0; tick < 12; tick++) for (let i = 0; i < 8; i++) if (t2.allow('honk', tick * 0.5 + i * 0.0001)) { t2.started('honk', tick * 0.5, 0.22); honks++; }
  assert.ok(honks >= 3 && honks <= 5, `${honks} honks`);
  assert.ok(pretendAudio().play('honk').loudness < pretendAudio().play('thwack').loudness / 2, 'a peck is gentle');
  // The sandstorm: a gust rising as it comes, and one falling as it goes, each under three seconds.
  assert.deepEqual(names(hazard('sandstorm', 'start')), ['gust_up']);
  assert.deepEqual(names(hazard('sandstorm', 'end')), ['gust_down']);
  for (const name of ['gust_up', 'gust_down']) assert.ok(pretendAudio().play(name).seconds > 1.5, `${name} is a proper gust`);
  // The snowman throws for everyone to hear. The snowball lands softer than a fireball.
  assert.deepEqual(hazard('snowballs', 'warn').map((s) => [s.name, s.where]), [['snowman', 'ui']]);
  assert.deepEqual(hazard('snowballs', 'strike'), []);
  const snowball = soundsFor({ type: 'boom', kind: 'snowball', x: 1, y: 1, r: 110 })[0];
  assert.equal(snowball.name, 'whoomp');
  assert.ok(snowball.volume < fireball.volume);
  assert.ok(pretendAudio().play('whoomp').loudness < pretendAudio().play('fireball').loudness);
  // The fog has no place. A low horn as it comes in, and a lighter, shorter one as it lifts.
  assert.deepEqual(names(soundsFor({ type: 'hazard', kind: 'fog', phase: 'start' })), ['foghorn']);
  assert.deepEqual(names(soundsFor({ type: 'hazard', kind: 'fog', phase: 'end' })), ['foghorn_lift']);
  const horn = pretendAudio().play('foghorn'), lift = pretendAudio().play('foghorn_lift');
  assert.ok(lift.loudness < horn.loudness && lift.seconds < horn.seconds);
  // The pigs: a squeal and trotters on the warning, trotters as they go, an oink or two as they
  // run people over, and one more from the back as they run off the end. They leave buildings alone.
  assert.deepEqual(names(hazard('stampede', 'warn')), ['stampede']);
  assert.deepEqual(names(hazard('stampede', 'start')), ['trotters']);
  assert.deepEqual(hazard('stampede', 'end').map((s) => [s.name, s.where]), [['oink', 'world']]);
  assert.equal(soundsFor({ type: 'hit', x: 1, y: 1, kind: 'trample', target: 3, building: false, dmg: 20 })[0].name, 'oink');
  assert.deepEqual(soundsFor({ type: 'hit', x: 1, y: 1, kind: 'trample', target: 30, building: true, dmg: 20 }), []);
  assert.equal(SFX_RULES.oink.level, 0);
  assert.ok(SFX_RULES.oink.gap >= 0.5);
  // A fireball's and a snowball's own hits are covered by their booms.
  for (const kind of ['fireball', 'snowball']) for (const building of [false, true]) assert.deepEqual(soundsFor({ type: 'hit', kind, target: 3, building }), []);
});

test('three new factions: a horn, an action, and a super each, and shots that sound like what they throw', () => {
  for (const [faction, [action, sup]] of Object.entries(WORLD.factions)) {
    assert.ok(FACTION_IDS.includes(faction), faction);
    assert.ok(ACTION_IDS.includes(action), action);
    assert.ok(SUPER_IDS.includes(sup), sup);
  }
  // Nine factions, nine horns, and no two alike.
  const horns = FACTION_IDS.map((faction) => soundsFor({ type: 'march', player: 3, faction, x: 0, y: 0 })[0].name);
  assert.equal(new Set(horns).size, 9);
  for (const name of horns) {
    const got = pretendAudio().play(name);
    assert.deepEqual(got.problems, [], name);
    assert.ok(got.seconds < 1.5, `${name} is a short toot: ${got.seconds} s`);
  }
  // Actions and supers: each its own, never borrowed, and the supers that reach everywhere are heard
  // everywhere, a bot's too.
  const look = lookups({ players: [{ faction: 'nutria', kind: 'human' }, { faction: 'werewolves', kind: 'bot' }] });
  const acts = ACTION_IDS.map((id) => soundsFor({ type: 'action', id, player: 0 })[0].name);
  assert.equal(new Set(acts).size, ACTION_IDS.length);
  for (const [, [action, sup]] of Object.entries(WORLD.factions)) {
    const act = soundsFor({ type: 'action', id: action, player: 0, x: 1, y: 1 }, look)[0].name;
    assert.equal(act, ACTION_SOUND[action]);
    assert.equal(SFX_RULES[act].level, 2);
    const got = pretendAudio().play(act);
    assert.deepEqual(got.problems, [], act);
    assert.ok(got.seconds >= 0.8 && got.seconds <= 2, `${act} rings for ${got.seconds} s`);
    assert.equal(soundsFor({ type: 'super', player: 1, id: sup, x: 5, y: 5 }, look)[0].where, 'ui', `${sup} is heard everywhere`);
  }
  // Their shots: a sound to let go, and a sound to land, on a unit and on a building.
  const shot = (kind, unit = 1) => [
    soundsFor({ type: 'attack', unit, owner: 0, kind, x: 1, y: 1 }, lookups({ unitById: (id) => ({ type: id === 9 ? 'catapult' : 'archer' }) }))[0].name,
    soundsFor({ type: 'hit', kind, target: 1, building: false }).map((s) => s.name).join(),
    soundsFor({ type: 'hit', kind, target: 1, building: true }).map((s) => s.name).join(),
  ];
  for (const kind of WORLD.projectiles) assert.ok(PROJECTILES.includes(kind), kind);
  assert.deepEqual(shot('mud'), ['sling', 'splat', 'splat']);
  assert.deepEqual(shot('stick'), ['whirl', 'clack', 'clack']);
  assert.deepEqual(shot('glitter'), ['flick', 'glint', 'glint']);
  assert.deepEqual(shot('net'), ['swish', 'netted', 'netted']);
  assert.deepEqual(shot('turnip', 9), ['launch', 'thock', 'thock'], 'a Turnip Tosser is a catapult');
  // The Big Bad huffs, and its puff lands as a blast, which says it. A Howlitzer is a catapult.
  assert.deepEqual(shot('puff'), ['huff', '', '']);
  assert.equal(shot('puff', 9)[0], 'launch');
  assert.equal(soundsFor({ type: 'boom', kind: 'puff', x: 1, y: 1, r: 55 })[0].name, 'puff');
  for (const name of ['sling', 'splat', 'thock', 'swish', 'netted', 'whirl', 'clack', 'huff', 'flick', 'glint']) {
    assert.equal(SFX_RULES[name].level, 0, `${name} is chatter`);
    const got = pretendAudio().play(name);
    assert.deepEqual(got.problems, [], name);
    assert.ok(got.seconds > 0.05 && got.seconds < 0.6, `${name} is short: ${got.seconds} s`);
  }
  // Big folk go home with the big poof. Bigfoot is a Veteran, but only his is big.
  const poof = (faction, unitType) => soundsFor({ type: 'death', unit: 3, owner: 0, faction, unitType, x: 1, y: 1, by: 1 })[0].name;
  for (const [faction, type] of [['nutria', 'capybara'], ['nutria', 'mama'], ['werewolves', 'bigbad'], ['werewolves', 'alpha'],
    ['mythical', 'dragon'], ['mythical', 'griffin'], ['mythical', 'veteran'], ['mythical', 'ram'], ['mythical', 'catapult']]) {
    assert.equal(poof(faction, type), 'poof_big', `${faction} ${type}`);
  }
  for (const [faction, type] of [['men', 'veteran'], ['nutria', 'pup'], ['nutria', 'nutria'], ['werewolves', 'sheep'], ['mythical', 'phoenix']]) {
    assert.equal(poof(faction, type), 'poof', `${faction} ${type}`);
  }
});

// ---------------------------------------------------------------------------------------------------
// The sound, checked against the rules themselves. The sound keeps its own copies of the rules'
// names, so it never has to load the rules. These read the rules, and fail the day the two drift
// apart: something the rules have that the sound does not, or a sound for something that is not there.
// ---------------------------------------------------------------------------------------------------

// The rules' own code, with its whole-line comments taken out, file by file. Some names live only
// in the code: what each blast is called, what each kind of harm is called, and every event type.
const SIM = new URL('../src/sim/', import.meta.url);
const simCode = () => readdirSync(SIM).filter((f) => f.endsWith('.js'))
  .map((f) => readFileSync(new URL(f, SIM), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''));
const namesIn = (code, re) => new Set(code.flatMap((text) => [...text.matchAll(re)].map((m) => m[1])));

test('everything the rules have, the sound has too, and nothing the rules do not', async () => {
  const { ACTIONS, SUPERS } = await import('../src/sim/specials.js');
  const sorted = (list) => [...new Set(list)].sort();
  const units = FACTION_ORDER.flatMap((f) => Object.values(FACTIONS[f].units).map((u) => ({ f, ...u })));
  const buildings = FACTION_ORDER.flatMap((f) => Object.values(FACTIONS[f].buildings).map((b) => ({ f, ...b })));
  // The factions, their actions, and their supers: one horn, one action sound, and one super sound
  // each, under the very ids the rules use.
  assert.deepEqual(sorted(FACTION_IDS), sorted(FACTION_ORDER));
  assert.deepEqual(sorted(ACTION_IDS), sorted(FACTION_ORDER.map((f) => FACTIONS[f].action.id)));
  assert.deepEqual(sorted(ACTION_IDS), sorted(Object.keys(ACTIONS)));
  assert.deepEqual(sorted(SUPER_IDS), sorted(FACTION_ORDER.map((f) => FACTIONS[f].super.id)));
  assert.deepEqual(sorted(SUPER_IDS), sorted(Object.keys(SUPERS)));
  for (const f of FACTION_ORDER) assert.ok(SFX_NAMES.includes(`horn_${f}`), `${f} has a horn`);
  for (const id of ACTION_IDS) assert.ok(SFX_NAMES.includes(ACTION_SOUND[id]), `the action ${id} has ${ACTION_SOUND[id]}`);
  for (const id of SUPER_IDS) assert.ok(SFX_NAMES.includes(SUPER_SOUND[id]), `the super ${id} has ${SUPER_SOUND[id]}`);
  // Every kind of shot: a sound to let go of it, and a landing decided on a unit and on a building.
  assert.deepEqual(sorted(PROJECTILES), sorted(Object.keys(RULES_PROJECTILES)));
  assert.deepEqual(sorted(Object.keys(LAUNCH_SOUND)), sorted(PROJECTILES), 'a launch for every shot, and no launch for a shot that is not');
  for (const u of units) if (u.projectile) assert.ok(PROJECTILES.includes(u.projectile), `${u.f} ${u.key} throws a ${u.projectile}`);
  for (const b of buildings) if (b.shoots) assert.ok(PROJECTILES.includes(b.shoots.projectile), `${b.f} ${b.kind} throws a ${b.shoots.projectile}`);
  // Every blast: a shot that splashes is a 'rock' unless it says otherwise, a building's splash is a
  // 'cannon', and the special rules name the rest where they set them off.
  const code = simCode();
  const booms = new Set([...namesIn(code, /emit\(game, 'boom', \{[^}]*kind: '([a-z_]+)'/g), ...namesIn(code, /\bboom: [^,}\n]*'([a-z_]+)'/g)]);
  for (const u of units) if (u.traits.splash && u.range > 0) booms.add(u.traits.boom || 'rock');
  for (const b of buildings) if (b.shoots && b.shoots.splash) booms.add('cannon');
  for (const kind of ['quake', 'meteor', 'keg', 'burst', 'cannon', 'rock', 'hex', 'puff', ...WORLD.booms]) assert.ok(booms.has(kind), `the scan finds the ${kind} blast`);
  for (const kind of booms) assert.ok(BOOM_KINDS.includes(kind) && SFX_NAMES.includes(BOOM_SOUND[kind]), `a ${kind} blast has its sound`);
  for (const kind of BOOM_KINDS) assert.ok(booms.has(kind), `the rules make no ${kind} blast`);
  assert.deepEqual(sorted(Object.keys(BOOM_SOUND)), sorted(BOOM_KINDS));
  // Every kind of harm: a blow, every shot, every kind the special rules name, and every kind the
  // land does (src/sim/effects.js names its harm with harmFrom). Each is decided, on a unit and on a
  // building: a sound, or null for quiet on purpose. Not decided, a unit would be quiet by chance,
  // and a building would thud.
  const hits = new Set(['melee', ...PROJECTILES, ...namesIn(code, /\bkind: '([a-z_]+)', via:/g), ...namesIn(code, /\bharmFrom\('([a-z_]+)'/g)]);
  for (const kind of ['quake', 'tangle', 'meteor', 'dragon', 'bees', 'keg', 'burst', 'burn', 'spark', 'arrow', ...WORLD.hits]) assert.ok(hits.has(kind), `the scan finds ${kind} harm`);
  for (const kind of hits) {
    assert.ok(kind === 'melee' || kind in LANDING_SOUND, `${kind} landing on a unit is decided`);
    assert.ok(kind in BUILDING_HIT, `${kind} landing on a building is decided`);
    for (const name of [LANDING_SOUND[kind], BUILDING_HIT[kind]]) if (name) assert.ok(SFX_NAMES.includes(name), `${kind}: ${name}`);
  }
  for (const kind of new Set([...Object.keys(LANDING_SOUND), ...Object.keys(BUILDING_HIT)])) {
    assert.ok(hits.has(kind), `the rules do no ${kind} harm`);
  }
  // Every event the rules send has a sound, or a reason to be quiet (the test near the top).
  const events = namesIn(code, /\bemit\(game, '([a-z_]+)'/g);
  for (const type of ['hit', 'boom', 'death', 'super', 'dodge', 'zap', ...WORLD.events]) assert.ok(events.has(type), `the scan finds the ${type} event`);
  for (const type of events) assert.ok(EVENT_TYPES.includes(type), `the rules send ${type}, so it is in EVENT_TYPES`);
  for (const type of EVENT_TYPES) assert.ok(events.has(type), `the rules send no ${type}`);
  // Big folk: everyone who takes two places in a party, or more, goes home with the big poof. And
  // every big one is somebody.
  const keys = new Set(units.map((u) => u.key));
  for (const u of units) {
    const big = soundsFor({ type: 'death', unit: 1, owner: 0, faction: u.f, unitType: u.key, x: 1, y: 1, by: 1 })[0].name === 'poof_big';
    if (u.pop >= 2) assert.ok(big, `${u.f} ${u.key} (${u.name}) is big`);
  }
  for (const key of BIG_UNITS) assert.ok(keys.has(key), `${key} is a unit`);
  for (const skin of BIG_SKINS) {
    const [f, key] = skin.split('/');
    assert.ok(FACTIONS[f] && FACTIONS[f].units[key], `${skin} is a unit`);
  }
});

// [first, second] for each match of a pattern with two groups, as 'first/second'.
const pairsIn = (code, re) => new Set(code.flatMap((text) => [...text.matchAll(re)].map((m) => `${m[1]}/${m[2]}`)));

test('the world the rules have, the sound has too: every dungeon phase and loot, and every hazard, phase by phase', async () => {
  const { RULES } = await import('../src/sim/config.js');
  const { DUNGEON_PHASES, LOOT_SOUND, HAZARD_SOUND, HAZARD_KINDS } = await import('../src/audio/events.js');
  const sorted = (list) => [...new Set(list)].sort();
  const code = simCode();
  const own = (name) => SFX_NAMES.includes(name) && SFX_RULES[name] && SFX_RULES[name] !== SFX_RULES.default;
  // Dungeons: every phase the rules send, and every kind of loot they give, has its sound, yours or
  // a bot's. A phase with no sound would be a trip nobody hears the end of.
  const phases = namesIn(code, /\bemit\(game, 'dungeon', \{ phase: '([a-z_]+)'/g);
  for (const phase of ['enter', 'snack', 'rise', 'loot', 'fail', 'open']) assert.ok(phases.has(phase), `the scan finds the dungeon's ${phase}`);
  assert.deepEqual(sorted(DUNGEON_PHASES), sorted(phases));
  assert.deepEqual(sorted(Object.keys(LOOT_SOUND)), sorted(Object.keys(RULES.dungeon.loot)));
  const look = lookups({ players: [{ faction: 'mythical', kind: 'human' }, { faction: 'men', kind: 'bot' }] });
  for (const phase of DUNGEON_PHASES) {
    for (const player of phase === 'open' ? [null] : [0, 1]) {
      for (const loot of phase === 'loot' ? Object.keys(RULES.dungeon.loot) : [undefined]) {
        const sounds = soundsFor({ type: 'dungeon', phase, dungeon: 0, player, x: 1, y: 1, unit: 'phoenix', loot, amount: 1, out: 0 }, look);
        assert.ok(sounds.length >= 1, `a dungeon's ${phase} is heard (player ${player}${loot ? `, ${loot}` : ''})`);
        for (const s of sounds) assert.ok(own(s.name), `${phase}: ${s.name} exists, with a rule of its own`);
      }
    }
  }
  for (const loot of Object.keys(RULES.dungeon.loot)) {
    assert.equal(soundsFor({ type: 'dungeon', phase: 'loot', player: 0, loot, x: 1, y: 1 }, look)[0].name, LOOT_SOUND[loot]);
  }
  // Hazards: one for each terrain effect, and every phase the rules send for it is decided: a sound,
  // or an empty list for quiet on purpose. And no phase decided that the rules never send.
  assert.deepEqual(sorted(HAZARD_KINDS), sorted(Object.keys(RULES.effects)));
  const sent = new Set([
    ...pairsIn(code, /\bhazard\(game, '([a-z_]+)', '([a-z_]+)'/g),
    ...pairsIn(code, /\bemit\(game, 'hazard', \{ kind: '([a-z_]+)', phase: '([a-z_]+)'/g),
  ]);
  for (const pair of ['fireballs/warn', 'fireballs/strike', 'fog/start', 'fog/end', 'stampede/end']) assert.ok(sent.has(pair), `the scan finds ${pair}`);
  const decided = new Set(HAZARD_KINDS.flatMap((kind) => Object.keys(HAZARD_SOUND[kind]).map((phase) => `${kind}/${phase}`)));
  assert.deepEqual(sorted(decided), sorted(sent));
  for (const kind of HAZARD_KINDS) {
    assert.ok(Object.values(HAZARD_SOUND[kind]).some((list) => list.length), `${kind} makes a sound at all`);
    for (const list of Object.values(HAZARD_SOUND[kind])) for (const [name] of list) assert.ok(own(name), `${kind}: ${name}`);
  }
  // And played for real, on every map with its effect, by people who do nothing: every hazard is
  // decided, every area the land puts down starts with a sound, every blast has one, and every phase
  // decided above comes up.
  const { createGame } = await import('../src/sim/game.js');
  const { MAPS, MAP_ORDER } = await import('../src/sim/maps.js');
  const seen = new Set();
  for (const id of MAP_ORDER) {
    const map = MAPS[id], E = RULES.effects[map.effect];
    assert.ok(E, `${id} has an effect the sound knows`);
    const g = createGame({ map, seed: 3, players: map.slots.map(() => ({ faction: 'men', kind: 'human' })) });
    const areas = new Set();
    while (g.time < E.first + 25) {
      g.step(0.05);
      const evs = g.takeEvents();
      for (const ev of evs) {
        if (ev.type === 'boom') assert.ok(BOOM_KINDS.includes(ev.kind), `${id}: a ${ev.kind} blast has its sound`);
        if (ev.type !== 'hazard') continue;
        seen.add(`${ev.kind}/${ev.phase}`);
        assert.ok(decided.has(`${ev.kind}/${ev.phase}`), `${id}: ${ev.kind} ${ev.phase} is decided`);
      }
      for (const a of g.areas) {
        if (a.owner !== null || areas.has(a)) continue;
        areas.add(a);
        assert.ok(evs.some((ev) => ev.type === 'hazard' && soundsFor(ev).length), `${id}: a ${a.kind} comes with a sound`);
      }
    }
    assert.ok(g.effect.times >= 1, `${id}'s ${map.effect} came`);
  }
  assert.deepEqual(sorted(seen), sorted(decided));
});

test('every map in the game has a song of its own, picked by its theme, that picks up where it left off', async () => {
  const { MAPS, MAP_ORDER } = await import('../src/sim/maps.js');
  const { picksUp } = await import('../src/audio/audio.js');
  // As main.js picks it: the map's theme, else its id.
  const songs = MAP_ORDER.map((id) => (TRACKS[MAPS[id].theme] ? MAPS[id].theme : id));
  assert.deepEqual([...songs].sort(), [...MAP_SONGS].sort());
  for (const id of songs) {
    assert.ok(TRACKS[id] && TRACKS[id].followsIntensity, `${id} has a battle song`);
    assert.ok(picksUp(id), `${id}'s song picks up where it left off after the cards`);
  }
  assert.equal(new Set(songs.map((id) => TRACKS[id].title)).size, songs.length, 'no two maps share a song');
  assert.equal(TRACKS.castle.title, 'Siege the Day');
  assert.equal(TRACKS.piggy.title, 'Mud About You');
});

test("Call Mom sounds like a whoosh of flame that follows her across the map, and it never drowns the fight", async () => {
  const { createGame, spawnUnit } = await import('../src/sim/game.js');
  const { TINY } = await import('./helpers/tinymap.mjs');
  const g = createGame({ map: TINY, seed: 7, players: TINY.slots.map((s, i) => ({ faction: ['mythical', 'men'][i], kind: 'human' })) });
  for (const p of g.players) g.unlock(p.id, 'all');
  // Three crowds of seven on her way, far from both keeps, standing still and fighting nobody.
  const crowds = [1300, 1000, 700];
  for (const y of crowds) {
    for (let i = 0; i < 7; i++) {
      const u = spawnUnit(g, 1, 'conscript', 658 + i * 14, y, { post: { x: 658 + i * 14, y } });
      u.def = { ...u.def, dmg: 0 };
      u.fights = false;
      u.maxHp = u.hp = 1e7;
    }
  }
  g.takeEvents();
  g.players[0].super.cooldown = 0;
  assert.ok(g.command(0, { type: 'super', x: 700, y: 900 }).ok);
  // Heard frame by frame, as audio.onEvents hears them, through the throttle.
  const look = lookups(g);
  const throttle = new Throttle();
  const seconds = new Map(SFX_NAMES.map((n) => [n, 0.5]));
  const heard = [];
  let scorched = 0, burns = 0;
  for (let f = 0; f < 60 * 5; f++) {
    const now = f / 60;
    for (const ev of g.takeEvents()) {
      const sounds = soundsFor(ev, look);
      if (ev.type === 'hit' && ev.kind === 'dragon') {
        scorched++;
        assert.deepEqual(sounds.map((s) => [s.name, s.where]), [['scorch', 'world']]);
      }
      if (ev.type === 'hit' && ev.kind === 'burn') { burns++; assert.deepEqual(sounds, [], 'a burn ticking is quiet'); }
      if (ev.type === 'super') assert.deepEqual(sounds.map((s) => [s.name, s.where]), [['super_mom', 'ui']]);
      for (const s of sounds) if (throttle.allow(s.name, now)) { throttle.started(s.name, now, seconds.get(s.name)); heard.push([s.name, now]); }
    }
    g.step(1 / 60);
  }
  assert.equal(scorched, 21, 'she scorched all three crowds');
  assert.ok(burns > 0, 'and they burned a while');
  // One whoosh for each crowd she goes over, not one for each unit, and each later than the last.
  const whooshes = heard.filter(([name]) => name === 'scorch').map(([, at]) => at);
  assert.equal(whooshes.length, crowds.length, `whooshes at ${whooshes.map((t) => t.toFixed(2))}`);
  for (let i = 1; i < whooshes.length; i++) assert.ok(whooshes[i] - whooshes[i - 1] > 0.4, 'they follow her across');
  // A building she goes over says so too.
  assert.equal(soundsFor({ type: 'hit', kind: 'dragon', target: 9, building: true, x: 1, y: 1, dmg: 140 })[0].name, 'scorch');
  // Soft: news, so it gets through a busy fight, but well under a sword landing, and under the
  // flame an Ember or a Phoenix throws. And no longer than half a second.
  assert.equal(SFX_RULES.scorch.level, 1);
  assert.ok(SFX_RULES.scorch.gap >= 0.2 && SFX_RULES.scorch.max === 1);
  const scorch = pretendAudio().play('scorch');
  assert.deepEqual(scorch.problems, []);
  assert.ok(scorch.loudness < pretendAudio().play('thwack').loudness, `a scorch (${scorch.loudness.toFixed(2)}) is softer than a thwack`);
  assert.ok(scorch.loudness < pretendAudio().play('fwoosh').loudness, 'and than a fwoosh');
  assert.ok(scorch.seconds > 0.2 && scorch.seconds <= 0.5, `it is short: ${scorch.seconds} s`);
});

test('a Phoenix that comes back says so, the once, and nobody else who turns up does', async () => {
  const { createGame, spawnUnit, kill } = await import('../src/sim/game.js');
  const { TINY } = await import('./helpers/tinymap.mjs');
  const g = createGame({ map: TINY, seed: 7, players: TINY.slots.map((s, i) => ({ faction: ['mythical', 'men'][i], kind: 'human' })) });
  for (const p of g.players) g.unlock(p.id, 'all');
  g.takeEvents();
  const look = lookups(g);
  const heard = () => g.takeEvents().flatMap((ev) => soundsFor(ev, look).map((s) => `${ev.type}:${s.name}`));
  // Just as the rules send it: beaten, it goes home, and comes straight back in the same step.
  const bird = spawnUnit(g, 0, 'phoenix', 700, 1200, { post: { x: 700, y: 1200 } });
  const gnome = spawnUnit(g, 0, 'conscript', 760, 1200, { post: { x: 760, y: 1200 } });
  assert.deepEqual(heard(), [], 'turning up is quiet');
  kill(g, bird, 1);
  assert.deepEqual(heard(), ['death:poof', 'spawn:reborn']);
  // The second time, it stays home.
  const again = g.units.find((u) => u.type === 'phoenix' && !u.dead);
  assert.ok(again && again.reborn);
  kill(g, again, 1);
  assert.deepEqual(heard(), ['death:poof']);
  // A Phoenix that leaves unbeaten does not come back, and anybody else beaten stays home too.
  const other = spawnUnit(g, 0, 'phoenix', 700, 1300, { post: { x: 700, y: 1300 } });
  g.takeEvents();
  kill(g, other, null, true);
  assert.deepEqual(heard(), ['death:poof_home']);
  kill(g, gnome, 1);
  assert.deepEqual(heard(), ['death:poof']);
  // With no game to ask, nobody came back.
  assert.deepEqual(soundsFor({ type: 'spawn', unit: 1, owner: 0, x: 1, y: 1 }), []);
  // Heard where somebody is looking. News, but a short piece of it.
  const rise = soundsFor({ type: 'spawn', unit: again.id, owner: 0, x: 1, y: 1 }, lookups({ players: g.players, unitById: () => again }))[0];
  assert.deepEqual([rise.name, rise.where], ['reborn', 'world']);
  assert.equal(SFX_RULES.reborn.level, 1);
  const got = pretendAudio().play('reborn');
  assert.deepEqual(got.problems, []);
  assert.ok(got.seconds > 0.4 && got.seconds < 1.2, `reborn rings for ${got.seconds} s`);
});
