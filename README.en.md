<p align="center">
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en"><picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/hero.webp">
    <img src="docs/hero.svg" width="960" alt="Scenario Walkthrough Diagram. The nine steps of a read (A) and an update (B) play on an architecture diagram with a browser, an API server, Redis, and a DB. After the update, the read writes the old ¥100 to Redis">
  </picture></a>
</p>

<h1 align="center">scenario-walkthrough-diagram</h1>

<p align="center">
  A skill for AI agents that turns a state, architecture, or sequence diagram into a single HTML page.<br>
  You pick a scenario, and the page highlights one step at a time.
</p>

<p align="center">
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en"><b>Try the live demo</b></a> |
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

An architecture diagram comes with a sequence diagram. You write the scenario once, and the Architecture and Sequence toggle on the page switches between them. The step you are at stays the same.
These two show the same scenario at the same step, cropped to the part that matters.

<p align="center">
  <img src="docs/same-graph.en.png" width="395" align="top" alt="Architecture diagram. The edges of A and B both point to Redis. Redis has ¥100 and the DB has ¥120">
  <img src="docs/same-sequence.en.png" width="395" align="top" alt="Sequence diagram. Between A receiving ¥100 and caching it, B writes ¥120 and clears the cache">
</p>

- The **architecture diagram** shows where it happens. A and B both write to Redis.
- The **sequence diagram** shows in what order it happens, and what overlaps. B's update falls between A reading ¥100 and caching it (the shaded band).

A state diagram is normally shown on its own.

The thinking behind it is in [references/concept.en.md](references/concept.en.md). Words such as node, edge, and task are defined in [references/terms.en.md](references/terms.en.md).

## Quick start

You need Node.js and Git. The commands are the same in a macOS or Linux terminal and in PowerShell on Windows.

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

`order.model.mjs` is the model of the diagram you are about to make. Name it as you like. If the file does not exist, you start from a small template, and the editor opens in your browser. Press Finish on the page to stop (Ctrl+C in the terminal works too).

**3. Change the diagram and write the HTML**

Ask in the chat, for example "Make this a state diagram of our order process. I want to see payment retries and cancelling at the retry limit", or edit the code. Press Write HTML, and `order.html` appears next to the model.

You can also start from a conversation with your agent, without these commands. Get the skill, reopen the agent, and ask it to "draw a state diagram of our order process". Then ask it to "open this in the live editor" to change the result on the same page.

## Install

You need Node.js (tested on v22). There are no other dependencies.

The skill follows the [Agent Skills](https://agentskills.io/specification) format, so it works with Claude Code, Codex, Gemini CLI, GitHub Copilot, Cursor, OpenCode, and others.
You can hand the URL to your agent and let it do the rest. The steps it follows are in [AGENTS.md](AGENTS.md).

> Install https://github.com/HasegawaMasahide/scenario-walkthrough-diagram as a skill

To install it yourself, follow step 1 of the [quick start](#quick-start). One copy in `~/.agents/skills/` serves Codex, Gemini CLI, GitHub Copilot, Cursor, and OpenCode.
For Claude Code, there is also a plugin. Run this inside Claude Code (2.1.275 or later).

```
/plugin install scenario-walkthrough-diagram --marketplace HasegawaMasahide/scenario-walkthrough-diagram
```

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

## Try it in your browser

The [demo page](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=en#editor) is also a live editor. The diagram and the check results follow your changes, and a button replays any order that was found. You can save the model and the finished HTML. A saved model also works with the script.

What you write is not sent to a server. The code runs in a sandboxed frame that cannot reach the demo page.

## Edit on your machine while talking to your agent

The command in step 2 of the [quick start](#quick-start) opens a model file on your machine in the browser. You can also ask your agent to "open this in the live editor", which is easier if you installed the plugin.

![Asking the agent for a change from the chat (the conversation is a sample)](docs/local-editor.en.png)

The left side switches between a chat with your agent, the code, and the check results. On the right you can drag nodes and edges and double-click a text to edit it.
Every change goes to the same file, and the diagram and the check results follow right away. You can undo each of the agent's changes.

The chat uses an agent installed on your machine. Sign in to it in a terminal first.
If you have more than one, choose with `--agent` at the end, for example `--agent gemini`. The names are `claude`, `codex`, `gemini`, `copilot`, `cursor`, and `opencode`. Any other agent that speaks the [Agent Client Protocol](https://agentclientprotocol.com/) works too if you give the command that starts it.
With Claude Code, you can also choose the AI model. If you open the editor in the middle of a session, the chat continues from it, and Finish takes what you decided back to the original session.
What each one needs, the versions that were checked, and how their permissions differ are in [references/guide.en.md](references/guide.en.md#agents-for-the-chat).

- In general, the agent in the chat can read the folder you run the command in, the folder of the model, and the folder of this skill. To make a diagram from a spec or code, run the command in the folder that holds them.
- The agent can only write to the model file you opened. Writing to other files and running commands that change files are refused. Actions that an agent takes without asking cannot be stopped ([details](references/guide.en.md#agents-for-the-chat)).
- The code in a model runs only inside the browser sandbox here. `check` and `build`, on the other hand, run the model directly in Node.js. If you do not know where a model came from, look at it here or on the demo page first.
- The server can only be reached from this computer. Apart from what goes to the agent when you use the chat, your model is not sent anywhere.
- Automated tests cover the page and the server in Chrome on Linux, Windows, and macOS. Firefox and Safari have not been tried.

## What the diagrams can do

- [Switch between architecture and sequence](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/price-cache.html?lang=en): see one scenario both ways, and stay at the same step
- [Adjust the layout](references/guide.en.md#adjust-the-layout): drag nodes and edges
- [Edit on the diagram](references/guide.en.md#edit-on-the-diagram): change a text in place in the live editor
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
| `AGENTS.md` | For agents: how to install the skill, the rules for changing this repository, and what each file does |
| `references/` | The thinking behind the diagrams, terms, a detailed guide, and the format of a model |
| `scripts/walkthrough.mjs` | Checks a model, writes the HTML, and starts the local live editor |
| `examples/` | Example models |
| `docs/` | Demo page (GitHub Pages), built from `assets/` and `examples/` |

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
