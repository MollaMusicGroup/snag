# Snag — Media Downloader

© 2026 Molla Music Group. Built by Molla Music Group.

Snag is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. See `LICENSE` in the repository root. Snag's own code is everything outside `lib/` and `ui/fonts/`.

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

The bundled FFmpeg core is GPL-2.0-or-later, which is why Snag as a whole is released under GPL-3.0-or-later.
Every package built from this repository is distributed with its complete source: this repository and the
`snag-source-<version>.zip` attached to each release. All other components above are GPL-3.0-compatible.
