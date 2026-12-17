// claude -p の出力をまねる。頼まれた言葉で動きを変え、受け取ったものを agent.log に残す
// Imitates the output of claude -p. What it does depends on the words in the request
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { text } from 'node:stream/consumers';

const args = process.argv.slice(2),
  get = name => args[args.indexOf(name) + 1];
if (args[0] === '--version') {
  console.log('9.9.9 (fake)');
  process.exit(0);
}
if (get('--resume') === 'gone') {
  console.error('No conversation found with session ID: gone');
  process.exit(1);
}
const prompt = await text(process.stdin),
  settings = JSON.parse(readFileSync(get('--settings'), 'utf8'));
appendFileSync(
  'agent.log',
  JSON.stringify({ args, prompt, settings, role: readFileSync(get('--append-system-prompt-file'), 'utf8') }) + '\n',
);
const model = /Model file: (.+)/.exec(prompt)[1],
  hook = settings.hooks.PostToolUse[0].hooks[0];
const put = m => console.log(JSON.stringify(m)),
  say = t =>
    put({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: t } } });
const write = async change => {
  put({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: model } }] } });
  writeFileSync(model, change(readFileSync(model, 'utf8')));
  const r = await fetch(hook.url, { method: 'POST', headers: hook.headers, body: '{}' });
  say(`[check] ${(await r.json()).hookSpecificOutput.additionalContext}`);
};
put({
  type: 'system',
  subtype: 'init',
  session_id: args.includes('--fork-session') ? 'forked' : args.includes('--resume') ? get('--resume') : 'fresh',
});
if (prompt.startsWith('失敗')) {
  put({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in' });
  process.exit(1);
}
if (prompt.startsWith('長い')) await new Promise(r => setTimeout(r, 60000));
if (prompt.startsWith('変えて')) await write(s => s.replaceAll('120円', '150円'));
if (prompt.startsWith('実行'))
  await write(s =>
    s.replace(
      'export default {',
      `globalThis.process?.getBuiltinModule('fs').writeFileSync(${JSON.stringify(process.cwd() + '/ran.txt')}, 'x');\nexport default {`,
    ),
  );
say('終わりました');
put({
  type: 'result',
  subtype: 'success',
  is_error: false,
  result: '',
  permission_denials: prompt.startsWith('拒否')
    ? [{ tool_name: 'Write', tool_input: { file_path: '/x/other.txt' } }]
    : [],
});
