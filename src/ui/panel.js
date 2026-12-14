import { getSettings, saveSettings, formatBytes, formatDuration, applyTemplate, sanitizeFolder, folderFor } from '../shared.js';
import { getDirHandle, setDirHandle, clearDirHandle, dirPermission } from '../fsdir.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const send = msg => chrome.runtime.sendMessage(msg);
const mode = new URLSearchParams(location.search).get('mode') || 'popup';
document.body.classList.add('mode-' + mode);

let settings, tabId, windowId, media = [], jobs = [], dirHandle = null;
const openCards = new Set();
const live = new Map(); // downloadId -> {bytes, t, speed}

function toast(t) {
  const el = $('#toast'); el.textContent = t; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 1800);
}

/* ───────────── navigation ───────────── */
function show(view) {
  $$('.tab').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
}
$$('.tab').forEach(b => b.onclick = () => show(b.dataset.view));
$('#btn-side').onclick = async () => {
  try { await chrome.sidePanel.open({ windowId }); window.close(); } catch (e) { toast('Side panel unavailable'); }
};

/* ───────────── media list ───────────── */
async function currentTab() {
  if (mode === 'tab') {
    const id = Number(new URLSearchParams(location.search).get('tab'));
    if (id) return chrome.tabs.get(id).catch(() => null);
  }
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return t;
}

async function loadMedia() {
  const t = await currentTab();
  if (!t) return;
  tabId = t.id; windowId = t.windowId;
  $('#page-title').textContent = t.title || t.url || '';
  $('#page-fav').src = t.favIconUrl || '../icons/icon16.png';
  media = (await send({ type: 'getMedia', tabId })) || [];
  renderMedia();
}

function visibleMedia() {
  const min = (settings.minSizeKB || 0) * 1024;
  return media.filter(m => !m.hidden && (m.kind === 'hls' || !m.size || m.size >= min))
    .sort((a, b) => (b.kind === 'hls') - (a.kind === 'hls') || (b.size || 0) - (a.size || 0));
}

function badgeFor(m) {
  if (m.live) return ['LIVE', 'live'];
  if (m.kind === 'hls') return ['HLS', 'hls'];
  if (m.isAudio) return [m.ext.toUpperCase(), 'audio'];
  return [m.ext.toUpperCase(), ''];
}

function sizeHtml(bytes, approx) {
  return bytes ? `<span class="size">${formatBytes(bytes, { approx })}</span>` : `<span class="unknown">Size unknown</span>`;
}

function selectedVariant(m, card) {
  const v = card?.querySelector('.q')?.value;
  if (!v) return { variant: m.variants?.[0] };
  if (v.startsWith('audio:')) return { audioOnly: m.audioOnly.find(a => a.url === v.slice(6)) };
  return { variant: m.variants.find(x => x.url === v) };
}

function renderMedia() {
  const list = $('#media-list');
  const items = visibleMedia();
  $('#media-empty').hidden = items.length > 0;
  $('#btn-all').hidden = items.length < 2;
  const pill = $('#cnt-media'); pill.textContent = items.length; pill.hidden = !items.length;

  // keep existing cards (preserve inputs the user is typing into)
  const keep = new Set(items.map(i => i.id));
  $$('.media', list).forEach(c => { if (!keep.has(c.dataset.id)) c.remove(); });

  items.forEach((m, idx) => {
    let card = list.querySelector(`.media[data-id="${m.id}"]`);
    const isNew = !card;
    if (isNew) {
      card = $('#tpl-media').content.firstElementChild.cloneNode(true);
      card.dataset.id = m.id;
      wireMediaCard(card, m);
    }
    const [label, cls] = badgeFor(m);
    const b = $('.badge', card); b.textContent = label; b.className = 'badge ' + cls;
    $('.m-title', card).textContent = m.title || m.url.split('/').pop().split('?')[0];
    $('.m-title', card).title = m.url;

    const { variant, audioOnly } = selectedVariant(m, card);
    const meta = [];
    if (audioOnly) meta.push('Audio only');
    else if (variant?.label && variant.label !== 'Default') meta.push(variant.label);
    if (m.duration) meta.push(formatDuration(m.duration));
    if (m.live) meta.push('<span class="warn">● Live — records until you stop</span>');
    else if (m.kind === 'hls') meta.push(sizeHtml(audioOnly ? null : (variant?.estSize ?? m.size), true));
    else meta.push(sizeHtml(m.size, false));
    if (m.kind === 'hls' && m.variants?.length > 1) meta.push(`${m.variants.length} qualities`);
    if (m.drm) meta.push('<span class="warn">DRM protected</span>');
    $('.m-meta', card).innerHTML = meta.join('<span>·</span>');
    $('.dl', card).disabled = !!m.drm;

    if (isNew) {
      fillOptions(card, m);
      if (openCards.has(m.id)) toggleCard(card, true);
    }
    if (list.children[idx] !== card) list.insertBefore(card, list.children[idx] || null);
  });
}

