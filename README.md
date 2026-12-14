# Snag — Media Downloader (v1.0)

Install: unzip → chrome://extensions → Developer mode → "Load unpacked" → pick this folder.
Shortcut: Alt+Shift+S opens the popup. The ▯ button in the popup pins it to the side panel.

Features
- Detects video/audio on any page (MP4, WebM, MKV, MOV, MP3, M4A, AAC, OGG, FLAC, WAV…) and HLS (.m3u8) streams.
- File size shown up front: exact for files (Content-Length / Content-Range, or a HEAD probe), "~" estimate for HLS, "Size unknown" otherwise.
- Live progress: "9.5 MB of 24 MB · 40% · 2.1 MB/s · 7s left"; "of Unknown" + animated bar when the server sends no size.
- Pause / resume / cancel / retry, Open file, Show in folder, history with filters.
- Custom file name per download + naming template ({title} {site} {quality} {date} {time} {type}).
- Save to: Downloads sub-folder, ANY folder on disk (File System Access, streamed straight to disk), or system Save-As dialog.
- Per-site folder rules, remembered recent folders.
- HLS: quality picker, AES-128 decryption, parallel segments (1–16), auto-convert to MP4, audio-only renditions, live-stream recording with "Stop & save".
- Download all, hide tiny files, notifications, right-click "Snag this link".

Limits
- DRM-protected streams (Netflix, Spotify, etc. — Widevine / FairPlay / SAMPLE-AES) are detected and refused.
- YouTube is skipped (signed, split streams).
- HLS with a separate audio track is saved as two files (video + "(audio)").
- HLS saved to the Downloads folder is assembled in memory first; for multi-GB streams, use "Any folder on disk" (streams to disk).
