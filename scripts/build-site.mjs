#!/usr/bin/env node
/*! Snag — Media Downloader · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */
// Generates every page of the website. Each page carries English and Arabic: English is rendered into the page,
// Arabic sits in a <template>, and site.js swaps between them in place (no /ar/ URLs; the choice is remembered).
//   web/home.{en,ar}.html, web/404.{en,ar}.html  → site/index.html, site/404.html   (hand-written page bodies)
//   docs/INSTALLATION.md + .ar.md                 → site/install/index.html
//   CHANGELOG.md + docs/CHANGELOG.ar.md           → site/changelog/index.html
//   docs/RESPONSIBLE_USE.md + .ar.md              → site/use/index.html
//   docs/install/*.gif                            → site/install/img/
// Download links point straight at the files of the release for src/manifest.json's version.
// Run `node scripts/build-site.mjs` after editing any of those files and commit the result (also runs in `npm run build`).
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from './vendor/marked.esm.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'https://github.com/MollaMusicGroup/snag';
const SITE = 'https://snag.mollamusic.co';
const VERSION = JSON.parse(readFileSync(join(ROOT, 'src/manifest.json'), 'utf8')).version;
// Firefox installs only Mozilla-signed .xpi files; the release has one once the AMO signing secrets are set.
// Until then the Firefox links get the zip (load it from about:debugging). Set to true after the first signed release.
const FIREFOX_XPI = false;
const FILES = {
  chrome: `snag-chrome-${VERSION}.zip`,
  edge: `snag-edge-${VERSION}.zip`,
  firefox: `snag-firefox-${VERSION}.${FIREFOX_XPI ? 'xpi' : 'zip'}`,
};
const dl = kind => `${REPO}/releases/download/v${VERSION}/${FILES[kind]}`;
const fill = html => html.replace(/\{\{dl:(\w+)\}\}/g, (_, k) => dl(k)).replace(/\{\{file:(\w+)\}\}/g, (_, k) => FILES[k]).replace(/\{\{version\}\}/g, VERSION);

const BROWSERS = [   // key, matcher on the section heading, label on the switcher, download file
  ['chrome', /^Chrome/, 'Chrome', 'chrome'],
  ['edge', /Edge/, 'Edge', 'edge'],
  ['opera', /^Opera$/, 'Opera', 'chrome'],
  ['opera-gx', /^Opera GX/, 'Opera GX', 'chrome'],
  ['firefox', /^Firefox/, 'Firefox', 'firefox'],
];

