// goals.js: the Goals screen, one goal's own page, and the dialogs to add, change and log.
import * as core from './core.js';
import * as sources from './sources.js';
import * as charts from './charts.js';
import { app, appOf, applyFeeds, categoryName, metricOf, metrics, put, save, scope, today } from './store.js';
import { amount, choice, closeDialog, date, field, formDialog, grip, h, icon, options, pct, removeButton, showDialog, sortable, toast, withUnit } from './ui.js';

// ---------- how a goal reads in words ----------

export function paceText(ix, goal) {
  const st = core.standing(ix, goal, today());
  if (st.state === 'done') return 'Done';
  if (st.state === 'upcoming') return `Starts ${date(goal.startDate ?? `${goal.year}-01-01`)}`;
  if (st.state === 'open') return `By ${date(goal.due ?? `${goal.year}-12-31`)}`;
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
  const all = kids.length ? core.rollup(ix, goal) : null;
  if (all) return `${amount(all.now, all.unit)} of ${withUnit(all.target, all.unit)}`;
  if (kids.length) return `${kids.filter((k) => core.progressAt(ix, k) >= 1).length} of ${kids.length} done`;
  if (goal.kind === 'done') {
    const e = ix.entries(goal.id).at(-1);
    return e?.value ? `Finished ${date(e.date)}` : `By ${date(goal.due ?? `${goal.year}-12-31`)}`;
  }
  const now = core.valueAt(ix, goal);
  if (goal.kind === 'level' && goal.target < goal.start) return `${withUnit(now, goal.unit)} now, ${amount(goal.target, goal.unit)} to reach`;
  return `${amount(now, goal.unit)} of ${withUnit(goal.target, goal.unit)}`;
}
export const isBehind = (ix, goal) => core.standing(ix, goal, today()).state === 'behind';

export function scaleOf(ix, goal) {
  const st = core.standing(ix, goal, today());
  return charts.scale(st.p, st.state === 'done' || st.state === 'upcoming' || (goal.kind === 'done' && !ix.kids(goal.id).length) ? null : st.e, goal.title);
}

// The right button for a goal: log it, finish it, or open it when another app updates it.
export function logButton(ix, goal, cls = 'btn primary') {
  const kids = ix.kids(goal.id);
  if (goal.source && !kids.length) return h('a', { class: 'muted from', href: `#/goal/${goal.id}` }, appOf(goal));
  const done = core.progressAt(ix, goal) >= 1;
  if (goal.kind === 'done' && !kids.length) return h('button', { class: done ? 'btn' : cls, 'aria-label': `${done ? 'Not done yet' : 'Done'}: ${goal.title}`, onclick: () => toggleDone(goal) }, done ? 'Undo' : 'Done');
  return h('button', { class: done ? 'btn' : cls, 'aria-label': `Log progress: ${goal.title}`, onclick: () => logDialog(goal) }, 'Log');
}

// ---------- logging ----------

function record(goal, value, day, note) {
  const ix = core.index(app.data);
  let top = goal;
  while (top.parentId && ix.byId.get(top.parentId)) top = ix.byId.get(top.parentId);
  const before = core.progressAt(ix, top);
  const entry = put('entries', { goalId: goal.id, value, date: day, note });
  const after = core.progressAt(core.index(app.data), top);
  save();
  toast(before < 0.5 && after >= 0.5 && after < 1 ? `Halfway there: ${top.title}` : `Logged: ${goal.title}`, () => {
    put('entries', { ...entry, deleted: true });
    save();
  });
}
export const toggleDone = (goal) => record(goal, core.currentValue(app.data, goal) ? 0 : 1, today(), '');

