/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// Runs in every page's own context. Spots stream playlists by their CONTENT (#EXTM3U / <MPD>),
// so manifests with odd URLs or generic content types (common on movie sites) are still found.
(() => {
  if (window.__snagSniff) return;
  window.__snagSniff = true;
  const seen = new Set();
  const MAX = 4 * 1024 * 1024;
  const SKIP_URL = /\.(js|mjs|css|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|ts|m4s|m4v|mp4|m4a|aac|mp3|webm|vtt|srt|json5?)(\?|#|$)/i;
  const SKIP_CT = /^(image|font|video|audio)\/|javascript|css|mp2t|iso\.segment/i;

  function kindOf(text) {
    const head = text.slice(0, 4096).replace(/^﻿/, '').trimStart();
    if (head.startsWith('#EXTM3U') && /#EXT-X-STREAM-INF|#EXTINF/.test(text)) return 'hls';
    if (/<MPD[\s>]/.test(head)) return 'dash';
    return null;
  }
  function report(url, text) {
    if (!url || !text || seen.has(url) || url.startsWith('data:')) return;
    const kind = kindOf(text);
    if (!kind) return;
    seen.add(url);
    window.postMessage({ __snagSniff: 1, url: String(url), kind, text: text.length <= MAX ? text : null }, '*');
  }
  const worthReading = (ct, url, len) => !SKIP_CT.test(ct || '') && !SKIP_URL.test(url || '') && !(len > MAX);

  // fetch(): peek at the first chunk of a clone; only manifests are read in full
  const origFetch = window.fetch;
  if (origFetch) window.fetch = function (...args) {
    const p = origFetch.apply(this, args);
    p.then(async r => {
      try {
        const ct = r.headers.get('content-type'), len = Number(r.headers.get('content-length')) || 0;
        if (!r.ok || !r.body || !worthReading(ct, r.url, len)) return;
        const reader = r.clone().body.getReader();
        const first = await reader.read();
        if (first.done || !first.value) return;
        const dec = new TextDecoder();
        let text = dec.decode(first.value, { stream: true });
        if (!kindOf(text + '\n#EXTINF') && !/<MPD[\s>]|#EXTM3U/.test(text.slice(0, 4096))) { reader.cancel().catch(() => {}); return; }
        let total = first.value.byteLength;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > MAX) { reader.cancel().catch(() => {}); return; }
          text += dec.decode(value, { stream: true });
        }
        report(r.url, text + dec.decode());
      } catch {}
    }).catch(() => {});
    return p;
  };

  // XMLHttpRequest (hls.js, Shaka, dash.js, video.js all use it)
  const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u, ...rest) { this.__snagUrl = u; return XO.call(this, m, u, ...rest); };
  XMLHttpRequest.prototype.send = function (...a) {
    this.addEventListener('load', () => {
      try {
        const url = this.responseURL || (this.__snagUrl && new URL(this.__snagUrl, location.href).href);
        const ct = this.getResponseHeader('content-type') || '';
        if (!worthReading(ct, url, 0)) return;
        let text = null;
        if (this.responseType === '' || this.responseType === 'text') text = this.responseText;
        else if (this.responseType === 'arraybuffer' && this.response && this.response.byteLength <= MAX) {
          const head = new Uint8Array(this.response, 0, Math.min(64, this.response.byteLength));
          const s = String.fromCharCode(...head);
          if (/#EXTM3U|<\?xml|<MPD/.test(s)) text = new TextDecoder().decode(this.response);
        }
        if (text) report(url, text);
      } catch {}
    });
    return XS.apply(this, a);
  };
})();
