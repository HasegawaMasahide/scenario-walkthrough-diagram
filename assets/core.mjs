// 図と検査で共有する計算部分。DOMに依存しない。 / Logic shared by the diagram and the checker. No DOM.
import { UI } from './i18n.mjs';

let LANG = 'ja';
export const setLang = l => { if (UI[l]) LANG = l; };
export const getLang = () => LANG;
/** 決まり文句を今の言語で返す */
export const ui = (key, ...args) => { const v = UI[LANG][key]; return typeof v === 'function' ? v(...args) : v; };
const isText = v => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && Object.keys(v).every(k => k in UI);
/** { ja, en } の形なら今の言語を選ぶ。それ以外はそのまま返す */
export const tr = v => isText(v) ? v[LANG] ?? Object.values(v)[0] : v;
/** シナリオの id。なければ、上から数えた番号 */
export const idOf = (sc, i) => sc.id ?? String(i + 1);
/** 図は共通のまま、出すシナリオだけを絞る。pick は { only: [id…] } か { chapter: id } */
export function select(model, pick = {}) {
  const chapters = model.chapters ?? [], ch = pick.chapter ? chapters.find(c => c.id === pick.chapter) : null;
  if (pick.chapter && !ch) throw new Error(ui('noChapter', pick.chapter, chapters.map(c => c.id).join(', ')));
  const ids = ch ? ch.scenarios : pick.only;
  if (!ids?.length) return model;
  const all = model.scenarios.map(idOf), scenarios = ids.map(id => {
    if (!all.includes(id)) throw new Error(ui('noScenario', id, all.join(', ')));
    return model.scenarios[all.indexOf(id)];
  });
  return { ...model, title: ch?.title ?? model.title, lead: ch?.lead ?? model.lead, scenarios };
}
export const langsOf = model => model.langs?.length ? model.langs : ['ja'];
/** ステップの文言。値を含む文言は、値の更新後に作る */
export const stepText = (step, state) => tr(typeof step.text === 'function' ? step.text(state) : step.text);
export const stepName = step => tr(step.name) ?? (typeof step.text === 'function' ? '' : tr(step.text));
export const W = 120, H = 52;
const FLOW_GAP = 11;

/** 箱の中に常に出す記述。sub は名前の下の行、roles は役割の行 */
const row = v => v && typeof v === 'object' && 'text' in v ? { text: String(tr(v.text)), style: v.style } : { text: String(tr(v)) };
export const detail = n => ({ sub: n.sub == null ? [] : Array.isArray(n.sub) ? n.sub.map(row) : String(tr(n.sub)).split('\n').map(text => ({ text })), roles: Object.entries(n.roles ?? {}).map(([key, v]) => ({ key, ...row(v) })) });
const autoH = n => { const { sub, roles } = detail(n); return sub.length + roles.length ? 46 + sub.length * 16 + (roles.length ? roles.length * 20 + 14 : 0) : H; };
export const box = n => { const w = n.w ?? W, h = n.h ?? autoH(n); return { x: n.x - w / 2, y: n.y - h / 2, w, h }; };
/** スタイルの色に使える名前。明暗の両方で読める色にしてある */
export const PALETTE = { ink: 'var(--ink)', gray: 'var(--line)', blue: 'var(--f0)', orange: 'var(--f1)', green: 'var(--f2)', purple: 'var(--f3)', red: 'var(--danger)' };
/** 枠の位置。要素がすべて別の枠に含まれる枠は、その内側に描く。外側の枠から順に返す */
export function frames(model) {
  const list = (model.groups ?? []).map(g => ({ ...g, set: new Set(g.nodes) })), within = (a, b) => a !== b && a.set.size < b.set.size && [...a.set].every(n => b.set.has(n)), done = new Map();
  const frame = g => {
    if (done.has(g)) return done.get(g);
    const inner = list.filter(x => within(x, g)), depth = list.filter(x => within(g, x)).length, [side, top, bottom] = depth ? [10, 31, 10] : [22, 34, 26];
    const bs = [...g.nodes.map(n => box(model.nodes[n])), ...inner.map(frame)], x = Math.min(...bs.map(b => b.x)) - side, y = Math.min(...bs.map(b => b.y)) - top;
    const f = { ...g, depth, x, y, w: Math.max(...bs.map(b => b.x + b.w)) + side - x, h: Math.max(...bs.map(b => b.y + b.h)) + bottom - y };
    done.set(g, f); return f;
  };
  return list.map(frame).sort((a, b) => a.depth - b.depth);
}
export const textWidth = (s, size = 14) => [...String(s)].reduce((a, c) => a + (c.charCodeAt(0) < 0x2000 ? 0.58 : 1), 0) * size;

