# Website (snag.mollamusic.co)

Static site in `site/`, served by a Cloudflare Worker. No framework and no third-party requests.

**One page per route, both languages in it.** Every page is generated with English rendered into `#app` and Arabic in `<template id="locale-ar">`. The flag button swaps them in place, so the address never changes. `boot.js` runs in `<head>` before the first paint and picks the language: the visitor's saved choice, else a one-off `?lang=ar|en` (used by old `/ar/…` links through `_redirects`, then removed from the address bar), else the browser's language. Without JavaScript the English page works as it is.

| Path | What |
|---|---|
| `web/home.en.html`, `web/home.ar.html`, `web/404.en.html`, `web/404.ar.html` | hand-written page bodies (only what goes in `<main>`; `<!-- title: -->` and `<!-- description: -->` on top). `{{dl:chrome}}`, `{{file:chrome}}`, `{{version}}` become the release's direct download URL, file name and version |
| `site/index.html`, `site/404.html` | **generated** from those |
| `site/install/` | **generated** from `docs/INSTALLATION.md` + `docs/INSTALLATION.ar.md` (plus a card per release file) |
| `site/changelog/` | **generated** from `CHANGELOG.md` + `docs/CHANGELOG.ar.md` |
| `site/boot.js` | language pick, before paint |
| `site/site.js` | language swap, loading screen (once per visit), page/language transitions, scroll reveals, phone menu, install-page browser tabs, main download button per browser |
| `site/style.css` | everything visual, including the custom scrollbar and responsive rules |
| `site/_redirects` | old `/ar/…` addresses → the same page in Arabic |
| `site/img/flags/` | US flag → English, Egypt flag → Arabic. Unmodified SVGs from the [flag-icons](https://github.com/lipis/flag-icons) package v7.8.0 (MIT, `LICENSE.flag-icons.txt`); to update, take `flags/4x3/us.svg` and `eg.svg` from a newer release |
| `site/img/og.png` | the share image for link previews (`scripts/site-media/og.html`, see that folder's README) |
| `site/install/img/` | copies of `docs/install/*.gif`, made by the same script |
| `site/img/demo.mp4`, `demo.webm`, `demo-poster.png` | the home page recording of Snag in use (`scripts/site-media/record_demo.py`) |
| `site/img/panel-*.png` | real panel screenshots on demo pages (`scripts/site-media/cap_site.py`) |
| `site/fonts/` | DM Sans and IBM Plex Sans Arabic (both OFL) |

Run `node scripts/build-site.mjs` (also part of `npm run build`) after editing any of those files and commit the output.

**Download links** go straight to the files: `https://github.com/MollaMusicGroup/snag/releases/download/v<version>/snag-<browser>-<version>.zip`, with the version read from `src/manifest.json` at build time. Every version bump publishes its release from the same push that redeploys the site, so the links match the newest release. Firefox gets the zip until Mozilla signing is set up; then set `FIREFOX_XPI = true` in `build-site.mjs` so it gets the signed `.xpi`.

**Motion.** One loading screen per visit (session), then the hero rises in. Pages cross-fade with cross-document view transitions (Chrome, Edge, Safari 18.2+) or a short fade elsewhere; the language switch cross-fades in place. Content below the fold rises in once as it scrolls into view. All of it is off for visitors with reduced motion turned on.

`scripts/build-site.mjs` uses the vendored `scripts/vendor/marked.esm.js` (MIT) to render the Markdown. Browser sections (`## Chrome…`, `## Microsoft Edge`, `## Opera`, `## Opera GX`, `## Firefox`) become the switcher's panels; `## Before you start` folds into the Chromium panels; every other `##` section follows in order. Keep those headings when editing the guides.

## Deploy on Cloudflare

The site is a Cloudflare Worker with static assets, connected to this repository in the dashboard (Workers & Pages → snag → Settings → Build). `wrangler.jsonc` points the Worker at `site/`; `_headers` and `404.html` are honoured.

| Setting | Value |
|---|---|
| Production branch | `main` |
| Deploy command | `npx wrangler deploy` |
| Root directory | `/` |
| Build command | `node scripts/build-site.mjs` is enough (`npm run build` also works) |
| Build watch paths, include | `site/*`, `web/*`, `docs/*`, `CHANGELOG.md`, `src/manifest.json`, `wrangler.jsonc` |

The Worker's name in the dashboard must match `"name"` in `wrangler.jsonc` (`snag`).

Local preview: `npx wrangler dev`.

## Custom domain

Worker → Settings → Domains & Routes → Add → Custom domain → `snag.mollamusic.co`.

`mollamusic.co` must be a zone on the same Cloudflare account; Cloudflare creates the DNS record and certificate itself.

## What the page depends on

- **The repository must be public** for the release downloads and for Snag's update checks.
- `_headers` sets a strict Content Security Policy: no inline scripts or styles, no outside connections. Keep new code in `boot.js` / `site.js` / `style.css`.
- Screenshots in `site/img/` are real Snag panels on demo pages (titles and cover art made up). Recapture them after UI changes so the site matches the extension.
