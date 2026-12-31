// month.js: what comes around each month: the goals to focus on, the recap, and the journal of notes and check-ins.
import * as core from './core.js';
import * as charts from './charts.js';
import { catchUpDialog, waiting } from './update.js';
import { app, categoryName, on, put, save, scope, setView, today, viewOf } from './store.js';
import { MONTHS, choice, closeDialog, date, field, formDialog, h, icon, pct, showDialog } from './ui.js';
import { editEntry, entryText, isBehind, logButton, paceText, scaleOf, weekText } from './goals.js';

const nameOf = (month, more) => date(`${month}-01`, { month: 'long', day: undefined, ...more });
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- focus ----------

const chosen = (ix, month) => core.focusOf(app.data, month)?.map((id) => ix.byId.get(id)).filter((g) => g && ix.goals.includes(g) && g.year === app.year) ?? null;
const choose = (month, goals) => { put('settings', { id: `focus:${month}`, goals }); save(); };

function focusDialog(month) {
  const { ix, all, cats } = scope();
  // What was chosen last month and is not finished yet is a good place to start.
  const had = new Set((chosen(ix, month) ?? chosen(ix, core.monthBefore(month)) ?? []).map((g) => g.id));
  const open = all.filter((g) => had.has(g.id) || core.isMind(ix, g) || core.progressAt(ix, g) < 1);
  const groups = [...cats.map((c) => [categoryName(c.id), open.filter((g) => g.categoryId === c.id)]), ['No category', open.filter((g) => !cats.some((c) => c.id === g.categoryId))]].filter(([, l]) => l.length);
  formDialog('Focus', `Up to 5 goals for ${nameOf(month)}`, groups.map(([name, list]) => h('fieldset', { class: 'picks' }, h('legend', {}, name),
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
  return Boolean(newRecap() || weekDue() || weekPicks(ix) || (month && (!list || list.length)));
}
export function focusTile({ ix }) {
  const month = core.monthOf(app.year, today());
  const list = month && chosen(ix, month);
  const recap = newRecap();
  const picks = weekPicks(ix);
  const compact = viewOf('focus', innerWidth <= 640 ? 'compact' : 'detailed') === 'compact';
  return { title: month && (!list || list.length) ? 'Focus' : recap ? 'Last month' : 'This week', body: [
    weekDue() && h('div', { class: 'between strip' }, h('p', {}, h('strong', {}, 'A new week. '), h('span', { class: 'muted' }, 'Five minutes to look back and pick three goals.')), h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: weekDialog }, 'Start'), h('button', { class: 'btn quiet', onclick: () => { put('settings', { id: `week:${core.reviewWeek(today())}`, goals: [], skipped: true }); save(); } }, 'Not this week'))),
    picks && h('div', { class: 'strip thisweek' }, h('strong', {}, 'This week'), picks.map((g) => h('a', { href: `#/goal/${g.id}` }, g.title, h('small', {}, weekText(ix, g) || paceText(ix, g)))), h('button', { class: 'btn quiet', onclick: weekDialog }, 'Change')),
    recap && h('div', { class: 'between strip' }, h('p', {}, h('strong', {}, `${nameOf(recap.month)} is done. `), h('span', { class: 'muted' }, `${inShort(recap)}.`)), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => recapDialog(recap.month) }, 'See the recap'), h('button', { class: 'btn quiet', onclick: () => putAway(recap.month) }, 'Not now'))),
    month && !list && h('div', { class: 'between strip' }, h('p', { class: 'muted' }, 'Choose a few goals to put first this month.'), h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => focusDialog(month) }, 'Choose goals'), h('button', { class: 'btn quiet', onclick: () => choose(month, []) }, 'Not this month'))),
    // One line for each goal, or one card, all the same size with the same thing in the same place.
    list?.length > 0 && (compact ? h('ul', { class: 'focuslines' }, list.map((g) => h('li', {}, h('a', { href: `#/goal/${g.id}` }, h('strong', {}, g.title)), h('small', { class: isBehind(ix, g) ? 'behind' : '' }, weekText(ix, g) || paceText(ix, g)),
      core.isMind(ix, g) ? h('span') : charts.bar(core.progressAt(ix, g), g.title), h('b', {}, core.isMind(ix, g) ? '' : pct(core.progressAt(ix, g))), logButton(ix, g, 'btn')))) : h('ul', { class: 'focus', css: { '--n': list.length } }, list.map((g) => h('li', {}, h('a', { href: `#/goal/${g.id}` }, h('strong', {}, g.title)), h('small', { class: isBehind(ix, g) ? 'behind' : '' }, weekText(ix, g) || paceText(ix, g)), scaleOf(ix, g),
      h('div', { class: 'between' }, h('strong', {}, core.isMind(ix, g) ? '' : pct(core.progressAt(ix, g))), logButton(ix, g, 'btn')))))),
  ], action: list?.length > 0 && [h('div', { class: 'seg' }, choice('focusview', [['compact', 'Compact'], ['detailed', 'Detailed']], compact ? 'compact' : 'detailed', (v) => { setView('focus', v); on.change(); })), h('button', { class: 'btn quiet', onclick: () => focusDialog(month) }, 'Change')] };
}

// ---------- the week ----------

