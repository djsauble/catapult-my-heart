// All the sound in the game: The Catapults' terrible songs, and the noises of a silly war.
// Everything is made by the Web Audio API as it plays. There are no audio files.
//
//   import { GameAudio, TRACKS } from './audio/audio.js';
//   const audio = new GameAudio();
//   audio.resume();                       // on the first key press or click
//   audio.setMusic('meadow');             // a key of TRACKS, or null for quiet
//   audio.setIntensity(0.7);              // how hot the fight is, 0 to 1
//   audio.sfx('coin', { volume, pan });
//   audio.onEvents(game.takeEvents(), { audible: (x, y) => true, game, panFor: (playerId) => 0 });
//   audio.setOptions({ music: true, sfx: true });
//   audio.nowPlaying();                   // { title, artist, lyric, lit, next, track, section }
//   audio.waiting                         // true while the browser has not let the sound start yet
//   audio.hush(true) / audio.hush(false)  // asleep while the page is hidden, and awake again
//
// The map songs and the hold music pick up where they left off when they come back. Any other
// song (the title, a win, a loss, or quiet) starts the next game's songs from the top.
//
// For checking with no ears: audio.renderTo(new OfflineAudioContext(2, 44100 * 30, 44100), 'meadow', 30)
// gives back a promise of the rendered AudioBuffer, the same every time.
//
// How the music is played: songs.js has the songs as data, score.js turns a song into notes for
// every sixteenth-note step, and a timer here wakes every 25 ms and schedules the notes that fall
// in the next 150 ms on the audio clock. The audio clock keeps perfect time; the timer only has to
// keep up.

import { TRACKS, TRACK_ORDER } from './songs.js';
import { scoreFor, songStep, lyricAt } from './score.js';
import { LAYERS, layerGains, mulberry32 } from './theory.js';
import { playEvent, makeNoise, makeImpulse, softClipCurve, gainNode, filterNode } from './instruments.js';
import { SFX, SFX_NAMES } from './sfx.js';
import { soundsFor, lookups, Throttle } from './events.js';

export { TRACKS, TRACK_ORDER, SFX_NAMES };

// Music sits under the sound effects, so a fight can be heard over the band.
export const MUSIC_LEVEL = 0.36;
export const SFX_LEVEL = 0.8;
const LOOKAHEAD = 0.15;          // seconds of music scheduled ahead of the clock
const LOOKAHEAD_HIDDEN = 1.2;    // a hidden tab's timer only wakes once a second
const TICK_MS = 25;

// How loud each layer sits in the band. Tuned by measuring renders (see tools/jukebox.html).
export const LAYER_LEVELS = {
  drums: 0.85, clap: 0.75, cowbell: 0.5, bells: 0.75, orch: 0.42, bass: 0.28, pad: 0.8, lead: 0.55, vocal: 0.94,
};
// How much of each layer goes to the reverb and the echo. The song's mix scales these.
const REVERB_SEND = { drums: 0.25, clap: 0.8, cowbell: 0.3, bells: 0.6, orch: 1, bass: 0, pad: 0.7, lead: 0.6, vocal: 0.7 };
const ECHO_SEND = { lead: 1, vocal: 0.55 };
const ALL_ON = Object.fromEntries(LAYERS.map((n) => [n, 1]));

// ---------------------------------------------------------------------------------------------
// The engine: the master chain, the reverb, the echo, and a shared buffer of noise. One for each
// audio context, live or offline.

