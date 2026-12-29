// core.js: the goal logic. No screen code here, so `node --test tests/` can check it.

export const DATA_VERSION = 1;

export const KINDS = {
  total: { label: 'Add up to a number', hint: 'Each update adds to the total, like chapters read or miles run.' },
  level: { label: 'Reach a level', hint: 'Each update is where you are now, like body weight or words known.' },
  done: { label: 'Just get it done', hint: 'One thing to finish.' },
};

// Every list is joined item by item when two devices sync. Older files may lack the later ones.
//   blocks: the tiles on the board that were added or changed   ideas: notes for improving this app
//   cheers: which finished goals have been celebrated, so each is celebrated once
//   settings: the passcode check (id "lock")   devices: names, and when one was signed out from another
//   visits: sign-ins and sessions, one item per device. Only that device writes it, so counts are never lost in a join.
const LISTS = ['categories', 'goals', 'entries', 'blocks', 'ideas', 'cheers', 'settings', 'devices', 'visits'];
export const emptyData = () => ({ version: DATA_VERSION, onboarded: false, ...Object.fromEntries(LISTS.map((k) => [k, []])) });
export const complete = (data) => ({ ...emptyData(), ...data });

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

// ---------- progress ----------
// An index is built once for each drawing of the screen, so that a chart can ask about many days quickly.
export function index(data) {
  const goals = alive(data.goals).sort(byOrder);
  const byId = new Map(goals.map((g) => [g.id, g]));
  const kids = new Map();
  for (const g of goals) if (g.parentId) kids.set(g.parentId, [...(kids.get(g.parentId) ?? []), g]);
  const entries = new Map();
  for (const e of alive(data.entries)) {
    const g = byId.get(e.goalId);
    if (!g || Boolean(e.feed) !== Boolean(g.source)) continue;
    if (!entries.has(g.id)) entries.set(g.id, []);
    entries.get(g.id).push(e);
  }
  for (const list of entries.values()) list.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  return { goals, byId, kids: (id) => kids.get(id) ?? [], entries: (id) => entries.get(id) ?? [] };
}

// Where a goal stood at the end of a day, in its own unit. Without a day, where it stands with everything logged.
export function valueAt(ix, goal, day = '9999') {
  const list = ix.entries(goal.id);
  if (goal.kind === 'total') {
    let sum = goal.start ?? 0;
    for (const e of list) if (e.date <= day) sum += e.value;
    return sum;
  }
  const last = list.findLast((e) => e.date <= day);
  return last ? last.value : goal.kind === 'level' ? goal.start ?? 0 : 0;
}

// Parts that count the same thing (all in chapters, say) add up to one number for the whole goal: { start, now, target, unit }.
export function rollup(ix, goal, day) {
  const kids = ix.kids(goal.id);
  if (!kids.length) {
    if (goal.kind !== 'total' || !goal.unit) return null;
    const start = goal.start ?? 0;
    return { start, target: goal.target, unit: goal.unit, now: Math.min(goal.target, Math.max(start, valueAt(ix, goal, day))) };
  }
  const parts = kids.map((k) => rollup(ix, k, day));
  if (parts.some((p) => !p || p.unit !== parts[0].unit)) return null;
  const sum = (k) => parts.reduce((n, p) => n + p[k], 0);
  return { start: sum('start'), target: sum('target'), now: sum('now'), unit: parts[0].unit };
}

