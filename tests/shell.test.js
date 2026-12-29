// A file missing from the offline list would break the app in airplane mode, so this checks the list against the folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const shell = [...read('sw.js').match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

test('every file the app uses is saved for offline use, and every listed file exists', () => {
  const files = readdirSync(new URL('..', import.meta.url)).filter((f) => /\.(js|css|html|webmanifest)$/.test(f) && f !== 'sw.js');
  for (const f of files) assert.ok(shell.includes(f), `${f} is not in SHELL`);
  for (const f of shell) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), `${f} is in SHELL but does not exist`);
  for (const m of read('styles.css').matchAll(/url\('([^']+)'\)/g)) assert.ok(shell.includes(m[1]), `${m[1]} is not in SHELL`);
  for (const f of files.filter((x) => x.endsWith('.js'))) for (const m of read(f).matchAll(/from '\.\/([^']+)'/g)) assert.ok(shell.includes(m[1]), `${m[1]} is not in SHELL`);
});
