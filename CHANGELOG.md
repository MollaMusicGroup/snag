# Changelog

Release notes for each version. The release workflow publishes the section that matches the tag.

## 1.9.1 — 2026-12-15
- **New dropdowns.** Every menu in the panel (main button, audio format, downloads at the same time, subtitles, save to, site rules) now opens Snag's own list in the Molla style instead of the browser's grey menu. It works the same in dark and light, with the keyboard (arrows, Home/End, Enter, Esc, type to jump) and with screen readers.
- Slimmer scrollbars in the panel.

## 1.9.0 — 2026-12-15
- **One codebase, four packages.** `scripts/build.mjs` builds `chrome` (GitHub release, all Chromium browsers via Load unpacked, self-updating), `chrome-webstore` (no YouTube, for the Chrome Web Store), `edge` (full build for Microsoft Edge, installed from GitHub), `opera` (Opera / Opera GX add-ons store) and `firefox` (Firefox 140+).
- **Firefox support.** Offscreen work runs in an iframe inside the event page; the side panel becomes a sidebar; YouTube works through clients that don't need the JS challenge solver.
- Release automation: every push to `main` with a new version (or a `v*` tag) builds the Chrome, Edge and Firefox packages, signs Firefox when the Mozilla keys are set, and publishes the GitHub release with them, the source and `latest.json`. Snag's updater installs `snag-edge` on Edge and `snag-chrome` elsewhere.
- Installation guides in English (docs/INSTALLATION.md) and Arabic (docs/INSTALLATION.ar.md) with step-by-step animations for Chrome, Edge, Opera, Opera GX and Firefox.
- **Media tab with Current tab / All tabs.** "This page" is now **Media**. It opens on the current tab; switch to **All tabs** to see everything found in every open tab, grouped by tab with **Go to tab**. Download, hide and clear act on the right tab.
- **Downloads redesign.** A summary strip shows how many are downloading, total speed, how many are waiting and time left, with **Pause all / Resume all**. Search by name or site, and a list grouped into In progress, Today, Yesterday and Earlier.
- **Updates from GitHub.** Snag checks `latest.json` on the latest GitHub release when the browser starts and once a day, then shows a notification and a banner. Chrome and Edge installs can install the update from inside Snag (choose Snag's folder once; settings and history are kept). With that switched off, and on Firefox, the button opens the release page to download it.

## 1.8.0
- YouTube: switching videos is detected without reloading (YouTube's navigation event + an address watcher for
  Shorts swipes and other in-page changes); all YouTube clients are asked at once and ready-to-use links are shown
  first, so a video appears in about a second; the link decoder warms up in the background; leaving a video clears its card.
- "Save the audio as its own file" is now OFF by default (switched off once on update; turn it on in Features or per site).
- Site rules (Settings → Sites): per-site main-button default, audio format, audio copy and folder, with the same
  `site.com` / `*.site.com` patterns as blocked sites. Old per-site folders were moved into rules.
- Snag logo back in the header; footer reads "Built by Molla"; About tab redesigned with a Sources table linking to
  every open-source project used.

## 1.7.0 (logo parts reverted in 1.8)
- Molla logo in the header and About (light mode: logo-variant-3, dark mode: logo-variant-7 from brand.molla.me,
  downloaded once and kept for offline use; falls back to the Snag icon if the brand site can't be reached).
- Settings split into tabs: General · Features · Files · Downloads · Blocked sites · About.
- Appearance switch: System / Dark / Light.
- Copyright: About page, footer, manifest author, a header in every source file, NOTICE.md with third-party licences.

## 1.6.2
- Turning a switch on in Settings could scroll the whole popup and leave the bottom blank — fixed.

## 1.6.1
- Streams inside embedded players (e.g. a movie site embedding vidfast.vc with video on goldenkite/limesail) were missed:
  Snag now sends the embedded player's own Referer/Origin when reading playlists and downloading, and stops
  attaching cookies to servers that answer "Access-Control-Allow-Origin: *".
- New in-page detection: playlists are recognised by their content (#EXTM3U / <MPD>), even with odd URLs or generic types.
- Single-use playlist links: the copy Snag already saw is reused if the link has expired.
- Hardening so nothing can silently stall detection: time limits on the YouTube decoder, per-tab updates and YouTube lookups;
  a crashed background page is recreated; one broken item can no longer blank the list.
- "Cannot create item with duplicate id snag-link" console error fixed.

## 1.6.0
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

## 1.5.0 — Molla brand theme
- Molla palette: black, dark gray #5B5B5B, Molla blue #3F57F7, white (with the 50% / 25% tints).
- DM Sans throughout (bundled, OFL licence). Clean progress bars instead of the LED meter.
- Follows the system: black theme in dark mode, white theme in light mode.

## 1.4.0 — redesign
- One button per item: "Download video · 1080p60 · 45.7 MB". The arrow next to it switches to Audio, picks the quality
  and the format (Original / MP3 / WAV / FLAC), with the real output size shown.
- Name and folder are tucked under "Name and folder" until you need them.

## 1.3.0
- **DASH (.mpd) streams**, up to 4K — the format many movie / watch-along sites use for their top qualities.
- **4K with separate audio** (DASH, and HLS with an audio track) is merged into ONE MP4 while it downloads —
  no re-encoding, constant memory, works for multi-GB films.
- Stream playlists are now read from inside the page (with the site's cookies/referrer), so Snag sees the same
  qualities the player gets.
- Large in-browser saves are kept as disk-backed chunks instead of one block of RAM.
- Audio-only "variants" no longer show up as a video quality; previews of split audio/video streams now have sound.
- Toolbar badge count now matches the list.

## 1.2.1
- Audio downloads were saved as .mp4 on macOS/Windows (wrong file type sent to Chrome) — now .opus / .mp3 / .flac / .wav / .m4a.
- Files could get UUID names (e.g. when another extension renames downloads) — Snag now enforces its own file names.

## 1.2.0
- YouTube engine rebuilt to match yt-dlp 2026.12.12:
  signed in → YouTube TV client with your login cookies (SAPISIDHASH auth, like `--cookies-from-browser`),
  links deciphered by yt-dlp's own challenge solver (yt-dlp/ejs, bundled, runs in a sandboxed page);
  then the visionOS and Samsung-TV clients as fallbacks — same order and User-Agents as yt-dlp.
- Downloaded items leave "This page" and live in Downloads; "Show downloaded" brings them back.
- Hover a YouTube card's details line to see which client worked (or why each one failed).

## 1.1.0
- **YouTube**: videos, Shorts and music videos — every quality YouTube offers, plus audio-only.
  Picks the highest-bitrate audio stream automatically; video + audio are merged into one file.
- **Preview**: click any thumbnail to play the media before downloading (YouTube, files, HLS streams).
- **Audio first**: ♪ button on every card = best-quality audio in one click.
  "Always save the audio too" (on by default) saves a separate audio file next to every video.
- **Audio conversion**: Original (no re-encode) · WAV 44.1 kHz/16-bit · FLAC 44.1 kHz/16-bit · MP3 320 kbps/44.1 kHz.
  Title / artist tags + thumbnail as cover art (MP3, FLAC, M4A).
- Thumbnails on detected media and in the Downloads list; conversion progress shown live.

## 1.0.0
Detects video/audio on any page + HLS streams · exact / estimated / "Size unknown" sizes ·
"X of Y · % · speed · time left" progress · pause/resume/cancel/retry · custom name & folder per download ·
naming template · Downloads sub-folder, any disk folder, or Save-As · per-site folders · HLS → MP4 · AES-128 ·
live recording · Download all · notifications · history.
