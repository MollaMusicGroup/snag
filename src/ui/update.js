/*! Snag — Media Downloader · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */
import { unzipSync, strFromU8 } from '../lib/fflate.js';
import { getSettings } from '../shared.js';
import { checkForUpdate, cmpVer, parseRepo } from '../update.js';
import { getHandle, setHandle } from '../fsdir.js';

const $ = s => document.querySelector(s);
const me = chrome.runtime.getManifest();
const HANDLE = 'self';
let state = null, folder = null, unpacked = true;

(() => { let p = 'system'; try { p = localStorage.getItem('snag-theme') || 'system'; } catch {}
  document.documentElement.dataset.theme = p === 'light' || p === 'dark' ? p : (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'); })();

const showError = msg => { $('#u-error').hidden = !msg; $('#u-error').textContent = msg || ''; };

async function load(force) {
  showError('');
  const settings = await getSettings();
  try { unpacked = (await chrome.management.getSelf()).installType === 'development'; } catch { unpacked = !me.update_url; }
  if (!parseRepo(settings.updateRepo)) {
    $('#u-title').textContent = 'Updates are off';
    $('#u-sub').textContent = 'Add the GitHub repo in Settings → About → Updates first.';
    $('#u-steps').hidden = $('#u-notes-card').hidden = $('#u-packed').hidden = true;
    return;
  }
  state = (await chrome.storage.local.get('update')).update;
  if (force || !state?.latest || state.repo !== parseRepo(settings.updateRepo) || Date.now() - (state.checkedAt || 0) > 10 * 60e3) {
    $('#u-sub').textContent = 'Checking GitHub…';
    state = await checkForUpdate(settings.updateRepo);
  }
  render();
}

function render() {
  const rel = state?.latest;
  if (state?.error && !rel) { $('#u-title').textContent = "Couldn't check for updates"; $('#u-sub').textContent = `You have Snag ${me.version}.`; showError(state.error); return; }
  const newer = rel && cmpVer(rel.version, me.version) > 0;
  $('#u-title').textContent = newer ? `Snag ${rel.version} is ready` : "You're up to date";
  $('#u-sub').textContent = newer ? `You have ${me.version}. Released ${rel.date ? new Date(rel.date).toLocaleDateString() : 'recently'}.` : `Snag ${me.version} is the latest release.`;
  $('#u-notes-card').hidden = !newer;
  if (rel) {
    $('#u-new').textContent = rel.version;
    $('#u-notes').textContent = rel.notes || 'No release notes.';
    $('#u-page').href = rel.page;
    $('#u-download').href = rel.zip;
  }
  $('#u-packed').hidden = !newer || unpacked;
  $('#u-steps').hidden = !newer || !unpacked;
  paintSteps();
}

async function paintSteps() {
  folder ||= await getHandle(HANDLE);
  const perm = folder ? await folder.queryPermission({ mode: 'readwrite' }).catch(() => 'denied') : 'missing';
  const ok = !!folder;
  $('#st-folder').classList.toggle('done', ok);
  $('#st-folder-text').textContent = ok
    ? `Using the folder “${folder.name}”.${perm === 'granted' ? '' : ' Chrome asks to confirm access when you install.'}`
    : 'Pick the folder you chose in “Load unpacked”. Snag asks once and remembers it.';
  $('#btn-folder').textContent = ok ? 'Choose a different folder' : "Choose Snag's folder";
  $('#btn-install').disabled = !ok;
}

/** Check a folder really is this Snag install. */
async function verifyFolder(dir) {
  let m;
  try { m = JSON.parse(await (await (await dir.getFileHandle('manifest.json')).getFile()).text()); }
  catch { throw new Error(`“${dir.name}” has no manifest.json. Pick the folder that holds Snag's files.`); }
  if ((m.short_name || m.name) !== (me.short_name || me.name)) throw new Error(`“${dir.name}” holds a different extension (${m.name}).`);
  if (m.version !== me.version) throw new Error(`“${dir.name}” holds Snag ${m.version}, but the running copy is ${me.version}. Pick the folder Chrome loads Snag from.`);
}

$('#btn-folder').onclick = async () => {
  showError('');
  try {
    const dir = await showDirectoryPicker({ id: 'snag-self', mode: 'readwrite' });
    await verifyFolder(dir);
    await setHandle(HANDLE, dir);
    folder = dir;
  } catch (e) { if (e.name !== 'AbortError') showError(e.message); }
  paintSteps();
};

const meter = p => { $('#u-meter').hidden = false; $('#u-meter i').style.width = Math.round(p * 100) + '%'; };

async function download(url, size) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`Download failed (${r.status}).`);
  const total = Number(r.headers.get('content-length')) || size || 0;
  const reader = r.body.getReader(); const parts = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    parts.push(value); got += value.length;
    $('#st-install-text').textContent = `Downloading… ${(got / 1048576).toFixed(1)} MB${total ? ` of ${(total / 1048576).toFixed(1)} MB` : ''}`;
    if (total) meter(.7 * got / total);
  }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

$('#btn-install').onclick = async () => {
  showError('');
  const btn = $('#btn-install'); btn.disabled = true; $('#btn-folder').disabled = true;
  try {
    if (await folder.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('Snag needs permission to write to its folder.');
    await verifyFolder(folder);
    const zip = await download(state.latest.zip, state.latest.zipSize);
    $('#st-install-text').textContent = 'Unpacking…';
    const files = unzipSync(zip);
    // the release may be wrapped in a top folder (GitHub source zips always are)
    const manPath = Object.keys(files).filter(p => /(^|\/)manifest\.json$/.test(p)).sort((a, b) => a.split('/').length - b.split('/').length)[0];
    if (!manPath) throw new Error("The release doesn't contain manifest.json.");
    const root = manPath.slice(0, -'manifest.json'.length);
    const newMan = JSON.parse(strFromU8(files[manPath]));
    if ((newMan.short_name || newMan.name) !== (me.short_name || me.name)) throw new Error(`The release is a different extension (${newMan.name}).`);
    const list = Object.keys(files).filter(p => p.startsWith(root) && !p.endsWith('/') && p !== manPath)
      .map(p => p.slice(root.length)).filter(p => p && !p.split('/').some(seg => seg === '..' || seg === '' || seg === '.'));
    list.push('manifest.json');                 // last, so a half-written update never looks complete
    let n = 0;
    for (const rel of list) {
      const parts = rel.split('/'); let d = folder;
      for (const seg of parts.slice(0, -1)) d = await d.getDirectoryHandle(seg, { create: true });
      const w = await (await d.getFileHandle(parts.at(-1), { create: true })).createWritable();
      await w.write(files[root + rel]); await w.close();
      n++; meter(.7 + .3 * n / list.length);
      $('#st-install-text').textContent = `Writing files… ${n} of ${list.length}`;
    }
    $('#st-install').classList.add('done');
    $('#st-install-text').textContent = `Installed ${newMan.version}. Restarting Snag…`;
    await chrome.storage.local.set({ update: { ...state, newer: false } });
    setTimeout(() => chrome.runtime.reload(), 800);
  } catch (e) {
    showError(e.message || String(e));
    $('#st-install-text').textContent = 'Nothing was changed if the error came before “Writing files”. Try again.';
    btn.disabled = false; $('#btn-folder').disabled = false;
  }
};

$('#btn-recheck').onclick = () => load(true);
load(false);
