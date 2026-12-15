/*! Snag website · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */
// Language swap in place (English is in the page, Arabic in <template id="locale-ar">), loading screen,
// page and language transitions, scroll reveals, phone menu, install-page browser tabs, and download links
// matched to the visitor's browser. Without JavaScript the English page works as it is.
(() => {
  const d = document.documentElement;
  const app = document.getElementById('app');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const store = (k, v, s = localStorage) => { try { return v === undefined ? s.getItem(k) : s.setItem(k, v); } catch { return null; } };

  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'edge' : /Firefox\//.test(ua) ? 'firefox' : /OPRGX|Opera GX/.test(ua) ? 'opera-gx' : /OPR\//.test(ua) ? 'opera' : 'chrome';
  const browserName = { chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox', opera: 'Opera', 'opera-gx': 'Opera GX' }[browser];
  const asset = { chrome: 'chrome', opera: 'chrome', 'opera-gx': 'chrome', edge: 'edge', firefox: 'firefox' }[browser];
  const release = document.querySelector('meta[name="snag-release"]')?.dataset || {};

  // ── languages ──
  const tplAr = document.getElementById('locale-ar');
  const meta = { en: { title: document.title, desc: document.querySelector('meta[name="description"]')?.content } };
  const tplEn = document.createElement('template');
  tplEn.content.append(...[...app.childNodes].map(n => n.cloneNode(true)));
  if (tplAr) meta.ar = { title: tplAr.dataset.title, desc: tplAr.dataset.desc };
  let current = 'en';
  let tab = null;   // install page: keep the chosen browser across a language switch

  function render(lang) {
    const tpl = lang === 'ar' ? tplAr : tplEn;
    if (!tpl) return;
    app.replaceChildren(tpl.content.cloneNode(true));
    app.dataset.locale = lang;
    d.lang = lang; d.dir = lang === 'ar' ? 'rtl' : 'ltr';
    d.dataset.locale = lang;
    document.body.classList.toggle('rtl', lang === 'ar');
    document.title = meta[lang].title;
    const m = document.querySelector('meta[name="description"]'); if (m && meta[lang].desc) m.content = meta[lang].desc;
    current = lang;
    init(app, false);
  }

  function switchTo(lang) {
    if (lang === current) return;
    store('snag-lang', lang);
    const y = scrollY / Math.max(1, d.scrollHeight - innerHeight);
    const swap = () => { render(lang); scrollTo({ top: y * (d.scrollHeight - innerHeight), behavior: 'instant' }); };
    if (reduce.matches) return swap();
    if (document.startViewTransition) { d.classList.add('vt-lang'); document.startViewTransition(swap).finished.finally(() => d.classList.remove('vt-lang')); return; }
    app.classList.add('fade-out');
    setTimeout(() => { swap(); app.classList.remove('fade-out'); app.classList.add('fade-in'); setTimeout(() => app.classList.remove('fade-in'), 400); }, 180);
  }

  // ── everything inside #app; runs again after every language swap ──
  function init(root, first) {
    const ar = current === 'ar';

    // download links: the main button follows the visitor's browser
    root.querySelectorAll('[data-asset="auto"]').forEach(a => { if (release[asset]) a.href = release[asset]; });
    const get = root.querySelector('#get');
    if (get) get.textContent = ar ? `تنزيل لـ ${browserName}` : `Download for ${browserName}`;

    // the hero recording: paused with controls for people who asked for less motion
    const demo = root.querySelector('#demo');
    if (demo && reduce.matches) { demo.removeAttribute('autoplay'); demo.pause(); demo.controls = true; }
    else if (demo) demo.play?.().catch(() => {});

    // phone menu
    const top = root.querySelector('.top');
    const menuBtn = root.querySelector('.menu-btn');
    if (top && menuBtn) {
      menuBtn.addEventListener('click', e => { e.stopPropagation(); setMenu(!top.classList.contains('menu-open')); });
      root.querySelectorAll('#site-nav a').forEach(a => a.addEventListener('click', () => setMenu(false)));
    }
    root.querySelectorAll('[data-switch]').forEach(b => b.addEventListener('click', () => switchTo(b.dataset.switch)));

    // install page: browser tabs
    const tabs = [...root.querySelectorAll('.b-tabs [data-browser]')];
    if (tabs.length) {
      const panels = [...root.querySelectorAll('.b-panel')];
      const show = (key, user) => {
        tab = key;
        tabs.forEach(t => { const on = t.dataset.browser === key; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
        panels.forEach(p => p.classList.toggle('on', p.dataset.browser === key));
        if (user) history.replaceState(null, '', `#${key}`);
      };
      tabs.forEach(t => t.addEventListener('click', () => show(t.dataset.browser, true)));
      tabs.forEach((t, i) => t.addEventListener('keydown', e => {
        const dir = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!dir) return;
        const n = tabs[(i + dir * (ar ? -1 : 1) + tabs.length) % tabs.length]; n.focus(); n.click();
      }));
      const fromHash = () => {
        const h = decodeURIComponent(location.hash.slice(1));
        if (!h) return null;
        if (tabs.some(t => t.dataset.browser === h)) return h;
        return root.querySelector(`[id="${CSS.escape(h)}"]`)?.closest('.b-panel')?.dataset.browser || null;
      };
      show(tab || fromHash() || browser);
    }

    reveal(root, first);
  }

  // ── menu (document-level listeners, attached once) ──
  function setMenu(open) {
    const top = app.querySelector('.top'), btn = app.querySelector('.menu-btn');
    if (!top || !btn) return;
    top.classList.toggle('menu-open', open);
    btn.setAttribute('aria-expanded', String(open));
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && app.querySelector('.menu-open')) { setMenu(false); app.querySelector('.menu-btn')?.focus(); } });
  document.addEventListener('click', e => { if (!e.target.closest?.('.top')) setMenu(false); });
  matchMedia('(min-width: 721px)').addEventListener('change', e => { if (e.matches) setMenu(false); });

  // ── scroll reveals: content rises in once as it comes into view ──
  const REVEAL = '.page-home section:not(.hero) > h2, .steps > li, .handles dl > div, .side-shot, .browsers, .install-demo, .open > p, .file-list > li, .g-section, .cl-item, .b-switch';
  let io = null;
  function reveal(root, first) {
    if (reduce.matches || !('IntersectionObserver' in window)) return;
    io?.disconnect();
    io = new IntersectionObserver(entries => entries.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      io.unobserve(e.target);
    }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    const els = [...root.querySelectorAll(REVEAL)];
    els.forEach(el => {
      const box = el.getBoundingClientRect();
      // after a language swap, whatever is already on screen just stays put
      if (!first && box.top < innerHeight) return;
      el.classList.add('rv');
      // siblings in a row arrive one after another
      const i = [...el.parentElement.children].indexOf(el);
      if (el.matches('.steps > li, .handles dl > div, .file-list > li')) el.style.setProperty('--rv-delay', `${(i % 3) * 80}ms`);
      io.observe(el);
    });
  }

  // ── leaving for another page of the site: fade out (browsers with view transitions cross-fade on their own) ──
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || (url.pathname === location.pathname && url.hash)) return;
    if (!d.classList.contains('no-vt') || reduce.matches) return;
    e.preventDefault();
    d.classList.add('leaving');
    setTimeout(() => { location.href = url.href; }, 200);
  });
  addEventListener('pageshow', e => { if (e.persisted) d.classList.remove('leaving'); });

  // header gets a hairline once the page scrolls under it
  const onScroll = () => d.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // ── start ──
  const want = d.dataset.locale === 'ar' && tplAr ? 'ar' : 'en';
  if (want === 'ar') render('ar'); else init(app, true);
  d.classList.add('ready');

  // loading screen: at least a beat so it doesn't flicker, gone as soon as fonts and the first picture are ready
  if (!d.classList.contains('seen')) {
    const started = performance.now();
    const firstImg = app.querySelector('.hero-shot video, .b-media img, main img');
    const media = firstImg ? new Promise(r => {
      if (firstImg.tagName === 'VIDEO') { firstImg.readyState >= 2 ? r() : firstImg.addEventListener('loadeddata', r, { once: true }); }
      else if (firstImg.complete) r(); else { firstImg.addEventListener('load', r, { once: true }); firstImg.addEventListener('error', r, { once: true }); }
    }) : Promise.resolve();
    const done = () => {
      const wait = Math.max(0, 650 - (performance.now() - started));
      setTimeout(() => { d.classList.add('loaded'); store('snag-seen', '1', sessionStorage); }, reduce.matches ? 0 : wait);
    };
    Promise.race([Promise.all([document.fonts?.ready, media]), new Promise(r => setTimeout(r, 2500))]).then(done, done);
  } else d.classList.add('loaded');
})();
