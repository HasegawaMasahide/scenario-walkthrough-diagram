// ステップの位置関係で実行可能な順序を定める。
// Define valid prefixes by relative step positions, independently of the search algorithm.
module orderRules {
  type Trace = List[str]
  type Wait = List[str]   // [before, after]
  type Lock = List[str]   // [] or [A start, A end, B start, B end]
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
  pure val orders = steps.allListsUpTo(4).filter(h => and {
    Set([], ["A1"], ["A1", "A2"]).contains(h.select(x => a.contains(x))),
    Set([], ["B1"], ["B1", "B2"]).contains(h.select(x => b.contains(x)))
  })

  // 未実行の位置は 4。y を実行済みなら x が先に必要。
  // Position 4 means absent. Once y occurs, x must have occurred earlier.
  pure def positions(h) = steps.mapBy(x => h.indices().filter(i => h[i] == x).fold(4, (_, i) => i))
  pure def facts(h) = {
    val pos = positions(h)
    pure def before(x, y) = pos.get(y) == 4 or pos.get(x) < pos.get(y)
    {
      trace: h,
      allowed: waits.filter(w => before(w[0], w[1])),
      compatible: locks.filter(l => if (l.length() == 0) true
        else before(l[1], l[2]) or before(l[3], l[0]))
    }
  }

  pure val table = orders.map(h => facts(h))
  type Case = { after: Set[Wait], exclusive: Lock, legal: Set[Trace] }
  pure def evaluate(deps: Set[Wait], lock: Lock): Case = {
    val rows = table.filter(r => deps.subseteq(r.allowed) and r.compatible.contains(lock))
    { after: deps, exclusive: lock, legal: rows.map(r => r.trace) }
  }

  pure val scenarios = tuples(waits.powerset(), locks).map(((deps, lock)) => evaluate(deps, lock))
}

module scheduling {
  import orderRules.*
  // 両方の開始が最初の終了より前にあると区間が重なる。
  // Two sections overlap iff both start before either finishes.
  pure def status(h) = {
    val pos = positions(h)
    val finished = Set("A2", "B2").filter(x => pos.get(x) < 4).size()
    { trace: h, active: h.length() - 2 * finished,
      overlap: pos.get("A1") < pos.get("B2") and pos.get("B1") < pos.get("A2") }
  }

  // 排他を追加すると、許される順序は積集合になる。行き止まりを作る案も退ける。
  // An additional lock intersects the legal prefixes. A fix must not introduce deadlock.
  pure val unsafe = orders.filter(h => h.length() == 4 and status(h).overlap)
  pure def live(traces) = traces.forall(h => h.length() == 4 or
    traces.exists(t => t.length() == 4 and t.slice(0, h.length()) == h))
  pure def cost(lock) = (if (lock[0] == lock[1]) 0 else 1) + (if (lock[2] == lock[3]) 0 else 1)
  pure val candidates = locks.exclude(Set([])).map(lock => {
    lock: lock, allowed: table.filter(r => r.compatible.contains(lock)).map(r => r.trace)
  })
  pure def shortest(traces) = {
    val good = candidates.filter(c => {
      val remaining = traces.intersect(c.allowed)
      remaining.intersect(unsafe).size() == 0 and live(remaining)
    }).map(c => c.lock)
    good.filter(l => good.forall(other => cost(l) <= cost(other)))
  }

  // 独立な3タスクの順序数 / Multinomial count for three independent tasks.
  pure def factorial(n) = range(1, n + 1).foldl(1, (acc, i) => acc * i)
  var largeCount: int

  // ITF 経由で Node.js と照合する / Export all cases via ITF for comparison with Node.js.
  var cases: Set[{ after: Set[Wait], exclusive: Lock, legal: Set[Trace], fixes: Set[Lock] }]
  var prefixes: Set[{ trace: Trace, active: int, overlap: bool }]
  run schedulingTest = all {
    assert(orders.size() == 19),
    assert(waits.size() == 8 and locks.size() == 10),
    prefixes' = orders.map(h => status(h)),
    largeCount' = factorial(42).idiv(factorial(14) ^ 3),
    cases' = scenarios.map(c => { after: c.after, exclusive: c.exclusive, legal: c.legal, fixes:
      if (c.legal.intersect(unsafe).size() > 0 and live(c.legal)) shortest(c.legal) else Set() })
  }
}
