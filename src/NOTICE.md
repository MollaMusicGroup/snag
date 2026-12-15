# Snag — Media Downloader

© 2026 Molla Music Group. All rights reserved. Built by Molla Music Group.

Snag's own code (everything outside `lib/`, `ui/fonts/` and `lib/ejs/`) is proprietary to Molla Music Group.

## Third-party components

| Component | Where | Licence |
|---|---|---|
| fflate 0.8.2 (101arrowz) | `lib/fflate.js` (licence: `lib/fflate.LICENSE`) | MIT |
| FFmpeg via ffmpeg.wasm (@ffmpeg/ffmpeg, @ffmpeg/core 0.12) | `lib/ffmpeg/`, `lib/ffmpeg-core/` | ffmpeg.wasm: MIT · the core is built with `--enable-gpl` (x264, x265) → **GPL-2.0-or-later** |
| mux.js 7 | `lib/mux.min.js` | Apache-2.0 |
| yt-dlp challenge solver (yt-dlp/ejs 0.9) | `lib/ejs/yt.solver.core.js` | Unlicense (public domain) |
| meriyah 7.4 | `lib/ejs/meriyah.umd.min.js` | ISC |
| astring 1.9 | `lib/ejs/astring.min.js` | MIT |
| DM Sans | `ui/fonts/` | SIL Open Font License 1.1 (`ui/fonts/OFL-DMSans.txt`) |

Note: because the bundled FFmpeg core is GPL-licensed, distributing Snag outside Molla Music Group
(for example on the Chrome Web Store) would require offering the corresponding source under the GPL,
or swapping in an LGPL build of ffmpeg.wasm. Internal use carries no such obligation.
