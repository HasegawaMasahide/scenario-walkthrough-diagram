// 画面の描画と操作。計算は core.mjs の関数を使う。 / Rendering and controls. Calculations live in core.mjs.
const PAGE = `<!doctype html>\n${document.documentElement.outerHTML}`,
  params = new URLSearchParams(location.search);
// 出すシナリオは ?chapter=、?only=、書き出し時の指定の順に決める。図は常に全体を描く / Scenarios: ?chapter=, ?only=, then the build option. The diagram is always complete
const MODEL = (() => {
  const asked = params.get('chapter')
    ? { chapter: params.get('chapter') }
    : params.get('only')
      ? { only: params.get('only').split(',') }
      : PICK;
  try {
    return select(SOURCE, asked);
  } catch {
    return select(SOURCE, PICK);
  }
})();
/** モデルの中の場所。図に出ているテキストを、モデルのどの値に書き戻すかを決める */
const where = {
  chapter: key => {
    const i = (SOURCE.chapters ?? []).findIndex(c => c.id === (params.get('chapter') ?? PICK.chapter));
    return MODEL !== SOURCE && SOURCE.chapters?.[i]?.[key] != null ? ['chapters', i, key] : [key];
  },
  scenario: (sc, ...rest) => ['scenarios', SOURCE.scenarios.indexOf(sc), ...rest],
  task: (f, ...rest) => where.scenario(sc, sc.flows && sc.flows === sc.tasks ? 'flows' : 'tasks', f, ...rest),
  step: (f, i, key) => where.task(f, 'steps', i, key),
  stepName: (f, i) => where.step(f, i, sc.tasks[f].steps[i].name == null ? 'text' : 'name'),
  column: (c, i) => (c.label == null ? ['nodes', c.node, 'label'] : where.scenario(sc, 'participants', i, 'label')),
};
/** 図の上で編集できるテキストの印。編集できないときは付けない */
const tag = path => (edit === 'on' ? JSON.stringify(path) : null);
const $ = id => document.getElementById(id),
  NS = 'http://www.w3.org/2000/svg',
  viewName = v => ui(v === 'graph' ? MODEL.type : 'sequence'),
  LANGS = PICK.langs ?? langsOf(MODEL); // 訳の揃った言語。チェックの時点で決まる / Languages found complete by the checker
const views = MODEL.views ?? (MODEL.type === 'state' ? ['graph'] : ['graph', 'sequence']);
const detailed = Object.values(MODEL.nodes).some(n => n.sub || n.roles),
  hasRoles = Object.values(MODEL.nodes).some(n => n.roles);
if (detailed) document.querySelector('main').classList.add('wide');
let sc,
  hist = [],
  view = views[0],
  mode = 'step',
  chosen = false,
  told = PICK.at?.lang ?? null; // 読み手が画面で選んだ言語 / The language picked on the page
const picks = new Map();
// レイアウトの調整。layout はモデルからの変更、frozen は動かしている間の表示範囲 / Layout changes, and the visible area kept while dragging
let adjusting = false,
  layout = { nodes: {}, edges: {} },
  frozen = null,
  guide = null;
// 編集欄の中の図だけが受け取る、編集の状態。null：編集欄のない画面。closed：編集欄を閉じている。on：図の上で編集できる。
// busy：エージェントの作業中。errors：コードにエラーがある。wait：コードが先に変わった。ended：サーバーが終わった
// Editing state, sent only to a diagram inside an editor. null means there is no editor
let edit = PICK.edit ?? null,
  undoable = false,
  writing = null, // 編集中のテキスト
  halt = null; // ドラッグをやめさせる関数
const coarse = matchMedia('(any-pointer: coarse)').matches,
  inEditor = () => edit !== null && edit !== 'closed',
  send = walkthroughEdit => parent.postMessage({ walkthroughEdit }, '*');
const BASE = baseOf(MODEL),
  past = [],
  live = !!PICK.live || params.has('live');
// モデルの styles を、描画に使う色に直す。明暗で違う色は CSS の変数にする / Resolve the styles of the model. Light and dark pairs become CSS variables
const duo = [],
  paint = c => (c == null ? undefined : typeof c === 'string' ? (PALETTE[c] ?? c) : `var(--duo${duo.push(c) - 1})`);
const STYLES = Object.fromEntries(
    Object.entries(MODEL.styles ?? {}).map(([k, v]) => [
      k,
      { ...v, color: paint(v.color), fill: paint(v.fill), text: paint(v.text) },
    ]),
  ),
  styleOf = x => STYLES[x?.style];
if (duo.length) {
  const css = k => duo.map((c, i) => `--duo${i}:${c[k]}`).join(';'),
    tag = document.createElement('style');
  tag.textContent = `:root{${css('light')}}@media(prefers-color-scheme:dark){:root:not([data-theme=light]){${css('dark')}}}:root[data-theme=dark]{${css('dark')}}`;
  document.head.append(tag);
}
/** 文字の行の見た目 */
const ink = (st, bold = st?.bold) =>
  ((st?.text ?? st?.color) ? `;fill:${st.text ?? st.color}` : '') + (bold ? ';font-weight:600' : '');
/** 種類ごとの色があるエッジは、色を変えずに、タスクの色のハイライトで今のステップを示す */
const stroke = (parent, d, st, { now, done, tone, dash, opacity, ...rest }) => {
  if (now)
    el(parent, 'path', {
      d,
      fill: 'none',
      stroke: tone,
      'stroke-width': 12,
      'stroke-opacity': 0.24,
      'stroke-linejoin': 'round',
    });
  const w = st.width ?? 1.4;
  el(parent, 'path', {
    d,
    fill: 'none',
    stroke: rest.fail ? 'var(--danger)' : (st.color ?? 'var(--line)'),
    'stroke-width': now ? Math.max(3, w + 1) : done ? w + 0.6 : w,
    'stroke-dasharray': dash || st.dash ? '5 4' : null,
    'marker-start': rest.start,
    'marker-end': rest.end,
    opacity,
  });
};
const color = f => `var(--f${f % 4})`;
const el = (parent, tag, attrs = {}, text) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  parent.appendChild(e);
  return e;
};
const btn = (parent, text, on, pressed) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.onclick = on;
  if (pressed != null) b.setAttribute('aria-pressed', pressed);
  parent.appendChild(b);
  return b;
};
// 2択の切り替え。どこを押しても反対側になるので、同じ位置を押すだけで見比べられる / Two-way toggle: pressing anywhere flips it
const toggle = (parent, group, options, now, set) => {
  const next = options.find(o => o.value !== now),
    cur = options.find(o => o.value === now),
    b = btn(parent, '', () => {
      set(next.value);
      draw();
    });
  b.className = 'toggle';
  b.setAttribute('aria-label', ui('toggle', group, cur.text, next.text));
  options.forEach(o => {
    const s = document.createElement('span');
    s.textContent = o.text;
    if (o.lang) s.lang = o.lang;
    if (o === cur) s.className = 'on';
    b.appendChild(s);
  });
};
// 3つ以上から選ぶ切り替え / Choice among three or more
const segmented = (parent, group, options, now, set) => {
  const d = document.createElement('div');
  d.className = 'seg';
  d.setAttribute('role', 'group');
  d.setAttribute('aria-label', group);
  parent.appendChild(d);
  options.forEach(o =>
    btn(
      d,
      o.text,
      () => {
        set(o.value);
        draw();
      },
      o.value === now,
    ),
  );
};
/** 値の変化を、ノードの幅に収まる形で書く。長ければ最初と最後、それでも長いか、最初と最後が同じなら、最後だけ */
const change = (chain, w) => {
  const c = (chain ?? []).filter((x, i, all) => !i || x !== all[i - 1]),
    arrow = x => x.join(' → ');
  return (
    [c, ...(c[0] === c.at(-1) ? [] : [[c[0], c.at(-1)]]), [c.at(-1)]]
      .map(arrow)
      .find(t => textWidth(t, 12) <= w - 10) ?? c.at(-1)
  );
};
const canvas = (w, h, title, x = 0, y = 0) => {
  const s = el($('stage'), 'svg', { viewBox: frozen ?? `${x} ${y} ${w} ${h}`, role: 'img', 'aria-label': title });
  s.style.maxWidth = w * 1.35 + 'px';
  if (detailed) s.style.minWidth = Math.max(560, Math.min(960, Math.round(w))) + 'px';
  const d = el(s, 'defs');
  const m = el(d, 'marker', {
    id: 'arw',
    viewBox: '0 0 10 10',
    refX: 8,
    refY: 5,
    markerWidth: 12,
    markerHeight: 12,
    markerUnits: 'userSpaceOnUse',
    orient: 'auto-start-reverse',
  });
  el(m, 'path', { d: 'M2 1L8 5L2 9', fill: 'none', stroke: 'context-stroke', 'stroke-width': 1.6 });
  return s;
};
const halo = t => {
  t.setAttribute(
    'style',
    (t.getAttribute('style') ?? '') + ';paint-order:stroke;stroke:var(--bg);stroke-width:4px;stroke-linejoin:round',
  );
  return t;
};

