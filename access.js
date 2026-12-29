// access.js: the passcode, this device's 30 days, and its sign-in and session counts.
//
// This is a screen lock. It keeps someone who picks up an unlocked phone or laptop out of the app. It does not encrypt
// what is saved on the device. The goals on GitHub are protected by the private repository and the access token.
// The passcode itself is never saved, and nothing about it is in this public code: a salted check goes in the goals file.
import * as core from './core.js';
import { app, KEY, keep, load, put, store } from './store.js';

export const DAYS = 30;
const ROUNDS = 310000;
const IDLE = 30 * 60000; // Coming back after this long counts as a new session.

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function check(code, salt, rounds) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: rounds }, key, 256));
}

export const lock = () => core.alive(app.data.settings).find((s) => s.id === 'lock');
export async function setPasscode(code) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  put('settings', { ...lock(), id: 'lock', salt, rounds: ROUNDS, length: code.length, hash: await check(code, salt, ROUNDS) });
}
export const isPasscode = (code) => /^\d{4,8}$/.test(code);

// This device's own record, kept only here: { device, since, until, wrong, wait, missed, lastSeen }.
const mine = () => load(KEY.access) ?? {};
const remember = (more) => keep(KEY.access, { ...mine(), ...more });
export const deviceId = () => mine().device;
// Only devices named for their owner are let in.
export const isOurs = (name) => /mackay/i.test(name ?? '');
export const NAME_RULE = 'The name needs “Mackay” in it.';
export const isNamed = () => isOurs(device()?.name);
export const device = () => core.alive(app.data.devices).find((d) => d.id === deviceId());
export const until = () => mine().until;

export function isOpen() {
  const { since, until: end } = mine();
  const d = device();
  return Boolean(lock() && d && isOurs(d.name) && end > Date.now() && !(d.signedOutAt > since));
}

// Returns '' when the passcode is right, or what to tell the person.
export async function tryPasscode(code) {
  const { wrong = 0, wait = 0 } = mine();
  if (wait > Date.now()) return `Too many tries. Wait ${Math.ceil((wait - Date.now()) / 1000)} seconds.`;
  const l = lock();
  if ((await check(code, l.salt, l.rounds)) === l.hash) {
    remember({ wrong: 0, wait: 0 });
    return '';
  }
  const n = wrong + 1;
  // From the fifth wrong try on, each one doubles the wait, up to an hour.
  remember({ missed: (mine().missed ?? 0) + 1, wrong: n, wait: n >= 5 ? Date.now() + Math.min(3600, 30 * 2 ** (n - 5)) * 1000 : 0 });
  return n >= 5 ? 'Too many tries. Wait 30 seconds or more, then try again.' : 'That is not the passcode.';
}

// Call after a right passcode. A name is needed the first time.
export function signIn(name) {
  const at = Date.now();
  let id = deviceId();
  if (!device()) {
    id = core.newId();
    put('devices', { id, name, kind: kindOfDevice() });
  } else if (name) put('devices', { ...device(), name });
  const { missed = 0 } = mine();
  remember({ device: id, since: at, until: at + DAYS * 86400000, missed: 0 });
  visit((v) => ({ wrong: (v.wrong ?? 0) + missed, signIns: (v.signIns ?? 0) + 1, recent: [at, ...(v.recent ?? [])].slice(0, 20) }));
  startSession(true);
}
export function signOut() {
  remember({ until: 0 });
}

function visit(change) {
  const v = app.data.visits.find((x) => x.id === deviceId()) ?? { id: deviceId() };
  put('visits', { ...v, ...change(v), deleted: false });
}

// Time counts while the app is being used: each touch, key or scroll adds the time since the one before, unless that was
// more than five minutes ago. So an app left open on a desk adds nothing.
const PAUSE = 5 * 60000;
let lastUse = 0;
let used = 0;
export function noteUse() {
  const at = Date.now();
  if (at - lastUse < 1000) return; // Scrolling calls this many times a second.
  if (!isOpen()) return;
  if (at - lastUse > IDLE) startSession();
  else if (at - lastUse < PAUSE) used += at - lastUse;
  lastUse = at;
}

export function startSession(signedIn) {
  const { lastSeen = 0 } = mine();
  const at = Date.now();
  lastUse = at;
  remember({ lastSeen: at });
  if (!signedIn && at - lastSeen <= IDLE) return;
  const day = core.toISO(new Date());
  visit((v) => ({ sessions: (v.sessions ?? 0) + 1, lastAt: at, days: { ...v.days, [day]: (v.days?.[day] ?? 0) + 1 } }));
  store();
}
// Called when the app is hidden. The time is saved here at once and reaches GitHub with the next sync.
export function pauseSession() {
  if (!isOpen()) return;
  noteUse();
  remember({ lastSeen: Date.now() });
  const seconds = Math.round(used / 1000);
  used = 0;
  if (!seconds) return;
  visit((v) => ({ seconds: (v.seconds ?? 0) + seconds }));
  store();
}

function kindOfDevice() {
  const ua = navigator.userAgent;
  const type = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows PC' : 'Computer';
  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const browser = /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : 'Safari';
  return `${type}, ${installed ? 'installed app' : browser}`;
}
export const guessName = () => kindOfDevice().split(',')[0];
