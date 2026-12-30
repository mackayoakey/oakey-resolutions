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

test('goals to keep in mind have no progress and change no average', () => {
  const d = make([goal({ target: 10 }), goal({ id: 'm', kind: 'mind', target: null, tracked: true }), goal({ id: 'n', kind: 'mind', target: null, tracked: true })], [entry({ value: 5 }), entry({ id: 'x', goalId: 'm', value: 4 })], []);
  const ix = c.index(d);
  assert.equal(c.standing(ix, ix.byId.get('m'), '2027-12-01').state, 'mind');
  assert.equal(c.summary(d, 2027).progress, 0.5);
  assert.equal(c.series(ix, ix.goals, 2027, '2027-12-31').at(-1).p, 0.5);
  // The one that has waited longest comes first, and those never checked in take turns.
  assert.deepEqual(c.mindful(ix, ix.goals, '2027-07-01').map((g) => g.id), ['n', 'm']);
  const three = c.index(make(['a', 'b', 'c', 'e', 'f'].map((id) => goal({ id, kind: 'mind', tracked: true }))));
  const first = new Set(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01'].map((day) => c.mindful(three, three.goals, day)[0].id));
  assert.equal(first.size, 5);
  assert.ok(!c.blocks(d, 2027).some((b) => b.of === 'goal:m'));
});

test('a list counts finished items against its target, and an item can stand for another goal', () => {
  const item = (id, more) => goal({ id, parentId: 'g', kind: 'done', target: null, start: null, ...more });
  const d = make([goal({ kind: 'list', target: 12, unit: 'books' }), item('a'), item('b', { follows: 'nt' }), goal({ id: 'nt', target: 260 })], [entry({ id: 'x', goalId: 'a', value: 1, date: '2027-03-01' }), entry({ id: 'y', goalId: 'nt', value: 259 })]);
  assert.equal(c.rollup(c.index(d), d.goals[0]).now, 1.9);
  d.entries.push(entry({ id: 'z', goalId: 'nt', value: 1, date: '2027-05-01' }));
  const ix = c.index(d);
  assert.equal(c.rollup(ix, d.goals[0]).now, 2);
  assert.equal(c.progressAt(ix, d.goals[0]), 2 / 12);
  assert.equal(c.rollup(ix, d.goals[0], '2027-04-01').now, 1.9);
  assert.deepEqual(c.standing(ix, d.goals[0], '2027-07-02').gap, { by: 4, unit: 'books' });
  // The other goal being deleted leaves an item to check off.
  d.goals[3].deleted = true;
  assert.equal(c.progressAt(c.index(d), d.goals[2]), 0);
});

test('a few whole things are not behind until a whole one is due', () => {
  const g = goal({ target: 4, unit: 'visits' });
  const at = (day) => c.standing(c.index(make([g])), g, day);
  assert.equal(at('2027-03-20').state, 'on-track');
  assert.deepEqual([at('2027-04-05').state, at('2027-04-05').gap.by], ['behind', 1]);
  const hours = goal({ target: 10, unit: 'hours' });
  assert.equal(c.standing(c.index(make([hours])), hours, '2027-02-01').state, 'behind');
});

test('a book with pages counts for as much of the list as was read, and never falls behind by itself', () => {
  const d = make([goal({ kind: 'list', target: 12, unit: 'books' }), goal({ id: 'a', parentId: 'g', kind: 'level', start: 0, target: 300, unit: 'pages' }), goal({ id: 'b', parentId: 'g', kind: 'done', start: null, target: null })],
    [entry({ goalId: 'a', value: 60, date: '2027-01-20' }), entry({ goalId: 'a', value: 150, date: '2027-02-10' }), entry({ goalId: 'b', value: 1, date: '2027-02-12' })]);
  const ix = c.index(d);
  assert.equal(c.rollup(ix, d.goals[0]).now, 1.5);
  assert.deepEqual(c.byMonth(ix, d.goals[0], 2027, '2027-03-05').slice(0, 4), [0.2, 1.3, 0, null]);
  assert.equal(c.standing(ix, d.goals[1], '2027-11-01').state, 'open');
  assert.equal(c.standing(ix, d.goals[0], '2027-11-01').state, 'behind');
});
test('bigger goals count for more, and goals without a size as before', () => {
  const list = [goal({ id: 'a' }), goal({ id: 'b', size: 'xl' }), goal({ id: 'c', size: 's' })];
  const d = make(list, [entry({ goalId: 'b', value: 100 })]);
  assert.equal(c.summary(d, 2027).progress, 3 / 4.5);
  assert.equal(c.mean([], () => 1), 0);
});
test('what a week asks for is an even share of what was left on Monday', () => {
  const need = (g, entries, day) => { const d = make([goal(g)], entries); return c.weekNeed(c.index(d), d.goals[0], day); };
  const year = { target: 260, unit: 'chapters' };
  // Monday 28 June 2027: 187 days left are 26.7 weeks.
  assert.deepEqual(need(year, [entry({ value: 100, date: '2027-06-01' })], '2027-06-30'), { by: 6, unit: 'chapters' });
  assert.deepEqual(need(year, [entry({ value: 100, date: '2027-06-01' }), entry({ value: 4, date: '2027-06-29' })], '2027-06-30'), { by: 2, unit: 'chapters' });
  assert.deepEqual(need(year, [entry({ value: 100, date: '2027-06-01' }), entry({ value: 7, date: '2027-06-28' })], '2027-06-30'), { done: true });
  assert.deepEqual(need({ target: 12, unit: 'books' }, [entry({ value: 6 })], '2027-06-30'), { next: '2027-08-01' });
  assert.equal(need({ target: 12, unit: 'books' }, [], '2027-06-30'), null);
  assert.equal(need(year, [], '2026-12-29'), null);
  assert.equal(need({ kind: 'level', target: 170, start: 185 }, [], '2027-06-30'), null);
  assert.equal(need(year, [entry({ value: 260 })], '2027-06-30'), null);
});
test('a recap says what was finished, what moved and what slipped in that month only', () => {
  const d = make([goal({ id: 'fin', target: 10 }), goal({ id: 'mov', target: 100 }), goal({ id: 'slip', target: 100 }), goal({ id: 'mind', kind: 'mind', target: null })],
    [entry({ goalId: 'fin', value: 10, date: '2027-02-28' }), entry({ goalId: 'mov', value: 40, date: '2027-02-03' }), entry({ goalId: 'slip', value: 9, date: '2027-01-30' }), entry({ goalId: 'mov', value: 5, date: '2027-03-01' }), entry({ goalId: 'mind', value: 3, date: '2027-02-05', note: 'Better' })]);
  const r = c.recap(c.index(d), d.goals, '2027-02', '2027-03-10');
  assert.equal(r.end, '2027-02-28');
  assert.deepEqual([r.updates, r.days], [3, 3]);
  assert.deepEqual([r.finished, r.moved, r.slipped].map((l) => l.map((x) => x.g.id)), [['fin'], ['mov'], ['slip']]);
  assert.equal(r.moved[0].to, 0.4);
  assert.deepEqual(c.journal(c.index(d), d.goals).map((x) => x.entry.note), ['Better']);
  assert.deepEqual([c.monthBefore('2027-01'), c.monthEnd('2027-12'), c.monthEnd('2028-02')], ['2026-12', '2027-12-31', '2028-02-29']);
  assert.deepEqual([c.monthOf(2027, '2026-12-29'), c.monthOf(2027, '2027-05-02'), c.monthOf(2027, '2028-01-01')], ['2027-01', '2027-05', null]);
  d.settings.push({ id: 'focus:2027-02', goals: ['mov'] });
  assert.deepEqual([c.focusOf(d, '2027-02'), c.focusOf(d, '2027-03')], [['mov'], null]);
});
