// ui.js: the small pieces every screen is built from. Text is always set as text, never as HTML.

function make(el, props, kids) {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.setAttribute('class', v);
    else if (k === 'value') el.value = v;
    else if (k === 'css') for (const [name, value] of Object.entries(v)) el.style.setProperty(name, value);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x != null && x !== false));
  return el;
}
export const h = (tag, props, ...kids) => make(document.createElement(tag), props, kids);
export const s = (tag, props, ...kids) => make(document.createElementNS('http://www.w3.org/2000/svg', tag), props, kids);
export const $ = (id) => document.getElementById(id);
// What scrolls: on a wide screen the page inside the window, so that the menu beside it stands still. On a phone the window.
export const isWide = () => innerWidth >= 900;
export const scroller = () => (isWide() ? $('app') : document.scrollingElement);

const ICONS = {
  board: 'M3 3h7v9H3zM13 3h6v5h-6zM13 11h6v8h-6zM3 15h7v4H3z',
  goals: 'M4 5h14M4 11h14M4 17h9',
  charts: 'M4 18V9M11 18V4M18 18v-6',
  orbit: 'M11 3a8 8 0 1 0 8 8M11 7a4 4 0 1 0 4 4M18.5 5.5h.01',
  settings: 'M4 6h8M16 6h2M4 16h2M10 16h8M14 3v6M8 13v6',
  close: 'M5 5l12 12M17 5L5 17',
  plus: 'M11 4v14M4 11h14',
  check: 'M4 12l5 5L18 6',
  back: 'M13 5l-6 6 6 6',
  down: 'M6 9l5 5 5-5',
  more: 'M4.5 11h.01M11 11h.01M17.5 11h.01',
  next: 'M9 5l6 6-6 6',
  search: 'M9.5 16a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM14.3 14.3L19 19',
  filter: 'M3 6h16M6 11h10M9 16h4',
  sort: 'M7 4v14M3.5 14.5L7 18l3.5-3.5M15 18V4M11.5 7.5L15 4l3.5 3.5',
  hide: 'M2.5 11S5.5 5.5 11 5.5 19.5 11 19.5 11 16.5 16.5 11 16.5 2.5 11 2.5 11zM4.5 17.5l13-13',
};
export const icon = (name, size = 22) => s('svg', { 'aria-hidden': 'true', width: size, height: size, viewBox: '0 0 22 22', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, s('path', { d: ICONS[name] }));

// ---------- numbers and dates ----------

export const num = (n, digits = 1) => n.toLocaleString(undefined, { maximumFractionDigits: digits });
export const pct = (n) => `${Math.floor(n * 100 + 1e-9)}%`;
const money = (unit) => /^[$€£]/.test(unit ?? '');
// "148", or "$3,900" for goals counted in money.
export const amount = (n, unit) => (money(unit) ? `${n < 0 ? '−' : ''}${unit[0]}${num(Math.abs(n), 2)}` : num(n, 2));
const one = (n, unit) => (n === 1 && /[^s]s$/.test(unit) ? unit.slice(0, -1) : unit);
export const withUnit = (n, unit) => (money(unit) || !unit ? amount(n, unit) : `${amount(n, unit)}${unit === '%' ? '' : ' '}${one(n, unit)}`);
const parse = (iso) => new Date(`${iso}T12:00:00`);
export const date = (iso, more = {}) => parse(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...more });
export const moment = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: 'numeric', minute: '2-digit' });
export const MONTHS = Array.from({ length: 12 }, (_, i) => parse(`2027-${String(i + 1).padStart(2, '0')}-01`).toLocaleDateString(undefined, { month: 'short' }));

// ---------- forms ----------

export const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', {}, hint));
export const options = (list, chosen) => list.map(([value, label]) => h('option', { value, selected: value === chosen }, label));
// A row of choices where one is picked. Real radio buttons, so arrow keys work.
export const choice = (name, list, chosen, onpick) => h('div', { class: 'choice', role: 'radiogroup', 'aria-label': name },
  list.map(([value, label]) => h('label', {}, h('input', { type: 'radio', name, value, checked: value === chosen, onchange: () => onpick?.(value) }), h('span', {}, label))));

// ---------- dialogs ----------

// The mark from the app icon beside the name.
export const brand = () => h('span', { class: 'brand', role: 'img', 'aria-label': 'Resolutions' }, h('img', { src: 'icons/icon-192.png', alt: '', width: 36, height: 36 }), h('span', { 'aria-hidden': 'true' }, 'Resolutions'));

