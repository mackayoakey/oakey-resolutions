// family.js: the page a family link opens. It can only read: everything it shows is in the link, and it has no way to reach the
// goals themselves.
import { openShare } from './core.js';
import { $, date, h, pct } from './ui.js';

function draw() {
  const it = openShare(location.hash.slice(1));
  document.title = it?.title ?? 'Goals';
  $('page').replaceChildren(...(!it ? [h('section', { class: 'card empty' }, h('h1', {}, 'This link is not complete'), h('p', { class: 'muted' }, 'Ask for it again, and open it by pressing it instead of copying part of it.'))] : [
    h('header', { class: 'famhead' }, h('i', { 'aria-hidden': 'true' }), h('h1', {}, it.title), h('p', { class: 'muted' }, `As of ${date(it.date, { month: 'long', year: 'numeric' })}`)),
    h('ul', { class: 'famlist' }, it.goals.map((g) => h('li', { class: `card${g.p >= 1 ? ' done' : ''}`, css: { '--c': g.color ? `var(--c${g.color})` : 'var(--h2)' } }, h('div', { class: 'between' }, h('strong', {}, g.title), h('b', {}, g.p >= 1 ? 'Done' : pct(g.p))),
      h('div', { class: 'bar', role: 'progressbar', 'aria-label': g.title, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.floor(g.p * 100) }, h('i', { css: { width: `${g.p * 100}%` } })), g.where && h('small', {}, g.where)))),
  ]));
}
addEventListener('hashchange', draw);
draw();
