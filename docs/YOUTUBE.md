# YouTube

Modelled on yt-dlp 2026.12.12. YouTube changes often; when something breaks, diff against yt-dlp's `yt_dlp/extractor/youtube/` first.

## Flow

1. `content/yt_main.js` (MAIN world on youtube.com) watches the URL every 700 ms. On a new video id it calls innertube `/youtubei/v1/player` for several clients **in parallel**, as the signed-in user (page cookies), plus the web player response (waits up to 4×250 ms for it). Busy flag resets after a 60 s race. No id → `yt-clear`.
2. Each client's response becomes a **candidate** `{source, video[], audio[], playerUrl, hlsUrl}`. Formats carry `n` (throttling challenge) and/or `s` (signature cipher) when solving is needed.
3. `yt-info` → background `addYtItem` → `buildYtItem`: candidates sorted direct-first (no `n`/`s`), `warmSolver(playerUrl)` prepares the solver for the next one, `solveYt` (30 s timeout) solves the first candidate that needs it. First candidate with links wins; failures are collected into `reason`.
4. No formats at all → fall back to the HLS manifest (≤1080p) as a normal stream item.
5. Best-first ordering: resolution, fps, bitrate; max 2 codecs per resolution. Audio: highest bitrate opus/m4a.

## Clients

| Client | innertube name / version | Auth | Needs JS solver | Notes |
|---|---|---|---|---|
| `tv_downgraded` | TVHTML5 5.20260707 | cookies + SAPISIDHASH, SAPISID1PHASH, SAPISID3PHASH | yes | `signatureTimestamp` from player; `player_ias_tcl` player |
| `visionos` | VISIONOS 1.02 | none | **no** | main path when `BUILD.solver` is false |
| `tv_samsung` | TVHTML5 Tizen | cookies | yes | |
| ~~`android_vr`~~ | — | — | — | dead since Aug 2026 ("Sign in to confirm you're not a bot") |

User-Agents are applied with session DNR rules (ids 1–5): `c=VISIONOS` / `c=TVHTML5` on googlevideo.com, `snag_client=<client>` marker on youtube.com player calls. Only installed when `BUILD.youtube`.

## Solver

`offscreen.js` → iframe `sandbox/solver.html` (manifest sandbox page; `eval` allowed) running yt-dlp/ejs `yt.solver.core.js` with meriyah + astring. Player JS is preprocessed once per player URL and cached. 15 s load timeout, 60 s per solve. Not available in Firefox, Opera or Chrome Web Store builds (`BUILD.solver=false`) because those stores forbid executing remote code.

## Playlists and channels

`listInfo` / `listVideos` via `/youtubei/v1/browse` in the page. `addYtListItem` shows one card; downloading starts a batch (`startBatch`), each video resolved through `yt-resolve` → same candidate flow, jobs carry `batch {index, of, title}`.

## Extras

Subtitles: json3 → SRT (`saveSidecars`), `.srt` saved as `application/x-subrip`. Description → `.txt`. Smart tags parse "Artist - Title (feat. X) [Official Video]" into artist/title/year (shared.js `smartTags`).

## Debugging

- The card's warning shows `reason` (per-client failures). "Try again" sends `yt-refresh`.
- Testing without YouTube: run a fake HTTPS server and start Chrome with `--host-resolver-rules="MAP www.youtube.com 127.0.0.1:8771, MAP *.googlevideo.com 127.0.0.1:8771, MAP i.ytimg.com 127.0.0.1:8771" --ignore-certificate-errors`.
