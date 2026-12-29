// Every change that reaches the app needs its own version, so that devices update and Settings can say what changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { VERSION, VERSIONS } from '../versions.js';

const root = new URL('..', import.meta.url);
const sw = readFileSync(new URL('sw.js', root), 'utf8');
const newer = (a, b) => a.split('.').map((n, i) => n - b.split('.')[i]).find((n) => n) > 0;

test('versions go down the list one by one, and the offline copy carries the newest', () => {
  VERSIONS.forEach((v, i) => {
    assert.match(v.version, /^\d+\.\d+\.\d+$/);
    assert.match(v.date, /^\d{4}-\d\d-\d\d$/);
    assert.ok(v.changes.length, `${v.version} does not say what changed`);
    if (i) assert.ok(newer(VERSIONS[i - 1].version, v.version), `${VERSIONS[i - 1].version} should be newer than ${v.version}`);
  });
  assert.equal(sw.match(/const CACHE = `\$\{PREFIX\}([^`]+)`/)[1], VERSION, 'CACHE in sw.js should be the version at the top of versions.js');
});

test('a change to the app has a newer version than main', (t) => {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  let changed;
  let main;
  try {
    changed = git('diff', '--name-only', 'origin/main').split('\n').filter((f) => f && !/^(tests|\.github)\/|\.md$|^package\.json$|^\.gitignore$/.test(f));
    main = git('show', 'origin/main:versions.js').match(/version: '([^']+)'/)[1];
  } catch {
    return t.skip('main is not here to compare with');
  }
  if (changed.length) assert.ok(newer(VERSION, main), `${changed.join(', ')} changed, so give this a version newer than ${main}`);
});
