// ローカルのライブエディター。手元のモデルのファイルを直し、会話欄からエージェントに頼む
// The local live editor. Edits a model file on this machine and talks to the agent from the chat
const SAY = {
  ja: {
    chat: '会話',
    codeTab: 'コード',
    check: 'チェック',
    saving: '保存中…',
    saved: '保存済み',
    held: '未保存',
    lost: 'サーバーとつながっていない。端末で動いているか確かめる',
    stray: 'このURLでは開けない。端末に出たURLを開き直す',
    quit: '終わる',
    ended: '終わった。このタブは閉じてよい',
    endedHeld: '終わった。最後の変更は保存できていない',
    html: 'HTMLを書き出す',
    wrote: f => `${f} に書き出した`,
    htmlBad: 'エラーがあるので書き出せない。「チェック」を見る',
    conflict: '同じファイルが、別のところでも変わった',
    theirs: 'ファイルの内容に替える',
    mine: '画面の内容で上書きする',
    send: '送る',
    stop: '止める',
    place: '図について頼む、聞く',
    placeTo: a => `${a} に頼む、聞く`,
    placeBusy: a => `${a} が作業している間は送れない`,
    name: 'メッセージ',
    model: 'AIモデル',
    usual: '既定',
    size: '会話欄と図の幅を変える',
    none: c => `会話に使えるエージェントが見つかりません（${c}）。コードの編集とチェックはできます。`,
    hint: a =>
      `作りたい図や、直したいところを書いてください。${a} がモデルのファイルを書き換えると、右の図が変わります。`,
    resumed: '元の会話を引き継いでいる',
    fresh: '新しい会話',
    notResumed: '元の会話を引き継げなかったので、新しい会話で始めた',
    tries: [
      '注文処理の状態遷移図に作り替えて。決済の再試行と、上限でのキャンセルを見たい',
      'サーバーの1つが止まったときのシナリオを足して',
      'この図で不整合が起きる理由と、防ぎ方を教えて',
    ],
    reading: f => `${f} を読んでいる`,
    finding: '探している',
    writing: 'モデルを書き換えている',
    thinking: '考えている…',
    changed: ([a, b]) => (a === b ? `${a}行目を変えた` : `${a}〜${b}行目を変えた`),
    undo: 'この変更を取り消す',
    undoSure: 'その後の変更も消える。もう一度押すと取り消す',
    undone: '取り消した',
    stopped: '途中で止めた',
    failed: '失敗した: ',
    login: c => `端末で ${c} を開いてログインし、もう一度送る`,
    denied: n => `許可されていない操作を断った（${n}）`,
    fix: a => `${a} に直してもらう`,
    fixText: 'チェックに出ているエラーを直して',
    busyNote: a => `${a} が作業中。終わるまでコードは変えられない`,
    view: (s, v, o) => `表示中 / On screen: シナリオ「${s}」、${v}、進んだ順序 ${o || 'なし'}`,
    result: 'チェック結果 / Check results',
  },
  en: {
    chat: 'Chat',
    codeTab: 'Code',
    check: 'Checks',
    saving: 'Saving…',
    saved: 'Saved',
    held: 'Not saved',
    lost: 'Not connected to the server. Check that it is still running in the terminal',
    stray: 'This address does not work by itself. Open the URL shown in the terminal',
    quit: 'Finish',
    ended: 'Finished. You can close this tab',
    endedHeld: 'Finished. The last change was not saved',
    html: 'Write HTML',
    wrote: f => `Wrote ${f}`,
    htmlBad: 'There are errors, so the HTML was not written. See Checks',
    conflict: 'The same file was also changed somewhere else',
    theirs: 'Use the file',
    mine: 'Overwrite with this page',
    send: 'Send',
    stop: 'Stop',
    place: 'Ask for a change, or ask about the diagram',
    placeTo: a => `Ask ${a}`,
    placeBusy: a => `${a} is working. Wait to send the next message`,
    name: 'Message',
    model: 'AI model',
    usual: 'Default',
    size: 'Resize the chat and the diagram',
    none: c => `No agent was found for the chat (${c}). You can still edit the code and check it.`,
    hint: a =>
      `Describe the diagram you want, or what to change. When ${a} edits the model file, the diagram on the right follows.`,
    resumed: 'Continues the original session',
    fresh: 'New conversation',
    notResumed: 'The original session could not be continued, so this is a new conversation',
    tries: [
      'Turn this into a state diagram for order processing, with payment retries and a cancel at the limit',
      'Add a scenario where one of the servers is down',
      'Explain why this diagram can end up inconsistent, and how to prevent it',
    ],
    reading: f => `Reading ${f}`,
    finding: 'Searching',
    writing: 'Editing the model',
    thinking: 'Thinking…',
    changed: ([a, b]) => (a === b ? `Changed line ${a}` : `Changed lines ${a}–${b}`),
    undo: 'Undo this change',
    undoSure: 'Later changes will be lost too. Press again to undo',
    undone: 'Undone',
    stopped: 'Stopped',
    failed: 'Failed: ',
    login: c => `Open ${c} in a terminal, sign in, then send again`,
    denied: n => `Refused an action that is not allowed (${n})`,
    fix: a => `Ask ${a} to fix this`,
    fixText: 'Fix the errors shown by the check',
    busyNote: a => `${a} is working. The code is locked until it finishes`,
    view: (s, v, o) => `On screen: scenario "${s}", ${v}, order so far ${o || 'none'}`,
    result: 'Check results',
  },
};
const $ = id => document.getElementById(id);
// 鍵をURLに残すと、サンドボックスの中の図からも document.baseURI で見えてしまう。受け取ったら消し、読み込み直しに備えてこのタブだけに覚える
const key = (() => {
  const given = new URLSearchParams(location.hash.slice(1)).get('k'),
    name = 'walkthrough:key';
  try {
    if (given) sessionStorage.setItem(name, given);
  } catch {}
  if (given) history.replaceState(null, '', location.pathname + location.search);
  try {
    return given ?? sessionStorage.getItem(name) ?? '';
  } catch {
    return given ?? '';
  }
})();
const call = async (method, path, data) => {
  const r = await fetch(`/api/${path}`, {
    method,
    headers: { 'x-key': key, ...(data ? { 'content-type': 'application/json' } : {}) },
    body: data && JSON.stringify(data),
  });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
let lang = 'ja',
  figure,
  file,
  busy = false,
  agent = null,
  missing = [],
  login = '',
  resumed = false,
  models = [],
  online = true,
  ended = false,
  stray = false;
const say = () => SAY[lang];

function status(kind, text) {
  const s = $('saved');
  if (ended) {
    const held = file.src !== file.saved;
    s.className = held ? 'bad' : '';
    s.textContent = held ? say().endedHeld : say().ended;
    return;
  }
  s.className = kind === 'bad' ? 'bad' : '';
  s.textContent =
    text ??
    (online
      ? file?.clash
        ? say().held
        : file?.src === file?.saved
          ? say().saved
          : say().saving
      : stray
        ? say().stray
        : say().lost);
  if (!online) s.className = 'bad';
}
function notice(text, ...buttons) {
  $('notice').hidden = !text;
  $('notice').replaceChildren(
    ...(text
      ? [
          make('span', {}, text),
          ...buttons.map(([label, run]) =>
            make(
              'button',
              {
                type: 'button',
                onclick: () => {
                  notice(null);
                  run();
                },
              },
              label,
            ),
          ),
        ]
      : []),
  );
}

/** 手元のファイルとつながったモデル。書き換えると、少し待って保存する */
class FileModel extends Model {
  constructor(name, src, hash) {
    KIT.examples[name] = src;
    super(name);
    this.saved = src;
    this.hash = hash;
  }
  update(src, from) {
    this.src = src;
    this.figures.forEach(f => f.changed(f !== from));
    status();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.push(), 400);
  }
  /** 会話や書き出しの前には、保存中に加わった変更まで待つ */
  push() {
    clearTimeout(this.timer);
    return (this.sending ??= this.flush().finally(() => {
      this.sending = null;
    }));
  }
  async flush() {
    while (!this.clash && this.src !== this.saved) {
      const src = this.src,
        base = this.hash;
      // 応答が途切れると、書き換えが済んだかは分からない。元の内容に戻しても再確認する
      this.saved = null;
      const r = await call('PUT', 'model', { src, base, page: this.page }).catch(() => ({ status: 0 }));
      // 応答より先に届いた、別の画面や外での変更を巻き戻さない
      if (this.saved !== null || this.clash) continue;
      if (r.status === 200 || (r.status === 409 && r.src === src)) {
        this.saved = src;
        this.hash = r.hash;
      } else if (r.status === 409 && !r.busy) this.take(r.src, r.hash);
      else {
        status('bad', say().held);
        this.timer = setTimeout(() => this.push(), 1500);
        return false;
      }
    }
    status();
    return !this.clash;
  }
  /** ファイルが外で変わった。画面に未保存の変更がなければ、そのまま受け取る */
  take(src, hash) {
    if (src === this.src) {
      this.saved = src;
      this.hash = hash;
      this.clash = false;
      notice(null);
      return status();
    }
    if (!this.sending && !this.clash && hash === this.hash) return;
    if (this.clash || this.src !== this.saved) return this.conflict(src, hash);
    this.accept(src, hash);
  }
  accept(src, hash) {
    this.clash = false;
    this.src = this.saved = src;
    this.hash = hash;
    this.figures.forEach(f => f.changed(true));
    status();
  }
  conflict(src, hash) {
    this.clash = true;
    status();
    notice(
      say().conflict,
      [say().theirs, () => this.accept(src, hash)],
      [
        say().mine,
        () => {
          this.clash = false;
          this.saved = src;
          this.hash = hash;
          this.push();
        },
      ],
    );
  }
}

