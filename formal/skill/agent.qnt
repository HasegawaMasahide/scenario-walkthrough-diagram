// ACP の各要求が返る前に、停止・切断・エラーを挟む。
// Interrupt each pending ACP request with cancellation, disconnect or an error.
module agent {
  type Turn = { at: str, event: str, methods: List[str], outcome: str, reuse: bool }
  pure val prompt = "session/prompt"
  pure val fresh = ["initialize", "session/new", prompt]
  pure def turns(reuse: bool): Set[Turn] = {
    val calls = if (reuse) [prompt] else fresh
    val events = tuples(calls.indices(), Set("cancel", "close", "error", "finish"))
      .filter(((i, e)) => e != "finish" or calls[i] == prompt)
    val before = { at: "before", event: "cancel", methods: [], outcome: "stopped", reuse: reuse }
    events.map(((i, e)) => {
      val running = calls[i] == prompt
      val sent = calls.slice(0, i + 1)
      {
        at: calls[i], event: e,
        methods: if (e == "cancel" and running) sent.append("session/cancel") else sent,
        outcome: if (e == "finish") "ok" else if (e == "cancel") "stopped" else "failed",
        reuse: running and e != "close"
      }
    }).union(Set(before))
  }

  // 2回目は、会話が残る場合だけ起動を省く。
  // A second turn can skip startup only if the session survived.
  pure val pairs = turns(false).map(x => turns(x.reuse).map(y => [x, y])).flatten()
  var rows: Set[List[Turn]]
  run agentTest = all {
    assert(pairs.size() == 103),
    rows' = pairs
  }
}
