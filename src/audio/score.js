// Turns a song (plain data from songs.js) into a score: a list of notes for every sixteenth-note
// step, the lyric lines and when they are sung, and where the key changes. No sound in here, so the
// tests can read a score in Node, and audio.js only has to play what is written down.

import {
  NOTE_PC, SCALES, pc, placeAbove, parseChord, chordPcs, parseNotes, degreeSemis, notesLength,
  voiceLead, splitLyric, vowelsOf, onsetOf, mulberry32, hashString,
} from './theory.js';
import { DRUMS, BASS, PADS } from './songs.js';

// Which layer each drum belongs to. Layers come and go with the intensity (theory.js).
export const DRUM_LAYER = {
  kick: 'drums', snare: 'drums', rim: 'drums', hat: 'drums', shaker: 'drums', tom: 'drums', crash: 'drums',
  clap: 'clap', cowbell: 'cowbell', bells: 'bells', orch: 'orch',
};
// When the drums drop out for a bar, these stop. The cowbell and the sleigh bells do not.
const DROPS = new Set(['kick', 'snare', 'rim', 'hat', 'shaker', 'tom', 'crash', 'clap', 'orch']);
const HIT = { X: 1, x: 0.78, o: 0.45, O: 0.8, 1: 0.85, 2: 0.85, 3: 0.85 };

export const RANGES = {
  vocalTonic: 52,          // the singer's tonic sits from E3 up to D#4, unless the song moves it
  bass: [33, 45],          // the bass root sits from A1 up to G#2
  pad: [52, 74],           // the pad's chords sit from E3 up to D5
  orch: 48,                // orchestra hits are built up from C3
};

const sectionOf = (track, entry) => (typeof entry === 'string' ? { s: entry, shift: 0 } : { shift: 0, ...entry });
const patternOf = (spec) => (spec == null ? null : typeof spec === 'string' ? { pattern: spec } : spec);

