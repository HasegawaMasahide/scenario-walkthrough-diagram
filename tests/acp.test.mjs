// Agent Client Protocol で話すエージェントとのやりとり / Talking to an agent over the Agent Client Protocol
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { acp as connect } from '../scripts/acp.mjs';
import { AGENTS } from '../scripts/agent.mjs';
import { command, editor, workspace } from './helpers.mjs';

const read = path => readFileSync(path, 'utf8');
const log = dir =>
  read(join(dir, 'acp.log'))
    .trim()
    .split('\n')
    .map(l => JSON.parse(l));
const acp = (dir, ...args) => ['--agent', ['fake', ...args].join(' '), '--command', command(dir, 'fake-acp.mjs')];

test('サーバーを通した書き換えも、自分で書いた変更も受け取る', async t => {
  const { dir, model } = workspace(t),
    before = read(model);
  const e = await editor(t, model, acp(dir));
  assert.equal(e.hello.agent, 'fake');
  const a = await e.talk('変えて');
  assert.deepEqual([a.state, a.text], ['done', '終わりました']);
  assert.ok(read(model).includes('150円'));
  assert.equal((await e.call('POST', 'undo', { id: a.id })).status, 200);
  assert.equal(read(model), before);
  const b = await e.talk('直接');
  assert.ok(read(model).includes('160円'));
  assert.ok(b.changed);
  assert.equal(b.denied, undefined);
});

test('AIモデルは選べない', async t => {
  const { dir, model } = workspace(t);
  const e = await editor(t, model, [...acp(dir), '--model', 'haiku']);
  assert.deepEqual([e.hello.models, e.hello.model], [[], null]);
  assert.match(e.output(), /--model は fake では使えない/);
  assert.equal((await e.call('POST', 'chat', { text: 'x', model: 'haiku' })).status, 400);
  assert.equal((await e.talk('1回目')).model, undefined);
});

test('1つの会話を続け、役割は最初の1回だけ渡す', async t => {
  const { dir, model } = workspace(t),
    e = await editor(t, model, acp(dir));
  await e.talk('1回目');
  await e.talk('2回目');
  const all = log(dir),
    prompts = all.filter(m => m.prompt).map(m => m.prompt);
  assert.equal(all.filter(m => m.new).length, 1);
  assert.equal(all.find(m => m.new).new.cwd, realpathSync(dirname(model)));
  assert.deepEqual(all.find(m => m.initialize).initialize.clientCapabilities, {
    fs: { readTextFile: true, writeTextFile: true },
    terminal: false,
  });
  assert.ok(
    prompts[0].includes('ライブエディターの会話欄') &&
      prompts[0].includes('1回目') &&
      prompts[0].includes('画面の状態'),
  );
  assert.ok(prompts[1].startsWith('2回目'));
});

test('モデルの書き換えと、決めた場所の読み取りだけを許す', async t => {
  const { dir, model } = workspace(t),
    before = read(model),
    e = await editor(t, model, acp(dir));
  const reply = await e.talk('範囲');
  const no = 'id-reject_once',
    yes = 'id-allow_once';
  assert.deepEqual(log(dir).find(m => m.answers).answers, [
    no,
    no,
    no,
    no,
    no,
    no,
    no,
    no,
    yes,
    -32000,
    -32000,
    -32601,
    before.split('\n')[1],
  ]);
  assert.equal(read(model), before);
  assert.equal(reply.denied.length, 10);
});

test('エラーが残ったら、結果を伝えて直してもらう', async t => {
  const { dir, model } = workspace(t),
    before = read(model);
  const answer = src =>
    src.includes("'zz'") ? { text: '図にないエッジ zz', errors: true } : { text: 'エラーはない', errors: false };
  const e = await editor(t, model, acp(dir), { answer });
  const reply = await e.talk('壊して');
  assert.equal(reply.state, 'done');
  assert.equal(read(model), before);
  assert.match(
    log(dir)
      .filter(m => m.prompt)
      .at(-1).prompt,
    /図にないエッジ zz/,
  );
});

test('止めても、同じ会話を続けられる', async t => {
  const { dir, model } = workspace(t),
    e = await editor(t, model, acp(dir));
  const long = e.talk('長い');
  await e.until(() => e.heard.some(m => m.type === 'delta'), '始まり');
  await e.call('POST', 'stop');
  assert.equal((await long).state, 'stopped');
  assert.ok(!read(model).includes('止めた後'));
  assert.equal((await e.talk('続き')).state, 'done');
  assert.equal(log(dir).filter(m => m.new).length, 1);
});

