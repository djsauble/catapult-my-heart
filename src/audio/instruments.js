// The band's instruments, all made from oscillators and noise. Each one is a function that
// schedules one note: play(engine, out, time, event, seconds). The event comes from score.js.
// Every node is started and stopped on a timer, so the browser can tidy them away by itself.

import { midiToFreq, VOWELS, mulberry32 } from './theory.js';

const EPS = 0.0001;

// ---------------------------------------------------------------------------------------------
// Small parts.

export function makeNoise(ctx, seconds = 2, seed = 7) {
  const rand = mulberry32(seed);
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = rand() * 2 - 1;
  return buf;
}

// A room to sing in: two channels of noise that die away, and get darker as they go.
export function makeImpulse(ctx, seconds = 2.2, seed = 11) {
  const rand = mulberry32(seed);
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const pre = Math.floor(rate * 0.012);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let low = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / rate;
      const k = 0.55 - 0.45 * (t / seconds);          // the tail loses its top end
      low += (rand() * 2 - 1 - low) * k;
      data[i] = low * Math.exp((-6.9 * t) / seconds);
    }
  }
  return buf;
}

// A gentle clip. The master halves the signal on its way in, so quiet sounds pass at about the
// same level, and nothing, however hot, comes out past 0.97 * tanh(2), about 0.94.
export function softClipCurve(n = 4096) {
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = 0.97 * Math.tanh(2 * x);
  }
  return curve;
}

export function gainNode(ctx, value = 1) {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

export function filterNode(ctx, type, freq, q = 0.7) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

function osc(ctx, type, freq, t, stop, detune = 0) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (detune) o.detune.setValueAtTime(detune, t);
  o.start(t);
  o.stop(stop);
  return o;
}

// A quick hit: up to peak in a, then down with time constant tau.
function hit(param, t, peak, a, tau) {
  param.setValueAtTime(EPS, t);
  param.linearRampToValueAtTime(peak, t + a);
  param.setTargetAtTime(0, t + a, tau);
}

// A held note: up to peak in a, held until off, then down with time constant tau.
function held(param, t, peak, a, off, tau) {
  param.setValueAtTime(EPS, t);
  param.linearRampToValueAtTime(peak, t + a);
  param.setValueAtTime(peak, Math.max(t + a, off));
  param.setTargetAtTime(0, Math.max(t + a, off), tau);
}

// A vibrato that waits a moment, then grows. Depth in cents. Returns the LFO's output gain.
function vibrato(ctx, targets, t, end, { rate = 5.5, depth = 30, delay = 0.12, grow = 0.3 } = {}) {
  const lfo = osc(ctx, 'sine', rate, t, end + 0.3);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.setValueAtTime(0, t + delay);
  g.gain.linearRampToValueAtTime(depth, Math.min(end, t + delay + grow));
  lfo.connect(g);
  for (const p of targets) g.connect(p);
  return g;
}

// ---------------------------------------------------------------------------------------------
// Drums.

function kick(e, out, t, ev) {
  const { ctx } = e;
  const v = ev.vel;
  const o = osc(ctx, 'sine', 150, t, t + 0.5);
  o.frequency.exponentialRampToValueAtTime(56, t + 0.055);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.3);
  const g = ctx.createGain();
  g.gain.setValueAtTime(EPS, t);
  g.gain.linearRampToValueAtTime(v, t + 0.004);
  g.gain.setTargetAtTime(0, t + 0.05, 0.085);
  o.connect(g).connect(out);
  // The beater: a click of bright noise.
  const n = e.noiseSource(t, 0.02);
  const f = filterNode(ctx, 'highpass', 2200);
  const ng = ctx.createGain();
  hit(ng.gain, t, v * 0.22, 0.001, 0.006);
  n.connect(f).connect(ng).connect(out);
}

function snare(e, out, t, ev) {
  const { ctx } = e;
  const v = ev.vel;
  const n = e.noiseSource(t, 0.35);
  const f = filterNode(ctx, 'highpass', 950);
  const ng = ctx.createGain();
  hit(ng.gain, t, v * 0.55, 0.002, 0.065);
  n.connect(f).connect(ng).connect(out);
  const o = osc(ctx, 'triangle', 195, t, t + 0.2);
  o.frequency.exponentialRampToValueAtTime(160, t + 0.06);
  const og = ctx.createGain();
  hit(og.gain, t, v * 0.45, 0.002, 0.035);
  o.connect(og).connect(out);
}

