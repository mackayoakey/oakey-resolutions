// goals.js: the Goals screen, one goal's own page, and the dialogs to add, change and log.
import * as core from './core.js';
import * as sources from './sources.js';
import * as charts from './charts.js';
import { KEY, app, appOf, applyFeeds, categoryName, categoryOptions, keep, load, metricOf, metrics, on, put, save, scope, today } from './store.js';
import { asideList, bringBack, setAside, sizesDialog, takes, trackDialog, trackOne, untrackedList } from './plan.js';
import { placeFields, placeText, readerOf, savePlace, sayEntry } from './reading.js';
import { amount, choice, closeDialog, date, field, formDialog, grip, h, icon, menuButton, options, pct, removeButton, showDialog, sortable, toast, withUnit } from './ui.js';

// ---------- how a goal reads in words ----------

export function paceText(ix, goal) {
  if (core.isMind(ix, goal)) {
    const e = ix.entries(goal.id).at(-1);
    return e ? `${core.FEELINGS[e.value]}, ${date(e.date)}` : 'Not checked in yet';
  }
  const st = core.standing(ix, goal, today());
  if (st.state === 'done') return 'Done';
  if (st.state === 'upcoming') return `Starts ${date(goal.startDate ?? `${goal.year}-01-01`)}`;
  if (st.state === 'open') return `By ${date(goal.due ?? `${goal.year}-12-31`)}`;
  if (goal.kind === 'limit' && !ix.kids(goal.id).length) {
    const by = Math.round(st.gap.by * (st.gap.by < 10 ? 10 : 1)) / (st.gap.by < 10 ? 10 : 1);
    return !by || (!st.ahead && st.state === 'on-track') ? 'On pace' : `${withUnit(by, st.gap.unit)} ${st.over ? 'over the limit' : st.ahead ? 'to spare' : 'over pace'}`;
  }
  if (st.gap.by === 0 || (!st.ahead && st.state === 'on-track')) return 'On pace';
  if (goal.kind === 'done' && !ix.kids(goal.id).length) return `Was due ${date(goal.due)}`;
  const span = st.gap.unit == null || st.gap.unit === 'steps' ? 100 : st.gap.by / Math.abs(st.p - st.e);
  const k = span < 20 ? 10 : 1;
  const by = (st.ahead ? Math.floor(st.gap.by * k) : Math.ceil(st.gap.by * k)) / k;
  if (!by) return 'On pace';
  const text = st.gap.unit == null ? `${by} ${by === 1 ? 'point' : 'points'}` : withUnit(by, st.gap.unit);
  return `${text} ${st.ahead ? 'ahead' : st.ended ? 'short' : 'to catch up'}`;
}
export function whereText(ix, goal) {
  const kids = ix.kids(goal.id);
  if (core.isMind(ix, goal)) return `${ix.entries(goal.id).length || 'No'} ${ix.entries(goal.id).length === 1 ? 'check-in' : 'check-ins'}`;
  const all = kids.length || goal.kind === 'list' ? core.rollup(ix, goal) : null;
  const here = placeText(ix, goal);
  if (here) return `${here}. ${amount(Math.round((all?.now ?? core.valueAt(ix, goal)) * 10) / 10)} of ${withUnit(goal.target, goal.unit)}`;
  if (all) return `${amount(all.now, all.unit)} of ${withUnit(all.target, all.unit)}`;
  if (kids.length) return `${kids.filter((k) => core.progressAt(ix, k) >= 1).length} of ${kids.length} done`;
  if (goal.kind === 'done') {
    const e = ix.entries(goal.id).at(-1);
    return e?.value ? `Finished ${date(e.date)}` : `By ${date(goal.due ?? `${goal.year}-12-31`)}`;
  }
  const now = core.valueAt(ix, goal);
  if (goal.kind === 'limit') return `${amount(now, goal.unit)} of ${withUnit(goal.target, goal.unit)} used`;
  if (goal.kind === 'level' && goal.target < goal.start) return `${withUnit(now, goal.unit)} now, ${amount(goal.target, goal.unit)} to reach`;
  return `${amount(now, goal.unit)} of ${withUnit(goal.target, goal.unit)}`;
}
// "2 of 3 times this week", for a goal with a rate.
export const periodText = (ix, goal) => core.rateOf(goal) && !ix.kids(goal.id).length && today() >= (goal.startDate ?? '')
  && rateSays(ix, goal, { day: 'today', week: 'this week', month: 'this month' }[goal.rate.per]);
function rateSays(ix, goal, when) {
  const [now, of] = [core.thisPeriod(ix, goal, today()), core.rateNow(ix, goal, today())];
  return of ? `${amount(now, goal.unit)} of ${withUnit(of, goal.unit)} ${when}` : now ? `${withUnit(now, goal.unit)} ${when}` : pausedText(goal);
}
const pausedText = (goal) => { const s = core.seasonOn(app.data, goal, today()); return s ? `Paused until ${date(core.daysLater(s.to, 1))}: ${s.name}` : ''; };
// What this week asks for, in a few quiet words: "5 chapters to go this week".
export function weekText(ix, goal) {
  const need = core.weekNeed(ix, goal, today());
  return periodText(ix, goal) || (!need ? '' : need.paused ? pausedText(goal) : need.done ? 'This week’s share is done' : need.next ? `Next one by ${date(need.next)}` : `${withUnit(need.by, need.unit)} to go this week`);
}
export const isBehind = (ix, goal) => core.standing(ix, goal, today()).state === 'behind';

export const lastNote = (ix, goal) => { const e = ix.entries(goal.id).findLast((x) => x.note); return e && h('p', { class: 'muted note' }, `“${e.note}”`); };

export function scaleOf(ix, goal) {
  if (core.isMind(ix, goal)) return charts.feelings(ix, goal);
  const st = core.standing(ix, goal, today());
  // For a limit, how much is used, against an even share of it.
  if (goal.kind === 'limit' && !ix.kids(goal.id).length) return charts.scale(Math.min(1, goal.target ? core.valueAt(ix, goal) / goal.target : core.valueAt(ix, goal)), st.state === 'done' || st.state === 'upcoming' ? null : st.e, goal.title);
  return charts.scale(st.p, st.state === 'done' || st.state === 'upcoming' || st.state === 'open' || (goal.kind === 'done' && !ix.kids(goal.id).length) ? null : st.e, goal.title);
}

// The right button for a goal: log it, finish it, or open it when another app updates it.
export function logButton(ix, goal, cls = 'btn primary') {
  const kids = ix.kids(goal.id);
  if (goal.source && !kids.length) return h('a', { class: 'muted from', href: `#/goal/${goal.id}` }, appOf(goal));
  if (core.isMind(ix, goal)) return h('button', { class: cls, 'aria-label': `Check in: ${goal.title}`, onclick: () => checkIn(goal) }, 'Check in');
  const done = core.progressAt(ix, goal) >= 1;
  if (goal.kind === 'done' && !kids.length) return h('button', { class: done ? 'btn' : cls, 'aria-label': `${done ? 'Not done yet' : 'Done'}: ${goal.title}`, onclick: () => record(goal, () => toggleDone(goal)) }, done ? 'Undo' : 'Done');
  return h('button', { class: done ? 'btn' : cls, 'aria-label': `Update ${goal.title}`, onclick: () => logDialog(goal) }, 'Update');
}