// 0 to 1. A goal with parts follows its parts, and its own updates are not counted: parts with the same unit count
// by size, and any others count the same as each other.
export function progressAt(ix, goal, day) {
  const kids = ix.kids(goal.id);
  if (kids.length) {
    const all = rollup(ix, goal, day);
    return all && all.target > all.start ? clamp((all.now - all.start) / (all.target - all.start)) : average(kids.map((k) => progressAt(ix, k, day)));
  }
  const now = valueAt(ix, goal, day);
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

// How far along an even pace would be. Something that is only done or not done is expected on its last day, not bit by bit.
// Steps that share their goal's last day are the exception: finishing one now and then is an even pace.
export function dueAt(ix, goal, day) {
  const kids = ix.kids(goal.id);
  if (!kids.length) return goal.kind === 'done' ? (expected(goal, day) >= 1 ? 1 : 0) : expected(goal, day);
  const all = kids.map((k) => rollup(ix, k, day));
  const weights = rollup(ix, goal, day) ? all.map((r) => r.target - r.start) : kids.map(() => 1);
  const total = weights.reduce((a, b) => a + b, 0);
  return total ? kids.reduce((n, k, i) => n + (isStep(ix, k) && lastDay(k) === lastDay(goal) ? expected(goal, day) : dueAt(ix, k, day)) * weights[i], 0) / total : 0;
}
const lastDay = (g) => g.due ?? `${g.year}-12-31`;
const isStep = (ix, g) => g.kind === 'done' && !ix.kids(g.id).length;

export const currentValue = (data, goal) => valueAt(index(data), goal);
export const progress = (data, goal) => progressAt(index(data), goal);
export const pace = (data, goal, today) => standing(index(data), goal, today).state;

// How a goal is doing: its state, and how far it is from an even pace in its own unit (points when it has none).
export function standing(ix, goal, today) {
  const p = progressAt(ix, goal);
  const e = dueAt(ix, goal, today);
  const kids = ix.kids(goal.id).length > 0;
  const passed = expected(goal, today);
  const all = kids ? rollup(ix, goal) : goal;
  // For a goal made of steps, less than one whole step either way is still an even pace.
  const steps = kids && ix.kids(goal.id).every((k) => isStep(ix, k)) ? ix.kids(goal.id).length : 0;
  const span = goal.kind === 'done' && !kids ? null : all ? Math.abs(all.target - all.start) : null;
  const gap = steps ? { by: Math.floor(Math.abs(p - e) * steps + 1e-9), unit: 'steps' } : span == null ? { by: Math.abs(p - e) * 100, unit: null } : { by: Math.abs(p - e) * span, unit: all.unit ?? '' };
  const state = p >= 1 ? 'done'
    : passed === 0 ? (p > 0 ? 'on-track' : 'upcoming')
    : goal.kind === 'done' && !kids ? (passed >= 1 ? 'behind' : 'open')
    : p + 0.02 >= e || (steps && !gap.by && passed < 1) ? 'on-track' : 'behind';
  return { p, e, state, gap, ahead: p > e, ended: passed >= 1 };
}

// ---------- charts ----------

const addDays = (iso, n) => new Date((dayNumber(iso) + n) * 86400000).toISOString().slice(0, 10);
export const daysOf = (year) => {
  const first = `${year}-01-01`;
  return Array.from({ length: dayNumber(`${year + 1}-01-01`) - dayNumber(first) }, (_, i) => addDays(first, i));
};
export const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);
export const weekday = (iso) => (dayNumber(iso) + 4) % 7; // 0 is Sunday

// The average progress of these goals week by week, up to today: [{ date, x, p }], where x runs 0 to 1 across the year.
export function series(ix, goals, year, today) {
  const days = daysOf(year);
  const last = days.filter((d) => d <= today).length - 1;
  if (last < 0 || !goals.length) return [];
  const at = (i) => ({ date: days[i], x: (i + 1) / days.length, p: average(goals.map((g) => progressAt(ix, g, days[i]))) });
  const picks = [];
  for (let i = 6; i < last; i += 7) picks.push(i);
  return [...picks, last].map(at);
}
// An even pace for the same goals, across the whole year.
export function paceLine(ix, goals, year) {
  const days = daysOf(year);
  if (!goals.length) return [];
  return days.filter((_, i) => i % 14 === 13 || i === days.length - 1).map((d) => ({ x: (days.indexOf(d) + 1) / days.length, p: average(goals.map((g) => dueAt(ix, g, d))) }));
}

// The goal, its parts, and their parts.
export const family = (ix, goal) => [goal, ...ix.kids(goal.id).flatMap((k) => family(ix, k))];

// The updates of these goals by day, within one year: Map of date to [{ goal, entry }].
export function activity(ix, goals, year) {
  const out = new Map();
  for (const goal of goals.flatMap((g) => family(ix, g))) {
    for (const entry of ix.entries(goal.id)) {
      if (!entry.date.startsWith(`${year}-`) || (goal.kind === 'done' && !entry.value)) continue;
      out.set(entry.date, [...(out.get(entry.date) ?? []), { goal, entry }]);
    }
  }
  return out;
}

