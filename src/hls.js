/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// Minimal, dependency-free HLS playlist parser.

function parseAttrs(s) {
  const out = {};
  const re = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g;
  let m;
  while ((m = re.exec(s))) out[m[1]] = m[2].startsWith('"') ? m[2].slice(1, -1) : m[2];
  return out;
}
const abs = (u, base) => { try { return new URL(u, base).href; } catch { return u; } };

export function isMaster(text) { return /#EXT-X-STREAM-INF/i.test(text); }

export function parseMaster(text, baseUrl) {
  const lines = text.split(/\r?\n/).map(l => l.trim());
  const variants = [], media = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('#EXT-X-STREAM-INF:')) {
      const a = parseAttrs(l.slice(18));
      let j = i + 1;
      while (j < lines.length && (!lines[j] || lines[j].startsWith('#'))) j++;
      if (j < lines.length) {
        const [w, h] = (a.RESOLUTION || '').split('x').map(Number);
        variants.push({
          url: abs(lines[j], baseUrl),
          bandwidth: Number(a['AVERAGE-BANDWIDTH'] || a.BANDWIDTH) || 0,
          width: w || 0, height: h || 0,
          codecs: a.CODECS || '',
          audioGroup: a.AUDIO || null,
          fps: Number(a['FRAME-RATE']) || 0,
          // CODECS lists only audio → this "variant" is an audio-only stream
          audioOnly: !!a.CODECS && !/(avc|hvc|hev|av01|vp0?9|vp8|dvh|dva|mp4v)/i.test(a.CODECS) && !a.RESOLUTION
        });
        i = j;
      }
    } else if (l.startsWith('#EXT-X-MEDIA:')) {
      const a = parseAttrs(l.slice(13));
      media.push({
        type: a.TYPE, groupId: a['GROUP-ID'], name: a.NAME, language: a.LANGUAGE || '',
        isDefault: a.DEFAULT === 'YES', url: a.URI ? abs(a.URI, baseUrl) : null
      });
    }
  }
  // de-dupe identical urls, sort best first
  const seen = new Set();
  const uniq = variants.filter(v => !seen.has(v.url) && seen.add(v.url));
  // if any variant lacks RESOLUTION, height can't be trusted for ranking → use bandwidth
  const allHaveHeight = uniq.every(v => v.height);
  uniq.sort((a, b) => allHaveHeight ? (b.height - a.height) || (b.bandwidth - a.bandwidth) : (b.bandwidth - a.bandwidth));
  return { variants: uniq, media };
}

export function parseMedia(text, baseUrl) {
  const lines = text.split(/\r?\n/).map(l => l.trim());
  const segs = [];
  let dur = 0, key = null, map = null, seq = 0, byterange = null, lastEnd = 0, ended = false, targetDuration = 0;
  let drm = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l) continue;
    if (l.startsWith('#EXT-X-MEDIA-SEQUENCE:')) seq = parseInt(l.split(':')[1], 10) || 0;
    else if (l.startsWith('#EXT-X-TARGETDURATION:')) targetDuration = parseFloat(l.split(':')[1]) || 0;
    else if (l.startsWith('#EXT-X-ENDLIST')) ended = true;
    else if (l.startsWith('#EXT-X-KEY:')) {
      const a = parseAttrs(l.slice(11));
      if (a.METHOD === 'NONE') key = null;
      else if (a.METHOD === 'AES-128' && (!a.KEYFORMAT || a.KEYFORMAT === 'identity')) key = { uri: abs(a.URI, baseUrl), iv: a.IV || null };
      else drm = true; // SAMPLE-AES / Widevine / FairPlay — protected content
    } else if (l.startsWith('#EXT-X-MAP:')) {
      const a = parseAttrs(l.slice(11));
      map = { url: abs(a.URI, baseUrl), range: a.BYTERANGE ? parseRange(a.BYTERANGE, 0) : null };
    } else if (l.startsWith('#EXTINF:')) {
      dur = parseFloat(l.slice(8)) || 0;
    } else if (l.startsWith('#EXT-X-BYTERANGE:')) {
      byterange = parseRange(l.slice(17), lastEnd);
    } else if (!l.startsWith('#')) {
      const s = { url: abs(l, baseUrl), duration: dur, seq: seq + segs.length, key, map };
      if (byterange) { s.range = byterange; lastEnd = byterange.end + 1; byterange = null; }
      segs.push(s);
      dur = 0;
    }
  }
  const totalDuration = segs.reduce((a, s) => a + s.duration, 0);
  return { segments: segs, totalDuration, live: !ended, targetDuration, drm, fmp4: !!(segs[0] && segs[0].map) };
}

function parseRange(s, prevEnd) {
  const [len, off] = s.split('@');
  const start = off !== undefined ? Number(off) : prevEnd;
  return { start, end: start + Number(len) - 1 };
}

export function qualityLabel(v) {
  if (v.height) return `${v.height}p${v.fps > 30 ? Math.round(v.fps) : ''}`;
  if (v.bandwidth) return `${Math.round(v.bandwidth / 1000)} kbps`;
  return 'Auto';
}