export function compileSong(track) {
  const id = track.id;
  const fail = (msg) => { throw new Error(`${id}: ${msg}`); };
  const mode = track.mode || 'major';
  const scale = SCALES[mode];
  if (!scale) fail(`unknown mode ${mode}`);
  const homePc = NOTE_PC[track.key];
  if (homePc === undefined) fail(`unknown key ${track.key}`);
  const rand = mulberry32(hashString(id));
  const jitter = (amount) => 1 + (rand() - 0.5) * 2 * amount;
  const baseTonic = placeAbove(homePc, RANGES.vocalTonic);
  const vocalTonic = baseTonic + 12 * (track.vocalOctave || 0);
  const leadTonic = baseTonic + 12 + 12 * (track.leadOctave || 0);
  const stepDur = 60 / track.bpm / 4;
  const patch = { lead: 'saw', pad: 'saw', bass: 'rubber', ...(track.patch || {}) };

  // 1. Lay out the bars, and the chord at every point in them.
  const bars = [];
  const instances = [];
  let step = 0;
  let loopStep = 0;
  track.form.forEach((entry, formIndex) => {
    const { s: name, shift } = sectionOf(track, entry);
    const sec = track.sections[name];
    if (!sec) fail(`the form names a section "${name}" that does not exist`);
    if (formIndex === (track.loop || 0)) loopStep = step;
    const barSteps = sec.steps || 16;
    const inst = { name, sec, shift, formIndex, firstBar: bars.length, start: step, barSteps };
    for (let b = 0; b < sec.bars; b++) {
      const symbols = sec.chords[b % sec.chords.length].trim().split(/\s+/);
      if (barSteps % symbols.length) fail(`${name} bar ${b}: ${symbols.length} chords do not split ${barSteps} steps`);
      const span = barSteps / symbols.length;
      const chords = symbols.map((sym, i) => ({ at: i * span, ...parseChord(sym, mode) }));
      bars.push({ index: bars.length, start: step, steps: barSteps, section: name, formIndex, sectionBar: b, shift, tonicPc: pc(homePc + shift), chords });
      step += barSteps;
    }
    inst.end = step;
    instances.push(inst);
  });
  const totalSteps = step;
  if (loopStep >= totalSteps) fail('the loop starts after the end');
  const barOf = new Int32Array(totalSteps);
  for (const bar of bars) barOf.fill(bar.index, bar.start, bar.start + bar.steps);
  const wrap = (s) => (s < totalSteps ? s : loopStep + ((s - loopStep) % (totalSteps - loopStep)));
  const chordAt = (s) => {
    const bar = bars[barOf[wrap(s)]];
    const at = wrap(s) - bar.start;
    let chord = bar.chords[0];
    for (const c of bar.chords) if (at >= c.at) chord = c;
    return { bar, chord };
  };
  const isChordChange = (s) => {
    const bar = bars[barOf[s]];
    return bar.chords.some((c) => c.at === s - bar.start);
  };
  const inScale = (midi, tonicPc) => scale.includes(pc(midi - tonicPc));

  const events = Array.from({ length: totalSteps }, () => []);
  const add = (s, ev) => {
    if (s < 0 || s >= totalSteps) fail(`a ${ev.part} note falls outside the song, at step ${s}`);
    events[s].push(ev);
  };

  // A chord for the orchestra hit: root, fifth, octave, and a tenth on top. Very 1989.
  const orchNotes = (chord, tonicPc) => {
    const root = placeAbove(pc(tonicPc + chord.root), RANGES.orch);
    return [root, root + chord.intervals[2], root + 12, root + 12 + chord.intervals[1]];
  };

  // 2. Drums.
  for (const inst of instances) {
    const { sec } = inst;
    for (let b = 0; b < sec.bars; b++) {
      const bar = bars[inst.firstBar + b];
      const filling = !!sec.fill && ((b + 1) % 8 === 0 || b === sec.bars - 1);
      const name = filling ? sec.fill : sec.drums;
      if (!name) continue;
      const pat = DRUMS[name];
      if (!pat) fail(`no drum pattern "${name}"`);
      const dropped = (sec.drop || []).includes(b);
      for (const [lane, text] of Object.entries(pat)) {
        if (!DRUM_LAYER[lane]) fail(`drum pattern "${name}" has an unknown drum "${lane}"`);
        if (text.length % bar.steps) fail(`drum pattern "${name}" ${lane} is ${text.length} steps, not a whole number of ${bar.steps}-step bars`);
        if (dropped && DROPS.has(lane)) continue;
        const patBars = text.length / bar.steps;
        const pb = filling ? 0 : b % patBars;
        for (let i = 0; i < bar.steps; i++) {
          const ch = text[pb * bar.steps + i];
          if (ch === '.') continue;
          if (HIT[ch] === undefined) fail(`drum pattern "${name}" ${lane} has a "${ch}"`);
          const s = bar.start + i;
          const ev = { part: lane, layer: DRUM_LAYER[lane], vel: HIT[ch] * jitter(0.06) };
          if (lane === 'hat' && ch === 'O') ev.part = 'ohat';
          if (lane === 'tom') ev.tom = Number(ch) || 2;
          if (lane === 'orch') ev.notes = orchNotes(chordAt(s).chord, bar.tonicPc);
          add(s, ev);
        }
      }
      // A crash at the top of a section, and when the drums come back from a drop.
      const afterDrop = b > 0 && (sec.drop || []).includes(b - 1);
      if (!dropped && sec.crash !== false && (b === 0 || afterDrop) && !pat.crash) {
        add(bar.start, { part: 'crash', layer: 'drums', vel: 0.8 * jitter(0.05) });
      }
    }
  }

  // 3. Bass, following the chords.
  const bassNote = (token, chord, tonicPc, s) => {
    const root = placeAbove(pc(tonicPc + chord.root), RANGES.bass[0]);
    const slash = placeAbove(pc(tonicPc + chord.bass), RANGES.bass[0]);
    if (token === '1') return { midi: slash };
    if (token === '8') return { midi: slash + 12 };
    if (token === '3') return { midi: root + chord.intervals[1] };
    if (token === '5') return { midi: root + chord.intervals[2] };
    if (token === '7') return { midi: root + (chord.intervals[3] ?? 10) };
    if (token === 'a') {
      // A step below wherever the bass goes next, so it walks in. Look past this note's own holds.
      let n = s + 1;
      while (n < s + 64 && !isChordChange(wrap(n))) n++;
      const next = chordAt(n);
      const target = placeAbove(pc(next.bar.tonicPc + next.chord.bass), RANGES.bass[0]);
      for (const d of [1, 2]) if (inScale(target - d, tonicPc)) return { midi: target - d, approach: true };
      return { midi: target - 1, approach: true };
    }
    fail(`a bass pattern has a "${token}"`);
  };
  for (const inst of instances) {
    const { sec } = inst;
    if (!sec.bass) continue;
    const text = BASS[sec.bass];
    if (!text) fail(`no bass pattern "${sec.bass}"`);
    const bassPatch = (sec.patch && sec.patch.bass) || patch.bass;
    for (let b = 0; b < sec.bars; b++) {
      const bar = bars[inst.firstBar + b];
      if (text.length % bar.steps) fail(`bass pattern "${sec.bass}" does not fit a ${bar.steps}-step bar`);
      const pb = b % (text.length / bar.steps);
      let holding = null;
      let lastToken = null;
      for (let i = 0; i < bar.steps; i++) {
        const ch = text[pb * bar.steps + i];
        const s = bar.start + i;
        if (ch === '.') { holding = null; continue; }
        if (ch === '-' && holding && !(i > 0 && isChordChange(s))) { holding.dur++; continue; }
        if (ch === '-' && !holding) continue;
        const token = ch === '-' ? (lastToken === 'a' ? '1' : lastToken) : ch;
        const { chord } = chordAt(s);
        const note = bassNote(token, chord, bar.tonicPc, s);
        const vel = (i === 0 ? 0.95 : i % 4 === 0 ? 0.82 : 0.72) * jitter(0.05);
        holding = { part: 'bass', layer: 'bass', patch: bassPatch, dur: 1, vel, ...note };
        lastToken = token;
        add(s, holding);
      }
    }
  }

  // 4. The pad: chords that move as little as they can, and arpeggios.
  let voicing = null;
  for (const inst of instances) {
    const spec = patternOf(inst.sec.pad);
    if (!spec) continue;
    const text = PADS[spec.pattern];
    if (!text) fail(`no pad pattern "${spec.pattern}"`);
    const padPatch = spec.patch || patch.pad;
    for (let b = 0; b < inst.sec.bars; b++) {
      const bar = bars[inst.firstBar + b];
      if (text.length % bar.steps) fail(`pad pattern "${spec.pattern}" does not fit a ${bar.steps}-step bar`);
      const pb = b % (text.length / bar.steps);
      let holding = null;
      let arp = null;
      let arpChord = null;
      for (let i = 0; i < bar.steps; i++) {
        const ch = text[pb * bar.steps + i];
        const s = bar.start + i;
        const { chord } = chordAt(s);
        const change = i > 0 && isChordChange(s);
        if (ch === '.') { holding = null; continue; }
        if (ch === '-') {
          if (!holding) continue;
          if (!change) { holding.dur++; continue; }
          if (holding.arp) { holding = null; continue; }
        }
        if (ch === 'a') {
          if (arpChord !== chord) {
            voicing = voiceLead(voicing, chordPcs(chord, bar.tonicPc), ...RANGES.pad);
            arp = [...voicing, ...voicing.slice(1, -1).reverse()];
            arpChord = chord;
            arp.i = 0;
          }
          holding = { part: 'pad', layer: 'pad', patch: padPatch, notes: [arp[arp.i++ % arp.length]], arp: true, dur: 1, vel: 0.7 * jitter(0.08) };
          add(s, holding);
          continue;
        }
        if (ch === 'x' || ch === '-') {
          voicing = voiceLead(voicing, chordPcs(chord, bar.tonicPc), ...RANGES.pad);
          holding = { part: 'pad', layer: 'pad', patch: padPatch, notes: voicing, dur: 1, vel: (i === 0 ? 0.85 : 0.7) * jitter(0.05) };
          add(s, holding);
          continue;
        }
        fail(`pad pattern "${spec.pattern}" has a "${ch}"`);
      }
    }
  }

  // 5. The singer, and the lyric lines that go with each phrase.
  const lyrics = [];
  const placeStep = (inst, barPos) => {
    const b = Math.floor(barPos);
    if (b < 0 || b >= inst.sec.bars) fail(`${inst.name} has a phrase at bar ${barPos}, past its end`);
    const bar = bars[inst.firstBar + b];
    return bar.start + Math.round((barPos - b) * bar.steps);
  };
  const phraseOf = (name) => {
    const p = track.phrases[name];
    if (!p) fail(`no phrase "${name}"`);
    return typeof p === 'string' ? { notes: p } : p;
  };
  const vocalNotes = new Map();   // instance -> its vocal events, for the lead to double
  for (const inst of instances) {
    const list = [];
    vocalNotes.set(inst, list);
    for (const [barPos, name] of inst.sec.vocal || []) {
      const phrase = phraseOf(name);
      if (!phrase.line) fail(`phrase "${name}" is sung, so it needs a line`);
      const notes = parseNotes(phrase.notes);
      const { text, syllables } = splitLyric(phrase.line);
      const sung = notes.filter((n) => !n.rest && !n.slur).length;
      if (sung !== syllables.length) fail(`phrase "${name}" has ${sung} notes for ${syllables.length} syllables`);
      let s = placeStep(inst, barPos) - (phrase.pickup || 0);
      if (s + notesLength(notes) > inst.end) fail(`phrase "${name}" runs past the end of ${inst.name}`);
      let syl = -1;
      let prev = null;
      const span = { start: -1, lastEnd: 0, line: text, syllables: [], phrase: name, spoken: !!phrase.spoken };
      for (const n of notes) {
        if (n.rest) { s += n.len; prev = null; continue; }
        if (!n.slur) syl++;
        const word = syllables[Math.max(0, syl)];
        const { bar } = chordAt(s);
        const midi = vocalTonic + inst.shift + degreeSemis(n, mode);
        const ev = {
          part: 'vocal', layer: 'vocal', midi, dur: n.len, wrong: n.wrong, spoken: !!phrase.spoken,
          tonicPc: pc(homePc + inst.shift),
          vowels: n.slur && prev ? [prev.vowels[prev.vowels.length - 1]] : vowelsOf(word.text),
          onset: n.slur ? null : onsetOf(word.text),
          from: prev && prev.end === s ? prev.midi : null,
          slur: n.slur, syllable: n.slur ? null : word.text,
          vel: ((s - bar.start) % 8 === 0 ? 0.95 : 0.85) * jitter(0.05),
        };
        // The singer lands a touch flat now and then. Mostly on the long notes, where it shows.
        if (!ev.spoken) {
          const r = rand();
          if (n.len >= 6 && r < 0.4) ev.flat = 18 + Math.round(rand() * 17);
          else if (r < 0.1) ev.flat = 10 + Math.round(rand() * 10);
        }
        add(s, ev);
        list.push({ s, ev });
        if (span.start < 0) span.start = s;
        if (!n.slur) span.syllables.push({ step: s, at: word.at, end: word.end });
        span.lastEnd = s + n.len;
        prev = { midi, end: s + n.len, vowels: ev.vowels };
        s += n.len;
      }
      lyrics.push(span);
    }
  }
  lyrics.sort((a, b) => a.start - b.start);
  lyrics.forEach((span, i) => {
    const next = lyrics[i + 1];
    if (next && next.start < span.lastEnd) fail(`phrase "${next.phrase}" starts before "${span.phrase}" ends`);
    // Keep the line up a beat after its last note, unless the next line needs the room.
    span.end = Math.min(span.lastEnd + 4, next ? next.start : totalSteps);
  });

  // 6. The lead: its own phrases, or a double of the singer an octave up.
  for (const inst of instances) {
    const leadPatch = (inst.sec.patch && inst.sec.patch.lead) || patch.lead;
    for (const entry of inst.sec.lead || []) {
      if (entry === 'vocal') {
        for (const { s, ev } of vocalNotes.get(inst)) {
          if (ev.spoken) continue;
          add(s, { part: 'lead', layer: 'lead', patch: leadPatch, midi: ev.midi + 12, dur: ev.dur, vel: 0.8, double: true, wrong: ev.wrong, tonicPc: ev.tonicPc });
        }
        continue;
      }
      const [barPos, name] = entry;
      const phrase = phraseOf(name);
      const notes = parseNotes(phrase.notes);
      let s = placeStep(inst, barPos) - (phrase.pickup || 0);
      if (s + notesLength(notes) > inst.end) fail(`lead phrase "${name}" runs past the end of ${inst.name}`);
      for (const n of notes) {
        if (!n.rest) {
          const { bar } = chordAt(s);
          const strong = (s - bar.start) % 4 === 0;
          add(s, {
            part: 'lead', layer: 'lead', patch: leadPatch, midi: leadTonic + inst.shift + degreeSemis(n, mode),
            dur: n.len, vel: (strong ? 0.9 : 0.78) * jitter(0.05), wrong: n.wrong, tonicPc: pc(homePc + inst.shift),
          });
        }
        s += n.len;
      }
    }
  }

  // 6b. A featured part plays whatever the heat. A cowbell solo is no solo without the cowbell.
  // `feature` names a layer (or a list of them), on the song or on one section.
  for (const inst of instances) {
    const featured = [].concat(track.feature || [], inst.sec.feature || []);
    if (!featured.length) continue;
    for (let s = inst.start; s < inst.end; s++) for (const ev of events[s]) if (featured.includes(ev.layer)) ev.feature = true;
  }

  // 7. Where the key changes.
  const keyChanges = [];
  for (let i = 1; i < bars.length; i++) {
    if (bars[i].shift !== bars[i - 1].shift) keyChanges.push({ bar: i, step: bars[i].start, section: bars[i].section, from: bars[i - 1].shift, to: bars[i].shift });
  }

  return {
    id, track, mode, scale, homePc, vocalTonic, leadTonic, stepDur, swing: track.swing || 0,
    totalSteps, loopStep, length: totalSteps * stepDur, loopLength: (totalSteps - loopStep) * stepDur,
    bars, barOf, events, lyrics, keyChanges, chordAt, wrap,
  };
}

// The step in the score for a step counted from the start of play. After the end, it loops.
export function songStep(score, abs) {
  return score.wrap(Math.max(0, Math.floor(abs)));
}

// The lyric being sung at a step of the score: the line, how many characters of it are sung so
// far (for karaoke), and the line after it.
export function lyricAt(score, step) {
  const s = songStep(score, step);
  let line = '', lit = 0, next = '';
  for (let i = 0; i < score.lyrics.length; i++) {
    const span = score.lyrics[i];
    if (span.start > s) { next = span.line; break; }
    if (s < span.end) {
      line = span.line;
      for (const syl of span.syllables) if (syl.step <= s) lit = syl.end;
      const after = score.lyrics[i + 1] || score.lyrics.find((l) => l.start >= score.loopStep);
      next = after ? after.line : '';
      break;
    }
  }
  if (!line && !next) {
    const first = score.lyrics.find((l) => l.start >= score.loopStep);
    next = first ? first.line : '';
  }
  return { line, lit, next };
}

const cache = new Map();
export function scoreFor(track) {
  if (!cache.has(track)) cache.set(track, compileSong(track));
  return cache.get(track);
}
