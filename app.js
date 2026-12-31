// app.js: puts the screens together. The goal logic is in core.js, and saving and syncing in store.js.
import * as access from './access.js';
import { autoButton, boardScreen, headline, orbitScreen } from './board.js';
import { categoryRow } from './categories.js';
import { celebrate } from './celebrate.js';
import * as core from './core.js';
import { blockDialog } from './gallery.js';
import { gate } from './gate.js';
import { categoryDialog, goalDialog, goalScreen, goalsScreen } from './goals.js';
import { categoryEditor, notice, settingsScreen, shortcutsDialog } from './settings.js';
import { chartsScreen } from './insight.js';
import { journalScreen, weekDialog } from './month.js';
import { onNewVersion, whatsNew } from './news.js';
import { canRestart, freshDialog } from './plan.js';
import { app, on, readApps, save, scope, sync, today } from './store.js';
import { $, brand, date, drag, h, icon, isScrolling, isWide, menuButton, menuIsOpen, pct, scroller } from './ui.js';
import { catchUpDialog, updateDialog } from './update.js';

const NAV = { board: 'Board', goals: 'Goals', charts: 'Charts', orbit: 'Orbit', settings: 'Settings' };
let asked = !app.cfg; // whether a first sync was tried since opening

const place = () => {
  const [, name = '', more] = location.hash.split('/');
  if (name === 'journal') return { tab: 'charts', journal: true };
  return name === 'goal' ? { tab: 'goals', goal: decodeURIComponent(more ?? '') } : { tab: NAV[name] ? name : 'board', more };
};

function onboarding() {
  return h('section', { class: 'gate card' }, h('div', { 'data-notice': true }), h('h1', {}, 'What do you want goals in?'),
    h('p', { class: 'muted' }, 'Make your own categories, such as Languages, Fitness or Faith. You can change them at any time.'),
    categoryEditor(),
    h('button', { class: 'btn primary big', disabled: !core.categories(app.data).length, onclick: () => { app.data.onboarded = true; location.hash = '#/'; save(); goalDialog(); } }, 'Continue'),
    app.cfg && h('p', { class: 'muted' }, 'Already made goals on another device? Connect it there, and they will show up here within a minute.'));
}

function yearPicker() {
  const used = core.alive(app.data.goals).filter((g) => !g.parentId).map((g) => g.year);
  const first = Math.min(core.FIRST_YEAR, ...used); // An older year is only there if it has goals.
  // The next year joins in July, half a year ahead, for whoever wants to start thinking about it.
  const now = new Date();
  const last = Math.max(core.FIRST_YEAR, now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0), ...used);
  const count = (year) => { const n = used.filter((y) => y === year).length; return n ? `${n} ${n === 1 ? 'goal' : 'goals'}` : 'Empty'; };
  return menuButton({ label: `Year: ${app.year}`, cls: 'btn white year', content: [String(app.year), icon('down', 16)],
    items: () => Array.from({ length: last - first + 1 }, (_, i) => first + i).map((y) => ({ label: String(y), note: count(y), checked: y === app.year, run: () => { app.year = y; draw(); } })) });
}

function filters(cls) {
  const { ix, all, cats, inside } = scope();
  // Subcategories show under the category that is chosen.
  const main = cats.find((c) => c.id === app.category)?.parentId ?? app.category;
  const shown = cats.filter((c) => !c.parentId || c.parentId === main);
  const list = [[null, 'All', all], ...shown.map((c) => [c.id, c.name, inside(c.id), c.parentId]), ['none', 'No category', inside('none')]].filter(([id, , goals]) => id === null || goals.length);
  if (list.length < 3) return null;
  return h('div', { class: cls, role: 'group', 'aria-label': 'Categories' }, list.map(([id, name, goals, sub]) => h('button', { class: sub ? 'sub' : null, 'aria-pressed': String(app.category === id), onclick: () => { app.category = id; draw(); scroller().scrollTo(0, 0); } }, h('span', {}, name), h('small', {}, core.measured(ix, goals).length ? pct(headline(ix, goals).p) : ''))));
}

