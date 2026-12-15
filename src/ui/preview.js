/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// Inline preview player for detected media.
import { isMaster, parseMaster, parseMedia } from '../hls.js';
import { parseMpd } from '../mpd.js';
import { buildInit, createMuxer, isFmp4Init } from '../fmp4mux.js';

const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

export function stopPreview(box) {
  box.querySelectorAll('video,audio').forEach(m => { m.pause(); m.removeAttribute('src'); m.load(); });
  box.querySelectorAll('[data-blob]').forEach(m => URL.revokeObjectURL(m.dataset.blob));
  box.innerHTML = '';
}

function status(box, text) {
  let s = box.querySelector('.pv-status');
  if (!s) { s = el('div', { className: 'pv-status' }); box.append(s); }
  s.textContent = text;
  return s;
}

export async function openPreview(box, m) {
  stopPreview(box);
  try {
    if (m.kind === 'yt') return previewYt(box, m);
    if (m.kind === 'hls') return await previewHls(box, m);
    if (m.kind === 'dash') return await previewDash(box, m);
    return previewFile(box, m);
  } catch (e) {
    status(box, 'Preview unavailable — ' + e.message);
  }
}

function attachErrors(box, media, what) {
  media.addEventListener('error', () => status(box, `Can't preview this ${what} here (the site may block it) — the download can still work.`));
}

function previewFile(box, m) {
  if (m.isAudio) {
    if (m.thumbnail) box.append(el('img', { className: 'pv-art', src: m.thumbnail, alt: '' }));
    const a = el('audio', { controls: true, autoplay: true, src: m.url, preload: 'auto' });
    attachErrors(box, a, 'audio'); box.append(a);
  } else {
    const v = el('video', { controls: true, autoplay: true, src: m.url, preload: 'auto', poster: m.thumbnail || '' });
    attachErrors(box, v, 'video'); box.append(v);
  }
}

function previewYt(box, m) {
  const audio = m.audio[0];
  // smallest H.264 (or smallest anything) video stream for a light-weight picture
  const vids = [...m.video].sort((a, b) => a.height - b.height);
  const vid = vids.find(v => v.codecs.startsWith('avc') && v.height >= 240) || vids[0];
  if (!audio && !vid) return status(box, 'No playable streams');
  if (!vid) {
    box.append(el('img', { className: 'pv-art', src: m.thumbnail, alt: '' }));
    const a = el('audio', { controls: true, autoplay: true, src: audio.url });
    attachErrors(box, a, 'audio'); box.append(a);
    return;
  }
  const v = el('video', { controls: true, src: vid.url, poster: m.thumbnailHi || m.thumbnail, preload: 'auto' });
  const a = audio ? el('audio', { src: audio.url, preload: 'auto' }) : null;
  attachErrors(box, v, 'video');
  box.append(v);
  if (a) {
    a.hidden = true; box.append(a);
    const sync = () => { if (Math.abs(a.currentTime - v.currentTime) > 0.25) a.currentTime = v.currentTime; };
    v.addEventListener('play', () => { sync(); a.play().catch(() => {}); });
    v.addEventListener('pause', () => a.pause());
    v.addEventListener('seeking', () => { a.currentTime = v.currentTime; });
    v.addEventListener('waiting', () => a.pause());
    v.addEventListener('playing', () => { sync(); a.play().catch(() => {}); });
    v.addEventListener('volumechange', () => { a.volume = v.volume; a.muted = v.muted; });
    v.addEventListener('ratechange', () => { a.playbackRate = v.playbackRate; });
    setInterval(() => { if (!v.paused) sync(); }, 2000);
  }
  v.play().catch(() => {});
  const note = el('div', { className: 'pv-status', textContent: `Preview: ${vid.label} picture · ${audio ? audio.codec + ' ' + Math.round(audio.bitrate / 1000) + ' kbps sound' : 'no sound'}` });
  box.append(note);
}

/* HLS: grab the first ~20 s of the lightest rendition and remux it to MP4 for the <video> element */
async function previewHls(box, m) {
  const s = status(box, 'Loading preview…');
  const byBw = [...m.variants].sort((a, b) => (a.bandwidth || 0) - (b.bandwidth || 0));
  const pickV = byBw.find(v => v.height >= 360) || byBw.find(v => v.height) || byBw[0];
  let url = pickV?.url || m.url;
  if (pickV?.audioUrl) { // video + separate audio rendition (fMP4) → merge both for the preview
    try { return await previewHlsPair(box, s, m, url, pickV.audioUrl); } catch (e) { /* fall back to picture only */ }
  }
  let text = await (await fetch(url, { credentials: 'include' })).text();
  if (isMaster(text)) { url = parseMaster(text, url).variants.at(-1).url; text = await (await fetch(url, { credentials: 'include' })).text(); }
  const pl = parseMedia(text, url);
  if (pl.drm) throw new Error('DRM protected');
  const segs = [];
  let dur = 0;
  for (const sg of (pl.live ? pl.segments.slice(-4) : pl.segments)) { segs.push(sg); dur += sg.duration; if (dur >= 20) break; }
  const bufs = [];
  if (pl.fmp4 && segs[0].map) bufs.push(await getBuf(segs[0].map.url, segs[0].map.range));
  let keyObj = null, keyUri = null;
  for (const sg of segs) {
    let b = await getBuf(sg.url, sg.range);
    if (sg.key) {
      if (keyUri !== sg.key.uri) { keyUri = sg.key.uri; keyObj = await crypto.subtle.importKey('raw', await getBuf(sg.key.uri), 'AES-CBC', false, ['decrypt']); }
      const iv = sg.key.iv ? new Uint8Array(sg.key.iv.replace(/^0x/i, '').padStart(32, '0').match(/../g).map(h => parseInt(h, 16)))
        : (() => { const x = new Uint8Array(16); new DataView(x.buffer).setUint32(12, sg.seq); return x; })();
      b = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, keyObj, b));
    }
    bufs.push(b);
  }
  let blob;
  if (pl.fmp4) blob = new Blob(bufs, { type: 'video/mp4' });
  else {
    const out = []; let init = false;
    const tm = new muxjs.mp4.Transmuxer({ remux: true });
    tm.on('data', seg => { if (!init) { out.push(seg.initSegment); init = true; } out.push(seg.data); });
    bufs.forEach(b => tm.push(b)); tm.flush();
    if (!out.length) throw new Error('unsupported stream format');
    blob = new Blob(out, { type: 'video/mp4' });
  }
  const src = URL.createObjectURL(blob);
  s.remove();
  const v = el('video', { controls: true, autoplay: true, src, poster: m.thumbnail || '' });
  v.dataset.blob = src;
  box.append(v, el('div', { className: 'pv-status', textContent: `Preview: first ${Math.round(dur)} s at the lowest quality` }));
}