// ---------- logging ----------

// Saves an update, and returns what takes it back.
export function addEntry(goal, value, day, note = '') {
  const entry = put('entries', { goalId: goal.id, value, date: day, note });
  save();
  return () => {
    put('entries', { ...entry, deleted: true });
    save();
  };
}
export const toggleDone = (goal) => addEntry(goal, core.currentValue(app.data, goal) ? 0 : 1, today());

function record(goal, change, ix = core.index(app.data)) {
  let top = goal;
  while (top.parentId && ix.byId.get(top.parentId)) top = ix.byId.get(top.parentId);
  const before = core.progressAt(ix, top);
  const undo = change();
  const after = core.progressAt(core.index(app.data), top);
  toast(before < 0.5 && after >= 0.5 && after < 1 ? `Halfway there: ${top.title}` : `Updated: ${goal.title}`, undo);
}

// For a goal without a number: how it is going, in one tap, with a few words if they help.
export function checkInFields(goal) {
  const last = core.index(app.data).entries(goal.id).at(-1);
  return [last && h('p', { class: 'muted' }, `Last time, ${date(last.date)}: ${core.FEELINGS[last.value]}.${last.note ? ` “${last.note}”` : ''}`),
    h('div', { class: 'field' }, h('span', {}, 'How has it been going?'), choice('value', Object.entries(core.FEELINGS), null)),
    field('Note (optional)', h('textarea', { name: 'note', rows: 3, maxlength: 500, placeholder: 'What helped, or what to try next' })),
    field('Date', h('input', { name: 'date', type: 'date', required: true, value: today() }))];
}
const checkIn = (goal) => formDialog(goal.title, categoryName(goal.categoryId), checkInFields(goal), { save: 'Save check-in', onsave: (f) => {
  if (!f.get('value')) return 'Choose how it has been going.';
  toast(`Checked in: ${goal.title}`, addEntry(goal, Number(f.get('value')), f.get('date'), f.get('note').trim()));
} });

// Changes an update made earlier: its amount, day and note.
export function editEntry(goal, entry) {
  const mind = goal.kind === 'mind';
  const plain = goal.kind === 'done' || entry.at;
  const ix = core.index(app.data);
  // A total is changed by where it stood. The update after it is kept where it was, so nothing later moves.
  const stood = entry.at ? null : core.valueAfter(ix, goal, entry);
  const list = ix.entries(goal.id);
  const next = stood == null ? null : list[list.findIndex((e) => e.id === entry.id) + 1];
  const shift = (by) => { if (next && by) put('entries', { ...next, value: core.tidy(next.value - by) }); };
  const back = () => { put('entries', entry); if (next) put('entries', next); save(); };
  formDialog('Edit update', goal.title, [
    mind ? h('div', { class: 'field' }, h('span', {}, 'How was it going?'), choice('value', Object.entries(core.FEELINGS), String(entry.value)))
      : entry.at ? h('p', {}, h('strong', {}, sayEntry(entry.at)), h('span', { class: 'muted' }, '. To change the place, update the goal again.'))
      : !plain && field(`${goal.kind === 'level' || stood != null ? 'Where it stood' : 'How much'}${goal.unit ? `, in ${goal.unit}` : ''}`, h('input', { name: 'value', type: 'number', step: 'any', inputmode: 'decimal', required: true, value: stood ?? entry.value })),
    field('Date', h('input', { name: 'date', type: 'date', required: true, value: entry.date })),
    field('Note (optional)', h('textarea', { name: 'note', rows: 3, maxlength: 500 , value: entry.note ?? '' }))], {
    save: 'Save update',
    extra: removeButton('Remove', 'Remove this update?', () => {
      put('entries', { ...entry, deleted: true });
      shift(-entry.value);
      closeDialog();
      save();
      toast('Update removed', back);
    }),
    onsave: (f) => {
      const value = plain ? entry.value : core.tidy(Number(f.get('value')) - (stood == null ? 0 : stood - entry.value));
      if (!value && !plain && stood == null && goal.kind !== 'level') return 'Enter a number.';
      shift(value - entry.value);
      put('entries', { ...entry, value, date: f.get('date'), note: f.get('note').trim() });
      save();
      toast('Update changed', back);
    },
  });
}

// One thing on a list. It can carry a detail, such as its language, and can stand for another goal. With a number of pages
// it is a level goal, so that where you are in it counts as part of a book.
function itemDialog(list, item) {
  const { all } = scope();
  const others = all.filter((g) => g.id !== list.id && !['list', 'mind'].includes(g.kind)).map((g) => [g.id, g.title]);
  formDialog(item ? 'Edit' : 'Add to the list', list.title, [
    field('Name', h('input', { name: 'title', maxlength: 120, value: item?.title ?? '' })),
    field('Language or other detail (optional)', h('input', { name: 'detail', maxlength: 60, value: item?.detail ?? '' })),
    field('Pages (optional)', h('input', { name: 'pages', type: 'number', min: 1, step: 1, inputmode: 'numeric', value: item?.kind === 'level' ? item.target : '' }), 'With this, a half-read book counts as half.'),
    others.length > 0 && field('Counts as done', h('select', { name: 'follows' }, h('option', { value: '' }, 'When I check it off'), h('optgroup', { label: 'When this goal is done' }, options(others, item?.follows))))], {
    save: item ? 'Save' : 'Add',
    extra: item && removeButton('Remove', 'Take it off the list?', () => {
      put('goals', { ...item, deleted: true });
      closeDialog();
      save();
      toast(`Removed: ${item.title}`, () => { put('goals', { ...item, deleted: false }); save(); });
    }),
    onsave: (f) => {
      const follows = f.get('follows') || null;
      const title = f.get('title').trim() || others.find(([id]) => id === follows)?.[1];
      if (!title) return 'Give it a name.';
      const pages = follows ? 0 : Number(f.get('pages'));
      const had = item?.kind === 'level' ? item.target : 1;
      // What was logged is kept in step: finished stays finished, and a page stays that page.
      if (item && (pages || 1) !== had) {
        for (const e of core.entriesOf(app.data, item.id)) {
          const value = e.value >= had ? pages || 1 : pages && item.kind === 'level' ? e.value : 0;
          if (value !== e.value) put('entries', { ...e, value });
        }
      }
      put('goals', { order: Date.now(), ...item, year: list.year, parentId: list.id, categoryId: list.categoryId, kind: pages ? 'level' : 'done', source: null, start: pages ? 0 : null, target: pages || null, unit: pages ? 'pages' : '', startDate: list.startDate, due: list.due, title, detail: f.get('detail').trim(), follows });
      save();
    },
  });
}