function extFor(m, card) {
  if (m.kind !== 'hls') return m.ext;
  const { audioOnly } = selectedVariant(m, card);
  return audioOnly ? 'm4a' : settings.hlsToMp4 ? 'mp4' : 'ts';
}

function fillOptions(card, m) {
  const q = $('.q', card);
  if (m.kind === 'hls' && (m.variants.length > 1 || m.audioOnly?.length)) {
    q.innerHTML = '';
    m.variants.forEach(v => q.add(new Option(`${v.label}${v.estSize ? ' — ' + formatBytes(v.estSize, { approx: true }) : ''}${v.audioUrl ? ' (+ audio track)' : ''}`, v.url)));
    m.audioOnly?.forEach(a => q.add(new Option(`Audio only — ${a.label || 'track'}`, 'audio:' + a.url)));
  } else $('.q-wrap', card).hidden = true;

  const { variant } = selectedVariant(m, card);
  $('.fname', card).value = applyTemplate(settings.nameTemplate, { title: m.title, site: m.site, quality: variant?.label === 'Default' ? '' : variant?.label, ext: extFor(m, card) });
  $('.ext', card).textContent = '.' + extFor(m, card);
  $('.target', card).value = settings.target;
  $('.target', card).options[1].disabled = !dirHandle;
  if (!dirHandle && settings.target === 'disk') $('.target', card).value = 'downloads';
  $('.folder', card).value = folderFor(settings, m.site || '');
  syncFolderLabel(card);
}

function syncFolderLabel(card) {
  const t = $('.target', card).value;
  const wrap = $('.folder-wrap', card);
  wrap.hidden = t === 'ask';
  wrap.firstChild.textContent = t === 'disk' ? `Sub-folder inside “${dirHandle?.name || ''}”` : 'Sub-folder inside Downloads';
}

function toggleCard(card, force) {
  const open = force ?? $('.m-opts', card).hidden;
  $('.m-opts', card).hidden = !open;
  card.classList.toggle('open', open);
  open ? openCards.add(card.dataset.id) : openCards.delete(card.dataset.id);
}

