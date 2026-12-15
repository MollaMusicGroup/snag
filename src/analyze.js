/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// Audio analysis on mono Float32 PCM: real bandwidth (lossy-encode detection), tempo (BPM) and musical key.

function fftPow(re, im) { // in-place radix-2 FFT; returns nothing, re/im overwritten
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

const hann = n => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));

function spectrumFrames(pcm, n, hop, maxFrames, cb) {
  const win = hann(n), re = new Float64Array(n), im = new Float64Array(n);
  const total = Math.floor((pcm.length - n) / hop);
  const step = Math.max(1, Math.floor(total / maxFrames));
  for (let f = 0; f < total; f += step) {
    const off = f * hop;
    for (let i = 0; i < n; i++) { re[i] = pcm[off + i] * win[i]; im[i] = 0; }
    fftPow(re, im);
    cb(re, im, f);
  }
}

/** Highest frequency that still carries real signal. Lossy encoders cut everything above a brick-wall. */
export function bandwidth(pcm, rate) {
  const n = 4096, half = n / 2, sum = new Float64Array(half);
  let frames = 0;
  spectrumFrames(pcm, n, n, 400, (re, im) => {
    let e = 0; for (let i = 0; i < half; i++) e += re[i] * re[i] + im[i] * im[i];
    if (e < 1e-6) return;                          // skip silence
    for (let i = 0; i < half; i++) sum[i] += re[i] * re[i] + im[i] * im[i];
    frames++;
  });
  if (!frames) return null;
  const db = Array.from(sum, v => 10 * Math.log10(v / frames + 1e-20));
  // smooth over ~100 Hz
  const w = Math.max(1, Math.round(100 / (rate / n)));
  const sm = db.map((_, i) => { let a = 0, c = 0; for (let k = Math.max(0, i - w); k <= Math.min(half - 1, i + w); k++) { a += db[k]; c++; } return a / c; });
  const peak = Math.max(...sm.slice(Math.round(200 / (rate / n)), Math.round(4000 / (rate / n))));
  // first bin from the top that is within 60 dB of the music's level
  let cut = half - 1;
  while (cut > 0 && sm[cut] < peak - 60) cut--;
  // brick-wall test: how far does the level fall in the 600 Hz just above the cut-off?
  const span = Math.round(600 / (rate / n));
  const below = sm[Math.max(0, cut - span)], above = sm[Math.min(half - 1, cut + span)];
  const drop = below - above;
  return { hz: Math.round(cut * rate / n), cliffDb: Math.round(drop), nyquist: rate / 2 };
}

export function verdict(bw, codec = '', ext = '') {
  if (!bw) return { label: 'Not enough signal to judge', level: 'unknown' };
  const k = bw.hz / 1000;
  const lossless = /flac|wav|pcm|alac/i.test(codec + ' ' + ext);
  const cliff = bw.cliffDb >= 25 && bw.hz < bw.nyquist - 700;   // sharp wall well below the top = an encoder's low-pass
  const upscaled = lossless && cliff ? ' — this "lossless" file was made from a lossy source' : '';
  if (!cliff && k >= 19.5) return { label: 'Full range, natural roll-off — consistent with a lossless source', level: 'good' };
  if (k >= 19.5) return { label: 'Lossy encode with a high cut-off (typical of 256–320 kbps)' + upscaled, level: lossless ? 'warn' : 'good' };
  if (k >= 17.5) return { label: 'Lossy, around 192 kbps class' + upscaled, level: 'warn' };
  if (k >= 15.5) return { label: 'Lossy, around 128 kbps class (typical of streaming / YouTube)' + upscaled, level: 'warn' };
  return { label: 'Low quality (under 128 kbps)' + upscaled, level: 'bad' };
}