// The number a person thinks of for a goal, and can change: this week's count when it has a rate, and otherwise where it stands.
export function tally(ix, goal, day) {
  if (!core.rateOf(goal)) return { now: core.valueAt(ix, goal), of: goal.target, when: '' };
  const past = day !== today();
  return { now: core.thisPeriod(ix, goal, day), of: core.rateNow(ix, goal, day), when: { day: past ? 'that day' : 'today', week: past ? 'that week' : 'this week', month: past ? 'that month' : 'this month' }[goal.rate.per] };
}
// One number to change: where it stands now, or this week's count for a goal with a rate. + and - change it by 1.
export function logFields(goal) {
  const ix = core.index(app.data);
  const book = ix.byId.get(goal.parentId)?.kind === 'list';
  const of = goal.unit ? `, in ${goal.unit}` : '';
  const input = h('input', { id: 'amount', name: 'value', type: 'number', step: 'any', inputmode: 'decimal', required: true, onfocus: () => input.select() });
  const ask = h('p', { class: 'muted ask' });
  let shown = '';
  // For an earlier day, a goal with a rate shows the count of that day's week or month.
  const show = (day) => {
    const { now, of: goalOf, when } = tally(ix, goal, day);
    const untouched = input.value === shown;
    shown = String(Math.round(now * 100) / 100);
    if (untouched) input.value = shown;
    ask.textContent = book ? 'What page are you on?' : when ? `How many ${when}${of}? The goal is ${amount(goalOf, goal.unit)}.` : `Where are you now${of}?`;
    input.setAttribute('aria-label', `Now at${when ? ` ${when}` : ''}${of}`);
  };
  show(today());
  const bump = (n) => { const next = core.tidy(Number(input.value || 0) + n); input.value = goal.kind === 'level' ? next : Math.max(0, next); };
  const more = logMore();
  more.querySelector('[name=date]').addEventListener('change', (e) => { if (core.rateOf(goal) && e.target.value) show(e.target.value); });
  return [ask, h('div', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': 'One less', onclick: () => bump(-1) }, '−'), input, h('button', { type: 'button', 'aria-label': 'One more', onclick: () => bump(1) }, '+')),
    book && h('button', { type: 'button', class: 'btn quiet', onclick: () => { input.value = goal.target; } }, `Finished, all ${withUnit(goal.target, goal.unit)}`), more];
}
// What to save for the number that was filled in: a level keeps the number itself, and anything else how much it changed. null
// when nothing changed.
export function readLog(goal, f) {
  const next = Number(f.get('value'));
  if (goal.kind === 'level') return next;
  const { now } = tally(core.index(app.data), goal, f.get('date'));
  return next === Math.round(now * 100) / 100 ? null : core.tidy(next - now) || null;
}
const logMore = () => h('div', { class: 'pair' }, field('Date', h('input', { name: 'date', type: 'date', required: true, value: today() })), field('Note (optional)', h('input', { name: 'note', maxlength: 200 })));

// The right questions for a goal: a book and chapter, or one number. saveUpdate gives { text, undo }, or what is missing.
export const updateFields = (goal) => (readerOf(core.index(app.data), goal) ? placeFields(goal) : logFields(goal));
export function saveUpdate(goal, f) {
  if (readerOf(core.index(app.data), goal)) return savePlace(goal, f);
  const value = readLog(goal, f);
  if (value == null) return 'Change the number first.';
  const day = f.get('date');
  const undo = addEntry(goal, value, day, f.get('note').trim());
  const { now, when } = tally(core.index(app.data), goal, day);
  return { text: goal.kind === 'level' ? withUnit(value, goal.unit) : `${withUnit(now, goal.unit)}${when ? ` ${when}` : ''}`, undo };
}

export function logDialog(goal) {
  const ix = core.index(app.data);
  const kids = ix.kids(goal.id);
  const sub = goal.parentId ? ix.byId.get(goal.parentId)?.title : categoryName(goal.categoryId);
  const top = [scaleOf(ix, goal), h('p', { class: 'between' }, h('span', {}, whereText(ix, goal)), h('strong', {}, paceText(ix, goal))), weekText(ix, goal) && h('p', { class: 'muted' }, weekText(ix, goal))];
  if (goal.kind === 'list') return showDialog(goal.title, sub, top, listRows(ix, goal), h('button', { class: 'btn', onclick: () => itemDialog(goal) }, 'Add to the list'));
  if (kids.length && !readerOf(ix, goal)) {
    return showDialog(goal.title, sub, top, h('h3', {}, 'Which sub-goal?'), h('ul', { class: 'rows' }, kids.map((k) => h('li', { class: 'partrow' },
      h('span', {}, h('strong', {}, k.title), h('small', {}, whereText(ix, k))), charts.bar(core.progressAt(ix, k), k.title), logButton(ix, k)))));
  }
  formDialog(goal.title, sub, [top, updateFields(goal)], { onsave: (f) => {
    const saved = saveUpdate(goal, f);
    if (typeof saved === 'string') return saved;
    record(goal, () => saved.undo, ix);
  } });
}

// Everything logged on one day, from pressing a square in the heatmap.
export function dayDialog(day, list) {
  const ix = core.index(app.data);
  showDialog(date(day, { weekday: 'long', month: 'long' }), null, h('ul', { class: 'rows' }, list.map(({ goal, entry }) => h('li', { class: 'between' },
    h('span', {}, h('strong', {}, goal.title), entry.note && h('small', {}, entry.note)), h('span', {}, entryText(ix, goal, entry))))));
}
// What an update says: where the goal stood after it. For something regular, how much was done.
export function entryText(ix, goal, e) {
  if (goal.kind === 'mind') return core.FEELINGS[e.value] ?? '';
  if (goal.kind === 'done') return e.value ? 'Done' : 'Not done';
  return e.at ? sayEntry(e.at) : withUnit(core.valueAfter(ix, goal, e) ?? e.value, goal.unit);
}

// ---------- adding and changing goals ----------

// One window for every kind of goal. It asks for a name, how you will know, and one row of numbers. The rest are rows with a
// sensible answer already in them. Typing a name like "Read 24 books" fills in what it can, until the person picks for themselves.
const PER = { day: 'a day', week: 'a week', month: 'a month', year: 'a year' };
const row2 = (label, input) => h('label', { class: 'opt' }, h('span', {}, label), input);
const fold = (label, now, ...body) => h('details', { class: 'opt' }, h('summary', {}, h('span', {}, label), now), body);

// parent makes it a sub-goal, and categoryId is where a new goal starts out.
export function goalDialog(goal, parent, categoryId = app.category) {
  const available = metrics();
  const wasUnit = parent && core.rollup(core.index(app.data), parent)?.unit;
  const g = goal ?? { kind: wasUnit ? 'total' : null, year: app.year, categoryId: parent ? parent.categoryId : categoryId === 'none' ? null : categoryId, parentId: parent?.id ?? null, unit: wasUnit ?? '' };
  const isList = goal?.kind === 'list';
  const plain = (kind) => ['done', 'mind'].includes(kind); // no number
  const hasKids = goal && !isList && core.childrenOf(app.data, goal.id).length > 0;
  let own = Boolean(goal || wasUnit); // Once the person has chosen something, the name no longer changes it.
  const mine = () => { own = true; };
  const number = (name, value) => h('input', { name, type: 'number', step: 'any', inputmode: 'decimal', value: value ?? '', oninput: () => { mine(); show(); } });

  const title = h('input', { name: 'title', required: true, maxlength: 120, autocomplete: 'off', value: g.title ?? '', placeholder: parent ? '' : 'Read 24 books', oninput: () => guess() });
  const types = h('div', { class: 'field' }, h('span', {}, 'How will you know you did it?'),
    choice('type', Object.entries(core.TYPES).filter(([k]) => !g.parentId || !['list', 'mind'].includes(k)).map(([k, v]) => [k, v.label]), g.kind && core.typeOf(g), () => { mine(); show(); }));
  const hint = h('p', { class: 'muted hint' });
  const start = field('Starting at', number('start', g.start));
  const target = field('', number('target', g.rate ? g.rate.count : g.target));
  const unit = field('Of what', h('input', { name: 'unit', maxlength: 20, autocapitalize: 'none', autocomplete: 'off', value: g.unit ?? '', oninput: () => { mine(); show(); } }));
  const per = field('How often', h('select', { name: 'per', onchange: () => { mine(); show(); } }, h('option', { value: '' }, 'in total'), options(Object.entries(PER), g.rate?.per)));
  const numbers = h('div', { class: 'numbers' }, start, target, unit, per);
  const sum = h('p', { class: 'sum', 'aria-live': 'polite' });

  const groups = available.reduce((out, m) => out.set(m.group, [...(out.get(m.group) ?? []), m]), new Map());
  const lost = g.source && !available.some((m) => m.id === g.source);
  const source = h('select', { name: 'source', onchange: () => {
    const m = available.find((x) => x.id === source.value);
    mine();
    if (m) {
      const next = sources.suggest(m, app.year);
      // Keeps a name the person typed. Numbers belong to the old measure, so they are replaced.
      if (!title.value.trim() || title.value === given) title.value = given = next.title;
      set({ type: sources.kindOf(m), ...next });
    }
    show();
  } }, h('option', { value: '' }, 'I log it myself'), lost && h('option', { value: g.source, selected: true }, `From ${appOf(g)}`),
  [...groups].map(([name, list]) => h('optgroup', { label: name }, options(list.map((m) => [m.id, m.label]), g.source))));
  let given = '';

  const when = h('span', { class: 'now' });
  // Something regular that is added in March starts in March, so that it does not begin behind. A total is for the whole year.
  let dated = Boolean(goal || parent);
  const first = `${g.year}-01-01`;
  const fromToday = today() > first && today() < `${g.year}-12-31`;
  const day = (label, name, value) => field(label, h('input', { name, type: 'date', required: true, value, onchange: () => { dated = true; show(); } }));
  const dates = fold('When', when, h('div', { class: 'pair' }, day('Starts', 'startDate', g.startDate ?? parent?.startDate ?? first), day('Finish by', 'due', g.due ?? parent?.due ?? `${g.year}-12-31`)));
  const count = h('span', { class: 'now' });
  const sizeRow = row2('Size', h('select', { name: 'size' }, options(Object.entries(core.SIZES).map(([k, v]) => [k, `${v.label}, ${v.note}`]), g.size ?? 'm')));
  // A goal without a number starts out as one that is not tracked, until the person says otherwise.
  let chose = typeof g.tracked === 'boolean';
  const tracked = h('input', { type: 'checkbox', name: 'tracked', checked: goal ? core.isTracked(goal, app.data.goals) : true, onchange: () => { chose = true; } });
  const trackRow = !g.parentId && h('label', { class: 'opt trackopt' }, h('span', {}, 'Track this goal', h('small', {}, 'Off: it stays out of the board, Orbit and Charts')), tracked);
  // A goal of chapters can be updated by book and chapter. The name decides, unless the person does.
  const scriptureRow = h('label', { class: 'opt', hidden: true }, h('span', {}, 'Update by book and chapter'), h('select', { name: 'scripture' }, options([['', 'When the name says so'], ['bom', 'Book of Mormon'], ['nt', 'New Testament'], ['off', 'No, by number']], g.scripture ?? '')));
  const parts = !goal && !parent && fold('Sub-goals', count, h('div', { class: 'field' },
    h('textarea', { name: 'parts', rows: 4, 'aria-label': 'Sub-goals, one on each line', placeholder: 'One on each line, such as\nGospels 89\nActs 28', oninput: () => { mine(); show(); } }),
    h('small', {}, 'A number at the end is how many it has. Leave it off for a step you check off.')));

  const val = (name) => source.form.elements[name]?.value ?? '';
  const set = (next) => {
    const f = source.form.elements;
    if (next.type) f.type.value = next.type;
    for (const name of ['target', 'unit', 'per', 'start', 'parts']) if (f[name]) f[name].value = next[name] ?? '';
  };
  const guess = () => {
    if (own || source.value) return;
    const next = core.readGoal(title.value);
    for (const r of source.form.elements.type) r.checked = false;
    set(next ?? {});
    show();
  };
  // A number in a book's title is part of its name.
  const list = () => (!parts || parts.hidden ? [] : val('type') === 'list' ? val('parts').split('\n').map((l) => l.trim()).filter(Boolean).map((title) => ({ title, target: null })) : core.readParts(val('parts')));

  // Fits the window to the kind of goal, and says in words what it comes to.
  const show = () => {
    if (!hasKids) showKind();
    if (!chose) tracked.checked = hasKids || val('type') !== 'mind';
    const [from, to] = [val('startDate'), val('due')];
    when.textContent = from === first && to === `${g.year}-12-31` ? `All of ${g.year}` : from && to ? `${date(from)} to ${date(to, to.slice(0, 4) === String(g.year) ? {} : { year: 'numeric' })}` : '';
    count.textContent = list().length || 'None';
    sum.textContent = hasKids ? '' : comesTo(val('type'), from, to);
    sum.hidden = !sum.textContent;
  };
  const showKind = () => {
    const m = available.find((x) => x.id === source.value);
    const type = val('type');
    const linked = Boolean(source.value);
    const rated = type === 'regular' || type === 'limit';
    scriptureRow.hidden = linked || g.parentId || !['total', 'regular'].includes(type) || !/^chapters?$/i.test(val('unit').trim());
    types.hidden = linked || isList;
    sizeRow.hidden = type === 'mind';
    numbers.hidden = !type || plain(type);
    start.hidden = !(type === 'level' || (type === 'total' && Number(val('start'))));
    per.hidden = linked || !rated;
    const inTotal = per.querySelector('option[value=""]');
    inTotal.hidden = inTotal.disabled = type === 'regular';
    if (type === 'regular' && !val('per')) source.form.elements.per.value = 'week';
    target.firstChild.textContent = { level: 'Goal', limit: 'No more than', regular: 'How many' }[type] ?? 'How many';
    source.form.elements.unit.placeholder = { regular: 'times', level: 'lb', limit: '$', list: 'books' }[type] ?? 'books';
    // The app decides how a linked goal is measured.
    hint.textContent = linked ? (!m ? 'This is not available right now. Its progress so far is kept.'
      : `${{ add: 'Everything logged between its two dates is added up.', level: 'Follows the latest value you logged.', best: `Counts your ${m.lower ? 'lowest' : 'highest'} result between its two dates.`, once: 'Done as soon as there is one between its two dates.' }[m.mode]}${['min', 'hr'].includes(m.unit) ? ' Enter times as decimals: 25.5 is 25:30.' : ''}`)
      : core.TYPES[type]?.hint ?? '';
    if (parts) {
      parts.hidden = linked || !['total', 'done', 'list'].includes(type);
      parts.querySelector('summary span').textContent = type === 'list' ? 'On the list so far' : 'Sub-goals';
      parts.querySelector('small').hidden = type === 'list';
      parts.querySelector('textarea').placeholder = `One on each line, such as\n${type === 'list' ? 'The Hobbit\nEmma' : 'Gospels 89\nActs 28'}`;
    }
    source.parentElement.hidden = plain(type) && type !== 'done' || type === 'list' || (!available.length && !g.source);
    if (!dated) source.form.elements.startDate.value = rated && !linked && fromToday ? today() : first;
  };
  const comesTo = (type, from, to) => {
    const n = Number(val('target'));
    const u = val('unit').trim() || (type === 'regular' ? 'times' : '');
    if (!n || !from || !to || to < from) return '';
    if (type === 'level') return Number(val('start')) && Number(val('start')) !== n ? `${withUnit(Math.abs(n - Number(val('start'))), u)} ${n < Number(val('start')) ? 'less' : 'more'} than now, by ${date(to)}.` : '';
    if (['regular', 'limit'].includes(type) && val('per') === 'year') return `${withUnit(n, u)} by ${date(to)}.`;
    if (['regular', 'limit'].includes(type) && val('per')) return `That comes to ${withUnit(core.rateTarget({ count: n, per: val('per') }, from, to), u)} by ${date(to)}.`;
    if (type !== 'total' && type !== 'limit') return '';
    const days = core.daysBetween(from, to) + 1;
    const [each, name] = [[1, 'day'], [7, 'week'], [365 / 12, 'month']].map(([d, w]) => [((n - (type === 'total' ? Number(val('start')) : 0)) * d) / days, w]).find(([x, w]) => x >= 1 || w === 'month');
    return days > 31 && each >= 1 ? `About ${withUnit(Math.round(each * (each < 10 ? 10 : 1)) / (each < 10 ? 10 : 1), u)} a ${name}.` : '';
  };

  formDialog(goal ? 'Edit goal' : parent ? 'New sub-goal' : 'New goal', parent?.title, [
    // Its own updates stop counting once it has sub-goals, so say so before the first one is made.
    parent && core.entriesOf(app.data, parent.id).length > 0 && !core.childrenOf(app.data, parent.id).length && h('p', { class: 'muted' }, `Once it has sub-goals, the progress of “${parent.title}” comes from them. What you logged on it stays in its history, but no longer counts.`),
    field(goal ? 'Name' : 'What do you want to do?', title),
    hasKids ? h('p', { class: 'muted' }, 'Progress comes from its sub-goals.') : [!goal && [types, hint], numbers, sum],
    // What is changed most is in view, and the rest is one press away.
    h('div', { class: 'opts' },
      !g.parentId && row2('Category', h('select', { name: 'categoryId' }, h('option', { value: '' }, 'None'), options(categoryOptions(), g.categoryId))),
      dates, parts,
      h('details', { class: 'opt moreopts' }, h('summary', {}, h('span', {}, 'More options')), h('div', { class: 'opts' },
        goal && !hasKids && [types, hint], !g.parentId && sizeRow, scriptureRow, trackRow,
        h('label', { class: 'opt', hidden: hasKids || (!available.length && !g.source) }, h('span', {}, 'Updates'), source))))],
  { save: goal ? 'Save goal' : 'Add goal',
    extra: goal && removeButton('Delete', 'Delete it and its history?', () => {
      const gone = core.family(core.index(app.data), goal);
      for (const x of gone) put('goals', { ...x, deleted: true });
      closeDialog();
      if (location.hash === `#/goal/${goal.id}`) location.hash = '#/goals';
      save();
      toast(`Deleted: ${goal.title}`, () => { for (const x of gone) put('goals', { ...x, deleted: false }); save(); });
    }),
    onsave: (f) => {
      let name = f.get('title').trim();
      if (!name) return 'Give the goal a name.';
      const when2 = { startDate: f.get('startDate'), due: f.get('due') };
      if (when2.due < when2.startDate) return 'The finish date is before the start date.';
      const place = g.parentId ? g.categoryId : f.get('categoryId') || null;
      const size = f.get('size') === 'm' ? null : f.get('size'); // A sub-goal has none.
      const kept = chose ? tracked.checked : null;
      if (hasKids) {
        put('goals', { ...g, title: name, categoryId: place, size, tracked: kept, ...when2 });
        // Sub-goals sit in the same category as their goal.
        for (const k of core.family(core.index(app.data), goal).slice(1)) if (k.categoryId !== place) put('goals', { ...k, categoryId: place });
        return void save();
      }
      const type = f.get('type');
      if (!type) return 'Choose how you will know you did it.';
      const steps = list();
      const counted = steps.length > 0 && steps.every((p) => p.target);
      const linked = available.find((m) => m.id === f.get('source'));
      let kind = type === 'regular' || (type === 'done' && counted) ? 'total' : type;
      if (f.get('source') && !linked) kind = g.kind;
      const from = start.hidden ? 0 : Number(f.get('start') || 0);
      let goalNumber = Number(f.get('target'));
      let rate = null;
      // A fresh start may have made the target smaller than the rate comes to over the whole year.
      const same = goal?.rate && goal.rate.count === goalNumber && goal.rate.per === f.get('per') && goal.startDate === when2.startDate && goal.due === when2.due;
      if (counted) goalNumber = steps.reduce((n, p) => n + p.target, 0);
      else if (!plain(kind)) {
        if (f.get('target') === '' || (kind !== 'level' && kind !== 'limit' && goalNumber <= 0) || goalNumber < 0 && kind === 'limit') return 'Enter a number to aim for.';
        if (kind === 'level' && goalNumber === from) return 'The goal should be different from where you start.';
        if (kind === 'total' && goalNumber <= from) return 'To count down to a lower number, choose “Get to a level”.';
        // Without this, a time goal starting from 0 would look finished on the first run.
        if (linked?.lower && from <= goalNumber) return 'Lower is better for this one, so the start should be higher than the goal.';
        if (!per.hidden && f.get('per') && goalNumber > 0) {
          rate = { count: goalNumber, per: f.get('per') };
          goalNumber = same ? goal.target : core.rateTarget(rate, when2.startDate, when2.due);
        }
      }
      // "Read 12 books" becomes "Read 14 books" along with its number.
      if (goal && name === goal.title && !rate && goal.target !== goalNumber) name = name.replace(new RegExp(`(?<![\\d.,])${goal.target}(?![\\d.,]*\\d)`), goalNumber);
      const counts = f.get('unit').trim() || (type === 'regular' ? 'times' : '');
      const made = put('goals', { ...g, title: name, kind, rate, scripture: f.get('scripture') || null, size, tracked: kept, source: f.get('source') || null, categoryId: place, start: plain(kind) ? null : from, target: plain(kind) ? null : goalNumber, unit: plain(kind) ? '' : counts, autoStart: Boolean(g.autoStart && linked && from === g.start), order: g.order ?? Date.now(), ...when2 });
      if (isList) for (const k of core.childrenOf(app.data, goal.id)) put('goals', { ...k, categoryId: place, ...when2 });
      steps.forEach((p, i) => put('goals', { year: g.year, parentId: made.id, categoryId: place, title: p.title, kind: p.target ? 'total' : 'done', source: null, start: p.target ? 0 : null, target: p.target, unit: p.target ? counts : '', order: i, ...when2 }));
      applyFeeds();
      if (!goal && !parent) unfoldFor(place);
      save();
      if (!goal && !core.isTracked(made, app.data.goals)) toast('Added under “Not tracked”, at the bottom of Goals');
      // The goal that completes the first board says so, wherever it was added.
      if (!goal && !parent && !core.isArranged(app.data) && scope().all.length === core.BOARD_AT) toast('Your board is ready');
    } });
  show();
  if (!goal) title.focus();
}

// ---------- categories ----------

export function categoryDialog(category, parentId = category?.parentId ?? null) {
  const cats = core.categories(app.data);
  const hasSubs = category && cats.some((c) => c.parentId === category.id);
  const places = cats.filter((c) => !c.parentId && c.id !== category?.id).map((c) => [c.id, c.name]);
  formDialog(category ? 'Edit category' : parentId ? 'New subcategory' : 'New category', null, [
    field('Name', h('input', { name: 'name', required: true, maxlength: 40, value: category?.name ?? '', placeholder: parentId ? 'Such as Japanese' : 'Such as Language' })),
    places.length > 0 && !hasSubs && field('Inside', h('select', { name: 'parentId' }, h('option', { value: '' }, 'Nothing, it is a main category'), options(places, parentId)))], {
    save: category ? 'Save category' : 'Add category',
    extra: category && removeButton('Delete', hasSubs ? 'Delete it? Its goals and subcategories are kept' : 'Delete it? Goals are kept', () => {
      put('categories', { ...category, deleted: true });
      closeDialog();
      save();
      toast(`Deleted: ${category.name}`, () => { put('categories', { ...category, deleted: false }); save(); });
    }),
    onsave: (f) => {
      const name = f.get('name').trim();
      if (!name) return 'Enter a name.';
      put('categories', { order: Date.now(), ...category, name, parentId: f.get('parentId') || null });
      // A new category is empty, so a chosen filter would hide it.
      if (!category && app.category !== f.get('parentId')) app.category = null;
      save();
    },
  });
}

// Moves a category up or down among those beside it.
function moveCategory(c, step) {
  const beside = core.categories(app.data).filter((x) => x.parentId === c.parentId);
  const at = beside.findIndex((x) => x.id === c.id);
  beside.splice(at + step, 0, ...beside.splice(at, 1));
  beside.forEach((x, order) => { if (x.order !== order) put('categories', { ...x, order }); });
  save();
}
export function categoryMenu(c) {
  const beside = core.categories(app.data).filter((x) => x.parentId === c.parentId);
  const at = beside.findIndex((x) => x.id === c.id);
  return menuButton({ label: `Options for ${c.name}`, cls: 'icon', content: icon('more', 20), items: () => [
    { label: 'Edit', run: () => categoryDialog(c) },
    !c.parentId && { label: 'Add a subcategory', run: () => categoryDialog(null, c.id) },
    at > 0 && { label: 'Move up', run: () => moveCategory(c, -1) },
    at < beside.length - 1 && { label: 'Move down', run: () => moveCategory(c, 1) },
    { label: 'Reorder all', run: () => showDialog('Reorder categories', 'Drag them, or use the arrow keys', categoryList()) },
    { label: 'Delete', danger: true, run: () => deleteCategory(c) },
  ] });
}
function deleteCategory(c) {
  put('categories', { ...c, deleted: true });
  save();
  toast(`Deleted: ${c.name}. Its goals are kept`, () => { put('categories', { ...c, deleted: false }); save(); });
}
// The categories in a short list, to drag into order. A category takes its subcategories along.
export function categoryList(more) {
  const cats = core.categories(app.data);
  const listOf = (parentId) => {
    const list = h('ul', { class: 'cats' }, cats.filter((c) => c.parentId === parentId).map((c) => h('li', { 'data-id': c.id },
      h('div', { class: 'catrow' }, grip(`Move ${c.name}. Drag it, or use the arrow keys.`), h('span', {}, c.name), more?.(c)), !parentId && cats.some((s) => s.parentId === c.id) && listOf(c.id))));
    sortable([list], { handle: '.grip', ondrop: (_, ids) => { ids.forEach((id, order) => put('categories', { ...app.data.categories.find((c) => c.id === id), order })); save(); } });
    return list;
  };
  return listOf(null);
}

// ---------- screens ----------

const opened = new Set(); // goals whose parts are unfolded
// With many goals, each category is one line until it is opened. What is open is remembered on this device.
const FOLD_AT = 12;
const openCats = new Set(load(KEY.open) ?? []);
const setOpen = (ids, open) => { for (const id of ids) openCats[open ? 'add' : 'delete'](id); keep(KEY.open, [...openCats]); };
const unfoldFor = (id) => setOpen([core.categories(app.data).find((c) => c.id === id)?.parentId ?? id ?? 'none'], true);

function row(ix, goal) {
  const kids = ix.kids(goal.id);
  const isList = goal.kind === 'list';
  const unfold = kids.length > 0 || isList;
  return h('li', { class: 'card goal', 'data-id': goal.id },
    h('div', { class: 'goalrow' },
      grip(`Move ${goal.title}. Drag it, or use the arrow keys.`),
      h('a', { class: 'name', href: `#/goal/${goal.id}` }, h('strong', {}, goal.title), h('span', { class: isBehind(ix, goal) ? 'behind' : 'muted' }, paceText(ix, goal))),
      h('div', { class: 'how' }, scaleOf(ix, goal), h('div', { class: 'between' }, h('span', { class: 'muted' }, whereText(ix, goal), weekText(ix, goal) && h('small', {}, weekText(ix, goal))), !unfold && !goal.source && addSub(goal, true))),
      h('strong', { class: 'pct' }, core.isMind(ix, goal) ? '' : pct(core.progressAt(ix, goal))),
      h('button', { class: 'icon untrack', 'aria-label': `Don’t track ${goal.title}`, 'data-tip': 'Don’t track', onclick: () => trackOne(ix, goal, false) }, icon('hide', 18)),
      logButton(ix, goal)),
    unfold && h('details', { open: opened.has(goal.id), ontoggle: (e) => (e.currentTarget.open ? opened.add(goal.id) : opened.delete(goal.id)) },
      h('summary', {}, isList ? (kids.length < goal.target ? `${kids.length} of ${goal.target} named` : `${kids.length} on the list`) : `${kids.length} ${kids.length === 1 ? 'sub-goal' : 'sub-goals'}`),
      isList ? listRows(ix, goal) : h('ul', { class: 'rows' }, kids.map((k) => partRow(ix, k))), addSub(goal)));
}
const addSub = (goal, brief) => h('button', { class: `btn quiet addsub${brief ? ' brief' : ''}`, 'aria-label': `${goal.kind === 'list' ? 'Add to' : 'Add a sub-goal to'} ${goal.title}`, onclick: () => { opened.add(goal.id); (goal.kind === 'list' ? itemDialog(goal) : goalDialog(null, goal)); } }, icon('plus', 14), goal.kind === 'list' ? 'Add to the list' : brief ? 'Sub-goal' : 'Add a sub-goal');
// What is on a list, with an empty line for each one that is still to be named.
function listRows(ix, goal) {
  const box = h('div', {});
  // Naming one leaves the next empty line ready, wherever the list is shown.
  const draw = (next) => { box.replaceChildren(rows(core.index(app.data), goal, draw)); if (next) box.querySelector('.slot input')?.focus(); };
  box.append(rows(ix, goal, draw));
  return box;
}
const oneOf = (unit) => withUnit(1, unit || 'items').replace(/^1 /, '');
function rows(ix, goal, draw) {
  const kids = ix.kids(goal.id);
  const left = goal.target - kids.length;
  return h('ul', { class: 'rows' }, kids.map((k) => {
    const other = ix.byId.get(k.follows);
    const done = core.progressAt(ix, k) >= 1;
    return h('li', { class: 'between' }, h('button', { class: 'item', 'aria-label': `Edit ${k.title}`, onclick: () => itemDialog(goal, k) }, h('strong', {}, k.title), h('small', {}, [k.detail, done ? 'Done' : k.kind === 'level' && core.valueAt(ix, k) ? `Page ${amount(core.valueAt(ix, k))} of ${amount(k.target)}` : k.kind === 'level' ? `${amount(k.target)} pages` : other && `Counts when “${other.title}” is done`].filter(Boolean).join('. '))),
      other ? h('a', { class: 'btn', href: `#/goal/${other.id}`, onclick: closeDialog, 'aria-label': `Open ${other.title}` }, 'Open') : logButton(ix, k, 'btn'));
  }), ...Array.from({ length: Math.min(Math.max(0, left), SLOTS) }, (_, i) => slot(goal, kids.length + i + 1, draw)), left > SLOTS && h('li', { class: 'muted' }, `${left - SLOTS} more to name after these`));
}
const SLOTS = 5;
function slot(goal, n, draw) {
  const name = `Name ${oneOf(goal.unit)} ${n}`;
  const add = (next) => {
    const title = input.value.trim();
    if (!title) return;
    input.value = '';
    put('goals', { order: Date.now(), year: goal.year, parentId: goal.id, categoryId: goal.categoryId, kind: 'done', source: null, start: null, target: null, unit: '', startDate: goal.startDate, due: goal.due, title, detail: '', follows: null });
    save();
    // With a window open, the page behind it waits, so the list there is drawn here.
    if (box.isConnected) draw(next);
    else if (next) document.querySelector(`[data-slots="${CSS.escape(goal.id)}"] input`)?.focus();
  };
  const input = h('input', { maxlength: 120, placeholder: name, 'aria-label': name, autocomplete: 'off', enterkeyhint: 'next', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); add(true); } }, onchange: () => add(false) });
  const box = h('li', { class: 'slot', 'data-slots': goal.id }, input);
  return box;
}
const partRow = (ix, k) => h('li', { class: 'partrow' }, h('a', { href: `#/goal/${k.id}` }, h('strong', {}, k.title), h('small', {}, whereText(ix, k))), charts.bar(core.progressAt(ix, k), k.title), logButton(ix, k, 'btn'));

