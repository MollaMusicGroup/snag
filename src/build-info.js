/*! Snag — Media Downloader · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */
// Rewritten by scripts/build.mjs for each target. These defaults are the dev build (Load unpacked from src/).
export const BUILD = {
  target: 'dev',        // dev | chrome | chrome-webstore | opera | firefox
  youtube: true,        // YouTube + playlists (stripped from store builds whose policy forbids it)
  solver: true,         // YouTube JS challenge solver (needs manifest "sandbox" pages; Chromium only)
  selfUpdate: true,     // GitHub-release updater that installs itself (unpacked Chromium installs only)
  updateCheck: true,    // daily + startup check of latest.json on GitHub; notifies with a Download button
  repo: '',             // owner/repo the releases come from; build.mjs fills it from SNAG_REPO / GITHUB_REPOSITORY
};
