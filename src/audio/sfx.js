// Sound effects, each a tiny recipe of tones and noise. A recipe is
//   (engine, out, time, { rate }) => seconds
// where rate nudges the pitch so a hundred arrows do not all sound like one arrow, and seconds
// is how long it rings, for the voice count. Nothing runs when this file loads, so Node can list
// the names.

import { singer, filterNode, gainNode } from './instruments.js';
import { midiToFreq } from './theory.js';

const EPS = 0.0001;

// A tone that slides from f to `to` and dies away.
function tone(e, out, t, { type = 'sine', f, to, dur, a = 0.004, vol = 0.4, curve = 'exp', detune = 0, filter }) {
  const { ctx } = e;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to) {
    if (curve === 'lin') o.frequency.linearRampToValueAtTime(to, t + dur);
    else o.frequency.exponentialRampToValueAtTime(to, t + dur);
  }
  if (detune) o.detune.setValueAtTime(detune, t);
  const g = ctx.createGain();
  g.gain.setValueAtTime(EPS, t);
  g.gain.linearRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(EPS, t + dur);
  let node = o;
  if (filter) { const f2 = filterNode(ctx, ...filter); node.connect(f2); node = f2; }
  node.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
  return o;
}

// A burst of filtered noise, with its filter swept from f to `to`.
function hiss(e, out, t, { type = 'bandpass', f = 1000, to, q = 1, dur, a = 0.003, vol = 0.4 }) {
  const { ctx } = e;
  const n = e.noiseSource(t, dur + 0.02);
  const fl = filterNode(ctx, type, f, q);
  if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(EPS, t);
  g.gain.linearRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(EPS, t + dur);
  n.connect(fl).connect(g).connect(out);
  return fl;
}

// A bell: a few inharmonic partials that ring off.
function bell(e, out, t, f, { dur = 0.6, vol = 0.2, partials = [[1, 1], [2.76, 0.4], [5.4, 0.18]] } = {}) {
  for (const [h, a] of partials) tone(e, out, t, { f: f * h, dur: dur / Math.sqrt(h), vol: vol * a, a: 0.002 });
}

// A wobble on a param: an LFO of this rate and depth, from t to end.
function wobble(e, param, t, end, rate, depth, type = 'sine') {
  const lfo = e.ctx.createOscillator();
  lfo.type = type;
  lfo.frequency.value = rate;
  const g = gainNode(e.ctx, depth);
  lfo.connect(g).connect(param);
  lfo.start(t);
  lfo.stop(end);
}

// A short buzzy note through a vowel, for horns and kazoos.
function buzz(e, out, t, { f, to, dur, vol = 0.3, type = 'sawtooth', band = [1100, 2], vib = 0, vibRate = 6, a = 0.02 }) {
  const { ctx } = e;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.8);
  if (vib) wobble(e, o.detune, t, t + dur + 0.05, vibRate, vib);
  const fl = filterNode(ctx, 'bandpass', band[0], band[1]);
  const g = ctx.createGain();
  g.gain.setValueAtTime(EPS, t);
  g.gain.linearRampToValueAtTime(vol, t + a);
  g.gain.setValueAtTime(vol, t + Math.max(a, dur - 0.05));
  g.gain.linearRampToValueAtTime(EPS, t + dur);
  o.connect(fl).connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

// The bard knows one song. Each note he throws is the next note of it.
const BARD_TUNE = [73, 71, 69, 64, 71, 73, 71, 69, 69, 66, 64, 69];
let bardAt = 0;

const r = (o) => (o && o.rate) || 1;

