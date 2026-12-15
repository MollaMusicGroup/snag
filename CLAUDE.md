# CLAUDE.md — Snag

Snag is a MV3 browser extension by Molla Music Group (MMG) that detects and downloads media on any page: plain files, HLS/DASH streams up to 4K, YouTube (videos, playlists, channels), with in-browser FFmpeg for merging, clipping and audio conversion. One codebase builds packages for Chrome, the Chrome Web Store, Opera/Opera GX and Firefox.

Read `docs/ARCHITECTURE.md` before changing background/offscreen/YouTube code, and `docs/BROWSERS.md` before using any browser API.

## Commands

| Task | Command |
|---|---|
| Syntax-check first-party JS | `node scripts/check.mjs` |
| Build all targets → `dist/<target>/` + `dist/snag-<target>-<version>.zip` | `node scripts/build.mjs` |
| Build some targets | `node scripts/build.mjs chrome firefox` |
| Lint Firefox package (AMO validator) | `npx -y web-ext@10 lint --source-dir dist/firefox` |
| Chromium smoke test (needs `pip install playwright` + Google Chrome) | `python3 tests/smoke_chromium.py dist/chrome` |
| Firefox smoke test (needs `pip install selenium`, Firefox 140+, geckodriver) | `python3 tests/smoke_firefox.py dist/snag-firefox-<v>.zip` |
| Release notes for a version | `node scripts/release-notes.mjs 1.9.0` |
| Regenerate the website's install pages | `node scripts/build-site.mjs` |
| Dev install | chrome://extensions → Developer mode → Load unpacked → `src/` |

No npm dependencies and no system tools: Node ≥ 20 (zips are written with the vendored fflate); Python 3 for tests.

## Layout

```
src/                 the extension (loads unpacked as-is = "dev" build)
  manifest.json      Chromium MV3 manifest; build.mjs derives the others from it
  build-info.js      BUILD flags; rewritten per target by build.mjs — never branch on browser sniffing when a flag fits
  background.js      service worker: detection, YouTube, queue/jobs, DNR rules, downloads, updater checks
  offscreen.js/.html DOM context: HLS/DASH fetch + fMP4 mux, FFmpeg (ff.js), audio analysis, YouTube solver iframe
  shared.js          settings (DEFAULT_SETTINGS, effectiveSettings), templates, host matching, site rules
  hls.js mpd.js fmp4mux.js ff.js analyze.js fsdir.js update.js
  content/           yt_main.js (MAIN world, YouTube innertube) + yt_bridge.js; sniff_main.js (MAIN, manifest sniffer) + sniff_bridge.js
  sandbox/           yt-dlp EJS challenge solver page (eval allowed; Chromium only)
  ui/                panel.html/css/js (popup, side panel, tab), preview.js, update.html/js/css, fonts/
  lib/               third-party, vendored, never edit: ffmpeg, ffmpeg-core, mux.min.js, ejs, fflate.js
scripts/             build.mjs, build-site.mjs (install pages from the guides; vendor/marked), check.mjs, release-notes.mjs, latest-json.mjs, install-gifs/ (install GIFs, English + Arabic), site-media/ (website screenshots + demo recording)
tests/               smoke_chromium.py, smoke_firefox.py, fixtures/ (file, HLS, audio pages)
site/                snag.mollamusic.co — static site served by a Cloudflare Worker (wrangler.jsonc → assets ./site; deploy `npx wrangler deploy`; strict CSP in _headers, no inline JS/CSS). site/install/ and site/ar/install/ are GENERATED from docs/INSTALLATION*.md by scripts/build-site.mjs — regenerate after editing a guide
docs/                INSTALLATION.md + INSTALLATION.ar.md (+ install/*.gif, *.ar.gif), ARCHITECTURE.md, BROWSERS.md, RELEASING.md, TESTING.md, YOUTUBE.md
.github/workflows/   release.yml (v* tags) — the only workflow: builds chrome, edge, firefox and publishes the GitHub release
```

## Build targets and flags

| Target | youtube | solver | selfUpdate | updateCheck | Ships to |
|---|---|---|---|---|---|
| dev (`src/`) | ✓ | ✓ | ✓ | ✓ | local Load unpacked |
| chrome | ✓ | ✓ | ✓ | ✓ | GitHub release; any Chromium via Load unpacked |
| chrome-webstore | ✗ | ✗ | ✗ | ✗ | Chrome Web Store (policy forbids YouTube downloading) |
| edge | ✓ | ✓ | ✓ | ✓ | GitHub release for Edge (never published to Edge Add-ons) |
| opera | ✓ | ✗ | ✗ | ✗ | addons.opera.com (Opera, Opera GX) |
| firefox | ✓ | ✗ | ✗ | ✓ | signed .xpi on GitHub; manual updates prompted by the update notice |

