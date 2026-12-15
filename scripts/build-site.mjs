#!/usr/bin/env node
/*! Snag — Media Downloader · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */
// Generates the website's pages from the Markdown in this repository, so the Markdown stays the one source:
//   docs/INSTALLATION.md     → site/install/index.html        CHANGELOG.md         → site/changelog/index.html
//   docs/INSTALLATION.ar.md  → site/ar/install/index.html     docs/CHANGELOG.ar.md → site/ar/changelog/index.html
//   docs/install/*.gif       → site/install/img/
// The home pages (site/index.html, site/ar/index.html) are written by hand; keep their header and footer in step with header()/footer().
// Run `node scripts/build-site.mjs` after editing any of those files and commit the result (also runs in `npm run build`).
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from './vendor/marked.esm.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'https://github.com/MollaMusicGroup/snag';
const SITE = 'https://snag.mollamusic.co';

const BROWSERS = [   // key, matcher on the section heading, label on the switcher, download file
  ['chrome', /^Chrome/, 'Chrome', 'chrome'],
  ['edge', /Edge/, 'Edge', 'edge'],
  ['opera', /^Opera$/, 'Opera', 'chrome'],
  ['opera-gx', /^Opera GX/, 'Opera GX', 'chrome'],
  ['firefox', /^Firefox/, 'Firefox', 'firefox'],
];

const T = {
  en: {
    dir: 'ltr', home: '/', prefix: '',
    nav: [['How it works', '/#how'], ['Install', '/install/'], ['What’s new', '/changelog/'], ['GitHub', REPO]],
    flag: ['eg', 'العربية', 'ar'],
    menu: 'Menu',
    builtBy: 'Built by', releases: 'Releases', whatsNew: 'What’s new', problem: 'Report a problem',
    installTitle: 'Install Snag', installDesc: 'How to install Snag in Chrome, Edge, Opera, Opera GX and Firefox, step by step.',
    pick: 'Your browser', download: b => `Download for ${b}`,
    clTitle: 'What’s new', clDesc: 'Every Snag version and what changed in it.',
    clIntro: 'Every version of Snag and what changed in it. New versions also appear on the GitHub releases page with their files.',
    latest: 'Latest', getLatest: 'Download the latest version',
  },
  ar: {
    dir: 'rtl', home: '/ar/', prefix: '/ar',
    nav: [['كيف يعمل', '/ar/#how'], ['التثبيت', '/ar/install/'], ['الجديد', '/ar/changelog/'], ['GitHub', REPO]],
    flag: ['us', 'English', 'en'],
    menu: 'القائمة',
    builtBy: 'من تطوير', releases: 'الإصدارات', whatsNew: 'الجديد', problem: 'الإبلاغ عن مشكلة',
    installTitle: 'تثبيت Snag', installDesc: 'خطوات تثبيت Snag في Chrome و Edge و Opera و Opera GX و Firefox.',
    pick: 'متصفحك', download: b => `تنزيل لـ ${b}`,
    clTitle: 'الجديد في Snag', clDesc: 'كل إصدارات Snag وما تغيّر في كل منها.',
    clIntro: 'كل إصدار من Snag وما تغيّر فيه. تظهر الإصدارات الجديدة أيضًا في صفحة الإصدارات على GitHub مع ملفاتها.',
    latest: 'الأحدث', getLatest: 'تنزيل أحدث إصدار',
  },
};

// GitHub-style heading ids so the Markdown's own #links keep working
const slug = s => s.toLowerCase().trim().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** the same page in the other language: /x/ ↔ /ar/x/ */
const otherPath = (lang, path) => (lang === 'en' ? '/ar' + path : path.replace(/^\/ar/, '') || '/');

