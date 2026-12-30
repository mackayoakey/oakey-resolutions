import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../core.js';

const goal = (id, more = {}) => ({ id, title: id, year: 2027, parentId: null, categoryId: 'a', kind: 'total', start: 0, target: 100, unit: 'pages', startDate: '2027-01-01', due: '2027-12-31', order: 1, createdAt: 1, updatedAt: 1, ...more });
const entry = (goalId, date, value, id = `${goalId}${date}${value}`) => ({ id, goalId, date, value, createdAt: 1, updatedAt: 1 });
const data = (more) => ({ ...core.emptyData(), categories: [{ id: 'a', name: 'A', order: 1, updatedAt: 1 }], ...more });

test('parts with the same unit add up to their goal', () => {
  const ix = core.index(data({ goals: [goal('top'), goal('p', { parentId: 'top', target: 30 }), goal('q', { parentId: 'top', target: 70 })], entries: [entry('p', '2027-01-05', 30), entry('q', '2027-01-06', 7)] }));
  assert.deepEqual(core.rollup(ix, ix.byId.get('top')), { start: 0, target: 100, now: 37, unit: 'pages' });
  assert.equal(core.progressAt(ix, ix.byId.get('top')), 0.37);
});

test('a goal made of steps is on pace until a whole step is missing', () => {
  const step = (id) => goal(id, { parentId: 'top', kind: 'done', target: null, start: null, unit: '' });
  const ix = core.index(data({ goals: [goal('top', { kind: 'done', target: null }), step('x'), step('y'), step('z')], entries: [entry('x', '2027-02-01', 1)] }));
  assert.equal(core.standing(ix, ix.byId.get('top'), '2027-07-14').state, 'on-track');
  const late = core.standing(ix, ix.byId.get('top'), '2027-11-30');
  assert.equal(late.state, 'behind');
  assert.deepEqual(late.gap, { by: 1, unit: 'steps' });
  assert.equal(core.standing(ix, ix.byId.get('top'), '2027-12-31').state, 'behind');
});

test('the pace says how much is missing in the goal\'s own unit', () => {
  const ix = core.index(data({ goals: [goal('g', { target: 365 })], entries: [entry('g', '2027-01-02', 5)] }));
  const st = core.standing(ix, ix.byId.get('g'), '2027-02-04');
  assert.equal(st.state, 'behind');
  assert.equal(Math.round(st.gap.by), 30);
  assert.equal(st.gap.unit, 'pages');
});

test('months hold what was logged in them, and nothing for months to come', () => {
  const ix = core.index(data({ goals: [goal('g')], entries: [entry('g', '2027-01-02', 5), entry('g', '2027-01-31', 2), entry('g', '2027-03-01', 1)] }));
  assert.deepEqual(core.byMonth(ix, ix.byId.get('g'), 2027, '2027-03-15').slice(0, 5), [7, 0, 1, null, null]);
});

test('the heatmap counts updates of a goal and its parts by day', () => {
  const ix = core.index(data({ goals: [goal('top'), goal('p', { parentId: 'top' })], entries: [entry('p', '2027-01-05', 1), entry('p', '2027-01-05', 2), entry('p', '2026-12-31', 2)] }));
  const days = core.activity(ix, [ix.byId.get('top')], 2027);
  assert.equal(days.size, 1);
  assert.equal(days.get('2027-01-05').length, 2);
});

test('the board waits for enough goals, unless the person already arranged one', () => {
  const d = data({ goals: ['g', 'h', 'i'].map((x) => goal(x)) });
  assert.equal(core.hasBoard(d, 2027), false);
  d.goals.push(goal('part', { parentId: 'g' }));
  assert.equal(core.hasBoard(d, 2027), false);
  d.goals.push(goal('j'));
  assert.equal(core.hasBoard(d, 2027), true);
  assert.equal(core.hasBoard(data({ goals: [goal('g')], blocks: [{ id: 'block:year', of: 'year', order: 0, updatedAt: 1 }] }), 2027), true);
});

const STANDARD = ['focus', 'year', 'standing', 'week', 'categories', 'heat', 'months', 'recent'];

