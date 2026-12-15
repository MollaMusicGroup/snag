# Snag — Media Downloader

Finds the video and audio playing on any page and saves it: plain files, HLS and DASH streams up to 4K, YouTube videos, playlists and channels. Converts audio to WAV, FLAC or MP3 (44.1 kHz / 16-bit, MP3 at 320 kbps), clips, tags, cover art, subtitles. Everything runs in the browser, no account, no tracking.

Built by Molla Music Group. Website: [snag.mollamusic.co](https://snag.mollamusic.co)

## Install

| Browser | How |
|---|---|
| Chrome, Brave, Vivaldi, Opera (full version) | Download `snag-chrome-<version>.zip` from [Releases](../../releases), unzip, open `chrome://extensions`, turn on Developer mode, **Load unpacked**, pick the folder. Snag updates itself from then on (Settings → About → Updates). |
| Microsoft Edge | Same steps with `snag-edge-<version>.zip`. |
| Firefox 140+ | Install `snag-firefox-<version>.xpi` from Releases (or from addons.mozilla.org when listed). |

Step-by-step guide with animations for every browser: [English](docs/INSTALLATION.md) · [العربية](docs/INSTALLATION.ar.md). What works where: [docs/BROWSERS.md](docs/BROWSERS.md).

## Develop

```sh
git config core.hooksPath .githooks     # once per clone
node scripts/check.mjs                  # syntax check
node scripts/build.mjs                  # dist/<target>/ and dist/snag-<target>-<version>.zip
python3 tests/smoke_chromium.py dist/chrome
```

Load `src/` unpacked for development; it behaves like the full `chrome` build.

| Doc | Covers |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Working rules, layout, conventions (for people and AI assistants) |
| [docs/INSTALLATION.md](docs/INSTALLATION.md), [docs/INSTALLATION.ar.md](docs/INSTALLATION.ar.md) | Manual install (English, Arabic) for Chrome, Edge, Opera, Opera GX, Firefox (with GIFs) |
| [docs/WEBSITE.md](docs/WEBSITE.md) | The snag.mollamusic.co site in `site/` and its Cloudflare setup |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Contexts, messages, jobs, download paths, updater |
| [docs/BROWSERS.md](docs/BROWSERS.md) | Support matrix, store policies, API differences, browsers to add |
| [docs/YOUTUBE.md](docs/YOUTUBE.md) | Clients, solver, playlists, debugging |
| [docs/RELEASING.md](docs/RELEASING.md) | Tag-to-store release flow, secrets, first submissions |
| [docs/TESTING.md](docs/TESTING.md) | CI jobs, smoke tests, manual checklist |
| [CHANGELOG.md](CHANGELOG.md) | Release notes |

## Limits

- YouTube changes often. If a video says it didn't return downloadable streams, press Try again or reload the page. Age-restricted, members-only and purchased videos may not work, and YouTube links expire after a few hours.
- DRM-protected media (Netflix, Spotify, YouTube Movies…) is refused.
- Conversion runs in the browser (FFmpeg WebAssembly); files over ~1.6 GB are saved without merging or converting.
- Converting can't add quality the source doesn't have (YouTube audio is ~128–160 kbps).

## Responsible use

Snag is for saving media you have the right to keep: your own uploads and recordings, public-domain and openly licensed works, and anything the creator or rights holder lets you download. Don't use it to copy, share or sell copyrighted work without permission, or in ways a site's terms don't allow. You're responsible for what you download and how you use it; Molla Music Group doesn't host or provide any media, and isn't responsible if a site limits, bans or closes your account or revokes your access because of how you used Snag. Full text: [docs/RESPONSIBLE_USE.md](docs/RESPONSIBLE_USE.md) ([العربية](docs/RESPONSIBLE_USE.ar.md)).

## Licence

Snag is free software under the [GNU General Public License v3.0 or later](LICENSE): you can use, study, share and change it, and anything you distribute that's built from it must stay under the same licence with its source available. © 2026 Molla Music Group.

Third-party components and their licences are listed in [src/NOTICE.md](src/NOTICE.md). The GPL is required by the bundled FFmpeg build, and every other component is compatible with it.
