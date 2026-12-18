import stock from '../../examples/stock.model.mjs';
import { matrix, tasks } from '../orders.mjs';

export function verify({ cases, inventory }) {
  const base = stock.scenarios[0];
  const states = new Map(),
    bad = new Set();
  for (const { trace, stock, sold, readA, readB, lost } of inventory) {
    states.set(tasks(trace), { stock, sold, a: readA || null, b: readB || null });
    if (lost) bad.add(tasks(trace));
  }
  matrix(base, cases, states, bad);
}
