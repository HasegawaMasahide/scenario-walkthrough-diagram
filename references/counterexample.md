# 反例や到達例を探して図で再生する

日本語 | [English](counterexample.en.md)

依頼者が設計レビューや境界ケースの探索を求めたときの補助手順。[検証条件](invariant-design.md)を決め、[同じシナリオを表す2つのモデル](formal-modeling.md)を作る。
作業は手元で行う。図の `.model.mjs` は Node.js で実行するため、出所と内容を確認する。ライブエディターの会話欄では外部コマンドを使わず、通常の作業環境で行う。

## 1. 最初の反例を探す

Linux または WSL で Node.js の最新LTS版と Quint 0.35.0 を使用する。以下はスキルのルートから実行する。ほかの場所ではスクリプト、モデル、出力先をそれぞれパスで指定する。
`quint` が PATH にあれば `node scripts/review.mjs` から実行できる。`npx` は初回にツールを取得する。利用できなければ通常の `check` で確認し、Quint は未実行と報告する。

```sh
npx --yes --package=@informalsystems/quint@0.35.0 -- node scripts/review.mjs examples/stock.model.mjs templates/quint/stock.qnt --samples 100 --seed 1 --html stock-race.html
```

この例では `B1 A1 B2 A2` で2個売っても在庫が1個残る。HTMLは `B1 A1 B2` から開き、「反例を再現」で最後の書き込みに進み、「直前に戻る」で比較できる。
最初は `--html` を省くと、JS 側で全順序を列挙せずに見つかった順序だけを照合できる。

## 2. 狙った境界ケースを調べる

両方が読み終わり、まだどちらも書いていない状態を探す。

```sh
npx --yes --package=@informalsystems/quint@0.35.0 -- node scripts/review.mjs examples/stock.model.mjs templates/quint/stock.qnt --observe bothRead --seed 1 --html both-read.html
```

| オプション | 意味 |
|---|---|
| `--scenario id` | 図の対象シナリオ。複数なら必須。id を省いたシナリオは上から1始まりの番号 |
| `--invariant safe` | 違反を探す不変条件の名前。既定は `safe` |
| `--observe bothRead` | 真になる状態を探す式の名前。この実行では不変条件を検査しない |
| `--init init` | 初期化アクション名。既定は `init`。遷移は `step` |
| `--steps 4` | 1回の探索の遷移数上限。既定は選んだシナリオの全ステップ数 |
| `--samples 1000`、`--seed 1` | 試行回数の上限と乱数の種。左は既定値 |
| `--html path.html` | 照合が成功した順序を新規ファイルに書き出す。通常のモデル全体の検査も行う。既存のファイルは上書きしない |
| `--lang ja`、`--lang en` | 照合時の言語。HTMLはモデルの言語設定を使う |

## 3. 結果を読み、照合する

標準出力は JSON。終了コード0はレビュー処理の成功を表す。必ず `status` を読む。

| status | 報告すること |
|---|---|
| `violation` | Quint の違反が JS の `result.bad` でも再現した。発生条件、最初に壊れるステップと影響を説明する |
| `observed` | 目標に到達した。到達しただけでは違反とは言えない |
| `passed` | 指定した Quint テストの順序を再生した。テストの期待値を確認する |
| `deadlock` | JS で未完了のまま全タスクが待っている。`traceStatus` は Quint の判定、`blocked` は JS で止まったステップと待ち先。通常の検査でエラーになるため HTML は作らない |
| `not-found` | 試行の範囲で見つからなかった。照合した順序もHTMLもない。安全性や到達不能の証明には使わない |

照合では、各ステップの番号、依存、排他と、初期状態から全ステップ後の `snapshot` を調べる。JS と違うときは失敗する。モデル間の差と元の仕様を確認し、再実行する。
既存の ITF は `.qnt` の位置に `.json` を指定すれば、Quint なしで再生できる。`quint run` の `violation`・`observed`、または `quint test` の `passed` を使う。ITF はデータとして扱い、照合する値は `snapshot` に含まれるものに限る。
元ファイルは変わらない。通常の図にも順序を残すなら、出力の `startAt` を設定し、`presets` を既存の一覧に加え、再度 `build` する。HTMLには選択外を含む元の JS モデルが入るため、共有前に内容を確認する。

## 4. 対策を検証して報告する

1. 反例を保存し、依存や排他の案は元と別のモデルにする。JS の `check` で提案された最短の区間も候補にできる。在庫の例では JS のコピーで `exclusive` のコメントを外し、Quint は `--init lockedInit` を指定する。
2. 同じ検証条件で再探索する。A から始めても B から始めても完了することを JS で確かめる。必要なら有限モデル全体を TLC で調べる。次の例は Java 21 を使い、初回は Apalache を取得する。出力用の作業フォルダでの実行を推奨する。

```sh
npx --yes --package=@informalsystems/quint@0.35.0 -- quint verify templates/quint/stock.qnt --backend=tlc --invariant=safe --init=lockedInit --apalache-version=0.62.4
```

3. TLC で新たな反例が出たら、表示された `last` の順に Quint の `run` テストを作る。ひな形の `raceTest` のように、最後に違反を期待する。`quint test <仕様.qnt> --backend=typescript --out-itf='{test}.json'` で再現テストの ITF を取得し、JS と照合する。TLC のログ自体は ITF ではない。
4. 問いと根拠、仮定、検証条件、使用したモデル・ツールの版、探索方法・上限・種、再現順序、改善案と再検証結果、未確認事項を短く報告する。依頼者には図、JS、Quint の仕様を揃えて渡す。
