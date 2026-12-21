import assert from 'node:assert/strict';
import { suggest } from '../../assets/core.mjs';
import price from '../../examples/price-cache.model.mjs';
import { compare } from '../orders.mjs';

export function verify({ rows }) {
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
