#!/usr/bin/env node
// Writes dist/latest.json, attached to every GitHub release. Installed copies of Snag read it from
// https://github.com/<repo>/releases/latest/download/latest.json to learn about new versions.
//   node scripts/latest-json.mjs <owner/repo> <tag>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const [repo, tag] = process.argv.slice(2);
if (!repo || !tag) { console.error('usage: latest-json.mjs <owner/repo> <tag>'); process.exit(2); }
const version = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url))).version;
const dist = new URL('../dist/', import.meta.url);
const dl = name => existsSync(new URL(name, dist)) ? `https://github.com/${repo}/releases/download/${tag}/${name}` : undefined;
let notes = '';
try { notes = execFileSync(process.execPath, [new URL('./release-notes.mjs', import.meta.url).pathname, version], { encoding: 'utf8' }); } catch {}

const json = {
  version, tag,
  date: new Date().toISOString(),
  page: `https://github.com/${repo}/releases/tag/${tag}`,
  notes: notes.trim().slice(0, 4000),
  assets: {
    chrome: dl(`snag-chrome-${version}.zip`),
    edge: dl(`snag-edge-${version}.zip`),
    firefox: dl(`snag-firefox-${version}.xpi`) || dl(`snag-firefox-${version}.zip`),
  },
};
writeFileSync(new URL('latest.json', dist), JSON.stringify(json, null, 2) + '\n');
console.log(`dist/latest.json → ${version} (${Object.entries(json.assets).filter(([, v]) => v).map(([k]) => k).join(', ')})`);
