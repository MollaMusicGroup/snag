# Architecture

Snag 1.9 · MV3 · plain ES modules, no bundler.

## Contexts

| Context | File | Lifetime | Owns |
|---|---|---|---|
| Background | `background.js` | Chromium: service worker. Firefox: event page (has a DOM) | settings cache `S`, media lists per tab, jobs + queue, DNR rules, `downloads.*`, notifications, context menu, update checks |
| Offscreen | `offscreen.html/js` | Chromium: `chrome.offscreen` doc (`BLOBS`). Firefox: iframe inside the event page (`ensureOffscreenFrame`) | DOMParser, segment fetching, fMP4 merge, FFmpeg (wasm), Blob sinks, File System Access writes, audio analysis, solver iframe |
| Solver sandbox | `sandbox/solver.html` (+ shim/solver.js, lib/ejs) | iframe in offscreen; manifest `sandbox` page, so `eval` is allowed | yt-dlp EJS: preprocess YouTube's player JS, solve `n` and `sig` |
| Panel | `ui/panel.html/js/css` | popup (`mode=popup`), side panel/sidebar (`mode=side`), tab (`mode=tab&tab=<id>`) | Media view (Current tab / All tabs), Downloads view, Settings |
| Updater page | `ui/update.html/js` | full tab (pickers close popups) | download release zip, unzip (fflate), write into Snag's folder, `runtime.reload()` |
| Content (MAIN) | `content/yt_main.js` | youtube.com pages | innertube calls as the signed-in user, URL watcher (700 ms), playlists/channels |
| Content (MAIN) | `content/sniff_main.js` | all frames | hooks fetch/XHR, sniffs `#EXTM3U` / `<MPD` bodies |
| Bridges | `content/*_bridge.js` | isolated world | `postMessage` ↔ `runtime.sendMessage` |

## Detection pipeline

1. `webRequest.onHeadersReceived` (all URLs): media by MIME/extension → `addFileItem`; `.m3u8` → `addHlsItem`; `.mpd` → `addDashItem`. Gated by `featFiles/featStreams`, `minSizeKB`, blocklist (`pageBlocked`).
2. Manifest text is fetched in the page context first (`pageFetchText` → `scripting.executeScript` MAIN, `credentials: same-origin` then `include`, 5 s race), falling back to an extension fetch with a temporary Referer/Origin DNR rule (ids 100–900) built from the frame's origin.
3. The sniffer catches manifests served from odd URLs (by content), passing `prefetched` text so nothing is fetched twice.
4. YouTube: `yt_main.js` posts `yt-info` (video), `yt-list-available` (playlist/channel), `yt-clear` (left a watch page). Background builds the item from client candidates (see YOUTUBE.md).
5. Items live in `storage.session["media:<tabId>"]`, filtered by `documentId` on navigation. `hidden: true` = already downloaded (shown in Downloads only).

## Messages (runtime.sendMessage)

Panel → background: `getMedia`, `clearMedia`, `hideMedia`, `download`, `cancel`, `pause`, `resume`, `stopLive`, `retry`, `removeJob`, `clearHistory`, `analyze-item`, `yt-refresh`, `openSidePanel`, `update-check`, `update-open`.
Content → background: `yt-info`, `yt-list-available`, `yt-clear`, `sniffed`.
Background → offscreen (`target: 'offscreen'`): `ping`, `parse-mpd`, `yt-solve`, `job-start`, `hls-pause/resume/cancel/stop`, `revoke`, `analyze-item`.
Offscreen → background: `referer-hosts`, `hls-progress`, `hls-blob` (`main` flag), `hls-done`, `hls-error`, `file-fallback`, `analysis`.

## Jobs

`storage.local.jobs[]`; the background is the only writer (`jobsCache`, batched writes). States: `queued → starting → downloading ⇄ paused → done | error | cancelled`. Fields: `id, kind (file|hls|dash|yt), name, ext, quality, received, total, speed, phase, segDone/segTotal, createdAt, startedAt, finishedAt, downloadId, outputs, error, note, batch{index,of,title}, retry snapshot, tags, trim, subs`.
Queue: `schedule()` launches up to `maxParallel`; per-job Referer/Origin DNR rules (≥1000) are installed before the first fetch; `autoRetry` retries `RETRYABLE` errors twice; `recoverJobs()` on startup marks interrupted jobs.

## Download paths

- **Plain file**: `downloads.download` directly (name forced via `onDeterminingFilename` on Chromium).
- **HLS/DASH, no conversion**: offscreen fetches segments (`orderedFetch`, `concurrency`), `fmp4mux.js` merges video+audio init segments and rewrites track ids → streamed into a sink. TS goes through mux.js → MP4.
- **Conversion / trim / YouTube merge**: collect tracks → `ff.js` (exclusive queue, crash retry) → `mux`, `cut`, `makeAudio` (WAV s16 44.1k, FLAC s16 44.1k, MP3 320k 44.1k, `original` = stream copy; tags + cover art).
- **Sinks**: memory = Blob parts (disk-backed by the browser) handed to `downloads.download` via object URL; disk = File System Access handle from IndexedDB (`fsdir.js`, Chromium only).
- Files over ~1.6 GB skip FFmpeg (wasm memory).

## Settings

`DEFAULT_SETTINGS` in shared.js. Per-site rules (`siteRules`: host pattern → mode, audio format, also-audio, folder) are applied by `settingsFor(host)`; the most specific pattern wins. Blocklist patterns: `example.com`, `*.example.com`, `*` wildcards (`normalizeHostPattern`, `hostBlocked`).

## Updates (BUILD.updateCheck, BUILD.selfUpdate)

Check: `update.js` reads `https://github.com/<repo>/releases/latest/download/latest.json` (written by `scripts/latest-json.mjs`, attached to every release; no API rate limit), falling back to the GitHub API `releases/latest` / newest tag → `local.update {latest, newer, checkedAt, error, notifiedFor, notifiedAt}`. `<repo>` = `settings.updateRepo` or `BUILD.repo` (baked in from `SNAG_REPO`/`GITHUB_REPOSITORY`). Runs on `runtime.onStartup`, the `snag-update` alarm (24 h), quietly on install/update and when the panel opens with a check older than 6 h. Newer version → notification (Chromium: with a button; Firefox: click only), repeated after 20 h while pending, badge `↑`, banner in the panel. Button: self-install when `BUILD.selfUpdate && settings.updateAuto`, else open the release page.

Self-install asset: `latest.json` `assets.edge` on Edge, `assets.chrome` elsewhere; API fallback picks `snag-edge-<v>.zip` / `snag-chrome-<v>.zip`, then any non-store zip, then the source zipball. Install (ui/update.js): verify picked folder's manifest (same `short_name`, same running version) → download → unzip → strip top folder (shallowest `manifest.json`) → reject `..` paths → write all files, `manifest.json` last → `runtime.reload()`. Files removed upstream stay on disk.
