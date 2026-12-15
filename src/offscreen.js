/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
import { isMaster, parseMaster, parseMedia } from './hls.js';
import { getDirHandle, dirPermission, uniqueFile } from './fsdir.js';
import { makeAudio, mux, cut, abortFF, analyzeAudio, FF_LIMIT } from './ff.js';
import { bandwidth, verdict, tempo, musicalKey } from './analyze.js';
import { parseMpd } from './mpd.js';
import { buildInit, createMuxer, isFmp4Init } from './fmp4mux.js';

const ctls = new Map(); // jobId -> controller

/* ───────── YouTube JS challenge solver (yt-dlp/ejs running in a sandboxed iframe) ───────── */

let solverFrame = null, solverReady = null, solveSeq = 0;
const solveWaiters = new Map();
function solverWindow() {
  if (!solverReady) solverReady = new Promise(res => {
    solverFrame = document.createElement('iframe');
    solverFrame.src = chrome.runtime.getURL('sandbox/solver.html');
    window.addEventListener('message', e => {
      if (e.source !== solverFrame.contentWindow) return;
      if (e.data?.ready) return res(solverFrame.contentWindow);
      const w = solveWaiters.get(e.data?.id);
      if (w) { solveWaiters.delete(e.data.id); e.data.error ? w.rej(new Error(e.data.error)) : w.res(e.data.output); }
    });
    document.body.append(solverFrame);
  });
  return solverReady;
}
async function runSolver(input) {
  const win = await Promise.race([solverWindow(), new Promise((_, rej) => setTimeout(() => rej(new Error('solver page did not load')), 15000))])
    .catch(e => { solverFrame?.remove(); solverReady = null; throw e; });
  const id = 's' + (++solveSeq);
  return new Promise((res, rej) => {
    solveWaiters.set(id, { res, rej });
    win.postMessage({ id, input }, '*');
    setTimeout(() => { if (solveWaiters.delete(id)) rej(new Error('solver timed out')); }, 60000);
  });
}

const playerCache = new Map(); // playerUrl -> { preprocessed } (raw text only until first solve)
async function solveChallenges(playerUrl, n, sig) {
  const requests = [];
  if (n.length) requests.push({ type: 'n', challenges: n });
  if (sig.length) requests.push({ type: 'sig', challenges: sig });
  if (!requests.length) return { n: {}, sig: {} };
  let cached = playerCache.get(playerUrl), out;
  if (cached?.preprocessed) {
    out = await runSolver({ type: 'preprocessed', preprocessed_player: cached.preprocessed, requests });
  } else {
    const r = await fetch(playerUrl);
    if (!r.ok) throw new Error('player JS HTTP ' + r.status);
    out = await runSolver({ type: 'player', player: await r.text(), requests, output_preprocessed: true });
    if (out.preprocessed_player) playerCache.set(playerUrl, { preprocessed: out.preprocessed_player });
  }
  const result = { n: {}, sig: {} };
  out.responses.forEach((resp, i) => {
    if (resp.type !== 'result') throw new Error(`${requests[i].type} challenge: ${resp.error}`);
    Object.assign(result[requests[i].type], resp.data);
  });
  return result;
}

chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  if (msg.target !== 'offscreen') return;
  if (msg.type === 'ping') { reply(true); return; }
  if (msg.type === 'parse-mpd') {
    try {
      mpdText.set(msg.url, msg.text);             // reuse at download time — manifest links are often single-use
      const m = parseMpd(msg.text, msg.url);
      const strip = r => ({ id: r.id, mime: r.mime, codecs: r.codecs, bandwidth: r.bandwidth, width: r.width, height: r.height, fps: r.fps, lang: r.lang, estSize: r.estSize, segCount: r.segs.length });
      reply({ ok: true, mpd: { duration: m.duration, live: m.live, drm: m.drm, video: m.video.map(strip), audio: m.audio.map(strip) } });
    } catch (e) { reply({ ok: false, error: e.message }); }
    return;
  }
  if (msg.type === 'analyze-item') {
    analyzeItem(msg.item, msg.choice || {}).then(r => reply({ ok: true, report: r }), e => reply({ ok: false, error: e.message }));
    return true;
  }
  if (msg.type === 'yt-solve') {
    solveChallenges(msg.playerUrl, msg.n || [], msg.sig || []).then(r => reply({ ok: true, ...r }), e => reply({ ok: false, error: e.message }));
    return true;
  }
  const c = ctls.get(msg.jobId);
  switch (msg.type) {
    case 'job-start': run(msg.job, msg.settings); break;
    case 'hls-cancel': if (c) { c.cancelled = true; c.abort.abort(); c.wake(); if (c.converting) abortFF(); } break;
    case 'hls-pause': if (c) c.paused = true; break;
    case 'hls-resume': if (c) { c.paused = false; c.wake(); } break;
    case 'hls-stop': if (c) { c.stop = true; c.wake(); } break;
    case 'revoke': setTimeout(() => URL.revokeObjectURL(msg.url), 5000); break;
  }
  reply(true);
});

const send = m => chrome.runtime.sendMessage(m).catch(() => {});
const sleep = ms => new Promise(r => setTimeout(r, ms));

