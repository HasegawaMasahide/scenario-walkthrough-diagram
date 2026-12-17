// モデルのチェック。Node.js とブラウザの両方で動く / Checks a model. Runs in Node.js and in browsers
import { UI } from './i18n.mjs';
import { MSG } from './messages.mjs';
import {
  PALETTE,
  adopt,
  blockers,
  box,
  column,
  detail,
  ends,
  exclusives,
  explore,
  frames,
  getLang,
  idOf,
  inUse,
  isText,
  label,
  labelBox,
  langsOf,
  parseDisplay,
  parseRef,
  participants,
  playable,
  replay,
  route,
  select,
  setLang,
  stepName,
  suggest,
  textWidth,
  toHistory,
  tr,
} from './core.mjs';

const hit = (a, b, pad = 0) =>
  a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

/** opt は { lang, only: [id…], needChapters }。scenarios には順序を数えた結果、langs には画面で選べる言語が入る */
export function check(model, opt = {}) {
  adopt(model);
  const langs = langsOf(model ?? {}),
    printLang = opt.lang ?? (MSG[langs[0]] ? langs[0] : 'ja'),
    M = MSG[printLang],
    T = tr;
  const errors = [],
    warns = [],
    scenarios = [],
    lacking = new Set(), // 訳の漏れている言語
    say = (list, msg) => {
      if (!list.includes(msg)) list.push(msg);
    };
  const lit = new Set(); // 一度でも使ったロール
  const shown = {}; // 言語ごとに、画面に出る文
  let ready = langs; // 訳が揃っていて、画面で選べる言語
  let stack = null; // モデルの中で起きたエラーの場所。エディターが行番号を出すのに使う
  const attempt = (f, wrap = x => x) => {
    try {
      return f();
    } catch (e) {
      if (!errors.length) stack = String(e.stack);
      say(errors, wrap(e.message));
    }
  };
  setLang(printLang);

  const badRole = (n, r) => r != null && !Object.hasOwn(model.nodes[n]?.roles ?? {}, r);
  const roleRefs = (where, roles) =>
    Object.entries(roles ?? {}).forEach(
      ([n, r]) => typeof r !== 'function' && badRole(n, r) && say(errors, M.noRole(where, n, r)),
    );

  const styled = () =>
    [
      ...Object.entries(model.nodes).flatMap(([k, n]) => [
        [k, n],
        ...(Array.isArray(n.sub) ? n.sub : []).map(x => [k, x]),
        ...Object.values(n.roles ?? {}).map(x => [k, x]),
      ]),
      ...Object.entries(model.edges),
      ...(model.groups ?? []).map(g => [T(g.label), g]),
    ].filter(([, x]) => x?.style != null);
  function styles() {
    const all = model.styles ?? {},
      plain = c => typeof c === 'string' && (Object.hasOwn(PALETTE, c) || /^(#[0-9a-f]{3,8}|[a-z-]+\(.+\))$/i.test(c));
    for (const [k, x] of styled()) if (!Object.hasOwn(all, x.style)) say(errors, M.noStyle(k, x.style));
    for (const [k, st] of Object.entries(all)) {
      for (const key of ['color', 'fill', 'text']) {
        const c = st?.[key];
        if (c != null && !plain(c) && !(plain(c.light) && plain(c.dark)))
          say(errors, M.badColor(k, key, Object.keys(PALETTE).join(', ')));
      }
      if (!styled().some(([, x]) => x.style === k)) say(warns, M.unusedStyle(k));
    }
  }

  function structure() {
    for (const k of ['title', 'nodes', 'edges', 'scenarios']) if (!model?.[k]) say(errors, M.missing(k));
    for (const l of langs) if (!UI[l]) say(errors, M.langs(l));
    if (errors.length) return;
    if (!['state', 'system'].includes(model.type)) say(errors, M.type);
    if (!Array.isArray(model.scenarios) || !model.scenarios.length) return say(errors, M.missing('scenarios'));
    for (const [k, n] of Object.entries(model.nodes))
      if (!n || n.label == null || !Number.isFinite(n.x) || !Number.isFinite(n.y)) say(errors, M.badNode(k));
    for (const [k, e] of Object.entries(model.edges)) {
      for (const n of [e.from, e.to, ...(e.via ?? [])]) if (!model.nodes[n]) say(errors, M.edgeNode(k, n));
      roleRefs(k, e.roles);
    }
    for (const g of model.groups ?? [])
      for (const n of g.nodes ?? []) if (!model.nodes[n]) say(errors, M.groupNode(T(g.label), n));
    if (!errors.length) styles();
    for (const sc of model.scenarios) {
      const name = T(sc?.name) ?? '?';
      if (!sc?.tasks?.length) {
        say(errors, M.noTasks(name));
        continue;
      }
      const idle = sc.tasks.filter(f => !f?.id || !f.steps?.length || f.steps.some(s => !s));
      if (idle.length) {
        idle.forEach(f => say(errors, M.noSteps(name, f?.id ?? '?')));
        continue;
      }
      const ids = sc.tasks.map(f => f.id);
      if (new Set(ids).size !== ids.length || ids.some(i => /\d$/.test(i))) say(errors, M.taskIds(name));
      if (sc.tasks.length > 4) say(warns, M.manyTasks(name, sc.tasks.length));
      const cols = sc.participants && participants(model, sc);
      for (const c of cols ?? []) {
        if (!Object.hasOwn(model.nodes, c?.node)) say(errors, M.valueNode(name, 'participants', c?.node));
        if (c?.task != null && !ids.includes(c.task)) say(errors, M.badTask(name, `participants (${c.task})`));
      }
      for (const f of sc.tasks) {
        let here = f.start;
        roleRefs(M.ref(name, f.id), f.roles);
        f.steps.forEach((s, i) => roleRefs(M.ref(name, f.id + (i + 1)), s.roles));
        if (here && !model.nodes[here]) {
          say(errors, M.startNode(name, f.id, here));
          here = null;
        }
        f.steps.forEach((s, i) => {
          const ref = M.ref(name, f.id + (i + 1));
          if (!model.edges[s.edge]) return say(errors, M.noEdge(ref, s.edge));
          if (s.text == null || (typeof s.text === 'function' && !s.name)) say(errors, M.noText(ref));
          const [a, b] = errors.length ? [] : ends(model, s);
          if (cols && a && b) for (const n of [a, b]) if (column(cols, n, f.id) < 0) say(errors, M.noColumn(ref, n));
          if (model.type === 'state') {
            if (s.back) say(errors, M.back(ref));
            if (here && a && a !== here)
              say(errors, M.broken(ref, T(model.nodes[a].label), T(model.nodes[here].label)));
            here = b;
          }
          for (const r of [s.after ?? []].flat())
            attempt(
              () => parseRef(sc, r),
              e => M.after(ref, e),
            );
        });
      }
      attempt(() => {
        exclusives(sc);
        parseDisplay(sc, sc.display);
        for (const w of sc.watch ?? []) [w.from, w.to, w.when].forEach(r => parseRef(sc, r));
      });
      for (const n of sc.down ?? []) if (!model.nodes[n]) say(errors, M.downNode(name, n));
    }
  }

  function chapters() {
    const ids = model.scenarios.map(idOf),
      list = model.chapters ?? [];
    for (const group of [ids, list.map(c => c.id)])
      group.forEach((id, i) => {
        if (!/^[A-Za-z0-9_-]+$/.test(id ?? '')) say(errors, M.badId(id));
        else if (group.indexOf(id) !== i) say(errors, M.sameId(id));
      });
    for (const c of list)
      c.scenarios?.length ? attempt(() => select(model, { chapter: c.id })) : say(errors, M.emptyChapter(c.id));
    if (list.length)
      model.scenarios.forEach((s, i) => {
        if (!list.some(c => c.scenarios?.includes(ids[i]))) say(warns, M.leftOut(T(s.name)));
      });
    if (opt.needChapters && !list.length) say(errors, M.noChapters);
    if (opt.only) attempt(() => select(model, { only: opt.only }));
  }

  function coverage() {
    const used = new Set(model.scenarios.flatMap(s => s.tasks.flatMap(f => f.steps.map(x => x.edge)))),
      linked = new Set(Object.values(model.edges).flatMap(e => [e.from, e.to, ...(e.via ?? [])]));
    for (const [k, e] of Object.entries(model.edges))
      if (!used.has(k)) say(warns, M.unused(k, T(model.nodes[e.from].label), T(model.nodes[e.to].label)));
    for (const k in model.nodes) if (!linked.has(k)) say(warns, M.alone(T(model.nodes[k].label)));
  }

  function orders() {
    for (const sc of model.scenarios) {
      const name = T(sc.name);
      for (const [label, order] of [
        ['startAt', sc.startAt],
        ...(sc.presets ?? []).map(p => [`"${T(p.name)}"`, p.order]),
      ]) {
        if (!order) continue;
        const h = toHistory(sc, order, ref => say(errors, M.badOrder(name, label, ref))),
          ok = playable(sc, h);
        if (h.includes(-1)) say(errors, M.badTask(name, label));
        else if (ok.length < h.length) {
          const f = h[ok.length];
          say(errors, M.badOrder(name, label, sc.tasks[f].id + (replay(sc, ok).counts[f] + 1)));
        }
      }
      const r = explore(sc, undefined, undefined, (state, moving) => display(sc, name, state, moving)),
        multi = sc.tasks.length > 1;
      const fix = multi && r.bad && !r.outcomes.some(o => o.deadlock) ? suggest(sc) : null;
      scenarios.push({
        name,
        multi,
        total: r.total,
        bad: r.bad,
        fix,
        outcomes: r.outcomes.map(o => ({ text: o.text, bad: !!o.bad, count: o.count, order: label(sc, o.example) })),
      });
      if (r.outcomes.some(o => o.deadlock)) say(errors, M.deadlock(name));
      usedRoles(sc, name, r.outcomes);
    }
  }

  /** 同じ結果に至る順序でも、途中で表示する値は異なることがある */
  function display(sc, name, state, moving) {
    for (const [key, list] of [
      ['show', () => Object.keys(sc.show?.(state) ?? {})],
      ['warn', () => sc.warn?.(state) ?? []],
    ])
      attempt(
        () =>
          list().forEach(k => Object.hasOwn(model.nodes, k.split(':')[0]) || say(errors, M.valueNode(name, key, k))),
        e => M.threw(name, key, e),
      );
    // 完了時の result は explore が集計のために呼んでいる
    if (moving)
      attempt(
        () => sc.result?.(state, false),
        e => M.threw(name, 'result', e),
      );
  }

  function usedRoles(sc, name, outcomes) {
    for (const o of outcomes)
      for (let n = 0; n <= o.example.length; n++) {
        const run = replay(sc, o.example.slice(0, n));
        attempt(
          () =>
            Object.keys(inUse(model, sc, run)).forEach(k => {
              const [node, role] = k.split(' ');
              badRole(node, role) ? say(errors, M.noRole(name, node, role)) : lit.add(k);
            }),
          e => M.threw(name, 'roles', e),
        );
      }
  }

  function unusedRoles() {
    for (const k in model.nodes)
      for (const { key, text } of detail(model.nodes[k]).roles)
        if (!lit.has(`${k} ${key}`)) say(warns, M.unusedRole(T(model.nodes[k].label), text));
  }

  /** 今の言語で、テキストと図の重なりを調べる */
  function layout() {
    const names = Object.keys(model.nodes),
      boxes = Object.fromEntries(names.map(k => [k, box(model.nodes[k])])),
      name = k => T(model.nodes[k].label);
    names.forEach((a, i) => {
      if (textWidth(name(a)) + 12 > boxes[a].w) say(warns, M.nodeWide(name(a)));
      const { sub, roles } = detail(model.nodes[a]);
      [...sub.map(x => [x.text, 12]), ...roles.map(x => [x.text, 36])].forEach(
        ([t, pad]) => textWidth(t, 12) + pad > boxes[a].w && say(warns, M.rowWide(name(a), t)),
      );
      names.slice(i + 1).forEach(b => hit(boxes[a], boxes[b], 8) && say(warns, M.nodeNear(name(a), name(b))));
    });
    const fs = frames(model),
      inside = (a, b) => a.nodes.every(n => b.nodes.includes(n));
    fs.forEach((f, i) => {
      if (textWidth(T(f.label), 12) + 24 > f.w) say(warns, M.frameLabel(T(f.label)));
      for (const n of names) if (!f.nodes.includes(n) && hit(f, boxes[n])) say(warns, M.frameOver(T(f.label), name(n)));
      fs.slice(i + 1).forEach(
        g => hit(f, g) && !inside(f, g) && !inside(g, f) && say(warns, M.frameCross(T(f.label), T(g.label))),
      );
    });
    for (const [k, e] of Object.entries(model.edges)) {
      const p = route(model, k).pts;
      for (const n of names)
        if (n !== e.from && n !== e.to && !e.via?.includes(n))
          for (let i = 1; i < p.length; i++) {
            const seg = {
              x: Math.min(p[i][0], p[i - 1][0]),
              y: Math.min(p[i][1], p[i - 1][1]),
              w: Math.abs(p[i][0] - p[i - 1][0]),
              h: Math.abs(p[i][1] - p[i - 1][1]),
            };
            if (hit(seg, boxes[n])) say(warns, M.crosses(k, name(n)));
          }
    }
    const ja = /[ぁ-んァ-ヶ一-龠]/,
      lang = getLang();
    /** 今の言語で画面に出る文。{ ja, en } に今の言語がないときと、英語なのに日本語が残るときを、訳の漏れとする */
    const seen = v => {
      const t = T(v);
      shown[lang].push(String(t ?? ''));
      if ((isText(v) && !(lang in v)) || (lang === 'en' && ja.test(String(t ?? '')))) {
        lacking.add(lang);
        say(warns, M.untranslated(t, lang));
      }
    };
    shown[lang] = [];
    [
      model.title,
      model.lead,
      ...(model.chapters ?? []).flatMap(c => [c.title, c.lead]),
      ...Object.values(model.styles ?? {}).map(x => x.legend),
      ...names.flatMap(k => {
        const { sub, roles } = detail(model.nodes[k]);
        return [model.nodes[k].label, ...sub.map(x => x.text), ...roles.map(x => x.text)];
      }),
      ...(model.groups ?? []).map(g => g.label),
    ].forEach(seen);
    for (const sc of model.scenarios) {
      // ノードの中の値と結果は、途中の分も画面に出る
      const r = explore(sc, undefined, undefined, (state, moving) => {
          Object.values(sc.show?.(state) ?? {}).forEach(seen);
          if (moving) seen(sc.result?.(state, false)?.text);
        }),
        labels = [],
        title = T(sc.name);
      [
        sc.name,
        ...sc.tasks.map(f => f.name),
        ...(sc.presets ?? []).map(p => p.name),
        ...(sc.watch ?? []).map(w => w.text),
        ...(sc.participants ?? []).map(p => p.label),
      ].forEach(seen);
      r.outcomes.forEach(o => seen(o.text));
      sc.tasks.forEach((f, i) =>
        f.steps.forEach((s, j) => {
          const ref = f.id + (j + 1);
          seen(s.name ?? (typeof s.text === 'function' ? '' : s.text));
          Object.entries(T(s.info) ?? {}).forEach(([k, v]) => {
            seen(k);
            seen(v);
          });
          for (const t of r.texts.get(ref) ?? []) {
            seen(t);
            labels.push({ i, t, ref, b: labelBox(route(model, s.edge, i, sc.tasks.length).label, t) });
          }
        }),
      );
      for (const l of labels)
        for (const n of names) if (hit(l.b, boxes[n])) say(warns, M.overNode(title, l.ref, l.t, name(n)));
      labels.forEach((a, x) =>
        labels.slice(x + 1).forEach(b => a.i !== b.i && hit(a.b, b.b) && say(warns, M.overText(title, a.ref, b.ref))),
      );
    }
  }

  structure();
  if (!errors.length) chapters();
  if (!errors.length) {
    coverage();
    attempt(() => {
      orders();
      unusedRoles();
      for (const l of langs) {
        setLang(l);
        layout();
      }
      // 押しても変わらない切り替えと、訳の混ざった図を、読み手に見せない
      const [first, ...others] = langs;
      if (others.length && (lacking.size || others.every(l => shown[l].join('\n') === shown[first].join('\n')))) {
        ready = [first];
        say(warns, M.noSwitch(first, lacking.size > 0));
      }
    });
    setLang(printLang);
  }
  return { errors, warns, scenarios, lang: printLang, langs: ready, stack };
}
