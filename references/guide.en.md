# Guide

[日本語](guide.md) | English

The parts of a model you are likely to need. The full format is in [model.d.ts](model.d.ts).

## Adjust the layout

In the HTML you write out, press Adjust layout at the bottom right of the diagram to drag nodes and edges. In the live editor you can drag them at any time ([Edit on the diagram](#edit-on-the-diagram)). Rough placement is enough. A node lines up with the center of another node or with a grid of 10. Edges follow the nodes, and take another route when they would no longer reach.

| Action | Effect |
|---|---|
| Drag a node | Moves the node |
| Drag an edge | Moves that segment sideways |
| Double-click an edge | Changes its route |
| Tab, then the arrow keys and Enter | The same from the keyboard |

Closing the page discards the changes. To keep them, do one of these.

- Press Copy changes, then give the text to your agent or copy the values into the model
- Press Save HTML to get a page with the new layout

On the demo page, moving things also updates the code of the model.

## Edit on the diagram

In the live editor, and on the demo page while Edit the model is open, you can change the diagram directly without switching modes. The code of the model follows right away.

| Action | Effect |
|---|---|
| Drag a node or an edge | Moves it, as described in Adjust the layout |
| Double-click a text | Edits it in place. Enter keeps the change, Esc discards it |
| Select a node and press Enter | Starts editing its label from the keyboard |
| Undo edit | Takes back moves and text changes, newest first |

You can edit the title and the lead, the labels of nodes and groups, the names of scenarios, tasks, and steps, and the text beside an edge. A frame appears when the pointer is over them. In a model with both Japanese and English, only the language on screen changes.
A text written as a function, such as `text: s => ...`, or through a variable cannot be edited in place. Double-click it to open that line of the code.

- Nothing but the changed value is touched. Comments and formatting stay as they are.
- You cannot edit on the diagram while the code has errors or while the agent is working.
- On a touch screen, press Adjust layout before dragging, so that you can still scroll over the nodes.

## Show steps together

The switch above the diagram changes how much you see. It works in architecture, state, and sequence diagrams.

| Show | You see | Good for |
|---|---|---|
| Step by step | The current step | Following what happens in order |
| All | Every step of the scenario | Seeing the whole process, printing, or taking a screenshot |
| Selected | The steps you pick in the list | Explaining how separate steps relate in one picture |

With All and Selected, each edge carries a number such as `A3`. Where the text would overlap a node, only the number is shown, and the list below has the text. Values inside nodes become the change made by the steps shown, such as `¥100 → ¥120`. Values and texts depend on the order of execution, so the order you advanced in Step by step is used, and the remaining steps are added from the first task.

A diagram opens with All. To open a scenario another way, set `display` on it or use the URL.

```js
display: 'step', // Step by step. For replaying from startAt, or when there are many steps
display: ['A3-A4', 'B2'], // Selected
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

## Agents for the chat

`--agent` picks the agent that `edit` calls from the chat. Without it, the first one found in the order of this table is used.
Sign in to the agent in a terminal first.

| `--agent` | Agent | Command it uses | Version checked |
|---|---|---|---|
| `claude` | Claude Code | `claude` | 2.1.351 |
| `codex` | Codex | `codex-acp`, from `npm install -g @agentclientprotocol/codex-acp` | 2.16.1 (Codex 0.178.0) |
| `gemini` | Gemini CLI | `gemini` | 0.74.0 |
| `copilot` | GitHub Copilot CLI | `copilot` | 1.0.128 |
| `cursor` | Cursor CLI | `cursor-agent` or `agent` | Not tried. Follows its documentation |
| `opencode` | OpenCode | `opencode` | 1.19.6 |

These were checked on Linux on December 17 and 18, 2026. The real commands were connected to a server that returns fixed answers in place of an AI, to see edits, refusals, error fixes, and a continued conversation. Conversations with a real AI have not been tried yet.

Any other agent that speaks the [Agent Client Protocol](https://agentclientprotocol.com/) (ACP) works if you give the command that starts it, for example `--agent "goose acp"`.
If the command is not on your PATH, give its location with `--command`, for example `--agent gemini --command /opt/gemini/bin/gemini`.

**Limits on writing**: the only file an agent may change is the model you opened. When an agent asks for permission, the server answers by this rule.
Some agents act without asking, so `claude`, `codex`, `gemini`, `copilot`, and `opencode` are started with settings that make them ask or refuse. `cursor` and agents you start with your own command are not.
Actions that an agent takes without asking cannot be stopped. That can include anything you once allowed with "don't ask again".

**Reading**: an agent can read the folder you started in, the folder of the model, and the folder of this skill. Two of them can read more.

- `codex`: it reads by running commands in a sandbox that cannot write, so it can read other files on this computer too
- `copilot`: it can also read the temporary folder of the system

**Check results**: Claude Code gets the results after every edit. Other agents are asked to fix any errors left when they finish, up to twice, automatically. This uses more of your allowance.

**AI model**: with `claude`, you can choose the AI model below the input box. You can change it in the middle of a conversation, and the conversation continues. Default uses the model in your Claude Code settings, or the model of the session it continues. The name of the model that answered appears under each reply. To set the first choice, start with `--model haiku` or another of `fable`, `opus`, `sonnet`, and `haiku`. Other agents have no choice here. Change the model in their own settings.

### To the editor and back

While you plan or build something in Claude Code, ask it to "open this in the live editor", and the chat continues from that session. The line below the input box tells you whether it continues the original session or is a new conversation. If the session could not be continued, the reply says so.
The chat branches off from the original session, which does not change. The longer that session is, the more each request uses. With other agents, the chat starts fresh.

When the diagram is settled, press Finish at the top right. Unsaved changes are saved, and the server stops.
Each exchange in the chat is written to the output of the command that started the editor, and all changes to the model since it was opened are written when it finishes. The agent of the original session can read this and go on. The output is there with every agent, and also when you start the editor yourself in a terminal.

## Languages

Diagrams can be in Japanese, English, or both. With `langs: ['ja', 'en']` in the model and every text translated, the page shows a language switch. If even one translation is missing, there is no switch, and the diagram is shown in the first language of `langs`. The checker warns about each missing text. A word that is the same in both languages, such as `Redis`, can stay a plain string.

The page opens in the language of the browser, and `?lang=en` at the end of the URL sets it explicitly. Use `--lang ja` or `--lang en` for the output of the checker and for the words of the live editor.

`SKILL.md` is written in Japanese with a short English section. The agent follows it and answers in your language.
