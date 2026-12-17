// レイアウトの調整。ノードとエッジを大まかに動かし、モデルの x、y、route、shift、at に書き戻す
// Adjusting the layout. Moves boxes and edges roughly, and writes x, y, route, shift, and at back to the model
import { box, route } from './core.mjs';

const copy = x => JSON.parse(JSON.stringify(x)),
  near = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const holds = (b, [x, y], pad) => x > b.x + pad && x < b.x + b.w - pad && y > b.y + pad && y < b.y + b.h - pad;

/** 動かす前の値 */
export const baseOf = model => ({
  nodes: Object.fromEntries(Object.entries(model.nodes).map(([k, n]) => [k, { x: n.x, y: n.y }])),
  edges: Object.fromEntries(
    Object.entries(model.edges).map(([k, e]) => [k, { route: e.route, shift: e.shift, at: e.at }]),
  ),
});
/** 変更（layout）を、動かす前の値に重ねてモデルに当てる */
export function place(model, base, layout) {
  for (const g of ['nodes', 'edges']) for (const k in model[g]) Object.assign(model[g][k], base[g][k], layout[g][k]);
}
/** 元の値と同じものを除く */
function prune(base, layout) {
  for (const g of ['nodes', 'edges'])
    for (const k in layout[g]) {
      const same = (p, v) =>
          JSON.stringify(v) === JSON.stringify(base[g][k][p] ?? (p === 'shift' ? [0, 0] : undefined)),
        c = layout[g][k];
      if (
        g === 'nodes'
          ? same('x', c.x) && same('y', c.y)
          : (Object.keys(c).forEach(p => same(p, c[p]) && delete c[p]), !Object.keys(c).length)
      )
        delete layout[g][k];
    }
  return layout;
}

/** エッジが、両端のノードの辺から外へ出て、相手のノードに外から届いているか */
export function reaches(model, k) {
  const e = model.edges[k];
  if (e.from === e.to) return true;
  const p = route(model, k).pts,
    n = p.length - 1,
    A = box(model.nodes[e.from]),
    B = box(model.nodes[e.to]),
    way = (u, v) => {
      const L = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
      return [((v[0] - u[0]) / L) * 8, ((v[1] - u[1]) / L) * 8];
    };
  const a = way(p[0], p[1]),
    b = way(p[n - 1], p[n]);
  return (
    holds(A, [p[0][0] - a[0], p[0][1] - a[1]], 3) &&
    holds(B, [p[n][0] + b[0], p[n][1] + b[1]], 3) &&
    p.slice(1, n).every(q => !holds(A, q, -6) && !holds(B, q, -6)) &&
    p.slice(1).every((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1]) >= 10)
  );
}
/** 2つのノードの間で使えるルートの候補 */
function bends(model, k) {
  const e = model.edges[k],
    a = model.nodes[e.from],
    b = model.nodes[e.to],
    A = box(a),
    B = box(b),
    mid = (p, s) => Math.round((b[p] > a[p] ? A[p] + A[s] + B[p] : A[p] + B[p] + B[s]) / 20) * 10;
  const overlap = (p, s) => {
    const lo = Math.max(A[p], B[p]) + 8,
      hi = Math.min(A[p] + A[s], B[p] + B[s]) - 8;
    return lo > hi ? null : [Math.round(near(a[p], lo, hi) - a[p]), 0];
  };
  const all = [
    { route: 'h', shift: overlap('y', 'h') },
    { route: 'v', shift: overlap('x', 'w') },
    { route: 'hv', shift: [0, 0] },
    { route: 'vh', shift: [0, 0] },
    { route: 'hvh', shift: [0, 0], at: mid('x', 'w') },
    { route: 'vhv', shift: [0, 0], at: mid('y', 'h') },
  ];
  const now = { route: e.route, shift: e.shift, at: e.at },
    ok = all.filter(c => c.shift && (Object.assign(e, c), reaches(model, k)));
  Object.assign(e, now);
  return ok;
}
/** ノードを動かしてエッジが届かなくなったら、届くルートに直す */
function mend(model, k) {
  if (reaches(model, k)) return null;
  const e = model.edges[k],
    now = e.shift;
  e.shift = [0, 0];
  const straight = reaches(model, k);
  e.shift = now;
  return straight ? { shift: [0, 0] } : plainer(model, k, bends(model, k)[0]);
}
/** 位置から決まるルートと同じなら、route は書かない */
function plainer(model, k, c) {
  if (!c || model.edges[k].route) return c ?? null;
  const { route: kind, ...rest } = c;
  return kind === route(model, k).kind ? rest : c;
}

