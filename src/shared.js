/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
import { BUILD } from './build-info.js';
export { BUILD };
// Shared helpers for background, offscreen and UI.

export const DEFAULT_SETTINGS = {
  nameTemplate: '{title}',          // tokens: {title} {site} {quality} {date} {time} {type}
  folder: 'Snag',                   // sub-folder inside the browser's Downloads folder ('' = root)
  target: 'downloads',              // 'downloads' | 'disk' (folder picked via File System Access) | 'ask' (Save-As dialog)
  diskFolderName: '',
  hlsToMp4: true,
  defaultMode: 'video',             // 'video' | 'audio'
  audioFormat: 'original',          // 'original' (best, no re-encode) | 'wav' | 'flac' | 'mp3'  — conversions are 44.1 kHz / 16-bit, MP3 320 kbps
  alsoAudio: false,                 // save a separate audio file with every video (off unless turned on)
  embedCover: true,                 // put the thumbnail in MP3/FLAC/M4A as cover art                   // remux HLS .ts into .mp4
  concurrency: 6,                   // parallel segment downloads for HLS
  minSizeKB: 150,                   // hide detected files smaller than this (unknown sizes always shown)
  notify: true,
  maxParallel: 3,                   // downloads running at the same time; the rest wait in the queue
  autoRetry: true,
  analyze: false,                   // audio report (quality, loudness, BPM, key) on audio downloads — off until turned on
  // feature switches (Settings → Features)
  featYouTube: true, featPlaylists: true, featStreams: true, featFiles: true,
  featPreview: true, featAudioCheck: false, featClip: true, featExtras: true, featTags: true, featContextMenu: true,
  theme: 'system',                  // 'system' | 'dark' | 'light'
  blocklist: [],                    // ['xxx.com', '*.xxx.com', 'ads*.example.*']                  // retry network failures twice
  siteFolders: [],                  // legacy — migrated into siteRules
  siteRules: [],                    // [{ host: '*.vimeo.com', folder, mode: ''|'video'|'audio', audioFormat: ''|..., alsoAudio: ''|'on'|'off' }]
  updateRepo: '',          // GitHub owner/repo that publishes Snag releases
  updateAuto: true,        // install updates inside Snag (selfUpdate builds); off = notify with a Download button
  recentFolders: []
};

/** Settings as the code should see them: stored values on top of defaults, minus what this build can't do. */
export function effectiveSettings(stored) {
  const s = { ...DEFAULT_SETTINGS, ...(stored || {}) };
  if (!BUILD.youtube) { s.featYouTube = false; s.featPlaylists = false; }
  if (!s.updateRepo) s.updateRepo = BUILD.repo || '';
  return s;
}
export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return effectiveSettings(settings);
}
export async function saveSettings(patch) {
  const cur = await getSettings();
  const next = { ...cur, ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}

export function formatBytes(n, { approx = false } = {}) {
  if (n == null || !isFinite(n) || n <= 0) return 'Unknown';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  const s = n >= 100 || i === 0 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2);
  return (approx ? '~' : '') + s + ' ' + u[i];
}