export const SFX = {
  // ---- The interface
  ui_move: (e, out, t, o) => { tone(e, out, t, { type: 'triangle', f: 1180 * r(o), dur: 0.05, vol: 0.45 }); return 0.05; },
  ui_pick: (e, out, t) => {
    tone(e, out, t, { type: 'triangle', f: 660, dur: 0.07, vol: 0.28 });
    tone(e, out, t + 0.055, { type: 'triangle', f: 990, dur: 0.11, vol: 0.28 });
    return 0.17;
  },
  ui_back: (e, out, t) => {
    tone(e, out, t, { type: 'triangle', f: 760, dur: 0.07, vol: 0.36 });
    tone(e, out, t + 0.055, { type: 'triangle', f: 500, dur: 0.1, vol: 0.36 });
    return 0.16;
  },
  // Eh-eh. Not like that. Pitched above the band's bass, so it is not lost in it.
  denied: (e, out, t) => {
    tone(e, out, t, { type: 'square', f: 392, dur: 0.09, vol: 0.2, filter: ['lowpass', 2400] });
    tone(e, out, t + 0.12, { type: 'square', f: 370, to: 330, dur: 0.13, vol: 0.2, filter: ['lowpass', 2400] });
    return 0.26;
  },
  coin: (e, out, t, o) => {
    tone(e, out, t, { type: 'square', f: 988 * r(o), dur: 0.07, vol: 0.12, filter: ['lowpass', 5000] });
    tone(e, out, t + 0.065, { type: 'square', f: 1319 * r(o), dur: 0.28, vol: 0.12, filter: ['lowpass', 5000] });
    return 0.35;
  },
  upgrade: (e, out, t) => {
    [1047, 1319, 1568, 2093].forEach((f, i) => bell(e, out, t + i * 0.055, f, { dur: 0.45, vol: 0.14 }));
    hiss(e, out, t + 0.1, { type: 'highpass', f: 6000, dur: 0.4, vol: 0.05, a: 0.1 });
    return 0.65;
  },
  recruit: (e, out, t, o) => {
    // Hah. Up where the band is not, so a new recruit is heard over it.
    singer(e, out, t, { midi: 57 + Math.round((r(o) - 1) * 40), vel: 0.42, vowels: ['a'], onset: 'h', spoken: true }, 0.13);
    return 0.2;
  },
  order: (e, out, t) => { tone(e, out, t, { f: 2100, to: 2700, dur: 0.14, vol: 0.26, a: 0.02 }); return 0.16; },
  // The count of three before a game: the cowbell nobody asked for, once a second.
  // Pitched up where the title song is thin, so it is heard over it.
  count: (e, out, t) => {
    tone(e, out, t, { type: 'square', f: 1180, dur: 0.24, vol: 0.3, filter: ['bandpass', 2600, 0.9] });
    tone(e, out, t, { type: 'square', f: 1770, dur: 0.24, vol: 0.3, filter: ['bandpass', 2600, 0.9] });
    hiss(e, out, t, { type: 'highpass', f: 5000, dur: 0.03, vol: 0.14 });
    return 0.26;
  },
  // Your faction's big trick is back: two bright notes going up, like a toaster that is done.
  ready: (e, out, t) => {
    bell(e, out, t, 1175, { dur: 0.35, vol: 0.2 });
    bell(e, out, t + 0.11, 1760, { dur: 0.55, vol: 0.24 });
    tone(e, out, t + 0.11, { type: 'triangle', f: 880, dur: 0.3, vol: 0.12 });
    return 0.66;
  },
  // Your super is back. Two notes as well, but each a whole chord of bells, with a harp run up
  // between them and a shimmer on the second, so nobody takes it for the toaster.
  super_ready: (e, out, t) => {
    [988, 1245, 1480].forEach((f) => bell(e, out, t, f, { dur: 0.45, vol: 0.09 }));
    [1480, 1661, 1976, 2217, 2489].forEach((f, i) => tone(e, out, t + 0.07 + i * 0.022, { type: 'triangle', f, dur: 0.12, vol: 0.06 }));
    const shimmer = gainNode(e.ctx, 0.75);
    wobble(e, shimmer.gain, t + 0.2, t + 1.1, 7, 0.25);
    shimmer.connect(out);
    [1319, 1661, 1976, 2637].forEach((f) => bell(e, shimmer, t + 0.2, f, { dur: 0.9, vol: 0.1 }));
    hiss(e, out, t + 0.2, { type: 'highpass', f: 6000, to: 9000, dur: 0.6, a: 0.08, vol: 0.05 });
    return 1.1;
  },
  // Ding-dong, softly: a building of yours is being knocked about.
  alert: (e, out, t) => {
    [[0, 880], [0.17, 660]].forEach(([dt, f]) => bell(e, out, t + dt, f, { dur: 0.4, vol: 0.16 }));
    return 0.6;
  },
  // Your keep is under attack. A big bell, ding-dong twice, and somebody inside saying "Help."
  alert_keep: (e, out, t) => {
    bell(e, out, t, 220, { dur: 1.2, vol: 0.22 });
    [[0, 988], [0.16, 740], [0.34, 988], [0.5, 740]].forEach(([dt, f]) => bell(e, out, t + dt, f, { dur: 0.4, vol: 0.22 }));
    singer(e, out, t + 0.82, { midi: 62, from: 66, vel: 0.4, vowels: ['e'], onset: 'h', spoken: true }, 0.24);
    return 1.2;
  },

  // ---- Building
  hammer: (e, out, t, o) => {
    [0, 0.14, 0.28].forEach((dt, i) => {
      tone(e, out, t + dt, { f: (430 - i * 25) * r(o), to: 250, dur: 0.07, vol: 0.32 });
      hiss(e, out, t + dt, { f: 1900, q: 2, dur: 0.035, vol: 0.25 });
    });
    return 0.36;
  },
  built: (e, out, t) => {
    // Ta-da.
    tone(e, out, t, { type: 'triangle', f: 523, dur: 0.1, vol: 0.25 });
    tone(e, out, t + 0.1, { type: 'triangle', f: 784, dur: 0.4, vol: 0.2 });
    tone(e, out, t + 0.1, { type: 'triangle', f: 1047, dur: 0.45, vol: 0.18 });
    hiss(e, out, t + 0.1, { type: 'highpass', f: 7000, dur: 0.3, vol: 0.05 });
    return 0.56;
  },
  crumble: (e, out, t, o) => {
    hiss(e, out, t, { type: 'lowpass', f: 1100, to: 140, q: 0.8, dur: 1.05, vol: 0.45, a: 0.02 });
    [0.05, 0.2, 0.33, 0.5, 0.71].forEach((dt, i) => tone(e, out, t + dt, { type: 'triangle', f: (320 - i * 30) * r(o), to: 110, dur: 0.09, vol: 0.3 }));
    // One last brick, a moment later, for the sake of comedy.
    tone(e, out, t + 1.12, { f: 2200, dur: 0.14, vol: 0.12 });
    return 1.3;
  },
  keep_fall: (e, out, t) => {
    hiss(e, out, t, { type: 'lowpass', f: 900, to: 90, q: 0.8, dur: 1.8, vol: 0.55, a: 0.03 });
    tone(e, out, t, { f: 70, to: 32, dur: 1.2, vol: 0.5 });
    [0.1, 0.3, 0.45, 0.7, 0.95, 1.2].forEach((dt, i) => tone(e, out, t + dt, { type: 'triangle', f: 260 - i * 20, to: 90, dur: 0.12, vol: 0.28 }));
    // A sad brass note, as the flag comes down.
    buzz(e, out, t + 0.4, { f: 220, to: 110, dur: 1.3, vol: 0.18, band: [700, 1.5], vib: 30, vibRate: 4.5 });
    return 1.9;
  },
  // A gate falls and the whole wall comes down with it: a crack, then the stones going over one
  // after another all the way round, like dominoes, over a long rumble. Smaller than a keep, and
  // no sad brass. At the end, a huff: they have all gone home in one.
  wall_fall: (e, out, t, o) => {
    hiss(e, out, t, { type: 'highpass', f: 2200, dur: 0.06, vol: 0.3 });
    tone(e, out, t, { f: 110, to: 45, dur: 0.45, vol: 0.38 });
    hiss(e, out, t + 0.05, { type: 'lowpass', f: 1000, to: 110, q: 0.8, dur: 1.5, a: 0.1, vol: 0.34 });
    // Quick at first, then slower, as the last few wobble before they go.
    let at = 0.12;
    for (let i = 0; i < 13; i++) {
      const f = (300 - i * 10) * (0.9 + e.rand() * 0.2) * r(o);
      tone(e, out, t + at, { type: 'triangle', f, to: f * 0.45, dur: 0.1, vol: 0.2 });
      hiss(e, out, t + at, { f: 1300, q: 1.5, dur: 0.03, vol: 0.12 });
      at += 0.06 + i * 0.006;
    }
    singer(e, out, t + at + 0.12, { midi: 48, from: 52, vel: 0.3, vowels: ['uh'], onset: 'h', spoken: true }, 0.2);
    return 1.85;
  },

  // ---- Fighting
  swing: (e, out, t, o) => { hiss(e, out, t, { f: 700 * r(o), to: 2500 * r(o), q: 1.2, dur: 0.12, a: 0.04, vol: 0.55 }); return 0.13; },
  thwack: (e, out, t, o) => {
    hiss(e, out, t, { f: 1250 * r(o), q: 0.8, dur: 0.05, vol: 0.32 });
    tone(e, out, t, { f: 190 * r(o), to: 75, dur: 0.09, vol: 0.36 });
    return 0.1;
  },
  bonk: (e, out, t, o) => {
    tone(e, out, t, { type: 'triangle', f: 620 * r(o), to: 430 * r(o), dur: 0.1, vol: 0.28 });
    hiss(e, out, t, { type: 'highpass', f: 2500, dur: 0.015, vol: 0.2 });
    return 0.11;
  },
  thud: (e, out, t, o) => {
    tone(e, out, t, { f: 125 * r(o), to: 60, dur: 0.13, vol: 0.4 });
    hiss(e, out, t, { type: 'lowpass', f: 650, dur: 0.08, vol: 0.25 });
    return 0.14;
  },
  thunk: (e, out, t, o) => {
    hiss(e, out, t, { f: 950 * r(o), q: 2, dur: 0.035, vol: 0.4 });
    tone(e, out, t, { type: 'triangle', f: 310 * r(o), to: 180, dur: 0.06, vol: 0.36 });
    return 0.07;
  },
  clonk: (e, out, t, o) => {
    tone(e, out, t, { type: 'triangle', f: 230 * r(o), to: 105, dur: 0.16, vol: 0.38 });
    hiss(e, out, t, { type: 'lowpass', f: 1300, dur: 0.1, vol: 0.28 });
    return 0.17;
  },
  tink: (e, out, t, o) => { bell(e, out, t, 2400 * r(o), { dur: 0.2, vol: 0.25 }); return 0.2; },
  twang: (e, out, t, o) => {
    const f = 330 * r(o);
    const fl = filterNode(e.ctx, 'lowpass', 3000, 4);
    fl.frequency.setValueAtTime(3000, t);
    fl.frequency.exponentialRampToValueAtTime(500, t + 0.16);
    fl.connect(out);
    tone(e, fl, t, { type: 'sawtooth', f, to: f * 0.93, dur: 0.18, vol: 0.24 });
    hiss(e, out, t + 0.01, { type: 'highpass', f: 2800, to: 6000, dur: 0.08, vol: 0.1 });
    return 0.19;
  },
  crossbow: (e, out, t, o) => {
    tone(e, out, t, { type: 'square', f: 165 * r(o), to: 120, dur: 0.08, vol: 0.2, filter: ['lowpass', 1100] });
    hiss(e, out, t, { type: 'highpass', f: 2200, dur: 0.02, vol: 0.25 });
    return 0.09;
  },
  toss: (e, out, t, o) => { hiss(e, out, t, { f: 420 * r(o), to: 1300 * r(o), q: 0.9, dur: 0.15, a: 0.03, vol: 0.6 }); return 0.16; },
  launch: (e, out, t, o) => {
    // Creak, ka-THUNK, whoosh.
    const creak = tone(e, out, t, { type: 'sawtooth', f: 70 * r(o), to: 95, dur: 0.15, vol: 0.18, filter: ['lowpass', 650] });
    wobble(e, creak.frequency, t, t + 0.16, 31, 12, 'square');
    tone(e, out, t + 0.12, { f: 145, to: 58, dur: 0.14, vol: 0.45 });
    hiss(e, out, t + 0.14, { f: 300, to: 950, q: 1, dur: 0.3, a: 0.05, vol: 0.22 });
    return 0.46;
  },
  cannon: (e, out, t, o) => {
    tone(e, out, t, { f: 95 * r(o), to: 40, dur: 0.35, vol: 0.55 });
    hiss(e, out, t, { type: 'lowpass', f: 2200, to: 180, dur: 0.4, vol: 0.45 });
    hiss(e, out, t, { type: 'highpass', f: 3200, dur: 0.03, vol: 0.3 });
    return 0.42;
  },
  bardnote: (e, out, t) => {
    const f = midiToFreq(BARD_TUNE[bardAt++ % BARD_TUNE.length]);
    tone(e, out, t, { type: 'triangle', f, dur: 0.55, vol: 0.45, filter: ['lowpass', 2600] });
    tone(e, out, t, { f: f * 2, dur: 0.2, vol: 0.12 });
    return 0.56;
  },
  pop: (e, out, t, o) => {
    tone(e, out, t, { f: 900 * r(o), to: 150, dur: 0.07, vol: 0.32 });
    hiss(e, out, t, { type: 'highpass', f: 3000, dur: 0.012, vol: 0.2 });
    return 0.08;
  },
  fwoosh: (e, out, t, o) => {
    hiss(e, out, t, { f: 480 * r(o), to: 1600, q: 0.7, dur: 0.34, a: 0.05, vol: 0.28 });
    for (let i = 0; i < 6; i++) hiss(e, out, t + 0.04 + e.rand() * 0.28, { type: 'highpass', f: 4000, dur: 0.008, vol: 0.12 });
    return 0.36;
  },
  ice: (e, out, t, o) => {
    [2637, 3520, 4186].forEach((f, i) => tone(e, out, t + i * 0.03, { f: f * r(o), dur: 0.18, vol: 0.11, a: 0.002 }));
    hiss(e, out, t, { type: 'highpass', f: 6500, dur: 0.15, vol: 0.06 });
    return 0.25;
  },
  zap: (e, out, t, o) => {
    tone(e, out, t, { type: 'sawtooth', f: 1300 * r(o), to: 160, dur: 0.15, vol: 0.3, filter: ['bandpass', 1500, 0.7] });
    hiss(e, out, t, { type: 'highpass', f: 5000, dur: 0.1, vol: 0.2 });
    return 0.16;
  },
  sizzle: (e, out, t) => { hiss(e, out, t, { type: 'highpass', f: 3200, dur: 0.35, a: 0.02, vol: 0.2 }); return 0.36; },
  stink: (e, out, t) => {
    // Pfffft. Then a blorp.
    const fl = hiss(e, out, t, { type: 'lowpass', f: 1300, to: 550, q: 1, dur: 0.4, a: 0.03, vol: 0.24 });
    wobble(e, fl.frequency, t, t + 0.4, 17, 250);
    tone(e, out, t + 0.3, { f: 190, to: 85, dur: 0.15, vol: 0.28 });
    return 0.46;
  },
  wheee: (e, out, t, o) => {
    // A goblin in a helmet, having the best day of his life.
    singer(e, out, t, { midi: 77, from: 64, glide: 0.11, vel: 0.35, vowels: ['i'], onset: 'h' }, 0.45 * r(o));
    return 0.6;
  },
  boing: (e, out, t, o) => {
    const b = tone(e, out, t, { f: 210 * r(o), dur: 0.32, vol: 0.3 });
    wobble(e, b.frequency, t, t + 0.33, 15, 55);
    return 0.33;
  },
  dodge: (e, out, t, o) => { hiss(e, out, t, { type: 'highpass', f: 2000 * r(o), to: 5200, dur: 0.08, a: 0.01, vol: 0.28 }); return 0.09; },
  // Tangle's roots, giving a squeeze: a small creak, like a gate that wants oil. The square wobble
  // is the stick and slip of wood on wood.
  creak: (e, out, t, o) => {
    const c = tone(e, out, t, { type: 'sawtooth', f: 132 * r(o), to: 176 * r(o), dur: 0.26, a: 0.04, vol: 0.13, filter: ['lowpass', 1500] });
    wobble(e, c.frequency, t, t + 0.27, 23, 11, 'square');
    return 0.27;
  },
  // Bees from a Beehive: two of them, busy, a little out of tune with each other. The fast
  // wobble is the wings.
  bees: (e, out, t, o) => {
    buzz(e, out, t, { f: 218 * r(o), to: 236 * r(o), dur: 0.42, vol: 0.075, band: [950, 1.6], vib: 45, vibRate: 31, a: 0.07 });
    buzz(e, out, t + 0.07, { f: 241 * r(o), to: 229 * r(o), dur: 0.34, vol: 0.06, band: [1150, 1.6], vib: 40, vibRate: 27, a: 0.06 });
    return 0.44;
  },
  // A Mage's hex, on its way: a soft fwip, and a little wavy note going up, the way magic goes in
  // a cartoon.
  fwip: (e, out, t, o) => {
    hiss(e, out, t, { f: 600 * r(o), to: 3400 * r(o), q: 1.4, dur: 0.13, a: 0.04, vol: 0.3 });
    const w = tone(e, out, t + 0.01, { f: 700 * r(o), to: 1500 * r(o), dur: 0.14, a: 0.03, vol: 0.09 });
    wobble(e, w.frequency, t + 0.01, t + 0.16, 24, 40);
    return 0.16;
  },
  // The hex lands: a soft bwoop, and glitter falling, from a happy little scale in any order.
  sparkle: (e, out, t, o) => {
    tone(e, out, t, { f: 1100 * r(o), to: 380, dur: 0.12, vol: 0.2 });
    hiss(e, out, t, { type: 'highpass', f: 5500, dur: 0.16, a: 0.01, vol: 0.07 });
    const glitter = [2349, 2637, 3136, 3520, 3951];
    for (let i = 0; i < 4; i++) {
      const f = glitter[Math.floor(e.rand() * glitter.length)] * (1 - i * 0.04) * r(o);
      tone(e, out, t + 0.03 + i * 0.045, { type: 'triangle', f, dur: 0.12, vol: 0.11 - i * 0.015, a: 0.002 });
    }
    return 0.3;
  },
  // A hex that made a frog. Rib-bit. He is fine. He is a frog for two seconds.
  ribbit: (e, out, t, o) => {
    [[0, 0.07, 1], [0.11, 0.1, 1.15]].forEach(([dt, len, up]) => {
      const c = tone(e, out, t + dt, { type: 'sawtooth', f: 210 * up * r(o), to: 160 * up * r(o), dur: len, a: 0.006, vol: 0.4, filter: ['bandpass', 1150, 2.2] });
      wobble(e, c.frequency, t + dt, t + dt + len, 40, 35, 'square');
    });
    return 0.23;
  },
  heal: (e, out, t) => {
    [1319, 1760, 2093].forEach((f, i) => tone(e, out, t + i * 0.045, { f, dur: 0.18, vol: 0.12 }));
    return 0.3;
  },
  poof: (e, out, t, o) => {
    // A puff of cloud, and a couple of stars. He has gone home for a snack.
    hiss(e, out, t, { f: 1400 * r(o), to: 500, q: 0.7, dur: 0.28, a: 0.02, vol: 0.6 });
    const stars = [1568, 1760, 2093, 2349];
    tone(e, out, t + 0.06, { f: stars[Math.floor(e.rand() * 4)], dur: 0.12, vol: 0.12 });
    tone(e, out, t + 0.12, { f: stars[Math.floor(e.rand() * 4)] * 1.5, dur: 0.12, vol: 0.1 });
    return 0.3;
  },
  poof_big: (e, out, t, o) => {
    hiss(e, out, t, { f: 900 * r(o), to: 240, q: 0.7, dur: 0.45, a: 0.03, vol: 0.6 });
    tone(e, out, t, { f: 120, to: 70, dur: 0.2, vol: 0.25 });
    tone(e, out, t + 0.1, { f: 1568, dur: 0.14, vol: 0.12 });
    tone(e, out, t + 0.18, { f: 2093, dur: 0.14, vol: 0.12 });
    return 0.46;
  },
  // Going home unbeaten: a summons whose time is up, a Keg Runner after his boom. A smaller puff,
  // and two notes going up, the way you whistle on your way out of a party you enjoyed.
  poof_home: (e, out, t, o) => {
    hiss(e, out, t, { f: 1700 * r(o), to: 800, q: 0.7, dur: 0.2, a: 0.02, vol: 0.32 });
    tone(e, out, t + 0.05, { f: 1319 * r(o), to: 1397 * r(o), dur: 0.1, vol: 0.07 });
    tone(e, out, t + 0.14, { f: 1760 * r(o), to: 1865 * r(o), dur: 0.12, vol: 0.06 });
    return 0.27;
  },

  // ---- Blasts
  boom: (e, out, t, o) => {
    tone(e, out, t, { f: 72 * r(o), to: 30, dur: 0.8, vol: 0.6 });
    hiss(e, out, t, { type: 'lowpass', f: 1600, to: 120, q: 0.7, dur: 0.9, vol: 0.55 });
    return 0.9;
  },
  // The keg: a boom, a cork, and the gentle clink of a retired keg runner's mug.
  keg: (e, out, t, o) => {
    SFX.boom(e, out, t, o);
    tone(e, out, t + 0.02, { f: 700, to: 220, dur: 0.06, vol: 0.3 });
    bell(e, out, t + 0.75, 3300, { dur: 0.25, vol: 0.06 });
    return 1.0;
  },
  boom_big: (e, out, t) => {
    tone(e, out, t, { f: 60, to: 24, dur: 1.5, vol: 0.7 });
    hiss(e, out, t, { type: 'lowpass', f: 2000, to: 80, q: 0.7, dur: 1.6, vol: 0.6 });
    hiss(e, out, t, { type: 'highpass', f: 2500, dur: 0.06, vol: 0.3 });
    return 1.6;
  },
  rumble: (e, out, t) => {
    const fl = hiss(e, out, t, { type: 'lowpass', f: 160, q: 1.5, dur: 1.5, a: 0.08, vol: 0.7 });
    wobble(e, fl.frequency, t, t + 1.5, 9, 60);
    tone(e, out, t, { f: 44, to: 32, dur: 1.4, vol: 0.45, a: 0.05 });
    [0.05, 0.4, 0.8].forEach((dt) => hiss(e, out, t + dt, { type: 'bandpass', f: 1800, q: 0.8, dur: 0.05, vol: 0.2 }));
    return 1.5;
  },
  burst: (e, out, t, o) => {
    tone(e, out, t, { f: 420 * r(o), to: 80, dur: 0.14, vol: 0.38 });
    hiss(e, out, t, { f: 1600, q: 0.8, dur: 0.12, vol: 0.3 });
    return 0.15;
  },

  // ---- News
  capture: (e, out, t) => {
    [392, 523, 659].forEach((f, i) => tone(e, out, t + i * 0.08, { type: 'square', f, dur: i === 2 ? 0.35 : 0.09, vol: 0.12, filter: ['lowpass', 2400] }));
    // The flag, flapping.
    const fl = hiss(e, out, t + 0.1, { f: 900, q: 1, dur: 0.4, a: 0.05, vol: 0.14 });
    wobble(e, fl.frequency, t + 0.1, t + 0.5, 22, 300);
    return 0.52;
  },
  // The round is over: a school bell, because it is break time.
  round_end: (e, out, t) => {
    const { ctx } = e;
    const ring = gainNode(ctx, 0.5);
    wobble(e, ring.gain, t, t + 1.15, 24, 0.5, 'square');
    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(0.2, t + 0.01);
    g.gain.setValueAtTime(0.2, t + 1.0);
    g.gain.setTargetAtTime(0, t + 1.0, 0.12);
    for (const [f, a] of [[1900, 1], [2960, 0.5], [4150, 0.3]]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const og = gainNode(ctx, a);
      o.connect(og).connect(ring);
      o.start(t);
      o.stop(t + 1.6);
    }
    ring.connect(g).connect(out);
    return 1.5;
  },
  // And here we go: a referee's whistle, with a pea in it.
  round_start: (e, out, t) => {
    [[0, 0.12], [0.2, 0.42]].forEach(([dt, len]) => {
      const w = tone(e, out, t + dt, { f: 2650, dur: len, vol: 0.14, a: 0.01 });
      wobble(e, w.frequency, t + dt, t + dt + len, 32, 160);
    });
    return 0.64;
  },
  // Off to sleep on a friend's couch: a slide whistle, going down.
  exiled: (e, out, t) => {
    const w = tone(e, out, t, { f: 1600, to: 340, dur: 0.95, vol: 0.2, a: 0.03, curve: 'lin' });
    wobble(e, w.frequency, t, t + 0.95, 6, 22);
    return 0.97;
  },
  // Out of the war: a balloon, letting go.
  eliminated: (e, out, t) => {
    const { ctx } = e;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(330, t);
    o.frequency.exponentialRampToValueAtTime(75, t + 1.2);
    wobble(e, o.frequency, t, t + 1.25, 13, 18);
    const fl = filterNode(ctx, 'bandpass', 700, 3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.03);
    g.gain.setValueAtTime(0.32, t + 1.0);
    g.gain.linearRampToValueAtTime(EPS, t + 1.22);
    o.connect(fl).connect(g).connect(out);
    o.start(t);
    o.stop(t + 1.25);
    return 1.25;
  },
  win: (e, out, t) => {
    [523, 659, 784].forEach((f, i) => buzz(e, out, t + i * 0.11, { f, dur: 0.12, vol: 0.15, band: [1800, 0.8] }));
    buzz(e, out, t + 0.33, { f: 1047, dur: 0.6, vol: 0.16, band: [1800, 0.8], vib: 35, vibRate: 5.5 });
    [0, 0.33].forEach((dt) => hiss(e, out, t + dt, { type: 'highpass', f: 4500, dur: 0.5, vol: 0.08 }));
    return 0.95;
  },
  lose: (e, out, t) => {
    // Wah. Wah. Wah. Waaaah.
    [[0, 392, 0.3], [0.32, 370, 0.3], [0.64, 349, 0.3], [0.96, 330, 0.85]].forEach(([dt, f, len], i) => {
      buzz(e, out, t + dt, { f: f / 2, dur: len, vol: 0.28, band: [600, 1.2], vib: i === 3 ? 60 : 0, vibRate: 4 });
    });
    return 1.85;
  },

  // ---- Faction actions
  act_storm: (e, out, t) => {
    hiss(e, out, t, { f: 400, to: 3000, q: 0.8, dur: 0.8, a: 0.35, vol: 0.3 });
    for (let i = 0; i < 8; i++) SFX.twang(e, out, t + 0.1 + i * 0.07 + e.rand() * 0.03, { rate: 0.85 + e.rand() * 0.4 });
    return 1.0;
  },
  act_quake: (e, out, t) => {
    SFX.rumble(e, out, t + 0.05);
    hiss(e, out, t, { type: 'highpass', f: 1800, dur: 0.08, vol: 0.3 });
    tone(e, out, t, { f: 38, dur: 1.6, vol: 0.4, a: 0.1 });
    return 1.65;
  },
  act_call: (e, out, t) => {
    // A bugle call, with the top note a little flat. Then: hup, hup, hup.
    [[0, 67], [0.12, 72], [0.24, 76], [0.36, 79]].forEach(([dt, m], i) => {
      buzz(e, out, t + dt, { f: midiToFreq(m) * (i === 3 ? 0.985 : 1), dur: i === 3 ? 0.4 : 0.11, vol: 0.2, band: [1500, 0.9], vib: i === 3 ? 25 : 0 });
    });
    [0.85, 1.0, 1.15].forEach((dt, i) => singer(e, out, t + dt, { midi: 48 + i, vel: 0.3, vowels: ['uh'], onset: 'h', spoken: true }, 0.12));
    return 1.3;
  },
  act_frenzy: (e, out, t) => {
    [0, 0.09, 0.18, 0.27, 0.36].forEach((dt, i) => tone(e, out, t + dt, { f: 120 - i * 8, to: 60, dur: 0.14, vol: 0.4 }));
    // Wa-HEY. Several orcs, mostly together.
    [0, 1, 2].forEach((i) => singer(e, out, t + 0.45 + i * 0.015, { midi: 55 + i * 0.3, from: 50, vel: 0.18, vowels: ['a', 'e', 'i'], onset: 'h' }, 0.55));
    return 1.1;
  },
  act_tangle: (e, out, t) => {
    const creak = tone(e, out, t, { type: 'sawtooth', f: 85, to: 60, dur: 0.6, vol: 0.45, filter: ['lowpass', 1100] });
    wobble(e, creak.frequency, t, t + 0.6, 19, 14, 'square');
    const fl = hiss(e, out, t + 0.1, { f: 3200, q: 1, dur: 0.65, a: 0.1, vol: 0.3 });
    wobble(e, fl.frequency, t + 0.1, t + 0.75, 28, 900);
    return 0.8;
  },
  act_meteor: (e, out, t) => {
    // The whistle of something big on its way down. The boom comes when it lands.
    const { ctx } = e;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(2400, t);
    o.frequency.exponentialRampToValueAtTime(320, t + 1.45);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.03, t);
    g.gain.linearRampToValueAtTime(0.22, t + 1.4);
    g.gain.linearRampToValueAtTime(EPS, t + 1.5);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 1.52);
    hiss(e, out, t + 0.6, { type: 'bandpass', f: 600, q: 0.6, dur: 0.9, a: 0.8, vol: 0.12 });
    return 1.52;
  },

  // ---- Supers, one for each faction: rarer than its action, so a little grander, and
  // unmistakable. Each is played as super_<id>.
  // Elves, Moonrise: bells going up and up, as the moon does, over a hum that rises with them.
  // At the top they ring on together. Then an owl, who has noticed.
  super_moonrise: (e, out, t) => {
    tone(e, out, t, { f: 220, to: 440, dur: 1.9, a: 0.6, vol: 0.09 });
    hiss(e, out, t + 0.1, { type: 'highpass', f: 5000, to: 9000, dur: 1.5, a: 0.7, vol: 0.05 });
    [69, 73, 76, 81, 85, 88, 93, 97].forEach((m, i) => bell(e, out, t + i * 0.085, midiToFreq(m), { dur: 0.9, vol: 0.11 }));
    [81, 85, 88, 93].forEach((m) => bell(e, out, t + 0.75, midiToFreq(m), { dur: 1.2, vol: 0.07 }));
    // Hoo, hoo.
    [[1.45, 0.16], [1.68, 0.3]].forEach(([dt, len]) => tone(e, out, t + dt, { f: 470, to: 415, dur: len, a: 0.04, vol: 0.12, filter: ['lowpass', 1200] }));
    return 2.0;
  },
  // Dwarves, Gerald: something digging, coming up under your feet, then a pop of earth, pebbles
  // coming down, and a small pleased squeak. He has been waiting for this.
  super_gerald: (e, out, t) => {
    const dig = hiss(e, out, t, { type: 'lowpass', f: 140, to: 420, q: 1.4, dur: 0.95, a: 0.8, vol: 0.45 });
    wobble(e, dig.frequency, t, t + 0.95, 11, 50);
    tone(e, out, t, { f: 40, to: 58, dur: 0.95, a: 0.75, vol: 0.28 });
    for (let i = 0; i < 9; i++) hiss(e, out, t + 0.2 + i * 0.07 + e.rand() * 0.03, { f: 700 + e.rand() * 500, q: 2, dur: 0.025, vol: 0.06 + i * 0.012 });
    const pop = t + 0.9;
    tone(e, out, pop, { f: 180, to: 55, dur: 0.22, vol: 0.55 });
    hiss(e, out, pop, { f: 1400, to: 300, q: 0.8, dur: 0.35, vol: 0.45 });
    for (let i = 0; i < 6; i++) tone(e, out, pop + 0.15 + i * 0.07 + e.rand() * 0.04, { type: 'triangle', f: 700 + e.rand() * 600, to: 400, dur: 0.05, vol: 0.12 });
    // Eep. Eeep.
    const eep = pop + 0.62;
    tone(e, out, eep, { f: 1900, to: 2600, dur: 0.08, a: 0.01, vol: 0.12 });
    const eeep = tone(e, out, eep + 0.12, { f: 2100, to: 3000, dur: 0.16, a: 0.01, vol: 0.13 });
    wobble(e, eeep.frequency, eep + 0.12, eep + 0.28, 28, 70);
    return 1.85;
  },
  // Men, Packed Lunch: a dinner bell, rung by somebody who means it, then the latch of a lunch
  // box, click, clack, and a happy hum. Sandwiches.
  super_lunch: (e, out, t) => {
    const handbell = [[1, 1], [2, 0.45], [2.76, 0.3], [5.4, 0.1]];
    [0, 0.17, 0.34, 0.51, 0.68].forEach((dt, i) => bell(e, out, t + dt, 1245 * (i % 2 ? 0.995 : 1), { dur: 0.7, vol: i % 2 ? 0.13 : 0.16, partials: handbell }));
    const latch = t + 1.0;
    hiss(e, out, latch, { type: 'highpass', f: 3800, dur: 0.015, vol: 0.3 });
    tone(e, out, latch, { type: 'triangle', f: 2300, to: 1500, dur: 0.035, vol: 0.18 });
    hiss(e, out, latch + 0.1, { f: 1800, q: 1.2, dur: 0.03, vol: 0.32 });
    tone(e, out, latch + 0.1, { type: 'square', f: 820, to: 560, dur: 0.05, vol: 0.12, filter: ['lowpass', 2600] });
    // Mm-mm.
    [[1.3, 57, 0.18], [1.52, 61, 0.3]].forEach(([dt, m, len]) => singer(e, out, t + dt, { midi: m, from: m - 3, vel: 0.32, vowels: ['u'], onset: 'm', spoken: true }, len));
    return 2.0;
  },
  // Orcs, The Whole Family: feet, lots of them, coming on like weather, and every orc in it
  // grunting along. The high one at the end is Grandma.
  super_family: (e, out, t) => {
    for (let i = 0; i < 26; i++) {
      const at = t + i * 0.055 + e.rand() * 0.04;
      const loud = Math.min(1, 0.4 + i / 14) * (i > 20 ? (26 - i) / 6 : 1);
      tone(e, out, at, { f: 95 + e.rand() * 40, to: 48, dur: 0.09, vol: 0.32 * loud });
      hiss(e, out, at, { type: 'lowpass', f: 600, dur: 0.05, vol: 0.18 * loud });
    }
    [[0.25, 43, 'uh'], [0.42, 46, 'o'], [0.55, 41, 'a'], [0.74, 45, 'uh'], [0.88, 48, 'o'], [1.02, 43, 'a'], [1.18, 47, 'uh']]
      .forEach(([dt, m, v]) => singer(e, out, t + dt, { midi: m, vel: 0.26, vowels: [v], onset: 'h', spoken: true }, 0.16));
    // Oi.
    singer(e, out, t + 1.38, { midi: 66, from: 70, vel: 0.24, vowels: ['o', 'i'], onset: 'h', spoken: true }, 0.3);
    return 1.95;
  },
  // Woodland, Overgrowth: leaves rustling up into a rush, vines creaking tighter and tighter, buds
  // popping open, and a bird, who has found a new home.
  super_overgrowth: (e, out, t) => {
    const rustle = hiss(e, out, t, { f: 700, to: 4200, q: 0.9, dur: 1.5, a: 1.1, vol: 0.3 });
    wobble(e, rustle.frequency, t, t + 1.5, 23, 700);
    hiss(e, out, t, { type: 'lowpass', f: 300, to: 900, dur: 1.3, a: 0.9, vol: 0.22 });
    [[0.15, 70], [0.5, 82], [0.82, 96], [1.1, 112]].forEach(([dt, f], i) => {
      const len = 0.38 - i * 0.04;
      const c = tone(e, out, t + dt, { type: 'sawtooth', f, to: f * 1.35, dur: len, a: 0.05, vol: 0.3, filter: ['lowpass', 1300] });
      wobble(e, c.frequency, t + dt, t + dt + len, 17 + i * 3, 10, 'square');
    });
    for (let i = 0; i < 5; i++) tone(e, out, t + 0.6 + i * 0.13 + e.rand() * 0.05, { f: 800 + e.rand() * 500, to: 180, dur: 0.06, vol: 0.18 });
    // Tweet, tweedle.
    [[1.6, 3520, 4186, 0.07], [1.72, 3951, 4699, 0.06], [1.8, 4186, 3729, 0.1]].forEach(([dt, f, to, len]) => tone(e, out, t + dt, { f, to, dur: len, a: 0.005, vol: 0.06 }));
    return 2.0;
  },
  // Elementals, Static Shock: socks on a carpet, shuffle, shuffle, a whine climbing as the charge
  // builds, crackles, and one big zap. A little smoke after.
  super_shock: (e, out, t) => {
    [0, 0.16, 0.32].forEach((dt) => hiss(e, out, t + dt, { f: 1800, q: 0.7, dur: 0.13, a: 0.05, vol: 0.12 }));
    const whine = tone(e, out, t + 0.3, { type: 'triangle', f: 160, to: 2600, dur: 0.92, a: 0.88, vol: 0.17 });
    wobble(e, whine.frequency, t + 0.3, t + 1.22, 9, 18);
    for (let i = 0; i < 10; i++) hiss(e, out, t + 0.45 + 0.75 * Math.sqrt(i / 10) + e.rand() * 0.03, { type: 'highpass', f: 4500, dur: 0.01, vol: 0.08 + i * 0.012 });
    const zap = t + 1.22;
    tone(e, out, zap, { type: 'sawtooth', f: 2800, to: 70, dur: 0.32, vol: 0.4, filter: ['bandpass', 1500, 0.6] });
    hiss(e, out, zap, { type: 'highpass', f: 2500, dur: 0.25, vol: 0.4 });
    tone(e, out, zap, { f: 120, to: 40, dur: 0.3, vol: 0.45 });
    const bzz = tone(e, out, zap + 0.05, { type: 'square', f: 110, to: 90, dur: 0.4, vol: 0.08, filter: ['lowpass', 1200] });
    wobble(e, bzz.frequency, zap + 0.05, zap + 0.45, 31, 25, 'square');
    hiss(e, out, zap + 0.5, { type: 'lowpass', f: 1200, to: 500, dur: 0.25, a: 0.05, vol: 0.08 });
    return 2.0;
  },

  // ---- Horns, one for each faction, played when a war party marches
  // Elves: a recorder flourish, far too fancy, with a trill at the end.
  horn_elves: (e, out, t) => {
    const notes = [76, 79, 81, 83, 86, 88];
    notes.forEach((m, i) => {
      tone(e, out, t + i * 0.07, { f: midiToFreq(m), dur: 0.09, vol: 0.3, a: 0.01 });
      hiss(e, out, t + i * 0.07, { f: midiToFreq(m) * 2, q: 4, dur: 0.06, vol: 0.05 });
    });
    for (let i = 0; i < 6; i++) tone(e, out, t + 0.42 + i * 0.05, { f: midiToFreq(i % 2 ? 90 : 88), dur: 0.06, vol: 0.26, a: 0.005 });
    return 0.75;
  },
  // Dwarves: a tuba. BWOMP. BWOMP. BWAAAMP, with a little burp at the end.
  horn_dwarves: (e, out, t) => {
    buzz(e, out, t, { f: 55, dur: 0.18, vol: 0.4, band: [380, 1.2] });
    buzz(e, out, t + 0.24, { f: 55, dur: 0.18, vol: 0.4, band: [380, 1.2] });
    buzz(e, out, t + 0.48, { f: 41.2, to: 36, dur: 0.6, vol: 0.45, band: [330, 1.2], vib: 20, vibRate: 5 });
    return 1.1;
  },
  // Men: a bugle. Da-da-da-DAAA. The last note cracks a bit.
  horn_men: (e, out, t) => {
    [[0, 67, 0.1], [0.13, 67, 0.1], [0.26, 67, 0.1], [0.39, 72, 0.45]].forEach(([dt, m, len], i) => {
      buzz(e, out, t + dt, { f: midiToFreq(m) * (i === 3 ? 0.988 : 1), dur: len, vol: 0.22, band: [1400, 0.9], vib: i === 3 ? 18 : 0, type: 'square' });
    });
    tone(e, out, t + 0.5, { f: 1500, to: 1300, dur: 0.06, vol: 0.05 });
    return 0.86;
  },
  // Orcs: a kazoo. Nobody knows where they got it.
  horn_orcs: (e, out, t) => {
    buzz(e, out, t, { f: 220, dur: 0.38, vol: 0.4, band: [1150, 2.2], vib: 40, vibRate: 7 });
    buzz(e, out, t + 0.4, { f: 294, to: 300, dur: 0.5, vol: 0.4, band: [1150, 2.2], vib: 55, vibRate: 7.5 });
    return 0.92;
  },
  // Woodland Creatures: a bicycle horn. Honk honk.
  horn_woodland: (e, out, t) => {
    [0, 0.22].forEach((dt) => {
      buzz(e, out, t + dt, { f: 430, dur: 0.16, vol: 0.3, type: 'square', band: [950, 2.5], a: 0.005 });
      buzz(e, out, t + dt, { f: 517, dur: 0.16, vol: 0.18, type: 'square', band: [1400, 2.5], a: 0.005 });
    });
    return 0.4;
  },
  // Elementals: a theremin. Woo-OOO-ooo. Something is glowing.
  horn_elementals: (e, out, t) => {
    const { ctx } = e;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(400, t);
    o.frequency.exponentialRampToValueAtTime(820, t + 0.4);
    o.frequency.exponentialRampToValueAtTime(600, t + 0.85);
    wobble(e, o.frequency, t, t + 0.9, 6, 16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.15);
    g.gain.setValueAtTime(0.13, t + 0.7);
    g.gain.linearRampToValueAtTime(EPS, t + 0.9);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.92);
    [2093, 2637, 3136].forEach((f, i) => tone(e, out, t + 0.2 + i * 0.12, { f, dur: 0.15, vol: 0.05 }));
    return 0.92;
  },
};
SFX.horn = SFX.horn_men;

export const SFX_NAMES = Object.keys(SFX);

// For the jukebox and anyone else who wants a label.
export const HORN_LABELS = {
  elves: 'Elves: a recorder solo nobody asked for',
  dwarves: 'Dwarves: a tuba, and a burp',
  men: 'Men: a bugle that cracks',
  orcs: 'Orcs: a kazoo of unknown origin',
  woodland: 'Woodland Creatures: a bicycle horn',
  elementals: 'Elementals: a theremin',
};
export const SUPER_LABELS = {
  moonrise: 'Elves, Moonrise: bells going up and up, and an owl',
  gerald: 'Dwarves, Gerald: digging, a pop of earth, and a squeak',
  lunch: 'Men, Packed Lunch: a dinner bell, a lunch box, and a hum',
  family: 'Orcs, The Whole Family: feet, grunts, and Grandma',
  overgrowth: 'Woodland Creatures, Overgrowth: leaves, creaks, and a bird',
  shock: 'Elementals, Static Shock: socks, a whine, and a zap',
};
