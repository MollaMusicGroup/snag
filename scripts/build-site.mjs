#!/usr/bin/env node
/*! Snag — Media Downloader · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */
// Generates the website's installation pages from the guides in docs/, so the Markdown stays the one source:
//   docs/INSTALLATION.md     → site/install/index.html
//   docs/INSTALLATION.ar.md  → site/ar/install/index.html
//   docs/install/*.gif       → site/install/img/
// Run `node scripts/build-site.mjs` after editing a guide, and commit the result (the site deploys without a build step).
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from './vendor/marked.esm.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'https://github.com/MollaMusicGroup/snag';
const VERSION = JSON.parse(readFileSync(join(ROOT, 'src/manifest.json'), 'utf8')).version;

const BROWSERS = [   // key, matcher on the section heading, label on the switcher, download file
  ['chrome', /^Chrome/, 'Chrome', 'chrome'],
  ['edge', /Edge/, 'Edge', 'edge'],
  ['opera', /^Opera$/, 'Opera', 'chrome'],
  ['opera-gx', /^Opera GX/, 'Opera GX', 'chrome'],
  ['firefox', /^Firefox/, 'Firefox', 'firefox'],
];

const T = {
  en: {
    dir: 'ltr', lang: 'en', title: 'Install Snag', desc: 'How to install Snag in Chrome, Edge, Opera, Opera GX and Firefox, step by step.',
    pick: 'Your browser', download: b => `Download for ${b}`, otherLang: ['العربية', '/ar/install/'], home: '/',
    nav: [['How it works', '/#how'], ['Install', '/install/'], ['GitHub', REPO]],
    builtBy: 'Built by', releases: 'Releases', whatsNew: 'What’s new', problem: 'Report a problem', sourceNote: 'This page is generated from',
  },
  ar: {
    dir: 'rtl', lang: 'ar', title: 'تثبيت Snag', desc: 'خطوات تثبيت Snag في Chrome و Edge و Opera و Opera GX و Firefox.',
    pick: 'متصفحك', download: b => `تنزيل لـ ${b}`, otherLang: ['English', '/install/'], home: '/',
    nav: [['كيف يعمل', '/#how'], ['التثبيت', '/ar/install/'], ['GitHub', REPO]],
    builtBy: 'من تطوير', releases: 'الإصدارات', whatsNew: 'الجديد', problem: 'الإبلاغ عن مشكلة', sourceNote: 'هذه الصفحة مولّدة من',
  },
};

