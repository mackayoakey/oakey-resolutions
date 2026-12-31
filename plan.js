// plan.js: what changes the pace. Seasons that ask for less, starting fresh from today, setting a goal aside, and trying out
// what a goal would take.
import * as core from './core.js';
import * as charts from './charts.js';
import { app, categoryName, categoryOptions, on, put, save, scope, today } from './store.js';
import { amount, choice, closeDialog, date, field, formDialog, h, num, options, removeButton, showDialog, toast, withUnit } from './ui.js';

const yearEnd = () => `${app.year}-12-31`;
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const round = (n) => Math.round(n * (n < 10 ? 10 : 1)) / (n < 10 ? 10 : 1);

// "4 chapters a week", or a month, or "one every 5 weeks" for something rare. weekly is always by the week.
export function rateText(weekly, unit) {
  const n = Math.abs(weekly);
  const say = (x) => (unit === '%' ? count(round(x), 'point') : withUnit(round(x), unit));
  const month = (n * 365) / 84;
  if (n >= 0.95) return `${say(n)} a week`;
  if (month >= 0.95) return `${say(month)} a month`;
  return n > 0 && unit !== '%' && 1 / n < 52 ? `1 every ${Math.round(1 / n)} weeks` : n > 0 ? `${say(month)} a month` : 'nothing';
}

// ---------- seasons ----------

const EASE = [['0', 'Nothing'], ['0.5', 'Half'], ['0.75', 'A bit less']];
const EASE_SAYS = { 0: 'Paused', 0.5: 'Half the pace', 0.75: 'A bit less' };
const span = (s) => `${date(s.from)} to ${date(s.to, s.to.startsWith(String(app.year)) ? {} : { year: 'numeric' })}`;

export function seasonDialog(season) {
  const was = season && { ...season };
  const first = today().startsWith(String(app.year)) ? today() : `${app.year}-01-01`;
  formDialog(season ? 'Edit season' : 'New season', 'A stretch when goals ask for less', [
    field('What is it?', h('input', { name: 'name', maxlength: 40, required: true, value: season?.name ?? '', placeholder: 'Summer vacation' })),
    h('div', { class: 'pair' }, field('From', h('input', { name: 'from', type: 'date', required: true, value: season?.from ?? first })), field('Through', h('input', { name: 'to', type: 'date', required: true, value: season?.to ?? core.daysLater(first, 13) }))),
    h('div', { class: 'field' }, h('span', {}, 'How much do you want to do then?'), choice('ease', EASE, String(season?.ease ?? 0))),
    field('For', h('select', { name: 'categoryId' }, h('option', { value: '' }, 'All goals'), options(categoryOptions(), season?.categoryId))),
    h('p', { class: 'muted' }, 'Your goals stay as they are. What this leaves out is spread over the other weeks. Limits, such as a budget, do not change.')], {
    save: season ? 'Save season' : 'Add season',
    extra: season && removeButton('Delete', 'Delete this season?', () => {
      put('settings', { ...season, deleted: true });
      closeDialog();
      save();
      toast(`Deleted: ${season.name}`, () => { put('settings', { ...was, deleted: false }); save(); });
    }),
    onsave: (f) => {
      const [name, from, to] = [f.get('name').trim(), f.get('from'), f.get('to')];
      if (!name) return 'Give it a name.';
      if (to < from) return 'The last day is before the first.';
      if (core.daysBetween(from, to) > 366) return 'A season is a year at most.';
      if (f.get('ease') === '0' && !f.get('categoryId') && from <= `${app.year}-01-01` && to >= yearEnd()) return 'That is the whole year. Leave some of it to work in.';
      const made = put('settings', { ...season, id: season?.id ?? `season:${core.newId()}`, name, from, to, ease: Number(f.get('ease')), categoryId: f.get('categoryId') || null });
      save();
      toast(`${name}: every pace is worked out again`, () => { put('settings', season ? was : { ...made, deleted: true }); save(); });
    },
  });
}
export function seasonsList() {
  const list = core.seasons(app.data, app.year);
  return [list.length > 0 && h('ul', { class: 'rows' }, list.map((s) => h('li', { class: 'between' },
    h('button', { class: 'item', 'aria-label': `Edit ${s.name}`, onclick: () => seasonDialog(s) }, h('strong', {}, s.name, s.from <= today() && s.to >= today() && h('span', { class: 'tag' }, 'Now')), h('small', {}, `${span(s)}. ${EASE_SAYS[s.ease] ?? 'Lighter'}${s.categoryId ? `, for ${categoryOptions().find(([id]) => id === s.categoryId)?.[1] ?? 'a category that is gone'}` : ''}`)),
    h('button', { class: 'btn quiet', 'aria-label': `Change ${s.name}`, onclick: () => seasonDialog(s) }, 'Edit')))), h('button', { class: 'btn', onclick: () => seasonDialog() }, 'Add a season')];
}