export class Engine {
  constructor(ctx, { seed = 1 } = {}) {
    this.ctx = ctx;
    this.rand = mulberry32(seed);
    this.noise = makeNoise(ctx, 2, seed + 6);

    // Master: a rumble filter (and no DC), a limiter, and a soft clip that never reaches 1.
    this.master = gainNode(ctx, 1);
    const hp = filterNode(ctx, 'highpass', 24, 0.7);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    const trim = gainNode(ctx, 0.5);
    const clip = ctx.createWaveShaper();
    clip.curve = softClipCurve();
    clip.oversample = '2x';
    this.master.connect(hp).connect(limiter).connect(trim).connect(clip).connect(ctx.destination);
    this.limiter = limiter;

    this.music = gainNode(ctx, MUSIC_LEVEL);
    this.music.connect(this.master);
    this.sfx = gainNode(ctx, SFX_LEVEL);
    this.sfx.connect(this.master);

    // A hall for the band, which they cannot afford.
    this.reverbIn = gainNode(ctx, 1);
    const verb = ctx.createConvolver();
    verb.buffer = makeImpulse(ctx, 2.2, seed + 10);
    const verbOut = gainNode(ctx, 0.9);
    this.reverbIn.connect(verb).connect(verbOut).connect(this.music);

    // An echo, a dotted eighth long, for the lead and the singer. It is very 1987.
    this.echoIn = gainNode(ctx, 1);
    this.echo = ctx.createDelay(2);
    this.echo.delayTime.value = 0.36;
    const echoTone = filterNode(ctx, 'lowpass', 2600);
    const feedback = gainNode(ctx, 0.32);
    const echoOut = gainNode(ctx, 0.8);
    this.echoIn.connect(this.echo).connect(echoTone).connect(echoOut).connect(this.music);
    echoTone.connect(feedback).connect(this.echo);
  }

  // A burst of the shared noise, from a random place in it, so no two hats are the same hat.
  noiseSource(t, dur) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const room = Math.max(0, this.noise.duration - dur - 0.05);
    src.start(t, this.rand() * room, dur + 0.02);
    return src;
  }

  setLevel(which, on, when = this.ctx.currentTime) {
    const param = (which === 'music' ? this.music : this.sfx).gain;
    const level = which === 'music' ? MUSIC_LEVEL : SFX_LEVEL;
    param.cancelScheduledValues(when);
    param.setTargetAtTime(on ? level : 0, when, 0.04);
  }
}

// ---------------------------------------------------------------------------------------------
// One song, playing. It owns a gain for each layer, so the intensity can fade layers in and out.

export class SongPlayer {
  // from: the step of the score to begin at (a bar's first step), so a song can pick up where it was.
  constructor(engine, track, { at = engine.ctx.currentTime, intensity = 1, stats = null, only = null, from = 0 } = {}) {
    const { ctx } = engine;
    this.engine = engine;
    this.only = only;        // a list of layers to solo, for measuring one part of the band
    this.track = track;
    this.score = scoreFor(track);
    this.next = Math.max(0, Math.floor(from) || 0);   // the next step, counted from the start, still to be scheduled
    this.start = at - this.next * this.score.stepDur;
    this.stats = stats;
    this.muted = false;
    this.out = gainNode(ctx, (track.mix && track.mix.level) ?? 1);
    this.out.connect(engine.music);
    this.reverb = (track.mix && track.mix.reverb) ?? 0.2;
    this.echo = (track.mix && track.mix.echo) ?? 0.1;
    this.layers = {};
    this.steadyLayers = {};
    this.sends = [];
    for (const name of LAYERS) this.layers[name] = this.wire(gainNode(ctx, 0), name);
    engine.echo.delayTime.setValueAtTime(this.score.stepDur * 3, Math.max(at, ctx.currentTime));
    this.gains = {};
    this.setIntensity(intensity, true);
  }

  // Joins a layer's gain to the song's output, and to the hall and the echo as that layer likes.
  wire(g, name) {
    const { engine } = this;
    g.connect(this.out);
    if (this.reverb && REVERB_SEND[name]) {
      const send = gainNode(engine.ctx, this.reverb * REVERB_SEND[name]);
      g.connect(send).connect(engine.reverbIn);
      this.sends.push(send);
    }
    if (this.echo && ECHO_SEND[name]) {
      const send = gainNode(engine.ctx, this.echo * ECHO_SEND[name]);
      g.connect(send).connect(engine.echoIn);
      this.sends.push(send);
    }
    return g;
  }

