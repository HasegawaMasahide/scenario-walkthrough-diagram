// ライブエディターの会話欄から、手元の Claude Code を呼ぶ / Calls the local Claude Code from the chat of the live editor
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { root } from './kit.mjs';

const WINDOWS = process.platform === 'win32';
/** Windows では、npm が作る claude.cmd を直接は起動できない。cmd.exe を通す */
function launch(command, args, options) {
  if (!WINDOWS) return [command, args, options];
  const names = /\.\w+$/.test(command) ? [command] : ['.exe', '.cmd', '.bat'].map(x => command + x);
  const found = /[\\/]/.test(command)
    ? names.find(existsSync)
    : (process.env.PATH ?? '')
        .split(delimiter)
        .flatMap(d => names.map(n => join(d, n)))
        .find(existsSync);
  if (!found || /\.exe$/i.test(found)) return [found ?? command, args, options];
  const quote = a => `"${String(a).replace(/"/g, '""')}"`;
  return [
    process.env.ComSpec ?? 'cmd.exe',
    ['/d', '/s', '/c', `"${[found, ...args].map(quote).join(' ')}"`],
    { ...options, windowsVerbatimArguments: true },
  ];
}
/** 使える Claude Code があれば版の番号、なければ null */
export function version(command) {
  const r = spawnSync(...launch(command, ['--version'], { encoding: 'utf8', timeout: 15000, windowsHide: true }));
  return r.status === 0 ? r.stdout.trim().split(/\s/)[0] : null;
}
/** 権限の規則で使う絶対パス。Windows の C:\a は //c/a と書く */
export const rulePath = path => '/' + path.replace(/^([A-Za-z]):/, (_, d) => '/' + d.toLowerCase()).replace(/\\/g, '/');

const role = path => `ウォークスルー図のライブエディターの会話欄から呼ばれている。相手は、図を見ながら話している。
You are called from the chat of a live editor for walkthrough diagrams. The person is looking at the diagram while talking to you.

- 変更するのは、モデルのファイル ${path} だけにする。ほかのファイルへの書き込みは拒否される。HTMLは書き出さない。ファイルを変えると、画面の図とチェック結果が自動で変わる。
- モデルの書き方は ${join(root, 'SKILL.md')} の「用語」「手順」、書式は ${join(root, 'references', 'model.d.ts')} に従う。まだ読んでいなければ、最初の変更の前に読む。仕様書やコードをもとに頼まれたら、それも読む。
- 相手も同じファイルを画面で直している。変える前に必ず読み直し、頼まれていない部分とレイアウトは変えない。
- ファイルを変えると、チェックの結果が自動で返ってくる。[エラー] がある間は図が変わらないので、直してから終える。
- コマンドは実行できない。実行が必要なら、その内容を相手に伝える。
- 返事は短く、相手の言語で書く。何を変えたかと、どのシナリオのどのステップを見ればよいかを伝える。変えていないものを、変えたと書かない。
- Reply in the language the person uses.
`;

/** 1回分の会話を進める。onEvent には { session } { text } { tool } が届き、返り値は { ok, error, denied } */
export function ask({ command, prompt, path, cwd, session, fork, hook, onEvent, signal }) {
  const dir = mkdtempSync(join(tmpdir(), 'walkthrough-')),
    put = (name, text) => {
      const p = join(dir, name);
      writeFileSync(p, text);
      return p;
    };
  // 書き換えるたびにサーバーへ知らせ、画面のサンドボックスで確かめた結果をエージェントに返す。
  // モデルはJavaScriptなので、ここで Node.js に読み込ませると、エージェントが書いたコードが手元で動いてしまう
  const settings = {
    hooks: { PostToolUse: [{ matcher: 'Edit|Write', hooks: [{ type: 'http', ...hook, timeout: 30 }] }] },
  };
  const env = { ...process.env };
  for (const k of ['NO_PROXY', 'no_proxy']) env[k] = [env[k], '127.0.0.1'].filter(Boolean).join(',');
  const args = [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--permission-mode',
    'dontAsk',
    '--tools',
    'Read,Grep,Glob,Edit,Write',
    '--allowedTools',
    `Edit(${rulePath(path)})`,
    '--strict-mcp-config',
    '--add-dir',
    root,
    dirname(path),
    '--settings',
    put('settings.json', JSON.stringify(settings)),
    '--append-system-prompt-file',
    put('role.md', role(path)),
    ...(session ? ['--resume', session, ...(fork ? ['--fork-session'] : [])] : []),
  ];
  return new Promise(done => {
    const out = { ok: false, error: null, denied: [] };
    let child,
      rest = '',
      err = '',
      spoke = false,
      finished = false;
    const end = extra => {
      if (finished) return;
      finished = true;
      signal?.removeEventListener('abort', stop);
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {}
      done({ ...out, ...extra });
    };
    const stop = () => {
      out.stopped = true;
      if (WINDOWS) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
      else child.kill('SIGINT');
      setTimeout(() => child.exitCode === null && child.kill('SIGKILL'), 4000).unref();
    };
    const hear = m => {
      if (m.parent_tool_use_id) return;
      if (m.type === 'system' && m.subtype === 'init') onEvent({ session: m.session_id });
      else if (m.type === 'stream_event') {
        const e = m.event;
        if (e.type === 'content_block_start' && e.content_block?.type === 'text' && spoke) onEvent({ text: '\n\n' });
        if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
          spoke = true;
          onEvent({ text: e.delta.text });
        }
      } else if (m.type === 'assistant') {
        for (const c of m.message?.content ?? [])
          if (c.type === 'tool_use')
            onEvent({ tool: { name: c.name, target: c.input?.file_path ?? c.input?.path ?? c.input?.pattern ?? '' } });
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
      child = spawn(...launch(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }));
    } catch (e) {
      return end({ error: e.message });
    }
    child.on('error', e => end({ error: e.message }));
    child.stdin.on('error', () => {});
    child.stdout.setEncoding('utf8').on('data', d => {
      rest += d;
      const lines = rest.split('\n');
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
    child.stderr.setEncoding('utf8').on('data', d => {
      err = (err + d).slice(-2000);
    });
    child.on('close', code => end(out.ok || out.error ? {} : { error: err.trim() || `exit ${code}` }));
    if (signal?.aborted) stop();
    else signal?.addEventListener('abort', stop, { once: true });
    child.stdin.end(prompt);
  });
}