// ---------- starting fresh ----------

const keepAll = (list) => { for (const g of list) put('goals', g); };
// Saves the goals as they are now to be, and gives back what they were.
function change(ix, next) {
  const before = next.map((g) => ix.byId.get(g.id));
  keepAll(next);
  return () => { keepAll(before); save(); };
}
export function bringBack(goal) {
  put('goals', { ...goal, aside: null });
  save();
  toast(`Back on your list: ${goal.title}`, () => { put('goals', goal); save(); });
}
export function setAside(goal) {
  put('goals', { ...goal, aside: today() });
  if (location.hash === `#/goal/${goal.id}`) location.hash = '#/goals';
  save();
  toast(`Set aside: ${goal.title}`, () => { put('goals', goal); save(); });
}
const lateGoals = (ix, list) => list.filter((g) => core.standing(ix, g, today()).state === 'behind' && (g.kind !== 'limit' || ix.kids(g.id).length) && !(g.source && g.kind === 'done'));
// Whether starting fresh would change anything.
export const canRestart = (ix, list) => today() >= `${app.year}-01-01` && today() < yearEnd() && lateGoals(ix, list).length > 0;

// Each goal that is behind, with what it takes from here. One of them may be better off smaller, so that is said first.
export function freshDialog(only) {
  const { ix, goals } = scope();
  const list = lateGoals(ix, only ? [only] : goals);
  if (!list.length) return toast('Nothing is behind');
  const by = new Map(core.overload(ix, list, today()).map((x) => [x.g.id, x]));
  const sorted = [...list].sort((a, b) => (by.get(b.id)?.load ?? 0) - (by.get(a.id)?.load ?? 0));
  const rows = new Map();
  const say = (g) => {
    const x = by.get(g.id);
    return !x ? `Now due ${date(yearEnd())}` : `${rateText(x.look.need, x.look.unit)} from now on${Math.abs(x.load) > 1.05 ? `. It was ${rateText(x.look.was, x.look.unit)}` : ''}`;
  };
  const row = (g) => {
    const less = core.smaller(ix, g, today());
    const look = by.get(g.id)?.look;
    const input = less != null && h('input', { type: 'number', step: 'any', inputmode: 'decimal', name: `size:${g.id}`, value: less, 'aria-label': `New number for ${g.title}` });
    const note = h('small', {});
    const target = () => (input && pick() === 'less' ? Number(input.value) : null);
    const pick = () => el.querySelector(':checked').value;
    const tell = () => {
      const to = target();
      const left = to != null && look && look.weeks ? Math.abs(to - look.now) / look.weeks : 0;
      note.textContent = { keep: say(g), less: look ? `${withUnit(to || 0, look.unit)} instead of ${amount(look.target, look.unit)}: ${rateText(left, look.unit)}` : '', aside: 'Off your board and averages. Nothing is deleted, and you can bring it back from Goals', leave: 'Stays behind for now' }[pick()];
      if (input) input.hidden = pick() !== 'less';
    };
    const el = h('li', { class: 'fresh' }, h('strong', {}, g.title), choice(`do:${g.id}`, [['keep', 'Keep'], input && ['less', 'Make smaller'], ['aside', 'Set aside'], ['leave', 'Leave']].filter(Boolean), 'keep', () => tell()), h('div', { class: 'freshnote' }, input, note));
    if (input) input.addEventListener('input', tell);
    rows.set(g.id, { pick, target, less, set: (v) => { el.querySelector(`[value="${v}"]`).checked = true; tell(); } });
    tell();
    return el;
  };
  const items = sorted.map(row);
  // One goal, where making it smaller frees the most. Only when it now takes a good deal more than it was meant to.
  const heavy = !only && list.length > 1 && sorted.find((g) => rows.get(g.id).less != null && by.get(g.id).load > 1.3);
  const hint = heavy && h('div', { class: 'strip between tradeoff' }, h('p', {}, h('strong', {}, 'One trade to think about. '), `“${heavy.title}” now takes ${num(by.get(heavy.id).load, 1)} times what you planned. With ${withUnit(rows.get(heavy.id).less, by.get(heavy.id).look.unit)} instead of ${amount(by.get(heavy.id).look.target, by.get(heavy.id).look.unit)}, the others get more room.`),
    h('button', { type: 'button', class: 'btn', onclick: (e) => { rows.get(heavy.id).set('less'); e.currentTarget.textContent = 'Chosen below'; e.currentTarget.disabled = true; } }, 'Do that'));
  formDialog(only ? 'Recalculate from today' : 'Start fresh from today', only ? null : count(list.length, 'goal to catch up', 'goals to catch up'), [
    h('p', { class: 'muted' }, 'What is left is spread evenly over the rest of the year, so nothing is behind anymore. Everything you logged stays.'), hint, h('ul', { class: 'rows freshlist' }, items)], {
    save: only ? 'Recalculate' : 'Start fresh', onsave: () => {
      const next = [];
      for (const g of sorted) {
        const r = rows.get(g.id);
        const does = r.pick();
        const to = r.target();
        if (does === 'less') {
          const look = by.get(g.id).look;
          if (!to || (look.target < look.start ? to >= look.now || to < look.target : to <= look.now || to > look.target)) return `“${g.title}” can be anywhere between ${amount(look.now, look.unit)} and ${amount(look.target, look.unit)}.`;
          if (look.whole && !Number.isInteger(to)) return `“${g.title}” needs a whole number.`;
          if (g.kind === 'list' && to < ix.kids(g.id).length) return `“${g.title}” already has ${ix.kids(g.id).length} on its list.`;
        }
        if (does === 'aside') next.push({ ...g, aside: today() });
        else if (does !== 'leave') next.push(...core.freshStart(ix, g, today(), to));
      }
      if (!next.length) return;
      const undo = change(ix, next);
      save();
      toast(only ? 'Recalculated from today' : 'A fresh start from today', undo);
    },
  });
}

