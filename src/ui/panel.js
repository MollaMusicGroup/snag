/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
import { getSettings, saveSettings, formatBytes, formatDuration, applyTemplate, sanitizeFolder, folderFor, smartTags, normalizeHostPattern, hostBlocked } from '../shared.js';
import { getDirHandle, setDirHandle, clearDirHandle, dirPermission } from '../fsdir.js';
import { openPreview, stopPreview } from './preview.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const send = msg => chrome.runtime.sendMessage(msg);
const mode = new URLSearchParams(location.search).get('mode') || 'popup';
document.body.classList.add('mode-' + mode);

/* ───────────── theme (System / Dark / Light) ───────────── */
const sysLight = matchMedia('(prefers-color-scheme: light)');
function applyTheme(pref) {
  const t = pref === 'light' || pref === 'dark' ? pref : (sysLight.matches ? 'light' : 'dark');
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('snag-theme', pref || 'system'); } catch {}
  showLogo(t);
}
sysLight.addEventListener('change', () => applyTheme(settings?.theme || 'system'));
// apply the last choice synchronously so the popup never flashes the wrong colours
(() => { let pref = 'system'; try { pref = localStorage.getItem('snag-theme') || 'system'; } catch {}
  document.documentElement.dataset.theme = pref === 'light' || pref === 'dark' ? pref : (sysLight.matches ? 'light' : 'dark'); })();

/* ───────────── Molla logo (fetched once, kept for offline use) ───────────── */
const LOGOS = { light: 'https://brand.molla.me/logos/logo-variant-3.svg', dark: 'https://brand.molla.me/logos/logo-variant-7.svg' };
async function logoFor(theme) {
  const key = 'logo:' + theme;
  const cached = (await chrome.storage.local.get(key))[key];
  if (cached) return cached;
  try {
    const r = await fetch(LOGOS[theme], { cache: 'force-cache' });
    const svg = r.ok ? await r.text() : '';
    if (/<svg[\s>]/i.test(svg)) {
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      chrome.storage.local.set({ [key]: url });
      return url;
    }
  } catch {}
  return LOGOS[theme];                                 // let <img> try the network directly
}
async function showLogo(theme) {
  const url = await logoFor(theme);
  for (const [id, withIcon] of [['brand-logo', true], ['about-logo', false]]) {
    const img = document.getElementById(id);
    if (!img) continue;
    img.onload = () => {
      img.hidden = false;
      if (withIcon) { document.getElementById('brand-icon').hidden = true; document.querySelector('.brand .sep').hidden = false; }
    };
    img.onerror = () => {
      img.hidden = true;
      if (withIcon) { document.getElementById('brand-icon').hidden = false; document.querySelector('.brand .sep').hidden = true; }
    };
    img.src = url;
  }
}

/* ───────────── settings sub-tabs ───────────── */
function showSubtab(name) {
  $$('.subtabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.stab === name)));
  $$('#view-settings .group[data-stab]').forEach(g => g.classList.toggle('shown', g.dataset.stab === name));
  try { localStorage.setItem('snag-subtab', name); } catch {}
}
$$('.subtabs button').forEach(b => b.onclick = () => { showSubtab(b.dataset.stab); $('main').scrollTop = 0; });
showSubtab((() => { try { return localStorage.getItem('snag-subtab') || 'general'; } catch { return 'general'; } })());
$('#about-version').textContent = chrome.runtime.getManifest().version;

let settings, tabId, windowId, media = [], jobs = [], dirHandle = null, currentUrl = '';
let showDownloaded = false;
const live = new Map(); // downloadId -> {bytes, t, speed}

function toast(t) {
  const el = $('#toast'); el.textContent = t; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 1800);
}

/* ───────────── navigation ───────────── */
function show(view) {
  $$('.tab, .tab-icon').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
}
$$('.tab, .tab-icon').forEach(b => b.onclick = () => show(b.dataset.view));
$('#btn-side').onclick = async () => {
  try { await chrome.sidePanel.open({ windowId }); window.close(); } catch (e) { toast('Side panel unavailable'); }
};

/* ───────────── media list ───────────── */
async function currentTab() {
  if (mode === 'tab') {
    const id = Number(new URLSearchParams(location.search).get('tab'));
    if (id) return chrome.tabs.get(id).catch(() => null);
  }
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return t;
}

async function loadMedia() {
  const t = await currentTab();
  if (!t) return;
  tabId = t.id; windowId = t.windowId; currentUrl = t.url || '';
  $('#page-title').textContent = t.title || t.url || '';
  $('#page-fav').src = t.favIconUrl || '../icons/icon16.png';
  media = (await send({ type: 'getMedia', tabId })) || [];
  renderMedia();
}

function visibleMedia() {
  const min = (settings.minSizeKB || 0) * 1024;
  // audio is always kept unless it's a tiny UI sound
  return media.filter(m => (showDownloaded || !m.hidden) && (m.kind !== 'file' || !m.size || m.size >= (m.isAudio ? Math.min(min, 30 * 1024) : min)))
    .sort((a, b) => (b.kind === 'hls') - (a.kind === 'hls') || (b.size || 0) - (a.size || 0));
}

const kbps = b => b ? Math.round(b / 1000) + ' kbps' : '';
const FMT_SHORT = { original: 'audio', mp3: 'MP3', wav: 'WAV', flac: 'FLAC' };
const FMT_NOTE = {
  original: 'The exact stream, no re-encoding — highest fidelity.',
  mp3: '320 kbps, 44.1 kHz. Plays everywhere.',
  wav: '16-bit, 44.1 kHz, uncompressed.',
  flac: '16-bit, 44.1 kHz, lossless and smaller than WAV.'
};

const parseTime = v => {
  v = String(v || '').trim(); if (!v) return null;
  const p = v.split(':').map(Number); if (p.some(isNaN)) return null;
  return p.reduce((a, x) => a * 60 + x, 0);
};
const fmtTime = t => t == null ? '' : formatDuration(t) || '0:00';