function rim(e, out, t, ev) {
  const { ctx } = e;
  const v = ev.vel;
  const n = e.noiseSource(t, 0.06);
  const f = filterNode(ctx, 'bandpass', 2100, 3);
  const ng = ctx.createGain();
  hit(ng.gain, t, v * 1.4, 0.001, 0.012);
  n.connect(f).connect(ng).connect(out);
  const o = osc(ctx, 'triangle', 830, t, t + 0.08);
  const og = ctx.createGain();
  hit(og.gain, t, v * 0.3, 0.001, 0.01);
  o.connect(og).connect(out);
}

function clap(e, out, t, ev) {
  const { ctx } = e;
  const v = ev.vel;
  const n = e.noiseSource(t, 0.32);
  const f = filterNode(ctx, 'bandpass', 1250, 1.1);
  const g = ctx.createGain();
  // Three quick slaps and a tail: several hands, none of them in time.
  g.gain.setValueAtTime(EPS, t);
  for (const [dt, a] of [[0, 2.4], [0.011, 2.1], [0.022, 2.25]]) {
    g.gain.setValueAtTime(v * a, t + dt);
    g.gain.setTargetAtTime(v * 0.2, t + dt + 0.001, 0.0035);
  }
  g.gain.setValueAtTime(v * 1.6, t + 0.033);
  g.gain.setTargetAtTime(0, t + 0.034, 0.045);
  n.connect(f).connect(g).connect(out);
}

function hat(e, out, t, ev, open = false) {
  const { ctx } = e;
  const v = ev.vel;
  const n = e.noiseSource(t, open ? 0.6 : 0.1);
  const f = filterNode(ctx, 'highpass', 7200, 0.9);
  const g = ctx.createGain();
  hit(g.gain, t, v * (open ? 0.55 : 0.8), 0.001, open ? 0.11 : 0.016);
  n.connect(f).connect(g).connect(out);
}

function shaker(e, out, t, ev) {
  const { ctx } = e;
  const n = e.noiseSource(t, 0.12);
  const f = filterNode(ctx, 'bandpass', 6200, 1.6);
  const g = ctx.createGain();
  hit(g.gain, t, ev.vel * 0.9, 0.012, 0.022);
  n.connect(f).connect(g).connect(out);
}

const TOMS = [0, 220, 155, 108];
function tom(e, out, t, ev) {
  const { ctx } = e;
  const f0 = TOMS[ev.tom] || 155;
  const o = osc(ctx, 'sine', f0, t, t + 0.45);
  o.frequency.exponentialRampToValueAtTime(f0 * 0.68, t + 0.18);
  const g = ctx.createGain();
  hit(g.gain, t, ev.vel * 0.75, 0.003, 0.11);
  o.connect(g).connect(out);
  const n = e.noiseSource(t, 0.05);
  const nf = filterNode(ctx, 'lowpass', 1800);
  const ng = ctx.createGain();
  hit(ng.gain, t, ev.vel * 0.15, 0.001, 0.012);
  n.connect(nf).connect(ng).connect(out);
}

function crash(e, out, t, ev) {
  const { ctx } = e;
  const n = e.noiseSource(t, 2.2);
  const f = filterNode(ctx, 'highpass', 4300, 0.6);
  const f2 = filterNode(ctx, 'peaking', 9000, 1);
  f2.gain.value = 5;
  const g = ctx.createGain();
  hit(g.gain, t, ev.vel * 0.5, 0.002, 0.5);
  n.connect(f).connect(f2).connect(g).connect(out);
}

function cowbell(e, out, t, ev) {
  const { ctx } = e;
  const v = ev.vel;
  const f = filterNode(ctx, 'bandpass', 1050, 1.3);
  const g = ctx.createGain();
  g.gain.setValueAtTime(EPS, t);
  g.gain.linearRampToValueAtTime(v * 0.55, t + 0.001);
  g.gain.setTargetAtTime(v * 0.14, t + 0.001, 0.012);
  g.gain.setTargetAtTime(0, t + 0.05, 0.08);
  for (const fr of [545, 815]) osc(ctx, 'square', fr, t, t + 0.5).connect(f);
  f.connect(g).connect(out);
}