const thisMonday = () => core.daysLater(today(), -((core.weekday(today()) + 6) % 7));
// Offered on Sunday and Monday, until it is done or turned down. It never says that one was missed.
const weekDue = () => core.weekday(today()) < 2 && today() >= `${app.year}-01-03` && today() < `${app.year}-12-31` && !core.weekOf(app.data, core.reviewWeek(today()));
function weekPicks(ix) {
  const item = core.weekOf(app.data, core.reviewWeek(today())) ?? core.weekOf(app.data, thisMonday());
  const list = item?.goals.map((id) => ix.byId.get(id)).filter((g) => g && ix.goals.includes(g) && g.year === app.year) ?? [];
  return list.length ? list : null;
}
export function weekDialog() {
  const { ix, all } = scope();
  const monday = core.reviewWeek(today());
  const [from, to] = [core.daysLater(monday, -7), core.daysLater(monday, -1)];
  const last = core.between(ix, all, from, to);
  const was = core.weekOf(app.data, monday);
  const before = core.weekOf(app.data, from);
  const open = all.filter((g) => core.isMind(ix, g) || core.progressAt(ix, g) < 1);
  // The likely ones first: chosen before, this month's focus, the ones behind, and what the week still asks for.
  const likely = [...new Set([...(was?.goals ?? []), ...(chosen(ix, monday.slice(0, 7)) ?? []).map((g) => g.id), ...open.filter((g) => isBehind(ix, g)).map((g) => g.id), ...(before?.goals ?? []), ...open.filter((g) => core.weekNeed(ix, g, today())?.by || g.rate).map((g) => g.id), ...open.map((g) => g.id)])].map((id) => open.find((g) => g.id === id)).filter(Boolean);
  const on = new Set(was && !was.skipped ? was.goals : []);
  const pick = (g) => h('label', {}, h('input', { type: 'checkbox', name: 'goal', value: g.id, checked: on.has(g.id) }), h('span', {}, g.title, h('small', { class: isBehind(ix, g) ? 'behind' : null }, weekText(ix, g) || paceText(ix, g))));
  const left = waiting(ix).length;
  formDialog('The week', `${date(monday)} to ${date(core.daysLater(monday, 6))}`, [
    h('h3', {}, 'Last week'),
    h('p', {}, last.updates ? `${count(last.updates, 'update')} on ${count(last.days, 'day')}.` : 'Nothing was logged. A new week is a good place to start.'),
    last.moved.length > 0 && h('ul', { class: 'rows' }, last.moved.slice(0, 3).map((x) => h('li', { class: 'between' }, h('strong', {}, x.g.title), h('span', { class: 'muted' }, `${pct(x.from)} to ${pct(x.to)}`)))),
    left > 0 && h('p', {}, h('button', { type: 'button', class: 'btn', onclick: catchUpDialog }, `Update first (${left})`)),
    h('h3', {}, 'Up to three goals for this week'),
    h('fieldset', { class: 'picks' }, likely.slice(0, 6).map(pick)),
    likely.length > 6 && h('details', { class: 'more' }, h('summary', {}, `All the others (${likely.length - 6})`), h('fieldset', { class: 'picks' }, likely.slice(6).map(pick))),
    h('h3', {}, 'One line for the journal'),
    field('How was last week? (optional)', h('textarea', { name: 'note', rows: 2, maxlength: 500, value: was?.note ?? '' }))], {
    save: 'Save the week', onsave: (f) => {
      const goals = f.getAll('goal');
      if (goals.length > 3) return `That is ${goals.length}. Choose 3 at most.`;
      put('settings', { ...was, id: `week:${monday}`, goals, note: f.get('note').trim(), on: was?.on ?? today(), skipped: false });
      save();
    } });
}
// What was written in the weekly reviews, for the journal.
const weekNotes = (year) => app.data.settings.filter((s) => s.id.startsWith('week:') && !s.deleted && s.note && s.on.startsWith(String(year)));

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
    h('p', { class: 'row' }, h('a', { class: 'btn', href: '#/journal' }, 'Open the journal'), h('button', { class: 'btn', onclick: weekDialog }, 'Look at the week'))];
}

// ---------- the journal ----------

const entries = (list, ix = core.index(app.data)) => h('ul', { class: 'rows journal' }, list.map(({ goal, entry, week }) => (week ? h('li', {}, h('span', { class: 'muted' }, date(week.on)), h('div', {}, h('strong', {}, 'The week'), h('p', { class: 'prewrap' }, week.note))) : h('li', {}, h('span', { class: 'muted' }, date(entry.date)),
  h('div', {}, h('a', { href: `#/goal/${goal.id}`, onclick: closeDialog }, h('strong', {}, goal.title), h('small', {}, entryText(ix, goal, entry))), entry.note && h('p', { class: 'prewrap' }, entry.note)),
  !entry.feed && h('button', { class: 'btn quiet', 'aria-label': `Edit the ${date(entry.date)} update of ${goal.title}`, onclick: () => editEntry(goal, entry) }, 'Edit')))));

export function journalScreen() {
  const { ix, all } = scope();
  const list = [...core.journal(ix, [...all, ...ix.untracked.filter((g) => g.year === app.year)]), ...weekNotes(app.year).map((week) => ({ week, entry: { date: week.on } }))].sort((a, b) => b.entry.date.localeCompare(a.entry.date));
  const months = [...new Set(list.map((x) => x.entry.date.slice(0, 7)))];
  return [h('a', { class: 'back', href: '#/charts' }, icon('back'), 'Charts'), h('header', { class: 'top' }, h('h1', {}, `Journal ${app.year}`)),
    !list.length && h('section', { class: 'card empty' }, h('h2', {}, 'Nothing here yet'), h('p', { class: 'muted' }, 'Notes you add to an update, and your check-ins, collect here.')),
    months.map((m) => h('section', { class: 'card jmonth' }, h('h2', {}, nameOf(m, { year: m.startsWith(String(app.year)) ? undefined : 'numeric' })), entries(list.filter((x) => x.entry.date.startsWith(m)))))];
}