export function goalsScreen() {
  const { ix, all, cats, inside } = scope();
  const lists = [];
  const listOf = (id, goals) => {
    const list = h('ul', { class: 'goallist', 'data-category': id }, goals.map((g) => row(ix, g)));
    lists.push(list);
    return list;
  };
  const folds = all.length > FOLD_AT && !app.category;
  const head = (id, name, goals, more) => {
    const open = !folds || openCats.has(id);
    const late = goals.filter((g) => isBehind(ix, g)).length;
    const count = core.measured(ix, goals);
    return { open, el: h('div', { class: `cathead${folds ? ' folds' : ''}` }, folds ? h('h2', {}, h('button', { class: 'foldbtn', 'aria-expanded': String(open), 'aria-label': `${name}, ${goals.length} ${goals.length === 1 ? 'goal' : 'goals'}`, onclick: () => { setOpen([id], !open); on.change(); } },
      h('i', { 'aria-hidden': 'true' }, '›'), h('span', {}, name, h('small', {}, `${goals.length} ${goals.length === 1 ? 'goal' : 'goals'}`, late > 0 && h('b', { class: 'behind' }, `, ${late} to catch up`))), h('strong', {}, count.length ? pct(core.mean(count, (g) => core.progressAt(ix, g))) : ''))) : h('h2', {}, name), more) };
  };
  const tops = [...cats.filter((c) => !c.parentId).map((c) => c.id), 'none'];
  const every = tops.every((id) => openCats.has(id) || (id === 'none' && !inside('none').length));
  // Its own goals, then its subcategories. A category without either still shows, so that goals can be added or dropped in.
  const section = (c) => {
    const own = all.filter((g) => g.categoryId === c.id);
    const subs = cats.filter((s) => s.parentId === c.id);
    // Nothing in it is tracked, so it may not be needed any more. Its goals stay under "Not tracked".
    const idle = !inside(c.id).length && !subs.length ? ix.untracked.filter((g) => g.year === app.year && g.categoryId === c.id).length : 0;
    const more = [idle > 0 && h('button', { class: 'btn quiet', 'aria-label': `Delete the category ${c.name}`, onclick: () => deleteCategory(c) }, 'Delete category'), categoryMenu(c), h('button', { class: 'icon plus', 'aria-label': `Add a goal to ${c.name}`, title: `Add a goal to ${c.name}`, onclick: () => goalDialog(null, null, c.id) }, icon('plus', 18))];
    const { open, el } = c.parentId ? { open: true, el: h('div', { class: 'cathead' }, h('h3', {}, c.name), more) } : head(c.id, c.name, inside(c.id), more);
    return h('section', { class: c.parentId ? 'subcategory' : folds ? `foldcat${open ? ' open' : ''}` : null }, el, open && [(own.length > 0 || !subs.length) && listOf(c.id, own), subs.map(section)]);
  };
  const loose = inside('none');
  const none = loose.length > 0 && (!app.category || app.category === 'none') && head('none', 'No category', loose);
  const out = [!all.length && !ix.untracked.some((g) => g.year === app.year) && emptyYear(), all.length > 0 && h('div', { class: 'row foldall' }, h('button', { class: 'btn quiet', onclick: sizesDialog }, 'Set sizes'), folds && h('button', { class: 'btn quiet', onclick: trackDialog }, 'Choose what to track'), folds && h('button', { class: 'btn quiet', onclick: () => { setOpen(tops, !every); on.change(); } }, every ? 'Close all' : 'Open all')),
    cats.filter((c) => (app.category ? c.id === app.category : !c.parentId)).map(section),
    none && h('section', { class: folds ? `foldcat${none.open ? ' open' : ''}` : null }, none.el, none.open && listOf('none', loose))];
  sortable(lists, { handle: '.grip', ondrop: (list, ids) => {
    const categoryId = list.dataset.category === 'none' ? null : list.dataset.category;
    ids.forEach((id, i) => {
      const g = app.data.goals.find((x) => x.id === id);
      const moved = (g.categoryId ?? null) !== categoryId;
      if (moved || g.order !== i) put('goals', { ...g, categoryId, order: i });
      if (moved) for (const k of core.family(core.index(app.data), g).slice(1)) put('goals', { ...k, categoryId });
    });
    save();
  } });
  return [...out, untrackedList(ix), asideList(ix)];
}

