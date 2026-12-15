# Releasing

## Every release

1. Run the checks locally (docs/TESTING.md).
2. Bump `version` in `src/manifest.json` and `package.json` (same value, `MAJOR.MINOR.PATCH`).
3. Add `## <version> — <YYYY-MM-DD>` at the top of `CHANGELOG.md` (it becomes the release notes) and the Arabic translation at the top of `docs/CHANGELOG.ar.md`. Run `node scripts/build-site.mjs` so the website's What's new pages match.
4. Commit and push to `main`. That's all: `release.yml` sees a version without a release, builds `chrome`, `edge` and `firefox` with the repo baked in, signs Firefox (if secrets), writes `latest.json`, and publishes release `v<version>` (tagging that commit through the API).

Pushes that don't change the version do nothing (the summary says the release already exists). To rebuild an existing release's files: Actions → Release → Run workflow → `v1.9.0`. Pushing a `v<version>` tag also works.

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
