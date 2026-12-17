// モデルのファイルを、ブラウザで開いて直すためのローカルサーバー / A local server for editing a model file in the browser
import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, dirname, join } from 'node:path';
import { choose } from './agent.mjs';
import { changedLines, diff, openDocument } from './document.mjs';
import { kit, read } from './kit.mjs';

const LIMIT = 4e6;
const visible = s => s.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
const SAY = {
  ja: {
    made: f => `${f} がなかったので、小さなひな形から作った`,
    open: u => `ライブエディターを開いた: ${u}`,
    file: f => `モデル: ${f}`,
    chat: a => `会話: ${a}`,
    fork: 'これまでの会話を引き継ぐ（元の会話は変わらない）',
    noFork: a => `--session は ${a} では使えないので、新しい会話で始める`,
    noModel: a => `--model は ${a} では使えない。エージェント自身の設定を使う`,
    noChat: c => `会話: 使えない（${c} が見つからない）。編集とチェックはできる`,
    fix: 'チェックで次のエラーが出た。モデルを直す。',
    end: m => `終わるときは、画面の「終わる」か Ctrl+C。画面を閉じて${m}分たつと、自動で終わる`,
    idle: '画面が開かれていないので終わる',
    turn: n => `--- 会話 ${n} ---`,
    asked: '[頼んだこと]',
    answered: { done: '[返事]', stopped: '[返事（途中で止めた）]', failed: '[失敗]' },
    changed: ([a, b]) => `[モデルの変更] ${a === b ? a : `${a}〜${b}`}行目`,
    undid: n => `--- 会話 ${n} の変更を取り消した ---`,
    over: '--- 終わり ---',
    total: f => `[開いたときからの変更] ${f}`,
    same: f => `開いたときから、モデルは変わっていない: ${f}`,
    unseen: 'チェックできなかった。画面が閉じているか、応答がない',
  },
  en: {
    made: f => `${f} did not exist, so it was created from a small starter`,
    open: u => `Live editor: ${u}`,
    file: f => `Model: ${f}`,
    chat: a => `Chat: ${a}`,
    fork: 'The chat continues from the given session. The original session does not change',
    noFork: a => `--session does not work with ${a}, so the chat starts fresh`,
    noModel: a => `--model does not work with ${a}. It uses its own settings`,
    noChat: c => `Chat: not available. None of these was found: ${c}. Editing and checking still work`,
    fix: 'The check found these errors. Fix the model.',
    end: m => `Press Finish on the page or Ctrl+C to stop. It stops by itself ${m} minutes after the page is closed`,
    idle: 'Stopping because no page is open',
    turn: n => `--- Chat ${n} ---`,
    asked: '[Request]',
    answered: { done: '[Reply]', stopped: '[Reply (stopped)]', failed: '[Failed]' },
    changed: ([a, b]) => `[Change to the model] ${a === b ? `line ${a}` : `lines ${a}-${b}`}`,
    undid: n => `--- The change of chat ${n} was undone ---`,
    over: '--- Finished ---',
    total: f => `[All changes since it was opened] ${f}`,
    same: f => `The model has not changed since it was opened: ${f}`,
    unseen: 'Could not check. The page is closed or did not answer',
  },
};

