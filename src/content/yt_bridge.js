/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// Isolated-world relay between yt_main.js (page context) and the extension.
window.addEventListener('message', e => {
  if (e.source !== window) return;
  if (e.data?.__snag === 'yt-info') chrome.runtime.sendMessage({ type: 'yt-info', data: e.data.data }).catch(() => {});
  if (e.data?.__snag === 'yt-clear') chrome.runtime.sendMessage({ type: 'yt-clear' }).catch(() => {});
  if (e.data?.__snag === 'yt-list-available') chrome.runtime.sendMessage({ type: 'yt-list-available', data: e.data.data }).catch(() => {});
});

// request → page → reply (for playlist resolution)
function ask(type, payload, replyType) {
  return new Promise(resolve => {
    const reqId = Math.random().toString(36).slice(2);
    const on = e => {
      if (e.source !== window || e.data?.__snag !== replyType || e.data.reqId !== reqId) return;
      window.removeEventListener('message', on); resolve(e.data.data);
    };
    window.addEventListener('message', on);
    window.postMessage({ __snag: type, reqId, ...payload }, location.origin);
    setTimeout(() => { window.removeEventListener('message', on); resolve({ error: 'YouTube tab did not answer' }); }, 90000);
  });
}

chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  if (msg.type === 'yt-refresh') window.postMessage({ __snag: 'yt-refresh' }, location.origin);
  if (msg.type === 'yt-resolve') { ask('yt-resolve', { videoId: msg.videoId }, 'yt-resolved').then(reply); return true; }
  if (msg.type === 'yt-list-load') { ask('yt-list-load', { listId: msg.listId }, 'yt-list-loaded').then(reply); return true; }
});