/** "A3" を { flow: 流れの番号, step: ステップの添字 } に直す */
export function parseRef(sc, ref) {
  const m = /^(.+?)(\d+)$/.exec(ref);
  const flow = m ? sc.flows.findIndex(f => f.id === m[1]) : -1;
  const step = m ? +m[2] - 1 : -1;
  if (flow < 0 || !sc.flows[flow].steps[step]) throw new Error(ui('noStep', tr(sc.name), ref));
  return { flow, step };
}
const parseRange = (sc, s) => { const [a, b = a] = s.split('-'); const p = parseRef(sc, a), q = parseRef(sc, b); return { flow: p.flow, from: p.step, to: q.step }; };
export const exclusives = sc => (sc.exclusive ?? []).map(([a, b]) => [parseRange(sc, a), parseRange(sc, b)]);

/** 流れ f の次のステップを止めている理由。空なら進められる */
export function blockers(sc, counts, f, excl = exclusives(sc)) {
  const i = counts[f], step = sc.flows[f].steps[i], out = [];
  if (!step) return out;
  for (const ref of [step.after ?? []].flat()) { const p = parseRef(sc, ref); if (counts[p.flow] <= p.step) out.push(ref); }
  for (const pair of excl) for (const [me, other] of [pair, [pair[1], pair[0]]]) {
    if (me.flow !== f || i < me.from || i > me.to) continue;
    const c = counts[other.flow];
    if (c > other.from && c <= other.to) out.push(`${sc.flows[other.flow].id}${other.to + 1}`);
  }
  return [...new Set(out)];
}

/** 実行順（流れの番号の配列）を最初から再生する */
export function replay(sc, history) {
  const state = sc.init ? sc.init() : {}, counts = sc.flows.map(() => 0), log = [];
  for (const f of history) {
    const i = counts[f]++, step = sc.flows[f].steps[i];
    step.do?.(state);
    log.push({ f, i, step, text: stepText(step, state) });
  }
  return { state, counts, log };
}
/** 実行できるところまでの順序。書き換えたあとに、前の位置へ戻すのにも使う */
export function playable(sc, history) {
  const c = sc.flows.map(() => 0), stop = history.findIndex(f => f < 0 || !sc.flows[f].steps[c[f]] || blockers(sc, c, f).length > 0 || (c[f]++, false));
  return stop < 0 ? history : history.slice(0, stop);
}
/** 進められる流れから順に、最後まで進めた記録。文言の長さを見積もるのに使う */
export function sampleRun(sc) {
  const h = [], c = sc.flows.map(() => 0);
  for (let f; (f = sc.flows.findIndex((x, i) => x.steps[c[i]] && !blockers(sc, c, i).length)) >= 0; c[f]++) h.push(f);
  return replay(sc, h).log;
}
export const toHistory = (sc, order) => order.trim().split(/[\s→,]+/).filter(Boolean).map(r => r.replace(/\d+$/, '')).map(id => sc.flows.findIndex(f => f.id === id));
export const label = (sc, history) => { const c = {}; return history.map(f => { const id = sc.flows[f].id; return id + (c[id] = (c[id] ?? 0) + 1); }).join(' → '); };
export const ends = (model, step) => { const e = model.edges[step.edge]; return step.back ? [e.to, e.from] : [e.from, e.to]; };

