#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as C from '../assets/core.mjs';
import { UI } from '../assets/i18n.mjs';
import { MSG, USAGE } from './messages.mjs';

const assets = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets'), argv = process.argv.slice(2);
const take = (name, size) => { const i = argv.indexOf(name); return i < 0 ? null : argv.splice(i, size)[size - 1] ?? ''; };
const asked = take('--lang', 2), only = take('--only', 2), byChapter = take('--chapters', 1) !== null, [cmd, file, out, ...rest] = argv;
if (!['check', 'build'].includes(cmd) || !file || rest.length || argv.some(a => a.startsWith('--')) || (asked !== null && !MSG[asked]) || only === '' || (only !== null && byChapter)) { console.error(USAGE); process.exit(2); }

const path = resolve(file), model = (await import(pathToFileURL(path).href)).default;
const langs = C.langsOf(model ?? {}), printLang = asked ?? (MSG[langs[0]] ? langs[0] : 'ja'), M = MSG[printLang], T = C.tr;
C.setLang(printLang);
const errors = [], warns = [], say = (list, msg) => { if (!list.includes(msg)) list.push(msg); };
const hit = (a, b, pad = 0) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
const attempt = (f, wrap = x => x) => { try { return f(); } catch (e) { say(errors, wrap(e.message)); } };

function structure() {
  for (const k of ['title', 'nodes', 'edges', 'scenarios']) if (!model?.[k]) say(errors, M.missing(k));
  for (const l of langs) if (!UI[l]) say(errors, M.langs(l));
  if (errors.length) return;
  if (!['state', 'system'].includes(model.type)) say(errors, M.type);
  for (const [k, e] of Object.entries(model.edges)) for (const n of [e.from, e.to]) if (!model.nodes[n]) say(errors, M.edgeNode(k, n));
  for (const g of model.groups ?? []) for (const n of g.nodes) if (!model.nodes[n]) say(errors, M.groupNode(T(g.label), n));
  for (const sc of model.scenarios) {
    const name = T(sc.name), ids = sc.flows.map(f => f.id);
    if (new Set(ids).size !== ids.length || ids.some(i => /\d$/.test(i))) say(errors, M.flowIds(name));
    if (sc.flows.length > 4) say(warns, M.manyFlows(name, sc.flows.length));
    for (const f of sc.flows) {
      let here = f.start;
      f.steps.forEach((s, i) => {
        const ref = M.ref(name, f.id + (i + 1));
        if (!model.edges[s.edge]) return say(errors, M.noEdge(ref, s.edge));
        if (s.text == null || (typeof s.text === 'function' && !s.name)) say(errors, M.noText(ref));
        const [a, b] = errors.length ? [] : C.ends(model, s);
        if (model.type === 'state') {
          if (s.back) say(errors, M.back(ref));
          if (here && a && a !== here) say(errors, M.broken(ref, T(model.nodes[a].label), T(model.nodes[here].label)));
          here = b;
        }
        for (const r of [s.after ?? []].flat()) attempt(() => C.parseRef(sc, r), e => M.after(ref, e));
      });
    }
    attempt(() => { C.exclusives(sc); for (const w of sc.watch ?? []) [w.from, w.to, w.when].forEach(r => C.parseRef(sc, r)); });
    for (const n of sc.down ?? []) if (!model.nodes[n]) say(errors, M.downNode(name, n));
  }
}

function chapters() {
  const ids = model.scenarios.map(C.idOf), list = model.chapters ?? [];
  for (const group of [ids, list.map(c => c.id)]) group.forEach((id, i) => { if (!/^[A-Za-z0-9_-]+$/.test(id ?? '')) say(errors, M.badId(id)); else if (group.indexOf(id) !== i) say(errors, M.sameId(id)); });
  for (const c of list) c.scenarios?.length ? attempt(() => C.select(model, { chapter: c.id })) : say(errors, M.emptyChapter(c.id));
  if (list.length) model.scenarios.forEach((s, i) => { if (!list.some(c => c.scenarios?.includes(ids[i]))) say(warns, M.leftOut(T(s.name))); });
  if (byChapter && !list.length) say(errors, M.noChapters);
  if (only) attempt(() => C.select(model, { only: only.split(',') }));
}

function coverage() {
  const used = new Set(model.scenarios.flatMap(s => s.flows.flatMap(f => f.steps.map(x => x.edge)))), linked = new Set(Object.values(model.edges).flatMap(e => [e.from, e.to]));
  for (const [k, e] of Object.entries(model.edges)) if (!used.has(k)) say(warns, M.unused(k, T(model.nodes[e.from].label), T(model.nodes[e.to].label)));
  for (const k in model.nodes) if (!linked.has(k)) say(warns, M.alone(T(model.nodes[k].label)));
}

function orders() {
  const num = n => n.toLocaleString('en-US');
  for (const sc of model.scenarios) {
    const name = T(sc.name);
    for (const [label, order] of [['startAt', sc.startAt], ...(sc.presets ?? []).map(p => [`"${T(p.name)}"`, p.order])]) {
      if (!order) continue;
      const h = C.toHistory(sc, order), c = sc.flows.map(() => 0);
      if (h.includes(-1)) { say(errors, M.badFlow(name, label)); continue; }
      for (const f of h) { if (!sc.flows[f].steps[c[f]] || C.blockers(sc, c, f).length) { say(errors, M.badOrder(name, label, sc.flows[f].id + (c[f] + 1))); break; } c[f]++; }
    }
    const r = C.explore(sc), multi = sc.flows.length > 1;
    console.log(`\n${M.scenario(name)}${multi ? M.orders(num(r.total), num(r.bad)) : ''}`);
    for (const o of r.outcomes) console.log(`  ${o.bad ? '×' : '○'} ${o.text}${multi ? `${M.count(num(o.count))}\n     ${M.example}${C.label(sc, o.example)}` : ''}`);
    if (multi && r.outcomes.some(o => o.deadlock)) say(errors, M.deadlock(name));
    else if (multi && r.bad) { const s = C.suggest(sc); console.log('  ' + (s.length ? M.fix + s.map(p => p.join(M.join)).join(' / ') : M.noFix)); }
  }
}

