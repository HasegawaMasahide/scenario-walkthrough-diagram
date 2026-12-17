/** @type {import('../references/model').Model} */
export default {
  type: 'state',
  title: '注文の状態遷移',
  nodes: {
    received: { label: '受付', x: 80, y: 70 },
    waiting: { label: '決済待ち', x: 330, y: 70 },
    paid: { label: '支払済み', x: 580, y: 70 },
    shipped: { label: '発送済み', x: 830, y: 70, shape: 'end' },
    cancelled: { label: 'キャンセル', x: 80, y: 230, shape: 'end' },
    failed: { label: '決済失敗', x: 330, y: 230 },
    refunded: { label: '返金済み', x: 580, y: 230, shape: 'end' },
  },
  edges: {
    confirm: { from: 'received', to: 'waiting' },
    pay: { from: 'waiting', to: 'paid' },
    ship: { from: 'paid', to: 'shipped' },
    fail: { from: 'waiting', to: 'failed', shift: [-22, 0] },
    retry: { from: 'failed', to: 'waiting', shift: [22, 0], labelSide: 'right' },
    giveUp: { from: 'failed', to: 'cancelled' },
    refund: { from: 'paid', to: 'refunded', labelSide: 'right' },
  },
  scenarios: [
    {
      name: '決済を再試行して成功',
      flows: [{ id: 'A', name: '注文', start: 'received', steps: [
        { edge: 'confirm', text: '注文を確定する', info: { 条件: '在庫がある', 副作用: '在庫を引き当てる' } },
        { edge: 'fail', text: '決済が失敗する', info: { 副作用: '失敗回数を1増やす' } },
        { edge: 'retry', text: '再試行する', info: { 条件: '失敗回数が3回未満', 副作用: '決済を再要求する' } },
        { edge: 'pay', text: '決済が成功する', info: { 条件: '金額が注文と一致する', 副作用: '領収メールを送る' } },
        { edge: 'ship', text: '出荷を登録する', info: { 条件: '伝票番号がある', 副作用: '発送メールを送る' } },
      ] }],
      startAt: 'A1 A2',
    },
    {
      name: '再試行の上限でキャンセル',
      flows: [{ id: 'A', name: '注文', start: 'received', steps: [
        { edge: 'confirm', text: '注文を確定する', info: { 条件: '在庫がある', 副作用: '在庫を引き当てる' } },
        { edge: 'fail', text: '決済が失敗する', info: { 副作用: '失敗回数を1増やす' } },
        { edge: 'giveUp', text: '上限に達する', info: { 条件: '失敗回数が3回', 副作用: '在庫の引き当てを戻す' } },
      ] }],
    },
    {
      name: '発送前に返金',
      flows: [{ id: 'A', name: '注文', start: 'received', steps: [
        { edge: 'confirm', text: '注文を確定する', info: { 条件: '在庫がある', 副作用: '在庫を引き当てる' } },
        { edge: 'pay', text: '決済が成功する', info: { 条件: '金額が注文と一致する', 副作用: '領収メールを送る' } },
        { edge: 'refund', text: '返金を依頼する', info: { 条件: 'まだ発送していない', 副作用: '在庫を戻し、返金する' } },
      ] }],
    },
  ],
};
