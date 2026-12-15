/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
import { BUILD, effectiveSettings, getSettings, saveSettings, applyTemplate, sanitizeFolder, sanitizeName, hostOf, folderFor, smartTags, hostBlocked, settingsFor, DEFAULT_SETTINGS } from './shared.js';

/* settings cache (webRequest listeners need answers synchronously) */
let S = { ...DEFAULT_SETTINGS };
const settingsReady = getSettings().then(v => { S = v; syncContextMenu(); });
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !ch.settings) return;
  const before = S;
  S = effectiveSettings(ch.settings.newValue);
  if (before.featContextMenu !== S.featContextMenu) syncContextMenu();
  if (JSON.stringify(before.blocklist) !== JSON.stringify(S.blocklist) || before.featYouTube !== S.featYouTube || before.featStreams !== S.featStreams
      || before.featFiles !== S.featFiles || before.featPlaylists !== S.featPlaylists) purgeDisallowed();
  if (BUILD.updateCheck && before.updateRepo !== S.updateRepo && S.updateRepo) runUpdateCheck({ quiet: true });
});

/* ───────────── updates (GitHub releases) ─────────────
   Every build with BUILD.updateCheck reads latest.json from the latest GitHub release when the browser starts
   and once a day. A newer version raises a notification (again after 20 h while it's still pending) and a banner
   in the panel. With the self-updater on, the button installs; otherwise it opens the release page to download. */
const canSelfInstall = () => BUILD.selfUpdate && S.updateAuto !== false;
async function runUpdateCheck({ quiet = false } = {}) {
  if (!BUILD.updateCheck) return null;
  await settingsReady;
  if (!S.updateRepo) return null;
  const res = await checkForUpdate(S.updateRepo);
  const due = res.notifiedFor !== res.latest?.version || Date.now() - (res.notifiedAt || 0) > 20 * 3600e3;
  if (res.newer && !quiet && due) {
    const install = canSelfInstall();
    chrome.notifications.create('update', {
      type: 'basic', iconUrl: 'icons/icon128.png', title: `Snag ${res.latest.version} is out`,
      message: install ? 'Click to install the update.' : 'Click to download the new version.', priority: 1,
      ...(BUILD.target === 'firefox' ? {} : { buttons: [{ title: install ? 'Install update' : 'Download' }] }),
    });
    await chrome.storage.local.set({ update: { ...res, notifiedFor: res.latest.version, notifiedAt: Date.now() } });
  }
  chrome.action.setBadgeText({ text: res.newer ? '↑' : '' }).catch(() => {});
  return res;
}
function scheduleUpdateChecks() {
  if (!BUILD.updateCheck) return;
  chrome.alarms.create('snag-update', { periodInMinutes: 24 * 60 });
}
chrome.alarms?.onAlarm.addListener(a => { if (a.name === 'snag-update') runUpdateCheck(); });
async function openUpdate() {
  const u = (await chrome.storage.local.get('update')).update;
  if (canSelfInstall()) return chrome.tabs.create({ url: chrome.runtime.getURL('ui/update.html') });
  return chrome.tabs.create({ url: u?.latest?.page || `https://github.com/${S.updateRepo}/releases/latest` });
}
const openUpdater = openUpdate;

/* which site each tab is on — for the blacklist */
const tabHost = new Map();
const pageBlocked = tabId => hostBlocked(tabHost.get(tabId), S.blocklist);
chrome.tabs.onUpdated.addListener((id, info, tab) => { if (info.url || tab.url) tabHost.set(id, hostOf(info.url || tab.url)); });
chrome.tabs.query({}).then(ts => ts.forEach(t => t.url && tabHost.set(t.id, hostOf(t.url)))).catch(() => {});

function allowedItem(i, tabId) {
  if (pageBlocked(tabId)) return false;
  if (i.kind === 'yt') return S.featYouTube;
  if (i.kind === 'ytlist') return S.featYouTube && S.featPlaylists;
  if (i.kind === 'hls' || i.kind === 'dash') return S.featStreams || (i.site === 'youtube.com' && S.featYouTube);
  return S.featFiles;
}
async function purgeDisallowed() {
  const all = await chrome.storage.session.get(null);
  for (const k of Object.keys(all)) {
    if (!k.startsWith('media:')) continue;
    const tabId = Number(k.slice(6));
    await withTab(tabId, async () => setMedia(tabId, (await getMedia(tabId)).filter(i => allowedItem(i, tabId))));
  }
}
let menuSync = Promise.resolve();
function syncContextMenu() {
  menuSync = menuSync.then(() => new Promise(done => chrome.contextMenus.removeAll(() => {
    void chrome.runtime.lastError;
    if (!S.featContextMenu) return done();
    chrome.contextMenus.create({ id: 'snag-link', title: 'Snag this link (custom name / folder)', contexts: ['link', 'video', 'audio'] },
      () => { void chrome.runtime.lastError; done(); });
  })));
}
import { isMaster, parseMaster, parseMedia, qualityLabel } from './hls.js';
import { checkForUpdate } from './update.js';

/* ───────────────────────── detection ───────────────────────── */