function wireMediaCard(card, m0) {
  const item = () => media.find(x => x.id === card.dataset.id) || m0;
  $('.more', card).onclick = () => toggleCard(card);
  $('.q', card).onchange = () => {
    const m = item();
    $('.ext', card).textContent = '.' + extFor(m, card);
    const { variant, audioOnly } = selectedVariant(m, card);
    $('.fname', card).value = applyTemplate(settings.nameTemplate, { title: m.title, site: m.site, quality: audioOnly ? 'audio' : variant?.label, ext: extFor(m, card) });
    renderMedia();
  };
  $('.target', card).onchange = () => syncFolderLabel(card);
  $('.copy', card).onclick = async () => { await navigator.clipboard.writeText(item().url); toast('Link copied'); };
  $('.hide', card).onclick = async () => { await send({ type: 'hideMedia', tabId, id: item().id }); };
  const go = async (fromQuick) => {
    const m = item();
    const opened = !$('.m-opts', card).hidden;
    const { variant, audioOnly } = selectedVariant(m, card);
    const opts = fromQuick && !opened ? {} : {
      filename: $('.fname', card).value.trim(),
      folder: sanitizeFolder($('.folder', card).value),
      target: $('.target', card).value,
      variantUrl: variant?.url, audioOnlyUrl: audioOnly?.url
    };
    if (!(await ensureDiskAccess(opts.target || settings.target))) opts.target = 'downloads';
    const job = await send({ type: 'download', item: m, opts });
    if (job?.error) return toast(job.error);
    toast('Download started');
    if (opened) toggleCard(card, false);
  };
  $('.dl', card).onclick = () => go(true);
  $('.go', card).onclick = () => go(false);
}

async function ensureDiskAccess(target) {
  if (target !== 'disk') return true;
  if (!dirHandle) { toast('Choose a folder in Settings first'); return false; }
  try { return (await dirPermission(dirHandle, true)) === 'granted'; } catch { return false; }
}

$('#btn-clear').onclick = () => send({ type: 'clearMedia', tabId });
$('#btn-all').onclick = async () => {
  if (!(await ensureDiskAccess(settings.target))) { /* falls back to Downloads */ }
  for (const m of visibleMedia().filter(m => !m.drm && !m.live)) await send({ type: 'download', item: m, opts: {} });
  toast('All downloads started'); show('jobs');
};

/* ───────────── jobs ───────────── */
let jobFilter = 'all';
$$('#job-filter button').forEach(b => b.onclick = () => {
  jobFilter = b.dataset.f;
  $$('#job-filter button').forEach(x => x.classList.toggle('on', x === b));
  renderJobs();
});
$('#btn-clear-hist').onclick = () => send({ type: 'clearHistory' });

const ACTIVE = new Set(['queued', 'downloading', 'paused']);
const STATE_LABEL = { queued: 'Queued', downloading: 'Downloading', paused: 'Paused', done: 'Completed', error: 'Failed', cancelled: 'Cancelled' };

async function pollBrowserDownloads() {
  const ids = jobs.filter(j => ACTIVE.has(j.state) && j.downloadId != null && j.kind === 'file').map(j => j.downloadId);
  if (!ids.length) return;
  const now = performance.now();
  for (const id of ids) {
    const [d] = await chrome.downloads.search({ id });
    if (!d) continue;
    const prev = live.get(id);
    let speed = prev?.speed || 0;
    if (prev && now - prev.t > 300) {
      const inst = (d.bytesReceived - prev.bytes) / ((now - prev.t) / 1000);
      speed = speed ? speed * 0.6 + inst * 0.4 : inst;
    }
    live.set(id, { bytes: d.bytesReceived, t: now, speed, total: d.totalBytes > 0 ? d.totalBytes : null, paused: d.paused });
  }
  renderJobs();
}

function jobProgress(j) {
  const l = j.downloadId != null && j.kind === 'file' ? live.get(j.downloadId) : null;
  const received = l ? l.bytes : j.received || 0;
  const total = l ? (l.total ?? j.total) : j.total;
  const approx = l ? false : !!j.totalApprox && j.state !== 'done';
  const speed = j.state === 'downloading' ? (l ? l.speed : j.speed || 0) : 0;
  return { received, total, approx, speed };
}

function eta(sec) {
  if (!isFinite(sec) || sec <= 0) return '';
  if (sec < 60) return `${Math.ceil(sec)}s left`;
  if (sec < 3600) return `${Math.ceil(sec / 60)} min left`;
  return `${Math.floor(sec / 3600)}h ${Math.ceil((sec % 3600) / 60)}m left`;
}

