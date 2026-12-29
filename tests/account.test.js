import test from 'node:test';
import assert from 'node:assert/strict';
import { lockUp, unlock } from '../account.js';

test('a connection is stored so that only the right password opens it', async () => {
  const mine = { owner: 'someone', repo: 'goals', token: 'github_pat_secret' };
  const saved = await lockUp('a long password', mine);
  assert.doesNotMatch(JSON.stringify(saved), /secret|goals|password/);
  assert.deepEqual(await unlock('a long password', saved), mine);
  await assert.rejects(unlock('another password', saved));
  assert.notEqual((await lockUp('a long password', mine)).box, saved.box);
});
