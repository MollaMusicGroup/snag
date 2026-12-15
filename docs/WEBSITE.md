# Website (snag.mollamusic.co)

Static site in `site/`, served by a Cloudflare Worker: `index.html`, `style.css`, `site.js`, `img/`, `fonts/` (DM Sans, OFL). No build step, no framework, no third-party requests except `api.github.com` (latest release → download links and version).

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
