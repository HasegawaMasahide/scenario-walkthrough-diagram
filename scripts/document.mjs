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