/** ステップが要素 n のどの役割を使うか。ステップ、流れ、線の順に探す。関数なら今の値で決める */
export const roleAt = (model, flow, step, n, state) => { const r = [step.roles, flow.roles, model.edges[step.edge].roles].find(r => r && n in r)?.[n]; return (typeof r === 'function' ? r(state) : r) ?? null; };
/** いま使っている役割。「要素 役割」→ 流れの番号の一覧。呼ばれてから応答を返すまでを、使っている間とみなす */
export function inUse(model, sc, { log, counts, state }) {
  const out = {};
  sc.flows.forEach((flow, f) => {
    const keys = step => ends(model, step).map(n => [n, roleAt(model, flow, step, n, state)]).filter(x => x[1]).map(x => x.join(' ')), mine = log.filter(l => l.f === f), last = {};
    mine.forEach((l, i) => { const from = ends(model, l.step)[0]; keys(l.step).forEach(k => { last[k] = { now: i === mine.length - 1, closed: l.step.back && k.startsWith(from + ' ') }; }); });
    const later = new Set(flow.steps.slice(counts[f]).flatMap(keys));
    for (const k in last) if (last[k].now || (!last[k].closed && later.has(k))) (out[k] ??= []).push(f);
  });
  return out;
}

/** 全順序を数える。同じ状態は1度だけ調べるので、通り数が多くても速い */
export function explore(sc, excl = exclusives(sc), limit = 200000) {
  const memo = new Map(), texts = new Map(); let visited = 0;
  const walk = (state, counts) => {
    const key = counts.join() + JSON.stringify(state);
    if (memo.has(key)) return memo.get(key);
    if (++visited > limit) throw new Error(ui('tooMany', limit));
    const out = new Map(), add = (k, v) => { const o = out.get(k); o ? (o.count += v.count) : out.set(k, v); };
    let moved = false;
    sc.flows.forEach((flow, f) => {
      const step = flow.steps[counts[f]];
      if (!step || blockers(sc, counts, f, excl).length) return;
      moved = true;
      const s = structuredClone(state), c = [...counts]; step.do?.(s);
      const ref = flow.id + (c[f] + 1), t = stepText(step, s);
      if (!texts.has(ref)) texts.set(ref, new Set()); texts.get(ref).add(t);
      c[f]++;
      for (const [k, v] of walk(s, c)) add(k, { ...v, example: [f, ...v.example] });
    });
    if (!moved) {
      const done = sc.flows.every((fl, i) => counts[i] === fl.steps.length);
      const r = done ? { ...(sc.result?.(state, true) ?? { text: ui('done') }) } : { text: ui('deadlock'), bad: true, deadlock: true };
      r.text = tr(r.text); out.set((r.bad ? '!' : '') + r.text, { ...r, count: 1, example: [] });
    }
    memo.set(key, out); return out;
  };
  const outcomes = [...walk(sc.init ? sc.init() : {}, sc.flows.map(() => 0)).values()];
  const sum = f => outcomes.filter(f).reduce((a, o) => a + o.count, 0);
  return { total: sum(() => true), bad: sum(o => o.bad), outcomes, texts };
}

/** 不整合をなくす最小の排他区間を探す */
export function suggest(sc) {
  const found = [], base = exclusives(sc), F = sc.flows;
  for (let a = 0; a < F.length; a++) for (let b = a + 1; b < F.length; b++)
    for (let i = 0; i < F[a].steps.length; i++) for (let j = i; j < F[a].steps.length; j++)
      for (let k = 0; k < F[b].steps.length; k++) for (let l = k; l < F[b].steps.length; l++) {
        const size = j - i + l - k; if (!size) continue;
        found.push({ size, pair: [{ flow: a, from: i, to: j }, { flow: b, from: k, to: l }] });
      }
  found.sort((x, y) => x.size - y.size);
  const r = p => F[p.flow].id + (p.from + 1) + (p.to > p.from ? '-' + F[p.flow].id + (p.to + 1) : '');
  const hits = []; let best = Infinity;
  for (const c of found) { if (c.size > best) break; if (!explore(sc, [...base, c.pair]).bad) { best = c.size; hits.push(c.pair.map(r)); } }
  return hits;
}

