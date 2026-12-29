// sources.js: turns the data of the other apps into progress for goals. No screen code and no network.
//
// A "metric" is one thing another app tracks: { id, app, group, label, unit, mode, lower, target, start, points }.
// points are [date, value], oldest first. The mode says how they become a goal's progress:
//   add:   every value adds to the total (exercise days, hours, miles)
//   level: each value is where things stand (weight, words known). The last one before the goal starts is its baseline.
//   best:  only the best result inside the goal's own dates counts
//   once:  the first one finishes the goal (running a 10K)
// A linked goal keeps copies of these points as ordinary entries marked `feed`, so its history is saved with the
// goals, works offline, and survives changes in the other app.

import { toISO } from './core.js';

export const APPS = {
  fitness: { name: 'Personal Bests', repo: 'personal-bests-tracker' },
  ltm: { name: 'Oakey LTM', repo: 'ltm-data' },
  lexium: { name: 'Lexium', repo: 'lexium-backups' },
};

const METERS_PER_MILE = 1609.344;
const round = (n) => Math.round(n * 10000) / 10000;
const list = (x) => (Array.isArray(x) ? x : []);
const isDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s ?? '');
const byDate = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

// Adds up the values that share a date.
function daily(pairs) {
  const days = new Map();
  for (const [date, value] of pairs) if (isDate(date) && Number.isFinite(value)) days.set(date, (days.get(date) ?? 0) + value);
  return [...days].map(([d, v]) => [d, round(v)]).sort(byDate);
}
// Keeps each value as it is, in date order.
const dated = (pairs) => pairs.filter(([d, v]) => isDate(d) && Number.isFinite(v)).map(([d, v]) => [d, round(v)]).sort(byDate);

// ---------- Personal Bests ----------