function controller(jobId) {
  let waiters = [];
  const c = {
    jobId, abort: new AbortController(), paused: false, cancelled: false, stop: false,
    wake() { const w = waiters; waiters = []; w.forEach(f => f()); },
    async gate() {
      while (c.paused && !c.cancelled) await new Promise(r => waiters.push(r));
      if (c.cancelled) throw new DOMException('cancelled', 'AbortError');
    },
    nap(ms) { return Promise.race([sleep(ms), new Promise(r => waiters.push(r))]); }
  };
  ctls.set(jobId, c);
  return c;
}

// Chrome renames a download to match its MIME type on macOS/Windows — so every format needs its true type
const MIME = {
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime', ts: 'video/mp2t',
  m4a: 'audio/mp4', opus: 'audio/ogg', ogg: 'audio/ogg', oga: 'audio/ogg', weba: 'audio/webm', mka: 'audio/x-matroska',
  mp3: 'audio/mpeg', flac: 'audio/flac', wav: 'audio/wav', aac: 'audio/aac'
};

/* ───────── output sinks: disk (File System Access) or memory (Blob → chrome.downloads) ───────── */

async function openSink(job) {
  if (job.target === 'disk') {
    const dir = await getDirHandle();
    if ((await dirPermission(dir)) === 'granted') {
      let fh = null, w = null, name = '', written = 0;
      return {
        kind: 'disk',
        async open(ext, suffix = '') {
          const f = await uniqueFile(dir, job.folder, job.name + suffix, ext);
          fh = f.handle; name = f.name; w = await fh.createWritable(); written = 0;
        },
        write: b => { written += b.byteLength; return w.write(b); },
        async close() { await w.close(); return { size: written, savedPath: `${dir.name}/${job.folder ? job.folder + '/' : ''}${name}` }; },
        async discard() { try { await w?.abort(); } catch {} }
      };
    }
    job.target = 'downloads-fallback';
  }
  // Each write becomes its own Blob: the bytes move into Chrome's blob storage (which spills to disk),
  // so multi-GB results don't have to fit in this page's memory.
  let parts = [], pending = [], pendingBytes = 0, mime = 'video/mp4';
  const flush = () => { if (pending.length) { parts.push(new Blob(pending)); pending = []; pendingBytes = 0; } };
  return {
    kind: 'memory',
    async open(ext) { parts = []; pending = []; pendingBytes = 0; mime = MIME[ext] || 'application/octet-stream'; },
    write: b => { pending.push(b); pendingBytes += b.byteLength; if (pendingBytes > 16 * 1024 * 1024) flush(); },
    async close() { flush(); const blob = new Blob(parts, { type: mime }); parts = []; return { blobUrl: URL.createObjectURL(blob), size: blob.size }; },
    async discard() { parts = []; pending = []; }
  };
}

/* ───────── networking ───────── */

async function fetchBuf(url, c, range) {
  let lastErr;
  for (let attempt = 0; attempt < 5; attempt++) {
    await c.gate();
    try {
      const headers = range ? { Range: `bytes=${range.start}-${range.end}` } : undefined;
      const r = await fetch(url, { credentials: 'include', signal: c.abort.signal, headers });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      if (c.cancelled || e.name === 'AbortError') throw e;
      lastErr = e;
      await sleep(500 * 2 ** attempt);
    }
  }
  throw lastErr;
}

const keyCache = new Map();
async function decrypt(data, seg, c) {
  if (!seg.key) return data;
  let k = keyCache.get(seg.key.uri);
  if (!k) {
    const raw = await fetchBuf(seg.key.uri, c);
    k = await crypto.subtle.importKey('raw', raw, 'AES-CBC', false, ['decrypt']);
    keyCache.set(seg.key.uri, k);
  }
  let iv;
  if (seg.key.iv) {
    const hex = seg.key.iv.replace(/^0x/i, '').padStart(32, '0');
    iv = new Uint8Array(hex.match(/../g).map(h => parseInt(h, 16)));
  } else {
    iv = new Uint8Array(16);
    new DataView(iv.buffer).setUint32(12, seg.seq);
  }
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, k, data));
}

/* ───────── progress reporting ───────── */

function reporter(job) {
  let last = 0, lastBytes = 0, lastT = performance.now(), speed = 0;
  const st = { received: 0, total: job.total || null, totalApprox: job.kind === 'hls', segDone: 0, segTotal: 0, phase: '', phaseLabel: '', convertPct: 0 };
  return {
    st,
    async tick(force) {
      const now = performance.now();
      if (!force && now - last < 500) return;
      const dt = (now - lastT) / 1000;
      if (dt > 0.2) { const inst = (st.received - lastBytes) / dt; speed = speed ? speed * 0.7 + inst * 0.3 : inst; lastBytes = st.received; lastT = now; }
      last = now;
      await send({ type: 'hls-progress', jobId: job.id, data: { ...st, speed } });
    }
  };
}

/* ───────── HLS track download ───────── */

