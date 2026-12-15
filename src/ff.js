/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// FFmpeg (WebAssembly) helpers: muxing, audio extraction and conversion.
import { FFmpeg } from './lib/ffmpeg/index.js';

let ffPromise = null, queue = Promise.resolve();
const logs = [];
let onProgress = null;

function load() {
  if (!ffPromise) {
    const ff = new FFmpeg();
    ff.on('log', ({ message }) => { logs.push(message); if (logs.length > 400) logs.shift(); });
    ff.on('progress', ({ progress }) => onProgress?.(Math.max(0, Math.min(1, progress))));
    ffPromise = ff.load({
      coreURL: chrome.runtime.getURL('lib/ffmpeg-core/ffmpeg-core.js'),
      wasmURL: chrome.runtime.getURL('lib/ffmpeg-core/ffmpeg-core.wasm')
    }).then(() => ff, e => { ffPromise = null; throw e; });
  }
  return ffPromise;
}

/** Kill a running conversion (used on cancel). */
export async function abortFF() {
  if (!ffPromise) return;
  const p = ffPromise; ffPromise = null;
  try { (await p).terminate(); } catch {}
}

// one FFmpeg job at a time; if the WebAssembly instance crashes, start a fresh one and retry once
const CRASH = /memory access out of bounds|RuntimeError|unreachable|Aborted|index out of bounds|called after terminate/i;
function exclusive(fn) {
  const guarded = async () => {
    try { return await fn(); }
    catch (e) {
      if (!CRASH.test(String(e?.message || e))) throw e;
      await abortFF();
      return fn();
    }
  };
  const run = queue.then(guarded, guarded);
  queue = run.catch(() => {});
  return run;
}

async function exec(ff, args) {
  logs.length = 0;
  const code = await ff.exec(args);
  if (code !== 0) {
    const tail = logs.filter(l => !/^\s*(frame=|size=|Press \[q\])/.test(l)).slice(-4).join(' | ');
    throw new Error('FFmpeg failed: ' + (tail || 'exit ' + code));
  }
}

