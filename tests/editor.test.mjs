// ブラウザの代わりに、編集欄と保存先を用意する / Stand-ins for the editor and file server
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { patchLayout } from '../assets/layout.mjs';
import { root } from './helpers.mjs';

const read = (...p) => readFileSync(join(root, ...p), 'utf8');
const source = read('examples', 'stock.model.mjs');
const scripts = read('assets', 'editor.js') + '\n' + read('assets', 'local.js');

function page(save, draft = null) {
  const elements = {},
    timers = new Map(),
    element = () => ({
      setAttribute() {},
      append() {},
      replaceChildren(...children) {
        this.children = children;
      },
    });
  const { model, figure, undo } = runInNewContext(
    scripts +
      `
      file = new FileModel('stock', KIT.examples.stock, 'first');
      figure = Object.assign(Object.create(LocalFigure.prototype), {
        model: file, area: {}, frame: {}, draw() {}, render() {},
      });
      ({ model: file, figure, undo: Chat.prototype.undo });
    `,
    {
      KIT: { examples: { stock: source }, patchLayout },
      document: {
        createElement: element,
        getElementById: id => (elements[id] ??= element()),
        body: { appendChild() {} },
      },
      location: { hash: '' },
      URLSearchParams,
      localStorage: { getItem: () => draft },
      addEventListener() {},
      setTimeout(fn, ms) {
        const id = { fn };
        timers.set(id, ms);
        return id;
      },
      clearTimeout(id) {
        timers.delete(id);
      },
      fetch: async (path, options) => {
        if (path === '/api/events') return new Promise(() => {});
        const reply = await save(JSON.parse(options.body));
        return { status: reply.status, json: async () => reply };
      },
    },
  );
  return { model, figure, elements, undo, timers };
}

const move = x => ({ nodes: { db: { x } }, edges: {} });

test('チェック欄の印に、表示中のシナリオの不整合を丸めずに合計する', () => {
  const { figure } = page();
  figure.lang = 'ja';
  figure.mark = {};
  figure.report = { replaceChildren() {} };
  figure.badge = { classList: { toggle() {} } };
  const scenarios = [2_120_572_665_910_728_000n, 4, 10].map(bad => ({ multi: true, total: bad, bad, outcomes: [] }));
  figure.tell({ errors: [], warns: [], scenarios, shown: [0, 1] });
  assert.equal(figure.badge.textContent, '2,120,572,665,910,728,004');
});

test('古い図を動かしても、書きかけのコードや作業中のエージェントの変更を消さない', () => {
  const { model, figure } = page();
  figure.frame.source = source;
  const unfinished = source + '\n{';
  model.update(unfinished);
  figure.adjust(move(600));
  assert.equal(model.src, unfinished);
  model.update(source);
  figure.area.readOnly = true;
  figure.adjust(move(610));
  assert.equal(model.src, source);
});

test('同じ図で続けて動かし、元のレイアウトまで戻せる', () => {
  const { model, figure } = page();
  figure.frame.source = source;
  figure.adjust(move(600));
  figure.adjust(move(610));
  assert.equal(model.src, source.replace('x: 420', 'x: 610'));
  figure.adjust({ nodes: {}, edges: {} });
  assert.equal(model.src, source);
});

test('下書きのある図を続けて動かしても、下書きが残る', () => {
  const draft = source + '// 下書き\n',
    { model, figure } = page(null, draft);
  figure.adjust(move(600));
  figure.adjust(move(610));
  assert.equal(model.src, draft.replace('x: 420', 'x: 610'));
  assert.ok(!figure.quiet, '下書きを反映した図に描き直す');
});

test('保存中に元の内容に戻したときも、最後の変更まで保存を待つ', async () => {
  const pending = Promise.withResolvers(),
    writes = [],
    { model } = page(data => {
      writes.push([data.src, data.base]);
      return writes.length === 1 ? pending.promise : { status: 200, hash: 'third' };
    });
  model.update('変更');
  const first = model.push();
  model.update(source);
  const last = model.push();
  pending.resolve({ status: 200, hash: 'second' });
  await last;
  assert.deepEqual(writes, [
    ['変更', 'first'],
    [source, 'second'],
  ]);
  await first;
  assert.equal(model.saved, source);
  assert.equal(model.hash, 'third');
});