export function logDialog(goal) {
  const ix = core.index(app.data);
  const kids = ix.kids(goal.id);
  const sub = goal.parentId ? ix.byId.get(goal.parentId)?.title : categoryName(goal.categoryId);
  const top = [scaleOf(ix, goal), h('p', { class: 'between' }, h('span', {}, whereText(ix, goal)), h('strong', {}, paceText(ix, goal)))];
  if (kids.length) {
    return showDialog(goal.title, sub, top, h('h3', {}, 'Which part?'), h('ul', { class: 'rows' }, kids.map((k) => h('li', { class: 'partrow' },
      h('span', {}, h('strong', {}, k.title), h('small', {}, whereText(ix, k))), charts.bar(core.progressAt(ix, k), k.title), logButton(ix, k)))));
  }
  const total = goal.kind === 'total';
  const now = core.valueAt(ix, goal);
  const span = Math.abs(goal.target - (goal.start ?? 0));
  const step = span <= 500 ? 1 : [1000, 500, 100, 50, 10, 5, 1].find((n) => n <= span / 60) ?? 1;
  const input = h('input', { id: 'amount', name: 'value', type: 'number', step: 'any', inputmode: 'decimal', required: true, value: total ? ix.entries(goal.id).at(-1)?.value ?? step : now, 'aria-label': total ? `Add ${goal.unit}` : `Now at, ${goal.unit}` });
  const bump = (n) => { input.value = Math.round((Number(input.value || 0) + n) * 100) / 100; };
  formDialog(goal.title, sub, [top,
    h('p', { class: 'muted ask' }, total ? `How much to add${goal.unit ? `, in ${goal.unit}` : ''}?` : `Where are you now${goal.unit ? `, in ${goal.unit}` : ''}?`),
    h('div', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': 'Less', onclick: () => bump(-step) }, '−'), input, h('button', { type: 'button', 'aria-label': 'More', onclick: () => bump(step) }, '+')),
    h('div', { class: 'pair' }, field('Date', h('input', { name: 'date', type: 'date', required: true, value: today() })), field('Note (optional)', h('input', { name: 'note', maxlength: 200 })))],
  { save: 'Save progress', onsave: (f) => {
    if (total && !Number(f.get('value'))) return 'Enter an amount.';
    record(goal, Number(f.get('value')), f.get('date'), f.get('note').trim());
  } });
}

// Everything logged on one day, from pressing a square in the heatmap.
export function dayDialog(day, list) {
  showDialog(date(day, { weekday: 'long', month: 'long' }), null, h('ul', { class: 'rows' }, list.map(({ goal, entry }) => h('li', { class: 'between' },
    h('span', {}, h('strong', {}, goal.title), entry.note && h('small', {}, entry.note)), h('span', {}, entryText(goal, entry))))));
}
export const entryText = (goal, e) => (goal.kind === 'done' ? (e.value ? 'Done' : 'Not done') : `${goal.kind === 'total' && e.value >= 0 ? '+' : ''}${withUnit(e.value, goal.unit)}`);

// ---------- adding and changing goals ----------

// Starting points. Each fills in the form, and everything can be changed.
const STARTERS = {
  'Read the New Testament': { kind: 'total', target: 260, unit: 'chapters', parts: "Gospels 89\nActs 28\nPaul's letters 87\nHebrews to Revelation 56" },
  'Study a language': { kind: 'total', target: 120, unit: 'hours' },
  'Run or ride': { kind: 'total', target: 500, unit: 'miles' },
  'Read books': { kind: 'total', target: 24, unit: 'books' },
  'Save money': { kind: 'total', target: 5000, unit: '$' },
  'Reach a weight': { kind: 'level', unit: 'lb' },
  'Do something regularly': { kind: 'total', target: 100, unit: 'times' },
  'Finish a project': { kind: 'done', parts: 'Make a plan\nDo the work\nCelebrate' },
};

export function goalDialog(goal, parent) {
  const available = metrics();
  const g = goal ?? { kind: 'total', year: app.year, categoryId: parent?.categoryId ?? (app.category === 'none' ? null : app.category), parentId: parent?.id ?? null, unit: parent ? core.rollup(core.index(app.data), parent)?.unit : '' };
  const hint = h('small');
  const numbers = h('div', { class: 'trio' },
    field('Start', h('input', { name: 'start', type: 'number', step: 'any', inputmode: 'decimal', value: g.start ?? 0 })),
    field('Goal', h('input', { name: 'target', type: 'number', step: 'any', inputmode: 'decimal', value: g.target ?? '' })),
    field('Counted in', h('input', { name: 'unit', maxlength: 20, placeholder: 'chapters, or $', autocapitalize: 'none', value: g.unit ?? '' })));
  const kinds = h('div', { class: 'field' }, h('span', {}, 'How to measure it'), choice('kind', Object.entries(core.KINDS).map(([k, v]) => [k, v.label]), g.kind, () => show()), hint);
  const parts = !goal && !parent && h('label', { class: 'field' }, h('span', {}, 'Parts or steps (optional)'),
    h('textarea', { name: 'parts', rows: 4, placeholder: 'One on each line, such as\nGospels 89\nActs 28' }), h('small', {}, 'Put a number after a part to count it. Leave it off for a step you just finish.'));
  const groups = available.reduce((out, m) => out.set(m.group, [...(out.get(m.group) ?? []), m]), new Map());
  const lost = g.source && !available.some((m) => m.id === g.source);
  const source = h('select', { name: 'source' }, h('option', { value: '' }, 'I log it myself'), lost && h('option', { value: g.source, selected: true }, `From ${appOf(g)}`),
    [...groups].map(([name, list]) => h('optgroup', { label: name }, options(list.map((m) => [m.id, m.label]), g.source))));
  const sourceHint = h('small');
  let filled = {};
  // Keeps a name the person typed. Numbers belong to the old measure, so they are replaced.
  const fill = (next) => {
    const f = source.form.elements;
    for (const name of ['title', 'unit', 'start', 'target', 'parts']) {
      if (f[name] && (name !== 'title' || !f.title.value.trim() || f.title.value === filled.title)) f[name].value = next[name] ?? (name === 'start' ? 0 : '');
    }
    f.kind.value = next.kind;
    filled = next;
    show();
  };
  source.addEventListener('change', () => {
    const m = available.find((x) => x.id === source.value);
    if (m) fill({ ...sources.suggest(m, app.year), kind: sources.kindOf(m) });
    else show();
  });
  const show = () => {
    const m = available.find((x) => x.id === source.value);
    const kind = source.form.elements.kind?.value ?? g.kind;
    kinds.hidden = Boolean(source.value);
    if (parts) parts.hidden = Boolean(source.value) || kind === 'level';
    // The app decides how it is measured, and fills in a starting point that can be changed.
    sourceHint.textContent = !source.value ? '' : !m ? 'This is not available right now. Its progress so far is kept.'
      : `${{ add: 'Everything logged between the two dates below is added up.', level: 'Follows the latest value you logged.', best: `Counts your ${m.lower ? 'lowest' : 'highest'} result between the two dates below.` }[m.mode]}${['min', 'hr'].includes(m.unit) ? ' Enter times as decimals: 25.5 is 25:30.' : ''}`;
    hint.textContent = core.KINDS[kind].hint;
    numbers.hidden = kind === 'done';
  };
  const hasKids = goal && core.childrenOf(app.data, goal.id).length > 0;
  formDialog(goal ? 'Edit goal' : parent ? 'New part' : `New goal for ${app.year}`, parent?.title, [
    !goal && !parent && h('div', { class: 'chips starters', role: 'group', 'aria-label': 'Ideas to start from' }, Object.entries(STARTERS).map(([title, v]) => h('button', { type: 'button', onclick: () => { source.value = ''; fill({ title, ...v }); } }, title))),
    field('Name', h('input', { name: 'title', required: true, maxlength: 120, value: g.title ?? '' })),
    !g.parentId && field('Category', h('select', { name: 'categoryId' }, h('option', { value: '' }, 'No category'), options(core.categories(app.data).map((c) => [c.id, c.name]), g.categoryId))),
    h('label', { class: 'field', hidden: hasKids || (!available.length && !g.source) }, h('span', {}, 'Where progress comes from'), source, sourceHint),
    hasKids ? h('p', { class: 'muted' }, 'Progress comes from its parts.') : [kinds, numbers, parts],
    h('div', { class: 'pair' },
      field('Starts', h('input', { name: 'startDate', type: 'date', required: true, value: g.startDate ?? `${g.year}-01-01` })),
      field('Finish by', h('input', { name: 'due', type: 'date', required: true, value: g.due ?? `${g.year}-12-31` })))],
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
      const title = f.get('title').trim();
      if (!title) return 'Give the goal a name.';
      if (f.get('due') < f.get('startDate')) return 'The finish date is before the start date.';
      const dates = { startDate: f.get('startDate'), due: f.get('due') };
      const categoryId = g.parentId ? g.categoryId : f.get('categoryId') || null;
      if (hasKids) {
        put('goals', { ...g, title, categoryId, ...dates });
        // Parts sit in the same category as their goal.
        for (const k of core.family(core.index(app.data), goal).slice(1)) if (k.categoryId !== categoryId) put('goals', { ...k, categoryId });
        return void save();
      }
      const list = f.get('source') || f.get('kind') === 'level' ? [] : core.readParts(f.get('parts') ?? '');
      const counted = list.length > 0 && list.every((p) => p.target);
      const kind = f.get('kind') === 'done' && counted ? 'total' : f.get('kind');
      const start = Number(f.get('start') || 0);
      let target = Number(f.get('target'));
      if (counted) target = list.reduce((n, p) => n + p.target, 0);
      if (kind !== 'done' && (!target && f.get('target') === '' || target === start)) return 'Enter a goal number that is different from the start.';
      if (kind === 'total' && target < start) return 'To count down to a lower number, choose “Reach a level”.';
      const linked = available.find((m) => m.id === f.get('source'));
      // Without this, a time goal starting from 0 would look finished on the first run.
      if (linked?.lower && start <= target) return 'Lower is better for this one, so the start should be higher than the goal.';
      const unit = f.get('unit').trim();
      const made = put('goals', { ...g, title, kind, source: f.get('source') || null, categoryId, start: kind === 'done' ? null : start, target: kind === 'done' ? null : target, unit, order: g.order ?? Date.now(), ...dates });
      list.forEach((p, i) => put('goals', { year: g.year, parentId: made.id, categoryId, title: p.title, kind: p.target ? 'total' : 'done', source: null, start: p.target ? 0 : null, target: p.target, unit: p.target ? unit : '', order: i, ...dates }));
      applyFeeds();
      save();
    } });
  show();
}

