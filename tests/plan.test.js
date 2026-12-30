// Seasons, fresh starts, looking ahead, the weekly review, and the family page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../core.js';

const goal = (id, more) => ({ id, title: id, year: 2027, kind: 'total', start: 0, target: 365, unit: 'pages', startDate: '2027-01-01', due: '2027-12-31', createdAt: 1, updatedAt: 1, ...more });
const entry = (goalId, date, value) => ({ id: `${goalId}${date}${value}`, goalId, date, value, createdAt: 1, updatedAt: 1 });
const season = (id, from, to, ease, categoryId) => ({ id: `season:${id}`, name: id, from, to, ease, categoryId: categoryId ?? null, createdAt: 1, updatedAt: 1 });
const index = (goals, entries = [], settings = [], day = '2027-07-01') => core.index({ ...core.emptyData(), goals, entries, settings, categories: [{ id: 'c', name: 'c', createdAt: 1 }, { id: 'sub', name: 'sub', parentId: 'c', createdAt: 1 }] }, day);
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

test('nothing is expected during a pause, and the other weeks take it on', () => {
  const ix = index([goal('a')], [], [season('Vacation', '2027-07-01', '2027-07-31', 0)]);
  const a = ix.byId.get('a');
  near(core.dueAt(ix, a, '2027-06-30'), core.dueAt(ix, a, '2027-07-31'));
  near(core.dueAt(ix, a, '2027-06-30'), 181 / 334);
  near(core.dueAt(ix, a, '2027-12-31'), 1);
  assert.deepEqual(core.weekNeed(ix, a, '2027-07-14'), { paused: true });
  assert.ok(core.paceLine(ix, [a], 2027).length > 3);
});

test('a busy season asks for less, and only in its own category', () => {
  const ix = index([goal('a', { categoryId: 'sub' }), goal('b')], [], [season('Busy', '2027-01-01', '2027-01-31', 0.5, 'c')]);
  near(core.dueAt(ix, ix.byId.get('a'), '2027-01-31'), 15.5 / 349.5);
  near(core.dueAt(ix, ix.byId.get('b'), '2027-01-31'), 31 / 365);
  assert.equal(core.seasonOn({ ...core.emptyData(), settings: [season('Busy', '2027-01-01', '2027-01-31', 0.5, 'c')], categories: [{ id: 'c' }, { id: 'sub', parentId: 'c' }] }, ix.byId.get('a'), '2027-01-02').name, 'Busy');
});

test('a rate is worked out again around a season, and still adds up to the target', () => {
  const g = goal('gym', { rate: { count: 3, per: 'week' }, target: 156, unit: 'times' });
  const ix = index([g], [], [season('Vacation', '2027-07-05', '2027-07-25', 0)]);
  assert.equal(core.rateNow(ix, g, '2027-07-14'), 0);
  let sum = 0;
  for (let d = '2027-01-01'; d <= '2027-12-31'; d = core.daysLater(d, 7 - ((core.weekday(d) + 6) % 7))) sum += core.rateNow(ix, g, d);
  assert.equal(sum, 156);
  assert.equal(core.rateNow(index([g]), g, '2027-07-14'), 3);
});

test('a fresh start shares out what is left from today, and keeps the history', () => {
  const g = goal('a', { target: 200 });
  const ix = index([g], [entry('a', '2027-02-01', 20)]);
  assert.equal(core.standing(ix, g, '2027-07-01').state, 'behind');
  const [next] = core.freshStart(ix, g, '2027-07-01');
  const after = index([next], [entry('a', '2027-02-01', 20)]);
  assert.equal(core.standing(after, next, '2027-07-01').state, 'on-track');
  near(core.dueAt(after, next, '2027-07-01'), 0.1);
  near(core.dueAt(after, next, '2027-12-31'), 1);
  near(core.dueAt(after, next, '2027-06-30'), 181 / 365);
  // The first pace is still there for the days before it.
  assert.equal(next.target, 200);
  const gym = goal('gym', { rate: { count: 3, per: 'week' }, target: 156 });
  const [redone] = core.freshStart(index([gym]), gym, '2027-07-04');
  const ix2 = index([redone]);
  assert.ok([6, 7].includes(core.rateNow(ix2, redone, '2027-08-04')));
});

test('a fresh start with a smaller goal changes its number and its name', () => {
  const ix = index([goal('a', { title: 'Read 12 books', target: 12, unit: 'books' }), goal('gym', { title: 'Exercise 4 times a week', rate: { count: 4, per: 'week' }, target: 208, unit: 'times' })], [entry('a', '2027-02-01', 2)]);
  const less = core.smaller(ix, ix.byId.get('a'), '2027-07-01');
  assert.ok(less >= 3 && less < 12);
  assert.equal(core.freshGoal(ix, ix.byId.get('a'), '2027-07-01', 5).title, 'Read 5 books');
  const gym = core.freshGoal(ix, ix.byId.get('gym'), '2027-07-01', 52);
  assert.deepEqual([gym.title, gym.rate.count, gym.target], ['Exercise 2 times a week', 2, 52]);
  assert.equal(core.retitle('Save $6,000 in 2027', 6000, 4500), 'Save $4500 in 2027'.replace('4500', '4,500'));
  assert.equal(core.retitle('Run 500 miles, 5 at a time', 5, 3), 'Run 500 miles, 3 at a time');
});

