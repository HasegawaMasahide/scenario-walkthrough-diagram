# Modeling a scenario in Quint and the diagram

[日本語](formal-modeling.md) | English

For an optional design review with Quint, choose one question and describe the same scenario in a `.qnt` file for verification and a `.model.mjs` file for the diagram.
If a JS model already exists, read the initial state, tasks, updates and constraints of the scenario before writing Quint. There is no automatic translation of arbitrary JS.

## 1. Define the scope

1. Identify the starting conditions, concurrent tasks and completion criteria in the request, specification or code. Follow the [property design guide](invariant-design.en.md) to record evidence and unconfirmed assumptions separately.
2. Treat each step as atomic. If the transaction boundary is unknown, model an interruptible read and write and an atomic read and write as separate hypotheses.
3. Bound the values, requests and retries, and record which behaviors you omitted. Split outcomes that depend on a clock or randomness into separate scenarios so that each order can be replayed consistently.

## 2. Map tasks and values

Read the [stock diagram](../examples/stock.en.model.mjs) alongside the [Quint template](../templates/quint/stock.qnt).
Copy the template into the project and match its `module` name to the filename without the extension. See [model.d.ts](model.d.ts) for the diagram format.

| Diagram model | Quint representation |
|---|---|
| `init()` | In `init`, set stock to 2, sales to 0 and both completed step counts to 0 |
| `A1` and `B1` | Each shop reads the stock and keeps its own copy in `local.readA` or `local.readB` |
| `A2` and `B2` | Write one less than the value the shop read and increment the number sold |
| `after` | Require all prerequisites to have finished. For `after: 'B1'`, add `local.b >= 1` to the guard of the waiting step |
| `exclusive` | Block steps in the protected interval while the other task is inside its interval. Apply the rule in both directions |

Advance one step of one task per transition. Use `any` in `step` to allow every enabled task to run.

## 3. Record what the diagram needs for replay

Include the following two state variables in Quint. You can keep additional variables for the search.

- Initialize `last` to `""`. After each step, set it to the task `id` followed by its one-based step number, such as `"A1"`. Keep the numbers consecutive within each task. Use unique IDs without whitespace, `→`, commas or trailing digits.
- Use a nonempty, flat record for `snapshot`. Select fields from the JS state and keep the same keys throughout. Their values must match the state returned by `init` and the updates made by each `do`. Use booleans, strings or JS safe integers.

The stock example includes `stock` and `sold` in `snapshot`. A1 and B1 only read, so update `last` even though these values stay the same.
For `A1 → B1 → A2 → B2`, the stock and sales pairs, including the initial state, are `(2,0) → (2,0) → (2,0) → (1,1) → (1,2)`.

## 4. Check the invariant and the proposed fix

Include `done or canA or canB` in the invariant to catch deadlocks before completion. Extend this condition when adding tasks.
Use `done implies snapshot.stock + snapshot.sold == 2` for the final condition. When the sum reaches 3 after B2, the JS function `result(s, true)` also returns `bad: true`.
For an intermediate violation, have `result(s, false)` return `bad: true` under the same condition at that step. To see whether both shops can read before either writes, use `bothRead` as a reachability target.

Follow the [counterexample and replay guide](counterexample.en.md) for the original scenario and test each proposed fix in a separate variant.
For stock, enable `exclusive: [['A1-A2', 'B1-B2']]` in a copy of the JS model and use `lockedInit` in Quint. Keep the same property and verify that both A first and B first can finish.
Agreement on replay covers the selected fields and the orders examined. Check the assumed interruption points and lock boundaries against the real system's code or tests.
