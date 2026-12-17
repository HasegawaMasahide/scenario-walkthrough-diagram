/** モデルの書式。モデルファイルは import を使わず、export default で Model を1つ書く。 */

export interface Model {
  /** state：状態遷移図。遷移が途切れていないかも検査する。system：構成図とシーケンス図 */
  type: 'state' | 'system';
  title: string;
  /** 見出しの下に出す1文 */
  lead?: string;
  nodes: Record<string, Node>;
  /** 点線の枠。社内と社外の境界などに使う */
  groups?: { label: string; nodes: string[] }[];
  edges: Record<string, Edge>;
  scenarios: Scenario[];
  /** 省略時は、state なら graph だけ、system なら両方 */
  views?: ('graph' | 'sequence')[];
}

export interface Node {
  label: string;
  /** 中心の座標。横は270〜300、縦は120〜160の間隔を空けると、文言が収まりやすい */
  x: number;
  y: number;
  /** 既定は 120 × 52 */
  w?: number;
  h?: number;
  /** end：終了状態。角を丸くする */
  shape?: 'end';
}

export interface Edge {
  /** 状態遷移図では遷移の向き。構成図では呼び出す向き（応答は step.back で表す） */
  from: string;
  to: string;
  /** キュー経由などの非同期。破線になる */
  async?: boolean;
  /** h：横。v：縦。hv：横から縦。vh：縦から横。hvh：横、縦、横。vhv：縦、横、縦。省略時は位置から決める */
  route?: 'h' | 'v' | 'hv' | 'vh' | 'hvh' | 'vhv';
  /** hvh と vhv で、曲がる位置の座標 */
  at?: number;
  /** 始点側と終点側のずらし量。往復の線や、同じ辺から出る線が重なるときに使う */
  shift?: [number, number];
  /** 文言を置く線分の番号。0から数える */
  labelOn?: number;
  /** 文言を置く側を固定する。流れが1本のときに使う */
  labelSide?: 'above' | 'below' | 'left' | 'right';
  /** 文言の位置の微調整 [横, 縦] */
  labelShift?: [number, number];
}

/** State はシナリオごとに自由に決める。JSONにできる値だけを入れる */
export interface Scenario<State = any> {
  name: string;
  init?: () => State;
  /** 1本なら「前へ」「次へ」で進める。2〜4本なら流れごとのボタンで進める */
  flows: Flow<State>[];
  /** 同時に入れない区間の組。例：[['A3-A4', 'B2']] */
  exclusive?: [string, string][];
  /** 停止している要素 */
  down?: string[];
  /** 要素の中に出す値。シーケンス図で列を分けたときは 'api:A' のように流れを付けて指定できる */
  show?: (s: State) => Record<string, string>;
  /** 値を赤字にする要素 */
  warn?: (s: State) => string[];
  /** シーケンス図で、from と to の間に when が割り込んだときに出す帯。text は \n で改行できる */
  watch?: { from: string; to: string; when: string; text: string }[];
  /** 結果の文。end は全ステップの完了時に true。完了時に bad なら、不整合として数える */
  result?: (s: State, end: boolean) => { text: string; bad?: boolean };
  /** シーケンス図の列の順。同じ要素を流れごとに分けるときは flow を付ける */
  participants?: (string | { node: string; flow?: string; label?: string })[];
  /** 開いたときの位置。例：'A1 A2 B1' */
  startAt?: string;
  /** 特定の順序へ飛ぶボタン */
  presets?: { name: string; order: string }[];
}

export interface Flow<State = any> {
  /** A、B のような短い英字。ステップは A1、A2 と呼ぶ */
  id: string;
  name: string;
  /** 最初にいる要素。省略時は最初のステップの出発点 */
  start?: string;
  steps: Step<State>[];
}

export interface Step<State = any> {
  edge: string;
  /** 応答のように、線を逆向きに通る。状態遷移図では使えない */
  back?: boolean;
  /** 矢印のそばに出す文言。10字前後。値を含めるときは関数にする（do の後に呼ばれる） */
  text: string | ((s: State) => string);
  /** 一覧に出す名前。text が関数なら必須 */
  name?: string;
  /** 値の更新。s を直接書き換える */
  do?: (s: State) => void;
  /** 依存。例：'A3'、['B2', 'C2'] */
  after?: string | string[];
  /** 失敗。赤で描く */
  fail?: boolean;
  /** 図の外に出す補足。例：{ 条件: '…', 着眼点: '…', 根拠: 'OrderService.php:42' } */
  info?: Record<string, string>;
}
