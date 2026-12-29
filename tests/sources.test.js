import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../core.js';
import * as s from '../sources.js';

const pb = {
  activities: [
    { id: 'run', name: '5K', unit: 'min', direction: 'lower', startBest: { value: 28, date: '2020-01-01' }, target: 26, goalYear: 2027, attempts: [{ date: '2027-02-01', result: 30 }, { date: '2027-03-01', result: 27 }, { date: '2027-04-01', result: 29 }] },
    { id: 'old', name: 'Gone', archived: true, attempts: [{ date: '2027-02-01', result: 1 }] },
  ],
  exercises: [
    { id: 'b', name: 'Bench', unit: 'lb', sessions: [{ date: '2027-02-01', sets: [{ reps: 5, weight: 100 }, { reps: 3, weight: 120 }] }] },
    { id: 'p', name: 'Assisted Pull-Ups', unit: 'lb', assisted: false, sessions: [{ date: '2027-02-02', sets: [{ reps: 5, weight: 60 }, { reps: 3, weight: 50 }] }] },
    { id: 'u', name: 'Push Ups', sessions: [{ date: '2027-02-02', sets: [{ reps: 20, weight: 0 }, { reps: 25, weight: 0 }] }] },
  ],
  exerciseDays: ['2027-01-05'], dayGoals: { 2027: 120 },
  weight: { unit: 'lb', entries: [{ date: '2026-12-07', value: 150 }, { date: '2027-02-01', value: 145 }], goal: { target: 140, startValue: 151 } },
};
const runs = [{ date: '2027-01-06', distance: 1609.344, sport: 'run' }, { date: '2027-01-06', distance: 3218.688 }, { date: '2027-01-07', distance: 16093.44, sport: 'ride' }];
const ltm = {
  languages: [
    { id: 'japanese', name: 'Japanese', projects: ['Japanese'], visible: true, words: { log: [['2027-02-01', 50], ['2026-11-02', 10]] } },
    { id: 'english', name: 'English', kind: 'native', projects: ['English'] },
  ],
  pre: [{ hours: { japanese: 10 } }], imported: [[1, 0, 9999, 'Japanese', 'Vocab', ''], [2, 3600, 1800, 'Japanese', 'Vocab', '']], hiddenSessions: ['3|0'],
  toggl: { excluded: ['Freelance'], tz: { JST: 15 } },
  projects: [{ id: 'ja', name: 'Japanese plan', lang: 'japanese', start: '2027-01-03', end: '2029-11-01', log: [['2027-01-10', { pct: 0.25 }]], goals: [{ id: 'h', name: 'Hours', source: 'hours', from: 'lifetime', target: 900 }, { id: 's', name: 'Since', source: 'hours', from: 'start', target: 20 }, { id: 'pct', name: 'Book', unit: 'percent', source: 'manual', target: 1 }] }],
};
// Day 0 is 2027-01-01.
const history = s.readHistory('<script>const DATA = {"epoch":"2027-01-01","langs":["Japanese","Freelance"],"tags":["","JST"],"rows":[[0,72000,3600,0,0,1],[1,0,3600,0,0,0],[1,5,3600,1,0,0],[3,0,3600,0,0,0]]};</script>');
const find = (list, id) => list.find((m) => m.id === id);
const goal = (x) => ({ id: 'g', year: 2027, parentId: null, kind: 'total', start: 0, target: 100, updatedAt: 1, createdAt: 1, ...x });
const link = (metrics, g, entries = []) => {
  const d = { ...c.emptyData(), goals: [g], entries };
  d.entries.push(...s.feedChanges(d, metrics, 5));
  return d;
};