// ---------- goals that were set aside ----------

export function asideList(ix) {
  const list = ix.aside.filter((g) => g.year === app.year && !g.parentId && (!app.category || core.categoryFamily(app.data, app.category).includes(g.categoryId)));
  return list.length > 0 && h('details', { class: 'card foldcard asides' }, h('summary', {}, h('span', {}, 'Set aside'), h('small', {}, list.length)), h('ul', { class: 'rows' }, list.map((g) => h('li', { class: 'between' },
    h('a', { href: `#/goal/${g.id}` }, h('strong', {}, g.title), h('small', {}, `Since ${date(g.aside)}`)), h('button', { class: 'btn', 'aria-label': `Bring back ${g.title}`, onclick: () => bringBack(g) }, 'Bring back')))));
}

// ---------- goals that are not tracked ----------

// Saves which goals are tracked: a list of [goal, on]. Nothing is saved for a goal that is already so.
function track(ix, list) {
  const before = list.filter(([g, on]) => ix.untracked.includes(g) === on).map(([g, on]) => { put('goals', { ...g, tracked: on }); return g; });
  save();
  return before.length ? () => { for (const g of before) put('goals', g); save(); } : null;
}
export function trackOne(ix, goal, on) {
  toast(`${on ? 'Tracked again' : 'Not tracked'}: ${goal.title}`, track(ix, [[goal, on]]));
}
// These goals by main category: [[name, goals]].
function byCategory(goals) {
  const cats = core.categories(app.data);
  const mainOf = (g) => { const c = cats.find((x) => x.id === g.categoryId); return c ? c.parentId ?? c.id : null; };
  const order = new Map(cats.map((c, i) => [c.id, i]));
  const sorted = [...goals].sort((a, b) => (order.get(a.categoryId) ?? 999) - (order.get(b.categoryId) ?? 999) || (a.order ?? 0) - (b.order ?? 0));
  return [...cats.filter((c) => !c.parentId).map((c) => [c.name, sorted.filter((g) => mainOf(g) === c.id)]), ['No category', sorted.filter((g) => !mainOf(g))]].filter(([, l]) => l.length);
}
// The size of every goal in one list. Nothing is saved until the end, so a wrong press costs nothing.
export function sizesDialog() {
  const { ix, all } = scope();
  const goals = core.measured(ix, app.category ? all : ix.goals.filter((g) => g.year === app.year && !g.parentId));
  const list = Object.entries(core.SIZES).map(([k, v]) => [k, v.label]);
  const total = h('strong', { role: 'status' });
  const now = new Map(goals.map((g) => [g.id, g.size ?? 'm']));
  const tell = () => { total.textContent = list.map(([k, name]) => `${[...now.values()].filter((v) => v === k).length} ${name}`).join(', '); };
  formDialog('Set sizes', null, [
    h('p', { class: 'muted' }, 'A bigger goal counts for more in every percentage. S counts half, M once, L twice and XL three times.'),
    byCategory(goals).map(([name, l]) => h('section', { class: 'sizelist', 'aria-label': name }, h('h3', {}, name), l.map((g) => { const c = choice(`size:${g.id}`, list, now.get(g.id), (v) => { now.set(g.id, v); tell(); }); c.setAttribute('aria-label', `Size of ${g.title}`); return h('div', { class: 'sizerow' }, h('span', {}, g.title), c); })))], {
    extra: total,
    onsave: () => {
      const before = goals.filter((g) => (g.size ?? 'm') !== now.get(g.id));
      if (!before.length) return;
      for (const g of before) put('goals', { ...g, size: now.get(g.id) === 'm' ? null : now.get(g.id) });
      save();
      toast(`${before.length} ${before.length === 1 ? 'size' : 'sizes'} changed`, () => { for (const g of before) put('goals', g); save(); });
    },
  });
  tell();
}

