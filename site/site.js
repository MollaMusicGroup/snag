// Snag website: point the download links at the latest release's files and match the main button to the visitor's browser.
(() => {
  const REPO = 'MollaMusicGroup/snag';
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'edge' : /Firefox\//.test(ua) ? 'firefox' : /OPR\//.test(ua) ? 'opera' : 'chrome';
  const label = { chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox', opera: 'Opera' }[browser];
  const asset = { chrome: 'chrome', opera: 'chrome', edge: 'edge', firefox: 'firefox' }[browser];
  const get = document.getElementById('get');
  get.textContent = `Download for ${label}`;

  fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
    .then(r => (r.ok ? r.json() : null))
    .then(rel => {
      if (!rel) return;
      const files = Object.fromEntries((rel.assets || []).map(a => [a.name, a.browser_download_url]));
      const find = kind => {
        const names = Object.keys(files);
        if (kind === 'firefox') return names.find(n => /^snag-firefox-.*\.xpi$/.test(n)) || names.find(n => /^snag-firefox-.*\.zip$/.test(n));
        return names.find(n => new RegExp(`^snag-${kind}-\\d.*\\.zip$`).test(n));
      };
      document.querySelectorAll('[data-asset]').forEach(a => {
        const name = find(a.dataset.asset);
        if (name) { a.href = files[name]; a.textContent = name; }
      });
      const main = find(asset);
      if (main) get.href = files[main];
      const v = String(rel.tag_name || '').replace(/^v/, '');
      if (v) document.getElementById('version-line').textContent = `Version ${v}. Free software under the GPL-3.0.`;
    })
    .catch(() => {});
})();
