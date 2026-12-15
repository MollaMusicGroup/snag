/*! Snag — Media Downloader · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */
// Self-update from a public GitHub repo's releases.

/** "molla/snag", "https://github.com/molla/snag", "github.com/molla/snag.git" → "molla/snag" */
export function parseRepo(input) {
  const s = String(input || '').trim().replace(/^https?:\/\//, '').replace(/^(www\.)?github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '');
  const m = s.match(/^([\w.-]+)\/([\w.-]+)/);
  return m ? `${m[1]}/${m[2]}` : '';
}

/** "v1.10.2-beta" → [1,10,2] */
export const verParts = v => (String(v || '').match(/\d+(\.\d+)*/)?.[0] || '0').split('.').map(Number);
export function cmpVer(a, b) {
  const x = verParts(a), y = verParts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}

const gh = async path => {
  const r = await fetch('https://api.github.com/repos/' + path, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (r.status === 404) return null;
  if (r.status === 403) throw new Error('GitHub is rate-limiting requests. Try again in an hour.');
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  return r.json();
};

const FLAVOUR = () => /\bEdg\//.test(navigator.userAgent) ? 'edge' : /firefox/i.test(navigator.userAgent) ? 'firefox' : 'chrome';

/** latest.json, attached to every GitHub release by release.yml: no API rate limit, one small file. */
async function latestJson(repo) {
  const r = await fetch(`https://github.com/${repo}/releases/latest/download/latest.json`, { cache: 'no-store' }).catch(() => null);
  if (!r?.ok) return null;
  const j = await r.json().catch(() => null);
  if (!j?.version) return null;
  const a = j.assets || {};
  return { version: verParts(j.version).join('.'), tag: j.tag, name: `Snag ${j.version}`, notes: String(j.notes || '').slice(0, 4000), date: j.date,
           page: j.page || `https://github.com/${repo}/releases/latest`, zip: a[FLAVOUR()] || a.chrome || '', zipSize: 0 };
}

/** Latest published release: latest.json, else the GitHub API (falls back to the newest tag when the repo has no releases). */
export async function latestRelease(repo) {
  repo = parseRepo(repo);
  if (!repo) throw new Error('Set the GitHub repo first, like owner/snag.');
  const quick = await latestJson(repo);
  if (quick) return quick;
  const rel = await gh(`${repo}/releases/latest`);
  if (rel) {
    // releases carry one package per browser; the self-updater takes the GitHub build for this browser
    // (snag-edge-<v>.zip on Edge, snag-chrome-<v>.zip everywhere else)
    const zips = (rel.assets || []).filter(a => /\.zip$/i.test(a.name));
    const flavour = FLAVOUR() === 'edge' ? 'edge' : 'chrome';
    const pick = f => zips.find(a => new RegExp(`^snag-${f}-\\d`, 'i').test(a.name));
    const asset = pick(flavour) || pick('chrome') || zips.find(a => !/webstore|edge|firefox|opera|source/i.test(a.name));
    return {
      version: verParts(rel.tag_name || rel.name).join('.'), tag: rel.tag_name, name: rel.name || rel.tag_name,
      notes: (rel.body || '').slice(0, 4000), date: rel.published_at, page: rel.html_url,
      zip: asset?.browser_download_url || rel.zipball_url, zipSize: asset?.size || 0,
    };
  }
  const tags = await gh(`${repo}/tags?per_page=30`);
  if (!tags?.length) throw new Error(tags === null ? `Couldn't find github.com/${repo}. Check the name and that it's public.` : 'That repo has no releases yet.');
  const t = tags.filter(t => /\d/.test(t.name)).sort((a, b) => cmpVer(b.name, a.name))[0] || tags[0];
  return { version: verParts(t.name).join('.'), tag: t.name, name: t.name, notes: '', date: '', page: `https://github.com/${repo}/releases/tag/${t.name}`, zip: t.zipball_url, zipSize: 0 };
}

/** Check and save the result in storage.local.update; returns it. */
export async function checkForUpdate(repo) {
  const current = chrome.runtime.getManifest().version;
  const prev = (await chrome.storage.local.get('update')).update || {};
  let res;
  try {
    const rel = await latestRelease(repo);
    res = { ...prev, repo: parseRepo(repo), current, latest: rel, newer: cmpVer(rel.version, current) > 0, checkedAt: Date.now(), error: '' };
  } catch (e) {
    res = { ...prev, repo: parseRepo(repo), current, checkedAt: Date.now(), error: e.message || String(e) };
  }
  if (res.latest && cmpVer(res.latest.version, current) <= 0) res.newer = false;
  await chrome.storage.local.set({ update: res });
  return res;
}