test('a goal that is past its day gets the rest of the year', () => {
  const g = goal('a', { due: '2027-06-01', target: 100 });
  const ix = index([g], [entry('a', '2027-05-01', 10)]);
  const [next] = core.freshStart(ix, g, '2027-07-01');
  assert.equal(next.due, '2027-12-31');
  assert.equal(core.standing(index([next], [entry('a', '2027-05-01', 10)]), next, '2027-07-01').state, 'on-track');
  const once = goal('b', { kind: 'done', target: null, due: '2027-06-01' });
  assert.equal(core.freshStart(index([once]), once, '2027-07-01')[0].due, '2027-12-31');
});

test('a goal with sub-goals starts over with them', () => {
  const list = [goal('p', { target: 100 }), goal('x', { parentId: 'p', target: 60 }), goal('y', { parentId: 'p', target: 40 })];
  const logs = [entry('x', '2027-02-01', 6)];
  const ix = index(list, logs);
  const next = core.freshStart(ix, ix.byId.get('p'), '2027-07-01');
  assert.deepEqual(next.map((g) => g.id).sort(), ['p', 'x', 'y']);
  const after = index(next, logs);
  for (const id of ['p', 'x', 'y']) assert.equal(core.standing(after, after.byId.get(id), '2027-07-01').state, 'on-track', id);
});

test('what it would take, and when that is done', () => {
  const g = goal('a', { target: 104, unit: 'chapters' });
  const ix = index([g], [entry('a', '2027-02-01', 26)]);
  const look = core.outlook(ix, g, '2027-07-01');
  near(look.need, 78 / (183 / 7));
  near(look.was, 104 / (365 / 7));
  assert.equal(core.finishDay(ix, g, look, 7), '2027-09-17');
  assert.equal(core.finishDay(ix, g, look, 0), null);
  assert.equal(core.outlook(ix, goal('m', { kind: 'mind' }), '2027-07-01'), null);
  const paused = index([g], [entry('a', '2027-02-01', 26)], [season('Vacation', '2027-08-01', '2027-08-31', 0)]);
  assert.equal(core.finishDay(paused, g, core.outlook(paused, g, '2027-07-01'), 7), '2027-10-18');
  // Getting down to a weight counts the other way.
  const w = goal('w', { kind: 'level', start: 200, target: 180, unit: 'lb' });
  const wx = index([w], [entry('w', '2027-06-01', 190)]);
  assert.ok(core.outlook(wx, w, '2027-07-01').left === -10 && core.finishDay(wx, w, core.outlook(wx, w, '2027-07-01'), 1));
});

test('the goal that asks for the most comes first, and one set aside leaves the lists', () => {
  const ix = index([goal('a'), goal('b', { size: 's' }), goal('c', { aside: '2027-05-01' })], [entry('a', '2027-02-01', 100)]);
  assert.deepEqual(core.overload(ix, ix.goals, '2027-07-01').map((x) => x.g.id), ['b', 'a']);
  assert.deepEqual([ix.goals.length, ix.aside.length, Boolean(ix.byId.get('c'))], [2, 1, true]);
});

test('the week a review is for, and what happened in the one before', () => {
  assert.equal(core.reviewWeek('2027-01-10'), '2027-01-11');
  assert.equal(core.reviewWeek('2027-01-11'), '2027-01-11');
  assert.equal(core.reviewWeek('2027-01-16'), '2027-01-11');
  const ix = index([goal('a'), goal('b')], [entry('a', '2027-01-05', 5), entry('b', '2027-01-06', 9), entry('b', '2027-01-12', 9)]);
  const r = core.between(ix, ix.goals, '2027-01-04', '2027-01-10');
  assert.deepEqual([r.updates, r.days, r.moved.map((x) => x.g.id)], [2, 2, ['b', 'a']]);
});

test('a family link carries its goals and nothing else, and a broken one opens nothing', () => {
  const data = { title: 'Our goals', date: '2027-07-01', goals: [{ title: 'Leer 12 libros ñ', p: 0.51234, where: '6 of 12', color: 2 }] };
  const text = core.packShare(data);
  assert.match(text, /^[\w-]+$/);
  assert.deepEqual(core.openShare(text), { ...data, goals: [{ ...data.goals[0], p: 0.512 }] });
  for (const bad of ['', 'abc', '%%%', btoa('{}')]) assert.equal(core.openShare(bad), null);
});

test('a goal that is not tracked leaves every list, but not the data', () => {
  const list = [goal('a'), goal('off', { tracked: false }), goal('kid', { parentId: 'off' }), goal('m', { kind: 'mind' }), goal('on', { kind: 'mind', tracked: true }), goal('p', { kind: 'mind' }), goal('q', { parentId: 'p' }), goal('away', { aside: '2027-01-02', tracked: false })];
  const ix = index(list);
  assert.deepEqual(ix.goals.filter((g) => !g.parentId).map((g) => g.id), ['a', 'on', 'p']);
  assert.deepEqual(ix.untracked.map((g) => g.id), ['off', 'm']);
  assert.ok(ix.byId.get('off') && ix.kids('off').length === 1);
  const data = { ...core.emptyData(), goals: list, blocks: [{ id: 'x', of: 'goal:off', order: 1 }, { id: 'y', of: 'goal:a', order: 2 }] };
  assert.deepEqual(core.blocks(data, 2027).filter((b) => b.of.startsWith('goal:')).map((b) => b.of), ['goal:a']);
});