  // A second way out for a layer, at its full level whatever the heat. Spoken lines and featured
  // parts go this way. Made the first time it is needed.
  steady(name) {
    return this.steadyLayers[name] || (this.steadyLayers[name] = this.wire(gainNode(this.engine.ctx, LAYER_LEVELS[name] ?? 1), name));
  }

  setIntensity(x, now = false) {
    const want = { ...(this.track.followsIntensity ? layerGains(x) : ALL_ON) };
    if (this.only) for (const name of LAYERS) if (!this.only.includes(name)) want[name] = 0;
    const t = this.engine.ctx.currentTime;
    for (const name of LAYERS) {
      const param = this.layers[name].gain;
      const target = LAYER_LEVELS[name] * want[name];
      if (now) param.setValueAtTime(target, t);
      else { param.cancelScheduledValues(t); param.setTargetAtTime(target, t, 0.6); }
      this.gains[name] = want[name];
    }
  }

  // Schedules every step that starts before `until` (in audio-clock seconds).
  scheduleUntil(until, now = -Infinity) {
    const sd = this.score.stepDur;
    // Fell far behind (a frozen tab, a breakpoint): skip ahead rather than play a pile of notes at once.
    const behind = Math.floor((now - this.start) / sd) - this.next;
    if (behind > 8) {
      this.next += behind;
      if (this.stats) this.stats.behind++;
    }
    while (this.start + this.next * sd < until) {
      this.playStep(this.next, now);
      this.next++;
    }
  }

  playStep(abs, now = -Infinity) {
    const score = this.score;
    const sd = score.stepDur;
    let t = this.start + abs * sd;
    if (abs % 2 === 1) t += score.swing * sd;
    if (t < now - 0.01) { if (this.stats) this.stats.late++; return; }
    if (this.muted || this.stopped) return;
    const events = score.events[songStep(score, abs)];
    for (const ev of events) {
      if (ev.spoken || ev.feature) {
        // These do not wait for the fight to heat up. They are the jokes.
        if (this.only && !this.only.includes(ev.layer)) continue;
        playEvent(this.engine, this.steady(ev.layer), t, ev, ev.dur * sd);
        if (this.stats) this.stats.notes++;
        continue;
      }
      const g = this.gains[ev.layer];
      if (!(g > 0.01)) continue;
      let note = ev;
      if (ev.double) {
        // The lead doubles the singer out front when the singer is out, and backs off when they are in.
        const vel = ev.vel * (1 - 0.7 * (this.gains.vocal || 0));
        if (vel < 0.05) continue;
        note = { ...ev, vel };
      }
      playEvent(this.engine, this.layers[ev.layer], t, note, ev.dur * sd);
      if (this.stats) this.stats.notes++;
    }
  }

  // The song's place, in steps from its start, at a time on the audio clock.
  stepAt(time) {
    return (time - this.start) / this.score.stepDur;
  }

  stop(at, fade = 0.35) {
    this.stopped = true;
    const tau = Math.max(0.01, fade / 3);
    this.out.gain.cancelScheduledValues(at);
    this.out.gain.setTargetAtTime(0, at, tau);
    for (const s of this.sends) { s.gain.cancelScheduledValues(at); s.gain.setTargetAtTime(0, at, tau); }
  }

  disconnect() {
    this.out.disconnect();
    for (const g of Object.values(this.layers)) g.disconnect();
    for (const g of Object.values(this.steadyLayers)) g.disconnect();
    for (const s of this.sends) s.disconnect();
  }
}

// ---------------------------------------------------------------------------------------------
// Songs that pick up where they left off when they come back: the map songs and the hold music.
// Round after round, a family hears the whole song, key changes and all, and not the same two
// minutes ten times. Any other song means a new game, so the places are forgotten.

