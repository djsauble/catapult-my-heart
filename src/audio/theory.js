// Music theory with no sound in it: notes, keys, chords, melodies, lyrics, and vowels.
// Nothing here touches Web Audio, so the tests can check the songs in Node, with no ears.

export const NOTE_PC = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6,
  G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],   // natural minor: the eurodance kind
};

export const pc = (n) => ((n % 12) + 12) % 12;

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 'A4' is 69. 'C4' is middle C, 60.
export function noteToMidi(name) {
  const m = /^([A-G](?:#|b)?)(-?\d)$/.exec(name);
  if (!m || NOTE_PC[m[1]] === undefined) throw new Error(`Not a note: ${name}`);
  return 12 * (Number(m[2]) + 1) + NOTE_PC[m[1]];
}

// The lowest MIDI note at or above lo with this pitch class.
export function placeAbove(pitchClass, lo) {
  return lo + pc(pitchClass - lo);
}

// ---------------------------------------------------------------------------------------------
// Chords, written as Roman numerals in the song's key.
//
//   'I' 'V' 'vi' 'IV'     upper case is major, lower case is minor
//   'bVII' '#iv'          a flat or sharp in front moves the root off the scale
//   'vii°' 'Vaug'         diminished, augmented
//   'V7' 'ii7' 'Imaj7'    sevenths: dominant on a major numeral, minor on a minor one
//   'Vsus4' 'Isus2' 'Iadd9' 'IV6'
//   'V/7'                 a slash chord: V with the 7th of the scale in the bass

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const CHORD_RE = /^([b#]?)(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(°|dim|aug|\+)?(maj7|m7|7|sus4|sus2|add9|6)?(?:\/([b#]?)([1-7]))?$/;
const accidental = (a) => (a === 'b' ? -1 : a === '#' ? 1 : 0);

export function parseChord(symbol, mode = 'major') {
  const m = CHORD_RE.exec(symbol);
  if (!m) throw new Error(`Not a chord: ${symbol}`);
  const [, acc, numeral, quality, ext, bassAcc, bassDeg] = m;
  const scale = SCALES[mode];
  const degree = NUMERALS.indexOf(numeral.toUpperCase()) + 1;
  const root = scale[degree - 1] + accidental(acc);
  const upper = numeral === numeral.toUpperCase();
  let intervals;
  if (quality === '°' || quality === 'dim') intervals = [0, 3, 6];
  else if (quality === 'aug' || quality === '+') intervals = [0, 4, 8];
  else intervals = upper ? [0, 4, 7] : [0, 3, 7];
  if (ext === '7') intervals.push(10);
  else if (ext === 'm7') { intervals[1] = 3; intervals.push(10); }
  else if (ext === 'maj7') intervals.push(11);
  else if (ext === 'sus4') intervals[1] = 5;
  else if (ext === 'sus2') intervals[1] = 2;
  else if (ext === 'add9') intervals.push(14);
  else if (ext === '6') intervals.push(9);
  const bass = bassDeg ? scale[Number(bassDeg) - 1] + accidental(bassAcc) : root;
  return { symbol, degree, root, intervals, bass };
}

// The pitch classes a chord holds, in a key whose tonic is tonicPc.
export function chordPcs(chord, tonicPc) {
  return chord.intervals.map((i) => pc(tonicPc + chord.root + i));
}

// ---------------------------------------------------------------------------------------------
// Melodies, written as scale degrees so a key change moves them for free.
//
// One token is one note or one rest:  [+][!][b|#]DEGREE[' or ,][:LENGTH]
//   DEGREE   1 to 7 in the song's scale, counted up from the tonic.
//   ' and ,  up an octave, down an octave. They stack: 1'' is two octaves up.
//   LENGTH   in sixteenth notes. It carries on to the next tokens until it changes.
//   r        a rest.
//   !        a wrong note, on purpose. Tests let these off the key.
//   +        the singer holds the last syllable over this note too (a melisma).

const NOTE_RE = /^(\+)?(!)?([b#]?)([1-7]|r)([',]*)(?::(\d+))?$/;

export function parseNotes(text, firstLength = 4) {
  const out = [];
  let len = firstLength;
  for (const tok of text.trim().split(/\s+/)) {
    const m = NOTE_RE.exec(tok);
    if (!m) throw new Error(`Not a note: "${tok}" in "${text}"`);
    if (m[6]) len = Number(m[6]);
    if (!(len > 0)) throw new Error(`A note needs a length: "${tok}"`);
    if (m[4] === 'r') { out.push({ rest: true, len }); continue; }
    let oct = 0;
    for (const c of m[5]) oct += c === "'" ? 1 : -1;
    out.push({ degree: Number(m[4]), acc: accidental(m[3]), oct, len, wrong: !!m[2], slur: !!m[1] });
  }
  return out;
}

// Semitones above the tonic for a parsed note.
export function degreeSemis(note, mode = 'major') {
  return SCALES[mode][note.degree - 1] + note.acc + 12 * note.oct;
}

export const notesLength = (notes) => notes.reduce((sum, n) => sum + n.len, 0);

// ---------------------------------------------------------------------------------------------
// Voice leading: pick the shape of a chord that sits closest to the last one, so the pad glides
// from chord to chord like a choir, and not like a lift falling down a shaft.

export function voicings(pcs, lo, hi) {
  const out = [];
  for (let r = 0; r < pcs.length; r++) {
    const order = [...pcs.slice(r), ...pcs.slice(0, r)];
    for (let first = placeAbove(order[0], lo); first <= hi; first += 12) {
      const notes = [first];
      for (let i = 1; i < order.length; i++) notes.push(placeAbove(order[i], notes[i - 1] + 1));
      if (notes[notes.length - 1] <= hi) out.push(notes);
    }
  }
  return out;
}

export function voiceLead(prev, pcs, lo = 52, hi = 74) {
  const cands = voicings(pcs, lo, hi);
  if (!cands.length) throw new Error(`No room for that chord between ${lo} and ${hi}`);
  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  let best = null, bestCost = Infinity;
  for (const v of cands) {
    let cost;
    if (!prev || !prev.length) cost = Math.abs(mean(v) - (lo + hi) / 2);
    else {
      cost = 0;
      for (const n of v) cost += Math.min(...prev.map((p) => Math.abs(n - p)));
      cost += Math.abs(mean(v) - mean(prev)) * 0.5;
    }
    if (cost < bestCost) { bestCost = cost; best = v; }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Lyrics. A line marks its syllables with | inside words, and spaces between words.
// 'Ca|ta|pult my heart' shows as 'Catapult my heart' and is sung as five syllables.

export function splitLyric(line) {
  const syllables = [];
  let text = '';
  const words = line.trim().split(/\s+/);
  words.forEach((word, wi) => {
    if (wi > 0) text += ' ';
    for (const part of word.split('|')) {
      const at = text.length;
      text += part;
      syllables.push({ text: part, at, end: text.length });
    }
  });
  return { text, syllables };
}

// The singer's vowels, as three formant frequencies in Hz (F1, F2, F3).
export const VOWELS = {
  a: [780, 1180, 2800],    // "ah", as in heart
  ae: [680, 1700, 2450],   // "a", as in hand
  e: [540, 1850, 2550],    // "eh", as in yeah
  i: [310, 2250, 3000],    // "ee", as in keep
  o: [520, 880, 2500],     // "oh", as in snow
  u: [330, 820, 2350],     // "oo", as in you
  uh: [620, 1200, 2550],   // "uh", as in up
  er: [480, 1350, 1750],   // "er", as in her
};

// Words that do not sound like they are spelled. English is like that.
const SAID_AS = {
  i: ['a', 'i'], "i'm": ['a', 'i'], "i'll": ['a', 'i'], "i've": ['a', 'i'], "i'd": ['a', 'i'],
  you: ['u'], "you're": ['o'], your: ['o'], to: ['u'], do: ['u'], who: ['u'], two: ['u'], too: ['u'],
  the: ['uh'], a: ['uh'], of: ['uh'], love: ['uh'], done: ['uh'], some: ['uh'], come: ['uh'],
  one: ['uh'], was: ['uh'], what: ['uh'], from: ['uh'], won: ['uh'],
  could: ['u'], would: ['u'], should: ['u'], put: ['u'], full: ['u'], pult: ['uh'],
  says: ['e'], said: ['e'], have: ['ae'], give: ['i'], gone: ['o'], are: ['a'],
  there: ['e'], where: ['e'], their: ['e'], were: ['er'], heart: ['a'], hearts: ['a'],
  ooh: ['u'], oh: ['o'], ah: ['a'], aah: ['a'], yeah: ['i', 'e', 'a'], whoa: ['u', 'o'],
  bay: ['e', 'i'], bee: ['i'], moo: ['u'], na: ['a'], ba: ['a'], da: ['a'], la: ['a'],
  hey: ['e', 'i'], they: ['e', 'i'], o: ['o'], eye: ['a', 'i'], hm: ['uh'], hem: ['e'],
  ve: ['e'], ry: ['i'], dy: ['i'], ty: ['i'], ny: ['i'], ly: ['i'], sy: ['i'], gy: ['i'], ky: ['i'],
  lo: ['o'], no: ['o'], go: ['o'], so: ['o'], ue: ['u'], kay: ['e', 'i'], ca: ['ae'], cles: ['uh'],
  ble: ['uh'], tle: ['uh'], ple: ['uh'], dle: ['uh'], bles: ['uh'], tles: ['uh'],
};
const LONG_Y = new Set(['my', 'by', 'why', 'sky', 'fly', 'try', 'cry', 'dry', 'shy', 'spy', 'bye', 'hi', 'high']);
const OW_AS_OH = /^(sn|l|sh|kn|gl|bl|thr|gr|fl|sl|cr|m)ow/;   // snow and low, but not now or cow

export function cleanSyllable(syl) {
  return syl.toLowerCase().replace(/[^a-z']/g, '').replace(/^'+|'+$/g, '');
}

// The vowel or vowels a syllable is sung on, in order. "bay" glides from e to i.
export function vowelsOf(syl) {
  const s = cleanSyllable(syl);
  if (!s) return ['uh'];
  if (SAID_AS[s]) return SAID_AS[s];
  if (LONG_Y.has(s)) return ['a', 'i'];
  const rules = [
    [/eart/, ['a']], [/igh/, ['a', 'i']], [/eye/, ['a', 'i']], [/ear/, ['i', 'er']],
    [/ee|ea|ie|ei/, ['i']], [/oo/, ['u']],
    [/ow/, OW_AS_OH.test(s) ? ['o'] : ['a', 'u']], [/ou/, ['a', 'u']],
    [/oy|oi/, ['o', 'i']], [/ay|ai|ey/, ['e', 'i']],
    [/ar/, ['a']], [/er|ir|ur/, ['er']], [/or/, ['o']], [/oa|oe/, ['o']],
    [/a[^aeiou]e$/, ['e', 'i']], [/i[^aeiou]e$/, ['a', 'i']], [/o[^aeiou]e$/, ['o']], [/u[^aeiou]e$/, ['u']],
    [/a/, ['ae']], [/e/, ['e']], [/i/, ['i']], [/o/, ['o']], [/u/, ['uh']], [/y/, ['i']],
  ];
  for (const [re, v] of rules) if (re.test(s)) return v;
  return ['uh'];
}

// How a syllable starts, so the singer can hiss, click, or hum into the vowel.
//   's' a bright hiss, 'sh' a dark hiss, 'h' a breath, 't' a click, 'd' a soft thump,
//   'm' a hum, 'l' a glide, or null for a bare vowel.
export function onsetOf(syl) {
  const s = cleanSyllable(syl);
  if (/^(sh|ch|j)/.test(s)) return 'sh';
  if (/^(s|z|c[ei])/.test(s)) return 's';
  if (/^(h|f|th|wh)/.test(s)) return 'h';
  if (/^(p|t|k|c|q)/.test(s)) return 't';
  if (/^(b|d|g)/.test(s)) return 'd';
  if (/^(m|n)/.test(s)) return 'm';
  if (/^(l|r|w|y|v)/.test(s)) return 'l';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Intensity: how hot the fight is, from 0 to 1, decides which layers of the band play.
// At 0 it is drums, bass, and pad. At 1 it is everyone, including the cowbell.
// The singer is in by 0.3, which is where a calm fight sits (src/main.js), because the words are
// the jokes. The heat brings in the lead, the bells, the orchestra hits, and the cowbell.

export const LAYERS = ['drums', 'bass', 'pad', 'clap', 'lead', 'bells', 'orch', 'vocal', 'cowbell'];
export const LAYER_RAMPS = {
  drums: null, bass: null, pad: null,      // always on
  clap: [0.08, 0.3],
  vocal: [0.1, 0.3],
  lead: [0.22, 0.45],
  bells: [0.3, 0.5],
  orch: [0.35, 0.55],
  cowbell: [0.72, 0.92],                    // nobody asked for it, and it comes last
};

export function smoothstep(lo, hi, x) {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

export function layerGains(intensity) {
  const x = Math.min(1, Math.max(0, Number(intensity) || 0));
  const out = {};
  for (const name of LAYERS) out[name] = LAYER_RAMPS[name] ? smoothstep(...LAYER_RAMPS[name], x) : 1;
  return out;
}

// ---------------------------------------------------------------------------------------------
// Seeded chance, so a render is the same every time.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
