// 検査の出力の文言 / Messages printed by the checker
export const USAGE = `使い方 / Usage:
  node walkthrough.mjs check <model.mjs> [--lang ja|en]
  node walkthrough.mjs build <model.mjs> [output.html] [--only id,id] [--lang ja|en]
  node walkthrough.mjs build <model.mjs> [output-folder] --chapters [--lang ja|en]

  --only      選んだシナリオだけを出す / Include only these scenarios
  --chapters  モデルの chapters ごとに1つずつ書き出す / Write one file per chapter in the model`;

export const MSG = {
  ja: {
    error: '誤り', check: '確認', clean: '誤りも確認事項もない', wrote: f => `書き出し: ${f}`, example: '例: ', join: ' と ',
    missing: k => `モデルに ${k} がない`, type: 'type は state か system にする', langs: l => `langs に使えない言語がある: ${l}。ja と en が使える`,
    edgeNode: (k, n) => `線 ${k} が、存在しない要素 ${n} を指している`, groupNode: (g, n) => `枠「${g}」に、存在しない要素 ${n} がある`,
    flowIds: s => `「${s}」の流れの id は、重複させず、数字で終わらせない`, manyFlows: (s, n) => `「${s}」の流れが${n}本ある。4本までにする`,
    ref: (s, r) => `「${s}」の ${r}`, noEdge: (r, e) => `${r} が、図にない線 ${e} を使っている`, noText: r => `${r} に text がない。text が関数なら name も書く`,
    back: r => `${r} が遷移を逆向きに通っている`, broken: (r, a, h) => `${r} は ${a} から始まるが、現在の状態は ${h}`, after: (r, e) => `${r} の after: ${e}`, downNode: (s, n) => `「${s}」の down に、存在しない要素 ${n} がある`,
    unused: (k, a, b) => `どのシナリオも通らない線: ${k}（${a} → ${b}）。シナリオの漏れか、不要な線`, alone: n => `どの線ともつながらない要素: ${n}`,
    badFlow: (s, n) => `「${s}」の ${n} に、存在しない流れがある`, badOrder: (s, n, at) => `「${s}」の ${n} は実行できない順序（${at} で止まる）`,
    scenario: s => `■ ${s}`, orders: (t, b) => `：順序は${t}通り、うち不整合${b}通り`, count: n => `（${n}通り）`, deadlock: s => `「${s}」に、互いに待ち続けて進めない順序がある`,
    fix: 'この2区間を同時に動かさなければ防げる: ', noFix: '排他1組では防げない',
    nodeWide: n => `要素名が枠からはみ出す: ${n}。w を広げる`, nodeNear: (a, b) => `要素が近すぎる: ${a} と ${b}`, crosses: (k, n) => `線 ${k} が「${n}」を横切る。route か shift を変える`,
    overNode: (s, r, t, n) => `「${s}」${r} の文言「${t}」が「${n}」に重なる。文言を短くするか、間隔を広げる`, overText: (s, a, b) => `「${s}」${a} と ${b} の文言が重なりうる`,
    badId: id => `id「${id}」は使えない。半角の英数字、- 、_ で書く`, sameId: id => `id が重複している: ${id}`, emptyChapter: id => `章 ${id} に scenarios がない`, noChapters: 'モデルに chapters がない',
    leftOut: s => `どの章にも入っていないシナリオ: ${s}`,
    untranslated: t => `英語の訳がない: ${t}`, format: 'モデルは import を使わず、export default で1つのオブジェクトを書く',
  },
  en: {
    error: 'ERROR', check: 'CHECK', clean: 'No errors and nothing to check', wrote: f => `Wrote ${f}`, example: 'e.g. ', join: ' with ',
    missing: k => `The model has no ${k}`, type: 'type must be state or system', langs: l => `Unsupported language in langs: ${l}. Use ja or en`,
    edgeNode: (k, n) => `Edge ${k} refers to a missing node: ${n}`, groupNode: (g, n) => `Group "${g}" contains a missing node: ${n}`,
    flowIds: s => `"${s}": flow ids must be unique and must not end with a digit`, manyFlows: (s, n) => `"${s}" has ${n} flows. Use at most 4`,
    ref: (s, r) => `"${s}" ${r}`, noEdge: (r, e) => `${r} uses an edge that is not in the diagram: ${e}`, noText: r => `${r} has no text. If text is a function, add name too`,
    back: r => `${r} follows a transition backwards`, broken: (r, a, h) => `${r} starts from ${a}, but the current state is ${h}`, after: (r, e) => `${r} after: ${e}`, downNode: (s, n) => `"${s}": down contains a missing node: ${n}`,
    unused: (k, a, b) => `No scenario uses edge ${k} (${a} → ${b}). Either a scenario is missing or the edge is not needed`, alone: n => `Node has no edges: ${n}`,
    badFlow: (s, n) => `"${s}": ${n} refers to a missing flow`, badOrder: (s, n, at) => `"${s}": ${n} cannot run in that order (stops at ${at})`,
    scenario: s => `■ ${s}`, orders: (t, b) => `: ${t} ${t === '1' ? 'order' : 'orders'}, ${b} inconsistent`, count: n => ` (${n} ${n === '1' ? 'order' : 'orders'})`, deadlock: s => `"${s}" has an order where the flows wait for each other forever`,
    fix: 'Fixed if these two ranges never overlap: ', noFix: 'No single pair of exclusive ranges fixes this',
    nodeWide: n => `Label does not fit its box: ${n}. Increase w`, nodeNear: (a, b) => `Nodes are too close: ${a} and ${b}`, crosses: (k, n) => `Edge ${k} crosses "${n}". Change route or shift`,
    overNode: (s, r, t, n) => `"${s}" ${r}: the text "${t}" overlaps "${n}". Shorten it or add space`, overText: (s, a, b) => `"${s}": the texts of ${a} and ${b} can overlap`,
    badId: id => `Invalid id "${id}". Use letters, digits, - and _`, sameId: id => `Duplicate id: ${id}`, emptyChapter: id => `Chapter ${id} has no scenarios`, noChapters: 'The model has no chapters',
    leftOut: s => `Scenario not used in any chapter: ${s}`,
    untranslated: t => `No English text for: ${t}`, format: 'A model must not use import. Write one object with export default',
  },
};
