// core.js: the goal logic. No screen code here, so `node --test tests/` can check it.

export const DATA_VERSION = 1;

export const KINDS = {
  total: { label: 'Add up to a number', hint: 'Each update adds to the total, like chapters read or miles run.' },
  level: { label: 'Reach a level', hint: 'Each update is where you are now, like body weight or words known.' },
  done: { label: 'Just get it done', hint: 'One thing to finish.' },
};

export const emptyData = () => ({ version: DATA_VERSION, onboarded: false, categories: [], goals: [], entries: [] });

export const newId = () => globalThis.crypto.randomUUID();

const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayNumber = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
};

const clamp = (n) => Math.min(1, Math.max(0, n));
export const alive = (list) => list.filter((x) => !x.deleted);
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt - b.createdAt;

export const categories = (data) => alive(data.categories).sort(byOrder);
export const goalsOf = (data, year) => alive(data.goals).filter((g) => g.year === year).sort(byOrder);
export const childrenOf = (data, goalId) => alive(data.goals).filter((g) => g.parentId === goalId).sort(byOrder);
// A goal linked to another app (goal.source) counts only the entries copied from it, and other goals only their own.
// So linking a goal, or unlinking it, never mixes the two or loses what was typed in.
export function entriesOf(data, goalId) {
  const linked = Boolean(data.goals.find((g) => g.id === goalId)?.source);
  return alive(data.entries)
    .filter((e) => e.goalId === goalId && Boolean(e.feed) === linked)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
}

// Where a goal stands now, in its own unit.
export function currentValue(data, goal) {
  const list = entriesOf(data, goal.id);
  if (goal.kind === 'total') return (goal.start ?? 0) + list.reduce((sum, e) => sum + e.value, 0);
  if (goal.kind === 'level') return list.length ? list.at(-1).value : goal.start ?? 0;
  return list.length ? list.at(-1).value : 0;
}

// 0 to 1. A goal with sub-goals is the average of its sub-goals; its own updates are not counted.
export function progress(data, goal) {
  const kids = childrenOf(data, goal.id);
  if (kids.length) return average(kids.map((k) => progress(data, k)));
  const now = currentValue(data, goal);
  if (goal.kind === 'done') return now ? 1 : 0;
  const start = goal.start ?? 0;
  // The same sum works for goals that go down, such as weight: both parts are negative.
  if (goal.target === start) return now === goal.target ? 1 : 0;
  return clamp((now - start) / (goal.target - start));
}

const average = (nums) => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0);

// How much of the goal's own time has passed, 0 to 1. Compare with progress() to see the pace.
export function expected(goal, today) {
  const start = dayNumber(goal.startDate ?? `${goal.year}-01-01`);
  const end = dayNumber(goal.due ?? `${goal.year}-12-31`);
  // Counted to the end of the day, so the last day is 100%.
  return clamp((dayNumber(today) - start + 1) / Math.max(1, end - start + 1));
}

export function pace(data, goal, today) {
  const p = progress(data, goal);
  if (p >= 1) return 'done';
  const e = expected(goal, today);
  if (e === 0) return p > 0 ? 'on-track' : 'upcoming';
  if (goal.kind === 'done' && !childrenOf(data, goal.id).length) return e >= 1 ? 'behind' : 'open';
  return p + 0.02 >= e ? 'on-track' : 'behind';
}

// Every top-level goal counts the same. Goals whose category was deleted land in "No category".
export function summary(data, year) {
  const top = goalsOf(data, year).filter((g) => !g.parentId);
  const cats = categories(data);
  const known = new Set(cats.map((c) => c.id));
  const row = (category, goals) => ({
    category,
    count: goals.length,
    done: goals.filter((g) => progress(data, g) >= 1).length,
    progress: average(goals.map((g) => progress(data, g))),
  });
  const rows = cats.map((c) => row(c, top.filter((g) => g.categoryId === c.id)));
  const loose = top.filter((g) => !known.has(g.categoryId));
  if (loose.length) rows.push(row(null, loose));
  return { ...row(null, top), rows: rows.filter((r) => r.count) };
}

// Joins two copies of the data, item by item. The newest edit of each item wins, so updates made
// on the phone and the computer while apart are both kept. Deleted items stay as markers.
export function merge(a, b) {
  if (!a) return b;
  if (!b) return a;
  const join = (x = [], y = []) => {
    const out = new Map(x.map((i) => [i.id, i]));
    for (const i of y) {
      const old = out.get(i.id);
      if (!old || i.updatedAt > old.updatedAt) out.set(i.id, i);
    }
    return [...out.values()];
  };
  return {
    ...b,
    ...a,
    version: Math.max(a.version, b.version),
    onboarded: a.onboarded || b.onboarded,
    categories: join(a.categories, b.categories),
    goals: join(a.goals, b.goals),
    entries: join(a.entries, b.entries),
  };
}

// The same content gives the same text whatever order the items are in.
export function fingerprint(data) {
  if (!data) return '';
  const list = (items = []) => items.map((i) => `${i.id}@${i.updatedAt}`).sort().join();
  return [data.version, data.onboarded, list(data.categories), list(data.goals), list(data.entries)].join('|');
}

export function isValidData(d) {
  return Boolean(d) && typeof d.version === 'number' && ['categories', 'goals', 'entries'].every((k) => Array.isArray(d[k]));
}
