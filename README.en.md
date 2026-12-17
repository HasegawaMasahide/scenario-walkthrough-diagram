# scenario-walkthrough-diagram

[日本語](README.md) | English

A skill for Claude Code that turns a state, architecture, or sequence diagram into a single HTML page. You pick a scenario, and the page highlights one step at a time.

Concurrent work is split into flows that you advance separately. The skill also runs through every possible order, finds the ones that give a wrong result, and tells you which ranges to make exclusive.

![Replaying a race between a read and an update on the architecture diagram](docs/system.en.png)

The thinking behind it is in [references/concept.en.md](references/concept.en.md).

## Install

You need Node.js (tested on v22). There are no other dependencies.

```sh
git clone https://github.com/HasegawaMasahide/scenario-walkthrough-diagram ~/.claude/skills/scenario-walkthrough-diagram
```

To use it in one project only, put it under `.claude/skills/` in that project.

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

## Languages

Diagrams can be in Japanese, English, or both. With `langs: ['ja', 'en']` in the model, the page shows a language switch. It opens in the language of the browser, and `?lang=en` at the end of the URL sets it explicitly. Use `--lang ja` or `--lang en` for the output of the checker.

`SKILL.md` is written in Japanese with a short English section. Claude follows it and answers in your language.

## Examples

Download the HTML files in `examples/` and open them in a browser. Switch the language at the top right.

- [order-status](examples/order-status.html): state diagram of an order
- [price-cache](examples/price-cache.html): architecture and sequence diagrams, with a race and a wait

![State diagram of an order](docs/state.en.png)

## Files

| Path | Contents |
|---|---|
| `SKILL.md` | Instructions for Claude |
| `references/concept.en.md` | Why the diagrams work this way |
| `references/model.d.ts` | Format of a model |
| `scripts/walkthrough.mjs` | Checks a model and writes the HTML |
| `assets/` | Drawing code and template |
| `examples/` | Models and the HTML built from them |

## What it can and cannot tell you

The search covers what you wrote in the model. Whether your code behaves like the model is something to confirm in the code and with tests.

## License

[MIT License](LICENSE)
