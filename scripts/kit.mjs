// ブラウザで図を組み立てて確かめるための部品一式を、1つのスクリプトにまとめる / Bundles what the browser needs to build and check a diagram
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const read = (...p) => readFileSync(join(root, ...p), 'utf8');
/** 1枚のHTMLを組み立てる材料 */
export const parts = () => ({
  i18n: read('assets', 'i18n.mjs'),
  core: read('assets', 'core.mjs'),
  source: read('assets', 'source.mjs'),
  layout: read('assets', 'layout.mjs'),
  ...Object.fromEntries(['view', 'graph', 'move', 'write', 'start'].map(f => [f, read('assets', `${f}.js`)])),
  template: read('assets', 'template.html'),
});
/** examples は、モデルの名前と中身 */
export function kit(examples) {
  const files = { ...parts(), messages: read('assets', 'messages.mjs'), check: read('assets', 'check.mjs') };
  const code = f =>
    read('assets', f)
      .replace(/^import [^;]*;$/gm, '')
      .replace(/^export /gm, '');
  return `const KIT = (() => {
${code('compose.mjs')}
${code('messages.mjs')}
${code('source.mjs')}
return { compose, patchLayout, patchText, lineOf, outline, wrapModel, checker, MSG, files: ${JSON.stringify(files)}, examples: ${JSON.stringify(examples)} };
})();
`;
}
