# Snag — Media Downloader (v1.8)

Built by Molla.

Install: unzip → chrome://extensions → Developer mode → "Load unpacked" → pick this folder
(if you had v1.0 loaded, remove it first or click its reload ↻ button after replacing the folder).

## New in 1.9
- **Media tab with Current tab / All tabs.** "This page" is now **Media**. It opens on the current tab; switch to **All tabs** to see everything found in every open tab, grouped by tab with **Go to tab**. Download, hide and clear act on the right tab.
- **Downloads redesign.** A summary strip shows how many are downloading, total speed, how many are waiting and time left, with **Pause all / Resume all**. Search by name or site, and a list grouped into In progress, Today, Yesterday and Earlier.
- **Updates from GitHub.** Settings → About → Updates: enter the repo (`owner/repo`), then **Check now**. Snag checks daily, shows a notification and a banner when a newer release is out, and the update page installs it: choose Snag's folder once, press **Install update**, and Snag replaces its files and restarts. Settings and history are kept. Works for "Load unpacked" installs only. Packed installs get a download link instead.

### Publishing a release (for the updater)
1. Bump `version` in `manifest.json`.
2. Create a GitHub release with a tag like `v1.9.1` (the numbers in the tag are compared with the installed version).
3. Attach a `.zip` of the extension folder as an asset. Without an asset, Snag uses the release's source zip, so keep `manifest.json` in the repo root or a single top folder.
4. The release notes appear on the update page.

Files removed in a new version stay in the folder. They're harmless, but delete them by hand if you like.

## New in 1.8
- YouTube: switching videos is detected without reloading (YouTube's navigation event + an address watcher for
  Shorts swipes and other in-page changes); all YouTube clients are asked at once and ready-to-use links are shown
  first, so a video appears in about a second; the link decoder warms up in the background; leaving a video clears its card.
- "Save the audio as its own file" is now OFF by default (switched off once on update; turn it on in Features or per site).
- Site rules (Settings → Sites): per-site main-button default, audio format, audio copy and folder, with the same
  `site.com` / `*.site.com` patterns as blocked sites. Old per-site folders were moved into rules.
- Snag logo back in the header; footer reads "Built by Molla"; About tab redesigned with a Sources table linking to
  every open-source project used.

