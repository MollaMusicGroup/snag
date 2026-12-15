/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// Streaming muxer: combines a fragmented-MP4 video track and a fragmented-MP4 audio track
// (DASH / CMAF / HLS-fMP4) into ONE fragmented MP4 — no re-encoding, constant memory.
//   init  = ftyp + moov(mvhd, trak#1 video, trak#2 audio, mvex(trex#1, trex#2))
//   media = moof/mdat pairs passed through with track ids + sequence numbers rewritten.

const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const w32 = (b, o, v) => { b[o] = v >>> 24; b[o + 1] = (v >>> 16) & 255; b[o + 2] = (v >>> 8) & 255; b[o + 3] = v & 255; };
const type = (b, o) => String.fromCharCode(b[o + 4], b[o + 5], b[o + 6], b[o + 7]);

function* boxes(b, start = 0, end = b.length) {
  let o = start;
  while (o + 8 <= end) {
    let size = u32(b, o), hdr = 8;
    if (size === 1) { size = Number((BigInt(u32(b, o + 8)) << 32n) | BigInt(u32(b, o + 12))); hdr = 16; }
    else if (size === 0) size = end - o;
    if (size < hdr || o + size > end) break;
    yield { type: type(b, o), start: o, size, hdr, end: o + size };
    o += size;
  }
}
const find = (b, t, s, e) => { for (const x of boxes(b, s, e)) if (x.type === t) return x; return null; };
const slice = (b, x) => b.slice(x.start, x.end);

function box(t, ...parts) {
  const len = 8 + parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(len);
  w32(out, 0, len);
  for (let i = 0; i < 4; i++) out[4 + i] = t.charCodeAt(i);
  let o = 8; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function setTrackId(trak, id) {
  const t = trak.slice();
  const tkhd = find(t, 'tkhd', 8, t.length);
  if (tkhd) w32(t, tkhd.start + (t[tkhd.start + 8] === 1 ? 28 : 20), id);
  return t;
}

/** Inspect an init segment: is it fragmented MP4 we can merge? */
export function isFmp4Init(b) {
  try { const moov = find(b, 'moov'); return !!(moov && find(b, 'mvex', moov.start + 8, moov.end) && find(b, 'trak', moov.start + 8, moov.end)); }
  catch { return false; }
}

export function buildInit(videoInit, audioInit) {
  const vMoov = find(videoInit, 'moov'), aMoov = find(audioInit, 'moov');
  const ftyp = find(videoInit, 'ftyp');
  const mvhd = slice(videoInit, find(videoInit, 'mvhd', vMoov.start + 8, vMoov.end));
  // next_track_ID = 3 (last 4 bytes of mvhd)
  w32(mvhd, mvhd.length - 4, 3);
  const vTrak = setTrackId(slice(videoInit, find(videoInit, 'trak', vMoov.start + 8, vMoov.end)), 1);
  const aTrak = setTrackId(slice(audioInit, find(audioInit, 'trak', aMoov.start + 8, aMoov.end)), 2);
  const trex = (src, moov, id) => {
    const mvex = find(src, 'mvex', moov.start + 8, moov.end);
    const t = slice(src, find(src, 'trex', mvex.start + 8, mvex.end));
    w32(t, 12, id); return t;
  };
  const mvex = box('mvex', trex(videoInit, vMoov, 1), trex(audioInit, aMoov, 2));
  const moov = box('moov', mvhd, vTrak, aTrak, mvex);
  return ftyp ? concat([slice(videoInit, ftyp), moov]) : moov;
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Stateful rewriter for media segments. */
export function createMuxer() {
  let seq = 1, outPos = 0;
  return {
    /** call with the init bytes first so absolute offsets stay right */
    init(bytes) { outPos += bytes.length; return bytes; },
    /** rewrite one media segment (any number of moof/mdat pairs) for track 1 (video) or 2 (audio) */
    segment(buf, trackId) {
      const keep = [];
      for (const x of boxes(buf)) {
        if (x.type === 'moof') {
          const m = slice(buf, x);
          for (const c of boxes(m, 8, m.length)) {
            if (c.type === 'mfhd') w32(m, c.start + 12, seq++);
            if (c.type === 'traf') {
              const tfhd = find(m, 'tfhd', c.start + 8, c.end);
              if (tfhd) {
                w32(m, tfhd.start + 12, trackId);
                const flags = (m[tfhd.start + 9] << 16) | (m[tfhd.start + 10] << 8) | m[tfhd.start + 11];
                if (flags & 1) { // explicit base_data_offset is relative to the segment file → make it absolute in our output
                  const hi = u32(m, tfhd.start + 16), lo = u32(m, tfhd.start + 20);
                  const v = BigInt(hi) * 4294967296n + BigInt(lo) - BigInt(x.start) + BigInt(outPos + keep.reduce((a, k) => a + k.length, 0));
                  w32(m, tfhd.start + 16, Number(v >> 32n)); w32(m, tfhd.start + 20, Number(v & 0xffffffffn));
                }
              }
            }
          }
          keep.push(m);
        } else if (x.type === 'mdat') keep.push(buf.subarray(x.start, x.end));
        // styp / sidx / emsg / prft are dropped (their offsets would be wrong after merging)
      }
      const out = concat(keep);
      outPos += out.length;
      return out;
    }
  };
}
