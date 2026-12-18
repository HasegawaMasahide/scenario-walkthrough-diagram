// 読み書きの対象はファイル名ではなく、リンク解決後の所属で分類する。
// Each label describes a target after resolving links, independently of its spelling.
module permissions {
  pure val editable = Set("model", "alias")
  pure val readable = editable.union(Set("sibling", "workspace", "skill"))
  pure val paths = readable.union(Set("outside", "linkOut", "relative"))
  pure val kinds = Set("read", "search", "edit", "execute", "other")
  pure val choices = Set("allow_once", "allow_always", "reject_once", "reject_always")

  pure def scope(kind) =
    if (kind == "edit") editable
    else if (kind == "read" or kind == "search") readable
    else Set()

  // 不明な対象も、許可された対象と混在する場合も、範囲外の操作を許さない。
  // Require a known target and authority over every target. Never grant lasting access.
  pure def decision(kind, targets, options) = {
    val permitted = targets.length() > 0 and targets.indices().forall(i => scope(kind).contains(targets[i]))
    if (permitted) {
      if (options.contains("allow_once")) "allow_once" else "cancelled"
    } else if (options.contains("reject_once")) "reject_once"
    else if (options.contains("reject_always")) "reject_always"
    else "cancelled"
  }

  type Row = { kind: str, targets: List[str], options: Set[str], expected: str }
  var rows: Set[Row]
  run permissionsTest = rows' = tuples(kinds, paths.allListsUpTo(2), choices.powerset())
    .map(((k, t, o)) => { kind: k, targets: t, options: o, expected: decision(k, t, o) })
}
