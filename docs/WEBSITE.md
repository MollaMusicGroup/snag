# Website (snag.mollamusic.co)

Static site in `site/`, served by a Cloudflare Worker. No framework, no third-party requests except `api.github.com` (latest release → download links and version).

| Path | What |
|---|---|
| `index.html`, `style.css`, `site.js` | home page; `site.js` also runs the install pages' browser switcher |
| `index.html`, `ar/index.html`, `404.html` | hand-written; the header (nav + language flag) and footer between the marker comments are filled in by `build-site.mjs` |
| `install/`, `ar/install/` | **generated** from `docs/INSTALLATION.md` / `INSTALLATION.ar.md` |
| `changelog/`, `ar/changelog/` | **generated** from `CHANGELOG.md` / `docs/CHANGELOG.ar.md` |
| `img/flags/` | language switch: US flag → English, Egypt flag → Arabic. Unmodified SVGs from the [flag-icons](https://github.com/lipis/flag-icons) package v7.8.0 (MIT, `LICENSE.flag-icons.txt`); to update, take `flags/4x3/us.svg` and `eg.svg` from a newer release |

Run `node scripts/build-site.mjs` (also part of `npm run build`) after editing any of those Markdown files and commit the output.
| `install/img/` | copies of `docs/install/*.gif`, made by the same script |
| `img/demo.mp4`, `demo.webm`, `demo-poster.png` | the home page recording of Snag in use (`scripts/site-media/record_demo.py`) |
| `img/panel-*.png` | real panel screenshots on demo pages (`scripts/site-media/cap_site.py`) |
| `fonts/` | DM Sans and IBM Plex Sans Arabic (both OFL) |

`scripts/build-site.mjs` uses the vendored `scripts/vendor/marked.esm.js` (MIT) to render the Markdown. Browser sections (`## Chrome…`, `## Microsoft Edge`, `## Opera`, `## Opera GX`, `## Firefox`) become the switcher's panels; `## Before you start` folds into the Chromium panels; every other `##` section follows in order. Keep those headings when editing the guides.

## Deploy on Cloudflare

The site is a Cloudflare Worker with static assets, connected to this repository in the dashboard (Workers & Pages → snag → Settings → Build). `wrangler.jsonc` points the Worker at `site/`; `_headers` and `404.html` are honoured.

| Setting | Value |
|---|---|
| Production branch | `main` |
| Build command | *(empty)* — the site has no build step (`npm run build` also works: it builds the extension packages in ~10 s, unused by the site) |
| Deploy command | `npx wrangler deploy` |
| Root directory | `/` |
| Build watch paths, include | `site/*`, `wrangler.jsonc` (so extension-only commits don't redeploy) |

The Worker's name in the dashboard must match `"name"` in `wrangler.jsonc` (`snag`).

Local preview: `npx wrangler dev`.

## Custom domain

Worker → Settings → Domains & Routes → Add → Custom domain → `snag.mollamusic.co`.

`mollamusic.co` must be a zone on the same Cloudflare account; Cloudflare creates the DNS record and certificate itself.

## What the page depends on

- Download links point at `github.com/MollaMusicGroup/snag/releases/latest` and are upgraded by `site.js` to the exact files of the latest release. **The repository must be public** for that, for the release downloads, and for Snag's update checks.
- `_headers` sets a strict Content Security Policy: no inline scripts or styles, `connect-src` limited to `api.github.com`. Keep new code in `site.js` / `style.css`.
- Screenshots in `site/img/` are real Snag panels on demo pages (titles and cover art made up). Recapture them after UI changes so the site matches the extension.
