// settings.js: Ideas, the general settings, sync and connected apps, and devices.
import * as core from './core.js';
import * as sources from './sources.js';
import * as access from './access.js';
import * as account from './account.js';
import { checkRepo } from './github.js';
import { app, KEY, keep, on, put, readApps, save, setStatus, sync, today } from './store.js';
import { VERSION, VERSIONS } from './versions.js';
import { $, choice, closeDialog, date, field, formDialog, grip, h, icon, moment, num, removeButton, showDialog, sortable, toast } from './ui.js';

const PAGES = { ideas: 'Ideas', general: 'General', sync: 'Sync', devices: 'Devices' };
const card = (title, ...body) => h('section', { class: 'card' }, h('h2', {}, title), body);

export function settingsScreen(page) {
  const at = PAGES[page] ? page : 'ideas';
  return [h('nav', { class: 'chips', 'aria-label': 'Settings' }, Object.entries(PAGES).map(([id, name]) => h('a', { href: `#/settings/${id}`, 'aria-current': id === at ? 'page' : null }, name))),
    { ideas: ideasPage, general: generalPage, sync: syncPage, devices: devicesPage }[at]()];
}

// ---------- Ideas ----------

const draft = { text: '', kind: 'new' }; // Kept while the app is open, so leaving the page loses nothing.
const kinds = Object.entries(core.IDEA_KINDS);
const WHEN = { sooner: 'Sooner', later: 'Later' };

function ideasPage() {
  const open = core.ideas(app.data, 'sooner').length + core.ideas(app.data, 'later').length;
  const sent = core.ideas(app.data, 'sent');
  const text = h('textarea', { id: 'idea', rows: 3, maxlength: 4000, value: draft.text, placeholder: 'What should this app do better?', 'aria-label': 'New idea', oninput: (e) => { draft.text = e.target.value; } });
  const add = (when) => {
    if (!draft.text.trim()) return text.focus();
    // New ideas go on top, where they can be seen.
    const order = Math.min(0, ...core.ideas(app.data, when).map((i) => i.order)) - 1;
    put('ideas', { text: draft.text.trim(), kind: draft.kind, when, order });
    draft.text = '';
    save();
    $('idea').focus();
  };
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) add('sooner'); });
  const lists = Object.keys(WHEN).map((when) => h('ul', { class: 'ideas', 'data-when': when, 'data-empty': when === 'later' ? 'Nothing for later.' : 'Nothing here yet.', 'aria-label': WHEN[when] }, core.ideas(app.data, when).map(ideaRow)));
  sortable(lists, { handle: '.grip', ondrop: (list, ids) => {
    ids.forEach((id, order) => {
      const i = app.data.ideas.find((x) => x.id === id);
      if (i.order !== order || i.when !== list.dataset.when) put('ideas', { ...i, order, when: list.dataset.when });
    });
    save();
  } });
  return [
    h('section', { class: 'card compose' }, text, h('div', { class: 'between wrap' }, choice('kind', kinds, draft.kind, (k) => { draft.kind = k; }),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => add('later') }, 'Save for later'), h('button', { class: 'btn primary', onclick: () => add('sooner') }, 'Add to Sooner')))),
    h('div', { class: 'between head' }, h('p', { class: 'muted' }, open ? `${open} ${open === 1 ? 'idea' : 'ideas'} waiting` : 'Ideas you add wait here until you copy them out.'),
      open > 0 && h('button', { class: 'btn primary', onclick: () => copyDialog() }, 'Copy for Claude')),
    h('div', { class: 'grid2 tight' }, lists.map((list, i) => h('section', { class: 'card' }, h('h2', { class: 'between' }, Object.values(WHEN)[i], h('span', { class: 'muted' }, list.children.length)),
      list))),
    sent.length > 0 && h('details', { class: 'card' }, h('summary', {}, `Done or sent (${sent.length})`), h('ul', { class: 'rows' }, sent.sort((a, b) => b.sentAt - a.sentAt).map((i) => h('li', { class: 'between' },
      h('span', { class: 'prewrap' }, i.text, h('small', {}, date(core.toISO(new Date(i.sentAt))))),
      h('button', { class: 'btn quiet', 'aria-label': `Bring back: ${i.text.slice(0, 40)}`, onclick: () => { put('ideas', { ...i, sentAt: null }); save(); } }, 'Bring back'))))),
  ];
}