class LocalFigure extends Figure {
  buildPane() {
    super.buildPane();
    this.saveModel.remove();
    this.saveHtml.remove();
    this.chat = new Chat(this);
    this.tabs = make(
      'div',
      { className: 'tabs', role: 'tablist' },
      ...['chat', 'code', 'check'].map(id =>
        make('button', { type: 'button', role: 'tab', onclick: () => this.tab(id) }),
      ),
    );
    this.badge = make('span', { className: 'badge', hidden: true });
    this.grip = make('button', { type: 'button', className: 'grip' });
    this.locked = make('p', { className: 'sub', hidden: true });
    this.tools.prepend(this.locked);
    this.pane.prepend(this.tabs, this.chat.root);
    this.tab('chat');
    this.resize();
  }
  open(on) {
    super.open(on);
    this.pane.after(this.grip);
  }
  tab(id) {
    this.pane.dataset.tab = id;
    [...this.tabs.children].forEach((b, i) =>
      b.setAttribute('aria-selected', String(['chat', 'code', 'check'][i] === id)),
    );
    if (id === 'chat') this.chat.bottom();
  }
  jump(line) {
    this.tab('code');
    super.jump(line);
  }
  resize() {
    const split = w => {
      const x = Math.round(Math.min(Math.max(w, 300), innerWidth * 0.7));
      document.documentElement.style.setProperty('--left', x + 'px');
      try {
        localStorage.setItem('walkthrough:left', x);
      } catch {}
    };
    try {
      const w = +localStorage.getItem('walkthrough:left');
      if (w) split(w);
    } catch {}
    const g = this.grip;
    g.onpointerdown = e => {
      g.setPointerCapture(e.pointerId);
      this.stage.style.pointerEvents = 'none';
      g.onpointermove = m => split(m.clientX);
    };
    g.onpointerup = g.onpointercancel = () => {
      g.onpointermove = null;
      this.stage.style.pointerEvents = '';
    };
    g.onkeydown = e => {
      const d = { ArrowLeft: -24, ArrowRight: 24 }[e.key];
      if (d) {
        e.preventDefault();
        split(this.pane.getBoundingClientRect().width + d);
      }
    };
  }
  tell(r) {
    super.tell(r);
    this.last = r;
    const s = say(),
      bad =
        r.errors.length || r.scenarios?.reduce((n, x, i) => n + (r.shown?.includes(i) && x.multi ? x.bad : 0), 0) || 0,
      n = r.errors.length || bad || r.warns?.length || 0;
    this.badge.hidden = !n;
    this.badge.textContent = n.toLocaleString('en-US');
    this.badge.classList.toggle('bad', !!bad);
    if (r.errors.length && agent)
      this.report.append(
        make(
          'button',
          {
            type: 'button',
            className: 'ask',
            disabled: busy,
            onclick: () => {
              this.tab('chat');
              this.chat.send(s.fixText);
            },
          },
          s.fix(agent),
        ),
      );
  }
  words() {
    super.words();
    if (!this.tabs) return;
    const s = say();
    this.toggle.hidden = true;
    this.grip.setAttribute('aria-label', s.size);
    this.grip.title = s.size;
    ['chat', 'codeTab', 'check'].forEach((k, i) =>
      this.tabs.children[i].replaceChildren(s[k], ...(i === 2 ? [this.badge] : [])),
    );
    this.locked.textContent = s.busyNote(agent ?? '');
    this.chat.words();
  }
  lock(on) {
    this.paused = ended ? 'ended' : on ? 'busy' : null;
    this.sync();
    this.area.readOnly = on;
    this.locked.hidden = !on;
    this.reset.disabled = on || this.model.src === this.model.original;
  }
  /** エージェントに渡す、いまの画面の状態 */
  state() {
    const r = this.last,
      at = this.at,
      sc = r?.scenarios?.[at?.scenario ?? r?.shown?.[0] ?? 0];
    return r
      ? `${say().view(sc?.name ?? '', [at?.view, at?.display].filter(Boolean).join(' / '), at?.order)}\n${this.digest(r)}`
      : '';
  }
  /** チェックの結果を、エージェントが読む文章にする */
  digest(r) {
    const lines = [
      say().result + ':',
      ...r.errors.map(e => `[エラー/error] ${e}`),
      ...(r.warns ?? []).map(w => `[警告/warning] ${w}`),
    ];
    if (!r.errors.length) {
      if (lines.length === 1) lines.push(this.t.clean);
      for (const x of r.scenarios ?? [])
        if (x.multi)
          lines.push(
            `${x.name}: ${this.t.count(String(x.total), String(x.bad))}`,
            ...x.outcomes.map(o => `  ${o.bad ? '×' : '○'} ${o.text} (${this.t.times(String(o.count))}) ${o.order}`),
          );
    }
    return lines.join('\n');
  }
  /** いまのモデルから、渡せる1枚のHTMLを作る。エラーがあれば null */
  async html() {
    const src = this.model.src,
      first = await examine('html', src, { lang: this.lang, pick: {} }, this.t);
    if (first.errors.length) return null;
    const { title, langs } =
      first.langs[0] === this.lang ? first : await examine('html', src, { lang: first.langs[0], pick: {} }, this.t);
    return KIT.compose(KIT.files, src, { title, lang: langs[0], pick: { langs } });
  }
}

