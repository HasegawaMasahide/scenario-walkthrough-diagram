/**
 * モデルの書式。モデルファイルは import を使わず、export default で Model を1つ書く。
 * Format of a model. A model file has no import and writes one Model with export default.
 * ノード、エッジ、タスクなどの呼び方は terms.md にある / The terms are defined in terms.en.md
 *
 * nodes と edges は、変数や関数を使わずに値を直接書く。画面の「レイアウトを調整」が x、y、route、shift、at を、ライブエディターがテキストも書き戻せる
 * Write nodes and edges as plain literals, so that Adjust layout can write x, y, route, shift, and at back, and the live editor the texts
 */

/** テキスト。1言語なら文字列、日英なら { ja, en } / Text. A string for one language, or { ja, en } for both */
export type Text = string | { ja: string; en: string };

export interface Model {
  /**
   * state：状態遷移図。遷移が途切れていないかもチェックする。system：構成図とシーケンス図
   * state: state diagram; also checks that transitions connect. system: architecture and sequence diagrams
   */
  type: 'state' | 'system';
  /**
   * 図の言語。省略時は ['ja']。2つ書き、訳が全部揃うと、切り替えボタンが出る。漏れがあれば、先頭の言語で表示する。先頭は、チェックの出力の既定。画面はブラウザの言語で開く
   * Languages of the diagram. Default: ['ja']. With two languages and no missing translation, the page shows a switch. Otherwise it stays in the first one. The first is also the default for the checker. The page opens in the browser's language
   */
  langs?: ('ja' | 'en')[];
  title: Text;
  /** 見出しの下に出す1文 / One sentence under the title */
  lead?: Text;
  nodes: Record<string, Node>;
  /**
   * グループ。社内と社外の境界や、冗長構成のまとまりに使う。あるグループのノードが別のグループにすべて含まれるときは、内側に入れ子で描く。style を省くと点線
   * Groups, such as the boundary of your own network or a set of redundant servers. A group whose nodes are all in another group is nested inside it. Dashed unless it has a style
   */
  groups?: { label: Text; nodes: string[]; style?: string }[];
  /**
   * スタイル。名前を付けて定義し、ノード、エッジ、グループ、ノードの中の行の style から指す。色は種類の区別だけに使い、現在のステップはハイライトで示す
   * Named styles. Nodes, edges, groups, and rows in a node refer to them by name. Colors tell kinds apart; a highlight shows the current step
   */
  styles?: Record<string, Style>;
  edges: Record<string, Edge>;
  scenarios: Scenario[];
  /**
   * 章ごとの出し分け。図は共通のまま、出すシナリオと見出しだけを変える。build --chapters で、章ごとにHTMLを書き出す
   * Chapters share the diagram and differ in scenarios and headings. build --chapters writes one HTML file for each
   */
  chapters?: Chapter[];
  /** 省略時は、state なら graph だけ、system なら両方 / Default: graph for state, both for system */
  views?: ('graph' | 'sequence')[];
}

export interface Chapter {
  /** 半角の英数字、-、_。書き出すファイル名に入る / Letters, digits, - and _. Part of the file name */
  id: string;
  /** 省略時はモデルの title と lead / Default: title and lead of the model */
  title?: Text;
  lead?: Text;
  /** 出すシナリオの id。この順に並ぶ / Ids of the scenarios, in display order */
  scenarios: string[];
}

/**
 * ink、gray、blue、orange、green、purple、red のどれか、または CSS の色。既存の図に合わせるときは、明暗の両方の値を書く。1つだけ書くと、ダークモードでも同じ色になる
 * A name (ink, gray, blue, orange, green, purple, red) or a CSS color. To match an existing diagram, give both values. A single value is used in dark mode too
 */
export type Color = string | { light: string; dark: string };

