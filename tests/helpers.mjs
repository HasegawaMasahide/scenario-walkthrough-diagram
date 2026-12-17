// 試験で共用する部品。外部パッケージは使わない / Shared helpers for the tests. No packages needed
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const cli = (...args) =>
  spawnSync(process.execPath, [join(root, 'scripts', 'walkthrough.mjs'), ...args], { encoding: 'utf8' });

/** 後片付けを、登録したのと逆の順に行う。Windows では、動いているプログラムの作業フォルダを消せない */
const cleanups = new WeakMap();
function later(t, run) {
  if (!cleanups.has(t)) {
    const list = [];
    cleanups.set(t, list);
    t.after(async () => {
      for (const f of list.reverse()) await f();
    });
  }
  cleanups.get(t).push(run);
}

/** 作業フォルダを消す。Windowsでは、中で動いていたプロセスが終わるまで消せない。いつまでも消せなければ、止め残しがある */
export async function clear(dir) {
  for (let left = 100; ; left--)
    try {
      return rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      if (!left) throw e;
      await new Promise(done => setTimeout(done, 100));
    }
}
/** 空白と日本語を含む作業フォルダ。パスの扱いの間違いを見つけるため */
export function workspace(t, example = 'price-cache') {
  const dir = mkdtempSync(join(tmpdir(), '図 test-')),
    model = join(dir, '価格 test.model.mjs');
  copyFileSync(join(root, 'examples', `${example}.model.mjs`), model);
  later(t, () => clear(dir));
  return { dir, model };
}

/** tests/fake-*.mjs を、ふつうのコマンドのように起動できる形にする。Windows では npm と同じ .cmd にする */
export function command(dir, script) {
  const path = join(root, 'tests', script),
    windows = process.platform === 'win32',
    file = join(dir, windows ? 'agent.cmd' : 'agent');
  writeFileSync(
    file,
    windows
      ? `@echo off\r\n"${process.execPath}" "${path}" %*\r\n`
      : `#!/bin/sh\nexec "${process.execPath}" "${path}" "$@"\n`,
  );
  chmodSync(file, 0o755);
  return file;
}

/** ライブエディターを起動し、画面の代わりに通信する */
export async function editor(
  t,
  model,
  args = [],
  { answer = { text: 'OK', errors: false }, cwd = dirname(model) } = {},
) {
  const child = spawn(
    process.execPath,
    [join(root, 'scripts', 'walkthrough.mjs'), 'edit', model, '--no-open', '--lang', 'ja', ...args],
    { cwd },
  );
  let out = '';
  child.stdout.setEncoding('utf8').on('data', d => (out += d));
  child.stderr.setEncoding('utf8').on('data', d => (out += d));
  const closed = new Promise(done => child.on('close', done)),
    abort = new AbortController();
  later(t, async () => {
    abort.abort();
    child.kill();
    await closed;
  });
  const until = async (test, what) => {
    for (let i = 0; i < 300; i++) {
      const v = await test();
      if (v) return v;
      await new Promise(r => setTimeout(r, 50));
    }
    throw new Error(`timeout: ${what}\n${out}`);
  };
  const url = await until(() => /http\S+#k=\S+/.exec(out)?.[0], 'URL'),
    [base, key] = url.split('/#k=');
  const call = async (method, path, data, headers = { 'x-key': key }) => {
    const r = await fetch(`${base}/api/${path}`, { method, headers, body: data && JSON.stringify(data) });
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
  };
  const heard = [];
  (async () => {
    const r = await fetch(`${base}/api/events`, { headers: { 'x-key': key }, signal: abort.signal });
    let rest = '';
    for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
      const lines = (rest + part).split('\n');
      rest = lines.pop();
      for (const line of lines.filter(Boolean)) {
        const m = JSON.parse(line);
        heard.push(m);
        if (m.type === 'check' && answer)
          call('POST', 'checked', { id: m.id, ...(typeof answer === 'function' ? answer(m.src) : answer) });
      }
    }
  })().catch(() => {});
  const hello = await until(() => heard.find(m => m.type === 'hello'), 'hello');
  /** 頼んで、終わるまで待つ */
  const talk = async (text, ai) => {
    const from = heard.length,
      r = await call('POST', 'chat', { text, state: '画面の状態', model: ai });
    if (r.status !== 202) return r;
    await until(() => heard.slice(from).find(m => m.type === 'busy' && !m.busy), text);
    return heard.slice(from).findLast(m => m.type === 'chat' && m.entry.role === 'agent').entry;
  };
  return { base, key, call, hello, heard, until, talk, closed, output: () => out };
}
