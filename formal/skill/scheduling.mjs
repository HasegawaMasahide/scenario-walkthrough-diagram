import assert from 'node:assert/strict';
import { explore } from '../../assets/core.mjs';
import { matrix, tasks } from '../orders.mjs';

// 同時に区間内にいたことがあるかを記録する。利用者のモデルには依存しない。
// Record overlaps in a synthetic pair of critical sections.
const pair = {
  init: () => ({ active: 0, overlap: false }),
  tasks: Array.from('AB', id => ({
    id,
    steps: [
      {
        text: 'enter',
        do(s) {
          s.active++;
          if (s.active > 1) s.overlap = true;
        },
      },
      {
        text: 'leave',
        do(s) {
          s.active--;
        },
      },
    ],
  })),
  result: s => ({ text: 'end', bad: s.overlap }),
};

export function verify({ cases, prefixes, largeCount }) {
  const states = new Map(),
    bad = new Set();
  for (const { trace, active, overlap } of prefixes) {
    states.set(tasks(trace), { active, overlap });
    if (overlap) bad.add(tasks(trace));
  }
  const suggestions = matrix(pair, cases, states, bad);
  assert.deepEqual(suggestions, { checked: 260, fixed: 69 });
  console.log('suggest', suggestions);
  const independent = Array.from('ABC', id => ({ id, steps: Array(14).fill({ text: id }) }));
  assert.equal(explore({ tasks: independent }).total, largeCount);
  console.log('3 × 14 steps', largeCount);
}