const dialog = () => $('dialog');
export const closeDialog = () => dialog().close();
export function showDialog(title, sub, ...body) {
  dialog().replaceChildren(
    h('header', { class: 'dhead' }, h('div', {}, sub && h('p', { class: 'muted' }, sub), h('h2', { id: 'dtitle' }, title)),
      h('button', { type: 'button', class: 'icon', 'aria-label': 'Close', onclick: closeDialog }, icon('close', 18))),
    ...body.flat(3).filter(Boolean));
  dialog().className = '';
  if (!dialog().open) dialog().showModal();
  dialog().scrollTop = 0;
}
// onsave gets the form's values, and returns a problem to show, or nothing when it worked.
export function formDialog(title, sub, body, { save = 'Save', onsave, extra }) {
  const error = h('p', { class: 'error', role: 'alert' });
  const form = h('form', {
    oninput: () => { error.textContent = ''; },
    onsubmit: async (e) => {
      e.preventDefault();
      const problem = await onsave(new FormData(form));
      if (problem) error.textContent = problem;
      else closeDialog();
    },
  }, body, error, h('div', { class: 'actions' }, h('button', { class: 'btn primary big' }, save), extra));
  showDialog(title, sub, form);
  return form;
}
// Deleting takes a second press on the same button.
export const removeButton = (label, question, remove) => {
  let armed = false;
  return h('button', { type: 'button', class: 'btn danger', onclick: (e) => {
    if (armed) return remove();
    armed = true;
    e.currentTarget.textContent = question;
  } }, label);
};

