// Measures a rendered sound: how loud, how even, whether it clips, and where its energy sits.
// Plain arithmetic on arrays of samples, so it runs in Node and in a page alike. This is how the
// music gets checked by something with no ears.

export const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);

// An in-place radix-2 FFT. re and im are Float64Arrays of a power-of-two length.
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

export const BANDS = { bass: [20, 250], mids: [250, 4000], highs: [4000, 16000] };

// channels: a list of Float32Arrays, one per channel. Returns plain numbers.
export function measure(channels, sampleRate, { window = 0.5, fftSize = 4096, skip = 0 } = {}) {
  const n = channels[0].length;
  const from = Math.min(n, Math.floor(skip * sampleRate));
  let peak = 0, sum = 0, sumSq = 0, clipped = 0;
  for (const ch of channels) {
    for (let i = from; i < n; i++) {
      const x = ch[i];
      const a = Math.abs(x);
      if (a > peak) peak = a;
      if (a >= 0.999) clipped++;
      sum += x;
      sumSq += x * x;
    }
  }
  const count = (n - from) * channels.length || 1;
  const rms = Math.sqrt(sumSq / count);
  const dc = sum / count;

  // Loudness over time, in windows.
  const w = Math.max(1, Math.floor(window * sampleRate));
  const windows = [];
  for (let s = from; s + w <= n; s += w) {
    let acc = 0;
    for (const ch of channels) for (let i = s; i < s + w; i++) acc += ch[i] * ch[i];
    windows.push(Math.sqrt(acc / (w * channels.length)));
  }
  const sorted = [...windows].sort((a, b) => a - b);
  const pick = (q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0);
  const silent = windows.filter((x) => db(x) < -50).length;

  // Where the energy sits: averaged power spectra of the first channel mixed with the second.
  const bands = { bass: 0, mids: 0, highs: 0 };
  let total = 0;
  const re = new Float64Array(fftSize), im = new Float64Array(fftSize);
  const hann = new Float64Array(fftSize);
  for (let i = 0; i < fftSize; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (fftSize - 1));
  const hop = fftSize * 2;
  for (let s = from; s + fftSize <= n; s += hop) {
    for (let i = 0; i < fftSize; i++) {
      let x = 0;
      for (const ch of channels) x += ch[s + i];
      re[i] = (x / channels.length) * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 1; k < fftSize / 2; k++) {
      const f = (k * sampleRate) / fftSize;
      const p = re[k] * re[k] + im[k] * im[k];
      total += p;
      for (const [name, [lo, hi]] of Object.entries(BANDS)) if (f >= lo && f < hi) bands[name] += p;
    }
  }
  const share = {};
  for (const name of Object.keys(bands)) share[name] = total > 0 ? bands[name] / total : 0;

  // How long until it goes quiet (for short sounds): the last sample above -60 dB.
  let tail = 0;
  for (const ch of channels) for (let i = n - 1; i >= 0; i--) if (Math.abs(ch[i]) > 0.001) { tail = Math.max(tail, i); break; }

  return {
    seconds: n / sampleRate,
    peak, peakDb: db(peak), clipped,
    rms, rmsDb: db(rms), dc,
    windowRmsDb: { min: db(pick(0)), p10: db(pick(0.1)), median: db(pick(0.5)), p90: db(pick(0.9)), max: db(pick(0.999)) },
    silentWindows: silent, windows: windows.length,
    bands: share,
    ringsFor: tail / sampleRate,
  };
}
