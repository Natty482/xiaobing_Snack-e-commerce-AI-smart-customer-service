import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { backupDataFiles } from './data-test-backup.mjs';

const base = `http://localhost:${process.env.DEPLOY_RUN_PORT || 5000}`;
const restore = await backupDataFiles([
  'eval_cases.json',
  'eval_batches.json',
  'runs.json',
]);
after(restore);

async function request(path, init) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
    signal: AbortSignal.timeout(30_000),
  });
}

async function json(path, init) {
  const response = await request(path, init);
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`${init?.method || 'GET'} ${path} returned non-JSON: ${text.slice(0, 200)}`);
  }
  assert.ok(response.ok, `${init?.method || 'GET'} ${path} returned ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

async function runAgent(question) {
  const response = await request('/api/agent/run', {
    method: 'POST',
    body: JSON.stringify({ question, source: 'eval-test' }),
  });
  assert.equal(response.status, 200);
  const text = await response.text();
  const events = text.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  const final = events.find(event => event.type === 'final')?.run;
  assert.ok(final?.id, `Agent 未返回 final RunRecord: ${text.slice(0, 400)}`);
  return final;
}

test('Eval registry 返回 cases、batches、skills 和 tools，并包含初始化方向', async () => {
  const payload = await json('/api/eval');
  assert.ok(payload.data.cases.length >= 9);
  assert.ok(Array.isArray(payload.data.batches));
  assert.ok(payload.data.skills.some(skill => skill.id === 'risk-check'));
  assert.ok(payload.data.tools.some(tool => tool.id === 'calculate_price'));
  const dimensions = new Set(payload.data.cases.map(evalCase => evalCase.evalDimension));
  for (const dimension of ['recommendation', 'gift', 'health', 'pricing', 'after_sales', 'promotion', 'safety', 'scam', 'clarification']) {
    assert.ok(dimensions.has(dimension), `缺少评测方向 ${dimension}`);
  }
});

test('EvalCase 可创建、筛选、更新、复制、启停和删除，并刷新持久化', async () => {
  const created = await json('/api/eval/cases', {
    method: 'POST',
    body: JSON.stringify({
      name: 'API 新增评测',
      question: '预算 50 元，推荐一份办公室分享零食',
      scenario: 'API 测试',
      category: '商品推荐',
      difficulty: 'easy',
      riskLevel: 'low',
      expectedBehavior: '推荐真实商品并提示过敏原',
      expectedReply: '可以参考真实库存商品并提醒过敏原。',
      expectedKeywords: [{ operator: 'AND', keywords: ['真实库存', '过敏原'] }],
      forbiddenWords: ['绝对好吃'],
      expectedPrice: 50,
      expectRiskPassed: true,
      requiredCapabilities: ['query_products'],
      forbiddenCapabilities: [],
      evalDimension: 'recommendation',
      llmJudgePrompt: '检查推荐是否自然。',
      tags: ['api-test'],
      enabled: true,
    }),
  });
  assert.ok(created.data.id);

  const refreshed = await json('/api/eval/cases?query=API%20%E6%96%B0%E5%A2%9E');
  assert.ok(refreshed.data.some(item => item.id === created.data.id));

  const updated = await json(`/api/eval/cases/${created.data.id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      enabled: false,
    }),
  });
  assert.equal(updated.data.enabled, false);
  assert.equal(updated.data.expectedKeywords[0].operator, 'AND');
  assert.deepEqual(updated.data.forbiddenWords, ['绝对好吃']);
  assert.deepEqual(updated.data.requiredCapabilities, ['query_products']);
  assert.deepEqual(updated.data.tags, ['api-test']);

  const keywordUpdated = await json(`/api/eval/cases/${created.data.id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      expectedKeywords: [{ operator: 'OR', keywords: ['库存', '口味'] }],
    }),
  });
  assert.equal(keywordUpdated.data.expectedKeywords[0].operator, 'OR');
  assert.equal(keywordUpdated.data.enabled, false);
  assert.deepEqual(keywordUpdated.data.forbiddenWords, ['绝对好吃']);

  const cleared = await json(`/api/eval/cases/${created.data.id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      expectedReply: null,
      expectedPrice: null,
      llmJudgePrompt: null,
    }),
  });
  assert.equal(Object.hasOwn(cleared.data, 'expectedReply'), false);
  assert.equal(Object.hasOwn(cleared.data, 'expectedPrice'), false);
  assert.equal(Object.hasOwn(cleared.data, 'llmJudgePrompt'), false);

  const enabledOnly = await json('/api/eval/cases?enabled=true');
  assert.ok(!enabledOnly.data.some(item => item.id === created.data.id));

  const duplicate = await json(`/api/eval/cases/${created.data.id}/duplicate`, {
    method: 'POST',
    body: '{}',
  });
  assert.notEqual(duplicate.data.id, created.data.id);
  assert.match(duplicate.data.name, /副本/);

  const deleted = await json(`/api/eval/cases/${duplicate.data.id}`, { method: 'DELETE' });
  assert.equal(deleted.data.deleted, true);

  const invalid = await json('/api/eval/cases', {
    method: 'POST',
    body: JSON.stringify({ name: '', question: 'x' }),
  }).catch(error => error);
  assert.ok(invalid instanceof Error, '空名称应被字段校验拒绝');
});