/** o があるときは、その中のステップを重ねて表示する。ないときは、今のステップだけを強調する */
function drawGraph(r, o) {
  const N = MODEL.nodes,
    multi = sc.tasks.length > 1,
    pos = sc.tasks.map((f, i) => {
      const l = r.log.findLast(x => x.f === i);
      return l ? ends(MODEL, l.step)[1] : (f.start ?? ends(MODEL, f.steps[0])[0]);
    });
  const used = new Set(pos),
    usedE = new Set(),
    doneE = new Set(),
    doneN = new Set(sc.tasks.map(f => f.start ?? ends(MODEL, f.steps[0])[0]));
  sc.tasks.forEach(f =>
    f.steps.forEach(s => {
      usedE.add(s.edge);
      [...ends(MODEL, s), ...(MODEL.edges[s.edge].via ?? [])].forEach(n => used.add(n));
    }),
  );
  r.log.forEach(l => {
    doneE.add(l.step.edge);
    ends(MODEL, l.step).forEach(n => doneN.add(n));
  });
  const cur = o ? [] : sc.tasks.map((f, i) => r.log.findLast(x => x.f === i)),
    show = sc.show?.(r.state) ?? {},
    warn = new Set(sc.warn?.((o ?? r).state) ?? []),
    down = new Set(sc.down ?? []);
  const hotE = new Set(o?.items.map(l => l.step.edge)),
    touched = new Set(o ? o.items.flatMap(l => ends(MODEL, l.step)) : pos);
  if (o) {
    doneE.clear();
    doneN.clear();
    touched.forEach(n => doneN.add(n));
  }
  // サブラベルかロールがあるときは、進める前は全体を見せ、進めたら使わない部分を薄くする
  const bold = adjusting && !inEditor(),
    all0 = bold || (detailed && !(o ? o.items : hist).length),
    faded = detailed ? 0.45 : 0.3,
    using = o ? o.roles : inUse(MODEL, sc, r);
  const groups = frames(MODEL);
  const all = [
    ...Object.values(N).map(box),
    ...groups,
    ...Object.keys(MODEL.edges).flatMap(k => route(MODEL, k).pts.map(p => ({ x: p[0], y: p[1], w: 0, h: 0 }))),
  ];
  const room = bold ? 40 : 0,
    x0 = Math.min(...all.map(b => b.x)) - 24 - room,
    y0 = Math.min(...all.map(b => b.y)) - 30 - room,
    x1 = Math.max(...all.map(b => b.x + b.w)) + 24 + room,
    y1 = Math.max(...all.map(b => b.y + b.h)) + 34 + room;
  const s = canvas(x1 - x0, y1 - y0, ui('titled', tr(MODEL.title), viewName('graph')), x0, y0);
  groups.forEach(g => {
    const st = styleOf(g),
      into = g.depth && !all0 && !g.nodes.some(n => used.has(n) || down.has(n)) ? el(s, 'g', { opacity: faded }) : s;
    el(into, 'rect', {
      x: g.x,
      y: g.y,
      width: g.w,
      height: g.h,
      rx: g.depth ? 10 : 12,
      fill: st?.fill ?? 'none',
      stroke: st?.color ?? 'var(--line)',
      'stroke-dasharray': !st || st.dash ? '6 4' : null,
      'stroke-width': st ? (st.width ?? 1.2) : 0.8,
    });
    el(
      into,
      'text',
      {
        class: 's',
        x: g.x + 12,
        y: g.y + 18,
        style: st && (st.text || st.bold) ? ink({ text: st.text, bold: st.bold }) : null,
        'data-text': tag(['groups', g.index, 'label']),
      },
      tr(g.label),
    );
  });
  const drawNow = (c, i) =>
    styleOf(MODEL.edges[c.step.edge])
      ? stroke(s, route(MODEL, c.step.edge, i, sc.tasks.length).d, styleOf(MODEL.edges[c.step.edge]), {
          now: true,
          tone: c.step.fail ? 'var(--danger)' : color(i),
          fail: c.step.fail,
          dash: MODEL.edges[c.step.edge].async,
          [c.step.back ? 'start' : 'end']: 'url(#arw)',
        })
      : el(s, 'path', {
          d: route(MODEL, c.step.edge, i, sc.tasks.length).d,
          fill: 'none',
          stroke: c.step.fail ? 'var(--danger)' : color(i),
          'stroke-width': 3,
          'stroke-dasharray': MODEL.edges[c.step.edge].async ? '6 4' : null,
          [c.step.back ? 'marker-start' : 'marker-end']: 'url(#arw)',
        });
  for (const k in MODEL.edges) {
    const e = MODEL.edges[k],
      now = cur.some(c => c?.step.edge === k);
    if ((now && (!multi || styleOf(e))) || hotE.has(k)) continue;
    const did = doneE.has(k),
      c = did && !multi ? color(0) : 'var(--line)',
      st = styleOf(e);
    if (st) {
      stroke(s, route(MODEL, k).d, st, {
        done: did,
        dash: e.async,
        end: now ? null : 'url(#arw)',
        opacity: all0 || did ? null : usedE.has(k) ? 0.55 : 0.2,
      });
      continue;
    }
    el(s, 'path', {
      d: route(MODEL, k).d,
      fill: 'none',
      stroke: c,
      'stroke-width': did ? 1.8 : 1,
      'stroke-dasharray': e.async ? '5 4' : null,
      'marker-end': now ? null : 'url(#arw)',
      opacity: usedE.has(k) || all0 ? null : 0.25,
    });
  }
  // 途中にノードがあるエッジは、ノードの下に現在のエッジを引く
  sc.tasks.forEach((f, i) => {
    const c = cur[i];
    if (c && MODEL.edges[c.step.edge].via) drawNow(c, i);
  });
  // 重ねて表示するエッジ。同じタスクが行きと帰りに使うエッジは、両端に矢印を付ける
  const drawAll = via =>
    hotE.forEach(
      k =>
        !!MODEL.edges[k].via === via &&
        sc.tasks.forEach((f, i) => {
          const mine = o.items.filter(l => l.f === i && l.step.edge === k);
          if (!mine.length) return;
          const d = route(MODEL, k, i, sc.tasks.length).d,
            st = styleOf(MODEL.edges[k]),
            fail = mine.some(l => l.step.fail),
            tone = fail ? 'var(--danger)' : color(i),
            end = mine.some(l => !l.step.back) ? 'url(#arw)' : null,
            start = mine.some(l => l.step.back) ? 'url(#arw)' : null;
          if (st) stroke(s, d, st, { now: true, tone, fail, dash: MODEL.edges[k].async, start, end });
          else
            el(s, 'path', {
              d,
              fill: 'none',
              stroke: tone,
              'stroke-width': 2.4,
              'stroke-dasharray': MODEL.edges[k].async ? '6 4' : null,
              'marker-end': end,
              'marker-start': start,
            });
        }),
    );
  drawAll(true);
  for (const k in N) {
    const n = N[k],
      b = box(n),
      here = touched.has(k),
      v = o ? change(o.values[k], b.w) : tr(show[k]),
      st = styleOf(n),
      hot = here && !multi && !st && !o,
      rx = n.shape === 'end' ? b.h / 2 : 8;
    const g = el(s, 'g', { opacity: used.has(k) || down.has(k) || all0 ? null : faded });
    if (detailed) el(s, 'rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 8, fill: 'var(--bg)' }).after(g);
    // 種類ごとの枠線があるノードは、枠線を変えずに、外側のハイライトで今の位置を示す
    if (st && !o)
      sc.tasks
        .map((f, i) => i)
        .filter(i => pos[i] === k)
        .forEach((i, j) => {
          const o = 4 + j * 6;
          el(g, 'rect', {
            x: b.x - o,
            y: b.y - o,
            width: b.w + o * 2,
            height: b.h + o * 2,
            rx: rx + o,
            fill: 'none',
            stroke: color(i),
            'stroke-width': 6,
            'stroke-opacity': 0.3,
          });
        });
    el(g, 'rect', {
      x: b.x,
      y: b.y,
      width: b.w,
      height: b.h,
      rx,
      fill: down.has(k) ? 'var(--danger-bg)' : hot ? 'var(--f0-bg)' : (st?.fill ?? 'var(--card)'),
      stroke: down.has(k)
        ? 'var(--danger)'
        : (st?.color ?? (hot || (!multi && doneN.has(k)) ? color(0) : here ? 'var(--ink)' : 'var(--line)')),
      'stroke-width': st ? (st.width ?? 1.5) + (o && here ? 1 : 0) : here ? 2.2 : 1,
      'stroke-dasharray': down.has(k) || st?.dash ? '4 3' : null,
    });
    const name = st?.text ? `fill:${st.text}` : null;
    const bands = st && !o ? pos.filter(p => p === k).length : 0,
      stopped = () => {
        const t = el(
          g,
          'text',
          {
            class: 's',
            x: n.x,
            y: b.y + b.h + (bands ? 12 + bands * 6 : 16),
            'text-anchor': 'middle',
            style: 'fill:var(--danger)',
          },
          ui('down'),
        );
        if (st) halo(t);
      };
    const two = v != null && v !== '',
      { sub, roles } = detail(n),
      red = warn.has(k) ? 'fill:var(--danger);font-weight:600' : null;
    if (sub.length + roles.length) {
      const top = roles.length ? b.y + 21 : n.y - (sub.length * 16 + (two ? 18 : 0)) / 2 + 5,
        y0 = top + sub.length * 16 + 9;
      el(g, 'text', { class: 'b', x: n.x, y: top, 'text-anchor': 'middle', style: name, 'data-name': k }, tr(n.label));
      sub.forEach((t, i) =>
        el(
          g,
          'text',
          { class: 's', x: n.x, y: top + (i + 1) * 16, 'text-anchor': 'middle', style: ink(styleOf(t)) || null },
          t.text,
        ),
      );
      if (roles.length)
        for (const y of [y0, y0 + roles.length * 20 + 4])
          el(g, 'path', { d: `M${b.x + 8} ${y}H${b.x + b.w - 8}`, stroke: 'var(--rule)' });
      roles.forEach(({ key, text, style }, i) => {
        const on = down.has(k) ? [] : (using[`${k} ${key}`] ?? []),
          y = y0 + 2 + i * 20,
          w = (b.w - 12) / (on.length || 1);
        on.forEach((f, j) =>
          el(g, 'rect', { x: b.x + 6 + j * w, y: y + 1, width: w, height: 18, fill: color(f), 'fill-opacity': 0.16 }),
        );
        on.forEach((f, j) =>
          el(
            g,
            'text',
            { class: 's', x: b.x + 10 + j * 8, y: y + 14, style: `fill:${color(f)};font-weight:600` },
            multi ? sc.tasks[f].id : '▶',
          ),
        );
        el(
          g,
          'text',
          {
            x: b.x + 28,
            y: y + 14,
            style: 'font-size:12px' + ink(STYLES[style], on.length > 0 || STYLES[style]?.bold),
          },
          text,
        );
      });
      if (two)
        el(
          g,
          'text',
          {
            class: 's',
            x: n.x,
            y: roles.length ? y0 + roles.length * 20 + 19 : top + sub.length * 16 + 18,
            'text-anchor': 'middle',
            style: red ?? 'fill:var(--ink)',
          },
          v,
        );
      if (down.has(k)) stopped();
      continue;
    }
    el(
      g,
      'text',
      { class: 'b', x: n.x, y: n.y + (two ? -4 : 5), 'text-anchor': 'middle', style: name, 'data-name': k },
      tr(n.label),
    );
    if (two)
      el(
        g,
        'text',
        {
          class: 's',
          x: n.x,
          y: n.y + 15,
          'text-anchor': 'middle',
          style: warn.has(k) ? 'fill:var(--danger);font-weight:600' : null,
        },
        v,
      );
    if (down.has(k)) stopped();
  }
  if (o) {
    drawAll(false);
    const labels = bundle(MODEL, sc, o.items, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    o.compact = labels.some(g => g.compact);
    labels.forEach(g => {
      const st = styleOf(MODEL.edges[g.edge]);
      g.rows.forEach(l =>
        halo(
          el(
            s,
            'text',
            {
              class: 'b',
              x: l.x,
              y: l.y,
              'text-anchor': l.anchor,
              style: `fill:${l.fail ? 'var(--danger)' : st && !multi ? (st.text ?? 'var(--ink)') : color(l.f)}`,
              'data-text': l.i == null ? null : tag(where.step(l.f, l.i, 'text')),
            },
            l.text,
          ),
        ),
      );
    });
    return;
  }
  sc.tasks.forEach((f, i) => {
    const c = cur[i],
      next = f.steps[r.counts[i]],
      wait = blockers(sc, r.counts, i),
      tone = c?.step.fail ? 'var(--danger)' : color(i);
    if (c) {
      const g = route(MODEL, c.step.edge, i, sc.tasks.length);
      if (!MODEL.edges[c.step.edge].via) drawNow(c, i);
      const st = styleOf(MODEL.edges[c.step.edge]);
      halo(
        el(
          s,
          'text',
          {
            class: 'b',
            x: g.label.x,
            y: g.label.y,
            'text-anchor': g.label.anchor,
            style: `fill:${st && !multi && !c.step.fail ? (st.text ?? 'var(--ink)') : tone}`,
            'data-text': tag(where.step(i, c.i, 'text')),
          },
          c.text,
        ),
      );
    }
    if (next && wait.length && next.edge !== c?.step.edge) {
      const g = route(MODEL, next.edge, i, sc.tasks.length).label;
      halo(
        el(
          s,
          'text',
          { x: g.x, y: g.y, 'text-anchor': g.anchor, style: 'fill:var(--sub)' },
          ui('waiting', wait.join(ui('and'))),
        ),
      );
    }
    if (multi) {
      const b = box(N[pos[i]]),
        x = i % 4 < 2 ? b.x : b.x + b.w,
        y = i % 2 ? b.y + b.h : b.y;
      el(s, 'circle', {
        cx: x,
        cy: y,
        r: 10,
        fill: 'var(--card)',
        stroke: color(i),
        'stroke-width': 2,
        'stroke-dasharray': next && wait.length ? '3 3' : null,
      });
      el(
        s,
        'text',
        { class: 's', x, y: y + 4, 'text-anchor': 'middle', style: `fill:${color(i)};font-weight:600` },
        f.id,
      );
    }
  });
}

function drawSequence(r, o) {
  const shown = new Set(o?.items.map(l => l.k));
  const cols = participants(MODEL, sc),
    total = sc.tasks.reduce((a, f) => a + f.steps.length, 0),
    col = (n, f) => column(cols, n, sc.tasks[f].id);
  const head = Math.max(108, ...cols.map(c => Math.ceil(textWidth(tr(c.label ?? MODEL.nodes[c.node].label)) + 14)));
  let gap = head + 10;
  const fit = (t, a, b) => {
    if (a !== b) gap = Math.max(gap, (textWidth(t) + 22) / Math.abs(a - b));
  };
  [...sampleRun(sc), ...r.log].forEach(l => {
    const [p, q] = ends(MODEL, l.step);
    fit(l.text, col(p, l.f), col(q, l.f));
  });
  const X = i => head / 2 + 10 + i * gap,
    Y = k => 88 + k * 32,
    at = ref => {
      const p = parseRef(sc, ref);
      return r.log.findIndex(l => l.f === p.task && l.i === p.step);
    };
  const right = X(cols.length - 1) + head / 2 + 6,
    w = right + (sc.watch ? 120 : 10),
    h = Y(total) + 4,
    s = canvas(w, h, ui('titled', tr(MODEL.title), viewName('sequence'))),
    last = r.log.length - 1;
  for (const b of sc.watch ?? []) {
    const a = at(b.from),
      z = at(b.to),
      m = at(b.when);
    if (a < 0 || m < a || (z >= 0 && m > z) || (o && ![a, z, m].every(k => shown.has(k)))) continue;
    const y1 = Y(a) + 4,
      y2 = z < 0 ? Y(last) + 12 : Y(z) - 4;
    el(s, 'rect', { x: 8, y: y1, width: w - 16, height: y2 - y1, rx: 4, fill: 'var(--danger)', 'fill-opacity': 0.09 });
    tr(b.text)
      .split('\n')
      .forEach((t, i, all) =>
        el(
          s,
          'text',
          {
            class: 's',
            x: w - 16,
            y: (y1 + y2) / 2 + 4 + (i - (all.length - 1) / 2) * 15,
            'text-anchor': 'end',
            style: 'fill:var(--danger);font-weight:600',
          },
          t,
        ),
      );
  }
  const show = sc.show?.(r.state) ?? {},
    warn = new Set(sc.warn?.(r.state) ?? []),
    down = new Set(sc.down ?? []);
  cols.forEach((c, i) => {
    const users = sc.tasks
        .map((f, k) => (f.steps.some(x => ends(MODEL, x).some(n => col(n, k) === i)) ? k : -1))
        .filter(k => k >= 0),
      own = users.length === 1 ? users[0] : null,
      st = styleOf(MODEL.nodes[c.node]);
    el(s, 'line', { x1: X(i), x2: X(i), y1: 52, y2: h - 6, stroke: 'var(--line)', 'stroke-dasharray': '3 4' });
    el(s, 'rect', {
      x: X(i) - head / 2,
      y: 6,
      width: head,
      height: 46,
      rx: 8,
      fill: down.has(c.node) ? 'var(--danger-bg)' : (st?.fill ?? 'var(--card)'),
      stroke: down.has(c.node)
        ? 'var(--danger)'
        : (st?.color ?? (own != null && sc.tasks.length > 1 ? color(own) : 'var(--line)')),
      'stroke-width': st ? (st.width ?? 1.5) : null,
      'stroke-dasharray': st?.dash ? '4 3' : null,
    });
    const key = c.node + (c.task ? ':' + c.task : ''),
      v = down.has(c.node)
        ? ui('down')
        : o
          ? change(o.values[key] ?? (c.task ? [''] : o.values[c.node]), head)
          : tr(show[c.node + (c.task ? ':' + c.task : '')] ?? (c.task ? '' : show[c.node]));
    el(
      s,
      'text',
      {
        class: 'b',
        x: X(i),
        y: v ? 25 : 34,
        'text-anchor': 'middle',
        style: st?.text ? `fill:${st.text}` : null,
        'data-text': tag(where.column(c, i)),
      },
      tr(c.label ?? MODEL.nodes[c.node].label),
    );
    if (v)
      el(
        s,
        'text',
        {
          class: 's',
          x: X(i),
          y: 43,
          'text-anchor': 'middle',
          style: warn.has(c.node) || down.has(c.node) ? 'fill:var(--danger);font-weight:600' : null,
        },
        v,
      );
    if (own == null) return;
    const hit = r.log
      .map((l, k) => (l.f === own && ends(MODEL, l.step).some(n => col(n, own) === i) ? k : -1))
      .filter(k => k >= 0);
    if (!hit.length) return;
    const more = sc.tasks[own].steps.slice(r.counts[own]).some(x => ends(MODEL, x).some(n => col(n, own) === i)),
      y = Y(hit[0]) - 4;
    el(s, 'rect', {
      x: X(i) - 4,
      y,
      width: 8,
      height: (more ? Y(last) + 12 : Y(hit.at(-1)) + 4) - y,
      rx: 2,
      fill: 'var(--card)',
      stroke: color(own),
    });
  });
  r.log.forEach((l, k) => {
    const [p, q] = ends(MODEL, l.step).map(n => X(col(n, l.f))),
      now = o ? shown.has(k) : l.i === r.counts[l.f] - 1,
      pale = o && !now ? 0.4 : null,
      d = Math.sign(q - p),
      tone = l.step.fail ? 'var(--danger)' : color(l.f),
      st = styleOf(MODEL.edges[l.step.edge]),
      multi = sc.tasks.length > 1;
    if (st)
      stroke(s, `M${p + d * 6} ${Y(k)}H${q - d * 6}`, st, {
        now,
        tone,
        fail: l.step.fail,
        dash: MODEL.edges[l.step.edge].async,
        end: 'url(#arw)',
        opacity: pale,
      });
    else
      el(s, 'path', {
        d: `M${p + d * 6} ${Y(k)}H${q - d * 6}`,
        fill: 'none',
        stroke: tone,
        'stroke-width': now ? 3 : 1.2,
        'stroke-dasharray': MODEL.edges[l.step.edge].async ? '5 4' : null,
        'marker-end': 'url(#arw)',
        opacity: pale,
      });
    halo(
      el(
        s,
        'text',
        {
          class: now ? 'b' : 's',
          x: (p + q) / 2,
          y: Y(k) - (now ? 8 : 6),
          'text-anchor': 'middle',
          opacity: pale,
          'data-text': tag(where.step(l.f, l.i, 'text')),
          style:
            st && !multi && !l.step.fail
              ? now
                ? `fill:${st.text ?? 'var(--ink)'}`
                : ''
              : now || (st && multi)
                ? `fill:${tone}`
                : '',
        },
        l.text,
      ),
    );
  });
}

const multiTask = () => sc.tasks.length > 1,
  node = (tag, cls, ...kids) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.append(...kids);
    return e;
  };
/** 編集できる印を付けたテキスト。編集できないときは、ただの文 */
const word = (text, path) => {
  const key = text && tag(path);
  return key ? mark(node('span', '', text), key) : (text ?? '');
};
const mark = (e, key) => {
  if (key) {
    e.dataset.text = key;
    e.title = ui(plainly(key) ? 'editText' : 'editCode');
  } else {
    delete e.dataset.text;
    e.removeAttribute('title');
  }
  return e;
};
function draw() {
  const focus = document.activeElement,
    host = focus?.closest?.('#scenarios,#modes,#views,#langs,#adjust,#panel,#tools'),
    grip = focus?.dataset?.grip,
    place = host ? [...host.querySelectorAll('button,input')].indexOf(focus) : -1;
  ['stage', 'scenarios', 'modes', 'views', 'langs', 'adjust', 'panel', 'tools', 'info'].forEach(i =>
    $(i).replaceChildren(),
  );
  document.documentElement.lang = getLang();
  document.title = $('title').textContent = tr(MODEL.title);
  $('lead').textContent = tr(MODEL.lead) ?? '';
  mark($('title'), tag(where.chapter('title')));
  mark($('lead'), MODEL.lead == null ? null : tag(where.chapter('lead')));
  if (LANGS.length > 1)
    toggle(
      $('langs'),
      ui('language'),
      LANGS.map(l => ({ value: l, text: UI[l].langName, lang: l })),
      getLang(),
      l => {
        told = l;
        setLang(l);
      },
    );
  if (MODEL.scenarios.length > 1)
    MODEL.scenarios.forEach(x =>
      mark(
        btn(
          $('scenarios'),
          tr(x.name),
          () => {
            pick(x);
            draw();
          },
          x === sc,
        ),
        tag(where.scenario(x, 'name')),
      ),
    );
  else $('scenarios').append(mark(node('strong', '', tr(sc.name)), tag(where.scenario(sc, 'name'))));
  segmented(
    $('modes'),
    ui('display'),
    [
      ['step', 'modeStep'],
      ['all', 'modeAll'],
      ['pick', 'modePick'],
    ].map(([value, key]) => ({ value, text: ui(key) })),
    mode,
    setMode,
  );
  if (views.length > 1)
    toggle(
      $('views'),
      ui('views'),
      views.map(v => ({ value: v, text: viewName(v) })),
      view,
      v => {
        view = v;
      },
    );
  (mode === 'step' ? drawSteps : drawTogether)();
  keys();
  if (inEditor()) editor();
  else if (view === 'graph') adjuster();
  if (grip)
    (
      $('stage').querySelector(`[data-grip="${CSS.escape(grip)}"]`) ??
      $('stage').querySelector(`[data-grip^="${CSS.escape(grip.split(':').slice(0, 2).join(':'))}"]`)
    )?.focus({ preventScroll: true });
  if (place >= 0) host.querySelectorAll('button,input')[place]?.focus();
  report();
}
const say = keys => {
  $('legend').textContent = keys
    .filter(Boolean)
    .map(k => ui(k))
    .join(getLang() === 'ja' ? '' : ' ');
};
const info = (k, v, bad) => {
  if (v == null || v === '') return;
  $('info').append(node('dt', '', k), node('dd', bad ? 'bad' : '', ...[v].flat()));
};
const asynchronous = () => Object.values(MODEL.edges).some(e => e.async);
const afterText = x => {
  const after = [x.after ?? []].flat();
  return after.length ? ui('after', after.join(ui('and'))) : '';
};
function lane(f, i) {
  const d = node('section', 'lane'),
    hd = node('header'),
    nm = node('span', '', multiTask() ? ui('named', f.id, '') : '', word(tr(f.name), where.task(i, 'name'))),
    ol = node('ol');
  if (multiTask()) nm.style.color = color(i);
  hd.append(nm);
  d.append(hd, ol);
  return { d, hd, ol };
}

/** ステップごとの表示。今のステップだけを強調し、1つずつ進める */
function drawSteps() {
  const r = replay(sc, hist),
    multi = multiTask(),
    last = r.log.at(-1),
    end = sc.tasks.every((f, i) => r.counts[i] === f.steps.length);
  (view === 'graph' ? drawGraph : drawSequence)(r);
  const waits = sc.exclusive || sc.tasks.some(f => f.steps.some(x => x.after));
  say([
    Object.values(MODEL.edges).some(styleOf)
      ? multi
        ? 'legendMultiBand'
        : 'legendBand'
      : multi
        ? 'legendMulti'
        : 'legendSingle',
    multi && view === 'graph' && waits && 'legendWait',
    asynchronous() && 'legendAsync',
    view === 'graph' && hasRoles && 'legendRoles',
    view === 'graph' && 'legendUnused',
  ]);
  const go = i => {
      hist.push(i);
      draw();
    },
    undo = () => {
      hist.pop();
      draw();
    };
  if (multi) {
    const lanes = node('div', 'lanes');
    $('panel').append(lanes);
    sc.tasks.forEach((f, i) => {
      const { d, hd, ol } = lane(f, i),
        wait = blockers(sc, r.counts, i),
        next = f.steps[r.counts[i]];
      lanes.append(d);
      const b = btn(
        hd,
        !next ? ui('done') : wait.length ? ui('waiting', wait.join(ui('and'))) : ui('advance', f.id),
        () => go(i),
      );
      b.disabled = !next || wait.length > 0;
      b.dataset.task = f.id;
      f.steps.forEach((x, k) =>
        ol.append(
          node(
            'li',
            k === r.counts[i] - 1 ? 'did cur' : k < r.counts[i] ? 'did' : '',
            `${f.id}${k + 1} `,
            word(stepName(x), where.stepName(i, k)),
            afterText(x),
          ),
        ),
      );
    });
  }
  const T = $('tools');
  const back = btn(T, ui(multi ? 'undo' : 'prev'), undo);
  back.disabled = !hist.length;
  if (!multi) {
    const n = btn(T, ui('next'), () => go(0));
    n.disabled = end;
    n.id = 'next';
  }
  btn(T, ui('reset'), () => {
    hist = [];
    draw();
  });
  (sc.presets ?? []).forEach(p =>
    btn(T, tr(p.name), () => {
      hist = toHistory(sc, p.order);
      draw();
    }),
  );
  if (!multi) {
    const c = node(
      'span',
      '',
      hist.length ? ui('step', hist.length, sc.tasks[0].steps.length) : ui('notStartedOf', sc.tasks[0].steps.length),
    );
    c.style.color = 'var(--sub)';
    T.append(c);
  }
  if (multi) info(ui('order'), hist.length ? label(sc, hist) : ui('notStarted'));
  for (const [k, v] of Object.entries(tr(last?.step.info) ?? {})) info(k, tr(v));
  const res = sc.result?.(r.state, end);
  if (res && (end || res.text)) info(ui('result'), tr(res.text), res.bad);
  $('live').textContent = last
    ? ui('live', ...ends(MODEL, last.step).map(n => tr(MODEL.nodes[n].label)), last.text)
    : ui('notStarted');
}

/** 全部、または選んだステップを重ねた表示。順序は、ステップごとで進めた分に残りを補ったもの */
function drawTogether() {
  const full = complete(sc, hist),
    r = replay(sc, full),
    mine = mode === 'pick' ? picks.get(sc) : null,
    o = overlay(MODEL, sc, full, mine),
    multi = multiTask(),
    end = full.length === sc.tasks.reduce((a, f) => a + f.steps.length, 0);
  (view === 'graph' ? drawGraph : drawSequence)(r, o);
  const graph = view === 'graph',
    changed = Object.values(o.values).some(c => c.length > 1);
  say([
    mode === 'all' ? 'legendAll' : 'legendPick',
    asynchronous() && 'legendAsync',
    graph && hasRoles && 'legendRolesShown',
    changed && 'legendChange',
    o.compact && 'legendCompact',
    graph && 'legendUnused',
    multi && hist.length < full.length && 'legendFill',
  ]);
  const lanes = node('div', 'lanes'),
    texts = new Map(r.log.map(l => [`${l.f}:${l.i}`, l.text]));
  $('panel').append(lanes);
  sc.tasks.forEach((f, i) => {
    const { d, ol } = lane(f, i);
    lanes.append(d);
    f.steps.forEach((x, k) => {
      const key = `${i}:${k}`,
        name = stepName(x),
        t = texts.get(key),
        line = [
          `${refOf(sc, i, k)} `,
          word(name, where.stepName(i, k)),
          `${t && t !== name ? ui('detail', t) : ''}${afterText(x)}`,
        ];
      if (!mine) return ol.append(node('li', 'on', ...line));
      const box = node('input');
      box.type = 'checkbox';
      box.checked = mine.has(key);
      box.onchange = () => {
        box.checked ? mine.add(key) : mine.delete(key);
        draw();
      };
      ol.append(node('li', box.checked ? 'on' : '', node('label', '', box, ...line)));
    });
  });
  if (mine) {
    const every = sc.tasks.flatMap((f, i) => f.steps.map((_, k) => `${i}:${k}`));
    btn($('tools'), ui('pickAll'), () => {
      every.forEach(k => mine.add(k));
      draw();
    }).disabled = every.every(k => mine.has(k));
    btn($('tools'), ui('pickNone'), () => {
      mine.clear();
      draw();
    }).disabled = !mine.size;
  }
  const on = new Set(o.items.map(l => l.k));
  if (multi)
    info(
      ui('order'),
      r.log.flatMap((l, k) => [
        k ? ' → ' : '',
        mine && on.has(k) ? node('strong', '', refOf(sc, l.f, l.i)) : refOf(sc, l.f, l.i),
      ]),
    );
  o.items.forEach(l =>
    info(
      l.ref,
      Object.entries(tr(l.step.info) ?? {})
        .map(([k, v]) => ui('named', k, tr(v)))
        .join(ui('sep')),
    ),
  );
  const res = sc.result?.(r.state, end);
  if (res && end) info(ui('result'), tr(res.text), res.bad);
  $('live').textContent = ui('liveAll', o.items.length);
}
/** 選択の初期値は、ステップごとの表示で強調していたステップ */
function setMode(m) {
  mode = m;
  chosen = true;
  if (m === 'pick' && !picks.has(sc)) {
    const { counts } = replay(sc, hist);
    picks.set(sc, new Set(counts.flatMap((c, f) => (c ? [`${f}:${c - 1}`] : []))));
  }
}
const display = () =>
  mode !== 'pick'
    ? mode
    : [...picks.get(sc)]
        .map(k => k.split(':').map(Number))
        .sort((a, b) => a[0] - b[0] || a[1] - b[1])
        .map(([f, i]) => sc.tasks[f].id + (i + 1))
        .join(',') || 'pick';
function showAs(spec) {
  try {
    const d = parseDisplay(sc, spec);
    if (d.mode === 'pick') picks.set(sc, d.picks);
    mode = d.mode;
    return true;
  } catch {
    return false;
  }
}
// 埋め込まれたときは、親のページに高さと今の位置を伝える / When embedded, tell the parent page the height and position
function report() {
  if (parent !== window)
    parent.postMessage(
      {
        walkthrough: {
          height: Math.ceil(document.querySelector('main').getBoundingClientRect().height),
          scenario: SOURCE.scenarios.indexOf(sc),
          order: label(sc, hist),
          view,
          display: display(),
          chosen,
          lang: told,
          layout,
          adjust: adjusting,
          edit,
          undo: undoable,
        },
      },
      '*',
    );
}
// ---- レイアウトの調整 / Adjusting the layout
/** 動かした結果を確定する。past は「レイアウトを1つ戻す」に使う */
function settle(next) {
  if (next && JSON.stringify(next) !== JSON.stringify(layout)) {
    past.push(layout);
    layout = next;
  }
  place(MODEL, BASE, layout);
  draw();
}
const listing = () => listLayout(layout) && `${ui('adjustHead', tr(MODEL.title))}\n${listLayout(layout)}`;
/** 今のレイアウトを入れたHTML。この画面のもとのHTMLのうち、モデルの値だけを書き換える */
function adjusted() {
  const from = PAGE.indexOf('const SOURCE = ('),
    to = PAGE.indexOf('\nconst PICK = ', from),
    src = patchLayout(PAGE.slice(from, to), layout);
  return src && PAGE.slice(0, from) + src + PAGE.slice(to);
}
function adjuster() {
  const p = $('adjust');
  if (!adjusting) {
    btn(p, ui('adjust'), () => {
      adjusting = true;
      draw();
    });
    return;
  }
  grips($('stage').firstChild);
  p.append(node('p', '', ui('adjustHelp') + (live ? (getLang() === 'ja' ? '' : ' ') + ui('adjustLive') : '')));
  const row = node('div', 'row'),
    moved = !!listLayout(layout);
  p.append(row);
  btn(row, ui('adjustEnd'), () => {
    adjusting = false;
    draw();
  });
  btn(row, ui('adjustUndo'), () => {
    layout = past.pop();
    settle();
  }).disabled = !past.length;
  btn(row, ui('adjustReset'), () => settle({ nodes: {}, edges: {} })).disabled = !moved;
  if (live || !moved) return;
  const area = document.createElement('textarea'),
    text = listing();
  Object.assign(area, { readOnly: true, value: text, rows: Math.min(8, text.split('\n').length) });
  area.setAttribute('aria-label', ui('adjustList'));
  btn(row, ui('adjustCopy'), async e => {
    const b = e.currentTarget;
    area.select();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      if (!document.execCommand('copy')) return;
    }
    b.textContent = ui('adjustCopied');
  });
  const html = adjusted();
  if (html)
    btn(row, ui('adjustSave'), () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      a.download = decodeURIComponent(location.pathname.split('/').pop() || '')
        .replace(/(\.html?)?$/, '.html')
        .replace(/^\.html$/, 'diagram.html');
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  p.append(Object.assign(node('p', '', ui('adjustKeep')), { style: 'margin:8px 0 0' }), area);
}
// ---- 編集欄の中の図。モードを切り替えずに、動かすのもテキストを直すのも、いつでもできる / Inside an editor
/** 図の下の案内と、つかむ所 */
function editor() {
  const p = $('adjust'),
    row = node('div', 'row'),
    graph = view === 'graph',
    svg = $('stage').firstChild;
  if (edit === 'busy' || edit === 'errors')
    return p.append(node('p', '', ui(edit === 'busy' ? 'editBusy' : 'editErrors')));
  if (edit === 'ended') return;
  if (edit === 'on') {
    if (graph) grips(svg);
    words(svg);
  }
  p.append(node('p', '', ui(graph ? 'editHelp' : 'editHelpText')), row);
  // 指で触る画面では、ノードの上でもスクロールできるように、動かすときだけ切り替える
  if (graph && coarse)
    btn(row, ui(adjusting ? 'adjustEnd' : 'adjust'), () => {
      adjusting = !adjusting;
      draw();
    });
  btn(row, ui('editUndo'), () => send({ undo: true })).disabled = edit !== 'on' || !undoable;
}
/** そのまま書かれた文字列か。関数や変数なら、書き戻す先が1つに決まらない */
const plainly = key => {
  const known = `${getLang()} ${key}`;
  if (!plainly.memo.has(known)) plainly.memo.set(known, !!TEXTS().text(JSON.parse(key), getLang()));
  return plainly.memo.get(known);
};
plainly.memo = new Map();
let texts = null;
/** この画面のもとになったモデルの文章 */
const modelText = () => {
  const from = PAGE.indexOf('const SOURCE = (');
  return PAGE.slice(from, PAGE.indexOf('\nconst PICK = ', from));
};
const TEXTS = () => (texts ??= outline(modelText()));
/** 図の中の編集できるテキストに、枠を重ねる。エッジの線より手前に置き、線の上のダブルクリックと分ける */
function words(s) {
  const g = el(s, 'g', { class: 'words' });
  for (const t of s.querySelectorAll('text[data-text]')) frameOf(g, t, t.dataset.text);
}
function frameOf(g, t, key) {
  const b = t.getBBox(),
    r = el(g, 'rect', {
      class: plainly(key) ? 'word' : 'word code',
      x: b.x - 4,
      y: b.y - 1,
      width: b.width + 8,
      height: b.height + 2,
      rx: 4,
      'data-text': key,
    });
  el(r, 'title', {}, ui(plainly(key) ? 'editText' : 'editCode'));
  return r;
}
/** path にある値。{ ja, en } なら今の言語 */
const valueAt = path => {
  const v = path.reduce((x, k) => x[k], SOURCE);
  return typeof v === 'string' ? v : v[getLang()];
};
/** テキストの場所に入力欄を重ねる。box は、重ねる相手 */
function write(key, box, back) {
  if (writing?.key === key) return;
  finish(true);
  const path = JSON.parse(key);
  if (!plainly(key)) return send({ code: path });
  const svg = box.ownerSVGElement,
    r = box.getBoundingClientRect(),
    look = getComputedStyle(box),
    size = svg ? 14 * svg.getScreenCTM().a : parseFloat(look.fontSize),
    area = node('textarea', 'write'),
    was = valueAt(path);
  Object.assign(area, { value: was, rows: 1, spellcheck: false });
  area.setAttribute('aria-label', ui('editText'));
  Object.assign(area.style, {
    fontSize: size + 'px',
    fontWeight: svg ? 600 : look.fontWeight,
    textAlign: svg ? 'center' : 'left',
  });
  const fit = () => {
    const long = Math.max(...area.value.split('\n').map(l => textWidth(l, size))),
      w = Math.min(Math.max(long + 28, r.width + 12, 90), innerWidth - 16),
      x = svg ? r.left + r.width / 2 - w / 2 : r.left - 8;
    area.style.width = w + 'px';
    area.style.left = scrollX + Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
    area.style.height = 'auto';
    area.style.height = area.scrollHeight + 2 + 'px';
    area.style.top = scrollY + r.top + r.height / 2 - Math.min(area.offsetHeight, r.height + 14) / 2 + 'px';
  };
  area.oninput = fit;
  area.onblur = () => finish(true);
  area.onkeydown = e => {
    e.stopPropagation();
    // 日本語の変換を確定する Enter では、確定しない
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    finish(e.key === 'Enter');
  };
  document.body.append(area);
  writing = { key, path, area, was, back };
  fit();
  area.focus({ preventScroll: true });
  area.select();
}
/** 入力欄を閉じる。空にしたときは、図から選べなくなるので元に戻す */
function finish(keep) {
  if (!writing) return;
  const { path, area, was, back } = writing,
    value = area.value,
    lang = getLang();
  writing = null;
  area.remove();
  if (keep && value.trim() && value !== was) {
    const last = path.at(-1),
      owner = path.slice(0, -1).reduce((x, k) => x[k], SOURCE);
    if (typeof owner[last] === 'string') owner[last] = value;
    else owner[last][lang] = value;
    // 章ごとの図では、タイトルと説明文だけが写しになっている
    if (MODEL !== SOURCE && ['title', 'lead'].includes(last)) MODEL[last] = owner[last];
    send({ text: { path, lang, value } });
  }
  draw();
  if (back)
    $('stage')
      .querySelector(`[data-grip="${CSS.escape(back)}"]`)
      ?.focus({ preventScroll: true });
}
// 1回目のクリックで描き直されるボタンもあるので、dblclick には頼らず、同じテキストへの2回のクリックを数える
let clicked = { key: null, at: 0, x: 0, y: 0 };
addEventListener(
  'click',
  e => {
    const t = edit === 'on' && e.detail ? e.target.closest?.('[data-text]') : null;
    if (!t) return;
    const key = t.dataset.text,
      near = Math.hypot(e.clientX - clicked.x, e.clientY - clicked.y) < 8;
    if (clicked.key !== key || e.timeStamp - clicked.at > 500 || !near) {
      clicked = { key, at: e.timeStamp, x: e.clientX, y: e.clientY };
      return;
    }
    clicked = { key: null, at: 0, x: 0, y: 0 };
    e.stopPropagation();
    write(key, t);
  },
  true,
);
addEventListener('message', e => {
  // 保存や終了の前に、入力中のテキストを確定する
  if (e.data?.walkthroughSettle && e.source === parent && edit !== null) {
    finish(true);
    return send({ settled: true });
  }
  const s = e.data?.walkthroughState;
  if (!s || e.source !== parent || edit === null || (s.edit === edit && s.undo === undoable)) return;
  edit = s.edit;
  undoable = s.undo;
  if (edit !== 'on') {
    halt?.();
    finish(false);
  }
  draw();
});

/** つかむ所。エッジは線分ごとに、ノードは全体に重ねる */
function grips(s) {
  const free = inEditor(),
    g = el(s, 'g', { class: `grips${free ? ' quiet' : ''}${adjusting ? ' hold' : ''}` }),
    grip = (tag, id, name, attrs) =>
      el(g, tag, { ...attrs, 'data-grip': id, tabindex: 0, role: 'button', 'aria-label': name }),
    name = k => tr(MODEL.nodes[k].label),
    [x, y, w, h] = s.getAttribute('viewBox').split(' ').map(Number);
  if (guide?.x != null) el(g, 'path', { class: 'guide', d: `M${guide.x} ${y}v${h}` });
  if (guide?.y != null) el(g, 'path', { class: 'guide', d: `M${x} ${guide.y}h${w}` });
  for (const k in MODEL.edges) {
    const e = MODEL.edges[k],
      { pts } = route(MODEL, k);
    if (e.from === e.to) continue;
    pts.slice(1).forEach((q, i) => {
      const p = pts[i],
        flat = Math.abs(p[1] - q[1]) < 0.5;
      grip('path', `edges:${k}:${i}`, ui('gripEdge', name(e.from), name(e.to)), {
        d: `M${p}L${q}`,
        class: flat ? 'ns' : 'ew',
      });
      el(g, 'circle', { cx: (p[0] + q[0]) / 2, cy: (p[1] + q[1]) / 2, r: 4 });
    });
  }
  for (const k in MODEL.nodes) {
    const b = box(MODEL.nodes[k]);
    const key = JSON.stringify(['nodes', k, 'label']);
    grip('rect', `nodes:${k}`, ui('gripNode', name(k)), {
      x: b.x,
      y: b.y,
      width: b.w,
      height: b.h,
      rx: 8,
      'data-text': free ? key : null,
    });
    // ノードの全体でドラッグとダブルクリックを受け、枠はラベルに出す
    if (free) frameOf(g, s.querySelector(`[data-name="${CSS.escape(k)}"]`), key).removeAttribute('data-text');
  }
}
/** つかんだものを [dx, dy] だけ動かしたレイアウト。動かせない位置なら null */
function moved(id, dx, dy, loose) {
  const [g, k, i] = id.split(':');
  if (g === 'edges') {
    place(MODEL, BASE, layout);
    const { pts } = route(MODEL, k);
    return moveEdge(MODEL, BASE, layout, k, +i, Math.abs(pts[i][1] - pts[+i + 1][1]) < 0.5 ? dy : dx);
  }
  place(MODEL, BASE, layout);
  const n = MODEL.nodes[k],
    at = loose ? { x: n.x + dx, y: n.y + dy } : snap(MODEL, k, n.x + dx, n.y + dy);
  guide = at.guide ?? null;
  return moveNode(MODEL, BASE, layout, k, at.x, at.y);
}
/** ダブルクリックと Enter。エッジはルートを変え、ノードは編集欄の中ならラベルを直す */
const turn = (id, byKey) => {
  const [g, k] = id.split(':');
  if (g === 'edges') settle(turnEdge(MODEL, BASE, layout, k));
  else if (edit === 'on')
    write(
      JSON.stringify(['nodes', k, 'label']),
      $('stage').querySelector(`[data-name="${CSS.escape(k)}"]`),
      byKey && id,
    );
};
let tapped = { id: null, at: 0 };
$('stage').addEventListener('pointerdown', e => {
  const t = e.target.closest?.('[data-grip]');
  if (!t || e.button || (inEditor() && !adjusting && e.pointerType === 'touch')) return;
  e.preventDefault();
  // 入力欄を開いていたら、それを確定するだけにする。確定すると図が描き直され、つかんだものが入れ替わる
  if (writing) return finish(true);
  t.focus({ preventScroll: true });
  const stage = $('stage'),
    id = t.dataset.grip,
    s = t.ownerSVGElement,
    M = s.getScreenCTM().inverse(),
    start = [e.clientX, e.clientY];
  let next = null,
    dragging = false,
    due = false;
  stage.setPointerCapture(e.pointerId);
  halt = () => end({ pointerId: e.pointerId, type: 'pointercancel' });
  const move = v => {
    if (v.pointerId !== e.pointerId || (!dragging && Math.hypot(v.clientX - start[0], v.clientY - start[1]) < 4))
      return;
    dragging = true;
    frozen = s.getAttribute('viewBox');
    const got = moved(id, (v.clientX - start[0]) * M.a, (v.clientY - start[1]) * M.d);
    if (got) next = got;
    else place(MODEL, BASE, next ?? layout);
    if (!due) {
      due = true;
      requestAnimationFrame(() => {
        due = false;
        if (frozen) draw();
      });
    }
  };
  const end = v => {
    if (v.pointerId !== e.pointerId) return;
    stage.removeEventListener('pointermove', move);
    for (const x of ['pointerup', 'pointercancel']) stage.removeEventListener(x, end);
    frozen = guide = halt = null;
    if (dragging) return settle(v.type === 'pointerup' ? next : null);
    if (tapped.id === id && v.timeStamp - tapped.at < 450) {
      tapped = { id: null, at: 0 };
      turn(id);
    } else tapped = { id, at: v.timeStamp };
  };
  stage.addEventListener('pointermove', move);
  for (const x of ['pointerup', 'pointercancel']) stage.addEventListener(x, end);
});
// 指で触ったときは、ノードとエッジの上でだけスクロールを止める / On touch, stop scrolling only on boxes and edges
$('stage').addEventListener(
  'touchstart',
  e => {
    if (e.target.closest?.('[data-grip]') && (adjusting || !inEditor())) e.preventDefault();
  },
  { passive: false },
);
$('stage').addEventListener('keydown', e => {
  const id = e.target.dataset?.grip,
    d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!id || e.ctrlKey || e.metaKey || e.altKey) return;
  if (d) {
    const u = id.startsWith('edges') ? 5 : 10,
      got = moved(id, d[0] * u, d[1] * u, true);
    guide = null;
    settle(got);
  } else if (e.key === 'Enter' || (e.key === ' ' && id.startsWith('edges'))) turn(id, true);
  else return;
  e.preventDefault();
  e.stopPropagation();
});

