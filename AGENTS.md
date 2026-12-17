# AGENTS.md

エージェント向けの案内。人向けの説明は [README.md](README.md)（[English](README.en.md)）にある。

このリポジトリは、直下がそのまま1つのスキル（[Agent Skills](https://agentskills.io/specification) 形式）になっている。
図を作る手順は [SKILL.md](SKILL.md) に書いてある。ここには、導入と、このリポジトリを直すときの決まりだけを書く。

## 導入を頼まれたとき

1. Node.jsがあるか確かめる（`node --version`。動作を確かめたのはv22）。外部パッケージは使わないので、`npm install` は要らない。
2. 次のどちらかで入れる。両方は入れない。同じスキルが2つ並んでしまう。

   ```sh
   # Claude Codeのプラグインとして入れる
   claude plugin marketplace add HasegawaMasahide/scenario-walkthrough-diagram
   claude plugin install scenario-walkthrough-diagram@hasegawamasahide

   # スキルのフォルダに直接置く（1つのプロジェクトだけなら、その中の .claude/skills/ に置く）
   git clone https://github.com/HasegawaMasahide/scenario-walkthrough-diagram ~/.claude/skills/scenario-walkthrough-diagram
   ```

   フォルダ名は `scenario-walkthrough-diagram` のままにする。スキルの名前と揃える決まりがある。
3. 動くか確かめる。入れた場所で次を実行し、終了コードが0で、出力に「順序は126通り、うち不整合12通り」があればよい。

   ```sh
   node scripts/walkthrough.mjs check examples/price-cache.model.mjs
   ```
4. 入れた場所と、次に開くセッションから使えることを伝える。例として「注文処理の状態遷移図を作って」のような頼み方を1つ添える。

更新は `claude plugin update scenario-walkthrough-diagram@hasegawamasahide` か、置いたフォルダでの `git pull`。
外すときは `claude plugin uninstall scenario-walkthrough-diagram@hasegawamasahide` か、フォルダの削除。フォルダの中に利用者が作ったモデルやHTMLがないか、消す前に確かめる。

## どこに何があるか

| 場所 | 内容 |
|---|---|
| `SKILL.md` | 図を作る手順。`description` が、スキルを使うかどうかの判断に使われる |
| `references/model.d.ts` | モデルの書式 |
| `references/guide.md` | 機能ごとの使い方 |
| `references/terms.md` | 用語 |
| `examples/*.model.mjs` | モデルの例 |
| `scripts/walkthrough.mjs` | チェック（`check`）、HTMLの書き出し（`build`）、ローカルのライブエディター（`edit`） |
| `scripts/edit.mjs`、`scripts/agent.mjs` | ライブエディターのサーバーと、会話欄からClaude Codeを呼ぶ部分 |
| `assets/` | 描画、チェック、レイアウト調整のプログラム |
| `docs/` | デモページ（GitHub Pages） |
| `tests/` | 試験。外部パッケージは使わない |

## このリポジトリを直すとき

- `docs/kit.js`、`docs/editor.js`、`docs/editor.css`、`docs/*.html`（`index.html` の本文を除く）は生成物なので、手で直さない。`assets/` か `examples/` を変えたら `node scripts/site.mjs` を実行し、できた差分も一緒にコミットする。
- 外部パッケージを足さない。Node.jsだけで動くことが、導入の手軽さを支えている。
- 文言は日本語と英語の両方を直す（`README.md` と `README.en.md`、`references/*.md` と `*.en.md`、`assets/i18n.mjs`、`assets/messages.mjs`）。
- 用語は `references/terms.md` に合わせる。
- 例は架空の題材にする。実在のシステムや顧客の名前、URLを書かない。
- `scripts/agent.mjs` の権限を広げない。会話欄から書き換えられるのはモデルのファイルだけで、コマンドは実行できない、とREADMEで約束している。
- `scripts/edit.mjs` と `scripts/agent.mjs` で、モデルを `import` しない。モデルはJavaScriptなので、エージェントが書いたコードがそのまま手元で動いてしまう。確かめるのも組み立てるのも、画面のサンドボックスで行う。
- `assets/template.html` と `assets/view.js` を直すときは、`SKILL.md` の「見せ方の決まり」を崩さない。

直したら、次が全部通ることを確かめる。

```sh
node --test "tests/*.test.mjs"
node scripts/site.mjs && git diff --stat docs/   # コミット後なら差分は出ない
```

pushとプルリクエストのたびに、同じ内容がLinux、Windows、macOSで自動で実行される（`.github/workflows/test.yml`）。
動きを変えたら、先に `tests/` に試験を足す。文書のリンク切れや、日英の見出しのずれも試験で見つかる。

ブラウザの画面の動きは、自動では確かめていない。描画を変えたら、ブラウザで各シナリオを最後まで進めて見る。
コードの整形は `npx prettier@3 --write "assets/*.{js,mjs}" "scripts/*.mjs" "tests/*.mjs"` で揃える。
