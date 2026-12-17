/** @type {import('../references/model').Model} */
export default {
  type: 'system',
  langs: ['en'],
  title: 'Two sales at the same time',
  lead: 'Two items are left, and two shops sell one each at the same time. Is the stock still right?',
  // Nodes. x and y are the center
  nodes: {
    shopA: { label: 'Shop A', x: 80, y: 80 },
    shopB: { label: 'Shop B', x: 80, y: 260 },
    db: { label: 'Stock DB', x: 420, y: 170 },
  },
  // Edges. from calls to. A response is a step with back
  edges: {
    a: { from: 'shopA', to: 'db', route: 'hv' },
    b: { from: 'shopB', to: 'db', route: 'hv' },
  },
  scenarios: [
    {
      name: 'Sell one each at the same time',
      // Values at the start
      init: () => ({ stock: 2, sold: 0, a: null, b: null }),
      // Remove the // from the next line so that A and B cannot interrupt each other
      // exclusive: [['A1-A2', 'B1-B2']],
      tasks: [
        { id: 'A', name: 'Sell at shop A', steps: [
          { edge: 'a', back: true, name: 'Read the stock',
            do: s => { s.a = s.stock; }, text: s => `${s.a} left` },
          { edge: 'a', name: 'Subtract 1 and write',
            do: s => { s.stock = s.a - 1; s.sold++; }, text: s => `Write ${s.a - 1}` },
        ] },
        { id: 'B', name: 'Sell at shop B', steps: [
          { edge: 'b', back: true, name: 'Read the stock',
            do: s => { s.b = s.stock; }, text: s => `${s.b} left` },
          { edge: 'b', name: 'Subtract 1 and write',
            do: s => { s.stock = s.b - 1; s.sold++; }, text: s => `Write ${s.b - 1}` },
        ] },
      ],
      participants: ['shopA', 'db', 'shopB'],
      // Values shown inside the nodes
      show: s => ({ db: `${s.stock} left` }),
      // What must be true when everything is done
      result: (s, end) => !end ? { text: 'In progress' }
        : s.stock === 2 - s.sold ? { text: `The numbers match. ${s.stock} left` }
        : { bad: true,
            text: `The numbers do not match. ${s.sold} were sold, but the stock says ${s.stock} left` },
    },
  ],
};