/** 大まかに置いても揃うように、他のノードの中心か、10刻みの位置に合わせる */
export function snap(model, k, x, y) {
  const fit = (v, p) => {
    const o = Object.keys(model.nodes)
      .filter(j => j !== k)
      .map(j => model.nodes[j][p])
      .sort((m, n) => Math.abs(m - v) - Math.abs(n - v))[0];
    return o != null && Math.abs(o - v) <= 12 ? [o, true] : [Math.round(v / 10) * 10, false];
  };
  const [X, gx] = fit(x, 'x'),
    [Y, gy] = fit(y, 'y');
  return { x: X, y: Y, guide: { x: gx ? X : null, y: gy ? Y : null } };
}
export function moveNode(model, base, layout, k, x, y) {
  const next = copy(layout);
  next.nodes[k] = { x, y };
  place(model, base, next);
  for (const j in model.edges)
    if ([model.edges[j].from, model.edges[j].to].includes(k)) {
      const c = mend(model, j);
      if (c) next.edges[j] = { ...next.edges[j], ...c };
    }
  place(model, base, next);
  return prune(base, next);
}
/** エッジの i 番目の線分を、向きに直角に d だけ動かす。ノードに届かなくなる位置なら null */
export function moveEdge(model, base, layout, k, i, d) {
  place(model, base, layout);
  const next = copy(layout),
    e = model.edges[k],
    n = route(model, k).pts.length - 1,
    c = (next.edges[k] = { ...next.edges[k] });
  if (n === 3 && i === 1) {
    const p = route(model, k).pts[1];
    c.at = Math.round(((e.at ?? p[route(model, k).kind === 'hvh' ? 0 : 1]) + d) / 10) * 10;
  } else {
    const s = [...(e.shift ?? [0, 0])],
      v = Math.round((s[i ? 1 : 0] + d) / 5) * 5;
    s[i ? 1 : 0] = v;
    c.shift = s;
  }
  place(model, base, next);
  if (!reaches(model, k)) return null;
  return prune(base, next);
}
/** ルートを次の候補に変える */
export function turnEdge(model, base, layout, k) {
  place(model, base, layout);
  const all = bends(model, k),
    c = all[(all.findIndex(x => x.route === route(model, k).kind) + 1) % all.length],
    next = copy(layout);
  if (!c) return null;
  next.edges[k] = { ...next.edges[k], ...c };
  place(model, base, next);
  return prune(base, next);
}

const literal = v => (Array.isArray(v) ? `[${v.join(', ')}]` : typeof v === 'string' ? `'${v}'` : String(v));
/** 変更を、モデルのキーで書いた一覧にする */
export const listLayout = layout =>
  ['nodes', 'edges']
    .flatMap(g =>
      Object.entries(layout[g]).map(
        ([k, c]) =>
          `${g}.${k}: ${Object.entries(c)
            .map(([p, v]) => `${p}: ${literal(v)}`)
            .join(', ')}`,
      ),
    )
    .join('\n');

/** モデルの文章のうち、変わった値だけを書き換える。書き方が特殊で場所が分からなければ null */
export function patchLayout(src, layout) {
  // 文字列か注釈の始まりなら、その終わりの次の位置を返す
  const pass = i => {
    const c = src[i],
      d = src[i + 1];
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
  const members = open => {
    const out = {},
      end = close(open) - 1;
    if (src[open] !== '{') throw new Error('not an object');
    for (let j = open + 1; j < end;) {
      if (/[\s,]/.test(src[j])) {
        j++;
        continue;
      }
      if (src[j] === '/') {
        j = step(j);
        continue;
      }
      const m = /^(?:([\p{L}_$][\p{L}\p{N}_$]*)|'([^'\\]*)'|"([^"\\]*)"|(\d+))\s*:\s*/u.exec(src.slice(j, j + 200)),
        from = j + (m?.[0].length ?? 0);
      let to = from;
      let solid = from; // 後ろの空白と注釈は値に含めない
      while (to < end && src[to] !== ',') {
        const j = step(to);
        if (!/\s/.test(src[to]) && !/^\/[/*]/.test(src.slice(to, to + 2))) solid = j;
        to = j;
      }
      if (m) out[m[1] ?? m[2] ?? m[3] ?? m[4]] = { from, to: solid };
      j = Math.max(to, j + 1);
    }
    return out;
  };
  try {
    const root = /^(?:export default|return) *\{/m.exec(src),
      top = members(root.index + root[0].length - 1),
      edits = [];
    for (const g of ['nodes', 'edges']) {
      const all = members(top[g].from);
      for (const k in layout[g]) {
        const own = members(all[k].from),
          end = Math.max(...Object.values(own).map(m => m.to)),
          add = Object.entries(layout[g][k]).filter(
            ([p, v]) => !own[p] || !edits.push({ ...own[p], text: literal(v) }),
          );
        if (add.length) edits.push({ from: end, to: end, text: add.map(([p, v]) => `, ${p}: ${literal(v)}`).join('') });
      }
    }
    return edits.sort((a, b) => b.from - a.from).reduce((s, e) => s.slice(0, e.from) + e.text + s.slice(e.to), src);
  } catch {
    return null;
  }
}