const T = {
  en: {
    dir: 'ltr',
    nav: [['How it works', '/#how'], ['Install', '/install/'], ['What’s new', '/changelog/'], ['GitHub', REPO]],
    flag: ['eg', 'العربية', 'ar'],
    menu: 'Menu', loading: 'Loading Snag',
    builtBy: 'Built by', releases: 'Releases', whatsNew: 'What’s new', problem: 'Report a problem',
    installTitle: 'Install Snag', installDesc: 'How to install Snag in Chrome, Edge, Opera, Opera GX and Firefox, step by step.',
    pick: 'Your browser', download: b => `Download for ${b}`,
    files: v => `Snag ${v} files`, forBrowsers: { chrome: 'Chrome, Brave, Vivaldi, Arc, Opera, Opera GX', edge: 'Microsoft Edge', firefox: 'Firefox 140 or later' },
    clTitle: 'What’s new', clDesc: 'Every Snag version and what changed in it.',
    clIntro: 'Every version of Snag and what changed in it. New versions also appear on the GitHub releases page with their files.',
    latest: 'Latest', getLatest: 'Download the latest version',
    use: 'Responsible use', useDesc: 'What Snag is for, and what it isn’t.',
    useNote: 'Snag is for media you have the right to keep. Don’t use it to copy or share copyrighted work without permission.',
  },
  ar: {
    dir: 'rtl',
    nav: [['كيف يعمل', '/#how'], ['التثبيت', '/install/'], ['الجديد', '/changelog/'], ['GitHub', REPO]],
    flag: ['us', 'English', 'en'],
    menu: 'القائمة', loading: 'جارٍ تحميل Snag',
    builtBy: 'من تطوير', releases: 'الإصدارات', whatsNew: 'الجديد', problem: 'الإبلاغ عن مشكلة',
    installTitle: 'تثبيت Snag', installDesc: 'خطوات تثبيت Snag في Chrome و Edge و Opera و Opera GX و Firefox.',
    pick: 'متصفحك', download: b => `تنزيل لـ ${b}`,
    files: v => `ملفات Snag ${v}`, forBrowsers: { chrome: 'Chrome و Brave و Vivaldi و Arc و Opera و Opera GX', edge: 'Microsoft Edge', firefox: 'Firefox 140 أو أحدث' },
    clTitle: 'الجديد في Snag', clDesc: 'كل إصدارات Snag وما تغيّر في كل منها.',
    clIntro: 'كل إصدار من Snag وما تغيّر فيه. تظهر الإصدارات الجديدة أيضًا في صفحة الإصدارات على GitHub مع ملفاتها.',
    latest: 'الأحدث', getLatest: 'تنزيل أحدث إصدار',
    use: 'الاستخدام المسؤول', useDesc: 'لماذا صُمم Snag، وما لا يجوز استخدامه فيه.',
    useNote: 'Snag لحفظ الوسائط التي يحق لك الاحتفاظ بها. لا تستخدمه لنسخ أو مشاركة أعمال محمية بحقوق النشر دون إذن.',
  },
};

// GitHub-style heading ids so the Markdown's own #links keep working
const slug = s => s.toLowerCase().trim().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ?lang= is read once by boot.js, remembered, and removed from the address bar
function rewriteHref(href) {
  if (/^(https?:|mailto:|#)/.test(href)) return href;
  if (href.startsWith('../../../releases')) return REPO + href.slice('../../..'.length);
  if (href === 'INSTALLATION.ar.md') return '/install/?lang=ar';
  if (href === 'INSTALLATION.md') return '/install/?lang=en';
  if (href === '../CHANGELOG.md' || href === 'CHANGELOG.md') return '/changelog/?lang=en';
  if (href === 'CHANGELOG.ar.md') return '/changelog/?lang=ar';
  if (/(^|\/)RESPONSIBLE_USE\.md$/.test(href)) return '/use/?lang=en';
  if (/(^|\/)RESPONSIBLE_USE\.ar\.md$/.test(href)) return '/use/?lang=ar';
  if (href === '../LICENSE') return `${REPO}/blob/main/LICENSE`;
  if (href.startsWith('install/')) return '/install/img/' + href.slice('install/'.length);
  if (/\.md(#.*)?$/.test(href)) return `${REPO}/blob/main/docs/${href}`;
  return href;
}

function markdown(lang, { escapeHtml = false } = {}) {
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth }) { const text = this.parser.parseInline(tokens); return `<h${depth} id="${slug(text)}">${text}</h${depth}>\n`; },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens); const h = rewriteHref(href);
        const ext = /^https?:/.test(h) && !h.startsWith(SITE);
        const ar = lang === 'en' && /[؀-ۿ]/.test(text) ? ' lang="ar" dir="rtl"' : '';
        return `<a href="${esc(h)}"${title ? ` title="${esc(title)}"` : ''}${ext ? ' rel="noopener"' : ''}${ar}>${text}</a>`;
      },
      image({ href, text }) {
        return `<img src="${esc(rewriteHref(href))}" alt="${esc(text)}" width="880" height="622" loading="lazy" decoding="async">`;
      },
      ...(escapeHtml ? { html({ text }) { return esc(text); } } : {}),
    },
  });
  return marked;
}
const readMd = rel => readFileSync(join(ROOT, rel), 'utf8').replace(/^<div dir="rtl">\s*|\s*<\/div>\s*$/g, '');

