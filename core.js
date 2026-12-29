// core.js: the goal logic. No screen code here, so `node --test tests/` can check it.

export const DATA_VERSION = 1;
export const FIRST_YEAR = 2027; // The first year with goals. The year menu starts here.

// What the goal window offers. A goal is saved as one of these kinds. "regular" is a total whose
// target comes from a rate: goal.rate = { count: 3, per: 'week' }. A limit can have a rate too.
export const TYPES = {
  total: { label: 'Reach a total', hint: 'Like 24 books or 500 miles. Each update adds to it.' },
  regular: { label: 'Do it regularly', hint: 'Like 3 times a week, or 20 minutes a day.' },
  level: { label: 'Get to a level', hint: 'Like a weight, a score or a time. Each update is where you are now.' },
  limit: { label: 'Stay under a limit', hint: 'Like eating out for $200 a month at most. Each update uses some of it.' },
  done: { label: 'Finish it', hint: 'Something to complete, all at once or in steps.' },
  // Its items are sub-goals of kind done. They can be chosen later, so there may be fewer of them than the target.
  list: { label: 'Finish a list', hint: 'Like 12 books, chosen as you go. Each one gets its own line to check off.' },
  // Never a percentage: it is left out of every average and pace. Check-ins are entries with a value from 1 to 4.
  mind: { label: 'Keep it in mind', hint: 'For what a number cannot measure. The board brings it back through the year, and you say how it is going.' },
};
export const FEELINGS = { 1: 'Slipping', 2: 'Okay', 3: 'Good', 4: 'Great' };
export const typeOf = (goal) => (goal.kind === 'total' && goal.rate ? 'regular' : goal.kind);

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

// Categories in the order they are shown, each followed by its subcategories. There is one level of subcategories: one whose
// parent is gone, or is a subcategory itself, stands on its own.
export function categories(data) {
  const all = alive(data.categories).sort(byOrder);
  const tops = new Set(all.filter((c) => !c.parentId || !all.some((p) => p.id === c.parentId)).map((c) => c.id));
  const top = (c) => tops.has(c.id) || !tops.has(c.parentId);
  return all.filter(top).flatMap((c) => [{ ...c, parentId: null }, ...all.filter((s) => !top(s) && s.parentId === c.id)]);
}
// The category itself, and the ones inside it.
export const categoryFamily = (data, id) => categories(data).filter((c) => c.id === id || c.parentId === id).map((c) => c.id);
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
// today is only needed for limits, which are kept a day at a time.
export function index(data, today = toISO(new Date())) {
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
  return { today, goals, byId, kids: (id) => kids.get(id) ?? [], entries: (id) => entries.get(id) ?? [] };
}

// Where a goal stood at the end of a day, in its own unit. Without a day, where it stands with everything logged.
export function valueAt(ix, goal, day = '9999') {
  const list = ix.entries(goal.id);
  if (goal.kind === 'total' || goal.kind === 'limit') {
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
  if (goal.kind === 'list') return { start: 0, target: goal.target, unit: goal.unit, now: Math.min(goal.target, kids.filter((k) => progressAt(ix, k, day) >= 1).length) };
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
  // An item on a list can stand for another goal, and is done when that one is.
  if (goal.follows && ix.byId.has(goal.follows)) return progressAt(ix, ix.byId.get(goal.follows), day);
  const kids = measured(ix, ix.kids(goal.id));
  if (goal.kind === 'mind' && !kids.length) return 0;
  if (kids.length || goal.kind === 'list') {
    const all = rollup(ix, goal, day);
    return all && all.target > all.start ? clamp((all.now - all.start) / (all.target - all.start)) : average(kids.map((k) => progressAt(ix, k, day)));
  }
  const now = valueAt(ix, goal, day);
  if (goal.kind === 'done') return now ? 1 : 0;
  // A limit is kept a day at a time: as far along as the calendar while within an even share of it, and less when over.
  // So it is finished only once its last day has passed without going over.
  if (goal.kind === 'limit') {
    const passed = expected(goal, day && day < ix.today ? day : ix.today);
    const share = goal.target * passed;
    return now <= share ? passed : passed * (goal.target ? share / now : 1 / (1 + now));
  }
  const start = goal.start ?? 0;
  // The same sum works for goals that go down, such as weight: both parts are negative.
  if (goal.target === start) return now === goal.target ? 1 : 0;
  return clamp((now - start) / (goal.target - start));
}

// Goals that have a progress at all: everything but the ones to keep in mind.
export const isMind = (ix, goal) => goal.kind === 'mind' && !ix.kids(goal.id).length;
export const measured = (ix, goals) => goals.filter((g) => !isMind(ix, g));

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
  if (isMind(ix, goal)) return 0;
  const kids = goal.kind === 'list' ? [] : measured(ix, ix.kids(goal.id));
  if (!kids.length) return goal.kind === 'done' ? (expected(goal, day) >= 1 ? 1 : 0) : expected(goal, day);
  const all = kids.map((k) => rollup(ix, k, day));
  const weights = rollup(ix, goal, day) ? all.map((r) => r.target - r.start) : kids.map(() => 1);
  const total = weights.reduce((a, b) => a + b, 0);
  return total ? kids.reduce((n, k, i) => n + (isStep(ix, k) && lastDay(k) === lastDay(goal) ? expected(goal, day) : dueAt(ix, k, day)) * weights[i], 0) / total : 0;
}
const lastDay = (g) => g.due ?? `${g.year}-12-31`;
const isStep = (ix, g) => g.kind === 'done' && !ix.kids(g.id).length;
// A few whole things, such as 4 trips or 12 books. Time, distance and the like come in parts, so they are not.
const isFew = (g) => g.kind === 'list' || (g.kind === 'total' && Number.isInteger(g.target) && g.target - (g.start ?? 0) <= 12 && !/^([$€£%]|h(ou)?rs?\b|min|sec|mi(les?)?$|k(m|ilomet)|m(et|$)|lbs?$|kg)/i.test(g.unit ?? ''));