// ---------- screens ----------

const opened = new Set(); // goals whose parts are unfolded

function row(ix, goal) {
  const kids = ix.kids(goal.id);
  return h('li', { class: 'card goal', 'data-id': goal.id },
    h('div', { class: 'goalrow' },
      grip(`Move ${goal.title}. Drag it, or use the arrow keys.`),
      h('a', { class: 'name', href: `#/goal/${goal.id}` }, h('strong', {}, goal.title), h('span', { class: isBehind(ix, goal) ? 'behind' : 'muted' }, paceText(ix, goal))),
      h('div', { class: 'how' }, scaleOf(ix, goal), h('span', { class: 'muted' }, whereText(ix, goal))),
      h('strong', { class: 'pct' }, pct(core.progressAt(ix, goal))),
      logButton(ix, goal)),
    kids.length > 0 && h('details', { open: opened.has(goal.id), ontoggle: (e) => (e.currentTarget.open ? opened.add(goal.id) : opened.delete(goal.id)) },
      h('summary', {}, `${kids.length} ${kids.length === 1 ? 'part' : 'parts'}`),
      h('ul', { class: 'rows' }, kids.map((k) => partRow(ix, k)))));
}
const partRow = (ix, k) => h('li', { class: 'partrow' }, h('a', { href: `#/goal/${k.id}` }, h('strong', {}, k.title), h('small', {}, whereText(ix, k))), charts.bar(core.progressAt(ix, k), k.title), logButton(ix, k, 'btn'));