/** 返事の文章を、段落、箇条書き、コード、太字だけ整えて表示する。HTMLとしては解釈しない */
function prose(text) {
  const inline = s =>
      s
        .split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/)
        .filter(Boolean)
        .map(x =>
          x[0] === '`' && x.length > 2
            ? make('code', {}, x.slice(1, -1))
            : x.startsWith('**') && x.length > 4
              ? make('b', {}, x.slice(2, -2))
              : x,
        ),
    out = [];
  let list = null;
  for (const block of text.split(/\n{2,}/)) {
    let p = null;
    for (const line of block.split('\n')) {
      const li = /^\s*(?:[-*・]|\d+\.)\s+(.*)/.exec(line);
      if (li) {
        p = null;
        if (!list) out.push((list = make('ul')));
        list.append(make('li', {}, ...inline(li[1])));
      } else if (line.trim()) {
        list = null;
        const h = line.replace(/^#+\s+/, '');
        if (p) p.append(make('br'), ...inline(h));
        else out.push((p = make('p', {}, ...inline(h))));
      }
    }
    if (!/^\s*(?:[-*・]|\d+\.)\s/.test(block.split('\n').at(-1))) list = null;
  }
  return out;
}

class Chat {
  constructor(figure) {
    this.figure = figure;
    this.entries = [];
    this.log = make('div', { className: 'log' });
    this.log.setAttribute('role', 'log');
    this.input = make('textarea', { rows: 1 });
    this.button = make('button', { type: 'submit' });
    this.model = make('select');
    this.pick = make('label', { hidden: true }, make('span'), this.model);
    this.talk = make('span', { className: 'talk' });
    this.foot = make('div', { className: 'foot' }, this.pick, this.talk);
    this.form = make(
      'form',
      {
        onsubmit: e => {
          e.preventDefault();
          busy ? call('POST', 'stop') : this.send(this.input.value);
        },
      },
      this.input,
      this.button,
      this.foot,
    );
    // 日本語の変換を確定する Enter では送らない
    this.input.onkeydown = e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        if (!busy) this.send(this.input.value);
      }
    };
    this.input.oninput = () => this.words();
    this.root = make('div', { className: 'chat' }, this.log, this.form);
  }
  /** 選べるモデルを並べる。選べないエージェントでは出さない */
  offer(now) {
    this.pick.hidden = !models.length;
    this.model.replaceChildren(
      ...['', ...models].map(m => make('option', { value: m }, m && m[0].toUpperCase() + m.slice(1))),
    );
    this.model.value = now ?? '';
  }
  async send(text) {
    if (!text.trim() || busy || !agent) return;
    if (!(await settle())) return;
    const r = await call('POST', 'chat', { text, state: this.figure.state(), model: this.model.value || null }).catch(
      () => ({ status: 0 }),
    );
    if (r.status === 202) {
      if (this.input.value === text) this.input.value = '';
      this.words();
    }
  }
  put(entry) {
    const i = this.entries.findIndex(e => e.id === entry.id);
    if (i < 0) this.entries.push(entry);
    else this.entries[i] = entry;
    this.draw(entry.id);
  }
  add(id, text) {
    const e = this.entries.find(x => x.id === id);
    if (e) {
      e.text += text;
      this.draw(id);
    }
  }
  draw(only) {
    const near = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 60;
    if (only && this.log.querySelector('[data-id]')) {
      const e = this.entries.find(x => x.id === only),
        old = this.log.querySelector(`[data-id="${only}"]`),
        el = this.item(e);
      if (old) old.replaceWith(el);
      else this.log.append(el);
    } else this.log.replaceChildren(...(this.entries.length ? this.entries.map(e => this.item(e)) : [this.hint()]));
    if (near) this.bottom();
  }
  bottom() {
    this.log.scrollTop = this.log.scrollHeight;
  }
  hint() {
    const s = say();
    return make(
      'div',
      { className: 'hint' },
      ...(agent
        ? [
            make('p', {}, s.hint(agent)),
            ...s.tries.map(t =>
              make(
                'button',
                {
                  type: 'button',
                  onclick: () => {
                    this.input.value = t;
                    this.words();
                    this.input.focus();
                  },
                },
                t,
              ),
            ),
          ]
        : ended
          ? []
          : [make('p', {}, s.none(missing.join(', ')))]),
    );
  }
  item(e) {
    const s = say(),
      el = make('div', { className: e.role });
    el.dataset.id = e.id;
    if (e.role === 'user') {
      el.textContent = e.text;
      return el;
    }
    const last = e.tools.at(-1),
      did = make('div', { className: 'did' });
    el.append(...prose(e.text), did);
    if (e.state === 'running')
      did.append(
        last
          ? ({ Read: s.reading(last.target), Edit: s.writing, Write: s.writing }[last.name] ?? s.finding) + '…'
          : s.thinking,
      );
    if (e.state === 'stopped') did.append(s.stopped);
    if (e.state === 'failed') {
      did.classList.add('bad');
      did.append(
        s.failed + (e.error ?? ''),
        ...(/log ?in|auth/i.test(e.error ?? '') ? [make('span', {}, s.login(login))] : []),
      );
    }
    if (e.fresh) el.prepend(make('div', { className: 'did bad' }, s.notResumed));
    if (e.model) el.append(make('div', { className: 'did' }, e.model));
    if (e.denied?.length)
      el.append(
        make(
          'div',
          { className: 'did bad' },
          s.denied([...new Set(e.denied.map(d => [d.name, d.target].filter(Boolean).join(' ')))].join(', ')),
        ),
      );
    if (e.changed)
      el.append(
        make(
          'div',
          { className: 'did' },
          e.undone
            ? s.undone
            : make('button', { type: 'button', onclick: () => this.figure.jump(e.changed[0]) }, s.changed(e.changed)),
          e.undone ? null : this.undo(e),
        ),
      );
    return el;
  }
  undo(e) {
    const b = make('button', { type: 'button', disabled: busy || ended }, say().undo);
    let sure = false;
    b.onclick = async () => {
      if (!(await settle())) return;
      const r = await call('POST', 'undo', { id: e.id, force: sure });
      if (r.status === 409 && !r.busy) {
        sure = true;
        b.textContent = say().undoSure;
        setTimeout(() => {
          sure = false;
          b.textContent = say().undo;
        }, 5000);
      }
    };
    return b;
  }
  words() {
    const s = say();
    this.input.placeholder = busy ? s.placeBusy(agent) : agent ? s.placeTo(agent) : s.place;
    this.input.setAttribute('aria-label', s.name);
    this.foot.hidden = !agent;
    this.talk.textContent = resumed ? s.resumed : s.fresh;
    this.pick.firstChild.textContent = s.model;
    if (this.model.firstChild) this.model.firstChild.textContent = s.usual;
    this.input.disabled = !agent;
    this.button.textContent = busy ? s.stop : s.send;
    this.button.disabled = !agent || (!busy && !this.input.value.trim());
  }
}

