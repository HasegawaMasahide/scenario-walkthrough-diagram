// ローカルのライブエディターのサーバー / The server of the local live editor
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';
import { command, editor, root, workspace } from './helpers.mjs';

const read = path => readFileSync(path, 'utf8'),
  log = dir =>
    read(join(dir, 'agent.log'))
      .trim()
      .split('\n')
      .map(l => JSON.parse(l));

const NONE = ['--agent', 'no-such-command'];
const claude = dir => ['--agent', 'claude', '--command', command(dir, 'fake-claude.mjs')];

test('鍵を知らない相手と、名前を偽った相手を断る', async t => {
  const { model } = workspace(t),
    before = read(model),
    e = await editor(t, model, NONE),
    port = new URL(e.base).port;
  for (const headers of [{}, { 'x-key': 'a'.repeat(e.key.length) }, { 'x-key': '' }]) {
    assert.equal((await e.call('PUT', 'model', { src: 'x', force: true }, headers)).status, 403);
    assert.equal((await e.call('POST', 'hook', {}, headers)).status, 403);
  }
  assert.equal((await e.call('POST', 'hook', {})).status, 403, '画面の鍵では、フックを呼べない');
  const status = await new Promise(done =>
    request({ host: '127.0.0.1', port, path: '/', headers: { host: `evil.example:${port}` } }, r => {
      r.resume();
      done(r.statusCode);
    }).end(),
  );
  assert.equal(status, 403);
  assert.equal((await fetch(`${e.base}/..%2fSKILL.md`)).status, 404);
  assert.match((await fetch(e.base)).headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(read(model), before);
});

test('画面での変更を保存し、外での変更を知らせ、ぶつかったら断る', async t => {
  const { model } = workspace(t),
    e = await editor(t, model, NONE);
  const mine = e.hello.src.replace('Redis', 'キャッシュ'),
    saved = await e.call('PUT', 'model', { src: mine, base: e.hello.hash, page: e.hello.page });
  assert.equal(saved.status, 200);
  assert.equal(read(model), mine);
  const outside = mine.replace('ブラウザ', '画面');
  writeFileSync(model, outside);
  const news = await e.until(() => e.heard.find(m => m.type === 'model' && m.src === outside), '外での変更');
  assert.equal((await e.call('PUT', 'model', { src: 'x', base: saved.hash })).status, 409);
  assert.equal(read(model), outside);
  assert.equal((await e.call('PUT', 'model', { src: mine, base: news.hash })).status, 200);
});

test('ほかの画面の保存だけを、開いている画面に知らせる', async t => {
  const { model } = workspace(t),
    e = await editor(t, model, NONE);
  const own = await e.call('PUT', 'model', { src: 'こちら', base: e.hello.hash, page: e.hello.page });
  assert.equal(own.status, 200);
  const other = await e.call('PUT', 'model', { src: '別の画面', base: own.hash });
  assert.equal(other.status, 200);
  writeFileSync(model, '外のエディター');
  await e.until(() => e.heard.some(m => m.src === '外のエディター'), '外のエディター');
  assert.deepEqual(
    e.heard.filter(m => m.type === 'model').map(m => m.src),
    ['別の画面', '外のエディター'],
  );
});

test('改行の種類と、先頭の印を保つ', async t => {
  const { model } = workspace(t);
  writeFileSync(model, '\uFEFF' + read(model).replaceAll('\n', '\r\n'));
  const e = await editor(t, model, NONE);
  assert.ok(!e.hello.src.includes('\r') && !e.hello.src.startsWith('\uFEFF'));
  await e.call('PUT', 'model', { src: '// 1\n' + e.hello.src, base: e.hello.hash });
  assert.ok(read(model).startsWith('\uFEFF// 1\r\n'));
  assert.equal(read(model).match(/\n/g).length, read(model).match(/\r\n/g).length);
});

test('ファイルがなければ、ひな形から始める', async t => {
  const { dir } = workspace(t),
    path = join(dir, 'sub', 'new.model.mjs');
  const e = await editor(t, path, NONE, { cwd: dir });
  assert.equal(read(path), e.hello.src);
  assert.match(e.hello.src, /^export default \{/m);
});

test('エージェントがなければ、会話だけを使えなくする', async t => {
  const { model } = workspace(t),
    e = await editor(t, model, NONE);
  assert.equal(e.hello.agent, null);
  assert.deepEqual(e.hello.models, []);
  assert.equal((await e.call('POST', 'chat', { text: 'x' })).status, 503);
});

test('頼むとファイルが変わり、確かめた結果が届き、取り消せる', async t => {
  const { dir, model } = workspace(t),
    before = read(model),
    e = await editor(t, model, claude(dir), { answer: { text: 'エラーはない' } });
  const reply = await e.talk('変えて');
  assert.equal(reply.state, 'done');
  assert.match(reply.text, /\[check\] エラーはない[\s\S]*終わりました/);
  assert.ok(reply.changed[0] > 1 && read(model).includes('150円'));
  assert.equal((await e.call('POST', 'undo', { id: reply.id })).status, 200);
  assert.equal(read(model), before);
  assert.equal((await e.call('POST', 'undo', { id: reply.id })).status, 404, '2度は取り消せない');
});

test('その後に変わっていたら、確かめてから取り消す', async t => {
  const { dir, model } = workspace(t),
    before = read(model),
    e = await editor(t, model, claude(dir));
  const reply = await e.talk('変えて');
  writeFileSync(model, read(model) + '// 後から\n');
  assert.equal((await e.call('POST', 'undo', { id: reply.id })).status, 409);
  assert.ok(read(model).includes('後から'));
  assert.equal((await e.call('POST', 'undo', { id: reply.id, force: true })).status, 200);
  assert.equal(read(model), before);
});

test('エージェントが書いたコードを、サーバーの側で実行しない', async t => {
  const { dir, model } = workspace(t),
    e = await editor(t, model, claude(dir));
  await e.talk('実行');
  assert.ok(read(model).includes('writeFileSync'));
  await e.call('POST', 'html', { html: '<!doctype html>' });
  assert.equal(read(join(dir, '価格 test.html')), '<!doctype html>');
  assert.ok(!existsSync(join(dir, 'ran.txt')));
});

test('Claude Code に渡す権限は、モデルの書き換えだけにする', async t => {
  const { dir, model } = workspace(t),
    e = await editor(t, model, claude(dir));
  await e.talk('こんにちは');
  const [{ args, prompt, role }] = log(dir),
    get = n => args[args.indexOf(n) + 1];
  assert.equal(get('--permission-mode'), 'dontAsk');
  assert.equal(get('--tools'), 'Read,Grep,Glob,Edit,Write');
  assert.match(get('--allowedTools'), /^Edit\(\/\/.*価格 test\.model\.mjs\)$/);
  assert.ok(!/[\\]|[A-Z]:/.test(get('--allowedTools')), 'Windows のパスも //c/… の形にする');
  assert.ok(args.includes('--strict-mcp-config'));
  assert.ok(prompt.includes(model) && prompt.includes('画面の状態') && role.includes(model));
});

test('元の会話を分けて引き継ぎ、なければ新しく始める', async t => {
  const { dir, model } = workspace(t),
    fake = claude(dir),
    e = await editor(t, model, [...fake, '--session', 'parent']);
  await e.talk('1回目');
  await e.talk('2回目');
  const [a, b] = log(dir).map(x => x.args.slice(x.args.indexOf('--resume')));
  assert.deepEqual(a, ['--resume', 'parent', '--fork-session']);
  assert.deepEqual(b, ['--resume', 'forked']);
  assert.equal(e.hello.resumed, true);
  const f = await editor(t, model, [...fake, '--session', 'gone']);
  const lost = await f.talk('3回目');
  assert.deepEqual([lost.state, lost.fresh], ['done', true], '引き継げなかったことを、返事に付ける');
  assert.equal(f.heard.findLast(m => m.type === 'busy').resumed, false);
  assert.equal((await f.talk('4回目')).fresh, undefined);
});

test('選んだAIモデルを渡し、同じ会話を続ける', async t => {
  const { dir, model } = workspace(t);
  const e = await editor(t, model, claude(dir));
  assert.deepEqual([e.hello.models, e.hello.model], [['fable', 'opus', 'sonnet', 'haiku'], null]);
  const asked = () => {
    const { args } = log(dir).at(-1);
    const get = n => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
    return [get('--model'), get('--resume')];
  };
  assert.equal((await e.talk('1回目')).model, 'claude-usual');
  assert.deepEqual(asked(), [null, null], '既定では渡さない');
  assert.equal((await e.talk('2回目', 'haiku')).model, 'claude-haiku');
  assert.deepEqual(asked(), ['haiku', 'fresh']);
  assert.equal((await e.talk('3回目')).model, 'claude-usual', '省くだけでは、前のモデルのままになる');
  assert.equal((await e.talk('4回目')).model, 'claude-usual');
  assert.deepEqual(asked(), [null, 'fresh']);
  for (const name of ['nope', '--settings', 1, ''])
    assert.equal((await e.call('POST', 'chat', { text: 'x', model: name })).status, 400, String(name));
});

test('最初からAIモデルを指定しても、利用者の既定に戻せる', async t => {
  const { dir, model } = workspace(t);
  const e = await editor(t, model, [...claude(dir), '--model', 'sonnet']);
  assert.equal(e.hello.model, 'sonnet');
  assert.equal((await e.talk('1回目', 'sonnet')).model, 'claude-sonnet');
  assert.equal((await e.talk('2回目')).model, 'claude-usual');
});

test('止める、失敗、断った操作を、それぞれ伝える', async t => {
  const { dir, model } = workspace(t),
    e = await editor(t, model, claude(dir));
  const long = e.talk('長い');
  await e.until(() => e.heard.some(m => m.type === 'busy' && m.busy), '開始');
  assert.equal((await e.call('POST', 'chat', { text: 'x' })).status, 409, '同時には頼めない');
  const saved = await e.call('PUT', 'model', { src: '別の画面', base: e.hello.hash });
  await new Promise(r => setTimeout(r, 400));
  await e.call('POST', 'stop');
  assert.equal((await long).state, 'stopped');
  assert.deepEqual([saved.status, saved.busy], [409, true], '別の画面からの保存を会話の変更に混ぜない');
  const failed = await e.talk('失敗');
  assert.deepEqual([failed.state, failed.error], ['failed', 'Not logged in']);
  assert.deepEqual((await e.talk('拒否')).denied, [{ name: 'Write', target: 'other.txt' }]);
});

test('1往復ごとのやりとりと、終わるときの差分を、標準出力に書く', async t => {
  const { dir, model } = workspace(t);
  const e = await editor(t, model, claude(dir));
  const reply = await e.talk('変えて');
  const first = e.output().split('--- 会話 1 ---')[1];
  assert.match(first, /\[頼んだこと\]\n変えて\n\[返事\]\n[\s\S]*終わりました\n\[モデルの変更\] \d+〜\d+行目\n@@ /);
  assert.match(first, /^-.*120円/m);
  assert.match(first, /^\+.*150円/m);
  await e.talk('失敗');
  assert.match(e.output().split('--- 会話 2 ---')[1], /\[頼んだこと\]\n失敗\n\[失敗\]\nNot logged in\n/);
  await e.call('POST', 'undo', { id: reply.id });
  assert.match(e.output(), /--- 会話 1 の変更を取り消した ---/);

  // 会話を使わずに直した分も、終わるときの差分に入る
  const before = read(model);
  const src = before.replace("label: 'Redis'", "label: 'キャッシュ'");
  await e.call('PUT', 'model', { src, force: true });
  assert.equal((await e.call('POST', 'quit')).status, 200);
  assert.equal(await e.closed, 0);
  assert.ok(e.heard.some(m => m.type === 'bye'));
  const last = e.output().split('--- 終わり ---')[1];
  assert.match(last, /^-.*label: 'Redis'/m);
  assert.match(last, /^\+.*label: 'キャッシュ'/m);
  assert.doesNotMatch(last, /150円/);
  assert.equal(read(model), src);
});

test('返事に制御文字があっても、端末には届かない', async t => {
  const { dir, model } = workspace(t);
  const e = await editor(t, model, claude(dir));
  await e.talk('色\x1b[2J');
  assert.match(e.output(), /赤\[31m字/);
  assert.doesNotMatch(e.output(), /[\x00-\x08\x0b-\x1f\x7f]/);
});

test('何も変えずに終わったら、そう書く。作業中は終われない', async t => {
  const { dir, model } = workspace(t);
  const e = await editor(t, model, claude(dir));
  const long = e.talk('長い');
  await e.until(() => e.heard.some(m => m.type === 'busy' && m.busy), '開始');
  assert.equal((await e.call('POST', 'quit')).status, 409);
  await new Promise(r => setTimeout(r, 400));
  await e.call('POST', 'stop');
  await long;
  await e.call('POST', 'quit');
  await e.closed;
  assert.match(e.output(), /\[返事（途中で止めた）\]/);
  assert.match(e.output(), /--- 終わり ---\n開いたときから、モデルは変わっていない: .*価格 test\.model\.mjs\n$/);
});

test('画面のチェックを待っている間にも、会話を止められる', async t => {
  const { dir, model } = workspace(t),
    args = ['--agent', 'fake', '--command', command(dir, 'fake-acp.mjs')],
    e = await editor(t, model, args, { answer: null });
  const pending = e.talk('変えて');
  const check = await e.until(() => e.heard.find(m => m.type === 'check'), 'チェック');
  await e.call('POST', 'stop');
  const reply = await pending;
  await e.call('POST', 'checked', { id: check.id, text: 'OK', errors: false });
  assert.equal(reply.state, 'stopped');
  assert.ok(reply.changed);
  assert.equal((await e.talk('続き')).state, 'done');
});

test('サーバーのプログラムは、モデルを読み込まない', () => {
  for (const f of ['edit.mjs', 'agent.mjs', 'claude.mjs', 'acp.mjs', 'launch.mjs', 'scope.mjs', 'document.mjs'])
    assert.doesNotMatch(read(join(root, 'scripts', f)), /\bimport\(|walkthrough\.mjs/, f);
});
