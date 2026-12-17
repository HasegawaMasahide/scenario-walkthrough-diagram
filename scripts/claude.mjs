// Claude Code を claude -p で呼ぶ / Calls Claude Code with claude -p
// 使っているオプションとフックは、Claude Code 2.1.351 で確かめた（2026-12-18）
// https://code.claude.com/docs/en/headless  https://code.claude.com/docs/en/hooks
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { start, stop } from './launch.mjs';
import { role } from './scope.mjs';
import { root } from './kit.mjs';

/** 権限の規則で使う絶対パス。Windows の C:\a は //c/a と書く */
const rulePath = path => '/' + path.replace(/^([A-Za-z]):/, (_, d) => '/' + d.toLowerCase()).replace(/\\/g, '/');

/** 画面で選べるモデル。claude --model が受け付ける別名で、いつも最新の版を指す */
export const MODELS = ['fable', 'opus', 'sonnet', 'haiku'];

export function claude({ file, path, cwd, session, hook }) {
  let talk = session;
  let fork = !!session;
  let inherited = !!session;
  let usual = null; // 指定しなかったときに使われたモデル
  let pinned = false; // 直前の依頼で、モデルを指定したか

  /**
   * 利用者の設定にある既定のモデル。会話を始めるときの知らせに書いてあるので、読めたらすぐ止める。
   * /cost は手元だけで処理され、使う量は増えない。もし依頼として扱われても、道具は何も使えない
   */
  const configured = () =>
    new Promise(done => {
      const quiet = ['--no-session-persistence', '--strict-mcp-config', '--permission-mode', 'dontAsk', '--tools', ''];
      const child = start(file, ['-p', '--output-format', 'stream-json', '--verbose', ...quiet], { cwd });
      let out = '';
      child.on('error', () => done('default'));
      child.stdin.on('error', () => {});
      child.stdout.setEncoding('utf8').on('data', d => {
        out += d;
        const found = /"subtype":"init".*?"model":"([^"]+)"/.exec(out)?.[1];
        if (!found) return;
        done(found);
        stop(child);
      });
      child.on('close', () => done('default'));
      child.stdin.end('/cost');
    });

  /** 1回分の会話を進める。onEvent には { text } { tool } { model } が届く */
  function once({ prompt, signal, onEvent, model }) {
    const dir = mkdtempSync(join(tmpdir(), 'walkthrough-'));
    const put = (name, text) => {
      writeFileSync(join(dir, name), text);
      return join(dir, name);
    };
    // 書き換えるたびにサーバーへ知らせ、画面のサンドボックスで確かめた結果をエージェントに返す。
    // モデルはJavaScriptなので、ここで Node.js に読み込ませると、エージェントが書いたコードが手元で動いてしまう
    const settings = {
      hooks: { PostToolUse: [{ matcher: 'Edit|Write', hooks: [{ type: 'http', ...hook(), timeout: 30 }] }] },
    };
    const env = { ...process.env };
    for (const k of ['NO_PROXY', 'no_proxy']) env[k] = [env[k], '127.0.0.1'].filter(Boolean).join(',');
    const args = [
      ...['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages'],
      ...[
        '--permission-mode',
        'dontAsk',
        '--tools',
        'Read,Grep,Glob,Edit,Write',
        '--allowedTools',
        `Edit(${rulePath(path)})`,
      ],
      ...[
        '--strict-mcp-config',
        '--add-dir',
        root,
        dirname(path),
        '--settings',
        put('settings.json', JSON.stringify(settings)),
      ],
      ...['--append-system-prompt-file', put('role.md', role(path))],
      ...(talk ? ['--resume', talk, ...(fork ? ['--fork-session'] : [])] : []),
      ...(model ? ['--model', model] : []),
    ];
    return new Promise(done => {
      const out = { ok: false, error: null, denied: [], known: false };
      let child,
        rest = '',
        err = '',
        spoke = false,
        finished = false;
      const end = extra => {
        if (finished) return;
        finished = true;
        signal.removeEventListener('abort', halt);
        rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        done({ ...out, ...extra });
      };
      const halt = () => {
        out.stopped = true;
        stop(child);
      };
      const hear = m => {
        if (m.parent_tool_use_id) return;
        if (m.type === 'system' && m.subtype === 'init') {
          talk = m.session_id;
          fork = false;
          out.known = true;
          if (!model) usual = m.model ?? usual;
        } else if (m.type === 'stream_event') {
          const e = m.event;
          if (e.type === 'content_block_start' && e.content_block?.type === 'text' && spoke) onEvent({ text: '\n\n' });
          if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
            spoke = true;
            onEvent({ text: e.delta.text });
          }
        } else if (m.type === 'assistant') {
          // 混んでいて別のモデルが答えたときも、実際に答えたほうを伝える
          if (/^claude/.test(m.message?.model ?? '')) onEvent({ model: m.message.model });
          for (const c of m.message?.content ?? [])
            if (c.type === 'tool_use')
              onEvent({
                tool: { name: c.name, target: c.input?.file_path ?? c.input?.path ?? c.input?.pattern ?? '' },
              });
        } else if (m.type === 'result') {
          out.ok = !m.is_error && m.subtype === 'success';
          out.denied = (m.permission_denials ?? []).map(d => ({
            name: d.tool_name,
            target: d.tool_input?.file_path ?? '',
          }));
          if (!out.ok) out.error = m.result || (m.errors ?? []).join('\n') || m.subtype;
          else if (!spoke && m.result) onEvent({ text: m.result });
        }
      };
      try {
        child = start(file, args, { cwd, env });
      } catch (e) {
        return end({ error: e.message });
      }
      child.on('error', e => end({ error: e.message }));
      child.stdin.on('error', () => {});
      child.stdout.setEncoding('utf8').on('data', d => {
        const lines = (rest + d).split('\n');
        rest = lines.pop();
        for (const l of lines) {
          let m;
          try {
            m = JSON.parse(l);
          } catch {
            continue;
          }
          hear(m);
        }
      });
      child.stderr.setEncoding('utf8').on('data', d => (err = (err + d).slice(-2000)));
      child.on('close', code => end(out.ok || out.error ? {} : { error: err.trim() || `exit ${code}` }));
      if (signal.aborted) halt();
      else signal.addEventListener('abort', halt, { once: true });
      child.stdin.end(prompt);
    });
  }

  return {
    // 書き換えた直後に、フックで確かめている
    checksItself: true,
    models: MODELS,
    resumed: () => inherited,
    async ask({ model, ...rest }) {
      // 続きの会話は、--model を省くと直前のモデルのままになる。既定に戻すときは、名前で指定する
      const turn = { ...rest, model: model ?? (pinned && talk ? (usual ??= await configured()) : null) };
      pinned = !!model;
      const r = await once(turn);
      if (r.ok || r.stopped || r.known || !fork) return r;
      // 引き継ぐはずの会話が見つからなければ、新しい会話で始め直す
      const parent = talk;
      talk = null;
      fork = false;
      const again = await once(turn);
      if (again.known) {
        inherited = false;
        return { ...again, fresh: true };
      }
      // 起動そのものができていない。次の依頼で、もう一度引き継ぐ
      talk = parent;
      fork = true;
      return again;
    },
    close() {},
  };
}
