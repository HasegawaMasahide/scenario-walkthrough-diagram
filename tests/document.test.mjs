// 変更の書き出し / Writing out what changed
import assert from 'node:assert/strict';
import test from 'node:test';
import { changedLines, diff } from '../scripts/document.mjs';

const text = (...lines) => lines.join('\n');
const old = text('a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j');

test('離れた変更を、別々のかたまりにする', () => {
  const now = text('a', 'B', 'c', 'd', 'e', 'f', 'g', 'h', 'x', 'i', 'j');
  assert.equal(diff(old, now, 1), text('@@ -1,3 +1,3 @@', ' a', '-b', '+B', ' c', '@@ -8,2 +8,3 @@', ' h', '+x', ' i'));
  assert.equal(diff(old, now, 0), text('@@ -2,1 +2,1 @@', '-b', '+B', '@@ -8,0 +9,1 @@', '+x'));
  assert.deepEqual(changedLines(old, now), [2, 9]);
});

test('端の変更と、変更がないとき', () => {
  assert.equal(diff(old, old), '');
  assert.equal(diff('a\nb', 'b'), text('@@ -1,2 +1,1 @@', '-a', ' b'));
  assert.equal(diff('a', 'a\nb'), text('@@ -1,1 +1,2 @@', ' a', '+b'));
});

test('大きすぎるときは、まとめて置き換えたものとして書く', () => {
  const many = c => Array.from({ length: 2100 }, (_, i) => `${c}${i}`).join('\n');
  const out = diff(`start\n${many('a')}\nend`, `start\n${many('b')}\nend`).split('\n');
  assert.equal(out.length, 1 + 2 + 4200);
  assert.equal(out[0], '@@ -1,2102 +1,2102 @@');
});
