// モデルのライブエディター。書いたコードは、このサイトの権限を持たないサンドボックス化した iframe の中だけで動かす
// Live editor. The code runs only inside sandboxed frames that have no access to this site
const TEXT = {
  ja: {
    edit: 'モデルを編集',
    close: '編集を閉じる',
    reset: '元に戻す',
    saveModel: 'モデルを保存',
    saveHtml: 'HTMLを保存',
    code: 'モデルのコード',
    result: 'チェック結果',
    running: 'チェック中…',
    resetAsk: 'もう一度押すと、書いた内容を消して元に戻す',
    play: 'この順序を見る',
    line: n => `${n}行目: `,
    timeout: '時間内に終わらない。終わらない繰り返しがあるか、順序が多すぎる',
    format: 'モデルは import を使わず、export default で1つのオブジェクトを書く',
    stale: '図は、最後に動いた内容のまま',
    count: (t, b) => `${t}通りの順序のうち、不整合は${b}通り`,
    times: n => `${n}通り`,
    fix: 'この2区間を同時に動かさなければ防げる: ',
    noFix: '排他1組では防げない',
    join: ' と ',
    or: ' または ',
    clean: 'エラーも警告もない',
  },
  en: {
    edit: 'Edit the model',
    close: 'Close the editor',
    reset: 'Reset',
    saveModel: 'Save model',
    saveHtml: 'Save HTML',
    code: 'Code of the model',
    result: 'Check results',
    running: 'Checking…',
    resetAsk: 'Press again to discard your changes',
    play: 'Show this order',
    line: n => `Line ${n}: `,
    timeout: 'This did not finish in time. There may be an endless loop or too many orders',
    format: 'A model must not use import. Write one object with export default',
    stale: 'The diagram still shows the last version that worked',
    count: (t, b) => `${t} ${t === '1' ? 'order' : 'orders'}, ${b} inconsistent`,
    times: n => `${n} ${n === '1' ? 'order' : 'orders'}`,
    fix: 'Fixed if these two ranges never overlap: ',
    noFix: 'No single pair of exclusive ranges fixes this',
    join: ' with ',
    or: ' or ',
    clean: 'No errors and nothing to check',
  },
};

// ---- サンドボックス化した iframe の中の Worker でチェックする。終わらないコードは打ち切る
const runner = (() => {
  const LIMIT = 4000,
    frame = document.createElement('iframe'),
    waiting = new Map();
  let seq = 0,
    ready;
  const boot = new Promise(r => {
    ready = r;
  });
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.hidden = true;
  frame.title = 'checker';
  frame.srcdoc = `<script>const jobs = {}; onmessage = ({ data }) => { const { key, id, code } = data; jobs[key]?.(); const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), w = new Worker(url);
    const end = out => { clearTimeout(t); w.terminate(); URL.revokeObjectURL(url); delete jobs[key]; if (out) parent.postMessage({ checked: { id, ...out } }, '*'); }, t = setTimeout(() => end({ timeout: true }), ${LIMIT}); jobs[key] = () => end();
    w.onmessage = m => end(m.data); w.onerror = e => { e.preventDefault(); end({ crash: { message: e.message, line: e.lineno } }); }; }; parent.postMessage({ ready: true }, '*');<\/script>`;
  addEventListener('message', e => {
    if (e.source !== frame.contentWindow) return;
    if (e.data?.ready) return ready();
    const c = e.data?.checked;
    if (c) {
      waiting.get(c.id)?.(c);
      waiting.delete(c.id);
    }
  });
  document.body.appendChild(frame);
  return async (key, code) => {
    await boot;
    return new Promise(done => {
      waiting.set(++seq, done);
      frame.contentWindow.postMessage({ key, id: seq, code }, '*');
    });
  };
})();

