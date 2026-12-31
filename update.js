// update.js: the window for updating any goal, and the guided catch-up that goes through them one at a time.
import * as core from './core.js';
import * as charts from './charts.js';
import { app, appOf, categoryName, put, save, setView, today, viewOf } from './store.js';
import { $, amount, choice, closeDialog, date, h, icon, menuButton, pct, showDialog, withUnit } from './ui.js';
import { addEntry, checkInFields, isBehind, paceText, saveUpdate, tally, toggleDone, updateFields, weekText, whereText } from './goals.js';
import { placeFields, placeText, readerOf, savePlace } from './reading.js';

// Every goal is in one of these. The board counts them, and this window can show just one of them.
export const GROUPS = { ok: 'On track', behind: 'Behind', done: 'Finished', soon: 'Not started yet', mind: 'Kept in mind' };
export const groupOf = (ix, g) => ({ mind: 'mind', done: 'done', behind: 'behind', upcoming: 'soon' })[core.standing(ix, g, today()).state] ?? 'ok';

let pressed = 0; // when a finger or the mouse last went down or up
let down = false;
for (const type of ['pointerdown', 'pointerup', 'pointercancel']) addEventListener(type, () => { pressed = Date.now(); down = type === 'pointerdown'; }, { passive: true, capture: true });
const pressing = () => down || Date.now() - pressed < 300;
const afterPress = (run) => setTimeout(() => (down ? afterPress(run) : run()), 30);

