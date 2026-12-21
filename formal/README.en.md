# Formal verification of the skill

[日本語](README.md) · [Project overview](../README.en.md) · [Bundled examples](examples/README.en.md)

This suite checks the skill's programs and instructions using synthetic inputs. It reads no user models and launches no user agents.

## Running the checks

Use the latest Node.js LTS release and Java 21 on Linux (WSL on Windows). From the repository root, run

```sh
npx --yes --package=@informalsystems/quint@0.35.0 -- node formal/verify.mjs skill
```

The default suite is `skill`. The first run downloads [Quint](https://quint-lang.org/) and Apalache 0.62.4, which includes TLC. Building diagrams and running the regular tests require only Node.js.
[GitHub Actions](../.github/workflows/test.yml) reports separate results for `formal (skill)` and `formal (examples)`.
The separate `review` job [tests](review.test.mjs) the [design review commands](../references/counterexample.en.md) with the [bundled template](../templates/quint/stock.qnt).

[verify.mjs](verify.mjs) enumerates finite sets with Quint and saves temporary ITF traces. Each matching `.mjs` file calls the implementation and compares its behavior with the specification.
A mismatch prints the input and fails the run. For example, `blockers BA` means the checks disagree on whether A1 can run after B1.
TLC checks invariants of the transition system and prints a trace to any violation.

## What the suite checks

| Subject | Bounds and expected behavior |
|---|---|
| [Scheduler](skill/scheduling.qnt) | Two tasks of two steps each. All subsets of eight dependencies and ten exclusion choices give 2,560 cases and 6,208 prefixes. Compare enabled steps, replayed state, completion order, outcome counts, deadlocks and example orders with [core.mjs](../assets/core.mjs). |
| Suggested exclusions | For 260 cases with inconsistent results and no deadlocks, intersect the allowed orders with each additional exclusion. Compare `suggest` with all shortest fixes that avoid both inconsistent results and new deadlocks. A fix exists for 69 cases. |
| [Model checker](skill/checker.qnt) | Vary waits, exclusions, sequence columns and starting orders for A1, A2 and B1. Cross 4,284 cases with initial position or preset and consistent or inconsistent results. Check that [check](../assets/check.mjs) accepts valid inputs and rejects invalid ones across 17,136 inputs. An inconsistent result alone is valid. |
| [Live editor](skill/editor.qnt) | Compare the draft, save result and target revision of [FileModel](../assets/local.js) across 66 traces of edits and reversions during a save, lost replies, external changes and conflict resolution. Mock the DOM and transport. |
| [Save and undo API](skill/revision.qnt) | Run the [real server](../scripts/edit.mjs) with a temporary file and a simulated agent. Check responses and file contents across 24 combinations of current and confirmed revisions, including requests carrying the old `force` flag. |
| [Agent sessions](skill/agent.qnt) | Send two successive requests to the [ACP client](../scripts/acp.mjs) in 103 traces. Exercise cancellation, disconnects, failures and retries during initialization, session creation and prompting. Check late events from an old process and writes after cancellation. |
| [Permissions](skill/permissions.qnt) | Send 5,840 requests through ACP and [scope.mjs](../scripts/scope.mjs) covering five operations, zero to two targets from eight classes including links, and 16 option sets. Reject permanent grants and requests with any out-of-scope target. Check 16 direct file operations too. |
| [Instructions and constraints](skill/instructions.qnt) | Check the sequence and selected clauses of [SKILL.md](../SKILL.md). Compare its output table and task limit with the specification. Exercise the [CLI](../scripts/walkthrough.mjs) with four commands, five inputs and two languages, including errors outside the selection, warnings, inconsistent results and old HTML left after failure. |

### Concurrent saves and undo

[concurrent.qnt](skill/concurrent.qnt) shares the revision rule checked against the server. TLC explores 37 states for two saves and one undo, including renewed confirmation after a conflict.
If the editor asks for confirmation after A saves and B then saves another change, confirming A's revision cannot discard B's work.

### Large counts

For three independent tasks of 14 steps each, the check compares the total from `explore` with Quint's integer calculation of `42! / (14!)³ = 2,120,572,665,910,728,000`.
Each of `total`, `bad` and each outcome's `count` becomes a `bigint` only when it exceeds `Number.MAX_SAFE_INTEGER`. Convert any `bigint` to a decimal string before serializing to JSON.

## Limits

The checks cover the inputs and transitions above. The model treats each step and the server's revision check and write as atomic. The concurrency model assumes distinct contents for each revision.
Arbitrary JavaScript, OS-level interleavings, changes to symbolic links during access and actions taken independently by external agents are outside the scope. The checks cover explicit rules in the instructions. They cannot establish the full meaning of natural language or guarantee an agent's compliance.
