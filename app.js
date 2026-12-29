// app.js: the screens, and saving. The goal logic is in core.js.
import * as core from './core.js';
import * as sources from './sources.js';
import { checkRepo, readData, readOther, writeData } from './github.js';

const VERSION = '0.2.1';
// Every app on mackayoakey.github.io shares this storage, so each key starts with "resolutions.".
const KEY = { data: 'resolutions.data', sync: 'resolutions.sync', apps: 'resolutions.apps' };

const load = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
const saved = load(KEY.data);
let data = core.isValidData(saved) ? saved : core.emptyData();
let cfg = load(KEY.sync);
// What was last read from the other apps, by app: { at, metrics, error }. Kept so the goal form works offline.
let apps = load(KEY.apps) ?? {};
let status = cfg ? 'Not synced yet' : 'Only on this device';
const today = () => core.toISO(new Date());
// Late in December people plan the next year, so the app opens on it.
const now = new Date();
let year = now.getMonth() === 11 && now.getDate() >= 15 ? now.getFullYear() + 1 : now.getFullYear();

// ---------- building the page (text is always set as text, never as HTML) ----------

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}
const $ = (id) => document.getElementById(id);
const pct = (n) => `${Math.floor(n * 100)}%`;
const num = (n) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', {}, hint));
const PACE = { done: '✓ Done', 'on-track': 'On track', behind: 'Behind pace', upcoming: 'Not started yet', open: 'To do' };

