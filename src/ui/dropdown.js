/*! Snag — Media Downloader · © 2026 Molla Music Group · SPDX-License-Identifier: GPL-3.0-or-later */
//
// Custom dropdowns. Every <select> in the panel stays in the page as the
// source of truth (value, options, change events), hidden, and gets a button +
// list drawn in Snag's own style next to it. Code that sets `select.value`,
// adds options or disables the select keeps working: the button follows.

const enhanced = new WeakMap();
// Static SVG only; built with DOMParser like the rest of the panel (no innerHTML).
const svg = str => new DOMParser().parseFromString(str, 'image/svg+xml').documentElement;
let open = null; // { sel, btn, menu, items, active }

const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
const indexDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
const disabledDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'disabled')
  || Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'disabled');

const chevron = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const tick = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function label(sel) {
  const o = sel.options[sel.selectedIndex];
  return o ? o.textContent : '';
}

function sync(sel) {
  const btn = enhanced.get(sel);
  if (!btn) return;
  btn.querySelector('.dd-value').textContent = label(sel);
  btn.disabled = sel.disabled;
  if (open?.sel === sel) render();
}

function enhance(sel) {
  if (enhanced.has(sel) || sel.multiple || sel.size > 1) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dd';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  const val = document.createElement('span');
  val.className = 'dd-value';
  btn.append(val, svg(chevron));
  const aria = sel.getAttribute('aria-label') || sel.closest('label')?.firstChild?.textContent?.trim();
  if (aria) btn.setAttribute('aria-label', aria);
  // Before the select, so a click on the surrounding <label> lands on the button.
  sel.before(btn);
  sel.classList.add('dd-native');
  sel.tabIndex = -1;
  sel.setAttribute('aria-hidden', 'true');
  enhanced.set(sel, btn);

  // Follow programmatic changes.
  Object.defineProperty(sel, 'value', {
    configurable: true,
    get() { return valueDesc.get.call(this); },
    set(v) { valueDesc.set.call(this, v); sync(this); }
  });
  Object.defineProperty(sel, 'selectedIndex', {
    configurable: true,
    get() { return indexDesc.get.call(this); },
    set(v) { indexDesc.set.call(this, v); sync(this); }
  });
  if (disabledDesc) Object.defineProperty(sel, 'disabled', {
    configurable: true,
    get() { return disabledDesc.get.call(this); },
    set(v) { disabledDesc.set.call(this, v); sync(this); }
  });
  new MutationObserver(() => sync(sel)).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected'] });
  sel.addEventListener('change', () => sync(sel));

  btn.addEventListener('click', e => { e.preventDefault(); open?.sel === sel ? close() : show(sel); });
  btn.addEventListener('keydown', e => {
    if (open?.sel === sel) return; // the menu handles keys while open
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(sel); }
  });
  sync(sel);
}

function choose(i) {
  const { sel } = open;
  close(true);
  if (i !== sel.selectedIndex) {
    indexDesc.set.call(sel, i);
    sync(sel);
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

function render() {
  const { sel, menu } = open;
  menu.textContent = '';
  open.items = [...sel.options].map((o, i) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.id = `dd-opt-${i}`;
    li.className = 'dd-item';
    const txt = document.createElement('span');
    txt.textContent = o.textContent;
    li.append(txt, svg(tick));
    li.setAttribute('aria-selected', String(i === sel.selectedIndex));
    if (o.disabled) li.setAttribute('aria-disabled', 'true');
    li.addEventListener('pointerenter', () => setActive(i, false));
    li.addEventListener('click', () => { if (!o.disabled) choose(i); });
    menu.append(li);
    return li;
  });
  setActive(open.active, true);
}

function setActive(i, scroll) {
  if (!open) return;
  open.active = i;
  open.items.forEach((li, j) => li.classList.toggle('active', j === i));
  const li = open.items[i];
  if (li) {
    open.menu.setAttribute('aria-activedescendant', li.id);
    if (scroll) li.scrollIntoView({ block: 'nearest' });
  }
}

function place() {
  const { btn, menu } = open;
  const r = btn.getBoundingClientRect();
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  const below = vh - r.bottom - 8, above = r.top - 8;
  menu.style.minWidth = `${r.width}px`;
  menu.style.maxWidth = `${Math.max(r.width, vw - 16)}px`;
  menu.style.maxHeight = '';
  const want = Math.min(menu.scrollHeight, 280);
  const up = want > below && above > below;
  menu.style.maxHeight = `${Math.max(120, Math.min(280, up ? above : below))}px`;
  menu.classList.toggle('up', up);
  menu.style.top = up ? '' : `${r.bottom + 4}px`;
  menu.style.bottom = up ? `${vh - r.top + 4}px` : '';
  const w = menu.offsetWidth;
  const rtl = getComputedStyle(btn).direction === 'rtl';
  let left = rtl ? r.right - w : r.left;
  left = Math.min(Math.max(8, left), vw - w - 8);
  menu.style.left = `${left}px`;
}

function next(from, step) {
  const n = open.items.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + step * k + n) % n;
    if (open.sel.options[i] && !open.sel.options[i].disabled) return i;
  }
  return from;
}