export interface Style {
  /** エッジと枠線の色。ノードの中の行では文字の色 / Line or border. For a row in a node, the text */
  color?: Color;
  /** ノードとグループの塗り / Background of a node or group */
  fill?: Color;
  /** 文字の色。エッジでは、そばに出すテキストの色 / Text. For an edge, the text next to it */
  text?: Color;
  /** エッジの太さ。1〜2が目安 / Line width, usually 1 to 2 */
  width?: number;
  /** 破線にする / Dashed */
  dash?: boolean;
  /** 太字にする。ノードの中の行とグループのラベルに効く / Bold text in rows and group labels */
  bold?: boolean;
  /** 凡例のテキスト。書いたものだけが図の下に並ぶ / Legend text. Only styles with one are listed under the diagram */
  legend?: Text;
}

/** ノードの中の1行。見た目を変えるときだけ { text, style } で書く / One row in a node. Use { text, style } to change its look */
export type Row = Text | { text: Text; style: string };

export interface Node {
  label: Text;
  /** styles の名前 / Name in styles */
  style?: string;
  /**
   * 中心の座標。横は270〜300、縦は120〜160の間隔を空けると、テキストが収まりやすい
   * Center. Leave 270-300 between columns and 120-160 between rows so that texts fit
   */
  x: number;
  y: number;
  /** 既定は 120 × 52。sub か roles があると、高さは行数から決まる / Default: 120 x 52. With sub or roles, the height follows the number of rows */
  w?: number;
  h?: number;
  /** サブラベル。名前の下に常に出す。台数やミドルウェアなど。\n で改行できる。行ごとに見た目を変えるときは配列にする / Sublabel, always shown under the name, such as the number of servers. Break lines with \n, or use an array to style each row */
  sub?: Text | Row[];
  /**
   * ノードの中に常に出すロール。キーは、エッジ・タスク・ステップの roles から指す。使っている間は色が付く
   * Roles always listed in the node. Edges, tasks and steps point to the keys. A role is colored while it is in use
   */
  roles?: Record<string, Row>;
  /** end：終了状態。角を丸くする / end: final state, drawn with round ends */
  shape?: 'end';
}

export interface Edge {
  /**
   * 状態遷移図では遷移の向き。構成図では呼び出す向き（応答は step.back で表す）
   * Direction of the transition, or of the call. Responses use step.back
   */
  from: string;
  to: string;
  /** styles の名前 / Name in styles */
  style?: string;
  /** エッジが通り抜けるノード。ロードバランサーなど / Nodes the line passes through, such as a load balancer */
  via?: string[];
  /** エッジの両端で使うロール。例：{ web: 'call', api: 'orders' } / Roles used at the two ends */
  roles?: Record<string, string | null>;
  /** キュー経由などの非同期。破線になる / Asynchronous, such as through a queue. Dashed */
  async?: boolean;
  /**
   * h：横。v：縦。hv：横から縦。vh：縦から横。hvh：横、縦、横。vhv：縦、横、縦。省略時は位置から決める
   * h: horizontal, v: vertical, hv: horizontal then vertical, and so on. Default: from the positions
   */
  route?: 'h' | 'v' | 'hv' | 'vh' | 'hvh' | 'vhv';
  /** hvh と vhv で、曲がる位置の座標 / Where hvh and vhv turn */
  at?: number;
  /** 始点側と終点側のずらし量。エッジが重なるときに使う / Offsets at the two ends, for edges that would overlap */
  shift?: [number, number];
  /** テキストを置く線分の番号。0から数える / Index of the segment that carries the text, from 0 */
  labelOn?: number;
  /** テキストを置く側を固定する。タスクが1つのときに使う / Fixes the side of the text. For a single task */
  labelSide?: 'above' | 'below' | 'left' | 'right';
  /** テキストの位置の微調整 [横, 縦] / Fine adjustment of the text [x, y] */
  labelShift?: [number, number];
}

