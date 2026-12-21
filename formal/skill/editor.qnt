// 保存を開始し、応答を待つ間に編集する。base への取り消しも編集として扱う。
// The page submits "first", then keeps, revises or undoes it before the reply.
module editor {
  type Event = { kind: str, disk: str }
  type Snapshot = { page: str, disk: str, phase: str, bases: List[str] }
  type Case = { draft: str, event: Event, before: Snapshot, choice: str, after: Snapshot }

  // notice は保存成功後、応答より先に届いた外部変更。lost は書き込み後の切断。
  // A notice supersedes a delayed success. A lost reply leaves the commit uncertain.
  pure val events = Set(
    { kind: "ok", disk: "first" }, { kind: "busy", disk: "base" },
    { kind: "offline", disk: "base" }, { kind: "lost", disk: "first" }
  ).union(Set("base", "last", "other").map(v => { kind: "notice", disk: v }))
   .union(Set("first", "last", "other").map(v => { kind: "conflict", disk: v }))

  pure def settle(draft: str, e: Event): Snapshot = {
    val uncertain = Set("busy", "offline", "lost").contains(e.kind)
    val independent = e.kind == "notice" or (e.kind == "conflict" and e.disk != "first")
    val clash = independent and e.disk != draft
    val saved = not(uncertain or clash)
    { page: draft, disk: if (saved) draft else e.disk,
      phase: if (saved) "saved" else if (clash) "conflict" else "retry",
      bases: if (saved and draft != e.disk) ["base", e.disk] else ["base"] }
  }

  // 上書きの対象は確認した版だけ。直前にもう一度変われば再び競合する。
  // Overwrite authorizes only the observed revision. A later change must conflict again.
  pure def resolve(s: Snapshot, choice: str): Snapshot = {
    val retry = choice == "retry"
    val base = if (retry) "base" else s.disk
    val disk = if (choice == "race") "newer" else s.disk
    val clash = disk != base and disk != s.page
    if (choice == "wait") s
    else if (choice == "theirs") { ...s, phase: "saved", page: disk }
    else { ...s, bases: s.bases.append(base),
      phase: if (clash) "conflict" else "saved", disk: if (clash) disk else s.page }
  }

  pure val cases = tuples(Set("first", "last", "base"), events).map(((draft, event)) => {
    val s = settle(draft, event)
    val choices = if (s.phase == "conflict") Set("wait", "theirs", "mine", "race")
                  else if (s.phase == "retry") Set("retry") else Set("wait")
    choices.map(choice => { draft: draft, event: event, before: s, choice: choice, after: resolve(s, choice) })
  }).flatten()

  var rows: Set[Case]
  run editorTest = all {
    assert(cases.size() == 66),
    assert(cases.forall(c => c.choice == "theirs" or c.after.page == c.draft)),
    assert(cases.forall(c => c.after.phase != "saved" or c.after.page == c.after.disk)),
    assert(cases.forall(c => c.choice != "race" or
      (c.after.phase == "conflict" and c.after.disk == "newer"))),
    rows' = cases
  }
}
