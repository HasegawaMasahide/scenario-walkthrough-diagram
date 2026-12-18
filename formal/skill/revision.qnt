// サーバーに送る直前にも、別の画面から変更が届き得る。
// The file may change once more between the conflict and the user's confirmation.
module revisionRules {
  // 初回の取り消しで対象になるのは、エージェントが残した内容だけ。
  // An unconfirmed undo is valid only for the original agent output.
  pure def accepts(op: str, current: str, base: str): bool =
    current == (if (op == "undo" and base == "none") "agent" else base)
}

module revision {
  import revisionRules.*
  type Row = { op: str, current: str, base: str, force: bool, accept: bool }
  pure val requests = tuples(Set("save", "undo"), Set("agent", "seen", "newer"),
    Set("none", "seen"), Set(true, false))
  pure val trials = requests.map(((op, current, base, force)) => {
    { op: op, current: current, base: base, force: force, accept: accepts(op, current, base) }
  })
  var rows: Set[Row]
  run revisionTest = all {
    assert(trials.forall(r => r.current != "newer" or not(r.accept))),
    assert(trials.forall(r => r.base != "seen" or (r.accept iff r.current == "seen"))),
    rows' = trials
  }
}