/** State はシナリオごとに自由に決める。JSONにできる値だけを入れる / State is yours to define. JSON values only */
export interface Scenario<State = any> {
  /** chapters や --only で指すときの名前。省略時は上から数えた番号 / Name used by chapters and --only. Default: its position, from 1 */
  id?: string;
  name: Text;
  init?: () => State;
  /**
   * 1つなら「前へ」「次へ」で進める。2〜4つならタスクごとのボタンで進める
   * One task gets Back and Next. Two to four tasks get a button each
   * 以前のキー flows と、participants の flow も読める / The former keys, flows and flow in participants, still work
   */
  tasks: Task<State>[];
  /** 同時に入れない区間の組。例：[['A3-A4', 'B2']] / Ranges that must not overlap */
  exclusive?: [string, string][];
  /** 停止しているノード / Nodes that are down */
  down?: string[];
  /**
   * ノードの中に出す値。シーケンス図で列を分けたときは 'api:A' のようにタスクを付けて指定できる
   * Values shown inside nodes. If a node is split in the sequence diagram, use a key such as 'api:A'
   */
  show?: (s: State) => Record<string, Text>;
  /** 値を赤字にするノード / Nodes whose value is shown in red */
  warn?: (s: State) => string[];
  /**
   * シーケンス図で、from と to の間に when が割り込んだときに付ける網かけ。text は \n で改行できる
   * Shading in the sequence diagram, shown when `when` runs between `from` and `to`. Break lines with \n
   */
  watch?: { from: string; to: string; when: string; text: Text }[];
  /**
   * 結果の文。end は全ステップの完了時に true。完了時に bad なら、不整合として数える
   * The outcome. end is true after the last step. An outcome that is bad at the end counts as inconsistent
   */
  result?: (s: State, end: boolean) => { text: Text; bad?: boolean };
  /**
   * シーケンス図の列の順。同じノードをタスクごとに分けるときは task を付ける
   * Order of the sequence columns. Add task to split one node between tasks
   */
  participants?: (string | { node: string; task?: string; label?: Text })[];
  /** 開いたときの位置。例：'A1 A2 B1' / Where the scenario opens */
  startAt?: string;
  /**
   * 開いたときの表示。'all'：全ステップを重ねる（既定）。'step'：ステップごと。startAt の位置から再生して見せるときに書く。['A3-A4', 'B2']：選んだステップを重ねる
   * How the scenario opens: all steps together (default), one step at a time (use it with startAt to replay from there), or the listed steps together
   */
  display?: 'step' | 'all' | string[];
  /** 特定の順序へ飛ぶボタン / Buttons that jump to an order */
  presets?: { name: Text; order: string }[];
}

export interface Task<State = any> {
  /** A、B のような短い英字。ステップは A1、A2 と呼ぶ / Short letters such as A. Steps are then A1, A2 */
  id: string;
  name: Text;
  /** 最初にいるノード。省略時は最初のステップの出発点 / Starting node. Default: where the first step starts */
  start?: string;
  /** このタスクで使うロール。エッジの指定より優先する / Roles used by this task. Overrides the edge */
  roles?: Record<string, string | null>;
  steps: Step<State>[];
}

export interface Step<State = any> {
  edge: string;
  /** このステップで使うロール。タスクとエッジの指定より優先する。値によって変わるときは関数にする / Roles used by this step. Overrides the task and the edge. Use a function when it depends on the state */
  roles?: Record<string, string | null | ((s: State) => string | null)>;
  /** 応答のように、エッジを逆向きに通る。状態遷移図では使えない / Follows the edge backwards, like a response. Not for state diagrams */
  back?: boolean;
  /**
   * エッジのそばに出すテキスト。日本語は10字、英語は18字までが目安。値を含めるときは関数にする（do の後に呼ばれる）
   * Text next to the edge, up to about 18 letters. Use a function to include values; it runs after do
   */
  text: Text | ((s: State) => Text);
  /** 一覧に出す名前。text が関数なら必須 / Name in the list. Required if text is a function */
  name?: Text;
  /** 値の更新。s を直接書き換える / Updates the state in place */
  do?: (s: State) => void;
  /** 依存。例：'A3'、['B2', 'C2'] / Steps that must finish first */
  after?: string | string[];
  /** 失敗。赤で描く / A failure, drawn in red */
  fail?: boolean;
  /**
   * 図の外に出す補足。例：{ 条件: '…', 根拠: 'OrderService.php:42' }。日英なら { ja: {…}, en: {…} }
   * Notes outside the diagram, such as { Condition: '…', Source: 'OrderService.php:42' }, or { ja: {…}, en: {…} }
   */
  info?: Record<string, string> | { ja: Record<string, string>; en: Record<string, string> };
}