export const picksUp = (id) => !!id && !!TRACKS[id] && (!!TRACKS[id].followsIntensity || id === 'shop');

// The step to begin at, for a song stopped `place` steps in: the top of the next bar, or of the
// bar it was in if it had barely started it.
export function resumeStep(score, place) {
  if (!(place > 0)) return 0;
  const s = songStep(score, place);
  const bar = score.bars[score.barOf[s]];
  const next = place - Math.floor(place) + s - bar.start <= 1 ? bar.start : bar.start + bar.steps;
  return next >= score.totalSteps ? score.loopStep : next;
}

export class GameAudio {
  constructor({ seed = 1 } = {}) {
    this.seed = seed;
    this.ctx = null;
    this.engine = null;
    this.player = null;
    this.trackId = null;
    this.places = {};          // track id -> steps in, for songs that pick up where they left off
    this.hushed = false;       // put to sleep by hush(), for a hidden page
    this.intensity = 1;
    this.options = { music: true, sfx: true };
    this.throttle = new Throttle();
    this.timer = null;
    this.offline = false;
    this.rand = mulberry32(seed + 99);
    this.stats = { ticks: 0, notes: 0, late: 0, behind: 0, sfx: 0, sfxSkipped: 0, errors: 0, tracks: 0 };
  }

