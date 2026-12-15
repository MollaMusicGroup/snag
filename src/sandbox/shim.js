/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// yt-dlp's solver expects CommonJS-style require() for its two parser libraries.
window.require = name => {
  const lib = { meriyah: window.meriyah, astring: window.astring }[name];
  if (!lib) throw `Missing library: ${name}`;
  return lib;
};