// Rows of goals whose numbers are changed right where they are. Every row stays in place while its numbers are brought up to
// date, so moving from one to the next never loses the keyboard's place. day() is the date the updates are for.
function sheet(day, changed = () => {}) {
  const parts = new Map(); // what brings each row up to date, by goal
  const opened = new Set(); // goals whose sub-goals are unfolded
  const saved = new Map(); // what was saved here, by goal: { entry, before }
  const refresh = () => { const ix = core.index(app.data); for (const part of parts.values()) part(ix); changed(ix); };
  // A press that leaves a number saves it. The rows are brought up to date after that press, so nothing moves from under it.
  const done = () => { save(); if (pressing()) afterPress(refresh); else refresh(); };

  // Changing a goal twice in a row corrects the first change, so its history has one update and not two.
  function record(goal, value, add) {
    const last = saved.get(goal.id);
    const same = last && last.entry.date === day() ? last.entry : null;
    const next = add ? core.tidy((same?.value ?? 0) + value) : value;
    const before = same ? last.before : goal.kind === 'mind' ? core.index(app.data).entries(goal.id).findLast((e) => e.date === day()) ?? null : null;
    const entry = put('entries', { ...(same ?? before ?? { goalId: goal.id, date: day(), note: '' }), value: next });
    saved.set(goal.id, { entry, before });
    if (add && !next) undo(goal);
    else done();
  }
  function undo(goal) {
    const { entry, before, back } = saved.get(goal.id);
    if (back) back();
    else put('entries', before ?? { ...entry, deleted: true });
    saved.delete(goal.id);
    done();
  }

  // A scripture goal opens the choice of book and chapter right under its row.
  function placeControl(goal) {
    const label = h('span', {});
    const under = h('div', { class: 'upplace', hidden: true });
    const button = h('button', { type: 'button', class: 'btn upmore', 'aria-expanded': 'false', 'aria-label': `Choose where you are in ${goal.title}`, onclick: () => toggle(under.hidden) }, label, icon('down', 16));
    const toggle = (open) => {
      under.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      if (!open) return;
      const error = h('p', { class: 'error', role: 'alert' });
      const form = h('form', { onsubmit: (e) => {
        e.preventDefault();
        const made = savePlace(goal, new FormData(form), day());
        if (typeof made === 'string') return void (error.textContent = made);
        const last = saved.get(goal.id);
        saved.set(goal.id, { entry: made.entry, text: made.text, back: () => { made.undo(); last?.back(); } });
        toggle(false);
        button.focus();
        done();
      } }, placeFields(goal), error, h('button', { class: 'btn primary' }, 'Save'));
      form.querySelector('[name=date]').closest('.pair').remove(); // The window has a date of its own, and a note after saving.
      under.replaceChildren(form);
    };
    return { el: button, under, update: (ix) => { label.textContent = placeText(ix, goal) || 'Choose where you are'; } };
  }

  // The part of a row that is changed: a number, a box to tick, or how it is going.
  function control(goal) {
    if (goal.kind === 'mind') {
      const box = h('div', { class: 'upfeel' }, choice(`mind:${goal.id}`, Object.entries(core.FEELINGS), null, (v) => record(goal, Number(v))));
      return { el: box, update: (ix) => { const e = ix.entries(goal.id).findLast((x) => x.date === day()); for (const r of box.querySelectorAll('input')) r.checked = Boolean(e) && Number(r.value) === e.value; } };
    }
    if (goal.kind === 'done') {
      const button = h('button', { type: 'button', class: 'btn updone', 'aria-label': `Done: ${goal.title}`, onclick: () => (saved.has(goal.id) ? undo(goal) : record(goal, core.currentValue(app.data, goal) ? 0 : 1)) }, icon('check', 16), h('span', {}));
      return { el: button, update: (ix) => { const is = core.progressAt(ix, goal) >= 1; button.setAttribute('aria-pressed', String(is)); button.lastChild.textContent = is ? 'Done' : 'Mark done'; } };
    }
    const money = /^[$€£]/.test(goal.unit ?? '');
    const of = h('span', { class: 'upof' });
    let typed = false; // what is being typed is never written over
    const field = h('input', { type: 'text', inputmode: 'decimal', oninput: () => { typed = true; }, autocomplete: 'off', enterkeyhint: 'next', onfocus: () => field.select(), onkeydown: (e) => {
      if (e.key === 'Escape' && field.value !== shown) { e.preventDefault(); e.stopPropagation(); typed = false; field.value = shown; }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const all = [...field.closest('.updates').querySelectorAll('.upset input')];
      (all[all.indexOf(field) + 1] ?? field).focus();
      if (document.activeElement === field) field.blur();
    }, onchange: () => {
      typed = false;
      const { now } = tally(core.index(app.data), goal, day());
      const next = field.value.trim() === shown ? null : core.readNumber(field.value, now);
      if (next == null || next === now) return void (field.value = shown);
      if (goal.kind === 'level') record(goal, next);
      else record(goal, core.tidy(next - now), true);
    } });
    let shown = '';
    return { el: h('label', { class: 'upset' }, money && h('span', {}, goal.unit[0]), field, of), update: (ix) => {
      const { now, of: target, when } = tally(ix, goal, day());
      shown = String(Math.round(now * 100) / 100);
      if (!typed) field.value = shown;
      field.setAttribute('aria-label', `${goal.title}, ${when || 'now'}, in ${goal.unit || 'all'}`);
      of.textContent = `${goal.kind === 'level' ? 'now, goal' : 'of'} ${withUnit(target, goal.unit)}${when ? ` ${when}` : ''}`;
    } };
  }

  const said = (goal, { entry, text }) => (text ? text : goal.kind === 'mind' ? core.FEELINGS[entry.value] : goal.kind === 'done' ? (entry.value ? 'Done' : 'Not done') : goal.kind === 'level' ? withUnit(entry.value, goal.unit) : `Now ${amount(tally(core.index(app.data), goal, day()).now, goal.unit)}`);

  function row(ix, goal) {
    const kids = ix.kids(goal.id);
    const reads = !goal.source && readerOf(ix, goal);
    const nests = !reads && (kids.length > 0 || goal.kind === 'list');
    const from = goal.source && !nests ? appOf(goal) : goal.follows && ix.byId.has(goal.follows) ? 'Another goal' : null;
    const pace = h('small');
    const bar = h('div', { class: 'upbar' });
    const state = h('div', { class: 'upstate' });
    const act = from ? { el: h('small', { class: 'upfrom' }), update: (x) => { act.el.textContent = `${whereText(x, goal)}. From ${from}`; } } : nests ? null : reads ? placeControl(goal) : control(goal);
    const under = nests && h('ul', { class: 'upkids', hidden: !opened.has(goal.id) }, kids.length ? kids.map((k) => row(ix, k)) : h('li', { class: 'muted' }, 'Nothing on this list yet. Add to it from the Goals tab.'));
    const more = nests && h('button', { type: 'button', class: 'btn upmore', 'aria-expanded': String(opened.has(goal.id)), 'aria-label': `Open ${goal.title}`, onclick: () => {
      const open = under.hidden;
      under.hidden = !open;
      opened[open ? 'add' : 'delete'](goal.id);
      more.setAttribute('aria-expanded', String(open));
    } }, h('span', {}), icon('down', 16));
    const note = h('div', { class: 'upnote', hidden: true });
    const li = h('li', { 'data-goal': goal.id, class: nests ? 'nests' : null }, h('div', { class: 'uprow' }, h('div', { class: 'upname' }, h('strong', {}, goal.title), pace), bar, act?.el ?? more, state), note, act?.under, under);
    let told = null;
    parts.set(goal.id, (x) => {
      const mind = core.isMind(x, goal);
      pace.textContent = [goal.detail, mind || goal.kind === 'done' && !nests ? paceText(x, goal) : [paceText(x, goal), weekText(x, goal)].filter(Boolean).join('. ')].filter(Boolean).join('. ');
      pace.className = isBehind(x, goal) ? 'behind' : '';
      bar.replaceChildren(...(mind || (goal.kind === 'done' && !nests) ? [] : [charts.bar(core.progressAt(x, goal), goal.title)]));
      act?.update(x);
      if (more) more.firstChild.textContent = whereText(x, goal);
      const just = saved.get(goal.id);
      if (just?.entry === told) return;
      told = just?.entry ?? null;
      if (!just) {
        note.hidden = true;
        return state.replaceChildren();
      }
      state.replaceChildren(h('span', { class: 'just', role: 'status' }, icon('check', 16), h('strong', {}, said(goal, just))), h('button', { type: 'button', class: 'link', 'aria-label': `Undo: ${goal.title}`, onclick: () => undo(goal) }, 'Undo'),
        h('button', { type: 'button', class: 'link', 'aria-label': `Add a note to ${goal.title}`, onclick: () => {
          note.hidden = !note.hidden;
          if (note.hidden) return;
          const text = h('input', { maxlength: 500, placeholder: 'A note about this update', 'aria-label': `Note for ${goal.title}`, value: saved.get(goal.id).entry.note ?? '', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); text.blur(); note.hidden = true; } }, onchange: () => {
            const mine = saved.get(goal.id);
            if (!mine) return;
            mine.entry = told = put('entries', { ...mine.entry, note: text.value.trim() });
            save();
          } });
          note.replaceChildren(text);
          text.focus();
        } }, 'Note'));
    });
    return li;
  }
  return { row, refresh, saved, clear: () => parts.clear() };
}

