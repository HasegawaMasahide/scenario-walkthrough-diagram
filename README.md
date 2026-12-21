<p align="center">
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja"><picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/hero.webp">
    <img src="docs/hero.svg" width="960" alt="Scenario Walkthrough Diagram。ブラウザ、APIサーバー、Redis、DBの構成図の上で、閲覧（A）と更新（B）の9ステップを順に再生している。更新のあとに、閲覧が古い100円をRedisへ書いてしまう">
  </picture></a>
</p>

<h1 align="center">scenario-walkthrough-diagram</h1>

<p align="center">
  状態遷移図、システム構成図、シーケンス図を、シナリオとステップを選んで<br>
  該当箇所だけを強調できる1枚のHTMLにする、AIエージェント向けのスキルです。<br>
  Quintで設計をレビューし、不整合が起きる順序を図で再現できます。
</p>

<p align="center">
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja"><b>動くデモを見る</b></a> |
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja#quint"><b>Quintの反例を再生</b></a> |
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja#editor"><b>ブラウザで書いてみる</b></a> |
  <a href="#クイックスタート"><b>クイックスタート</b></a> |
  <a href="#入れ方"><b>入れ方</b></a> |
  <a href="#使い方"><b>使い方</b></a>
</p>

<p align="center">日本語 | <a href="README.en.md">English</a></p>

---

並行する処理はタスクごとに別々に進められます。
実行順序を全列挙して、結果が壊れる順序と、それを防ぐための排他区間も探します。
上の図は、例題（`examples/price-cache.model.mjs`）で見つかった、壊れる順序の1つを再生しています。DBは120円なのに、Redisに100円が残ります。

できあがるHTMLは、次のような画面です。

![構成図で、閲覧と更新の競合を再生しているところ](docs/system.png)

考え方は [references/concept.md](references/concept.md) に、ノード、エッジ、タスクなどの呼び方は [references/terms.md](references/terms.md) にまとめました。

## クイックスタート