function renderReport(box, r, spectrogram) {
  const n = (v, unit, dp = 1) => v == null || !isFinite(v) ? '—' : `${Number(v).toFixed(dp)}${unit}`;
  box.innerHTML = `
    <p class="verdict ${r.verdict?.level || ''}"></p>
    ${spectrogram ? `<img alt="Spectrogram: frequency over time">` : ''}
    <div class="stats">
      <div class="stat"><b>${r.cutoffHz ? (r.cutoffHz / 1000).toFixed(1) + ' kHz' : '—'}</b><small>real bandwidth</small></div>
      <div class="stat"><b>${n(r.lufs, ' LUFS')}</b><small>loudness</small></div>
      <div class="stat"><b>${n(r.truePeak, ' dB')}</b><small>true peak</small></div>
      <div class="stat"><b>${r.bpm ? Math.round(r.bpm) : '—'}</b><small>BPM</small></div>
      <div class="stat"><b>${escapeHtml(r.key || '—')}</b><small>key${r.camelot ? ' · ' + r.camelot : ''}</small></div>
      <div class="stat"><b>${n(r.lra, ' LU')}</b><small>loudness range</small></div>
    </div>
    <p class="pv-status">${escapeHtml([r.codec, r.sampleRate ? (r.sampleRate / 1000).toFixed(1) + ' kHz' : ''].filter(Boolean).join(', '))}. Spotify and Apple Music play at about −14 LUFS; true peak should stay under −1 dB.</p>`;
  box.querySelector('.verdict').textContent = r.verdict?.label || '';
  if (spectrogram) box.querySelector('img').src = spectrogram;
}

function sourceLabel(m) {
  if (m.kind === 'ytlist') return m.listKind === 'channel' ? 'Channel' : 'Playlist';
  if (m.kind === 'yt') return 'YouTube';
  if (m.live) return 'Live';
  if (m.kind === 'hls' || m.kind === 'dash') return 'Stream';
  return m.isAudio ? 'Audio file' : 'Video file';
}

/* Every downloadable choice for an item */
function choices(m) {
  const out = [];
  const best = i => i === 0 ? 'best' : '';
  if (m.kind === 'ytlist') {
    out.push({ value: 'lv', mode: 'video', main: 'Best quality', sub: 'every video', size: null });
    out.push({ value: 'la', mode: 'audio', main: 'Best audio', sub: 'every video', size: null });
  } else if (m.kind === 'yt') {
    const a0 = m.audio[0];
    m.video.forEach(v => out.push({ value: 'v:' + v.itag, mode: 'video', videoItag: v.itag, audioItag: a0?.itag,
      main: v.label + (v.hdr ? ' HDR' : ''), sub: v.codec, size: (v.size || 0) + (a0?.size || 0) || null }));
    m.audio.forEach((a, i) => out.push({ value: 'a:' + a.itag, mode: 'audio', audioItag: a.itag,
      main: `${a.codec} ${kbps(a.bitrate)}`, sub: [a.lang, best(i)].filter(Boolean).join(', '), size: a.size }));
  } else if (m.kind === 'dash') {
    const a0 = m.audio[0];
    m.video.forEach(v => out.push({ value: 'dv:' + v.id, mode: 'video', videoRep: v.id, audioRep: a0?.id,
      main: v.label, sub: v.codec, size: (v.estSize || 0) + (a0?.estSize || 0) || null, approx: true }));
    m.audio.forEach((a, i) => out.push({ value: 'da:' + a.id, mode: 'audio', audioRep: a.id,
      main: `${a.codec} ${kbps(a.bandwidth)}`, sub: [a.lang, best(i)].filter(Boolean).join(', '), size: a.estSize, approx: true }));
  } else if (m.kind === 'hls') {
    m.variants.forEach(v => out.push({ value: 'h:' + v.url, mode: 'video', variantUrl: v.url, main: v.label, sub: '', size: v.estSize, approx: true }));
    m.audioOnly?.forEach(r => out.push({ value: 'r:' + r.url, mode: 'audio', audioOnlyUrl: r.url, main: r.label || 'Audio track', sub: '', size: null }));
    if (!m.audioOnly?.length) out.push({ value: 'x', mode: 'audio', variantUrl: m.variants[0]?.url, main: 'Best available', sub: 'taken from the video', size: null });
  } else if (m.isAudio) {
    out.push({ value: 'f', mode: 'audio', main: `${m.ext.toUpperCase()} file`, sub: 'as published', size: m.size });
  } else {
    out.push({ value: 'f', mode: 'video', main: `${m.ext.toUpperCase()} file`, sub: 'as published', size: m.size });
    out.push({ value: 'x', mode: 'audio', main: 'Soundtrack', sub: 'taken from the video', size: null });
  }
  return out;
}

const cardState = new Map(); // item id → { mode, sel: {video, audio}, fmt, also, nameEdited }
function stateOf(m) {
  if (!cardState.has(m.id)) {
    const cs = choices(m);
    const hasV = cs.some(c => c.mode === 'video'), hasA = cs.some(c => c.mode === 'audio');
    cardState.set(m.id, {
      mode: !hasV || (settings.defaultMode === 'audio' && hasA) ? 'audio' : 'video',
      sel: { video: cs.find(c => c.mode === 'video')?.value, audio: cs.find(c => c.mode === 'audio')?.value },
      fmt: settings.audioFormat, also: !!settings.alsoAudio, nameEdited: false
    });
  }
  return cardState.get(m.id);
}
function currentChoice(m) {
  const st = stateOf(m);
  const list = choices(m).filter(c => c.mode === st.mode);
  return list.find(c => c.value === st.sel[st.mode]) || list[0];
}

// size of the file the user will actually get (conversions change it)
function audioSize(m, ch, fmt) {
  const d = m.duration || 0;
  if (fmt === 'original') return { size: ch.size, approx: !!ch.approx };
  if (!d) return { size: null };
  if (fmt === 'wav') return { size: Math.round(d * 44100 * 2 * 2) + 44, approx: true };
  if (fmt === 'mp3') return { size: Math.round(d * 320000 / 8), approx: true };
  return { size: Math.round(d * 44100 * 2 * 2 * 0.6), approx: true }; // FLAC ≈ 60% of WAV for music
}

