// Quint の ITF トレースを読み、図とチェックが使う実装と照合する。
// Compare Quint's ITF traces with the code shared by the player and checker.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const suites = {
  skill: ['scheduling', 'checker', 'editor', 'revision', 'agent', 'permissions', 'instructions'],
  examples: ['stock', 'priceTraces'],
};
const scope = process.argv[2] ?? 'skill';
if (!Object.hasOwn(suites, scope) || process.argv.length > 3)
  throw new Error('Usage: node formal/verify.mjs [skill|examples]');

const dir = mkdtempSync(join(tmpdir(), 'walkthrough-quint-'));
const quint = (command, file, ...args) =>
  execFileSync('quint', [command, join(import.meta.dirname, scope, file), ...args], { cwd: dir, stdio: 'inherit' });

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
  for (const name of suites[scope]) {
    console.log('\n' + scope + '/' + name);
    const { verify } = await import(`./${scope}/${name}.mjs`);
    quint('test', name + '.qnt', '--backend=typescript', '--out-itf=' + join(dir, '{test}.json'));
    await verify(readTrace(name + 'Test'), dir);
  }
  const model = scope === 'skill' ? 'concurrent.qnt' : 'priceCache.qnt';
  quint('test', model, '--backend=typescript');
  quint('verify', model, '--backend=tlc', '--invariant=correct', '--apalache-version=0.62.4', '--verbosity=3');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