function rewriteHref(href) {
  if (/^(https?:|mailto:|#)/.test(href)) return href;
  if (href.startsWith('../../../releases')) return REPO + href.slice('../../..'.length);
  if (href === 'INSTALLATION.ar.md') return '/ar/install/';
  if (href === 'INSTALLATION.md') return '/install/';
  if (href === '../CHANGELOG.md' || href === 'CHANGELOG.md') return '/changelog/';
  if (href === 'CHANGELOG.ar.md') return '/ar/changelog/';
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

export function head(lang, { title, desc, path }) {
  const url = p => SITE + p;
  const en = lang === 'en' ? path : otherPath(lang, path), ar = lang === 'ar' ? path : otherPath(lang, path);
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url(path)}">
<link rel="alternate" hreflang="en" href="${url(en)}">
<link rel="alternate" hreflang="ar" href="${url(ar)}">
<link rel="icon" href="/favicon.png">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${SITE}/img/og.png">
<meta property="og:url" content="${url(path)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#3F57F7">
<link rel="preload" href="/fonts/dm-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
${lang === 'ar' ? '<link rel="preload" href="/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2" as="font" type="font/woff2" crossorigin>\n' : ''}<link rel="stylesheet" href="/style.css">`;
}

export function header(lang, path) {
  const t = T[lang];
  const [flag, name, code] = t.flag;
  const links = t.nav.map(([l, h]) => `<a href="${h}"${h === path ? ' aria-current="page"' : ''}${/^https?:/.test(h) ? ' rel="noopener"' : ''}>${esc(l)}</a>`);
  return `<header class="top">
  <a class="brand" href="${t.home}"><img src="/img/icon.png" width="28" height="28" alt="">Snag</a>
  <nav id="site-nav" aria-label="${esc(t.menu)}">
    ${links.join('\n    ')}
  </nav>
  <a class="lang" href="${otherPath(lang, path)}" hreflang="${code}" lang="${code}" title="${name}" aria-label="${name}"><img src="/img/flags/${flag}.svg" width="24" height="18" alt=""></a>
  <button class="menu-btn" type="button" aria-controls="site-nav" aria-expanded="false" aria-label="${esc(t.menu)}"><span></span><span></span></button>
</header>`;
}

export function footer(lang) {
  const t = T[lang];
  return `<footer class="foot">
  <p>${esc(t.builtBy)} <a href="https://www.mollamusic.co">Molla Music Group</a></p>
  <p class="links"><a href="${REPO}/releases" rel="noopener">${esc(t.releases)}</a><a href="${t.prefix}/changelog/">${esc(t.whatsNew)}</a><a href="${REPO}/issues" rel="noopener">${esc(t.problem)}</a></p>
</footer>`;
}

const page = (lang, { title, desc, path, bodyClass, source, main }) => `<!doctype html>
<!-- Generated by scripts/build-site.mjs from ${source}. Edit that file, then run: node scripts/build-site.mjs -->
<html lang="${lang}" dir="${T[lang].dir}">
<head>
${head(lang, { title, desc, path })}
</head>
<body class="${bodyClass}${lang === 'ar' ? ' rtl' : ''}">

${header(lang, path)}

<main>
${main}
</main>

${footer(lang)}

<script src="/site.js" defer></script>
</body>
</html>
`;

// ───────────────────────── install pages ─────────────────────────
function installPage(lang) {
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
  // the intro's language link and browser table are replaced by the page's own switcher
  const introHtml = marked.parser(intro.filter(tok => tok.type !== 'table' && !(tok.type === 'paragraph' && /^\[(العربية|English)\]/.test(tok.raw))));
  const html = toks => marked.parser(toks);
  const browser = sec => BROWSERS.find(([, re]) => re.test(sec.heading));
  const before = sections.find(s => /Chromium/.test(s.heading));
  const browserSecs = sections.filter(browser);
  const rest = sections.filter(s => s !== before && !browser(s));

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
        <p class="b-get"><a class="button" data-asset="${asset}" href="${REPO}/releases/latest">${esc(t.download(label))}</a></p>
        ${key !== 'firefox' && before ? `<details class="b-before"><summary>${esc(before.heading)}</summary>${html(before.tokens.slice(1))}</details>` : ''}
      </div>
    </section>`;
  }).join('\n');

  return page(lang, {
    title: `${title} — Snag`, desc: t.installDesc, path: `${t.prefix}/install/`, bodyClass: 'page-install', source,
    main: `  <section class="install-head">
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
${rest.map(s => `<section class="g-section">${html(s.tokens)}</section>`).join('\n')}
  </div>`,
  });
}

// ───────────────────────── changelog pages ─────────────────────────
function changelogPage(lang) {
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
  return page(lang, {
    title: `${t.clTitle} — Snag`, desc: t.clDesc, path: `${t.prefix}/changelog/`, bodyClass: 'page-changelog', source,
    main: `  <section class="install-head">
    <h1>${esc(t.clTitle)}</h1>
    <div class="install-intro"><p>${esc(t.clIntro)}</p>
      <p><a class="button" data-asset="auto" href="${REPO}/releases/latest">${esc(t.getLatest)}</a></p></div>
  </section>
  <section class="cl-list">
${items}
  </section>`,
  });
}

// ───────────────────────── write ─────────────────────────
const out = (rel, html) => { const f = join(ROOT, 'site', rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, html); console.log(`✓ site/${rel}`); };
for (const lang of ['en', 'ar']) {
  const p = lang === 'ar' ? 'ar/' : '';
  out(`${p}install/index.html`, installPage(lang));
  out(`${p}changelog/index.html`, changelogPage(lang));
}
// hand-written pages: refresh the shared header and footer between their marker comments
for (const [rel, lang, path] of [['index.html', 'en', '/'], ['ar/index.html', 'ar', '/ar/'], ['404.html', 'en', '/']]) {
  const f = join(ROOT, 'site', rel);
  let html = readFileSync(f, 'utf8');
  html = html.replace(/<!-- header -->[\s\S]*?<!-- \/header -->/, `<!-- header -->\n${header(lang, path)}\n<!-- /header -->`)
             .replace(/<!-- footer -->[\s\S]*?<!-- \/footer -->/, `<!-- footer -->\n${footer(lang)}\n<!-- /footer -->`);
  writeFileSync(f, html);
  console.log(`✓ site/${rel} (header, footer)`);
}
const imgDir = join(ROOT, 'site/install/img');
mkdirSync(imgDir, { recursive: true });
for (const f of readdirSync(join(ROOT, 'docs/install')).filter(f => f.endsWith('.gif'))) copyFileSync(join(ROOT, 'docs/install', f), join(imgDir, f));
console.log('✓ site/install/img/ (animations)');
