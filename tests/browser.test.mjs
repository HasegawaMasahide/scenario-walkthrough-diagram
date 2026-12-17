// 画面の動き。Chrome か Edge が要る / What happens on screen. Needs Chrome or Edge
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { pathToFileURL } from 'node:url';
import { chrome, launch, until } from './browser.mjs';
import { cli, command, editor, root, workspace } from './helpers.mjs';

const read = path => readFileSync(path, 'utf8');
// 手元に Chrome がなければ飛ばす。自動実行では、飛ばさずに失敗させる
const skip = !chrome && !process.env.CI && 'Chrome が見つからない。環境変数 CHROME で場所を指定できる';
let browser;
before(async () => {
  if (!skip) browser = await launch();
});
after(() => browser?.close());

/** 画面の試験。終わったときに、画面でエラーが起きていないことも確かめる */
const screen = (name, body) =>
  test(name, { skip, timeout: 120000 }, async t => {
    const pages = [];
    await body(t, async (url, size) => {
      const page = await browser.open(url, size);
      pages.push(page);
      return page;
    });
    for (const page of pages) {
      assert.deepEqual(page.errors, []);
      await page.close();
    }
  });
/** ライブエディターを起動し、本物の画面で開く */
async function desk(t, open, { example, args = ['--agent', 'no-such-command'], change = s => s } = {}) {
  const { dir, model } = workspace(t, example);
  writeFileSync(model, change(read(model)));
  // チェックは、本物の画面が答える
  const server = await editor(t, model, typeof args === 'function' ? args(dir) : args, { answer: null });
  const page = await open(`${server.base}/#k=${server.key}`);
  await page.place.figure('#stage svg');
  return { page, server, model, src: () => read(model) };
}
/** 変わった行を、[前, 後] で返す */
const changes = (before, after) => {
  const [a, b] = [before, after].map(s => s.split('\n'));
  assert.equal(a.length, b.length);
  return a.flatMap((l, i) => (l === b[i] ? [] : [[l.trim(), b[i].trim()]]));
};
const shown = (page, text) => page.inside(t => document.querySelector('#stage').textContent.includes(t), text);
const writing = page => page.inside(() => document.querySelector('textarea.write')?.value ?? null);
async function rewrite(page, at, text, key = 'Enter') {
  await page.click(at, 2);
  await until(async () => (await writing(page)) != null, '入力欄');
  await page.type(text);
  await page.key(key);
}

screen('図の上で、ノードを動かし、テキストを直し、新しいものから順に戻せる', async (t, open) => {
  const { page, src } = await desk(t, open, { example: 'stock' });
  const first = src();
  await page.drag(await page.place.figure('[data-grip="nodes:shopA"]'), 0, 60);
  await until(() => src() !== first, '移動の保存');
  const moved = src();
  assert.match(changes(first, moved).join(), /shopA.*y: 80.*y: 1\d0/);

  // 入力した文字で、タスクは進まない
  await rewrite(page, await page.place.figure('[data-grip="nodes:db"]'), "倉庫の'A'");
  await until(() => src() !== moved, 'テキストの保存');
  assert.deepEqual(
    changes(moved, src()).map(([, l]) => l),
    ["db: { label: '倉庫の\\'A\\'', x: 420, y: 170 },"],
  );
  assert.ok(await shown(page, "倉庫の'A'"));

  const undo = async () => page.click(await page.place.figure('#adjust button:not(:disabled)', '編集を1つ戻す'));
  await undo();
  await until(() => src() === moved, '1つ戻す');
  await undo();
  await until(() => src() === first, 'もう1つ戻す');
});

screen('Escと変換中のEnterでは確定せず、関数で書かれたテキストはコードを開く', async (t, open) => {
  const { page, src } = await desk(t, open);
  const first = src();
  const db = () => page.place.figure('[data-grip="nodes:db"]');
  await rewrite(page, await db(), '消える', 'Escape');
  assert.equal(await writing(page), null);
  await page.click(await db(), 2);
  await page.type('変換中');
  await page.inside(() =>
    document
      .querySelector('textarea.write')
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true }),
      ),
  );
  assert.equal(await writing(page), '変換中');
  await page.key('Escape');

  await page.click(await page.place.figure('.words .code'), 2);
  const line = await until(
    () =>
      page.run(() => {
        const a = document.querySelector('.code textarea');
        return a.selectionStart !== a.selectionEnd && a.value.slice(a.selectionStart, a.selectionEnd);
      }),
    'コードの行',
  );
  assert.match(line, /text: s =>/);
  assert.equal(src(), first);
});

