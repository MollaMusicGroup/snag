/*! Snag — Media Downloader · © 2026 Molla Music Group. All rights reserved. Built by Molla Music Group. */
// Persist a FileSystemDirectoryHandle (picked via showDirectoryPicker) in IndexedDB.
const DB = 'snag', STORE = 'handles', KEY = 'dir';

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
}
export const getDirHandle = () => tx('readonly', s => s.get(KEY)).catch(() => null);
export const setDirHandle = h => tx('readwrite', s => s.put(h, KEY));
export const clearDirHandle = () => tx('readwrite', s => s.delete(KEY));
// other saved handles (e.g. Snag's own folder for self-updates)
export const getHandle = key => tx('readonly', s => s.get(key)).catch(() => null);
export const setHandle = (key, h) => tx('readwrite', s => s.put(h, key));
export const clearHandle = key => tx('readwrite', s => s.delete(key));

export async function dirPermission(handle, request = false) {
  if (!handle) return 'missing';
  const opts = { mode: 'readwrite' };
  let p = await handle.queryPermission(opts);
  if (p !== 'granted' && request) p = await handle.requestPermission(opts);
  return p;
}

export async function uniqueFile(dir, subfolder, base, ext) {
  let d = dir;
  for (const part of (subfolder || '').split('/').filter(Boolean)) d = await d.getDirectoryHandle(part, { create: true });
  for (let i = 0; i < 1000; i++) {
    const name = i ? `${base} (${i}).${ext}` : `${base}.${ext}`;
    try { await d.getFileHandle(name); } catch { return { handle: await d.getFileHandle(name, { create: true }), name }; }
  }
  throw new Error('Could not create file');
}
