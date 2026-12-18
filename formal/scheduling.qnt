// 在庫の例の順序を、ステップの前後関係だけで定義する。
// Define stock schedules by the relative positions of steps in a prefix.
module scheduling {
  type Trace = List[str]
  type Wait = List[str]   // [before, after]
  type Lock = List[str]   // [] or [A start, A end, B start, B end]
  type Stock = { trace: Trace, stock: int, sold: int, readA: int, readB: int, lost: bool }

  pure val a = Set("A1", "A2")
  pure val b = Set("B1", "B2")
  pure val steps = a.union(b)
  pure val waits = tuples(steps, steps)
    .filter(((x, y)) => a.contains(x) != a.contains(y))
    .map(((x, y)) => [x, y])
  pure def intervals(x, y) = Set([x, x], [x, y], [y, y])
  pure val locks = tuples(intervals("A1", "A2"), intervals("B1", "B2"))
    .map(((x, y)) => x.concat(y)).union(Set([]))

  // 完了できない順序も含める。各タスクで実行済みのステップは先頭から順に並ぶ。
  // Include incomplete prefixes, even those that cannot reach a finished run.
  pure val prefixes = steps.allListsUpTo(4).filter(h => and {
    Set([], ["A1"], ["A1", "A2"]).contains(h.select(x => a.contains(x))),
    Set([], ["B1"], ["B1", "B2"]).contains(h.select(x => b.contains(x)))
  })

  // 未実行の位置は 4。y を実行済みなら x が先に必要。
  // Position 4 means absent. Once y occurs, x must have occurred earlier.
  pure def facts(h) = {
    val pos = steps.mapBy(x => h.indices().filter(i => h[i] == x).fold(4, (_, i) => i))
    pure def before(x, y) = pos.get(y) == 4 or pos.get(x) < pos.get(y)
    // 読む前は 0。相手が先に書いていれば 1、それ以外は 2。
    // Zero means unread. A prior write by the other task leaves one item.
    pure def read(x, otherWrite) = if (pos.get(x) == 4) 0 else if (before(otherWrite, x)) 1 else 2
    val sold = Set("A2", "B2").filter(x => pos.get(x) < 4).size()
    val lost = sold == 2 and before("A1", "B2") and before("B1", "A2")
    {
      inventory: { trace: h, stock: if (lost) 1 else 2 - sold, sold: sold,
        readA: read("A1", "B2"), readB: read("B1", "A2"), lost: lost },
      allowed: waits.filter(w => before(w[0], w[1])),
      compatible: locks.filter(l => if (l.length() == 0) true
        else before(l[1], l[2]) or before(l[3], l[0]))
    }
  }

  pure val table = prefixes.map(h => facts(h))
  type Case = { after: Set[Wait], exclusive: Lock, legal: Set[Trace] }
  pure def evaluate(deps: Set[Wait], lock: Lock): Case = {
    val rows = table.filter(r => deps.subseteq(r.allowed) and r.compatible.contains(lock))
    { after: deps, exclusive: lock, legal: rows.map(r => r.inventory.trace) }
  }

  // 独立な3タスクの順序数 / Multinomial count for three independent tasks.
  pure def factorial(n) = range(1, n + 1).foldl(1, (acc, i) => acc * i)
  var largeCount: int

  // ITF 経由で Node.js と照合する / Export all cases via ITF for comparison with Node.js.
  var cases: Set[Case]
  var inventory: Set[Stock]
  run schedulesTest = all {
    assert(prefixes.size() == 19),
    assert(waits.size() == 8 and locks.size() == 10),
    inventory' = table.map(r => r.inventory),
    largeCount' = factorial(42).idiv(factorial(14) ^ 3),
    cases' = tuples(waits.powerset(), locks).map(((deps, lock)) => evaluate(deps, lock))
  }
}