screen('エージェントの作業中と、コードにエラーがある間は、図の上で編集できない', async (t, open) => {
  const { page, server, model, src } = await desk(t, open, {
    example: 'stock',
    args: dir => ['--agent', 'claude', '--command', command(dir, 'fake-claude.mjs')],
  });
  const handles = () => page.inside(() => document.querySelectorAll('[data-grip],[data-text]').length);
  assert.ok(await handles());
  const long = server.talk('長い');
  await until(async () => !(await handles()), '作業中');
  await server.call('POST', 'stop');
  await long;
  await until(handles, '作業の終わり');
  writeFileSync(model, src().replace("edge: 'a'", "edge: 'zz'"));
  await until(() => page.inside(() => document.querySelector('#adjust').textContent.includes('エラー')), 'エラー');
  assert.equal(await handles(), 0);
});

screen('入力中に「終わる」を押しても、保存してから終わる', async (t, open) => {
  const { page, server, src } = await desk(t, open, { example: 'stock' });
  await page.click(await page.place.figure('[data-grip="nodes:db"]'), 2);
  await until(async () => (await writing(page)) != null, '入力欄');
  await page.type('最後');
  await page.click(await page.place.page('#quit'));
  assert.equal(await server.closed, 0);
  assert.match(src(), /label: '最後'/);
  await until(() => page.run(() => document.querySelector('#saved').textContent.includes('終わった')), '終わりの表示');
});

screen('図で選んだ言語は、モデルを直しても保つ。訳が漏れたら、切り替えを出さない', async (t, open) => {
  const { page, model, src } = await desk(t, open);
  await page.click(await page.place.figure('#langs button'));
  await until(() => shown(page, 'Browser'), '英語');
  writeFileSync(model, src().replace("en: 'Browser'", "en: 'Web browser'"));
  await until(() => shown(page, 'Web browser'), '直した英語');
  writeFileSync(model, src().replace("en: 'Web browser'", "en: 'ブラウザ'"));
  await until(() => page.inside(() => !document.querySelector('#langs button')), '切り替えが消える');
  assert.ok(await shown(page, 'APIサーバー'));
});

screen('書き出したHTMLは、どの例も最後まで進められ、図の上では編集できない', async (t, open) => {
  for (const name of ['price-cache', 'order-status', 'photo-share', 'stock', 'stock.en']) {
    const { dir, model } = workspace(t, name);
    assert.equal(cli('build', model, join(dir, 'out.html')).status, 0);
    const page = await open(pathToFileURL(join(dir, 'out.html')).href);
    await page.place.page('#stage svg');
    const result = await page.run(async () => {
      const all = s => [...document.querySelectorAll(s)];
      const wait = () => new Promise(done => requestAnimationFrame(done));
      const out = { ends: [], same: true };
      for (let i = 0; i < Math.max(1, all('#scenarios button').length); i++) {
        all('#scenarios button')[i]?.click();
        for (const b of [0, 1, 2]) all('#modes button')[b].click();
        all('#modes button')[0].click();
        for (let n = 0; n < 100; n++) {
          const next = all('.lane header button:not(:disabled),#next:not(:disabled)')[0];
          if (!next) break;
          next.click();
          // 構成図とシーケンス図で、進めた位置が変わらない
          const at = document.querySelector('#panel').textContent + document.querySelector('#info').textContent;
          document.querySelector('#views button')?.click();
          out.same &&=
            at === document.querySelector('#panel').textContent + document.querySelector('#info').textContent;
          document.querySelector('#views button')?.click();
        }
        out.ends.push(all('.lane header button,#next').every(b => b.disabled));
      }
      document.querySelector('h1').dispatchEvent(new MouseEvent('click', { detail: 2, bubbles: true }));
      postMessage({ walkthroughState: { edit: 'on', undo: false } }, '*');
      await wait();
      await wait();
      out.editable = all('[data-text],.words,textarea.write').length;
      return out;
    });
    assert.ok(result.ends.length && result.ends.every(Boolean), `${name}: 最後まで進む`);
    assert.ok(result.same, `${name}: 位置`);
    assert.equal(result.editable, 0, name);
  }
});

screen('デモページは、編集欄を開いている間だけ、図の上で編集できる', async (t, open) => {
  const page = await open(pathToFileURL(join(root, 'docs', 'index.html')).href + '?lang=ja', { height: 1000 });
  const tagged = () => page.inside(() => document.querySelectorAll('[data-text]').length);
  await page.place.figure('#stage svg');
  assert.equal(await tagged(), 0);
  await page.click(await page.place.page('.figure .edit'));
  await until(tagged, '編集できる印');
  await page.click(await page.place.page('.figure .edit'));
  await until(async () => !(await tagged()), '閲覧に戻る');
});
