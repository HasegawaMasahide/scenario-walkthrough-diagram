// モデル検査器が受理すべき範囲 / Acceptance oracle for a finite model grammar.
module checker {
  type Trace = List[str]
  type Row = { waitA: str, waitB: str, lock: str, columns: Set[str], order: Trace, valid: bool, total: int }

  // A1, A2 と B1 を並べる。正しい順序も、番号の誤りや未知のタスクも入力する。
  // Interleave A1, A2 with B1. Inputs also include wrong numbers and unknown tasks.
  pure val full = Set(["A1", "A2", "B1"], ["A1", "B1", "A2"], ["B1", "A1", "A2"])
  pure val prefixes = full.map(h => 0.to(3).map(i => h.slice(0, i))).flatten()
  pure val steps = Set("A1", "A2", "B1")
  pure val orders = steps.allListsUpTo(2).union(full).union(Set(["X1"]))
  pure val tasks = Set("A", "B")
  pure val layouts = Set(Set("*"), tasks, Set("A"), Set("*", "X"))
  pure val intervals = Set("", "A1", "A2", "A1-A2")

  pure def respects(h, x, y) = x == "" or
    h.indices().forall(i => h[i] != y or h.indices().exists(j => j < i and h[j] == x))

  pure def cases(a, b, lock) = {
    val refs = Set(a, b).subseteq(steps.union(Set(""))) and intervals.contains(lock)
    val legal = prefixes.filter(h => and {
      respects(h, a, "A2"), respects(h, b, "B1"),
      lock != "A1-A2" or h.length() < 2 or h.slice(0, 2) != ["A1", "B1"]
    })
    val completed = legal.intersect(full)
    // どの途中経過からも完了できること / Every prefix must extend to a complete run.
    val live = legal.forall(h => completed.exists(c => c.slice(0, h.length()) == h))
    tuples(layouts, orders).map(((cols, order)) => {
      val covered = cols.subseteq(tasks.union(Set("*"))) and (cols.contains("*") or tasks.subseteq(cols))
      { waitA: a, waitB: b, lock: lock, columns: cols, order: order, total: completed.size(),
        valid: refs and covered and live and legal.contains(order) }
    })
  }

  var rows: Set[Row]
  run checkerTest = all {
    assert(prefixes.size() == 9 and orders.size() == 17),
    rows' = tuples(Set("", "B1", "B2"), Set("", "A1", "A2"), intervals.union(Set("A2-A1", "A1-B1", "A1-A3")))
      .map(((a, b, lock)) => cases(a, b, lock)).flatten()
  }
}
