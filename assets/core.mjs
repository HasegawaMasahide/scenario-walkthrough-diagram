// 図とチェックで共有する計算部分。DOMに依存しない。 / Logic shared by the diagram and the checker. No DOM.
import { UI } from './i18n.mjs';

let LANG = 'ja';
export const setLang = l => {
  if (UI[l]) LANG = l;
};
export const getLang = () => LANG;
/** 決まり文句を今の言語で返す */
export const ui = (key, ...args) => {
  const v = UI[LANG][key];
  return typeof v === 'function' ? v(...args) : v;
};
const isText = v =>
  v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && Object.keys(v).every(k => k in UI);
/** { ja, en } の形なら今の言語を選ぶ。それ以外はそのまま返す */
export const tr = v => (isText(v) ? (v[LANG] ?? Object.values(v)[0]) : v);
/** シナリオの id。なければ、上から数えた番号 */
export const idOf = (sc, i) => sc.id ?? String(i + 1);
/** 図は共通のまま、出すシナリオだけを絞る。pick は { only: [id…] } か { chapter: id } */
export function select(model, pick = {}) {
  adopt(model);
  const chapters = model.chapters ?? [],
    ch = pick.chapter ? chapters.find(c => c.id === pick.chapter) : null;
  if (pick.chapter && !ch) throw new Error(ui('noChapter', pick.chapter, chapters.map(c => c.id).join(', ')));
  const ids = ch ? ch.scenarios : pick.only;
  if (!ids?.length) return model;
  const all = model.scenarios.map(idOf),
    scenarios = ids.map(id => {
      if (!all.includes(id)) throw new Error(ui('noScenario', id, all.join(', ')));
      return model.scenarios[all.indexOf(id)];
    });
  return { ...model, title: ch?.title ?? model.title, lead: ch?.lead ?? model.lead, scenarios };
}
export const langsOf = model => (model.langs?.length ? model.langs : ['ja']);
/** ステップのテキスト。値を含むテキストは、値の更新後に作る */
export const stepText = (step, state) => tr(typeof step.text === 'function' ? step.text(state) : step.text);
export const stepName = step => tr(step.name) ?? (typeof step.text === 'function' ? '' : tr(step.text));
export const W = 120,
  H = 52;
const TASK_GAP = 11;

/** ノードの中に常に出す行。sub はサブラベル、roles はロール */
const row = v =>
  v && typeof v === 'object' && 'text' in v ? { text: String(tr(v.text)), style: v.style } : { text: String(tr(v)) };
export const detail = n => ({
  sub:
    n.sub == null
      ? []
      : Array.isArray(n.sub)
        ? n.sub.map(row)
        : String(tr(n.sub))
            .split('\n')
            .map(text => ({ text })),
  roles: Object.entries(n.roles ?? {}).map(([key, v]) => ({ key, ...row(v) })),
});
const autoH = n => {
  const { sub, roles } = detail(n);
  return sub.length + roles.length ? 46 + sub.length * 16 + (roles.length ? roles.length * 20 + 14 : 0) : H;
};
export const box = n => {
  const w = n.w ?? W,
    h = n.h ?? autoH(n);
  return { x: n.x - w / 2, y: n.y - h / 2, w, h };
};
/** スタイルの色に使える名前。明暗の両方で読める色にしてある */
export const PALETTE = {
  ink: 'var(--ink)',
  gray: 'var(--line)',
  blue: 'var(--f0)',
  orange: 'var(--f1)',
  green: 'var(--f2)',
  purple: 'var(--f3)',
  red: 'var(--danger)',
};
/** グループの位置。ノードがすべて別のグループに含まれるグループは、その内側に描く。外側のグループから順に返す */
export function frames(model) {
  const list = (model.groups ?? []).map(g => ({ ...g, set: new Set(g.nodes) })),
    within = (a, b) => a !== b && a.set.size < b.set.size && [...a.set].every(n => b.set.has(n)),
    done = new Map();
  const frame = g => {
    if (done.has(g)) return done.get(g);
    const inner = list.filter(x => within(x, g)),
      depth = list.filter(x => within(g, x)).length,
      [side, top, bottom] = depth ? [10, 31, 10] : [22, 34, 26];
    const bs = [...g.nodes.map(n => box(model.nodes[n])), ...inner.map(frame)],
      x = Math.min(...bs.map(b => b.x)) - side,
      y = Math.min(...bs.map(b => b.y)) - top;
    const f = {
      ...g,
      depth,
      x,
      y,
      w: Math.max(...bs.map(b => b.x + b.w)) + side - x,
      h: Math.max(...bs.map(b => b.y + b.h)) + bottom - y,
    };
    done.set(g, f);
    return f;
  };
  return list.map(frame).sort((a, b) => a.depth - b.depth);
}
export const textWidth = (s, size = 14) =>
  [...String(s)].reduce((a, c) => a + (c.charCodeAt(0) < 0x2000 ? 0.58 : 1), 0) * size;

