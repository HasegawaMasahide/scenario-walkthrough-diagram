// Agent Client Protocol で話すエージェントを呼ぶ / Talks to any agent that speaks the Agent Client Protocol
// 第1版の仕様による（2026-12-17 に確認） https://agentclientprotocol.com/protocol/v1/overview
import { readFileSync } from 'node:fs';
import { start, stop } from './launch.mjs';
import { inside, readable, role, same } from './scope.mjs';

const KIND = { read: 'Read', edit: 'Edit', search: 'Grep' };

export function acp({ file, args, env, path, cwd, write }, launch = start) {
  const roots = readable(cwd, path);
  let child = null,
    session = null,
    seq = 0,
    briefed = false,
    turn = null;
  const waiting = new Map(),
    calls = new Map();

  const post = m => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  const request = (method, params) =>
    new Promise((ok, ng) => {
      waiting.set(++seq, { ok, ng });
      post({ id: seq, method, params });
    });
  const refuse = (name, target = '') => turn?.denied.push({ name, target });

  /** 許してよい操作か。モデルの書き換えと、決めた場所の読み取りだけを許す。対象が分からないものは断る */
  function allowed(call) {
    const paths = [...(call.locations ?? []), ...(call.content ?? []).filter(c => c.type === 'diff')].map(x => x.path);
    if (!paths.length) return false;
    if (call.kind === 'edit') return paths.every(p => same(p, path));
    if (call.kind === 'read' || call.kind === 'search') return paths.every(p => inside(roots, p));
    return false;
  }
  // ---- エージェントからの頼みごと
  const serve = {
    'fs/read_text_file'({ path: target, line, limit }) {
      if (!inside(roots, target)) {
        refuse('Read', target);
        throw new Error(`Reading ${target} is not allowed`);
      }
      const text = readFileSync(target, 'utf8');
      if (line == null && limit == null) return { content: text };
      const from = Math.max(0, (line ?? 1) - 1);
      return {
        content: text
          .split('\n')
          .slice(from, limit == null ? undefined : from + limit)
          .join('\n'),
      };
    },
    'fs/write_text_file'({ path: target, content }) {
      // 止めた後に届いた書き込みは受け付けない
      if (!turn || turn.stopped) throw new Error('Stopped by the user');
      if (!same(target, path)) {
        refuse('Write', target);
        throw new Error(`Only ${path} can be changed`);
      }
      write(content);
      return {};
    },
    'session/request_permission'({ toolCall, options }) {
      if (!turn || turn.stopped) return { outcome: { outcome: 'cancelled' } };
      const call = { ...calls.get(toolCall.toolCallId), ...toolCall },
        yes = allowed(call);
      // 「これからずっと許す」は選ばない
      const pick =
        options.find(o => o.kind === (yes ? 'allow_once' : 'reject_once')) ??
        (yes ? null : options.find(o => o.kind === 'reject_always'));
      if (!yes || !pick) refuse(KIND[call.kind] ?? call.kind ?? 'other', call.locations?.[0]?.path ?? call.title ?? '');
      return { outcome: pick ? { outcome: 'selected', optionId: pick.optionId } : { outcome: 'cancelled' } };
    },
  };
  const hear = {
    'session/update'({ update: u }) {
      if (!turn) return;
      if (u.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') {
        // 道具を使った後と、別の発言に移ったときは、段落を分ける
        if (turn.spoke && (turn.gap || (u.messageId ?? turn.message) !== turn.message)) turn.onEvent({ text: '\n\n' });
        Object.assign(turn, { spoke: true, gap: false, message: u.messageId ?? turn.message });
        turn.onEvent({ text: u.content.text });
      } else if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') {
        const known = calls.get(u.toolCallId),
          call = { ...known };
        for (const [k, v] of Object.entries(u)) if (v != null) call[k] = v;
        calls.set(u.toolCallId, call);
        turn.gap = true;
        // 対象のファイルは、後から届くことがある
        const tool = {
          id: u.toolCallId,
          name: KIND[call.kind] ?? call.kind ?? '',
          target: call.locations?.[0]?.path ?? '',
        };
        if (!known || tool.target !== (known.locations?.[0]?.path ?? '')) turn.onEvent({ tool });
      }
    },
  };
  function take(line) {
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    if (m.method && m.id !== undefined) {
      try {
        if (!serve[m.method])
          return post({ id: m.id, error: { code: -32601, message: `Method not found: ${m.method}` } });
        post({ id: m.id, result: serve[m.method](m.params) });
      } catch (e) {
        post({ id: m.id, error: { code: -32000, message: e.message } });
      }
    } else if (m.method) hear[m.method]?.(m.params);
    else {
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error)
        w?.ng(
          Object.assign(
            new Error([m.error.message, m.error.data?.details ?? m.error.data?.message].filter(Boolean).join(': ')),
            { code: m.error.code },
          ),
        );
      else w?.ok(m.result);
    }
  }

  /** 起動して、会話を1つ始める。2回目からは、その会話を続ける */
  async function open(signal) {
    const current = launch(file, args?.(roots) ?? [], { cwd, env: { ...process.env, ...env?.(roots) } });
    child = current;
    let rest = '',
      err = '',
      closed = null;
    const check = () => {
      signal.throwIfAborted();
      if (closed) throw closed;
    };
    const gone = e => {
      // 起動に失敗して頼み直した後に、前のプロセスの終了が届くことがある
      if (child !== current) return;
      closed = e;
      for (const w of waiting.values()) w.ng(e);
      waiting.clear();
      child = session = null;
      briefed = false;
    };
    child.on('error', gone);
    child.on('close', code => gone(new Error(err.trim().split('\n').slice(-5).join('\n') || `exit ${code}`)));
    child.stdin.on('error', () => {});
    child.stderr.setEncoding('utf8').on('data', d => (err = (err + d).slice(-4000)));
    child.stdout.setEncoding('utf8').on('data', d => {
      if (child !== current) return;
      const lines = (rest + d).split('\n');
      rest = lines.pop();
      lines.filter(l => l.trim()).forEach(take);
    });
    const hello = await request('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: false },
      clientInfo: { name: 'scenario-walkthrough-diagram', title: 'Scenario Walkthrough Diagram', version: '1.0.0' },
    });
    check();
    if (hello.protocolVersion !== 1) throw new Error(`ACP version ${hello.protocolVersion} is not supported`);
    const more = hello.agentCapabilities?.sessionCapabilities?.additionalDirectories
      ? { additionalDirectories: roots.slice(1) }
      : {};
    const created = await request('session/new', { cwd, mcpServers: [], ...more });
    check();
    session = created.sessionId;
  }

  return {
    checksItself: false,
    resumed: () => false,
    async ask({ prompt, signal, onEvent }) {
      const now = (turn = { onEvent, denied: [], spoke: false, gap: false, message: undefined, stopped: false });
      const done = extra => {
        turn = null;
        calls.clear();
        return { ok: false, error: null, denied: now.denied, ...(now.stopped ? { stopped: true } : {}), ...extra };
      };
      const halt = () => {
        now.stopped = true;
        if (session) post({ method: 'session/cancel', params: { sessionId: session } });
        // 応じなければ、起動し直す
        const c = child;
        setTimeout(() => turn === now && c && stop(c), session ? 5000 : 0).unref();
      };
      signal.addEventListener('abort', halt, { once: true });
      try {
        if (signal.aborted) return done({ stopped: true });
        if (!session) await open(signal);
        signal.throwIfAborted();
        const text = briefed ? prompt : `${role(path)}\n---\n\n${prompt}`;
        briefed = true;
        const r = await request('session/prompt', { sessionId: session, prompt: [{ type: 'text', text }] });
        // 操作を1つ断ると、そこで自分から中断するエージェントがある。利用者が止めたのとは分ける
        const ended = r.stopReason === 'end_turn' || (r.stopReason === 'cancelled' && now.denied.length > 0);
        return done(now.stopped || ended ? { ok: !now.stopped } : { error: r.stopReason });
      } catch (e) {
        if (child && !session) {
          stop(child);
          child = null;
        }
        return done(now.stopped ? {} : { error: e.message });
      } finally {
        signal.removeEventListener('abort', halt);
      }
    },
    close: () => child && stop(child),
  };
}
