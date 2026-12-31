// board.js: the board and its tiles, plus the Orbit screen.
import * as core from './core.js';
import * as charts from './charts.js';
import { app, appOf, categoryName, on, put, save, scope, today } from './store.js';
import { amount, date, grip, h, icon, isWide, num, pct, sortable, toast, withUnit, MONTHS } from './ui.js';
import { categoryDialog, summed as sums } from './categories.js';
import { blockDialog } from './gallery.js';
import { focusTile, hasFocus } from './month.js';
import { canRestart, freshDialog } from './plan.js';
import { GROUPS, catchUpDialog, groupOf, updateDialog, waiting } from './update.js';
import { dayDialog, emptyYear, entryText, goalDialog, goalsScreen, isBehind, lastNote, logButton, paceText, scaleOf, whereText } from './goals.js';

export const SIZES = { small: 'Small', wide: 'Wide', tall: 'Tall', large: 'Large', full: 'Full width' };
export const GENERAL = { focus: 'Focus', year: 'The year so far', standing: 'Are your goals on track?', week: 'The last 7 days', categories: 'Categories', heat: 'Daily heatmap', months: 'Progress each month', catchup: 'Catch up on these', mind: 'Keep in mind', goals: 'All goals', recent: 'Latest updates', orbit: 'Orbit' };
const GENERAL_SIZE = { focus: 'full', year: 'large', standing: 'wide', week: 'wide', categories: 'full', heat: 'full', months: 'wide', catchup: 'wide', mind: 'wide', goals: 'full', recent: 'wide', orbit: 'large' };
export const GOAL_CHARTS = { auto: 'Best fit', number: 'Number', gauge: 'Gauge', scale: 'Ruler', line: 'Line', months: 'Months', heat: 'Heatmap', dots: 'Dots', parts: 'Sub-goals', recent: 'Updates' };
export const CATEGORY_CHARTS = { goals: 'Its goals', line: 'Line', heat: 'Heatmap', number: 'Number' };

export const kindOf = (of) => of.split(':')[0];
export const idOf = (of) => of.slice(of.indexOf(':') + 1);
export const canDot = (g) => g.kind === 'total' && !(g.start ?? 0) && Number.isInteger(g.target) && g.target >= 2 && g.target <= 366;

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
export const sizeOf = (ix, b) => {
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
  if (b.of === 'focus') return focusTile(view);
  const title = app.category && b.of === 'standing' ? `Are your ${categoryName(app.category).split(' / ').at(-1)} goals on track?` : app.category && b.of !== 'orbit' ? `${GENERAL[b.of]}: ${categoryName(app.category)}` : GENERAL[b.of];
  return { title, body: { year, standing, week, months, catchup, heat, mind, goals: table, categories, recent, orbit: orbitTile }[b.of]?.(view, goals, ix, b) ?? [] };
}

// Where an even pace would be: through the year, or through one goal's own dates.
const evenPace = (ix, goals) => (goals.length === 1 ? core.dueAt(ix, goals[0], today()) : core.groupPace(ix, goals, app.year, today()));
// How the year is going, in one line.
export function headline(ix, list) {
  const goals = core.measured(ix, list);
  const p = core.mean(goals, (g) => core.progressAt(ix, g));
  // Being ahead on one goal never makes up for another that is behind, so this counts goals and not an average.
  const late = goals.filter((g) => isBehind(ix, g)).length;
  const first = `${app.year}-01-01`;
  const words = today() < first ? `${app.year} starts in ${core.daysBetween(today(), first)} ${core.daysBetween(today(), first) === 1 ? 'day' : 'days'}`
    : today() > `${app.year}-12-31` ? `of your ${app.year} goals finished` : late ? `${late} of ${goals.length} ${goals.length === 1 ? 'goal' : 'goals'} to catch up by ${date(`${app.year}-12-31`)}` : 'and every goal is on track';
  return { p, words };
}

function year(view, goals, ix) {
  const { p, words } = headline(ix, goals);
  return [h('div', { class: 'headline' }, h('strong', {}, pct(p)), h('span', {}, words)), charts.line(ix, goals, app.year)];
}