function bar(value, mark, label) {
  const el = h('div', { class: 'bar', role: 'progressbar', 'aria-label': label, 'aria-valuenow': Math.floor(value * 100), 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i'));
  el.firstChild.style.width = `${value * 100}%`;
  if (mark != null) {
    const m = h('b', { title: 'Where today falls' });
    m.style.left = `${mark * 100}%`;
    el.append(m);
  }
  return el;
}

// ---------- saving and syncing ----------

function store() {
  try {
    localStorage.setItem(KEY.data, JSON.stringify(data));
  } catch {
    status = 'Could not save on this device';
  }
}

function save() {
  store();
  render();
  clearTimeout(save.timer);
  save.timer = setTimeout(sync, 1500);
}

function put(list, item) {
  const at = Date.now();
  const i = data[list].findIndex((x) => x.id === item.id);
  const next = { createdAt: at, ...item, id: item.id ?? core.newId(), updatedAt: at };
  if (i < 0) data[list].push(next);
  else data[list][i] = next;
}

// ---------- the connected apps ----------

const metrics = () => Object.values(apps).flatMap((a) => a.metrics ?? []);
const metricOf = (goal) => metrics().find((m) => m.id === goal.source);
const appOf = (goal) => sources.APPS[goal.source.split(':')[0]]?.name ?? 'another app';

const READ = {
  async fitness() {
    const repo = sources.APPS.fitness.repo;
    const pb = await readOther(cfg, repo, 'data/personal-bests.json');
    let runs = [];
    let note = '';
    try {
      runs = (await readOther(cfg, repo, 'strava/runs.json')).runs ?? [];
    } catch (e) {
      // No runs file just means Strava was never set up. Anything else would make days and miles look lower than they are.
      if (e.status !== 404) throw e;
    }
    if (!runs.length) note = 'No Strava runs yet.';
    return { metrics: sources.fitnessMetrics(pb, runs), note };
  },
  async ltm() {
    const state = await readOther(cfg, sources.APPS.ltm.repo, 'ltm/state.json');
    let history = null;
    let note = '';
    try {
      const page = await fetch('/oakey-ltm/index.html');
      if (!page.ok) throw new Error('The language hours in Oakey LTM could not be read.');
      history = sources.readHistory(await page.text());
    } catch {
      note = 'Language hours could not be read. Words and projects are fine.';
    }
    const list = sources.ltmMetrics(state, history);
    const last = list.find((m) => m.id === 'ltm:hours')?.points.at(-1)?.[0];
    return { metrics: list, note: note || (last ? `Hours go up to ${last}.` : '') };
  },
};

// Goals linked to an app are brought in line with what was last read from it. Returns whether anything changed.
function applyFeeds() {
  const changes = sources.feedChanges(data, metrics());
  if (!changes.length) return false;
  const changed = new Map(changes.map((e) => [e.id, e]));
  data.entries = [...data.entries.filter((e) => !changed.has(e.id)), ...changed.values()];
  return true;
}

let reading = null;
function readApps(force) {
  const last = Math.max(0, ...Object.values(apps).map((a) => a.tried ?? 0));
  if (!cfg || (!force && Date.now() - last < 5 * 60000)) return Promise.resolve();
  return (reading ??= readAppsOnce().finally(() => (reading = null)));
}

async function readAppsOnce() {
  await Promise.all(Object.keys(READ).map(async (id) => {
    const tried = Date.now();
    try {
      const got = await READ[id]();
      apps[id] = { ...got, at: tried, tried };
    } catch (e) {
      const access = [403, 404].includes(e.status);
      const error = access ? 'needs-access' : e instanceof TypeError ? 'Offline. Showing what was last read.' : e.message;
      apps[id] = { ...apps[id], tried, error };
    }
  }));
  if (!cfg) return;
  try {
    localStorage.setItem(KEY.apps, JSON.stringify(apps));
  } catch { /* It is read again next time. */ }
  if (applyFeeds()) {
    store();
    sync();
  }
  if (!$('dialog').open && !document.activeElement?.matches('input, select')) render();
}

let running = null;
function sync() {
  if (!cfg) return Promise.resolve();
  // A change made during a sync is picked up by one more round.
  if (running) return (running = running.then(syncOnce));
  running = syncOnce();
  const mine = running;
  mine.finally(() => running === mine && (running = null));
  return mine;
}

async function syncOnce() {
  if (!cfg) return;
  setStatus('Syncing…');
  try {
    for (let attempt = 0; ; attempt++) {
      const remote = await readData(cfg);
      if (remote.data && !core.isValidData(remote.data)) throw new Error('The data file on GitHub is damaged. Nothing was changed.');
      const before = core.fingerprint(data);
      data = core.merge(data, remote.data);
      store();
      // Redrawing while someone types would lose their text, so wait for the dialog to close.
      if (core.fingerprint(data) !== before && !$('dialog').open) render();
      if (core.fingerprint(data) === core.fingerprint(remote.data)) break;
      try {
        await writeData(cfg, remote.sha, data);
        break;
      } catch (e) {
        // Another device saved first: read again and join both.
        if (![409, 422].includes(e.status) || attempt >= 3) throw e;
      }
    }
    setStatus('Synced');
  } catch (e) {
    setStatus(navigator.onLine === false || e instanceof TypeError ? 'Offline. Saved on this device' : e.message);
  }
}

function setStatus(text) {
  status = text;
  for (const el of document.querySelectorAll('[data-status]')) el.textContent = text;
}

// ---------- dialogs ----------

function openDialog(title, body, onSave, extra) {
  const error = h('p', { class: 'error', role: 'alert' });
  const form = h('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const problem = onSave(new FormData(form));
      if (problem) error.textContent = problem;
      else {
        $('dialog').close();
        save();
      }
    },
  }, h('h2', {}, title), body, error,
    h('div', { class: 'row end' }, extra, h('button', { type: 'button', class: 'btn', onclick: () => $('dialog').close() }, 'Cancel'), h('button', { class: 'btn primary' }, 'Save')));
  $('dialog').replaceChildren(form);
  $('dialog').showModal();
}

const removeButton = (question, remove) => {
  let armed = false;
  return h('button', {
    type: 'button',
    class: 'btn danger',
    onclick: (e) => {
      if (!armed) {
        armed = true;
        e.target.textContent = question;
        return;
      }
      remove();
      $('dialog').close();
      save();
    },
  }, 'Delete');
};

