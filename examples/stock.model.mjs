/** @type {import('../references/model').Model} */
export default {
  type: 'system',
  title: '在庫を減らす処理が重なる',
  lead: '残り2個の商品を、2つの窓口が同時に1個ずつ売ると、在庫の数は合うか。',
  // ノード。x と y は中心の座標
  nodes: {
    shopA: { label: '窓口A', x: 80, y: 80 },
    shopB: { label: '窓口B', x: 80, y: 260 },
    db: { label: '在庫DB', x: 420, y: 170 },
  },
  // エッジ。from から to へ呼び出す。応答はステップの back で表す
  edges: {
    a: { from: 'shopA', to: 'db', route: 'hv' },
    b: { from: 'shopB', to: 'db', route: 'hv' },
  },
  scenarios: [
    {
      name: '同時に1個ずつ売る',
      // 値の初期状態
      init: () => ({ stock: 2, sold: 0, a: null, b: null }),
      // 次の行の先頭の // を消すと、A と B が互いの途中に割り込めなくなる
      // exclusive: [['A1-A2', 'B1-B2']],
      tasks: [
        { id: 'A', name: '窓口Aで販売', steps: [
          { edge: 'a', back: true, name: '在庫を読む',
            do: s => { s.a = s.stock; }, text: s => `残り${s.a}個` },
          { edge: 'a', name: '1個減らして書く',
            do: s => { s.stock = s.a - 1; s.sold++; }, text: s => `${s.a - 1}個と書く` },
        ] },
        { id: 'B', name: '窓口Bで販売', steps: [
          { edge: 'b', back: true, name: '在庫を読む',
            do: s => { s.b = s.stock; }, text: s => `残り${s.b}個` },
          { edge: 'b', name: '1個減らして書く',
            do: s => { s.stock = s.b - 1; s.sold++; }, text: s => `${s.b - 1}個と書く` },
        ] },
      ],
      participants: ['shopA', 'db', 'shopB'],
      // ノードの中に出す値
      show: s => ({ db: `${s.stock}個` }),
      // 全部終わったときに、何が成り立っていれば正しいか
      result: (s, end) => !end ? { text: '進行中' }
        : s.stock === 2 - s.sold ? { text: `数は合う。在庫は${s.stock}個` }
        : { bad: true,
            text: `数が合わない。${s.sold}個売ったのに、在庫は${s.stock}個と記録された` },
    },
  ],
};
