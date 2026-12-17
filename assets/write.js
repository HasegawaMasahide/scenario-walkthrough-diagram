// 編集欄の中の図で、テキストをその場で直す。書き出したHTMLには入れない。モードを切り替えずに、動かすのも直すのもいつでもできる
// Editing text in place, only in a diagram inside an editor. Left out of the HTML you write out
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