test('the board is about the year, with tiles for one goal only where they were added', () => {
  const d = data({ goals: [goal('g'), goal('h')] });
  assert.deepEqual(core.blocks(d, 2027).map((b) => b.of), STANDARD);
  d.blocks = [{ id: 'block:goal:h', of: 'goal:h', order: -200, updatedAt: 1 }, { id: 'x', of: 'goal:gone', order: 1, updatedAt: 1 }, { id: 'block:heat', of: 'heat', order: null, deleted: true, updatedAt: 1 }];
  assert.deepEqual(core.blocks(d, 2027).map((b) => b.of), ['goal:h', ...STANDARD.filter((x) => x !== 'heat')]);
});

test('an arranged board keeps its order until it is handed back', () => {
  const d = data({ goals: [goal('g')] });
  d.blocks = ['week', 'months', 'year', 'heat', 'standing', 'categories'].map((of, i) => ({ id: `block:${of}`, of, order: i * 10, updatedAt: 1 }));
  assert.deepEqual(core.blocks(d, 2027).map((b) => b.of), ['focus', 'recent', 'week', 'months', 'year', 'heat', 'standing', 'categories']);
  // A tile that was only moved keeps its standard size.
  assert.equal(core.blocks(d, 2027).find((b) => b.of === 'categories').size, 'full');
  d.blocks = d.blocks.map((b) => ({ ...b, auto: true }));
  assert.equal(core.isArranged(d), false);
  assert.deepEqual(core.blocks(d, 2027).map((b) => b.of), STANDARD);
});

test('each month shows how far the goals moved in it, and the last week what was logged each day', () => {
  const d = data({ goals: [goal('g', { target: 100 })], entries: [entry('g', '2027-01-05', 10), entry('g', '2027-03-02', 30), entry('g', '2027-03-04', 5)] });
  const ix = core.index(d);
  const list = core.gains(ix, ix.goals, 2027, '2027-03-05').map((v) => v == null ? null : Math.round(v * 100));
  assert.deepEqual(list, [10, 0, 35, ...Array(9).fill(null)]);
  assert.deepEqual(core.gains(ix, ix.goals, 2027, '2026-12-29'), Array(12).fill(null));
  const week = core.lastWeek(ix, ix.goals, 2027, '2027-03-05');
  assert.deepEqual([week.length, week[0].date, week[6].date, week.map((x) => x.list.length).join('')], [7, '2027-02-27', '2027-03-05', '0001010']);
});

test('parts are read from lines, with or without a number', () => {
  assert.deepEqual(core.readParts('Gospels 89\n\nBook the venue\nCar: $1,200'), [{ title: 'Gospels', target: 89 }, { title: 'Book the venue', target: null }, { title: 'Car', target: 1200 }]);
});

test('ideas are copied by list, numbered through, with their lines kept', () => {
  const text = core.ideasText([['Sooner', [{ text: 'Map\nof runs', kind: 'new' }, { text: 'Slow chart' }]], ['Later', []]], { version: '1', date: 'today' });
  assert.match(text, /## Sooner\n\n1\. Map\n {3}of runs\n2\. Slow chart\n$/);
  assert.doesNotMatch(text, /Later/);
});

test('devices, ideas and settings from two devices are joined, and the newest wins', () => {
  const a = data({ ideas: [{ id: '1', text: 'old', updatedAt: 1 }], devices: [{ id: 'mac', updatedAt: 1 }] });
  const b = data({ ideas: [{ id: '1', text: 'new', updatedAt: 2 }], devices: [{ id: 'phone', updatedAt: 1 }], settings: [{ id: 'lock', updatedAt: 1 }] });
  const both = core.merge(a, b);
  assert.equal(both.ideas[0].text, 'new');
  assert.deepEqual(both.devices.map((d) => d.id).sort(), ['mac', 'phone']);
  assert.equal(both.settings.length, 1);
  // A file saved by an older version has none of these lists.
  const { ideas, devices, settings, visits, ...old } = b;
  assert.deepEqual(core.complete(core.merge(old, a)).devices.map((d) => d.id), ['mac']);
});

test('tiles stretch to leave no holes, and keep their size when there are none', () => {
  const small = ['small', 'wide', 'large', 'tall'];
  const tall = ['tall', 'large'];
  assert.deepEqual(core.fill([small, small, small, small]), ['small', 'small', 'small', 'small']);
  const cells = { small: 1, wide: 2, tall: 2, large: 4 };
  for (const list of [[small, small, small], [tall, small], [tall, tall, small], [tall, small, small, small], [tall, tall, small, small, small, small, small]]) {
    assert.equal(core.fill(list).reduce((n, s) => n + cells[s], 0) % 4, 0, String(list.length));
  }
});
