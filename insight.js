// insight.js: the Charts page. The board is for today and Goals is for each goal. This page is for looking back over the year
// and ahead to its end: where it is heading, what moves, and when and where the work gets done.
import * as core from './core.js';
import * as charts from './charts.js';
import { headline } from './board.js';
import { dayDialog, emptyYear } from './goals.js';
import { recapButtons } from './month.js';
import { familyDialog, posterDialog } from './share.js';
import { isThin, withSample } from './sample.js';
import { app, on, put, save, scope, today } from './store.js';
import { $, MONTHS, amount, date, grip, h, icon, isWide, menuButton, pct, showDialog, sortable, toast, withUnit } from './ui.js';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const quiet = (text) => h('p', { class: 'muted fill' }, text);
const link = (g) => h('a', { href: `#/goal/${g.id}` }, g.title);
let sampling = false; // whether the page shows made-up numbers

// ---------- the charts: each gets the view, and returns what goes in its card ----------

// The main categories, or the subcategories of the one chosen.
function lanes({ ix, cats, inside, every }) {
  const subs = cats.filter((c) => c.parentId === app.category);
  const color = (c, i) => (app.category ? `var(--c${(i % 8) + 1})` : charts.catColor(c.id));
  const list = subs.map((c, i) => ({ id: c.id, name: c.name, color: color(c, i), goals: core.measured(ix, inside(c.id)) }));
  const own = core.measured(ix, every.filter((g) => (app.category ? g.categoryId === app.category : !cats.some((c) => c.id === g.categoryId))));
  if (own.length) list.push({ id: 'own', name: subs.length ? 'The rest' : 'All of it', color: 'var(--h2)', goals: own });
  return list.filter((x) => x.goals.length);
}

function ahead({ ix, goals }) {
  const list = core.heading(ix, goals, today());
  if (!list.length) return quiet(today() > `${app.year}-12-31` ? 'The year is over.' : 'A week into the year, this shows where every goal ends up if you keep going as you are.');
  const make = list.filter((x) => x.end >= 1);
  const end = core.mean(list.map((x) => x.g), (g) => Math.min(1, list.find((x) => x.g === g).end));
  // The ones a small push would bring home.
  const close = list.filter((x) => x.end < 1).sort((a, b) => b.end - a.end).slice(0, 5);
  const amountAt = (x) => { const all = core.rollup(ix, x.g) ?? x.g; return `${amount(Math.round((all.start ?? 0) + ((all.target ?? 100) - (all.start ?? 0)) * x.end), all.unit)} of ${withUnit(all.target, all.unit)}`; };
  return h('div', { class: 'split' }, h('div', {}, h('div', { class: 'headline' }, h('strong', {}, `${make.length} of ${list.length}`), h('span', {}, `goals get there by ${date(`${app.year}-12-31`)}, if you keep going the way you have so far`)), charts.line(ix, goals, app.year, { end })),
    h('div', {}, h('h3', {}, close.length ? 'Almost there. A small push brings these home' : 'Every one of them makes it'), h('ul', { class: 'rows' }, close.map((x) => h('li', { class: 'between' }, h('span', {}, link(x.g), h('small', {}, x.g.kind === 'limit' || !(core.rollup(ix, x.g) ?? x.g).unit ? 'On its way, but short of the goal' : `Would end at ${amountAt(x)}`)), h('strong', {}, pct(x.end)))))));
}

let picked = null;
function race(view) {
  const list = lanes(view).map((x) => ({ ...x, points: core.series(view.ix, x.goals, app.year, today()) }));
  if (!list.some((x) => x.id === picked)) picked = null;
  const box = h('div', { class: 'fill racebox' });
  const draw = () => box.replaceChildren(charts.race(list, picked), h('div', { class: 'legendrow', role: 'group', 'aria-label': 'Show one line' }, list.map((x) => h('button', { 'aria-pressed': String(x.id === picked), onclick: () => { picked = picked === x.id ? null : x.id; draw(); } }, h('i', { css: { background: x.color } }), h('span', {}, x.name), h('strong', {}, pct(x.points.at(-1)?.p ?? 0))))));
  draw();
  return box;
}