function actionBtn(icon, title, fn) {
  const b = document.createElement('button');
  b.className = 'icon-btn'; b.title = title; b.setAttribute('aria-label', title);
  b.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16">${icon}</svg>`;
  b.onclick = fn; return b;
}
const IC = {
  pause: '<path fill="currentColor" d="M7 5h3v14H7zM14 5h3v14h-3z"/>',
  play: '<path fill="currentColor" d="M8 5v14l11-7z"/>',
  stop: '<rect fill="currentColor" x="6" y="6" width="12" height="12" rx="2"/>',
  x: '<path fill="none" stroke="currentColor" stroke-width="2" d="M6 6l12 12M18 6 6 18"/>',
  folder: '<path fill="none" stroke="currentColor" stroke-width="2" d="M3 6h6l2 2h10v11H3z"/>',
  open: '<path fill="none" stroke="currentColor" stroke-width="2" d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  retry: '<path fill="none" stroke="currentColor" stroke-width="2" d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4"/>',
  trash: '<path fill="none" stroke="currentColor" stroke-width="2" d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'
};

function renderJobs() {
  const list = $('#job-list');
  const activeN = jobs.filter(j => ACTIVE.has(j.state)).length;
  const pill = $('#cnt-jobs'); pill.textContent = activeN; pill.hidden = !activeN;
  const filtered = jobs.filter(j => jobFilter === 'all' || (jobFilter === 'active' && ACTIVE.has(j.state)) ||
    (jobFilter === 'done' && j.state === 'done') || (jobFilter === 'failed' && ['error', 'cancelled'].includes(j.state)));
  $('#jobs-empty').hidden = filtered.length > 0;

  const keep = new Set(filtered.map(j => j.id));
  $$('.job', list).forEach(c => { if (!keep.has(c.dataset.id)) c.remove(); });

  filtered.forEach((j, idx) => {
    let card = list.querySelector(`.job[data-id="${j.id}"]`);
    if (!card) { card = $('#tpl-job').content.firstElementChild.cloneNode(true); card.dataset.id = j.id; }
    card.className = 'card job ' + j.state;
    $('.fav', card).src = j.favicon || '../icons/icon16.png';
    $('.j-title', card).textContent = `${j.name}.${j.ext}`;
    $('.j-title', card).title = j.savedPath || `${j.folder ? j.folder + '/' : ''}${j.name}.${j.ext}`;

    const { received, total, approx, speed } = jobProgress(j);
    const where = j.target === 'disk' ? (j.savedPath ? j.savedPath.split('/').slice(0, -1).join('/') : (dirHandle?.name || 'Disk folder')) : (j.saveAs ? 'Chosen location' : 'Downloads' + (j.folder ? '/' + j.folder : ''));
    const phase = j.phase === 'audio' ? ' (audio track)' : j.phase === 'live' ? ' (recording live)' : '';
    $('.j-sub', card).innerHTML = `<span class="st ${j.state}">${STATE_LABEL[j.state] || j.state}${j.state === 'downloading' ? phase : ''}</span> · ${j.quality ? j.quality + ' · ' : ''}${escapeHtml(where)}${j.error ? ' · ' + escapeHtml(j.error) : ''}${j.note ? ' · ' + escapeHtml(j.note) : ''}`;

    const pct = total ? Math.min(100, (received / total) * 100) : 0;
    const bar = $('.bar', card);
    const indet = ACTIVE.has(j.state) && !total;
    bar.classList.toggle('indet', indet && j.state === 'downloading');
    $('.bar i', card).style.width = j.state === 'done' ? '100%' : pct + '%';

    const totalTxt = total ? formatBytes(total, { approx }) : 'Unknown';
    let bytes;
    if (j.state === 'done') bytes = `<b>${formatBytes(total || received)}</b>`;
    else bytes = `<b>${received ? formatBytes(received) : '0 B'}</b> of ${totalTxt}${total ? ` · ${pct.toFixed(pct < 10 ? 1 : 0)}%` : ''}`;
    if (j.segTotal && ACTIVE.has(j.state)) bytes += ` · ${j.segDone}/${j.segTotal} parts`;
    $('.j-bytes', card).innerHTML = bytes;
    let rate = '';
    if (j.state === 'downloading' && speed > 0) {
      rate = formatBytes(speed) + '/s';
      if (total && !j.live) rate += ' · ' + eta((total - received) / speed);
    } else if (j.state === 'done' && j.finishedAt && j.startedAt) {
      const secs = (j.finishedAt - j.startedAt) / 1000;
      rate = 'took ' + (secs < 1 ? '<1s' : secs < 60 ? Math.round(secs) + 's' : formatDuration(secs));
    }
    $('.j-rate', card).textContent = rate;

    const act = $('.j-actions', card);
    const sig = j.state + (j.live ? 'L' : '') + (j.downloadId ?? '');
    if (act.dataset.sig !== sig) {
      act.dataset.sig = sig; act.innerHTML = '';
      if (j.state === 'downloading' && j.live) act.append(actionBtn(IC.stop, 'Stop recording & save', () => send({ type: 'stopLive', jobId: j.id })));
      if (j.state === 'downloading') act.append(actionBtn(IC.pause, 'Pause', () => send({ type: 'pause', jobId: j.id })));
      if (j.state === 'paused') act.append(actionBtn(IC.play, 'Resume', () => send({ type: 'resume', jobId: j.id })));
      if (ACTIVE.has(j.state)) act.append(actionBtn(IC.x, 'Cancel', () => send({ type: 'cancel', jobId: j.id })));
      if (j.state === 'done' && j.downloadId != null) {
        act.append(actionBtn(IC.open, 'Open file', () => chrome.downloads.open(j.downloadId).catch(() => toast('File was moved or deleted'))));
        act.append(actionBtn(IC.folder, 'Show in folder', () => chrome.downloads.show(j.downloadId)));
      }
      if (['error', 'cancelled'].includes(j.state)) act.append(actionBtn(IC.retry, 'Retry', () => send({ type: 'retry', jobId: j.id })));
      if (!ACTIVE.has(j.state)) act.append(actionBtn(IC.trash, 'Remove from list', () => send({ type: 'removeJob', jobId: j.id })));
    }
    if (list.children[idx] !== card) list.insertBefore(card, list.children[idx] || null);
  });
}
const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function loadJobs() { jobs = (await chrome.storage.local.get('jobs')).jobs || []; renderJobs(); }