function header(lang, path) {
  const t = T[lang];
  const [flag, name, code] = t.flag;
  const links = t.nav.map(([l, h]) => `<a href="${h}"${h === path ? ' aria-current="page"' : ''}${/^https?:/.test(h) ? ' rel="noopener"' : ''}>${esc(l)}</a>`);
  return `<header class="top">
  <a class="brand" href="/"><img src="/img/icon.png" width="28" height="28" alt="">Snag</a>
  <nav id="site-nav" aria-label="${esc(t.menu)}">
    ${links.join('\n    ')}
  </nav>
  <button class="lang" type="button" data-switch="${code}" lang="${code}" title="${name}" aria-label="${name}"><img src="/img/flags/${flag}.svg" width="24" height="18" alt=""></button>
  <button class="menu-btn" type="button" aria-controls="site-nav" aria-expanded="false" aria-label="${esc(t.menu)}"><span></span><span></span></button>
</header>`;
}

function footer(lang) {
  const t = T[lang];
  return `<footer class="foot">
  <p>${esc(t.builtBy)} <a href="https://www.mollamusic.co">Molla Music Group</a></p>
  <p class="links"><a href="${REPO}/releases" rel="noopener">${esc(t.releases)}</a><a href="/changelog/">${esc(t.whatsNew)}</a><a href="/use/">${esc(t.use)}</a><a href="${REPO}/issues" rel="noopener">${esc(t.problem)}</a></p>
  <p class="use-note">${esc(t.useNote)} <a href="/use/">${esc(t.use)}</a></p>
</footer>`;
}

const body = (lang, path, main) => `${header(lang, path)}
<main>
${fill(main)}
</main>
${footer(lang)}`;

/** one page, both languages. pages = { en: {title, desc, main}, ar: {...} } */
function page(path, bodyClass, sources, pages) {
  const en = pages.en, ar = pages.ar;
  return `<!doctype html>
<!-- Generated by scripts/build-site.mjs from ${sources}. Edit those, then run: node scripts/build-site.mjs -->
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(en.title)}</title>
<meta name="description" content="${esc(en.desc)}">
<link rel="canonical" href="${SITE}${path}">
<link rel="icon" href="/favicon.png">
<meta property="og:title" content="${esc(en.title)}">
<meta property="og:description" content="${esc(en.desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Snag">
<meta property="og:image" content="${SITE}/img/og.png?v=${VERSION}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Snag: save what’s playing. The Snag panel listing a stream and a video file found on a page.">
<meta name="twitter:image" content="${SITE}/img/og.png?v=${VERSION}">
<meta name="twitter:title" content="${esc(en.title)}">
<meta name="twitter:description" content="${esc(en.desc)}">
<meta property="og:url" content="${SITE}${path}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#3F57F7">
<meta name="snag-release" content="${VERSION}" data-chrome="${esc(dl('chrome'))}" data-edge="${esc(dl('edge'))}" data-firefox="${esc(dl('firefox'))}">
<link rel="preload" href="/fonts/dm-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<script src="/boot.js"></script>
</head>
<body class="${bodyClass}">
<div class="loader" role="status" aria-live="polite"><div class="loader-mark"><img src="/img/icon.png" width="56" height="56" alt=""><span class="loader-bar"></span><span class="sr">${esc(T.en.loading)}</span></div></div>
<div id="app" data-locale="en">
${body('en', path, en.main)}
</div>
<template id="locale-ar" data-title="${esc(ar.title)}" data-desc="${esc(ar.desc)}">
${body('ar', path, ar.main)}
</template>
<script src="/site.js" defer></script>
</body>
</html>
`;
}

