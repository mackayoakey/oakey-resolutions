// account.js: signs in with the same email and password as Lexium, so a new device connects itself.
//
// The account holds one thing for this app: which private repository the goals are in, and the token that opens it. Both are
// locked on the device with a key made from the password, so the sign-in service only ever stores text it cannot read.
// The password is used once and never saved. Goals do not go through the account: they sync with GitHub as before.
const URL = 'https://qdqvlzvcgaimckskuonk.supabase.co/auth/v1';
const KEY = 'sb_publishable_mfdCFWP0yE99vmCGuD-bDA_MPp1OjFS'; // Public by design, and also in Lexium's own page. It only lets someone try to sign in.
const ROUNDS = 600000;

async function call(path, { method = 'POST', body, session } = {}) {
  const res = await fetch(`${URL}/${path}`, { method, cache: 'no-store', headers: { apikey: KEY, Authorization: `Bearer ${session ?? KEY}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (res.ok) return res.status === 204 ? null : res.json();
  const { error_code: code } = await res.json().catch(() => ({}));
  throw new Error(code === 'invalid_credentials' ? 'That email and password do not match.'
    : res.status === 429 ? 'Too many tries. Wait a minute, then try again.'
    : `The sign-in service returned an error (${code ?? res.status}).`);
}

const toText = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
async function keyFrom(password, salt, rounds) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function lockUp(password, value) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt, ROUNDS), new TextEncoder().encode(JSON.stringify(value)));
  return { v: 1, rounds: ROUNDS, salt: toText(salt), iv: toText(iv), box: toText(box) };
}
export async function unlock(password, saved) {
  const key = await keyFrom(password, toBytes(saved.salt), saved.rounds);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBytes(saved.iv) }, key, toBytes(saved.box))));
}

// Runs use(saved, keep) while signed in. The sign-in ends right after: a device needs it only once.
async function signedIn(email, password, use) {
  const { access_token: session, user } = await call('token?grant_type=password', { body: { email, password } });
  try {
    return await use(user.user_metadata?.resolutions, (box) => call('user', { method: 'PUT', session, body: { data: { resolutions: box } } }));
  } finally {
    call('logout?scope=local', { session }).catch(() => {});
  }
}

// On a connected device: saves its connection to the account. mine is { owner, repo, token }.
export const share = (email, password, { owner, repo, token }) => signedIn(email, password, async (_, keep) => keep(await lockUp(password, { owner, repo, token })));

// On any other device: returns the saved connection, or null when no device has shared one.
export const fetchShared = (email, password) => signedIn(email, password, async (saved) => {
  if (!saved) return null;
  try {
    return await unlock(password, saved);
  } catch {
    throw new Error('Your password has changed since your devices were connected. Sign in once more on a device that still syncs, then try here again.');
  }
});
