// モデルのファイルを、ブラウザで開いて直すためのローカルサーバー / A local server for editing a model file in the browser
import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unwatchFile, watchFile, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, dirname, join } from 'node:path';
import { ask, version } from './agent.mjs';
import { kit, read } from './kit.mjs';

const digest = s => createHash('sha256').update(s).digest('hex').slice(0, 16),
  LIMIT = 4e6;
const SAY = {
  ja: {
    made: f => `${f} がなかったので、小さなひな形から作った`,
    open: u => `ライブエディターを開いた: ${u}`,
    file: f => `モデル: ${f}`,
    chat: v => `会話: Claude Code ${v}`,
    fork: 'これまでの会話を引き継ぐ（元の会話は変わらない）',
    noChat: c => `会話: 使えない（${c} が見つからない）。編集とチェックはできる`,
    end: m => `終わるときは Ctrl+C。画面を閉じて${m}分たつと、自動で終わる`,
    idle: '画面が開かれていないので終わる',
    unseen: 'チェックできなかった。画面が閉じているか、応答がない',
  },
  en: {
    made: f => `${f} did not exist, so it was created from a small starter`,
    open: u => `Live editor: ${u}`,
    file: f => `Model: ${f}`,
    chat: v => `Chat: Claude Code ${v}`,
    fork: 'The chat continues from the given session. The original session does not change',
    noChat: c => `Chat: not available (${c} was not found). Editing and checking still work`,
    end: m => `Press Ctrl+C to stop. It stops by itself ${m} minutes after the page is closed`,
    idle: 'Stopping because no page is open',
    unseen: 'Could not check. The page is closed or did not answer',
  },
};

