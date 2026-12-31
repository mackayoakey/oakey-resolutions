// categories.js: every category in one row at the top on a phone, each a ring that fills with its progress, and the small
// window about one category.
import * as core from './core.js';
import * as charts from './charts.js';
import { app, on, scope, today } from './store.js';
import { closeDialog, h, pct, s, showDialog } from './ui.js';
import { isBehind, logButton, paceText, whereText } from './goals.js';

// How a set of goals is doing: { p, late, words }.
export function summed(ix, list) {
  const goals = core.measured(ix, list);
  const late = goals.filter((g) => isBehind(ix, g)).length;
  return { p: core.mean(goals, (g) => core.progressAt(ix, g)), late, words: late ? `${late} of ${goals.length} behind` : !goals.length || today() < `${app.year}-01-01` ? `${list.length} ${list.length === 1 ? 'goal' : 'goals'}` : goals.length === 1 ? 'On track' : `All ${goals.length} on track` };
}

function ring(p, color, text) {
  return s('svg', { class: 'ringlet', viewBox: '0 0 44 44', 'aria-hidden': 'true' }, s('circle', { class: 'under', cx: 22, cy: 22, r: 19 }),
    p > 0 && s('circle', { class: 'over', cx: 22, cy: 22, r: 19, stroke: color, pathLength: 100, 'stroke-dasharray': `${Math.min(100, p * 100)} 100`, transform: 'rotate(-90 22 22)' }),
    s('text', { x: 22, y: 23, 'text-anchor': 'middle', 'dominant-baseline': 'middle', class: text.length > 2 ? 'long' : null }, text));
}

// The main categories in one row. On the board a press opens the window about one, and elsewhere it shows only that one.
export function categoryRow(opens) {
  const { ix, cats, inside, all } = scope();
  const main = cats.find((c) => c.id === app.category)?.parentId ?? app.category;
  const list = [...cats.filter((c) => !c.parentId).map((c) => ({ id: c.id, name: c.name, goals: inside(c.id) })), { id: 'none', name: 'No category', goals: inside('none') }].filter((x) => x.goals.length);
  if (list.length < 2) return null;
  const names = core.shortNames(list.map((x) => x.name));
  const pick = (id) => { app.category = id; on.change(); };
  const subs = !opens && main ? cats.filter((c) => c.parentId === main && inside(c.id).length) : [];
  return h('div', { class: 'phone catrow1' },
    h('div', { class: 'ringrow', role: 'group', 'aria-label': 'Categories', css: { '--n': list.length } }, list.map((x, i) => {
      const { p, late, words } = summed(ix, x.goals);
      return h('button', { class: late ? 'late' : null, 'aria-label': `${x.name}: ${pct(p)}. ${words}`, 'aria-pressed': opens ? null : String(x.id === main), onclick: () => (opens ? categoryDialog(x.id) : pick(x.id === main ? null : x.id)) },
        ring(p, x.id === 'none' ? 'var(--ink)' : charts.catColor(x.id), names[i]), h('span', {}, pct(p)));
    })),
    subs.length > 0 && h('div', { class: 'chips small subs', role: 'group', 'aria-label': 'Subcategories' }, [{ id: main, name: 'All' }, ...subs].map((c) => h('button', { 'aria-pressed': String(app.category === c.id), onclick: () => pick(c.id) }, c.name))),
    opens && app.category && h('button', { class: 'btn quiet showall', onclick: () => pick(null) }, `Only ${list.find((x) => x.id === main)?.name ?? 'one category'} is shown. Show all ${all.length} goals`));
}

// One category in a small window: how it is doing, and each of its goals, with what is behind first.
export function categoryDialog(id) {
  const { ix, cats, inside } = scope();
  const list = inside(id);
  const { p, words } = summed(ix, list);
  const name = cats.find((c) => c.id === id)?.name ?? 'No category';
  const rank = (g) => (isBehind(ix, g) ? 0 : core.isMind(ix, g) ? 3 : core.progressAt(ix, g) >= 1 ? 2 : 1);
  const sorted = [...list].sort((a, b) => rank(a) - rank(b));
  const go = (hash) => () => { closeDialog(); app.category = id; if (location.hash === hash || (hash === '#/' && !location.hash)) on.change(); else location.hash = hash; };
  showDialog(name, null, h('div', { class: 'cattop' }, h('strong', { class: 'huge' }, pct(p)), h('span', { class: 'muted' }, words)),
    h('div', { class: 'bar', css: { '--c': id === 'none' ? 'var(--ink)' : charts.catColor(id) } }, h('i', { css: { width: `${p * 100}%` } })),
    h('ul', { class: 'rows catgoals' }, sorted.map((g) => h('li', {}, h('a', { href: `#/goal/${g.id}`, onclick: closeDialog }, h('strong', {}, g.title), h('small', { class: isBehind(ix, g) ? 'behind' : '' }, core.isMind(ix, g) || g.kind === 'done' ? paceText(ix, g) : `${whereText(ix, g)}. ${paceText(ix, g)}`)),
      h('b', {}, core.isMind(ix, g) ? '' : pct(core.progressAt(ix, g))), logButton(ix, g, 'btn')))),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: go('#/goals') }, 'Open in Goals'), h('button', { type: 'button', class: 'btn', onclick: go('#/') }, 'Show only this on the board')));
  document.getElementById('dialog').classList.add('catwindow');
}
