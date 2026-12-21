<p align="center">
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en"><picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/hero.webp">
    <img src="docs/hero.svg" width="960" alt="Scenario Walkthrough Diagram. The nine steps of a read (A) and an update (B) play on an architecture diagram with a browser, an API server, Redis, and a DB. After the update, the read writes the old ¥100 to Redis">
  </picture></a>
</p>

<h1 align="center">scenario-walkthrough-diagram</h1>

<p align="center">
  A skill for AI agents that turns a state, architecture, or sequence diagram into a single HTML page.<br>
  You pick a scenario, and the page highlights one step at a time.<br>
  Review a design with Quint and replay the order of events that breaks it.
</p>

<p align="center">
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en"><b>Try the live demo</b></a> |
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en#quint"><b>Replay a Quint counterexample</b></a> |
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en#editor"><b>Write one in your browser</b></a> |
  <a href="#quick-start"><b>Quick start</b></a> |
  <a href="#install"><b>Install</b></a> |
  <a href="#use"><b>Use</b></a>
</p>

<p align="center"><a href="README.md">日本語</a> | English</p>

---

Concurrent work is split into tasks that you advance separately. The skill also runs through every possible order, finds the ones that give a wrong result, and tells you which ranges to make exclusive. The picture above plays one of the broken orders it found in an example (`examples/price-cache.model.mjs`). The DB has ¥120, but ¥100 stays in Redis.

The generated page looks like this.

![Replaying a race between a read and an update on the architecture diagram](docs/system.en.png)

The thinking behind it is in [references/concept.en.md](references/concept.en.md). Words such as node, edge, and task are defined in [references/terms.en.md](references/terms.en.md).

## Quick start