test('ログインが要るときは、その理由を伝える', async t => {
  const { dir, model } = workspace(t),
    e = await editor(t, model, acp(dir, '--locked'));
  const reply = await e.talk('こんにちは');
  assert.deepEqual([reply.state, reply.error], ['failed', 'Authentication required']);
});

// 終了の知らせや返事が届く順番を、実際のプロセスの速さに頼らず決める
function processStub(onRequest) {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: 0,
  });
  child.stdin.on('data', data => {
    const { id, method } = JSON.parse(data);
    const result = {
      initialize: { protocolVersion: 1 },
      'session/new': { sessionId: 's1' },
      'session/prompt': { stopReason: 'end_turn' },
    }[method];
    child.stdout.write(JSON.stringify({ id, ...(onRequest(method) ?? { result }) }) + '\n');
  });
  return child;
}

test('ログイン後に頼み直したとき、前のプロセスの出力と終了を新しい会話に混ぜない', async () => {
  const old = processStub(method => {
    if (method === 'session/new') return { error: { message: 'Authentication required' } };
  });
  const next = processStub(method => {
    if (method !== 'session/prompt') return;
    const update = { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '前の会話' } };
    old.stdout.write(JSON.stringify({ method: 'session/update', params: { update } }) + '\n');
    old.emit('close', 0);
  });
  const children = [old, next],
    agent = connect({ cwd: process.cwd(), path: 'example.model.mjs' }, () => children.shift()),
    events = [];
  const ask = () =>
    agent.ask({ prompt: 'こんにちは', signal: new AbortController().signal, onEvent: e => events.push(e) });
  assert.equal((await ask()).error, 'Authentication required');
  assert.equal((await ask()).ok, true);
  assert.deepEqual(events, []);
});

test('会話を始めている間に止めたら、返事が届いても依頼を送らない', async () => {
  for (const expected of [['initialize'], ['initialize', 'session/new']]) {
    const controller = new AbortController(),
      methods = [];
    const child = processStub(method => {
      methods.push(method);
      if (method === expected.at(-1)) controller.abort();
    });
    const agent = connect({ cwd: process.cwd(), path: 'example.model.mjs' }, () => child);
    assert.ok((await agent.ask({ prompt: '取り消す', signal: controller.signal })).stopped);
    assert.deepEqual(methods, expected);
  }
});

test('会話を始めた直後にエージェントが終了しても、次の依頼で起動し直す', async () => {
  const old = processStub(method => {
    if (method === 'session/new') queueMicrotask(() => old.emit('close', 1));
  });
  const children = [old, processStub(() => {})],
    agent = connect({ cwd: process.cwd(), path: 'example.model.mjs' }, () => children.shift());
  const ask = () => agent.ask({ prompt: '続き', signal: new AbortController().signal });
  assert.equal((await ask()).ok, false);
  assert.equal((await ask()).ok, true);
});

test('断られて自分から中断したのと、利用者が止めたのを分ける', async t => {
  const { dir, model } = workspace(t);
  const e = await editor(t, model, acp(dir));
  const reply = await e.talk('中断');
  assert.equal(reply.state, 'done');
  assert.deepEqual(reply.denied, [{ name: 'Edit', target: 'other.txt' }]);
});

test('対象のファイルが後から届いても、道具は1つとして見せる', async t => {
  const { dir, model } = workspace(t);
  const e = await editor(t, model, acp(dir));
  const reply = await e.talk('後から');
  assert.deepEqual(
    reply.tools.map(x => [x.name, x.target]),
    [['Read', basename(model)]],
  );
});

test('名前で選べるエージェントに、読んでよい場所だけを渡す', () => {
  const dirs = ['/work', '/model', '/skill'];
  const made = Object.fromEntries(
    Object.entries(AGENTS)
      .filter(([, a]) => !a.connect)
      .map(([name, a]) => [name, { args: a.args?.(dirs) ?? [], env: a.env?.(dirs) ?? {} }]),
  );
  for (const { args, env } of Object.values(made))
    for (const v of [...args, ...Object.values(env)]) assert.equal(typeof v, 'string');
  assert.deepEqual(made.gemini.args.slice(1), [
    '--approval-mode',
    'default',
    '--include-directories',
    '/model',
    '--include-directories',
    '/skill',
  ]);
  assert.ok(made.copilot.args.includes('--deny-tool=shell'));
  assert.equal(made.codex.env.INITIAL_AGENT_MODE, 'read-only');
  const rules = JSON.parse(made.opencode.env.OPENCODE_PERMISSION);
  assert.deepEqual(
    [rules['*'], rules.bash, rules.edit, rules.external_directory['*']],
    ['deny', 'deny', 'ask', 'deny'],
  );
});