const FILE_EXT = /\.(mp4|m4v|webm|mkv|mov|flv|ogv|3gp|avi|mp3|m4a|aac|ogg|oga|opus|wav|flac)(?:$|[?#])/i;
const HLS_EXT = /\.m3u8(?:$|[?#])/i;
const SEGMENT_EXT = /\.(ts|m4s|aac\.ts|cmfv|cmfa|key|vtt)(?:$|[?#])/i;
const HLS_MIME = /mpegurl/i;
const MEDIA_MIME = /^(video|audio)\//i;
const SKIP_MIME = /(mp2t|video\/iso\.segment|audio\/mpegurl)/i;
const SKIP_HOSTS = /(^|\.)(googlevideo\.com|ytimg\.com)$/i; // YouTube is handled by content/yt_main.js

const header = (headers, name) => headers?.find(h => h.name.toLowerCase() === name)?.value;

function extFromUrl(url) {
  const m = url.match(FILE_EXT);
  return m ? m[1].toLowerCase() : null;
}
function extFromMime(mime) {
  const map = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/x-matroska': 'mkv', 'video/quicktime': 'mov', 'video/x-flv': 'flv',
    'video/ogg': 'ogv', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'audio/webm': 'webm',
    'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac', 'video/3gpp': '3gp' };
  return map[(mime || '').split(';')[0].trim().toLowerCase()] || null;
}

const mediaKey = tabId => `media:${tabId}`;
const tabLocks = new Map();
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + ' timed out')), ms))]);
async function withTab(tabId, fn) {
  const prev = tabLocks.get(tabId) || Promise.resolve();
  const safe = () => withTimeout(Promise.resolve().then(fn), 20000, 'tab update');
  const next = prev.then(safe, safe);
  tabLocks.set(tabId, next.catch(() => {}));
  return next;
}
async function getMedia(tabId) {
  const k = mediaKey(tabId);
  return (await chrome.storage.session.get(k))[k] || [];
}
async function setMedia(tabId, list) {
  await chrome.storage.session.set({ [mediaKey(tabId)]: list });
  const minB = ((await getSettings()).minSizeKB || 0) * 1024;
  const n = list.filter(i => !i.hidden && (i.kind !== 'file' || !i.size || i.size >= (i.isAudio ? Math.min(minB, 30 * 1024) : minB))).length;
  chrome.action.setBadgeText({ tabId, text: n ? String(n) : '' }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#3f57f7' }).catch(() => {});
  chrome.action.setBadgeTextColor?.({ tabId, color: '#ffffff' })?.catch?.(() => {});
}
const seenUrls = new Map(); // tabId -> Set (in-memory fast path; storage is the source of truth)
function markSeen(tabId, url) {
  if (!seenUrls.has(tabId)) seenUrls.set(tabId, new Set());
  const s = seenUrls.get(tabId);
  if (s.has(url)) return false;
  s.add(url); return true;
}

chrome.webRequest.onHeadersReceived.addListener(details => {
  const { tabId, url, statusCode, responseHeaders } = details;
  if (tabId < 0 || statusCode >= 400 || !/^https?:/.test(url)) return;
  if (!tabHost.has(tabId) && details.initiator) tabHost.set(tabId, hostOf(details.initiator));
  if (pageBlocked(tabId)) return;
  let host = '';
  try { host = new URL(url).hostname; } catch { return; }
  if (SKIP_HOSTS.test(host)) return;

  const mime = (header(responseHeaders, 'content-type') || '').toLowerCase();
  const onYouTube = /(^|\.)youtube\.com$/.test(tabHost.get(tabId) || '');
  const referer = refererOf(details);
  if (referer) refererFor.set(url, referer);
  if (/dash\+xml/.test(mime) || /\.mpd(?:$|[?#])/i.test(url)) {
    if (!S.featStreams) return;
    if (markSeen(tabId, url)) addDashItem(tabId, url, details.timeStamp, details.frameId, [details.documentId, details.parentDocumentId].filter(Boolean));
    return;
  }
  const isHls = HLS_MIME.test(mime) || HLS_EXT.test(url);
  if (isHls && !S.featStreams && !(onYouTube && S.featYouTube)) return;
  if (!isHls && !S.featFiles) return;
  if (!isHls) {
    if (SKIP_MIME.test(mime) || SEGMENT_EXT.test(url)) return;
    const ext = extFromUrl(url) || (MEDIA_MIME.test(mime) ? extFromMime(mime) : null);
    if (!ext) return;
    let size = null;
    const cr = header(responseHeaders, 'content-range');
    if (cr && /\/(\d+)/.test(cr)) size = Number(cr.match(/\/(\d+)/)[1]);
    else if (statusCode === 200) { const cl = Number(header(responseHeaders, 'content-length')); if (cl > 0) size = cl; }
    const key = url.replace(/([?&])(range|bytestart|byteend)=[^&]*/gi, '$1');
    if (!markSeen(tabId, key)) return;
    addFileItem(tabId, { url: key, ext, mime, size, ts: details.timeStamp, docs: [details.documentId, details.parentDocumentId].filter(Boolean), referer });
  } else {
    if (!markSeen(tabId, url)) return;
    addHlsItem(tabId, url, details.timeStamp, referer ? { referer } : null, [details.documentId, details.parentDocumentId].filter(Boolean), details.frameId);
  }
}, { urls: ['<all_urls>'], types: ['media', 'xmlhttprequest', 'other', 'object', 'sub_frame'] }, ['responseHeaders']);

async function tabInfo(tabId) {
  try { const t = await chrome.tabs.get(tabId); return { title: t.title || '', pageUrl: t.url || '', favicon: t.favIconUrl || '' }; }
  catch { return { title: '', pageUrl: '', favicon: '' }; }
}

async function probeSize(url) {
  try {
    let r = await fetch(url, { method: 'HEAD', credentials: 'include' });
    let n = Number(r.headers.get('content-length'));
    if (r.ok && n > 0) return n;
    r = await fetch(url, { headers: { Range: 'bytes=0-0' }, credentials: 'include' });
    const cr = r.headers.get('content-range');
    r.body?.cancel();
    if (cr && /\/(\d+)/.test(cr)) return Number(cr.match(/\/(\d+)/)[1]);
  } catch {}
  return null;
}

const thumbCache = new Map(); // tabId -> Promise<url>
function pageThumb(tabId) {
  if (!thumbCache.has(tabId)) thumbCache.set(tabId, Promise.race([new Promise(r => setTimeout(() => r(''), 1500)), chrome.scripting.executeScript({ target: { tabId }, injectImmediately: true, func: () => {
    const m = s => document.querySelector(s)?.getAttribute('content');
    const v = [...document.querySelectorAll('video[poster]')].map(x => x.poster).find(Boolean);
    const u = v || m('meta[property="og:image"]') || m('meta[name="twitter:image"]') || '';
    try { return u ? new URL(u, location.href).href : ''; } catch { return ''; }
  } }).then(r => r?.[0]?.result || '').catch(() => '')]));
  return thumbCache.get(tabId);
}

async function addFileItem(tabId, { url, ext, mime, size, ts = Date.now(), docs = [], referer = null }) {
  const info = await tabInfo(tabId);
  info.thumbnail = await pageThumb(tabId);
  const item = {
    id: crypto.randomUUID(), tabId, kind: 'file', url, ext, mime, size, sizeApprox: false, thumbnail: info.thumbnail, referer,
    title: info.title, pageUrl: info.pageUrl, favicon: info.favicon, site: hostOf(info.pageUrl || url),
    isAudio: /^audio\//.test(mime) || /^(mp3|m4a|aac|ogg|oga|opus|wav|flac)$/.test(ext), ts, docs
  };
  await withTab(tabId, async () => {
    const list = await getMedia(tabId);
    if (list.some(i => i.url === url)) return;
    list.push(item); await setMedia(tabId, list);
  });
  if (!size) {
    const probed = await probeSize(url);
    if (probed) await patchItem(tabId, item.id, { size: probed });
  }
}

async function patchItem(tabId, id, patch) {
  await withTab(tabId, async () => {
    const list = await getMedia(tabId);
    const it = list.find(i => i.id === id);
    if (!it) return;
    Object.assign(it, patch); await setMedia(tabId, list);
  });
}

async function fetchText(url, referer = null) {
  const id = referer ? await tempReferer(url, referer) : null;
  try {
    const r = await fetch(url, { credentials: 'include' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally { if (id) chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id] }).catch(() => {}); }
}
let tmpRuleSeq = 0;
async function tempReferer(url, referer) {
  const id = 900 - (tmpRuleSeq++ % 800);                       // 100–900: short-lived detection rules
  try {
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id], addRules: [{
      id, priority: 2, condition: { requestDomains: [new URL(url).hostname], tabIds: [chrome.tabs.TAB_ID_NONE] },
      action: { type: 'modifyHeaders', requestHeaders: [{ header: 'referer', operation: 'set', value: referer }, { header: 'origin', operation: 'set', value: new URL(referer).origin }] } }] });
    return id;
  } catch { return null; }
}

// Fetch a manifest the way the page's own player does (its cookies, referrer and origin) — some sites hand
// outside requests a reduced quality list. Falls back to a plain extension fetch.
async function pageFetchText(tabId, frameId, url) {
  try {
    const run = chrome.scripting.executeScript({
      target: { tabId, frameIds: [frameId || 0] }, world: 'MAIN',
      func: async u => {
        for (const credentials of ['same-origin', 'include']) {   // servers answering "Access-Control-Allow-Origin: *" reject credentialed requests
          try { const r = await fetch(u, { credentials }); if (r.ok) return await r.text(); } catch {}
        }
        return null;
      },
      args: [url]
    });
    const [r] = await Promise.race([run, new Promise(res => setTimeout(() => res([]), 5000))]);
    if (r?.result) return r.result;
  } catch {}
  return fetchText(url, refererFor.get(url));
}

// referer the media server expects = the frame that asked for it (e.g. the embedded player), not the outer page
const refererFor = new Map();
const refererOf = details => details.initiator && /^https?:/.test(details.initiator) ? details.initiator + '/' : null;