// ---------- menus ----------
// A button that opens a short list. items() gives { label, note, checked, danger, run }, and anything false is left out.
export const menuIsOpen = () => Boolean(document.querySelector('.menu'));
export function menuButton({ label, cls, content, items }) {
  const wrap = h('div', { class: 'menuwrap' });
  const button = h('button', { type: 'button', class: cls, 'aria-label': label, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => (wrap.querySelector('.menu') ? close(true) : open()) }, content);
  const outside = (e) => { if (!wrap.contains(e.target)) close(); };
  const close = (back) => {
    document.removeEventListener('pointerdown', outside, true);
    wrap.querySelector('.menu')?.remove();
    button.setAttribute('aria-expanded', 'false');
    if (back) button.focus();
  };
  const open = () => {
    const list = items().filter(Boolean);
    const checks = list.some((i) => i.checked != null);
    const menu = h('div', { class: 'menu', role: 'menu', 'aria-label': label }, list.map((i) => h('button', { type: 'button', role: checks ? 'menuitemradio' : 'menuitem', 'aria-checked': checks ? String(Boolean(i.checked)) : null, class: i.danger ? 'danger' : null, onclick: () => { close(true); i.run(); } },
      h('span', {}, i.label), i.note && h('small', {}, i.note), i.checked && icon('check', 16))));
    wrap.append(menu);
    button.setAttribute('aria-expanded', 'true');
    if (menu.getBoundingClientRect().bottom > innerHeight - 70) menu.classList.add('up');
    (menu.querySelector('[aria-checked="true"]') ?? menu.firstChild).focus({ preventScroll: true });
    document.addEventListener('pointerdown', outside, true);
  };
  wrap.addEventListener('keydown', (e) => {
    const all = [...wrap.querySelectorAll('.menu > *')];
    if (!all.length) return;
    const at = all.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? all.length - 1 : at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (e.key === 'Escape') close(true);
    else if (to != null) all[(to + all.length) % all.length].focus();
    else if (e.key === 'Tab') return close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  wrap.append(button);
  return wrap;
}

// ---------- short messages at the bottom ----------

let toastTimer;
export function toast(text, undo, ms = undo ? 8000 : 4000) {
  const el = $('toast');
  el.replaceChildren(h('span', {}, text), undo ? h('button', { onclick: () => { el.hidden = true; undo(); } }, 'Undo') : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), ms);
}

// ---------- chart labels: anything with data-tip shows it on hover, focus or tap ----------

// While the page scrolls, things pass under a still pointer. That is not someone pointing at them.
let scrolledAt = 0;
export const isScrolling = () => Date.now() - scrolledAt < 200;
const showTip = (e) => {
  if (e.type === 'pointerover' && isScrolling()) return;
  const at = e.target.closest?.('[data-tip]');
  const tip = $('tip');
  tip.hidden = !at;
  if (!at) return;
  tip.textContent = at.dataset.tip;
  const r = at.getBoundingClientRect();
  const w = tip.offsetWidth;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  const top = Math.max(r.top, 0) - tip.offsetHeight - 6;
  tip.style.top = `${top < 8 ? r.bottom + 6 : top}px`;
};
for (const type of ['pointerover', 'focusin', 'pointerdown']) document.addEventListener(type, showTip);
// At the top or the bottom the page stands still, but the fingers may still be moving.
for (const type of ['wheel', 'touchmove']) addEventListener(type, () => { scrolledAt = Date.now(); }, { passive: true, capture: true });
addEventListener('scroll', () => { scrolledAt = Date.now(); if (!$('tip').hidden) $('tip').hidden = true; }, { passive: true, capture: true });

// ---------- drag and drop ----------
// Works with a mouse, a finger, and the arrow keys. Items are children of a list element, and move between any of the
// lists given. ondrop(list, ids) is called for every list whose order changed.

export const drag = { active: false };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const idsOf = (list) => [...list.children].filter((c) => c.dataset.id).map((c) => c.dataset.id);

export function sortable(lists, { handle, ondrop }) {
  const items = () => lists.flatMap((l) => [...l.children].filter((c) => c.dataset.id));
  // Everything that shifts slides to its new place.
  const move = (change, except) => {
    const before = new Map(items().map((i) => [i, i.getBoundingClientRect()]));
    change();
    if (calm()) return;
    for (const [i, a] of before) {
      if (i === except) continue;
      const b = i.getBoundingClientRect();
      if (a.left !== b.left || a.top !== b.top) i.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    }
  };
  const finish = (before) => lists.forEach((l, i) => {
    const ids = idsOf(l);
    if (ids.join() !== before[i].join()) ondrop(l, ids);
  });

  for (const list of lists) {
    list.addEventListener('keydown', (e) => {
      const grip = e.target.closest(handle);
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (!grip || !step) return;
      const item = grip.closest('[data-id]');
      // A list can hold others, each with items of its own.
      if (item.parentElement !== list) return;
      const all = [...item.parentElement.children].filter((c) => c.dataset.id);
      const other = all[all.indexOf(item) + step];
      if (!other) return;
      e.preventDefault();
      const before = lists.map(idsOf);
      drag.active = true;
      move(() => (step < 0 ? other.before(item) : other.after(item)));
      grip.focus();
      drag.active = false;
      const id = item.dataset.id;
      finish(before);
      document.querySelector(`[data-id="${CSS.escape(id)}"] ${handle}`)?.focus();
    });

    list.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest(handle);
      if (!grip || e.button) return;
      const item = grip.closest('[data-id]');
      if (item.parentElement !== list) return;
      const from = { x: e.clientX, y: e.clientY };
      const before = lists.map(idsOf);
      let point = from;
      let hold = null;
      let over = null;
      let frame = 0;
      grip.setPointerCapture(e.pointerId);

      const place = () => {
        item.style.transform = '';
        const r = item.getBoundingClientRect();
        item.style.transform = `translate(${point.x - hold.x - r.left}px, ${point.y - hold.y - r.top}px)`;
      };
      const look = () => {
        const under = document.elementsFromPoint(point.x, point.y);
        const target = under.map((u) => u.closest('[data-id]')).find((t) => t && t !== item && lists.includes(t.parentElement));
        const empty = !target && lists.find((l) => under.includes(l) && l !== item.parentElement);
        if (empty) move(() => empty.append(item), item);
        else if (target && target !== over) {
          const after = target.parentElement === item.parentElement && item.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING;
          move(() => (after ? target.after(item) : target.before(item)), item);
        }
        over = target ?? null;
      };
      const tick = () => {
        const edge = 70;
        const speed = point.y < edge ? point.y - edge : point.y > innerHeight - edge ? point.y - innerHeight + edge : 0;
        if (speed) {
          scroller().scrollBy(0, speed / 5);
          place();
        }
        frame = requestAnimationFrame(tick);
      };
      const onmove = (m) => {
        point = { x: m.clientX, y: m.clientY };
        if (!hold) {
          if (Math.hypot(point.x - from.x, point.y - from.y) < 6) return;
          const r = item.getBoundingClientRect();
          hold = { x: from.x - r.left, y: from.y - r.top };
          drag.active = true;
          item.classList.add('dragging');
          frame = requestAnimationFrame(tick);
        }
        look();
        place();
      };
      const end = () => {
        for (const [type, f] of heard) removeEventListener(type, f, true);
        cancelAnimationFrame(frame);
        if (!hold) return;
        // The press that ends a drag should not also open the item's options.
        grip.addEventListener('click', (c) => { c.stopImmediatePropagation(); c.preventDefault(); }, { capture: true, once: true });
        item.classList.remove('dragging');
        item.style.transform = '';
        setTimeout(() => {
          drag.active = false;
          finish(before);
        });
      };
      // Moving an item to another list lets go of the pointer, so the whole window listens.
      const mine = (f) => (m) => { if (m.pointerId === e.pointerId) f(m); };
      const heard = [['pointermove', mine(onmove)], ['pointerup', mine(end)], ['pointercancel', mine(end)]];
      for (const [type, f] of heard) addEventListener(type, f, true);
    });
  }
}
export const grip = (label, onclick) => h('button', { type: 'button', class: 'grip', 'aria-label': label, title: 'Drag to move', onclick },
  s('svg', { 'aria-hidden': 'true', width: 12, height: 18, viewBox: '0 0 12 18', fill: 'currentColor' }, [3, 9, 15].flatMap((y) => [3, 9].map((x) => s('circle', { cx: x, cy: y, r: 1.6 })))));
