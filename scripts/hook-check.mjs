// エージェントがモデルを書き換えた直後に、チェックの結果を返す（agent.mjs がフックとして使う）/ Returns the check results right after the agent edits the model
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { root } from './kit.mjs';

const r = spawnSync(process.execPath, [join(root, 'scripts', 'walkthrough.mjs'), 'check', process.argv[2]], { encoding: 'utf8', timeout: 50000 });
// モデルの書き間違いで落ちたときは、長い跡のうち、場所と理由が分かる先頭だけを渡す
const text = `walkthrough.mjs check:\n${(r.stdout + (r.stdout.trim() ? '' : r.stderr)).trim()}`.slice(0, 8000);
console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } }));
