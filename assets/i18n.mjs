// 図に出す決まり文句 / Fixed strings shown in the diagram
export const UI = {
  ja: {
    langName: '日本語', state: '状態遷移図', system: '構成図', sequence: 'シーケンス図', views: '図の種類', language: '言語', toggle: (g, now, next) => `${g}：${now}。押すと${next}に切り替わる`,
    titled: (t, v) => `${t}の${v}`, and: 'と', down: '停止中', waiting: w => `${w}を待機中`, done: '完了', advance: id => `${id}を進める`,
    flow: (id, n) => `${id}：${n}`, after: w => `（${w}の後）`, undo: '1つ戻す', prev: '前へ', next: '次へ', reset: '最初から',
    step: (i, n) => `ステップ ${i} / ${n}`, notStartedOf: n => `開始前（全${n}ステップ）`, notStarted: '開始前', order: '実行順', result: '結果',
    display: '表示', modeStep: 'ステップごと', modeAll: '全部', modePick: '選択', pickAll: 'すべて選ぶ', pickNone: '選択を外す', detail: t => `（${t}）`, sep: '／', liveAll: n => `${n}個のステップを重ねて表示`,
    live: (a, b, t) => `${a}から${b}へ、${t}`,
    legendMulti: '太い線が、それぞれの流れの現在のステップ。', legendSingle: '太い線が現在のステップ。', legendMultiBand: '色の帯が付いた太い線が、それぞれの流れの現在のステップ。', legendBand: '色の帯が付いた太い線が現在のステップ。', legendWait: '点線の丸は待ち合わせ中。', legendAsync: '破線は非同期。', legendUnused: '薄い部分は、このシナリオでは使わない。', legendRoles: '背景に色の付いた行は、いま使っている役割。',
    legendAll: '全ステップを重ねて表示。', legendPick: '一覧で選んだステップを重ねて表示。', legendRolesShown: '背景に色の付いた行は、表示中のステップが使う役割。', legendChange: '箱の中の矢印は、表示中のステップによる値の変化。', legendCompact: '番号だけの線は、内容を下の一覧で示す。', legendFill: '「ステップごと」で進めていない分の順序は、上の流れから順に補っている。',
    noScenario: (id, all) => `シナリオ ${id} はない。使えるのは ${all}`, noChapter: (id, all) => `章 ${id} はない。使えるのは ${all || '（chapters が未定義）'}`,
    deadlock: '互いに待ち続けて進めない', noStep: (s, r) => `「${s}」に ${r} というステップはない`, tooMany: n => `状態が${n}を超えた。流れかステップを減らす`, badRoute: (k, r) => `線 ${k} の route「${r}」は使えない`,
  },
  en: {
    langName: 'English', state: 'State diagram', system: 'Architecture', sequence: 'Sequence', views: 'Diagram type', language: 'Language', toggle: (g, now, next) => `${g}: ${now}. Press to switch to ${next}`,
    titled: (t, v) => `${t}: ${v}`, and: ' and ', down: 'down', waiting: w => `Waiting for ${w}`, done: 'Done', advance: id => `Advance ${id}`,
    flow: (id, n) => `${id}: ${n}`, after: w => ` (after ${w})`, undo: 'Undo', prev: 'Back', next: 'Next', reset: 'Restart',
    step: (i, n) => `Step ${i} of ${n}`, notStartedOf: n => `Not started (${n} steps)`, notStarted: 'Not started', order: 'Order', result: 'Result',
    display: 'Show', modeStep: 'Step by step', modeAll: 'All', modePick: 'Selected', pickAll: 'Select all', pickNone: 'Clear', detail: t => ` (${t})`, sep: '; ', liveAll: n => `Showing ${n} steps together`,
    live: (a, b, t) => `${a} to ${b}: ${t}`,
    legendMulti: 'Thick lines show the current step of each flow.', legendSingle: 'The thick line shows the current step.', legendMultiBand: 'Thick lines with a colored band show the current step of each flow.', legendBand: 'The thick line with a colored band shows the current step.', legendWait: 'A dotted circle is a flow that is waiting.', legendAsync: 'Dashed lines are asynchronous.', legendUnused: 'Faded parts are not used in this scenario.', legendRoles: 'Rows with a colored background are the roles in use.',
    legendAll: 'All steps are shown together.', legendPick: 'The steps selected in the list are shown together.', legendRolesShown: 'Rows with a colored background are the roles used by the steps shown.', legendChange: 'Arrows inside boxes are changes made by the steps shown.', legendCompact: 'Where an edge has only numbers, see the list below.', legendFill: 'Steps you have not advanced yet are added in order from the first flow.',
    noScenario: (id, all) => `No scenario ${id}. Available: ${all}`, noChapter: (id, all) => `No chapter ${id}. Available: ${all || '(no chapters defined)'}`,
    deadlock: 'Stuck: the flows wait for each other forever', noStep: (s, r) => `"${s}" has no step ${r}`, tooMany: n => `More than ${n} states. Use fewer flows or steps`, badRoute: (k, r) => `Edge ${k}: route "${r}" is not supported`,
  },
};
