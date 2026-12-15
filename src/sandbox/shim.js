/*! Snag — Media Downloader · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */
// yt-dlp's solver expects CommonJS-style require() for its two parser libraries.
window.require = name => {
  const lib = { meriyah: window.meriyah, astring: window.astring }[name];
  if (!lib) throw `Missing library: ${name}`;
  return lib;
};
