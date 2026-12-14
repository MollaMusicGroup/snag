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

// one FFmpeg job at a time
function exclusive(fn) {
  const run = queue.then(fn, fn);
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
  try { await ff.exec(['-hide_banner', '-i', file]); } catch {}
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
  return a;
}

/**
 * Produce an audio file from any media input.
 * format: 'original' (stream copy, best quality) | 'wav' | 'flac' | 'mp3'
 * Conversions are always 44.1 kHz / 16-bit; MP3 is 320 kbps CBR.
 */
export function makeAudio(input, { format = 'original', meta = {}, cover = null, inExt = 'bin', progress } = {}) {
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
      const base = ['-hide_banner', '-y', '-i', inName];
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
export function mux(video, audio, { ext, meta = {}, vExt = 'mp4', aExt = 'm4a', progress } = {}) {
  return exclusive(async () => {
    const ff = await load();
    await ff.writeFile('v.' + vExt, video);
    await ff.writeFile('a.' + aExt, audio);
    onProgress = progress;
    const out = 'o.' + ext;
    try {
      await exec(ff, ['-hide_banner', '-y', '-i', 'v.' + vExt, '-i', 'a.' + aExt, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy',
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
