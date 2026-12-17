// 開いたときの言語、シナリオ、表示を決めて、最初の図を描く / Decides the language, scenario, and display, then draws the first picture
// 言語は ?lang= の指定、ブラウザの設定、英語、モデルの先頭の順に決める / Language: ?lang=, the browser, English, then the first in the model
setLang(
  [params.get('lang'), told, PICK.lang, ...(navigator.languages ?? []).map(l => l.slice(0, 2)), 'en', LANGS[0]].find(
    l => LANGS.includes(l),
  ),
);
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || mode !== 'step') return;
  const i =
      sc.tasks.length > 1
        ? sc.tasks.findIndex(f => f.id.toLowerCase() === e.key.toLowerCase())
        : e.key === 'ArrowRight'
          ? 0
          : -1,
    c = replay(sc, hist).counts;
  if (i >= 0 && sc.tasks[i].steps[c[i]] && !blockers(sc, c, i).length) {
    hist.push(i);
    draw();
  } else if (e.key === 'ArrowLeft' && hist.length) {
    hist.pop();
    draw();
  }
});
pick(MODEL.scenarios[0]);
const open = PICK.at,
  first = open && SOURCE.scenarios[open.scenario];
if (MODEL.scenarios.includes(first)) {
  sc = first;
  hist = playable(sc, toHistory(sc, open.order));
  if (views.includes(open.view)) view = open.view;
}
adjusting = !!open?.adjust;
// 読み手が選んでいなければ、モデルの指定に従う / Follow the model unless the reader picked a display
const asked = open ? open.chosen && open.display : params.get('display');
if (asked && showAs(asked)) chosen = true;
draw();
new ResizeObserver(report).observe(document.querySelector('main'));