function outExt(m, ch, fmt) {
  if (ch.mode === 'audio') {
    if (fmt !== 'original') return fmt;
    if (m.kind === 'yt') { const a = m.audio.find(x => x.itag === ch.audioItag); return a?.codec === 'Opus' ? 'opus' : 'm4a'; }
    if (m.kind === 'dash') { const a = m.audio.find(x => x.id === ch.audioRep); return a?.codec === 'Opus' ? 'opus' : 'm4a'; }
    if (m.isAudio) return m.ext;
    return 'm4a';
  }
  if (m.kind === 'yt' || m.kind === 'dash') return m.ext;
  if (m.kind === 'hls') return settings.hlsToMp4 ? 'mp4' : 'ts';
  return m.ext;
}

function renderMedia() {
  const list = $('#media-list');
  const items = visibleMedia();
  $('#media-empty').hidden = items.length > 0;
  const curHost = (() => { try { return new URL(currentUrl).hostname; } catch { return ''; } })();
  const blocked = hostBlocked(curHost, settings.blocklist);
  const nHidden = media.filter(m => m.hidden).length;
  $('#media-empty .empty-title b').textContent = blocked ? 'This site is blocked' : nHidden ? 'All caught up' : 'Nothing playing yet';
  $('#media-empty .muted').textContent = blocked ? 'You blocked it in Settings → Blocked websites, so Snag ignores it.' : nHidden
    ? 'Everything from this page is in Downloads. Play something else to grab more.'
    : 'Start the video or song on this page — it shows up here as soon as it streams.';
  $('#btn-shown').hidden = !nHidden;
  $('#btn-shown').textContent = showDownloaded ? 'Hide downloaded' : `Show downloaded (${nHidden})`;
  $('#btn-all').hidden = items.filter(m => !m.hidden).length < 2;
  const nNew = items.filter(m => !m.hidden).length;
  const pill = $('#cnt-media'); pill.textContent = nNew; pill.dataset.n = nNew; pill.hidden = !nNew;

  const keep = new Set(items.map(i => i.id));
  $$('.item', list).forEach(c => { if (!keep.has(c.dataset.id)) { stopPreview($('.preview', c)); c.remove(); } });

  items.forEach((m, idx) => {
    let card = list.querySelector(`.item[data-id="${m.id}"]`);
    if (!card) {
      card = $('#tpl-media').content.firstElementChild.cloneNode(true);
      card.dataset.id = m.id;
      wireMediaCard(card);
    }
    card.classList.toggle('downloaded', !!m.hidden);
    card.classList.remove('leaving');
    try { paintCard(card, m); } catch (e) { console.error('Snag: could not draw item', m, e); }
    if (list.children[idx] !== card) list.insertBefore(card, list.children[idx] || null);
  });
}