**インストールなしで試す**　[Quintが見つけた在庫の反例を開く](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja#quint)

「反例を再現」を押すと、残り2個を売り切ったのに、在庫が1個と記録されます。「直前に戻る」で、最後の書き込みの前後を比べてください。
デモでは事前に見つけた順序を再生します。[自分のシナリオで反例を探す](#quint-でシナリオをレビューする)ときは、手元でQuintを使います。

次の手順で手元にスキルを置いて図を作るには、Node.jsとGitが要ります。コマンドはmacOSとLinuxの端末でも、WindowsのPowerShellでも同じです。

**1. スキルを置く**

```sh
git clone https://github.com/HasegawaMasahide/scenario-walkthrough-diagram "$HOME/.agents/skills/scenario-walkthrough-diagram"
```

Claude Codeでは、`.agents` を `.claude` に変えます。次のコマンドも同じです。

**2. ライブエディターを開く**

図を置きたいフォルダで、次を実行します。

```sh
node "$HOME/.agents/skills/scenario-walkthrough-diagram/scripts/walkthrough.mjs" edit order.model.mjs
```

`order.model.mjs` はこれから作る図のモデルで、名前は自由です。ファイルがなければ小さなひな形から始まり、ブラウザに編集画面が開きます。終わるときは、端末で Ctrl+C を押します。

**3. 図を直して、HTMLにする**

会話欄で「注文処理の状態遷移図にして。決済の再試行と、上限でのキャンセルを見たい」のように頼むか、コードを直します。「HTMLを書き出す」を押すと、モデルの隣に `order.html` ができます。

**いつものエージェントに頼む**　手順1の後、エージェントを開き直し、仕様やコードを添えて、こんなふうに頼めます。

> この注文処理をQuintでレビューして。決済後に応答が消え、再試行すると二重請求になる順序があれば、図で再現して。

## 入れ方

通常の図の作成には [Node.js の最新LTS版](https://nodejs.org/ja/download) をおすすめします。追加のパッケージは要りません。
[自動テスト](.github/workflows/test.yml)では、直近3世代のLTS版と最新の正式版をLinux、Windows、macOSで確認しています。

[Agent Skills](https://agentskills.io/specification) の形式なので、Claude Code、Codex、Gemini CLI、GitHub Copilot、Cursor、OpenCodeなどで使えます。
エージェントに頼むなら、URLを渡すだけです。手順は [AGENTS.md](AGENTS.md) に書いてあります。

> https://github.com/HasegawaMasahide/scenario-walkthrough-diagram をスキルとして入れて

自分で入れるなら、使うエージェントに合わせて次のようにします。

**Codex、Gemini CLI、GitHub Copilot、Cursor、OpenCode**

どれも `~/.agents/skills/` のスキルを読むので、1回置けば全部で使えます。

```sh
git clone https://github.com/HasegawaMasahide/scenario-walkthrough-diagram "$HOME/.agents/skills/scenario-walkthrough-diagram"
```

**Claude Code**

Claude Codeの中で次を実行します（2.1.275以降）。

```
/plugin install scenario-walkthrough-diagram --marketplace HasegawaMasahide/scenario-walkthrough-diagram
```

プラグインにせず、`~/.claude/skills/scenario-walkthrough-diagram` に `git clone` しても使えます。

特定のプロジェクトだけで使うなら、プロジェクトの中の `.agents/skills/`（Claude Codeは `.claude/skills/`）に置きます。
Cursorで読み込めるかは、公式の文書で確かめただけです。ほかは、実際に見つかることを確かめました。

## 使い方

エージェントに、図にしたい動きを伝えます。

> 注文処理の状態遷移図を作って。決済の再試行と、上限でのキャンセルを見たい

> 商品価格の更新と閲覧が重なったとき、キャッシュが古いままにならないか図で確かめて

エージェントはモデル（ノード、エッジ、シナリオのデータ）を書き、付属のスクリプトがチェックとHTMLの書き出しを行います。
手で実行するときは、スキルを置いたフォルダで次のようにします。

```sh
node scripts/walkthrough.mjs build examples/price-cache.model.mjs
```

```
■ 閲覧と更新が競合：順序は126通り、うち不整合12通り
  × 不整合。DBは120円なのに、Redisに100円が残り続ける（12通り）
     例: A1 → A2 → A3 → B1 → B2 → B3 → A4 → A5 → B4
  この2区間を同時に動かさなければ防げる: A3-A4 と B2 / A3-A4 と B3
```

## Quint でシナリオをレビューする

エージェントが仕様やコードから[検証する条件](references/invariant-design.md)を決め、[Quintの仕様と図のモデル](references/formal-modeling.md)を作ります。
反例や狙った境界ケースが見つかると、ステップの順序と途中の値が図で再現できるかを確かめ、最後の操作の直前から開くHTMLを作れます。

デモと同じ在庫の反例を手元で探すには、Linux または WSL で Node.js の最新LTS版を使い、スキルのルートで実行します。初回は Quint を取得します。

```sh
npx --yes --package=@informalsystems/quint@0.35.0 -- node scripts/review.mjs examples/stock.model.mjs templates/quint/stock.qnt --samples 100 --seed 1 --html stock-race.html
```

見つかった順序は `stock-race.html` で再生できます。`--html stock-race.html` を `--observe bothRead --html both-read.html` に替えると、両方の窓口が在庫を読み、まだどちらも書き込んでいない瞬間を探せます。

探索には試行回数の上限があるため、反例が見つからなくても、すべての順序が安全とは限りません。
[再生手順とTLCを使った全状態の検査](references/counterexample.md)に、既存のシナリオでの使い方と対策の比較方法があります。

## ブラウザで書いて試す

[デモページ](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja#editor)は、モデルのライブエディターを兼ねています。
書き換えると、図とチェック結果がその場で変わります。見つかった順序は、ボタンを押すと図で再生できます。
書いたモデルと、できあがったHTMLは保存できます。保存したモデルは、そのままスクリプトでも使えます。

書いた内容はサーバーに送られません。コードは、デモページの情報に触れられないサンドボックスの中で動きます。

## 手元で、話しながら直す

手元のモデルのファイルを、ブラウザで開いて直せます。

```sh
node "$HOME/.agents/skills/scenario-walkthrough-diagram/scripts/walkthrough.mjs" edit order.model.mjs
```

スキルを別の場所に置いたなら、パスをその場所に変えます。プラグインとして入れたときは場所が分かりにくいので、エージェントに「ライブエディターで開いて」と頼むほうが簡単です。

会話欄のエージェントが読めるのは、基本的に、コマンドを実行したフォルダ、モデルのあるフォルダ、このスキルのフォルダです。仕様書やコードをもとに図を作るなら、それがあるフォルダで実行してください。

![会話欄からエージェントに頼み、図が変わったところ（会話は見本）](docs/local-editor.png)

左の欄で、エージェントに言葉で頼む、コードを直す、チェックの結果を見る、を切り替えられます。右の図では、ノードとエッジをドラッグで動かせます。
どの方法で直しても同じファイルに保存され、図とチェックの結果がすぐ変わります。エージェントの変更は、1回ごとに取り消せます。
その後の編集も消えるときは確認が出ます。確認中にさらに編集があれば、もう一度確認が出ます。
ファイルがなければ、小さなひな形から始まります。作りたい図を、会話欄に書いてください。

会話には、手元に入っているエージェントを使います。先に端末でログインしておいてください。
複数入っているなら、`--agent gemini` のように末尾に付けて選べます。選べるのは `claude`、`codex`、`gemini`、`copilot`、`cursor`、`opencode` です。[Agent Client Protocol](https://agentclientprotocol.com/) で話すほかのエージェントも、起動するコマンドを書けば使えます。
それぞれに要るもの、確かめた版、権限の違いは [references/guide.md](references/guide.md#会話に使うエージェント) にあります。

- エージェントが書き換えられるのは、開いているモデルのファイルだけです。ほかのファイルへの書き込みと、ファイルを変えるコマンドは断ります。ただし、エージェントが尋ねずに行う操作は止められません（[詳しい説明](references/guide.md#会話に使うエージェント)）。
- モデルのコードは、ブラウザのサンドボックスの中だけで動きます。いっぽう `check`、`build`、`scripts/review.mjs` は、モデルをNode.jsでそのまま実行します。出所の分からないモデルは、先にこの画面かデモページで中を確かめてください。
- サーバーはこのパソコンの中からだけ開けます。モデルの中身は、会話欄で頼んだときにエージェントへ渡るほかは、外に送られません。
- 画面を確かめたのは、LinuxとChromiumの組み合わせだけです。サーバーの動きは、WindowsとmacOSでも自動の試験で確かめています。

## 図でできること

- [レイアウトの調整](references/guide.md#レイアウトを調整する)：ノードとエッジをドラッグで動かす
- [まとめて表示](references/guide.md#まとめて表示する)：シナリオの全ステップや、選んだステップを1枚に重ねる
- [ロール](references/guide.md#ノードの中にロールを書く)：台数やミドルウェア、受け持つ仕事をノードの中に書く
- [今ある図に合わせる](references/guide.md#今ある図の色やグループに合わせる)：色、破線、凡例、入れ子のグループを元の図に揃える
- [章ごとの出し分け](references/guide.md#章ごとに出し分ける)：1つの構成図を、資料の章ごとに違うシナリオで見せる
- [日本語と英語](references/guide.md#言語)：1つのモデルに両方を書き、画面で切り替える

![エッジの種類、ロール、入れ子のグループを、元の構成図に合わせた例](docs/photo-share.png)

## 例

- [order-status](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/order-status.html?lang=ja)（[モデル](examples/order-status.model.mjs)）：注文の状態遷移図
- [price-cache](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/price-cache.html?lang=ja)（[モデル](examples/price-cache.model.mjs)）：構成図とシーケンス図。競合と待ち合わせ
- [photo-share](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/photo-share.html?lang=ja)（[モデル](examples/photo-share.model.mjs)）：今ある構成図に合わせる書き方。ロール、経由ノード、スタイル、入れ子のグループ、停止中のノード

どれも、画面の右上で日本語と英語を切り替えられます。

![注文の状態遷移図](docs/state.png)

## 構成

| 場所 | 内容 |
|---|---|
| `SKILL.md` | エージェントへの手順 |
| `AGENTS.md` | エージェント向けの、導入の手順とリポジトリを直すときの決まり |
| `.claude-plugin/` | Claude Codeのプラグインとして入れるための定義 |
| `references/concept.md` | この表現方法の考え方（英語版は `concept.en.md`） |
| `references/terms.md` | 用語（英語版は `terms.en.md`） |
| `references/guide.md` | 使い方の詳しい説明（英語版は `guide.en.md`） |
| `references/model.d.ts` | モデルの書式 |
| `scripts/walkthrough.mjs` | チェック、HTMLの書き出し、ローカルのライブエディターの起動 |
| `assets/` | 描画のプログラムとテンプレート |
| `examples/` | モデルの例 |
| `docs/` | デモページとライブエディター（GitHub Pages） |
| `scripts/site.mjs` | `docs/` を作り直す。`assets/` か `examples/` を変えたら実行する |
| `tests/` | 試験。`node --test "tests/*.test.mjs"` で実行する |

## 確かめられること、確かめられないこと

順序の全列挙で確かめるのは、モデルに書いた範囲です。
実装がモデルどおりに動くかどうかは、コードとテストで確かめてください。

開発時には、[スキル本体の検証](formal/README.md)で、順序の列挙、モデルの検査、保存と取り消し、エージェント連携と権限、手順書とコマンドの整合性を確かめています。
[在庫と価格キャッシュの例の検証](formal/examples/README.md)は別に実行します。利用者のモデルをこの検証に送る処理はありません。

## 着想元と先行例

図をシナリオごと、ステップごとに動かす見せ方は、SNSの投稿で知ったもので、作者の発明ではありません。
投稿そのものは見つけられていませんが、おそらく [architecture-diagram-skill](https://github.com/konraddzbik/architecture-diagram-skill) を試した人のものです。

- 図を動かして見せるもの：[architecture-diagram-skill](https://github.com/konraddzbik/architecture-diagram-skill)、[archify](https://github.com/tt-a1i/archify)、[mattpocock/skillsのprototype](https://github.com/mattpocock/skills/blob/main/docs/engineering/prototype.md)、[IcePanelのFlows](https://docs.icepanel.io/features/flows)
- 順序を調べ尽くすもの：[TLA+](https://lamport.azurewebsites.net/tla/tla.html)などのモデル検査、[statechart](https://github.com/cursor/plugins/blob/main/harness/pstack/claude-code/skills/statechart/SKILL.md)
- 考え方：C4モデルの[Dynamic diagram](https://c4model.com/diagrams/dynamic)、Thariq Shihiparの記事「[Using Claude Code: The unreasonable effectiveness of HTML](https://claude.com/blog/using-claude-code-the-unreasonable-effectiveness-of-html)」

それぞれの内容と、このスキルで足した点は [references/concept.md](references/concept.md#着想元と先行例) にあります。

## ライセンス

[MIT License](LICENSE)
