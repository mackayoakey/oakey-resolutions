// update.js: the one window for updating any goal. It lists every goal by category, and each is updated in place.
import * as core from './core.js';
import { app, appOf, today } from './store.js';
import { $, amount, closeDialog, date, h, icon, pct, showDialog, withUnit } from './ui.js';
import { addEntry, checkInFields, isBehind, logFields, paceText, stepOf, toggleDone, whereText } from './goals.js';

// Every goal is in one of these. The board counts them, and this window can show just one of them.
export const GROUPS = { behind: 'To catch up', ok: 'On pace', soon: 'Not started', done: 'Finished', mind: 'Keep in mind' };
export const groupOf = (ix, g) => ({ mind: 'mind', done: 'done', behind: 'behind', upcoming: 'soon' })[core.standing(ix, g, today()).state] ?? 'ok';

export function updateDialog(group = 'all') {
  let shown = group;
  let parent = null; // the goal whose sub-goals are unfolded
  let open = null; // the goal whose form is open
  const saved = new Map(); // what was saved in this window, by goal, so that it can be undone here
  const search = h('input', { type: 'search', placeholder: 'Find a goal', 'aria-label': 'Find a goal', autocomplete: 'off', oninput: () => draw() });
  const chips = h('div', { class: 'chips small', role: 'group', 'aria-label': 'Which goals' });
  const list = h('div', { class: 'updates' });

  const keepPlace = (id) => {
    const at = list.querySelector(`[data-goal="${CSS.escape(id)}"]`);
    at?.focus({ preventScroll: true });
    at?.scrollIntoView({ block: 'nearest' });
  };
  const done = (goal, text, undo) => {
    saved.set(goal.id, { text, undo });
    open = null;
    draw();
    keepPlace(goal.id);
  };
  const add = (goal, value, day = today(), note = '') => done(goal, goal.kind === 'level' ? withUnit(value, goal.unit) : `${value < 0 ? '−' : '+'}${amount(Math.abs(value), goal.unit)}`, addEntry(goal, value, day, note));

  function form(goal) {
    const error = h('p', { class: 'error', role: 'alert' });
    const mind = goal.kind === 'mind';
    return h('form', { class: 'upform', onsubmit: (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const value = Number(f.get('value'));
      if (mind && !value) return void (error.textContent = 'Choose how it has been going.');
      if (goal.kind !== 'level' && !value) return void (error.textContent = 'Enter an amount.');
      if (mind) done(goal, core.FEELINGS[value], addEntry(goal, value, f.get('date'), f.get('note').trim()));
      else add(goal, value, f.get('date'), f.get('note').trim());
    } }, mind ? checkInFields(goal) : logFields(goal), error, h('button', { class: 'btn primary big' }, mind ? 'Save check-in' : 'Save progress'));
  }

  function row(ix, goal) {
    const kids = ix.kids(goal.id);
    const nests = kids.length > 0;
    const plain = goal.kind === 'done' && !nests;
    const from = goal.source && !nests ? appOf(goal) : goal.follows && ix.byId.has(goal.follows) ? 'Another goal' : null;
    const just = saved.get(goal.id);
    const isOpen = nests ? parent === goal.id : open === goal.id;
    const toggle = () => {
      if (nests) parent = isOpen ? null : goal.id;
      else open = isOpen ? null : goal.id;
      draw();
      keepPlace(goal.id);
      if (!isOpen) list.querySelector('.upform')?.scrollIntoView({ block: 'nearest' });
    };
    const text = [h('strong', {}, goal.title), h('small', { class: isBehind(ix, goal) ? 'behind' : '' }, core.isMind(ix, goal) || plain ? [goal.detail, paceText(ix, goal)].filter(Boolean).join('. ') : `${whereText(ix, goal)}. ${paceText(ix, goal)}`)];
    const finished = core.progressAt(ix, goal) >= 1;
    const act = just ? h('span', { class: 'just', role: 'status' }, icon('check', 16), h('strong', {}, just.text), h('button', { type: 'button', class: 'btn quiet', 'aria-label': `Undo: ${goal.title}`, onclick: () => { just.undo(); saved.delete(goal.id); draw(); keepPlace(goal.id); } }, 'Undo'))
      : from ? h('small', {}, from)
      : nests ? h('strong', {}, pct(core.progressAt(ix, goal)))
      : plain ? h('button', { type: 'button', class: 'btn', 'aria-label': `${finished ? 'Not done yet' : 'Done'}: ${goal.title}`, onclick: () => done(goal, finished ? 'Not done' : 'Done', toggleDone(goal)) }, finished ? 'Not done' : 'Done')
      : ['total', 'limit'].includes(goal.kind) && stepOf(goal) === 1 ? h('button', { type: 'button', class: 'btn', 'aria-label': `Add 1 to ${goal.title}`, onclick: () => add(goal, 1) }, '+1')
      : h('button', { type: 'button', class: 'btn', 'aria-label': `Update ${goal.title}`, onclick: toggle }, goal.kind === 'mind' ? 'Check in' : goal.kind === 'level' ? 'Set' : 'Add');
    const can = !from && !plain && goal.kind !== 'list' || nests;
    return h('li', { class: isOpen ? 'isopen' : null }, h('div', { class: 'uprow' },
      can ? h('button', { type: 'button', class: 'upname', 'data-goal': goal.id, 'aria-expanded': String(isOpen), onclick: toggle }, text) : h('div', { class: 'upname', 'data-goal': goal.id, tabindex: -1 }, text), act),
    isOpen && (nests ? h('ul', { class: 'upkids' }, kids.map((k) => row(ix, k))) : form(goal)));
  }

  function draw() {
    const ix = core.index(app.data);
    const all = ix.goals.filter((g) => g.year === app.year && !g.parentId);
    const by = new Map(all.map((g) => [g.id, groupOf(ix, g)]));
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const cats = core.categories(app.data);
    const nameOf = (id) => cats.find((c) => c.id === id)?.name ?? '';
    const found = (g) => { const c = cats.find((x) => x.id === g.categoryId); const text = [...core.family(ix, g).map((x) => x.title), c?.name, nameOf(c?.parentId)].join(' ').toLowerCase(); return words.every((w) => text.includes(w)); };
    const linked = (g) => g.source && !ix.kids(g.id).length;
    // A goal that was just updated stays in view, even when it no longer belongs to the group.
    const goals = all.filter((g) => (words.length ? found(g) : shown === 'all' ? !linked(g) : by.get(g.id) === shown || core.family(ix, g).some((x) => saved.has(x.id))));
    const counts = Object.keys(GROUPS).map((k) => [k, [...by.values()].filter((v) => v === k).length]).filter(([k, n]) => n || k === shown);
    chips.replaceChildren(...[['all', all.length], ...counts].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(!words.length && k === shown), onclick: () => { shown = k; search.value = ''; draw(); } }, GROUPS[k] ?? 'All', h('small', {}, n))));
    const hidden = !words.length && shown === 'all' ? all.filter(linked) : [];
    const apps = [...new Set(hidden.map(appOf))].join(' and ');
    const sections = [...cats.map((c) => [c.parentId ? `${nameOf(c.parentId)} / ${c.name}` : c.name, goals.filter((g) => g.categoryId === c.id)]), ['No category', goals.filter((g) => !cats.some((c) => c.id === g.categoryId))]].filter(([, l]) => l.length);
    list.replaceChildren(...sections.map(([name, l]) => h('section', {}, h('h3', {}, name), h('ul', {}, l.map((g) => row(ix, g))))),
      !sections.length ? h('p', { class: 'muted' }, words.length ? 'No goal by that name.' : 'No goals here.') : '',
      hidden.length ? h('p', { class: 'muted' }, `${hidden.length} more ${hidden.length === 1 ? 'goal updates by itself' : 'goals update by themselves'} from ${apps}.`) : '');
  }
  draw();
  showDialog('Update goals', date(today(), { weekday: 'long', month: 'long' }), h('div', { class: 'uptop' }, h('div', { class: 'find' }, search, h('button', { type: 'button', class: 'btn', onclick: closeDialog }, 'Close')), chips), list);
  // On a phone this would open the keyboard over the list.
  if (matchMedia('(hover: hover)').matches) search.focus();
  else $('dialog').querySelector('.chips [aria-pressed="true"]')?.focus();
}