export function fitnessMetrics(pb, runs = []) {
  if (!Array.isArray(pb?.activities)) throw new Error('The Personal Bests file is not in the form Resolutions expects.');
  const out = [];
  const add = (group, id, label, unit, mode, points, more = {}) => out.push({ app: 'fitness', id: `fitness:${id}`, group, label, unit, mode, points, ...more });
  const sessions = list(pb.exercises).flatMap((e) => list(e.sessions));

  // The same rule as the app's own Stats page: a day with a Best, a session, a run or ride, or marked by hand.
  const days = new Set([...pb.activities.flatMap((a) => list(a.attempts)).map((t) => t.date), ...sessions.map((s) => s.date), ...list(pb.exerciseDays), ...runs.map((r) => r.date)]);
  add('Fitness: activity', 'days', 'Exercise days', 'days', 'add', daily([...days].map((d) => [d, 1])), { targets: pb.dayGoals ?? {} });
  add('Fitness: activity', 'sessions', 'Exercise sessions', 'sessions', 'add', daily(sessions.map((s) => [s.date, 1])));
  const miles = (sport) => daily(runs.filter((r) => (r.sport === 'ride' ? 'ride' : 'run') === sport).map((r) => [r.date, r.distance / METERS_PER_MILE]));
  add('Fitness: activity', 'run-miles', 'Miles run (Strava)', 'miles', 'add', miles('run'));
  add('Fitness: activity', 'ride-miles', 'Miles ridden (Strava)', 'miles', 'add', miles('ride'));

  // A best is beaten when a result is better than everything before its year began. Each counts once a year.
  const beaten = [];
  for (const a of pb.activities) {
    const better = (x, y) => (a.direction === 'lower' ? x < y : x > y);
    const tries = dated(list(a.attempts).map((t) => [t.date, t.result]));
    for (const year of new Set(tries.map(([d]) => d.slice(0, 4)))) {
      const before = [a.startBest?.value, ...tries.filter(([d]) => d.slice(0, 4) < year).map(([, v]) => v)].filter(Number.isFinite);
      if (!before.length) continue;
      const old = before.reduce((x, y) => (better(y, x) ? y : x));
      const first = tries.find(([d, v]) => d.startsWith(year) && better(v, old));
      if (first) beaten.push([first[0], 1]);
    }
  }
  add('Fitness: activity', 'beaten', 'Personal bests beaten', 'bests', 'add', daily(beaten));
  // From Strava, or logged as a Best. Watches measure a little short, so 1% is let go.
  const ran = (id, label, meters, name) => add('Fitness: activity', id, label, '', 'once', [...new Set([...runs.filter((r) => r.sport !== 'ride' && r.distance >= meters * 0.99).map((r) => r.date),
    ...pb.activities.filter((a) => name.test(a.name)).flatMap((a) => list(a.attempts)).map((t) => t.date)])].filter(isDate).sort().map((d) => [d, 1]));
  ran('ran-10k', 'Ran a 10K', 10000, /\b10 ?k\b/i);
  ran('ran-half', 'Ran a half marathon', 21097, /\bhalf[ -]?marathon\b/i);

  const w = pb.weight ?? {};
  add('Fitness: activity', 'weight', 'Body weight', w.unit ?? 'lb', 'level', dated(list(w.entries).map((e) => [e.date, e.value])), { target: w.goal?.target, start: w.goal?.startValue });

  for (const a of pb.activities.filter((x) => !x.archived)) {
    const points = dated(list(a.attempts).map((t) => [t.date, t.result]));
    add('Fitness: personal bests', `best:${a.id}`, a.name, a.unit ?? '', 'best', points, {
      lower: a.direction === 'lower', start: points.at(-1)?.[1] ?? a.startBest?.value,
      targets: a.target == null ? {} : { [a.goalYear ?? 'any']: a.target },
    });
  }
  for (const e of list(pb.exercises).filter((x) => !x.archived)) {
    const sets = list(e.sessions).flatMap((s) => list(s.sets).map((x) => ({ ...x, date: s.date })));
    const weighted = sets.some((s) => s.weight > 0);
    // For assisted pull-ups and the like, less weight is better.
    const lower = weighted && Boolean(e.assisted || /\bassisted\b/i.test(e.name));
    const pick = lower ? Math.min : Math.max;
    const tops = new Map();
    for (const s of sets) {
      const v = weighted ? s.weight : s.reps;
      tops.set(s.date, tops.has(s.date) ? pick(tops.get(s.date), v) : v);
    }
    const points = dated([...tops]);
    add('Fitness: exercises', `exercise:${e.id}`, `${e.name} (${!weighted ? 'most reps' : lower ? 'least help' : 'top weight'})`, weighted ? e.unit ?? 'lb' : 'reps', 'best', points, { lower, start: points.at(-1)?.[1] });
  }
  return out;
}

// ---------- Oakey LTM ----------

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// The Toggl history up to the app's last release is built into its page, on one line: const DATA = {…};
export function readHistory(html) {
  const found = /const DATA\s*=\s*(\{.*\});?\s*(?:<\/script>|$)/m.exec(html);
  const d = found && JSON.parse(found[1]);
  if (!d || !isDate(d.epoch) || !['rows', 'langs', 'tags'].every((k) => Array.isArray(d[k]))) throw new Error('The language hours in Oakey LTM could not be read.');
  return d;
}

// Sessions from ltm/toggl.json, which an hourly job in ltm-data fills, in the form LTM saves them. Reading them here
// means new time counts before LTM is next opened. These are LTM's own rules (its feedPrepare and prepareImport).
export function togglSessions(state, history, feed) {
  if (!Array.isArray(feed?.rows) || (state.prefs?.sync?.mode ?? 'auto') !== 'auto') return [];
  const zones = state.toggl?.tz ?? {};
  const excluded = list(state.toggl?.excluded);
  const epoch = Date.parse(`${history.epoch}T00:00:00Z`);
  const rows = feed.rows.map((r) => {
    const [h, m, s] = String(r.time).split(':').map(Number);
    const tag = list(r.tags).map((t) => String(t).trim().toUpperCase()).find((t) => zones[t] != null) ?? '';
    return [(Date.parse(`${r.date}T00:00:00Z`) - epoch) / 86400000, h * 3600 + m * 60 + (s || 0), Number(r.seconds), String(r.project ?? '').trim(), r.description ?? '', tag];
  }).filter(([day, start, seconds, project]) => Number.isFinite(day) && Number.isFinite(start) && seconds > 0 && project && !excluded.includes(project));
  // Where the job overlaps the built-in history the start times must line up. If not, time would be counted twice.
  const built = new Set(history.rows.map((r) => `${r[0]}|${r[1]}`));
  const end = history.rows.reduce((max, r) => Math.max(max, r[0]), 0);
  const overlap = rows.filter((r) => r[0] < end);
  if (overlap.length >= 5 && overlap.filter((r) => built.has(`${r[0]}|${r[1]}`)).length < overlap.length / 2) return [];
  return rows;
}