export async function edit({
  path,
  port = 0,
  browser = true,
  lang = 'ja',
  session = null,
  agent: wanted = null,
  command = null,
  model = null,
  idle = 30,
}) {
  const say = SAY[lang],
    // 返事やファイルの中の制御文字で、端末の表示を書き換えさせない
    log = s => console.log(visible(s));
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, read('examples', lang === 'en' ? 'stock.en.model.mjs' : 'stock.model.mjs'));
    log(say.made(basename(path)));
  }

  const doc = openDocument(path, d => tell({ type: 'model', src: d.src, hash: d.hash }));

  const opened = doc.src;

  // ---- 開いている画面への知らせ
  const pages = new Map(),
    tell = (m, except) => {
      const line = JSON.stringify(m) + '\n';
      for (const [p, id] of pages) if (id !== except) p.write(line);
    };
  const chat = [];
  let busy = null,
    seq = 0;
  const kind = choose(wanted, command);
  // Claude Code 以外には、会話を分けて引き継ぐ共通の方法がない
  const inherit = kind.name === 'claude' ? session : null;
  const agent =
    kind.file &&
    kind.connect({
      ...kind,
      path,
      cwd: process.cwd(),
      session: inherit,
      hook: () => ({ url: `http://127.0.0.1:${server.address().port}/api/hook`, headers: { 'x-key': hookKey } }),
      write: src => {
        doc.save(src);
        tell({ type: 'model', src: doc.src, hash: doc.hash });
      },
    });
  let picked = agent?.models ? model : null; // 画面で選んでいるモデル。null は既定
  const show = e => tell({ type: 'chat', entry: view(e) }),
    view = ({ before, after, ...e }) => e;

  // サーバーはモデルを実行しない。開いている画面に頼み、ブラウザのサンドボックスの中で確かめてもらう
  const waiting = new Map();
  const verify = (signal = busy?.signal) =>
    new Promise(done => {
      const id = ++seq,
        end = result => {
          clearTimeout(limit);
          signal?.removeEventListener('abort', cancel);
          waiting.delete(id);
          done(result);
        },
        cancel = () => end({ text: say.unseen, errors: false }),
        limit = setTimeout(cancel, pages.size ? 12000 : 0);
      if (signal?.aborted) return cancel();
      signal?.addEventListener('abort', cancel, { once: true });
      waiting.set(id, end);
      tell({ type: 'check', id, src: doc.src });
    });

  // ---- 元の会話への持ち帰り。起動したエージェントが読めるように、決まったことを標準出力に書く。
  // 終わるときにまとめて書くと、強制終了されたときに失われるので、1往復ごとに書く
  const numberOf = e => chat.filter(x => x.role === 'agent').indexOf(e) + 1;
  function record(mine, reply) {
    const { state, text, error, before, after, changed } = reply;
    log(`\n${say.turn(numberOf(reply))}\n${say.asked}\n${mine.text}`);
    log([say.answered[state], text.trim(), error].filter(Boolean).join('\n'));
    if (changed) log(`${say.changed(changed)}\n${diff(before, after, 0)}`);
  }
  const total = () => {
    const all = diff(opened, doc.src);
    return `\n${say.over}\n${all ? `${say.total(path)}\n${all}` : say.same(path)}\n`;
  };

  async function send(text, state) {
    doc.refresh();
    const before = doc.src,
      mine = { id: ++seq, role: 'user', text },
      reply = { id: ++seq, role: 'agent', text: '', tools: [], state: 'running' };
    chat.push(mine, reply);
    show(mine);
    show(reply);
    busy = new AbortController();
    tell({ type: 'busy', busy: true });
    const onEvent = e => {
      if (e.text) {
        reply.text += e.text;
        tell({ type: 'delta', id: reply.id, text: e.text });
      }
      if (e.tool) {
        const { id, name, target } = e.tool;
        const old = id && reply.tools.find(x => x.id === id);
        if (old) old.target = basename(target);
        else reply.tools.push({ id, name, target: basename(target) });
        show(reply);
      }
      if (e.model && e.model !== reply.model) {
        reply.model = e.model;
        show(reply);
      }
    };
    const about = `<editor-state>\nモデルのファイル / Model file: ${path}\n${state}\n</editor-state>`;
    const denied = [];
    let r = await agent.ask({ prompt: `${text}\n\n${about}\n`, signal: busy.signal, onEvent, model: picked });
    const fresh = r.fresh;
    denied.push(...r.denied);
    // 書き換えた直後に自分で確かめられないエージェントには、終わってから結果を伝えて直してもらう
    for (let left = 2, seen = before; r.ok && !agent.checksItself && left > 0; left--) {
      doc.refresh();
      if (doc.src === seen) break;
      seen = doc.src;
      const checked = await verify();
      if (busy.signal.aborted || !checked.errors) break;
      if (reply.text) onEvent({ text: '\n\n' });
      r = await agent.ask({ prompt: `${say.fix}\n\n${checked.text}\n`, signal: busy.signal, onEvent });
      denied.push(...r.denied);
    }
    doc.refresh();
    reply.state = busy.signal.aborted || r.stopped ? 'stopped' : r.ok ? 'done' : 'failed';
    busy = null;
    if (reply.state === 'failed') reply.error = r.error;
    if (fresh) reply.fresh = true;
    if (denied.length) reply.denied = denied.map(d => ({ ...d, target: basename(d.target) }));
    if (doc.src !== before) Object.assign(reply, { before, after: doc.src, changed: changedLines(before, doc.src) });
    show(reply);
    record(mine, reply);
    tell({ type: 'busy', busy: false, resumed: agent.resumed() });
  }

  // ---- 通信。この機械の、鍵を知っている画面だけを相手にする
  const [key, hookKey] = [0, 0].map(() => randomBytes(18).toString('base64url')),
    same = (k, want) =>
      typeof k === 'string' && k.length === want.length && timingSafeEqual(Buffer.from(k), Buffer.from(want));
  const csp =
    "default-src 'none'; script-src 'self' 'unsafe-inline' blob:; worker-src blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
  const pagesFiles = {
    '/': ['text/html', () => read('assets', 'local.html')],
    '/editor.css': ['text/css', () => read('assets', 'editor.css')],
    '/kit.js': ['text/javascript', () => kit({})],
    '/editor.js': ['text/javascript', () => read('assets', 'editor.js')],
    '/local.js': ['text/javascript', () => read('assets', 'local.js')],
  };
  const body = req =>
    new Promise((ok, ng) => {
      let s = '';
      req
        .setEncoding('utf8')
        .on('data', d => {
          s += d;
          if (s.length > LIMIT) {
            ng(new Error('too large'));
            req.destroy();
          }
        })
        .on('end', () => {
          try {
            ok(JSON.parse(s || '{}'));
          } catch (e) {
            ng(e);
          }
        })
        .on('error', ng);
    });
  const api = {
    'GET /api/events'(req, res) {
      res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' });
      const page = ++seq;
      pages.set(res, page);
      clearTimeout(timer);
      res.write(
        JSON.stringify({
          type: 'hello',
          page,
          name: basename(path),
          src: doc.src,
          hash: doc.hash,
          chat: chat.map(view),
          busy: !!busy,
          agent: agent ? kind.label : null,
          login: kind.login ?? kind.command,
          missing: kind.missing ?? [kind.command],
          resumed: !!agent?.resumed(),
          models: agent?.models ?? [],
          model: picked,
          lang,
        }) + '\n',
      );
      const beat = setInterval(() => res.write('\n'), 20000);
      req.on('close', () => {
        clearInterval(beat);
        pages.delete(res);
        rest();
      });
    },
    async 'PUT /api/model'(req) {
      const { src, base, force, page } = await body(req);
      if (typeof src !== 'string') return [400, {}];
      if (busy) return [409, { busy: true }];
      doc.refresh();
      if (base !== doc.hash && !force) return [409, { src: doc.src, hash: doc.hash }];
      if (src !== doc.src) {
        doc.save(src);
        tell({ type: 'model', src: doc.src, hash: doc.hash }, page);
      }
      return [200, { hash: doc.hash }];
    },
    async 'POST /api/chat'(req) {
      const { text, state, model: name = null } = await body(req);
      if (!agent) return [503, {}];
      if (busy) return [409, {}];
      if (typeof text !== 'string' || !text.trim()) return [400, {}];
      if (name !== null && !agent.models?.includes(name)) return [400, {}];
      picked = name;
      send(text.trim(), String(state ?? '')).catch(e => {
        busy = null;
        tell({ type: 'busy', busy: false });
        console.error(e);
      });
      return [202, {}];
    },
    async 'POST /api/stop'() {
      busy?.abort();
      return [200, {}];
    },
    async 'POST /api/undo'(req) {
      const { id, force } = await body(req),
        e = chat.find(x => x.id === id);
      if (!e?.changed || e.undone) return [404, {}];
      if (busy) return [409, { busy: true }];
      doc.refresh();
      if (doc.src !== e.after && !force) return [409, {}];
      doc.save(e.before);
      e.undone = true;
      log(`\n${say.undid(numberOf(e))}`);
      show(e);
      tell({ type: 'model', src: doc.src, hash: doc.hash });
      return [200, {}];
    },
    // エージェントがモデルを書き換えた直後に、Claude Code のフックが呼ぶ
    async 'POST /api/hook'(req) {
      await body(req);
      doc.refresh();
      return [200, { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: (await verify()).text } }];
    },
    async 'POST /api/checked'(req) {
      const { id, text, errors } = await body(req);
      waiting.get(id)?.({ text: String(text).slice(0, 8000), errors: !!errors });
      return [200, {}];
    },
    async 'POST /api/quit'(req, res) {
      if (busy) return [409, {}];
      res.on('finish', quit);
      return [200, {}];
    },
    // 画面が組み立てたHTMLを、モデルの隣に置く
    async 'POST /api/html'(req) {
      const { html } = await body(req);
      if (typeof html !== 'string') return [400, {}];
      const file = basename(path).replace(/(\.model)?\.m?js$/, '') + '.html';
      writeFileSync(join(dirname(path), file), html);
      return [200, { file }];
    },
  };
  const server = createServer(async (req, res) => {
    const at = new URL(req.url, 'http://x').pathname,
      home = server.address().port,
      reply = (code, data) => {
        res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(JSON.stringify(data));
      };
    // ほかのサイトが名前を偽ってこのサーバーへ届かせるのを防ぐ
    if (![`127.0.0.1:${home}`, `localhost:${home}`].includes(req.headers.host)) return reply(403, {});
    if (req.method === 'GET' && pagesFiles[at]) {
      const [type, make] = pagesFiles[at];
      res.writeHead(200, {
        'content-type': `${type}; charset=utf-8`,
        'cache-control': 'no-store',
        'content-security-policy': csp,
        'referrer-policy': 'no-referrer',
        'x-content-type-options': 'nosniff',
      });
      return res.end(make());
    }
    const run = api[`${req.method} ${at}`];
    if (!run) return reply(404, {});
    if (!same(req.headers['x-key'], at === '/api/hook' ? hookKey : key)) return reply(403, {});
    try {
      const out = await run(req, res);
      if (out) reply(...out);
    } catch (e) {
      if (!res.headersSent) reply(400, { error: e.message });
    }
  });

  // ---- 始まりと終わり
  let timer;
  const rest = () => {
    clearTimeout(timer);
    if (!pages.size)
      timer = setTimeout(() => {
        if (busy) return rest();
        log(say.idle);
        quit();
      }, idle * 60000);
  };
  let ending = false;
  const quit = () => {
    if (ending) return;
    ending = true;
    busy?.abort();
    agent?.close?.();
    tell({ type: 'bye' });
    // 止めた会話の記録と、画面への知らせを待つ。書き終えてから終わる
    setTimeout(
      () => {
        doc.refresh();
        doc.close();
        process.stdout.write(visible(total()), () => process.exit(0));
      },
      busy ? 800 : 100,
    );
  };
  // 読み手が先にいなくなっても、エディターは動かし続ける
  process.stdout.on('error', () => {});
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
  await new Promise((ok, ng) => server.once('error', ng).listen(port, '127.0.0.1', ok));
  rest();
  const url = `http://127.0.0.1:${server.address().port}/#k=${key}`;
  log(say.file(path));
  log(agent ? say.chat(kind.label) : say.noChat((kind.missing ?? [kind.command]).join(lang === 'en' ? ', ' : '、')));
  if (agent && session) log(inherit ? say.fork : say.noFork(kind.label));
  if (agent && model && !agent.models) log(say.noModel(kind.label));
  log(say.open(url));
  log(say.end(idle));
  if (browser) {
    const [c, a] =
      process.platform === 'win32'
        ? ['cmd.exe', ['/d', '/s', '/c', `start "" "${url}"`]]
        : process.platform === 'darwin'
          ? ['open', [url]]
          : ['xdg-open', [url]];
    spawn(c, a, { stdio: 'ignore', detached: true, windowsVerbatimArguments: true })
      .on('error', () => {})
      .unref();
  }
  return { url, server, quit };
}