function paintCard(card, m) {
  const img = $('.thumb img', card);
  if (m.thumbnail && img.getAttribute('src') !== m.thumbnail) { img.src = m.thumbnail; img.hidden = false; img.onerror = () => (img.hidden = true); }
  $('.src', card).textContent = sourceLabel(m);
  $('.dur', card).textContent = m.live ? '● live' : (m.duration ? formatDuration(m.duration) : '');
  $('.title', card).textContent = m.title || m.url.split('/').pop().split('?')[0];
  $('.title', card).title = m.title || m.url;
  $('.by', card).textContent = m.author || m.site || '';
  $('.by', card).title = m.kind === 'yt' ? `YouTube client: ${m.source || '—'}${m.reason ? '\n' + m.reason : ''}` : '';

  const noStreams = m.kind === 'yt' && !m.video.length && !m.audio.length;
  const warn = $('.warn', card);
  warn.hidden = !noStreams && !m.drm;
  if (m.drm) warn.textContent = 'This one is copy-protected (DRM), so it can’t be saved.';
  else if (noStreams) warn.innerHTML = `YouTube didn’t hand over this video${m.reason ? ` (${escapeHtml(m.reason.split(' · ')[0])})` : ''}. <button class="text-btn yt-retry">Try again</button>`;
  const off = !!m.drm || noStreams;
  $('.go', card).disabled = off; $('.caret', card).disabled = off;
  if (off) { $('.go-label', card).textContent = 'Can’t download'; $('.go-q', card).textContent = ''; $('.go-size', card).textContent = ''; return; }

  const st = stateOf(m), ch = currentChoice(m);
  const audio = st.mode === 'audio';
  const isList = m.kind === 'ytlist';
  $('.go-label', card).textContent = isList ? (audio ? `Download all as ${FMT_SHORT[st.fmt]}` : 'Download all videos')
    : m.live ? 'Record live' : audio ? `Download ${FMT_SHORT[st.fmt]}` : 'Download video';
  $('.go-q', card).textContent = audio ? (st.fmt === 'original' ? ch.main : '') : ch.main;
  const est = audio ? audioSize(m, ch, st.fmt) : { size: ch.size, approx: !!ch.approx };
  $('.go-size', card).textContent = m.live || isList ? '' : est.size ? formatBytes(est.size, { approx: est.approx }) : 'size unknown';
  if (isList) $('.go-q', card).textContent = '';
  const clipTxt = st.trim ? `${fmtTime(st.trim.start)}–${st.trim.end != null ? fmtTime(st.trim.end) : 'end'}` : '';
  if (clipTxt && !isList) { $('.go-q', card).textContent = 'clip ' + clipTxt; $('.go-size', card).textContent = ''; }
  $('.clip-note', card).textContent = clipTxt;
  $('.clip', card).hidden = isList || m.live || !settings.featClip;
  const hasExtras = settings.featExtras && m.kind === 'yt' && (m.captions?.length || m.description);
  $('.extras', card).hidden = !hasExtras;
  if (hasExtras && !$('.subs', card).dataset.init) {
    $('.subs', card).dataset.init = '1';
    (m.captions || []).forEach((c, i) => $('.subs', card).add(new Option(`${c.name}${c.auto ? ' (auto-generated)' : ''}`, String(i))));
    $('.desc', card).hidden = !m.description;
  }
  $('.check', card).hidden = isList || m.live || !settings.featAudioCheck;
  $('.tag-row', card).hidden = isList || !settings.featTags;
  $('.fname', card).closest('.field').hidden = isList;
  $('.thumb', card).disabled = isList || !settings.featPreview;
  card.classList.toggle('no-preview', isList || !settings.featPreview);
  if (isList) $('.by', card).textContent = m.count ? `${m.count} videos` : (m.listKind === 'channel' ? 'All uploads from this channel' : 'Every video in this playlist');
  if (!st.tagsEdited) {
    const t = smartTags({ title: m.title, author: m.author, year: m.year });
    $('.tag-artist', card).value = t.artist; $('.tag-title', card).value = t.title;
  }

  // sheet
  const cs = choices(m);
  $$('.mode button', card).forEach(b => {
    b.setAttribute('aria-checked', String(b.dataset.mode === st.mode));
    b.disabled = !cs.some(c => c.mode === b.dataset.mode);
  });
  const qlist = $('.qlist', card), opts = cs.filter(c => c.mode === st.mode);
  const sig = st.mode + '|' + opts.map(o => o.value + o.size).join(',');
  if (qlist.dataset.sig !== sig) {
    qlist.dataset.sig = sig; qlist.innerHTML = '';
    opts.forEach(o => {
      const r = document.createElement('button');
      r.className = 'qrow'; r.setAttribute('role', 'radio'); r.dataset.value = o.value;
      r.innerHTML = `<span class="dot"></span><span><span class="q-main"></span> <span class="q-sub"></span></span><span class="q-size"></span>`;
      r.querySelector('.q-main').textContent = o.main;
      r.querySelector('.q-sub').textContent = o.sub || '';
      r.querySelector('.q-size').textContent = o.size ? formatBytes(o.size, { approx: !!o.approx }) : '';
      qlist.append(r);
    });
  }
  qlist.hidden = opts.length < 2;
  $$('.qrow', qlist).forEach(r => r.setAttribute('aria-checked', String(r.dataset.value === ch.value)));
  const showFmt = audio || (st.also && !m.isAudio);
  $('.fmt', card).hidden = !showFmt;
  $$('.chips button', card).forEach(b => b.setAttribute('aria-checked', String(b.dataset.fmt === st.fmt)));
  $('.fmt-note', card).textContent = FMT_NOTE[st.fmt];
  $('.also', card).hidden = audio || m.isAudio || m.live;
  $('.also input', card).checked = st.also;
  $('.ext', card).textContent = '.' + outExt(m, ch, st.fmt);
  if (!st.nameEdited) {
    const quality = audio || m.kind === 'file' ? '' : ch.main;
    $('.fname', card).value = applyTemplate(settings.nameTemplate, { title: m.title, site: m.site, quality, ext: outExt(m, ch, st.fmt) });
  }
  const target = $('.target', card);
  if (!target.dataset.init) {
    target.dataset.init = '1';
    target.value = settings.target === 'disk' && !dirHandle ? 'downloads' : settings.target;
    $('.folder', card).value = m.kind === 'ytlist' ? [folderFor(settings, 'youtube.com'), sanitizeFolder(m.title)].filter(Boolean).join('/') : folderFor(settings, m.site || '');
  }
  target.options[1].disabled = !dirHandle;
  syncFolderLabel(card);
}

function syncFolderLabel(card) {
  const t = $('.target', card).value;
  $('.folder-wrap', card).hidden = t === 'ask';
  $('.folder-label', card).textContent = t === 'disk' ? `Sub-folder inside “${dirHandle?.name || ''}”` : 'Sub-folder inside Downloads';
}

function toggleSheet(card, force) {
  const open = force ?? $('.sheet', card).hidden;
  $('.sheet', card).hidden = !open;
  $('.caret', card).setAttribute('aria-expanded', String(open));
}