async function addDashItem(tabId, url, ts, frameId, docs, prefetched = null) {
  let text = prefetched;
  if (!text) try { text = await pageFetchText(tabId, frameId, url); } catch { return; }
  if (!/<MPD[\s>]/.test(text)) return;
  await ensureOffscreen();
  const r = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'parse-mpd', text, url });
  if (!r?.ok) return;
  const m = r.mpd;
  if (!m.video.length && !m.audio.length) return;
  const info = await tabInfo(tabId);
  const thumbnail = await pageThumb(tabId);
  const vlabel = v => `${v.height ? v.height + 'p' : Math.round(v.bandwidth / 1000) + ' kbps'}${v.fps > 30 ? Math.round(v.fps) : ''}`;
  const item = {
    id: crypto.randomUUID(), tabId, kind: 'dash', url, mpdUrl: url, ts, docs, thumbnail, referer: refererFor.get(url) || null,
    title: info.title, pageUrl: info.pageUrl, favicon: info.favicon, site: hostOf(info.pageUrl || url),
    duration: m.live ? 0 : m.duration, live: m.live, drm: m.drm,
    video: m.video.map(v => ({ ...v, label: vlabel(v), codec: codecName(v.codecs) })),
    audio: m.audio.map(a => ({ ...a, codec: codecName(a.codecs) }))
  };
  const v0 = item.video[0], a0 = item.audio[0];
  item.quality = v0?.label || 'audio';
  item.ext = v0 ? (/webm/.test(v0.mime) ? 'webm' : 'mp4') : 'm4a';
  item.size = (v0?.estSize || 0) + (a0?.estSize || 0) || null; item.sizeApprox = true;
  item.isAudio = !v0;
  await withTab(tabId, async () => {
    const list = await getMedia(tabId);
    if (list.some(i => i.url === url)) return;
    list.unshift(item); await setMedia(tabId, list);
  });
}

