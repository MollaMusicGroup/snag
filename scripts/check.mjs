#!/usr/bin/env node
// Syntax-checks every first-party script in src/ (third-party code in src/lib is skipped).
import { readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, relative } from 'node:path';
const SRC = new URL('../src/', import.meta.url).pathname;
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (relative(SRC, p) !== 'lib') walk(p); } else if (p.endsWith('.js')) files.push(p); } })(SRC);
let bad = 0;
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', '--input-type=module'], { input: (await import('node:fs')).readFileSync(f), stdio: ['pipe', 'ignore', 'pipe'] }); }
  catch {
    try { execFileSync(process.execPath, ['--check', f], { stdio: ['ignore', 'ignore', 'pipe'] }); }   // classic scripts (content scripts)
    catch (e) { bad++; console.error(`✗ ${relative(SRC, f)}\n${e.stderr}`); }
  }
}
console.log(bad ? `${bad} file(s) failed` : `✓ ${files.length} files OK`);
process.exit(bad ? 1 : 0);