const ideaRow = (i) => {
  const short = i.text.slice(0, 40);
  const other = i.when === 'sooner' ? 'later' : 'sooner';
  return h('li', { 'data-id': i.id }, grip(`Move “${short}”. Drag it, or use the arrow keys.`),
    h('button', { class: 'idea', 'aria-label': `Edit: ${short}`, onclick: () => ideaDialog(i) }, h('span', { class: `tag ${i.kind}` }, core.IDEA_KINDS[i.kind]), h('span', { class: 'prewrap' }, i.text)),
    h('button', { class: 'btn quiet', 'aria-label': `Move to ${WHEN[other]}: ${short}`, onclick: () => { put('ideas', { ...i, when: other, order: Math.min(0, ...core.ideas(app.data, other).map((x) => x.order)) - 1 }); save(); } }, WHEN[other]),
    h('button', { class: 'icon', 'aria-label': `Done: ${short}`, onclick: () => { put('ideas', { ...i, sentAt: Date.now() }); save(); toast('Moved to Done or sent', () => { put('ideas', { ...i, sentAt: null }); save(); }); } }, icon('check', 18)));
};

const ideaDialog = (i) => formDialog('Edit idea', `Added ${date(core.toISO(new Date(i.createdAt)))}`, [
  field('Idea', h('textarea', { name: 'text', rows: 6, maxlength: 4000, required: true, value: i.text })),
  h('div', { class: 'field' }, h('span', {}, 'What kind'), choice('kind', kinds, i.kind)),
  h('div', { class: 'field' }, h('span', {}, 'When'), choice('when', Object.entries(WHEN), i.when))],
{ save: 'Save idea',
  extra: removeButton('Delete', 'Delete this idea?', () => { put('ideas', { ...i, deleted: true }); closeDialog(); save(); toast('Idea deleted', () => { put('ideas', { ...i, deleted: false }); save(); }); }),
  onsave: (f) => {
    if (!f.get('text').trim()) return 'Write the idea first.';
    put('ideas', { ...i, text: f.get('text').trim(), kind: f.get('kind'), when: f.get('when') });
    save();
  } });

function copyDialog() {
  const groups = Object.entries(WHEN).map(([when, name]) => [when, name, core.ideas(app.data, when)]).filter(([, , list]) => list.length);
  let which = groups[0][0];
  const text = h('textarea', { class: 'copytext', rows: 12, readonly: true, 'aria-label': 'The text that will be copied' });
  const foot = h('div', { class: 'actions' });
  const chosen = () => groups.filter(([when]) => which === 'all' || when === which);
  const draw = () => {
    text.value = core.ideasText(chosen().map(([, name, list]) => [name, list]), { version: VERSION, date: date(today(), { year: 'numeric' }) });
    foot.replaceChildren(h('button', { class: 'btn primary big', onclick: copy }, 'Copy'));
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text.value);
    } catch {
      text.select();
      document.execCommand('copy');
    }
    const list = chosen().flatMap(([, , l]) => l);
    foot.replaceChildren(h('p', { role: 'status' }, h('strong', {}, 'Copied.'), ' Paste it into Claude.'),
      h('button', { class: 'btn primary big', onclick: () => {
        const at = Date.now();
        for (const i of list) put('ideas', { ...i, sentAt: at });
        closeDialog();
        save();
        toast(`${list.length} moved to Done or sent`, () => { for (const i of list) put('ideas', { ...i, sentAt: null }); save(); });
      } }, `Clear ${list.length === 1 ? 'it' : `these ${list.length}`} from my list`), h('button', { class: 'btn big', onclick: closeDialog }, 'Keep them'));
  };
  draw();
  showDialog('Copy for Claude', null, groups.length > 1 && choice('which', [...groups.map(([when, name, list]) => [when, `${name} (${list.length})`]), ['all', 'Both']], which, (v) => { which = v; draw(); }), text, foot);
}

// ---------- General ----------