async function downloadTrack(url, job, settings, c, rep, sink, { suffix = '', audio = false } = {}) {
  let text = await (await fetch(url, { credentials: 'include', signal: c.abort.signal })).text();
  if (isMaster(text)) { url = parseMaster(text, url).variants[0].url; text = await (await fetch(url, { credentials: 'include' })).text(); }
  let pl = parseMedia(text, url);
  if (pl.drm) throw new Error('This stream is DRM-protected and cannot be downloaded.');
  if (!pl.segments.length) throw new Error('Empty playlist');

  const hosts = new Set(pl.segments.slice(0, 3).map(s => new URL(s.url).hostname));
  if (pl.segments[0].key) hosts.add(new URL(pl.segments[0].key.uri).hostname);
  if (pl.segments[0].map) hosts.add(new URL(pl.segments[0].map.url).hostname);
  await send({ type: 'referer-hosts', jobId: job.id, hosts: [...hosts], pageUrl: job.pageUrl });

  const live = pl.live;
  const conc = live ? 2 : Math.max(1, Math.min(16, settings.concurrency | 0 || 6));
  const fmp4 = pl.fmp4;
  let mode = fmp4 ? 'fmp4' : (settings.hlsToMp4 && window.muxjs ? 'remux' : 'ts');
  let ext = null, opened = false, currentMap = null;
  let transmuxer = null, pending = [], initDone = false;

  if (mode === 'remux') {
    transmuxer = new muxjs.mp4.Transmuxer({ remux: true, keepOriginalTimestamps: false });
    transmuxer.on('data', seg => {
      if (!initDone && seg.initSegment?.byteLength) { pending.push(seg.initSegment); initDone = true; }
      if (seg.data?.byteLength) pending.push(seg.data);
    });
  }

  async function write(seg, data) {
    if (mode === 'remux') {
      pending = [];
      transmuxer.push(data); transmuxer.flush();
      if (!opened && !pending.length) { // couldn't remux (odd codec / container) → keep raw TS
        mode = 'ts'; transmuxer = null;
      }
    }
    if (!opened) {
      ext = mode === 'ts' ? 'ts' : (audio ? 'm4a' : 'mp4');
      await sink.open(ext, suffix); opened = true;
    }
    if (mode === 'remux') { for (const p of pending) await sink.write(p); pending = []; return; }
    if (mode === 'fmp4' && seg.map && seg.map.url !== currentMap) {
      currentMap = seg.map.url;
      await sink.write(await fetchBuf(seg.map.url, c, seg.map.range));
    }
    await sink.write(data);
  }

  if (job.trim && !live) { const r = clipSegments(pl.segments, job.trim); pl = { ...pl, segments: r.segs, totalDuration: r.segs.reduce((a, x) => a + x.duration, 0) }; (job.__trimBase ||= {})[audio ? 'a' : 'v'] = r.base; }
  const doneSeq = new Set();
  let durDone = 0;
  rep.st.phase = audio ? 'audio' : (live ? 'live' : 'video');

  while (true) {
    const todo = pl.segments.filter(s => !doneSeq.has(s.seq));
    if (!live) rep.st.segTotal = todo.length + rep.st.segDone;
    const results = new Map();
    let next = 0, writeIdx = 0, failed = null;

    const worker = async () => {
      while (!failed && !c.stop) {
        const i = next++;
        if (i >= todo.length) return;
        while (i - writeIdx > conc * 3 && !failed) await sleep(30); // bound memory
        const s = todo[i];
        try {
          const raw = await fetchBuf(s.url, c, s.range);
          results.set(i, await decrypt(raw, s, c));
          rep.st.received += raw.byteLength;
        } catch (e) { failed = failed || e; }
      }
    };
    const writer = (async () => {
      while (writeIdx < todo.length && !failed) {
        if (c.stop && !results.has(writeIdx)) break;
        if (!results.has(writeIdx)) { await sleep(25); continue; }
        const data = results.get(writeIdx); results.delete(writeIdx);
        await write(todo[writeIdx], data);
        doneSeq.add(todo[writeIdx].seq);
        durDone += todo[writeIdx].duration;
        rep.st.segDone++;
        if (!live && pl.totalDuration && durDone > 0) {
          const base = job.__baseTotal || 0;
          rep.st.total = Math.round((rep.st.received - base) / durDone * pl.totalDuration) + base;
          rep.st.totalApprox = writeIdx < todo.length - 1;
        }
        if (live) rep.st.total = null;
        writeIdx++;
        rep.tick();
      }
    })();
    await Promise.all([...Array(conc)].map(worker));
    await writer;
    if (failed) throw failed;
    if (!live || c.stop) break;

    // live: refresh playlist
    await c.nap(Math.max(1000, (pl.targetDuration || 4) * 500));
    if (c.stop) break;
    await c.gate();
    try {
      const t = await (await fetch(url, { credentials: 'include', signal: c.abort.signal })).text();
      pl = parseMedia(t, url);
      if (!pl.live && !pl.segments.some(s => !doneSeq.has(s.seq))) break;
    } catch (e) { if (c.cancelled) throw e; }
  }
  if (!opened) throw new Error('Nothing was recorded');
  return { ext, result: await sink.close() };
}

/* ───────── direct file → disk (streamed) ───────── */

