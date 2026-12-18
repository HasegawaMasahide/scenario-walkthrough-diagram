# Checking the scheduler with Quint

[日本語](README.md) · [Project overview](../README.en.md)

[verify.mjs](verify.mjs) compares the legal orders in the [Quint](https://quint-lang.org/) specifications with [core.mjs](../assets/core.mjs), which powers both the player and the checker.
For each prefix it compares the enabled tasks, the state after replay and the way the player completes the order. It then checks counts of successful runs, inconsistent results and deadlocks, plus the example order for each outcome.

## Running the checks

Use Node.js 24 and Java 21 on Linux (WSL on Windows). From the repository root, run

```sh
npx --yes --package=@informalsystems/quint@0.35.0 -- node formal/verify.mjs
```

The first run downloads Quint and Apalache 0.62.4, which includes TLC. Building diagrams and running the regular tests require only Node.js.

A mismatch produces a nonzero exit code. For example, `blockers BA` means the specification and the implementation disagree on whether A1 can run after B1.
In the stock case each `after` pair lists the prerequisite first and the waiting step second. The `exclusive` list gives the start and end of A's interval followed by those of B's. TLC prints a trace to a state that violates an invariant.

## Waiting and exclusion in the stock example

In the [stock example](../examples/stock.model.mjs), if both shops read before either writes, the database shows one item left after both items have sold.
[scheduling.qnt](scheduling.qnt) starts with all 19 prefixes, including the empty order, in which each shop reads before writing. It filters them by the relative positions of steps.

- All subsets of eight possible cross-task dependencies combine with zero or one pair of mutually exclusive intervals, giving 256 × 10 = 2,560 cases.
- Across the cases there are 6,208 prefixes. Of 768 complete orders, 448 lose an update. Another 2,176 runs end in deadlock.
- For example, make A2 wait for B1 and exclude A1–A2 from B1–B2. Starting with A1 causes deadlock, while B1 → B2 → A1 → A2 finishes.

## Price cache invariant

[priceCache.qnt](priceCache.qnt) models the `race` scenario in the [price cache example](../examples/price-cache.model.mjs).
TLC explores 607 reachable states. It checks that a step is enabled until completion, that a stale final price occurs exactly when **A3 → B2 → B3 → A4** occur in that relative order, and that either proposed exclusion prevents a stale final price. Other steps can occur in between.

[priceTraces.qnt](priceTraces.qnt) uses the same transition rules to produce 1,217 prefixes, keeping separate orders that reach the same state.
The checks also compare the exclusions suggested by the implementation.

| Step excluded from A3–A4 | Complete orders | Stale final prices |
|---|---:|---:|
| None | 126 | 12 |
| B2 (update the database) | 102 | 0 |
| B3 (clear the cache) | 96 | 0 |

## Large counts and scope

For three independent tasks of 14 steps each, the check compares the total from `explore` with Quint's integer calculation of `42! / (14!)³ = 2,120,572,665,910,728,000`.
Each of `total`, `bad` and each outcome's `count` becomes a `bigint` only when it exceeds `Number.MAX_SAFE_INTEGER`. Convert any `bigint` to a decimal string before serializing to JSON.

The checks cover these finite models and assume atomic steps. Arbitrary JavaScript models and real systems require separate verification.
