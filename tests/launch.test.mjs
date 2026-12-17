// 起動用コマンドを経由したエージェントの停止 / Stopping an agent started through a launcher
import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { start, stop } from '../scripts/launch.mjs';

test('起動用コマンドを止めると、その先のエージェントも止まる', async () => {
  const agent = "console.log('ready'); setTimeout(() => console.log('finished'), 2000)";
  const launcher = `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(agent)}], { stdio: 'inherit' });`;
  const child = start(process.execPath, ['-e', launcher]),
    closed = once(child, 'close');
  let output = '';
  child.stdout.setEncoding('utf8').on('data', part => (output += part));
  await once(child.stdout, 'data');
  stop(child);
  await closed;
  assert.equal(output.trim(), 'ready');
});
