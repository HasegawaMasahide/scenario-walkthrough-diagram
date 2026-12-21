# Deriving properties and edge cases from a specification

[日本語](invariant-design.md) | English

Use this guide for a design review with Quint. Start by asking which values would show a violation and at what point in the scenario.

## 1. Separate evidence from assumptions

In the [stock example](../examples/stock.en.model.mjs), does the recorded stock match the actual count after both shops sell one item each?

| Category | What to record | Example |
|---|---|---|
| Observed fact | Cite the specification section, user's statement or source file and line | `init` sets stock to 2 and sales to 0. Each shop subtracts one from the value it read and writes the result |
| Derived property | Explain the business rule and its basis | Each sale removes one item, so `stock + sold == 2` at completion |
| Modeling assumption | Identify unconfirmed behavior or search bounds and their effect on the conclusion | Assume a shop can interrupt the other between reading and writing. Confirm the actual transaction boundaries |

If the specification and code disagree, keep both sources. Copying the implementation's update formula into the property can repeat the same mistake.

## 2. Decide when each property must hold

| Property | How to check it | Example |
|---|---|---|
| Safety | Check the invariant initially and after every step | Payment can succeed at most once per order |
| Final condition | Check after all tasks finish and compare with `result(s, true)` in the [model](model.d.ts) | Stock plus sales equals the initial stock |
| Ability to progress | Look for a state with unfinished tasks and no enabled step | Each shop waits for the other to write |
| Liveness | Ask whether every accepted order eventually completes or gets canceled | Record any fairness assumptions, such as the worker eventually getting scheduled |

If the specification permits a temporary inconsistency, state when it must clear. A finite set of runs without a stall cannot establish liveness.

## 3. Focus the search for counterexamples

- Try values on both sides of a decision boundary, such as zero, one and two items. Zero stock also needs a way to decline a sale. Label any unspecified behavior as a hypothesis.
- Separate reads and writes into steps. Compare an interruption between them with serial execution.
- Distinguish failure before an update, a lost reply after it, and a duplicate request. Start with zero and one retry. Record what happens at the retry limit and why you chose it.
- Save an order reaching the triggering state for each property. A claim about the result at completion can hold even if no order ever finishes.

## 4. Evaluate fixes against the counterexample

In the stock example, `A1 → B1 → A2 → B2` lets both shops read 2 and write 1. After B2, one item remains on record and two have sold, for a total of 3.

1. Preserve the original constraints and counterexample. Consider `after` for required precedence and `exclusive` for ranges that must not overlap.
2. In a separate variant, make A1–A2 and B1–B2 mutually exclusive. Apply the same constraint in Quint and JS. Repeat the checks with all other conditions and search bounds unchanged.
3. Check for other inconsistencies and deadlocks, and confirm that required orders remain possible. Here both A first and B first should still finish.
4. Report constraints absent from the original specification as proposals. Keep the property and the input that exposed the problem intact.
