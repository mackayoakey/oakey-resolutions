import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../core.js';

const goal = (x) => ({ id: 'g', year: 2027, parentId: null, kind: 'total', start: 0, target: 100, updatedAt: 1, createdAt: 1, ...x });
const entry = (x) => ({ id: Math.random().toString(), goalId: 'g', date: '2027-01-02', value: 10, createdAt: 1, updatedAt: 1, ...x });
const make = (goals, entries = [], categories = []) => ({ ...c.emptyData(), goals, entries, categories });

test('total goals add up updates', () => {
  const d = make([goal()], [entry(), entry({ value: 15 }), entry({ value: 50, deleted: true })]);
  assert.equal(c.progress(d, d.goals[0]), 0.25);
});
test('level goals use the latest update by date, and can go down', () => {
  const d = make([goal({ kind: 'level', start: 200, target: 180 })], [entry({ value: 190, date: '2027-03-01' }), entry({ value: 199, date: '2027-01-05' })]);
  assert.equal(c.progress(d, d.goals[0]), 0.5);
});
test('progress stays between 0 and 1', () => {
  const d = make([goal()], [entry({ value: 500 })]);
  assert.equal(c.progress(d, d.goals[0]), 1);
  d.entries[0].value = -5;
  assert.equal(c.progress(d, d.goals[0]), 0);
});
test('done goals can be undone', () => {
  const d = make([goal({ kind: 'done' })], [entry({ value: 1, createdAt: 1 }), entry({ value: 0, createdAt: 2 })]);
  assert.equal(c.progress(d, d.goals[0]), 0);
});
test('a goal with parts averages them, at any depth', () => {
  const d = make([goal(), goal({ id: 'a', parentId: 'g' }), goal({ id: 'b', parentId: 'g' }), goal({ id: 'b1', parentId: 'b' })], [entry({ goalId: 'a', value: 100 }), entry({ goalId: 'b1', value: 50 })]);
  assert.equal(c.progress(d, d.goals[0]), 0.75);
});
test('expected time runs from 0 before the start to 1 on the last day', () => {
  assert.equal(c.expected({ year: 2027 }, '2026-12-31'), 0);
  assert.equal(c.expected({ year: 2027 }, '2027-01-01'), 1 / 365);
  assert.equal(c.expected({ year: 2027 }, '2027-12-31'), 1);
  assert.equal(c.expected({ year: 2027, due: '2027-01-10' }, '2027-01-05'), 0.5);
});
test('pace', () => {
  const d = make([goal()], [entry({ value: 50 })]);
  assert.equal(c.pace(d, d.goals[0], '2026-12-29'), 'on-track');
  assert.equal(c.pace(make([goal()]), goal(), '2026-12-29'), 'upcoming');
  assert.equal(c.pace(d, d.goals[0], '2027-06-01'), 'on-track');
  assert.equal(c.pace(d, d.goals[0], '2027-11-01'), 'behind');
});
test('summary counts top-level goals once and keeps goals from deleted categories', () => {
  const cat = { id: 'c1', name: 'A', createdAt: 1, updatedAt: 1 };
  const d = make([goal({ categoryId: 'c1' }), goal({ id: 'k', parentId: 'g', categoryId: 'c1' }), goal({ id: 'x', categoryId: 'gone' })], [entry({ goalId: 'k', value: 100 })], [cat]);
  const s = c.summary(d, 2027);
  assert.deepEqual([s.count, s.done, s.progress], [2, 1, 0.5]);
  assert.deepEqual(s.rows.map((r) => [r.category?.name ?? null, r.count]), [['A', 1], [null, 1]]);
  assert.equal(c.summary(d, 2028).count, 0);
});
test('merge keeps both sides, takes the newest edit, and does not bring back deleted items', () => {
  const a = make([goal({ title: 'old' }), goal({ id: 'mine' })], [entry({ id: 'e', deleted: true, updatedAt: 9 })]);
  const b = make([goal({ title: 'new', updatedAt: 5 }), goal({ id: 'theirs' })], [entry({ id: 'e' })]);
  for (const m of [c.merge(a, b), c.merge(b, a)]) {
    assert.deepEqual(m.goals.map((g) => g.id).sort(), ['g', 'mine', 'theirs']);
    assert.equal(m.goals.find((g) => g.id === 'g').title, 'new');
    assert.equal(c.alive(m.entries).length, 0);
  }
  assert.equal(c.fingerprint(c.merge(a, b)), c.fingerprint(c.merge(b, a)));
  assert.equal(c.merge(a, null), a);
});
