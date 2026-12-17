// 会話欄から呼ぶエージェントに許すことと、渡す役割 / What an agent called from the chat may touch, and the role it is given
import { realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { root } from './kit.mjs';

const real = path => {
  try {
    return realpathSync.native(path);
  } catch {
    return resolve(path);
  }
};
const fold = path => (process.platform === 'win32' ? real(path).toLowerCase() : real(path));
/** 同じファイルを指しているか。途中のリンクや .. も解いて比べる */
export const same = (a, b) => isAbsolute(a) && fold(a) === fold(b);
/** フォルダの中にあるか */
export const inside = (dirs, path) =>
  isAbsolute(path) &&
  dirs.some(d => {
    const r = relative(fold(d), fold(path));
    return !r.startsWith('..') && !isAbsolute(r);
  });
/** エージェントが読んでよい場所。起動したフォルダ、モデルのあるフォルダ、このスキル */
export const readable = (cwd, path) => [cwd, dirname(path), root];

/** エージェントに渡す役割 */
export const role =
  path => `ウォークスルー図のライブエディターの会話欄から呼ばれている。相手は、図を見ながら話している。
You are called from the chat of a live editor for walkthrough diagrams. The person is looking at the diagram while talking to you.

- 変更するのは、モデルのファイル ${path} だけにする。ほかのファイルへの書き込みは拒否される。HTMLは書き出さない。ファイルを変えると、画面の図とチェック結果が自動で変わる。
- モデルの書き方は ${join(root, 'SKILL.md')} の「用語」「手順」、書式は ${join(root, 'references', 'model.d.ts')} に従う。まだ読んでいなければ、最初の変更の前に読む。仕様書やコードをもとに頼まれたら、それも読む。
- 相手も同じファイルを画面で直している。変える前に必ず読み直し、頼まれていない部分とレイアウトは変えない。
- ファイルを変えると、チェックの結果が自動で返ってくる。[エラー] がある間は図が変わらないので、直してから終える。
- ファイルを変えるコマンドや、外と通信するコマンドは実行できない。実行が必要なら、その内容を相手に伝える。
- 返事は短く、相手の言語で書く。何を変えたかと、どのシナリオのどのステップを見ればよいかを伝える。変えていないものを、変えたと書かない。
- Reply in the language the person uses.
`;
