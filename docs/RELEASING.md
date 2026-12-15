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
4. `release.yml`, the repository's only workflow, verifies the tag equals the manifest version → builds `chrome`, `edge` and `firefox` with the repo baked in (`SNAG_REPO`) → signs Firefox (if secrets) → writes `latest.json` → attaches everything plus the source zip to the GitHub release.

Run the checks locally before tagging: `node scripts/check.mjs`, `node scripts/build.mjs`, the smoke tests (docs/TESTING.md) and `npx -y web-ext@10 lint --source-dir dist/firefox`.

Re-run a failed release for an existing tag: Actions → Release → Run workflow → tag `v1.9.1` (assets are replaced with `--clobber`).

## Release assets

| Asset | For |
|---|---|
| `snag-chrome-<v>.zip` | Load unpacked in any Chromium browser; what Snag's own updater installs |
| `snag-edge-<v>.zip` | Microsoft Edge via Load unpacked; what Snag's updater installs on Edge |
| `snag-firefox-<v>.zip` | unsigned Firefox package (AMO manual upload, about:debugging) |
| `snag-firefox-<v>.xpi` | signed Firefox build (unlisted channel); users install it by hand |
| `snag-source-<v>.zip` | complete source of that version (GPL requirement; also sent to AMO reviewers) |
| `latest.json` | version, release page and per-browser download links. Every installed copy of Snag reads it from `releases/latest/download/latest.json` to show update notices. Don't delete it from a release. |

## GitHub settings

Actions secrets (Settings → Secrets and variables → Actions). Both optional.

| Secret | Used for |
|---|---|
| `RELEASE_TOKEN` | fine-grained PAT with Contents: read/write on this repo. Makes you the release author instead of `github-actions[bot]`. |
| `AMO_JWT_ISSUER`, `AMO_JWT_SECRET` | addons.mozilla.org → Developer Hub → Manage API keys |

Variable `FIREFOX_CHANNEL`: `unlisted` (default; signed .xpi attached to the GitHub release; Snag's notice tells Firefox users to download it) or `listed` (submits to addons.mozilla.org for review).

## Store packages

`chrome-webstore` and `opera` still build locally (`node scripts/build.mjs chrome-webstore opera`) for a future store listing; releases don't include them.

## Commit authorship

The workflows never push commits. Commits are yours, with Claude as co-author; enable the hook once per clone so nothing else slips in:

```sh
git config core.hooksPath .githooks
```