export function categoryEditor() {
  const input = h('input', { id: 'newcat', maxlength: 40, placeholder: 'New category', 'aria-label': 'New category' });
  const list = h('ul', { class: 'cats' }, core.categories(app.data).map((c) => h('li', { 'data-id': c.id }, grip(`Move ${c.name}. Drag it, or use the arrow keys.`), h('span', {}, c.name),
    h('button', { type: 'button', class: 'btn quiet', 'aria-label': `Edit ${c.name}`, onclick: () => formDialog('Edit category', null, field('Name', h('input', { name: 'name', required: true, maxlength: 40, value: c.name })), {
      extra: removeButton('Delete', 'Delete it? Goals are kept', () => { put('categories', { ...c, deleted: true }); closeDialog(); save(); toast(`Deleted: ${c.name}`, () => { put('categories', { ...c, deleted: false }); save(); }); }),
      onsave: (f) => {
        if (!f.get('name').trim()) return 'Enter a name.';
        put('categories', { ...c, name: f.get('name').trim() });
        save();
      } }) }, 'Edit'))));
  sortable([list], { handle: '.grip', ondrop: (_, ids) => { ids.forEach((id, order) => put('categories', { ...app.data.categories.find((c) => c.id === id), order })); save(); } });
  return [list, h('form', { class: 'row addcat', onsubmit: (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    put('categories', { name, order: Date.now() });
    save();
    $('newcat').focus();
  } }, input, h('button', { class: 'btn' }, 'Add'))];
}

// Asks the service worker whether every file of the app is saved on this device.
async function offlineReady() {
  const worker = (await navigator.serviceWorker?.getRegistration())?.active;
  if (!worker) return false;
  return new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e) => done(e.data);
    worker.postMessage('offline?', [port2]);
    setTimeout(done, 5000, false);
  });
}

function generalPage() {
  const ready = h('p', { role: 'status' }, 'Checking…');
  offlineReady().then((ok) => { ready.textContent = ok ? '✓ Ready for airplane mode. The whole app and all your goals are saved on this device.' : 'Not saved for offline use yet. Stay online for a moment, then open the app again.'; });
  return h('div', { class: 'grid2' },
    card('Appearance', choice('look', [['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']], window.look.get(), (v) => window.look.set(v)), h('p', { class: 'muted' }, 'Each device keeps its own choice.')),
    card('Offline', ready, h('p', { class: 'muted' }, 'Changes you make offline are kept here, and sync the next time you open the app with a connection.')),
    card('Categories', categoryEditor()),
    card('Backup', h('p', { class: 'muted' }, 'Save a copy of everything as a file.'), h('button', { class: 'btn', onclick: () => {
      // The passcode check stays out of a file that may be passed around.
      const data = { ...app.data, settings: app.data.settings.filter((x) => x.id !== 'lock') };
      const link = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), download: `resolutions-${today()}.json` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } }, 'Download backup')),
    card(`Version ${VERSION}`, h('details', {}, h('summary', {}, 'What changed in each version'), h('ul', { class: 'rows' }, VERSIONS.map((v) => h('li', {}, h('strong', {}, v.version), h('small', {}, date(v.date, { year: 'numeric' })), h('ul', { class: 'dotted' }, v.changes.map((c) => h('li', {}, c)))))))));
}

// ---------- Sync and connected apps ----------

// Connects this device: keeps the goals on it, joins them with the others, and remembers how.
async function connectTo(next) {
  await checkRepo(next);
  app.cfg = next;
  keep(KEY.sync, next);
  await sync();
  readApps(true);
}
const remember = (account) => keep(KEY.sync, (app.cfg = { ...app.cfg, account }));

// A device that is not connected keeps its goals to itself, so every screen says so until it is.
export function notice() {
  const fresh = app.cfg && !app.problem;
  if (fresh && app.cfg.account) return null;
  const [title, text] = !app.cfg ? ['Only on this device', 'Sign in to see the same goals on all your devices.']
    : app.problem ? ['Not syncing', app.problem] : ['Connect your other devices', 'Sign in here once. After that, your other devices only need to sign in too.'];
  return h('div', { class: 'notice', role: 'status' }, h('p', {}, h('strong', {}, title), text), h('div', { class: 'row' },
    fresh && h('button', { class: 'btn quiet', onclick: () => { remember('later'); on.change(); } }, 'Not now'), h('button', { class: 'btn primary', onclick: signInDialog }, 'Sign in')));
}
const signInDialog = () => showDialog('Sign in', null, signInForm((text) => { closeDialog(); toast(text); }));

