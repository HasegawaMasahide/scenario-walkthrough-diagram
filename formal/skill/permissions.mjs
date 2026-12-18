import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { acp } from '../../scripts/acp.mjs';
import { root } from '../../scripts/kit.mjs';

function fixtures(dir) {
  const cwd = join(dir, 'project');
  mkdirSync(cwd);
  mkdirSync(join(dir, 'models'));
  const paths = {
    model: join(dir, 'models', 'a.mjs'),
    alias: join(cwd, 'alias'),
    sibling: join(dir, 'models', 'b.mjs'),
    workspace: join(cwd, 'notes'),
    skill: join(root, 'SKILL.md'),
    outside: join(dir, 'project-extra'),
    linkOut: join(cwd, 'link'),
    relative: 'a.mjs',
  };
  for (const name of ['model', 'sibling', 'workspace', 'outside']) writeFileSync(paths[name], name);
  symlinkSync(paths.model, paths.alias);
  symlinkSync(paths.outside, paths.linkOut);
  return { cwd, paths };
}

// プロセスだけを差し替え、実際の ACP ハンドラーに要求を送る。
// Replace only the process and drive the actual ACP handlers through the streams.
async function session(cwd, path) {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
  });
  const send = msg => child.stdout.write(JSON.stringify(msg) + '\n');
  const prompt = Promise.withResolvers(),
    writes = [];
  let reply,
    seq = 0;
  child.stdin.on('data', data => {
    const msg = JSON.parse(data);
    if (msg.method === 'initialize') send({ id: msg.id, result: { protocolVersion: 1 } });
    else if (msg.method === 'session/new') send({ id: msg.id, result: { sessionId: 's' } });
    else if (msg.method === 'session/prompt') prompt.resolve(msg.id);
    else reply = msg;
  });
  const agent = acp({ cwd, path, write: text => writes.push(text) }, () => child);
  const done = agent.ask({ prompt: 'test', signal: new AbortController().signal, onEvent() {} });
  const id = await Promise.race([prompt.promise, done]);
  assert.equal(typeof id, 'number', 'ACP prompt');
  return {
    writes,
    call(method, params) {
      send({ id: ++seq, method, params });
      assert.equal(reply?.id, seq, method);
      return reply;
    },
    async finish() {
      send({ id, result: { stopReason: 'end_turn' } });
      assert((await done).ok);
    },
  };
}

export async function verify({ rows }) {
  assert.equal(rows.length, 5 * 73 * 16);
  const dir = mkdtempSync(join(tmpdir(), 'walkthrough-permissions-'));
  try {
    const { cwd, paths } = fixtures(dir);
    const { call, writes, finish } = await session(cwd, paths.model);
    let grants = 0,
      operations = 0;
    for (const [i, row] of rows.entries()) {
      const { kind, targets, options, expected } = row;
      const [first, second] = targets;
      const toolCall = {
        toolCallId: String(i),
        kind,
        title: kind,
        locations: first ? [{ path: paths[first] }] : [],
        content: second ? [{ type: 'diff', path: paths[second], newText: 'test' }] : [],
      };
      const reply = call('session/request_permission', {
        sessionId: 's',
        toolCall,
        options: options.map(kind => ({ kind, name: kind, optionId: 'id-' + kind })),
      });
      const want =
        expected === 'cancelled' ? { outcome: expected } : { outcome: 'selected', optionId: 'id-' + expected };
      assert.deepEqual(reply.result?.outcome, want, JSON.stringify(row));
      const allow = expected === 'allow_once';
      if (allow) grants++;

      // 直接の読み書きも同じ範囲に限る / Direct file requests must respect the same scope.
      if (targets.length !== 1 || options.length !== 4 || !['read', 'edit'].includes(kind)) continue;
      const op = kind === 'edit' ? 'fs/write_text_file' : 'fs/read_text_file';
      const result = call(op, { sessionId: 's', path: paths[first], ...(kind === 'edit' && { content: first }) });
      assert.equal(result.error?.code, allow ? undefined : -32000, op + ' ' + first);
      if (allow && kind === 'read') assert.equal(typeof result.result?.content, 'string', first);
      assert.deepEqual(writes.splice(0), kind === 'edit' && allow ? [first] : [], op + ' ' + first);
      operations++;
    }
    await finish();
    assert.equal(grants, 528);
    assert.equal(operations, 16);
    console.log('permissions', rows.length, 'requests,', grants, 'one-time grants,', operations, 'file operations');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