// LTM's own rule for which activity a Toggl description means (its normCat).
function activityOf(state, text) {
  const k = String(text ?? '').trim().toLowerCase();
  const all = list(state.toggl?.categories);
  return all.find((c) => c.toLowerCase() === k) ?? state.toggl?.aliases?.[k] ?? (k ? all.find((c) => k.startsWith(c.toLowerCase())) : null) ?? '';
}

// Hours by language and day, and by "language:activity" and day, worked out the way LTM does: built-in sessions first, then ones LTM added, then new ones from Toggl,
// without hidden sessions or excluded Toggl projects, and with each session's time zone applied.
function hoursByLanguage(state, history, feed) {
  const project = {};
  for (const l of state.languages) for (const p of list(l.projects)) project[p] = l.id;
  const key = (day, start) => `${day}|${start}`;
  const base = history.rows.map((r) => [r[0], r[1], r[2], history.langs[r[3]], history.tags[r[5]], history.cats?.[r[4]]]);
  const known = new Set(base.map((r) => key(r[0], r[1])));
  const added = [];
  for (const r of [...list(state.imported), ...togglSessions(state, history, feed)]) {
    if (known.has(key(r[0], r[1]))) continue;
    known.add(key(r[0], r[1]));
    added.push([r[0], r[1], r[2], r[3], r[5] || '', r[4]]);
  }
  const hidden = new Set(list(state.hiddenSessions));
  const excluded = new Set(list(state.toggl?.excluded));
  const zone = state.toggl?.tz ?? {};
  const epoch = Date.parse(`${history.epoch}T00:00:00Z`) / 86400000;
  const out = {};
  for (const [day, start, seconds, name, tag, activity] of [...base, ...added]) {
    if (hidden.has(key(day, start)) || excluded.has(name)) continue;
    const local = Math.floor((day * 86400 + start + (zone[tag] || 0) * 3600) / 86400);
    const lang = project[name] ?? slug(name);
    const point = [new Date((epoch + local) * 86400000).toISOString().slice(0, 10), seconds / 3600];
    (out[lang] ??= []).push(point);
    const what = activityOf(state, activity);
    if (what) (out[`${lang}:${slug(what)}`] ??= []).push(point);
  }
  return out;
}