// One square for each goal, colored by how it is doing. The names below say what the colors are, and open those goals.
const SAY = { behind: 'behind', ok: 'on track', done: 'finished' };
function standing(view, _, ix) {
  const groups = Object.entries(GROUPS).map(([id, name]) => ({ id, name, list: view.every.filter((g) => groupOf(ix, g) === id) })).filter((x) => x.list.length);
  const n = Object.fromEntries(groups.map((x) => [x.id, x.list.length]));
  const running = (n.ok ?? 0) + (n.behind ?? 0) + (n.done ?? 0);
  const soon = n.soon ?? 0;
  const top = running ? [`${(n.ok ?? 0) + (n.done ?? 0)} of ${running}`, `${running === 1 ? 'goal is' : 'goals are'} on track${n.done ? ' or finished' : ''}`] : soon ? [soon, `${soon === 1 ? 'goal is' : 'goals are'} ready to start${today() < `${app.year}-01-01` ? ' on Jan 1' : ''}`] : [n.mind ?? 0, 'kept in mind, without a number'];
  return [h('p', { class: 'figure' }, h('strong', {}, top[0]), h('span', { class: 'muted' }, top[1])),
    waffle(ix, groups),
    h('div', { class: 'counts legend2' }, groups.map((x) => h('button', { onclick: () => updateDialog(x.id), 'aria-label': `${x.name}: ${x.list.length}` }, h('i', { class: x.id }), h('strong', {}, x.list.length), h('span', {}, x.name))))];
}

// The squares. Pressing one says under them which goal it is, and pressing that opens the goal.
let square = null;
function waffle(ix, groups) {
  const all = groups.flatMap((x) => x.list.map((g) => ({ g, id: x.id, says: x.id === 'soon' || x.id === 'mind' ? x.name : paceText(ix, g) })));
  if (!all.some((x) => x.g.id === square)) square = null;
  const said = h('div', { class: 'said', 'aria-live': 'polite' });
  const squares = all.map((x) => h('button', { type: 'button', class: x.id, 'aria-label': `${x.g.title}: ${x.id === 'behind' ? 'behind' : SAY[x.id] ?? x.name ?? x.says}`, onclick: () => { square = square === x.g.id ? null : x.g.id; tell(); } }));
  const tell = () => {
    const at = all.findIndex((x) => x.g.id === square);
    squares.forEach((b, i) => { b.setAttribute('aria-pressed', String(i === at)); b.tabIndex = i === Math.max(0, at) ? 0 : -1; });
    const x = all[at];
    said.replaceChildren(x ? h('a', { href: `#/goal/${x.g.id}` }, h('i', { class: x.id }), h('span', {}, h('strong', {}, x.g.title), h('small', { class: x.id === 'behind' ? 'behind' : '' }, x.says)), icon('next', 16)) : h('p', { class: 'muted' }, 'Each square is a goal. Press one to see which.'));
  };
  tell();
  // One stop for the Tab key, and the arrows go from square to square.
  const keys = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const next = step && squares[squares.indexOf(document.activeElement) + step];
    if (next) { e.preventDefault(); next.focus(); square = all[squares.indexOf(next)].g.id; tell(); }
  };
  return h('div', { class: 'fill' }, h('div', { class: 'waffle', onkeydown: keys }, squares), said);
}

function week(view, _, ix) {
  const days = core.lastWeek(ix, view.every, app.year, today());
  const n = days.reduce((sum, d) => sum + d.list.length, 0);
  const moved = new Set(days.flatMap((d) => d.list.map((x) => x.goal.id))).size;
  const left = waiting(ix).length;
  return [h('div', { class: 'between weektop' }, h('p', { class: 'figure' }, h('strong', {}, n), h('span', { class: 'muted' }, n ? `${n === 1 ? 'update' : 'updates'} on ${moved} ${moved === 1 ? 'goal' : 'goals'}` : 'updates')), left > 0 && h('button', { class: 'btn primary', 'aria-label': `Catch up on ${left} ${left === 1 ? 'goal' : 'goals'}, one at a time`, onclick: () => catchUpDialog() }, 'Catch up')),
    charts.columns(days.map((d) => ({ v: d.list.length, name: date(d.date, { weekday: 'short', month: undefined, day: undefined }), tip: `${date(d.date)}: ${d.list.length} ${d.list.length === 1 ? 'update' : 'updates'}`, now: d.date === today() })), 'Updates by day')];
}

function months(view, _, ix) {
  const list = core.gains(ix, view.every, app.year, today()).map((v) => v && Math.round(v * 1000) / 10);
  const i = today().startsWith(`${app.year}-`) ? Number(today().slice(5, 7)) - 1 : -1;
  return [h('p', { class: 'figure' }, h('strong', {}, i < 0 ? 0 : num(list[i])), h('span', { class: 'muted' }, `points gained${i < 0 ? '' : ' this month'}`)),
    charts.columns(list.map((v, m) => ({ v: v == null ? null : Math.max(0, v), name: MONTHS[m][0], tip: `${MONTHS[m]}: ${num(v ?? 0)} points`, now: m === i })), 'Points gained by month')];
}

