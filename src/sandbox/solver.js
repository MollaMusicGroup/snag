/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// Message API: { id, input } → { id, output } | { id, error }
// input follows yt-dlp/ejs: { type: 'player', player, requests: [{ type: 'n'|'sig', challenges: [...] }], output_preprocessed }
//                        or { type: 'preprocessed', preprocessed_player, requests }
window.addEventListener('message', e => {
  const { id, input } = e.data || {};
  if (!id) return;
  try {
    const output = jsc.default(input);
    e.source.postMessage({ id, output }, '*');
  } catch (err) {
    e.source.postMessage({ id, error: String(err?.message || err) }, '*');
  }
});
parent.postMessage({ ready: true }, '*');
