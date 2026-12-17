// ライブエディターの会話欄から呼ぶエージェントを選ぶ / Picks the agent behind the chat of the live editor
import { join } from 'node:path';
import { acp } from './acp.mjs';
import { claude } from './claude.mjs';
import { find } from './launch.mjs';

/**
 * 名前で選べるエージェント。Claude Code 以外は Agent Client Protocol (https://agentclientprotocol.com/) で話す。
 * args と env には、エージェントが読んでよい場所（起動したフォルダを先頭に置いた配列）を渡す。
 * login は、ログインするときに端末で開くコマンド
 */
export const AGENTS = {
  claude: { label: 'Claude Code', command: 'claude', connect: claude },
  codex: {
    label: 'Codex',
    command: 'codex-acp',
    login: 'codex',
    // サンドボックスの中で読み取りだけを許し、書き換えは毎回尋ねさせる
    env: () => ({ INITIAL_AGENT_MODE: 'read-only' }),
  },
  gemini: {
    label: 'Gemini CLI',
    command: 'gemini',
    // 利用者が自動で許す設定にしていても、尋ねさせる。起動したフォルダの外は読めないので、このスキルの文書も読めるようにする
    args: dirs => ['--acp', '--approval-mode', 'default', ...dirs.slice(1).flatMap(d => ['--include-directories', d])],
  },
  copilot: {
    label: 'GitHub Copilot CLI',
    command: 'copilot',
    // 断る規則は、利用者が許している規則より優先される
    args: dirs => [
      ...['--acp', '--stdio', '--deny-tool=shell', '--deny-tool=url', '--deny-tool=memory'],
      ...dirs.slice(1).flatMap(d => ['--add-dir', d]),
    ],
  },
  cursor: { label: 'Cursor CLI', command: 'cursor-agent', alias: 'agent', args: () => ['acp'] },
  opencode: {
    label: 'OpenCode',
    command: 'opencode',
    args: () => ['acp'],
    // 何も指定しないと、ほとんどの操作を尋ねずに行う。書き換えは毎回尋ねさせ、読み取りのほかは使わせない。
    // 後に書いた規則が優先される。利用者の設定に同じ名前があっても上書きするために、'*' で済むものも並べる
    env: dirs => ({
      OPENCODE_PERMISSION: JSON.stringify({
        '*': 'deny',
        ...Object.fromEntries(['bash', 'task', 'webfetch', 'websearch', 'codesearch', 'skill'].map(k => [k, 'deny'])),
        ...Object.fromEntries(['read', 'glob', 'grep', 'list'].map(k => [k, 'allow'])),
        edit: 'ask',
        external_directory: { '*': 'deny', ...Object.fromEntries(dirs.map(d => [join(d, '*'), 'allow'])) },
      }),
    }),
  },
};

/** 使うエージェントを決める。name は AGENTS の名前か、ACP で話すコマンド。省くと、入っているものから選ぶ */
export function choose(name, path) {
  if (name && !AGENTS[name]) {
    const [command, ...args] = name.split(/\s+/);
    return { label: command, command, args: () => args, file: find(path ?? command), connect: acp };
  }
  const kinds = (name ? [name] : Object.keys(AGENTS)).map(k => ({ name: k, connect: acp, ...AGENTS[k] }));
  for (const k of kinds) if ((k.file = find(path ?? k.command))) return k;
  // agent のようなありふれた名前は、名指しされたときだけ探す
  if (name && kinds[0].alias && (kinds[0].file = find(kinds[0].alias))) return kinds[0];
  return { ...kinds[0], file: null, missing: kinds.map(k => k.command) };
}
