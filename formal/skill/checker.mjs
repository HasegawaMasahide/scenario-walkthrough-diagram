// 検査器の入力を組み立てる / Translate each grammar instance to a checker input.
import assert from 'node:assert/strict';
import { check } from '../../assets/check.mjs';

function model({ waitA, waitB, lock, columns, order }, preset, bad) {
  const step = after => ({ edge: 'e', text: 'x', after: after || undefined });
  const start = order.join(' ');
  return {
    type: 'system',
    title: 'check',
    nodes: { x: { label: 'X', x: 90, y: 90 }, y: { label: 'Y', x: 410, y: 90 } },
    edges: { e: { from: 'x', to: 'y' } },
    scenarios: [
      {
        name: 'S',
        tasks: [
          { id: 'A', name: 'A', steps: [step(), step(waitA)] },
          { id: 'B', name: 'B', steps: [step(waitB)] },
        ],
        exclusive: lock ? [[lock, 'B1']] : [],
        participants: ['x', ...columns.map(task => (task === '*' ? 'y' : { node: 'y', task }))],
        ...(preset ? { presets: [{ name: 'P', order: start }] } : { startAt: start }),
        result: () => ({ text: 'R', bad }),
      },
    ],
  };
}

export function verify({ rows }) {
  const valid = rows.filter(r => r.valid).length;
  assert.equal(rows.length, 4284);
  assert.equal(valid, 210);
  // 不整合だけならモデルは有効 / An inconsistent outcome alone must not invalidate a model.
  for (const row of rows)
    for (const preset of [false, true])
      for (const bad of [false, true]) {
        try {
          const { errors, scenarios } = check(model(row, preset, bad));
          assert.equal(errors.length === 0, row.valid, JSON.stringify(errors));
          if (row.valid) {
            assert.equal(scenarios[0].total, row.total);
            assert.equal(scenarios[0].bad, bad ? row.total : 0);
          }
        } catch (cause) {
          throw new Error(`check ${JSON.stringify({ ...row, preset, bad })}`, { cause });
        }
      }
  console.log('check', { valid, invalid: rows.length - valid, models: rows.length * 4 });
}
