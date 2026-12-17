// モデルのチェックとHTMLの書き出し / Checking a model and writing the HTML
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { cli, root, workspace } from './helpers.mjs';

const example = name => join(root, 'examples', `${name}.model.mjs`);
const edit = (path, from, to) => {
  const s = readFileSync(path, 'utf8');
  assert.ok(s.includes(from), from);
  writeFileSync(path, s.replace(from, to));
};

for (const [name, lines] of Object.entries({
  'price-cache': [
    '順序は126通り、うち不整合12通り',
    'この2区間を同時に動かさなければ防げる: A3-A4 と B2 / A3-A4 と B3',
  ],
  stock: ['順序は6通り、うち不整合4通り'],
  'stock.en': ['6 orders, 4 inconsistent'],
  'order-status': [],
  'photo-share': [],
}))
  test(`例の ${name} に、エラーも警告もない`, () => {
    const r = cli('check', example(name));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout, /\[(エラー|警告|Error|Warning)\]/);
    for (const l of lines) assert.ok(r.stdout.includes(l), `${l}\n${r.stdout}`);
  });

test('図にないエッジを使うとエラーになり、HTMLを作らない', t => {
  const { dir, model } = workspace(t);
  edit(model, "edge: 'ad', back: true", "edge: 'zz', back: true");
  const r = cli('build', model, join(dir, 'out.html'));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /\[エラー\].*zz/);
  assert.throws(() => readFileSync(join(dir, 'out.html')));
});

test('排他を足すと、不整合がなくなる', t => {
  const { model } = workspace(t, 'stock');
  edit(model, '// exclusive:', 'exclusive:');
  assert.match(cli('check', model).stdout, /うち不整合0通り|不整合はない/);
});

test('以前のキー flows で書いたモデルも、同じ結果になる', t => {
  const { model } = workspace(t),
    now = cli('check', model).stdout;
  writeFileSync(
    model,
    readFileSync(model, 'utf8')
      .replaceAll('tasks:', 'flows:')
      .replaceAll(/\btask: /g, 'flow: '),
  );
  assert.equal(cli('check', model).stdout, now);
});

test('HTMLは1枚で完結し、外から何も読み込まない', t => {
  const { dir, model } = workspace(t);
  assert.equal(cli('build', model, join(dir, 'out.html')).status, 0);
  const html = readFileSync(join(dir, 'out.html'), 'utf8');
  assert.doesNotMatch(html, /__[A-Z]+__/, '埋め込みの漏れ');
  assert.doesNotMatch(html, /<(script|link|img|iframe)[^>]+(src|href)="?https?:/i);
  assert.doesNotMatch(html.match(/<script>([\s\S]*)<\/script>/)[1], /^(import|export) /m);
});

test('章ごとに、1つずつ書き出す', t => {
  const { dir, model } = workspace(t);
  assert.equal(cli('build', model, dir, '--chapters').status, 0);
  for (const id of ['cache', 'email'])
    assert.match(readFileSync(join(dir, `価格 test.${id}.html`), 'utf8'), new RegExp(`"chapter":"${id}"`));
});

test('使い方が違うときは、説明を出して終わる', () => {
  for (const args of [
    [],
    ['check'],
    ['edit'],
    ['build', 'a.mjs', '--port', '1'],
    ['edit', 'a.mjs', '--port', 'x'],
    ['check', 'a.mjs', '--lang', 'fr'],
  ]) {
    const r = cli(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /Usage/);
  }
});
