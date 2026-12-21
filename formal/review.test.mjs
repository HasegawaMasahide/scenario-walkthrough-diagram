// Quint を使う設計レビューの結合試験 / End-to-end review with Quint on PATH.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { root, workspace } from '../tests/helpers.mjs';

const spec = join(root, 'templates/quint/stock.qnt');
const review = join(root, 'scripts/review.mjs');
const run = (model, ...args) =>
  JSON.parse(execFileSync(process.execPath, [review, model, spec, '--samples', '100', '--seed', '1', ...args]));

test('Quint のテストが出力した順序を再生し、競合と排他後の結果を区別する', t => {
  const { dir, model } = workspace(t, 'stock');
  execFileSync('quint', ['test', spec, '--backend=typescript', '--out-itf=' + join(dir, '{test}.json')]);
  const replay = name => JSON.parse(execFileSync(process.execPath, [review, model, join(dir, name + '.json')]));
  const race = replay('raceTest');
  assert.equal(race.status, 'passed');
  assert.equal(race.bad, true);
  writeFileSync(model, readFileSync(model, 'utf8').replace('// exclusive:', 'exclusive:'));
  const locked = replay('lockedTest');
  assert.equal(locked.status, 'passed');
  assert.equal(locked.bad, false);
  assert.equal(locked.done, true);
});

test('反例と到達例を区別し、元のファイルを変えずに直前から再生できる図を作る', t => {
  const { dir, model } = workspace(t, 'stock');
  const original = readFileSync(model, 'utf8');
  for (const [expected, args] of [
    ['violation', []],
    ['observed', ['--observe', 'bothRead']],
  ]) {
    const html = join(dir, expected + '.html');
    const { status, order, startAt } = run(model, ...args, '--html', html);
    assert.equal(status, expected);
    const steps = order.split(' ');
    if (status === 'violation') {
      const demo = JSON.parse(readFileSync(join(root, 'examples/stock.itf.json'), 'utf8'));
      assert.deepEqual(
        steps,
        demo.states.slice(1).map(s => s.last),
      );
    }
    assert.deepEqual(steps.slice(0, 2).sort(), ['A1', 'B1']);
    assert.deepEqual(steps.slice(2).sort(), expected === 'violation' ? ['A2', 'B2'] : []);
    assert.equal(startAt, steps.slice(0, -1).join(' '));
    const { at } = JSON.parse(readFileSync(html, 'utf8').match(/^const PICK = (.+);$/m)[1]);
    assert.equal(at.order, startAt);
    assert.ok(at.presets.some(p => p.order === order));
  }
  assert.equal(readFileSync(model, 'utf8'), original);
});

test('排他後の探索で見つからなかったときは、通常の実行例を反例として出力しない', t => {
  const { dir, model } = workspace(t, 'stock');
  const html = join(dir, 'locked.html');
  writeFileSync(model, readFileSync(model, 'utf8').replace('// exclusive:', 'exclusive:'));
  for (const args of [[], ['--observe', 'bothRead']]) {
    const result = run(model, '--init', 'lockedInit', ...args, '--html', html);
    assert.equal(result.status, 'not-found');
    assert.ok(!Object.hasOwn(result, 'order'));
    assert.ok(!existsSync(html));
  }
});

test('Quint の構文エラーを探索の空振りにしない', t => {
  const { dir, model } = workspace(t, 'stock');
  const broken = join(dir, 'broken.qnt');
  writeFileSync(broken, 'module broken { action init =');
  const result = spawnSync(process.execPath, [review, model, broken, '--observe', 'bothRead'], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stdout, /not-found/);
  assert.match(result.stderr, /broken\.qnt|quint/i);
});