function wireMediaCard(card) {
  const item = () => media.find(x => x.id === card.dataset.id);
  const repaint = () => { const m = item(); if (m) paintCard(card, m); };
  $('.caret', card).onclick = () => toggleSheet(card);
  card.addEventListener('click', e => {
    const m = item(); if (!m) return;
    const st = stateOf(m);
    const modeBtn = e.target.closest('.mode button');
    if (modeBtn && !modeBtn.disabled) { st.mode = modeBtn.dataset.mode; repaint(); return; }
    const row = e.target.closest('.qrow');
    if (row) { st.sel[st.mode] = row.dataset.value; repaint(); return; }
    const chip = e.target.closest('.chips button[data-fmt]');
    if (chip) { st.fmt = chip.dataset.fmt; repaint(); return; }
    if (e.target.closest('.yt-retry')) { send({ type: 'yt-refresh', tabId }); toast('Asking YouTube again…'); }
  });
  $('.also input', card).onchange = e => { const m = item(); if (m) { stateOf(m).also = e.target.checked; repaint(); } };
  $('.fname', card).oninput = () => { const m = item(); if (m) stateOf(m).nameEdited = true; };
  for (const sel of ['.tag-artist', '.tag-title']) $(sel, card).oninput = () => { const m = item(); if (m) stateOf(m).tagsEdited = true; };
  const setClip = () => {
    const m = item(); if (!m) return;
    const a = parseTime($('.t-start', card).value), b = parseTime($('.t-end', card).value);
    stateOf(m).trim = a == null && b == null ? null : { start: a || 0, end: b };
    if (stateOf(m).trim && b != null && b <= (a || 0)) { stateOf(m).trim = null; toast('The end has to be after the start'); }
    repaint();
  };
  $('.t-start', card).onchange = setClip; $('.t-end', card).onchange = setClip;
  const fromPreview = which => {
    const el = $('.preview video, .preview audio', card);
    if (!el) return toast('Open the preview first (click the thumbnail)');
    // HLS / DASH previews are short samples from the start, so their clock matches the real timeline
    $(which, card).value = fmtTime(Math.floor(el.currentTime));
    setClip();
  };
  $('.set-start', card).onclick = e => { e.preventDefault(); fromPreview('.t-start'); };
  $('.set-end', card).onclick = e => { e.preventDefault(); fromPreview('.t-end'); };
  $('.clip-clear', card).onclick = () => { $('.t-start', card).value = ''; $('.t-end', card).value = ''; setClip(); };
  $('.check', card).onclick = async () => {
    const m = item(); if (!m) return;
    const box = $('.report', card);
    box.hidden = false; box.innerHTML = '<p class="pv-status">Downloading the audio and checking it…</p>';
    const r = await send({ type: 'analyze-item', item: m, choice: currentChoice(m) });
    if (!r?.ok) { box.innerHTML = '<p class="pv-status"></p>'; box.firstChild.textContent = 'Couldn’t check this audio: ' + (r?.error || 'no answer'); return; }
    renderReport(box, r.report, r.report.spectrogram);
  };
  $('.target', card).onchange = () => syncFolderLabel(card);
  $('.copy', card).onclick = async () => { await navigator.clipboard.writeText(item().url); toast('Link copied'); };
  $('.hide', card).onclick = async () => { await send({ type: 'hideMedia', tabId, id: item().id }); };

  const pv = $('.preview', card);
  $('.thumb', card).onclick = () => {
    const open = pv.hidden;
    pv.hidden = !open; card.classList.toggle('previewing', open);
    open ? openPreview(pv, item()) : stopPreview(pv);
  };

  $('.go', card).onclick = async () => {
    const m = item(); if (!m) return;
    const st = stateOf(m), ch = currentChoice(m);
    const custom = $('.where', card).open;
    const opts = {
      mode: ch.mode, videoItag: ch.videoItag, audioItag: ch.audioItag, variantUrl: ch.variantUrl, audioOnlyUrl: ch.audioOnlyUrl,
      videoRep: ch.videoRep, audioRep: ch.audioRep, audioFormat: st.fmt, alsoAudio: ch.mode === 'video' && st.also,
      trim: st.trim || undefined,
      tags: settings.featTags ? { artist: $('.tag-artist', card).value.trim(), title: $('.tag-title', card).value.trim() } : undefined,
      subs: $('.subs', card).value !== '' && m.captions ? [m.captions[Number($('.subs', card).value)]] : undefined,
      saveDescription: !$('.extras', card).hidden && $('.desc input', card).checked,
      ...(st.nameEdited || custom ? { filename: $('.fname', card).value.trim() } : {}),
      ...(custom ? { folder: sanitizeFolder($('.folder', card).value), target: $('.target', card).value } : {})
    };
    if (!(await ensureDiskAccess(opts.target || settings.target))) opts.target = 'downloads';
    const job = await send({ type: 'download', item: m, opts });
    if (job?.error) return toast(job.error);
    stopPreview(pv); pv.hidden = true; card.classList.remove('previewing');
    toggleSheet(card, false);
    if (!showDownloaded) card.classList.add('leaving');
    await send({ type: 'hideMedia', tabId, id: m.id });
    toast(job?.batch ? `${job.batch} downloads queued — see Downloads` : ch.mode === 'audio' ? 'Audio is downloading — see Downloads' : 'Video is downloading — see Downloads');
  };
}

async function ensureDiskAccess(target) {
  if (target !== 'disk') return true;
  if (!dirHandle) { toast('Choose a folder in Settings first'); return false; }
  try { return (await dirPermission(dirHandle, true)) === 'granted'; } catch { return false; }
}

$('#btn-clear').onclick = () => send({ type: 'clearMedia', tabId });
$('#btn-shown').onclick = () => { showDownloaded = !showDownloaded; renderMedia(); };
$('#btn-all').onclick = async () => {
  await ensureDiskAccess(settings.target);
  for (const m of visibleMedia().filter(m => !m.hidden && !m.drm && !m.live && !(m.kind === 'yt' && !m.audio.length && !m.video.length))) {
    const st = stateOf(m), ch = currentChoice(m);
    const job = await send({ type: 'download', item: m, opts: { mode: ch.mode, videoItag: ch.videoItag, audioItag: ch.audioItag, variantUrl: ch.variantUrl,
      audioOnlyUrl: ch.audioOnlyUrl, videoRep: ch.videoRep, audioRep: ch.audioRep, audioFormat: st.fmt, alsoAudio: ch.mode === 'video' && st.also } });
    if (!job?.error) await send({ type: 'hideMedia', tabId, id: m.id });
  }
  toast('Everything is downloading'); show('jobs');
};

/* ───────────── jobs ───────────── */
let jobFilter = 'all';
$$('#job-filter button').forEach(b => b.onclick = () => {
  jobFilter = b.dataset.f;
  $$('#job-filter button').forEach(x => x.classList.toggle('on', x === b));
  renderJobs();
});
$('#btn-clear-hist').onclick = () => send({ type: 'clearHistory' });

const ACTIVE = new Set(['queued', 'downloading', 'paused', 'starting']);
const STATE_LABEL = { starting: 'Starting', queued: 'Waiting', downloading: 'Downloading', paused: 'Paused', done: 'Saved', error: 'Failed', cancelled: 'Cancelled' };

async function pollBrowserDownloads() {
  const ids = jobs.filter(j => ACTIVE.has(j.state) && j.downloadId != null && j.kind === 'file').map(j => j.downloadId);
  if (!ids.length) return;
  const now = performance.now();
  for (const id of ids) {
    const [d] = await chrome.downloads.search({ id });
    if (!d) continue;
    const prev = live.get(id);
    let speed = prev?.speed || 0;
    if (prev && now - prev.t > 300) {
      const inst = (d.bytesReceived - prev.bytes) / ((now - prev.t) / 1000);
      speed = speed ? speed * 0.6 + inst * 0.4 : inst;
    }
    live.set(id, { bytes: d.bytesReceived, t: now, speed, total: d.totalBytes > 0 ? d.totalBytes : null, paused: d.paused });
  }
  renderJobs();
}

