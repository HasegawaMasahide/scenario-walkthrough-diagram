# Guide

[日本語](guide.md) | English

The parts of a model you are likely to need. The full format is in [model.d.ts](model.d.ts).

## Adjust the layout

Press Adjust layout at the bottom right of the diagram to drag nodes and edges. Rough placement is enough. A node lines up with the center of another node or with a grid of 10. Edges follow the nodes, and take another route when they would no longer reach.

| Action | Effect |
|---|---|
| Drag a node | Moves the node |
| Drag an edge | Moves that segment sideways |
| Double-click an edge | Changes its route |
| Tab, then the arrow keys and Enter | The same from the keyboard |

Closing the page discards the changes. To keep them, do one of these.

- Press Copy changes, then give the text to Claude or copy the values into the model
- Press Save HTML to get a page with the new layout

On the demo page, moving things also updates the code of the model.

## Show steps together

The switch above the diagram changes how much you see. It works in architecture, state, and sequence diagrams.

| Show | You see | Good for |
|---|---|---|
| Step by step | The current step | Following what happens in order |
| All | Every step of the scenario | Seeing the whole process, printing, or taking a screenshot |
| Selected | The steps you pick in the list | Explaining how separate steps relate in one picture |

With All and Selected, each edge carries a number such as `A3`. Where the text would overlap a node, only the number is shown, and the list below has the text. Values inside nodes become the change made by the steps shown, such as `¥100 → ¥120`. Values and texts depend on the order of execution, so the order you advanced in Step by step is used, and the remaining steps are added from the first task.

To open a scenario this way, set `display` on it or use the URL.

```js
display: ['A3-A4', 'B2'], // or 'all'
```

In a URL, write `?display=all` or `?display=A3-A4,B2`. For example, [this diagram](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/price-cache.html?lang=en&display=A3-A4,B2-B3) opens with the four steps that leave a stale price in the cache.

## Roles inside the nodes

With `sub` and `roles`, a node always lists details such as the number of servers, the middleware, and what the server does. A role is colored from the moment it is called until it responds. Before the first step nothing is faded, so the page also reads as an ordinary architecture diagram.

```js
nodes: {
  web: { label: 'Web server', sub: '2 servers', x: 60, y: 100, w: 180, roles: { page: 'Serves pages', call: 'Calls the stock API' } },
  api: { label: 'API server', sub: '1 server', x: 400, y: 100, w: 180, roles: { stock: 'Stock API', report: 'Builds reports' } },
},
edges: {
  wa: { from: 'web', to: 'api', roles: { web: 'call', api: 'stock' } },
},
```

When the same edge uses different roles, override them with `roles` on a task or a step. For a node that the edge only passes through, such as a load balancer, use `via` on the edge.

## Match the colors and groups of an existing diagram

![Edge kinds, roles, and nested groups that follow an existing diagram](../docs/photo-share.en.png)

You can [try this one in your browser](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/photo-share.html?lang=en) ([model](../examples/photo-share.model.mjs)).

Define named styles in `styles`, and refer to them with `style` on nodes, edges, groups, and rows in a node. You can set the color, the background, the width, dashes, and bold text. Styles with a `legend` are listed under the diagram.

```js
styles: {
  server: { color: { light: '#1d2530', dark: '#e3e8ef' }, width: 1.5 },
  queue: { color: 'green', text: 'green', width: 2, legend: 'Queue' },
  note: { color: 'orange', bold: true },
  scaling: { color: 'gray', dash: true, bold: true },
},
nodes: {
  web: { label: 'Web server', style: 'server', sub: ['PHP 8.3', { text: 'No batch jobs here', style: 'note' }], x: 120, y: 120, w: 180 },
  queue: { label: 'Queue', x: 420, y: 120 },
},
edges: { wq: { from: 'web', to: 'queue', style: 'queue' } },
groups: [
  { label: 'Internal network', nodes: ['web', 'queue'] },
  { label: 'Auto scaling (1-2)', nodes: ['web'], style: 'scaling' },
],
```

A color is a name (`ink`, `gray`, `blue`, `orange`, `green`, `purple`, `red`) or a CSS value. The colors of styles stay the same as you step through. A highlight around the edge and the node shows the current step. With All and Selected, the highlights mark the edges of the steps shown.

Groups can be nested. A group whose nodes are all in another group is drawn inside it.

## One diagram, several chapters

For a document that discusses different points on the same architecture diagram, add `chapters` to the model. The diagram stays the same, and each chapter has its own scenarios and headings.

```js
chapters: [
  { id: 'cache', title: 'Chapter 1: A stale price in the cache', scenarios: ['race'] },
  { id: 'email', title: 'Chapter 2: Accepting an order and sending the email', scenarios: ['worker'] },
],
```

| To do this | Use |
|---|---|
| Write one HTML file per chapter | `build <model> [output-folder] --chapters` |
| Write one file with scenarios you pick | `build <model> --only race` |
| Link to or embed one HTML file from each chapter | `?chapter=cache` or `?only=race` at the end of the URL |

The checks always cover the whole model. Scenarios you leave out are still in the source of the HTML, so use a separate model for anything you must not share.

## Languages

Diagrams can be in Japanese, English, or both. With `langs: ['ja', 'en']` in the model, the page shows a language switch. It opens in the language of the browser, and `?lang=en` at the end of the URL sets it explicitly. Use `--lang ja` or `--lang en` for the output of the checker.

`SKILL.md` is written in Japanese with a short English section. Claude follows it and answers in your language.