const make = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children.filter(c => c != null));
  return e;
};
const escapeHtml = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const TOKENS =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\[\s\S]|[^`\\])*`)|\b(export|default|const|let|return|if|else|true|false|null|undefined)\b|\b(\d+(?:\.\d+)?)\b|([A-Za-z_$][\w$]*)(?=\s*:)/g;
function highlight(src) {
  let out = '',
    last = 0;
  for (const m of src.matchAll(TOKENS)) {
    const kind = ['c', 's', 'k', 'n', 'p'][m.slice(1).findIndex(x => x != null)];
    out += escapeHtml(src.slice(last, m.index)) + `<i class="${kind}">${escapeHtml(m[0])}</i>`;
    last = m.index + m[0].length;
  }
  return out + escapeHtml(src.slice(last)) + '\n';
}
const save = (name, text, type) => {
  const a = make('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
const store = {
  key: n => `scenario-walkthrough:${n}`,
  get(n) {
    try {
      return localStorage.getItem(this.key(n));
    } catch {
      return null;
    }
  },
  set(n, v) {
    try {
      v == null ? localStorage.removeItem(this.key(n)) : localStorage.setItem(this.key(n), v);
    } catch {}
  },
};

/** モデルの文章をサンドボックスの中でチェックする。動かなかったときも、errors に理由を入れて返す */
async function examine(key, src, opt, t) {
  if (!KIT.wrapModel(src)) return { errors: [t.format] };
  const r = await runner(key, KIT.checker(KIT.files, src, opt));
  if (r.timeout) return { errors: [t.timeout] };
  // モデルは2行目から始まる。スタックの一番上がモデルの中なら、その行を示す
  const where = x => {
    const n = (x?.line ?? +(x?.stack?.match(/:(\d+):\d+\)?\s*$/m)?.[1] ?? 0)) - 1;
    return n >= 1 && n <= src.split('\n').length ? n : null;
  };
  const at = where(r.crash ?? r.result),
    point = m => (at ? t.line(at) : '') + m.replace(/^Uncaught /, '');
  if (r.crash) return { errors: [point(r.crash.message)], line: at };
  if (at && r.result.errors.length) r.result.errors[0] = point(r.result.errors[0]);
  return { ...r.result, line: r.result.errors.length ? at : null };
}

const EMPTY = JSON.stringify({ nodes: {}, edges: {} });
/** 同じモデルを使う図は、1つの Model を共有する。どれかで編集すると、すべてに反映する */
class Model {
  constructor(name) {
    this.name = name;
    this.figures = [];
    this.src = this.original;
    this.editing = false;
  }
  get original() {
    return KIT.examples[this.name] ?? '';
  }
  update(src, from) {
    this.src = src;
    store.set(this.name, src === this.original ? null : src);
    this.figures.forEach(f => f.changed(f !== from));
  }
}

/** 図1つと、その編集欄 */
class Figure {
  constructor(root, models, lang) {
    this.root = root;
    this.lang = lang;
    this.pick = root.dataset.chapter ? { chapter: root.dataset.chapter } : {};
    this.model = models(root.dataset.model);
    this.model.figures.push(this);
    this.at = null;
    this.past = []; // 図の上での編集。1つ戻すのに使う
    this.paused = null; // 図の上での編集を止めている理由
    this.broken = null; // エラーになったコード
    this.title = root.dataset.title ?? '';
    this.stage = make('div', { className: 'stage' });
    this.pane = make('div', { className: 'pane', hidden: true });
    this.toggle = make('button', { type: 'button', className: 'edit', onclick: () => this.open(this.pane.hidden) });
    root.append(
      make('div', { className: 'bar' }, this.toggle),
      make('div', { className: 'split' }, this.pane, this.stage),
    );
    this.buildPane();
    this.setLang(lang, true);
    addEventListener('message', e => this.hear(e));
    if (root.dataset.page) this.show(make('iframe', { src: this.page() }));
    else this.open(true);
  }
  get t() {
    return TEXT[this.lang];
  }
  page() {
    const q = new URLSearchParams(this.pick);
    q.set('lang', this.lang);
    q.set('live', 1);
    if (this.root.dataset.display) q.set('display', this.root.dataset.display);
    return `${this.root.dataset.page}?${q}`;
  }

  // ---- 編集欄
  buildPane() {
    this.area = make('textarea', { spellcheck: false, autocapitalize: 'off', autocomplete: 'off', wrap: 'off' });
    this.paint = make('pre', { ariaHidden: 'true' });
    this.gutter = make('pre', { className: 'gutter', ariaHidden: 'true' });
    this.mark = make('div', { className: 'mark', hidden: true });
    this.area.addEventListener('input', () => {
      this.draw();
      this.model.update(this.area.value, this);
    });
    this.area.addEventListener('keydown', e => this.key(e));
    this.area.addEventListener('blur', () => {
      this.leave = false;
    });
    this.tools = make('div', { className: 'tools' });
    this.report = make('div', { className: 'report' });
    this.report.setAttribute('aria-live', 'polite');
    this.reset = make('button', { type: 'button', onclick: () => this.askReset() });
    this.saveModel = make('button', {
      type: 'button',
      onclick: () => save(`${this.model.name.replace('.en', '')}.model.mjs`, this.model.src, 'text/javascript'),
    });
    this.saveHtml = make('button', {
      type: 'button',
      onclick: () =>
        save(
          `${this.model.name.replace('.en', '')}.html`,
          KIT.compose(KIT.files, this.good.src, {
            title: this.good.title,
            lang: this.good.langs[0],
            pick: { ...this.pick, langs: this.good.langs },
          }),
          'text/html',
        ),
    });
    this.tools.append(this.saveModel, this.saveHtml, this.reset);
    this.pane.append(
      make(
        'div',
        { className: 'code' },
        this.gutter,
        make('div', { className: 'sheet' }, this.mark, this.paint, this.area),
      ),
      this.tools,
      this.report,
    );
  }
  key(e) {
    if (e.isComposing) return;
    const insert = s => {
      e.preventDefault();
      document.execCommand('insertText', false, s);
    };
    if (e.key === 'Escape')
      this.leave = true; // Esc の後の Tab は、次の部品へ移る
    else if (e.key === 'Tab' && !e.shiftKey && !this.leave) insert('  ');
    else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      const line = this.area.value.slice(0, this.area.selectionStart).split('\n').at(-1),
        pad = line.match(/^ */)[0];
      insert('\n' + pad + (/[{[(]\s*$/.test(line) ? '  ' : ''));
    } else if (e.key !== 'Tab') this.leave = false;
  }
  draw() {
    const v = this.area.value;
    this.paint.innerHTML = highlight(v);
    this.gutter.textContent = v
      .split('\n')
      .map((_, i) => i + 1)
      .join('\n');
  }
  open(on) {
    this.pane.hidden = !on;
    this.root.classList.toggle('editing', on);
    if (!on) {
      this.sync();
      return this.words();
    }
    const draft = store.get(this.model.name);
    if (draft != null && this.model.src === this.model.original) {
      this.model.src = draft;
      this.model.figures.forEach(f => f !== this && f.changed(true));
    }
    this.area.value = this.model.src;
    this.draw();
    this.words();
    this.run();
  }
  askReset() {
    if (this.area.readOnly || this.model.src === this.model.original) return;
    if (!this.sure) {
      this.sure = true;
      this.reset.textContent = this.t.resetAsk;
      setTimeout(() => {
        this.sure = false;
        this.words();
      }, 4000);
      return;
    }
    this.sure = false;
    this.at = this.at?.lang ? { lang: this.at.lang } : null;
    this.area.value = this.model.original;
    this.draw();
    this.model.update(this.model.original, this);
    this.words();
  }
  changed(elsewhere) {
    if (elsewhere && !this.pane.hidden) {
      this.area.value = this.model.src;
      this.draw();
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), 350);
    this.words();
    this.sync();
  }

  // ---- チェックして、動いたら図を差し替える
  async run(again) {
    const src = this.model.src,
      turn = (this.turn = (this.turn ?? 0) + 1),
      r = await examine(this.model.name + (this.pick.chapter ?? ''), src, { lang: this.lang, pick: this.pick }, this.t);
    if (turn !== this.turn || src !== this.model.src) return;
    this.broken = r.errors.length ? src : null;
    this.tell(r);
    if (r.errors.length) return this.sync();
    this.good = { src, title: r.title, langs: r.langs };
    this.saveHtml.disabled = false;
    const f = this.next ?? this.frame,
      fits = f?.now === src && (this.pane.hidden || (f.source != null && f.langs === String(r.langs)));
    if (again || !fits) this.render();
    else this.sync();
  }
  // ---- 図の上での編集
  /** 図の上で編集できるか。図とコードが食い違っている間に編集すると、新しいほうを消してしまう */
  stateOf(shown) {
    if (this.pane.hidden) return 'closed';
    if (this.paused) return this.paused;
    if (this.broken != null && this.broken === this.model.src) return 'errors';
    return shown === this.model.src ? 'on' : 'wait';
  }
  get undoable() {
    return this.past.at(-1)?.after === this.model.src;
  }
  /** 編集できるかどうかを、図に伝える */
  sync() {
    const f = this.frame;
    if (f?.source == null) return;
    f.contentWindow.postMessage({ walkthroughState: { edit: this.stateOf(f.now), undo: this.undoable } }, '*');
  }
  /** 図での編集を、コードに反映する。図はもう新しい内容を見せているので、描き直さない */
  commit(src) {
    if (src === this.model.src) return;
    this.past.push({ before: this.model.src, after: src });
    this.frame.now = src;
    this.area.value = src;
    this.draw();
    this.model.update(src, this);
  }
  undo() {
    if (!this.undoable || this.stateOf(this.frame.now) !== 'on') return;
    const { before } = this.past.pop();
    this.area.value = before;
    this.draw();
    this.model.update(before, this);
    clearTimeout(this.timer);
    this.run();
  }
  /** 図で入力中のテキストを確定させ、コードに入るまで待つ */
  settle() {
    if (this.frame?.source == null) return null;
    return new Promise(done => {
      this.settled = done;
      setTimeout(done, 500);
      this.frame.contentWindow.postMessage({ walkthroughSettle: true }, '*');
    });
  }
  /** 図の上でテキストを直した、コードを開いた、1つ戻した */
  direct({ text, code, undo, settled }) {
    if (settled) return this.settled?.();
    if (undo) return this.undo();
    if (code) return this.reveal(code);
    if (!text || this.stateOf(this.frame.now) !== 'on') return;
    const put = src => KIT.patchText(src, text.path, text.lang, text.value),
      source = put(this.frame.source),
      src = put(this.model.src);
    if (source == null || src == null) {
      this.reveal(text.path);
      return this.render();
    }
    this.frame.source = source;
    this.commit(src);
  }
  /** 書き戻す先が1つに決まらない値は、コードのその行を見せる */
  reveal(path) {
    this.jump(KIT.lineOf(this.model.src, path));
  }
  render() {
    const g = this.good,
      frame = make('iframe', {
        srcdoc: KIT.compose(KIT.files, g.src, {
          title: g.title,
          lang: this.lang,
          pick: {
            ...this.pick,
            langs: g.langs,
            lang: this.lang,
            live: true,
            edit: this.stateOf(g.src),
            ...(this.at ? { at: this.at } : {}),
          },
        }),
      });
    // source は図のもとになったコード、now はその後の編集も含めた、図が見せているコード
    frame.source = frame.now = g.src;
    frame.langs = String(g.langs);
    frame.setAttribute('sandbox', 'allow-scripts');
    this.show(frame);
  }
  /** 新しい図は裏で読み込み、描けてから入れ替える。書くたびに画面がちらつかない */
  show(frame) {
    frame.title = this.title;
    frame.setAttribute('scrolling', 'no');
    this.next?.remove();
    if (this.frame) {
      frame.classList.add('loading');
      this.next = frame;
    } else this.frame = frame;
    this.stage.append(frame);
  }
  hear(e) {
    const asked = e.data?.walkthroughEdit;
    if (asked && e.source === this.frame?.contentWindow && this.frame.source != null) return this.direct(asked);
    const w = e.data?.walkthrough;
    if (!w) return;
    if (this.next && e.source === this.next.contentWindow) {
      this.frame.remove();
      this.frame = this.next;
      this.next = null;
      this.frame.classList.remove('loading');
    }
    if (e.source !== this.frame?.contentWindow) return;
    this.frame.style.height = w.height + 2 + 'px';
    this.at = {
      scenario: w.scenario,
      order: w.order,
      view: w.view,
      display: w.display,
      chosen: w.chosen,
      adjust: w.adjust,
      lang: w.lang,
    };
    const moved = JSON.stringify(w.layout ?? {});
    if (moved !== (this.frame.moved ?? EMPTY)) {
      this.frame.moved = moved;
      this.adjust(w.layout);
    }
    if (w.edit != null && (w.edit !== this.stateOf(this.frame.now) || w.undo !== this.undoable)) this.sync();
  }
  /** 図の上で動かしたレイアウトを、モデルのコードに書き戻す。動かした図は描き直さない */
  adjust(layout) {
    const f = this.frame,
      open = f.source != null && !this.pane.hidden,
      base = f.source ?? this.model.original;
    // チェック中やエラーの後に残っている古い図で、書きかけのコードを上書きしない
    if (open ? this.stateOf(f.now) !== 'on' : this.area.readOnly || this.model.src !== (f.applied ?? f.now ?? base)) {
      if (this.good && !this.next) this.render();
      return;
    }
    // layout は最初に描いたときからの差分。続けて動かすときも同じ下書きに当てる
    const from = f.source ?? (f.draft ??= store.get(this.model.name) ?? base),
      src = KIT.patchLayout(from, layout);
    if (open) {
      if (src != null) return this.commit(src);
      // 場所が分からない書き方なら、動かした図を元に戻す
      const [g, k] = ['nodes', 'edges'].flatMap(g => Object.keys(layout[g]).map(k => [g, k]))[0];
      this.reveal([g, k]);
      return this.render();
    }
    if (!src || src === this.model.src) return;
    f.applied = src;
    // 下書きのほかの変更は、まだ図に出ていない
    f.now = from === base ? src : null;
    this.area.value = src;
    this.draw();
    this.model.update(src, this);
  }
  tell(r) {
    const t = this.t,
      num = n => n.toLocaleString('en-US'),
      list = (cls, items) =>
        items?.length ? make('ul', { className: cls }, ...items.map(x => make('li', {}, x))) : null;
    this.mark.hidden = !r.line;
    if (r.line) this.mark.style.top = `calc(${r.line - 1} * var(--lh) + 10px)`;
    const blocks = (r.errors.length ? [] : r.scenarios.map((s, i) => [s, i]).filter(([, i]) => r.shown.includes(i)))
      .map(
        ([s, i]) =>
          s.multi &&
          make(
            'section',
            {},
            make('h4', {}, s.name),
            make('p', {}, t.count(num(s.total), num(s.bad))),
            make(
              'ul',
              { className: 'outcomes' },
              ...s.outcomes.map(o =>
                make(
                  'li',
                  { className: o.bad ? 'bad' : '' },
                  make('span', {}, `${o.bad ? '×' : '○'} ${o.text}（${t.times(num(o.count))}）`),
                  make(
                    'button',
                    {
                      type: 'button',
                      title: o.order,
                      onclick: () => {
                        this.at = {
                          ...this.at,
                          scenario: i,
                          order: o.order,
                          display: this.at?.scenario === i ? this.at.display : 'step',
                          chosen: true,
                        };
                        this.render();
                      },
                    },
                    t.play,
                  ),
                ),
              ),
            ),
            s.fix && make('p', {}, s.fix.length ? t.fix + s.fix.map(p => p.join(t.join)).join(t.or) : t.noFix),
          ),
      )
      .filter(Boolean);
    this.report.replaceChildren(
      ...[
        make('h3', {}, t.result),
        list(
          'errors',
          r.errors.map((m, i) =>
            r.line && !i
              ? make('button', { type: 'button', className: 'jump', onclick: () => this.jump(r.line) }, m)
              : m,
          ),
        ),
        r.errors.length && this.good ? make('p', { className: 'sub' }, t.stale) : null,
        list('warns', r.warns),
        !r.errors.length && !r.warns.length ? make('p', { className: 'sub' }, t.clean) : null,
        ...blocks,
      ].filter(Boolean),
    );
  }
  jump(line) {
    const lines = this.area.value.split('\n'),
      from = lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0),
      box = this.area.closest('.code');
    this.area.focus({ preventScroll: true });
    this.area.setSelectionRange(from, from + lines[line - 1].length);
    box.scrollTop = (line - 1) * 20 - box.clientHeight / 2;
    box.scrollLeft = 0;
  }
  words() {
    const t = this.t;
    this.toggle.textContent = this.pane.hidden ? t.edit : t.close;
    this.toggle.hidden = !this.root.dataset.page;
    this.reset.textContent = t.reset;
    this.reset.disabled = this.area.readOnly || this.model.src === this.model.original;
    this.saveModel.textContent = t.saveModel;
    this.saveHtml.textContent = t.saveHtml;
    this.saveHtml.disabled = this.good?.src !== this.model.src;
    this.area.setAttribute('aria-label', t.code);
  }
  setLang(lang, first) {
    this.lang = lang;
    // ページの言語を変えたら、図だけで選んでいた言語より優先する
    if (this.at) this.at.lang = null;
    this.words();
    if (first) return;
    if (this.model.src !== this.model.original || !this.pane.hidden) this.run(true);
    else this.show(make('iframe', { src: this.page() }));
  }
}