  // Sets up sound on an audio context: the one given (live or offline), or a new live one.
  init(ctx) {
    if (this.ctx) return this;
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return this;   // no Web Audio here (Node, or a very old browser): stay quiet
      ctx = new AC({ latencyHint: 'interactive' });
    }
    this.ctx = ctx;
    this.offline = typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
    this.engine = new Engine(ctx, { seed: this.seed });
    if (!this.options.music) this.engine.setLevel('music', false, 0);
    if (!this.options.sfx) this.engine.setLevel('sfx', false, 0);
    if (this.trackId) this._play(this.trackId);
    if (!this.offline) this._startTimer();
    return this;
  }

  // Call from a key press or click: browsers only let sound start after one.
  resume() {
    if (!this.ctx) this.init();
    if (!this.ctx || this.offline) return Promise.resolve(!!this.ctx);
    if (this.hushed) return Promise.resolve(false);
    if (this.ctx.state === 'running') return Promise.resolve(true);
    return this.ctx.resume().then(() => { this._tick(); return true; }, () => false);
  }

  // True while there is sound to hear but the browser has not let it start yet. Browsers wait for
  // a key press, a click, or a tap. A gamepad button does not count, so on a couch with only
  // gamepads the band waits for somebody to touch the keyboard or the mouse. The title page says so.
  get waiting() {
    if (this.offline || this.hushed) return false;
    if (!this.options.music && !this.options.sfx) return false;
    if (!this.ctx) return !!(globalThis.AudioContext || globalThis.webkitAudioContext);
    return this.ctx.state !== 'running';
  }

  // Puts the band to sleep while the page is hidden, and wakes it after. hush(true) then hush(false).
  // Waking needs no new key press: the page already had one.
  hush(on) {
    on = !!on;
    if (on === this.hushed) return;
    this.hushed = on;
    if (!this.ctx || this.offline) return;
    if (on && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
    else if (!on && this.ctx.state === 'suspended') this.ctx.resume().then(() => this._tick(), () => {});
  }

  setMusic(id) {
    if (id === undefined) id = null;
    if (id !== null && !TRACKS[id]) {
      console.warn(`The Catapults do not know a song called "${id}".`);
      id = null;
    }
    if (id === this.trackId) return;
    this.trackId = id;
    if (this.ctx) this._play(id);
  }

  setIntensity(x) {
    this.intensity = Math.min(1, Math.max(0, Number(x) || 0));
    if (this.player) this.player.setIntensity(this.intensity);
  }

  setOptions({ music, sfx } = {}) {
    if (typeof music === 'boolean') {
      this.options.music = music;
      if (this.engine) this.engine.setLevel('music', music);
      if (this.player) this.player.muted = !music;
    }
    if (typeof sfx === 'boolean') {
      this.options.sfx = sfx;
      if (this.engine) this.engine.setLevel('sfx', sfx);
    }
  }

  // Plays one sound effect now (or `at` a time on the audio clock). Returns true if it played.
  sfx(name, { volume = 1, pan = 0, at } = {}) {
    if (!this.ctx || !this.options.sfx) return false;
    const recipe = SFX[name];
    if (!recipe) { console.warn(`No sound called "${name}".`); return false; }
    if (!this.offline && this.ctx.state !== 'running') return false;   // it would only pile up
    const t = at ?? this.ctx.currentTime + 0.005;
    if (!this.throttle.allow(name, t)) { this.stats.sfxSkipped++; return false; }
    const { ctx } = this;
    const g = gainNode(ctx, Math.max(0, Math.min(2, volume)));
    let out = g;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      out = p;
    }
    out.connect(this.engine.sfx);
    const seconds = recipe(this.engine, g, t, { rate: 1 + (this.rand() - 0.5) * 0.09 }) || 0.3;
    this.throttle.started(name, t, seconds);
    this.stats.sfx++;
    // Tidy the little chain away once the sound has rung out.
    if (!this.offline) setTimeout(() => { try { out.disconnect(); g.disconnect(); } catch { /* gone */ } }, (seconds + 0.5) * 1000);
    return true;
  }

  // Plays the sounds for a frame's worth of game events. audible(x, y) says whether a human can
  // see that spot: true, false, or a number from 0 to 1. Pass the game, too, so march horns know
  // whose faction is marching, so bots do not set off the alarms meant for people, and so a hex
  // that makes a frog can say ribbit.
  // `at` plays them at a set time on the audio clock instead of now (for offline renders). A sound
  // that says `delay` (events.js) plays that many seconds after.
  // panFor(playerId) gives a pan from -1 to 1 for that person's own news (their alarm, their
  // refusal, their recruit), so on a couch each person hears their trouble on their own side.
  onEvents(events, { audible = null, game = null, at, panFor = null } = {}) {
    if (!this.ctx || !this.options.sfx || !events || !events.length) return;
    const look = lookups(game);
    for (const ev of events) {
      // Most events say where they happened. A zap says where it went, so use that.
      const x = typeof ev.x === 'number' ? ev.x : ev.toX, y = typeof ev.y === 'number' ? ev.y : ev.toY;
      for (const s of soundsFor(ev, look)) {
        let volume = s.volume;
        let pan = 0;
        if (s.where !== 'ui' && audible && typeof x === 'number' && typeof y === 'number') {
          const a = audible(x, y);
          const level = a === true ? 1 : typeof a === 'number' ? Math.max(0, Math.min(1, a)) : 0;
          if (level <= 0) {
            if (s.where !== 'near') continue;
            volume *= 0.3;   // hushed, not skipped: big news from off-screen
          } else volume *= level;
        }
        if (s.where === 'world') pan = (this.rand() - 0.5) * 0.5;
        if (s.who != null && panFor) {
          const p = Number(panFor(s.who));
          if (Number.isFinite(p)) pan = p;
        }
        // A sound that comes a moment after its event (the scuffle behind a dungeon door) is put
        // on the audio clock that much later. The throttle counts it from when it will start.
        const when = s.delay > 0 ? (at ?? this.ctx.currentTime + 0.005) + s.delay : at;
        this.sfx(s.name, { volume, pan, at: when });
      }
    }
  }

  // What the band is playing, and the line being sung right now (or '' between lines).
  // lit is how many characters of the line have been sung, for karaoke. next is the line after.
  nowPlaying() {
    const track = this.trackId ? TRACKS[this.trackId] : null;
    if (!track) return { title: '', artist: '', lyric: '', lit: 0, next: '', track: null, section: null };
    const out = { title: track.title, artist: track.artist, lyric: '', lit: 0, next: '', track: this.trackId, section: null };
    const score = scoreFor(track);
    const pos = this.player && this.ctx ? this.player.stepAt(this.ctx.currentTime) : -1;
    if (pos >= 0) {
      const { line, lit, next } = lyricAt(score, pos);
      out.lyric = line;
      out.lit = lit;
      out.next = next;
      out.section = score.bars[score.barOf[songStep(score, pos)]].section;
    } else {
      out.next = (score.lyrics[0] && score.lyrics[0].line) || '';
    }
    return out;
  }

  // Schedules music on an offline context up to a time, by hand (the live timer does this itself).
  scheduleTo(seconds) {
    if (this.player) this.player.scheduleUntil(seconds);
  }

  // Renders a song into an OfflineAudioContext, from its start, with nothing else playing.
  // Same input, same output, every time. Resolves to the AudioBuffer.
  // only: a list of layers to solo (see LAYERS in theory.js).
  renderTo(offlineCtx, trackId, seconds, { intensity = 1, seed = this.seed, only = null } = {}) {
    if (!TRACKS[trackId]) return Promise.reject(new Error(`No track called "${trackId}"`));
    const engine = new Engine(offlineCtx, { seed });
    const player = new SongPlayer(engine, TRACKS[trackId], { at: 0, intensity, only });
    const length = offlineCtx.length / offlineCtx.sampleRate;
    player.scheduleUntil(Math.min(seconds ?? length, length));
    return offlineCtx.startRendering();
  }

  // The same, for one sound effect.
  renderSfxTo(offlineCtx, name, { volume = 1, seed = this.seed } = {}) {
    if (!SFX[name]) return Promise.reject(new Error(`No sound called "${name}"`));
    const engine = new Engine(offlineCtx, { seed });
    const g = gainNode(offlineCtx, volume);
    g.connect(engine.sfx);
    SFX[name](engine, g, 0.01, { rate: 1 });
    return offlineCtx.startRendering();
  }

  // Stops everything and lets the audio context go.
  dispose() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.player) this.player.disconnect();
    this.player = null;
    if (this.ctx && !this.offline && this.ctx.close) this.ctx.close().catch(() => {});
    this.ctx = null;
    this.engine = null;
  }

  // ---- inside

  _play(id) {
    const now = this.ctx.currentTime;
    const old = this.player;
    if (old) {
      if (picksUp(old.track.id)) this.places[old.track.id] = old.stepAt(now);
      const quick = id === 'win' || id === 'lose';
      old.stop(now, quick ? 0.12 : 0.4);
      if (!this.offline) setTimeout(() => old.disconnect(), 2500);
    }
    if (!picksUp(id)) this.places = {};
    this.player = null;
    if (!id) return;
    const at = this.offline ? now : now + (old ? 0.18 : 0.06);
    const from = resumeStep(scoreFor(TRACKS[id]), this.places[id]);
    this.player = new SongPlayer(this.engine, TRACKS[id], { at, intensity: this.intensity, stats: this.stats, from });
    this.player.muted = !this.options.music;
    this.stats.tracks++;
    if (!this.offline) this._tick();
  }

  _startTimer() {
    if (this.timer || typeof setInterval !== 'function') return;
    this.timer = setInterval(() => this._tick(), TICK_MS);
  }

  _tick() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.player) return;
    try {
      this.stats.ticks++;
      const hidden = typeof document !== 'undefined' && document.hidden;
      const now = this.ctx.currentTime;
      this.player.scheduleUntil(now + (hidden ? LOOKAHEAD_HIDDEN : LOOKAHEAD), now);
    } catch (err) {
      // The band plays on. Say so once, not forty times a second.
      if (!this.stats.errors++) console.error('The music tripped over something:', err);
    }
  }
}