// ───────────────────────── install page ─────────────────────────
function installMain(lang) {
  const t = T[lang];
  const source = lang === 'en' ? 'docs/INSTALLATION.md' : 'docs/INSTALLATION.ar.md';
  const marked = markdown(lang);
  const tokens = marked.lexer(readMd(source));
  const intro = [], sections = [];
  let title = t.installTitle;
  for (const tok of tokens) {
    if (tok.type === 'heading' && tok.depth === 1) { title = tok.text; continue; }
    if (tok.type === 'heading' && tok.depth === 2) { sections.push({ heading: tok.text, tokens: [tok] }); continue; }
    (sections.length ? sections.at(-1).tokens : intro).push(tok);
  }
  // the intro's language link and browser table are replaced by the page's own file list and switcher
  const introHtml = marked.parser(intro.filter(tok => tok.type !== 'table' && !(tok.type === 'paragraph' && /^\[(العربية|English)\]/.test(tok.raw))));
  const html = toks => marked.parser(toks);
  const browser = sec => BROWSERS.find(([, re]) => re.test(sec.heading));
  const before = sections.find(s => /Chromium/.test(s.heading));
  const browserSecs = sections.filter(browser);
  const rest = sections.filter(s => s !== before && !browser(s));

  const files = ['chrome', 'edge', 'firefox'].map(k => `<li><a class="file" data-asset="${k}" href="{{dl:${k}}}" download><span class="file-name">{{file:${k}}}</span><span class="file-for">${esc(t.forBrowsers[k])}</span></a></li>`).join('');
  const tabs = browserSecs.map(sec => { const [key, , label] = browser(sec); return `<button type="button" role="tab" data-browser="${key}" aria-controls="b-${key}">${esc(label)}</button>`; }).join('');
  const panels = browserSecs.map(sec => {
    const [key, , label, asset] = browser(sec);
    let h = html(sec.tokens);
    const img = (h.match(/<p>(<img [^>]+>)<\/p>/) || [])[1] || '';   // the animation sits beside the steps
    h = h.replace(/<p><img [^>]+><\/p>\n?/, '');
    return `<section class="b-panel" id="b-${key}" data-browser="${key}" role="tabpanel">
      <div class="b-media">${img}</div>
      <div class="b-text">
        ${h}
        <p class="b-get"><a class="button" data-asset="${asset}" href="{{dl:${asset}}}" download>${esc(t.download(label))}</a> <span class="b-file">{{file:${asset}}}</span></p>
        ${key !== 'firefox' && before ? `<details class="b-before"><summary>${esc(before.heading)}</summary>${html(before.tokens.slice(1))}</details>` : ''}
      </div>
    </section>`;
  }).join('\n');

  return { title: `${title} — Snag`, desc: t.installDesc, main: `  <section class="install-head">
    <h1>${esc(title)}</h1>
    <div class="install-intro">${introHtml}</div>
    <div class="files">
      <p class="b-label">${esc(t.files(VERSION))}</p>
      <ul class="file-list">${files}</ul>
    </div>
  </section>

  <section class="b-switch">
    <p class="b-label" id="b-label-${lang}">${esc(t.pick)}</p>
    <div class="b-tabs" role="tablist" aria-labelledby="b-label-${lang}">${tabs}</div>
    <div class="b-panels">
${panels}
    </div>
  </section>

  <div class="guide-rest">
${rest.map(s => `<section class="g-section">${html(s.tokens)}</section>`).join('\n')}
  </div>` };
}