// A form for one goal. saved is called with the goal, what to say about it, and what takes it back.
function form(goal, saved) {
  const error = h('p', { class: 'error', role: 'alert' });
  const mind = goal.kind === 'mind';
  return h('form', { class: 'upform', onsubmit: (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!mind) {
      const made = saveUpdate(goal, f);
      return typeof made === 'string' ? void (error.textContent = made) : saved(goal, made.text, made.undo);
    }
    const value = Number(f.get('value'));
    if (!value) return void (error.textContent = 'Choose how it has been going.');
    saved(goal, core.FEELINGS[value], addEntry(goal, value, f.get('date'), f.get('note').trim()));
  } }, mind ? checkInFields(goal) : updateFields(goal), error, h('button', { class: 'btn primary big' }, mind ? 'Save check-in' : 'Save'));
}

// The orders the goals can be in. Anything but the first makes one list of all of them.
const SORTS = { category: 'By category', late: 'Furthest behind first', least: 'Least progress first', most: 'Most progress first', oldest: 'Longest since an update', name: 'A to Z' };
function sorted(ix, goals, by) {
  const now = new Map(goals.map((g) => {
    const st = core.standing(ix, g, today());
    const last = Math.max(0, ...core.family(ix, g).flatMap((x) => ix.entries(x.id).map((e) => new Date(e.date).getTime())));
    return [g.id, { late: core.isMind(ix, g) || st.p >= 1 ? 9 : st.p - st.e, least: core.isMind(ix, g) ? 9 : st.p, most: core.isMind(ix, g) ? 9 : -st.p, oldest: last }];
  }));
  return [...goals].sort((a, b) => (by === 'name' ? 0 : now.get(a.id)[by] - now.get(b.id)[by]) || a.title.localeCompare(b.title, undefined, { numeric: true }));
}