/** 図で入力中の分も含めて、保存し終えるまで待つ */
async function settle() {
  await figure.settle();
  return file.push();
}
function words() {
  document.documentElement.lang = lang;
  $('html').textContent = say().html;
  $('quit').textContent = say().quit;
  status();
}
function work(on) {
  busy = on;
  $('quit').disabled = on;
  figure.lock(on);
  figure.chat.words();
  figure.chat.draw();
  if (!on && figure.last) figure.tell(figure.last);
}
$('html').onclick = async () => {
  if (!(await settle())) return;
  const html = await figure.html();
  if (!html) return status('bad', say().htmlBad);
  const r = await call('POST', 'html', { html }).catch(() => ({}));
  status(r.status === 200 ? '' : 'bad', r.status === 200 ? say().wrote(r.file) : say().lost);
};

// サーバーを終わらせる。起動したエージェントは、プロセスが終わったことと、その出力を読んで、元の会話を続けられる
$('quit').onclick = async () => {
  if (await settle()) await call('POST', 'quit').catch(() => {});
};

const hear = {
  hello(m) {
    agent = m.agent;
    missing = m.missing;
    login = m.login;
    resumed = m.resumed;
    models = m.models;
    online = true;
    if (!figure) {
      lang = new URLSearchParams(location.search).get('lang') ?? m.lang;
      $('name').textContent = m.name;
      document.title = `Walkthrough: ${m.name}`;
      file = new FileModel(m.name, m.src, m.hash);
      const el = document.querySelector('.figure');
      el.dataset.model = m.name;
      figure = new LocalFigure(el, () => file, lang);
    } else file.take(m.src, m.hash);
    file.page = m.page;
    figure.chat.entries = m.chat;
    figure.chat.offer(m.model);
    words();
    work(m.busy);
    figure.chat.bottom();
  },
  model: m => file.take(m.src, m.hash),
  chat: m => figure.chat.put(m.entry),
  delta: m => figure.chat.add(m.id, m.text),
  busy(m) {
    resumed = m.resumed ?? resumed;
    work(m.busy);
  },
  bye() {
    ended = true;
    agent = null;
    work(false);
    figure.lock(true);
    figure.locked.hidden = true;
    for (const id of ['html', 'quit']) $(id).hidden = true;
    notice(null);
    status();
  },
  async check(m) {
    const r = await examine('agent', m.src, { lang, pick: {} }, figure.t);
    call('POST', 'checked', { id: m.id, text: figure.digest(r), errors: r.errors.length > 0 });
  },
};
async function listen() {
  try {
    const r = await fetch('/api/events', { headers: { 'x-key': key } });
    stray = r.status === 403;
    if (!r.ok) throw new Error(r.status);
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (rest + value).split('\n');
      rest = lines.pop();
      for (const l of lines)
        if (l) {
          const m = JSON.parse(l);
          hear[m.type]?.(m);
        }
    }
  } catch (e) {
    if (e instanceof TypeError === false && !/^\d+$/.test(e.message)) console.error(e);
  }
  if (ended) return;
  online = false;
  status();
  setTimeout(listen, 1500);
}
listen();