function goalDialog(goal, parent) {
  const available = metrics();
  const g = goal ?? { kind: 'total', year, categoryId: parent?.categoryId, parentId: parent?.id ?? null };
  const kind = h('select', { name: 'kind' }, Object.entries(core.KINDS).map(([k, v]) => h('option', { value: k, selected: k === g.kind }, v.label)));
  const hint = h('small');
  const numbers = h('div', { class: 'grid' },
    field('Start', h('input', { name: 'start', type: 'number', step: 'any', inputmode: 'decimal', value: g.start ?? 0 })),
    field('Goal', h('input', { name: 'target', type: 'number', step: 'any', inputmode: 'decimal', value: g.target ?? '' })),
    field('Unit', h('input', { name: 'unit', maxlength: 20, placeholder: 'chapters', value: g.unit ?? '' })));
  // Linked goals: the app decides how it is measured, and fills in a starting point that can be changed.
  const groups = Map.groupBy ? Map.groupBy(available, (m) => m.group) : available.reduce((out, m) => out.set(m.group, [...(out.get(m.group) ?? []), m]), new Map());
  const lost = g.source && !available.some((m) => m.id === g.source);
  const source = h('select', { name: 'source' }, h('option', { value: '' }, 'I update it myself'),
    lost && h('option', { value: g.source, selected: true }, `From ${appOf(g)}`),
    [...groups].map(([name, list]) => h('optgroup', { label: name }, list.map((m) => h('option', { value: m.id, selected: m.id === g.source }, m.label)))));
  const sourceHint = h('small');
  let filled = {};
  const pick = () => {
    const m = available.find((x) => x.id === source.value);
    const form = source.form;
    if (!m) return show();
    kind.value = sources.kindOf(m);
    const next = sources.suggest(m, year);
    for (const name of ['title', 'unit', 'start', 'target']) {
      const input = form.elements[name];
      // Keep a name the person typed. The numbers belong to the old measure, so replace them.
      if (name !== 'title' || !input.value.trim() || input.value === filled.title) input.value = next[name] ?? '';
    }
    filled = next;
    show();
  };
  source.addEventListener('change', pick);
  const show = () => {
    const m = available.find((x) => x.id === source.value);
    kind.closest('label')?.toggleAttribute('hidden', Boolean(source.value));
    sourceHint.textContent = !source.value ? '' : !m ? 'This is not available right now. Its progress so far is kept.'
      : `${{ add: 'Everything logged between the two dates below is added up.', level: 'Follows the latest value you logged.', best: `Counts your ${m.lower ? 'lowest' : 'highest'} result between the two dates below.` }[m.mode]}${['min', 'hr'].includes(m.unit) ? ' Enter times as decimals: 25.5 is 25:30.' : ''}`;
    hint.textContent = core.KINDS[kind.value].hint;
    numbers.hidden = kind.value === 'done';
  };
  kind.addEventListener('change', show);
  openDialog(goal ? 'Edit goal' : parent ? `New part of “${parent.title}”` : `New goal for ${year}`, [
    field('Name', h('input', { name: 'title', required: true, maxlength: 120, value: g.title ?? '' })),
    !g.parentId && field('Category', h('select', { name: 'categoryId' }, h('option', { value: '' }, 'No category'), core.categories(data).map((c) => h('option', { value: c.id, selected: c.id === g.categoryId }, c.name)))),
    (available.length > 0 || g.source) && h('label', { class: 'field' }, h('span', {}, 'Where progress comes from'), source, sourceHint),
    h('label', { class: 'field' }, h('span', {}, 'How to measure it'), kind, hint),
    numbers,
    h('div', { class: 'grid' },
      field('Starts', h('input', { name: 'startDate', type: 'date', required: true, value: g.startDate ?? `${g.year}-01-01` })),
      field('Finish by', h('input', { name: 'due', type: 'date', required: true, value: g.due ?? `${g.year}-12-31` }))),
  ], (f) => {
    const title = f.get('title').trim();
    const k = f.get('kind');
    if (!title) return 'Give the goal a name.';
    if (f.get('due') < f.get('startDate')) return 'The finish date is before the start date.';
    const start = Number(f.get('start') || 0);
    const target = Number(f.get('target'));
    if (k !== 'done' && (f.get('target') === '' || target === start)) return 'Enter a goal number that is different from the start.';
    const linked = available.find((m) => m.id === f.get('source'));
    // Without this, a time goal starting from 0 would look finished on the first run.
    if (linked?.lower && start <= target) return 'Lower is better for this one, so the start should be higher than the goal.';
    put('goals', {
      ...g, title, kind: k, source: f.get('source') || null,
      categoryId: g.parentId ? g.categoryId : f.get('categoryId') || null,
      start: k === 'done' ? null : start, target: k === 'done' ? null : target, unit: f.get('unit').trim(),
      startDate: f.get('startDate'), due: f.get('due'),
    });
    applyFeeds();
  }, goal && removeButton('Delete it and its parts?', () => {
    const drop = (x) => {
      core.childrenOf(data, x.id).forEach(drop);
      put('goals', { ...x, deleted: true });
    };
    drop(goal);
  }));
  show();
}