// The whole year's goals, a panel of its own color for each category. Everything is saved as soon as it is changed.
export function updateDialog(group = 'all') {
  let shown = group;
  let place = app.category ?? 'all'; // the category in view
  const when = h('input', { type: 'date', value: today(), max: today(), 'aria-label': 'The day these updates are for', onchange: () => { if (!when.value) when.value = today(); refresh(); } });
  const search = h('input', { type: 'search', placeholder: 'Find a goal', 'aria-label': 'Find a goal', autocomplete: 'off', oninput: () => draw() });
  let sort = SORTS[viewOf('sort')] ? viewOf('sort') : 'category';
  const rail = h('nav', { class: 'uprail', 'aria-label': 'Categories' });
  const chips = h('div', { class: 'chips small', role: 'group', 'aria-label': 'Which goals' });
  const list = h('div', { class: 'updates' });
  const { row, refresh, saved, clear } = sheet(() => when.value, tops);
  const cats = core.categories(app.data);
  const mains = cats.filter((c) => !c.parentId);
  const mainOf = (g) => { const c = cats.find((x) => x.id === g.categoryId); return c ? c.parentId ?? c.id : 'none'; };
  const goalsOf = (ix) => ix.goals.filter((g) => g.year === app.year && !g.parentId);
  if (place !== 'all') place = cats.find((c) => c.id === place)?.parentId ?? place;

  // The counts beside the list, which follow every change.
  function tops(ix) {
    const all = goalsOf(ix);
    const here = all.filter((g) => place === 'all' || mainOf(g) === place);
    const by = here.map((g) => groupOf(ix, g));
    const pick = (k) => () => { shown = k; search.value = ''; draw(); };
    chips.replaceChildren(...[['all', here.length], ...Object.keys(GROUPS).map((k) => [k, by.filter((v) => v === k).length])].filter(([k, n]) => n || k === shown)
      .map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(k === shown), onclick: pick(k) }, GROUPS[k] ?? 'All', h('small', {}, n))));
    see.textContent = `Show ${here.filter((g) => shown === 'all' || groupOf(ix, g) === shown).length} goals`;
    const entry = (id, name, goals) => goals.length > 0 && h('button', { type: 'button', 'aria-pressed': String(id === place), css: { '--c': id === 'all' ? 'var(--ink)' : charts.catColor(id) }, onclick: () => { place = id; search.value = ''; draw(); } },
      h('i', { 'aria-hidden': 'true' }), h('span', {}, name), h('small', {}, goals.length));
    rail.replaceChildren(...[entry('all', 'All goals', all), ...mains.map((c) => entry(c.id, c.name, all.filter((g) => mainOf(g) === c.id))), entry('none', 'No category', all.filter((g) => mainOf(g) === 'none'))].filter(Boolean));
  }

  function draw() {
    clear();
    const ix = core.index(app.data);
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const found = (g) => { const text = [...core.family(ix, g).map((x) => x.title), categoryName(g.categoryId)].join(' ').toLowerCase(); return words.every((w) => text.includes(w)); };
    const linked = (g) => g.source && !ix.kids(g.id).length;
    const goals = goalsOf(ix).filter((g) => (words.length ? found(g) : (place === 'all' || mainOf(g) === place) && (shown === 'all' || groupOf(ix, g) === shown || core.family(ix, g).some((x) => saved.has(x.id)))));
    const panel = (id, name) => {
      const mine = goals.filter((g) => mainOf(g) === id);
      if (!mine.length) return null;
      const byHand = mine.filter((g) => !linked(g));
      const auto = mine.filter(linked);
      const own = byHand.filter((g) => !cats.find((c) => c.id === g.categoryId)?.parentId);
      const subs = cats.filter((c) => c.parentId === id).map((c) => [c.name, byHand.filter((g) => g.categoryId === c.id)]).filter(([, l]) => l.length);
      const measured = core.measured(ix, mine);
      return h('section', { class: 'uppanel', css: { '--c': charts.catColor(id) } },
        h('h3', {}, h('span', {}, name), h('small', {}, `${mine.length} ${mine.length === 1 ? 'goal' : 'goals'}`), measured.length > 0 && h('strong', {}, pct(core.mean(measured, (g) => core.progressAt(ix, g))))),
        own.length > 0 && h('ul', {}, own.map((g) => row(ix, g))),
        subs.map(([title, l]) => [h('h4', {}, title), h('ul', {}, l.map((g) => row(ix, g)))]),
        auto.length > 0 && h('details', { class: 'upauto', open: words.length > 0 || shown !== 'all' || !byHand.length }, h('summary', {}, `${auto.length} ${auto.length === 1 ? 'updates by itself' : 'update by themselves'}, from ${[...new Set(auto.map(appOf))].join(' and ')}`), h('ul', {}, auto.map((g) => row(ix, g)))));
    };
    list.replaceChildren(...(sort === 'category' ? [...mains.map((c) => panel(c.id, c.name)), panel('none', 'No category')]
      : [goals.length > 0 && h('section', { class: 'uppanel flat', css: { '--c': place === 'all' ? 'var(--ink)' : charts.catColor(place) } }, h('h3', {}, h('span', {}, SORTS[sort]), h('small', {}, `${goals.length} ${goals.length === 1 ? 'goal' : 'goals'}`)), h('ul', {}, sorted(ix, goals, sort).map((g) => row(ix, g))))]).filter(Boolean));
    // On a phone the choices are folded away, so what they hide is said in one line.
    const on = [place !== 'all' && (cats.find((c) => c.id === place)?.name ?? 'No category'), shown !== 'all' && GROUPS[shown], when.value !== today() && `For ${date(when.value)}`].filter(Boolean);
    now.hidden = !on.length;
    now.replaceChildren(h('span', {}, on.join(', ')), h('button', { type: 'button', class: 'btn quiet', onclick: () => { place = 'all'; shown = 'all'; when.value = today(); draw(); } }, 'Clear'));
    tools.filter.classList.toggle('on', on.length > 0);
    if (!goals.length) list.append(h('p', { class: 'muted upnone' }, words.length ? 'No goal by that name.' : 'No goals here.'));
    list.scrollTop = 0;
    refresh();
  }
  const left = waiting().length;
  const now = h('div', { class: 'upnow', hidden: true });
  const see = h('button', { type: 'button', class: 'btn primary upsee', onclick: () => fold('filtering') });
  // On a phone search and filters open from the icons at the top, one at a time.
  const fold = (name) => {
    for (const x of ['finding', 'filtering']) box.classList.toggle(x, x === name && !box.classList.contains(x));
    tools.search.setAttribute('aria-expanded', String(box.classList.contains('finding')));
    tools.filter.setAttribute('aria-expanded', String(box.classList.contains('filtering')));
    if (box.classList.contains('finding')) search.focus();
    else if (search.value) { search.value = ''; draw(); }
  };
  const sorter = (cls, content) => menuButton({ label: 'Sort', cls, content, items: () => Object.entries(SORTS).map(([id, label]) => ({ label, checked: id === sort, run: () => { sort = id; setView('sort', id); draw(); } })) });
  const tools = {
    search: h('button', { type: 'button', class: 'icon', 'aria-label': 'Search', 'aria-expanded': 'false', onclick: () => fold('finding') }, icon('search', 20)),
    filter: h('button', { type: 'button', class: 'icon', 'aria-label': 'Filter', 'aria-expanded': 'false', onclick: () => fold('filtering') }, icon('filter', 20)),
    sort: sorter('icon', icon('sort', 20)),
  };
  const box = h('div', { class: 'upbox' }, rail, h('div', { class: 'upmain' },
    h('div', { class: 'uptools' }, search, h('label', { class: 'upday' }, h('span', {}, 'For'), when), h('div', { class: 'upsort' }, sorter('btn', [icon('sort', 16), 'Sort'])), left > 0 && h('button', { type: 'button', class: 'btn guided', onclick: catchUpDialog }, `One at a time (${left})`)),
    chips, see, now, today() < `${app.year}-01-01` && h('p', { class: 'muted uphint' }, `${app.year} has not started. What you enter now already counts toward it.`), list));
  showDialog('Update goals', null, box);
  $('dialog').classList.add('wide', 'updating');
  $('dialog').querySelector('.dhead > div').append(h('p', { class: 'muted' }, 'Change any number. It saves by itself.'));
  $('dialog').querySelector('.dhead > .icon').before(h('div', { class: 'uptoolbar' }, tools.search, tools.filter, tools.sort));
  draw();
  // On a phone this would open the keyboard over the list.
  if (matchMedia('(hover: hover)').matches) search.focus();
  else $('dialog').querySelector('.dhead > .icon').focus({ focusVisible: false });
}