/** 以前のキー flows と flow を、tasks と task として読む / Reads the former keys flows and flow as tasks and task */
export function adopt(model) {
  for (const sc of Array.isArray(model?.scenarios) ? model.scenarios : []) {
    if (sc?.flows && !sc.tasks) sc.tasks = sc.flows;
    for (const p of Array.isArray(sc?.participants) ? sc.participants : []) if (p?.flow && !p.task) p.task = p.flow;
  }
  return model;
}
/** "A3" を { task: タスクの番号, step: ステップの添字 } に直す */
export function parseRef(sc, ref) {
  const m = /^(.+?)(\d+)$/.exec(ref);
  const task = m ? sc.tasks.findIndex(f => f.id === m[1]) : -1;
  const step = m ? +m[2] - 1 : -1;
  if (task < 0 || !sc.tasks[task].steps[step]) throw new Error(ui('noStep', tr(sc.name), ref));
  return { task, step };
}
const parseRange = (sc, s) => {
  const [a, b = a, extra] = s.split('-').map(r => parseRef(sc, r.trim()));
  if (extra || a.task !== b.task || a.step > b.step) throw new Error(ui('badRange', tr(sc.name), s));
  return { task: a.task, from: a.step, to: b.step };
};
export const exclusives = sc => (sc.exclusive ?? []).map(([a, b]) => [parseRange(sc, a), parseRange(sc, b)]);

/** タスク f の次のステップを止めている理由。空なら進められる */
export function blockers(sc, counts, f, excl = exclusives(sc)) {
  const i = counts[f],
    step = sc.tasks[f].steps[i],
    out = [];
  if (!step) return out;
  for (const ref of [step.after ?? []].flat()) {
    const p = parseRef(sc, ref);
    if (counts[p.task] <= p.step) out.push(ref);
  }
  for (const pair of excl)
    for (const [me, other] of [pair, [pair[1], pair[0]]]) {
      if (me.task !== f || i < me.from || i > me.to) continue;
      const c = counts[other.task];
      if (c > other.from && c <= other.to) out.push(`${sc.tasks[other.task].id}${other.to + 1}`);
    }
  return [...new Set(out)];
}

/** 順序を最初から再生する。visit は初期状態と各ステップ直後の状態をその場で読む */
export function replay(sc, history, visit) {
  const state = sc.init ? sc.init() : {},
    counts = sc.tasks.map(() => 0),
    log = [];
  visit?.(state, 0);
  for (const f of history) {
    const i = counts[f]++,
      step = sc.tasks[f].steps[i];
    step.do?.(state);
    log.push({ f, i, step, text: stepText(step, state) });
    visit?.(state, log.length);
  }
  return { state, counts, log };
}
/** 実行できるところまでの順序。書き換えたあとに、前の位置へ戻すのにも使う */
export function playable(sc, history) {
  const c = sc.tasks.map(() => 0),
    stop = history.findIndex(
      f => f < 0 || !sc.tasks[f].steps[c[f]] || blockers(sc, c, f).length > 0 || (c[f]++, false),
    );
  return stop < 0 ? history : history.slice(0, stop);
}
/** 途中までの順序に、進められるタスクから順に補って、最後まで進める。待ち合わせで止まるときは、そこまで */
export function complete(sc, history) {
  const h = [...history],
    c = sc.tasks.map((_, i) => h.filter(f => f === i).length);
  for (let f; (f = sc.tasks.findIndex((x, i) => x.steps[c[i]] && !blockers(sc, c, i).length)) >= 0; c[f]++) h.push(f);
  return h;
}
/** 最後まで進めた記録。テキストの長さを見積もるのに使う */
export const sampleRun = sc => replay(sc, complete(sc, [])).log;
/** タスクごとに次のステップへ進める。指定した番号と違うときは、チェック側に知らせる */
export function toHistory(sc, order, onWrongStep) {
  const counts = sc.tasks.map(() => 0);
  return order
    .trim()
    .split(/[\s→,]+/)
    .filter(Boolean)
    .map(ref => {
      const id = ref.replace(/\d+$/, ''),
        f = sc.tasks.findIndex(task => task.id === id);
      if (f >= 0) {
        const n = ++counts[f];
        if (ref !== id && Number(ref.slice(id.length)) !== n) onWrongStep?.(ref);
      }
      return f;
    });
}
export const label = (sc, history) => {
  const c = {};
  return history
    .map(f => {
      const id = sc.tasks[f].id;
      return id + (c[id] = (c[id] ?? 0) + 1);
    })
    .join(' → ');
};
export const ends = (model, step) => {
  const e = model.edges[step.edge];
  return step.back ? [e.to, e.from] : [e.from, e.to];
};