function catchup(view, goals, ix, b) {
  const list = goals.filter((g) => isBehind(ix, g)).map((g) => ({ g, st: core.standing(ix, g, today()) })).sort((x, y) => (y.st.e - y.st.p) - (x.st.e - x.st.p));
  if (list.length) {
    return [h('ul', { class: 'rows' }, list.slice(0, ['tall', 'large'].includes(b.size) ? 6 : 2).map(({ g }) => h('li', { class: 'between' },
      h('a', { href: `#/goal/${g.id}` }, h('strong', {}, g.title), h('span', { class: 'behind' }, paceText(ix, g))), logButton(ix, g)))),
      canRestart(ix, goals) && h('div', {}, h('button', { class: 'btn quiet', onclick: () => freshDialog() }, 'Start fresh from today'))];
  }
  const next = goals.filter((g) => core.progressAt(ix, g) < 1).sort((x, y) => core.progressAt(ix, y) - core.progressAt(ix, x)).slice(0, 2);
  return [h('p', {}, today() < `${app.year}-01-01` ? 'Nothing to catch up on. The year has not started.' : 'You are all caught up.'),
    next.length > 0 && h('ul', { class: 'rows' }, next.map((g) => h('li', { class: 'between' }, h('a', { href: `#/goal/${g.id}` }, h('strong', {}, g.title), h('span', { class: 'muted' }, whereText(ix, g))), logButton(ix, g, 'btn'))))];
}

