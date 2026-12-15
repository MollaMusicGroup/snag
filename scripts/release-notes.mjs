#!/usr/bin/env node
// Prints the CHANGELOG.md section for a version: node scripts/release-notes.mjs 1.9.0
import { readFileSync } from 'node:fs';
const version = process.argv[2];
if (!version) { console.error('usage: release-notes.mjs <version>'); process.exit(2); }
const lines = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8').split('\n');
const start = lines.findIndex(l => new RegExp(`^## \\[?${version.replace(/\./g, '\\.')}\\]?(\\s|$)`).test(l));
if (start < 0) { console.error(`CHANGELOG.md has no "## ${version}" section`); process.exit(1); }
const end = lines.findIndex((l, i) => i > start && /^## /.test(l));
process.stdout.write(lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim() + '\n\n---\n\nSnag is for media you have the right to keep: your own, public-domain or openly licensed, or shared with permission. Don\'t use it to copy or share copyrighted work without the rights holder\'s permission. [Responsible use](https://snag.mollamusic.co/use/)\n');
