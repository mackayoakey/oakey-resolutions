// news.js: says when the app has a new version, what is in it, and when to switch to it.
import { KEY, app, keep, load } from './store.js';
import { $, closeDialog, h, showDialog } from './ui.js';
import { VERSION, VERSIONS } from './versions.js';

// ---------- what is new, once on each device after it changed ----------

let told = false;
export function whatsNew() {
  if (told || $('dialog').open || $('cheer').open) return;
  told = true;
  const seen = load(KEY.version);
  // A device that never had an earlier version has nothing to catch up on.
  if (seen === VERSION || (!seen && !app.data.goals.length)) return keep(KEY.version, VERSION);
  const at = VERSIONS.findIndex((v) => v.version === seen);
  const list = at > 0 ? VERSIONS.slice(0, at) : VERSIONS.slice(0, 1);
  const lines = (v) => h('ul', { class: 'dotted' }, v.changes.map((c) => h('li', {}, c)));
  showDialog(`Version ${VERSION}`, 'What’s new', lines(list[0]),
    list.length > 1 && h('details', { class: 'earlier' }, h('summary', {}, `Also new since ${seen}`), list.slice(1).map((v) => [h('h3', {}, v.version), lines(v)])),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary big', onclick: closeDialog, autofocus: true }, 'Okay')));
  $('dialog').classList.add('news');
  $('dialog').addEventListener('close', () => keep(KEY.version, VERSION), { once: true });
}

// ---------- a new version while the app is open ----------

const AGAIN = 5 * 60000;
let ready = false; // a newer version is saved on this device, and used from the next time the app loads
let used = false; // whether anything was pressed since the app was opened
let timer;
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { used = true; }, { once: true, capture: true });

export function onNewVersion(busy) {
  const start = () => location.reload();
  const hide = () => document.getElementById('newversion')?.remove();
  const offer = async () => {
    if (document.getElementById('newversion')) return;
    let name = 'A new version';
    try { name = `Version ${(await import(`./versions.js?new=${Date.now()}`)).VERSION}`; } catch { /* the name is only nice to have */ }
    hide();
    const later = () => { hide(); clearTimeout(timer); timer = setTimeout(offer, AGAIN); };
    document.body.append(h('div', { id: 'newversion', role: 'status' }, h('span', {}, h('strong', {}, name), ' is ready'),
      h('button', { type: 'button', class: 'btn primary', onclick: start }, 'Update now'), h('button', { type: 'button', class: 'btn', onclick: later }, 'Later')));
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    ready = true;
    // Nothing is lost by switching right away when the app was only just opened.
    if (document.hidden ? !busy() : !used) start();
    else offer();
  });
  // Put off, it is used once the app is closed or left, unless something is half typed.
  document.addEventListener('visibilitychange', () => { if (ready && !busy()) start(); });
}
