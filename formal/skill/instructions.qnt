// SKILL.md の出力規則と CLI の動作を同じ仕様に照合する。
// Compare the instructions and the CLI with one contract for checking and building.
module instructions {
  type Rule = { command: str, scope: str, success: str, failure: str }
  type Run = { command: str, sample: str, lang: str, tasks: int, status: int, files: str }
  pure val commands = Set("check", "build", "build --only", "build --chapters")
  pure val samples = Set("valid", "limit", "over", "inconsistent", "invalid")
  pure def output(command) =
    if (command == "check") "なし" else if (command == "build --chapters") "各章1枚" else "1枚"
  pure val taskLimit = 4
  var rules: Set[Rule]
  var rows: Set[Run]
  var limit: int
  run instructionsTest = all {
    limit' = taskLimit,
    rules' = commands.map(c => {
      command: c, scope: "モデル全体", success: output(c), failure: "なし"
    }),
    rows' = tuples(commands, samples, Set("ja", "en")).map(((c, sample, lang)) => {
      // エラーは --only で選ばなかった側に入れる / The invalid step is outside the --only selection.
      val error = sample == "invalid"
      { command: c, sample: sample, lang: lang,
        tasks: if (sample == "over") taskLimit + 1 else if (sample == "limit") taskLimit else 2,
        status: if (error) 1 else 0, files: if (error) "なし" else output(c) }
    })
  }
}
