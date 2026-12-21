// examples/stock.model.mjs の2つの販売処理 / Two sales in examples/stock.model.mjs.
module stock {
  // last は直前のステップ番号。snapshot は JS と照合する状態の一部。
  // last identifies the step just taken. snapshot projects the JS state for replay.
  var last: str
  var snapshot: { stock: int, sold: int }

  // a, b は各タスクの完了ステップ数。読み取った在庫は別々に保持する。
  // a and b count completed steps. Each task keeps its own copy of the stock.
  var local: { a: int, b: int, readA: int, readB: int, locked: bool }
  pure val initial = { stock: 2, sold: 0 }
  pure def counters(locked) = { a: 0, b: 0, readA: 0, readB: 0, locked: locked }
  action init = all { last' = "", snapshot' = initial, local' = counters(false) }
  // 改善案だけで A1-A2 と B1-B2 を排他にする。
  // The candidate fix excludes A1-A2 from B1-B2. Select it with --init=lockedInit.
  action lockedInit = all { last' = "", snapshot' = initial, local' = counters(true) }

  val canA = local.a < 2 and not(local.locked and local.b == 1)
  val canB = local.b < 2 and not(local.locked and local.a == 1)
  val done = local.a == 2 and local.b == 2
  val bothRead = local.a == 1 and local.b == 1

  action saleA = all {
    canA,
    last' = if (local.a == 0) "A1" else "A2",
    local' = { ...local, a: local.a + 1, readA: if (local.a == 0) snapshot.stock else local.readA },
    snapshot' = if (local.a == 0) snapshot else { stock: local.readA - 1, sold: snapshot.sold + 1 }
  }
  action saleB = all {
    canB,
    last' = if (local.b == 0) "B1" else "B2",
    local' = { ...local, b: local.b + 1, readB: if (local.b == 0) snapshot.stock else local.readB },
    snapshot' = if (local.b == 0) snapshot else { stock: local.readB - 1, sold: snapshot.sold + 1 }
  }
  // 完了時だけ同じ状態に留まれる。完了前の行き止まりは違反。
  // Allow stuttering only at completion. A dead end before completion violates safe.
  action step = any { saleA, saleB, all { done, last' = last, local' = local, snapshot' = snapshot } }
  val safe = (done or canA or canB) and (done implies snapshot.stock + snapshot.sold == 2)

  run raceTest = init.then(saleA).then(saleB).expect(bothRead)
    .then(saleA).then(saleB).expect(done and not(safe) and snapshot.stock == 1)
  run lockedTest = lockedInit.then(saleA).expect(not(canB))
    .then(saleA).then(saleB).then(saleB).expect(done and safe and snapshot.stock == 0)
}