export const emptyYear = () => h('section', { class: 'card empty' }, h('h2', {}, `No goals for ${app.year} yet`), h('p', { class: 'muted' }, `Add your first one. Once you have ${core.BOARD_AT}, your board makes itself.`), h('button', { class: 'btn primary', onclick: () => goalDialog() }, 'New goal'));

export function goalScreen(id) {
  const ix = core.index(app.data);
  const goal = ix.byId.get(id);
  if (!goal) return [h('section', { class: 'card empty' }, h('h2', {}, 'This goal is no longer here'), h('a', { class: 'btn', href: '#/goals' }, 'See all goals'))];
  const parent = ix.byId.get(goal.parentId);
  const kids = ix.kids(goal.id);
  const off = ix.untracked.includes(goal);
  const mind = core.isMind(ix, goal);
  const all = core.rollup(ix, goal);
  const nests = kids.length > 0 || goal.kind === 'list';
  const history = core.family(ix, goal).flatMap((g) => ix.entries(g.id).map((e) => ({ g, e }))).sort((a, b) => b.e.date.localeCompare(a.e.date) || b.e.createdAt - a.e.createdAt);
  // Everything about a goal that is not needed each time waits in here.
  const more = menuButton({ label: `More for ${goal.title}`, cls: 'icon', content: icon('more', 20), items: () => [
    { label: 'Edit goal', run: () => goalDialog(goal) },
    !goal.source && (goal.kind === 'list' ? { label: 'Add to the list', run: () => itemDialog(goal) } : { label: 'Add a sub-goal', run: () => goalDialog(null, goal) }),
    core.canName(ix, goal) && { label: 'Name each one', run: () => { put('goals', { ...goal, kind: 'list', rate: null, start: 0 }); save(); toast('Now a list. Name each one below', () => { put('goals', goal); save(); }); } },
    !goal.parentId && !goal.aside && { label: off ? 'Track this goal' : 'Don’t track', run: () => trackOne(ix, goal, off) },
    !goal.parentId && !off && (goal.aside ? { label: 'Bring back', run: () => bringBack(goal) } : { label: 'Set aside', run: () => setAside(goal) }),
  ] });
  const { notes, body } = mind ? { notes: [] } : takes(ix, goal);
  const part = (name, key, note, ...inside) => h('details', { class: 'card foldcard', open: unfolded.has(key), ontoggle: (e) => unfolded[e.currentTarget.open ? 'add' : 'delete'](key) }, h('summary', {}, h('span', {}, name), h('small', {}, note)), inside);
  return [
    h('a', { class: 'back', href: parent ? `#/goal/${parent.id}` : '#/goals' }, icon('back'), parent ? parent.title : 'Goals'),
    h('div', { class: 'goalpage' },
      h('section', { class: 'card hero' }, h('div', { class: 'between' }, h('p', { class: 'muted' }, categoryName(goal.categoryId), goal.aside ? ', set aside' : off && ', not tracked'), more), h('h1', {}, goal.title),
        mind ? [h('p', {}, paceText(ix, goal)), lastNote(ix, goal), charts.feelings(ix, goal, { names: true })] : [
          h('p', { class: 'huge' }, charts.big(goal, nests ? all : null, nests || goal.kind === 'done' ? core.progressAt(ix, goal) * (kids.length && !all ? 100 : 1) : core.valueAt(ix, goal))),
          scaleOf(ix, goal),
          h('p', { class: 'between' }, h('span', { class: 'muted' }, [placeText(ix, goal), weekText(ix, goal)].filter(Boolean).join('. ') || whereText(ix, goal)), h('strong', { class: isBehind(ix, goal) ? 'behind' : '' }, paceText(ix, goal)))],
        goal.source && !kids.length ? h('p', { class: 'muted' }, `Updates by itself from ${appOf(goal)}${metricOf(goal) ? `: ${metricOf(goal).label}` : ''}`) : (goal.kind !== 'list') && h('div', { class: 'actions row' }, logButton(ix, goal)), notes),
      nests && h('section', { class: 'card' }, h('h2', {}, goal.kind === 'list' ? 'On the list' : 'Sub-goals'),
        goal.kind === 'list' ? listRows(ix, goal) : h('ul', { class: 'rows' }, kids.map((k) => partRow(ix, k)))),
      body && part('What would it take?', 'take', '', body),
      history.length > 0 && !mind && (goal.kind !== 'done' || kids.length > 0) && part('Progress so far', 'charts', '', charts.line(ix, [goal], goal.year)),
      history.length > 0 && part('History', 'history', history.length, h('ul', { class: 'rows history' }, history.slice(0, 200).map(({ g, e }) => h('li', {},
        h('span', { class: 'muted' }, date(e.date, { year: 'numeric' })), h('span', {}, h('strong', {}, entryText(ix, g, e)), (g !== goal || e.note) && h('small', {}, [g !== goal && g.title, e.note].filter(Boolean).join(': '))),
        !e.feed && h('button', { class: 'btn quiet', 'aria-label': `Edit the ${date(e.date)} update`, onclick: () => editEntry(g, e) }, 'Edit')))))),
  ];
}
const unfolded = new Set(); // which parts of a goal's page are open, for every goal while the app is open