function heat({ every: goals }, _, ix, b) {
  const acts = core.activity(ix, goals, app.year);
  const wide = b.size === 'full' || !b.size;
  const updates = [...acts.values()].reduce((n, l) => n + l.length, 0);
  const best = [...acts].sort((a, z) => z[1].length - a[1].length)[0];
  const stat = (value, text) => h('p', { class: 'figure' }, h('strong', {}, value), h('span', { class: 'muted' }, text));
  return h('div', { class: wide ? 'heatrow' : 'fill heatcol' }, h('div', { class: 'heatfacts' }, stat(acts.size, `${acts.size === 1 ? 'day' : 'days'} with an update`), wide && updates > 0 && [stat(updates, `${updates === 1 ? 'update' : 'updates'} in all`), stat(best[1].length, `at most, on ${date(best[0])}`)]), charts.heatmap(ix, goals, app.year, dayDialog));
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

// The parts of what is in view: the main categories, or the subcategories of the one chosen.
function parts({ ix, cats, inside, every }) {
  const under = cats.filter((c) => c.parentId === app.category);
  const loose = every.filter((g) => (app.category ? g.categoryId === app.category : !cats.some((c) => c.id === g.categoryId)));
  return { groups: [...under.map((c) => ({ id: c.id, name: c.name, list: inside(c.id) })), ...(!app.category && loose.length ? [{ id: 'none', name: 'No category', list: loose }] : [])].filter((x) => core.measured(ix, x.list).length), own: app.category ? core.measured(ix, loose) : [] };
}
const summed = (ix, list) => ({ ...sums(ix, list), e: evenPace(ix, core.measured(ix, list)) });

function categories(view, _, ix) {
  const list = parts(view).groups;
  // One line, for as long as each still has room for its name.
  return h('div', { class: 'catcells', css: { '--n': list.length > 8 ? Math.ceil(list.length / 2) : list.length } }, list.map(({ id, name, list: goals }) => {
    const { p, e, late, words } = summed(ix, goals);
    return h('button', { 'aria-label': `${name}: ${pct(p)}. ${words}`, onclick: () => categoryDialog(id) }, h('strong', {}, name), h('span', { class: 'big' }, pct(p)), charts.scale(p, today() < `${app.year}-01-01` ? null : e, name), h('small', { class: late ? 'behind' : '' }, words));
  }));
}

const latest = (ix, goals, n) => [...core.activity(ix, goals, app.year)].filter(([d]) => d <= today()).flatMap(([day, list]) => list.map((x) => ({ day, ...x })))
  .sort((a, b) => b.day.localeCompare(a.day) || b.entry.createdAt - a.entry.createdAt).slice(0, n);
function recent({ every: goals }, _, ix, b) {
  const list = latest(ix, goals, b.size === 'small' || b.size === 'wide' ? 3 : 7);
  return list.length ? h('ul', { class: 'rows latest' }, list.map((x) => h('li', {}, h('span', { class: 'muted' }, date(x.day)), h('span', {}, x.goal.title), h('strong', {}, entryText(ix, x.goal, x.entry))))) : nothing('Nothing logged yet.');
}

const orbitTile = (view) => (view.goals.length ? h('div', { class: 'orbitbox' }, charts.orbit(orbitItems(view), null, () => (location.hash = '#/orbit'))) : nothing('No goals yet.'));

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
export const saveBlock = ({ id, of, chart, size }, more) => {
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
  // With a category chosen, the board is about its goals alone.
  const phone = innerWidth <= 640;
  const list = core.blocks(app.data, app.year).filter((b) => (b.of !== 'categories' || (!(phone && !app.category)) && parts(view).groups.length > (app.category ? 0 : 1))
    && (b.of !== 'focus' || (!app.category && hasFocus(view)))
    && !(app.category && isWide() && ['months', 'recent'].includes(b.of)) // Its Charts page has these, and without them it fits on one page.
    && (!app.category || kindOf(b.of) !== 'category' || idOf(b.of) === app.category) && (kindOf(b.of) !== 'goal' || inside.has(view.ix.byId.get(idOf(b.of)))));
  const root = h('div', { class: `board${app.category ? ' one' : ''}` }, fit(view.ix, list).map((b, i) => {
    // Two short charts share a line on a phone.
    if (phone && ['week', 'months'].includes(b.of) && b.size === 'wide') b.size = 'small';
    const t = tile(b, view);
    const title = `Options for ${t.title}.${app.category ? '' : ' Drag it or use the arrow keys to move it.'}`;
    return h('section', { class: `card tile ${b.size}`, 'data-id': b.id },
      h('header', {}, h('h2', {}, t.href ? h('a', { href: t.href }, t.title) : t.title), t.action, grip(title, () => blockDialog(list[i]))), t.body);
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

// ---------- Orbit ----------
// First a ring for each category. Pressing one shows what is inside it: its subcategories, and then its goals.

function orbitItems(view) {
  const { ix } = view;
  const { groups, own } = app.category ? parts(view) : { groups: parts(view).groups, own: [] };
  return [...groups.map(({ id, name, list }) => ({ id, title: name, inside: true, ...summed(ix, list) })),
    ...own.map((g) => ({ id: g.id, title: g.title, goal: g, p: core.progressAt(ix, g), late: isBehind(ix, g), words: paceText(ix, g) }))];
}

let picked = null;
export function orbitScreen(redraw) {
  const view = scope();
  const { ix, goals, cats } = view;
  if (!view.all.length) return [emptyYear()];
  const items = orbitItems(view);
  if (!items.length) return [h('section', { class: 'card empty' }, h('h2', {}, 'Nothing to chart here'), h('p', { class: 'muted' }, 'These goals have no number.'))];
  const pick = (id) => {
    if (items.find((x) => x.id === id).inside) app.category = id;
    else picked = picked === id ? null : id;
    redraw();
  };
  const { p, words } = headline(ix, goals);
  const up = cats.find((c) => c.id === app.category)?.parentId ?? null;
  const one = items.find((x) => x.goal && x.id === picked);
  return [h('section', { class: 'night' },
    h('div', { class: 'orbitbox' }, charts.orbit(items, picked, pick), h('div', { class: 'centre' }, h('strong', {}, pct(p)), h('span', {}, `of ${app.year}`))),
    h('div', { class: 'orbitside' },
      h('div', { class: 'orbithead' }, app.category && h('button', { class: 'up', onclick: () => { app.category = up; redraw(); } }, icon('back', 16), up ? categoryName(up) : 'All categories'),
        h('h2', {}, app.category ? categoryName(app.category).split(' / ').at(-1) : 'All categories'), h('p', { class: 'muted' }, words),
        // What is pressed is told up here, so the list never grows and the page never scrolls.
        one && h('div', { class: 'between more' }, h('a', { href: `#/goal/${one.id}` }, h('strong', {}, one.title), h('small', {}, whereText(ix, one.goal))), logButton(ix, one.goal))),
      h('ul', { class: items.length > 8 ? 'many' : null, css: { '--rows': items.length > 8 ? Math.ceil(items.length / 2) : items.length } }, items.map((x, i) => h('li', {}, h('button', { 'aria-pressed': x.inside ? null : String(x.id === picked), onclick: () => pick(x.id) }, h('i', { css: { background: charts.hue(i) } }), h('span', {}, x.title, h('small', { class: x.late ? 'behind' : '' }, x.words)), h('strong', {}, pct(x.p)), x.inside ? icon('next', 16) : h('span')))))))];
}
