// ACP の相手をメモリ上に置き、要求ごとに応答の順序を制御する。
// Drive the real ACP client one request at a time, without a subprocess.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { acp } from '../../scripts/acp.mjs';

const path = resolve('test.model.mjs');

function peer(requests) {
  const stdout = new PassThrough();
  const send = message => stdout.write(JSON.stringify(message) + '\n');
  const stdin = new PassThrough();
  stdin.on('data', data => {
    const request = JSON.parse(data);
    if (request.method) requests.push(request);
  });
  return Object.assign(new EventEmitter(), {
    stdin,
    stdout,
    stderr: new PassThrough(),
    send,
    change(text) {
      const update = { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } };
      send({ method: 'session/update', params: { update } });
      send({ id: 'write', method: 'fs/write_text_file', params: { path, content: text } });
    },
  });
}

async function replay(pair) {
  const requests = [],
    writes = [],
    messages = [];
  let child;
  const client = acp({ cwd: process.cwd(), path, write: s => writes.push(s) }, () => (child = peer(requests)));
  for (const [i, turn] of pair.entries()) {
    const previous = child;
    const controller = new AbortController();
    if (turn.at === 'before') controller.abort();
    let result;
    client
      .ask({ prompt: 'test', signal: controller.signal, onEvent: e => messages.push(e.text) })
      .then(r => (result = r));
    // 同期的に届く応答に対する Promise の処理を待つ。実時間には依存しない。
    // Drain promise continuations after each response, with no wall-clock delay.
    for (const expected of turn.methods) {
      await setImmediate();
      const { id, method } = requests.shift() ?? {};
      assert.equal(method, expected);
      if (method === 'session/cancel') continue;
      if (method === turn.at) {
        if (previous && previous !== child && pair[0].event !== 'close') {
          // 起動し直したあとに、前のプロセスの出力と終了が届く。
          // Output and exit from a failed startup race with the retry.
          previous.change('stale');
          previous.emit('close', 1);
        }
        if (turn.event === 'close') {
          child.emit('close', 1);
          continue;
        }
        if (turn.event === 'error') {
          child.send({ id, error: { message: 'rejected' } });
          continue;
        }
        if (turn.event === 'cancel') {
          controller.abort();
          child.send({ id: 'late', method: 'fs/write_text_file', params: { path, content: 'cancelled' } });
        } else child.change('accepted');
      }
      child.send({
        id,
        result: {
          initialize: { protocolVersion: 1 },
          'session/new': { sessionId: 's' },
          'session/prompt': { stopReason: controller.signal.aborted ? 'cancelled' : 'end_turn' },
        }[method],
      });
    }
    await setImmediate();
    assert.ok(result, 'turn did not settle');
    assert.equal(requests.length, 0, 'unexpected extra request');
    assert.equal(result.ok, turn.outcome === 'ok');
    assert.equal(!!result.stopped, turn.outcome === 'stopped');
    assert.equal(!!result.error, turn.outcome === 'failed');
    if (i && turn.at !== 'before') assert.equal(child === previous, pair[0].reuse);
    const allowed = turn.outcome === 'ok' ? ['accepted'] : [];
    assert.deepEqual(messages.splice(0), allowed);
    assert.deepEqual(writes.splice(0), allowed);
  }
}

export async function verify({ rows }) {
  assert.equal(rows.length, 103);
  for (const pair of rows) {
    try {
      await replay(pair);
    } catch (cause) {
      throw new Error(`ACP ${pair.map(t => t.at + '/' + t.event).join(' -> ')}`, { cause });
    }
  }
  console.log('ACP', rows.length, 'two-turn traces');
}