// Twelve numbers for a year: what was added each month, or for a level where it stood at the month's end. null is still to come.
export function byMonth(ix, goal, year, today) {
  const level = goal.kind === 'level' && !ix.kids(goal.id).length;
  const list = [...activity(ix, [goal], year).values()].flat();
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${pad(i + 1)}`;
    if (month > today.slice(0, 7)) return null;
    if (level) return valueAt(ix, goal, `${month}-31`);
    return list.filter((x) => x.entry.date.startsWith(month)).reduce((n, x) => n + x.entry.value, 0);
  });
}

// ---------- the board ----------
// Goals with parts have the tallest tiles, so they come first and the rest pack beside them.
// The standard tiles and one for each goal show up without being saved. A saved block with the same id replaces it, and a
// deleted one hides it, so two devices never make doubles.
export function blocks(data, year) {
  const saved = new Map((data.blocks ?? []).map((b) => [b.id, b]));
  const top = goalsOf(data, year).filter((g) => !g.parentId);
  const standard = [
    { of: 'year', size: 'large', order: -100 },
    { of: 'catchup', size: 'wide', order: -90 },
    { of: 'heat', size: 'wide', order: -80 },
    ...top.map((g, i) => ({ of: `goal:${g.id}`, chart: 'auto', order: 100000 + i + (data.goals.some((k) => k.parentId === g.id && !k.deleted) ? 0 : 1000) })),
    { of: 'goals', size: 'full', order: 900000 },
  ].map((b) => ({ id: `block:${b.of}`, ...b }));
  const ids = new Set(standard.map((b) => b.id));
  const here = new Set(top.map((g) => `goal:${g.id}`));
  const cats = new Set(categories(data).map((c) => `category:${c.id}`));
  const shown = (b) => !b.deleted && (b.of.startsWith('goal:') ? here.has(b.of) : !b.of.startsWith('category:') || cats.has(b.of));
  return [...standard.map((b) => ({ ...b, ...saved.get(b.id) })), ...[...saved.values()].filter((b) => !ids.has(b.id))]
    .filter(shown).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

// Picks one size for each tile from those it may have, so that the fewest cells of a four-column board stay empty, and
// then so that the fewest tiles change from their first size. An odd number of small ones leaves a hole on a phone.
const SPAN = { small: [1, 1], wide: [2, 1], tall: [1, 2], large: [2, 2] };
function holes(sizes) {
  const rows = [];
  const open = (x, y, w, h) => { for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) if (rows[r]?.[c]) return false; return true; };
  for (const [w, h] of sizes.map((s) => SPAN[s])) {
    let y = 0;
    let x = 0;
    while (!open(x, y, w, h)) if (++x > 4 - w) { x = 0; y++; }
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) (rows[r] ??= [])[c] = true;
  }
  return rows.length * 4 - sizes.reduce((n, s) => n + SPAN[s][0] * SPAN[s][1], 0);
}
export function fill(choices) {
  let best = choices.map((c) => c[0]);
  let least = Infinity;
  const go = (i, sizes, changed) => {
    if (i < choices.length) return choices[i].forEach((s, k) => go(i + 1, [...sizes, s], changed + (k && k + 1)));
    const cost = holes(sizes) * 20 + changed + (sizes.filter((s) => s === 'small').length % 2) * 5;
    if (cost < least) [best, least] = [sizes, cost];
  };
  go(0, [], 0);
  return best;
}

// ---------- ideas ----------

export const IDEA_KINDS = { new: 'New', change: 'Improve', fix: 'Fix' };
export const ideas = (data, when) => alive(data.ideas ?? []).filter((i) => (when === 'sent' ? i.sentAt : !i.sentAt && i.when === when)).sort(byOrder);

// The text to paste into Claude. Longer ideas keep their lines, indented under their number.
export function ideasText(groups, { version, date }) {
  const parts = groups.filter(([, list]) => list.length);
  let n = 0;
  const lines = [
    '# Ideas for Resolutions', '',
    `From the Ideas list in my goal tracking app (version ${version}, copied ${date}). The code is in the GitHub repository mackayoakey/oakey-resolutions.`,
  ];
  for (const [title, list] of parts) {
    lines.push('', `## ${title}`);
    for (const [kind, label] of Object.entries(IDEA_KINDS)) {
      const mine = list.filter((i) => i.kind === kind);
      if (!mine.length) continue;
      lines.push('', `### ${label}`, '');
      for (const i of mine) {
        n += 1;
        const mark = `${n}. `;
        lines.push(mark + i.text.trim().split('\n').join(`\n${' '.repeat(mark.length)}`));
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

// Reads parts typed one to a line. "Gospels 89" is a part with its own number, and "Book the venue" is a step to finish.
export function readParts(text) {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = /^(.+?)[\s:,]+\$?(\d[\d,]*(?:\.\d+)?)$/.exec(line);
    return m ? { title: m[1], target: Number(m[2].replaceAll(',', '')) } : { title: line, target: null };
  });
}

// Every top-level goal counts the same. Goals whose category was deleted land in "No category".
export function summary(data, year, ix = index(data)) {
  const top = ix.goals.filter((g) => g.year === year && !g.parentId);
  const cats = categories(data);
  const known = new Set(cats.map((c) => c.id));
  const row = (category, goals) => ({
    category, goals,
    count: goals.length,
    done: goals.filter((g) => progressAt(ix, g) >= 1).length,
    progress: average(goals.map((g) => progressAt(ix, g))),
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
    ...Object.fromEntries(LISTS.map((k) => [k, join(a[k], b[k])])),
  };
}

// The same content gives the same text whatever order the items are in.
export function fingerprint(data) {
  if (!data) return '';
  const list = (items = []) => items.map((i) => `${i.id}@${i.updatedAt}`).sort().join();
  return [data.version, data.onboarded, ...LISTS.map((k) => list(data[k]))].join('|');
}

export function isValidData(d) {
  return Boolean(d) && typeof d.version === 'number' && ['categories', 'goals', 'entries'].every((k) => Array.isArray(d[k]));
}
