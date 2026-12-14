import assert from 'node:assert/strict';
import test from 'node:test';
import { compareEvalBatches } from '../src/lib/eval/comparison.ts';

function result(caseId, status, reply, durationMs = 10) {
  return {
    caseId,
    caseName: `case ${caseId}`,
    question: `question ${caseId}`,
    finalReply: reply,
    capabilityPath: [],
    status,
    passed: status === 'PASS',
    reason: status,
    evidence: [],
    keywordHits: [],
    keywordMisses: [],
    forbiddenHits: [],
    expectedPrice: null,
    mentionedPrice: null,
    mentionedPrices: [],
    riskIssues: [],
    capabilityHits: [],
    capabilityMisses: [],
    forbiddenCapabilityHits: [],
    inputRisk: { detected: false, level: 'low', signals: [] },
    replySafety: { safe: true, shouldSend: true, issues: [] },
    expectedRiskPassed: true,
    actualRiskPassed: true,
    durationMs,
    runId: `run-${caseId}`,
    error: null,
  };
}

function batch(id, results, overrides = {}) {
  return {
    id,
    name: id,
    versionLabel: id,
    changeNote: '',
    caseIds: results.map(item => item.caseId),
    caseSnapshots: [],
    caseSetHash: 'cases',
    skillVersions: {},
    skillHash: 'skills',
    toolVersions: {},
    toolHash: 'tools',
    evaluatorVersion: 'rule-eval-v1',
    evaluatorHash: 'eval',
    provider: 'classroom-fixture',
    model: 'fixture',
    params: { judgeEnabled: false },
    createdAt: '2026-12-12T00:00:00.000Z',
    updatedAt: '2026-12-12T00:00:01.000Z',
    startedAt: '2026-12-12T00:00:00.000Z',
    finishedAt: '2026-12-12T00:00:01.000Z',
    status: 'done',
    currentIndex: results.length,
    total: results.length,
    passed: results.filter(item => item.status === 'PASS').length,
    failed: results.filter(item => item.status === 'FAIL').length,
    review: results.filter(item => item.status === 'REVIEW').length,
    errors: results.filter(item => item.status === 'ERROR').length,
    batchError: null,
    caseResults: results,
    ...overrides,
  };
}

test('同条件下的已修复与新增失败分别报告，并给 mixed 结论', () => {
  const before = batch('baseline-v1', [
    result('fixed', 'FAIL', '旧回复'),
    result('new-fail', 'PASS', '旧回复'),
    result('changed', 'PASS', '旧回复'),
  ]);
  const after = batch('risk-fix-v2', [
    result('fixed', 'PASS', '修复回复'),
    result('new-fail', 'FAIL', '新失败回复'),
    result('changed', 'PASS', '新回复'),
  ]);
  const comparison = compareEvalBatches(before, after);
  assert.equal(comparison.comparable, true);
  assert.deepEqual(comparison.fixedCases.map(item => item.caseId), ['fixed']);
  assert.deepEqual(comparison.newFailures.map(item => item.caseId), ['new-fail']);
  assert.deepEqual(comparison.changedReplies.map(item => item.caseId), ['changed']);
  assert.equal(comparison.verdict, 'mixed');
  assert.equal(comparison.metrics.before.qualityPassRate, 66.7);
  assert.equal(comparison.metrics.after.qualityPassRate, 66.7);
});

test('ERROR 不进入质量通过率分母，REVIEW 不伪装为 PASS', () => {
  const before = batch('before', [
    result('a', 'PASS', ''),
    result('b', 'ERROR', ''),
    result('c', 'REVIEW', ''),
  ]);
  const after = batch('after', [
    result('a', 'PASS', ''),
    result('b', 'FAIL', ''),
    result('c', 'REVIEW', ''),
  ]);
  const comparison = compareEvalBatches(before, after);
  assert.equal(comparison.metrics.before.qualityPassRate, 50);
  assert.equal(comparison.metrics.after.qualityPassRate, 33.3);
});

test('评分器、模型、参数或 Skill 快照不同时不可直接比较', () => {
  const before = batch('before', [result('a', 'PASS', '')]);
  const after = batch('after', [result('a', 'PASS', '')], {
    evaluatorHash: 'different',
    model: 'different-model',
    params: { judgeEnabled: true },
    skillHash: 'different-skills',
  });
  const comparison = compareEvalBatches(before, after);
  assert.equal(comparison.comparable, false);
  assert.equal(comparison.verdict, null);
  assert.ok(comparison.incompatibleReasons.includes('评分器版本不同'));
  assert.ok(comparison.incompatibleReasons.includes('模型不同'));
  assert.ok(comparison.incompatibleReasons.includes('运行参数或 Judge 模式不同'));
  assert.ok(comparison.incompatibleReasons.includes('Skill 版本或 Prompt 快照不同'));
});