// The history of a linked goal. It is changed in the other app, not here.
function historyDialog(goal) {
  const list = core.entriesOf(data, goal.id).reverse();
  const m = metricOf(goal);
  $('dialog').replaceChildren(h('h2', {}, goal.title),
    h('p', { class: 'muted' }, `From ${appOf(goal)}${m ? `: ${m.label}` : ''}. To change it, log it there.`),
    list.length ? h('ul', { class: 'history' }, list.slice(0, 60).map((e) => h('li', {}, h('span', {}, `${e.date}: ${goal.kind === 'total' ? '+' : ''}${num(e.value)} ${goal.unit}`)))) : h('p', {}, 'Nothing logged in these dates yet.'),
    h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => $('dialog').close() }, 'Close')));
  $('dialog').showModal();
}

function updateDialog(goal) {
  const list = core.entriesOf(data, goal.id).reverse();
  const unit = goal.unit ? ` (${goal.unit})` : '';
  openDialog(goal.title, [
    h('div', { class: 'grid' },
      field(goal.kind === 'total' ? `Add${unit}` : `Now at${unit}`, h('input', { name: 'value', type: 'number', step: 'any', inputmode: 'decimal', required: true, autofocus: true })),
      field('Date', h('input', { name: 'date', type: 'date', required: true, value: today() }))),
    field('Note (optional)', h('input', { name: 'note', maxlength: 200 })),
    list.length > 0 && h('ul', { class: 'history' }, list.slice(0, 30).map((e) => {
      const li = h('li', {}, h('span', {}, `${e.date}: ${goal.kind === 'total' && e.value >= 0 ? '+' : ''}${num(e.value)}${e.note ? `, ${e.note}` : ''}`),
        h('button', { type: 'button', class: 'link', 'aria-label': `Remove the ${e.date} update`, onclick: () => { put('entries', { ...e, deleted: true }); li.remove(); save(); } }, 'Remove'));
      return li;
    })),
  ], (f) => {
    put('entries', { goalId: goal.id, value: Number(f.get('value')), date: f.get('date'), note: f.get('note').trim() });
  });
}

function toggleDone(goal) {
  put('entries', { goalId: goal.id, value: core.currentValue(data, goal) ? 0 : 1, date: today(), note: '' });
  save();
}

// ---------- screens ----------

const yearPicker = () => h('div', { class: 'row year' },
  h('button', { class: 'btn', 'aria-label': 'Previous year', onclick: () => { year--; render(); } }, '‹'),
  h('strong', {}, String(year)),
  h('button', { class: 'btn', 'aria-label': 'Next year', onclick: () => { year++; render(); } }, '›'));

function home() {
  const s = core.summary(data, year);
  const passed = core.expected({ year }, today());
  if (!s.count) {
    return [yearPicker(), h('section', { class: 'card empty' }, h('h2', {}, `No goals for ${year} yet`), h('p', {}, 'Add your first one and it will show up here.'), h('button', { class: 'btn primary', onclick: () => goalDialog() }, 'Add a goal'))];
  }
  return [
    yearPicker(),
    h('section', { class: 'card' },
      h('p', { class: 'big' }, pct(s.progress)),
      h('p', { class: 'muted' }, `of the way through your ${year} goals. ${s.done} of ${s.count} done.`),
      bar(s.progress, passed, 'All goals'),
      h('p', { class: 'muted small' }, `The line marks today: ${pct(passed)} of ${year} has passed.`)),
    h('section', { class: 'card' }, h('h2', {}, 'By category'),
      s.rows.map((r) => h('div', { class: 'catrow' },
        h('div', { class: 'row between' }, h('span', {}, r.category?.name ?? 'No category'), h('span', { class: 'muted' }, `${pct(r.progress)}, ${r.done} of ${r.count} done`)),
        bar(r.progress, passed, r.category?.name ?? 'No category')))),
  ];
}

