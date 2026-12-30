// month.js: what comes around each month: the goals to focus on, the recap, and the journal of notes and check-ins.
import * as core from './core.js';
import { app, categoryName, put, save, scope, today } from './store.js';
import { MONTHS, closeDialog, date, formDialog, h, icon, pct, showDialog } from './ui.js';
import { editEntry, entryText, isBehind, logButton, paceText, scaleOf, weekText } from './goals.js';

const nameOf = (month, more) => date(`${month}-01`, { month: 'long', day: undefined, ...more });
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- focus ----------

const chosen = (ix, month) => core.focusOf(app.data, month)?.map((id) => ix.byId.get(id)).filter((g) => g && g.year === app.year) ?? null;
const choose = (month, goals) => { put('settings', { id: `focus:${month}`, goals }); save(); };

function focusDialog(month) {
  const { ix, all, cats } = scope();
  // What was chosen last month and is not finished yet is a good place to start.
  const had = new Set((chosen(ix, month) ?? chosen(ix, core.monthBefore(month)) ?? []).map((g) => g.id));
  const open = all.filter((g) => had.has(g.id) || core.isMind(ix, g) || core.progressAt(ix, g) < 1);
  const groups = [...cats.map((c) => [categoryName(c.id), open.filter((g) => g.categoryId === c.id)]), ['No category', open.filter((g) => !cats.some((c) => c.id === g.categoryId))]].filter(([, l]) => l.length);
  formDialog(`Focus for ${nameOf(month)}`, 'Up to 5 goals', groups.map(([name, list]) => h('fieldset', { class: 'picks' }, h('legend', {}, name),
    list.map((g) => h('label', {}, h('input', { type: 'checkbox', name: 'goal', value: g.id, checked: had.has(g.id) }), h('span', {}, g.title), isBehind(ix, g) && h('small', { class: 'behind' }, 'To catch up'))))), {
    save: 'Save', onsave: (f) => {
      const goals = f.getAll('goal');
      if (goals.length > 5) return `That is ${goals.length}. Choose 5 at most.`;
      choose(month, goals);
    } });
}

// The last month that ended, if its recap was not opened or put away yet.
function newRecap() {
  const month = core.monthBefore(today().slice(0, 7));
  if (app.data.settings.some((x) => x.id === `recap:${month}`)) return null;
  const { ix, goals } = goalsIn(month);
  const sum = goals.length && core.recap(ix, goals, month, today());
  return sum?.updates ? sum : null;
}
const goalsIn = (month) => {
  const ix = core.index(app.data);
  return { ix, goals: ix.goals.filter((g) => !g.parentId && g.year === Number(month.slice(0, 4))) };
};
const putAway = (month) => { if (!app.data.settings.some((x) => x.id === `recap:${month}`)) { put('settings', { id: `recap:${month}` }); save(); } };
const inShort = (r) => [count(r.updates, 'update'), r.finished.length && `${r.finished.length} finished`, `${points(r)} gained`].filter(Boolean).join(', ');
const points = (r) => count(Math.round((r.to - r.from) * 100), 'point');

// Shown until this month's goals are chosen or turned down, and while there are any.
export function hasFocus({ ix }) {
  const month = core.monthOf(app.year, today());
  const list = month && chosen(ix, month);
  return Boolean(newRecap() || (month && (!list || list.length)));
}
export function focusTile({ ix }) {
  const month = core.monthOf(app.year, today());
  const list = month && chosen(ix, month);
  const recap = newRecap();
  return { title: month && (!list || list.length) ? `Focus for ${nameOf(month)}` : 'Last month', body: [
    recap && h('div', { class: 'between strip' }, h('p', {}, h('strong', {}, `${nameOf(recap.month)} is done. `), h('span', { class: 'muted' }, `${inShort(recap)}.`)), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => recapDialog(recap.month) }, 'See the recap'), h('button', { class: 'btn quiet', onclick: () => putAway(recap.month) }, 'Not now'))),
    month && !list && h('div', { class: 'between strip' }, h('p', { class: 'muted' }, 'Choose a few goals to put first this month.'), h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => focusDialog(month) }, 'Choose goals'), h('button', { class: 'btn quiet', onclick: () => choose(month, []) }, 'Not this month'))),
    // One card for each goal, all the same size, with the same thing in the same place.
    list?.length > 0 && h('ul', { class: 'focus', css: { '--n': list.length } }, list.map((g) => h('li', {}, h('a', { href: `#/goal/${g.id}` }, h('strong', {}, g.title)), h('small', { class: isBehind(ix, g) ? 'behind' : '' }, weekText(ix, g) || paceText(ix, g)), scaleOf(ix, g),
      h('div', { class: 'between' }, h('strong', {}, core.isMind(ix, g) ? '' : pct(core.progressAt(ix, g))), logButton(ix, g, 'btn'))))),
  ], action: list?.length > 0 && h('button', { class: 'btn quiet', onclick: () => focusDialog(month) }, 'Change') };
}

