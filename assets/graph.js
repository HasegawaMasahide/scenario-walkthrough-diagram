// 構成図、状態遷移図、シーケンス図を描く。view.js の変数と部品を使う / Draws the diagrams. Uses the state and helpers of view.js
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