async function probe(ff, file) {
  logs.length = 0;
  // decode nothing (-t 0) into the null muxer so FFmpeg exits cleanly — an error exit can corrupt the wasm heap
  try { await ff.exec(['-hide_banner', '-i', file, '-t', '0', '-f', 'null', 'probe.null']); } catch {}
  const text = logs.join('\n');
  const a = text.match(/Stream #\d+:\d+(?:\[[^\]]*\])?(?:\([^)]*\))?: Audio: (\w+)/);
  const v = text.match(/Stream #\d+:\d+(?:\[[^\]]*\])?(?:\([^)]*\))?: Video: (\w+)/);
  return { audio: a?.[1] || null, video: v?.[1] || null };
}

const ORIGINAL_EXT = { opus: 'opus', aac: 'm4a', mp3: 'mp3', vorbis: 'ogg', flac: 'flac', alac: 'm4a', pcm_s16le: 'wav', pcm_s24le: 'wav', pcm_f32le: 'wav' };

function tagArgs(meta) {
  const a = [];
  if (meta.title) a.push('-metadata', `title=${meta.title}`);
  if (meta.artist) a.push('-metadata', `artist=${meta.artist}`);
  if (meta.comment) a.push('-metadata', `comment=${meta.comment}`);
  if (meta.date) a.push('-metadata', `date=${meta.date}`);
  if (meta.bpm) a.push('-metadata', `TBPM=${Math.round(meta.bpm)}`, '-metadata', `bpm=${Math.round(meta.bpm)}`);
  if (meta.key) a.push('-metadata', `TKEY=${meta.key}`, '-metadata', `initialkey=${meta.key}`);
  return a;
}

/**
 * Produce an audio file from any media input.
 * format: 'original' (stream copy, best quality) | 'wav' | 'flac' | 'mp3'
 * Conversions are always 44.1 kHz / 16-bit; MP3 is 320 kbps CBR.
 */
const trimIn = t => t ? [...(t.ss > 0 ? ['-ss', String(t.ss)] : []), ...(t.to ? ['-to', String(t.to)] : [])] : [];

export function makeAudio(input, { format = 'original', meta = {}, cover = null, inExt = 'bin', progress, trim = null } = {}) {
  return exclusive(async () => {
    const ff = await load();
    const inName = 'in.' + inExt;
    await ff.writeFile(inName, input);
    onProgress = progress;
    try {
      const pr = await probe(ff, inName);
      if (!pr.audio) throw new Error('This file has no audio track');
      let ext, codec;
      if (format === 'original') {
        ext = ORIGINAL_EXT[pr.audio] || 'mka';
        codec = ['-c:a', 'copy'];
      } else if (format === 'wav') {
        ext = 'wav'; codec = ['-c:a', 'pcm_s16le', '-ar', '44100', '-sample_fmt', 's16'];
      } else if (format === 'flac') {
        ext = 'flac'; codec = ['-c:a', 'flac', '-ar', '44100', '-sample_fmt', 's16', '-compression_level', '8'];
      } else if (format === 'mp3') {
        ext = 'mp3'; codec = ['-c:a', 'libmp3lame', '-ar', '44100', '-b:a', '320k', '-id3v2_version', '3'];
      } else throw new Error('Unknown format ' + format);

      const outName = 'out.' + ext;
      const canCover = cover && ['mp3', 'flac', 'm4a'].includes(ext);
      const base = ['-hide_banner', '-y', ...trimIn(trim), '-i', inName];
      const resample = format === 'original' ? [] : ['-af', 'aresample=44100:resampler=swr:filter_size=64:dither_method=triangular'];
      const tags = tagArgs(meta);
      if (canCover) {
        await ff.writeFile('cover.img', cover);
        try {
          await exec(ff, [...base, '-i', 'cover.img', '-map', '0:a:0', '-map', '1:v:0', ...codec, ...resample,
            '-c:v', 'mjpeg', '-vf', 'scale=min(iw\\,1200):-2', '-disposition:v:0', 'attached_pic',
            '-metadata:s:v', 'title=Album cover', '-metadata:s:v', 'comment=Cover (front)', ...tags, outName]);
        } catch {
          await exec(ff, [...base, '-map', '0:a:0', '-vn', ...codec, ...resample, ...tags, outName]); // cover failed → plain
        }
        await ff.deleteFile('cover.img').catch(() => {});
      } else {
        await exec(ff, [...base, '-map', '0:a:0', '-vn', ...codec, ...resample, ...tags, outName]);
      }
      const data = await ff.readFile(outName);
      await ff.deleteFile(outName).catch(() => {});
      return { data, ext, sourceCodec: pr.audio };
    } finally {
      onProgress = null;
      await ff.deleteFile(inName).catch(() => {});
    }
  });
}

/** Combine a video-only and an audio-only stream without re-encoding. */
export function mux(video, audio, { ext, meta = {}, vExt = 'mp4', aExt = 'm4a', progress, trim = null, trimA = trim } = {}) {
  return exclusive(async () => {
    const ff = await load();
    await ff.writeFile('v.' + vExt, video);
    await ff.writeFile('a.' + aExt, audio);
    onProgress = progress;
    const out = 'o.' + ext;
    try {
      await exec(ff, ['-hide_banner', '-y', ...trimIn(trim), '-i', 'v.' + vExt, ...trimIn(trimA), '-i', 'a.' + aExt, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy',
        ...(ext === 'mp4' ? ['-movflags', '+faststart'] : []), ...tagArgs(meta), out]);
      const data = await ff.readFile(out);
      return { data, ext };
    } finally {
      onProgress = null;
      for (const f of ['v.' + vExt, 'a.' + aExt, out]) await ff.deleteFile(f).catch(() => {});
    }
  });
}

export const FF_LIMIT = 1.6 * 1024 ** 3; // WebAssembly memory ceiling (~2 GB) minus headroom

/** Cut a single file without re-encoding (video cuts land on the nearest keyframe). */
export function cut(input, { inExt, ext = inExt, trim, meta = {}, progress } = {}) {
  return exclusive(async () => {
    const ff = await load();
    const i = 'c.' + inExt, o = 'co.' + ext;
    await ff.writeFile(i, input);
    onProgress = progress;
    try {
      await exec(ff, ['-hide_banner', '-y', ...trimIn(trim), '-i', i, '-map', '0', '-c', 'copy', ...(ext === 'mp4' ? ['-movflags', '+faststart'] : []), ...tagArgs(meta), o]);
      return { data: await ff.readFile(o), ext };
    } finally { onProgress = null; for (const f of [i, o]) await ff.deleteFile(f).catch(() => {}); }
  });
}

/**
 * Audio report: decoded mono PCM (for the JS analysers), EBU R128 loudness + true peak, and a spectrogram PNG.
 * Only the first `maxSec` seconds are analysed.
 */
export function analyzeAudio(input, { inExt = 'bin', maxSec = 900 } = {}) {
  return exclusive(async () => {
    const ff = await load();
    const i = 'an.' + inExt;
    await ff.writeFile(i, input);
    try {
      const pr = await probe(ff, i);
      const rateM = logs.join('\n').match(/Audio: [^\n]*?(\d{4,6}) Hz/);
      const rate = rateM ? Number(rateM[1]) : 44100;
      // loudness (integrated, range, true peak)
      logs.length = 0;
      await ff.exec(['-hide_banner', '-nostats', '-t', String(maxSec), '-i', i, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', 'loud.null']);
      const L = logs.join('\n');
      const summary = L.slice(L.lastIndexOf('Summary'));
      const num = re => { const m = summary.match(re); return m ? Number(m[1]) : null; };
      const loud = { lufs: num(/I:\s*(-?[\d.]+) LUFS/), lra: num(/LRA:\s*(-?[\d.]+) LU/), truePeak: num(/Peak:\s*(-?[\d.]+) dBFS/) };
      // spectrogram (with frequency/time legend)
      // (no -map here: it conflicts with -lavfi and makes FFmpeg fail)
      await ff.exec(['-hide_banner', '-t', String(maxSec), '-i', i, '-lavfi',
        'showspectrumpic=s=640x220:legend=1:color=intensity:scale=log:fscale=lin:gain=1.4', '-frames:v', '1', '-update', '1', 'spec.png']);
      let png = null; try { png = await ff.readFile('spec.png'); await ff.deleteFile('spec.png'); } catch {}
      // mono PCM at the native rate (keeps everything up to Nyquist for the cut-off test)
      await ff.exec(['-hide_banner', '-t', String(maxSec), '-i', i, '-map', '0:a:0', '-ac', '1', '-f', 'f32le', 'pcm.raw']);
      const raw = await ff.readFile('pcm.raw'); await ff.deleteFile('pcm.raw').catch(() => {});
      const pcm = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
      return { pcm, rate, codec: pr.audio, png, ...loud };
    } finally { await ff.deleteFile(i).catch(() => {}); }
  });
}