// 凡例。legend を書いたスタイルだけを出す / Legend for the styles that have one
function keys() {
  const lines = Object.values(MODEL.edges),
    edges = new Set(lines.map(e => e.style));
  $('keys').replaceChildren(
    ...Object.entries(STYLES)
      .filter(([, st]) => st.legend)
      .map(([k, st]) => {
        const li = document.createElement('li'),
          s = el(li, 'svg', { viewBox: '0 0 28 14', 'aria-hidden': 'true' }),
          look = {
            fill: edges.has(k) ? 'none' : (st.fill ?? 'var(--card)'),
            stroke: st.color ?? 'var(--line)',
            'stroke-width': Math.max(1.5, st.width ?? 1.5),
            'stroke-dasharray': st.dash || (edges.has(k) && lines.every(e => e.style !== k || e.async)) ? '4 3' : null,
          };
        edges.has(k)
          ? el(s, 'path', { d: 'M0 7H28', ...look })
          : el(s, 'rect', { x: 1, y: 1, width: 26, height: 12, rx: 3, ...look });
        li.append(tr(st.legend));
        return li;
      }),
  );
}
// 表示は、読み手が選んだものを優先し、選んでいなければシナリオの指定に従う
function pick(x) {
  sc = x;
  hist = x.startAt ? toHistory(x, x.startAt) : [];
  chosen ? setMode(mode) : showAs(x.display) || showAs();
}
// 言語は ?lang= の指定、ブラウザの設定、英語、モデルの先頭の順に決める / Language: ?lang=, the browser, English, then the first in the model
setLang(
  [params.get('lang'), told, PICK.lang, ...(navigator.languages ?? []).map(l => l.slice(0, 2)), 'en', LANGS[0]].find(
    l => LANGS.includes(l),
  ),
);
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || mode !== 'step') return;
  const i =
      sc.tasks.length > 1
        ? sc.tasks.findIndex(f => f.id.toLowerCase() === e.key.toLowerCase())
        : e.key === 'ArrowRight'
          ? 0
          : -1,
    c = replay(sc, hist).counts;
  if (i >= 0 && sc.tasks[i].steps[c[i]] && !blockers(sc, c, i).length) {
    hist.push(i);
    draw();
  } else if (e.key === 'ArrowLeft' && hist.length) {
    hist.pop();
    draw();
  }
});
pick(MODEL.scenarios[0]);
const open = PICK.at,
  first = open && SOURCE.scenarios[open.scenario];
if (MODEL.scenarios.includes(first)) {
  sc = first;
  hist = playable(sc, toHistory(sc, open.order));
  if (views.includes(open.view)) view = open.view;
}
adjusting = !!open?.adjust;
// 読み手が選んでいなければ、モデルの指定に従う / Follow the model unless the reader picked a display
const asked = open ? open.chosen && open.display : params.get('display');
if (asked && showAs(asked)) chosen = true;
draw();
new ResizeObserver(report).observe(document.querySelector('main'));
