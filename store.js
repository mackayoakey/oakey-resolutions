// store.js: the data, saving it, syncing it, and reading the connected apps. No screen code.
import * as core from './core.js';
import * as sources from './sources.js';
import { canRead, readData, readOther, writeData } from './github.js';

// Every app on mackayoakey.github.io shares this storage, so each key starts with "resolutions.".
export const KEY = { data: 'resolutions.data', sync: 'resolutions.sync', apps: 'resolutions.apps', access: 'resolutions.access', open: 'resolutions.open', synced: 'resolutions.synced', version: 'resolutions.version', view: 'resolutions.view' };

// How this device likes to see things, such as { focus: 'compact', sort: 'late' }.
export const viewOf = (name, usual) => load(KEY.view)?.[name] ?? usual;
export const setView = (name, value) => keep(KEY.view, { ...load(KEY.view), [name]: value });

export const load = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
export const keep = (key, value) => {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

const saved = load(KEY.data);
const now = new Date();
export const app = {
  data: core.complete(core.isValidData(saved) ? saved : core.emptyData()),
  cfg: load(KEY.sync),
  // What was last read from the other apps, by app: { at, metrics, error }. Kept so the goal form works offline.
  apps: load(KEY.apps) ?? {},
  status: '',
  problem: '', // why the last sync failed, unless it was only offline
  synced: false, // whether a sync has finished since the app was opened
  // Late in December people plan the next year, so the app opens on it.
  year: Math.max(core.FIRST_YEAR, now.getMonth() === 11 && now.getDate() >= 15 ? now.getFullYear() + 1 : now.getFullYear()),
  category: null,
};
app.syncedAt = load(KEY.synced);
app.status = app.cfg ? syncedText() || 'Not synced yet' : 'Only on this device';
let pretended = null;
export const today = () => pretended?.day ?? core.toISO(new Date());
// Draws something as if these were the goals and this were the day. Nothing is saved, and it all ends when draw() returns.
export function pretend(data, day, draw) {
  const real = app.data;
  pretended = { day };
  app.data = data;
  try {
    return draw();
  } finally {
    app.data = real;
    pretended = null;
  }
}

// The screens set these. change(true) means it came from a sync or another app, not from the person.
export const on = { change() {}, status() {} };

export function store() {
  if (!keep(KEY.data, app.data)) setStatus('Could not save on this device');
}
export function save() {
  store();
  on.change();
  clearTimeout(save.timer);
  save.timer = setTimeout(sync, 1500);
}

// Adds an item to a list, or replaces the one with the same id.
export function put(list, item) {
  const at = Date.now();
  const i = app.data[list].findIndex((x) => x.id === item.id);
  const next = { createdAt: at, ...item, id: item.id ?? core.newId(), updatedAt: at };
  if (i < 0) app.data[list].push(next);
  else app.data[list][i] = next;
  return next;
}

// ---------- the connected apps ----------

export const metrics = () => Object.values(app.apps).flatMap((a) => a.metrics ?? []);
export const metricOf = (goal) => metrics().find((m) => m.id === goal.source);
export const appOf = (goal) => sources.APPS[goal.source.split(':')[0]]?.name ?? 'another app';

const READ = {
  async fitness() {
    const repo = sources.APPS.fitness.repo;
    const pb = await readOther(app.cfg, repo, 'data/personal-bests.json');
    let runs = [];
    let note = '';
    try {
      runs = (await readOther(app.cfg, repo, 'strava/runs.json')).runs ?? [];
    } catch (e) {
      // No runs file just means Strava was never set up. Anything else would make days and miles look lower than they are.
      if (e.status !== 404) throw e;
    }
    if (!runs.length) note = 'No Strava runs yet.';
    return { metrics: sources.fitnessMetrics(pb, runs), note };
  },
  async ltm() {
    const [state, feed] = await Promise.all([
      readOther(app.cfg, sources.APPS.ltm.repo, 'ltm/state.json'),
      // No file means the hourly Toggl job was never set up. Any other failure would make hours look lower than they are.
      readOther(app.cfg, sources.APPS.ltm.repo, 'ltm/toggl.json').catch((e) => {
        if (e.status !== 404) throw e;
        return null;
      }),
    ]);
    let history = null;
    let note = '';
    try {
      const page = await fetch('/oakey-ltm/index.html');
      if (!page.ok) throw new Error('The language hours in Oakey LTM could not be read.');
      history = sources.readHistory(await page.text());
    } catch {
      note = 'Language hours could not be read. Words and projects are fine.';
    }
    const list = sources.ltmMetrics(state, history, feed);
    const last = list.find((m) => m.id === 'ltm:hours')?.points.at(-1)?.[0];
    return { metrics: list, note: note || (last ? `Hours go up to ${last}.` : '') };
  },
  async lexium() {
    const repo = sources.APPS.lexium.repo;
    try {
      const stats = await readOther(app.cfg, repo, 'stats/lexium.json');
      return { metrics: sources.lexiumMetrics(stats), note: `Lexium saves its numbers once a night, last on ${core.toISO(new Date(stats.exported_at))}.` };
    } catch (e) {
      // GitHub says the same thing for a missing file and for a repository this token may not see.
      if (e.status === 404 && await canRead(app.cfg, repo)) return { metrics: [], note: 'Lexium has not saved any numbers yet.' };
      throw e;
    }
  },
};

// Goals linked to an app are brought in line with what was last read from it. Returns whether anything changed.
export function applyFeeds() {
  const starts = sources.feedStarts(app.data, metrics());
  for (const g of starts) put('goals', g);
  const changes = sources.feedChanges(app.data, metrics());
  if (!changes.length) return starts.length > 0;
  const changed = new Map(changes.map((e) => [e.id, e]));
  app.data.entries = [...app.data.entries.filter((e) => !changed.has(e.id)), ...changed.values()];
  return true;
}

let reading = null;
export function readApps(force) {
  const last = Math.max(0, ...Object.values(app.apps).map((a) => a.tried ?? 0));
  if (!app.cfg || (!force && Date.now() - last < 5 * 60000)) return Promise.resolve();
  return (reading ??= readAppsOnce().finally(() => (reading = null)));
}

// What the screens show of the other apps, without the time each was read.
const seen = () => JSON.stringify(Object.entries(app.apps).map(([id, a]) => [id, a.metrics, a.error, a.note]));
async function readAppsOnce() {
  const before = seen();
  await Promise.all(Object.keys(READ).map(async (id) => {
    const tried = Date.now();
    try {
      const got = await READ[id]();
      app.apps[id] = { ...got, at: tried, tried };
    } catch (e) {
      const access = [403, 404].includes(e.status);
      const error = access ? 'needs-access' : e instanceof TypeError ? 'Offline. Showing what was last read.' : e.message;
      app.apps[id] = { ...app.apps[id], tried, error };
    }
  }));
  if (!app.cfg) return;
  keep(KEY.apps, app.apps); // If there is no room, it is read again next time.
  const changed = applyFeeds();
  if (changed) {
    store();
    sync();
  }
  if (changed || seen() !== before) on.change(true); // Nothing new means nothing to draw.
}

// ---------- syncing ----------

let running = null;
export function sync() {
  if (!app.cfg) return Promise.resolve();
  // A change made during a sync is picked up by one more round.
  if (running) return (running = running.then(syncOnce));
  running = syncOnce();
  const mine = running;
  mine.finally(() => running === mine && (running = null));
  return mine;
}

async function syncOnce() {
  if (!app.cfg) return;
  if (!app.syncedAt || app.problem) setStatus('Syncing…');
  try {
    for (let attempt = 0; ; attempt++) {
      const remote = await readData(app.cfg);
      if (remote.data && !core.isValidData(remote.data)) throw new Error('The data file on GitHub is damaged. Nothing was changed.');
      const before = core.fingerprint(app.data);
      app.data = core.complete(core.merge(app.data, remote.data));
      app.synced = true;
      store();
      if (core.fingerprint(app.data) !== before) on.change(true);
      if (core.fingerprint(app.data) === core.fingerprint(remote.data)) break;
      try {
        await writeData(app.cfg, remote.sha, app.data);
        break;
      } catch (e) {
        // Another device saved first: read again and join both.
        if (![409, 422].includes(e.status) || attempt >= 3) throw e;
      }
    }
    app.problem = '';
    app.syncedAt = Date.now();
    keep(KEY.synced, app.syncedAt);
    setStatus(syncedText());
  } catch (e) {
    const offline = navigator.onLine === false || e instanceof TypeError;
    app.problem = offline ? '' : e.message;
    setStatus(offline ? `Offline. Saved on this device${app.syncedAt ? `. ${syncedText()}` : ''}` : e.message);
  }
}

// "Synced 10:32 AM", with the day when that was not today.
function syncedText() {
  if (!app.syncedAt) return '';
  const at = new Date(app.syncedAt);
  const time = at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return core.toISO(at) === core.toISO(new Date()) ? `Synced ${time}` : `Synced ${at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${time}`;
}
export function setStatus(text) {
  app.status = text;
  on.status(text);
}

// What the screens draw from: the index, and this year's goals (all of them, and those in the chosen category).
export function scope() {
  const ix = core.index(app.data, today());
  const all = ix.goals.filter((g) => g.year === app.year && !g.parentId);
  const cats = core.categories(app.data);
  // A category's goals, with those of its subcategories.
  const inside = (id) => {
    const family = core.categoryFamily(app.data, id);
    return all.filter((g) => (id === 'none' ? !cats.some((c) => c.id === g.categoryId) : family.includes(g.categoryId)));
  };
  if (app.category && !inside(app.category).length) app.category = null;
  // every has all goals in view, and goals only those with a progress.
  const every = app.category ? inside(app.category) : all;
  return { ix, all, cats, inside, every, goals: core.measured(ix, every) };
}
// "Language / Japanese" for a subcategory.
export function categoryName(id) {
  const cats = core.categories(app.data);
  const c = cats.find((x) => x.id === id);
  return c ? [cats.find((x) => x.id === c.parentId)?.name, c.name].filter(Boolean).join(' / ') : 'No category';
}
export const categoryOptions = () => core.categories(app.data).map((c) => [c.id, categoryName(c.id)]);
