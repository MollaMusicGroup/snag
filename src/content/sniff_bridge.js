/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// Isolated-world relay for sniff_main.js
window.addEventListener('message', e => {
  if (e.source !== window || !e.data || e.data.__snagSniff !== 1) return;
  const { url, kind, text } = e.data;
  try { chrome.runtime.sendMessage({ type: 'sniffed', url, kind, text }).catch(() => {}); } catch {}
});
