// app.js: puts the screens together. The goal logic is in core.js, and saving and syncing in store.js.
import * as access from './access.js';
import { autoButton, boardScreen, blockDialog, chartsScreen, headline, orbitScreen } from './board.js';
import { celebrate } from './celebrate.js';
import * as core from './core.js';
import { gate } from './gate.js';
import { categoryDialog, goalDialog, goalScreen, goalsScreen } from './goals.js';
import { categoryEditor, notice, settingsScreen } from './settings.js';
import { app, on, readApps, save, scope, sync, today } from './store.js';
import { $, date, drag, h, icon, options, pct } from './ui.js';

const NAV = { board: 'Board', goals: 'Goals', charts: 'Charts', orbit: 'Orbit', settings: 'Settings' };
let asked = !app.cfg; // whether a first sync was tried since opening

const place = () => {
  const [, name = '', more] = location.hash.split('/');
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
  const used = core.alive(app.data.goals).map((g) => g.year);
  const first = Math.min(core.FIRST_YEAR, ...used); // An older year is only there if it has goals.
  const last = Math.max(core.FIRST_YEAR, new Date().getFullYear(), ...used) + 2;
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return h('select', { class: 'year', 'aria-label': 'Year', onchange: (e) => { app.year = Number(e.target.value); e.target.blur(); draw(); } }, options(years.map((y) => [y, String(y)]), app.year));
}

function filters(cls) {
  const { ix, all, cats, inside } = scope();
  // Subcategories show under the category that is chosen.
  const main = cats.find((c) => c.id === app.category)?.parentId ?? app.category;
  const shown = cats.filter((c) => !c.parentId || c.parentId === main);
  const list = [[null, 'All', all], ...shown.map((c) => [c.id, c.name, inside(c.id), c.parentId]), ['none', 'No category', inside('none')]].filter(([id, , goals]) => id === null || goals.length);
  if (list.length < 3) return null;
  return h('div', { class: cls, role: 'group', 'aria-label': 'Categories' }, list.map(([id, name, goals, sub]) => h('button', { class: sub ? 'sub' : null, 'aria-pressed': String(app.category === id), onclick: () => { app.category = id; draw(); } }, h('span', {}, name), h('small', {}, core.measured(ix, goals).length ? pct(headline(ix, goals).p) : ''))));
}

function page() {
  const { tab, goal, more } = place();
  const title = tab === 'board' ? date(today(), innerWidth < 900 ? { weekday: 'short' } : { weekday: 'long', month: 'long' }) : NAV[tab];
  const settings = tab === 'settings';
  const filter = !settings && !goal;
  const board = tab === 'board' && core.hasBoard(app.data, app.year);
  const menu = filter && filters('cats2');
  const side = h('aside', {}, h('strong', { class: 'brand' }, 'Resolutions'),
    h('nav', { id: 'tabs', 'aria-label': 'Main' }, Object.entries(NAV).map(([id, name]) => h('a', { href: `#/${id === 'board' ? '' : id}`, 'aria-current': id === tab ? 'page' : null }, icon(id), h('span', {}, name)))),
    filter && menu && [h('h2', {}, 'Categories'), menu],
    h('p', { class: 'muted syncline', 'data-status': true }, app.status));
  const screens = { board: boardScreen, goals: goalsScreen, charts: chartsScreen, orbit: () => orbitScreen(draw), settings: () => settingsScreen(more) };
  return [side, h('main', {},
    !goal && h('header', { class: 'top' }, h('h1', {}, title), !settings && [yearPicker(),
      tab === 'goals' && h('button', { class: 'btn white addblock', onclick: () => categoryDialog() }, 'New category'),
      board && h('button', { class: 'btn white addblock', onclick: () => blockDialog() }, 'Add a block'),
      h('button', { class: 'btn primary newgoal', 'aria-label': 'New goal', onclick: () => goalDialog() }, icon('plus', 18), h('span', {}, 'New goal'))]),
    h('div', { 'data-notice': true }),
    filter && filters('chips phone'),
    goal ? goalScreen(goal) : screens[tab](),
    tab === 'goals' && !goal && h('button', { class: 'addmore', onclick: () => categoryDialog() }, 'New category'),
    board && h('button', { class: 'addmore', onclick: () => blockDialog() }, 'Add a block'), board && autoButton())];
}

function draw() {
  const from = document.activeElement;
  const label = from?.getAttribute('aria-label');
  const closed = gate(asked, draw);
  const body = closed ? [closed] : app.data.onboarded ? page() : [onboarding()];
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
  $('tip').hidden = true;
  if (app.data.onboarded) celebrate();
}

// Changes from a sync wait while the person is typing, dragging, or in a dialog.
let waiting = false;
const typing = () => { const el = document.activeElement; return el?.matches?.('input:not([type=radio]), textarea, select') && Boolean(el.closest('#app') && el.value); };
const busy = () => drag.active || $('dialog').open || $('cheer').open || typing();
on.change = (quiet) => {
  if ($('dialog').open || (quiet && busy())) waiting = true;
  else draw();
};
const showNotice = () => { for (const el of document.querySelectorAll('[data-notice]')) el.replaceChildren(...[notice()].filter(Boolean)); };
on.status = (text) => { for (const el of document.querySelectorAll('[data-status]')) el.textContent = text; showNotice(); };
const catchUp = () => setTimeout(() => { if (waiting && !busy()) draw(); });
// A new version is used at once when nothing is going on, or else the next time the app comes to the front.
let newer = false;
const update = () => { if (newer && !busy() && !document.body.classList.contains('closed')) location.reload(); };
$('dialog').addEventListener('close', catchUp);
$('cheer').addEventListener('close', () => { draw(); catchUp(); });
document.addEventListener('focusout', catchUp);
document.addEventListener('pointerup', () => setTimeout(catchUp, 50));

addEventListener('hashchange', () => { draw(); scrollTo(0, 0); });

const refresh = async () => {
  await sync();
  if (!asked) { asked = true; draw(); }
  await readApps();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return access.pauseSession();
  update();
  // The 30 days may have ended, or the date may have changed, while the app was in the background.
  if (access.isOpen()) access.startSession();
  on.change(true);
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
  const had = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { newer = had; update(); });
}