function goalCard(goal, depth = 0) {
  const kids = core.childrenOf(data, goal.id);
  const p = core.progress(data, goal);
  const state = core.pace(data, goal, today());
  const detail = kids.length ? `${kids.length} ${kids.length === 1 ? 'part' : 'parts'}`
    : goal.kind === 'done' ? `By ${goal.due}` : `${num(core.currentValue(data, goal))} of ${num(goal.target)} ${goal.unit}`.trim();
  return h('article', { class: depth ? 'goal part' : 'card goal' },
    h('div', { class: 'row between' }, h('h3', {}, goal.title), h('span', { class: `pace ${state}` }, PACE[state])),
    bar(p, core.expected(goal, today()), goal.title),
    h('div', { class: 'row between' }, h('span', { class: 'muted' }, `${pct(p)} · ${detail}`),
      h('div', { class: 'row' },
        depth < 2 && h('button', { class: 'link', 'aria-label': `Add a part to ${goal.title}`, onclick: () => goalDialog(null, goal) }, '+ Part'),
        h('button', { class: 'link', 'aria-label': `Edit ${goal.title}`, onclick: () => goalDialog(goal) }, 'Edit'),
        !kids.length && goal.source && h('button', { class: 'btn', 'aria-label': `History of ${goal.title}`, onclick: () => historyDialog(goal) }, 'History'),
        !kids.length && !goal.source && h('button', { class: 'btn primary', 'aria-label': `Update ${goal.title}`, onclick: () => (goal.kind === 'done' ? toggleDone(goal) : updateDialog(goal)) }, goal.kind !== 'done' ? 'Update' : p ? 'Undo' : 'Done'))),
    goal.source && !kids.length && h('p', { class: 'muted small' }, `Updates from ${appOf(goal)}`),
    kids.map((k) => goalCard(k, depth + 1)));
}

function goals() {
  const top = core.goalsOf(data, year).filter((g) => !g.parentId);
  const cats = core.categories(data);
  const groups = [...cats.map((c) => [c.name, top.filter((g) => g.categoryId === c.id)]), ['No category', top.filter((g) => !cats.some((c) => c.id === g.categoryId))]];
  return [
    h('div', { class: 'row between' }, yearPicker(), h('button', { class: 'btn primary', onclick: () => goalDialog() }, '+ Goal')),
    !top.length && h('p', { class: 'muted' }, `No goals for ${year} yet.`),
    groups.filter(([, list]) => list.length).map(([name, list]) => h('section', {}, h('h2', {}, name), list.map((g) => goalCard(g)))),
  ];
}

function categoryEditor() {
  const input = h('input', { name: 'name', maxlength: 40, placeholder: 'Category name', 'aria-label': 'Category name' });
  const add = (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    put('categories', { name, order: Date.now() });
    save();
    document.querySelector('.addcat input')?.focus();
  };
  return [
    h('ul', { class: 'cats' }, core.categories(data).map((c) => h('li', { class: 'row between' }, h('span', {}, c.name),
      h('div', { class: 'row' },
        h('button', { class: 'link', 'aria-label': `Rename ${c.name}`, onclick: () => openDialog('Rename category', field('Name', h('input', { name: 'name', required: true, maxlength: 40, value: c.name })), (f) => {
          const name = f.get('name').trim();
          if (!name) return 'Enter a name.';
          put('categories', { ...c, name });
        }, removeButton('Delete? Goals are kept', () => put('categories', { ...c, deleted: true }))) }, 'Edit'))))),
    h('form', { class: 'row addcat', onsubmit: add }, input, h('button', { class: 'btn' }, 'Add')),
  ];
}

function onboarding() {
  return [h('section', { class: 'card' }, h('h1', {}, 'Welcome to Resolutions'),
    h('p', {}, 'Start by naming the areas of life you want goals in. You can change these at any time.'),
    categoryEditor(),
    h('button', { class: 'btn primary wide', disabled: !core.categories(data).length, onclick: () => { data.onboarded = true; location.hash = '#/goals'; save(); } }, 'Continue')),
  h('p', { class: 'muted center' }, 'Already set up on another device? ', h('a', { href: '#/settings' }, 'Connect sync instead'))];
}

