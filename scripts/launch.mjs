// エージェントの探し方、起動、停止。OSによる違いをここに集める / Finding, starting, and stopping agents on each OS
import { spawn } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';

const WINDOWS = process.platform === 'win32';

/** PATH から実行ファイルを探す。なければ null */
export function find(command) {
  const names = WINDOWS && !/\.\w+$/.test(command) ? ['.exe', '.cmd', '.bat'].map(x => command + x) : [command];
  const dirs = /[\\/]/.test(command) ? [''] : (process.env.PATH ?? '').split(delimiter).filter(Boolean);
  for (const path of dirs.flatMap(d => names.map(n => (d ? join(d, n) : n))))
    try {
      accessSync(path, WINDOWS ? constants.F_OK : constants.X_OK);
      if (statSync(path).isFile()) return path;
    } catch {}
  return null;
}

/** Windows では、npm が作る .cmd を直接は起動できない。cmd.exe を通す */
export function start(file, args, options) {
  options = { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, ...options };
  if (!WINDOWS || /\.exe$/i.test(file)) return spawn(file, args, options);
  const line = [file, ...args].map(a => `"${String(a).replace(/"/g, '""')}"`).join(' ');
  return spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], {
    ...options,
    windowsVerbatimArguments: true,
  });
}
/** 起動したものを、その先で動いているものごと止める */
export function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (WINDOWS) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true });
  else child.kill('SIGINT');
  setTimeout(() => child.exitCode === null && child.kill('SIGKILL'), 4000).unref();
}
