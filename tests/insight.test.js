import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../core.js';

const goal = (id, more) => ({ id, title: id, year: 2027, kind: 'total', start: 0, target: 100, unit: 'pages', startDate: '2027-01-01', due: '2027-12-31', createdAt: 1, updatedAt: 1, ...more });
const entry = (goalId, date, value) => ({ id: `${goalId}${date}${value}`, goalId, date, value, createdAt: 1, updatedAt: 1 });
const index = (goals, entries = [], day = '2027-07-01') => core.index({ ...core.emptyData(), goals, entries }, day);

test('a typed number replaces the old one, and a sign changes it by that much', () => {
  assert.equal(core.readNumber('12', 5), 12);
  assert.equal(core.readNumber('$1,200.50', 5), 1200.5);
  assert.equal(core.readNumber('+5', 5), 10);
  assert.equal(core.readNumber('−2', 5), 3);
  assert.equal(core.readNumber('0', 5), 0);
  assert.equal(core.readNumber('+0.2', 0.1), 0.3);
  for (const bad of ['', 'abc', '+', '1-2', '1.2.3']) assert.equal(core.readNumber(bad, 5), null, bad);
});

test('an even pace is one straight line', () => {
  const ix = index([goal('a'), goal('b', { kind: 'done', target: null }), goal('c', { startDate: '2027-07-02' })]);
  assert.deepEqual(core.paceLine(ix, ix.goals, 2027), [{ x: 0, p: 0 }, { x: 1, p: 1 }]);
  const [from, to] = core.paceLine(ix, [ix.byId.get('c')], 2027);
  assert.ok(Math.abs(from.x - 0.5) < 0.01 && from.p === 0 && to.x === 1 && to.p === 1);
  assert.ok(Math.abs(core.elapsed(2027, '2027-07-02') - 0.5) < 0.01);
});

test('where goals are heading follows the pace so far', () => {
  const ix = index([goal('fast'), goal('slow'), goal('once', { kind: 'done', target: null }), goal('new', { startDate: '2027-06-28' }), goal('under', { kind: 'limit' }), goal('over', { kind: 'limit' })],
    [entry('fast', '2027-03-01', 60), entry('slow', '2027-03-01', 25), entry('under', '2027-03-01', 40), entry('over', '2027-03-01', 90)]);
  const by = Object.fromEntries(core.heading(ix, ix.goals, '2027-07-01').map((x) => [x.g.id, x.end]));
  assert.deepEqual(Object.keys(by), ['fast', 'slow', 'under', 'over']);
  assert.ok(by.fast > 1 && by.slow > 0.45 && by.slow < 0.55 && by.under === 1 && by.over < 0.6);
  assert.deepEqual(core.heading(ix, ix.goals, '2026-12-30'), []);
});

test('movers and weekdays', () => {
  const ix = index([goal('a'), goal('b')], [entry('a', '2027-06-28', 10), entry('b', '2027-06-29', 30), entry('b', '2027-02-01', 5)]);
  assert.deepEqual(core.movers(ix, ix.goals, '2027-07-01').map((x) => x.g.id), ['b', 'a']);
  // February 1 and June 28 are Mondays, and June 29 a Tuesday.
  assert.deepEqual(core.byWeekday(ix, ix.goals, 2027), [2, 1, 0, 0, 0, 0, 0]);
});

test('charts keep the order the person gave them, and new ones go last', () => {
  assert.deepEqual(core.arrange(['a', 'b', 'c'], undefined), { shown: ['a', 'b', 'c'], hidden: [] });
  assert.deepEqual(core.arrange(['a', 'b', 'c', 'new'], { order: ['c', 'gone', 'a', 'b'], hidden: ['a'] }), { shown: ['c', 'b', 'new'], hidden: ['a'] });
});