// ───────────────────────── changelog page ─────────────────────────
function changelogMain(lang) {
  const t = T[lang];
  const source = lang === 'en' ? 'CHANGELOG.md' : 'docs/CHANGELOG.ar.md';
  const marked = markdown(lang, { escapeHtml: true });
  const tokens = marked.lexer(readMd(source));
  const versions = [];
  for (const tok of tokens) {
    if (tok.type === 'heading' && tok.depth === 2) {
      const m = tok.text.match(/^\[?(\d+\.\d+\.\d+)\]?\s*(?:[—–-]\s*(.*))?$/) || [];
      const rest = (m[2] || '').trim();
      const date = (rest.match(/\d{4}-\d{2}-\d{2}/) || [])[0] || '';
      const name = rest.replace(date, '').replace(/^[—–\s-]+|[—–\s-]+$/g, '').replace(/^\(|\)$/g, '');
      versions.push({ version: m[1] || tok.text, date, name, tokens: [] });
    } else if (versions.length) versions.at(-1).tokens.push(tok);
  }
  const fmtDate = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const items = versions.map((v, i) => `    <article class="cl-item" id="v${v.version.replace(/\./g, '-')}">
      <header class="cl-meta">
        <h2><a href="#v${v.version.replace(/\./g, '-')}">${esc(v.version)}</a></h2>
        ${i === 0 ? `<span class="cl-latest">${esc(t.latest)}</span>` : ''}
        ${v.date ? `<time datetime="${v.date}">${esc(fmtDate(v.date))}</time>` : ''}
        ${v.name ? `<p class="cl-name">${esc(v.name)}</p>` : ''}
      </header>
      <div class="cl-body">${marked.parser(v.tokens)}</div>
    </article>`).join('\n');
  return { title: `${t.clTitle} — Snag`, desc: t.clDesc, main: `  <section class="install-head">
    <h1>${esc(t.clTitle)}</h1>
    <div class="install-intro"><p>${esc(t.clIntro)}</p>
      <p><a class="button" data-asset="auto" href="{{dl:chrome}}" download>${esc(t.getLatest)}</a></p></div>
  </section>
  <section class="cl-list">
${items}
  </section>` };
}

// ───────────────────────── responsible use ─────────────────────────
function useMain(lang) {
  const t = T[lang];
  const marked = markdown(lang, { escapeHtml: true });
  const tokens = marked.lexer(readMd(lang === 'en' ? 'docs/RESPONSIBLE_USE.md' : 'docs/RESPONSIBLE_USE.ar.md'));
  const h1 = tokens.find(tok => tok.type === 'heading' && tok.depth === 1);
  return { title: `${t.use} — Snag`, desc: t.useDesc, main: `  <section class="install-head">
    <h1>${esc(h1 ? h1.text : t.use)}</h1>
  </section>
  <section class="prose">
${marked.parser(tokens.filter(tok => tok !== h1))}
  </section>` };
}

// ───────────────────────── hand-written page bodies ─────────────────────────
function fragment(rel) {
  const src = readFileSync(join(ROOT, rel), 'utf8');
  const meta = k => (src.match(new RegExp(`<!-- ${k}: (.*?) -->`)) || [])[1] || '';
  return { title: meta('title'), desc: meta('description'), main: src.replace(/<!-- (title|description): .*? -->\n/g, '').trimEnd() };
}

// ───────────────────────── write ─────────────────────────
const out = (rel, html) => { const f = join(ROOT, 'site', rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, html); console.log(`✓ site/${rel}`); };
out('index.html', page('/', 'page-home', 'web/home.en.html + web/home.ar.html', { en: fragment('web/home.en.html'), ar: fragment('web/home.ar.html') }));
out('404.html', page('/404', 'page-404', 'web/404.en.html + web/404.ar.html', { en: fragment('web/404.en.html'), ar: fragment('web/404.ar.html') }));
out('install/index.html', page('/install/', 'page-install', 'docs/INSTALLATION.md + docs/INSTALLATION.ar.md', { en: installMain('en'), ar: installMain('ar') }));
out('changelog/index.html', page('/changelog/', 'page-changelog', 'CHANGELOG.md + docs/CHANGELOG.ar.md', { en: changelogMain('en'), ar: changelogMain('ar') }));
out('use/index.html', page('/use/', 'page-use', 'docs/RESPONSIBLE_USE.md + docs/RESPONSIBLE_USE.ar.md', { en: useMain('en'), ar: useMain('ar') }));
const imgDir = join(ROOT, 'site/install/img');
mkdirSync(imgDir, { recursive: true });
for (const f of readdirSync(join(ROOT, 'docs/install')).filter(f => f.endsWith('.gif'))) copyFileSync(join(ROOT, 'docs/install', f), join(imgDir, f));
console.log('✓ site/install/img/ (animations)');