/* ───────────── settings ───────────── */
function renderSettings() {
  $('#s-template').value = settings.nameTemplate;
  $('#tpl-preview').textContent = applyTemplate(settings.nameTemplate, { title: 'Big Buck Bunny', site: 'example.com', quality: '1080p', ext: 'mp4' }) + '.mp4';
  $$('#s-target input').forEach(r => { r.checked = r.value === settings.target; r.disabled = r.value === 'disk' && !dirHandle; });
  $('#disk-name').textContent = dirHandle ? `📁 ${dirHandle.name}` : 'No folder chosen yet';
  $('#btn-unpick').hidden = !dirHandle;
  $('#btn-pick').textContent = dirHandle ? 'Change folder…' : 'Choose folder…';
  $('#s-folder').value = settings.folder;
  $('#s-mp4').checked = settings.hlsToMp4;
  $('#s-conc').value = settings.concurrency; $('#conc-val').textContent = settings.concurrency;
  $('#s-min').value = settings.minSizeKB;
  $('#s-notify').checked = settings.notify;
  const rules = $('#site-rules'); rules.innerHTML = '';
  settings.siteFolders.forEach((r, i) => {
    const el = document.createElement('div'); el.className = 'rule';
    el.innerHTML = `<span><b></b> → </span>`;
    el.querySelector('b').textContent = r.host; el.querySelector('span').append(r.folder || '(root)');
    el.append(actionBtn(IC.x, 'Remove', () => update({ siteFolders: settings.siteFolders.filter((_, k) => k !== i) })));
    rules.append(el);
  });
  $('#recent-folders').innerHTML = settings.recentFolders.map(f => `<option value="${escapeHtml(f)}">`).join('');
}
async function update(patch) { settings = await saveSettings(patch); renderSettings(); }