// ---------- catching up ----------
// One goal at a time, starting with the one that has waited longest. Saving or skipping a goal moves it to the back, and it
// does not come up again that day, so stopping halfway loses nothing.
const seenId = (g) => `seen:${g.id}`;
export function waiting(ix = core.index(app.data)) {
  const seen = new Map(app.data.settings.filter((x) => x.id.startsWith('seen:')).map((x) => [x.id, x.at]));
  const from = new Date(`${today()}T00:00`).getTime();
  const places = new Map(core.categories(app.data).map((c, i) => [c.id, i]));
  return ix.goals.filter((g) => g.year === app.year && !g.parentId && (core.isMind(ix, g) || core.progressAt(ix, g) < 1) && (!g.source || ix.kids(g.id).length))
    .map((g) => ({ g, at: Math.max(seen.get(seenId(g)) ?? 0, ...core.family(ix, g).flatMap((x) => ix.entries(x.id).filter((e) => !e.feed).map((e) => e.createdAt))), place: places.get(g.categoryId) ?? 999 }))
    .filter((x) => x.at < from).sort((a, b) => a.at - b.at || a.place - b.place).map((x) => x.g);
}

export function catchUpDialog() {
  const queue = waiting().map((g) => g.id);
  const total = queue.length;
  const box = h('div', { class: 'catchup' });
  let at = 0;
  let count = 0;
  let last = null; // the update just saved, which can be undone on the next goal
  const seen = (goal) => { put('settings', { id: seenId(goal), at: Date.now() }); save(); };
  const go = (to) => { at = to; draw(); $('dialog').scrollTop = 0; };
  const add = (goal, text, undo) => {
    count++;
    last = { title: goal.title, text, undo, from: at };
    go(at + 1);
  };

  function step(ix, goal) {
    const nests = !readerOf(ix, goal) && (ix.kids(goal.id).length > 0 || goal.kind === 'list');
    const plain = goal.kind === 'done' && !nests;
    const skip = h('button', { type: 'button', class: 'btn big', onclick: () => { last = null; seen(goal); go(at + 1); } }, plain ? 'Not yet' : 'Nothing new');
    return [h('div', { class: 'stephead' }, h('small', {}, categoryName(goal.categoryId)), h('h3', {}, goal.title), h('p', { class: isBehind(ix, goal) ? 'behind' : 'muted' }, core.isMind(ix, goal) || plain ? paceText(ix, goal) : `${whereText(ix, goal)}. ${paceText(ix, goal)}`), weekText(ix, goal) && h('p', { class: 'muted' }, weekText(ix, goal))),
      nests ? parts(goal) : plain ? h('button', { type: 'button', class: 'btn primary big', onclick: () => add(goal, 'Done', toggleDone(goal)) }, 'It’s done') : form(goal, add),
      nests ? h('button', { type: 'button', class: 'btn primary big', onclick: () => { last = null; seen(goal); go(at + 1); } }, 'Next') : skip];
  }
  // A goal with sub-goals shows them all, and each is updated in place.
  function parts(goal) {
    const before = count;
    const { row, refresh, saved } = sheet(today, () => { count = before + saved.size; });
    const ix = core.index(app.data);
    const kids = ix.kids(goal.id);
    const list = h('ul', { class: 'updates' }, kids.length ? kids.map((k) => row(ix, k)) : h('li', { class: 'muted' }, 'Nothing on this list yet. Add to it from the Goals tab.'));
    refresh();
    return list;
  }

  function draw() {
    const ix = core.index(app.data);
    while (at < total && !ix.byId.has(queue[at])) at++;
    const goal = ix.byId.get(queue[at]);
    box.replaceChildren(...[
      total > 0 && h('div', { class: 'steprow' }, h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Goals gone through', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': at }, h('i', { css: { width: `${at / total * 100}%` } })), h('small', {}, goal ? `${at + 1} of ${total}` : `${total} of ${total}`)),
      last && h('p', { class: 'just', role: 'status' }, icon('check', 16), h('span', {}, `${last.title}: ${last.text}`), h('button', { type: 'button', class: 'btn quiet', onclick: () => { const { undo, from } = last; undo(); last = null; count--; go(from); } }, 'Undo')),
      goal ? step(ix, goal) : [h('h3', {}, 'You’re all caught up'), h('p', { class: 'muted' }, count ? `${count} ${count === 1 ? 'update' : 'updates'} saved.` : 'Nothing else needs an update today.'), h('button', { type: 'button', class: 'btn primary big', onclick: closeDialog }, 'Close')],
      goal && at > 0 && h('button', { type: 'button', class: 'btn quiet', onclick: () => { last = null; go(at - 1); } }, 'Back'),
    ].flat(3).filter(Boolean));
  }
  draw();
  showDialog('Catch up', date(today(), { weekday: 'long', month: 'long' }), box);
}
