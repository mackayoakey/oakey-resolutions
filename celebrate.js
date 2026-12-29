// celebrate.js: one calm moment when a goal is finished. The mark from the app icon comes into focus.
import * as core from './core.js';
import { app, put, store, sync, today } from './store.js';
import { whereText } from './goals.js';
import { $, date, h } from './ui.js';

// Each finished goal is celebrated once, on one device. If it is undone, it can be celebrated again.
export function celebrate() {
  if ($('cheer').open || $('dialog').open) return;
  const ix = core.index(app.data);
  const cheers = new Map(app.data.cheers.map((c) => [c.id, c]));
  let changed = false;
  let finished = null;
  for (const g of ix.goals.filter((x) => !x.parentId)) {
    const id = `cheer:${g.id}`;
    const had = cheers.has(id) && !cheers.get(id).deleted;
    const done = core.progressAt(ix, g) >= 1;
    if (had === done || (done && finished)) continue;
    put('cheers', { id, deleted: !done });
    changed = true;
    if (done) finished = g;
  }
  if (!changed) return;
  store();
  sync();
  if (finished) show(ix, finished);
}

function show(ix, goal) {
  const canvas = h('canvas', { width: 440, height: 440, 'aria-hidden': 'true' });
  const left = core.daysBetween(today(), goal.due ?? `${goal.year}-12-31`);
  const box = $('cheer');
  const total = core.measured(ix, ix.goals.filter((g) => g.year === goal.year && !g.parentId));
  const done = total.filter((g) => core.progressAt(ix, g) >= 1).length;
  box.replaceChildren(canvas, h('p', { class: 'muted' }, `Finished ${date(today())}${left > 1 ? `, ${left} days early` : ''}`), h('h2', { id: 'cheertitle' }, goal.title),
    h('p', {}, goal.kind === 'done' && !ix.kids(goal.id).length ? '' : `${whereText(ix, goal)}. `, `${done} of ${total.length} ${goal.year} goals complete.`),
    h('button', { class: 'btn big', onclick: () => box.close() }, 'Back to my goals'));
  box.showModal();
  focusIn(canvas);
}

// Draws a circle on fewer and fewer, then finer and finer squares, until it is sharp.
function focusIn(canvas) {
  const c = canvas.getContext('2d');
  const color = getComputedStyle(document.documentElement).getPropertyValue('--cheer');
  const small = document.createElement('canvas');
  const draw = (cells) => {
    small.width = small.height = cells;
    const s = small.getContext('2d');
    s.fillStyle = color;
    s.arc(cells / 2, cells / 2, cells * 0.42, 0, 2 * Math.PI);
    s.fill();
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, 440, 440);
    c.drawImage(small, 0, 0, 440, 440);
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return draw(440);
  const steps = [3, 4, 5, 7, 9, 12, 16, 24, 40, 80, 440];
  draw(steps[0]);
  steps.slice(1).forEach((n, i) => setTimeout(draw, 260 + i * 150, n));
}