let typed = '', typedAt = 0;
function onKey(e) {
  if (!open) return;
  const { sel, items } = open;
  switch (e.key) {
    case 'Escape': e.preventDefault(); close(true); return;
    case 'Tab': close(); return;
    case 'ArrowDown': e.preventDefault(); setActive(next(open.active, 1), true); return;
    case 'ArrowUp': e.preventDefault(); setActive(next(open.active, -1), true); return;
    case 'Home': e.preventDefault(); setActive(next(-1, 1), true); return;
    case 'End': e.preventDefault(); setActive(next(items.length, -1), true); return;
    case 'Enter': case ' ':
      if (e.key === ' ' && typed && Date.now() - typedAt < 700) break;
      e.preventDefault(); choose(open.active); return;
  }
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const now = Date.now();
    typed = now - typedAt < 700 ? typed + e.key.toLowerCase() : e.key.toLowerCase();
    typedAt = now;
    const opts = [...sel.options];
    const hit = opts.findIndex((o, i) => i > open.active - (typed.length > 1 ? 1 : 0) && !o.disabled && o.textContent.trim().toLowerCase().startsWith(typed));
    const any = hit >= 0 ? hit : opts.findIndex(o => !o.disabled && o.textContent.trim().toLowerCase().startsWith(typed));
    if (any >= 0) { e.preventDefault(); setActive(any, true); }
  }
}

function onOutside(e) {
  if (!open) return;
  if (open.menu.contains(e.target) || open.btn.contains(e.target)) return;
  close();
}

function show(sel) {
  close();
  const btn = enhanced.get(sel);
  if (!btn || btn.disabled) return;
  const menu = document.createElement('ul');
  menu.className = 'dd-menu';
  menu.setAttribute('role', 'listbox');
  menu.tabIndex = -1;
  if (btn.getAttribute('aria-label')) menu.setAttribute('aria-label', btn.getAttribute('aria-label'));
  document.body.append(menu);
  open = { sel, btn, menu, items: [], active: Math.max(0, sel.selectedIndex) };
  render();
  place();
  btn.setAttribute('aria-expanded', 'true');
  btn.classList.add('open');
  menu.focus({ preventScroll: true });
  setActive(open.active, true);
  menu.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', onOutside, true);
  window.addEventListener('resize', close);
  window.addEventListener('blur', close);
  document.addEventListener('scroll', onScroll, true);
}

function onScroll(e) {
  if (open && !open.menu.contains(e.target)) close();
}

function close(refocus = false) {
  if (!open) return;
  const { btn, menu } = open;
  open = null;
  menu.remove();
  btn.setAttribute('aria-expanded', 'false');
  btn.classList.remove('open');
  document.removeEventListener('pointerdown', onOutside, true);
  window.removeEventListener('resize', close);
  window.removeEventListener('blur', close);
  document.removeEventListener('scroll', onScroll, true);
  if (refocus) btn.focus({ preventScroll: true });
}

export function enhanceSelects(root = document) {
  if (root instanceof HTMLSelectElement) return enhance(root);
  root.querySelectorAll?.('select').forEach(enhance);
}

// Cards are built from <template>s at runtime: enhance their selects as they appear.
export function watchSelects(root = document.body) {
  enhanceSelects(root);
  new MutationObserver(list => {
    for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) enhanceSelects(n);
  }).observe(root, { childList: true, subtree: true });
}