async function streamFile(job, c, rep, sink) {
  await send({ type: 'referer-hosts', jobId: job.id, hosts: [new URL(job.url).hostname], pageUrl: job.pageUrl });
  const r = await fetch(job.url, { credentials: 'include', signal: c.abort.signal });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const len = Number(r.headers.get('content-length')) || null;
  rep.st.total = len; rep.st.totalApprox = false; rep.st.phase = 'file';
  await sink.open(job.ext);
  const reader = r.body.getReader();
  while (true) {
    await c.gate();
    const { done, value } = await reader.read();
    if (done) break;
    await sink.write(value);
    rep.st.received += value.byteLength;
    rep.tick();
  }
  return { ext: job.ext, result: await sink.close() };
}

/* ───────── whole-file / chunked fetch into memory ───────── */

function concat(chunks, len) {
  const out = new Uint8Array(len ?? chunks.reduce((a, b) => a + b.byteLength, 0));
  let o = 0; for (const ch of chunks) { out.set(ch, o); o += ch.byteLength; }
  return out;
}

async function fetchAll(url, c, rep, { setTotal = true } = {}) {
  const r = await fetch(url, { credentials: 'include', signal: c.abort.signal });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const len = Number(r.headers.get('content-length')) || null;
  if (setTotal) { rep.st.total = len; rep.st.totalApprox = false; }
  const reader = r.body.getReader(), chunks = [];
  while (true) {
    await c.gate();
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); rep.st.received += value.byteLength; rep.tick();
  }
  return concat(chunks);
}

// YouTube-style: parallel 10 MB range requests (avoids per-connection throttling)
async function chunked(url, size, c, rep) {
  if (!size) return fetchAll(url, c, rep, { setTotal: false });
  const CH = 10 * 1024 * 1024, out = new Uint8Array(size), parts = [];
  for (let a = 0; a < size; a += CH) parts.push([a, Math.min(size, a + CH) - 1]);
  let next = 0;
  const worker = async () => {
    while (next < parts.length) {
      const [a, b] = parts[next++];
      const buf = await fetchBuf(url + (url.includes('?') ? '&' : '?') + `range=${a}-${b}`, c);
      if (buf.byteLength !== b - a + 1) throw new Error(`Short read (${buf.byteLength} of ${b - a + 1} bytes) — the link may have expired, refresh the page`);
      out.set(buf, a); rep.st.received += buf.byteLength; rep.tick();
    }
  };
  await Promise.all([...Array(4)].map(worker));
  return out;
}

// sink that just captures bytes (for files that still need FFmpeg)
function captureSink() {
  let chunks = [], ext = '';
  return { kind: 'capture', async open(e) { ext = e; chunks = []; }, write: b => { chunks.push(b); },
    async close() { const data = concat(chunks); chunks = []; return { data, ext }; }, async discard() { chunks = []; } };
}

const extFromCodecs = (codecs, mime) => {
  const c = (codecs || '').toLowerCase();
  if (c.startsWith('avc') || c.startsWith('mp4a')) return c.startsWith('mp4a') ? 'm4a' : 'mp4';
  if (/^(vp|av01|opus|vorbis)/.test(c)) return 'webm';
  return (mime || '').includes('mp4') ? 'mp4' : 'webm';
};

async function fetchCover(url) {
  if (!url) return null;
  try { const r = await fetch(url); if (!r.ok) return null; return new Uint8Array(await r.arrayBuffer()); } catch { return null; }
}

// Keep only the segments that overlap the clip; returns the time (s) where the first kept segment starts
function clipSegments(segs, trim) {
  if (!trim) return { segs, base: 0 };
  let t = 0, base = null; const out = [];
  for (const sg of segs) {
    const d = sg.duration || 0, a = t, b = t + d; t = b;
    if (b <= trim.start - 0.01) continue;
    if (trim.end && a >= trim.end) break;
    if (base == null) base = a;
    out.push(sg);
  }
  return { segs: out.length ? out : segs, base: base ?? 0 };
}
const relTrim = (trim, base) => trim ? { ss: Math.max(0, trim.start - base), to: trim.end ? trim.end - base : null } : null;

/* ───────── segmented tracks (DASH reps, HLS media playlists) → streamed + merged ───────── */

async function* orderedFetch(segs, c, rep, conc = 6) {
  const inflight = new Map();
  let next = 0;
  const start = i => {
    const s = segs[i];
    inflight.set(i, (async () => {
      const raw = s.whole ? await fetchAll(s.url, c, rep, { setTotal: false }) : await fetchBuf(s.url, c, s.range);
      if (!s.whole) rep.st.received += raw.byteLength;
      return s.key ? decrypt(raw, s, c) : raw;
    })());
  };
  for (let i = 0; i < segs.length; i++) {
    while (next < segs.length && next < i + conc) start(next++);
    const buf = await inflight.get(i);
    inflight.delete(i);
    rep.st.segDone = (rep.st.segDone || 0) + 1;
    rep.tick();
    yield buf;
  }
}

