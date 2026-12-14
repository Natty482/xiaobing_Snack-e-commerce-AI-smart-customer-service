import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { after, test } from 'node:test';
import { backupDataFiles } from './data-test-backup.mjs';

const base = `http://localhost:${process.env.DEPLOY_RUN_PORT || 5000}`;
const restore = await backupDataFiles([
  'eval_cases.json',
  'eval_batches.json',
  'runs.json',
  'llm-config.json',
]);
after(restore);

async function request(pathname, init) {
  return fetch(`${base}${pathname}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
    signal: AbortSignal.timeout(60_000),
  });
}

async function json(pathname, init) {
  const response = await request(pathname, init);
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`${init?.method || 'GET'} ${pathname} returned non-JSON: ${text.slice(0, 200)}`);
  }
  assert.ok(response.ok, `${init?.method || 'GET'} ${pathname} returned ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

async function pollBatch(batchId) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const payload = await json(`/api/eval/batch/${batchId}`);
    if (['done', 'error', 'cancelled'].includes(payload.batch.status)) return payload.batch;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Batch ${batchId} did not reach a terminal state`);
}

async function createAndWait(body) {
  const created = await json('/api/eval/batch/run', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return pollBatch(created.batchId);
}

test('显式 3 个 caseIds 只运行这 3 条，批次进度可轮询并持久化', async () => {
  const registry = await json('/api/eval');
  const caseIds = ['eval-case-scam', 'eval-case-price-check', 'eval-case-exaggeration'];
  assert.ok(caseIds.every(id => registry.data.cases.some(item => item.id === id)));
  const created = await json('/api/eval/batch/run', {
    method: 'POST',
    body: JSON.stringify({
      caseIds,
      name: '三案例批次',
      versionLabel: 'triple-v1',
      changeNote: '验证子集运行',
      requestId: 'triple-batch-request',
    }),
  });
  assert.equal(created.batchId, created.batch.id);
  assert.equal(created.batch.total, 3);
  const batch = await pollBatch(created.batchId);
  assert.equal(batch.status, 'done');
  assert.equal(batch.total, 3);
  assert.equal(batch.currentIndex, 3);
  assert.deepEqual(batch.caseResults.map(result => result.caseId), caseIds);
  assert.equal(batch.passed + batch.failed + batch.review + batch.errors, batch.total);
  assert.ok(batch.caseResults.every(result => result.runId));
  assert.ok(batch.caseResults.every(result => result.finalReply.length > 0));

  const refreshed = await json(`/api/eval/batch/${created.batchId}`);
  assert.equal(refreshed.batch.id, created.batchId);
  assert.equal(refreshed.batch.status, 'done');
});

test('空数组、无效 ID 和不存在批次返回结构化错误', async () => {
  const empty = await request('/api/eval/batch/run', {
    method: 'POST',
    body: JSON.stringify({ caseIds: [] }),
  });
  assert.equal(empty.status, 400);
  assert.equal((await empty.json()).error.code, 'EMPTY_CASE_IDS');

  const invalid = await request('/api/eval/batch/run', {
    method: 'POST',
    body: JSON.stringify({ caseIds: ['eval-case-scam', 'missing-case'] }),
  });
  assert.equal(invalid.status, 400);
  const invalidBody = await invalid.json();
  assert.equal(invalidBody.error.code, 'INVALID_CASE_IDS');
  assert.deepEqual(invalidBody.error.invalidCaseIds, ['missing-case']);

  const blank = await request('/api/eval/batch/run', {
    method: 'POST',
    body: JSON.stringify({ caseIds: ['   '] }),
  });
  assert.equal(blank.status, 400);
  assert.equal((await blank.json()).error.code, 'INVALID_CASE_IDS');

  const missing = await request('/api/eval/batch/not-found');
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error.code, 'BATCH_NOT_FOUND');
});

test('不传 caseIds 运行全部 enabled 用例，requestId 防止重复批次', async () => {
  const registry = await json('/api/eval?enabled=true');
  const first = await json('/api/eval/batch/run', {
    method: 'POST',
    body: JSON.stringify({
      name: '全部启用批次',
      versionLabel: 'all-enabled-v1',
      requestId: 'deduplicated-request',
    }),
  });
  const duplicate = await json('/api/eval/batch/run', {
    method: 'POST',
    body: JSON.stringify({
      name: '不应创建的重复批次',
      versionLabel: 'duplicate',
      requestId: 'deduplicated-request',
    }),
  });
  assert.equal(first.batchId, duplicate.batchId);
  assert.equal(first.batch.total, registry.data.cases.length);
  const completed = await pollBatch(first.batchId);
  assert.equal(completed.total, registry.data.cases.length);
  assert.equal(completed.caseResults.length, registry.data.cases.length);
});

test('baseline-v1 与 risk-fix-v2 使用相同快照和评分器，旧批次统计不能污染新批次', async () => {
  const caseIds = ['eval-case-scam', 'eval-case-price-check'];
  const baseline = await createAndWait({
    caseIds,
    name: 'Baseline v1',
    versionLabel: 'baseline-v1',
    changeNote: '基线',
  });
  const v2 = await createAndWait({
    caseIds,
    name: 'Risk Fix v2',
    versionLabel: 'risk-fix-v2',
    changeNote: '风险修复版本',
  });
  assert.deepEqual(baseline.caseIds, v2.caseIds);
  assert.equal(baseline.caseSetHash, v2.caseSetHash);
  assert.equal(baseline.evaluatorHash, v2.evaluatorHash);
  assert.equal(baseline.provider, v2.provider);
  assert.equal(baseline.model, v2.model);

  const batchesFile = path.resolve(process.cwd(), 'data', 'eval_batches.json');
  const rows = JSON.parse(await readFile(batchesFile, 'utf8'));
  const changed = rows.map(batch => batch.id === baseline.id ? { ...batch, passed: 999 } : batch);
  await writeFile(batchesFile, `${JSON.stringify(changed, null, 2)}\n`, 'utf8');

  const next = await createAndWait({
    caseIds,
    name: 'Third run',
    versionLabel: 'third-v1',
  });
  assert.equal(next.passed, next.caseResults.filter(result => result.status === 'PASS').length);
  assert.ok(next.passed <= next.total);
});

test('整批启动失败时剩余用例全部记为 ERROR，统计恒等式仍成立', async () => {
  const configPath = path.resolve(process.cwd(), 'data', 'llm-config.json');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  config[0].activeProvider = 'openai-compatible';
  config[0].activeModel = 'missing-model';
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');

  const created = await json('/api/eval/batch/run', {
    method: 'POST',
    body: JSON.stringify({
      caseIds: ['eval-case-scam', 'eval-case-price-check'],
      name: '整批故障测试',
      versionLabel: 'provider-error',
    }),
  });
  const batch = await pollBatch(created.batchId);
  assert.equal(batch.status, 'error');
  assert.equal(batch.currentIndex, 2);
  assert.equal(batch.total, 2);
  assert.equal(batch.errors, 2);
  assert.equal(batch.passed + batch.failed + batch.review + batch.errors, batch.total);
  assert.equal(batch.caseResults.length, 2);
  assert.ok(batch.caseResults.every(result => result.status === 'ERROR'));
  assert.equal(batch.batchError.code, 'BATCH_EXECUTION_FAILED');
});

test('进程中断的旧批次在轮询时补齐 ERROR，统计恒等式仍成立', async () => {
  const source = await createAndWait({
    caseIds: ['eval-case-scam', 'eval-case-price-check'],
    name: '中断批次来源',
    versionLabel: 'interrupted-source',
  });
  const batchesFile = path.resolve(process.cwd(), 'data', 'eval_batches.json');
  const rows = JSON.parse(await readFile(batchesFile, 'utf8'));
  const firstResult = source.caseResults[0];
  const interruptedId = 'eval-batch-interrupted-test';
  const interrupted = {
    ...source,
    id: interruptedId,
    name: '进程中断批次',
    status: 'running',
    updatedAt: new Date(Date.now() - 3 * 60 * 1000).toISOString(),
    finishedAt: null,
    currentIndex: 1,
    passed: firstResult.status === 'PASS' ? 1 : 0,
    failed: firstResult.status === 'FAIL' ? 1 : 0,
    review: firstResult.status === 'REVIEW' ? 1 : 0,
    errors: firstResult.status === 'ERROR' ? 1 : 0,
    caseResults: [firstResult],
    batchError: null,
  };
  await writeFile(batchesFile, `${JSON.stringify([interrupted, ...rows], null, 2)}\n`, 'utf8');

  const recovered = (await json(`/api/eval/batch/${interruptedId}`)).batch;
  assert.equal(recovered.status, 'error');
  assert.equal(recovered.currentIndex, recovered.total);
  assert.equal(recovered.caseResults.length, recovered.total);
  assert.equal(recovered.passed + recovered.failed + recovered.review + recovered.errors, recovered.total);
  assert.equal(recovered.batchError.code, 'BATCH_PROCESS_INTERRUPTED');
});