**Try it without installing anything** · [Open the stock counterexample found by Quint](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en#quint)

Click **Show counterexample**. Both items have sold, yet the database still shows one in stock. Click **Before last step** to compare the values before and after the final write.
The demo replays a previously discovered order. To [look for counterexamples in your own scenario](#review-a-scenario-with-quint), run Quint locally.

The local setup below requires Node.js and Git. The commands work in a macOS or Linux terminal and in PowerShell on Windows.

**1. Get the skill**

```sh
git clone https://github.com/HasegawaMasahide/scenario-walkthrough-diagram "$HOME/.agents/skills/scenario-walkthrough-diagram"
```

For Claude Code, change `.agents` to `.claude`, here and in the next command.

**2. Open the live editor**

Run this in the folder where you want to keep the diagram.

```sh
node "$HOME/.agents/skills/scenario-walkthrough-diagram/scripts/walkthrough.mjs" edit order.model.mjs
```

`order.model.mjs` is the model of the diagram you are about to make. Name it as you like. If the file does not exist, you start from a small template, and the editor opens in your browser. Press Ctrl+C in the terminal to stop.

**3. Change the diagram and write the HTML**

Ask in the chat, for example "Make this a state diagram of our order process. I want to see payment retries and cancelling at the retry limit", or edit the code. Press Write HTML, and `order.html` appears next to the model.

**Ask your usual agent** · After step 1, you can reopen your agent and give it your requirements or code along with a request like this.

> Review this checkout with Quint. If a retry after a lost payment response could charge the customer twice, show me the order in a diagram.

## Install

We recommend the [latest LTS release of Node.js](https://nodejs.org/en/download) for building diagrams. No extra packages are required.
[CI](.github/workflows/test.yml) tests the three most recent LTS lines and the latest stable release on Linux, Windows and macOS.

The skill follows the [Agent Skills](https://agentskills.io/specification) format, so it works with Claude Code, Codex, Gemini CLI, GitHub Copilot, Cursor, OpenCode, and others.
You can hand the URL to your agent and let it do the rest. The steps it follows are in [AGENTS.md](AGENTS.md).

> Install https://github.com/HasegawaMasahide/scenario-walkthrough-diagram as a skill

To install it yourself, pick the part for your agent.

**Codex, Gemini CLI, GitHub Copilot, Cursor, and OpenCode**

They all read skills from `~/.agents/skills/`, so one copy serves them all.

```sh
git clone https://github.com/HasegawaMasahide/scenario-walkthrough-diagram "$HOME/.agents/skills/scenario-walkthrough-diagram"
```

**Claude Code**

Run this inside Claude Code (2.1.275 or later).

```
/plugin install scenario-walkthrough-diagram --marketplace HasegawaMasahide/scenario-walkthrough-diagram
```

A `git clone` into `~/.claude/skills/scenario-walkthrough-diagram` works too, without the plugin.

To use it in one project only, put it under `.agents/skills/` in that project (`.claude/skills/` for Claude Code).
For Cursor, this follows its documentation and has not been tried. The others were seen to find the skill.

## Use

Tell your agent what you want to see.

> Draw a state diagram of our order process. I want to see payment retries and cancelling at the retry limit.

> Show me whether the cache can stay stale when a price update overlaps with a page view.

The agent writes a model (the nodes, edges, and scenarios as data). The bundled script checks it and writes the HTML. To run it yourself, use the folder of the skill:

```sh
node scripts/walkthrough.mjs build examples/price-cache.model.mjs --lang en
```

```
■ Read races with update: 126 orders, 12 inconsistent
  × Inconsistent. The DB has ¥120, but ¥100 stays in Redis (12 orders)
     e.g. A1 → A2 → A3 → B1 → B2 → B3 → A4 → A5 → B4
  Fixed if these two ranges never overlap: A3-A4 with B2 / A3-A4 with B3
```

## Review a scenario with Quint

Your agent [derives the properties](references/invariant-design.en.md) from the requirements or code and [writes a Quint specification and a diagram model](references/formal-modeling.en.md).
When the search finds a counterexample or a target edge case, the review tool checks the order and intermediate values in JS. It can open the diagram one step before the event.

To search for the stock counterexample from the demo, use the latest Node.js LTS release on Linux or WSL and run the following from the skill root. The first run downloads Quint.

```sh
npx --yes --package=@informalsystems/quint@0.35.0 -- node scripts/review.mjs examples/stock.en.model.mjs templates/quint/stock.qnt --samples 100 --seed 1 --html stock-race.html
```

Open `stock-race.html` to replay the result. Replace `--html stock-race.html` with `--observe bothRead --html both-read.html` to find the moment when both shops have read the stock and neither has written yet.

The search runs a limited number of trials. Finding no counterexample does not establish safety.
See [replay and exhaustive checks with TLC](references/counterexample.en.md) for existing scenarios and how to compare a fix.

## Try it in your browser

The [demo page](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en#editor) is also a live editor. The diagram and the check results follow your changes, and a button replays any order that was found. You can save the model and the finished HTML. A saved model also works with the script.

What you write is not sent to a server. The code runs in a sandboxed frame that cannot reach the demo page.

## Edit on your machine while talking to your agent

You can open a model file on your machine in the browser and edit it there.

```sh
node "$HOME/.agents/skills/scenario-walkthrough-diagram/scripts/walkthrough.mjs" edit order.model.mjs
```

If you put the skill somewhere else, change the path. A plugin is kept in a place that is hard to find, so it is easier to ask your agent to "open this in the live editor".

In general, the agent in the chat can read the folder you run the command in, the folder of the model, and the folder of this skill. To make a diagram from a spec or code, run the command in the folder that holds them.

![Asking the agent for a change from the chat (the conversation is a sample)](docs/local-editor.en.png)

The left side switches between a chat with your agent, the code, and the check results. On the right you can drag nodes and edges.
Every change goes to the same file, and the diagram and the check results follow right away. You can undo each of the agent's changes.
The editor asks for confirmation if this would discard later edits. If another edit arrives before you confirm, the editor asks again.
If the file does not exist, you start from a small template. Describe the diagram you want in the chat.

The chat uses an agent installed on your machine. Sign in to it in a terminal first.
If you have more than one, choose with `--agent` at the end, for example `--agent gemini`. The names are `claude`, `codex`, `gemini`, `copilot`, `cursor`, and `opencode`. Any other agent that speaks the [Agent Client Protocol](https://agentclientprotocol.com/) works too if you give the command that starts it.
What each one needs, the versions that were checked, and how their permissions differ are in [references/guide.en.md](references/guide.en.md#agents-for-the-chat).

- The agent can only write to the model file you opened. Writing to other files and running commands that change files are refused. Actions that an agent takes without asking cannot be stopped ([details](references/guide.en.md#agents-for-the-chat)).
- The code in a model runs only inside the browser sandbox here. `check`, `build` and `scripts/review.mjs` run the model directly in Node.js. If you do not know where a model came from, look at it here or on the demo page first.
- The server can only be reached from this computer. Apart from what goes to the agent when you use the chat, your model is not sent anywhere.
- The page has only been checked on Linux with Chromium. Automated tests cover the server on Windows and macOS as well.

## What the diagrams can do

- [Adjust the layout](references/guide.en.md#adjust-the-layout): drag nodes and edges
- [Show steps together](references/guide.en.md#show-steps-together): put every step of a scenario, or the ones you select, in one picture
- [Roles](references/guide.en.md#roles-inside-the-nodes): write the number of servers, the middleware, and the jobs inside a node
- [Match an existing diagram](references/guide.en.md#match-the-colors-and-groups-of-an-existing-diagram): use its colors, dashes, legend, and nested groups
- [Chapters](references/guide.en.md#one-diagram-several-chapters): show one diagram with a different scenario in each chapter
- [Japanese and English](references/guide.en.md#languages): write both in one model and switch on the page

![Edge kinds, roles, and nested groups that match an existing diagram](docs/photo-share.en.png)

## Examples

Switch the language at the top right.

- [order-status](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/order-status.html?lang=en) ([model](examples/order-status.model.mjs)): state diagram of an order
- [price-cache](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/price-cache.html?lang=en) ([model](examples/price-cache.model.mjs)): architecture and sequence diagrams, with a race and a wait
- [photo-share](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/photo-share.html?lang=en) ([model](examples/photo-share.model.mjs)): following an existing diagram, with roles, a via node, styles, nested groups, and a node that is down

![State diagram of an order](docs/state.en.png)

## Files

| Path | Contents |
|---|---|
| `SKILL.md` | Instructions for the agent |
| `AGENTS.md` | For agents: how to install the skill, and the rules for changing this repository |
| `.claude-plugin/` | Lets Claude Code install the skill as a plugin |
| `references/concept.en.md` | Why the diagrams work this way |
| `references/terms.en.md` | Terms |
| `references/guide.en.md` | Guide to the features in detail |
| `references/model.d.ts` | Format of a model |
| `scripts/walkthrough.mjs` | Checks a model, writes the HTML, and starts the local live editor |
| `assets/` | Drawing code and template |
| `examples/` | Example models |
| `docs/` | Demo page and live editor (GitHub Pages) |
| `scripts/site.mjs` | Rebuilds `docs/`. Run it after changing `assets/` or `examples/` |
| `tests/` | Tests. Run `node --test "tests/*.test.mjs"` |

## What it can and cannot tell you

The search covers what you wrote in the model. Whether your code behaves like the model is something to confirm in the code and with tests.

The [skill verification suite](formal/README.en.md) covers scheduling, model validation, saves and undo, agent sessions and permissions, and agreement between the instructions and CLI.
[Checks on the stock and price cache examples](formal/examples/README.en.md) run separately. These development checks receive no user models.

## Where the idea came from, and related work

The idea of playing a diagram by scenario and step came from a post on social media. It is not our invention.
We have not been able to find the post again, but it was probably by someone trying out [architecture-diagram-skill](https://github.com/konraddzbik/architecture-diagram-skill).

- Tools that play a diagram: [architecture-diagram-skill](https://github.com/konraddzbik/architecture-diagram-skill), [archify](https://github.com/tt-a1i/archify), [prototype in mattpocock/skills](https://github.com/mattpocock/skills/blob/main/docs/engineering/prototype.md), [Flows in IcePanel](https://docs.icepanel.io/features/flows)
- Tools that search every order: model checkers such as [TLA+](https://lamport.azurewebsites.net/tla/tla.html), and [statechart](https://github.com/cursor/plugins/blob/main/harness/pstack/claude-code/skills/statechart/SKILL.md)
- Ideas: the [dynamic diagram](https://c4model.com/diagrams/dynamic) of the C4 model, and [Using Claude Code: The unreasonable effectiveness of HTML](https://claude.com/blog/using-claude-code-the-unreasonable-effectiveness-of-html) by Thariq Shihipar

What each one does, and what this skill adds, is in [references/concept.en.md](references/concept.en.md#where-the-idea-came-from-and-related-work).

## License

[MIT License](LICENSE)
