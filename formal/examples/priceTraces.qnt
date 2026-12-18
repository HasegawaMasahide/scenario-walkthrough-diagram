// 同じ状態になる順序も別々に残す / Keep distinct traces that reach the same state.
module priceTraces {
  import priceRules.* from "./priceCache"
  type Row = { trace: List[str], s: State }

  pure val roots: Set[Row] = Set(0, 2, 3).map(i => { trace: [], s: initial(i) })
  pure val prefixes = range(0, 9).foldl(roots, (seen, n) => {
    val level = seen.filter(r => r.trace.length() == n)
    val a = level.filter(r => canA(r.s))
      .map(r => { trace: r.trace.append("A"), s: advanceA(r.s) })
    val b = level.filter(r => canB(r.s))
      .map(r => { trace: r.trace.append("B"), s: advanceB(r.s) })
    seen.union(a).union(b)
  })

  // ITF 経由で Node.js と照合する / Export all prefixes via ITF for comparison with Node.js.
  var rows: Set[Row]
  run priceTracesTest = all {
    assert(prefixes.size() == 1217),
    rows' = prefixes
  }
}