/** ステップがノード n のどのロールを使うか。ステップ、タスク、エッジの順に探す。関数なら今の値で決める */
export const roleAt = (model, task, step, n, state) => {
  const r = [step.roles, task.roles, model.edges[step.edge].roles].find(r => r && n in r)?.[n];
  return (typeof r === 'function' ? r(state) : r) ?? null;
};
/** いま使っているロール。「ノード ロール」→ タスクの番号の一覧。呼ばれてから応答を返すまでを、使っている間とみなす */
export function inUse(model, sc, { log, counts, state }) {
  const out = {};
  sc.tasks.forEach((task, f) => {
    const keys = step =>
        ends(model, step)
          .map(n => [n, roleAt(model, task, step, n, state)])
          .filter(x => x[1])
          .map(x => x.join(' ')),
      mine = log.filter(l => l.f === f),
      last = {};
    mine.forEach((l, i) => {
      const from = ends(model, l.step)[0];
      keys(l.step).forEach(k => {
        last[k] = { now: i === mine.length - 1, closed: l.step.back && k.startsWith(from + ' ') };
      });
    });
    const later = new Set(task.steps.slice(counts[f]).flatMap(keys));
    for (const k in last) if (last[k].now || (!last[k].closed && later.has(k))) (out[k] ??= []).push(f);
  });
  return out;
}

/** ステップの呼び名。タスクが1つなら番号だけ */
export const refOf = (sc, f, i) => (sc.tasks.length > 1 ? sc.tasks[f].id : '') + (i + 1);
/** 表示の指定を読む。'step'、'all'、または ['A3-A4', 'B2'] のような一覧（文字列なら , で区切る） */
export function parseDisplay(sc, spec) {
  const list = (Array.isArray(spec) ? spec : String(spec ?? 'step').split(',')).map(s => s.trim()).filter(Boolean);
  if (list.length === 1 && ['step', 'all', 'pick'].includes(list[0])) return { mode: list[0], picks: new Set() };
  return {
    mode: 'pick',
    picks: new Set(
      list.flatMap(s => {
        const { task, from, to } = parseRange(sc, s);
        return Array.from({ length: to - from + 1 }, (_, k) => `${task}:${from + k}`);
      }),
    ),
  };
}
/** 重ねて表示する材料を集める。picked は「タスク:ステップ」の集まりで、省くと全部。値は、表示するステップが変えた前後を並べる */
export function overlay(model, sc, history, picked) {
  const items = [],
    chain = {},
    roles = {},
    at = state => Object.fromEntries(Object.entries(sc.show?.(state) ?? {}).map(([k, v]) => [k, tr(v) ?? '']));
  let { state } = replay(sc, []);
  history.forEach((_, k) => {
    const now = replay(sc, history.slice(0, k + 1)),
      l = now.log[k];
    if (picked && !picked.has(`${l.f}:${l.i}`)) return;
    const a = at(replay(sc, history.slice(0, k)).state),
      b = at(now.state);
    state = now.state;
    items.push({ ...l, k, ref: refOf(sc, l.f, l.i) });
    for (const n of new Set([...Object.keys(a), ...Object.keys(b)]))
      if (a[n] !== b[n]) {
        const c = (chain[n] ??= []);
        if (c.at(-1) !== a[n]) c.push(a[n]);
        c.push(b[n]);
      }
    for (const n of ends(model, l.step)) {
      const r = roleAt(model, sc.tasks[l.f], l.step, n, now.state);
      if (r) {
        const u = (roles[`${n} ${r}`] ??= []);
        if (!u.includes(l.f)) u.push(l.f);
      }
    }
  });
  const values = at(state);
  for (const n in values) values[n] = [values[n]];
  for (const n in chain) values[n] = chain[n].filter(Boolean);
  return { items, values, roles, state };
}
/** 全順序を数える。同じ状態は1度だけ調べ、指定があれば visit に渡す。
 * total、bad、count は、安全な整数の範囲を超えたときだけ bigint で返す */
