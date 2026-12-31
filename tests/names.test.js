import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortNames } from '../core.js';

test('categories are told apart by as few letters as it takes', () => {
  assert.deepEqual(shortNames(['Family', 'Spiritual', 'Fitness', 'Languages', 'Finances']), ['Fa', 'S', 'Fit', 'L', 'Fin']);
  assert.deepEqual(shortNames(['Work', 'Work']), ['Work', 'Work']);
});