export function goalsScreen() {
  const { ix, all, cats, inside } = scope();
  if (!all.length) return [emptyYear()];
  const groups = [...cats.map((c) => [c.id, c.name]), ...(inside('none').length ? [['none', 'No category']] : [])].filter(([id]) => !app.category || app.category === id);
  const lists = [];
  const out = groups.map(([id, name]) => {
    const list = h('ul', { class: 'goallist', 'data-category': id }, inside(id).map((g) => row(ix, g)));
    lists.push(list);
    return h('section', {}, h('div', { class: 'between head' }, h('h2', {}, name)), list);
  });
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
  return out;
}

export const emptyYear = () => h('section', { class: 'card empty' }, h('h2', {}, `No goals for ${app.year} yet`), h('p', { class: 'muted' }, 'Add your first one and the board fills in around it.'), h('button', { class: 'btn primary', onclick: () => goalDialog() }, 'New goal'));

export function goalScreen(id) {
  const ix = core.index(app.data);
  const goal = ix.byId.get(id);
  if (!goal) return [h('section', { class: 'card empty' }, h('h2', {}, 'This goal is no longer here'), h('a', { class: 'btn', href: '#/goals' }, 'See all goals'))];
  const parent = ix.byId.get(goal.parentId);
  const kids = ix.kids(goal.id);
  const all = core.rollup(ix, goal);
  const members = core.family(ix, goal);
  const history = members.flatMap((g) => ix.entries(g.id).map((e) => ({ g, e }))).sort((a, b) => b.e.date.localeCompare(a.e.date) || b.e.createdAt - a.e.createdAt);
  const charted = goal.kind !== 'done' || kids.length > 0;
  return [
    h('a', { class: 'back', href: parent ? `#/goal/${parent.id}` : '#/goals' }, icon('back'), parent ? parent.title : 'Goals'),
    h('div', { class: 'grid2' },
      h('section', { class: 'card hero' }, h('p', { class: 'muted' }, categoryName(goal.categoryId)), h('h1', {}, goal.title),
        h('p', { class: 'huge' }, charts.big(goal, kids.length ? all : null, kids.length || goal.kind === 'done' ? core.progressAt(ix, goal) * (kids.length && !all ? 100 : 1) : core.valueAt(ix, goal))),
        h('p', { class: 'between' }, h('span', { class: 'muted' }, whereText(ix, goal)), h('strong', { class: isBehind(ix, goal) ? 'behind' : '' }, paceText(ix, goal))),
        scaleOf(ix, goal),
        h('div', { class: 'actions row' }, goal.source && !kids.length ? h('p', { class: 'muted' }, `Updates by itself from ${appOf(goal)}${metricOf(goal) ? `: ${metricOf(goal).label}` : ''}`) : logButton(ix, goal), h('button', { class: 'btn', onclick: () => goalDialog(goal) }, 'Edit'))),
      charted && h('section', { class: 'card' }, h('h2', {}, 'Through the year'), charts.line(ix, [goal], goal.year)),
      (kids.length > 0 || (!goal.source && !goal.parentId)) && h('section', { class: 'card' }, h('div', { class: 'between head' }, h('h2', {}, 'Parts'), h('button', { class: 'btn', onclick: () => goalDialog(null, goal) }, 'Add a part')),
        kids.length ? h('ul', { class: 'rows' }, kids.map((k) => partRow(ix, k))) : h('p', { class: 'muted' }, 'Break this goal into parts, and its progress will follow them.')),
      charted && (goal.kind !== 'done' || all) && h('section', { class: 'card' }, h('h2', {}, 'By month'), charts.months(ix, goal, goal.year)),
      h('section', { class: 'card wide' }, h('h2', {}, 'Daily heatmap'), charts.heatmap(ix, [goal], goal.year, dayDialog)),
      h('section', { class: 'card wide' }, h('h2', {}, 'History'), history.length ? h('ul', { class: 'rows history' }, history.slice(0, 200).map(({ g, e }) => h('li', {},
        h('span', { class: 'muted' }, date(e.date, { year: 'numeric' })), h('span', {}, h('strong', {}, entryText(g, e)), (g !== goal || e.note) && h('small', {}, [g !== goal && g.title, e.note].filter(Boolean).join(': '))),
        !e.feed && h('button', { class: 'btn quiet', 'aria-label': `Remove the ${date(e.date)} update`, onclick: () => { put('entries', { ...e, deleted: true }); save(); toast('Update removed', () => { put('entries', { ...e, deleted: false }); save(); }); } }, 'Remove'))))
        : h('p', { class: 'muted' }, 'Nothing logged yet.'))),
  ];
}
