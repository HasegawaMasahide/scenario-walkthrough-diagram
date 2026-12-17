/** @type {import('../references/model').Model} */
export default {
  type: 'system',
  langs: ['ja', 'en'],
  title: { ja: '商品価格のキャッシュと注文処理', en: 'Product price cache and order processing' },
  lead: { ja: 'AとBを別々に進めて、順序によって結果がどう変わるかを確かめる。', en: 'Advance A and B separately and see how the order changes the result.' },
  nodes: {
    browser: { label: { ja: 'ブラウザ', en: 'Browser' }, x: 70, y: 160, w: 96 },
    api: { label: { ja: 'APIサーバー', en: 'API server' }, x: 350, y: 160 },
    redis: { label: 'Redis', x: 650, y: 70 },
    db: { label: 'DB', x: 650, y: 160 },
    queue: { label: { ja: 'キュー', en: 'Queue' }, x: 650, y: 290 },
    worker: { label: { ja: 'ワーカー', en: 'Worker' }, x: 350, y: 290 },
    mail: { label: { ja: 'メール配信', en: 'Email' }, x: 70, y: 290, w: 96 },
  },
  groups: [{ label: { ja: '自社環境', en: 'Our network' }, nodes: ['api', 'redis', 'db', 'queue', 'worker'] }],
  edges: {
    ba: { from: 'browser', to: 'api' },
    ar: { from: 'api', to: 'redis', route: 'vh' },
    ad: { from: 'api', to: 'db', shift: [-8, 0] },
    aq: { from: 'api', to: 'queue', route: 'hvh', at: 440, shift: [14, -12], async: true, labelOn: 2 },
    qw: { from: 'queue', to: 'worker', shift: [12, 0], async: true },
    wm: { from: 'worker', to: 'mail' },
  },
  chapters: [
    {
      id: 'cache', scenarios: ['race'],
      title: { ja: '1章 古い価格がキャッシュに残る', en: 'Chapter 1: A stale price in the cache' },
      lead: { ja: '閲覧と更新が重なると、どの順序で古い価格が残るのか。', en: 'When a view overlaps with an update, which order leaves the old price behind?' },
    },
    {
      id: 'email', scenarios: ['worker'],
      title: { ja: '2章 注文の受付とメール送信', en: 'Chapter 2: Accepting an order and sending the email' },
      lead: { ja: '画面への応答とメールは、どちらが先に終わるのか。', en: 'Which finishes first, the response to the screen or the email?' },
    },
  ],
  scenarios: [
    {
      id: 'race',
      name: { ja: '閲覧と更新が競合', en: 'Read races with update' },
      init: () => ({ db: 100, redis: null, held: null }),
      tasks: [
        { id: 'A', name: { ja: '商品を閲覧', en: 'View the product' }, steps: [
          { edge: 'ba', text: { ja: '商品を要求する', en: 'Request product' } },
          { edge: 'ar', back: true, name: { ja: 'キャッシュを見る', en: 'Look in the cache' }, text: { ja: '「なし」を返す', en: 'Cache miss' } },
          { edge: 'ad', back: true, name: { ja: 'DBの価格を読む', en: 'Read the price from the DB' }, do: s => { s.held = s.db; }, text: s => ({ ja: `${s.held}円を返す`, en: `Return ¥${s.held}` }) },
          { edge: 'ar', name: { ja: '読んだ価格を保存する', en: 'Cache the price it read' }, do: s => { s.redis = s.held; }, text: s => ({ ja: `${s.held}円を保存`, en: `Cache ¥${s.held}` }) },
          { edge: 'ba', back: true, name: { ja: '価格を表示する', en: 'Show the price' }, text: s => ({ ja: `${s.held}円を返す`, en: `Return ¥${s.held}` }) },
        ] },
        { id: 'B', name: { ja: '価格を120円に更新', en: 'Change the price to ¥120' }, steps: [
          { edge: 'ba', text: { ja: '変更を送信する', en: 'Send change' } },
          { edge: 'ad', name: { ja: 'DBを書き換える', en: 'Update the DB' }, do: s => { s.db = 120; }, text: { ja: '120円を書く', en: 'Write ¥120' } },
          { edge: 'ar', text: { ja: 'キャッシュを消す', en: 'Clear the cache' }, do: s => { s.redis = null; } },
          { edge: 'ba', back: true, text: { ja: '完了を返す', en: 'Return OK' } },
        ] },
      ],
      participants: [
        { node: 'browser', task: 'A', label: { ja: 'ブラウザA', en: 'Browser A' } },
        { node: 'api', task: 'A', label: { ja: 'API（A）', en: 'API (A)' } },
        'redis', 'db',
        { node: 'api', task: 'B', label: { ja: 'API（B）', en: 'API (B)' } },
        { node: 'browser', task: 'B', label: { ja: 'ブラウザB', en: 'Browser B' } },
      ],
      show: s => ({
        db: { ja: `${s.db}円`, en: `¥${s.db}` },
        redis: s.redis == null ? { ja: '空', en: 'empty' } : { ja: `${s.redis}円`, en: `¥${s.redis}` },
        api: s.held ? { ja: `Aの手元：${s.held}円`, en: `A holds ¥${s.held}` } : '',
        'api:A': s.held ? { ja: `手元：${s.held}円`, en: `holds ¥${s.held}` } : '',
      }),
      warn: s => [...(s.held && s.held !== s.db ? ['api'] : []), ...(s.redis != null && s.redis !== s.db ? ['redis'] : [])],
      watch: [{ from: 'A3', to: 'A4', when: 'B2', text: { ja: 'この間に\nDBが更新', en: 'DB changed\nin between' } }],
      result: (s, end) => {
        if (s.redis != null && s.redis !== s.db) return { bad: true, text: end
          ? { ja: `不整合。DBは${s.db}円なのに、Redisに${s.redis}円が残り続ける`, en: `Inconsistent. The DB has ¥${s.db}, but ¥${s.redis} stays in Redis` }
          : { ja: 'RedisとDBの価格が食い違っている', en: 'Redis and the DB disagree on the price' } };
        return { text: end ? { ja: '整合。次の閲覧には120円が表示される', en: 'Consistent. The next view shows ¥120' } : { ja: '進行中', en: 'In progress' } };
      },
      startAt: 'A1 A2 A3 B1 B2 B3',
      display: 'step',
      presets: [{ name: { ja: '不整合になる直前へ', en: 'Jump to just before it breaks' }, order: 'A1 A2 A3 B1 B2 B3' }],
    },
    {
      id: 'worker',
      name: { ja: '注文とワーカー', en: 'Order and worker' },
      init: () => ({ order: false, jobs: 0, first: null }),
      tasks: [
        { id: 'A', name: { ja: '注文の受付', en: 'Accept the order' }, steps: [
          { edge: 'ba', text: { ja: '注文を送信する', en: 'Send order' } },
          { edge: 'ad', text: { ja: '注文を書き込む', en: 'Save the order' }, do: s => { s.order = true; } },
          { edge: 'aq', text: { ja: '送信ジョブを積む', en: 'Queue an email' }, do: s => { s.jobs = 1; } },
          { edge: 'ba', back: true, text: { ja: '受付完了を返す', en: 'Confirm order' }, do: s => { s.first ??= 'screen'; } },
        ] },
        { id: 'B', name: { ja: 'ワーカーの処理', en: 'Process the job' }, steps: [
          { edge: 'qw', text: { ja: 'ジョブを取り出す', en: 'Take the job' }, after: 'A3' },
          { edge: 'wm', text: { ja: 'メールを依頼する', en: 'Request email' } },
          { edge: 'wm', back: true, text: { ja: '受付結果を返す', en: 'Accepted' }, do: s => { s.first ??= 'mail'; } },
          { edge: 'qw', back: true, text: { ja: '完了を記録する', en: 'Mark as done' }, do: s => { s.jobs = 0; } },
        ] },
      ],
      show: s => ({
        db: s.order ? { ja: '注文あり', en: 'order saved' } : { ja: '注文なし', en: 'no order' },
        queue: { ja: `${s.jobs}件`, en: s.jobs === 1 ? '1 job' : `${s.jobs} jobs` },
      }),
      result: (s, end) => {
        if (!s.first) return { text: { ja: '進行中', en: 'In progress' } };
        const ja = s.first === 'screen' ? '画面が先に完了した' : 'メールが先に完了した', en = s.first === 'screen' ? 'The screen finished first' : 'The email finished first';
        return { text: end ? { ja: `${ja}。どちらが先でも注文は成立する`, en: `${en}. The order is valid either way` } : { ja, en } };
      },
    },
  ],
};