function gaps({ ix, goals }) {
  const all = goals.map((g) => ({ g, st: core.standing(ix, g, today()) })).filter((x) => x.st.p < 1 && !['upcoming', 'open'].includes(x.st.state)).map((x) => ({ g: x.g, by: Math.round((x.st.p - x.st.e) * 100) })).filter((x) => x.by).sort((a, b) => b.by - a.by);
  if (!all.length) return quiet('Nothing is ahead or behind yet.');
  const list = all.length > 10 ? [...all.slice(0, 5), ...all.slice(-5)] : all;
  const top = Math.max(...list.map((x) => Math.abs(x.by)));
  return h('ul', { class: 'gaps' }, list.map(({ g, by }) => h('li', {}, link(g), h('span', { class: 'gap', role: 'img', 'aria-label': `${Math.abs(by)} points ${by > 0 ? 'ahead' : 'behind'}`, 'data-tip': `${plural(Math.abs(by), 'point')} ${by > 0 ? 'ahead of' : 'behind'} an even pace` }, h('i', { class: by > 0 ? 'fwd' : 'rev', css: { width: `${Math.abs(by) / top * 50}%` } })), h('strong', {}, `${by > 0 ? '+' : '−'}${Math.abs(by)}`))));
}

function moved({ ix, goals }) {
  const list = core.movers(ix, goals, today()).slice(0, 8);
  if (!list.length) return quiet('Nothing moved in the last 30 days.');
  return h('ul', { class: 'gaps' }, list.map(({ g, from, to }) => h('li', {}, link(g), h('span', { class: 'track', role: 'img', 'aria-label': `From ${pct(from)} to ${pct(to)}`, 'data-tip': `${pct(from)} to ${pct(to)} in 30 days` }, h('i', { css: { left: `${Math.min(from, to) * 100}%`, width: `${Math.abs(to - from) * 100}%` } }), h('b', { css: { left: `${to * 100}%` } })), h('strong', {}, pct(to)))));
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function rhythm({ ix, every }) {
  const list = core.byWeekday(ix, every, app.year);
  const total = list.reduce((a, b) => a + b, 0);
  if (!total) return quiet('Which days you tend to update on shows up here.');
  const top = list.indexOf(Math.max(...list));
  return [h('p', { class: 'figure' }, h('strong', {}, DAYS[top]), h('span', { class: 'muted' }, `is your day: ${Math.round((list[top] / total) * 100)}% of your updates`)),
    charts.columns(list.map((v, i) => ({ v, name: DAYS[i].slice(0, 3), tip: `${DAYS[i]}: ${plural(v, 'update')}`, now: i === top })), 'Updates by day of the week')];
}

function effort(view) {
  const acts = [...core.activity(view.ix, view.every, app.year).values()].flat();
  if (!acts.length) return quiet('Which categories get your attention shows up here.');
  const rows = lanes(view).map((x) => { const mine = new Set(x.goals.flatMap((g) => core.family(view.ix, g)).map((g) => g.id)); return { ...x, n: acts.filter((a) => mine.has(a.goal.id)).length }; }).sort((a, b) => b.n - a.n);
  const all = rows.reduce((n, x) => n + x.n, 0) || 1;
  return [h('div', { class: 'share', 'aria-hidden': 'true' }, rows.filter((x) => x.n).map((x) => h('i', { css: { flex: x.n, background: x.color }, 'data-tip': `${x.name}: ${plural(x.n, 'update')}` }))),
    h('ul', { class: 'effort' }, rows.map((x) => h('li', {}, h('i', { css: { background: x.color } }), h('span', {}, x.name, h('small', {}, plural(x.goals.length, 'goal'))), h('strong', {}, x.n && x.n / all < 0.01 ? 'under 1%' : `${Math.round((x.n / all) * 100)}%`))))];
}

const heat = ({ ix, every }) => charts.heatmap(ix, every, app.year, dayDialog);

// Every goal on its own small chart. A category's charts are drawn when it is opened.
const unfolded = new Set();
function each({ ix, goals, cats }) {
  const groups = [...cats.map((c) => [c.id, `${cats.find((x) => x.id === c.parentId)?.name ?? ''}${c.parentId ? ' / ' : ''}${c.name}`, goals.filter((g) => g.categoryId === c.id)]), ['none', 'No category', goals.filter((g) => !cats.some((c) => c.id === g.categoryId))]].filter(([, , l]) => l.length);
  const run = sampling ? withSample : (draw) => draw();
  return h('div', { class: 'folds' }, groups.map(([id, name, list]) => {
    const box = h('div', { class: 'minis' });
    const fill = () => { if (!box.firstChild) run(() => { const x = sampling ? scope().ix : ix; box.append(...list.map((g) => h('a', { href: `#/goal/${g.id}` }, h('p', { class: 'between' }, h('strong', {}, g.title), h('span', {}, pct(core.progressAt(x, g)))), ['total', 'limit'].includes(g.kind) || core.rollup(x, g) ? charts.months(x, g, app.year) : charts.line(x, [g], app.year, { small: true })))); }); };
    if (unfolded.has(id)) fill();
    return h('details', { open: unfolded.has(id), ontoggle: (e) => { unfolded[e.currentTarget.open ? 'add' : 'delete'](id); if (e.currentTarget.open) fill(); } }, h('summary', {}, h('span', {}, name), h('small', {}, plural(list.length, 'goal'))), box);
  }));
}

// A row for each category, which unfolds into its goals and subcategories.
const unfoldedRows = new Set();
function monthTable({ ix, cats, inside, every }) {
  const ends = MONTHS.map((_, i) => `${app.year}-${String(i + 1).padStart(2, '0')}`).map((m) => (m <= today().slice(0, 7) ? `${m}-31` : null));
  const cells = (goals) => ends.map((d) => h('td', {}, d ? pct(core.mean(goals, (g) => core.progressAt(ix, g, d))) : ''));
  const body = h('tbody');
  const group = (id, name, list, depth) => {
    const goals = core.measured(ix, list);
    if (!goals.length) return [];
    const open = unfoldedRows.has(id);
    const subs = cats.filter((c) => c.parentId === id);
    const own = goals.filter((g) => !subs.some((c) => c.id === g.categoryId));
    return [h('tr', { class: `group d${depth}` }, h('th', { scope: 'row' }, h('button', { 'aria-expanded': String(open), 'data-row': id, onclick: () => { unfoldedRows[open ? 'delete' : 'add'](id); (sampling ? withSample : (f) => f())(draw); body.querySelector(`[data-row="${CSS.escape(id)}"]`).focus(); } }, h('i', { 'aria-hidden': 'true' }, '›'), name)), cells(goals)),
      open && [own.map((g) => h('tr', { class: `d${depth + 1}` }, h('th', { scope: 'row' }, link(g)), cells([g]))), subs.map((c) => group(c.id, c.name, inside(c.id), depth + 1))]];
  };
  const top = app.category ? cats.filter((c) => c.id === app.category) : cats.filter((c) => !c.parentId);
  if (app.category) unfoldedRows.add(app.category);
  const loose = every.filter((g) => !cats.some((c) => c.id === g.categoryId));
  const draw = () => body.replaceChildren(...[top.map((c) => group(c.id, c.name, inside(c.id), 0)), loose.length ? group('none', 'No category', loose, 0) : []].flat(9).filter(Boolean));
  draw();
  return h('div', { class: 'scroller', tabindex: 0, role: 'region', 'aria-label': 'Month table' }, h('table', { class: 'monthly' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Category'), MONTHS.map((m) => h('th', { scope: 'col' }, m)))), body));
}

// ---------- the page ----------

const CHARTS = {
  ahead: { name: 'Where you’re heading', about: 'Which goals get there by the end of the year, if you keep going like this', wide: true, body: ahead },
  race: { name: 'Categories through the year', about: 'One line for each, side by side', wide: true, body: race },
  gaps: { name: 'Ahead and behind', about: 'The goals furthest from an even pace, in points', body: gaps },
  moved: { name: 'What moved in 30 days', about: 'Where the last month took you', body: moved },
  effort: { name: 'Where your updates go', about: 'Which categories get your attention', body: effort },
  rhythm: { name: 'Your rhythm', about: 'The days of the week you show up', body: rhythm },
  heat: { name: 'Every day', about: 'Darker is a busier day', wide: true, body: heat },
  back: { name: 'Look back', about: 'A recap of each month, and the journal', wide: true, body: () => recapButtons() },
  share: { name: 'Save and share', about: 'The year as a picture, and a page for the family', wide: true, body: () => h('div', { class: 'row' }, h('button', { class: 'btn', onclick: posterDialog }, 'The year on one page'), h('button', { class: 'btn', onclick: familyDialog }, 'A page for the family')) },
  table: { name: 'Month by month', about: 'Where things stood at the end of each month', wide: true, body: monthTable },
  each: { name: 'Every goal on its own', about: 'One small chart for each, by category', wide: true, body: each },
};
const saved = () => app.data.settings.find((x) => x.id === 'charts' && !x.deleted);
const arranged = () => core.arrange(Object.keys(CHARTS), saved());
const keepOrder = (shown, hidden) => { put('settings', { id: 'charts', order: [...shown, ...hidden], hidden, wide: saved()?.wide ?? {} }); save(); };
const isFull = (id) => saved()?.wide?.[id] ?? Boolean(CHARTS[id].wide);

// A card further down is drawn just before it comes into view, so that opening the page is quick.
let watcher = null;
function later(el, fill) {
  el.classList.add('wait');
  el.fill = () => { el.classList.remove('wait'); fill(); };
  watcher.observe(el);
}

function card(id, view, run, at) {
  const c = CHARTS[id];
  const { shown, hidden } = arranged();
  const i = shown.indexOf(id);
  const swap = (step) => { const list = [...shown]; list.splice(i + step, 0, ...list.splice(i, 1)); keepOrder(list, hidden); };
  const el = h('section', { class: `card chart${isFull(id) ? ' wide' : ''}`, 'data-id': id }, h('header', {}, h('div', {}, h('h2', {}, c.name), h('small', {}, c.about)),
    menuButton({ label: `Options for ${c.name}`, cls: 'icon', content: icon('more', 20), items: () => [
      { label: isFull(id) ? 'Make it half as wide' : 'Make it full width', run: () => { put('settings', { ...(saved() ?? { id: 'charts', order: shown, hidden }), wide: { ...saved()?.wide, [id]: !isFull(id) } }); save(); } },
      i > 0 && { label: 'Move up', run: () => swap(-1) }, i < shown.length - 1 && { label: 'Move down', run: () => swap(1) },
      { label: 'Hide', run: () => { const before = saved(); keepOrder(shown.filter((x) => x !== id), [...hidden, id]); toast(`Hidden: ${c.name}`, () => { put('settings', before ?? { id: 'charts', deleted: true }); save(); }); } },
      { label: 'Choose charts', run: chooseCharts }] }),
    grip(`Move ${c.name}. Drag it, or use the arrow keys.`)));
  const fill = () => el.append(...[run(() => c.body(sampling ? scope() : view))].flat(3).filter(Boolean));
  if (at < 2) fill(); else later(el, fill);
  return el;
}

// Which charts are on the page. Each is shown small, so that it can be chosen by eye.
export function chooseCharts() {
  const box = h('div', { class: 'shots' });
  const run = isThin() ? withSample : (draw) => draw();
  const looks = new Map(Object.entries(CHARTS).map(([id, c]) => [id, run(() => h('div', { class: 'peek', 'aria-hidden': 'true', inert: true }, h('section', { class: `card chart ${c.wide ? 'wide' : ''}` }, h('header', {}, h('div', {}, h('h2', {}, c.name))), c.body(scope()))))]));
  const draw = () => {
    const { shown, hidden } = arranged();
    box.replaceChildren(...[...shown, ...hidden].map((id) => {
      const is = shown.includes(id);
      return h('button', { type: 'button', class: 'shot', 'data-chart': id, 'aria-pressed': String(is), 'aria-label': `${CHARTS[id].name}. ${CHARTS[id].about}`, onclick: () => { keepOrder(is ? shown.filter((x) => x !== id) : [...shown, id], is ? [...hidden, id] : hidden.filter((x) => x !== id)); draw(); box.querySelector(`[data-chart="${id}"]`).focus(); } },
        looks.get(id), h('span', { class: 'shotname' }, h('strong', {}, CHARTS[id].name), h('small', {}, CHARTS[id].about)), h('span', { class: `shottag${is ? '' : ' add'}` }, icon(is ? 'check' : 'plus', 14), is ? 'Shown' : 'Show'));
    }));
  };
  draw();
  showDialog('Choose charts', null, h('div', { class: 'shotbox' }, box));
  $('dialog').classList.add('wide');
  $('dialog').querySelector('.dhead > div').append(h('p', { class: 'muted' }, 'Press one to show or hide it. On the page, drag a chart by its dots to move it.'));
}

export function chartsScreen() {
  const view = scope();
  if (!view.all.length) return [emptyYear()];
  const thin = isThin();
  if (!thin) sampling = false;
  const run = sampling ? withSample : (draw) => draw();
  watcher?.disconnect();
  watcher = new IntersectionObserver((list) => { for (const x of list) if (x.isIntersecting) { watcher.unobserve(x.target); x.target.fill?.(); x.target.fill = null; } }, { root: isWide() ? $('app') : null, rootMargin: '500px 0px' });
  const { shown, hidden } = arranged();
  const grid = h('div', { class: 'grid2 chartgrid' }, shown.map((id, i) => card(id, view, run, i)));
  sortable([grid], { handle: '.grip', ondrop: (_, ids) => keepOrder(ids, hidden) });
  const { p, words } = run(() => { const v = scope(); return headline(v.ix, v.goals); });
  return [h('div', { class: 'charttop' }, h('p', {}, h('strong', {}, pct(p)), ' ', words), h('button', { class: 'btn white', onclick: chooseCharts }, 'Choose charts')),
    thin && h('div', { class: 'notice calm' }, h('p', {}, h('strong', {}, sampling ? 'These numbers are made up' : 'These charts fill in as you update'), sampling ? 'They show what this page looks like once the year is going. Nothing was saved.' : 'Until then, you can look at them with made-up numbers.'), h('button', { class: `btn${sampling ? ' primary' : ''}`, onclick: () => { sampling = !sampling; on.change(); } }, sampling ? 'Back to mine' : 'Show an example')),
    grid];
}
