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

test('subcategories follow their category, count towards it, and stand alone when it is gone', () => {
  const cat = (id, order, parentId = null) => ({ id, name: id, order, parentId, createdAt: 1, updatedAt: 1 });
  const cats = [cat('japanese', 1, 'language'), cat('fitness', 2), cat('language', 3), cat('spanish', 0, 'language')];
  const d = make([goal({ categoryId: 'japanese' }), goal({ id: 'x', categoryId: 'language' }), goal({ id: 'y', categoryId: 'fitness' })], [], cats);
  const ids = (data) => c.categories(data).map((x) => x.id);
  assert.deepEqual(ids(d), ['fitness', 'language', 'spanish', 'japanese']);
  assert.deepEqual(c.categoryFamily(d, 'language'), ['language', 'spanish', 'japanese']);
  assert.deepEqual(c.summary(d, 2027).rows.map((r) => [r.category.name, r.count]), [['fitness', 1], ['language', 2]]);
  cats[2].deleted = true;
  assert.deepEqual(ids(d), ['spanish', 'japanese', 'fitness']);
  assert.equal(c.categories(d)[1].parentId, null);
  // Two devices can each put one category inside the other. Neither may vanish.
  const loop = make([], [], [cat('a', 1, 'b'), cat('b', 2, 'a')]);
  assert.deepEqual(ids(loop), ['a', 'b']);
  // A subcategory of a subcategory stands on its own.
  assert.deepEqual(ids(make([], [], [cat('a', 1), cat('b', 2, 'a'), cat('c', 3, 'b')])), ['a', 'b', 'c']);
});

test('a goal name fills in what kind of goal it is', () => {
  const read = (t) => { const r = c.readGoal(t); return r && [r.type, r.target, r.unit, r.per].filter((x) => x !== undefined).join(' '); };
  for (const [name, want] of Object.entries({
    'Read 24 books': 'total 24 books',
    'Run 500 miles in 2027': 'total 500 miles',
    'Save $6,000': 'total 6000 $',
    'Save up to $5k': 'total 5000 $',
    'Read the New Testament': 'total 260 chapters',
    'Learn 1,500 Japanese words': 'total 1500 Japanese words',
    'Do 100 push ups every day': 'regular 100 push ups day',
    'Read 24 books this year': 'total 24 books',
    'Run a 5k 3 times a week': 'regular 3 times week',
    'Run three times a week': 'regular 3 times week',
    'Work out twice per week': 'regular 2 times week',
    'Pray every day': 'regular 1 times day',
    'Study Japanese 20 minutes a day': 'regular 20 minutes day',
    'Monthly date night': 'regular 1 times month',
    'Get down to 170 lb': 'level 170 lb',
    'Spend less than $200 a month on eating out': 'limit 200 $ month',
    'No more than 10 sodas': 'limit 10 sodas ',
    'Finish the garage': 'done',
    'Run a 5k': null,
    'Run a mile in 6:30': null,
    'Learn piano': null,
    '': null,
  })) assert.equal(read(name), want, name);
});

test('a rate becomes a target for its dates, and counts this week from Monday', () => {
  assert.equal(c.rateTarget({ count: 3, per: 'week' }, '2027-01-01', '2027-12-31'), 156);
  assert.equal(c.rateTarget({ count: 1, per: 'day' }, '2027-01-01', '2027-12-31'), 365);
  assert.equal(c.rateTarget({ count: 200, per: 'month' }, '2027-01-01', '2027-12-31'), 2400);
  const g = goal({ rate: { count: 3, per: 'week' }, target: 156 });
  // 14 July 2027 is a Wednesday.
  const ix = c.index(make([g], ['2027-07-11', '2027-07-12', '2027-07-14'].map((date, i) => entry({ id: `e${i}`, date, value: 1 }))));
  assert.equal(c.thisPeriod(ix, g, '2027-07-14'), 2);
  assert.equal(c.typeOf(g), 'regular');
});

test('a limit moves with the calendar while it is kept, and falls behind when it is not', () => {
  const g = goal({ kind: 'limit', target: 1000, unit: '$' });
  const at = (spent, today) => { const ix = c.index(make([g], spent ? [entry({ date: '2027-01-02', value: spent })] : []), today); return { p: c.progressAt(ix, g), st: c.standing(ix, g, today) }; };
  const half = '2027-07-02';
  assert.equal(at(0, '2026-12-31').st.state, 'upcoming');
  assert.ok(Math.abs(at(300, half).p - 0.5) < 0.01);
  assert.equal(at(300, half).st.state, 'on-track');
  assert.equal(at(300, half).st.ahead, true);
  assert.equal(at(800, half).st.state, 'behind');
  assert.ok(at(800, half).p < 0.35);
  assert.equal(at(1000, '2027-12-31').st.state, 'done');
  assert.equal(at(1000, '2027-12-31').p, 1);
  assert.equal(at(1200, '2027-12-31').st.over, true);
  assert.ok(at(1200, '2027-12-31').p < 1);
});
