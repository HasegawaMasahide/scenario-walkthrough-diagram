// 文書と定義の食い違い / Mismatches in documents and manifests
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { AGENTS } from '../scripts/agent.mjs';
import { root } from './helpers.mjs';

const read = f => readFileSync(join(root, f), 'utf8');
const DOCS = [
  'README.md',
  'README.en.md',
  'AGENTS.md',
  'SKILL.md',
  'formal/README.md',
  'formal/README.en.md',
  'formal/examples/README.md',
  'formal/examples/README.en.md',
  'references/invariant-design.md',
  'references/invariant-design.en.md',
  'references/formal-modeling.md',
  'references/formal-modeling.en.md',
  'references/counterexample.md',
  'references/counterexample.en.md',
  'references/concept.md',
  'references/guide.md',
  'references/guide.en.md',
  'references/concept.en.md',
  'references/terms.md',
  'references/terms.en.md',
];
const bare = s => s.replace(/```[\s\S]*?```/g, ''),
  headings = s => [...bare(s).matchAll(/^(#{1,6}) (.+)$/gm)];
const slug = h =>
  h
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\- _]/gu, '')
    .replaceAll(' ', '-');

test('リポジトリの中へのリンクが切れていない', () => {
  for (const doc of DOCS)
    for (const [, link] of bare(read(doc)).matchAll(/(?:\]\(|(?:src|href|srcset)=")([^)"\s]+)/g)) {
      if (/^https?:/.test(link)) continue;
      const [file, anchor] = link.split('#'),
        target = file ? join(dirname(doc), file) : doc;
      assert.ok(existsSync(join(root, target)), `${doc}: ${link}`);
      if (anchor)
        assert.ok(
          headings(read(target)).some(h => slug(h[2]) === decodeURIComponent(anchor)),
          `${doc}: ${link}`,
        );
    }
});

test('日英のクイックスタートから、Quint の反例と同じ順序の図を開ける', () => {
  const page = read('docs/index.html');
  const trace = JSON.parse(read('examples/stock.itf.json'));
  assert.equal(trace['#meta'].status, 'violation');
  assert.ok(page.includes('id="quint"'));
  const steps = JSON.parse(page.match(/<script id="stock-trace" type="application\/json">(.+)<\/script>/)[1]);
  // 解説と実際の反例を揃える / Keep the descriptions in sync with the trace.
  assert.deepEqual(steps, [
    { last: 'B1', stock: 2, sold: 0 },
    { last: 'A1', stock: 2, sold: 0 },
    { last: 'B2', stock: 1, sold: 1 },
    { last: 'A2', stock: 1, sold: 2 },
  ]);
  const order = steps.map(s => s.last);
  assert.deepEqual(
    order,
    trace.states.slice(1).map(s => s.last),
  );
  for (const [lang, suffix] of [
    ['ja', ''],
    ['en', '.en'],
  ]) {
    const readme = read('README' + suffix + '.md');
    const quick = readme.split(/^## (?:クイックスタート|Quick start)$/m)[1].split(/^## /m)[0];
    assert.ok(quick.includes('?lang=' + lang + '#quint'));
    const file = 'stock-race' + suffix + '.html';
    assert.ok(page.includes('href="' + file + '"'));
    const { at } = JSON.parse(read('docs/' + file).match(/^const PICK = (.+);$/m)[1]);
    assert.equal(at.order, order.slice(0, -1).join(' '));
    for (const preset of at.presets) {
      assert.ok(quick.includes(preset.name[lang]));
      assert.ok(page.includes(preset.name[lang]));
    }
    assert.deepEqual(
      at.presets.map(p => p.order),
      [at.order, order.join(' ')],
    );
  }
});

test('日本語版と英語版の、見出しの数と深さが揃っている', () => {
  for (const [ja, en] of [
    ['README.md', 'README.en.md'],
    ['formal/README.md', 'formal/README.en.md'],
    ['formal/examples/README.md', 'formal/examples/README.en.md'],
    ['references/invariant-design.md', 'references/invariant-design.en.md'],
    ['references/formal-modeling.md', 'references/formal-modeling.en.md'],
    ['references/counterexample.md', 'references/counterexample.en.md'],
    ['references/concept.md', 'references/concept.en.md'],
    ['references/terms.md', 'references/terms.en.md'],
    ['references/guide.md', 'references/guide.en.md'],
  ])
    assert.deepEqual(
      headings(read(en)).map(h => h[1]),
      headings(read(ja)).map(h => h[1]),
      en,
    );
});

test('SKILL.md が、Agent Skills の制約を満たす', () => {
  // https://agentskills.io/specification （2026-12-17 に確認）
  const meta = Object.fromEntries(
    [
      ...read('SKILL.md')
        .split('---')[1]
        .matchAll(/^([\w-]+): (.*)$/gm),
    ].map(m => [m[1], m[2]]),
  );
  assert.match(meta.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.ok(meta.name.length <= 64 && meta.description.length <= 1024 && meta.compatibility.length <= 500);
  assert.equal(JSON.parse(read('.claude-plugin/marketplace.json')).plugins[0].name, meta.name);
  assert.ok(
    Object.keys(meta).every(k =>
      ['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'].includes(k),
    ),
  );
  assert.ok(read('SKILL.md').split('\n').length < 500);
});

test('SKILL.md と AGENTS.md が挙げるファイルがある', () => {
  for (const doc of ['SKILL.md', 'AGENTS.md'])
    for (const [, path] of read(doc).matchAll(/`((?:references|examples|scripts|assets|docs|tests)\/[\w.\-/]+)`/g))
      assert.ok(existsSync(join(root, path)), `${doc}: ${path}`);
});

test('例に、実在の場所や顧客をうかがわせるURLがない', () => {
  for (const name of ['order-status', 'price-cache', 'photo-share', 'stock', 'stock.en'])
    assert.doesNotMatch(read(`examples/${name}.model.mjs`), /https?:\/\//, basename(name));
});

test('--agent で選べる名前が、どの説明にも載っている', () => {
  for (const name of Object.keys(AGENTS)) {
    for (const doc of ['README.md', 'README.en.md', 'SKILL.md', 'scripts/walkthrough.mjs'])
      assert.match(read(doc), new RegExp(`\\b${name}\\b`), `${doc}: ${name}`);
    for (const doc of ['references/guide.md', 'references/guide.en.md'])
      assert.ok(read(doc).includes(`\n| \`${name}\` |`), `${doc}: ${name}`);
  }
});