export async function edit({
  path,
  port = 0,
  browser = true,
  lang = 'ja',
  session = null,
  claude = 'claude',
  idle = 30,
}) {
  const say = SAY[lang],
    log = s => console.log(s);
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, read('examples', lang === 'en' ? 'stock.en.model.mjs' : 'stock.model.mjs'));
    log(say.made(basename(path)));
  }

  // ---- ファイル。画面には改行を \n に揃えて渡し、書くときに元の形へ戻す
  const load = () => {
    const raw = readFileSync(path, 'utf8');
    return {
      src: raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'),
      bom: raw.startsWith('\uFEFF'),
      crlf: /\r\n/.test(raw),
    };
  };
  let doc = load();
  const hash = () => digest(doc.src);
  const save = src => {
    writeFileSync(path, (doc.bom ? '\uFEFF' : '') + (doc.crlf ? src.replace(/\n/g, '\r\n') : src));
    doc = { ...doc, src };
  };
  const refresh = () => {
    let next;
    try {
      next = load();
    } catch {
      return false;
    }
    const changed = next.src !== doc.src;
    doc = next;
    if (changed) tell({ type: 'model', src: doc.src, hash: hash() });
    return changed;
  };
  watchFile(path, { interval: 300 }, refresh);

  // ---- 開いている画面への知らせ
  const pages = new Set(),
    tell = m => {
      const line = JSON.stringify(m) + '\n';
      for (const p of pages) p.write(line);
    };
  const chat = [];
  let busy = null,
    talk = session,
    fork = !!session,
    resumed = !!session,
    seq = 0;
  const agent = version(claude);
  const show = e => tell({ type: 'chat', entry: view(e) }),
    view = ({ before, after, ...e }) => e;

  // サーバーはモデルを実行しない。開いている画面に頼み、ブラウザのサンドボックスの中で確かめてもらう
  const waiting = new Map();
  const verify = () =>
    new Promise(done => {
      const id = ++seq,
        end = text => {
          clearTimeout(limit);
          waiting.delete(id);
          done(text);
        },
        limit = setTimeout(() => end(say.unseen), pages.size ? 12000 : 0);
      waiting.set(id, end);
      tell({ type: 'check', id, src: doc.src });
    });

  async function send(text, state) {
    refresh();
    const before = doc.src,
      mine = { id: ++seq, role: 'user', text },
      reply = { id: ++seq, role: 'agent', text: '', tools: [], state: 'running' };
    chat.push(mine, reply);
    show(mine);
    show(reply);
    busy = new AbortController();
    tell({ type: 'busy', busy: true });
    const prompt = `${text}\n\n<editor-state>\nモデルのファイル / Model file: ${path}\n${state}\n</editor-state>\n`;
    const go = () =>
      ask({
        command: claude,
        prompt,
        path,
        cwd: process.cwd(),
        session: talk,
        fork,
        signal: busy.signal,
        hook: { url: `http://127.0.0.1:${server.address().port}/api/hook`, headers: { 'x-key': hookKey } },
        onEvent: e => {
          if (e.session) {
            talk = e.session;
            fork = false;
            known = true;
          }
          if (e.text) {
            reply.text += e.text;
            tell({ type: 'delta', id: reply.id, text: e.text });
          }
          if (e.tool) {
            reply.tools.push({ name: e.tool.name, target: basename(e.tool.target) });
            show(reply);
          }
        },
      });
    let known = false,
      r = await go();
    // 引き継ぐはずの会話が見つからなければ、新しい会話で始め直す
    if (!r.ok && !r.stopped && !known && fork) {
      talk = null;
      fork = false;
      resumed = false;
      r = await go();
    }
    refresh();
    busy = null;
    reply.state = r.stopped ? 'stopped' : r.ok ? 'done' : 'failed';
    if (reply.state === 'failed') reply.error = r.error;
    if (r.denied.length) reply.denied = r.denied.map(d => ({ ...d, target: basename(d.target) }));
    if (doc.src !== before) Object.assign(reply, { before, after: doc.src, changed: span(before, doc.src) });
    show(reply);
    tell({ type: 'busy', busy: false });
  }
  /** 変わった範囲を、新しいほうの行番号で返す */
  const span = (a, b) => {
    const x = a.split('\n'),
      y = b.split('\n');
    let i = 0,
      j = 0;
    while (i < x.length && i < y.length && x[i] === y[i]) i++;
    while (j < x.length - i && j < y.length - i && x.at(-1 - j) === y.at(-1 - j)) j++;
    return [i + 1, Math.max(i + 1, y.length - j)];
  };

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
      pages.add(res);
      clearTimeout(timer);
      res.write(
        JSON.stringify({
          type: 'hello',
          name: basename(path),
          src: doc.src,
          hash: hash(),
          chat: chat.map(view),
          busy: !!busy,
          agent,
          resumed,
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
      const { src, base, force } = await body(req);
      if (typeof src !== 'string') return [400, {}];
      refresh();
      if (base !== hash() && !force) return [409, { src: doc.src, hash: hash() }];
      if (src !== doc.src) save(src);
      return [200, { hash: hash() }];
    },
    async 'POST /api/chat'(req) {
      const { text, state } = await body(req);
      if (!agent) return [503, {}];
      if (busy) return [409, {}];
      if (typeof text !== 'string' || !text.trim()) return [400, {}];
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
      refresh();
      if (doc.src !== e.after && !force) return [409, {}];
      save(e.before);
      e.undone = true;
      show(e);
      tell({ type: 'model', src: doc.src, hash: hash() });
      return [200, {}];
    },
    // エージェントがモデルを書き換えた直後に、Claude Code のフックが呼ぶ
    async 'POST /api/hook'(req) {
      await body(req);
      refresh();
      return [200, { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: await verify() } }];
    },
    async 'POST /api/checked'(req) {
      const { id, text } = await body(req);
      waiting.get(id)?.(String(text).slice(0, 8000));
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
  const quit = () => {
    busy?.abort();
    unwatchFile(path);
    setTimeout(() => process.exit(0), busy ? 800 : 0);
  };
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
  await new Promise((ok, ng) => server.once('error', ng).listen(port, '127.0.0.1', ok));
  rest();
  const url = `http://127.0.0.1:${server.address().port}/#k=${key}`;
  log(say.file(path));
  log(agent ? say.chat(agent) : say.noChat(claude));
  if (agent && session) log(say.fork);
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
