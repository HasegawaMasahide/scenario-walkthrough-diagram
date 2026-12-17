#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check } from '../assets/check.mjs';
import { compose, wrapModel } from '../assets/compose.mjs';
import { select, setLang, tr } from '../assets/core.mjs';
import { MSG } from '../assets/messages.mjs';
import { MODELS } from './claude.mjs';

const USAGE = `使い方 / Usage:
  node walkthrough.mjs check <model.mjs> [--lang ja|en]
  node walkthrough.mjs build <model.mjs> [output.html] [--only id,id] [--lang ja|en]
  node walkthrough.mjs build <model.mjs> [output-folder] --chapters [--lang ja|en]
  node walkthrough.mjs edit  <model.mjs> [--agent name] [--session id] [--model name] [--port n] [--no-open] [--lang ja|en]

  --only      選んだシナリオだけを出す / Include only these scenarios
  --chapters  モデルの chapters ごとに1つずつ書き出す / Write one file per chapter in the model
  edit        ブラウザで図を見ながら直す。画面からエージェントに頼める / Edit in the browser and talk to your agent from the page
  --agent     claude、codex、gemini、copilot、cursor、opencode か、ACPで話すコマンド。省くと、入っているものを使う
              One of those names, or any command that speaks ACP. The default is the first one installed
  --command   --agent の実行ファイルの場所 / Path to the executable of --agent
  --session   Claude Code のこの会話の続きとして頼む。元の会話は変わらない / Continue from this Claude Code session without changing it
  --model     会話で最初に使うAIモデル。fable、opus、sonnet、haiku。Claude Code のときだけ使える
              AI model the chat starts with. Claude Code only
  --no-open   ブラウザを開かず、URLだけを出す / Print the URL without opening a browser`;

const argv = process.argv.slice(2),
  take = (name, size) => {
    const i = argv.indexOf(name);
    return i < 0 ? null : (argv.splice(i, size)[size - 1] ?? '');
  };
const asked = take('--lang', 2),
  only = take('--only', 2),
  byChapter = take('--chapters', 1) !== null,
  session = take('--session', 2),
  ai = take('--model', 2),
  port = take('--port', 2),
  agent = take('--agent', 2),
  command = take('--command', 2),
  hold = take('--no-open', 1) !== null,
  [cmd, file, out, ...rest] = argv;
const editing = cmd === 'edit',
  extra = [session, ai, port, agent, command].some(v => v !== null) || hold;
if (
  !['check', 'build', 'edit'].includes(cmd) ||
  (extra && !editing) ||
  (editing && (out || only !== null || byChapter)) ||
  (ai !== null && !MODELS.includes(ai)) ||
  agent === '' ||
  command === '' ||
  (command !== null && agent === null) ||
  (port !== null && !/^\d{1,5}$/.test(port)) ||
  !file ||
  rest.length ||
  argv.some(a => a.startsWith('--')) ||
  (asked !== null && !MSG[asked]) ||
  only === '' ||
  (only !== null && byChapter)
) {
  console.error(USAGE);
  process.exit(2);
}

const path = resolve(file);
if (editing) {
  const { edit } = await import('./edit.mjs');
  await edit({
    path,
    session: session || null,
    model: ai,
    port: +(port ?? 0),
    agent,
    command,
    browser: !hold,
    lang: asked ?? (/^ja/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? 'ja' : 'en'),
  }).catch(e => {
    console.error(e.message);
    process.exit(1);
  });
  await new Promise(() => {});
}
const model = (await import(pathToFileURL(path).href)).default,
  ids = only?.split(',');
const { errors, warns, scenarios, lang, langs } = check(model, {
    lang: asked ?? undefined,
    only: ids,
    needChapters: byChapter,
  }),
  M = MSG[lang],
  num = n => n.toLocaleString('en-US');
for (const s of scenarios) {
  console.log(`\n${M.scenario(s.name)}${s.multi ? M.orders(num(s.total), num(s.bad)) : ''}`);
  for (const o of s.outcomes)
    console.log(
      `  ${o.bad ? '×' : '○'} ${o.text}${s.multi ? `${M.count(num(o.count))}\n     ${M.example}${o.order}` : ''}`,
    );
  if (s.fix) console.log('  ' + (s.fix.length ? M.fix + s.fix.map(p => p.join(M.join)).join(' / ') : M.noFix));
}
console.log('');
errors.forEach(e => console.log(`[${M.error}] ${e}`));
warns.forEach(w => console.log(`[${M.check}] ${w}`));
if (!errors.length && !warns.length) console.log(M.clean);
if (errors.length) process.exit(1);

if (cmd === 'build') {
  const assets = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets'),
    read = f => readFileSync(join(assets, f), 'utf8'),
    src = readFileSync(path, 'utf8');
  if (!wrapModel(src)) {
    console.error(M.format);
    process.exit(1);
  }
  const files = {
      i18n: read('i18n.mjs'),
      core: read('core.mjs'),
      layout: read('layout.mjs'),
      view: read('view.js'),
      template: read('template.html'),
    },
    base = path.replace(/(\.model)?\.m?js$/, '');
  setLang(langs[0]);
  const write = (target, pick) => {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(
      target,
      compose(files, src, { title: tr(select(model, pick).title), lang: langs[0], pick: { ...pick, langs } }),
    );
    console.log(M.wrote(target));
  };
  console.log('');
  if (byChapter) {
    const dir = out ? resolve(out) : dirname(base);
    for (const c of model.chapters) write(join(dir, `${basename(base)}.${c.id}.html`), { chapter: c.id });
  } else write(resolve(out ?? `${base}${ids ? '.' + ids.join('-') : ''}.html`), ids ? { only: ids } : {});
}