/** 今の言語で、文言と図の重なりを調べる */
function layout() {
  const names = Object.keys(model.nodes), boxes = Object.fromEntries(names.map(k => [k, C.box(model.nodes[k])])), name = k => T(model.nodes[k].label);
  names.forEach((a, i) => {
    if (C.textWidth(name(a)) + 12 > boxes[a].w) say(warns, M.nodeWide(name(a)));
    names.slice(i + 1).forEach(b => hit(boxes[a], boxes[b], 8) && say(warns, M.nodeNear(name(a), name(b))));
  });
  for (const [k, e] of Object.entries(model.edges)) {
    const p = C.route(model, k).pts;
    for (const n of names) if (n !== e.from && n !== e.to) for (let i = 1; i < p.length; i++) {
      const seg = { x: Math.min(p[i][0], p[i - 1][0]), y: Math.min(p[i][1], p[i - 1][1]), w: Math.abs(p[i][0] - p[i - 1][0]), h: Math.abs(p[i][1] - p[i - 1][1]) };
      if (hit(seg, boxes[n])) say(warns, M.crosses(k, name(n)));
    }
  }
  const ja = /[ぁ-んァ-ヶ一-龠]/, seen = t => { if (C.getLang() === 'en' && ja.test(String(t ?? ''))) say(warns, M.untranslated(t)); };
  [model.title, model.lead, ...(model.chapters ?? []).flatMap(c => [c.title, c.lead]), ...names.map(k => model.nodes[k].label), ...(model.groups ?? []).map(g => g.label)].forEach(t => seen(T(t)));
  for (const sc of model.scenarios) {
    const r = C.explore(sc), labels = [], title = T(sc.name);
    [sc.name, ...sc.flows.map(f => f.name), ...(sc.presets ?? []).map(p => p.name), ...(sc.watch ?? []).map(w => w.text), ...(sc.participants ?? []).map(p => p.label)].forEach(t => seen(T(t)));
    r.outcomes.forEach(o => seen(o.text));
    sc.flows.forEach((f, i) => f.steps.forEach((s, j) => {
      const ref = f.id + (j + 1); seen(C.stepName(s)); Object.entries(T(s.info) ?? {}).forEach(([k, v]) => { seen(k); seen(T(v)); });
      for (const t of r.texts.get(ref) ?? []) { seen(t); labels.push({ i, t, ref, b: C.labelBox(C.route(model, s.edge, i, sc.flows.length).label, t) }); }
    }));
    for (const l of labels) for (const n of names) if (hit(l.b, boxes[n])) say(warns, M.overNode(title, l.ref, l.t, name(n)));
    labels.forEach((a, x) => labels.slice(x + 1).forEach(b => a.i !== b.i && hit(a.b, b.b) && say(warns, M.overText(title, a.ref, b.ref))));
  }
}

structure();
if (!errors.length) chapters();
if (!errors.length) { coverage(); attempt(() => { orders(); for (const l of langs) { C.setLang(l); layout(); } }); C.setLang(printLang); }
console.log('');
errors.forEach(e => console.log(`[${M.error}] ${e}`)); warns.forEach(w => console.log(`[${M.check}] ${w}`));
if (!errors.length && !warns.length) console.log(M.clean);
if (errors.length) process.exit(1);

if (cmd === 'build') {
  const read = f => readFileSync(join(assets, f), 'utf8'), src = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  if (!/^export default /m.test(src) || /^import /m.test(src)) { console.error(M.format); process.exit(1); }
  C.setLang(langs[0]);
  const safe = s => s.replace(/<\/script/gi, '<\\/script'), esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]), plain = s => safe(s.replace(/^import .*$/gm, '').replace(/^export /gm, ''));
  // モデルの中の変数名が描画のプログラムと重ならないよう、関数で包む
  const body = `const SOURCE = (() => {\n${src.replace(/^export default /m, 'return ')}\n})();`, base = path.replace(/(\.model)?\.m?js$/, '');
  const write = (target, pick) => {
    const parts = { '/*__CORE__*/': plain(read('i18n.mjs')) + plain(read('core.mjs')), '/*__MODEL__*/': safe(body), '/*__PICK__*/': `const PICK = ${JSON.stringify(pick)};`, '/*__VIEW__*/': safe(read('view.js')), __TITLE__: esc(T(C.select(model, pick).title)), __LANG__: langs[0] };
    let html = read('template.html');
    for (const [k, v] of Object.entries(parts)) html = html.replace(k, () => v);
    mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, html); console.log(M.wrote(target));
  };
  console.log('');
  if (byChapter) { const dir = out ? resolve(out) : dirname(base); for (const c of model.chapters) write(join(dir, `${basename(base)}.${c.id}.html`), { chapter: c.id }); }
  else { const ids = only?.split(','); write(resolve(out ?? `${base}${ids ? '.' + ids.join('-') : ''}.html`), ids ? { only: ids } : {}); }
}
