# scenario-walkthrough-diagram

日本語 | [English](README.en.md)

状態遷移図、システム構成図、シーケンス図を、シナリオとステップを選んで該当箇所だけを強調できる1枚のHTMLにする、Claude Code向けのスキルです。

並行する処理は流れごとに別々に進められます。
実行順序を全列挙して、結果が壊れる順序と、それを防ぐための排他区間も探します。

**[動くデモを見る](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja)** | **[ブラウザで書いてみる](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/?lang=ja#editor)**

![構成図で、閲覧と更新の競合を再生しているところ](docs/system.png)

考え方は [references/concept.md](references/concept.md) に、要素、線、流れなどの呼び方は [references/terms.md](references/terms.md) にまとめました。

## 入れ方

Node.jsが必要です（動作を確かめたのはv22です）。外部パッケージは使いません。

```sh
git clone https://github.com/HasegawaMasahide/scenario-walkthrough-diagram ~/.claude/skills/scenario-walkthrough-diagram
```

特定のプロジェクトだけで使うなら、プロジェクトの `.claude/skills/` の下に置きます。

## 使い方

Claude Codeに、図にしたい動きを伝えます。

> 注文処理の状態遷移図を作って。決済の再試行と、上限でのキャンセルを見たい

> 商品価格の更新と閲覧が重なったとき、キャッシュが古いままにならないか図で確かめて

Claudeはモデル（要素、線、シナリオのデータ）を書き、付属のスクリプトが検査とHTMLの書き出しを行います。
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
書き換えると、図と検査の結果がその場で変わります。見つかった順序は、ボタンを押すと図で再生できます。
書いたモデルと、できあがったHTMLは保存できます。保存したモデルは、そのままスクリプトでも使えます。

書いた内容はサーバーに送られません。コードは、デモページの情報に触れられない隔離した枠の中で動きます。

## 配置を調整する

図の右下の「配置を調整」を押すと、箱と線をドラッグで動かせます。
大まかに置けば、ほかの箱の中心か、10刻みの位置に揃います。線は箱に付いていき、届かなくなると曲げ方が変わります。

| 操作 | 結果 |
|---|---|
| 箱をドラッグ | 箱が動く |
| 線をドラッグ | 線分が、向きと直角に動く |
| 線をダブルクリック | 曲げ方が変わる |
| Tabで選び、矢印キーとEnter | キーボードで同じ操作をする |

動かした配置は、画面を閉じると元に戻ります。残すには、次のどちらかを行います。

- 「変更をコピー」を押し、Claudeに渡すか、モデルに自分で写す
- 「HTMLを保存」を押し、その配置のHTMLを保存する

デモページでは、動かすとモデルのコードも書き換わります。

## まとめて表示する

図の上の切り替えで、表示のしかたを選べます。構成図、状態遷移図、シーケンス図のどれでも使えます。

| 表示 | 見えるもの | 向いている場面 |
|---|---|---|
| ステップごと | 現在のステップ | 動きを順に追う |
| 全部 | シナリオの全ステップ | 流れの全体をつかむ、印刷や画像にする |
| 選択 | 一覧で選んだステップ | 離れたステップの関係を1枚で説明する |

「全部」と「選択」では、線に`A3`のような番号が付きます。文言が箱などに重なるところは番号だけになり、内容は下の一覧で分かります。
箱の中の値は、`100円 → 120円`のように、表示中のステップによる変化になります。
値や文言は順序によって変わるので、「ステップごと」で進めた順序を使い、残りは上の流れから順に補います。

最初から特定の表示で開くには、シナリオに`display`を書くか、URLで指定します。

```js
display: ['A3-A4', 'B2'], // 全部なら 'all'
```

URLでは `?display=all` や `?display=A3-A4,B2` のように書きます。
たとえば[この図](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/price-cache.html?lang=ja&display=A3-A4,B2-B3)は、古い価格がキャッシュに残る原因の4ステップを選んで開きます。

## 箱の中に役割を書く

要素に`sub`と`roles`を書くと、台数やミドルウェア、役割が箱の中に常に出ます。
使っている役割の行には、呼ばれてから応答を返すまで色が付きます。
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

同じ線でも処理によって役割が違うときは、流れかステップの`roles`で上書きします。
ロードバランサーのように線が通り抜ける要素は、線の`via`に書きます。

## 今ある図の色や枠に合わせる

![線の種類、役割、入れ子の枠を、元の構成図に合わせた例](docs/photo-share.png)

この図は[ブラウザで動かせます](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/photo-share.html?lang=ja)（[モデル](examples/photo-share.model.mjs)）。

`styles`にスタイルを名前付きで定義し、要素、線、枠、箱の中の行の`style`から指します。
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
スタイルの色は、進めても変わりません。現在のステップは、線と箱の外側に付く色の帯で示します。「全部」と「選択」では、表示中のステップの線に帯が付きます。

`groups`の枠は入れ子にできます。ある枠の要素が別の枠にすべて含まれていれば、その内側に描きます。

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

検査は、どの方法でもモデル全体に対して行います。
選ばなかったシナリオも、HTMLのソースには残ります。見せてはいけない内容があるときは、モデルを分けてください。

## 言語

図は日本語と英語に対応しています。
モデルに `langs: ['ja', 'en']` と書くと、画面に言語の切り替えが出ます。
書き出したHTMLは、ブラウザの言語に合わせて開きます。URLの末尾に `?lang=en` を付けると、言語を指定できます。
検査の出力は、`--lang ja` か `--lang en` で切り替えられます。

## 例

- [order-status](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/order-status.html?lang=ja)（[モデル](examples/order-status.model.mjs)）：注文の状態遷移図
- [price-cache](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/price-cache.html?lang=ja)（[モデル](examples/price-cache.model.mjs)）：構成図とシーケンス図。競合と待ち合わせ
- [photo-share](https://hasegawamasahide.github.io/scenario-walkthrough-diagram/photo-share.html?lang=ja)（[モデル](examples/photo-share.model.mjs)）：今ある構成図に合わせる書き方。役割、経由、スタイル、入れ子の枠、停止中の要素

どれも、画面の右上で日本語と英語を切り替えられます。

![注文の状態遷移図](docs/state.png)

## 構成

| 場所 | 内容 |
|---|---|
| `SKILL.md` | Claudeへの手順 |
| `references/concept.md` | この表現方法の考え方（英語版は `concept.en.md`） |
| `references/terms.md` | 用語（英語版は `terms.en.md`） |
| `references/model.d.ts` | モデルの書式 |
| `scripts/walkthrough.mjs` | 検査とHTMLの書き出し |
| `assets/` | 描画のプログラムとテンプレート |
| `examples/` | モデルの例 |
| `docs/` | デモページとライブエディター（GitHub Pages） |
| `scripts/site.mjs` | `docs/` を作り直す。`assets/` か `examples/` を変えたら実行する |

## 確かめられること、確かめられないこと

順序の全列挙で確かめるのは、モデルに書いた範囲です。
実装がモデルどおりに動くかどうかは、コードとテストで確かめてください。

## ライセンス

[MIT License](LICENSE)
