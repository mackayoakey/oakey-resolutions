import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../core.js';
import * as sc from '../scripture.js';

const goal = (id, more) => ({ id, title: id, year: 2027, kind: 'total', start: 0, target: 100, unit: 'chapters', startDate: '2027-01-01', due: '2027-12-31', createdAt: 1, updatedAt: 1, ...more });
const entry = (id, goalId, value, more) => ({ id, goalId, date: '2027-02-01', value, createdAt: Number(id), updatedAt: 1, ...more });
const make = (goals, entries = []) => core.index({ ...core.emptyData(), goals, entries }, '2027-03-01');

test('the books have the right number of chapters and verses', () => {
  const count = (w) => [w.books.length, w.books.reduce((n, b) => n + b.verses.length, 0), w.books.flatMap((b) => b.verses).reduce((a, b) => a + b)];
  assert.deepEqual(count(sc.WORKS.nt), [27, 260, 7957]);
  assert.deepEqual(count(sc.WORKS.bom), [15, 239, 6604]);
});

test('a goal of chapters knows its books from its name, its parts and its size', () => {
  const nt = goal('nt', { title: 'Read the New Testament', target: 260 });
  const part = (title, target) => sc.scopeOf(goal('k', { title, target, parentId: 'nt' }), nt);
  assert.deepEqual([part('Gospels', 89), part('Acts', 28), part("Paul's letters", 87), part('Hebrews to Revelation', 56)].map((s) => [s.from, s.to]), [[0, 3], [4, 4], [5, 17], [18, 26]]);
  assert.equal(part('Gospels', 80), null);
  assert.equal(sc.scopeOf(goal('b', { title: 'Read half of the Book of Mormon', target: 120 })).work, 'bom');
  assert.deepEqual(sc.scopeOf(goal('j', { title: 'Read all of John aloud', target: 21 })), { work: 'nt', from: 3, to: 3 });
  assert.equal(sc.scopeOf(goal('x', { title: 'Read 24 chapters', target: 24 })), null);
  assert.equal(sc.scopeOf(goal('p', { title: 'Read the Book of Mormon', unit: 'pages' })), null);
  assert.equal(sc.scopeOf(goal('o', { title: 'Read the Book of Mormon', scripture: 'off' })), null);
});

test('a place counts the chapters before it, and a verse counts part of a chapter', () => {
  const g = goal('b', { title: 'Read the Book of Mormon', target: 239 });
  const at = (book, chapter, more) => ({ book, chapter, verse: 0, all: true, ...more });
  const now = (...list) => core.valueAt(make([g], list.map((x, i) => entry(String(i + 1), 'b', typeof x === 'number' ? x : 0, typeof x === 'number' ? {} : { at: x }))), g);
  // 1 Nephi 22, 2 Nephi 33, Jacob 7, and four books of one chapter come before Mosiah.
  assert.equal(now(at('Mosiah', 5)), 22 + 33 + 7 + 4 + 5);
  assert.equal(now(4, at('1 Nephi', 10)), 10);
  assert.equal(now(at('1 Nephi', 5, { verse: 11 })), 4.5);
  assert.equal(now(4, at('Alma', 2, { all: false })), 6);
  // Going back to an earlier place undoes what was counted by passing it.
  assert.equal(now(at('Alma', 3), at('Jacob', 2)), 57);
  assert.equal(now(at('Moroni', 10)), 239);
});

test('a goal of so many times a year is counted like a total', () => {
  const rate = { count: 4, per: 'year' };
  assert.equal(core.rateTarget(rate, '2027-06-01', '2027-12-31'), 4);
  assert.deepEqual(core.readGoal('Go to the temple 4 times a year'), { type: 'regular', target: 4, unit: 'times', per: 'year' });
  const g = goal('t', { title: 'Visit 4 times a year', unit: 'times', target: 4, rate });
  assert.equal(core.rateOf(g), null);
  assert.equal(core.typeOf(g), 'regular');
  assert.ok(core.weekNeed(make([g]), g, '2027-03-01'));
});

test('going past a goal adds nothing to any calculation', () => {
  const build = (extra) => {
    const goals = [goal('a', { title: 'a', target: 10, unit: 'books', categoryId: 'c' }), goal('b', { target: 10, unit: 'books', categoryId: 'c' }), goal('p', { target: 20, unit: 'miles' }), goal('k1', { parentId: 'p', target: 10, unit: 'miles' }), goal('k2', { parentId: 'p', target: 10, unit: 'miles' }),
      goal('l', { kind: 'list', target: 2, unit: 'books' }), ...[1, 2, 3].map((n) => goal(`i${n}`, { kind: 'done', parentId: 'l', target: null }))];
    const entries = [entry('1', 'a', 10), entry('2', 'k1', 10), entry('3', 'i1', 1), entry('4', 'i2', 1)];
    if (extra) entries.push(entry('5', 'a', 90, { date: '2027-02-10' }), entry('6', 'k1', 40, { date: '2027-02-10' }), entry('7', 'i3', 1, { date: '2027-02-10' }));
    return { ...core.emptyData(), goals, entries };
  };
  const all = (data) => {
    const ix = core.index(data, '2027-03-01');
    const top = ix.goals.filter((g) => !g.parentId);
    const g = (id) => ix.byId.get(id);
    return { progress: top.map((x) => core.progressAt(ix, x)), mean: core.mean(top, (x) => core.progressAt(ix, x)), rollup: core.rollup(ix, g('p')).now, list: core.rollup(ix, g('l')).now, gains: core.gains(ix, top, 2027, '2027-03-01'),
      months: ['a', 'p', 'l'].map((id) => core.byMonth(ix, g(id), 2027, '2027-03-01')), series: core.series(ix, top, 2027, '2027-03-01').at(-1).p, moved: core.movers(ix, top, '2027-03-01').map((x) => x.to),
      states: top.map((x) => core.standing(ix, x, '2027-03-01').state), recap: core.recap(ix, top, '2027-02', '2027-03-01').to, summary: core.summary(data, 2027, ix).rows.map((r) => r.progress) };
  };
  assert.deepEqual(all(build(true)), all(build(false)));
});

test('an update says where the goal stood after it', () => {
  const g = goal('w', { unit: 'words' });
  const ix = make([g], [entry('1', 'w', 40), entry('2', 'w', 5)]);
  assert.equal(core.valueAfter(ix, g, ix.entries('w')[0]), 40);
  assert.equal(core.valueAfter(ix, g, ix.entries('w')[1]), 45);
});