/** Tempo from spectral-flux onsets + autocorrelation, 70–180 BPM, folded toward 90–160. */
export function tempo(pcm, rate) {
  const n = 1024, hop = 512, half = n / 2;
  const limit = Math.min(pcm.length, rate * 150);
  const view = pcm.subarray(0, limit);
  let prev = new Float64Array(half);
  const flux = [];
  spectrumFrames(view, n, hop, Infinity, (re, im) => {
    let f = 0;
    for (let i = 1; i < half; i++) {
      const m = Math.log1p(Math.hypot(re[i], im[i]) * 100);
      const d = m - prev[i]; if (d > 0) f += d; prev[i] = m;
    }
    flux.push(f);
  });
  if (flux.length < 200) return null;
  // remove slow trend
  const env = flux.map((v, i) => { let a = 0, c = 0; for (let k = Math.max(0, i - 8); k <= Math.min(flux.length - 1, i + 8); k++) { a += flux[k]; c++; } return Math.max(0, v - a / c); });
  const fps = rate / hop;
  let best = 0, bestLag = 0;
  const minLag = Math.floor(fps * 60 / 180), maxLag = Math.ceil(fps * 60 / 70);
  const score = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0; for (let i = lag; i < env.length; i++) s += env[i] * env[i - lag];
    const bpm = 60 * fps / lag;
    s *= Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);   // gentle preference for common tempi
    score[lag] = s;
    if (s > best) { best = s; bestLag = lag; }
  }
  // parabolic refinement
  const a = score[bestLag - 1] || 0, b = score[bestLag], c = score[bestLag + 1] || 0;
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  let bpm = 60 * fps / (bestLag + (isFinite(shift) ? shift : 0));
  return Math.round(bpm * 10) / 10;
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const CAMELOT_MAJ = { C: '8B', G: '9B', D: '10B', A: '11B', E: '12B', B: '1B', 'F#': '2B', 'C#': '3B', 'G#': '4B', 'D#': '5B', 'A#': '6B', F: '7B' };
const CAMELOT_MIN = { A: '8A', E: '9A', B: '10A', 'F#': '11A', 'C#': '12A', 'G#': '1A', 'D#': '2A', 'A#': '3A', F: '4A', C: '5A', G: '6A', D: '7A' };

function corr(a, b) {
  const ma = a.reduce((x, y) => x + y) / 12, mb = b.reduce((x, y) => x + y) / 12;
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return n / Math.sqrt(da * db || 1);
}

/** Key by Krumhansl–Schmuckler profile matching on a chromagram (55 Hz – 2 kHz). */
export function musicalKey(pcm, rate) {
  const n = 8192, half = n / 2, chroma = new Float64Array(12);
  const limit = Math.min(pcm.length, rate * 180);
  const map = new Int8Array(half).fill(-1);
  for (let i = 1; i < half; i++) {
    const f = i * rate / n;
    if (f < 55 || f > 2000) continue;
    map[i] = ((Math.round(12 * Math.log2(f / 440)) + 9) % 12 + 12) % 12;
  }
  spectrumFrames(pcm.subarray(0, limit), n, n / 2, 300, (re, im) => {
    for (let i = 1; i < half; i++) if (map[i] >= 0) chroma[map[i]] += Math.hypot(re[i], im[i]);
  });
  if (chroma.every(v => v === 0)) return null;
  let best = { r: -2 };
  for (let t = 0; t < 12; t++) {
    const rot = Array.from({ length: 12 }, (_, i) => chroma[(i + t) % 12]);
    const rM = corr(rot, MAJOR), rm = corr(rot, MINOR);
    if (rM > best.r) best = { r: rM, tonic: NOTES[t], mode: 'major' };
    if (rm > best.r) best = { r: rm, tonic: NOTES[t], mode: 'minor' };
  }
  const key = `${best.tonic} ${best.mode}`;
  const camelot = (best.mode === 'major' ? CAMELOT_MAJ : CAMELOT_MIN)[best.tonic];
  return { key, camelot, confidence: Math.round(best.r * 100) / 100 };
}
