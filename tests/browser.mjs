// Chrome を DevTools Protocol で直接動かす。外部パッケージは使わない / Drives Chrome over the DevTools Protocol, with no packages
// https://chromedevtools.github.io/devtools-protocol/
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clear } from './helpers.mjs';

const { CHROME, PROGRAMFILES, 'PROGRAMFILES(X86)': X86, LOCALAPPDATA } = process.env;
/** 入っている Chrome か Edge。環境変数 CHROME で指定もできる */
export const chrome = [
  CHROME,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ...[PROGRAMFILES, X86, LOCALAPPDATA].flatMap(d =>
    d ? [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')] : [],
  ),
].find(p => p && existsSync(p));

const sleep = ms => new Promise(done => setTimeout(done, ms));
/** 条件が満たされるまで待つ */
export async function until(test, what = test) {
  for (let i = 0; i < 200; i++) {
    const v = await test();
    if (v) return v;
    await sleep(50);
  }
  throw new Error(`timeout: ${what}`);
}

export async function launch() {
  const dir = mkdtempSync(join(tmpdir(), 'chrome-'));
  const child = spawn(
    chrome,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${dir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--lang=ja',
      // サンドボックスの中の図も、同じ接続で調べられるようにする
      '--disable-features=IsolateSandboxedIframes',
      '--disable-site-isolation-trials',
      ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const closed = new Promise(done => child.on('close', done));
  const url = await new Promise((done, ng) => {
    let err = '';
    child.on('error', ng);
    child.on('close', () => ng(new Error(err)));
    child.stderr.setEncoding('utf8').on('data', d => {
      err += d;
      const m = /listening on (ws:\S+)/.exec(err);
      if (m) done(m[1]);
    });
  });
  const socket = new WebSocket(url);
  await new Promise((done, ng) => Object.assign(socket, { onopen: done, onerror: ng }));
  const waiting = new Map();
  const pages = new Map();
  let seq = 0;
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, ng) => {
      waiting.set(++seq, { ok, ng, method });
      socket.send(JSON.stringify({ id: seq, method, params, sessionId }));
    });
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (!m.id) return pages.get(m.sessionId)?.(m.method, m.params);
    const { ok, ng, method } = waiting.get(m.id);
    waiting.delete(m.id);
    m.error ? ng(new Error(`${method}: ${m.error.message}`)) : ok(m.result);
  };

  /** ページを開く。終わったら、画面で起きたエラーがなかったかを errors で確かめる */
  async function open(address, { width = 1300, height = 860 } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    const worlds = new Map();
    const errors = [];
    pages.set(sessionId, (method, p) => {
      if (method === 'Runtime.executionContextCreated' && p.context.auxData?.isDefault)
        worlds.set(p.context.auxData.frameId, p.context.id);
      if (method === 'Runtime.exceptionThrown')
        errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text);
    });
    await Promise.all([call('Page.enable'), call('Runtime.enable')]);
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await call('Page.navigate', { url: address });

    const evaluate = async (contextId, f, args) => {
      const expression = `(${f})(...${JSON.stringify(args)})`;
      const r = await call('Runtime.evaluate', { expression, contextId, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    /** ページの中で関数を動かす */
    const run = (f, ...args) => evaluate(undefined, f, args);
    const context = async () => {
      const { result } = await call('Runtime.evaluate', {
        expression: "document.querySelector('.stage iframe:not(.loading)')",
      });
      if (!result.objectId) return null;
      const { node } = await call('DOM.describeNode', { objectId: result.objectId });
      return worlds.get(node.frameId);
    };
    /** 図の中で関数を動かす。図が描き直されて消えたら、関数はまだ動いていないので、新しい図でやり直す */
    const inside = async (f, ...args) => {
      for (;;)
        try {
          return await evaluate(await until(context, '図'), f, args);
        } catch (e) {
          if (!/Cannot find context|Execution context was destroyed|Could not find node/.test(e.message)) throw e;
        }
    };
    const spot = (selector, text) => {
      const e = [...document.querySelectorAll(selector)].find(x => text == null || x.textContent.includes(text));
      if (!e) return null;
      e.scrollIntoView({ block: 'nearest' });
      const r = e.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    };
    /** 部品の中心の位置。図の中なら、図の位置を足す */
    const place = {
      page: (selector, text) => until(() => run(spot, selector, text), `${selector} ${text ?? ''}`),
      figure: async (selector, text) => {
        const p = await until(() => inside(spot, selector, text), `図の ${selector} ${text ?? ''}`);
        const f = await run(() => {
          const r = document.querySelector('.stage iframe:not(.loading)').getBoundingClientRect();
          return { x: r.x, y: r.y };
        });
        return { x: p.x + f.x, y: p.y + f.y };
      },
    };
    const mouse = (type, { x, y }, clickCount = 1) =>
      call('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: 'left',
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount,
      });
    const click = async (at, times = 1) => {
      for (let n = 1; n <= times; n++) {
        await mouse('mousePressed', at, n);
        await mouse('mouseReleased', at, n);
      }
    };
    const drag = async (from, dx, dy) => {
      await mouse('mousePressed', from);
      for (const k of [0.3, 0.7, 1]) await mouse('mouseMoved', { x: from.x + dx * k, y: from.y + dy * k });
      await mouse('mouseReleased', { x: from.x + dx, y: from.y + dy });
    };
    const CODES = { Enter: 13, Escape: 27, ArrowRight: 39, ArrowDown: 40 };
    const key = async name => {
      const p = { key: name, code: name, windowsVirtualKeyCode: CODES[name] ?? name.toUpperCase().charCodeAt(0) };
      await call('Input.dispatchKeyEvent', { type: 'keyDown', ...p, ...(name.length === 1 ? { text: name } : {}) });
      await call('Input.dispatchKeyEvent', { type: 'keyUp', ...p });
    };
    return {
      run,
      inside,
      place,
      click,
      drag,
      key,
      errors,
      type: text => call('Input.insertText', { text }),
      close: () => send('Target.closeTarget', { targetId }),
    };
  }
  return {
    open,
    async close() {
      socket.close();
      child.kill();
      await closed;
      await clear(dir);
    },
  };
}
