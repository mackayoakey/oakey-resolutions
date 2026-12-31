// charts.js: every chart, drawn from core.js numbers. Each returns an element.
import * as core from './core.js';
import { app, today } from './store.js';
import { MONTHS, amount, date, h, num, pct, s, withUnit } from './ui.js';

const thin = { 'vector-effect': 'non-scaling-stroke' };
const path = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 1000).toFixed(1)} ${((1 - y) * 1000).toFixed(1)}`).join('');
const clamp = (n) => Math.min(1, Math.max(0, n));

// How far along, and an orange line where an even pace would be.
export function scale(p, due, label) {
  return h('div', { class: 'scale', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.floor(p * 100) },
    h('i', { css: { width: `${p * 100}%` } }), due != null && h('b', { css: { left: `${clamp(due) * 100}%` }, 'data-tip': `An even pace: ${pct(due)}` }));
}
// Twelve months of check-ins. A darker square is a better month.
export function feelings(ix, goal, { names } = {}) {
  const by = Array.from({ length: 12 }, (_, i) => ix.entries(goal.id).filter((e) => e.date.startsWith(`${goal.year}-${String(i + 1).padStart(2, '0')}`)).map((e) => e.value));
  const says = by.map((list, i) => (list.length ? `${MONTHS[i]}: ${core.FEELINGS[Math.round(list.reduce((a, b) => a + b, 0) / list.length)]}` : null));
  return h('div', { class: 'feelings', role: 'img', 'aria-label': `${goal.title}. ${says.filter(Boolean).join(', ') || 'No check-ins yet'}` },
    by.map((list, i) => h('span', {}, h('i', { class: list.length ? `l${Math.round(list.reduce((a, b) => a + b, 0) / list.length)}` : '', 'data-tip': says[i] }), names && h('small', {}, MONTHS[i][0]))));
}
export const bar = (p, label) => h('div', { class: 'bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.floor(p * 100) }, h('i', { css: { width: `${p * 100}%` } }));

// Progress through the year against an even pace.
// end is where it is heading: a dotted line from today to the last day of the year.
// path is the same for one goal, as points of its own.
export function line(ix, goals, year, { small, end, path: ahead = end == null ? null : [[1, end]] } = {}) {
  const pts = core.series(ix, goals, year, today());
  const even = core.paceLine(ix, goals, year);
  const last = pts.at(-1);
  const real = [[0, 0], ...pts.map((p) => [p.x, p.p])];
  // Goals such as "reach a weight" can start the year part of the way there.
  if (pts[0]) real[0][1] = Math.min(pts[0].p, core.series(ix, goals, year, `${year}-01-01`)[0]?.p ?? 0);
  const words = last ? `${pct(last.p)} by ${date(last.date)}` : 'Nothing yet';
  return h('div', { class: `line${small ? ' small' : ''}` },
    h('div', { class: 'plot', role: 'img', 'aria-label': `Progress through ${year}: ${words}` },
      s('svg', { viewBox: '0 0 1000 1000', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
        s('path', { class: 'grid', d: 'M0 0H1000M0 500H1000M0 1000H1000', ...thin }),
        last && s('path', { class: 'area', d: `${path(real)}L${last.x * 1000} 1000L0 1000z` }),
        s('path', { class: 'even', d: path(even.map((p) => [p.x, p.p])), ...thin }),
        ahead && s('path', { class: 'ahead', d: path([...(last ? [[last.x, last.p]] : []), ...ahead]), ...thin }),
        last && s('path', { class: 'real', d: path(real), ...thin })),
      last && h('span', { class: 'dot', css: { left: `${last.x * 100}%`, top: `${(1 - last.p) * 100}%` } }),
      !small && pts.map((p, i) => h('span', { class: 'hit', css: { left: `${(i ? (pts[i - 1].x + p.x) / 2 : 0) * 100}%`, width: `${((pts[i + 1] ? (p.x + pts[i + 1].x) / 2 : p.x + 0.01) - (i ? (pts[i - 1].x + p.x) / 2 : 0)) * 100}%` }, 'data-tip': `${date(p.date)}: ${pct(p.p)}` }))),
    !small && h('div', { class: 'xaxis', 'aria-hidden': 'true' }, [0, 3, 6, 9].map((m) => h('span', { css: { left: `${m / 12 * 100}%` } }, MONTHS[m]))));
}

export function months(ix, goal, year) {
  const list = core.byMonth(ix, goal, year, today());
  const all = core.rollup(ix, goal);
  const target = all ?? (goal.kind === 'total' || goal.kind === 'limit' ? { start: 0, ...goal } : null);
  // What each month needs for an even pace. A level has no monthly amount.
  const need = target && goal.kind !== 'level' ? (target.target - target.start) / 12 : 0;
  const lows = goal.kind === 'level' ? Math.min(...list.filter((v) => v != null), goal.target) * 0.98 : 0;
  const top = Math.max(need, ...list.map((v) => v ?? 0), goal.kind === 'level' ? Math.max(goal.start ?? 0, goal.target) : 0) || 1;
  const unit = all?.unit ?? goal.unit ?? '';
  const now = today().slice(0, 7);
  return h('div', { class: 'months', role: 'img', 'aria-label': `By month: ${list.map((v, i) => (v == null ? '' : `${MONTHS[i]} ${num(v)}`)).filter(Boolean).join(', ') || 'nothing yet'}` },
    h('div', { class: 'plot' },
      list.map((v, i) => h('span', { class: `col${`${year}-${String(i + 1).padStart(2, '0')}` === now ? ' now' : ''}`, 'data-tip': v == null ? null : `${MONTHS[i]}: ${withUnit(v, unit)}` },
        h('i', { css: { height: `${v == null ? 0 : Math.max(v > lows ? 3 : 0, (v - lows) / (top - lows) * 100)}%` } }))),
      need > 0 && h('b', { css: { bottom: `${need / top * 100}%` }, 'data-tip': `An even pace: ${withUnit(Math.round(need * 10) / 10, unit)} a month` })),
    h('div', { class: 'names', 'aria-hidden': 'true' }, MONTHS.map((m) => h('span', {}, m[0]))));
}

export function gauge(p, due, label) {
  const a = Math.PI * (1 - clamp(due));
  return s('svg', { class: 'gauge', viewBox: '0 0 220 124', role: 'img', 'aria-label': `${label}: ${pct(p)}` },
    s('path', { class: 'track', d: 'M20 112A90 90 0 0 1 200 112' }),
    p > 0 && s('path', { class: 'fill', d: 'M20 112A90 90 0 0 1 200 112', pathLength: 100, 'stroke-dasharray': `${p * 100} 101` }),
    s('path', { class: 'needle', d: `M110 112L${110 + 70 * Math.cos(a)} ${112 - 70 * Math.sin(a)}` }),
    s('circle', { cx: 110, cy: 112, r: 8 }));
}

// One dot for each thing to count, for goals with a small number.
export const dots = (now, total) => h('div', { class: 'dots', role: 'img', 'aria-label': `${num(now)} of ${total}` },
  Array.from({ length: total }, (_, i) => h('span', { class: i < Math.floor(now) ? 'on' : '' })));

// A square for every day, a column for every week, and Monday on top. The darkest is the person's own busiest kind of day, so
// it reads the same for someone who logs twice a week and someone who logs ten things a day. Pressing a day shows it.
export function heatmap(ix, goals, year, onday) {
  const acts = core.activity(ix, goals, year);
  const days = core.daysOf(year);
  const now = today();
  const most = [...acts.values()].map((l) => l.length).sort((a, b) => a - b);
  const top = Math.max(4, most[Math.floor(most.length * 0.95)] ?? 0);
  const level = (n) => (n ? Math.min(4, Math.ceil((n / top) * 4)) : 0);
  const block = (list) => {
    const lead = (core.weekday(list[0]) + 6) % 7;
    const weeks = Math.ceil((lead + list.length) / 7);
    const firsts = list.map((d, i) => [d, i]).filter(([d]) => d.endsWith('-01'));
    return h('div', { class: 'heat', css: { '--weeks': weeks } },
      h('div', { class: 'names', 'aria-hidden': 'true' }, firsts.map(([d, i]) => h('span', { css: { left: `${Math.floor((lead + i + 6) / 7) / weeks * 100}%` } }, MONTHS[Number(d.slice(5, 7)) - 1]))),
      h('div', { class: 'week', 'aria-hidden': 'true' }, ['Mon', 'Wed', 'Fri'].map((d) => h('span', {}, d))),
      h('div', { class: 'cells' }, Array.from({ length: lead }, () => h('span')),
        list.map((d) => {
          const n = acts.get(d)?.length ?? 0;
          const cls = `l${level(n)}${d > now ? ' later' : ''}${d === now ? ' today' : ''}`;
          return n ? h('button', { type: 'button', class: cls, tabindex: -1, 'data-tip': `${date(d, { weekday: 'short' })}: ${n} ${n === 1 ? 'update' : 'updates'}`, 'aria-label': `${date(d)}, ${n} updates`, onclick: () => onday?.(d, acts.get(d)) })
            : h('span', { class: cls, 'data-tip': d > now ? null : `${date(d, { weekday: 'short' })}: no updates` });
        })));
  };
  // On a phone the year is wider than the screen and slides sideways, starting with today in view.
  const box = h('div', { class: 'heatslide' }, block(days));
  const start = () => { const cell = box.querySelector('.today') ?? (now > days.at(-1) ? box.querySelector('.cells').lastChild : null); if (cell) box.scrollLeft = cell.offsetLeft - box.clientWidth * 0.75; };
  new ResizeObserver((_, seen) => { if (box.clientWidth) { start(); seen.disconnect(); } }).observe(box);
  return h('div', { class: 'heats', role: 'group', 'aria-label': `Days with an update in ${year}: ${acts.size}` }, box,
    h('p', { class: 'legend', 'aria-hidden': 'true' }, 'Less', [0, 1, 2, 3, 4].map((n) => h('i', { class: `l${n}` })), 'More'));
}

// Several lines on one chart, one color each: [{ id, name, color, points }]. The one that is picked stands out.
export function race(list, picked) {
  return h('div', { class: 'line race' }, h('div', { class: 'plot', role: 'img', 'aria-label': list.map((x) => `${x.name} ${pct(x.points.at(-1)?.p ?? 0)}`).join(', ') },
    s('svg', { viewBox: '0 0 1000 1000', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
      s('path', { class: 'grid', d: 'M0 0H1000M0 500H1000M0 1000H1000', ...thin }), s('path', { class: 'even', d: 'M0 1000L1000 0', ...thin }),
      [...list].sort((a, b) => (a.id === picked) - (b.id === picked)).map((x) => x.points.length > 0 && s('path', { class: `one${picked ? (x.id === picked ? ' on' : ' off') : ''}`, css: { stroke: x.color }, d: path([[0, 0], ...x.points.map((p) => [p.x, p.p])]), ...thin }))),
    list.map((x) => { const last = x.points.at(-1); return last && h('span', { class: `end${picked && x.id !== picked ? ' off' : ''}`, css: { left: `${last.x * 100}%`, top: `${(1 - last.p) * 100}%`, background: x.color }, 'data-tip': `${x.name}: ${pct(last.p)}` }); })),
  h('div', { class: 'xaxis', 'aria-hidden': 'true' }, [0, 3, 6, 9].map((m) => h('span', { css: { left: `${m / 12 * 100}%` } }, MONTHS[m]))));
}

// A short row of columns: [{ v, name, tip, now }], where the highest fills the height.
export function columns(list, label) {
  const top = Math.max(...list.map((c) => c.v ?? 0)) || 1;
  return h('div', { class: 'months', role: 'img', 'aria-label': `${label}: ${list.filter((c) => c.v).map((c) => c.tip).join(', ') || 'nothing yet'}` },
    h('div', { class: 'plot' }, list.map((c) => h('span', { class: `col${c.now ? ' now' : ''}`, 'data-tip': c.v == null ? null : c.tip }, h('i', { css: { height: `${c.v == null ? 0 : Math.max(3, (c.v / top) * 100)}%` } })))),
    h('div', { class: 'names', 'aria-hidden': 'true' }, list.map((c) => h('span', {}, c.name))));
}

// A ring for each thing, a category or a goal, on one dial with today as the dotted line. items: [{ id, title, p }].
export const HUES = ['#e0b95c', '#7fb0e6', '#e58d73', '#d794bd', '#7fc49c', '#b3a4e8', '#d3cf73', '#77c7c9'];
// Each main category keeps its own color, by its place in the list, wherever categories are told apart.
export function catColor(id) {
  const cats = core.categories(app.data);
  const c = cats.find((x) => x.id === id);
  const at = cats.filter((x) => !x.parentId).findIndex((x) => x.id === (c?.parentId ?? id));
  return at >= 0 && at < 8 ? `var(--c${at + 1})` : 'var(--h2)';
}
export const hue = (i) => HUES[i] ?? '#c9c9c0';
export function orbit(items, chosen, onpick) {
  const gap = Math.min(27, 215 / Math.max(1, items.length - 1));
  const at = (r, turn) => [360 + r * Math.cos((turn - 0.25) * 2 * Math.PI), 360 + r * Math.sin((turn - 0.25) * 2 * Math.PI)];
  const now = core.expected({ year: app.year }, today());
  const [x1, y1] = at(330 - gap * (items.length - 1) - 14, now);
  const [x2, y2] = at(352, now);
  const rings = items.map(({ id, title, p }, i) => {
    const r = 330 - i * gap;
    const [x, y] = at(r, p);
    const on = id === chosen;
    const w = Math.max(3, gap * (on ? 0.55 : 0.33));
    return { ring: s('g', { class: `ring${on ? ' on' : ''}`, 'data-tip': `${title}: ${pct(p)}`, onclick: () => onpick(id) },
      s('circle', { class: 'track', cx: 360, cy: 360, r }), s('circle', { class: 'touch', cx: 360, cy: 360, r, 'stroke-width': gap }),
      p > 0 && s('circle', { cx: 360, cy: 360, r, fill: 'none', stroke: hue(i), 'stroke-width': w, 'stroke-linecap': 'round', pathLength: 100, 'stroke-dasharray': `${Math.min(99.99, p * 100)} 100`, transform: 'rotate(-90 360 360)' })),
    dot: s('circle', { class: 'planet', cx: x, cy: y, r: w * 0.62 + 3, fill: hue(i) }) };
  });
  const ticks = Array.from({ length: 12 }, (_, i) => { const [a, b] = at(345, i / 12); const [c, d] = at(354, i / 12); return s('line', { x1: a, y1: b, x2: c, y2: d }); });
  return s('svg', { class: 'orbit', viewBox: '0 0 720 720', role: 'img', 'aria-label': `Rings filled as far as each has come: ${items.map((x) => `${x.title} ${pct(x.p)}`).join(', ')}` },
    s('circle', { class: 'disc', cx: 360, cy: 360, r: 345 }), rings.map((r) => r.ring), now > 0 && s('path', { class: 'now', d: `M${x1} ${y1}L${x2} ${y2}` }), rings.map((r) => r.dot), ticks);
}

export const big = (goal, all, value) => (all ? amount(all.now, all.unit) : goal.kind === 'done' ? pct(value) : amount(value, goal.unit));
