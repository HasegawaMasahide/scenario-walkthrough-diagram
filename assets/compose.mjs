// モデルの文章から、1枚のHTMLを組み立てる / Builds one HTML page from the text of a model
const plain = s => s.replace(/^import [^;]*;$/gm, '').replace(/^export /gm, '');
const safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'),
  esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

/** 中の変数名が描画のプログラムと重ならないよう、関数で包む。書式が違えば null。前に足すのは1行だけ */
export function wrapModel(src) {
  const s = src.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  return !/^export default /m.test(s) || /^import /m.test(s)
    ? null
    : `() => { 'use strict';\n${s.replace(/^export default /m, 'return ')}\n}`;
}
/** files は assets の中身。pick は出すシナリオなどの指定 */
export function compose(files, src, { title, lang, pick = {} }) {
  const parts = {
    '/*__CORE__*/': safe(['i18n', 'core', 'source', 'layout'].map(f => plain(files[f])).join('')),
    '/*__MODEL__*/': `const SOURCE = (${safe(wrapModel(src))})();`,
    '/*__PICK__*/': `const PICK = ${safe(JSON.stringify(pick))};`,
    // その場での編集は、編集欄の中の図だけに入れる。渡した先のHTMLでは、外から有効にもできない
    '/*__VIEW__*/': safe(
      ['view', 'graph', 'move', ...(pick.edit ? ['write'] : []), 'start'].map(f => files[f]).join('\n'),
    ),
    __TITLE__: esc(title),
    __LANG__: lang,
  };
  return Object.entries(parts).reduce((html, [k, v]) => html.replace(k, () => v), files.template);
}
/** チェックをブラウザの Worker で動かすプログラム。モデルは2行目から始まる */
export const checker = (files, src, opt) => `const model = ${wrapModel(src)};
try {
${plain(files.i18n)}${plain(files.messages)}${plain(files.core)}${plain(files.check)}
const m = model(), opt = ${JSON.stringify(opt)}, r = check(m, opt);
setLang(opt.lang);
let shown = null, title = '';
if (!r.errors.length) { const p = select(m, opt.pick); title = tr(p.title); shown = p.scenarios.map(s => m.scenarios.indexOf(s)); }
postMessage({ result: { ...r, shown, title } });
} catch (e) { postMessage({ crash: { message: e.message, stack: String(e.stack) } }); }`;
