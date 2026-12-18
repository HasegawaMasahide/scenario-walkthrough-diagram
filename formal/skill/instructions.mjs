import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cli } from '../../tests/helpers.mjs';

function instructions(rules, limit) {
  const doc = readFileSync(new URL('../../SKILL.md', import.meta.url), 'utf8');
  const steps = doc.split(/^### (\d+)\. /m);
  assert.deepEqual(
    steps.filter((_, i) => i % 2),
    ['1', '2', '3', '4', '5', '6'],
  );
  const [, , question, , model, , build, , view, , edit, , handoff] = steps;
  assert.match(question, /問い/);
  assert.match(model, /\.model\.mjs/);
  assert.match(view, /各シナリオを最後まで/);
  assert.match(edit, /書き換える前に必ず読み直す/);
  assert.match(handoff, /最新のモデルで `build` が成功したら、HTMLとモデルの両方を渡す/);
  assert.ok(doc.includes(`タスクは${limit}つまで。超えると警告`));
  // 表の値はデータとして読み、文書の中のコマンドは実行しない。
  // Treat the table as data. Never execute commands from the document.
  const table = [...build.matchAll(/^\| `([^`]+)` \| (.+?) \| (.+?) \| (.+?) \|$/gm)].map(
    ([, command, scope, success, failure]) => ({ command, scope, success, failure }),
  );
  assert.equal(table.length, 4);
  assert.deepEqual(new Set(table), new Set(rules), 'SKILL.md');
}

// 最初のシナリオは常に有効。2番目だけに警告・不整合・エラーを入れる。
// Vary only the second scenario, which is hidden when --only selects the first.
function source({ sample, tasks }) {
  const edge = sample === 'invalid' ? 'missing' : 'e';
  return `export default {
    type: 'system', title: 'T', langs: ['ja', 'en'],
    nodes: { x: {label:'X', x:100, y:100}, y: {label:'Y', x:500, y:100} },
    edges: { e: {from:'x', to:'y'} },
    scenarios: [
      {id:'first', name:'First', tasks:[{id:'A', name:'A', steps:[{edge:'e', text:'go'}]}]},
      {id:'second', name:'Second', tasks:Array.from('ABCDE'.slice(0, ${tasks}), id =>
        ({id, name:id, steps:[{edge:'${edge}', text:'go'}]})),
       result: () => ({text:'result', bad:${sample === 'inconsistent'}})}
    ],
    chapters: [{id:'one', title:'One', scenarios:['first']}, {id:'two', title:'Two', scenarios:['second']}]
  };`;
}

function exercise(row, dir) {
  const { command, sample, lang, files, status } = row;
  const [verb, flag] = command.split(' ');
  const path = join(dir, 'test.model.mjs');
  const targets = flag === '--chapters' ? ['one', 'two'] : [flag ? 'first' : ''];
  const names = targets.map(id => 'test' + (id ? '.' + id : '') + '.html');
  mkdirSync(dir);
  writeFileSync(path, source(row));
  if (status && verb === 'build') writeFileSync(join(dir, names[0]), 'previous');
  const args = flag === '--only' ? [flag, 'first'] : flag ? [flag] : [];
  const result = cli(verb, path, ...args, ...(lang === 'ja' ? [] : ['--lang', lang]));
  assert.equal(result.status, status, result.stderr + result.stdout);
  const output = readdirSync(dir)
    .filter(f => f.endsWith('.html'))
    .sort();
  if (status) {
    assert.ok(result.stdout.includes(lang === 'ja' ? '[エラー]' : '[ERROR]'));
    if (verb === 'build') assert.equal(readFileSync(join(dir, names[0]), 'utf8'), 'previous');
    assert.deepEqual(output, verb === 'build' ? [names[0]] : []);
    return;
  }
  assert.equal(result.stdout.includes('×'), sample === 'inconsistent');
  assert.equal(result.stdout.includes(lang === 'ja' ? '4個までにする' : 'Use at most 4'), sample === 'over');
  assert.deepEqual(output, files === 'なし' ? [] : names);
  for (const [i, file] of output.entries()) {
    const html = readFileSync(join(dir, file), 'utf8');
    const pick = flag === '--only' ? { only: ['first'] } : flag ? { chapter: targets[i] } : {};
    assert.ok(html.includes('const PICK = ' + JSON.stringify(pick) + ';'));
    assert.ok(html.includes("id:'second'"), 'The source must still contain the unselected scenario');
  }
}

export function verify({ rules, rows, limit }, dir) {
  instructions(rules, limit);
  assert.equal(rows.length, 40);
  for (const [i, row] of rows.entries()) {
    try {
      exercise(row, join(dir, 'cli-' + i));
    } catch (cause) {
      throw new Error('CLI ' + JSON.stringify(row), { cause });
    }
  }
  console.log('SKILL.md', rules.length, 'command rules,', rows.length, 'CLI cases');
}