function page() {
  const { tab, goal, journal, more } = place();
  const title = tab === 'board' ? date(today(), !isWide() ? { weekday: 'short' } : { weekday: 'long', month: 'long' }) : NAV[tab];
  const settings = tab === 'settings';
  const filter = !settings && !goal && !journal;
  const board = tab === 'board' && core.hasBoard(app.data, app.year);
  const menu = filter && filters('cats2');
  const side = h('aside', {}, h('a', { href: '#/', class: 'home', 'aria-label': 'Resolutions, to the board' }, brand()),
    h('nav', { id: 'tabs', 'aria-label': 'Main' }, Object.entries(NAV).map(([id, name]) => h('a', { href: `#/${id === 'board' ? '' : id}`, 'aria-current': id === tab ? 'page' : null, title: `${name} (${name[0]})` }, icon(id), h('span', {}, name)))),
    filter && menu && [h('h2', {}, 'Categories'), menu],
    h('p', { class: 'muted syncline', 'data-status': true }, app.status));
  const screens = { board: boardScreen, goals: goalsScreen, charts: chartsScreen, orbit: () => orbitScreen(draw), settings: () => settingsScreen(more) };
  return [side, h('main', { class: `at-${tab}` },
    !goal && !journal && h('header', { class: 'top' }, h('h1', {}, title), !settings && [yearPicker(),
      tab === 'goals' && h('button', { class: 'btn white addblock', onclick: () => categoryDialog() }, 'New category'),
      h('button', { class: 'btn white newgoal', 'aria-label': 'New goal', title: 'New goal (N)', onclick: () => goalDialog() }, icon('plus', 18), h('span', {}, 'New goal')),
      scope().all.length > 0 && h('button', { class: 'btn primary', 'aria-label': 'Update goals', title: 'Update goals (U)', onclick: () => updateDialog() }, 'Update')]),
    h('div', { 'data-notice': true }),
    filter && tab !== 'orbit' && categoryRow(tab === 'board'),
    goal ? goalScreen(goal) : journal ? journalScreen() : screens[tab](),
    tab === 'goals' && !goal && h('button', { class: 'addmore', onclick: () => categoryDialog() }, 'New category'),
    board && !app.category && h('div', { class: 'row under' }, h('button', { class: 'btn quiet', onclick: () => blockDialog() }, 'Add a block'), autoButton()))];
}

// What the last drawing depended on besides the data: the date, and whether the passcode was needed.
const state = () => `${today()} ${access.isOpen()}`;
let drawn = '';
function draw() {
  drawn = state();
  const from = document.activeElement;
  const label = from?.getAttribute('aria-label');
  const closed = gate(asked, draw);
  const body = closed ? [closed] : app.data.onboarded ? page() : [onboarding()];
  document.body.classList.toggle('still', !closed && place().tab === 'orbit');
  document.body.classList.toggle('closed', Boolean(closed) || !app.data.onboarded);
  $('app').replaceChildren(...body.flat(3).filter(Boolean));
  waiting = false;
  showNotice();
  if (closed) {
    // Nothing of the goals stays behind the passcode.
    $('dialog').close();
    $('dialog').replaceChildren();
    $('toast').hidden = true;
    $('app').querySelector('input[autofocus]')?.focus();
    return;
  }
  // Drawing again should not lose the keyboard's place.
  if (from && !from.isConnected && label) $('app').querySelector(`[aria-label="${CSS.escape(label)}"]`)?.focus({ preventScroll: true });
  // Space, Page Down and the arrows scroll whatever has the focus.
  if (isWide() && document.activeElement === document.body && !$('dialog').open) $('app').focus({ preventScroll: true });
  $('tip').hidden = true;
  if (app.data.onboarded) { celebrate(); whatsNew(); }
}

