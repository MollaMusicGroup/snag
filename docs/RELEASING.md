# Releasing

## Every release

1. Bump `version` in `src/manifest.json` and `package.json` (same value, `MAJOR.MINOR.PATCH`).
2. Add `## <version> — <YYYY-MM-DD>` at the top of `CHANGELOG.md`. That section becomes the release notes.
3. Commit, then tag and push:
   ```sh
   git commit -am "Snag 1.9.1"
   git tag v1.9.1
   git push origin main v1.9.1
   ```
4. `release.yml` runs: CI (check, build, lint, smoke tests) → verifies the tag equals the manifest version → builds all targets with the repo baked in (`SNAG_REPO`) → signs Firefox (if secrets) → writes `latest.json` → creates the GitHub release → uploads to the Chrome Web Store (if secrets) → writes a summary with the manual Opera step.
5. Upload `snag-opera-<v>.zip` at https://addons.opera.com/developer/ (Opera has no upload API).

Re-run a failed release for an existing tag: Actions → Release → Run workflow → tag `v1.9.1` (assets are replaced with `--clobber`).

## Release assets

| Asset | For |
|---|---|
| `snag-chrome-<v>.zip` | Load unpacked in any Chromium browser; what Snag's own updater installs |
| `snag-chrome-webstore-<v>.zip` | Chrome Web Store |
| `snag-edge-<v>.zip` | Microsoft Edge via Load unpacked; what Snag's updater installs on Edge |
| `snag-opera-<v>.zip` | addons.opera.com |
| `snag-firefox-<v>.zip` | unsigned Firefox package (AMO manual upload, about:debugging) |
| `snag-firefox-<v>.xpi` | signed Firefox build (unlisted channel); users install it by hand |
| `snag-source-<v>.zip` | complete source of that version (GPL requirement; also sent to AMO reviewers) |
| `latest.json` | version, release page and per-browser download links. Every installed copy of Snag reads it from `releases/latest/download/latest.json` to show update notices. Don't delete it from a release. |

## GitHub settings

Actions secrets (Settings → Secrets and variables → Actions). All optional; a missing store is skipped.

| Secret | Used for |
|---|---|
| `RELEASE_TOKEN` | fine-grained PAT with Contents: read/write on this repo. Makes you the release author instead of `github-actions[bot]`. |
| `AMO_JWT_ISSUER`, `AMO_JWT_SECRET` | addons.mozilla.org → Developer Hub → Manage API keys |
| `CWS_EXTENSION_ID`, `CWS_PUBLISHER_ID`, `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN` | Chrome Web Store API (Google Cloud OAuth client + refresh token; see the chrome-webstore-upload-cli docs) |

Variable `FIREFOX_CHANNEL`: `unlisted` (default; signed .xpi attached to the GitHub release; Snag's notice tells Firefox users to download it) or `listed` (submits to addons.mozilla.org for review).

## First submission per store (manual, once)

- **Chrome Web Store**: register a developer account, create the item by uploading `snag-chrome-webstore-<v>.zip` by hand, fill listing, privacy (`<all_urls>`, webRequest, downloads justifications), then add the `CWS_*` secrets for later versions.
- **Firefox (listed)**: first version by hand at addons.mozilla.org (categories, summary, licence, source zip), then set `FIREFOX_CHANNEL=listed` and the AMO secrets. **Unlisted** needs only the secrets.
- **Opera**: create the listing at addons.opera.com/developer and upload each version by hand.

## Commit authorship

The workflows never push commits. Commits are yours, with Claude as co-author; enable the hook once per clone so nothing else slips in:

```sh
git config core.hooksPath .githooks
```