test('fitness: a day counts once, from sessions, bests, runs and hand-marked days', () => {
  const m = find(s.fitnessMetrics(pb, runs), 'fitness:days');
  assert.deepEqual(m.points.map(([d]) => d), ['2027-01-05', '2027-01-06', '2027-01-07', '2027-02-01', '2027-02-02', '2027-03-01', '2027-04-01']);
  assert.equal(s.suggest(m, 2027).target, 120);
  assert.equal(s.suggest(m, 2028).target, null);
});
test('fitness: miles by sport, archived bests left out, top sets', () => {
  const list = s.fitnessMetrics(pb, runs);
  assert.deepEqual(find(list, 'fitness:run-miles').points, [['2027-01-06', 3]]);
  assert.deepEqual(find(list, 'fitness:ride-miles').points, [['2027-01-07', 10]]);
  assert.equal(find(list, 'fitness:best:old'), undefined);
  assert.deepEqual(['b', 'p', 'u'].map((i) => find(list, `fitness:exercise:${i}`).points[0][1]), [120, 50, 25]);
});
test('best: only improvements inside the dates count, and lower can be better', () => {
  const m = find(s.fitnessMetrics(pb), 'fitness:best:run');
  assert.deepEqual(s.pointsFor(m, goal({})), [['2027-02-01', 30], ['2027-03-01', 27]]);
  const d = link([m], goal({ kind: 'level', source: m.id, start: 28, target: 26 }));
  assert.equal(c.progress(d, d.goals[0]), 0.5);
  assert.equal(s.suggest({ ...m, start: undefined }, 2027).start, null, 'an unknown start is not taken as 0');
});
test('level: the last value before the goal is the baseline', () => {
  const m = find(s.fitnessMetrics(pb), 'fitness:weight');
  assert.deepEqual(s.pointsFor(m, goal({})), [['2026-12-07', 150], ['2027-02-01', 145]]);
  assert.equal(s.suggest(m, 2027, '2026-12-29').start, 150);
});
test('language: hours follow the rules LTM uses', () => {
  const list = s.ltmMetrics(ltm, history);
  // 20:00 plus 15 h is the next day; the synced copy of a built-in session, the hidden one and the excluded project are left out.
  assert.deepEqual(find(list, 'ltm:hours:japanese').points, [['2027-01-02', 2], ['2027-01-03', 0.5]]);
  assert.deepEqual(find(list, 'ltm:hours').points, [['2027-01-02', 2], ['2027-01-03', 0.5]]);
  assert.deepEqual(find(list, 'ltm:project:ja:h').points.at(-1), ['2027-01-03', 12.5]);
  assert.deepEqual(find(list, 'ltm:project:ja:s').points, [['2027-01-03', 0.5]]);
  assert.deepEqual(find(list, 'ltm:project:ja:pct').points, [['2027-01-10', 25]]);
  assert.deepEqual(find(list, 'ltm:words:japanese').points.map((p) => p[1]), [10, 50]);
  assert.equal(find(list, 'ltm:words:english'), undefined);
  assert.equal(s.suggest(find(list, 'ltm:project:ja:h'), 2027).target, null);
  assert.equal(s.suggest(find(list, 'ltm:project:ja:pct'), 2029).target, 100);
});
test('language: new Toggl sessions count once, before LTM has saved them', () => {
  const row = (date, time, project = 'Japanese', tags = []) => ({ date, time, project, seconds: 3600, tags });
  const feed = { rows: [row('2027-01-02', '00:00:00'), row('2027-01-03', '01:00:00'), row('2027-01-08', '20:00:00', 'Japanese', ['jst']), row('2027-01-08', '01:00:00', 'Freelance'), row('2027-01-04', '00:00:00')] };
  // The first two are already known, the fourth is excluded, and the last is hidden.
  assert.deepEqual(find(s.ltmMetrics(ltm, history, feed), 'ltm:hours:japanese').points, [['2027-01-02', 2], ['2027-01-03', 0.5], ['2027-01-09', 1]]);
  const shifted = { rows: [3, 4, 5, 6, 7].map((h) => row('2027-01-02', `0${h}:00:00`)) };
  assert.deepEqual(s.togglSessions(ltm, history, shifted), [], 'times that do not line up are not added');
});
test('language: without the history, hours are left out rather than shown as zero', () => {
  const list = s.ltmMetrics(ltm, null);
  assert.equal(list.some((m) => m.group === 'Language: hours' || m.unit === 'hours'), false);
  assert.ok(find(list, 'ltm:words:japanese'));
  assert.throws(() => s.readHistory('<p>changed</p>'));
});
test('feeds: settle after one pass, follow corrections, and keep typed updates apart', () => {
  const m = find(s.fitnessMetrics(pb, runs), 'fitness:days');
  const typed = { id: 't', goalId: 'g', date: '2027-01-02', value: 50, createdAt: 1, updatedAt: 1 };
  const d = link([m], goal({ source: m.id }), [typed]);
  assert.equal(c.currentValue(d, d.goals[0]), 7);
  assert.equal(s.feedChanges(d, [m], 6).length, 0);
  const fewer = { ...m, points: m.points.slice(1) };
  const removed = s.feedChanges(d, [fewer], 6);
  assert.deepEqual(removed.map((e) => [e.date, e.deleted]), [['2027-01-05', true]]);
  assert.equal(s.feedChanges(d, [], 6).length, 0, 'a missing metric changes nothing');
  assert.equal(c.currentValue({ ...d, goals: [goal({})] }, goal({})), 50, 'unlinking brings typed updates back');
});
test('fitness: a best is beaten once a year, against everything before that year', () => {
  assert.deepEqual(find(s.fitnessMetrics(pb), 'fitness:beaten').points, [['2027-03-01', 1]]);
  const more = { ...pb, activities: [{ id: 'x', name: '10K Run', direction: 'lower', attempts: [{ date: '2027-05-01', result: 60 }, { date: '2028-05-01', result: 55 }, { date: '2028-06-01', result: 50 }] }] };
  assert.deepEqual(find(s.fitnessMetrics(more), 'fitness:beaten').points, [['2028-05-01', 1]]);
});
test('fitness: a 10K counts from Strava or a Best, and finishes a goal once', () => {
  const far = [{ date: '2027-06-01', distance: 9950, sport: 'run' }, { date: '2027-05-01', distance: 30000, sport: 'ride' }, { date: '2027-08-01', distance: 21100, sport: 'run' }];
  const list = s.fitnessMetrics({ ...pb, activities: [{ id: 'x', name: '10K Run', direction: 'lower', attempts: [{ date: '2027-07-01', result: 60 }] }] }, far);
  assert.deepEqual(find(list, 'fitness:ran-10k').points.map(([d]) => d), ['2027-06-01', '2027-07-01', '2027-08-01']);
  assert.deepEqual(find(list, 'fitness:ran-half').points.map(([d]) => d), ['2027-08-01']);
  const m = find(list, 'fitness:ran-10k');
  assert.equal(s.kindOf(m), 'done');
  const d = link([m], goal({ kind: 'done', source: m.id }));
  assert.equal(c.progress(d, d.goals[0]), 1);
  assert.equal(d.entries.length, 1);
});
test('ltm: hours by activity, with its own spellings', () => {
  const state = { ...ltm, hiddenSessions: [], imported: [[4, 0, 3600, 'Japanese', 'Conversation', '']], toggl: { ...ltm.toggl, categories: ['Conversation', 'Vocab'], aliases: { chatting: 'Conversation' } } };
  const old = { ...history, cats: ['Vocab', 'Conversation'] };
  const list = s.ltmMetrics(state, old, { rows: [{ date: '2027-01-08', time: '10:00:00', seconds: 1800, project: 'Japanese', description: 'chatting', tags: [] }] });
  assert.deepEqual(find(list, 'ltm:hours:japanese:conversation').points, [['2027-01-05', 1], ['2027-01-08', 0.5]]);
  const sum = (id) => find(list, id).points.reduce((n, [, v]) => n + v, 0);
  assert.equal(sum('ltm:hours'), sum('ltm:hours:japanese'));
});
test('a level can start from wherever the other app stands on the first day', () => {
  const m = find(s.fitnessMetrics(pb), 'fitness:weight');
  const g = goal({ kind: 'level', source: m.id, target: 140, start: 0, autoStart: true, startDate: '2027-01-01' });
  assert.equal(s.feedStarts({ goals: [g] }, [m])[0].start, 150);
  assert.deepEqual(s.feedStarts({ goals: [{ ...g, start: 150 }] }, [m]), []);
  assert.deepEqual(s.feedStarts({ goals: [g] }, []), []);
});

