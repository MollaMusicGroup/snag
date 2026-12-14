import { isMaster, parseMaster, parseMedia } from './hls.js';
import { getDirHandle, dirPermission, uniqueFile } from './fsdir.js';

const ctls = new Map(); // jobId -> controller

chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  if (msg.target !== 'offscreen') return;
  const c = ctls.get(msg.jobId);
  switch (msg.type) {
    case 'hls-start': run(msg.job, msg.settings, 'hls'); break;
    case 'file-start': run(msg.job, msg.settings, 'file'); break;
    case 'hls-cancel': if (c) { c.cancelled = true; c.abort.abort(); c.wake(); } break;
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

/* ───────── output sinks: disk (File System Access) or memory (Blob → chrome.downloads) ───────── */

async function openSink(job) {
  if (job.target === 'disk') {
    const dir = await getDirHandle();
    if ((await dirPermission(dir)) === 'granted') {
      let fh = null, w = null, name = '';
      return {
        kind: 'disk',
        async open(ext, suffix = '') {
          const f = await uniqueFile(dir, job.folder, job.name + suffix, ext);
          fh = f.handle; name = f.name; w = await fh.createWritable();
        },
        write: b => w.write(b),
        async close() { await w.close(); return { savedPath: `${dir.name}/${job.folder ? job.folder + '/' : ''}${name}` }; },
        async discard() { try { await w?.abort(); } catch {} }
      };
    }
    job.target = 'downloads-fallback';
  }
  let chunks = [], mime = 'video/mp4';
  return {
    kind: 'memory',
    async open(ext) { chunks = []; mime = ext === 'ts' ? 'video/mp2t' : ext === 'm4a' ? 'audio/mp4' : 'video/mp4'; },
    write: b => { chunks.push(b); },
    async close() { const blob = new Blob(chunks, { type: mime }); chunks = []; return { blobUrl: URL.createObjectURL(blob), size: blob.size }; },
    async discard() { chunks = []; }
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
  const st = { received: 0, total: job.total || null, totalApprox: true, segDone: 0, segTotal: 0, phase: '' };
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

/* ───────── job runner ───────── */

async function run(job, settings, kind) {
  const c = controller(job.id);
  const rep = reporter(job);
  let sink;
  try {
    sink = await openSink(job);
    if (kind === 'file' && sink.kind !== 'disk') {
      // no folder permission → let the background fall back to chrome.downloads
      await send({ type: 'file-fallback', jobId: job.id });
      return;
    }
    if (sink.kind === 'memory' && job.target === 'downloads-fallback')
      await send({ type: 'hls-progress', jobId: job.id, data: { note: 'Folder access expired — saving to Downloads instead' } });

    const outputs = [];
    if (kind === 'file') {
      outputs.push({ ...(await streamFile(job, c, rep, sink)), suffix: '' });
    } else {
      if (job.audioUrl) {
        // separate audio rendition: grab it first so the final completion event belongs to the video file
        const a = await downloadTrack(job.audioUrl, job, settings, c, rep, sink, { suffix: ' (audio)', audio: true });
        outputs.push({ ...a, suffix: ' (audio)' });
        job.__baseTotal = rep.st.received;
      }
      const isAudio = job.quality === 'audio';
      outputs.push({ ...(await downloadTrack(job.url, job, settings, c, rep, sink, { audio: isAudio })), suffix: '' });
    }

    rep.st.total = rep.st.received; rep.st.totalApprox = false;
    await rep.tick(true);
    const main = outputs[outputs.length - 1];
    if (sink.kind === 'disk') {
      await send({ type: 'hls-done', jobId: job.id, savedToDisk: true, data: { received: rep.st.received, total: rep.st.received, totalApprox: false, ext: main.ext, savedPath: main.result.savedPath, extraFiles: outputs.length - 1 } });
    } else {
      for (const o of outputs) await send({ type: 'hls-blob', jobId: job.id, blobUrl: o.result.blobUrl, ext: o.ext, suffix: o.suffix });
      await send({ type: 'hls-done', jobId: job.id, savedToDisk: false, data: { received: rep.st.received, total: rep.st.received, totalApprox: false, ext: main.ext, extraFiles: outputs.length - 1 } });
    }
  } catch (e) {
    await sink?.discard?.();
    await send({ type: 'hls-error', jobId: job.id, cancelled: c.cancelled, error: e.message || String(e) });
  } finally {
    ctls.delete(job.id);
  }
}