/** 線の通り道とラベル位置。i番目の流れの線は平行にずらす。i を省くと土台の線 */
export function route(model, key, i = null, n = 1) {
  const e = model.edges[key], a = model.nodes[e.from], b = model.nodes[e.to], A = box(a), B = box(b);
  const [sa, sb] = e.shift ?? [0, 0], off = i === null || n === 1 ? 0 : (i - (n - 1) / 2) * FLOW_GAP;
  let p;
  if (e.from === e.to) p = [[a.x - 20, A.y], [a.x - 20, A.y - 30], [a.x + 20, A.y - 30], [a.x + 20, A.y]];
  else {
    const kind = e.route ?? (Math.abs(a.y - b.y) < Math.min(A.h, B.h) / 2 ? 'h' : Math.abs(a.x - b.x) < Math.min(A.w, B.w) / 2 ? 'v' : 'hv');
    const r = b.x > a.x, d = b.y > a.y, ax = r ? A.x + A.w : A.x, bx = r ? B.x : B.x + B.w, ay = d ? A.y + A.h : A.y, by = d ? B.y : B.y + B.h;
    if (kind === 'h') { const y = a.y + sa; p = [[ax, y], [bx, y]]; }
    else if (kind === 'v') { const x = a.x + sa; p = [[x, ay], [x, by]]; }
    else if (kind === 'hv') p = [[ax, a.y + sa], [b.x + sb, a.y + sa], [b.x + sb, by]];
    else if (kind === 'vh') p = [[a.x + sa, ay], [a.x + sa, b.y + sb], [bx, b.y + sb]];
    else if (kind === 'hvh') { const m = e.at ?? (ax + bx) / 2; p = [[ax, a.y + sa], [m, a.y + sa], [m, b.y + sb], [bx, b.y + sb]]; }
    else if (kind === 'vhv') { const m = e.at ?? (ay + by) / 2; p = [[a.x + sa, ay], [a.x + sa, m], [b.x + sb, m], [b.x + sb, by]]; }
    else throw new Error(ui('badRoute', key, kind));
  }
  const seg = p.slice(1).map((q, k) => ({ h: q[1] === p[k][1], len: Math.abs(q[0] - p[k][0]) + Math.abs(q[1] - p[k][1]), k }));
  const pts = p.map(q => [...q]);
  seg.forEach(s => { for (const k of [s.k, s.k + 1]) pts[k][s.h ? 1 : 0] += off; });
  const gap = 4, trim = (u, v) => { const L = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [u[0] + (v[0] - u[0]) / L * gap, u[1] + (v[1] - u[1]) / L * gap]; };
  const N = pts.length, first = trim(pts[0], pts[1]), last = trim(pts[N - 1], pts[N - 2]); pts[0] = first; pts[N - 1] = last;
  const s = seg[e.labelOn ?? seg.reduce((m, x) => (x.h && !seg[m].h) || (x.h === seg[m].h && x.len > seg[m].len) ? x.k : m, 0)];
  const u = pts[s.k], v = pts[s.k + 1], k = i ?? 0, below = e.labelSide ? e.labelSide === 'below' || e.labelSide === 'right' : k % 2 === 1, lv = Math.floor(k / 2);
  const [dx, dy] = e.labelShift ?? [0, 0];
  const at = s.h ? { x: (u[0] + v[0]) / 2 + dx, y: u[1] + (below ? 19 + lv * 17 : -9 - lv * 17) + dy, anchor: 'middle' }
    : { x: u[0] + (below ? 10 : -10) + dx, y: (u[1] + v[1]) / 2 + 5 + lv * 17 + dy, anchor: below ? 'start' : 'end' };
  return { d: 'M' + pts.map(q => q.map(x => Math.round(x * 10) / 10).join(' ')).join('L'), pts, label: at };
}
export const labelBox = (at, text) => { const w = textWidth(text); return { x: at.anchor === 'middle' ? at.x - w / 2 : at.anchor === 'end' ? at.x - w : at.x, y: at.y - 12, w, h: 15 }; };

/** シーケンス図の列。指定がなければ、流れの出現順に並べる */
export function participants(model, sc) {
  if (sc.participants) return sc.participants.map(p => typeof p === 'string' ? { node: p } : p);
  const seen = [];
  sc.flows.forEach(f => f.steps.forEach(s => ends(model, s).forEach(n => seen.includes(n) || seen.push(n))));
  return seen.map(node => ({ node }));
}
export const column = (cols, node, flowId) => { const i = cols.findIndex(c => c.node === node && c.flow === flowId); return i >= 0 ? i : cols.findIndex(c => c.node === node && !c.flow); };
