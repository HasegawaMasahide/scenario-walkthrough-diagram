// 保存2回と取り消し1回。各操作で内容が変わり、識別子がその版を表す。
// Two saves and one undo. Each successful operation produces a distinct revision.
module concurrent {
  import revisionRules.* from "./revision"

  type State = { edits: List[str], a: str, b: str, undo: str }
  var s: State
  action init = s' = { edits: [], a: "agent", b: "agent", undo: "none" }

  val disk = if (s.edits.length() == 0) "agent" else s.edits[s.edits.length() - 1]
  def observed(who) = if (who == "A") s.a else if (who == "B") s.b else s.undo
  def pending(who) = s.edits.indices().forall(i => s.edits[i] != who)
  action request(who) = all {
    pending(who),
    // 競合後の再試行は、最新の版を読み直して承認したときだけ。
    // After rejection, model an explicit review before retrying.
    s' = if (accepts(if (who == "undo") "undo" else "save", disk, observed(who)))
      { ...s, edits: s.edits.append(who) }
    else if (who == "A") { ...s, a: disk }
    else if (who == "B") { ...s, b: disk }
    else { ...s, undo: disk }
  }
  action step = any { request("A"), request("B"), request("undo"), all { s.edits.length() == 3, s' = s } }

  // 2回目以降、直前に成功した変更を確認せずに上書きできない。
  // Every overwrite must have observed its immediate predecessor.
  val correct = s.edits.indices().forall(i =>
    if (i == 0) true else observed(s.edits[i]) == s.edits[i - 1])

  // 保存後に取り消しを確認し、その後の別の保存でもう一度確認が必要になる。
  // A second save invalidates the first confirmation.
  run recheckTest = init
    .then(request("A")).then(request("undo"))
    .then(request("B")).then(request("B"))
    .then(request("undo")).expect(s.edits == ["A", "B"] and s.undo == "B")
    .then(request("undo")).expect(s.edits == ["A", "B", "undo"] and correct)
}
