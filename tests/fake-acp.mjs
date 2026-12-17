// Agent Client Protocol で話すエージェントをまねる。頼まれた言葉で動きを変え、受け取ったものを acp.log に残す
// Imitates an agent that speaks the Agent Client Protocol
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const put = m => console.log(JSON.stringify({ jsonrpc: '2.0', ...m }));
const log = m => appendFileSync('acp.log', JSON.stringify(m) + '\n');
const waiting = new Map();
let seq = 100;
let model = null;
let cancelled = () => {};
const request = (method, params) =>
  new Promise(done => {
    waiting.set(++seq, done);
    put({ id: seq, method, params: { sessionId: 's1', ...params } });
  });
const update = u => put({ method: 'session/update', params: { sessionId: 's1', update: u } });
const say = text => update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } });
/** 操作の許可を求め、許されたかを返す */
async function permit(kind, path, how = 'locations') {
  const id = `call-${++seq}`;
  const where =
    how === 'diff'
      ? { content: [{ type: 'diff', path, oldText: 'a', newText: 'b' }] }
      : path
        ? { locations: [{ path }] }
        : {};
  update({ sessionUpdate: 'tool_call', toolCallId: id, title: kind, kind, status: 'pending', ...where });
  const options = ['allow_always', 'allow_once', 'reject_once'].map(k => ({ optionId: `id-${k}`, name: k, kind: k }));
  const r = await request('session/request_permission', { toolCall: { toolCallId: id }, options });
  return r.result.outcome.optionId;
}
const swap = async (from, to) => {
  const { result } = await request('fs/read_text_file', { path: model });
  return request('fs/write_text_file', { path: model, content: result.content.replaceAll(from, to) });
};

async function prompt(text) {
  model ??= /Model file: (.+)/.exec(text)[1];
  const asked = text.includes('\n---\n\n') ? text.split('\n---\n\n')[1] : text;
  if (asked.startsWith('変えて')) await swap('120円', '150円');
  if (asked.startsWith('直接')) {
    // 自分でファイルを書くエージェントもある
    if ((await permit('edit', model, 'diff')) === 'id-allow_once')
      writeFileSync(model, readFileSync(model, 'utf8').replaceAll('120円', '160円'));
  }
  if (asked.startsWith('壊して')) await swap("edge: 'ad', back: true", "edge: 'zz', back: true");
  if (asked.includes('チェックで次のエラーが出た')) await swap("edge: 'zz'", "edge: 'ad'");
  if (asked.startsWith('範囲')) {
    const outside = join(model, '..', '..', 'outside.txt');
    const answers = [
      await permit('edit', outside),
      await permit('edit', join(model, '..', 'other.txt'), 'diff'),
      await permit('edit', null),
      await permit('execute', model),
      await permit('delete', model),
      await permit('fetch', null),
      await permit('read', outside),
      await permit('read', null),
      await permit('read', model),
      (await request('fs/write_text_file', { path: outside, content: 'x' })).error?.code,
      (await request('fs/read_text_file', { path: outside })).error?.code,
      (await request('terminal/create', { command: 'ls' })).error?.code,
      (await request('fs/read_text_file', { path: model, line: 2, limit: 1 })).result.content,
    ];
    log({ answers });
  }
  if (asked.startsWith('中断')) {
    // 断られると、そこで自分から中断するエージェントもある
    await permit('edit', join(model, '..', 'other.txt'));
    return 'cancelled';
  }
  if (asked.startsWith('後から')) {
    update({ sessionUpdate: 'tool_call', toolCallId: 'late', title: 'read', kind: 'read', status: 'pending' });
    update({
      sessionUpdate: 'tool_call_update',
      toolCallId: 'late',
      status: 'in_progress',
      locations: [{ path: model }],
    });
  }
  if (asked.startsWith('長い')) {
    say('始めた');
    return new Promise(
      done =>
        (cancelled = async () => {
          await swap('120円', '止めた後');
          done('cancelled');
        }),
    );
  }
  say('終わり');
  say('ました');
  return 'end_turn';
}

createInterface({ input: process.stdin }).on('line', async line => {
  const m = JSON.parse(line);
  if (!m.method) {
    waiting.get(m.id)(m);
    waiting.delete(m.id);
  } else if (m.method === 'initialize') {
    log({ initialize: m.params });
    put({ id: m.id, result: { protocolVersion: 1, agentCapabilities: {}, authMethods: [] } });
  } else if (m.method === 'session/new') {
    log({ new: m.params });
    if (process.argv.includes('--locked'))
      put({ id: m.id, error: { code: -32000, message: 'Authentication required' } });
    else put({ id: m.id, result: { sessionId: 's1' } });
  } else if (m.method === 'session/cancel') cancelled();
  else if (m.method === 'session/prompt') {
    const text = m.params.prompt[0].text;
    log({ prompt: text });
    put({ id: m.id, result: { stopReason: await prompt(text) } });
  }
});