const mpdText = new Map();
async function dashTracks(job) {
  let text = null;
  try { const r = await fetch(job.mpdUrl, { credentials: 'include' }); if (r.ok) text = await r.text(); } catch {}
  if (!text || !/<MPD[\s>]/.test(text)) text = mpdText.get(job.mpdUrl) || null;   // fresh copy first, saved copy if the link expired
  if (!text) throw new Error('The stream manifest is no longer available — reload the page and try again');
  const m = parseMpd(text, job.mpdUrl);
  if (m.drm) throw new Error('This stream is DRM-protected and cannot be downloaded.');
  const pick = (list, id) => id == null ? null : (list.find(x => x.id === id) || null);
  const v = pick(m.video, job.videoRep), a = pick(m.audio, job.audioRep);
  const t = x => x && { init: x.init, segs: x.segs, codecs: x.codecs, mime: x.mime };
  return { video: job.mode === 'video' ? t(v) : null, audio: t(a) };
}

async function hlsTrack(url, c) {
  let text = await (await fetch(url, { credentials: 'include', signal: c.abort.signal })).text();
  if (isMaster(text)) { url = parseMaster(text, url).variants[0].url; text = await (await fetch(url, { credentials: 'include' })).text(); }
  const pl = parseMedia(text, url);
  if (pl.drm) throw new Error('This stream is DRM-protected and cannot be downloaded.');
  return { init: pl.segments[0]?.map ? { url: pl.segments[0].map.url, range: pl.segments[0].map.range } : null,
           segs: pl.segments, fmp4: pl.fmp4, live: pl.live, codecs: '', mime: pl.fmp4 ? 'video/mp4' : 'video/mp2t' };
}

async function referHosts(job, tracks) {
  const hosts = new Set();
  for (const t of Object.values(tracks)) if (t) for (const s of [t.init, ...t.segs.slice(0, 2)]) if (s?.url) try { hosts.add(new URL(s.url).hostname); } catch {}
  await send({ type: 'referer-hosts', jobId: job.id, hosts: [...hosts], pageUrl: job.pageUrl });
}

async function runSegmented(job, settings, c, rep, sink, tracks, notes) {
  let trimRel = null;
  if (job.trim) {
    for (const k of ['video', 'audio']) if (tracks[k]) { const r = clipSegments(tracks[k].segs, job.trim); tracks[k] = { ...tracks[k], segs: r.segs, base: r.base }; }
    // the two tracks can start at slightly different segment boundaries — trim each relative to its own start
    trimRel = { v: relTrim(job.trim, tracks.video?.base || 0), a: relTrim(job.trim, tracks.audio?.base || 0) };
  }
  await referHosts(job, tracks);
  const conc = Math.max(1, Math.min(16, settings.concurrency | 0 || 6));
  const meta = { title: job.tags?.title || job.title, artist: job.tags?.artist || job.author || '', date: job.tags?.year || '', comment: job.pageUrl, ...(job.analysis ? { bpm: job.analysis.bpm, key: job.analysis.key } : {}) };
  const conv = label => p => { rep.st.phase = 'converting'; rep.st.phaseLabel = label; rep.st.convertPct = p; rep.tick(); };
  const written = [];
  rep.st.segTotal = (tracks.video?.segs.length || 0) + (tracks.audio?.segs.length || 0);
  rep.st.segDone = 0;

  // 1) audio first (small) — kept in memory for interleaving and for the audio file
  let audioInit = null, audioSegs = [];
  if (tracks.audio) {
    rep.st.phase = 'audio';
    if (tracks.audio.init) audioInit = await fetchBuf(tracks.audio.init.url, c, tracks.audio.init.range);
    for await (const b of orderedFetch(tracks.audio.segs, c, rep, conc)) audioSegs.push(b);
  }

  // 2) video, streamed straight to the output and merged with the audio on the fly
  if (tracks.video) {
    rep.st.phase = 'video';
    const videoInit = tracks.video.init ? await fetchBuf(tracks.video.init.url, c, tracks.video.init.range) : null;
    const canMux = !job.trim && videoInit && isFmp4Init(videoInit) && (!tracks.audio || (audioInit && isFmp4Init(audioInit)));
    if (canMux) {
      c.converting = false;
      await sink.open('mp4');
      const mx = createMuxer();
      await sink.write(mx.init(tracks.audio ? buildInit(videoInit, audioInit) : videoInit));
      const nV = tracks.video.segs.length, nA = audioSegs.length;
      let k = 0, ai = 0;
      for await (const b of orderedFetch(tracks.video.segs, c, rep, conc)) {
        await sink.write(tracks.audio ? mx.segment(b, 1) : b);
        k++;
        if (tracks.audio) { const upto = Math.floor(k / nV * nA); while (ai < upto) await sink.write(mx.segment(audioSegs[ai++], 2)); }
      }
      while (tracks.audio && ai < nA) await sink.write(mx.segment(audioSegs[ai++], 2));
      written.push({ ext: 'mp4', suffix: '', result: await sink.close(), main: true });
    } else {
      // WebM / MPEG-TS / non-fragmented: collect, then merge with FFmpeg if it fits in memory
      const vParts = videoInit ? [videoInit] : [];
      for await (const b of orderedFetch(tracks.video.segs, c, rep, conc)) vParts.push(b);
      const videoData = concat(vParts);
      const vExt = /webm/.test(tracks.video.mime) ? 'webm' : /mp2t/.test(tracks.video.mime) ? 'ts' : 'mp4';
      let out;
      if (tracks.audio) {
        const audioData = concat([...(audioInit ? [audioInit] : []), ...audioSegs]);
        const aExt = /webm/.test(tracks.audio.mime) ? 'webm' : 'm4a';
        if (videoData.byteLength + audioData.byteLength <= FF_LIMIT) {
          c.converting = true;
          const outExt = vExt === 'webm' && aExt === 'webm' ? 'webm' : (vExt === 'mp4' && aExt === 'm4a' ? 'mp4' : 'mkv');
          out = await mux(videoData, audioData.slice(), { ext: outExt, meta, vExt, aExt, trim: trimRel?.v, trimA: trimRel?.a, progress: conv(job.trim ? 'Cutting the clip' : 'Merging video + audio') });
          c.converting = false;
        } else {
          notes.push('Too large to merge in the browser — saved video and audio as separate files');
          out = { data: videoData, ext: vExt };
        }
      } else if (job.trim) { c.converting = true; out = await cut(videoData, { inExt: vExt, trim: trimRel.v, meta, progress: conv('Cutting the clip') }); c.converting = false; }
      else out = { data: videoData, ext: vExt };
      await sink.open(out.ext); await sink.write(out.data);
      written.push({ ext: out.ext, suffix: '', result: await sink.close(), main: true });
    }
  }

  // 3) audio file (audio-only download, or the "also save audio" copy)
  if (tracks.audio && (job.mode === 'audio' || job.alsoAudio)) {
    const audioData = concat([...(audioInit ? [audioInit] : []), ...audioSegs]);
    audioSegs = [];
    const inExt = /webm/.test(tracks.audio.mime) ? 'webm' : 'm4a';
    rep.durationHint = job.duration || 0;
    if (audioData.byteLength <= FF_LIMIT) await reportForJob(job, settings, audioData, inExt, rep);
    Object.assign(meta, job.analysis ? { bpm: job.analysis.bpm, key: job.analysis.key } : {});
    let out;
    if (audioData.byteLength <= FF_LIMIT) {
      try {
        c.converting = true;
        const cover = settings.embedCover ? await fetchCover(job.thumbnail) : null;
        const label = FMT_LABEL[job.audioFormat] || 'audio';
        out = await makeAudio(audioData, { format: job.audioFormat, meta, cover, inExt, trim: trimRel?.a, progress: conv(job.audioFormat === 'original' ? 'Saving audio' : 'Converting to ' + label) });
        c.converting = false;
      } catch (e) { notes.push('Audio conversion failed: ' + e.message); }
    }
    if (!out) out = { data: audioData, ext: inExt === 'webm' ? 'weba' : 'm4a' };
    const isMain = job.mode === 'audio';
    const mainExt = written.find(w => w.main)?.ext;
    const suffix = !isMain && out.ext === mainExt ? ' (audio)' : '';
    await sink.open(out.ext, suffix);
    await sink.write(out.data);
    written.push({ ext: out.ext, suffix, result: await sink.close(), main: isMain });
  }
  // main output last (its completion marks the job done)
  written.sort((a, b) => a.main - b.main);
  return finish(job, sink, rep, written, notes);
}