function bells(e, out, t, ev) {
  const { ctx } = e;
  const v = ev.vel;
  const n = e.noiseSource(t, 0.25);
  const f = filterNode(ctx, 'bandpass', 7800, 3.5);
  const f2 = filterNode(ctx, 'highpass', 5000);
  const g = ctx.createGain();
  // A shake is four jingles close together.
  g.gain.setValueAtTime(EPS, t);
  [[0, 1], [0.016, 0.7], [0.034, 0.85], [0.055, 0.5]].forEach(([dt, a]) => {
    g.gain.setValueAtTime(v * 1.2 * a, t + dt);
    g.gain.setTargetAtTime(v * 0.03, t + dt + 0.001, 0.008);
  });
  g.gain.setTargetAtTime(0, t + 0.07, 0.03);
  n.connect(f).connect(f2).connect(g).connect(out);
}

// The orchestra hit: a whole orchestra, for a sixth of a second, sampled in a hurry.
function orch(e, out, t, ev) {
  const { ctx } = e;
  const v = ev.vel;
  const notes = ev.notes || [60, 67, 72, 76];
  const f = filterNode(ctx, 'lowpass', 5200, 1);
  f.frequency.setValueAtTime(5200, t);
  f.frequency.setTargetAtTime(1100, t + 0.02, 0.1);
  const g = ctx.createGain();
  hit(g.gain, t, v * 0.22, 0.006, 0.13);
  for (const m of notes) for (const d of [-7, 6]) osc(ctx, 'sawtooth', midiToFreq(m), t, t + 0.9, d).connect(f);
  f.connect(g).connect(out);
  const low = osc(ctx, 'sine', midiToFreq(notes[0] - 12), t, t + 0.8);
  const lg = ctx.createGain();
  hit(lg.gain, t, v * 0.45, 0.004, 0.16);
  low.connect(lg).connect(out);
  const n = e.noiseSource(t, 0.15);
  const nf = filterNode(ctx, 'bandpass', 900, 0.8);
  const ng = ctx.createGain();
  hit(ng.gain, t, v * 0.35, 0.002, 0.03);
  n.connect(nf).connect(ng).connect(out);
}

// ---------------------------------------------------------------------------------------------
// Bass.

const BASSES = {
  // Rubbery: a square with a squelchy filter, and a little boing at the front.
  rubber(e, out, t, ev, dur) {
    const { ctx } = e;
    const f0 = midiToFreq(ev.midi);
    const end = t + dur;
    const o = osc(ctx, 'square', f0, t, end + 0.25);
    const s = osc(ctx, 'sine', f0, t, end + 0.25);
    for (const x of [o, s]) { x.detune.setValueAtTime(70, t); x.detune.setTargetAtTime(0, t, 0.012); }
    const f = filterNode(ctx, 'lowpass', 300, 4);
    f.frequency.setValueAtTime(380 + 1900 * ev.vel, t);
    f.frequency.setTargetAtTime(330, t + 0.005, 0.06);
    const sg = gainNode(ctx, 0.9);
    const g = ctx.createGain();
    held(g.gain, t, ev.vel * 0.42, 0.004, end - 0.02, 0.025);
    o.connect(f).connect(g);
    s.connect(sg).connect(g);
    g.connect(out);
  },
  // A round sub bass, for ballads, where feelings live.
  sub(e, out, t, ev, dur) {
    const { ctx } = e;
    const f0 = midiToFreq(ev.midi);
    const end = t + dur;
    const s = osc(ctx, 'sine', f0, t, end + 0.4);
    const tri = osc(ctx, 'triangle', f0 * 2, t, end + 0.4);
    const tg = gainNode(ctx, 0.18);
    const f = filterNode(ctx, 'lowpass', 750);
    const g = ctx.createGain();
    held(g.gain, t, ev.vel * 0.6, 0.02, end - 0.03, 0.07);
    s.connect(f);
    tri.connect(tg).connect(f);
    f.connect(g).connect(out);
  },
  // The cheap keyboard's upright bass: a thumb on a rubber band.
  pluck(e, out, t, ev, dur) {
    const { ctx } = e;
    const f0 = midiToFreq(ev.midi);
    const stop = t + Math.min(dur + 0.2, 1.6);
    const tri = osc(ctx, 'triangle', f0, t, stop);
    const s = osc(ctx, 'sine', f0, t, stop);
    const f = filterNode(ctx, 'lowpass', 1300);
    const g = ctx.createGain();
    hit(g.gain, t, ev.vel * 0.55, 0.003, 0.32);
    g.gain.setTargetAtTime(0, t + dur, 0.05);
    tri.connect(f);
    s.connect(f);
    f.connect(g).connect(out);
  },
};

