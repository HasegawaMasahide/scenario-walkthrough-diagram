/** @type {import('../references/model').Model} */
export default {
  type: 'system',
  title: '商品価格のキャッシュと注文処理',
  lead: 'AとBを別々に進めて、順序によって結果がどう変わるかを確かめる。',
  nodes: {
    browser: { label: 'ブラウザ', x: 70, y: 160, w: 96 },
    api: { label: 'APIサーバー', x: 350, y: 160 },
    redis: { label: 'Redis', x: 650, y: 70 },
    db: { label: 'DB', x: 650, y: 160 },
    queue: { label: 'キュー', x: 650, y: 290 },
    worker: { label: 'ワーカー', x: 350, y: 290 },
    mail: { label: 'メール配信', x: 70, y: 290, w: 96 },
  },
  groups: [{ label: '自社環境', nodes: ['api', 'redis', 'db', 'queue', 'worker'] }],
  edges: {
    ba: { from: 'browser', to: 'api' },
    ar: { from: 'api', to: 'redis', route: 'vh' },
    ad: { from: 'api', to: 'db', shift: [-8, 0] },
    aq: { from: 'api', to: 'queue', route: 'hvh', at: 440, shift: [14, -12], async: true, labelOn: 2 },
    qw: { from: 'queue', to: 'worker', shift: [12, 0], async: true },
    wm: { from: 'worker', to: 'mail' },
  },
  scenarios: [
    {
      name: '閲覧と更新が競合',
      init: () => ({ db: 100, redis: null, held: null }),
      flows: [
        { id: 'A', name: '商品を閲覧', steps: [
          { edge: 'ba', text: '商品を要求する' },
          { edge: 'ar', back: true, name: 'キャッシュを見る', text: '「なし」を返す' },
          { edge: 'ad', back: true, name: 'DBの価格を読む', do: s => { s.held = s.db; }, text: s => `${s.held}円を返す` },
          { edge: 'ar', name: '読んだ価格を保存する', do: s => { s.redis = s.held; }, text: s => `${s.held}円を保存` },
          { edge: 'ba', back: true, name: '価格を表示する', text: s => `${s.held}円を返す` },
        ] },
        { id: 'B', name: '価格を120円に更新', steps: [
          { edge: 'ba', text: '変更を送信する' },
          { edge: 'ad', name: 'DBを書き換える', do: s => { s.db = 120; }, text: '120円を書く' },
          { edge: 'ar', text: 'キャッシュを消す', do: s => { s.redis = null; } },
          { edge: 'ba', back: true, text: '完了を返す' },
        ] },
      ],
      participants: [{ node: 'browser', flow: 'A', label: 'ブラウザA' }, { node: 'api', flow: 'A', label: 'API（A）' }, 'redis', 'db', { node: 'api', flow: 'B', label: 'API（B）' }, { node: 'browser', flow: 'B', label: 'ブラウザB' }],
      show: s => ({ db: `${s.db}円`, redis: s.redis == null ? '空' : `${s.redis}円`, api: s.held ? `Aの手元：${s.held}円` : '', 'api:A': s.held ? `手元：${s.held}円` : '' }),
      warn: s => [...(s.held && s.held !== s.db ? ['api'] : []), ...(s.redis != null && s.redis !== s.db ? ['redis'] : [])],
      watch: [{ from: 'A3', to: 'A4', when: 'B2', text: 'この間に\nDBが更新' }],
      result: (s, end) => s.redis != null && s.redis !== s.db
        ? { bad: true, text: end ? `不整合。DBは${s.db}円なのに、Redisに${s.redis}円が残り続ける` : 'RedisとDBの価格が食い違っている' }
        : { text: end ? '整合。次の閲覧には120円が表示される' : '進行中' },
      startAt: 'A1 A2 A3 B1 B2 B3',
      presets: [{ name: '不整合になる直前へ', order: 'A1 A2 A3 B1 B2 B3' }],
    },
    {
      name: '注文とワーカー',
      init: () => ({ order: false, jobs: 0, first: null }),
      flows: [
        { id: 'A', name: '注文の受付', steps: [
          { edge: 'ba', text: '注文を送信する' },
          { edge: 'ad', text: '注文を書き込む', do: s => { s.order = true; } },
          { edge: 'aq', text: '送信ジョブを積む', do: s => { s.jobs = 1; } },
          { edge: 'ba', back: true, text: '受付完了を返す', do: s => { s.first ??= '画面'; } },
        ] },
        { id: 'B', name: 'ワーカーの処理', steps: [
          { edge: 'qw', text: 'ジョブを取り出す', after: 'A3' },
          { edge: 'wm', text: 'メールを依頼する' },
          { edge: 'wm', back: true, text: '受付結果を返す', do: s => { s.first ??= 'メール'; } },
          { edge: 'qw', back: true, text: '完了を記録する', do: s => { s.jobs = 0; } },
        ] },
      ],
      show: s => ({ db: s.order ? '注文あり' : '注文なし', queue: `${s.jobs}件` }),
      result: (s, end) => ({ text: s.first ? `${s.first}が先に完了した${end ? '。どちらが先でも注文は成立する' : ''}` : '進行中' }),
    },
  ],
};
