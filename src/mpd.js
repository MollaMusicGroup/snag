/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// MPEG-DASH (.mpd) parser — static manifests, SegmentTemplate (+Timeline), SegmentList, SegmentBase/BaseURL.
// Needs DOMParser (offscreen document / extension pages).

const NS_STRIP = s => s.replace(/^[^:]+:/, '');
const kids = (el, name) => [...(el?.children || [])].filter(c => NS_STRIP(c.tagName) === name);
const kid = (el, name) => kids(el, name)[0] || null;
const attr = (el, n) => el?.getAttribute(n) ?? null;
const abs = (u, base) => { try { return new URL(u, base).href; } catch { return u; } };

export function isoDuration(s) {
  if (!s) return 0;
  const m = s.match(/^P(?:(\d+(?:\.\d+)?)Y)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!m) return 0;
  const [, y, mo, d, h, mi, se] = m.map(x => parseFloat(x) || 0);
  return y * 31536000 + mo * 2592000 + d * 86400 + h * 3600 + mi * 60 + se;
}

function baseOf(el, parentBase) {
  const b = kid(el, 'BaseURL');
  return b ? abs(b.textContent.trim(), parentBase) : parentBase;
}

function fillTemplate(t, vars) {
  return t.replace(/\$(RepresentationID|Number|Time|Bandwidth)(?:%0(\d+)d)?\$/g, (_, k, w) => {
    const v = String(vars[k]);
    return w ? v.padStart(Number(w), '0') : v;
  }).replace(/\$\$/g, '$');
}

function parseRange(r) {
  if (!r) return null;
  const [a, b] = r.split('-').map(Number);
  return { start: a, end: b };
}

// inherit SegmentTemplate/SegmentList attributes Period → AdaptationSet → Representation
function merged(els, name) {
  const found = els.map(e => kid(e, name)).filter(Boolean);
  if (!found.length) return null;
  const out = { attrs: {}, timeline: null, init: null, urls: null };
  for (const f of found) {
    for (const a of f.attributes) out.attrs[a.name] = a.value;
    const tl = kid(f, 'SegmentTimeline'); if (tl) out.timeline = tl;
    const ini = kid(f, 'Initialization'); if (ini) out.init = ini;
    const su = kids(f, 'SegmentURL'); if (su.length) out.urls = su;
  }
  return out;
}

function segmentsFor(rep, as, period, base, periodDur) {
  const id = attr(rep, 'id'), bw = attr(rep, 'bandwidth');
  const st = merged([period, as, rep], 'SegmentTemplate');
  if (st) {
    const a = st.attrs, ts = Number(a.timescale || 1), start = Number(a.startNumber ?? 1);
    const vars = { RepresentationID: id, Bandwidth: bw };
    const init = a.initialization ? { url: abs(fillTemplate(a.initialization, vars), base) } : null;
    const segs = [];
    if (st.timeline) {
      let t = 0, n = start;
      for (const s of kids(st.timeline, 'S')) {
        if (attr(s, 't') != null) t = Number(attr(s, 't'));
        const d = Number(attr(s, 'd')); let r = Number(attr(s, 'r') || 0);
        if (r < 0) r = Math.max(0, Math.ceil((periodDur * ts - t) / d) - 1);
        for (let i = 0; i <= r; i++) {
          segs.push({ url: abs(fillTemplate(a.media, { ...vars, Number: n, Time: t }), base), duration: d / ts });
          t += d; n++;
        }
      }
    } else if (a.duration) {
      const d = Number(a.duration), count = Math.ceil((periodDur * ts) / d);
      for (let i = 0; i < count; i++)
        segs.push({ url: abs(fillTemplate(a.media, { ...vars, Number: start + i, Time: i * d }), base), duration: d / ts });
    }
    return { init, segs };
  }
  const sl = merged([period, as, rep], 'SegmentList');
  if (sl) {
    const ts = Number(sl.attrs.timescale || 1), d = Number(sl.attrs.duration || 0) / ts;
    const init = sl.init ? { url: abs(attr(sl.init, 'sourceURL') || '', base), range: parseRange(attr(sl.init, 'range')) } : null;
    const segs = (sl.urls || []).map(u => ({ url: abs(attr(u, 'media') || '', base), range: parseRange(attr(u, 'mediaRange')), duration: d }));
    return { init, segs };
  }
  // SegmentBase / plain BaseURL → the representation is one file
  return { init: null, segs: [{ url: base, duration: periodDur, whole: true }] };
}

export function parseMpd(text, url) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const mpd = doc.documentElement;
  if (!mpd || NS_STRIP(mpd.tagName) !== 'MPD') throw new Error('Not a DASH manifest');
  const live = attr(mpd, 'type') === 'dynamic';
  const mpdBase = baseOf(mpd, url);
  const periods = kids(mpd, 'Period');
  const total = isoDuration(attr(mpd, 'mediaPresentationDuration'));
  // longest period = the main content (skips pre-roll ad periods)
  let best = null, bestDur = -1;
  periods.forEach((p, i) => {
    const d = isoDuration(attr(p, 'duration')) || (periods.length === 1 ? total : 0);
    if (d > bestDur) { best = p; bestDur = d; }
  });
  if (!best) throw new Error('No period');
  const periodDur = bestDur > 0 ? bestDur : total;
  const pBase = baseOf(best, mpdBase);
  const video = [], audio = [];
  let drm = false;
  for (const as of kids(best, 'AdaptationSet')) {
    const asBase = baseOf(as, pBase);
    const asMime = attr(as, 'mimeType') || '', ct = attr(as, 'contentType') || '';
    if (kids(as, 'ContentProtection').length) drm = true;
    for (const rep of kids(as, 'Representation')) {
      if (kids(rep, 'ContentProtection').length) drm = true;
      const mime = attr(rep, 'mimeType') || asMime;
      const kind = /video/.test(mime) || ct === 'video' ? 'video' : /audio/.test(mime) || ct === 'audio' ? 'audio' : null;
      if (!kind) continue;
      const base = baseOf(rep, asBase);
      const { init, segs } = segmentsFor(rep, as, best, base, periodDur);
      if (!segs.length) continue;
      const r = {
        id: attr(rep, 'id'), mime, codecs: attr(rep, 'codecs') || attr(as, 'codecs') || '',
        bandwidth: Number(attr(rep, 'bandwidth')) || 0,
        width: Number(attr(rep, 'width') || attr(as, 'width')) || 0, height: Number(attr(rep, 'height') || attr(as, 'height')) || 0,
        fps: (() => { const f = attr(rep, 'frameRate') || attr(as, 'frameRate'); if (!f) return 0; const [a, b] = f.split('/').map(Number); return b ? a / b : a; })(),
        lang: attr(as, 'lang') || '', init, segs
      };
      r.estSize = r.bandwidth && periodDur ? Math.round(r.bandwidth * periodDur / 8) : null;
      (kind === 'video' ? video : audio).push(r);
    }
  }
  video.sort((a, b) => (b.height - a.height) || (b.bandwidth - a.bandwidth));
  audio.sort((a, b) => b.bandwidth - a.bandwidth);
  return { duration: periodDur, live, drm, video, audio };
}