// ---------------------------------------------------------------------------------------------
// Pads: chords. ev.notes is a list of MIDI notes.

const PAD_PATCHES = {
  saw(e, out, t, ev, dur) {
    const { ctx } = e;
    const end = t + dur;
    const f = filterNode(ctx, 'lowpass', 1500, 0.6);
    const g = ctx.createGain();
    const level = 0.2 / Math.sqrt(ev.notes.length * 2);
    held(g.gain, t, ev.vel * level, 0.07, end, 0.14);
    for (const m of ev.notes) for (const d of [-8, 8]) osc(ctx, 'sawtooth', midiToFreq(m), t, end + 0.8, d + (e.rand() - 0.5) * 4).connect(f);
    f.connect(g).connect(out);
  },
  strings(e, out, t, ev, dur) {
    const { ctx } = e;
    const end = t + dur;
    const f = filterNode(ctx, 'lowpass', 2300, 0.5);
    const g = ctx.createGain();
    const level = 0.22 / Math.sqrt(ev.notes.length * 3);
    held(g.gain, t, ev.vel * level, 0.35, end, 0.3);
    const oscs = [];
    for (const m of ev.notes) for (const d of [-11, 0, 10]) {
      const o = osc(ctx, 'sawtooth', midiToFreq(m), t, end + 1.4, d);
      o.connect(f);
      oscs.push(o.detune);
    }
    vibrato(ctx, oscs, t, end, { rate: 4.8, depth: 7, delay: 0.2, grow: 0.6 });
    f.connect(g).connect(out);
  },
  // Short, bright chord stabs. Every eurodance song is legally required to have them.
  stab(e, out, t, ev, dur) {
    const { ctx } = e;
    const end = t + dur;
    const f = filterNode(ctx, 'lowpass', 900, 2);
    f.frequency.setValueAtTime(4200, t);
    f.frequency.setTargetAtTime(1000, t + 0.005, 0.06);
    const g = ctx.createGain();
    const level = 0.22 / Math.sqrt(ev.notes.length * 2);
    held(g.gain, t, ev.vel * level, 0.003, end - 0.01, 0.05);
    for (const m of ev.notes) for (const d of [-9, 9]) osc(ctx, 'sawtooth', midiToFreq(m), t, end + 0.35, d).connect(f);
    f.connect(g).connect(out);
  },
  // An electric piano with a glassy ping. Every ballad from a certain year had one.
  epiano(e, out, t, ev, dur) {
    const { ctx } = e;
    const end = t + dur;
    const stop = end + 0.9;
    const g = ctx.createGain();
    const level = 0.3 / Math.sqrt(ev.notes.length);
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(ev.vel * level, t + 0.003);
    g.gain.setTargetAtTime(ev.vel * level * 0.3, t + 0.003, 0.5);
    g.gain.setTargetAtTime(0, end, 0.16);
    for (const m of ev.notes) {
      const f0 = midiToFreq(m);
      const car = osc(ctx, 'sine', f0, t, stop);
      const mod = osc(ctx, 'sine', f0, t, stop);
      const idx = ctx.createGain();
      idx.gain.setValueAtTime(f0 * 2.2, t);
      idx.gain.setTargetAtTime(f0 * 0.35, t, 0.22);
      mod.connect(idx).connect(car.frequency);
      const tine = osc(ctx, 'sine', f0 * 14, t, t + 0.2);
      const tidx = ctx.createGain();
      hit(tidx.gain, t, f0 * 0.9, 0.001, 0.025);
      tine.connect(tidx).connect(car.frequency);
      car.connect(g);
    }
    g.connect(out);
  },
  // A cheap organ with the wobble button pressed.
  organ(e, out, t, ev, dur) {
    const { ctx } = e;
    const end = t + dur;
    const trem = gainNode(ctx, 0.75);
    const lfo = osc(ctx, 'sine', 6.2, t, end + 0.3);
    const depth = gainNode(ctx, 0.25);
    lfo.connect(depth).connect(trem.gain);
    const g = ctx.createGain();
    const level = 0.16 / Math.sqrt(ev.notes.length);
    held(g.gain, t, ev.vel * level, 0.012, end - 0.01, 0.04);
    for (const m of ev.notes) {
      const f0 = midiToFreq(m);
      [[1, 0.55], [2, 0.3], [3, 0.12]].forEach(([h, a]) => {
        const o = osc(ctx, 'sine', f0 * h, t, end + 0.3);
        const og = gainNode(ctx, a);
        o.connect(og).connect(trem);
      });
    }
    trem.connect(g).connect(out);
  },
};