function jobProgress(j) {
  const l = j.downloadId != null && j.kind === 'file' ? live.get(j.downloadId) : null;
  const received = l ? l.bytes : j.received || 0;
  const total = l ? (l.total ?? j.total) : j.total;
  const approx = l ? false : !!j.totalApprox && j.state !== 'done';
  const speed = j.state === 'downloading' ? (l ? l.speed : j.speed || 0) : 0;
  return { received, total, approx, speed };
}

function eta(sec) {
  if (!isFinite(sec) || sec <= 0) return '';
  if (sec < 60) return `${Math.ceil(sec)}s left`;
  if (sec < 3600) return `${Math.ceil(sec / 60)} min left`;
  return `${Math.floor(sec / 3600)}h ${Math.ceil((sec % 3600) / 60)}m left`;
}

function actionBtn(icon, title, fn) {
  const b = document.createElement('button');
  b.className = 'icon-btn'; b.title = title; b.setAttribute('aria-label', title);
  b.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16">${icon}</svg>`;
  b.onclick = fn; return b;
}
const IC = {
  pause: '<path fill="currentColor" d="M7 5h3v14H7zM14 5h3v14h-3z"/>',
  play: '<path fill="currentColor" d="M8 5v14l11-7z"/>',
  stop: '<rect fill="currentColor" x="6" y="6" width="12" height="12" rx="2"/>',
  x: '<path fill="none" stroke="currentColor" stroke-width="2" d="M6 6l12 12M18 6 6 18"/>',
  folder: '<path fill="none" stroke="currentColor" stroke-width="2" d="M3 6h6l2 2h10v11H3z"/>',
  open: '<path fill="none" stroke="currentColor" stroke-width="2" d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  retry: '<path fill="none" stroke="currentColor" stroke-width="2" d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4"/>',
  trash: '<path fill="none" stroke="currentColor" stroke-width="2" d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'
};