export function explore(sc, excl = exclusives(sc), limit = 200000, visit) {
  const memo = new Map(),
    texts = new Map();
  let visited = 0;
  const walk = (state, counts) => {
    const key = counts.join() + JSON.stringify(state);
    if (memo.has(key)) return memo.get(key);
    if (++visited > limit) throw new Error(ui('tooMany', limit));
    const out = new Map(),
      add = (k, v) => {
        const o = out.get(k);
        o ? (o.count += v.count) : out.set(k, v);
      };
    let moved = false;
    sc.tasks.forEach((task, f) => {
      const step = task.steps[counts[f]];
      if (!step || blockers(sc, counts, f, excl).length) return;
      moved = true;
      const s = structuredClone(state),
        c = [...counts];
      step.do?.(s);
      const ref = task.id + (c[f] + 1),
        t = stepText(step, s);
      if (!texts.has(ref)) texts.set(ref, new Set());
      texts.get(ref).add(t);
      c[f]++;
      for (const [k, v] of walk(s, c)) add(k, { ...v, example: [f, ...v.example] });
    });
    if (!moved) {
      const done = sc.tasks.every((fl, i) => counts[i] === fl.steps.length);
      const r = done
        ? { ...(sc.result?.(state, true) ?? { text: ui('done') }) }
        : { text: ui('deadlock'), bad: true, deadlock: true };
      r.text = tr(r.text);
      out.set(JSON.stringify([done, !!r.bad, r.text]), { ...r, count: 1n, example: [] });
    }
    visit?.(state, moved);
    memo.set(key, out);
    return out;
  };
  const outcomes = [
    ...walk(
      sc.init ? sc.init() : {},
      sc.tasks.map(() => 0),
    ).values(),
  ];
  const narrow = n => (n <= Number.MAX_SAFE_INTEGER ? Number(n) : n);
  let total = 0n,
    bad = 0n;
  for (const o of outcomes) {
    total += o.count;
    if (o.bad) bad += o.count;
    o.count = narrow(o.count);
  }
  return { total: narrow(total), bad: narrow(bad), outcomes, texts };
}

/** 不整合をなくす最小の排他区間を探す */
export function suggest(sc) {
  const found = [],
    base = exclusives(sc),
    F = sc.tasks;
  for (let a = 0; a < F.length; a++)
    for (let b = a + 1; b < F.length; b++)
      for (let i = 0; i < F[a].steps.length; i++)
        for (let j = i; j < F[a].steps.length; j++)
          for (let k = 0; k < F[b].steps.length; k++)
            for (let l = k; l < F[b].steps.length; l++) {
              const size = j - i + l - k;
              if (!size) continue;
              found.push({
                size,
                pair: [
                  { task: a, from: i, to: j },
                  { task: b, from: k, to: l },
                ],
              });
            }
  found.sort((x, y) => x.size - y.size);
  const r = p => F[p.task].id + (p.from + 1) + (p.to > p.from ? '-' + F[p.task].id + (p.to + 1) : '');
  const hits = [];
  let best = Infinity;
  for (const c of found) {
    if (c.size > best) break;
    if (!explore(sc, [...base, c.pair]).bad) {
      best = c.size;
      hits.push(c.pair.map(r));
    }
  }
  return hits;
}

