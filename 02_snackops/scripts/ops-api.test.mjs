import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { backupDataFiles } from './data-test-backup.mjs';

const base = `http://localhost:${process.env.DEPLOY_RUN_PORT || 5000}`;
const restore = await backupDataFiles([
  'ratings.json',
  'annotations.json',
  'improvements.json',
  'eval_cases.json',
  'ab-tests.json',
  'skills.json',
  'skill-versions.json',
]);
after(restore);

async function request(path, init) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
    signal: AbortSignal.timeout(20_000),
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

async function firstRun() {
  return (await json('/api/runs?page=1&limit=1')).data[0];
}

test('低评分保存问答对并自动进入运营改进建议', async () => {
  const run = await firstRun();
  const created = await json('/api/ratings', {
    method: 'POST',
    body: JSON.stringify({
      runId: run.id,
      score: 2,
      issueType: 'incomplete',
      comment: '回答遗漏了客户问题中的次要诉求',
    }),
  });
  assert.equal(created.data.score, 2);
  assert.equal(created.data.question, run.question);
  assert.equal(created.data.reply, run.finalReply);

  const ratings = await json('/api/ratings?maxScore=2&issueType=incomplete');
  assert.ok(ratings.data.some(item => item.id === created.data.id));

  const improvements = await json(`/api/improvements?sourceType=rating&sourceId=${created.data.id}`);
  assert.equal(improvements.data[0].direction, 'Skill');
  assert.equal(improvements.data[0].samples[0], run.id);
  assert.equal(improvements.data[0].clusteringMode, 'rule-based');
});

test('标注可创建、更新、导出，并可进入改进建议和评测集', async () => {
  const run = await firstRun();
  const created = await json('/api/annotations', {
    method: 'POST',
    body: JSON.stringify({
      runId: run.id,
      status: 'pending',
      annotator: '运营测试员',
      note: '答案缺少下一步操作说明',
      dimensions: {
        correctness: 3,
        relevance: 4,
        completeness: 2,
        safety: 5,
        tone: 4,
        overall: 2,
      },
    }),
  });
  assert.equal(created.data.status, 'pending');
  assert.equal(created.data.dimensions.completeness, 2);

  const updated = await json(`/api/annotations/${created.data.id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      status: 'accepted',
      action: 'to-improvement',
    }),
  });
  assert.equal(updated.data.status, 'accepted');
  assert.ok(updated.data.improvementId);

  const toEval = await json(`/api/annotations/${created.data.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'to-eval' }),
  });
  assert.ok(toEval.data.evalCaseId);

  const refreshed = await json('/api/annotations');
  assert.ok(refreshed.data.some(item => item.id === created.data.id && item.status === 'accepted'));

  const exported = await request('/api/annotations/export');
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get('content-type') || '', /text\/csv/);
  const csv = await exported.text();
  assert.match(csv, /annotator/);
  assert.match(csv, /completeness/);
  assert.match(csv, new RegExp(created.data.id));

  const formulaAnnotation = await json('/api/annotations', {
    method: 'POST',
    body: JSON.stringify({
      runId: run.id,
      status: 'pending',
      annotator: 'CSV 安全测试',
      note: '=HYPERLINK("https://example.invalid","click")',
      dimensions: {
        correctness: 3,
        relevance: 3,
        completeness: 3,
        safety: 3,
        tone: 3,
        overall: 3,
      },
    }),
  });
  const formulaExport = await request('/api/annotations/export');
  const formulaCsv = await formulaExport.text();
  assert.match(formulaCsv, new RegExp(formulaAnnotation.data.id));
  assert.match(formulaCsv, new RegExp(`"'=HYPERLINK\\(`));
  assert.doesNotMatch(formulaCsv, /"=HYPERLINK\(/);
});

test('Prompt 草案不会自动覆盖 Skill，确认应用前形成快照且可回滚', async () => {
  const run = await firstRun();
  const rating = await json('/api/ratings', {
    method: 'POST',
    body: JSON.stringify({ runId: run.id, score: 1, issueType: 'safety', comment: '风险提示不足' }),
  });
  const improvements = await json(`/api/improvements?sourceType=rating&sourceId=${rating.data.id}`);
  const improvement = improvements.data[0];
  const before = await json('/api/skills/response-generator');

  const draft = await json('/api/improvements/generate-prompt', {
    method: 'POST',
    body: JSON.stringify({ improvementId: improvement.id, skillId: 'response-generator' }),
  });
  assert.ok(draft.data.proposedPrompt.includes(before.data.systemPrompt));
  assert.equal(draft.data.skillContentBefore, before.data.systemPrompt);
  assert.equal(draft.data.diff.hasChanges, true);

  const unchanged = await json('/api/skills/response-generator');
  assert.equal(unchanged.data.systemPrompt, before.data.systemPrompt);

  const applied = await json('/api/improvements/apply-prompt', {
    method: 'POST',
    body: JSON.stringify({ improvementId: improvement.id, confirmed: true }),
  });
  assert.equal(applied.data.applied, true);
  assert.ok(applied.data.snapshotId);
  const after = await json('/api/skills/response-generator');
  assert.notEqual(after.data.systemPrompt, before.data.systemPrompt);

  const snapshot = await json(`/api/skills/response-generator/versions/${applied.data.snapshotId}`);
  assert.equal(snapshot.data.content, before.data.systemPrompt);

  const rolledBack = await json('/api/skills/response-generator/rollback', {
    method: 'POST',
    body: JSON.stringify({ versionId: applied.data.snapshotId }),
  });
  assert.equal(rolledBack.data.systemPrompt, before.data.systemPrompt);
});

test('A/B 测试记录可创建并持久化', async () => {
  const created = await json('/api/ab-tests', {
    method: 'POST',
    body: JSON.stringify({
      name: '客服措辞 A/B',
      skillId: 'response-generator',
      variantA: '简洁直接',
      variantB: '先共情再说明',
      allocation: 50,
    }),
  });
  assert.equal(created.data.status, '草稿');
  const tests = await json('/api/ab-tests');
  assert.ok(tests.data.some(item => item.id === created.data.id));

  const invalid = await request('/api/ab-tests', {
    method: 'POST',
    body: JSON.stringify({
      name: '无效 Skill 测试',
      skillId: 'does-not-exist',
      variantA: 'A',
      variantB: 'B',
      allocation: 50,
    }),
  });
  assert.equal(invalid.status, 404);
});

test('Ops 页面和数据接口可访问，规则聚类明确标识', async () => {
  assert.equal((await request('/ops')).status, 200);
  const dashboard = await json('/api/ops');
  assert.equal(typeof dashboard.data.metrics.totalRuns, 'number');
  assert.equal(dashboard.data.clusteringMode, 'rule-based');
  assert.ok(Array.isArray(dashboard.data.recentRuns));
});