function renderJobs() {
  const list = $('#job-list');
  const activeN = jobs.filter(j => ACTIVE.has(j.state)).length;
  const pill = $('#cnt-jobs'); pill.textContent = activeN; pill.dataset.n = activeN; pill.hidden = !activeN;
  const filtered = jobs.filter(j => jobFilter === 'all' || (jobFilter === 'active' && ACTIVE.has(j.state)) ||
    (jobFilter === 'done' && j.state === 'done') || (jobFilter === 'failed' && ['error', 'cancelled'].includes(j.state)));
  $('#jobs-empty').hidden = filtered.length > 0;

  const keep = new Set(filtered.map(j => j.id));
  $$('.job', list).forEach(c => { if (!keep.has(c.dataset.id)) c.remove(); });

  filtered.forEach((j, idx) => {
    let card = list.querySelector(`.job[data-id="${j.id}"]`);
    if (!card) { card = $('#tpl-job').content.firstElementChild.cloneNode(true); card.dataset.id = j.id; }
    card.className = 'job ' + j.state;
    const th = j.thumbnail || '';
    const favEl = $('.fav', card);
    const want = th || j.favicon || '../icons/icon16.png';
    if (favEl.getAttribute('src') !== want) { favEl.src = want; favEl.onerror = () => { favEl.src = '../icons/icon16.png'; $('.j-thumb', card).classList.remove('has-img'); }; }
    $('.j-thumb', card).classList.toggle('has-img', !!th);
    $('.j-title', card).textContent = `${j.name}.${j.ext}` + (j.extraFiles ? `  +${j.extraFiles} file` : '');
    $('.j-title', card).title = (j.savedPath || `${j.folder ? j.folder + '/' : ''}${j.name}.${j.ext}`) + (j.outputs?.length > 1 ? '\nSaved: ' + j.outputs.join(', ') : '');

    const { received, total, approx, speed } = jobProgress(j);
    const where = j.target === 'disk' ? (j.savedPath ? j.savedPath.split('/').slice(0, -1).join('/') : (dirHandle?.name || 'Disk folder')) : (j.saveAs ? 'Chosen location' : 'Downloads' + (j.folder ? '/' + j.folder : ''));
    const phase = j.phase === 'converting' ? ` — ${j.phaseLabel || 'Converting'} ${Math.round((j.convertPct || 0) * 100)}%`
      : j.phase === 'saving' ? ' — saving' : j.phase === 'audio' ? ' (audio stream)' : j.phase === 'video' && j.kind === 'yt' ? ' (video stream)' : j.phase === 'live' ? ' (recording live)' : '';
    $('.j-sub', card).innerHTML = `<span class="st ${j.state}">${STATE_LABEL[j.state] || j.state}${j.state === 'downloading' ? phase : ''}</span> · ${j.state === 'done' && j.outputs?.length > 1 ? escapeHtml(j.outputs.map(o => o.split(' ')[0].toUpperCase()).join(' + ')) + ' · ' : ''}${j.quality ? escapeHtml(j.quality) + ' · ' : ''}${escapeHtml(where)}${j.error ? ' · ' + escapeHtml(j.error) : ''}${j.note ? ' · ' + escapeHtml(j.note) : ''}`;

    if (j.batch) $('.j-sub', card).insertAdjacentHTML('afterbegin', `<span class="j-batch">${j.batch.index} of ${j.batch.of} · </span>`);
    if (j.state === 'queued') $('.j-sub .st', card).textContent = j.ytPending ? 'Waiting — links fetched when it starts' : (j.notBefore > Date.now() ? 'Retrying soon' : 'Waiting for a free slot');
    const rep = $('.j-report', card);
    rep.hidden = !j.analysis;
    if (j.analysis) {
      const a = j.analysis;
      const bits = [a.lufs != null ? `${a.lufs.toFixed(1)} LUFS` : '', a.bpm ? `${Math.round(a.bpm)} BPM` : '', a.key ? `${a.key}${a.camelot ? ' (' + a.camelot + ')' : ''}` : '',
        a.cutoffHz ? `${(a.cutoffHz / 1000).toFixed(1)} kHz` : ''].filter(Boolean);
      $('.j-summary', card).textContent = bits.join(' · ');
      if (!rep.dataset.wired) {
        rep.dataset.wired = '1';
        rep.addEventListener('toggle', async () => {
          if (!rep.open || rep.dataset.loaded) return;
          rep.dataset.loaded = '1';
          const key = 'spec:' + j.id;
          const spec = (await chrome.storage.local.get(key))[key];
          renderReport($('.report', rep), (jobs.find(x => x.id === j.id) || j).analysis, spec);
        });
      }
    }

    const pct = total ? Math.min(100, (received / total) * 100) : 0;
    const bar = $('.meter', card);
    const indet = ACTIVE.has(j.state) && !total;
    bar.classList.toggle('indet', indet && j.state === 'downloading');
    $('.meter i', card).style.width = j.state === 'done' ? '100%' : ledWidth(pct, bar);

    const totalTxt = total ? formatBytes(total, { approx }) : 'Unknown';
    let bytes;
    if (j.state === 'done') bytes = `<b>${formatBytes(total || received)}</b>`;
    else bytes = `<b>${received ? formatBytes(received) : '0 B'}</b> of ${totalTxt}${total ? ` · ${pct.toFixed(pct < 10 ? 1 : 0)}%` : ''}`;
    if (j.segTotal && ACTIVE.has(j.state)) bytes += ` · ${j.segDone}/${j.segTotal} parts`;
    $('.j-bytes', card).innerHTML = bytes;
    let rate = '';
    if (j.state === 'downloading' && j.phase === 'converting') {
      $('.meter i', card).style.width = ledWidth((j.convertPct || 0) * 100, bar);
      bar.classList.remove('indet');
    }
    if (j.state === 'downloading' && ['converting', 'saving'].includes(j.phase)) rate = '';
    else if (j.state === 'downloading' && speed > 0) {
      rate = formatBytes(speed) + '/s';
      if (total && !j.live) rate += ' · ' + eta((total - received) / speed);
    } else if (j.state === 'done' && j.finishedAt && j.startedAt) {
      const secs = (j.finishedAt - j.startedAt) / 1000;
      rate = 'took ' + (secs < 1 ? '<1s' : secs < 60 ? Math.round(secs) + 's' : formatDuration(secs));
    }
    $('.j-rate', card).textContent = rate;

    const act = $('.j-actions', card);
    const sig = j.state + (j.live ? 'L' : '') + (j.downloadId ?? '');
    if (act.dataset.sig !== sig) {
      act.dataset.sig = sig; act.innerHTML = '';
      if (j.state === 'downloading' && j.live) act.append(actionBtn(IC.stop, 'Stop recording & save', () => send({ type: 'stopLive', jobId: j.id })));
      if (j.state === 'downloading') act.append(actionBtn(IC.pause, 'Pause', () => send({ type: 'pause', jobId: j.id })));
      if (j.state === 'paused') act.append(actionBtn(IC.play, 'Resume', () => send({ type: 'resume', jobId: j.id })));
      if (ACTIVE.has(j.state)) act.append(actionBtn(IC.x, 'Cancel', () => send({ type: 'cancel', jobId: j.id })));
      if (j.state === 'done' && j.downloadId != null) {
        act.append(actionBtn(IC.open, 'Open file', () => chrome.downloads.open(j.downloadId).catch(() => toast('File was moved or deleted'))));
        act.append(actionBtn(IC.folder, 'Show in folder', () => chrome.downloads.show(j.downloadId)));
      }
      if (['error', 'cancelled'].includes(j.state)) act.append(actionBtn(IC.retry, 'Retry', () => send({ type: 'retry', jobId: j.id })));
      if (!ACTIVE.has(j.state)) act.append(actionBtn(IC.trash, 'Remove from list', () => send({ type: 'removeJob', jobId: j.id })));
    }
    if (list.children[idx] !== card) list.insertBefore(card, list.children[idx] || null);
  });
}
// light whole LEDs only (segment = 7px + 3px gap)
const ledWidth = pct => Math.max(0, Math.min(100, pct)) + '%';
const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function loadJobs() { jobs = (await chrome.storage.local.get('jobs')).jobs || []; renderJobs(); }

/* ───────────── settings ───────────── */
function renderSettings() {
  $('#s-template').value = settings.nameTemplate;
  $('#tpl-preview').textContent = applyTemplate(settings.nameTemplate, { title: 'Big Buck Bunny', site: 'example.com', quality: '1080p', ext: 'mp4' }) + '.mp4';
  $$('#s-target input').forEach(r => { r.checked = r.value === settings.target; r.disabled = r.value === 'disk' && !dirHandle; });
  $('#disk-name').textContent = dirHandle ? `📁 ${dirHandle.name}` : 'No folder chosen yet';
  $('#btn-unpick').hidden = !dirHandle;
  $('#btn-pick').textContent = dirHandle ? 'Change folder…' : 'Choose folder…';
  $('#s-folder').value = settings.folder;
  $('#s-mp4').checked = settings.hlsToMp4;
  $('#s-conc').value = settings.concurrency; $('#conc-val').textContent = settings.concurrency;
  $('#s-min').value = settings.minSizeKB;
  $('#s-mode').value = settings.defaultMode;
  $$('#s-theme button').forEach(b => b.classList.toggle('on', b.dataset.theme === (settings.theme || 'system')));
  $$('[data-feat]').forEach(i => { i.checked = !!settings[i.dataset.feat]; });
  const bl = $('#block-list'); bl.innerHTML = '';
  (settings.blocklist || []).forEach((p, i) => {
    const el = document.createElement('div'); el.className = 'rule';
    el.innerHTML = '<span></span>'; el.querySelector('span').textContent = p;
    el.append(actionBtn(IC.x, 'Unblock', () => update({ blocklist: settings.blocklist.filter((_, k) => k !== i) })));
    bl.append(el);
  });
  $('#s-par').value = String(settings.maxParallel);
  $('#s-afmt').value = settings.audioFormat;
  const rules = $('#site-rules'); rules.innerHTML = '';
  settings.siteFolders.forEach((r, i) => {
    const el = document.createElement('div'); el.className = 'rule';
    el.innerHTML = `<span><b></b> → </span>`;
    el.querySelector('b').textContent = r.host; el.querySelector('span').append(r.folder || '(root)');
    el.append(actionBtn(IC.x, 'Remove', () => update({ siteFolders: settings.siteFolders.filter((_, k) => k !== i) })));
    rules.append(el);
  });
  $('#recent-folders').innerHTML = settings.recentFolders.map(f => `<option value="${escapeHtml(f)}">`).join('');
}
async function update(patch) { settings = await saveSettings(patch); renderSettings(); }

