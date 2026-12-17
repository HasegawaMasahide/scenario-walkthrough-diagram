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

test('鍵を知らない相手と、名前を偽った相手を断る', async t => {
  const { model } = workspace(t),
    before = read(model),
    e = await editor(t, model, ['--claude', 'no-such-command']),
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
    e = await editor(t, model, ['--claude', 'no-such-command']);
  const mine = e.hello.src.replace('Redis', 'キャッシュ'),
    saved = await e.call('PUT', 'model', { src: mine, base: e.hello.hash });
  assert.equal(saved.status, 200);
  assert.equal(read(model), mine);
  writeFileSync(model, mine.replace('ブラウザ', '画面'));
  const news = await e.until(() => e.heard.find(m => m.type === 'model' && m.src.includes('画面')), '外での変更');
  assert.equal((await e.call('PUT', 'model', { src: 'x', base: saved.hash })).status, 409);
  assert.ok(read(model).includes('画面'));
  assert.equal((await e.call('PUT', 'model', { src: mine, base: news.hash })).status, 200);
});

test('改行の種類と、先頭の印を保つ', async t => {
  const { model } = workspace(t);
  writeFileSync(model, '\uFEFF' + read(model).replaceAll('\n', '\r\n'));
  const e = await editor(t, model, ['--claude', 'no-such-command']);
  assert.ok(!e.hello.src.includes('\r') && !e.hello.src.startsWith('\uFEFF'));
  await e.call('PUT', 'model', { src: '// 1\n' + e.hello.src, base: e.hello.hash });
  assert.ok(read(model).startsWith('\uFEFF// 1\r\n'));
  assert.equal(read(model).match(/\n/g).length, read(model).match(/\r\n/g).length);
});

test('ファイルがなければ、ひな形から始める', async t => {
  const { dir } = workspace(t),
    path = join(dir, 'sub', 'new.model.mjs');
  const e = await editor(t, path, ['--claude', 'no-such-command'], { cwd: dir });
  assert.equal(read(path), e.hello.src);
  assert.match(e.hello.src, /^export default \{/m);
});

test('claude がなければ、会話だけを使えなくする', async t => {
  const { model } = workspace(t),
    e = await editor(t, model, ['--claude', 'no-such-command']);
  assert.equal(e.hello.agent, null);
  assert.equal((await e.call('POST', 'chat', { text: 'x' })).status, 503);
});

test('頼むとファイルが変わり、確かめた結果が届き、取り消せる', async t => {
  const { dir, model } = workspace(t),
    before = read(model),
    e = await editor(t, model, ['--claude', command(dir, 'fake-claude.mjs')], { answer: 'エラーはない' });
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
    e = await editor(t, model, ['--claude', command(dir, 'fake-claude.mjs')]);
  const reply = await e.talk('変えて');
  writeFileSync(model, read(model) + '// 後から\n');
  assert.equal((await e.call('POST', 'undo', { id: reply.id })).status, 409);
  assert.ok(read(model).includes('後から'));
  assert.equal((await e.call('POST', 'undo', { id: reply.id, force: true })).status, 200);
  assert.equal(read(model), before);
});

test('エージェントが書いたコードを、サーバーの側で実行しない', async t => {
  const { dir, model } = workspace(t),
    e = await editor(t, model, ['--claude', command(dir, 'fake-claude.mjs')]);
  await e.talk('実行');
  assert.ok(read(model).includes('writeFileSync'));
  await e.call('POST', 'html', { html: '<!doctype html>' });
  assert.equal(read(join(dir, '価格 test.html')), '<!doctype html>');
  assert.ok(!existsSync(join(dir, 'ran.txt')));
});

test('Claude Code に渡す権限は、モデルの書き換えだけにする', async t => {
  const { dir, model } = workspace(t),
    e = await editor(t, model, ['--claude', command(dir, 'fake-claude.mjs')]);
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
    claude = command(dir, 'fake-claude.mjs'),
    e = await editor(t, model, ['--claude', claude, '--session', 'parent']);
  await e.talk('1回目');
  await e.talk('2回目');
  const [a, b] = log(dir).map(x => x.args.slice(x.args.indexOf('--resume')));
  assert.deepEqual(a, ['--resume', 'parent', '--fork-session']);
  assert.deepEqual(b, ['--resume', 'forked']);
  const f = await editor(t, model, ['--claude', claude, '--session', 'gone']);
  assert.equal((await f.talk('3回目')).state, 'done');
});

test('止める、失敗、断った操作を、それぞれ伝える', async t => {
  const { dir, model } = workspace(t),
    e = await editor(t, model, ['--claude', command(dir, 'fake-claude.mjs')]);
  const long = e.talk('長い');
  await e.until(() => e.heard.some(m => m.type === 'busy' && m.busy), '開始');
  assert.equal((await e.call('POST', 'chat', { text: 'x' })).status, 409, '同時には頼めない');
  await new Promise(r => setTimeout(r, 400));
  await e.call('POST', 'stop');
  assert.equal((await long).state, 'stopped');
  const failed = await e.talk('失敗');
  assert.deepEqual([failed.state, failed.error], ['failed', 'Not logged in']);
  assert.deepEqual((await e.talk('拒否')).denied, [{ name: 'Write', target: 'other.txt' }]);
});

test('サーバーのプログラムは、モデルを読み込まない', () => {
  for (const f of ['edit.mjs', 'agent.mjs'])
    assert.doesNotMatch(read(join(root, 'scripts', f)), /\bimport\(|walkthrough\.mjs/, f);
});
