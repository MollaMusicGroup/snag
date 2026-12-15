# Testing

## Automated (CI)

| Job | What | Where |
|---|---|---|
| build | `scripts/check.mjs` (syntax), `scripts/build.mjs` (all targets), `web-ext lint` on Firefox (errors fail) | ci.yml |
| smoke-chromium × chrome, chrome-webstore, edge, opera | `tests/smoke_chromium.py dist/<target>` | ci.yml, runner's Google Chrome |
| smoke-firefox | `tests/smoke_firefox.py dist/snag-firefox-<v>.zip` | ci.yml, runner's Firefox + geckodriver; `continue-on-error` until its first green run |

Smoke checks: extension loads; Current tab lists a plain file and an HLS stream; All tabs groups by tab and includes an audio page; a file download and an HLS download finish; Updates section and YouTube availability match `build-info.js`; sandbox only shipped with the solver; no panel errors.

Fixtures (`tests/fixtures/`): `index.html` (clip.mp4 + HLS master with 360p/720p), `audio.html` (song.ogg + og:image cover). Served on a random localhost port by the test.

## Running locally

```sh
pip install playwright selenium
node scripts/build.mjs
python3 tests/smoke_chromium.py dist/chrome        # CHROME=/path/to/chrome to override
python3 tests/smoke_chromium.py src                # dev build straight from src/
python3 tests/smoke_firefox.py dist/snag-firefox-1.9.0.zip
```

Chromium runs with `--headless=new` and `--load-extension`. Branded Google Chrome 137+ ignores `--load-extension`; use Chrome for Testing (`npx @puppeteer/browsers install chrome@stable`, then `CHROME=<path>`) or Chromium. CI does the same.

## Manual checks before a release

- YouTube: a normal video (4K if available), audio-only FLAC/MP3 320, a playlist batch, clip/trim, subtitles. Signed in and signed out.
- A protected 4K HLS/DASH embed (cross-origin iframe with Referer checks).
- Settings: theme switch, site rules, blocklist with `*.`, feature toggles off/on.
- Firefox: about:debugging → Load Temporary Add-on → `dist/firefox/manifest.json`; repeat the stream and YouTube checks; open the sidebar.
- Opera / Opera GX: Load unpacked `dist/opera`; check the sidebar entry.
- Updater: point Settings → About → Updates at the repo, publish a pre-release-numbered test tag, install from the update page.

## Testing techniques that worked

- Native download naming: launch Chrome yourself, `connect_over_cdp`, `Browser.setDownloadBehavior {behavior: 'default'}`.
- Pick the right service worker by `manifest.short_name` when several extensions are loaded.
- Fake GitHub for the updater: map `api.github.com` with `--host-resolver-rules`, serve `/repos/<o>/<r>/releases/latest` JSON + a zip; use `--no-proxy-server` in proxied environments.
- Updater folder without a picker: write a manifest into OPFS (`navigator.storage.getDirectory()`) and store that handle under IndexedDB `snag/handles` key `self`.
