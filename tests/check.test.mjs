// モデルのチェックとHTMLの書き出し / Checking a model and writing the HTML
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { Script } from 'node:vm';
import { parseDisplay } from '../assets/core.mjs';
import { kit } from '../scripts/kit.mjs';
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

/** 書き出したHTMLで、画面に出せる言語 */
const offered = (t, name, change = s => s) => {
  const { dir, model } = workspace(t, name);
  writeFileSync(model, change(readFileSync(model, 'utf8')));
  const r = cli('build', model, join(dir, 'out.html'));
  assert.equal(r.status, 0, r.stdout);
  const pick = /^const PICK = (.*);$/m.exec(readFileSync(join(dir, 'out.html'), 'utf8'))[1];
  return { langs: JSON.parse(pick).langs, out: r.stdout };
};

test('まとめて埋め込んだスクリプトに、名前の重なりも書式の誤りもない', t => {
  const { dir, model } = workspace(t);
  cli('build', model, join(dir, 'out.html'));
  const html = readFileSync(join(dir, 'out.html'), 'utf8');
  const read = f => readFileSync(join(root, 'assets', f), 'utf8');
  new Script(html.match(/<script>([\s\S]*)<\/script>/)[1]);
  new Script([kit({}), read('editor.js'), read('local.js')].join('\n'));
});

test('訳が揃っているときだけ、言語を切り替えられる', t => {
  assert.deepEqual(offered(t, 'price-cache').langs, ['ja', 'en']);
  assert.deepEqual(offered(t, 'stock').langs, ['ja']);
  const none = offered(t, 'stock', s => s.replace("type: 'system',", "type: 'system', langs: ['ja', 'en'],"));
  assert.deepEqual(none.langs, ['ja']);
  assert.match(none.out, /\[警告\] 訳に漏れがあるので、言語の切り替えを出さず、日本語で表示する/);
  const one = offered(t, 'price-cache', s =>
    s.replace("{ ja: 'キャッシュを見る', en: 'Look in the cache' }", "'キャッシュを見る'"),
  );
  assert.deepEqual(one.langs, ['ja']);
  assert.match(one.out, /英語の訳がない: キャッシュを見る/);
});

test('ノードの中の値だけに訳の漏れがあっても、見つける', t => {
  const { langs, out } = offered(t, 'price-cache', s => {
    const next = s.replace(/(show: s => \(\{[\s\S]*?)\{ ja: ('[^']*'), en: '[^']*' \}/, '$1$2');
    assert.notEqual(next, s);
    return next;
  });
  assert.deepEqual(langs, ['ja'], out);
});

test('英語だけのモデルで langs に両方を書いても、切り替えを出さない', t => {
  const { langs, out } = offered(t, 'stock.en', s => s.replace("langs: ['en']", "langs: ['en', 'ja']"));
  assert.deepEqual(langs, ['en']);
  assert.match(out, /The language switch is hidden because nothing is translated/);
});

test('display を書かないシナリオは「全部」で開き、書けばそれに従う', () => {
  const sc = {
    name: 's',
    tasks: [
      { id: 'A', steps: [{}, {}] },
      { id: 'B', steps: [{}] },
    ],
  };
  const as = spec => {
    const { mode, picks } = parseDisplay(sc, spec);
    return [mode, ...picks];
  };
  assert.deepEqual(as(undefined), ['all']);
  assert.deepEqual(as('step'), ['step']);
  assert.deepEqual(as(['A1-A2', 'B1']), ['pick', '0:0', '0:1', '1:0']);
  assert.throws(() => as(['C1']));
});

test('途中の順序から開く例は、ステップごとに再生する', async () => {
  for (const name of ['price-cache', 'order-status', 'photo-share', 'stock', 'stock.en']) {
    const model = (await import(`../examples/${name}.model.mjs`)).default;
    for (const sc of model.scenarios) assert.equal(sc.display === 'step', !!sc.startAt, `${name}: ${sc.id}`);
  }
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
    ['edit', 'a.mjs', '--model', 'nope'],
    ['check', 'a.mjs', '--model', 'haiku'],
    ['check', 'a.mjs', '--lang', 'fr'],
  ]) {
    const r = cli(...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /Usage/);
  }
});