/** エッジの通り道とラベル位置。i番目のタスクのエッジは平行にずらす。i を省くと土台のエッジ */
export function route(model, key, i = null, n = 1) {
  const e = model.edges[key],
    a = model.nodes[e.from],
    b = model.nodes[e.to],
    A = box(a),
    B = box(b);
  const [sa, sb] = e.shift ?? [0, 0],
    off = i === null || n === 1 ? 0 : (i - (n - 1) / 2) * TASK_GAP;
  let p,
    kind = null;
  if (e.from === e.to)
    p = [
      [a.x - 20, A.y],
      [a.x - 20, A.y - 30],
      [a.x + 20, A.y - 30],
      [a.x + 20, A.y],
    ];
  else {
    kind =
      e.route ??
      (Math.abs(a.y - b.y) < Math.min(A.h, B.h) / 2 ? 'h' : Math.abs(a.x - b.x) < Math.min(A.w, B.w) / 2 ? 'v' : 'hv');
    const r = b.x > a.x,
      d = b.y > a.y,
      ax = r ? A.x + A.w : A.x,
      bx = r ? B.x : B.x + B.w,
      ay = d ? A.y + A.h : A.y,
      by = d ? B.y : B.y + B.h;
    if (kind === 'h') {
      const y = a.y + sa;
      p = [
        [ax, y],
        [bx, y],
      ];
    } else if (kind === 'v') {
      const x = a.x + sa;
      p = [
        [x, ay],
        [x, by],
      ];
    } else if (kind === 'hv')
      p = [
        [ax, a.y + sa],
        [b.x + sb, a.y + sa],
        [b.x + sb, by],
      ];
    else if (kind === 'vh')
      p = [
        [a.x + sa, ay],
        [a.x + sa, b.y + sb],
        [bx, b.y + sb],
      ];
    else if (kind === 'hvh') {
      const m = e.at ?? (ax + bx) / 2;
      p = [
        [ax, a.y + sa],
        [m, a.y + sa],
        [m, b.y + sb],
        [bx, b.y + sb],
      ];
    } else if (kind === 'vhv') {
      const m = e.at ?? (ay + by) / 2;
      p = [
        [a.x + sa, ay],
        [a.x + sa, m],
        [b.x + sb, m],
        [b.x + sb, by],
      ];
    } else throw new Error(ui('badRoute', key, kind));
  }
  const seg = p
    .slice(1)
    .map((q, k) => ({ h: q[1] === p[k][1], len: Math.abs(q[0] - p[k][0]) + Math.abs(q[1] - p[k][1]), k }));
  const pts = p.map(q => [...q]);
  seg.forEach(s => {
    for (const k of [s.k, s.k + 1]) pts[k][s.h ? 1 : 0] += off;
  });
  const gap = 4,
    trim = (u, v) => {
      const L = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
      return [u[0] + ((v[0] - u[0]) / L) * gap, u[1] + ((v[1] - u[1]) / L) * gap];
    };
  const N = pts.length,
    first = trim(pts[0], pts[1]),
    last = trim(pts[N - 1], pts[N - 2]);
  pts[0] = first;
  pts[N - 1] = last;
  const s =
    seg[e.labelOn] ??
    seg[seg.reduce((m, x) => ((x.h && !seg[m].h) || (x.h === seg[m].h && x.len > seg[m].len) ? x.k : m), 0)];
  const u = pts[s.k],
    v = pts[s.k + 1],
    k = i ?? 0,
    below = e.labelSide ? e.labelSide === 'below' || e.labelSide === 'right' : k % 2 === 1,
    lv = Math.floor(k / 2);
  const [dx, dy] = e.labelShift ?? [0, 0];
  const at = s.h
    ? { x: (u[0] + v[0]) / 2 + dx, y: u[1] + (below ? 19 + lv * 17 : -9 - lv * 17) + dy, anchor: 'middle' }
    : { x: u[0] + (below ? 10 : -10) + dx, y: (u[1] + v[1]) / 2 + 5 + lv * 17 + dy, anchor: below ? 'start' : 'end' };
  return {
    d: 'M' + pts.map(q => q.map(x => Math.round(x * 10) / 10).join(' ')).join('L'),
    pts,
    label: at,
    line: { h: s.h, at: s.h ? u[1] : u[0], mid: s.h ? (u[0] + v[0]) / 2 + dx : (u[1] + v[1]) / 2 + 5 + dy },
    below,
    kind,
  };
}
export const labelBox = (at, text) => {
  const w = textWidth(text);
  return { x: at.anchor === 'middle' ? at.x - w / 2 : at.anchor === 'end' ? at.x - w : at.x, y: at.y - 12, w, h: 15 };
};