// Every goal of the year in one list, to switch many at once.
export function trackDialog() {
  const ix = core.index(app.data);
  const every = core.alive(app.data.goals).filter((g) => g.year === app.year && !g.parentId && !g.aside).map((g) => ix.byId.get(g.id));
  const total = h('strong', { role: 'status' });
  const boxes = [];
  const draw = () => {
    total.textContent = `${boxes.filter((b) => b.checked).length} of ${boxes.length} tracked`;
    for (const s of sections) s.sync();
  };
  const sections = byCategory(every).map(([name, list]) => {
    const mine = list.map((g) => h('input', { type: 'checkbox', name: 'goal', value: g.id, checked: !ix.untracked.includes(g), onchange: () => draw() }));
    boxes.push(...mine);
    const all = h('button', { type: 'button', class: 'btn quiet', onclick: () => { const on = mine.some((b) => !b.checked); for (const b of mine) b.checked = on; draw(); } });
    return { sync: () => { const on = mine.some((b) => !b.checked); all.textContent = on ? 'All on' : 'All off'; all.setAttribute('aria-label', `${name}: turn all ${on ? 'on' : 'off'}`); },
      el: h('fieldset', { class: 'picks', 'aria-label': name }, h('div', { class: 'between' }, h('h3', {}, name), all), list.map((g, i) => h('label', {}, mine[i], h('span', {}, g.title)))) };
  });
  formDialog('Choose what to track', null, [
    h('p', { class: 'muted' }, 'A goal without a check stays out of the board, Orbit, Charts and updates. It waits under “Not tracked” at the bottom of Goals, with its history.'), sections.map((x) => x.el)], {
    extra: total,
    onsave: () => {
      const undo = track(ix, boxes.map((b) => [ix.byId.get(b.value), b.checked]));
      if (undo) toast(`${total.textContent}`, undo);
    },
  });
  draw();
}
let open = false; // whether the list is unfolded, while the app is open
export function untrackedList(ix) {
  const list = ix.untracked.filter((g) => g.year === app.year && (!app.category || core.categoryFamily(app.data, app.category).includes(g.categoryId)));
  const choose = h('button', { class: 'btn quiet', onclick: trackDialog }, 'Choose what to track');
  if (!list.length) return !app.category && ix.goals.some((g) => g.year === app.year) && h('div', { class: 'row asides' }, choose);
  return h('details', { class: 'card foldcard asides', open, ontoggle: (e) => { open = e.currentTarget.open; } }, h('summary', {}, h('span', {}, 'Not tracked'), h('small', {}, list.length)), h('ul', { class: 'rows' }, list.map((g) => h('li', { class: 'between' },
    h('a', { href: `#/goal/${g.id}` }, h('strong', {}, g.title), h('small', {}, categoryName(g.categoryId))), h('button', { class: 'btn quiet', 'aria-label': `Track ${g.title}`, onclick: () => trackOne(ix, g, true) }, 'Track')))), h('div', { class: 'row' }, choose));
}

// ---------- what would it take? ----------

