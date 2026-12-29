// gate.js: what comes before the app on a device that is not open: welcome, passcode, naming the device.
import * as access from './access.js';
import { app, save } from './store.js';
import { field, h } from './ui.js';
import { connectForm } from './settings.js';

const state = { fresh: false, connect: false, passed: false, reset: false, forgot: false };

const screen = (title, ...body) => h('section', { class: 'gate card' }, h('img', { src: 'icons/icon-192.png', alt: '', width: 64, height: 64 }), h('h1', {}, title), body);
const link = (text, onclick) => h('button', { type: 'button', class: 'btn quiet', onclick }, text);
const code = (name, label, auto) => field(label, h('input', { name, type: 'password', inputmode: 'numeric', maxlength: 8, required: true, autocomplete: auto }));

// Returns the screen to show, or null when the app is open. asked is whether a first sync was tried.
export function gate(asked, redraw) {
  const set = (more) => { Object.assign(state, more); redraw(); };
  const lock = access.lock();
  if (!lock || state.reset) {
    if (!lock && app.cfg && !app.synced) {
      // Another device may already have made the passcode. Without a connection, the app still opens.
      return asked ? null : screen('Opening…', h('p', { class: 'muted', role: 'status' }, 'Checking your goals on GitHub.'));
    }
    if (!lock && !app.cfg && !app.data.onboarded && !state.fresh) {
      if (state.connect) return screen('Connect to your goals', connectForm(() => set({ connect: false })), link('Back', () => set({ connect: false })));
      return screen('Welcome to Resolutions', h('button', { class: 'btn primary big', onclick: () => set({ connect: true }) }, 'Connect to my goals'), h('p', { class: 'muted' }, 'Shares your goals between your devices. You need your access token.'),
        h('button', { class: 'btn big', onclick: () => set({ fresh: true }) }, 'Use only on this device'), h('p', { class: 'muted' }, 'Your other devices won’t see what you add here. You can connect later, and nothing is lost.'));
    }
    return create(set);
  }
  if (access.isOpen()) return null;
  if (state.passed && !access.device()) return name(set);
  return state.forgot ? forgot(set) : enter(lock, set);
}

function done(set) {
  if (access.device()) {
    access.signIn();
    save();
    set({ passed: false, reset: false });
  } else set({ passed: true, reset: false });
}

function create(set) {
  const error = h('p', { class: 'error', role: 'alert' });
  return screen(state.reset ? 'Choose a new passcode' : 'Create your passcode', h('p', { class: 'muted' }, `Use 4 to 8 digits. Each device asks for it once every ${access.DAYS} days.`), h('form', { onsubmit: async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (!access.isPasscode(f.get('code'))) return void (error.textContent = 'Use 4 to 8 digits.');
    if (f.get('code') !== f.get('again')) return void (error.textContent = 'The two passcodes are different.');
    await access.setPasscode(f.get('code'));
    save();
    done(set);
  } }, code('code', 'Passcode', 'new-password'), code('again', 'Passcode again', 'new-password'), error, h('button', { class: 'btn primary big' }, 'Save passcode')));
}

function enter(lock, set) {
  const error = h('p', { class: 'error', role: 'alert' });
  let busy = false;
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    const input = form.elements.code;
    error.textContent = await access.tryPasscode(input.value);
    busy = false;
    if (!error.textContent) return done(set);
    input.value = '';
    input.focus();
  }, oninput: (e) => { if (e.target.value.length === lock.length) form.requestSubmit(); } },
  h('input', { class: 'code', name: 'code', type: 'password', inputmode: 'numeric', maxlength: 8, required: true, autocomplete: 'current-password', 'aria-label': 'Passcode', autofocus: true }), error, h('button', { class: 'btn primary big' }, 'Open'));
  return screen('Enter your passcode', form, app.cfg && link('Forgot it?', () => set({ forgot: true })));
}

function name(set) {
  return screen('Name this device', h('p', { class: 'muted' }, 'You will see it in Settings, next to when it was used.'), h('form', { onsubmit: (e) => {
    e.preventDefault();
    const text = new FormData(e.target).get('name').trim();
    if (!text) return;
    access.signIn(text);
    save();
    set({ passed: false });
  } }, field('Device name', h('input', { name: 'name', required: true, maxlength: 40, value: `My ${access.guessName()}`, autocomplete: 'off' })), h('button', { class: 'btn primary big' }, 'Open Resolutions')));
}

// Whoever has the access token can already read the goals, so it is enough to choose a new passcode. Works offline.
function forgot(set) {
  const error = h('p', { class: 'error', role: 'alert' });
  return screen('Forgot your passcode?', h('p', { class: 'muted' }, 'Paste the access token this device syncs with. It is in your password manager.'), h('form', { onsubmit: (e) => {
    e.preventDefault();
    if (new FormData(e.target).get('token').trim() !== app.cfg.token) return void (error.textContent = 'That is not the token this device uses.');
    set({ forgot: false, reset: true });
  } }, field('Access token', h('input', { name: 'token', type: 'password', required: true, autocomplete: 'off' })), error, h('button', { class: 'btn primary big' }, 'Continue')), link('Back', () => set({ forgot: false })));
}
