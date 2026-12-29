// board.js: the board and its tiles, plus the Charts and Orbit screens.
import * as core from './core.js';
import * as charts from './charts.js';
import { app, appOf, categoryName, categoryOptions, put, save, scope, today } from './store.js';
import { amount, choice, closeDialog, date, field, formDialog, grip, h, options, pct, removeButton, sortable, toast, withUnit, MONTHS } from './ui.js';
import { dayDialog, emptyYear, entryText, goalDialog, goalsScreen, isBehind, lastNote, logButton, logDialog, paceText, scaleOf, whereText } from './goals.js';

const SIZES = { small: 'Small', wide: 'Wide', tall: 'Tall', large: 'Large', full: 'Full width' };
const GENERAL = { year: 'The year so far', catchup: 'Catch up on these', heat: 'Daily heatmap', mind: 'Keep in mind', goals: 'All goals', categories: 'Categories', recent: 'Latest updates', orbit: 'Orbit' };
const GENERAL_SIZE = { year: 'large', catchup: 'wide', heat: 'wide', mind: 'wide', goals: 'full', categories: 'tall', recent: 'tall', orbit: 'large' };
const GOAL_CHARTS = { auto: 'Best fit', number: 'Number', gauge: 'Gauge', scale: 'Ruler', line: 'Line', months: 'Months', heat: 'Heatmap', dots: 'Dots', parts: 'Sub-goals', recent: 'Updates' };
const CATEGORY_CHARTS = { goals: 'Its goals', line: 'Line', heat: 'Heatmap', number: 'Number' };

const kindOf = (of) => of.split(':')[0];
const idOf = (of) => of.slice(of.indexOf(':') + 1);
const canDot = (g) => g.kind === 'total' && !(g.start ?? 0) && Number.isInteger(g.target) && g.target >= 2 && g.target <= 366;

export function bestChart(ix, g) {
  if (g.kind === 'list' || ix.kids(g.id).length) return 'parts';
  if (g.kind === 'mind') return 'feelings';
  if (g.kind === 'done') return 'number';
  if (g.kind === 'level') return 'line';
  if (g.kind === 'limit') return 'months';
  if (canDot(g) && g.target <= 40) return 'dots';
  if (/^[$€£]/.test(g.unit ?? '')) return 'gauge';
  return 'months';
}
const chartOf = (ix, g, b) => (!b.chart || b.chart === 'auto' ? bestChart(ix, g) : b.chart);
const sizeOf = (ix, b) => {
  if (b.size) return b.size;
  if (kindOf(b.of) === 'goal') return { parts: 'tall', heat: 'wide', recent: 'tall' }[chartOf(ix, ix.byId.get(idOf(b.of)), b)] ?? 'small';
  return kindOf(b.of) === 'category' ? { goals: 'tall', heat: 'wide' }[b.chart] ?? 'small' : GENERAL_SIZE[b.of] ?? 'small';
};

const figure = (text, more) => h('p', { class: 'figure' }, h('strong', {}, text), more && h('span', { class: 'muted' }, more));
const nothing = (text) => h('p', { class: 'muted fill' }, text);

// ---------- what goes in a tile: { title, href, body } ----------

export function tile(b, view = scope()) {
  const { ix, goals } = view;
  const kind = kindOf(b.of);
  if (kind === 'goal') return goalTile(ix, ix.byId.get(idOf(b.of)), b);
  if (kind === 'category') return categoryTile(view, idOf(b.of), b);
  const title = app.category && !['categories', 'orbit'].includes(b.of) ? `${GENERAL[b.of]}: ${categoryName(app.category)}` : GENERAL[b.of];
  return { title, body: { year, catchup, heat, mind, goals: table, categories, recent, orbit: orbitTile }[b.of]?.(view, goals, ix, b) ?? [] };
}