// Changes from a sync wait while the person is typing, scrolling, dragging, or in a dialog.
let waiting = false;
const typing = () => { const el = document.activeElement; return el?.matches?.('input:not([type=radio]), textarea, select') && Boolean(el.closest('#app') && el.value); };
const busy = () => isScrolling() || drag.active || menuIsOpen() || $('dialog').open || $('cheer').open || typing();
on.change = (quiet) => {
  if ($('dialog').open || (quiet && busy())) waiting = true;
  else draw();
};
const showNotice = () => { for (const el of document.querySelectorAll('[data-notice]')) el.replaceChildren(...[notice()].filter(Boolean)); };
on.status = (text) => { for (const el of document.querySelectorAll('[data-status]')) el.textContent = text; showNotice(); };
const catchUp = () => setTimeout(() => { if (waiting && !busy()) draw(); });
$('dialog').addEventListener('close', catchUp);
$('cheer').addEventListener('close', () => { draw(); catchUp(); });
document.addEventListener('focusout', catchUp);
let settle;
for (const type of ['scroll', 'wheel', 'touchmove']) addEventListener(type, () => { clearTimeout(settle); settle = setTimeout(catchUp, 260); }, { passive: true, capture: true });
document.addEventListener('pointerup', () => setTimeout(catchUp, 50));

// Shortcuts work when nothing is being typed and no window is open. Settings lists them.
const go = (hash) => () => { location.hash = hash; };
const KEYS = { b: go('#/'), g: go('#/goals'), c: go('#/charts'), o: go('#/orbit'), j: go('#/journal'), s: go('#/settings'), u: () => scope().all.length && updateDialog(), r: () => scope().all.length && catchUpDialog(), n: () => goalDialog(), w: () => scope().all.length && weekDialog(), f: () => canRestart(scope().ix, scope().goals) && freshDialog(), i: () => { location.hash = '#/settings/ideas'; setTimeout(() => $('idea')?.focus()); }, y: () => document.querySelector('.year')?.click(), '?': () => shortcutsDialog() };
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.defaultPrevented || $('dialog').open || $('cheer').open || menuIsOpen() || document.body.classList.contains('closed') || e.target.closest?.('input, textarea, select')) return;
  const key = e.key.toLowerCase();
  if (KEYS[key]) {
    e.preventDefault();
    return KEYS[key]();
  }
  // 1 to 9 choose a category, and 0 shows them all.
  const cats = scope().cats.filter((c) => !c.parentId && scope().inside(c.id).length);
  if (/^\d$/.test(key) && place().tab !== 'settings' && (key === '0' || cats[key - 1])) { app.category = key === '0' ? null : cats[key - 1].id; draw(); scroller().scrollTo(0, 0); }
});

// Some charts are drawn for the width of the window.
let width = innerWidth;
let resized;
addEventListener('resize', () => { clearTimeout(resized); resized = setTimeout(() => { if ((width <= 640) !== (innerWidth <= 640) || (width < 900) !== (innerWidth < 900)) on.change(true); width = innerWidth; }, 200); });

// Leaving a goal's page goes back to the same spot on the page before it. Any other page starts at the top.
const spots = new Map();
const spotOf = (url) => new URL(url).hash.replace(/^#\/$/, '');
history.scrollRestoration = 'manual';
addEventListener('hashchange', (e) => {
  const [from, to] = [spotOf(e.oldURL), spotOf(e.newURL)];
  spots.set(from, scroller().scrollTop);
  draw();
  scroller().scrollTo(0, from.startsWith('#/goal/') ? spots.get(to) ?? 0 : 0);
});

const refresh = async () => {
  await sync();
  if (!asked) {
    asked = true;
    if (document.body.classList.contains('closed')) draw(); // Only the passcode screen waits for this.
  }
  await readApps();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return access.pauseSession();
  // The 30 days may have ended, or the date may have changed, while the app was in the background.
  if (access.isOpen()) access.startSession();
  if (state() !== drawn) on.change(true);
  refresh();
  navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
});
for (const type of ['pointerdown', 'keydown', 'scroll']) addEventListener(type, () => access.noteUse(), { passive: true, capture: true });
addEventListener('pagehide', () => access.pauseSession());
addEventListener('online', refresh);
// Changes made on another device show up within a minute while the app is in front.
setInterval(() => { if (!document.hidden && navigator.onLine) refresh(); }, 60000);

if (access.isOpen()) access.startSession();
draw();
refresh();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) {
  if (navigator.serviceWorker.controller) onNewVersion(busy);
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
