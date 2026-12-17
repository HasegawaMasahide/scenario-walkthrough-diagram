#!/usr/bin/env node
// 使い方:
//   node walkthrough.mjs check <model.mjs>
//   node walkthrough.mjs build <model.mjs> [出力.html]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as C from '../assets/core.mjs';

const assets = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const [cmd, file, out] = process.argv.slice(2);
if (!['check', 'build'].includes(cmd) || !file) { console.error('使い方: node walkthrough.mjs <check|build> <model.mjs> [出力.html]'); process.exit(2); }

const path = resolve(file), model = (await import(pathToFileURL(path).href)).default;
const errors = [], warns = [], say = (list, msg) => { if (!list.includes(msg)) list.push(msg); };
const hit = (a, b, pad = 0) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

function structure() {
  for (const k of ['title', 'nodes', 'edges', 'scenarios']) if (!model?.[k]) say(errors, `モデルに ${k} がない`);
  if (errors.length) return;
  if (!['state', 'system'].includes(model.type)) say(errors, 'type は state か system にする');
  for (const [k, e] of Object.entries(model.edges)) for (const n of [e.from, e.to]) if (!model.nodes[n]) say(errors, `線 ${k} が、存在しない要素 ${n} を指している`);
  for (const g of model.groups ?? []) for (const n of g.nodes) if (!model.nodes[n]) say(errors, `枠「${g.label}」に、存在しない要素 ${n} がある`);
  for (const sc of model.scenarios) {
    const ids = sc.flows.map(f => f.id);
    if (new Set(ids).size !== ids.length || ids.some(i => /\d$/.test(i))) say(errors, `「${sc.name}」の流れの id は、重複させず、数字で終わらせない`);
    if (sc.flows.length > 4) say(warns, `「${sc.name}」の流れが${sc.flows.length}本ある。4本までにする`);
    for (const f of sc.flows) {
      let here = f.start;
      f.steps.forEach((s, i) => {
        const ref = `「${sc.name}」の ${f.id}${i + 1}`;
        if (!model.edges[s.edge]) return say(errors, `${ref} が、図にない線 ${s.edge} を使っている`);
        if (s.text == null || (typeof s.text === 'function' && !s.name)) say(errors, `${ref} に text がない。text が関数なら name も書く`);
        const [a, b] = errors.length ? [] : C.ends(model, s);
        if (model.type === 'state') {
          if (s.back) say(errors, `${ref} が遷移を逆向きに通っている`);
          if (here && a && a !== here) say(errors, `${ref} は ${model.nodes[a].label} から始まるが、現在の状態は ${model.nodes[here].label}`);
          here = b;
        }
        for (const r of [s.after ?? []].flat()) try { C.parseRef(sc, r); } catch (e) { say(errors, `${ref} の after: ${e.message}`); }
      });
    }
    try { C.exclusives(sc); for (const w of sc.watch ?? []) [w.from, w.to, w.when].forEach(r => C.parseRef(sc, r)); } catch (e) { say(errors, e.message); }
    for (const n of sc.down ?? []) if (!model.nodes[n]) say(errors, `「${sc.name}」の down に、存在しない要素 ${n} がある`);
  }
}

function coverage() {
  const edges = new Set(model.scenarios.flatMap(s => s.flows.flatMap(f => f.steps.map(x => x.edge)))), linked = new Set(Object.values(model.edges).flatMap(e => [e.from, e.to]));
  for (const [k, e] of Object.entries(model.edges)) if (!edges.has(k)) say(warns, `どのシナリオも通らない線: ${k}（${model.nodes[e.from].label} → ${model.nodes[e.to].label}）。シナリオの漏れか、不要な線`);
  for (const k in model.nodes) if (!linked.has(k)) say(warns, `どの線ともつながらない要素: ${model.nodes[k].label}`);
}