async function getBuf(url, range) {
  const r = await fetch(url, { credentials: 'include', headers: range ? { Range: `bytes=${range.start}-${range.end}` } : undefined });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return new Uint8Array(await r.arrayBuffer());
}

/* DASH: first ~20 s of the lightest video + audio representation, merged in the browser */
async function previewDash(box, m) {
  const s = status(box, 'Loading preview…');
  const r = await fetch(m.mpdUrl, { credentials: 'include' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const mpd = parseMpd(await r.text(), m.mpdUrl);
  if (mpd.drm) throw new Error('DRM protected');
  const vids = mpd.video.filter(v => /mp4/.test(v.mime));
  const v = vids.find(x => x.height >= 360 && x.height <= 540) || vids.at(-1) || null;
  const a = [...mpd.audio].filter(x => /mp4/.test(x.mime)).at(-1) || null;
  const take = segs => { const out = []; let d = 0; for (const sg of segs) { out.push(sg); d += sg.duration || 0; if (d >= 20) break; } return [out, d]; };
  const grab = async (t) => {
    if (!t) return null;
    if (t.segs[0]?.whole) return null;
    const [segs, dur] = take(t.segs);
    const init = t.init ? await getBuf(t.init.url, t.init.range) : null;
    const parts = []; for (const sg of segs) parts.push(await getBuf(sg.url, sg.range));
    return { init, parts, dur };
  };
  const [vv, aa] = await Promise.all([grab(v), grab(a)]);
  let blob, dur = 0;
  if (vv && vv.init && isFmp4Init(vv.init) && (!aa || (aa.init && isFmp4Init(aa.init)))) {
    const mx = createMuxer();
    const out = [mx.init(aa ? buildInit(vv.init, aa.init) : vv.init)];
    vv.parts.forEach(p => out.push(aa ? mx.segment(p, 1) : p));
    if (aa) aa.parts.forEach(p => out.push(mx.segment(p, 2)));
    blob = new Blob(out, { type: 'video/mp4' }); dur = vv.dur;
  } else if (aa && aa.init) {
    blob = new Blob([aa.init, ...aa.parts], { type: 'audio/mp4' }); dur = aa.dur;
  } else throw new Error('this stream format can\'t be previewed');
  const src = URL.createObjectURL(blob);
  s.remove();
  const el2 = blob.type.startsWith('audio') ? el('audio', { controls: true, autoplay: true, src }) : el('video', { controls: true, autoplay: true, src, poster: m.thumbnail || '' });
  el2.dataset.blob = src;
  box.append(el2, el('div', { className: 'pv-status', textContent: `Preview: first ${Math.round(dur)} s${v ? ' at ' + (v.height ? v.height + 'p' : 'low quality') : ''}` }));
}

async function firstSegs(url, secs = 20) {
  let text = await (await fetch(url, { credentials: 'include' })).text();
  const pl = parseMedia(text, url);
  if (!pl.fmp4 || pl.segments[0]?.key) throw new Error('not fMP4');
  const out = []; let d = 0;
  for (const sg of pl.segments) { out.push(sg); d += sg.duration; if (d >= secs) break; }
  const init = await getBuf(pl.segments[0].map.url, pl.segments[0].map.range);
  const parts = []; for (const sg of out) parts.push(await getBuf(sg.url, sg.range));
  return { init, parts, dur: d };
}
async function previewHlsPair(box, s, m, vUrl, aUrl) {
  const [v, a] = await Promise.all([firstSegs(vUrl), firstSegs(aUrl)]);
  if (!isFmp4Init(v.init) || !isFmp4Init(a.init)) throw new Error('not fMP4');
  const mx = createMuxer();
  const out = [mx.init(buildInit(v.init, a.init))];
  v.parts.forEach(p => out.push(mx.segment(p, 1)));
  a.parts.forEach(p => out.push(mx.segment(p, 2)));
  const src = URL.createObjectURL(new Blob(out, { type: 'video/mp4' }));
  s.remove();
  const el2 = el('video', { controls: true, autoplay: true, src, poster: m.thumbnail || '' });
  el2.dataset.blob = src;
  box.append(el2, el('div', { className: 'pv-status', textContent: `Preview: first ${Math.round(v.dur)} s with sound` }));
}
