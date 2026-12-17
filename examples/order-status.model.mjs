/** @type {import('../references/model').Model} */
export default {
  type: 'state',
  langs: ['ja', 'en'],
  title: { ja: '注文の状態遷移', en: 'Order status' },
  nodes: {
    received: { label: { ja: '受付', en: 'Received' }, x: 80, y: 70 },
    waiting: { label: { ja: '決済待ち', en: 'Awaiting payment' }, x: 330, y: 70, w: 144 },
    paid: { label: { ja: '支払済み', en: 'Paid' }, x: 580, y: 70 },
    shipped: { label: { ja: '発送済み', en: 'Shipped' }, x: 830, y: 70, shape: 'end' },
    cancelled: { label: { ja: 'キャンセル', en: 'Cancelled' }, x: 80, y: 230, shape: 'end' },
    failed: { label: { ja: '決済失敗', en: 'Payment failed' }, x: 330, y: 230, w: 144 },
    refunded: { label: { ja: '返金済み', en: 'Refunded' }, x: 580, y: 230, shape: 'end' },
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
      id: 'retry',
      name: { ja: '決済を再試行して成功', en: 'Retry the payment and succeed' },
      tasks: [{ id: 'A', name: { ja: '注文', en: 'Order' }, start: 'received', steps: [
        { edge: 'confirm', text: { ja: '注文を確定する', en: 'Confirm' }, info: { ja: { 条件: '在庫がある', 副作用: '在庫を引き当てる' }, en: { Condition: 'Item is in stock', 'Side effect': 'Reserve the stock' } } },
        { edge: 'fail', text: { ja: '決済が失敗する', en: 'Payment fails' }, info: { ja: { 副作用: '失敗回数を1増やす' }, en: { 'Side effect': 'Add 1 to the failure count' } } },
        { edge: 'retry', text: { ja: '再試行する', en: 'Retry' }, info: { ja: { 条件: '失敗回数が3回未満', 副作用: '決済を再要求する' }, en: { Condition: 'Fewer than 3 failures', 'Side effect': 'Request the payment again' } } },
        { edge: 'pay', text: { ja: '決済が成功する', en: 'Payment OK' }, info: { ja: { 条件: '金額が注文と一致する', 副作用: '領収メールを送る' }, en: { Condition: 'The amount matches the order', 'Side effect': 'Send a receipt by email' } } },
        { edge: 'ship', text: { ja: '出荷を登録する', en: 'Ship' }, info: { ja: { 条件: '伝票番号がある', 副作用: '発送メールを送る' }, en: { Condition: 'A tracking number exists', 'Side effect': 'Send a shipping email' } } },
      ] }],
      startAt: 'A1 A2',
      display: 'step',
    },
    {
      id: 'limit',
      name: { ja: '再試行の上限でキャンセル', en: 'Cancel at the retry limit' },
      tasks: [{ id: 'A', name: { ja: '注文', en: 'Order' }, start: 'received', steps: [
        { edge: 'confirm', text: { ja: '注文を確定する', en: 'Confirm' }, info: { ja: { 条件: '在庫がある', 副作用: '在庫を引き当てる' }, en: { Condition: 'Item is in stock', 'Side effect': 'Reserve the stock' } } },
        { edge: 'fail', text: { ja: '決済が失敗する', en: 'Payment fails' }, info: { ja: { 副作用: '失敗回数を1増やす' }, en: { 'Side effect': 'Add 1 to the failure count' } } },
        { edge: 'giveUp', text: { ja: '上限に達する', en: 'Limit reached' }, info: { ja: { 条件: '失敗回数が3回', 副作用: '在庫の引き当てを戻す' }, en: { Condition: '3 failures', 'Side effect': 'Release the reserved stock' } } },
      ] }],
    },
    {
      id: 'refund',
      name: { ja: '発送前に返金', en: 'Refund before shipping' },
      tasks: [{ id: 'A', name: { ja: '注文', en: 'Order' }, start: 'received', steps: [
        { edge: 'confirm', text: { ja: '注文を確定する', en: 'Confirm' }, info: { ja: { 条件: '在庫がある', 副作用: '在庫を引き当てる' }, en: { Condition: 'Item is in stock', 'Side effect': 'Reserve the stock' } } },
        { edge: 'pay', text: { ja: '決済が成功する', en: 'Payment OK' }, info: { ja: { 条件: '金額が注文と一致する', 副作用: '領収メールを送る' }, en: { Condition: 'The amount matches the order', 'Side effect': 'Send a receipt by email' } } },
        { edge: 'refund', text: { ja: '返金を依頼する', en: 'Ask for refund' }, info: { ja: { 条件: 'まだ発送していない', 副作用: '在庫を戻し、返金する' }, en: { Condition: 'Not shipped yet', 'Side effect': 'Restock and refund' } } },
      ] }],
    },
  ],
};