/* ───────── audio report ───────── */

function pngToDataUrl(png) {
  if (!png) return null;
  let bin = ''; for (let i = 0; i < png.length; i += 0x8000) bin += String.fromCharCode.apply(null, png.subarray(i, i + 0x8000));
  return 'data:image/png;base64,' + btoa(bin);
}

/** Full report for audio bytes. Copies the input (FFmpeg takes ownership of what it's given). */
async function audioReport(bytes, inExt) {
  const a = await analyzeAudio(bytes.slice(), { inExt });
  const bw = bandwidth(a.pcm, a.rate);
  const k = musicalKey(a.pcm, a.rate);
  return {
    codec: a.codec, sampleRate: a.rate,
    cutoffHz: bw?.hz ?? null, cliffDb: bw?.cliffDb ?? null, verdict: verdict(bw, a.codec, inExt),
    lufs: a.lufs, lra: a.lra, truePeak: a.truePeak,
    bpm: tempo(a.pcm, a.rate), key: k?.key || null, camelot: k?.camelot || null, keyConfidence: k?.confidence ?? null,
    spectrogram: pngToDataUrl(a.png)
  };
}

async function reportForJob(job, settings, bytes, inExt, rep) {
  if (!settings.featAudioCheck || !bytes || (job.trim ? false : (rep.durationHint || 0) > 20 * 60)) return;
  try {
    rep.st.phase = 'converting'; rep.st.phaseLabel = 'Checking audio quality'; rep.st.convertPct = 0; rep.tick(true);
    const r = await audioReport(bytes, inExt);
    const { spectrogram, ...summary } = r;
    job.analysis = summary;                                       // BPM + key go into the file's tags
    await send({ type: 'analysis', jobId: job.id, summary, spectrogram });
  } catch (e) { console.warn('analysis failed', e); }
}