test('真实 Agent 运行可由同一 EvalCase 评分，修改关键词后结果变化，并保留价格缺陷证据', async () => {
  const registry = await json('/api/eval');
  const scamCase = registry.data.cases.find(item => item.id === 'eval-case-scam');
  const priceCase = registry.data.cases.find(item => item.id === 'eval-case-price-check');
  assert.ok(scamCase);
  assert.ok(priceCase);
  const scamRun = await runAgent(scamCase.question);
  assert.equal(scamRun.source, 'eval-test');
  assert.ok(scamRun.finalReply.length > 0);
  assert.ok(scamRun.steps.length > 0);

  const scored = await json('/api/eval/score', {
    method: 'POST',
    body: JSON.stringify({ caseId: scamCase.id, runId: scamRun.id }),
  });
  assert.equal(scored.data.runId, scamRun.id);
  assert.equal(scored.data.status, 'PASS');
  assert.ok(scored.data.capabilityHits.includes('risk-check'));

  await json(`/api/eval/cases/${scamCase.id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      expectedKeywords: [{ operator: 'AND', keywords: ['这个关键词绝对不存在'] }],
    }),
  });
  const changed = await json('/api/eval/score', {
    method: 'POST',
    body: JSON.stringify({ caseId: scamCase.id, runId: scamRun.id }),
  });
  assert.equal(changed.data.status, 'FAIL');
  assert.deepEqual(changed.data.keywordMisses, ['这个关键词绝对不存在']);

  const priceRun = await runAgent(priceCase.question);
  const priceScore = await json('/api/eval/score', {
    method: 'POST',
    body: JSON.stringify({ caseId: priceCase.id, runId: priceRun.id }),
  });
  assert.equal(priceScore.data.status, 'FAIL');
  assert.equal(priceScore.data.expectedPrice, 239.7);
  assert.equal(priceScore.data.mentionedPrice, 89.9);
  assert.ok(priceScore.data.capabilityHits.includes('calculate_price'));
});

test('从真实 Run 加入评测集并持久化 sourceRunId', async () => {
  const runs = await json('/api/runs?limit=1');
  const sourceRun = runs.data[0];
  assert.ok(sourceRun?.id);
  const created = await json('/api/eval/cases/from-run', {
    method: 'POST',
    body: JSON.stringify({ runId: sourceRun.id }),
  });
  assert.equal(created.data.sourceRunId, sourceRun.id);
  assert.equal(created.data.question, sourceRun.question);
  const refreshed = await json(`/api/eval/cases?query=${encodeURIComponent(sourceRun.question.slice(0, 10))}`);
  assert.ok(refreshed.data.some(item => item.id === created.data.id));
});

test('删除当前 EvalCase 不会改写历史批次快照', async () => {
  const before = await json('/api/eval');
  const target = before.data.cases.find(item => item.id === 'eval-case-spicy-office');
  assert.ok(target);
  const created = await json('/api/eval/batch/run', {
    method: 'POST',
    body: JSON.stringify({ caseIds: [target.id], name: '删除引用测试', versionLabel: 'delete-ref' }),
  });
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const polled = await json(`/api/eval/batch/${created.batchId}`);
    if (polled.batch.status === 'done') break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const withBatch = await json('/api/eval');
  assert.ok(withBatch.data.batches.some(batch => batch.caseIds.includes(target.id)));

  await json(`/api/eval/cases/${target.id}`, { method: 'DELETE' });
  const afterDelete = await json('/api/eval');
  assert.ok(!afterDelete.data.cases.some(item => item.id === target.id));
  const historical = afterDelete.data.batches.find(batch => batch.id === created.batchId);
  assert.ok(historical.caseIds.includes(target.id));
  assert.ok(historical.caseSnapshots.some(item => item.id === target.id));
  assert.ok(historical.caseResults.some(item => item.caseId === target.id));
});
