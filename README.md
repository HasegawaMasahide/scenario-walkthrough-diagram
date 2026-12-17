<p align="center">
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja"><picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/hero.png">
    <img src="docs/hero.svg" width="960" alt="Scenario Walkthrough Diagram。ブラウザ、APIサーバー、Redis、DBの構成図の上で、閲覧（A）と更新（B）の9ステップを順に再生している。更新のあとに、閲覧が古い100円をRedisへ書いてしまう">
  </picture></a>
</p>

<h1 align="center">scenario-walkthrough-diagram</h1>

<p align="center">
  状態遷移図、システム構成図、シーケンス図を、シナリオとステップを選んで<br>
  該当箇所だけを強調できる1枚のHTMLにする、Claude Code向けのスキルです。
</p>

<p align="center">
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja"><b>動くデモを見る</b></a> |
  <a href="https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja#editor"><b>ブラウザで書いてみる</b></a> |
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

## 入れ方

Node.jsが必要です（動作を確かめたのはv22です）。外部パッケージは使いません。

Claude Codeに頼むなら、URLを渡すだけです。手順は [AGENTS.md](AGENTS.md) に書いてあります。

> https://github.com/HasegawaMasahide/scenario-walkthrough-diagram をスキルとして入れて

自分で入れるなら、次のどちらかにします。

**プラグインとして入れる**（Claude Codeの中で実行。2.1.275以降）

```
/plugin install scenario-walkthrough-diagram --marketplace HasegawaMasahide/scenario-walkthrough-diagram
```

**スキルのフォルダに置く**

```sh
git clone https://github.com/HasegawaMasahide/scenario-walkthrough-diagram ~/.claude/skills/scenario-walkthrough-diagram
```

特定のプロジェクトだけで使うなら、プロジェクトの `.claude/skills/` の下に置きます。

