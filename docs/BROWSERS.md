# Browser support

## Matrix

| Browser | Package | Install / update | YouTube | 4K HLS/DASH | Side panel | "A folder you choose" | Status |
|---|---|---|---|---|---|---|---|
| Chrome | `snag-chrome` | Load unpacked; Snag's GitHub updater | ✓ full (all clients + solver) | ✓ | ✓ sidePanel | ✓ | tested (CI smoke) |
| Chrome (store) | `snag-chrome-webstore` | Chrome Web Store, auto-updates | ✗ (blocked) | ✓ | ✓ | ✓ | tested (CI smoke) |
| Microsoft Edge | `snag-edge` | Load unpacked; Snag's GitHub updater (not on Edge Add-ons) | ✓ full | ✓ | ✓ sidePanel | ✓ | tested (CI smoke, Chromium engine) |
| Brave, Vivaldi, Arc | `snag-chrome` | Load unpacked; Snag's GitHub updater | ✓ full | ✓ | ✓ (Brave) | ✓ | same engine, not separately tested |
| Opera, Opera GX | `snag-opera` | addons.opera.com (manual upload) | ✓ without solver | ✓ | Opera sidebar (`sidebar_action`) | ✓ | Chromium smoke test; not run in Opera itself |
| Firefox 140+ | `snag-firefox` | signed .xpi from GitHub; updates by hand when Snag's notice says so | ✓ without solver | ✓ | sidebar (`sidebarAction`) | ✗ (no File System Access) | lint-clean; smoke test runs in CI, not yet confirmed |

"Without solver": clients whose stream URLs need the `n`/`sig` JavaScript challenge are skipped; `visionos` (no JS) and the HLS fallback (≤1080p) still work. Formats only available behind the challenge are missing.

## Store policies

| Store | YouTube downloading | Remote code | Notes |
|---|---|---|---|
| Chrome Web Store | Rejected ("Facilitating unauthorized access to or download of copyrighted content or media, specifically, YouTube") | Forbidden in MV3 | Use `chrome-webstore`. Listing must describe broad web-activity use (`<all_urls>`, webRequest) in the privacy fields. |
| addons.opera.com | YouTube downloaders are listed | Reviewed manually | No upload API; upload the zip by hand. One-purpose and cross-platform testing criteria. |
| addons.mozilla.org | YouTube downloaders are listed | Forbidden; no obfuscation | Source upload required when code is minified (release.yml uploads `git archive`). `data_collection_permissions` declared as `none`. |
| Microsoft Edge Add-ons | Not addressed in the developer policies | Forbidden | Not used: Snag for Edge ships only through GitHub releases and its own updater (the store requires store-only updates). |

Store policies change; re-check before each first submission.

## API differences handled in code

| Chromium API | Firefox | Opera | Handling |
|---|---|---|---|
| `chrome.offscreen` | ✗ | ✓ | `ensureOffscreen()` falls back to an iframe of `offscreen.html` in the event page |
| manifest `sandbox` pages (eval) | ✗ | ✓ | `BUILD.solver=false`; build drops `sandbox/` and `lib/ejs` |
| `chrome.sidePanel` | `sidebarAction` | `sidebar_action` (manifest) | panel button uses `sidePanel` → `sidebarAction.open()` → hidden |
| `downloads.onDeterminingFilename` | ✗ | ✓ | optional listener; Firefox honours `filename` in `downloads.download` |
| `showDirectoryPicker` | ✗ | ✓ | "A folder you choose" option hidden |
| `background.service_worker` | `background.scripts` (event page) | ✓ | build.mjs rewrites the manifest |
| `match_origin_as_fallback` | ✗ | ✓ | build.mjs removes it (about:blank/srcdoc frames aren't sniffed on Firefox) |
| `management.getSelf().installType` | ✓ | ✓ | updater checks for `development` |

Firefox 140 is the minimum because of `data_collection_permissions` (MAIN-world content scripts and DNR header edits need 128).

## Candidates to add

| Browser | Effort | Why / why not |
|---|---|---|
| Brave, Vivaldi, Arc, Yandex, Samsung (desktop) | None | Install from the Chrome Web Store or Load unpacked; no separate store needed. |
| Firefox for Android | Medium | Same `firefox` package can be marked Android-compatible on AMO; no sidebar, downloads and big FFmpeg jobs are constrained on phones. Needs real-device testing. |
| Safari (macOS/iOS) | High | Needs an Xcode app wrapper, Apple Developer account, App Store review; no offscreen documents, limited webRequest/DNR header editing, no File System Access. Not worth it until the others are stable. |
