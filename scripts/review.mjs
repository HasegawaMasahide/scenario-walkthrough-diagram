#!/usr/bin/env node
// 任意の設計レビュー。通常の check / build / edit からは呼ばない。
// Optional design review, independent of check, build and edit.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { check } from '../assets/check.mjs';
import { compose, wrapModel } from '../assets/compose.mjs';
import { adopt, idOf, langsOf, setLang, tr } from '../assets/core.mjs';
import { diagramFiles } from './kit.mjs';
import { compareTrace } from './trace.mjs';

const usage = `使い方 / Usage
node scripts/review.mjs <model.mjs> <spec.qnt|trace.json> [--scenario id] [--html new.html] [--lang ja|en]
  .qnt    [--init init] [--invariant safe | --observe name] [--steps n] [--samples 1000] [--seed 1]
信頼できるモデルだけを指定してください。 / Use only trusted models.`;

function options() {
  const searchKeys = ['init', 'invariant', 'observe', 'steps', 'samples', 'seed'];
  const { positionals, values: v } = parseArgs({
    options: Object.fromEntries(['scenario', 'html', 'lang', ...searchKeys].map(k => [k, { type: 'string' }])),
    allowPositionals: true,
  });
  const [model, source] = positionals;
  if (
    positionals.length !== 2 ||
    !/\.(?:json|qnt)$/.test(source) ||
    Object.values(v).some(x => !x) ||
    (v.lang && !['ja', 'en'].includes(v.lang)) ||
    (v.html && !/\.html?$/i.test(v.html)) ||
    (source.endsWith('.json') && searchKeys.some(k => v[k])) ||
    (v.observe && v.invariant) ||
    [v.init, v.invariant, v.observe].some(x => x && !/^[a-zA-Z_]\w*$/.test(x)) ||
    [v.steps, v.samples, v.seed].some(x => x && (!/^\d+$/.test(x) || !Number.isSafeInteger(Number(x)))) ||
    Number(v.steps) === 0 ||
    Number(v.samples) === 0
  )
    throw new Error(usage);
  return { model: resolve(model), source: resolve(source), ...v };
}

// 実行ごとに空のフォルダを使う。終了コード1は反例、観測失敗、実行エラーのいずれでもあり得る。
// A fresh directory prevents stale traces. Exit 1 can mean a violation, a miss or a tool error.
function search(source, { init, invariant, observe, steps, samples, seed }) {
  const dir = mkdtempSync(join(tmpdir(), 'walkthrough-review-'));
  const path = join(dir, 'run.json');
  try {
    const args = [
      'run',
      source,
      '--backend=typescript',
      '--init=' + init,
      ...(observe ? ['--no-invariant', '--observation=' + observe] : ['--invariant=' + invariant]),
      '--max-steps=' + steps,
      '--max-samples=' + samples,
      '--seed=' + seed,
      '--out-itf=' + path,
    ];
    const r = spawnSync('quint', args, { encoding: 'utf8', cwd: dir });
    if (r.error) throw r.error;
    const trace = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
    const status = trace?.['#meta']?.status;
    if (observe) {
      if (r.status === 0 && status === 'observed') return trace;
      if (r.status === 1 && !trace && r.stderr.trim() === 'error: Observation not reached') return null;
    } else {
      if (r.status === 1 && status === 'violation') return trace;
      if (r.status === 0 && status === 'ok') return null;
    }
    throw new Error(`Quint (${r.status ?? r.signal})\n${r.stderr}\n${r.stdout}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function writeReview(path, src, model, index, report, lang) {
  const { errors, warns } = check(model, { lang });
  if (errors.length) throw new Error(errors.join('\n'));
  if (!wrapModel(src)) throw new Error('モデルの書式を確認してください / Unsupported model source');
  setLang(lang);
  const at = { scenario: index, order: report.startAt, display: 'step', presets: report.presets };
  const pick = { only: [report.scenario], at };
  const html = compose(diagramFiles(), src, { title: tr(model.title), lang: langsOf(model)[0], pick });
  writeFileSync(path, html, { flag: 'wx' });
  return { html: path, warnings: warns };
}

async function review(v) {
  const sourceText = readFileSync(v.model, 'utf8');
  const model = (await import(pathToFileURL(v.model).href)).default;
  adopt(model);
  const lang = v.lang ?? langsOf(model)[0];
  setLang(lang);
  const ids = model.scenarios.map(idOf);
  const scenario = v.scenario ?? (ids.length === 1 ? ids[0] : undefined);
  if (!scenario || ids.filter(id => id === scenario).length !== 1)
    throw new Error(
      tr({ ja: '対象を1つ指定してください', en: 'Select one scenario' }) + '  --scenario ' + ids.join(' | '),
    );
  const index = ids.indexOf(scenario),
    sc = model.scenarios[index];
  const report = { scenario };
  let trace;
  if (v.source.endsWith('.qnt')) {
    report.search = {
      init: v.init ?? 'init',
      ...(v.observe ? { observe: v.observe } : { invariant: v.invariant ?? 'safe' }),
      steps: Number(v.steps ?? sc.tasks.reduce((n, t) => n + t.steps.length, 0)),
      samples: Number(v.samples ?? 1000),
      seed: Number(v.seed ?? 1),
    };
    trace = search(v.source, report.search);
    if (!trace) return { ...report, status: 'not-found' };
  } else trace = JSON.parse(readFileSync(v.source, 'utf8'));
  Object.assign(report, compareTrace(sc, trace));
  if (v.html && report.status !== 'deadlock')
    Object.assign(report, writeReview(v.html, sourceText, model, index, report, lang));
  return report;
}

try {
  if (process.argv.length === 3 && process.argv[2] === '--help') console.log(usage);
  else console.log(JSON.stringify(await review(options()), null, 2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