// How the year is going, in one line.
export function headline(ix, list) {
  const goals = core.measured(ix, list);
  const p = average(goals.map((g) => core.progressAt(ix, g)));
  const e = average(goals.map((g) => core.dueAt(ix, g, today())));
  const first = `${app.year}-01-01`;
  const points = Math.round((p - e) * 100);
  const words = today() < first ? `${app.year} starts in ${core.daysBetween(today(), first)} ${core.daysBetween(today(), first) === 1 ? 'day' : 'days'}`
    : today() > `${app.year}-12-31` ? `of your ${app.year} goals finished` : points > 0 ? `${points} ${points === 1 ? 'point' : 'points'} ahead of an even pace on ${date(today())}`
    : points < -2 ? `${-points} points to catch up by ${date(`${app.year}-12-31`)}` : `Right on pace on ${date(today())}`;
  return { p, words };
}
const average = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

function year(view, goals, ix) {
  const { p, words } = headline(ix, goals);
  return [h('div', { class: 'headline' }, h('strong', {}, pct(p)), h('span', {}, words)), charts.line(ix, goals, app.year)];
}

function catchup(view, goals, ix, b) {
  const list = goals.filter((g) => isBehind(ix, g)).map((g) => ({ g, st: core.standing(ix, g, today()) })).sort((x, y) => (y.st.e - y.st.p) - (x.st.e - x.st.p));
  if (list.length) {
    return h('ul', { class: 'rows' }, list.slice(0, ['tall', 'large'].includes(b.size) ? 6 : 2).map(({ g }) => h('li', { class: 'between' },
      h('a', { href: `#/goal/${g.id}` }, h('strong', {}, g.title), h('span', { class: 'behind' }, paceText(ix, g))), logButton(ix, g))),
    );
  }
  const next = goals.filter((g) => core.progressAt(ix, g) < 1).sort((x, y) => core.progressAt(ix, y) - core.progressAt(ix, x)).slice(0, 2);
  return [h('p', {}, today() < `${app.year}-01-01` ? 'Nothing to catch up on. The year has not started.' : 'You are all caught up.'),
    next.length > 0 && h('ul', { class: 'rows' }, next.map((g) => h('li', { class: 'between' }, h('a', { href: `#/goal/${g.id}` }, h('strong', {}, g.title), h('span', { class: 'muted' }, whereText(ix, g))), logButton(ix, g, 'btn'))))];
}

function heat({ every: goals }, _, ix) {
  const days = core.activity(ix, goals, app.year).size;
  return [h('p', { class: 'figure' }, h('strong', {}, days), h('span', { class: 'muted' }, `${days === 1 ? 'day' : 'days'} with an update`)), charts.heatmap(ix, goals, app.year, dayDialog)];
}