// One form for both sides. A device that already syncs shares its connection, and any other device picks it up.
export function signInForm(done) {
  const error = h('p', { class: 'error', role: 'alert' });
  const sharing = app.cfg && !app.problem;
  return h('div', { class: 'signin' }, h('p', { class: 'muted' }, 'Use the same email and password as Lexium. You do this once on each device.', !sharing && app.data.onboarded && ' The goals already here are kept, and joined with the others.'),
    h('form', { onsubmit: async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const button = e.target.querySelector('button');
      const [email, password] = [f.get('email').trim(), f.get('password')];
      error.textContent = 'Signing in…';
      button.disabled = true;
      try {
        if (sharing) {
          await account.share(email, password, app.cfg);
          remember('shared');
        } else {
          const found = await account.fetchShared(email, password);
          if (!found) throw new Error('Signed in, but no device has shared your goals yet. Sign in on the one that already syncs first, then try here again.');
          await connectTo({ ...found, account: 'shared' });
        }
        done(sharing ? 'Done. Now sign in on your other devices.' : 'Connected. Your devices share the same goals.');
        on.change();
      } catch (err) {
        error.textContent = err instanceof TypeError ? 'Could not connect. Check your internet connection.' : err.message;
        button.disabled = false;
      }
    } },
    field('Email', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' })),
    field('Password', h('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' })),
    error, h('button', { class: 'btn primary big' }, 'Sign in')));
}

// The first device of all, or a new token, still needs this once.
export function connectForm(done) {
  const error = h('p', { class: 'error', role: 'alert' });
  return h('form', { onsubmit: async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const button = e.target.querySelector('button');
    error.textContent = 'Checking…';
    button.disabled = true;
    try {
      await connectTo({ owner: f.get('owner').trim(), repo: f.get('repo').trim(), token: f.get('token').trim() });
      done();
    } catch (err) {
      error.textContent = err instanceof TypeError ? 'Could not reach GitHub. Check your connection.' : err.message;
      button.disabled = false;
    }
  } },
  field('GitHub username', h('input', { name: 'owner', required: true, value: app.cfg?.owner ?? 'mackayoakey', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false' })),
  field('Private data repository', h('input', { name: 'repo', required: true, value: app.cfg?.repo ?? 'oakey-resolutions-data', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false' })),
  field('Access token', h('input', { name: 'token', type: 'password', required: true, autocomplete: 'off' }), 'Only for setting up the very first device, or replacing an expired token.'),
  error, h('button', { class: 'btn primary big' }, 'Connect'));
}

const syncPage = () => h('div', { class: 'grid2' },
  card('Sync between devices', h('p', { class: 'muted', 'data-status': true }, app.status),
    app.cfg ? [h('p', {}, app.cfg.account === 'shared' ? 'To add a device, open Resolutions there and sign in with your Lexium email and password.' : 'Sign in here once, and your other devices only need to sign in too.'), h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => sync() }, 'Sync now'),
      h('button', { class: 'btn', onclick: signInDialog }, app.cfg.account === 'shared' ? 'Sign in again' : 'Sign in'),
      removeButton('Disconnect', 'Disconnect this device?', () => { app.cfg = null; app.apps = {}; app.problem = ''; app.synced = false; keep(KEY.apps, null); keep(KEY.sync, null); setStatus('Only on this device'); on.change(); }))]
      : signInForm(toast),
    h('details', {}, h('summary', {}, 'Use an access token instead'), connectForm(() => on.change()))),
  app.cfg && appsCard());

function appsCard() {
  const blocked = Object.keys(sources.APPS).filter((id) => app.apps[id]?.error === 'needs-access');
  return card('Connected apps',
    h('p', { class: 'muted' }, 'Goals can take their progress from these. Resolutions reads them and never changes them.'),
    h('ul', { class: 'rows' }, Object.entries(sources.APPS).map(([id, info]) => {
      const a = app.apps[id] ?? {};
      return h('li', {}, h('strong', {}, info.name), h('small', { class: a.error ? 'error' : '' }, a.error === 'needs-access' ? 'Needs access' : a.error ? a.error : a.at ? `✓ Read ${moment(a.at)}. ${a.note ?? ''}` : 'Not read yet'));
    })),
    blocked.length > 0 && [h('p', {}, 'Let your sync token read them. The token itself stays the same, so there is nothing to paste:'), h('ol', {},
      h('li', {}, h('a', { href: 'https://github.com/settings/personal-access-tokens', target: '_blank', rel: 'noopener' }, 'Open your tokens on GitHub'), ' and choose the one for Resolutions.'),
      h('li', {}, 'Choose Edit. Under Repository access, add ', blocked.map((id) => sources.APPS[id].repo).join(' and '), `, and keep ${app.cfg.repo}.`),
      h('li', {}, 'Save, then come back and press Check again.'))],
    h('button', { class: `btn${blocked.length ? ' primary' : ''}`, onclick: async (e) => { e.target.disabled = true; e.target.textContent = 'Checking…'; await readApps(true); on.change(); } }, blocked.length ? 'Check again' : 'Read now'));
}

// ---------- Devices ----------

const count = (n = 0, word) => `${num(n)} ${word}${n === 1 ? '' : 's'}`;
const time = (seconds = 0) => (seconds < 90 * 60 ? `${Math.round(seconds / 60)} min` : `${num(seconds / 3600)} hr`);

function devicesPage() {
  const devices = core.alive(app.data.devices);
  // Totals keep counting devices that were removed.
  const visits = core.alive(app.data.visits);
  const sum = (key) => visits.reduce((n, v) => n + (v[key] ?? 0), 0);
  const days = new Set(visits.flatMap((v) => Object.keys(v.days ?? {})));
  const stats = [['Log-ins', num(sum('signIns'))], ['Sessions', num(sum('sessions'))], ['Days opened', num(days.size)], ['Time in the app', time(sum('seconds'))], ['Average session', time(sum('sessions') ? sum('seconds') / sum('sessions') : 0)], ['Wrong passcodes', num(sum('wrong'))]];
  const recent = visits.flatMap((v) => (v.recent ?? []).map((t) => ({ t, name: app.data.devices.find((d) => d.id === v.id)?.name ?? 'Removed device' }))).sort((a, b) => b.t - a.t).slice(0, 15);
  const here = access.deviceId();
  return [h('dl', { class: 'card stats' }, stats.map(([name, value]) => h('div', {}, h('dt', {}, name), h('dd', {}, value)))),
    h('div', { class: 'grid2' },
      card('Your devices', h('ul', { class: 'rows' }, devices.map((d) => {
        const v = visits.find((x) => x.id === d.id) ?? {};
        const out = d.signedOutAt > (v.recent?.[0] ?? 0);
        return h('li', { class: 'device' }, h('div', { class: 'between' }, h('strong', {}, d.name, d.id === here && h('span', { class: 'tag' }, 'This device')),
          h('button', { class: 'btn quiet', 'aria-label': `Change ${d.name}`, onclick: () => deviceDialog(d, d.id === here, out) }, 'Change')),
        h('small', {}, `${d.kind}. ${out ? 'Signed out' : v.lastAt ? `Last opened ${moment(v.lastAt)}` : ''}`),
        h('small', {}, `${count(v.signIns, 'log-in')}, ${count(v.sessions, 'session')}, ${time(v.seconds)}`));
      }))),
      card('Passcode', access.until() > Date.now() && h('p', {}, `This device stays open until ${date(core.toISO(new Date(access.until())), { year: 'numeric' })}. Then it asks for your passcode again.`),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: passcodeDialog }, 'Change passcode'), h('button', { class: 'btn', onclick: () => { access.signOut(); on.change(); } }, 'Lock now')),
        h('p', { class: 'muted' }, 'The passcode is a screen lock. It keeps people out of the app, but it does not scramble what is saved on this device. Your phone’s own lock does that.')),
      card('Latest log-ins', h('ul', { class: 'rows' }, recent.map((r) => h('li', { class: 'between' }, h('span', {}, r.name), h('span', { class: 'muted' }, moment(r.t)))))))];
}