// ---------------------------------------------------------------------------------------------
// Leads: one note at a time.

const LEADS = {
  // Two detuned saws, a square underneath, and far too much vibrato.
  saw(e, out, t, ev, dur) {
    const { ctx } = e;
    const f0 = midiToFreq(ev.midi);
    const end = t + dur;
    const stop = end + 0.3;
    const f = filterNode(ctx, 'lowpass', 4200, 1.2);
    const g = ctx.createGain();
    held(g.gain, t, ev.vel * 0.3, 0.012, end - 0.01, 0.04);
    const a = osc(ctx, 'sawtooth', f0, t, stop, -13);
    const b = osc(ctx, 'sawtooth', f0, t, stop, 12);
    const c = osc(ctx, 'square', f0 / 2, t, stop);
    const cg = gainNode(ctx, 0.35);
    a.connect(f); b.connect(f); c.connect(cg).connect(f);
    if (dur > 0.22) vibrato(ctx, [a.detune, b.detune, c.detune], t, end, { rate: 5.7, depth: 48, delay: 0.1, grow: 0.3 });
    f.connect(g).connect(out);
  },
  // Synth brass for fanfares: the filter swells open like someone taking a big breath.
  brass(e, out, t, ev, dur) {
    const { ctx } = e;
    const f0 = midiToFreq(ev.midi);
    const end = t + dur;
    const f = filterNode(ctx, 'lowpass', 500, 2);
    f.frequency.setValueAtTime(500, t);
    f.frequency.linearRampToValueAtTime(2800, t + 0.06);
    f.frequency.setTargetAtTime(1600, t + 0.06, 0.2);
    const g = ctx.createGain();
    held(g.gain, t, ev.vel * 0.3, 0.02, end - 0.01, 0.05);
    const a = osc(ctx, 'sawtooth', f0, t, end + 0.3, -6);
    const b = osc(ctx, 'sawtooth', f0, t, end + 0.3, 6);
    a.connect(f); b.connect(f);
    if (dur > 0.3) vibrato(ctx, [a.detune, b.detune], t, end, { rate: 5.5, depth: 22 });
    f.connect(g).connect(out);
  },
  // A steel drum, tuned by someone in a hurry. Every note is a little flat, and none the same.
  steel(e, out, t, ev, dur) {
    const { ctx } = e;
    const f0 = midiToFreq(ev.midi);
    const stop = t + Math.min(dur + 0.6, 1.5);
    const sour = -22 + (e.rand() - 0.5) * 26;
    const g = ctx.createGain();
    hit(g.gain, t, ev.vel * 0.36, 0.003, 0.28);
    g.gain.setTargetAtTime(0, t + dur + 0.15, 0.08);
    [[1, 1], [2, 0.55], [3, 0.22], [4.2, 0.08]].forEach(([h, a]) => {
      const o = osc(ctx, 'sine', f0 * h, t, stop, sour + 40);
      o.detune.setTargetAtTime(sour, t, 0.02);
      const og = gainNode(ctx, a);
      o.connect(og).connect(g);
    });
    const n = e.noiseSource(t, 0.03);
    const nf = filterNode(ctx, 'bandpass', 2600, 1.5);
    const ng = ctx.createGain();
    hit(ng.gain, t, ev.vel * 0.12, 0.001, 0.006);
    n.connect(nf).connect(ng).connect(out);
    g.connect(out);
  },
  // The vibraphone setting on a cheap keyboard, with the wobble left on.
  vibes(e, out, t, ev, dur) {
    const { ctx } = e;
    const f0 = midiToFreq(ev.midi);
    const stop = t + Math.min(dur + 1.2, 2.4);
    const trem = gainNode(ctx, 0.72);
    const lfo = osc(ctx, 'sine', 5.4, t, stop);
    const depth = gainNode(ctx, 0.28);
    lfo.connect(depth).connect(trem.gain);
    const g = ctx.createGain();
    hit(g.gain, t, ev.vel * 0.34, 0.002, 0.65);
    g.gain.setTargetAtTime(0, t + dur + 0.25, 0.2);
    const a = osc(ctx, 'sine', f0, t, stop);
    const b = osc(ctx, 'sine', f0 * 4, t, t + 0.6);
    const bg = ctx.createGain();
    hit(bg.gain, t, 0.22, 0.002, 0.12);
    a.connect(trem);
    b.connect(bg).connect(trem);
    trem.connect(g).connect(out);
  },
  // A trombone, played by a person who has heard of trombones.
  trombone(e, out, t, ev, dur) {
    const { ctx } = e;
    const f0 = midiToFreq(ev.midi);
    const end = t + dur;
    const o = osc(ctx, 'sawtooth', f0, t, end + 0.3, -70);
    o.detune.setTargetAtTime(0, t, 0.035);
    const f = filterNode(ctx, 'lowpass', 350, 3);
    f.frequency.setValueAtTime(350, t);
    f.frequency.linearRampToValueAtTime(1500, t + 0.07);
    f.frequency.setTargetAtTime(850, t + 0.07, 0.15);
    const g = ctx.createGain();
    held(g.gain, t, ev.vel * 0.42, 0.03, end - 0.02, 0.06);
    if (dur > 1.4) {
      // The last, saddest note: a slow wobble in the pitch and the tone.
      vibrato(ctx, [o.detune], t, end, { rate: 4, depth: 75, delay: 0.25, grow: 0.5 });
      const wob = osc(ctx, 'sine', 4, t, end + 0.3);
      const wg = gainNode(ctx, 320);
      wob.connect(wg).connect(f.frequency);
    } else if (dur > 0.5) {
      vibrato(ctx, [o.detune], t, end, { rate: 4.6, depth: 32 });
    }
    o.connect(f).connect(g).connect(out);
  },
};