$('#s-template').oninput = e => update({ nameTemplate: e.target.value || '{title}' });
$$('#tpl-chips button').forEach(b => b.onclick = () => {
  const i = $('#s-template'); const v = i.value; const p = i.selectionStart ?? v.length;
  const sep = v && p === v.length && !/\s$/.test(v) ? ' - ' : '';
  update({ nameTemplate: v.slice(0, p) + sep + b.dataset.t + v.slice(p) });
});
$$('#s-target input').forEach(r => r.onchange = () => update({ target: r.value }));
$('#s-folder').onchange = e => update({ folder: sanitizeFolder(e.target.value) });
$('#s-mp4').onchange = e => update({ hlsToMp4: e.target.checked });
$('#s-conc').oninput = e => update({ concurrency: Number(e.target.value) });
$('#s-min').onchange = e => update({ minSizeKB: Math.max(0, Number(e.target.value) || 0) });
$('#s-notify').onchange = e => update({ notify: e.target.checked });
$('#btn-add-rule').onclick = () => {
  const host = $('#rule-host').value.trim().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  if (!host) return;
  update({ siteFolders: [...settings.siteFolders.filter(r => r.host !== host), { host, folder: sanitizeFolder($('#rule-folder').value) }] });
  $('#rule-host').value = $('#rule-folder').value = '';
};
$('#btn-pick').onclick = async () => {
  if (mode === 'popup') {
    // the system folder picker closes extension popups, so do it in a tab
    chrome.tabs.create({ url: chrome.runtime.getURL('ui/panel.html?mode=tab&view=settings&pick=1') });
    return window.close();
  }
  try {
    const h = await window.showDirectoryPicker({ id: 'snag', mode: 'readwrite', startIn: 'downloads' });
    await setDirHandle(h); dirHandle = h;
    await update({ target: 'disk', diskFolderName: h.name });
    toast(`Saving to “${h.name}”`);
  } catch (e) { if (e.name !== 'AbortError') toast(e.message); }
};
$('#btn-unpick').onclick = async () => { await clearDirHandle(); dirHandle = null; await update({ target: settings.target === 'disk' ? 'downloads' : settings.target, diskFolderName: '' }); };

/* ───────────── live updates ───────────── */
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'session' && ch['media:' + tabId]) { media = ch['media:' + tabId].newValue || []; renderMedia(); }
  if (area === 'local' && ch.jobs) { jobs = ch.jobs.newValue || []; renderJobs(); }
  if (area === 'local' && ch.settings) { settings = { ...settings, ...ch.settings.newValue }; }
});
if (mode !== 'tab') {
  chrome.tabs.onActivated.addListener(() => { openCards.clear(); $('#media-list').innerHTML = ''; loadMedia(); });
  chrome.tabs.onUpdated.addListener((id, info) => { if (id === tabId && (info.title || info.favIconUrl)) loadMedia(); });
}

(async () => {
  settings = await getSettings();
  dirHandle = await getDirHandle();
  renderSettings();
  await Promise.all([loadMedia(), loadJobs()]);
  const p = new URLSearchParams(location.search);
  if (p.get('view')) show(p.get('view'));
  else if (!visibleMedia().length && jobs.some(j => ACTIVE.has(j.state))) show('jobs');
  if (p.get('pick')) $('#btn-pick').focus();
  setInterval(pollBrowserDownloads, 1000);
  setInterval(() => { if (jobs.some(j => ACTIVE.has(j.state))) renderJobs(); }, 1000);
})();