test('lexium: words stand at a level, reading adds up, and all languages are joined', () => {
  const stats = { format: 'lexium-stats-v1', languages: [
    { code: 'es', name: 'Spanish', words: [['2026-12-20', 900, 50, 3], ['2027-01-04', 910, 45, 0], ['2027-01-08', 905, 60, 0]], read: [['2027-01-04', 2, 350]], finished: [['2027-01-06', 1]] },
    { code: 'ru', name: 'Russian', words: [['2027-01-04', 7, 1, 0]], read: [['2027-01-04', 1, 100], ['2027-01-05', 1, 90]], finished: [] }] };
  const m = s.lexiumMetrics(stats);
  assert.deepEqual(find(m, 'lexium:known').points, [['2026-12-20', 900], ['2027-01-04', 917], ['2027-01-08', 912]]);
  assert.deepEqual(find(m, 'lexium:met:es').points.at(-1), ['2027-01-08', 965]);
  assert.deepEqual(find(m, 'lexium:read').points, [['2027-01-04', 450], ['2027-01-05', 90]]);
  assert.deepEqual(find(m, 'lexium:days').points, [['2027-01-04', 1], ['2027-01-05', 1]]);
  const learned = link(m, goal({ source: 'lexium:new:es' }));
  assert.equal(c.progress(learned, learned.goals[0]), 0.05);
  const known = link(m, goal({ kind: 'level', source: 'lexium:known:es', target: 2000 }));
  assert.equal(c.currentValue(known, known.goals[0]), 905);
  assert.equal(new Set(m.map((x) => x.id)).size, m.length);
  assert.throws(() => s.lexiumMetrics({ languages: [] }));
});
