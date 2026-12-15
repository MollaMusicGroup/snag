# Website (snag.mollamusic.co)

Static site in `site/`: `index.html`, `style.css`, `site.js`, `img/`, `fonts/` (DM Sans, OFL). No build step, no framework, no third-party requests except `api.github.com` (latest release → download links and version).

## Deploy on Cloudflare Pages

Deployed from the Cloudflare dashboard with its Git integration: Workers & Pages → Create → Pages → Connect to Git → `MollaMusicGroup/snag`.

| Setting | Value |
|---|---|
| Production branch | `main` |
| Framework preset | None |
| Build command | *(empty)* |
| Build output directory | `site` |

Every push to `main` redeploys; other branches get preview URLs. Nothing in this repository deploys the site.

Local preview: `npx wrangler pages dev site`, or any static server started in `site/`.

## Custom domain

Pages project → Custom domains → Set up a domain → `snag.mollamusic.co`.

- `mollamusic.co` on Cloudflare DNS: Cloudflare adds the `CNAME snag → snag.pages.dev` record itself.
- DNS elsewhere: add `CNAME snag → <project>.pages.dev` at your DNS host, then finish verification in the dashboard.

## What the page depends on

- Download links point at `github.com/MollaMusicGroup/snag/releases/latest` and are upgraded by `site.js` to the exact files of the latest release. **The repository must be public** for that, for the release downloads, and for Snag's update checks.
- `_headers` sets a strict Content Security Policy: no inline scripts or styles, `connect-src` limited to `api.github.com`. Keep new code in `site.js` / `style.css`.
- Screenshots in `site/img/` are real Snag panels on demo pages (titles and cover art made up). Recapture them after UI changes so the site matches the extension.
