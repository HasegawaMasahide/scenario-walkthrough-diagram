# Checking the bundled examples

[日本語](README.md) · [Skill verification](../README.en.md)

This suite checks properties of two bundled examples. Use the [same environment as the skill checks](../README.en.md) and run this command from the repository root.

```sh
npx --yes --package=@informalsystems/quint@0.35.0 -- node formal/verify.mjs examples
```

## Waiting and exclusion in the stock example

In the [stock example](../../examples/stock.model.mjs), if both shops read before either writes, the database shows one item left after both items have sold.
[stock.qnt](stock.qnt) uses the [shared ordering rules](../skill/scheduling.qnt) and starts with all 19 prefixes, including the empty order, in which each shop reads before writing. It filters them by the relative positions of steps.

- All subsets of eight possible cross-task dependencies combine with zero or one pair of mutually exclusive intervals, giving 256 × 10 = 2,560 cases.
- Across the cases there are 6,208 prefixes. Of 768 complete orders, 448 lose an update. Another 2,176 runs end in deadlock.
- For example, make A2 wait for B1 and exclude A1–A2 from B1–B2. Starting with A1 causes deadlock, while B1 → B2 → A1 → A2 finishes.

## Price cache invariant

[priceCache.qnt](priceCache.qnt) models the `race` scenario in the [price cache example](../../examples/price-cache.model.mjs).
TLC explores 607 reachable states. It checks that a step is enabled until completion, that a stale final price occurs exactly when **A3 → B2 → B3 → A4** occur in that relative order, and that either proposed exclusion prevents a stale final price. Other steps can occur in between.

[priceTraces.qnt](priceTraces.qnt) uses the same transition rules to produce 1,217 prefixes, keeping separate orders that reach the same state.
The checks also compare the exclusions suggested by the implementation.

| Step excluded from A3–A4 | Complete orders | Stale final prices |
|---|---:|---:|
| None | 126 | 12 |
| B2 (update the database) | 102 | 0 |
| B3 (clear the cache) | 96 | 0 |
