// Shared helpers for background, offscreen and UI.

export const DEFAULT_SETTINGS = {
  nameTemplate: '{title}',          // tokens: {title} {site} {quality} {date} {time} {type}
  folder: 'Snag',                   // sub-folder inside the browser's Downloads folder ('' = root)
  target: 'downloads',              // 'downloads' | 'disk' (folder picked via File System Access) | 'ask' (Save-As dialog)
  diskFolderName: '',
  hlsToMp4: true,
  defaultMode: 'video',             // 'video' | 'audio'
  audioFormat: 'original',          // 'original' (best, no re-encode) | 'wav' | 'flac' | 'mp3'  — conversions are 44.1 kHz / 16-bit, MP3 320 kbps
  alsoAudio: true,                  // save a separate audio file with every video
  embedCover: true,                 // put the thumbnail in MP3/FLAC/M4A as cover art                   // remux HLS .ts into .mp4
  concurrency: 6,                   // parallel segment downloads for HLS
  minSizeKB: 150,                   // hide detected files smaller than this (unknown sizes always shown)
  notify: true,
  siteFolders: [],                  // [{ host: 'vimeo.com', folder: 'Snag/Vimeo' }]
  recentFolders: []
};

export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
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

export function applyTemplate(tpl, ctx) {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  const map = {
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

export function folderFor(settings, site) {
  const rule = (settings.siteFolders || []).find(r => site === r.host || site.endsWith('.' + r.host));
  return rule ? rule.folder : settings.folder;
}