async function addHlsItem(tabId, url, ts = Date.now(), extra = null, docs = [], frameId = 0, prefetched = null) {
  let text = prefetched;
  if (!text) try { text = await pageFetchText(tabId, frameId, url); } catch { return; }
  if (!text.includes('#EXTM3U')) return;
  const info = await tabInfo(tabId);
  const thumbnail = await pageThumb(tabId);
  const base = {
    id: crypto.randomUUID(), tabId, kind: 'hls', url, thumbnail, ext: 'mp4', mime: 'application/vnd.apple.mpegurl',
    title: info.title, pageUrl: info.pageUrl, favicon: info.favicon, site: hostOf(info.pageUrl || url), ts, docs, ...(extra || {})
  };

  if (isMaster(text)) {
    const parsed = parseMaster(text, url);
    const media = parsed.media;
    const variants = parsed.variants.filter(v => !v.audioOnly);
    // audio-only variants become audio choices (unless the same URL is already an audio rendition)
    parsed.variants.filter(v => v.audioOnly && !media.some(m => m.url === v.url))
      .forEach(v => media.push({ type: 'AUDIO', groupId: '_variant', name: `${Math.round(v.bandwidth / 1000)} kbps`, language: '', isDefault: false, url: v.url }));
    if (!variants.length && !media.length) return;
    if (!variants.length) variants.push(...parsed.variants);
    const childUrls = new Set([...variants.map(v => v.url), ...media.filter(m => m.url).map(m => m.url)]);
    const noQuery = u => u.split(/[?#]/)[0];
    const childPaths = new Set([...childUrls].map(noQuery));
    childUrls.forEach(u => { markSeen(tabId, u); if (extra?.referer) refererFor.set(u, extra.referer); });
    let pl = null;
    try { pl = parseMedia(await pageFetchText(tabId, frameId, variants[0].url), variants[0].url); } catch {}
    const dur = pl?.totalDuration || 0;
    const audioFor = g => { const a = media.filter(m => m.type === 'AUDIO' && m.groupId === g && m.url); return (a.find(m => m.isDefault) || a[0])?.url || null; };
    const item = {
      ...base,
      duration: pl?.live ? 0 : dur, live: !!pl?.live, drm: !!pl?.drm,
      variants: variants.map(v => ({
        url: v.url, label: qualityLabel(v), height: v.height, bandwidth: v.bandwidth,
        audioUrl: v.audioGroup ? audioFor(v.audioGroup) : null,
        estSize: dur && v.bandwidth ? Math.round(v.bandwidth * dur / 8) : null
      })),
      audioOnly: media.filter(m => m.type === 'AUDIO' && m.url).map(m => ({ url: m.url, label: [m.name, m.language].filter(Boolean).join(' · ') }))
    };
    item.quality = item.variants[0].label;
    item.size = item.variants[0].estSize; item.sizeApprox = true;
    await withTab(tabId, async () => {
      const list = (await getMedia(tabId)).filter(i => !childUrls.has(i.url) && !(i.kind === 'hls' && childPaths.has(noQuery(i.url))));
      if (list.some(i => i.url === url)) return;
      list.push(item); await setMedia(tabId, list);
    });
  } else {
    const pl = parseMedia(text, url);
    if (!pl.segments.length) return;
    let est = null;
    if (!pl.live && pl.segments.length) {
      const s0 = pl.segments[0];
      if (s0.range) est = (s0.range.end - s0.range.start + 1) * pl.segments.length;
      else { const n = await probeSize(s0.url); if (n) est = n * pl.segments.length; }
    }
    const item = { ...base, duration: pl.live ? 0 : pl.totalDuration, live: pl.live, drm: pl.drm, size: est, sizeApprox: true,
      variants: [{ url, label: 'Default', estSize: est }], quality: '' };
    await withTab(tabId, async () => {
      const list = await getMedia(tabId);
      const p = url.split(/[?#]/)[0];
      if (list.some(i => i.url === url || i.variants?.some(v => v.url === url || v.url.split(/[?#]/)[0] === p || v.audioUrl?.split(/[?#]/)[0] === p)
        || i.audioOnly?.some(a => a.url.split(/[?#]/)[0] === p))) return;
      list.push(item); await setMedia(tabId, list);
    });
  }
}

chrome.webNavigation.onCommitted.addListener(d => {
  if (d.frameId !== 0) return;
  tabHost.set(d.tabId, hostOf(d.url));
  thumbCache.delete(d.tabId);
  // keep anything requested after this navigation committed (events can arrive out of order)
  const keep = async () => {
    // keep what belongs to the new document (Chrome document ids), or — when unknown — what arrived after the commit
    const list = (await getMedia(d.tabId)).filter(i => i.docs?.length ? i.docs.includes(d.documentId) : i.ts >= d.timeStamp);
    seenUrls.set(d.tabId, new Set(list.flatMap(i => [i.url, ...(i.variants || []).map(v => v.url), ...(i.audioOnly || []).map(a => a.url)])));
    await setMedia(d.tabId, list);
  };
  withTab(d.tabId, keep);
});
chrome.tabs.onRemoved.addListener(tabId => { seenUrls.delete(tabId); chrome.storage.session.remove(mediaKey(tabId)); });

/* ───────────────────────── YouTube ───────────────────────── */

// Same User-Agents yt-dlp sends for each YouTube client — for the player API call and for the stream downloads.
const UA = {
  tv_downgraded: 'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version',
  tv_samsung: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 2.4.0) AppleWebKit/538.1 (KHTML, like Gecko) Version/2.4.0 TV Safari/538.1',
  visionos: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
};
const uaRule = (id, ua, condition, strip = true) => ({
  id, priority: 5, condition,
  action: { type: 'modifyHeaders', requestHeaders: [{ header: 'user-agent', operation: 'set', value: ua },
    ...(strip ? [{ header: 'origin', operation: 'remove' }, { header: 'referer', operation: 'remove' }] : [])] }
});
async function installStaticRules() {
  if (!BUILD.youtube) return;
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [1, 2, 3, 4, 5, 6],
    addRules: [
      uaRule(1, UA.visionos, { requestDomains: ['googlevideo.com'], urlFilter: 'c=VISIONOS' }),
      uaRule(2, UA.tv_downgraded, { requestDomains: ['googlevideo.com'], urlFilter: 'c=TVHTML5' }),
      uaRule(3, UA.tv_downgraded, { requestDomains: ['youtube.com'], urlFilter: 'snag_client=tv_downgraded' }, false),
      uaRule(4, UA.visionos, { requestDomains: ['youtube.com'], urlFilter: 'snag_client=visionos' }, false),
      uaRule(5, UA.tv_samsung, { requestDomains: ['youtube.com'], urlFilter: 'snag_client=tv_samsung' }, false)
    ]
  }).catch(e => console.warn('static rules', e));
}
installStaticRules();

function codecName(c) {
  c = (c || '').toLowerCase();
  if (c.startsWith('avc')) return 'H.264';
  if (c.startsWith('vp09') || c.startsWith('vp9')) return 'VP9';
  if (c.startsWith('av01')) return 'AV1';
  if (c.startsWith('mp4a')) return 'AAC';
  if (c.startsWith('opus')) return 'Opus';
  return c.split('.')[0].toUpperCase();
}

// Decipher signatureCipher + n-parameter with yt-dlp's EJS solver (runs in the offscreen sandbox)
async function solveYt(d) { // mutates d.video / d.audio
  const all = [...d.video, ...d.audio];
  const n = [...new Set(all.map(f => f.n).filter(Boolean))];
  const sig = [...new Set(all.map(f => f.s).filter(Boolean))];
  if (!n.length && !sig.length) return null;
  if (!d.playerUrl) return 'no player JS to solve YouTube\'s challenge';
  await ensureOffscreen();
  const r = await withTimeout(chrome.runtime.sendMessage({ target: 'offscreen', type: 'yt-solve', playerUrl: d.playerUrl, n, sig }), 30000, 'YouTube challenge solver')
    .catch(e => ({ ok: false, error: e.message }));
  if (!r?.ok) return 'challenge solver: ' + (r?.error || 'no answer');
  const fix = f => {
    let url = f.url;
    if (f.s) { const v = r.sig[f.s]; if (!v) return null; url += `&${f.sp}=${encodeURIComponent(v)}`; }
    if (f.n) { const v = r.n[f.n]; if (!v) return null; const u = new URL(url); u.searchParams.set('n', v); url = u.href; }
    return { ...f, url, s: null, n: null };
  };
  d.video = d.video.map(fix).filter(Boolean);
  d.audio = d.audio.map(fix).filter(Boolean);
  return null;
}

// pre-process YouTube's player code once (the first solve on a fresh player can take a while)
const warmed = new Set();
function warmSolver(playerUrl) {
  if (!BUILD.solver) return;
  if (!playerUrl || warmed.has(playerUrl)) return;
  warmed.add(playerUrl);
  ensureOffscreen().then(() => chrome.runtime.sendMessage({ target: 'offscreen', type: 'yt-solve', playerUrl, n: ['warmupwarmupwarmup'], sig: [] })).catch(() => warmed.delete(playerUrl));
}

async function addYtItem(tabId, d) {
  const item = await buildYtItem(tabId, d);
  if (!item) return;
  await withTab(tabId, async () => {
    const prev = await getMedia(tabId);
    if (prev.some(i => i.kind === 'yt' && i.videoId === item.videoId && i.hidden)) item.hidden = true;
    const list = prev.filter(i => i.kind !== 'yt');
    list.unshift(item); await setMedia(tabId, list);
  });
}

async function buildYtItem(tabId, d, { forBatch = false } = {}) {
  const info = await tabInfo(tabId);
  // ready-to-use links first (instant), then the ones that need YouTube's player code solved
  const needsSolve = c => [...c.video, ...c.audio].some(f => f.n || f.s);
  const ordered = [...(d.candidates || [])].sort((a, b) => needsSolve(a) - needsSolve(b));
  if (ordered.some(needsSolve)) warmSolver(ordered.find(needsSolve).playerUrl);   // prepare the solver in the background for next time
  const notes = d.reason ? [d.reason] : [];
  for (const cand of ordered) {
    if (!BUILD.solver && needsSolve(cand)) { notes.push(`${cand.source}: needs YouTube's challenge solver, which this browser can't run`); continue; }
    const c = { ...cand };
    try {
      const err = await solveYt(c);
      if (err) { notes.push(`${c.source}: ${err}`); continue; }
    } catch (e) { notes.push(`${c.source}: ${e.message}`); continue; }
    if (c.video.length || c.audio.length) { d.video = c.video; d.audio = c.audio; d.source = c.source; break; }
    notes.push(`${c.source}: no links left after solving`);
  }
  d.reason = notes.join(' · ');
  if (!d.video.length && !d.audio.length && d.hlsUrl && !forBatch) {
    // fall back to YouTube's HLS stream (up to 1080p) through the regular stream downloader
    markSeen(tabId, d.hlsUrl);
    await withTab(tabId, async () => setMedia(tabId, (await getMedia(tabId)).filter(i => i.kind !== 'yt' && i.videoId !== d.videoId)));
    await addHlsItem(tabId, d.hlsUrl, Date.now(), { title: d.title, author: d.author, thumbnail: d.thumbnail, thumbnailHi: d.thumbnailHi,
      site: 'youtube.com', videoId: d.videoId, ytVia: d.source, duration: d.duration }, d.docs || []);
    return null;
  }
  // best first: resolution, then fps, then bitrate. Keep at most 2 codecs per resolution.
  const video = [...d.video].sort((a, b) => (b.height - a.height) || (b.fps - a.fps) || (b.bitrate - a.bitrate))
    .filter((v, i, arr) => arr.filter((x, j) => j < i && x.height === v.height && x.fps === v.fps).length < 2)
    .map(v => ({ ...v, codec: codecName(v.codecs), label: v.label || `${v.height}p` }));
  const audio = [...d.audio].sort((a, b) => (b.isDefault - a.isDefault) || (a.drc - b.drc) || (b.bitrate - a.bitrate))
    .map(a => ({ ...a, codec: codecName(a.codecs) }));
  const a0 = audio[0], v0 = video[0];
  const item = {
    id: crypto.randomUUID(), tabId, kind: 'yt', videoId: d.videoId, url: d.pageUrl, pageUrl: d.pageUrl,
    title: d.title, author: d.author, site: 'youtube.com', favicon: info.favicon, thumbnail: d.thumbnail, thumbnailHi: d.thumbnailHi,
    duration: d.duration, live: d.live, video, audio, source: d.source, reason: d.reason,
    year: (d.publishDate || '').slice(0, 4), captions: d.captions || [], description: d.description || '',
    ext: v0 ? muxExt(v0.codecs, a0?.codecs) : 'm4a', quality: v0?.label || '',
    size: (v0?.size || 0) + (a0?.size || 0) || null, sizeApprox: false, ts: Date.now(), docs: d.docs || []
  };
  return item;
}

/* ───── playlists / channels ───── */

async function addYtListItem(tabId, d) {
  if (!d) return withTab(tabId, async () => setMedia(tabId, (await getMedia(tabId)).filter(i => i.kind !== 'ytlist')));
  const item = {
    id: crypto.randomUUID(), tabId, kind: 'ytlist', listId: d.listId, listKind: d.kind, url: d.pageUrl, pageUrl: d.pageUrl,
    title: d.title || (d.kind === 'channel' ? 'Channel uploads' : 'Playlist'), site: 'youtube.com', ts: Date.now(), count: null,
    thumbnail: '', ext: 'mp4'
  };
  await withTab(tabId, async () => {
    const list = (await getMedia(tabId)).filter(i => !(i.kind === 'ytlist'));
    list.push(item); await setMedia(tabId, list);
  });
}

async function loadList(item) {
  const r = await chrome.tabs.sendMessage(item.tabId, { type: 'yt-list-load', listId: item.listId }).catch(e => ({ error: e.message }));
  if (!r || r.error) throw new Error(r?.error === 'Could not establish connection. Receiving end does not exist.' ? 'Reload the YouTube tab and try again' : (r?.error || 'Could not read the list'));
  return r;
}

// one queued job per video; each fetches its stream links when its turn comes
async function startBatch(item, opts) {
  const s = settingsFor(await getSettings(), 'youtube.com');
  const list = await loadList(item);
  if (!list.videos.length) throw new Error('This list has no playable videos');
  const mode = opts.mode || s.defaultMode;
  const audioFormat = opts.audioFormat || s.audioFormat;
  let target = opts.target || s.target, saveAs = false;
  if (target === 'ask') target = 'downloads';               // one Save dialog per video would be unbearable
  const listTitle = sanitizeName(list.title || item.title);
  const folder = sanitizeFolder(opts.folder ?? ((folderFor(s, 'youtube.com') ? folderFor(s, 'youtube.com') + '/' : '') + listTitle));
  const jobs = await loadJobs();
  const created = [];
  list.videos.forEach((v, i) => {
    const tags = s.featTags ? smartTags({ title: v.title, author: v.author }) : null;
    created.push({
      id: crypto.randomUUID(), kind: 'yt', state: 'queued', createdAt: Date.now() + i, mode, audioFormat,
      alsoAudio: mode === 'video' && (opts.alsoAudio ?? s.alsoAudio), needsFF: true,
      ytPending: { tabId: item.tabId, videoId: v.videoId }, batch: { id: item.listId, title: listTitle, index: i + 1, of: list.videos.length },
      pageUrl: `https://www.youtube.com/watch?v=${v.videoId}`, title: v.title, author: v.author, site: 'youtube.com', favicon: item.favicon,
      thumbnail: `https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`, duration: v.duration, tags,
      quality: '', ext: mode === 'audio' ? (audioFormat === 'original' ? 'm4a' : audioFormat) : 'mp4',
      name: sanitizeName(applyTemplate(s.nameTemplate, { title: v.title, author: v.author, site: 'youtube.com', quality: '', ext: '' })),
      folder, target, saveAs, received: 0, total: null, totalApprox: true, downloadId: null, error: null,
      retry: null, subs: null, saveDescription: false
    });
  });
  jobs.unshift(...created.reverse());
  persistJobs(true);
  if (target === 'downloads') rememberFolder(folder);
  schedule();
  return { batch: created.length, title: listTitle };
}

async function resolveYtPending(job) {
  const { tabId, videoId } = job.ytPending;
  const d = await chrome.tabs.sendMessage(tabId, { type: 'yt-resolve', videoId }).catch(() => ({ error: 'The YouTube tab was closed — reopen it and press Retry' }));
  if (!d || d.error) throw new Error(d?.error || 'No answer from the YouTube tab');
  const item = await buildYtItem(tabId, { ...d, docs: [] }, { forBatch: true });
  const sel = ytSelect(item, job.mode, {}, job.audioFormat);
  const patch = { ...sel.src, quality: sel.quality, ext: sel.ext, total: sel.total, title: item.title || job.title, author: item.author || job.author,
    duration: item.duration, tags: S.featTags ? smartTags({ title: item.title, author: item.author, year: item.year }) : null, thumbnail: item.thumbnailHi || item.thumbnail,
    ytPending: null, retry: { item, opts: { mode: job.mode, audioFormat: job.audioFormat, alsoAudio: job.alsoAudio, folder: job.folder, target: job.target } } };
  Object.assign(job, patch);
  await updateJob(job.id, patch, true);
}

/* ───────────────────────── file naming ───────────────────────── */

// Chrome can ignore `filename` (blob: URLs from the offscreen page, or another extension renaming downloads)
// and fall back to a UUID. So we also answer onDeterminingFilename with the name we want.
const pendingNames = new Map(); // url -> relative path
async function snagDownload(opts) {
  pendingNames.set(opts.url, opts.filename);
  setTimeout(() => pendingNames.delete(opts.url), 5 * 60 * 1000);
  return chrome.downloads.download(opts);
}
// Chromium only; Firefox keeps the filename passed to downloads.download().
chrome.downloads.onDeterminingFilename?.addListener((item, suggest) => {
  const name = item.byExtensionId === chrome.runtime.id && (pendingNames.get(item.url) || pendingNames.get(item.finalUrl));
  if (name) { pendingNames.delete(item.url); suggest({ filename: name, conflictAction: 'uniquify' }); }
  else suggest();
});

/* ───────────────────────── jobs ───────────────────────── */

let jobsCache = null, writeTimer = null;
async function loadJobs() {
  if (!jobsCache) jobsCache = (await chrome.storage.local.get('jobs')).jobs || [];
  return jobsCache;
}
function persistJobs(immediate) {
  clearTimeout(writeTimer);
  const go = () => chrome.storage.local.set({ jobs: jobsCache.slice(0, 300) });
  if (immediate) return go();
  writeTimer = setTimeout(go, 350);
}
async function updateJob(id, patch, immediate) {
  const jobs = await loadJobs();
  const j = jobs.find(x => x.id === id);
  if (!j) return null;
  Object.assign(j, patch);
  persistJobs(immediate);
  return j;
}

let ruleSeq = 1; // per-job rule ids are >= 1000; ids < 1000 are static
const jobRules = new Map(); // jobId -> [ruleIds]
async function addRefererRules(jobId, hosts, pageUrl) {
  if (!pageUrl || !/^https?:/.test(pageUrl)) return;
  const ids = [];
  const { origin } = new URL(pageUrl);
  const rules = [...new Set(hosts.filter(Boolean))].map(h => {
    const id = 1000 + (Date.now() % 1e6) * 100 + (ruleSeq++ % 100);
    ids.push(id);
    return {
      id, priority: 1,
      action: { type: 'modifyHeaders', requestHeaders: [
        { header: 'referer', operation: 'set', value: pageUrl },
        { header: 'origin', operation: 'set', value: origin }] },
      condition: { requestDomains: [h], tabIds: [chrome.tabs.TAB_ID_NONE] }
    };
  });
  try { await chrome.declarativeNetRequest.updateSessionRules({ addRules: rules }); } catch (e) { console.warn('DNR', e); return; }
  jobRules.set(jobId, [...(jobRules.get(jobId) || []), ...ids]);
}
async function removeRefererRules(jobId) {
  const ids = jobRules.get(jobId);
  if (!ids) return;
  jobRules.delete(jobId);
  chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: ids }).catch(() => {});
}

// Firefox has no offscreen API, but its background is an event page with a DOM, so offscreen.html runs in an iframe there.
let offFrame = null;
async function ensureOffscreenFrame() {
  if (offFrame?.isConnected) {
    const alive = await withTimeout(chrome.runtime.sendMessage({ target: 'offscreen', type: 'ping' }), 3000, 'ping').catch(() => false);
    if (alive) return;
    offFrame.remove();
  }
  offFrame = document.createElement('iframe');
  offFrame.src = chrome.runtime.getURL('offscreen.html');
  const loaded = new Promise(res => offFrame.addEventListener('load', res, { once: true }));
  document.body.append(offFrame);
  await loaded;
}
async function ensureOffscreen() {
  if (!chrome.offscreen) return ensureOffscreenFrame();
  if (await chrome.offscreen.hasDocument?.()) {
    const alive = await withTimeout(chrome.runtime.sendMessage({ target: 'offscreen', type: 'ping' }), 3000, 'ping').catch(() => false);
    if (alive) return;
    await chrome.offscreen.closeDocument().catch(() => {});
  }
  try {
    await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['BLOBS'], justification: 'Assemble HLS segments into a single file' });
  } catch (e) { if (!/single offscreen/i.test(e.message)) throw e; }
}
const toOffscreen = msg => chrome.runtime.sendMessage({ target: 'offscreen', ...msg });

function buildPath(folder, name, ext) {
  const f = sanitizeFolder(folder);
  const n = sanitizeName(name).replace(new RegExp('\\.' + ext + '$', 'i'), '');
  return (f ? f + '/' : '') + n + '.' + ext;
}

async function rememberFolder(folder) {
  const s = await getSettings();
  const f = sanitizeFolder(folder);
  if (!f) return;
  const recent = [f, ...s.recentFolders.filter(x => x !== f)].slice(0, 8);
  await saveSettings({ recentFolders: recent });
}

const AUDIO_EXT_BY_CODEC = { opus: 'opus', mp4a: 'm4a', aac: 'm4a', mp3: 'mp3', vorbis: 'ogg', flac: 'flac' };
function audioExtFor(fmt, codecs) {
  if (fmt && fmt !== 'original') return fmt;
  const c = (codecs || '').toLowerCase();
  for (const k in AUDIO_EXT_BY_CODEC) if (c.includes(k)) return AUDIO_EXT_BY_CODEC[k];
  return null; // decided after probing
}
function muxExt(vc, ac) {
  vc = (vc || '').toLowerCase(); ac = (ac || '').toLowerCase();
  if (/^(vp9|vp09|vp8|av01)/.test(vc) && (!ac || /^(opus|vorbis)/.test(ac))) return 'webm';
  return 'mp4';
}
const bestAudio = list => [...(list || [])].sort((a, b) => (b.isDefault - a.isDefault) || (a.drc - b.drc) || (b.bitrate - a.bitrate))[0];

function ytSelect(item, mode, opts, audioFormat) {
  const a = item.audio.find(x => x.itag === opts.audioItag) || bestAudio(item.audio);
  const v = mode === 'video' ? (item.video.find(x => x.itag === opts.videoItag) || item.video[0]) : null;
  if (!a && !v) throw new Error(item.reason ? 'YouTube: ' + item.reason.split(' · ')[0] : 'No downloadable streams for this video');
  const src = { videoUrl: v?.url || null, videoSize: v?.size || null, videoCodecs: v?.codecs || '',
                audioUrl: a?.url || null, audioSize: a?.size || null, audioCodecs: a?.codecs || '' };
  return { src, quality: v ? v.label : `${Math.round((a?.bitrate || 0) / 1000)} kbps audio`,
           ext: v ? muxExt(v.codecs, a?.codecs) : (audioExtFor(audioFormat, a?.codecs) || 'm4a'),
           total: (src.videoSize || 0) + (src.audioSize || 0) || null };
}

async function startDownload(item, opts) {
  if (item.kind === 'ytlist') return startBatch(item, opts);
  const s = settingsFor(await getSettings(), hostOf(item.pageUrl || item.url) || item.site || '');
  const mode = opts.mode || (item.isAudio ? 'audio' : s.defaultMode);
  const audioFormat = opts.audioFormat || s.audioFormat;
  const tooBig = item.kind === 'file' && (item.size || 0) > 1.6 * 1024 ** 3; // beyond what FFmpeg-in-the-browser can hold
  const alsoAudio = mode === 'video' && (opts.alsoAudio ?? s.alsoAudio) && !item.isAudio && !tooBig;
  let src = {}, quality = '', ext, total = null, totalApprox = false;

  if (item.kind === 'yt') {
    ({ src, quality, ext, total } = ytSelect(item, mode, opts, audioFormat));
  } else if (item.kind === 'dash') {
    const a = item.audio.find(x => x.id === opts.audioRep) || item.audio[0];
    const v = mode === 'video' ? (item.video.find(x => x.id === opts.videoRep) || item.video[0]) : null;
    if (!a && !v) throw new Error('No downloadable streams');
    src = { mpdUrl: item.mpdUrl, videoRep: v?.id ?? null, audioRep: a?.id ?? null, videoCodecs: v?.codecs || '', audioCodecs: a?.codecs || '',
            videoMime: v?.mime || '', audioMime: a?.mime || '' };
    quality = v ? v.label : 'audio';
    ext = v ? (/webm/.test(v.mime) ? 'webm' : 'mp4') : (audioExtFor(audioFormat, a?.codecs) || 'm4a');
    total = (v?.estSize || 0) + (a?.estSize || 0) || null; totalApprox = true;
  } else if (item.kind === 'hls') {
    const variant = item.variants.find(v => v.url === opts.variantUrl) || item.variants[0];
    const rendition = opts.audioOnlyUrl ? item.audioOnly.find(x => x.url === opts.audioOnlyUrl) : null;
    src = mode === 'audio' && rendition ? { url: rendition.url, audioUrl: null, urlIsAudio: true }
        : { url: variant.url, audioUrl: variant.audioUrl || null };
    quality = mode === 'audio' ? 'audio' : variant.label;
    ext = mode === 'audio' ? (audioExtFor(audioFormat, 'mp4a') || 'm4a') : (s.hlsToMp4 ? 'mp4' : 'ts');
    total = mode === 'audio' ? null : (variant.estSize ?? item.size ?? null); totalApprox = true;
  } else {
    src = { url: item.url };
    quality = mode === 'audio' && !item.isAudio ? 'audio' : '';
    ext = mode === 'audio' ? (audioExtFor(audioFormat, item.isAudio ? item.ext : '') || 'm4a') : item.ext;
    total = item.size;
  }

  const name = opts.filename || applyTemplate(s.nameTemplate, { title: item.title, author: item.author, year: item.year, site: item.site, quality, ext,
    artist: opts.tags?.artist, track: opts.tags?.title });
  let target = opts.target || s.target, saveAs = !!opts.saveAs;
  if (target === 'ask') { target = 'downloads'; saveAs = true; }
  const folder = opts.folder ?? folderFor(s, item.site || '');
  // FFmpeg is needed for YouTube (separate audio/video), audio extraction/conversion, or the extra audio copy
  const needsFF = (s.featClip && !!opts.trim) || item.kind === 'yt' || item.kind === 'dash' || mode === 'audio' && (audioFormat !== 'original' || !item.isAudio) || alsoAudio
    || (item.kind === 'hls' && !!src.audioUrl);
  const job = {
    id: crypto.randomUUID(), kind: item.kind, state: 'queued', createdAt: Date.now(), ...src,
    srcExt: item.ext, isAudio: !!item.isAudio, mode, audioFormat, alsoAudio, needsFF,
    tags: s.featTags ? { ...smartTags({ title: item.title, author: item.author, year: item.year }), ...(opts.tags || {}) } : null,
    duration: item.duration || 0,
    trim: s.featClip ? (opts.trim || null) : null, subs: s.featExtras ? (opts.subs || null) : null,
    saveDescription: s.featExtras && !!opts.saveDescription && !!item.description,
    description: s.featExtras && opts.saveDescription ? (item.description || '') : '',
    pageUrl: item.pageUrl, referer: item.referer || null, title: item.title, author: item.author || '', site: item.site, favicon: item.favicon,
    thumbnail: item.thumbnailHi || item.thumbnail || '', quality, ext,
    name: sanitizeName(name), folder: sanitizeFolder(folder), target, saveAs,
    received: 0, total, totalApprox, live: !!item.live, downloadId: null, error: null,
    retry: { item, opts }
  };
  const jobs = await loadJobs();
  jobs.unshift(job); persistJobs(true);
  if (target === 'downloads') rememberFolder(job.folder);
  schedule();
  return job;
}

/* ───────────────────────── subtitles + description ───────────────────────── */

const srtTime = ms => { const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, x = Math.floor(ms % 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(x).padStart(3, '0')}`; };

// YouTube timedtext json3 → SRT
function json3ToSrt(j) {
  const cues = (j.events || []).filter(e => e.segs && e.segs.some(s => s.utf8?.trim()));
  return cues.map((e, i) => {
    const start = e.tStartMs || 0, end = start + (e.dDurationMs || 2000);
    return `${i + 1}\n${srtTime(start)} --> ${srtTime(end)}\n${e.segs.map(s => s.utf8).join('').trim()}\n`;
  }).join('\n');
}

async function saveText(job, text, suffix, ext) {
  // .srt has no MIME type Chrome maps to its extension — text/plain would make Chrome rename it to .txt
  const mime = ext === 'srt' ? 'application/x-subrip' : 'text/plain';
  const url = `data:${mime};charset=utf-8,` + encodeURIComponent('\ufeff' + text);
  await snagDownload({ url, filename: buildPath(job.target === 'downloads' ? job.folder : '', job.name + suffix, ext), conflictAction: 'uniquify' });
}

async function saveSidecars(job) {
  const notes = [];
  for (const t of job.subs || []) {
    try {
      const u = new URL(t.url); u.searchParams.set('fmt', 'json3');
      const r = await fetch(u.href, { credentials: 'include' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const txt = await r.text();
      if (!txt.trim()) throw new Error('empty — YouTube may require a sign-in token for captions');
      await saveText(job, json3ToSrt(JSON.parse(txt)), `.${t.lang}${t.auto ? '.auto' : ''}`, 'srt');
    } catch (e) { notes.push(`${t.lang} subtitles: ${e.message}`); }
  }
  if (job.saveDescription && job.description) {
    const head = [job.title, job.author, job.pageUrl].filter(Boolean).join('\n');
    await saveText(job, `${head}\n\n${job.description}`, ' (description)', 'txt');
  }
  if (notes.length) await updateJob(job.id, { note: notes.join(' · ') }, true);
}

/* ───────────────────────── queue ───────────────────────── */
// New jobs start "queued"; schedule() launches them while fewer than settings.maxParallel are running.
let scheduling = Promise.resolve();
function schedule() {
  scheduling = scheduling.then(async () => {
    const s = await getSettings();
    const jobs = await loadJobs();
    let running = jobs.filter(j => j.state === 'downloading' || j.state === 'starting').length;
    // oldest first (the list is newest-first)
    for (const j of [...jobs].reverse()) {
      if (running >= Math.max(1, s.maxParallel | 0 || 3)) break;
      if (j.state !== 'queued' || (j.notBefore && j.notBefore > Date.now())) continue;
      j.state = 'starting'; persistJobs(true); running++;
      launch(j).catch(e => finishJob(j, { state: 'error', error: e.message }));
    }
  }).catch(e => console.warn('schedule', e));
  return scheduling;
}

async function launch(job) {
  const s = await getSettings();
  if (job.ytPending) await resolveYtPending(job);              // playlist items get fresh stream links just in time
  await updateJob(job.id, { received: 0, error: null, segDone: 0, phase: '', startedAt: Date.now() }, true);
  if (job.kind === 'file' && !job.needsFF && job.target !== 'disk') {
    await startBrowserDownload(job);
  } else {
    // protected servers check the Referer from the very first request (the playlist), so set it up before anything is fetched
    const first = [job.url, job.audioUrl, job.mpdUrl, job.videoUrl].filter(u => u && /^https?:/.test(u)).map(u => new URL(u).hostname);
    if (first.length && !/(^|\.)googlevideo\.com$/.test(first[0])) await addRefererRules(job.id, first, job.referer || job.pageUrl);
    await ensureOffscreen();
    await updateJob(job.id, { state: 'downloading' }, true);
    toOffscreen({ type: 'job-start', job: (await loadJobs()).find(j => j.id === job.id) || job, settings: s });
  }
}

const RETRYABLE = /network|failed to fetch|HTTP 5\d\d|HTTP 429|timed out|NETWORK_|SERVER_|Interrupted|Short read|connection|ERR_/i;

async function startBrowserDownload(job) {
  {
    await addRefererRules(job.id, [hostOf(job.url) && new URL(job.url).hostname], job.referer || job.pageUrl);
    try {
      const downloadId = await snagDownload({
        url: job.url, filename: buildPath(job.target === 'disk' ? '' : job.folder, job.name, job.ext), saveAs: job.saveAs, conflictAction: 'uniquify'
      });
      await updateJob(job.id, { downloadId, state: 'downloading', startedAt: Date.now() }, true);
    } catch (e) {
      await updateJob(job.id, { state: 'error', error: e.message }, true);
      removeRefererRules(job.id);
    }
  }
}

// Final hand-off of an in-memory HLS result to chrome.downloads
async function saveBlob(job, blobUrl, ext, suffix = '') {
  const downloadId = await snagDownload({
    url: blobUrl, filename: buildPath(job.target === 'downloads' ? job.folder : '', job.name + suffix, ext), saveAs: job.saveAs, conflictAction: 'uniquify'
  });
  return downloadId;
}
const blobForDownload = new Map(); // downloadId -> blobUrl

chrome.downloads.onChanged.addListener(async delta => {
  if (delta.state?.current === 'complete' || delta.state?.current === 'interrupted') {
    const blobUrl = blobForDownload.get(delta.id);
    if (blobUrl) { blobForDownload.delete(delta.id); toOffscreen({ type: 'revoke', url: blobUrl }); }
  }
  const jobs = await loadJobs();
  const job = jobs.find(j => j.downloadId === delta.id);
  if (!job) return;
  if (delta.state?.current === 'complete') {
    const [d] = await chrome.downloads.search({ id: delta.id });
    const realExt = (d?.filename?.match(/\.([a-z0-9]{2,5})$/i) || [])[1]?.toLowerCase();
    await finishJob(job, { state: 'done', received: d?.fileSize || d?.bytesReceived || job.received, total: d?.fileSize || job.total, totalApprox: false, savedPath: d?.filename, ...(realExt ? { ext: realExt } : {}) });
  } else if (delta.state?.current === 'interrupted') {
    const [d] = await chrome.downloads.search({ id: delta.id });
    const cancelled = d?.error === 'USER_CANCELED';
    await finishJob(job, { state: cancelled ? 'cancelled' : 'error', error: cancelled ? null : (d?.error || 'Interrupted') });
  } else if (delta.paused) {
    await updateJob(job.id, { state: delta.paused.current ? 'paused' : 'downloading' }, true);
  }
});

async function finishJob(job, patch) {
  const s = await getSettings();
  removeRefererRules(job.id);
  // automatic retry for flaky-network failures (twice, with a growing pause)
  const tries = job.attempts || 0;
  if (patch.state === 'error' && s.autoRetry && tries < 2 && RETRYABLE.test(patch.error || '')) {
    const wait = 4000 * (tries + 1);
    await updateJob(job.id, { state: 'queued', attempts: tries + 1, downloadId: null, notBefore: Date.now() + wait,
      note: `Retrying (${tries + 1}/2) after: ${patch.error}` }, true);
    setTimeout(schedule, wait + 50);
    return;
  }
  await updateJob(job.id, { ...patch, finishedAt: Date.now() }, true);
  schedule();
  if (patch.state === 'done' && (job.subs || job.saveDescription)) saveSidecars(job).catch(e => updateJob(job.id, { note: 'Extras failed: ' + e.message }, true));
  if (s.notify && (patch.state === 'done' || patch.state === 'error')) {
    chrome.notifications.create('job-' + job.id, {
      type: 'basic', iconUrl: 'icons/icon128.png',
      title: patch.state === 'done' ? 'Download complete' : 'Download failed',
      message: `${job.name}.${job.ext}` + (patch.error ? ` — ${patch.error}` : '')
    });
  }
}
chrome.notifications.onButtonClicked?.addListener(nid => { if (nid === 'update') { chrome.notifications.clear('update'); openUpdate(); } });
chrome.notifications.onClicked.addListener(async nid => {
  if (nid === 'update') { chrome.notifications.clear('update'); return openUpdate(); }
  if (!nid.startsWith('job-')) return;
  const job = (await loadJobs()).find(j => j.id === nid.slice(4));
  if (job?.downloadId) chrome.downloads.show(job.downloadId);
});

/* ───────────────────────── messaging ───────────────────────── */

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.target === 'offscreen') return;
  (async () => {
    switch (msg.type) {
      case 'getMedia': return getMedia(msg.tabId);
      case 'clearMedia': seenUrls.delete(msg.tabId); await setMedia(msg.tabId, []); return true;
      case 'hideMedia': await patchItem(msg.tabId, msg.id, { hidden: true }); return true;
      case 'download': return startDownload(msg.item, msg.opts || {});
      case 'cancel': {
        const job = (await loadJobs()).find(j => j.id === msg.jobId);
        if (!job) return;
        if (job.state === 'queued') { await updateJob(job.id, { state: 'cancelled', finishedAt: Date.now() }, true); schedule(); return true; }
        if (job.kind === 'file' && job.downloadId != null) chrome.downloads.cancel(job.downloadId).catch(() => {});
        else { toOffscreen({ type: 'hls-cancel', jobId: job.id }); await finishJob(job, { state: 'cancelled' }); }
        return true;
      }
      case 'pause': case 'resume': {
        const job = (await loadJobs()).find(j => j.id === msg.jobId);
        if (!job) return;
        if (job.kind === 'file' && job.downloadId != null) await chrome.downloads[msg.type](job.downloadId).catch(() => {});
        else toOffscreen({ type: 'hls-' + msg.type, jobId: job.id });
        await updateJob(job.id, { state: msg.type === 'pause' ? 'paused' : 'downloading' }, true);
        return true;
      }
      case 'stopLive': toOffscreen({ type: 'hls-stop', jobId: msg.jobId }); return true;
      case 'retry': {
        const job = (await loadJobs()).find(j => j.id === msg.jobId);
        if (job?.ytPending) { await updateJob(job.id, { state: 'queued', error: null, attempts: 0, notBefore: 0 }, true); schedule(); return job; }
        if (!job?.retry) return;
        return startDownload(job.retry.item, { ...job.retry.opts, filename: job.name, folder: job.folder });
      }
      case 'clearHistory': {
        const jobs = await loadJobs();
        chrome.storage.local.remove(jobs.filter(j => !['queued', 'downloading', 'paused', 'starting'].includes(j.state)).map(j => 'spec:' + j.id));
        jobsCache = jobs.filter(j => ['queued', 'downloading', 'paused', 'starting'].includes(j.state));
        persistJobs(true); return true;
      }
      case 'removeJob': {
        chrome.storage.local.remove('spec:' + msg.jobId);
        const jobs = await loadJobs();
        jobsCache = jobs.filter(j => j.id !== msg.jobId);
        persistJobs(true); return true;
      }

      // from offscreen
      case 'referer-hosts': {
        const job = (await loadJobs()).find(j => j.id === msg.jobId);
        await addRefererRules(msg.jobId, msg.hosts, job?.referer || msg.pageUrl);
        return true;
      }
      case 'hls-progress': {
        const j = await updateJob(msg.jobId, msg.data);
        return !!j && !['cancelled'].includes(j.state);
      }
      case 'file-fallback': {
        const job = await updateJob(msg.jobId, { target: 'downloads', note: 'Folder access expired — saved to Downloads instead' }, true);
        if (job) await startBrowserDownload(job);
        return true;
      }
      case 'hls-blob': {
        const job = (await loadJobs()).find(j => j.id === msg.jobId);
        if (!job) return;
        try {
          const id = await saveBlob(job, msg.blobUrl, msg.ext, msg.suffix || '');
          blobForDownload.set(id, msg.blobUrl);
          if (msg.main) {
            await updateJob(job.id, { downloadId: id, ext: msg.ext }, true);
            // tiny files can finish before we recorded the id — catch that here
            const [d] = await chrome.downloads.search({ id });
            if (d?.state === 'complete' && job.state !== 'done') await finishJob(job, { state: 'done', received: d.fileSize, total: d.fileSize, totalApprox: false, savedPath: d.filename });
          }
          else await updateJob(job.id, { extraDownloadIds: [...(job.extraDownloadIds || []), id] }, true);
        } catch (e) { await finishJob(job, { state: 'error', error: e.message }); }
        return true;
      }
      case 'hls-done': {
        const job = (await loadJobs()).find(j => j.id === msg.jobId);
        if (!job) return;
        // when saved via chrome.downloads, completion is reported by downloads.onChanged
        if (msg.savedToDisk) await finishJob(job, { state: 'done', ...msg.data });
        else { const { received, total, ...rest } = msg.data; await updateJob(job.id, rest, true); } // sizes come from downloads.onChanged
        return true;
      }
      case 'hls-error': {
        const job = (await loadJobs()).find(j => j.id === msg.jobId);
        if (job) await finishJob(job, { state: msg.cancelled ? 'cancelled' : 'error', error: msg.cancelled ? null : msg.error });
        return true;
      }
      case 'analysis': {
        await updateJob(msg.jobId, { analysis: msg.summary }, true);
        if (msg.spectrogram) await chrome.storage.local.set({ ['spec:' + msg.jobId]: msg.spectrogram });
        return true;
      }
      case 'analyze-item': {
        if (!S.featAudioCheck) return { ok: false, error: 'Audio check is turned off in Settings → Features' };
        await ensureOffscreen();
        return chrome.runtime.sendMessage({ target: 'offscreen', type: 'analyze-item', item: msg.item, choice: msg.choice });
      }
      case 'sniffed': {
        const tab = sender.tab;
        if (!tab || !S.featStreams || pageBlocked(tab.id) || !/^https?:/.test(msg.url)) return true;
        if (/(^|\.)googlevideo\.com$/.test(hostOf(msg.url))) return true;
        if (!markSeen(tab.id, msg.url)) return true;
        const docs = sender.documentId ? [sender.documentId] : [];
        const ref = sender.origin && /^https?:/.test(sender.origin) ? sender.origin + '/' : null;
        if (ref) refererFor.set(msg.url, ref);
        if (msg.kind === 'dash') addDashItem(tab.id, msg.url, Date.now(), sender.frameId, docs, msg.text);
        else addHlsItem(tab.id, msg.url, Date.now(), ref ? { referer: ref } : null, docs, sender.frameId, msg.text);
        return true;
      }
      case 'yt-clear':
        if (sender.tab) await withTab(sender.tab.id, async () => setMedia(sender.tab.id, (await getMedia(sender.tab.id)).filter(i => i.kind !== 'yt')));
        return true;
      case 'yt-list-available':
        if (sender.tab && (!msg.data || (S.featYouTube && S.featPlaylists && !pageBlocked(sender.tab.id)))) await addYtListItem(sender.tab.id, msg.data);
        return true;
      case 'yt-info': if (sender.tab && S.featYouTube && !pageBlocked(sender.tab.id)) await addYtItem(sender.tab.id, { ...msg.data, docs: sender.documentId ? [sender.documentId] : [] }); return true;
      case 'yt-refresh': if (msg.tabId) chrome.tabs.sendMessage(msg.tabId, { type: 'yt-refresh' }).catch(() => {}); return true;
      case 'update-check': return await runUpdateCheck({ quiet: !!msg.quiet });
      case 'update-open': await openUpdate(); return true;
      case 'openSidePanel':
        await chrome.sidePanel?.open({ windowId: msg.windowId });
        return true;
    }
  })().then(reply, e => reply({ error: e.message }));
  return true;
});

/* ───────────────────────── misc ───────────────────────── */

// After Chrome restarts: let Chrome resume its own downloads, restart ours from the queue.
async function recoverJobs() {
  const jobs = await loadJobs();
  for (const j of jobs) {
    if (!['downloading', 'paused', 'starting'].includes(j.state)) continue;
    if (j.kind === 'file' && !j.needsFF && j.downloadId != null) {
      const [d] = await chrome.downloads.search({ id: j.downloadId }).catch(() => []);
      if (d?.state === 'in_progress') continue;
      if (d?.state === 'interrupted' && d.canResume) { await chrome.downloads.resume(j.downloadId).catch(() => {}); continue; }
      if (d?.state === 'complete') { j.state = 'done'; continue; }
    }
    Object.assign(j, { state: 'queued', downloadId: null, note: 'Restarted after Chrome was closed' });
  }
  persistJobs(true);
  schedule();
}
chrome.runtime.onStartup.addListener(async () => { await recoverJobs(); await settingsReady; scheduleUpdateChecks(); runUpdateCheck(); });

chrome.runtime.onInstalled.addListener(async () => {
  // one-time migration to 1.8: audio copy off by default; per-site folders become site rules
  const cur = await getSettings();
  if (!cur.migrated18) {
    const rules = [...(cur.siteRules || [])];
    for (const f of cur.siteFolders || []) if (!rules.some(r => r.host === f.host)) rules.push({ host: f.host, folder: f.folder, mode: '', audioFormat: '', alsoAudio: '' });
    await saveSettings({ alsoAudio: false, siteRules: rules, siteFolders: [], migrated18: true });
  }
  syncContextMenu();
  await recoverJobs();
  await settingsReady; scheduleUpdateChecks();
  // installed or just updated: refresh the update state without a notification
  runUpdateCheck({ quiet: true });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const url = info.srcUrl || info.linkUrl;
  if (pageBlocked(tab.id)) return;
  if (!url) return;
  const ext = extFromUrl(url) || (info.mediaType === 'audio' ? 'mp3' : info.mediaType === 'video' ? 'mp4' : null);
  if (!ext && !HLS_EXT.test(url)) return;
  if (HLS_EXT.test(url)) { markSeen(tab.id, url); await addHlsItem(tab.id, url); }
  else await addFileItem(tab.id, { url, ext, mime: '', size: null });
  chrome.action.openPopup?.()?.catch?.(() => {});
});