function orders() {
  const texts = new Map();
  for (const sc of model.scenarios) {
    for (const [name, order] of [['startAt', sc.startAt], ...(sc.presets ?? []).map(p => [`「${p.name}」`, p.order])]) {
      if (!order) continue;
      const h = C.toHistory(sc, order), c = sc.flows.map(() => 0);
      if (h.includes(-1)) { say(errors, `「${sc.name}」の ${name} に、存在しない流れがある`); continue; }
      for (const f of h) { if (!sc.flows[f].steps[c[f]] || C.blockers(sc, c, f).length) { say(errors, `「${sc.name}」の ${name} は実行できない順序（${sc.flows[f].id}${c[f] + 1} で止まる）`); break; } c[f]++; }
    }
    const r = C.explore(sc); texts.set(sc, r.texts);
    const multi = sc.flows.length > 1;
    console.log(`\n■ ${sc.name}${multi ? `：順序は${r.total.toLocaleString()}通り、うち不整合${r.bad.toLocaleString()}通り` : ''}`);
    for (const o of r.outcomes) console.log(`  ${o.bad ? '×' : '○'} ${o.text}${multi ? `（${o.count.toLocaleString()}通り）\n     例: ${C.label(sc, o.example)}` : ''}`);
    if (multi && r.outcomes.some(o => o.deadlock)) say(errors, `「${sc.name}」に、互いに待ち続けて進めない順序がある`);
    else if (multi && r.bad) { const s = C.suggest(sc); console.log(s.length ? `  防ぐ最小の排他: ${s.map(p => p.join(' と ')).join(' / ')}` : '  排他1組では防げない'); }
  }
  return texts;
}

function layout(texts) {
  const names = Object.keys(model.nodes), boxes = Object.fromEntries(names.map(k => [k, C.box(model.nodes[k])]));
  names.forEach((a, i) => {
    if (C.textWidth(model.nodes[a].label) + 12 > boxes[a].w) say(warns, `要素名が枠からはみ出す: ${model.nodes[a].label}。w を広げる`);
    names.slice(i + 1).forEach(b => hit(boxes[a], boxes[b], 8) && say(warns, `要素が近すぎる: ${model.nodes[a].label} と ${model.nodes[b].label}`));
  });
  for (const [k, e] of Object.entries(model.edges)) {
    const p = C.route(model, k).pts;
    for (const n of names) if (n !== e.from && n !== e.to) for (let i = 1; i < p.length; i++) {
      const seg = { x: Math.min(p[i][0], p[i - 1][0]), y: Math.min(p[i][1], p[i - 1][1]), w: Math.abs(p[i][0] - p[i - 1][0]), h: Math.abs(p[i][1] - p[i - 1][1]) };
      if (hit(seg, boxes[n])) say(warns, `線 ${k} が「${model.nodes[n].label}」を横切る。route か shift を変える`);
    }
  }
  for (const [sc, map] of texts) {
    const labels = [];
    sc.flows.forEach((f, i) => f.steps.forEach((s, j) => { for (const t of map.get(f.id + (j + 1)) ?? []) labels.push({ i, t, edge: s.edge, ref: f.id + (j + 1), b: C.labelBox(C.route(model, s.edge, i, sc.flows.length).label, t) }); }));
    for (const l of labels) for (const n of names) if (hit(l.b, boxes[n])) say(warns, `「${sc.name}」${l.ref} の文言「${l.t}」が「${model.nodes[n].label}」に重なる。文言を短くするか、間隔を広げる`);
    labels.forEach((a, x) => labels.slice(x + 1).forEach(b => a.i !== b.i && hit(a.b, b.b) && say(warns, `「${sc.name}」${a.ref} と ${b.ref} の文言が重なりうる`)));
  }
}

structure();
if (!errors.length) { coverage(); try { layout(orders()); } catch (e) { say(errors, e.message); } }
console.log('');
errors.forEach(e => console.log(`[誤り] ${e}`)); warns.forEach(w => console.log(`[確認] ${w}`));
if (!errors.length && !warns.length) console.log('誤りも確認事項もない');
if (errors.length) process.exit(1);

if (cmd === 'build') {
  const read = f => readFileSync(join(assets, f), 'utf8'), src = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  if (!/^export default /m.test(src) || /^import /m.test(src)) { console.error('モデルは import を使わず、export default で1つのオブジェクトを書く'); process.exit(1); }
  const safe = s => s.replace(/<\/script/gi, '<\\/script'), esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const parts = { '/*__CORE__*/': safe(read('core.mjs').replace(/^export /gm, '')), '/*__MODEL__*/': safe(src.replace(/^export default /m, 'const MODEL = ')), '/*__VIEW__*/': safe(read('view.js')), __TITLE__: esc(model.title) };
  let html = read('template.html');
  for (const [k, v] of Object.entries(parts)) html = html.replace(k, () => v);
  const target = resolve(out ?? path.replace(/(\.model)?\.m?js$/, '') + '.html');
  writeFileSync(target, html); console.log(`\n書き出し: ${target}`);
}
