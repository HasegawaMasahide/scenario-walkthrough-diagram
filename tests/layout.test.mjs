// 図の上で動かしたレイアウトを、モデルの文章に書き戻す / Writing a moved layout back into the text of a model
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { patchLayout } from '../assets/layout.mjs';
import { root } from './helpers.mjs';

test('動かした値だけが変わり、ほかは1文字も変わらない', () => {
  const src = readFileSync(join(root, 'examples', 'price-cache.model.mjs'), 'utf8');
  const out = patchLayout(src, {
    nodes: { redis: { x: 600, y: 40 } },
    edges: { ba: { shift: [0, 10] }, aq: { at: 500 } },
  });
  const before = src.split('\n'),
    after = out.split('\n'),
    changed = before.flatMap((l, i) => (l === after[i] ? [] : [after[i].trim()]));
  assert.equal(before.length, after.length);
  assert.deepEqual(changed, [
    "redis: { label: 'Redis', x: 600, y: 40 },",
    "ba: { from: 'browser', to: 'api', shift: [0, 10] },",
    "aq: { from: 'api', to: 'queue', route: 'hvh', at: 500, shift: [14, -12], async: true, labelOn: 2 },",
  ]);
});

test('文字列や注釈の中の紛らわしい書き方に惑わされない', () => {
  const src = `export default {\n  nodes: { /* x: 1 */ 'a-b': { label: 'x: { 9', x: 10, y: 20 }, 日本: { x: 1, y: 3 /* 縦 */ } }, // nodes: {\n  edges: { e: { from: 'a-b', text: \`\${ '}' } {\`, to: '日本' // 先\n } },\n};`;
  const out = patchLayout(src, { nodes: { 'a-b': { x: 50 }, 日本: { y: 8 } }, edges: { e: { route: 'vh' } } });
  assert.equal(
    out,
    src.replace('x: 10', 'x: 50').replace('y: 3 ', 'y: 8 ').replace("to: '日本'", "to: '日本', route: 'vh'"),
  );
});

test('場所が分からない書き方なら、何も変えずに null を返す', () => {
  assert.equal(patchLayout('const a = {}; export default make(a)', { nodes: { a: { x: 1 } }, edges: {} }), null);
});
