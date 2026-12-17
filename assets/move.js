// ノードとエッジを動かす。計算は layout.mjs にある / Moving nodes and edges. The calculations are in layout.mjs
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