// ---------------------------------------------------------------------------------------------
// The singer. A buzz (a sawtooth, and a little breath) goes through three band-pass filters set
// to the formants of a vowel. The filters glide from vowel to vowel. The pitch slides into each
// note, wobbles once it settles, and now and then sags a touch flat at the end.

const FORMANT_Q = [8, 10, 12];
const FORMANT_GAIN = [1, 1.25, 0.8];   // the upper formants get help, so "ee" is not mistaken for "oo"
const SING_BOOST = 1.5;              // so a note at full velocity peaks near 0.8

export function singer(e, out, t, ev, dur) {
  const { ctx } = e;
  const f0 = midiToFreq(ev.midi);
  const v = ev.vel;
  const spoken = !!ev.spoken;
  const onset = ev.onset;
  const cons = onset === 's' || onset === 'sh' || onset === 'h' ? 0.045 : onset === 't' ? 0.018 : 0;
  const tv = t + Math.min(cons, dur * 0.4);   // where the vowel starts
  const end = t + dur;
  const stop = end + 0.25;

  const src = osc(ctx, 'sawtooth', f0, t, stop);
  const from = ev.from != null ? midiToFreq(ev.from) : f0 * Math.pow(2, (spoken ? -0.5 : -1) / 12);
  src.frequency.setValueAtTime(from, t);
  src.frequency.setTargetAtTime(f0, tv, ev.glide || (ev.from != null ? 0.022 : 0.035));
  if (spoken) src.frequency.setTargetAtTime(f0 * 0.86, tv + (end - tv) * 0.45, 0.07);   // speech falls at the end of a word
  if (ev.flat) {
    src.detune.setValueAtTime(0, tv + (end - tv) * 0.45);
    src.detune.linearRampToValueAtTime(-ev.flat, end);
  }
  if (!spoken && dur > 0.28) vibrato(ctx, [src.detune], t, end, { rate: 5.3, depth: 32, delay: 0.14 + (tv - t), grow: Math.max(0.1, dur * 0.6) });

  const mix = ctx.createGain();
  src.connect(mix);
  const breath = e.noiseSource(t, dur + 0.25);
  const bg = gainNode(ctx, spoken ? 0.3 : 0.07);
  breath.connect(bg).connect(mix);

  const vowels = (ev.vowels && ev.vowels.length ? ev.vowels : ['uh']).map((name) => VOWELS[name] || VOWELS.uh);
  const sum = ctx.createGain();
  const span = Math.max(0.04, end - tv);
  for (let k = 0; k < 3; k++) {
    const bp = filterNode(ctx, 'bandpass', vowels[0][k], spoken ? FORMANT_Q[k] * 0.7 : FORMANT_Q[k]);
    if (onset === 'm') {
      // Lips closed first, so it hums: mmm-oo.
      bp.frequency.setValueAtTime(VOWELS.u[k] * 0.8, t);
      bp.frequency.setTargetAtTime(vowels[0][k], tv + 0.02, 0.025);
    } else bp.frequency.setValueAtTime(vowels[0][k], t);
    for (let i = 1; i < vowels.length; i++) {
      const at = tv + span * (0.22 + (0.55 * (i - 1)) / Math.max(1, vowels.length - 1));
      bp.frequency.setTargetAtTime(vowels[i][k], at, span * 0.1);
    }
    const fg = gainNode(ctx, FORMANT_GAIN[k] * SING_BOOST);
    mix.connect(bp).connect(fg).connect(sum);
  }
  const lp = filterNode(ctx, 'lowpass', 4800);
  const amp = ctx.createGain();
  const attack = onset === 'm' || onset === 'l' ? 0.05 : onset === 'd' ? 0.012 : 0.025;
  amp.gain.setValueAtTime(EPS, t);
  amp.gain.setValueAtTime(EPS, tv);
  amp.gain.linearRampToValueAtTime(v, tv + attack);
  const off = Math.max(tv + attack, end - 0.035);
  amp.gain.setValueAtTime(v, off);
  amp.gain.setTargetAtTime(0, off, 0.03);
  sum.connect(lp).connect(amp).connect(out);

  // Consonants: a hiss, a click, or a thump in front of the vowel.
  const CONS = {
    s: ['highpass', 5200, 0.7, 0.32], sh: ['bandpass', 2700, 1.4, 0.3], h: ['bandpass', 1500, 0.6, 0.12],
    t: ['highpass', 3200, 0.7, 0.38], d: ['lowpass', 900, 0.7, 0.3],
  };
  if (CONS[onset]) {
    const [type, fr, q, level] = CONS[onset];
    const len = Math.max(0.02, tv - t + 0.02);
    const n = e.noiseSource(t, len + 0.05);
    const nf = filterNode(ctx, type, fr, q);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(EPS, t);
    ng.gain.linearRampToValueAtTime(v * level, t + Math.min(0.012, len * 0.4));
    ng.gain.setTargetAtTime(0, t + len * 0.6, len * 0.25);
    n.connect(nf).connect(ng).connect(out);
  }
}

// ---------------------------------------------------------------------------------------------

const DRUM_KIT = {
  kick, snare, rim, clap, shaker, tom, crash, cowbell, bells, orch,
  hat: (e, out, t, ev) => hat(e, out, t, ev, false),
  ohat: (e, out, t, ev) => hat(e, out, t, ev, true),
};

export const PATCHES = { bass: Object.keys(BASSES), pad: Object.keys(PAD_PATCHES), lead: Object.keys(LEADS) };

// Plays one event from a score. dur is in seconds.
export function playEvent(e, out, t, ev, dur) {
  if (ev.part === 'bass') return (BASSES[ev.patch] || BASSES.rubber)(e, out, t, ev, dur);
  if (ev.part === 'pad') return (PAD_PATCHES[ev.patch] || PAD_PATCHES.saw)(e, out, t, ev, dur);
  if (ev.part === 'lead') return (LEADS[ev.patch] || LEADS.saw)(e, out, t, ev, dur);
  if (ev.part === 'vocal') return singer(e, out, t, ev, dur);
  const drum = DRUM_KIT[ev.part];
  if (drum) return drum(e, out, t, ev, dur);
  return undefined;
}

export const DRUM_PARTS = Object.keys(DRUM_KIT);