function table(view, _, ix) {
  const rows = (goals) => h('table', {}, h('thead', {}, h('tr', {}, ['Goal', 'Year to date', 'Now', 'Pace', 'Updated by'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, goals.map((g) => h('tr', {},
      h('th', { scope: 'row' }, h('a', { href: `#/goal/${g.id}` }, g.title)), h('td', { class: 'how' }, scaleOf(ix, g)), h('td', { class: 'where' }, whereText(ix, g)),
      h('td', { class: isBehind(ix, g) ? 'behind pace' : 'pace' }, paceText(ix, g)), h('td', { class: 'muted who' }, g.source ? appOf(g) : 'You')))));
  if (view.every.length <= 15) return rows(view.every);
  // A long table is folded by category.
  const groups = [...view.cats.filter((c) => !c.parentId || c.id === app.category).map((c) => [c.name, view.inside(c.id)]), ['No category', view.inside('none')]]
    .map(([name, list]) => [name, list.filter((g) => view.every.includes(g))]).filter(([, list]) => list.length);
  return h('div', { class: 'folds' }, groups.map(([name, list]) => h('details', { open: unfolded.has(name), ontoggle: (e) => unfolded[e.currentTarget.open ? 'add' : 'delete'](name) },
    h('summary', {}, h('span', {}, name), h('small', {}, `${list.length} ${list.length === 1 ? 'goal' : 'goals'}`), h('strong', {}, core.measured(ix, list).length ? pct(headline(ix, list).p) : '')), rows(list))));
}
const unfolded = new Set();

// The ones that have waited longest for a check-in, so that each comes back around.
function mind(view, _, ix, b) {
  const list = core.mindful(ix, view.every, today());
  return list.length ? h('ul', { class: 'rows' }, list.slice(0, ['tall', 'large', 'full'].includes(b.size) ? 6 : 2).map((g) => h('li', { class: 'between' },
    h('a', { href: `#/goal/${g.id}` }, h('strong', {}, g.title), h('span', { class: 'muted' }, paceText(ix, g))), logButton(ix, g, 'btn')))) : nothing('Goals without a number come back here through the year.');
}

function categories(view) {
  const rows = core.summary(app.data, app.year, view.ix).rows.filter((r) => r.measured);
  return h('ul', { class: 'bars' }, rows.map((r) => h('li', {}, h('div', { class: 'between' }, h('span', {}, r.category?.name ?? 'No category'), h('strong', {}, pct(r.progress))), charts.bar(r.progress, r.category?.name ?? 'No category'))));
}

const latest = (ix, goals, n) => [...core.activity(ix, goals, app.year)].filter(([d]) => d <= today()).flatMap(([day, list]) => list.map((x) => ({ day, ...x })))
  .sort((a, b) => b.day.localeCompare(a.day) || b.entry.createdAt - a.entry.createdAt).slice(0, n);
function recent({ every: goals }, _, ix, b) {
  const list = latest(ix, goals, b.size === 'small' || b.size === 'wide' ? 3 : 7);
  return list.length ? h('ul', { class: 'rows latest' }, list.map((x) => h('li', {}, h('span', { class: 'muted' }, date(x.day)), h('span', {}, x.goal.title), h('strong', {}, entryText(x.goal, x.entry))))) : nothing('Nothing logged yet.');
}

const orbitTile = (view) => (view.goals.length ? h('div', { class: 'orbitbox' }, charts.orbit(view.ix, core.pick(view.ix, view.goals, 12), null, (id) => (location.hash = `#/goal/${id}`)).el) : nothing('No goals yet.'));

function goalTile(ix, g, b) {
  if (core.isMind(ix, g)) return { title: g.title, href: `#/goal/${g.id}`, body: [h('div', { class: 'fill' }, h('p', {}, paceText(ix, g)), lastNote(ix, g)), charts.feelings(ix, g, { names: true }), h('div', { class: 'foot' }, h('span'), logButton(ix, g))] };
  const kids = ix.kids(g.id);
  const all = kids.length || g.kind === 'list' ? core.rollup(ix, g) : null;
  const p = core.progressAt(ix, g);
  const st = core.standing(ix, g, today());
  const value = charts.big(g, all, kids.length ? p : core.valueAt(ix, g));
  const main = kids.length && !all ? pct(p) : g.kind === 'done' ? (p ? 'Done' : 'To do') : value;
  const kind = chartOf(ix, g, b);
  const pace = h('span', { class: `pacetext ${isBehind(ix, g) ? 'behind' : 'muted'}` }, paceText(ix, g));
  const foot = (left) => h('div', { class: 'foot' }, left, logButton(ix, g));
  const top = h('p', { class: 'figure' }, h('strong', {}, main), pace);
  const goalUnit = all?.unit ?? g.unit;
  const body = {
    number: () => [h('div', { class: 'fill center' }, h('strong', { class: 'huge' }, g.kind === 'done' && !kids.length ? main : pct(p))), foot(h('span', {}, g.kind === 'done' && !kids.length ? pace : whereText(ix, g)))],
    gauge: () => [h('div', { class: 'fill' }, charts.gauge(p, st.e, g.title)), foot(h('strong', { class: 'mid' }, main))],
    scale: () => [h('p', { class: 'figure tallfig' }, h('strong', {}, main), h('span', { class: 'muted' }, all || g.kind !== 'done' ? `of ${withUnit(all?.target ?? g.target, goalUnit)}` : '')), scaleOf(ix, g), foot(pace)],
    line: () => [top, charts.line(ix, [g], app.year, { small: !['wide', 'large', 'full'].includes(b.size) }), !g.source && foot(h('span', { class: 'muted' }, g.kind === 'level' && !kids.length ? `Goal ${withUnit(g.target, g.unit)}` : ''))],
    months: () => [h('div', { class: 'foot' }, top, logButton(ix, g)), charts.months(ix, g, app.year)],
    heat: () => [charts.heatmap(ix, [g], app.year, dayDialog)],
    dots: () => [h('div', { class: 'fill' }, canDot(g) ? charts.dots(core.valueAt(ix, g), g.target) : charts.gauge(p, st.e, g.title)), foot(h('span', {}, h('strong', { class: 'mid' }, main), pace))],
    parts: () => [h('p', { class: 'figure tallfig' }, h('strong', {}, main), h('span', { class: 'muted' }, all ? `of ${withUnit(all.target, all.unit)}` : whereText(ix, g))), scaleOf(ix, g),
      h('ul', { class: 'bars fill' }, kids.slice(0, 6).map((k) => h('li', {}, h('div', { class: 'between' }, h('span', {}, k.title), h('span', { class: 'muted' }, core.progressAt(ix, k) >= 1 ? 'Done' : k.detail ? k.detail : k.kind === 'done' ? 'To do' : k.kind === 'total' ? `${amount(core.valueAt(ix, k), k.unit)} of ${amount(k.target, k.unit)}` : pct(core.progressAt(ix, k)))), charts.bar(core.progressAt(ix, k), k.title))),
        kids.length > 6 && h('li', { class: 'muted' }, `And ${kids.length - 6} more`)), foot(pace)],
    recent: () => [recent({ every: [g] }, null, ix, b), foot(pace)],
  }[kind] ?? (() => []);
  return { title: g.title, href: `#/goal/${g.id}`, body: body() };
}

function categoryTile(view, id, b) {
  const list = view.inside(id);
  const { ix } = view;
  const { p, words } = headline(ix, list);
  const body = !list.length ? nothing(`No goals here for ${app.year}.`) : {
    goals: () => h('ul', { class: 'bars' }, list.slice(0, 8).map((g) => h('li', {}, h('div', { class: 'between' }, h('a', { href: `#/goal/${g.id}` }, g.title), h('strong', {}, pct(core.progressAt(ix, g)))), charts.bar(core.progressAt(ix, g), g.title)))),
    line: () => [figure(pct(p)), charts.line(ix, list, app.year, { small: b.size === 'small' || !b.size })],
    heat: () => charts.heatmap(ix, list, app.year, dayDialog),
    number: () => [h('div', { class: 'fill center' }, h('strong', { class: 'huge' }, pct(p))), h('p', { class: 'muted' }, words)],
  }[b.chart ?? 'goals']();
  return { title: categoryName(id), body };
}

// ---------- the board ----------

// A tile's place is saved only when the person moves tiles. Until then the board keeps arranging itself.
const saveBlock = ({ id, of, chart, size }, more) => {
  const old = app.data.blocks.find((x) => x.id === id && !x.auto);
  put('blocks', { ...old, id, of, chart, size, order: old?.order ?? null, deleted: false, auto: false, ...more });
};

// Tiles left at their own size may stretch, so the board has no holes. Sizes the person chose never change.
function fit(ix, list) {
  const out = list.map((b) => ({ ...b, size: sizeOf(ix, b), free: !b.size && kindOf(b.of) === 'goal' }));
  let run = [];
  const close = () => {
    const free = run.filter((b) => b.free).slice(-5);
    const best = core.fill(run.map((b) => (free.includes(b) ? { small: ['small', 'wide', 'large', 'tall'], wide: ['wide', 'large'], tall: ['tall', 'large'] }[b.size] ?? [b.size] : [b.size])));
    run.forEach((b, i) => { b.size = best[i]; });
    // A goal on its own gets the whole row.
    if (free.length === 1 && free[0] === run.at(-1)) free[0].size = 'full';
    run = [];
  };
  for (const b of out) if (b.size === 'full') close(); else run.push(b);
  close();
  return out;
}

export function boardScreen() {
  const view = scope();
  if (!core.hasBoard(app.data, app.year)) return starting(view);
  const inside = new Set(view.every);
  // With a category chosen, the board is made of its goals alone.
  const list = core.blocks(app.data, app.year, app.category ? (g) => inside.has(view.ix.byId.get(g.id)) : undefined)
    .filter((b) => !app.category || (b.of !== 'categories' && (b.of !== 'mind' || core.mindful(view.ix, view.every, today()).length) && (kindOf(b.of) !== 'category' || idOf(b.of) === app.category)));
  const root = h('div', { class: 'board' }, fit(view.ix, list).map((b, i) => {
    const t = tile(b, view);
    const title = `Options for ${t.title}.${app.category ? '' : ' Drag it or use the arrow keys to move it.'}`;
    return h('section', { class: `card tile ${b.size}`, 'data-id': b.id },
      h('header', {}, h('h2', {}, t.href ? h('a', { href: t.href }, t.title) : t.title), grip(title, () => blockDialog(list[i]))), t.body);
  }));
  // Tiles are moved on the whole board, not on one category's part of it.
  if (!app.category) {
    sortable([root], { handle: '.grip', ondrop: (_, ids) => {
      const byId = new Map(list.map((b) => [b.id, b]));
      // Every place is saved, so the rest of the board stays where it was too.
      ids.forEach((id, i) => saveBlock(byId.get(id), { order: i * 10 }));
      save();
    } });
  }
  return [root];
}

// Before there is enough for a board: how many goals to go, and the goals so far.
function starting(view) {
  const n = view.all.length;
  const left = core.BOARD_AT - n;
  return [h('section', { class: 'card empty' }, h('h2', {}, n ? `${left} more ${left === 1 ? 'goal' : 'goals'} and your board is ready` : `No goals for ${app.year} yet`),
    h('p', { class: 'muted' }, `Once you have ${core.BOARD_AT} goals, your board makes itself, and it keeps up as you add more.`),
    h('div', { class: 'steps', role: 'img', 'aria-label': `${n} of ${core.BOARD_AT} goals` }, Array.from({ length: core.BOARD_AT }, (_, i) => h('span', { class: i < n ? 'on' : '' }))),
    h('button', { class: 'btn primary', onclick: () => goalDialog() }, 'New goal')), n > 0 && goalsScreen()];
}

// Shown under a board the person has arranged.
export const autoButton = () => core.isArranged(app.data) && h('button', { class: 'btn quiet', onclick: () => {
  const before = app.data.blocks.filter((b) => !b.auto);
  for (const b of before) put('blocks', { ...b, auto: true });
  save();
  toast('The board arranges itself again', () => { for (const b of before) put('blocks', b); save(); });
} }, 'Arrange the board for me');

export function blockDialog(block) {
  const { ix, all, cats } = scope();
  const b = block ?? { of: 'categories', chart: 'auto' };
  const have = new Set(core.blocks(app.data, app.year).map((x) => x.of));
  const what = h('select', { name: 'of' },
    h('optgroup', { label: 'Everything' }, options(Object.entries(GENERAL).map(([k, v]) => [k, have.has(k) && k !== block?.of ? `${v} (on the board)` : v]), b.of)),
    all.length > 0 && h('optgroup', { label: 'One goal' }, options(all.map((g) => [`goal:${g.id}`, g.title]), b.of)),
    cats.length > 0 && h('optgroup', { label: 'One category' }, options(categoryOptions().map(([id, name]) => [`category:${id}`, name]), b.of)));
  const as = h('div', { class: 'field' });
  const sizes = h('div', { class: 'field' });
  const preview = h('div', { class: 'preview', 'aria-hidden': 'true', inert: true });
  let { chart, size } = b;
  const draw = () => {
    const kind = kindOf(what.value);
    const g = kind === 'goal' && ix.byId.get(idOf(what.value));
    const list = g && core.isMind(ix, g) ? [] : g ? Object.entries(GOAL_CHARTS).filter(([k]) => (k !== 'dots' || canDot(g)) && (k !== 'parts' || g.kind === 'list' || ix.kids(g.id).length) && (!['line', 'months', 'gauge', 'scale'].includes(k) || g.kind !== 'done' || ix.kids(g.id).length)) : kind === 'category' ? Object.entries(CATEGORY_CHARTS) : [];
    if (!list.some(([k]) => k === chart)) chart = list[0]?.[0];
    const now = { of: what.value, chart, size };
    as.hidden = !list.length;
    as.replaceChildren(h('span', {}, 'Show it as'), choice('chart', list, chart, (v) => { chart = v; draw(); }));
    sizes.replaceChildren(h('span', {}, 'Size'), choice('size', Object.entries(SIZES), sizeOf(ix, now), (v) => { size = v; draw(); }));
    const t = tile({ ...now, size: sizeOf(ix, now) });
    preview.replaceChildren(h('section', { class: `card tile ${sizeOf(ix, now)}` }, h('header', {}, h('h2', {}, t.title)), t.body));
  };
  what.addEventListener('change', () => { size = null; chart = null; draw(); });
  draw();
  formDialog(block ? 'Change this block' : 'Add a block', null, [field('What to show', what), as, sizes, preview], {
    save: block ? 'Save block' : 'Add to board',
    extra: block && removeButton('Remove from board', 'Remove it? Goals are kept', () => {
      saveBlock(block, { deleted: true });
      closeDialog();
      save();
      toast('Block removed', () => { saveBlock(block); save(); });
    }),
    onsave: () => {
      const next = { of: what.value, chart: chart ?? null, size: size ?? null };
      const standard = `block:${what.value}`;
      if (block && block.of === what.value) saveBlock(block, next);
      else {
        // A standard block that was removed comes back under its own id. Anything else is a new one.
        const id = have.has(what.value) || kindOf(what.value) === 'category' ? core.newId() : standard;
        saveBlock({ id, ...next }, { order: block ? block.order : Math.min(-100, ...core.blocks(app.data, app.year).map((x) => x.order)) - 10 });
        if (block) saveBlock(block, { deleted: true });
      }
      save();
    },
  });
}

// ---------- Charts ----------

export function chartsScreen() {
  const view = scope();
  const { ix, goals, cats, inside } = view;
  if (!view.all.length) return [emptyYear()];
  const groups = [...cats.filter((c) => !c.parentId).map((c) => [c.name, inside(c.id)]), ['No category', inside('none')]].map(([name, list]) => [name, core.measured(ix, list)]).filter(([, list]) => list.length);
  const ends = MONTHS.map((_, i) => `${app.year}-${String(i + 1).padStart(2, '0')}-31`);
  const shown = MONTHS.map((_, i) => `${app.year}-${String(i + 1).padStart(2, '0')}` <= today().slice(0, 7));
  const { p, words } = headline(ix, goals);
  return [h('div', { class: 'grid2' },
    h('section', { class: 'card wide' }, h('h2', {}, 'The year so far'), h('div', { class: 'headline' }, h('strong', {}, pct(p)), h('span', {}, words)), charts.line(ix, goals, app.year)),
    h('section', { class: 'card wide' }, h('h2', {}, 'Daily heatmap'), charts.heatmap(ix, goals, app.year, dayDialog)),
    !app.category && h('section', { class: 'card wide' }, h('h2', {}, 'Categories'), h('div', { class: 'minis' }, groups.map(([name, list]) => h('div', {}, h('p', { class: 'between' }, h('strong', {}, name), h('span', {}, pct(average(list.map((g) => core.progressAt(ix, g)))))), charts.line(ix, list, app.year, { small: true }))))),
    h('section', { class: 'card wide' }, h('h2', {}, 'Goals'), h('div', { class: 'minis' }, goals.map((g) => h('a', { href: `#/goal/${g.id}` }, h('p', { class: 'between' }, h('strong', {}, g.title), h('span', {}, pct(core.progressAt(ix, g)))), ['total', 'limit'].includes(g.kind) || core.rollup(ix, g) ? charts.months(ix, g, app.year) : charts.line(ix, [g], app.year, { small: true }))))),
    h('section', { class: 'card wide' }, h('h2', {}, 'Where things stood at the end of each month'), h('div', { class: 'scroller', tabindex: 0, role: 'region', 'aria-label': 'Month table' }, h('table', { class: 'monthly' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Goal'), MONTHS.map((m) => h('th', { scope: 'col' }, m)))),
      h('tbody', {}, goals.map((g) => h('tr', {}, h('th', { scope: 'row' }, g.title), ends.map((d, i) => h('td', {}, shown[i] ? pct(core.progressAt(ix, g, d)) : ''))))))))),
  ];
}

// ---------- Orbit ----------

let picked = null;
export function orbitScreen(redraw) {
  const { ix, goals: every, all } = scope();
  if (!all.length) return [emptyYear()];
  if (!every.length) return [h('section', { class: 'card empty' }, h('h2', {}, 'Nothing to chart here'), h('p', { class: 'muted' }, 'These goals are kept in mind, without a number.'))];
  // More rings than this cannot be told apart.
  const goals = core.pick(ix, every, 14);
  const g = goals.find((x) => x.id === picked) ?? goals[0];
  const { el, hue } = charts.orbit(ix, goals, g.id, (id) => { picked = id; redraw(); });
  const { p } = headline(ix, goals);
  const started = today() >= `${app.year}-01-01`;
  const past = goals.filter((x) => !isBehind(ix, x)).length;
  return [h('section', { class: 'night' },
    h('div', { class: 'orbitbox' }, el, h('div', { class: 'centre' }, h('strong', {}, pct(p)), h('span', {}, `of ${app.year}`))),
    h('div', { class: 'orbitside' }, h('h2', {}, started ? `${past} of ${goals.length} goals are on pace` : `${goals.length} ${goals.length === 1 ? 'goal is' : 'goals are'} ready for ${app.year}`),
      h('div', { class: 'picked' }, h('div', { class: 'between' }, h('span', {}, h('small', {}, categoryName(g.categoryId)), h('a', { href: `#/goal/${g.id}` }, h('strong', {}, g.title))), h('strong', { class: 'mid' }, pct(core.progressAt(ix, g)))),
        h('div', { class: 'between' }, h('span', {}, `${whereText(ix, g)}. ${paceText(ix, g)}`), logButton(ix, g))),
      goals.length < every.length && h('p', { class: 'muted' }, `Showing ${goals.length} of ${every.length} goals. Choose a category to see the rest.`),
      h('ul', {}, goals.map((x) => h('li', {}, h('button', { 'aria-pressed': String(x.id === g.id), onclick: () => { picked = x.id; redraw(); } }, h('i', { css: { background: hue(x) } }), h('span', {}, x.title), h('small', {}, paceText(ix, x)), h('strong', {}, pct(core.progressAt(ix, x)))))))))];
}
export { logDialog };
