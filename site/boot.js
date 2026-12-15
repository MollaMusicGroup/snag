/*! Snag website · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */
// Runs in <head> before the first paint: picks the language (saved choice → ?lang= → browser language),
// sets lang/dir so the page lays out the right way from the start, and decides whether to show the loading screen.
(() => {
  const d = document.documentElement;
  const store = (k, v, s = localStorage) => { try { return v === undefined ? s.getItem(k) : s.setItem(k, v); } catch { return null; } };
  d.classList.add('js');

  const q = new URLSearchParams(location.search);
  let lang = q.get('lang');
  if (lang === 'ar' || lang === 'en') {
    store('snag-lang', lang);
    q.delete('lang');
    history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + location.hash);
  } else lang = store('snag-lang');
  if (lang !== 'ar' && lang !== 'en') lang = (navigator.languages || [navigator.language]).some(l => /^ar\b/i.test(l || '')) ? 'ar' : 'en';

  d.dataset.locale = lang;
  if (lang === 'ar') { d.lang = 'ar'; d.dir = 'rtl'; }
  // the loading screen plays once per visit; later pages cross-fade instead
  if (store('snag-seen', undefined, sessionStorage)) d.classList.add('seen');
  if (!window.CSSViewTransitionRule) d.classList.add('no-vt');
})();