export const currentValue = (data, goal) => valueAt(index(data), goal);
export const progress = (data, goal) => progressAt(index(data), goal);
export const pace = (data, goal, today) => standing(index(data), goal, today).state;

// ---------- goals with a rate, such as 3 times a week ----------

const DAYS = { day: 1, week: 7, month: 365 / 12 };
export const rateTarget = ({ count, per }, from, to) => Math.max(1, Math.round((count * (dayNumber(to) - dayNumber(from) + 1)) / DAYS[per]));
// What was logged so far in this day, week (from Monday) or month.
export function thisPeriod(ix, goal, day) {
  const from = goal.rate.per === 'day' ? day : goal.rate.per === 'month' ? `${day.slice(0, 7)}-01` : addDays(day, -((weekday(day) + 6) % 7));
  return ix.entries(goal.id).filter((e) => e.date >= from && e.date <= day).reduce((n, e) => n + e.value, 0);
}

// How a goal is doing: its state, and how far it is from an even pace in its own unit (points when it has none).
export function standing(ix, goal, today) {
  if (isMind(ix, goal)) return { p: 0, e: 0, state: 'mind', gap: { by: 0, unit: null }, ahead: false, ended: false };
  const p = progressAt(ix, goal);
  const e = dueAt(ix, goal, today);
  const kids = ix.kids(goal.id).length > 0 || goal.kind === 'list';
  const passed = expected(goal, today);
  if (goal.kind === 'limit' && !kids) {
    const now = valueAt(ix, goal);
    const over = now > goal.target;
    const left = (over ? goal.target : goal.target * passed) - now;
    const state = over ? 'behind' : passed >= 1 ? 'done' : passed === 0 ? 'upcoming' : left < -0.02 * goal.target ? 'behind' : 'on-track';
    return { p, e, state, gap: { by: Math.abs(left), unit: goal.unit ?? '' }, ahead: left > 0, ended: passed >= 1, over };
  }
  const all = kids ? rollup(ix, goal) : goal;
  // For a goal made of steps or a few whole things, less than one of them either way is still an even pace.
  const few = (!kids || goal.kind === 'list') && isFew(goal);
  const steps = few ? goal.target - (goal.start ?? 0) : kids && ix.kids(goal.id).every((k) => isStep(ix, k)) ? ix.kids(goal.id).length : 0;
  const span = goal.kind === 'done' && !kids ? null : all ? Math.abs(all.target - all.start) : null;
  const gap = steps ? { by: Math.floor(Math.abs(p - e) * steps + 1e-9), unit: few ? goal.unit ?? '' : 'steps' } : span == null ? { by: Math.abs(p - e) * 100, unit: null } : { by: Math.abs(p - e) * span, unit: all.unit ?? '' };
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
export function series(ix, list, year, today) {
  const goals = measured(ix, list);
  const days = daysOf(year);
  const last = days.filter((d) => d <= today).length - 1;
  if (last < 0 || !goals.length) return [];
  const at = (i) => ({ date: days[i], x: (i + 1) / days.length, p: average(goals.map((g) => progressAt(ix, g, days[i]))) });
  const picks = [];
  for (let i = 6; i < last; i += 7) picks.push(i);
  return [...picks, last].map(at);
}
// An even pace for the same goals, across the whole year.
export function paceLine(ix, list, year) {
  const goals = measured(ix, list);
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
// The board arranges itself: the standard tiles below are worked out each time, never saved. A saved block with the same id
// replaces one, and a deleted one hides it, so two devices never make doubles. Once the person has moved a tile, the
// order they made is kept, and only new goals are added to it.
export const BOARD_AT = 4; // The board appears once a year has this many goals.
export const GOAL_TILES = 8; // At most this many goals get a tile of their own. Every goal is in the "All goals" table.

const savedBlocks = (data) => new Map((data.blocks ?? []).filter((b) => !b.auto).map((b) => [b.id, b]));
export const isArranged = (data) => [...savedBlocks(data).values()].some((b) => !b.deleted && b.order != null && b.id === `block:${b.of}`);
export const hasBoard = (data, year) => isArranged(data) || goalsOf(data, year).filter((g) => !g.parentId).length >= BOARD_AT;

// The goals to keep in mind, with the one that has waited longest first. Those never checked in take turns by the week.
export function mindful(ix, goals, today) {
  const list = goals.filter((g) => isMind(ix, g));
  const week = Math.floor((dayNumber(today) + 3) / 7);
  const last = (g) => ix.entries(g.id).at(-1)?.date ?? '';
  return list.map((g, i) => ({ g, last: last(g), turn: (((i - week * 3) % list.length) + list.length) % list.length }))
    .sort((a, b) => a.last.localeCompare(b.last) || a.turn - b.turn).map((x) => x.g);
}

// The goals that get a tile: open ones before finished ones, taking turns between categories so that none is left out.
export function pick(ix, goals, room) {
  const groups = new Map();
  for (const g of goals) groups.set(g.categoryId, [...(groups.get(g.categoryId) ?? []), g]);
  const turn = new Map([...groups.values()].flatMap((list) => list.map((g, i) => [g, i])));
  const done = (g) => (progressAt(ix, g) >= 1 ? 1 : 0);
  const chosen = new Set([...goals].sort((a, b) => done(a) - done(b) || turn.get(a) - turn.get(b)).slice(0, Math.max(0, room)));
  return goals.filter((g) => chosen.has(g));
}

// only limits the board to some goals, for when a category is chosen.
export function blocks(data, year, only = () => true) {
  const ix = index(data);
  const saved = savedBlocks(data);
  const arranged = isArranged(data);
  const place = new Map(categories(data).map((c, i) => [c.id, i]));
  const rank = (g) => place.get(g.categoryId) ?? place.size;
  const top = goalsOf(data, year).filter((g) => !g.parentId && only(g)).sort((a, b) => rank(a) - rank(b));
  const own = (g) => saved.get(`block:goal:${g.id}`);
  const kept = top.filter((g) => own(g) && !own(g).deleted);
  const free = top.filter((g) => !own(g));
  const added = pick(ix, measured(ix, free), GOAL_TILES - kept.length);
  // On an arranged board, a new goal goes after the last goal that has a place.
  const orders = kept.map((g) => own(g).order).filter((o) => o != null);
  const end = !arranged ? 100000 : orders.length ? Math.max(...orders) : (saved.get('block:goals')?.order ?? 900000) - 1;
  // Goals with parts have the tallest tiles, so they come first and the rest pack beside them.
  const goals = top.filter((g) => kept.includes(g) || added.includes(g)).sort((a, b) => (ix.kids(a.id).length ? 0 : 1) - (ix.kids(b.id).length ? 0 : 1) || rank(a) - rank(b));
  const main = new Map(categories(data).map((c) => [c.id, c.parentId ?? c.id]));
  const many = !arranged && top.length > GOAL_TILES && new Set(top.map((g) => main.get(g.categoryId))).size > 1;
  const standard = [
    { of: 'year', size: 'large', order: -100 },
    { of: 'catchup', size: 'wide', order: -90 },
    { of: 'heat', size: 'wide', order: -80 },
    ...(top.some((g) => isMind(ix, g)) ? [{ of: 'mind', size: 'wide', order: arranged ? end + 0.0005 : -75 }] : []),
    ...(many ? [{ of: 'categories', size: 'tall', order: -70 }] : []),
    ...goals.map((g, i) => ({ of: `goal:${g.id}`, chart: 'auto', order: end + (i + 1) / 1000 })),
    { of: 'goals', size: 'full', order: 900000 },
  ].map((b) => ({ id: `block:${b.of}`, ...b }));
  const ids = new Set(standard.map((b) => b.id));
  const here = new Set(top.map((g) => `goal:${g.id}`));
  const shown = (b) => !b.deleted && (b.of.startsWith('goal:') ? here.has(b.of) : !b.of.startsWith('category:') || place.has(b.of.slice(9)));
  const over = (b) => { const mine = saved.get(b.id); return { ...b, ...mine, order: mine?.order ?? b.order }; };
  return [...standard.map(over), ...[...saved.values()].filter((b) => !ids.has(b.id)).map((b) => ({ ...b, order: b.order ?? 0 }))]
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

// Works out what kind of goal a name describes, so that "Read 24 books" fills in the rest. Everything it finds can be
// changed, and null means the person has to say. { type, target, unit, per, parts }
const KNOWN = [
  [/\bnew testament\b/i, 260, "Gospels 89\nActs 28\nPaul's letters 87\nHebrews to Revelation 56"],
  [/\bold testament\b/i, 929],
  [/\bbook of mormon\b/i, 239],
  [/\bbible\b/i, 1189],
];
const SMALL = /^(an?|per|every|each|the|by|in|and|or|of|on|for|to|at|this|before|days|weeks|months)$/i;
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
export function readGoal(title) {
  let text = ` ${title.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1')} `;
  text = text.replace(/\bonce\b/g, '1 times').replace(/\btwice\b/g, '2 times').replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (w) => WORDS[w]);
  const rate = /\b(?:every|each|an?|per)\s+(day|week|month|night|morning|evening)\b/.exec(text) ?? /\b(daily|weekly|monthly|nightly)\b/.exec(text);
  const per = rate && (/^week/.test(rate[1]) ? 'week' : /^month/.test(rate[1]) ? 'month' : 'day');
  // The number, and what it counts. A year, and names like "5k" or "1st", are not amounts.
  const cash = /([$€£])\s?(\d+(?:\.\d+)?)(k?)\b/.exec(text);
  const plain = [...text.matchAll(/(?<![\w.$€£:/])(\d+(?:\.\d+)?)(?![\d:/.]*[:/\d])(%|\s+[a-z]+(?:\s+(?!this\b|times\b)[a-z]+s\b)?)?(?!\w)/g)].find((m) => !/^20\d\d$/.test(m[1]));
  // Two words when the second is what is counted, as in "Japanese words".
  const words = (plain?.[2] ?? '').trim().split(/\s+/);
  const both = words.length > 1 && !words[0].endsWith('s') && !SMALL.test(words[0]) ? words.join(' ') : words[0];
  const word = title.match(new RegExp(both.replace(/\s/g, '\\s+'), 'i'))?.[0] ?? both;
  const found = cash ? { target: Number(cash[2]) * (cash[3] ? 1000 : 1), unit: cash[1] }
    : plain ? { target: Number(plain[1]), unit: SMALL.test(word) ? '' : word } : null;
  if (found && /\b(at most|no more than|less than|fewer than|limit|max|maximum)\b/.test(text) || (cash && /\bunder\b/.test(text))) return { type: 'limit', ...found, per: per ?? '' };
  if (per) return { type: 'regular', target: found?.target ?? 1, unit: found?.unit || 'times', per };
  const known = KNOWN.find(([name]) => name.test(title));
  if (known && !found && /\b(read|study|finish|listen)/i.test(title)) return { type: 'total', target: known[1], unit: 'chapters', parts: known[2] ?? '' };
  if (found && !/\bsav(e|ing)\b/.test(text) && /\b(down to|up to|get to|reach|weigh|hit|under|below)\s+[$€£]?\d/.test(text)) return { type: 'level', ...found };
  if (found) return { type: 'total', ...found };
  return /^\s*(finish|build|visit|plan|write|launch|organi[sz]e|clean|fix|paint|move|buy|sell|get|renew|book|graduate|apply)\b/.test(text) ? { type: 'done' }
    : /\b(more|less|better|improve|remember|focus|avoid|present|patient)\b/.test(text) ? { type: 'mind' } : null;
}

// Reads parts typed one to a line. "Gospels 89" is a part with its own number, and "Book the venue" is a step to finish.
export function readParts(text) {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = /^(.+?)[\s:,]+\$?(\d[\d,]*(?:\.\d+)?)$/.exec(line);
    return m ? { title: m[1], target: Number(m[2].replaceAll(',', '')) } : { title: line, target: null };
  });
}

// One row for each main category, with its subcategories' goals. Every top-level goal counts the same, and goals whose
// category was deleted land in "No category".
export function summary(data, year, ix = index(data)) {
  const top = ix.goals.filter((g) => g.year === year && !g.parentId);
  const cats = categories(data);
  const known = new Set(cats.map((c) => c.id));
  const row = (category, goals) => ({
    category, goals,
    count: goals.length,
    done: goals.filter((g) => progressAt(ix, g) >= 1).length,
    measured: measured(ix, goals).length,
    progress: average(measured(ix, goals).map((g) => progressAt(ix, g))),
  });
  const rows = cats.filter((c) => !c.parentId).map((c) => row(c, top.filter((g) => cats.some((x) => x.id === g.categoryId && (x === c || x.parentId === c.id)))));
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
