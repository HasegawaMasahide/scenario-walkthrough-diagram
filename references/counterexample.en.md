# Finding and replaying counterexamples and observations

[日本語](counterexample.md) | English

Use this optional workflow for design reviews and edge cases. [Choose the properties](invariant-design.en.md) and [model the same scenario in Quint and JS](formal-modeling.en.md).
Run locally. Node.js executes the diagram's `.model.mjs` file, so review its source and provenance first. Run the commands in your regular workspace, outside the live editor chat.

## 1. Find the first counterexample

Use the latest Node.js LTS release and Quint 0.35.0 on Linux or WSL. Run these commands from the skill root, or supply paths to the scripts, models and output.
If `quint` is already on PATH, start the command at `node scripts/review.mjs`. The first `npx` run fetches the tool. If unavailable, run the regular `check` and report that Quint was not run.

```sh
npx --yes --package=@informalsystems/quint@0.35.0 -- node scripts/review.mjs examples/stock.en.model.mjs templates/quint/stock.qnt --samples 100 --seed 1 --html stock-race.html
```

Here `B1 A1 B2 A2` leaves one item in stock after two sales. The page opens at `B1 A1 B2`. Use “Show counterexample” to see the last write, then “Before last step” to compare.
Omit `--html` on the first pass to compare just the witness in JS without enumerating all orders.

## 2. Target an edge case

Find a state where both shops have read the stock and neither has written.

```sh
npx --yes --package=@informalsystems/quint@0.35.0 -- node scripts/review.mjs examples/stock.en.model.mjs templates/quint/stock.qnt --observe bothRead --seed 1 --html both-read.html
```

| Option | Meaning |
|---|---|
| `--scenario id` | Required for a model with multiple scenarios. Scenarios without IDs use their one-based positions |
| `--invariant safe` | Name of the invariant to try to violate. Defaults to `safe` |
| `--observe bothRead` | Name of a predicate to reach. This run skips invariant checking |
| `--init init` | Initial action, default `init`. The transition action is `step` |
| `--steps 4` | Maximum transitions per run. Defaults to the total steps in the selected scenario |
| `--samples 1000`, `--seed 1` | Maximum trials and random seed, shown with their defaults |
| `--html path.html` | Create a new file for a matched trace. This also runs the normal whole-model check. Existing files are preserved |
| `--lang ja`, `--lang en` | Language for comparison messages. HTML follows the model's language settings |

## 3. Interpret and compare the result

Standard output is JSON. Exit code 0 means the review command succeeded. Always read `status`.

| status | Interpretation |
|---|---|
| `violation` | JS `result.bad` reproduced a Quint violation. Explain the triggering conditions, first failing step and impact |
| `observed` | The target was reached. Reaching it alone does not imply a violation |
| `passed` | A Quint test trace was replayed. Inspect the assertion in the test |
| `deadlock` | Work remains but no JS task can proceed. Report the Quint outcome in `traceStatus` and the waiting JS steps and their dependencies in `blocked`. The normal check rejects deadlocks, so no HTML is written |
| `not-found` | The bounded search found no witness. There is no replay or HTML. This does not establish safety or unreachability |

Replay checks step numbers, dependencies, exclusions and `snapshot` at initialization and after every step. A mismatch with JS fails the command. Check both models against the original requirements before retrying.
To replay existing ITF without Quint, supply a `.json` file in place of `.qnt`. Use a `violation` or `observed` trace from `quint run`, or a `passed` trace from `quint test`. ITF is read as data. Only the projected values are compared.
The source stays unchanged. To keep the order in the regular diagram, set `startAt` from the output, append `presets` to the existing list and run `build` again. The HTML contains the entire JS source, including unselected scenarios. Review it before sharing.

## 4. Check a candidate fix and report

1. Save the counterexample. Apply a proposed wait or exclusion to a separate model. The regular JS `check` can suggest shortest intervals. In the stock example, uncomment `exclusive` in a JS copy and use `--init lockedInit` in Quint.
2. Repeat the search under the same properties. Check in JS that both A-first and B-first orders can finish. For an exhaustive check of the finite model, use TLC. The following command uses Java 21 and downloads Apalache on first use. Run in a scratch directory if you want to keep generated files separate.

```sh
npx --yes --package=@informalsystems/quint@0.35.0 -- quint verify templates/quint/stock.qnt --backend=tlc --invariant=safe --init=lockedInit --apalache-version=0.62.4
```

3. If TLC finds a new counterexample, translate the `last` values in the output into a Quint `run` test. Assert the violation at the end as in `raceTest`. Export its ITF with `quint test <spec.qnt> --backend=typescript --out-itf='{test}.json'` and compare with JS. The TLC log itself is not ITF.
4. Report the question and evidence, assumptions, properties, model and tool versions, search method, bounds, seed, reproducing order, candidate fix, retest results and remaining uncertainties. Deliver the diagram, JS and Quint specification together.
