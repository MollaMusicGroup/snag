/*! Snag website · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */
// 1. Point download links at the latest release's files. 2. Match buttons to the visitor's browser.
// 3. Browser switcher on the install pages (without JavaScript every browser's steps stay visible).
(() => {
  document.documentElement.classList.add('js');
  const REPO = 'MollaMusicGroup/snag';
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'edge' : /Firefox\//.test(ua) ? 'firefox' : /OPRGX|Opera GX/.test(ua) ? 'opera-gx' : /OPR\//.test(ua) ? 'opera' : 'chrome';
  const label = { chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox', opera: 'Opera', 'opera-gx': 'Opera GX' }[browser];
  const asset = { chrome: 'chrome', opera: 'chrome', 'opera-gx': 'chrome', edge: 'edge', firefox: 'firefox' }[browser];

  // phone menu
  const menuBtn = document.querySelector('.menu-btn');
  const top = document.querySelector('.top');
  if (menuBtn && top) {
    const setMenu = open => { top.classList.toggle('menu-open', open); menuBtn.setAttribute('aria-expanded', String(open)); };
    menuBtn.addEventListener('click', () => setMenu(!top.classList.contains('menu-open')));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && top.classList.contains('menu-open')) { setMenu(false); menuBtn.focus(); } });
    document.addEventListener('click', e => { if (!top.contains(e.target)) setMenu(false); });
    document.querySelectorAll('#site-nav a').forEach(a => a.addEventListener('click', () => setMenu(false)));
    matchMedia('(min-width: 721px)').addEventListener('change', e => { if (e.matches) setMenu(false); });
  }

  // the hero recording: paused with controls for people who asked for less motion
  const demo = document.getElementById('demo');
  if (demo && matchMedia('(prefers-reduced-motion: reduce)').matches) { demo.removeAttribute('autoplay'); demo.pause(); demo.controls = true; }

  const ar = document.documentElement.lang === 'ar';
  const get = document.getElementById('get');
  if (get) get.textContent = ar ? `تنزيل لـ ${label}` : `Download for ${label}`;

  // install pages: tabs
  const tabs = [...document.querySelectorAll('.b-tabs [data-browser]')];
  if (tabs.length) {
    const panels = [...document.querySelectorAll('.b-panel')];
    const show = (key, focus) => {
      tabs.forEach(t => t.setAttribute('aria-selected', String(t.dataset.browser === key)));
      panels.forEach(p => p.classList.toggle('on', p.dataset.browser === key));
      if (focus) history.replaceState(null, '', `#${key}`);
    };
    tabs.forEach(t => t.addEventListener('click', () => show(t.dataset.browser, true)));
    tabs.forEach((t, i) => t.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key] * (document.dir === 'rtl' ? -1 : 1);
      if (!d) return;
      const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); n.click();
    }));
    // a #link to a browser (or to its heading inside the guide) opens that browser
    const fromHash = () => {
      const h = decodeURIComponent(location.hash.slice(1));
      if (!h) return null;
      if (tabs.some(t => t.dataset.browser === h)) return h;
      const el = document.getElementById(h);
      return el?.closest('.b-panel')?.dataset.browser || null;
    };
    show(fromHash() || browser);
  }

  fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
    .then(r => (r.ok ? r.json() : null))
    .then(rel => {
      if (!rel) return;
      const files = Object.fromEntries((rel.assets || []).map(a => [a.name, a.browser_download_url]));
      const names = Object.keys(files);
      const find = kind => kind === 'firefox'
        ? names.find(n => /^snag-firefox-.*\.xpi$/.test(n)) || names.find(n => /^snag-firefox-.*\.zip$/.test(n))
        : names.find(n => new RegExp(`^snag-${kind}-\\d.*\\.zip$`).test(n));
      document.querySelectorAll('[data-asset]').forEach(a => {
        const name = find(a.dataset.asset === 'auto' ? asset : a.dataset.asset);
        if (!name) return;
        a.href = files[name];
        if (a.closest('table')) a.textContent = name;
      });
      const main = find(asset);
      if (get && main) get.href = files[main];
      const v = String(rel.tag_name || '').replace(/^v/, '');
      const line = document.getElementById('version-line');
      if (v && line) line.textContent = ar ? `الإصدار ${v}. برنامج حر بترخيص GPL-3.0.` : `Version ${v}. Free software under the GPL-3.0.`;
    })
    .catch(() => {});
})();
