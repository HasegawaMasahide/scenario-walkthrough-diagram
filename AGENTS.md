# AGENTS.md

エージェント向けの案内。人向けの説明は [README.md](README.md)（[English](README.en.md)）にある。

このリポジトリは、直下がそのまま1つのスキル（[Agent Skills](https://agentskills.io/specification) 形式）になっている。
図を作る手順は [SKILL.md](SKILL.md) に書いてある。ここには、導入と、このリポジトリを直すときの決まりだけを書く。

## 導入を頼まれたとき

1. Node.jsがあるか確かめる（`node --version`。動作を確かめたのはv22）。外部パッケージは使わないので、`npm install` は要らない。
2. 利用者が使っているエージェントに合わせて、次のどれか1つで入れる。同じエージェントに2か所から入れると、同じスキルが2つ並んでしまう。

   ```sh
   # Codex、Gemini CLI、GitHub Copilot、Cursor、OpenCode（1つのプロジェクトだけなら、その中の .agents/skills/ に置く）
   git clone https://github.com/HasegawaMasahide/scenario-walkthrough-diagram "$HOME/.agents/skills/scenario-walkthrough-diagram"

   # Claude Codeのプラグインとして入れる
   claude plugin marketplace add HasegawaMasahide/scenario-walkthrough-diagram
   claude plugin install scenario-walkthrough-diagram@hasegawamasahide

   # Claude Codeのスキルのフォルダに直接置く（1つのプロジェクトだけなら、その中の .claude/skills/ に置く）
   git clone https://github.com/HasegawaMasahide/scenario-walkthrough-diagram "$HOME/.claude/skills/scenario-walkthrough-diagram"
   ```

   ほかのエージェントでは、そのエージェントの文書でスキルの置き場所を確かめ、そこに `git clone` する。
   OpenCodeは `~/.claude/skills/` も読む。Claude Code用に置いてあれば、足さなくてよい。

   フォルダ名は `scenario-walkthrough-diagram` のままにする。スキルの名前と揃える決まりがある。
3. 動くか確かめる。入れた場所で次を実行し、終了コードが0で、出力に「順序は126通り、うち不整合12通り」があればよい。

   ```sh
   node scripts/walkthrough.mjs check examples/price-cache.model.mjs
   ```
4. 入れた場所と、次に開くセッションから使えることを伝える。例として「注文処理の状態遷移図を作って」のような頼み方と、READMEの「クイックスタート」にあるライブエディターの開き方を、入れた場所に合わせて添える。

更新は、置いたフォルダでの `git pull`。プラグインなら `claude plugin update scenario-walkthrough-diagram@hasegawamasahide`。
外すときは、フォルダの削除。プラグインなら `claude plugin uninstall scenario-walkthrough-diagram@hasegawamasahide`。フォルダの中に利用者が作ったモデルやHTMLがないか、消す前に確かめる。

## どこに何があるか

| 場所 | 内容 |
|---|---|
| `SKILL.md` | 図を作る手順。`description` が、スキルを使うかどうかの判断に使われる |
| `references/model.d.ts` | モデルの書式 |
| `references/guide.md` | 機能ごとの使い方 |
| `references/terms.md` | 用語 |
| `examples/*.model.mjs` | モデルの例 |
| `scripts/walkthrough.mjs` | チェック（`check`）、HTMLの書き出し（`build`）、ローカルのライブエディター（`edit`） |
| `scripts/edit.mjs`、`scripts/document.mjs` | ライブエディターのサーバーと、モデルのファイルの読み書き |
| `scripts/agent.mjs` | 会話欄から呼べるエージェントの一覧と、それぞれに渡す設定 |
| `scripts/claude.mjs`、`scripts/acp.mjs` | Claude Codeと、Agent Client Protocolで話すエージェントとのやりとり |
| `scripts/scope.mjs` | 触ってよい場所の判断と、エージェントに渡す役割 |
| `scripts/launch.mjs` | コマンドの探し方、起動、停止 |
| `assets/core.mjs`、`assets/check.mjs` | 順序や位置の計算と、モデルのチェック。画面に依存しない |
| `assets/layout.mjs`、`assets/source.mjs` | 動かした後の位置の計算と、モデルの文章への書き戻し |
| `assets/view.js`、`graph.js`、`move.js`、`write.js`、`start.js` | 図の画面。この順につないで1枚のHTMLに入れる。`write.js`（その場での編集）は、編集欄の中の図だけに入れる |
| `assets/editor.js`、`assets/local.js` | デモページと手元で共用する編集欄と、手元のライブエディターの画面 |
| `docs/` | デモページ（GitHub Pages） |
| `tests/` | 試験。外部パッケージは使わない |

## このリポジトリを直すとき

- `docs/kit.js`、`docs/editor.js`、`docs/editor.css`、`docs/*.html`（`index.html` の本文を除く）は生成物なので、手で直さない。`assets/` か `examples/` を変えたら `node scripts/site.mjs` を実行し、できた差分も一緒にコミットする。
- `assets/` のプログラムは、まとめて1つのスクリプトとしてHTMLに埋め込む。`import` は取り除かれるので、一番外側の名前をほかのファイルと重ねない。
- 外部パッケージを足さない。Node.jsだけで動くことが、導入の手軽さを支えている。
- 文言は日本語と英語の両方を直す（`README.md` と `README.en.md`、`references/*.md` と `*.en.md`、`assets/i18n.mjs`、`assets/messages.mjs`）。
- 用語は `references/terms.md` に合わせる。
- 例は架空の題材にする。実在のシステムや顧客の名前、URLを書かない。
- 会話欄から呼ぶエージェントの権限を広げない。書き換えられるのはモデルのファイルだけ、とREADMEで約束している。許可の判断は `scripts/acp.mjs` の `allowed` と `scripts/scope.mjs`、起動時の設定は `scripts/agent.mjs` と `scripts/claude.mjs` にある。
- `scripts/agent.mjs` にエージェントを足したら、本物のコマンドで、モデル以外への書き込みとコマンドの実行が止まることを確かめる。確かめた版を `references/guide.md` と `guide.en.md` の表に書き、確かめていなければそう書く。
- ライブエディターの側（`scripts/edit.mjs` と、そこから読み込むファイル）で、モデルを `import` しない。モデルはJavaScriptなので、エージェントが書いたコードがそのまま手元で動いてしまう。確かめるのも組み立てるのも、画面のサンドボックスで行う。
- `assets/template.html` と `assets/view.js` を直すときは、`SKILL.md` の「見せ方の決まり」を崩さない。

直したら、次が全部通ることを確かめる。

```sh
node --test "tests/*.test.mjs"
node scripts/site.mjs && git diff --stat docs/   # コミット後なら差分は出ない
```

pushとプルリクエストのたびに、同じ内容がLinux、Windows、macOSで自動で実行される（`.github/workflows/test.yml`）。
動きを変えたら、先に `tests/` に試験を足す。文書のリンク切れや、日英の見出しのずれも試験で見つかる。

画面の動きは `tests/browser.test.mjs` が本物のChromeで確かめる。手元にChromeかEdgeがなければ飛ばされるので、その場合は環境変数 `CHROME` で場所を指定する。見た目の良し悪しまでは分からないので、描画を変えたら、ブラウザで開いて目でも見る。
コードの整形は `npx prettier@3 --write "assets/*.{js,mjs}" "scripts/*.mjs" "tests/*.mjs"` で揃える。
