// モデルのファイル。外での変更に気付き、改行の種類を保って書き戻す / The model file: notices outside changes and keeps its line endings
import { createHash } from 'node:crypto';
import { readFileSync, unwatchFile, watchFile, writeFileSync } from 'node:fs';

const plain = s => s.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

/** 外で変わったら onChange を呼ぶ。src は、改行を \n に揃えた中身 */
export function openDocument(path, onChange) {
  const load = () => {
    const raw = readFileSync(path, 'utf8');
    return { src: plain(raw), bom: raw.startsWith('\uFEFF'), crlf: /\r\n/.test(raw) };
  };
  let now = load();
  const doc = {
    get src() {
      return now.src;
    },
    get hash() {
      return createHash('sha256').update(now.src).digest('hex').slice(0, 16);
    },
    save(text) {
      const src = plain(text);
      writeFileSync(path, (now.bom ? '\uFEFF' : '') + (now.crlf ? src.replace(/\n/g, '\r\n') : src));
      now = { ...now, src };
    },
    /** ファイルを読み直す */
    refresh() {
      let next;
      try {
        next = load();
      } catch {
        return;
      }
      const changed = next.src !== now.src;
      now = next;
      if (changed) onChange(doc);
    },
    close: () => unwatchFile(path),
  };
  watchFile(path, { interval: 300 }, doc.refresh);
  return doc;
}

/** 変わった範囲を、新しいほうの行番号で返す */
export function changedLines(before, after) {
  const x = before.split('\n');
  const y = after.split('\n');
  let head = 0;
  let tail = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) head++;
  while (tail < x.length - head && tail < y.length - head && x.at(-1 - tail) === y.at(-1 - tail)) tail++;
  return [head + 1, Math.max(head + 1, y.length - tail)];
}

/** 変わった行を、diff -u と同じ形で返す。around は、前後に付ける行の数。変わっていなければ空 */
export function diff(before, after, around = 2) {
  const x = before.split('\n');
  const y = after.split('\n');
  let head = 0;
  let tail = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) head++;
  while (tail < x.length - head && tail < y.length - head && x.at(-1 - tail) === y.at(-1 - tail)) tail++;
  const a = x.slice(head, x.length - tail);
  const b = y.slice(head, y.length - tail);
  // 残す行が最も多くなる組を、後ろから求める。大きすぎるときは、まとめて置き換えたものとして扱う
  const big = a.length * b.length > 4e6;
  const keep = big ? null : Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  if (keep)
    for (let i = a.length - 1; i >= 0; i--)
      for (let j = b.length - 1; j >= 0; j--)
        keep[i][j] = a[i] === b[j] ? keep[i + 1][j + 1] + 1 : Math.max(keep[i + 1][j], keep[i][j + 1]);
  const rows = x.slice(0, head).map(l => [' ', l]);
  for (let i = 0, j = 0; i < a.length || j < b.length;)
    if (keep && i < a.length && j < b.length && a[i] === b[j]) {
      rows.push([' ', a[i++]]);
      j++;
    } else if (i < a.length && (j === b.length || !keep || keep[i + 1][j] >= keep[i][j + 1])) rows.push(['-', a[i++]]);
    else rows.push(['+', b[j++]]);
  rows.push(...x.slice(x.length - tail).map(l => [' ', l]));

  const near = rows.map(() => false);
  rows.forEach(([mark], i) => mark !== ' ' && near.fill(true, Math.max(0, i - around), i + around + 1));
  const out = [];
  let [from, to] = [1, 1];
  rows.forEach(([mark, text], i) => {
    if (near[i]) {
      if (!near[i - 1]) {
        const end = near.indexOf(false, i);
        const part = rows.slice(i, end < 0 ? undefined : end);
        const size = skip => part.filter(([m]) => m !== skip).length;
        const range = (at, n) => `${n ? at : at - 1},${n}`;
        out.push(`@@ -${range(from, size('+'))} +${range(to, size('-'))} @@`);
      }
      out.push(mark + text);
    }
    if (mark !== '+') from++;
    if (mark !== '-') to++;
  });
  return out.join('\n');
}
