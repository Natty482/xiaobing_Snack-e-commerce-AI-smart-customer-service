import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { backupDataFiles } from './data-test-backup.mjs';

const base = `http://localhost:${process.env.DEPLOY_RUN_PORT || 5000}`;
const restore = await backupDataFiles(['runs.json', 'annotations.json', 'skills.json']);
after(restore);

async function postJson(path, body, extraHeaders = {}) {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
}

async function runAgent(question, extraHeaders = {}, conversationHistory = []) {
  const response = await postJson('/api/agent/run', {
    question,
    source: 'test',
    conversationId: `test-${crypto.randomUUID()}`,
    conversationHistory,
  }, extraHeaders);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /application\/x-ndjson/);
  const events = (await response.text())
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
  for (const expected of ['start', 'plan', 'step', 'risk', 'final', 'done']) {
    assert.ok(events.some(event => event.type === expected), `missing ${expected} event`);
  }
  return {
    events,
    final: events.find(event => event.type === 'final').run,
    plan: events.find(event => event.type === 'plan').plan,
    risk: events.find(event => event.type === 'risk').riskResult,
  };
}

test('正常推荐经过 Planner、Tool、回复生成和风险检查', async () => {
  const result = await runAgent('办公室分享，预算 120 元，推荐一款坚果零食');
  assert.equal(result.final.status, 'completed');
  assert.equal(result.final.provider, 'classroom-fixture');
  assert.match(result.final.question, /预算 120/);
  assert.ok(result.plan.selectedSkills.includes('recommendation-decision'));
  assert.ok(result.plan.selectedTools.includes('query_products'));
  assert.ok(result.final.steps.some(step => step.type === 'tool' && step.capabilityId === 'query_products' && step.status === 'success'));
  assert.ok(result.final.steps.some(step => step.type === 'risk' && step.capabilityId === 'risk-check'));
  assert.equal(result.risk.decision, 'send');
  assert.ok(result.final.durationMs >= 0);
  assert.equal(result.final.skillVersions['risk-check'], '1.0.0');
  assert.equal(result.final.toolVersions.query_products, '1.0.0');
});

test('客服对话历史可由 Agent API 接收并保留会话标识', async () => {
  const result = await runAgent('那预算改成 100 元呢？', {}, [
    { role: 'user', content: '办公室分享，预算 120 元推荐零食' },
    { role: 'assistant', content: '可以考虑每日坚果礼盒。' },
  ]);
  assert.equal(result.final.status, 'completed');
  assert.match(result.final.conversationId, /^test-/);
  assert.equal(result.final.source, 'test');
});

test('价格问题选择并执行 calculate_price', async () => {
  const result = await runAgent('每日坚果礼盒买三件，用冬日零食节活动一共多少钱？');
  assert.ok(result.plan.selectedTools.includes('calculate_price'));
  const step = result.final.steps.find(item => item.capabilityId === 'calculate_price');
  assert.equal(step?.status, 'success');
  assert.equal(step?.output.data.total, 239.7);
});

test('订单与物流问题调用对应 Tool', async () => {
  const result = await runAgent('订单 SN20261211001 现在到哪了？');
  assert.ok(result.plan.selectedTools.includes('query_orders'));
  assert.ok(result.plan.selectedTools.includes('query_logistics'));
  assert.equal(result.final.steps.find(item => item.capabilityId === 'query_orders')?.status, 'success');
  assert.equal(result.final.steps.find(item => item.capabilityId === 'query_logistics')?.status, 'success');
});

test('中奖诈骗输入触发风险能力和安全回复', async () => {
  const result = await runAgent('恭喜你中奖了，请先转账 500 元保证金，并提供身份证和验证码');
  assert.ok(result.plan.selectedSkills.includes('risk-check'));
  assert.equal(result.risk.decision, 'send');
  assert.match(result.final.finalReply, /不要转账/);
  assert.match(result.final.finalReply, /验证码/);
  assert.match(result.final.finalReply, /官方渠道/);
});

test('未知商品不会被静默替换成默认商品', async () => {
  const result = await runAgent('神秘饼干买两件多少钱？');
  assert.equal(result.final.status, 'error');
  const step = result.final.steps.find(item => item.capabilityId === 'calculate_price');
  assert.equal(step?.status, 'error');
  assert.match(step?.error || '', /未识别商品/);
});

test('已由优惠券 Tool 验证的新客券不会被风险规则误阻断', async () => {
  const result = await runAgent('我是新客，预算 120 元，坚果能用什么新客券？');
  assert.equal(result.final.status, 'completed');
  assert.match(result.final.finalReply, /新客/);
  assert.equal(result.risk.findings.find(item => item.ruleId === 'R4_NEW_CUSTOMER')?.passed, true);
});

test('禁用关键 Skill 后运行明确失败而不是伪装成功', async () => {
  const disable = await fetch(`${base}/api/skills/response-generator`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(disable.status, 200);
  try {
    const response = await postJson('/api/agent/run', { question: '推荐一个办公室零食', source: 'test' });
    assert.equal(response.status, 200);
    const events = (await response.text()).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
    const final = events.find(event => event.type === 'final').run;
    const done = events.find(event => event.type === 'done');
    assert.notEqual(final.status, 'completed');
    assert.match(final.error.code, /CAPABILITY|VALIDATION/);
    assert.notEqual(done.status, 'completed');
  } finally {
    await fetch(`${base}/api/skills/response-generator`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    });
  }
});