// ---------- the recap ----------

export function recapDialog(month) {
  const { ix, goals } = goalsIn(month);
  const r = core.recap(ix, goals, month, today());
  const over = core.monthEnd(month) < today();
  if (over) putAway(month);
  const section = (title, rows, say, cls = 'muted') => rows.length > 0 && [h('h3', {}, title), h('ul', { class: 'rows' }, rows.slice(0, 5).map((x) => h('li', { class: 'between' }, h('a', { href: `#/goal/${x.g.id}`, onclick: closeDialog }, h('strong', {}, x.g.title)), h('span', { class: cls }, say(x)))), rows.length > 5 && h('li', { class: 'muted' }, `And ${rows.length - 5} more`))];
  const notes = core.journal(ix, goals).filter((x) => x.entry.date.startsWith(month));
  const next = core.monthOf(app.year, today());
  showDialog(`${nameOf(month)}${over ? '' : ' so far'}`, month.slice(0, 4),
    h('p', { class: 'figure' }, h('strong', {}, pct(r.to)), h('span', { class: 'muted' }, `of the year done, ${points(r)} more than ${over ? 'when it began' : 'at the start of the month'}`)),
    h('p', { class: 'muted' }, r.updates ? `${count(r.updates, 'update')} on ${count(r.days, 'day')}.` : 'Nothing was logged.'),
    section('Finished', r.finished, () => 'Done'),
    section('Moved the most', r.moved, (x) => `${pct(x.from)} to ${pct(x.to)}`),
    section('Slipped', r.slipped, (x) => `${pct(x.is.p)}, even pace ${pct(x.is.e)}`),
    notes.length > 0 && [h('h3', {}, 'Notes and check-ins'), entries(notes.slice(0, 5))],
    h('div', { class: 'actions recapend' }, over && next && core.focusOf(app.data, next) == null && h('button', { class: 'btn primary big', onclick: () => focusDialog(next) }, `Choose goals for ${nameOf(next)}`),
      notes.length > 5 && h('a', { class: 'btn', href: '#/journal', onclick: closeDialog }, 'All notes')));
}

// On the Charts page: a recap for every month so far, and the way to the journal.
export function recapButtons() {
  const months = MONTHS.map((name, i) => [name, `${app.year}-${String(i + 1).padStart(2, '0')}`]).filter(([, m]) => m <= today().slice(0, 7));
  return [months.length ? h('div', { class: 'row' }, months.map(([name, m]) => h('button', { class: 'btn', 'aria-label': `Recap of ${nameOf(m)}`, onclick: () => recapDialog(m) }, name))) : h('p', { class: 'muted' }, `Each month of ${app.year} gets a recap here.`),
    h('p', {}, h('a', { class: 'btn', href: '#/journal' }, 'Open the journal'))];
}

// ---------- the journal ----------

const entries = (list) => h('ul', { class: 'rows journal' }, list.map(({ goal, entry }) => h('li', {}, h('span', { class: 'muted' }, date(entry.date)),
  h('div', {}, h('a', { href: `#/goal/${goal.id}`, onclick: closeDialog }, h('strong', {}, goal.title), h('small', {}, entryText(goal, entry))), entry.note && h('p', { class: 'prewrap' }, entry.note)),
  !entry.feed && h('button', { class: 'btn quiet', 'aria-label': `Edit the ${date(entry.date)} update of ${goal.title}`, onclick: () => editEntry(goal, entry) }, 'Edit'))));

export function journalScreen() {
  const { ix, all } = scope();
  const list = core.journal(ix, all);
  const months = [...new Set(list.map((x) => x.entry.date.slice(0, 7)))];
  return [h('a', { class: 'back', href: '#/charts' }, icon('back'), 'Charts'), h('header', { class: 'top' }, h('h1', {}, `Journal ${app.year}`)),
    !list.length && h('section', { class: 'card empty' }, h('h2', {}, 'Nothing here yet'), h('p', { class: 'muted' }, 'Notes you add to an update, and your check-ins, collect here.')),
    months.map((m) => h('section', { class: 'card jmonth' }, h('h2', {}, nameOf(m, { year: m.startsWith(String(app.year)) ? undefined : 'numeric' })), entries(list.filter((x) => x.entry.date.startsWith(m)))))];
}
