// 実際の保存・取り消し API を、作業用ファイルと模擬エージェントで照合する。
// Run the real local HTTP API against a temporary file and a simulated agent.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { command, editor } from '../../tests/helpers.mjs';

export async function verify({ rows }, dir) {
  assert.equal(rows.length, 24);
  const cwd = join(dir, 'revision');
  mkdirSync(cwd);
  const model = join(cwd, 'test.model.mjs');
  const original = '// 120円';
  const versions = { agent: '// 150円', seen: '// seen', newer: '// newer' };
  const read = () => readFileSync(model, 'utf8');
  writeFileSync(model, original);
  let close;
  try {
    const server = await editor(
      {
        after(fn) {
          close = fn;
        },
      },
      model,
      ['--agent', 'claude', '--command', command(cwd, 'fake-claude.mjs')],
    );
    for (const row of rows) {
      const { op, current, base, force, accept } = row;
      const undo = op === 'undo';
      const send = args =>
        undo ? server.call('POST', 'undo', args) : server.call('PUT', 'model', { src: '// save', ...args });
      const context = JSON.stringify(row);
      writeFileSync(model, original);
      const id = undo ? (await server.talk('変えて')).id : undefined;
      if (undo) assert.equal(read(), versions.agent, context);
      let hash;
      if (base === 'seen') {
        writeFileSync(model, versions.seen);
        const conflict = await send({ id });
        assert.equal(conflict.status, 409, context);
        assert.ok(conflict.hash, context);
        assert.equal(read(), versions.seen, context);
        hash = conflict.hash;
      }
      writeFileSync(model, versions[current]);
      const response = await send({ id, base: hash, force });
      assert.equal(response.status, accept ? 200 : 409, context);
      assert.equal(read(), accept ? (undo ? original : '// save') : versions[current], context);
      if (accept && undo) assert.equal((await send({ id })).status, 404, context);
    }
  } finally {
    await close?.();
  }
  console.log('server', rows.length, 'save and undo requests');
}
