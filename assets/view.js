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
