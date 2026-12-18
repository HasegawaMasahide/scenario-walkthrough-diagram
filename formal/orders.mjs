// 2タスクの実行順序の照合 / Compare two-task traces with the player and checker.
import assert from 'node:assert/strict';
import { blockers, complete, explore, playable, replay, suggest } from '../assets/core.mjs';

const word = history =>
  history
    .map(i => {
      assert(i === 0 || i === 1, `Unknown task index ${i}`);
      return 'AB'[i];
    })
    .join('');
export const tasks = trace => trace.map(step => step[0]).join('');
const range = (first, last) => (first === last ? first : `${first}-${last}`);
const pair = ([a, b, c, d]) => [range(a, b), range(c, d)];

// 両タスクの各時点で、次の1手を許す条件と、行き止まりまでの順序の集計を比べる。
// Check both possible next steps at every prefix and count maximal runs by outcome.
export function compare(sc, legal, bad, states) {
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

// 同じ制約を、検証用のタスクにも実例にも適用できる。
// Apply one constraint matrix to either a synthetic task pair or a concrete example.
export function matrix(base, cases, states, bad) {
  assert.equal(cases.length, 2560);
  const seen = new Set();
  const coverage = { prefixes: 0, good: 0, bad: 0, deadlock: 0 };
  let checked = 0,
    fixed = 0;
  for (const { after, exclusive, legal, fixes } of cases) {
    const key = JSON.stringify({ after: after.sort(), exclusive });
    seen.add(key);
    const sc = {
      ...base,
      exclusive: exclusive.length ? [pair(exclusive)] : [],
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
      if (fixes && result.bad && !result.deadlock) {
        assert.deepEqual(suggest(sc).sort(), fixes.map(pair).sort(), 'suggest');
        checked++;
        if (fixes.length) fixed++;
      }
      coverage.prefixes += legal.length;
      for (const kind in result) coverage[kind] += result[kind];
    } catch (cause) {
      throw new Error(`scheduling ${key}`, { cause });
    }
  }
  assert.equal(seen.size, cases.length);
  assert.deepEqual(coverage, { prefixes: 6208, good: 320, bad: 448, deadlock: 2176 });
  console.log(cases.length, 'cases', coverage);
  return { checked, fixed };
}
