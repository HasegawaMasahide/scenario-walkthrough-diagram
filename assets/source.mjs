// モデルの文章の読み取りと書き戻し。変わった値だけを書き換え、コメントや整形は変えない
// Reads the text of a model and writes values back, leaving comments and formatting as they are

export const literal = v => (Array.isArray(v) ? `[${v.join(', ')}]` : typeof v === 'string' ? `'${v}'` : String(v));

/** 文章の中で、値がどこに書かれているかを調べる。path は ['nodes', 'web', 'label'] や ['scenarios', 0, 'name'] の形 */
export function outline(src) {
  const seen = new Map();
  // 文字列か注釈の始まりなら、その終わりの次の位置を返す
  const pass = i => {
    const c = src[i];
    const d = src[i + 1];
    let j = i + 1;
    if (c === '/' && d === '/') return (j = src.indexOf('\n', i)) < 0 ? src.length : j;
    if (c === '/' && d === '*') return (j = src.indexOf('*/', i + 2)) < 0 ? src.length : j + 2;
    if (!'\'"`'.includes(c)) return i;
    for (; j < src.length && src[j] !== c; j++)
      if (src[j] === '\\') j++;
      else if (c === '`' && src[j] === '$' && src[j + 1] === '{') j = close(j + 1) - 1;
    return j + 1;
  };
  const step = i => {
    const j = pass(i);
    return j !== i ? j : '([{'.includes(src[i]) ? close(i) : i + 1;
  };
  const close = i => {
    for (let j = i + 1; j < src.length; j = step(j)) if (')]}'.includes(src[j])) return j + 1;
    throw new Error('unclosed');
  };
  /** from から始まる値の範囲。後ろの空白と注釈は含めない */
  const value = (from, end) => {
    let next = from;
    let to = from;
    while (next < end && src[next] !== ',') {
      const j = step(next);
      if (!/\s/.test(src[next]) && !/^\/[/*]/.test(src.slice(next, next + 2))) to = j;
      next = j;
    }
    return { from, to, next };
  };
  /** 括弧の中を、値ごとに分ける。オブジェクトなら名前、配列なら番号で引ける */
  const parts = open => {
    if (seen.has(open)) return seen.get(open);
    const out = {};
    const end = close(open) - 1;
    const list = src[open] === '[';
    for (let j = open + 1, n = 0; j < end;) {
      if (/[\s,]/.test(src[j])) {
        j++;
        continue;
      }
      if (/^\/[/*]/.test(src.slice(j, j + 2))) {
        j = pass(j);
        continue;
      }
      // 展開（...）の後は、番号が分からない
      if (list && src.startsWith('...', j)) break;
      const m = list
        ? null
        : /^(?:([\p{L}_$][\p{L}\p{N}_$]*)|'([^'\\]*)'|"([^"\\]*)"|(\d+))\s*:\s*/u.exec(src.slice(j, j + 200));
      const v = value(j + (m?.[0].length ?? 0), end);
      if (list) out[n++] = v;
      else if (m) out[m[1] ?? m[2] ?? m[3] ?? m[4]] = v;
      j = Math.max(v.next, j + 1);
    }
    seen.set(open, out);
    return out;
  };
  const child = (at, key) =>
    '{['.includes(src[at.from]) && close(at.from) === at.to && Object.hasOwn(parts(at.from), key)
      ? parts(at.from)[key]
      : null;
  const top = () => {
    const m = /^(?:export default|return) *\{/m.exec(src);
    const from = m.index + m[0].length - 1;
    return { from, to: close(from) };
  };
  /** たどれたところまでの範囲を、外側から順に返す */
  const walk = path => {
    const all = [top()];
    for (const key of path) {
      const next = child(all.at(-1), key);
      if (!next) break;
      all.push(next);
    }
    return all;
  };
  const guard = f => {
    try {
      return f();
    } catch {
      return null;
    }
  };
  return {
    /** 値の範囲。場所が分からなければ null */
    find: path => guard(() => (walk(path).length > path.length ? walk(path).at(-1) : null)),
    /** 波括弧の中の、名前ごとの範囲 */
    members: at => guard(() => (src[at.from] === '{' ? parts(at.from) : null)),
    /** そのまま書かれた文字列の範囲。{ ja, en } なら lang のほう。関数や変数、式なら null */
    text: (path, lang) =>
      guard(() => {
        const all = walk(path);
        let at = all.length > path.length ? all.at(-1) : null;
        if (at && src[at.from] === '{') at = child(at, lang);
        if (!at || !'\'"`'.includes(src[at.from]) || pass(at.from) !== at.to) return null;
        const inner = src.slice(at.from + 1, at.to - 1);
        return src[at.from] === '`' && /(?:^|[^\\])(?:\\\\)*\$\{/.test(inner) ? null : at;
      }),
    /** 値が書かれている行の番号。場所が分からなければ、たどれたところまでの行 */
    line: path => src.slice(0, guard(() => walk(path).at(-1).from) ?? 0).split('\n').length,
  };
}

const splice = (src, edits) =>
  edits.sort((a, b) => b.from - a.from).reduce((s, e) => s.slice(0, e.from) + e.text + s.slice(e.to), src);

/** 動かしたレイアウトを書き戻す。場所が分からない書き方があれば null */
export function patchLayout(src, layout) {
  const model = outline(src);
  const edits = [];
  for (const g of ['nodes', 'edges'])
    for (const k in layout[g]) {
      const at = model.find([g, k]);
      const own = at && model.members(at);
      if (!own) return null;
      const add = [];
      for (const [p, v] of Object.entries(layout[g][k]))
        own[p] ? edits.push({ ...own[p], text: literal(v) }) : add.push(`, ${p}: ${literal(v)}`);
      const end = Math.max(...Object.values(own).map(m => m.to));
      if (add.length) edits.push({ from: end, to: end, text: add.join('') });
    }
  return model.find([]) ? splice(src, edits) : null;
}

/** テキストを1つ書き戻す。{ ja, en } なら lang のほうだけを変える。そのまま書かれた文字列でなければ null */
export function patchText(src, path, lang, value) {
  const at = outline(src).text(path, lang);
  if (!at) return null;
  const quote = src[at.from];
  const text = String(value)
    .replace(/\r\n?/g, '\n')
    .replaceAll('\\', '\\\\')
    .replaceAll(quote, '\\' + quote)
    .replaceAll('\n', '\\n');
  return splice(src, [{ ...at, text: quote + (quote === '`' ? text.replaceAll('${', '\\${') : text) + quote }]);
}
export const lineOf = (src, path) => outline(src).line(path);
