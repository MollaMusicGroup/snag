# Testing

## Automated tests (run locally; GitHub Actions only builds releases)

| Test | Command |
|---|---|
| Syntax | `node scripts/check.mjs` |
| Build every target | `node scripts/build.mjs` |
| Firefox package lint (0 errors required) | `npx -y web-ext@10 lint --source-dir dist/firefox` |
| Chromium smoke test, per target | `python3 tests/smoke_chromium.py dist/<chrome\|chrome-webstore\|edge\|opera>` |
| Firefox smoke test | `python3 tests/smoke_firefox.py dist/snag-firefox-<v>.zip` (needs Firefox 140+ and geckodriver 0.36+) |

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

Chromium runs with `--headless=new` and `--load-extension`. Branded Google Chrome 137+ ignores `--load-extension`; use Chrome for Testing (`npx @puppeteer/browsers install chrome@stable`, then `CHROME=<path>`) or Chromium.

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