// GitHub-style heading ids so the guides' own #links keep working
const slug = s => s.toLowerCase().trim().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function rewriteHref(href, lang) {
  if (/^(https?:|mailto:|#)/.test(href)) return href;
  if (href.startsWith('../../../releases')) return REPO + href.slice('../../..'.length);
  if (href === 'INSTALLATION.ar.md') return '/ar/install/';
  if (href === 'INSTALLATION.md') return '/install/';
  if (href.startsWith('install/')) return '/install/img/' + href.slice('install/'.length);
  if (/\.md(#.*)?$/.test(href)) return `${REPO}/blob/main/docs/${href}`;
  return href;
}

function render(lang) {
  const t = T[lang];
  const file = lang === 'en' ? 'INSTALLATION.md' : 'INSTALLATION.ar.md';
  let md = readFileSync(join(ROOT, 'docs', file), 'utf8').replace(/^<div dir="rtl">\s*|\s*<\/div>\s*$/g, '');
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth }) { const text = this.parser.parseInline(tokens); return `<h${depth} id="${slug(text)}">${text}</h${depth}>\n`; },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens); const h = rewriteHref(href, lang);
        const ext = /^https?:/.test(h) && !h.includes('snag.mollamusic.co');
        const ar = /[؀-ۿ]/.test(text) && lang === 'en' ? ' lang="ar" dir="rtl"' : '';
        return `<a href="${esc(h)}"${title ? ` title="${esc(title)}"` : ''}${ext ? ' rel="noopener"' : ''}${ar}>${text}</a>`;
      },
      image({ href, text }) {
        return `<img src="${esc(rewriteHref(href, lang))}" alt="${esc(text)}" width="880" height="622" loading="lazy" decoding="async">`;
      },
    },
  });

  // split the guide at its level-2 headings
  const tokens = marked.lexer(md);
  const intro = [], sections = [];
  let title = t.title;
  for (const tok of tokens) {
    if (tok.type === 'heading' && tok.depth === 1) { title = tok.text; continue; }
    if (tok.type === 'heading' && tok.depth === 2) { sections.push({ heading: tok.text, tokens: [tok] }); continue; }
    (sections.length ? sections.at(-1).tokens : intro).push(tok);
  }
  // the intro's language link and browser table are replaced by the page's own switcher
  const introHtml = marked.parser(intro.filter(tok => tok.type !== 'table' && !(tok.type === 'paragraph' && /^\[(العربية|English)\]/.test(tok.raw)))
    .map(tok => tok), { renderer: marked.defaults.renderer });
  const htmlOf = sec => marked.parser(sec.tokens);

  const browser = sec => BROWSERS.find(([, re]) => re.test(sec.heading));
  const before = sections.find(s => /Chromium/.test(s.heading));
  const browserSecs = sections.filter(browser);
  const rest = sections.filter(s => s !== before && !browser(s));

  const tabs = browserSecs.map(sec => { const [key, , label] = browser(sec); return `<button type="button" role="tab" data-browser="${key}" aria-controls="b-${key}">${esc(label)}</button>`; }).join('');
  const panels = browserSecs.map(sec => {
    const [key, , label, asset] = browser(sec);
    let h = htmlOf(sec);
    // pull the animation out of the text so it can sit beside the steps
    const img = (h.match(/<p>(<img [^>]+>)<\/p>/) || [])[1] || '';
    h = h.replace(/<p><img [^>]+><\/p>\n?/, '');
    const isChromium = key !== 'firefox';
    return `<section class="b-panel" id="b-${key}" data-browser="${key}" role="tabpanel">
      <div class="b-media">${img}</div>
      <div class="b-text">
        ${h}
        <p class="b-get"><a class="button" data-asset="${asset}" href="${REPO}/releases/latest">${esc(t.download(label))}</a></p>
        ${isChromium && before ? `<details class="b-before"><summary>${esc(before.heading)}</summary>${htmlOf({ tokens: before.tokens.slice(1) })}</details>` : ''}
      </div>
    </section>`;
  }).join('\n');
  const restHtml = rest.map(s => `<section class="g-section">${htmlOf(s)}</section>`).join('\n');
  const font = lang === 'ar' ? '<link rel="preload" href="/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2" as="font" type="font/woff2" crossorigin>' : '';
  const canonical = `https://snag.mollamusic.co${lang === 'ar' ? '/ar' : ''}/install/`;

  return `<!doctype html>
<!-- Generated by scripts/build-site.mjs from docs/${file}. Edit the guide, then run: node scripts/build-site.mjs -->
<html lang="${t.lang}" dir="${t.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — Snag</title>
<meta name="description" content="${esc(t.desc)}">
<link rel="canonical" href="${canonical}">
<link rel="alternate" hreflang="en" href="https://snag.mollamusic.co/install/">
<link rel="alternate" hreflang="ar" href="https://snag.mollamusic.co/ar/install/">
<link rel="icon" href="/favicon.png">
<meta property="og:title" content="${esc(title)} — Snag">
<meta property="og:image" content="https://snag.mollamusic.co/img/og.png">
<meta name="theme-color" content="#3F57F7">
<link rel="preload" href="/fonts/dm-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
${font}
<link rel="stylesheet" href="/style.css">
</head>
<body class="page-install${lang === 'ar' ? ' rtl' : ''}">

<header class="top">
  <a class="brand" href="${t.home}"><img src="/img/icon.png" width="28" height="28" alt="">Snag</a>
  <nav>
    ${t.nav.map(([l, h]) => `<a href="${h}"${h === canonical.replace('https://snag.mollamusic.co', '') ? ' aria-current="page"' : ''}>${esc(l)}</a>`).join('\n    ')}
    <a href="${t.otherLang[1]}" lang="${lang === 'en' ? 'ar' : 'en'}" class="lang">${t.otherLang[0]}</a>
  </nav>
</header>

<main>
  <section class="install-head">
    <h1>${esc(title)}</h1>
    <div class="install-intro">${introHtml}</div>
  </section>

  <section class="b-switch">
    <p class="b-label" id="b-label">${esc(t.pick)}</p>
    <div class="b-tabs" role="tablist" aria-labelledby="b-label">${tabs}</div>
    <div class="b-panels">
${panels}
    </div>
  </section>

  <div class="guide-rest">
${restHtml}
  </div>
</main>

<footer class="foot">
  <p>${esc(t.builtBy)} <a href="https://www.mollamusic.co">Molla Music Group</a></p>
  <p class="links"><a href="${REPO}/releases">${esc(t.releases)}</a><a href="${REPO}/blob/main/CHANGELOG.md">${esc(t.whatsNew)}</a><a href="${REPO}/issues">${esc(t.problem)}</a></p>
</footer>

<script src="/site.js" defer></script>
</body>
</html>
`;
}

for (const lang of ['en', 'ar']) {
  const dir = join(ROOT, 'site', lang === 'en' ? 'install' : 'ar/install');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), render(lang));
  console.log(`✓ ${lang} → site/${lang === 'en' ? '' : 'ar/'}install/index.html`);
}
const imgDir = join(ROOT, 'site/install/img');
mkdirSync(imgDir, { recursive: true });
for (const f of readdirSync(join(ROOT, 'docs/install')).filter(f => f.endsWith('.gif'))) copyFileSync(join(ROOT, 'docs/install', f), join(imgDir, f));
console.log(`✓ animations → site/install/img/ (v${VERSION})`);
