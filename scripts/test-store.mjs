import assert from 'node:assert/strict';
import { readFile, readdir, unlink, chmod, stat } from 'node:fs/promises';
import path from 'node:path';

// Windows read-only targets reject replacement while remaining readable at the original path.
assert.equal(process.platform, 'win32', '此真实 rename 故障用例使用 Windows 只读文件语义，需要在 Windows 上运行');
assert.ok(process.env.SNACKOPS_TEST_TOKEN, '请先设置 SNACKOPS_TEST_TOKEN 并以相同配置启动服务');
const base = `http://localhost:${process.env.DEPLOY_RUN_PORT || 5000}`;
const headers = { authorization: `Bearer ${process.env.SNACKOPS_TEST_TOKEN}`, 'content-type': 'application/json' };
const dir = path.resolve(process.env.SNACKOPS_DATA_DIR || 'data');
const file = path.join(dir, 'store-probe.json');
await assert.rejects(stat(file), { code: 'ENOENT' }, '测试文件已存在；请先检查，测试不会覆盖它');
async function post(action) {
  return fetch(`${base}/api/store-probe`, { method: 'POST', headers, body: JSON.stringify({ action }), signal: AbortSignal.timeout(10000) });
}
async function get() {
  const response = await fetch(`${base}/api/store-probe`, { headers, signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 200);
  return response.json();
}
assert.equal((await fetch(base)).status, 200);
assert.equal((await fetch(`${base}/api/store-probe`)).status, 404);
let initialized = false;
let reads = 0;
try {
  assert.equal((await post('reset')).status, 200);
  initialized = true;
  let reading = true;
  const reader = (async () => {
    while (reading) { assert.ok(Number.isInteger((await get()).count)); reads++; }
  })();
  // Observe rejection immediately, and still await the reader after all writes settle.
  const readerResult = reader.then(() => null, error => error);
  try {
    const responses = await Promise.allSettled(Array.from({ length: 40 }, () => post('increment')));
    for (const result of responses) { assert.equal(result.status, 'fulfilled'); assert.equal(result.value.status, 200); }
  } finally { reading = false; const error = await readerResult; if (error) throw error; }
  const before = await readFile(file, 'utf8');
  assert.equal(JSON.parse(before).count, 40);
  assert.equal((await post('invalid')).status, 422);
  assert.equal(await readFile(file, 'utf8'), before);

  // Do not move or back up the original. Force the real filesystem replacement to fail.
  const originalMode = (await stat(file)).mode;
  try {
    await chmod(file, 0o444);
    assert.equal((await post('reset')).status, 500);
    assert.equal(await readFile(file, 'utf8'), before, '失败后原路径的文件必须逐字节保持不变');
    assert.equal((await get()).count, 40, '失败后原路径必须仍可由 API 读取');
    assert.equal((await readdir(dir)).filter(name => name.startsWith('store-probe.json.') && name.endsWith('.tmp')).length, 0);
  } finally { await chmod(file, originalMode); }
  assert.equal((await post('increment')).status, 200);
  assert.equal((await get()).count, 41, '失败后应释放锁，恢复权限后可继续写入');
  console.log(JSON.stringify({ home:200, concurrentWrites:40, atomicReads:reads, invalidWrite:422, renameFailure:500, originalPathUnchanged:true, recoveredCount:41, tempFiles:0, passed:true }, null, 2));
} finally {
  if (initialized) await unlink(file);
}
