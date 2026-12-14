// Isolated-world relay between yt_main.js (page context) and the extension.
window.addEventListener('message', e => {
  if (e.source !== window || e.data?.__snag !== 'yt-info') return;
  chrome.runtime.sendMessage({ type: 'yt-info', data: e.data.data }).catch(() => {});
});
chrome.runtime.onMessage.addListener(msg => {
  if (msg.type === 'yt-refresh') window.postMessage({ __snag: 'yt-refresh' }, location.origin);
});