$('#s-template').oninput = e => update({ nameTemplate: e.target.value || '{title}' });
$$('#tpl-chips button').forEach(b => b.onclick = () => {
  const i = $('#s-template'); const v = i.value; const p = i.selectionStart ?? v.length;
  const sep = v && p === v.length && !/\s$/.test(v) ? ' - ' : '';
  update({ nameTemplate: v.slice(0, p) + sep + b.dataset.t + v.slice(p) });
});
$$('#s-target input').forEach(r => r.onchange = () => update({ target: r.value }));
$('#s-folder').onchange = e => update({ folder: sanitizeFolder(e.target.value) });
$('#s-mp4').onchange = e => update({ hlsToMp4: e.target.checked });
$('#s-conc').oninput = e => update({ concurrency: Number(e.target.value) });
$('#s-min').onchange = e => update({ minSizeKB: Math.max(0, Number(e.target.value) || 0) });
$('#s-mode').onchange = e => update({ defaultMode: e.target.value });
$$('#s-theme button').forEach(b => b.onclick = async () => { await update({ theme: b.dataset.theme }); applyTheme(b.dataset.theme); });
$$('[data-feat]').forEach(i => i.onchange = async () => { await update({ [i.dataset.feat]: i.checked }); cardState.clear(); $('#media-list').innerHTML = ''; renderMedia(); });
const addBlock = async raw => {
  const p = normalizeHostPattern(raw);
  if (!p || !/^[a-z0-9*.-]+$/.test(p)) return toast('Enter a site like example.com or *.example.com');
  if ((settings.blocklist || []).includes(p)) return toast('Already blocked');
  await update({ blocklist: [...(settings.blocklist || []), p] });
  toast(`Blocked ${p}`);
};
$('#btn-block').onclick = () => { addBlock($('#block-input').value); $('#block-input').value = ''; };
$('#block-input').onkeydown = e => { if (e.key === 'Enter') $('#btn-block').click(); };
$('#btn-block-current').onclick = async () => { const t = await currentTab(); if (t?.url && /^https?:/.test(t.url)) addBlock(new URL(t.url).hostname); else toast('This tab isn’t a website'); };
$('#s-par').onchange = e => update({ maxParallel: Number(e.target.value) });
$('#s-afmt').onchange = e => update({ audioFormat: e.target.value });
$('#btn-add-rule').onclick = () => {
  const host = $('#rule-host').value.trim().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  if (!host) return;
  update({ siteFolders: [...settings.siteFolders.filter(r => r.host !== host), { host, folder: sanitizeFolder($('#rule-folder').value) }] });
  $('#rule-host').value = $('#rule-folder').value = '';
};
$('#btn-pick').onclick = async () => {
  if (mode === 'popup') {
    // the system folder picker closes extension popups, so do it in a tab
    chrome.tabs.create({ url: chrome.runtime.getURL('ui/panel.html?mode=tab&view=settings&pick=1') });
    return window.close();
  }
  try {
    const h = await window.showDirectoryPicker({ id: 'snag', mode: 'readwrite', startIn: 'downloads' });
    await setDirHandle(h); dirHandle = h;
    await update({ target: 'disk', diskFolderName: h.name });
    toast(`Saving to “${h.name}”`);
  } catch (e) { if (e.name !== 'AbortError') toast(e.message); }
};
$('#btn-unpick').onclick = async () => { await clearDirHandle(); dirHandle = null; await update({ target: settings.target === 'disk' ? 'downloads' : settings.target, diskFolderName: '' }); };

/* ───────────── live updates ───────────── */
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'session' && ch['media:' + tabId]) { media = ch['media:' + tabId].newValue || []; renderMedia(); }
  if (area === 'local' && ch.jobs) { jobs = ch.jobs.newValue || []; renderJobs(); }
  if (area === 'local' && ch.settings) { settings = { ...settings, ...ch.settings.newValue }; }
});
if (mode !== 'tab') {
  chrome.tabs.onActivated.addListener(() => { cardState.clear(); $('#media-list').innerHTML = ''; loadMedia(); });
  chrome.tabs.onUpdated.addListener((id, info) => { if (id === tabId && (info.title || info.favIconUrl)) loadMedia(); });
}

(async () => {
  settings = await getSettings();
  applyTheme(settings.theme || 'system');
  dirHandle = await getDirHandle();
  renderSettings();
  await Promise.all([loadMedia(), loadJobs()]);
  const p = new URLSearchParams(location.search);
  if (p.get('view')) show(p.get('view'));
  else if (!visibleMedia().length && jobs.some(j => ACTIVE.has(j.state))) show('jobs');
  if (p.get('pick')) $('#btn-pick').focus();
  setInterval(pollBrowserDownloads, 1000);
  setInterval(() => { if (jobs.some(j => ACTIVE.has(j.state))) renderJobs(); }, 1000);
})();
