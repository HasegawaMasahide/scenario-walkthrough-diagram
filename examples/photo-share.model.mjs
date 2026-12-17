/** @type {import('../references/model').Model} */
export default {
  type: 'system',
  langs: ['ja', 'en'],
  title: { ja: '写真投稿サイトの構成', en: 'Architecture of a photo sharing site' },
  lead: { ja: 'ワーカーは1台しかない。止まると、投稿はどうなるか。', en: 'There is only one worker. What happens to a post when it stops?' },
  // 見た目の種類。今ある構成図の色、破線、太さを写す。legend を書いた種類は凡例に並ぶ
  // Kinds of looks, copied from an existing diagram. Those with a legend are listed under the diagram
  styles: {
    plain: { color: { light: '#1d2530', dark: '#e3e8ef' }, width: 1.6 },
    store: { color: 'purple', fill: { light: '#f5f0fc', dark: '#2a2339' } },
    http: { color: { light: '#4a5563', dark: '#b4bfcc' }, width: 1.4, legend: 'HTTP' },
    sql: { color: 'purple', text: 'purple', width: 1.4, legend: 'SQL' },
    queue: { color: 'green', text: 'green', width: 2, legend: { ja: 'キュー', en: 'Queue' } },
    scaling: { color: 'gray', dash: true, bold: true },
    note: { color: { light: '#a3327a', dark: '#f2a3d0' }, bold: true },
  },
  nodes: {
    browser: { label: { ja: 'ブラウザ', en: 'Browser' }, style: 'plain', x: 70, y: 150, w: 96 },
    lb: { label: 'LB', style: 'plain', x: 286, y: 150, w: 56 },
    web: {
      label: { ja: 'Webサーバー', en: 'Web server' }, style: 'plain', sub: 'nginx', x: 420, y: 150, w: 160,
      roles: { post: { ja: '投稿画面', en: 'Posting page' }, list: { ja: '一覧画面', en: 'List page' } },
    },
    api: {
      label: { ja: 'APIサーバー', en: 'API server' }, style: 'plain', sub: 'PHP', x: 740, y: 150, w: 160,
      roles: { post: { ja: '投稿API', en: 'Post API' }, list: { ja: '一覧API', en: 'List API' } },
    },
    queue: { label: { ja: 'キュー', en: 'Queue' }, style: 'store', sub: 'Redis', x: 420, y: 310 },
    worker: {
      label: { ja: 'ワーカー', en: 'Worker' }, style: 'plain', x: 420, y: 470, w: 160,
      sub: ['Python', { text: { ja: '1台のみ', en: 'Only one' }, style: 'note' }],
      roles: { resize: { ja: '縮小版を作る', en: 'Make thumbnails' } },
    },
    db: { label: 'DB', style: 'store', sub: 'MySQL', x: 740, y: 470 },
    files: { label: { ja: '写真の保存先', en: 'Photo storage' }, style: 'store', x: 70, y: 470 },
  },
  // 2つ目のグループのノードは、1つ目のグループにすべて含まれるので、内側に描かれる
  // The second group is drawn inside the first, because the first contains all of its nodes
  groups: [
    { label: { ja: '自社環境', en: 'Our network' }, nodes: ['lb', 'web', 'api', 'queue', 'worker', 'db'] },
    { label: { ja: '自動で増減（各2〜6台）', en: 'Auto scaling (2-6 each)' }, nodes: ['web', 'api'], style: 'scaling' },
  ],
  edges: {
    // エッジが通り抜けるノードは via に書く。roles は、両端で使うロール / via: what the edge passes through. roles: used at the two ends
    bw: { from: 'browser', to: 'web', via: ['lb'], style: 'http', roles: { web: 'post' }, labelShift: [-42, 0] },
    wa: { from: 'web', to: 'api', style: 'http', roles: { web: 'post', api: 'post' } },
    ad: { from: 'api', to: 'db', style: 'sql', roles: { api: 'post' }, shift: [20, 20] },
    aq: { from: 'api', to: 'queue', style: 'queue', async: true, roles: { api: 'post' }, route: 'vh', shift: [-40, 0], labelOn: 1 },
    qw: { from: 'queue', to: 'worker', style: 'queue', async: true, roles: { worker: 'resize' } },
    wd: { from: 'worker', to: 'db', style: 'sql', roles: { worker: 'resize' } },
    wf: { from: 'worker', to: 'files', style: 'http', roles: { worker: 'resize' } },
    bf: { from: 'browser', to: 'files', style: 'http' },
  },
  scenarios: [
    {
      id: 'post',
      name: { ja: '写真を投稿する', en: 'Post a photo' },
      init: () => ({ posts: 0, jobs: 0, photo: false, thumb: false, seen: null }),
      tasks: [
        { id: 'A', name: { ja: '投稿の受付', en: 'Accept the post' }, steps: [
          { edge: 'bf', text: { ja: '写真を置く', en: 'Upload photo' }, do: s => { s.photo = true; } },
          { edge: 'bw', text: { ja: '投稿を送る', en: 'Send the post' } },
          { edge: 'wa', text: { ja: '投稿を登録する', en: 'Register the post' } },
          { edge: 'ad', text: { ja: '投稿を書く', en: 'Save it' }, do: s => { s.posts = 1; } },
          { edge: 'aq', text: { ja: '縮小を頼む', en: 'Ask for a thumbnail' }, do: s => { s.jobs = 1; } },
          { edge: 'wa', back: true, text: { ja: '受付を返す', en: 'Accepted' } },
          { edge: 'bw', back: true, text: { ja: '完了画面を返す', en: 'Show "Posted"' }, do: s => { s.seen = s.thumb; } },
        ] },
        { id: 'B', name: { ja: '縮小版の作成', en: 'Make the thumbnail' }, steps: [
          { edge: 'qw', text: { ja: '仕事を取り出す', en: 'Take the job' }, after: 'A5', do: s => { s.jobs = 0; } },
          { edge: 'wf', back: true, text: { ja: '元の写真を読む', en: 'Read the photo' } },
          { edge: 'wf', text: { ja: '縮小版を置く', en: 'Save thumbnail' }, do: s => { s.thumb = true; } },
          { edge: 'wd', text: { ja: '完了を書く', en: 'Mark as done' } },
        ] },
      ],
      show: s => ({
        db: { ja: `投稿${s.posts}件`, en: `${s.posts} ${s.posts === 1 ? 'post' : 'posts'}` },
        queue: { ja: `${s.jobs}件`, en: `${s.jobs} ${s.jobs === 1 ? 'job' : 'jobs'}` },
        files: s.thumb ? { ja: '元と縮小版', en: 'photo, thumb' } : s.photo ? { ja: '元の写真だけ', en: 'photo only' } : { ja: '空', en: 'empty' },
      }),
      result: (s, end) => !end ? { text: { ja: '進行中', en: 'In progress' } }
        : s.seen ? { text: { ja: '完了画面が出たとき、縮小版はもうある', en: 'The thumbnail is ready when "Posted" appears' } }
        : { text: { ja: '完了画面が出たとき、縮小版はまだない。少し後にできる', en: 'The thumbnail is not ready when "Posted" appears. It follows shortly' } },
    },
    {
      id: 'down',
      name: { ja: 'ワーカーが止まっている', en: 'The worker is down' },
      init: () => ({ posts: 0, jobs: 0, photo: false }),
      down: ['worker'],
      tasks: [{ id: 'A', name: { ja: '投稿の受付', en: 'Accept the post' }, steps: [
        { edge: 'bf', text: { ja: '写真を置く', en: 'Upload photo' }, do: s => { s.photo = true; } },
        { edge: 'bw', text: { ja: '投稿を送る', en: 'Send the post' } },
        { edge: 'wa', text: { ja: '投稿を登録する', en: 'Register the post' } },
        { edge: 'ad', text: { ja: '投稿を書く', en: 'Save it' }, do: s => { s.posts = 1; } },
        { edge: 'aq', text: { ja: '縮小を頼む', en: 'Ask for a thumbnail' }, do: s => { s.jobs = 1; } },
        { edge: 'wa', back: true, text: { ja: '受付を返す', en: 'Accepted' } },
        { edge: 'bw', back: true, text: { ja: '完了画面を返す', en: 'Show "Posted"' } },
      ] }],
      show: s => ({
        db: { ja: `投稿${s.posts}件`, en: `${s.posts} ${s.posts === 1 ? 'post' : 'posts'}` },
        queue: { ja: `${s.jobs}件`, en: `${s.jobs} ${s.jobs === 1 ? 'job' : 'jobs'}` },
        files: s.photo ? { ja: '元の写真だけ', en: 'photo only' } : { ja: '空', en: 'empty' },
      }),
      warn: s => s.jobs ? ['queue'] : [],
      result: (s, end) => ({ text: end
        ? { ja: '投稿はできる。縮小の仕事はキューに残り、ワーカーが戻るまで縮小版はできない', en: 'Posting works. The job stays in the queue, and there is no thumbnail until the worker is back' }
        : { ja: '進行中', en: 'In progress' } }),
    },
    {
      id: 'list',
      name: { ja: '一覧を見る', en: 'View the list' },
      // 同じエッジを通るが、使うロールが違う。タスクの roles で上書きする / Same edges, different roles. The task overrides them
      tasks: [{ id: 'A', name: { ja: '一覧の表示', en: 'Show the list' }, roles: { web: 'list', api: 'list' }, steps: [
        { edge: 'bw', text: { ja: '一覧を開く', en: 'Open the list' } },
        { edge: 'wa', text: { ja: '一覧を求める', en: 'Get the list' } },
        { edge: 'ad', back: true, text: { ja: '投稿を読む', en: 'Read posts' } },
        { edge: 'wa', back: true, text: { ja: '一覧を返す', en: 'Return the list' } },
        { edge: 'bw', back: true, text: { ja: '画面を返す', en: 'Return the page' } },
        { edge: 'bf', back: true, text: { ja: '縮小版を読む', en: 'Read thumbnails' } },
      ] }],
    },
  ],
};