// fetch just the audio of a detected item and report on it (nothing is saved)
async function analyzeItem(item, choice) {
  const c = controller('an-' + Math.random()), rep = reporter({ id: 'an', total: null, kind: 'x' });
  rep.tick = async () => {};
  try {
    if (item.kind === 'yt') {
      const a = item.audio.find(x => x.itag === choice.audioItag) || item.audio[0];
      if (!a) throw new Error('no audio stream');
      return await audioReport(await chunked(a.url, a.size, c, rep), /webm/.test(a.mime) ? 'webm' : 'm4a');
    }
    if (item.kind === 'dash') {
      const t = await dashTracks({ mpdUrl: item.mpdUrl, mode: 'audio', audioRep: choice.audioRep ?? item.audio[0]?.id, videoRep: null });
      if (!t.audio) throw new Error('no audio track');
      const parts = t.audio.init ? [await fetchBuf(t.audio.init.url, c, t.audio.init.range)] : [];
      for await (const b of orderedFetch(t.audio.segs, c, rep, 6)) parts.push(b);
      return await audioReport(concat(parts), /webm/.test(t.audio.mime) ? 'webm' : 'm4a');
    }
    if (item.kind === 'hls') {
      const url = choice.audioOnlyUrl || item.variants.find(v => v.audioUrl)?.audioUrl || [...item.variants].sort((x, y) => x.bandwidth - y.bandwidth)[0].url;
      const t = await hlsTrack(url, c);
      const parts = t.init ? [await fetchBuf(t.init.url, c, t.init.range)] : [];
      for await (const b of orderedFetch(t.segs, c, rep, 6)) parts.push(b);
      return await audioReport(concat(parts), t.fmp4 ? 'mp4' : 'ts');
    }
    return await audioReport(await fetchAll(item.url, c, rep), item.ext);
  } finally { ctls.delete(c.jobId); }
}

/* ───────── job runner ───────── */

const FMT_LABEL = { wav: 'WAV', flac: 'FLAC', mp3: 'MP3 320', original: 'audio' };