[Agent Skills](https://agentskills.io/specification) の形式に沿っていますが、Claude Code以外のエージェントでは試していません。

## 使い方

Claude Codeに、図にしたい動きを伝えます。

> 注文処理の状態遷移図を作って。決済の再試行と、上限でのキャンセルを見たい

> 商品価格の更新と閲覧が重なったとき、キャッシュが古いままにならないか図で確かめて

Claudeはモデル（ノード、エッジ、シナリオのデータ）を書き、付属のスクリプトがチェックとHTMLの書き出しを行います。
手で実行するときは次のようにします。

```sh
node scripts/walkthrough.mjs build examples/price-cache.model.mjs
```

```
■ 閲覧と更新が競合：順序は126通り、うち不整合12通り
  × 不整合。DBは120円なのに、Redisに100円が残り続ける（12通り）
     例: A1 → A2 → A3 → B1 → B2 → B3 → A4 → A5 → B4
  この2区間を同時に動かさなければ防げる: A3-A4 と B2 / A3-A4 と B3
```

## ブラウザで書いて試す

[デモページ](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja#editor)は、モデルのライブエディターを兼ねています。
書き換えると、図とチェック結果がその場で変わります。見つかった順序は、ボタンを押すと図で再生できます。
書いたモデルと、できあがったHTMLは保存できます。保存したモデルは、そのままスクリプトでも使えます。

書いた内容はサーバーに送られません。コードは、デモページの情報に触れられないサンドボックスの中で動きます。

## 手元で、話しながら直す

手元のモデルのファイルを、ブラウザで開いて直せます。

```sh
node scripts/walkthrough.mjs edit 注文処理.model.mjs
```

![会話欄からClaudeに頼み、図が変わったところ（会話は見本）](docs/local-editor.png)

左の欄で、Claudeに言葉で頼む、コードを直す、チェックの結果を見る、を切り替えられます。右の図では、ノードとエッジをドラッグで動かせます。
どの方法で直しても同じファイルに保存され、図とチェックの結果がすぐ変わります。Claudeの変更は、1回ごとに取り消せます。
ファイルがなければ、小さなひな形から始まります。作りたい図を、会話欄に書いてください。

会話には、手元のClaude Code（`claude` コマンド）を使います。Claude Codeで図を作った続きなら、「ライブエディターで開いて」と頼むと、それまでの会話を引き継いだ状態で開きます。引き継いだ会話が長いほど、1回の依頼で使う量も増えます。

- Claudeが書き換えられるのは、開いているモデルのファイルだけです。コマンドの実行はできません。
- モデルのコードは、ブラウザのサンドボックスの中だけで動きます。いっぽう `check` と `build` は、モデルをNode.jsでそのまま実行します。出所の分からないモデルは、先にこの画面かデモページで中を確かめてください。
- サーバーはこのパソコンの中からだけ開けます。モデルの中身は、会話欄で頼んだときにClaudeへ渡るほかは、外に送られません。
- 確かめたのはLinuxとChromiumの組み合わせだけです。Windows向けの処理も入れてありますが、まだ試していません。

## レイアウトを調整する

図の右下の「レイアウトを調整」を押すと、ノードとエッジをドラッグで動かせます。
大まかに置けば、ほかのノードの中心か、10刻みの位置に揃います。エッジはノードに付いていき、届かなくなるとルートが変わります。

| 操作 | 結果 |
|---|---|
| ノードをドラッグ | ノードが動く |
| エッジをドラッグ | 線分が、向きと直角に動く |
| エッジをダブルクリック | ルートが変わる |
| Tabで選び、矢印キーとEnter | キーボードで同じ操作をする |

動かしたレイアウトは、画面を閉じると元に戻ります。残すには、次のどちらかを行います。

- 「変更をコピー」を押し、Claudeに渡すか、モデルに自分で写す
- 「HTMLを保存」を押し、そのレイアウトのHTMLを保存する

デモページでは、動かすとモデルのコードも書き換わります。

## まとめて表示する

図の上の切り替えで、表示のしかたを選べます。構成図、状態遷移図、シーケンス図のどれでも使えます。

| 表示 | 見えるもの | 向いている場面 |
|---|---|---|
| ステップごと | 現在のステップ | 動きを順に追う |
| 全部 | シナリオの全ステップ | 処理の全体をつかむ、印刷や画像にする |
| 選択 | 一覧で選んだステップ | 離れたステップの関係を1枚で説明する |

「全部」と「選択」では、エッジに`A3`のような番号が付きます。テキストがノードなどに重なるところは番号だけになり、内容は下の一覧で分かります。
ノードの中の値は、`100円 → 120円`のように、表示中のステップによる変化になります。
値やテキストは順序によって変わるので、「ステップごと」で進めた順序を使い、残りは先頭のタスクから順に補います。

最初から特定の表示で開くには、シナリオに`display`を書くか、URLで指定します。

```js
display: ['A3-A4', 'B2'], // 全部なら 'all'
```

URLでは `?display=all` や `?display=A3-A4,B2` のように書きます。
たとえば[この図](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/price-cache.html?lang=ja&display=A3-A4,B2-B3)は、古い価格がキャッシュに残る原因の4ステップを選んで開きます。

## ノードの中にロールを書く

ノードに`sub`と`roles`を書くと、台数やミドルウェア、ロールがノードの中に常に出ます。
使っているロールの行には、呼ばれてから応答を返すまで色が付きます。
進める前は全体が同じ濃さで見えるので、ふつうの構成図としても読めます。

```js
nodes: {
  web: { label: 'Webサーバー', sub: '2台', x: 60, y: 100, w: 180, roles: { page: '画面を返す', call: '在庫APIを呼ぶ' } },
  api: { label: 'APIサーバー', sub: '1台', x: 400, y: 100, w: 180, roles: { stock: '在庫API', report: '帳票の作成' } },
},
edges: {
  wa: { from: 'web', to: 'api', roles: { web: 'call', api: 'stock' } },
},
```

同じエッジでも処理によってロールが違うときは、タスクかステップの`roles`で上書きします。
ロードバランサーのようにエッジが通り抜けるノードは、エッジの`via`に書きます。

## 今ある図の色やグループに合わせる

![エッジの種類、ロール、入れ子のグループを、元の構成図に合わせた例](docs/photo-share.png)

この図は[ブラウザで動かせます](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/photo-share.html?lang=ja)（[モデル](examples/photo-share.model.mjs)）。

`styles`にスタイルを名前付きで定義し、ノード、エッジ、グループ、ノードの中の行の`style`から指します。
色、塗り、太さ、破線、太字を変えられます。`legend`を書いたスタイルは、図の下に凡例として並びます。

```js
styles: {
  server: { color: { light: '#1d2530', dark: '#e3e8ef' }, width: 1.5 },
  queue: { color: 'green', text: 'green', width: 2, legend: 'キュー' },
  note: { color: 'orange', bold: true },
  scaling: { color: 'gray', dash: true, bold: true },
},
nodes: {
  web: { label: 'Webサーバー', style: 'server', sub: ['PHP 8.3', { text: 'バッチは置かない', style: 'note' }], x: 120, y: 120, w: 180 },
  queue: { label: 'キュー', x: 420, y: 120 },
},
edges: { wq: { from: 'web', to: 'queue', style: 'queue' } },
groups: [
  { label: '社内のネットワーク', nodes: ['web', 'queue'] },
  { label: '自動で増減（1〜2台）', nodes: ['web'], style: 'scaling' },
],
```

色は`ink`、`gray`、`blue`、`orange`、`green`、`purple`、`red`の名前か、CSSの値で書きます。
スタイルの色は、進めても変わりません。現在のステップは、エッジとノードの外側に付くハイライトで示します。「全部」と「選択」では、表示中のステップのエッジにハイライトが付きます。

`groups`のグループは入れ子にできます。あるグループのノードが別のグループにすべて含まれていれば、その内側に描きます。

## 章ごとに出し分ける

1つの構成図をもとに、章ごとに違う論点を扱う資料では、モデルに`chapters`を書きます。
構成図は共通のまま、章ごとに出すシナリオと見出しを変えられます。

```js
chapters: [
  { id: 'cache', title: '1章 古い価格がキャッシュに残る', scenarios: ['race'] },
  { id: 'email', title: '2章 注文の受付とメール送信', scenarios: ['worker'] },
],
```

出し方は3通りあります。

| やりたいこと | 方法 |
|---|---|
| 章の数だけHTMLを書き出す | `build <モデル> [出力先フォルダ] --chapters` |
| その場でシナリオを選んで1つ書き出す | `build <モデル> --only race` |
| 1つのHTMLを、章ごとにリンクや埋め込みで使う | URLの末尾に `?chapter=cache` か `?only=race` を付ける |

チェックは、どの方法でもモデル全体に対して行います。
選ばなかったシナリオも、HTMLのソースには残ります。見せてはいけない内容があるときは、モデルを分けてください。

## 言語

図は日本語と英語に対応しています。
モデルに `langs: ['ja', 'en']` と書くと、画面に言語の切り替えが出ます。
書き出したHTMLは、ブラウザの言語に合わせて開きます。URLの末尾に `?lang=en` を付けると、言語を指定できます。
チェックの出力は、`--lang ja` か `--lang en` で切り替えられます。

## 例

- [order-status](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/order-status.html?lang=ja)（[モデル](examples/order-status.model.mjs)）：注文の状態遷移図
- [price-cache](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/price-cache.html?lang=ja)（[モデル](examples/price-cache.model.mjs)）：構成図とシーケンス図。競合と待ち合わせ
- [photo-share](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/photo-share.html?lang=ja)（[モデル](examples/photo-share.model.mjs)）：今ある構成図に合わせる書き方。ロール、経由ノード、スタイル、入れ子のグループ、停止中のノード

どれも、画面の右上で日本語と英語を切り替えられます。

![注文の状態遷移図](docs/state.png)

## 構成

| 場所 | 内容 |
|---|---|
| `SKILL.md` | Claudeへの手順 |
| `AGENTS.md` | エージェント向けの、導入の手順とリポジトリを直すときの決まり |
| `.claude-plugin/` | プラグインとして入れるための定義 |
| `references/concept.md` | この表現方法の考え方（英語版は `concept.en.md`） |
| `references/terms.md` | 用語（英語版は `terms.en.md`） |
| `references/model.d.ts` | モデルの書式 |
| `scripts/walkthrough.mjs` | チェック、HTMLの書き出し、ローカルのライブエディターの起動 |
| `assets/` | 描画のプログラムとテンプレート |
| `examples/` | モデルの例 |
| `docs/` | デモページとライブエディター（GitHub Pages） |
| `scripts/site.mjs` | `docs/` を作り直す。`assets/` か `examples/` を変えたら実行する |

## 確かめられること、確かめられないこと

順序の全列挙で確かめるのは、モデルに書いた範囲です。
実装がモデルどおりに動くかどうかは、コードとテストで確かめてください。

## 着想元と先行例

図をシナリオごと、ステップごとに動かす見せ方は、SNSの投稿で知ったもので、作者の発明ではありません。
投稿そのものは見つけられていませんが、おそらく [architecture-diagram-skill](https://github.com/konraddzbik/architecture-diagram-skill) を試した人のものです。

- 図を動かして見せるもの：[architecture-diagram-skill](https://github.com/konraddzbik/architecture-diagram-skill)、[archify](https://github.com/tt-a1i/archify)、[mattpocock/skillsのprototype](https://github.com/mattpocock/skills/blob/main/docs/engineering/prototype.md)、[IcePanelのFlows](https://docs.icepanel.io/features/flows)
- 順序を調べ尽くすもの：[TLA+](https://lamport.azurewebsites.net/tla/tla.html)などのモデル検査、[statechart](https://github.com/cursor/plugins/blob/main/harness/pstack/claude-code/skills/statechart/SKILL.md)
- 考え方：C4モデルの[Dynamic diagram](https://c4model.com/diagrams/dynamic)、Thariq Shihiparの記事「[Using Claude Code: The unreasonable effectiveness of HTML](https://claude.com/blog/using-claude-code-the-unreasonable-effectiveness-of-html)」

それぞれの内容と、このスキルで足した点は [references/concept.md](references/concept.md#着想元と先行例) にあります。

## ライセンス

[MIT License](LICENSE)