/** 重ねて表示するときのテキスト。エッジごと、側ごとに積み、ノードやエッジやグループの外に当たるときは番号だけにする */
export function bundle(model, sc, items, frame) {
  const n = sc.tasks.length,
    groups = new Map(),
    solid = [
      ...Object.values(model.nodes).map(box),
      ...frames(model).map(f => ({ x: f.x + 12, y: f.y + 6, w: textWidth(tr(f.label), 12), h: 15 })),
    ],
    placed = [];
  const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const wires = Object.keys(model.edges).map(k => [
    k,
    route(model, k)
      .pts.slice(1)
      .map((q, i, all) => {
        const p = route(model, k).pts[i];
        return { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(p[0] - q[0]), h: Math.abs(p[1] - q[1]) };
      }),
  ]);
  for (const it of items) {
    const r = route(model, it.step.edge, it.f, n),
      key = `${it.step.edge} ${r.below}`;
    if (!groups.has(key))
      groups.set(key, { edge: it.step.edge, below: r.below, h: r.line.h, mid: r.line.mid, rows: [] });
    groups.get(key).rows.push(it);
  }
  return [...groups.values()].map(g => {
    const at = items.filter(i => i.step.edge === g.edge).map(i => route(model, g.edge, i.f, n).line.at),
      [dx, dy] = model.edges[g.edge].labelShift ?? [0, 0];
    const lay = texts =>
      texts.map((t, k) =>
        g.h
          ? {
              x: g.mid,
              y: (g.below ? Math.max(...at) + 19 + k * 17 : Math.min(...at) - 9 - (texts.length - 1 - k) * 17) + dy,
              anchor: 'middle',
              ...t,
            }
          : {
              x: (g.below ? Math.max(...at) + 10 : Math.min(...at) - 10) + dx,
              y: g.mid + (k - (texts.length - 1) / 2) * 17,
              anchor: g.below ? 'start' : 'end',
              ...t,
            },
      );
    const full = lay(g.rows.map(i => ({ text: `${i.ref} ${i.text}`, f: i.f, fail: i.step.fail }))),
      rects = full.map(l => labelBox(l, l.text));
    const bad = rects.some(
      b =>
        b.x < frame.x ||
        b.y < frame.y ||
        b.x + b.w > frame.x + frame.w ||
        b.y + b.h > frame.y + frame.h ||
        [...solid, ...placed].some(o => hits(b, o)) ||
        wires.some(([k, segs]) => k !== g.edge && segs.some(o => hits(b, o))),
    );
    // 番号だけにするときも、タスクごとに色を分ける
    const rows = bad
      ? lay(
          [...new Set(g.rows.map(i => i.f))].map(f => ({
            text: g.rows
              .filter(i => i.f === f)
              .map(i => i.ref)
              .join(', '),
            f,
            fail: g.rows.some(i => i.f === f && i.step.fail),
          })),
        )
      : full;
    placed.push(...rows.map(l => labelBox(l, l.text)));
    return { edge: g.edge, compact: bad, rows };
  });
}

/** シーケンス図の列。指定がなければ、タスクの出現順に並べる */
export function participants(model, sc) {
  if (sc.participants) return sc.participants.map(p => (typeof p === 'string' ? { node: p } : p));
  const seen = [];
  sc.tasks.forEach(f => f.steps.forEach(s => ends(model, s).forEach(n => seen.includes(n) || seen.push(n))));
  return seen.map(node => ({ node }));
}
export const column = (cols, node, taskId) => {
  const i = cols.findIndex(c => c.node === node && c.task === taskId);
  return i >= 0 ? i : cols.findIndex(c => c.node === node && !c.task);
};
