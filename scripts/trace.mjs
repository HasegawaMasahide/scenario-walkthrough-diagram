// Quint の ITF を図のステップに対応させる / Match a Quint ITF trace to the diagram.
import { blockers, parseRef, playable, replay, tr } from '../assets/core.mjs';

function fail(ja, en) {
  throw new Error(tr({ ja, en }));
}

// 対応するのは平らなレコード。比較できない値を読み飛ばさない。
// Reject unsupported values rather than silently comparing a smaller projection.
function scalar(value, key) {
  if (typeof value === 'string' || typeof value === 'boolean' || Number.isSafeInteger(value)) return value;
  const n = value?.['#bigint'];
  if (typeof n === 'string' && Object.keys(value).length === 1 && /^-?\d+$/.test(n) && Number.isSafeInteger(Number(n)))
    return Number(n);
  fail(
    `snapshot.${key} は文字列、真偽値、安全な整数に限ります`,
    `Expected a string, boolean or safe integer in snapshot.${key}`,
  );
}

const names = {
  violation: { ja: '反例を再現', en: 'Show counterexample' },
  observed: { ja: '到達例を再現', en: 'Show observation' },
  passed: { ja: 'テストの順序を再現', en: 'Show test trace' },
  deadlock: { ja: '行き止まりを再現', en: 'Show deadlock' },
};

export function compareTrace(sc, trace) {
  const meta = trace?.['#meta'],
    states = trace?.states;
  if (
    meta?.format !== 'ITF' ||
    !['violation', 'observed', 'passed'].includes(meta.status) ||
    !Array.isArray(states) ||
    states[0]?.last !== ''
  )
    fail('ITF の種類か初期状態が不正です', 'Invalid ITF status or initial state');
  const fields = Object.keys(states[0].snapshot ?? {});
  if (!fields.length) fail('snapshot に照合する値がありません', 'Empty snapshot');
  const ids = sc.tasks.map(t => t.id);
  if (
    !ids.length ||
    new Set(ids).size !== ids.length ||
    ids.some(id => typeof id !== 'string' || !id || /[\s→,]|\d$/.test(id))
  )
    fail('図で再生できる一意のタスク ID が必要です', 'Expected unique task IDs usable in a diagram order');

  const next = sc.tasks.map(() => 1);
  const steps = states.slice(1).map(s => s?.last);
  const history = steps.map(ref => {
    if (typeof ref !== 'string') fail('last にステップ番号が必要です', 'Expected a step ID in last');
    const { task } = parseRef(sc, ref);
    if (ref !== sc.tasks[task].id + next[task]++) fail(`ステップの順序が違います ${ref}`, `Unexpected step ${ref}`);
    return task;
  });
  const length = playable(sc, history).length;
  if (length !== steps.length)
    fail(`${steps[length]} は待ち合わせか排他で進めません`, `${steps[length]} is blocked by a dependency or exclusion`);

  // 再生は1回。各ステップ直後、次の操作が値を書き換える前に照合する。
  // Replay once and compare each state before the next mutation.
  const { state, counts } = replay(sc, history, (actual, i) => {
    const { snapshot, last } = states[i];
    const at = last || 'init';
    if (
      !snapshot ||
      typeof snapshot !== 'object' ||
      Array.isArray(snapshot) ||
      Object.keys(snapshot).length !== fields.length ||
      fields.some(k => !Object.hasOwn(snapshot, k))
    )
      fail(`${at} で snapshot の項目が変わりました`, `Snapshot fields changed at ${at}`);
    for (const key of fields) {
      const expected = scalar(snapshot[key], key);
      if (!Object.hasOwn(actual, key) || actual[key] !== expected)
        fail(`${at} で ${key} が JS と一致しません`, `JS value mismatch at ${at} for ${key}`);
    }
  });
  const pending = sc.tasks.flatMap((t, i) =>
    t.steps[counts[i]] ? [{ step: t.id + (counts[i] + 1), waitsFor: blockers(sc, counts, i) }] : [],
  );
  const done = pending.length === 0;
  const stuck = !done && pending.every(p => p.waitsFor.length > 0);
  const bad = !!sc.result?.(state, done)?.bad;
  if (meta.status === 'violation' && !stuck && !bad)
    fail('Quint の違反を JS の result.bad で再現できません', 'Quint violation was not reproduced by JS result.bad');

  const status = stuck ? 'deadlock' : meta.status;
  const order = steps.join(' '),
    startAt = steps.slice(0, -1).join(' ');
  const presets = [
    ...(steps.length ? [{ name: { ja: '直前に戻る', en: 'Before last step' }, order: startAt }] : []),
    { name: names[status], order },
  ];
  return {
    status,
    ...(stuck ? { traceStatus: meta.status, blocked: pending } : {}),
    order,
    startAt,
    presets,
    fields,
    done,
    bad,
  };
}