// history is null when LTM's page could not be read. The hours are then left out, and everything else still works.
// feed is ltm/toggl.json, or null when there is none.
export function ltmMetrics(state, history, feed = null) {
  if (!Array.isArray(state?.languages)) throw new Error('The Oakey LTM file is not in the form Resolutions expects.');
  const out = [];
  const add = (group, id, label, unit, mode, points, more = {}) => out.push({ app: 'ltm', id: `ltm:${id}`, group, label, unit, mode, points, ...more });
  const hours = history ? hoursByLanguage(state, history, feed) : null;
  const before = (lang) => list(state.pre).reduce((sum, p) => sum + (Number(p.hours?.[lang]) || 0), 0);
  const running = (points, from) => {
    let sum = from;
    return points.map(([d, v]) => [d, round((sum += v))]);
  };
  const shown = state.languages.filter((l) => l.visible !== false || hours?.[l.id]);

  if (hours) {
    const all = Object.entries(hours).filter(([id]) => !id.includes(':')).flatMap(([, points]) => points);
    add('Language: hours', 'hours', 'All languages', 'hours', 'add', daily(all), { title: 'Language hours' });
    add('Language: hours', 'study-days', 'Days with any study', 'days', 'add', daily([...new Set(all.map(([d]) => d))].map((d) => [d, 1])));
    for (const l of state.languages) add('Language: hours', `hours:${l.id}`, l.name, 'hours', 'add', daily(hours[l.id] ?? []), { title: `${l.name} hours` });
    for (const l of state.languages.filter((x) => x.visible !== false && x.kind !== 'native')) {
      for (const c of list(state.toggl?.categories)) add('Language: hours by activity', `hours:${l.id}:${slug(c)}`, `${l.name}: ${c.toLowerCase()}`, 'hours', 'add', daily(hours[`${l.id}:${slug(c)}`] ?? []), { title: `${l.name} ${c.toLowerCase()}` });
    }
  }
  for (const l of shown.filter((x) => x.kind !== 'native')) add('Language: words known', `words:${l.id}`, `${l.name} words`, 'words', 'level', dated(list(l.words?.log)));

  for (const p of list(state.projects)) {
    for (const g of list(p.goals)) {
      const scale = g.unit === 'percent' ? 100 : 1;
      let points;
      if (g.source === 'hours') {
        if (!hours) continue;
        const mine = daily(hours[p.lang] ?? []);
        const from = g.from === 'start' || !g.from ? p.start : g.from;
        points = g.from === 'lifetime' ? running(mine, before(p.lang)) : running(mine.filter(([d]) => d >= from), 0);
      } else if (g.source === 'words') points = dated(list(state.languages.find((l) => l.id === p.lang)?.words?.log));
      else points = dated(list(p.log).filter(([, v]) => v?.[g.id] != null).map(([d, v]) => [d, v[g.id] * scale]));
      add(`Language: ${p.name}`, `project:${p.id}:${g.id}`, g.name, g.unit === 'percent' ? '%' : g.source === 'hours' ? 'hours' : g.source === 'words' ? 'words' : '', 'level', points, { target: g.target * scale, by: p.end });
    }
  }
  return out;
}

// ---------- Lexium ----------

// stats/lexium.json, saved once a night: for each language, words by day as [date, known, learning, new] where each stands
// at the end of that day, pages by day as [date, pages, words], and books by day as [date, finished].
export function lexiumMetrics(stats) {
  if (stats?.format !== 'lexium-stats-v1' || !Array.isArray(stats.languages)) throw new Error('The Lexium file is not in the form Resolutions expects.');
  const out = [];
  const add = (group, id, label, unit, mode, points, more = {}) => out.push({ app: 'lexium', id: `lexium:${id}`, group, label, unit, mode, points, ...more });
  const langs = stats.languages;
  const col = (rows, n) => list(rows).map((r) => [r[0], r[n]]);
  const all = (key, n) => daily(langs.flatMap((l) => col(l[key], n)));
  // How many words are known over all languages changes by as much as each language does.
  const steps = daily(langs.flatMap((l) => dated(col(l.words, 1)).map(([d, v], i, a) => [d, v - (a[i - 1]?.[1] ?? 0)])));
  let known = 0;
  add('Lexium: all languages', 'known', 'Words known', 'words', 'level', steps.map(([d, v]) => [d, (known += v)]), { title: 'Words known in Lexium' });
  add('Lexium: all languages', 'read', 'Words read', 'words', 'add', all('read', 2));
  add('Lexium: all languages', 'pages', 'Pages read', 'pages', 'add', all('read', 1));
  add('Lexium: all languages', 'books', 'Books finished', 'books', 'add', all('finished', 1));
  add('Lexium: all languages', 'days', 'Days with any reading', 'days', 'add', all('read', 1).map(([d]) => [d, 1]));
  for (const l of langs) {
    const each = (id, label, ...more) => add(`Lexium: ${l.name}`, `${id}:${l.code}`, `${l.name}: ${label}`, ...more, { title: `${l.name} ${label}` });
    const words = dated(col(l.words, 1));
    each('known', 'words known', 'words', 'level', words);
    each('met', 'words known or learning', 'words', 'level', dated(list(l.words).map((r) => [r[0], r[1] + r[2]])));
    each('new', 'words learned', 'words', 'add', words.map(([d, v], i) => [d, v - (words[i - 1]?.[1] ?? 0)]).filter(([, v]) => v));
    each('read', 'words read', 'words', 'add', daily(col(l.read, 2)));
    each('pages', 'pages read', 'pages', 'add', daily(col(l.read, 1)));
    each('books', 'books finished', 'books', 'add', daily(col(l.finished, 1)));
  }
  return out;
}