export function formatDuration(sec) {
  if (sec == null || !isFinite(sec) || sec <= 0) return '';
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export function sanitizeName(s) {
  return (s || 'video')
    .replace(/[\u0000-\u001f<>:"/\\|?*\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 150) || 'video';
}
export function sanitizeFolder(f) {
  return (f || '')
    .split(/[\\/]+/)
    .map(p => p.replace(/[\u0000-\u001f<>:"|?*\u007f]+/g, ' ').trim().replace(/^\.+$/, ''))
    .filter(Boolean)
    .join('/');
}

export function applyTemplate(tpl, ctx) { // tokens: {title} {artist} {track} {year} {site} {quality} {date} {time} {type}
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  const tags = smartTags({ title: ctx.title, author: ctx.author, year: ctx.year });
  const map = {
    artist: ctx.artist ?? tags.artist, track: ctx.track ?? tags.title, year: tags.year,
    title: ctx.title || 'video',
    site: ctx.site || '',
    quality: ctx.quality || '',
    type: (ctx.ext || '').toUpperCase(),
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`
  };
  const out = (tpl || '{title}').replace(/\{(\w+)\}/g, (_, k) => map[k] ?? '');
  return sanitizeName(out.replace(/\s*[-_]\s*$/, '').replace(/^\s*[-_]\s*/, ''));
}

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/** The site rule that applies to a host (most specific pattern wins). */
export function ruleFor(settings, host) {
  const rules = (settings.siteRules || []).filter(r => r.host && hostBlocked(host, [r.host]));
  if (!rules.length) return null;
  return rules.sort((a, b) => b.host.replace(/\*/g, '').length - a.host.replace(/\*/g, '').length)[0];
}
/** Settings with the matching site rule applied on top. */
export function settingsFor(settings, host) {
  const r = ruleFor(settings, host);
  if (!r) return settings;
  return { ...settings,
    ...(r.folder ? { folder: r.folder } : {}),
    ...(r.mode ? { defaultMode: r.mode } : {}),
    ...(r.audioFormat ? { audioFormat: r.audioFormat } : {}),
    ...(r.alsoAudio ? { alsoAudio: r.alsoAudio === 'on' } : {}) };
}
export function folderFor(settings, site) {
  const r = ruleFor(settings, site);
  if (r?.folder) return r.folder;
  const legacy = (settings.siteFolders || []).find(x => site === x.host || site.endsWith('.' + x.host));
  return legacy ? legacy.folder : settings.folder;
}

/* ───── smart tags: "Artist, Artist2 - Track (feat. X) [Official Video] | العنوان" → { artist, title, year } ───── */
const NOISE = /\s*[\(\[\{](?:official\s*)?(?:music\s*)?(?:video|audio|visuali[sz]er|lyric(?:s)?(?:\s*video)?|mv|m\/v|clip(?:\s*officiel)?|hd|hq|4k|explicit|full\s*album|video\s*clip|فيديو\s*كليب|كليب|official)[^\)\]\}]*[\)\]\}]/gi;
const DASH = /\s+[-–—]\s+/;
const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
const clean = s => (s || '').replace(NOISE, '').replace(/\s{2,}/g, ' ').replace(/^[\s|\-–—]+|[\s|\-–—]+$/g, '').trim();
const cleanChannel = s => (s || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').replace(/\s*official$/i, '').trim();

export function smartTags({ title = '', author = '', year = '' } = {}) {
  const raw = title.replace(/\s*-\s*YouTube$/i, '');
  const parts = raw.split(/\s+[|｜]\s+/).map(clean).filter(Boolean);
  const main = parts.find(p => !ARABIC.test(p)) || parts[0] || clean(raw);
  const arabic = parts.find(p => p !== main && ARABIC.test(p)) || '';
  let artist = '', track = main;
  if (DASH.test(main)) { const i = main.search(DASH); artist = main.slice(0, i).trim(); track = main.slice(i).replace(DASH, '').trim(); }
  else artist = cleanChannel(author);
  let arTrack = arabic;
  if (arabic && DASH.test(arabic)) arTrack = arabic.slice(arabic.search(DASH)).replace(DASH, '').trim();
  if (!main || main === arabic) { track = arTrack || track; arTrack = ''; }
  return { artist: artist || cleanChannel(author), title: arTrack && arTrack !== track ? `${track} (${arTrack})` : track, year: String(year || '').slice(0, 4) };
}

/* ───── website blacklist ───── */
// "xxx.com"   → xxx.com (and www.xxx.com)
// "*.xxx.com" → xxx.com and every subdomain
// "*" anywhere else is a wildcard: "cdn*.xxx.*"
export function normalizeHostPattern(p) {
  return String(p || '').trim().toLowerCase()
    .replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/^www\./, '');
}
// Builds for stores that forbid YouTube downloading treat YouTube as a blocked site.
const YT_HOST = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com|ytimg\.com)$/;
export function hostBlocked(host, patterns) {
  host = String(host || '').toLowerCase().replace(/^www\./, '');
  if (!BUILD.youtube && YT_HOST.test(host)) return true;
  if (!host || !patterns?.length) return false;
  return patterns.some(raw => {
    const p = normalizeHostPattern(raw);
    if (!p) return false;
    if (p.startsWith('*.') && !p.slice(2).includes('*')) { const base = p.slice(2); return host === base || host.endsWith('.' + base); }
    if (p.includes('*')) return new RegExp('^' + p.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(host);
    return host === p;
  });
}