// A slider for how much a week, and where that ends up. It only tries things out: nothing is saved. Gives { notes, body }: a word
// about its pace when there is one, and the slider when there is something left to do.
export function takes(ix, goal) {
  const look = core.outlook(ix, goal, today());
  const started = today() >= (goal.startDate ?? `${goal.year}-01-01`);
  if (ix.untracked.includes(goal)) return { notes: [] };
  const late = !goal.aside && canRestart(ix, [goal]);
  const back = goal.restart && h('div', { class: 'between strip' }, h('p', { class: 'muted' }, `Its pace starts from ${date(goal.restart.date)}.`), h('button', { class: 'btn quiet', onclick: () => { const undo = change(ix, core.family(ix, goal).filter((g) => g.restart).map((g) => ({ ...g, restart: null }))); save(); toast('Back to the first pace', undo); } }, 'Use the first pace'));
  const again = late && h('div', { class: 'between strip' }, h('p', {}, h('strong', {}, 'Fell off for a while? '), h('span', { class: 'muted' }, 'Spread what is left over the rest of the year.')), h('button', { class: 'btn', onclick: () => freshDialog(goal) }, 'Recalculate'));
  const notes = [again, back].filter(Boolean);
  if (!look || !(look.need && look.weeks > 0.1)) return { notes };
  const need = Math.abs(look.need);
  const sofar = look.sofar && look.sofar * Math.sign(look.left) > 0 ? Math.abs(look.sofar) : 0;
  // In the goal's own words: a week, or a month for something slower.
  const per = goal.rate?.per === 'day' ? { k: 1 / 7, name: 'day' } : goal.rate?.per === 'month' || (!goal.rate && Math.max(need, Math.abs(look.was)) < 1.5) ? { k: 365 / 84, name: 'month' } : { k: 1, name: 'week' };
  const most = Math.max(need, sofar, Math.abs(look.was)) * per.k * 2.5;
  const step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 5000].find((s) => most / s <= 60) ?? 10000;
  const top = Math.ceil(most / step) * step;
  const slider = h('input', { type: 'range', min: 0, max: top, step, 'aria-label': `How much a ${per.name}`, oninput: () => show() });
  const big = h('strong', {});
  const rest = h('span', { class: 'muted' }, `a ${per.name}`);
  const words = h('p', { class: 'takes', 'aria-live': 'polite' });
  const plot = h('div', {});
  const unit = look.unit === '%' ? 'points' : look.unit;
  const show = () => {
    const x = Number(slider.value);
    const rate = x / per.k;
    big.textContent = withUnit(Math.round(x * 100) / 100, unit);
    const done = core.finishDay(ix, goal, look, rate);
    const early = done && core.daysBetween(done, look.to);
    const at = look.now + Math.sign(look.left) * rate * look.weeks;
    const end = look.whole ? Math.floor(at + 1e-6) : Math.round(at * 10) / 10;
    slider.setAttribute('aria-valuetext', `${big.textContent} a ${per.name}`);
    words.replaceChildren(...(done && early >= 0 ? [h('strong', {}, `Done on ${date(done)}`), early > 6 ? `, ${early < 21 ? `${early} days` : `${Math.round(early / 7)} weeks`} early` : ', right on time'] : [h('strong', {}, `${amount(end, look.unit)} of ${withUnit(look.target, look.unit)}`), ` by ${date(look.to)}`, done ? `. Done on ${date(done, { year: 'numeric' })}` : ''].filter(Boolean)));
    const share = (v) => Math.min(1, Math.max(0, (v - look.start) / (look.target - look.start)));
    const from = goal.kind === 'level' || goal.kind === 'total' || goal.kind === 'list' || ix.kids(goal.id).length ? core.progressAt(ix, goal) : share(look.now);
    const days = core.daysOf(goal.year).length;
    const place = (d) => Math.min(1, core.daysBetween(`${goal.year}-01-01`, d) / days);
    const path = done && early >= 0 ? [[place(core.daysLater(done, 1)), 1], [1, 1]] : [[1, Math.max(from, share(at))]];
    plot.replaceChildren(charts.line(ix, [goal], goal.year, { path: started ? path : [[place(look.from), from], ...path] }));
  };
  const jump = (label, v) => h('button', { type: 'button', class: 'btn quiet', onclick: () => { slider.value = v; show(); } }, label);
  const fit = (weekly, up) => (up ? Math.ceil((weekly * per.k) / step - 0.02) : Math.round((weekly * per.k) / step)) * step;
  slider.value = fit(need, true);
  show();
  return { notes, body: h('div', { class: 'take' }, h('p', { class: 'figure' }, big, rest), slider,
    h('div', { class: 'row' }, jump('To finish on time', fit(need, true)), sofar > 0 && jump('Your pace so far', fit(sofar))), words, plot) };
}
