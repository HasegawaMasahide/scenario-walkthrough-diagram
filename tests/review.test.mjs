// Quint をインストールせず、ITF と図の対応を検査する / Check replay without installing Quint.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import stock from '../examples/stock.model.mjs';
import { compareTrace } from '../scripts/trace.mjs';
import { root, workspace } from './helpers.mjs';

const sc = stock.scenarios[0];
const state = (last, stock, sold) => ({
  last,
  snapshot: {
    stock: { '#bigint': String(stock) },
    sold: { '#bigint': String(sold) },
  },
});
const race = () => ({
  '#meta': { format: 'ITF', status: 'violation' },
  states: [state('', 2, 0), state('A1', 2, 0), state('B1', 2, 0), state('A2', 1, 1), state('B2', 1, 2)],
});
const run = (...args) => spawnSync(process.execPath, [join(root, 'scripts/review.mjs'), ...args], { encoding: 'utf8' });

test('反例の直前から開始し、最後の状態にも移動できる', () => {
  const result = compareTrace(sc, race());
  assert.equal(result.status, 'violation');
  assert.equal(result.order, 'A1 B1 A2 B2');
  assert.equal(result.startAt, 'A1 B1 A2');
  assert.ok(result.presets.some(p => p.order === result.order));
});

test('未知の番号、順序違反、待ち合わせ、排他に反する反例は使わない', () => {
  for (const wrong of ['A', 'A01', 'A2', 'X1', 'A1 B1', '']) {
    const trace = race();
    trace.states[1].last = wrong;
    assert.throws(() => compareTrace(sc, trace));
  }
  assert.throws(() => compareTrace({ ...sc, exclusive: [['A1-A2', 'B1-B2']] }, race()), /B1/);
  const [a, b] = sc.tasks;
  const blocked = { ...b, steps: [{ ...b.steps[0], after: 'A2' }, b.steps[1]] };
  assert.throws(() => compareTrace({ ...sc, tasks: [a, blocked] }, race()), /B1/);
});

test('途中の値や検査項目が食い違うとき、またはJSで不整合にならないときは失敗する', () => {
  for (const snapshot of [
    {},
    { missing: 0 },
    { stock: 2 },
    { stock: 1, sold: 1 },
    { stock: { '#bigint': '9007199254740993' }, sold: 0 },
  ]) {
    const trace = race();
    trace.states[1].snapshot = snapshot;
    assert.throws(() => compareTrace(sc, trace));
  }
  for (const status of ['ok', 'failed', undefined]) {
    const trace = race();
    trace['#meta'].status = status;
    assert.throws(() => compareTrace(sc, trace));
  }
  assert.throws(() => compareTrace({ ...sc, result: () => ({ text: 'ok' }) }, race()), /result/);
});

test('途中の到達例や明示した再現テストは不整合と区別する', () => {
  for (const status of ['observed', 'passed']) {
    const trace = race();
    trace['#meta'].status = status;
    trace.states.length = 3;
    const result = compareTrace(sc, trace);
    assert.equal(result.status, status);
    assert.equal(result.order, 'A1 B1');
  }
});

test('待ち合わせで最初から進めないときは空の順序とデッドロックを返す', () => {
  const trace = race();
  trace.states.length = 1;
  const tasks = sc.tasks.map((t, i) => ({ ...t, steps: [{ ...t.steps[0], after: i ? 'A1' : 'B1' }, t.steps[1]] }));
  const result = compareTrace({ ...sc, tasks }, trace);
  assert.equal(result.status, 'deadlock');
  assert.equal(result.order, '');
});

test('既存のITFを再生し、元のモデル、既存の出力、ITFの値を保護する', t => {
  const { dir, model } = workspace(t, 'stock');
  const input = join(dir, 'case.itf.json'),
    html = join(dir, 'case.html');
  const trace = race();
  trace.states[1].irrelevant = 'PRIVATE_TRACE_DATA';
  writeFileSync(input, JSON.stringify(trace));
  const original = readFileSync(model, 'utf8');
  const args = [model, input, '--html', html, '--lang', 'en'];
  const r = run(...args);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).startAt, 'A1 B1 A2');
  const page = readFileSync(html, 'utf8');
  assert.ok(page.includes('"order":"A1 B1 A2"'));
  assert.ok(page.includes('"order":"A1 B1 A2 B2"'));
  assert.ok(!page.includes('PRIVATE_TRACE_DATA'));
  writeFileSync(html, 'older');
  assert.notEqual(run(...args).status, 0);
  assert.equal(readFileSync(html, 'utf8'), 'older');
  assert.equal(readFileSync(model, 'utf8'), original);
  assert.equal(readFileSync(input, 'utf8'), JSON.stringify(trace));
});

test('複数シナリオでは明示的に対象を選び、不一致や不正なオプションではHTMLを残さない', t => {
  const { dir, model } = workspace(t, 'stock');
  const input = join(dir, 'case.json'),
    html = join(dir, 'case.html');
  writeFileSync(input, JSON.stringify(race()));
  writeFileSync(
    model,
    readFileSync(model, 'utf8').replace('export default {', 'const m = {') +
      "\nm.scenarios[0].id='a'; m.scenarios.push({...m.scenarios[0],id:'b'});\nexport default m;\n",
  );
  assert.notEqual(run(model, input).status, 0);
  const result = run(model, input, '--scenario', 'b');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).scenario, 'b');
  for (const args of [['--scenario', 'absent'], ['--scenario', 'b', '--samples', '0'], ['--unknown']]) {
    assert.notEqual(run(model, input, ...args, '--html', html).status, 0);
    assert.equal(existsSync(html), false);
  }
  const invalid = race();
  invalid.states[1].snapshot.stock = 0;
  writeFileSync(input, JSON.stringify(invalid));
  assert.notEqual(run(model, input, '--scenario', 'b', '--html', html).status, 0);
  assert.equal(existsSync(html), false);
});

test('図が区切りに使う文字を含むタスクIDの順序は拒否する', () => {
  for (const id of ['A B', 'A→B', 'A,B']) {
    const trace = race();
    for (const s of trace.states) s.last = s.last.replace(/^A/, id);
    const tasks = [{ ...sc.tasks[0], id }, sc.tasks[1]];
    assert.throws(() => compareTrace({ ...sc, tasks }, trace));
  }
});

test('到達例の位置で止まった場合はQuintの判定とJSの待ち先を残す', () => {
  const t = race();
  t.states.length = 2;
  t['#meta'].status = 'observed';
  const [a, b] = sc.tasks;
  const tasks = [
    { ...a, steps: [a.steps[0], { ...a.steps[1], after: 'B1' }] },
    { ...b, steps: [{ ...b.steps[0], after: 'A2' }, b.steps[1]] },
  ];
  const report = compareTrace({ ...sc, tasks }, t);
  assert.equal(report.status, 'deadlock');
  assert.equal(report.traceStatus, 'observed');
  assert.deepEqual(report.blocked, [
    { step: 'A2', waitsFor: ['B1'] },
    { step: 'B1', waitsFor: ['A2'] },
  ]);
});