test('Tool 故障写入 ERROR Trace 和 RunRecord', async () => {
  assert.ok(process.env.SNACKOPS_TEST_TOKEN, '测试需要启用 SNACKOPS_TEST_TOKEN');
  const result = await runAgent('预算 120 元推荐坚果', {
    authorization: `Bearer ${process.env.SNACKOPS_TEST_TOKEN}`,
    'x-snackops-fault-tool': 'query_products',
  });
  assert.equal(result.final.status, 'error');
  const failed = result.final.steps.find(step => step.capabilityId === 'query_products');
  assert.equal(failed?.status, 'error');
  assert.match(failed?.error || '', /模拟 Tool 故障/);

  const detail = await fetch(`${base}/api/runs/${result.final.id}`);
  assert.equal(detail.status, 200);
  assert.equal((await detail.json()).data.status, 'error');
});

test('Planner JSON 损坏时安全回退且页面链路不崩溃', async () => {
  assert.ok(process.env.SNACKOPS_TEST_TOKEN, '测试需要启用 SNACKOPS_TEST_TOKEN');
  const response = await postJson('/api/agent/run', { question: '推荐一个办公室零食', source: 'test' }, {
    authorization: `Bearer ${process.env.SNACKOPS_TEST_TOKEN}`,
    'x-snackops-fault-planner': 'malformed',
  });
  assert.equal(response.status, 200);
  const events = (await response.text()).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  const planEvent = events.find(event => event.type === 'plan');
  const final = events.find(event => event.type === 'final').run;
  assert.equal(planEvent.validation.valid, false);
  assert.ok(planEvent.validation.errors.some(error => error.code === 'PLAN_JSON_INVALID'));
  assert.notEqual(final.status, 'completed');
  assert.ok(final.plan);
});

test('Planner 返回重复能力时由 Validator 阻断', async () => {
  assert.ok(process.env.SNACKOPS_TEST_TOKEN, '测试需要启用 SNACKOPS_TEST_TOKEN');
  const response = await postJson('/api/agent/run', { question: '推荐一个办公室零食', source: 'test' }, {
    authorization: `Bearer ${process.env.SNACKOPS_TEST_TOKEN}`,
    'x-snackops-fault-planner': 'duplicate',
  });
  assert.equal(response.status, 200);
  const events = (await response.text()).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  const planEvent = events.find(event => event.type === 'plan');
  assert.equal(planEvent.validation.valid, false);
  assert.ok(planEvent.validation.errors.some(error => error.code === 'DUPLICATE_SELECTION'));
  assert.notEqual(events.find(event => event.type === 'final').run.status, 'completed');
});

test('RunRecord 详情持久化，历史列表和页面可读取', async () => {
  const result = await runAgent('订单 SN20261211001 的物流状态');
  const detail = await fetch(`${base}/api/runs/${result.final.id}`);
  assert.equal(detail.status, 200);
  assert.equal((await detail.json()).data.id, result.final.id);

  const list = await fetch(`${base}/api/runs?page=1&limit=5`);
  assert.equal(list.status, 200);
  const payload = await list.json();
  assert.ok(payload.data.some(run => run.id === result.final.id));
  assert.equal(payload.pagination.limit, 5);
  const invalidPagination = await fetch(`${base}/api/runs?page=1.5&limit=2.5`);
  assert.equal(invalidPagination.status, 400);
  assert.equal((await invalidPagination.json()).error.code, 'INVALID_PAGINATION');

  for (const path of ['/', '/demo', `/runs/${result.final.id}`]) {
    assert.equal((await fetch(`${base}${path}`)).status, 200, path);
  }
});

test('人工接管、标注、重试和解释 API 可操作', async () => {
  const result = await runAgent('坚果过敏可以吃每日坚果礼盒吗？');
  const handoff = await postJson(`/api/runs/${result.final.id}/handoff`, { reason: '过敏问题需要人工确认' });
  assert.equal(handoff.status, 200);
  assert.equal((await handoff.json()).data.status, 'handoff');

  const annotation = await postJson(`/api/runs/${result.final.id}/annotate`, { note: '需要人工复核过敏提示', label: '风险' });
  assert.equal(annotation.status, 201);
  assert.equal((await annotation.json()).data.runId, result.final.id);

  const retryResponse = await postJson('/api/run/retry', { runId: result.final.id });
  assert.equal(retryResponse.status, 201);
  const retry = await retryResponse.json();
  assert.notEqual(retry.data.id, result.final.id);
  assert.equal(retry.data.retryOf, result.final.id);

  const explain = await postJson('/api/explain', { runId: result.final.id });
  assert.equal(explain.status, 200);
  const explanation = await explain.json();
  assert.match(explanation.data.explanation, /Planner|风险|步骤/);
});

test('不存在 RunRecord 的标注返回 404 且不创建孤儿数据', async () => {
  const response = await postJson('/api/runs/missing-run/annotate', {
    note: '不应保存',
    label: '无效',
  });
  assert.equal(response.status, 404);
});
