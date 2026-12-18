// FileModel と競合ボタンをそのまま使い、通信と画面だけを置き換える。
// Exercise FileModel and the conflict buttons with controlled I/O and no timers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';

const source = name => readFileSync(new URL(`../../assets/${name}.js`, import.meta.url), 'utf8');
const script = new Script(
  [source('editor'), source('local'), "file = new FileModel('test', 'base', 'hash-base');"].join('\n'),
);
const hash = value => 'hash-' + value;

async function replay({ draft, event, before, choice, after }) {
  const pending = Promise.withResolvers(),
    writes = [],
    notice = {
      replaceChildren(...children) {
        this.children = children;
      },
    };
  let disk = 'base';
  const response = (status, src = disk, busy = false) => ({
    status,
    json: async () => ({ src, hash: hash(src), busy }),
  });
  const file = script.runInNewContext({
    KIT: { examples: {} },
    document: {
      createElement: () => ({ setAttribute() {}, append() {} }),
      getElementById: id => (id === 'notice' ? notice : {}),
      body: { appendChild() {} },
    },
    location: { hash: '' },
    URLSearchParams,
    addEventListener() {},
    setTimeout() {},
    clearTimeout() {},
    async fetch(path, options) {
      if (path === '/api/events') return new Promise(() => {});
      const data = JSON.parse(options.body);
      writes.push({ path, method: options.method, ...data });
      if (writes.length === 1) return pending.promise;
      if (data.base !== hash(disk)) return response(409);
      disk = data.src;
      return response(200);
    },
  });

  function check(expected, ok) {
    assert.equal(ok, expected.phase === 'saved');
    assert.equal(!!file.clash, expected.phase === 'conflict');
    assert.equal(file.src, expected.page);
    assert.equal(disk, expected.disk);
    assert.deepEqual(
      writes,
      expected.bases.map((base, i) => ({
        path: '/api/model',
        method: 'PUT',
        src: i === 0 ? 'first' : draft,
        base: hash(base),
      })),
    );
    if (ok) {
      assert.equal(file.saved, disk);
      assert.equal(file.hash, hash(disk));
    }
  }

  file.update('first');
  const push = file.push();
  if (draft !== 'first') file.update(draft);
  const joined = file.push();
  disk = event.disk;
  if (event.kind === 'notice') file.take(disk, hash(disk));
  if (event.kind === 'offline' || event.kind === 'lost') pending.reject(new Error('offline'));
  else if (event.kind === 'busy' || event.kind === 'conflict')
    pending.resolve(response(409, disk, event.kind === 'busy'));
  else pending.resolve(response(200, 'first'));
  check(before, await joined);
  assert.equal(await push, await joined);

  if (choice === 'race') disk = 'newer';
  if (choice === 'theirs') notice.children[1].onclick();
  if (choice === 'mine' || choice === 'race') notice.children[2].onclick();
  check(after, await file.push());
}

export async function verify({ rows }) {
  assert.equal(rows.length, 66);
  for (const row of rows) {
    try {
      await replay(row);
    } catch (cause) {
      throw new Error(`editor ${JSON.stringify(row)}`, { cause });
    }
  }
  console.log('editor', rows.length, 'save and conflict traces');
}