function appsCard() {
  const when = (t) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const blocked = Object.keys(sources.APPS).filter((id) => apps[id]?.error === 'needs-access');
  const check = async (e) => {
    e.target.disabled = true;
    e.target.textContent = 'Checking…';
    await readApps(true);
    render();
  };
  return h('section', { class: 'card' }, h('h2', {}, 'Connected apps'),
    h('p', { class: 'muted' }, 'Goals can take their progress from these. Resolutions reads them and never changes them.'),
    h('ul', { class: 'cats' }, Object.entries(sources.APPS).map(([id, app]) => {
      const a = apps[id] ?? {};
      const state = a.error === 'needs-access' ? 'Needs access' : a.error ? a.error : a.at ? `✓ Read ${when(a.at)}. ${a.note ?? ''}` : 'Not read yet';
      return h('li', { class: 'app' }, h('strong', {}, app.name), h('span', { class: a.error ? 'error' : 'muted' }, state));
    })),
    blocked.length > 0 && h('div', {},
      h('p', {}, 'Let your sync token read them. The token itself stays the same, so there is nothing to paste:'),
      h('ol', {},
        h('li', {}, h('a', { href: 'https://github.com/settings/personal-access-tokens', target: '_blank', rel: 'noopener' }, 'Open your tokens on GitHub'), ' and choose the one for Resolutions.'),
        h('li', {}, 'Choose Edit. Under Repository access, add ', blocked.map((id) => sources.APPS[id].repo).join(' and '), `, and keep ${cfg.repo}.`),
        h('li', {}, 'Save, then come back and press Check again.'))),
    h('button', { class: `btn${blocked.length ? ' primary' : ''}`, onclick: check }, blocked.length ? 'Check again' : 'Read now'));
}

function settings() {
  const error = h('p', { class: 'error', role: 'alert' });
  const connect = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const button = e.submitter;
    const next = { owner: f.get('owner').trim(), repo: f.get('repo').trim(), token: f.get('token').trim() };
    error.textContent = 'Checking…';
    if (button) button.disabled = true;
    try {
      await checkRepo(next);
      cfg = next;
      localStorage.setItem(KEY.sync, JSON.stringify(cfg));
      await sync();
      await readApps(true);
      render();
    } catch (err) {
      error.textContent = err instanceof TypeError ? 'Could not reach GitHub. Check your connection.' : err.message;
      if (button) button.disabled = false;
    }
  };
  return [
    h('section', { class: 'card' }, h('h2', {}, 'Sync between devices'),
      h('p', { class: 'muted', 'data-status': true }, status),
      cfg ? [h('p', {}, `Connected to ${cfg.owner}/${cfg.repo}.`), h('div', { class: 'row' },
        h('button', { class: 'btn primary', onclick: sync }, 'Sync now'),
        h('button', { class: 'btn', onclick: () => { cfg = null; apps = {}; localStorage.removeItem(KEY.apps); localStorage.removeItem(KEY.sync); status = 'Only on this device'; render(); } }, 'Disconnect this device'))]
      : h('form', { onsubmit: connect },
        field('GitHub username', h('input', { name: 'owner', required: true, value: 'mackayoakey', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false' })),
        field('Private data repository', h('input', { name: 'repo', required: true, value: 'oakey-resolutions-data', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false' })),
        field('Access token', h('input', { name: 'token', type: 'password', required: true, autocomplete: 'off' }), 'Kept on this device only. It is never part of your goals file.'),
        error, h('button', { class: 'btn primary' }, 'Connect'))),
    cfg && appsCard(),
    data.onboarded && h('section', { class: 'card' }, h('h2', {}, 'Categories'), categoryEditor()),
    h('section', { class: 'card' }, h('h2', {}, 'Backup'), h('p', { class: 'muted' }, 'Save a copy of all your goals as a file.'),
      h('button', { class: 'btn', onclick: () => {
        const link = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), download: `resolutions-${today()}.json` });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      } }, 'Download backup')),
    h('p', { class: 'muted center' }, `Resolutions ${VERSION}`),
  ];
}

const ROUTES = { '#/': home, '#/goals': goals, '#/settings': settings };

function render() {
  const route = ROUTES[location.hash] ? location.hash : '#/';
  const screen = !data.onboarded && route !== '#/settings' ? onboarding : ROUTES[route];
  $('view').replaceChildren(...screen().flat(2).filter(Boolean));
  $('tabs').hidden = !data.onboarded;
  for (const a of $('tabs').children) a.toggleAttribute('aria-current', a.getAttribute('href') === route);
}

addEventListener('hashchange', () => {
  render();
  scrollTo(0, 0);
});
$('dialog').addEventListener('close', render);
const refresh = () => sync().then(() => readApps());
document.addEventListener('visibilitychange', () => !document.hidden && refresh());
addEventListener('online', refresh);
render();
refresh();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