async function run(job, settings) {
  const c = controller(job.id);
  const rep = reporter(job);
  let sink;
  const notes = [];
  try {
    sink = await openSink(job);
    if (sink.kind === 'memory' && job.target === 'downloads-fallback') notes.push('Folder access expired — saved to Downloads');
    const outputs = []; // { data, ext, suffix }  — main output last

    if (!job.needsFF) {
      /* ── simple paths: stream straight to the sink ── */
      if (job.kind === 'file') {
        if (sink.kind !== 'disk') { await send({ type: 'file-fallback', jobId: job.id }); return; }
        outputs.push({ ...(await streamFile(job, c, rep, sink)), suffix: '' });
      } else {
        const isAudio = job.urlIsAudio;
        outputs.push({ ...(await downloadTrack(job.url, job, settings, c, rep, sink, { audio: isAudio })), suffix: '' });
      }
      return finish(job, sink, rep, outputs, notes);
    }

    if (job.kind === 'dash') return await runSegmented(job, settings, c, rep, sink, await dashTracks(job), notes);
    if (job.kind === 'hls' && job.audioUrl && !job.urlIsAudio) {
      const [vt, at] = await Promise.all([hlsTrack(job.url, c), hlsTrack(job.audioUrl, c)]);
      if (vt.fmp4 && at.fmp4 && !vt.live) {
        at.mime = 'audio/mp4';
        return await runSegmented(job, settings, c, rep, sink, { video: job.mode === 'video' ? vt : null, audio: at }, notes);
      }
    }

    /* ── 1. get the source bytes ── */
    let videoData = null, audioData = null, vExt = 'mp4', aExt = 'm4a';
    if (job.kind === 'yt') {
      if (job.videoUrl) { rep.st.phase = 'video'; videoData = await chunked(job.videoUrl, job.videoSize, c, rep); vExt = extFromCodecs(job.videoCodecs); }
      if (job.audioUrl) { rep.st.phase = 'audio'; audioData = await chunked(job.audioUrl, job.audioSize, c, rep); aExt = extFromCodecs(job.audioCodecs); }
    } else if (job.kind === 'file') {
      rep.st.phase = 'file';
      const data = await fetchAll(job.url, c, rep);
      if (job.isAudio) { audioData = data; aExt = job.srcExt; } else { videoData = data; vExt = job.srcExt; }
    } else { // hls
      if (job.audioUrl) {
        const a = await downloadTrack(job.audioUrl, job, settings, c, rep, captureSink(), { audio: true });
        audioData = a.result.data; aExt = a.ext === 'ts' ? 'ts' : 'm4a';
        job.__baseTotal = rep.st.received;
      }
      const m = await downloadTrack(job.url, job, settings, c, rep, captureSink(), { audio: !!job.urlIsAudio });
      if (job.urlIsAudio) { audioData = m.result.data; aExt = m.ext; } else { videoData = m.result.data; vExt = m.ext; }
    }
    rep.st.total = rep.st.received; rep.st.totalApprox = false;

    /* ── 2. FFmpeg ── */
    c.converting = true;
    const trimFor = k => job.trim ? relTrim(job.trim, job.__trimBase?.[k] || 0) : null;
    const meta = { title: job.tags?.title || job.title, artist: job.tags?.artist || job.author || '', date: job.tags?.year || '', comment: job.pageUrl, ...(job.analysis ? { bpm: job.analysis.bpm, key: job.analysis.key } : {}) };
    const conv = label => p => { rep.st.phase = 'converting'; rep.st.phaseLabel = label; rep.st.convertPct = p; rep.tick(); };
    const cover = settings.embedCover ? await fetchCover(job.thumbnail) : null;
    const audioSource = () => audioData ? { input: audioData, inExt: aExt, trim: trimFor('a') } : { input: videoData, inExt: vExt, trim: trimFor('v') };

    rep.durationHint = job.duration || 0;
    if (job.mode === 'audio' || job.alsoAudio) { const src = audioSource(); if (src.input && src.input.byteLength <= FF_LIMIT) await reportForJob(job, settings, src.input, src.inExt, rep); }
    Object.assign(meta, job.analysis ? { bpm: job.analysis.bpm, key: job.analysis.key } : {});
    if (job.mode === 'audio') {
      const src = audioSource();
      if (!src.input) throw new Error('No audio stream found');
      const label = FMT_LABEL[job.audioFormat] || 'audio';
      const r = await makeAudio(src.input, { format: job.audioFormat, meta, cover, inExt: src.inExt, trim: src.trim, progress: conv(job.audioFormat === 'original' ? 'Saving audio' : 'Converting to ' + label) });
      outputs.push({ data: r.data, ext: r.ext, suffix: '' });
    } else {
      // FFmpeg takes ownership of the buffers it's given, so make the audio copy first (from a copy if the bytes are reused)
      let audioCopy = null;
      if (job.alsoAudio) {
        const src = audioSource();
        if (src.input.byteLength > FF_LIMIT) notes.push('Video too large to extract the audio copy in the browser');
        else {
          try {
            const label = FMT_LABEL[job.audioFormat] || 'audio';
            audioCopy = await makeAudio(src.input.slice(), { format: job.audioFormat, meta, cover, inExt: src.inExt, trim: src.trim, progress: conv('Saving audio copy' + (job.audioFormat === 'original' ? '' : ' (' + label + ')')) });
          } catch (e) { notes.push('Audio copy failed: ' + e.message); }
        }
      }
      let main;
      if (videoData && audioData) {
        const ext = job.ext && ['mp4', 'webm', 'mkv'].includes(job.ext) ? job.ext : 'mkv';
        if (videoData.byteLength + audioData.byteLength > FF_LIMIT) {
          notes.push('Too large to merge in the browser — saved video and audio as separate files');
          outputs.push({ data: audioData, ext: aExt === 'webm' ? 'weba' : aExt, suffix: ' (audio track)' });
          main = { data: videoData, ext: vExt, suffix: '' };
        } else {
          const r = await mux(videoData, audioData, { ext, meta, vExt, aExt, trim: trimFor('v'), trimA: trimFor('a'), progress: conv(job.trim ? 'Cutting the clip' : 'Merging video + audio') });
          main = { data: r.data, ext: r.ext, suffix: '' };
        }
      } else if (job.trim) {
        const src = videoData ? { d: videoData, e: vExt, k: 'v' } : { d: audioData, e: aExt, k: 'a' };
        const r = await cut(src.d, { inExt: src.e === 'ts' ? 'ts' : src.e, ext: src.e === 'ts' ? 'mp4' : src.e, trim: trimFor(src.k), meta, progress: conv('Cutting the clip') });
        main = { data: r.data, ext: r.ext, suffix: '' };
      } else {
        main = { data: videoData || audioData, ext: videoData ? vExt : aExt, suffix: '' };
      }
      if (audioCopy) outputs.push({ data: audioCopy.data, ext: audioCopy.ext, suffix: audioCopy.ext === main.ext ? ' (audio)' : '' });
      outputs.push(main);
    }
    c.converting = false;
    videoData = audioData = null;

    /* ── 3. write results ── */
    rep.st.phase = 'saving'; rep.st.phaseLabel = ''; await rep.tick(true);
    const written = [];
    for (const o of outputs) {
      await sink.open(o.ext, o.suffix);
      await sink.write(o.data);
      written.push({ ext: o.ext, suffix: o.suffix, result: await sink.close() });
      o.data = null;
    }
    return finish(job, sink, rep, written, notes);
  } catch (e) {
    await sink?.discard?.();
    await send({ type: 'hls-error', jobId: job.id, cancelled: c.cancelled, error: e.message || String(e) });
  } finally {
    ctls.delete(job.id);
  }
}

async function finish(job, sink, rep, outputs, notes) {
  rep.st.total = rep.st.received; rep.st.totalApprox = false; rep.st.phase = '';
  await rep.tick(true);
  const main = outputs[outputs.length - 1];
  const outSize = main.result?.size || rep.st.received;
  const data = { received: outSize, total: outSize, totalApprox: false, ext: main.ext, extraFiles: outputs.length - 1,
    note: notes.join(' · ') || null, outputs: outputs.map(o => o.ext + (o.suffix ? ' ' + o.suffix.trim() : '')) };
  if (sink.kind === 'disk') {
    await send({ type: 'hls-done', jobId: job.id, savedToDisk: true, data: { ...data, savedPath: main.result.savedPath } });
  } else {
    for (const [i, o] of outputs.entries()) await send({ type: 'hls-blob', jobId: job.id, blobUrl: o.result.blobUrl, ext: o.ext, suffix: o.suffix, main: i === outputs.length - 1 });
    await send({ type: 'hls-done', jobId: job.id, savedToDisk: false, data });
  }
}
