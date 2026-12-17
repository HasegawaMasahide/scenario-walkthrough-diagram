// 図の上で直したレイアウトとテキストを、モデルの文章に書き戻す / Writing a moved layout and edited text back into a model
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { lineOf, patchLayout, patchText } from '../assets/source.mjs';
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

const price = readFileSync(join(root, 'examples', 'price-cache.model.mjs'), 'utf8');
/** 変わった行だけを [前, 後] で返す */
const changes = (src, out) => {
  const now = out.split('\n');
  assert.equal(src.split('\n').length, now.length);
  return src.split('\n').flatMap((l, i) => (l === now[i] ? [] : [[l.trim(), now[i].trim()]]));
};

test('図に見えるテキストは、どれも表示中の言語だけが書き換わる', async () => {
  const model = (await import('../examples/price-cache.model.mjs')).default;
  const paths = [
    ['title'],
    ['lead'],
    ['nodes', 'api', 'label'],
    ['groups', 0, 'label'],
    ['chapters', 1, 'title'],
    ['scenarios', 0, 'name'],
    ['scenarios', 0, 'tasks', 1, 'name'],
    ['scenarios', 1, 'tasks', 0, 'steps', 2, 'text'],
    ['scenarios', 0, 'tasks', 0, 'steps', 1, 'name'],
  ];
  for (const path of paths) {
    const was = path.reduce((x, k) => x[k], model);
    assert.ok(was.ja && was.en, path.join('.'));
    const out = patchText(price, path, 'en', 'NEW');
    const changed = changes(price, out);
    assert.equal(changed.length, 1, path.join('.'));
    const next = (await import(`data:text/javascript,${encodeURIComponent(out)}`)).default;
    assert.deepEqual(
      path.reduce((x, k) => x[k], next),
      { ja: was.ja, en: 'NEW' },
    );
  }
});

test('書き方ごとに、引用符、バックスラッシュ、改行を正しく書く', async () => {
  const src = `export default { a: 'x', b: "x", c: \`x\`, d: ['p', /* 'q' */ { ja: 'x', en: 'y' }], };`;
  const value = `It's "q" \`t\` \${1} \\ end\nnext </script>`;
  const load = async s => (await import(`data:text/javascript,${encodeURIComponent(s)}`)).default;
  for (const key of ['a', 'b', 'c']) assert.equal((await load(patchText(src, [key], 'ja', value)))[key], value);
  assert.deepEqual((await load(patchText(src, ['d', 1], 'ja', value))).d, ['p', { ja: value, en: 'y' }]);
  assert.equal(patchText(src, ['a'], 'ja', "It's"), src.replace("'x'", "'It\\'s'"));
});

test('関数、変数、式で書かれた値は書き換えず、その行を教える', () => {
  const src = [
    'const NAME = "x";',
    'export default {',
    '  title: NAME,',
    "  lead: 'a' + 'b',",
    '  nodes: { a: { label: `${NAME}` } },',
    '  scenarios: [',
    '    { name: make("s"), tasks: [',
    "      { id: 'A', steps: [",
    "        { name: 'n', text: s => `${s.x}円` },",
    '        ...more,',
    "        { text: 't' },",
    '      ] },',
    '    ] },',
    '  ],',
    '};',
  ].join('\n');
  const steps = ['scenarios', 0, 'tasks', 0, 'steps'];
  for (const [path, line] of [
    [['title'], 3],
    [['lead'], 4],
    [['nodes', 'a', 'label'], 5],
    [['scenarios', 0, 'name'], 7],
    [[...steps, 0, 'text'], 9],
    // 展開の後は、番号が分からない
    [[...steps, 2, 'text'], 8],
  ]) {
    assert.equal(patchText(src, path, 'ja', 'z'), null, path.join('.'));
    assert.equal(lineOf(src, path), line, path.join('.'));
  }
  assert.equal(patchText(src, [...steps, 0, 'name'], 'ja', 'z'), src.replace("name: 'n'", "name: 'z'"));
});

test('表示中の言語のテキストがなければ、書き換えない', () => {
  const src = "export default { title: { ja: 'あ' } }";
  assert.equal(patchText(src, ['title'], 'en', 'a'), null);
  assert.equal(patchText(src, ['title'], 'ja', 'い'), src.replace('あ', 'い'));
});
