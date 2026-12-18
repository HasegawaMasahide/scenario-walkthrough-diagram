// Quint の ITF トレースを読み、図とチェックが使う実装と照合する。
// Compare Quint's ITF traces with the code shared by the player and checker.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { blockers, complete, explore, playable, replay, suggest } from '../assets/core.mjs';
import price from '../examples/price-cache.model.mjs';
import stock from '../examples/stock.model.mjs';

const word = history =>
  history
    .map(i => {
      assert(i === 0 || i === 1, `Unknown task index ${i}`);
      return 'AB'[i];
    })
    .join('');
const tasks = trace => trace.map(step => step[0]).join('');
const range = (first, last) => (first === last ? first : `${first}-${last}`);

// 両タスクの各時点で、次の1手を許す条件と、行き止まりまでの順序の集計を比べる。
// Check both possible next steps at every prefix and count maximal runs by outcome.
function compare(sc, legal, bad, states) {
  const length = sc.tasks.reduce((n, task) => n + task.steps.length, 0);
  const terminal = new Map();
  const expected = { good: 0, bad: 0, deadlock: 0 };
  assert(legal.has(''));
  for (const prefix of legal) {
    const h = Array.from(prefix, id => 'AB'.indexOf(id));
    const { counts, state } = replay(sc, h);
    assert.deepEqual(state, states.get(prefix), `replay ${prefix}`);
    let moved = false;
    for (const [i, task] of sc.tasks.entries()) {
      const next = prefix + task.id;
      const allowed = legal.has(next);
      assert.equal(!!task.steps[counts[i]] && !blockers(sc, counts, i).length, allowed, `blockers ${next}`);
      assert.deepEqual(playable(sc, [...h, i]), allowed ? [...h, i] : h, `playable ${next}`);
      moved ||= allowed;
    }
    // 複数の候補があれば A が先 / The first task wins ties.
    let end = prefix;
    while (legal.has(end + 'A') || legal.has(end + 'B')) end += legal.has(end + 'A') ? 'A' : 'B';
    assert.equal(word(complete(sc, h)), end, `complete ${prefix}`);
    if (moved) continue;
    const done = prefix.length === length;
    if (done) assert.equal(!!sc.result(state, true).bad, bad.has(prefix), `result ${prefix}`);
    const kind = !done ? 'deadlock' : bad.has(prefix) ? 'bad' : 'good';
    terminal.set(prefix, kind);
    expected[kind]++;
  }

  const { total, bad: failures, outcomes } = explore(sc);
  const actual = { good: 0, bad: 0, deadlock: 0 };
  for (const o of outcomes) {
    const kind = o.deadlock ? 'deadlock' : o.bad ? 'bad' : 'good';
    assert.equal(terminal.get(word(o.example)), kind, `example ${word(o.example)}`);
    actual[kind] += o.count;
  }
  assert.deepEqual(actual, expected);
  assert.equal(total, terminal.size);
  assert.equal(failures, expected.bad + expected.deadlock);
  return expected;
}

function verifyStock({ cases, inventory, largeCount }) {
  const base = stock.scenarios[0];
  const states = new Map(),
    bad = new Set();
  for (const { trace, stock, sold, readA, readB, lost } of inventory) {
    states.set(tasks(trace), { stock, sold, a: readA || null, b: readB || null });
    if (lost) bad.add(tasks(trace));
  }
  assert.equal(cases.length, 2560);
  const seen = new Set();
  const coverage = { prefixes: 0, good: 0, bad: 0, deadlock: 0 };
  for (const { after, exclusive, legal } of cases) {
    const key = JSON.stringify({ after: after.sort(), exclusive });
    seen.add(key);
    const [a, b, c, d] = exclusive;
    const sc = {
      ...base,
      exclusive: exclusive.length ? [[range(a, b), range(c, d)]] : [],
      tasks: base.tasks.map(task => ({
        ...task,
        steps: task.steps.map((step, i) => ({
          ...step,
          after: after.filter(([, to]) => to === task.id + (i + 1)).map(([from]) => from),
        })),
      })),
    };
    try {
      const result = compare(sc, new Set(legal.map(tasks)), bad, states);
      coverage.prefixes += legal.length;
      for (const kind in result) coverage[kind] += result[kind];
    } catch (cause) {
      throw new Error(`stock ${key}`, { cause });
    }
  }
  assert.equal(seen.size, cases.length);
  assert.deepEqual(coverage, { prefixes: 6208, good: 320, bad: 448, deadlock: 2176 });
  console.log('stock', cases.length, 'cases', coverage);

  const independent = Array.from('ABC', id => ({ id, steps: Array(14).fill({ text: id }) }));
  assert.equal(explore({ tasks: independent }).total, largeCount);
  console.log('3 × 14 steps', largeCount);
}

function verifyPrice({ rows }) {
  const base = price.scenarios.find(sc => sc.id === 'race');
  const fixes = [
    ['A3-A4', 'B2'],
    ['A3-A4', 'B3'],
  ];
  assert.deepEqual(suggest(base).sort(), fixes);
  for (const [exclude, total, stale] of [
    [0, 126, 12],
    [2, 102, 0],
    [3, 96, 0],
  ]) {
    const sc = { ...base, exclusive: exclude ? [fixes[exclude - 2]] : [] };
    const states = new Map(),
      bad = new Set();
    for (const { trace, s } of rows) {
      if (s.exclude !== exclude) continue;
      const prefix = trace.join('');
      states.set(prefix, { db: s.db, held: s.held || null, redis: s.redis || null });
      if (prefix.length === 9 && s.redis && s.redis !== s.db) bad.add(prefix);
    }
    try {
      const result = compare(sc, new Set(states.keys()), bad, states);
      assert.deepEqual(result, { good: total - stale, bad: stale, deadlock: 0 });
      console.log('price-cache', sc.exclusive, states.size, 'prefixes', result);
    } catch (cause) {
      throw new Error(`price-cache ${JSON.stringify(sc.exclusive)}`, { cause });
    }
  }
}

const dir = mkdtempSync(join(tmpdir(), 'walkthrough-quint-'));
const quint = (command, file, ...args) =>
  execFileSync('quint', [command, join(import.meta.dirname, file), ...args], { cwd: dir, stdio: 'inherit' });

function readTrace(test) {
  const trace = JSON.parse(readFileSync(join(dir, test + '.json'), 'utf8'), (_, v) => {
    if (v?.['#bigint'] === undefined) return v?.['#set'] ?? v;
    const n = BigInt(v['#bigint']);
    return Number.isSafeInteger(Number(n)) ? Number(n) : n;
  });
  assert.equal(trace['#meta'].status, 'passed');
  assert.equal(trace.states.length, 1);
  return trace.states[0];
}

try {
  const output = '--out-itf=' + join(dir, '{test}.json');
  quint('test', 'scheduling.qnt', '--backend=typescript', output);
  verifyStock(readTrace('schedulesTest'));
  quint('test', 'priceCache.qnt', '--backend=typescript');
  quint('test', 'priceTraces.qnt', '--backend=typescript', output);
  verifyPrice(readTrace('priceTracesTest'));
  quint(
    'verify',
    'priceCache.qnt',
    '--backend=tlc',
    '--invariant=correct',
    '--apalache-version=0.62.4',
    '--verbosity=3',
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