// ---------- goals ----------

export const kindOf = (metric) => ({ add: 'total', once: 'done' }[metric.mode] ?? 'level');

// What a new linked goal starts out with. Each value can be changed in the form.
export function suggest(metric, year, today = toISO(new Date())) {
  // A target due after this year, such as a three-year project's, would be the wrong goal for the year.
  const later = metric.by && metric.by > `${year}-12-31`;
  const target = later ? null : metric.targets ? metric.targets[year] ?? metric.targets.any : metric.target;
  const start = metric.mode === 'add' ? 0 : metric.points.filter(([d]) => d <= today).at(-1)?.[1] ?? metric.start ?? 0;
  return { title: metric.title ?? metric.label, unit: metric.unit, start: metric.mode === 'best' ? metric.start ?? null : start, target: target ?? null };
}

// The metric's points that count for this goal.
export function pointsFor(metric, goal) {
  const from = goal.startDate ?? `${goal.year}-01-01`;
  const to = goal.due ?? `${goal.year}-12-31`;
  const inside = metric.points.filter(([d]) => d >= from && d <= to);
  if (metric.mode === 'level') {
    const base = metric.points.filter(([d]) => d < from).at(-1);
    return base ? [base, ...inside] : inside;
  }
  if (metric.mode === 'once') return inside.slice(0, 1);
  if (metric.mode === 'best') {
    const out = [];
    for (const p of inside) if (!out.length || (metric.lower ? p[1] < out.at(-1)[1] : p[1] > out.at(-1)[1])) out.push(p);
    return out;
  }
  return inside;
}

// A level that starts from wherever the other app stands on its first day (goal.autoStart). Returns the goals to save.
export function feedStarts(data, metrics) {
  return data.goals.filter((g) => !g.deleted && g.autoStart && g.source).flatMap((g) => {
    const points = metrics.find((m) => m.id === g.source)?.points ?? [];
    const base = (points.filter(([d]) => d <= g.startDate).at(-1) ?? points[0])?.[1];
    return base == null || base === g.start ? [] : [{ ...g, start: base }];
  });
}

// The entries to save so that every linked goal matches its metric. A goal whose metric is missing (the app could not
// be read, or the item was deleted there) keeps what it has.
export function feedChanges(data, metrics, now = Date.now()) {
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const saved = new Map(data.entries.filter((e) => e.feed).map((e) => [e.id, e]));
  const out = [];
  for (const goal of data.goals) {
    const metric = !goal.deleted && goal.source && byId.get(goal.source);
    if (!metric) continue;
    // One entry per date. Same-day values are already joined, except a level logged twice: the later one wins.
    const wanted = new Map(pointsFor(metric, goal).map(([date, value]) => [`feed:${goal.id}:${date}`, { date, value }]));
    for (const [id, { date, value }] of wanted) {
      const old = saved.get(id);
      if (!old || old.deleted || old.value !== value) out.push({ id, goalId: goal.id, feed: true, date, value, note: '', createdAt: old?.createdAt ?? now, updatedAt: now });
    }
    for (const e of saved.values()) if (e.goalId === goal.id && !e.deleted && !wanted.has(e.id)) out.push({ ...e, deleted: true, updatedAt: now });
  }
  return out;
}