const deviceDialog = (d, here, out) => formDialog('Change device', d.kind, field('Name', h('input', { name: 'name', required: true, maxlength: 40, value: d.name })), {
  extra: here ? null : out ? removeButton('Remove', 'Remove it from the list?', () => { put('devices', { ...d, deleted: true }); closeDialog(); save(); })
    : removeButton('Sign out', 'Ask it for the passcode?', () => { put('devices', { ...d, signedOutAt: Date.now() }); closeDialog(); save(); toast(`${d.name} will ask for the passcode after its next sync`); }),
  onsave: (f) => {
    if (!f.get('name').trim()) return 'Enter a name.';
    put('devices', { ...d, name: f.get('name').trim() });
    save();
  } });

const code = (label, name, auto) => field(label, h('input', { name, type: 'password', inputmode: 'numeric', required: true, maxlength: 8, autocomplete: auto }));
const passcodeDialog = () => formDialog('Change passcode', null, [code('Passcode now', 'old', 'off'), code('New passcode', 'code', 'off'), code('New passcode again', 'again', 'off')], { save: 'Change passcode', onsave: async (f) => {
  const problem = await access.tryPasscode(f.get('old'));
  if (problem) return problem;
  if (!access.isPasscode(f.get('code'))) return 'Use 4 to 8 digits.';
  if (f.get('code') !== f.get('again')) return 'The two new passcodes are different.';
  await access.setPasscode(f.get('code'));
  save();
  toast('Passcode changed');
} });
