// examples/price-cache.model.mjs の race / The race scenario in the price cache example.
module priceRules {
  // a, b は終了したステップの数。a3 などは実行した順番。
  // a and b count completed steps. The timestamps a3, b2, b3 and a4 record their order.
  type State = {
    a: int, b: int, db: int, held: int, redis: int,
    exclude: int, a3: int, b2: int, b3: int, a4: int
  }

  // 0 は排他なし。2 と 3 はそれぞれ B2、B3 と A3-A4 を排他にする。
  // 0 leaves the race open. 2 or 3 excludes that step of B from A3-A4.
  pure def initial(excluded: int): State = {
    a: 0, b: 0, db: 100, held: 0, redis: 0,
    exclude: excluded, a3: 0, b2: 0, b3: 0, a4: 0
  }

  pure def tick(x: State): int = x.a + x.b + 1
  pure def canA(x: State): bool = x.a < 5
  pure def canB(x: State): bool = x.b < 4 and not(x.a == 3 and x.b + 1 == x.exclude)

  pure def advanceA(x: State): State = { ...x,
    a: x.a + 1,
    held: if (x.a == 2) x.db else x.held,
    redis: if (x.a == 3) x.held else x.redis,
    a3: if (x.a == 2) tick(x) else x.a3,
    a4: if (x.a == 3) tick(x) else x.a4
  }

  pure def advanceB(x: State): State = { ...x,
    b: x.b + 1,
    db: if (x.b == 1) 120 else x.db,
    redis: if (x.b == 2) 0 else x.redis,
    b2: if (x.b == 1) tick(x) else x.b2,
    b3: if (x.b == 2) tick(x) else x.b3
  }

}

module priceCache {
  import priceRules.*
  var s: State
  action start(excluded: int): bool = s' = initial(excluded)
  action init = any { start(0), start(2), start(3) }
  action view = all { canA(s), s' = advanceA(s) }
  action update = all { canB(s), s' = advanceB(s) }
  val done = s.a == 5 and s.b == 4
  action step = any { view, update, all { done, s' = s } }
  val stale = s.redis != 0 and s.redis != s.db
  val race = s.a3 < s.b2 and s.b2 < s.b3 and s.b3 < s.a4
  val correct = and {
    done or canA(s) or canB(s),
    done implies (stale iff race),
    (done and s.exclude != 0) implies not(stale)
  }

  run staleTest = start(0)
    .then(view).then(view).then(view).then(update).then(update).then(update)
    .then(view).then(view).then(update)
    .expect(done and race and s.db == 120 and s.redis == 100)

  run excludeB2Test = start(2)
    .then(view).then(view).then(view).then(update).expect(not(canB(s)))
    .then(view).then(update).then(update).then(view).then(update)
    .expect(done and s.db == 120 and s.redis == 0)

  run excludeB3Test = start(3)
    .then(view).then(view).then(view).then(update).then(update).expect(not(canB(s)))
    .then(view).then(update).then(view).then(update)
    .expect(done and s.db == 120 and s.redis == 0)
}