test('競合後の上書きは、確認した時点のファイルに対して行う', async () => {
  const writes = [],
    { model, elements } = page(data => {
      writes.push(data);
      return { status: 200, hash: 'third' };
    });
  model.update('変更');
  model.take('外での変更', 'second');
  model.update(source);
  elements.notice.children.at(-1).onclick();
  await model.push();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].base, 'second');
  assert.ok(!writes[0].force);
  assert.equal(model.saved, source);
});

test('取り消しの再確認では対象の版を更新し、5秒たつと確認をやり直す', async () => {
  const requests = [];
  const { undo, timers } = page(data => {
    requests.push(data);
    return { status: 409, hash: 'v' + requests.length };
  });
  const button = undo({ id: 7 });
  await button.onclick();
  assert.match(button.textContent, /その後の変更/);
  await button.onclick();
  assert.match(button.textContent, /また変わった/);
  await button.onclick();
  assert.deepEqual(requests, [{ id: 7 }, { id: 7, base: 'v1' }, { id: 7, base: 'v2' }]);
  assert.deepEqual([...timers.values()], [5000]);
  const [timer] = timers.keys();
  timer.fn();
  assert.equal(button.textContent, 'この変更を取り消す');
  await button.onclick();
  assert.deepEqual(requests.at(-1), { id: 7 });
});

test('取り消しを続けて押しても、保存待ちの間に出た警告への同意にしない', async () => {
  const sent = Promise.withResolvers(),
    reply = Promise.withResolvers(),
    saved = Promise.withResolvers(),
    requests = [];
  const { model, undo } = page(data => {
    requests.push(data);
    sent.resolve();
    return reply.promise;
  });
  const button = undo({ id: 7 });
  const first = button.onclick();
  await sent.promise;
  model.push = () => saved.promise;
  const second = button.onclick();
  reply.resolve({ status: 409, hash: 'later' });
  await first;
  saved.resolve(true);
  await second;
  assert.deepEqual(requests, [{ id: 7 }]);
});

test('保存の応答より先にファイルが元の内容に戻っても、競合に気付く', async () => {
  const pending = Promise.withResolvers(),
    { model } = page(() => pending.promise);
  model.update('変更');
  const saved = model.push();
  model.take(source, 'first');
  pending.resolve({ status: 200, hash: 'second' });
  assert.equal(await saved, false);
  assert.equal(model.clash, true);
  assert.equal(model.src, '変更');
});

test('接続し直しても、外で変わっていなければ保存を続ける', async () => {
  const { model } = page(() => ({ status: 200, hash: 'second' }));
  model.update('変更');
  model.take(source, 'first');
  assert.equal(await model.push(), true);
  assert.equal(model.saved, '変更');
});

test('切断中の保存が届いていなくても、同じファイルへの再接続で競合扱いにしない', async () => {
  let offline = true;
  const { model } = page(() => {
    if (offline) throw new Error('offline');
    return { status: 200, hash: 'second' };
  });
  model.update('変更');
  assert.equal(await model.push(), false);
  offline = false;
  model.take(source, 'first');
  assert.equal(await model.push(), true);
  assert.equal(model.saved, '変更');
});

test('保存に失敗したり競合したりしたら、HTMLの書き出しには進まない', async () => {
  for (const reply of [{ status: 400 }, { status: 409, src: '別の内容', hash: 'second' }]) {
    const { model, elements, figure } = page(() => reply);
    figure.html = () => assert.fail('未保存のまま書き出そうとした');
    model.update('変更');
    await elements.html.onclick();
    assert.notEqual(model.saved, model.src);
  }
});

test('保存の応答が途切れ、元に戻したときも、保存済みか確かめ直す', async () => {
  const writes = [],
    { model } = page(data => {
      writes.push(data.src);
      if (writes.length === 1) throw new Error('offline');
      return { status: 409, src: '変更', hash: 'second' };
    });
  model.update('変更');
  assert.equal(await model.push(), false);
  model.update(source);
  assert.equal(await model.push(), false);
  assert.deepEqual(writes, ['変更', source]);
  assert.equal(model.clash, true);
});
