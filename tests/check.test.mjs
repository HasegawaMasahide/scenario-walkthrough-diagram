// モデルのチェックとHTMLの書き出し / Checking a model and writing the HTML
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { check } from '../assets/check.mjs';
import { explore } from '../assets/core.mjs';
import stock from '../examples/stock.model.mjs';
import { cli, root, workspace } from './helpers.mjs';

const example = name => join(root, 'examples', `${name}.model.mjs`);
const checkStock = changes => check({ ...stock, scenarios: [{ ...stock.scenarios[0], ...changes }] });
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

test('排他と表示の区間は、同じタスクのステップを順に指定する', () => {
  for (const range of ['A1-B2', 'A2-A1', 'A1-A2-A2']) {
    for (const changes of [{ exclusive: [[range, 'B1-B2']] }, { display: [range] }])
      assert.ok(
        checkStock(changes).errors.some(e => e.includes(range)),
        JSON.stringify(changes),
      );
  }
});

test('開始位置とプリセットで、番号を飛ばしたり同じステップを繰り返したりできない', () => {
  const { errors } = checkStock({ startAt: 'B2', presets: [{ name: '重複', order: 'A1 B1 A1' }] });
  assert.ok(errors.some(e => e.includes('startAt') && e.includes('B2')));
  assert.ok(errors.some(e => e.includes('重複') && e.includes('A1')));
  assert.deepEqual(checkStock({ startAt: 'A → B1, A2 B' }).errors, []);
});

test('タスクが1つでも、自分の後のステップを待って進めないときはエラーになる', () => {
  const [a] = stock.scenarios[0].tasks;
  const { errors } = checkStock({ tasks: [{ ...a, steps: [{ ...a.steps[0], after: 'A2' }, a.steps[1]] }] });
  assert.ok(errors.some(e => e.includes('進めない')));
});

test('正しい結果の先頭に ! があっても、不整合とは別に数える', () => {
  const { scenarios } = checkStock({ result: s => (s.stock === 0 ? { text: '!確認' } : { text: '確認', bad: true }) });
  assert.equal(scenarios[0].total, 6);
  assert.equal(scenarios[0].bad, 4);
  assert.deepEqual(
    scenarios[0].outcomes.map(o => o.count),
    [2, 4],
  );
});

test('14ステップずつの3タスクでも、順序の数を丸めない', () => {
  const tasks = Array.from('ABC', id => ({ id, steps: Array(14).fill({ text: id }) }));
  const { total, bad, outcomes } = explore({ tasks, result: () => ({ text: '不整合', bad: true }) });
  const expected = 2_120_572_665_910_728_000n; // 42! / (14!)³
  assert.equal(total, expected);
  assert.equal(bad, expected);
  assert.equal(outcomes[0].count, expected);
});

test('シーケンス図の列が存在しないノードやタスクを指していればエラーになる', () => {
  const participants = [...stock.scenarios[0].participants, 'missing', { node: 'db', task: 'X' }];
  const { errors } = checkStock({ participants });
  assert.ok(errors.some(e => e.includes('participants') && e.includes('missing')));
  assert.ok(errors.some(e => e.includes('participants') && e.includes('X')));
});

test('タスクごとに列を分けたときも、すべてのステップの両端に列が要る', () => {
  const participants = ['shopA', { node: 'db', task: 'A' }, 'shopB'];
  assert.ok(checkStock({ participants }).errors.some(e => e.includes('B1') && e.includes('db')));
  assert.deepEqual(checkStock({ participants: [...participants, 'db'] }).errors, []);
});

test('結果の例に出ない途中の状態でも、表示用の関数を確かめる', () => {
  const bFirst = s => s.a === null && s.b !== null;
  const { errors } = checkStock({
    show: s => (bFirst(s) ? { missing: '値' } : {}),
    warn: s => (bFirst(s) ? ['missing'] : []),
    result: (s, end) => {
      if (!end && bFirst(s)) throw new Error('B が先');
      return { text: '同じ結果' };
    },
  });
  assert.ok(errors.some(e => e.includes('show') && e.includes('missing')));
  assert.ok(errors.some(e => e.includes('warn') && e.includes('missing')));
  assert.ok(errors.some(e => e.includes('result') && e.includes('B が先')));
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