`BUILD.repo` comes from `SNAG_REPO` (or `GITHUB_REPOSITORY` in Actions) at build time; empty in `src/`, where Settings → About takes a repo.

- Gate features on `BUILD.*` (imported from `shared.js`), and on API presence (`chrome.offscreen`, `chrome.sidePanel`, `window.showDirectoryPicker`, `chrome.downloads.onDeterminingFilename`) for browser differences.
- `!BUILD.youtube`: `effectiveSettings` forces `featYouTube/featPlaylists` off and `hostBlocked` blocks YouTube hosts. Any new YouTube entry point must respect both.
- `!BUILD.solver`: candidates needing `n`/`sig` solving are skipped; never load `sandbox/`.
- Anything build.mjs removes for a target (files, permissions, manifest keys) must not be referenced unguarded at runtime.

## Conventions

- Plain ES modules, no bundler, no framework. Keep files loadable straight from `src/`.
- Settings: add to `DEFAULT_SETTINGS` in shared.js; read via `getSettings()`/`effectiveSettings()`; background uses the `S` cache. Features default OFF if they add cost or noise (audio check, also-save-audio).
- Storage: `local.settings`, `local.jobs` (background owns writes through `jobsCache`; never `storage.local.set({jobs})` from UI), `local.update`, `local.spec:<jobId>`; `session.media:<tabId>`. IndexedDB `snag/handles`: keys `dir` (download folder), `self` (updater folder).
- DNR rule ids: 1–6 static YouTube UA rules, 100–900 short-lived detection referer rules, ≥1000 per-job rules. Don't collide.
- UI: Molla brand tokens in panel.css (`--night #000`, gray `#5B5B5B`, blue `--accent #3F57F7`, white, DM Sans); dark default with `:root[data-theme="light"]`. No new colours without a token. Sentence-case copy, plain verbs, the action keeps the same name through the flow.
- DOM: build markup with `textContent` or `setHTML()`/`parseHTML()` (panel.js) and `escapeHtml()` every dynamic value. No raw `innerHTML` with variables (AMO flags it).
- Licence: GPL-3.0-or-later (forced by the GPL FFmpeg core). New first-party files start with `/*! Snag — Media Downloader · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */`. Third-party code goes in `src/lib/` only if its licence is GPL-3.0-compatible (MIT, BSD, ISC, Apache-2.0, LGPL, GPL); add it to NOTICE.md and the About → Sources table.
- Bump `version` in `src/manifest.json` AND `package.json` together, and add a `## <version> — <date>` section to CHANGELOG.md.

## Git rules

- Every commit is authored by the repo owner and ends with exactly one trailer: `Co-Authored-By: Claude <noreply@anthropic.com>`. No other co-authors, no "Generated with…" lines. `.githooks/commit-msg` enforces this; enable with `git config core.hooksPath .githooks`.
- Commit dates are the real time the work was done (the history was rebuilt from each version's build time). Never backdate beyond that.
- Use the owner's configured `user.name`/`user.email`; never pass `--author` or change git config identity.
- Never commit `dist/`, signing keys, `.pem`, `.crx` or secrets. Store credentials live in GitHub Actions secrets only.
- Don't push, tag or release unless asked. A `v*` tag triggers a public release.
- GitHub Actions only builds releases; don't add CI, deploy or other workflows. Workflows must never push commits.

## Testing expectations

- After any change: `node scripts/check.mjs && node scripts/build.mjs` and the Chromium smoke test on `dist/chrome` and `dist/chrome-webstore`.
- UI changes: screenshot the panel (popup width 420) in dark and light.
- Install flow or extensions-page changes: regenerate the GIFs (`python3 scripts/install-gifs/cap_chrome.py && python3 scripts/install-gifs/render.py`); keep docs/INSTALLATION.md and docs/INSTALLATION.ar.md steps in sync with the captions (TEXT in render.py).
- YouTube changes: see docs/YOUTUBE.md and docs/TESTING.md (fake YouTube server via `--host-resolver-rules`).
- Firefox-affecting changes: run `web-ext lint` (0 errors required) and say if the Firefox smoke test wasn't run.