## New in 1.7 (logo parts reverted in 1.8)
- Molla logo in the header and About (light mode: logo-variant-3, dark mode: logo-variant-7 from brand.molla.me,
  downloaded once and kept for offline use; falls back to the Snag icon if the brand site can't be reached).
- Settings split into tabs: General · Features · Files · Downloads · Blocked sites · About.
- Appearance switch: System / Dark / Light.
- Copyright: About page, footer, manifest author, a header in every source file, NOTICE.md with third-party licences.

## Fixed in 1.6.2
- Turning a switch on in Settings could scroll the whole popup and leave the bottom blank — fixed.

## Fixed in 1.6.1
- Streams inside embedded players (e.g. a movie site embedding vidfast.vc with video on goldenkite/limesail) were missed:
  Snag now sends the embedded player's own Referer/Origin when reading playlists and downloading, and stops
  attaching cookies to servers that answer "Access-Control-Allow-Origin: *".
- New in-page detection: playlists are recognised by their content (#EXTM3U / <MPD>), even with odd URLs or generic types.
- Single-use playlist links: the copy Snag already saw is reused if the link has expired.
- Hardening so nothing can silently stall detection: time limits on the YouTube decoder, per-tab updates and YouTube lookups;
  a crashed background page is recreated; one broken item can no longer blank the list.
- "Cannot create item with duplicate id snag-link" console error fixed.

## New in 1.6
- **Settings → Features**: a switch for every feature. Audio check is OFF by default.
- **Blocked websites**: `xxx.com` blocks that site, `*.xxx.com` also blocks every subdomain, `*` is a wildcard anywhere.
- **Audio check** (turn on in Features): spectrogram, real bandwidth with a lossy / upscaled-"lossless" verdict,
  LUFS, true peak, loudness range, BPM, key + Camelot. "Check audio" on any item; automatic on audio downloads;
  BPM and key are written into the file's tags.
- **Clip and trim**: start/end fields, or press Now while the preview plays.
- **Smart tags**: "ZIAD ZAC, $AVAGE - PERSONA | زياد زاك وساڤج - بيرسونا" → artist "ZIAD ZAC, $AVAGE", title "PERSONA (بيرسونا)", year.
  Editable under "Name, tags and folder". New name tokens: {artist} {track} {year}.
- **Playlists and channels**: open a YouTube playlist or channel → "Download all" (as video or audio, any format)
  into a folder named after the list. Each video's links are fetched when its turn comes.
- **Download queue**: N at a time (Settings → Downloading), automatic retry after network errors,
  unfinished downloads restart after Chrome is closed.
- **Subtitles (.srt) and description (.txt)** for YouTube videos.

## New in 1.5 — Molla brand theme
- Molla palette: black, dark gray #5B5B5B, Molla blue #3F57F7, white (with the 50% / 25% tints).
- DM Sans throughout (bundled, OFL licence). Clean progress bars instead of the LED meter.
- Follows the system: black theme in dark mode, white theme in light mode.

## New in 1.4 — redesign
- One button per item: "Download video · 1080p60 · 45.7 MB". The arrow next to it switches to Audio, picks the quality
  and the format (Original / MP3 / WAV / FLAC), with the real output size shown.
- Name and folder are tucked under "Name and folder" until you need them.

## New in 1.3
- **DASH (.mpd) streams**, up to 4K — the format many movie / watch-along sites use for their top qualities.
- **4K with separate audio** (DASH, and HLS with an audio track) is merged into ONE MP4 while it downloads —
  no re-encoding, constant memory, works for multi-GB films.
- Stream playlists are now read from inside the page (with the site's cookies/referrer), so Snag sees the same
  qualities the player gets.
- Large in-browser saves are kept as disk-backed chunks instead of one block of RAM.
- Audio-only "variants" no longer show up as a video quality; previews of split audio/video streams now have sound.
- Toolbar badge count now matches the list.

## Fixed in 1.2.1
- Audio downloads were saved as .mp4 on macOS/Windows (wrong file type sent to Chrome) — now .opus / .mp3 / .flac / .wav / .m4a.
- Files could get UUID names (e.g. when another extension renames downloads) — Snag now enforces its own file names.

## New in 1.2
- YouTube engine rebuilt to match yt-dlp 2026.12.12:
  signed in → YouTube TV client with your login cookies (SAPISIDHASH auth, like `--cookies-from-browser`),
  links deciphered by yt-dlp's own challenge solver (yt-dlp/ejs, bundled, runs in a sandboxed page);
  then the visionOS and Samsung-TV clients as fallbacks — same order and User-Agents as yt-dlp.
- Downloaded items leave "This page" and live in Downloads; "Show downloaded" brings them back.
- Hover a YouTube card's details line to see which client worked (or why each one failed).

## New in 1.1
- **YouTube**: videos, Shorts and music videos — every quality YouTube offers, plus audio-only.
  Picks the highest-bitrate audio stream automatically; video + audio are merged into one file.
- **Preview**: click any thumbnail to play the media before downloading (YouTube, files, HLS streams).
- **Audio first**: ♪ button on every card = best-quality audio in one click.
  "Always save the audio too" (on by default) saves a separate audio file next to every video.
- **Audio conversion**: Original (no re-encode) · WAV 44.1 kHz/16-bit · FLAC 44.1 kHz/16-bit · MP3 320 kbps/44.1 kHz.
  Title / artist tags + thumbnail as cover art (MP3, FLAC, M4A).
- Thumbnails on detected media and in the Downloads list; conversion progress shown live.

## Everything from 1.0
Detects video/audio on any page + HLS streams · exact / estimated / "Size unknown" sizes ·
"X of Y · % · speed · time left" progress · pause/resume/cancel/retry · custom name & folder per download ·
naming template · Downloads sub-folder, any disk folder, or Save-As · per-site folders · HLS → MP4 · AES-128 ·
live recording · Download all · notifications · history.

## Limits
- YouTube changes its systems often; if a video shows "didn't return downloadable streams", press Retry or reload the page.
  Age-restricted, members-only and purchased videos may not work. YouTube links expire after a few hours.
- DRM-protected media (Netflix, Spotify, YouTube Movies…) is refused.
- Conversion runs in the browser (FFmpeg WebAssembly): files over ~1.6 GB are saved without merging/converting.
- Converting can't add quality the source doesn't have (YouTube audio is ~128–160 kbps).
