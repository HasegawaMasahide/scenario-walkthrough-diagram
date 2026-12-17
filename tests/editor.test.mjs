// ブラウザの代わりに、編集欄と保存先を用意する / Stand-ins for the editor and file server
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { lineOf, patchLayout, patchText } from '../assets/source.mjs';
import { root } from './helpers.mjs';

const read = (...p) => readFileSync(join(root, ...p), 'utf8');
const source = read('examples', 'stock.model.mjs');
const scripts = read('assets', 'editor.js') + '\n' + read('assets', 'local.js');

/** open は、編集欄を開いているか。開いていれば、図の上でテキストも直せる */
function page(save, draft = null, open = false) {
  const elements = {},
    element = () => ({
      setAttribute() {},
      append() {},
      replaceChildren(...children) {
        this.children = children;
      },
    });
  const { model, figure } = runInNewContext(
    scripts +
      `
      file = new FileModel('stock', KIT.examples.stock, 'first');
      figure = Object.assign(Object.create(Figure.prototype), {
        model: file, area: {}, frame: { contentWindow: { postMessage() {} } }, pane: { hidden: ${!open} },
        past: [], paused: null, broken: null, good: {}, drawn: 0,
        draw() {}, words() {}, jump(line) { this.at = line; }, render() { this.drawn++; }, run() { this.render(); },
      });
      ({ model: file, figure });
    `,
    {
      KIT: { examples: { stock: source }, patchLayout, patchText, lineOf },
      document: {
        createElement: element,
        getElementById: id => (elements[id] ??= element()),
        body: { appendChild() {} },
      },
      location: { hash: '' },
      URLSearchParams,
      localStorage: { getItem: () => draft },
      addEventListener() {},
      setTimeout() {},
      clearTimeout() {},
      fetch: async (path, options) => {
        if (path === '/api/events') return new Promise(() => {});
        const reply = await save(JSON.parse(options.body));
        return { status: reply.status, json: async () => reply };
      },
    },
  );
  return { model, figure, elements };
}

const move = x => ({ nodes: { db: { x } }, edges: {} });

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
  assert.notEqual(figure.frame.now, model.src, '下書きを反映した図に描き直す');
});

/** 編集欄を開き、図が今のコードを見せている状態 */
function opened(src = source) {
  const { model, figure } = page(null, null, true);
  model.src = src;
  Object.assign(figure.frame, { source: src, now: src });
  return { model, figure };
}
const label = value => ({ text: { path: ['nodes', 'db', 'label'], lang: 'ja', value } });

test('図の上での移動とテキストの変更を、新しいものから順に戻せる', () => {
  const { model, figure } = opened();
  figure.adjust(move(600));
  const moved = model.src;
  figure.direct(label('倉庫'));
  assert.equal(model.src, source.replace('x: 420', 'x: 600').replace('在庫DB', '倉庫'));
  figure.adjust(move(610));
  assert.equal(model.src, source.replace('x: 420', 'x: 610').replace('在庫DB', '倉庫'), '直したテキストを消さない');
  assert.equal(figure.drawn, 0, '図はもう新しい内容を見せている');
  const back = () => {
    figure.direct({ undo: true });
    // 戻した後は、図が描き直される
    Object.assign(figure.frame, { source: model.src, now: model.src });
  };
  back();
  back();
  assert.equal(model.src, moved);
  back();
  assert.equal(model.src, source);
  back();
  assert.equal(model.src, source);
});

test('図が古い間、エラーの間、作業中は、図の上での編集を受け付けない', () => {
  for (const stop of [
    ({ model }) => (model.src += '\n// 書きかけ'),
    ({ model, figure }) => (figure.broken = model.src),
    ({ figure }) => (figure.paused = 'busy'),
  ]) {
    const it = opened();
    stop(it);
    const { src } = it.model;
    it.figure.adjust(move(600));
    it.figure.direct(label('倉庫'));
    it.figure.direct({ undo: true });
    assert.equal(it.model.src, src);
  }
});

test('後からコードを直したら、図での編集だけを戻すことはしない', () => {
  const { model, figure } = opened();
  figure.adjust(move(600));
  model.src += '\n// 後から';
  Object.assign(figure.frame, { source: model.src, now: model.src });
  figure.direct({ undo: true });
  assert.ok(model.src.endsWith('// 後から') && model.src.includes('x: 600'));
});

test('書き戻せない値は、図を元に戻して、コードの行を見せる', () => {
  const src = source.replace("label: '在庫DB'", 'label: NAME');
  const { model, figure } = opened(src);
  figure.direct(label('倉庫'));
  assert.equal(model.src, src);
  assert.equal(figure.drawn, 1);
  assert.ok(src.split('\n')[figure.at - 1].includes('label: NAME'));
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
