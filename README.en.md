<p align="center">
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en"><picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/hero.png">
    <img src="docs/hero.svg" width="960" alt="Scenario Walkthrough Diagram. The nine steps of a read (A) and an update (B) play on an architecture diagram with a browser, an API server, Redis, and a DB. After the update, the read writes the old ¥100 to Redis">
  </picture></a>
</p>

<h1 align="center">scenario-walkthrough-diagram</h1>

<p align="center">
  A skill for Claude Code that turns a state, architecture, or sequence diagram into a single HTML page.<br>
  You pick a scenario, and the page highlights one step at a time.
</p>

<p align="center">
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en"><b>Try the live demo</b></a> |
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en#editor"><b>Write one in your browser</b></a> |
  <a href="#install"><b>Install</b></a> |
  <a href="#use"><b>Use</b></a>
</p>

<p align="center"><a href="README.md">日本語</a> | English</p>

---

Concurrent work is split into tasks that you advance separately. The skill also runs through every possible order, finds the ones that give a wrong result, and tells you which ranges to make exclusive. The picture above plays one of the broken orders it found in an example (`examples/price-cache.model.mjs`). The DB has ¥120, but ¥100 stays in Redis.

The generated page looks like this.

![Replaying a race between a read and an update on the architecture diagram](docs/system.en.png)

The thinking behind it is in [references/concept.en.md](references/concept.en.md). Words such as node, edge, and task are defined in [references/terms.en.md](references/terms.en.md).

## Install

You need Node.js (tested on v22). There are no other dependencies.

You can hand the URL to Claude Code and let it do the rest. The steps it follows are in [AGENTS.md](AGENTS.md).

> Install https://github.com/HasegawaMasahide/scenario-walkthrough-diagram as a skill

To install it yourself, choose one of these.

**As a plugin** (run inside Claude Code 2.1.275 or later)

```
/plugin install scenario-walkthrough-diagram --marketplace HasegawaMasahide/scenario-walkthrough-diagram
```

**As a folder of skills**

```sh
git clone https://github.com/HasegawaMasahide/scenario-walkthrough-diagram ~/.claude/skills/scenario-walkthrough-diagram
```

To use it in one project only, put it under `.claude/skills/` in that project.

The skill follows the [Agent Skills](https://agentskills.io/specification) format, but it has not been tried with agents other than Claude Code.

## Use

Tell Claude Code what you want to see.

> Draw a state diagram of our order process. I want to see payment retries and cancelling at the retry limit.

> Show me whether the cache can stay stale when a price update overlaps with a page view.

Claude writes a model (the nodes, edges, and scenarios as data). The bundled script checks it and writes the HTML. To run it yourself:

```sh
node scripts/walkthrough.mjs build examples/price-cache.model.mjs --lang en
```

```
■ Read races with update: 126 orders, 12 inconsistent
  × Inconsistent. The DB has ¥120, but ¥100 stays in Redis (12 orders)
     e.g. A1 → A2 → A3 → B1 → B2 → B3 → A4 → A5 → B4
  Fixed if these two ranges never overlap: A3-A4 with B2 / A3-A4 with B3
```

## Try it in your browser

The [demo page](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en#editor) is also a live editor. The diagram and the check results follow your changes, and a button replays any order that was found. You can save the model and the finished HTML. A saved model also works with the script.

What you write is not sent to a server. The code runs in a sandboxed frame that cannot reach the demo page.

## Edit on your machine while talking to Claude

You can open a model file on your machine in the browser and edit it there.

```sh
node scripts/walkthrough.mjs edit order.model.mjs
```

![Asking Claude for a change from the chat (the conversation is a sample)](docs/local-editor.en.png)

The left side switches between a chat with Claude, the code, and the check results. On the right you can drag nodes and edges.
Every change goes to the same file, and the diagram and the check results follow right away. You can undo each of Claude's changes.
If the file does not exist, you start from a small template. Describe the diagram you want in the chat.

The chat uses Claude Code (the `claude` command) on your machine. If you made the diagram in Claude Code, ask it to "open this in the live editor", and the chat continues from that session. The longer that session is, the more each request uses.

- Claude can only write to the model file you opened. It cannot run commands.
- The code in a model runs only inside the browser sandbox here. `check` and `build`, on the other hand, run the model directly in Node.js. If you do not know where a model came from, look at it here or on the demo page first.
- The server can only be reached from this computer. Apart from what goes to Claude when you use the chat, your model is not sent anywhere.
- This has only been tested on Linux with Chromium. There is code for Windows, but it has not been tried yet.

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

![Edge kinds, roles, and nested groups that follow an existing diagram](docs/photo-share.en.png)

You can [try this one in your browser](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/photo-share.html?lang=en) ([model](examples/photo-share.model.mjs)).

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

## Examples

Switch the language at the top right.

- [order-status](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/order-status.html?lang=en) ([model](examples/order-status.model.mjs)): state diagram of an order
- [price-cache](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/price-cache.html?lang=en) ([model](examples/price-cache.model.mjs)): architecture and sequence diagrams, with a race and a wait
- [photo-share](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/photo-share.html?lang=en) ([model](examples/photo-share.model.mjs)): following an existing diagram, with roles, a via node, styles, nested groups, and a node that is down

![State diagram of an order](docs/state.en.png)

## Files

| Path | Contents |
|---|---|
| `SKILL.md` | Instructions for Claude |
| `AGENTS.md` | For agents: how to install the skill, and the rules for changing this repository |
| `.claude-plugin/` | Lets Claude Code install the skill as a plugin |
| `references/concept.en.md` | Why the diagrams work this way |
| `references/terms.en.md` | Terms |
| `references/model.d.ts` | Format of a model |
| `scripts/walkthrough.mjs` | Checks a model, writes the HTML, and starts the local live editor |
| `assets/` | Drawing code and template |
| `examples/` | Example models |
| `docs/` | Demo page and live editor (GitHub Pages) |
| `scripts/site.mjs` | Rebuilds `docs/`. Run it after changing `assets/` or `examples/` |

## What it can and cannot tell you

The search covers what you wrote in the model. Whether your code behaves like the model is something to confirm in the code and with tests.

## Where the idea came from, and related work

The idea of playing a diagram by scenario and step came from a post on social media. It is not our invention.
We have not been able to find the post again, but it was probably by someone trying out [architecture-diagram-skill](https://github.com/konraddzbik/architecture-diagram-skill).

- Tools that play a diagram: [architecture-diagram-skill](https://github.com/konraddzbik/architecture-diagram-skill), [archify](https://github.com/tt-a1i/archify), [prototype in mattpocock/skills](https://github.com/mattpocock/skills/blob/main/docs/engineering/prototype.md), [Flows in IcePanel](https://docs.icepanel.io/features/flows)
- Tools that search every order: model checkers such as [TLA+](https://lamport.azurewebsites.net/tla/tla.html), and [statechart](https://github.com/cursor/plugins/blob/main/harness/pstack/claude-code/skills/statechart/SKILL.md)
- Ideas: the [dynamic diagram](https://c4model.com/diagrams/dynamic) of the C4 model, and [Using Claude Code: The unreasonable effectiveness of HTML](https://claude.com/blog/using-claude-code-the-unreasonable-effectiveness-of-html) by Thariq Shihipar

What each one does, and what this skill adds, is in [references/concept.en.md](references/concept.en.md#where-the-idea-came-from-and-related-work).

## License

[MIT License](LICENSE)
