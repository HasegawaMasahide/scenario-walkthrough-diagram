// 在庫の例に固有の性質 / Stock-specific properties.
module stock {
  import orderRules.* from "../skill/scheduling"
  type Stock = { trace: Trace, stock: int, sold: int, readA: int, readB: int, lost: bool }

  pure def values(h) = {
    val pos = positions(h)
    pure def before(x, y) = pos.get(x) < pos.get(y)
    // 読む前は 0。相手が先に書いていれば 1、それ以外は 2。
    // Zero means unread. A prior write by the other task leaves one item.
    pure def read(x, otherWrite) = if (pos.get(x) == 4) 0 else if (before(otherWrite, x)) 1 else 2
    val sold = Set("A2", "B2").filter(x => pos.get(x) < 4).size()
    val lost = sold == 2 and before("A1", "B2") and before("B1", "A2")
    { trace: h, stock: if (lost) 1 else 2 - sold, sold: sold,
      readA: read("A1", "B2"), readB: read("B1", "A2"), lost: lost }
  }

  var cases: Set[Case]
  var inventory: Set[Stock]
  run stockTest = all {
    inventory' = orders.map(h => values(h)),
    cases' = scenarios
  }
}
